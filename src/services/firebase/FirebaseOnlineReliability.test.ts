// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAuthService } from '@/services/auth/AuthServiceFactory'
import { MockAuthService } from '@/services/auth/MockAuthService'
import { createCloudSaveService } from '@/services/save/CloudSaveServiceFactory'
import { createInMemorySaveStorage, LocalSaveRepository } from '@/services/save/LocalSaveRepository'
import { createDefaultM2SaveV1Slices, SaveCoordinator } from '@/services/save/SaveCoordinator'
import { createWorldCloudLifecycle, installUnloadSaveFlush } from '@/components/world/useWorldViewportMount'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { defaultFirebaseCloudSaveService } from './FirebaseCloudSaveService'
import { FirebaseAuthService, forceRefreshFirebaseIdToken } from './FirebaseAuthService'
import { clearAllFirebaseSessions, readFirebaseSession, writeFirebaseSession } from './FirebaseSession'

const config = { apiKey: 'fixture-key', projectId: 'fixture-project' }
const session = (uid: string) => ({
  uid, loginId: uid, idToken: 'fixture-token', refreshToken: 'fixture-refresh', expiresAtMs: Date.now() + 60_000,
})
function envelope(name = 'FixtureHero') {
  const now = 1_000_000
  const data = createDefaultM2SaveV1Slices(now)
  data.player.characterCreated = true
  data.player.characterName = name
  return new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage())).serializeEnvelope(data, now)
}
const authReply = (uid: string) => new Response(JSON.stringify({
  localId: uid, idToken: 'fixture-token', refreshToken: 'fixture-refresh', expiresIn: '3600',
}), { status: 200 })
function cloudFixture() {
  vi.stubEnv('VITE_BACKEND_MODE', 'firebase')
  vi.stubEnv('VITE_FIREBASE_API_KEY', config.apiKey)
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', config.projectId)
  writeFirebaseSession(session('fixture-owner'))
  const initial = envelope()
  const coord = {
    isSaveQuarantined: () => false, saveNowIfWritable: () => initial,
    timeAuthority: { now: () => 1_000_000 }, resumeFromBackground: () => null,
  } as unknown as SessionCoordinator
  const syncStatus = vi.fn()
  const lifecycle = createWorldCloudLifecycle({
    getCoordinator: () => coord, getUserId: () => 'fixture-owner', getAuthMode: () => 'login',
    flushBeforeSave: vi.fn(), isDisposed: () => false, markSaved: vi.fn(),
    setHudSaveQuarantined: vi.fn(), setCloudSaveFailed: syncStatus, pushToast: vi.fn(),
  })
  return { coord, lifecycle, initial, syncStatus }
}
afterEach(() => {
  clearAllFirebaseSessions(); vi.unstubAllEnvs(); vi.useRealTimers(); vi.restoreAllMocks()
})
describe('online reliability before opening shared economy', () => {
  it.each([
    { VITE_BACKEND_MODE: 'local', VITE_CLOUD_ONLY_SAVE: 'true' },
    { VITE_BACKEND_MODE: 'firebase' },
  ])('rejects an invalid cloud backend rather than authenticating mock or claiming a save %j', async (env) => {
    const auth = createAuthService(env)
    expect(auth).not.toBeInstanceOf(MockAuthService)
    expect(await auth.authenticate('login', { loginId:'fixture', password:'fixture-password' })).toMatchObject({ok:false,code:'server_unavailable'})
    const save = createCloudSaveService(env)
    expect(await save.checkpointCharacterSaveV3({envelope:envelope()})).toMatchObject({ok:false,reason:'cloud_configuration_invalid'})
    expect(await save.loadCharacterSaveV3()).toMatchObject({ok:false,reason:'cloud_configuration_invalid'})
  })
  it('keeps player in game after failed exit checkpoint and permits retry after ACK', async () => {
    const { lifecycle, initial, syncStatus } = cloudFixture()
    const checkpoint = vi.spyOn(defaultFirebaseCloudSaveService, 'checkpointCharacterSaveV3')
      .mockResolvedValueOnce({ok:false,reason:'cloud_network_error'})
      .mockResolvedValueOnce({ok:true,revision:2})
    expect(await lifecycle.flushBeforeReturnToTitle()).toBe(false)
    expect(lifecycle.hasUnconfirmedCloudSave(initial)).toBe(true)
    expect(syncStatus).toHaveBeenLastCalledWith(true)
    expect(await lifecycle.flushBeforeReturnToTitle()).toBe(true)
    expect(lifecycle.hasUnconfirmedCloudSave(initial)).toBe(false)
    expect(syncStatus).toHaveBeenLastCalledWith(false)
    expect(lifecycle.hasUnconfirmedCloudSave(envelope('ChangedHero'))).toBe(true)
    expect(checkpoint).toHaveBeenCalledTimes(2)
  })
  it('does not allow exit on a skipped/noop success or a timed-out request',async()=>{
    const {lifecycle}=cloudFixture()
    const check=vi.spyOn(defaultFirebaseCloudSaveService,'checkpointCharacterSaveV3')
      .mockResolvedValueOnce({ok:true,skipped:true,revision:0})
      .mockImplementationOnce(()=>new Promise(()=>{}))
    expect(await lifecycle.flushBeforeReturnToTitle()).toBe(false)
    vi.useFakeTimers()
    const pending=lifecycle.flushBeforeReturnToTitle()
    await vi.advanceTimersByTimeAsync(12_000)
    expect(await pending).toBe(false)
    expect(check).toHaveBeenCalledTimes(2)
  })
  it('warns native beforeunload while cloud progress is not confirmed', async()=>{
    const {coord,lifecycle}=cloudFixture()
    const cleanup=installUnloadSaveFlush(()=>coord,undefined,undefined,vi.fn(),undefined,lifecycle.hasUnconfirmedCloudSave)
    try {
      const dirty=new Event('beforeunload',{cancelable:true})
      window.dispatchEvent(dirty)
      expect(dirty.defaultPrevented).toBe(true)
      vi.spyOn(defaultFirebaseCloudSaveService,'checkpointCharacterSaveV3').mockResolvedValue({ok:true,revision:2})
      expect(await lifecycle.flushBeforeReturnToTitle()).toBe(true)
      const clean=new Event('beforeunload',{cancelable:true})
      window.dispatchEvent(clean)
      expect(clean.defaultPrevented).toBe(false)
    } finally {cleanup()}
  })
  it('freezes progress and combat actions when another session wins the CAS revision',()=>{
    const coordinator=new SessionCoordinator()
    coordinator.stepFrame(1000)
    const before=coordinator.ticker.getSnapshot().elapsedSimSeconds
    coordinator.markSaveQuarantined('cloud_cas_conflict')
    coordinator.stepFrame(1000)
    expect(coordinator.ticker.getSnapshot().elapsedSimSeconds).toBe(before)
    expect(coordinator.dispatchCommand({kind:'toggle_rest'})).toMatchObject({ok:false,reason:'cloud_cas_conflict'})
    expect(coordinator.saveNowIfWritable()).toBeNull()
  })
  it('late login response cannot change an account after a newer login',async()=>{
    let release!: (reply:Response)=>void
    const fetch=vi.fn<typeof globalThis.fetch>().mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
      .mockResolvedValueOnce(authReply('new-owner'))
    const auth=new FirebaseAuthService(config,fetch)
    const first=auth.authenticate('login',{loginId:'older',password:'fixture-password'})
    expect((await auth.authenticate('login',{loginId:'newer',password:'fixture-password'})).ok).toBe(true)
    release(authReply('old-owner'))
    expect((await first).ok).toBe(false)
    expect(readFirebaseSession()?.uid).toBe('new-owner')
  })
  it('logout invalidates an in-flight login response',async()=>{
    let release!: (reply:Response)=>void
    const fetch=vi.fn<typeof globalThis.fetch>().mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}))
    const auth=new FirebaseAuthService(config,fetch)
    const login=auth.authenticate('login',{loginId:'fixture',password:'fixture-password'})
    await auth.logout()
    release(authReply('old-owner'))
    expect((await login).ok).toBe(false)
    expect(readFirebaseSession()).toBeNull()
  })
  it('refresh returning a different UID fails closed',async()=>{
    writeFirebaseSession(session('fixture-owner'))
    const fetch=vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(JSON.stringify({
      id_token:'fixture-token',refresh_token:'fixture-refresh',user_id:'wrong-owner',expires_in:'3600',
    }),{status:200}))
    expect(await forceRefreshFirebaseIdToken(config,fetch)).toBeNull()
    expect(readFirebaseSession()).toBeNull()
  })
})
