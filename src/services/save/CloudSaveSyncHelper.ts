// Authenticated Cloud Save reconciliation and CAS-safe checkpoint helper.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import type { AuthenticationMode, AuthSession } from '@/services/auth/AuthService'
import { isCloudOnlySaveMode, resolveBackendMode } from '@/services/firebase/FirebaseConfig'
import { isFirebaseSessionSupersededByOtherTab } from '@/services/firebase/FirebaseSession'
import {
  getSharedCloudMemoryStorage,
  LocalSaveRepository,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import { SaveCoordinator } from '@/services/save/SaveCoordinator'
import {
  createCloudSaveService,
  type CloudSaveServiceLike,
} from '@/services/save/CloudSaveServiceFactory'
import type { CloudSaveLoadResult } from '@/services/supabase/SupabaseCloudSaveService'
import { isSupabaseSessionSupersededByOtherTab } from '@/services/supabase/SupabaseSession'

export type { CloudSaveServiceLike }

export interface ReconcileCloudSaveInput {
  readonly session: Pick<AuthSession, 'mode' | 'userId'>
  readonly cloudService?: CloudSaveServiceLike
  readonly createLocalRepo?: (userId: string) => LocalSaveRepository
  readonly cloudOnly?: boolean
}

export interface ReconcileCloudSaveResult {
  readonly source:
    | 'guest_local'
    | 'cloud_hydrated'
    | 'pulled_cloud'
    | 'local_newer'
    | 'cloud_empty_or_unavailable'
    | 'none'
    | 'cloud_unavailable'
    | 'cloud_payload_invalid'
  readonly localUpdatedFromCloud: boolean
  readonly quarantined: boolean
  readonly revision: number
}

export interface CloudCheckpointInput {
  readonly getEnvelope: () => SaveEnvelopeV1 | null
  readonly userId?: string | null
  readonly authMode?: AuthenticationMode
  readonly keepalive?: boolean
  readonly skipIfUnchanged?: boolean
  readonly cloudService?: CloudSaveServiceLike
  readonly onCasConflictQuarantine?: (serverRevision: number | undefined) => void
}

export interface CloudCheckpointResult {
  readonly ok: boolean
  readonly skipped?: boolean
  readonly retriedAfterCas?: boolean
  readonly revision?: number
  readonly serverRevision?: number
  readonly reason?: string
}

async function reconcileCloudOnlySave(
  userId: string,
  mode: AuthenticationMode,
  cloudService: CloudSaveServiceLike,
  repo: LocalSaveRepository,
  saveCoord: SaveCoordinator,
): Promise<ReconcileCloudSaveResult> {
  if (mode === 'register') {
    repo.clearQuarantineLock()
    repo.clear()
    cloudService.setCachedRevision(userId, 0)
    return {
      source: 'none',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    }
  }

  let cloudRes: CloudSaveLoadResult
  try {
    cloudRes = await cloudService.loadCharacterSaveV3()
  } catch {
    return {
      source: 'cloud_unavailable',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    }
  }

  if (!cloudRes.ok) {
    return {
      source: 'cloud_unavailable',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: cloudRes.revision ?? 0,
    }
  }

  if (!cloudRes.found || !cloudRes.payload) {
    repo.clearQuarantineLock()
    repo.clear()
    cloudService.setCachedRevision(userId, 0)
    return {
      source: 'none',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    }
  }

  cloudService.setCachedRevision(userId, cloudRes.revision)
  const validatedCloud = saveCoord.parseAndValidateEnvelope(cloudRes.payload)
  if (!validatedCloud.ok || !validatedCloud.envelope) {
    repo.clear()
    return {
      source: 'cloud_payload_invalid',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: cloudRes.revision,
    }
  }

  repo.clearQuarantineLock()
  repo.saveRaw(validatedCloud.envelope)
  return {
    source: 'pulled_cloud',
    localUpdatedFromCloud: true,
    quarantined: false,
    revision: cloudRes.revision,
  }
}

export async function reconcileAuthenticatedCloudSave(
  input: ReconcileCloudSaveInput,
): Promise<ReconcileCloudSaveResult> {
  const cloudOnly = input.cloudOnly ?? isCloudOnlySaveMode()
  const userId = input.session.userId?.trim()
  if (!userId || input.session.mode === 'guest') {
    return {
      source: cloudOnly ? 'cloud_unavailable' : 'guest_local',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    }
  }

  const repo = input.createLocalRepo
    ? input.createLocalRepo(userId)
    : new LocalSaveRepository(
        cloudOnly ? getSharedCloudMemoryStorage() : undefined,
        resolveLocalSaveKey(userId),
      )
  const saveCoord = new SaveCoordinator(repo)
  const cloudService = input.cloudService ?? createCloudSaveService()

  if (cloudOnly) {
    return reconcileCloudOnlySave(userId, input.session.mode, cloudService, repo, saveCoord)
  }

  const localRes = saveCoord.loadFromRepository()
  const localCompleted = Boolean(localRes.ok && localRes.slices?.player.characterCreated === true)
  const localSavedAtMs = localRes.ok && localRes.envelope ? localRes.envelope.savedAtMs : -1

  if (input.session.mode === 'register') {
    return {
      source: 'cloud_empty_or_unavailable',
      localUpdatedFromCloud: false,
      quarantined: repo.isQuarantineLocked(),
      revision: 0,
    }
  }

  let cloudRes: CloudSaveLoadResult
  try {
    cloudRes = await cloudService.loadCharacterSaveV3()
  } catch {
    return {
      source: 'cloud_unavailable',
      localUpdatedFromCloud: false,
      quarantined: repo.isQuarantineLocked(),
      revision: 0,
    }
  }

  if (!cloudRes.ok) {
    return {
      source: 'cloud_unavailable',
      localUpdatedFromCloud: false,
      quarantined: repo.isQuarantineLocked(),
      revision: cloudRes.revision ?? 0,
    }
  }

  if (!cloudRes.found || !cloudRes.payload) {
    return {
      source: 'cloud_empty_or_unavailable',
      localUpdatedFromCloud: false,
      quarantined: repo.isQuarantineLocked(),
      revision: cloudRes.revision ?? 0,
    }
  }

  cloudService.setCachedRevision(userId, cloudRes.revision)
  const validatedCloud = saveCoord.parseAndValidateEnvelope(cloudRes.payload)
  if (!validatedCloud.ok || !validatedCloud.envelope) {
    return {
      source: 'cloud_empty_or_unavailable',
      localUpdatedFromCloud: false,
      quarantined: repo.isQuarantineLocked(),
      revision: cloudRes.revision,
    }
  }

  const cloudSavedAtMs = cloudRes.savedAtMs ?? validatedCloud.envelope.savedAtMs ?? 0
  if (!localRes.ok || !localCompleted || cloudSavedAtMs >= localSavedAtMs) {
    repo.clearQuarantineLock()
    repo.saveRaw(validatedCloud.envelope)
    return {
      source: 'cloud_hydrated',
      localUpdatedFromCloud: true,
      quarantined: false,
      revision: cloudRes.revision,
    }
  }

  return {
    source: 'local_newer',
    localUpdatedFromCloud: false,
    quarantined: false,
    revision: cloudRes.revision,
  }
}

export async function checkpointSessionToCloudWithCasRetry(
  input: CloudCheckpointInput,
): Promise<CloudCheckpointResult> {
  const userId = input.userId?.trim()
  if (!userId || !input.authMode || input.authMode === 'guest') {
    return { ok: true, skipped: true }
  }

  const mode = resolveBackendMode()
  if (
    (mode === 'supabase' && isSupabaseSessionSupersededByOtherTab()) ||
    (mode === 'firebase' && isFirebaseSessionSupersededByOtherTab())
  ) {
    input.onCasConflictQuarantine?.(undefined)
    return { ok: false, reason: 'superseded_by_another_tab' }
  }

  const envelope = input.getEnvelope()
  if (!envelope) {
    return { ok: false, skipped: true, reason: 'missing_envelope' }
  }

  const cloudService = input.cloudService ?? createCloudSaveService()
  const opts = {
    ...(input.keepalive ? { keepalive: true } : {}),
    ...(input.skipIfUnchanged ? { skipIfUnchanged: true } : {}),
  }
  try {
    const first = await cloudService.checkpointCharacterSaveV3({ envelope, ...opts })
    if (first.ok) {
      return {
        ok: true,
        ...(first.skipped ? { skipped: true } : {}),
        revision: first.revision,
      }
    }
    if (first.reason === 'cas_revision_mismatch' || first.reason === 'revision_conflict') {
      input.onCasConflictQuarantine?.(first.serverRevision)
      return {
        ok: false,
        reason: first.reason,
        serverRevision: first.serverRevision,
      }
    }
    return {
      ok: false,
      reason: first.reason,
      serverRevision: first.serverRevision,
    }
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
    }
  }
}
