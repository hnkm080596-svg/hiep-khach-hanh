// Wave 4 HD-2D 16 FPS Pixel Art & WebGL2 Shader VFX controller for ALL 6 Vo Dang [1] Auto skills.
// 100% lazy-loaded on first cast (zero boot preloads):
//   A1) Nhieu Nhu Chi Kiem: progressive draw -> sine-wave vibration -> razor-straight snap shader ribbon
//   A2) Vo Dang Mien Chuong: clean empty-hand cadence + subtle translucent Taiji imprint on hit
//   A3) Bat Quai Du Than Chuong: strictly ONE clean flat-ground Taiji ring under target feet
//   A4) Chan Vo That Tiet Kiem: 1..7 Big Dipper falling sky swords + starlight connecting lines
//   A5) Thai Cuc Kiem: expanding ground-hugging spinning Bagua ring cone wave + secondary Bagua cuts
//   A6) Thai Cuc Quyen: two-phase sumi-e vortex gather -> distortion push-burst + ink splashes

import * as THREE from 'three'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxPixelProjectilePool, type PixelProjectileSpec } from './ws3dVfxPixelProjectiles'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { Ws3dVfxVoDangSineSlashPool } from './ws3dVfxVoDangSineSlash'
import { Ws3dVfxVoDangSkySwordsPool } from './ws3dVfxVoDangSkySwords'
import {
  VO_DANG_CALLIGRAPHY_PREFETCH,
  VO_DANG_CALLIGRAPHY_PRESETS,
  Ws3dVfxVoDangCalligraphyHelper,
} from './ws3dVfxVoDangCalligraphy'

const NOOP_RAYCAST = (): void => undefined

function resolveImpulse(evtVal: number | undefined, fallback: number): number {
  return evtVal !== undefined && evtVal > 0 ? evtVal : fallback
}

const VO_DANG_PRESETS = new Set([
  'vd_than_mon_slash',
  'vd_sword_than_mon',
  'vd_sword_than_mon_hit',
  'vd_cv_sky_sword_cast',
  'vd_cv_sky_sword_drop',
  'vd_cv_sky_sword_impact',
  'vd_that_tinh_lien_chau',
  'vd_cv_flying_sword_bolt',
  'vd_cv_flying_sword_hit',
  'vd_cv_trigram_spark',
  'vd_cv_bac_dau_dai_kiem_giang',
  'vd_bac_dau_dai_kiem_giang',
  'vd_thai_cuc_auto_silent',
  'vd_thai_cuc_kiem_arc',
  'vd_thai_cuc_kiem_climax',
  'vd_thai_cuc_kiem_bagua_hit',
  'vd_quyen_mien_palm',
  'vd_mien_taiji_imprint_hit',
  'vd_quyen_bat_quai_palm',
  'vd_quyen_bat_quai_yin',
  'vd_quyen_bat_quai_yang',
  'vd_bat_quai_yinyang_burst',
  'vd_quyen_thai_cuc_palm',
  'vd_thai_cuc_quyen_tier_1',
  'vd_thai_cuc_quyen_tier_2',
  'vd_thai_cuc_quyen_tier_3',
  'vd_thai_cuc_quyen_push_burst',
  'vd_thai_cuc_quyen_climax',
  ...VO_DANG_CALLIGRAPHY_PRESETS,
])

const THAI_CUC_KIEM_RING_PROJ: PixelProjectileSpec = {
  fxId: 'combat/vd-thai-cuc-kiem-cuucung-outer',
  lengthM: 1.18,
  heightM: 1.18,
  yLiftM: 0.08,
  groundFlat: true,
  spinSpeedRadPerSec: -5.2,
  scaleFromCoreRadius: true,
  opacity: 0.96,
  hdr: 0.94,
  renderOrder: 18,
  secondaryGroundLayer: {
    fxId: 'combat/vd-thai-cuc-kiem-taiji-inner',
    spinSpeedRadPerSec: 6.8,
    scaleMultiplier: 0.62,
    yLiftOffsetM: 0.012,
    opacity: 0.98,
    hdr: 0.96,
    renderOrder: 19,
  },
}

const VO_DANG_PROJECTILE_SPECS: Readonly<Record<string, PixelProjectileSpec>> = {
  vd_cv_flying_sword_bolt: {
    fxId: 'combat/vd-cv-flying-sword',
    lengthM: 2.22,
    heightM: 1.06,
    yLiftM: 0.98,
    opacity: 1,
    hdr: 0.96,
    renderOrder: 22,
  },
  vd_thai_cuc_auto_silent: THAI_CUC_KIEM_RING_PROJ,
  vd_thai_cuc_kiem_climax: { ...THAI_CUC_KIEM_RING_PROJ, hdr: 0.96 },
}

const LAZY_PREFETCH_BY_PRESET: Readonly<Record<string, readonly string[]>> = {
  vd_than_mon_slash: ['combat/vd-sword-than-mon-hit'],
  vd_sword_than_mon: ['combat/vd-sword-than-mon-hit'],
  vd_sword_than_mon_hit: ['combat/vd-sword-than-mon-hit'],
  vd_cv_sky_sword_cast: ['combat/vd-cv-sword-hit'],
  vd_cv_sky_sword_drop: ['combat/vd-cv-sword-hit'],
  vd_cv_sky_sword_impact: ['combat/vd-cv-sword-hit'],
  vd_that_tinh_lien_chau: ['combat/vd-bac-dau-constellation'],
  vd_cv_flying_sword_bolt: ['combat/vd-cv-flying-sword', 'combat/vd-cv-sword-hit'],
  vd_cv_flying_sword_hit: ['combat/vd-cv-sword-hit'],
  vd_cv_trigram_spark: ['combat/vd-cv-trigram-spark'],
  vd_cv_bac_dau_dai_kiem_giang: ['combat/vd-bac-dau-grand-sword', 'combat/vd-bac-dau-constellation'],
  vd_bac_dau_dai_kiem_giang: ['combat/vd-bac-dau-grand-sword', 'combat/vd-bac-dau-constellation'],
  vd_thai_cuc_auto_silent: ['combat/vd-thai-cuc-kiem-cuucung-outer', 'combat/vd-thai-cuc-kiem-taiji-inner'],
  vd_thai_cuc_kiem_arc: ['combat/vd-thai-cuc-kiem-cuucung-outer', 'combat/vd-thai-cuc-kiem-taiji-inner'],
  vd_thai_cuc_kiem_climax: ['combat/vd-thai-cuc-kiem-cuucung-outer', 'combat/vd-thai-cuc-kiem-taiji-inner'],
  vd_thai_cuc_kiem_bagua_hit: [],
  vd_quyen_mien_palm: ['combat/vd-quyen-mien-palm'],
  vd_mien_taiji_imprint_hit: ['combat/vd-quyen-mien-palm'],
  vd_quyen_bat_quai_palm: [
    'combat/vd-quyen-bat-quai-yin',
    'combat/vd-quyen-bat-quai-yang',
    'combat/vd-bat-quai-yinyang-burst',
  ],
  vd_quyen_bat_quai_yin: ['combat/vd-quyen-bat-quai-yin'],
  vd_quyen_bat_quai_yang: ['combat/vd-quyen-bat-quai-yang'],
  vd_bat_quai_yinyang_burst: ['combat/vd-bat-quai-yinyang-burst'],
  vd_quyen_thai_cuc_palm: ['combat/vd-tcq-vortex-gather', 'combat/vd-thai-cuc-quyen-ground'],
  vd_thai_cuc_quyen_tier_1: ['combat/vd-thai-cuc-quyen-ground'],
  vd_thai_cuc_quyen_tier_2: ['combat/vd-thai-cuc-quyen-ground'],
  vd_thai_cuc_quyen_tier_3: ['combat/vd-thai-cuc-quyen-ground'],
  vd_thai_cuc_quyen_push_burst: ['combat/vd-thai-cuc-quyen-ground'],
  vd_thai_cuc_quyen_climax: ['combat/vd-thai-cuc-quyen-ground'],
  ...VO_DANG_CALLIGRAPHY_PREFETCH,
}

export class Ws3dVfxVoDangController {
  public readonly root = new THREE.Group()
  private readonly pools: Ws3dVfxPools
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly projectilePool: Ws3dVfxPixelProjectilePool
  private readonly sineSlashPool: Ws3dVfxVoDangSineSlashPool
  private readonly skySwordsPool: Ws3dVfxVoDangSkySwordsPool
  private readonly calligraphyHelper: Ws3dVfxVoDangCalligraphyHelper
  private lastCamYawRad = 0
  private attackSpeedScale = 1
  private castSeed = 0
  private lastSineSlashAngleRad: number | null = null
  private baguaPolarityParity = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_VoDangPixelVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pools = pools
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 32, 'WS3D_VoDangFlipbooks')
    this.projectilePool = new Ws3dVfxPixelProjectilePool(
      this.flipbookPool,
      assetBank.getFallbackTexture(),
      VO_DANG_PROJECTILE_SPECS,
      20,
      'WS3D_VoDangPixelProjectiles',
      (p) => {
        if (p.skillId === 'vo_dang_thai_cuc_kiem') return THAI_CUC_KIEM_RING_PROJ
        if (p.skillId === 'vd_chan_vo_that_tiet_kiem') return VO_DANG_PROJECTILE_SPECS.vd_cv_flying_sword_bolt
        return undefined
      },
    )
    this.sineSlashPool = new Ws3dVfxVoDangSineSlashPool()
    this.skySwordsPool = new Ws3dVfxVoDangSkySwordsPool(this.flipbookPool, assetBank.getFallbackTexture())
    this.calligraphyHelper = new Ws3dVfxVoDangCalligraphyHelper(assetBank, this.flipbookPool, pools)
    this.root.add(this.flipbookPool.root, this.projectilePool.root, this.sineSlashPool.root, this.skySwordsPool.root, this.calligraphyHelper.root)
  }

  public setAttackSpeed(scale: number): void {
    if (Number.isFinite(scale) && scale > 0) {
      this.attackSpeedScale = Math.max(0.6, Math.min(2.0, scale))
    }
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool { return this.flipbookPool }
  public getProjectilePool(): Ws3dVfxPixelProjectilePool { return this.projectilePool }
  public getSineSlashPool(): Ws3dVfxVoDangSineSlashPool { return this.sineSlashPool }
  public getSkySwordsPool(): Ws3dVfxVoDangSkySwordsPool { return this.skySwordsPool }
  public getCalligraphyHelper(): Ws3dVfxVoDangCalligraphyHelper { return this.calligraphyHelper }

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
    if (!VO_DANG_PRESETS.has(presetId)) return false
    this.prefetchForEvent(evt)
    if (presetId === 'vd_cv_flying_sword_bolt') return true
    if (VO_DANG_CALLIGRAPHY_PRESETS.has(presetId)) {
      this.calligraphyHelper.dispatch(presetId, evt, ctx, this.resolveEventAsScale(evt))
      return true
    }
    this.dispatchPreset(presetId, evt, ctx)
    return true
  }

  private resolveEventAsScale(evt: SkillVfxEvent): number {
    const raw = evt.attackSpeedScale ?? this.attackSpeedScale
    return Number.isFinite(raw) ? Math.max(0.6, Math.min(2.0, raw)) : 1
  }

  private dispatchPreset(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    switch (presetId) {
      case 'vd_than_mon_slash':
      case 'vd_sword_than_mon':
        this.spawnNhieuNhuSineSlash(evt, ctx); return
      case 'vd_sword_than_mon_hit':
        this.spawnNhieuNhuSnapHit(evt, ctx); return
      case 'vd_cv_sky_sword_cast':
        this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xeef4f8, 3.2, 0.72, ctx.nightFactor); return
      case 'vd_cv_sky_sword_drop':
        this.spawnChanVoSkySwordDrop(evt, ctx); return
      case 'vd_cv_sky_sword_impact':
        this.spawnSkySwordTouchdownImpact(evt, ctx, 10, 1.4); return
      case 'vd_cv_flying_sword_hit':
        this.spawnSkySwordTouchdownImpact(evt, ctx, 14, 1.8); return
      case 'vd_that_tinh_lien_chau':
        this.spawnThatTinhLienChau(evt, ctx); return
      case 'vd_cv_trigram_spark':
        this.spawnTrigramSpark(evt, ctx); return
      case 'vd_cv_bac_dau_dai_kiem_giang':
      case 'vd_bac_dau_dai_kiem_giang':
        this.spawnBacDauGrandSword(evt, ctx); return
      case 'vd_thai_cuc_auto_silent':
      case 'vd_thai_cuc_kiem_arc':
      case 'vd_thai_cuc_kiem_climax':
        this.spawnThaiCucKiemLaunch(presetId, evt, ctx); return
      case 'vd_thai_cuc_kiem_bagua_hit':
        this.spawnThaiCucKiemBaguaHit(evt, ctx); return
      case 'vd_quyen_mien_palm':
        this.spawnMienCleanCast(evt, ctx); return
      case 'vd_mien_taiji_imprint_hit':
        this.spawnMienTaijiImprintHit(evt, ctx); return
      case 'vd_quyen_bat_quai_palm':
      case 'vd_quyen_bat_quai_yin':
      case 'vd_quyen_bat_quai_yang':
        this.spawnBatQuaiSingleRing(presetId, evt, ctx); return
      case 'vd_bat_quai_yinyang_burst':
        this.spawnBatQuaiDetonateRing(evt, ctx); return
      case 'vd_quyen_thai_cuc_palm':
        this.spawnThaiCucQuyenPhase1Gather(evt, ctx); return
      case 'vd_thai_cuc_quyen_tier_1':
      case 'vd_thai_cuc_quyen_push_burst':
        this.spawnThaiCucQuyenTierBurst(1, (evt.worldScale ?? 1) >= 1.05, evt, ctx); return
      case 'vd_thai_cuc_quyen_tier_2':
        this.spawnThaiCucQuyenTierBurst(2, (evt.worldScale ?? 1) >= 1.05, evt, ctx); return
      case 'vd_thai_cuc_quyen_tier_3':
      case 'vd_thai_cuc_quyen_climax':
        this.spawnThaiCucQuyenTierBurst(3, presetId === 'vd_thai_cuc_quyen_climax' || (evt.worldScale ?? 1) >= 1.05, evt, ctx); return
    }
  }

  private spawnGroundFlat(
    fxId: string, wx: number, wy: number, wz: number, diamM: number, ttlSec: number,
    yawRad: number, liftM: number, hdr: number, groundHeightFn: (wx: number, wz: number) => number, opacity = 0.98, renderOrder = 17,
  ): void {
    this.flipbookPool.spawn({
      fxId, wx, wy: wy + liftM, wz,
      widthM: diamM, heightM: diamM, delaySec: 0, ttlSec,
      orientation: 'ground_flat', groundYawRad: yawRad, groundHeightFn,
      groundLiftM: liftM, opacity, hdr, renderOrder,
    })
  }

  // A1: Nhieu Nhu Chi Kiem progressive sine-wave snap slash
  private spawnNhieuNhuSineSlash(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const layer = evt.vfx3d?.previewLayer ?? 'full'
    const asScale = this.resolveEventAsScale(evt)
    const snapSec = evt.contactDelayMs !== undefined && evt.contactDelayMs > 0 ? evt.contactDelayMs * 0.001 : 0.333 / asScale
    if (layer === 'impact_only') {
      this.spawnNhieuNhuSnapHit(evt, ctx)
      return
    }
    // Build chord in the camera-facing (camRight, UP) plane so N/S/E/W casts never collapse edge-on.
    const camRightX = Math.cos(this.lastCamYawRad)
    const camRightZ = -Math.sin(this.lastCamYawRad)
    const viewFwdX = -Math.sin(this.lastCamYawRad)
    const viewFwdZ = -Math.cos(this.lastCamYawRad)
    let slantAngleRad = (Math.random() * 2 - 1) * 1.05
    if (this.lastSineSlashAngleRad !== null) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        if (Math.abs(slantAngleRad - this.lastSineSlashAngleRad) >= 0.42) break
        slantAngleRad = (Math.random() * 2 - 1) * 1.05
      }
    }
    this.lastSineSlashAngleRad = slantAngleRad
    const sweepSign = Math.random() < 0.5 ? -1 : 1
    const midWx = ctx.endWx
    const midY = ctx.endY + 1.12
    const midWz = ctx.endWz
    const halfLenM = 1.24
    const tanHoriz = Math.cos(slantAngleRad) * sweepSign
    const tanUp = Math.sin(slantAngleRad)
    const startWx = midWx - camRightX * tanHoriz * halfLenM
    const startY = midY - tanUp * halfLenM
    const startWz = midWz - camRightZ * tanHoriz * halfLenM
    const endWx = midWx + camRightX * tanHoriz * halfLenM
    const endY = midY + tanUp * halfLenM
    const endWz = midWz + camRightZ * tanHoriz * halfLenM
    this.sineSlashPool.spawn({
      startWx,
      startY,
      startWz,
      endWx,
      endY,
      endWz,
      snapSec,
      attackSpeedScale: asScale,
      flipSign: sweepSign,
      slantAngleRad,
      strikeDirX: viewFwdX,
      strikeDirZ: viewFwdZ,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x9be2ff, 2.9, 0.72, ctx.nightFactor)
  }

  private spawnNhieuNhuSnapHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (evt.vfx3d?.previewLayer === 'skill_only') return
    const asScale = this.resolveEventAsScale(evt)
    this.flipbookPool.spawn({
      fxId: 'combat/vd-sword-than-mon-hit', wx: ctx.endWx, wy: ctx.endY + 0.98, wz: ctx.endWz,
      widthM: 1.95, heightM: 1.95, delaySec: 0, ttlSec: 0.38 / asScale, flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 1, hdr: 0.98, renderOrder: 23,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xb8eeff, 3.0, 0.85, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 16), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.8))
  }

  // A2: Vo Dang Mien Chuong clean empty-hand cast + subtle translucent Taiji imprint on hit
  private spawnMienCleanCast(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (evt.vfx3d?.previewLayer === 'impact_only') {
      this.spawnMienTaijiImprintHit(evt, ctx)
      return
    }
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xdce8f2, 2.2, 0.55, ctx.nightFactor)
  }

  private spawnMienTaijiImprintHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (evt.vfx3d?.previewLayer === 'skill_only') return
    const asScale = this.resolveEventAsScale(evt)
    this.flipbookPool.spawn({
      fxId: 'combat/vd-quyen-mien-palm', wx: ctx.endWx, wy: ctx.endY + 0.96, wz: ctx.endWz,
      widthM: 1.82, heightM: 1.82, delaySec: 0, ttlSec: 0.42 / asScale, flipX: false,
      orientation: 'billboard', opacity: 0.72, hdr: 0.92, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xdce8f2, 2.4, 0.65, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 12), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.2))
  }

  // A3: Bat Quai Du Than Chuong strictly ONE clean flat-ground Taiji ring under target feet
  private resolveBaguaIsYang(presetId: string, evt: SkillVfxEvent): boolean {
    if (presetId === 'vd_quyen_bat_quai_yang') return true
    if (presetId === 'vd_quyen_bat_quai_yin') return false
    const sec = evt.vfx3d?.secondaryTextureSlot
    if (sec === 'tex_vd_taiji_half_yang') return true
    if (sec === 'tex_vd_taiji_half_yin') return false
    if (evt.vfx3d?.elementPalette === 'fire') return true
    if (evt.vfx3d?.elementPalette === 'earth') return false
    this.baguaPolarityParity = (this.baguaPolarityParity + 1) & 1
    return this.baguaPolarityParity === 1
  }

  private spawnBatQuaiSingleRing(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    const isYang = this.resolveBaguaIsYang(presetId, evt)
    const fxId = isYang ? 'combat/vd-quyen-bat-quai-yang' : 'combat/vd-quyen-bat-quai-yin'
    this.spawnGroundFlat(fxId, ctx.endWx, ctx.endY, ctx.endWz, 2.20, 0.46 / asScale, evt.rotationRad, 0.08, 0.94, ctx.groundHeightFn)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, isYang ? 0xffe199 : 0x9ed8ff, 3.0, 0.78, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 14), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.8))
  }

  private spawnBatQuaiDetonateRing(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    const diamM = Math.max(2.75, Math.min(3.45, ctx.radiusM * 2.15))
    this.spawnGroundFlat('combat/vd-bat-quai-yinyang-burst', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.54 / asScale, evt.rotationRad, 0.085, 0.96, ctx.groundHeightFn)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xe6f5ff, 3.8, 0.90, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 22), resolveImpulse(evt.vfx3d?.cameraShakePx, 2.8))
  }

  // A4: Chan Vo That Tiet Kiem Big Dipper falling sky swords
  private spawnChanVoSkySwordDrop(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    const flightSec = evt.contactDelayMs !== undefined && evt.contactDelayMs > 0 ? evt.contactDelayMs * 0.001 : 0.28 / asScale
    this.skySwordsPool.spawnSword({
      wx: ctx.endWx,
      groundY: ctx.endY,
      wz: ctx.endWz,
      anchorWx: ctx.heroWx,
      anchorWz: ctx.heroWz,
      starIndex: Math.round(evt.amount ?? 0),
      flightSec,
      attackSpeedScale: asScale,
    })
  }

  private spawnSkySwordTouchdownImpact(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, defaultHs = 10, defaultShake = 1.4): void {
    const asScale = this.resolveEventAsScale(evt)
    const rawRadiusM = evt.radiusPx > 0 ? evt.radiusPx / 46 : ctx.radiusM
    const baseDiamM = Math.max(1.65, Math.min(1.75, rawRadiusM * 1.61))
    const diamM = baseDiamM * Math.max(0.85, Math.min(1.65, evt.worldScale ?? 1.0))
    const yawRad = evt.rotationRad + (evt.amount ?? 0) * 0.72
    this.spawnGroundFlat('combat/vd-cv-sword-hit', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.44 / asScale, yawRad, 0.085, 0.96, ctx.groundHeightFn, 0.98, 18)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xeef4f8, 3.0, 0.80, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, defaultHs), resolveImpulse(evt.vfx3d?.cameraShakePx, defaultShake))
  }

  private spawnThatTinhLienChau(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    const diamM = Math.max(3.6, Math.min(4.4, ctx.radiusM * 2.4))
    this.spawnGroundFlat('combat/vd-bac-dau-constellation', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.58 / asScale, evt.rotationRad, 0.09, 0.98, ctx.groundHeightFn, 1, 19)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.3, ctx.endWz, 0xeef4f8, 4.6, 0.92, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 22), resolveImpulse(evt.vfx3d?.cameraShakePx, 2.6))
  }

  private spawnTrigramSpark(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const diamM = Math.max(2.15, Math.min(2.75, ctx.radiusM * 1.95))
    this.spawnGroundFlat('combat/vd-cv-trigram-spark', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.46, evt.rotationRad, 0.08, 0.96, ctx.groundHeightFn)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x9ee8ff, 2.6, 0.80, ctx.nightFactor)
  }

  private spawnBacDauGrandSword(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const diamM = Math.max(3.75, Math.min(4.40, ctx.radiusM * 2.15))
    this.spawnGroundFlat('combat/vd-bac-dau-constellation', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.62, evt.rotationRad, 0.085, 0.96, ctx.groundHeightFn)
    this.flipbookPool.spawn({
      fxId: 'combat/vd-bac-dau-grand-sword', wx: ctx.endWx, wy: ctx.endY + 1.86, wz: ctx.endWz,
      widthM: 3.52, heightM: 4.34, delaySec: 0, ttlSec: 0.62, flipX: false,
      orientation: 'billboard', opacity: 1, hdr: 0.97, renderOrder: 23,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.4, ctx.endWz, 0x9ee8ff, 4.6, 0.95, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 36), resolveImpulse(evt.vfx3d?.cameraShakePx, 4.8))
  }

  // A5: Thai Cuc Kiem expanding ground-hugging spinning Bagua ring cone wave
  private spawnThaiCucKiemLaunch(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (evt.vfx3d?.previewLayer === 'impact_only') {
      this.spawnThaiCucKiemBaguaHit(evt, ctx)
      return
    }
    const isClimax = presetId === 'vd_thai_cuc_kiem_climax'
    this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY, ctx.heroWz, 0xcce8f8, isClimax ? 3.8 : 3.0, 0.78, ctx.nightFactor)
  }

  private spawnThaiCucKiemBaguaHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (evt.vfx3d?.previewLayer === 'skill_only') return
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xeef4f8, 2.8, 0.72, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 12), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.4))
  }

  // A6: Thai Cuc Quyen Phase 1 sumi-e vortex gather -> Phase 2 three rising horizontal Taiji rings (LOW -> MID -> HIGH)
  private spawnThaiCucQuyenPhase1Gather(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    const gatherSec = evt.contactDelayMs !== undefined && evt.contactDelayMs > 0 ? evt.contactDelayMs * 0.001 : 0.375 / asScale
    const diamM = Math.max(3.6, Math.min(4.8, ctx.radiusM * 2.05))
    this.spawnGroundFlat('combat/vd-tcq-vortex-gather', ctx.endWx, ctx.endY, ctx.endWz, diamM, Math.max(0.28, gatherSec + 0.06), evt.rotationRad, 0.08, 0.94, ctx.groundHeightFn)
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0xe6eef4, 3.4, 0.72, ctx.nightFactor)
  }

  private spawnThaiCucQuyenTierBurst(tier: 1 | 2 | 3, isClimax: boolean, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const asScale = this.resolveEventAsScale(evt)
    if (tier === 1) {
      const diamM = isClimax ? 3.85 : 3.35
      this.spawnGroundFlat('combat/vd-thai-cuc-quyen-ground', ctx.endWx, ctx.endY, ctx.endWz, diamM, 0.58 / asScale, evt.rotationRad, 0.08, 0.94, ctx.groundHeightFn, 0.98, 18)
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.1, ctx.endWz, 0xe6eef4, isClimax ? 3.8 : 3.4, 0.78, ctx.nightFactor)
      ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 10), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.2))
      return
    }
    if (tier === 2) {
      const diamM = isClimax ? 4.40 : 3.85
      // Horizontal flat-parallel ring floating at waist height (+0.62m) without clamping to terrain.
      this.flipbookPool.spawn({
        fxId: 'combat/vd-thai-cuc-quyen-ground', wx: ctx.endWx, wy: ctx.endY + 0.62, wz: ctx.endWz,
        widthM: diamM, heightM: diamM, delaySec: 0, ttlSec: 0.56 / asScale,
        orientation: 'ground_flat', groundYawRad: -evt.rotationRad + Math.PI * 0.65,
        opacity: 0.98, hdr: 0.96, renderOrder: 20,
      })
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.62, ctx.endWz, 0xecf2f8, isClimax ? 4.1 : 3.6, 0.84, ctx.nightFactor)
      ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 12), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.6))
      return
    }
    const diamM = isClimax ? 4.95 : 4.35
    const ttlSec = (isClimax ? 0.64 : 0.56) / asScale
    // Horizontal flat-parallel ring floating at chest/shoulder height (+1.18m) without clamping to terrain.
    this.flipbookPool.spawn({
      fxId: 'combat/vd-thai-cuc-quyen-ground', wx: ctx.endWx, wy: ctx.endY + 1.18, wz: ctx.endWz,
      widthM: diamM, heightM: diamM, delaySec: 0, ttlSec,
      orientation: 'ground_flat', groundYawRad: evt.rotationRad + Math.PI * 1.15,
      opacity: 1, hdr: 0.98, renderOrder: 22,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 1.18, ctx.endWz, 0xf0f6fa, isClimax ? 4.4 : 3.8, 0.92, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, isClimax ? 24 : 20), resolveImpulse(evt.vfx3d?.cameraShakePx, isClimax ? 2.8 : 2.4))
  }

  public syncCameraYaw(camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    this.flipbookPool.syncCameraYaw(camYawRad)
    this.projectilePool.syncCameraYaw(camYawRad)
    this.calligraphyHelper.syncCameraYaw(camYawRad)
  }

  public update(dtSec: number, camYawRad: number, heroWx?: number, heroFootY?: number, heroWz?: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    this.flipbookPool.update(dt, camYawRad)
    this.projectilePool.update(dt, camYawRad)
    this.sineSlashPool.update(dt)
    this.skySwordsPool.update(dt, camYawRad)
    this.calligraphyHelper.update(dt, camYawRad, heroWx, heroFootY, heroWz)
  }

  public getActiveCount(): number {
    return this.flipbookPool.getActiveCount() + this.sineSlashPool.getActiveCount() + this.skySwordsPool.getActiveCount() + this.calligraphyHelper.getActiveCount()
  }

  public getActiveProjectileCount(): number {
    return this.projectilePool.getActiveProjectileCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.flipbookPool.dispose()
    this.projectilePool.dispose()
    this.sineSlashPool.dispose()
    this.skySwordsPool.dispose()
    this.calligraphyHelper.dispose()
    this.root.parent?.remove(this.root)
  }
}
