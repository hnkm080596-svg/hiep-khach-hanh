// @vitest-environment jsdom
// Component + DOM + Vue<->Phaser bridge wiring tests for StudioApp, EditorCanvas, and RuntimeTab.

import { createApp, nextTick, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getWorldZone } from '@/core/world/WorldZoneRegistry'

interface MockSceneData {
  readonly initialZoneId: string
  readonly initialBackdropKind: string
  readonly onStateChange?: (s: { zoneId: string; position: { x: number; y: number }; status: string }) => void
}

const phaserHarness = vi.hoisted(() => {
  const spyScene = {
    setBackdropKind: vi.fn(),
    setStoryFlag: vi.fn(),
    setActorSpritePack: vi.fn(),
    setActorPoseOverride: vi.fn(),
    triggerPortal: vi.fn(() => ({ ok: true })),
  }
  return {
    spyScene,
    capturedSceneData: null as MockSceneData | null,
    destroyedGames: 0,
  }
})

vi.mock('phaser', () => {
  class MockScene {
    constructor() {}
  }
  class MockGame {
    scene = {
      add: (_key: string, _ctor: unknown, _autoStart: boolean, data: MockSceneData) => {
        phaserHarness.capturedSceneData = data
        return phaserHarness.spyScene
      },
      getScene: () => phaserHarness.spyScene,
    }
    destroy(): void {
      phaserHarness.destroyedGames += 1
    }
  }
  return {
    default: {
      AUTO: 0,
      Scene: MockScene,
      Game: MockGame,
      Scale: { FIT: 3, CENTER_BOTH: 1 },
      Math: {
        Vector2: class {
          x: number
          y: number
          constructor(x = 0, y = 0) {
            this.x = x
            this.y = y
          }
        },
      },
    },
  }
})

import StudioApp from '../src/app/StudioApp.vue'
import { useEditorDoc } from '../src/authoring/useEditorDoc'
import { createSyntheticAnnexDocument } from '../fixtures/syntheticSpike'
import { freezeEditableSceneDocument, toEditableSceneDocument } from '../src/domain/sceneDocument'

function stubCanvas2d(): void {
  const noop = () => {}
  const ctxStub = {
    save: noop,
    restore: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    fill: noop,
    stroke: noop,
    arc: noop,
    fillText: noop,
    scale: noop,
    translate: noop,
    drawImage: noop,
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    putImageData: noop,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
  } as unknown as CanvasRenderingContext2D
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctxStub)
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1)
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(noop)
}

async function flushUi(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve()
    await nextTick()
  }
  await new Promise((resolve) => setTimeout(resolve, 0))
  await nextTick()
}

describe('StudioApp Vue UI + RuntimeTab DOM/Phaser wiring', () => {
  let host: HTMLDivElement | null = null
  let app: App | null = null
  let pinia = createPinia()

  beforeEach(() => {
    phaserHarness.capturedSceneData = null
    phaserHarness.destroyedGames = 0
    phaserHarness.spyScene.setBackdropKind.mockClear()
    phaserHarness.spyScene.setStoryFlag.mockClear()
    phaserHarness.spyScene.setActorSpritePack.mockClear()
    phaserHarness.spyScene.setActorPoseOverride.mockClear()
    phaserHarness.spyScene.triggerPortal.mockClear()
    stubCanvas2d()
    pinia = createPinia()
    setActivePinia(pinia)
    host = document.createElement('div')
    document.body.appendChild(host)
  })

  afterEach(() => {
    app?.unmount()
    app = null
    host?.remove()
    host = null
    vi.restoreAllMocks()
  })

  it('ignores Enter on focused button, cancels active vertex drag on undo, and wires RuntimeTab lifecycle cleanly', async () => {
    const store = useEditorDoc()
    app = createApp(StudioApp)
    app.use(pinia)
    app.mount(host!)
    await flushUi()

    // 1. Add 3 draft blocker vertices; pressing Enter while focused on a button must NOT commit.
    store.tool = 'drawBlocker'
    store.addDraftVertex({ x: 380, y: 360 })
    store.addDraftVertex({ x: 420, y: 360 })
    store.addDraftVertex({ x: 420, y: 400 })
    const blockersBefore = store.doc.staticBlockers.length

    const cancelBtn = [...host!.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Cancel (Esc)'),
    )!
    expect(cancelBtn).toBeDefined()
    cancelBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushUi()
    expect(store.doc.staticBlockers).toHaveLength(blockersBefore)

    // Pressing Enter outside a button commits the draft polygon.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushUi()
    expect(store.doc.staticBlockers).toHaveLength(blockersBefore + 1)

    // 2. Active vertex drag cancelled immediately when Undo changes revision; trailing pointermove is ignored.
    store.undo()
    await flushUi()
    store.tool = 'select'
    const canvas = host!.querySelector('canvas.editor-canvas') as HTMLCanvasElement
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 1024,
      bottom: 768,
      width: 1024,
      height: 768,
      toJSON: () => ({}),
    })
    const origCorner = { ...store.doc.walkRegions[0]!.outer[0]! }
    canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: origCorner.x, clientY: origCorner.y, bubbles: true }))
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: origCorner.x + 12, clientY: origCorner.y + 8, bubbles: true }))
    await flushUi()
    expect(store.doc.walkRegions[0]!.outer[0]).not.toEqual(origCorner)

    store.undo()
    await flushUi()
    expect(store.doc.walkRegions[0]!.outer[0]).toEqual(origCorner)

    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: origCorner.x + 30, clientY: origCorner.y + 30, bubbles: true }))
    await flushUi()
    expect(store.doc.walkRegions[0]!.outer[0]).toEqual(origCorner)

    // 3. Switch to Runtime tab -> mounts RuntimeTab, registers synthetic zones, disables portal until ready, syncs flags & backdrop on ready.
    const runtimeBtn = [...host!.querySelectorAll('header nav button')].find((b) =>
      b.textContent?.includes('Runtime preview'),
    ) as HTMLButtonElement
    runtimeBtn.click()
    await flushUi()

    expect(phaserHarness.capturedSceneData?.initialZoneId).toBe('mcs_synthetic_zone')
    expect(getWorldZone('mcs_synthetic_zone')).toBeDefined()

    const portalBtn = [...host!.querySelectorAll('.runtime-tab button')].find((b) =>
      b.textContent?.includes('Use Annex Gate'),
    ) as HTMLButtonElement
    expect(portalBtn.disabled).toBe(true)

    const flagCheckbox = host!.querySelector('.runtime-tab input[type="checkbox"]') as HTMLInputElement
    flagCheckbox.dispatchEvent(new Event('change'))
    await flushUi()

    const backdropSelect = host!.querySelector('.runtime-tab select.select') as HTMLSelectElement
    backdropSelect.value = 'fakeRoadOverlay'
    backdropSelect.dispatchEvent(new Event('change'))
    await flushUi()

    // Trigger scene ready callback -> enables portal button & replays queued pre-ready story flag/backdrop.
    phaserHarness.capturedSceneData?.onStateChange?.({
      zoneId: 'mcs_synthetic_zone',
      position: { x: 200, y: 400 },
      status: 'ready',
    })
    await flushUi()

    expect(portalBtn.disabled).toBe(false)
    expect(phaserHarness.spyScene.setBackdropKind).toHaveBeenCalledWith('fakeRoadOverlay')
    expect(phaserHarness.spyScene.setStoryFlag).toHaveBeenCalledWith('flag_annex_pass', true)

    portalBtn.click()
    expect(phaserHarness.spyScene.triggerPortal).toHaveBeenCalledWith('exit_stub')

    app.unmount()
    app = null
    expect(getWorldZone('mcs_synthetic_zone')).toBeUndefined()
    expect(phaserHarness.destroyedGames).toBeGreaterThanOrEqual(1)
  })

  it('does not register synthetic annex zone when RuntimeTab boots an isolated document without annex portal references', async () => {
    const store = useEditorDoc()
    app = createApp(StudioApp)
    app.use(pinia)
    app.mount(host!)
    await flushUi()

    store.createBlankDocument('custom_isolated')
    store.tool = 'drawWalk'
    store.addDraftVertex({ x: 100, y: 100 })
    store.addDraftVertex({ x: 500, y: 100 })
    store.addDraftVertex({ x: 500, y: 500 })
    store.addDraftVertex({ x: 100, y: 500 })
    expect(store.closeDraftPolygon()).toBe(true)
    expect(store.placeSpawn({ x: 250, y: 250 })).toBe(true)
    await flushUi()

    const runtimeBtn = [...host!.querySelectorAll('header nav button')].find((b) =>
      b.textContent?.includes('Runtime preview'),
    ) as HTMLButtonElement
    runtimeBtn.click()
    await flushUi()

    expect(phaserHarness.capturedSceneData?.initialZoneId).toBe('custom_isolated')
    expect(getWorldZone('custom_isolated')).toBeDefined()
    expect(getWorldZone('mcs_synthetic_annex')).toBeUndefined()
    expect(getWorldZone('mcs_synthetic_zone')).toBeUndefined()

    app.unmount()
    app = null
    expect(getWorldZone('custom_isolated')).toBeUndefined()
  })

  it('refreshes savedProjects on RuntimeTab boot and fails closed instead of falling back when a saved disk peer fails compilation', async () => {
    let listAfterMount = false
    const brokenAnnex = toEditableSceneDocument(createSyntheticAnnexDocument())
    brokenAnnex.walkRegions = []
    const brokenAnnexFrozen = freezeEditableSceneDocument(brokenAnnex)

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/mcs/projects') {
        return new Response(
          JSON.stringify({
            projects: listAfterMount
              ? [{ sceneId: 'mcs_synthetic_annex', revision: 1, navigationStatus: 'draft', walkHash: 'a'.repeat(64) }]
              : [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/mcs/projects/mcs_synthetic_annex') {
        return new Response(JSON.stringify({ doc: brokenAnnexFrozen }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 })
    })

    app = createApp(StudioApp)
    app.use(pinia)
    app.mount(host!)
    await flushUi()

    // Simulate mcs_synthetic_annex being saved on disk AFTER StudioApp initial mount.
    listAfterMount = true
    const runtimeBtn = [...host!.querySelectorAll('header nav button')].find((b) =>
      b.textContent?.includes('Runtime preview'),
    ) as HTMLButtonElement
    runtimeBtn.click()
    await flushUi()
    await flushUi()

    expect(phaserHarness.capturedSceneData).toBeNull()
    expect(getWorldZone('mcs_synthetic_annex')).toBeUndefined()
    expect(getWorldZone('mcs_synthetic_zone')).toBeUndefined()
    expect(host!.querySelector('.runtime-tab')?.textContent).toContain('failed compilation')
  })

  it('lists discovered Wuxia sprite packs in RuntimeTab, applies manifest to scene, and resets cleanly to Dot (default)', async () => {
    const manifestPayload = {
      schemaVersion: '1.0.0-wuxia-sprite',
      packId: 'ba026_wuxia',
      displayName: 'ba026 Wuxia Hero',
      characterCode: 'ba026',
      cellSize: 128,
      footPivot: { x: 0.5, y: 0.8582 },
      defaultAction: 'rest',
      defaultDirection: 'south-east',
      actions: {
        rest: {
          fps: 8,
          loop: true,
          frameCount: 1,
          directions: { 'south-east': { composite: 'sheets/rest_south-east_composite.png' } },
        },
      },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/mcs/projects') {
        return new Response(JSON.stringify({ projects: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/mcs/sprite-packs') {
        return new Response(
          JSON.stringify({
            packs: [
              {
                packId: 'ba026_wuxia',
                displayName: 'ba026 Wuxia Hero',
                characterCode: 'ba026',
                cellSize: 128,
                actions: ['rest'],
                directions: ['south-east'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/mcs/sprite-packs/ba026_wuxia/manifest') {
        return new Response(JSON.stringify({ manifest: manifestPayload }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 })
    })

    app = createApp(StudioApp)
    app.use(pinia)
    app.mount(host!)
    await flushUi()

    const runtimeBtn = [...host!.querySelectorAll('header nav button')].find((b) =>
      b.textContent?.includes('Runtime preview'),
    ) as HTMLButtonElement
    runtimeBtn.click()
    await flushUi()

    const actorSelect = host!.querySelector('#actor-sprite-select') as HTMLSelectElement
    expect(actorSelect).not.toBeNull()
    expect([...actorSelect.options].map((o) => o.value)).toEqual(['', 'ba026_wuxia'])

    actorSelect.value = 'ba026_wuxia'
    actorSelect.dispatchEvent(new Event('change'))
    await flushUi()

    expect(phaserHarness.spyScene.setActorSpritePack).toHaveBeenCalledWith({
      packId: 'ba026_wuxia',
      manifest: manifestPayload,
      poseOverride: 'auto',
    })

    const poseSelect = host!.querySelector('#actor-pose-select') as HTMLSelectElement
    expect(poseSelect).not.toBeNull()
    poseSelect.value = 'rest'
    poseSelect.dispatchEvent(new Event('change'))
    await flushUi()
    expect(phaserHarness.spyScene.setActorPoseOverride).toHaveBeenCalledWith('rest')

    actorSelect.value = ''
    actorSelect.dispatchEvent(new Event('change'))
    await flushUi()
    expect(phaserHarness.spyScene.setActorSpritePack).toHaveBeenLastCalledWith(null)
  })
})
