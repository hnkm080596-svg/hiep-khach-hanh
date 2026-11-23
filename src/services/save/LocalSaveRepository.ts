// Local storage persistence adapter for Greenfield Save v1 envelopes with in-memory fallback.

import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'

const DEFAULT_LOCAL_SAVE_KEY = 'hiep_khach_hanh.save.v1'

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

export class LocalSaveRepository implements SessionSavePort {
  private readonly storage: SaveStorageAdapter
  private readonly storageKey: string
  private lastLoadError: string | null = null

  constructor(
    storage: SaveStorageAdapter = resolveDefaultStorage(),
    storageKey: string = DEFAULT_LOCAL_SAVE_KEY,
  ) {
    this.storage = storage
    this.storageKey = storageKey
  }

  getLastLoadError(): string | null {
    return this.lastLoadError
  }

  loadEnvelope(): LocalSaveLoadResult {
    this.lastLoadError = null
    let text: string | null = null
    try {
      text = this.storage.getItem(this.storageKey)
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
    const serialized = JSON.stringify(envelope)
    this.storage.setItem(this.storageKey, serialized)
  }

  clear(): void {
    this.storage.removeItem(this.storageKey)
  }
}
