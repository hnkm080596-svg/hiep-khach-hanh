// Pure serialization, clock-normalized hashing, and timeout helpers for Firebase Firestore Save v3.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { computeSavePayloadHash } from '@/services/save/CloudSaveContracts'

const FIRESTORE_API_BASE = 'https://firestore.googleapis.com/v1'
export const FIRESTORE_REQUEST_TIMEOUT_MS = 10_000
export const KEEPALIVE_MAX_BYTES = 60_000
export const MAX_PAYLOAD_JSON_CHARS = 900_000

export interface FirestoreFieldValue {
  readonly stringValue?: string
  readonly integerValue?: string | number
  readonly doubleValue?: number
}

export interface FirestoreDocumentResponse {
  readonly name?: string
  readonly fields?: Readonly<Record<string, FirestoreFieldValue | undefined>>
}

export interface AmbiguousWriteRecord {
  readonly expectedRevision: number
  readonly nextRevision: number
  readonly contentHash: string
}

export function createFirestoreTimeout(timeoutMs: number): {
  readonly signal?: AbortSignal
  readonly clear: () => void
} {
  if (typeof AbortController === 'undefined') {
    return { clear: () => {} }
  }
  const controller = new AbortController()
  const timerId = globalThis.setTimeout(() => controller.abort(), timeoutMs)
  return {
    signal: controller.signal,
    clear: () => globalThis.clearTimeout(timerId),
  }
}

export function buildFirestoreDocUrl(projectId: string, uid: string): string {
  return (
    `${FIRESTORE_API_BASE}/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/character_saves/${encodeURIComponent(uid)}`
  )
}

export function parseFirestoreInt(field: FirestoreFieldValue | undefined, fallback = 0): number {
  const raw = field?.integerValue ?? field?.doubleValue
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.trunc(raw)
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return Math.trunc(parsed)
  }
  return fallback
}

// Ignore passive clock tickers so idle tabs skip redundant autosave writes cleanly.
export function computeFirebaseContentHash(envelope: SaveEnvelopeV1): string {
  const rawSlices = envelope.slices as Record<string, unknown> | undefined
  if (!rawSlices || typeof rawSlices !== 'object' || Array.isArray(rawSlices)) {
    return computeSavePayloadHash({ version: envelope.version, slices: rawSlices })
  }
  const rawClock = rawSlices.clock as Record<string, unknown> | undefined
  const rawPlayer = rawSlices.player as Record<string, unknown> | undefined
  const rawPools = rawSlices.resourcePools as Record<string, unknown> | undefined
  const normalizedSlices: Record<string, unknown> = {
    ...rawSlices,
    ...(rawClock && typeof rawClock === 'object' && !Array.isArray(rawClock)
      ? {
          clock: {
            ...rawClock,
            lastSavedWallMs: 0,
            lastSettledAtMs: 0,
            totalPlaySeconds: 0,
            worldTimeOfDay01: 0,
            worldDayCount: 0,
          },
        }
      : {}),
    ...(rawPlayer && typeof rawPlayer === 'object' && !Array.isArray(rawPlayer)
      ? {
          player: {
            ...rawPlayer,
            staminaLastRefillMs: 0,
          },
        }
      : {}),
    ...(rawPools && typeof rawPools === 'object' && !Array.isArray(rawPools)
      ? {
          resourcePools: {
            ...rawPools,
            lastRefillAtMs: 0,
          },
        }
      : {}),
  }
  return computeSavePayloadHash({
    version: envelope.version,
    slices: normalizedSlices,
  })
}

/** Strips ephemeral worldChatHistory when keepalive unload payload approaches browser 64KB limit. */
export function compactEnvelopeForKeepalive(envelope: SaveEnvelopeV1): SaveEnvelopeV1 | null {
  const rawSlices = envelope.slices as Record<string, unknown> | undefined
  const mp = rawSlices?.multiplayer as Record<string, unknown> | undefined
  const history = mp?.worldChatHistory
  if (!Array.isArray(history) || history.length === 0) return null
  return {
    ...envelope,
    slices: {
      ...envelope.slices,
      multiplayer: {
        ...mp,
        worldChatHistory: [],
      },
    } as SaveEnvelopeV1['slices'],
  }
}

export function parseEnvelopeJson(rawText: string, fallbackSavedAtMs: number): SaveEnvelopeV1 | null {
  try {
    const parsed: unknown = JSON.parse(rawText)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Partial<SaveEnvelopeV1>
    if (!record.slices || typeof record.slices !== 'object' || Array.isArray(record.slices)) {
      return null
    }
    const savedAtMs =
      typeof record.savedAtMs === 'number' && Number.isFinite(record.savedAtMs)
        ? record.savedAtMs
        : fallbackSavedAtMs
    return {
      version: record.version as SaveEnvelopeV1['version'],
      savedAtMs,
      slices: record.slices,
    }
  } catch {
    return null
  }
}

function clampFirestoreSavedAtMs(rawSavedAt: number): number {
  const truncated = Number.isFinite(rawSavedAt) ? Math.trunc(rawSavedAt) : 0
  return truncated >= 1 ? truncated : Math.max(1, Math.trunc(Date.now()))
}

export function buildFirestorePatchPayload(input: {
  readonly uid: string
  readonly payloadJson: string
  readonly contentHash: string
  readonly nextRevision: number
  readonly savedAtMs: number
}): { readonly requestBody: string; readonly bodyBytes: number } {
  const safeSavedAtMs = clampFirestoreSavedAtMs(input.savedAtMs)
  const safeUpdatedAtMs = Math.max(1, Math.trunc(Date.now()))
  const requestBody = JSON.stringify({
    fields: {
      userId: { stringValue: input.uid },
      schemaVersion: { integerValue: '3' },
      revision: { integerValue: String(input.nextRevision) },
      savedAtMs: { integerValue: String(safeSavedAtMs) },
      updatedAt: { integerValue: String(safeUpdatedAtMs) },
      payloadJson: { stringValue: input.payloadJson },
      clientHash: { stringValue: input.contentHash },
    },
  })
  const bodyBytes = new TextEncoder().encode(requestBody).byteLength
  return { requestBody, bodyBytes }
}
