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
  isFirebaseSessionSupersededByOtherTab,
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
  private readonly lastAmbiguousWriteByUserId = new Map<string, AmbiguousWriteRecord & { epoch: number }>()
  private readonly casQuarantinedEpochByUserId = new Map<string, number>()
  private readonly pendingCheckpointByUserId = new Map<string, Promise<CloudSaveCheckpointResult>>()
  private ownsSession(uid: string, epoch: number): boolean {
    return getFirebaseSessionEpoch() === epoch && readFirebaseSession()?.uid === uid && !isFirebaseSessionSupersededByOtherTab()
  }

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
    const epoch = getFirebaseSessionEpoch()
    const initialSession = readFirebaseSession()
    if (!initialSession || !this.ownsSession(initialSession.uid, epoch)) return null
    const idToken = await this.ensureIdTokenFn(config, this.fetchFn)
    if (!idToken || !this.ownsSession(initialSession.uid, epoch)) return null
    const activeSession = readFirebaseSession() ?? initialSession
    return { config, session: activeSession, idToken }
  }

  private async sendFirestoreRequest(
    url: string,
    init: RequestInit,
    config: FirebaseConfig,
    initialIdToken: string,
  ): Promise<Response> {
    const epoch = getFirebaseSessionEpoch()
    const uid = readFirebaseSession()?.uid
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
      if (!uid || !this.ownsSession(uid, epoch) || firstResponse.status !== 401 || this.ensureIdTokenFn !== ensureFreshFirebaseIdToken) {
        return firstResponse
      }
      const refreshedToken = await forceRefreshFirebaseIdToken(config, this.fetchFn)
      if (!refreshedToken || !this.ownsSession(uid, epoch)) {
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
    const startEpoch = getFirebaseSessionEpoch()
    const initialUid = readFirebaseSession()?.uid
    if (initialUid) {
      const pending = this.pendingCheckpointByUserId.get(startEpoch + ':' + initialUid)
      if (pending) await pending.catch(() => {})
      if (!this.ownsSession(initialUid, startEpoch)) return { ok: false, found: false, revision: 0, reason: 'unauthenticated_or_offline' }
    }
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx || ctx.session.uid !== initialUid || !this.ownsSession(ctx.session.uid, startEpoch)) {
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
    if (!this.ownsSession(uid, epoch)) return { ok: false, found: false, revision: 0, reason: 'unauthenticated_or_offline' }
    clearPendingUnloadWrite()
    return result
  }

  public checkpointCharacterSaveV3(input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult> {
    const uid = readFirebaseSession()?.uid
    const epoch = getFirebaseSessionEpoch()
    if (!uid || (input.ownerUid !== undefined && input.ownerUid !== uid) || !this.ownsSession(uid, epoch)) {
      return Promise.resolve({ ok: false, reason: 'unauthenticated_or_offline' })
    }
    // Serialize all CAS writes, including unload. Dispatch immediately when the queue is empty.
    const key = epoch + ':' + uid
    const previous = this.pendingCheckpointByUserId.get(key)
    const run = async (): Promise<CloudSaveCheckpointResult> => {
      if (previous) await previous.catch(() => {})
      if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
      return input.keepalive ? this.executeKeepaliveCheckpoint(input) : this.executeCheckpoint(input, 0)
    }
    const active = run().finally(() => {
      if (this.pendingCheckpointByUserId.get(key) === active) this.pendingCheckpointByUserId.delete(key)
    })
    this.pendingCheckpointByUserId.set(key, active)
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

  private async executeKeepaliveCheckpoint(input: CloudSaveCheckpointInput, attempt = 0): Promise<CloudSaveCheckpointResult> {
    const config = this.explicitConfig ?? getFirebaseConfig()
    const session = readFirebaseSession()
    if (!config || !session) return { ok: false, reason: 'unauthenticated_or_offline' }
    const uid = session.uid
    const epoch = getFirebaseSessionEpoch()
    if (this.isQuarantinedInEpoch(uid, epoch)) return { ok: false, reason: 'cas_revision_mismatch' }
    const contentHash = computeFirebaseContentHash(input.envelope)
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
      if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
      if (response.status === 409 || response.status === 412 || response.status === 403) {
        clearPendingUnloadWrite()
        return this.handleUnloadConflict(
          { config, session, idToken: session.idToken }, epoch, expectedRevision, response.status, input, attempt,
        )
      }
      if (!response.ok) {
        clearPendingUnloadWrite()
        return { ok: false, reason: `http_${response.status}` }
      }
      const text = await response.text()
      const doc = text ? (JSON.parse(text) as FirestoreDocumentResponse) : null
      const rev = parseFirestoreInt(doc?.fields?.revision, nextRevision)
      if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
      this.lastAmbiguousWriteByUserId.delete(uid)
      this.commitRevisionCache(uid, rev, payload.contentHash, epoch)
      return { ok: true, revision: rev, schemaVersion: 3 }
    } catch {
      if (this.ownsSession(uid, epoch)) {
        clearPendingUnloadWrite()
        this.lastAmbiguousWriteByUserId.set(uid, { epoch, expectedRevision, nextRevision, contentHash: payload.contentHash })
      }
      return { ok: false, reason: 'cloud_network_error' }
    }
  }

  private async handleUnloadConflict(
    ctx: CloudAuthContext,
    epoch: number,
    expectedRevision: number,
    status: number,
    input: CloudSaveCheckpointInput,
    attempt: number,
  ): Promise<CloudSaveCheckpointResult> {
    const previous = this.lastAmbiguousWriteByUserId.get(ctx.session.uid)
    if (attempt !== 0 || input.expectedRevision !== undefined || previous?.epoch !== epoch ||
        previous.expectedRevision !== expectedRevision) {
      return { ok: false, reason: 'cas_revision_mismatch' }
    }
    return this.handleConflictOrPermission(ctx, epoch, expectedRevision, status, input, attempt)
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
      if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
      if (verifyRes.status === 403) return { ok: false, reason: 'permission_denied' }
      if (verifyRes.status === 404) {
        if (!input.keepalive && expectedRevision > 0 && attempt < 1) {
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
      if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
      return this.resolveVerifiedRevision(doc, uid, epoch, expectedRevision, input, attempt)
    } catch {
      if (status === 409 || status === 412) return { ok: false, reason: 'cas_revision_mismatch' }
      return { ok: false, reason: 'cloud_network_error' }
    }
  }

  private async resolveVerifiedRevision(
    doc: FirestoreDocumentResponse | null,
    uid: string,
    epoch: number,
    expectedRevision: number,
    input: CloudSaveCheckpointInput,
    attempt: number,
  ): Promise<CloudSaveCheckpointResult> {
    const serverRevision = parseFirestoreInt(doc?.fields?.revision, 0)
    const serverClientHash = doc?.fields?.clientHash?.stringValue ?? ''
    const ambiguous = this.lastAmbiguousWriteByUserId.get(uid)
    if (ambiguous?.epoch === epoch && serverRevision === ambiguous.nextRevision && serverClientHash === ambiguous.contentHash) {
      this.lastAmbiguousWriteByUserId.delete(uid)
      this.setCachedRevision(uid, serverRevision)
      if (attempt < 1) {
        const retry = { ...input, expectedRevision: serverRevision }
        return input.keepalive ? this.executeKeepaliveCheckpoint(retry, attempt + 1) : this.executeCheckpoint(retry, attempt + 1)
      }
    }
    if (serverRevision !== expectedRevision || expectedRevision === 0) {
      this.lastAmbiguousWriteByUserId.delete(uid)
      if (input.expectedRevision === undefined) this.casQuarantinedEpochByUserId.set(uid, epoch)
      return { ok: false, reason: 'cas_revision_mismatch', serverRevision }
    }
    return { ok: false, reason: 'rule_validation_rejected', serverRevision }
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
  ): Promise<CloudSaveCheckpointResult> {
    const earlyUid = readFirebaseSession()?.uid
    const earlyEpoch = getFirebaseSessionEpoch()
    if (earlyUid && input.expectedRevision === undefined && this.isQuarantinedInEpoch(earlyUid, earlyEpoch)) {
      return { ok: false, reason: 'cas_revision_mismatch' }
    }
    const ctx = await this.resolveCloudAuthContext()
    if (!ctx || ctx.session.uid !== earlyUid || !this.ownsSession(ctx.session.uid, earlyEpoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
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

    let response: Response
    try {
      response = await this.sendFirestoreRequest(
        patchUrl,
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: requestBody },
        ctx.config,
        ctx.idToken,
      )
    } catch {
      if (getFirebaseSessionEpoch() === epoch) {
        this.lastAmbiguousWriteByUserId.set(uid, { epoch, expectedRevision, nextRevision, contentHash })
      }
      return { ok: false, reason: 'cloud_network_error' }
    }

    if (!this.ownsSession(uid, epoch)) return { ok: false, reason: 'unauthenticated_or_offline' }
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
