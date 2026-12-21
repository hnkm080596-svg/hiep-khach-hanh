// Unit tests for Backend 1A AuthService contracts, MockAuthService save isolation,
// resumeSession backend-aware helpers, and local/firebase factory routing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearSavedJourneyForReset,
  hasValidStoredBackendSession,
  readResumeCandidate,
  readStoredBackendAuthSession,
} from '@/composables/resumeSession'
import { resolveBackendMode, type BackendMode } from '@/services/backend/BackendMode'
import { createOutfitGachaPort, createWuxiaCloudPort } from '@/services/cloud/WuxiaCloudPortFactory'
import { clearFirebaseSession, writeFirebaseSession } from '@/services/firebase/FirebaseSession'
import {
  createLocalConsignmentMarketPort,
  createOnlineConsignmentService,
} from '@/services/market/ConsignmentServiceFactory'
import {
  createCloudSaveService,
  defaultNoopLocalCloudSaveService,
  NoopLocalCloudSaveAdapter,
} from '@/services/save/CloudSaveServiceFactory'
import {
  createInMemorySaveStorage,
  LocalSaveRepository,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import { createDefaultM2SaveV1Slices, SaveCoordinator } from '@/services/save/SaveCoordinator'
import { isValidLoginId, isValidPassword } from './AuthService'
import { createAuthService } from './AuthServiceFactory'
import { clearLocalAuthSession, MockAuthService, readLocalAuthSession } from './MockAuthService'

describe('Backend 1A Auth Services (Local MockAuthService & Firebase Session Resume)', () => {
  beforeEach(() => {
    clearLocalAuthSession()
    clearFirebaseSession()
    if (typeof localStorage !== 'undefined') localStorage.clear()
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    clearLocalAuthSession()
    clearFirebaseSession()
  })

  it('validates loginId (4-20 alphanumeric/underscore) and password (>= 6 chars)', () => {
    expect(isValidLoginId('lenh_ho_xung')).toBe(true)
    expect(isValidLoginId('ab')).toBe(false)
    expect(isValidLoginId('bad space')).toBe(false)
    expect(isValidPassword('123456')).toBe(true)
    expect(isValidPassword('12345')).toBe(false)
  })

  it('restricts BackendMode strictly to local | firebase and falls back unknown values safely to local', async () => {
    const defaultMode: BackendMode = resolveBackendMode({})
    expect(defaultMode).toBe('local')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: 'firebase' })).toBe('firebase')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: ' FIREBASE ' })).toBe('firebase')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: 'supabase' })).toBe('local')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: 'unexpected_mode' })).toBe('local')

    expect(createAuthService({ VITE_BACKEND_MODE: 'local' })).toBeInstanceOf(MockAuthService)
    expect(createAuthService({ VITE_BACKEND_MODE: 'supabase' })).toBeInstanceOf(MockAuthService)

    const localCloudSave = createCloudSaveService({ VITE_BACKEND_MODE: 'local' })
    expect(localCloudSave).toBe(defaultNoopLocalCloudSaveService)
    expect(localCloudSave).toBeInstanceOf(NoopLocalCloudSaveAdapter)
    expect(await localCloudSave.loadCharacterSaveV3()).toEqual({ ok: true, found: false, revision: 0 })

    expect(createLocalConsignmentMarketPort().getMaxSlots).toBeTypeOf('function')
    expect(createOnlineConsignmentService().listActiveListings).toBeTypeOf('function')
    expect(createWuxiaCloudPort().checkpointSaveCas).toBeTypeOf('function')
    expect(createOutfitGachaPort().pullOutfits).toBeTypeOf('function')
  })

  it('isolates local saves between Guest and multiple distinct MockAuthService accounts', async () => {
    const mock = new MockAuthService(0)
    const storage = createInMemorySaveStorage()

    const guestRes = await mock.authenticate('guest')
    expect(guestRes.ok).toBe(true)
    if (!guestRes.ok) return
    expect(guestRes.session.mode).toBe('guest')
    expect(guestRes.session.userId).toBeUndefined()

    const accARes = await mock.authenticate('register', {
      loginId: '  Kieu_Phong  ',
      password: 'secret123',
    })
    expect(accARes.ok).toBe(true)
    if (!accARes.ok) return
    expect(accARes.session.loginId).toBe('kieu_phong')
    expect(accARes.session.userId).toBe('local_kieu_phong')

    const accBRes = await mock.authenticate('login', {
      loginId: 'Doan_Du',
      password: 'secret456',
    })
    expect(accBRes.ok).toBe(true)
    if (!accBRes.ok) return
    expect(accBRes.session.loginId).toBe('doan_du')
    expect(accBRes.session.userId).toBe('local_doan_du')

    const guestKey = resolveLocalSaveKey(guestRes.session.userId, guestRes.session.mode)
    const keyA = resolveLocalSaveKey(accARes.session.userId, accARes.session.mode)
    const keyB = resolveLocalSaveKey(accBRes.session.userId, accBRes.session.mode)

    expect(guestKey).toBe('hiep_khach_hanh.save.v1.guest')
    expect(keyA).toBe('hiep_khach_hanh.save.v1.local_kieu_phong')
    expect(keyB).toBe('hiep_khach_hanh.save.v1.local_doan_du')
    expect(new Set([guestKey, keyA, keyB]).size).toBe(3)

    const repoGuest = new LocalSaveRepository(storage, guestKey)
    const repoA = new LocalSaveRepository(storage, keyA)
    const repoB = new LocalSaveRepository(storage, keyB)

    const makeSave = (name: string) => {
      const coord = new SaveCoordinator(repoGuest)
      const slices = createDefaultM2SaveV1Slices(1000)
      slices.player.characterCreated = true
      slices.player.characterName = name
      return coord.serializeEnvelope(slices, 1000)
    }

    repoGuest.saveRaw(makeSave('KhachGiangHo'))
    repoA.saveRaw(makeSave('KieuPhongHero'))
    repoB.saveRaw(makeSave('DoanDuHero'))

    expect(new SaveCoordinator(repoGuest).loadFromRepository().slices?.player.characterName).toBe('KhachGiangHo')
    expect(new SaveCoordinator(repoA).loadFromRepository().slices?.player.characterName).toBe('KieuPhongHero')
    expect(new SaveCoordinator(repoB).loadFromRepository().slices?.player.characterName).toBe('DoanDuHero')

    expect(readLocalAuthSession()?.userId).toBe('local_doan_du')
    const resumed = await mock.resumeStoredSession()
    expect(resumed).toMatchObject({
      ok: true,
      session: { mode: 'login', loginId: 'doan_du', userId: 'local_doan_du' },
    })

    await mock.logout()
    expect(readLocalAuthSession()).toBeNull()
  })

  it('unifies resumeSession detection across local and firebase BackendModes', () => {
    const localEnv = { VITE_BACKEND_MODE: 'local', VITE_CLOUD_ONLY_SAVE: 'false' }
    const firebaseCacheEnv = { VITE_BACKEND_MODE: 'firebase', VITE_CLOUD_ONLY_SAVE: 'false' }

    expect(hasValidStoredBackendSession(localEnv)).toBe(false)
    expect(hasValidStoredBackendSession({ VITE_BACKEND_MODE: 'firebase' })).toBe(false)

    writeFirebaseSession({
      uid: 'fb_uid_88',
      loginId: 'lenh_ho_xung',
      idToken: 'id_tok',
      refreshToken: 'ref_tok',
      expiresAtMs: Date.now() + 3600_000,
    })
    expect(hasValidStoredBackendSession({ VITE_BACKEND_MODE: 'firebase' })).toBe(true)
    expect(readStoredBackendAuthSession({ VITE_BACKEND_MODE: 'firebase' })).toMatchObject({
      mode: 'login',
      userId: 'fb_uid_88',
      loginId: 'lenh_ho_xung',
    })
    expect(readResumeCandidate({ VITE_BACKEND_MODE: 'firebase' })).toBeNull()
    expect(readStoredBackendAuthSession(localEnv)).toBeNull()
    expect(firebaseCacheEnv.VITE_BACKEND_MODE).toBe('firebase')

    clearSavedJourneyForReset('fb_uid_88', 'login', { VITE_BACKEND_MODE: 'firebase' })
    expect(hasValidStoredBackendSession({ VITE_BACKEND_MODE: 'firebase' })).toBe(false)
  })
})
