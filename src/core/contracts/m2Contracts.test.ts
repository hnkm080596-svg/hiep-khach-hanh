// Unit tests validating M2 Phase 1 Zod contracts, Save v3 schemas,
// Breakthrough Arena bounds, Equipment Huong 2B schemas, and Progression schemas.

import { describe, expect, it } from 'vitest'
import { VO_MON_BASIC_SKILLS } from '../../data/martial-arts/voMonBasicKit'
import {
  overworldAnchorSchema,
  type OverworldAnchor,
} from './breakthrough'
import {
  EQUIPMENT_BAG_HARD_CAP,
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_ORIGINS,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_RARITIES,
  EQUIPMENT_SLOT_IDS,
  EQUIPMENT_SLOTS_PER_PAGE,
  EQUIPMENT_TIER_ORIGINS,
  MATERIAL_BAG_SLOT_CAPACITY,
  MAX_BAG_PAGES,
  MAX_SLOT_ENHANCE_LEVEL,
  SOCKETABLE_COMBAT_SLOTS,
  STORAGE_SLOTS_PER_PAGE,
  equipmentItemInstanceSchema,
  equipmentSliceSchema,
  merchantCatalogEntrySchema,
  type EquipmentItemInstance,
  type EquipmentOrigin,
  type EquipmentRarity,
  type EquipmentSlice,
  type EquipmentSlotId,
  type MerchantCatalogEntry,
  type SocketableSlotId,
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
import { DEFAULT_HERO_SPRITE_PACK_ID } from '../character/CharacterCreationSystem'
import { M2_OPTIONAL_SAVE_SLICE_KEYS, playerSliceSchema, saveV1SlicesBundleSchema, worldSliceSchema } from './saveSlices'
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

  it('validates OverworldAnchor coordinates cleanly', () => {
    const anchor: OverworldAnchor = overworldAnchorSchema.parse({
      zoneId: 'zone_starter_courtyard',
      position: { x: 875, y: 645 },
      facing: 'south',
    })
    expect(anchor.zoneId).toBe('zone_starter_courtyard')
  })

  it('validates 7 Equipment slots, Huong 2B Tier/Blueprint/Mineral fields, Bag caps, and Merchant entries', () => {
    const slotId: EquipmentSlotId = EQUIPMENT_SLOT_IDS[6]
    const socketSlot: SocketableSlotId = SOCKETABLE_COMBAT_SLOTS[0]
    const rarity: EquipmentRarity = EQUIPMENT_RARITIES[2]
    const origin: EquipmentOrigin = EQUIPMENT_ORIGINS[0]

    expect(slotId).toBe('mount')
    expect(socketSlot).toBe('weapon')
    expect(rarity).toBe('rare')
    expect(origin).toBe('crafted')
    expect(EQUIPMENT_TIER_ORIGINS).toContain('masterwork_blueprint')
    expect(EQUIPMENT_BAG_SOFT_CAP).toBe(40)
    expect(EQUIPMENT_SLOTS_PER_PAGE).toBe(40)
    expect(STORAGE_SLOTS_PER_PAGE).toBe(70)
    expect(MATERIAL_BAG_SLOT_CAPACITY).toBe(70)
    expect(MAX_BAG_PAGES).toBe(4)
    expect(EQUIPMENT_BAG_HARD_CAP).toBe(500)
    expect(EQUIPMENT_OVERFLOW_CAP).toBe(20)
    expect(MAX_SLOT_ENHANCE_LEVEL).toBe(20)

    const validSword: EquipmentItemInstance = equipmentItemInstanceSchema.parse({
      instanceId: 'eq_001',
      templateId: 'mw_thanh_suong_kiem_t1',
      nameKey: 'equipment.items.mw_thanh_suong_kiem_t1.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 1,
      rarity: 'rare',
      tierOrigin: 'masterwork_blueprint',
      blueprintId: 'bp_mw_thanh_suong_kiem',
      blueprintPassiveId: 'khinh_kiem_xuyen_hu',
      infusedMineralId: 'han_thiet',
      baseRollFactor: 1,
      baseModifiers: [],
      subAffixes: [],
      origin: 'crafted',
    })
    expect(validSword.slotId).toBe('weapon')
    expect(validSword.blueprintPassiveId).toBe('khinh_kiem_xuyen_hu')

    // Rejects removed legacy fields (setId, socketedGemId, isSetPieceProtected, durability).
    expect(
      equipmentItemInstanceSchema.safeParse({
        ...validSword,
        setId: 'kinh_phong',
      }).success,
    ).toBe(false)
    expect(
      equipmentItemInstanceSchema.safeParse({
        ...validSword,
        socketedGemId: 'pha_quan',
      }).success,
    ).toBe(false)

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
    })
    expect(equipment.unlockedBagPages).toBe(1)
    expect(equipment.unlockedStoragePages).toBe(1)

    const sampleHelmet = {
      instanceId: 'eq_dup',
      templateId: 'cloth_cap',
      nameKey: 'equipment.cloth_cap.name',
      slotId: 'helmet' as const,
      tierIndex: 0,
      rarity: 'common' as const,
      baseModifiers: [],
      subAffixes: [],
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

    const parsedPlayer = playerSliceSchema.parse({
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
    })
    expect(parsedPlayer.spritePackId).toBe(DEFAULT_HERO_SPRITE_PACK_ID)

    expect(
      saveV1SlicesBundleSchema.safeParse({
        clock: { lastSavedWallMs: 0, lastSettledAtMs: 0, totalPlaySeconds: 0 },
        player: parsedPlayer,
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
