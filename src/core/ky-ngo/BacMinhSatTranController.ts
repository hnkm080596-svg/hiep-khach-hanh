// Pure 60Hz physics controller for Wave 6F Ky Ngo #8C (Sat Tran Hut Khi) inside Thach That Bac Minh.
// Generates three interleaved non-ground lethal threat streams and continuous chamber qi-vortex drain
// strictly from spatial geometry and arena containment rules, with zero skill-ownership checks.

import type {
  BacMinhSatTranBeamVisualState,
  BacMinhSatTranRingVisualState,
  BacMinhSatTranVisualState,
} from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import {
  metersToPx46,
  worldDirToLogicalAngleRad,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from '../world-combat/spatial/worldCombatMeters'

const BAC_MINH_SAT_TRAN_ZONE_ID = 'dong_phu_vo_luong_son' as const
export const BAC_MINH_SAT_TRAN_TAG = 'sat_tran_8c' as const
export const BAC_MINH_SAT_TRAN_OWNER_ID = 'sat_tran_8c' as const
export const BAC_MINH_SAT_TRAN_BOLT_SKILL_ID = 'sat_tran_8c_spiral_bolt' as const
export const BAC_MINH_SAT_TRAN_DEFEAT_SOURCE_ID = 'kn_08c_sat_tran' as const
export const BAC_MINH_SAT_TRAN_DEFEAT_REASON_KEY = 'kyNgo.defeatReasons.satTranLethal' as const

// Exact core projection of BacMinh_CentralPedestal at world (0.0, -23.0) in dong_phu_vo_luong_son.
export const BAC_MINH_CHAMBER_CENTER: Readonly<WorldPoint> = { x: 1932, y: 656 }
export const BAC_MINH_EMITTER_RADIUS_M = 7.0
const BAC_MINH_BOLT_SPAWN_RADIUS_M = 6.65
const BAC_MINH_CONTAINMENT_RADIUS_M = 6.2
const BAC_MINH_TRIAL_DURATION_SEC = 20.0
const BAC_MINH_QI_VORTEX_DRAIN_FRAC_PER_SEC = 0.025

const PILLAR_COUNT = 8
const BOLT_INTERVAL_SEC = 0.38
const BOLT_SPEED_PX = 280
const BOLT_RADIUS_PX = 9
const BOLT_MAX_RANGE_PX = 420
const MAX_DIRECT_PILLAR_DIST_M = 8.4

const BEAM_INTERVAL_SEC = 1.6
const BEAM_INITIAL_DELAY_SEC = 0.4
const BEAM_TELEGRAPH_SEC = 0.42
const BEAM_DISCHARGE_HOLD_SEC = 0.72
const BEAM_HALF_WIDTH_M = 0.19
const BEAM_LENGTH_PX = Math.round(metersToPx46(13.6))

const RING_INTERVAL_SEC = 1.6
const RING_INITIAL_DELAY_SEC = 0.85
const RING_TELEGRAPH_SEC = 0.42
const RING_DISCHARGE_HOLD_SEC = 0.85
const RING_THICKNESS_M = 0.28

export interface SatTranSpiralBoltSpawn {
  readonly origin: WorldPoint
  readonly aimAngleRad: number
  readonly speedPxPerSec: number
  readonly radiusPx: number
  readonly maxRangePx: number
  readonly pillarIndex: number
}

export interface SatTranBeamDetonation {
  readonly id: string
  readonly origin: WorldPoint
  readonly aimAngleRad: number
  readonly lengthPx: number
  readonly halfWidthM: number
  readonly isGroundHazard: false
}

export interface SatTranRingDetonation {
  readonly id: string
  readonly origin: WorldPoint
  readonly innerRadiusM: number
  readonly outerRadiusM: number
  readonly innerRadiusPx: number
  readonly radiusPx: number
  readonly isGroundHazard: false
}

export interface SatTranStartInput {
  readonly spawnId: string
  readonly choiceId: string
  readonly zoneId?: string
  readonly center?: WorldPoint
  readonly nowMs: number
}

export interface SatTranSettlementEvent {
  readonly spawnId: string
  readonly choiceId: string
  readonly result: 'victory' | 'defeat' | 'fled'
  readonly reason: 'survived_full_duration' | 'lethal_impact' | 'left_arena' | 'zone_changed' | 'player_dead'
  readonly elapsedSec: number
  readonly settledAtMs: number
}

export interface SatTranStepOutput {
  readonly active: boolean
  readonly qiVortexDrainFraction: number
  readonly boltSpawns: readonly SatTranSpiralBoltSpawn[]
  readonly beamTelegraphStarted: boolean
  readonly ringTelegraphStarted: boolean
  readonly beamDetonations: readonly SatTranBeamDetonation[]
  readonly ringDetonations: readonly SatTranRingDetonation[]
  readonly settlement: SatTranSettlementEvent | null
}

interface InternalBeamEntry {
  readonly id: string
  readonly origin: WorldPoint
  readonly aimAngleRad: number
  readonly lengthPx: number
  readonly halfWidthM: number
  elapsedSec: number
  detonated: boolean
}

interface InternalRingEntry {
  readonly id: string
  readonly innerRadiusM: number
  readonly outerRadiusM: number
  elapsedSec: number
  detonated: boolean
}

function resolvePillarUnitDir(pillarIndex: number): { readonly dirWx: number; readonly dirWz: number } {
  const rad = ((22.5 + (pillarIndex % PILLAR_COUNT) * 45.0) * Math.PI) / 180
  return { dirWx: Math.cos(rad), dirWz: Math.sin(rad) }
}

function resolvePillarCorePoint(
  center: WorldPoint,
  pillarIndex: number,
  radiusM: number,
  zonePxPerMeter?: number,
): WorldPoint {
  const dir = resolvePillarUnitDir(pillarIndex)
  const delta = worldDirToLogicalDeltaPx(dir.dirWx, dir.dirWz, radiusM, zonePxPerMeter)
  return { x: center.x + delta.dxPx, y: center.y + delta.dyPx }
}

function selectReachableSpiralPillar(
  center: WorldPoint,
  playerPos: WorldPoint,
  cursor: number,
  zonePxPerMeter?: number,
): number {
  for (let step = 0; step < PILLAR_COUNT; step += 1) {
    const idx = (cursor + step) % PILLAR_COUNT
    const pt = resolvePillarCorePoint(center, idx, BAC_MINH_BOLT_SPAWN_RADIUS_M, zonePxPerMeter)
    if (worldGroundDistanceMeters(pt, playerPos, zonePxPerMeter) <= MAX_DIRECT_PILLAR_DIST_M) {
      return idx
    }
  }
  return cursor % PILLAR_COUNT
}

function buildSpiralBoltForPillar(
  center: WorldPoint,
  playerPos: WorldPoint,
  pillarIndex: number,
  angleOffsetRad: number,
  zonePxPerMeter?: number,
): SatTranSpiralBoltSpawn {
  const origin = resolvePillarCorePoint(center, pillarIndex, BAC_MINH_BOLT_SPAWN_RADIUS_M, zonePxPerMeter)
  const delta = worldGroundDeltaMeters(playerPos.x - origin.x, playerPos.y - origin.y, zonePxPerMeter)
  const baseWorldAngle = Math.atan2(delta.dwz, delta.dwx) + angleOffsetRad
  const aimAngleRad = worldDirToLogicalAngleRad(Math.cos(baseWorldAngle), Math.sin(baseWorldAngle))
  return {
    origin,
    aimAngleRad,
    speedPxPerSec: BOLT_SPEED_PX,
    radiusPx: BOLT_RADIUS_PX,
    maxRangePx: BOLT_MAX_RANGE_PX,
    pillarIndex,
  }
}

export class BacMinhSatTranController {
  private active = false
  private spawnId = ''
  private choiceId = ''
  private zoneId: string = BAC_MINH_SAT_TRAN_ZONE_ID
  private center: WorldPoint = { ...BAC_MINH_CHAMBER_CENTER }
  private elapsedSec = 0
  private boltAccumSec = 0
  private beamCooldownSec = BEAM_INITIAL_DELAY_SEC
  private ringCooldownSec = RING_INITIAL_DELAY_SEC
  private boltWaveSeq = 0
  private beamSeq = 0
  private ringSeq = 0
  private shatterBurstSeq = 0
  private beams: InternalBeamEntry[] = []
  private rings: InternalRingEntry[] = []

  public isActive(): boolean {
    return this.active
  }

  public getSpawnId(): string {
    return this.spawnId
  }

  public getChoiceId(): string {
    return this.choiceId
  }

  public getZoneId(): string {
    return this.zoneId
  }

  public getArenaCenter(): WorldPoint {
    return { x: this.center.x, y: this.center.y }
  }

  public getElapsedSec(): number {
    return this.elapsedSec
  }

  public start(input: SatTranStartInput): void {
    this.active = true
    this.spawnId = input.spawnId
    this.choiceId = input.choiceId
    this.zoneId = input.zoneId ?? BAC_MINH_SAT_TRAN_ZONE_ID
    this.center = input.center ? { x: input.center.x, y: input.center.y } : { ...BAC_MINH_CHAMBER_CENTER }
    this.elapsedSec = 0
    // Fire first spiral wave immediately on tick 1 so the chamber comes alive without delay.
    this.boltAccumSec = BOLT_INTERVAL_SEC
    this.beamCooldownSec = BEAM_INITIAL_DELAY_SEC
    this.ringCooldownSec = RING_INITIAL_DELAY_SEC
    this.boltWaveSeq = 0
    this.beamSeq = 0
    this.ringSeq = 0
    this.beams = []
    this.rings = []
  }

  public reset(): void {
    this.active = false
    this.spawnId = ''
    this.choiceId = ''
    this.elapsedSec = 0
    this.boltAccumSec = 0
    this.beamCooldownSec = BEAM_INITIAL_DELAY_SEC
    this.ringCooldownSec = RING_INITIAL_DELAY_SEC
    this.beams = []
    this.rings = []
  }

  public forceFail(
    reason: 'lethal_impact' | 'left_arena' | 'zone_changed' | 'player_dead',
    nowMs: number,
  ): SatTranSettlementEvent | null {
    if (!this.active) return null
    const result = reason === 'left_arena' || reason === 'zone_changed' ? 'fled' : 'defeat'
    return this.conclude(result, reason, nowMs)
  }

  public step(input: {
    readonly dtSeconds: number
    readonly currentZoneId: string
    readonly playerPos: WorldPoint
    readonly playerAlive: boolean
    readonly zonePxPerMeter?: number
    readonly nowMs: number
  }): SatTranStepOutput {
    if (!this.active || input.dtSeconds <= 0) {
      return this.emptyOutput(null)
    }
    if (!input.playerAlive) {
      return this.emptyOutput(this.conclude('defeat', 'player_dead', input.nowMs))
    }
    if (input.currentZoneId !== this.zoneId) {
      return this.emptyOutput(this.conclude('fled', 'zone_changed', input.nowMs))
    }
    const distFromCenterM = worldGroundDistanceMeters(this.center, input.playerPos, input.zonePxPerMeter)
    if (distFromCenterM > BAC_MINH_CONTAINMENT_RADIUS_M) {
      return this.emptyOutput(this.conclude('fled', 'left_arena', input.nowMs))
    }

    this.elapsedSec += input.dtSeconds
    if (this.elapsedSec + 1e-6 >= BAC_MINH_TRIAL_DURATION_SEC) {
      this.shatterBurstSeq += 1
      return this.emptyOutput(this.conclude('victory', 'survived_full_duration', input.nowMs))
    }

    const boltSpawns = this.stepSpiralBolts(input.dtSeconds, input.playerPos, input.zonePxPerMeter)
    const beamRes = this.stepBeamCorridors(input.dtSeconds, input.playerPos, input.zonePxPerMeter)
    const ringRes = this.stepShockwaveRings(input.dtSeconds, distFromCenterM)

    return {
      active: true,
      qiVortexDrainFraction: BAC_MINH_QI_VORTEX_DRAIN_FRAC_PER_SEC * input.dtSeconds,
      boltSpawns,
      beamTelegraphStarted: beamRes.started,
      ringTelegraphStarted: ringRes.started,
      beamDetonations: beamRes.detonations,
      ringDetonations: ringRes.detonations,
      settlement: null,
    }
  }

  public getVisualState(): BacMinhSatTranVisualState | undefined {
    if (!this.active && this.shatterBurstSeq === 0) return undefined
    const beams: BacMinhSatTranBeamVisualState[] = this.beams.map((b) => ({
      id: b.id,
      originX: Math.round(b.origin.x * 100) / 100,
      originY: Math.round(b.origin.y * 100) / 100,
      aimAngleRad: b.aimAngleRad,
      lengthPx: b.lengthPx,
      halfWidthM: b.halfWidthM,
      progress01: b.detonated
        ? Math.max(0, Math.min(1, (b.elapsedSec - BEAM_TELEGRAPH_SEC) / BEAM_DISCHARGE_HOLD_SEC))
        : Math.max(0, Math.min(1, b.elapsedSec / BEAM_TELEGRAPH_SEC)),
      discharging: b.detonated,
    }))
    const rings: BacMinhSatTranRingVisualState[] = this.rings.map((r) => {
      const dischargeP = r.detonated
        ? Math.max(0, Math.min(1, (r.elapsedSec - RING_TELEGRAPH_SEC) / RING_DISCHARGE_HOLD_SEC))
        : 0
      const targetOuter = Math.min(BAC_MINH_EMITTER_RADIUS_M, Math.max(6.4, r.outerRadiusM + 0.8))
      const visualOuter = r.detonated
        ? r.outerRadiusM + dischargeP * (targetOuter - r.outerRadiusM)
        : r.outerRadiusM
      const visualInner = r.detonated
        ? Math.max(0.05, visualOuter - RING_THICKNESS_M)
        : r.innerRadiusM
      return {
        id: r.id,
        innerRadiusM: Math.round(visualInner * 1000) / 1000,
        outerRadiusM: Math.round(visualOuter * 1000) / 1000,
        progress01: r.detonated ? dischargeP : Math.max(0, Math.min(1, r.elapsedSec / RING_TELEGRAPH_SEC)),
        discharging: r.detonated,
      }
    })
    return {
      active: this.active,
      zoneId: this.zoneId,
      centerX: this.center.x,
      centerY: this.center.y,
      emitterRadiusM: BAC_MINH_EMITTER_RADIUS_M,
      containmentRadiusM: BAC_MINH_CONTAINMENT_RADIUS_M,
      elapsedSec: Math.round(this.elapsedSec * 1000) / 1000,
      durationSec: BAC_MINH_TRIAL_DURATION_SEC,
      remainingSec: Math.max(0, Math.round((BAC_MINH_TRIAL_DURATION_SEC - this.elapsedSec) * 1000) / 1000),
      beams,
      rings,
      shatterBurstSeq: this.shatterBurstSeq,
    }
  }

  private stepSpiralBolts(
    dtSeconds: number,
    playerPos: WorldPoint,
    zonePxPerMeter?: number,
  ): SatTranSpiralBoltSpawn[] {
    const spawns: SatTranSpiralBoltSpawn[] = []
    this.boltAccumSec += dtSeconds
    while (this.boltAccumSec + 1e-6 >= BOLT_INTERVAL_SEC) {
      this.boltAccumSec = Math.max(0, this.boltAccumSec - BOLT_INTERVAL_SEC)
      const pillarIdx = selectReachableSpiralPillar(this.center, playerPos, this.boltWaveSeq, zonePxPerMeter)
      spawns.push(buildSpiralBoltForPillar(this.center, playerPos, pillarIdx, 0, zonePxPerMeter))
      // Every 3rd wave emits a secondary spiral flank bolt from the adjacent pillar for visual richness.
      if (this.boltWaveSeq % 3 === 1) {
        const flankIdx = (pillarIdx + 3) % PILLAR_COUNT
        const offsetSign = this.boltWaveSeq % 2 === 0 ? 1 : -1
        spawns.push(buildSpiralBoltForPillar(this.center, playerPos, flankIdx, offsetSign * 0.28, zonePxPerMeter))
      }
      this.boltWaveSeq += 1
    }
    return spawns
  }

  private stepBeamCorridors(
    dtSeconds: number,
    playerPos: WorldPoint,
    zonePxPerMeter?: number,
  ): { readonly started: boolean; readonly detonations: readonly SatTranBeamDetonation[] } {
    const detonations: SatTranBeamDetonation[] = []
    const kept: InternalBeamEntry[] = []
    for (const beam of this.beams) {
      beam.elapsedSec += dtSeconds
      if (!beam.detonated && beam.elapsedSec + 1e-6 >= BEAM_TELEGRAPH_SEC) {
        beam.detonated = true
        detonations.push({
          id: beam.id,
          origin: beam.origin,
          aimAngleRad: beam.aimAngleRad,
          lengthPx: beam.lengthPx,
          halfWidthM: beam.halfWidthM,
          isGroundHazard: false,
        })
      }
      if (beam.elapsedSec < BEAM_TELEGRAPH_SEC + BEAM_DISCHARGE_HOLD_SEC) {
        kept.push(beam)
      }
    }

    let started = false
    this.beamCooldownSec -= dtSeconds
    if (this.beamCooldownSec <= 1e-6) {
      this.beamCooldownSec += BEAM_INTERVAL_SEC
      this.beamSeq += 1
      started = true
      const sweepWorldAngle = ((this.beamSeq * 53) % 360) * (Math.PI / 180)
      const dirWx = Math.cos(sweepWorldAngle)
      const dirWz = Math.sin(sweepWorldAngle)
      const halfSpanDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, 6.8, zonePxPerMeter)
      const origin: WorldPoint = {
        x: playerPos.x - halfSpanDelta.dxPx,
        y: playerPos.y - halfSpanDelta.dyPx,
      }
      kept.push({
        id: `sat_beam_${this.beamSeq}`,
        origin,
        aimAngleRad: worldDirToLogicalAngleRad(dirWx, dirWz),
        lengthPx: BEAM_LENGTH_PX,
        halfWidthM: BEAM_HALF_WIDTH_M,
        elapsedSec: 0,
        detonated: false,
      })
    }
    this.beams = kept
    return { started, detonations }
  }

  private stepShockwaveRings(
    dtSeconds: number,
    playerDistFromCenterM: number,
  ): { readonly started: boolean; readonly detonations: readonly SatTranRingDetonation[] } {
    const detonations: SatTranRingDetonation[] = []
    const kept: InternalRingEntry[] = []
    for (const ring of this.rings) {
      ring.elapsedSec += dtSeconds
      if (!ring.detonated && ring.elapsedSec + 1e-6 >= RING_TELEGRAPH_SEC) {
        ring.detonated = true
        detonations.push({
          id: ring.id,
          origin: { x: this.center.x, y: this.center.y },
          innerRadiusM: ring.innerRadiusM,
          outerRadiusM: ring.outerRadiusM,
          innerRadiusPx: Math.round(metersToPx46(ring.innerRadiusM)),
          radiusPx: Math.round(metersToPx46(ring.outerRadiusM)),
          isGroundHazard: false,
        })
      }
      if (ring.elapsedSec < RING_TELEGRAPH_SEC + RING_DISCHARGE_HOLD_SEC) {
        kept.push(ring)
      }
    }

    let started = false
    this.ringCooldownSec -= dtSeconds
    if (this.ringCooldownSec <= 1e-6) {
      this.ringCooldownSec += RING_INTERVAL_SEC
      this.ringSeq += 1
      started = true
      const innerRadiusM =
        playerDistFromCenterM < 0.35
          ? 0
          : Math.max(0, Math.min(BAC_MINH_CONTAINMENT_RADIUS_M - RING_THICKNESS_M, playerDistFromCenterM - RING_THICKNESS_M * 0.5))
      const outerRadiusM = innerRadiusM + RING_THICKNESS_M
      kept.push({
        id: `sat_ring_${this.ringSeq}`,
        innerRadiusM: Math.round(innerRadiusM * 1000) / 1000,
        outerRadiusM: Math.round(outerRadiusM * 1000) / 1000,
        elapsedSec: 0,
        detonated: false,
      })
    }
    this.rings = kept
    return { started, detonations }
  }

  private conclude(
    result: SatTranSettlementEvent['result'],
    reason: SatTranSettlementEvent['reason'],
    nowMs: number,
  ): SatTranSettlementEvent {
    const settlement: SatTranSettlementEvent = {
      spawnId: this.spawnId,
      choiceId: this.choiceId,
      result,
      reason,
      elapsedSec: Math.round(this.elapsedSec * 1000) / 1000,
      settledAtMs: nowMs,
    }
    this.active = false
    this.beams = []
    this.rings = []
    return settlement
  }

  private emptyOutput(settlement: SatTranSettlementEvent | null): SatTranStepOutput {
    return {
      active: false,
      qiVortexDrainFraction: 0,
      boltSpawns: [],
      beamTelegraphStarted: false,
      ringTelegraphStarted: false,
      beamDetonations: [],
      ringDetonations: [],
      settlement,
    }
  }
}
