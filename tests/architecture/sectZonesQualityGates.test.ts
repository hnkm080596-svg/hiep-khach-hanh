// Stage 5 architecture & quality gates for the 4 Song-Ming Sect & Mountain Foot 3D zones.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { registerProductionZone, getWorldZone } from '@/core/world/WorldZoneRegistry'
import { GOLDEN_WORLD_BOSSES_BY_ID } from '@/data/dungeons/wuxiaDungeonsCatalog'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { Ws3dAssetCache } from '@/game/ws3d/ws3dAssets'
import { isAmbientWindSuppressedZone } from '@/game/ws3d/ws3dAmbientWindWeather'
import { Ws3dAtmosphereController } from '@/game/ws3d/ws3dAtmosphere'
import { buildWs3dGrassCarpet } from '@/game/ws3d/ws3dGrassCarpet'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import {
  resetKyNgoRitualSceneState,
  stepKyNgoRitualZoneEffects,
  triggerJadeStatueSlide,
} from '@/game/ws3d/ws3dKyNgoRitualHelper'
import { loadMountainCloudBanks, WS3D_MOUNTAIN_CLOUD_TEX_URL } from '@/game/ws3d/ws3dMountainClouds'
import { getProtoZoneRoute, PROTO_ZONE_CATALOG } from '@/game/ws3d/ws3dProtoCatalog'
import { createProtoCoordMapper, ws3dWutongSceneSchema } from '@/game/ws3d/ws3dProtoSchema'
import { getSectDisciplesForZone } from '@/game/ws3d/ws3dSectCrowdData'
import { ws3dSceneManifestSchema } from '@/game/ws3d/ws3dSchema'
import { createWs3dShaderUniforms } from '@/game/ws3d/ws3dShaders'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'
import { PROJECT_ROOT, readRepoFile } from './helpers/scanFiles'

const ORIGINAL_ZONES_DIR = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d', 'original_zones')
const MAPS_DIR = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d', 'maps')

const STAGE4_SECT_ZONE_SPECS = [
  { zoneId: 'zone_starter_courtyard', origSlug: 'thanh_phong_thon', scene3dSlug: 'thanh_phong_thon' },
  { zoneId: 'road_so_cap_giang_nam', origSlug: 'road_so_cap_giang_nam', scene3dSlug: 'road_so_cap_giang_nam' },
  { zoneId: 'town_lac_duong', origSlug: 'town_lac_duong', scene3dSlug: 'town_lac_duong' },
  { zoneId: 'sect_tung_son_thieu_lam', origSlug: 'thieu_lam', scene3dSlug: 'sect_tung_son_thieu_lam' },
  { zoneId: 'sect_vo_dang', origSlug: 'vo_dang', scene3dSlug: 'sect_vo_dang' },
  { zoneId: 'foot_thieu_lam', origSlug: 'foot_thieu_lam', scene3dSlug: 'foot_thieu_lam' },
  { zoneId: 'foot_vo_dang', origSlug: 'foot_vo_dang', scene3dSlug: 'foot_vo_dang' },
] as const

const WAVE6E_ZONE_SPECS = [
  { zoneId: 'vo_luong_son', origSlug: 'vo_luong_son', scene3dSlug: 'vo_luong_son' },
  { zoneId: 'dong_phu_vo_luong_son', origSlug: 'dong_phu_vo_luong_son', scene3dSlug: 'dong_phu_vo_luong_son' },
  { zoneId: 'dao_hiep_khach', origSlug: 'dao_hiep_khach', scene3dSlug: 'dao_hiep_khach' },
] as const

function inspectGlbHeaderAndImages(glbPath: string): {
  readonly bytes: number
  readonly embeddedImages: number
  readonly imageCount: number
} {
  const buf = fs.readFileSync(glbPath)
  expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF')
  const jsonLen = buf.readUInt32LE(12)
  const jsonText = buf.subarray(20, 20 + jsonLen).toString('utf8')
  const gltf = JSON.parse(jsonText) as {
    images?: Array<{ uri?: string; bufferView?: number }>
  }
  const images = gltf.images ?? []
  const embeddedImages = images.filter(
    (img) => img.bufferView !== undefined || typeof img.uri !== 'string' || img.uri.startsWith('data:'),
  ).length
  return { bytes: buf.byteLength, embeddedImages, imageCount: images.length }
}

describe('architecture: Stage 5 sect & mountain-foot quality gates', () => {
  it('validates all 4 original_zones (meshes >= 25 non-SM_, landscape < 300KB, 0 embedded GLB images, heightfield + scene3d parity)', () => {
    const hasBinaries = hasSyncedBinaryAssets()
    for (const spec of [...STAGE4_SECT_ZONE_SPECS, ...WAVE6E_ZONE_SPECS]) {
      const zoneDir = path.join(ORIGINAL_ZONES_DIR, spec.origSlug)
      const sceneJsonPath = path.join(zoneDir, 'scene.json')
      const landscapePath = path.join(zoneDir, 'landscape.glb')
      const hfPath = path.join(zoneDir, 'heightfield.json')
      const scene3dPath = path.join(MAPS_DIR, spec.scene3dSlug, 'scene3d.json')

      expect(fs.existsSync(sceneJsonPath), `Missing ${sceneJsonPath}`).toBe(true)
      expect(fs.existsSync(hfPath), `Missing ${hfPath}`).toBe(true)
      expect(fs.existsSync(scene3dPath), `Missing ${scene3dPath}`).toBe(true)

      const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(sceneJsonPath, 'utf8')) as unknown)
      const meshSlots = Object.keys(scene.meshes)
      expect(meshSlots.length, `${spec.origSlug} requires >= 25 mesh slots`).toBeGreaterThanOrEqual(25)
      for (const slot of meshSlots) {
        expect(slot.startsWith('SM_'), `Forbidden SM_ mesh slot: ${slot}`).toBe(false)
      }

      if (hasBinaries) {
        expect(fs.existsSync(landscapePath), `Missing ${landscapePath}`).toBe(true)
        const glbInfo = inspectGlbHeaderAndImages(landscapePath)
        expect(glbInfo.bytes, `${spec.origSlug}/landscape.glb exceeded 300 KB`).toBeLessThan(300 * 1024)
        expect(glbInfo.embeddedImages, `${spec.origSlug}/landscape.glb has embedded images`).toBe(0)
        expect(glbInfo.imageCount).toBeGreaterThan(0)
      }

      const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(hfPath, 'utf8')) as unknown))
      expect(hf.isWalkable(scene.anchors.spawn[0], scene.anchors.spawn[2])).toBe(true)

      const scene3d = ws3dSceneManifestSchema.parse(JSON.parse(fs.readFileSync(scene3dPath, 'utf8')) as unknown)
      expect(scene3d.zoneId).toBe(spec.zoneId)
      expect(scene3d.slug).toBe(spec.scene3dSlug)
      expect(scene3d.worldWidthM).toBeCloseTo(scene.boundsM.maxX - scene.boundsM.minX, 2)
      expect(scene3d.worldDepthM).toBeCloseTo(scene.boundsM.maxZ - scene.boundsM.minZ, 2)
    }
  })

  it('removes redundant 3D mountainCloudBanks from foothill zones while keeping painted background vista and sect_vo_dang clouds', async () => {
    for (const zoneId of ['foot_thieu_lam', 'foot_vo_dang'] as const) {
      const route = getProtoZoneRoute(zoneId)
      expect(route).not.toBeNull()
      expect(route?.biomeTheme.mountainCloudBanks ?? []).toHaveLength(0)
      expect(route?.biomeTheme.northParallaxBackdrop?.repeatX).toBe(1)
    }

    const sectRoute = getProtoZoneRoute('sect_vo_dang')!
    const sectLayers = sectRoute.biomeTheme.mountainCloudBanks ?? []
    expect(sectLayers.length, 'sect_vo_dang must retain >= 2 mountainCloudBanks layers').toBeGreaterThanOrEqual(2)
    for (const layer of sectLayers) {
      expect(layer.opacity).toBeGreaterThanOrEqual(0.72)
      expect(layer.opacity).toBeLessThanOrEqual(0.94)
    }

    const root = new THREE.Group()
    const excluded: THREE.Object3D[] = []
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 200]), 1, 1, THREE.RGBAFormat)
    const loadTextureSpy = vi.fn(async () => tex)
    const assetCache = { loadTexture: loadTextureSpy } as unknown as Ws3dAssetCache
    const waterReflection = { addExcludedObject: (obj: THREE.Object3D) => excluded.push(obj) } as never

    const handle = await loadMountainCloudBanks({
      root,
      assetCache,
      layers: sectLayers,
      waterReflection,
    })

    expect(handle).not.toBeNull()
    expect(loadTextureSpy).toHaveBeenCalledWith(
      expect.any(String),
      WS3D_MOUNTAIN_CLOUD_TEX_URL,
      expect.objectContaining({ repeat: true }),
    )
    expect(handle!.activeOnLowQuality).toBe(true)
    expect(handle!.layers.length).toBe(sectLayers.length)
    expect(excluded).toContain(handle!.root)
    for (const mesh of handle!.layers) {
      const mat = mesh.material as THREE.MeshBasicMaterial
      expect(mat.transparent).toBe(true)
      expect(mat.depthWrite).toBe(false)
      expect(mat.fog).toBe(false)
      expect(excluded).toContain(mesh)
    }
    const loaderSrc = readRepoFile('src/game/ws3d/ws3dProtoSceneLoader.ts')
    expect(loaderSrc).not.toMatch(/mountainClouds[^\n]*low/)
    handle!.dispose()
    tex.dispose()
  })

  it('places Shaolin & Wudang drill_martial training disciples on walkable ground clear of dummies and props', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }

    for (const spec of [
      { zoneId: 'sect_tung_son_thieu_lam', origSlug: 'thieu_lam', expectedPack: 'crowd_thieu_lam_de_tu' },
      { zoneId: 'sect_vo_dang', origSlug: 'vo_dang', expectedPack: 'crowd_vo_dang_de_tu' },
    ] as const) {
      const disciples = getSectDisciplesForZone(spec.zoneId)
      expect(disciples.length).toBeGreaterThanOrEqual(6)

      const zoneDef = DEFAULT_PRODUCTION_ZONE_ENTRIES.find((e) => e.id === spec.zoneId)!.zoneDef
      const sceneDir = path.join(ORIGINAL_ZONES_DIR, spec.origSlug)
      const scene = ws3dWutongSceneSchema.parse(
        JSON.parse(fs.readFileSync(path.join(sceneDir, 'scene.json'), 'utf8')) as unknown,
      )
      const hf = new Ws3dHeightfield(
        ws3dHeightfieldSchema.parse(
          JSON.parse(fs.readFileSync(path.join(sceneDir, scene.landscape.heightfieldUrl), 'utf8')) as unknown,
        ),
      )
      const mapper = createProtoCoordMapper(scene, zoneDef)

      for (const d of disciples) {
        expect(d.packId).toBe(spec.expectedPack)
        expect(d.pose).toBe('drill_martial')
        expect(hf.isWalkable(d.wx, d.wz), `${d.id} heightfield walkable`).toBe(true)
        const core = mapper.worldXZToCore(d.wx, d.wz)
        expect(isZonePointBlocked(zoneDef, core.x, core.y), `${d.id} bundle walkable`).toBe(false)

        for (const actor of scene.staticActors) {
          if (actor.id.startsWith('Inlay_') || actor.id.startsWith('Ground_')) continue
          const distM = Math.hypot(actor.pos[0] - d.wx, actor.pos[2] - d.wz)
          expect(distM, `${d.id} too close to ${actor.id}`).toBeGreaterThanOrEqual(1.2)
        }
        for (const npc of zoneDef.npcPlacements ?? []) {
          const nw = mapper.coreToWorldXZ(npc.position.x, npc.position.y)
          expect(Math.hypot(nw.wx - d.wx, nw.wz - d.wz), `${d.id} too close to ${npc.npcId}`).toBeGreaterThanOrEqual(1.5)
        }
      }
    }
  })

  it('keeps WorldZoneGraph pure with zero sectId branches and enforces Wudang boss/elder canon fixes', () => {
    const graphSrc = readRepoFile('src/core/world/WorldZoneGraph.ts')
    expect(graphSrc).not.toMatch(/thieu_lam|vo_dang|cai_bang|dao_hoa|ngu_doc/)

    expect(GOLDEN_WORLD_BOSSES_BY_ID.get('boss_gold_earth')?.zoneId).toBe('sect_vo_dang')

    const viLocale = JSON.parse(readRepoFile('src/locales/vi.json')) as {
      npc?: Record<string, { name?: string }>
    }
    expect(viLocale.npc?.vo_dang_truong_tung_khe?.name).toBe('Trương Tùng Khê')
  })

  it('suppresses procedural meadow grass carpet over blue-channel flagstone paths on elevated staircases', () => {
    const footScenePath = path.join(ORIGINAL_ZONES_DIR, 'foot_thieu_lam', 'scene.json')
    const footScene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(footScenePath, 'utf8')) as unknown)
    const elevatedHf = new Ws3dHeightfield({
      minX: -12,
      maxX: 12,
      minZ: -12,
      maxZ: 12,
      cellSizeM: 1.0,
      cols: 25,
      rows: 25,
      heights: Array.from({ length: 625 }, () => 1.5),
      walkable: Array.from({ length: 625 }, () => 1),
    })
    const croppedScene = {
      ...footScene,
      boundsM: { minX: -12, maxX: 12, minZ: -12, maxZ: 12, minY: 0, maxY: 8 },
      staticActors: [],
      instancedBatches: [],
      anchors: {
        ...footScene.anchors,
        playableBoundsM: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 },
      },
    }

    const flagstoneSplat = new THREE.DataTexture(new Uint8Array([24, 18, 224, 14]), 1, 1, THREE.RGBAFormat)
    const rootFlag = new THREE.Group()
    const uniforms = createWs3dShaderUniforms()
    const disposables: { dispose: () => void }[] = []
    const noGrassOnFlagstone = buildWs3dGrassCarpet({
      root: rootFlag,
      scene: croppedScene,
      heightfield: elevatedHf,
      splatTex: flagstoneSplat,
      grassAlbedoTex: null,
      groundRepeatM: 4,
      sharedUniforms: uniforms,
      disposables,
    })
    expect(noGrassOnFlagstone?.children ?? []).toHaveLength(0)

    const meadowSplat = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
    const rootMeadow = new THREE.Group()
    const meadowGrass = buildWs3dGrassCarpet({
      root: rootMeadow,
      scene: croppedScene,
      heightfield: elevatedHf,
      splatTex: meadowSplat,
      grassAlbedoTex: null,
      groundRepeatM: 4,
      sharedUniforms: uniforms,
      disposables,
    })
    expect((meadowGrass?.children ?? []).length).toBeGreaterThan(0)

    flagstoneSplat.dispose()
    meadowSplat.dispose()
    for (const d of disposables) d.dispose()
  })

  it.runIf(process.env.HKH_LEGACY_SQL === '1')('[legacy-sql] validates zone and progression migrations', () => {
    // Wave 6E/6G SQL migration parity check for vo_luong_son / dong_phu_vo_luong_son / dao_hiep_khach and kn_07..kn_09.
    const sqlPath = path.join(PROJECT_ROOT, 'legacy', 'supabase-online', 'supabase', 'migrations', '202612150001_wuxia_ky_ngo_async_director.sql')
    const sql = fs.readFileSync(sqlPath, 'utf8')
    expect(sql).toContain("WHEN 'vo_luong_son' THEN 'unlocked_vo_luong_son'")
    expect(sql).toContain("WHEN 'dong_phu_vo_luong_son' THEN 'unlocked_vo_luong_son'")
    expect(sql).toContain("WHEN 'dao_hiep_khach' THEN 'unlocked_dao_hiep_khach'")
    expect(sql).toContain('kn_09a_share_silver_food')
    expect(sql).toContain('kn_09b_drink_laba_porridge')
    expect(sql).toContain('kn_09c_trace_raw_strokes')
    expect(sql).toContain('kn_09d_duel_stone_phantom')
    expect(sql).toContain('_ky_ngo_realm_base_hp')
    expect(sql).toContain('1.0463')
    expect(sql).toContain('est_du_resist')
    expect(sql).toContain('is_poison_immune')
    expect(sql).toContain('has_wu_xing')
    expect(sql).toContain('player_wallets')
    expect(sql).toContain('kyNgo.steps.kn_09d.outcomeGateBlocked')
    expect(sql).toContain('kn_07a_solve_lac_thu')
    expect(sql).toContain('kn_07b_follow_crane_mist')
    expect(sql).toContain('ky_ngo_7b_opened_cavern')
    expect(sql).toContain('kn_07c_kneel_100')
    expect(sql).toContain('kn_07c_inspect_pedestal')
    expect(sql).toContain('kn_07c_statue_trap')
    expect(sql).toContain('_ky_ngo_step_required_story_flags')
    expect(sql).toContain("ARRAY['unlocked_vo_luong_son', 'ky_ngo_7b_opened_cavern']")
    expect(sql).toContain("ARRAY['unlocked_dao_hiep_khach']")

    // Phuong An 2 SQL migration parity: smooth HP/MP curves + organic step predicates replacing min_realm gates.
    const sqlPa2Path = path.join(PROJECT_ROOT, 'legacy', 'supabase-online', 'supabase', 'migrations', '202612200001_wuxia_phuong_an_2_organic_growth.sql')
    const sqlPa2 = fs.readFileSync(sqlPa2Path, 'utf8')
    expect(sqlPa2).toContain('_ky_ngo_smooth_base_hp')
    expect(sqlPa2).toContain('0.057')
    expect(sqlPa2).toContain('_ky_ngo_smooth_base_mp')
    expect(sqlPa2).toContain('0.0056')
    expect(sqlPa2).toContain('_ky_ngo_step_organic_requirements')
    expect(sqlPa2).toContain("WHEN 'kn_06b' THEN 'cam_nghe'")
    expect(sqlPa2).toContain("WHEN 'kn_07a' THEN 'ky_nghe'")
    expect(sqlPa2).toContain("WHEN 'kn_07b' THEN 35.0")
    expect(sqlPa2).toContain("WHEN 'kn_08a' THEN 75.0")
    expect(sqlPa2).toContain("WHEN 'kn_08c' THEN 90.0")
    expect(sqlPa2).toContain('min_self_nei_li')
    expect(sqlPa2).toContain('min_six_art_key')
    expect(sqlPa2).toContain('ky_ngo_roll_or_fetch_v1')
  })

  it('enables enableFourSeasons across all 17 PROTO_ZONE_CATALOG entries for global weather/season tuning', () => {
    const routes = Object.values(PROTO_ZONE_CATALOG)
    expect(routes).toHaveLength(17)
    for (const route of routes) {
      expect(route.biomeTheme.enableFourSeasons, `${route.zoneId} missing enableFourSeasons: true`).toBe(true)
    }
    // Interior subterranean cavern suppresses outdoor wind/snow/leaf weather particles cleanly.
    expect(isAmbientWindSuppressedZone('dong_phu_vo_luong_son')).toBe(true)
    expect(isAmbientWindSuppressedZone('vo_luong_son')).toBe(false)
    expect(isAmbientWindSuppressedZone('dao_hiep_khach')).toBe(false)

    // Wave 6E + Wave 6G bespoke kit GLBs must also keep 0 embedded images!
    if (hasSyncedBinaryAssets()) {
      const kitMeshDir = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d', 'original_kits', 'core_song_ming', 'meshes')
      for (const glbName of [
        'vls_lac_thu_altar.glb',
        'vls_jade_cliff_wall.glb',
        'vls_cavern_mouth_arch.glb',
        'vls_cavern_vault_walls.glb',
        'vls_lang_hoan_bookshelf.glb',
        'vls_jade_maiden_statue.glb',
        'vls_bo_doan_cushion.glb',
        'vls_bac_minh_rune_floor.glb',
        'vls_bac_minh_pillar.glb',
        'dhk_black_sail_boat.glb',
        'dhk_banquet_hall_facade.glb',
        'dhk_laba_cauldron.glb',
        'dhk_envoy_banner.glb',
        'dhk_thai_huyen_wall.glb',
      ]) {
        const info = inspectGlbHeaderAndImages(path.join(kitMeshDir, glbName))
        expect(info.embeddedImages, `${glbName} must have 0 embedded images`).toBe(0)
        expect(info.imageCount, `${glbName} must reference external textures`).toBeGreaterThan(0)
      }
    }

    // Interior cavern weather suppression: winter snow, autumn leaves, spring blossoms & rain clamp to 'clear' inside dong_phu_vo_luong_son!
    const fakeCache = {
      loadFxManifest: async () => null,
      loadTexture: async () => new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat),
    } as unknown as Ws3dAssetCache
    const indoorAtmos = new Ws3dAtmosphereController(
      fakeCache,
      'clear',
      { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      [],
      [],
      [],
      () => 0,
      { zoneId: 'dong_phu_vo_luong_son' },
    )
    const dayState = {
      phase: 'day',
      nightFactor: 0,
      sunDir: new THREE.Vector3(0.4, 0.7, 0.5),
      tintColor: new THREE.Color(0xffffff),
      fogColor: new THREE.Color(0x223344),
    } as never
    indoorAtmos.setSeason('winter')
    indoorAtmos.update(0.016, 1.0, new THREE.Vector3(), 'biome', dayState, 0.5, 0)
    expect(indoorAtmos.getActiveWeatherKind()).toBe('clear')
    expect(indoorAtmos.getGpuSnowCount()).toBe(0)
    indoorAtmos.setSeason('autumn')
    indoorAtmos.update(0.016, 2.0, new THREE.Vector3(), 'snow', dayState, 0.5, 0)
    expect(indoorAtmos.getActiveWeatherKind()).toBe('clear')
    expect(indoorAtmos.getGpuSnowCount()).toBe(0)
    indoorAtmos.update(0.016, 3.0, new THREE.Vector3(), 'falling-leaves', dayState, 0.5, 0)
    expect(indoorAtmos.getActiveWeatherKind()).toBe('clear')
    indoorAtmos.dispose()

    // Frozen static actor matrix rebuild: JadeMaiden_Statue_Main & child meshes must slide visually even after freezeStaticMatrices (matrixAutoUpdate=false AND matrixWorldAutoUpdate=false)!
    resetKyNgoRitualSceneState()
    const zoneRoot = new THREE.Group()
    const statue = new THREE.Group()
    statue.name = 'JadeMaiden_Statue_Main'
    statue.position.set(0, 0, 5.2)
    const statueMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial())
    statue.add(statueMesh)
    zoneRoot.add(statue)
    zoneRoot.updateMatrixWorld(true)
    zoneRoot.traverse((obj) => {
      obj.matrixAutoUpdate = false
      obj.matrixWorldAutoUpdate = false
    })
    expect(statue.matrixWorld.elements[12]).toBeCloseTo(0, 4)
    expect(statueMesh.matrixWorld.elements[12]).toBeCloseTo(0, 4)
    triggerJadeStatueSlide(1.65, 1.0)
    stepKyNgoRitualZoneEffects(zoneRoot, 0.5)
    expect(statue.matrixWorld.elements[12]).toBeCloseTo(0.825, 3)
    expect(statueMesh.matrixWorld.elements[12]).toBeCloseTo(0.825, 3)
    stepKyNgoRitualZoneEffects(zoneRoot, 0.6)
    expect(statue.matrixWorld.elements[12]).toBeCloseTo(1.65, 3)
    expect(statueMesh.matrixWorld.elements[12]).toBeCloseTo(1.65, 3)
    // Re-triggering after completion must not drift further.
    triggerJadeStatueSlide(1.65, 1.0)
    stepKyNgoRitualZoneEffects(zoneRoot, 1.0)
    expect(statue.matrixWorld.elements[12]).toBeCloseTo(1.65, 3)
    statueMesh.geometry.dispose()
    ;(statueMesh.material as THREE.Material).dispose()
    resetKyNgoRitualSceneState()
  })

  it('enforces Stage 4 meadow splat G=0, Thieu Lam enclosure & South void & Y-fork, Vo Dang 3D stepped stairs & clearings', () => {
    const decodeRgbaPng = (pngPath: string): { width: number; height: number; data: Uint8Array } => {
      const raw = fs.readFileSync(pngPath)
      let pos = 8
      let width = 0
      let height = 0
      const idats: Buffer[] = []
      while (pos < raw.length) {
        const len = raw.readUInt32BE(pos)
        const tag = raw.subarray(pos + 4, pos + 8).toString('ascii')
        const body = raw.subarray(pos + 8, pos + 8 + len)
        if (tag === 'IHDR') {
          width = body.readUInt32BE(0)
          height = body.readUInt32BE(4)
        } else if (tag === 'IDAT') {
          idats.push(body)
        } else if (tag === 'IEND') {
          break
        }
        pos += 12 + len
      }
      const inflated = zlib.inflateSync(Buffer.concat(idats))
      const stride = width * 4
      const out = new Uint8Array(width * height * 4)
      for (let y = 0; y < height; y += 1) {
        const rowStart = y * (1 + stride)
        const fType = inflated[rowStart]!
        const outRow = y * stride
        for (let x = 0; x < stride; x += 1) {
          const val = inflated[rowStart + 1 + x]!
          const a = x >= 4 ? out[outRow + x - 4]! : 0
          const b = y > 0 ? out[outRow - stride + x]! : 0
          const c = x >= 4 && y > 0 ? out[outRow - stride + x - 4]! : 0
          let recon = val
          if (fType === 1) recon = (val + a) & 0xff
          else if (fType === 2) recon = (val + b) & 0xff
          else if (fType === 3) recon = (val + ((a + b) >> 1)) & 0xff
          else if (fType === 4) {
            const p = a + b - c
            const pa = Math.abs(p - a)
            const pb = Math.abs(p - b)
            const pc = Math.abs(p - c)
            const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
            recon = (val + pr) & 0xff
          }
          out[outRow + x] = recon
        }
      }
      return { width, height, data: out }
    }

    const loadZone = (slug: string) => {
      const dir = path.join(ORIGINAL_ZONES_DIR, slug)
      const scene = ws3dWutongSceneSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'scene.json'), 'utf8')) as unknown)
      const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, 'heightfield.json'), 'utf8')) as unknown))
      return { dir, scene, hf }
    }

    const hasBinaries = hasSyncedBinaryAssets()

    // 1. All 4 maps: clean dtd_meadow_grass.png, groundRepeatM=7, zero G=22 Bayer speckles, GLB < 300KB
    for (const spec of STAGE4_SECT_ZONE_SPECS) {
      const { dir, scene } = loadZone(spec.origSlug)
      expect(scene.landscape.albedoTexture).toBe('textures/dtd_meadow_grass.png')
      expect(scene.landscape.groundRepeatM).toBe(7)
      if (hasBinaries) {
        expect(fs.statSync(path.join(dir, 'landscape.glb')).size).toBeLessThan(300 * 1024)
        const { data } = decodeRgbaPng(path.join(dir, 'splat.png'))
        const grassGreens: number[] = []
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! > 200 && data[i + 2]! < 50) grassGreens.push(data[i + 1]!)
        }
        grassGreens.sort((a, b) => a - b)
        expect(grassGreens.length).toBeGreaterThan(1000)
        expect(grassGreens[Math.floor(grassGreens.length / 2)]).toBe(0)
      }
    }

    // 2. Thieu Lam: VoidBlack_South in GLB, obstacles, South void clean, East Wing enclosed, Y-fork divider, NW combat clear
    const tl = loadZone('thieu_lam')
    if (hasBinaries) {
      const tlGlb = fs.readFileSync(path.join(tl.dir, 'landscape.glb'))
      const tlGlbJson = tlGlb.subarray(20, 20 + tlGlb.readUInt32LE(12)).toString('utf8')
      expect(tlGlbJson).toContain('VoidBlack_South')
      expect(tlGlbJson).toContain('mat_void_black')
    }
    const tlBundle = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'data', 'maps', 'sect_tung_son_thieu_lam.bundle.json'), 'utf8'),
    ) as { worldGeometry: { projectedObstacles: Array<{ id: string }> } }
    const tlObsIds = new Set(tlBundle.worldGeometry.projectedObstacles.map((o) => o.id))
    for (const reqObs of ['VoidBlock_S_W', 'VoidBlock_S_E', 'VoidBlock_S_C', 'HauSon_ForkDivider_Island']) {
      expect(tlObsIds.has(reqObs), `thieu_lam missing obstacle ${reqObs}`).toBe(true)
    }
    const tangXaEast = tl.scene.staticActors.find((a) => a.id === 'TangXa_EastArm')
    expect(tangXaEast?.pos[0]).toBe(49.5)
    const tlActorIds = new Set(tl.scene.staticActors.map((a) => a.id))
    for (const reqWall of ['Wall_EW_N_0', 'Wall_EW_E_0', 'Wall_EW_S_0', 'Corner_EW_SW_Tee']) {
      expect(tlActorIds.has(reqWall), `thieu_lam missing East Wing enclosure actor ${reqWall}`).toBe(true)
    }
    const inSouthVoid = (wx: number, wz: number) => wz > 32.0 && !(wx >= -6.8 && wx <= 2.8 && wz <= 37.8)
    for (const actor of tl.scene.staticActors) {
      expect(inSouthVoid(actor.pos[0], actor.pos[2]), `staticActor ${actor.id} inside South Void`).toBe(false)
    }
    for (const batch of tl.scene.instancedBatches) {
      for (const xf of batch.transforms) {
        expect(inSouthVoid(xf[0]!, xf[2]!), `instancedBatch ${batch.meshSlot} inside South Void`).toBe(false)
      }
    }
    expect(tl.hf.isWalkable(-2, 35)).toBe(true)
    expect(tl.hf.isWalkable(-20, 36)).toBe(false)
    expect(tl.hf.isWalkable(20, 36)).toBe(false)
    expect(tl.hf.isWalkable(-2, 42)).toBe(false)
    expect(tl.hf.isWalkable(-2, -32)).toBe(false)
    expect(tl.hf.isWalkable(-12, -28)).toBe(true)
    expect(tl.hf.isWalkable(8, -28)).toBe(true)
    for (const wx of [-48, -44, -40]) {
      for (const wz of [-35, -26, -17]) {
        expect(tl.hf.isWalkable(wx, wz), `NW clearing (${wx},${wz}) blocked`).toBe(true)
      }
    }

    // 3. Vo Dang: courtyard Z in [-12..0] flat Y=0 (no ramp_approach), stepped stair landings + vd_stair_balustrade
    const vd = loadZone('vo_dang')
    expect(vd.hf.sampleHeight(-13.5, -6)).toBe(0)
    expect(vd.hf.sampleHeight(-13.5, -18.5)).toBeCloseTo(1.0, 2)
    expect(vd.hf.sampleHeight(-13.5, -26.0)).toBeCloseTo(2.0, 2)
    expect(vd.hf.sampleHeight(-3.5, -34.0)).toBeCloseTo(3.9, 2)
    expect(vd.hf.sampleHeight(3.5, -34.0)).toBeCloseTo(4.8, 2)
    expect(vd.scene.staticActors.some((a) => a.meshSlot === 'vd_stair_balustrade')).toBe(true)
    expect(vd.scene.staticActors.some((a) => a.meshSlot === 'vd_stair_balustrade_5')).toBe(true)
    for (const wx of [-49, -45, -41.5]) {
      for (const wz of [-28, -5, 14]) {
        expect(vd.hf.isWalkable(wx, wz), `Vo Dang West clearing (${wx},${wz}) blocked`).toBe(true)
      }
    }

    // 3b. Vo Dang Phase 2: closed North/NW summit balustrade & 6 stone planters on courtyard/plateau
    const vdBundle = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'src', 'data', 'maps', 'sect_vo_dang.bundle.json'), 'utf8'),
    ) as { worldGeometry: { projectedObstacles: Array<{ id: string }> } }
    const vdObsIds = new Set(vdBundle.worldGeometry.projectedObstacles.map((o) => o.id))
    for (const reqObs of ['Bal_Top_W2', 'Bal_Top_W3', 'Bal_Top_N0', 'Bal_Top_N1', 'Bal_Top_N2', 'Bal_Top_N3', 'StairNook_Seal', 'Pavilion_VongVanTraDinh_Col_0', 'Pavilion_VongVanTraDinh_Col_7']) {
      expect(vdObsIds.has(reqObs), `vo_dang missing obstacle ${reqObs}`).toBe(true)
    }
    for (const wz of [-34.25, -34.0, -33.75]) {
      expect(vd.hf.isWalkable(-18.25, wz), `vo_dang VongVan East entrance (-18.25,${wz}) blocked`).toBe(true)
    }
    expect(vd.hf.isWalkable(-3.5, -34.0), 'vo_dang Leg2 corridor (-3.5,-34.0) blocked').toBe(true)
    const vdPlanterExpected: Record<string, string> = {
      Peach_Courtyard_W: 'gh_planter_peach',
      Peach_Courtyard_E: 'gh_planter_peach',
      Bamboo_DuocLu_N: 'gh_planter_bamboo',
      Bamboo_DaoTang_N: 'gh_planter_bamboo',
      Ginkgo_Top_W: 'gh_planter_ginkgo',
      Ginkgo_Top_E: 'gh_planter_ginkgo',
    }
    for (const [actorId, expectedSlot] of Object.entries(vdPlanterExpected)) {
      const actor = vd.scene.staticActors.find((a) => a.id === actorId)
      expect(actor?.meshSlot, `${actorId} must use planter ${expectedSlot}`).toBe(expectedSlot)
    }

    // 4. Mountain Foot maps: carved 4.2m x 20.0m stair (-75% area), 5-step balustrades, compact Co Long Dich Tram, 4 terraced camp clearings, hearths, flames, 0 gates & 0 lanterns
    for (const footSlug of ['foot_thieu_lam', 'foot_vo_dang']) {
      const f = loadZone(footSlug)
      expect(f.scene.staticActors.some((a) => a.meshSlot === 'vd_stair_balustrade_5')).toBe(true)
      expect(f.scene.staticActors.some((a) => a.meshSlot === 'gh_relay_horse_stable')).toBe(false)
      expect(
        f.scene.staticActors.some((a) => ['tl_paifang_arch', 'vd_paifang_arch', 'cl_stone_archway'].includes(a.meshSlot)),
        `${footSlug} must have 0 gates/archways`,
      ).toBe(false)
      expect(
        f.scene.staticActors.some((a) => a.meshSlot.startsWith('cl_lamp_') || a.meshSlot === 'cm_stone_lantern_post'),
        `${footSlug} must have 0 lanterns`,
      ).toBe(false)
      for (const reqSlot of ['cl_relay_horse', 'cl_relay_carriage', 'cl_road_signpost', 'cl_camp_shed', 'cl_camp_tent_hq', 'cl_camp_palisade_a', 'cl_campfire_logs']) {
        expect(f.scene.staticActors.some((a) => a.meshSlot === reqSlot), `${footSlug} missing ${reqSlot}`).toBe(true)
      }
      if (footSlug === 'foot_thieu_lam') {
        expect(f.scene.waterPlanes.length).toBe(0)
      } else {
        expect(f.scene.staticActors.some((a) => a.meshSlot === 'cm_flat_plank_bridge')).toBe(true)
        expect(f.scene.waterPlanes.length).toBeGreaterThanOrEqual(1)
        expect(f.hf.isWalkable(-11.2, 13.0), 'foot_vo_dang cm_flat_plank_bridge center must be walkable').toBe(true)
      }
      expect(f.scene.hearthZones?.length ?? 0).toBe(4)
      expect(f.scene.fxBillboards?.length ?? 0).toBeGreaterThanOrEqual(8)
      expect(f.scene.anchors.npcs.some((n) => n.id === 'npc_tram_dich' && n.role === 'relay_station')).toBe(true)
      expect(f.hf.isWalkable(0, -21.5), `${footSlug} return spawn (0,-21.5) blocked`).toBe(true)
      expect(f.hf.sampleHeight(0, 0.0)).toBeCloseTo(0.0, 2)
      expect(f.hf.sampleHeight(0, -11.6)).toBeCloseTo(1.0, 2)
      expect(f.hf.sampleHeight(0, -16.8)).toBeCloseTo(2.0, 2)
      expect(f.hf.sampleHeight(0, -22.5)).toBeCloseTo(3.0, 2)
      for (const [cx, cz] of [[-17.5, -8.5], [-17.0, 12.5], [17.5, 13.0], [18.2, -6.5]] as const) {
        expect(f.hf.isWalkable(cx, cz), `${footSlug} camp clearing (${cx},${cz}) blocked`).toBe(true)
        expect(f.hf.sampleHeight(cx, cz), `${footSlug} camp clearing (${cx},${cz}) expected elevated terrace`).toBeGreaterThan(0.3)
      }
    }

    // 5. All original_zones: 0 pale green-topped limestone blocks, strictly orthogonal gh_planter_* bases
    const forbiddenPaleRocks = new Set(['cm_cliff_limestone_block_a', 'cm_cliff_limestone_block_b'])
    const orthogonalYawError = (qy: number, qw: number): number => {
      const yawDeg = Math.abs((2 * Math.atan2(qy, qw) * 180) / Math.PI)
      const rem = yawDeg % 90
      return Math.min(rem, 90 - rem)
    }
    for (const slug of ['du_tien_dao', 'gia_hung', 'thieu_lam', 'vo_dang', 'foot_thieu_lam', 'foot_vo_dang', 'thanh_phong_thon', 'vo_luong_son', 'dong_phu_vo_luong_son', 'dao_hiep_khach']) {
      const { scene } = loadZone(slug)
      for (const slot of Object.keys(scene.meshes)) {
        expect(forbiddenPaleRocks.has(slot), `${slug} contains forbidden pale rock mesh slot ${slot}`).toBe(false)
      }
      for (const actor of scene.staticActors) {
        expect(forbiddenPaleRocks.has(actor.meshSlot), `${slug}/${actor.id} uses forbidden pale rock`).toBe(false)
        if (actor.meshSlot.startsWith('gh_planter_')) {
          expect(orthogonalYawError(actor.quat[1]!, actor.quat[3]!), `${slug}/${actor.id} planter rotation not orthogonal`).toBeLessThan(0.01)
        }
      }
      for (const batch of scene.instancedBatches) {
        expect(forbiddenPaleRocks.has(batch.meshSlot), `${slug} batch uses forbidden pale rock`).toBe(false)
        if (batch.meshSlot.startsWith('gh_planter_')) {
          for (const xf of batch.transforms) {
            expect(orthogonalYawError(xf[4]!, xf[6]!), `${slug}/${batch.meshSlot} planter instance not orthogonal`).toBeLessThan(0.01)
          }
        }
      }
    }
  })
})
