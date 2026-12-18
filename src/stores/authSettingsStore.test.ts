// @vitest-environment jsdom
// Unit tests for authSettingsStore defaults and quality profile persistence.

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthSettingsStore } from './authSettingsStore'

const STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'

describe('authSettingsStore defaults and qualityProfile selection', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY)
    setActivePinia(createPinia())
  })

  it('defaults qualityProfile to ultra-light medium while preserving high/ultra selection', () => {
    const store = useAuthSettingsStore()
    expect(store.qualityProfile).toBe('medium')
    expect(store.dofEnabled).toBe(true)

    store.setQualityProfile('high')
    expect(store.qualityProfile).toBe('high')
    const raw = localStorage.getItem(STORAGE_KEY)
    expect(raw).toBeTruthy()
    expect(JSON.parse(raw!).qualityProfile).toBe('high')

    store.setQualityProfile('low')
    expect(store.qualityProfile).toBe('low')
  })
})
