import { describe, expect, it } from 'vitest'
import { loadPublishedAssetCatalog } from './WuxiaAssetCatalogLoader'
import { WuxiaVfxFlipbookLoader } from './WuxiaVfxFlipbookLoader'
import type { SpriteHostAdapter } from './WuxiaSpritePlaceholder'

function createMockHost(): SpriteHostAdapter & {
  readonly addedSheets: string[]
  readonly createdAnims: string[]
} {
  const existingTex = new Set<string>()
  const existingAnim = new Set<string>()
  const addedSheets: string[] = []
  const createdAnims: string[] = []
  return {
    addedSheets,
    createdAnims,
    textures: {
      exists: (key: string) => existingTex.has(key),
      addSpriteSheet: (key: string) => {
        existingTex.add(key)
        addedSheets.push(key)
        return { setFilter: () => undefined }
      },
    },
    anims: {
      exists: (key: string) => existingAnim.has(key),
      create: (config) => {
        existingAnim.add(config.key)
        createdAnims.push(config.key)
        return {}
      },
    },
  }
}

describe('WuxiaAssetCatalogLoader and WuxiaVfxFlipbookLoader', () => {
  it('loads valid published asset catalog and degrades cleanly when fetch is disabled', async () => {
    const empty = await loadPublishedAssetCatalog({ skipFetch: true })
    expect(empty.loaded).toBe(false)
    expect(empty.spritePacks.size).toBe(0)

    const valid = await loadPublishedAssetCatalog({
      fetchFn: async () =>
        ({
          ok: true,
          json: async () => ({
            schemaVersion: '1.0.0-wuxia-asset-catalog',
            spritePacks: ['vo_mon_nam_ba026'],
            vfxPacks: ['vfx_slash_basic'],
            maps: [],
          }),
        }) as Response,
    })
    expect(valid.loaded).toBe(true)
    expect(valid.spritePacks.has('vo_mon_nam_ba026')).toBe(true)
    expect(valid.vfxPacks.has('vfx_slash_basic')).toBe(true)
  })

  it('loads valid 1.0.0-wuxia-vfx flipbooks and falls back cleanly on missing packs', async () => {
    const host = createMockHost()
    const loader = new WuxiaVfxFlipbookLoader(host, {
      fetchFn: async () =>
        ({
          ok: true,
          json: async () => ({
            schemaVersion: '1.0.0-wuxia-vfx',
            vfxId: 'vfx_slash_basic',
            sheet: 'vfx_slash_basic_sheet.png',
            frameWidth: 128,
            frameHeight: 128,
            frameCount: 12,
            fps: 20,
            loop: false,
            blendMode: 'ADD',
            sampling: 'LINEAR',
            anchor: { x: 0.5, y: 0.5 },
            groundSquashY: 1,
          }),
        }) as Response,
      loadImageFn: async () => ({ naturalWidth: 1536, naturalHeight: 128 }) as HTMLImageElement,
    })

    const pack = await loader.loadVfxPack('vfx_slash_basic')
    expect(pack.isFallback).toBe(false)
    expect(pack.animKey).toBe('wuxia_vfx_anim_vfx_slash_basic')
    expect(host.addedSheets).toContain('wuxia_vfx_vfx_slash_basic')
    expect(host.createdAnims).toContain('wuxia_vfx_anim_vfx_slash_basic')

    const skipped = await loader.loadVfxPack('vfx_unapproved', { skipManifestFetch: true })
    expect(skipped.isFallback).toBe(true)
    expect(skipped.textureKey).toBeNull()
  })
})
