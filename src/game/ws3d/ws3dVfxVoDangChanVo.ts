// Zero-GC 3D VFX controller for Vo Dang #3: Chan Vo That Tiet (Kiem Chi, Pure 7-Star Big Dipper & Grand Sword).
// Uses real Co Long 3D wp2005a_sword.glb clones (with sleek 2-tone jade/gold shader fallback in headless mode),
// pure 7-Star Big Dipper spoon constellation (0 Bagua mixing), and directional chest-piercing sword-qi impacts.

import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { SkillVfxEvent, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { setThatTinhZonePredicateForBank } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined
const PX_PER_METER = 46
const SWORD_BOLT_POOL_SIZE = 16
const PLUNGE_SWORD_POOL_SIZE = 24
const RING_FX_POOL_SIZE = 36
const DIPPER_LINK_WIDTH_M = 0.22
const PIERCE_WIDTH_M = 0.32
const CHAN_VO_FINGER_LAUNCH_PRESETS: ReadonlySet<string> = new Set([
  'vd_cv_kc1_finger_launch', 'vd_cv_kiem_chi_launch', 'vd_cv_flying_sword_bolt',
])
const CHAN_VO_TRIGRAM_SPARK_PRESETS: ReadonlySet<string> = new Set([
  'vd_cv_bagua_trigram_lit', 'vd_cv_trigram_lit', 'vd_cv_trigram_spark', 'vd_cv_star_mark',
])

// Authentic 7-Star Big Dipper (Bac Dau That Tinh spoon: 4-star bowl 0..3 + 3-star handle 4..6) inside R=2.565m.
export const BIG_DIPPER_STAR_OFFSETS_XZ: readonly (readonly [number, number])[] = [
  [-1.58, -0.68], [-1.42, 0.56], [-0.36, 0.66], [-0.22, -0.32], [0.56, -0.52], [1.26, -0.34], [1.82, 0.24],
]

const BIG_DIPPER_LINKS: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6],
]

const SWORD_FALLBACK_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vNormalDir;
void main() { vUv = uv; vNormalDir = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

const SWORD_FALLBACK_FRAG = /* glsl */ `
uniform vec3 uBladeJade; uniform vec3 uGuardGold; uniform vec3 uCoreWhite; uniform vec3 uOutlineInk; uniform float uOpacity;
varying vec2 vUv; varying vec3 vNormalDir;
void main() {
  if (uOpacity < 0.01) discard;
  float hilt = 1.0 - smoothstep(0.18, 0.28, vUv.y);
  float spine = 1.0 - smoothstep(0.0, 0.36, abs(vUv.x - 0.5));
  float rim = smoothstep(0.42, 0.50, abs(vUv.x - 0.5));
  vec3 rgb = mix(mix(uBladeJade, uCoreWhite, spine * 0.62), uGuardGold, hilt) * (step(0.15, vNormalDir.z * 0.5 + 0.5) * 0.16 + 0.88);
  gl_FragColor = vec4(mix(rgb, uOutlineInk, rim * 0.55), uOpacity);
}`

function createNormalBasicMat(color: number, map?: THREE.Texture, depthWrite = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: map ?? getShared1x1WhiteTexture(), color, transparent: true, opacity: 0,
    depthWrite, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.NormalBlending, toneMapped: false,
  })
}

function createFallbackSwordMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBladeJade: { value: new THREE.Color(0x63e8dc) }, uGuardGold: { value: new THREE.Color(0xffd772) },
      uCoreWhite: { value: new THREE.Color(0xf4fffc) }, uOutlineInk: { value: new THREE.Color(0x183842) }, uOpacity: { value: 0 },
    },
    vertexShader: SWORD_FALLBACK_VERT, fragmentShader: SWORD_FALLBACK_FRAG,
    transparent: true, depthWrite: true, side: THREE.DoubleSide, blending: THREE.NormalBlending, toneMapped: false,
  })
}

function createPierceCrossGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    -0.5, 0, -0.42, 0.5, 0, -0.42, 0.5, 0, 0.58, -0.5, 0, 0.58,
    0, -0.5, -0.42, 0, 0.5, -0.42, 0, 0.5, 0.58, 0, -0.5, 0.58,
  ]), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]), 2))
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  geo.computeVertexNormals()
  return geo
}

function createStarlightBeamTexture(): THREE.DataTexture {
  const s = 32; const data = new Uint8Array(s * s * 4)
  for (let y = 0; y < s; y += 1) {
    const endFade = Math.min(1, Math.min(y / (s - 1), 1 - y / (s - 1)) / 0.08)
    for (let x = 0; x < s; x += 1) {
      const dx = Math.abs((x / (s - 1)) * 2 - 1)
      const idx = (y * s + x) * 4
      data[idx] = 236; data[idx + 1] = 255; data[idx + 2] = 255
      data[idx + 3] = Math.round(Math.pow(Math.max(0, 1 - dx), 2.1) * endFade * 255)
    }
  }
  const tex = new THREE.DataTexture(data, s, s, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true
  return tex
}

function computeTemplateBladeTipAxis(templateObj: THREE.Object3D, box: THREE.Box3, size: THREE.Vector3): THREE.Vector3 {
  if (size.z > size.y && size.z > size.x) return new THREE.Vector3(0, 0, 1)
  let minY = Infinity; let maxY = -Infinity
  const bot = new THREE.Vector3(); const top = new THREE.Vector3(); const tmp = new THREE.Vector3()
  templateObj.updateMatrixWorld(true)
  templateObj.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const pos = node.geometry.getAttribute('position')
    if (!pos) return
    for (let i = 0; i < pos.count; i += 1) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld)
      if (tmp.y < minY) { minY = tmp.y; bot.copy(tmp) }
      if (tmp.y > maxY) { maxY = tmp.y; top.copy(tmp) }
    }
  })
  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) return new THREE.Vector3(0, 1, 0)
  const dir = Math.abs(box.min.y) > Math.abs(box.max.y) * 1.25 ? bot.sub(top) : top.sub(bot)
  return dir.lengthSq() > 1e-6 ? dir.normalize() : new THREE.Vector3(0, 1, 0)
}

function bindModularClone(
  cleanRef: THREE.Object3D, alignQuat: THREE.Quaternion, fallbackShader: THREE.ShaderMaterial,
  outMats: THREE.MeshBasicMaterial[], renderOrder: number, isBolt: boolean,
): THREE.Group {
  const wrapper = new THREE.Group(); wrapper.raycast = NOOP_RAYCAST
  const clone = SkeletonUtils.clone(cleanRef)
  clone.quaternion.premultiply(alignQuat); clone.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(clone)
  const sz = b.getSize(new THREE.Vector3()); const ctr = b.getCenter(new THREE.Vector3())
  clone.position.set(-ctr.x, -ctr.y, -ctr.z)
  if (isBolt) wrapper.rotation.z = (sz.y > sz.x * 1.5 ? Math.PI * 0.5 : 0) + 0.18
  else if (sz.z > sz.x * 1.5) wrapper.rotation.y = Math.PI * 0.5
  clone.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const orig = Array.isArray(node.material) ? node.material[0] : node.material
    const origMap = orig && 'map' in orig ? (orig as THREE.MeshStandardMaterial).map : null
    if (origMap) {
      const mat = createNormalBasicMat(0xeafffc, origMap, true); mat.opacity = 0.98
      node.material = mat; outMats.push(mat)
    } else {
      node.material = fallbackShader
    }
    Object.assign(node, { renderOrder, frustumCulled: false, castShadow: false, raycast: NOOP_RAYCAST })
  })
  wrapper.add(clone)
  return wrapper
}

export interface SwordBoltSlot {
  readonly group: THREE.Group; readonly swordMesh: THREE.Mesh; readonly swordMat: THREE.ShaderMaterial
  readonly trailMesh: THREE.Mesh; readonly trailMat: THREE.MeshBasicMaterial
  readonly clonedMaterials: THREE.MeshBasicMaterial[]; modularClone: THREE.Object3D | null
  active: boolean; projId: string | null
}

export interface PlungeSwordSlot {
  readonly pivot: THREE.Group; readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial
  readonly auraMesh: THREE.Mesh; readonly auraMat: THREE.MeshBasicMaterial
  readonly clonedMaterials: THREE.MeshBasicMaterial[]; modularClone: THREE.Object3D | null
  active: boolean; mode: 'that_tinh' | 'grand_sword'; starIndex: number
  delaySec: number; elapsedSec: number; descentSec: number; totalLifeSec: number
  tx: number; ty: number; tz: number; startYOffset: number; plantedYOffset: number; scale: number
  swordHex: number; impactFired: boolean
}

export interface RingBurstSlot {
  readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial
  active: boolean; kind: 'disc' | 'ribbon' | 'swirl' | 'billboard' | 'pierce' | 'sky_beam'; textureId: string
  delaySec: number; elapsedSec: number; durationSec: number; rotSpeed: number
  x: number; y: number; yEnd: number; z: number; yawRad: number; tiltRad: number; s0: number; s1: number; maxAlpha: number
}

export interface DipperStarSlot { readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial }

export class Ws3dVoDangChanVoVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank; private readonly pools: Ws3dVfxPools
  private readonly flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5)
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly boltTrailGeo = new THREE.PlaneGeometry(0.24, 1.32).rotateX(-Math.PI * 0.5).translate(0, 0, -0.82)
  private readonly ribbonGeo = new THREE.PlaneGeometry(0.46, 1).rotateX(-Math.PI * 0.5)
  private readonly swirlArcGeo = new THREE.RingGeometry(0.66, 1.0, 18, 1, -1.25, 2.5).rotateX(-Math.PI * 0.5)
  private readonly pierceGeo = createPierceCrossGeometry()
  private readonly swordAuraGeo = new THREE.PlaneGeometry(0.26, 1.12)
  private readonly starlightBeamTex = createStarlightBeamTexture()
  private readonly dipperLinkGeos: THREE.PlaneGeometry[] = []
  private readonly dipperGroup = new THREE.Group()
  private readonly dipperOuterMesh: THREE.Mesh; private readonly dipperOuterMat: THREE.MeshBasicMaterial
  private readonly dipperStars: DipperStarSlot[] = []; private readonly dipperLinks: DipperStarSlot[] = []
  private readonly boltPool: SwordBoltSlot[] = []; private readonly activeBoltMap = new Map<string, SwordBoltSlot>()
  private readonly plungePool: PlungeSwordSlot[] = []; private readonly ringPool: RingBurstSlot[] = []
  private impulseFn: ((hs: number, sh: number) => void) | null = null
  private dipperRemainingSec = 0; private dipperTotalSec = 3.0; private dipperRadiusM = 2.565; private dipperLitStarMask = 0
  private clockSec = 0; private nightFactor = 0; private plungeCursor = 0; private ringCursor = 0
  private modularAttached = false; private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_VoDangChanVoVfx'; this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank; this.pools = pools
    setThatTinhZonePredicateForBank(assetBank, (wx, wz) => this.isWorldPointInBigDipper(wx, wz))
    this.assetBank.getTexture('tex_thrust_wind_cut')
    const fallback = assetBank.getFallbackTexture()
    const swordGeo = assetBank.getCustomMeshGeometry('flying_sword_dao')

    this.dipperGroup.visible = false; this.dipperGroup.raycast = NOOP_RAYCAST
    this.dipperOuterMat = createNormalBasicMat(0x9cfaf0, fallback)
    this.dipperOuterMesh = new THREE.Mesh(this.flatGeo, this.dipperOuterMat)
    this.dipperOuterMesh.position.y = 0.045; this.dipperOuterMesh.renderOrder = 24; this.dipperOuterMesh.raycast = NOOP_RAYCAST
    this.dipperGroup.add(this.dipperOuterMesh)

    for (const [iA, iB] of BIG_DIPPER_LINKS) {
      const [ax, az] = BIG_DIPPER_STAR_OFFSETS_XZ[iA]!; const [bx, bz] = BIG_DIPPER_STAR_OFFSETS_XZ[iB]!
      const linkGeo = new THREE.PlaneGeometry(DIPPER_LINK_WIDTH_M, Math.hypot(bx - ax, bz - az)).rotateX(-Math.PI * 0.5)
      this.dipperLinkGeos.push(linkGeo)
      const linkMat = createNormalBasicMat(0xb8fff6, this.starlightBeamTex)
      const linkMesh = new THREE.Mesh(linkGeo, linkMat)
      linkMesh.position.set((ax + bx) * 0.5, 0.052, (az + bz) * 0.5)
      linkMesh.rotation.set(0, Math.atan2(bx - ax, bz - az), 0)
      linkMesh.renderOrder = 25; linkMesh.raycast = NOOP_RAYCAST
      this.dipperGroup.add(linkMesh); this.dipperLinks.push({ mesh: linkMesh, mat: linkMat })
    }
    for (const [sx, sz] of BIG_DIPPER_STAR_OFFSETS_XZ) {
      const starMat = createNormalBasicMat(0x9cfaf0, fallback)
      const starMesh = new THREE.Mesh(this.flatGeo, starMat)
      starMesh.position.set(sx, 0.058, sz); starMesh.scale.set(0.85, 1, 0.85)
      starMesh.renderOrder = 26; starMesh.raycast = NOOP_RAYCAST
      this.dipperGroup.add(starMesh); this.dipperStars.push({ mesh: starMesh, mat: starMat })
    }
    this.root.add(this.dipperGroup)

    for (let i = 0; i < SWORD_BOLT_POOL_SIZE; i += 1) {
      const group = new THREE.Group(); group.visible = false; group.raycast = NOOP_RAYCAST
      const swordMat = createFallbackSwordMaterial(); swordMat.uniforms.uOpacity!.value = 0.96
      const swordMesh = new THREE.Mesh(swordGeo, swordMat); swordMesh.renderOrder = 25; swordMesh.raycast = NOOP_RAYCAST
      const trailMat = createNormalBasicMat(0x8efaf0, this.starlightBeamTex); trailMat.opacity = 0.86
      const trailMesh = new THREE.Mesh(this.boltTrailGeo, trailMat); trailMesh.renderOrder = 24; trailMesh.raycast = NOOP_RAYCAST
      group.add(trailMesh, swordMesh); this.root.add(group)
      this.boltPool.push({ group, swordMesh, swordMat, trailMesh, trailMat, clonedMaterials: [], modularClone: null, active: false, projId: null })
    }
    for (let i = 0; i < PLUNGE_SWORD_POOL_SIZE; i += 1) {
      const pivot = new THREE.Group(); pivot.visible = false; pivot.raycast = NOOP_RAYCAST
      const mat = createFallbackSwordMaterial()
      const mesh = new THREE.Mesh(swordGeo, mat)
      mesh.rotation.x = Math.PI * 0.5; mesh.position.y = 0.25
      Object.assign(mesh, { renderOrder: 27, frustumCulled: false, raycast: NOOP_RAYCAST })
      pivot.add(mesh)
      const auraMat = createNormalBasicMat(0xffe88e, fallback)
      const auraMesh = new THREE.Mesh(this.swordAuraGeo, auraMat)
      Object.assign(auraMesh, { visible: false, renderOrder: 26, frustumCulled: false, raycast: NOOP_RAYCAST })
      this.plungePool.push({
        pivot, mesh, mat, auraMesh, auraMat, clonedMaterials: [], modularClone: null,
        active: false, mode: 'that_tinh', starIndex: 0, delaySec: 0, elapsedSec: 0, descentSec: 0.14, totalLifeSec: 2.85,
        tx: 0, ty: 0, tz: 0, startYOffset: 7.4, plantedYOffset: 0.72, scale: 1.65, swordHex: 0xeafffc, impactFired: false,
      })
      this.root.add(auraMesh, pivot)
    }
    for (let i = 0; i < RING_FX_POOL_SIZE; i += 1) {
      const mat = createNormalBasicMat(0xffffff, fallback)
      const mesh = new THREE.Mesh(this.flatGeo, mat)
      Object.assign(mesh, { visible: false, renderOrder: 25, frustumCulled: false, raycast: NOOP_RAYCAST })
      this.ringPool.push({
        mesh, mat, active: false, kind: 'disc', textureId: 'tex_vd_airflow_ring',
        delaySec: 0, elapsedSec: 0, durationSec: 0.4, rotSpeed: 0,
        x: 0, y: 0, yEnd: 0, z: 0, yawRad: 0, tiltRad: 0, s0: 1, s1: 2, maxAlpha: 0.95,
      })
      this.root.add(mesh)
    }
  }

  public attachModularSwordTemplate(templateObj: THREE.Object3D): void {
    if (this.disposed || this.modularAttached) return
    this.modularAttached = true
    const cleanRef = SkeletonUtils.clone(templateObj)
    cleanRef.position.set(0, 0, 0); cleanRef.quaternion.identity(); cleanRef.scale.set(1, 1, 1); cleanRef.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(cleanRef)
    const tipAxis = computeTemplateBladeTipAxis(cleanRef, box, box.getSize(new THREE.Vector3()))
    const qFwd = new THREE.Quaternion().setFromUnitVectors(tipAxis, new THREE.Vector3(0, 0, 1))
    const qDown = new THREE.Quaternion().setFromUnitVectors(tipAxis, new THREE.Vector3(0, -1, 0))
    for (const s of this.boltPool) {
      s.modularClone = bindModularClone(cleanRef, qFwd, s.swordMat, s.clonedMaterials, 25, true)
      s.swordMesh.visible = false; s.group.add(s.modularClone)
    }
    for (const p of this.plungePool) {
      p.modularClone = bindModularClone(cleanRef, qDown, p.mat, p.clonedMaterials, 27, false)
      p.mesh.visible = false; p.pivot.add(p.modularClone)
    }
  }

  public syncProjectiles(projectiles: readonly WorldProjectileVisualState[], coordMapper: Ws3dCoordMapper, groundHeightFn: (wx: number, wz: number) => number): readonly WorldProjectileVisualState[] {
    if (this.disposed) return projectiles
    const seen = new Set<string>(); let rem: WorldProjectileVisualState[] | null = null
    for (let i = 0; i < projectiles.length; i += 1) {
      const p = projectiles[i]!
      if (p.vfx3d?.presetId !== 'vd_cv_flying_sword_bolt') { if (rem) rem.push(p); continue }
      if (!rem) rem = projectiles.slice(0, i)
      seen.add(p.projectileId)
      const slot = this.activeBoltMap.get(p.projectileId) ?? this.boltPool.find((s) => !s.active) ?? null
      if (!slot) continue
      if (!slot.active) { Object.assign(slot, { active: true, projId: p.projectileId }); slot.group.visible = true; this.activeBoltMap.set(p.projectileId, slot) }
      this.applySwordBoltTransform(slot, p, coordMapper, groundHeightFn)
    }
    for (const [id, slot] of this.activeBoltMap.entries()) {
      if (!seen.has(id)) { Object.assign(slot, { active: false, projId: null }); slot.group.visible = false; this.activeBoltMap.delete(id) }
    }
    return rem ?? projectiles
  }

  private applySwordBoltTransform(slot: SwordBoltSlot, p: WorldProjectileVisualState, coordMapper: Ws3dCoordMapper, groundHeightFn: (wx: number, wz: number) => number): void {
    const trailTex = this.assetBank.getTexture('tex_vd_luu_van_ribbon').texture
    const pos = coordMapper.coreToWorldXZ(p.x, p.y)
    const yaw = Math.hypot(p.vx, p.vy) > 1 ? Math.atan2(p.vx, p.vy) : -p.rotationRad + Math.PI * 0.5
    if (!this.modularAttached) {
      slot.swordMesh.geometry = this.assetBank.getCustomMeshGeometry('flying_sword_dao')
      slot.swordMesh.visible = true
    }
    if (!(trailTex instanceof THREE.DataTexture)) swapWs3dMaterialMap(slot.trailMat, trailTex)
    slot.swordMat.uniforms.uOpacity!.value = 0.98; slot.trailMat.opacity = 0.84
    for (const m of slot.clonedMaterials) { m.color.setHex(0xeafffc); m.opacity = 0.98 }
    slot.group.position.set(pos.wx, groundHeightFn(pos.wx, pos.wz) + 1.16, pos.wz)
    slot.group.rotation.set(0, yaw, 0); slot.group.scale.setScalar(1.15)
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const burst = evt.burstKind; const presetId = evt.vfx3d?.presetId ?? burst
    if (!presetId) return false
    this.impulseFn = ctx.onImpulse; this.nightFactor = ctx.nightFactor
    const yawRad = -evt.rotationRad + Math.PI * 0.5

    if (CHAN_VO_FINGER_LAUNCH_PRESETS.has(burst) || CHAN_VO_FINGER_LAUNCH_PRESETS.has(presetId)) {
      const fx = ctx.heroWx + Math.sin(yawRad) * 0.68; const fz = ctx.heroWz + Math.cos(yawRad) * 0.68
      this.spawnRing('billboard', 'tex_hit_spark_cross', 0x9cfaf0, fx, ctx.heroY + 1.32, ctx.heroY + 1.32, fz, 0, 0, 0.36, 0.78, 0, 0.16, 1.8, 0.94)
      this.spawnRing('ribbon', 'tex_vd_luu_van_ribbon', 0xdffefa, fx, ctx.heroY + 1.28, ctx.heroY + 1.32, fz, yawRad, 0, 1.05, 1.85, 0, 0.2, 0, 0.88)
      return true
    }
    if (presetId === 'vd_cv_flying_sword_hit' || burst === 'vd_cv_flying_sword_hit') {
      this.spawnRing('pierce', 'tex_thrust_wind_cut', 0xe2fffa, ctx.endWx, ctx.endY + 1.12, ctx.endY + 1.12, ctx.endWz, yawRad, 0, 1.6, 2.4, 0, 0.18, 0, 0.96)
      this.spawnRing('billboard', 'tex_hit_spark_cross', 0x9cfaf0, ctx.endWx, ctx.endY + 1.12, ctx.endY + 1.12, ctx.endWz, 0, 0, 0.42, 0.85, 0, 0.15, 1.4, 0.95)
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, 0x8ef7ec, 3.2, 1.35, ctx.nightFactor)
      ctx.onImpulse(10, 1.4)
      return true
    }
    if (CHAN_VO_TRIGRAM_SPARK_PRESETS.has(burst) || CHAN_VO_TRIGRAM_SPARK_PRESETS.has(presetId)) {
      if (!this.isWorldPointInBigDipper(ctx.endWx, ctx.endWz)) {
        // Crisp ~0.85m trigram spark on hits 1..6 (fluid_shock_disc 2.0m * 0.425 = 0.85m).
        this.spawnRing('disc', 'tex_vd_airflow_ring', 0x8efaf0, ctx.endWx, ctx.endY + 0.06, ctx.endY + 0.06, ctx.endWz, yawRad, 0, 0.24, 0.425, 0, 0.2, 1.4, 0.68)
        this.spawnRing('billboard', 'tex_hit_spark_cross', 0xb6fff4, ctx.endWx, ctx.endY + 1.02, ctx.endY + 1.02, ctx.endWz, 0, 0, 0.35, 0.78, 0, 0.16, 1.6, 0.84)
      }
      return true
    }
    if (burst === 'vd_cv_that_tinh_sword_drop' || presetId === 'vd_cv_that_tinh_sword_drop') { this.spawnThatTinhSequentialSword(evt, ctx); return true }
    if (presetId === 'vd_cv_kc6_sky_swords' || burst === 'vd_cv_kc6_sky_swords') { this.spawnThatTinhCastAndFormation(evt, ctx); return true }
    if (presetId === 'vd_cv_dap_hac_airstep' || burst === 'vd_cv_dap_hac_airstep') { this.spawnDapHacAirstep(ctx, yawRad); return true }
    if (presetId === 'vd_cv_bac_dau_dai_kiem_giang' || burst === 'vd_cv_bac_dau_dai_kiem_giang') { this.spawnBacDauGrandSword(ctx); return true }
    return false
  }

  private spawnThatTinhCastAndFormation(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0xb6fff4, ctx.heroWx, ctx.heroY + 0.08, ctx.heroY + 0.14, ctx.heroWz, 0, 0, 0.8, 2.25, 0, 0.52, 2.4, 0.82)
    this.dipperRadiusM = Math.max(1.8, evt.radiusPx > 0 ? evt.radiusPx / PX_PER_METER : 118 / PX_PER_METER)
    this.dipperTotalSec = 3.05; this.dipperRemainingSec = 3.05; this.dipperLitStarMask = 0
    this.dipperGroup.position.set(ctx.endWx, ctx.endY, ctx.endWz); this.dipperGroup.visible = true
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0x9cfaf0, ctx.endWx, ctx.endY + 0.06, ctx.endY + 0.08, ctx.endWz, 0, 0, 1.1, this.dipperRadiusM * 2.0, 0, 0.38, -1.8, 0.72)
  }

  private spawnThatTinhSequentialSword(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const starIdx = (Math.max(1, Math.round(evt.amount ?? 1)) - 1) % 7
    if (starIdx === 0) {
      for (const p of this.plungePool) if (p.active && p.mode === 'that_tinh') { p.active = false; p.pivot.visible = false; p.auraMesh.visible = false }
      this.dipperLitStarMask = 0
    }
    const holdTotalSec = Math.max(0.88, 3.15 - starIdx * 0.38)
    if (!this.dipperGroup.visible || Math.hypot(ctx.endWx - this.dipperGroup.position.x, ctx.endWz - this.dipperGroup.position.z) > 0.5) {
      this.dipperGroup.position.set(ctx.endWx, ctx.endY, ctx.endWz)
      this.dipperRadiusM = evt.radiusPx > 0 ? Math.max(1.8, evt.radiusPx / PX_PER_METER) : 118 / PX_PER_METER
      this.dipperGroup.visible = true
    }
    this.dipperTotalSec = Math.max(this.dipperTotalSec, holdTotalSec); this.dipperRemainingSec = Math.max(this.dipperRemainingSec, holdTotalSec)
    const [ox, oz] = BIG_DIPPER_STAR_OFFSETS_XZ[starIdx]!
    const sx = ctx.endWx + ox; const sz = ctx.endWz + oz
    this.allocPlunge('that_tinh', starIdx, 0.14, holdTotalSec, sx, ctx.groundHeightFn(sx, sz), sz, 7.4, 0.72, 1.65, 0xeafffc, 0xffe88e)
  }

  private spawnDapHacAirstep(ctx: ShaolinVfxDispatchContext, yawRad: number): void {
    const dx = ctx.endWx - ctx.heroWx; const dz = ctx.endWz - ctx.heroWz
    const x1 = ctx.heroWx + dx * 0.15; const z1 = ctx.heroWz + dz * 0.15; const y1 = ctx.groundHeightFn(x1, z1) + 0.55
    const x2 = ctx.heroWx + dx * 0.58; const z2 = ctx.heroWz + dz * 0.58; const y2 = ctx.groundHeightFn(x2, z2) + 0.85
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0xe8fffb, x1, y1, y1, z1, 0, 0, 0.38, 1.85, 0.08, 0.42, 1.8, 0.96)
    this.spawnRing('swirl', 'tex_vd_luu_van_ribbon', 0xb8fcf4, x1, y1, y1 + 0.18, z1, yawRad, 0.16, 0.45, 1.45, 0.08, 0.38, -2.4, 0.9)
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0xd8fff7, x2, y2, y2, z2, 0, 0, 0.42, 2.05, 0.34, 0.44, -2.0, 0.96)
    this.spawnRing('swirl', 'tex_vd_luu_van_ribbon', 0xeffffc, x2, y2, y2 + 0.22, z2, yawRad + Math.PI, -0.16, 0.5, 1.6, 0.34, 0.4, 2.6, 0.92)
    const span = Math.max(2.2, Math.hypot(dx, dz))
    const rYaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : yawRad
    const midY = (ctx.heroY + ctx.endY) * 0.5 + 0.72
    this.spawnRing('ribbon', 'tex_vd_luu_van_ribbon', 0xf0fffc, (ctx.heroWx + ctx.endWx) * 0.5, midY, midY, (ctx.heroWz + ctx.endWz) * 0.5, rYaw, 0, span, span, 0.04, 0.48, 0, 0.9)
  }

  private spawnBacDauGrandSword(ctx: ShaolinVfxDispatchContext): void {
    // Compact 3.80m diameter Sky Great-Sword AoE (fluid_shock_disc 2.0m * 1.90 = 3.80m max).
    this.allocPlunge('grand_sword', 0, 0.22, 0.98, ctx.endWx, ctx.endY, ctx.endWz, 10.8, 1.38, 3.1, 0xfff2b8, 0xfff3ba)
    this.spawnRing('disc', 'tex_vd_bagua_8trigram', 0xffe892, ctx.endWx, ctx.endY + 0.06, ctx.endY + 0.06, ctx.endWz, 0, 0, 1.05, 1.85, 0.2, 0.56, 1.2, 0.92)
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0x8efaf0, ctx.endWx, ctx.endY + 0.08, ctx.endY + 0.12, ctx.endWz, 0, 0, 0.65, 1.9, 0.2, 0.46, -2.2, 0.88)
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0x7ef5ea, ctx.heroWx, ctx.heroY + 0.08, ctx.heroY + 0.14, ctx.heroWz, 0, 0, 0.45, 1.05, 0.2, 0.42, 2.0, 0.8)
  }

  private allocPlunge(
    mode: PlungeSwordSlot['mode'], starIndex: number, descentSec: number, totalLifeSec: number,
    tx: number, ty: number, tz: number, startYOffset: number, plantedYOffset: number, scale: number, swordHex: number, auraHex: number,
  ): void {
    const p = this.plungePool.find((x) => !x.active) ?? this.plungePool[this.plungeCursor++ % this.plungePool.length]!
    Object.assign(p, { active: true, mode, starIndex, delaySec: 0, elapsedSec: 0, descentSec, totalLifeSec, tx, ty, tz, startYOffset, plantedYOffset, scale, swordHex, impactFired: false })
    const isGrand = mode === 'grand_sword'
    ;(p.mat.uniforms.uBladeJade!.value as THREE.Color).setHex(isGrand ? 0xffe88a : 0x63e8dc)
    ;(p.mat.uniforms.uGuardGold!.value as THREE.Color).setHex(isGrand ? 0xffc84a : 0xffd772)
    for (const m of p.clonedMaterials) m.color.setHex(swordHex)
    p.auraMat.color.setHex(auraHex); p.pivot.visible = false; p.auraMesh.visible = false
  }

  private spawnRing(
    kind: RingBurstSlot['kind'], textureId: string, hex: number,
    x: number, y: number, yEnd: number, z: number, yawRad: number, tiltRad: number,
    s0: number, s1: number, delaySec: number, durationSec: number, rotSpeed: number, maxAlpha: number,
  ): void {
    const r = this.ringPool.find((s) => !s.active) ?? this.ringPool[this.ringCursor++ % this.ringPool.length]!
    Object.assign(r, { active: true, kind, textureId, delaySec, elapsedSec: 0, durationSec, x, y, yEnd, z, yawRad, tiltRad, s0, s1, rotSpeed, maxAlpha })
    r.mat.color.setHex(hex); r.mesh.visible = false; r.mesh.renderOrder = kind === 'ribbon' ? 24 : 26
    swapWs3dMaterialMap(r.mat, kind === 'pierce' || kind === 'sky_beam' ? this.starlightBeamTex : this.assetBank.getFallbackTexture())
    r.mesh.geometry = kind === 'billboard' || kind === 'sky_beam' ? this.billboardGeo
      : kind === 'pierce' ? this.pierceGeo
      : kind === 'ribbon' ? this.ribbonGeo
      : kind === 'swirl' ? this.swirlArcGeo
      : this.assetBank.getCustomMeshGeometry('fluid_shock_disc')
  }

  public update(dtSec: number, _heroWx: number, _heroY: number, _heroWz: number, camYawRad: number, _groundAuraKind?: string | null, _baguaLitMask?: number, _alive = true): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec)); this.clockSec += dt
    this.stepDipperFormation(dt)
    for (const p of this.plungePool) if (p.active) this.stepPlungeSword(p, dt, camYawRad)
    for (const r of this.ringPool) if (r.active) this.stepRingSlot(r, dt, camYawRad)
  }

  private stepDipperFormation(dt: number): void {
    if (!this.dipperGroup.visible) return
    this.dipperRemainingSec -= dt
    if (this.dipperRemainingSec <= 0) { this.dipperGroup.visible = false; this.dipperLitStarMask = 0; return }
    const env = Math.min(1, (this.dipperTotalSec - this.dipperRemainingSec) / 0.16) * Math.min(1, this.dipperRemainingSec / 0.3)
    const ringTex = this.assetBank.getTexture('tex_vd_airflow_ring').texture
    const starTex = this.assetBank.getTexture('tex_hit_spark_cross').texture
    if (!(ringTex instanceof THREE.DataTexture)) swapWs3dMaterialMap(this.dipperOuterMat, ringTex)
    const dOuter = this.dipperRadiusM * 2
    this.dipperOuterMesh.scale.set(dOuter, 1, dOuter); this.dipperOuterMesh.rotation.y = this.clockSec * 0.45; this.dipperOuterMat.opacity = 0.65 * env

    for (let li = 0; li < this.dipperLinks.length; li += 1) {
      const link = this.dipperLinks[li]!; const [iA, iB] = BIG_DIPPER_LINKS[li]!
      const bothLit = (this.dipperLitStarMask & (1 << iA)) !== 0 && (this.dipperLitStarMask & (1 << iB)) !== 0
      link.mat.color.setHex(bothLit ? 0xffe999 : 0xb8fff6); link.mat.opacity = (bothLit ? 0.96 : 0.92) * env
    }
    for (let i = 0; i < this.dipperStars.length; i += 1) {
      const st = this.dipperStars[i]!; const lit = (this.dipperLitStarMask & (1 << i)) !== 0
      if (!(starTex instanceof THREE.DataTexture)) swapWs3dMaterialMap(st.mat, starTex)
      st.mat.color.setHex(lit ? 0xfff3a8 : 0x9cfaf0)
      const sc = (lit ? 1.25 : 0.85) * (1 + 0.04 * Math.sin(this.clockSec * 5.0 + i))
      st.mesh.scale.set(sc, 1, sc); st.mesh.rotation.y = this.clockSec * (lit ? 1.8 : 0.7); st.mat.opacity = (lit ? 0.99 : 0.90) * env
    }
  }

  private stepPlungeSword(p: PlungeSwordSlot, dt: number, camYawRad: number): void {
    if (p.delaySec > 1e-6) { p.delaySec -= dt; p.pivot.visible = false; p.auraMesh.visible = false; if (p.delaySec > 1e-6) return }
    p.elapsedSec += dt
    if (p.elapsedSec >= p.totalLifeSec) { p.active = false; p.pivot.visible = false; p.auraMesh.visible = false; return }

    const glowTex = this.assetBank.getTexture('tex_util_radial_glow').texture
    if (!(glowTex instanceof THREE.DataTexture)) swapWs3dMaterialMap(p.auraMat, glowTex)
    p.mesh.visible = !this.modularAttached
    p.pivot.scale.setScalar(p.scale); p.auraMesh.scale.set(p.scale * 0.85, p.scale * 1.02, p.scale)
    p.pivot.rotation.set(0, camYawRad, 0); p.auraMesh.rotation.set(0, camYawRad, 0)
    p.pivot.visible = true; p.auraMesh.visible = true

    if (p.elapsedSec < p.descentSec) {
      const curY = p.ty + p.startYOffset + (p.plantedYOffset - p.startYOffset) * Math.min(1, p.elapsedSec / p.descentSec)
      p.pivot.position.set(p.tx, curY, p.tz); p.auraMesh.position.set(p.tx, curY, p.tz)
      p.mat.uniforms.uOpacity!.value = 0.98; p.auraMat.opacity = 0.42
      for (const m of p.clonedMaterials) m.opacity = 0.98
      return
    }
    if (!p.impactFired) { p.impactFired = true; this.firePlungeImpact(p) }
    const fadeOut = Math.min(1, (p.totalLifeSec - p.elapsedSec) / 0.24)
    const curY = p.ty + p.plantedYOffset
    p.pivot.position.set(p.tx, curY, p.tz); p.auraMesh.position.set(p.tx, curY, p.tz)
    const swordAlpha = 0.98 * fadeOut
    p.mat.uniforms.uOpacity!.value = swordAlpha
    for (const m of p.clonedMaterials) m.opacity = swordAlpha
    p.auraMat.opacity = (p.mode === 'grand_sword' ? 0.44 : 0.36) * (0.94 + 0.06 * Math.sin(this.clockSec * 5.2 + p.starIndex)) * fadeOut
  }

  private firePlungeImpact(p: PlungeSwordSlot): void {
    if (p.mode === 'grand_sword') {
      this.spawnRing('sky_beam', 'tex_nm_x_flash_beam', 0xfff4be, p.tx, p.ty + 4.2, p.ty + 4.2, p.tz, 0, 0, 0.85, 0.22, 0, 0.34, 0, 0.9)
      this.spawnRing('disc', 'tex_hit_spark_cross', 0xfff3a8, p.tx, p.ty + 0.09, p.ty + 0.09, p.tz, 0, 0, 0.55, 1.35, 0, 0.28, -1.4, 0.92)
      this.pools.spawnImpactLight(p.tx, p.ty, p.tz, 0xffe88c, 5.5, 1.35, this.nightFactor); this.impulseFn?.(46, 6.0)
      return
    }
    this.dipperLitStarMask |= 1 << p.starIndex
    this.spawnRing('disc', 'tex_vd_airflow_ring', 0x8efaf0, p.tx, p.ty + 0.06, p.ty + 0.06, p.tz, 0, 0, 0.38, 1.18, 0, 0.26, 1.8, 0.78)
    this.spawnRing('disc', 'tex_hit_spark_cross', 0xfff2a6, p.tx, p.ty + 0.07, p.ty + 0.07, p.tz, 0, 0, 0.65, 1.45, 0, 0.24, -1.6, 0.96)
    this.pools.spawnImpactLight(p.tx, p.ty, p.tz, 0x9cfaf0, 4.0, 1.45, this.nightFactor); this.impulseFn?.(10, 1.5)
  }

  private stepRingSlot(r: RingBurstSlot, dt: number, camYawRad: number): void {
    if (r.delaySec > 1e-6) { r.delaySec -= dt; r.mesh.visible = false; if (r.delaySec > 1e-6) return }
    r.elapsedSec += dt; const t = Math.min(1, r.elapsedSec / r.durationSec)
    if (t >= 1) { r.active = false; r.mesh.visible = false; return }
    if (r.kind !== 'sky_beam') {
      const tex = this.assetBank.getTexture(r.textureId).texture
      if (!(tex instanceof THREE.DataTexture)) swapWs3dMaterialMap(r.mat, tex)
    }
    const ease = 1 - (1 - t) * (1 - t); const sc = r.s0 + (r.s1 - r.s0) * ease; const curY = r.y + (r.yEnd - r.y) * t
    if (r.kind === 'pierce') {
      const slide = -0.18 + 0.52 * ease
      r.mesh.position.set(r.x + Math.sin(r.yawRad) * slide, curY, r.z + Math.cos(r.yawRad) * slide)
      r.mesh.scale.set(PIERCE_WIDTH_M, PIERCE_WIDTH_M, sc); r.mesh.rotation.set(0, r.yawRad, 0)
    } else if (r.kind === 'sky_beam') {
      r.mesh.position.set(r.x, curY, r.z); r.mesh.scale.set(sc, 8.4, 1); r.mesh.rotation.set(0, camYawRad, 0)
    } else {
      r.mesh.position.set(r.x, curY, r.z)
      if (r.kind === 'ribbon') { r.mesh.scale.set(1, 1, sc); r.mesh.rotation.set(0, r.yawRad, 0) }
      else if (r.kind === 'swirl') { r.mesh.scale.set(sc, 1, sc); r.mesh.rotation.set(r.tiltRad, r.yawRad + r.elapsedSec * r.rotSpeed, 0, 'YXZ') }
      else if (r.kind === 'billboard') { r.mesh.scale.setScalar(sc); r.mesh.rotation.set(0, camYawRad, r.elapsedSec * r.rotSpeed) }
      else { r.mesh.scale.set(sc, 1, sc); r.mesh.rotation.set(0, r.yawRad + r.elapsedSec * r.rotSpeed, 0) }
    }
    r.mat.opacity = r.maxAlpha * Math.min(1, t / 0.14) * (t > 0.62 ? Math.max(0, (1 - t) / 0.38) : 1)
    r.mesh.visible = r.mat.opacity > 0.01
  }

  public hasModularSwordTemplate(): boolean { return this.modularAttached }
  public isWorldPointInBigDipper(wx: number, wz: number): boolean {
    return this.dipperGroup.visible && this.dipperRemainingSec > 0
      && Math.hypot(wx - this.dipperGroup.position.x, wz - this.dipperGroup.position.z) <= this.dipperRadiusM + 0.35
  }
  public isBaguaArrayVisible(): boolean { return false }
  public getLitBaguaSectorMask(): number { return 0 }
  public isBigDipperZoneVisible(): boolean { return this.dipperGroup.visible }
  public getBigDipperRadiusM(): number { return this.dipperGroup.visible ? this.dipperRadiusM : 0 }
  public getBigDipperLitStarMask(): number { return this.dipperGroup.visible ? this.dipperLitStarMask : 0 }
  public getBigDipperLinks(): ReadonlyArray<DipperStarSlot> { return this.dipperLinks }
  public getBigDipperStars(): ReadonlyArray<DipperStarSlot> { return this.dipperStars }
  public getBigDipperOuterOpacity(): number { return this.dipperGroup.visible ? this.dipperOuterMat.opacity : 0 }
  public getActivePlungeSwords(): ReadonlyArray<PlungeSwordSlot> { return this.plungePool.filter((p) => p.active) }
  public getActiveRingSlots(): ReadonlyArray<RingBurstSlot> { return this.ringPool.filter((r) => r.active) }
  public getActiveSwordBolts(): ReadonlyArray<SwordBoltSlot> { return [...this.activeBoltMap.values()] }
  public getActiveProjectileCount(): number { return this.activeBoltMap.size }
  public getActiveCount(): number {
    let c = this.dipperGroup.visible ? 1 + this.dipperLinks.length + this.dipperStars.length : 0
    for (const p of this.plungePool) if (p.active && p.pivot.visible) c += 1
    for (const r of this.ringPool) if (r.active && r.mesh.visible) c += 1
    return c
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.activeBoltMap.clear(); setThatTinhZonePredicateForBank(this.assetBank, null)
    this.dipperOuterMat.dispose()
    for (const st of this.dipperStars) st.mat.dispose()
    for (const lk of this.dipperLinks) lk.mat.dispose()
    for (const lg of this.dipperLinkGeos) lg.dispose()
    for (const b of this.boltPool) { b.modularClone?.parent?.remove(b.modularClone); b.swordMat.dispose(); b.trailMat.dispose(); for (const m of b.clonedMaterials) m.dispose() }
    for (const p of this.plungePool) { p.modularClone?.parent?.remove(p.modularClone); p.mat.dispose(); p.auraMat.dispose(); for (const m of p.clonedMaterials) m.dispose() }
    for (const r of this.ringPool) r.mat.dispose()
    for (const g of [this.flatGeo, this.billboardGeo, this.boltTrailGeo, this.ribbonGeo, this.swirlArcGeo, this.pierceGeo, this.swordAuraGeo]) g.dispose()
    this.starlightBeamTex.dispose()
    this.dipperStars.length = 0; this.dipperLinks.length = 0; this.dipperLinkGeos.length = 0
    this.boltPool.length = 0; this.plungePool.length = 0; this.ringPool.length = 0
    this.root.parent?.remove(this.root)
  }
}
