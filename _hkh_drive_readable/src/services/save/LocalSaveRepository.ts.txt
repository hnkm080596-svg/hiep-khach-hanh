// Local storage persistence adapter for Greenfield Save v1 envelopes with in-memory fallback.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { isCloudOnlySaveMode, type FirebaseEnv } from '@/services/firebase/FirebaseConfig'

const LEGACY_LOCAL_SAVE_KEY = 'hiep_khach_hanh.save.v1'
const LOCAL_SAVE_KEY_PREFIX = 'hiep_khach_hanh.save.v1.'

export function resolveLocalSaveKey(userId?: string | null, authMode?: string | null): string {
  if (authMode === 'guest') {
    return `${LOCAL_SAVE_KEY_PREFIX}guest`
  }
  const normalized = typeof userId === 'string' ? userId.trim() : ''
  return `${LOCAL_SAVE_KEY_PREFIX}${normalized.length > 0 ? normalized : 'guest'}`
}

const DEFAULT_LOCAL_SAVE_KEY = resolveLocalSaveKey('guest')

export interface SaveStorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface LocalSaveLoadResult {
  readonly ok: boolean
  readonly raw: unknown | null
  readonly error?: string
}

export interface SessionSavePort {
  loadRaw(): unknown | null
  saveRaw(envelope: SaveEnvelopeV1): void
  loadEnvelope?(): LocalSaveLoadResult
  isQuarantineLocked?(): boolean
  quarantineRawSave?(rawTextOverride?: string | null): boolean
  clearQuarantineLock?(): void
}

export function createInMemorySaveStorage(): SaveStorageAdapter {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

const sharedCloudMemoryMap = new Map<string, string>()

const sharedCloudMemoryStorage: SaveStorageAdapter = {
  getItem: (key) => sharedCloudMemoryMap.get(key) ?? null,
  setItem: (key, value) => {
    sharedCloudMemoryMap.set(key, value)
  },
  removeItem: (key) => {
    sharedCloudMemoryMap.delete(key)
  },
}

export function getSharedCloudMemoryStorage(): SaveStorageAdapter {
  return sharedCloudMemoryStorage
}

export function clearSharedCloudMemoryStorage(): void {
  sharedCloudMemoryMap.clear()
}

function resolveDefaultStorage(): SaveStorageAdapter {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage
    }
  } catch (err) {
    console.warn('localStorage unavailable, falling back to in-memory save storage:', err)
  }
  return createInMemorySaveStorage()
}

export function resolveActiveSaveStorage(env?: FirebaseEnv): SaveStorageAdapter {
  if (isCloudOnlySaveMode(env)) {
    return getSharedCloudMemoryStorage()
  }
  return resolveDefaultStorage()
}

export class LocalSaveRepository implements SessionSavePort {
  private readonly storage: SaveStorageAdapter
  private readonly storageKey: string
  private lastLoadError: string | null = null
  private quarantineLocked = false

  constructor(
    storage: SaveStorageAdapter = resolveActiveSaveStorage(),
    storageKey: string = DEFAULT_LOCAL_SAVE_KEY,
  ) {
    this.storage = storage
    this.storageKey = storageKey
  }

  getStorageKey(): string {
    return this.storageKey
  }

  getLastLoadError(): string | null {
    return this.lastLoadError
  }

  isQuarantineLocked(): boolean {
    return this.quarantineLocked
  }

  clearQuarantineLock(): void {
    this.quarantineLocked = false
  }

  quarantineRawSave(rawTextOverride?: string | null): boolean {
    let text = rawTextOverride ?? null
    if (text === null) {
      try {
        text = this.storage.getItem(this.storageKey)
      } catch {
        text = null
      }
    }
    if (text === null || text.trim() === '') return false
    try {
      this.storage.setItem(`${this.storageKey}.corrupt.bak`, text)
    } catch {
      // Best-effort backup in restricted storage contexts; still engage overwrite lock.
    }
    this.quarantineLocked = true
    return true
  }

  loadEnvelope(): LocalSaveLoadResult {
    this.lastLoadError = null
    let text: string | null = null
    try {
      text = this.storage.getItem(this.storageKey)
      // Backward-compatible read fallback for pre-v3.2 guest saves stored under the un-namespaced key.
      if ((text === null || text.trim() === '') && this.storageKey === DEFAULT_LOCAL_SAVE_KEY) {
        text = this.storage.getItem(LEGACY_LOCAL_SAVE_KEY)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.lastLoadError = msg
      return { ok: false, raw: null, error: msg }
    }
    if (text === null || text.trim() === '') {
      return { ok: true, raw: null }
    }
    try {
      const parsed: unknown = JSON.parse(text)
      return { ok: true, raw: parsed }
    } catch (err) {
      this.quarantineRawSave(text)
      const msg = `Invalid JSON in local save '${this.storageKey}': ${err instanceof Error ? err.message : String(err)}`
      this.lastLoadError = msg
      return { ok: false, raw: null, error: msg }
    }
  }

  loadRaw(): unknown | null {
    const result = this.loadEnvelope()
    return result.ok ? result.raw : null
  }

  saveRaw(envelope: SaveEnvelopeV1): void {
    if (this.quarantineLocked) {
      throw new Error(`Refused to overwrite quarantined save '${this.storageKey}'`)
    }
    const serialized = JSON.stringify(envelope)
    this.storage.setItem(this.storageKey, serialized)
  }

  clear(): void {
    this.storage.removeItem(this.storageKey)
    if (this.storageKey === DEFAULT_LOCAL_SAVE_KEY) {
      this.storage.removeItem(LEGACY_LOCAL_SAVE_KEY)
    }
  }
}
