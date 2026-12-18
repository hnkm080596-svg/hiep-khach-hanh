// Validates all published sprite, audio, VFX, arena, and 14-zone WS 3D catalog manifests under public/assets/**.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AUDIO_CATEGORIES, wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import { listAllTravelZones } from '@/data/world/giaHungTownCatalog'
import {
  resolveSpriteLayerSources,
  validateWuxiaSpritePackManifest,
  WUXIA_HIDPI_CELL_SIZE,
  WUXIA_LEVEL_B_CELL_SIZE,
  WUXIA_LEVEL_B_FOOT_PIVOT,
} from '@/presentation/assets/wuxiaSpritePack'
import { assertSafeRelativePathString, hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

interface CoreWorldMapSpec {
  readonly slug: string
  readonly zoneId: string
  readonly width: number
  readonly height: number
}

const CORE_WS3D_WORLD_MAPS: readonly CoreWorldMapSpec[] = [
  { slug: 'thanh_phong_thon', zoneId: 'zone_starter_courtyard', width: 4324, height: 1939 },
  { slug: 'town_gia_hung', zoneId: 'town_gia_hung', width: 4416, height: 1760 },
  { slug: 'road_so_cap_giang_nam', zoneId: 'road_so_cap_giang_nam', width: 4784, height: 1939 },
  { slug: 'foot_thieu_lam', zoneId: 'foot_thieu_lam', width: 3128, height: 1654 },
  { slug: 'sect_tung_son_thieu_lam', zoneId: 'sect_tung_son_thieu_lam', width: 5336, height: 2738 },
  { slug: 'foot_vo_dang', zoneId: 'foot_vo_dang', width: 3128, height: 1654 },
  { slug: 'sect_vo_dang', zoneId: 'sect_vo_dang', width: 5428, height: 2795 },
  { slug: 'sect_cai_bang', zoneId: 'sect_cai_bang', width: 4324, height: 2053 },
  { slug: 'town_lac_duong', zoneId: 'town_lac_duong', width: 4784, height: 2282 },
  { slug: 'road_hiem_dia_tay_nam', zoneId: 'road_hiem_dia_tay_nam', width: 4968, height: 1996 },
  { slug: 'sect_dao_hoa_dao', zoneId: 'sect_dao_hoa_dao', width: 4416, height: 2168 },
  { slug: 'town_hac_thuy', zoneId: 'town_hac_thuy', width: 4416, height: 2168 },
  { slug: 'sect_ngu_doc', zoneId: 'sect_ngu_doc', width: 4508, height: 2168 },
  { slug: 'tieu_vien_gia_vien', zoneId: 'tieu_vien_gia_vien', width: 4416, height: 2736 },
  { slug: 'vo_luong_son', zoneId: 'vo_luong_son', width: 5796, height: 2795 },
  { slug: 'dong_phu_vo_luong_son', zoneId: 'dong_phu_vo_luong_son', width: 3864, height: 2624 },
  { slug: 'dao_hiep_khach', zoneId: 'dao_hiep_khach', width: 5796, height: 2795 },
]

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = Buffer.allocUnsafe(24)
  const fd = fs.openSync(filePath, 'r')
  let bytesRead = 0
  try {
    while (bytesRead < 24) {
      const n = fs.readSync(fd, buf, bytesRead, 24 - bytesRead, bytesRead)
      if (n <= 0) break
      bytesRead += n
    }
  } finally {
    fs.closeSync(fd)
  }
  if (bytesRead < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`Invalid PNG header at ${filePath}`)
  }
  const chunkType = buf.subarray(12, 16).toString('ascii')
  if (chunkType !== 'IHDR') {
    throw new Error(`Missing PNG IHDR chunk at ${filePath}`)
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  }
}

function findManifestFiles(dirPath: string, filename: string): string[] {
  if (!fs.existsSync(dirPath)) return []
  const out: string[] = []
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      out.push(...findManifestFiles(full, filename))
    } else if (entry.isFile() && entry.name === filename) {
      out.push(full)
    }
  }
  return out.sort()
}

describe('architecture: published asset manifests in public/assets/**', () => {
  it('validates every published sprite pack manifest against Level B and composite-first contracts', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const spritesDir = path.join(PROJECT_ROOT, 'public/assets/sprites')
    const manifestPaths = findManifestFiles(spritesDir, 'manifest.json')
    expect(manifestPaths.length).toBeGreaterThan(0)

    for (const manifestPath of manifestPaths) {
      const packDir = path.dirname(manifestPath)
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown
      const manifest = validateWuxiaSpritePackManifest(raw)
      const isPropPack = manifest.packId.startsWith('prop_')

      if (!isPropPack) {
        const isAllowedCellSize =
          manifest.cellSize === WUXIA_LEVEL_B_CELL_SIZE ||
          manifest.cellSize === WUXIA_HIDPI_CELL_SIZE
        expect(isAllowedCellSize, `${manifest.packId} cellSize ${manifest.cellSize}`).toBe(true)
        if (manifest.cellSize === WUXIA_HIDPI_CELL_SIZE) {
          expect(manifest.displayScale).toBeGreaterThan(0)
          expect(manifest.displayScale).toBeLessThanOrEqual(1)
        }
        expect(manifest.footPivot).toEqual(WUXIA_LEVEL_B_FOOT_PIVOT)
        expect(Object.prototype.hasOwnProperty.call(manifest.actions, 'rest')).toBe(true)
      }

      for (const [actionName, actionDef] of Object.entries(manifest.actions)) {
        for (const [dirName, layerPaths] of Object.entries(actionDef.directions)) {
          if (!layerPaths) continue
          const resolved = resolveSpriteLayerSources(layerPaths)
          expect(resolved.paths.length, `${manifest.packId}/${actionName}/${dirName}`).toBeGreaterThan(0)
          if (layerPaths.composite) {
            expect(resolved.mode).toBe('composite')
            expect(resolved.paths).toEqual([layerPaths.composite])
          }

          const allRelative = [
            ...(layerPaths.composite ? [layerPaths.composite] : []),
            ...(layerPaths.layers?.body ? [layerPaths.layers.body] : []),
            ...(layerPaths.layers?.head ? [layerPaths.layers.head] : []),
            ...(layerPaths.layers?.weapon ? [layerPaths.layers.weapon] : []),
          ]
          for (const rel of allRelative) {
            const imgPath = assertSafeRelativePathString(
              packDir,
              rel,
              `${manifest.packId}.${actionName}.${dirName}`,
            )
            if (!checkBinaries) continue
            expect(fs.existsSync(imgPath), `Missing PNG ${imgPath}`).toBe(true)
            const dims = readPngDimensions(imgPath)
            expect(dims.width % manifest.cellSize, `${imgPath} width multiple`).toBe(0)
            expect(dims.height % manifest.cellSize, `${imgPath} height multiple`).toBe(0)
            expect(dims.width, `${imgPath} max width`).toBeLessThanOrEqual(4096)
            expect(dims.height, `${imgPath} max height`).toBeLessThanOrEqual(4096)
            const cols = dims.width / manifest.cellSize
            const rows = dims.height / manifest.cellSize
            expect(cols * rows, `${imgPath} capacity`).toBeGreaterThanOrEqual(actionDef.frameCount)
            expect(cols * (rows - 1), `${imgPath} tight rows`).toBeLessThan(actionDef.frameCount)
          }
        }
      }
    }
  })

  it('validates published audio-manifest.json schema, category counts, and backing WAV files', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const audioDir = path.join(PROJECT_ROOT, 'public/assets/audio')
    const manifestPath = path.join(audioDir, 'audio-manifest.json')
    expect(fs.existsSync(manifestPath)).toBe(true)

    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown
    const parsed = wuxiaAudioManifestM1Schema.safeParse(raw)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const manifest = parsed.data
    const seenIds = new Set<string>()
    const countedByCategory: Record<string, number> = {}
    for (const cat of AUDIO_CATEGORIES) countedByCategory[cat] = 0

    for (const entry of manifest.entries) {
      expect(seenIds.has(entry.id), `Duplicate audio entry id: ${entry.id}`).toBe(false)
      seenIds.add(entry.id)
      countedByCategory[entry.category] = (countedByCategory[entry.category] ?? 0) + 1
      expect(entry.file.toLowerCase().endsWith(`.${entry.format}`)).toBe(true)

      const filePath = assertSafeRelativePathString(audioDir, entry.file, `audio.${entry.id}`)
      if (!checkBinaries) continue
      expect(fs.existsSync(filePath), `Missing audio file ${filePath}`).toBe(true)
      const stat = fs.statSync(filePath)
      expect(stat.size).toBe(entry.bytes)

      if (entry.format === 'wav') {
        const header = fs.readFileSync(filePath).subarray(0, 12)
        expect(header.subarray(0, 4).toString('ascii')).toBe('RIFF')
        expect(header.subarray(8, 12).toString('ascii')).toBe('WAVE')
      }
    }

    for (const cat of AUDIO_CATEGORIES) {
      expect(manifest.categories[cat]).toBe(countedByCategory[cat])
    }
  })

  it('validates any published VFX flipbook manifests under public/assets/vfx/**', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const vfxDir = path.join(PROJECT_ROOT, 'public/assets/vfx')
    if (!fs.existsSync(vfxDir)) return

    const vfxJsonFiles = fs
      .readdirSync(vfxDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.vfx.json'))

    for (const entry of vfxJsonFiles) {
      const fullPath = path.join(entry.parentPath, entry.name)
      const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
        schemaVersion?: string
        vfxId?: string
        sheet?: string
        frameWidth?: number
        frameHeight?: number
        frameCount?: number
        fps?: number
      }
      expect(raw.schemaVersion).toBe('1.0.0-wuxia-vfx')
      expect(typeof raw.vfxId).toBe('string')
      expect(typeof raw.sheet).toBe('string')
      expect(raw.fps).toBeGreaterThan(0)
      expect(raw.frameCount).toBeGreaterThan(0)
      expect(raw.frameWidth).toBeGreaterThan(0)
      expect(raw.frameHeight).toBeGreaterThan(0)

      const sheetPath = assertSafeRelativePathString(
        path.dirname(fullPath),
        raw.sheet!,
        `vfx.${raw.vfxId ?? entry.name}.sheet`,
      )
      if (!checkBinaries) continue
      expect(fs.existsSync(sheetPath), `Missing VFX sheet ${sheetPath}`).toBe(true)
      const dims = readPngDimensions(sheetPath)
      expect(dims.height).toBe(raw.frameHeight)
      expect(dims.width).toBe(raw.frameWidth! * raw.frameCount!)
    }
  })

  it('validates clean 16-zone WS 3D catalog, compiled bundles, and zero legacy 2D world folders', () => {
    const catalogPath = path.join(PROJECT_ROOT, 'public/assets/asset-catalog.json')
    expect(fs.existsSync(catalogPath), 'Missing public/assets/asset-catalog.json').toBe(true)
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
      schemaVersion?: string
      spritePacks?: string[]
      maps?: string[]
    }
    expect(catalog.schemaVersion).toBe('1.0.0-wuxia-asset-catalog')
    expect(catalog.spritePacks).toContain('mob_moc_nhan_za001')
    expect(catalog.spritePacks).not.toContain('mob_dong_nhan_za001')
    expect(fs.existsSync(path.join(PROJECT_ROOT, 'public/assets/sprites/mob_moc_nhan_za001/manifest.json'))).toBe(true)
    expect(fs.existsSync(path.join(PROJECT_ROOT, 'public/assets/sprites/mob_dong_nhan_za001'))).toBe(false)

    // Legacy public/assets/maps/** must contain ONLY arena_breakthrough_dais (zero legacy Co Long world scenes).
    const legacyMapsDir = path.join(PROJECT_ROOT, 'public/assets/maps')
    const legacyMapEntries = fs
      .readdirSync(legacyMapsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
    expect(legacyMapEntries).toEqual(['arena_breakthrough_dais'])

    const expectedCatalogMaps = [...CORE_WS3D_WORLD_MAPS.map((m) => m.slug), 'arena_breakthrough_dais']
    expect(catalog.maps).toEqual(expectedCatalogMaps)

    const liveZones = listAllTravelZones()
    expect(liveZones).toHaveLength(CORE_WS3D_WORLD_MAPS.length)
    for (const zone of liveZones) {
      const slug = zone.id === 'zone_starter_courtyard' ? 'thanh_phong_thon' : zone.id
      expect(catalog.maps, `Missing ${slug} in public/assets/asset-catalog.json maps`).toContain(slug)
    }

    for (const spec of CORE_WS3D_WORLD_MAPS) {
      const scenePath = path.join(PROJECT_ROOT, 'public/assets/ws3d/maps', spec.slug, 'scene3d.json')
      expect(fs.existsSync(scenePath), `Missing ws3d scene3d.json for ${spec.slug}`).toBe(true)

      const bundlePath = path.join(PROJECT_ROOT, `src/data/maps/${spec.slug}.bundle.json`)
      expect(fs.existsSync(bundlePath), `Missing compiled bundle for ${spec.slug}`).toBe(true)
      const bundleRaw = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as {
        schemaVersion?: string
        compileReport?: { ok?: boolean; errors?: unknown[]; walkHash?: string }
      }
      expect(bundleRaw.schemaVersion).toBe('1.0.0-mcs')
      expect(bundleRaw.compileReport?.ok).toBe(true)
      expect(bundleRaw.compileReport?.errors).toEqual([])
      expect(typeof bundleRaw.compileReport?.walkHash).toBe('string')
      expect(bundleRaw.compileReport!.walkHash!.length).toBeGreaterThanOrEqual(16)

      const adapted = adaptMcsCompiledBundle(bundleRaw)
      expect(adapted.sceneId).toBe(spec.slug)
      expect(adapted.zoneWidth).toBe(spec.width)
      expect(adapted.zoneHeight).toBe(spec.height)
      expect(adapted.groundManifestParts.walkableSurfaces.length).toBeGreaterThan(0)
    }
  })

  it('validates published arena_breakthrough_dais manifest, 1000x800 ground.png, and catalog entry', () => {
    const catalog = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'public/assets/asset-catalog.json'), 'utf8'),
    ) as { maps?: string[] }
    expect(catalog.maps).toContain('arena_breakthrough_dais')

    const arenaDir = path.join(PROJECT_ROOT, 'public/assets/maps/arena_breakthrough_dais')
    const manifestPath = path.join(arenaDir, 'manifest.json')
    expect(fs.existsSync(manifestPath)).toBe(true)

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      schemaVersion?: string
      zoneId?: string
      slug?: string
      width?: number
      height?: number
      groundUrl?: string
      occluders?: unknown
    }
    expect(manifest.schemaVersion).toBe('1.0.0-wuxia-map')
    expect(manifest.zoneId).toBe('arena_breakthrough_dais')
    expect(manifest.slug).toBe('arena_breakthrough_dais')
    expect(manifest.width).toBe(1000)
    expect(manifest.height).toBe(800)
    expect(manifest.groundUrl).toBe('maps/arena_breakthrough_dais/ground.png')
    expect(Array.isArray(manifest.occluders)).toBe(true)

    const groundPath = assertSafeRelativePathString(
      path.join(PROJECT_ROOT, 'public/assets'),
      manifest.groundUrl!,
      'arena_breakthrough_dais.groundUrl',
    )
    if (hasSyncedBinaryAssets()) {
      expect(fs.existsSync(groundPath)).toBe(true)
      expect(readPngDimensions(groundPath)).toEqual({ width: 1000, height: 800 })
    }
  })

  it('validates boss_tam_ma_tong_su Style A HiDPI LINEAR manifest and asset-catalog entry', () => {
    const manifestPath = path.join(
      PROJECT_ROOT,
      'public/assets/sprites/boss_tam_ma_tong_su/manifest.json',
    )
    expect(fs.existsSync(manifestPath)).toBe(true)
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown
    const manifest = validateWuxiaSpritePackManifest(raw)

    expect(manifest.packId).toBe('boss_tam_ma_tong_su')
    expect(manifest.cellSize).toBe(256)
    expect(manifest.displayScale).toBe(0.5)
    expect(manifest.filterMode).toBe('LINEAR')
    expect(manifest.footPivot).toEqual(WUXIA_LEVEL_B_FOOT_PIVOT)
    expect(Object.prototype.hasOwnProperty.call(manifest.actions, 'rest')).toBe(true)

    const catalog = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'public/assets/asset-catalog.json'), 'utf8'),
    ) as { spritePacks?: string[] }
    expect(catalog.spritePacks).toContain('boss_tam_ma_tong_su')
  })
})
