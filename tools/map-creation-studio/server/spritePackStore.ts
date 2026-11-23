// Disk loader for exported Wuxia Level B sprite packs served to MCS Runtime preview.
// Layout per pack (<spritePacksRoot>/<packId>/):
//   manifest.json
//   sheets/<action>_<dir>_*.png
// Node-only module: never imported by browser bundle (enforced by mcsImportBoundary.test.ts).

import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import {
  isSafeRelativeAssetPath,
  summarizeSpritePack,
  validateWuxiaSpritePackManifest,
  WUXIA_SPRITE_PACK_ID_PATTERN,
  type WuxiaSpritePackManifest,
  type WuxiaSpritePackSummary,
} from '../src/domain/wuxiaSpritePack'

export class SpritePackStoreError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'SpritePackStoreError'
  }
}

export function assertValidSpritePackId(packId: string): void {
  if (!WUXIA_SPRITE_PACK_ID_PATTERN.test(packId)) {
    throw new SpritePackStoreError(
      400,
      'INVALID_SPRITE_PACK_ID',
      `Invalid sprite packId '${packId}'. Must match ${WUXIA_SPRITE_PACK_ID_PATTERN.source}`,
    )
  }
}

function resolvePackDir(packsRoot: string, packId: string): string {
  assertValidSpritePackId(packId)
  if (!existsSync(packsRoot)) {
    throw new SpritePackStoreError(404, 'SPRITE_PACK_NOT_FOUND', `Sprite pack '${packId}' not found`)
  }
  const rootResolved = realpathSync(packsRoot)
  const candidate = resolve(rootResolved, packId)
  if (!existsSync(candidate) || !statSync(candidate).isDirectory()) {
    throw new SpritePackStoreError(404, 'SPRITE_PACK_NOT_FOUND', `Sprite pack '${packId}' not found`)
  }
  const packReal = realpathSync(candidate)
  if (!packReal.startsWith(`${rootResolved}${sep}`)) {
    throw new SpritePackStoreError(400, 'INVALID_SPRITE_PACK_PATH', 'Sprite pack resolves outside packs root')
  }
  return packReal
}

export function loadSpritePackManifest(packsRoot: string, packId: string): WuxiaSpritePackManifest {
  const packDir = resolvePackDir(packsRoot, packId)
  const manifestPath = join(packDir, 'manifest.json')
  if (!existsSync(manifestPath) || !statSync(manifestPath).isFile()) {
    throw new SpritePackStoreError(404, 'SPRITE_MANIFEST_NOT_FOUND', `Missing manifest.json for '${packId}'`)
  }
  let rawJson: unknown
  try {
    rawJson = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown
  } catch {
    throw new SpritePackStoreError(422, 'MALFORMED_SPRITE_MANIFEST', `Malformed JSON in ${manifestPath}`)
  }
  try {
    const manifest = validateWuxiaSpritePackManifest(rawJson)
    if (manifest.packId !== packId) {
      throw new SpritePackStoreError(
        422,
        'SPRITE_PACK_ID_MISMATCH',
        `Manifest packId '${manifest.packId}' does not match directory '${packId}'`,
      )
    }
    return manifest
  } catch (error: unknown) {
    if (error instanceof SpritePackStoreError) throw error
    const message = error instanceof Error ? error.message : 'Invalid sprite pack manifest'
    throw new SpritePackStoreError(422, 'INVALID_SPRITE_MANIFEST', message)
  }
}

export function listSpritePacks(packsRoot: string): readonly WuxiaSpritePackSummary[] {
  if (!existsSync(packsRoot)) return []
  const summaries: WuxiaSpritePackSummary[] = []
  for (const entry of readdirSync(packsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !WUXIA_SPRITE_PACK_ID_PATTERN.test(entry.name)) continue
    const manifestPath = join(packsRoot, entry.name, 'manifest.json')
    if (!existsSync(manifestPath)) continue
    try {
      const manifest = loadSpritePackManifest(packsRoot, entry.name)
      summaries.push(summarizeSpritePack(manifest))
    } catch {
      // Skip malformed external sprite pack folders so healthy packs remain selectable.
    }
  }
  return summaries.sort((a, b) => a.packId.localeCompare(b.packId))
}

export function resolveSpritePackAssetPath(packsRoot: string, packId: string, relAssetPath: string): string {
  assertValidSpritePackId(packId)
  if (!isSafeRelativeAssetPath(relAssetPath)) {
    throw new SpritePackStoreError(
      400,
      'INVALID_SPRITE_ASSET_PATH',
      `Invalid relative PNG asset path '${relAssetPath}'`,
    )
  }
  const packReal = resolvePackDir(packsRoot, packId)
  const candidate = resolve(packReal, ...relAssetPath.split('/'))
  if (!existsSync(candidate) || !statSync(candidate).isFile()) {
    throw new SpritePackStoreError(404, 'SPRITE_ASSET_NOT_FOUND', `Sprite asset '${relAssetPath}' not found`)
  }
  const realAsset = realpathSync(candidate)
  if (!realAsset.startsWith(`${packReal}${sep}`)) {
    throw new SpritePackStoreError(400, 'INVALID_SPRITE_ASSET_PATH', 'Sprite asset resolves outside pack root')
  }
  return realAsset
}
