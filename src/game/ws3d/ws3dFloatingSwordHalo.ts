// Zero-GC 3D Daoist Floating Back-Sword Halo (stanceVisualMode === 'floating_back_swords').
// Renders 1..6 poised 3D spiritual swords (wp2005a_sword clone or procedural Daoist sword)
// fanned behind Hero's shoulders (R ~ 0.62m, y ~ 1.15..1.65m, z ~ -0.32m, NormalBlending, renderOrder >= 24).

import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'

const MAX_HALO_SWORDS = 6
const HALO_RADIUS_M = 0.62
const HALO_BACK_Z_M = -0.32
const DEG2RAD = Math.PI / 180
const NOOP_RAYCAST = (): void => undefined

const HALO_SWORD_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalDir;
void main() {
  vUv = uv;
  vNormalDir = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const HALO_SWORD_FRAG = /* glsl */ `
uniform vec3 uBladeJade;
uniform vec3 uGuardGold;
uniform vec3 uCoreWhite;
uniform vec3 uOutlineInk;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalDir;
void main() {
  if (uOpacity < 0.01) discard;
  float hiltZone = 1.0 - smoothstep(0.18, 0.28, vUv.y);
  float centerSpine = 1.0 - smoothstep(0.0, 0.36, abs(vUv.x - 0.5));
  float rimInk = smoothstep(0.42, 0.50, abs(vUv.x - 0.5));
  float celBand = step(0.15, vNormalDir.z * 0.5 + 0.5) * 0.16 + 0.88;
  float pulse = 0.96 + 0.06 * sin(uTime * 3.4 + vUv.y * 4.0);
  vec3 bladeRgb = mix(uBladeJade, uCoreWhite, centerSpine * 0.62);
  vec3 rgb = mix(bladeRgb, uGuardGold, hiltZone) * celBand * pulse;
  rgb = mix(rgb, uOutlineInk, rimInk * 0.55);
  gl_FragColor = vec4(rgb, uOpacity);
}`

function createHaloSpiritSwordGeometry(): THREE.BufferGeometry {
  // Sleek 1.18m vertical (+Y tip) Daoist straight sword (-0.28m pommel -> -0.08m guard -> +0.90m tip).
  const positions = new Float32Array([
    0, -0.28, 0.015, -0.02, -0.09, 0, 0.02, -0.09, 0, 0, -0.28, -0.015,
    -0.11, -0.09, 0.014, 0.11, -0.09, 0.014, 0.095, -0.04, -0.014, -0.095, -0.04, -0.014,
    0, -0.05, 0.018, -0.042, -0.05, 0, 0.042, -0.05, 0, 0, -0.05, -0.018,
    0, 0.72, 0.013, -0.032, 0.72, 0, 0.032, 0.72, 0, 0, 0.72, -0.013,
    0, 0.90, 0,
  ])
  const uvs = new Float32Array((positions.length / 3) * 2)
  for (let i = 0; i < positions.length / 3; i += 1) {
    uvs[i * 2] = Math.max(0, Math.min(1, 0.5 + positions[i * 3]! * 4.2))
    uvs[i * 2 + 1] = Math.max(0, Math.min(1, (positions[i * 3 + 1]! + 0.28) / 1.18))
  }
  const indices = [
    0, 1, 2, 3, 2, 1, 4, 5, 6, 4, 6, 7,
    8, 9, 13, 8, 13, 12, 8, 12, 14, 8, 14, 10,
    11, 13, 9, 11, 15, 13, 11, 10, 14, 11, 14, 15,
    12, 13, 16, 12, 16, 14, 15, 16, 13, 15, 14, 16,
  ]
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function createHaloSheenMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBladeJade: { value: new THREE.Color(0x63e8dc) },
      uGuardGold: { value: new THREE.Color(0xffd772) },
      uCoreWhite: { value: new THREE.Color(0xf4fffc) },
      uOutlineInk: { value: new THREE.Color(0x183842) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: HALO_SWORD_VERT,
    fragmentShader: HALO_SWORD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}

export interface HaloSwordSlotView {
  readonly pivot: THREE.Group
  readonly fallbackMesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial
  readonly clonedMaterials: THREE.Material[]
  modularClone: THREE.Object3D | null
  materialize01: number
}

const SLOT_FAN_U: readonly [number, number, number, number, number, number] = [
  -0.18, 0.18, -0.56, 0.56, -0.96, 0.96,
]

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

export class Ws3dFloatingSwordHalo {
  public readonly root = new THREE.Group()
  private readonly fallbackGeo = createHaloSpiritSwordGeometry()
  private readonly slots: HaloSwordSlotView[] = []
  private elapsedSec = 0
  private fade01 = 0
  private visibleCount = 0
  private modularAttached = false
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_FloatingSwordHalo'
    setWs3dSubtreeActive(this.root, false)
    this.root.raycast = NOOP_RAYCAST

    for (let i = 0; i < MAX_HALO_SWORDS; i += 1) {
      const pivot = new THREE.Group()
      pivot.visible = false
      pivot.raycast = NOOP_RAYCAST
      const material = createHaloSheenMaterial()
      const fallbackMesh = new THREE.Mesh(this.fallbackGeo, material)
      fallbackMesh.renderOrder = 24
      fallbackMesh.frustumCulled = false
      fallbackMesh.raycast = NOOP_RAYCAST
      pivot.add(fallbackMesh)
      this.root.add(pivot)
      this.slots.push({ pivot, fallbackMesh, material, clonedMaterials: [], modularClone: null, materialize01: 0 })
    }
  }

  public attachModularSwordTemplate(templateObj: THREE.Object3D): void {
    if (this.disposed || this.modularAttached) return
    this.modularAttached = true
    const box = new THREE.Box3().setFromObject(templateObj)
    const size = box.getSize(new THREE.Vector3())
    const tipAxis = computeTemplateBladeTipAxis(templateObj, box, size)
    const alignQuat = new THREE.Quaternion().setFromUnitVectors(tipAxis, new THREE.Vector3(0, 1, 0))

    for (const slot of this.slots) {
      const wrapper = new THREE.Group()
      const clone = SkeletonUtils.clone(templateObj)
      clone.quaternion.premultiply(alignQuat)
      clone.updateMatrixWorld(true)
      const alignedBox = new THREE.Box3().setFromObject(clone)
      const alignedCenter = alignedBox.getCenter(new THREE.Vector3())
      clone.position.set(-alignedCenter.x, -alignedBox.min.y - 0.24, -alignedCenter.z)
      clone.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return
        const orig = Array.isArray(node.material) ? node.material[0] : node.material
        const hasTex = Boolean(orig && 'map' in orig && (orig as THREE.MeshStandardMaterial).map)
        if (hasTex && orig) {
          const mat = orig.clone()
          mat.transparent = true
          mat.depthWrite = false
          mat.blending = THREE.NormalBlending
          if ('emissive' in mat) {
            ;(mat as THREE.MeshStandardMaterial).emissive = new THREE.Color(0x28c8be)
            ;(mat as THREE.MeshStandardMaterial).emissiveIntensity = 0.38
          }
          node.material = mat
          slot.clonedMaterials.push(mat)
        } else {
          node.material = slot.material
        }
        node.renderOrder = 24
        node.frustumCulled = false
        node.castShadow = false
        node.raycast = NOOP_RAYCAST
      })
      wrapper.add(clone)
      slot.modularClone = wrapper
      slot.fallbackMesh.visible = false
      slot.pivot.add(wrapper)
    }
  }

  public update(input: {
    readonly dtSec: number
    readonly active: boolean
    readonly swordCount: number | undefined
    readonly heroYawRad: number
  }): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt
    this.fade01 = input.active ? Math.min(1, this.fade01 + dt * 8.0) : Math.max(0, this.fade01 - dt * 8.0)
    if (!input.active && this.fade01 <= 0.01) {
      setWs3dSubtreeActive(this.root, false)
      this.visibleCount = 0
      for (const s of this.slots) {
        s.materialize01 = 0
        s.pivot.visible = false
      }
      return
    }

    const clampedCount = Math.max(0, Math.min(MAX_HALO_SWORDS, Math.round(input.swordCount ?? 1)))
    setWs3dSubtreeActive(this.root, true)
    this.root.rotation.set(0, input.heroYawRad, 0)
    let shown = 0

    for (let i = 0; i < MAX_HALO_SWORDS; i += 1) {
      const slot = this.slots[i]!
      const lit = input.active && i < clampedCount
      if (!lit) {
        // Cleanly detach/hide immediately in sync with each f07 flying_sword_dao launch.
        slot.materialize01 = 0
        slot.pivot.visible = false
        continue
      }
      // Smoothly materialize each sword back behind Hero's shoulders when swordCount refills.
      slot.materialize01 = Math.min(1, slot.materialize01 + dt * (5.6 - i * 0.35))
      const ease = 1 - (1 - slot.materialize01) * (1 - slot.materialize01)
      const slotOpacity = Math.min(0.96, this.fade01 * (0.24 + 0.76 * ease) * 0.96)
      slot.pivot.visible = slotOpacity > 0.02
      if (!slot.pivot.visible) continue
      shown += 1

      const u = SLOT_FAN_U[i]!
      const theta = u * 54 * DEG2RAD
      const bob = Math.sin(this.elapsedSec * 2.6 + i * 0.95) * 0.035
      const x = Math.sin(theta) * HALO_RADIUS_M
      const y = 1.24 + (1 - Math.abs(u) * 0.65) * 0.40 + bob - (1 - ease) * 0.12
      const z = HALO_BACK_Z_M - (1 - Math.abs(u)) * 0.04
      slot.pivot.position.set(x, y, z)
      slot.pivot.rotation.set(-8 * DEG2RAD, 0, -theta * 0.68, 'YXZ')
      slot.pivot.scale.setScalar(0.74 + 0.26 * ease)
      slot.material.uniforms.uOpacity!.value = slotOpacity
      slot.material.uniforms.uTime!.value = this.elapsedSec + i * 0.35
      for (const mat of slot.clonedMaterials) mat.opacity = slotOpacity
    }
    this.visibleCount = shown
  }

  public isActive(): boolean { return this.root.visible && this.visibleCount > 0 }
  public getVisibleSwordCount(): number { return this.root.visible ? this.visibleCount : 0 }
  public getSlotMaterializeProgress(slotIndex: number): number { return this.slots[slotIndex]?.materialize01 ?? 0 }
  public hasModularTemplate(): boolean { return this.modularAttached }
  public getSwordSlots(): ReadonlyArray<HaloSwordSlotView> { return this.slots }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const s of this.slots) {
      s.modularClone?.parent?.remove(s.modularClone)
      s.material.dispose()
      for (const mat of s.clonedMaterials) mat.dispose()
    }
    this.slots.length = 0
    this.fallbackGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
