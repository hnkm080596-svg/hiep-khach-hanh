// Modular GLB kit loader with decoupled Skin Slot trim binding, tier elevation grounding, and Bayer occluders.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightController } from './ws3dDayNight'
import type { Ws3dElevationField } from './ws3dElevation'
import {
  attachBuildingContactAo,
  buildProceduralKitParts,
  extractPartsFromGltfScene,
  parseGlbBuffer,
  tryRegisterWs3dPlacementGlow,
  type KitMeshPart,
  type Ws3dOccluderGroup,
} from './ws3dOcclusion'
import { resolveOpaqueInstancedDepthMaterial } from './ws3dProtoMeshBank'
import {
  WS3D_SCENE_CATEGORIES,
  type Ws3dCategoryKey,
  type Ws3dPlacementDef,
  type Ws3dSceneManifest,
} from './ws3dSchema'
import { applyWsArchShader, applyWsDepthWindShader, type Ws3dShaderUniforms } from './ws3dShaders'

export interface Ws3dSceneBuildOutcome {
  readonly root: THREE.Group
  readonly occluderMeshes: THREE.Mesh[]
  readonly occluderGroups: Ws3dOccluderGroup[]
  readonly bridgeMeshes: THREE.Mesh[]
  readonly placedCount: number
  readonly instancedBatchCount: number
  readonly glowLightCount: number
  readonly dispose: () => void
}

interface KitAtlasBundle {
  readonly albedo: THREE.Texture
  readonly normal: THREE.Texture | null
  readonly emissive: THREE.Texture | null
  readonly foliageMeshDepthMat: THREE.MeshDepthMaterial
  readonly foliageInstancedDepthMat: THREE.MeshDepthMaterial
}

interface InstancedBatchBucket {
  readonly geometry: THREE.BufferGeometry
  readonly isFoliage: boolean
  readonly isDoubleSide: boolean
  readonly fallbackColorHex: number | null
  readonly foliageSway: number
  readonly matrices: THREE.Matrix4[]
}

function configureKitTexture(tex: THREE.Texture, isSrgb: boolean): void {
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
}

function createKitMaterial(
  atlas: KitAtlasBundle,
  part: KitMeshPart,
  sharedUniforms: Ws3dShaderUniforms,
  fadeUniform: { value: number } | null,
  foliageSway: number,
): THREE.MeshStandardMaterial {
  const isFallback = part.fallbackColorHex !== null
  const useEmissive = !isFallback && !part.isFoliage && Boolean(atlas.emissive)
  const mat = new THREE.MeshStandardMaterial({
    map: isFallback ? null : atlas.albedo,
    color: isFallback ? part.fallbackColorHex! : 0xffffff,
    normalMap: isFallback || part.isFoliage ? null : atlas.normal,
    normalScale: new THREE.Vector2(0.42, 0.42),
    emissive: useEmissive ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
    emissiveMap: useEmissive ? atlas.emissive : null,
    emissiveIntensity: useEmissive ? 1.0 : 0.0,
    alphaTest: part.isFoliage ? 0.5 : 0.0,
    transparent: false,
    depthWrite: true,
    roughness: part.isFoliage ? 0.92 : 0.88,
    metalness: 0.02,
    side: part.isDoubleSide ? THREE.DoubleSide : THREE.FrontSide,
  })
  applyWsArchShader(mat, sharedUniforms, fadeUniform, {
    foliageSway: part.isFoliage ? foliageSway : 0,
    hasEmissiveMap: useEmissive,
  })
  return mat
}

function collectModelFiles(scene3d: Ws3dSceneManifest): Map<string, Ws3dCategoryKey> {
  const files = new Map<string, Ws3dCategoryKey>()
  for (const cat of WS3D_SCENE_CATEGORIES) {
    for (const item of scene3d[cat]) {
      if (!files.has(item.model)) files.set(item.model, cat)
    }
  }
  return files
}

function resolvePlacementY(category: Ws3dCategoryKey, item: Ws3dPlacementDef, elevation: Ws3dElevationField): number {
  if (category === 'bridges') return item.wy
  return elevation.getGroundHeight(item.wx, item.wz) + item.wy
}

function enqueueInstancedPlacement(
  batches: Map<string, InstancedBatchBucket>,
  category: Ws3dCategoryKey,
  item: Ws3dPlacementDef,
  worldY: number,
  parts: readonly KitMeshPart[],
  sway: number,
  dummy: THREE.Object3D,
): void {
  dummy.position.set(item.wx, worldY, item.wz)
  dummy.rotation.set(0, item.rotY, 0)
  dummy.scale.set(item.scaleX, item.scaleY, item.scaleZ)
  dummy.updateMatrix()
  const mat4 = dummy.matrix.clone()

  for (let pIdx = 0; pIdx < parts.length; pIdx += 1) {
    const part = parts[pIdx]!
    const key = `${category}:${item.model}#${pIdx}:s${part.isFoliage ? sway.toFixed(2) : '0'}`
    let bucket = batches.get(key)
    if (!bucket) {
      bucket = {
        geometry: part.geometry,
        isFoliage: part.isFoliage,
        isDoubleSide: part.isDoubleSide,
        fallbackColorHex: part.fallbackColorHex,
        foliageSway: part.isFoliage ? sway : 0,
        matrices: [],
      }
      batches.set(key, bucket)
    }
    bucket.matrices.push(mat4)
  }
}

function flushInstancedKitBatches(
  root: THREE.Group,
  batches: Map<string, InstancedBatchBucket>,
  atlas: KitAtlasBundle,
  sharedUniforms: Ws3dShaderUniforms,
  disposables: { dispose: () => void }[],
): { readonly batchCount: number; readonly bridgeMeshes: THREE.Mesh[] } {
  let batchCount = 0
  const bridgeMeshes: THREE.Mesh[] = []
  const opaqueDepthCache = new Map<string, THREE.MeshDepthMaterial>()
  for (const [key, bucket] of batches.entries()) {
    const mat = createKitMaterial(atlas, bucket, sharedUniforms, null, bucket.foliageSway)
    const inst = new THREE.InstancedMesh(bucket.geometry, mat, bucket.matrices.length)
    inst.castShadow = true
    inst.receiveShadow = true
    if (bucket.isFoliage && bucket.fallbackColorHex === null) {
      inst.customDepthMaterial = atlas.foliageInstancedDepthMat
    } else {
      inst.customDepthMaterial = resolveOpaqueInstancedDepthMaterial(mat.side, opaqueDepthCache, disposables)
    }
    for (let i = 0; i < bucket.matrices.length; i += 1) {
      inst.setMatrixAt(i, bucket.matrices[i]!)
    }
    inst.instanceMatrix.needsUpdate = true
    inst.computeBoundingSphere()
    disposables.push(mat, inst)
    root.add(inst)
    if (key.startsWith('bridges:')) bridgeMeshes.push(inst)
    batchCount += 1
  }
  return { batchCount, bridgeMeshes }
}

export class Ws3dKitLoader {
  private readonly assetCache: Ws3dAssetCache
  private readonly gltfLoader = new GLTFLoader()
  private readonly partsCache = new Map<string, Promise<KitMeshPart[]>>()

  constructor(assetCache: Ws3dAssetCache) {
    this.assetCache = assetCache
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder)
  }

  private async loadSkinAtlasBundle(skinTheme: string, sharedUniforms: Ws3dShaderUniforms, disposables: { dispose: () => void }[]): Promise<KitAtlasBundle> {
    const [albedoRaw, normalRaw, emissiveRaw] = await Promise.all([
      this.assetCache.loadSkinTexture(skinTheme, 'arch_albedo.png', { srgb: true, repeat: false, fallbackColorHex: 0x8b7e6d }),
      this.assetCache.loadSkinTexture(skinTheme, 'arch_normal.png', { srgb: false, repeat: false, fallbackColorHex: 0x8080ff }),
      this.assetCache.loadSkinTexture(skinTheme, 'arch_emissive.png', { srgb: true, repeat: false, fallbackColorHex: 0x000000 }),
    ])
    const albedo = albedoRaw.clone()
    configureKitTexture(albedo, true)
    const normal = normalRaw.clone()
    configureKitTexture(normal, false)
    const emissive = emissiveRaw.clone()
    configureKitTexture(emissive, true)

    const foliageMeshDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: albedo,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    })
    const foliageInstancedDepthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: albedo,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    })
    applyWsDepthWindShader(foliageMeshDepthMat, sharedUniforms, { isFoliage: true, foliageSway: 0.45 })
    applyWsDepthWindShader(foliageInstancedDepthMat, sharedUniforms, { isFoliage: true, foliageSway: 0.45 })
    disposables.push(albedo, normal, emissive, foliageMeshDepthMat, foliageInstancedDepthMat)
    return { albedo, normal, emissive, foliageMeshDepthMat, foliageInstancedDepthMat }
  }

  private loadModelParts(kitId: string, modelFile: string, category: Ws3dCategoryKey): Promise<KitMeshPart[]> {
    const key = `${kitId}:${modelFile}`
    const cached = this.partsCache.get(key)
    if (cached) return cached
    const promise = (async (): Promise<KitMeshPart[]> => {
      const buf = await this.assetCache.fetchArrayBuffer(`assets/ws3d/kits/${kitId}/${modelFile}`)
      if (buf && buf.byteLength > 12) {
        const parsed = await parseGlbBuffer(this.gltfLoader, buf)
        if (parsed) {
          const parts = extractPartsFromGltfScene(parsed)
          if (parts.length > 0) return parts
        }
      }
      return buildProceduralKitParts(category, modelFile)
    })()
    this.partsCache.set(key, promise)
    return promise
  }

  public async buildScene(
    scene3d: Ws3dSceneManifest,
    elevation: Ws3dElevationField,
    sharedUniforms: Ws3dShaderUniforms,
    dayNight: Ws3dDayNightController,
  ): Promise<Ws3dSceneBuildOutcome> {
    const root = new THREE.Group()
    root.name = `WS3D_KitScene_${scene3d.slug}`
    const disposables: { dispose: () => void }[] = []
    const atlas = await this.loadSkinAtlasBundle(scene3d.skinTheme, sharedUniforms, disposables)

    const modelEntries = [...collectModelFiles(scene3d).entries()]
    const loadedParts = new Map<string, KitMeshPart[]>()
    await Promise.all(
      modelEntries.map(async ([modelFile, cat]) => {
        loadedParts.set(modelFile, await this.loadModelParts(scene3d.kitId, modelFile, cat))
      }),
    )

    const occluderGroupsById = new Map<string, Ws3dOccluderGroup>()
    const occluderMeshes: THREE.Mesh[] = []
    const batches = new Map<string, InstancedBatchBucket>()
    const glowPositions: Array<{ readonly wx: number; readonly wz: number }> = []
    const dummy = new THREE.Object3D()
    let placedCount = 0

    for (const category of WS3D_SCENE_CATEGORIES) {
      for (const item of scene3d[category]) {
        const parts = loadedParts.get(item.model)
        if (!parts || parts.length === 0) continue
        placedCount += 1
        const groundY = category === 'bridges' ? 0 : elevation.getGroundHeight(item.wx, item.wz)
        const worldY = resolvePlacementY(category, item, elevation)
        tryRegisterWs3dPlacementGlow(root, category, item, groundY, glowPositions, dayNight)
        const sway = item.foliageSway ?? 0
        if (item.occluderGroupId) {
          this.placeOccludingItem(root, category, item, worldY, parts, atlas, sharedUniforms, sway, occluderGroupsById, occluderMeshes, disposables)
        } else {
          enqueueInstancedPlacement(batches, category, item, worldY, parts, sway, dummy)
        }
      }
    }

    const { batchCount, bridgeMeshes } = flushInstancedKitBatches(root, batches, atlas, sharedUniforms, disposables)
    return {
      root,
      occluderMeshes,
      occluderGroups: [...occluderGroupsById.values()],
      bridgeMeshes,
      placedCount,
      instancedBatchCount: batchCount,
      glowLightCount: glowPositions.length,
      dispose() {
        root.parent?.remove(root)
        for (const d of disposables) d.dispose()
        disposables.length = 0
      },
    }
  }

  private placeOccludingItem(
    root: THREE.Group,
    category: Ws3dCategoryKey,
    item: Ws3dPlacementDef,
    worldY: number,
    parts: readonly KitMeshPart[],
    atlas: KitAtlasBundle,
    sharedUniforms: Ws3dShaderUniforms,
    sway: number,
    groupsById: Map<string, Ws3dOccluderGroup>,
    occluderMeshes: THREE.Mesh[],
    disposables: { dispose: () => void }[],
  ): void {
    const groupId = item.occluderGroupId!
    let group = groupsById.get(groupId)
    if (!group) {
      group = { id: groupId, meshes: [], bayerUniform: { value: 1.0 }, minFadeAlpha: 0.34, currentOpacity: 1.0, targetOpacity: 1.0 }
      groupsById.set(groupId, group)
    }
    const itemNode = new THREE.Group()
    itemNode.name = item.id
    itemNode.position.set(item.wx, worldY, item.wz)
    itemNode.rotation.set(0, item.rotY, 0)
    itemNode.scale.set(item.scaleX, item.scaleY, item.scaleZ)

    for (const part of parts) {
      const mat = createKitMaterial(atlas, part, sharedUniforms, group.bayerUniform ?? null, sway)
      const mesh = new THREE.Mesh(part.geometry, mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.occluderGroupId = groupId
      if (part.isFoliage && part.fallbackColorHex === null) mesh.customDepthMaterial = atlas.foliageMeshDepthMat
      disposables.push(mat)
      itemNode.add(mesh)
      group.meshes.push(mesh)
      occluderMeshes.push(mesh)
    }
    if (category === 'buildings') attachBuildingContactAo(itemNode, parts, disposables)
    root.add(itemNode)
  }
}
