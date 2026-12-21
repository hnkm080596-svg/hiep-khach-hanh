// Profession, Shared Resource & Consignment Market Save v1 slice validator enforcing Zod bounds.

import { professionEconomySliceSchema, type ProfessionEconomySlice } from '@/core/contracts/professionEconomy'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultProfessionEconomySlice } from '@/core/profession/WuXingProfessionSystem'

export { createDefaultProfessionEconomySlice }

export const professionEconomySliceValidator: SaveSliceValidator<ProfessionEconomySlice> = {
  sliceKey: 'professionEconomy',
  validate(raw: unknown): SaveSliceValidationResult<ProfessionEconomySlice> {
    const parsed = professionEconomySliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0
            ? `professionEconomy.${i.path.join('.')}: ${i.message}`
            : `professionEconomy: ${i.message}`,
        ),
      }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
}
