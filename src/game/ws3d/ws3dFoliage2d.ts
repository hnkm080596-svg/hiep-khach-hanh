// Wandering Sword-style 2D pixel-art foliage and brook stone cards with upward normals, wind sway, shadows, and Bayer fade.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dElevationField } from './ws3dElevation'
import type { Ws3dOccluderGroup } from './ws3dOcclusion'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dFoliage2dDef } from './ws3dSchema'
import { applyWsArchShader, type Ws3dShaderUniforms } from './ws3dShaders'

export interface Ws3dFoliage2dOutcome {
  readonly root: THREE.Group
  readonly occluderMeshes: THREE.Mesh[]
  readonly occluderGroups: Ws3dOccluderGroup[]
  readonly placedCount: number
  readonly dispose: () => void
}

interface FoliageBatch {
  readonly sprite: string
  readonly sway: number
  readonly castShadow: boolean
  readonly matrices: THREE.Matrix4[]
}

const NOOP_RAYCAST = (): void => undefined

function createGroundedCardGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 2)
  geo.translate(0, 0.5, 0)
  // Upward-tilted normals harmonize flat 2D foliage cards with low 32 deg sun and cool sky fill.
  const nrm = geo.attributes.normal!
  for (let i = 0; i < nrm.count; i += 1) {
    nrm.setXYZ(i, 0, 0.72, 0.69)
  }
  nrm.needsUpdate = true
  return geo
}

function createFoliageDepthMaterial(tex: THREE.Texture): THREE.MeshDepthMaterial {
  return new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: tex,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  })
}

function createFoliageCardMaterial(
  tex: THREE.Texture,
  sharedUniforms: Ws3dShaderUniforms,
  sway: number,
  bayerUniform: { value: number } | null,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.45,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  applyWsArchShader(mat, sharedUniforms, bayerUniform, {
    foliageSway: sway,
    hasEmissiveMap: false,
  })
  return mat
}

function resolveFoliageGroundY(item: Ws3dFoliage2dDef, elevation: Ws3dElevationField): number {
  const lower = item.sprite.toLowerCase()
  if (lower.includes('reed') || lower.includes('river_stone')) {
    const vY = elevation.getTerrainVertexHeight(item.wx, item.wz)
    return Math.max(elevation.waterSurfaceY - 0.14, vY) + item.wy
  }
  return elevation.getGroundHeight(item.wx, item.wz) + item.wy
}

export async function buildWs3dFoliage2dLayer(
  assetCache: Ws3dAssetCache,
  skinTheme: string,
  items: readonly Ws3dFoliage2dDef[],
  elevation: Ws3dElevationField,
  sharedUniforms: Ws3dShaderUniforms,
): Promise<Ws3dFoliage2dOutcome> {
  const root = new THREE.Group()
  root.name = 'WS3D_Foliage2D'
  const disposables: { dispose: () => void }[] = []
  const occluderMeshes: THREE.Mesh[] = []
  const groupsById = new Map<string, Ws3dOccluderGroup>()

  if (items.length === 0) {
    return { root, occluderMeshes, occluderGroups: [], placedCount: 0, dispose: () => undefined }
  }

  const uniqueSprites = [...new Set(items.map((it) => it.sprite))]
  const spriteTextures = new Map<string, THREE.Texture>()
  const meshDepthMaterials = new Map<string, THREE.MeshDepthMaterial>()
  const instDepthMaterials = new Map<string, THREE.MeshDepthMaterial>()
  await Promise.all(
    uniqueSprites.map(async (file) => {
      const tex = await assetCache.loadSkinTexture(skinTheme, file, {
        srgb: true,
        repeat: false,
        fallbackColorHex: 0x456b34,
      })
      spriteTextures.set(file, tex)
      const meshDepthMat = createFoliageDepthMaterial(tex)
      const instDepthMat = createFoliageDepthMaterial(tex)
      meshDepthMaterials.set(file, meshDepthMat)
      instDepthMaterials.set(file, instDepthMat)
      disposables.push(meshDepthMat, instDepthMat)
    }),
  )

  const sharedGeo = createGroundedCardGeometry()
  disposables.push(sharedGeo)
  const batches = new Map<string, FoliageBatch>()
  const dummy = new THREE.Object3D()

  for (const item of items) {
    const tex = spriteTextures.get(item.sprite)
    if (!tex) continue
    const y = resolveFoliageGroundY(item, elevation)
    if (item.occluderGroupId) {
      let group = groupsById.get(item.occluderGroupId)
      if (!group) {
        group = {
          id: item.occluderGroupId,
          meshes: [],
          bayerUniform: { value: 1.0 },
          minFadeAlpha: 0.36,
          currentOpacity: 1.0,
          targetOpacity: 1.0,
        }
        groupsById.set(item.occluderGroupId, group)
      }
      const mat = createFoliageCardMaterial(tex, sharedUniforms, item.sway, group.bayerUniform ?? null)
      const mesh = new THREE.Mesh(sharedGeo, mat)
      mesh.position.set(item.wx, y - 0.04, item.wz)
      mesh.scale.set(item.widthM, item.heightM, 1)
      mesh.castShadow = item.castShadow
      mesh.receiveShadow = true
      mesh.userData.occluderGroupId = group.id
      if (item.castShadow) mesh.customDepthMaterial = meshDepthMaterials.get(item.sprite)
      disposables.push(mat)
      root.add(mesh)
      group.meshes.push(mesh)
      occluderMeshes.push(mesh)
      continue
    }

    const qSway = Math.round(item.sway * 20) / 20
    const batchKey = `${item.sprite}:${qSway.toFixed(2)}:${item.castShadow ? 1 : 0}`
    let batch = batches.get(batchKey)
    if (!batch) {
      batch = { sprite: item.sprite, sway: qSway, castShadow: item.castShadow, matrices: [] }
      batches.set(batchKey, batch)
    }
    dummy.position.set(item.wx, y - 0.04, item.wz)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(item.widthM, item.heightM, 1)
    dummy.updateMatrix()
    batch.matrices.push(dummy.matrix.clone())
  }

  for (const batch of batches.values()) {
    const tex = spriteTextures.get(batch.sprite)
    if (!tex || batch.matrices.length === 0) continue
    const mat = createFoliageCardMaterial(tex, sharedUniforms, batch.sway, null)
    const inst = new THREE.InstancedMesh(sharedGeo, mat, batch.matrices.length)
    inst.castShadow = batch.castShadow
    inst.receiveShadow = true
    inst.raycast = NOOP_RAYCAST
    if (batch.castShadow) inst.customDepthMaterial = instDepthMaterials.get(batch.sprite)
    for (let i = 0; i < batch.matrices.length; i += 1) {
      inst.setMatrixAt(i, batch.matrices[i]!)
    }
    inst.instanceMatrix.needsUpdate = true
    inst.computeBoundingSphere()
    disposables.push(mat, inst)
    root.add(inst)
  }

  freezeWs3dStaticSubtree(root)
  return {
    root,
    occluderMeshes,
    occluderGroups: [...groupsById.values()],
    placedCount: items.length,
    dispose() {
      root.parent?.remove(root)
      for (const d of disposables) d.dispose()
      disposables.length = 0
    },
  }
}
