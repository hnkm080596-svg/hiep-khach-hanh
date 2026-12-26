// Declarative v3.4 combat specs for Vo Dang Branch 3: Thu Phap Diem Huyet (3 dual_dagger Auto skills):
//   1) vd_huyen_hu_diem_huyet       (T2 Vo   - 2x AOE unified ground-plane Chinese brush circle + 1 random-yaw live brush slash)
//   2) vd_ngan_cau_thiet_hoach      (T3 Tuyet- Deterministic 6-character ladder unlocked by Attack Speed thresholds,
//                                              fixed cast duration per character, higher stroke count = higher damage!)
//   3) vo_dang_y_thien_do_long_cong (T5 Tran - 1.5x Grand 5-Hit: 4 grounded glyphs Yi-Tian-Tu-Long persist on earth
//                                              -> turn Vermilion-Red with Square Seal Frames when 5th 3D Seal slams!)

import { makeStage, makeVfx3d, type V34MartialSkillSpec } from './v34SkillSpecTypes'

const NGAN_CAU_INK_HIT_VFX = makeVfx3d({
  presetId: 'vd_but_ngan_cau_hit',
  meshKind: 'shockwave_ring',
  textureSlot: 'tex_tho_taiji_ink',
  elementPalette: 'fire',
  lightColorHex: '#f2dfd0',
  accentColorHex: '#c8281e',
  hdrIntensity: 0.96,
  lightRadiusM: 3.1,
  hitstopMs: 18,
  cameraShakePx: 2.2,
  groundConform: false,
})

function makeNganCauTierStage(opts: {
  readonly tierIndex: number
  readonly stageId: string
  readonly minAttackSpeed: number
  readonly fixedCastSec: number
  readonly animFrames: number
  readonly contactFrame: number
  readonly stagePowerRatio: number
  readonly breakDamage: number
  readonly aoeRadiusPx: number
  readonly hitstopMs: number
  readonly shakePx: number
}) {
  const presetId = `vd_but_ngan_cau_c${opts.tierIndex}`
  const baseStage = makeStage({
    stageId: opts.stageId,
    animClipOverride: opts.tierIndex % 2 === 0 ? 'amkhi_throw_quick' : 'amkhi_throw_barrage',
    targetingMode: 'ground_target',
    stageCadenceSec: opts.fixedCastSec,
    defaultAoeRadiusPx: opts.aoeRadiusPx,
    forwardGroundOffsetPx: 132,
    stagePowerRatio: opts.stagePowerRatio,
    armorPierceFraction: 0.15,
    breakDamage: opts.breakDamage,
    animFrames: opts.animFrames,
    animFps: 24,
    contactFrame: opts.contactFrame,
    vfxPeakFrame: opts.contactFrame,
    worldScale: Number((0.92 + opts.tierIndex * 0.05).toFixed(2)),
    audioPitch: Number((1.1 - opts.tierIndex * 0.045).toFixed(3)),
    onHitBurstKind: 'vd_but_ngan_cau_hit',
    onHitVfx3d: NGAN_CAU_INK_HIT_VFX,
    vfx3d: makeVfx3d({
      presetId,
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_tho_taiji_ink',
      elementPalette: 'fire',
      lightColorHex: '#f2dfd0',
      accentColorHex: '#c8281e',
      hdrIntensity: 0.95,
      lightRadiusM: Number((2.6 + opts.tierIndex * 0.25).toFixed(2)),
      hitstopMs: opts.hitstopMs,
      cameraShakePx: opts.shakePx,
    }),
  })
  return {
    ...baseStage,
    minAttackSpeed: opts.minAttackSpeed,
    fixedTiming: true,
  }
}

function makeYtdlCharDropVfx(presetId: string) {
  return makeVfx3d({
    presetId,
    meshKind: 'shockwave_ring',
    textureSlot: 'tex_tho_taiji_ink',
    elementPalette: 'earth',
    lightColorHex: '#ecd8c4',
    accentColorHex: '#c8281e',
    hdrIntensity: 0.94,
    lightRadiusM: 3.1,
    hitstopMs: 10,
    cameraShakePx: 1.5,
    groundConform: true,
  })
}

const YTDL_CHAR_1_VFX = makeYtdlCharDropVfx('vd_ytdl_char_drop_1')
const YTDL_CHAR_2_VFX = makeYtdlCharDropVfx('vd_ytdl_char_drop_2')
const YTDL_CHAR_3_VFX = makeYtdlCharDropVfx('vd_ytdl_char_drop_3')
const YTDL_CHAR_4_VFX = makeYtdlCharDropVfx('vd_ytdl_char_drop_4')

const YTDL_SEAL_SLAM_VFX = makeVfx3d({
  presetId: 'vd_ytdl_seal_slam',
  meshKind: 'shockwave_ring',
  textureSlot: 'tex_tho_taiji_ink',
  elementPalette: 'earth',
  lightColorHex: '#f0baa0',
  accentColorHex: '#c8281e',
  hdrIntensity: 0.97,
  lightRadiusM: 4.8,
  hitstopMs: 32,
  cameraShakePx: 4.6,
  groundConform: true,
})

export const V34_VO_DANG_CALLIGRAPHY_SKILL_SPECS: readonly V34MartialSkillSpec[] = [
  {
    skillId: 'vd_huyen_hu_diem_huyet',
    audioId: 'sfx_brush_ink_sweep',
    elementOverride: 'water',
    combatDamageType: 'elemental',
    damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 118,
    meleeContactStandoffM: 2.15,
    stages: [
      makeStage({
        stageId: 'vd_hhdh_1',
        animClipOverride: 'attack_vd_kiem_chi_1',
        targetingMode: 'melee_arc',
        stageCadenceSec: 0.78,
        defaultAoeRadiusPx: 184,
        arcAngleDeg: 120,
        armorPierceFraction: 0.12,
        animFrames: 16,
        animFps: 24,
        contactFrame: 5,
        vfxPeakFrame: 5,
        worldScale: 1.0,
        audioPitch: 0.98,
        vfx3d: makeVfx3d({
          presetId: 'vd_but_huyen_hu_slash',
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_tho_taiji_ink',
          elementPalette: 'water',
          lightColorHex: '#ece4d2',
          accentColorHex: '#0e1015',
          hdrIntensity: 0.94,
          lightRadiusM: 4.4,
          hitstopMs: 14,
          cameraShakePx: 1.5,
          groundConform: true,
        }),
      }),
      makeStage({
        stageId: 'vd_hhdh_2',
        animClipOverride: 'attack_vd_lac_anh_022',
        targetingMode: 'melee_arc',
        stageCadenceSec: 0.78,
        defaultAoeRadiusPx: 188,
        arcAngleDeg: 125,
        armorPierceFraction: 0.12,
        animFrames: 16,
        animFps: 24,
        contactFrame: 5,
        vfxPeakFrame: 5,
        worldScale: 1.0,
        audioPitch: 1.04,
        vfx3d: makeVfx3d({
          presetId: 'vd_but_huyen_hu_slash',
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_tho_taiji_ink',
          elementPalette: 'water',
          lightColorHex: '#ece4d2',
          accentColorHex: '#0e1015',
          hdrIntensity: 0.94,
          lightRadiusM: 4.4,
          hitstopMs: 14,
          cameraShakePx: 1.5,
          groundConform: true,
        }),
      }),
    ],
    effects: {
      restoreMaxMpFractionOnHit: 0.015,
      onHitSlow: { fraction: 0.18, durationSec: 2.5 },
      onHitAttackSlow: { fraction: 0.15, durationSec: 2.5 },
    },
  },
  {
    skillId: 'vd_ngan_cau_thiet_hoach',
    audioId: 'sfx_brush_iron_stroke',
    elementOverride: 'fire',
    combatDamageType: 'elemental',
    damageComponents: [{ kind: 'element', element: 'fire', ratio: 1 }],
    engageRangePx: 220,
    // 6 deterministic calligraphy stages ordered by stroke count (2 -> 4 -> 8 -> 11 -> 15 -> 16 strokes).
    // Attack Speed unlocks higher-stroke characters; each character has a FIXED cast duration & scaling damage!
    stages: [
      // Tier 0: Dao (2 strokes) - unlocked from base (AS >= 0.60), fixed 0.52s cast, 0.82x damage
      makeNganCauTierStage({
        tierIndex: 0, stageId: 'vd_ncth_c0_dao', minAttackSpeed: 0.60, fixedCastSec: 0.52,
        animFrames: 13, contactFrame: 6, stagePowerRatio: 0.82, breakDamage: 8, aoeRadiusPx: 68, hitstopMs: 13, shakePx: 1.5,
      }),
      // Tier 1: Thien (4 strokes) - unlocked at default AS >= 1.00, fixed 0.62s cast, 1.00x damage
      makeNganCauTierStage({
        tierIndex: 1, stageId: 'vd_ncth_c1_thien', minAttackSpeed: 1.00, fixedCastSec: 0.62,
        animFrames: 15, contactFrame: 8, stagePowerRatio: 1.00, breakDamage: 10, aoeRadiusPx: 72, hitstopMs: 15, shakePx: 1.8,
      }),
      // Tier 2: Vo (8 strokes) - unlocked at AS >= 1.18, fixed 0.76s cast, 1.26x damage
      makeNganCauTierStage({
        tierIndex: 2, stageId: 'vd_ncth_c2_vo', minAttackSpeed: 1.18, fixedCastSec: 0.76,
        animFrames: 18, contactFrame: 11, stagePowerRatio: 1.26, breakDamage: 13, aoeRadiusPx: 78, hitstopMs: 18, shakePx: 2.2,
      }),
      // Tier 3: Do (11 strokes) - unlocked at AS >= 1.38, fixed 0.88s cast, 1.54x damage
      makeNganCauTierStage({
        tierIndex: 3, stageId: 'vd_ncth_c3_do', minAttackSpeed: 1.38, fixedCastSec: 0.88,
        animFrames: 21, contactFrame: 14, stagePowerRatio: 1.54, breakDamage: 17, aoeRadiusPx: 84, hitstopMs: 21, shakePx: 2.7,
      }),
      // Tier 4: Phong (15 strokes) - unlocked at AS >= 1.62, fixed 1.00s cast, 1.78x damage
      makeNganCauTierStage({
        tierIndex: 4, stageId: 'vd_ncth_c4_phong', minAttackSpeed: 1.62, fixedCastSec: 1.00,
        animFrames: 24, contactFrame: 17, stagePowerRatio: 1.78, breakDamage: 21, aoeRadiusPx: 90, hitstopMs: 24, shakePx: 3.2,
      }),
      // Tier 5: Long (16 strokes) - unlocked at AS >= 1.85, fixed 1.12s cast, 2.00x damage
      makeNganCauTierStage({
        tierIndex: 5, stageId: 'vd_ncth_c5_long', minAttackSpeed: 1.85, fixedCastSec: 1.12,
        animFrames: 26, contactFrame: 19, stagePowerRatio: 2.00, breakDamage: 25, aoeRadiusPx: 98, hitstopMs: 27, shakePx: 3.8,
      }),
    ],
    effects: {
      onHitAttackSlow: { fraction: 0.2, durationSec: 2.0 },
      onHitArmorShredStack: { fractionPerStack: 0.05, maxStacks: 3, durationSec: 4.5 },
      targetStackDetonation: {
        stackKey: 'thiet_hoach_an',
        triggerEvery: 3,
        stackDecaySec: 8.0,
        aoeRadiusPx: 92,
        bonusPowerRatio: 0.52,
        bonusBreakDamage: 24,
        dispelEnemyBuffCount: 1,
        vfxBurstKind: 'vd_but_thiet_hoach_seal',
        worldScale: 1.05,
        audioId: 'sfx_climax_taiji_chime',
        vfx3d: makeVfx3d({
          presetId: 'vd_but_thiet_hoach_seal',
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_tho_taiji_ink',
          elementPalette: 'fire',
          lightColorHex: '#f0dcd0',
          accentColorHex: '#c4271d',
          hdrIntensity: 0.96,
          lightRadiusM: 3.6,
          hitstopMs: 24,
          cameraShakePx: 2.9,
          groundConform: false,
        }),
      },
    },
  },
  {
    skillId: 'vo_dang_y_thien_do_long_cong',
    audioId: 'sfx_brush_glyph_drop',
    elementOverride: 'earth',
    combatDamageType: 'elemental',
    damageComponents: [{ kind: 'element', element: 'earth', ratio: 1 }],
    engageRangePx: 215,
    stages: [
      makeStage({
        stageId: 'vd_ytdl_seal_1',
        animClipOverride: 'attack_vd_lac_anh_022',
        targetingMode: 'ground_target',
        stageCadenceSec: 1.18,
        defaultAoeRadiusPx: 162,
        forwardGroundOffsetPx: 132,
        stagePowerRatio: 0.15,
        armorPierceFraction: 0.2,
        breakDamage: 3,
        animFrames: 18,
        animFps: 24,
        contactFrame: 6,
        vfxPeakFrame: 6,
        worldScale: 1.0,
        radialKnockbackPx: 32,
        contactBurstKind: 'vd_ytdl_char_drop_1',
        contactVfx3d: YTDL_CHAR_1_VFX,
        repeatHitSpec: {
          hitCount: 5,
          intervalSec: 0.12,
          initialHitUseStageSpec: true,
          perHitPowerRatio: 0.2,
          perHitPowerRatios: [0.15, 0.15, 0.15, 0.15, 0.40],
          perHitBreakDamage: 3,
          perHitBreakDamages: [3, 3, 3, 3, 10],
          perHitAudioIds: [
            'sfx_brush_glyph_drop',
            'sfx_brush_glyph_drop',
            'sfx_brush_glyph_drop',
            'sfx_brush_glyph_drop',
            'sfx_seal_vermilion_slam',
          ],
          perHitAudioPitches: [0.94, 0.99, 1.05, 1.11, 1.0],
          perHitBurstKind: 'vd_ytdl_char_drop_2',
          perHitBurstKinds: [
            'vd_ytdl_char_drop_1',
            'vd_ytdl_char_drop_2',
            'vd_ytdl_char_drop_3',
            'vd_ytdl_char_drop_4',
            'vd_ytdl_seal_slam',
          ],
          perHitVfx3ds: [
            YTDL_CHAR_1_VFX,
            YTDL_CHAR_2_VFX,
            YTDL_CHAR_3_VFX,
            YTDL_CHAR_4_VFX,
            YTDL_SEAL_SLAM_VFX,
          ],
          applySealOnExtraHits: false,
          finalPulseOnlyKnockback: true,
          lockImpactPoint: true,
        },
        vfx3d: makeVfx3d({
          presetId: 'vd_ytdl_cast',
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_tho_taiji_ink',
          elementPalette: 'earth',
          lightColorHex: '#f0baa0',
          accentColorHex: '#c8281e',
          hdrIntensity: 0.96,
          lightRadiusM: 4.8,
          groundConform: true,
        }),
      }),
    ],
    everyNthCastClimax: {
      everyN: 3,
      aoeRadiusPx: 192,
      overrideFinalRepeatPulse: true,
      presetId: 'vd_ytdl_climax_cast',
      worldScale: 1.18,
      audioId: 'sfx_climax_taiji_chime',
      bonusBreakDamage: 28,
      vfx3d: makeVfx3d({
        presetId: 'vd_ytdl_climax_cast',
        meshKind: 'shockwave_ring',
        textureSlot: 'tex_tho_taiji_ink',
        secondaryTextureSlot: 'tex_vd_tai_chi_yinyang',
        elementPalette: 'earth',
        lightColorHex: '#f4c8ae',
        accentColorHex: '#c8281e',
        hdrIntensity: 0.98,
        lightRadiusM: 6.0,
        hitstopMs: 42,
        cameraShakePx: 5.8,
        groundConform: true,
      }),
    },
    effects: {
      bonusCritRate: 0.12,
      onHitSlow: { fraction: 0.2, durationSec: 2.5 },
      onHitArmorShredStack: { fractionPerStack: 0.06, maxStacks: 3, durationSec: 4.5 },
    },
  },
]
