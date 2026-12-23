// Domain-sliced Zod validators for the 7 pluggable v3.1.1 GameKernel modules.

import {
  bodyChaptersV3StateSchema,
  normalizeBodyChaptersV3State,
  type BodyChaptersV3State,
} from '@/core/body/BodyMeridiansV3'
import { duongThanhStateSchema, type DuongThanhState } from '@/core/duong-thanh/DuongThanhSystem'
import { resourcePoolsV3StateSchema, type ResourcePoolsV3State } from '@/core/economy/ResourcePoolsV3'
import { equipmentV3StateSchema, type EquipmentV3State } from '@/core/equipment/EquipmentV3Module'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { sixArtsHomesteadStateSchema, type SixArtsHomesteadState } from '@/core/homestead/HomesteadSystem'
import { mingJiPersistedStateSchema, type MingJiPersistedState } from '@/core/mingji/MingJiSystem'
import { unitStatsLayer0StateSchema, type UnitStatsLayer0State } from '@/core/stats/UnitStatsModule'
import {
  normalizeLegacyXinfaRaw,
  xinfaPersistedStateSchema,
  type BasicCastSkillId,
  type XinfaPersistedState,
} from '@/core/xinfa/XinfaContracts'
import { clampValidatedDeckAndNodes, syncValidatedCastCounts } from '@/core/xinfa/XinfaModule'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import type { z } from 'zod'

function createZodSliceValidator<T>(sliceKey: string, schema: z.ZodType<T>): SaveSliceValidator<T> {
  return {
    sliceKey,
    validate(raw: unknown): SaveSliceValidationResult<T> {
      const parsed = schema.safeParse(raw)
      if (!parsed.success) {
        return {
          ok: false,
          errors: parsed.error.issues.map((i) => `${sliceKey}.${i.path.join('.')}: ${i.message}`),
        }
      }
      return { ok: true, value: structuredClone(parsed.data), errors: [] }
    },
  }
}

const unitStatsV3SliceValidator: SaveSliceValidator<UnitStatsLayer0State> =
  createZodSliceValidator('unitStatsV3', unitStatsLayer0StateSchema)
const resourcePoolsSliceValidator: SaveSliceValidator<ResourcePoolsV3State> =
  createZodSliceValidator('resourcePools', resourcePoolsV3StateSchema)
const bodyChaptersV3SliceValidator: SaveSliceValidator<BodyChaptersV3State> = {
  sliceKey: 'bodyChaptersV3',
  validate(raw: unknown): SaveSliceValidationResult<BodyChaptersV3State> {
    const parsed = bodyChaptersV3StateSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) => `bodyChaptersV3.${i.path.join('.')}:${i.message}`),
      }
    }
    return { ok: true, value: normalizeBodyChaptersV3State(structuredClone(parsed.data)), errors: [] }
  },
}
const equipmentV3SliceValidator: SaveSliceValidator<EquipmentV3State> =
  createZodSliceValidator('equipmentV3', equipmentV3StateSchema)

export function validateXinfaV3Slice(
  raw: unknown,
  originBasicSkillId?: BasicCastSkillId,
): SaveSliceValidationResult<XinfaPersistedState> {
  const parsed = xinfaPersistedStateSchema.safeParse(
    normalizeLegacyXinfaRaw(raw, XINFA_SCROLLS_BY_ID, originBasicSkillId),
  )
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `xinfaV3.${i.path.join('.')}: ${i.message}`),
    }
  }
  const value = structuredClone(parsed.data)
  clampValidatedDeckAndNodes(value)
  syncValidatedCastCounts(value)
  return { ok: true, value, errors: [] }
}

const xinfaV3SliceValidator: SaveSliceValidator<XinfaPersistedState> = {
  sliceKey: 'xinfaV3',
  validate(raw: unknown): SaveSliceValidationResult<XinfaPersistedState> {
    return validateXinfaV3Slice(raw)
  },
}
const duongThanhSliceValidator: SaveSliceValidator<DuongThanhState> =
  createZodSliceValidator('duongThanh', duongThanhStateSchema)
const sixArtsHomesteadSliceValidator: SaveSliceValidator<SixArtsHomesteadState> =
  createZodSliceValidator('sixArtsHomestead', sixArtsHomesteadStateSchema)
const mingJiSliceValidator: SaveSliceValidator<MingJiPersistedState> =
  createZodSliceValidator('mingJi', mingJiPersistedStateSchema)

export const V3_KERNEL_SLICE_VALIDATORS = [
  ['unitStatsV3', unitStatsV3SliceValidator],
  ['resourcePools', resourcePoolsSliceValidator],
  ['bodyChaptersV3', bodyChaptersV3SliceValidator],
  ['equipmentV3', equipmentV3SliceValidator],
  ['xinfaV3', xinfaV3SliceValidator],
  ['duongThanh', duongThanhSliceValidator],
  ['sixArtsHomestead', sixArtsHomesteadSliceValidator],
  ['mingJi', mingJiSliceValidator],
] as const
