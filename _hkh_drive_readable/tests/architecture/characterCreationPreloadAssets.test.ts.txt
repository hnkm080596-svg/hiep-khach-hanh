// Architecture parity check ensuring every Scene 01B Character Creation preloaded 2D image, web font, and Rig2D bust exists on disk.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CHARACTER_PREVIEW_ACTOR_PACK_IDS,
  CHARACTER_PREVIEW_ANIM_PACKS,
} from '@/game/ws3d/ws3dCharacterPreviewPreload'
import {
  deriveRig2dAtlasPath,
  parseRig2dActorPart,
  parseRig2dManifest,
  parseRig2dModularPart,
  parseRig2dSheetPart,
} from '@/game/ws3d/ws3dRig2dLoader'
import { RIG2D_BUST_RES_PX } from '@/game/ws3d/ws3dRig2dMath'
import {
  listCharacterCreationFontSpecs,
  listCharacterCreationImageUrls,
} from '@/presentation/assets/characterCreationPreload'
import { assertSafeRelativePathString, hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public')
const PAPER_CSS_PATH = path.join(PROJECT_ROOT, 'src', 'assets', 'wuxia-paper.css')

interface ParsedFontFace {
  readonly family: string
  readonly minWeight: number
  readonly maxWeight: number
  readonly url: string
}

function parseFontFaces(css: string): ParsedFontFace[] {
  const blocks = css.match(/@font-face\s*\{[^}]+\}/g) ?? []
  const parsed: ParsedFontFace[] = []
  for (const block of blocks) {
    const family = block.match(/font-family:\s*['"]([^'"]+)['"]/)?.[1]
    const weightMatch = block.match(/font-weight:\s*(\d+)(?:\s+(\d+))?/)
    const url = block.match(/url\(\s*['"]([^'"]+)['"]\s*\)/)?.[1]
    if (!family || !weightMatch || !url) continue
    const minWeight = Number(weightMatch[1])
    const maxWeight = Number(weightMatch[2] ?? weightMatch[1])
    parsed.push({ family, minWeight, maxWeight, url })
  }
  return parsed
}

describe('architecture: character creation preload asset parity', () => {
  it('ensures every preloaded Character Creation 2D artwork and thumbnail exists under public/', () => {
    const urls = listCharacterCreationImageUrls()
    expect(urls.length).toBeGreaterThanOrEqual(40)
    const driveOnlyBinaryExtRe = /\.(?:png|webp|gif|mp4|glb|bin|wav|mp3|ogg|fbx)$/i
    const hasBinaries = hasSyncedBinaryAssets()
    const missing: string[] = []
    for (const url of urls) {
      const rel = url.replace(/^\/+/, '')
      const diskPath = assertSafeRelativePathString(PUBLIC_DIR, rel, `creationPreload:${url}`)
      if (!hasBinaries && driveOnlyBinaryExtRe.test(rel)) continue
      if (!fs.existsSync(diskPath)) missing.push(url)
    }
    expect(missing).toEqual([])
  })

  it('ensures every preloaded Character Creation web font spec matches a @font-face in wuxia-paper.css and exists under public/', () => {
    const css = fs.readFileSync(PAPER_CSS_PATH, 'utf8')
    const faces = parseFontFaces(css)
    const specs = listCharacterCreationFontSpecs()
    expect(specs.length).toBeGreaterThanOrEqual(3)

    for (const spec of specs) {
      const match = spec.match(/^(\d+)\s+\d+px\s+"([^"]+)"$/)
      expect(match, `Invalid preload font spec: ${spec}`).not.toBeNull()
      const weight = Number(match![1])
      const family = match![2]!
      const face = faces.find(
        (entry) => entry.family === family && weight >= entry.minWeight && weight <= entry.maxWeight,
      )
      expect(face, `Missing @font-face in wuxia-paper.css for ${spec}`).toBeDefined()
      const diskPath = path.join(PUBLIC_DIR, face!.url.replace(/^\/+/, ''))
      expect(fs.existsSync(diskPath), `Missing font asset on disk: ${face!.url}`).toBe(true)
    }
  })

  it('ensures every preloaded Character Creation Rig2D bust manifest, part descriptor, bank, and atlas exists under public/', () => {
    const rig2dDir = path.join(PUBLIC_DIR, 'assets', 'ws3d', 'rig2d')
    const manifestPath = path.join(rig2dDir, 'manifest.json')
    expect(fs.existsSync(manifestPath), `Missing Rig2D manifest: ${manifestPath}`).toBe(true)
    const manifest = parseRig2dManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown)
    expect(manifest).not.toBeNull()
    if (!manifest) return

    expect(manifest.bustResPx).toBe(RIG2D_BUST_RES_PX)
    for (const actorId of CHARACTER_PREVIEW_ACTOR_PACK_IDS) {
      const entry = manifest.actors[actorId]
      expect(entry, `Missing preview actor entry in manifest.actors: ${actorId}`).toBeDefined()
      if (entry?.kind === 'sheet') {
        const sheetPath = assertSafeRelativePathString(rig2dDir, entry.sheet, `sheet.${actorId}`)
        expect(fs.existsSync(sheetPath), `Missing sheet descriptor JSON: ${sheetPath}`).toBe(true)
        const parsed = parseRig2dSheetPart(JSON.parse(fs.readFileSync(sheetPath, 'utf8')) as unknown)
        expect(parsed?.id).toBe(actorId)
        expect(parsed?.clips.idle).toBeDefined()
        if (hasSyncedBinaryAssets() && parsed) {
          for (const page of parsed.pages) {
            const pagePath = assertSafeRelativePathString(rig2dDir, page.image, `sheet.${actorId}.page`)
            expect(fs.existsSync(pagePath), `Missing sheet PNG atlas: ${pagePath}`).toBe(true)
          }
        }
      } else {
        const bustMeta = manifest.busts[actorId]
        expect(bustMeta?.kind).toBe('actor')
        expect(bustMeta?.resPx).toBe(manifest.bustResPx)
        const partPath = assertSafeRelativePathString(rig2dDir, bustMeta!.part, `bust.${actorId}.part`)
        expect(fs.existsSync(partPath), `Missing bust part JSON: ${partPath}`).toBe(true)
        const parsed = parseRig2dActorPart(JSON.parse(fs.readFileSync(partPath, 'utf8')) as unknown)
        expect(parsed?.resPx).toBe(manifest.bustResPx)
      }
    }

    const bustModularEntries = Object.entries(manifest.busts).filter(([, m]) => m.kind !== 'actor')
    expect(bustModularEntries.length).toBeGreaterThanOrEqual(20)
    for (const [id, meta] of bustModularEntries) {
      const partPath = assertSafeRelativePathString(rig2dDir, meta.part, `bust.${id}.part`)
      expect(fs.existsSync(partPath), `Missing bust modular JSON: ${partPath}`).toBe(true)
      const parsed = parseRig2dModularPart(JSON.parse(fs.readFileSync(partPath, 'utf8')) as unknown)
      expect(parsed?.id).toBe(id)
    }

    if (hasSyncedBinaryAssets()) {
      for (const relBank of CHARACTER_PREVIEW_ANIM_PACKS) {
        const bankPath = assertSafeRelativePathString(rig2dDir, relBank, `bust.bank.${relBank}`)
        expect(fs.existsSync(bankPath), `Missing bust binary bank: ${bankPath}`).toBe(true)
      }
      for (const [id, meta] of Object.entries(manifest.busts)) {
        const atlasRel = meta.atlas ?? deriveRig2dAtlasPath(meta.part, true)
        const atlasPath = assertSafeRelativePathString(rig2dDir, atlasRel, `bust.${id}.atlas`)
        expect(fs.existsSync(atlasPath), `Missing bust PNG atlas: ${atlasPath}`).toBe(true)
      }
    }
  })
})
