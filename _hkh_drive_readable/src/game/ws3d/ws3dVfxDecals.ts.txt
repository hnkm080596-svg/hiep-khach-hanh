// Terrain-conforming 3D ground decals (10x10 heightfield grid) for one-shot bursts and persistent activeGroundZones.

import * as THREE from 'three'
import type { ElementOrPhysical } from '@/core/contracts/combat'
import type { WorldGroundZoneVisualState } from '@/core/contracts/worldRuntime'
import { getElementHexNumber } from './ws3dActorCanvas'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { computeSubUvOffset, type Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { isInkNormalBlendTexture, vfxPxToWorldMeters } from './ws3dVfxScalePolicy'

const DECAL_SEGMENTS = 10
const DECAL_LIFT_M = 0.048
const CLIFF_FADE_START_M = 1.2
const CLIFF_FADE_SPAN_M = 0.9
const BURST_DECAL_POOL_SIZE = 16
const ZONE_DECAL_POOL_SIZE = 12
const NOOP_RAYCAST = (): void => undefined
// tex_util_telegraph_ring.png (256x256) paints its ring inside (64..191, 64..191) = 50% empty transparent border.
// Crop UV to the inner 0.5x0.5 square so the visible outer warning ring matches slot.radiusM 1:1.
const TELEGRAPH_RING_UV = { repeatX: 0.5, repeatY: 0.5, offsetX: 0.25, offsetY: 0.25 } as const

function applySlotUvRect(slot: DecalSlot, frameIndex: number): void {
  const rect = slot.textureSlot === 'tex_util_telegraph_ring'
    ? TELEGRAPH_RING_UV
    : computeSubUvOffset(frameIndex, slot.rows, slot.cols)
  ;(slot.material.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
  ;(slot.material.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
}

const DECAL_VERT = /* glsl */ `
attribute float aCliffAlpha;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vUv = uv;
  vCliffAlpha = aCliffAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const DECAL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec2 uUvRepeat;
uniform vec2 uUvOffset;
uniform float uAdditive;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vec2 uv = vUv * uUvRepeat + uUvOffset;
  vec4 tex = texture2D(uMap, uv);
  float mask = uAdditive > 0.5 ? max(tex.a, max(tex.r, max(tex.g, tex.b))) : tex.a;
  float alpha = mask * uOpacity * vCliffAlpha;
  if (alpha < 0.01) discard;
  vec3 rgb = tex.rgb * uColor * (uAdditive > 0.5 ? alpha : 1.0);
  gl_FragColor = vec4(rgb, uAdditive > 0.5 ? 1.0 : alpha);
}`

interface DecalSlot {
  readonly mesh: THREE.Mesh
  readonly geometry: THREE.PlaneGeometry
  readonly cliffAttr: THREE.BufferAttribute
  readonly material: THREE.ShaderMaterial
  active: boolean
  zoneId: string | null
  textureSlot: string
  blendMode: 'additive' | 'alpha'
  rows: number
  cols: number
  elapsedSec: number
  ttlSec: number
  baseOpacity: number
  spinSpeedRad: number
  baseColorHex: number
  hdrIntensity: number
  centerWx: number
  centerWz: number
  radiusM: number
}

export function conformDecalGeometryToHeightfield(
  geo: THREE.PlaneGeometry,
  cliffAttr: THREE.BufferAttribute,
  centerWx: number,
  centerWz: number,
  radiusM: number,
  rotationY: number,
  groundHeightFn: (wx: number, wz: number) => number,
): number {
  const baseY = groundHeightFn(centerWx, centerWz)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const cosR = Math.cos(rotationY)
  const sinR = Math.sin(rotationY)
  const count = pos.count
  const cols = DECAL_SEGMENTS + 1

  for (let i = 0; i < count; i += 1) {
    const ix = i % cols
    const iz = Math.floor(i / cols)
    const lx = ((ix / DECAL_SEGMENTS) - 0.5) * 2 * radiusM
    const lz = ((iz / DECAL_SEGMENTS) - 0.5) * 2 * radiusM
    const rx = lx * cosR - lz * sinR
    const rz = lx * sinR + lz * cosR
    const sampleH = groundHeightFn(centerWx + rx, centerWz + rz)
    const delta = sampleH - baseY
    const absDelta = Math.abs(delta)
    const cliffFade = absDelta <= CLIFF_FADE_START_M
      ? 1
      : Math.max(0, 1 - (absDelta - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
    const clampedY = Math.max(-1.4, Math.min(1.4, delta)) + DECAL_LIFT_M
    pos.setXYZ(i, rx, clampedY, rz)
    cliffAttr.setX(i, cliffFade)
  }
  pos.needsUpdate = true
  cliffAttr.needsUpdate = true
  geo.computeBoundingSphere()
  return baseY
}

export const CHAN_VO_THAT_TINH_ZONE_VISUAL_ID = 'zone_chan_vo_that_tinh'

interface ActiveThatTinhCircle { wx: number; wz: number; radiusM: number; remainingSec: number }
interface BankThatTinhState { readonly zones: ActiveThatTinhCircle[]; predicate: ((wx: number, wz: number) => boolean) | null }

const thatTinhStateByBank = new WeakMap<Ws3dVfxAssetBank, BankThatTinhState>()

function getOrCreateThatTinhState(bank: Ws3dVfxAssetBank): BankThatTinhState {
  let st = thatTinhStateByBank.get(bank)
  if (!st) { st = { zones: [], predicate: null }; thatTinhStateByBank.set(bank, st) }
  return st
}

export function setThatTinhZonePredicateForBank(bank: Ws3dVfxAssetBank, predicate: ((wx: number, wz: number) => boolean) | null): void {
  getOrCreateThatTinhState(bank).predicate = predicate
}

export function isPointInThatTinhZoneForBank(bank: Ws3dVfxAssetBank, wx: number, wz: number): boolean {
  const st = thatTinhStateByBank.get(bank)
  if (!st) return false
  if (st.predicate?.(wx, wz)) return true
  for (const z of st.zones) {
    if (z.remainingSec > 0 && Math.hypot(wx - z.wx, wz - z.wz) <= z.radiusM + 0.35) return true
  }
  return false
}

export function decayThatTinhZonesForBank(bank: Ws3dVfxAssetBank, dtSec: number): void {
  const st = thatTinhStateByBank.get(bank)
  if (!st || st.zones.length === 0) return
  for (let i = st.zones.length - 1; i >= 0; i -= 1) {
    const z = st.zones[i]!; z.remainingSec -= dtSec
    if (z.remainingSec <= 0) st.zones.splice(i, 1)
  }
}

export function resolveGroundZoneTextureSlot(zoneVisualId: string, element: ElementOrPhysical): {
  readonly textureSlot: string; readonly blendMode: 'additive' | 'alpha'; readonly spinSpeedRad: number; readonly hdrIntensity: number
} {
  const low = zoneVisualId.toLowerCase()
  if (low.includes('that_tinh') || low.includes('dipper')) {
    return { textureSlot: 'tex_vd_airflow_ring', blendMode: 'alpha', spinSpeedRad: 0.4, hdrIntensity: 1.3 }
  }
  if (low.includes('khai_thien') || low.includes('fissure')) {
    return { textureSlot: 'tex_nm_earth_fissure_gold', blendMode: 'alpha', spinSpeedRad: 0, hdrIntensity: 1.55 }
  }
  if (low.includes('swastika') || low.includes('nhu_lai') || low.includes('buddha') || low.includes('phat')) {
    return { textureSlot: 'tex_kim_swastika', blendMode: 'additive', spinSpeedRad: 0.65, hdrIntensity: 1.26 }
  }
  if (low.includes('dharma') || low.includes('thiet_bo') || low.includes('kim_cang')) {
    return { textureSlot: 'tex_kim_decal_seal', blendMode: 'additive', spinSpeedRad: 0.55, hdrIntensity: 1.24 }
  }
  if (low.includes('taiji')) return { textureSlot: 'tex_tho_taiji_ink', blendMode: 'alpha', spinSpeedRad: 0.45, hdrIntensity: 0.85 }
  if (low.includes('bagua') || low.includes('quake') || element === 'earth') {
    return { textureSlot: 'tex_tho_bagua_array', blendMode: 'additive', spinSpeedRad: 0.55, hdrIntensity: 2.0 }
  }
  if (low.includes('miasma') || low.includes('poison') || low.includes('venom') || element === 'wood') {
    return { textureSlot: 'tex_moc_poison_miasma', blendMode: 'alpha', spinSpeedRad: 0.35, hdrIntensity: 1.45 }
  }
  if (low.includes('fire') || low.includes('scorch') || low.includes('flame') || element === 'fire') {
    return { textureSlot: 'tex_hoa_scorch_crater', blendMode: 'additive', spinSpeedRad: 0.25, hdrIntensity: 2.2 }
  }
  if (low.includes('peach') || low.includes('frost') || low.includes('water') || low.includes('star') || element === 'water') {
    return { textureSlot: 'tex_thuy_frost_array', blendMode: 'additive', spinSpeedRad: 0.5, hdrIntensity: 2.0 }
  }
  return { textureSlot: 'tex_kim_vajra_ring', blendMode: 'additive', spinSpeedRad: 0.65, hdrIntensity: 2.1 }
}

function createDecalSlot(fallbackTex: THREE.Texture, renderOrder: number): DecalSlot {
  const geometry = new THREE.PlaneGeometry(2, 2, DECAL_SEGMENTS, DECAL_SEGMENTS)
  geometry.rotateX(-Math.PI / 2)
  const vCount = geometry.getAttribute('position').count
  const cliffAttr = new THREE.BufferAttribute(new Float32Array(vCount).fill(1), 1)
  geometry.setAttribute('aCliffAlpha', cliffAttr)

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uColor: { value: new THREE.Color(0xffffff) }, uOpacity: { value: 0 },
      uUvRepeat: { value: new THREE.Vector2(1, 1) }, uUvOffset: { value: new THREE.Vector2(0, 0) }, uAdditive: { value: 1 },
    },
    vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false; mesh.renderOrder = renderOrder; mesh.raycast = NOOP_RAYCAST
  return {
    mesh, geometry, cliffAttr, material, active: false, zoneId: null, textureSlot: 'tex_util_radial_glow',
    blendMode: 'additive', rows: 1, cols: 1, elapsedSec: 0, ttlSec: 0.5, baseOpacity: 0.85,
    spinSpeedRad: 0, baseColorHex: 0xffffff, hdrIntensity: 1.8, centerWx: 0, centerWz: 0, radiusM: 1,
  }
}

export class Ws3dVfxDecalManager {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly seenZoneIds = new Set<string>()
  private readonly burstPool: DecalSlot[] = []
  private readonly zonePool: DecalSlot[] = []
  private readonly activeZoneMap = new Map<string, DecalSlot>()
  private burstCursor = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_VfxGroundDecals'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    const fallbackTex = assetBank.getFallbackTexture()
    for (let i = 0; i < BURST_DECAL_POOL_SIZE; i += 1) {
      const slot = createDecalSlot(fallbackTex, 9)
      this.burstPool.push(slot); this.root.add(slot.mesh)
    }
    for (let i = 0; i < ZONE_DECAL_POOL_SIZE; i += 1) {
      const slot = createDecalSlot(fallbackTex, 8)
      this.zonePool.push(slot); this.root.add(slot.mesh)
    }
  }

  private configureSlotMaterial(slot: DecalSlot): void {
    const { texture, meta } = this.assetBank.getTexture(slot.textureSlot)
    const isAdditive = slot.blendMode === 'additive'
    slot.material.uniforms.uMap!.value = texture
    slot.material.uniforms.uAdditive!.value = isAdditive ? 1 : 0
    const nextBlend = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
    if (slot.material.blending !== nextBlend) {
      slot.material.blending = nextBlend
    }
    if (meta && slot.rows === 1 && slot.cols === 1 && (meta.rows > 1 || meta.cols > 1)) {
      slot.rows = meta.rows; slot.cols = meta.cols
    }
    ;(slot.material.uniforms.uColor!.value as THREE.Color).setHex(slot.baseColorHex).multiplyScalar(slot.hdrIntensity)
  }

  public spawnBurstDecal(options: {
    readonly wx: number; readonly wz: number; readonly radiusM: number; readonly textureSlot: string
    readonly colorHex: number; readonly hdrIntensity: number; readonly blendMode: 'additive' | 'alpha'
    readonly ttlSec: number; readonly rows?: number; readonly cols?: number
    readonly rotationRad?: number; readonly opacity?: number; readonly groundHeightFn: (wx: number, wz: number) => number
  }): void {
    if (this.disposed) return
    const slot = this.burstPool.find((s) => !s.active) ?? this.burstPool[this.burstCursor++ % this.burstPool.length]!
    const isInkTex = isInkNormalBlendTexture(options.textureSlot)
    slot.active = true; slot.zoneId = null; slot.textureSlot = options.textureSlot; slot.blendMode = isInkTex ? 'alpha' : options.blendMode
    slot.rows = options.rows ?? 1; slot.cols = options.cols ?? 1; slot.elapsedSec = 0
    slot.ttlSec = Math.max(0.12, options.ttlSec); slot.baseOpacity = options.opacity ?? 0.88; slot.spinSpeedRad = 0
    slot.baseColorHex = options.colorHex; slot.hdrIntensity = isInkTex ? Math.min(0.85, options.hdrIntensity) : options.hdrIntensity
    slot.centerWx = options.wx; slot.centerWz = options.wz; slot.radiusM = Math.max(0.45, options.radiusM)
    const baseY = conformDecalGeometryToHeightfield(
      slot.geometry, slot.cliffAttr, slot.centerWx, slot.centerWz, slot.radiusM, options.rotationRad ?? 0, options.groundHeightFn,
    )
    slot.mesh.position.set(slot.centerWx, baseY, slot.centerWz); slot.mesh.rotation.set(0, 0, 0); slot.mesh.visible = true
    this.configureSlotMaterial(slot)
    applySlotUvRect(slot, 0)
  }

  private createZoneDecalSlot(
    zone: WorldGroundZoneVisualState, coordMapper: Ws3dCoordMapper, groundHeightFn: (wx: number, wz: number) => number,
  ): DecalSlot | undefined {
    const slot = this.zonePool.find((s) => !s.active)
    if (!slot) return undefined
    const style = resolveGroundZoneTextureSlot(zone.zoneVisualId, zone.element)
    const v3 = zone.vfx3d; const pos = coordMapper.coreToWorldXZ(zone.x, zone.y)
    slot.active = true; slot.zoneId = zone.zoneId; slot.textureSlot = v3?.textureSlot ?? style.textureSlot
    const meta = this.assetBank.getTexture(slot.textureSlot).meta
    const isInkTex = isInkNormalBlendTexture(slot.textureSlot)
    slot.blendMode = isInkTex ? 'alpha' : (meta?.blendMode ?? style.blendMode)
    slot.rows = v3?.subUvRows ?? meta?.rows ?? 1; slot.cols = v3?.subUvCols ?? meta?.cols ?? 1
    slot.elapsedSec = 0; slot.ttlSec = Math.max(0.5, zone.durationSec)
    slot.baseOpacity = slot.blendMode === 'alpha' ? 0.72 : 0.82; slot.spinSpeedRad = style.spinSpeedRad
    slot.baseColorHex = v3?.lightColorHex ? Number.parseInt(v3.lightColorHex.slice(1), 16) : getElementHexNumber(zone.element)
    const rawHdr = v3?.hdrIntensity ?? style.hdrIntensity
    slot.hdrIntensity = isInkTex ? Math.min(0.85, rawHdr) : rawHdr
    slot.centerWx = pos.wx; slot.centerWz = pos.wz; slot.radiusM = Math.max(0.8, vfxPxToWorldMeters(zone.radiusPx))
    const baseY = conformDecalGeometryToHeightfield(
      slot.geometry, slot.cliffAttr, slot.centerWx, slot.centerWz, slot.radiusM, 0, groundHeightFn,
    )
    slot.mesh.position.set(slot.centerWx, baseY, slot.centerWz); slot.mesh.visible = true
    this.activeZoneMap.set(zone.zoneId, slot)
    return slot
  }

  public syncGroundZones(
    zones: readonly WorldGroundZoneVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
  ): void {
    if (this.disposed) return
    const thatTinhZones = getOrCreateThatTinhState(this.assetBank).zones
    thatTinhZones.length = 0
    const seen = this.seenZoneIds
    seen.clear()
    for (const zone of zones) {
      // Skip ground decal for zone_chan_vo_that_tinh: Ws3dVoDangChanVoVfxController renders the pure 3D Big Dipper!
      if (zone.zoneVisualId === CHAN_VO_THAT_TINH_ZONE_VISUAL_ID) {
        if (zone.remainingSec > 0) {
          const pos = coordMapper.coreToWorldXZ(zone.x, zone.y)
          thatTinhZones.push({
            wx: pos.wx, wz: pos.wz, radiusM: Math.max(0.8, vfxPxToWorldMeters(zone.radiusPx)), remainingSec: zone.remainingSec,
          })
        }
        continue
      }
      seen.add(zone.zoneId)
      const slot = this.activeZoneMap.get(zone.zoneId) ?? this.createZoneDecalSlot(zone, coordMapper, groundHeightFn)
      if (!slot) continue
      slot.elapsedSec += dtSec
      this.configureSlotMaterial(slot)
      const fadeIn = Math.min(1, slot.elapsedSec / 0.22)
      const fadeOut = Math.min(1, Math.max(0, zone.remainingSec / 0.35))
      const pulse = 0.88 + 0.12 * Math.sin(slot.elapsedSec * 4.2)
      slot.material.uniforms.uOpacity!.value = slot.baseOpacity * fadeIn * fadeOut * pulse
      slot.mesh.rotation.y = slot.elapsedSec * slot.spinSpeedRad
      applySlotUvRect(slot, Math.floor(slot.elapsedSec * 8))
    }

    for (const [id, slot] of this.activeZoneMap.entries()) {
      if (seen.has(id)) continue
      slot.active = false; slot.zoneId = null; slot.mesh.visible = false
      this.activeZoneMap.delete(id)
    }
  }

  public updateBursts(dtSec: number): void {
    if (this.disposed) return
    for (const slot of this.burstPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      this.configureSlotMaterial(slot)
      applySlotUvRect(slot, Math.floor(t * slot.rows * slot.cols))
      slot.material.uniforms.uOpacity!.value = slot.baseOpacity * (t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85))
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
    }
  }

  public getActiveZoneCount(): number { return this.activeZoneMap.size }
  public getActiveBurstCount(): number { return this.burstPool.reduce((sum, s) => sum + (s.active ? 1 : 0), 0) }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const slot of [...this.burstPool, ...this.zonePool]) {
      slot.geometry.dispose(); slot.material.dispose()
    }
    this.burstPool.length = 0; this.zonePool.length = 0; this.activeZoneMap.clear()
    getOrCreateThatTinhState(this.assetBank).zones.length = 0
    this.root.parent?.remove(this.root)
  }
}
