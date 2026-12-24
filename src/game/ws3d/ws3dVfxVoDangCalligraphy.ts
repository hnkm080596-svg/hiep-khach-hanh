// Dedicated WS3D Calligraphy VFX helper for Vo Dang Branch 3: Thu Phap Diem Huyet (3 dual_dagger Auto skills):
//   1) Huyen Hu Diem Huyet (vd_huyen_hu_diem_huyet): Unified 2x AOE ground brush circle + 1 random-yaw horizontal ground-plane brush slash
//   2) Ngan Cau Thiet Hoach (vd_ngan_cau_thiet_hoach): Deterministic 6-tier character ladder unlocked by Attack Speed,
//      fixed draw time per character -> Smooth Ink-to-Vermilion Character Shock-Echo + Flying Stroke Blades + Torso Acupoint Burst!
//   3) Y Thien Do Long Cong (vo_dang_y_thien_do_long_cong): 1.5x Unified 4-Quadrant Seal 5-Hit sequence:
//      4 ink characters drop directly into the 4 inner quadrants -> 5th 3D Imperial Seal slams 1:1 over them, framing & turning them Vermilion-Red!

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { Ws3dVfxVoDangFallingSealPool } from './ws3dVfxVoDangFallingSeal'
import { NGAN_CAU_6_TIERS, Ws3dVfxVoDangGlyphEngine, type NganCauGlyphTierMeta } from './ws3dVfxVoDangGlyphEngine'

const NGAN_CAU_TIER_BY_PRESET: Readonly<Record<string, number>> = {
  vd_but_ngan_cau_c0: 0,
  vd_but_ngan_cau_c1: 1,
  vd_but_ngan_cau_c2: 2,
  vd_but_ngan_cau_c3: 3,
  vd_but_ngan_cau_c4: 4,
  vd_but_ngan_cau_c5: 5,
  vd_but_ngan_cau_cast: 1,
}

export const VO_DANG_CALLIGRAPHY_PRESETS = new Set<string>([
  'vd_but_huyen_hu_slash',
  'vd_but_huyen_hu_circle',
  'vd_but_diem_huyet_hit',
  'vd_but_ngan_cau_cast',
  'vd_but_ngan_cau_c0',
  'vd_but_ngan_cau_c1',
  'vd_but_ngan_cau_c2',
  'vd_but_ngan_cau_c3',
  'vd_but_ngan_cau_c4',
  'vd_but_ngan_cau_c5',
  'vd_but_ngan_cau_hit',
  'vd_but_thiet_hoach_seal',
  'vd_ytdl_cast',
  'vd_ytdl_char_drop_1',
  'vd_ytdl_char_drop_2',
  'vd_ytdl_char_drop_3',
  'vd_ytdl_char_drop_4',
  'vd_ytdl_seal_slam',
  'vd_ytdl_climax_cast',
  'vd_ytdl_seal_hit',
])

const NGAN_CAU_STAGE_PREFETCH: readonly string[] = [
  'combat/vd-but-ngan-cau-hit',
  'combat/vd-but-thiet-hoach-seal',
]

export const VO_DANG_CALLIGRAPHY_PREFETCH: Readonly<Record<string, readonly string[]>> = {
  vd_but_huyen_hu_slash: ['combat/vd-but-huyen-hu-circle'],
  vd_but_huyen_hu_circle: ['combat/vd-but-huyen-hu-circle'],
  vd_but_diem_huyet_hit: [],
  vd_but_ngan_cau_cast: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c0: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c1: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c2: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c3: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c4: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_c5: NGAN_CAU_STAGE_PREFETCH,
  vd_but_ngan_cau_hit: ['combat/vd-but-ngan-cau-hit'],
  vd_but_thiet_hoach_seal: ['combat/vd-but-thiet-hoach-seal'],
  vd_ytdl_cast: [
    'combat/vd-ytdl-char-drop-hit',
    'combat/vd-ytdl-seal-ground-imprint',
    'combat/vd-ytdl-seal-air-shockwave',
  ],
  vd_ytdl_char_drop_1: ['combat/vd-ytdl-char-drop-hit'],
  vd_ytdl_char_drop_2: ['combat/vd-ytdl-char-drop-hit'],
  vd_ytdl_char_drop_3: ['combat/vd-ytdl-char-drop-hit'],
  vd_ytdl_char_drop_4: ['combat/vd-ytdl-char-drop-hit'],
  vd_ytdl_seal_slam: ['combat/vd-ytdl-seal-ground-imprint', 'combat/vd-ytdl-seal-air-shockwave'],
  vd_ytdl_climax_cast: ['combat/vd-ytdl-seal-ground-imprint', 'combat/vd-ytdl-seal-air-shockwave'],
  vd_ytdl_seal_hit: ['combat/vd-ytdl-seal-ground-imprint', 'combat/vd-ytdl-seal-air-shockwave'],
}

const YTDL_CHAR_DROP_INDEX_BY_PRESET: Readonly<Record<string, number>> = {
  vd_ytdl_char_drop_1: 0,
  vd_ytdl_char_drop_2: 1,
  vd_ytdl_char_drop_3: 2,
  vd_ytdl_char_drop_4: 3,
}

const NGAN_CAU_TORSO_LIFT_M = 1.08

function resolvePreviewFlags(evt: SkillVfxEvent): { readonly showSkill: boolean; readonly showImpact: boolean } {
  const layer = evt.vfx3d?.previewLayer ?? 'full'
  return { showSkill: layer !== 'impact_only', showImpact: layer !== 'skill_only' }
}

function resolveImpulse(evtVal: number | undefined, fallback: number): number {
  return evtVal !== undefined && evtVal > 0 ? evtVal : fallback
}

export class Ws3dVfxVoDangCalligraphyHelper {
  public readonly root = new THREE.Group()
  public readonly glyphEngine: Ws3dVfxVoDangGlyphEngine
  public readonly fallingSealPool: Ws3dVfxVoDangFallingSealPool
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private castSeed = 0

  constructor(assetBank: Ws3dVfxAssetBank, flipbookPool: Ws3dVfxPixelFlipbookPool, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_VoDangCalligraphyRoot'
    this.flipbookPool = flipbookPool
    this.pools = pools
    this.glyphEngine = new Ws3dVfxVoDangGlyphEngine(assetBank.getAssetCache(), assetBank.getFallbackTexture())
    this.fallingSealPool = new Ws3dVfxVoDangFallingSealPool(flipbookPool, pools, assetBank.getAssetCache())
    this.root.add(this.glyphEngine.root, this.fallingSealPool.root)
  }

  public syncCameraYaw(camYawRad: number): void {
    this.glyphEngine.syncCameraYaw(camYawRad)
    this.fallingSealPool.syncCameraYaw(camYawRad)
  }

  public update(dtSec: number, camYawRad: number, heroWx?: number, heroFootY?: number, heroWz?: number): void {
    this.glyphEngine.update(dtSec, camYawRad, heroWx, heroFootY, heroWz)
    this.fallingSealPool.update(dtSec, camYawRad)
  }

  public getActiveCount(): number {
    return this.glyphEngine.getActiveCount() + this.fallingSealPool.getActiveCount()
  }

  public dispose(): void {
    this.glyphEngine.dispose()
    this.fallingSealPool.dispose()
    this.root.parent?.remove(this.root)
  }

  private resolveAimDir(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): { readonly dirX: number; readonly dirZ: number } {
    const dx = ctx.endWx - ctx.heroWx
    const dz = ctx.endWz - ctx.heroWz
    const len = Math.hypot(dx, dz)
    if (len > 0.1) return { dirX: dx / len, dirZ: dz / len }
    const fb = logicalAngleToWorldDir(evt.rotationRad)
    return { dirX: fb.dirWx, dirZ: fb.dirWz }
  }

  public dispatch(presetId: string, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const nganCauTier = NGAN_CAU_TIER_BY_PRESET[presetId]
    if (nganCauTier !== undefined) {
      this.spawnNganCauLiveTargetDraw(nganCauTier, evt, ctx)
      return
    }
    const charIdx = YTDL_CHAR_DROP_INDEX_BY_PRESET[presetId]
    if (charIdx !== undefined) {
      this.spawnYtdlSmallCharPreHit(charIdx, evt, ctx, asScale)
      return
    }
    switch (presetId) {
      case 'vd_but_huyen_hu_slash':
      case 'vd_but_huyen_hu_circle':
        this.spawnHuyenHuGroundCircle(evt, ctx, asScale); return
      case 'vd_but_diem_huyet_hit':
        if (evt.id.startsWith('preview_impact_')) this.spawnDiemHuyetLiveSlashHit(evt, ctx, asScale, 0)
        return
      case 'vd_but_ngan_cau_hit':
        if (evt.id.startsWith('preview_impact_')) {
          this.spawnNganCauExplosionAt(NGAN_CAU_6_TIERS[2]!, ctx.endWx, ctx.endY, ctx.endWz, ctx.nightFactor, ctx.onImpulse)
        }
        return
      case 'vd_but_thiet_hoach_seal':
        this.spawnThietHoachSealBurst(evt, ctx, asScale); return
      case 'vd_ytdl_cast':
        this.spawnYtdlHeroCastCoil(false, evt, ctx, asScale); return
      case 'vd_ytdl_seal_slam':
        this.spawnYtdl3dSealDrop(false, evt, ctx, asScale); return
      case 'vd_ytdl_climax_cast':
        this.spawnYtdl3dSealDrop(true, evt, ctx, asScale); return
      case 'vd_ytdl_seal_hit':
        this.fallingSealPool.spawn({
          wx: ctx.endWx, groundY: ctx.endY, wz: ctx.endWz,
          scale: 1.0, isClimax: false, yawRad: evt.rotationRad,
          nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn,
          showSkill: false, showImpact: true, attackSpeedScale: asScale, onImpulse: ctx.onImpulse,
        })
        return
    }
  }

  // 1) Huyen Hu Diem Huyet: Unified 2x AOE Skill VFX -> 4.16m ground brush circle + 1 random-yaw horizontal ground-plane slash!
  private spawnHuyenHuGroundCircle(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const { showSkill } = resolvePreviewFlags(evt)
    if (!showSkill && !evt.id.startsWith('preview_impact_')) return
    this.castSeed += 1
    this.flipbookPool.spawn({
      fxId: 'combat/vd-but-huyen-hu-circle',
      wx: ctx.endWx, wy: ctx.endY + 0.08, wz: ctx.endWz,
      widthM: 4.16, heightM: 4.16,
      delaySec: 0, ttlSec: 0.64 / asScale, animDurationSec: 0.34 / asScale, fadeOutSec: 0.22 / asScale,
      orientation: 'ground_flat', groundYawRad: Math.random() * Math.PI * 2,
      groundHeightFn: ctx.groundHeightFn, groundLiftM: 0.08,
      opacity: 0.98, hdr: 0.95, renderOrder: 17,
    })
    this.glyphEngine.spawnLiveBrushSlash({
      wx: ctx.endWx,
      wy: ctx.endY + 0.095,
      wz: ctx.endWz,
      asScale,
      delaySec: 0.09 / asScale,
      sizeM: 3.92,
      groundPlane: true,
      groundYawRad: Math.random() * Math.PI * 2,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.35, ctx.endWz, 0xece4d2, 4.2, 0.72, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 14), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.5))
  }

  private spawnDiemHuyetLiveSlashHit(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number, delaySec: number): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    this.glyphEngine.spawnLiveBrushSlash({
      wx: ctx.endWx,
      wy: ctx.endY + 0.095,
      wz: ctx.endWz,
      asScale,
      delaySec,
      sizeM: 3.92,
      groundPlane: true,
      groundYawRad: Math.random() * Math.PI * 2,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + 0.35, ctx.endWz, 0xece4d2, 4.2, 0.72, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 14), resolveImpulse(evt.vfx3d?.cameraShakePx, 1.5))
  }

  // 2) Ngan Cau Thiet Hoach: Deterministic tier character with FIXED draw time -> Torso-centered Acupoint Calligraphy Burst!
  private spawnNganCauLiveTargetDraw(tierIndex: number, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const endWx = ctx.endWx
    const endY = ctx.endY
    const endWz = ctx.endWz
    const nightFactor = ctx.nightFactor
    const onImpulse = ctx.onImpulse
    const tierMeta = NGAN_CAU_6_TIERS[Math.max(0, Math.min(NGAN_CAU_6_TIERS.length - 1, tierIndex))]!

    if (!showSkill) {
      if (showImpact) this.spawnNganCauExplosionAt(tierMeta, endWx, endY, endWz, nightFactor, onImpulse)
      return
    }
    this.glyphEngine.spawnLiveTargetBrushCharacter({
      tierIndex,
      wx: endWx,
      wy: endY + NGAN_CAU_TORSO_LIFT_M,
      wz: endWz,
      onExplode: (completedTier) => {
        if (showImpact) this.spawnNganCauExplosionAt(completedTier, endWx, endY, endWz, nightFactor, onImpulse)
      },
    })
  }

  private spawnNganCauExplosionAt(
    tier: NganCauGlyphTierMeta,
    wx: number,
    groundY: number,
    wz: number,
    nightFactor: number,
    onImpulse: (hs: number, sh: number) => void,
  ): void {
    const burstWidthM = 2.16 * tier.blastScale
    const burstHeightM = burstWidthM * (184 / 208)
    const torsoWy = groundY + NGAN_CAU_TORSO_LIFT_M
    // Torso-centered PixelFX implosion recolored to Wuxia Sumi-Ink Void & Cinnabar-Vermilion Qi (208x184 x 12f)
    this.flipbookPool.spawn({
      fxId: 'combat/vd-but-ngan-cau-hit',
      wx, wy: torsoWy, wz,
      widthM: burstWidthM, heightM: burstHeightM,
      delaySec: 0, ttlSec: 0.48 + tier.tierIndex * 0.025,
      flipX: (this.castSeed++ & 1) === 1,
      orientation: 'billboard', opacity: 0.96, hdr: 0.98, renderOrder: 22,
    })
    const lightR = 2.4 + tier.tierIndex * 0.25
    this.pools.spawnImpactLight(wx, torsoWy, wz, 0xf2bdb0, lightR, 0.76 + tier.tierIndex * 0.03, nightFactor)
    onImpulse(13 + tier.tierIndex * 3, 1.5 + tier.tierIndex * 0.45)
  }

  private spawnThietHoachSealBurst(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const { showImpact } = resolvePreviewFlags(evt)
    if (!showImpact) return
    const sealWidthM = 2.85
    const sealHeightM = sealWidthM * (184 / 208)
    this.flipbookPool.spawn({
      fxId: 'combat/vd-but-thiet-hoach-seal',
      wx: ctx.endWx, wy: ctx.endY + NGAN_CAU_TORSO_LIFT_M, wz: ctx.endWz,
      widthM: sealWidthM, heightM: sealHeightM,
      delaySec: 0, ttlSec: 0.58 / asScale,
      flipX: false, orientation: 'billboard', opacity: 0.98, hdr: 0.98, renderOrder: 23,
    })
    this.pools.spawnImpactLight(ctx.endWx, ctx.endY + NGAN_CAU_TORSO_LIFT_M, ctx.endWz, 0xf0dcd0, 3.6, 0.84, ctx.nightFactor)
    ctx.onImpulse(resolveImpulse(evt.vfx3d?.hitstopMs, 24), resolveImpulse(evt.vfx3d?.cameraShakePx, 2.9))
  }

  // 3A) Y Thien Do Long Cong 1.5x Hero Cast Coil
  private spawnYtdlHeroCastCoil(isClimax: boolean, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    const { dirX, dirZ } = this.resolveAimDir(evt, ctx)
    const aimYawRad = Math.atan2(dirZ, dirX)
    if (showSkill) {
      this.glyphEngine.spawnHeroShoulderCalligraphyCoil({
        heroWx: ctx.heroWx,
        heroFootY: ctx.heroY,
        heroWz: ctx.heroWz,
        aimYawRad,
        asScale,
        isClimax,
      })
    } else if (showImpact && evt.id.startsWith('preview_impact_')) {
      this.fallingSealPool.spawn({
        wx: ctx.endWx, groundY: ctx.endY, wz: ctx.endWz,
        scale: 1.0, isClimax, yawRad: evt.rotationRad,
        nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn,
        showSkill: false, showImpact: true, attackSpeedScale: asScale, onImpulse: ctx.onImpulse,
      })
    }
  }

  // 3B) Y Thien Do Long Cong Hits 1..4: 4 Black-Ink Characters drop directly into the 4 inner seal quadrants!
  private spawnYtdlSmallCharPreHit(charIndex: number, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    this.fallingSealPool.spawnSmallCharDrop({
      charIndex,
      wx: ctx.endWx,
      groundY: ctx.endY,
      wz: ctx.endWz,
      yawRad: evt.rotationRad,
      nightFactor: ctx.nightFactor,
      groundHeightFn: ctx.groundHeightFn,
      showSkill,
      showImpact,
      attackSpeedScale: asScale,
      onImpulse: ctx.onImpulse,
    })
    if (!showSkill && showImpact && evt.id.startsWith('preview_impact_')) {
      this.fallingSealPool.spawn({
        wx: ctx.endWx, groundY: ctx.endY, wz: ctx.endWz,
        scale: 1.0, isClimax: false, yawRad: evt.rotationRad,
        nightFactor: ctx.nightFactor, groundHeightFn: ctx.groundHeightFn,
        showSkill: false, showImpact: true, attackSpeedScale: asScale, onImpulse: ctx.onImpulse,
      })
    }
  }

  // 3C) Y Thien Do Long Cong Hit 5: 3D Imperial Seal slams 1:1 over the 4 characters, framing & turning them Vermilion-Red!
  private spawnYtdl3dSealDrop(isClimax: boolean, evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, asScale: number): void {
    const { showSkill, showImpact } = resolvePreviewFlags(evt)
    this.fallingSealPool.spawn({
      wx: ctx.endWx,
      groundY: ctx.endY,
      wz: ctx.endWz,
      scale: isClimax ? 1.18 : 1.0,
      isClimax,
      yawRad: evt.rotationRad,
      nightFactor: ctx.nightFactor,
      groundHeightFn: ctx.groundHeightFn,
      showSkill,
      showImpact,
      attackSpeedScale: asScale,
      onImpulse: ctx.onImpulse,
    })
  }
}
