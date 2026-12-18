// Tier 3 World Unique Legendary Arms (DORMANT contract only, 0 live drops in this release).

import { z } from 'zod'
import { equipmentItemInstanceSchema } from '../contracts/equipment'

export const WORLD_UNIQUE_DESTINY_MIN_DAYS = 7
export const WORLD_UNIQUE_DESTINY_MAX_DAYS = 14
const MS_PER_DAY = 86_400_000
const WORLD_UNIQUE_DESTINY_MIN_MS = WORLD_UNIQUE_DESTINY_MIN_DAYS * MS_PER_DAY
const WORLD_UNIQUE_DESTINY_MAX_MS = WORLD_UNIQUE_DESTINY_MAX_DAYS * MS_PER_DAY

export const worldUniqueRecordSchema = z
  .object({
    uniqueId: z.string().min(1),
    ownerUid: z.string().min(1),
    ownerName: z.string().min(1),
    claimedAtMs: z.number().int().nonnegative(),
    expiresAtMs: z.number().int().positive(),
    passiveId: z.string().min(1),
    item: equipmentItemInstanceSchema,
  })
  .strict()
  .superRefine((record, ctx) => {
    const durationMs = record.expiresAtMs - record.claimedAtMs
    if (durationMs < WORLD_UNIQUE_DESTINY_MIN_MS || durationMs > WORLD_UNIQUE_DESTINY_MAX_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiresAtMs'],
        message: `Destiny window must stay within ${WORLD_UNIQUE_DESTINY_MIN_DAYS}..${WORLD_UNIQUE_DESTINY_MAX_DAYS} days`,
      })
    }
    if (record.item.tierOrigin !== 'world_unique') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['item', 'tierOrigin'],
        message: "World unique item must declare tierOrigin === 'world_unique'",
      })
    }
  })

export type WorldUniqueRecord = z.infer<typeof worldUniqueRecordSchema>

export interface WorldUniqueCatalogDef {
  readonly uniqueId: string
  readonly nameKey: string
  readonly passiveId: string
}

// Dormant in current release: zero live world-unique drops.
export const WORLD_UNIQUE_LIVE_CATALOG: readonly WorldUniqueCatalogDef[] = Object.freeze([])

export function isWorldUniqueActiveAt(record: WorldUniqueRecord, nowMs: number): boolean {
  return Number.isFinite(nowMs) && nowMs >= record.claimedAtMs && nowMs < record.expiresAtMs
}

export function createWorldUniqueDestinyWindow(
  claimedAtMs: number,
  destinyDays: number,
): { readonly claimedAtMs: number; readonly expiresAtMs: number } {
  const clampedDays = Math.max(
    WORLD_UNIQUE_DESTINY_MIN_DAYS,
    Math.min(WORLD_UNIQUE_DESTINY_MAX_DAYS, Math.trunc(destinyDays)),
  )
  const start = Math.max(0, Math.trunc(claimedAtMs))
  return {
    claimedAtMs: start,
    expiresAtMs: start + clampedDays * MS_PER_DAY,
  }
}
