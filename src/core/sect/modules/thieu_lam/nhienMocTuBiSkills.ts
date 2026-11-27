// Handcrafted 3D Action-RPG skill kit for Thieu Lam #3: Nhien Moc Tu Bi Dao (shaolin_nhien_moc_tu_bi).
// Saber (saber) Metal + Fire 4-slot kit + Empowered skills unlocked during [4] Tu Bi Phap Tuong:
//   Normal [1] Auto: Tu Bi Dao Phap (3-hit tight 1B cadence, attack_nm_tu_bi_1/2/3)
//   Normal [2] Special: Nhien Moc Dao Khi (Tu Khi gather -> 2 consecutive slashes each launching a piercing crescent wave)
//   [3] Agile: Tu Bi Nhat Thiem (stationary vanish 0.50s I-frame + 2x X-slash -> reappear at origin + 3rd wave detonating X)
//   [4] Ultimate: Tu Bi Phap Tuong (12.0s transform buff: 1.85x dmg, non-lethal >= 1 HP floor, golden_flame_blade aura)
//   Empowered [1]: Phach Tuyet Kim Dao (3-stage x 2-hit = 6-hit blazing rapid flurry)
//   Empowered [2]: Khai Thien Xich Viem Hoang Kim (overhead sky-cleave + blazing ground_zone fissure DoT + 5-wave cone)

import { combatSkillDefSchema, type CombatSkillDef, type CombatSkillDefInput } from '../../../contracts/combat'

const METAL_SPLIT: CombatSkillDefInput['damageComponents'] = [{ kind: 'physical', ratio: 0.5 }, { kind: 'element', element: 'metal', ratio: 0.5 }]
const FIRE_SPLIT: CombatSkillDefInput['damageComponents'] = [{ kind: 'physical', ratio: 0.5 }, { kind: 'element', element: 'fire', ratio: 0.5 }]
const METAL_FIRE_DUAL: CombatSkillDefInput['damageComponents'] = [{ kind: 'element', element: 'metal', ratio: 0.5 }, { kind: 'element', element: 'fire', ratio: 0.5 }]
const KHAI_THIEN_BURN = { effectId: 'nm_khai_thien_burn', dpsMightRatio: 0.18, durationSec: 3.0, maxStacks: 3 } as const

const RAW_NHIEN_MOC_BASE_SKILLS: readonly CombatSkillDefInput[] = [
  {
    skillId: 'tu_bi_dao_phap', slotId: 'auto', nameKey: 'skills.tu_bi_dao_phap.name', descriptionKey: 'skills.tu_bi_dao_phap.desc',
    weaponQualification: 'saber', element: 'metal', damageType: 'elemental', damageComponents: METAL_SPLIT,
    powerMultiplier: 1.02, fixedCadenceSec: 0.46, comboCycleCooldownSec: 0.55, comboResetTimeoutSec: 2.5,
    mpCost: 0, cooldownSec: 0, engageRangePx: 108, sealElement: 'metal', sealStacksToAdd: 1,
    canTriggerReactions: true, comboExecutionMode: 'per_cast_cycle', audioId: 'q_blade_voice',
    stages: [
      {
        stageId: 'nm_tu_bi_stage_1', animKey: 'attack', animClipOverride: 'attack_nm_tu_bi_1',
        animFrames: 24, animFps: 24, contactFrame: 7, chainStartFrame: 0, chainFollowThroughFrame: 11,
        stagePowerRatio: 0.9, stageCadenceSec: 0.46, breakDamage: 12,
        targetingMode: 'melee_arc', arcAngleDeg: 135, forwardGroundOffsetPx: 34, defaultAoeRadiusPx: 108,
        vfx: {
          burstKind: 'nm_tu_bi_slash_1', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 7, vfxEndFrame: 24,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.25, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_tu_bi_slash_1', meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'metal', hdrIntensity: 1.45, lightRadiusM: 3.2, lightColorHex: '#ffba42', hitstopMs: 0, cameraShakePx: 0, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_tu_bi_stage_2', animKey: 'attack', animClipOverride: 'attack_nm_tu_bi_2',
        animFrames: 24, animFps: 24, contactFrame: 7, chainStartFrame: 3, chainFollowThroughFrame: 11,
        stagePowerRatio: 1.05, stageCadenceSec: 0.36, breakDamage: 14,
        targetingMode: 'melee_arc', arcAngleDeg: 125, forwardGroundOffsetPx: 38, defaultAoeRadiusPx: 112,
        vfx: {
          burstKind: 'nm_tu_bi_slash_2', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 7, vfxEndFrame: 24,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.32, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_tu_bi_slash_2', meshKind: 'slash_arc_crescent', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'metal', hdrIntensity: 1.5, lightRadiusM: 3.4, lightColorHex: '#ff9a3b', hitstopMs: 12, cameraShakePx: 1.5, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_tu_bi_stage_3', animKey: 'attack', animClipOverride: 'attack_nm_tu_bi_3',
        animFrames: 28, animFps: 24, contactFrame: 8, chainStartFrame: 2, chainFollowThroughFrame: 22,
        stagePowerRatio: 1.32, stageCadenceSec: 0.85, breakDamage: 22, armorPierceFraction: 0.12, knockbackPx: 22, staggerSec: 0.16,
        targetingMode: 'melee_arc', arcAngleDeg: 155, forwardGroundOffsetPx: 42, defaultAoeRadiusPx: 118,
        vfx: {
          burstKind: 'nm_tu_bi_slash_3', vfxPackId: 'vfx_wuxing_burst', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 8, vfxEndFrame: 28,
          anchorPlane: 'body_25d', verticalOffsetPx: -16, worldScale: 1.48, audioId: 'q_hit',
          vfx3d: {
            presetId: 'nm_tu_bi_slash_3', meshKind: 'slash_arc_wide', textureSlot: 'tex_hit_flashes_7x4',
            elementPalette: 'metal', hdrIntensity: 1.65, lightRadiusM: 4.2, lightColorHex: '#ffd568',
            hitstopMs: 24, cameraShakePx: 2.8, groundConform: false, subUvRows: 4, subUvCols: 7,
          },
        },
      },
    ],
  },
  {
    skillId: 'phuc_ma_lien_hoan_tram', slotId: 'special', nameKey: 'skills.phuc_ma_lien_hoan_tram.name', descriptionKey: 'skills.phuc_ma_lien_hoan_tram.desc',
    weaponQualification: 'saber', element: 'fire', damageType: 'elemental', damageComponents: FIRE_SPLIT,
    powerMultiplier: 1.55, mpCost: 16, cooldownSec: 5.0, engageRangePx: 280, sealElement: 'fire', sealStacksToAdd: 2,
    canTriggerReactions: true, comboExecutionMode: 'multi_hit_sequence', audioId: 'q_blade_voice',
    stages: [
      {
        stageId: 'nm_bat_phuong_charge_slash_1', animKey: 'attack', animClipOverride: 'skill_nm_bat_phuong',
        animFrames: 19, animFps: 24, contactFrame: 16, stagePowerRatio: 0.35, breakDamage: 12,
        targetingMode: 'melee_arc', arcAngleDeg: 160, forwardGroundOffsetPx: 38, defaultAoeRadiusPx: 118,
        secondaryProjectileSpec: {
          projectileSpec: {
            speedPxPerSec: 380, radiusPx: 24, maxRangePx: 350, pierceCount: 4, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false,
          },
          powerRatio: 0.18, breakDamage: 6, delaySec: 0.65, burstKind: 'nm_bat_phuong_wave',
          vfx3d: {
            presetId: 'nm_bat_phuong_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 5.5, lightColorHex: '#ff8b25', hitstopMs: 12, cameraShakePx: 1.8, groundConform: false,
          },
          onHitBurstKind: 'nm_bat_phuong_wave_hit',
          onHitVfx3d: {
            presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flashes_7x4',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 4.5, lightColorHex: '#ffad24', hitstopMs: 14, cameraShakePx: 2.0, groundConform: false,
          },
        },
        vfx: {
          burstKind: 'nm_bat_phuong_charge_slash_1', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 16, vfxEndFrame: 19,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.65, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_bat_phuong_charge_slash_1', meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 1.95, lightRadiusM: 4.8, lightColorHex: '#ffad24', hitstopMs: 18, cameraShakePx: 2.2, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_bat_phuong_melee', animKey: 'attack', animClipOverride: 'attack_nm_tu_bi_3',
        animFrames: 26, animFps: 24, chainStartFrame: 2, contactFrame: 7, stagePowerRatio: 0.35, breakDamage: 14,
        targetingMode: 'melee_arc', arcAngleDeg: 165, forwardGroundOffsetPx: 40, defaultAoeRadiusPx: 122,
        secondaryProjectileSpec: {
          projectileSpec: {
            speedPxPerSec: 380, radiusPx: 24, maxRangePx: 350, pierceCount: 4, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false,
          },
          powerRatio: 0.18, breakDamage: 6, delaySec: 0.2, burstKind: 'nm_bat_phuong_wave',
          vfx3d: {
            presetId: 'nm_bat_phuong_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 5.5, lightColorHex: '#ff8b25', hitstopMs: 12, cameraShakePx: 1.8, groundConform: false,
          },
          onHitBurstKind: 'nm_bat_phuong_wave_hit',
          onHitVfx3d: {
            presetId: 'nm_bat_phuong_wave_hit', meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flashes_7x4',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 4.5, lightColorHex: '#ffad24', hitstopMs: 14, cameraShakePx: 2.0, groundConform: false,
          },
        },
        vfx: {
          burstKind: 'nm_bat_phuong_melee_cleave', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 7, vfxEndFrame: 26,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.7, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_bat_phuong_melee_cleave', meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 5.0, lightColorHex: '#ffad24', hitstopMs: 24, cameraShakePx: 3.0, groundConform: false,
          },
        },
      },
    ],
  },
  {
    skillId: 'bat_dao_tram_anh', slotId: 'agile', nameKey: 'skills.bat_dao_tram_anh.name', descriptionKey: 'skills.bat_dao_tram_anh.desc',
    weaponQualification: 'saber', element: 'metal', damageType: 'elemental', damageComponents: METAL_SPLIT,
    powerMultiplier: 1.45, mpCost: 14, cooldownSec: 5.8, engageRangePx: 220, sealElement: 'metal', sealStacksToAdd: 1,
    canTriggerReactions: true, comboExecutionMode: 'multi_hit_sequence', audioId: 'q_blade_voice',
    stages: [
      {
        stageId: 'nm_nhat_thiem_x_slash', animKey: 'attack', animClipOverride: 'skill_nm_nhat_thiem_dash',
        animFrames: 21, animFps: 24, contactFrame: 6, stagePowerRatio: 0.24, breakDamage: 9, windupBreakDamage: 18,
        iFrameDurationSec: 0.5, targetingMode: 'ground_target', forwardGroundOffsetPx: 140, defaultAoeRadiusPx: 96,
        repeatHitSpec: {
          hitCount: 2, firstPulseDelaySec: 0.38, intervalSec: 0.32, suppressInitialStageHit: true,
          perHitPowerRatio: 0.24, perHitBreakDamage: 9, applySealOnExtraHits: false,
        },
        vfx: {
          burstKind: 'nm_nhat_thiem_x_cross', vfxPackId: 'vfx_qinggong_dash', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 6, vfxEndFrame: 21,
          anchorPlane: 'body_25d', verticalOffsetPx: -20, worldScale: 1.55, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_nhat_thiem_x_cross', meshKind: 'slash_arc_crescent', textureSlot: 'tex_nm_x_flash_beam',
            elementPalette: 'metal', hdrIntensity: 2.15, lightRadiusM: 5.5, lightColorHex: '#ffd568', hitstopMs: 18, cameraShakePx: 2.5, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_nhat_thiem_wave_slash', animKey: 'attack', animClipOverride: 'skill_nm_nhat_thiem_reappear',
        animFrames: 22, animFps: 24, contactFrame: 6, stagePowerRatio: 0.52, breakDamage: 0,
        targetingMode: 'self_aoe', forwardGroundOffsetPx: 0, defaultAoeRadiusPx: 0,
        secondaryProjectileSpec: {
          projectileSpec: {
            speedPxPerSec: 420, radiusPx: 24, maxRangePx: 380, pierceCount: 4, spreadCount: 1, spreadAngleDeg: 0, stopsAtObstacle: false,
          },
          powerRatio: 0.55, breakDamage: 24, knockbackPx: 36, staggerSec: 0.35, delaySec: 0.2,
          burstKind: 'nm_nhat_thiem_wave',
          vfx3d: {
            presetId: 'nm_nhat_thiem_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.1, lightRadiusM: 5.5, lightColorHex: '#ffad24', hitstopMs: 14, cameraShakePx: 2.0, groundConform: false,
          },
          onHitBurstKind: 'nm_nhat_thiem_detonate', onHitOncePerCast: true,
          onHitVfx3d: {
            presetId: 'nm_nhat_thiem_detonate', meshKind: 'shockwave_ring', textureSlot: 'tex_kim_vajra_ring',
            elementPalette: 'fire', hdrIntensity: 2.2, lightRadiusM: 6.2, lightColorHex: '#ff9a3b', hitstopMs: 36, cameraShakePx: 4.5, groundConform: true,
          },
        },
        vfx: {
          burstKind: 'nm_nhat_thiem_reappear_slash', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 6, vfxEndFrame: 22,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.65, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_nhat_thiem_reappear_slash', meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'metal', hdrIntensity: 2.0, lightRadiusM: 5.0, lightColorHex: '#ffe07a', hitstopMs: 12, cameraShakePx: 1.8, groundConform: false,
          },
        },
      },
    ],
  },
  {
    skillId: 'nhien_moc_phan_thien_dao', slotId: 'ultimate', nameKey: 'skills.nhien_moc_phan_thien_dao.name', descriptionKey: 'skills.nhien_moc_phan_thien_dao.desc',
    weaponQualification: 'saber', element: 'fire', damageType: 'elemental', damageComponents: FIRE_SPLIT,
    powerMultiplier: 0.85, mpCost: 28, cooldownSec: 16.0, engageRangePx: 260, sealElement: 'fire', sealStacksToAdd: 2,
    canTriggerReactions: true, comboExecutionMode: 'per_cast_cycle', audioId: 'explode',
    stages: [
      {
        stageId: 'nm_tu_bi_phap_tuong_roar', animKey: 'attack', animClipOverride: 'skill_nm_tu_bi_roar',
        animFrames: 50, animFps: 24, contactFrame: 24, stagePowerRatio: 1.0, breakDamage: 30,
        uninterruptibleAnim: true, staggerSec: 0.55,
        vortexPullSpec: { radiusPx: 260, pullDistancePx: 210, minDistanceFromCasterPx: 58, durationSec: 0.68 },
        selfBuffSpec: {
          grantWardFraction: 0.18, durationSec: 12.0,
          transformBuffSpec: {
            buffId: 'nhien_moc_tu_bi_phap_tuong', durationSec: 12.0, damageMultiplier: 1.85,
            nonLethalFloorHp: 1, selfNonLethalFloorHp: 1, unresistableEffects: true,
            weaponAuraKind: 'golden_flame_blade', groundAuraKind: 'swastika_golden',
            onHitMaxHpShredSpec: {
              debuffId: 'kim_sat', visualKind: 'lotus_five_petal', reductionPerStack: 0.05, maxStacks: 5, clearsOutOfCombat: true,
            },
            slotOverrides: { auto: 'phach_tuyet_kim_dao', special: 'khai_thien_xich_viem_hoang_kim', agile: 'kim_sat_thien_lien' },
          },
        },
        targetingMode: 'self_aoe', forwardGroundOffsetPx: 0, defaultAoeRadiusPx: 260,
        vfx: {
          burstKind: 'nm_tu_bi_phap_tuong_roar', vfxPackId: 'vfx_wuxing_burst', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 24, vfxEndFrame: 50,
          anchorPlane: 'ground_25d', verticalOffsetPx: 0, worldScale: 2.25, audioId: 'explode',
          vfx3d: {
            presetId: 'nm_tu_bi_phap_tuong_roar', meshKind: 'vortex_pillar', textureSlot: 'tex_nm_buddha_script_ring',
            elementPalette: 'fire', hdrIntensity: 2.4, lightRadiusM: 8.5, lightColorHex: '#ffd04a', hitstopMs: 45, cameraShakePx: 6.0, groundConform: true,
          },
        },
      },
    ],
  },
]

const RAW_NHIEN_MOC_EMPOWERED_SKILLS: readonly CombatSkillDefInput[] = [
  {
    skillId: 'phach_tuyet_kim_dao', slotId: 'auto', nameKey: 'skills.phach_tuyet_kim_dao.name', descriptionKey: 'skills.phach_tuyet_kim_dao.desc',
    weaponQualification: 'saber', element: 'fire', damageType: 'elemental', damageComponents: METAL_FIRE_DUAL,
    powerMultiplier: 1.38, fixedCadenceSec: 0.52, comboCycleCooldownSec: 0.36, comboResetTimeoutSec: 2.5,
    mpCost: 0, cooldownSec: 0, engageRangePx: 112, sealElement: 'fire', sealStacksToAdd: 1,
    canTriggerReactions: true, comboExecutionMode: 'per_cast_cycle', audioId: 'q_blade_voice',
    stages: [
      {
        stageId: 'nm_phach_tuyet_stage_1', animKey: 'attack', animClipOverride: 'attack_nm_phach_tuyet_1',
        animFrames: 22, animFps: 24, contactFrame: 7, chainStartFrame: 0,
        stagePowerRatio: 0.95, stageCadenceSec: 0.52, breakDamage: 16,
        repeatHitSpec: {
          hitCount: 2, firstPulseDelaySec: 0.16, intervalSec: 0.22, suppressInitialStageHit: true,
          perHitPowerRatio: 0.52, perHitBreakDamage: 9, applySealOnExtraHits: false,
        },
        targetingMode: 'melee_arc', arcAngleDeg: 145, forwardGroundOffsetPx: 36, defaultAoeRadiusPx: 108,
        vfx: {
          burstKind: 'nm_phach_tuyet_1', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 7, vfxEndFrame: 22,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.45, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_phach_tuyet_1', meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 1.85, lightRadiusM: 4.5, lightColorHex: '#ffd04a', hitstopMs: 10, cameraShakePx: 1.6, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_phach_tuyet_stage_2', animKey: 'attack', animClipOverride: 'attack_nm_phach_tuyet_2',
        animFrames: 22, animFps: 24, contactFrame: 7, chainStartFrame: 1,
        stagePowerRatio: 1.05, stageCadenceSec: 0.52, breakDamage: 18,
        repeatHitSpec: {
          hitCount: 2, firstPulseDelaySec: 0.16, intervalSec: 0.22, suppressInitialStageHit: true,
          perHitPowerRatio: 0.55, perHitBreakDamage: 10, applySealOnExtraHits: false,
        },
        targetingMode: 'melee_arc', arcAngleDeg: 150, forwardGroundOffsetPx: 40, defaultAoeRadiusPx: 112,
        vfx: {
          burstKind: 'nm_phach_tuyet_2', vfxPackId: 'vfx_slash_basic', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 7, vfxEndFrame: 22,
          anchorPlane: 'body_25d', verticalOffsetPx: -18, worldScale: 1.52, audioId: 'q_blade_voice',
          vfx3d: {
            presetId: 'nm_phach_tuyet_2', meshKind: 'slash_arc_crescent', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 1.95, lightRadiusM: 4.8, lightColorHex: '#ff8b25', hitstopMs: 14, cameraShakePx: 2.0, groundConform: false,
          },
        },
      },
      {
        stageId: 'nm_phach_tuyet_stage_3', animKey: 'attack', animClipOverride: 'attack_nm_phach_tuyet_3',
        animFrames: 28, animFps: 24, contactFrame: 10, chainStartFrame: 1,
        stagePowerRatio: 1.25, stageCadenceSec: 0.6, breakDamage: 26, armorPierceFraction: 0.16,
        knockbackPx: 26, staggerSec: 0.2,
        repeatHitSpec: {
          hitCount: 2, firstPulseDelaySec: 0.16, intervalSec: 0.22, suppressInitialStageHit: true,
          perHitPowerRatio: 0.65, perHitBreakDamage: 14, applySealOnExtraHits: false,
        },
        targetingMode: 'melee_arc', arcAngleDeg: 170, forwardGroundOffsetPx: 44, defaultAoeRadiusPx: 118,
        vfx: {
          burstKind: 'nm_phach_tuyet_3', vfxPackId: 'vfx_wuxing_burst', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 10, vfxEndFrame: 28,
          anchorPlane: 'body_25d', verticalOffsetPx: -16, worldScale: 1.68, audioId: 'q_hit',
          vfx3d: {
            presetId: 'nm_phach_tuyet_3', meshKind: 'shockwave_ring', textureSlot: 'tex_nm_ember_sparks',
            elementPalette: 'fire', hdrIntensity: 2.1, lightRadiusM: 5.5, lightColorHex: '#ff5233',
            hitstopMs: 26, cameraShakePx: 3.5, groundConform: true, subUvRows: 2, subUvCols: 2,
          },
        },
      },
    ],
  },
  {
    skillId: 'khai_thien_xich_viem_hoang_kim', slotId: 'special',
    nameKey: 'skills.khai_thien_xich_viem_hoang_kim.name', descriptionKey: 'skills.khai_thien_xich_viem_hoang_kim.desc',
    weaponQualification: 'saber', element: 'fire', damageType: 'elemental', damageComponents: METAL_FIRE_DUAL,
    powerMultiplier: 2.35, armorPierceFraction: 0.18, mpCost: 18, cooldownSec: 5.5, engageRangePx: 145,
    sealElement: 'fire', sealStacksToAdd: 2, canTriggerReactions: true, comboExecutionMode: 'per_cast_cycle', audioId: 'explode',
    stages: [
      {
        stageId: 'nm_khai_thien_sky_cleave', animKey: 'attack', animClipOverride: 'skill_nm_khai_thien',
        animFrames: 58, animFps: 24, contactFrame: 39, stagePowerRatio: 1.0, breakDamage: 48, staggerSec: 0.45,
        suppressPrimaryMaxHpShred: true, dotOnHitSpec: KHAI_THIEN_BURN, targetingMode: 'ground_zone',
        secondaryProjectileSpec: {
          projectileSpec: {
            speedPxPerSec: 420, radiusPx: 26, maxRangePx: 360, pierceCount: 4,
            spreadCount: 5, spreadAngleDeg: 52, stopsAtObstacle: false,
          },
          powerRatio: 0.2, breakDamage: 6, delaySec: 1.58, burstKind: 'nm_khai_thien_vertical_wave',
          vfx3d: {
            presetId: 'nm_khai_thien_vertical_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.2, lightRadiusM: 5.2, lightColorHex: '#ff6a1c',
            hitstopMs: 0, cameraShakePx: 0, groundConform: false,
          },
        },
        groundZoneSpec: {
          zoneVisualId: 'nm_khai_thien_fissure', radiusPx: 128, durationSec: 3.0, tickIntervalSec: 0.6,
          tickPowerMultiplier: 0.32, breakDamagePerTick: 6, applySealEveryNTicks: 2,
          dotSpec: KHAI_THIEN_BURN, maxActivePerCaster: 2,
        },
        forwardGroundOffsetPx: 48, defaultAoeRadiusPx: 128,
        vfx: {
          burstKind: 'nm_khai_thien_cleave', vfxPackId: 'vfx_wuxing_burst', vfxFps: 24,
          vfxStartFrame: 0, vfxPeakFrame: 39, vfxEndFrame: 58,
          anchorPlane: 'ground_25d', verticalOffsetPx: 0, worldScale: 2.25, audioId: 'explode',
          vfx3d: {
            presetId: 'nm_khai_thien_cleave', meshKind: 'shockwave_ring', textureSlot: 'tex_nm_earth_fissure_gold',
            elementPalette: 'fire', hdrIntensity: 2.5, lightRadiusM: 8.5, lightColorHex: '#ff5233',
            hitstopMs: 55, cameraShakePx: 7.0, groundConform: true,
          },
        },
      },
    ],
  },
  {
    skillId: 'kim_sat_thien_lien', slotId: 'agile', isPassiveSlot: true,
    nameKey: 'skills.kim_sat_thien_lien.name', descriptionKey: 'skills.kim_sat_thien_lien.desc',
    weaponQualification: 'saber', element: 'metal', damageType: 'elemental', damageComponents: METAL_SPLIT,
    powerMultiplier: 1.0, mpCost: 0, cooldownSec: 0, engageRangePx: 0,
    canTriggerReactions: false, comboExecutionMode: 'per_cast_cycle',
    stages: [
      {
        stageId: 'nm_kim_sat_passive_aura', animKey: 'idle', animFrames: 12, animFps: 24, contactFrame: 0,
        stagePowerRatio: 1.0, targetingMode: 'self_aoe', forwardGroundOffsetPx: 0, defaultAoeRadiusPx: 0,
        vfx: {
          burstKind: 'nm_kim_sat_passive', vfxPackId: null, vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 0, vfxEndFrame: 12,
          anchorPlane: 'ground_25d', verticalOffsetPx: 0, worldScale: 1.0,
        },
      },
    ],
  },
]

export const NHIEN_MOC_TU_BI_SKILLS: readonly CombatSkillDef[] = RAW_NHIEN_MOC_BASE_SKILLS.map((skill) =>
  combatSkillDefSchema.parse(skill),
)

export const NHIEN_MOC_EMPOWERED_SKILLS: readonly CombatSkillDef[] = RAW_NHIEN_MOC_EMPOWERED_SKILLS.map((skill) =>
  combatSkillDefSchema.parse(skill),
)
