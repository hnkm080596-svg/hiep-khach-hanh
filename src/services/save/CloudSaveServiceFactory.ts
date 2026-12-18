// Composition root selecting FirebaseCloudSaveService or SupabaseCloudSaveService by backend mode.

import {
  getFirebaseConfig,
  readDefaultFirebaseEnv,
  resolveBackendMode,
  type FirebaseEnv,
} from '@/services/firebase/FirebaseConfig'
import {
  defaultFirebaseCloudSaveService,
  FirebaseCloudSaveService,
} from '@/services/firebase/FirebaseCloudSaveService'
import {
  defaultSupabaseCloudSaveService,
  type CloudSaveCheckpointInput,
  type CloudSaveCheckpointResult,
  type CloudSaveLoadResult,
} from '@/services/supabase/SupabaseCloudSaveService'

export interface CloudSaveServiceLike {
  loadCharacterSaveV3(): Promise<CloudSaveLoadResult>
  checkpointCharacterSaveV3(input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult>
  setCachedRevision(userId: string, revision: number): void
}

export function createCloudSaveService(env?: FirebaseEnv): CloudSaveServiceLike {
  const resolvedEnv = env ?? readDefaultFirebaseEnv()
  if (resolveBackendMode(resolvedEnv) === 'firebase') {
    if (env === undefined) {
      return defaultFirebaseCloudSaveService
    }
    const config = getFirebaseConfig(resolvedEnv)
    return config ? new FirebaseCloudSaveService(config) : defaultFirebaseCloudSaveService
  }
  return defaultSupabaseCloudSaveService
}
