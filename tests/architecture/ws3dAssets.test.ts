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

  it('validates all 11 core v2 scene3d.json manifests and every referenced GLB model & 2D foliage sprite', () => {
    const checkBinaries = hasSyncedBinaryAssets()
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

  it('validates packed Co Long cel-anime actor manifest, all 39 compact GLB rigs, and 59/59 NPC visual mappings', () => {
    const checkBinaries = hasSyncedBinaryAssets()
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
      const glbPath = assertSafeRelativePathString(actorsDir, entry.file, `actors.${packId}.file`)
      if (checkBinaries) {
        assertValidGlbFile(glbPath, 3 * 1024 * 1024)
      }
      expect(entry.clips).toContain('rest')
      if (packId === 'vo_mon_nam_ba026' || packId === 'vo_mon_nu_dd001') {
        const requiredHeroClips = [
          'combat_idle_fist', 'combat_idle_single',
          'attack_fist_1', 'attack_fist_2', 'attack_fist_3',
          'attack_tl_jab', 'attack_tl_hook', 'attack_tl_shoulder',
          'skill_tl_thiet_bo_sam', 'skill_tl_van_phat_leap', 'skill_tl_nhu_lai_palm',
        ]
        for (const clipName of requiredHeroClips) {
          expect(entry.clips, `${packId} missing ${clipName}`).toContain(clipName)
        }
        if (checkBinaries) {
          const buf = fs.readFileSync(glbPath)
          const jsonLen = buf.readUInt32LE(12)
          const gltfJson = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
            nodes?: Array<{ name?: string }>
            animations?: Array<{ name?: string }>
          }
          const nodeNames = new Set((gltfJson.nodes ?? []).map((n) => n.name))
          const animNames = new Set((gltfJson.animations ?? []).map((a) => a.name))
          expect(nodeNames.has('hero_weapon_sword'), `${packId} missing separable hero_weapon_sword node`).toBe(true)
          expect(nodeNames.has('ha_Hand_L'), `${packId} missing ha_Hand_L socket node`).toBe(true)
          expect(nodeNames.has('ha_Hand_R'), `${packId} missing ha_Hand_R socket node`).toBe(true)
          for (const clipName of requiredHeroClips) {
            expect(animNames.has(clipName), `${packId} GLB missing animation ${clipName}`).toBe(true)
          }
        }
      }
      for (const forbidden of WUXIA_FORBIDDEN_POSES) {
        expect(entry.clips).not.toContain(forbidden)
      }
    }

    // Validate shared Vi Da Phuc Ma Con modular staff GLB (<= 500 KB) and shared 8-clip Hero anim pack (<= 1.2 MB).
    const staffWeaponGlb = assertSafeRelativePathString(WS3D_ROOT, 'weapons/wp4002a_staff.glb', 'weapons.staff')
    const staffAnimPackGlb = assertSafeRelativePathString(
      actorsDir,
      'anims/hero_anim_thieu_lam_con.glb',
      'actors.anims.staff',
    )
    if (checkBinaries) {
      assertValidGlbFile(staffWeaponGlb, 500 * 1024)
      assertValidGlbFile(staffAnimPackGlb, Math.round(1.2 * 1024 * 1024))
      const staffAnimBuf = fs.readFileSync(staffAnimPackGlb)
      const staffAnimJson = JSON.parse(
        staffAnimBuf.subarray(20, 20 + staffAnimBuf.readUInt32LE(12)).toString('utf8'),
      ) as {
        animations?: Array<{ name?: string }>
      }
      const staffAnimNames = new Set((staffAnimJson.animations ?? []).map((a) => a.name))
      for (const clipName of [
        'combat_idle_staff', 'attack_vd_dinh_giang_1', 'attack_vd_dinh_giang_2', 'attack_vd_dinh_giang_3',
        'skill_vd_hoanh_tao', 'skill_vd_lac_tinh', 'skill_vd_dat_ma_spin_stand_loop', 'skill_vd_dat_ma_spin_move_loop',
      ]) {
        expect(staffAnimNames.has(clipName), `hero_anim_thieu_lam_con.glb missing ${clipName}`).toBe(true)
      }
    }

    // Validate shared Nhien Moc Tu Bi Dao modular saber GLB (<= 500 KB) and shared 12-clip Hero anim pack (<= 1.2 MB).
    const saberWeaponGlb = assertSafeRelativePathString(WS3D_ROOT, 'weapons/wp3001a_saber.glb', 'weapons.saber')
    const saberAnimPackGlb = assertSafeRelativePathString(
      actorsDir,
      'anims/hero_anim_thieu_lam_dao.glb',
      'actors.anims.saber',
    )
    if (checkBinaries) {
      assertValidGlbFile(saberWeaponGlb, 500 * 1024)
      assertValidGlbFile(saberAnimPackGlb, Math.round(1.2 * 1024 * 1024))
      const saberAnimBuf = fs.readFileSync(saberAnimPackGlb)
      const saberAnimJson = JSON.parse(
        saberAnimBuf.subarray(20, 20 + saberAnimBuf.readUInt32LE(12)).toString('utf8'),
      ) as {
        animations?: Array<{ name?: string }>
      }
      const saberAnimNames = new Set((saberAnimJson.animations ?? []).map((a) => a.name))
      for (const clipName of [
        'combat_idle_saber', 'attack_nm_tu_bi_1', 'attack_nm_tu_bi_2', 'attack_nm_tu_bi_3',
        'attack_nm_phach_tuyet_1', 'attack_nm_phach_tuyet_2', 'attack_nm_phach_tuyet_3',
        'skill_nm_bat_phuong', 'skill_nm_khai_thien', 'skill_nm_nhat_thiem_dash',
        'skill_nm_nhat_thiem_reappear', 'skill_nm_tu_bi_roar',
      ]) {
        expect(saberAnimNames.has(clipName), `hero_anim_thieu_lam_dao.glb missing ${clipName}`).toBe(true)
      }
    }

    // Validate Vo Dang 3-kit modular sword GLB (wp2005a_sword.glb <= 500 KB) and shared Sword/Kiem-Chi (14) + Quyen (5) anim packs (<= 1.2 MB).
    const vdSwordWeaponGlb = assertSafeRelativePathString(WS3D_ROOT, 'weapons/wp2005a_sword.glb', 'weapons.vd_sword_2005a')
    const vdKiemAnimPackGlb = assertSafeRelativePathString(
      actorsDir,
      'anims/hero_anim_vo_dang_kiem.glb',
      'actors.anims.vo_dang_kiem',
    )
    const vdQuyenAnimPackGlb = assertSafeRelativePathString(
      actorsDir,
      'anims/hero_anim_vo_dang_quyen.glb',
      'actors.anims.vo_dang_quyen',
    )
    if (checkBinaries) {
      assertValidGlbFile(vdSwordWeaponGlb, 500 * 1024)
      assertValidGlbFile(vdKiemAnimPackGlb, Math.round(1.2 * 1024 * 1024))
      assertValidGlbFile(vdQuyenAnimPackGlb, Math.round(1.2 * 1024 * 1024))

      const vdKiemBuf = fs.readFileSync(vdKiemAnimPackGlb)
      const vdKiemJson = JSON.parse(
        vdKiemBuf.subarray(20, 20 + vdKiemBuf.readUInt32LE(12)).toString('utf8'),
      ) as { animations?: Array<{ name?: string }> }
      const vdKiemNames = new Set((vdKiemJson.animations ?? []).map((a) => a.name))
      for (const clipName of [
        'combat_idle_sword', 'parry_sword', 'parry_execute_sword',
        'attack_vd_lac_anh_022', 'skill_vd_luu_van_dash',
        'combat_idle_kiem_chi',
        'attack_vd_kiem_chi_1', 'attack_vd_kiem_chi_2', 'attack_vd_kiem_chi_3',
        'attack_vd_kiem_chi_4', 'attack_vd_kiem_chi_5', 'attack_vd_kiem_chi_6',
        'skill_vd_kc6_spin_cast', 'skill_vd_dap_hac_backleap',
      ]) {
        expect(vdKiemNames.has(clipName), `hero_anim_vo_dang_kiem.glb missing ${clipName}`).toBe(true)
      }
      for (const forbidden of WUXIA_FORBIDDEN_POSES) {
        expect(vdKiemNames.has(forbidden)).toBe(false)
      }

      const vdQuyenBuf = fs.readFileSync(vdQuyenAnimPackGlb)
      const vdQuyenJson = JSON.parse(
        vdQuyenBuf.subarray(20, 20 + vdQuyenBuf.readUInt32LE(12)).toString('utf8'),
      ) as { animations?: Array<{ name?: string }> }
      const vdQuyenNames = new Set((vdQuyenJson.animations ?? []).map((a) => a.name))
      for (const clipName of [
        'parry_vd_quyen_block',
        'attack_vd_du_long_counter',
        'attack_vd_du_than_counter',
        'skill_vd_di_hoa_taunt',
        'skill_vd_da_ty_station',
      ]) {
        expect(vdQuyenNames.has(clipName), `hero_anim_vo_dang_quyen.glb missing ${clipName}`).toBe(true)
      }
      for (const forbidden of WUXIA_FORBIDDEN_POSES) {
        expect(vdQuyenNames.has(forbidden)).toBe(false)
      }

      // Validate Vo Mon Da Cau Quyen 1:1 Hero anim pack + shared Co Long humanoid & Moc Nhan target hurt packs.
      const dcQuyenGlb = assertSafeRelativePathString(actorsDir, 'anims/hero_anim_vo_mon_quyen.glb', 'actors.anims.da_cau')
      const colongHurtGlb = assertSafeRelativePathString(actorsDir, 'anims/enemy_anim_colong_hurt.glb', 'actors.anims.colong_hurt')
      const mocNhanHurtGlb = assertSafeRelativePathString(actorsDir, 'anims/enemy_anim_moc_nhan_hurt.glb', 'actors.anims.moc_nhan_hurt')
      assertValidGlbFile(dcQuyenGlb, Math.round(1.2 * 1024 * 1024))
      assertValidGlbFile(colongHurtGlb, 600 * 1024)
      assertValidGlbFile(mocNhanHurtGlb, 480 * 1024)
      const readClipNames = (glbFile: string): Set<string> => {
        const b = fs.readFileSync(glbFile)
        const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { animations?: Array<{ name?: string }> }
        return new Set((j.animations ?? []).map((a) => a.name ?? ''))
      }
      const dcNames = readClipNames(dcQuyenGlb)
      for (const clipName of [
        'attack_dc_chinh_kich_l', 'attack_dc_chinh_kich_r', 'attack_dc_cau_quyen_r', 'attack_dc_cau_quyen_l', 'attack_dc_tan_phach_3',
      ]) {
        expect(dcNames.has(clipName), `hero_anim_vo_mon_quyen.glb missing ${clipName}`).toBe(true)
      }
      const hurtClips = [
        'hurt_colong_l1', 'hurt_colong_r1', 'hurt_colong_t1', 'hurt_colong_d1',
        'hurt_colong_b1', 'hurt_colong_bighurt', 'hurt_colong_burst', 'hurt_colong_die',
      ]
      const humHurtNames = readClipNames(colongHurtGlb)
      const mocHurtNames = readClipNames(mocNhanHurtGlb)
      for (const clipName of hurtClips) {
        expect(humHurtNames.has(clipName), `enemy_anim_colong_hurt.glb missing ${clipName}`).toBe(true)
        expect(mocHurtNames.has(clipName), `enemy_anim_moc_nhan_hurt.glb missing ${clipName}`).toBe(true)
      }
    }

    expect(NPC_ARCHETYPE_PACK_IDS).toHaveLength(34)
    for (const packId of NPC_ARCHETYPE_PACK_IDS) {
      const entry = parsed.data.packs[packId]
      expect(entry, `Missing NPC actor pack ${packId}`).toBeDefined()
      if (!entry) continue
      const npcGlbPath = assertSafeRelativePathString(actorsDir, entry.file, `actors.${packId}.file`)
      if (checkBinaries) {
        assertValidGlbFile(npcGlbPath, 3 * 1024 * 1024)
      }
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

  it('validates all 11 canonical proto zones, heightfields, slot registry, landscapes, and shared pool GLBs', () => {
    const checkBinaries = hasSyncedBinaryAssets()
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

      const meshDefs = Object.values(scene.meshes)
      expect(meshDefs.length, `${route.slug} mesh count`).toBeGreaterThanOrEqual(80)
      for (const def of meshDefs) {
        const glbPath = assertSafeRelativePathString(sharedDir, def.glb, `${route.slug}.mesh.${def.glb}`)
        if (checkedGlbs.has(glbPath)) continue
        checkedGlbs.add(glbPath)
        if (checkBinaries) {
          assertValidGlbFile(glbPath, 4 * 1024 * 1024)
        }
      }
    }
  })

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
    }
  })
})
