// Tab-scoped sessionStorage persistence for Firebase Auth sessions (never localStorage).

export interface StoredFirebaseSession {
  readonly uid: string
  readonly loginId: string
  readonly idToken: string
  readonly refreshToken: string
  readonly expiresAtMs: number
}

export interface PendingUnloadWriteMarker {
  readonly uid: string
  readonly fromRev: number
  readonly toRev: number
  readonly contentHash: string
  readonly atMs: number
}

const FIREBASE_SESSION_KEY = 'hiep_khach_hanh.firebase_session.v1'
const FIREBASE_SESSION_PREFIX = 'hiep_khach_hanh.firebase_session'
const FIREBASE_CHANNEL_NAME = 'hiep_khach_hanh.firebase.session.channel'
const UNLOAD_WRITE_MARKER_KEY = 'hiep_khach_hanh.firebase_unload_write.v1'
const UNLOAD_MARKER_TTL_MS = 5_000

const tabInstanceId =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Math.random().toString(36).slice(2)}_${Date.now()}`

let memorySessionSlot: string | null = null
let memoryUnloadSlot: string | null = null
let sessionEpoch = 0
let firebaseChannel: BroadcastChannel | null = null
let supersededByTabClaim = false

function readSessionSlot(): string | null {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return sessionStorage.getItem(FIREBASE_SESSION_KEY)
    }
  } catch {
    // Fall back to tab memory when sessionStorage is restricted.
  }
  return memorySessionSlot
}

function writeSessionSlot(serialized: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(FIREBASE_SESSION_KEY, serialized)
      memorySessionSlot = null
      return
    }
  } catch {
    // Fall back to tab memory when sessionStorage is restricted.
  }
  memorySessionSlot = serialized
}

function removeSessionSlot(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(FIREBASE_SESSION_KEY)
    }
  } catch {
    // Ignore restricted sessionStorage errors during cleanup.
  }
  memorySessionSlot = null
}

function ensureFirebaseChannel(): BroadcastChannel | null {
  if (firebaseChannel) return firebaseChannel
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    firebaseChannel = new BroadcastChannel(FIREBASE_CHANNEL_NAME)
    firebaseChannel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { readonly uid?: unknown; readonly tabId?: unknown } | null
      if (!data || typeof data.uid !== 'string' || typeof data.tabId !== 'string') return
      const current = readFirebaseSession()
      if (current?.uid && data.uid === current.uid && data.tabId !== tabInstanceId) {
        supersededByTabClaim = true
        sessionEpoch += 1
      }
    }
    return firebaseChannel
  } catch {
    return null
  }
}

export function getFirebaseSessionEpoch(): number {
  return sessionEpoch
}

export function isFirebaseSessionSupersededByOtherTab(): boolean {
  return supersededByTabClaim
}

export function resetFirebaseTabSupersession(): void {
  supersededByTabClaim = false
}

export function claimFirebaseTabSession(uid: string): void {
  const normalized = uid.trim()
  if (!normalized) return
  supersededByTabClaim = false
  try {
    ensureFirebaseChannel()?.postMessage({ uid: normalized, tabId: tabInstanceId })
  } catch {
    // Ignore closed or restricted BroadcastChannel environments.
  }
}

export function recordPendingUnloadWrite(marker: Omit<PendingUnloadWriteMarker, 'atMs'>): void {
  const serialized = JSON.stringify({ ...marker, atMs: Date.now() })
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(UNLOAD_WRITE_MARKER_KEY, serialized)
      memoryUnloadSlot = null
      return
    }
  } catch {
    // Fall through to in-memory slot.
  }
  memoryUnloadSlot = serialized
}

export function readPendingUnloadWrite(uid: string): PendingUnloadWriteMarker | null {
  let raw: string | null = memoryUnloadSlot
  try {
    if (typeof sessionStorage !== 'undefined') {
      raw = sessionStorage.getItem(UNLOAD_WRITE_MARKER_KEY)
    }
  } catch {
    raw = memoryUnloadSlot
  }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<PendingUnloadWriteMarker>
    if (
      parsed.uid !== uid ||
      typeof parsed.fromRev !== 'number' ||
      typeof parsed.toRev !== 'number' ||
      typeof parsed.contentHash !== 'string' ||
      typeof parsed.atMs !== 'number'
    ) {
      return null
    }
    if (Date.now() - parsed.atMs > UNLOAD_MARKER_TTL_MS) return null
    return {
      uid: parsed.uid,
      fromRev: parsed.fromRev,
      toRev: parsed.toRev,
      contentHash: parsed.contentHash,
      atMs: parsed.atMs,
    }
  } catch {
    return null
  }
}

export function clearPendingUnloadWrite(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(UNLOAD_WRITE_MARKER_KEY)
    }
  } catch {
    // Ignore restricted sessionStorage errors.
  }
  memoryUnloadSlot = null
}

export function readFirebaseSession(): StoredFirebaseSession | null {
  const raw = readSessionSlot()
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<StoredFirebaseSession>
    if (
      typeof parsed.uid !== 'string' ||
      parsed.uid.trim().length === 0 ||
      typeof parsed.idToken !== 'string' ||
      parsed.idToken.trim().length === 0 ||
      typeof parsed.refreshToken !== 'string' ||
      parsed.refreshToken.trim().length === 0
    ) {
      return null
    }
    return {
      uid: parsed.uid,
      loginId: typeof parsed.loginId === 'string' ? parsed.loginId : '',
      idToken: parsed.idToken,
      refreshToken: parsed.refreshToken,
      expiresAtMs:
        typeof parsed.expiresAtMs === 'number' && Number.isFinite(parsed.expiresAtMs)
          ? parsed.expiresAtMs
          : 0,
    }
  } catch {
    return null
  }
}

export function writeFirebaseSession(session: StoredFirebaseSession): void {
  const prev = readFirebaseSession()
  if (prev && prev.uid !== session.uid) {
    sessionEpoch += 1
  }
  supersededByTabClaim = false
  writeSessionSlot(
    JSON.stringify({
      uid: session.uid,
      loginId: session.loginId,
      idToken: session.idToken,
      refreshToken: session.refreshToken,
      expiresAtMs: session.expiresAtMs,
    }),
  )
}

export function clearFirebaseSession(): void {
  removeSessionSlot()
  clearPendingUnloadWrite()
  supersededByTabClaim = false
  sessionEpoch += 1
}

export function clearAllFirebaseSessions(): void {
  removeSessionSlot()
  clearPendingUnloadWrite()
  supersededByTabClaim = false
  try {
    firebaseChannel?.close?.()
  } catch {
    // Ignore closed channel errors during cleanup.
  }
  firebaseChannel = null
  try {
    if (typeof sessionStorage !== 'undefined') {
      const keysToRemove: string[] = []
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i)
        if (key && key.startsWith(FIREBASE_SESSION_PREFIX)) {
          keysToRemove.push(key)
        }
      }
      for (const key of keysToRemove) {
        sessionStorage.removeItem(key)
      }
    }
  } catch {
    // Ignore restricted sessionStorage errors during cleanup.
  }
  sessionEpoch += 1
}
