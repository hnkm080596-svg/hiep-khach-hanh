// Detects whether a stored auth session or local Save v3 exists for one-click Continue.

import type { AuthSession } from '@/services/auth/AuthService'
import { isCloudOnlySaveMode } from '@/services/firebase/FirebaseConfig'
import { clearFirebaseSession } from '@/services/firebase/FirebaseSession'
import {
  clearSharedCloudMemoryStorage,
  LocalSaveRepository,
  resolveActiveSaveStorage,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import { SaveCoordinator } from '@/services/save/SaveCoordinator'
import { clearSupabaseSession, readSupabaseSession } from '@/services/supabase/SupabaseSession'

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

export interface ResumeCandidate {
  readonly session: AuthSession
  readonly name: string
  readonly stored: boolean
  readonly pendingUpgradeLoginId?: string
}

const RESET_NOTICE_KEY = 'hiep_khach_hanh.reset_notice.v1'

export function readResumeCandidate(): ResumeCandidate | null {
  if (isCloudOnlySaveMode()) {
    return null
  }
  const stored = readSupabaseSession()
  const saveResult = new LocalSaveRepository(
    resolveActiveSaveStorage(),
    resolveLocalSaveKey(stored?.userId, stored?.mode),
  ).loadEnvelope()
  const hasLocalSave = saveResult.ok && saveResult.raw !== null

  if (!stored && !hasLocalSave) {
    return null
  }

  const session: AuthSession = stored
    ? {
        sessionId: stored.sessionId,
        mode: stored.mode ?? 'guest',
        userId: stored.userId,
        loginId: stored.loginId ?? stored.pendingUpgrade?.loginId,
      }
    : {
        sessionId: crypto.randomUUID(),
        mode: 'guest',
      }

  return {
    session,
    name: stored?.loginId ?? '',
    stored: Boolean(stored),
    pendingUpgradeLoginId: stored?.pendingUpgrade?.loginId,
  }
}

export function clearSavedJourneyForReset(userId?: string | null, authMode?: string | null): void {
  if (isCloudOnlySaveMode()) {
    clearSharedCloudMemoryStorage()
    clearFirebaseSession()
    clearSupabaseSession()
    return
  }
  const stored = readSupabaseSession()
  const resolvedMode = authMode ?? stored?.mode
  const resolvedUserId = userId ?? stored?.userId
  new LocalSaveRepository(resolveActiveSaveStorage(), resolveLocalSaveKey(resolvedUserId, resolvedMode)).clear()
  if (stored?.mode === 'guest') {
    clearSupabaseSession()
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
