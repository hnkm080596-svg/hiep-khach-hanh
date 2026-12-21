// Grouped Bayer-dither occluders, GLB kit extraction, building contact AO, and headless fallback builders.

import * as THREE from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Ws3dDayNightController } from './ws3dDayNight'
import type { Ws3dCategoryKey, Ws3dPlacementDef } from './ws3dSchema'

export interface Ws3dOccluderFadeBinding {
  readonly mesh: THREE.Mesh
  readonly sharedMaterial: THREE.Material
  readonly createFadeMaterial: () => THREE.Material
  fadeMaterial?: THREE.Material | null
}

export interface Ws3dOccluderGroup {
  readonly id: string
  readonly meshes: THREE.Mesh[]
  readonly bayerUniform?: { value: number }
  readonly minFadeAlpha: number
  currentOpacity: number
  targetOpacity: number
  readonly fadeBindings?: Ws3dOccluderFadeBinding[]
  isFadingMaterials?: boolean
}

export interface KitMeshPart {
  readonly geometry: THREE.BufferGeometry
  readonly isFoliage: boolean
  readonly isDoubleSide: boolean
  readonly fallbackColorHex: number | null
}

const FOLIAGE_KEYWORDS = ['leaf', 'leaves', 'foliage', 'canopy', 'frond', 'crown']

function makeTranslatedBox(w: number, h: number, d: number, cy: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d)
  geo.translate(0, cy, 0)
  return geo
}

function makePitchedRoof(w: number, h: number, d: number, baseY: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(Math.max(w, d) * 0.74, h, 4)
  geo.rotateY(Math.PI * 0.25)
  geo.scale(w / Math.max(w, d), 1, d / Math.max(w, d))
  geo.translate(0, baseY + h * 0.5, 0)
  return geo
}

function buildFallbackBuilding(lower: string): KitMeshPart[] {
  const isShed = lower.includes('shed')
  const isGate = lower.includes('gate')
  const isTent = lower.includes('tent')
  const w = isShed ? 4.8 : isGate ? 5.6 : isTent ? 3.6 : lower.includes('hall') ? 10.4 : 8.2
  const d = isShed ? 2.8 : isGate ? 2.2 : isTent ? 3.2 : lower.includes('hall') ? 6.8 : 5.6
  const wallH = isShed ? 1.8 : isTent ? 1.6 : lower.includes('hall') ? 3.9 : 3.0
  const roofH = isShed ? 0.7 : isTent ? 0.9 : lower.includes('hall') ? 2.9 : 2.1
  return [
    { geometry: makeTranslatedBox(w, wallH, d, wallH * 0.5), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x8a7965 },
    { geometry: makePitchedRoof(w + 0.9, roofH, d + 0.9, wallH - 0.1), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x3b4856 },
  ]
}

export function buildProceduralKitParts(category: Ws3dCategoryKey, modelName: string): KitMeshPart[] {
  const lower = modelName.toLowerCase()
  if (category === 'buildings') return buildFallbackBuilding(lower)
  if (category === 'bridges') {
    return [
      { geometry: makeTranslatedBox(3.8, 0.24, 6.0, 0.1), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x8a7d6c },
      { geometry: makeTranslatedBox(3.4, 1.4, 5.2, -0.7), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x5c5348 },
    ]
  }
  if (category === 'walls') {
    return [{ geometry: makeTranslatedBox(4.0, 1.65, 0.45, 0.825), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x9c9282 }]
  }
  if (category === 'fences') {
    const isPalisade = lower.includes('palisade')
    const h = isPalisade ? 1.85 : 0.92
    return [{ geometry: makeTranslatedBox(isPalisade ? 3.0 : 2.6, h, 0.2, h * 0.5), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x7c5a3c }]
  }
  if (category === 'props') {
    const isGarden = lower.includes('carrot') || lower.includes('garden')
    const h = isGarden ? 0.45 : lower.includes('well') ? 2.2 : lower.includes('sign') ? 1.9 : 1.0
    return [{ geometry: makeTranslatedBox(isGarden ? 3.4 : 1.7, h, isGarden ? 2.0 : 1.3, h * 0.5), isFoliage: false, isDoubleSide: false, fallbackColorHex: isGarden ? 0x5f4a32 : 0x8c6844 }]
  }
  return [
    { geometry: makeTranslatedBox(0.18, 2.2, 0.18, 1.1), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0x4b382a },
    { geometry: makeTranslatedBox(0.32, 0.38, 0.32, 2.15), isFoliage: false, isDoubleSide: false, fallbackColorHex: 0xffb85c },
  ]
}

function isMaterialFoliage(mesh: THREE.Mesh): boolean {
  const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  const matName = rawMat?.name?.toLowerCase() ?? ''
  const meshName = mesh.name.toLowerCase()
  if (matName.includes('foliage') || FOLIAGE_KEYWORDS.some((kw) => meshName.includes(kw))) return true
  if (rawMat instanceof THREE.MeshStandardMaterial) return rawMat.alphaTest > 0 || rawMat.transparent
  return false
}

export function extractPartsFromGltfScene(scene: THREE.Object3D): KitMeshPart[] {
  scene.updateMatrixWorld(true)
  const parts: KitMeshPart[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return
    const geo = node.geometry.clone()
    geo.applyMatrix4(node.matrixWorld)
    const isFoliage = isMaterialFoliage(node)
    const rawMat = Array.isArray(node.material) ? node.material[0] : node.material
    const isDoubleSide = isFoliage || rawMat?.side === THREE.DoubleSide
    parts.push({ geometry: geo, isFoliage, isDoubleSide, fallbackColorHex: null })
  })
  return parts
}

export function parseGlbBuffer(
  loader: GLTFLoader,
  buffer: ArrayBuffer,
  resourcePath = '',
): Promise<THREE.Object3D | null> {
  return new Promise((resolve) => {
    loader.parse(buffer, resourcePath, (gltf) => resolve(gltf.scene), () => resolve(null))
  })
}

export function tryRegisterWs3dPlacementGlow(
  root: THREE.Group,
  category: Ws3dCategoryKey,
  item: Ws3dPlacementDef,
  groundY: number,
  glowPositions: Array<{ readonly wx: number; readonly wz: number }>,
  dayNight: Ws3dDayNightController,
): void {
  const shouldGlow = Boolean(item.emitsGlow) || category === 'lanterns' || item.model.toLowerCase().includes('campfire')
  if (!shouldGlow || glowPositions.length >= 10) return
  if (glowPositions.some((p) => Math.hypot(p.wx - item.wx, p.wz - item.wz) < 3.6)) return
  glowPositions.push({ wx: item.wx, wz: item.wz })

  const cfg = typeof item.emitsGlow === 'object' ? item.emitsGlow : {}
  const color = cfg.color ?? '#ffb652'
  const baseIntensity = cfg.intensity ?? (category === 'lanterns' ? 6.6 : 5.4)
  const radiusM = cfg.radiusM ?? (category === 'lanterns' ? 14.0 : 12.5)
  const offsetY = cfg.offsetY ?? (category === 'lanterns' ? 2.15 : 1.9)
  const light = new THREE.PointLight(color, baseIntensity, radiusM, 1.2)
  light.position.set(item.wx, groundY + item.wy + offsetY, item.wz)
  root.add(light)
  dayNight.registerGlowTarget({
    light,
    baseIntensity,
    alwaysLit: cfg.alwaysLit ?? item.model.toLowerCase().includes('campfire'),
    flickerSeed: item.wx * 0.37 + item.wz * 0.53,
  })
}

function refreshOccluderTargets(
  groups: readonly Ws3dOccluderGroup[],
  occluderMeshes: readonly THREE.Mesh[],
  raycaster: THREE.Raycaster,
  rayDir: THREE.Vector3,
  chestHelper: THREE.Vector3,
  cameraPos: THREE.Vector3,
  heroPos: THREE.Vector3,
  cachedGroupById?: ReadonlyMap<string, Ws3dOccluderGroup>,
): void {
  let groupById = cachedGroupById
  if (!groupById) {
    const built = new Map<string, Ws3dOccluderGroup>()
    for (const g of groups) built.set(g.id, g)
    groupById = built
  }
  for (const g of groups) g.targetOpacity = 1

  chestHelper.set(heroPos.x, heroPos.y + 1.25, heroPos.z)
  rayDir.subVectors(chestHelper, cameraPos)
  const dist = rayDir.length()
  if (dist <= 0.6 || occluderMeshes.length === 0) return

  raycaster.set(cameraPos, rayDir.normalize())
  raycaster.far = dist - 0.35
  const hits = raycaster.intersectObjects(occluderMeshes as THREE.Mesh[], false)
  for (const hit of hits) {
    const hitGroupId = hit.object.userData.occluderGroupId as string | undefined
    const matched = hitGroupId ? groupById.get(hitGroupId) : groups.find((g) => g.meshes.includes(hit.object as THREE.Mesh))
    if (matched) matched.targetOpacity = matched.minFadeAlpha
  }
  raycaster.far = Infinity
}

export function stepWs3dOccluderGroups(
  groups: readonly Ws3dOccluderGroup[],
  occluderMeshes: readonly THREE.Mesh[],
  raycaster: THREE.Raycaster,
  rayDir: THREE.Vector3,
  chestHelper: THREE.Vector3,
  cameraPos: THREE.Vector3,
  heroPos: THREE.Vector3,
  dtSec: number,
  cachedGroupById?: ReadonlyMap<string, Ws3dOccluderGroup>,
  skipRaycast = false,
): number {
  if (!skipRaycast) {
    refreshOccluderTargets(groups, occluderMeshes, raycaster, rayDir, chestHelper, cameraPos, heroPos, cachedGroupById)
  }

  const blend = Math.min(1, Math.max(0.05, dtSec * 10))
  let minAlpha = 1
  for (const g of groups) {
    g.currentOpacity += (g.targetOpacity - g.currentOpacity) * blend
    if (g.targetOpacity >= 0.999 && g.currentOpacity > 0.995) g.currentOpacity = 1.0
    const alpha = g.currentOpacity
    if (g.bayerUniform) g.bayerUniform.value = alpha
    const wantsFade = alpha < 0.999
    if (g.fadeBindings && g.fadeBindings.length > 0 && Boolean(g.isFadingMaterials) !== wantsFade) {
      g.isFadingMaterials = wantsFade
      for (const binding of g.fadeBindings) {
        if (wantsFade) {
          binding.fadeMaterial ??= binding.createFadeMaterial()
          binding.mesh.material = binding.fadeMaterial
        } else {
          binding.mesh.material = binding.sharedMaterial
        }
      }
    }
    if (alpha < minAlpha) minAlpha = alpha
  }
  return Math.round(minAlpha * 100) / 100
}

function hitTestSegment(
  meshes: readonly THREE.Mesh[],
  raycaster: THREE.Raycaster,
  rayDir: THREE.Vector3,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  farPadM: number,
): boolean {
  rayDir.subVectors(target, origin)
  const dist = rayDir.length()
  if (dist <= 0.15) return false
  raycaster.set(origin, rayDir.divideScalar(dist))
  raycaster.far = Math.max(0.05, dist + farPadM)
  const hits = raycaster.intersectObjects(meshes as THREE.Mesh[], false)
  raycaster.far = Infinity
  return hits.length > 0
}

export function probeWs3dHeadSilhouette(
  silhouetteMeshes: readonly THREE.Mesh[],
  raycaster: THREE.Raycaster,
  rayDir: THREE.Vector3,
  probeStart: THREE.Vector3,
  probeEnd: THREE.Vector3,
  cameraPos: THREE.Vector3,
  heroPos: THREE.Vector3,
): boolean {
  if (silhouetteMeshes.length === 0) return false
  // Probe camera-to-tilted-head and camera-to-upper-chest sightlines so front eaves/walls/gates trigger X-Ray without false back-wall hits.
  probeEnd.set(heroPos.x, heroPos.y + 1.78, heroPos.z - 0.50)
  if (hitTestSegment(silhouetteMeshes, raycaster, rayDir, cameraPos, probeEnd, -0.14)) {
    return true
  }
  probeStart.set(heroPos.x, heroPos.y + 1.45, heroPos.z - 0.30)
  return hitTestSegment(silhouetteMeshes, raycaster, rayDir, cameraPos, probeStart, -0.12)
}

function createContactAoTexture(): THREE.DataTexture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const ny = Math.abs(((y + 0.5) / size) * 2 - 1)
    for (let x = 0; x < size; x += 1) {
      const nx = Math.abs(((x + 0.5) / size) * 2 - 1)
      const edge = Math.max(nx, ny)
      const falloff = edge >= 1 ? 0 : Math.pow(1 - Math.max(0, (edge - 0.58) / 0.42), 1.6)
      const idx = (y * size + x) * 4
      data[idx] = 24
      data[idx + 1] = 20
      data[idx + 2] = 16
      data[idx + 3] = Math.round(falloff * 145)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export function attachBuildingContactAo(
  itemNode: THREE.Group,
  parts: readonly KitMeshPart[],
  disposables: { dispose: () => void }[],
): void {
  const box = new THREE.Box3()
  for (const part of parts) {
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    if (part.geometry.boundingBox) box.union(part.geometry.boundingBox)
  }
  if (box.isEmpty()) return
  const spanX = Math.max(1.2, box.max.x - box.min.x) + 0.85
  const spanZ = Math.max(1.2, box.max.z - box.min.z) + 0.85
  const cx = (box.min.x + box.max.x) * 0.5
  const cz = (box.min.z + box.max.z) * 0.5

  const tex = createContactAoTexture()
  const geo = new THREE.PlaneGeometry(spanX, spanZ)
  geo.rotateX(-Math.PI / 2)
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.72 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(cx, 0.018, cz)
  mesh.renderOrder = 1
  mesh.raycast = (): void => undefined
  disposables.push(tex, geo, mat)
  itemNode.add(mesh)
}
