// Declarative v3.4 combat specs for all 6 Origin Basic Auto skills + 10 Giang Ho manual skills
// (8 Auto + 2 Than Phap), unified with Thieu Lam & Vo Dang into the canonical 36-skill registry.

import { V34_THIEU_LAM_SKILL_SPECS } from './v34ThieuLamSkillSpecs'
import { V34_VO_DANG_SKILL_SPECS } from './v34VoDangSkillSpecs'
import { makeStage, makeVfx3d, type V34MartialSkillSpec } from './v34SkillSpecTypes'

const FLUTE_MOBILE_LOOP = {
  standAnimClip: 'flute_play_stand_loop',
  moveAnimClip: 'flute_play_move_loop',
  moveSpeedMultiplier: 0.5,
  holdSec: 1.25,
} as const

export type {
  V34FinalRepeatPulseClimaxSpec,
  V34MartialSkillSpec,
  V34SelfStackBuffEffect,
  V34SkillEffectSpec,
} from './v34SkillSpecTypes'

const V34_BASIC_AND_JIANGHU_SPECS: readonly V34MartialSkillSpec[] = [
  // --- 6 Origin Basic [Auto] (3 MP, 0s CD, Cao Cap at 2,700 casts -> level >= 5) ---
  {
    skillId: 'skill_basic_quyen_phap',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 92, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'basic_quyen_1', animClipOverride: 'attack_dc_chinh_kich_l', targetingMode: 'melee_arc', stageCadenceSec: 0.78, defaultAoeRadiusPx: 74, arcAngleDeg: 105, armorPierceFraction: 0.05, worldScale: 0.90, audioPitch: 0.97, vfx3d: makeVfx3d({ presetId: 'basic_quyen_imprint_1', meshKind: 'thrust_cone', textureSlot: 'tex_hit_flashes_7x4', elementPalette: 'physical', lightColorHex: '#f2e0ba', hdrIntensity: 0.95, subUvRows: 4, subUvCols: 7 }) }),
      makeStage({ stageId: 'basic_quyen_2', animClipOverride: 'attack_dc_chinh_kich_r', targetingMode: 'melee_arc', stageCadenceSec: 0.78, defaultAoeRadiusPx: 74, arcAngleDeg: 105, armorPierceFraction: 0.05, worldScale: 0.90, audioPitch: 1.01, vfx3d: makeVfx3d({ presetId: 'basic_quyen_imprint_2', meshKind: 'thrust_cone', textureSlot: 'tex_hit_flashes_7x4', elementPalette: 'physical', lightColorHex: '#f2e0ba', hdrIntensity: 0.95, subUvRows: 4, subUvCols: 7 }) }),
      makeStage({ stageId: 'basic_quyen_3', animClipOverride: 'attack_dc_cau_quyen_r', targetingMode: 'melee_arc', stageCadenceSec: 0.78, defaultAoeRadiusPx: 74, arcAngleDeg: 110, armorPierceFraction: 0.05, worldScale: 0.90, audioPitch: 1.06, vfx3d: makeVfx3d({ presetId: 'basic_quyen_imprint_3', meshKind: 'slash_arc_wide', textureSlot: 'tex_hit_flashes_7x4', elementPalette: 'physical', lightColorHex: '#f2e0ba', hdrIntensity: 0.95, subUvRows: 4, subUvCols: 7 }) }),
    ],
    effects: { caoCap: { breakDamageBonusFraction: 0.25, restoreFlatMpOnCrit: 1 } },
  },
  {
    skillId: 'skill_basic_dao_phap',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 98, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'basic_dao_1', animClipOverride: 'attack_nm_tu_bi_1', targetingMode: 'melee_arc', stageCadenceSec: 0.88, defaultAoeRadiusPx: 78, arcAngleDeg: 145, armorPierceFraction: 0.06, worldScale: 0.90, vfx3d: makeVfx3d({ presetId: 'basic_dao_arc', meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_daoguang_ribbon', elementPalette: 'physical', lightColorHex: '#f0d8a8', hdrIntensity: 0.95 }) }),
    ],
    effects: { caoCap: { arcAngleDeg: 165, onHitDotSpec: { effectId: 'bleed_basic_dao', dpsMightRatio: 0.1, durationSec: 3.0, maxStacks: 3 } } },
  },
  {
    skillId: 'skill_basic_con_phap',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 104, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'basic_con_1', animClipOverride: 'attack_vd_dinh_giang_2', targetingMode: 'melee_arc', stageCadenceSec: 0.92, defaultAoeRadiusPx: 82, arcAngleDeg: 140, armorPierceFraction: 0.08, animFrames: 16, contactFrame: 5, vfxPeakFrame: 5, worldScale: 0.92, vfx3d: makeVfx3d({ presetId: 'basic_con_sweep', meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sweep_arc', elementPalette: 'physical', lightColorHex: '#e6c88a', hdrIntensity: 0.95 }) }),
    ],
    effects: { caoCap: { armorPierceBonus: 0.07, normalMobKnockbackPx: 14 } },
  },
  {
    skillId: 'skill_basic_kiem_phap',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 98, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'basic_kiem_1', animClipOverride: 'attack_vd_kiem_chi_1', targetingMode: 'melee_arc', stageCadenceSec: 0.82, defaultAoeRadiusPx: 78, arcAngleDeg: 125, armorPierceFraction: 0.06, worldScale: 0.90, vfx3d: makeVfx3d({ presetId: 'basic_kiem_crescent', meshKind: 'slash_arc_crescent', textureSlot: 'tex_slash_sword_light', elementPalette: 'physical', lightColorHex: '#dcefff', hdrIntensity: 1.0 }) }),
    ],
    effects: { caoCap: { critRateBonus: 0.08, radiusPx: 108 } },
  },
  {
    skillId: 'skill_basic_am_khi',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 210,
    stages: [
      makeStage({
        stageId: 'basic_amkhi_1', animClipOverride: 'amkhi_throw_quick', targetingMode: 'projectile', stageCadenceSec: 0.8, defaultAoeRadiusPx: 20, armorPierceFraction: 0.05, animFrames: 14, contactFrame: 6, worldScale: 0.85,
        projectileSpec: { speedPxPerSec: 640, radiusPx: 16, maxRangePx: 210, pierceCount: 0, spreadCount: 3, spreadAngleDeg: 24, stopsAtObstacle: true },
        onHitBurstKind: 'basic_amkhi_bolt_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'basic_amkhi_bolt_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', elementPalette: 'physical', lightColorHex: '#e2ecff', hdrIntensity: 0.95, lightRadiusM: 2.8, hitstopMs: 12, cameraShakePx: 1.4 }),
        vfx3d: makeVfx3d({ presetId: 'basic_amkhi_bolt', meshKind: 'projectile_bolt', textureSlot: 'tex_trail_qi_ribbon', elementPalette: 'physical', lightColorHex: '#e2ecff', hdrIntensity: 0.95 }),
      }),
    ],
    effects: { caoCap: { projectilePierceCount: 1 } },
  },
  {
    skillId: 'skill_basic_tieu_phap',
    elementOverride: 'water', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 180,
    stages: [
      makeStage({
        stageId: 'basic_tieu_1', animClipOverride: 'flute_play_stand_loop', preserveActiveAnimClip: true, continuousMobileLoop: FLUTE_MOBILE_LOOP, targetingMode: 'self_aoe', stageCadenceSec: 0.86, defaultAoeRadiusPx: 180, forwardGroundOffsetPx: 0, armorPierceFraction: 0.05, animFrames: 16, contactFrame: 5, worldScale: 0.85,
        vfx3d: makeVfx3d({ presetId: 'basic_tieu_ripple', meshKind: 'shockwave_ring', textureSlot: 'tex_thuy_flute_ripple', elementPalette: 'water', lightColorHex: '#c8f0eb', hdrIntensity: 0.94, groundConform: true }),
      }),
    ],
    effects: {
      radialDistanceFalloff: { fullDamageRadiusRatio: 0.4, minDamageRatio: 0.45 },
      caoCap: { radiusPx: 215, onHitSlowFraction: 0.1, onHitSlowDurationSec: 1.5 },
    },
  },
  // --- Giang Ho 8 [Auto] Manuals ---
  {
    skillId: 'skill_gh_ngu_phong_kiem_quyet',
    audioId: 'sfx_sword_wind_cut',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 108, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'gh_npkq_1', animClipOverride: 'attack_vd_kiem_chi_3', targetingMode: 'melee_arc', stageCadenceSec: 0.78, defaultAoeRadiusPx: 92, arcAngleDeg: 130, armorPierceFraction: 0.08, worldScale: 0.90, vfx3d: makeVfx3d({ presetId: 'gh_ngu_phong_slash', meshKind: 'slash_arc_crescent', textureSlot: 'tex_trail_qi_ribbon', elementPalette: 'wood', lightColorHex: '#a8f0d8', hdrIntensity: 0.95 }) }),
    ],
    effects: { selfStackBuffOnHit: { buffKey: 'ngu_phong_tempo', durationSec: 3.0, maxStacks: 4, attackSpeedPerStack: 0.03, moveSpeedPerStack: 0.03 } },
  },
  {
    skillId: 'skill_gh_cuong_phong_dao_phap',
    audioId: 'sfx_saber_gale_flurry',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 110, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({ stageId: 'gh_cpdp_1', animClipOverride: 'attack_nm_phach_tuyet_2', targetingMode: 'melee_arc', stageCadenceSec: 0.86, defaultAoeRadiusPx: 94, arcAngleDeg: 145, armorPierceFraction: 0.09, worldScale: 0.90, vfx3d: makeVfx3d({ presetId: 'gh_cuong_phong_flurry', meshKind: 'slash_arc_wide', customMeshId: 'saber_flurry_arc', textureSlot: 'tex_slash_daoguang_ribbon', elementPalette: 'metal', lightColorHex: '#f5b858', hdrIntensity: 0.95 }) }),
    ],
    effects: {
      onHitDotSpec: { effectId: 'bleed_cuong_phong', dpsMightRatio: 0.1, durationSec: 3.0, maxStacks: 3 },
      selfStackBuffOnHit: { buffKey: 'cuong_phong_fury', durationSec: 3.5, maxStacks: 4, externalDamagePerStack: 0.04 },
    },
  },
  {
    skillId: 'skill_gh_huyen_am_tieu_phap',
    audioId: 'sfx_flute_homing_chord',
    elementOverride: 'water', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 260,
    stages: [
      makeStage({
        stageId: 'gh_hatp_1', animClipOverride: 'flute_play_stand_loop', preserveActiveAnimClip: true, continuousMobileLoop: FLUTE_MOBILE_LOOP, targetingMode: 'projectile',
        stageCadenceSec: 0.86, defaultAoeRadiusPx: 26, stagePowerRatio: 0.40, armorPierceFraction: 0.1, animFrames: 16, contactFrame: 5, worldScale: 0.85,
        projectileSpec: {
          speedPxPerSec: 480, radiusPx: 22, maxRangePx: 340, pierceCount: 0, spreadCount: 3, spreadAngleDeg: 84, stopsAtObstacle: false,
          initialFanAnglesDeg: [-42, 0, 42],
          homingSpec: {
            homingDelaySec: 0.04, turnRateRadPerSec: 6.5, turnAccelRadPerSec2: 18.0,
            maxSpeedMultiplier: 1.30, closeRangeTurnBoostPx: 100, fallbackForwardDistPx: 240,
          },
          sameTargetDamageMultipliers: [1.0, 0.85, 0.85],
        },
        onHitBurstKind: 'gh_huyen_am_wave_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_huyen_am_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_thuy_flute_ripple', elementPalette: 'water', lightColorHex: '#7ad7ff', hdrIntensity: 0.96, lightRadiusM: 3.2, hitstopMs: 14, cameraShakePx: 1.6 }),
        vfx3d: makeVfx3d({ presetId: 'gh_huyen_am_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_thuy_flute_ripple', elementPalette: 'water', lightColorHex: '#7ad7ff', hdrIntensity: 0.95 }),
      }),
    ],
    effects: { onHitSplash: { radiusPx: 54, powerRatio: 0.20 }, onHitSlow: { fraction: 0.18, durationSec: 2.5 } },
  },
  {
    skillId: 'skill_gh_truy_hon_doc_tieu',
    audioId: 'sfx_dart_venom_shot',
    elementOverride: 'wood', combatDamageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 0.6 }, { kind: 'element', element: 'wood', ratio: 0.4 }],
    engageRangePx: 245,
    stages: [
      makeStage({
        stageId: 'gh_thdt_1', animClipOverride: 'amkhi_throw_quick', targetingMode: 'projectile', stageCadenceSec: 0.8, defaultAoeRadiusPx: 20, armorPierceFraction: 0.08, animFrames: 14, contactFrame: 6, worldScale: 0.85,
        projectileSpec: { speedPxPerSec: 670, radiusPx: 18, maxRangePx: 245, pierceCount: 0, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: true },
        onHitBurstKind: 'gh_truy_hon_dart_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_truy_hon_dart_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_moc_poison_miasma', elementPalette: 'wood', lightColorHex: '#78e06c', hdrIntensity: 1.0, lightRadiusM: 3.0, hitstopMs: 12, cameraShakePx: 1.4 }),
        vfx3d: makeVfx3d({ presetId: 'gh_truy_hon_dart', meshKind: 'projectile_bolt', textureSlot: 'tex_moc_poison_miasma', elementPalette: 'wood', lightColorHex: '#78e06c', hdrIntensity: 1.0 }),
      }),
    ],
    effects: {
      onHitDotSpec: { effectId: 'poison_truy_hon', dpsMightRatio: 0.12, durationSec: 4.0, maxStacks: 4, healCutFraction: 0.15 },
      onHitHealCut: { fraction: 0.15, durationSec: 4.0 },
    },
  },
  {
    skillId: 'skill_gh_man_thien_hoa_vu',
    audioId: 'sfx_dart_fan_volley',
    elementOverride: 'wood', combatDamageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 0.6 }, { kind: 'element', element: 'wood', ratio: 0.4 }],
    engageRangePx: 250,
    stages: [
      makeStage({
        stageId: 'gh_mthv_fan', animClipOverride: 'amkhi_throw_fan', targetingMode: 'projectile', stageCadenceSec: 0.84, defaultAoeRadiusPx: 24, armorPierceFraction: 0.14, animFrames: 16, contactFrame: 6, worldScale: 0.85,
        projectileSpec: { speedPxPerSec: 690, radiusPx: 18, maxRangePx: 250, pierceCount: 0, spreadCount: 3, spreadAngleDeg: 35, stopsAtObstacle: true },
        onHitBurstKind: 'gh_man_thien_fan_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_man_thien_fan_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_moc_venom_splash', elementPalette: 'wood', lightColorHex: '#6ee67e', hdrIntensity: 1.0, lightRadiusM: 3.0, hitstopMs: 12, cameraShakePx: 1.5 }),
        vfx3d: makeVfx3d({ presetId: 'gh_man_thien_fan', meshKind: 'projectile_bolt', textureSlot: 'tex_moc_venom_splash', elementPalette: 'wood', lightColorHex: '#6ee67e', hdrIntensity: 1.0 }),
      }),
    ],
    effects: { onHitDotSpec: { effectId: 'poison_man_thien', dpsMightRatio: 0.14, durationSec: 4.0, maxStacks: 5 } },
  },
  {
    skillId: 'skill_gh_bao_vu_le_hoa_cham',
    audioId: 'sfx_baovu_mech_launch',
    elementOverride: 'wood', combatDamageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 0.55 }, { kind: 'element', element: 'wood', ratio: 0.45 }],
    engageRangePx: 260,
    stages: [
      makeStage({
        stageId: 'gh_bvlhc_5needle', animClipOverride: 'amkhi_throw_barrage', targetingMode: 'projectile',
        stageCadenceSec: 0.96, defaultAoeRadiusPx: 24, stagePowerRatio: 0.28, armorPierceFraction: 0.18, breakDamage: 1, animFrames: 18, contactFrame: 5, worldScale: 0.86,
        projectileSpec: {
          speedPxPerSec: 236, radiusPx: 22, maxRangePx: 280, pierceCount: 0, spreadCount: 1, spreadAngleDeg: 0,
          stopsAtObstacle: true, passThroughEnemies: true,
          sameTargetDamageMultipliers: [1.0, 0.70, 0.50, 0.35, 0.25, 0.16, 0.10, 0.06],
          radialEmitterSpec: {
            firstEmitDelaySec: 0.08, emitIntervalSec: 0.16, needlesPerRing: 6, ringAngularStepDeg: 27,
            finalNovaCount: 12, childSpawnRimOffsetPx: 18, childSpeedPxPerSec: 600, childRadiusPx: 16,
            childMaxRangePx: 185, childPierceCount: 0, childStopsAtObstacle: true,
            childPowerRatio: 0.28, childBreakDamage: 1, childBurstKind: 'gh_bao_vu_needle',
            childVfx3d: makeVfx3d({ presetId: 'gh_bao_vu_needle', meshKind: 'projectile_bolt', textureSlot: 'tex_hit_spark_cross', elementPalette: 'wood', lightColorHex: '#96f28a', accentColorHex: '#e2d4ff', hdrIntensity: 1.12 }),
            childOnHitBurstKind: 'gh_bao_vu_needle_hit',
            childOnHitVfx3d: makeVfx3d({ presetId: 'gh_bao_vu_needle_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', elementPalette: 'wood', lightColorHex: '#96f28a', accentColorHex: '#e2d4ff', hdrIntensity: 1.05, lightRadiusM: 2.8, hitstopMs: 8, cameraShakePx: 1.0 }),
            ringAudioId: 'sfx_baovu_needle_ring',
            finalNovaAudioId: 'sfx_dart_fan_volley',
          },
        },
        onHitBurstKind: 'gh_bao_vu_needle_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_bao_vu_needle_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', elementPalette: 'wood', lightColorHex: '#96f28a', accentColorHex: '#e2d4ff', hdrIntensity: 1.05, lightRadiusM: 2.8, hitstopMs: 8, cameraShakePx: 1.0 }),
        vfx3d: makeVfx3d({ presetId: 'gh_bao_vu_orb', meshKind: 'projectile_bolt', textureSlot: 'tex_hit_spark_cross', elementPalette: 'wood', lightColorHex: '#96f28a', accentColorHex: '#ffd886', hdrIntensity: 1.08 }),
      }),
    ],
    effects: {
      onHitDotSpec: { effectId: 'poison_bao_vu', dpsMightRatio: 0.12, durationSec: 3.5, maxStacks: 5 },
      castHitCompletion: {
        requiredHitsInCast: 5, bonusPowerRatio: 0.55, bonusBreakDamage: 24, aoeRadiusPx: 78, worldScale: 1.0, attackSlowFraction: 0.2, attackSlowDurationSec: 3.0, vfxBurstKind: 'gh_toai_mach_burst', audioId: 'sfx_climax_toai_mach',
        vfx3d: makeVfx3d({ presetId: 'gh_toai_mach_burst', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', secondaryTextureSlot: 'tex_moc_venom_splash', elementPalette: 'wood', lightColorHex: '#a4ff8a', accentColorHex: '#d8c4ff', hdrIntensity: 1.05, lightRadiusM: 4.0, hitstopMs: 28, cameraShakePx: 3.5, groundConform: true }),
      },
    },
  },
  {
    skillId: 'skill_gh_that_luat_doan_hon_tieu',
    audioId: 'sfx_flute_seven_note',
    elementOverride: 'water', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 275,
    stages: [
      makeStage({
        stageId: 'gh_tldht_wave', animClipOverride: 'flute_play_stand_loop', preserveActiveAnimClip: true, continuousMobileLoop: FLUTE_MOBILE_LOOP, targetingMode: 'projectile', stageCadenceSec: 0.9, defaultAoeRadiusPx: 30, armorPierceFraction: 0.14, animFrames: 16, contactFrame: 5, worldScale: 0.82,
        projectileSpec: {
          speedPxPerSec: 610, radiusPx: 22, maxRangePx: 275, pierceCount: 3, spreadCount: 7, spreadAngleDeg: 60, stopsAtObstacle: false,
          mpRatioSpreadSpec: { minCount: 1, maxCount: 7, angleStepDeg: 10 },
          sameTargetDamageMultipliers: [1.0, 0.65, 0.45, 0.35, 0.28, 0.22, 0.18],
        },
        onHitBurstKind: 'gh_that_luat_crescent_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_that_luat_crescent_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_thuy_flute_ripple', elementPalette: 'water', lightColorHex: '#6ae8d8', hdrIntensity: 1.0, lightRadiusM: 3.2, hitstopMs: 14, cameraShakePx: 1.6 }),
        vfx3d: makeVfx3d({ presetId: 'gh_that_luat_crescent', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_thuy_flute_ripple', elementPalette: 'water', lightColorHex: '#6ae8d8', hdrIntensity: 1.0 }),
      }),
    ],
    effects: { onHitOutgoingDamageCut: { fraction: 0.12, durationSec: 3.0 } },
  },
  {
    skillId: 'skill_gh_bich_hai_trieu_sinh_khuc',
    audioId: 'sfx_flute_tide_wave',
    elementOverride: 'water', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 235, finalRepeatPulseWorldScale: 1.04,
    stages: [
      makeStage({
        stageId: 'gh_bhtsk_tide', animClipOverride: 'flute_play_stand_loop', preserveActiveAnimClip: true, continuousMobileLoop: FLUTE_MOBILE_LOOP, targetingMode: 'projectile',
        stageCadenceSec: 1.02, defaultAoeRadiusPx: 76, forwardGroundOffsetPx: 120, stagePowerRatio: 1.0, armorPierceFraction: 0.2, breakDamage: 16, animFrames: 16, contactFrame: 5, worldScale: 1.0,
        projectileSpec: { speedPxPerSec: 420, radiusPx: 26, maxRangePx: 260, pierceCount: 0, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: true },
        onHitBurstKind: 'gh_bich_hai_wave_explode',
        onHitVfx3d: makeVfx3d({ presetId: 'gh_bich_hai_wave_explode', meshKind: 'shockwave_ring', customMeshId: 'fluid_shock_disc', textureSlot: 'tex_thuy_water_splash', elementPalette: 'water', lightColorHex: '#5ce0ff', accentColorHex: '#d4fbff', hdrIntensity: 1.0, lightRadiusM: 4.4, hitstopMs: 22, cameraShakePx: 3.0, groundConform: true }),
        vfx3d: makeVfx3d({ presetId: 'gh_bich_hai_wave_proj', meshKind: 'projectile_bolt', textureSlot: 'tex_thuy_water_splash', elementPalette: 'water', lightColorHex: '#58d8f5', accentColorHex: '#c6f6ff', hdrIntensity: 0.94, lightRadiusM: 4.0 }),
      }),
    ],
    everyNthCastClimax: {
      everyN: 3,
      aoeRadiusPx: 92,
      presetId: 'gh_bich_hai_3rd_wave_proj',
      worldScale: 1.08,
      audioId: 'sfx_climax_bich_hai',
      bonusBreakDamage: 24,
      vfx3d: makeVfx3d({
        presetId: 'gh_bich_hai_3rd_wave_proj',
        meshKind: 'projectile_bolt',
        textureSlot: 'tex_thuy_water_splash',
        secondaryTextureSlot: 'tex_thuy_peach_petal',
        elementPalette: 'water',
        lightColorHex: '#63d2d8',
        accentColorHex: '#ffb0c8',
        hdrIntensity: 1.02,
        lightRadiusM: 4.6,
      }),
      onHitPresetId: 'gh_bich_hai_3rd_blossom',
      onHitVfx3d: makeVfx3d({
        presetId: 'gh_bich_hai_3rd_blossom',
        meshKind: 'shockwave_ring',
        customMeshId: 'fluid_shock_disc',
        textureSlot: 'tex_thuy_water_splash',
        secondaryTextureSlot: 'tex_thuy_peach_petal',
        elementPalette: 'water',
        lightColorHex: '#63d2d8',
        accentColorHex: '#ffb0c8',
        hdrIntensity: 1.05,
        lightRadiusM: 4.8,
        hitstopMs: 26,
        cameraShakePx: 3.5,
        groundConform: true,
      }),
    },
    effects: {
      onHitSplash: { radiusPx: 76, powerRatio: 0.72 },
      onHitAttackSlow: { fraction: 0.2, durationSec: 3.0 },
      onHitSlow: { fraction: 0.2, durationSec: 3.0 },
    },
  },
  // --- Giang Ho 2 [Than Phap] Manuals ---
  {
    skillId: 'skill_gh_kim_nhan_cong',
    audioId: 'sfx_qinggong_feather_leap',
    elementOverride: 'earth', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 165, cooldownSecOverride: 4.5, maxCharges: 1,
    stages: [
      makeStage({
        stageId: 'gh_knc_glide', animClipOverride: 'skill_vd_dap_hac_backleap', animTimeScaleOverride: 2.574, targetingMode: 'dash_strike',
        defaultAoeRadiusPx: 0, forwardGroundOffsetPx: 0, dashDistancePx: 165, freeDirectionalDash: true, dashBackward: true,
        iFrameDurationSec: 0.28, animFrames: 10, animFps: 24, contactFrame: 4, worldScale: 0.85,
        selfBuffSpec: { moveSpeedBoostFraction: 0.2, durationSec: 2.0 },
        vfx3d: makeVfx3d({ presetId: 'tp_kim_nhan_feather_burst', meshKind: 'slash_arc_crescent', textureSlot: 'tex_util_qinggong_streak', elementPalette: 'wood', lightColorHex: '#e4f0e4', hdrIntensity: 0.90, lightRadiusM: 3.0 }),
      }),
    ],
  },
  {
    skillId: 'skill_gh_lang_ba_vi_bo',
    audioId: 'sfx_qinggong_lang_ba',
    elementOverride: 'water', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
    engageRangePx: 110, cooldownSecOverride: 0.25, maxCharges: 1,
    toggleStanceSpec: {
      activationMaxMpFraction: 0.03,
      drainMaxMpFractionPerSec: 0.06,
      dodgeRefundMaxMpFraction: 0.04,
      dodgeRefundIcdSec: 0.35,
      palaceRadiusM: 0.85,
      microSidestepDurationSec: 0.28,
      fusionMainHeartScrollId: 'giang_ho_bac_minh_than_cong',
      fusionPalaceRadiusMultiplier: 2.0,
    },
    stages: [
      makeStage({
        stageId: 'gh_lbvb_stance', animClipOverride: 'skill_vd_luu_van_dash', targetingMode: 'self_aoe',
        defaultAoeRadiusPx: 0, forwardGroundOffsetPx: 0,
        animFrames: 10, animFps: 24, contactFrame: 2, worldScale: 0.9,
        vfx3d: makeVfx3d({ presetId: 'lang_ba_cuu_cung_stance', meshKind: 'shockwave_ring', textureSlot: 'tex_vd_bagua_8trigram', secondaryTextureSlot: 'tex_util_ink_splash', elementPalette: 'water', lightColorHex: '#eef4f8', accentColorHex: '#0c0f14', hdrIntensity: 0.90, lightRadiusM: 2.4, groundConform: true }),
      }),
    ],
  },
]

const ALL_V34_MARTIAL_SKILL_SPECS: readonly V34MartialSkillSpec[] = [
  ...V34_BASIC_AND_JIANGHU_SPECS,
  ...V34_THIEU_LAM_SKILL_SPECS,
  ...V34_VO_DANG_SKILL_SPECS,
]

export const V34_MARTIAL_SKILL_SPECS_BY_ID: ReadonlyMap<string, V34MartialSkillSpec> = new Map(
  ALL_V34_MARTIAL_SKILL_SPECS.map((s) => [s.skillId, s]),
)
