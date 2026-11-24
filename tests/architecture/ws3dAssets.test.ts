// Validates all 11 WS 3D v2 scene3d.json maps, decoupled Skin-Slot PNGs, modular GLBs, 5 actor rigs, and 15 FX WebPs.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { ws3dActorsManifestSchema } from '@/game/ws3d/ws3dCelActorRenderer'
import { ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { NPC_ARCHETYPE_PACK_IDS, NPC_VISUAL_PACK_MAP, resolveNpcActorPackId } from '@/game/ws3d/ws3dNpcVisualCatalog'
import { PROTO_ZONE_CATALOG, resolveProtoSharedAssetDir } from '@/game/ws3d/ws3dProtoCatalog'
import { ws3dWutongSceneSchema } from '@/game/ws3d/ws3dProtoSchema'
import { WS3D_SCENE_CATEGORIES, ws3dSceneManifestSchema } from '@/game/ws3d/ws3dSchema'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { PROJECT_ROOT } from './helpers/scanFiles'

const WS3D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d')
const FX_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'hd2d', 'fx')
const GLB_MAGIC_HEX = '676c5446' // "glTF"
const PNG_MAGIC_HEX = '89504e47' // PNG signature

const CORE_SCENE_SLUGS = [
  'thanh_phong_thon',
  'town_gia_hung',
  'road_so_cap_giang_nam',
  'sect_tung_son_thieu_lam',
  'sect_vo_dang',
  'sect_cai_bang',
  'town_lac_duong',
  'road_hiem_dia_tay_nam',
  'sect_dao_hoa_dao',
  'town_hac_thuy',
  'sect_ngu_doc',
] as const

const REQUIRED_SKIN_OPAQUE_FILES = [
  'ground_grass.png',
  'ground_flagstone.png',
  'ground_dirt.png',
  'ground_pebble.png',
  'cliff_wall.png',
  'stair_stone.png',
  'arch_albedo.png',
  'arch_normal.png',
  'arch_emissive.png',
] as const

const REQUIRED_SKIN_FOLIAGE_FILES = [
  'tree_bamboo_a.png',
  'tree_bamboo_b.png',
  'tree_pine_a.png',
  'tree_pine_b.png',
  'tree_peach_a.png',
  'bush_cluster.png',
  'reeds_water.png',
  'wildflowers.png',
  'river_stone_2d.png',
] as const

const REQUIRED_MODULAR_KIT_GLBS = [
  'hall_martial_2f.glb',
  'house_cottage_1f.glb',
  'shop_pavilion.glb',
  'woodpile_shed.glb',
  'village_gate_arch.glb',
  'bridge_stone_arch.glb',
  'bridge_wood_rustic.glb',
  'courtyard_wall.glb',
  'fence_wood.glb',
  'village_lamp_post.glb',
  'wooden_cart.glb',
  'carrot_garden_bed.glb',
  'well_stone.glb',
  'signpost_wood.glb',
  'bandit_camp_tent.glb',
  'bandit_palisade.glb',
  'campfire_stone.glb',
] as const

function assertValidGlbFile(filePath: string, maxBytes: number): void {
  expect(fs.existsSync(filePath), `Missing GLB: ${filePath}`).toBe(true)
  const stat = fs.statSync(filePath)
  expect(stat.size, `Empty GLB: ${filePath}`).toBeGreaterThan(100)
  expect(stat.size, `Oversized GLB (${stat.size} B): ${filePath}`).toBeLessThanOrEqual(maxBytes)
  const header = Buffer.alloc(4)
  const fd = fs.openSync(filePath, 'r')
  try {
    fs.readSync(fd, header, 0, 4, 0)
  } finally {
    fs.closeSync(fd)
  }
  expect(header.toString('hex'), `Invalid glTF magic: ${filePath}`).toBe(GLB_MAGIC_HEX)
}

function assertValidPngFile(filePath: string): Buffer {
  expect(fs.existsSync(filePath), `Missing PNG: ${filePath}`).toBe(true)
  const buf = fs.readFileSync(filePath)
  expect(buf.length, `Empty PNG: ${filePath}`).toBeGreaterThan(100)
  expect(buf.subarray(0, 4).toString('hex'), `Invalid PNG signature: ${filePath}`).toBe(PNG_MAGIC_HEX)
  return buf
}

function assertPngTopLeftAlphaZero(filePath: string): void {
  const buf = assertValidPngFile(filePath)
  const colorType = buf[25]
  expect(colorType, `Expected RGBA PNG (colorType 6) for foliage sprite ${filePath}`).toBe(6)
  const idatChunks: Buffer[] = []
  let offset = 8
  while (offset + 12 <= buf.length) {
    const chunkLen = buf.readUInt32BE(offset)
    const chunkType = buf.toString('ascii', offset + 4, offset + 8)
    if (chunkType === 'IDAT') idatChunks.push(buf.subarray(offset + 8, offset + 8 + chunkLen))
    offset += 12 + chunkLen
    if (chunkType === 'IEND') break
  }
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks))
  const alpha00 = inflated[4] ?? 255
  expect(alpha00, `Expected corner(0,0) alpha === 0 for foliage sprite ${filePath}`).toBe(0)
}

function assertWebpHasAlphaChannel(filePath: string): void {
  const buf = fs.readFileSync(filePath)
  expect(buf.subarray(0, 4).toString('ascii'), `Invalid RIFF header: ${filePath}`).toBe('RIFF')
  expect(buf.subarray(8, 12).toString('ascii'), `Invalid WEBP signature: ${filePath}`).toBe('WEBP')
  const tag = buf.subarray(12, 16).toString('ascii')
  if (tag === 'VP8L') {
    expect(buf[20], `Invalid VP8L signature byte: ${filePath}`).toBe(0x2f)
    const bits = buf.readUInt32LE(21)
    expect((bits >>> 28) & 1, `VP8L missing alpha_is_used bit: ${filePath}`).toBe(1)
    return
  }
  expect(tag, `Expected VP8L or VP8X alpha WebP for ${filePath}, got ${tag}`).toBe('VP8X')
  const flags = buf[20]!
  expect((flags & 0x10) !== 0, `VP8X missing alpha flag bit: ${filePath}`).toBe(true)
  let offset = 12
  let hasAlph = false
  while (offset + 8 <= buf.length) {
    const chunkId = buf.subarray(offset, offset + 4).toString('ascii')
    const chunkSize = buf.readUInt32LE(offset + 4)
    if (chunkId === 'ALPH') {
      hasAlph = true
      break
    }
    offset += 8 + chunkSize + (chunkSize & 1)
  }
  expect(hasAlph, `VP8X missing ALPH chunk: ${filePath}`).toBe(true)
}

describe('architecture: WS 3D v2 multi-tier scenes, decoupled skin slots, modular kit GLBs, rigs, and FX WebPs', () => {
  it('validates decoupled jiangnan_starter Skin-Slot PNGs and all 17 ws_modular kit GLBs', () => {
    const skinDir = path.join(WS3D_ROOT, 'skins', 'jiangnan_starter')
    for (const fileName of REQUIRED_SKIN_OPAQUE_FILES) {
      assertValidPngFile(path.join(skinDir, fileName))
    }
    for (const fileName of REQUIRED_SKIN_FOLIAGE_FILES) {
      assertPngTopLeftAlphaZero(path.join(skinDir, fileName))
    }

    const kitDir = path.join(WS3D_ROOT, 'kits', 'ws_modular')
    expect(fs.existsSync(path.join(kitDir, 'kit_manifest.json'))).toBe(true)
    for (const glbName of REQUIRED_MODULAR_KIT_GLBS) {
      assertValidGlbFile(path.join(kitDir, glbName), 2 * 1024 * 1024)
    }
  })

  it('validates all 11 core v2 scene3d.json manifests and every referenced GLB model & 2D foliage sprite', () => {
    for (const slug of CORE_SCENE_SLUGS) {
      const scenePath = path.join(WS3D_ROOT, 'maps', slug, 'scene3d.json')
      expect(fs.existsSync(scenePath), `Missing v2 scene3d.json for ${slug}`).toBe(true)
      const raw = JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown
      const parsed = ws3dSceneManifestSchema.safeParse(raw)
      expect(parsed.success, `${slug} schema error: ${parsed.success ? '' : parsed.error.message}`).toBe(true)
      if (!parsed.success) continue

      const scene = parsed.data
      expect(scene.schemaVersion).toBe('2.0.0-ws3d-scene')
      expect(scene.slug).toBe(slug)
      expect(scene.kitId).toBe('ws_modular')
      expect(scene.elevationRegions.length).toBeGreaterThanOrEqual(1)
      expect(scene.buildings.length).toBeGreaterThanOrEqual(2)
      expect(scene.foliage2d.length).toBeGreaterThanOrEqual(8)

      const kitDir = path.join(WS3D_ROOT, 'kits', scene.kitId)
      const skinDir = path.join(WS3D_ROOT, 'skins', scene.skinTheme)

      const checkedModels = new Set<string>()
      for (const cat of WS3D_SCENE_CATEGORIES) {
        for (const item of scene[cat]) {
          if (checkedModels.has(item.model)) continue
          checkedModels.add(item.model)
          assertValidGlbFile(path.join(kitDir, item.model), 2 * 1024 * 1024)
        }
      }

      const checkedSprites = new Set<string>()
      for (const card of scene.foliage2d) {
        if (checkedSprites.has(card.sprite)) continue
        checkedSprites.add(card.sprite)
        assertValidPngFile(path.join(skinDir, card.sprite))
      }
    }
  })

  it('validates packed Co Long cel-anime actor manifest, all 39 compact GLB rigs, and 59/59 NPC visual mappings', () => {
    const actorsDir = path.join(WS3D_ROOT, 'actors')
    const manifestPath = path.join(actorsDir, 'manifest.json')
    expect(fs.existsSync(manifestPath)).toBe(true)
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown
    const parsed = ws3dActorsManifestSchema.safeParse(raw)
    expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true)
    if (!parsed.success) return

    const coreCombatPacks = [
      'vo_mon_nam_ba026',
      'vo_mon_nu_dd001',
      'mob_moc_nhan_za001',
      'mob_son_tac_bc003',
      'boss_tam_ma_tong_su',
    ]
    expect(Object.keys(parsed.data.packs).length).toBeGreaterThanOrEqual(39)

    for (const packId of coreCombatPacks) {
      const entry = parsed.data.packs[packId]
      expect(entry, `Missing core actor pack ${packId}`).toBeDefined()
      if (!entry) continue
      assertValidGlbFile(path.join(actorsDir, entry.file), 3 * 1024 * 1024)
      expect(entry.clips).toContain('rest')
      for (const forbidden of WUXIA_FORBIDDEN_POSES) {
        expect(entry.clips).not.toContain(forbidden)
      }
    }

    expect(NPC_ARCHETYPE_PACK_IDS).toHaveLength(34)
    for (const packId of NPC_ARCHETYPE_PACK_IDS) {
      const entry = parsed.data.packs[packId]
      expect(entry, `Missing NPC actor pack ${packId}`).toBeDefined()
      if (!entry) continue
      assertValidGlbFile(path.join(actorsDir, entry.file), 3 * 1024 * 1024)
      expect(entry.clips, `${packId} missing idle clip`).toContain('idle')
      expect(entry.clips, `${packId} missing talk clip`).toContain('talk')
      for (const forbidden of WUXIA_FORBIDDEN_POSES) {
        expect(entry.clips).not.toContain(forbidden)
      }
    }

    let totalNpcs = 0
    for (const zoneEntry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      for (const npc of zoneEntry.zoneDef.npcPlacements ?? []) {
        totalNpcs += 1
        const mappedPack = NPC_VISUAL_PACK_MAP[npc.npcId]
        expect(mappedPack, `Missing explicit NPC mapping for ${npc.npcId}`).toBeDefined()
        const resolvedPack = resolveNpcActorPackId(npc.npcId, npc.role)
        expect(parsed.data.packs[resolvedPack], `Manifest missing ${resolvedPack} for ${npc.npcId}`).toBeDefined()
      }
    }
    expect(totalNpcs).toBe(59)
  })

  it('validates all 15 HD-2D FX WebP sprite sheets carry real alpha channels (zero opaque black boxes)', () => {
    const webpFiles = fs.readdirSync(FX_ROOT).filter((name) => name.endsWith('.webp')).sort()
    expect(webpFiles.length).toBeGreaterThanOrEqual(15)
    for (const name of webpFiles) {
      assertWebpHasAlphaChannel(path.join(FX_ROOT, name))
    }
  })

  it('validates all 11 canonical proto zones, heightfields, slot registry, landscapes, and shared pool GLBs', () => {
    const publicRoot = path.join(PROJECT_ROOT, 'public')
    const slotPath = path.join(WS3D_ROOT, 'proto_wutong', 'slot_registry.json')
    expect(fs.existsSync(slotPath), 'Missing proto_wutong/slot_registry.json').toBe(true)

    const routes = Object.values(PROTO_ZONE_CATALOG)
    expect(routes.length).toBe(11)
    const checkedGlbs = new Set<string>()
    const checkedPngs = new Set<string>()

    for (const route of routes) {
      const sceneDir = path.join(publicRoot, route.sceneDir)
      const scenePath = path.join(sceneDir, route.sceneFile)
      expect(fs.existsSync(scenePath), `Missing proto scene ${scenePath}`).toBe(true)

      const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown)
      const sharedDir = path.join(publicRoot, resolveProtoSharedAssetDir(scene))
      const hfPath = path.join(sceneDir, scene.landscape.heightfieldUrl)
      expect(fs.existsSync(hfPath), `Missing heightfield ${hfPath}`).toBe(true)
      ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(hfPath, 'utf8')) as unknown)

      assertValidGlbFile(path.join(sceneDir, scene.landscape.glb), 5 * 1024 * 1024)
      const albedoPath = path.join(sharedDir, scene.landscape.albedoTexture)
      if (!checkedPngs.has(albedoPath)) {
        checkedPngs.add(albedoPath)
        assertValidPngFile(albedoPath)
      }

      const meshDefs = Object.values(scene.meshes)
      expect(meshDefs.length, `${route.slug} mesh count`).toBeGreaterThanOrEqual(80)
      for (const def of meshDefs) {
        const glbPath = path.join(sharedDir, def.glb)
        if (checkedGlbs.has(glbPath)) continue
        checkedGlbs.add(glbPath)
        assertValidGlbFile(glbPath, 4 * 1024 * 1024)
      }
    }
  })
})
