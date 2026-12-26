// Validates HD-2D pixel FX flipbooks, 7 wildlife cutouts, and 7 legacy/fallback sprite packs.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { hd2dFxManifestSchema, hd2dSpritePackSchema } from '@/game/ws3d/ws3dSchema'
import { DEFAULT_FALLBACK_GRID_BY_ID } from '@/game/ws3d/ws3dVfxPixelFlipbookRegistry'
import { assertSafeRelativePathString, hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

const HD2D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'hd2d')
const EXPECTED_WILDLIFE_FILES = [
  'chicken_1.png',
  'chicken_2.png',
  'rooster.png',
  'crane.png',
  'cat.png',
  'squirrel.png',
  'deer.png',
] as const
const EXPECTED_SPRITE_PACK_IDS = [
  'boss_tam_ma_tong_su',
  'mob_hac_phong_nu',
  'mob_moc_nhan_za001',
  'mob_son_tac_bc003',
  'prop_tieu_xa',
  'vo_mon_nam_ba026',
  'vo_mon_nu_dd001',
] as const

function readJsonFile(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown
}

function assertSafeRelativeAssetFile(
  baseDir: string,
  relPath: string,
  context: string,
  checkBinaries: boolean,
): void {
  const resolvedTarget = assertSafeRelativePathString(baseDir, relPath, context)
  if (checkBinaries) {
    expect(fs.existsSync(resolvedTarget), `${context}: missing file ${relPath}`).toBe(true)
    expect(fs.statSync(resolvedTarget).size, `${context}: empty file ${relPath}`).toBeGreaterThan(0)
  }
}

describe('architecture: HD-2D FX, wildlife cutouts, sprite packs, and zero legacy 2D maps', () => {
  it('ensures legacy public/assets/hd2d/maps directory is deleted', () => {
    expect(fs.existsSync(path.join(HD2D_ROOT, 'maps'))).toBe(false)
  })

  it('validates fx-manifest.json and all referenced WebP effect sheets', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const fxDir = path.join(HD2D_ROOT, 'fx')
    const manifestPath = path.join(fxDir, 'fx-manifest.json')
    expect(fs.existsSync(manifestPath), 'Missing public/assets/hd2d/fx/fx-manifest.json').toBe(true)

    const parsed = hd2dFxManifestSchema.safeParse(readJsonFile(manifestPath))
    expect(parsed.success, `FX schema failed: ${parsed.success ? '' : parsed.error.message}`).toBe(true)
    if (!parsed.success) return

    const fxManifest = parsed.data
    expect(fxManifest.schemaVersion).toBe('1.0.0-hd2d-fx')
    expect(fxManifest.effects).toHaveLength(fxManifest.count)
    for (const effect of fxManifest.effects) {
      expect(effect.sheet.toLowerCase().endsWith('.webp'), `Expected .webp sheet for ${effect.id}`).toBe(true)
      assertSafeRelativeAssetFile(fxDir, effect.sheet, `fx.${effect.id}.sheet`, checkBinaries)
      expect(effect.frameWidth * effect.cols, effect.id).toBe(effect.imageWidth)
      expect(effect.frameHeight * effect.rows, effect.id).toBe(effect.imageHeight)
      if (checkBinaries) {
        expect(effect.bytes, effect.id).toBe(fs.statSync(path.join(fxDir, effect.sheet)).size)
      }
    }

    // Verify all 21 Phase 2 Giang Ho combat HD-2D sheets are registered cleanly under hd2d/fx/ (16 FPS, exact loop flags).
    const fxById = new Map(fxManifest.effects.map((e) => [e.id, e]))
    const expectedPhase2LoopIds = new Set([
      'combat/gh-truy-hon-dart',
      'combat/gh-man-thien-dart',
      'combat/gh-bao-vu-needle',
      'combat/gh-huyen-am-wave',
      'combat/gh-that-luat-crescent',
    ])
    const expectedPhase2Ids = [
      'combat/gh-ngu-phong-slash', 'combat/gh-ngu-phong-impact',
      'combat/gh-cuong-phong-flurry', 'combat/gh-cuong-phong-bleed',
      'combat/gh-truy-hon-dart', 'combat/gh-truy-hon-hit',
      'combat/gh-man-thien-dart', 'combat/gh-man-thien-hit',
      'combat/gh-bao-vu-needle', 'combat/gh-bao-vu-hit',
      'combat/gh-toai-mach-burst', 'combat/gh-toai-mach-spire',
      'combat/gh-huyen-am-wave', 'combat/gh-huyen-am-splash', 'combat/gh-huyen-am-hit',
      'combat/gh-that-luat-crescent', 'combat/gh-that-luat-hit',
      'combat/gh-bich-hai-tide', 'combat/gh-bich-hai-echo',
      'combat/gh-bich-hai-blossom-tide', 'combat/gh-bich-hai-blossom-crest',
    ] as const
    for (const id of expectedPhase2Ids) {
      const entry = fxById.get(id)
      expect(entry, `Missing Phase 2 fx-manifest entry ${id}`).toBeDefined()
      expect(entry!.fps).toBe(16)
      expect(entry!.loop).toBe(expectedPhase2LoopIds.has(id))
    }

    // Verify all 7 Wave 2A Basic + Than Phap HD-2D sheets are registered cleanly (16 FPS, loop only for Cuu Cung Do) + fallback grid parity.
    const expectedWave2AIds = [
      'combat/basic-con-sweep',
      'combat/basic-con-shockring',
      'combat/tp-kim-nhan-feather-burst',
      'combat/tp-nhat-vi-water-ripple',
      'combat/tp-nhat-vi-water-splash',
      'combat/tp-the-van-cloud-pad',
      'combat/tp-lang-ba-cuu-cung',
    ] as const
    for (const id of expectedWave2AIds) {
      const entry = fxById.get(id)
      expect(entry, `Missing Wave 2A fx-manifest entry ${id}`).toBeDefined()
      expect(entry!.fps).toBe(16)
      expect(entry!.loop).toBe(id === 'combat/tp-lang-ba-cuu-cung')
      const fallback = DEFAULT_FALLBACK_GRID_BY_ID[id]
      expect(fallback, `Missing DEFAULT_FALLBACK_GRID_BY_ID entry ${id}`).toBeDefined()
      expect(fallback!.sheet).toBe(entry!.sheet)
      expect(fallback!.frameCount).toBe(entry!.frameCount)
      expect(fallback!.fps).toBe(entry!.fps)
    }

    // Verify Wave 2B Giang Ho 5-skill upgrade new + upgraded HD-2D sheets (16 FPS, exact loop flags & geometry) + fallback grid parity.
    const expectedWave2BSpecs = [
      { id: 'combat/gh-ngu-phong-slash', loop: false, w: 120, h: 104, pivot: [60, 88] },
      { id: 'combat/gh-huyen-am-wave', loop: true, w: 84, h: 48, pivot: [42, 24] },
      { id: 'combat/gh-that-luat-crescent', loop: true, w: 96, h: 52, pivot: [48, 26] },
      { id: 'combat/gh-bao-vu-orb', loop: true, w: 72, h: 72, pivot: [36, 36] },
      { id: 'combat/gh-bich-hai-wave-crash', loop: false, w: 184, h: 168, pivot: [92, 146] },
    ] as const
    for (const spec of expectedWave2BSpecs) {
      const entry = fxById.get(spec.id)
      expect(entry, `Missing Wave 2B fx-manifest entry ${spec.id}`).toBeDefined()
      expect(entry!.fps).toBe(16)
      expect(entry!.loop).toBe(spec.loop)
      expect(entry!.frameWidth).toBe(spec.w)
      expect(entry!.frameHeight).toBe(spec.h)
      expect(entry!.pivot).toEqual(spec.pivot)
      const fallback = DEFAULT_FALLBACK_GRID_BY_ID[spec.id]
      expect(fallback, `Missing DEFAULT_FALLBACK_GRID_BY_ID entry ${spec.id}`).toBeDefined()
      expect(fallback!.sheet).toBe(entry!.sheet)
      expect(fallback!.frameCount).toBe(entry!.frameCount)
      expect(fallback!.fps).toBe(entry!.fps)
    }
  })

  it('validates all 7 wildlife cutouts and all 7 HD-2D sprite pack manifests', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const wildlifeDir = path.join(HD2D_ROOT, 'wildlife')
    for (const fileName of EXPECTED_WILDLIFE_FILES) {
      assertSafeRelativeAssetFile(wildlifeDir, fileName, `wildlife.${fileName}`, checkBinaries)
    }

    const spritesDir = path.join(HD2D_ROOT, 'sprites')
    const discoveredPacks = fs
      .readdirSync(spritesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(discoveredPacks).toEqual([...EXPECTED_SPRITE_PACK_IDS].sort())

    for (const packId of discoveredPacks) {
      const packDir = path.join(spritesDir, packId)
      const manifestPath = path.join(packDir, 'manifest.json')
      expect(fs.existsSync(manifestPath), `Missing manifest.json for sprite pack ${packId}`).toBe(true)

      const parsed = hd2dSpritePackSchema.safeParse(readJsonFile(manifestPath))
      expect(parsed.success, `Sprite schema failed for ${packId}: ${parsed.success ? '' : parsed.error.message}`).toBe(true)
      if (!parsed.success) continue

      expect(parsed.data.packId).toBe(packId)
      for (const [actionName, actionDef] of Object.entries(parsed.data.actions)) {
        for (const [dirName, dirEntry] of Object.entries(actionDef.directions)) {
          if (dirEntry.composite) {
            assertSafeRelativeAssetFile(
              packDir,
              dirEntry.composite,
              `${packId}.${actionName}.${dirName}.composite`,
              checkBinaries,
            )
          }
          if (dirEntry.layers?.body) {
            assertSafeRelativeAssetFile(
              packDir,
              dirEntry.layers.body,
              `${packId}.${actionName}.${dirName}.layers.body`,
              checkBinaries,
            )
          }
          if (dirEntry.layers?.head) {
            assertSafeRelativeAssetFile(
              packDir,
              dirEntry.layers.head,
              `${packId}.${actionName}.${dirName}.layers.head`,
              checkBinaries,
            )
          }
          if (dirEntry.layers?.weapon) {
            assertSafeRelativeAssetFile(
              packDir,
              dirEntry.layers.weapon,
              `${packId}.${actionName}.${dirName}.layers.weapon`,
              checkBinaries,
            )
          }
        }
      }
    }
  })
})
