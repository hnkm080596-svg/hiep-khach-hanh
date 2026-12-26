// Wandering Sword HD-2D Post-Process: 2 full-res passes (Half-Res Bloom + Bokeh DoF/Far-Mist/Grading + OutputPass IGN Dither).

import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { WS3D_FOG_START_M, type Ws3dDayNightState } from './ws3dDayNight'
import {
  DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
  WS3D_QUALITY_SPECS,
  type Ws3dLiveTunerOverrides,
  type Ws3dQualityProfile,
} from './ws3dLivingWorldTypes'
import type { ActiveWeatherKind } from './ws3dWeatherParticles'

export interface Ws3dTransitionSweepUniforms {
  readonly centerNx: number
  readonly centerNy: number
  readonly irisNorm01: number
  readonly blackFade01: number
  readonly timeSec: number
}

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const BOKEH_DOF_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uFocusDist;
uniform float uNear;
uniform float uFar;
uniform float uDofEnabled;
uniform float uNightFactor;
uniform float uFogStartM;
uniform float uFogMaxOpacity;
uniform vec3 uDayNightTint;
uniform vec3 uFarMistColor;
uniform float uTransActive;
uniform vec2 uTransCenter;
uniform float uTransIrisPx;
uniform float uTransBlackFade;
uniform float uTransTime;
varying vec2 vUv;

float linearizeViewDist(float rawDepth) {
  float zNdc = rawDepth * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - zNdc * (uFar - uNear)));
}

// Painterly HD-2D color grading: gentle warm key balance without dark-crushing gamma or indigo mud.
vec3 applyWanderingSwordGrading(vec3 col, vec2 uv) {
  vec3 warmTemp = mix(vec3(1.07, 1.01, 0.89), vec3(0.94, 0.99, 1.08), clamp(uNightFactor * 0.85, 0.0, 1.0));
  vec3 c = max(col * uDayNightTint * warmTemp, vec3(0.0));
  c *= 1.12 - uNightFactor * 0.28;

  float preLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shadowLift = (1.0 - smoothstep(0.0, 0.16, preLuma)) * (1.0 - uNightFactor * 0.85);
  c = mix(c, c * 1.08, shadowLift);

  float postLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(postLuma), c, 0.95);

  vec2 vPos = (uv - 0.5) * 2.0;
  float vig = pow(clamp(1.0 - dot(vPos, vPos) * 0.12 * 0.28, 1e-4, 1.0), 2.0);
  return max(c * vig, vec3(0.0));
}

void main() {
  vec4 baseSample = texture2D(tDiffuse, vUv);
  vec3 centerCol = baseSample.rgb;
  float centerRawDepth = texture2D(tDepth, vUv).r;
  float centerDist = linearizeViewDist(centerRawDepth);

  // Wide HD-2D tilt-shift focal band (+/-11.0m): keeps combat actors, NPCs, trees, and courtyards razor-sharp.
  if (uDofEnabled > 0.5) {
    float nearBound = uFocusDist - 11.0;
    float farBound = uFocusDist + 11.0;
    float centerNearCoc = clamp((nearBound - centerDist) / 14.0, 0.0, 1.0);
    float centerFarCoc = clamp((centerDist - farBound) / 36.0, 0.0, 1.0);

    vec2 pxSize = 1.0 / max(uResolution, vec2(1.0));
    float nearRadiusPx = 4.6;
    float farRadiusPx = centerFarCoc * 4.8;

    // Sharp in-focus early-out: 4-tap ring probe avoids the 8-tap bokeh loop when center and perimeter are crisp.
    bool skipDof = false;
    if (centerNearCoc <= 0.005 && centerFarCoc <= 0.005) {
      vec2 diagOff = nearRadiusPx * 0.70710678 * pxSize;
      float p0 = linearizeViewDist(texture2D(tDepth, clamp(vUv + vec2( diagOff.x,  diagOff.y), vec2(0.001), vec2(0.999))).r);
      float p1 = linearizeViewDist(texture2D(tDepth, clamp(vUv + vec2(-diagOff.x,  diagOff.y), vec2(0.001), vec2(0.999))).r);
      float p2 = linearizeViewDist(texture2D(tDepth, clamp(vUv + vec2( diagOff.x, -diagOff.y), vec2(0.001), vec2(0.999))).r);
      float p3 = linearizeViewDist(texture2D(tDepth, clamp(vUv + vec2(-diagOff.x, -diagOff.y), vec2(0.001), vec2(0.999))).r);
      float minNearDist = min(min(p0, p1), min(p2, p3));
      float nearRingSample = clamp((nearBound - minNearDist) / 12.0, 0.0, 1.0);
      if (nearRingSample <= 0.002 || minNearDist >= centerDist - 1.2) {
        skipDof = true;
      }
    }

    if (!skipDof) {
      vec3 nearInteriorAccum = vec3(0.0);
      float nearInteriorWeight = 0.0;
      vec3 nearScatterAccum = vec3(0.0);
      float nearScatterWeight = 0.0;
      vec3 farAccum = centerCol * (1.0 - centerNearCoc);
      float farWeightSum = 1.0 - centerNearCoc;

      const float GOLDEN_ANGLE = 2.39996323;
      for (int i = 0; i < 8; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 8.0);
        float theta = fi * GOLDEN_ANGLE;
        vec2 unitDir = vec2(cos(theta), sin(theta)) * r;

        vec2 nearUv = clamp(vUv + unitDir * nearRadiusPx * pxSize, vec2(0.001), vec2(0.999));
        float nDist = linearizeViewDist(texture2D(tDepth, nearUv).r);
        float nCoc = clamp((nearBound - nDist) / 12.0, 0.0, 1.0);

        if (centerNearCoc > 0.005) {
          vec3 nCol = texture2D(tDiffuse, nearUv).rgb;
          float w = 1.0 - 0.35 * step(centerDist + 1.5, nDist);
          nearInteriorAccum += nCol * w;
          nearInteriorWeight += w;
        } else if (nCoc > 0.02 && nDist < centerDist - 1.2) {
          vec3 nCol = texture2D(tDiffuse, nearUv).rgb;
          nearScatterAccum += nCol * nCoc;
          nearScatterWeight += nCoc;
        }

        if (centerFarCoc > 0.005) {
          vec2 farUv = clamp(vUv + unitDir * farRadiusPx * pxSize, vec2(0.001), vec2(0.999));
          float fDist = linearizeViewDist(texture2D(tDepth, farUv).r);
          float fCoc = clamp((fDist - farBound) / 32.0, 0.0, 1.0);
          float accept = step(centerDist - 1.5, fDist) * smoothstep(0.0, 0.25, fCoc);
          if (accept > 0.001) {
            farAccum += texture2D(tDiffuse, farUv).rgb * accept;
            farWeightSum += accept;
          }
        }
      }

      vec3 midCol = centerCol;
      if (centerFarCoc > 0.005 && farWeightSum > 0.001) {
        midCol = mix(centerCol, farAccum / farWeightSum, smoothstep(0.0, 0.38, centerFarCoc));
      }
      if (centerNearCoc > 0.005 && nearInteriorWeight > 0.001) {
        midCol = mix(midCol, nearInteriorAccum / nearInteriorWeight, smoothstep(0.0, 0.45, centerNearCoc));
      } else if (nearScatterWeight > 0.001) {
        float coverage = smoothstep(0.05, 1.0, clamp(nearScatterWeight / 8.0, 0.0, 1.0)) * 0.72;
        midCol = mix(midCol, nearScatterAccum / nearScatterWeight, coverage);
      }
      centerCol = midCol;
    }
  }

  // Far-backdrop atmospheric mist (starts strictly past courtyard > 58m so foreground stays crystal clear).
  if (centerRawDepth < 0.9999 && centerDist > uFogStartM) {
    float fogRamp = smoothstep(uFogStartM, uFogStartM + 58.0, centerDist);
    centerCol = mix(centerCol, uFarMistColor, fogRamp * uFogMaxOpacity);
  }

  vec3 graded = applyWanderingSwordGrading(centerCol, vUv);
  if (uTransActive > 0.5) {
    vec2 dPx = (vUv - uTransCenter) * uResolution;
    float distPx = length(dPx);
    float ang = atan(dPx.y, dPx.x);
    float scalePx = max(1.0, uResolution.x / 960.0);
    float ripple = (
      sin(ang * 7.0 + uTransTime * 2.8) * 13.5 +
      sin(ang * 13.0 - uTransTime * 2.1 + 1.1) * 7.5 +
      sin(ang * 21.0 + uTransTime * 3.9) * 3.5
    ) * scalePx * smoothstep(0.0, 28.0 * scalePx, uTransIrisPx);
    float feather = 22.0 * scalePx;
    float effR = uTransIrisPx + ripple;
    float monoT = uTransIrisPx <= 0.5 ? 1.0 : smoothstep(effR - feather, effR + feather, distPx);
    float inkRim = uTransIrisPx > 2.0 * scalePx ? (1.0 - abs(monoT - 0.5) * 2.0) * 0.24 : 0.0;
    float gray = dot(graded, vec3(0.2126, 0.7152, 0.0722)) * (1.0 - inkRim) * (1.0 - clamp(uTransBlackFade, 0.0, 1.0));
    graded = mix(graded, vec3(gray), monoT);
  }
  gl_FragColor = vec4(graded, baseSample.a);
}`

class OpticalBokehDofPass extends Pass {
  public readonly uniforms: Record<string, THREE.IUniform>
  private readonly material: THREE.ShaderMaterial
  private readonly fsQuad: FullScreenQuad
  private sceneDepthTexture: THREE.Texture | null = null

  constructor() {
    super()
    this.needsSwap = true
    this.uniforms = THREE.UniformsUtils.clone({
      tDiffuse: { value: null as THREE.Texture | null },
      tDepth: { value: null as THREE.Texture | null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uFocusDist: { value: 32.6 },
      uNear: { value: 0.5 },
      uFar: { value: 160.0 },
      uDofEnabled: { value: 1.0 },
      uNightFactor: { value: 0.0 },
      uFogStartM: { value: WS3D_FOG_START_M },
      uFogMaxOpacity: { value: 0.20 },
      uDayNightTint: { value: new THREE.Color(0xffffff) },
      uFarMistColor: { value: new THREE.Color(0xffecbf) },
      uTransActive: { value: 0.0 },
      uTransCenter: { value: new THREE.Vector2(0.5, 0.46) },
      uTransIrisPx: { value: 99999.0 },
      uTransBlackFade: { value: 0.0 },
      uTransTime: { value: 0.0 },
    })
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BOKEH_DOF_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.fsQuad = new FullScreenQuad(this.material)
  }

  public setSceneDepthTexture(depthTexture: THREE.Texture | null): void {
    this.sceneDepthTexture = depthTexture
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse!.value = readBuffer.texture
    this.uniforms.tDepth!.value = this.sceneDepthTexture ?? readBuffer.depthTexture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    if (this.clear) renderer.clear()
    this.fsQuad.render(renderer)
  }

  public override dispose(): void {
    this.material.dispose()
    this.fsQuad.dispose()
  }
}

const IGN_DITHER_FUNCS = /* glsl */ `
uniform float uIgnDitherEnabled;
float wsInterleavedGradientNoise(vec2 px) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(px, magic.xy)));
}`

const IGN_DITHER_APPLY = /* glsl */ `
#ifdef SRGB_TRANSFER
  gl_FragColor = sRGBTransferOETF( gl_FragColor );
#endif
if (uIgnDitherEnabled > 0.5) {
  float ign = wsInterleavedGradientNoise(gl_FragCoord.xy);
  gl_FragColor.rgb = clamp(gl_FragColor.rgb + vec3((ign - 0.5) / 255.0), 0.0, 1.0);
}`

function createDitheredOutputPass(): OutputPass {
  const pass = new OutputPass()
  pass.uniforms.uIgnDitherEnabled = { value: 1.0 }
  pass.material.fragmentShader = pass.material.fragmentShader
    .replace('void main() {', `${IGN_DITHER_FUNCS}\nvoid main() {`)
    .replace(/#ifdef SRGB_TRANSFER[\s\S]*?#endif/, IGN_DITHER_APPLY)
  pass.material.needsUpdate = true
  return pass
}

export class Ws3dPostPipeline {
  private readonly renderer: THREE.WebGLRenderer
  private readonly hdrTarget: THREE.WebGLRenderTarget
  private readonly rtNoDepth: THREE.WebGLRenderTarget
  private readonly composer: EffectComposer
  private readonly renderPass: RenderPass
  private readonly bloomPass: UnrealBloomPass
  private readonly dofPass: OpticalBokehDofPass
  private readonly outputPass: OutputPass
  private readonly focusVec = new THREE.Vector3()
  private readonly forwardVec = new THREE.Vector3()
  private dofEnabled = true
  private qualityBloomEnabled = true
  private qualityIgnEnabled = true
  private baseFogMaxOpacity = 0.2
  private lastPixelRatio: number
  private lastWidth = -1
  private lastHeight = -1
  private tunerOverrides: Ws3dLiveTunerOverrides = DEFAULT_WS3D_LIVE_TUNER_OVERRIDES

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    initialCamera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    this.renderer = renderer
    const safeW = Math.max(1, width)
    const safeH = Math.max(1, height)
    const pixelRatio = renderer.getPixelRatio()
    this.lastPixelRatio = pixelRatio
    this.lastWidth = safeW
    this.lastHeight = safeH
    const rtWidth = Math.max(1, Math.floor(safeW * pixelRatio))
    const rtHeight = Math.max(1, Math.floor(safeH * pixelRatio))

    const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight)
    depthTexture.type = THREE.UnsignedIntType
    depthTexture.minFilter = THREE.NearestFilter
    depthTexture.magFilter = THREE.NearestFilter

    this.hdrTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
      depthTexture,
    })
    this.rtNoDepth = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: false,
      stencilBuffer: false,
    })

    this.composer = new EffectComposer(renderer, this.hdrTarget)
    // Dispose cloned depth-bearing renderTarget2 and replace with depthless HalfFloat target (-1 depth buffer VRAM).
    this.composer.renderTarget2.dispose()
    this.composer.renderTarget2 = this.rtNoDepth
    this.composer.setSize(safeW, safeH)

    const initBloomW = Math.max(1, Math.floor(rtWidth * 0.5))
    const initBloomH = Math.max(1, Math.floor(rtHeight * 0.5))
    this.renderPass = new RenderPass(scene, initialCamera)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initBloomW, initBloomH),
      0.50,
      0.44,
      1.0,
    )
    this.dofPass = new OpticalBokehDofPass()
    this.outputPass = createDitheredOutputPass()

    ;(this.dofPass.uniforms.uResolution!.value as THREE.Vector2).set(rtWidth, rtHeight)
    this.dofPass.uniforms.uNear!.value = initialCamera.near
    this.dofPass.uniforms.uFar!.value = initialCamera.far
    this.dofPass.setSceneDepthTexture(depthTexture)

    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(this.dofPass)
    this.composer.addPass(this.outputPass)
  }

  private userDofPreference: boolean | undefined

  private syncBloomHalfSize(rtWidth: number, rtHeight: number): void {
    const halfW = Math.max(1, Math.floor(rtWidth * 0.5))
    const halfH = Math.max(1, Math.floor(rtHeight * 0.5))
    if (this.bloomPass.resolution.x === halfW && this.bloomPass.resolution.y === halfH) return
    this.bloomPass.resolution.set(halfW, halfH)
    this.bloomPass.setSize(halfW, halfH)
  }

  private syncPassStates(): void {
    const tuner = this.tunerOverrides
    if (tuner.enabled) {
      const clampedBloom = Math.max(0, Math.min(2.0, tuner.bloomStrength))
      this.bloomPass.strength = clampedBloom
      this.bloomPass.enabled = clampedBloom > 0.001
      this.outputPass.uniforms.uIgnDitherEnabled!.value = tuner.ignDitherEnabled ? 1.0 : 0.0
      const fogScale = Math.max(0, Math.min(3.0, tuner.fogOpacityScale))
      this.dofPass.uniforms.uFogMaxOpacity!.value = Math.min(0.95, this.baseFogMaxOpacity * fogScale)
    } else {
      this.bloomPass.strength = 0.5
      this.bloomPass.enabled = this.qualityBloomEnabled
      this.outputPass.uniforms.uIgnDitherEnabled!.value = this.qualityIgnEnabled ? 1.0 : 0.0
      this.dofPass.uniforms.uFogMaxOpacity!.value = this.baseFogMaxOpacity
    }
  }

  public applyQualityProfile(profile: Ws3dQualityProfile): void {
    const spec = WS3D_QUALITY_SPECS[profile]
    this.qualityBloomEnabled = spec.bloomEnabled
    this.qualityIgnEnabled = spec.ignDitherEnabled
    const effectiveDof = spec.dofEnabled && (this.userDofPreference ?? true)
    this.dofEnabled = effectiveDof
    this.dofPass.uniforms.uDofEnabled!.value = effectiveDof ? 1.0 : 0.0
    this.syncPassStates()
  }

  public applyTunerOverrides(overrides: Ws3dLiveTunerOverrides): void {
    this.tunerOverrides = overrides
    this.syncPassStates()
  }

  public setFocusWorldPos(worldPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    this.focusVec.copy(worldPos).sub(camera.position)
    this.forwardVec.set(0, 0, -1).applyQuaternion(camera.quaternion)
    this.dofPass.uniforms.uFocusDist!.value = Math.max(2.0, this.focusVec.dot(this.forwardVec))
    this.dofPass.uniforms.uNear!.value = camera.near
    this.dofPass.uniforms.uFar!.value = camera.far
  }

  public setDofEnabled(enabled: boolean): void {
    this.userDofPreference = enabled
    this.dofEnabled = enabled
    this.dofPass.uniforms.uDofEnabled!.value = enabled ? 1.0 : 0.0
  }

  public isDofEnabled(): boolean { return this.dofEnabled }
  public isBloomEnabled(): boolean { return this.bloomPass.enabled }
  public isIgnDitherEnabled(): boolean { return Number(this.outputPass.uniforms.uIgnDitherEnabled?.value ?? 0) > 0.5 }
  public getHdrRenderTarget(): THREE.WebGLRenderTarget { return this.hdrTarget }
  public getPassOrder(): readonly string[] { return this.composer.passes.map((pass) => pass.constructor.name) }

  public applyDayNight(dayNight: Ws3dDayNightState): void {
    ;(this.dofPass.uniforms.uDayNightTint!.value as THREE.Color).copy(dayNight.tintColor)
    ;(this.dofPass.uniforms.uFarMistColor!.value as THREE.Color).copy(dayNight.fogColor)
    this.dofPass.uniforms.uNightFactor!.value = dayNight.nightFactor
    this.dofPass.uniforms.uFogStartM!.value = dayNight.fogStartM
    this.baseFogMaxOpacity = dayNight.fogMaxOpacity
    this.syncPassStates()
  }

  public updateAtmosphere(
    _elapsedSec: number,
    dayNight: Ws3dDayNightState,
    _camera?: THREE.PerspectiveCamera,
    _weatherKind?: ActiveWeatherKind | string,
  ): void {
    this.applyDayNight(dayNight)
  }

  public setSize(width: number, height: number): void {
    const safeW = Math.max(1, width)
    const safeH = Math.max(1, height)
    const pixelRatio = this.renderer.getPixelRatio()
    if (safeW === this.lastWidth && safeH === this.lastHeight && pixelRatio === this.lastPixelRatio) return
    this.lastWidth = safeW
    this.lastHeight = safeH
    this.lastPixelRatio = pixelRatio
    const rtWidth = Math.max(1, Math.floor(safeW * pixelRatio))
    const rtHeight = Math.max(1, Math.floor(safeH * pixelRatio))
    ;(this.composer as unknown as { _pixelRatio: number; _width: number; _height: number })._pixelRatio = pixelRatio
    ;(this.composer as unknown as { _width: number; _height: number })._width = safeW
    ;(this.composer as unknown as { _width: number; _height: number })._height = safeH
    this.hdrTarget.setSize(rtWidth, rtHeight)
    this.rtNoDepth.setSize(rtWidth, rtHeight)
    this.syncBloomHalfSize(rtWidth, rtHeight)
    ;(this.dofPass.uniforms.uResolution!.value as THREE.Vector2).set(rtWidth, rtHeight)
    this.dofPass.setSceneDepthTexture(this.hdrTarget.depthTexture)
  }

  public setTransitionSweep(state: Ws3dTransitionSweepUniforms | null): void {
    const u = this.dofPass.uniforms
    if (!state) {
      u.uTransActive!.value = 0.0
      return
    }
    const res = u.uResolution!.value as THREE.Vector2
    const cx = Math.max(0.05, Math.min(0.95, state.centerNx))
    const cyUv = 1.0 - Math.max(0.05, Math.min(0.95, state.centerNy))
    ;(u.uTransCenter!.value as THREE.Vector2).set(cx, cyUv)
    const refX = cx * res.x
    const refY = cyUv * res.y
    const scalePx = Math.max(1, res.x / 960)
    const maxR = Math.hypot(Math.max(refX, res.x - refX), Math.max(refY, res.y - refY)) + 54 * scalePx
    u.uTransActive!.value = 1.0
    u.uTransIrisPx!.value = Math.max(0, Math.min(1, state.irisNorm01)) * maxR
    u.uTransBlackFade!.value = Math.max(0, Math.min(1, state.blackFade01))
    u.uTransTime!.value = state.timeSec
  }

  public render(): void {
    // Pin depthful hdrTarget as initial readBuffer so RenderPass always writes depth there without swapping to rtNoDepth.
    this.composer.readBuffer = this.hdrTarget
    this.composer.writeBuffer = this.rtNoDepth
    this.dofPass.setSceneDepthTexture(this.hdrTarget.depthTexture)
    this.composer.render()
  }

  public dispose(): void {
    this.bloomPass.dispose()
    this.dofPass.dispose()
    this.outputPass.dispose()
    this.hdrTarget.depthTexture?.dispose()
    this.hdrTarget.dispose()
    this.rtNoDepth.dispose()
    this.composer.dispose()
  }
}

export function syncWs3dPostPipelineForQuality(input: {
  readonly current: Ws3dPostPipeline | null
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly width: number
  readonly height: number
  readonly profile: Ws3dQualityProfile
  readonly softwareRenderer: boolean
  readonly preferredDofEnabled?: boolean
  readonly overrides: Ws3dLiveTunerOverrides
}): Ws3dPostPipeline | null {
  const { current, renderer, scene, camera, width, height, profile, softwareRenderer, preferredDofEnabled, overrides } = input
  if (!renderer || softwareRenderer || !WS3D_QUALITY_SPECS[profile].postProcessEnabled) {
    current?.dispose()
    return null
  }
  const pipeline = current ?? new Ws3dPostPipeline(renderer, scene, camera, width, height)
  pipeline.setSize(width, height)
  if (preferredDofEnabled !== undefined) {
    pipeline.setDofEnabled(preferredDofEnabled && WS3D_QUALITY_SPECS[profile].dofEnabled)
  }
  pipeline.applyQualityProfile(profile)
  pipeline.applyTunerOverrides(overrides)
  return pipeline
}
