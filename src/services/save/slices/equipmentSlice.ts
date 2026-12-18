// Equipment domain Save v3 slice validator (Clean-Break 2B strict schema).

import { equipmentSliceSchema, type EquipmentSlice } from '@/core/contracts/equipment'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'

export { createDefaultEquipmentSlice }

export const equipmentSliceValidator: SaveSliceValidator<EquipmentSlice> = {
  sliceKey: 'equipment',
  validate(raw: unknown): SaveSliceValidationResult<EquipmentSlice> {
    const parsed = equipmentSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0
            ? `equipment.${i.path.join('.')}: ${i.message}`
            : `equipment: ${i.message}`,
        ),
      }
    }
    return {
      ok: true,
      value: structuredClone(parsed.data),
      errors: [],
    }
  },
}
