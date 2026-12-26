// Composition root selecting FirebaseCloudSaveService ('firebase') or NoopLocalCloudSaveAdapter ('local').

import { resolveBackendMode } from '@/services/backend/BackendMode'
import {
  getFirebaseConfig,
  isCloudOnlySaveMode,
  readDefaultFirebaseEnv,
  type FirebaseEnv,
} from '@/services/firebase/FirebaseConfig'
import {
  defaultFirebaseCloudSaveService,
  FirebaseCloudSaveService,
} from '@/services/firebase/FirebaseCloudSaveService'
import type {
  CloudSaveCheckpointInput,
  CloudSaveCheckpointResult,
  CloudSaveLoadResult,
  CloudSaveServiceLike,
} from './CloudSaveContracts'

export type { CloudSaveServiceLike }

export class NoopLocalCloudSaveAdapter implements CloudSaveServiceLike {
  async loadCharacterSaveV3(): Promise<CloudSaveLoadResult> {
    return { ok: true, found: false, revision: 0 }
  }

  async checkpointCharacterSaveV3(_input: CloudSaveCheckpointInput): Promise<CloudSaveCheckpointResult> {
    return { ok: true, skipped: true, revision: 0 }
  }

  setCachedRevision(_userId: string, _revision: number): void {
    // Local mode keeps persistence strictly in LocalSaveRepository without remote revision tracking.
  }
}

export const defaultNoopLocalCloudSaveService = new NoopLocalCloudSaveAdapter()

const unavailableCloudSaveService: CloudSaveServiceLike = {
  async loadCharacterSaveV3() { return { ok: false, found: false, revision: 0, reason: 'cloud_configuration_invalid' } },
  async checkpointCharacterSaveV3() { return { ok: false, reason: 'cloud_configuration_invalid' } },
  setCachedRevision() {},
}

export function createCloudSaveService(env?: FirebaseEnv): CloudSaveServiceLike {
  const resolvedEnv = env ?? readDefaultFirebaseEnv()
  if (resolveBackendMode(resolvedEnv) === 'firebase') {
    const config = getFirebaseConfig(resolvedEnv)
    if (!config) return unavailableCloudSaveService
    return env === undefined ? defaultFirebaseCloudSaveService : new FirebaseCloudSaveService(config)
  }
  return isCloudOnlySaveMode(resolvedEnv) ? unavailableCloudSaveService : defaultNoopLocalCloudSaveService
}
