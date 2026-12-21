// Composition root selecting MockAuthService ('local') or FirebaseAuthService ('firebase').

import { resolveBackendMode } from '@/services/backend/BackendMode'
import { FirebaseAuthService } from '@/services/firebase/FirebaseAuthService'
import {
  getFirebaseConfig,
  readDefaultFirebaseEnv,
  type FirebaseEnv,
} from '@/services/firebase/FirebaseConfig'
import type { AuthService } from './AuthService'
import { MockAuthService } from './MockAuthService'

export function createAuthService(env?: FirebaseEnv): AuthService {
  const resolvedEnv = env ?? readDefaultFirebaseEnv()
  const mode = resolveBackendMode(resolvedEnv)
  if (mode === 'firebase') {
    const config = getFirebaseConfig(resolvedEnv)
    if (config) {
      return new FirebaseAuthService(config)
    }
  }
  return new MockAuthService()
}

export const authService: AuthService = createAuthService()
