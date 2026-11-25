// Unit tests validating M2 Phase 1 Zod contracts, backward-compatible Save v1 extensions,
// Breakthrough Arena bounds, Equipment Set/Gem/Bag rules, and Progression schemas.

import { describe, expect, it } from 'vitest'
import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  BREAKTHROUGH_PHASE_IDS,
  BREAKTHROUGH_QUALITY_GRADES,
  MIND_DEMON_SEAL_CHOICES,
  breakthroughArenaCommandSchema,
  breakthroughArenaSnapshotSchema,
  breakthroughOutcomeSchema,
  overworldAnchorSchema,
  type BreakthroughArenaCommand,
  type BreakthroughArenaSnapshot,
  type BreakthroughGateEligibility,
  type BreakthroughOutcome,
  type BreakthroughPhaseId,
  type BreakthroughPlayerSkillPort,
  type BreakthroughQualityGrade,
  type MindDemonSealChoice,
  type OverworldAnchor,
} from './breakthrough'
import { VO_MON_BASIC_SKILLS } from '../../data/martial-arts/voMonBasicKit'
import {
  EQUIPMENT_BAG_HARD_CAP,
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_ORIGINS,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_RARITIES,
  EQUIPMENT_SLOT_IDS,
  MAX_SLOT_ENHANCE_LEVEL,
  SOCKETABLE_COMBAT_SLOTS,
  equipmentItemInstanceSchema,
  equipmentSetDefSchema,
  equipmentSliceSchema,
  merchantCatalogEntrySchema,
  setActiveBonusDescriptorSchema,
  wuXingGemDefSchema,
  type EquipmentItemInstance,
  type EquipmentOrigin,
  type EquipmentRarity,
  type EquipmentSetDef,
  type EquipmentSlice,
  type EquipmentSlotId,
  type MerchantCatalogEntry,
  type SetActiveBonusDescriptor,
  type SocketableSlotId,
  type WuXingGemDef,
} from './equipment'
import {
  BODY_CHAPTER_IDS,
  COMBAT_BOX_ARCHETYPES,
  HEART_METHOD_NODE_KINDS,
  HEART_METHOD_RARITIES,
  HEART_METHOD_SLOT_KINDS,
  MAX_EQUIPPED_TALENTS,
  NGU_CAN_TRAINING_GAME_IDS,
  NGU_CAN_TRAINING_STATUSES,
  TALENT_CATEGORIES,
  TECHNIQUE_PROGRESS_RECORD_SCHEMA,
  TRAINING_DAILY_SUCCESS_CAP,
  bodyChaptersProgressSchema,
  combatHeartMethodDefSchema,
  cultivationHeartMethodDefSchema,
  heartMethodNodeDefSchema,
  nguCanTrainingDailySchema,
  professionHeartMethodDefSchema,
  progressionSliceSchema,
  sharedPassiveDefSchema,
  talentDefSchema,
  type BodyChapterId,
  type BodyChaptersProgress,
  type CombatBoxExecutorPort,
  type CultivationHeartMethodDef,
  type HeartMethodNodeDef,
  type HeartMethodNodeKind,
  type HeartMethodRarity,
  type HeartMethodSlotKind,
  type NguCanTrainingGameId,
  type NguCanTrainingStatus,
  type ProfessionHeartMethodDef,
  type ProgressionSlice,
  type TalentCategory,
  type TalentDef,
} from './progression'
import { M2_OPTIONAL_SAVE_SLICE_KEYS, saveV1SlicesBundleSchema, worldSliceSchema } from './saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from './stats'

describe('M2 Phase 1 contracts and Save v1 extensions', () => {
  it('validates Heart Methods, unified Node Tree, Passive Pool, Body chapters, and Talents', () => {
    const slotKind: HeartMethodSlotKind = HEART_METHOD_SLOT_KINDS[0]
    const nodeKind: HeartMethodNodeKind = HEART_METHOD_NODE_KINDS[1]
    const chapterId: BodyChapterId = BODY_CHAPTER_IDS[0]
    const trainingGameId: NguCanTrainingGameId = NGU_CAN_TRAINING_GAME_IDS[0]
    const trainingStatus: NguCanTrainingStatus = NGU_CAN_TRAINING_STATUSES[0]
    const talentCategory: TalentCategory = TALENT_CATEGORIES[0]

    const rarity: HeartMethodRarity = HEART_METHOD_RARITIES[4]
    expect(slotKind).toBe('cultivation')
    expect(rarity).toBe('legendary')
    expect(COMBAT_BOX_ARCHETYPES).toContain('sword')
    expect(nodeKind).toBe('passive_unlock')
    expect(chapterId).toBe('body_refinement')
    expect(trainingGameId).toBe('strength_stone')
    expect(trainingStatus).toBe('awarded')
    expect(talentCategory).toBe('combat_offense')
    expect(MAX_EQUIPPED_TALENTS).toBe(4)
    expect(TRAINING_DAILY_SUCCESS_CAP).toBe(5)

    const node: HeartMethodNodeDef = heartMethodNodeDefSchema.parse({
      nodeId: 'node_vo_mon_1',
      kind: 'passive_unlock',
      nameKey: 'nodes.vo_mon_1.name',
      descriptionKey: 'nodes.vo_mon_1.desc',
      maxLevel: 1,
      insightCostByLevel: [120],
      prerequisiteNodeIds: [],
      statModifiers: [],
      unlocksPassiveId: 'passive_cuong_phong',
    })
    expect(node.unlocksPassiveId).toBe('passive_cuong_phong')
    expect(
      heartMethodNodeDefSchema.safeParse({ ...node, unlocksPassiveId: undefined }).success,
    ).toBe(false)

    expect(
      sharedPassiveDefSchema.safeParse({
        passiveId: 'passive_cuong_phong',
        nameKey: 'passives.cuong_phong.name',
        descriptionKey: 'passives.cuong_phong.desc',
        tags: ['offense', 'wind'],
        modifiers: [
          {
            id: 'mod_cp',
            sourceId: 'passive_cuong_phong',
            sourceType: 'heart_method',
            stat: 'might',
            flat: 15,
          },
        ],
      }).success,
    ).toBe(true)

    const kit = combatHeartMethodDefSchema.parse({
      id: 'vo_mon_basic_kit',
      nameKey: 'kits.vo_mon.name',
      descriptionKey: 'kits.vo_mon.desc',
      rarity: 'common',
      archetype: 'unarmed',
      weaponQualification: 'fist',
      sectExclusive: false,
      requiredSectId: null,
      maxLevel: 12,
      skills: VO_MON_BASIC_SKILLS,
      nodes: [node],
    })
    expect(kit.skills).toHaveLength(4)

    const dummyCultivation: CultivationHeartMethodDef = cultivationHeartMethodDefSchema.parse({
      id: 'cultivation_basic',
      nameKey: 'cultivation.basic.name',
      descriptionKey: 'cultivation.basic.desc',
      rarity: 'common',
      sectExclusive: false,
      requiredSectId: null,
      insightPerSecond: 1,
      nguCanBonusPerMajorChuThien: {
        strength: 0.1,
        dexterity: 0.1,
        intelligence: 0.1,
        attunement: 0.1,
        vitality: 0.1,
      },
    })
    const dummyProfession: ProfessionHeartMethodDef = professionHeartMethodDefSchema.parse({
      id: 'prof_smith',
      nameKey: 'prof.smith.name',
      descriptionKey: 'prof.smith.desc',
      rarity: 'common',
      element: 'metal',
      maxLevel: 12,
      nodes: [],
    })
    const dummyExecutor: CombatBoxExecutorPort = {
      archetype: 'unarmed',
      resolveActiveSkills: (k) => k.skills,
      aggregateNodeStatModifiers: () => [],
    }
    expect(dummyExecutor.resolveActiveSkills(kit, {}, [])).toHaveLength(4)
    expect(dummyCultivation.insightPerSecond).toBe(1)
    expect(dummyProfession.element).toBe('metal')

    const talent: TalentDef = talentDefSchema.parse({
      talentId: 'tang_phong_lo_mang',
      nameKey: 'talents.tang_phong.name',
      descriptionKey: 'talents.tang_phong.desc',
      category: 'combat_offense',
      weight: 1,
      statModifiers: [],
      combatEffectId: 'skill_damage_plus_6pct',
    })
    expect(talent.weight).toBe(1)

    const bodyProgress: BodyChaptersProgress = bodyChaptersProgressSchema.parse({
      refinementTier: 0,
      unlockedMeridianIds: [],
      nineTurnsSteps: 0,
      fiveOrgansProgress: {},
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    })
    expect(bodyProgress.quanTheEnabled).toBe(false)
    expect(
      TECHNIQUE_PROGRESS_RECORD_SCHEMA.safeParse({ level: 1, nodeLevels: { node_vo_mon_1: 1 } }).success,
    ).toBe(true)
    expect(nguCanTrainingDailySchema.safeParse({ utcDayBucket: 20_000, successesToday: 0 }).success).toBe(true)
  })

  it('validates Breakthrough Arena snapshots, commands, anchors, and zero-penalty outcomes', () => {
    const phaseId: BreakthroughPhaseId = BREAKTHROUGH_PHASE_IDS[2]
    const qualityGrade: BreakthroughQualityGrade = BREAKTHROUGH_QUALITY_GRADES[4]
    const sealChoice: MindDemonSealChoice = MIND_DEMON_SEAL_CHOICES[1]

    expect(BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx).toBe(380)
    expect(phaseId).toBe('grandmaster_phantom')
    expect(qualityGrade).toBe('vo_song')
    expect(sealChoice).toBe('M2')

    const anchor: OverworldAnchor = overworldAnchorSchema.parse({
      zoneId: 'zone_starter_courtyard',
      position: { x: 875, y: 645 },
      facing: 'south',
    })
    expect(anchor.zoneId).toBe('zone_starter_courtyard')

    const cmd: BreakthroughArenaCommand = breakthroughArenaCommandSchema.parse({
      kind: 'channel_seal',
      seal: 'M2',
    })
    expect(cmd.kind).toBe('channel_seal')
    expect(breakthroughArenaCommandSchema.safeParse({ kind: 'focus_ward_or_parry' }).success).toBe(true)

    const outcome: BreakthroughOutcome = breakthroughOutcomeSchema.parse({
      status: 'retreated',
      equipmentSuppressedCleared: false,
      unlockedTalentRollPending: false,
      zeroPenalty: true,
    })
    expect(outcome.zeroPenalty).toBe(true)

    const gate: BreakthroughGateEligibility = {
      currentRealmId: 'postnatal',
      nextRealmId: 'innate',
      subTier: 12,
      eligibleStandard: true,
      eligibleExtreme: false,
      staminaCost: 0,
      missingInsight: 0,
    }
    const skillPort: BreakthroughPlayerSkillPort = {
      getEquippedSkills: () => ({
        auto: VO_MON_BASIC_SKILLS[0]!,
        special: VO_MON_BASIC_SKILLS[1]!,
        agile: VO_MON_BASIC_SKILLS[2]!,
        ultimate: VO_MON_BASIC_SKILLS[3]!,
      }),
      computeSkillDamageMultiplier: (skill) => skill.powerMultiplier,
    }
    expect(gate.staminaCost).toBe(0)
    expect(skillPort.getEquippedSkills().auto.skillId).toBe(VO_MON_BASIC_SKILLS[0]!.skillId)

    const arenaSnap: BreakthroughArenaSnapshot = breakthroughArenaSnapshotSchema.parse({
      targetRealmId: 'innate',
      phase: 'mind_demon',
      waveIndex: 1,
      totalWaves: 1,
      equipmentSuppressed: false,
      timerSeconds: 12.5,
      playerPosition: { x: 500, y: 520 },
      playerHp: 200,
      playerMaxHp: 200,
      playerMp: 100,
      playerMaxMp: 100,
      playerWard: 0,
      bossPosition: { x: 500, y: 320 },
      bossHp: 500,
      bossMaxHp: 500,
      expectedMindDemonSeal: 'M1',
      innerFireRingRadiusPx: 360,
      qiNodes: [{ x: 420, y: 400 }],
      parryWindowRemainingSec: 0,
      skillSlots: [],
      outcome: {
        status: 'ongoing',
        equipmentSuppressedCleared: false,
        unlockedTalentRollPending: false,
        zeroPenalty: true,
      },
    })
    expect(arenaSnap.phase).toBe('mind_demon')
  })

  it('validates 7 Equipment slots, 12 Set schemas, 10 Gem schemas, Bag caps, and Merchant entries', () => {
    const slotId: EquipmentSlotId = EQUIPMENT_SLOT_IDS[6]
    const socketSlot: SocketableSlotId = SOCKETABLE_COMBAT_SLOTS[0]
    const rarity: EquipmentRarity = EQUIPMENT_RARITIES[2]
    const origin: EquipmentOrigin = EQUIPMENT_ORIGINS[0]

    expect(slotId).toBe('mount')
    expect(socketSlot).toBe('weapon')
    expect(rarity).toBe('rare')
    expect(origin).toBe('crafted')
    expect(EQUIPMENT_BAG_SOFT_CAP).toBe(100)
    expect(EQUIPMENT_BAG_HARD_CAP).toBe(500)
    expect(EQUIPMENT_OVERFLOW_CAP).toBe(20)
    expect(MAX_SLOT_ENHANCE_LEVEL).toBe(20)

    const validSword: EquipmentItemInstance = equipmentItemInstanceSchema.parse({
      instanceId: 'eq_001',
      templateId: 'iron_jian',
      nameKey: 'equipment.iron_jian.name',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'rare',
      setId: 'kinh_phong',
      baseModifiers: [],
      subAffixes: [],
      socketedGemId: 'gem_pha_quan',
      isSetPieceProtected: true,
      origin: 'crafted',
    })
    expect(validSword.slotId).toBe('weapon')

    // Mount slot #7 cannot hold combat gem sockets.
    expect(
      equipmentItemInstanceSchema.safeParse({
        ...validSword,
        slotId: 'mount',
        socketedGemId: 'gem_pha_quan',
      }).success,
    ).toBe(false)

    const bonus: SetActiveBonusDescriptor = setActiveBonusDescriptorSchema.parse({
      threshold: 2,
      effectId: 'kinh_phong_2pc',
      descriptionKey: 'sets.kinh_phong.2pc',
      triggerEvent: 'on_hit',
      cooldownSec: 5,
      durationSec: 4,
      damageScaleCoeff: 0,
      scaleSource: 'physical',
      passiveModifiers: [],
    })
    const setDef: EquipmentSetDef = equipmentSetDefSchema.parse({
      setId: 'kinh_phong',
      nameKey: 'sets.kinh_phong.name',
      archetypeLabelKey: 'sets.style.agility',
      bonuses: [bonus, { ...bonus, threshold: 4 }, { ...bonus, threshold: 6 }],
    })
    expect(setDef.setId).toBe('kinh_phong')

    const gemDef: WuXingGemDef = wuXingGemDefSchema.parse({
      gemId: 'gem_sinh_mach',
      element: 'wood',
      nameKey: 'gems.sinh_mach.name',
      allowedSlots: ['armor', 'necklace'],
      forgeEffect: {
        kind: 'boost_affix_group',
        descriptionKey: 'gems.sinh_mach.forge',
        targetTags: ['maxHp', 'hpRegenPerSecond'],
      },
      socketModifiers: [
        {
          id: 'gem_sinh_mach_regen',
          sourceId: 'gem_sinh_mach',
          sourceType: 'equipment',
          stat: 'hpRegenPerSecond',
          flat: 4,
        },
      ],
    })
    expect(gemDef.gemId).toBe('gem_sinh_mach')

    const merchantEntry: MerchantCatalogEntry = merchantCatalogEntrySchema.parse({
      entryId: 'shop_novice_sword',
      templateId: 'iron_jian',
      nameKey: 'equipment.iron_jian.name',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'common',
      silverPrice: 120,
      baseModifiers: [],
    })
    expect(merchantEntry.silverPrice).toBe(120)
  })

  it('preserves M1 Save v1 roundtrip parity while validating optional M2 slices and anchor', () => {
    expect(M2_OPTIONAL_SAVE_SLICE_KEYS).toEqual(['progression', 'equipment'])

    const m1World = {
      currentZoneId: 'zone_starter_courtyard',
      position: { x: 875, y: 645 },
      facing: 'south',
      unlockedZoneIds: ['zone_starter_courtyard'],
      unlockedRelayStationIds: [],
      storyFlags: {},
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    expect(worldSliceSchema.parse(m1World)).toEqual(m1World)

    const progression: ProgressionSlice = progressionSliceSchema.parse({
      equippedHeartMethods: {
        cultivationId: 'cultivation_vo_mon_basic',
        professionId: null,
      },
      ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic'],
      ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
      ownedProfessionHeartMethodIds: [],
      combatTechniqueProgress: { vo_mon_basic_kit: { level: 1, nodeLevels: {} } },
      professionTechniqueProgress: {},
      unlockedPassiveIds: [],
      equippedPassiveIds: [],
      lastProfessionSwitchWeekBucket: -1,
      completedHiddenBodyRealms: [],
      bodyChapters: {
        refinementTier: 0,
        unlockedMeridianIds: [],
        nineTurnsSteps: 0,
        fiveOrgansProgress: {},
        quanTheEnabled: false,
        quanTheProgress: 0,
        hiddenExtremeProgress: {},
      },
      nguCanTrainingDaily: { utcDayBucket: 0, successesToday: 0 },
      selectedTalentIds: [],
      pendingBreakthroughTalentChoices: [],
      ordinaryAptitudeStarterSeedRolled: false,
      breakthroughHistory: {},
    })

    // Rejects unlocked-passive violation and duplicate talent IDs.
    expect(
      progressionSliceSchema.safeParse({
        ...progression,
        equippedPassiveIds: ['passive_not_unlocked'],
      }).success,
    ).toBe(false)
    expect(
      progressionSliceSchema.safeParse({
        ...progression,
        selectedTalentIds: ['t1', 't1'],
      }).success,
    ).toBe(false)

    const equipment: EquipmentSlice = equipmentSliceSchema.parse({
      silver: 100,
      slotEnhanceLevels: {
        weapon: 0,
        helmet: 0,
        armor: 0,
        boots: 0,
        ring: 0,
        necklace: 0,
        mount: 0,
      },
      equipped: {},
      bag: [],
      overflowQueue: [],
      materials: {},
      ownedGems: {},
    })

    const sampleHelmet = {
      instanceId: 'eq_dup',
      templateId: 'cloth_cap',
      nameKey: 'equipment.cloth_cap.name',
      slotId: 'helmet' as const,
      tierIndex: 0,
      rarity: 'common' as const,
      baseModifiers: [],
      subAffixes: [],
      isSetPieceProtected: false,
      origin: 'merchant' as const,
    }
    expect(
      equipmentSliceSchema.safeParse({
        ...equipment,
        equipped: { weapon: sampleHelmet },
      }).success,
    ).toBe(false)
    expect(
      equipmentSliceSchema.safeParse({
        ...equipment,
        bag: [sampleHelmet, sampleHelmet],
      }).success,
    ).toBe(false)

    expect(
      saveV1SlicesBundleSchema.safeParse({
        clock: { lastSavedWallMs: 0, lastSettledAtMs: 0, totalPlaySeconds: 0 },
        player: {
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
          spritePackId: 'vo_mon_nam_ba026',
        },
        world: {
          ...m1World,
          savedOverworldAnchor: { zoneId: 'zone_starter_courtyard', position: { x: 875, y: 645 }, facing: 'south' },
        },
        combat: {
          equippedCombatKitId: 'vo_mon_basic_kit',
          skillLevels: { vo_mon_tam_bo_quyen: 1 },
          autoCombatEnabled: false,
          autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
          lastHpRatio: 1,
          lastMpRatio: 1,
        },
        progression,
        equipment,
      }).success,
    ).toBe(true)
  })
})
