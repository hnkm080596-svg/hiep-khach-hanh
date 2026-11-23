import { computed } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useEditorDoc } from '../src/authoring/useEditorDoc'

describe('authoring store: lock guards, stale tracking, connector UX, & JSON roundtrip', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('marks compileState.stale on undo and redo', () => {
    const store = useEditorDoc()
    expect(store.compileState?.stale).toBe(false)

    store.placeSpawn({ x: 210, y: 405 })
    expect(store.compileState?.stale).toBe(true)

    store.compile()
    expect(store.compileState?.stale).toBe(false)

    expect(store.undo()).toBe(true)
    expect(store.compileState?.stale).toBe(true)

    store.compile()
    expect(store.compileState?.stale).toBe(false)

    expect(store.redo()).toBe(true)
    expect(store.compileState?.stale).toBe(true)
  })

  it('enforces fail-closed freezeNavigation and blocks mutations until Change Request', async () => {
    const store = useEditorDoc()

    // Deleting courtyard_to_garden prerequisite connector breaks compile -> freeze MUST fail.
    store.deleteEntity('connector', 'garden_ramp')
    expect(await store.freezeNavigation()).toBe(false)
    expect(store.isLocked).toBe(false)

    // Undo restores clean geometry; now freeze succeeds and locks mutations.
    expect(store.undo()).toBe(true)
    expect(await store.freezeNavigation()).toBe(true)
    expect(store.isLocked).toBe(true)

    expect(store.addDraftVertex({ x: 100, y: 100 })).toBe(false)
    expect(store.deleteEntity('blocker', 'courtyard_statue')).toBe(false)
    expect(store.undo()).toBe(false)
    expect(store.setVisualBackdrop('fakeRoadOverlay')).toBe(false)

    // Empty reason refuses unlock; valid reason increments revision & unlocks.
    expect(await store.unlockWithChangeRequest('   ')).toBe(false)
    const lockedRev = store.doc.revision
    expect(await store.unlockWithChangeRequest('Need wider plaza')).toBe(true)
    expect(store.isLocked).toBe(false)
    expect(store.doc.revision).toBe(lockedRev + 1)
    expect(store.localLedger.some((e) => e.action === 'CHANGE_REQUEST')).toBe(true)
  })

  it('handles drawConnector safely on blank scene and swaps visualBackdrop without changing walkHash', () => {
    const store = useEditorDoc()
    store.createBlankDocument('blank_conn_test')
    store.tool = 'drawConnector'
    store.addDraftVertex({ x: 100, y: 100 })
    store.addDraftVertex({ x: 140, y: 100 })
    store.addDraftVertex({ x: 140, y: 140 })
    // No walk regions yet -> graceful fail instead of throwing.
    expect(store.closeDraftPolygon()).toBe(false)

    store.loadSyntheticFixture()
    const reactiveHashes = computed(() => store.domainHashes())
    const walkBefore = reactiveHashes.value.walk
    const artBefore = reactiveHashes.value.art
    expect(store.setVisualBackdrop('fakeRoadOverlay')).toBe(true)
    expect(reactiveHashes.value.walk).toBe(walkBefore)
    expect(reactiveHashes.value.art).not.toBe(artBefore)
  })

  it('exportProjectJson <-> importProjectJson validates with Ajv and rejects malformed payloads', () => {
    const store = useEditorDoc()
    const exported = store.exportProjectJson()
    store.createBlankDocument('temp_overwrite')
    const imported = store.importProjectJson(exported)
    expect(imported.ok).toBe(true)
    expect(store.doc.sceneId).toBe('mcs_synthetic_zone')

    expect(store.importProjectJson('not json').ok).toBe(false)
    expect(store.importProjectJson('{"sceneId":"incomplete"}').ok).toBe(false)
  })

  it('updatePortal guards empty targetSceneId without bumping revision and ignores NaN coords', () => {
    const store = useEditorDoc()
    const revBefore = store.doc.revision
    expect(store.updatePortal('exit_stub', { targetSceneId: '   ' })).toBe(false)
    expect(store.doc.revision).toBe(revBefore)
    expect(store.canUndo).toBe(false)

    const prevX = store.doc.portals[0]!.targetSpawn.x
    expect(store.updatePortal('exit_stub', { targetSpawnX: Number.NaN, targetSpawnY: 270 })).toBe(true)
    expect(store.doc.portals[0]!.targetSpawn).toEqual({ x: prevX, y: 270 })
  })

  it('keeps doc.revision strictly monotonic across undo/redo, clears history on freeze, and deduplicates draft vertices', async () => {
    const store = useEditorDoc()
    const r0 = store.doc.revision
    store.placeSpawn({ x: 215, y: 405 })
    const r1 = store.doc.revision
    expect(r1).toBeGreaterThan(r0)

    expect(store.undo()).toBe(true)
    const r2 = store.doc.revision
    expect(r2).toBeGreaterThan(r1)

    expect(store.redo()).toBe(true)
    const r3 = store.doc.revision
    expect(r3).toBeGreaterThan(r2)

    expect(await store.freezeNavigation()).toBe(true)
    expect(store.canUndo).toBe(false)
    expect(store.canRedo).toBe(false)
    expect(await store.unlockWithChangeRequest('Unlock post-freeze check')).toBe(true)
    expect(store.canUndo).toBe(false)

    // Consecutive identical vertex clicks (e.g. double-click) are deduplicated.
    store.tool = 'drawBlocker'
    store.addDraftVertex({ x: 400, y: 360 })
    store.addDraftVertex({ x: 450, y: 360 })
    store.addDraftVertex({ x: 450, y: 360 })
    store.addDraftVertex({ x: 450, y: 410 })
    expect(store.draftPolygon).toHaveLength(3)
  })

  it('tracks backdrop swap in undo/redo & stale state, resets reviewed on edit, clears dangling selection on undo, and reprojects connector tierFrom', () => {
    const store = useEditorDoc()
    expect(store.markReviewed()).toBe(true)
    expect(store.doc.navigationStatus).toBe('reviewed')
    expect(store.compileState?.stale).toBe(true)
    store.compile()
    expect(store.compileState?.stale).toBe(false)

    // Backdrop swap creates undoable snapshot, marks compile stale, preserves walkHash, and drops reviewed status.
    const walkBefore = store.domainHashes().walk
    expect(store.setVisualBackdrop('fakeRoadOverlay')).toBe(true)
    expect(store.doc.navigationStatus).toBe('draft')
    expect(store.compileState?.stale).toBe(true)
    expect(store.domainHashes().walk).toBe(walkBefore)
    expect(store.undo()).toBe(true)
    expect(store.doc.visualBackdrop?.kind).toBe('checker')

    // Drawing a new walk region sets selectedRegionId; undo clears dangling ID so drawHole falls back to host region.
    store.tool = 'drawWalk'
    store.addDraftVertex({ x: 600, y: 560 })
    store.addDraftVertex({ x: 760, y: 560 })
    store.addDraftVertex({ x: 760, y: 660 })
    store.addDraftVertex({ x: 600, y: 660 })
    expect(store.closeDraftPolygon()).toBe(true)
    const createdRegionId = store.selectedRegionId
    expect(createdRegionId).toBeTruthy()
    expect(store.undo()).toBe(true)
    expect(store.selectedRegionId).toBeNull()

    store.tool = 'drawHole'
    store.addDraftVertex({ x: 140, y: 340 })
    store.addDraftVertex({ x: 180, y: 340 })
    store.addDraftVertex({ x: 180, y: 380 })
    store.addDraftVertex({ x: 140, y: 380 })
    expect(store.closeDraftPolygon()).toBe(true)

    // Empty targetConnectorId refuses edit cleanly.
    const revBeforePortal = store.doc.revision
    expect(store.updatePortal('exit_stub', { targetConnectorId: '   ' })).toBe(false)
    expect(store.doc.revision).toBe(revBeforePortal)

    // Reprojecting connector corridor when tierFrom changes preserves projected position.
    const origY = store.doc.connectors[0]!.corridorPoly[0]!.y
    expect(store.updateConnector('garden_ramp', { tierFrom: 't1' })).toBe(true)
    // t0 offset y=0, t1 offset y=-96 -> projected y=origY corresponds to t1 world y = origY - (-96) = origY + 96.
    expect(store.doc.connectors[0]!.corridorPoly[0]!.y).toBe(origY + 96)
  })

  it('guards concurrent persisted freezeNavigation calls against duplicate localLedger appends', async () => {
    const store = useEditorDoc()
    let resolveFreeze!: (res: Response) => void
    const freezePending = new Promise<Response>((resolve) => {
      resolveFreeze = resolve
    })
    const origFetch = globalThis.fetch
    let freezePosts = 0
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/draft') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ doc: store.doc }), { status: 200 })
      }
      if (url.endsWith('/freeze')) {
        freezePosts += 1
        return await freezePending
      }
      if (url.endsWith('/projects')) {
        return new Response(JSON.stringify({ projects: [] }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    try {
      expect(await store.saveProjectToDisk()).toBe(true)
      const p1 = store.freezeNavigation()
      const p2 = store.freezeNavigation()
      expect(await p2).toBe(false)
      const lockedDoc = { ...store.doc, navigationStatus: 'locked' }
      resolveFreeze(
        new Response(
          JSON.stringify({
            doc: lockedDoc,
            entry: {
              id: 'apr_concurrent_1',
              action: 'FREEZE_NAVIGATION',
              revision: 1,
              walkHash: store.domainHashes().walk,
              reason: 'User locked G2 navigation topology',
              recordedAt: new Date().toISOString(),
            },
          }),
          { status: 200 },
        ),
      )
      expect(await p1).toBe(true)
      expect(freezePosts).toBe(1)
      expect(store.localLedger.filter((e) => e.id === 'apr_concurrent_1')).toHaveLength(1)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('blocks document edits during in-flight freeze draft-save and refreshes savedProjects on freeze/unlock', async () => {
    const store = useEditorDoc()
    let resolveDraftPut!: (res: Response) => void
    const draftPutPending = new Promise<Response>((resolve) => {
      resolveDraftPut = resolve
    })
    let delayDraft = false
    let freezeExpectedRevision = -1
    let projectListCalls = 0
    const origFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/draft') && init?.method === 'PUT') {
        if (delayDraft) return await draftPutPending
        return new Response(JSON.stringify({ doc: store.doc }), { status: 200 })
      }
      if (url.endsWith('/freeze')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { expectedRevision?: number }
        freezeExpectedRevision = body.expectedRevision ?? -1
        return new Response(
          JSON.stringify({
            doc: { ...store.doc, navigationStatus: 'locked', revision: freezeExpectedRevision },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/change-request')) {
        return new Response(
          JSON.stringify({
            doc: { ...store.doc, navigationStatus: 'draft', revision: store.doc.revision + 1 },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/projects')) {
        projectListCalls += 1
        return new Response(
          JSON.stringify({
            projects: [
              {
                sceneId: store.doc.sceneId,
                revision: store.doc.revision,
                navigationStatus: store.doc.navigationStatus,
                walkHash: store.domainHashes().walk,
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    try {
      expect(await store.saveProjectToDisk()).toBe(true)
      const listCallsBefore = projectListCalls
      const initialRev = store.doc.revision
      delayDraft = true
      const freezePromise = store.freezeNavigation()

      expect(store.isGateBusy).toBe(true)
      expect(store.placeSpawn({ x: 250, y: 400 })).toBe(false)
      expect(store.moveVertex({ kind: 'region', id: 'courtyard_floor', index: 0 }, { x: 90, y: 320 })).toBe(false)
      store.loadSyntheticAnnex()
      expect(store.doc.sceneId).not.toBe('mcs_synthetic_annex')
      expect(store.doc.revision).toBe(initialRev)

      resolveDraftPut(new Response(JSON.stringify({ doc: store.doc }), { status: 200 }))
      expect(await freezePromise).toBe(true)
      expect(store.isGateBusy).toBe(false)
      expect(freezeExpectedRevision).toBe(initialRev)
      await Promise.resolve()
      expect(projectListCalls).toBeGreaterThan(listCallsBefore)

      const callsAfterFreeze = projectListCalls
      expect(await store.unlockWithChangeRequest('recheck refresh')).toBe(true)
      await Promise.resolve()
      expect(projectListCalls).toBeGreaterThan(callsAfterFreeze)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('guards stale loadProjectFromDisk/saveProjectToDisk async races and tier-mismatched drawHole host', async () => {
    const store = useEditorDoc()
    let resolveLoad!: (res: Response) => void
    const pendingLoad = new Promise<Response>((resolve) => {
      resolveLoad = resolve
    })
    let resolveSave!: (res: Response) => void
    const pendingSave = new Promise<Response>((resolve) => {
      resolveSave = resolve
    })
    let slowMode: 'load' | 'save' = 'load'
    const origFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      if (url.endsWith('/projects/slow_disk_scene') && slowMode === 'load') return await pendingLoad
      if (url.endsWith('/draft') && init?.method === 'PUT' && slowMode === 'save') return await pendingSave
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    try {
      // 1. User initiates loadProjectFromDisk then switches locally before fetch resolves -> stale response discarded.
      const loadPromise = store.loadProjectFromDisk('slow_disk_scene')
      store.loadSyntheticAnnex()
      const slowDoc = JSON.parse(store.exportProjectJson()) as { sceneId: string }
      slowDoc.sceneId = 'slow_disk_scene'
      resolveLoad(new Response(JSON.stringify({ doc: slowDoc, ledger: [] }), { status: 200 }))
      expect(await loadPromise).toBe(false)
      expect(store.doc.sceneId).toBe('mcs_synthetic_annex')

      // 2. User initiates saveProjectToDisk then switches scene mid-flight -> newly loaded scene stays persistedOnDisk=false.
      slowMode = 'save'
      const savePromise = store.saveProjectToDisk()
      store.loadSyntheticFixture()
      expect(store.persistedOnDisk).toBe(false)
      resolveSave(new Response(JSON.stringify({ doc: store.doc }), { status: 200 }))
      expect(await savePromise).toBe(false)
      expect(store.persistedOnDisk).toBe(false)
    } finally {
      globalThis.fetch = origFetch
    }

    // 3. Selecting a t0 walk region while activeTierId='t1' refuses drawHole cleanly instead of cross-tier corruption.
    store.selectedRegionId = 'courtyard_floor'
    store.activeTierId = 't1'
    store.tool = 'drawHole'
    store.addDraftVertex({ x: 140, y: 340 })
    store.addDraftVertex({ x: 180, y: 340 })
    store.addDraftVertex({ x: 180, y: 380 })
    expect(store.closeDraftPolygon()).toBe(false)
    expect(store.lastNotice?.kind).toBe('error')
  })

  it('resolves rectangular 4-corner drawConnector across distinct regions, cancels draft on tier change, and checks live validationIssues', () => {
    const store = useEditorDoc()
    store.loadSyntheticFixture()

    // 1. 4-corner rectangle connector from courtyard_floor (t0) to terrace_garden (t1 projected).
    store.activeTierId = 't0'
    store.tool = 'drawConnector'
    store.addDraftVertex({ x: 500, y: 340 })
    store.addDraftVertex({ x: 620, y: 340 })
    store.addDraftVertex({ x: 620, y: 410 })
    store.addDraftVertex({ x: 500, y: 410 })
    expect(store.closeDraftPolygon()).toBe(true)
    const conn = store.doc.connectors[store.doc.connectors.length - 1]!
    expect(conn.fromRegionId).toBe('courtyard_floor')
    expect(conn.toRegionId).toBe('terrace_garden')

    // 2. Switching activeTierId mid-draft cancels draftPolygon synchronously.
    store.tool = 'drawBlocker'
    store.addDraftVertex({ x: 380, y: 360 })
    store.addDraftVertex({ x: 420, y: 360 })
    expect(store.draftPolygon).toHaveLength(2)
    store.activeTierId = 't1'
    expect(store.draftPolygon).toHaveLength(0)

    // 3. Live validationIssues flags out-of-walk spawn and duplicate entity IDs.
    store.activeTierId = 't0'
    store.placeSpawn({ x: 10, y: 10 })
    expect(store.validationIssues.some((i) => i.subject.startsWith('spawn '))).toBe(true)

    store.doc.walkRegions.push({
      ...store.doc.walkRegions[0]!,
      outer: [...store.doc.walkRegions[0]!.outer],
    })
    expect(store.validationIssues.some((i) => i.message.includes('Duplicate walkRegion id'))).toBe(true)
  })
})
