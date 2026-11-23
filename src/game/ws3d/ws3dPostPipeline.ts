// Verbatim Wandering Sword HD-2D Post-Process: Optical Bokeh DoF, 24m Start-Distance Fog, Bloom, and UE4 Grading.

import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Ws3dDayNightState } from './ws3dDayNight'

const BOKEH_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const BOKEH_FRAG = /* glsl */ `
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
varying vec2 vUv;

float linearizeViewDist(float rawDepth) {
  float zNdc = rawDepth * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - zNdc * (uFar - uNear)));
}

// Verbatim WS LV_00/LV_20_S1 color grading: WhiteTemp 8000K, Gain 1.20, Contrast 0.80, Gamma 0.60, ShadowTint (0.30,0.37,1.0), Sat 0.90, Vignette 0.72.
vec3 applyWanderingSwordGrading(vec3 col, vec2 uv) {
  vec3 warmTemp = mix(vec3(1.09, 1.01, 0.87), vec3(0.95, 0.99, 1.07), clamp(uNightFactor * 0.85, 0.0, 1.0));
  vec3 c = max(col * uDayNightTint * warmTemp, vec3(0.0));
  c *= mix(1.20, 1.36, uNightFactor);

  // UE4 ColorContrast = 0.80 around 0.18 mid-grey lifts deep shadows before midtone gamma deepens stones.
  c = pow(max(c / 0.18, vec3(0.0)), vec3(0.80)) * 0.18;

  // UE4 ColorGamma = 0.60 calibrated for linear HDR + ColorGammaShadows (0.30, 0.37, 1.00) cool indigo darks.
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shadowMask = 1.0 - smoothstep(0.02, 0.30, luma);
  vec3 shadowTint = vec3(1.0 - 0.24 * shadowMask, 1.0 - 0.17 * shadowMask, 1.0 + 0.20 * shadowMask);
  float midExp = mix(1.28, 1.04, uNightFactor);
  c = pow(max(c, vec3(0.0)), vec3(midExp)) * shadowTint * mix(1.30, 1.12, uNightFactor);

  // UE4 ColorSaturation = 0.90 painterly restraint.
  float postLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(postLuma), c, 0.90);

  // UE4 VignetteIntensity = 0.72 cinematic diorama edge framing.
  vec2 vPos = (uv - 0.5) * 2.0;
  float vig = pow(clamp(1.0 - dot(vPos, vPos) * 0.14 * 0.72, 0.0, 1.0), 2.0);
  return max(c * vig, vec3(0.0));
}

void main() {
  vec4 baseSample = texture2D(tDiffuse, vUv);
  vec3 centerCol = baseSample.rgb;
  float centerRawDepth = texture2D(tDepth, vUv).r;
  float centerDist = linearizeViewDist(centerRawDepth);

  // Exact WS BP_SceneHero + LV_00 DoF: focalRegion 8.0m (+/-4.0m), nearTransition 12.0m, farTransition 32.0m, scale 0.20.
  if (uDofEnabled > 0.5) {
    float nearBound = uFocusDist - 4.0;
    float farBound = uFocusDist + 4.0;
    float centerNearCoc = clamp((nearBound - centerDist) / 12.0, 0.0, 1.0);
    float centerFarCoc = clamp((centerDist - farBound) / 32.0, 0.0, 1.0);

    vec2 pxSize = 1.0 / max(uResolution, vec2(1.0));
    float nearRadiusPx = 5.2;
    float farRadiusPx = centerFarCoc * 6.4;

    vec3 nearInteriorAccum = vec3(0.0);
    float nearInteriorWeight = 0.0;
    vec3 nearScatterAccum = vec3(0.0);
    float nearScatterWeight = 0.0;
    vec3 farAccum = centerCol * (1.0 - centerNearCoc);
    float farWeightSum = 1.0 - centerNearCoc;

    const float GOLDEN_ANGLE = 2.39996323;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 16.0);
      float theta = fi * GOLDEN_ANGLE;
      vec2 unitDir = vec2(cos(theta), sin(theta)) * r;

      vec2 nearUv = clamp(vUv + unitDir * nearRadiusPx * pxSize, vec2(0.001), vec2(0.999));
      float nDist = linearizeViewDist(texture2D(tDepth, nearUv).r);
      float nCoc = clamp((nearBound - nDist) / 12.0, 0.0, 1.0);
      vec3 nCol = texture2D(tDiffuse, nearUv).rgb;

      if (centerNearCoc > 0.005) {
        float w = 1.0 - 0.35 * step(centerDist + 1.5, nDist);
        nearInteriorAccum += nCol * w;
        nearInteriorWeight += w;
      } else if (nCoc > 0.02 && nDist < centerDist - 1.2) {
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
      float coverage = smoothstep(0.05, 1.0, clamp(nearScatterWeight / 16.0, 0.0, 1.0)) * 0.72;
      midCol = mix(midCol, nearScatterAccum / nearScatterWeight, coverage);
    }
    centerCol = midCol;
  }

  // Exact WS Start-Distance Fog (StartDistance = 24m, MaxOpacity = 0.20 day / 0.26 night; 0% haze on courtyard).
  if (centerRawDepth < 0.9999 && centerDist > uFogStartM) {
    float fogRamp = smoothstep(uFogStartM, uFogStartM + 58.0, centerDist);
    centerCol = mix(centerCol, uFarMistColor, fogRamp * uFogMaxOpacity);
  }

  gl_FragColor = vec4(applyWanderingSwordGrading(centerCol, vUv), baseSample.a);
}`

class OpticalBokehDofPass extends Pass {
  public readonly uniforms: Record<string, THREE.IUniform>
  private readonly material: THREE.ShaderMaterial
  private readonly fsQuad: FullScreenQuad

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
      uFogStartM: { value: 34.0 },
      uFogMaxOpacity: { value: 0.20 },
      uDayNightTint: { value: new THREE.Color(0xffffff) },
      uFarMistColor: { value: new THREE.Color(0xffecbf) },
    })
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: BOKEH_VERT,
      fragmentShader: BOKEH_FRAG,
      depthTest: false,
      depthWrite: false,
    })
    this.fsQuad = new FullScreenQuad(this.material)
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse!.value = readBuffer.texture
    this.uniforms.tDepth!.value = readBuffer.depthTexture
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    if (this.clear) renderer.clear()
    this.fsQuad.render(renderer)
  }

  public override dispose(): void {
    this.material.dispose()
    this.fsQuad.dispose()
  }
}

export class Ws3dPostPipeline {
  private readonly renderer: THREE.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly renderPass: RenderPass
  private readonly bloomPass: UnrealBloomPass
  private readonly dofPass: OpticalBokehDofPass
  private readonly outputPass: OutputPass
  private readonly focusVec = new THREE.Vector3()
  private readonly forwardVec = new THREE.Vector3()

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    initialCamera: THREE.PerspectiveCamera,
    width: number,
    height: number,
  ) {
    this.renderer = renderer
    const pixelRatio = renderer.getPixelRatio()
    const rtWidth = Math.max(1, Math.floor(width * pixelRatio))
    const rtHeight = Math.max(1, Math.floor(height * pixelRatio))

    const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight)
    depthTexture.type = THREE.UnsignedIntType
    depthTexture.minFilter = THREE.NearestFilter
    depthTexture.magFilter = THREE.NearestFilter

    const hdrTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
      depthTexture,
    })

    this.composer = new EffectComposer(renderer, hdrTarget)
    this.composer.setPixelRatio(pixelRatio)
    this.composer.setSize(Math.max(1, width), Math.max(1, height))

    this.renderPass = new RenderPass(scene, initialCamera)
    // Verbatim WS BloomIntensity = 0.50 @ BloomThreshold = 1.0.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.50, 0.44, 1.0)
    this.dofPass = new OpticalBokehDofPass()
    this.outputPass = new OutputPass()
    ;(this.dofPass.uniforms.uResolution!.value as THREE.Vector2).set(rtWidth, rtHeight)
    this.dofPass.uniforms.uNear!.value = initialCamera.near
    this.dofPass.uniforms.uFar!.value = initialCamera.far

    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(this.dofPass)
    this.composer.addPass(this.outputPass)
  }

  public setFocusWorldPos(worldPos: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    this.focusVec.copy(worldPos).sub(camera.position)
    this.forwardVec.set(0, 0, -1).applyQuaternion(camera.quaternion)
    this.dofPass.uniforms.uFocusDist!.value = Math.max(2.0, this.focusVec.dot(this.forwardVec))
    this.dofPass.uniforms.uNear!.value = camera.near
    this.dofPass.uniforms.uFar!.value = camera.far
  }

  public applyDayNight(dayNight: Ws3dDayNightState): void {
    ;(this.dofPass.uniforms.uDayNightTint!.value as THREE.Color).copy(dayNight.tintColor)
    ;(this.dofPass.uniforms.uFarMistColor!.value as THREE.Color).copy(dayNight.fogColor)
    this.dofPass.uniforms.uNightFactor!.value = dayNight.nightFactor
    this.dofPass.uniforms.uFogStartM!.value = dayNight.fogStartM
    this.dofPass.uniforms.uFogMaxOpacity!.value = dayNight.fogMaxOpacity
  }

  public setSize(width: number, height: number): void {
    const safeW = Math.max(1, width)
    const safeH = Math.max(1, height)
    const pixelRatio = this.renderer.getPixelRatio()
    this.composer.setSize(safeW, safeH)
    ;(this.dofPass.uniforms.uResolution!.value as THREE.Vector2).set(
      Math.max(1, Math.floor(safeW * pixelRatio)),
      Math.max(1, Math.floor(safeH * pixelRatio)),
    )
  }

  public render(): void {
    this.composer.render()
  }

  public dispose(): void {
    this.bloomPass.dispose()
    this.dofPass.dispose()
    this.outputPass.dispose()
    this.composer.dispose()
  }
}
