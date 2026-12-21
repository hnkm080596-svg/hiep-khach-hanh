// 1-draw-call GPU 3-tier depth-parallax snowfall with GLSL fract wrapping, 2-octave curl swirl, shelter fade, and bokeh CoC.

import * as THREE from 'three'
import { createSnowflakeAtlasTexture } from './ws3dAutumnLeafAtlas'
import { SNOW_SHELTER_GLSL_HELPER } from './ws3dLivingShaderChunks'
import type { Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import { WS3D_MAX_SHELTER_BOXES, type Ws3dShaderUniforms } from './ws3dShaders'

const MAX_SNOW_FLAKES = 2400
const SNOW_HEIGHTMAP_SIZE = 128
const TIER_SCALE_BY_QUALITY: Readonly<Record<Ws3dQualityProfile, number>> = {
  low: 0.35,
  medium: 0.65,
  high: 0.85,
  ultra: 1.0,
}
const NOOP_RAYCAST = (): void => undefined

export interface SnowGroundHeightmapResult {
  readonly texture: THREE.DataTexture
  readonly boundsVec4: THREE.Vector4
  readonly yRangeVec2: THREE.Vector2
}

export function bakeSnowGroundHeightTexture(
  bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
  getGroundHeight: (wx: number, wz: number) => number,
  disposables?: { dispose: () => void }[],
): SnowGroundHeightmapResult {
  const size = SNOW_HEIGHTMAP_SIZE
  const widthM = Math.max(1, bounds.maxX - bounds.minX)
  const depthM = Math.max(1, bounds.maxZ - bounds.minZ)
  const heights = new Float32Array(size * size)
  let minH = Infinity
  let maxH = -Infinity
  for (let r = 0; r < size; r += 1) {
    const wz = bounds.minZ + ((r + 0.5) / size) * depthM
    for (let c = 0; c < size; c += 1) {
      const wx = bounds.minX + ((c + 0.5) / size) * widthM
      const raw = getGroundHeight(wx, wz)
      const h = Number.isFinite(raw) ? raw : 0
      heights[r * size + c] = h
      if (h < minH) minH = h
      if (h > maxH) maxH = h
    }
  }
  const minY = Math.floor((Number.isFinite(minH) ? minH : 0) - 0.5)
  const spanY = Math.max(2, Math.ceil((Number.isFinite(maxH) ? maxH : 0) + 0.5) - minY)
  const rgba = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i += 1) {
    const q = Math.round(Math.max(0, Math.min(1, (heights[i]! - minY) / spanY)) * 255)
    const off = i * 4
    rgba[off] = q; rgba[off + 1] = q; rgba[off + 2] = q; rgba[off + 3] = 255
  }
  const texture = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping; texture.wrapT = THREE.ClampToEdgeWrapping
  texture.flipY = false; texture.generateMipmaps = false; texture.needsUpdate = true
  disposables?.push(texture)
  return {
    texture,
    boundsVec4: new THREE.Vector4(bounds.minX, bounds.minZ, widthM, depthM),
    yRangeVec2: new THREE.Vector2(minY, spanY),
  }
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const GPU_SNOW_VERT = /* glsl */ `
attribute vec4 aSeed;
attribute vec4 aParams;
attribute float aTier;
attribute float aVariant;
uniform float uTime;
uniform vec2 uWindOffsetXZ;
uniform float uGustEnvelope01;
uniform vec3 uFocusPos;
uniform vec3 uCamForwardXZ;
uniform float uGroundBaseY;
uniform float uFocusDist;
uniform sampler2D uGroundHeightMap;
uniform vec4 uHeightmapBounds;
uniform vec2 uHeightmapYRange;
uniform float uHasGroundHeightMap;
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vViewDist;
varying float vTier;
varying float vVariant;
varying float vEdgeFade;

float sampleSnowGroundY(vec2 worldXZ) {
  if (uHasGroundHeightMap < 0.5) return uGroundBaseY;
  vec2 hUv = clamp((worldXZ - uHeightmapBounds.xy) / max(vec2(1.0), uHeightmapBounds.zw), 0.0, 1.0);
  float h01 = texture2D(uGroundHeightMap, hUv).r;
  return uHeightmapYRange.x + h01 * uHeightmapYRange.y;
}

vec3 wsSnowCurl2Oct(vec3 p, float t) {
  float a = sin(p.y * 0.55 + p.z * 0.37 + t * 0.9) * cos(p.x * 0.43 - t * 0.6);
  float b = cos(p.x * 0.61 + p.y * 0.41 - t * 0.75) * sin(p.z * 0.49 + t * 0.85);
  float c = sin(p.z * 0.53 - p.x * 0.38 + t * 1.15);
  float o2 = cos((p.x + p.z) * 0.95 + t * 1.4) * 0.38;
  return vec3(a + o2, c * 0.24, b - o2);
}

void main() {
  vUv = uv;
  vTier = aTier;
  vVariant = aVariant;

  // Expanded 3-tier telephoto frustum slabs covering full 16:9 & 21:9 footprint (no bare upper 30m or flanks).
  vec3 span = aTier < 0.5 ? vec3(46.0, 9.0, 18.0) : (aTier < 1.5 ? vec3(76.0, 12.0, 40.0) : vec3(86.0, 14.0, 44.0));
  vec2 xzCenter = uFocusPos.xz;
  if (aTier < 0.5) xzCenter -= uCamForwardXZ.xz * clamp(uFocusDist * 0.42, 6.0, 14.0);
  else if (aTier < 1.5) xzCenter += uCamForwardXZ.xz * 6.0;
  else xzCenter += uCamForwardXZ.xz * clamp(uFocusDist * 1.05, 22.0, 35.0);

  float fallSpeed = (1.15 + aParams.x * 0.85) * (aTier < 0.5 ? 1.18 : aTier < 1.5 ? 1.0 : 0.78);
  vec2 xzOrigin = aSeed.xz * span.xz + uWindOffsetXZ;
  vec2 wrappedXZ = xzCenter + (fract((xzOrigin - xzCenter) / span.xz + 0.5) - 0.5) * span.xz;
  float localGroundY = sampleSnowGroundY(wrappedXZ);
  float tierOffsetY = aTier < 0.5 ? 4.2 : aTier < 1.5 ? 5.6 : 6.6;
  vec3 slabCenter = vec3(xzCenter.x, localGroundY + tierOffsetY, xzCenter.y);

  vec3 origin = vec3(xzOrigin.x, aSeed.y * span.y - fallSpeed * uTime, xzOrigin.y);
  vec3 wrapped = slabCenter + (fract((origin - slabCenter) / span + 0.5) - 0.5) * span;

  vec3 curl = wsSnowCurl2Oct(wrapped + aSeed.w * 7.3, uTime + aParams.y);
  float curlAmp = (0.38 + uGustEnvelope01 * 0.85) * (0.65 + 0.35 * aParams.z);
  wrapped.x += curl.x * curlAmp + sin(uTime * (1.2 + aParams.x * 0.6) + aParams.y) * 0.22;
  wrapped.z += curl.z * curlAmp + cos(uTime * (1.0 + aParams.x * 0.5) + aParams.y) * 0.22;
  wrapped.y += curl.y * 0.28;

  float finalGroundY = sampleSnowGroundY(wrapped.xz);
  vec3 finalSlabCenter = vec3(xzCenter.x, finalGroundY + tierOffsetY, xzCenter.y);
  vec3 rel = abs(wrapped - finalSlabCenter) / max(span * 0.5, vec3(0.1));
  float boxEdge = smoothstep(1.0, 0.74, max(rel.x, rel.z)) * smoothstep(1.0, 0.78, rel.y);
  float groundFade = smoothstep(finalGroundY - 0.15, finalGroundY + 0.55, wrapped.y);
  vEdgeFade = boxEdge * groundFade;
  vWorldPos = wrapped;

  float baseSize = (aTier < 0.5 ? 0.29 : (aTier < 1.5 ? 0.185 : 0.125)) * aParams.w;
  float rot = uTime * (0.4 + aParams.x * 0.7) * (aSeed.w > 0.5 ? 1.0 : -1.0) + aParams.y;
  float cr = cos(rot); float sr = sin(rot);
  vec2 rotCorner = vec2(position.x * cr - position.y * sr, position.x * sr + position.y * cr) * baseSize;

  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 worldVert = wrapped + camRight * rotCorner.x + camUp * rotCorner.y;

  vec4 mvPos = viewMatrix * vec4(worldVert, 1.0);
  vViewDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}`

const GPU_SNOW_FRAG = /* glsl */ `
uniform sampler2D uSnowAtlas;
uniform float uFocusDist;
uniform vec3 uDayNightTint;
uniform vec3 uFarMistColor;
uniform float uNightFactor;
uniform float uOpacity;
uniform vec4 uShelterBoxMin[${WS3D_MAX_SHELTER_BOXES}];
uniform vec4 uShelterBoxMax[${WS3D_MAX_SHELTER_BOXES}];
varying vec2 vUv;
varying vec3 vWorldPos;
varying float vViewDist;
varying float vTier;
varying float vVariant;
varying float vEdgeFade;

${SNOW_SHELTER_GLSL_HELPER}

void main() {
  float shelter = wsComputeShelterMask(vWorldPos);
  if (shelter >= 0.96 || vEdgeFade <= 0.01) discard;

  float idx = floor(vVariant + 0.5);
  float col = mod(idx, 2.0);
  float row = 1.0 - floor(idx * 0.5);
  vec2 cellUv = (vec2(col, row) + clamp(vUv, 0.03, 0.97)) * 0.5;
  vec4 texel = texture2D(uSnowAtlas, cellUv);

  // Analytic Circle-of-Confusion bokeh near foreground & mist attenuation in far depth slab.
  float nearCoc = clamp(((uFocusDist - 10.5) - vViewDist) / 11.5, 0.0, 1.0);
  float farCoc = clamp((vViewDist - (uFocusDist + 10.5)) / 18.0, 0.0, 1.0);
  vec2 p = (vUv - 0.5) * 2.0;
  float discDist = length(p);
  float bokehDisc = smoothstep(1.0, 0.35, discDist) * mix(0.84, 0.58, nearCoc);

  float spriteAlpha = mix(texel.a, bokehDisc, nearCoc * 0.78);
  spriteAlpha *= mix(1.0, 0.68, farCoc);
  float nearCamSafe = smoothstep(2.2, 5.2, vViewDist);
  float tierOpacity = vTier < 0.5 ? 0.78 : (vTier < 1.5 ? 0.96 : 0.74);
  float alpha = spriteAlpha * (1.0 - shelter) * vEdgeFade * nearCamSafe * tierOpacity * uOpacity;
  if (alpha < 0.015) discard;

  vec3 bokehTint = mix(vec3(0.55, 0.70, 0.86), vec3(0.86, 0.92, 0.98), smoothstep(0.95, 0.35, discDist));
  vec3 dayCol = mix(texel.rgb, bokehTint, nearCoc * 0.55);
  dayCol = mix(dayCol, max(dayCol, uFarMistColor * 0.94), farCoc * 0.34);
  vec3 tinted = dayCol * uDayNightTint * mix(1.0, 0.74, uNightFactor * 0.65);
  // Keep HDR luminance strictly < 0.90 so falling snow never triggers UnrealBloomPass threshold 1.0.
  gl_FragColor = vec4(min(tinted, vec3(0.89)), clamp(alpha, 0.0, 0.92));
}`

export class Ws3dGpuSnowfallController {
  public readonly mesh: THREE.Mesh
  private readonly geometry: THREE.InstancedBufferGeometry
  private readonly material: THREE.ShaderMaterial
  private readonly atlasTex: THREE.DataTexture
  private readonly fallbackHeightTex: THREE.DataTexture
  private readonly camFwdXZ = new THREE.Vector3(0, 0, -1)
  private readonly windOffsetXZ = new THREE.Vector2(0, 0)
  private prevElapsedSec: number | null = null
  private disposed = false
  private qualityProfile: Ws3dQualityProfile = 'high'

  constructor(sharedUniforms?: Ws3dShaderUniforms) {
    this.atlasTex = createSnowflakeAtlasTexture()
    this.fallbackHeightTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
    this.fallbackHeightTex.minFilter = THREE.LinearFilter; this.fallbackHeightTex.magFilter = THREE.LinearFilter
    this.fallbackHeightTex.needsUpdate = true
    const base = new THREE.PlaneGeometry(1, 1)
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.getIndex()
    const pos = base.getAttribute('position')
    const uv = base.getAttribute('uv')
    if (pos) geo.setAttribute('position', pos)
    if (uv) geo.setAttribute('uv', uv)
    base.dispose()

    const seeds = new Float32Array(MAX_SNOW_FLAKES * 4)
    const params = new Float32Array(MAX_SNOW_FLAKES * 4)
    const tiers = new Float32Array(MAX_SNOW_FLAKES)
    const variants = new Float32Array(MAX_SNOW_FLAKES)
    const rng = makeSeededRng(2026120)

    for (let i = 0; i < MAX_SNOW_FLAKES; i += 1) {
      const rTier = rng()
      const tier = rTier < 0.18 ? 0 : rTier < 0.74 ? 1 : 2
      tiers[i] = tier
      variants[i] = tier === 1 ? Math.floor(rng() * 4) : (rng() < 0.5 ? 1 : 3)
      seeds[i * 4] = rng()
      seeds[i * 4 + 1] = rng()
      seeds[i * 4 + 2] = rng()
      seeds[i * 4 + 3] = rng()
      params[i * 4] = 0.35 + rng() * 0.65
      params[i * 4 + 1] = rng() * Math.PI * 2
      params[i * 4 + 2] = 0.5 + rng() * 0.5
      params[i * 4 + 3] = 0.72 + rng() * 0.62
    }

    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4))
    geo.setAttribute('aTier', new THREE.InstancedBufferAttribute(tiers, 1))
    geo.setAttribute('aVariant', new THREE.InstancedBufferAttribute(variants, 1))
    geo.instanceCount = Math.round(MAX_SNOW_FLAKES * TIER_SCALE_BY_QUALITY.high)
    this.geometry = geo

    const zeroShelter = Array.from({ length: WS3D_MAX_SHELTER_BOXES }, () => new THREE.Vector4(0, 0, 0, 0))
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uSnowAtlas: { value: this.atlasTex },
        uTime: { value: 0 },
        uWindOffsetXZ: { value: new THREE.Vector2(0, 0) },
        uGustEnvelope01: { value: 0 },
        uFocusPos: { value: new THREE.Vector3() },
        uCamForwardXZ: { value: new THREE.Vector3(0, 0, -1) },
        uGroundBaseY: { value: 0 },
        uFocusDist: { value: 32.6 },
        uGroundHeightMap: { value: this.fallbackHeightTex },
        uHeightmapBounds: { value: new THREE.Vector4(-60, -48, 120, 96) },
        uHeightmapYRange: { value: new THREE.Vector2(0, 10) },
        uHasGroundHeightMap: { value: 0 },
        uDayNightTint: { value: new THREE.Color(0xffffff) },
        uFarMistColor: { value: new THREE.Color(0xdceaf6) },
        uNightFactor: { value: 0 },
        uOpacity: { value: 0.92 },
        uShelterBoxMin: sharedUniforms ? sharedUniforms.uShelterBoxMin : { value: zeroShelter },
        uShelterBoxMax: sharedUniforms ? sharedUniforms.uShelterBoxMax : { value: zeroShelter },
      },
      vertexShader: GPU_SNOW_VERT,
      fragmentShader: GPU_SNOW_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })

    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.name = 'WS3D_GpuDepthSnowfall'
    this.mesh.visible = false
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 6
    this.mesh.raycast = NOOP_RAYCAST
    this.mesh.userData.ws3dHideInReflection = true
  }

  public setQualityProfile(profile: Ws3dQualityProfile): void {
    if (this.disposed || this.qualityProfile === profile) return
    this.qualityProfile = profile
    this.geometry.instanceCount = Math.max(120, Math.round(MAX_SNOW_FLAKES * TIER_SCALE_BY_QUALITY[profile]))
  }

  public getActiveCount(): number {
    return this.mesh.visible ? this.geometry.instanceCount : 0
  }

  public setVisible(visible: boolean): void {
    if (!this.disposed) { this.mesh.visible = visible; if (!visible) this.prevElapsedSec = null }
  }

  public setGroundHeightmap(map: SnowGroundHeightmapResult | null): void {
    if (this.disposed) return
    const u = this.material.uniforms
    if (map) {
      u.uGroundHeightMap!.value = map.texture
      ;(u.uHeightmapBounds!.value as THREE.Vector4).copy(map.boundsVec4)
      ;(u.uHeightmapYRange!.value as THREE.Vector2).copy(map.yRangeVec2)
      u.uHasGroundHeightMap!.value = 1
      return
    }
    u.uGroundHeightMap!.value = this.fallbackHeightTex
    u.uHasGroundHeightMap!.value = 0
  }

  public update(input: {
    readonly elapsedSec: number
    readonly deltaSec?: number
    readonly focusPos: THREE.Vector3
    readonly cameraPos?: THREE.Vector3
    readonly camYawRad?: number
    readonly groundBaseY: number
    readonly windStrength: number
    readonly windAngleRad: number
    readonly gustEnvelope01: number
    readonly dayNightTint: THREE.Color
    readonly farMistColor: THREE.Color
    readonly nightFactor: number
  }): void {
    if (this.disposed) return
    const u = this.material.uniforms
    const safeElapsed = Number.isFinite(input.elapsedSec) ? input.elapsedSec : 0
    const rawDt = input.deltaSec !== undefined && Number.isFinite(input.deltaSec)
      ? input.deltaSec
      : this.prevElapsedSec !== null ? safeElapsed - this.prevElapsedSec : 0
    const dt = Math.max(0, Math.min(0.25, rawDt))
    this.prevElapsedSec = safeElapsed

    const safeWind = Math.max(0, Math.min(2.2, Number.isFinite(input.windStrength) ? input.windStrength : 0.5))
    const safeGust = Math.max(0, Math.min(1.5, Number.isFinite(input.gustEnvelope01) ? input.gustEnvelope01 : 0))
    const safeAngle = Number.isFinite(input.windAngleRad) ? input.windAngleRad : 0
    const windSpeedMps = safeWind * (1.0 + safeGust * 1.45) * 2.35
    this.windOffsetXZ.x += Math.cos(safeAngle) * windSpeedMps * dt
    this.windOffsetXZ.y += Math.sin(safeAngle) * windSpeedMps * dt

    u.uTime!.value = safeElapsed
    ;(u.uWindOffsetXZ!.value as THREE.Vector2).copy(this.windOffsetXZ)
    u.uGustEnvelope01!.value = safeGust
    ;(u.uFocusPos!.value as THREE.Vector3).copy(input.focusPos)
    u.uGroundBaseY!.value = Number.isFinite(input.groundBaseY) ? input.groundBaseY : 0

    if (input.cameraPos) {
      const dx = input.focusPos.x - input.cameraPos.x
      const dy = input.focusPos.y - input.cameraPos.y
      const dz = input.focusPos.z - input.cameraPos.z
      u.uFocusDist!.value = Math.max(10, Math.min(60, Math.hypot(dx, dy, dz)))
      this.camFwdXZ.set(dx, 0, dz)
      if (this.camFwdXZ.lengthSq() > 1e-4) this.camFwdXZ.normalize()
      else this.camFwdXZ.set(0, 0, -1)
    } else {
      const yaw = input.camYawRad ?? 0
      this.camFwdXZ.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize()
      u.uFocusDist!.value = 32.6
    }
    ;(u.uCamForwardXZ!.value as THREE.Vector3).copy(this.camFwdXZ)
    ;(u.uDayNightTint!.value as THREE.Color).copy(input.dayNightTint)
    ;(u.uFarMistColor!.value as THREE.Color).copy(input.farMistColor)
    u.uNightFactor!.value = input.nightFactor
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.mesh.parent?.remove(this.mesh)
    this.geometry.dispose()
    this.material.dispose()
    this.atlasTex.dispose()
    this.fallbackHeightTex.dispose()
  }
}
