// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { FirebaseCloudSaveService } from '@/services/firebase/FirebaseCloudSaveService'
import {
  clearAllFirebaseSessions,
  readFirebaseSession,
  writeFirebaseSession,
} from '@/services/firebase/FirebaseSession'
import { createDefaultM2SaveV1Slices, SaveCoordinator } from '@/services/save/SaveCoordinator'
import { LocalSaveRepository, createInMemorySaveStorage } from '@/services/save/LocalSaveRepository'
const cfg = { apiKey: 'fake-audit-key', projectId: 'fake-audit-project' }
const session = (uid: string) => ({
  uid,
  loginId: uid,
  idToken: `fake-token-${uid}`,
  refreshToken: 'fake-refresh',
  expiresAtMs: Date.now() + 3600000,
})
function envelope(name: string, time: number) {
  const slices = createDefaultM2SaveV1Slices(time)
  slices.player.characterCreated = true
  slices.player.characterName = name
  return new SaveCoordinator(
    new LocalSaveRepository(createInMemorySaveStorage()),
  ).serializeEnvelope(slices, time)
}
const reply = (revision: number) =>
  new Response(JSON.stringify({ fields: { revision: { integerValue: String(revision) } } }), {
    status: 200,
  })

afterEach(() => clearAllFirebaseSessions())
it('never sends a queued checkpoint from A to B after changing login', async () => {
  writeFirebaseSession(session('audit-user-a'))
  let release!: (res: Response) => void
  const fake = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(
      new Promise<Response>((r) => {
        release = r
      }),
    )
    .mockResolvedValueOnce(reply(1))
  const service = new FirebaseCloudSaveService({
    config: cfg,
    fetchFn: fake,
    ensureIdToken: async () => readFirebaseSession()?.idToken ?? null,
  })
  const first = service.checkpointCharacterSaveV3({ envelope: envelope('OldHero', 1000) })
  await vi.waitFor(() => expect(fake).toHaveBeenCalledTimes(1))
  expect(fake).toHaveBeenCalledTimes(1)
  const queued = service.checkpointCharacterSaveV3({ envelope: envelope('QueuedHero', 2000) })
  writeFirebaseSession(session('audit-user-b'))
  release(reply(1))
  await Promise.all([first, queued])

  expect(fake).toHaveBeenCalledTimes(1)
  expect((await queued).ok).toBe(false)
})

it.each([true, false])(
  'serializes ordinary and unload writes, unload first = %s',
  async (firstUnload) => {
    writeFirebaseSession(session('owner'))
    let release!: (res: Response) => void
    const fake = vi
      .fn<typeof fetch>()
      .mockReturnValueOnce(
        new Promise<Response>((r) => {
          release = r
        }),
      )
      .mockResolvedValueOnce(reply(2))
    const service = new FirebaseCloudSaveService({
      config: cfg,
      fetchFn: fake,
      ensureIdToken: async () => readFirebaseSession()?.idToken ?? null,
    })
    const old = service.checkpointCharacterSaveV3({
      envelope: envelope('OldHero', 1000),
      keepalive: firstUnload,
    })
    await vi.waitFor(() => expect(fake).toHaveBeenCalledTimes(1))
    const fresh = service.checkpointCharacterSaveV3({
      envelope: envelope('NewHero', 2000),
      keepalive: !firstUnload,
    })
    await Promise.resolve()
    expect(fake).toHaveBeenCalledTimes(1)
    release(reply(1))
    expect((await old).revision).toBe(1)
    expect((await fresh).revision).toBe(2)
    const body = JSON.parse(String(fake.mock.calls[1]?.[1]?.body))
    expect(body.fields.revision.integerValue).toBe('2')
    expect(body.fields.payloadJson.stringValue).toContain('NewHero')
    expect(service.getCachedRevision('owner')).toBe(2)
  },
)

it('rejects wrong envelope owner and same UID relogin during token refresh', async () => {
  writeFirebaseSession(session('owner'))
  const fake = vi.fn<typeof fetch>()
  const service = new FirebaseCloudSaveService({
    config: cfg,
    fetchFn: fake,
    ensureIdToken: async () => {
      clearAllFirebaseSessions()
      writeFirebaseSession(session('owner'))
      return 'mock'
    },
  })
  for (const keepalive of [true, false]) {
    expect(
      (
        await service.checkpointCharacterSaveV3({
          ownerUid: 'other',
          envelope: envelope('Wrong', 1000),
          keepalive,
        })
      ).ok,
    ).toBe(false)
  }
  expect(
    (
      await service.checkpointCharacterSaveV3({
        ownerUid: 'owner',
        envelope: envelope('Stale', 1000),
      })
    ).ok,
  ).toBe(false)
  expect(fake).not.toHaveBeenCalled()
})

it.each([true, false])(
  'only recovers an ambiguous autosave if the server hash matches = %s',
  async (matches) => {
    writeFirebaseSession(session('owner'))
    let hash = ''
    const fake = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async (_, init) => {
        hash = JSON.parse(String(init?.body)).fields.clientHash.stringValue
        throw new Error('lost response')
      })
      .mockResolvedValueOnce(new Response('', { status: 412 }))
      .mockImplementationOnce(
        async () =>
          new Response(
            JSON.stringify({
              fields: {
                revision: { integerValue: '1' },
                clientHash: { stringValue: matches ? hash : 'foreign' },
              },
            }),
          ),
      )
      .mockResolvedValueOnce(reply(2))
    const service = new FirebaseCloudSaveService({
      config: cfg,
      fetchFn: fake,
      ensureIdToken: async () => readFirebaseSession()?.idToken ?? null,
    })
    const first = service.checkpointCharacterSaveV3({ envelope: envelope('Old', 1000) })
    const last = service.checkpointCharacterSaveV3({
      envelope: envelope('New', 2000),
      keepalive: true,
    })
    expect((await first).ok).toBe(false)
    const result = await last
    expect(fake.mock.calls[2]?.[1]?.method).toBe('GET')
    expect(result.ok).toBe(matches)
    if (matches) {
      expect(fake.mock.calls[3]?.[1]?.keepalive).toBe(true)
      expect(JSON.parse(String(fake.mock.calls[3]?.[1]?.body)).fields.revision.integerValue).toBe(
        '2',
      )
    } else {
      expect(result.reason).toBe('cas_revision_mismatch')
      expect(fake).toHaveBeenCalledTimes(3)
    }
  },
)
