// Natal Weapon & Ming Ji domain Save v1 slice validator enforcing Zod bounds.

import { natalWeaponSliceSchema, type NatalWeaponSlice } from '@/core/contracts/natalWeapon'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultNatalWeaponSlice } from '@/core/natal-weapon/NatalWeaponSystem'

export { createDefaultNatalWeaponSlice }

export const natalWeaponSliceValidator: SaveSliceValidator<NatalWeaponSlice> = {
  sliceKey: 'natalWeapon',
  validate(raw: unknown): SaveSliceValidationResult<NatalWeaponSlice> {
    const parsed = natalWeaponSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `natalWeapon.${i.path.join('.')}: ${i.message}` : `natalWeapon: ${i.message}`,
        ),
      }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
}
