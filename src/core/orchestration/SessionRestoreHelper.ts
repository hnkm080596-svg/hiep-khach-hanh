// Pure initial-slice creation and Save v1 M1/M2/M3/M4 restore parsing for SessionCoordinator.

import type { z } from 'zod'
import { VO_MON_BASE_INSIGHT_PER_SECOND, VO_MON_BASIC_KIT_ID, VO_MON_BASIC_SKILLS } from '../../data/martial-arts/voMonBasicKit'
import { equipmentSliceSchema } from '../contracts/equipment'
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
import { wuxiaContentSliceSchema } from '../contracts/wuxiaContent'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultDungeonRewardSlice } from '../dungeon/DungeonSystem'
import { parseSaveEnvelopeV1 } from '../foundation/saveContracts'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultNatalWeaponSlice } from '../natal-weapon/NatalWeaponSystem'
import { getMaxPassiveSlotsForRealm } from '../nodes/NodeSystem'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultMartialSectId, type MartialSectRegistry } from '../sect/MartialSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import type { WorldZoneDef } from '../world/WorldMapContract'

export function createInitialSessionSlices(
  nowMs: number,
  zone: WorldZoneDef,
): Required<SaveV1SlicesBundle> {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const skillLevels: Record<string, number> = {}
  for (const s of VO_MON_BASIC_SKILLS) skillLevels[s.skillId] = 1

  return {
    clock: { lastSavedWallMs: safeNow, lastSettledAtMs: safeNow, totalPlaySeconds: 0 },
    player: {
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
      spritePackId: 'vo_mon_nam_ba026',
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
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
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
  const progression = parseOptionalSlice(raw, 'progression', progressionSliceSchema, errors, createDefaultProgressionSlice)
  const equipment = parseOptionalSlice(raw, 'equipment', equipmentSliceSchema, errors, createDefaultEquipmentSlice)
  const sect = parseOptionalSlice(raw, 'sect', sectSliceSchema, errors, createDefaultSectSlice)
  const natalWeapon = parseOptionalSlice(raw, 'natalWeapon', natalWeaponSliceSchema, errors, createDefaultNatalWeaponSlice)
  const professionEconomy = parseOptionalSlice(
    raw,
    'professionEconomy',
    professionEconomySliceSchema,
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
  const dungeonReward = parseOptionalSlice(
    raw,
    'dungeonReward',
    dungeonRewardSliceSchema,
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

  if (errors.length > 0 || !cRes.success || !pRes.success || !wRes.success || !cbRes.success) {
    return { ok: false, errors }
  }
  return {
    ok: true,
    errors: [],
    slices: {
      clock: cRes.data,
      player: pRes.data,
      world: wRes.data,
      combat: cbRes.data,
      progression,
      equipment,
      sect,
      natalWeapon,
      professionEconomy,
      wuxiaContent,
      dungeonReward,
      multiplayer,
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
    slices.sect.sectStateById[entryId] = modRes.value as Record<string, unknown>
  }
  if (slices.progression.equippedPassiveIds.length > getMaxPassiveSlotsForRealm(slices.player.realmId)) {
    return 'progression.equippedPassiveIds exceeds realm cap'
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
  return { ok: true, slices: structuredClone(parsed.slices), errors: [] }
}
