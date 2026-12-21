// Save v1 coordinator registering domain slice validators (incl. M2 progression & equipment),
// enforcing Zod boundaries, cross-slice invariants, structuredClone detachment, and M1 backward parity.

import {
  cleanLegacyPre2BDungeonRewardPayload,
  cleanLegacyPre2BProfessionEconomyPayload,
  isLegacyPre2BEquipmentPayload,
  isLegacyPre2BEquipmentV3Payload,
} from '@/core/contracts/equipment'
import type { SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import { createInitialEquipmentV3State } from '@/core/equipment/EquipmentV3Module'
import {
  parseSaveEnvelopeV1,
  SAVE_SCHEMA_VERSION,
  type SaveEnvelopeV1,
  type SaveSliceRegistry,
  type SaveSliceValidator,
} from '@/core/foundation/saveContracts'
import { assertSaveEnvelopeV1Invariants, collectSaveCrossSliceErrors } from './invariants'
import { LocalSaveRepository } from './LocalSaveRepository'
import { clockSliceValidator, createDefaultClockSlice } from './slices/clockSlice'
import { combatSliceValidator, createDefaultCombatSlice } from './slices/combatSlice'
import { createDefaultEquipmentSlice, equipmentSliceValidator } from './slices/equipmentSlice'
import { createDefaultNatalWeaponSlice, natalWeaponSliceValidator } from './slices/natalWeaponSlice'
import { createDefaultPlayerSlice, playerSliceValidator } from './slices/playerSlice'
import {
  createDefaultProfessionEconomySlice,
  professionEconomySliceValidator,
} from './slices/professionEconomySlice'
import { createDefaultProgressionSlice, progressionSliceValidator } from './slices/progressionSlice'
import { createDefaultSectSlice, sectSliceValidator } from './slices/sectSlice'
import { createDefaultWorldSlice, worldSliceValidator } from './slices/worldSlice'
import { createDefaultWuxiaContentSlice, wuxiaContentSliceValidator } from './slices/wuxiaContentSlice'
import { createDefaultDungeonRewardSlice, dungeonRewardSliceValidator } from './slices/dungeonRewardSlice'
import { createDefaultMultiplayerSlice, multiplayerSliceValidator } from './slices/multiplayerSlice'
import { DEFAULT_ORIGIN_ID, getOriginStarterKit } from '@/data/character/originsCatalog'
import {
  normalizeProgressionSliceRaw,
  resolveRestoredHeroSpritePackId,
} from '@/core/orchestration/SessionRestoreHelper'
import type { UnitStatsLayer0State } from '@/core/stats/UnitStatsModule'
import { DEFAULT_STARTER_BASIC_SKILL_ID } from '@/core/xinfa/XinfaContracts'
import { V3_KERNEL_SLICE_VALIDATORS, validateXinfaV3Slice } from './slices/v3KernelSlices'

export interface SaveCoordinatorLoadResult {
  readonly ok: boolean
  readonly envelope?: SaveEnvelopeV1
  readonly slices?: SaveV1SlicesBundle
  readonly errors: readonly string[]
}

class DefaultSaveSliceRegistry implements SaveSliceRegistry {
  private readonly validators = new Map<string, SaveSliceValidator<unknown>>()

  register<T>(validator: SaveSliceValidator<T>): void {
    this.validators.set(validator.sliceKey, validator as SaveSliceValidator<unknown>)
  }

  get(sliceKey: string): SaveSliceValidator<unknown> | undefined {
    return this.validators.get(sliceKey)
  }

  listKeys(): readonly string[] {
    return [...this.validators.keys()]
  }
}

export function createDefaultSaveV1Slices(nowMs = 0): SaveV1SlicesBundle {
  return {
    clock: createDefaultClockSlice(nowMs),
    player: createDefaultPlayerSlice(nowMs),
    world: createDefaultWorldSlice(),
    combat: createDefaultCombatSlice(),
  }
}

export function createDefaultM2SaveV1Slices(nowMs = 0): SaveV1SlicesBundle & {
  progression: NonNullable<SaveV1SlicesBundle['progression']>
  equipment: NonNullable<SaveV1SlicesBundle['equipment']>
  sect: NonNullable<SaveV1SlicesBundle['sect']>
  natalWeapon: NonNullable<SaveV1SlicesBundle['natalWeapon']>
  professionEconomy: NonNullable<SaveV1SlicesBundle['professionEconomy']>
  wuxiaContent: NonNullable<SaveV1SlicesBundle['wuxiaContent']>
  dungeonReward: NonNullable<SaveV1SlicesBundle['dungeonReward']>
  multiplayer: NonNullable<SaveV1SlicesBundle['multiplayer']>
} {
  return {
    ...createDefaultSaveV1Slices(nowMs),
    progression: createDefaultProgressionSlice(),
    equipment: createDefaultEquipmentSlice(),
    sect: createDefaultSectSlice(),
    natalWeapon: createDefaultNatalWeaponSlice(),
    professionEconomy: createDefaultProfessionEconomySlice(nowMs),
    wuxiaContent: createDefaultWuxiaContentSlice(nowMs),
    dungeonReward: createDefaultDungeonRewardSlice(nowMs),
    multiplayer: createDefaultMultiplayerSlice(),
  }
}

function validateOptionalSliceEntry(
  key: string,
  rawVal: unknown,
  validator: SaveSliceValidator<unknown>,
  state: { equipmentReset: boolean },
): { readonly ok: boolean; readonly value?: unknown; readonly errors: readonly string[] } {
  const res = validator.validate(rawVal)
  if (res.ok) {
    if (key === 'equipmentV3' && state.equipmentReset) {
      return { ok: true, value: createInitialEquipmentV3State(), errors: [] }
    }
    return res
  }
  if (key === 'equipment' && isLegacyPre2BEquipmentPayload(rawVal)) {
    state.equipmentReset = true
    return { ok: true, value: createDefaultEquipmentSlice(), errors: [] }
  }
  if (key === 'equipmentV3' && (state.equipmentReset || isLegacyPre2BEquipmentV3Payload(rawVal))) {
    return { ok: true, value: createInitialEquipmentV3State(), errors: [] }
  }
  if (key === 'progression') {
    const cleaned = normalizeProgressionSliceRaw(rawVal)
    if (cleaned !== rawVal) return validator.validate(cleaned)
  }
  if (key === 'professionEconomy') {
    const cleaned = cleanLegacyPre2BProfessionEconomyPayload(rawVal)
    if (cleaned !== rawVal) return validator.validate(cleaned)
  }
  if (key === 'dungeonReward') {
    const cleaned = cleanLegacyPre2BDungeonRewardPayload(rawVal)
    if (cleaned !== rawVal) return validator.validate(cleaned)
  }
  return res
}

function validateXinfaSliceWithOrigin(
  rawVal: unknown,
  optionalOut: Record<string, unknown>,
  playerRes: { readonly ok: boolean; readonly value?: { readonly originId?: string } },
  errors: string[],
): void {
  const parsedEquipment = optionalOut.equipment as ReturnType<typeof createDefaultEquipmentSlice> | undefined
  const originBasicSkillId = parsedEquipment?.equipped.weapon
    ? getOriginStarterKit(playerRes.value?.originId ?? DEFAULT_ORIGIN_ID).autoSkillId
    : DEFAULT_STARTER_BASIC_SKILL_ID
  const xinfaRes = validateXinfaV3Slice(rawVal, originBasicSkillId)
  if (!xinfaRes.ok) errors.push(...xinfaRes.errors)
  else if (xinfaRes.value !== undefined) optionalOut.xinfaV3 = xinfaRes.value
}

function validateOptionalSlices(
  rawSlices: SaveV1SlicesBundle,
  playerRes: { readonly ok: boolean; readonly value?: { readonly originId?: string } },
  errors: string[],
): Record<string, unknown> {
  const optionalOut: Record<string, unknown> = {}
  const state = { equipmentReset: false }
  const optValidators = [
    ['progression', progressionSliceValidator],
    ['equipment', equipmentSliceValidator],
    ['sect', sectSliceValidator],
    ['natalWeapon', natalWeaponSliceValidator],
    ['professionEconomy', professionEconomySliceValidator],
    ['wuxiaContent', wuxiaContentSliceValidator],
    ['dungeonReward', dungeonRewardSliceValidator],
    ['multiplayer', multiplayerSliceValidator],
    ...V3_KERNEL_SLICE_VALIDATORS,
  ] as const
  for (const [key, validator] of optValidators) {
    const rawVal = rawSlices[key]
    if (rawVal === undefined) continue
    if (key === 'xinfaV3') {
      validateXinfaSliceWithOrigin(rawVal, optionalOut, playerRes, errors)
      continue
    }
    const res = validateOptionalSliceEntry(key, rawVal, validator as SaveSliceValidator<unknown>, state)
    if (!res.ok) errors.push(...res.errors)
    else if (res.value !== undefined) optionalOut[key] = res.value
  }
  if (state.equipmentReset && 'equipmentV3' in optionalOut) {
    optionalOut.equipmentV3 = createInitialEquipmentV3State()
  }
  return optionalOut
}

function reconcileValidatedSliceFields(
  rawSlices: SaveV1SlicesBundle,
  optionalOut: Record<string, unknown>,
  playerRes: { readonly ok: boolean; readonly value?: { spritePackId?: string } },
): void {
  if ('equipment' in optionalOut && 'unitStatsV3' in optionalOut) {
    const eq = optionalOut.equipment as ReturnType<typeof createDefaultEquipmentSlice>
    const stats = optionalOut.unitStatsV3 as UnitStatsLayer0State
    const eqSilver = Number.isFinite(eq.silver) ? Math.max(0, Math.round(eq.silver)) : 0
    eq.silver = eqSilver
    stats.silverBalance = eqSilver
  }
  if (playerRes.ok && playerRes.value) {
    playerRes.value.spritePackId = resolveRestoredHeroSpritePackId(
      rawSlices.player,
      optionalOut.wuxiaContent as SaveV1SlicesBundle['wuxiaContent'],
    )
  }
}

function validateSaveSlicesBundle(rawSlices: SaveV1SlicesBundle): {
  readonly ok: boolean
  readonly bundle?: SaveV1SlicesBundle
  readonly errors: readonly string[]
} {
  const clockRes = clockSliceValidator.validate(rawSlices.clock)
  const playerRes = playerSliceValidator.validate(rawSlices.player)
  const worldRes = worldSliceValidator.validate(rawSlices.world)
  const combatRes = combatSliceValidator.validate(rawSlices.combat)

  const errors: string[] = [
    ...clockRes.errors,
    ...playerRes.errors,
    ...worldRes.errors,
    ...combatRes.errors,
  ]
  const optionalOut = validateOptionalSlices(rawSlices, playerRes, errors)
  reconcileValidatedSliceFields(rawSlices, optionalOut, playerRes)

  if (errors.length > 0 || !clockRes.ok || !playerRes.ok || !worldRes.ok || !combatRes.ok) {
    return { ok: false, errors }
  }
  return {
    ok: true,
    errors: [],
    bundle: structuredClone({
      clock: clockRes.value!,
      player: playerRes.value!,
      world: worldRes.value!,
      combat: combatRes.value!,
      ...optionalOut,
    } as SaveV1SlicesBundle),
  }
}

export class SaveCoordinator {
  readonly registry: SaveSliceRegistry
  readonly repository: LocalSaveRepository

  constructor(repository: LocalSaveRepository = new LocalSaveRepository()) {
    this.repository = repository
    this.registry = new DefaultSaveSliceRegistry()
    this.registry.register(clockSliceValidator)
    this.registry.register(playerSliceValidator)
    this.registry.register(worldSliceValidator)
    this.registry.register(combatSliceValidator)
    this.registry.register(progressionSliceValidator)
    this.registry.register(equipmentSliceValidator)
    this.registry.register(sectSliceValidator)
    this.registry.register(natalWeaponSliceValidator)
    this.registry.register(professionEconomySliceValidator)
    this.registry.register(wuxiaContentSliceValidator)
    this.registry.register(dungeonRewardSliceValidator)
    this.registry.register(multiplayerSliceValidator)
    for (const [, validator] of V3_KERNEL_SLICE_VALIDATORS) {
      this.registry.register(validator as SaveSliceValidator<unknown>)
    }
  }

  serializeEnvelope(slices: SaveV1SlicesBundle, savedAtMs: number): SaveEnvelopeV1 {
    const safeSavedAtMs = Number.isFinite(savedAtMs) && savedAtMs >= 0 ? savedAtMs : 0
    const detached = structuredClone(slices)
    detached.clock.lastSavedWallMs = safeSavedAtMs

    const validated = validateSaveSlicesBundle(detached)
    if (!validated.ok || !validated.bundle) {
      throw new Error(`Cannot serialize invalid Save v1 slices: ${validated.errors.join('; ')}`)
    }

    const envelope: SaveEnvelopeV1 = {
      version: SAVE_SCHEMA_VERSION,
      savedAtMs: safeSavedAtMs,
      slices: validated.bundle,
    }
    assertSaveEnvelopeV1Invariants(envelope)
    return structuredClone(envelope)
  }

  saveSlices(slices: SaveV1SlicesBundle, savedAtMs: number): SaveEnvelopeV1 {
    if (this.repository.isQuarantineLocked()) {
      throw new Error('SaveCoordinator.saveSlices refused: corrupt local save is quarantined')
    }
    const envelope = this.serializeEnvelope(slices, savedAtMs)
    this.repository.saveRaw(envelope)
    return envelope
  }

  isQuarantineLocked(): boolean {
    return this.repository.isQuarantineLocked()
  }

  clearQuarantineLock(): void {
    this.repository.clearQuarantineLock()
  }

  parseAndValidateEnvelope(raw: unknown): SaveCoordinatorLoadResult {
    const envResult = parseSaveEnvelopeV1(raw)
    if (!envResult.ok || !envResult.value) {
      return { ok: false, errors: envResult.errors }
    }

    const validated = validateSaveSlicesBundle(envResult.value.slices as SaveV1SlicesBundle)
    if (!validated.ok || !validated.bundle) {
      return { ok: false, errors: validated.errors }
    }

    const crossErrors = collectSaveCrossSliceErrors(validated.bundle)
    if (crossErrors.length > 0) {
      return { ok: false, errors: crossErrors }
    }

    return {
      ok: true,
      envelope: structuredClone({
        version: envResult.value.version,
        savedAtMs: envResult.value.savedAtMs,
        slices: validated.bundle,
      }),
      slices: validated.bundle,
      errors: [],
    }
  }

  loadFromRepository(): SaveCoordinatorLoadResult {
    const loadRes = this.repository.loadEnvelope()
    if (!loadRes.ok) {
      return { ok: false, errors: [loadRes.error ?? 'Unknown storage read failure'] }
    }
    if (loadRes.raw === null) {
      return { ok: false, errors: ['empty_save_repository'] }
    }
    const parsed = this.parseAndValidateEnvelope(loadRes.raw)
    if (!parsed.ok) {
      this.repository.quarantineRawSave()
    }
    return parsed
  }
}
