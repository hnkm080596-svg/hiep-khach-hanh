// Composition root selecting MockAuthService ('local') or FirebaseAuthService ('firebase').

import { resolveBackendMode } from '@/services/backend/BackendMode'
import { FirebaseAuthService } from '@/services/firebase/FirebaseAuthService'
import {
  getFirebaseConfig,
  isCloudOnlySaveMode,
  readDefaultFirebaseEnv,
  type FirebaseEnv,
} from '@/services/firebase/FirebaseConfig'
import type { AuthResult, AuthService } from './AuthService'
import { MockAuthService } from './MockAuthService'

const unavailableAuth = (): AuthResult => ({
  ok: false, code: 'server_unavailable', message: 'onboarding.auth.errors.server_unavailable',
})
const unavailableCloudAuth: AuthService = {
  async authenticate() { return unavailableAuth() },
  async resumeStoredSession() { return unavailableAuth() },
  async upgradeGuest() { return { ok: false, code: 'server_unavailable', message: 'onboarding.auth.errors.server_unavailable' } },
  async logout() { return { serverRevoke: 'skipped', signout: 'local-only' } },
}

export function createAuthService(env?: FirebaseEnv): AuthService {
  const resolvedEnv = env ?? readDefaultFirebaseEnv()
  const mode = resolveBackendMode(resolvedEnv)
  if (mode === 'firebase') {
    const config = getFirebaseConfig(resolvedEnv)
    if (config) {
      return new FirebaseAuthService(config)
    }
  }
  return isCloudOnlySaveMode(resolvedEnv) ? unavailableCloudAuth : new MockAuthService()
}

export const authService: AuthService = createAuthService()
