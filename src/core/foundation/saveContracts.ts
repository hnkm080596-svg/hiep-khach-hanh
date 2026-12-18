// Save schema v3 contract (v3.1.1 clean cutover), Zod boundary envelope parser, and restore-before-offline phases.

import { z } from 'zod'

export const SAVE_SCHEMA_VERSION = 3 as const

// Mandatory load sequence: restore all domain slices first, reset transient runtime,
// and only then run OfflineProgressSystem settlement.
export const SAVE_RESTORE_PHASES = [
  'restore_slices',
  'reset_runtime',
  'settle_offline',
] as const

export type SaveRestorePhase = (typeof SAVE_RESTORE_PHASES)[number]

export interface SaveSliceValidationResult<T> {
  readonly ok: boolean
  readonly value?: T
  readonly errors: readonly string[]
}

export interface SaveSliceValidator<T> {
  readonly sliceKey: string
  validate(raw: unknown): SaveSliceValidationResult<T>
}

export interface SaveSliceRegistry {
  register<T>(validator: SaveSliceValidator<T>): void
  get(sliceKey: string): SaveSliceValidator<unknown> | undefined
  listKeys(): readonly string[]
}

export const saveEnvelopeV1Schema = z
  .object({
    version: z.literal(SAVE_SCHEMA_VERSION),
    savedAtMs: z.number().finite().nonnegative(),
    slices: z.record(z.string().min(1), z.unknown()),
  })
  .strict()

export type SaveEnvelopeV1 = z.infer<typeof saveEnvelopeV1Schema>

// Parses untrusted save envelope payloads at the boundary and detaches mutable slices.
export function parseSaveEnvelopeV1(raw: unknown): SaveSliceValidationResult<SaveEnvelopeV1> {
  const parsed = saveEnvelopeV1Schema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) =>
        issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
      ),
    }
  }
  try {
    return {
      ok: true,
      value: {
        version: parsed.data.version,
        savedAtMs: parsed.data.savedAtMs,
        slices: structuredClone(parsed.data.slices),
      },
      errors: [],
    }
  } catch (err) {
    return {
      ok: false,
      errors: [
        `slices: non-cloneable value (${err instanceof Error ? err.message : String(err)})`,
      ],
    }
  }
}
