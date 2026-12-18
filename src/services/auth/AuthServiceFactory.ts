// Composition root selecting MockAuthService (solo/local), FirebaseAuthService, or SupabaseAuthService.

import {
  getFirebaseConfig,
  readDefaultFirebaseEnv,
  resolveBackendMode,
  type FirebaseEnv,
} from '../firebase/FirebaseConfig'
import { FirebaseAuthService } from '../firebase/FirebaseAuthService'
import { getSupabaseConfig, type SupabaseEnv } from '../supabase/SupabaseConfig'
import type { AuthService } from './AuthService'
import { MockAuthService } from './MockAuthService'
import { SupabaseAuthService } from './SupabaseAuthService'

export function createAuthService(env?: FirebaseEnv & SupabaseEnv): AuthService {
  const resolvedEnv = env ?? (readDefaultFirebaseEnv() as FirebaseEnv & SupabaseEnv)
  const mode = resolveBackendMode(resolvedEnv)
  if (mode === 'firebase') {
    const config = getFirebaseConfig(resolvedEnv)
    if (config) {
      return new FirebaseAuthService(config)
    }
  }
  if (mode === 'supabase') {
    const config = getSupabaseConfig(resolvedEnv)
    if (config) {
      return new SupabaseAuthService(config)
    }
  }
  return new MockAuthService()
}

export const authService: AuthService = createAuthService()
