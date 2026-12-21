// Detects whether a stored auth session or local Save v3 exists for one-click Continue across Backend 1A ('local' | 'firebase').

import type { AuthSession } from '@/services/auth/AuthService'
import { clearLocalAuthSession, readLocalAuthSession } from '@/services/auth/MockAuthService'
import { resolveBackendMode } from '@/services/backend/BackendMode'
import {
  isCloudOnlySaveMode,
  type FirebaseEnv,
} from '@/services/firebase/FirebaseConfig'
import { clearFirebaseSession, readFirebaseSession } from '@/services/firebase/FirebaseSession'
import {
  clearSharedCloudMemoryStorage,
  LocalSaveRepository,
  resolveActiveSaveStorage,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import { SaveCoordinator } from '@/services/save/SaveCoordinator'

export interface LocalCharacterSaveStatus {
  readonly completed: boolean
  readonly quarantined: boolean
}

export function inspectLocalCharacterSave(
  userId?: string | null,
  authMode?: string | null,
): LocalCharacterSaveStatus {
  const repo = new LocalSaveRepository(resolveActiveSaveStorage(), resolveLocalSaveKey(userId, authMode))
  const saveCoord = new SaveCoordinator(repo)
  const loadRes = saveCoord.loadFromRepository()
  if (!loadRes.ok) {
    return { completed: false, quarantined: repo.isQuarantineLocked() }
  }
  return {
    completed: Boolean(loadRes.slices?.player.characterCreated === true),
    quarantined: false,
  }
}

export function readStoredBackendAuthSession(env?: FirebaseEnv): AuthSession | null {
  const mode = resolveBackendMode(env)
  if (mode === 'firebase') {
    const fb = readFirebaseSession()
    if (!fb || !fb.uid.trim()) return null
    return {
      sessionId: `firebase_${fb.uid.trim()}`,
      mode: 'login',
      userId: fb.uid.trim(),
      loginId: fb.loginId,
    }
  }
  return readLocalAuthSession()
}

export function hasValidStoredBackendSession(env?: FirebaseEnv): boolean {
  return readStoredBackendAuthSession(env) !== null
}

export interface ResumeCandidate {
  readonly session: AuthSession
  readonly name: string
  readonly stored: boolean
  readonly pendingUpgradeLoginId?: string
}

const RESET_NOTICE_KEY = 'hiep_khach_hanh.reset_notice.v1'

export function readResumeCandidate(env?: FirebaseEnv): ResumeCandidate | null {
  if (isCloudOnlySaveMode(env)) {
    return null
  }
  const stored = readStoredBackendAuthSession(env)
  const saveResult = new LocalSaveRepository(
    resolveActiveSaveStorage(env),
    resolveLocalSaveKey(stored?.userId, stored?.mode),
  ).loadEnvelope()
  const hasLocalSave = saveResult.ok && saveResult.raw !== null

  if (!stored && !hasLocalSave) {
    return null
  }

  const session: AuthSession = stored
    ? {
        sessionId: stored.sessionId,
        mode: stored.mode,
        userId: stored.userId,
        loginId: stored.loginId,
      }
    : {
        sessionId: crypto.randomUUID(),
        mode: 'guest',
      }

  return {
    session,
    name: stored?.loginId ?? '',
    stored: Boolean(stored),
  }
}

export function clearSavedJourneyForReset(
  userId?: string | null,
  authMode?: string | null,
  env?: FirebaseEnv,
): void {
  if (isCloudOnlySaveMode(env)) {
    clearSharedCloudMemoryStorage()
    clearFirebaseSession()
    clearLocalAuthSession()
    return
  }
  const stored = readStoredBackendAuthSession(env)
  const resolvedMode = authMode ?? stored?.mode
  const resolvedUserId = userId ?? stored?.userId
  new LocalSaveRepository(resolveActiveSaveStorage(env), resolveLocalSaveKey(resolvedUserId, resolvedMode)).clear()
  if (resolveBackendMode(env) === 'firebase') {
    clearFirebaseSession()
  } else {
    clearLocalAuthSession()
  }
}

export function consumeResetNotice(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false
    const flagged = sessionStorage.getItem(RESET_NOTICE_KEY) === '1'
    sessionStorage.removeItem(RESET_NOTICE_KEY)
    return flagged
  } catch {
    return false
  }
}
