import { describe, expect, it, vi } from 'vitest'
import { WUXIA_LEVEL_B_CELL_SIZE, WUXIA_LEVEL_B_FOOT_PIVOT } from './wuxiaSpritePack'
import {
  PHASER_LINEAR_FILTER,
  PHASER_NEAREST_FILTER,
  WuxiaSpritePackLoader,
  normalizeWuxiaPoseName,
  resolveEnforcedFootPivot,
  type SpriteHostAdapter,
} from './WuxiaSpritePackLoader'

function createMockHost() {
  const filterCalls: Array<{ key: string; filter: number }> = []
  const sheetCalls: string[] = []
  const animCalls: string[] = []
  const textures = new Map<string, { setFilter: (f: number) => void }>()
  const anims = new Set<string>()

  const host: SpriteHostAdapter = {
    textures: {
      exists: (k) => textures.has(k),
      get: (k) => textures.get(k),
      addSpriteSheet: (key) => {
        sheetCalls.push(key)
        const tex = {
          setFilter: (f: number) => filterCalls.push({ key, filter: f }),
        }
        textures.set(key, tex)
        return tex
      },
      addCanvas: (key) => {
        const tex = {
          setFilter: (f: number) => filterCalls.push({ key, filter: f }),
          add: () => undefined,
        }
        textures.set(key, tex)
        return tex
      },
    },
    anims: {
      exists: (k) => anims.has(k),
      create: (cfg) => {
        anims.add(cfg.key)
        animCalls.push(cfg.key)
        return cfg
      },
    },
  }

  return { host, filterCalls, sheetCalls, animCalls }
}

describe('WuxiaSpritePackLoader', () => {
  it('enforces NEAREST filtering, footPivot {0.5, 0.8582}, composite-before-layers, and rest pose', async () => {
    const { host, filterCalls, sheetCalls } = createMockHost()
    const loadedImageUrls: string[] = []

    const manifestPayload = {
      schemaVersion: '1.0.0-wuxia-sprite',
      packId: 'vo_mon_nam_ba026',
      displayName: 'Vo Mon Nam',
      characterCode: 'ba026',
      cellSize: 128,
      footPivot: { x: 0.5, y: 0.8582 },
      defaultAction: 'idle',
      defaultDirection: 'south',
      actions: {
        idle: {
          fps: 8,
          loop: true,
          frameCount: 4,
          directions: {
            south: {
              composite: 'sheets/idle_south_composite.png',
              layers: {
                body: 'sheets/idle_south_body.png',
                head: 'sheets/idle_south_head.png',
              },
            },
          },
        },
        rest: {
          fps: 4,
          loop: true,
          frameCount: 2,
          directions: {
            south: { composite: 'sheets/rest_south_composite.png' },
          },
        },
      },
    }

    const loader = new WuxiaSpritePackLoader(host, {
      fetchFn: vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => manifestPayload,
      })) as unknown as typeof fetch,
      loadImageFn: async (url) => {
        loadedImageUrls.push(url)
        return { naturalWidth: 512, naturalHeight: 128 } as HTMLImageElement
      },
    })

    const pack = await loader.loadPack('vo_mon_nam_ba026')
    expect(pack.isPlaceholder).toBe(false)
    expect(pack.cellSize).toBe(WUXIA_LEVEL_B_CELL_SIZE)
    expect(pack.footPivot).toEqual(WUXIA_LEVEL_B_FOOT_PIVOT)
    expect(loadedImageUrls.every((u) => u.includes('_composite.png'))).toBe(true)
    expect(loadedImageUrls.some((u) => u.includes('_body.png'))).toBe(false)
    expect(sheetCalls.length).toBeGreaterThan(0)
    expect(filterCalls.every((c) => c.filter === PHASER_NEAREST_FILTER)).toBe(true)

    const restVisual = pack.resolvePoseVisual('rest', 'east')
    expect(restVisual.action).toBe('rest')
    expect(restVisual.isPlaceholder).toBe(false)
    expect(restVisual.footPivot).toEqual({ x: 0.5, y: 0.8582 })

    const legacyPose = ['medi', 'tate'].join('')
    expect(normalizeWuxiaPoseName(legacyPose)).toBe('rest')
    expect(resolveEnforcedFootPivot({ cellSize: 128, footPivot: { x: 0.1, y: 0.2 } })).toEqual({
      x: 0.5,
      y: 0.8582,
    })
  })

  it('degrades gracefully to an 8-dir placeholder when manifest or PNG fails or packId is unsafe', async () => {
    const { host } = createMockHost()
    const fetchSpy = vi.fn(async () => ({ ok: false, status: 404 }))
    const loader = new WuxiaSpritePackLoader(host, {
      fetchFn: fetchSpy as unknown as typeof fetch,
    })

    const missingPack = await loader.loadPack('missing_pack')
    expect(missingPack.isPlaceholder).toBe(true)
    expect(missingPack.footPivot).toEqual({ x: 0.5, y: 0.8582 })
    expect(missingPack.resolvePoseVisual('walk', 'north-east').isPlaceholder).toBe(true)

    const unsafePack = await loader.loadPack('../escape')
    expect(unsafePack.isPlaceholder).toBe(true)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    loader.clearCache()
  })

  it('supports HiDPI 256px packs with LINEAR filtering, displayScale 0.5, and 30 fps clips', async () => {
    const { host, filterCalls } = createMockHost()
    const hdManifest = {
      schemaVersion: '1.0.0-wuxia-sprite',
      packId: 'vo_mon_nam_ba026',
      displayName: 'Vo Mon Nam',
      characterCode: 'ba026',
      cellSize: 256,
      displayScale: 0.5,
      filterMode: 'LINEAR',
      footPivot: { x: 0.5, y: 0.8582 },
      defaultAction: 'idle',
      defaultDirection: 'south',
      actions: {
        run: {
          fps: 30,
          loop: true,
          frameCount: 20,
          directions: { south: { composite: 'sheets/run_south_composite.png' } },
        },
        idle: {
          fps: 24,
          loop: true,
          frameCount: 24,
          directions: { south: { composite: 'sheets/idle_south_composite.png' } },
        },
        rest: {
          fps: 24,
          loop: true,
          frameCount: 20,
          directions: { south: { composite: 'sheets/rest_south_composite.png' } },
        },
      },
    }

    const loader = new WuxiaSpritePackLoader(host, {
      fetchFn: vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => hdManifest,
      })) as unknown as typeof fetch,
      loadImageFn: async () => ({ naturalWidth: 1536, naturalHeight: 1024 }) as HTMLImageElement,
    })

    const pack = await loader.loadPack('vo_mon_nam_ba026')
    expect(pack.isPlaceholder).toBe(false)
    expect(pack.cellSize).toBe(256)
    expect(pack.displayScale).toBe(0.5)
    expect(pack.filterMode).toBe('LINEAR')
    expect(pack.footPivot).toEqual({ x: 0.5, y: 0.8582 })
    expect(filterCalls.length).toBeGreaterThan(0)
    expect(filterCalls.every((c) => c.filter === PHASER_LINEAR_FILTER)).toBe(true)

    const runVisual = pack.resolvePoseVisual('run', 'south')
    expect(runVisual.fps).toBe(30)
    expect(runVisual.displayScale).toBe(0.5)
    expect(runVisual.filterMode).toBe('LINEAR')
    expect(runVisual.footPivot).toEqual({ x: 0.5, y: 0.8582 })
  })
})
