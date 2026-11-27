// Fixed zero-GC pools for 3D VFX meshes (48), flying projectiles (32), dynamic impact lights (6), and floating damage text (24).

import * as THREE from 'three'
import type { WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { createBillboardLabelCanvas, getElementHexNumber, paintFloatingTextCanvas } from './ws3dActorCanvas'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { configureCrescentProjectileMesh, createGoldenCrescentBladeGeometry, createGoldenCrescentMaterial } from './ws3dGoldenCrescentMesh'
import { computeSubUvOffset, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'

const MESH_FX_POOL_SIZE = 48
const PROJECTILE_POOL_SIZE = 32
const IMPACT_LIGHT_POOL_SIZE = 6
const FLOATING_TEXT_POOL_SIZE = 24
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

interface MeshFxSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.ShaderMaterial
  active: boolean; meshKind: Ws3dVfxMeshKind; textureSlot: string; blendMode: 'additive' | 'alpha'
  colorHex: number; hdrIntensity: number; opacityScale: number; rows: number; cols: number
  elapsedSec: number; ttlSec: number
  startX: number; startY: number; startZ: number; endX: number; endY: number; endZ: number
  rotationRad: number; scaleM: number
}

interface ProjectileSlot {
  readonly group: THREE.Group; readonly boltMesh: THREE.Mesh; readonly boltMat: THREE.MeshBasicMaterial
  crescentMat: THREE.ShaderMaterial | null
  readonly trailMesh: THREE.Mesh; readonly trailMat: THREE.MeshBasicMaterial
  readonly glowSprite: THREE.Sprite; readonly glowMat: THREE.SpriteMaterial
  active: boolean; projId: string | null; isCrescentWave: boolean; isVerticalCrescent: boolean; textureSlot: string; colorHex: number; hdrIntensity: number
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
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  })
  const mesh = new THREE.Mesh(assetBank.getMeshGeometry('slash_arc_wide'), material)
  mesh.visible = false; mesh.renderOrder = 14; mesh.raycast = NOOP_RAYCAST
  return {
    mesh, material, active: false, meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sword_light',
    blendMode: 'additive', colorHex: 0xffffff, hdrIntensity: 2.0, opacityScale: 1, rows: 1, cols: 1,
    elapsedSec: 0, ttlSec: 0.35, startX: 0, startY: 0, startZ: 0, endX: 0, endY: 0, endZ: 0, rotationRad: 0, scaleM: 1,
  }
}

function createProjectileSlot(assetBank: Ws3dVfxAssetBank, trailGeo: THREE.PlaneGeometry, fallbackTex: THREE.Texture): ProjectileSlot {
  const group = new THREE.Group()
  group.visible = false; group.raycast = NOOP_RAYCAST
  const boltMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })
  const boltMesh = new THREE.Mesh(assetBank.getMeshGeometry('projectile_bolt'), boltMat)
  boltMesh.renderOrder = 15; boltMesh.raycast = NOOP_RAYCAST
  const trailMat = new THREE.MeshBasicMaterial({ map: fallbackTex, color: 0xffffff, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })
  const trailMesh = new THREE.Mesh(trailGeo, trailMat)
  trailMesh.renderOrder = 14; trailMesh.raycast = NOOP_RAYCAST
  const glowMat = new THREE.SpriteMaterial({ map: fallbackTex, color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const glowSprite = new THREE.Sprite(glowMat)
  glowSprite.scale.set(0.85, 0.85, 1); glowSprite.renderOrder = 15; glowSprite.raycast = NOOP_RAYCAST
  group.add(trailMesh, boltMesh, glowSprite)
  return { group, boltMesh, boltMat, crescentMat: null, trailMesh, trailMat, glowSprite, glowMat, active: false, projId: null, isCrescentWave: false, isVerticalCrescent: false, textureSlot: 'tex_trail_qi_ribbon', colorHex: 0xffffff, hdrIntensity: 2.2 }
}

function applyMeshFxPose(slot: MeshFxSlot, t: number): void {
  const yaw = -slot.rotationRad + Math.PI * 0.5
  if (slot.meshKind === 'slash_arc_wide') {
    const s = slot.scaleM * (0.78 + t * 0.44)
    slot.mesh.scale.set(s, s, s); slot.mesh.rotation.set(0.32, yaw + (t - 0.5) * 0.65, 0.12); return
  }
  if (slot.meshKind === 'slash_arc_crescent') {
    const s = slot.scaleM * (0.82 + t * 0.42)
    slot.mesh.scale.set(s, s, s); slot.mesh.rotation.set(0.46, yaw, -0.45 + t * 0.85); return
  }
  if (slot.meshKind === 'thrust_cone') {
    slot.mesh.scale.set(slot.scaleM * 0.36, slot.scaleM * 0.36, slot.scaleM * (0.45 + t * 0.65))
    slot.mesh.rotation.set(0, yaw, t * 5.0); return
  }
  if (slot.meshKind === 'vortex_pillar') {
    const r = slot.scaleM * (0.72 + t * 0.35)
    slot.mesh.scale.set(r, slot.scaleM * (0.5 + t * 0.95), r); slot.mesh.rotation.set(0, slot.elapsedSec * 5.2, 0); return
  }
  if (slot.meshKind === 'shield_dome') {
    const p = slot.scaleM * (0.85 + Math.sin(t * Math.PI) * 0.22)
    slot.mesh.scale.set(p, p, p); slot.mesh.rotation.set(0, slot.elapsedSec * 2.1, 0); return
  }
  if (slot.meshKind === 'projectile_bolt') {
    slot.mesh.position.set(
      slot.startX + (slot.endX - slot.startX) * t,
      slot.startY + (slot.endY - slot.startY) * t + Math.sin(t * Math.PI) * 0.22,
      slot.startZ + (slot.endZ - slot.startZ) * t,
    )
    slot.mesh.scale.setScalar(slot.scaleM * 0.95); slot.mesh.rotation.set(0, yaw, slot.elapsedSec * 10); return
  }
  const r = slot.scaleM * (0.42 + t * 0.95)
  slot.mesh.scale.set(r, slot.scaleM * 0.65, r); slot.mesh.rotation.set(0, slot.elapsedSec * 1.8, 0)
}

export class Ws3dVfxPools {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly meshPool: MeshFxSlot[] = []
  private readonly projectilePool: ProjectileSlot[] = []
  private readonly activeProjMap = new Map<string, ProjectileSlot>()
  private readonly lightPool: ImpactLightSlot[] = []
  private readonly textPool: FloatingTextSlot[] = []
  private readonly trailGeo = new THREE.PlaneGeometry(0.42, 1.45)
  private readonly crescentGeo = createGoldenCrescentBladeGeometry()
  private readonly textGeo = new THREE.PlaneGeometry(2.6, 0.65)
  private meshCursor = 0; private lightCursor = 0; private textCursor = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_VfxPools'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.trailGeo.rotateX(-Math.PI / 2)
    this.trailGeo.translate(0, 0, -0.78)
    const fallbackTex = assetBank.getFallbackTexture()

    for (let i = 0; i < MESH_FX_POOL_SIZE; i += 1) {
      const slot = createMeshFxSlot(assetBank, fallbackTex)
      this.meshPool.push(slot); this.root.add(slot.mesh)
    }
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i += 1) {
      const slot = createProjectileSlot(assetBank, this.trailGeo, fallbackTex)
      this.projectilePool.push(slot); this.root.add(slot.group)
    }
    for (let i = 0; i < IMPACT_LIGHT_POOL_SIZE; i += 1) {
      const light = new THREE.PointLight(0xffcc88, 0, 8, 1.45)
      light.visible = false
      this.lightPool.push({ light, active: false, elapsedSec: 0, ttlSec: 0.2, baseIntensity: 0 })
      this.root.add(light)
    }
    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i += 1) {
      const { canvas, texture } = createBillboardLabelCanvas(256, 64)
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
      const mesh = new THREE.Mesh(this.textGeo, material)
      mesh.visible = false; mesh.renderOrder = 32; mesh.raycast = NOOP_RAYCAST
      this.textPool.push({ mesh, material, canvas, texture, active: false, elapsedSec: 0, ttlSec: 0.65, baseX: 0, baseY: 0, baseZ: 0, riseM: 0.92 })
      this.root.add(mesh)
    }
  }

  public spawnMeshFx(params: Ws3dMeshFxSpawnParams): void {
    if (this.disposed) return
    const slot = this.meshPool.find((s) => !s.active) ?? this.meshPool[this.meshCursor++ % this.meshPool.length]!
    const { texture, meta } = this.assetBank.getTexture(params.textureSlot)
    slot.active = true; slot.meshKind = params.meshKind; slot.textureSlot = params.textureSlot
    slot.colorHex = params.colorHex; slot.hdrIntensity = params.hdrIntensity
    slot.opacityScale = Math.max(0.1, Math.min(1, params.opacityScale ?? 1))
    slot.blendMode = params.blendMode ?? meta?.blendMode ?? 'additive'
    slot.rows = params.rows ?? meta?.rows ?? 1; slot.cols = params.cols ?? meta?.cols ?? 1
    slot.elapsedSec = 0; slot.ttlSec = Math.max(0.12, params.ttlSec)
    slot.startX = params.wx; slot.startY = params.wy; slot.startZ = params.wz
    slot.endX = params.endWx ?? params.wx; slot.endY = params.endWy ?? params.wy; slot.endZ = params.endWz ?? params.wz
    slot.rotationRad = params.rotationRad; slot.scaleM = Math.max(0.22, params.scaleM)

    slot.mesh.geometry = this.assetBank.getMeshGeometry(params.meshKind)
    slot.mesh.position.set(slot.startX, slot.startY, slot.startZ)
    slot.mesh.visible = true
    slot.material.uniforms.uMap!.value = texture
    const isAdditive = slot.blendMode === 'additive'
    slot.material.uniforms.uAdditive!.value = isAdditive ? 1 : 0
    const nextBlend = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
    if (slot.material.blending !== nextBlend) { slot.material.blending = nextBlend; slot.material.needsUpdate = true }
    ;(slot.material.uniforms.uColor!.value as THREE.Color).setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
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
    slot.light.visible = true
  }

  public spawnFloatingText(wx: number, wy: number, wz: number, text: string, colorCss: string, fontPx: number, ttlSec = 0.68, riseM = 0.92): void {
    if (this.disposed || !text) return
    const slot = this.textPool.find((s) => !s.active) ?? this.textPool[this.textCursor++ % this.textPool.length]!
    slot.active = true; slot.elapsedSec = 0; slot.ttlSec = Math.max(0.25, ttlSec)
    slot.baseX = wx; slot.baseY = wy; slot.baseZ = wz; slot.riseM = riseM
    paintFloatingTextCanvas(slot.canvas, slot.texture, text, colorCss, fontPx)
    slot.mesh.position.set(wx, wy, wz); slot.material.opacity = 1; slot.mesh.visible = true
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    elapsedSec: number,
  ): void {
    if (this.disposed) return
    const seen = new Set<string>()
    const boltGeo = this.assetBank.getMeshGeometry('projectile_bolt')
    const glowTex = this.assetBank.getTexture('tex_util_radial_glow').texture
    for (const p of projectiles) {
      seen.add(p.projectileId)
      const slot = this.acquireProjectileSlot(p)
      if (!slot) continue
      this.applyProjectileTransform(slot, p, coordMapper, groundHeightFn, elapsedSec, boltGeo, glowTex)
    }
    for (const [id, slot] of this.activeProjMap.entries()) {
      if (seen.has(id)) continue
      slot.active = false; slot.projId = null; slot.group.visible = false
      this.activeProjMap.delete(id)
    }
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
    slot.isCrescentWave = slot.isVerticalCrescent || presetId === 'nm_bat_phuong_wave' || presetId === 'nm_nhat_thiem_wave' || v3?.textureSlot === 'tex_nm_slash_trail_gold'
    slot.textureSlot = v3?.textureSlot ?? 'tex_trail_qi_ribbon'
    slot.colorHex = v3?.lightColorHex ? Number.parseInt(v3.lightColorHex.slice(1), 16) : getElementHexNumber(p.element)
    slot.hdrIntensity = v3?.hdrIntensity ?? 2.3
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
    const scale = Math.max(0.7, Math.min(2.1, (p.radiusPx / coordMapper.pxPerMeterX) * 1.4))
    const yaw = Math.hypot(p.vx, p.vy) > 1 ? Math.atan2(p.vx, p.vy) : -p.rotationRad + Math.PI * 0.5
    const yOff = slot.isVerticalCrescent ? 1.25 : (slot.isCrescentWave ? 0.96 : 1.12)
    slot.group.position.set(pos.wx, groundHeightFn(pos.wx, pos.wz) + yOff, pos.wz)
    slot.group.rotation.set(0, yaw, 0)
    slot.group.scale.setScalar(slot.isCrescentWave ? 1.0 : scale)
    if (slot.isCrescentWave) {
      // Sculpted NormalBlending crescent blade-wave (horizontal W or vertical Khai Thien cone, ZERO orange orb, #729/#736).
      const noiseTex = this.assetBank.getTexture('tex_nm_fire_blade_aura').texture
      if (!slot.crescentMat) slot.crescentMat = createGoldenCrescentMaterial(noiseTex)
      configureCrescentProjectileMesh(slot.boltMesh, this.crescentGeo, slot.crescentMat, noiseTex, elapsedSec, slot.isVerticalCrescent)
      slot.trailMesh.visible = false
      slot.glowSprite.visible = false
      return
    }
    if (slot.boltMesh.geometry !== boltGeo) slot.boltMesh.geometry = boltGeo
    if (slot.boltMesh.material !== slot.boltMat) slot.boltMesh.material = slot.boltMat
    const trailTex = this.assetBank.getTexture(slot.textureSlot).texture
    if (slot.boltMat.map !== null) { slot.boltMat.map = null; slot.boltMat.needsUpdate = true }
    if (slot.trailMat.map !== trailTex) { slot.trailMat.map = trailTex; slot.trailMat.needsUpdate = true }
    if (slot.glowMat.map !== glowTex) { slot.glowMat.map = glowTex; slot.glowMat.needsUpdate = true }
    slot.boltMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
    slot.trailMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity * 0.85)
    slot.glowMat.color.setHex(slot.colorHex).multiplyScalar(slot.hdrIntensity)
    slot.boltMesh.position.set(0, 0, 0); slot.boltMesh.scale.set(1, 1, 1); slot.boltMesh.rotation.set(0, 0, elapsedSec * 9.5)
    slot.trailMesh.visible = true; slot.trailMesh.scale.set(1, 1, 1)
    slot.glowSprite.visible = true; slot.glowSprite.scale.set(0.85, 0.85, 1)
  }

  public update(dtSec: number, yawAngle: number): void {
    if (this.disposed) return
    this.stepMeshPool(dtSec)
    this.stepLightPool(dtSec)
    this.stepTextPool(dtSec, yawAngle)
  }

  private stepMeshPool(dtSec: number): void {
    for (const slot of this.meshPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      const { texture, meta } = this.assetBank.getTexture(slot.textureSlot)
      slot.material.uniforms.uMap!.value = texture
      const geo = this.assetBank.getMeshGeometry(slot.meshKind)
      if (slot.mesh.geometry !== geo) slot.mesh.geometry = geo
      const rows = meta?.rows ?? slot.rows; const cols = meta?.cols ?? slot.cols
      const rect = computeSubUvOffset(Math.floor(t * rows * cols), rows, cols)
      ;(slot.material.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
      ;(slot.material.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX + (rows === 1 && cols === 1 ? t * 0.45 : 0), rect.offsetY)
      applyMeshFxPose(slot, t)
      slot.material.uniforms.uOpacity!.value = (t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86)) * 0.96 * slot.opacityScale
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
    }
  }

  private stepLightPool(dtSec: number): void {
    for (const slot of this.lightPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      slot.light.intensity = slot.baseIntensity * (1 - t) * (1 - t)
      if (t >= 1) { slot.active = false; slot.light.visible = false; slot.light.intensity = 0 }
    }
  }

  private stepTextPool(dtSec: number, yawAngle: number): void {
    for (const slot of this.textPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      slot.mesh.position.set(slot.baseX, slot.baseY + t * slot.riseM, slot.baseZ)
      slot.mesh.rotation.set(0, yawAngle, 0)
      slot.material.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
    }
  }

  public getActiveMeshCount(): number { return this.meshPool.reduce((s, n) => s + (n.active ? 1 : 0), 0) }
  public getActiveProjectileCount(): number { return this.activeProjMap.size }
  public getActiveLightCount(): number { return this.lightPool.reduce((s, n) => s + (n.active ? 1 : 0), 0) }
  public getPoolCapacities(): { readonly mesh: number; readonly projectile: number; readonly light: number; readonly text: number } {
    return { mesh: this.meshPool.length, projectile: this.projectilePool.length, light: this.lightPool.length, text: this.textPool.length }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const s of this.meshPool) s.material.dispose()
    for (const p of this.projectilePool) { p.boltMat.dispose(); p.crescentMat?.dispose(); p.trailMat.dispose(); p.glowMat.dispose() }
    for (const t of this.textPool) { t.material.dispose(); t.texture.dispose() }
    this.trailGeo.dispose(); this.crescentGeo.dispose(); this.textGeo.dispose()
    this.meshPool.length = 0; this.projectilePool.length = 0; this.activeProjMap.clear()
    this.lightPool.length = 0; this.textPool.length = 0
    this.root.parent?.remove(this.root)
  }
}
