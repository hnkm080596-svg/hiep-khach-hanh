// Unit tests verifying Phase 1 contract Zod schemas, strict rejection, and invariants.

import { describe, expect, it } from 'vitest'
import {
  AUDIO_CATEGORIES,
  AUDIO_TRIGGER_ACTIONS,
  WUXIA_AUDIO_SCHEMA_VERSION,
  audioTriggerEventSchema,
  isSafeRelativeAudioPath,
  wuxiaAudioManifestM1Schema,
} from './audio'
import {
  SKILL_SLOT_IDS,
  combatCommandSchema,
  combatEntitySchema,
  combatSkillDefSchema,
  skillStageDeliverySpecSchema,
} from './combat'
import {
  VFX3D_MESH_KINDS,
  skillComboExecutionModeSchema,
  skillDotSpecSchema,
  skillGroundZoneSpecSchema,
  skillProjectileSpecSchema,
  skillSelfBuffSpecSchema,
  skillVfx3dSpecSchema,
} from './combatVfx3d'
import {
  SAVE_SLICE_KEYS,
  clockSliceSchema,
  combatSliceSchema,
  offlineSettlementReportSchema,
  playerSliceSchema,
  saveV1SlicesBundleSchema,
  worldSliceSchema,
} from './saveSlices'
import {
  DEFAULT_FIVE_BASE_STATS,
  FIVE_BASE_STAT_EXTREME_MAX,
  FIVE_BASE_STAT_MAX,
  FIVE_BASE_STAT_MIN,
  fiveBaseStatsSchema,
  statModifierSchema,
  zoneRatingScaleSchema,
} from './stats'
import {
  WORLD_ACTOR_POSES,
  worldActorPoseSchema,
  worldCombatStateSnapshotSchema,
  worldEnemySpawnSpecSchema,
} from './worldRuntime'

describe('Phase 1 core contracts and Zod schemas', () => {
  it('supports decimal FiveBaseStats in [10, 10000] and rejects out-of-range or NaN values', () => {
    const decimalStats = {
      strength: 12.5,
      dexterity: 100.75,
      intelligence: 1000.25,
      attunement: 9999.9,
      vitality: FIVE_BASE_STAT_MIN,
    }
    expect(fiveBaseStatsSchema.parse(decimalStats)).toEqual(decimalStats)
    expect(
      fiveBaseStatsSchema.safeParse({ ...DEFAULT_FIVE_BASE_STATS, strength: FIVE_BASE_STAT_MAX })
        .success,
    ).toBe(true)
    expect(
      fiveBaseStatsSchema.safeParse({
        ...DEFAULT_FIVE_BASE_STATS,
        vitality: FIVE_BASE_STAT_EXTREME_MAX,
      }).success,
    ).toBe(true)
    expect(
      fiveBaseStatsSchema.safeParse({ ...DEFAULT_FIVE_BASE_STATS, strength: 9.99 }).success,
    ).toBe(false)
    expect(
      fiveBaseStatsSchema.safeParse({
        ...DEFAULT_FIVE_BASE_STATS,
        vitality: FIVE_BASE_STAT_EXTREME_MAX + 1,
      }).success,
    ).toBe(false)
    expect(
      fiveBaseStatsSchema.safeParse({ ...DEFAULT_FIVE_BASE_STATS, attunement: Number.NaN }).success,
    ).toBe(false)
    expect(
      fiveBaseStatsSchema.safeParse({ ...DEFAULT_FIVE_BASE_STATS, extra: 1 }).success,
    ).toBe(false)
  })

  it('validates StatModifier and ZoneRatingScale', () => {
    expect(
      statModifierSchema.safeParse({
        id: 'mod_1',
        sourceId: 'vo_mon_nam',
        sourceType: 'attribute',
        stat: 'might',
        flat: 25,
      }).success,
    ).toBe(true)
    expect(
      zoneRatingScaleSchema.safeParse({
        zoneTierIndex: 2,
        baseK: 100,
        scaleFactor: 100,
        kZone: 10_000,
      }).success,
    ).toBe(true)
  })

  it('validates CombatSkillDef, SkillStageDeliverySpec, and CombatCommand unions', () => {
    expect(SKILL_SLOT_IDS).toEqual(['auto', 'special', 'agile', 'ultimate'])

    const stage = {
      stageId: 'vo_mon_quyen_1',
      animKey: 'attack',
      animFrames: 8,
      animFps: 12,
      contactFrame: 3,
      targetingMode: 'single_target',
      forwardGroundOffsetPx: 28,
      defaultAoeRadiusPx: 44,
      vfx: {
        burstKind: 'punch_jab',
        vfxPackId: 'vfx_slash_basic',
        vfxFps: 30,
        vfxStartFrame: 0,
        vfxEndFrame: 12,
        vfxPeakFrame: 4,
        anchorPlane: 'body_25d',
        verticalOffsetPx: -18,
        worldScale: 1.15,
        audioId: 'q_punch',
      },
    }
    expect(skillStageDeliverySpecSchema.safeParse(stage).success).toBe(true)

    expect(
      combatSkillDefSchema.safeParse({
        skillId: 'vo_mon_quyen',
        slotId: 'auto',
        nameKey: 'skills.vo_mon_quyen.name',
        descriptionKey: 'skills.vo_mon_quyen.desc',
        element: 'physical',
        damageType: 'physical',
        damageComponents: [{ kind: 'physical', ratio: 1 }],
        powerMultiplier: 1.0,
        mpCost: 0,
        cooldownSec: 0,
        engageRangePx: 64,
        canTriggerReactions: false,
        stages: [stage],
      }).success,
    ).toBe(true)

    expect(
      combatCommandSchema.safeParse({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: 10, y: 20 } })
        .success,
    ).toBe(true)
    expect(combatCommandSchema.safeParse({ kind: 'parry' }).success).toBe(false)
    expect(combatCommandSchema.safeParse({ kind: 'toggle_rest', active: true }).success).toBe(true)
    expect(combatCommandSchema.safeParse({ kind: 'unknown_cmd' }).success).toBe(false)
    expect(VFX3D_MESH_KINDS.length).toBe(7)
    expect(skillComboExecutionModeSchema.safeParse('multi_hit_sequence').success).toBe(true)
    expect(
      skillProjectileSpecSchema.safeParse({
        speedPxPerSec: 600, radiusPx: 18, maxRangePx: 260, pierceCount: 1, spreadCount: 3, spreadAngleDeg: 30, stopsAtObstacle: true,
      }).success,
    ).toBe(true)
    expect(
      skillDotSpecSchema.safeParse({ effectId: 'burn_1', dpsMightRatio: 0.2, durationSec: 4, maxStacks: 3 }).success,
    ).toBe(true)
    expect(
      skillGroundZoneSpecSchema.safeParse({
        zoneVisualId: 'gz_1', radiusPx: 80, durationSec: 4, tickIntervalSec: 1,
        tickPowerMultiplier: 0.3, applySealEveryNTicks: 2, maxActivePerCaster: 1,
      }).success,
    ).toBe(true)
    expect(skillSelfBuffSpecSchema.safeParse({ grantWardFraction: 0.12, durationSec: 4 }).success).toBe(true)
    expect(
      skillVfx3dSpecSchema.safeParse({
        presetId: 'vfx_sword_arc_1', meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sword_light',
        elementPalette: 'metal', hdrIntensity: 2.0, lightRadiusM: 4.5, lightColorHex: '#ffd166',
        hitstopMs: 24, cameraShakePx: 4, groundConform: false,
      }).success,
    ).toBe(true)
    // Rejects ground_zone without groundZoneSpec and multi_hit_sequence whose stagePowerRatios do not sum to 1.0.
    expect(skillStageDeliverySpecSchema.safeParse({ ...stage, targetingMode: 'ground_zone' }).success).toBe(false)
    expect(
      combatSkillDefSchema.safeParse({
        skillId: 'bad_multi_hit', slotId: 'special', nameKey: 'a', descriptionKey: 'b',
        element: 'fire', damageType: 'elemental', damageComponents: [{ kind: 'element', element: 'fire', ratio: 1 }],
        powerMultiplier: 1.8, mpCost: 15, cooldownSec: 4, engageRangePx: 80, canTriggerReactions: true,
        comboExecutionMode: 'multi_hit_sequence',
        stages: [
          { ...stage, stageId: 's1', stagePowerRatio: 0.5 },
          { ...stage, stageId: 's2', stagePowerRatio: 0.2 },
        ],
      }).success,
    ).toBe(false)
    expect(
      skillStageDeliverySpecSchema.safeParse({ ...stage, contactFrame: 8 }).success,
    ).toBe(false)
    expect(
      skillStageDeliverySpecSchema.safeParse({
        ...stage,
        vfx: { ...stage.vfx, vfxPeakFrame: 15 },
      }).success,
    ).toBe(false)
    expect(combatEntitySchema.safeParse({ id: 'player', name: 'Bad' }).success).toBe(false)
  })

  it('enforces Level B world actor poses and validates WorldCombatStateSnapshot', () => {
    expect(WORLD_ACTOR_POSES).toEqual(['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest'])
    expect(worldActorPoseSchema.safeParse('rest').success).toBe(true)
    expect(worldActorPoseSchema.safeParse('sit').success).toBe(false)

    expect(
      worldEnemySpawnSpecSchema.safeParse({
        spawnId: 'spawn_son_tac_1',
        zoneId: 'zone_starter_courtyard',
        templateId: 'son_tac_bc003',
        spritePackId: 'mob_son_tac_bc003',
        nameKey: 'enemies.son_tac_bc003.name',
        tier: 'normal',
        realmId: 'postnatal',
        zoneTierIndex: 0,
        element: 'fire',
        behaviorType: 'aggressive',
        position: { x: 608, y: 655 },
        count: 1,
        spawnRadiusPx: 32,
        aggroRadiusPx: 140,
        attackRangePx: 58,
        leashRadiusPx: 280,
        respawnMs: 8000,
      }).success,
    ).toBe(true)

    const validSnap = {
      snapshotTimestampMs: 1000,
      zoneId: 'zone_starter_courtyard',
      zoneTierIndex: 0,
      player: {
        id: 'player',
        kind: 'player',
        templateId: 'vo_mon_nam',
        spritePackId: 'vo_mon_nam_ba026',
        displayName: 'Hiep Khach',
        x: 1000,
        y: 746,
        facing: 'south',
        pose: 'idle',
        hp: 180,
        maxHp: 180,
        mp: 100,
        maxMp: 100,
        ward: 0,
        earthArmor: 0,
        alive: true,
        moveSpeedPxPerSec: 210,
        isMoving: false,
        isResting: false,
        isSelectedTarget: false,
        hitFlashRemainingMs: 0,
        activeSeals: [{ element: 'fire', stacks: 2, remainingSec: 4.2 }],
      },
      enemies: [],
      selectedTargetId: null,
      skillSlots: [],
      vfxEvents: [],
      audioEvents: [],
      isInCombat: false,
      autoCombatEnabled: false,
      isResting: false,
      playerRealmId: 'postnatal',
      playerSectId: null,
      combatExp: 0,
      insightCurrent: 0,
      totalInsightGained: 0,
      staminaCurrent: 480,
      staminaMax: 480,
      chuThienRemainderSeconds: 0,
      simTickCount: 1,
      simElapsedSeconds: 0.016,
    }
    expect(worldCombatStateSnapshotSchema.safeParse(validSnap).success).toBe(true)
  })

  it('enforces Save v1 slice schemas and monotonic insight invariants', () => {
    expect(SAVE_SLICE_KEYS).toEqual(['clock', 'player', 'world', 'combat'])

    const clock = { lastSavedWallMs: 1000, lastSettledAtMs: 1000, totalPlaySeconds: 10 }
    const player = {
      realmId: 'postnatal',
      sectId: null,
      baseStats: { strength: 10.5, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
      insightCurrent: 40,
      totalInsightGained: 120,
      combatExp: 50,
      professionExp: 0,
      chuThienRemainderSeconds: 15,
      insightPerSecondBase: 1,
      staminaCurrent: 400,
      staminaMax: 480,
      staminaLastRefillMs: 1000,
      spritePackId: 'vo_mon_nam_ba026',
    }
    const world = {
      currentZoneId: 'zone_starter_courtyard',
      position: { x: 1000, y: 746 },
      facing: 'south',
      unlockedZoneIds: ['zone_starter_courtyard'],
      unlockedRelayStationIds: [],
      storyFlags: {},
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    const combat = {
      equippedCombatKitId: 'vo_mon_basic_kit',
      skillLevels: { vo_mon_tam_quyen: 1 },
      autoCombatEnabled: true,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 1,
    }

    expect(clockSliceSchema.safeParse(clock).success).toBe(true)
    expect(playerSliceSchema.safeParse(player).success).toBe(true)
    expect(worldSliceSchema.safeParse(world).success).toBe(true)
    expect(combatSliceSchema.safeParse(combat).success).toBe(true)
    expect(saveV1SlicesBundleSchema.safeParse({ clock, player, world, combat }).success).toBe(true)

    // Rejects insightCurrent exceeding monotonic totalInsightGained.
    expect(
      playerSliceSchema.safeParse({ ...player, insightCurrent: 200, totalInsightGained: 120 }).success,
    ).toBe(false)

    expect(
      offlineSettlementReportSchema.safeParse({
        settledAtMs: 2000,
        previousSavedAtMs: 1000,
        rawElapsedSeconds: 40_000,
        clampedElapsedSeconds: 28_800,
        wasCapped: true,
        idempotentDuplicate: false,
        insightGained: 28_800,
        staminaRecovered: 160,
        chuThienMinorGained: 480,
        chuThienMajorGained: 8,
        chuThienPerfectGained: 1,
        chuThienRemainderSeconds: 0,
        nguCanDelta: { strength: 0.8, dexterity: 0.8, intelligence: 0.8, attunement: 0.8, vitality: 0.8 },
      }).success,
    ).toBe(true)
  })

  it('validates 1.0.0-wuxia-audio-m1 manifest schema, safe relative paths, and AudioTriggerEvent', () => {
    expect(AUDIO_CATEGORIES).toContain('combat')
    expect(AUDIO_TRIGGER_ACTIONS).toContain('play_sfx')
    expect(isSafeRelativeAudioPath('combat/q_punch.wav')).toBe(true)
    expect(isSafeRelativeAudioPath('../secret.wav')).toBe(false)
    expect(isSafeRelativeAudioPath('/abs/path.wav')).toBe(false)

    const manifest = {
      schemaVersion: WUXIA_AUDIO_SCHEMA_VERSION,
      totalFiles: 2,
      categories: { ambient: 1, bgm: 0, combat: 1, footstep: 0, profession: 0, ui: 0 },
      entries: [
        {
          id: 'dayForest',
          category: 'ambient',
          file: 'ambient/dayForest.wav',
          format: 'wav',
          bytes: 5159982,
          source: 'vsk:assets/resources_audio/ambient/dayforest.wav',
          channels: 1,
          sampleRateHz: 44100,
          durationSec: 58.503,
        },
        {
          id: 'q_punch',
          category: 'combat',
          file: 'combat/q_punch.wav',
          format: 'wav',
          bytes: 165932,
          role: 'Quick unarmed punch impact',
          source: 'bundle:assets/resources_audio/soundeffect/usual/q_punch.mp3',
          channels: 2,
          sampleRateHz: 44100,
          durationSec: 0.94,
        },
      ],
    }
    expect(wuxiaAudioManifestM1Schema.safeParse(manifest).success).toBe(true)
    expect(
      wuxiaAudioManifestM1Schema.safeParse({
        ...manifest,
        categories: { ...manifest.categories, combat: 2 },
      }).success,
    ).toBe(false)
    expect(
      wuxiaAudioManifestM1Schema.safeParse({
        ...manifest,
        entries: [manifest.entries[0]!, { ...manifest.entries[0]!, category: 'combat', file: 'combat/x.wav' }],
      }).success,
    ).toBe(false)
    expect(
      playerSliceSchema.safeParse({
        realmId: 'postnatal',
        sectId: null,
        baseStats: DEFAULT_FIVE_BASE_STATS,
        insightCurrent: 0,
        totalInsightGained: 0,
        combatExp: 0,
        professionExp: 0,
        chuThienRemainderSeconds: 0,
        insightPerSecondBase: 1,
        staminaCurrent: 480,
        staminaMax: 480,
        staminaLastRefillMs: 0,
        spritePackId: '../bad',
      }).success,
    ).toBe(false)
    expect(
      audioTriggerEventSchema.safeParse({
        id: 'q_punch',
        category: 'combat',
        action: 'play_sfx',
        volume: 0.85,
        timestampMs: 1200,
      }).success,
    ).toBe(true)
  })
})
