// Live Supabase Cloud Save Bridge for SAVE_SCHEMA_VERSION = 3 (Wave 6A).
// Wraps checkpoint_character_save_v3 and load_character_save_v3 against public.character_saves_v3.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { getSupabaseConfig, type SupabaseConfig } from './SupabaseConfig'
import { requestSupabase, SupabaseHttpError } from './SupabaseHttp'
import { resolveSupabaseSession, type StoredSupabaseSession } from './SupabaseSession'

export interface CloudSaveCheckpointInput {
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

interface RawCheckpointRpcResponse {
  readonly ok?: boolean
  readonly revision?: number | string
  readonly schemaVersion?: number
  readonly serverRevision?: number | string
  readonly reason?: string
}

interface RawLoadRpcResponse {
  readonly ok?: boolean
  readonly found?: boolean
  readonly revision?: number | string
  readonly schemaVersion?: number
  readonly payload?: SaveEnvelopeV1
  readonly payloadHash?: string
  readonly savedAtMs?: number | string
  readonly reason?: string
}

export interface SupabaseCloudSaveServiceDeps {
  readonly config?: SupabaseConfig | null
  readonly resolveSession?: (config: SupabaseConfig) => Promise<StoredSupabaseSession | null>
  readonly request?: typeof requestSupabase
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

function parseIntSafe(raw: number | string | undefined, fallback = 0): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.trunc(raw)
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const n = Number(raw)
    if (Number.isFinite(n)) return Math.trunc(n)
  }
  return fallback
}

function isSupabaseConfig(value: unknown): value is SupabaseConfig {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { url?: unknown }).url === 'string' &&
    typeof (value as { anonKey?: unknown }).anonKey === 'string'
  )
}

export function isAuthenticatedOnlineSession(
  session: StoredSupabaseSession | null,
): session is StoredSupabaseSession {
  if (!session) return false
  if (session.mode !== 'login' && session.mode !== 'register') return false
  return session.accessToken.trim().length > 0 && Boolean(session.userId?.trim())
}

export class SupabaseCloudSaveService {
  private readonly explicitConfig: SupabaseConfig | null
  private readonly resolveSessionFn: (
    config: SupabaseConfig,
  ) => Promise<StoredSupabaseSession | null>
  private readonly requestFn: typeof requestSupabase
  private readonly lastRevisionByUserId = new Map<string, number>()
  private readonly lastContentHashByUserId = new Map<string, string>()

  constructor(configOrDeps?: SupabaseConfig | SupabaseCloudSaveServiceDeps | null) {
    if (isSupabaseConfig(configOrDeps)) {
      this.explicitConfig = configOrDeps
      this.resolveSessionFn = resolveSupabaseSession
      this.requestFn = requestSupabase
    } else {
      this.explicitConfig = configOrDeps?.config ?? null
      this.resolveSessionFn = configOrDeps?.resolveSession ?? resolveSupabaseSession
      this.requestFn = configOrDeps?.request ?? requestSupabase
    }
  }

  private async resolveCloudAuthContext(): Promise<{
    readonly config: SupabaseConfig
    readonly session: StoredSupabaseSession
  } | null> {
    const config = this.explicitConfig ?? getSupabaseConfig()
    if (!config) return null
    const session = await this.resolveSessionFn(config)
    if (!isAuthenticatedOnlineSession(session)) return null
    return { config, session }
  }

  public getCachedRevision(userId: string): number {
    return this.lastRevisionByUserId.get(userId) ?? 0
  }

  public setCachedRevision(userId: string, revision: number): void {
    if (Number.isFinite(revision) && revision >= 0) {
      this.lastRevisionByUserId.set(userId, Math.trunc(revision))
    }
  }

  public async loadCharacterSaveV3(): Promise<CloudSaveLoadResult> {
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx) {
      return { ok: false, found: false, revision: 0, reason: 'unauthenticated_or_offline' }
    }
    try {
      const res = await this.requestFn<RawLoadRpcResponse>(
        ctx.config,
        '/rest/v1/rpc/load_character_save_v3',
        { method: 'POST', body: JSON.stringify({}) },
        ctx.session.accessToken,
      )
      const revision = parseIntSafe(res?.revision, 0)
      const uid = ctx.session.userId ?? ctx.session.sessionId
      if (res?.ok && res.found) {
        this.setCachedRevision(uid, revision)
        if (res.payload && typeof res.payload === 'object') {
          this.lastContentHashByUserId.set(
            uid,
            computeSavePayloadHash({ version: res.payload.version, slices: res.payload.slices }),
          )
        }
        return {
          ok: true,
          found: true,
          revision,
          schemaVersion: res.schemaVersion ?? 3,
          payload: res.payload,
          payloadHash: res.payloadHash,
          savedAtMs: parseIntSafe(res.savedAtMs, 0),
        }
      }
      if (res?.ok && !res.found) {
        this.setCachedRevision(uid, 0)
        return { ok: true, found: false, revision: 0 }
      }
      return { ok: false, found: false, revision: 0, reason: res?.reason ?? 'cloud_load_failed' }
    } catch (err) {
      const reason =
        err instanceof SupabaseHttpError ? `http_${err.status}` : 'cloud_network_error'
      return { ok: false, found: false, revision: 0, reason }
    }
  }

  public async checkpointCharacterSaveV3(
    input: CloudSaveCheckpointInput,
  ): Promise<CloudSaveCheckpointResult> {
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx) {
      return { ok: false, reason: 'unauthenticated_or_offline' }
    }
    const uid = ctx.session.userId ?? ctx.session.sessionId
    const expectedRevision = input.expectedRevision ?? this.getCachedRevision(uid)
    const contentHash = computeSavePayloadHash({
      version: input.envelope.version,
      slices: input.envelope.slices,
    })
    if (
      input.skipIfUnchanged &&
      this.lastContentHashByUserId.get(uid) === contentHash &&
      expectedRevision > 0
    ) {
      return { ok: true, skipped: true, revision: expectedRevision, schemaVersion: 3 }
    }
    const payloadHash = computeSavePayloadHash(input.envelope)
    const idempotencyKey =
      input.idempotencyKey ?? `ckpt_${uid}_${input.envelope.savedAtMs}_${payloadHash.slice(0, 8)}`
    const requestBody = JSON.stringify({
      p_expected_revision: expectedRevision,
      p_saved_at_ms: Math.max(0, Math.trunc(input.envelope.savedAtMs)),
      p_payload: input.envelope,
      p_payload_hash: payloadHash,
      p_idempotency_key: idempotencyKey,
    })
    const useKeepalive = Boolean(input.keepalive && requestBody.length < 60_000)
    try {
      const res = await this.requestFn<RawCheckpointRpcResponse>(
        ctx.config,
        '/rest/v1/rpc/checkpoint_character_save_v3',
        {
          method: 'POST',
          body: requestBody,
          ...(useKeepalive ? { keepalive: true } : {}),
        },
        ctx.session.accessToken,
      )
      if (res?.ok) {
        const rev = parseIntSafe(res.revision, expectedRevision + 1)
        this.setCachedRevision(uid, rev)
        this.lastContentHashByUserId.set(uid, contentHash)
        return { ok: true, revision: rev, schemaVersion: res.schemaVersion ?? 3 }
      }
      if (res?.reason === 'cas_revision_mismatch' && res.serverRevision !== undefined) {
        const serverRev = parseIntSafe(res.serverRevision, expectedRevision)
        this.setCachedRevision(uid, serverRev)
        return { ok: false, reason: 'cas_revision_mismatch', serverRevision: serverRev }
      }
      return { ok: false, reason: res?.reason ?? 'checkpoint_failed' }
    } catch (err) {
      const reason =
        err instanceof SupabaseHttpError ? `http_${err.status}` : 'cloud_network_error'
      return { ok: false, reason }
    }
  }
}

export const defaultSupabaseCloudSaveService = new SupabaseCloudSaveService()
