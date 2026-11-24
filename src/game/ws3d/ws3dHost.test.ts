// Unit tests for PhaserHost + Ws3dWorldHost, live outfit swap, 60 FPS hero diagnostic, VFX, and teardown.
// @vitest-environment jsdom

import type * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { mountPhaserHost, type Ws3dEnvironmentMode } from '@/game/PhaserHost'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dWorldHost } from './Ws3dWorldHost'

function makeSpritePackJson(packId: string): Record<string, unknown> {
  return {
    schemaVersion: '1.0.0-wuxia-sprite',
    packId,
    displayName: packId,
    characterCode: packId,
    cellSize: 80,
    displayScale: 1,
    filterMode: 'NEAREST',
    worldHeightM: 2.5,
    footPivot: { x: 0.5, y: 0.9 },
    defaultAction: 'idle',
    defaultDirection: 'south-east',
    actions: {
      idle: {
        fps: 8, loop: true, frameCount: 8,
        directions: { 'south-east': { composite: 'sheets/idle_south-east_composite.webp' }, south: { composite: 'sheets/idle_south_composite.webp' } },
      },
      run: {
        fps: 12, loop: true, frameCount: 8,
        directions: { 'south-east': { composite: 'sheets/run_south-east_composite.webp' }, south: { composite: 'sheets/run_south_composite.webp' } },
      },
    },
  }
}

function createFakeActor(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player', kind: 'player', templateId: 'player_hero', displayName: 'Vo Danh',
    spritePackId: 'vo_mon_nam_ba026', tier: 'normal', element: 'wood',
    x: 500, y: 420, facing: 'south-east', pose: 'idle', moveSpeedPxPerSec: 180,
    isMoving: false, isResting: false, isSelectedTarget: false, alive: true,
    hp: 100, maxHp: 100, mp: 80, maxMp: 80, ward: 0, earthArmor: 0,
    hitFlashRemainingMs: 0, activeSeals: [], natalWeaponVisual: { weaponType: 'sword', stage: 3 },
    ...overrides,
  }
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 15))
}

describe('WS 3D World Host & Actor/VFX integration', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('mounts via PhaserHost, exposes full E2E diagnostic proxy, honors pause canary, and cleans up', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const match = String(input).match(/sprites\/([^/]+)\/manifest\.json/)
      if (match?.[1]) return new Response(JSON.stringify(makeSpritePackJson(match[1])), { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const container = document.createElement('div')
    document.body.appendChild(container)
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(1000)

    const mounted = await mountPhaserHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST, initialMuted: true,
    })
    expect(container.querySelector('canvas')).not.toBeNull()

    const diagGame = window.__hkhPhaserGame as {
      scene: {
        pause: (k: string) => void
        resume: (k: string) => void
        getScene: (k: string) => {
          activeRenderedZoneId?: string
          cameras?: { main?: { worldView?: { width: number; height: number } } }
          playerRenderer?: {
            silhouetteSprite?: unknown
            container?: { x: number; y: number }
            is2dCardActive?: () => boolean
            getHeroMixerStepCount?: () => number
            getHeroBakeCount?: () => number
            getHeroGroundY?: () => number
          }
          enemyRenderer?: { nodes?: Map<string, unknown> }
          npcRenderer?: { nodes?: unknown[] }
          zoneBuilder?: { isPlayerOccluded?: () => boolean; getMinOccludingAlpha?: () => number; placedDepthCount?: number; hasWaterSurface?: boolean; glowLightCount?: number }
          projectCoreToCanvasFraction?: (x: number, y: number) => { nx: number; ny: number }
          textures?: { getTextureKeys?: () => string[] }
          setEnvironmentMode?: (mode: Ws3dEnvironmentMode) => void
          setCameraOrbitOverride?: (yawDeg: number | null, elevDeg?: number, distM?: number) => void
          getEnvironmentState?: () => { phase: string; weather: string; nightFactor: number }
        } | null
      }
    }

    const sceneDiag = diagGame.scene.getScene('WorldScene')
    expect(sceneDiag?.activeRenderedZoneId).toBe(STARTER_ZONE_DEF.id)
    expect((sceneDiag?.cameras?.main?.worldView?.width ?? 0) > 400).toBe(true)
    expect(sceneDiag?.playerRenderer?.silhouetteSprite).toBeDefined()
    expect(typeof sceneDiag?.playerRenderer?.is2dCardActive).toBe('function')
    expect(typeof sceneDiag?.playerRenderer?.getHeroMixerStepCount).toBe('function')
    expect(typeof sceneDiag?.playerRenderer?.getHeroBakeCount).toBe('function')
    expect(typeof sceneDiag?.playerRenderer?.getHeroGroundY).toBe('function')
    expect(sceneDiag?.enemyRenderer?.nodes instanceof Map).toBe(true)
    expect(Array.isArray(sceneDiag?.npcRenderer?.nodes)).toBe(true)
    expect(typeof sceneDiag?.zoneBuilder?.isPlayerOccluded).toBe('function')
    expect(typeof sceneDiag?.zoneBuilder?.getMinOccludingAlpha).toBe('function')
    expect(typeof sceneDiag?.zoneBuilder?.placedDepthCount).toBe('number')
    expect(typeof sceneDiag?.zoneBuilder?.hasWaterSurface).toBe('boolean')
    expect(typeof sceneDiag?.zoneBuilder?.glowLightCount).toBe('number')
    const projected = sceneDiag?.projectCoreToCanvasFraction?.(500, 420)
    expect(Number.isFinite(projected?.nx)).toBe(true)
    expect(Number.isFinite(projected?.ny)).toBe(true)
    expect(Array.isArray(sceneDiag?.textures?.getTextureKeys?.())).toBe(true)

    mounted.setCollisionDebugVisible(true)
    expect(mounted.isCollisionDebugVisible()).toBe(true)
    mounted.setCollisionDebugVisible(false)
    expect(mounted.isCollisionDebugVisible()).toBe(false)

    sceneDiag?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'snow' })
    expect(sceneDiag?.getEnvironmentState?.().weather).toBe('snow')
    sceneDiag?.setCameraOrbitOverride?.(45, 22, 24)
    sceneDiag?.setCameraOrbitOverride?.(null)

    expect(window.__HKH_DEBUG__).toBeDefined()
    const starterNpcs = window.__HKH_DEBUG__?.getNpcStates() as Array<{ npcId: string; packId: string }>
    expect(starterNpcs).toHaveLength(6)
    expect(starterNpcs.find((n) => n.npcId === 'npc_truong_thon')?.packId).toBe('npc_truong_thon_bb018')
    expect(starterNpcs.find((n) => n.npcId === 'npc_tieu_nhi')?.packId).toBe('npc_tieu_nhi_bc022')
    window.__HKH_DEBUG__?.setActiveDialogNpcId('npc_truong_thon')
    window.__HKH_DEBUG__?.setActiveDialogNpcId(null)

    const ticksBeforePause = coordinator.getSnapshot().simTickCount
    diagGame.scene.pause('WorldScene')
    await flushMicrotasks()
    expect(coordinator.getSnapshot().simTickCount).toBe(ticksBeforePause)

    diagGame.scene.resume('WorldScene')
    mounted.destroy()
    expect(window.__hkhPhaserGame).toBeUndefined()
    expect(window.__HKH_DEBUG__).toBeUndefined()
    expect(container.querySelector('canvas')).toBeNull()
    container.remove()
  })

  it('supports live player outfit swap and evicts unused previous pack textures', async () => {
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const match = String(input).match(/sprites\/([^/]+)\/manifest\.json/)
        if (match?.[1]) return new Response(JSON.stringify(makeSpritePackJson(match[1])), { status: 200 })
        return new Response('{}', { status: 404 })
      },
      loadImageFn: async () => ({ naturalWidth: 640, naturalHeight: 80 }) as unknown as HTMLImageElement,
    })

    const actors = new Ws3dActorLayer(assetCache)
    const maleActor = createFakeActor({ spritePackId: 'vo_mon_nam_ba026' })
    actors.update(maleActor, [], 0.25, 0, false)
    await flushMicrotasks()
    actors.update(maleActor, [], 0.5, 0, false)
    await flushMicrotasks()

    const diagMale = actors.getPlayerRendererDiagnostic()
    expect(diagMale.is3dCelActive()).toBe(false)
    expect(diagMale.getHeroMixerStepCount()).toBe(0)
    expect(diagMale.loadedPack?.packId).toBe('vo_mon_nam_ba026')
    expect(diagMale.bodySprite.texture.key).toContain('vo_mon_nam_ba026')
    const silMat = diagMale.silhouetteSprite.material as THREE.MeshBasicMaterial
    const maleMap = silMat.map
    expect(maleMap).not.toBeNull()

    const femaleActor = createFakeActor({ spritePackId: 'vo_mon_nu_dd001', x: 540 })
    actors.update(femaleActor, [], 0.75, 0, true)
    await flushMicrotasks()
    actors.update(femaleActor, [], 1.0, 0, true)
    await flushMicrotasks()

    const diagFemale = actors.getPlayerRendererDiagnostic()
    expect(diagFemale.loadedPack?.packId).toBe('vo_mon_nu_dd001')
    expect(diagFemale.bodySprite.texture.key).toContain('vo_mon_nu_dd001')
    expect(assetCache.getLoadedKeys().some((k) => k.includes('vo_mon_nam_ba026'))).toBe(false)
    expect(diagFemale.silhouetteSprite.visible).toBe(true)
    expect(silMat.map).not.toBe(maleMap)

    actors.dispose()
    assetCache.disposeAll()
  })

  it('drives stepSimulationFrame with day/night lock, VFX events, guiding wind, and safe disposal', () => {
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(2000)
    const host = new Ws3dWorldHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }), initialCollisionDebug: false,
    })

    host.setEnvironmentMode({ timeOfDay: 'night', weather: 'rain' })
    host.setGuidingWindTarget({ x: 900, y: 650 })
    const startTick = coordinator.getSnapshot().simTickCount
    host.stepSimulationFrame(32)
    expect(coordinator.getSnapshot().simTickCount).toBeGreaterThan(startTick)

    const env = host.getEnvironmentState()
    expect(env.phase).toBe('night')
    expect(env.nightFactor).toBeGreaterThan(0.75)
    expect(env.weather).toBe('rain')

    host.setPaused(true)
    const pausedTick = coordinator.getSnapshot().simTickCount
    host.stepSimulationFrame(32)
    expect(coordinator.getSnapshot().simTickCount).toBe(pausedTick)

    const vfx = new Ws3dVfxLayer()
    vfx.enqueueEvents([
      {
        id: 'vfx-test-dmg', kind: 'floating_text', burstKind: 'hit', vfxPackId: null,
        x: 400, y: 350, rotationRad: 0, radiusPx: 24, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: -12, element: 'fire', amount: 38, delayMs: 0, ttlMs: 650,
      },
    ])
    vfx.update(0.05, 400, 350, 0)
    vfx.dispose()
    host.destroy()
  })
})
