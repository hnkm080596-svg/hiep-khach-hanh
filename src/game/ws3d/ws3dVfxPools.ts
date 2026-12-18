// Fixed zero-GC pools for 3D VFX meshes (48), flying projectiles (32), dynamic impact lights (6), and floating damage text (24).

import * as THREE from 'three'
import type { WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { createBillboardLabelCanvas, getElementHexNumber, paintFloatingTextCanvas } from './ws3dActorCanvas'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { configureCrescentProjectileMesh, createGoldenCrescentBladeGeometry, createGoldenCrescentMaterial } from './ws3dGoldenCrescentMesh'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import { computeSubUvOffset, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import { isInkNormalBlendTexture, vfxPxToWorldMeters } from './ws3dVfxScalePolicy'

const MESH_FX_POOL_SIZE = 48
const BILLBOARD_FX_POOL_SIZE = 16
const PROJECTILE_POOL_SIZE = 32
const IMPACT_LIGHT_POOL_SIZE = 4
const FLOATING_TEXT_POOL_SIZE = 24
const CLICK_PULSE_POOL_SIZE = 6
const NOOP_RAYCAST = (): void => undefined

const MESH_FX_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const MESH_FX_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uUvRepeat;
uniform vec2 uUvOffset;
uniform float uAdditive;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv * uUvRepeat + uUvOffset);
  float mask = uAdditive > 0.5 ? max(tex.a, max(tex.r, max(tex.g, tex.b))) : tex.a;
  float alpha = mask * uOpacity;
  if (alpha < 0.01) discard;
  vec3 rgb = tex.rgb * uColor * (uAdditive > 0.5 ? alpha : 1.0);
  gl_FragColor = vec4(rgb, uAdditive > 0.5 ? 1.0 : alpha);
}`

export interface Ws3dMeshFxSpawnParams {
  readonly meshKind: Ws3dVfxMeshKind
  readonly customMeshId?: string
  readonly textureSlot: string
  readonly colorHex: number
  readonly hdrIntensity: number
  readonly opacityScale?: number
  readonly blendMode?: 'additive' | 'alpha'
  readonly wx: number; readonly wy: number; readonly wz: number
  readonly endWx?: number; readonly endWy?: number; readonly endWz?: number
  readonly rotationRad: number
  readonly scaleM: number
  readonly ttlSec: number
  readonly rows?: number; readonly cols?: number
}

interface Ws3dBillboardFxSpawnParams {
  readonly textureSlot: string
  readonly colorHex: number
  readonly hdrIntensity: number
  readonly opacityScale?: number
  readonly blendMode?: 'additive' | 'alpha'
  readonly wx: number; readonly wy: number; readonly wz: number
  readonly vx?: number; readonly vy?: number; readonly vz?: number
  readonly sizeM: number
  readonly ttlSec: number
  readonly rows?: number; readonly cols?: number
  readonly fixedFrameIndex?: number
  readonly spinSpeedRad?: number
}

interface BillboardFxSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial
  active: boolean; textureSlot: string; blendMode: 'additive' | 'alpha'
  colorHex: number; hdrIntensity: number; opacityScale: number; rows: number; cols: number
  fixedFrameIndex: number | null; spinSpeedRad: number
  elapsedSec: number; ttlSec: number; sizeM: number
  startX: number; startY: number; startZ: number; vx: number; vy: number; vz: number
}

interface MeshFxSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial
  active: boolean; meshKind: Ws3dVfxMeshKind; customMeshId: string | null; textureSlot: string; blendMode: 'additive' | 'alpha'
  colorHex: number; hdrIntensity: number; opacityScale: number; rows: number; cols: number
  elapsedSec: number; ttlSec: number
  startX: number; startY: number; startZ: number; endX: number; endY: number; endZ: number
  rotationRad: number; scaleM: number
}

interface ProjectileSlot {
  readonly group: THREE.Group; readonly boltMesh: THREE.Mesh; readonly boltMat: THREE.MeshBasicMaterial
  readonly trailMesh: THREE.Mesh; readonly trailMat: THREE.MeshBasicMaterial
  readonly glowSprite: THREE.Sprite; readonly glowMat: THREE.SpriteMaterial
  active: boolean; projId: string | null; isCrescentWave: boolean; isVerticalCrescent: boolean; customMeshId: string | null; textureSlot: string; colorHex: number; hdrIntensity: number
}

interface ClickPulseSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial
  active: boolean; elapsedSec: number; ttlSec: number
}

interface ImpactLightSlot {
  readonly light: THREE.PointLight
  active: boolean; elapsedSec: number; ttlSec: number; baseIntensity: number
}

interface FloatingTextSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial
  readonly canvas: HTMLCanvasElement | null; readonly texture: THREE.Texture
  active: boolean; elapsedSec: number; ttlSec: number
  baseX: number; baseY: number; baseZ: number; riseM: number
}

function createMeshFxSlot(assetBank: Ws3dVfxAssetBank, fallbackTex: THREE.Texture): MeshFxSlot {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uColor: { value: new THREE.Color(0xffffff) }, uOpacity: { value: 0 },
      uUvRepeat: { value: new THREE.Vector2(1, 1) }, uUvOffset: { value: new THREE.Vector2(0, 0) }, uAdditive: { value: 1 },
    },
    vertexShader: MESH_FX_VERT, fragmentShader: MESH_FX_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: false,
  })
  const mesh = new THREE.Mesh(assetBank.getMeshGeometry('slash_arc_wide'), material)
  mesh.visible = false; mesh.renderOrder = 14; mesh.raycast = NOOP_RAYCAST
  mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
  return {
    mesh, material, active: false, meshKind: 'slash_arc_wide', customMeshId: null, textureSlot: 'tex_slash_sword_light',
    blendMode: 'additive', colorHex: 0xffffff, hdrIntensity: 2.0, opacityScale: 1, rows: 1, cols: 1,
    elapsedSec: 0, ttlSec: 0.35, startX: 0, startY: 0, startZ: 0, endX: 0, endY: 0, endZ: 0, rotationRad: 0, scaleM: 1,
  }
}

function createBillboardFxSlot(geo: THREE.PlaneGeometry, fallbackTex: THREE.Texture): BillboardFxSlot {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uColor: { value: new THREE.Color(0xffffff) }, uOpacity: { value: 0 },
      uUvRepeat: { value: new THREE.Vector2(1, 1) }, uUvOffset: { value: new THREE.Vector2(0, 0) }, uAdditive: { value: 0 },
    },
    vertexShader: MESH_FX_VERT, fragmentShader: MESH_FX_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.NormalBlending, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.visible = false; mesh.renderOrder = 16; mesh.raycast = NOOP_RAYCAST; mesh.rotation.order = 'YXZ'
  mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
  return {
    mesh, material, active: false, textureSlot: 'tex_thuy_peach_petal', blendMode: 'alpha',
    colorHex: 0xffffff, hdrIntensity: 0.95, opacityScale: 0.9, rows: 1, cols: 1, fixedFrameIndex: null, spinSpeedRad: 0,
    elapsedSec: 0, ttlSec: 0.6, sizeM: 0.32, startX: 0, startY: 0, startZ: 0, vx: 0, vy: 0, vz: 0,
  }
}

function createOpaqueWhiteMapTex(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createProjectileSlot(
  assetBank: Ws3dVfxAssetBank,
  trailGeo: THREE.PlaneGeometry,
  fallbackTex: THREE.Texture,
  opaqueWhiteTex: THREE.Texture,
): ProjectileSlot {
  const group = new THREE.Group()
  group.visible = false; group.raycast = NOOP_RAYCAST
  group.matrixAutoUpdate = false; group.matrixWorldAutoUpdate = false
  const boltMat = new THREE.MeshBasicMaterial({ map: opaqueWhiteTex, color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false })
  const boltMesh = new THREE.Mesh(assetBank.getMeshGeometry('projectile_bolt'), boltMat)
  boltMesh.renderOrder = 15; boltMesh.raycast = NOOP_RAYCAST
  const trailMat = new THREE.MeshBasicMaterial({ map: fallbackTex, color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false })
  const trailMesh = new THREE.Mesh(trailGeo, trailMat)
  trailMesh.renderOrder = 14; trailMesh.raycast = NOOP_RAYCAST
  const glowMat = new THREE.SpriteMaterial({ map: fallbackTex, color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const glowSprite = new THREE.Sprite(glowMat)
  glowSprite.scale.set(0.85, 0.85, 1); glowSprite.renderOrder = 15; glowSprite.raycast = NOOP_RAYCAST
  group.add(trailMesh, boltMesh, glowSprite)
  return { group, boltMesh, boltMat, trailMesh, trailMat, glowSprite, glowMat, active: false, projId: null, isCrescentWave: false, isVerticalCrescent: false, customMeshId: null, textureSlot: 'tex_trail_qi_ribbon', colorHex: 0xffffff, hdrIntensity: 2.2 }
}

function applyMeshFxPose(slot: MeshFxSlot, t: number): void {
  const yaw = -slot.rotationRad + Math.PI * 0.5
  if (slot.meshKind === 'slash_arc_wide') {
    const s = slot.scaleM * (0.72 + t * 0.28)
    slot.mesh.scale.set(s, s, s); slot.mesh.rotation.set(0.32, yaw + (t - 0.5) * 0.65, 0.12); return
  }
  if (slot.meshKind === 'slash_arc_crescent') {
    const s = slot.scaleM * (0.74 + t * 0.26)
    slot.mesh.scale.set(s, s, s); slot.mesh.rotation.set(0.46, yaw, -0.45 + t * 0.85); return
  }
  if (slot.meshKind === 'thrust_cone') {
    if (slot.customMeshId === 'palm_shock_cone') {
      const p = slot.scaleM * (0.72 + t * 0.28)
      slot.mesh.scale.set(p * 0.86, p * 0.86, p)
      slot.mesh.rotation.set(0, yaw, 0); return
    }
    slot.mesh.scale.set(slot.scaleM * 0.4, slot.scaleM * 0.4, slot.scaleM * (0.52 + t * 0.48))
    slot.mesh.rotation.set(0, yaw, t * 5.0); return
  }
  if (slot.meshKind === 'vortex_pillar') {
    const r = slot.scaleM * (0.72 + t * 0.28)
    slot.mesh.scale.set(r, slot.scaleM * (0.48 + t * 0.52), r); slot.mesh.rotation.set(0, slot.elapsedSec * 5.2, 0); return
  }
  if (slot.meshKind === 'shield_dome') {
    const p = slot.scaleM * (0.82 + Math.sin(t * Math.PI) * 0.18)
    slot.mesh.scale.set(p, p, p); slot.mesh.rotation.set(0, slot.elapsedSec * 2.1, 0); return
  }
  if (slot.meshKind === 'projectile_bolt') {
    slot.mesh.position.set(
      slot.startX + (slot.endX - slot.startX) * t,
      slot.startY + (slot.endY - slot.startY) * t + Math.sin(t * Math.PI) * 0.22,
      slot.startZ + (slot.endZ - slot.startZ) * t,
    )
    slot.mesh.scale.setScalar(Math.min(0.9, slot.scaleM * 0.85)); slot.mesh.rotation.set(0, yaw, slot.elapsedSec * 10); return
  }
  const r = slot.scaleM * (0.42 + t * 0.58)
  slot.mesh.scale.set(r, slot.scaleM * 0.65, r); slot.mesh.rotation.set(0, slot.elapsedSec * 1.8, 0)
}

export class Ws3dVfxPools {
  public readonly root = new THREE.Group()
  // Visual-only pool child group hidden in planar water reflections while keeping PointLights visible.
  private readonly visualRoot = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly meshPool: MeshFxSlot[] = []
  private readonly billboardPool: BillboardFxSlot[] = []
  private readonly projectilePool: ProjectileSlot[] = []
  private readonly activeProjMap = new Map<string, ProjectileSlot>()
  private readonly seenProjIds = new Set<string>()
  private readonly lightPool: ImpactLightSlot[] = []
  private readonly textPool: FloatingTextSlot[] = []
  private readonly clickPulsePool: ClickPulseSlot[] = []
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly trailGeo = new THREE.PlaneGeometry(0.42, 1.45)
  private readonly crescentGeo = createGoldenCrescentBladeGeometry()
  private readonly clickRingGeo = new THREE.RingGeometry(0.68, 1.0, 24)
  private readonly textGeo = new THREE.PlaneGeometry(2.6, 0.65)
  private readonly opaqueWhiteTex = createOpaqueWhiteMapTex()
  private readonly sharedCrescentMat: THREE.ShaderMaterial
  private meshCursor = 0; private billboardCursor = 0; private lightCursor = 0; private textCursor = 0; private clickPulseCursor = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_VfxPools'
    this.root.userData.ws3dHasLight = true
    this.root.raycast = NOOP_RAYCAST
    this.visualRoot.name = 'WS3D_VfxVisualPools'
    this.visualRoot.userData.ws3dHideInReflection = true
    this.visualRoot.raycast = NOOP_RAYCAST
    this.root.add(this.visualRoot)
    this.assetBank = assetBank
    this.trailGeo.rotateX(-Math.PI / 2)
    this.trailGeo.translate(0, 0, -0.78)
    this.clickRingGeo.rotateX(-Math.PI / 2)
    this.sharedCrescentMat = createGoldenCrescentMaterial(assetBank.getTexture('tex_nm_fire_blade_aura').texture)
    const fallbackTex = assetBank.getFallbackTexture()

    for (let i = 0; i < MESH_FX_POOL_SIZE; i += 1) {
      const slot = createMeshFxSlot(assetBank, fallbackTex)
      this.meshPool.push(slot); this.visualRoot.add(slot.mesh)
    }
    for (let i = 0; i < BILLBOARD_FX_POOL_SIZE; i += 1) {
      const slot = createBillboardFxSlot(this.billboardGeo, fallbackTex)
      this.billboardPool.push(slot); this.visualRoot.add(slot.mesh)
    }
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i += 1) {
      const slot = createProjectileSlot(assetBank, this.trailGeo, fallbackTex, this.opaqueWhiteTex)
      this.projectilePool.push(slot); this.visualRoot.add(slot.group)
    }
    for (let i = 0; i < IMPACT_LIGHT_POOL_SIZE; i += 1) {
      // Keep visible = true ALWAYS (toggle intensity 0 <-> >0) and keep outside reflection hide subtree to prevent shader thrash.
      const light = new THREE.PointLight(0xffcc88, 0, 8, 1.45)
      light.visible = true
      light.position.set(0, -100, 0)
      light.updateMatrix()
      light.matrixAutoUpdate = false; light.matrixWorldAutoUpdate = false
      this.lightPool.push({ light, active: false, elapsedSec: 0, ttlSec: 0.2, baseIntensity: 0 })
      this.root.add(light)
    }
    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i += 1) {
      const { canvas, texture } = createBillboardLabelCanvas(256, 64)
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
      const mesh = new THREE.Mesh(this.textGeo, material)
      mesh.visible = false; mesh.renderOrder = 32; mesh.raycast = NOOP_RAYCAST
      mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
      this.textPool.push({ mesh, material, canvas, texture, active: false, elapsedSec: 0, ttlSec: 0.65, baseX: 0, baseY: 0, baseZ: 0, riseM: 0.92 })
      this.visualRoot.add(mesh)
    }
    for (let i = 0; i < CLICK_PULSE_POOL_SIZE; i += 1) {
      const material = new THREE.MeshBasicMaterial({ color: 0xcfb57a, transparent: true, opacity: 0.44, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })
      const mesh = new THREE.Mesh(this.clickRingGeo, material)
      mesh.visible = false; mesh.raycast = NOOP_RAYCAST; mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
      this.clickPulsePool.push({ mesh, material, active: false, elapsedSec: 0, ttlSec: 0.42 })
      this.visualRoot.add(mesh)
    }
    setWs3dSubtreeActive(this.visualRoot, false)
  }

  public spawnMeshFx(params: Ws3dMeshFxSpawnParams): void {
    if (this.disposed) return
    const slot = this.meshPool.find((s) => !s.active) ?? this.meshPool[this.meshCursor++ % this.meshPool.length]!
    const { texture, meta } = this.assetBank.getTexture(params.textureSlot)
    slot.active = true; slot.meshKind = params.meshKind; slot.customMeshId = params.customMeshId ?? null; slot.textureSlot = params.textureSlot
    const isInkTex = isInkNormalBlendTexture(params.textureSlot)
    slot.colorHex = params.colorHex; slot.hdrIntensity = isInkTex ? Math.min(0.85, params.hdrIntensity) : params.hdrIntensity
    slot.opacityScale = Math.max(0.1, Math.min(1, params.opacityScale ?? 1))
    slot.blendMode = isInkTex ? 'alpha' : (params.blendMode ?? meta?.blendMode ?? 'additive')
    slot.rows = params.rows ?? meta?.rows ?? 1; slot.cols = params.cols ?? meta?.cols ?? 1
    slot.elapsedSec = 0; slot.ttlSec = Math.max(0.12, params.ttlSec)
    slot.startX = params.wx; slot.startY = params.wy; slot.startZ = params.wz
    slot.endX = params.endWx ?? params.wx; slot.endY = params.endWy ?? params.wy; slot.endZ = params.endWz ?? params.wz
    slot.rotationRad = params.rotationRad; slot.scaleM = Math.max(0.22, params.scaleM)

    slot.mesh.geometry = params.customMeshId
      ? this.assetBank.getCustomMeshGeometry(params.customMeshId)
      : this.assetBank.getMeshGeometry(params.meshKind)
    slot.mesh.position.set(slot.startX, slot.startY, slot.startZ)
    slot.mesh.visible = true
    setWs3dSubtreeActive(this.visualRoot, true)
    this.visualRoot.updateWorldMatrix(true, false)
    slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true)
    slot.material.uniforms.uMap!.value = texture
    const isAdditive = slot.blendMode === 'additive'
    slot.material.uniforms.uAdditive!.value = isAdditive ? 1 : 0
    const nextBlend = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
    if (slot.material.blending !== nextBlend) slot.material.blending = nextBlend
    ;(slot.material.uniforms.uColor!.value as THREE.Color).setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
  }

  public spawnBillboardFx(params: Ws3dBillboardFxSpawnParams): void {
    if (this.disposed) return
    const slot = this.billboardPool.find((s) => !s.active) ?? this.billboardPool[this.billboardCursor++ % this.billboardPool.length]!
    const { texture, meta } = this.assetBank.getTexture(params.textureSlot)
    const isInkTex = isInkNormalBlendTexture(params.textureSlot)
    slot.active = true; slot.textureSlot = params.textureSlot
    slot.blendMode = isInkTex ? 'alpha' : (params.blendMode ?? meta?.blendMode ?? 'alpha')
    slot.colorHex = params.colorHex; slot.hdrIntensity = isInkTex ? Math.min(0.85, params.hdrIntensity) : params.hdrIntensity
    slot.opacityScale = Math.max(0.1, Math.min(1, params.opacityScale ?? 0.9))
    slot.rows = params.rows ?? meta?.rows ?? 1; slot.cols = params.cols ?? meta?.cols ?? 1
    slot.fixedFrameIndex = params.fixedFrameIndex ?? null; slot.spinSpeedRad = params.spinSpeedRad ?? 0
    slot.elapsedSec = 0; slot.ttlSec = Math.max(0.15, params.ttlSec); slot.sizeM = Math.max(0.12, params.sizeM)
    slot.startX = params.wx; slot.startY = params.wy; slot.startZ = params.wz
    slot.vx = params.vx ?? 0; slot.vy = params.vy ?? 0; slot.vz = params.vz ?? 0
    slot.mesh.position.set(slot.startX, slot.startY, slot.startZ)
    slot.mesh.scale.setScalar(slot.sizeM); slot.mesh.visible = true
    setWs3dSubtreeActive(this.visualRoot, true)
    this.visualRoot.updateWorldMatrix(true, false)
    slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true)
    slot.material.uniforms.uMap!.value = texture
    const isAdditive = slot.blendMode === 'additive'
    slot.material.uniforms.uAdditive!.value = isAdditive ? 1 : 0
    const nextBlend = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
    if (slot.material.blending !== nextBlend) slot.material.blending = nextBlend
    ;(slot.material.uniforms.uColor!.value as THREE.Color).setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
    const rect = computeSubUvOffset(slot.fixedFrameIndex ?? 0, slot.rows, slot.cols)
    ;(slot.material.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
    ;(slot.material.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
  }

  public spawnImpactLight(wx: number, wy: number, wz: number, colorHex: number, radiusM: number, hdrIntensity: number, nightFactor: number): void {
    if (this.disposed || radiusM <= 0.1) return
    const slot = this.lightPool.find((s) => !s.active) ?? this.lightPool[this.lightCursor++ % this.lightPool.length]!
    slot.active = true; slot.elapsedSec = 0; slot.ttlSec = 0.22
    slot.baseIntensity = Math.min(18, Math.max(3.0, hdrIntensity * 3.2)) * (1 + 0.75 * nightFactor)
    slot.light.color.setHex(colorHex)
    slot.light.distance = Math.max(3.5, Math.min(12, radiusM * 1.45))
    slot.light.position.set(wx, wy + 1.15, wz)
    slot.light.intensity = slot.baseIntensity
    this.root.updateWorldMatrix(true, false)
    slot.light.updateMatrix(); slot.light.updateMatrixWorld(true)
  }

  public spawnFloatingText(wx: number, wy: number, wz: number, text: string, colorCss: string, fontPx: number, ttlSec = 0.68, riseM = 0.92): void {
    if (this.disposed || !text) return
    const slot = this.textPool.find((s) => !s.active) ?? this.textPool[this.textCursor++ % this.textPool.length]!
    slot.active = true; slot.elapsedSec = 0; slot.ttlSec = Math.max(0.25, ttlSec)
    slot.baseX = wx; slot.baseY = wy; slot.baseZ = wz; slot.riseM = riseM
    paintFloatingTextCanvas(slot.canvas, slot.texture, text, colorCss, fontPx)
    slot.mesh.position.set(wx, wy, wz); slot.material.opacity = 1; slot.mesh.visible = true
    setWs3dSubtreeActive(this.visualRoot, true)
    this.visualRoot.updateWorldMatrix(true, false)
    slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true)
  }

  public spawnClickPulse(wx: number, wy: number, wz: number): void {
    if (this.disposed) return
    const slot = this.clickPulsePool.find((s) => !s.active) ?? this.clickPulsePool[this.clickPulseCursor++ % this.clickPulsePool.length]!
    slot.active = true; slot.elapsedSec = 0; slot.ttlSec = 0.42
    slot.mesh.position.set(wx, wy, wz); slot.mesh.scale.set(0.35, 1, 0.35); slot.material.opacity = 0.44; slot.mesh.visible = true
    setWs3dSubtreeActive(this.visualRoot, true)
    this.visualRoot.updateWorldMatrix(true, false)
    slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true)
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    elapsedSec: number,
  ): void {
    if (this.disposed) return
    const seen = this.seenProjIds
    seen.clear()
    if (projectiles.length > 0) {
      setWs3dSubtreeActive(this.visualRoot, true)
      this.visualRoot.updateWorldMatrix(true, false)
    }
    const boltGeo = this.assetBank.getMeshGeometry('projectile_bolt')
    const glowTex = this.assetBank.getTexture('tex_util_radial_glow').texture
    for (const p of projectiles) {
      seen.add(p.projectileId)
      const slot = this.acquireProjectileSlot(p)
      if (!slot) continue
      this.applyProjectileTransform(slot, p, coordMapper, groundHeightFn, elapsedSec, boltGeo, glowTex)
      slot.group.updateMatrix(); slot.group.updateMatrixWorld(true)
    }
    for (const [id, slot] of this.activeProjMap.entries()) {
      if (seen.has(id)) continue
      slot.active = false; slot.projId = null; slot.group.visible = false
      this.activeProjMap.delete(id)
    }
    setWs3dSubtreeActive(this.visualRoot, this.hasActiveVisualPoolSlots())
  }

  private acquireProjectileSlot(p: WorldProjectileVisualState): ProjectileSlot | null {
    const existing = this.activeProjMap.get(p.projectileId)
    if (existing) return existing
    const slot = this.projectilePool.find((s) => !s.active)
    if (!slot) return null
    const v3 = p.vfx3d
    const presetId = v3?.presetId
    slot.active = true; slot.projId = p.projectileId
    slot.isVerticalCrescent = presetId === 'nm_khai_thien_vertical_wave'
    slot.isCrescentWave = slot.isVerticalCrescent || presetId === 'nm_bat_phuong_wave' || presetId === 'nm_nhat_thiem_wave' || v3?.textureSlot === 'tex_nm_slash_trail_gold' || v3?.textureSlot === 'tex_nm_fire_blade_aura'
    slot.customMeshId = v3?.customMeshId ?? null
    slot.textureSlot = v3?.textureSlot ?? 'tex_trail_qi_ribbon'
    slot.colorHex = v3?.lightColorHex ? Number.parseInt(v3.lightColorHex.slice(1), 16) : getElementHexNumber(p.element)
    slot.hdrIntensity = Math.min(1.35, v3?.hdrIntensity ?? 1.15)
    slot.group.visible = true
    this.activeProjMap.set(p.projectileId, slot)
    return slot
  }

  private applyProjectileTransform(
    slot: ProjectileSlot, p: WorldProjectileVisualState, coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number, elapsedSec: number,
    boltGeo: THREE.BufferGeometry, glowTex: THREE.Texture,
  ): void {
    const pos = coordMapper.coreToWorldXZ(p.x, p.y)
    const radiusM = vfxPxToWorldMeters(p.radiusPx)
    const isSaberCrescent = slot.customMeshId === 'saber_wave_crescent'
    // saber_wave_crescent.glb has native height 2.0m -> scale 0.58..0.66 yields sleek 1.16m..1.32m across all 12 zones.
    const scale = isSaberCrescent
      ? Math.max(0.58, Math.min(0.66, radiusM * 1.2))
      : Math.max(0.45, Math.min(0.95, radiusM * 1.35))
    const yaw = Math.hypot(p.vx, p.vy) > 1 ? Math.atan2(p.vx, p.vy) : -p.rotationRad + Math.PI * 0.5
    const yOff = slot.isVerticalCrescent ? 1.25 : (slot.isCrescentWave ? 0.96 : 1.12)
    slot.group.position.set(pos.wx, groundHeightFn(pos.wx, pos.wz) + yOff, pos.wz)
    slot.group.rotation.set(0, yaw, 0)
    slot.group.scale.setScalar(slot.isCrescentWave ? 1.0 : scale)
    if (slot.isCrescentWave) {
      // Sculpted NormalBlending crescent blade-wave (horizontal W or vertical Khai Thien cone, ZERO orange orb, #729/#736).
      const noiseTex = this.assetBank.getTexture('tex_nm_fire_blade_aura').texture
      configureCrescentProjectileMesh(slot.boltMesh, this.crescentGeo, this.sharedCrescentMat, noiseTex, elapsedSec, slot.isVerticalCrescent)
      slot.trailMesh.visible = false
      slot.glowSprite.visible = false
      return
    }
    const activeBoltGeo = slot.customMeshId ? this.assetBank.getCustomMeshGeometry(slot.customMeshId) : boltGeo
    if (slot.boltMesh.geometry !== activeBoltGeo) slot.boltMesh.geometry = activeBoltGeo
    if (slot.boltMesh.material !== slot.boltMat) slot.boltMesh.material = slot.boltMat
    const trailTex = this.assetBank.getTexture(slot.textureSlot).texture
    const mapBoltTex = slot.customMeshId ? trailTex : this.opaqueWhiteTex
    if (slot.boltMat.map !== mapBoltTex) slot.boltMat.map = mapBoltTex
    if (slot.trailMat.map !== trailTex) slot.trailMat.map = trailTex
    if (slot.glowMat.map !== glowTex) slot.glowMat.map = glowTex
    slot.boltMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
    slot.trailMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity * 0.85)
    slot.glowMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
    const isBladeMesh = isSaberCrescent || slot.customMeshId === 'flying_sword_dao'
    slot.boltMesh.position.set(0, 0, 0)
    slot.boltMesh.scale.setScalar(1)
    slot.boltMesh.rotation.set(0, 0, isBladeMesh ? 0 : elapsedSec * 9.5)
    slot.trailMesh.visible = true; slot.trailMesh.scale.set(isSaberCrescent ? 0.72 : 1, 1, isSaberCrescent ? 0.8 : 1)
    slot.glowSprite.visible = !isSaberCrescent; slot.glowSprite.scale.set(0.52, 0.52, 1)
  }

  public update(dtSec: number, yawAngle: number): void {
    if (this.disposed) return
    if (this.hasActivePoolSlots()) {
      this.stepMeshPool(dtSec)
      this.stepBillboardPool(dtSec, yawAngle)
      this.stepLightPool(dtSec)
      this.stepTextPool(dtSec, yawAngle)
      this.stepClickPulsePool(dtSec)
    }
    setWs3dSubtreeActive(this.visualRoot, this.hasActiveVisualPoolSlots())
  }

  private hasActiveVisualPoolSlots(): boolean {
    for (const s of this.meshPool) if (s.active) return true
    for (const b of this.billboardPool) if (b.active) return true
    if (this.activeProjMap.size > 0) return true
    for (const t of this.textPool) if (t.active) return true
    for (const c of this.clickPulsePool) if (c.active) return true
    return false
  }

  private hasActivePoolSlots(): boolean {
    if (this.hasActiveVisualPoolSlots()) return true
    for (const l of this.lightPool) if (l.active) return true
    return false
  }

  private stepBillboardPool(dtSec: number, yawAngle: number): void {
    let syncedParent = false
    for (const slot of this.billboardPool) {
      if (!slot.active) continue
      if (!syncedParent) { this.visualRoot.updateWorldMatrix(true, false); syncedParent = true }
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      const { texture, meta } = this.assetBank.getTexture(slot.textureSlot)
      slot.material.uniforms.uMap!.value = texture
      const rows = meta?.rows ?? slot.rows; const cols = meta?.cols ?? slot.cols
      const frame = slot.fixedFrameIndex ?? Math.floor(t * rows * cols)
      const rect = computeSubUvOffset(frame, rows, cols)
      ;(slot.material.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
      ;(slot.material.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
      const wobble = Math.sin(t * Math.PI) * 0.14
      slot.mesh.position.set(
        slot.startX + slot.vx * slot.elapsedSec,
        slot.startY + slot.vy * slot.elapsedSec + wobble,
        slot.startZ + slot.vz * slot.elapsedSec,
      )
      slot.mesh.rotation.set(-0.32, yawAngle, slot.elapsedSec * slot.spinSpeedRad)
      const scaleMul = t < 0.18 ? 0.68 + (t / 0.18) * 0.32 : 1.0 - (t - 0.18) * 0.18
      slot.mesh.scale.setScalar(slot.sizeM * scaleMul)
      slot.material.uniforms.uOpacity!.value = (t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88)) * slot.opacityScale
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
      else { slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true) }
    }
  }

  private stepClickPulsePool(dtSec: number): void {
    let syncedParent = false
    for (const slot of this.clickPulsePool) {
      if (!slot.active) continue
      if (!syncedParent) { this.visualRoot.updateWorldMatrix(true, false); syncedParent = true }
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      const s = 0.28 + t * 0.65
      slot.mesh.scale.set(s, 1, s)
      slot.material.opacity = (1 - t) * 0.44
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
      else { slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true) }
    }
  }

  private stepMeshPool(dtSec: number): void {
    let syncedParent = false
    for (const slot of this.meshPool) {
      if (!slot.active) continue
      if (!syncedParent) { this.visualRoot.updateWorldMatrix(true, false); syncedParent = true }
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      const { texture, meta } = this.assetBank.getTexture(slot.textureSlot)
      slot.material.uniforms.uMap!.value = texture
      const geo = slot.customMeshId
        ? this.assetBank.getCustomMeshGeometry(slot.customMeshId)
        : this.assetBank.getMeshGeometry(slot.meshKind)
      if (slot.mesh.geometry !== geo) slot.mesh.geometry = geo
      const rows = meta?.rows ?? slot.rows; const cols = meta?.cols ?? slot.cols
      const rect = computeSubUvOffset(Math.floor(t * rows * cols), rows, cols)
      ;(slot.material.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
      ;(slot.material.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX + (rows === 1 && cols === 1 ? t * 0.45 : 0), rect.offsetY)
      applyMeshFxPose(slot, t)
      slot.material.uniforms.uOpacity!.value = (t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86)) * 0.96 * slot.opacityScale
      if (t >= 1) { slot.active = false; slot.customMeshId = null; slot.mesh.visible = false }
      else { slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true) }
    }
  }

  private stepLightPool(dtSec: number): void {
    for (const slot of this.lightPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      slot.light.intensity = slot.baseIntensity * (1 - t) * (1 - t)
      if (t >= 1) {
        slot.active = false; slot.light.intensity = 0; slot.light.position.set(0, -100, 0)
        slot.light.updateMatrix(); slot.light.updateMatrixWorld(true)
      }
    }
  }

  private stepTextPool(dtSec: number, yawAngle: number): void {
    let syncedParent = false
    for (const slot of this.textPool) {
      if (!slot.active) continue
      if (!syncedParent) { this.visualRoot.updateWorldMatrix(true, false); syncedParent = true }
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      slot.mesh.position.set(slot.baseX, slot.baseY + t * slot.riseM, slot.baseZ)
      slot.mesh.rotation.set(0, yawAngle, 0)
      slot.material.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
      else { slot.mesh.updateMatrix(); slot.mesh.updateMatrixWorld(true) }
    }
  }

  public getActiveMeshCount(): number {
    return this.meshPool.reduce((s, n) => s + (n.active ? 1 : 0), 0)
      + this.billboardPool.reduce((s, n) => s + (n.active ? 1 : 0), 0)
  }
  public getActiveProjectileCount(): number { return this.activeProjMap.size }
  public getActiveLightCount(): number { return this.lightPool.reduce((s, n) => s + (n.active ? 1 : 0), 0) }
  public getPoolCapacities(): { readonly mesh: number; readonly projectile: number; readonly light: number; readonly text: number } {
    return { mesh: this.meshPool.length, projectile: this.projectilePool.length, light: this.lightPool.length, text: this.textPool.length }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const s of this.meshPool) s.material.dispose()
    for (const b of this.billboardPool) b.material.dispose()
    for (const p of this.projectilePool) { p.boltMat.dispose(); p.trailMat.dispose(); p.glowMat.dispose() }
    for (const t of this.textPool) { t.material.dispose(); t.texture.dispose() }
    for (const c of this.clickPulsePool) c.material.dispose()
    this.sharedCrescentMat.dispose()
    this.billboardGeo.dispose(); this.trailGeo.dispose(); this.crescentGeo.dispose(); this.clickRingGeo.dispose(); this.textGeo.dispose(); this.opaqueWhiteTex.dispose()
    this.meshPool.length = 0; this.billboardPool.length = 0; this.projectilePool.length = 0; this.activeProjMap.clear()
    this.lightPool.length = 0; this.textPool.length = 0; this.clickPulsePool.length = 0
    this.visualRoot.clear(); this.root.clear(); this.root.parent?.remove(this.root)
  }
}
