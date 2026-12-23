// Cloud Firestore REST persistence adapter for Save Schema v3 with optimistic CAS revision checks.

import type {
  CloudSaveCheckpointInput,
  CloudSaveCheckpointResult,
  CloudSaveLoadResult,
} from '@/services/save/CloudSaveContracts'
import {
  ensureFreshFirebaseIdToken,
  forceRefreshFirebaseIdToken,
} from './FirebaseAuthService'
import {
  defaultBrowserFetch,
  getFirebaseConfig,
  resolveBrowserSafeFetch,
  type FirebaseConfig,
} from './FirebaseConfig'
import {
  buildFirestoreDocUrl,
  buildFirestorePatchPayload,
  compactEnvelopeForKeepalive,
  computeFirebaseContentHash,
  createFirestoreTimeout,
  FIRESTORE_REQUEST_TIMEOUT_MS,
  KEEPALIVE_MAX_BYTES,
  MAX_PAYLOAD_JSON_CHARS,
  parseEnvelopeJson,
  parseFirestoreInt,
  type AmbiguousWriteRecord,
  type FirestoreDocumentResponse,
} from './FirebaseCloudSaveHelpers'
import {
  clearPendingUnloadWrite,
  getFirebaseSessionEpoch,
  readFirebaseSession,
  readPendingUnloadWrite,
  recordPendingUnloadWrite,
  type StoredFirebaseSession,
} from './FirebaseSession'

export interface FirebaseCloudSaveServiceDeps {
  readonly config?: FirebaseConfig | null
  readonly fetchFn?: typeof fetch
  readonly ensureIdToken?: (config: FirebaseConfig, fetchFn?: typeof fetch) => Promise<string | null>
}

interface CloudAuthContext {
  readonly config: FirebaseConfig
  readonly session: StoredFirebaseSession
  readonly idToken: string
}

function isFirebaseConfig(value: unknown): value is FirebaseConfig {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { apiKey?: unknown }).apiKey === 'string' &&
    typeof (value as { projectId?: unknown }).projectId === 'string'
  )
}

export class FirebaseCloudSaveService {
  private readonly explicitConfig: FirebaseConfig | null
  private readonly fetchFn: typeof fetch
  private readonly ensureIdTokenFn: (config: FirebaseConfig, fetchFn?: typeof fetch) => Promise<string | null>
  private readonly lastRevisionByUserId = new Map<string, number>()
  private readonly lastContentHashByUserId = new Map<string, string>()
  private readonly lastEpochByUserId = new Map<string, number>()
  private readonly lastAmbiguousWriteByUserId = new Map<string, AmbiguousWriteRecord>()
  private readonly casQuarantinedEpochByUserId = new Map<string, number>()
  private readonly pendingCheckpointByUserId = new Map<string, Promise<CloudSaveCheckpointResult>>()
  private readonly pendingInFlightMetaByUserId = new Map<
    string,
    {
      readonly contentHash: string
      readonly abortController: AbortController | null
      networkDispatched: boolean
    }
  >()

  constructor(configOrDeps?: FirebaseConfig | FirebaseCloudSaveServiceDeps | null) {
    if (isFirebaseConfig(configOrDeps)) {
      this.explicitConfig = configOrDeps
      this.fetchFn = defaultBrowserFetch
      this.ensureIdTokenFn = ensureFreshFirebaseIdToken
    } else {
      this.explicitConfig = configOrDeps?.config ?? null
      this.fetchFn = resolveBrowserSafeFetch(configOrDeps?.fetchFn)
      this.ensureIdTokenFn = configOrDeps?.ensureIdToken ?? ensureFreshFirebaseIdToken
    }
  }

  public isConfigured(): boolean {
    return Boolean(this.explicitConfig ?? getFirebaseConfig())
  }

  public getCachedRevision(userId: string): number {
    if (this.lastEpochByUserId.get(userId) !== getFirebaseSessionEpoch()) {
      return 0
    }
    return this.lastRevisionByUserId.get(userId) ?? 0
  }

  public setCachedRevision(userId: string, revision: number): void {
    if (Number.isFinite(revision) && revision >= 0) {
      this.lastRevisionByUserId.set(userId, Math.trunc(revision))
      this.lastEpochByUserId.set(userId, getFirebaseSessionEpoch())
      this.casQuarantinedEpochByUserId.delete(userId)
      this.lastAmbiguousWriteByUserId.delete(userId)
    }
  }

  public quarantineInvalidCloudPayload(userId: string): void {
    if (!userId) return
    this.casQuarantinedEpochByUserId.set(userId, getFirebaseSessionEpoch())
    this.lastRevisionByUserId.delete(userId)
    this.lastContentHashByUserId.delete(userId)
    this.lastEpochByUserId.delete(userId)
    this.lastAmbiguousWriteByUserId.delete(userId)
  }

  private isQuarantinedInEpoch(uid: string, epoch: number): boolean {
    return this.casQuarantinedEpochByUserId.get(uid) === epoch
  }

  private commitRevisionCache(uid: string, revision: number, contentHash: string, epoch: number): void {
    if (getFirebaseSessionEpoch() !== epoch) return
    this.lastRevisionByUserId.set(uid, Math.trunc(revision))
    this.lastContentHashByUserId.set(uid, contentHash)
    this.lastEpochByUserId.set(uid, epoch)
  }

  private async resolveCloudAuthContext(): Promise<CloudAuthContext | null> {
    const config = this.explicitConfig ?? getFirebaseConfig()
    if (!config) return null
    const initialSession = readFirebaseSession()
    if (!initialSession) return null
    const idToken = await this.ensureIdTokenFn(config, this.fetchFn)
    if (!idToken) return null
    const activeSession = readFirebaseSession() ?? initialSession
    return { config, session: activeSession, idToken }
  }

  private async sendFirestoreRequest(
    url: string,
    init: RequestInit,
    config: FirebaseConfig,
    initialIdToken: string,
  ): Promise<Response> {
    const firstTimeout = createFirestoreTimeout(FIRESTORE_REQUEST_TIMEOUT_MS)
    const fetchCall = this.fetchFn
    try {
      const firstResponse = await fetchCall(url, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string>),
          Authorization: `Bearer ${initialIdToken}`,
        },
        ...(firstTimeout.signal ? { signal: firstTimeout.signal } : {}),
      })
      if (firstResponse.status !== 401 || this.ensureIdTokenFn !== ensureFreshFirebaseIdToken) {
        return firstResponse
      }
      const refreshedToken = await forceRefreshFirebaseIdToken(config, this.fetchFn)
      if (!refreshedToken) {
        return firstResponse
      }
      const retryTimeout = createFirestoreTimeout(FIRESTORE_REQUEST_TIMEOUT_MS)
      try {
        return await fetchCall(url, {
          ...init,
          headers: {
            ...(init.headers as Record<string, string>),
            Authorization: `Bearer ${refreshedToken}`,
          },
          ...(retryTimeout.signal ? { signal: retryTimeout.signal } : {}),
        })
      } finally {
        retryTimeout.clear()
      }
    } finally {
      firstTimeout.clear()
    }
  }

  private async fetchSaveDocument(ctx: CloudAuthContext, epoch: number): Promise<CloudSaveLoadResult> {
    const uid = ctx.session.uid
    const docUrl = buildFirestoreDocUrl(ctx.config.projectId, uid)
    try {
      const response = await this.sendFirestoreRequest(docUrl, { method: 'GET', headers: {} }, ctx.config, ctx.idToken)
      if (response.status === 404) {
        if (getFirebaseSessionEpoch() === epoch) {
          this.setCachedRevision(uid, 0)
          this.lastContentHashByUserId.delete(uid)
        }
        return { ok: true, found: false, revision: 0 }
      }
      if (!response.ok) {
        return { ok: false, found: false, revision: 0, reason: `http_${response.status}` }
      }
      const rawText = await response.text()
      const doc = rawText ? (JSON.parse(rawText) as FirestoreDocumentResponse) : null
      const fields = doc?.fields
      const payloadJson = fields?.payloadJson?.stringValue
      if (typeof payloadJson !== 'string' || !payloadJson.trim()) {
        return { ok: false, found: false, revision: 0, reason: 'invalid_cloud_payload' }
      }
      const revision = parseFirestoreInt(fields?.revision, 0)
      const schemaVersion = parseFirestoreInt(fields?.schemaVersion, 3)
      const savedAtMs = parseFirestoreInt(fields?.savedAtMs, 0)
      const payload = parseEnvelopeJson(payloadJson, savedAtMs)
      if (!payload) {
        return { ok: false, found: false, revision: 0, reason: 'corrupt_cloud_payload' }
      }
      this.commitRevisionCache(uid, revision, computeFirebaseContentHash(payload), epoch)
      return {
        ok: true,
        found: true,
        revision,
        schemaVersion,
        payload,
        payloadHash: fields?.clientHash?.stringValue,
        savedAtMs: savedAtMs || payload.savedAtMs,
      }
    } catch {
      return { ok: false, found: false, revision: 0, reason: 'cloud_network_error' }
    }
  }

  public async loadCharacterSaveV3(): Promise<CloudSaveLoadResult> {
    const initialUid = readFirebaseSession()?.uid
    if (initialUid) {
      const pending = this.pendingCheckpointByUserId.get(initialUid)
      if (pending) await pending.catch(() => {})
    }
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx) {
      return { ok: false, found: false, revision: 0, reason: 'unauthenticated_or_offline' }
    }
    const uid = ctx.session.uid
    const epoch = getFirebaseSessionEpoch()
    const marker = readPendingUnloadWrite(uid)
    let result = await this.fetchSaveDocument(ctx, epoch)
    const markerMatchesStale =
      Boolean(marker) &&
      result.ok &&
      ((!result.found && marker!.fromRev === 0) || (result.found && result.revision === marker!.fromRev))
    if (markerMatchesStale) {
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 350))
      if (getFirebaseSessionEpoch() === epoch) {
        result = await this.fetchSaveDocument(ctx, epoch)
      }
    }
    clearPendingUnloadWrite()
    return result
  }

  public checkpointCharacterSaveV3(input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult> {
    if (input.keepalive) {
      return this.executeKeepaliveCheckpoint(input)
    }
    const uid = readFirebaseSession()?.uid
    if (!uid) {
      return this.executeCheckpoint(input, 0)
    }
    const previous = this.pendingCheckpointByUserId.get(uid)
    const meta = {
      contentHash: computeFirebaseContentHash(input.envelope),
      abortController: typeof AbortController !== 'undefined' ? new AbortController() : null,
      networkDispatched: false,
    }
    const run = async (): Promise<CloudSaveCheckpointResult> => {
      if (previous) {
        await previous.catch(() => {})
      }
      if (meta.abortController?.signal.aborted) {
        return { ok: true, skipped: true, revision: this.getCachedRevision(uid) }
      }
      return this.executeCheckpoint(input, 0, meta)
    }
    const active = run().finally(() => {
      if (this.pendingCheckpointByUserId.get(uid) === active) {
        this.pendingCheckpointByUserId.delete(uid)
      }
      if (this.pendingInFlightMetaByUserId.get(uid) === meta) {
        this.pendingInFlightMetaByUserId.delete(uid)
      }
    })
    this.pendingCheckpointByUserId.set(uid, active)
    this.pendingInFlightMetaByUserId.set(uid, meta)
    return active
  }

  private resolveKeepalivePayload(input: {
    readonly uid: string
    readonly nextRevision: number
    readonly envelope: CloudSaveCheckpointInput['envelope']
  }): { readonly contentHash: string; readonly requestBody: string; readonly bodyBytes: number } | { readonly reason: string; readonly skipped?: boolean } {
    const { uid, nextRevision, envelope } = input
    let contentHash = computeFirebaseContentHash(envelope)
    let payloadJson = JSON.stringify(envelope)
    if (payloadJson.length > MAX_PAYLOAD_JSON_CHARS) return { reason: 'payload_too_large' }
    let built = buildFirestorePatchPayload({
      uid,
      payloadJson,
      contentHash,
      nextRevision,
      savedAtMs: envelope.savedAtMs,
    })
    if (built.bodyBytes >= KEEPALIVE_MAX_BYTES) {
      const compacted = compactEnvelopeForKeepalive(envelope)
      if (compacted) {
        contentHash = computeFirebaseContentHash(compacted)
        payloadJson = JSON.stringify(compacted)
        built = buildFirestorePatchPayload({
          uid,
          payloadJson,
          contentHash,
          nextRevision,
          savedAtMs: compacted.savedAtMs,
        })
      }
    }
    if (built.bodyBytes >= KEEPALIVE_MAX_BYTES) return { reason: 'keepalive_payload_too_large', skipped: true }
    return { contentHash, requestBody: built.requestBody, bodyBytes: built.bodyBytes }
  }

  private clearSupersededInFlight(uid: string, contentHash: string): { readonly skip: boolean; readonly superseded: boolean } {
    if (!this.pendingCheckpointByUserId.has(uid)) return { skip: false, superseded: false }
    const inFlight = this.pendingInFlightMetaByUserId.get(uid)
    if (!inFlight || inFlight.contentHash === contentHash) return { skip: true, superseded: false }
    const superseded = inFlight.networkDispatched
    inFlight.abortController?.abort()
    this.pendingCheckpointByUserId.delete(uid)
    this.pendingInFlightMetaByUserId.delete(uid)
    return { skip: false, superseded }
  }

  private async executeKeepaliveCheckpoint(input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult> {
    const config = this.explicitConfig ?? getFirebaseConfig()
    const session = readFirebaseSession()
    if (!config || !session) return { ok: false, reason: 'unauthenticated_or_offline' }
    const uid = session.uid
    const epoch = getFirebaseSessionEpoch()
    if (this.isQuarantinedInEpoch(uid, epoch)) return { ok: false, reason: 'cas_revision_mismatch' }
    const contentHash = computeFirebaseContentHash(input.envelope)
    const inFlightState = this.clearSupersededInFlight(uid, contentHash)
    if (inFlightState.skip) return { ok: true, skipped: true, revision: this.getCachedRevision(uid) }
    if (session.expiresAtMs <= Date.now()) return { ok: false, reason: 'unauthenticated_or_offline' }

    const expectedRevision = input.expectedRevision ?? this.getCachedRevision(uid)
    if (
      input.skipIfUnchanged &&
      expectedRevision > 0 &&
      this.lastEpochByUserId.get(uid) === epoch &&
      this.lastContentHashByUserId.get(uid) === contentHash
    ) {
      return { ok: true, skipped: true, revision: expectedRevision, schemaVersion: 3 }
    }
    const nextRevision = expectedRevision + 1
    const payload = this.resolveKeepalivePayload({ uid, nextRevision, envelope: input.envelope })
    if ('reason' in payload) {
      return payload.skipped
        ? { ok: false, skipped: true, reason: payload.reason }
        : { ok: false, reason: payload.reason }
    }
    const existsParam = expectedRevision === 0 ? 'currentDocument.exists=false' : 'currentDocument.exists=true'
    const patchUrl = `${buildFirestoreDocUrl(config.projectId, uid)}?${existsParam}`
    recordPendingUnloadWrite({ uid, fromRev: expectedRevision, toRev: nextRevision, contentHash: payload.contentHash })
    try {
      const response = await this.fetchFn(patchUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.idToken}` },
        body: payload.requestBody,
        keepalive: true,
      })
      if (response.status === 409 || response.status === 412 || response.status === 403) {
        clearPendingUnloadWrite()
        return {
          ok: false,
          reason: inFlightState.superseded ? 'unload_concurrent_write_race' : 'cas_revision_mismatch',
        }
      }
      if (!response.ok) {
        clearPendingUnloadWrite()
        return { ok: false, reason: `http_${response.status}` }
      }
      const text = await response.text()
      const doc = text ? (JSON.parse(text) as FirestoreDocumentResponse) : null
      const rev = parseFirestoreInt(doc?.fields?.revision, nextRevision)
      this.commitRevisionCache(uid, rev, payload.contentHash, epoch)
      return { ok: true, revision: rev, schemaVersion: 3 }
    } catch {
      clearPendingUnloadWrite()
      return { ok: false, reason: 'cloud_network_error' }
    }
  }

  private async handleConflictOrPermission(
    ctx: CloudAuthContext,
    epoch: number,
    expectedRevision: number,
    status: number,
    input: CloudSaveCheckpointInput,
    attempt: number,
  ): Promise<CloudSaveCheckpointResult> {
    const uid = ctx.session.uid
    const docUrl = buildFirestoreDocUrl(ctx.config.projectId, uid)
    try {
      const verifyRes = await this.sendFirestoreRequest(docUrl, { method: 'GET', headers: {} }, ctx.config, ctx.idToken)
      if (getFirebaseSessionEpoch() !== epoch) return { ok: false, reason: 'unauthenticated_or_offline' }
      if (verifyRes.status === 403) return { ok: false, reason: 'permission_denied' }
      if (verifyRes.status === 404) {
        if (expectedRevision > 0 && attempt < 1) {
          this.setCachedRevision(uid, 0)
          return this.executeCheckpoint({ ...input, expectedRevision: 0 }, attempt + 1)
        }
        return { ok: false, reason: 'rule_validation_rejected' }
      }
      if (!verifyRes.ok) {
        return { ok: false, reason: status === 403 ? `http_${verifyRes.status}` : 'cas_revision_mismatch' }
      }
      const rawText = await verifyRes.text()
      const doc = rawText ? (JSON.parse(rawText) as FirestoreDocumentResponse) : null
      const serverRevision = parseFirestoreInt(doc?.fields?.revision, 0)
      const serverClientHash = doc?.fields?.clientHash?.stringValue ?? ''
      const ambiguous = this.lastAmbiguousWriteByUserId.get(uid)
      if (ambiguous && serverRevision === ambiguous.nextRevision && serverClientHash === ambiguous.contentHash) {
        this.lastAmbiguousWriteByUserId.delete(uid)
        this.setCachedRevision(uid, serverRevision)
        if (attempt < 1) {
          return this.executeCheckpoint({ ...input, expectedRevision: serverRevision }, attempt + 1)
        }
      }
      if (serverRevision !== expectedRevision || expectedRevision === 0) {
        this.lastAmbiguousWriteByUserId.delete(uid)
        if (input.expectedRevision === undefined) this.casQuarantinedEpochByUserId.set(uid, epoch)
        return { ok: false, reason: 'cas_revision_mismatch', serverRevision }
      }
      return { ok: false, reason: 'rule_validation_rejected', serverRevision }
    } catch {
      if (status === 409 || status === 412) return { ok: false, reason: 'cas_revision_mismatch' }
      return { ok: false, reason: 'cloud_network_error' }
    }
  }

  private isUnchangedSinceLastSync(input: {
    readonly uid: string
    readonly epoch: number
    readonly expectedRevision: number
    readonly contentHash: string
    readonly skipIfUnchanged: boolean | undefined
  }): boolean {
    return Boolean(
      input.skipIfUnchanged &&
        input.expectedRevision > 0 &&
        this.lastEpochByUserId.get(input.uid) === input.epoch &&
        this.lastContentHashByUserId.get(input.uid) === input.contentHash,
    )
  }

  private buildCheckpointPatch(input: {
    readonly projectId: string
    readonly uid: string
    readonly expectedRevision: number
    readonly contentHash: string
    readonly envelope: CloudSaveCheckpointInput['envelope']
  }): { readonly patchUrl: string; readonly requestBody: string; readonly nextRevision: number } | null {
    const { projectId, uid, expectedRevision, contentHash, envelope } = input
    const payloadJson = JSON.stringify(envelope)
    const payloadBytes = new TextEncoder().encode(payloadJson).byteLength
    if (payloadJson.length > MAX_PAYLOAD_JSON_CHARS || payloadBytes > MAX_PAYLOAD_JSON_CHARS) return null
    const nextRevision = expectedRevision + 1
    const existsParam = expectedRevision === 0 ? 'currentDocument.exists=false' : 'currentDocument.exists=true'
    const patchUrl = `${buildFirestoreDocUrl(projectId, uid)}?${existsParam}`
    const { requestBody } = buildFirestorePatchPayload({
      uid,
      payloadJson,
      contentHash,
      nextRevision,
      savedAtMs: envelope.savedAtMs,
    })
    return { patchUrl, requestBody, nextRevision }
  }

  private async executeCheckpoint(
    input: CloudSaveCheckpointInput,
    attempt: number,
    inFlightMeta?: {
      readonly contentHash: string
      readonly abortController: AbortController | null
      networkDispatched: boolean
    },
  ): Promise<CloudSaveCheckpointResult> {
    const earlyUid = readFirebaseSession()?.uid
    const earlyEpoch = getFirebaseSessionEpoch()
    if (earlyUid && input.expectedRevision === undefined && this.isQuarantinedInEpoch(earlyUid, earlyEpoch)) {
      return { ok: false, reason: 'cas_revision_mismatch' }
    }
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx) return { ok: false, reason: 'unauthenticated_or_offline' }
    const uid = ctx.session.uid
    const epoch = getFirebaseSessionEpoch()
    if (input.expectedRevision === undefined && this.isQuarantinedInEpoch(uid, epoch)) {
      return { ok: false, reason: 'cas_revision_mismatch' }
    }

    const expectedRevision = input.expectedRevision ?? this.getCachedRevision(uid)
    const contentHash = computeFirebaseContentHash(input.envelope)
    if (this.isUnchangedSinceLastSync({
      uid, epoch, expectedRevision, contentHash, skipIfUnchanged: input.skipIfUnchanged,
    })) {
      return { ok: true, skipped: true, revision: expectedRevision, schemaVersion: 3 }
    }

    const patch = this.buildCheckpointPatch({
      projectId: ctx.config.projectId, uid, expectedRevision, contentHash, envelope: input.envelope,
    })
    if (!patch) return { ok: false, reason: 'payload_too_large' }
    const { patchUrl, requestBody, nextRevision } = patch

    if (inFlightMeta?.abortController?.signal.aborted) {
      return { ok: true, skipped: true, revision: expectedRevision }
    }
    if (inFlightMeta) inFlightMeta.networkDispatched = true
    let response: Response
    try {
      response = await this.sendFirestoreRequest(
        patchUrl,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: requestBody },
        ctx.config,
        ctx.idToken,
      )
    } catch {
      if (inFlightMeta?.abortController?.signal.aborted) {
        return { ok: true, skipped: true, revision: expectedRevision }
      }
      if (getFirebaseSessionEpoch() === epoch) {
        this.lastAmbiguousWriteByUserId.set(uid, { expectedRevision, nextRevision, contentHash })
      }
      return { ok: false, reason: 'cloud_network_error' }
    }

    if (response.status === 409 || response.status === 412 || response.status === 403) {
      return this.handleConflictOrPermission(ctx, epoch, expectedRevision, response.status, input, attempt)
    }
    if (!response.ok) return { ok: false, reason: `http_${response.status}` }

    const text = await response.text()
    const doc = text ? (JSON.parse(text) as FirestoreDocumentResponse) : null
    const rev = parseFirestoreInt(doc?.fields?.revision, nextRevision)
    if (getFirebaseSessionEpoch() === epoch) {
      this.lastAmbiguousWriteByUserId.delete(uid)
      this.commitRevisionCache(uid, rev, contentHash, epoch)
    }
    return { ok: true, revision: rev, schemaVersion: 3 }
  }
}

export const defaultFirebaseCloudSaveService = new FirebaseCloudSaveService()
