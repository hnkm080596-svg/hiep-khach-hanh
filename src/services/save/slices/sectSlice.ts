// Sect domain Save v1 slice validator delegating per-sect persisted state checks
// cleanly via MartialSectRegistry.validatePersistedState (zero concrete sectId branches).

import { sectSliceSchema, type SectSlice } from '@/core/contracts/sect'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import type { MartialSectRegistry } from '@/core/sect/MartialSectRegistry'
import { createDefaultSectSlice } from '@/core/sect/MartialSectSystem'
import { inferLegacyRankTrialClearance } from '@/core/sect/sectLifecycleHelpers'

export { createDefaultSectSlice }

function createSectSliceValidator(
  registry: MartialSectRegistry = createDefaultMartialSectRegistry(),
): SaveSliceValidator<SectSlice> {
  return {
    sliceKey: 'sect',
    validate(raw: unknown): SaveSliceValidationResult<SectSlice> {
      const parsed = sectSliceSchema.safeParse(raw)
      if (!parsed.success) {
        return {
          ok: false,
          errors: parsed.error.issues.map((i) =>
            i.path.length > 0 ? `sect.${i.path.join('.')}: ${i.message}` : `sect: ${i.message}`,
          ),
        }
      }

      const data = structuredClone(parsed.data)
      for (const [entryId, rawSectState] of Object.entries(data.sectStateById)) {
        const mod = registry.get(entryId)
        if (!mod) {
          return { ok: false, errors: [`sect.sectStateById.${entryId}: unregistered sectId`] }
        }
        const modRes = mod.validatePersistedState(rawSectState)
        if (!modRes.ok || !modRes.value) {
          return { ok: false, errors: modRes.errors }
        }
        const validated = modRes.value as Record<string, unknown>
        if (data.activeSectId === entryId) {
          inferLegacyRankTrialClearance(mod, rawSectState, validated, data.rankId)
        }
        data.sectStateById[entryId] = validated
      }

      return { ok: true, value: data, errors: [] }
    },
  }
}

export const sectSliceValidator: SaveSliceValidator<SectSlice> = createSectSliceValidator()
