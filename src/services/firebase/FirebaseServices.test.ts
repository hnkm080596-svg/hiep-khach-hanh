// Unit and integration tests for Firebase Auth REST, Firestore Save v3, factories, and cloud-only RAM isolation.

// @vitest-environment jsdom
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AuthEntryScreen from '@/components/onboarding/AuthEntryScreen.vue'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { inspectLocalCharacterSave, readResumeCandidate } from '@/composables/resumeSession'
import { createAuthService } from '@/services/auth/AuthServiceFactory'
import { MockAuthService } from '@/services/auth/MockAuthService'
import { SupabaseAuthService } from '@/services/auth/SupabaseAuthService'
import { createCloudSaveService } from '@/services/save/CloudSaveServiceFactory'
import {
  checkpointSessionToCloudWithCasRetry,
  reconcileAuthenticatedCloudSave,
} from '@/services/save/CloudSaveSyncHelper'
import {
  clearSharedCloudMemoryStorage,
  createInMemorySaveStorage,
  getSharedCloudMemoryStorage,
  LocalSaveRepository,
  resolveActiveSaveStorage,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createDefaultM2SaveV1Slices, SaveCoordinator } from '@/services/save/SaveCoordinator'
import { defaultSupabaseCloudSaveService } from '@/services/supabase/SupabaseCloudSaveService'
import {
  FirebaseAuthService,
  ensureFreshFirebaseIdToken,
  forceRefreshFirebaseIdToken,
} from './FirebaseAuthService'
import { computeFirebaseContentHash } from './FirebaseCloudSaveHelpers'
import { FirebaseCloudSaveService, defaultFirebaseCloudSaveService } from './FirebaseCloudSaveService'
import { getFirebaseConfig, isCloudOnlySaveMode, resolveBackendMode } from './FirebaseConfig'
import {
  claimFirebaseTabSession,
  clearAllFirebaseSessions,
  clearFirebaseSession,
  clearPendingUnloadWrite,
  getFirebaseSessionEpoch,
  isFirebaseSessionSupersededByOtherTab,
  readFirebaseSession,
  readPendingUnloadWrite,
  recordPendingUnloadWrite,
  writeFirebaseSession,
} from './FirebaseSession'

const TEST_CONFIG = {
  apiKey: 'AIzaTestKey123',
  projectId: 'hiep-khach-hanh-play',
} as const

function makeEnvelope(savedAtMs: number, characterName: string): SaveEnvelopeV1 {
  const coord = new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage()))
  const slices = createDefaultM2SaveV1Slices(savedAtMs)
  slices.player.characterCreated = true
  slices.player.characterName = characterName
  return coord.serializeEnvelope(slices, savedAtMs)
}

function flushUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20))
}

function mountAuthEntry(props: Record<string, unknown>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en: enLocale },
  })
  const app = createApp(AuthEntryScreen, props)
  app.use(createPinia())
  app.use(i18n)
  app.mount(host)
  return { host, unmount: () => { app.unmount(); host.remove() } }
}

describe('Firebase Cloud-Only Auth, Firestore Save v3 & Storage Isolation', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    clearAllFirebaseSessions()
    clearSharedCloudMemoryStorage()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    localStorage.clear()
    sessionStorage.clear()
    clearAllFirebaseSessions()
    clearSharedCloudMemoryStorage()
    document.body.innerHTML = ''
  })

  it('resolves backend mode, Firebase config, and cloud-only flag cleanly', () => {
    expect(resolveBackendMode({})).toBe('local')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: ' Firebase ' })).toBe('firebase')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: 'SUPABASE' })).toBe('supabase')
    expect(resolveBackendMode({ VITE_BACKEND_MODE: 'unknown' })).toBe('local')

    expect(getFirebaseConfig({ VITE_FIREBASE_API_KEY: ' ', VITE_FIREBASE_PROJECT_ID: 'proj' })).toBeNull()
    expect(getFirebaseConfig({ VITE_FIREBASE_API_KEY: 'key1' })).toBeNull()
    expect(
      getFirebaseConfig({ VITE_FIREBASE_API_KEY: ' key1 ', VITE_FIREBASE_PROJECT_ID: ' proj1 ' }),
    ).toEqual({ apiKey: 'key1', projectId: 'proj1' })

    expect(isCloudOnlySaveMode({ VITE_BACKEND_MODE: 'local' })).toBe(false)
    expect(isCloudOnlySaveMode({ VITE_BACKEND_MODE: 'firebase' })).toBe(true)
    expect(isCloudOnlySaveMode({ VITE_BACKEND_MODE: 'local', VITE_CLOUD_ONLY_SAVE: 'true' })).toBe(true)
    expect(isCloudOnlySaveMode({ VITE_BACKEND_MODE: 'supabase', VITE_CLOUD_ONLY_SAVE: 'false' })).toBe(false)
  })

  it('persists FirebaseSession strictly in sessionStorage (never localStorage) with safe error fallback', () => {
    const localSetSpy = vi.spyOn(Storage.prototype, 'setItem')

    const session = {
      uid: 'fb-uid-1',
      loginId: 'kieu_phong',
      idToken: 'id-tok-1',
      refreshToken: 'ref-tok-1',
      expiresAtMs: Date.now() + 3600_000,
    }
    writeFirebaseSession(session)

    expect(sessionStorage.getItem('hiep_khach_hanh.firebase_session.v1')).not.toBeNull()
    expect(localStorage.length).toBe(0)
    expect(readFirebaseSession()).toEqual(session)
    expect(localSetSpy).toHaveBeenCalledTimes(1)

    const epochBefore = getFirebaseSessionEpoch()
    clearFirebaseSession()
    expect(readFirebaseSession()).toBeNull()
    expect(getFirebaseSessionEpoch()).toBeGreaterThan(epochBefore)

    // Corrupt JSON in sessionStorage is ignored safely.
    sessionStorage.setItem('hiep_khach_hanh.firebase_session.v1', '{bad-json')
    expect(readFirebaseSession()).toBeNull()

    // clearAllFirebaseSessions sweeps any prefixed keys cleanly.
    sessionStorage.setItem('hiep_khach_hanh.firebase_session.v1', JSON.stringify(session))
    sessionStorage.setItem('hiep_khach_hanh.firebase_session.extra', '1')
    clearAllFirebaseSessions()
    expect(sessionStorage.getItem('hiep_khach_hanh.firebase_session.v1')).toBeNull()
    expect(sessionStorage.getItem('hiep_khach_hanh.firebase_session.extra')).toBeNull()

    // Restricted sessionStorage fallback keeps session in tab memory without throwing.
    localSetSpy.mockRestore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    writeFirebaseSession(session)
    expect(readFirebaseSession()).toEqual(session)
    expect(localStorage.length).toBe(0)
  })

  it('validates credentials, rejects guest/upgrade, clears RAM save on login/logout, and maps Identity Toolkit errors', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const svc = new FirebaseAuthService(TEST_CONFIG, fetchMock)

    const guestRes = await svc.authenticate('guest')
    expect(guestRes).toEqual({
      ok: false,
      code: 'server_unavailable',
      message: 'onboarding.auth.errors.server_unavailable',
    })
    expect(fetchMock).not.toHaveBeenCalled()

    const badId = await svc.authenticate('login', { loginId: 'ab', password: 'password1' })
    expect(badId).toMatchObject({ ok: false, code: 'invalid_id' })
    const badPw = await svc.authenticate('register', { loginId: 'lenh_ho_xung', password: '123' })
    expect(badPw).toMatchObject({ ok: false, code: 'weak_password' })
    expect(await svc.upgradeGuest()).toMatchObject({ ok: false, code: 'not_guest' })
    expect(fetchMock).not.toHaveBeenCalled()

    // Register sends synthetic email and writes sessionStorage.
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          idToken: 'id_reg_1',
          refreshToken: 'ref_reg_1',
          expiresIn: '3600',
          localId: 'uid_reg_1',
        }),
        { status: 200 },
      ),
    )
    const regRes = await svc.authenticate('register', {
      loginId: 'Doc_Co',
      password: 'password123',
    })
    expect(regRes.ok).toBe(true)
    if (regRes.ok) {
      expect(regRes.session).toMatchObject({
        mode: 'register',
        loginId: 'doc_co',
        userId: 'uid_reg_1',
      })
    }
    const [regUrl, regInit] = fetchMock.mock.calls[0]!
    expect(String(regUrl)).toBe(
      'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=AIzaTestKey123',
    )
    expect(JSON.parse(String(regInit?.body))).toEqual({
      email: 'doc_co@accounts.hiep-khach-hanh.invalid',
      password: 'password123',
      returnSecureToken: true,
    })

    // Seed RAM save, then sign in as another account -> RAM save must be wiped.
    getSharedCloudMemoryStorage().setItem('hiep_khach_hanh.save.v1.uid_reg_1', '{"stale":true}')
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          idToken: 'id_login_2',
          refreshToken: 'ref_login_2',
          expiresIn: '3600',
          localId: 'uid_login_2',
        }),
        { status: 200 },
      ),
    )
    const loginRes = await svc.authenticate('login', {
      loginId: 'Kieu_Phong',
      password: 'password123',
    })
    expect(loginRes.ok).toBe(true)
    expect(getSharedCloudMemoryStorage().getItem('hiep_khach_hanh.save.v1.uid_reg_1')).toBeNull()
    expect(localStorage.length).toBe(0)

    // Verify all mapped Firebase Auth error messages.
    const errorCases: Array<[number, string, string]> = [
      [400, 'EMAIL_EXISTS', 'id_taken'],
      [400, 'INVALID_LOGIN_CREDENTIALS', 'invalid_credentials'],
      [400, 'EMAIL_NOT_FOUND', 'invalid_credentials'],
      [400, 'INVALID_PASSWORD', 'invalid_credentials'],
      [400, 'TOO_MANY_ATTEMPTS_TRY_LATER : Access temporarily disabled', 'rate_limited'],
      [400, 'WEAK_PASSWORD : Password should be at least 6 characters', 'weak_password'],
      [400, 'OPERATION_NOT_ALLOWED', 'server_unavailable'],
      [429, 'RATE_LIMIT', 'rate_limited'],
    ]
    for (const [status, firebaseMsg, expectedCode] of errorCases) {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: status, message: firebaseMsg } }), { status }),
      )
      const errRes = await svc.authenticate('login', {
        loginId: 'Kieu_Phong',
        password: 'password123',
      })
      expect(errRes).toEqual({
        ok: false,
        code: expectedCode,
        message: `onboarding.auth.errors.${expectedCode}`,
      })
    }

    // Logout clears both FirebaseSession and RAM save.
    getSharedCloudMemoryStorage().setItem('hiep_khach_hanh.save.v1.uid_login_2', '{"inRam":true}')
    const out = await svc.logout()
    expect(out).toEqual({ serverRevoke: 'skipped', signout: 'confirmed' })
    expect(readFirebaseSession()).toBeNull()
    expect(getSharedCloudMemoryStorage().getItem('hiep_khach_hanh.save.v1.uid_login_2')).toBeNull()
  })

  it('refreshes near-expiry Firebase ID tokens single-flight via securetoken and handles terminal vs transient failures', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const svc = new FirebaseAuthService(TEST_CONFIG, fetchMock)

    expect(await svc.resumeStoredSession()).toMatchObject({
      ok: false,
      code: 'no_stored_session',
    })

    // Fresh token (> 60s left) returns without calling securetoken.
    writeFirebaseSession({
      uid: 'uid-fresh',
      loginId: 'mo_dung',
      idToken: 'fresh-tok',
      refreshToken: 'ref-1',
      expiresAtMs: Date.now() + 120_000,
    })
    const freshRes = await svc.resumeStoredSession()
    expect(freshRes.ok).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()

    // Near-expiry (< 60s left) exchanges refreshToken once even across concurrent callers.
    writeFirebaseSession({
      uid: 'uid-expiring',
      loginId: 'doan_du',
      idToken: 'stale-tok',
      refreshToken: 'ref-expiring',
      expiresAtMs: Date.now() + 30_000,
    })
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id_token: 'new-id-tok',
          refresh_token: 'new-ref-tok',
          expires_in: '3600',
          user_id: 'uid-expiring',
        }),
        { status: 200 },
      ),
    )

    const [t1, t2] = await Promise.all([
      ensureFreshFirebaseIdToken(TEST_CONFIG, fetchMock),
      ensureFreshFirebaseIdToken(TEST_CONFIG, fetchMock),
    ])
    expect(t1).toBe('new-id-tok')
    expect(t2).toBe('new-id-tok')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [tokUrl, tokInit] = fetchMock.mock.calls[0]!
    expect(String(tokUrl)).toBe('https://securetoken.googleapis.com/v1/token?key=AIzaTestKey123')
    expect((tokInit?.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    )
    expect(String(tokInit?.body)).toContain('grant_type=refresh_token')
    expect(String(tokInit?.body)).toContain('refresh_token=ref-expiring')
    expect(readFirebaseSession()?.idToken).toBe('new-id-tok')

    // Transient 503 preserves session and maps to server_unavailable.
    writeFirebaseSession({
      uid: 'uid-transient',
      loginId: 'hu_truc',
      idToken: 'stale-tok',
      refreshToken: 'ref-2',
      expiresAtMs: Date.now() + 5_000,
    })
    fetchMock.mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
    const transientRes = await svc.resumeStoredSession()
    expect(transientRes).toMatchObject({ ok: false, code: 'server_unavailable' })
    expect(readFirebaseSession()).not.toBeNull()

    // Terminal 400 clears stored session and maps to invalid_credentials.
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'TOKEN_EXPIRED' } }), { status: 400 }),
    )
    const expiredRes = await svc.resumeStoredSession()
    expect(expiredRes).toMatchObject({ ok: false, code: 'invalid_credentials' })
    expect(readFirebaseSession()).toBeNull()
  })

  it('selects Firebase, Supabase, or Local implementations via AuthServiceFactory and CloudSaveServiceFactory', () => {
    expect(createAuthService({ VITE_BACKEND_MODE: 'local' })).toBeInstanceOf(MockAuthService)
    expect(
      createAuthService({
        VITE_BACKEND_MODE: 'firebase',
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_PROJECT_ID: 'proj',
      }),
    ).toBeInstanceOf(FirebaseAuthService)
    expect(
      createAuthService({
        VITE_BACKEND_MODE: 'supabase',
        VITE_SUPABASE_URL: 'https://demo.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_123',
      }),
    ).toBeInstanceOf(SupabaseAuthService)

    expect(createCloudSaveService({ VITE_BACKEND_MODE: 'local' })).toBe(defaultSupabaseCloudSaveService)
    expect(
      createCloudSaveService({
        VITE_BACKEND_MODE: 'firebase',
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_PROJECT_ID: 'proj',
      }),
    ).toBeInstanceOf(FirebaseCloudSaveService)
  })

  it('loads and checkpoints Firestore documents with CAS preconditions, skipIfUnchanged hash, keepalive limit, and conflict codes', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const saveSvc = new FirebaseCloudSaveService({ config: TEST_CONFIG, fetchFn: fetchMock })
    expect(saveSvc.isConfigured()).toBe(true)
    expect(new FirebaseCloudSaveService({ config: null, fetchFn: fetchMock }).isConfigured()).toBe(false)

    // Unauthenticated fails cleanly.
    expect(await saveSvc.loadCharacterSaveV3()).toMatchObject({
      ok: false,
      found: false,
      reason: 'unauthenticated_or_offline',
    })

    writeFirebaseSession({
      uid: 'uid/special',
      loginId: 'lenh_ho',
      idToken: 'tok-valid',
      refreshToken: 'ref-valid',
      expiresAtMs: Date.now() + 3600_000,
    })

    // 404 -> found: false, revision: 0.
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 }))
    const emptyLoad = await saveSvc.loadCharacterSaveV3()
    expect(emptyLoad).toEqual({ ok: true, found: false, revision: 0 })

    // Initial save (expectedRevision === 0) -> PATCH ?currentDocument.exists=false, revision: "1".
    const env1 = makeEnvelope(1000, 'TieuNguNhi')
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '1' } } }), { status: 200 }),
    )
    const firstWrite = await saveSvc.checkpointCharacterSaveV3({
      envelope: env1,
      skipIfUnchanged: true,
      keepalive: true,
    })
    expect(firstWrite).toEqual({ ok: true, revision: 1, schemaVersion: 3 })
    const [patch1Url, patch1Init] = fetchMock.mock.calls[1]!
    expect(String(patch1Url)).toBe(
      'https://firestore.googleapis.com/v1/projects/hiep-khach-hanh-play/databases/(default)/documents/character_saves/uid%2Fspecial?currentDocument.exists=false',
    )
    expect(patch1Init?.keepalive).toBe(true)
    const patch1Body = JSON.parse(String(patch1Init?.body)) as {
      fields: Record<string, { stringValue?: string; integerValue?: string }>
    }
    expect(patch1Body.fields.userId?.stringValue).toBe('uid/special')
    expect(patch1Body.fields.schemaVersion?.integerValue).toBe('3')
    expect(patch1Body.fields.revision?.integerValue).toBe('1')
    expect(patch1Body.fields.savedAtMs?.integerValue).toBe('1000')
    expect(typeof patch1Body.fields.clientHash?.stringValue).toBe('string')

    // Unchanged content with different savedAtMs & clock.lastSavedWallMs -> skipIfUnchanged skips Firestore write.
    const env1LaterTimestamp = structuredClone(env1)
    env1LaterTimestamp.savedAtMs = 5000
    ;(env1LaterTimestamp.slices.clock as { lastSavedWallMs: number }).lastSavedWallMs = 5000
    const skipped = await saveSvc.checkpointCharacterSaveV3({
      envelope: env1LaterTimestamp,
      skipIfUnchanged: true,
    })
    expect(skipped).toEqual({ ok: true, skipped: true, revision: 1, schemaVersion: 3 })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    // Changed character state -> PATCH ?currentDocument.exists=true, revision: "2".
    const env2 = makeEnvelope(6000, 'HoaVoKhuyet')
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '2' } } }), { status: 200 }),
    )
    const secondWrite = await saveSvc.checkpointCharacterSaveV3({
      envelope: env2,
      skipIfUnchanged: true,
    })
    expect(secondWrite).toEqual({ ok: true, revision: 2, schemaVersion: 3 })
    expect(String(fetchMock.mock.calls[2]![0])).toContain('?currentDocument.exists=true')

    // Oversized payload (>= 60KB): keepalive unload write skips cleanly instead of downgrading; regular write succeeds.
    const bigEnv = makeEnvelope(7000, 'HoaVoKhuyet')
    ;(bigEnv.slices.world as { storyFlags: Record<string, boolean> }).storyFlags = Object.fromEntries(
      Array.from({ length: 2500 }, (_, idx) => [`flag_long_key_padding_${idx}`, true]),
    )
    const bigKeepaliveSkipped = await saveSvc.checkpointCharacterSaveV3({ envelope: bigEnv, keepalive: true })
    expect(bigKeepaliveSkipped).toEqual({ ok: false, skipped: true, reason: 'keepalive_payload_too_large' })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '3' } } }), { status: 200 }),
    )
    const bigWrite = await saveSvc.checkpointCharacterSaveV3({ envelope: bigEnv })
    expect(bigWrite).toEqual({ ok: true, revision: 3, schemaVersion: 3 })
    expect(fetchMock.mock.calls[3]![1]?.keepalive).toBeUndefined()

    // 200 load parses Firestore document fields and caches revision.
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          fields: {
            revision: { integerValue: '9' },
            schemaVersion: { integerValue: '3' },
            savedAtMs: { integerValue: '9999' },
            clientHash: { stringValue: 'abc123' },
            payloadJson: { stringValue: JSON.stringify(env2) },
          },
        }),
        { status: 200 },
      ),
    )
    const loaded = await saveSvc.loadCharacterSaveV3()
    expect(loaded).toMatchObject({
      ok: true,
      found: true,
      revision: 9,
      schemaVersion: 3,
      payloadHash: 'abc123',
      savedAtMs: 9999,
    })
    expect(saveSvc.getCachedRevision('uid/special')).toBe(9)

    // 409 / 412 / 403 verify via GET: real CAS divergence -> cas_revision_mismatch; GET 403 -> permission_denied; same rev -> rule_validation_rejected.
    for (const status of [409, 412, 403]) {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: status } }), { status }))
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ fields: { revision: { integerValue: '12' }, clientHash: { stringValue: 'other' } } }), { status: 200 }),
      )
      const conflict = await saveSvc.checkpointCharacterSaveV3({ envelope: env1 })
      expect(conflict).toEqual({ ok: false, reason: 'cas_revision_mismatch', serverRevision: 12 })
      saveSvc.setCachedRevision('uid/special', 9)
    }

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403 } }), { status: 403 }))
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403 } }), { status: 403 }))
    expect(await saveSvc.checkpointCharacterSaveV3({ envelope: env1 })).toEqual({
      ok: false,
      reason: 'permission_denied',
    })

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403 } }), { status: 403 }))
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '9' }, clientHash: { stringValue: 'x' } } }), { status: 200 }),
    )
    expect(await saveSvc.checkpointCharacterSaveV3({ envelope: env1 })).toEqual({
      ok: false,
      reason: 'rule_validation_rejected',
      serverRevision: 9,
    })

    // savedAtMs <= 0 clamps positively (> 0) so firestore.rules savedAtMs > 0 invariant holds.
    const zeroTsEnv = makeEnvelope(0, 'ZeroClock')
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '10' } } }), { status: 200 }),
    )
    const zeroWrite = await saveSvc.checkpointCharacterSaveV3({ envelope: zeroTsEnv, expectedRevision: 9 })
    expect(zeroWrite).toEqual({ ok: true, revision: 10, schemaVersion: 3 })
    const zeroBody = JSON.parse(String(fetchMock.mock.calls[fetchMock.mock.calls.length - 1]![1]?.body)) as {
      fields: Record<string, { integerValue?: string }>
    }
    expect(Number(zeroBody.fields.savedAtMs?.integerValue)).toBeGreaterThan(0)
    expect(Number(zeroBody.fields.updatedAt?.integerValue)).toBeGreaterThan(0)
  })

  it('eliminates localStorage save persistence and resume in cloud-only mode while preserving local mode', async () => {
    expect(resolveActiveSaveStorage({ VITE_BACKEND_MODE: 'local' })).toBe(window.localStorage)
    expect(resolveActiveSaveStorage({ VITE_BACKEND_MODE: 'firebase' })).toBe(
      getSharedCloudMemoryStorage(),
    )

    // Pre-existing localStorage guest save must be ignored completely in cloud-only mode.
    const localGuestEnv = makeEnvelope(9_999_999, 'LocalShouldBeIgnored')
    localStorage.setItem(resolveLocalSaveKey('guest'), JSON.stringify(localGuestEnv))
    localStorage.setItem(resolveLocalSaveKey('uid-cloud'), JSON.stringify(localGuestEnv))

    vi.stubEnv('VITE_BACKEND_MODE', 'firebase')
    expect(readResumeCandidate()).toBeNull()
    expect(inspectLocalCharacterSave('uid-cloud', 'login')).toEqual({
      completed: false,
      quarantined: false,
    })

    // Seed stale RAM entry newer than cloud -> cloud-only reconcile MUST overwrite with cloud and return 'pulled_cloud'.
    const ramRepo = new LocalSaveRepository(
      getSharedCloudMemoryStorage(),
      resolveLocalSaveKey('uid-cloud'),
    )
    ramRepo.saveRaw(makeEnvelope(9_000_000, 'StaleRamHero'))
    const cloudEnv = makeEnvelope(1_500, 'AuthoritativeCloudHero')
    const cloudSvc = {
      loadCharacterSaveV3: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          found: true,
          revision: 4,
          payload: cloudEnv,
          savedAtMs: 1_500,
        })
        .mockResolvedValueOnce({ ok: true, found: false, revision: 0 })
        .mockResolvedValueOnce({ ok: false, found: false, revision: 0, reason: 'http_503' }),
      checkpointCharacterSaveV3: vi.fn(),
      setCachedRevision: vi.fn(),
    }

    const pulled = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId: 'uid-cloud' },
      cloudService: cloudSvc,
      cloudOnly: true,
    })
    expect(pulled).toEqual({
      source: 'pulled_cloud',
      localUpdatedFromCloud: true,
      quarantined: false,
      revision: 4,
    })
    expect(
      new SaveCoordinator(ramRepo).loadFromRepository().slices?.player.characterName,
    ).toBe('AuthoritativeCloudHero')

    // Empty cloud clears RAM save and returns 'none'.
    const noneRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId: 'uid-cloud' },
      cloudService: cloudSvc,
      cloudOnly: true,
    })
    expect(noneRes).toEqual({
      source: 'none',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    })
    expect(ramRepo.loadRaw()).toBeNull()

    // Unavailable cloud returns 'cloud_unavailable'.
    const unavailRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId: 'uid-cloud' },
      cloudService: cloudSvc,
      cloudOnly: true,
    })
    expect(unavailRes).toEqual({
      source: 'cloud_unavailable',
      localUpdatedFromCloud: false,
      quarantined: false,
      revision: 0,
    })

    // Ensure localStorage entry was never modified by cloud-only operations.
    expect(JSON.parse(localStorage.getItem(resolveLocalSaveKey('uid-cloud'))!).slices.player.characterName).toBe(
      'LocalShouldBeIgnored',
    )

    // Verify CAS conflict callback fires on cas_revision_mismatch.
    const onQuarantine = vi.fn()
    await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => cloudEnv,
      userId: 'uid-cloud',
      authMode: 'login',
      cloudService: {
        loadCharacterSaveV3: vi.fn(),
        checkpointCharacterSaveV3: vi
          .fn()
          .mockResolvedValue({ ok: false, reason: 'cas_revision_mismatch' }),
        setCachedRevision: vi.fn(),
      },
      onCasConflictQuarantine: onQuarantine,
    })
    expect(onQuarantine).toHaveBeenCalledTimes(1)
  })

  it('disables Guest button, shows cloud-only hint, and formats AuthErrorCode in AuthEntryScreen when cloudOnly is active', async () => {
    const failingService = {
      authenticate: vi.fn().mockResolvedValue({
        ok: false,
        code: 'invalid_credentials',
        message: 'onboarding.auth.errors.invalid_credentials',
      }),
      resumeStoredSession: vi.fn().mockResolvedValue({
        ok: false,
        code: 'no_stored_session',
        message: 'onboarding.auth.errors.no_stored_session',
      }),
      upgradeGuest: vi.fn().mockResolvedValue({
        ok: false,
        code: 'not_guest',
        message: 'onboarding.auth.errors.not_guest',
      }),
      logout: vi.fn().mockResolvedValue({ serverRevoke: 'skipped', signout: 'confirmed' }),
    }
    const mounted = mountAuthEntry({
      service: failingService,
      skipCurtain: true,
      cloudOnly: true,
    })
    const { host } = mounted
    await flushUi()

    const guestBtn = host.querySelector<HTMLButtonElement>('[data-testid="auth-guest-button"]')
    expect(guestBtn).not.toBeNull()
    expect(guestBtn?.disabled).toBe(true)
    guestBtn?.click()
    await flushUi()
    expect(failingService.authenticate).not.toHaveBeenCalled()
    expect(host.querySelector('[data-testid="auth-cloud-only-hint"]')?.textContent?.trim()).toBe(
      viLocale.onboarding.auth.cloudOnlyPlaytestHint,
    )

    // Open Login drawer and submit credentials to verify error rendering.
    host.querySelector<HTMLButtonElement>('[data-testid="opening-login-button"]')?.click()
    await flushUi()
    const idInput = host.querySelector<HTMLInputElement>('[data-testid="auth-input-id"]')!
    const pwInput = host.querySelector<HTMLInputElement>('[data-testid="auth-input-password"]')!
    idInput.value = 'kieu_phong'
    idInput.dispatchEvent(new Event('input'))
    pwInput.value = 'wrongpass'
    pwInput.dispatchEvent(new Event('input'))
    await flushUi()
    host.querySelector<HTMLFormElement>('#auth-credential-panel')?.dispatchEvent(new Event('submit'))
    await flushUi()

    const errLine = host.querySelector('#auth-error-submit')
    expect(errLine?.textContent?.trim()).toBe(viLocale.onboarding.auth.errors.invalid_credentials)

    mounted.unmount()
  })

  it('keeps user on AuthEntryScreen with cloud-save-unavailable-banner when cloud reconcile fails in cloud-only mode', async () => {
    vi.stubEnv('VITE_BACKEND_MODE', 'firebase')
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'AIzaTestKey123')
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'hiep-khach-hanh-play')
    vi.resetModules()

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const target = String(url)
      if (target.includes('identitytoolkit.googleapis.com')) {
        return new Response(
          JSON.stringify({
            idToken: 'app-id-tok',
            refreshToken: 'app-ref-tok',
            expiresIn: '3600',
            localId: 'app-uid-1',
          }),
          { status: 200 },
        )
      }
      if (target.includes('firestore.googleapis.com')) {
        return new Response(JSON.stringify({ error: { code: 503 } }), { status: 503 })
      }
      return new Response('{}', { status: 404 })
    })

    const { default: FreshApp } = await import('@/App.vue')
    const host = document.createElement('div')
    document.body.appendChild(host)
    const i18n = createI18n({
      legacy: false,
      locale: 'vi',
      fallbackLocale: 'en',
      missingWarn: false,
      messages: { vi: viLocale, en: enLocale },
    })
    const app = createApp(FreshApp)
    app.use(createPinia())
    app.use(i18n)
    app.mount(host)
    await flushUi()
    await flushUi()

    // Submit login using AuthEntryScreen -> App.vue handleAuthenticated reconciles via Firestore and fails closed.
    host.querySelector<HTMLButtonElement>('[data-testid="opening-login-button"]')?.click()
    await flushUi()
    const idInput = host.querySelector<HTMLInputElement>('[data-testid="auth-input-id"]')!
    const pwInput = host.querySelector<HTMLInputElement>('[data-testid="auth-input-password"]')!
    idInput.value = 'kieu_phong'
    idInput.dispatchEvent(new Event('input'))
    pwInput.value = 'giangho123'
    pwInput.dispatchEvent(new Event('input'))
    await flushUi()
    host.querySelector<HTMLFormElement>('#auth-credential-panel')?.dispatchEvent(new Event('submit'))
    await flushUi()
    await flushUi()

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(
      host.querySelector('[data-testid="cloud-save-unavailable-banner"]')?.textContent?.trim(),
    ).toBe(viLocale.settings.cloudSaveUnavailableBanner)
    expect(host.querySelector('[data-testid="save-quarantine-banner"]')).toBeNull()
    expect(host.querySelector('[data-testid="auth-screen"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="character-creation-screen"]')).toBeNull()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.getItem('hiep_khach_hanh.firebase_session.v1')).toContain('app-uid-1')

    app.unmount()
    host.remove()
  })

  it('isolates inflight token refresh across logout/login, serializes concurrent checkpoints, recovers from 401, and guards payload size', async () => {
    let releaseSlowRefresh: (res: Response) => void = () => {}
    const slowPromise = new Promise<Response>((resolve) => {
      releaseSlowRefresh = resolve
    })
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockReturnValueOnce(slowPromise)

    writeFirebaseSession({
      uid: 'uid-user-a',
      loginId: 'user_a',
      idToken: 'stale-a',
      refreshToken: 'ref-a',
      expiresAtMs: Date.now() + 1_000,
    })
    const userARefresh = ensureFreshFirebaseIdToken(TEST_CONFIG, fetchMock)

    // Switch session to User B before User A's refresh settles.
    clearFirebaseSession()
    writeFirebaseSession({
      uid: 'uid-user-b',
      loginId: 'user_b',
      idToken: 'stale-b',
      refreshToken: 'ref-b',
      expiresAtMs: Date.now() + 1_000,
    })
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id_token: 'fresh-b', refresh_token: 'ref-b-2', expires_in: '3600', user_id: 'uid-user-b' }),
        { status: 200 },
      ),
    )
    const userBRefresh = ensureFreshFirebaseIdToken(TEST_CONFIG, fetchMock)
    releaseSlowRefresh(
      new Response(
        JSON.stringify({ id_token: 'fresh-a', refresh_token: 'ref-a-2', expires_in: '3600', user_id: 'uid-user-a' }),
        { status: 200 },
      ),
    )
    const [tokA, tokB] = await Promise.all([userARefresh, userBRefresh])
    expect(tokA).toBeNull()
    expect(tokB).toBe('fresh-b')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1]![1]?.body)).toContain('refresh_token=ref-b')

    // Concurrent checkpoints on same uid serialize (0 -> 1 -> 2) without self-CAS collision.
    const saveSvc = new FirebaseCloudSaveService({ config: TEST_CONFIG, fetchFn: fetchMock })
    let releaseFirstPatch: (res: Response) => void = () => {}
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        releaseFirstPatch = resolve
      }),
    )
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '2' } } }), { status: 200 }),
    )
    const p1 = saveSvc.checkpointCharacterSaveV3({ envelope: makeEnvelope(1000, 'First') })
    const p2 = saveSvc.checkpointCharacterSaveV3({ envelope: makeEnvelope(2000, 'Second') })
    await flushUi()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    releaseFirstPatch(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '1' } } }), { status: 200 }),
    )
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toEqual({ ok: true, revision: 1, schemaVersion: 3 })
    expect(r2).toEqual({ ok: true, revision: 2, schemaVersion: 3 })
    expect(String(fetchMock.mock.calls[2]![0])).toContain('currentDocument.exists=false')
    expect(String(fetchMock.mock.calls[3]![0])).toContain('currentDocument.exists=true')

    // 401 on load triggers force-refresh once and retries with refreshed token.
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 401 } }), { status: 401 }))
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ id_token: 'clock-skew-fresh', refresh_token: 'ref-b-3', expires_in: '3600', user_id: 'uid-user-b' }),
        { status: 200 },
      ),
    )
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 }))
    const recoveredLoad = await saveSvc.loadCharacterSaveV3()
    expect(recoveredLoad).toEqual({ ok: true, found: false, revision: 0 })

    // Oversized payload (> 900KB) fails fast without sending PATCH or triggering false CAS conflict.
    const hugeEnv = makeEnvelope(3000, 'HugeHero')
    ;(hugeEnv.slices.world as { storyFlags: Record<string, boolean> }).storyFlags = {
      huge_blob: 'x'.repeat(905_000) as unknown as boolean,
    }
    const callsBeforeHuge = fetchMock.mock.calls.length
    const hugeRes = await saveSvc.checkpointCharacterSaveV3({ envelope: hugeEnv })
    expect(hugeRes).toEqual({ ok: false, reason: 'payload_too_large' })
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeHuge)
  })

  it('ignores localStorage save in AuthEntryScreen with cloudOnly prop and blocks Supabase guest resume in cloud-only mode', async () => {
    localStorage.setItem(resolveLocalSaveKey('guest'), JSON.stringify(makeEnvelope(1000, 'LocalSave')))
    const mounted = mountAuthEntry({
      service: new MockAuthService(0),
      skipCurtain: true,
      cloudOnly: true,
    })
    await flushUi()

    expect(mounted.host.querySelector('[data-testid="auth-continue-button"]')).toBeNull()
    const guestBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-guest-button"]')
    expect(guestBtn?.disabled).toBe(true)
    mounted.unmount()

    vi.stubEnv('VITE_CLOUD_ONLY_SAVE', 'true')
    const { storeSupabaseSession, readSupabaseSession, clearSupabaseSession } = await import(
      '@/services/supabase/SupabaseSession'
    )
    storeSupabaseSession({
      accessToken: 'guest-tok',
      refreshToken: 'guest-ref',
      sessionId: 'sess-guest-1',
      userId: 'uid-guest-1',
      mode: 'guest',
      expiresAtMs: Date.now() + 3600_000,
    })
    const supa = new SupabaseAuthService({ url: 'https://demo.supabase.co', anonKey: 'sb_publishable_123' })
    const resumed = await supa.resumeStoredSession()
    expect(resumed).toMatchObject({ ok: false, code: 'server_unavailable' })
    expect(readSupabaseSession()).toBeNull()
    clearSupabaseSession()
  })

  it('never throws Illegal invocation when globalThis.fetch requires a Window receiver', async () => {
    const calledUrls: string[] = []
    async function strictWindowFetch(this: unknown, input: RequestInfo | URL): Promise<Response> {
      if (this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation")
      }
      const url = String(input)
      calledUrls.push(url)
      if (url.includes('accounts:signInWithPassword')) {
        return new Response(
          JSON.stringify({ idToken: 'strict-tok-1', refreshToken: 'strict-ref-1', expiresIn: '3600', localId: 'strict-uid-1' }),
          { status: 200 },
        )
      }
      if (url.includes('accounts:signUp')) {
        return new Response(
          JSON.stringify({ idToken: 'strict-tok-2', refreshToken: 'strict-ref-2', expiresIn: '3600', localId: 'strict-uid-2' }),
          { status: 200 },
        )
      }
      if (url.includes('securetoken.googleapis.com')) {
        return new Response(
          JSON.stringify({ id_token: 'strict-tok-refreshed', refresh_token: 'strict-ref-3', expires_in: '3600', user_id: 'strict-uid-2' }),
          { status: 200 },
        )
      }
      if (url.includes('currentDocument.exists=false')) {
        return new Response(JSON.stringify({ fields: { revision: { integerValue: '1' } } }), { status: 200 })
      }
      return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 })
    }

    vi.stubGlobal('fetch', strictWindowFetch)

    const loginRes = await new FirebaseAuthService(TEST_CONFIG).authenticate('login', {
      loginId: 'strict_login_1',
      password: 'Password123',
    })
    expect(loginRes.ok).toBe(true)

    const regRes = await new FirebaseAuthService(TEST_CONFIG, globalThis.fetch).authenticate('register', {
      loginId: 'strict_reg_2',
      password: 'Password123',
    })
    expect(regRes.ok).toBe(true)

    const refreshed = await forceRefreshFirebaseIdToken(TEST_CONFIG)
    expect(refreshed).toBe('strict-tok-refreshed')

    const cloudSvc = new FirebaseCloudSaveService(TEST_CONFIG)
    const loadRes = await cloudSvc.loadCharacterSaveV3()
    expect(loadRes).toEqual({ ok: true, found: false, revision: 0 })

    const cpRes = await cloudSvc.checkpointCharacterSaveV3({ envelope: makeEnvelope(2500, 'StrictHero') })
    expect(cpRes).toEqual({ ok: true, revision: 1, schemaVersion: 3 })
    expect(calledUrls.length).toBe(5)
  })

  it('returns singleton Firebase save service when env omitted, ignores clock tickers in hash, and recovers ambiguous timeouts', async () => {
    vi.stubEnv('VITE_BACKEND_MODE', 'firebase')
    expect(createCloudSaveService()).toBe(defaultFirebaseCloudSaveService)

    const envA = makeEnvelope(1000, 'IdleHero')
    const envB = structuredClone(envA)
    envB.savedAtMs = 999_999
    const clockB = envB.slices.clock as Record<string, unknown>
    clockB.lastSavedWallMs = 999_999
    clockB.totalPlaySeconds = 7_200
    clockB.worldTimeOfDay01 = 0.87
    expect(computeFirebaseContentHash(envA)).toBe(computeFirebaseContentHash(envB))

    writeFirebaseSession({
      uid: 'uid-ambig-1',
      loginId: 'ambig_1',
      idToken: 'tok-ambig',
      refreshToken: 'ref-ambig',
      expiresAtMs: Date.now() + 3600_000,
    })
    const fetchMock = vi.fn<typeof fetch>()
    const saveSvc = new FirebaseCloudSaveService({ config: TEST_CONFIG, fetchFn: fetchMock })
    saveSvc.setCachedRevision('uid-ambig-1', 1)

    const hashA = computeFirebaseContentHash(envA)
    // Attempt 1 drops after server actually committed rev 2.
    fetchMock.mockRejectedValueOnce(new Error('network timeout'))
    expect(await saveSvc.checkpointCharacterSaveV3({ envelope: envA })).toEqual({
      ok: false,
      reason: 'cloud_network_error',
    })

    // Attempt 2 sees 403/409, verification GET finds matching rev 2 & hashA -> adopts rev 2 and succeeds rev 3.
    const envC = makeEnvelope(2000, 'MovedHero')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 403 } }), { status: 403 }))
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ fields: { revision: { integerValue: '2' }, clientHash: { stringValue: hashA } } }), { status: 200 }),
    )
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ fields: { revision: { integerValue: '3' } } }), { status: 200 }))

    const recovered = await saveSvc.checkpointCharacterSaveV3({ envelope: envC })
    expect(recovered).toEqual({ ok: true, revision: 3, schemaVersion: 3 })
    expect(saveSvc.getCachedRevision('uid-ambig-1')).toBe(3)
  })

  it('guards stale epochs on load/save, orders load behind pending writes, handles BroadcastChannel claim & saveNowIfWritable', async () => {
    const channels: Array<{ onmessage: ((ev: MessageEvent) => void) | null; postMessage: (d: unknown) => void }> = []
    class FakeBroadcastChannel {
      onmessage: ((ev: MessageEvent) => void) | null = null
      constructor(_name: string) { channels.push(this) }
      postMessage(data: unknown) {
        for (const ch of channels) {
          if (ch !== this) ch.onmessage?.({ data } as MessageEvent)
        }
      }
    }
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel)

    writeFirebaseSession({
      uid: 'uid-tab-1',
      loginId: 'tab_user',
      idToken: 'tok-tab-1',
      refreshToken: 'ref-tab-1',
      expiresAtMs: Date.now() + 3600_000,
    })
    claimFirebaseTabSession('uid-tab-1')
    expect(isFirebaseSessionSupersededByOtherTab()).toBe(false)
    const externalCh = new FakeBroadcastChannel('hiep_khach_hanh.firebase.session.channel')
    externalCh.postMessage({ uid: 'uid-tab-1', tabId: 'foreign-tab-2' })
    expect(isFirebaseSessionSupersededByOtherTab()).toBe(true)

    clearFirebaseSession()
    recordPendingUnloadWrite({ uid: 'uid-race', fromRev: 4, toRev: 5, contentHash: 'h5' })
    expect(readPendingUnloadWrite('uid-race')?.toRev).toBe(5)
    clearPendingUnloadWrite()

    writeFirebaseSession({
      uid: 'uid-race',
      loginId: 'race_user',
      idToken: 'tok-race',
      refreshToken: 'ref-race',
      expiresAtMs: Date.now() + 3600_000,
    })
    let releasePatch: (res: Response) => void = () => {}
    const fetchMock = vi.fn<typeof fetch>()
    const saveSvc = new FirebaseCloudSaveService({ config: TEST_CONFIG, fetchFn: fetchMock })
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { releasePatch = resolve }))
    const pendingPatch = saveSvc.checkpointCharacterSaveV3({ envelope: makeEnvelope(1000, 'RaceWrite') })
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 }))

    let loadFinished = false
    const loadPromise = saveSvc.loadCharacterSaveV3().then((res) => {
      loadFinished = true
      return res
    })
    await flushUi()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(loadFinished).toBe(false)
    releasePatch(new Response(JSON.stringify({ fields: { revision: { integerValue: '1' } } }), { status: 200 }))
    const [, loaded] = await Promise.all([pendingPatch, loadPromise])
    expect(loadFinished).toBe(true)
    expect(loaded).toEqual({ ok: true, found: false, revision: 0 })

    // Quarantined coordinator returns null from saveNowIfWritable without crashing fishing/homestead actions.
    const mem = createInMemorySaveStorage()
    const coord = new SessionCoordinator({ storage: new LocalSaveRepository(mem, 'safe.writable.test') })
    coord.bootOrRestore(1000)
    coord.markSaveQuarantined('cloud_cas_conflict')
    expect(coord.getSaveQuarantineReason()).toBe('cloud_cas_conflict')
    expect(() => coord.saveNow()).toThrow('cloud CAS conflict is active')
    expect(coord.saveNowIfWritable()).toBeNull()
  })
})
