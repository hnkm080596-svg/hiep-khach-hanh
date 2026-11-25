// Validates HD-2D pixel FX flipbooks, 7 wildlife cutouts, and 7 legacy/fallback sprite packs.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { hd2dFxManifestSchema, hd2dSpritePackSchema } from '@/game/ws3d/ws3dSchema'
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
