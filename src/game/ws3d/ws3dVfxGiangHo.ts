// Phase 2 HD-2D 16 FPS Pixel Art VFX controller for all 8 Giang Ho [1] Auto Martial Skills.
// 100% lazy-loaded on first cast (zero boot preloads), zero legacy 3D meshes/bolts/decals,
// terrain-conforming 16x16 ground waves for AoE/Tides, and horizontal axial-billboard pixel projectiles.

import * as THREE from 'three'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxPixelProjectilePool, type PixelProjectileSpec } from './ws3dVfxPixelProjectiles'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined

const GIANG_HO_PRESETS = new Set([
  'gh_ngu_phong_slash',
  'gh_cuong_phong_flurry',
  'gh_truy_hon_dart',
  'gh_truy_hon_dart_hit',
  'gh_man_thien_fan',
  'gh_man_thien_fan_hit',
  'gh_bao_vu_orb',
  'gh_bao_vu_needle',
  'gh_bao_vu_needle_hit',
  'gh_toai_mach_burst',
  'gh_huyen_am_wave',
  'gh_huyen_am_wave_hit',
  'gh_that_luat_crescent',
  'gh_that_luat_crescent_hit',
  'gh_bich_hai_tide',
  'gh_bich_hai_wave_proj',
  'gh_bich_hai_3rd_wave_proj',
  'gh_bich_hai_wave_explode',
  'gh_bich_hai_echo',
  'gh_bich_hai_3rd_blossom',
])

const GIANG_HO_PROJECTILE_SPECS: Readonly<Record<string, PixelProjectileSpec>> = {
  gh_truy_hon_dart: { fxId: 'combat/gh-truy-hon-dart', lengthM: 1.92, heightM: 0.78, yLiftM: 0.96, opacity: 1, hdr: 0.96, renderOrder: 22 },
  gh_man_thien_fan: { fxId: 'combat/gh-man-thien-dart', lengthM: 1.84, heightM: 0.88, yLiftM: 0.96, opacity: 1, hdr: 0.96, renderOrder: 22 },
  gh_bao_vu_orb: { fxId: 'combat/gh-bao-vu-orb', lengthM: 1.24, heightM: 1.24, yLiftM: 1.00, billboardMode: 'upright_billboard', opacity: 1, hdr: 0.96, renderOrder: 23 },
  gh_bao_vu_needle: { fxId: 'combat/gh-bao-vu-needle', lengthM: 1.06, heightM: 0.46, yLiftM: 0.96, yJitterM: 0.085, opacity: 1, hdr: 0.96, renderOrder: 22 },
  gh_huyen_am_wave: { fxId: 'combat/gh-huyen-am-wave', lengthM: 1.88, heightM: 1.06, yLiftM: 0.98, yJitterM: 0.06, opacity: 1, hdr: 0.96, renderOrder: 22 },
  gh_that_luat_crescent: { fxId: 'combat/gh-that-luat-crescent', lengthM: 2.10, heightM: 1.14, yLiftM: 1.00, opacity: 1, hdr: 0.96, renderOrder: 22 },
  gh_bich_hai_wave_proj: { fxId: 'combat/gh-bich-hai-wave-proj', lengthM: 2.04, heightM: 1.12, yLiftM: 0.94, opacity: 0.98, hdr: 0.96, renderOrder: 22 },
  gh_bich_hai_3rd_wave_proj: { fxId: 'combat/gh-bich-hai-3rd-wave-proj', lengthM: 2.42, heightM: 1.32, yLiftM: 0.96, opacity: 0.98, hdr: 0.96, renderOrder: 23 },
}

const LAZY_PREFETCH_PROJECTILE_CAST: Readonly<Record<string, readonly string[]>> = {
  gh_truy_hon_dart: ['combat/gh-truy-hon-dart', 'combat/gh-truy-hon-hit'],
  gh_man_thien_fan: ['combat/gh-man-thien-dart', 'combat/gh-man-thien-hit'],
  gh_bao_vu_orb: ['combat/gh-bao-vu-orb', 'combat/gh-bao-vu-needle', 'combat/gh-bao-vu-hit', 'combat/gh-toai-mach-burst', 'combat/gh-toai-mach-spire'],
  gh_bao_vu_needle: ['combat/gh-bao-vu-orb', 'combat/gh-bao-vu-needle', 'combat/gh-bao-vu-hit', 'combat/gh-toai-mach-burst', 'combat/gh-toai-mach-spire'],
  gh_huyen_am_wave: ['combat/gh-huyen-am-wave', 'combat/gh-huyen-am-splash', 'combat/gh-huyen-am-hit'],
  gh_that_luat_crescent: ['combat/gh-that-luat-crescent', 'combat/gh-that-luat-hit'],
  gh_bich_hai_wave_proj: ['combat/gh-bich-hai-wave-proj', 'combat/gh-bich-hai-wave-explode', 'combat/gh-bich-hai-tide'],
  gh_bich_hai_3rd_wave_proj: ['combat/gh-bich-hai-3rd-wave-proj', 'combat/gh-bich-hai-blossom-crest', 'combat/gh-bich-hai-blossom-tide'],
}

const LAZY_PREFETCH_BY_PRESET: Readonly<Record<string, readonly string[]>> = {
  ...LAZY_PREFETCH_PROJECTILE_CAST,
  gh_ngu_phong_slash: ['combat/gh-ngu-phong-slash', 'combat/gh-ngu-phong-impact'],
  gh_cuong_phong_flurry: ['combat/gh-cuong-phong-flurry', 'combat/gh-cuong-phong-bleed'],
  gh_toai_mach_burst: ['combat/gh-toai-mach-burst', 'combat/gh-toai-mach-spire'],
  gh_bich_hai_tide: ['combat/gh-bich-hai-tide', 'combat/gh-bich-hai-wave-crash', 'combat/gh-bich-hai-echo'],
  gh_bich_hai_wave_explode: ['combat/gh-bich-hai-tide', 'combat/gh-bich-hai-wave-explode'],
  gh_bich_hai_echo: ['combat/gh-bich-hai-echo'],
  gh_bich_hai_3rd_blossom: ['combat/gh-bich-hai-blossom-tide', 'combat/gh-bich-hai-blossom-crest', 'combat/gh-bich-hai-echo'],
}

const NEEDLE_HIT_OFFSETS: readonly { readonly dx: number; readonly dy: number; readonly dz: number }[] = [
  { dx: -0.22, dy: 0.16, dz: -0.10 },
  { dx: 0.24, dy: -0.06, dz: 0.12 },
  { dx: -0.08, dy: 0.22, dz: 0.14 },
  { dx: 0.18, dy: -0.18, dz: -0.12 },
  { dx: 0.02, dy: 0.04, dz: 0.04 },
]

interface MeleeComboSpec {
  readonly slashFxId: string
  readonly impactFxId: string
  readonly fwdOffsetM: number
  readonly slashW: number
  readonly slashH: number
  readonly slashLiftY: number
  readonly impactW: number
  readonly impactH: number
  readonly impactDelaySec: number
  readonly impactFwdM: number
  readonly lightHex: number
  readonly lightRadiusM: number
  readonly lightHdr: number
  readonly hitstopMs: number
  readonly shakePx: number
}

const NGU_PHONG_MELEE: MeleeComboSpec = {
  slashFxId: 'combat/gh-ngu-phong-slash', impactFxId: 'combat/gh-ngu-phong-impact',
  fwdOffsetM: 1.44, slashW: 3.40, slashH: 2.95, slashLiftY: 1.02,
  impactW: 2.20, impactH: 1.95, impactDelaySec: 0.13, impactFwdM: 0.10,
  lightHex: 0x9ef0d8, lightRadiusM: 2.5, lightHdr: 0.72, hitstopMs: 14, shakePx: 1.6,
}

const CUONG_PHONG_MELEE: MeleeComboSpec = {
  slashFxId: 'combat/gh-cuong-phong-flurry', impactFxId: 'combat/gh-cuong-phong-bleed',
  fwdOffsetM: 1.56, slashW: 3.48, slashH: 2.56, slashLiftY: 0.94,
  impactW: 2.15, impactH: 1.90, impactDelaySec: 0.13, impactFwdM: 0.08,
  lightHex: 0xf2b458, lightRadiusM: 2.6, lightHdr: 0.76, hitstopMs: 18, shakePx: 2.2,
}

export class Ws3dVfxGiangHoController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly projectilePool: Ws3dVfxPixelProjectilePool
  private lastCamYawRad = 0
  private attackSpeedScale = 1
  private castSeed = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_GiangHoPixelVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    // Zero eager preloadIds here: all Wave 2B Giang Ho sheets lazy-load cleanly on first cast.
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 40, 'WS3D_GiangHoFlipbooks')
    this.projectilePool = new Ws3dVfxPixelProjectilePool(
      this.flipbookPool,
      assetBank.getFallbackTexture(),
      GIANG_HO_PROJECTILE_SPECS,
      48,
      'WS3D_GiangHoPixelProjectiles',
    )
    this.root.add(this.flipbookPool.root, this.projectilePool.root)
  }

  public setAttackSpeed(scale: number): void {
    if (Number.isFinite(scale) && scale > 0) {
      this.attackSpeedScale = Math.max(0.6, Math.min(2.0, scale))
    }
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool {
    return this.flipbookPool
  }

  public getProjectilePool(): Ws3dVfxPixelProjectilePool {
    return this.projectilePool
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    camYawRad: number,
  ): readonly WorldProjectileVisualState[] {
    if (this.disposed) return projectiles
    this.lastCamYawRad = camYawRad
    return this.projectilePool.syncProjectiles(projectiles, coordMapper, groundHeightFn, camYawRad)
  }

  public prefetchForEvent(evt: SkillVfxEvent): void {
    if (this.disposed) return
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    const ids = LAZY_PREFETCH_BY_PRESET[presetId]
    if (!ids) return
    for (const fxId of ids) this.flipbookPool.ensureLoaded(fxId)
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    if (this.disposed) return false
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    if (!GIANG_HO_PRESETS.has(presetId)) return false

    const prefetchIds = LAZY_PREFETCH_PROJECTILE_CAST[presetId]
    if (prefetchIds) {
      for (const fxId of prefetchIds) this.flipbookPool.ensureLoaded(fxId)
      return true
    }
    this.dispatchPreset(presetId, evt, ctx)
    return true
  }

  private dispatchPreset(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    switch (presetId) {
      case 'gh_ngu_phong_slash': this.spawnMeleeCombo(NGU_PHONG_MELEE, evt, ctx); return
      case 'gh_cuong_phong_flurry': this.spawnMeleeCombo(CUONG_PHONG_MELEE, evt, ctx); return
      case 'gh_truy_hon_dart_hit': this.spawnProjectileImpact('combat/gh-truy-hon-hit', 2.20, 2.20, 0.48, 0x78e06c, 2.8, 12, 1.4, evt, ctx); return
      case 'gh_man_thien_fan_hit': this.spawnProjectileImpact('combat/gh-man-thien-hit', 2.40, 2.40, 0.48, 0x78e88c, 3.0, 12, 1.5, evt, ctx); return
      case 'gh_bao_vu_needle_hit': this.spawnBaoVuNeedleHit(evt, ctx); return
      case 'gh_toai_mach_burst': this.spawnToaiMachClimax(evt, ctx); return
      case 'gh_huyen_am_wave_hit': this.spawnHuyenAmSplash(evt, ctx); return
      case 'gh_that_luat_crescent_hit': this.spawnProjectileImpact('combat/gh-that-luat-hit', 2.45, 2.20, 0.46, 0x6ae8d8, 3.1, 14, 1.6, evt, ctx); return
      case 'gh_bich_hai_tide': this.spawnBichHaiTide(evt, ctx); return
      case 'gh_bich_hai_wave_explode': this.spawnBichHaiWaveExplode(evt, ctx); return
      case 'gh_bich_hai_echo': this.spawnBichHaiEcho(evt, ctx); return
      case 'gh_bich_hai_3rd_blossom': this.spawnBichHaiBlossomClimax(evt, ctx); return
    }
  }

  private isWorldDirFacingScreenLeft(dirX: number, dirZ: number): boolean {
    const screenRight = dirX * Math.cos(this.lastCamYawRad) - dirZ * Math.sin(this.lastCamYawRad)
    return screenRight < 0
  }

  private resolveMeleeWorldDir(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): { readonly dirX: number; readonly dirZ: number } {
    const dx = ctx.endWx - ctx.heroWx
    const dz = ctx.endWz - ctx.heroWz
    const len = Math.hypot(dx, dz)
    if (len > 0.1) return { dirX: dx / len, dirZ: dz / len }
    const fallback = logicalAngleToWorldDir(evt.rotationRad)
    return { dirX: fallback.dirWx, dirZ: fallback.dirWz }
  }

  private spawnTerrainGroundWave(
    fxId: string,
    diamM: number,
    ttlSec: number,
    yawRad: number,
    liftM: number,
    opacity: number,
    hdr: number,
    ctx: ShaolinVfxDispatchContext,
    reuseSameFxId = false,
  ): void {
    this.flipbookPool.spawn({
      fxId, wx: ctx.endWx, wy: ctx.endY + liftM, wz: ctx.endWz,
      widthM: diamM, heightM: diamM, delaySec: 0, ttlSec,
      orientation: 'ground_flat', groundYawRad: yawRad, groundHeightFn: ctx.groundHeightFn,
      groundLiftM: liftM, opacity, hdr, renderOrder: 17, reuseSameFxId,
    })
  }

  private spawnMeleeCombo(spec: MeleeComboSpec, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const layer = evt.vfx3d?.previewLayer ?? 'full'
    const asScale = Math.max(0.6, Math.min(2.0, evt.attackSpeedScale ?? this.attackSpeedScale))
    const { dirX, dirZ } = this.resolveMeleeWorldDir(evt, ctx)
    const flipX = this.isWorldDirFacingScreenLeft(dirX, dirZ)
    const slashWx = ctx.heroWx + dirX * spec.fwdOffsetM
    const slashWz = ctx.heroWz + dirZ * spec.fwdOffsetM
    const slashY = ctx.groundHeightFn(slashWx, slashWz)
    if (layer !== 'impact_only') {
      this.flipbookPool.spawn({
        fxId: spec.slashFxId, wx: slashWx, wy: slashY + spec.slashLiftY, wz: slashWz,
        widthM: spec.slashW, heightM: spec.slashH, delaySec: 0.02 / asScale, ttlSec: 0.50 / asScale,
        flipX, orientation: 'billboard', opacity: 0.98, hdr: 0.95, renderOrder: 21,
      })
    }
    if (layer !== 'skill_only') {
      this.flipbookPool.spawn({
        fxId: spec.impactFxId, wx: ctx.endWx + dirX * spec.impactFwdM, wy: ctx.endY + 0.92, wz: ctx.endWz + dirZ * spec.impactFwdM,
        widthM: spec.impactW, heightM: spec.impactH, delaySec: layer === 'impact_only' ? 0 : spec.impactDelaySec / asScale, ttlSec: 0.44 / asScale,
        flipX, orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
      })
    }
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, spec.lightHex, spec.lightRadiusM, spec.lightHdr, ctx.nightFactor)
    ctx.onImpulse(evt.vfx3d?.hitstopMs ?? spec.hitstopMs, evt.vfx3d?.cameraShakePx ?? spec.shakePx)
  }

  private resolveAsScale(evt?: SkillVfxEvent): number {
    const raw = evt?.attackSpeedScale ?? this.attackSpeedScale
    return Number.isFinite(raw) ? Math.max(0.6, Math.min(2.0, raw)) : 1
  }

  private spawnProjectileImpact(
    fxId: string, widthM: number, heightM: number, ttlSec: number,
    lightHex: number, lightRadiusM: number, hitstopMs: number, shakePx: number,
    evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext,
  ): void {
    this.castSeed += 1
    const asScale = this.resolveAsScale(evt)
    this.flipbookPool.spawn({
      fxId, wx: ctx.endWx, wy: ctx.endY + 0.96, wz: ctx.endWz,
      widthM, heightM, delaySec: 0, ttlSec: ttlSec / asScale, flipX: (this.castSeed & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, lightHex, lightRadiusM, 0.78, ctx.nightFactor)
    ctx.onImpulse(hitstopMs, shakePx)
  }

  private spawnBaoVuNeedleHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const off = NEEDLE_HIT_OFFSETS[this.castSeed++ % NEEDLE_HIT_OFFSETS.length]!
    this.flipbookPool.spawn({
      fxId: 'combat/gh-bao-vu-hit', wx: ctx.endWx + off.dx, wy: ctx.endY + 0.96 + off.dy, wz: ctx.endWz + off.dz,
      widthM: 1.85, heightM: 1.85, delaySec: 0, ttlSec: 0.44 / asScale, flipX: (this.castSeed & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x96f28a, 2.4, 0.72, ctx.nightFactor)
    ctx.onImpulse(8, 1.0)
  }

  private spawnToaiMachClimax(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(3.2, Math.min(3.95, ctx.radiusM * 2.15))
    this.spawnTerrainGroundWave('combat/gh-toai-mach-burst', diamM, 0.56 / asScale, evt.rotationRad, 0.08, 0.98, 0.96, ctx)
    this.flipbookPool.spawn({
      fxId: 'combat/gh-toai-mach-spire', wx: ctx.endWx, wy: ctx.endY + 1.18, wz: ctx.endWz,
      widthM: 3.40, heightM: 2.92, delaySec: 0.03 / asScale, ttlSec: 0.52 / asScale, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xa4ff8a, 3.8, 0.92, ctx.nightFactor)
    ctx.onImpulse(28, 3.5)
  }

  private spawnHuyenAmSplash(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    // 54px splash radius = 2.348m visible diameter; coalesce multi-note chime splash via reuseSameFxId.
    this.spawnTerrainGroundWave('combat/gh-huyen-am-splash', 2.68, 0.50 / asScale, evt.rotationRad, 0.075, 0.98, 0.95, ctx, true)
    this.flipbookPool.spawn({
      fxId: 'combat/gh-huyen-am-hit', wx: ctx.endWx, wy: ctx.endY + 0.92, wz: ctx.endWz,
      widthM: 2.15, heightM: 1.92, delaySec: 0.02 / asScale, ttlSec: 0.44 / asScale, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.95, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x7ad7ff, 3.0, 0.80, ctx.nightFactor)
    ctx.onImpulse(14, 1.6)
  }

  private spawnBichHaiTide(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(2.75, Math.min(3.30, ctx.radiusM * 2.25))
    const ttlSec = Math.max(0.56, ctx.ttlSec) / asScale
    const { dirX, dirZ } = this.resolveMeleeWorldDir(evt, ctx)
    const flipX = this.isWorldDirFacingScreenLeft(dirX, dirZ)
    this.spawnTerrainGroundWave('combat/gh-bich-hai-tide', diamM, ttlSec, evt.rotationRad, 0.08, 0.98, 0.94, ctx)
    // PixelFX geyser (184x168, origin [92, 146] -> 62/168*2.38 = 0.878m below center -> vent grounded at endY)
    this.flipbookPool.spawn({
      fxId: 'combat/gh-bich-hai-wave-crash', wx: ctx.endWx, wy: ctx.endY + 0.88, wz: ctx.endWz,
      widthM: 2.61, heightM: 2.38, delaySec: 0, ttlSec: Math.max(0.54 / asScale, ttlSec), flipX,
      orientation: 'billboard', opacity: 0.98, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x4adcc8, 3.4, 0.85, ctx.nightFactor)
    ctx.onImpulse(22, 3.0)
  }

  private spawnBichHaiWaveExplode(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(2.90, Math.min(3.55, ctx.radiusM * 2.15))
    const ttlSec = Math.max(0.56, ctx.ttlSec) / asScale
    this.spawnTerrainGroundWave('combat/gh-bich-hai-tide', diamM, ttlSec, evt.rotationRad, 0.085, 0.98, 0.95, ctx)
    // Primary PixelFX geyser eruption (184x168, origin [92, 146] -> 62/168*2.60 = 0.960m below center -> vent grounded at endY)
    this.flipbookPool.spawn({
      fxId: 'combat/gh-bich-hai-wave-explode', wx: ctx.endWx, wy: ctx.endY + 0.96, wz: ctx.endWz,
      widthM: 2.85, heightM: 2.60, delaySec: 0, ttlSec: Math.max(0.56 / asScale, ttlSec),
      flipX: (this.castSeed++ & 1) === 1, orientation: 'billboard', opacity: 0.98, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x5ce0ff, 3.8, 0.88, ctx.nightFactor)
    ctx.onImpulse(22, 3.0)
  }

  private spawnBichHaiEcho(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(2.55, Math.min(3.10, ctx.radiusM * 2.10))
    this.spawnTerrainGroundWave('combat/gh-bich-hai-echo', diamM, Math.max(0.48, ctx.ttlSec) / asScale, evt.rotationRad + 0.55, 0.09, 0.95, 0.93, ctx)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x5ce0ff, 3.2, 0.80, ctx.nightFactor)
  }

  private spawnBichHaiBlossomClimax(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(3.65, Math.min(4.0, ctx.radiusM * 2.08))
    const ttlSec = Math.max(0.64, ctx.ttlSec) / asScale
    this.spawnTerrainGroundWave('combat/gh-bich-hai-blossom-tide', diamM, ttlSec, evt.rotationRad, 0.085, 0.98, 0.96, ctx)
    // 3rd-cast Tri-Geyser Climax (216x176, origin [108, 152] -> 64/176*3.16 = 1.149m below center -> all 3 vents grounded at endY)
    this.flipbookPool.spawn({
      fxId: 'combat/gh-bich-hai-blossom-crest', wx: ctx.endWx, wy: ctx.endY + 1.15, wz: ctx.endWz,
      widthM: 3.88, heightM: 3.16, delaySec: 0.03 / asScale, ttlSec, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 0.98, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x63d2d8, 4.2, 0.94, ctx.nightFactor)
    ctx.onImpulse(26, 3.5)
  }

  public syncCameraYaw(camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    this.flipbookPool.syncCameraYaw(camYawRad)
    this.projectilePool.syncCameraYaw(camYawRad)
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    this.flipbookPool.update(dt, camYawRad)
    this.projectilePool.update(dt, camYawRad)
  }

  public getActiveCount(): number {
    return this.flipbookPool.getActiveCount()
  }

  public getActiveProjectileCount(): number {
    return this.projectilePool.getActiveProjectileCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.flipbookPool.dispose()
    this.projectilePool.dispose()
    this.root.parent?.remove(this.root)
  }
}
