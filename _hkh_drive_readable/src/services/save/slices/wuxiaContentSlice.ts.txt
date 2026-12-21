// M5 Wuxia Content Save v1 slice validator covering 5-Tier Quests, Progress Receipts,
// UTC+0 Recurring Schedule, Random Encounters, Achievements/Titles, and Cosmetic Outfit Gacha.

import { wuxiaContentSliceSchema, type WuxiaContentSlice } from '@/core/contracts/wuxiaContent'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultKyNgoPlayerSlice } from '@/core/ky-ngo/KyNgoContracts'
import { createDefaultWuxiaContentSlice } from '@/core/quest/WuxiaQuestSystem'

export { createDefaultWuxiaContentSlice }

export const wuxiaContentSliceValidator: SaveSliceValidator<WuxiaContentSlice> = {
  sliceKey: 'wuxiaContent',
  validate(raw: unknown): SaveSliceValidationResult<WuxiaContentSlice> {
    const parsed = wuxiaContentSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `wuxiaContent.${i.path.join('.')}: ${i.message}` : `wuxiaContent: ${i.message}`,
        ),
      }
    }
    const cloned = structuredClone(parsed.data)
    if (!cloned.kyNgoV1) {
      cloned.kyNgoV1 = createDefaultKyNgoPlayerSlice(0)
    }
    return { ok: true, value: cloned, errors: [] }
  },
}
