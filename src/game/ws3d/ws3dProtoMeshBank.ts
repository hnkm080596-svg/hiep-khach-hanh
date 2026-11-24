// GLB mesh template bank, shared GLTF texture cache plugin, and occluder classifiers for 1:1 proto scenes.

import * as THREE from 'three'
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from './ws3dHeightfield'
import { parseGlbBuffer } from './ws3dOcclusion'
import { PROTO_SHARED_ASSET_DIR, type ProtoZoneRoute } from './ws3dProtoCatalog'
import {
  ws3dWutongSceneSchema,
  type Ws3dProtoMeshDef,
  type Ws3dWutongScene,
} from './ws3dProtoSchema'
import { applyWsArchShader, type Ws3dShaderUniforms } from './ws3dShaders'

const NON_OCCLUDING_BUILDING_TOKENS = [
  'bridge', 'qiao', 'gate', 'meng', 'arch', 'paifang', 'stair', 'taijie',
  'step', 'floor', 'ground', 'road', 'path', 'fence', 'railing', 'dock',
  'pier', 'lantern', 'deng', 'wall_low',
]

const WALKABLE_SURFACE_TOKENS = [
  'bridge', 'qiao', 'stair', 'taijie', 'step', 'floor', 'ground',
  'road', 'path', 'dock', 'pier', 'platform', 'terrace', 'grasstop',
]

export interface ProtoMeshPart {
  readonly slotIndex: number
  readonly geometry: THREE.BufferGeometry
  readonly localMatrix: THREE.Matrix4
  readonly baseMaterial: THREE.MeshStandardMaterial
  readonly embeddedTextures: readonly THREE.Texture[]
}

export interface ProtoZonePayload {
  readonly route: ProtoZoneRoute
  readonly scene: Ws3dWutongScene
  readonly heightfield: Ws3dHeightfield
}

export function isProtoActorSolidOccluder(meshSlot: string, category: string, actorId: string): boolean {
  if (category.trim().toLowerCase() !== 'building') return false
  const haystack = `${meshSlot} ${actorId}`.toLowerCase()
  return !NON_OCCLUDING_BUILDING_TOKENS.some((tok) => haystack.includes(tok))
}

export function isProtoActorWalkableSurface(meshSlot: string, category: string): boolean {
  const haystack = `${category} ${meshSlot}`.toLowerCase()
  return WALKABLE_SURFACE_TOKENS.some((tok) => haystack.includes(tok))
}

export function resolveProtoRelativeTextureUri(uri: string): string | null {
  const cleaned = uri.replace(/\\/g, '/').trim()
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('http:') || cleaned.startsWith('https:')) {
    return null
  }
  // Mesh GLBs live under proto_wutong/meshes/ (../textures/) and zone landscapes may reference ../../proto_wutong/textures/.
  const stripped = cleaned.startsWith('../../proto_wutong/textures/')
    ? cleaned.slice('../../proto_wutong/'.length)
    : cleaned.replace(/^\.\.\//, '').replace(/^\.\//, '')
  if (!stripped || stripped.includes('..') || stripped.startsWith('/')) return null
  return stripped
}

export function configureProtoPixelTexture(tex: THREE.Texture | null, isSrgb: boolean, flipY?: boolean): void {
  if (!tex) return
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  if (flipY !== undefined) tex.flipY = flipY
  tex.needsUpdate = true
}

export function createProtoGltfLoader(
  assetCache: Ws3dAssetCache,
  sharedAssetDir = PROTO_SHARED_ASSET_DIR,
  textureNamespace = 'proto_wutong',
): GLTFLoader {
  const loader = new GLTFLoader()
  loader.setResourcePath(assetCache.resolveUrl(`${sharedAssetDir}/meshes/`))
  const sharedPromises = new Map<string, Promise<THREE.Texture>>()

  loader.register((parser: GLTFParser) => ({
    name: 'WS3D_ProtoSharedTextures',
    loadTexture(textureIndex: number): Promise<THREE.Texture> | null {
      const json = parser.json as {
        textures?: Array<{ source?: number }>
        images?: Array<{ uri?: string }>
      }
      const sourceIdx = json.textures?.[textureIndex]?.source
      const uri = sourceIdx !== undefined ? json.images?.[sourceIdx]?.uri : undefined
      if (typeof uri !== 'string') return null
      const relPath = resolveProtoRelativeTextureUri(uri)
      if (!relPath) return null

      let pending = sharedPromises.get(relPath)
      if (!pending) {
        pending = assetCache
          .loadTexture(
            Ws3dAssetCache.zoneAssetKey(textureNamespace, relPath),
            `${sharedAssetDir}/${relPath}`,
            { srgb: true, repeat: true, fallbackColorHex: 0x8b8474 },
          )
          .then((tex) => {
            configureProtoPixelTexture(tex, true, false)
            tex.wrapS = THREE.RepeatWrapping
            tex.wrapT = THREE.RepeatWrapping
            tex.userData.ws3dSharedProtoTex = true
            return tex
          })
        sharedPromises.set(relPath, pending)
      }
      return pending
    },
  }))
  return loader
}

function collectMaterialTextures(mat: THREE.MeshStandardMaterial): THREE.Texture[] {
  const out: THREE.Texture[] = []
  const candidates: Array<readonly [THREE.Texture | null, boolean]> = [
    [mat.map, true],
    [mat.emissiveMap, true],
    [mat.normalMap, false],
    [mat.roughnessMap, false],
    [mat.metalnessMap, false],
    [mat.aoMap, false],
    [mat.alphaMap, false],
  ]
  for (const [tex, isSrgb] of candidates) {
    if (!tex) continue
    configureProtoPixelTexture(tex, isSrgb)
    if (tex.userData.ws3dSharedProtoTex === true) continue
    if (!out.includes(tex)) out.push(tex)
  }
  return out
}

function toStandardMaterial(raw: THREE.Material | undefined): THREE.MeshStandardMaterial {
  if (raw instanceof THREE.MeshStandardMaterial) return raw.clone()
  const fallback = new THREE.MeshStandardMaterial({ color: 0xbcb6a8, roughness: 0.88, metalness: 0.02 })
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
    const embeddedTextures = collectMaterialTextures(stdMat)
    const geo = node.geometry.clone()
    parts.push({
      slotIndex,
      geometry: geo,
      localMatrix: node.matrixWorld.clone(),
      baseMaterial: stdMat,
      embeddedTextures,
    })
    slotIndex += 1
  })
  disposeGltfTemplateObjects(root)
  return parts
}

export function createProtoPartMaterial(
  part: ProtoMeshPart,
  meshDef: Ws3dProtoMeshDef | undefined,
  sharedUniforms: Ws3dShaderUniforms,
  options: {
    readonly fadeUniform: { value: number } | null
    readonly isFoliage: boolean
    readonly isRoadOverlay?: boolean
    readonly forceDoubleSide: boolean
    readonly overrideTex?: THREE.Texture | null
    readonly depthMatCache?: Map<string, THREE.MeshDepthMaterial>
  },
  disposables: { dispose: () => void }[],
): { readonly material: THREE.MeshStandardMaterial; readonly depthMaterial: THREE.MeshDepthMaterial | null } {
  const mat = part.baseMaterial.clone()
  if (options.overrideTex) {
    mat.map = options.overrideTex
    configureProtoPixelTexture(mat.map, true, false)
  }

  const isFoliage = options.isFoliage || Boolean(meshDef?.isFoliage)
  const alphaCut = meshDef?.alphaTest ?? (isFoliage ? 0.45 : mat.alphaTest)
  if (options.isRoadOverlay) {
    mat.transparent = true
    mat.depthWrite = false
    mat.alphaTest = 0.02
    mat.polygonOffset = true
    mat.polygonOffsetFactor = -2
    mat.polygonOffsetUnits = -2
  } else if (isFoliage || alphaCut > 0) {
    mat.alphaTest = Math.max(0.05, alphaCut)
    mat.transparent = false
    mat.depthWrite = true
  }
  if (isFoliage || meshDef?.doubleSide || options.forceDoubleSide) {
    mat.side = THREE.DoubleSide
  }
  mat.roughness = Math.max(isFoliage ? 0.88 : 0.78, Number.isFinite(mat.roughness) ? mat.roughness : 0.88)
  mat.metalness = Math.min(0.18, Number.isFinite(mat.metalness) ? mat.metalness : 0.02)

  const rawSway = meshDef?.windSway ?? (isFoliage ? 0.25 : 0)
  const swayAmp = rawSway > 0 ? Math.min(0.11, rawSway * 0.18) : 0
  applyWsArchShader(mat, sharedUniforms, options.fadeUniform, {
    foliageSway: swayAmp,
    hasEmissiveMap: Boolean(mat.emissiveMap),
  })
  disposables.push(mat)

  let depthMaterial: THREE.MeshDepthMaterial | null = null
  if (!options.isRoadOverlay && mat.alphaTest > 0 && mat.map) {
    const cacheKey = `${mat.map.uuid}:${mat.alphaTest.toFixed(2)}:${mat.side}`
    const cached = options.depthMatCache?.get(cacheKey)
    if (cached) {
      depthMaterial = cached
    } else {
      depthMaterial = new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: mat.map,
        alphaTest: mat.alphaTest,
        side: mat.side,
      })
      options.depthMatCache?.set(cacheKey, depthMaterial)
      disposables.push(depthMaterial)
    }
  }
  return { material: mat, depthMaterial }
}

export async function loadProtoZonePayload(
  assetCache: Ws3dAssetCache,
  route: ProtoZoneRoute,
): Promise<ProtoZonePayload | null> {
  const scene = await assetCache.fetchJson(`${route.sceneDir}/${route.sceneFile}`, (raw) => {
    const parsed = ws3dWutongSceneSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  })
  if (!scene) return null

  const hfData = await assetCache.fetchJson(
    `${route.sceneDir}/${scene.landscape.heightfieldUrl}`,
    (raw) => {
      const parsed = ws3dHeightfieldSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    },
  )
  if (!hfData) return null
  return { route, scene, heightfield: new Ws3dHeightfield(hfData) }
}

export async function loadProtoMeshBank(
  assetCache: Ws3dAssetCache,
  gltfLoader: GLTFLoader,
  scene: Ws3dWutongScene,
  sharedAssetDir: string,
  disposables: { dispose: () => void }[],
): Promise<Map<string, ProtoMeshPart[]>> {
  const usedSlots = new Set<string>()
  for (const actor of scene.staticActors) usedSlots.add(actor.meshSlot)
  for (const batch of scene.instancedBatches) {
    if (batch.transforms.length > 0) usedSlots.add(batch.meshSlot)
  }

  const meshResPath = assetCache.resolveUrl(`${sharedAssetDir}/meshes/`)
  const slots = [...usedSlots].filter((slot) => Boolean(scene.meshes[slot]))
  const bank = new Map<string, ProtoMeshPart[]>()
  const concurrency = 12
  let cursor = 0

  const worker = async (): Promise<void> => {
    while (cursor < slots.length) {
      const slot = slots[cursor]!
      cursor += 1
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
        for (const tex of p.embeddedTextures) disposables.push(tex)
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, slots.length)) }, () => worker()))
  return bank
}

export async function loadProtoOverrideTextures(
  assetCache: Ws3dAssetCache,
  scene: Ws3dWutongScene,
  sharedAssetDir: string,
  textureNamespace: string,
  disposables: { dispose: () => void }[],
): Promise<Map<string, THREE.Texture>> {
  const texPaths = new Set<string>()
  for (const actor of scene.staticActors) {
    if (!actor.materialOverrides) continue
    for (const relPath of Object.values(actor.materialOverrides)) texPaths.add(relPath)
  }
  const map = new Map<string, THREE.Texture>()
  await Promise.all(
    [...texPaths].map(async (relPath) => {
      const raw = await assetCache.loadTexture(
        Ws3dAssetCache.zoneAssetKey(textureNamespace, relPath),
        `${sharedAssetDir}/${relPath}`,
        { srgb: true, repeat: true, fallbackColorHex: 0x9b9282 },
      )
      const cloned = raw.clone()
      configureProtoPixelTexture(cloned, true, false)
      disposables.push(cloned)
      map.set(relPath, cloned)
    }),
  )
  return map
}
