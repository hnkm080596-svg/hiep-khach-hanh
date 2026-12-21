// Shared Shaolin 3D VFX shader constants and one-shot burst spawners for La Han Ban Nhuoc Cong.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'

export const SHAOLIN_VAN_PHAT_LAND_DELAY_SEC = 0.25
export const SHAOLIN_NHU_LAI_SKY_Y_M = 5.6
export const SHAOLIN_NHU_LAI_GROUND_Y_M = 0.22

export const SHAOLIN_PALM_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
void main() {
  vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal); vViewDirW = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

export const SHAOLIN_PALM_FRAG = /* glsl */ `
uniform sampler2D uCausticsMap; uniform float uTime; uniform float uOpacity;
varying vec2 vUv; varying vec3 vNormalW; varying vec3 vViewDirW;
void main() {
  float c1 = texture2D(uCausticsMap, vUv * 2.1 + vec2(uTime * 0.35, -uTime * 0.65)).r;
  float c2 = texture2D(uCausticsMap, vUv * 3.4 + vec2(-uTime * 0.25, uTime * 0.50)).r;
  float glitter = clamp(c1 * 0.65 + c2 * 0.65, 0.0, 1.2);
  float fresnel = pow(1.0 - clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0), 2.1);
  vec3 rgb = vec3(1.0, 0.64, 0.16) * (0.6 + glitter * 0.65) + vec3(1.42, 1.12, 0.42) * fresnel * 1.25;
  float alpha = clamp(0.42 + fresnel * 0.5 + glitter * 0.2, 0.0, 0.92) * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(rgb, alpha);
}`

export interface ShaolinVfxDispatchContext {
  readonly endWx: number
  readonly endY: number
  readonly endWz: number
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly radiusM: number
  readonly ttlSec: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly onImpulse: (hitstopMs: number, shakePx: number) => void
}

const NOOP_RAYCAST = (): void => undefined

export function createAdditiveGoldRing(
  geo: THREE.BufferGeometry,
  map: THREE.Texture,
  renderOrder: number,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    map,
    color: 0xffd568,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.raycast = NOOP_RAYCAST
  return { mesh, material }
}

export function spawnShaolinJabBurst(pools: Ws3dVfxPools, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
  pools.spawnMeshFx({
    meshKind: 'thrust_cone', textureSlot: 'tex_slash_daoguang_ribbon', colorHex: 0xffd568, hdrIntensity: 1.32, opacityScale: 0.78,
    wx: ctx.endWx, wy: ctx.endY + 1.05, wz: ctx.endWz, rotationRad: evt.rotationRad, scaleM: Math.min(1.15, ctx.radiusM * 0.48), ttlSec: 0.2,
  })
  pools.spawnMeshFx({
    meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', colorHex: 0xf2a83b, hdrIntensity: 1.28, opacityScale: 0.78,
    wx: ctx.endWx, wy: ctx.endY + 1.05, wz: ctx.endWz, rotationRad: evt.rotationRad, scaleM: Math.max(0.35, Math.min(0.52, ctx.radiusM * 0.22)), ttlSec: 0.14,
  })
  pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xffd568, 2.6, 1.3, ctx.nightFactor)
}

export function spawnShaolinHookBurst(pools: Ws3dVfxPools, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
  pools.spawnMeshFx({
    meshKind: 'slash_arc_wide', textureSlot: 'tex_thrust_wind_cut', colorHex: 0xffd568, hdrIntensity: 1.18, opacityScale: 0.85,
    wx: ctx.endWx, wy: ctx.endY + 1.08, wz: ctx.endWz, rotationRad: evt.rotationRad, scaleM: Math.min(1.22, ctx.radiusM * 0.65), ttlSec: 0.24,
  })
  pools.spawnMeshFx({
    meshKind: 'slash_arc_crescent', textureSlot: 'tex_util_ink_splash', colorHex: 0xf2a83b, hdrIntensity: 0.85, opacityScale: 0.76, blendMode: 'alpha',
    wx: ctx.endWx, wy: ctx.endY + 1.12, wz: ctx.endWz, rotationRad: evt.rotationRad + 0.2, scaleM: Math.min(1.12, ctx.radiusM * 0.56), ttlSec: 0.2,
  })
  pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xf2a83b, 3.0, 1.25, ctx.nightFactor)
  ctx.onImpulse(0, 1.2)
}

export function spawnShaolinShoulderImpact(
  pools: Ws3dVfxPools,
  decals: Ws3dVfxDecalManager,
  evt: SkillVfxEvent,
  ctx: ShaolinVfxDispatchContext,
): void {
  pools.spawnMeshFx({
    meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flashes_7x4', colorHex: 0xffcf60, hdrIntensity: 1.22, opacityScale: 0.82,
    wx: ctx.endWx, wy: ctx.endY + 1.05, wz: ctx.endWz, rotationRad: evt.rotationRad, scaleM: Math.max(0.42, Math.min(0.68, ctx.radiusM * 0.3)), ttlSec: 0.16,
  })
  decals.spawnBurstDecal({
    wx: ctx.endWx, wz: ctx.endWz, radiusM: Math.min(1.25, ctx.radiusM * 0.65), textureSlot: 'tex_fx_fog_dust_8x8',
    colorHex: 0xd4a962, hdrIntensity: 1.02, blendMode: 'alpha', ttlSec: 0.42, opacity: 0.72, rows: 8, cols: 8, groundHeightFn: ctx.groundHeightFn,
  })
  pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xffcf60, 3.8, 1.25, ctx.nightFactor)
  ctx.onImpulse(25, 3.0)
}

export function spawnShaolinBanNhuoc3rdTouchdown(
  pools: Ws3dVfxPools,
  decals: Ws3dVfxDecalManager,
  targetWx: number,
  targetY: number,
  targetWz: number,
  radiusM: number,
  rotationRad: number,
  nightFactor: number,
  groundHeightFn: (wx: number, wz: number) => number,
): void {
  const clampedR = Math.min(1.85, Math.max(1.1, radiusM))
  pools.spawnMeshFx({
    meshKind: 'shockwave_ring', textureSlot: 'tex_kim_vajra_ring', colorHex: 0xffd76a, hdrIntensity: 1.12, opacityScale: 0.56,
    wx: targetWx, wy: targetY + 0.12, wz: targetWz, rotationRad, scaleM: clampedR * 0.94, ttlSec: 0.34,
  })
  decals.spawnBurstDecal({
    wx: targetWx, wz: targetWz, radiusM: clampedR * 0.88, textureSlot: 'tex_tho_ground_crater',
    colorHex: 0xd9a248, hdrIntensity: 0.92, blendMode: 'alpha', ttlSec: 0.45, opacity: 0.72, rotationRad, groundHeightFn,
  })
  decals.spawnBurstDecal({
    wx: targetWx, wz: targetWz, radiusM: clampedR, textureSlot: 'tex_kim_decal_seal',
    colorHex: 0xffd76a, hdrIntensity: 1.08, blendMode: 'additive', ttlSec: 0.45, opacity: 0.64, rotationRad, groundHeightFn,
  })
  pools.spawnImpactLight(targetWx, targetY, targetWz, 0xffcf5c, 4.4, 1.05, nightFactor)
}

export function spawnShaolinNhuLaiTouchdownDecals(
  pools: Ws3dVfxPools,
  decals: Ws3dVfxDecalManager,
  targetWx: number,
  targetY: number,
  targetWz: number,
  radiusM: number,
  rotationRad: number,
  nightFactor: number,
  groundHeightFn: (wx: number, wz: number) => number,
  fastMode = false,
): void {
  pools.spawnMeshFx({
    meshKind: 'shockwave_ring', textureSlot: 'tex_kim_vajra_ring', colorHex: 0xffcf5c, hdrIntensity: 1.24, opacityScale: 0.62,
    wx: targetWx, wy: targetY + 0.14, wz: targetWz, rotationRad, scaleM: radiusM * 1.08, ttlSec: 0.38,
  })
  decals.spawnBurstDecal({
    wx: targetWx, wz: targetWz, radiusM: radiusM * 0.95, textureSlot: fastMode ? 'tex_tho_ground_crater' : 'tex_tho_crater_line',
    colorHex: 0xe6ad48, hdrIntensity: 1.18, blendMode: 'alpha', ttlSec: fastMode ? 0.95 : 1.8, opacity: 0.92, rotationRad, groundHeightFn,
  })
  decals.spawnBurstDecal({
    wx: targetWx, wz: targetWz, radiusM: radiusM * 1.08, textureSlot: 'tex_kim_decal_seal',
    colorHex: 0xffcf5c, hdrIntensity: 1.22, blendMode: 'additive', ttlSec: fastMode ? 1.15 : 5.0, opacity: 0.66, rotationRad, groundHeightFn,
  })
  pools.spawnImpactLight(targetWx, targetY, targetWz, 0xffcf5c, 5.6, 1.05, nightFactor)
}

export interface ExpandingRingWaveState {
  active: boolean; elapsedSec: number; ttlSec: number; wx: number; wy: number; wz: number; maxRadiusM: number
}

export function stepThietBoExpandingWave(
  dt: number,
  w: ExpandingRingWaveState,
  mesh: THREE.Mesh,
  mat: THREE.MeshBasicMaterial,
  tex: THREE.Texture,
): void {
  if (!w.active) { mesh.visible = false; return }
  w.elapsedSec += dt
  const t = Math.min(1, w.elapsedSec / w.ttlSec)
  if (t >= 1) { w.active = false; mesh.visible = false; return }
  const ease = 1 - (1 - t) * (1 - t)
  const r = 0.85 + (w.maxRadiusM - 0.85) * ease
  if (mat.map !== tex) swapWs3dMaterialMap(mat, tex)
  mat.opacity = (t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85)) * 0.82
  mesh.visible = true; mesh.position.set(w.wx, w.wy, w.wz); mesh.scale.setScalar(r)
}
