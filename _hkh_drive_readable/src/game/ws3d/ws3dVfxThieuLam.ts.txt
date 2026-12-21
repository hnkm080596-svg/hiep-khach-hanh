// Wave 3 HD-2D 16 FPS Pixel Art VFX controller for ALL 9 Thieu Lam [1] Auto skills
// plus HD-2D golden staff projectile-deflection flash (replacing legacy 3D parry_clash dome).
// 100% lazy-loaded on first cast (zero boot preloads), zero legacy 3D mesh/bolt/decal bleed.

import * as THREE from 'three'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxPixelProjectilePool, type PixelProjectileSpec } from './ws3dVfxPixelProjectiles'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { Ws3dVfxPhongMaStaffPool } from './ws3dVfxPhongMaStaffs'
import { Ws3dVfxThieuLamPalmPool } from './ws3dVfxThieuLamPalms'
import { Ws3dVfxHeroPhapTuongPool } from './ws3dVfxHeroPhapTuong'
import { Ws3dVfxLucDaoWavePool } from './ws3dVfxLucDaoWaves'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'

const NOOP_RAYCAST = (): void => undefined
const SPIN_CLIPS = new Set(['skill_tl_phuc_ma_18_spin_stand', 'skill_tl_phuc_ma_18_spin_move'])
const SPIN_LOOP_FX_IDS = [
  'combat/tl-phuc-ma-18-spin',
  'combat/tl-phuc-ma-18-spin-outer',
  'combat/tl-phuc-ma-18-sanskrit-ring',
] as const

function resolveImpulse(evtVal: number | undefined, fallback: number): number {
  return evtVal !== undefined && evtVal > 0 ? evtVal : fallback
}

function resolvePreviewFlags(evt: SkillVfxEvent): { readonly showSkill: boolean; readonly showImpact: boolean } {
  const layer = evt.vfx3d?.previewLayer ?? 'full'
  return { showSkill: layer !== 'impact_only', showImpact: layer !== 'skill_only' }
}

const THIEU_LAM_PRESETS = new Set([
  'nm_tu_bi_slash_1',
  'nm_tu_bi_slash_2',
  'nm_tu_bi_slash_3',
  'tl_saber_phuc_ma',
  'tl_phuc_ma_wave_proj',
  'nm_phach_tuyet_1',
  'tl_thien_truc_wave_proj',
  'nm_bat_phuong_wave',
  'nm_bat_phuong_wave_hit',
  'tl_tam_gioi_cleave',
  'tl_tam_gioi_luc_dao_burst',
  'tl_tam_gioi_detonate',
  'tl_auto_gold_jab',
  'tl_auto_gold_hook',
  'tl_auto_gold_shoulder',
  'tl_fist_phuc_ho',
  'tl_phuc_ho_van_tu_hit',
  'tl_dai_luc_palm_cone',
  'tl_ban_nhuoc_palm_wave',
  'tl_ban_nhuoc_sky_palm_drop',
  'tl_ban_nhuoc_3rd_sky_palm',
  'vd_auto_dinh_giang_1',
  'vd_auto_dinh_giang_2',
  'vd_auto_dinh_giang_3',
  'tl_staff_vi_da',
  'vd_hoanh_tao_cyclone',
  'tl_phong_ma_staff_slam_hit',
  'tl_phuc_ma_18_spin',
  'tl_phuc_ma_18_slam',
  'tl_staff_deflect_flash',
  'parry_clash',
  'parry_clash_gold',
])

const SABER_WAVE_PROJ_SPEC: PixelProjectileSpec = {
  fxId: 'combat/tl-saber-wave-proj',
  lengthM: 2.02, heightM: 1.26, yLiftM: 0.98, opacity: 1, hdr: 0.96, renderOrder: 22,
}

const TAM_GIOI_WAVE_PROJ_SPEC: PixelProjectileSpec = {
  fxId: 'combat/tl-tam-gioi-wave-proj',
  lengthM: 2.12, heightM: 1.34, yLiftM: 1.0, opacity: 1, hdr: 0.96, renderOrder: 22,
}

function resolveThieuLamProjectileSpec(p: WorldProjectileVisualState): PixelProjectileSpec | undefined {
  const presetId = p.vfx3d?.presetId ?? p.skillId
  if (
    presetId !== 'nm_bat_phuong_wave' &&
    presetId !== 'tl_phuc_ma_wave_proj' &&
    presetId !== 'tl_thien_truc_wave_proj' &&
    p.skillId !== 'tl_phuc_ma_dao' &&
    p.skillId !== 'tl_thien_truc_tuyet_dao' &&
    p.skillId !== 'tl_tam_gioi_quy_thien'
  ) {
    return undefined
  }
  const isTamGioi = p.skillId === 'tl_tam_gioi_quy_thien' || p.vfx3d?.textureSlot === 'tex_nm_fire_blade_aura'
  return isTamGioi ? TAM_GIOI_WAVE_PROJ_SPEC : SABER_WAVE_PROJ_SPEC
}

const LAZY_PREFETCH_BY_PRESET: Readonly<Record<string, readonly string[]>> = {
  tl_phuc_ma_wave_proj: ['combat/tl-saber-wave-proj', 'combat/tl-saber-wave-hit'],
  tl_thien_truc_wave_proj: ['combat/tl-saber-wave-proj', 'combat/tl-saber-wave-hit'],
  nm_bat_phuong_wave: ['combat/tl-saber-wave-proj', 'combat/tl-tam-gioi-wave-proj', 'combat/tl-saber-wave-hit'],
  nm_bat_phuong_wave_hit: ['combat/tl-saber-wave-hit'],
  tl_tam_gioi_cleave: [
    'combat/tl-tam-gioi-wave-proj',
    'combat/tl-tam-gioi-detonate-ring', 'combat/tl-tam-gioi-detonate-burst',
  ],
  tl_tam_gioi_luc_dao_burst: ['combat/tl-tam-gioi-detonate-ring', 'combat/tl-tam-gioi-detonate-burst'],
  tl_tam_gioi_detonate: ['combat/tl-tam-gioi-detonate-ring', 'combat/tl-tam-gioi-detonate-burst'],
  tl_auto_gold_jab: ['combat/tl-fist-van-tu-imprint'],
  tl_auto_gold_hook: ['combat/tl-fist-van-tu-imprint'],
  tl_auto_gold_shoulder: ['combat/tl-fist-phuc-ho-shoulder'],
  tl_fist_phuc_ho: ['combat/tl-fist-van-tu-imprint'],
  tl_phuc_ho_van_tu_hit: ['combat/tl-fist-van-tu-imprint'],
  tl_dai_luc_palm_cone: ['combat/tl-dai-luc-sky-palm', 'combat/tl-dai-luc-ground-crater', 'combat/tl-palm-air-shockwave'],
  tl_ban_nhuoc_palm_wave: [
    'combat/tl-dai-luc-sky-palm', 'combat/tl-dai-luc-ground-crater', 'combat/tl-sky-buddha-crater', 'combat/tl-palm-air-shockwave',
  ],
  tl_ban_nhuoc_sky_palm_drop: ['combat/tl-dai-luc-sky-palm', 'combat/tl-dai-luc-ground-crater', 'combat/tl-palm-air-shockwave'],
  tl_ban_nhuoc_3rd_sky_palm: ['combat/tl-dai-luc-sky-palm', 'combat/tl-sky-buddha-crater', 'combat/tl-palm-air-shockwave'],
  vd_auto_dinh_giang_1: ['combat/tl-staff-vi-da', 'combat/tl-staff-vi-da-hit'],
  vd_auto_dinh_giang_2: ['combat/tl-staff-vi-da', 'combat/tl-staff-vi-da-hit'],
  vd_auto_dinh_giang_3: ['combat/tl-staff-vi-da', 'combat/tl-staff-vi-da-hit'],
  tl_staff_vi_da: ['combat/tl-staff-vi-da', 'combat/tl-staff-vi-da-hit'],
  vd_hoanh_tao_cyclone: ['combat/tl-phong-ma-ground-hit'],
  tl_phong_ma_staff_slam_hit: ['combat/tl-phong-ma-ground-hit'],
  tl_phuc_ma_18_spin: [
    'combat/tl-phuc-ma-18-spin',
    'combat/tl-phuc-ma-18-spin-outer',
    'combat/tl-phuc-ma-18-sanskrit-ring',
    'combat/tl-staff-deflect-flash',
  ],
  tl_phuc_ma_18_slam: ['combat/tl-phuc-ma-18-slam-ring', 'combat/tl-phuc-ma-18-slam-pillar'],
  tl_staff_deflect_flash: ['combat/tl-staff-deflect-flash'],
  parry_clash: ['combat/tl-staff-deflect-flash'],
  parry_clash_gold: ['combat/tl-staff-deflect-flash'],
}

interface MeleePairSpec {
  readonly mainFxId: string
  readonly hitFxId: string | null
  readonly fwdOffsetM: number
  readonly mainW: number
  readonly mainH: number
  readonly mainLiftY: number
  readonly ttlSec: number
  readonly hitW: number
  readonly hitH: number
  readonly hitDelaySec: number
  readonly lightHex: number
  readonly lightRadiusM: number
  readonly lightHdr: number
  readonly hitstopMs: number
  readonly shakePx: number
}

const MELEE_PAIRS: Readonly<Record<string, MeleePairSpec>> = {
  tl_auto_gold_shoulder: {
    mainFxId: 'combat/tl-fist-phuc-ho-shoulder', hitFxId: null,
    fwdOffsetM: 1.46, mainW: 3.36, mainH: 2.64, mainLiftY: 0.96, ttlSec: 0.48,
    hitW: 0, hitH: 0, hitDelaySec: 0, lightHex: 0xffd76a, lightRadiusM: 3.4, lightHdr: 0.86, hitstopMs: 25, shakePx: 3.0,
  },
}

export class Ws3dVfxThieuLamController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly projectilePool: Ws3dVfxPixelProjectilePool
  private readonly palmPool: Ws3dVfxThieuLamPalmPool
  private readonly phongMaStaffPool: Ws3dVfxPhongMaStaffPool
  private readonly phapTuongPool: Ws3dVfxHeroPhapTuongPool
  private readonly lucDaoWavePool: Ws3dVfxLucDaoWavePool
  private lastCamYawRad = 0
  private attackSpeedScale = 1
  private castSeed = 0
  private continuousSpinActive = false
  private spinLeaveGraceSec = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ThieuLamPixelVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    // Zero eager preloadIds: all Thieu Lam sheets lazy-load cleanly on first cast.
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 48, 'WS3D_ThieuLamFlipbooks')
    this.projectilePool = new Ws3dVfxPixelProjectilePool(
      this.flipbookPool, assetBank.getFallbackTexture(), {}, 20,
      'WS3D_ThieuLamPixelProjectiles', resolveThieuLamProjectileSpec,
    )
    this.palmPool = new Ws3dVfxThieuLamPalmPool(this.flipbookPool, pools)
    this.phongMaStaffPool = new Ws3dVfxPhongMaStaffPool(this.flipbookPool, pools)
    this.phapTuongPool = new Ws3dVfxHeroPhapTuongPool()
    this.lucDaoWavePool = new Ws3dVfxLucDaoWavePool(this.flipbookPool, assetBank.getFallbackTexture())
    this.root.add(
      this.flipbookPool.root, this.projectilePool.root,
      this.palmPool.root, this.phongMaStaffPool.root,
      this.phapTuongPool.root, this.lucDaoWavePool.root,
    )
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool { return this.flipbookPool }
  public getProjectilePool(): Ws3dVfxPixelProjectilePool { return this.projectilePool }
  public getPalmPool(): Ws3dVfxThieuLamPalmPool { return this.palmPool }
  public getPhongMaStaffPool(): Ws3dVfxPhongMaStaffPool { return this.phongMaStaffPool }
  public getPhapTuongPool(): Ws3dVfxHeroPhapTuongPool { return this.phapTuongPool }
  public getLucDaoWavePool(): Ws3dVfxLucDaoWavePool { return this.lucDaoWavePool }
  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.phapTuongPool.setSpawner(fn)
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
    if (evt.kind === 'parry_clash' || presetId === 'parry_clash' || presetId === 'parry_clash_gold') {
      this.flipbookPool.ensureLoaded('combat/tl-staff-deflect-flash')
      this.spawnDeflectFlash(ctx.endWx, ctx.endY, ctx.endWz, ctx.nightFactor)
      ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 40), resolveImpulse(evt.vfx3d?.cameraShakePx, 4))
      return true
    }
    if (!THIEU_LAM_PRESETS.has(presetId)) return false
    this.prefetchForEvent(evt)
    if (
      presetId === 'nm_bat_phuong_wave' ||
      presetId === 'tl_phuc_ma_wave_proj' ||
      presetId === 'tl_thien_truc_wave_proj' ||
      presetId === 'nm_phach_tuyet_1'
    ) {
      return true
    }
    this.dispatchPreset(presetId, evt, ctx)
    return true
  }

  public spawnDeflectFlash(wx: number, wy: number, wz: number, nightFactor: number): void {
    if (this.disposed) return
    this.flipbookPool.spawn({
      fxId: 'combat/tl-staff-deflect-flash', wx, wy: wy + 1.04, wz,
      widthM: 2.72, heightM: 2.72, delaySec: 0, ttlSec: 0.42,
      flipX: (this.castSeed++ & 1) === 1, orientation: 'billboard', opacity: 1, hdr: 0.97, renderOrder: 23,
    })
    this.pools.spawnImpactLight(wx, wy + 1.0, wz, 0xffe482, 3.6, 0.92, nightFactor)
  }

  public stopContinuousSpinLoop(): void {
    this.continuousSpinActive = false
    this.spinLeaveGraceSec = 0
    for (const fxId of SPIN_LOOP_FX_IDS) this.flipbookPool.stopByFxId(fxId)
  }

  private dispatchPreset(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (presetId === 'nm_tu_bi_slash_1' || presetId === 'nm_tu_bi_slash_2' || presetId === 'nm_tu_bi_slash_3' || presetId === 'tl_saber_phuc_ma') {
      return
    }
    if (presetId === 'vd_auto_dinh_giang_1' || presetId === 'vd_auto_dinh_giang_2' || presetId === 'vd_auto_dinh_giang_3' || presetId === 'tl_staff_vi_da') {
      this.spawnViDaVerticalSlam(evt, ctx); return
    }
    if (presetId === 'tl_auto_gold_jab' || presetId === 'tl_auto_gold_hook' || presetId === 'tl_fist_phuc_ho') {
      // Zero oval ring: La Han Phuc Ho Quyen renders ONLY the golden Van Tu burst on tl_phuc_ho_van_tu_hit!
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.5, ctx.endWz, 0xf7c954, 2.8, 0.80, ctx.nightFactor)
      ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 16), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.8))
      return
    }
    const melee = MELEE_PAIRS[presetId]
    if (melee) { this.spawnMeleePair(melee, evt, ctx); return }

    switch (presetId) {
      case 'nm_bat_phuong_wave_hit': this.spawnWaveHit(evt, ctx); return
      case 'tl_phuc_ho_van_tu_hit': this.spawnVanTuHit(evt, ctx); return
      case 'tl_dai_luc_palm_cone': this.spawnDaiLucFallingPalm(evt, ctx); return
      case 'vd_hoanh_tao_cyclone': this.spawnPhongMaToppleStaffs(evt, ctx); return
      case 'tl_phong_ma_staff_slam_hit': this.spawnPhongMaGroundHit(evt, ctx); return
      case 'tl_tam_gioi_cleave': this.spawnTamGioiLucDaoCast(evt, ctx); return
      case 'tl_tam_gioi_luc_dao_burst':
      case 'tl_tam_gioi_detonate': this.spawnTamGioiDetonate(evt, ctx); return
      case 'tl_ban_nhuoc_palm_wave': this.spawnBanNhuocHeroPhapTuong(evt, ctx); return
      case 'tl_ban_nhuoc_sky_palm_drop': this.spawnBanNhuocSkyPalm(evt, ctx, false); return
      case 'tl_ban_nhuoc_3rd_sky_palm': this.spawnBanNhuocSkyPalm(evt, ctx, true); return
      case 'tl_phuc_ma_18_spin': this.spawnPhucMa18Spin(evt, ctx); return
      case 'tl_phuc_ma_18_slam': this.spawnPhucMa18Slam(evt, ctx); return
      case 'tl_staff_deflect_flash':
        this.spawnDeflectFlash(ctx.endWx, ctx.endY, ctx.endWz, ctx.nightFactor)
        ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 36), resolveImpulse(evt.vfx3d?.cameraShakePx, 3.6))
        return
    }
  }

  public setAttackSpeed(scale: number): void {
    if (Number.isFinite(scale) && scale > 0) {
      this.attackSpeedScale = Math.max(0.6, Math.min(2.0, scale))
    }
  }

  private resolveAsScale(evt: SkillVfxEvent): number {
    const raw = evt.attackSpeedScale ?? this.attackSpeedScale
    return Number.isFinite(raw) ? Math.max(0.6, Math.min(2.0, raw)) : 1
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

  private spawnGroundRing(
    fxId: string, wx: number, wy: number, wz: number, diamM: number, ttlSec: number,
    yawRad: number, liftM: number, hdr: number, groundHeightFn: (wx: number, wz: number) => number, delaySec = 0,
  ): void {
    this.flipbookPool.spawn({
      fxId, wx, wy: wy + liftM, wz,
      widthM: diamM, heightM: diamM, delaySec, ttlSec,
      orientation: 'ground_flat', groundYawRad: yawRad, groundHeightFn,
      groundLiftM: liftM, opacity: 0.98, hdr, renderOrder: 17,
    })
  }

  // 2) La Han Phuc Ho Quyen: spinning luminous golden Van Tu burst on struck target
  private spawnVanTuHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    const asScale = this.resolveAsScale(evt)
    this.flipbookPool.spawn({
      fxId: 'combat/tl-fist-van-tu-imprint', wx: ctx.endWx, wy: ctx.endY + 0.96, wz: ctx.endWz,
      widthM: 1.78, heightM: 1.78, delaySec: 0, ttlSec: 0.48 / asScale,
      flipX: false, orientation: 'billboard', opacity: 1, hdr: 1.02, renderOrder: 24,
      billboardSpinRadSec: 2.2,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.6, ctx.endWz, 0xffd76a, 3.4, 0.88, ctx.nightFactor)
    ctx.onImpulse(16, 2.0)
  }

  // 3) Vi Da Tao Duong: upright Co Long wp4002a_staff.glb vertical downward smash anchored cleanly above ground
  private spawnViDaVerticalSlam(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const asScale = this.resolveAsScale(evt)
    if (showSkill) {
      this.flipbookPool.spawn({
        fxId: 'combat/tl-staff-vi-da', wx: ctx.endWx, wy: ctx.endY + 1.84, wz: ctx.endWz,
        widthM: 2.35, heightM: 3.48, delaySec: 0, ttlSec: 0.5 / asScale,
        flipX: false, orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
      })
    }
    if (showImpact) {
      this.spawnGroundRing(
        'combat/tl-staff-vi-da-hit', ctx.endWx, ctx.endY, ctx.endWz, 2.35, 0.48 / asScale,
        evt.rotationRad, 0.08, 0.96, ctx.groundHeightFn, showSkill ? 0.16 / asScale : 0,
      )
    }
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.3, ctx.endWz, 0xf0bb59, 3.4, 0.86, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 22), resolveImpulse(evt.vfx3d?.cameraShakePx, 2.8))
  }

  // 5) Dai Luc Kim Cang Chuong: single falling golden sky palm onto target (shake/flash fires on touchdown)
  private spawnDaiLucFallingPalm(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    this.palmPool.spawn({
      wx: ctx.endWx, groundY: ctx.endY, wz: ctx.endWz,
      scale: 1.0, isFinal: false, yawRad: evt.rotationRad,
      nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn, showSkill, showImpact,
      attackSpeedScale: this.resolveAsScale(evt), onImpulse: ctx.onImpulse,
    })
  }

  // 6) Phong Ma Toan Truong: 3 true-3D staffs at triangle vertices toppling inward with touchdown-synced impact
  private spawnPhongMaToppleStaffs(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    this.phongMaStaffPool.spawnTriangle({
      targetWx: ctx.endWx, targetY: ctx.endY, targetWz: ctx.endWz,
      camYawRad: this.lastCamYawRad, rotationRad: evt.rotationRad,
      nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn,
      showSkill, showImpact, attackSpeedScale: this.resolveAsScale(evt), onImpulse: ctx.onImpulse,
    })
  }

  private spawnPhongMaGroundHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact || this.phongMaStaffPool.getActiveCount() > 0) return
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(2.4, Math.min(3.1, ctx.radiusM * 1.45))
    this.spawnGroundRing(
      'combat/tl-phong-ma-ground-hit', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.46 / asScale,
      evt.rotationRad + this.castSeed++ * 0.7, 0.08, 0.96, ctx.groundHeightFn,
    )
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xf0bd5e, 3.2, 0.84, ctx.nightFactor)
  }

  // 7) Tam Gioi Quy Thien: 1.5x Golden Hero qi_burst Phap Tuong + 6-Direction Luc Dao converging saber waves
  private spawnTamGioiLucDaoCast(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const asScale = this.resolveAsScale(evt)
    if (showSkill) {
      this.phapTuongPool.spawn({
        clipName: 'qi_burst', heroWx: ctx.heroWx, heroY: ctx.heroY, heroWz: ctx.heroWz,
        yawRad: evt.rotationRad, ttlSec: 0.72 / asScale, nightFactor: ctx.nightFactor,
      })
      this.lucDaoWavePool.spawnHexConvergence({
        tx: ctx.endWx, ty: ctx.endY, tz: ctx.endWz,
        scale: Math.max(0.85, Math.min(1.2, evt.worldScale > 0 ? evt.worldScale : 1.0)),
        travelSec: 0.32 / asScale, baseYawRad: evt.rotationRad, groundHeightFn: ctx.groundHeightFn,
      })
      this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY + 1.2, ctx.heroWz, 0xffaa36, 3.6, 0.84, ctx.nightFactor)
    } else if (showImpact) {
      this.spawnTamGioiDetonate(evt, ctx)
    }
  }

  // 8) La Han Ban Nhuoc Chuong: 1.5x Golden Hero drill_weapon_quyen Phap Tuong + multi falling palms
  private spawnBanNhuocHeroPhapTuong(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill } = resolvePreviewFlags(evt)
    const asScale = this.resolveAsScale(evt)
    if (showSkill) {
      this.phapTuongPool.spawn({
        clipName: 'drill_weapon_quyen', heroWx: ctx.heroWx, heroY: ctx.heroY, heroWz: ctx.heroWz,
        yawRad: evt.rotationRad, ttlSec: 0.85 / asScale, nightFactor: ctx.nightFactor,
      })
      this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY + 1.4, ctx.heroWz, 0xffcf48, 3.8, 0.88, ctx.nightFactor)
    }
  }

  private spawnBanNhuocSkyPalm(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, isFinal: boolean): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const rawScale = evt.worldScale > 0 ? evt.worldScale : (isFinal ? 1.28 : 0.98)
    const scale = isFinal ? Math.max(1.18, rawScale) : Math.max(0.75, Math.min(1.3, rawScale))
    this.palmPool.spawn({
      wx: ctx.endWx, groundY: ctx.endY, wz: ctx.endWz,
      scale, isFinal, yawRad: evt.rotationRad,
      nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn, showSkill, showImpact,
      attackSpeedScale: this.resolveAsScale(evt), onImpulse: ctx.onImpulse,
    })
  }

  // 9) Phuc Ma Thap Bat Con: QT192 spinning hero + inner & wider outer wind rotors + ground Sanskrit ring
  private spawnPhucMa18Spin(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const diamM = Math.max(3.85, Math.min(4.25, ctx.radiusM * 2.2))
    if (showSkill) {
      this.flipbookPool.spawn({
        fxId: 'combat/tl-phuc-ma-18-sanskrit-ring',
        wx: ctx.heroWx, wy: ctx.heroY + 0.08, wz: ctx.heroWz,
        widthM: diamM, heightM: diamM, delaySec: 0, ttlSec: 8.0,
        orientation: 'ground_flat', groundYawRad: evt.rotationRad,
        opacity: 0.78, hdr: 0.92, renderOrder: 17, trackHeroDy: 0.08, reuseSameFxId: true, loop: true,
      })
      this.flipbookPool.spawn({
        fxId: 'combat/tl-phuc-ma-18-spin',
        wx: ctx.heroWx, wy: ctx.heroY + 0.94, wz: ctx.heroWz,
        widthM: 3.15, heightM: 2.36, delaySec: 0, ttlSec: 8.0,
        flipX: false, orientation: 'billboard', opacity: 0.96, hdr: 1.02, renderOrder: 22,
        trackHeroDy: 0.94, reuseSameFxId: true, loop: true,
      })
      const outerW = Math.max(4.85, Math.min(5.65, ctx.radiusM * 2.8))
      this.flipbookPool.spawn({
        fxId: 'combat/tl-phuc-ma-18-spin-outer',
        wx: ctx.heroWx, wy: ctx.heroY + 0.98, wz: ctx.heroWz,
        widthM: outerW, heightM: outerW * (112 / 160), delaySec: 0, ttlSec: 8.0,
        flipX: false, orientation: 'billboard', opacity: 0.96, hdr: 1.05, renderOrder: 21,
        trackHeroDy: 0.98, reuseSameFxId: true, loop: true,
      })
      this.continuousSpinActive = true
      this.spinLeaveGraceSec = 0
    } else if (showImpact) {
      this.spawnDeflectFlash(ctx.endWx, ctx.endY, ctx.endWz, ctx.nightFactor)
    }
    this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY, ctx.heroWz, 0xffcf5a, 3.8, 0.86, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 20), resolveImpulse(evt.vfx3d?.cameraShakePx, 2.4))
  }

  private spawnMeleePair(spec: MeleePairSpec, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const asScale = this.resolveAsScale(evt)
    const { dirX, dirZ } = this.resolveMeleeWorldDir(evt, ctx)
    const flipX = this.isWorldDirFacingScreenLeft(dirX, dirZ)
    const fxWx = ctx.heroWx + dirX * spec.fwdOffsetM
    const fxWz = ctx.heroWz + dirZ * spec.fwdOffsetM
    const fxY = ctx.groundHeightFn(fxWx, fxWz)
    if (showSkill) {
      this.flipbookPool.spawn({
        fxId: spec.mainFxId, wx: fxWx, wy: fxY + spec.mainLiftY, wz: fxWz,
        widthM: spec.mainW, heightM: spec.mainH, delaySec: 0.015 / asScale, ttlSec: spec.ttlSec / asScale,
        flipX, orientation: 'billboard', opacity: 0.98, hdr: 0.96, renderOrder: 21,
      })
    }
    if (showImpact && spec.hitFxId) {
      this.flipbookPool.spawn({
        fxId: spec.hitFxId, wx: ctx.endWx, wy: ctx.endY + 0.96, wz: ctx.endWz,
        widthM: spec.hitW, heightM: spec.hitH, delaySec: showSkill ? spec.hitDelaySec / asScale : 0, ttlSec: 0.44 / asScale,
        flipX, orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
      })
    }
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, spec.lightHex, spec.lightRadiusM, spec.lightHdr, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, spec.hitstopMs), resolveImpulse(evt.vfx3d?.cameraShakePx, spec.shakePx))
  }

  private spawnWaveHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    const asScale = this.resolveAsScale(evt)
    this.flipbookPool.spawn({
      fxId: 'combat/tl-saber-wave-hit', wx: ctx.endWx, wy: ctx.endY + 0.98, wz: ctx.endWz,
      widthM: 2.38, heightM: 2.26, delaySec: 0, ttlSec: 0.46 / asScale, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.96, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xffaa36, 3.2, 0.84, ctx.nightFactor)
    ctx.onImpulse(14, 1.8)
  }

  private spawnTamGioiDetonate(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    const asScale = this.resolveAsScale(evt)
    const diamM = Math.max(3.45, Math.min(4.15, ctx.radiusM * 2.15))
    this.spawnGroundRing('combat/tl-tam-gioi-detonate-ring', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.58 / asScale, evt.rotationRad, 0.085, 0.96, ctx.groundHeightFn)
    this.flipbookPool.spawn({
      fxId: 'combat/tl-tam-gioi-detonate-burst', wx: ctx.endWx, wy: ctx.endY + 1.15, wz: ctx.endWz,
      widthM: 3.70, heightM: 3.30, delaySec: 0.02 / asScale, ttlSec: 0.62 / asScale, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 1.04, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xff6e20, 4.4, 0.94, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 30), resolveImpulse(evt.vfx3d?.cameraShakePx, 4.2))
  }

  private spawnPhucMa18Slam(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    const asScale = this.resolveAsScale(evt)
    const isClimax = evt.id.startsWith('vfx_v34_fpc_') || evt.worldScale >= 0.98
    const diamM = isClimax ? Math.max(3.75, Math.min(4.35, ctx.radiusM * 2.15)) : Math.max(3.1, Math.min(3.65, ctx.radiusM * 2.08))
    const ttlSec = (isClimax ? Math.max(0.58, ctx.ttlSec) : 0.5) / asScale
    this.spawnGroundRing('combat/tl-phuc-ma-18-slam-ring', ctx.endWx, ctx.endY, ctx.endWz, diamM, ttlSec, evt.rotationRad, 0.085, 0.96, ctx.groundHeightFn)
    this.flipbookPool.spawn({
      fxId: 'combat/tl-phuc-ma-18-slam-pillar', wx: ctx.endWx, wy: ctx.endY + (isClimax ? 1.12 : 1.0), wz: ctx.endWz,
      widthM: isClimax ? 3.16 : 2.68, heightM: isClimax ? 2.68 : 2.3, delaySec: 0.015 / asScale, ttlSec,
      flipX: (this.castSeed++ & 1) === 1, orientation: 'billboard', opacity: 1, hdr: 0.97, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xffcf5a, isClimax ? 4.4 : 3.6, isClimax ? 0.94 : 0.86, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, isClimax ? 30 : 22), resolveImpulse(evt.vfx3d?.cameraShakePx, isClimax ? 4.2 : 3.0))
  }

  public syncCameraYaw(camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    this.flipbookPool.syncCameraYaw(camYawRad)
    this.projectilePool.syncCameraYaw(camYawRad)
    this.palmPool.syncCameraYaw(camYawRad)
    this.phapTuongPool.syncCameraYaw(camYawRad)
    this.lucDaoWavePool.syncCameraYaw(camYawRad)
  }

  public update(
    dtSec: number,
    camYawRad: number,
    heroWx?: number,
    heroY?: number,
    heroWz?: number,
    activeAnimClip?: string | null,
  ): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    if (this.continuousSpinActive && activeAnimClip !== undefined) {
      if (activeAnimClip && SPIN_CLIPS.has(activeAnimClip)) {
        this.spinLeaveGraceSec = 0
        for (const fxId of SPIN_LOOP_FX_IDS) this.flipbookPool.extendLoopTtlByFxId(fxId, 2.0)
      } else {
        this.spinLeaveGraceSec += dt
        if (this.spinLeaveGraceSec >= 0.14) this.stopContinuousSpinLoop()
      }
    }
    this.flipbookPool.update(dt, camYawRad, heroWx, heroY, heroWz)
    this.projectilePool.update(dt, camYawRad)
    this.palmPool.update(dt, camYawRad)
    this.phongMaStaffPool.update(dt)
    this.phapTuongPool.update(dt, camYawRad)
    this.lucDaoWavePool.update(dt, camYawRad)
  }

  public getActiveCount(): number {
    return (
      this.flipbookPool.getActiveCount() +
      this.palmPool.getActiveCount() +
      this.phongMaStaffPool.getActiveCount() +
      this.phapTuongPool.getActiveCount() +
      this.lucDaoWavePool.getActiveCount()
    )
  }
  public getActiveProjectileCount(): number { return this.projectilePool.getActiveProjectileCount() }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.flipbookPool.dispose()
    this.projectilePool.dispose()
    this.palmPool.dispose()
    this.phongMaStaffPool.dispose()
    this.phapTuongPool.dispose()
    this.lucDaoWavePool.dispose()
    this.root.parent?.remove(this.root)
  }
}
