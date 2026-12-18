// WorldCombatRuntime integration helper for Wave 6F Ky Ngo #8C (Sat Tran Hut Khi).
// Connects BacMinhSatTranController to WorldProjectileSystem, EntityVitalsSystem,
// WorldCombatRuntime.tryAvoidIncomingThreat, and scripted defeat bypassing Ward & Quy Tuc Phuc Sinh.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSlice } from '../contracts/saveSlices'
import type { BacMinhSatTranVisualState, SkillVfxEvent } from '../contracts/worldRuntime'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldPoint } from '../foundation/spatial25d'
import {
  BAC_MINH_SAT_TRAN_BOLT_SKILL_ID,
  BAC_MINH_SAT_TRAN_DEFEAT_REASON_KEY,
  BAC_MINH_SAT_TRAN_DEFEAT_SOURCE_ID,
  BAC_MINH_SAT_TRAN_OWNER_ID,
  BacMinhSatTranController,
  type SatTranBeamDetonation,
  type SatTranRingDetonation,
  type SatTranSettlementEvent,
  type SatTranStartInput,
} from '../ky-ngo/BacMinhSatTranController'
import {
  isPointWithinWorldCorridorPx46,
  px46ToMeters,
  worldGroundDistanceMeters,
} from './spatial/worldCombatMeters'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import type { ActiveWorldProjectile, WorldProjectileSystem } from './WorldProjectileSystem'

export interface WorldCombatSatTranState {
  readonly controller: BacMinhSatTranController
  pendingSettlement: SatTranSettlementEvent | null
  dodgedCount: number
}

export function createWorldCombatSatTranState(): WorldCombatSatTranState {
  return {
    controller: new BacMinhSatTranController(),
    pendingSettlement: null,
    dodgedCount: 0,
  }
}

export function startWorldCombatSatTran(
  state: WorldCombatSatTranState,
  input: SatTranStartInput,
  projectiles: WorldProjectileSystem,
): void {
  clearSatTranProjectiles(projectiles, input.center ?? state.controller.getArenaCenter())
  state.pendingSettlement = null
  state.dodgedCount = 0
  state.controller.start(input)
}

export function resetWorldCombatSatTran(
  state: WorldCombatSatTranState,
  projectiles?: WorldProjectileSystem,
): void {
  if (projectiles) {
    clearSatTranProjectiles(projectiles, state.controller.getArenaCenter())
  }
  state.controller.reset()
  state.pendingSettlement = null
  state.dodgedCount = 0
}

export function consumeWorldCombatSatTranSettlement(
  state: WorldCombatSatTranState,
): SatTranSettlementEvent | null {
  const out = state.pendingSettlement
  state.pendingSettlement = null
  return out
}

export function buildSatTranVisualSnapshot(
  state: WorldCombatSatTranState,
): BacMinhSatTranVisualState | undefined {
  return state.controller.getVisualState()
}

function clearSatTranProjectiles(projectiles: WorldProjectileSystem, center: WorldPoint): void {
  projectiles.destroyHostileProjectilesInCircle({
    center,
    radiusPx: 1400,
    playerId: 'player',
  })
}

function emitSatTranBurstVfx(input: {
  readonly burstKind: 'ky_ngo_sonic_shatter' | 'ky_ngo_qi_channel'
  readonly pos: WorldPoint
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const seq = input.nextSeq()
  const isShatter = input.burstKind === 'ky_ngo_sonic_shatter'
  input.pushVfx({
    id: `sat_tran_vfx_${input.burstKind}_${seq}`,
    seq,
    kind: isShatter ? 'skill_burst' : 'heal_pulse',
    burstKind: input.burstKind,
    vfxPackId: null,
    x: input.pos.x,
    y: input.pos.y,
    rotationRad: 0,
    radiusPx: isShatter ? 132 : 168,
    worldScale: 1,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: isShatter ? 'fire' : 'water',
    delayMs: 0,
    ttlMs: isShatter ? 880 : 1200,
    vfx3d: {
      presetId: input.burstKind,
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_util_radial_glow',
      elementPalette: isShatter ? 'fire' : 'water',
      hdrIntensity: isShatter ? 1.95 : 1.75,
      lightRadiusM: 4.8,
      lightColorHex: isShatter ? '#4f46e5' : '#e0e7ff',
      accentColorHex: isShatter ? '#f43f5e' : '#818cf8',
      hitstopMs: isShatter ? 32 : 0,
      cameraShakePx: isShatter ? 7 : 4,
      groundConform: true,
    },
  })
}

function triggerSatTranLethalImpact(input: {
  readonly state: WorldCombatSatTranState
  readonly player: PlayerActorState
  readonly projectiles: WorldProjectileSystem
  readonly combatSlice: CombatSlice
  readonly nowMs: number
  readonly triggerScriptedDefeat: (sourceId: string, reasonKey: string, nowMs: number, combatSlice?: CombatSlice) => boolean
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
}): void {
  const center = input.state.controller.getArenaCenter()
  emitSatTranBurstVfx({
    burstKind: 'ky_ngo_sonic_shatter',
    pos: input.player.position,
    nextSeq: input.nextSeq,
    pushVfx: input.pushVfx,
  })
  input.pushAudio('bighurt', 'combat', 'play_sfx', input.nowMs, input.player.position)
  // Unblockable raw lethal impact bypassing HU_DUN Ward & Quy Tuc Phuc Sinh via triggerScriptedDefeat.
  input.triggerScriptedDefeat(
    BAC_MINH_SAT_TRAN_DEFEAT_SOURCE_ID,
    BAC_MINH_SAT_TRAN_DEFEAT_REASON_KEY,
    input.nowMs,
    input.combatSlice,
  )
  clearSatTranProjectiles(input.projectiles, center)
  const settled = input.state.controller.forceFail('lethal_impact', input.nowMs)
  if (settled) input.state.pendingSettlement = settled
}

export function handleSatTranHostileProjectileHit(input: {
  readonly state: WorldCombatSatTranState
  readonly proj: ActiveWorldProjectile
  readonly player: PlayerActorState
  readonly projectiles: WorldProjectileSystem
  readonly combatSlice: CombatSlice
  readonly nowMs: number
  readonly tryAvoidIncomingThreat: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
  readonly triggerScriptedDefeat: (sourceId: string, reasonKey: string, nowMs: number, combatSlice?: CombatSlice) => boolean
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
}): 'passed_through' | 'consumed' | null {
  if (input.proj.ownerId !== BAC_MINH_SAT_TRAN_OWNER_ID) return null
  if (!input.state.controller.isActive() || !input.player.combatEntity.alive) return 'consumed'

  const avoided = input.tryAvoidIncomingThreat(
    {
      kind: 'projectile',
      origin: { x: input.proj.x, y: input.proj.y },
      dirWx: input.proj.dirWx,
      dirWz: input.proj.dirWz,
      radiusPx: input.proj.radiusPx,
      maxRangePx: input.proj.maxRangePx,
    },
    false,
  )
  if (avoided) {
    input.state.dodgedCount += 1
    return 'passed_through'
  }

  triggerSatTranLethalImpact(input)
  return 'consumed'
}

function resolveSatTranBeamDetonations(
  input: StepSatTranInput,
  beams: readonly SatTranBeamDetonation[],
  center: WorldPoint,
): boolean {
  for (const beam of beams) {
    input.pushAudio('burst', 'combat', 'play_sfx', input.nowMs, center)
    if (!input.player.combatEntity.alive) return true
    const hitCorridor = isPointWithinWorldCorridorPx46({
      origin: beam.origin,
      target: input.player.position,
      aimAngleRad: beam.aimAngleRad,
      lengthPx46: beam.lengthPx,
      halfWidthM: beam.halfWidthM,
      bodyRadiusPx46: input.player.bodyRadiusPx,
      zonePxPerMeter: input.zonePxPerMeter,
    })
    if (!hitCorridor || (input.player.iFrameRemainingSec ?? 0) > 0) continue
    const avoided = input.tryAvoidIncomingThreat(
      { kind: 'line_corridor', origin: beam.origin, aimAngleRad: beam.aimAngleRad, lengthPx: beam.lengthPx, halfWidthM: beam.halfWidthM },
      beam.isGroundHazard,
    )
    if (avoided) {
      input.state.dodgedCount += 1
      continue
    }
    triggerSatTranLethalImpact(input)
    return true
  }
  return false
}

function resolveSatTranRingDetonations(
  input: StepSatTranInput,
  rings: readonly SatTranRingDetonation[],
  center: WorldPoint,
): void {
  const bodyM = px46ToMeters(input.player.bodyRadiusPx)
  for (const ring of rings) {
    input.pushAudio('burst', 'combat', 'play_sfx', input.nowMs, center)
    if (!input.player.combatEntity.alive) return
    const distM = worldGroundDistanceMeters(ring.origin, input.player.position, input.zonePxPerMeter)
    const insideRing = distM <= ring.outerRadiusM + bodyM && distM >= Math.max(0, ring.innerRadiusM - bodyM)
    if (!insideRing || (input.player.iFrameRemainingSec ?? 0) > 0) continue
    const avoided = input.tryAvoidIncomingThreat(
      { kind: 'ring', origin: ring.origin, radiusPx: ring.radiusPx, innerRadiusPx: ring.innerRadiusPx },
      ring.isGroundHazard,
    )
    if (avoided) {
      input.state.dodgedCount += 1
      continue
    }
    triggerSatTranLethalImpact(input)
    return
  }
}

interface StepSatTranInput {
  readonly state: WorldCombatSatTranState
  readonly dtSeconds: number
  readonly currentZoneId: string
  readonly zonePxPerMeter?: number
  readonly player: PlayerActorState
  readonly vitals: EntityVitalsSystem
  readonly projectiles: WorldProjectileSystem
  readonly combatSlice: CombatSlice
  readonly nowMs: number
  readonly tryAvoidIncomingThreat: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
  readonly triggerScriptedDefeat: (sourceId: string, reasonKey: string, nowMs: number, combatSlice?: CombatSlice) => boolean
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
}

export function stepWorldCombatSatTran(input: StepSatTranInput): void {
  const { state, player, projectiles } = input
  if (!state.controller.isActive()) return

  const center = state.controller.getArenaCenter()
  const res = state.controller.step({
    dtSeconds: input.dtSeconds,
    currentZoneId: input.currentZoneId,
    playerPos: player.position,
    playerAlive: player.combatEntity.alive && player.combatEntity.currentHp > 0,
    zonePxPerMeter: input.zonePxPerMeter,
    nowMs: input.nowMs,
  })

  if (res.settlement) {
    clearSatTranProjectiles(projectiles, center)
    state.pendingSettlement = res.settlement
    if (res.settlement.result === 'victory') {
      emitSatTranBurstVfx({ burstKind: 'ky_ngo_qi_channel', pos: center, nextSeq: input.nextSeq, pushVfx: input.pushVfx })
      input.pushAudio('explode', 'combat', 'play_sfx', input.nowMs, center)
      input.pushAudio('sfx_boss_defeat_gong', 'combat', 'play_sfx', input.nowMs, center)
    }
    return
  }

  // Chamber Qi-Vortex continuous drain (-2.5% maxMp/sec) strictly via sole vitals writer EntityVitalsSystem.
  if (res.qiVortexDrainFraction > 0 && player.combatEntity.alive) {
    const drainMp = player.combatEntity.maxMp * res.qiVortexDrainFraction
    if (drainMp > 0) input.vitals.spendMp(player.combatEntity, drainMp, 'kn_08c_sat_tran_vortex')
  }

  const lethalBaseDamage = Math.max(1, Math.round(player.combatEntity.maxHp * 1.5))
  for (const bolt of res.boltSpawns) {
    projectiles.spawnHostileProjectile({
      ownerId: BAC_MINH_SAT_TRAN_OWNER_ID,
      origin: bolt.origin,
      aimAngleRad: bolt.aimAngleRad,
      speedPxPerSec: bolt.speedPxPerSec,
      radiusPx: bolt.radiusPx,
      maxRangePx: bolt.maxRangePx,
      stopsAtObstacle: false,
      element: 'water',
      baseDamage: lethalBaseDamage,
      skillId: BAC_MINH_SAT_TRAN_BOLT_SKILL_ID,
      zonePxPerMeter: input.zonePxPerMeter,
    })
  }
  if (res.boltSpawns.length > 0 && res.boltSpawns[0]!.pillarIndex % 2 === 0) {
    input.pushAudio('burst', 'combat', 'play_sfx', input.nowMs, res.boltSpawns[0]!.origin)
  }
  if (res.beamTelegraphStarted || res.ringTelegraphStarted) {
    input.pushAudio('sfx_boss_telegraph_crimson', 'combat', 'play_sfx', input.nowMs, center)
  }
  if (resolveSatTranBeamDetonations(input, res.beamDetonations, center)) return
  resolveSatTranRingDetonations(input, res.ringDetonations, center)
}
