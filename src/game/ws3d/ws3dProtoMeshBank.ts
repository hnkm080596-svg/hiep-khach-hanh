// GLB mesh template bank, shared GLTF texture cache plugin, smooth/pixel texture config, and occluder classifiers.

import * as THREE from 'three'
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from './ws3dHeightfield'
import type { Ws3dSeasonFoliageKind } from './ws3dLivingWorldTypes'
import { parseGlbBuffer } from './ws3dOcclusion'
import { PROTO_SHARED_ASSET_DIR, type ProtoZoneRoute } from './ws3dProtoCatalog'
import { ws3dWutongSceneSchema, type Ws3dProtoMeshDef, type Ws3dWutongScene } from './ws3dProtoSchema'
import {
  applyWsArchShader, applyWsDepthWindShader, applyWsWaterfallShader,
  WS3D_SNOW_PROFILE, type Ws3dArchShaderOptions, type Ws3dShaderUniforms, type Ws3dSnowProfile,
} from './ws3dShaders'

const NON_OCCLUDING_BUILDING_TOKENS = [
  'bridge', 'qiao', 'gate', 'meng', 'arch', 'paifang', 'stair', 'taijie',
  'step', 'floor', 'ground', 'road', 'path', 'fence', 'railing', 'dock', 'pier', 'fishing_ledge', 'lantern', 'deng', 'wall_low',
]
const WALKABLE_SURFACE_TOKENS = [
  'bridge', 'qiao', 'stair', 'taijie', 'step', 'floor', 'ground_road', 'road', 'path', 'dock', 'pier', 'fishing_ledge', 'platform', 'terrace', 'grasstop',
]
const BOAT_INTERACTIVE_TOKENS = ['xiaochuan', 'boat', 'ferry', 'chuan_dock']
const NON_BOAT_DOCK_TOKENS = ['wooden_boat_dock', 'boat_dock', 'boatdock', 'ferry_pavilion', 'ferry_dock_pavilion']
const LOW_GROUND_COVER_GLB_RE =
  /(grass|flower|azalea|rapeseed|plume|reed|weed|clover|fern|moss|petal|heye|hehua|lotus|huacao|yanshicao|gouweicao|huacong|tianyeshuisu|changzacao|cheqiancao|maocao|yvlinzhiwu|zacao|zhizihua|shisuan|silan|jialianqiao|juhua|zihuadiding|luwei|cujiangcao|fengguncao|sanweikui|zhoulv|dmzb)/i
const MEADOW_GRASS_PARTING_RE =
  /(?:dtd_grass_tuft|cm_grass_tuft|ws_grass|sm_zacao|sm_changzacao|sm_cheqiancao|sm_gaibang_maocao|sm_gouweicao|sm_jn_yanshicao|(?:sm_grass_11|sm_hd_huacao017|sm_hd_huacao019)(?=$|[^0-9]))/i
const LOTUS_PAD_RE = /(heye|hehua|lotus)/i
const SPRING_SUMMER_FLOWER_RE = /(dtd_wildflower_tuft|cm_wildflower_reed_a|wildflower_tuft|wildflower_reed_a)/i
const SHORE_REED_RE = /(shore_reed|wildflower_reed_b|sm_grass_14|tianyeshuisu|luwei|tall_grass_plume|\breed\b)/i
const FERN_COVER_RE =
  /(fern|sm_hd_huacao(?:001|002|004|006|012)|sm_nj_huacao(?:028|029|030|031|042|044)|sm_nj_yvlinzhiwu(?:009|046|067))(?=$|[^0-9])/i
const SPRING_FLOWER_RE =
  /(spring_rapeseed_patch|azalea|flower|sm_huacong|sm_zhizihua|sm_shisuan|sm_silan|sm_jialianqiao|sm_juhua|sm_zihuadiding|sm_hua_|sm_hd_huacao|sm_nj_huacao|sm_nj_yvlinzhiwu)/i
const BAMBOO_ZHUZI_SLOT_RE = /(?:^|[\\/])sm_zhuzi\d+/i
const NON_FOLIAGE_HOMONYM_RE = /(shizhuzi|muzhuzi|shineizhuzi|sheineizhuzi|qiangbizhuzi|zhaidaozhuzi|dengzhuzi|weilan|wdzhuzi|sn_zhuzi|ltem_zhuzi|wuxianjiao_zhuzi|gongzhuo|taijie|muban|tinzi)/i
const NON_WALKABLE_STRUCTURE_RE = /(balustrade|railing|weilan|corral_fence|corral_post|courtyard_wall)/i
const NON_FOLIAGE_SUBMAT_RE = /(seawall|bluestone|curb|planter_soil|walnut_timber|gh_.*soil|gh_.*timber|gh_.*stone)/i

export type Ws3dGroundCoverClass =
  | 'meadow_grass'
  | 'spring_flower'
  | 'spring_summer_flower'
  | 'spring_petal'
  | 'shore_reed'
  | 'fern'
  | 'hanging_vine'

export const WS3D_GROUND_COVER_CLASSES = {
  MEADOW_GRASS: 'meadow_grass',
  SPRING_FLOWER: 'spring_flower',
  SPRING_SUMMER_FLOWER: 'spring_summer_flower',
  SPRING_PETAL: 'spring_petal',
  SHORE_REED: 'shore_reed',
  FERN: 'fern',
  HANGING_VINE: 'hanging_vine',
} as const

export const WS3D_GROUND_COVER_USER_DATA_KEYS = {
  meshSlot: 'ws3dMeshSlot',
  groundCoverClass: 'ws3dGroundCoverClass',
  isLowGroundCover: 'ws3dIsLowGroundCover',
} as const

export function isProtoMeshTrueFoliage(
  meshSlot: string,
  meshDef?: Pick<Ws3dProtoMeshDef, 'glb' | 'category' | 'isFoliage'>,
  batchIsFoliage = false,
): boolean {
  const rawFlag = batchIsFoliage || Boolean(meshDef?.isFoliage) || meshDef?.category === 'foliage'
  if (!rawFlag) return false
  const haystack = `${meshSlot} ${meshDef?.glb ?? ''}`.toLowerCase()
  if (NON_FOLIAGE_HOMONYM_RE.test(haystack)) return false
  if (haystack.includes('zhuzi') && !BAMBOO_ZHUZI_SLOT_RE.test(meshSlot.trim()) && !BAMBOO_ZHUZI_SLOT_RE.test(meshDef?.glb ?? '')) {
    return false
  }
  return true
}

export function resolveProtoGroundCoverClass(
  meshSlot: string,
  meshDef?: Pick<Ws3dProtoMeshDef, 'glb' | 'category' | 'isFoliage' | 'isInteractiveGrass'>,
): Ws3dGroundCoverClass | null {
  const haystack = `${meshSlot} ${meshDef?.glb ?? ''}`.toLowerCase()
  if (haystack.includes('hanging') && haystack.includes('vine')) return WS3D_GROUND_COVER_CLASSES.HANGING_VINE
  if (meshDef && !isProtoMeshTrueFoliage(meshSlot, meshDef, false)) return null
  if (LOTUS_PAD_RE.test(haystack)) return null
  if (haystack.includes('petal')) return WS3D_GROUND_COVER_CLASSES.SPRING_PETAL
  if (SPRING_SUMMER_FLOWER_RE.test(haystack)) return WS3D_GROUND_COVER_CLASSES.SPRING_SUMMER_FLOWER
  if (SHORE_REED_RE.test(haystack)) return WS3D_GROUND_COVER_CLASSES.SHORE_REED
  if (FERN_COVER_RE.test(haystack)) return WS3D_GROUND_COVER_CLASSES.FERN
  if (MEADOW_GRASS_PARTING_RE.test(haystack) || haystack.includes('clover')) return WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS
  if (SPRING_FLOWER_RE.test(haystack)) return WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER
  return null
}

export interface ProtoMeshPart {
  readonly slotIndex: number; readonly meshName?: string; readonly geometry: THREE.BufferGeometry
  readonly localMatrix: THREE.Matrix4; readonly baseMaterial: THREE.MeshStandardMaterial; readonly embeddedTextures: readonly THREE.Texture[]
}

export interface ProtoZonePayload {
  readonly route: ProtoZoneRoute; readonly scene: Ws3dWutongScene; readonly heightfield: Ws3dHeightfield
}

export function isProtoActorSolidOccluder(meshSlot: string, category: string, actorId: string): boolean {
  if (category.trim().toLowerCase() !== 'building') return false
  const haystack = `${meshSlot} ${actorId}`.toLowerCase()
  return !NON_OCCLUDING_BUILDING_TOKENS.some((tok) => haystack.includes(tok))
}

const WALKABLE_STRUCTURE_IN_BUILDING_RE = /(bridge|qiao|stair|taijie|dock|pier)/i
const NON_WALKABLE_FLORA_HOMONYM_RE = /(jialianqiao|lianqiao|xianrenqiu|qiaomu)/i

export function isProtoActorWalkableSurface(meshSlot: string, category: string): boolean {
  const cat = category.toLowerCase()
  if (cat === 'rock' || cat === 'foliage' || cat === 'water') {
    return false
  }
  if (NON_WALKABLE_STRUCTURE_RE.test(meshSlot) || NON_WALKABLE_FLORA_HOMONYM_RE.test(meshSlot)) {
    return false
  }
  if (cat === 'building' && !WALKABLE_STRUCTURE_IN_BUILDING_RE.test(meshSlot)) {
    return false
  }
  const haystack = `${cat} ${meshSlot}`.toLowerCase()
  return WALKABLE_SURFACE_TOKENS.some((tok) => haystack.includes(tok))
}

export function isProtoActorBoat(meshSlot: string, actorId: string): boolean {
  const haystack = `${meshSlot} ${actorId}`.toLowerCase()
  if (NON_BOAT_DOCK_TOKENS.some((tok) => haystack.includes(tok))) return false
  return BOAT_INTERACTIVE_TOKENS.some((tok) => haystack.includes(tok))
}

export function resolveProtoRelativeTextureUri(uri: string): string | null {
  const cleaned = uri.replace(/\\/g, '/').trim()
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('http:') || cleaned.startsWith('https:')) return null
  const stripped = cleaned.startsWith('../../proto_wutong/textures/')
    ? cleaned.slice('../../proto_wutong/'.length)
    : cleaned.replace(/^\.\.\//, '').replace(/^\.\//, '')
  if (!stripped || stripped.includes('..') || stripped.startsWith('/')) return null
  return stripped
}

export function configureProtoPixelTexture(tex: THREE.Texture | null, isSrgb: boolean, flipY?: boolean): void {
  if (!tex) return
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false; tex.anisotropy = 1
  if (flipY !== undefined) tex.flipY = flipY
  tex.needsUpdate = true
}

/** Configures painterly ground/splat textures with mipmap trilinear filtering and capped anisotropy (<= 4). */
export function configureProtoSmoothTexture(tex: THREE.Texture | null, isSrgb: boolean, flipY?: boolean, repeat = true): void {
  if (!tex) return
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true; tex.anisotropy = 4
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (flipY !== undefined) tex.flipY = flipY
  tex.needsUpdate = true
}

function computeFnv1a32(bytes: Uint8Array): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i]!
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

type GlbInternalParser = GLTFParser & {
  readonly textureLoader: unknown
  loadTextureImage(textureIndex: number, sourceIndex: number, loader: unknown): Promise<THREE.Texture>
}

async function loadDeduplicatedEmbeddedTexture(
  parser: GLTFParser,
  textureIndex: number,
  sourceIdx: number,
  bufferViewIdx: number,
  wrapKey: string,
  embeddedPromises: Map<string, Promise<THREE.Texture | null>>,
): Promise<THREE.Texture> {
  const rawBuf = (await parser.getDependency('bufferView', bufferViewIdx)) as ArrayBuffer
  const bytes = new Uint8Array(rawBuf)
  const contentKey = `${bytes.byteLength}:${computeFnv1a32(bytes)}:${wrapKey}`
  let pending = embeddedPromises.get(contentKey)
  if (!pending) {
    const pInt = parser as unknown as GlbInternalParser
    pending = pInt.loadTextureImage(textureIndex, sourceIdx, pInt.textureLoader).then((tex) => {
      tex.userData.ws3dSharedEmbeddedTex = true
      return tex
    }).catch(() => null)
    embeddedPromises.set(contentKey, pending)
  }
  const resolved = await pending
  if (resolved) return resolved
  const pInt = parser as unknown as GlbInternalParser
  return pInt.loadTextureImage(textureIndex, sourceIdx, pInt.textureLoader)
}

export function createProtoGltfLoader(
  assetCache: Ws3dAssetCache, sharedAssetDir = PROTO_SHARED_ASSET_DIR, textureNamespace = 'proto_wutong',
): GLTFLoader {
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.setResourcePath(assetCache.resolveUrl(`${sharedAssetDir}/meshes/`))
  const sharedPromises = new Map<string, Promise<THREE.Texture>>()
  const embeddedPromises = new Map<string, Promise<THREE.Texture | null>>()
  loader.register((parser: GLTFParser) => ({
    name: 'WS3D_ProtoSharedTextures',
    loadTexture(textureIndex: number): Promise<THREE.Texture> | null {
      const json = parser.json as {
        textures?: Array<{ source?: number; sampler?: number; extensions?: Record<string, { source?: number }> }>
        images?: Array<{ uri?: string; bufferView?: number }>
        samplers?: Array<{ wrapS?: number; wrapT?: number }>
        materials?: Array<{
          normalTexture?: { index?: number }
          occlusionTexture?: { index?: number }
          pbrMetallicRoughness?: { metallicRoughnessTexture?: { index?: number } }
        }>
      }
      const texDef = json.textures?.[textureIndex]
      const sourceIdx =
        texDef?.extensions?.EXT_texture_webp?.source
        ?? texDef?.extensions?.EXT_texture_avif?.source
        ?? texDef?.source
      const imageDef = sourceIdx !== undefined ? json.images?.[sourceIdx] : undefined
      const uri = imageDef?.uri
      if (typeof uri === 'string') {
        const relPath = resolveProtoRelativeTextureUri(uri)
        if (!relPath) return null
        const isNonColor = Boolean(json.materials?.some((m) =>
          m.normalTexture?.index === textureIndex
          || m.occlusionTexture?.index === textureIndex
          || m.pbrMetallicRoughness?.metallicRoughnessTexture?.index === textureIndex,
        ))
        const isSrgb = !isNonColor
        const promiseKey = `${relPath}:${isSrgb ? 'srgb' : 'lin'}`
        let pending = sharedPromises.get(promiseKey)
        if (!pending) {
          const cacheKey = sharedAssetDir === PROTO_SHARED_ASSET_DIR
            ? Ws3dAssetCache.sharedAssetKey('proto_wutong', promiseKey)
            : Ws3dAssetCache.zoneAssetKey(textureNamespace, promiseKey)
          pending = assetCache
            .loadTexture(cacheKey, `${sharedAssetDir}/${relPath}`, {
              srgb: isSrgb, repeat: true, fallbackColorHex: isSrgb ? 0x8b8474 : 0x8080ff,
            })
            .then((tex) => {
              configureProtoPixelTexture(tex, isSrgb, false)
              tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping
              tex.userData.ws3dSharedProtoTex = true
              return tex
            })
          sharedPromises.set(promiseKey, pending)
        }
        return pending
      }
      const bufferViewIdx = imageDef?.bufferView
      if (typeof bufferViewIdx !== 'number' || sourceIdx === undefined) return null
      const samplerDef = texDef?.sampler !== undefined ? json.samplers?.[texDef.sampler] : undefined
      const wrapKey = `${samplerDef?.wrapS ?? 10497}:${samplerDef?.wrapT ?? 10497}`
      return loadDeduplicatedEmbeddedTexture(parser, textureIndex, sourceIdx, bufferViewIdx, wrapKey, embeddedPromises)
    },
  }))
  return loader
}

function collectMaterialTextures(mat: THREE.MeshStandardMaterial): THREE.Texture[] {
  const out: THREE.Texture[] = []
  const candidates: Array<readonly [THREE.Texture | null, boolean]> = [
    [mat.map, true], [mat.emissiveMap, true], [mat.normalMap, false],
    [mat.roughnessMap, false], [mat.metalnessMap, false], [mat.aoMap, false], [mat.alphaMap, false],
  ]
  for (const [tex, isSrgb] of candidates) {
    if (!tex) continue
    if (tex.userData.ws3dSharedProtoTex === true) continue
    if (!tex.userData.ws3dPixelConfigured) {
      tex.userData.ws3dPixelConfigured = true
      configureProtoPixelTexture(tex, isSrgb)
    }
    if (!out.includes(tex)) out.push(tex)
  }
  return out
}

function toStandardMaterial(raw: THREE.Material | undefined): THREE.MeshStandardMaterial {
  if (raw instanceof THREE.MeshStandardMaterial) return raw.clone()
  const fallback = new THREE.MeshStandardMaterial({ color: 0xbcb6a8, roughness: 0.88, metalness: 0.02 })
  if (raw?.name) fallback.name = raw.name
  if (raw && 'color' in raw && raw.color instanceof THREE.Color) fallback.color.copy(raw.color)
  if (raw && 'map' in raw && raw.map instanceof THREE.Texture) fallback.map = raw.map
  return fallback
}

function disposeGltfTemplateObjects(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    node.geometry?.dispose()
    const mats = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of mats) m?.dispose()
  })
}

export function extractProtoPartsFromGltf(root: THREE.Object3D): ProtoMeshPart[] {
  root.updateMatrixWorld(true)
  const parts: ProtoMeshPart[] = []
  let slotIndex = 0
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return
    const rawMats = Array.isArray(node.material) ? node.material : [node.material]
    const stdMat = toStandardMaterial(rawMats[0])
    parts.push({
      slotIndex, meshName: node.name || undefined, geometry: node.geometry.clone(),
      localMatrix: node.matrixWorld.clone(), baseMaterial: stdMat, embeddedTextures: collectMaterialTextures(stdMat),
    })
    slotIndex += 1
  })
  disposeGltfTemplateObjects(root)
  return parts
}

function resolvePartSwayBounds(
  part: ProtoMeshPart, meshDef: Ws3dProtoMeshDef | undefined, isFoliage: boolean, invertWindHeight: boolean,
): { readonly swayHeightM: number; readonly swayMinY: number; readonly boundsMinY: number; readonly boundsSpanY: number } {
  if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
  const bb = part.geometry.boundingBox
  const spanY = bb ? bb.max.y - bb.min.y : 0
  const rawMinY = bb && Number.isFinite(bb.min.y) ? bb.min.y : 0
  // Clamp foliage bounds base to <= 0 so elevated split-primitive canopy caps (e.g. pine domes) normalize against tree ground origin.
  const boundsMinY = isFoliage ? Math.min(0, rawMinY) : rawMinY
  const fullSpanY = bb && Number.isFinite(bb.max.y) ? bb.max.y - boundsMinY : spanY
  const fallbackSpan = meshDef?.swayHeightM ?? (isFoliage ? 1.4 : 1.0)
  const boundsSpanY = Math.max(0.15, Number.isFinite(fullSpanY) && fullSpanY > 0.08 ? fullSpanY : fallbackSpan)
  const swayHeightM = Number.isFinite(spanY) && spanY > 0.08 ? spanY : fallbackSpan
  const swayMinY = invertWindHeight ? rawMinY : 0
  return { swayHeightM, swayMinY, boundsMinY, boundsSpanY }
}

const GROUND_COVER_SNOW_RE =
  /(grass|flower|clover|fern|petal|moss|huacao|yanshicao|gouweicao|huacong|heye|zacao|zhizihua|shisuan|silan|jialianqiao|juhua|zihuadiding|yvlinzhiwu|changzacao|cheqiancao|maocao|plume)/i
const BAMBOO_REED_SNOW_RE = /(bamboo|reed|sm_grass_14|tianyeshuisu|luwei|(?:^|[\\/])sm_zhuzi\d+)/i
const CLIFF_ROCK_SNOW_RE = /(cliff|boulder|sea_stack|pebble_moss)/i

function resolvePartAlbedoLift(
  meshSlot: string,
  meshDef: Ws3dProtoMeshDef | undefined,
  matName: string,
  isTrueFoliage: boolean,
  isLowCover: boolean,
  snowProfile: Ws3dSnowProfile,
): number {
  const haystack = `${meshSlot} ${meshDef?.glb ?? ''} ${matName}`.toLowerCase()
  if (snowProfile === WS3D_SNOW_PROFILE.CLIFF_ROCK || haystack.includes('limestone_cliff') || haystack.includes('cliff_limestone')) {
    return 1.34
  }
  if (!isTrueFoliage) return 1.0
  if (matName.toLowerCase().includes('bark')) return 1.1
  if (haystack.includes('pine_b') || haystack.includes('pine_ancient_b')) return 1.38
  if (haystack.includes('pine_a') || haystack.includes('pine_ancient_a')) return 1.32
  if (haystack.includes('mulberry')) return 1.30
  if (haystack.includes('bamboo') || BAMBOO_ZHUZI_SLOT_RE.test(haystack)) return 1.26
  return isLowCover ? 1.0 : 1.22
}

function resolvePartSnowProfile(
  meshDef: Ws3dProtoMeshDef | undefined, matName: string, allowSway: boolean, isLowCover: boolean,
): Ws3dSnowProfile {
  const glb = (meshDef?.glb ?? '').toLowerCase()
  const matLow = matName.toLowerCase()
  if (meshDef?.isWaterfall) return WS3D_SNOW_PROFILE.SHELTERED_NONE
  if (allowSway && BAMBOO_REED_SNOW_RE.test(glb)) return WS3D_SNOW_PROFILE.BAMBOO_REED
  if (allowSway && (glb.includes('azalea') || glb.includes('shrub') || glb.includes('guanmu') || (!isLowCover && !GROUND_COVER_SNOW_RE.test(glb)))) {
    return WS3D_SNOW_PROFILE.CANOPY_FOLIAGE
  }
  if (meshDef?.category === 'rock' || CLIFF_ROCK_SNOW_RE.test(glb) || matLow.includes('cliff') || matLow.includes('rock')) {
    return WS3D_SNOW_PROFILE.CLIFF_ROCK
  }
  return WS3D_SNOW_PROFILE.TERRAIN_SOLID
}

function resolvePartSeasonFoliageKind(meshDef: Ws3dProtoMeshDef | undefined, isLowCover: boolean): Ws3dSeasonFoliageKind | null {
  if (meshDef?.seasonFoliageKind) return meshDef.seasonFoliageKind
  if (isLowCover) return 'grass_tuft'
  const glb = (meshDef?.glb ?? '').toLowerCase()
  if (glb.includes('maple') || glb.includes('fengshu')) return 'deciduous_crimson'
  if (glb.includes('ginkgo') || glb.includes('mulberry') || glb.includes('willow') || glb.includes('yingxing') || glb.includes('yinxing') || glb.includes('tree107') || glb.includes('huaihua') || glb.includes('dashu') || glb.includes('xuanyashu') || glb.includes('dayerong')) {
    return 'deciduous_gold'
  }
  if (glb.includes('peach') || glb.includes('blossom')) return 'blossom'
  return 'evergreen'
}

export function resolveOpaqueInstancedDepthMaterial(
  side: THREE.Side,
  depthMatCache?: Map<string, THREE.MeshDepthMaterial>,
  disposables?: { dispose: () => void }[],
): THREE.MeshDepthMaterial {
  const cacheKey = `opaque_inst:${side}`
  const cached = depthMatCache?.get(cacheKey)
  if (cached) return cached
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side,
  })
  depthMatCache?.set(cacheKey, depthMaterial)
  disposables?.push(depthMaterial)
  return depthMaterial
}

function resolvePartDepthMaterial(
  mat: THREE.MeshStandardMaterial, sharedUniforms: Ws3dShaderUniforms, windOptions: Ws3dArchShaderOptions,
  isInstanced: boolean,
  depthMatCache: Map<string, THREE.MeshDepthMaterial> | undefined, disposables: { dispose: () => void }[],
): THREE.MeshDepthMaterial | null {
  const swayAmp = windOptions.foliageSway ?? 0; const isFoliage = Boolean(windOptions.isFoliage)
  const swayHeightM = windOptions.swayHeightM ?? 1.4; const swayMinY = windOptions.swayMinY ?? 0
  const invertFlag = windOptions.invertWindHeight === true ? 1 : 0; const isInteractiveGrass = Boolean(windOptions.isInteractiveGrass)
  const hasWind = isFoliage && swayAmp > 0.001
  if (!hasWind && (mat.alphaTest <= 0 || !mat.map)) return null
  const mapKey = mat.map ? mat.map.uuid : 'nomap'
  const instKey = isInstanced ? 'inst' : 'mesh'
  const cacheKey = `${instKey}:${mapKey}:${mat.alphaTest.toFixed(2)}:${mat.side}:f${isFoliage ? 1 : 0}:ig${isInteractiveGrass ? 1 : 0}:inv${invertFlag}:s${swayAmp.toFixed(3)}:h${swayHeightM.toFixed(2)}:my${swayMinY.toFixed(2)}`
  const cached = depthMatCache?.get(cacheKey)
  if (cached) return cached
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: mat.map ? mat.alphaTest : 0, side: mat.side,
  })
  if (hasWind) applyWsDepthWindShader(depthMaterial, sharedUniforms, windOptions)
  depthMatCache?.set(cacheKey, depthMaterial)
  disposables.push(depthMaterial)
  return depthMaterial
}

function configurePartMaterialSurface(
  mat: THREE.MeshStandardMaterial, meshDef: Ws3dProtoMeshDef | undefined, isFoliage: boolean,
  isRoadOverlay: boolean, forceDoubleSide: boolean,
): void {
  const alphaCut = meshDef?.alphaTest ?? (isFoliage ? 0.5 : mat.alphaTest)
  if (isRoadOverlay) {
    mat.transparent = true; mat.depthWrite = false; mat.alphaTest = 0.02
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2
  } else if (isFoliage || alphaCut > 0) {
    mat.alphaTest = isFoliage ? Math.max(0.5, alphaCut) : Math.max(0.05, alphaCut)
    mat.transparent = false; mat.depthWrite = true
  }
  if (isFoliage || meshDef?.doubleSide || forceDoubleSide) mat.side = THREE.DoubleSide
  mat.roughness = Math.max(isFoliage ? 0.88 : 0.78, Number.isFinite(mat.roughness) ? mat.roughness : 0.88)
  mat.metalness = Math.min(0.18, Number.isFinite(mat.metalness) ? mat.metalness : 0.02)
}

function buildPartWindOptions(
  part: ProtoMeshPart,
  mat: THREE.MeshStandardMaterial,
  meshDef: Ws3dProtoMeshDef | undefined,
  isTrueFoliage: boolean,
  meshSlot: string,
): Ws3dArchShaderOptions {
  // Strictly gate wind sway to verified foliage so architectural homonyms (pillars, railings, stairs) never sway.
  const allowSway = isTrueFoliage
  const groundCoverClass = resolveProtoGroundCoverClass(meshSlot, meshDef)
  const isHangingVine = groundCoverClass === WS3D_GROUND_COVER_CLASSES.HANGING_VINE
  const haystack = `${meshSlot} ${meshDef?.glb ?? ''}`
  const isLowFloraSlot = LOW_GROUND_COVER_GLB_RE.test(haystack)
  const isLowCover = !isHangingVine && (groundCoverClass !== null || isLowFloraSlot || (allowSway && meshDef?.castShadow === false))
  const rawSway = allowSway ? (meshDef?.windSway ?? 0.25) : 0
  const swayAmp = rawSway > 0 ? (isLowCover ? Math.min(0.11, rawSway * 0.16) : Math.min(0.24, rawSway * 0.30)) : 0
  const isInteractiveGrass =
    allowSway &&
    swayAmp > 0 &&
    !isHangingVine &&
    groundCoverClass === WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS &&
    MEADOW_GRASS_PARTING_RE.test(haystack) &&
    meshDef?.isInteractiveGrass !== false
  const invertWindHeight = allowSway && meshDef?.invertWindHeight === true
  const { swayHeightM, swayMinY, boundsMinY, boundsSpanY } = resolvePartSwayBounds(part, meshDef, allowSway, invertWindHeight)
  const seasonFoliageKind = allowSway ? resolvePartSeasonFoliageKind(meshDef, isLowCover) : null
  const snowProfile = resolvePartSnowProfile(meshDef, mat.name || '', allowSway, isLowCover)
  const albedoLift = resolvePartAlbedoLift(meshSlot, meshDef, mat.name || '', allowSway, isLowCover, snowProfile)
  if (isLowCover) mat.userData.ws3dIsLowGroundCover = true
  mat.userData.ws3dGroundCoverClass = groundCoverClass
  mat.userData.ws3dSwayAmp = swayAmp; mat.userData.ws3dSwayHeightM = swayHeightM
  mat.userData.ws3dInvertWindHeight = invertWindHeight; mat.userData.ws3dSeasonFoliageKind = seasonFoliageKind
  mat.userData.ws3dSnowProfile = snowProfile
  return {
    foliageSway: swayAmp, hasEmissiveMap: Boolean(mat.emissiveMap), isFoliage: allowSway,
    swayHeightM, swayMinY, invertWindHeight, seasonFoliageKind, isInteractiveGrass, isLowCover,
    snowProfile, boundsMinY, boundsSpanY, albedoLift,
  }
}

export function createProtoPartMaterial(
  part: ProtoMeshPart, meshDef: Ws3dProtoMeshDef | undefined, sharedUniforms: Ws3dShaderUniforms,
  options: {
    readonly fadeUniform: { value: number } | null; readonly isFoliage: boolean; readonly isRoadOverlay?: boolean
    readonly forceDoubleSide: boolean; readonly overrideTex?: THREE.Texture | null; readonly depthMatCache?: Map<string, THREE.MeshDepthMaterial>
    readonly meshSlot?: string; readonly isInstanced?: boolean
  },
  disposables: { dispose: () => void }[],
): { readonly material: THREE.MeshStandardMaterial; readonly depthMaterial: THREE.MeshDepthMaterial | null } {
  const mat = part.baseMaterial.clone()
  if (options.overrideTex) { mat.map = options.overrideTex; configureProtoPixelTexture(mat.map, true, false) }
  if (meshDef?.isWaterfall) {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    const bb = part.geometry.boundingBox
    const halfWidthM = bb ? Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x)) : undefined
    applyWsWaterfallShader(mat, sharedUniforms, halfWidthM)
    disposables.push(mat)
    return { material: mat, depthMaterial: null }
  }

  const slotKey = options.meshSlot ?? meshDef?.glb ?? ''
  const isNonFoliageSubMat = NON_FOLIAGE_SUBMAT_RE.test(mat.name || '')
  const isFoliage = isProtoMeshTrueFoliage(slotKey, meshDef, options.isFoliage) && !isNonFoliageSubMat
  configurePartMaterialSurface(mat, meshDef, isFoliage, Boolean(options.isRoadOverlay), options.forceDoubleSide)
  const windOptions = buildPartWindOptions(part, mat, meshDef, isFoliage, slotKey)
  applyWsArchShader(mat, sharedUniforms, options.fadeUniform, windOptions)
  disposables.push(mat)
  const depthMaterial = options.isRoadOverlay
    ? null
    : resolvePartDepthMaterial(mat, sharedUniforms, windOptions, Boolean(options.isInstanced), options.depthMatCache, disposables)
  return { material: mat, depthMaterial }
}

export async function loadProtoZonePayload(assetCache: Ws3dAssetCache, route: ProtoZoneRoute): Promise<ProtoZonePayload | null> {
  const scenePromise = assetCache.fetchJson(`${route.sceneDir}/${route.sceneFile}`, (raw) => {
    const parsed = ws3dWutongSceneSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  })
  const defaultHfPromise = assetCache.fetchJson(`${route.sceneDir}/heightfield.json`, (raw) => {
    const parsed = ws3dHeightfieldSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  })
  const scene = await scenePromise
  if (!scene) return null
  const hfData =
    scene.landscape.heightfieldUrl === 'heightfield.json'
      ? await defaultHfPromise
      : await assetCache.fetchJson(`${route.sceneDir}/${scene.landscape.heightfieldUrl}`, (raw) => {
          const parsed = ws3dHeightfieldSchema.safeParse(raw)
          return parsed.success ? parsed.data : null
        })
  if (!hfData) return null
  return { route, scene, heightfield: new Ws3dHeightfield(hfData) }
}

export async function loadProtoMeshBank(
  assetCache: Ws3dAssetCache, gltfLoader: GLTFLoader, scene: Ws3dWutongScene,
  sharedAssetDir: string, disposables: { dispose: () => void }[],
): Promise<Map<string, ProtoMeshPart[]>> {
  const usedSlots = new Set<string>()
  for (const actor of scene.staticActors) usedSlots.add(actor.meshSlot)
  for (const batch of scene.instancedBatches) if (batch.transforms.length > 0) usedSlots.add(batch.meshSlot)
  const meshResPath = assetCache.resolveUrl(`${sharedAssetDir}/meshes/`)
  const slots = [...usedSlots].filter((slot) => Boolean(scene.meshes[slot]))
  const bank = new Map<string, ProtoMeshPart[]>()
  const trackedDisposedTextures = new Set<THREE.Texture>()
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < slots.length) {
      const slot = slots[cursor]!; cursor += 1
      const def = scene.meshes[slot]
      if (!def) continue
      const buf = await assetCache.fetchArrayBuffer(`${sharedAssetDir}/${def.glb}`)
      if (!buf || buf.byteLength <= 12) continue
      const parsed = await parseGlbBuffer(gltfLoader, buf, meshResPath)
      if (!parsed) continue
      const parts = extractProtoPartsFromGltf(parsed)
      if (parts.length === 0) continue
      bank.set(slot, parts)
      for (const p of parts) {
        disposables.push(p.geometry, p.baseMaterial)
        for (const tex of p.embeddedTextures) {
          if (trackedDisposedTextures.has(tex)) continue
          trackedDisposedTextures.add(tex)
          disposables.push(tex)
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(12, Math.max(1, slots.length)) }, () => worker()))
  return bank
}

export async function loadProtoOverrideTextures(
  assetCache: Ws3dAssetCache, scene: Ws3dWutongScene, sharedAssetDir: string,
  textureNamespace: string, disposables: { dispose: () => void }[],
): Promise<Map<string, THREE.Texture>> {
  const texPaths = new Set<string>()
  for (const actor of scene.staticActors) {
    if (!actor.materialOverrides) continue
    for (const relPath of Object.values(actor.materialOverrides)) texPaths.add(relPath)
  }
  const map = new Map<string, THREE.Texture>()
  await Promise.all(
    [...texPaths].map(async (relPath) => {
      const raw = await assetCache.loadTexture(Ws3dAssetCache.zoneAssetKey(textureNamespace, relPath), `${sharedAssetDir}/${relPath}`, {
        srgb: true, repeat: true, fallbackColorHex: 0x9b9282,
      })
      const cloned = raw.clone(); configureProtoPixelTexture(cloned, true, false)
      disposables.push(cloned); map.set(relPath, cloned)
    }),
  )
  return map
}
