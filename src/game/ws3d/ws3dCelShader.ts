// HD-2D 3-band Cel-Anime Toon shader with lifted shadow floor, warm golden rim, ink outline, and jade X-Ray.

import * as THREE from 'three'

export const WS3D_INK_OUTLINE_HEX = 0x1c1816
export const WS3D_XRAY_JADE_HEX = 0x5ce8cc
export const WS3D_DEFAULT_OUTLINE_WIDTH = 0.01

const CUTOUT_MAT_RE = /hair|cutout|beard|bread|eyebrow|eyeblow|clotha|cloht_c|cloth_c/i
const NO_OUTLINE_MAT_RE = /eyebrow|eyeblow|eye(?!shadow)/i
const NOOP_RAYCAST = (): void => undefined

let sharedGradientMap: THREE.DataTexture | null = null

export interface Ws3dCelUniforms {
  readonly uRimColor: { value: THREE.Color }
  readonly uNightRimColor: { value: THREE.Color }
  readonly uRimPower: { value: number }
  readonly uRimStrength: { value: number }
  readonly uDayNightTint: { value: THREE.Color }
  readonly uNightFactor: { value: number }
  readonly uHitFlash: { value: number }
}

export interface Ws3dCelApplyOptions {
  readonly include3dOutline?: boolean
  readonly include3dXray?: boolean
}

export interface Ws3dCelMaterialSet {
  readonly celMaterials: readonly THREE.MeshToonMaterial[]
  readonly celUniforms: readonly Ws3dCelUniforms[]
  readonly outlineMaterials: readonly THREE.MeshBasicMaterial[]
  readonly outlineMeshes: readonly THREE.Mesh[]
  readonly xrayMaterials: readonly THREE.MeshBasicMaterial[]
  readonly xrayMeshes: readonly THREE.Mesh[]
  readonly bodyMeshes: readonly THREE.Mesh[]
  applyDayNight(nightFactor: number, tintColor: THREE.Color): void
  setHitFlash(intensity01: number): void
  setOpacity(opacity01: number): void
  setOutlineEnabled(enabled: boolean): void
  setOccluded(occluded: boolean): void
  syncVisibilityStates(): void
  setMaterialTint(color: THREE.ColorRepresentation): void
  setMaterialTexture(pattern: string | RegExp, texture: THREE.Texture): number
  dispose(): void
}

export function disposeObjectGpuResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    geometries.add(obj.geometry)
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const mat of mats) {
      materials.add(mat)
      if (
        (mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshBasicMaterial ||
          mat instanceof THREE.MeshToonMaterial) &&
        mat.map
      ) {
        textures.add(mat.map)
      }
    }
  })
  for (const geo of geometries) geo.dispose()
  for (const tex of textures) tex.dispose()
  for (const mat of materials) mat.dispose()
}

export function getSharedCelGradientMap(): THREE.DataTexture {
  if (sharedGradientMap) return sharedGradientMap
  const data = new Uint8Array([156, 156, 156, 255, 216, 216, 216, 255, 255, 255, 255, 255])
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.NoColorSpace
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  sharedGradientMap = tex
  return tex
}

function extractSourceProps(sourceMat: THREE.Material): {
  readonly name: string
  readonly map: THREE.Texture | null
  readonly color: THREE.Color
  readonly isCutout: boolean
  readonly skipOutline: boolean
} {
  const name = sourceMat.name || ''
  let map: THREE.Texture | null = null
  let color = new THREE.Color(0xffffff)
  if (
    sourceMat instanceof THREE.MeshStandardMaterial ||
    sourceMat instanceof THREE.MeshBasicMaterial ||
    sourceMat instanceof THREE.MeshLambertMaterial ||
    sourceMat instanceof THREE.MeshPhongMaterial ||
    sourceMat instanceof THREE.MeshToonMaterial
  ) {
    map = sourceMat.map ?? null
    color = sourceMat.color.clone()
  }
  if (map) map.colorSpace = THREE.SRGBColorSpace
  const isCutout =
    sourceMat.alphaTest > 0 || sourceMat.transparent || sourceMat.side === THREE.DoubleSide || CUTOUT_MAT_RE.test(name)
  return { name, map, color, isCutout, skipOutline: NO_OUTLINE_MAT_RE.test(name) }
}

const CEL_FRAG_UNIFORMS = `#include <common>
uniform vec3 uRimColor; uniform vec3 uNightRimColor;
uniform float uRimPower; uniform float uRimStrength;
uniform vec3 uDayNightTint; uniform float uNightFactor; uniform float uHitFlash;`

const CEL_FRAG_HOOK = `vec3 ws3dVd = normalize( vViewPosition );
float ws3dRim = pow( 1.0 - clamp( dot( normalize( normal ), ws3dVd ), 0.0, 1.0 ), uRimPower ) * uRimStrength;
vec3 ws3dRc = mix( uRimColor, uNightRimColor, uNightFactor );
vec3 ws3dFloor = diffuseColor.rgb * mix( 0.30, 0.22, uNightFactor );
outgoingLight = max( outgoingLight, ws3dFloor ) * uDayNightTint + ws3dRc * ws3dRim * ( 1.0 - 0.25 * uNightFactor );
outgoingLight = mix( outgoingLight, vec3( 1.0, 0.90, 0.68 ), uHitFlash );
#include <opaque_fragment>`

function createCelToonMaterial(sourceMat: THREE.Material, alphaTestThreshold = 0.42): {
  readonly material: THREE.MeshToonMaterial
  readonly uniforms: Ws3dCelUniforms
  readonly isCutout: boolean
  readonly skipOutline: boolean
  readonly map: THREE.Texture | null
} {
  const src = extractSourceProps(sourceMat)
  const uniforms: Ws3dCelUniforms = {
    uRimColor: { value: new THREE.Color(0xffe6ad) },
    uNightRimColor: { value: new THREE.Color(0x8cc2ff) },
    uRimPower: { value: 2.6 },
    uRimStrength: { value: 0.36 },
    uDayNightTint: { value: new THREE.Color(0xffffff) },
    uNightFactor: { value: 0 },
    uHitFlash: { value: 0 },
  }
  const mat = new THREE.MeshToonMaterial({
    name: `ws3d_cel_${src.name}`, color: src.color, map: src.map, gradientMap: getSharedCelGradientMap(),
    alphaTest: src.isCutout ? alphaTestThreshold : 0, transparent: false,
    side: src.isCutout ? THREE.DoubleSide : THREE.FrontSide, depthWrite: true,
  })
  mat.userData.ws3dCelUniforms = uniforms
  mat.customProgramCacheKey = () => 'ws3d_cel_toon_v2'
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', CEL_FRAG_UNIFORMS)
      .replace('#include <opaque_fragment>', CEL_FRAG_HOOK)
  }
  return { material: mat, uniforms, isCutout: src.isCutout, skipOutline: src.skipOutline, map: src.map }
}

const OUTLINE_VERT_HOOK = `#ifdef USE_SKINNING
vec3 ws3dOutNrm = normalize( objectNormal );
#else
vec3 ws3dOutNrm = normalize( normal );
#endif
vec4 ws3dBaseMv = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
ws3dBaseMv = batchingMatrix * ws3dBaseMv;
#endif
#ifdef USE_INSTANCING
ws3dBaseMv = instanceMatrix * ws3dBaseMv;
#endif
ws3dBaseMv = modelViewMatrix * ws3dBaseMv;
transformed += ws3dOutNrm * ( uOutlineWidth * clamp( max( 1.5, -ws3dBaseMv.z ) / 26.0, 0.55, 1.55 ) );
#include <project_vertex>`

const OUTLINE_CUTOUT_FRAG = '#ifdef USE_MAP\ndiffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif'

function createInvertedHullOutlineMaterial(
  outlineWidth: number, map: THREE.Texture | null, alphaTest: number,
): THREE.MeshBasicMaterial {
  const widthUniform = { value: Math.max(0.002, outlineWidth) }
  const useCutout = Boolean(map && alphaTest > 0)
  const mat = new THREE.MeshBasicMaterial({
    name: 'ws3d_ink_outline', color: WS3D_INK_OUTLINE_HEX,
    map: useCutout ? map : null, alphaTest: useCutout ? alphaTest : 0,
    side: THREE.BackSide, depthWrite: true, depthTest: true,
  })
  mat.userData.uOutlineWidth = widthUniform
  mat.customProgramCacheKey = () => (useCutout ? 'ws3d_cel_outline_cut_v2' : 'ws3d_cel_outline_v2')
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = widthUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uOutlineWidth;')
      .replace('#include <project_vertex>', OUTLINE_VERT_HOOK)
    if (useCutout) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', OUTLINE_CUTOUT_FRAG)
  }
  return mat
}

const XRAY_VARYINGS = '#include <common>\nvarying vec3 vWs3dXrayViewPos;\nvarying vec3 vWs3dXrayNormal;'
const XRAY_VERT_HOOK = `#include <project_vertex>
vWs3dXrayViewPos = -mvPosition.xyz;
#ifdef USE_SKINNING
vWs3dXrayNormal = normalize( normalMatrix * objectNormal );
#else
vWs3dXrayNormal = normalize( normalMatrix * normal );
#endif`
const XRAY_FRAG_HOOK = `float ws3dXfres = pow( 1.0 - abs( dot( normalize( vWs3dXrayNormal ), normalize( vWs3dXrayViewPos ) ) ), 1.6 );
outgoingLight = mix( outgoingLight * 0.80, outgoingLight * 1.48, ws3dXfres );
diffuseColor.a = clamp( diffuseColor.a * ( 0.65 + 0.65 * ws3dXfres ), 0.18, 0.88 );
#include <opaque_fragment>`

function createXraySilhouetteMaterial(doubleSided: boolean): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    name: 'ws3d_xray_silhouette', color: WS3D_XRAY_JADE_HEX, transparent: true, opacity: 0.54,
    depthTest: true, depthFunc: THREE.GreaterDepth, depthWrite: false,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  })
  mat.customProgramCacheKey = () => 'ws3d_cel_xray_v2'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', XRAY_VARYINGS).replace('#include <project_vertex>', XRAY_VERT_HOOK)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', XRAY_VARYINGS).replace('#include <opaque_fragment>', XRAY_FRAG_HOOK)
  }
  return mat
}

function createBoundSiblingMesh(
  sourceMesh: THREE.Mesh, material: THREE.Material | THREE.Material[], nameSuffix: string,
): THREE.Mesh {
  const sibling =
    sourceMesh instanceof THREE.SkinnedMesh
      ? new THREE.SkinnedMesh(sourceMesh.geometry, material)
      : new THREE.Mesh(sourceMesh.geometry, material)
  if (sourceMesh instanceof THREE.SkinnedMesh && sibling instanceof THREE.SkinnedMesh) {
    sibling.bind(sourceMesh.skeleton, sourceMesh.bindMatrix)
  }
  sibling.name = `${sourceMesh.name}_${nameSuffix}`
  sibling.userData.ws3dSourceMesh = sourceMesh
  sibling.position.copy(sourceMesh.position)
  sibling.quaternion.copy(sourceMesh.quaternion)
  sibling.scale.copy(sourceMesh.scale)
  sibling.castShadow = false
  sibling.receiveShadow = false
  sibling.frustumCulled = false
  sibling.raycast = NOOP_RAYCAST
  return sibling
}

function convertMeshMaterials(
  mesh: THREE.Mesh, outlineThickness: number, include3dOutline: boolean,
  celMaterials: THREE.MeshToonMaterial[], celUniforms: Ws3dCelUniforms[], outlineMaterials: THREE.MeshBasicMaterial[],
): { readonly outlineMatArg: THREE.Material | THREE.Material[] | null; readonly hasCutout: boolean } {
  const srcList = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  const celList: THREE.MeshToonMaterial[] = []
  const outList: THREE.MeshBasicMaterial[] = []
  let hasCutout = false
  let anyOutline = false

  for (const srcMat of srcList) {
    const built = createCelToonMaterial(srcMat)
    celList.push(built.material)
    celMaterials.push(built.material)
    celUniforms.push(built.uniforms)
    if (built.isCutout) hasCutout = true
    if (!include3dOutline) continue
    const outMat = built.skipOutline
      ? new THREE.MeshBasicMaterial({ visible: false })
      : createInvertedHullOutlineMaterial(outlineThickness, built.isCutout ? built.map : null, built.isCutout ? 0.42 : 0)
    if (!built.skipOutline) {
      outMat.name = `ws3d_ink_outline_${srcMat.name || 'body'}`
      anyOutline = true
    }
    outList.push(outMat)
    outlineMaterials.push(outMat)
  }

  mesh.material = Array.isArray(mesh.material) ? celList : celList[0]!
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.raycast = NOOP_RAYCAST
  if (!include3dOutline || !anyOutline) return { outlineMatArg: null, hasCutout }
  return { outlineMatArg: Array.isArray(mesh.material) ? outList : outList[0]!, hasCutout }
}

function buildCelMaterialHandle(parts: {
  readonly celMaterials: THREE.MeshToonMaterial[]
  readonly celUniforms: Ws3dCelUniforms[]
  readonly outlineMaterials: THREE.MeshBasicMaterial[]
  readonly outlineMeshes: THREE.Mesh[]
  readonly xrayMaterials: THREE.MeshBasicMaterial[]
  readonly xrayMeshes: THREE.Mesh[]
  readonly bodyMeshes: THREE.Mesh[]
}): Ws3dCelMaterialSet {
  let curOpacity = 1
  let outlineLodEnabled = true
  let curOccluded = false
  const syncVisibilityStates = (): void => {
    const showOutline = outlineLodEnabled && curOpacity > 0.5
    for (const om of parts.outlineMeshes) {
      const src = om.userData.ws3dSourceMesh as THREE.Mesh | undefined
      om.visible = showOutline && (src ? src.visible : true)
    }
    for (const xm of parts.xrayMeshes) {
      const src = xm.userData.ws3dSourceMesh as THREE.Mesh | undefined
      xm.visible = curOccluded && (src ? src.visible : true)
    }
  }
  return {
    ...parts,
    applyDayNight(nightFactor: number, tintColor: THREE.Color): void {
      const nf = Math.max(0, Math.min(1, nightFactor))
      for (const u of parts.celUniforms) { u.uNightFactor.value = nf; u.uDayNightTint.value.copy(tintColor) }
    },
    setHitFlash(intensity01: number): void {
      const clamped = Math.max(0, Math.min(1, intensity01))
      for (const u of parts.celUniforms) u.uHitFlash.value = clamped
    },
    setOpacity(opacity01: number): void {
      curOpacity = Math.max(0, Math.min(1, opacity01))
      for (const m of parts.celMaterials) { m.transparent = curOpacity < 0.99; m.opacity = curOpacity }
      syncVisibilityStates()
    },
    setOutlineEnabled(enabled: boolean): void {
      if (outlineLodEnabled === enabled) return
      outlineLodEnabled = enabled
      syncVisibilityStates()
    },
    setOccluded(occluded: boolean): void {
      curOccluded = occluded
      syncVisibilityStates()
    },
    syncVisibilityStates,
    setMaterialTint(color: THREE.ColorRepresentation): void {
      for (const m of parts.celMaterials) m.color.set(color)
    },
    setMaterialTexture(pattern: string | RegExp, texture: THREE.Texture): number {
      let updated = 0
      const rx = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern
      for (const m of parts.celMaterials) {
        if (!rx.test(m.name)) continue
        m.map = texture; m.needsUpdate = true; updated += 1
      }
      return updated
    },
    dispose(): void {
      for (const m of parts.celMaterials) m.dispose()
      for (const m of parts.outlineMaterials) m.dispose()
      for (const m of parts.xrayMaterials) m.dispose()
      for (const om of parts.outlineMeshes) om.parent?.remove(om)
      for (const xm of parts.xrayMeshes) xm.parent?.remove(xm)
    },
  }
}

export function applyCelAnimeRigMaterials(
  actorRoot: THREE.Object3D,
  outlineThickness = WS3D_DEFAULT_OUTLINE_WIDTH,
  options: Ws3dCelApplyOptions = {},
): Ws3dCelMaterialSet {
  const include3dOutline = options.include3dOutline ?? true
  const include3dXray = options.include3dXray ?? true
  const bodyMeshes: THREE.Mesh[] = []
  actorRoot.traverse((obj) => { if (obj instanceof THREE.Mesh) bodyMeshes.push(obj) })

  const celMaterials: THREE.MeshToonMaterial[] = []
  const celUniforms: Ws3dCelUniforms[] = []
  const outlineMaterials: THREE.MeshBasicMaterial[] = []
  const outlineMeshes: THREE.Mesh[] = []
  const xrayMaterials: THREE.MeshBasicMaterial[] = []
  const xrayMeshes: THREE.Mesh[] = []
  const xrayOpaque = include3dXray ? createXraySilhouetteMaterial(false) : null
  const xrayCutout = include3dXray ? createXraySilhouetteMaterial(true) : null
  if (xrayOpaque && xrayCutout) xrayMaterials.push(xrayOpaque, xrayCutout)

  for (const mesh of bodyMeshes) {
    const { outlineMatArg, hasCutout } = convertMeshMaterials(
      mesh, outlineThickness, include3dOutline, celMaterials, celUniforms, outlineMaterials,
    )
    const parent = mesh.parent ?? actorRoot
    if (outlineMatArg) {
      const outlineMesh = createBoundSiblingMesh(mesh, outlineMatArg, 'outline')
      parent.add(outlineMesh)
      outlineMeshes.push(outlineMesh)
    }
    if (xrayOpaque && xrayCutout) {
      const xrayMesh = createBoundSiblingMesh(mesh, hasCutout ? xrayCutout : xrayOpaque, 'xray')
      xrayMesh.visible = false
      xrayMesh.renderOrder = 25
      parent.add(xrayMesh)
      xrayMeshes.push(xrayMesh)
    }
  }

  return buildCelMaterialHandle({
    celMaterials, celUniforms, outlineMaterials, outlineMeshes, xrayMaterials, xrayMeshes, bodyMeshes,
  })
}
