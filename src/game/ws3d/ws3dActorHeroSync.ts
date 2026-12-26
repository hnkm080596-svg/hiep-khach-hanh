// Pure hero choreography planning, warm light collection, and post-rig visual sync helpers for Ws3dActorLayer.

import * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { ActiveIslandActivitySnapshotMeta } from '@/core/world-combat/WorldCombatSnapshot'
import { paintPlayerLabel } from './ws3dActorCanvas'
import {
  applyFallbackSpriteVisuals, normalizePoseKey, stepActorSpriteSheet, type ActorVisualBinding,
} from './ws3dActorUi'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dFloatingSwordHalo } from './ws3dFloatingSwordHalo'
import type { Ws3dHeroActionTriggerController } from './ws3dHeroActionTrigger'
import type { Ws3dHeroLanternLight } from './ws3dHeroLanternLight'
import type { Ws3dHeroMeditationParticles } from './ws3dHeroMeditationParticles'
import { isHeroLowHpInjured } from './ws3dHeroLocomotion'
import {
  isHeroSheetCombatActionClip, isHeroSheetSpinClip,
  resolveHeroMortalSheetClip, type HeroSheetClipResolution, type resolveLegacyHeroActorParams,
} from './ws3dHeroSheetResolver'
import { resolveHeroMountVisualConfig } from './ws3dMountCoatVisuals'
import type { HeroDissolveFrameState } from './ws3dPlayerDissolve'
import type { Rig2dSheetStepInput } from './ws3dRig2dSheetRenderer'
import { getKyNgoKneelRitualAnchor } from './ws3dKyNgoRitualHelper'
import type { Ws3dOverworldFishingVisualState } from './ws3dOverworldFishingRig'
import type { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { resolveActorWorldYawRad, type Rig2dWarmLightSource } from './ws3dRig2dMath'
import type { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import type { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import type { createSpectralPhapTuongOverlay } from './ws3dSpectralPhapTuong'
import { resolveHeldStationAnchorSpotId } from './ws3dStationAnchors'
import {
  resolveHeroStationChoreographyFrame, resolveSpotFacing,
  type HeroChoreographyFrameResolution, type MaiHoaThungPost, type StationShowcaseHeroOverride,
} from './ws3dStationChoreography'

const TMP_GUARD = new THREE.Vector3()
const TMP_TIP = new THREE.Vector3()
const TMP_PELVIS = new THREE.Vector3()
const TMP_LIGHT_WORLD = new THREE.Vector3()

export interface MutableWarmLightSource {
  x: number
  y: number
  z: number
  radiusM: number
  intensity01: number
}

export interface HeroSheetResolvedFrame {
  readonly res: HeroSheetClipResolution
  readonly triggeredClip: string | null
}

interface HeroSyncPlanInput {
  readonly player: WorldActorVisualState
  readonly dtSec: number
  readonly packId: string
  readonly heroUsesSheet: boolean
  readonly hasLastHeroCore: boolean
  readonly lastHeroCoreWx: number
  readonly lastHeroCoreWz: number
  readonly activeZoneId: string
  readonly overworldFishingActive: boolean
  readonly overworldFishingState: Ws3dOverworldFishingVisualState | null
  readonly activeIslandActivity: ActiveIslandActivitySnapshotMeta | null
  readonly stationShowcaseOverride: StationShowcaseHeroOverride | null
  readonly maiHoaThungPosts: readonly MaiHoaThungPost[]
  readonly targetVec: THREE.Vector3
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly heroActionTrigger: Ws3dHeroActionTriggerController
  readonly heroMountToggleEnabled: boolean
  readonly activeWeather?: string
  readonly nightFactor: number
  readonly heroQiBurstActive: boolean
  readonly suppressNightLantern?: boolean
  readonly sheetRenderer: Ws3dRig2dSheetRenderer
  readonly getMirrorQueuedTransitionClip: () => string | null
  readonly lastStationAnchorSpotId: string | null
  readonly prepareLegacyParams: (
    poseKey: string,
    heroIsMoving: boolean,
    lowHp: boolean,
    choreo: HeroChoreographyFrameResolution,
  ) => ReturnType<typeof resolveLegacyHeroActorParams>
}

interface HeroSyncPlanOutput {
  readonly heroIsMoving: boolean
  readonly poseKey: string
  readonly lowHp: boolean
  readonly choreo: HeroChoreographyFrameResolution
  readonly heldSpotId: string | null
  readonly sheetFrame: HeroSheetResolvedFrame | null
  readonly legacyParams: ReturnType<typeof resolveLegacyHeroActorParams> | null
  readonly effectiveFacing: CompassDirection
  readonly effectiveAimRad: number | null
  readonly heroYawRad: number
}

export function isHeroCombatEngageActive(
  player: WorldActorVisualState,
  enemies: readonly WorldActorVisualState[],
): boolean {
  if (player.inCombat || player.pose === 'attack' || player.pose === 'hurt') return true
  const clip = player.activeAnimClip ?? ''
  if (isHeroSheetCombatActionClip(clip) || isHeroSheetSpinClip(clip)) return true
  for (let i = 0; i < enemies.length; i += 1) {
    const e = enemies[i]!
    if (e.alive && (e.isSelectedTarget || e.hitFlashRemainingMs > 0 || e.pose === 'attack')) return true
  }
  return false
}

export function resolveHeroSheetMotionFlags(input: {
  readonly player: WorldActorVisualState
  readonly res: HeroSheetClipResolution
  readonly leapCompleted: boolean
  readonly leapActive: boolean
}): { readonly sheetClipName: string; readonly suppressBakedJumpLift: boolean; readonly isReverse: boolean; readonly coatHex: number; readonly coatStrength: number; readonly beastSpeciesId: string | null } {
  const { player, res, leapCompleted, leapActive } = input
  const sheetClipName = res.clipName === 'khinh_cong_leap' && leapCompleted ? 'jump_land' : res.clipName
  const suppressBakedJumpLift = (player.airborneHeightM ?? 0) > 0.01 || res.clipName === 'khinh_cong_descend' ||
    (res.clipName === 'khinh_cong_leap' && (leapActive || leapCompleted))
  const isReverse = Boolean(player.isBackpedaling) && (sheetClipName === 'walk' || sheetClipName === 'run')
  const mountVis = res.isMounted ? resolveHeroMountVisualConfig(player.mountTier, player.mountId) : null
  return {
    sheetClipName, suppressBakedJumpLift, isReverse,
    coatHex: mountVis?.coatHex ?? 0xffffff, coatStrength: mountVis?.coatStrength ?? 0,
    beastSpeciesId: mountVis?.beastSpeciesId ?? null,
  }
}

export function buildHeroSheetStepInput(input: {
  readonly packId: string
  readonly binding: ActorVisualBinding
  readonly player: WorldActorVisualState
  readonly flags: ReturnType<typeof resolveHeroSheetMotionFlags>
  readonly effectiveFacing: CompassDirection
  readonly effectiveAimRad: number | null
  readonly camYawRad: number
  readonly dtSec: number
  readonly heroVisible: boolean
  readonly occluded: boolean
  readonly dissolve: HeroDissolveFrameState | null
  readonly inCombat: boolean
  readonly warmLantern01: number
  readonly actionTiming: Partial<Rig2dSheetStepInput>
}): Rig2dSheetStepInput {
  const { flags } = input
  return {
    id: 'hero', packId: input.packId, binding: input.binding, pose: flags.sheetClipName,
    facing: input.effectiveFacing, aimAngleRad: input.effectiveAimRad, camYawRad: input.camYawRad, dtSec: input.dtSec,
    visible: input.heroVisible, occluded: input.occluded, enableXray: true, isHero: true, alive: input.player.alive,
    hitFlashRemainingMs: input.player.hitFlashRemainingMs, activeAnimClip: flags.sheetClipName,
    hurtAnimSeq: input.player.hurtAnimSeq, dissolve: input.dissolve, inCombat: input.inCombat,
    ...(input.warmLantern01 > 0.001 ? { warmLantern01: input.warmLantern01 } : {}),
    ...(flags.suppressBakedJumpLift ? { suppressBakedJumpLift: true } : {}),
    ...(flags.isReverse ? { reversePlayback: true } : {}),
    ...(flags.coatStrength > 0 ? { overlayCoatTintHex: flags.coatHex, overlayCoatTintStrength: flags.coatStrength } : {}),
    ...(flags.beastSpeciesId ? { mountOverlaySpeciesId: flags.beastSpeciesId } : {}),
    ...input.actionTiming,
  }
}

export function collectHeroWarmLightSources(
  includeHeroLantern: boolean,
  heroPos: THREE.Vector3,
  heroLantern: Ws3dHeroLanternLight,
  zoneWarmPointLights: readonly THREE.PointLight[],
  pool: MutableWarmLightSource[],
  outActive: Rig2dWarmLightSource[],
): void {
  let count = 0
  const push = (x: number, y: number, z: number, radiusM: number, intensity01: number): void => {
    let slot = pool[count]
    if (!slot) {
      slot = { x, y, z, radiusM, intensity01 }
      pool.push(slot)
    } else {
      slot.x = x; slot.y = y; slot.z = z; slot.radiusM = radiusM; slot.intensity01 = intensity01
    }
    outActive[count] = slot
    count += 1
  }
  const lanternLight = heroLantern.light
  if (includeHeroLantern && lanternLight.intensity > 0.05 && lanternLight.distance > 0.1) {
    push(
      heroPos.x + lanternLight.position.x,
      heroPos.y + lanternLight.position.y,
      heroPos.z + lanternLight.position.z,
      lanternLight.distance * 0.72,
      Math.min(1, Math.max(0.25, heroLantern.getWarmStrength01())),
    )
  }
  for (let i = 0; i < zoneWarmPointLights.length; i += 1) {
    const light = zoneWarmPointLights[i]!
    if (!light.visible || light.intensity <= 0.05 || light.distance <= 0.1) continue
    light.updateWorldMatrix(true, false)
    TMP_LIGHT_WORLD.setFromMatrixPosition(light.matrixWorld)
    push(TMP_LIGHT_WORLD.x, TMP_LIGHT_WORLD.y, TMP_LIGHT_WORLD.z, light.distance * 0.72, Math.min(1, light.intensity / 4.5))
  }
  outActive.length = count
}

function buildHeroSheetFrame(
  input: HeroSyncPlanInput,
  poseKey: string,
  heroIsMoving: boolean,
  lowHp: boolean,
  choreo: HeroChoreographyFrameResolution,
  kneelActive: boolean,
): { readonly heldSpotId: string | null; readonly sheetFrame: HeroSheetResolvedFrame } {
  const { player } = input
  const triggeredClip = input.heroActionTrigger.step(
    input.dtSec,
    !player.alive || player.isMoving || player.inCombat || player.isResting || Boolean(input.overworldFishingState?.active),
    heroIsMoving && !player.isMoving,
  )
  const choreoClipArg = !triggeredClip && kneelActive ? 'kneel_pray' : choreo.clipOverride
  const resolveSheet = (spotId: string | null): HeroSheetClipResolution => resolveHeroMortalSheetClip({
    player, poseKey, heroIsMoving, lowHpInjured: lowHp, choreoClipOverride: choreoClipArg,
    fishingState: input.overworldFishingState, activeStationSpotId: spotId,
    mountToggleEnabled: kneelActive ? false : input.heroMountToggleEnabled, activeWeather: input.activeWeather,
    nightFactor: input.nightFactor, qiBurstActive: input.heroQiBurstActive, triggeredActionClip: triggeredClip,
    suppressNightLantern: input.suppressNightLantern,
  })
  const previewRes = resolveSheet(choreo.activeStationSpotId)
  const queuedClip = input.sheetRenderer.getActorQueuedTransitionClip('hero') ??
    input.sheetRenderer.previewActorQueuedTransitionClip('hero', input.packId, previewRes.clipName, Boolean(player.inCombat))
  const heldSpotId = resolveHeldStationAnchorSpotId({
    activeSpotId: choreo.activeStationSpotId, lastSpotId: input.lastStationAnchorSpotId,
    queuedTransitionClip: queuedClip, poseKey, heroIsMoving,
    inCombat: Boolean(player.inCombat), fishingActive: input.overworldFishingActive, hasMaiHoaStep: Boolean(choreo.maiHoaStep),
  })
  const res = heldSpotId === choreo.activeStationSpotId ? previewRes : resolveSheet(heldSpotId)
  return { heldSpotId, sheetFrame: { res, triggeredClip } }
}

export function resolveHeroSyncFramePlan(input: HeroSyncPlanInput): HeroSyncPlanOutput {
  const { player } = input
  const coreMoved = input.hasLastHeroCore ? Math.hypot(player.x - input.lastHeroCoreWx, player.y - input.lastHeroCoreWz) : 0
  const heroIsMoving = player.isMoving || (coreMoved > 0.25 && player.pose !== 'attack' && !player.isResting)
  const poseKey = normalizePoseKey(player.pose, player.isResting)
  const choreo = resolveHeroStationChoreographyFrame({
    player, poseKey, heroIsMoving, fishingActive: input.overworldFishingActive, fishingState: input.overworldFishingState,
    activeIslandActivity: input.activeIslandActivity, stationShowcase: input.stationShowcaseOverride,
    maiHoaPosts: input.maiHoaThungPosts, anchorWx: input.targetVec.x, anchorGroundY: input.targetVec.y, anchorWz: input.targetVec.z,
    zoneId: input.activeZoneId, groundHeightFn: input.groundHeightFn,
  })
  const lowHp = isHeroLowHpInjured(player.hp, player.maxHp, player.alive)
  const kneelAnchor = getKyNgoKneelRitualAnchor(input.activeZoneId)
  let heldSpotId: string | null
  let sheetFrame: HeroSheetResolvedFrame | null = null
  let legacyParams: ReturnType<typeof resolveLegacyHeroActorParams> | null = null
  if (input.heroUsesSheet) {
    const built = buildHeroSheetFrame(input, poseKey, heroIsMoving, lowHp, choreo, Boolean(kneelAnchor))
    heldSpotId = built.heldSpotId; sheetFrame = built.sheetFrame
  } else {
    legacyParams = input.prepareLegacyParams(poseKey, heroIsMoving, lowHp, choreo)
    heldSpotId = resolveHeldStationAnchorSpotId({
      activeSpotId: choreo.activeStationSpotId, lastSpotId: input.lastStationAnchorSpotId,
      queuedTransitionClip: input.getMirrorQueuedTransitionClip(), poseKey, heroIsMoving,
      inCombat: Boolean(player.inCombat), fishingActive: input.overworldFishingActive, hasMaiHoaStep: Boolean(choreo.maiHoaStep),
    })
  }
  const useHeldFacing = !choreo.activeStationSpotId && Boolean(heldSpotId)
  const effectiveFacing = kneelAnchor?.facing ?? (useHeldFacing ? resolveSpotFacing(heldSpotId) : null) ?? choreo.effectiveFacing
  const effectiveAimRad = kneelAnchor || useHeldFacing ? null : choreo.effectiveAimRad
  return {
    heroIsMoving, poseKey, lowHp, choreo, heldSpotId, sheetFrame, legacyParams, effectiveFacing, effectiveAimRad,
    heroYawRad: resolveActorWorldYawRad(effectiveFacing, effectiveAimRad),
  }
}

export function stepHeroAfterimageEntries(
  entries: { readonly handle: { update: (dt: number, opacity: number) => void; dispose: () => void }; ageSec: number; readonly maxAgeSec: number }[],
  dtSec: number,
): void {
  const safeDt = Math.max(0, dtSec)
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i]
    if (!entry) continue
    entry.ageSec += safeDt
    if (entry.ageSec >= entry.maxAgeSec) { entry.handle.dispose(); entries.splice(i, 1); continue }
    entry.handle.update(dtSec, 0.52 * (1 - entry.ageSec / entry.maxAgeSec))
  }
}

export function stepHeroFallbackSprite(input: {
  readonly assetCache: Ws3dAssetCache
  readonly hero: ActorVisualBinding
  readonly heroBodySpriteRef: { readonly texture: { key: string } }
  readonly poseKey: string
  readonly facing: CompassDirection
  readonly elapsedSec: number
  readonly hitFlashRemainingMs: number
  readonly alive: boolean
  readonly heroVisible: boolean
  readonly occluded: boolean
  readonly isDisposed: () => boolean
}): void {
  const syncSprite = (): void => {
    (input.heroBodySpriteRef.texture as { key: string }).key = input.hero.lastSheetKey
    applyFallbackSpriteVisuals(input.hero, input.heroVisible, true, input.hitFlashRemainingMs, input.alive)
    const silVis = input.heroVisible && input.occluded && Boolean(input.hero.spriteMat.map)
    input.hero.silhouetteMesh.visible = silVis
    input.hero.silhouetteMesh.matrixAutoUpdate = silVis
    input.hero.silhouetteMesh.matrixWorldAutoUpdate = silVis
  }
  stepActorSpriteSheet(input.assetCache, input.hero, input.poseKey, input.facing, input.elapsedSec, input.isDisposed, syncSprite)
  syncSprite()
}

function computeHeroRestRingRampStep(input: {
  readonly activeHeroClip: string | undefined
  readonly heroVisible: boolean
  readonly alive: boolean
  readonly isResting: boolean
  readonly hasHeartMethodAura: boolean
  readonly dtSec: number
  readonly currentRamp01: number
  readonly elapsedSec: number
  readonly heroRestRing: THREE.Mesh
  readonly heroRestMat: THREE.MeshBasicMaterial
}): number {
  const { activeHeroClip } = input
  let targetRamp = 0
  if (input.heroVisible && input.alive) {
    targetRamp = activeHeroClip
      ? (activeHeroClip === 'rest' || activeHeroClip === 'drill_noi_cong' || activeHeroClip === 'rest_enter' ? 1 : 0)
      : (input.isResting ? 1 : 0)
  }
  const dt = Math.max(0, input.dtSec)
  const step = activeHeroClip === 'rest_enter' || activeHeroClip === 'rest_exit'
    ? Math.min(1, Math.max(0.05, dt * 3.2))
    : activeHeroClip === 'rest' || activeHeroClip === 'drill_noi_cong'
      ? Math.min(1, Math.max(0.15, dt * 8.0))
      : 1
  let nextRamp = input.currentRamp01 + (targetRamp - input.currentRamp01) * step
  if (nextRamp < 0.008 && targetRamp === 0) nextRamp = 0
  // Meditation foot circle disabled per art direction; ramp01 drives ambient qi motes only.
  input.heroRestRing.visible = false
  input.heroRestRing.matrixAutoUpdate = false
  input.heroRestRing.matrixWorldAutoUpdate = false
  input.heroRestMat.opacity = 0
  return nextRamp
}

export function syncHeroPostRigEffects(input: {
  readonly player: WorldActorVisualState
  readonly dtSec: number
  readonly elapsedSec: number
  readonly yawAngle: number
  readonly heroVisible: boolean
  readonly rig2dActive: boolean
  readonly heroUsesSheet: boolean
  readonly heroYawRad: number
  readonly packId: string
  readonly nightFactor: number
  readonly dayNight: Ws3dDayNightState | undefined
  readonly weaponAuraTex: THREE.Texture | null
  readonly heroRestRingRamp01: number
  readonly floatingSwordHalo: Ws3dFloatingSwordHalo
  readonly weaponAura: { update: (dt: number, g: THREE.Vector3, t: THREE.Vector3, y: number, active: boolean, kind: WorldActorVisualState['weaponAuraKind'], tex: THREE.Texture | null) => void }
  readonly spectralPhapTuong: ReturnType<typeof createSpectralPhapTuongOverlay>
  readonly rig2dPool: Ws3dRig2dPool
  readonly sheetRenderer: Ws3dRig2dSheetRenderer
  readonly rig2dStore: Ws3dRig2dAssetStore
  readonly heroRestRing: THREE.Mesh
  readonly heroRestMat: THREE.MeshBasicMaterial
  readonly meditationParticles?: Ws3dHeroMeditationParticles
  readonly hero: ActorVisualBinding
  readonly heroLoadedPackRef: { packId: string }
  readonly showHeroOverheadLabel?: boolean
}): number {
  const { player, heroVisible, rig2dActive, heroUsesSheet } = input
  input.floatingSwordHalo.update({ dtSec: input.dtSec, active: heroVisible && player.alive && player.stanceVisualMode === 'floating_back_swords', swordCount: player.floatingSwordCount, heroYawRad: input.heroYawRad })
  const hasSheetBlade = heroUsesSheet && rig2dActive && heroVisible && Boolean(player.weaponAuraKind)
    && input.sheetRenderer.sampleSockets('hero', TMP_PELVIS, TMP_GUARD, TMP_TIP, TMP_PELVIS)
    && TMP_GUARD.distanceToSquared(TMP_TIP) > 1e-4
  const hasBlade = hasSheetBlade || (!heroUsesSheet && rig2dActive && heroVisible && input.rig2dPool.getHeroBladeSpanWorld(TMP_GUARD, TMP_TIP))
  input.weaponAura.update(input.dtSec, TMP_GUARD, TMP_TIP, input.yawAngle, hasBlade, player.weaponAuraKind, input.weaponAuraTex)
  const spectralActive = !heroUsesSheet && heroVisible && player.alive && (player.activeTransformBuffRemainingSec ?? 0) > 0
  const spectralTex = input.rig2dPool.setHeroSpectralActive(spectralActive)
  input.rig2dPool.getHeroPelvisOffset(TMP_PELVIS)
  const heroBundle = input.rig2dStore.getActorSync(input.packId)
  input.spectralPhapTuong.update(
    input.dtSec, spectralActive && rig2dActive, spectralTex, input.yawAngle, TMP_PELVIS, input.nightFactor,
    heroBundle?.def.resPx ?? heroBundle?.manifest.resPx, heroBundle?.def.spanM ?? heroBundle?.manifest.spanM, heroBundle?.def.camCenterY ?? heroBundle?.manifest.camCenterY,
  )
  const activeHeroClip = rig2dActive
    ? (heroUsesSheet ? input.sheetRenderer.getSlotDiagnostic('hero')?.clipName : input.rig2dPool.getSlotDiagnostic('hero')?.clipName)
    : undefined
  const nextRamp = computeHeroRestRingRampStep({
    activeHeroClip, heroVisible, alive: player.alive, isResting: Boolean(player.isResting),
    hasHeartMethodAura: Boolean(player.heartMethodAura?.scrollId), dtSec: input.dtSec,
    currentRamp01: input.heroRestRingRamp01, elapsedSec: input.elapsedSec, heroRestRing: input.heroRestRing, heroRestMat: input.heroRestMat,
  })
  input.meditationParticles?.update({
    elapsedSec: input.elapsedSec,
    ramp01: nextRamp,
    heroVisible,
    scrollId: player.heartMethodAura?.scrollId ?? null,
  })
  const labelSig = `${player.displayName}:${player.element ?? 'physical'}`
  if (labelSig !== input.hero.lastLabelSig) {
    input.hero.lastLabelSig = labelSig
    paintPlayerLabel(input.hero.labelCanvas, input.hero.labelTex, player)
  }
  input.hero.labelMesh.visible = heroVisible && Boolean(input.showHeroOverheadLabel)
  input.heroLoadedPackRef.packId = input.hero.loadedPackId ?? input.packId
  return nextRamp
}
