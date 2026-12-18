// Typed Supabase v3 Cloud Save CAS, Isolated player_wallets, and Async WWM Port (v3.1.1, Ch. #01 & #16).
// Includes LocalWuxiaCloudStub for 100% Solo-First local operation with strict Zod validation.

import { z } from 'zod'
import { preprocessCharacterNameNfc } from '@/core/foundation/characterName'
import { SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import {
  layer0BaseStatsSchema,
  layer0WeaponMasteriesSchema,
} from '@/core/stats/CompactRealmCaps'

const MAX_ACTIVE_SIGNPOSTS_PER_USER = 3
const MAX_SIGNPOST_BODY_LENGTH = 140
const SIGNPOST_HIDE_REPORT_THRESHOLD = 5

const ghostSnapshotV31Schema = z
  .object({
    snapshotId: z.string().min(1),
    ownerUserId: z.string().min(1),
    displayName: z.preprocess(preprocessCharacterNameNfc, z.string().min(1).max(32)),
    realmId: z.enum(['postnatal', 'innate', 'grandmaster', 'great_grandmaster']),
    martialSectId: z.string().min(1).nullable(),
    layer0BaseStats: layer0BaseStatsSchema,
    layer0WeaponMasteries: layer0WeaponMasteriesSchema,
    bodyChapters: z
      .object({
        bodyLevel: z.number().int().min(0).max(120),
        toiCotLevel: z.number().int().min(0).max(100),
        unlockedMeridianCount: z.number().int().min(0).max(8),
      })
      .strict()
      .default({ bodyLevel: 0, toiCotLevel: 0, unlockedMeridianCount: 0 }),
    xinfaDeck: z
      .object({
        mainScrollId: z.string().min(1).nullable(),
        subScrollIds: z.array(z.string().min(1)).max(3),
      })
      .strict(),
    scrollGraphsById: z.record(z.string().min(1), z.array(z.string().min(1))).default({}),
    equippedBySlot: z
      .record(
        z.string().min(1),
        z
          .object({
            itemId: z.string().min(1),
            enhanceLevel: z.number().int().min(0).max(20),
            mineralId: z.string().min(1).nullable().optional(),
            blueprintPassiveId: z.string().min(1).nullable().optional(),
          })
          .strict()
          .nullable(),
      )
      .default({}),
    equippedSkillLoadout: z
      .object({
        slot1: z.string().min(1).nullable(),
        slot2: z.string().min(1).nullable(),
        slot3: z.string().min(1).nullable(),
        slot4: z.string().min(1).nullable(),
        slotQ: z.string().min(1).nullable(),
      })
      .strict(),
    equippedPassiveIds: z.array(z.string().min(1)),
    selectedTalentIds: z.array(z.string().min(1)),
    mingJi: z
      .object({
        mainMingJiId: z.string().min(1).nullable(),
        subMingJiIds: z.array(z.string().min(1)).max(2),
      })
      .strict(),
    sixArtsCombatScores: z
      .object({
        y_thuat: z.number().int().min(0).max(200),
        doc_thuat: z.number().int().min(0).max(200),
        cam_nghe: z.number().int().min(0).max(200),
        ky_nghe: z.number().int().min(0).max(200),
      })
      .strict(),
    cosmetics: z
      .object({
        spritePackId: z.string().min(1),
        equippedOutfitId: z.string().min(1).nullable(),
      })
      .strict(),
    publishedAtMs: z.number().finite().min(0),
  })
  .strict()

export type GhostSnapshotV31 = z.infer<typeof ghostSnapshotV31Schema>

const worldSignpostV3Schema = z
  .object({
    signpostId: z.string().min(1),
    authorId: z.string().min(1),
    zoneId: z.string().min(1),
    posX: z.number().finite(),
    posY: z.number().finite(),
    body: z.string().min(1).max(MAX_SIGNPOST_BODY_LENGTH),
    upvotes: z.number().int().min(0),
    reportCount: z.number().int().min(0),
    hidden: z.boolean(),
    createdAtMs: z.number().finite().min(0),
  })
  .strict()

export type WorldSignpostV3 = z.infer<typeof worldSignpostV3Schema>

const homesteadSnapshotV3Schema = z
  .object({
    ownerUserId: z.string().min(1),
    displayName: z.preprocess(preprocessCharacterNameNfc, z.string().min(1).max(32)),
    homesteadLevel: z.number().int().min(1).max(12),
    unlockedHermitScrollCount: z.number().int().min(0).max(4),
    updatedAtMs: z.number().finite().min(0),
  })
  .strict()

export type HomesteadSnapshotV3 = z.infer<typeof homesteadSnapshotV3Schema>

export interface CloudSaveCasRequestV3 {
  readonly userId: string
  readonly expectedRevision: number
  readonly savedAtMs: number
  readonly payload: Readonly<Record<string, unknown>>
  readonly idempotencyKey: string
}

export interface CloudSaveCasResultV3 {
  readonly ok: boolean
  readonly reason?: 'cas_revision_mismatch' | 'invalid_schema_version'
  readonly revision: number
  readonly schemaVersion: typeof SAVE_SCHEMA_VERSION
  readonly deduplicated: boolean
}

export interface WuxiaCloudPortV3 {
  checkpointSaveCas(req: CloudSaveCasRequestV3): CloudSaveCasResultV3
  placeSignpost(input: {
    readonly signpostId: string
    readonly authorId: string
    readonly zoneId: string
    readonly posX: number
    readonly posY: number
    readonly body: string
    readonly nowMs: number
  }): { readonly ok: boolean; readonly reason?: string; readonly signpost?: WorldSignpostV3 }
  reportSignpost(signpostId: string): { readonly ok: boolean; readonly hidden: boolean }
  listZoneSignposts(zoneId: string): readonly WorldSignpostV3[]
  publishGhostSnapshot(raw: unknown): { readonly ok: boolean; readonly reason?: string; readonly snapshot?: GhostSnapshotV31 }
  publishHomesteadSnapshot(raw: unknown): { readonly ok: boolean; readonly reason?: string; readonly snapshot?: HomesteadSnapshotV3 }
}

export class LocalWuxiaCloudStub implements WuxiaCloudPortV3 {
  private readonly revisionsByUser = new Map<string, number>()
  private readonly receiptsByKey = new Map<string, CloudSaveCasResultV3>()
  private readonly signposts: WorldSignpostV3[] = []
  private readonly ghostsByOwner = new Map<string, GhostSnapshotV31>()
  private readonly homesteadsByOwner = new Map<string, HomesteadSnapshotV3>()

  checkpointSaveCas(req: CloudSaveCasRequestV3): CloudSaveCasResultV3 {
    const prevReceipt = this.receiptsByKey.get(req.idempotencyKey)
    if (prevReceipt) return { ...prevReceipt, deduplicated: true }

    const currentRev = this.revisionsByUser.get(req.userId) ?? 0
    if (
      !req.payload ||
      typeof req.payload !== 'object' ||
      Array.isArray(req.payload) ||
      ('version' in req.payload && req.payload.version !== SAVE_SCHEMA_VERSION)
    ) {
      return {
        ok: false,
        reason: 'invalid_schema_version',
        revision: currentRev,
        schemaVersion: SAVE_SCHEMA_VERSION,
        deduplicated: false,
      }
    }
    if (currentRev !== req.expectedRevision) {
      return {
        ok: false,
        reason: 'cas_revision_mismatch',
        revision: currentRev,
        schemaVersion: SAVE_SCHEMA_VERSION,
        deduplicated: false,
      }
    }
    const nextRev = currentRev + 1
    this.revisionsByUser.set(req.userId, nextRev)
    const outcome: CloudSaveCasResultV3 = {
      ok: true,
      revision: nextRev,
      schemaVersion: SAVE_SCHEMA_VERSION,
      deduplicated: false,
    }
    this.receiptsByKey.set(req.idempotencyKey, outcome)
    return outcome
  }

  placeSignpost(input: {
    readonly signpostId: string
    readonly authorId: string
    readonly zoneId: string
    readonly posX: number
    readonly posY: number
    readonly body: string
    readonly nowMs: number
  }): { readonly ok: boolean; readonly reason?: string; readonly signpost?: WorldSignpostV3 } {
    const trimmed = input.body.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_SIGNPOST_BODY_LENGTH) {
      return { ok: false, reason: 'invalid_signpost_length' }
    }
    const activeOwned = this.signposts.filter((s) => s.authorId === input.authorId && !s.hidden).length
    if (activeOwned >= MAX_ACTIVE_SIGNPOSTS_PER_USER) {
      return { ok: false, reason: 'signpost_limit_reached' }
    }
    const candidate: WorldSignpostV3 = {
      signpostId: input.signpostId,
      authorId: input.authorId,
      zoneId: input.zoneId,
      posX: input.posX,
      posY: input.posY,
      body: trimmed,
      upvotes: 0,
      reportCount: 0,
      hidden: false,
      createdAtMs: Math.max(0, Math.trunc(input.nowMs)),
    }
    const parsed = worldSignpostV3Schema.safeParse(candidate)
    if (!parsed.success) return { ok: false, reason: 'invalid_signpost_payload' }
    this.signposts.push(parsed.data)
    return { ok: true, signpost: structuredClone(parsed.data) }
  }

  reportSignpost(signpostId: string): { readonly ok: boolean; readonly hidden: boolean } {
    const entry = this.signposts.find((s) => s.signpostId === signpostId)
    if (!entry) return { ok: false, hidden: false }
    entry.reportCount += 1
    if (entry.reportCount >= SIGNPOST_HIDE_REPORT_THRESHOLD) {
      entry.hidden = true
    }
    return { ok: true, hidden: entry.hidden }
  }

  listZoneSignposts(zoneId: string): readonly WorldSignpostV3[] {
    return this.signposts
      .filter((s) => s.zoneId === zoneId && !s.hidden)
      .map((s) => structuredClone(s))
  }

  publishGhostSnapshot(raw: unknown): { readonly ok: boolean; readonly reason?: string; readonly snapshot?: GhostSnapshotV31 } {
    const parsed = ghostSnapshotV31Schema.safeParse(raw)
    if (!parsed.success) return { ok: false, reason: 'invalid_ghost_snapshot' }
    this.ghostsByOwner.set(parsed.data.ownerUserId, structuredClone(parsed.data))
    return { ok: true, snapshot: structuredClone(parsed.data) }
  }

  publishHomesteadSnapshot(raw: unknown): { readonly ok: boolean; readonly reason?: string; readonly snapshot?: HomesteadSnapshotV3 } {
    const parsed = homesteadSnapshotV3Schema.safeParse(raw)
    if (!parsed.success) return { ok: false, reason: 'invalid_homestead_snapshot' }
    this.homesteadsByOwner.set(parsed.data.ownerUserId, structuredClone(parsed.data))
    return { ok: true, snapshot: structuredClone(parsed.data) }
  }
}
