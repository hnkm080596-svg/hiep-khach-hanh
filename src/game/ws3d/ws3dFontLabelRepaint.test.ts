// @vitest-environment jsdom
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import {
  paintEnemyHud,
  paintFloatingTextCanvas,
  paintNpcPlate,
  paintPlayerLabel,
} from './ws3dActorCanvas'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'

interface MockCanvas2dRecord {
  fonts: string[]
  strokeCalls: Array<{ text: string; x: number; y: number; maxWidth?: number }>
  fillCalls: Array<{ text: string; x: number; y: number; maxWidth?: number }>
}

function installMockCanvas2d(): MockCanvas2dRecord {
  const rec: MockCanvas2dRecord = { fonts: [], strokeCalls: [], fillCalls: [] }
  const proto = HTMLCanvasElement.prototype
  vi.spyOn(proto, 'getContext').mockImplementation(() => {
    let currentFont = ''
    return {
      get font() {
        return currentFont
      },
      set font(val: string) {
        currentFont = val
        rec.fonts.push(val)
      },
      textAlign: 'center',
      textBaseline: 'middle',
      lineWidth: 1,
      strokeStyle: '#000',
      fillStyle: '#fff',
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      measureText: (t: string) => ({ width: t.length * 8 }),
      strokeText: (text: string, x: number, y: number, maxWidth?: number) => {
        rec.strokeCalls.push({ text, x, y, maxWidth })
      },
      fillText: (text: string, x: number, y: number, maxWidth?: number) => {
        rec.fillCalls.push({ text, x, y, maxWidth })
      },
    } as unknown as CanvasRenderingContext2D
  })
  return rec
}

function makeActor(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: 'hero_mortal_auth',
    displayName: 'Nguy\u0065\u0302\u0303n Th\u0069\u0323 A\u0301nh',
    x: 400,
    y: 400,
    facing: 'south',
    aimAngleRad: 0,
    pose: 'idle',
    hp: 100,
    maxHp: 100,
    mp: 80,
    maxMp: 80,
    ward: 0,
    earthArmor: 0,
    alive: true,
    hitFlashRemainingMs: 0,
    moveSpeedPxPerSec: 220,
    currentMoveSpeedPxPerSec: 0,
    attackSpeed: 1,
    isMoving: false,
    isResting: false,
    isSelectedTarget: false,
    activeSeals: [],
    equippedWeaponType: 'sword',
    inCombat: false,
    activeAnimSeq: 0,
    ...overrides,
  }
}

describe('WS3D Canvas2D PC Paper Serif font, maxTextW clamping, NFC, and document.fonts.ready repaint', () => {
  const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts')

  afterEach(() => {
    vi.restoreAllMocks()
    if (originalFonts) {
      Object.defineProperty(document, 'fonts', originalFonts)
    } else {
      delete (document as unknown as Record<string, unknown>).fonts
    }
  })

  it('paints player, enemy, NPC, and floating labels using PC Paper Serif, NFC normalization, and maxTextW clamping', () => {
    const rec = installMockCanvas2d()
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 72
    const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1)

    paintPlayerLabel(canvas, tex, makeActor())
    paintNpcPlate(canvas, tex, 'Th\u01B0\u01A1ng Nh\u00E2n Gia H\u01B0ng'.normalize('NFD'), 'merchant')
    paintEnemyHud(canvas, tex, makeActor({ id: 'mob_1', kind: 'enemy', tier: 'elite', displayName: 'S\u01A1n T\u0103\u0323c' }))
    paintFloatingTextCanvas(canvas, tex, 'V\u00F5 Th\u00EA\u0301!', '#ffe066', 28)

    expect(rec.fonts.length).toBeGreaterThanOrEqual(5)
    for (const f of rec.fonts) {
      expect(f).toContain('"PC Paper Serif"')
      expect(f).not.toMatch(/Segoe UI|Noto Sans|Noto Serif|Tahoma|Georgia/)
    }

    // Verify NFC normalization & maxTextW = canvas.width - 12 = 244 on player + NPC plates
    expect(rec.fillCalls[0]).toMatchObject({ text: 'Nguyễn Thị Ánh', maxWidth: 244 })
    expect(rec.strokeCalls[0]).toMatchObject({ text: 'Nguyễn Thị Ánh', maxWidth: 244 })
    expect(rec.fillCalls[2]).toMatchObject({ text: 'Thương Nhân Gia Hưng', maxWidth: 244 })
    expect(rec.fillCalls[3]).toMatchObject({ text: '[Tinh Anh] Sơn Tặc', maxWidth: 244 })
    expect(rec.fillCalls[4]).toMatchObject({ text: 'Võ Thế!', maxWidth: 244 })
    tex.dispose()
  })

  it('requests PC Paper Serif load and repaints hero, enemy, and NPC labels once document.fonts.ready resolves', async () => {
    const rec = installMockCanvas2d()
    let resolveReady!: () => void
    const readyPromise = new Promise<void>((res) => {
      resolveReady = res
    })
    const loadSpy = vi.fn(() => Promise.resolve([]))
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: loadSpy, ready: readyPromise },
    })

    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache, (k) => k)
    expect(loadSpy).toHaveBeenCalledWith('700 20px "PC Paper Serif"')

    const hero = makeActor({ displayName: 'Nguyễn Thế Ẩn' })
    const enemy = makeActor({ id: 'e1', kind: 'enemy', displayName: 'Sơn Tặc' })
    layer.setNpcPlacements([
      {
        npcId: 'npc_test',
        nameKey: 'Chưởng Quầy',
        dialogKey: 'npc.dialog.merchant',
        role: 'merchant',
        position: { x: 420, y: 420 },
        interactRadiusPx: 90,
      },
    ])
    layer.update(hero, [enemy], 0.1, 0, false, 1 / 60)

    const fillsBeforeReady = rec.fillCalls.length
    expect(fillsBeforeReady).toBeGreaterThanOrEqual(3)

    // Repeat update with unchanged signatures does NOT repaint yet
    layer.update(hero, [enemy], 0.2, 0, false, 1 / 60)
    expect(rec.fillCalls.length).toBe(fillsBeforeReady)

    // Resolve document.fonts.ready -> NPC repaints immediately, hero & enemy invalidate for next update
    resolveReady()
    await readyPromise
    await Promise.resolve()

    const fillsAfterNpcRepaint = rec.fillCalls.length
    expect(fillsAfterNpcRepaint).toBeGreaterThan(fillsBeforeReady)

    layer.update(hero, [enemy], 0.3, 0, false, 1 / 60)
    expect(rec.fillCalls.length).toBeGreaterThanOrEqual(fillsAfterNpcRepaint + 2)

    layer.dispose()
    cache.disposeAll()
  })

  it('repaints labels when document.fonts.load resolves AFTER document.fonts.ready already settled', async () => {
    const rec = installMockCanvas2d()
    const loadResolvers: Array<() => void> = []
    const loadSpy = vi.fn(
      () =>
        new Promise<FontFace[]>((resolve) => {
          loadResolvers.push(() => resolve([]))
        }),
    )
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: loadSpy, ready: Promise.resolve() },
    })

    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache, (k) => k)
    // Drain the already-resolved fonts.ready microtask before labels are drawn
    await Promise.resolve()
    await Promise.resolve()

    const hero = makeActor({ displayName: 'Lăng Kiếm Thu' })
    layer.setNpcPlacements([
      {
        npcId: 'npc_late',
        nameKey: 'Lão Điền',
        dialogKey: 'npc.dialog.merchant',
        role: 'merchant',
        position: { x: 420, y: 420 },
        interactRadiusPx: 90,
      },
    ])
    layer.update(hero, [], 0.1, 0, false, 1 / 60)
    const fillsBeforeLoadDone = rec.fillCalls.length

    // Unchanged frame does not repaint while fonts.load is still pending
    layer.update(hero, [], 0.2, 0, false, 1 / 60)
    expect(rec.fillCalls.length).toBe(fillsBeforeLoadDone)

    // Once fonts.load completes later, NPC repaints immediately and hero invalidates for next frame
    for (const done of loadResolvers) done()
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    const fillsAfterLateLoad = rec.fillCalls.length
    expect(fillsAfterLateLoad).toBeGreaterThan(fillsBeforeLoadDone)
    layer.update(hero, [], 0.3, 0, false, 1 / 60)
    expect(rec.fillCalls.length).toBeGreaterThan(fillsAfterLateLoad)

    layer.dispose()
    cache.disposeAll()
  })

  it('hides hero overhead name labelMesh in solo mode by default and displays it only when online mode is active', () => {
    installMockCanvas2d()
    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache, (k) => k)

    const hero = makeActor({ displayName: 'Hiep Khach Solo' })
    const enemy = makeActor({ id: 'e1', kind: 'enemy', displayName: 'Son Tac' })
    layer.setNpcPlacements([
      {
        npcId: 'npc_gate',
        nameKey: 'Chuong Quay',
        dialogKey: 'npc.dialog.merchant',
        role: 'merchant',
        position: { x: 420, y: 420 },
        interactRadiusPx: 90,
      },
    ])

    // Default solo mode -> hero overhead name is hidden, while NPC label remains visible:
    expect(layer.isHeroOverheadLabelEnabled()).toBe(false)
    layer.update(hero, [enemy], 0.1, 0, false, 1 / 60)
    const heroGroup = layer.root.children.find((c) => c.type === 'Group')!
    const heroLabelMesh = heroGroup.children.find((c) => c.renderOrder === 30)!
    expect(heroLabelMesh.visible).toBe(false)

    // Switching to online mode -> hero overhead name becomes visible:
    layer.setShowHeroOverheadLabel(true)
    expect(layer.isHeroOverheadLabelEnabled()).toBe(true)
    layer.update(hero, [enemy], 0.2, 0, false, 1 / 60)
    expect(heroLabelMesh.visible).toBe(true)

    // Returning to solo mode -> hero overhead name hides immediately:
    layer.setShowHeroOverheadLabel(false)
    expect(heroLabelMesh.visible).toBe(false)
    layer.update(hero, [enemy], 0.3, 0, false, 1 / 60)
    expect(heroLabelMesh.visible).toBe(false)

    layer.dispose()
    cache.disposeAll()
  })
})
