// Declarative v3.4 combat specs for all 10 Thieu Lam manual skills (9 Auto + 1 Than Phap),
// grounded strictly in verified packed hero_anim_*.glb clips and HD-2D Wave 3 pixel flipbooks.

import { makeStage, makeVfx3d, type V34MartialSkillSpec } from './v34SkillSpecTypes'

const GOLD_FIST_VFX = (presetId: string, hex = '#f7c954') =>
  makeVfx3d({ presetId, meshKind: 'thrust_cone', textureSlot: 'tex_hit_flashes_7x4', elementPalette: 'metal', lightColorHex: hex, subUvRows: 4, subUvCols: 7 })

const GOLD_STAFF_VFX = (presetId: string, hex = '#e2a84b') =>
  makeVfx3d({ presetId, meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold', elementPalette: 'metal', lightColorHex: hex })

export const V34_THIEU_LAM_SKILL_SPECS: readonly V34MartialSkillSpec[] = [
  {
    skillId: 'tl_phuc_ma_dao',
    audioId: 'sfx_saber_qi_wave',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 210,
    stages: [
      makeStage({
        stageId: 'tl_pmd_1', animClipOverride: 'attack_nm_tu_bi_1', targetingMode: 'projectile', stageCadenceSec: 0.86,
        defaultAoeRadiusPx: 72, armorPierceFraction: 0.1, worldScale: 0.96, audioPitch: 0.96,
        projectileSpec: { speedPxPerSec: 540, radiusPx: 20, maxRangePx: 240, pierceCount: 1, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false },
        onHitBurstKind: 'nm_bat_phuong_wave_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', elementPalette: 'metal', lightColorHex: '#f6c34d', hdrIntensity: 1.02, lightRadiusM: 3.2, hitstopMs: 14, cameraShakePx: 1.8 }),
        vfx3d: makeVfx3d({ presetId: 'tl_phuc_ma_wave_proj', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_nm_slash_trail_gold', elementPalette: 'metal', lightColorHex: '#f6c34d', hdrIntensity: 1.0 }),
      }),
      makeStage({
        stageId: 'tl_pmd_2', animClipOverride: 'attack_nm_tu_bi_2', targetingMode: 'projectile', stageCadenceSec: 0.86,
        defaultAoeRadiusPx: 72, armorPierceFraction: 0.1, worldScale: 0.96, audioPitch: 1.01,
        projectileSpec: { speedPxPerSec: 540, radiusPx: 20, maxRangePx: 240, pierceCount: 1, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false },
        onHitBurstKind: 'nm_bat_phuong_wave_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', elementPalette: 'metal', lightColorHex: '#f6c34d', hdrIntensity: 1.02, lightRadiusM: 3.2, hitstopMs: 14, cameraShakePx: 1.8 }),
        vfx3d: makeVfx3d({ presetId: 'tl_phuc_ma_wave_proj', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_nm_slash_trail_gold', elementPalette: 'metal', lightColorHex: '#f6c34d', hdrIntensity: 1.0 }),
      }),
      makeStage({
        stageId: 'tl_pmd_3', animClipOverride: 'attack_nm_tu_bi_3', targetingMode: 'projectile', stageCadenceSec: 0.86,
        defaultAoeRadiusPx: 72, armorPierceFraction: 0.1, worldScale: 1.0, audioPitch: 1.07,
        projectileSpec: { speedPxPerSec: 560, radiusPx: 22, maxRangePx: 250, pierceCount: 1, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false },
        onHitBurstKind: 'nm_bat_phuong_wave_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', elementPalette: 'metal', lightColorHex: '#ffcf5c', hdrIntensity: 1.05, lightRadiusM: 3.4, hitstopMs: 16, cameraShakePx: 2.0 }),
        vfx3d: makeVfx3d({ presetId: 'tl_phuc_ma_wave_proj', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_nm_slash_trail_gold', elementPalette: 'metal', lightColorHex: '#ffcf5c', hdrIntensity: 1.05 }),
      }),
    ],
    effects: { onHitHealCut: { fraction: 0.25, durationSec: 4.0 } },
  },
  {
    skillId: 'tl_thien_truc_tuyet_dao',
    audioId: 'sfx_saber_fire_wave',
    elementOverride: 'fire', combatDamageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 0.65 }, { kind: 'element', element: 'fire', ratio: 0.35 }],
    engageRangePx: 230,
    stages: [
      makeStage({
        stageId: 'tl_tttd_1', animClipOverride: 'attack_nm_phach_tuyet_1', targetingMode: 'projectile',
        stageCadenceSec: 0.94, defaultAoeRadiusPx: 72, stagePowerRatio: 0.34, armorPierceFraction: 0.14,
        contactFrame: 4, worldScale: 0.98,
        projectileSpec: { speedPxPerSec: 580, radiusPx: 22, maxRangePx: 270, pierceCount: 2, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false },
        onHitBurstKind: 'nm_bat_phuong_wave_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', elementPalette: 'fire', lightColorHex: '#ffba42', hdrIntensity: 1.05, lightRadiusM: 3.4, hitstopMs: 14, cameraShakePx: 1.8 }),
        repeatHitSpec: {
          hitCount: 3, suppressInitialStageHit: false, firstPulseDelaySec: 0.16, intervalSec: 0.16, initialHitUseStageSpec: true,
          perHitPowerRatio: 0.33, perHitPowerRatios: [0.34, 0.33, 0.33], perHitBreakDamage: 6, applySealOnExtraHits: false,
          perHitAudioId: 'sfx_saber_fire_wave', perHitAudioPitches: [0.95, 1.02, 1.09],
          perHitBurstKind: 'nm_bat_phuong_wave',
          perHitVfx3d: makeVfx3d({ presetId: 'nm_bat_phuong_wave', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_nm_fire_blade_aura', elementPalette: 'fire', lightColorHex: '#ffba42', hdrIntensity: 1.05 }),
        },
        vfx3d: makeVfx3d({ presetId: 'tl_thien_truc_wave_proj', meshKind: 'projectile_bolt', customMeshId: 'saber_wave_crescent', textureSlot: 'tex_nm_slash_trail_gold', elementPalette: 'fire', lightColorHex: '#ffba42', hdrIntensity: 1.05 }),
      }),
    ],
  },
  {
    skillId: 'tl_tam_gioi_quy_thien',
    audioId: 'sfx_saber_fire_slam',
    elementOverride: 'fire', combatDamageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 0.55 }, { kind: 'element', element: 'fire', ratio: 0.45 }],
    engageRangePx: 230,
    stages: [
      makeStage({
        stageId: 'tl_tgqt_1', animClipOverride: 'skill_nm_khai_thien', targetingMode: 'ground_target',
        stageCadenceSec: 1.04, defaultAoeRadiusPx: 108, forwardGroundOffsetPx: 112, stagePowerRatio: 1.0, armorPierceFraction: 0.18, breakDamage: 24, worldScale: 1.0,
        windupAudioId: 'sfx_windup_fire_blade',
        repeatHitSpec: {
          hitCount: 1, suppressInitialStageHit: true, firstPulseDelaySec: 0.32, intervalSec: 0.1,
          perHitPowerRatio: 1.0, perHitBreakDamage: 24, applySealOnExtraHits: true, lockImpactPoint: true,
          perHitAudioId: 'sfx_saber_fire_slam',
          perHitBurstKind: 'tl_tam_gioi_luc_dao_burst',
          perHitVfx3d: makeVfx3d({ presetId: 'tl_tam_gioi_luc_dao_burst', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', secondaryTextureSlot: 'tex_nm_buddha_script_ring', elementPalette: 'fire', lightColorHex: '#ff7d24', accentColorHex: '#ffd15c', hdrIntensity: 1.12, lightRadiusM: 4.4, hitstopMs: 24, cameraShakePx: 3.5, groundConform: true }),
        },
        vfx3d: makeVfx3d({ presetId: 'tl_tam_gioi_cleave', meshKind: 'shockwave_ring', textureSlot: 'tex_nm_fire_blade_aura', elementPalette: 'fire', lightColorHex: '#ff7d24', accentColorHex: '#ffd15c', hdrIntensity: 1.05, lightRadiusM: 4.2, groundConform: true }),
      }),
    ],
    effects: {
      targetStackDetonation: {
        stackKey: 'tam_gioi_tinh_viem', triggerEvery: 3, maxStacksPerCast: 1, stackDecaySec: 8.0, aoeRadiusPx: 92, bonusPowerRatio: 0.65, bonusBreakDamage: 28, dispelEnemyBuffCount: 1, vfxBurstKind: 'tl_tam_gioi_detonate', worldScale: 1.05, audioId: 'sfx_climax_tinh_viem',
        vfx3d: makeVfx3d({ presetId: 'tl_tam_gioi_detonate', meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', secondaryTextureSlot: 'tex_nm_buddha_script_ring', elementPalette: 'fire', lightColorHex: '#ff6e20', hdrIntensity: 1.15, lightRadiusM: 4.6, groundConform: true }),
      },
    },
  },
  {
    skillId: 'la_han_phuc_ho_quyen',
    audioId: 'sfx_fist_arhat_punch',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 108, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({
        stageId: 'tl_lh_1', animClipOverride: 'attack_dc_chinh_kich_l', targetingMode: 'melee_arc',
        stageCadenceSec: 0.76, defaultAoeRadiusPx: 108, arcAngleDeg: 135, forwardGroundOffsetPx: 26,
        armorPierceFraction: 0.06, breakDamage: 24, worldScale: 0.96,
        onHitBurstKind: 'tl_phuc_ho_van_tu_hit',
        onHitVfx3d: makeVfx3d({ presetId: 'tl_phuc_ho_van_tu_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flashes_7x4', elementPalette: 'metal', lightColorHex: '#ffd76a', hdrIntensity: 1.02, lightRadiusM: 3.4 }),
        vfx3d: GOLD_FIST_VFX('tl_auto_gold_jab'),
      }),
    ],
    effects: {
      selfStackBuffOnHit: { buffKey: 'phuc_ho', durationSec: 3.0, maxStacks: 3, multiHitRatePerStack: 0.03 },
    },
  },
  {
    skillId: 'dai_luc_kim_cang_chuong',
    audioId: 'sfx_palm_vajra_blast',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 145, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({
        stageId: 'tl_dlkcc_1', animClipOverride: 'attack_dc_tan_phach_3', targetingMode: 'ground_target',
        stageCadenceSec: 0.92, defaultAoeRadiusPx: 92, forwardGroundOffsetPx: 92, armorPierceFraction: 0.14,
        breakDamage: 18, contactFrame: 7, worldScale: 0.96,
        vfx3d: makeVfx3d({ presetId: 'tl_dai_luc_palm_cone', meshKind: 'thrust_cone', customMeshId: 'palm_shock_cone', textureSlot: 'tex_kim_vajra_ring', elementPalette: 'metal', lightColorHex: '#ffcf54', hdrIntensity: 1.0, lightRadiusM: 3.8, groundConform: true }),
      }),
    ],
    effects: {
      onHitAttackSlow: { fraction: 0.15, durationSec: 2.5 },
      wardPerLandedCast: { maxHpFraction: 0.025, maxCapFraction: 0.12, durationSec: 4.0 },
    },
  },
  {
    skillId: 'thieu_lam_ban_nhuoc_chuong',
    audioId: 'sfx_palm_sky_drop',
    elementOverride: 'fire', combatDamageType: 'elemental', damageComponents: [{ kind: 'element', element: 'fire', ratio: 1 }],
    engageRangePx: 184,
    stages: [
      makeStage({
        stageId: 'tl_bnc_sky_palm', animClipOverride: 'skill_tl_nhu_lai_palm_1to1', targetingMode: 'ground_target',
        stageCadenceSec: 1.08, defaultAoeRadiusPx: 76, forwardGroundOffsetPx: 112, armorPierceFraction: 0.2, breakDamage: 24,
        singleTargetBonusDamageFraction: 0.2, animFrames: 24, contactFrame: 8, worldScale: 0.98,
        windupAudioId: 'sfx_windup_buddha_seal',
        sectGaugeBarrageSpec: {
          requiredGaugeNameKey: 'sects.thieu_lam.gauge_phat_phap',
          baseCount: 2, pointsPerExtra: 18, maxCount: 7, totalDurationSec: 0.9, firstDropDelaySec: 0.14,
          scatterRadiusPx: 64, nearbyTargetSearchRadiusPx: 160,
          sizeTiers: [
            { id: 'small', aoeRadiusPx: 60, vfxScale: 0.78, powerRatio: 0.42, breakDamage: 6 },
            { id: 'medium', aoeRadiusPx: 76, vfxScale: 0.98, powerRatio: 0.5, breakDamage: 8 },
            { id: 'large', aoeRadiusPx: 96, vfxScale: 1.26, powerRatio: 0.68, breakDamage: 14 },
          ],
          overlapDamageCurve: [1.0, 0.65, 0.45, 0.35, 0.28, 0.22, 0.18],
          palmBurstKind: 'tl_ban_nhuoc_sky_palm_drop',
          palmVfx3d: makeVfx3d({ presetId: 'tl_ban_nhuoc_sky_palm_drop', meshKind: 'shockwave_ring', customMeshId: 'buddha_palm_sky', textureSlot: 'tex_kim_decal_seal', elementPalette: 'fire', lightColorHex: '#ffd76a', hdrIntensity: 1.08, lightRadiusM: 4.2, groundConform: true }),
          palmAudioId: 'sfx_palm_sky_drop',
          finalPalmBurstKind: 'tl_ban_nhuoc_3rd_sky_palm',
          finalPalmVfx3d: makeVfx3d({ presetId: 'tl_ban_nhuoc_3rd_sky_palm', meshKind: 'shockwave_ring', customMeshId: 'buddha_palm_sky', textureSlot: 'tex_kim_decal_seal', secondaryTextureSlot: 'tex_tho_ground_crater', elementPalette: 'fire', lightColorHex: '#ffd76a', accentColorHex: '#f5b041', hdrIntensity: 1.15, lightRadiusM: 4.8, hitstopMs: 36, cameraShakePx: 5.0, groundConform: true }),
          finalPalmAudioId: 'sfx_climax_buddha_palm',
        },
        vfx3d: makeVfx3d({ presetId: 'tl_ban_nhuoc_palm_wave', meshKind: 'thrust_cone', customMeshId: 'palm_shock_cone', textureSlot: 'tex_kim_vajra_ring', elementPalette: 'fire', lightColorHex: '#ffcf48', hdrIntensity: 1.05, lightRadiusM: 4.0, hitstopMs: 24, cameraShakePx: 3.2, groundConform: false }),
      }),
    ],
  },
  {
    skillId: 'vi_da_tao_duong',
    audioId: 'sfx_staff_ground_smash',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 145, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({
        stageId: 'tl_vd_1', animClipOverride: 'attack_vd_dinh_giang_1', targetingMode: 'ground_target',
        stageCadenceSec: 0.86, defaultAoeRadiusPx: 92, forwardGroundOffsetPx: 92, contactFrame: 5,
        armorPierceFraction: 0.12, worldScale: 0.98, vfx3d: GOLD_STAFF_VFX('vd_auto_dinh_giang_1'),
      }),
    ],
    effects: { onHitArmorShredStack: { fractionPerStack: 0.04, maxStacks: 4, durationSec: 4.0 } },
  },
  {
    skillId: 'phong_ma_toan_truong',
    audioId: 'sfx_staff_rapid_slam',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 145, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({
        stageId: 'tl_pmtt_1', animClipOverride: 'skill_vd_hoanh_tao', targetingMode: 'ground_target',
        stageCadenceSec: 0.96, defaultAoeRadiusPx: 94, forwardGroundOffsetPx: 92, armorPierceFraction: 0.14, breakDamage: 18, worldScale: 0.96,
        windupAudioId: 'sfx_staff_spin_tick',
        repeatHitSpec: {
          hitCount: 3, suppressInitialStageHit: true, firstPulseDelaySec: 0.28, intervalSec: 0.1,
          perHitPowerRatio: 0.34, perHitBreakDamage: 8, applySealOnExtraHits: false, lockImpactPoint: true,
          perHitAudioIds: ['sfx_staff_rapid_slam', 'sfx_staff_rapid_slam', 'sfx_staff_ground_smash'],
          perHitAudioPitches: [0.98, 1.04, 0.94],
          perHitBurstKind: 'tl_phong_ma_staff_slam_hit',
          perHitVfx3d: makeVfx3d({ presetId: 'tl_phong_ma_staff_slam_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_vd_cyclone_flow', elementPalette: 'metal', lightColorHex: '#f0bd5e', hdrIntensity: 1.0, lightRadiusM: 3.6, groundConform: true }),
        },
        vfx3d: makeVfx3d({ presetId: 'vd_hoanh_tao_cyclone', meshKind: 'shockwave_ring', customMeshId: 'cyclone_ribbon_sweep', textureSlot: 'tex_vd_cyclone_flow', elementPalette: 'metal', lightColorHex: '#f0bd5e', hdrIntensity: 0.95, lightRadiusM: 3.8, groundConform: true }),
      }),
    ],
    effects: { onHitNormalMobKnockbackPx: 20, onHitOutgoingDamageCut: { fraction: 0.15, durationSec: 2.5 } },
  },
  {
    skillId: 'thieu_lam_phuc_ma_thap_bat_con',
    audioId: 'sfx_climax_phuc_ma_con',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 108, meleeContactStandoffM: 2.08,
    stages: [
      makeStage({
        stageId: 'tl_pm18_vortex', animClipOverride: 'skill_vd_lac_tinh', targetingMode: 'self_aoe',
        stageCadenceSec: 1.04, defaultAoeRadiusPx: 88, forwardGroundOffsetPx: 0, stagePowerRatio: 0.36, armorPierceFraction: 0.2,
        breakDamage: 24, worldScale: 0.98,
        channelSpec: {
          durationSec: 2.0, tickIntervalSec: 0.24, tickPowerRatio: 0.36, tickBreakDamage: 10,
          aoeRadiusPx: 88, moveSpeedMultiplier: 0.8, reflectProjectiles: false, reflectDamageMultiplier: 1.0,
          standAnimClip: 'skill_tl_phuc_ma_18_spin_stand', moveAnimClip: 'skill_tl_phuc_ma_18_spin_move',
          spinVfxPresetId: 'tl_phuc_ma_18_spin',
          continuousUntilStopped: true, mpDrainMaxMpFractionPerSec: 0.04, stopWhenOutOfCombat: true,
          minChannelSec: 0.5, deflectProjectiles: true, deflectRadiusPx: 112, scaleTickRateByAttackSpeed: true,
          tickAudioId: 'sfx_staff_spin_tick',
        },
        vfx3d: makeVfx3d({ presetId: 'tl_phuc_ma_18_spin', meshKind: 'shockwave_ring', customMeshId: 'staff_spin_twist', textureSlot: 'tex_nm_buddha_script_ring', secondaryTextureSlot: 'tex_vd_spin_ribbon', elementPalette: 'metal', lightColorHex: '#ffcf5a', accentColorHex: '#f59e0b', hdrIntensity: 0.96, lightRadiusM: 4.0, hitstopMs: 20, cameraShakePx: 2.4, groundConform: false }),
      }),
    ],
  },
  {
    skillId: 'tl_nhat_vi_do_giang',
    audioId: 'sfx_qinggong_water_step',
    elementOverride: 'physical', combatDamageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
    engageRangePx: 168, cooldownSecOverride: 6.0, maxCharges: 1,
    stages: [
      makeStage({
        stageId: 'tl_nvdg_skim', animClipOverride: 'skill_vd_luu_van_dash', animTimeScaleOverride: 2.5, targetingMode: 'dash_strike',
        defaultAoeRadiusPx: 53, forwardGroundOffsetPx: 0, dashDistancePx: 168, freeDirectionalDash: true, dashLandingAoe: true,
        iFrameDurationSec: 0.28, staggerSec: 0.25, breakDamage: 16, animFrames: 10, animFps: 24, contactFrame: 6, worldScale: 0.95,
        vfx3d: makeVfx3d({ presetId: 'tp_nhat_vi_water_step', meshKind: 'shockwave_ring', textureSlot: 'tex_thuy_water_splash', elementPalette: 'water', lightColorHex: '#7ce4e4', hdrIntensity: 0.92, lightRadiusM: 3.6, groundConform: true }),
      }),
    ],
    effects: { externalWardOnCast: { maxHpFraction: 0.08, durationSec: 3.0 } },
  },
]
