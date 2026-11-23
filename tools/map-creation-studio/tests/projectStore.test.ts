import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { appendFileSync, mkdtempSync, rmSync, utimesSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  freezeNavigation,
  listProjects,
  loadProject,
  ProjectStoreError,
  requestNavigationChange,
  saveProjectDraft,
} from '../server/projectStore'
import { mcsProjectStorePlugin } from '../server/projectStorePlugin'
import { computeDomainHashes, freezeEditableSceneDocument, toEditableSceneDocument } from '../src/domain/sceneDocument'
import { createSyntheticAnnexDocument, createSyntheticSpikeDocument } from '../fixtures/syntheticSpike'

describe('server projectStore: split persistence, .lock & JSONL CAS approvals', () => {
  let rootDir = ''

  beforeEach(() => {
    rootDir = mkdtempSync(join(tmpdir(), 'mcs-store-test-'))
  })

  afterEach(() => {
    if (rootDir) rmSync(rootDir, { recursive: true, force: true })
  })

  it('saves split source/scene.json & source/navigation.json and round-trips through list/load', () => {
    const doc = createSyntheticSpikeDocument()
    const saved = saveProjectDraft(rootDir, doc)
    expect(saved.hashes.walk).toMatch(/^[0-9a-f]{64}$/)

    const summaries = listProjects(rootDir)
    expect(summaries).toHaveLength(1)
    expect(summaries[0]?.sceneId).toBe(doc.sceneId)

    const loaded = loadProject(rootDir, doc.sceneId)
    expect(loaded.doc).toEqual(doc)
    expect(loaded.ledger).toEqual([])
  })

  it('freezes valid navigation via CAS, writes compiled bundle & ledger, and supports idempotent retry', () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes } = saveProjectDraft(rootDir, doc)

    const first = freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-key-1',
    })
    expect(first.idempotentReplay).toBe(false)
    expect(first.doc.navigationStatus).toBe('locked')
    expect(first.entry.action).toBe('FREEZE_NAVIGATION')

    // Exact same idempotencyKey + CAS params replays cleanly without duplicating ledger rows.
    const replay = freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-key-1',
    })
    expect(replay.idempotentReplay).toBe(true)
    expect(loadProject(rootDir, doc.sceneId).ledger).toHaveLength(1)

    // Reusing same key with different params rejects 409 IDEMPOTENCY_CONFLICT.
    expect(() =>
      freezeNavigation(rootDir, {
        sceneId: doc.sceneId,
        expectedRevision: doc.revision + 99,
        expectedWalkHash: hashes.walk,
        idempotencyKey: 'freeze-key-1',
      }),
    ).toThrow(ProjectStoreError)
  })

  it('refuses direct draft overwrite of a locked project until unlocked via requestNavigationChange', () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes } = saveProjectDraft(rootDir, doc)
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-lock-1',
    })

    // Attempt to save unlocked draft directly while locked on disk -> 409 NAVIGATION_LOCKED.
    expect(() => saveProjectDraft(rootDir, doc)).toThrow(/locked/i)

    // Attempt to bypass freeze by saving navigationStatus='locked' directly -> 400 USE_FREEZE_ENDPOINT.
    const spoofed = { ...doc, sceneId: 'new_spoofed', navigationStatus: 'locked' as const }
    expect(() => saveProjectDraft(rootDir, spoofed)).toThrow(/freeze/i)

    const unlocked = requestNavigationChange(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      reason: 'Need extra courtyard exit',
      idempotencyKey: 'chg-1',
    })
    expect(unlocked.doc.navigationStatus).toBe('draft')
    expect(unlocked.doc.revision).toBe(doc.revision + 1)
    expect(loadProject(rootDir, doc.sceneId).ledger).toHaveLength(2)

    // Draft edits at new revision save cleanly.
    const savedAfter = saveProjectDraft(rootDir, unlocked.doc)
    expect(savedAfter.doc.revision).toBe(doc.revision + 1)
  })

  it('rejects freeze on stale revision/walkHash or non-compiling documents', () => {
    const doc = toEditableSceneDocument(createSyntheticSpikeDocument())
    saveProjectDraft(rootDir, freezeEditableSceneDocument(doc))

    expect(() =>
      freezeNavigation(rootDir, {
        sceneId: doc.sceneId,
        expectedRevision: doc.revision,
        expectedWalkHash: '0'.repeat(64),
        idempotencyKey: 'stale-hash-freeze',
      }),
    ).toThrow(/CAS_MISMATCH|Expected rev/)

    // Broken geometry cannot freeze even with matching CAS.
    doc.connectors = []
    const broken = freezeEditableSceneDocument(doc)
    saveProjectDraft(rootDir, broken)
    const brokenHash = computeDomainHashes(broken).walk
    expect(() =>
      freezeNavigation(rootDir, {
        sceneId: broken.sceneId,
        expectedRevision: broken.revision,
        expectedWalkHash: brokenHash,
        idempotencyKey: 'broken-freeze',
      }),
    ).toThrow(/has no kernel path/i)
  })

  it('rejects path-traversal sceneIds and recovers stale .lock files older than 5 minutes', () => {
    expect(() => loadProject(rootDir, '../evil')).toThrow(/Invalid sceneId/i)

    const doc = createSyntheticSpikeDocument()
    saveProjectDraft(rootDir, doc)
    const lockPath = join(rootDir, doc.sceneId, 'approvals', '.lock')
    mkdirSync(join(rootDir, doc.sceneId, 'approvals'), { recursive: true })
    writeFileSync(lockPath, 'active', 'utf8')

    // Fresh lock blocks concurrent draft save (409 LOCKED_BUSY).
    expect(() => saveProjectDraft(rootDir, doc)).toThrow(/Approval lock held/i)

    // Stale lock (>5 min) recovers cleanly.
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000)
    utimesSync(lockPath, tenMinutesAgo, tenMinutesAgo)
    expect(() => saveProjectDraft(rootDir, doc)).not.toThrow()
  })

  it('rejects stale revision downgrades, surfaces typed 422 on corrupt JSON, and heals WAL replay', () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes } = saveProjectDraft(rootDir, doc)
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-wal-1',
    })
    requestNavigationChange(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: doc.revision,
      reason: 'Need rev 2',
      idempotencyKey: 'chg-wal-1',
    })

    // Client still on rev 1 cannot overwrite rev 2 draft.
    expect(() => saveProjectDraft(rootDir, doc)).toThrow(/STALE_REVISION|behind stored revision/i)

    // Corrupt navigation.json raises typed ProjectStoreError 422 rather than SyntaxError 500.
    const navPath = join(rootDir, doc.sceneId, 'source', 'navigation.json')
    const savedNav = readFileSync(navPath, 'utf8')
    writeFileSync(navPath, '{corrupt', 'utf8')
    try {
      loadProject(rootDir, doc.sceneId)
      expect.unreachable('should have thrown ProjectStoreError')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(422)
    }
    writeFileSync(navPath, savedNav, 'utf8')

    // Simulate WAL crash after ledger append for rev 2 freeze before scene.json flipped to locked.
    const metaPath = join(rootDir, doc.sceneId, 'source', 'scene.json')
    const rev2Doc = loadProject(rootDir, doc.sceneId).doc
    const frozenRev2 = freezeNavigation(rootDir, {
      sceneId: rev2Doc.sceneId,
      expectedRevision: rev2Doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-wal-2',
    })
    const revertedMeta = JSON.parse(readFileSync(metaPath, 'utf8')) as { navigationStatus: string }
    revertedMeta.navigationStatus = 'draft'
    writeFileSync(metaPath, `${JSON.stringify(revertedMeta, null, 2)}\n`, 'utf8')

    // During freeze crash window, loadProject reconciles ledger tail -> locked AND saveProjectDraft refuses 409!
    expect(loadProject(rootDir, doc.sceneId).doc.navigationStatus).toBe('locked')
    expect(() => saveProjectDraft(rootDir, rev2Doc)).toThrow(/NAVIGATION_LOCKED|locked/i)

    const healed = freezeNavigation(rootDir, {
      sceneId: rev2Doc.sceneId,
      expectedRevision: rev2Doc.revision,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'freeze-wal-2',
    })
    expect(healed.idempotentReplay).toBe(true)
    expect(healed.doc.navigationStatus).toBe('locked')
    expect(frozenRev2.doc.revision).toBe(2)
    expect(JSON.parse(readFileSync(metaPath, 'utf8')).navigationStatus).toBe('locked')

    // Simulate WAL crash during CHANGE_REQUEST (ledger recorded unlock rev 3, scene.json still locked rev 2).
    const unlockedRev3 = requestNavigationChange(rootDir, {
      sceneId: rev2Doc.sceneId,
      expectedRevision: 2,
      reason: 'WAL unlock recovery',
      idempotencyKey: 'chg-wal-2',
    })
    const staleLockedMeta = JSON.parse(readFileSync(metaPath, 'utf8')) as {
      navigationStatus: string
      revision: number
    }
    staleLockedMeta.navigationStatus = 'locked'
    staleLockedMeta.revision = 2
    writeFileSync(metaPath, `${JSON.stringify(staleLockedMeta, null, 2)}\n`, 'utf8')

    const reconciledLoad = loadProject(rootDir, doc.sceneId).doc
    expect(reconciledLoad.navigationStatus).toBe('draft')
    expect(reconciledLoad.revision).toBe(unlockedRev3.doc.revision)

    const chgHealed = requestNavigationChange(rootDir, {
      sceneId: rev2Doc.sceneId,
      expectedRevision: 2,
      reason: 'WAL unlock recovery',
      idempotencyKey: 'chg-wal-2',
    })
    expect(chgHealed.idempotentReplay).toBe(true)
    expect(chgHealed.doc.revision).toBe(3)
    expect(JSON.parse(readFileSync(metaPath, 'utf8')).navigationStatus).toBe('draft')
    expect(JSON.parse(readFileSync(metaPath, 'utf8')).revision).toBe(3)
  })

  it('HTTP middleware rejects malformed percent encoding, non-object JSON, and invalid freeze types with 400', async () => {
    const handlers: ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[] = []
    const plugin = mcsProjectStorePlugin(rootDir)
    const configure = plugin.configureServer as (srv: {
      middlewares: { use: (prefix: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void }
    }) => void
    configure({
      middlewares: {
        use: (_prefix, fn) => handlers.push(fn),
      },
    })
    const server = createServer((req, res) => {
      const strippedUrl = (req.url ?? '/').replace(/^\/api\/mcs/, '') || '/'
      req.url = strippedUrl
      handlers[0]!(req, res, () => {
        res.statusCode = 404
        res.end()
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address() as { port: number }
    const baseUrl = `http://127.0.0.1:${address.port}/api/mcs`

    try {
      const badUri = await fetch(`${baseUrl}/projects/%E0%A4%A`)
      expect(badUri.status).toBe(400)

      const doc = createSyntheticSpikeDocument()
      await fetch(`${baseUrl}/projects/${doc.sceneId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(doc),
      })

      const nullBody = await fetch(`${baseUrl}/projects/${doc.sceneId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: 'null',
      })
      expect(nullBody.status).toBe(400)

      const badFreeze = await fetch(`${baseUrl}/projects/${doc.sceneId}/freeze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedRevision: 'one', expectedWalkHash: 123, idempotencyKey: 'k' }),
      })
      expect(badFreeze.status).toBe(400)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('rejects superseded idempotency keys after newer edits/freezes and isolates corrupt folders in listProjects', () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes: h1 } = saveProjectDraft(rootDir, doc)
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 1,
      expectedWalkHash: h1.walk,
      idempotencyKey: 'freeze-rev1',
    })
    const chg = requestNavigationChange(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 1,
      reason: 'Reopen for edit',
      idempotencyKey: 'chg-rev1',
    })

    // Edit rev 2 geometry and save draft.
    const edited = toEditableSceneDocument(chg.doc)
    edited.spawns[0]!.point = { x: 215, y: 405 }
    const rev2Saved = saveProjectDraft(rootDir, freezeEditableSceneDocument(edited))

    // Replaying freeze-rev1 MUST fail closed rather than locking unapproved rev 2.
    expect(() =>
      freezeNavigation(rootDir, {
        sceneId: doc.sceneId,
        expectedRevision: 1,
        expectedWalkHash: h1.walk,
        idempotencyKey: 'freeze-rev1',
      }),
    ).toThrow(/IDEMPOTENCY_STATE_DRIFT|superseded/i)
    expect(loadProject(rootDir, doc.sceneId).doc.navigationStatus).toBe('draft')

    // Freeze rev 2 properly; replaying chg-rev1 MUST NOT unlock or rewind rev 2.
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 2,
      expectedWalkHash: rev2Saved.hashes.walk,
      idempotencyKey: 'freeze-rev2',
    })
    expect(() =>
      requestNavigationChange(rootDir, {
        sceneId: doc.sceneId,
        expectedRevision: 1,
        reason: 'Reopen for edit',
        idempotencyKey: 'chg-rev1',
      }),
    ).toThrow(/IDEMPOTENCY_STATE_DRIFT|superseded/i)
    const afterCheck = loadProject(rootDir, doc.sceneId).doc
    expect(afterCheck.navigationStatus).toBe('locked')
    expect(afterCheck.revision).toBe(2)

    // Corrupt sibling folder does not break listProjects for valid projects.
    mkdirSync(join(rootDir, 'broken_scene', 'source'), { recursive: true })
    writeFileSync(join(rootDir, 'broken_scene', 'source', 'scene.json'), '{bad', 'utf8')
    writeFileSync(join(rootDir, 'broken_scene', 'source', 'navigation.json'), '{}', 'utf8')
    const listed = listProjects(rootDir)
    expect(listed.map((p) => p.sceneId)).toEqual([doc.sceneId])
  })

  it('recovers double-crash WAL (FREEZE_NAVIGATION followed by CHANGE_REQUEST before scene.json flush)', () => {
    const editable = toEditableSceneDocument(createSyntheticSpikeDocument())
    editable.navigationStatus = 'reviewed'
    const baseDoc = freezeEditableSceneDocument(editable)
    const saved = saveProjectDraft(rootDir, baseDoc)
    const ledgerPath = join(rootDir, baseDoc.sceneId, 'approvals', 'ledger.jsonl')
    mkdirSync(join(rootDir, baseDoc.sceneId, 'approvals'), { recursive: true })

    // Simulate Crash 1 after FREEZE_NAVIGATION ledger append and Crash 2 after CHANGE_REQUEST append.
    appendFileSync(
      ledgerPath,
      `${JSON.stringify({
        id: 'apr_crash_freeze_1',
        sceneId: baseDoc.sceneId,
        stage: 'G2_NAVIGATION',
        action: 'FREEZE_NAVIGATION',
        artifactSha256: saved.hashes.walk,
        walkHash: saved.hashes.walk,
        projectionHash: saved.hashes.projection,
        revision: 1,
        expectedRevision: 1,
        expectedWalkHash: saved.hashes.walk,
        idempotencyKey: 'crash-freeze-1',
        reviewer: 'user',
        reason: 'crash test freeze',
        recordedAt: '2026-11-21T00:00:00.000Z',
      })}\n${JSON.stringify({
        id: 'chg_crash_unlock_2',
        sceneId: baseDoc.sceneId,
        stage: 'G2_NAVIGATION',
        action: 'CHANGE_REQUEST',
        artifactSha256: saved.hashes.walk,
        walkHash: saved.hashes.walk,
        projectionHash: saved.hashes.projection,
        revision: 2,
        expectedRevision: 1,
        expectedWalkHash: saved.hashes.walk,
        idempotencyKey: 'crash-chg-2',
        reviewer: 'user',
        reason: 'crash test change',
        recordedAt: '2026-11-21T00:00:01.000Z',
      })}\n`,
      'utf8',
    )

    const loaded = loadProject(rootDir, baseDoc.sceneId)
    expect(loaded.doc.navigationStatus).toBe('draft')
    expect(loaded.doc.revision).toBe(2)

    const replay = requestNavigationChange(rootDir, {
      sceneId: baseDoc.sceneId,
      expectedRevision: 1,
      reason: 'crash test change',
      idempotencyKey: 'crash-chg-2',
    })
    expect(replay.idempotentReplay).toBe(true)
    expect(replay.doc.revision).toBe(2)
    expect(replay.doc.navigationStatus).toBe('draft')
    const diskMeta = JSON.parse(readFileSync(join(rootDir, baseDoc.sceneId, 'source', 'scene.json'), 'utf8')) as {
      revision: number
      navigationStatus: string
    }
    expect(diskMeta.revision).toBe(2)
    expect(diskMeta.navigationStatus).toBe('draft')
  })

  it('rejects draft save CAS mismatch with 409 DRAFT_CONFLICT and returns JSON 404 on unknown API routes', async () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes } = saveProjectDraft(rootDir, doc)
    const edited = toEditableSceneDocument(doc)
    edited.spawns[0]!.point = { x: 220, y: 400 }
    expect(() =>
      saveProjectDraft(rootDir, freezeEditableSceneDocument(edited), { expectedWalkHash: '0'.repeat(64) }),
    ).toThrow(/Draft CAS walkHash mismatch/)
    const ok = saveProjectDraft(rootDir, freezeEditableSceneDocument(edited), { expectedWalkHash: hashes.walk })
    expect(ok.hashes.walk).not.toBe(hashes.walk)

    const handlers: ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[] = []
    const plugin = mcsProjectStorePlugin(rootDir)
    const configure = plugin.configureServer as (srv: {
      middlewares: { use: (prefix: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void }
    }) => void
    configure({ middlewares: { use: (_prefix, fn) => handlers.push(fn) } })
    const server = createServer((req, res) => {
      req.url = (req.url ?? '/').replace(/^\/api\/mcs/, '') || '/'
      handlers[0]!(req, res, () => {
        res.statusCode = 200
        res.end('should-not-fallthrough')
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const port = (server.address() as { port: number }).port
    try {
      const notFoundRes = await fetch(`http://127.0.0.1:${port}/api/mcs/does-not-exist`)
      expect(notFoundRes.status).toBe(404)
      const json = (await notFoundRes.json()) as { error?: string }
      expect(json.error).toBe('NOT_FOUND')
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('replays 2-step CHANGE_REQUEST -> FREEZE_NAVIGATION WAL crash forward and flushes stale disk revision', () => {
    const doc = createSyntheticSpikeDocument()
    const { hashes } = saveProjectDraft(rootDir, doc)
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 1,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'k1-freeze-1',
    })
    requestNavigationChange(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 1,
      reason: 'K-1 two-step WAL replay test',
      idempotencyKey: 'k1-chg-1',
    })
    freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 2,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'k1-freeze-2',
    })

    // Simulate crash leaving source/scene.json stuck at rev 1 locked while ledger holds CHG(2)+FREEZE(2).
    const metaPath = join(rootDir, doc.sceneId, 'source', 'scene.json')
    const staleMeta = JSON.parse(readFileSync(metaPath, 'utf8')) as {
      navigationStatus: string
      revision: number
    }
    staleMeta.revision = 1
    staleMeta.navigationStatus = 'locked'
    writeFileSync(metaPath, `${JSON.stringify(staleMeta, null, 2)}\n`, 'utf8')

    const loaded = loadProject(rootDir, doc.sceneId)
    expect(loaded.doc.revision).toBe(2)
    expect(loaded.doc.navigationStatus).toBe('locked')

    const healed = freezeNavigation(rootDir, {
      sceneId: doc.sceneId,
      expectedRevision: 2,
      expectedWalkHash: hashes.walk,
      idempotencyKey: 'k1-freeze-2',
    })
    expect(healed.idempotentReplay).toBe(true)
    expect(healed.doc.revision).toBe(2)
    expect(JSON.parse(readFileSync(metaPath, 'utf8')).revision).toBe(2)
  })

  it('validates cross-scene portal peers on freeze (disk priority over synthetic fallback) & checks projection CAS', () => {
    // 1. Orphan portal target fails freeze with 422 PORTAL_CONTRACT_FAILED.
    const orphanDoc = toEditableSceneDocument(createSyntheticSpikeDocument())
    orphanDoc.sceneId = 'custom_portal_orphan'
    orphanDoc.portals[0]!.targetSceneId = 'missing_peer_scene'
    const orphanFrozen = freezeEditableSceneDocument(orphanDoc)
    const { hashes: orphanHashes } = saveProjectDraft(rootDir, orphanFrozen)
    try {
      freezeNavigation(rootDir, {
        sceneId: orphanFrozen.sceneId,
        expectedRevision: 1,
        expectedWalkHash: orphanHashes.walk,
        idempotencyKey: 'orphan-freeze',
      })
      expect.unreachable('should fail cross-scene portal contract')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(422)
      expect((err as ProjectStoreError).code).toBe('PORTAL_CONTRACT_FAILED')
    }

    // 2. Saved broken annex on disk takes precedence over synthetic annex fallback and blocks freeze.
    const brokenAnnex = toEditableSceneDocument(createSyntheticAnnexDocument())
    brokenAnnex.portals = []
    saveProjectDraft(rootDir, freezeEditableSceneDocument(brokenAnnex))

    const spikeDoc = createSyntheticSpikeDocument()
    const { hashes: spikeHashes } = saveProjectDraft(rootDir, spikeDoc)
    try {
      freezeNavigation(rootDir, {
        sceneId: spikeDoc.sceneId,
        expectedRevision: 1,
        expectedWalkHash: spikeHashes.walk,
        idempotencyKey: 'spike-broken-peer',
      })
      expect.unreachable('should use saved disk annex and reject missing reciprocal portal')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(422)
      expect((err as ProjectStoreError).code).toBe('PORTAL_CONTRACT_FAILED')
    }

    // Restoring valid annex on disk lets freeze succeed.
    saveProjectDraft(rootDir, createSyntheticAnnexDocument())
    const frozenOk = freezeNavigation(rootDir, {
      sceneId: spikeDoc.sceneId,
      expectedRevision: 1,
      expectedWalkHash: spikeHashes.walk,
      idempotencyKey: 'spike-valid-peer',
    })
    expect(frozenOk.doc.navigationStatus).toBe('locked')

    // Idempotent retry with mismatched expectedProjectionHash fails with 409 IDEMPOTENCY_CONFLICT.
    try {
      freezeNavigation(rootDir, {
        sceneId: spikeDoc.sceneId,
        expectedRevision: 1,
        expectedWalkHash: spikeHashes.walk,
        expectedProjectionHash: '0'.repeat(64),
        idempotencyKey: 'spike-valid-peer',
      })
      expect.unreachable('should reject idempotency retry with mismatched expectedProjectionHash')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(409)
      expect((err as ProjectStoreError).code).toBe('IDEMPOTENCY_CONFLICT')
    }

    // 2b. Saved disk peer that fails compileScene (bundle=null) must NOT fall back to synthetic annex.
    const uncompilableAnnex = toEditableSceneDocument(createSyntheticAnnexDocument())
    uncompilableAnnex.walkRegions = []
    saveProjectDraft(rootDir, freezeEditableSceneDocument(uncompilableAnnex))
    const unlockedForPeerTest = requestNavigationChange(rootDir, {
      sceneId: spikeDoc.sceneId,
      expectedRevision: 1,
      reason: 'Test uncompilable disk peer rejection',
      idempotencyKey: 'unlock-uncompilable-peer',
    })
    try {
      freezeNavigation(rootDir, {
        sceneId: spikeDoc.sceneId,
        expectedRevision: unlockedForPeerTest.doc.revision,
        expectedWalkHash: spikeHashes.walk,
        idempotencyKey: 'spike-uncompilable-peer',
      })
      expect.unreachable('should fail closed when disk peer fails compilation')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(422)
      expect((err as ProjectStoreError).code).toBe('PORTAL_CONTRACT_FAILED')
    }
    saveProjectDraft(rootDir, createSyntheticAnnexDocument())

    // 3. expectedProjectionHash CAS enforcement on draft save and freeze.
    const unlocked = unlockedForPeerTest
    const projEdited = toEditableSceneDocument(unlocked.doc)
    projEdited.projection.scale = 1.05
    try {
      saveProjectDraft(rootDir, freezeEditableSceneDocument(projEdited), {
        expectedWalkHash: spikeHashes.walk,
        expectedProjectionHash: '0'.repeat(64),
      })
      expect.unreachable('should reject stale expectedProjectionHash on draft save')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(409)
      expect((err as ProjectStoreError).code).toBe('DRAFT_CONFLICT')
    }
    try {
      freezeNavigation(rootDir, {
        sceneId: spikeDoc.sceneId,
        expectedRevision: unlocked.doc.revision,
        expectedWalkHash: spikeHashes.walk,
        expectedProjectionHash: '0'.repeat(64),
        idempotencyKey: 'proj-cas-freeze',
      })
      expect.unreachable('should reject stale expectedProjectionHash on freeze')
    } catch (err) {
      expect(err).toBeInstanceOf(ProjectStoreError)
      expect((err as ProjectStoreError).statusCode).toBe(409)
      expect((err as ProjectStoreError).code).toBe('CAS_MISMATCH')
    }
  })
})
