// Save v1 coordinator registering domain slice validators (incl. M2 progression & equipment),
// enforcing Zod boundaries, cross-slice invariants, structuredClone detachment, and M1 backward parity.

import type { SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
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

export function createDefaultM2SaveV1Slices(nowMs = 0): Required<SaveV1SlicesBundle> {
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
  const optionalOut: Record<string, unknown> = {}
  const optValidators = [
    ['progression', progressionSliceValidator],
    ['equipment', equipmentSliceValidator],
    ['sect', sectSliceValidator],
    ['natalWeapon', natalWeaponSliceValidator],
    ['professionEconomy', professionEconomySliceValidator],
    ['wuxiaContent', wuxiaContentSliceValidator],
    ['dungeonReward', dungeonRewardSliceValidator],
    ['multiplayer', multiplayerSliceValidator],
  ] as const
  for (const [key, validator] of optValidators) {
    const rawVal = rawSlices[key]
    if (rawVal === undefined) continue
    const res = validator.validate(rawVal)
    if (!res.ok) errors.push(...res.errors)
    else if (res.value !== undefined) optionalOut[key] = res.value
  }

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
    const envelope = this.serializeEnvelope(slices, savedAtMs)
    this.repository.saveRaw(envelope)
    return envelope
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
    return this.parseAndValidateEnvelope(loadRes.raw)
  }
}
