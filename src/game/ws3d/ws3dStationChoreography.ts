// Du Tien Dao island station facing, camera showcase framing, fishing split, and Mai Hoa Thung wooden-post choreography.

import * as THREE from 'three'
import type { CombatCommand } from '@/core/contracts/combat'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { WorldActorVisualState, WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { getSnapshotIslandActivity, type ActiveIslandActivitySnapshotMeta } from '@/core/world-combat/WorldCombatSnapshot'
import type { CameraOrbitOverride } from './ws3dHostInput'
import type { Ws3dOverworldFishingVisualState } from './ws3dOverworldFishingRig'
import { COMPASS_TO_YAW_RAD } from './ws3dRig2dPlayback'
import { isNearDuTienDaoLotusCushion } from './ws3dStationAnchors'

export interface StationChoreographySpec {
  readonly spotId: string
  readonly facing: CompassDirection
  readonly clipName: string
  readonly hasCloseShowcase: boolean
  readonly cameraYawOffsetDeg: number
  readonly cameraElevDeg: number
  readonly cameraDistM: number
}

export const STATION_SHOWCASE_DURATION_SEC = 1.2
export const STATION_SHOWCASE_EXIT_SEC = 0.7

const DEFAULT_TELEPHOTO_ORBIT: CameraOrbitOverride = {
  yawDeg: 0,
  elevDeg: 20.6,
  distM: 32.6,
}

const choreoSpec = (
  spotId: string,
  facing: CompassDirection,
  clipName: string,
  camera?: readonly [number, number, number],
): StationChoreographySpec => ({
  spotId,
  facing,
  clipName,
  hasCloseShowcase: Boolean(camera),
  cameraYawOffsetDeg: camera?.[0] ?? 0,
  cameraElevDeg: camera?.[1] ?? 20.6,
  cameraDistM: camera?.[2] ?? 32.6,
})

const STATION_CHOREOGRAPHY_SPEC_BY_ID: Readonly<Record<string, StationChoreographySpec>> = {
  spawn_home: choreoSpec('spawn_home', 'south', 'idle_relaxed_01'),
  boat_dock: choreoSpec('boat_dock', 'south', 'idle_relaxed_01'),
  drill_noi_cong_rest: choreoSpec('drill_noi_cong_rest', 'south', 'drill_noi_cong'),
  drill_nganh_cong: choreoSpec('drill_nganh_cong', 'north', 'drill_nganh_cong'),
  drill_doc_sach: choreoSpec('drill_doc_sach', 'south', 'drill_doc_sach'),
  drill_dien_vo: choreoSpec('drill_dien_vo', 'south', 'drill_weapon_quyen'),
  drill_nhan_nhi_cong: choreoSpec('drill_nhan_nhi_cong', 'north', 'drill_nhan_nhi_cong'),
  drill_khinh_cong: choreoSpec('drill_khinh_cong', 'south-east', 'jump_start'),
  art_cam_nghe: choreoSpec('art_cam_nghe', 'south', 'art_cam_nghe', [18, 18.2, 15.2]),
  art_ky_nghe: choreoSpec('art_ky_nghe', 'east', 'art_ky_nghe', [14, 18.8, 15.6]),
  art_cong_tuong: choreoSpec('art_cong_tuong', 'east', 'art_cong_tuong', [-16, 18.5, 15.4]),
  art_y_thuat: choreoSpec('art_y_thuat', 'north', 'art_y_thuat', [-10, 18.0, 14.8]),
  art_doc_thuat: choreoSpec('art_doc_thuat', 'north', 'art_doc_thuat', [10, 18.0, 14.8]),
  art_tuu_nghe: choreoSpec('art_tuu_nghe', 'north-east', 'art_tuu_nghe', [-12, 18.4, 15.5]),
  art_trong_duoc: choreoSpec('art_trong_duoc', 'north', 'art_trong_duoc', [8, 19.2, 16.0]),
  art_canh_nong: choreoSpec('art_canh_nong', 'north', 'art_trong_duoc', [-8, 19.0, 15.8]),
  art_khai_khoang: choreoSpec('art_khai_khoang', 'north', 'art_khai_khoang', [-18, 18.6, 16.2]),
  art_cau_ca: choreoSpec('art_cau_ca', 'east', 'art_cau_ca_wait', [18, 18.2, 14.8]),
}

export const STATION_SHOWCASE_SPOT_IDS: ReadonlySet<string> = new Set(
  Object.values(STATION_CHOREOGRAPHY_SPEC_BY_ID)
    .filter((spec) => spec.hasCloseShowcase)
    .map((spec) => spec.spotId),
)

export function resolveSpotFacing(spotId: string | null | undefined): CompassDirection | null {
  if (!spotId) return null
  return STATION_CHOREOGRAPHY_SPEC_BY_ID[spotId]?.facing ?? null
}

export function resolveFishingClipName(state: Ws3dOverworldFishingVisualState | null): string | null {
  if (!state?.active) return null
  if (state.phase === 'casting') return 'art_cau_ca_cast'
  if (state.phase === 'waiting') return 'art_cau_ca_wait'
  if (state.phase === 'bite') return 'art_cau_ca_bite'
  if (state.phase === 'won') return 'art_cau_ca_won'
  if (state.phase === 'lost') return 'art_cau_ca_lost'
  return 'art_cau_ca'
}

export interface MaiHoaThungPost {
  readonly wx: number
  readonly topY: number
  readonly wz: number
}

// Worker 2 canonical 7 wooden Mai Hoa Thung post top positions (world meters).
export const CANONICAL_MAI_HOA_THUNG_POSTS: readonly MaiHoaThungPost[] = [
  { wx: 16.8, topY: 2.72, wz: 18.8 },
  { wx: 18.1, topY: 2.88, wz: 19.6 },
  { wx: 19.5, topY: 3.04, wz: 20.1 },
  { wx: 21.0, topY: 3.18, wz: 20.2 },
  { wx: 22.4, topY: 3.10, wz: 19.8 },
  { wx: 23.7, topY: 2.94, wz: 19.1 },
  { wx: 24.9, topY: 2.78, wz: 18.2 },
]

export const MAI_HOA_THUNG_AFTERIMAGE_TINT = 0x66e8d4

const TMP_POST_BOX = new THREE.Box3()

export function extractMaiHoaThungPostsFromScene(
  zoneRoot?: THREE.Object3D | null,
): readonly MaiHoaThungPost[] {
  if (!zoneRoot) return CANONICAL_MAI_HOA_THUNG_POSTS
  zoneRoot.updateMatrixWorld(true)
  return CANONICAL_MAI_HOA_THUNG_POSTS.map((fallback, idx) => {
    const obj = zoneRoot.getObjectByName(`KhinhCongStepping_${idx}`)
    if (!obj) return fallback
    TMP_POST_BOX.setFromObject(obj)
    if (TMP_POST_BOX.isEmpty()) return fallback
    return {
      wx: Number(((TMP_POST_BOX.min.x + TMP_POST_BOX.max.x) * 0.5).toFixed(3)),
      topY: Number(TMP_POST_BOX.max.y.toFixed(3)),
      wz: Number(((TMP_POST_BOX.min.z + TMP_POST_BOX.max.z) * 0.5).toFixed(3)),
    }
  })
}

export interface MaiHoaThungStepResult {
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly groundY: number
  readonly clipName: 'jump_start' | 'jump_air' | 'jump_backflip' | 'jump_land'
  readonly facing: CompassDirection
  readonly aimAngleRad: number
  readonly afterimageSlotIdx: number | null
}

function yawVectorToCompass(dx: number, dz: number): CompassDirection {
  const angleRad = Math.atan2(dz, dx)
  const yawRad = Math.PI * 0.5 - angleRad
  let bestDir: CompassDirection = 'south'
  let bestDiff = Number.POSITIVE_INFINITY
  for (const [dir, refYaw] of Object.entries(COMPASS_TO_YAW_RAD)) {
    const diff = Math.abs(Math.atan2(Math.sin(yawRad - refYaw), Math.cos(yawRad - refYaw)))
    if (diff < bestDiff) {
      bestDiff = diff
      bestDir = dir as CompassDirection
    }
  }
  return bestDir
}

const MAI_HOA_PHASE1_END = 0.7
const MAI_HOA_PHASE2_END = 0.92
const MAI_HOA_TOE_TAP_FRAC = 0.06 / 0.44
const MAI_HOA_BACKFLIP_CHECKPOINTS = [0.25, 0.55, 0.85] as const

export function resolveMaiHoaThungStep(input: {
  readonly progress01: number
  readonly anchorWx: number
  readonly anchorGroundY: number
  readonly anchorWz: number
  readonly posts?: readonly MaiHoaThungPost[]
  readonly groundHeightFn: (wx: number, wz: number) => number
}): MaiHoaThungStepResult {
  const p = Math.max(0, Math.min(1, Number.isFinite(input.progress01) ? input.progress01 : 0))
  const posts = input.posts && input.posts.length >= 7 ? input.posts : CANONICAL_MAI_HOA_THUNG_POSTS
  const anchor: MaiHoaThungPost = { wx: input.anchorWx, topY: input.anchorGroundY, wz: input.anchorWz }
  const firstPost = posts[0] ?? anchor
  const lastPost = posts[posts.length - 1] ?? anchor

  if (p < MAI_HOA_PHASE1_END) {
    const waypoints: readonly MaiHoaThungPost[] = [anchor, ...posts]
    const segCount = waypoints.length - 1
    const hopFloat = Math.min(segCount - 1e-6, (p / MAI_HOA_PHASE1_END) * segCount)
    const hopIdx = Math.floor(hopFloat)
    const localT = hopFloat - hopIdx
    const from = waypoints[hopIdx] ?? anchor
    const to = waypoints[hopIdx + 1] ?? lastPost
    const dx = to.wx - from.wx
    const dz = to.wz - from.wz
    const aimAngleRad = Math.atan2(dz, dx)
    const facing = yawVectorToCompass(dx, dz)

    if (localT <= MAI_HOA_TOE_TAP_FRAC) {
      return {
        wx: from.wx,
        wy: from.topY,
        wz: from.wz,
        groundY: input.groundHeightFn(from.wx, from.wz),
        clipName: 'jump_start',
        facing,
        aimAngleRad,
        afterimageSlotIdx: null,
      }
    }
    const u = Math.max(0, Math.min(1, (localT - MAI_HOA_TOE_TAP_FRAC) / (1 - MAI_HOA_TOE_TAP_FRAC)))
    const wx = from.wx + dx * u
    const wz = from.wz + dz * u
    const midY = (from.topY + to.topY) * 0.5
    const extraLift = Math.max(0.08, Math.max(from.topY, to.topY) + 0.44 - midY)
    const wy = from.topY + (to.topY - from.topY) * u + extraLift * 4 * u * (1 - u)
    return {
      wx,
      wy,
      wz,
      groundY: input.groundHeightFn(wx, wz),
      clipName: 'jump_air',
      facing,
      aimAngleRad,
      afterimageSlotIdx: null,
    }
  }

  const returnDx = anchor.wx - lastPost.wx
  const returnDz = anchor.wz - lastPost.wz
  const returnAim = Math.atan2(returnDz, returnDx)
  const returnFacing = yawVectorToCompass(returnDx, returnDz)

  if (p < MAI_HOA_PHASE2_END) {
    const u = Math.max(0, Math.min(1, (p - MAI_HOA_PHASE1_END) / (MAI_HOA_PHASE2_END - MAI_HOA_PHASE1_END)))
    const wx = lastPost.wx + returnDx * u
    const wz = lastPost.wz + returnDz * u
    const midReturnY = (lastPost.topY + anchor.topY) * 0.5
    const peakY = Math.max(5.0, lastPost.topY + 2.2)
    const extraReturnLift = Math.max(0.5, peakY - midReturnY)
    const wy = lastPost.topY + (anchor.topY - lastPost.topY) * u + extraReturnLift * 4 * u * (1 - u)
    let afterimageSlotIdx: number | null = null
    for (let i = MAI_HOA_BACKFLIP_CHECKPOINTS.length - 1; i >= 0; i -= 1) {
      const cp = MAI_HOA_BACKFLIP_CHECKPOINTS[i]
      if (cp !== undefined && u >= cp) {
        afterimageSlotIdx = i
        break
      }
    }
    return {
      wx,
      wy,
      wz,
      groundY: input.groundHeightFn(wx, wz),
      clipName: 'jump_backflip',
      facing: returnFacing,
      aimAngleRad: returnAim,
      afterimageSlotIdx,
    }
  }

  const post0Dx = firstPost.wx - anchor.wx
  const post0Dz = firstPost.wz - anchor.wz
  return {
    wx: anchor.wx,
    wy: anchor.topY,
    wz: anchor.wz,
    groundY: input.groundHeightFn(anchor.wx, anchor.wz),
    clipName: 'jump_land',
    facing: yawVectorToCompass(post0Dx, post0Dz),
    aimAngleRad: Math.atan2(post0Dz, post0Dx),
    afterimageSlotIdx: null,
  }
}

export type StationShowcasePhase = 'intro' | 'open' | 'closing'

export interface StationShowcasePayload {
  readonly spotId: string
  readonly phase: StationShowcasePhase
  readonly progress01: number
}

export interface StationShowcaseHeroOverride {
  readonly spotId: string
  readonly clipName: string | null
  readonly facing: CompassDirection
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  const inv = 1 - c
  return 1 - inv * inv * inv
}

export class StationShowcaseDirector {
  private state: StationShowcasePayload | null = null

  public setState(next: StationShowcasePayload | null): void {
    if (!next || !STATION_SHOWCASE_SPOT_IDS.has(next.spotId)) {
      this.state = null
      return
    }
    this.state = {
      spotId: next.spotId,
      phase: next.phase,
      progress01: Math.max(0, Math.min(1, Number.isFinite(next.progress01) ? next.progress01 : 0)),
    }
  }

  public getState(): StationShowcasePayload | null {
    return this.state
  }

  public isCameraActive(): boolean {
    return this.state !== null
  }

  public isUnthrottled60Fps(): boolean {
    return this.state !== null
  }

  public step(dtSec: number): boolean {
    if (!this.state || !Number.isFinite(dtSec) || dtSec <= 0) return false
    if (this.state.phase === 'intro') {
      const nextP = Math.min(1, this.state.progress01 + dtSec / STATION_SHOWCASE_DURATION_SEC)
      this.state = nextP >= 1
        ? { spotId: this.state.spotId, phase: 'open', progress01: 1 }
        : { spotId: this.state.spotId, phase: 'intro', progress01: nextP }
      return true
    }
    if (this.state.phase === 'closing') {
      const nextP = Math.min(1, this.state.progress01 + dtSec / STATION_SHOWCASE_EXIT_SEC)
      this.state = nextP >= 1
        ? null
        : { spotId: this.state.spotId, phase: 'closing', progress01: nextP }
      return true
    }
    return false
  }

  public resolveHeroOverride(): StationShowcaseHeroOverride | null {
    if (!this.state) return null
    const spec = STATION_CHOREOGRAPHY_SPEC_BY_ID[this.state.spotId]
    if (!spec) return null
    return {
      spotId: spec.spotId,
      clipName: this.state.phase === 'closing' ? null : spec.clipName,
      facing: spec.facing,
    }
  }

  public resolveOrbitOverride(baseOrbit: CameraOrbitOverride = DEFAULT_TELEPHOTO_ORBIT): CameraOrbitOverride | null {
    if (!this.state) return null
    const spec = STATION_CHOREOGRAPHY_SPEC_BY_ID[this.state.spotId]
    if (!spec) return null
    let blend01 = 1
    if (this.state.phase === 'intro') blend01 = easeOutCubic(this.state.progress01)
    else if (this.state.phase === 'closing') blend01 = 1 - easeOutCubic(this.state.progress01)
    return {
      yawDeg: baseOrbit.yawDeg + spec.cameraYawOffsetDeg * blend01,
      elevDeg: baseOrbit.elevDeg + (spec.cameraElevDeg - baseOrbit.elevDeg) * blend01,
      distM: baseOrbit.distM + (spec.cameraDistM - baseOrbit.distM) * blend01,
    }
  }
}

function resolveIslandActivityFacing(
  activeActivity: ActiveIslandActivitySnapshotMeta | null,
): CompassDirection | null {
  if (!activeActivity) return null
  return resolveSpotFacing(activeActivity.spotId)
}

const DIEN_VO_CLIP_BY_WEAPON: Readonly<Record<string, string>> = {
  quyen: 'drill_weapon_quyen',
  kiem: 'drill_weapon_kiem',
  dao: 'drill_weapon_dao',
  con: 'drill_weapon_con',
  amkhi: 'drill_weapon_amkhi',
  amluat: 'drill_weapon_amluat',
  fist: 'drill_weapon_quyen',
  sword: 'drill_weapon_kiem',
  dual: 'drill_weapon_kiem',
  saber: 'drill_weapon_dao',
  spear_staff: 'drill_weapon_con',
  dual_dagger: 'drill_weapon_amkhi',
  hidden_weapon: 'drill_weapon_amkhi',
  hidden_flute: 'drill_weapon_amluat',
  fan: 'drill_weapon_amluat',
}

export interface HeroChoreographyFrameResolution {
  readonly maiHoaStep: MaiHoaThungStepResult | null
  readonly clipOverride: string | undefined
  readonly effectiveFacing: CompassDirection
  readonly effectiveAimRad: number | null
  readonly activeStationSpotId: string | null
  readonly hideHandWeapon: boolean
}

function resolveDienVoWeaponClip(
  activeActivity: ActiveIslandActivitySnapshotMeta | null,
  equippedWeaponType: WorldActorVisualState['equippedWeaponType'],
): string | undefined {
  if (activeActivity?.spotId !== 'drill_dien_vo') return undefined
  if (activeActivity.targetWeaponKey) {
    const rawKey = activeActivity.animActionKey?.trim()
    if (rawKey && rawKey.startsWith('drill_weapon_')) return rawKey
    return DIEN_VO_CLIP_BY_WEAPON[activeActivity.targetWeaponKey] ?? (rawKey || 'drill_weapon_quyen')
  }
  return (equippedWeaponType ? DIEN_VO_CLIP_BY_WEAPON[equippedWeaponType] : undefined) ?? 'drill_weapon_quyen'
}

function resolveActiveStationSpotId(
  fishingActive: boolean,
  maiHoaStep: MaiHoaThungStepResult | null,
  poseKey: string,
  heroIsMoving: boolean,
  inCombat: boolean,
  stationShowcase: StationShowcaseHeroOverride | null,
  activeActivity: ActiveIslandActivitySnapshotMeta | null,
  nearLotusCushion: boolean,
): string | null {
  if (fishingActive) return 'art_cau_ca'
  if (maiHoaStep || heroIsMoving || inCombat) return null
  if (poseKey === 'rest' && nearLotusCushion) return 'drill_noi_cong_rest'
  if (poseKey !== 'idle') return null
  const candidate = stationShowcase?.spotId ?? activeActivity?.spotId ?? null
  return candidate && STATION_CHOREOGRAPHY_SPEC_BY_ID[candidate] ? candidate : null
}

const OVERHEAD_VOY_AUTO_CLIP_PREFIXES: readonly string[] = [
  'flute_play_',
  'amkhi_',
  'attack_dc_',
  'attack_nm_',
  'attack_vd_dinh_giang',
  'attack_vd_kiem_chi',
  'attack_vd_lac_anh',
  'attack_tl_',
  'attack_fist_',
  'skill_tl_nhu_lai_palm',
]

const OVERHEAD_VOY_AUTO_EXACT_CLIPS = new Set([
  'skill_nm_khai_thien',
  'skill_nm_bat_phuong',
  'skill_vd_hoanh_tao',
  'skill_vd_lac_tinh',
  'skill_vd_dat_ma_spin_stand_loop',
  'skill_vd_dat_ma_spin_move_loop',
  'skill_vd_kc6_spin_cast',
  'skill_vd_di_hoa_taunt',
])

export function isOverheadVoYAutoAttackClip(clip: string): boolean {
  if (OVERHEAD_VOY_AUTO_EXACT_CLIPS.has(clip)) return true
  return OVERHEAD_VOY_AUTO_CLIP_PREFIXES.some((prefix) => clip.startsWith(prefix))
}

export function resolveCalmCombatClipForWeapon(
  weaponType: WorldActorVisualState['equippedWeaponType'],
  isMoving: boolean,
): string {
  switch (weaponType ?? 'fist') {
    case 'sword':
      return isMoving ? 'run_fist' : 'combat_idle_kiem_chi'
    case 'saber':
    case 'spear_staff':
      return isMoving ? 'run_fist' : 'stance_fist_steady'
    case 'dual_dagger':
    case 'hidden_flute':
      return isMoving ? 'run_dual' : 'stance_fist_palm'
    default:
      return isMoving ? 'run_fist' : 'combat_idle_fist'
  }
}

function resolveHeroChoreoClipOverride(
  input: {
    readonly player: WorldActorVisualState
    readonly poseKey: string
    readonly heroIsMoving: boolean
    readonly fishingActive: boolean
    readonly fishingState: Ws3dOverworldFishingVisualState | null
    readonly activeIslandActivity: ActiveIslandActivitySnapshotMeta | null
    readonly stationShowcase: StationShowcaseHeroOverride | null
  },
  maiHoaStep: MaiHoaThungStepResult | null,
): string | undefined {
  if (input.fishingActive) return resolveFishingClipName(input.fishingState) ?? 'art_cau_ca'
  if (maiHoaStep) return maiHoaStep.clipName
  const stationaryIdle = input.poseKey === 'idle' && !input.heroIsMoving && !input.player.inCombat
  if (stationaryIdle && input.stationShowcase?.clipName) return input.stationShowcase.clipName
  const dienVoWeaponClip = resolveDienVoWeaponClip(input.activeIslandActivity, input.player.equippedWeaponType)
  if (dienVoWeaponClip) return dienVoWeaponClip
  const playerClip = input.player.activeAnimClip?.trim()
  if (playerClip) {
    if (isOverheadVoYAutoAttackClip(playerClip)) {
      return resolveCalmCombatClipForWeapon(input.player.equippedWeaponType, input.heroIsMoving)
    }
    return playerClip
  }
  const activityClip = stationaryIdle ? input.activeIslandActivity?.animActionKey?.trim() : undefined
  return activityClip
}

function resolveHeroChoreoFacingAndAim(input: {
  readonly player: WorldActorVisualState
  readonly poseKey: string
  readonly heroIsMoving: boolean
  readonly fishingActive: boolean
  readonly fishingFacing?: 'east' | 'west'
  readonly activeIslandActivity: ActiveIslandActivitySnapshotMeta | null
  readonly stationShowcase: StationShowcaseHeroOverride | null
  readonly maiHoaStep: MaiHoaThungStepResult | null
  readonly activeStationSpotId: string | null
}): { readonly effectiveFacing: CompassDirection; readonly effectiveAimRad: number | null } {
  const playerAim = typeof input.player.aimAngleRad === 'number' ? input.player.aimAngleRad : null
  if (input.fishingActive) {
    return input.fishingFacing === 'west'
      ? { effectiveFacing: 'west', effectiveAimRad: Math.PI }
      : { effectiveFacing: 'east', effectiveAimRad: 0 }
  }
  if (input.maiHoaStep) return { effectiveFacing: input.maiHoaStep.facing, effectiveAimRad: input.maiHoaStep.aimAngleRad }
  const lotusCushionSnap = input.activeStationSpotId === 'drill_noi_cong_rest' && input.poseKey === 'rest'
  const stationary = !input.heroIsMoving && !input.player.inCombat && (input.poseKey === 'idle' || lotusCushionSnap)
  const spotFacing = stationary
    ? (input.stationShowcase?.facing ??
        resolveIslandActivityFacing(input.activeIslandActivity) ??
        (lotusCushionSnap ? resolveSpotFacing('drill_noi_cong_rest') : null))
    : null
  return {
    effectiveFacing: spotFacing ?? input.player.facing,
    effectiveAimRad: spotFacing ? null : playerAim,
  }
}

export function resolveHeroStationChoreographyFrame(input: {
  readonly player: WorldActorVisualState
  readonly poseKey: string
  readonly heroIsMoving: boolean
  readonly fishingActive: boolean
  readonly fishingState: Ws3dOverworldFishingVisualState | null
  readonly activeIslandActivity: ActiveIslandActivitySnapshotMeta | null
  readonly stationShowcase: StationShowcaseHeroOverride | null
  readonly maiHoaPosts: readonly MaiHoaThungPost[]
  readonly anchorWx: number
  readonly anchorGroundY: number
  readonly anchorWz: number
  readonly zoneId?: string
  readonly groundHeightFn: (wx: number, wz: number) => number
}): HeroChoreographyFrameResolution {
  const { player, poseKey, heroIsMoving, fishingActive } = input
  const canStepMaiHoa =
    input.activeIslandActivity?.spotId === 'drill_khinh_cong' &&
    poseKey === 'idle' &&
    !player.isMoving &&
    !player.isResting &&
    !fishingActive
  const maiHoaStep = canStepMaiHoa
    ? resolveMaiHoaThungStep({
        progress01: input.activeIslandActivity!.progress01,
        anchorWx: input.anchorWx,
        anchorGroundY: input.anchorGroundY,
        anchorWz: input.anchorWz,
        posts: input.maiHoaPosts,
        groundHeightFn: input.groundHeightFn,
      })
    : null
  const clipOverride = resolveHeroChoreoClipOverride(input, maiHoaStep)
  const activeClipTrimmed = (clipOverride ?? player.activeAnimClip ?? '').trim()
  const isCeremonyOrFishingClip =
    activeClipTrimmed === 'kneel_pray' ||
    activeClipTrimmed === 'drink_wine' ||
    activeClipTrimmed === 'drink_seated' ||
    activeClipTrimmed === 'bow' ||
    activeClipTrimmed === 'open_chest' ||
    activeClipTrimmed.startsWith('art_cau_ca')
  const hideHandWeapon = Boolean(
    fishingActive ||
      isCeremonyOrFishingClip ||
      (!maiHoaStep &&
        !resolveDienVoWeaponClip(input.activeIslandActivity, player.equippedWeaponType) &&
        player.activeAnimClip &&
        isOverheadVoYAutoAttackClip(player.activeAnimClip.trim())),
  )
  const activeStationSpotId = resolveActiveStationSpotId(
    fishingActive, maiHoaStep, poseKey, heroIsMoving, Boolean(player.inCombat), input.stationShowcase, input.activeIslandActivity,
    isNearDuTienDaoLotusCushion(input.anchorWx, input.anchorWz, input.zoneId ?? ''),
  )
  const { effectiveFacing, effectiveAimRad } = resolveHeroChoreoFacingAndAim({
    player,
    poseKey,
    heroIsMoving,
    fishingActive,
    fishingFacing: input.fishingState?.facing,
    activeIslandActivity: input.activeIslandActivity,
    stationShowcase: input.stationShowcase,
    maiHoaStep,
    activeStationSpotId,
  })
  return { maiHoaStep, clipOverride, effectiveFacing, effectiveAimRad, activeStationSpotId, hideHandWeapon }
}

function clearStandingMeditationIfActive(input: {
  readonly dispatch: (cmd: CombatCommand) => { readonly ok: boolean; readonly reason?: string }
  readonly getSnapshot: () => WorldCombatStateSnapshot
  readonly toggleChuThien?: () => unknown
}): { readonly ok: boolean; readonly reason?: string } {
  if (!input.getSnapshot().isResting) return { ok: true }
  const res = input.dispatch({ kind: 'toggle_rest', active: false })
  if (input.getSnapshot().isResting && input.toggleChuThien) {
    input.toggleChuThien()
  }
  return res
}

export function dispatchHostCommandWithChoreographyCancel(input: {
  readonly cmd: CombatCommand
  readonly lastSnapshot: WorldCombatStateSnapshot
  readonly showcaseDirector: StationShowcaseDirector
  readonly dispatch: (cmd: CombatCommand) => { readonly ok: boolean; readonly reason?: string }
  readonly getSnapshot: () => WorldCombatStateSnapshot
  readonly toggleChuThien?: () => unknown
  readonly cancelIslandActivity?: () => unknown
}): { readonly ok: boolean; readonly reason?: string } {
  const { cmd } = input
  const isActiveMove = cmd.kind === 'move_direction' && Math.hypot(cmd.dx, cmd.dy) > 0.01
  const cancelsChoreography =
    isActiveMove ||
    cmd.kind === 'move_to' ||
    cmd.kind === 'cast_skill' ||
    cmd.kind === 'toggle_rest'
  if (cancelsChoreography && input.showcaseDirector.isCameraActive()) {
    input.showcaseDirector.setState(null)
  }
  const activeActivity = getSnapshotIslandActivity(input.lastSnapshot) ?? getSnapshotIslandActivity(input.getSnapshot())
  if (cancelsChoreography && activeActivity && input.cancelIslandActivity) {
    input.cancelIslandActivity()
  }
  const wasResting = input.lastSnapshot.isResting || input.getSnapshot().isResting
  if (cmd.kind === 'toggle_rest' && cmd.active === undefined && wasResting) {
    return clearStandingMeditationIfActive(input)
  }
  if ((isActiveMove || cmd.kind === 'move_to' || cmd.kind === 'cast_skill') && wasResting) {
    clearStandingMeditationIfActive(input)
  }
  return input.dispatch(cmd)
}
