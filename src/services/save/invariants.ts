// Pure Save v1 invariants checking envelope version, slice parity, detachment,
// and M2 cross-slice invariants (4 + realmIndex passive cap, single CombatKit authority).

import {
  SAVE_SLICE_KEYS,
  saveV1SlicesBundleSchema,
  type SaveV1SlicesBundle,
} from '@/core/contracts/saveSlices'
import { SAVE_SCHEMA_VERSION, type SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { getMaxPassiveSlotsForRealm } from '@/core/nodes/NodeSystem'

export function collectSaveCrossSliceErrors(slices: SaveV1SlicesBundle): string[] {
  const errors: string[] = []
  const prog = slices.progression
  if (!prog) return errors

  const maxPassiveSlots = getMaxPassiveSlotsForRealm(slices.player.realmId)
  if (prog.equippedPassiveIds.length > maxPassiveSlots) {
    errors.push(
      `progression.equippedPassiveIds (${prog.equippedPassiveIds.length}) exceeds realm cap ${maxPassiveSlots}`,
    )
  }
  if (!prog.ownedCombatHeartMethodIds.includes(slices.combat.equippedCombatKitId)) {
    errors.push(
      `combat.equippedCombatKitId '${slices.combat.equippedCombatKitId}' must exist in progression.ownedCombatHeartMethodIds`,
    )
  }

  const sect = slices.sect
  if (sect) {
    if (slices.player.sectId !== sect.activeSectId) {
      errors.push(
        `player.sectId '${String(slices.player.sectId)}' diverges from sect.activeSectId '${String(sect.activeSectId)}'`,
      )
    }
    if (sect.lockedSectHeartMethodIds.includes(prog.equippedHeartMethods.cultivationId)) {
      errors.push('progression.equippedHeartMethods.cultivationId is locked by sect betrayal/exit')
    }
    if (sect.lockedSectHeartMethodIds.includes(slices.combat.equippedCombatKitId)) {
      errors.push('combat.equippedCombatKitId is locked by sect betrayal/exit')
    }
    for (const pid of prog.equippedPassiveIds) {
      if (sect.lockedSectPassiveIds.includes(pid)) {
        errors.push(`progression.equippedPassiveIds contains locked sect passive '${pid}'`)
      }
    }
  }
  return errors
}

export function assertSaveEnvelopeV1Invariants(envelope: SaveEnvelopeV1): void {
  if (envelope.version !== SAVE_SCHEMA_VERSION) {
    throw new Error(`Save version invariant violated: expected 1, got ${envelope.version}`)
  }
  if (!Number.isFinite(envelope.savedAtMs) || envelope.savedAtMs < 0) {
    throw new Error(`Save timestamp invariant violated: ${envelope.savedAtMs}`)
  }
  for (const key of SAVE_SLICE_KEYS) {
    if (!(key in envelope.slices)) {
      throw new Error(`Missing required Save v1 slice '${key}'`)
    }
  }
  const bundleCheck = saveV1SlicesBundleSchema.safeParse(envelope.slices)
  if (!bundleCheck.success) {
    throw new Error(
      `Save v1 slices bundle invalid: ${bundleCheck.error.issues.map((i) => i.message).join('; ')}`,
    )
  }
  const crossErrors = collectSaveCrossSliceErrors(bundleCheck.data)
  if (crossErrors.length > 0) {
    throw new Error(`Save v1 cross-slice invariant violated: ${crossErrors.join('; ')}`)
  }
}
