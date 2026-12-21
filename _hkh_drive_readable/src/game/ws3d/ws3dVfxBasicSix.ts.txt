// Pooled 16 FPS HD-2D combat VFX controller for all 6 Origin Basic Martial Skills:
// Quyen (3 chest imprints), Dao (heavy cleave), Con (pixelized Co Long staff smash + impact shockring),
// Kiem (silver-mist slash+impact), Am Khi (3-dart +/-12 deg fan at [1.45, 0.95, 0.35]m), and Cam (360-deg wave).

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

export const BASIC_CON_IMPACT_FRAME_DELAY_SEC = 0.2075
const BASIC_AM_KHI_ELEVATIONS_M: readonly [number, number, number] = [1.45, 0.95, 0.35]

const BASIC_SIX_FX_IDS: readonly string[] = [
  'combat/basic-fist-imprint',
  'combat/basic-dao-cleave',
  'combat/basic-con-sweep',
  'combat/basic-con-shockring',
  'combat/sword-slash',
  'combat/sword-impact',
  'combat/basic-amkhi-ray',
  'combat/basic-amkhi-hit',
  'combat/basic-cam-wave',
]

const BASIC_SIX_PRESETS = new Set([
  'basic_quyen_imprint_1',
  'basic_quyen_imprint_2',
  'basic_quyen_imprint_3',
  'basic_dao_arc',
  'basic_con_sweep',
  'basic_con_shockring',
  'basic_kiem_crescent',
  'basic_amkhi_bolt',
  'basic_amkhi_bolt_hit',
  'basic_tieu_ripple',
  'basic_tieu_ripple_hit',
])

const BASIC_SIX_PROJECTILE_SPECS: Readonly<Record<string, PixelProjectileSpec>> = {
  basic_amkhi_bolt: {
    fxId: 'combat/basic-amkhi-ray',
    lengthM: 1.55,
    heightM: 0.44,
    yLiftM: 0.95,
    yLiftLevelsM: BASIC_AM_KHI_ELEVATIONS_M,
    opacity: 1,
    hdr: 0.96,
    renderOrder: 22,
  },
}

const FIST_OFFSETS: readonly { readonly dx: number; readonly dy: number; readonly dz: number }[] = [
  { dx: -0.34, dy: 0.28, dz: -0.14 },
  { dx: 0.30, dy: 0.08, dz: 0.16 },
  { dx: -0.12, dy: -0.24, dz: 0.22 },
  { dx: 0.34, dy: -0.16, dz: -0.18 },
  { dx: 0.06, dy: 0.30, dz: 0.06 },
]
const FIST_SCALES: readonly [number, number, number] = [1.12, 1.32, 1.54]

export class Ws3dVfxBasicSixController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly projectilePool: Ws3dVfxPixelProjectilePool
  private lastCamYawRad = 0
  private attackSpeedScale = 1
  private castSeed = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_BasicSixCombatVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 20, 'WS3D_BasicSixFlipbooks')
    this.flipbookPool.preloadIds(BASIC_SIX_FX_IDS)
    this.projectilePool = new Ws3dVfxPixelProjectilePool(
      this.flipbookPool,
      assetBank.getFallbackTexture(),
      BASIC_SIX_PROJECTILE_SPECS,
      16,
      'WS3D_BasicSixProjectiles',
      (p) => (p.skillId === 'skill_basic_am_khi' ? BASIC_SIX_PROJECTILE_SPECS.basic_amkhi_bolt : undefined),
    )
    this.root.add(this.flipbookPool.root, this.projectilePool.root)
  }

  public setAttackSpeed(scale: number): void {
    if (Number.isFinite(scale) && scale > 0.1) {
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
    return this.projectilePool.syncProjectiles(projectiles, coordMapper, groundHeightFn, camYawRad)
  }

  public filterProjectiles(projectiles: readonly WorldProjectileVisualState[]): readonly WorldProjectileVisualState[] {
    if (projectiles.length === 0) return projectiles
    let hasAmKhi = false
    for (const p of projectiles) {
      if (p.vfx3d?.presetId === 'basic_amkhi_bolt' || p.skillId === 'skill_basic_am_khi') {
        hasAmKhi = true
        break
      }
    }
    return hasAmKhi
      ? projectiles.filter((p) => p.vfx3d?.presetId !== 'basic_amkhi_bolt' && p.skillId !== 'skill_basic_am_khi')
      : projectiles
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    if (!BASIC_SIX_PRESETS.has(presetId)) return false

    if (presetId.startsWith('basic_quyen_imprint_')) {
      this.spawnQuyenThreeImprints(evt, ctx)
    } else if (presetId === 'basic_dao_arc') {
      this.spawnBasicDaoSlash(evt, ctx)
    } else if (presetId === 'basic_con_sweep') {
      this.spawnBasicConSmash(evt, ctx)
    } else if (presetId === 'basic_con_shockring') {
      this.spawnBasicConShockring(evt, ctx, 0)
    } else if (presetId === 'basic_kiem_crescent') {
      this.spawnBasicKiemSlash(evt, ctx)
    } else if (presetId === 'basic_amkhi_bolt') {
      // 3-dart +/-12 deg fan at [1.45, 0.95, 0.35]m renders via projectilePool.syncProjectiles.
      this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY + 0.95, ctx.heroWz, 0xd8ecff, 1.8, 0.45, ctx.nightFactor)
    } else if (presetId === 'basic_amkhi_bolt_hit') {
      this.spawnBasicAmKhiHit(evt, ctx)
    } else if (presetId === 'basic_tieu_ripple') {
      this.spawnBasicCamWave(evt, ctx)
    }
    return true
  }

  private resolveAsScale(evt?: SkillVfxEvent): number {
    const raw = evt?.attackSpeedScale ?? this.attackSpeedScale
    return Number.isFinite(raw) ? Math.max(0.6, Math.min(2.0, raw)) : 1
  }

  private isFacingScreenLeft(rotRad: number): boolean {
    const { dirWx, dirWz } = logicalAngleToWorldDir(rotRad)
    const screenRight = dirWx * Math.cos(this.lastCamYawRad) - dirWz * Math.sin(this.lastCamYawRad)
    return screenRight < 0
  }

  private spawnQuyenThreeImprints(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    this.castSeed += 1
    const haste = this.resolveAsScale(evt)
    const base = this.castSeed * 3
    for (let i = 0; i < 3; i += 1) {
      const off = FIST_OFFSETS[(base + i * 2) % FIST_OFFSETS.length]!
      const scaleM = FIST_SCALES[(base + i) % 3]!
      this.flipbookPool.spawn({
        fxId: 'combat/basic-fist-imprint',
        wx: ctx.endWx + off.dx,
        wy: ctx.endY + 0.84 + off.dy,
        wz: ctx.endWz + off.dz,
        widthM: scaleM,
        heightM: scaleM,
        delaySec: (0.02 + i * 0.075) / haste,
        ttlSec: 0.44 / haste,
        flipX: ((this.castSeed + i) & 1) === 1,
        orientation: 'billboard',
        opacity: 1,
        hdr: 0.94,
        renderOrder: 22,
      })
    }
  }

  private spawnBasicDaoSlash(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const haste = this.resolveAsScale(evt)
    const { dirWx: dirX, dirWz: dirZ } = logicalAngleToWorldDir(evt.rotationRad)
    const fxWx = ctx.heroWx + dirX * 1.15
    const fxWz = ctx.heroWz + dirZ * 1.15
    const fxWy = ctx.groundHeightFn(fxWx, fxWz)
    this.flipbookPool.spawn({
      fxId: 'combat/basic-dao-cleave',
      wx: fxWx,
      wy: fxWy + 0.90,
      wz: fxWz,
      widthM: 3.05,
      heightM: 2.42,
      delaySec: 0.03 / haste,
      ttlSec: 0.48 / haste,
      flipX: this.isFacingScreenLeft(evt.rotationRad),
      orientation: 'billboard',
      opacity: 0.98,
      hdr: 0.95,
      renderOrder: 21,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xe8c488, 2.4, 0.72, ctx.nightFactor)
  }

  private spawnBasicConSmash(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const layer = evt.vfx3d?.previewLayer ?? 'full'
    const { dirWx: dirX, dirWz: dirZ } = logicalAngleToWorldDir(evt.rotationRad)
    const haste = this.resolveAsScale(evt)
    const staffWx = ctx.heroWx + dirX * 1.18
    const staffWz = ctx.heroWz + dirZ * 1.18
    const staffFloorY = ctx.groundHeightFn(staffWx, staffWz)
    // Pixelized Co Long wp4002a_staff.glb overhead slam landing dead-flat horizontal on ground at F3 (~0.2075s / haste).
    if (layer !== 'impact_only') {
      this.flipbookPool.spawn({
        fxId: 'combat/basic-con-sweep',
        wx: staffWx,
        wy: staffFloorY + 0.98,
        wz: staffWz,
        widthM: 3.55,
        heightM: 3.10,
        delaySec: 0,
        ttlSec: 0.50 / haste,
        flipX: this.isFacingScreenLeft(evt.rotationRad),
        orientation: 'billboard',
        opacity: 1,
        hdr: 0.95,
        renderOrder: 22,
      })
    }
    const impactDelaySec = layer === 'impact_only' ? 0 : BASIC_CON_IMPACT_FRAME_DELAY_SEC / haste
    const impactWx = ctx.endWx
    const impactWz = ctx.endWz
    if (layer !== 'skill_only') {
      this.spawnBasicConShockring(
        evt,
        { ...ctx, endWx: impactWx, endWz: impactWz, endY: ctx.groundHeightFn(impactWx, impactWz) },
        impactDelaySec,
      )
    }
    this.pools.spawnImpactLight(impactWx, ctx.groundHeightFn(impactWx, impactWz), impactWz, 0xe2be7a, 2.6, 0.74, ctx.nightFactor)
  }

  private spawnBasicConShockring(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, delaySec: number): void {
    const haste = this.resolveAsScale(evt)
    const floorY = ctx.groundHeightFn(ctx.endWx, ctx.endWz)
    const diamM = Math.max(2.9, Math.min(4.2, ctx.radiusM * 1.95))
    this.flipbookPool.spawn({
      fxId: 'combat/basic-con-shockring',
      wx: ctx.endWx,
      wy: floorY + 0.08,
      wz: ctx.endWz,
      widthM: diamM,
      heightM: diamM,
      delaySec: Math.max(0, delaySec),
      ttlSec: 0.48 / haste,
      orientation: 'ground_flat',
      groundYawRad: ((this.castSeed++) * 0.7) % (Math.PI * 2),
      groundHeightFn: ctx.groundHeightFn,
      groundLiftM: 0.08,
      opacity: 0.98,
      hdr: 0.94,
      renderOrder: 17,
    })
  }

  private spawnBasicKiemSlash(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const layer = evt.vfx3d?.previewLayer ?? 'full'
    const haste = this.resolveAsScale(evt)
    const { dirWx: dirX, dirWz: dirZ } = logicalAngleToWorldDir(evt.rotationRad)
    const flipX = this.isFacingScreenLeft(evt.rotationRad)
    if (layer !== 'impact_only') {
      this.flipbookPool.spawn({
        fxId: 'combat/sword-slash',
        wx: ctx.heroWx + dirX * 1.30,
        wy: ctx.heroY + 0.86,
        wz: ctx.heroWz + dirZ * 1.30,
        widthM: 2.95,
        heightM: 1.97,
        delaySec: 0.03 / haste,
        ttlSec: 0.46 / haste,
        flipX,
        orientation: 'billboard',
        opacity: 0.98,
        hdr: 0.95,
        renderOrder: 21,
      })
    }
    if (layer !== 'skill_only') {
      this.flipbookPool.spawn({
        fxId: 'combat/sword-impact',
        wx: ctx.endWx + dirX * 0.12,
        wy: ctx.endY + 0.86,
        wz: ctx.endWz + dirZ * 0.12,
        widthM: 1.85,
        heightM: 1.62,
        delaySec: layer === 'impact_only' ? 0 : 0.09 / haste,
        ttlSec: 0.40 / haste,
        flipX,
        orientation: 'billboard',
        opacity: 1.0,
        hdr: 0.96,
        renderOrder: 22,
      })
    }
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xc8e4f6, 2.2, 0.65, ctx.nightFactor)
  }

  private spawnBasicAmKhiHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const haste = this.resolveAsScale(evt)
    this.flipbookPool.spawn({
      fxId: 'combat/basic-amkhi-hit',
      wx: ctx.endWx,
      wy: ctx.endY + 0.94,
      wz: ctx.endWz,
      widthM: 1.95,
      heightM: 1.95,
      delaySec: 0,
      ttlSec: 0.38 / haste,
      flipX: ((this.castSeed++) & 1) === 1,
      orientation: 'billboard',
      opacity: 1,
      hdr: 0.96,
      renderOrder: 22,
    })
  }

  private spawnBasicCamWave(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const haste = this.resolveAsScale(evt)
    const heroGroundY = ctx.groundHeightFn(ctx.heroWx, ctx.heroWz)
    const diamM = Math.max(5.6, Math.min(9.8, (evt.radiusPx / 46) * 2))
    this.flipbookPool.spawn({
      fxId: 'combat/basic-cam-wave',
      wx: ctx.heroWx,
      wy: heroGroundY + 0.08,
      wz: ctx.heroWz,
      widthM: diamM,
      heightM: diamM,
      delaySec: 0.02 / haste,
      ttlSec: 0.58 / haste,
      orientation: 'ground_flat',
      groundYawRad: 0,
      groundHeightFn: ctx.groundHeightFn,
      groundLiftM: 0.08,
      opacity: 0.98,
      hdr: 0.95,
      renderOrder: 17,
    })
    this.flipbookPool.spawn({
      fxId: 'combat/basic-cam-wave',
      wx: ctx.heroWx,
      wy: heroGroundY + 0.095,
      wz: ctx.heroWz,
      widthM: diamM * 0.76,
      heightM: diamM * 0.76,
      delaySec: 0.14 / haste,
      ttlSec: 0.50 / haste,
      orientation: 'ground_flat',
      groundYawRad: 0.85,
      groundHeightFn: ctx.groundHeightFn,
      groundLiftM: 0.095,
      opacity: 0.74,
      hdr: 0.95,
      renderOrder: 17,
    })
    this.pools.spawnImpactLight(ctx.heroWx, heroGroundY, ctx.heroWz, 0x8ce8dc, 2.6, 0.72, ctx.nightFactor)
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
    return this.flipbookPool.getActiveCount() + this.projectilePool.getActiveProjectileCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.projectilePool.dispose()
    this.flipbookPool.dispose()
    this.root.parent?.remove(this.root)
  }
}
