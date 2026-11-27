// Zero-GC 3D VFX controller for Vo Dang #1: Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu, sword).
// Executes world-aligned two-sided Lac Anh chest-high midway Taiji open -> world-lateral Yin/Yang half-mesh bisect cleave, legacy Hit 1 -> Hit 2 elevate, E Luu Van ribbons, and R bursts.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { createGoldenCrescentBladeGeometry } from './ws3dGoldenCrescentMesh'
import { WS3D_VFX_MESH_KINDS, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import {
  applyVoDangMeshOrientation, computeVoDangEnvelopeState, createVoDangLayerMaterial,
  VO_DANG_PRESET_IMPULSES, VO_DANG_PRESET_LAYERS, type VoDangVfxLayerSpec,
} from './ws3dVfxVoDangRecipes'

const LAYER_POOL_SIZE = 40; const TARGET_TAIJI_POOL_SIZE = 8; const BISECT_POOL_SIZE = 4
const TAIJI_MATCH_RADIUS_M = 1.8; const TAIJI_FOOT_OFFSET_M = 0.05; const TAIJI_HEAD_OFFSET_M = 2.25
const LAC_ANH_MIDWAY_T = 0.52; const LAC_ANH_CHEST_HEIGHT_M = 1.18; const LAC_ANH_RENDER_ORDER = 26
const LAC_ANH_MIN_SCALE_M = 0.38; const LAC_ANH_MAX_SCALE_M = 1.48; const LAC_ANH_SPLIT_OFFSET_M = 0.58
const TAIJI_OPEN_DURATION_SEC = 0.22; const LAC_ANH_OPEN_DURATION_SEC = 0.20; const BISECT_DURATION_SEC = 0.48
const TAIJI_HOLD_UNTIL_SEC = 2.0; const TAIJI_MAX_GROUND_TTL_SEC = 2.4; const TAIJI_ELEVATE_DURATION_SEC = 0.56
const NOOP_RAYCAST = (): void => undefined; const DEG2RAD = Math.PI / 180

export type SwordTipWorldResolverFn = (outTipWorld: THREE.Vector3) => boolean
export type TargetTaijiPhase = 'ground_open' | 'elevate_close' | 'lac_anh_open'

export interface OpenTaijiMidpoint {
  readonly midWx: number; readonly midY: number; readonly midWz: number; readonly aimYawRad: number
}

export interface TargetTaijiSlotView {
  readonly active: boolean; readonly phase: TargetTaijiPhase; readonly wx: number; readonly wy: number; readonly wz: number
  readonly midWx: number; readonly midY: number; readonly midWz: number; readonly aimYawRad: number; readonly yawRad: number
  readonly elapsedSec: number; readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial
}
export type OpenTaijiSeal = TargetTaijiSlotView
export interface BisectTaijiSlotView {
  readonly active: boolean; readonly wx: number; readonly wy: number; readonly wz: number
  readonly midWx: number; readonly midY: number; readonly midWz: number
  readonly aimYawRad: number; readonly yawRad: number; readonly elapsedSec: number
  readonly yinMesh: THREE.Mesh; readonly yinMaterial: THREE.ShaderMaterial; readonly yangMesh: THREE.Mesh; readonly yangMaterial: THREE.ShaderMaterial
}
interface PooledTargetTaijiSlot extends TargetTaijiSlotView {
  active: boolean; phase: TargetTaijiPhase; wx: number; wy: number; wz: number
  midWx: number; midY: number; midWz: number; targetWx: number; targetWz: number
  aimYawRad: number; elapsedSec: number; yawRad: number; elevateStartY: number
}
interface PooledBisectTaijiSlot extends BisectTaijiSlotView {
  active: boolean; wx: number; wy: number; wz: number; midWx: number; midY: number; midWz: number
  aimYawRad: number; yawRad: number; elapsedSec: number
}
interface PooledVoDangSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial
  active: boolean; presetId: string; spec: VoDangVfxLayerSpec | null; delayRemainingSec: number; elapsedSec: number; durationSec: number
  originX: number; originY: number; originZ: number; midX: number; midY: number; midZ: number
  targetX: number; targetY: number; targetZ: number; eventYawRad: number
}
interface PendingVoDangImpulse {
  remainingSec: number; wx: number; wy: number; wz: number; rotationRad: number
  hitstopMs: number; shakePx: number; lightHex: number; lightRadiusM: number; lightIntensity: number; nightFactor: number; spawnQuyNhatCrater: boolean
}

const TMP_ANCHOR = new THREE.Vector3()

function computeHeroToTargetAimYaw(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): number {
  const dx = ctx.endWx - ctx.heroWx; const dz = ctx.endWz - ctx.heroWz
  return Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) : -evt.rotationRad + Math.PI * 0.5
}

function computeLacAnhChestMidpoint(ctx: ShaolinVfxDispatchContext, aimYawRad: number): OpenTaijiMidpoint {
  const midWx = ctx.heroWx + (ctx.endWx - ctx.heroWx) * LAC_ANH_MIDWAY_T
  const midWz = ctx.heroWz + (ctx.endWz - ctx.heroWz) * LAC_ANH_MIDWAY_T
  const midY = ctx.groundHeightFn(midWx, midWz) + LAC_ANH_CHEST_HEIGHT_M
  return { midWx, midY, midWz, aimYawRad }
}

function createGlideStreamGeometry(): THREE.BufferGeometry {
  const uSegs = 20; const vSegs = 2; const stride = vSegs + 1
  const positions = new Float32Array((uSegs + 1) * stride * 3); const uvs = new Float32Array((uSegs + 1) * stride * 2); const indices: number[] = []
  let pIdx = 0; let uvIdx = 0
  for (let iu = 0; iu <= uSegs; iu += 1) {
    const u = iu / uSegs; const z = u - 0.5; const swayX = Math.sin(u * Math.PI * 2) * 0.08 * Math.sin(u * Math.PI)
    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs; positions[pIdx++] = swayX; positions[pIdx++] = v - 0.5; positions[pIdx++] = z; uvs[uvIdx++] = u; uvs[uvIdx++] = v
    }
  }
  for (let iu = 0; iu < uSegs; iu += 1) {
    for (let iv = 0; iv < vSegs; iv += 1) {
      const a = iu * stride + iv; const b = (iu + 1) * stride + iv; indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices); geo.computeVertexNormals()
  return geo
}

function applyGlideRibbonTransform(slot: PooledVoDangSlot, spec: VoDangVfxLayerSpec): void {
  const dx = slot.targetX - slot.originX; const dz = slot.targetZ - slot.originZ
  const dist = Math.hypot(dx, dz); const spanM = Math.max(2.4, dist)
  const dirX = dist > 0.05 ? dx / dist : Math.sin(slot.eventYawRad); const dirZ = dist > 0.05 ? dz / dist : Math.cos(slot.eventYawRad)
  const lat = spec.lateralOffsetM ?? 0
  slot.mesh.position.set(slot.originX + dirX * (spanM * 0.5) - dirZ * lat, (slot.originY + slot.targetY) * 0.5 + spec.yOffset, slot.originZ + dirZ * (spanM * 0.5) + dirX * lat)
  slot.mesh.rotation.set(0, Math.atan2(dirX, dirZ), (spec.tiltRollDeg ?? 0) * DEG2RAD, 'YXZ')
  slot.mesh.scale.set(1, spec.ribbonWidthM ?? 0.44, spanM)
}

function resolveAnchorBase(out: THREE.Vector3, slot: PooledVoDangSlot, spec: VoDangVfxLayerSpec, heroWx: number, heroY: number, heroWz: number): void {
  if (spec.anchor === 'hero') { out.set(heroWx, heroY, heroWz); return }
  if (spec.anchor === 'origin') { out.set(slot.originX, slot.originY, slot.originZ); return }
  if (spec.anchor === 'midpoint') { out.set(slot.midX, slot.midY, slot.midZ); return }
  out.set(slot.targetX, slot.targetY, slot.targetZ)
}

function applyAnchoredSlotPosition(slot: PooledVoDangSlot, spec: VoDangVfxLayerSpec, t: number, heroWx: number, heroY: number, heroWz: number): void {
  resolveAnchorBase(TMP_ANCHOR, slot, spec, heroWx, heroY, heroWz)
  const yCur = spec.yEndOffset !== undefined ? spec.yOffset + (spec.yEndOffset - spec.yOffset) * t : spec.yOffset
  const loc = spec.localOffset
  if (!loc) { slot.mesh.position.set(TMP_ANCHOR.x, TMP_ANCHOR.y + yCur, TMP_ANCHOR.z); return }
  const sinY = Math.sin(slot.eventYawRad); const cosY = Math.cos(slot.eventYawRad)
  slot.mesh.position.set(TMP_ANCHOR.x - loc[0] * cosY + loc[2] * sinY, TMP_ANCHOR.y + yCur + loc[1], TMP_ANCHOR.z + loc[0] * sinY + loc[2] * cosY)
}

function computeFlatGroundYaw(spec: VoDangVfxLayerSpec, eventYawRad: number, elapsedSec: number, t: number): number {
  if (spec.alignToEventAim) return eventYawRad
  const startYaw = spec.startYawRad ?? 0
  return spec.endYawRad !== undefined ? startYaw + (spec.endYawRad - startYaw) * t : startYaw + elapsedSec * spec.rotSpeedRad
}

function createGroundShaderMesh(geo: THREE.BufferGeometry, fallback: THREE.Texture, renderOrder = 25): { readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial } {
  const material = createVoDangLayerMaterial(fallback); const mesh = new THREE.Mesh(geo, material)
  mesh.visible = false; mesh.renderOrder = renderOrder; mesh.frustumCulled = false; mesh.raycast = NOOP_RAYCAST
  return { mesh, material }
}

function resetTaijiHalfUniforms(mat: THREE.ShaderMaterial, tex: THREE.Texture): void {
  if (mat.blending !== THREE.NormalBlending || mat.side !== THREE.DoubleSide) {
    mat.blending = THREE.NormalBlending; mat.side = THREE.DoubleSide; mat.needsUpdate = true
  }
  mat.toneMapped = false; mat.depthWrite = false
  const u = mat.uniforms
  ;(u.uUvTile!.value as THREE.Vector2).set(1, 1); (u.uUvScroll!.value as THREE.Vector2).set(0, 0); (u.uColor!.value as THREE.Color).setHex(0xffffff)
  u.uCrescentMode!.value = 0; u.uRibbonFeatherMode!.value = 0; u.uDissolveMode!.value = 1
  u.uDissolve!.value = 0; u.uAlpha!.value = 0.96; u.uTime!.value = 0; u.uMap!.value = tex
}

export class Ws3dVoDangVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank; private readonly decals: Ws3dVfxDecalManager; private readonly pools: Ws3dVfxPools
  // Shared unit XY PlaneGeometry(1, 1) (+Z normal) used for world-aligned 3D Taiji discs/seams and spark billboards.
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1); private readonly flatGroundGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5)
  private readonly glideStreamGeo = createGlideStreamGeometry(); private readonly longCrescentGeo = createGoldenCrescentBladeGeometry(0.48)
  private readonly slotPool: PooledVoDangSlot[] = []; private readonly targetTaijiPool: PooledTargetTaijiSlot[] = []; private readonly bisectPool: PooledBisectTaijiSlot[] = []
  private readonly pendingImpulses: PendingVoDangImpulse[] = []
  private swordTipResolver: SwordTipWorldResolverFn | null = null
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private impulseCallback: ((hitstopMs: number, shakePx: number) => void) | null = null
  private slotCursor = 0; private taijiCursor = 0; private bisectCursor = 0; private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_VoDangVfx'; this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank; this.decals = decals; this.pools = pools; const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < LAYER_POOL_SIZE; i += 1) {
      const { mesh, material } = createGroundShaderMesh(this.billboardGeo, fallback)
      this.slotPool.push({ mesh, material, active: false, presetId: '', spec: null, delayRemainingSec: 0, elapsedSec: 0, durationSec: 0.4, originX: 0, originY: 0, originZ: 0, midX: 0, midY: 0, midZ: 0, targetX: 0, targetY: 0, targetZ: 0, eventYawRad: 0 })
      this.root.add(mesh)
    }
    for (let i = 0; i < TARGET_TAIJI_POOL_SIZE; i += 1) {
      const { mesh, material } = createGroundShaderMesh(this.flatGroundGeo, fallback)
      this.targetTaijiPool.push({ mesh, material, active: false, phase: 'ground_open', wx: 0, wy: 0, wz: 0, midWx: 0, midY: 0, midWz: 0, targetWx: 0, targetWz: 0, aimYawRad: 0, elapsedSec: 0, yawRad: 0, elevateStartY: TAIJI_FOOT_OFFSET_M })
      this.root.add(mesh)
    }
    for (let i = 0; i < BISECT_POOL_SIZE; i += 1) {
      const yin = createGroundShaderMesh(this.billboardGeo, fallback, LAC_ANH_RENDER_ORDER)
      const yang = createGroundShaderMesh(this.billboardGeo, fallback, LAC_ANH_RENDER_ORDER)
      this.bisectPool.push({ yinMesh: yin.mesh, yinMaterial: yin.material, yangMesh: yang.mesh, yangMaterial: yang.material, active: false, wx: 0, wy: 0, wz: 0, midWx: 0, midY: 0, midWz: 0, aimYawRad: 0, yawRad: 0, elapsedSec: 0 })
      this.root.add(yin.mesh, yang.mesh)
    }
  }

  public setSwordTipPositionResolver(fn: SwordTipWorldResolverFn | null): void { this.swordTipResolver = fn; void this.swordTipResolver }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    const layers = presetId ? VO_DANG_PRESET_LAYERS[presetId] : undefined
    if (!presetId || !layers) return false
    this.groundHeightFn = ctx.groundHeightFn; this.impulseCallback = ctx.onImpulse
    const eventYawRad = -evt.rotationRad + Math.PI * 0.5
    const aimYawRad = computeHeroToTargetAimYaw(evt, ctx)
    const resolvedMid = this.handleTargetTaijiSequence(presetId, ctx, aimYawRad)
    const isLacAnh = presetId === 'vd_lac_anh_open_taiji' || presetId === 'vd_lac_anh_cleave_taiji'
    const layerYawRad = isLacAnh ? resolvedMid.aimYawRad : eventYawRad
    for (const spec of layers) this.spawnLayerSlot(presetId, spec, ctx, layerYawRad, resolvedMid)
    this.scheduleImpulse(presetId, evt.rotationRad, ctx, resolvedMid)
    return true
  }

  private findActiveTargetTaiji(wx: number, wz: number): PooledTargetTaijiSlot | null {
    let best: PooledTargetTaijiSlot | null = null; let bestDist = TAIJI_MATCH_RADIUS_M + 1e-6
    for (const s of this.targetTaijiPool) {
      if (!s.active || s.phase === 'lac_anh_open') continue
      const d = Math.hypot(wx - s.wx, wz - s.wz)
      if (d <= TAIJI_MATCH_RADIUS_M && d < bestDist) { best = s; bestDist = d }
    }
    return best
  }

  private findActiveLacAnhTaiji(targetWx: number, targetWz: number, midWx: number, midWz: number): PooledTargetTaijiSlot | null {
    let best: PooledTargetTaijiSlot | null = null; let bestDist = TAIJI_MATCH_RADIUS_M + 1e-6
    for (const s of this.targetTaijiPool) {
      if (!s.active || s.phase !== 'lac_anh_open') continue
      const d = Math.min(Math.hypot(targetWx - s.targetWx, targetWz - s.targetWz), Math.hypot(midWx - s.midWx, midWz - s.midWz))
      if (d <= TAIJI_MATCH_RADIUS_M && d < bestDist) { best = s; bestDist = d }
    }
    return best
  }

  private handleTargetTaijiSequence(presetId: string, ctx: ShaolinVfxDispatchContext, aimYawRad: number): OpenTaijiMidpoint {
    const fallbackMid = computeLacAnhChestMidpoint(ctx, aimYawRad)
    if (presetId === 'vd_lac_anh_cleave_taiji') return this.spawnBisectCleave(ctx, fallbackMid)
    if (presetId === 'vd_lac_anh_open_taiji') return this.spawnLacAnhOpenTaiji(ctx, fallbackMid)
    if (presetId !== 'vd_thai_cuc_hit1_ground_bloom' && presetId !== 'vd_thai_cuc_hit2_sword_ascend') return fallbackMid

    const existing = this.findActiveTargetTaiji(ctx.endWx, ctx.endWz)
    const slot = existing ?? this.targetTaijiPool.find((s) => !s.active) ?? this.targetTaijiPool[this.taijiCursor++ % this.targetTaijiPool.length]!
    slot.wx = ctx.endWx; slot.wy = ctx.endY; slot.wz = ctx.endWz; slot.midWx = ctx.endWx; slot.midY = ctx.endY; slot.midWz = ctx.endWz
    slot.targetWx = ctx.endWx; slot.targetWz = ctx.endWz; slot.aimYawRad = aimYawRad; slot.elapsedSec = 0
    slot.mesh.geometry = this.flatGroundGeo; slot.mesh.renderOrder = 25
    resetTaijiHalfUniforms(slot.material, this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture)
    slot.material.uniforms.uDissolveMode!.value = 0

    if (presetId === 'vd_thai_cuc_hit1_ground_bloom') {
      slot.active = true; slot.phase = 'ground_open'
      if (!existing) slot.yawRad = 0
      slot.elevateStartY = ctx.endY + TAIJI_FOOT_OFFSET_M
      slot.mesh.position.set(ctx.endWx, slot.elevateStartY, ctx.endWz)
      slot.mesh.scale.set(0.3, 1, 0.3); slot.mesh.rotation.set(0, slot.yawRad, 0, 'YXZ'); slot.mesh.visible = true
      return fallbackMid
    }
    const startY = existing && slot.mesh.visible ? slot.mesh.position.y : ctx.endY + TAIJI_FOOT_OFFSET_M
    slot.active = true; slot.phase = 'elevate_close'; if (!existing) slot.yawRad = 0
    slot.elevateStartY = startY; slot.mesh.position.set(ctx.endWx, startY, ctx.endWz)
    slot.mesh.scale.set(2.4, 1, 2.4); slot.mesh.rotation.set(0, slot.yawRad, 0, 'YXZ'); slot.mesh.visible = true
    return fallbackMid
  }

  private spawnLacAnhOpenTaiji(ctx: ShaolinVfxDispatchContext, mid: OpenTaijiMidpoint): OpenTaijiMidpoint {
    const existing = this.findActiveLacAnhTaiji(ctx.endWx, ctx.endWz, mid.midWx, mid.midWz)
    const slot = existing ?? this.targetTaijiPool.find((s) => !s.active) ?? this.targetTaijiPool[this.taijiCursor++ % this.targetTaijiPool.length]!
    slot.active = true; slot.phase = 'lac_anh_open'; slot.elapsedSec = 0
    slot.aimYawRad = mid.aimYawRad; slot.yawRad = mid.aimYawRad
    slot.wx = mid.midWx; slot.wy = mid.midY; slot.wz = mid.midWz
    slot.midWx = mid.midWx; slot.midY = mid.midY; slot.midWz = mid.midWz
    slot.targetWx = ctx.endWx; slot.targetWz = ctx.endWz; slot.elevateStartY = mid.midY
    slot.mesh.geometry = this.billboardGeo; slot.mesh.renderOrder = LAC_ANH_RENDER_ORDER
    resetTaijiHalfUniforms(slot.material, this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture)
    slot.material.uniforms.uDissolveMode!.value = 0
    slot.mesh.position.set(mid.midWx, mid.midY, mid.midWz)
    slot.mesh.scale.set(LAC_ANH_MIN_SCALE_M, LAC_ANH_MIN_SCALE_M, 1)
    // PlaneGeometry(1, 1) +Z normal faces Target (sin(aimYawRad), 0, cos(aimYawRad)); -Z normal faces Hero (DoubleSide).
    slot.mesh.rotation.set(0, slot.aimYawRad, -0.48, 'YXZ')
    slot.mesh.visible = true
    return mid
  }

  private spawnBisectCleave(ctx: ShaolinVfxDispatchContext, fallbackMid: OpenTaijiMidpoint): OpenTaijiMidpoint {
    const existing = this.findActiveLacAnhTaiji(ctx.endWx, ctx.endWz, fallbackMid.midWx, fallbackMid.midWz)
    const mid: OpenTaijiMidpoint = existing
      ? { midWx: existing.midWx, midY: existing.midY, midWz: existing.midWz, aimYawRad: existing.aimYawRad }
      : fallbackMid
    if (existing) { existing.active = false; existing.mesh.visible = false }
    const b = this.bisectPool.find((s) => !s.active) ?? this.bisectPool[this.bisectCursor++ % this.bisectPool.length]!
    b.active = true; b.wx = mid.midWx; b.wy = mid.midY; b.wz = mid.midWz
    b.midWx = mid.midWx; b.midY = mid.midY; b.midWz = mid.midWz
    b.aimYawRad = mid.aimYawRad; b.yawRad = mid.aimYawRad; b.elapsedSec = 0
    resetTaijiHalfUniforms(b.yinMaterial, this.assetBank.getTexture('tex_vd_taiji_half_yin').texture)
    resetTaijiHalfUniforms(b.yangMaterial, this.assetBank.getTexture('tex_vd_taiji_half_yang').texture)
    for (const m of [b.yinMesh, b.yangMesh]) {
      m.geometry = this.billboardGeo; m.renderOrder = LAC_ANH_RENDER_ORDER
      m.position.set(mid.midWx, mid.midY, mid.midWz)
      m.scale.set(LAC_ANH_MAX_SCALE_M, LAC_ANH_MAX_SCALE_M, 1)
      m.rotation.set(0, mid.aimYawRad, 0, 'YXZ')
      m.visible = true
    }
    return mid
  }

  private stepLacAnhOpenSlot(slot: PooledTargetTaijiSlot): void {
    if (slot.elapsedSec >= TAIJI_MAX_GROUND_TTL_SEC) { slot.active = false; slot.mesh.visible = false; return }
    const uOpen = Math.min(1, slot.elapsedSec / LAC_ANH_OPEN_DURATION_SEC)
    const easeOpen = 1 - (1 - uOpen) * (1 - uOpen)
    const sc = LAC_ANH_MIN_SCALE_M + (LAC_ANH_MAX_SCALE_M - LAC_ANH_MIN_SCALE_M) * easeOpen
    const fade = slot.elapsedSec <= TAIJI_HOLD_UNTIL_SEC ? 1 : Math.max(0, 1 - (slot.elapsedSec - TAIJI_HOLD_UNTIL_SEC) / (TAIJI_MAX_GROUND_TTL_SEC - TAIJI_HOLD_UNTIL_SEC))
    const spinZ = -0.48 * (1 - easeOpen)
    slot.yawRad = slot.aimYawRad
    slot.mesh.position.set(slot.midWx, slot.midY, slot.midWz)
    slot.mesh.scale.set(sc, sc, 1)
    slot.mesh.rotation.set(0, slot.aimYawRad, spinZ, 'YXZ')
    const alpha = 0.96 * fade; slot.material.uniforms.uAlpha!.value = alpha; slot.mesh.visible = alpha > 0.008
  }

  private stepTargetTaijiSlot(slot: PooledTargetTaijiSlot, dt: number): void {
    slot.elapsedSec += dt; const u = slot.material.uniforms
    u.uMap!.value = this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture; u.uTime!.value = slot.elapsedSec
    if (slot.phase === 'lac_anh_open') { this.stepLacAnhOpenSlot(slot); return }
    if (slot.phase === 'ground_open') {
      if (slot.elapsedSec >= TAIJI_MAX_GROUND_TTL_SEC) { slot.active = false; slot.mesh.visible = false; return }
      const sc = 0.3 + 2.1 * (1 - Math.pow(1 - Math.min(1, slot.elapsedSec / TAIJI_OPEN_DURATION_SEC), 2.0))
      const fade = slot.elapsedSec <= TAIJI_HOLD_UNTIL_SEC ? 1 : Math.max(0, 1 - (slot.elapsedSec - TAIJI_HOLD_UNTIL_SEC) / (TAIJI_MAX_GROUND_TTL_SEC - TAIJI_HOLD_UNTIL_SEC))
      slot.yawRad += dt * 1.8
      slot.mesh.position.set(slot.wx, slot.wy + TAIJI_FOOT_OFFSET_M, slot.wz); slot.mesh.scale.set(sc, 1, sc); slot.mesh.rotation.set(0, slot.yawRad, 0, 'YXZ')
      const alpha = 0.96 * fade; u.uAlpha!.value = alpha; slot.mesh.visible = alpha > 0.008; return
    }
    const prog = Math.min(1, slot.elapsedSec / TAIJI_ELEVATE_DURATION_SEC)
    if (prog >= 1) { slot.active = false; slot.mesh.visible = false; return }
    const curY = slot.elevateStartY + (slot.wy + TAIJI_HEAD_OFFSET_M - slot.elevateStartY) * prog
    const sc = 2.4 * Math.pow(1 - prog, 1.15) + 0.06 * prog
    const fade = prog > 0.85 ? Math.max(0, (1 - prog) / 0.15) : 1
    slot.yawRad += dt * 4.8; slot.mesh.position.set(slot.wx, curY, slot.wz); slot.mesh.scale.set(sc, 1, sc); slot.mesh.rotation.set(0, slot.yawRad, 0, 'YXZ')
    const alpha = 0.96 * fade; u.uAlpha!.value = alpha; slot.mesh.visible = alpha > 0.008
  }

  private stepBisectSlot(b: PooledBisectTaijiSlot, dt: number): void {
    b.elapsedSec += dt; const aimYawRad = b.aimYawRad; b.yawRad = aimYawRad
    const prog = Math.min(1, b.elapsedSec / BISECT_DURATION_SEC)
    if (prog >= 1) { b.active = false; b.yinMesh.visible = false; b.yangMesh.visible = false; return }
    const ease = 1 - (1 - prog) * (1 - prog); const slideM = LAC_ANH_SPLIT_OFFSET_M * ease; const rollRad = 14 * DEG2RAD * ease
    const latX = Math.cos(aimYawRad); const latZ = -Math.sin(aimYawRad)
    // Uncoil the two interlocking S-curved Yin & Yang fish in 3D space (Yang outward-down +roll, Yin outward-up -roll).
    b.yangMesh.position.set(b.midWx - latX * slideM, b.midY - 0.18 * ease, b.midWz - latZ * slideM)
    b.yinMesh.position.set(b.midWx + latX * slideM, b.midY + 0.14 * ease, b.midWz + latZ * slideM)
    b.yangMesh.rotation.set(0, aimYawRad, rollRad, 'YXZ'); b.yinMesh.rotation.set(0, aimYawRad, -rollRad, 'YXZ')
    const noiseTex = this.assetBank.getTexture('tex_vd_ink_dissolve_noise').texture
    const hasNoise = !(noiseTex instanceof THREE.DataTexture) ? 1 : 0
    const dissolve = prog > 0.34 ? (prog - 0.34) / 0.66 : 0; const alpha = 0.96 * (prog > 0.52 ? Math.max(0, (1 - prog) / 0.48) : 1)
    const yinTex = this.assetBank.getTexture('tex_vd_taiji_half_yin').texture; const yangTex = this.assetBank.getTexture('tex_vd_taiji_half_yang').texture
    for (const [mat, tex] of [[b.yinMaterial, yinTex], [b.yangMaterial, yangTex]] as const) {
      mat.uniforms.uMap!.value = tex; mat.uniforms.uNoiseMap!.value = noiseTex; mat.uniforms.uHasNoise!.value = hasNoise
      mat.uniforms.uDissolve!.value = dissolve; mat.uniforms.uAlpha!.value = alpha; mat.uniforms.uTime!.value = b.elapsedSec
    }
    b.yinMesh.visible = alpha > 0.008; b.yangMesh.visible = alpha > 0.008
  }

  private scheduleImpulse(presetId: string, rotationRad: number, ctx: ShaolinVfxDispatchContext, mid: OpenTaijiMidpoint): void {
    const imp = VO_DANG_PRESET_IMPULSES[presetId]
    if (!imp) return
    const useMid = presetId === 'vd_lac_anh_open_taiji' || presetId === 'vd_lac_anh_cleave_taiji'
    const lWx = useMid ? mid.midWx : ctx.endWx; const lWy = useMid ? mid.midY - LAC_ANH_CHEST_HEIGHT_M : ctx.endY; const lWz = useMid ? mid.midWz : ctx.endWz
    if (imp.delaySec <= 1e-6) {
      this.pools.spawnImpactLight(lWx, lWy, lWz, imp.lightHex, imp.lightRadiusM, imp.lightIntensity, ctx.nightFactor)
      if (imp.hitstopMs > 0 || imp.shakePx > 0) ctx.onImpulse(imp.hitstopMs, imp.shakePx); return
    }
    this.pendingImpulses.push({ remainingSec: imp.delaySec, wx: lWx, wy: lWy, wz: lWz, rotationRad, hitstopMs: imp.hitstopMs, shakePx: imp.shakePx, lightHex: imp.lightHex, lightRadiusM: imp.lightRadiusM, lightIntensity: imp.lightIntensity, nightFactor: ctx.nightFactor, spawnQuyNhatCrater: Boolean(imp.spawnQuyNhatCrater) })
  }

  private spawnLayerSlot(presetId: string, spec: VoDangVfxLayerSpec, ctx: ShaolinVfxDispatchContext, eventYawRad: number, mid: OpenTaijiMidpoint): void {
    const slot = this.slotPool.find((s) => !s.active) ?? this.slotPool[this.slotCursor++ % this.slotPool.length]!
    slot.active = true; slot.presetId = presetId; slot.spec = spec
    slot.delayRemainingSec = spec.delaySec; slot.elapsedSec = 0; slot.durationSec = Math.max(0.1, spec.durationSec)
    slot.originX = ctx.heroWx; slot.originY = ctx.heroY; slot.originZ = ctx.heroWz
    slot.midX = mid.midWx; slot.midY = mid.midY - LAC_ANH_CHEST_HEIGHT_M; slot.midZ = mid.midWz
    slot.targetX = ctx.endWx; slot.targetY = ctx.endY; slot.targetZ = ctx.endWz; slot.eventYawRad = eventYawRad
    const isCrescent = spec.meshId === 'golden_crescent_blade_long'
    const isRibbonFeather = spec.kind === 'glide_ribbon' || (spec.kind === 'billboard' && spec.textureId === 'tex_vd_luu_van_ribbon')
    slot.mesh.geometry = this.resolveGeo(spec); slot.mesh.renderOrder = spec.renderOrder; slot.mesh.visible = false
    const nextBlend = spec.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending
    if (slot.material.blending !== nextBlend) { slot.material.blending = nextBlend; slot.material.needsUpdate = true }
    const u = slot.material.uniforms
    ;(u.uUvTile!.value as THREE.Vector2).set(spec.uvTile?.[0] ?? 1, spec.uvTile?.[1] ?? 1)
    ;(u.uUvScroll!.value as THREE.Vector2).set(spec.uvScroll?.[0] ?? 0, spec.uvScroll?.[1] ?? 0)
    ;(u.uColor!.value as THREE.Color).setHex(spec.colorHex).multiplyScalar(spec.hdr)
    ;(u.uEdgeColor!.value as THREE.Color).setHex(spec.edgeHex ?? 0x4fc4b4); (u.uCoreColor!.value as THREE.Color).setHex(spec.coreHex ?? 0xf8fff6)
    u.uCrescentMode!.value = isCrescent ? 1 : 0; u.uRibbonFeatherMode!.value = isRibbonFeather ? 1 : 0
    u.uDissolveMode!.value = spec.envelope === 'open_hold_fade' ? 1 : 0; u.uAlpha!.value = 0; u.uDissolve!.value = 0; u.uTime!.value = 0
  }

  private resolveGeo(spec: VoDangVfxLayerSpec): THREE.BufferGeometry {
    if (spec.kind === 'flat_ground') return this.flatGroundGeo
    if (spec.kind === 'glide_ribbon') return this.glideStreamGeo
    if (!spec.meshId) return this.billboardGeo
    if (spec.meshId === 'golden_crescent_blade_long') return this.longCrescentGeo
    if ((WS3D_VFX_MESH_KINDS as readonly string[]).includes(spec.meshId)) return this.assetBank.getMeshGeometry(spec.meshId as Ws3dVfxMeshKind)
    return this.assetBank.getCustomMeshGeometry(spec.meshId)
  }

  public update(dtSec: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec)); this.stepImpulses(dt)
    for (const tSlot of this.targetTaijiPool) if (tSlot.active) this.stepTargetTaijiSlot(tSlot, dt)
    for (const bSlot of this.bisectPool) if (bSlot.active) this.stepBisectSlot(bSlot, dt)
    for (const slot of this.slotPool) if (slot.active && slot.spec) this.stepLayerSlot(slot, dt, heroWx, heroY, heroWz, camYawRad)
  }

  private stepImpulses(dt: number): void {
    for (let i = this.pendingImpulses.length - 1; i >= 0; i -= 1) {
      const item = this.pendingImpulses[i]!; item.remainingSec -= dt
      if (item.remainingSec > 1e-6) continue
      this.pendingImpulses.splice(i, 1)
      this.pools.spawnImpactLight(item.wx, item.wy, item.wz, item.lightHex, item.lightRadiusM, item.lightIntensity, item.nightFactor)
      if (item.spawnQuyNhatCrater) {
        this.decals.spawnBurstDecal({ wx: item.wx, wz: item.wz, radiusM: 2.6, textureSlot: 'tex_tho_taiji_ink', colorHex: 0xf2d999, hdrIntensity: 1.25, blendMode: 'alpha', ttlSec: 1.65, opacity: 0.78, rotationRad: item.rotationRad, groundHeightFn: this.groundHeightFn })
      }
      if (item.hitstopMs > 0 || item.shakePx > 0) this.impulseCallback?.(item.hitstopMs, item.shakePx)
    }
  }

  private stepLayerSlot(slot: PooledVoDangSlot, dt: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number): void {
    const spec = slot.spec!
    if (slot.delayRemainingSec > 1e-6) { slot.delayRemainingSec -= dt; slot.mesh.visible = false; if (slot.delayRemainingSec > 1e-6) return }
    slot.elapsedSec += dt; const t = Math.min(1, slot.elapsedSec / slot.durationSec)
    if (t >= 1) { slot.active = false; slot.mesh.visible = false; return }
    const env = computeVoDangEnvelopeState(spec, slot.elapsedSec, slot.durationSec)
    this.applySlotTransform(slot, spec, env, t, heroWx, heroY, heroWz, camYawRad)
    const u = slot.material.uniforms; u.uMap!.value = this.assetBank.getTexture(spec.textureId).texture
    const noiseTex = spec.noiseTextureId ? this.assetBank.getTexture(spec.noiseTextureId).texture : null
    if (noiseTex) u.uNoiseMap!.value = noiseTex
    u.uHasNoise!.value = noiseTex && !(noiseTex instanceof THREE.DataTexture) ? 1 : 0
    u.uAlpha!.value = env.alpha01; u.uDissolve!.value = env.dissolve01; u.uTime!.value = slot.elapsedSec; slot.mesh.visible = env.alpha01 > 0.008
  }

  private applySlotTransform(slot: PooledVoDangSlot, spec: VoDangVfxLayerSpec, env: ReturnType<typeof computeVoDangEnvelopeState>, t: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number): void {
    if (spec.kind === 'glide_ribbon') { applyGlideRibbonTransform(slot, spec); return }
    applyAnchoredSlotPosition(slot, spec, t, heroWx, heroY, heroWz)
    slot.mesh.scale.set(env.scaleX, env.scaleY, env.scaleZ)
    if (spec.kind === 'flat_ground') { slot.mesh.rotation.set(0, computeFlatGroundYaw(spec, slot.eventYawRad, slot.elapsedSec, t), 0, 'YXZ'); return }
    if (spec.kind === 'billboard') { slot.mesh.rotation.set(0, camYawRad, slot.elapsedSec * spec.rotSpeedRad, 'YXZ'); return }
    const nextGeo = this.resolveGeo(spec); if (slot.mesh.geometry !== nextGeo) slot.mesh.geometry = nextGeo
    applyVoDangMeshOrientation(slot.mesh, spec, slot.eventYawRad, slot.elapsedSec, t)
  }

  public getActiveTargetTaijiSlots(): ReadonlyArray<TargetTaijiSlotView> { return this.targetTaijiPool.filter((s) => s.active) }
  public getActiveBisectSlots(): ReadonlyArray<BisectTaijiSlotView> { return this.bisectPool.filter((s) => s.active) }
  public getActiveSlots(): ReadonlyArray<{ readonly presetId: string; readonly spec: VoDangVfxLayerSpec; readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial; readonly elapsedSec: number }> {
    return this.slotPool.filter((s): s is PooledVoDangSlot & { readonly spec: VoDangVfxLayerSpec } => s.active && s.spec !== null)
  }
  public getActiveCount(): number {
    let count = 0
    for (const s of this.slotPool) if (s.active && s.mesh.visible) count += 1
    for (const s of this.targetTaijiPool) if (s.active && s.mesh.visible) count += 1
    for (const b of this.bisectPool) if (b.active && b.yinMesh.visible) count += 2
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.pendingImpulses.length = 0
    this.billboardGeo.dispose(); this.flatGroundGeo.dispose(); this.glideStreamGeo.dispose(); this.longCrescentGeo.dispose()
    for (const s of this.slotPool) s.material.dispose()
    for (const s of this.targetTaijiPool) s.material.dispose()
    for (const b of this.bisectPool) { b.yinMaterial.dispose(); b.yangMaterial.dispose() }
    this.slotPool.length = 0; this.targetTaijiPool.length = 0; this.bisectPool.length = 0; this.root.parent?.remove(this.root)
  }
}
