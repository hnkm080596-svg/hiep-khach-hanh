// Runtime loader for public/assets/asset-catalog.json to avoid 404 fetches on unapproved packs.

import { z } from 'zod'

const WUXIA_ASSET_CATALOG_SCHEMA_VERSION = '1.0.0-wuxia-asset-catalog'

const assetCatalogSchema = z.object({
  schemaVersion: z.literal(WUXIA_ASSET_CATALOG_SCHEMA_VERSION),
  spritePacks: z.array(z.string().min(1)).default([]),
  vfxPacks: z.array(z.string().min(1)).default([]),
  maps: z.array(z.string().min(1)).default([]),
  audioManifest: z.string().default('audio/audio-manifest.json'),
  vfxManifest: z.string().default('vfx/vfx-manifest.json'),
  vfxLayout: z.string().default('vfx/<id>/<id>.vfx.json'),
})

export interface PublishedAssetCatalog {
  readonly loaded: boolean
  readonly spritePacks: ReadonlySet<string>
  readonly vfxPacks: ReadonlySet<string>
  readonly maps: ReadonlySet<string>
  readonly audioManifest: string
  readonly vfxManifest: string
  readonly vfxLayout: string
}

export interface LoadAssetCatalogOptions {
  readonly baseUrl?: string
  readonly fetchFn?: typeof fetch
  readonly skipFetch?: boolean
}

export function createEmptyAssetCatalog(): PublishedAssetCatalog {
  return {
    loaded: false,
    spritePacks: new Set(),
    vfxPacks: new Set(),
    maps: new Set(),
    audioManifest: 'audio/audio-manifest.json',
    vfxManifest: 'vfx/vfx-manifest.json',
    vfxLayout: 'vfx/<id>/<id>.vfx.json',
  }
}

export async function loadPublishedAssetCatalog(
  options: LoadAssetCatalogOptions = {},
): Promise<PublishedAssetCatalog> {
  const baseUrl = (options.baseUrl ?? 'assets').replace(/\/+$/, '')
  const fetchFn =
    options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
  if (options.skipFetch || !fetchFn) {
    return createEmptyAssetCatalog()
  }

  try {
    const response = await fetchFn(`${baseUrl}/asset-catalog.json`)
    if (!response.ok) {
      return createEmptyAssetCatalog()
    }
    const raw: unknown = await response.json()
    const parsed = assetCatalogSchema.safeParse(raw)
    if (!parsed.success) {
      return createEmptyAssetCatalog()
    }
    return {
      loaded: true,
      spritePacks: new Set(parsed.data.spritePacks),
      vfxPacks: new Set(parsed.data.vfxPacks),
      maps: new Set(parsed.data.maps),
      audioManifest: parsed.data.audioManifest,
      vfxManifest: parsed.data.vfxManifest,
      vfxLayout: parsed.data.vfxLayout,
    }
  } catch {
    return createEmptyAssetCatalog()
  }
}
