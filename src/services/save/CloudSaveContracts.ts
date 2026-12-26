// Shared Cloud Save v3 contracts and deterministic payload hash helper for Backend 1A.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'

export interface CloudSaveCheckpointInput {
  readonly ownerUid?: string
  readonly envelope: SaveEnvelopeV1
  readonly expectedRevision?: number
  readonly idempotencyKey?: string
  readonly keepalive?: boolean
  readonly skipIfUnchanged?: boolean
}

export interface CloudSaveCheckpointResult {
  readonly ok: boolean
  readonly skipped?: boolean
  readonly revision?: number
  readonly schemaVersion?: number
  readonly serverRevision?: number
  readonly reason?: string
}

export interface CloudSaveLoadResult {
  readonly ok: boolean
  readonly found: boolean
  readonly revision: number
  readonly schemaVersion?: number
  readonly payload?: SaveEnvelopeV1
  readonly payloadHash?: string
  readonly savedAtMs?: number
  readonly reason?: string
}

export interface CloudSaveServiceLike {
  loadCharacterSaveV3(): Promise<CloudSaveLoadResult>
  checkpointCharacterSaveV3(input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult>
  setCachedRevision(userId: string, revision: number): void
  quarantineInvalidCloudPayload?(userId: string): void
}

export function computeSavePayloadHash(payload: unknown): string {
  const serialized = JSON.stringify(payload) ?? ''
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let i = 0; i < serialized.length; i += 1) {
    const ch = serialized.charCodeAt(i)
    h1 ^= ch
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= ch + i
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}
