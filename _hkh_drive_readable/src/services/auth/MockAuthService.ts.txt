// Solo-first local authentication adapter used when VITE_BACKEND_MODE is local (default).

import {
  isValidLoginId,
  isValidPassword,
  type AuthCredentials,
  type AuthLogoutOutcome,
  type AuthenticationMode,
  type AuthResult,
  type AuthService,
  type AuthSession,
  type GuestUpgradeResult,
} from './AuthService'

const LOCAL_AUTH_SESSION_KEY = 'hiep_khach_hanh.local_session.v1'

let memoryLocalSessionSlot: string | null = null

export function readLocalAuthSession(): AuthSession | null {
  let raw: string | null = null
  try {
    if (typeof sessionStorage !== 'undefined') {
      raw = sessionStorage.getItem(LOCAL_AUTH_SESSION_KEY)
    } else {
      raw = memoryLocalSessionSlot
    }
  } catch {
    raw = memoryLocalSessionSlot
  }
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<AuthSession>
    const loginId = typeof parsed.loginId === 'string' ? parsed.loginId.trim().toLowerCase() : ''
    const userId = typeof parsed.userId === 'string' ? parsed.userId.trim() : ''
    const sessionId =
      typeof parsed.sessionId === 'string' && parsed.sessionId.trim()
        ? parsed.sessionId
        : crypto.randomUUID()
    if (!loginId || !userId || (parsed.mode !== 'login' && parsed.mode !== 'register')) {
      return null
    }
    return {
      sessionId,
      mode: parsed.mode,
      loginId,
      userId,
    }
  } catch {
    return null
  }
}

function storeLocalAuthSession(session: AuthSession): void {
  if (session.mode === 'guest' || !session.userId) {
    clearLocalAuthSession()
    return
  }
  const serialized = JSON.stringify(session)
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(LOCAL_AUTH_SESSION_KEY, serialized)
      memoryLocalSessionSlot = null
      return
    }
  } catch {
    // Fallback to in-memory slot in restricted storage contexts.
  }
  memoryLocalSessionSlot = serialized
}

export function clearLocalAuthSession(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(LOCAL_AUTH_SESSION_KEY)
    }
  } catch {
    // Ignore restricted sessionStorage cleanup errors.
  }
  memoryLocalSessionSlot = null
}

export class MockAuthService implements AuthService {
  private readonly delayMs: number

  constructor(delayMs = 80) {
    this.delayMs = Math.max(0, delayMs)
  }

  async authenticate(mode: AuthenticationMode, credentials?: AuthCredentials): Promise<AuthResult> {
    if (this.delayMs > 0) {
      await new Promise((resolve) => globalThis.setTimeout(resolve, this.delayMs))
    }

    if (mode === 'guest') {
      clearLocalAuthSession()
      return {
        ok: true,
        session: {
          sessionId: crypto.randomUUID(),
          mode: 'guest',
          userId: undefined,
        },
      }
    }

    const normalizedId = credentials ? credentials.loginId.trim().toLowerCase() : ''
    if (!credentials || !isValidLoginId(normalizedId)) {
      return { ok: false, code: 'invalid_id', message: 'ID đăng nhập chưa đúng định dạng.' }
    }

    if (!isValidPassword(credentials.password)) {
      return { ok: false, code: 'weak_password', message: 'Mật khẩu cần tối thiểu 6 ký tự.' }
    }

    const session: AuthSession = {
      sessionId: crypto.randomUUID(),
      mode,
      loginId: normalizedId,
      userId: `local_${normalizedId}`,
    }
    storeLocalAuthSession(session)
    return { ok: true, session }
  }

  async resumeStoredSession(): Promise<AuthResult> {
    const stored = readLocalAuthSession()
    if (stored) {
      const resumed: AuthSession = {
        sessionId: crypto.randomUUID(),
        mode: 'login',
        loginId: stored.loginId,
        userId: stored.userId,
      }
      storeLocalAuthSession(resumed)
      return { ok: true, session: resumed }
    }
    return { ok: true, session: { sessionId: crypto.randomUUID(), mode: 'guest' } }
  }

  async upgradeGuest(): Promise<GuestUpgradeResult> {
    return {
      ok: false,
      code: 'not_guest',
      message: 'Chỉ tài khoản khách trực tuyến mới có thể nâng cấp.',
    }
  }

  async logout(): Promise<AuthLogoutOutcome> {
    clearLocalAuthSession()
    return { serverRevoke: 'skipped', signout: 'skipped' }
  }
}
