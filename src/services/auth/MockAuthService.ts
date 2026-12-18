// Solo-first local authentication adapter used when VITE_BACKEND_MODE is local (default).

import {
  isValidLoginId,
  isValidPassword,
  type AuthCredentials,
  type AuthLogoutOutcome,
  type AuthenticationMode,
  type AuthResult,
  type AuthService,
  type GuestUpgradeResult,
} from './AuthService'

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
      return { ok: true, session: { sessionId: crypto.randomUUID(), mode } }
    }

    if (!credentials || !isValidLoginId(credentials.loginId)) {
      return { ok: false, code: 'invalid_id', message: 'ID đăng nhập chưa đúng định dạng.' }
    }

    if (!isValidPassword(credentials.password)) {
      return { ok: false, code: 'weak_password', message: 'Mật khẩu cần tối thiểu 6 ký tự.' }
    }

    return {
      ok: true,
      session: {
        sessionId: crypto.randomUUID(),
        mode,
        loginId: credentials.loginId.toLowerCase(),
      },
    }
  }

  async resumeStoredSession(): Promise<AuthResult> {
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
    return { serverRevoke: 'skipped', signout: 'skipped' }
  }
}
