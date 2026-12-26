import * as THREE from 'three'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'

export interface StationVisualAnchor {
  readonly spotId: string
  readonly wx: number
  readonly wy: number
  readonly wz: number
}

/**
 * Exact mid-stream target in Du Tien Dao stream cleft for overworld fishing.
 * FishingLedge_WestBank spans world X [-9.80, -7.70], Z [19.54, 21.46], standing top Y ~ 2.04;
 * hero anchor sits squarely on the middle-west planks at (-8.65, 2.04, 20.50); stream bed center X = -6.50, water Y = 0.04.
 */
export const ART_CAU_CA_STREAM_TARGET = new THREE.Vector3(-6.5, 0.04, 20.5)

/**
 * Canonical 3D station visual anchors verified against scene.json props and Rig2D pelvis heights:
 * - Sitting stools (art_cam_nghe, art_ky_nghe, drill_doc_sach): feet stay at ground Y because Rig2D sit clips lift pelvis ~0.50m onto seat tops.
 * - Bo Doan lotus cushion (drill_noi_cong_rest): anchor lifts pelvis base onto dais cushion surface (wy = 2.21).
 * - Thinh Phong Dai listening stone (drill_nhan_nhi_cong): hero stands atop stone slab at wy = 3.93 facing north toward wind chimes.
 */
const STATION_VISUAL_ANCHOR_BY_ID: Readonly<Record<string, StationVisualAnchor>> = {
  art_cau_ca: { spotId: 'art_cau_ca', wx: -8.65, wy: 2.04, wz: 20.5 },
  art_cam_nghe: { spotId: 'art_cam_nghe', wx: -13.4, wy: 1.99, wz: 6.42 },
  art_ky_nghe: { spotId: 'art_ky_nghe', wx: -18.76, wy: 1.99, wz: 11.52 },
  drill_noi_cong_rest: { spotId: 'drill_noi_cong_rest', wx: 3.5, wy: 2.21, wz: 15.45 },
  drill_doc_sach: { spotId: 'drill_doc_sach', wx: 3.75, wy: 3.79, wz: -11.84 },
  drill_nhan_nhi_cong: { spotId: 'drill_nhan_nhi_cong', wx: 22.2, wy: 3.93, wz: -12.61 },
  drill_nganh_cong: { spotId: 'drill_nganh_cong', wx: 8.6, wy: 1.99, wz: 1.15 },
  art_khai_khoang: { spotId: 'art_khai_khoang', wx: 24.45, wy: 2.0, wz: -3.4 },
  art_y_thuat: { spotId: 'art_y_thuat', wx: -0.55, wy: 3.8, wz: -12.05 },
  art_doc_thuat: { spotId: 'art_doc_thuat', wx: 12.4, wy: 3.8, wz: -12.0 },
  art_tuu_nghe: { spotId: 'art_tuu_nghe', wx: 17.7, wy: 3.8, wz: -11.65 },
  art_cong_tuong: { spotId: 'art_cong_tuong', wx: 10.35, wy: 2.0, wz: 6.8 },
  art_trong_duoc: { spotId: 'art_trong_duoc', wx: 21.71, wy: 2.0, wz: 6.49 },
  art_canh_nong: { spotId: 'art_canh_nong', wx: 16.05, wy: 2.0, wz: 6.65 },
  drill_dien_vo: { spotId: 'drill_dien_vo', wx: 1.5, wy: 2.0, wz: 4.0 },
}

export function resolveStationVisualAnchor(
  spotId: string | null | undefined,
  zoneId = '',
): StationVisualAnchor | null {
  if (!spotId || (zoneId && zoneId !== 'tieu_vien_gia_vien')) return null
  return STATION_VISUAL_ANCHOR_BY_ID[spotId] ?? null
}

export function isNhanNhiChimeVfxActive(
  heroVisible: boolean,
  zoneId: string,
  activeSpotId: string | null,
): boolean {
  return heroVisible && (!zoneId || zoneId === 'tieu_vien_gia_vien') && activeSpotId === 'drill_nhan_nhi_cong'
}

const LOTUS_CUSHION_SNAP_RADIUS_M = 2.35

export function isNearDuTienDaoLotusCushion(wx: number, wz: number, zoneId: string): boolean {
  if (zoneId !== 'tieu_vien_gia_vien') return false
  const cushion = STATION_VISUAL_ANCHOR_BY_ID.drill_noi_cong_rest
  return cushion ? Math.hypot(wx - cushion.wx, wz - cushion.wz) <= LOTUS_CUSHION_SNAP_RADIUS_M : false
}

const STATION_EXIT_TRANSITION_CLIPS: ReadonlySet<string> = new Set([
  'sit_exit',
  'rest_exit',
  'crouch_exit',
  'forge_exit',
])

export function resolveHeldStationAnchorSpotId(input: {
  readonly activeSpotId: string | null
  readonly lastSpotId: string | null
  readonly queuedTransitionClip: string | null
  readonly poseKey: string
  readonly heroIsMoving: boolean
  readonly inCombat: boolean
  readonly fishingActive: boolean
  readonly hasMaiHoaStep: boolean
}): string | null {
  if (input.activeSpotId) return input.activeSpotId
  const canHoldExit =
    Boolean(input.lastSpotId) &&
    !input.heroIsMoving &&
    !input.inCombat &&
    !input.fishingActive &&
    !input.hasMaiHoaStep &&
    input.poseKey === 'idle' &&
    Boolean(input.queuedTransitionClip && STATION_EXIT_TRANSITION_CLIPS.has(input.queuedTransitionClip))
  return canHoldExit ? input.lastSpotId : null
}

const NOOP_RAYCAST = (): void => {}
const CHIME_ORIGIN_X = 22.2
const CHIME_ORIGIN_Y = 5.15
const CHIME_ORIGIN_Z = -13.05
const WAVE_RING_COUNT = 3
const WAVE_CYCLE_SEC = 2.4
const LEAF_COUNT = 4

const TMP_POS = new THREE.Vector3()
const TMP_EULER = new THREE.Euler()
const TMP_QUAT = new THREE.Quaternion()
const TMP_SCALE = new THREE.Vector3()
const TMP_MATRIX = new THREE.Matrix4()

const WAVE_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const WAVE_FRAG = `
uniform float uAlpha;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  vec2 centered = (vUv - vec2(0.5)) * 2.0;
  float r = length(centered);
  float bandT = clamp((r - 0.84) / 0.16, 0.0, 1.0);
  float softBand = sin(bandT * 3.14159265);
  float ang = atan(centered.y, centered.x);
  float shimmer = 0.72 + 0.28 * sin(ang * 4.0);
  float alpha = clamp(softBand * shimmer * uAlpha, 0.0, 0.85);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * alpha, alpha);
}
`

function buildLeafTexture(): THREE.DataTexture {
  const width = 16
  const height = 16
  const data = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    const ny = (y / (height - 1)) * 2 - 1
    for (let x = 0; x < width; x += 1) {
      const nx = (x / (width - 1)) * 2 - 1
      const halfWidth = Math.max(0.0, (1.0 - ny * ny) * 0.42)
      const inside = Math.abs(nx) <= halfWidth
      const idx = (y * width + x) * 4
      if (!inside) {
        data[idx] = 0
        data[idx + 1] = 0
        data[idx + 2] = 0
        data[idx + 3] = 0
        continue
      }
      const centerVein = 1.0 - Math.min(1.0, Math.abs(nx) / Math.max(0.05, halfWidth))
      data[idx] = Math.round(92 + centerVein * 44)
      data[idx + 1] = Math.round(142 + centerVein * 46)
      data[idx + 2] = Math.round(78 + centerVein * 28)
      data[idx + 3] = Math.round(185 + centerVein * 60)
    }
  }
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

interface WaveRingSlot {
  readonly mesh: THREE.Mesh
  readonly material: THREE.ShaderMaterial
  readonly alphaUniform: { value: number }
  readonly phaseOffset: number
}

/**
 * Pooled wind-chime sound-wave rings + drifting bamboo leaves active only during drill_nhan_nhi_cong.
 * Keeps linear RGB strictly < 0.55 to avoid exceeding the HDR UnrealBloomPass threshold.
 */
export class Ws3dNhanNhiWaveVfx {
  public readonly root = new THREE.Group()
  private readonly ringGeo: THREE.RingGeometry
  private readonly waveSlots: WaveRingSlot[] = []
  private readonly leafGeo: THREE.PlaneGeometry
  private readonly leafMat: THREE.MeshBasicMaterial
  private readonly leafTex: THREE.DataTexture
  private readonly leaves: THREE.InstancedMesh
  private elapsedSec = 0
  private fadeWeight = 0
  private disposed = false

  public constructor() {
    this.root.name = 'NhanNhiWindChimeVfx'
    setWs3dSubtreeActive(this.root, false)
    this.root.position.set(CHIME_ORIGIN_X, CHIME_ORIGIN_Y, CHIME_ORIGIN_Z)

    this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 40, 1)
    this.ringGeo.rotateX(-Math.PI * 0.5)

    for (let i = 0; i < WAVE_RING_COUNT; i += 1) {
      const alphaUniform = { value: 0 }
      const material = new THREE.ShaderMaterial({
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        uniforms: {
          uAlpha: alphaUniform,
          uColor: { value: new THREE.Color(0.36, 0.52, 0.48) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.ringGeo, material)
      mesh.raycast = NOOP_RAYCAST
      mesh.frustumCulled = false
      mesh.renderOrder = 14
      this.root.add(mesh)
      this.waveSlots.push({ mesh, material, alphaUniform, phaseOffset: i / WAVE_RING_COUNT })
    }

    this.leafTex = buildLeafTexture()
    this.leafGeo = new THREE.PlaneGeometry(0.18, 0.28)
    this.leafMat = new THREE.MeshBasicMaterial({
      map: this.leafTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
      opacity: 0,
    })
    this.leaves = new THREE.InstancedMesh(this.leafGeo, this.leafMat, LEAF_COUNT)
    this.leaves.raycast = NOOP_RAYCAST
    this.leaves.frustumCulled = false
    this.leaves.renderOrder = 15
    this.root.add(this.leaves)
  }

  public update(dtSec: number, active: boolean): void {
    if (this.disposed) return
    const safeDt = Math.max(0, Math.min(0.1, dtSec))
    const targetFade = active ? 1 : 0
    const fadeSpeed = active ? 3.5 : 4.5
    this.fadeWeight += (targetFade - this.fadeWeight) * Math.min(1, safeDt * fadeSpeed)
    if (!active && this.fadeWeight < 0.02) {
      this.fadeWeight = 0
      setWs3dSubtreeActive(this.root, false)
      return
    }
    setWs3dSubtreeActive(this.root, true)
    this.elapsedSec += safeDt

    const waveNorm = (this.elapsedSec % WAVE_CYCLE_SEC) / WAVE_CYCLE_SEC
    for (let i = 0; i < this.waveSlots.length; i += 1) {
      const slot = this.waveSlots[i]!
      const phase = (waveNorm + slot.phaseOffset) % 1
      const scale = 0.24 + phase * 1.18
      slot.mesh.scale.setScalar(scale)
      slot.mesh.position.set(0, -phase * 0.48, phase * 0.14)
      slot.alphaUniform.value = Math.sin(phase * Math.PI) * 0.42 * this.fadeWeight
    }

    this.leafMat.opacity = 0.78 * this.fadeWeight
    for (let i = 0; i < LEAF_COUNT; i += 1) {
      const t = (this.elapsedSec * 0.28 + i * 0.25) % 1
      const angle = this.elapsedSec * (1.2 + i * 0.18) + i * 1.57
      const radius = 0.35 + Math.sin(t * Math.PI) * 0.55
      TMP_POS.set(Math.cos(angle) * radius, 0.2 - t * 1.15, Math.sin(angle) * radius * 0.65 + t * 0.42)
      TMP_EULER.set(Math.sin(angle) * 0.5, angle, Math.cos(angle) * 0.4)
      TMP_QUAT.setFromEuler(TMP_EULER)
      TMP_SCALE.setScalar(0.8 + 0.3 * Math.sin(t * Math.PI))
      TMP_MATRIX.compose(TMP_POS, TMP_QUAT, TMP_SCALE)
      this.leaves.setMatrixAt(i, TMP_MATRIX)
    }
    this.leaves.instanceMatrix.needsUpdate = true
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.root.visible = false
    for (const slot of this.waveSlots) slot.material.dispose()
    this.ringGeo.dispose()
    this.leaves.dispose()
    this.leafMat.dispose()
    this.leafTex.dispose()
    this.leafGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
