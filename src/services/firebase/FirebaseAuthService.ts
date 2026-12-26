// Firebase Identity Toolkit REST authentication adapter for cloud-only playtest.

import {
  isValidLoginId,
  isValidPassword,
  type AuthCredentials,
  type AuthErrorCode,
  type AuthLogoutOutcome,
  type AuthenticationMode,
  type AuthResult,
  type AuthService,
  type GuestUpgradeResult,
} from '@/services/auth/AuthService'
import { clearSharedCloudMemoryStorage } from '@/services/save/LocalSaveRepository'
import {
  defaultBrowserFetch,
  resolveBrowserSafeFetch,
  type FirebaseConfig,
} from './FirebaseConfig'
import {
  claimFirebaseTabSession,
  clearFirebaseSession,
  getFirebaseSessionEpoch,
  readFirebaseSession,
  resetFirebaseTabSupersession,
  writeFirebaseSession,
  type StoredFirebaseSession,
} from './FirebaseSession'

const IDENTITY_TOOLKIT_BASE = 'https://identitytoolkit.googleapis.com/v1'
const SECURE_TOKEN_BASE = 'https://securetoken.googleapis.com/v1'
const FIREBASE_REFRESH_SKEW_MS = 60_000
const FIREBASE_REQUEST_TIMEOUT_MS = 10_000

interface IdentityToolkitAuthResponse {
  readonly idToken?: string
  readonly refreshToken?: string
  readonly expiresIn?: string | number
  readonly localId?: string
}

interface SecureTokenRefreshResponse {
  readonly id_token?: string
  readonly refresh_token?: string
  readonly expires_in?: string | number
  readonly user_id?: string
  readonly idToken?: string
  readonly refreshToken?: string
  readonly expiresIn?: string | number
  readonly localId?: string
}

interface FirebaseErrorPayload {
  readonly error?: {
    readonly code?: number
    readonly message?: string
  }
}

const FIREBASE_ERROR_CODE_MAP: ReadonlyArray<readonly [string, AuthErrorCode]> = [
  ['EMAIL_EXISTS', 'id_taken'],
  ['INVALID_LOGIN_CREDENTIALS', 'invalid_credentials'],
  ['EMAIL_NOT_FOUND', 'invalid_credentials'],
  ['INVALID_PASSWORD', 'invalid_credentials'],
  ['USER_DISABLED', 'invalid_credentials'],
  ['INVALID_EMAIL', 'invalid_id'],
  ['WEAK_PASSWORD', 'weak_password'],
  ['TOO_MANY_ATTEMPTS_TRY_LATER', 'rate_limited'],
  ['OPERATION_NOT_ALLOWED', 'server_unavailable'],
  ['ADMIN_ONLY_OPERATION', 'server_unavailable'],
]

interface InflightFirebaseRefresh {
  readonly promise: Promise<string | null>
  readonly epoch: number
  readonly uid: string
  readonly apiKey: string
  readonly fetchFn: typeof fetch
}

let inflightRefresh: InflightFirebaseRefresh | null = null

function createRequestTimeout(timeoutMs: number): {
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

function accountEmail(loginId: string): string {
  return `${loginId.toLowerCase()}@accounts.hiep-khach-hanh.invalid`
}

function authError(code: AuthErrorCode): AuthResult {
  return {
    ok: false,
    code,
    message: `onboarding.auth.errors.${code}`,
  }
}

function parseExpiresInSeconds(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
  if (Number.isFinite(num) && num > 0) {
    return Math.trunc(num)
  }
  return 3600
}

function extractFirebaseErrorCode(payload: unknown, status: number): AuthErrorCode {
  const msg =
    typeof (payload as FirebaseErrorPayload | null)?.error?.message === 'string'
      ? (payload as FirebaseErrorPayload).error!.message!.trim().toUpperCase()
      : ''
  for (const [token, mapped] of FIREBASE_ERROR_CODE_MAP) {
    if (msg.startsWith(token) || msg.includes(token)) {
      return mapped
    }
  }
  if (status === 429) {
    return 'rate_limited'
  }
  return 'server_unavailable'
}

async function safeReadJson<T>(response: Response): Promise<T | null> {
  try {
    const text = await response.text()
    return text ? (JSON.parse(text) as T) : null
  } catch {
    return null
  }
}

async function performTokenRefresh(
  config: FirebaseConfig,
  session: StoredFirebaseSession,
  epoch: number,
  fetchFn: typeof fetch,
): Promise<string | null> {
  const url = `${SECURE_TOKEN_BASE}/token?key=${encodeURIComponent(config.apiKey)}`
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: session.refreshToken,
  }).toString()
  const timeout = createRequestTimeout(FIREBASE_REQUEST_TIMEOUT_MS)
  const fetchCall = resolveBrowserSafeFetch(fetchFn)
  try {
    const response = await fetchCall(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      ...(timeout.signal ? { signal: timeout.signal } : {}),
    })
    if (!response.ok) {
      const terminal = response.status === 400 || response.status === 401 || response.status === 403
      if (terminal && getFirebaseSessionEpoch() === epoch) {
        clearFirebaseSession()
      }
      return null
    }
    const data = await safeReadJson<SecureTokenRefreshResponse>(response)
    const nextIdToken = data?.id_token ?? data?.idToken ?? ''
    if (!nextIdToken.trim()) {
      return null
    }
    if (getFirebaseSessionEpoch() !== epoch) {
      return null
    }
    const nextRefreshToken = data?.refresh_token ?? data?.refreshToken ?? session.refreshToken
    const nextUid = data?.user_id ?? data?.localId ?? session.uid
    if (nextUid !== session.uid) {
      clearFirebaseSession()
      return null
    }
    const expiresInSec = parseExpiresInSeconds(data?.expires_in ?? data?.expiresIn)
    writeFirebaseSession({
      uid: nextUid,
      loginId: session.loginId,
      idToken: nextIdToken,
      refreshToken: nextRefreshToken,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    })
    return nextIdToken
  } catch {
    return null
  } finally {
    timeout.clear()
  }
}

function refreshSessionSingleFlight(
  config: FirebaseConfig,
  session: StoredFirebaseSession,
  fetchFn: typeof fetch,
): Promise<string | null> {
  const epoch = getFirebaseSessionEpoch()
  if (
    inflightRefresh &&
    inflightRefresh.epoch === epoch &&
    inflightRefresh.uid === session.uid &&
    inflightRefresh.apiKey === config.apiKey &&
    inflightRefresh.fetchFn === fetchFn
  ) {
    return inflightRefresh.promise
  }
  const activePromise = performTokenRefresh(config, session, epoch, fetchFn).finally(() => {
    if (inflightRefresh?.promise === activePromise) {
      inflightRefresh = null
    }
  })
  inflightRefresh = {
    promise: activePromise,
    epoch,
    uid: session.uid,
    apiKey: config.apiKey,
    fetchFn,
  }
  return activePromise
}

export async function forceRefreshFirebaseIdToken(
  config: FirebaseConfig,
  fetchFn: typeof fetch = defaultBrowserFetch,
): Promise<string | null> {
  const session = readFirebaseSession()
  if (!session) return null
  return refreshSessionSingleFlight(config, session, resolveBrowserSafeFetch(fetchFn))
}

export async function ensureFreshFirebaseIdToken(
  config: FirebaseConfig,
  fetchFn: typeof fetch = defaultBrowserFetch,
): Promise<string | null> {
  const session = readFirebaseSession()
  if (!session) return null

  const nowMs = Date.now()
  if (
    session.idToken.trim().length > 0 &&
    session.expiresAtMs - FIREBASE_REFRESH_SKEW_MS > nowMs
  ) {
    return session.idToken
  }

  return refreshSessionSingleFlight(config, session, resolveBrowserSafeFetch(fetchFn))
}

export class FirebaseAuthService implements AuthService {
  private readonly fetchFn: typeof fetch
  private authAttempt = 0

  constructor(
    private readonly config: FirebaseConfig,
    fetchFn?: typeof fetch,
  ) {
    this.fetchFn = resolveBrowserSafeFetch(fetchFn)
  }

  async authenticate(mode: AuthenticationMode, credentials?: AuthCredentials): Promise<AuthResult> {
    if (mode === 'guest') {
      return authError('server_unavailable')
    }
    if (!credentials || !isValidLoginId(credentials.loginId)) {
      return authError('invalid_id')
    }
    if (!isValidPassword(credentials.password)) {
      return authError('weak_password')
    }

    const attempt = ++this.authAttempt
    const authEpoch = getFirebaseSessionEpoch()
    const normalizedLoginId = credentials.loginId.toLowerCase()
    const endpoint = mode === 'register' ? 'accounts:signUp' : 'accounts:signInWithPassword'
    const url = `${IDENTITY_TOOLKIT_BASE}/${endpoint}?key=${encodeURIComponent(this.config.apiKey)}`
    const timeout = createRequestTimeout(FIREBASE_REQUEST_TIMEOUT_MS)
    const fetchCall = this.fetchFn

    try {
      const response = await fetchCall(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: accountEmail(normalizedLoginId),
          password: credentials.password,
          returnSecureToken: true,
        }),
        ...(timeout.signal ? { signal: timeout.signal } : {}),
      })
      const payload = await safeReadJson<IdentityToolkitAuthResponse & FirebaseErrorPayload>(response)
      if (attempt !== this.authAttempt || authEpoch !== getFirebaseSessionEpoch()) {
        return authError('invalid_credentials')
      }
      if (!response.ok) {
        return authError(extractFirebaseErrorCode(payload, response.status))
      }
      if (!payload?.idToken || !payload.refreshToken || !payload.localId) {
        return authError('server_unavailable')
      }

      inflightRefresh = null
      clearFirebaseSession()
      resetFirebaseTabSupersession()
      clearSharedCloudMemoryStorage()
      const expiresInSec = parseExpiresInSeconds(payload.expiresIn)
      writeFirebaseSession({
        uid: payload.localId,
        loginId: normalizedLoginId,
        idToken: payload.idToken,
        refreshToken: payload.refreshToken,
        expiresAtMs: Date.now() + expiresInSec * 1000,
      })
      claimFirebaseTabSession(payload.localId)
      return {
        ok: true,
        session: {
          sessionId: crypto.randomUUID(),
          mode,
          loginId: normalizedLoginId,
          userId: payload.localId,
        },
      }
    } catch {
      return authError('server_unavailable')
    } finally {
      timeout.clear()
    }
  }

  async resumeStoredSession(): Promise<AuthResult> {
    const attempt = ++this.authAttempt
    const authEpoch = getFirebaseSessionEpoch()
    const stored = readFirebaseSession()
    if (!stored) {
      return authError('no_stored_session')
    }

    const token = await ensureFreshFirebaseIdToken(this.config, this.fetchFn)
    if (!token) {
      return readFirebaseSession() ? authError('server_unavailable') : authError('invalid_credentials')
    }

    const current = readFirebaseSession()
    if (!current || current.uid !== stored.uid || attempt !== this.authAttempt || authEpoch !== getFirebaseSessionEpoch()) {
      return authError('invalid_credentials')
    }
    claimFirebaseTabSession(current.uid)
    return {
      ok: true,
      session: {
        sessionId: crypto.randomUUID(),
        mode: 'login',
        loginId: current.loginId || undefined,
        userId: current.uid,
      },
    }
  }

  async upgradeGuest(): Promise<GuestUpgradeResult> {
    return {
      ok: false,
      code: 'not_guest',
      message: 'onboarding.auth.errors.not_guest',
    }
  }

  async logout(): Promise<AuthLogoutOutcome> {
    this.authAttempt += 1
    inflightRefresh = null
    clearFirebaseSession()
    clearSharedCloudMemoryStorage()
    return { serverRevoke: 'skipped', signout: 'confirmed' }
  }
}
