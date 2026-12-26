// 3D overworld bamboo fishing rod (legacy 3D hero), dynamic silk fishing ribbon anchored to 2D/3D rod tip,
// floating bobber, ripples, and HD-2D underwater carp synced 1:1 to fishPosition on the tension bar.

import * as THREE from 'three'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'

export interface Ws3dOverworldFishingVisualState {
  readonly active: boolean
  readonly phase: 'casting' | 'waiting' | 'bite' | 'playing' | 'won' | 'lost'
  readonly elapsedSec: number
  readonly castProgress01: number
  readonly fishPosition: number
  readonly fishInside: boolean
  readonly reeling: boolean
  readonly progress: number
  readonly facing?: 'east' | 'west'
  readonly dockId?: string | null
}

const FISHING_CLOSEUP_CAMERA_DIST_M = 14.8
const FISHING_CLOSEUP_CAMERA_ELEV_DEG = 18.2
const FISHING_CLOSEUP_CAMERA_YAW_DEG = 18

export function resolveActiveFishingCameraOrbit(
  blend01: number,
  facing: 'east' | 'west' = 'east',
): { readonly yawDeg: number; readonly elevDeg: number; readonly distM: number } | null {
  const b = Math.max(0, Math.min(1, Number.isFinite(blend01) ? blend01 : 0))
  if (b <= 1e-4) return null
  const ease = 1 - (1 - b) * (1 - b) * (1 - b)
  const targetYaw = facing === 'west' ? -FISHING_CLOSEUP_CAMERA_YAW_DEG : FISHING_CLOSEUP_CAMERA_YAW_DEG
  return {
    yawDeg: targetYaw * ease,
    elevDeg: 20.6 + (FISHING_CLOSEUP_CAMERA_ELEV_DEG - 20.6) * ease,
    distM: 32.6 + (FISHING_CLOSEUP_CAMERA_DIST_M - 32.6) * ease,
  }
}

export function stepFishingCameraBlend(currentBlend01: number, fishingActive: boolean, dtSec: number): number {
  const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0
  return fishingActive
    ? Math.min(1, currentBlend01 + safeDt / 0.55)
    : Math.max(0, currentBlend01 - safeDt / 0.55)
}

export function resolveFishingCastTargetWorldPos(input: {
  readonly zoneId: string
  readonly dockId?: string | null
  readonly islandStreamTarget: THREE.Vector3
  readonly getDockById: (id: string) => { readonly facing: 'east' | 'west'; readonly position: { readonly x: number; readonly y: number }; readonly castReachM: number; readonly waterY: number } | undefined
  readonly coreToWorldXZ: (x: number, y: number) => { readonly wx: number; readonly wz: number }
  readonly out: THREE.Vector3
}): THREE.Vector3 | null {
  if (input.dockId) {
    const dock = input.getDockById(input.dockId)
    if (dock) {
      const p = input.coreToWorldXZ(dock.position.x, dock.position.y)
      const sign = dock.facing === 'west' ? -1 : 1
      return input.out.set(p.wx + sign * dock.castReachM, dock.waterY + 0.04, p.wz)
    }
  }
  return input.zoneId === 'tieu_vien_gia_vien' ? input.islandStreamTarget : null
}

const LINE_SEGMENTS = 16
const ROD_LENGTH_M = 1.75
const ROD_BASE_ELEV_RAD = 1.05
const DEFAULT_EAST_CAST_OFFSET_M = 2.15
const DEFAULT_WATER_SURFACE_Y = 0.04
const RIBBON_HALF_WIDTH_M = 0.015
const FISH_SWIM_SPAN_Z_M = 3.0
const TMP_TIP_WORLD = new THREE.Vector3()
const TMP_BOBBER_WORLD = new THREE.Vector3()
const TMP_LURE_WORLD = new THREE.Vector3()
const TMP_TARGET_FALLBACK = new THREE.Vector3()
const TMP_TAN = new THREE.Vector3()
const TMP_SIDE = new THREE.Vector3()
const VIEW_UP_HINT = new THREE.Vector3(0, 0.39, 0.92).normalize()

type TipTuple = readonly [number, number]

// Exact quad-local rod-tip coords (meters, East dir=2) measured from hero_mortal_auth_p0.png before stripping lines.
const HERO_SHEET_ROD_TIPS_EAST: Readonly<Record<string, readonly TipTuple[]>> = {
  art_cau_ca_cast: [
    [1.5729, 1.8918], [-1.1169, 2.3477], [0.2051, 2.8037], [1.4816, 2.0742], [2.2566, 1.4359],
    [2.3022, 0.8434], [2.3024, 0.8434], [2.3023, 0.8434], [2.3022, 0.8434], [2.3019, 0.8433],
    [2.302, 0.8433], [2.3025, 0.8434], [2.3025, 0.8434], [2.3025, 0.8434], [2.3025, 0.8434],
  ],
  art_cau_ca_wait: [[2.3025, 0.8434], [2.3021, 0.7978], [2.3021, 0.7522], [2.3025, 0.7978]],
  art_cau_ca_bite: [
    [2.302, 0.7522], [2.3024, 0.7978], [2.302, 0.8433], [2.3024, 0.7978], [2.302, 0.7522],
  ],
  art_cau_ca: [
    [2.3024, 0.7978], [2.3022, 0.8434], [2.302, 0.7978], [2.3024, 0.7522],
    [2.3025, 0.7978], [2.3023, 0.8434], [2.302, 0.7978], [2.3024, 0.7522], [2.3024, 0.7978],
  ],
  art_cau_ca_won: [
    [1.9832, 1.1625], [2.0287, 1.1169], [-1.1168, 2.3476], [1.2082, 2.5303], [1.664, 1.8919], [1.6638, 1.8464], [1.6639, 1.8918],
  ],
  art_cau_ca_lost: [
    [1.9832, 1.1625], [2.0289, 1.1169], [-1.117, 2.3476], [1.208, 2.5303], [1.664, 1.8919], [1.6638, 1.8917], [1.664, 1.8918],
  ],
}

export function resolveHeroSheetFishingRodTipLocal(clipName: string, frameIdx: number, dirIdx: number): TipTuple | null {
  const list = HERO_SHEET_ROD_TIPS_EAST[clipName]
  if (!list || list.length === 0) return null
  const clamped = Math.max(0, Math.min(list.length - 1, Math.trunc(frameIdx)))
  const eastTip = list[clamped]!
  return dirIdx >= 5 && dirIdx <= 7 ? [-eastTip[0], eastTip[1]] : eastTip
}

// 28x14 pixel-art carp sprite pointing East (+X), rendered near-water surface with ink outline.
const PIXEL_CARP_ROWS: readonly string[] = [
  '.............kkkk...........',
  '............kgggdk..........',
  '.kk........kghhhggkk........',
  '.kdk.....kkghhhhhgggkkk.....',
  '.kddk..kkghhhgggggggghgk....',
  '..kddkkdghhgggggggghghwek...',
  '..kdddddgggggddddggggwgdk...',
  '..kddkkdggggdddddddddgggk...',
  '.kddk..kkgggddddddddgddk....',
  '.kdk.....kkggdddddkdkkk.....',
  '.kk........kkggddk.k........',
  '............kdddgk..........',
  '.............kkkk...........',
  '............................',
]

const CARP_PALETTE: Readonly<Record<string, readonly [number, number, number, number]>> = {
  k: [22, 34, 42, 235],
  d: [188, 92, 34, 240],
  g: [238, 146, 52, 245],
  h: [255, 212, 118, 250],
  w: [248, 245, 232, 255],
  e: [18, 22, 28, 255],
}

function createPixelCarpTexture(): THREE.DataTexture {
  const w = 28
  const h = 14
  const data = new Uint8Array(w * h * 4)
  for (let row = 0; row < h; row += 1) {
    const str = PIXEL_CARP_ROWS[row] ?? ''
    for (let col = 0; col < w; col += 1) {
      const ch = str[col] ?? '.'
      const rgba = CARP_PALETTE[ch]
      if (!rgba) continue
      const flipRow = h - 1 - row
      const idx = (flipRow * w + col) * 4
      data[idx] = rgba[0]
      data[idx + 1] = rgba[1]
      data[idx + 2] = rgba[2]
      data[idx + 3] = rgba[3]
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function computeRodPitchForward(state: Ws3dOverworldFishingVisualState): number {
  if (state.phase === 'casting') {
    const p = state.castProgress01
    return p < 0.35 ? ROD_BASE_ELEV_RAD + (p / 0.35) * 0.65 : ROD_BASE_ELEV_RAD + 0.65 - ((p - 0.35) / 0.65) * 0.95
  }
  if (state.phase === 'waiting') return ROD_BASE_ELEV_RAD + Math.sin(state.elapsedSec * 2.0) * 0.015
  if (state.phase === 'bite') return ROD_BASE_ELEV_RAD - 0.30 + Math.sin(state.elapsedSec * 28) * 0.04
  if (state.phase === 'won') return 1.28
  if (state.phase === 'lost') return 0.52
  const bend = state.fishInside ? -0.22 : state.reeling ? 0.14 : 0
  const jitter = state.fishInside ? Math.sin(state.elapsedSec * 22) * 0.035 : Math.sin(state.elapsedSec * 2.5) * 0.015
  return ROD_BASE_ELEV_RAD + bend + jitter
}

function resolveFishAndBobberCoords(
  state: Ws3dOverworldFishingVisualState,
  targetWorldPos: THREE.Vector3,
): {
  readonly fishX: number
  readonly fishZ: number
  readonly bobberX: number
  readonly bobberZ: number
  readonly dipY: number
} {
  const t = state.elapsedSec
  if (state.phase === 'waiting' || state.phase === 'casting') {
    return {
      fishX: targetWorldPos.x + 0.52 + Math.cos(t * 0.95) * 0.45,
      fishZ: targetWorldPos.z + Math.sin(t * 0.75) * 0.95,
      bobberX: targetWorldPos.x + Math.sin(t * 1.2) * 0.04,
      bobberZ: targetWorldPos.z + Math.cos(t * 0.9) * 0.04,
      dipY: Math.sin(t * 2.4) * 0.014,
    }
  }
  if (state.phase === 'bite') {
    return {
      fishX: targetWorldPos.x + Math.sin(t * 18) * 0.1,
      fishZ: targetWorldPos.z + Math.cos(t * 16) * 0.12,
      bobberX: targetWorldPos.x + Math.sin(t * 24) * 0.08,
      bobberZ: targetWorldPos.z + Math.cos(t * 20) * 0.08,
      dipY: -0.095 + Math.sin(t * 28) * 0.038,
    }
  }
  const fishPos01 = Math.max(0, Math.min(1, state.fishPosition))
  const escapeOffsetZ = state.phase === 'lost' ? Math.min(2.2, (t % 3) * 1.4) : 0
  const fishZ = targetWorldPos.z + (0.5 - fishPos01) * FISH_SWIM_SPAN_Z_M + escapeOffsetZ
  const weaveX = Math.sin(t * 2.2) * 0.44 + (state.fishInside ? Math.sin(t * 14) * 0.07 : 0)
  const fishX = targetWorldPos.x + weaveX
  return {
    fishX,
    fishZ,
    bobberX: targetWorldPos.x + (fishX - targetWorldPos.x) * 0.55 + Math.sin(t * 1.6) * 0.06,
    bobberZ: targetWorldPos.z + (fishZ - targetWorldPos.z) * 0.84,
    dipY: state.fishInside ? Math.sin(t * 19) * 0.055 - 0.045 : Math.sin(t * 3.2) * 0.015,
  }
}

function resolvePhaseVisualStyle(state: Ws3dOverworldFishingVisualState) {
  if (state.phase === 'bite') {
    return { rippleHz: 2.4, maxScale: 2.35, rippleAlpha: 0.88, carpOpacity: 0.96, shadowOpacity: 0.52, isTaut: true, lineSag: 0.04, vib: Math.sin(state.elapsedSec * 36) * 0.016 }
  }
  if (state.phase === 'waiting' || state.phase === 'casting') {
    return { rippleHz: 0.48, maxScale: 1.05, rippleAlpha: 0.34, carpOpacity: 0.68, shadowOpacity: 0.3, isTaut: false, lineSag: 0.28, vib: 0 }
  }
  if (state.phase === 'lost') {
    return { rippleHz: 0.55, maxScale: 1.15, rippleAlpha: 0.32, carpOpacity: 0.32, shadowOpacity: 0.22, isTaut: false, lineSag: 0.26, vib: 0 }
  }
  const isTaut = state.reeling || state.fishInside
  return {
    rippleHz: state.fishInside ? 1.55 : 0.72,
    maxScale: state.fishInside ? 2.05 : 1.25,
    rippleAlpha: state.fishInside ? 0.78 : 0.45,
    carpOpacity: state.fishInside ? 0.94 : 0.82,
    shadowOpacity: state.fishInside ? 0.5 : 0.34,
    isTaut,
    lineSag: isTaut ? 0.035 : 0.24,
    vib: state.fishInside ? Math.sin(state.elapsedSec * 32) * 0.012 : 0,
  }
}

export class Ws3dOverworldFishingRig {
  public readonly root = new THREE.Group()
  private readonly rodPivot = new THREE.Group()
  private readonly bobberGroup = new THREE.Group()
  private readonly rippleMeshes: THREE.Mesh[] = []
  private readonly rippleMats: THREE.MeshBasicMaterial[] = []
  private readonly fishSpriteMesh: THREE.Mesh
  private readonly fishSpriteMat: THREE.MeshBasicMaterial
  private readonly fishShadowMesh: THREE.Mesh
  private readonly fishShadowMat: THREE.MeshBasicMaterial
  private readonly lineGeo: THREE.BufferGeometry
  private readonly linePosAttr: THREE.BufferAttribute
  private readonly lineMat: THREE.MeshBasicMaterial
  private readonly lineMesh: THREE.Mesh
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures: THREE.Texture[] = []
  private hasPrevFish = false
  private prevFishX = 0
  private prevFishZ = 0
  private fishHeadingRad = Math.PI * 0.5

  constructor() {
    this.root.name = 'WS3D_OverworldFishingRig'
    setWs3dSubtreeActive(this.root, false)

    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x7c8f4a, roughness: 0.72, metalness: 0.05 })
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x3b3522, roughness: 0.85, metalness: 0.05 })
    const corkMat = new THREE.MeshStandardMaterial({ color: 0x5d3b20, roughness: 0.9 })
    this.materials.push(bambooMat, nodeMat, corkMat)

    const gripGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.42, 8)
    gripGeo.translate(0, 0.21, 0)
    const shaftGeo = new THREE.CylinderGeometry(0.008, 0.02, ROD_LENGTH_M - 0.35, 8)
    shaftGeo.translate(0, (ROD_LENGTH_M - 0.35) * 0.5 + 0.38, 0)
    this.geometries.push(gripGeo, shaftGeo)
    this.rodPivot.add(new THREE.Mesh(gripGeo, corkMat), new THREE.Mesh(shaftGeo, bambooMat))
    this.rodPivot.rotation.order = 'YXZ'
    for (const nodeY of [0.65, 1.15, 1.55]) {
      const nodeGeo = new THREE.CylinderGeometry(0.021 - nodeY * 0.004, 0.021 - nodeY * 0.004, 0.026, 8)
      nodeGeo.translate(0, nodeY, 0)
      this.geometries.push(nodeGeo)
      this.rodPivot.add(new THREE.Mesh(nodeGeo, nodeMat))
    }

    const linePositions = new Float32Array((LINE_SEGMENTS + 1) * 2 * 3)
    const lineIndices: number[] = []
    for (let i = 0; i < LINE_SEGMENTS; i += 1) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      lineIndices.push(a, b, c, b, d, c)
    }
    this.lineGeo = new THREE.BufferGeometry()
    this.linePosAttr = new THREE.BufferAttribute(linePositions, 3)
    this.linePosAttr.setUsage(THREE.DynamicDrawUsage)
    this.lineGeo.setAttribute('position', this.linePosAttr)
    this.lineGeo.setIndex(lineIndices)
    this.lineMat = new THREE.MeshBasicMaterial({
      color: 0xf4fbf7, transparent: true, opacity: 0.92, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, depthWrite: false,
    })
    this.lineMesh = new THREE.Mesh(this.lineGeo, this.lineMat)
    this.lineMesh.renderOrder = 7
    this.lineMesh.frustumCulled = false
    this.geometries.push(this.lineGeo)
    this.materials.push(this.lineMat)

    const bobberTopGeo = new THREE.ConeGeometry(0.055, 0.095, 10)
    bobberTopGeo.translate(0, 0.048, 0)
    const bobberBotGeo = new THREE.SphereGeometry(0.052, 10, 8)
    const quillGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6)
    quillGeo.translate(0, 0.14, 0)
    const topMat = new THREE.MeshBasicMaterial({ color: 0xff6247, toneMapped: false })
    const botMat = new THREE.MeshBasicMaterial({ color: 0xfff3d9, toneMapped: false })
    this.geometries.push(bobberTopGeo, bobberBotGeo, quillGeo)
    this.materials.push(topMat, botMat)
    this.bobberGroup.add(new THREE.Mesh(bobberTopGeo, topMat), new THREE.Mesh(bobberBotGeo, botMat), new THREE.Mesh(quillGeo, topMat))

    for (let i = 0; i < 2; i += 1) {
      const ringGeo = new THREE.RingGeometry(0.16, 0.22, 24)
      ringGeo.rotateX(-Math.PI * 0.5)
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xd8fff6, transparent: true, opacity: 0.6, depthWrite: false })
      const ringMesh = new THREE.Mesh(ringGeo, ringMat)
      ringMesh.renderOrder = 6
      this.geometries.push(ringGeo)
      this.materials.push(ringMat)
      this.rippleMeshes.push(ringMesh)
      this.rippleMats.push(ringMat)
      this.root.add(ringMesh)
    }

    const carpTex = createPixelCarpTexture()
    this.textures.push(carpTex)
    const carpGeo = new THREE.PlaneGeometry(0.96, 0.48)
    carpGeo.rotateX(-Math.PI * 0.5)
    this.fishSpriteMat = new THREE.MeshBasicMaterial({
      map: carpTex, transparent: true, opacity: 0.84, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    })
    this.fishSpriteMesh = new THREE.Mesh(carpGeo, this.fishSpriteMat)
    this.fishSpriteMesh.renderOrder = 6

    const fishGeo = new THREE.CircleGeometry(0.24, 12)
    fishGeo.scale(1.85, 0.62, 1)
    fishGeo.rotateX(-Math.PI * 0.5)
    this.fishShadowMat = new THREE.MeshBasicMaterial({ color: 0x0b2226, transparent: true, opacity: 0.42, depthWrite: false })
    this.fishShadowMesh = new THREE.Mesh(fishGeo, this.fishShadowMat)
    this.fishShadowMesh.renderOrder = 5
    this.geometries.push(carpGeo, fishGeo)
    this.materials.push(this.fishSpriteMat, this.fishShadowMat)

    this.root.add(this.rodPivot, this.lineMesh, this.bobberGroup, this.fishShadowMesh, this.fishSpriteMesh)
  }

  public update(
    state: Ws3dOverworldFishingVisualState | null,
    heroWorldPos: THREE.Vector3,
    tipOrHandWorldPos: THREE.Vector3 | null,
    groundHeightFn: (wx: number, wz: number) => number,
    castTargetWorldPos?: THREE.Vector3 | null,
    hide3dRod = false,
  ): void {
    if (!state?.active) {
      setWs3dSubtreeActive(this.root, false)
      this.hasPrevFish = false
      return
    }
    setWs3dSubtreeActive(this.root, true)

    const castSign = state.facing === 'west' ? -1 : 1
    const targetPos = castTargetWorldPos ?? TMP_TARGET_FALLBACK.set(heroWorldPos.x + castSign * DEFAULT_EAST_CAST_OFFSET_M, DEFAULT_WATER_SURFACE_Y, heroWorldPos.z)
    const dx = targetPos.x - heroWorldPos.x
    const dz = targetPos.z - heroWorldPos.z
    const distSq = dx * dx + dz * dz
    const castYaw = distSq > 1e-4 ? Math.atan2(dx, dz) : Math.PI * 0.5
    const dirX = distSq > 1e-4 ? dx / Math.sqrt(distSq) : 1
    const dirZ = distSq > 1e-4 ? dz / Math.sqrt(distSq) : 0

    this.rodPivot.visible = !hide3dRod
    if (hide3dRod) {
      if (tipOrHandWorldPos) {
        TMP_TIP_WORLD.copy(tipOrHandWorldPos)
      } else {
        TMP_TIP_WORLD.set(heroWorldPos.x + dirX * DEFAULT_EAST_CAST_OFFSET_M, heroWorldPos.y + 0.85, heroWorldPos.z + dirZ * DEFAULT_EAST_CAST_OFFSET_M)
      }
    } else {
      const hx = tipOrHandWorldPos ? tipOrHandWorldPos.x : heroWorldPos.x + dirX * 0.42 - dirZ * 0.06
      const hy = tipOrHandWorldPos ? tipOrHandWorldPos.y : heroWorldPos.y + 1.32
      const hz = tipOrHandWorldPos ? tipOrHandWorldPos.z : heroWorldPos.z + dirZ * 0.42 + dirX * 0.06
      this.rodPivot.position.set(hx, hy, hz)
      this.rodPivot.rotation.set(Math.PI * 0.5 - computeRodPitchForward(state), castYaw - 0.06, 0)
      this.rodPivot.updateMatrixWorld()
      TMP_TIP_WORLD.set(0, ROD_LENGTH_M, 0).applyMatrix4(this.rodPivot.matrixWorld)
    }

    // Won celebration plays the yanked fish on the 2D sheet directly without duplicate 3D water visuals.
    if (state.phase === 'won') {
      this.lineMesh.visible = false
      this.setWaterVisualsVisible(false)
      this.hasPrevFish = false
      return
    }
    this.lineMesh.visible = true

    if (state.phase === 'casting') {
      this.hasPrevFish = false
      const p = Math.max(0, Math.min(1, state.castProgress01))
      const whipT = Math.min(1, p / 0.68)
      const easeOut = 1 - (1 - whipT) * (1 - whipT)
      const surfaceY = castTargetWorldPos ? targetPos.y : Math.max(DEFAULT_WATER_SURFACE_Y, targetPos.y)
      const arcLift = Math.sin(whipT * Math.PI) * 0.92
      TMP_LURE_WORLD.set(
        TMP_TIP_WORLD.x + (targetPos.x - TMP_TIP_WORLD.x) * easeOut,
        TMP_TIP_WORLD.y + (surfaceY - TMP_TIP_WORLD.y) * easeOut + arcLift,
        TMP_TIP_WORLD.z + (targetPos.z - TMP_TIP_WORLD.z) * easeOut,
      )
      const landed = p >= 0.68
      this.setWaterVisualsVisible(landed)
      if (landed) {
        this.updateWaterVisuals(state, heroWorldPos, targetPos, groundHeightFn)
      } else {
        this.bobberGroup.visible = p >= 0.28
        this.bobberGroup.position.copy(TMP_LURE_WORLD)
        this.lineMat.color.setHex(0xf4fbf7)
        this.updateLineRibbon(TMP_TIP_WORLD, TMP_LURE_WORLD, -0.18 * Math.sin(whipT * Math.PI), 0)
      }
      return
    }

    this.setWaterVisualsVisible(true)
    this.updateWaterVisuals(state, heroWorldPos, targetPos, groundHeightFn)
  }

  private setWaterVisualsVisible(visible: boolean): void {
    this.bobberGroup.visible = visible
    this.fishSpriteMesh.visible = visible
    this.fishShadowMesh.visible = visible
    for (const r of this.rippleMeshes) r.visible = visible
  }

  private updateWaterVisuals(
    state: Ws3dOverworldFishingVisualState,
    heroWorldPos: THREE.Vector3,
    targetWorldPos: THREE.Vector3,
    groundHeightFn: (wx: number, wz: number) => number,
  ): void {
    const coords = resolveFishAndBobberCoords(state, targetWorldPos)
    const style = resolvePhaseVisualStyle(state)

    if (this.hasPrevFish) {
      const vx = coords.fishX - this.prevFishX
      const vz = coords.fishZ - this.prevFishZ
      if (vx * vx + vz * vz > 1e-6) {
        const targetHeading = Math.atan2(-vz, vx)
        const diff = Math.atan2(Math.sin(targetHeading - this.fishHeadingRad), Math.cos(targetHeading - this.fishHeadingRad))
        this.fishHeadingRad += diff * 0.35
      }
    }
    this.prevFishX = coords.fishX
    this.prevFishZ = coords.fishZ
    this.hasPrevFish = true

    const sampledBedY = groundHeightFn(coords.bobberX, coords.bobberZ)
    const waterY = Math.min(heroWorldPos.y - 0.04, Math.max(targetWorldPos.y, sampledBedY + DEFAULT_WATER_SURFACE_Y))

    TMP_BOBBER_WORLD.set(coords.bobberX, waterY + coords.dipY, coords.bobberZ)
    this.bobberGroup.position.copy(TMP_BOBBER_WORLD)

    for (let i = 0; i < this.rippleMeshes.length; i += 1) {
      const cyc = (state.elapsedSec * style.rippleHz + i * 0.5) % 1
      const mesh = this.rippleMeshes[i]!
      const mat = this.rippleMats[i]!
      mesh.position.set(coords.bobberX, waterY + 0.025, coords.bobberZ)
      mesh.scale.setScalar(0.35 + cyc * style.maxScale)
      mat.opacity = (1 - cyc) * style.rippleAlpha
    }

    const tailSwish = Math.sin(state.elapsedSec * (state.phase === 'bite' || state.fishInside ? 19 : 8.5)) * 0.14
    this.fishSpriteMesh.position.set(coords.fishX, waterY + 0.016, coords.fishZ)
    this.fishSpriteMesh.rotation.y = this.fishHeadingRad + tailSwish
    this.fishSpriteMat.opacity = style.carpOpacity
    this.fishShadowMesh.position.set(coords.fishX + 0.08, waterY + 0.005, coords.fishZ + 0.06)
    this.fishShadowMesh.rotation.y = this.fishHeadingRad + tailSwish
    this.fishShadowMat.opacity = style.shadowOpacity

    this.lineMat.color.setHex(style.isTaut ? 0xffe394 : 0xf4fbf7)
    this.updateLineRibbon(TMP_TIP_WORLD, TMP_BOBBER_WORLD, style.lineSag, style.vib)
  }

  private updateLineRibbon(from: THREE.Vector3, to: THREE.Vector3, sag: number, vib: number): void {
    const arr = this.linePosAttr.array as Float32Array
    TMP_TAN.subVectors(to, from)
    if (TMP_TAN.lengthSq() < 1e-6) TMP_TAN.set(1, -1, 0)
    TMP_TAN.normalize()
    TMP_SIDE.crossVectors(TMP_TAN, VIEW_UP_HINT)
    if (TMP_SIDE.lengthSq() < 1e-6) TMP_SIDE.set(0, 0, 1)
    TMP_SIDE.normalize().multiplyScalar(RIBBON_HALF_WIDTH_M)

    for (let i = 0; i <= LINE_SEGMENTS; i += 1) {
      const t = i / LINE_SEGMENTS
      const arc = 4 * t * (1 - t)
      const cx = from.x + (to.x - from.x) * t + vib * arc
      const cy = from.y + (to.y - from.y) * t - sag * arc
      const cz = from.z + (to.z - from.z) * t
      const idx = i * 6
      arr[idx] = cx - TMP_SIDE.x
      arr[idx + 1] = cy - TMP_SIDE.y
      arr[idx + 2] = cz - TMP_SIDE.z
      arr[idx + 3] = cx + TMP_SIDE.x
      arr[idx + 4] = cy + TMP_SIDE.y
      arr[idx + 5] = cz + TMP_SIDE.z
    }
    this.linePosAttr.needsUpdate = true
  }

  public dispose(): void {
    this.root.parent?.remove(this.root)
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures) t.dispose()
  }
}
