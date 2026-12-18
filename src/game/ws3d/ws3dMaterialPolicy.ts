import * as THREE from 'three'

export type Ws3dSwappableMapMaterial =
  | THREE.MeshBasicMaterial
  | THREE.MeshStandardMaterial
  | THREE.MeshLambertMaterial
  | THREE.SpriteMaterial
  | THREE.MeshDepthMaterial

let shared1x1WhiteTex: THREE.DataTexture | null = null

export function getShared1x1WhiteTexture(): THREE.DataTexture {
  if (shared1x1WhiteTex) return shared1x1WhiteTex
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
  tex.name = 'ws3d_shared_1x1_white'
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  shared1x1WhiteTex = tex
  return tex
}

function isSafeSinglePassMaterial(mat: THREE.Material): boolean {
  if (mat.blending === THREE.AdditiveBlending) return true
  if (mat.depthWrite === false) return true
  if (mat instanceof THREE.ShaderMaterial) return true
  if (mat instanceof THREE.MeshBasicMaterial) return true
  return false
}

export function enforceSinglePassMaterial(mat: THREE.Material): void {
  if (!mat.transparent || mat.side !== THREE.DoubleSide) return
  if (!isSafeSinglePassMaterial(mat)) return
  ;(mat as { forceSinglePass?: boolean }).forceSinglePass = true
}

export function enforceSinglePassSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const candidate = obj as THREE.Object3D & { material?: THREE.Material | THREE.Material[] }
    const mat = candidate.material
    if (!mat) return
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i += 1) {
        const entry = mat[i]
        if (entry) enforceSinglePassMaterial(entry)
      }
      return
    }
    enforceSinglePassMaterial(mat)
  })
}

export function swapWs3dMaterialMap(
  mat: Ws3dSwappableMapMaterial,
  nextMap: THREE.Texture | null,
): void {
  const resolved = nextMap ?? getShared1x1WhiteTexture()
  const hadMap = Boolean(mat.map)
  if (mat.map === resolved) return
  mat.map = resolved
  if (hadMap !== Boolean(resolved)) {
    mat.needsUpdate = true
  }
}

export function setWs3dSubtreeActive(root: THREE.Object3D, active: boolean): void {
  if (!active && root.userData.ws3dHasLight === true) return
  const wasActive = root.visible
  root.visible = active
  root.matrixWorldAutoUpdate = active
  if (!wasActive && active) {
    root.updateMatrixWorld(true)
  }
}

function freezeStaticNodeRecursive(node: THREE.Object3D): boolean {
  const isSkinned = (node as { isSkinnedMesh?: boolean }).isSkinnedMesh === true
  const isDynamicSelf = isSkinned || node.userData.ws3dDynamicMatrix === true
  let hasDynamic = isDynamicSelf
  const children = node.children
  for (let i = 0; i < children.length; i += 1) {
    if (freezeStaticNodeRecursive(children[i]!)) hasDynamic = true
  }
  if (!isDynamicSelf) {
    node.matrixAutoUpdate = false
    if (!hasDynamic) {
      node.matrixWorldAutoUpdate = false
    }
  }
  return hasDynamic
}

export function freezeWs3dStaticSubtree(root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  freezeStaticNodeRecursive(root)
}
