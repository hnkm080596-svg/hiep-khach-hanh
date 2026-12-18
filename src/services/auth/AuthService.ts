// Shared authentication contracts and credential validators for Hiep Khach Hanh.

export type AuthenticationMode = 'guest' | 'login' | 'register'

export interface AuthCredentials {
  readonly loginId: string
  readonly password: string
}

export interface AuthSession {
  readonly sessionId: string
  readonly mode: AuthenticationMode
  readonly loginId?: string
  readonly userId?: string
}

export type AuthErrorCode =
  | 'invalid_id'
  | 'weak_password'
  | 'invalid_credentials'
  | 'id_taken'
  | 'server_unavailable'
  | 'maintenance'
  | 'unsupported_client'
  | 'not_guest'
  | 'no_stored_session'
  | 'rate_limited'

export type AuthResult =
  | { readonly ok: true; readonly session: AuthSession }
  | { readonly ok: false; readonly code: AuthErrorCode; readonly message: string }

export type GuestUpgradeResult =
  | { readonly ok: true; readonly status: 'pending-confirm' | 'finalized' }
  | { readonly ok: false; readonly code: AuthErrorCode; readonly message: string }

export interface AuthLogoutOutcome {
  readonly serverRevoke: 'confirmed' | 'unconfirmed' | 'skipped'
  readonly signout: 'confirmed' | 'local-only' | 'skipped'
}

export interface AuthService {
  authenticate(mode: AuthenticationMode, credentials?: AuthCredentials): Promise<AuthResult>
  resumeStoredSession(): Promise<AuthResult>
  upgradeGuest(credentials: { readonly loginId: string; readonly password?: string }): Promise<GuestUpgradeResult>
  logout(): Promise<AuthLogoutOutcome>
}

export function isValidLoginId(value: string): boolean {
  return /^[a-zA-Z0-9_]{4,20}$/.test(value)
}

export function isValidPassword(value: string): boolean {
  return value.length >= 6
}
