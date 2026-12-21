// Planar 512x288 HalfFloat reflection (every-frame synced camera, frustum cull, cached exclusions), 128x128 depth baker, and plunge FX.

import * as THREE from 'three'
import { WS3D_QUALITY_SPECS, type Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import type { Ws3dShaderUniforms } from './ws3dShaders'

export function isPlanarWaterReflectionSupportedForQuality(profile: Ws3dQualityProfile): boolean {
  return WS3D_QUALITY_SPECS[profile].waterReflectionEnabled
}

const DEPTH_TEX_SIZE = 128
const DEPTH_MAX_M = 3.2
const SHALLOW_MAX_M = 0.8
const REFLECT_W = 512
const REFLECT_H = 288
const NOOP_RAYCAST = (): void => undefined

export interface BakedDepthMapResult { readonly texture: THREE.DataTexture; readonly boundsVec4: THREE.Vector4 }
export interface WaterfallPlungeAnchor { readonly wx: number; readonly wy: number; readonly wz: number; readonly radiusM: number }

export interface Ws3dWaterReflectionController {
  readonly renderTarget: THREE.WebGLRenderTarget
  readonly addExcludedObject: (obj: THREE.Object3D | null | undefined) => void
  readonly registerWaterMaterial: (mat: THREE.ShaderMaterial) => void
  readonly registerWaterMesh?: (mesh: THREE.Object3D) => void
  readonly setEnabled: (enabled: boolean) => void
  readonly setUpdateStride?: (stride: number) => void
  readonly isEnabled: () => boolean
  readonly precompilePrePasses?: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => Promise<void>
  readonly renderPrePasses: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void
  readonly dispose: () => void
}

export interface PlungePoolFxHandle {
  readonly update: (elapsedSec: number, dayNight: Ws3dDayNightState) => void
  readonly dispose: () => void
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)

function collectBridgeAndDockRects(
  scene: Ws3dWutongScene,
): Array<{ readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }> {
  const rects: Array<{ readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }> = []
  for (const a of scene.staticActors) {
    const slot = a.meshSlot.toLowerCase(); const cat = scene.meshes[a.meshSlot]?.category ?? ''
    if (cat !== 'bridge' && !slot.includes('plank') && !slot.includes('dock')) continue
    const sx = Math.abs(a.scale[0] || 1); const sz = Math.abs(a.scale[2] || 1)
    const hx = (slot.includes('dock') ? 3.8 : 3.2) * sx; const hz = (slot.includes('dock') ? 2.8 : 1.9) * sz
    rects.push({ minX: a.pos[0] - hx, maxX: a.pos[0] + hx, minZ: a.pos[2] - hz, maxZ: a.pos[2] + hz })
  }
  return rects
}

export function resolveWaterfallPlungeAnchor(scene: Ws3dWutongScene, waterY: number): WaterfallPlungeAnchor | null {
  for (const actor of scene.staticActors) {
    if (scene.meshes[actor.meshSlot]?.isWaterfall) return { wx: actor.pos[0], wy: waterY, wz: actor.pos[2] + 2.6, radiusM: 3.6 }
  }
  return null
}

/** Strips static foam-ring triangles inside the narrow waterfall cleft so shader shoreline foam takes over cleanly. */
export function stripCleftFoamTriangles(geometry: THREE.BufferGeometry, localMatrix: THREE.Matrix4, cleftX: number): THREE.BufferGeometry {
  const posAttr = geometry.getAttribute('position')
  const idxAttr = geometry.getIndex()
  if (!(posAttr instanceof THREE.BufferAttribute) || !idxAttr) return geometry
  const vA = new THREE.Vector3(); const vB = new THREE.Vector3(); const vC = new THREE.Vector3()
  const kept: number[] = []
  for (let i = 0; i < idxAttr.count; i += 3) {
    const a = idxAttr.getX(i); const b = idxAttr.getX(i + 1); const c = idxAttr.getX(i + 2)
    vA.fromBufferAttribute(posAttr, a).applyMatrix4(localMatrix)
    vB.fromBufferAttribute(posAttr, b).applyMatrix4(localMatrix)
    vC.fromBufferAttribute(posAttr, c).applyMatrix4(localMatrix)
    const cx = (vA.x + vB.x + vC.x) / 3
    const cz = (vA.z + vB.z + vC.z) / 3
    if (Math.abs(cx - cleftX) < 4.6 && cz < 24.8) continue
    kept.push(a, b, c)
  }
  if (kept.length === idxAttr.count) return geometry
  const cloned = geometry.clone()
  cloned.setIndex(kept)
  return cloned
}

function averageNeighborWaterDepth(depths: Float32Array, mask: Uint8Array, size: number, r: number, c: number): number {
  const idx = r * size + c
  let sum = 0; let count = 0
  const neighbors = [
    c > 0 ? idx - 1 : -1,
    c + 1 < size ? idx + 1 : -1,
    r > 0 ? idx - size : -1,
    r + 1 < size ? idx + size : -1,
  ]
  for (const ni of neighbors) {
    if (ni < 0) continue
    const d = depths[ni] ?? 0
    if (d > 0.04 || mask[ni] === 0) { sum += d; count += 1 }
  }
  return count > 0 ? Math.max(depths[idx] ?? 0, sum / count) : (depths[idx] ?? 0)
}

function diffuseMaskedDepthValues(depths: Float32Array, mask: Uint8Array, size: number, passes: number): void {
  const next = new Float32Array(depths)
  for (let pass = 0; pass < passes; pass += 1) {
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const idx = r * size + c
        if (mask[idx] !== 0) next[idx] = averageNeighborWaterDepth(depths, mask, size, r, c)
      }
    }
    depths.set(next)
  }
}

export function bakeHeightfieldDepthTexture(
  heightfield: Ws3dHeightfield, scene: Ws3dWutongScene, waterSurfaceY: number, disposables: { dispose: () => void }[],
): BakedDepthMapResult {
  const b = heightfield.getBounds()
  const depths = new Float32Array(DEPTH_TEX_SIZE * DEPTH_TEX_SIZE)
  const mask = new Uint8Array(DEPTH_TEX_SIZE * DEPTH_TEX_SIZE)
  const cleftWeights = new Float32Array(DEPTH_TEX_SIZE * DEPTH_TEX_SIZE)
  const bridgeRects = collectBridgeAndDockRects(scene)
  const plunge = resolveWaterfallPlungeAnchor(scene, waterSurfaceY)

  for (let r = 0; r < DEPTH_TEX_SIZE; r += 1) {
    const wz = b.minZ + ((r + 0.5) / DEPTH_TEX_SIZE) * b.depthM
    for (let c = 0; c < DEPTH_TEX_SIZE; c += 1) {
      const wx = b.minX + ((c + 0.5) / DEPTH_TEX_SIZE) * b.widthM
      const idx = r * DEPTH_TEX_SIZE + c
      const inBridge = bridgeRects.some((rc) => wx >= rc.minX && wx <= rc.maxX && wz >= rc.minZ && wz <= rc.maxZ)
      depths[idx] = inBridge ? 0 : Math.max(0, waterSurfaceY - heightfield.sampleHeight(wx, wz))
      mask[idx] = inBridge ? 1 : 0
      if (plunge && Math.abs(wx - plunge.wx) < 4.5 && wz >= plunge.wz - 3.5 && wz <= 25.0) {
        cleftWeights[idx] = wz > 21.0 ? clamp01(1 - (wz - 21.0) / 5.0) : 1
      }
    }
  }
  diffuseMaskedDepthValues(depths, mask, DEPTH_TEX_SIZE, 8)

  const rgba = new Uint8Array(DEPTH_TEX_SIZE * DEPTH_TEX_SIZE * 4)
  for (let i = 0; i < DEPTH_TEX_SIZE * DEPTH_TEX_SIZE; i += 1) {
    const d = depths[i]!; const off = i * 4
    rgba[off] = Math.round(clamp01(d / DEPTH_MAX_M) * 255)
    rgba[off + 1] = Math.round(clamp01(cleftWeights[i]!) * 255)
    rgba[off + 2] = Math.round(clamp01(d / SHALLOW_MAX_M) * 255)
    rgba[off + 3] = 255
  }
  const texture = new THREE.DataTexture(rgba, DEPTH_TEX_SIZE, DEPTH_TEX_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping; texture.wrapT = THREE.ClampToEdgeWrapping
  texture.flipY = false; texture.generateMipmaps = false; texture.needsUpdate = true
  disposables.push(texture)
  return { texture, boundsVec4: new THREE.Vector4(b.minX, b.minZ, b.widthM, b.depthM) }
}

const TMP_FWD = new THREE.Vector3(); const TMP_UP = new THREE.Vector3(); const TMP_TARGET = new THREE.Vector3()
const TMP_CLIP_NORMAL = new THREE.Vector3(0, 1, 0)
const TMP_PLANE = new THREE.Plane(); const TMP_CLIP = new THREE.Vector4(); const TMP_Q = new THREE.Vector4()
const TMP_SIZE = new THREE.Vector2(); const TMP_VP = new THREE.Vector4()
const TMP_FRUSTUM = new THREE.Frustum(); const TMP_PROJ_SCREEN = new THREE.Matrix4(); const TMP_BOX = new THREE.Box3()

/** Mirrors mainCam across Y=waterY (keeping right-handed winding) and applies oblique near-plane clipping. */
export function computeMirroredObliqueCamera(
  mainCam: THREE.PerspectiveCamera, reflectCam: THREE.PerspectiveCamera, waterY: number, clipBias = -0.02,
): void {
  mainCam.updateMatrixWorld()
  TMP_FWD.set(0, 0, -1).applyQuaternion(mainCam.quaternion)
  TMP_UP.set(0, 1, 0).applyQuaternion(mainCam.quaternion)
  reflectCam.fov = mainCam.fov; reflectCam.aspect = mainCam.aspect; reflectCam.near = mainCam.near; reflectCam.far = mainCam.far
  reflectCam.position.set(mainCam.position.x, 2 * waterY - mainCam.position.y, mainCam.position.z)
  reflectCam.up.set(-TMP_UP.x, TMP_UP.y, -TMP_UP.z).normalize()
  TMP_TARGET.set(reflectCam.position.x + TMP_FWD.x, reflectCam.position.y - TMP_FWD.y, reflectCam.position.z + TMP_FWD.z)
  reflectCam.lookAt(TMP_TARGET); reflectCam.updateMatrixWorld(true)

  reflectCam.projectionMatrix.copy(mainCam.projectionMatrix)
  TMP_CLIP_NORMAL.set(0, 1, 0)
  TMP_PLANE.set(TMP_CLIP_NORMAL, -(waterY + clipBias)).applyMatrix4(reflectCam.matrixWorldInverse)
  TMP_CLIP.set(TMP_PLANE.normal.x, TMP_PLANE.normal.y, TMP_PLANE.normal.z, TMP_PLANE.constant)
  const e = reflectCam.projectionMatrix.elements
  TMP_Q.set((Math.sign(TMP_CLIP.x) + e[8]!) / e[0]!, (Math.sign(TMP_CLIP.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!)
  const denom = TMP_CLIP.dot(TMP_Q)
  if (Math.abs(denom) > 1e-5) {
    const scale = 2 / denom
    e[2] = TMP_CLIP.x * scale; e[6] = TMP_CLIP.y * scale; e[10] = TMP_CLIP.z * scale + 1; e[14] = TMP_CLIP.w * scale
  }
  reflectCam.projectionMatrixInverse.copy(reflectCam.projectionMatrix).invert()
}

function syncWaterMaterialUniforms(
  mats: readonly THREE.ShaderMaterial[], tex: THREE.Texture, reflectMatrix: THREE.Matrix4, hasReflection: boolean,
): void {
  for (const mat of mats) {
    if (mat.uniforms.uReflectionMap) mat.uniforms.uReflectionMap.value = tex
    if (mat.uniforms.uHasReflection) mat.uniforms.uHasReflection.value = hasReflection ? 1 : 0
    if (mat.uniforms.uReflectMatrix) (mat.uniforms.uReflectMatrix.value as THREE.Matrix4).copy(reflectMatrix)
  }
}

function isAnyWaterVisibleInFrustum(camera: THREE.PerspectiveCamera, waterBoxes: readonly THREE.Box3[]): boolean {
  if (waterBoxes.length === 0) return true
  camera.updateMatrixWorld()
  TMP_PROJ_SCREEN.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  TMP_FRUSTUM.setFromProjectionMatrix(TMP_PROJ_SCREEN)
  for (const box of waterBoxes) {
    if (TMP_FRUSTUM.intersectsBox(box)) return true
  }
  return false
}

function hasLightInSubtree(root: THREE.Object3D): boolean {
  if (root instanceof THREE.Light || root.userData.ws3dHasLight === true) return true
  const children = root.children
  for (let i = 0; i < children.length; i += 1) {
    if (hasLightInSubtree(children[i]!)) return true
  }
  return false
}

function hideReflectionExcludedFast(
  excludedSet: ReadonlySet<THREE.Object3D>,
  scratchSaved: Array<{ readonly obj: THREE.Object3D; readonly vis: boolean }>,
): void {
  scratchSaved.length = 0
  for (const obj of excludedSet) {
    if (hasLightInSubtree(obj) || !obj.visible) continue
    scratchSaved.push({ obj, vis: true })
    obj.visible = false
  }
}

export function createPlanarWaterReflection(waterY: number): Ws3dWaterReflectionController {
  const renderTarget = new THREE.WebGLRenderTarget(REFLECT_W, REFLECT_H, {
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: true, samples: 0, generateMipmaps: false,
  })
  const reflectCam = new THREE.PerspectiveCamera(23.09, REFLECT_W / REFLECT_H, 0.5, 340)
  const excluded = new Set<THREE.Object3D>()
  const waterMats: THREE.ShaderMaterial[] = []
  const waterBoxes: THREE.Box3[] = []
  const reflectMatrix = new THREE.Matrix4()
  const scratchSaved: Array<{ readonly obj: THREE.Object3D; readonly vis: boolean }> = []
  let enabled = true
  let updateStride = 1
  let frameCursor = 0
  let hasValidReflection = false

  return {
    renderTarget,
    addExcludedObject(obj) {
      if (obj && !hasLightInSubtree(obj)) excluded.add(obj)
    },
    registerWaterMaterial(mat) {
      if (!waterMats.includes(mat)) waterMats.push(mat)
      syncWaterMaterialUniforms([mat], renderTarget.texture, reflectMatrix, enabled && hasValidReflection)
    },
    registerWaterMesh(mesh) {
      mesh.updateMatrixWorld(true)
      TMP_BOX.setFromObject(mesh)
      if (!TMP_BOX.isEmpty()) waterBoxes.push(TMP_BOX.clone())
    },
    setEnabled(nextEnabled) {
      enabled = nextEnabled
      if (!enabled) {
        hasValidReflection = false
        syncWaterMaterialUniforms(waterMats, renderTarget.texture, reflectMatrix, false)
      }
    },
    setUpdateStride(stride) {
      updateStride = Math.max(1, Math.floor(stride))
      frameCursor = 0
    },
    isEnabled: () => enabled,
    precompilePrePasses(renderer, scene, camera) {
      if (!enabled || waterMats.length === 0 || !isAnyWaterVisibleInFrustum(camera, waterBoxes)) return Promise.resolve()
      const rAny = renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> }
      if (typeof rAny.compileAsync !== 'function' && typeof renderer.compile !== 'function') return Promise.resolve()
      hideReflectionExcludedFast(excluded, scratchSaved)
      const prevTarget = renderer.getRenderTarget()
      try {
        computeMirroredObliqueCamera(camera, reflectCam, waterY, -0.02)
        renderer.setRenderTarget(renderTarget)
        if (typeof rAny.compileAsync === 'function') return rAny.compileAsync(scene, reflectCam).then(() => undefined)
        renderer.compile(scene, reflectCam)
        return Promise.resolve()
      } finally {
        for (const entry of scratchSaved) entry.obj.visible = entry.vis
        renderer.setRenderTarget(prevTarget)
      }
    },
    renderPrePasses(renderer, scene, camera) {
      renderer.getDrawingBufferSize(TMP_SIZE)
      const bufW = Math.max(1, TMP_SIZE.x); const bufH = Math.max(1, TMP_SIZE.y)
      for (const mat of waterMats) if (mat.uniforms.uResolution) (mat.uniforms.uResolution.value as THREE.Vector2).set(bufW, bufH)
      if (!enabled || waterMats.length === 0) {
        hasValidReflection = false
        syncWaterMaterialUniforms(waterMats, renderTarget.texture, reflectMatrix, false)
        return
      }
      if (!isAnyWaterVisibleInFrustum(camera, waterBoxes)) {
        hasValidReflection = false
        syncWaterMaterialUniforms(waterMats, renderTarget.texture, reflectMatrix, false)
        return
      }

      const shouldRenderNow = !hasValidReflection || updateStride <= 1 || (frameCursor % updateStride) === 0
      frameCursor += 1
      if (!shouldRenderNow) {
        syncWaterMaterialUniforms(waterMats, renderTarget.texture, reflectMatrix, true)
        return
      }

      hideReflectionExcludedFast(excluded, scratchSaved)
      const prevTarget = renderer.getRenderTarget(); const prevShadowAuto = renderer.shadowMap.autoUpdate
      const prevShadowNeeds = renderer.shadowMap.needsUpdate; const prevXr = renderer.xr.enabled
      renderer.getViewport(TMP_VP)
      try {
        renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.xr.enabled = false
        computeMirroredObliqueCamera(camera, reflectCam, waterY, -0.02)
        reflectMatrix.multiplyMatrices(reflectCam.projectionMatrix, reflectCam.matrixWorldInverse)
        renderer.setRenderTarget(renderTarget); renderer.clear(true, true, false); renderer.render(scene, reflectCam)
        hasValidReflection = true
        syncWaterMaterialUniforms(waterMats, renderTarget.texture, reflectMatrix, true)
      } finally {
        for (const entry of scratchSaved) entry.obj.visible = entry.vis
        renderer.setRenderTarget(prevTarget); renderer.setViewport(TMP_VP)
        renderer.shadowMap.autoUpdate = prevShadowAuto; renderer.shadowMap.needsUpdate = prevShadowNeeds; renderer.xr.enabled = prevXr
      }
    },
    dispose() { excluded.clear(); waterMats.length = 0; waterBoxes.length = 0; scratchSaved.length = 0; renderTarget.dispose() },
  }
}

const PLUNGE_DISC_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const PLUNGE_DISC_FRAG = /* glsl */ `
uniform float uTime; uniform float uNightFactor; uniform float uSnowAmount; varying vec2 vUv;
float pHash(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
float pNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 p = (vUv - 0.5) * 2.0; p.y -= 0.14;
  float plumeWidth = mix(0.68, 1.02, smoothstep(-0.35, 0.45, p.y));
  float outerFade = 1.0 - smoothstep(0.40, 0.96, length(vec2(p.x / plumeWidth, p.y * 0.92)));
  if (outerFade <= 0.004) discard;
  float nA = pNoise(vec2(p.x * 6.4, p.y * 2.2 + uTime * 2.4));
  float nB = pNoise(vec2(p.x * 12.5 + 3.1, p.y * 4.8 + uTime * 3.5));
  float streaks = smoothstep(0.32, 0.86, nA * 0.58 + nB * 0.42);
  float impactWisp = exp(-dot(vec2(p.x * 1.4, (p.y - 0.25) * 1.6), vec2(p.x * 1.4, (p.y - 0.25) * 1.6)) * 3.6) * (0.40 + 0.60 * nA);
  float southPlume = smoothstep(0.38, -0.58, p.y) * smoothstep(0.82, 0.12, abs(p.x)) * streaks;
  float foamMask = clamp((impactWisp * 0.44 + southPlume * 0.58) * outerFade, 0.0, 1.0);
  if (foamMask < 0.01) discard;
  vec3 dayCol = mix(vec3(0.72, 0.88, 0.89), vec3(0.90, 0.95, 0.96), clamp(streaks * 0.6 + impactWisp * 0.4, 0.0, 1.0));
  vec3 nightCol = mix(vec3(0.18, 0.28, 0.36), vec3(0.30, 0.42, 0.50), streaks);
  vec3 col = mix(dayCol, nightCol, uNightFactor) * (1.0 + clamp(uSnowAmount, 0.0, 1.0) * 0.04);
  gl_FragColor = vec4(col, foamMask * mix(0.48, 0.30, uNightFactor));
}`

const MIST_VERT = /* glsl */ `
attribute vec3 aOffset; attribute float aPhase; attribute float aScale; uniform float uTime; varying vec2 vUv; varying float vAlpha;
void main() {
  vUv = uv; float life = fract(uTime * 0.42 + aPhase);
  vec3 center = aOffset + vec3(sin(uTime * 0.9 + aPhase * 6.28) * 0.22, life * 0.78, life * 0.58);
  float size = aScale * (0.72 + life * 0.65);
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vAlpha = smoothstep(0.0, 0.22, life) * (1.0 - smoothstep(0.55, 1.0, life));
  gl_Position = projectionMatrix * viewMatrix * vec4(center + camRight * (position.x * size) + camUp * (position.y * size), 1.0);
}`

const MIST_FRAG = /* glsl */ `
uniform float uNightFactor; varying vec2 vUv; varying float vAlpha;
void main() {
  vec2 p = (vUv - 0.5) * 2.0; float d = dot(p, p);
  float alpha = exp(-d * 3.1) * smoothstep(1.0, 0.35, d) * vAlpha * mix(0.46, 0.24, uNightFactor);
  if (alpha < 0.005) discard;
  gl_FragColor = vec4(mix(vec3(0.82, 0.91, 0.92), vec3(0.28, 0.38, 0.46), uNightFactor), alpha);
}`

export function buildWaterfallPlungePoolFx(
  zoneRoot: THREE.Group, anchor: WaterfallPlungeAnchor, sharedUniforms: Ws3dShaderUniforms, disposables: { dispose: () => void }[],
): PlungePoolFxHandle {
  const fxGroup = new THREE.Group(); fxGroup.name = 'WS3D_PlungePoolFx'
  fxGroup.userData.ws3dHideInReflection = true; fxGroup.raycast = NOOP_RAYCAST
  const uNightFactor = { value: 0 }

  const discGeo = new THREE.PlaneGeometry(5.2, 5.6); discGeo.rotateX(-Math.PI / 2)
  const discMat = new THREE.ShaderMaterial({
    uniforms: { uTime: sharedUniforms.uTime, uNightFactor, uSnowAmount: sharedUniforms.uSeasonSnow },
    vertexShader: PLUNGE_DISC_VERT, fragmentShader: PLUNGE_DISC_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
  const discMesh = new THREE.Mesh(discGeo, discMat)
  discMesh.name = 'WS3D_PlungePoolFoamRing'; discMesh.position.set(anchor.wx, anchor.wy + 0.025, anchor.wz + 0.35)
  discMesh.renderOrder = 4; discMesh.userData.ws3dHideInReflection = true; discMesh.raycast = NOOP_RAYCAST
  fxGroup.add(discMesh)

  const mistCount = 7; const baseMistGeo = new THREE.PlaneGeometry(1.35, 1.05)
  const mistGeo = new THREE.InstancedBufferGeometry()
  mistGeo.index = baseMistGeo.getIndex()
  const posAttr = baseMistGeo.getAttribute('position'); const uvAttr = baseMistGeo.getAttribute('uv')
  if (posAttr) mistGeo.setAttribute('position', posAttr); if (uvAttr) mistGeo.setAttribute('uv', uvAttr)
  mistGeo.instanceCount = mistCount
  const offsets = new Float32Array(mistCount * 3); const phases = new Float32Array(mistCount); const scales = new Float32Array(mistCount)
  for (let i = 0; i < mistCount; i += 1) {
    offsets[i * 3] = anchor.wx + (i / (mistCount - 1) - 0.5) * 3.1
    offsets[i * 3 + 1] = anchor.wy + 0.06 + (i % 2) * 0.08
    offsets[i * 3 + 2] = anchor.wz - 0.75 + (i % 3) * 0.65
    phases[i] = (i * 0.37) % 1; scales[i] = 0.95 + (i % 3) * 0.28
  }
  mistGeo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3))
  mistGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1))
  mistGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1))

  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uTime: sharedUniforms.uTime, uNightFactor },
    vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
  const mistMesh = new THREE.Mesh(mistGeo, mistMat)
  mistMesh.name = 'WS3D_PlungePoolMist'; mistMesh.renderOrder = 5; mistMesh.frustumCulled = false
  mistMesh.userData.ws3dHideInReflection = true; mistMesh.raycast = NOOP_RAYCAST
  fxGroup.add(mistMesh); zoneRoot.add(fxGroup)
  disposables.push(discGeo, discMat, baseMistGeo, mistGeo, mistMat)
  return {
    update(_elapsedSec, dayNight) { uNightFactor.value = dayNight.nightFactor },
    dispose() { fxGroup.parent?.remove(fxGroup) },
  }
}
