// Validates all 14 WS 3D v2 scene3d.json maps, decoupled Skin-Slot PNGs, modular kit GLBs, Rig2D v3 packs, and FX assets.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { DUNGEON_ARENA_BLUEPRINTS } from '@/core/dungeon/DungeonArenaRuntime'
import { SECT_EXIT_FORMATIONS } from '@/core/sect/SectExitTrialRuntime'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../src/data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../src/data/xinfa/v3MartialSkillsCatalog'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { MODULAR_HAIR_IDS, MODULAR_OUTFIT_IDS } from '@/game/ws3d/ws3dModularWardrobe'
import {
  deriveRig2dAtlasPath,
  HERO_RIG2D_CLIPS,
  parseRig2dActorPart,
  parseRig2dBankBinary,
  parseRig2dManifest,
  parseRig2dModularPart,
  parseRig2dSheetPart,
  parseRig2dWeaponPart,
  readRig2dFrame3d,
  RIG2D_POSE_FLAG_LOTUS,
  RIG2D_SCHEMA_VERSION,
} from '@/game/ws3d/ws3dRig2dLoader'
import {
  RIG2D_BUST_CAM_CENTER_Y,
  RIG2D_BUST_RES_PX,
  RIG2D_BUST_SPAN_M,
  RIG2D_COMPASS_DIRECTIONS,
  RIG2D_RES_PX,
  RIG2D_SPAN_M,
} from '@/game/ws3d/ws3dRig2dMath'
import { NPC_ARCHETYPE_PACK_IDS, NPC_VISUAL_PACK_MAP, resolveNpcActorPackId } from '@/game/ws3d/ws3dNpcVisualCatalog'
import { PROTO_ZONE_CATALOG, resolveProtoSharedAssetDir } from '@/game/ws3d/ws3dProtoCatalog'
import { isLowGroundCoverMeshSlot } from '@/game/ws3d/ws3dProtoActors'
import {
  isProtoActorWalkableSurface,
  isProtoMeshTrueFoliage,
  resolveProtoGroundCoverClass,
} from '@/game/ws3d/ws3dProtoMeshBank'
import { ws3dWutongSceneSchema } from '@/game/ws3d/ws3dProtoSchema'
import {
  hd2dFxManifestSchema,
  WS3D_SCENE_CATEGORIES,
  ws3dSceneManifestSchema,
} from '@/game/ws3d/ws3dSchema'
import { WS3D_VFX_MESH_KINDS, ws3dVfxManifestSchema } from '@/game/ws3d/ws3dVfxAssetBank'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { assertSafeRelativePathString, hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT } from './helpers/scanFiles'

const WS3D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d')
const FX_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'hd2d', 'fx')
const GLB_MAGIC_HEX = '676c5446' // "glTF"
const PNG_MAGIC_HEX = '89504e47' // PNG signature

const CORE_SCENE_SLUGS = [
  'thanh_phong_thon',
  'town_gia_hung',
  'road_so_cap_giang_nam',
  'foot_thieu_lam',
  'sect_tung_son_thieu_lam',
  'foot_vo_dang',
  'sect_vo_dang',
  'sect_cai_bang',
  'town_lac_duong',
  'road_hiem_dia_tay_nam',
  'sect_dao_hoa_dao',
  'town_hac_thuy',
  'sect_ngu_doc',
  'vo_luong_son',
  'dong_phu_vo_luong_son',
  'dao_hiep_khach',
] as const

const STAGE4_SONG_MING_SCENE_SLUGS = new Set<string>([
  'foot_thieu_lam',
  'sect_tung_son_thieu_lam',
  'foot_vo_dang',
  'sect_vo_dang',
  'thanh_phong_thon',
  'road_so_cap_giang_nam',
  'town_lac_duong',
  'vo_luong_son',
  'dong_phu_vo_luong_son',
  'dao_hiep_khach',
])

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
  const buf = fs.readFileSync(filePath)
  expect(buf.subarray(0, 4).toString('hex'), `Invalid glTF magic: ${filePath}`).toBe(GLB_MAGIC_HEX)
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    accessors?: Array<{ count?: number }>
    animations?: Array<{
      name?: string
      channels?: Array<{ sampler: number }>
      samplers?: Array<{ input: number; output: number; interpolation?: string }>
    }>
  }
  for (const anim of gltf.animations ?? []) {
    const samplers = anim.samplers ?? []
    const accessors = gltf.accessors ?? []
    for (const ch of anim.channels ?? []) {
      const samp = samplers[ch.sampler]
      if (!samp) continue
      const inCount = accessors[samp.input]?.count ?? 0
      const outCount = accessors[samp.output]?.count ?? 0
      const mult = samp.interpolation === 'CUBICSPLINE' ? 3 : 1
      expect(
        outCount,
        `${path.basename(filePath)} anim "${anim.name ?? '?'}" sampler[${ch.sampler}] output count (${outCount}) != input count (${inCount}) * ${mult}`,
      ).toBe(inCount * mult)
    }
  }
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
    const checkBinaries = hasSyncedBinaryAssets()
    const skinDir = path.join(WS3D_ROOT, 'skins', 'jiangnan_starter')
    for (const fileName of REQUIRED_SKIN_OPAQUE_FILES) {
      const pngPath = assertSafeRelativePathString(skinDir, fileName, `skin.opaque.${fileName}`)
      if (checkBinaries) {
        assertValidPngFile(pngPath)
      }
    }
    for (const fileName of REQUIRED_SKIN_FOLIAGE_FILES) {
      const pngPath = assertSafeRelativePathString(skinDir, fileName, `skin.foliage.${fileName}`)
      if (checkBinaries) {
        assertPngTopLeftAlphaZero(pngPath)
      }
    }

    const kitDir = path.join(WS3D_ROOT, 'kits', 'ws_modular')
    expect(fs.existsSync(path.join(kitDir, 'kit_manifest.json'))).toBe(true)
    for (const glbName of REQUIRED_MODULAR_KIT_GLBS) {
      const glbPath = assertSafeRelativePathString(kitDir, glbName, `kit.ws_modular.${glbName}`)
      if (checkBinaries) {
        assertValidGlbFile(glbPath, 2 * 1024 * 1024)
      }
    }
  })

  it('validates all 13 core v2 scene3d.json manifests and every referenced GLB model & 2D foliage sprite', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const songMingKitMeshDir = path.join(WS3D_ROOT, 'original_kits', 'core_song_ming', 'meshes')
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

      const isSongMingStage4 = STAGE4_SONG_MING_SCENE_SLUGS.has(slug)
      if (!isSongMingStage4) {
        expect(scene.foliage2d.length).toBeGreaterThanOrEqual(8)
      }

      const kitDir = isSongMingStage4 ? songMingKitMeshDir : path.join(WS3D_ROOT, 'kits', scene.kitId)
      const skinDir = path.join(WS3D_ROOT, 'skins', scene.skinTheme)

      const checkedModels = new Set<string>()
      for (const cat of WS3D_SCENE_CATEGORIES) {
        for (const item of scene[cat]) {
          if (checkedModels.has(item.model)) continue
          checkedModels.add(item.model)
          const glbPath = assertSafeRelativePathString(kitDir, item.model, `${slug}.${cat}.${item.model}`)
          if (checkBinaries) {
            assertValidGlbFile(glbPath, 2 * 1024 * 1024)
          }
        }
      }

      const checkedSprites = new Set<string>()
      for (const card of scene.foliage2d) {
        if (checkedSprites.has(card.sprite)) continue
        checkedSprites.add(card.sprite)
        const pngPath = assertSafeRelativePathString(skinDir, card.sprite, `${slug}.foliage2d.${card.sprite}`)
        if (checkBinaries) {
          assertValidPngFile(pngPath)
        }
      }
    }
  })

  it('validates Rig2D v4 manifest, 2 Heroes + 91 Whole-Body synced sheets, 28 modular parts, 5 weapons with bladeSpanBind, 22 176px busts, 2 R2D3 banks, and 54/54 NPC mappings', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const rig2dDir = path.join(WS3D_ROOT, 'rig2d')
    const manifestPath = path.join(rig2dDir, 'manifest.json')
    expect(fs.existsSync(manifestPath), 'Missing public/assets/ws3d/rig2d/manifest.json').toBe(true)
    expect(fs.statSync(manifestPath).size, 'Rig2D manifest.json exceeded 32 KB budget').toBeLessThan(32 * 1024)
    const manifest = parseRig2dManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown)
    expect(manifest).not.toBeNull()
    if (!manifest) return

    expect(manifest.schemaVersion).toBe(RIG2D_SCHEMA_VERSION)
    expect(manifest.resPx).toBe(RIG2D_RES_PX)
    expect((manifest as { frameSize?: number }).frameSize).toBe(RIG2D_RES_PX)
    expect((manifest as { worldSpanM?: number }).worldSpanM).toBe(RIG2D_SPAN_M)
    expect(manifest.bustResPx).toBe(RIG2D_BUST_RES_PX)
    expect(manifest.bustSpanM).toBe(RIG2D_BUST_SPAN_M)
    expect(manifest.bustCamCenterY).toBe(RIG2D_BUST_CAM_CENTER_Y)
    expect(manifest.spanM).toBe(RIG2D_SPAN_M)
    expect(manifest.camElevDeg).toBe(6)
    expect(manifest.steppedFps).toBe(10)
    expect(manifest.dirs).toEqual(RIG2D_COMPASS_DIRECTIONS)
    const allActors = Object.entries(manifest.actors)
    expect(allActors.length).toBeGreaterThanOrEqual(93)
    expect(allActors.filter(([, meta]) => meta.kind === 'actor')).toHaveLength(2)
    expect(allActors.filter(([, meta]) => meta.kind === 'sheet').length).toBeGreaterThanOrEqual(91)

    const coreHeroPacks = ['vo_mon_nam_ba026', 'vo_mon_nu_dd001'] as const
    for (const packId of coreHeroPacks) {
      expect(manifest.actors[packId]?.kind, `Expected ${packId} to be kind: actor`).toBe('actor')
    }
    const coreSheetPacks = ['mob_moc_nhan_za001', 'mob_son_tac_bc003', 'boss_tam_ma_tong_su', 'hero_mortal_auth'] as const
    for (const packId of coreSheetPacks) {
      expect(manifest.actors[packId]?.kind, `Expected ${packId} to be kind: sheet`).toBe('sheet')
    }
    const heroAuthMeta = manifest.actors.hero_mortal_auth
    if (heroAuthMeta?.kind === 'sheet') {
      const heroSheet = JSON.parse(fs.readFileSync(path.join(rig2dDir, heroAuthMeta.sheet), 'utf8')) as {
        readonly clips: Record<string, { readonly frameCount: number; readonly loop?: boolean }>
      }
      for (const clip of [
        'art_trong_duoc', 'art_khai_khoang', 'art_cam_nghe', 'bow', 'woodcut', 'open_chest', 'read_scroll_stand', 'flute_play',
        'kneel_pray', 'drink_wine', 'rest_enter', 'rest_exit',
        'drill_weapon_quyen', 'drill_weapon_kiem', 'drill_weapon_dao', 'drill_weapon_con', 'drill_weapon_amkhi', 'drill_weapon_amluat',
      ]) {
        expect(heroSheet.clips[clip]?.frameCount ?? 0, `hero_mortal_auth missing clip ${clip}`).toBeGreaterThan(0)
      }
      expect(heroSheet.clips.rest_enter?.loop).toBe(false)
      expect(heroSheet.clips.rest_exit?.loop).toBe(false)
    }
    for (const bp of Object.values(DUNGEON_ARENA_BLUEPRINTS)) {
      expect(manifest.actors[bp.eliteSpritePackId]?.kind, `Missing dungeon elite sheet ${bp.eliteSpritePackId}`).toBe('sheet')
      expect(manifest.actors[bp.bossSpritePackId]?.kind, `Missing dungeon boss sheet ${bp.bossSpritePackId}`).toBe('sheet')
    }
    for (const fm of Object.values(SECT_EXIT_FORMATIONS)) {
      expect(manifest.actors[fm.spritePackId]?.kind, `Missing sect exit trial sheet ${fm.spritePackId}`).toBe('sheet')
    }

    expect(NPC_ARCHETYPE_PACK_IDS).toHaveLength(34)
    for (const packId of NPC_ARCHETYPE_PACK_IDS) {
      expect(manifest.actors[packId]?.kind, `Missing NPC Rig2D sheet ${packId}`).toBe('sheet')
    }
    let totalNpcs = 0
    for (const zoneEntry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      for (const npc of zoneEntry.zoneDef.npcPlacements ?? []) {
        totalNpcs += 1
        expect(NPC_VISUAL_PACK_MAP[npc.npcId], `Missing explicit NPC mapping for ${npc.npcId}`).toBeDefined()
        const resolvedPack = resolveNpcActorPackId(npc.npcId, npc.role)
        expect(manifest.actors[resolvedPack], `Rig2D manifest missing ${resolvedPack} for ${npc.npcId}`).toBeDefined()
      }
    }
    expect(totalNpcs).toBe(57)

    for (const hairId of MODULAR_HAIR_IDS) {
      if (hairId !== 'default') expect(manifest.modular[hairId], `Missing modular hair ${hairId}`).toBeDefined()
    }
    for (const outfitId of MODULAR_OUTFIT_IDS) {
      if (outfitId !== 'default') expect(manifest.modular[outfitId], `Missing modular outfit ${outfitId}`).toBeDefined()
    }
    for (const weaponId of ['wp2001a_sword', 'wp3001a_saber', 'wp4002a_staff', 'wp_dagger', 'wp_flute']) {
      expect(manifest.weapons[weaponId], `Missing Rig2D weapon ${weaponId}`).toBeDefined()
    }

    for (const [actorId, meta] of allActors) {
      if (meta.kind === 'actor') {
        expect(manifest.banks[meta.bank], `Hero ${actorId} references missing bank ${meta.bank}`).toBeDefined()
        const partPath = assertSafeRelativePathString(rig2dDir, meta.part, `rig2d.actor.${actorId}.part`)
        const parsed = parseRig2dActorPart(JSON.parse(fs.readFileSync(partPath, 'utf8')) as unknown)
        expect(parsed?.id, `Invalid actor part ${actorId}`).toBe(actorId)
        expect(parsed?.resPx, `Expected actor ${actorId} resPx=${manifest.resPx}`).toBe(manifest.resPx)
        const atlasRel = meta.atlas ?? deriveRig2dAtlasPath(meta.part, false)
        const atlasPath = assertSafeRelativePathString(rig2dDir, atlasRel, `rig2d.actor.${actorId}.atlas`)
        if (checkBinaries) assertValidPngFile(atlasPath)
      } else {
        const sheetPath = assertSafeRelativePathString(rig2dDir, meta.sheet, `rig2d.sheet.${actorId}`)
        const parsed = parseRig2dSheetPart(JSON.parse(fs.readFileSync(sheetPath, 'utf8')) as unknown)
        expect(parsed?.id, `Invalid sheet part ${actorId}`).toBe(actorId)
        expect(parsed?.resPx, `Expected sheet ${actorId} resPx=${manifest.resPx}`).toBe(manifest.resPx)
        expect(parsed?.frames3d.length ?? 0, `Empty frames3d on ${actorId}`).toBeGreaterThan(0)
        expect(parsed?.framesDir.length, `Mismatch framesDir on ${actorId}`).toBe(
          (parsed?.frames3d.length ?? 0) * (parsed?.dirs.length ?? 8),
        )
        const idleIdx = parsed?.clips.idle?.firstFrameIdx ?? 0
        const idleFrame = parsed?.frames3d[idleIdx]
        expect(idleFrame, `Missing idle frame3d[${idleIdx}] on ${actorId}`).toBeDefined()
        if (idleFrame) {
          const [, hL, hR] = idleFrame
          expect(hL[0], `${actorId} idle south hL.x (${hL[0]}) must be > 0 (180 deg flip guard)`).toBeGreaterThan(0)
          expect(hR[0], `${actorId} idle south hR.x (${hR[0]}) must be < 0 (180 deg flip guard)`).toBeLessThan(0)
        }
        for (const pageMeta of parsed?.pages ?? []) {
          const pagePath = assertSafeRelativePathString(rig2dDir, pageMeta.image, `rig2d.sheet.${actorId}.page`)
          if (checkBinaries) assertValidPngFile(pagePath)
        }
      }
    }

    const realHoodOutfits = new Set(['outfit_ba004', 'outfit_ba007', 'outfit_dd005'])
    const extraThighOutfits = ['outfit_bb033', 'outfit_da002', 'outfit_da011', 'outfit_db016']
    for (const [partId, meta] of Object.entries(manifest.modular)) {
      const partPath = assertSafeRelativePathString(rig2dDir, meta.part, `rig2d.modular.${partId}.part`)
      const parsed = parseRig2dModularPart(JSON.parse(fs.readFileSync(partPath, 'utf8')) as unknown)
      expect(parsed?.id, `Invalid modular part ${partId}`).toBe(partId)
      if (partId === 'outfit_ba007') expect(parsed?.parts.outfit_hood).toBeDefined()
      if (meta.slot === 'outfit') {
        if (!realHoodOutfits.has(partId)) {
          expect(parsed?.parts.outfit_hood, `${partId} should not emit outfit_hood dust`).toBeUndefined()
        }
        expect(parsed?.parts.hair_back, `${partId} should not leak hair_back`).toBeUndefined()
        if (extraThighOutfits.includes(partId)) {
          expect(parsed?.replacesSlots, `${partId} missing thigh_L`).toContain('thigh_L')
          expect(parsed?.replacesSlots, `${partId} missing thigh_R`).toContain('thigh_R')
        }
        if (partId === 'outfit_db018') {
          expect(parsed?.replacesSlots, 'outfit_db018 missing skirt_back').toContain('skirt_back')
        }
      }
      const atlasRel = meta.atlas ?? deriveRig2dAtlasPath(meta.part, false)
      const atlasPath = assertSafeRelativePathString(rig2dDir, atlasRel, `rig2d.modular.${partId}.atlas`)
      if (checkBinaries) assertValidPngFile(atlasPath)
    }

    for (const [weaponId, meta] of Object.entries(manifest.weapons)) {
      const partPath = assertSafeRelativePathString(rig2dDir, meta.part, `rig2d.weapon.${weaponId}.part`)
      const parsed = parseRig2dWeaponPart(JSON.parse(fs.readFileSync(partPath, 'utf8')) as unknown)
      expect(parsed?.id, `Invalid weapon part ${weaponId}`).toBe(weaponId)
      expect(
        Object.keys(parsed?.bladeSpanBind ?? {}).length,
        `Weapon ${weaponId} missing bladeSpanBind anchors`,
      ).toBeGreaterThan(0)
      const atlasRel = meta.atlas ?? deriveRig2dAtlasPath(meta.part, false)
      const atlasPath = assertSafeRelativePathString(rig2dDir, atlasRel, `rig2d.weapon.${weaponId}.atlas`)
      if (checkBinaries) assertValidPngFile(atlasPath)
    }

    expect(Object.keys(manifest.busts).length).toBeGreaterThanOrEqual(22)
    for (const [bustId, meta] of Object.entries(manifest.busts)) {
      expect(meta.resPx).toBe(manifest.bustResPx)
      const partPath = assertSafeRelativePathString(rig2dDir, meta.part, `rig2d.bust.${bustId}.part`)
      expect(fs.existsSync(partPath), `Missing bust part ${partPath}`).toBe(true)
      const atlasRel = meta.atlas ?? deriveRig2dAtlasPath(meta.part, true)
      const atlasPath = assertSafeRelativePathString(rig2dDir, atlasRel, `rig2d.bust.${bustId}.atlas`)
      if (checkBinaries) assertValidPngFile(atlasPath)
    }

    expect(Object.keys(manifest.banks).sort()).toEqual(['hero_female', 'hero_male'])

    const heroSet = manifest.clipSets.hero ?? []
    for (const forbidden of WUXIA_FORBIDDEN_POSES) {
      expect(heroSet).not.toContain(forbidden)
    }
    for (const reqClip of [
      ...Object.values(HERO_RIG2D_CLIPS),
      'combat_idle_fist', 'combat_idle_single', 'attack_fist_1', 'skill_tl_nhu_lai_palm',
      'combat_idle_staff', 'skill_vd_dat_ma_spin_stand_loop', 'combat_idle_saber', 'skill_nm_bat_phuong',
      'combat_idle_sword', 'parry_sword', 'parry_execute_sword', 'combat_idle_kiem_chi', 'skill_vd_di_hoa_taunt',
      'attack_dc_chinh_kich_l',
    ]) {
      expect(heroSet, `Hero clipSet missing ${reqClip}`).toContain(reqClip)
    }
    for (const obsoleteClip of ['art_nuoi_tam', 'art_cam_ky_tra', 'art_y_doc_luyen_dan']) {
      expect(heroSet, `Hero clipSet still contains obsolete ${obsoleteClip}`).not.toContain(obsoleteClip)
    }

    const oneShotClips = [
      HERO_RIG2D_CLIPS.REST_ENTER, HERO_RIG2D_CLIPS.REST_EXIT,
      HERO_RIG2D_CLIPS.SIT_ENTER, HERO_RIG2D_CLIPS.SIT_EXIT,
      HERO_RIG2D_CLIPS.CROUCH_ENTER, HERO_RIG2D_CLIPS.CROUCH_EXIT,
      HERO_RIG2D_CLIPS.FORGE_ENTER, HERO_RIG2D_CLIPS.FORGE_EXIT,
      HERO_RIG2D_CLIPS.RUN_STOP, HERO_RIG2D_CLIPS.DRAW_WEAPON, HERO_RIG2D_CLIPS.SHEATH_WEAPON,
      HERO_RIG2D_CLIPS.JUMP_START, HERO_RIG2D_CLIPS.JUMP_LAND,
    ]
    const vdSwordWeaponGlb = assertSafeRelativePathString(WS3D_ROOT, 'weapons/wp2005a_sword.glb', 'weapons.vd_sword_2005a')
    if (checkBinaries) {
      assertValidGlbFile(vdSwordWeaponGlb, 500 * 1024)
      const mmScratch = new Float32Array(12)
      for (const [bankId, meta] of Object.entries(manifest.banks)) {
        const bankPath = assertSafeRelativePathString(rig2dDir, meta.file, `rig2d.bank.${bankId}`)
        expect(fs.existsSync(bankPath), `Missing R2D3 bank ${bankPath}`).toBe(true)
        const raw = fs.readFileSync(bankPath)
        const bank = parseRig2dBankBinary(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
        expect(bank, `Invalid R2D3 binary bank ${bankId}`).not.toBeNull()
        if (!bank) continue
        expect(bank.dirCount).toBe(8)
        expect(bank.clipCount).toBe(meta.clipCount)
        expect(bank.totalFrames).toBe(meta.frameCount)
        const expectedClips = manifest.clipSets[meta.clipSet] ?? []
        for (const c of expectedClips) expect(bank.clips.has(c), `Bank ${bankId} missing ${c}`).toBe(true)
        for (const f of WUXIA_FORBIDDEN_POSES) expect(bank.clips.has(f)).toBe(false)
        for (const osClip of oneShotClips) {
          expect(bank.clips.get(osClip)?.loop, `Bank ${bankId} ${osClip} must be one-shot`).toBe(false)
        }
        for (const lotusClip of [HERO_RIG2D_CLIPS.REST, HERO_RIG2D_CLIPS.DRILL_NOI_CONG]) {
          const cm = bank.clips.get(lotusClip)
          expect(cm, `Bank ${bankId} missing ${lotusClip}`).toBeDefined()
          if (cm) {
            let lotusCount = 0
            for (let fi = 0; fi < cm.frameCount; fi += 1) {
              if ((readRig2dFrame3d(bank, cm.firstFrameIdx + fi, mmScratch) & RIG2D_POSE_FLAG_LOTUS) !== 0) {
                lotusCount += 1
              }
            }
            expect(lotusCount, `Bank ${bankId} ${lotusClip} had 0 lotus frames`).toBe(cm.frameCount)
          }
        }
      }
    }
  })

  it('validates all 15 HD-2D FX WebP sprite sheets carry real alpha channels (zero opaque black boxes)', () => {
    const fxManifestPath = path.join(FX_ROOT, 'fx-manifest.json')
    expect(fs.existsSync(fxManifestPath), 'Missing public/assets/hd2d/fx/fx-manifest.json').toBe(true)
    const fxManifest = hd2dFxManifestSchema.parse(JSON.parse(fs.readFileSync(fxManifestPath, 'utf8')) as unknown)
    expect(fxManifest.effects.length).toBeGreaterThanOrEqual(15)
    for (const effect of fxManifest.effects) {
      assertSafeRelativePathString(FX_ROOT, effect.sheet, `fx.${effect.id}.sheet`)
    }

    if (hasSyncedBinaryAssets()) {
      const webpFiles = fs.readdirSync(FX_ROOT).filter((name) => name.endsWith('.webp')).sort()
      expect(webpFiles.length).toBeGreaterThanOrEqual(15)
      for (const name of webpFiles) {
        assertWebpHasAlphaChannel(path.join(FX_ROOT, name))
      }
    }
  })

  it('validates all 17 canonical proto zones, heightfields, slot registry, landscapes, and shared pool GLBs', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const publicRoot = path.join(PROJECT_ROOT, 'public')
    const slotPath = path.join(WS3D_ROOT, 'proto_wutong', 'slot_registry.json')
    expect(fs.existsSync(slotPath), 'Missing proto_wutong/slot_registry.json').toBe(true)

    const routes = Object.values(PROTO_ZONE_CATALOG)
    expect(routes.length).toBe(17)
    const checkedGlbs = new Set<string>()
    const checkedPngs = new Set<string>()

    for (const route of routes) {
      const sceneDir = path.join(publicRoot, route.sceneDir)
      const scenePath = path.join(sceneDir, route.sceneFile)
      expect(fs.existsSync(scenePath), `Missing proto scene ${scenePath}`).toBe(true)

      const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown)
      const sharedDir = path.join(publicRoot, resolveProtoSharedAssetDir(scene))
      const hfPath = assertSafeRelativePathString(
        sceneDir,
        scene.landscape.heightfieldUrl,
        `${route.slug}.landscape.heightfieldUrl`,
      )
      expect(fs.existsSync(hfPath), `Missing heightfield ${hfPath}`).toBe(true)
      ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(hfPath, 'utf8')) as unknown)

      const landscapeGlbPath = assertSafeRelativePathString(
        sceneDir,
        scene.landscape.glb,
        `${route.slug}.landscape.glb`,
      )
      if (checkBinaries) {
        assertValidGlbFile(landscapeGlbPath, 5 * 1024 * 1024)
      }
      const albedoPath = assertSafeRelativePathString(
        sharedDir,
        scene.landscape.albedoTexture,
        `${route.slug}.landscape.albedoTexture`,
      )
      if (!checkedPngs.has(albedoPath)) {
        checkedPngs.add(albedoPath)
        if (checkBinaries) {
          assertValidPngFile(albedoPath)
        }
      }

      const isOriginalZone = route.sceneDir.includes('original_zones/')
      const meshSlots = Object.keys(scene.meshes)
      const meshDefs = Object.values(scene.meshes)
      expect(meshDefs.length, `${route.slug} mesh count`).toBeGreaterThanOrEqual(isOriginalZone ? 25 : 80)
      if (isOriginalZone) {
        for (const slot of meshSlots) {
          expect(slot.startsWith('SM_'), `${route.slug} contains legacy SM_ mesh slot ${slot}`).toBe(false)
        }
        for (const actor of scene.staticActors) {
          expect(actor.meshSlot.startsWith('SM_'), `${route.slug} staticActor uses legacy SM_ slot ${actor.meshSlot}`).toBe(false)
        }
        for (const batch of scene.instancedBatches) {
          expect(batch.meshSlot.startsWith('SM_'), `${route.slug} instancedBatch uses legacy SM_ slot ${batch.meshSlot}`).toBe(false)
        }
      }
      for (const def of meshDefs) {
        const glbPath = assertSafeRelativePathString(sharedDir, def.glb, `${route.slug}.mesh.${def.glb}`)
        if (checkedGlbs.has(glbPath)) continue
        checkedGlbs.add(glbPath)
        if (checkBinaries) {
          assertValidGlbFile(glbPath, 4 * 1024 * 1024)
        }
      }
    }
  }, 20_000)

  it('validates native Wandering Sword + Co Long 3D VFX pack manifest (18 GLB meshes + 54 Linear HDR PNGs < 7.8 MB)', () => {
    const checkBinaries = hasSyncedBinaryAssets()
    const vfxDir = path.join(WS3D_ROOT, 'vfx')
    const manifestPath = path.join(vfxDir, 'manifest.json')
    const registryPath = path.join(vfxDir, 'vfx_slot_registry.json')
    expect(fs.existsSync(manifestPath), 'Missing public/assets/ws3d/vfx/manifest.json').toBe(true)
    expect(fs.existsSync(registryPath), 'Missing public/assets/ws3d/vfx/vfx_slot_registry.json').toBe(true)

    const parsed = ws3dVfxManifestSchema.safeParse(JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown)
    expect(parsed.success, parsed.success ? '' : parsed.error.message).toBe(true)
    if (!parsed.success) return

    const manifest = parsed.data
    expect(manifest.meshes.length).toBeGreaterThanOrEqual(19)
    expect(manifest.textures.length).toBeGreaterThanOrEqual(62)
    expect(manifest.totalBytes).toBeLessThan(7.5 * 1024 * 1024)

    const meshIds = new Set(manifest.meshes.map((m) => m.id))
    for (const kind of [
      ...WS3D_VFX_MESH_KINDS,
      'buddha_palm_sky', 'rock_chunk_gold',
      'cyclone_funnel_wide', 'cyclone_ribbon_sweep', 'cyclone_cone_shell',
      'staff_spin_twist', 'fluid_shock_disc',
      'buddha_phap_tuong_avatar', 'buddha_halo_ring', 'saber_wave_crescent', 'saber_flurry_arc',
      'flying_sword_dao',
    ]) {
      expect(meshIds.has(kind), `Missing required 3D VFX mesh kind ${kind}`).toBe(true)
    }
    const flyingSwordEntry = manifest.meshes.find((m) => m.id === 'flying_sword_dao')
    expect(flyingSwordEntry?.tris).toBeLessThanOrEqual(800)

    const vd3KitTextures = [
      'tex_vd_bagua_8trigram',
      'tex_vd_taiji_half_yin',
      'tex_vd_taiji_half_yang',
      'tex_vd_di_hoa_lotus',
      'tex_vd_flying_sword_d',
    ] as const
    const texIds = new Set(manifest.textures.map((t) => t.id))
    for (const reqTex of [
      'tex_kim_swastika', 'tex_kim_decal_seal', 'tex_hit_flashes_7x4',
      'tex_tho_crater_line', 'tex_fx_caustics_gold', 'tex_fx_fog_dust_8x8',
      'tex_vd_ink_dissolve_noise', 'tex_vd_cyclone_flow', 'tex_vd_cyclone_smoke',
      'tex_vd_spin_ribbon', 'tex_vd_sand_powder_2x2', 'tex_vd_sand_smoke',
      'tex_vd_hit_flashes_3x3', 'tex_vd_hit_shock_burst', 'tex_vd_airflow_ring',
      'tex_vd_fluid_wave_lines',
      'tex_nm_slash_trail_gold', 'tex_nm_fire_blade_aura', 'tex_nm_buddha_script_ring',
      'tex_nm_earth_fissure_gold', 'tex_nm_x_flash_beam', 'tex_nm_ember_sparks',
      'tex_nm_swastika_aura', 'tex_nm_lotus_petal',
      'tex_vd_tai_chi_yinyang', 'tex_vd_luu_van_ribbon', 'tex_vd_pha_chieu_vital',
      ...vd3KitTextures,
    ]) {
      expect(texIds.has(reqTex), `Missing Shaolin/Vo Dang VFX texture ${reqTex}`).toBe(true)
    }

    let diskBytes = 0
    for (const mesh of manifest.meshes) {
      const fullPath = assertSafeRelativePathString(vfxDir, mesh.file, `vfx.mesh.${mesh.id}`)
      if (checkBinaries) {
        assertValidGlbFile(fullPath, mesh.id === 'flying_sword_dao' ? 120 * 1024 : 256 * 1024)
        diskBytes += fs.statSync(fullPath).size
      }
    }
    const vd3KitTexSet = new Set<string>(vd3KitTextures)
    for (const tex of manifest.textures) {
      const fullPath = assertSafeRelativePathString(vfxDir, tex.file, `vfx.texture.${tex.id}`)
      if (checkBinaries) {
        assertValidPngFile(fullPath)
        if (vd3KitTexSet.has(tex.id)) {
          assertPngTopLeftAlphaZero(fullPath)
        }
        diskBytes += fs.statSync(fullPath).size
      }
    }
    if (checkBinaries) {
      expect(diskBytes).toBeLessThan(7.5 * 1024 * 1024)

      const duTienRoute = PROTO_ZONE_CATALOG.tieu_vien_gia_vien
      expect(duTienRoute, 'Missing tieu_vien_gia_vien route in PROTO_ZONE_CATALOG').toBeDefined()
      expect(duTienRoute!.sceneDir).toBe('assets/ws3d/original_zones/du_tien_dao')
      expect(duTienRoute!.sceneFile).toBe('scene.json')
      const duTienScenePath = path.join(PROJECT_ROOT, 'public', duTienRoute!.sceneDir, duTienRoute!.sceneFile)
      const duTienScene = ws3dWutongSceneSchema.parse(
        JSON.parse(fs.readFileSync(duTienScenePath, 'utf8')) as unknown,
      )
      expect(duTienScene.staticActors.some((a) => a.meshSlot === 'cm_sampan_boat')).toBe(true)
      expect(Object.keys(duTienScene.meshes).some((s) => s.startsWith('SM_'))).toBe(false)
      expect(duTienScene.staticActors.some((a) => a.meshSlot.startsWith('SM_'))).toBe(false)
      expect(duTienScene.instancedBatches.some((b) => b.meshSlot.startsWith('SM_'))).toBe(false)

      const origKitMeshDir = path.join(WS3D_ROOT, 'original_kits', 'core_song_ming', 'meshes')
      const origZoneDir = path.join(WS3D_ROOT, 'original_zones', 'du_tien_dao')
      const origKitGlbs = fs.readdirSync(origKitMeshDir).filter((f) => f.endsWith('.glb'))
      const origZoneGlbs = fs.readdirSync(origZoneDir).filter((f) => f.endsWith('.glb'))
      expect(origKitGlbs.length + origZoneGlbs.length).toBeGreaterThanOrEqual(25)
      for (const glb of origKitGlbs) {
        expect(glb.startsWith('SM_'), `Legacy SM_ GLB in original kit: ${glb}`).toBe(false)
        assertValidGlbFile(path.join(origKitMeshDir, glb), 4 * 1024 * 1024)
      }
      for (const glb of origZoneGlbs) {
        expect(glb.startsWith('SM_'), `Legacy SM_ GLB in original zone: ${glb}`).toBe(false)
        assertValidGlbFile(path.join(origZoneDir, glb), 5 * 1024 * 1024)
      }

      // Validate every single clip, texture, and custom mesh referenced across all 33 v3.4 active skills exists on disk.
      const rig2dDir = path.join(WS3D_ROOT, 'rig2d')
      const allHeroClips = new Set<string>()
      for (const bankFile of ['banks/hero_male.rig2d.bin', 'banks/hero_female.rig2d.bin']) {
        const buf = fs.readFileSync(path.join(rig2dDir, bankFile))
        const bank = parseRig2dBankBinary(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
        if (bank) for (const clipId of bank.clipIds) allHeroClips.add(clipId)
      }
      expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.size).toBe(33)
      for (const entry of STATIC_V3_MARTIAL_SKILLS_BY_ID.values()) {
        const def = entry.combatSkillDef
        expect(def, `${entry.skillId} missing combatSkillDef`).not.toBeNull()
        if (!def) continue
        if (def.extendedParryCounterSpec?.parryAnimClip) {
          expect(allHeroClips.has(def.extendedParryCounterSpec.parryAnimClip), `${entry.skillId} missing parry clip`).toBe(true)
        }
        const stages = [
          ...def.stages,
          ...(def.extendedParryCounterSpec ? [def.extendedParryCounterSpec.normalCounterStage, def.extendedParryCounterSpec.perfectCounterStage] : []),
        ]
        for (const st of stages) {
          if (st.animClipOverride) expect(allHeroClips.has(st.animClipOverride), `${entry.skillId}/${st.stageId} missing clip ${st.animClipOverride}`).toBe(true)
          const v3List = [st.vfx.vfx3d, st.secondaryProjectileSpec?.vfx3d, st.repeatHitSpec?.perHitVfx3d]
          for (const v3 of v3List) {
            if (v3?.textureSlot) expect(texIds.has(v3.textureSlot), `${entry.skillId}/${st.stageId} missing tex ${v3.textureSlot}`).toBe(true)
            if (v3?.secondaryTextureSlot) expect(texIds.has(v3.secondaryTextureSlot), `${entry.skillId}/${st.stageId} missing secondary tex ${v3.secondaryTextureSlot}`).toBe(true)
            if (v3?.customMeshId) expect(meshIds.has(v3.customMeshId), `${entry.skillId}/${st.stageId} missing mesh ${v3.customMeshId}`).toBe(true)
          }
        }
        const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(entry.skillId)
        const eff = spec?.effects
        for (const v3 of [
          eff?.targetStackDetonation?.vfx3d,
          eff?.targetStackDetonation?.perStackVfx3d,
          eff?.castHitCompletion?.vfx3d,
          spec?.everyNthCastClimax?.vfx3d,
        ]) {
          if (v3?.textureSlot) expect(texIds.has(v3.textureSlot), `${entry.skillId} effect missing tex ${v3.textureSlot}`).toBe(true)
          if (v3?.secondaryTextureSlot) expect(texIds.has(v3.secondaryTextureSlot), `${entry.skillId} effect missing secondary tex ${v3.secondaryTextureSlot}`).toBe(true)
          if (v3?.customMeshId) expect(meshIds.has(v3.customMeshId), `${entry.skillId} effect missing mesh ${v3.customMeshId}`).toBe(true)
        }
      }
    }
  })

  it('guards all 14+ original_zones and proto_zones scene.json flora homonyms against walkable bridge/shadow misclassification', () => {
    const sceneDirs = ['original_zones', 'proto_zones'].flatMap((folder) => {
      const parent = path.join(WS3D_ROOT, folder)
      return fs.readdirSync(parent, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => ({ label: `${folder}/${d.name}`, file: path.join(parent, d.name, 'scene.json') }))
    })
    expect(sceneDirs.length).toBeGreaterThanOrEqual(14)
    for (const dir of sceneDirs) {
      const raw = JSON.parse(fs.readFileSync(dir.file, 'utf8')) as {
        meshes?: Record<string, { category?: string; isFoliage?: boolean }>
        staticActors?: { meshSlot?: string }[]
        instancedBatches?: { meshSlot?: string; category?: string; isFoliage?: boolean }[]
      }
      const meshDefs = raw.meshes ?? {}
      const entries = [
        ...(raw.staticActors ?? []).map((a) => ({
          slot: a.meshSlot ?? '',
          cat: meshDefs[a.meshSlot ?? '']?.category ?? '',
          isFol: meshDefs[a.meshSlot ?? '']?.isFoliage ?? false,
        })),
        ...(raw.instancedBatches ?? []).map((b) => ({
          slot: b.meshSlot ?? '',
          cat: b.category ?? meshDefs[b.meshSlot ?? '']?.category ?? '',
          isFol: b.isFoliage ?? meshDefs[b.meshSlot ?? '']?.isFoliage ?? false,
        })),
      ]
      for (const item of entries) {
        const meshDef = { category: item.cat, isFoliage: Boolean(item.isFol), glb: '' }
        const trueFol = isProtoMeshTrueFoliage(item.slot, meshDef, Boolean(item.isFol))
        if (trueFol) {
          expect(isProtoActorWalkableSurface(item.slot, item.cat), `${dir.label}:${item.slot}`).toBe(false)
        }
        if (/hehua|heye/i.test(item.slot)) {
          expect(isLowGroundCoverMeshSlot(item.slot, item.cat), `${dir.label}:${item.slot}`).toBe(true)
          expect(resolveProtoGroundCoverClass(item.slot, meshDef), `${dir.label}:${item.slot}`).not.toBe('meadow_grass')
        }
      }
    }
  })
})
