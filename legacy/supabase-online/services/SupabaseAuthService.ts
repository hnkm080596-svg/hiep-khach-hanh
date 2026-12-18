// Supabase GoTrue authentication adapter for Hiep Khach Hanh online mode.

import { isCloudOnlySaveMode } from '../firebase/FirebaseConfig'
import { clearSharedCloudMemoryStorage } from '../save/LocalSaveRepository'
import type { SupabaseConfig } from '../supabase/SupabaseConfig'
import { requestSupabase, SupabaseHttpError } from '../supabase/SupabaseHttp'
import {
  clearSupabaseSession,
  readSupabaseSession,
  resolveSupabaseSession,
  storeSupabaseSession,
} from '../supabase/SupabaseSession'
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
} from './AuthService'

interface GoTrueResponse {
  readonly access_token: string
  readonly refresh_token: string
  readonly expires_in?: number
  readonly user: { readonly id: string }
}

interface GoTrueUserResponse {
  readonly id: string
}

function accountEmail(loginId: string): string {
  return `${loginId.toLowerCase()}@accounts.hiep-khach-hanh.invalid`
}

function isEmailExistsError(error: SupabaseHttpError): boolean {
  const serialized = JSON.stringify(error.payload ?? '')
  if (/anonymous|disabled|signup_disabled|provider/i.test(serialized)) return false
  if (error.status === 422) return true
  return /email_exists|already registered|already in use|user_already_exists/i.test(serialized)
}

function authError(code: AuthErrorCode): AuthResult {
  return { ok: false, code, message: `onboarding.auth.errors.${code}` }
}

function upgradeError(code: AuthErrorCode): GuestUpgradeResult {
  return { ok: false, code, message: `onboarding.auth.errors.${code}` }
}

const SESSION_EXPIRED = authError('invalid_credentials')
const UNAVAILABLE = authError('server_unavailable')

export class SupabaseAuthService implements AuthService {
  constructor(private readonly config: SupabaseConfig) {}

  async authenticate(mode: AuthenticationMode, credentials?: AuthCredentials): Promise<AuthResult> {
    if (mode === 'guest' && isCloudOnlySaveMode()) {
      return authError('server_unavailable')
    }
    if (mode !== 'guest' && (!credentials || !isValidLoginId(credentials.loginId))) {
      return authError('invalid_id')
    }
    if (mode !== 'guest' && (!credentials || !isValidPassword(credentials.password))) {
      return authError('weak_password')
    }

    try {
      const auth = await this.performAuthRequest(mode, credentials)
      if (!auth.access_token || !auth.user?.id) {
        return UNAVAILABLE
      }
      const sessionId = crypto.randomUUID()
      const normalizedLoginId = credentials?.loginId.toLowerCase()
      clearSharedCloudMemoryStorage()
      storeSupabaseSession({
        accessToken: auth.access_token,
        refreshToken: auth.refresh_token,
        sessionId,
        userId: auth.user.id,
        mode,
        loginId: normalizedLoginId,
        expiresAtMs: auth.expires_in ? Date.now() + auth.expires_in * 1000 : undefined,
      })
      return {
        ok: true,
        session: { sessionId, mode, loginId: normalizedLoginId, userId: auth.user.id },
      }
    } catch (error) {
      return this.mapAuthError(mode, error)
    }
  }

  async resumeStoredSession(): Promise<AuthResult> {
    const stored = readSupabaseSession()
    if (!stored) {
      return authError('no_stored_session')
    }
    if ((stored.mode === 'guest' || !stored.mode) && isCloudOnlySaveMode()) {
      clearSupabaseSession()
      return authError('server_unavailable')
    }

    try {
      const session = await resolveSupabaseSession(this.config)
      if (!session) {
        return readSupabaseSession() ? UNAVAILABLE : SESSION_EXPIRED
      }
      const nextSessionId = crypto.randomUUID()
      const resumedMode: AuthenticationMode = session.mode === 'register' ? 'login' : (session.mode ?? 'guest')
      storeSupabaseSession({ ...session, mode: resumedMode, sessionId: nextSessionId })
      return {
        ok: true,
        session: {
          sessionId: nextSessionId,
          mode: resumedMode,
          userId: session.userId,
          loginId: session.loginId ?? session.pendingUpgrade?.loginId,
        },
      }
    } catch {
      return UNAVAILABLE
    }
  }

  async upgradeGuest(credentials: {
    readonly loginId: string
    readonly password?: string
  }): Promise<GuestUpgradeResult> {
    if (!isValidLoginId(credentials.loginId)) {
      return upgradeError('invalid_id')
    }
    if (credentials.password !== undefined && !isValidPassword(credentials.password)) {
      return upgradeError('weak_password')
    }
    const stored = readSupabaseSession()
    if (!stored || stored.mode !== 'guest') {
      return upgradeError('not_guest')
    }
    const loginId = credentials.loginId.toLowerCase()

    try {
      const session = await resolveSupabaseSession(this.config)
      if (!session) {
        return readSupabaseSession()
          ? upgradeError('server_unavailable')
          : upgradeError('invalid_credentials')
      }
      const payload = credentials.password
        ? { email: accountEmail(loginId), password: credentials.password }
        : { email: accountEmail(loginId) }
      const user = await requestSupabase<GoTrueUserResponse>(
        this.config,
        '/auth/v1/user',
        { method: 'PUT', body: JSON.stringify(payload) },
        session.accessToken,
      )
      if (session.userId && user.id !== session.userId) {
        return upgradeError('server_unavailable')
      }
      storeSupabaseSession({
        ...session,
        mode: credentials.password ? 'login' : 'guest',
        loginId,
        pendingUpgrade: credentials.password ? undefined : { loginId },
      })
      return { ok: true, status: credentials.password ? 'finalized' : 'pending-confirm' }
    } catch (error) {
      if (error instanceof SupabaseHttpError) {
        if (isEmailExistsError(error)) {
          return upgradeError('id_taken')
        }
        if (error.status === 429) {
          return upgradeError('rate_limited')
        }
      }
      return upgradeError('server_unavailable')
    }
  }

  async logout(): Promise<AuthLogoutOutcome> {
    let signout: AuthLogoutOutcome['signout'] = 'skipped'
    const initialSessionId = readSupabaseSession()?.sessionId
    try {
      const session = (await resolveSupabaseSession(this.config)) ?? readSupabaseSession()
      if (session && session.sessionId === initialSessionId) {
        clearSupabaseSession()
        clearSharedCloudMemoryStorage()
        try {
          await requestSupabase(this.config, '/auth/v1/logout', { method: 'POST' }, session.accessToken)
          signout = 'confirmed'
        } catch {
          signout = 'local-only'
        }
      }
    } catch {
      // Clear local session regardless of transient network failures.
    } finally {
      const current = readSupabaseSession()
      if (!current || (initialSessionId && current.sessionId === initialSessionId)) {
        clearSupabaseSession()
        clearSharedCloudMemoryStorage()
      }
    }
    return { serverRevoke: 'skipped', signout }
  }

  private async performAuthRequest(
    mode: AuthenticationMode,
    credentials?: AuthCredentials,
  ): Promise<GoTrueResponse> {
    if (mode === 'login') {
      return requestSupabase<GoTrueResponse>(this.config, '/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: JSON.stringify({
          email: accountEmail(credentials!.loginId),
          password: credentials!.password,
        }),
      })
    }
    if (mode === 'register') {
      return requestSupabase<GoTrueResponse>(this.config, '/auth/v1/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: accountEmail(credentials!.loginId),
          password: credentials!.password,
          data: { account_kind: 'registered', login_id: credentials!.loginId.toLowerCase() },
        }),
      })
    }
    return requestSupabase<GoTrueResponse>(this.config, '/auth/v1/signup', {
      method: 'POST',
      body: JSON.stringify({ data: { account_kind: 'guest' } }),
    })
  }

  private mapAuthError(mode: AuthenticationMode, error: unknown): AuthResult {
    if (error instanceof SupabaseHttpError) {
      if (error.status === 429) {
        return authError('rate_limited')
      }
      if (error.status === 400 || error.status === 422) {
        if (mode === 'guest') return UNAVAILABLE
        const isTaken = mode === 'register' || isEmailExistsError(error)
        return authError(isTaken ? 'id_taken' : 'invalid_credentials')
      }
    }
    return UNAVAILABLE
  }
}
