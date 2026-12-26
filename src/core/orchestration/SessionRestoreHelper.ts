import { worldEnemyKills } from '../contracts/saveSlices'
import { inferLegacyRankTrialClearance } from '../sect/sectLifecycleHelpers'
// Pure initial-slice creation and Save v1 M1/M2/M3/M4 restore parsing for SessionCoordinator.

import type { z } from 'zod'
import { DEFAULT_ORIGIN_ID, getOriginStarterKit } from '../../data/character/originsCatalog'
import { OUTFIT_GACHA_CATALOG, OUTFITS_BY_ID } from '../../data/cosmetics/outfitGachaCatalog'
import { DU_TIEN_DAO_ZONE_DEF, DU_TIEN_DAO_ZONE_ID } from '../../data/maps/duTienDaoZoneManifest'
import { VO_MON_BASE_INSIGHT_PER_SECOND, VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { DEFAULT_HERO_SPRITE_PACK_ID } from '../character/CharacterCreationSystem'
import {
  bodyChaptersV3StateSchema,
  createInitialBodyChaptersV3State,
  normalizeBodyChaptersV3State,
} from '../body/BodyMeridiansV3'
import { createInitialDuongThanhState, duongThanhStateSchema } from '../duong-thanh/DuongThanhSystem'
import { createInitialResourcePoolsState, resourcePoolsV3StateSchema } from '../economy/ResourcePoolsV3'
import { createInitialEquipmentV3State, equipmentV3StateSchema } from '../equipment/EquipmentV3Module'
import { createInitialSixArtsHomesteadState, sixArtsHomesteadStateSchema } from '../homestead/HomesteadSystem'
import { createInitialMingJiState, mingJiPersistedStateSchema } from '../mingji/MingJiSystem'
import { computeSelfCultivatedBaseStats, resolveAutomaticRealmTitle } from '../stats/SelfCultivatedStats'
import { createInitialUnitStatsLayer0State, unitStatsLayer0StateSchema } from '../stats/UnitStatsModule'
import {
  createInitialXinfaPersistedState,
  DEFAULT_STARTER_BASIC_SKILL_ID,
  normalizeLegacyXinfaRaw,
  xinfaPersistedStateSchema,
} from '../xinfa/XinfaContracts'
import { clampValidatedDeckAndNodes, syncValidatedCastCounts } from '../xinfa/XinfaModule'
import {
  cleanLegacyPre2BDungeonRewardPayload,
  cleanLegacyPre2BProfessionEconomyPayload,
  equipmentSliceSchema,
} from '../contracts/equipment'
import { createDefaultJianghuProfile } from '../contracts/jianghu'
import { dungeonRewardSliceSchema } from '../contracts/dungeonReward'
import {
  createDefaultMultiplayerSlice,
  multiplayerSliceSchema,
} from '../contracts/multiplayer'
import { natalWeaponSliceSchema } from '../contracts/natalWeapon'
import { professionEconomySliceSchema } from '../contracts/professionEconomy'
import { progressionSliceSchema } from '../contracts/progression'
import {
  clockSliceSchema,
  combatSliceSchema,
  playerSliceSchema,
  worldSliceSchema,
  type SaveV1SlicesBundle,
} from '../contracts/saveSlices'
import { sectSliceSchema } from '../contracts/sect'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { DEFAULT_STARTER_OUTFIT_ID, wuxiaContentSliceSchema } from '../contracts/wuxiaContent'

const ALLOWLISTED_HERO_SPRITE_PACK_IDS: ReadonlySet<string> = new Set<string>([
  DEFAULT_HERO_SPRITE_PACK_ID,
  ...OUTFIT_GACHA_CATALOG.map((o) => o.spritePackId),
])

export function resolveRestoredHeroSpritePackId(
  rawPlayer: unknown,
  wuxiaContent?: {
    readonly cosmeticGacha?: {
      readonly equippedOutfitId?: string | null
      readonly ownedOutfitIds?: readonly string[]
    }
  },
): string {
  const rawSprite =
    rawPlayer && typeof rawPlayer === 'object' && typeof (rawPlayer as { spritePackId?: unknown }).spritePackId === 'string'
      ? (rawPlayer as { spritePackId: string }).spritePackId
      : DEFAULT_HERO_SPRITE_PACK_ID
  const equippedId = wuxiaContent?.cosmeticGacha?.equippedOutfitId ?? null
  const isNonStarterEquipped =
    Boolean(equippedId) &&
    equippedId !== DEFAULT_STARTER_OUTFIT_ID &&
    equippedId !== 'outfit_vo_mon_nu_default' &&
    Boolean(wuxiaContent?.cosmeticGacha?.ownedOutfitIds?.includes(equippedId!))
  if (isNonStarterEquipped && equippedId) {
    const entry = OUTFITS_BY_ID.get(equippedId)
    if (
      entry &&
      ALLOWLISTED_HERO_SPRITE_PACK_IDS.has(entry.spritePackId) &&
      (rawSprite === entry.spritePackId || rawSprite === DEFAULT_HERO_SPRITE_PACK_ID)
    ) {
      return entry.spritePackId
    }
  }
  return DEFAULT_HERO_SPRITE_PACK_ID
}
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultDungeonRewardSlice } from '../dungeon/DungeonSystem'
import { parseSaveEnvelopeV1 } from '../foundation/saveContracts'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultNatalWeaponSlice } from '../natal-weapon/NatalWeaponSystem'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultMartialSectId, type MartialSectRegistry } from '../sect/MartialSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { DEFAULT_WORLD_DAY_COUNT, DEFAULT_WORLD_TIME_OF_DAY_01 } from '../world/WorldClock'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import type { WorldZoneDef } from '../world/WorldMapContract'

export function createInitialSessionSlices(
  nowMs: number,
  zone: WorldZoneDef,
): Required<SaveV1SlicesBundle> {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const skillLevels: Record<string, number> = {
    [DEFAULT_STARTER_BASIC_SKILL_ID]: 1,
  }

  return {
    clock: {
      lastSavedWallMs: safeNow,
      lastSettledAtMs: safeNow,
      totalPlaySeconds: 0,
      worldTimeOfDay01: DEFAULT_WORLD_TIME_OF_DAY_01,
      worldDayCount: DEFAULT_WORLD_DAY_COUNT,
    },
    player: {
      originId: 'vo_gia',
      realmId: 'postnatal',
      sectId: createDefaultMartialSectId(),
      baseStats: { ...DEFAULT_FIVE_BASE_STATS },
      insightCurrent: 0,
      totalInsightGained: 0,
      combatExp: 0,
      professionExp: 0,
      chuThienRemainderSeconds: 0,
      insightPerSecondBase: VO_MON_BASE_INSIGHT_PER_SECOND,
      staminaCurrent: 480,
      staminaMax: 480,
      staminaLastRefillMs: safeNow,
      spritePackId: DEFAULT_HERO_SPRITE_PACK_ID,
      realmRecalibratedV35: true,
      jianghu: createDefaultJianghuProfile(),
    },
    world: {
      currentZoneId: zone.id,
      position: { ...zone.safeSpawn },
      facing: 'south',
      unlockedZoneIds: [zone.id],
      unlockedRelayStationIds: [],
      storyFlags: {},
      defeatedSpawns: {},
      spawnKillCounts: {},
    },
    combat: {
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      skillLevels,
      autoCombatEnabled: false,
      autoCombatModeV2: true,
      autoCastBySlot: { auto: true, special: true, agile: false, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 1,
    },
    progression: createDefaultProgressionSlice(),
    equipment: createDefaultEquipmentSlice(),
    sect: createDefaultSectSlice(),
    natalWeapon: createDefaultNatalWeaponSlice(),
    professionEconomy: createDefaultProfessionEconomySlice(safeNow),
    wuxiaContent: createDefaultWuxiaContentSlice(safeNow),
    dungeonReward: createDefaultDungeonRewardSlice(safeNow),
    multiplayer: createDefaultMultiplayerSlice(),
    unitStatsV3: createInitialUnitStatsLayer0State(),
    resourcePools: createInitialResourcePoolsState(safeNow, 0),
    bodyChaptersV3: createInitialBodyChaptersV3State(),
    equipmentV3: createInitialEquipmentV3State(),
    xinfaV3: createInitialXinfaPersistedState(DEFAULT_STARTER_BASIC_SKILL_ID),
    duongThanh: createInitialDuongThanhState(safeNow),
    sixArtsHomestead: createInitialSixArtsHomesteadState(safeNow),
    mingJi: createInitialMingJiState(),
  }
}

function parseOptionalSlice<T>(
  raw: Record<string, unknown>,
  key: string,
  schema: z.ZodType<T>,
  errors: string[],
  fallback: () => T,
): T {
  const value = raw[key]
  if (value === undefined) return fallback()
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    errors.push(...parsed.error.issues.map((i) => `${key}.${i.path.join('.')}: ${i.message}`))
    return fallback()
  }
  return structuredClone(parsed.data)
}

export function normalizeProgressionSliceRaw(rawProgression: unknown): unknown {
  if (!rawProgression || typeof rawProgression !== 'object' || Array.isArray(rawProgression)) {
    return rawProgression
  }
  const rest = Object.fromEntries(
    Object.entries(rawProgression as Record<string, unknown>).filter(([k]) => k !== 'daCauQuyen'),
  )
  return {
    ...rest,
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
  }
}

function parseCleanedOptionalSlice<T>(
  rawValue: unknown,
  key: string,
  schema: z.ZodType<T>,
  cleanLegacy: (v: unknown) => unknown,
  errors: string[],
  fallback: () => T,
): T {
  const cleaned = rawValue !== undefined && !schema.safeParse(rawValue).success ? cleanLegacy(rawValue) : rawValue
  return parseOptionalSlice({ [key]: cleaned }, key, schema, errors, fallback)
}

function parseCleanBreakEquipment(rawEquipment: unknown): {
  readonly equipment: ReturnType<typeof createDefaultEquipmentSlice>
  readonly equipmentResetToDefault: boolean
} {
  if (rawEquipment === undefined) {
    return { equipment: createDefaultEquipmentSlice(), equipmentResetToDefault: false }
  }
  const eqRes = equipmentSliceSchema.safeParse(rawEquipment)
  if (eqRes.success) {
    return { equipment: structuredClone(eqRes.data), equipmentResetToDefault: false }
  }
  return { equipment: createDefaultEquipmentSlice(), equipmentResetToDefault: true }
}

function parseCleanBreakEquipmentV3(
  rawEquipmentV3: unknown,
  equipmentResetToDefault: boolean,
): ReturnType<typeof createInitialEquipmentV3State> {
  if (equipmentResetToDefault || rawEquipmentV3 === undefined) {
    return createInitialEquipmentV3State()
  }
  const v3Res = equipmentV3StateSchema.safeParse(rawEquipmentV3)
  return v3Res.success ? structuredClone(v3Res.data) : createInitialEquipmentV3State()
}

function parseAllSaveSlices(
  raw: Record<string, unknown>,
): { readonly ok: boolean; readonly slices?: Required<SaveV1SlicesBundle>; readonly errors: readonly string[] } {
  const cRes = clockSliceSchema.safeParse(raw.clock)
  const pRes = playerSliceSchema.safeParse(raw.player)
  const wRes = worldSliceSchema.safeParse(raw.world)
  const cbRes = combatSliceSchema.safeParse(raw.combat)

  const errors: string[] = []
  if (!cRes.success) errors.push(...cRes.error.issues.map((i) => `clock.${i.path.join('.')}: ${i.message}`))
  if (!pRes.success) errors.push(...pRes.error.issues.map((i) => `player.${i.path.join('.')}: ${i.message}`))
  if (!wRes.success) errors.push(...wRes.error.issues.map((i) => `world.${i.path.join('.')}: ${i.message}`))
  if (!cbRes.success) errors.push(...cbRes.error.issues.map((i) => `combat.${i.path.join('.')}: ${i.message}`))
  const fallbackNowMs = cRes.success ? cRes.data.lastSavedWallMs : 0
  const progression = parseOptionalSlice(
    { progression: normalizeProgressionSliceRaw(raw.progression) },
    'progression',
    progressionSliceSchema,
    errors,
    createDefaultProgressionSlice,
  )
  const { equipment, equipmentResetToDefault } = parseCleanBreakEquipment(raw.equipment)
  const sect = parseOptionalSlice(raw, 'sect', sectSliceSchema, errors, createDefaultSectSlice)
  const natalWeapon = parseOptionalSlice(raw, 'natalWeapon', natalWeaponSliceSchema, errors, createDefaultNatalWeaponSlice)
  const professionEconomy = parseCleanedOptionalSlice(
    raw.professionEconomy,
    'professionEconomy',
    professionEconomySliceSchema,
    cleanLegacyPre2BProfessionEconomyPayload,
    errors,
    () => createDefaultProfessionEconomySlice(fallbackNowMs),
  )
  const wuxiaContent = parseOptionalSlice(
    raw,
    'wuxiaContent',
    wuxiaContentSliceSchema,
    errors,
    () => createDefaultWuxiaContentSlice(fallbackNowMs),
  )
  if (pRes.success) {
    pRes.data.spritePackId = resolveRestoredHeroSpritePackId(raw.player, wuxiaContent)
  }
  const dungeonReward = parseCleanedOptionalSlice(
    raw.dungeonReward,
    'dungeonReward',
    dungeonRewardSliceSchema,
    cleanLegacyPre2BDungeonRewardPayload,
    errors,
    () => createDefaultDungeonRewardSlice(fallbackNowMs),
  )
  const multiplayer = parseOptionalSlice(
    raw,
    'multiplayer',
    multiplayerSliceSchema,
    errors,
    () => ({
      preferredShardId: null,
      activeConvoy: null,
      stolenContrabandSilver: 0,
      wantedBountySilver: 0,
      prisonDebuffUntilMs: 0,
      duelWins: 0,
      duelCooldownUntilMs: 0,
      coopClears: 0,
      satKhiDecayAccumSec: 0,
      worldChatHistory: [],
      activeDuel: null,
      activeCoop: null,
    }),
  )
  const unitStatsV3 = parseOptionalSlice(
    raw,
    'unitStatsV3',
    unitStatsLayer0StateSchema,
    errors,
    createInitialUnitStatsLayer0State,
  )
  const bodyChaptersV3 = normalizeBodyChaptersV3State(
    parseOptionalSlice(
      raw,
      'bodyChaptersV3',
      bodyChaptersV3StateSchema,
      errors,
      createInitialBodyChaptersV3State,
    ),
  )
  const equipmentV3 = parseCleanBreakEquipmentV3(raw.equipmentV3, equipmentResetToDefault)
  const originBasicSkillId = getOriginStarterKit(
    pRes.success ? pRes.data.originId : DEFAULT_ORIGIN_ID,
  ).autoSkillId
  const normalizedXinfaRaw =
    raw.xinfaV3 !== undefined
      ? normalizeLegacyXinfaRaw(raw.xinfaV3, XINFA_SCROLLS_BY_ID, originBasicSkillId)
      : undefined
  const xinfaV3 = parseOptionalSlice(
    { xinfaV3: normalizedXinfaRaw },
    'xinfaV3',
    xinfaPersistedStateSchema,
    errors,
    () => createInitialXinfaPersistedState(originBasicSkillId),
  )
  clampValidatedDeckAndNodes(xinfaV3)
  syncValidatedCastCounts(xinfaV3)
  const resourcePools = parseOptionalSlice(
    raw,
    'resourcePools',
    resourcePoolsV3StateSchema,
    errors,
    () =>
      createInitialResourcePoolsState(
        fallbackNowMs,
        computeSelfCultivatedBaseStats(unitStatsV3, bodyChaptersV3, xinfaV3).genGu,
      ),
  )
  const duongThanh = parseOptionalSlice(
    raw,
    'duongThanh',
    duongThanhStateSchema,
    errors,
    () => createInitialDuongThanhState(fallbackNowMs),
  )
  const sixArtsHomestead = parseOptionalSlice(
    raw,
    'sixArtsHomestead',
    sixArtsHomesteadStateSchema,
    errors,
    () => createInitialSixArtsHomesteadState(fallbackNowMs),
  )
  const mingJi = parseOptionalSlice(
    raw,
    'mingJi',
    mingJiPersistedStateSchema,
    errors,
    createInitialMingJiState,
  )

  if (errors.length > 0 || !cRes.success || !pRes.success || !wRes.success || !cbRes.success) {
    return { ok: false, errors }
  }
  const cleanSkillLevels = Object.fromEntries(
    Object.entries(cbRes.data.skillLevels).filter(([skillId]) => !skillId.startsWith('skill_starter_')),
  )
  const prevCastBySlot = cbRes.data.autoCastBySlot
  const combatData = {
    ...cbRes.data,
    skillLevels: cleanSkillLevels,
    autoCombatEnabled: false,
    autoCombatModeV2: true,
    autoCastBySlot: {
      auto: prevCastBySlot?.auto !== false,
      special: prevCastBySlot?.special !== false,
      agile: prevCastBySlot?.agile === true,
      ultimate: prevCastBySlot?.ultimate !== false,
    },
  }
  return {
    ok: true,
    errors: [],
    slices: {
      clock: cRes.data,
      player: pRes.data,
      world: {
        ...wRes.data,
        enemyKillsTotal: Math.max(worldEnemyKills(wRes.data), natalWeapon?.telemetry.killsTotal ?? 0),
      },
      combat: combatData,
      progression,
      equipment,
      sect,
      natalWeapon,
      professionEconomy,
      wuxiaContent,
      dungeonReward,
      multiplayer,
      unitStatsV3,
      resourcePools,
      bodyChaptersV3,
      equipmentV3,
      xinfaV3,
      duongThanh,
      sixArtsHomestead,
      mingJi,
    },
  }
}

function validateRestoredSectAndCrossInvariants(
  slices: Required<SaveV1SlicesBundle>,
  sectRegistry: MartialSectRegistry,
): string | null {
  for (const [entryId, rawState] of Object.entries(slices.sect.sectStateById)) {
    const mod = sectRegistry.get(entryId)
    if (!mod) return `sect.sectStateById.${entryId}: unregistered sectId`
    const modRes = mod.validatePersistedState(rawState)
    if (!modRes.ok || !modRes.value) return modRes.errors[0] ?? `sect.sectStateById.${entryId}: invalid`
    const validated = modRes.value as Record<string, unknown>
    if (slices.sect.activeSectId === entryId) {
      inferLegacyRankTrialClearance(mod, rawState, validated, slices.sect.rankId)
    }
    slices.sect.sectStateById[entryId] = validated
  }
  if (!slices.progression.ownedCombatHeartMethodIds.includes(slices.combat.equippedCombatKitId)) {
    return 'combat.equippedCombatKitId not owned in progression'
  }
  const activePlayerSect = slices.player.sectId
  if (activePlayerSect !== slices.sect.activeSectId) {
    return 'player.sectId diverges from sect.activeSectId'
  }
  if (slices.sect.lockedSectHeartMethodIds.includes(slices.progression.equippedHeartMethods.cultivationId)) {
    return 'progression.equippedHeartMethods.cultivationId is locked by sect betrayal'
  }
  if (slices.sect.lockedSectHeartMethodIds.includes(slices.combat.equippedCombatKitId)) {
    return 'combat.equippedCombatKitId is locked by sect betrayal'
  }
  if (slices.progression.equippedPassiveIds.some((pid) => slices.sect.lockedSectPassiveIds.includes(pid))) {
    return 'progression.equippedPassiveIds contains locked sect passive'
  }
  return null
}

function reconcileSingleSilverAndRealmProgress(slices: Required<SaveV1SlicesBundle>): void {
  const eqSilver = Number.isFinite(slices.equipment.silver) ? Math.max(0, Math.round(slices.equipment.silver)) : 0
  slices.equipment.silver = eqSilver
  slices.unitStatsV3.silverBalance = eqSilver

  slices.progression.bodyChapters.quanTheEnabled = false
  slices.bodyChaptersV3.quanTheRate = 0

  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) {
    // Discarded dungeon instances cannot be resumed; settle their penalty-free defeat here.
    if (slices.combat.lastHpRatio === 0) {
      slices.combat.lastHpRatio = 0.3
      slices.combat.lastMpRatio = 0.3
    }
    slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    slices.world.position = {
      x: DU_TIEN_DAO_ZONE_DEF.safeSpawn.x,
      y: DU_TIEN_DAO_ZONE_DEF.safeSpawn.y,
    }
    if (slices.dungeonReward) {
      slices.dungeonReward.activeDungeonId = null
    }
  }

  if (
    slices.unitStatsV3.realmInsightAccumulated === 0 &&
    slices.player.realmId === 'postnatal' &&
    slices.player.totalInsightGained > 0 &&
    slices.unitStatsV3.layer === 1
  ) {
    slices.unitStatsV3.realmInsightAccumulated = Math.floor(slices.player.totalInsightGained)
  }

  // One-time v3.5 Realm recalibration for legacy saves without realmRecalibratedV35 (preserves claimed achievements).
  if (!slices.player.realmRecalibratedV35) {
    const recalibrated = resolveAutomaticRealmTitle(
      slices.unitStatsV3,
      slices.bodyChaptersV3,
      slices.xinfaV3,
      'postnatal',
    )
    slices.player.realmId = recalibrated
    slices.unitStatsV3.realmId = recalibrated
    slices.player.realmRecalibratedV35 = true
  }
}

export function parseAndValidateRestoreBundle(
  rawEnvelope: unknown,
  sectRegistry: MartialSectRegistry = createDefaultMartialSectRegistry(),
): { readonly ok: boolean; readonly slices?: Required<SaveV1SlicesBundle>; readonly errors: readonly string[] } {
  const envRes = parseSaveEnvelopeV1(rawEnvelope)
  if (!envRes.ok || !envRes.value) {
    return { ok: false, errors: envRes.errors }
  }
  const parsed = parseAllSaveSlices(envRes.value.slices as unknown as Record<string, unknown>)
  if (!parsed.ok || !parsed.slices) {
    return { ok: false, errors: parsed.errors }
  }
  const crossError = validateRestoredSectAndCrossInvariants(parsed.slices, sectRegistry)
  if (crossError) {
    return { ok: false, errors: [crossError] }
  }
  reconcileSingleSilverAndRealmProgress(parsed.slices)
  return { ok: true, slices: structuredClone(parsed.slices), errors: [] }
}

export interface BootStorageLoadOutcome {
  readonly kind: 'empty' | 'valid' | 'corrupt'
  readonly rawEnvelope?: unknown
}

export function readAndQuarantineBootStorage(storage?: {
  loadRaw(): unknown | null
  loadEnvelope?(): { readonly ok: boolean; readonly raw: unknown | null; readonly error?: string }
  quarantineRawSave?(rawTextOverride?: string | null): boolean
}): BootStorageLoadOutcome {
  if (!storage) return { kind: 'empty' }
  if (storage.loadEnvelope) {
    const envRes = storage.loadEnvelope()
    if (!envRes.ok) {
      storage.quarantineRawSave?.()
      return { kind: 'corrupt' }
    }
    if (envRes.raw === null) return { kind: 'empty' }
    return { kind: 'valid', rawEnvelope: envRes.raw }
  }
  const raw = storage.loadRaw() ?? null
  return raw === null ? { kind: 'empty' } : { kind: 'valid', rawEnvelope: raw }
}

export function quarantineInvalidEnvelope(
  storage: { quarantineRawSave?(rawTextOverride?: string | null): boolean } | undefined,
  rawEnvelope: unknown,
): void {
  if (!storage?.quarantineRawSave) return
  const rawText = typeof rawEnvelope === 'string' ? rawEnvelope : JSON.stringify(rawEnvelope)
  storage.quarantineRawSave(rawText)
}
