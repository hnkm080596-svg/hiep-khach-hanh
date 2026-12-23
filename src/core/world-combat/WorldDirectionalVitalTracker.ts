// Declarative 4-cardinal directional Vital tracker, multi-charge slot state, and passive Ward aura helpers.
// Zero sectId/skillId branching; all vitals mutations route strictly through EntityVitalsSystem.

import { buildEntityAssembledStatsFromResolved, resolveWuxiaAuxBonusHit } from '../combat/assembledCombatAdapter'
import { resolveEffectiveCooldownSec } from '../combat/CombatTiming'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type {
  CombatEntity, CombatSkillDef, DebuffVisualKind,
  SkillPassiveDirectionalVitalSpec, SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec,
} from '../contracts/combat'
import type { ActorDebuffVisual, SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { applyEnemyBreakGaugeDamage } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

// 4-cardinal angles: bit0(1)=South(+pi/2), bit1(2)=East(0), bit2(4)=North(-pi/2), bit3(8)=West(pi).
const CARDINAL_VITAL_ANGLES_RAD = [Math.PI / 2, 0, -Math.PI / 2, Math.PI] as const
export const VITAL_HIT_MAX_ANGLE_DIFF_RAD = 0.66
export const VITAL_ENGAGE_RANGE_PX = 185
export const VITAL_RESET_DISTANCE_PX = 240
const GRAND_ARRAY_FULL_MASK = 0b1111
const SLOTS_LIST: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

export interface SlotChargeState {
  boundKey: string; charges: number; maxCharges: number; rechargeSec: number; rechargeRemainingSec: number
}

export interface ChargeSlotCarrier {
  readonly combatEntity: CombatEntity
  cooldownBySlot: Map<SkillSlotId, number>
  chargesBySlot: Map<SkillSlotId, SlotChargeState>
}

export interface PassiveWardCarrier {
  readonly combatEntity: CombatEntity; readonly isResting: boolean
  passiveWardInitKitId: string | null; passiveWardCeilingApplied?: number
}

interface EnemyDirectionalVitalState {
  readonly debuffId: string; readonly visualKind: DebuffVisualKind
  vitalMask: number; singlePopCount: number; isGrandArrayActive: boolean
}

function normalizeAngleRad(a: number): number {
  let r = a
  while (r <= -Math.PI) r += Math.PI * 2
  while (r > Math.PI) r -= Math.PI * 2
  return r
}

function firstQuadrantOfMask(mask: number): number {
  for (let q = 0; q < 4; q += 1) if ((mask & (1 << q)) !== 0) return q
  return 0
}

function closestPointOnSegment(p: WorldPoint, a: WorldPoint, b: WorldPoint): WorldPoint {
  const dx = b.x - a.x; const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq <= 1e-6) return { x: a.x, y: a.y }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return { x: a.x + dx * t, y: a.y + dy * t }
}

function collectApproachAngles(
  enemyPos: WorldPoint, playerPos: WorldPoint, dashOrigin: WorldPoint | undefined, aimAngleRad: number,
): number[] {
  const dx = playerPos.x - enemyPos.x; const dy = playerPos.y - enemyPos.y
  if (!dashOrigin) {
    return dx * dx + dy * dy > 1e-6 ? [Math.atan2(dy, dx)] : [normalizeAngleRad(aimAngleRad + Math.PI)]
  }
  const angles: number[] = []
  const segPt = closestPointOnSegment(enemyPos, dashOrigin, playerPos)
  const sdx = segPt.x - enemyPos.x; const sdy = segPt.y - enemyPos.y
  const ptA = sdx * sdx + sdy * sdy >= 4 ? segPt : dashOrigin
  const adx = ptA.x - enemyPos.x; const ady = ptA.y - enemyPos.y
  if (adx * adx + ady * ady > 1e-6) angles.push(Math.atan2(ady, adx))
  if (dx * dx + dy * dy > 1e-6) angles.push(Math.atan2(dy, dx))
  if (angles.length === 0) angles.push(normalizeAngleRad(aimAngleRad + Math.PI))
  return angles
}

function matchVitalQuadrant(vitalMask: number, approachAngles: readonly number[]): number | null {
  let bestQ: number | null = null
  let bestDiff = VITAL_HIT_MAX_ANGLE_DIFF_RAD + 1e-9
  for (let q = 0; q < 4; q += 1) {
    if ((vitalMask & (1 << q)) === 0) continue
    const qAngle = CARDINAL_VITAL_ANGLES_RAD[q]!
    for (const ang of approachAngles) {
      const diff = Math.abs(normalizeAngleRad(ang - qAngle))
      if (diff <= VITAL_HIT_MAX_ANGLE_DIFF_RAD && diff < bestDiff) { bestDiff = diff; bestQ = q }
    }
  }
  return bestQ
}

export function findActivePassiveWardAuraSpec(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, lockedSlots?: ReadonlySet<SkillSlotId>,
): SkillPassiveWardAuraSpec | null {
  for (const slotId of SLOTS_LIST) {
    if (!lockedSlots?.has(slotId) && skillsBySlot[slotId].passiveWardAuraSpec) return skillsBySlot[slotId].passiveWardAuraSpec!
  }
  return null
}

export function findActivePassiveDirectionalVitalSpec(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, lockedSlots?: ReadonlySet<SkillSlotId>,
): SkillPassiveDirectionalVitalSpec | null {
  for (const slotId of SLOTS_LIST) {
    if (!lockedSlots?.has(slotId) && skillsBySlot[slotId].passiveDirectionalVitalSpec) return skillsBySlot[slotId].passiveDirectionalVitalSpec!
  }
  return null
}

export function applyPassiveWardAuraCeilingAndInit(
  player: PassiveWardCarrier, vitals: EntityVitalsSystem, passiveWardSpec: SkillPassiveWardAuraSpec | null, kitId: string,
): void {
  if (!passiveWardSpec) {
    player.passiveWardInitKitId = null; player.passiveWardCeilingApplied = 0
    if (player.combatEntity.currentWard > player.combatEntity.stats.wardMax) {
      vitals.spendWard(player.combatEntity, player.combatEntity.currentWard - player.combatEntity.stats.wardMax, 'stat_refresh', 'passive_ward_aura')
    }
    return
  }
  const minWardMax = Math.max(1, Math.round(player.combatEntity.maxHp * passiveWardSpec.maxHpWardFraction))
  if (player.combatEntity.stats.wardMax < minWardMax) player.combatEntity.stats = { ...player.combatEntity.stats, wardMax: minWardMax }
  if (!player.combatEntity.alive) return
  const prevCeiling = player.passiveWardCeilingApplied ?? 0
  if (player.passiveWardInitKitId !== kitId) {
    player.passiveWardInitKitId = kitId; player.passiveWardCeilingApplied = minWardMax
    vitals.grantWard(player.combatEntity, minWardMax, 'ward_grant', 'passive_ward_aura')
  } else if (minWardMax > prevCeiling && prevCeiling > 0 && player.combatEntity.currentWard >= prevCeiling - 0.5) {
    player.passiveWardCeilingApplied = minWardMax
    vitals.grantWard(player.combatEntity, minWardMax - prevCeiling, 'ward_grant', 'passive_ward_aura')
  } else {
    player.passiveWardCeilingApplied = minWardMax
  }
}

export function computePlayerRealtimeWardRegenDelta(
  player: PassiveWardCarrier, dtSeconds: number, passiveWardSpec?: SkillPassiveWardAuraSpec | null,
): number {
  const mult = player.isResting ? 3.0 : 1.0
  if (passiveWardSpec) return player.combatEntity.maxHp * passiveWardSpec.regenMaxHpFractionPerSec * mult * dtSeconds
  if (player.combatEntity.stats.wardMax > 0 && (player.isResting || player.combatEntity.secondsSinceLastHitLanded >= 4.0)) {
    return player.combatEntity.stats.wardMax * (player.isResting ? 0.12 : 0.03) * dtSeconds
  }
  return 0
}

export function syncPlayerSkillCharges(
  player: ChargeSlotCarrier, skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, resetFull = false,
): void {
  const cdr = player.combatEntity.stats.cooldownReductionPercent
  for (const slotId of SLOTS_LIST) {
    const def = skillsBySlot[slotId]
    const maxCharges = def.maxCharges ?? 1
    if (maxCharges <= 1) { player.chargesBySlot.delete(slotId); continue }
    const rechargeSec = Math.max(0.5, resolveEffectiveCooldownSec(def.chargeRechargeSec ?? Math.max(0.5, def.cooldownSec), cdr))
    const curr = player.chargesBySlot.get(slotId)
    if (!curr || resetFull || curr.boundKey !== def.skillId || curr.maxCharges !== maxCharges) {
      player.chargesBySlot.set(slotId, { boundKey: def.skillId, charges: maxCharges, maxCharges, rechargeSec, rechargeRemainingSec: 0 })
    } else {
      curr.rechargeSec = rechargeSec
    }
  }
}

export function hasAvailablePlayerSkillCharge(player: ChargeSlotCarrier, slotId: SkillSlotId): boolean {
  const st = player.chargesBySlot.get(slotId)
  return !st || st.charges > 0
}

export function consumePlayerSkillCharge(player: ChargeSlotCarrier, slotId: SkillSlotId): boolean {
  const st = player.chargesBySlot.get(slotId)
  if (!st) return true
  if (st.charges <= 0) return false
  st.charges -= 1
  if (st.charges < st.maxCharges && st.rechargeRemainingSec <= 0) st.rechargeRemainingSec = st.rechargeSec
  return true
}

export function advanceSlotChargeTimer(st: SlotChargeState, deltaSec: number): void {
  if (st.charges >= st.maxCharges) { st.rechargeRemainingSec = 0; return }
  st.rechargeRemainingSec -= deltaSec
  while (st.charges < st.maxCharges && st.rechargeRemainingSec <= 1e-9) {
    st.charges += 1
    st.rechargeRemainingSec = st.charges < st.maxCharges ? st.rechargeRemainingSec + st.rechargeSec : 0
  }
}

export function reducePlayerSlotCooldownOrCharge(player: ChargeSlotCarrier, slotId: SkillSlotId, sec: number): void {
  if (sec <= 0) return
  const curr = player.cooldownBySlot.get(slotId) ?? 0
  if (curr > 0) player.cooldownBySlot.set(slotId, Math.max(0, curr - sec))
  const st = player.chargesBySlot.get(slotId)
  if (st && st.charges < st.maxCharges) advanceSlotChargeTimer(st, sec)
}

export function mergeEnemyDebuffVisuals(
  base: readonly ActorDebuffVisual[],
  ...extras: readonly (ActorDebuffVisual | readonly ActorDebuffVisual[] | null | undefined)[]
): readonly ActorDebuffVisual[] {
  const out: ActorDebuffVisual[] = [...base]
  for (const item of extras) {
    if (!item) continue
    if (Array.isArray(item)) out.push(...item)
    else out.push(item as ActorDebuffVisual)
  }
  return out
}

export interface VitalHitResolutionInput {
  readonly spec: SkillPassiveDirectionalVitalSpec | null
  readonly player: { readonly id: string; readonly position: WorldPoint; readonly combatEntity: CombatEntity }
  readonly attackerStats?: AssembledUnitStats | null
  readonly target: WorldEnemyActor
  readonly stage?: SkillStageDeliverySpec
  readonly aimAngleRad: number
  readonly dashOrigin?: WorldPoint
  readonly wasWindup: boolean
  readonly minTargetHp: number
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly reduceAgileCooldown: (sec: number) => void
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly applyDelegatedAuxDamage?: (enemy: WorldEnemyActor, damage: number) => number | void
  readonly onExtraEnemyDamaged?: (enemy: WorldEnemyActor) => void
}

export class WorldDirectionalVitalTracker {
  private readonly states = new Map<string, EnemyDirectionalVitalState>()
  private readonly lastClearedQuadrantByEnemy = new Map<string, number>()
  private totalPopCount = 0
  private resetSeed = 0

  reset(): void {
    this.states.clear(); this.lastClearedQuadrantByEnemy.clear()
    this.totalPopCount = 0; this.resetSeed = 0
  }

  clearTarget(targetId: string): void {
    const prev = this.states.get(targetId)
    if (prev && !prev.isGrandArrayActive) this.lastClearedQuadrantByEnemy.set(targetId, firstQuadrantOfMask(prev.vitalMask))
    this.states.delete(targetId)
  }

  syncActiveVitals(input: {
    readonly spec: SkillPassiveDirectionalVitalSpec | null; readonly playerPos: WorldPoint
    readonly playerAlive: boolean; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  }): void {
    const { spec, playerPos, playerAlive, enemies } = input
    if (!spec || !playerAlive) { this.states.clear(); return }
    for (let i = 0; i < enemies.length; i += 1) this.syncSingleEnemyVital(enemies[i]!, i, spec, playerPos)
  }

  private syncSingleEnemyVital(
    enemy: WorldEnemyActor, index: number, spec: SkillPassiveDirectionalVitalSpec, playerPos: WorldPoint,
  ): void {
    if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) {
      this.states.delete(enemy.id); this.lastClearedQuadrantByEnemy.delete(enemy.id); return
    }
    const dist = Math.hypot(enemy.position.x - playerPos.x, enemy.position.y - playerPos.y)
    const inCombat = enemy.actorState === 'chase' || enemy.actorState === 'windup' || enemy.actorState === 'attack'
    const existing = this.states.get(enemy.id)
    if (existing) {
      if (dist > VITAL_RESET_DISTANCE_PX && !inCombat) {
        if (!existing.isGrandArrayActive) this.lastClearedQuadrantByEnemy.set(enemy.id, firstQuadrantOfMask(existing.vitalMask))
        this.states.delete(enemy.id); this.resetSeed += 1
      }
      return
    }
    if (dist > VITAL_ENGAGE_RANGE_PX && !inCombat) return
    let q = (index + this.totalPopCount + this.resetSeed) % 4
    if (this.lastClearedQuadrantByEnemy.get(enemy.id) === q) q = (q + 1) % 4
    this.states.set(enemy.id, {
      debuffId: spec.debuffId, visualKind: spec.visualKind, vitalMask: 1 << q, singlePopCount: 0, isGrandArrayActive: false,
    })
  }

  activateGrandArrayOnTarget(target: WorldEnemyActor, spec: SkillPassiveDirectionalVitalSpec | null): boolean {
    if (!spec || !target.combatEntity.alive || target.combatEntity.currentHp <= 0) return false
    this.states.set(target.id, {
      debuffId: spec.debuffId, visualKind: spec.visualKind,
      vitalMask: GRAND_ARRAY_FULL_MASK, singlePopCount: spec.singleHitsBeforeGrandArray, isGrandArrayActive: true,
    })
    return true
  }

  getDebuffVisual(target: WorldEnemyActor): ActorDebuffVisual | null {
    const st = this.states.get(target.id)
    if (!st || !target.combatEntity.alive || target.actorState === 'dead') return null
    return {
      debuffId: st.debuffId, visualKind: st.visualKind, stacks: Math.min(4, st.singlePopCount + 1), maxStacks: 4,
      completed: st.isGrandArrayActive, vitalMask: st.vitalMask, windupAmplified: target.actorState === 'windup',
    }
  }

  getDebuffVisualById(actorId: string, enemies: readonly WorldEnemyActor[]): ActorDebuffVisual | null {
    if (!this.states.has(actorId)) return null
    const target = enemies.find((e) => e.id === actorId)
    return target ? this.getDebuffVisual(target) : null
  }

  onPlayerLandedHit(input: VitalHitResolutionInput): boolean {
    const { spec, player, target } = input
    if (!spec || !target.combatEntity.alive) return false
    let st = this.states.get(target.id)
    if (!st) {
      if (Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y) > VITAL_RESET_DISTANCE_PX) return false
      let q = (this.totalPopCount + this.resetSeed) % 4
      if (this.lastClearedQuadrantByEnemy.get(target.id) === q) q = (q + 1) % 4
      st = { debuffId: spec.debuffId, visualKind: spec.visualKind, vitalMask: 1 << q, singlePopCount: 0, isGrandArrayActive: false }
      this.states.set(target.id, st)
    }
    const angles = collectApproachAngles(target.position, player.position, input.dashOrigin, input.aimAngleRad)
    const hitQ = matchVitalQuadrant(st.vitalMask, angles)
    if (hitQ === null) return false
    this.applyVitalPopPayoff(st, hitQ, spec, input)
    return true
  }

  private resolveVitalBonusStrike(
    vitalAttacker: AssembledUnitStats,
    skillId: string,
    powerMultiplier: number,
    hitPrefix: string,
    input: VitalHitResolutionInput,
  ): number {
    const { player, target, vitals, nextSeq } = input
    const useDelegate = Boolean(input.applyDelegatedAuxDamage)
    const outcome = resolveWuxiaAuxBonusHit({
      attacker: vitalAttacker,
      attackerEntity: player.combatEntity,
      targetEntity: target.combatEntity,
      targetElement: target.spawnSpec.element,
      hitGroupId: `${hitPrefix}_${nextSeq()}`,
      element: 'earth',
      skillId,
      powerMultiplier,
      minTargetHp: input.minTargetHp,
      skipVitalsApply: useDelegate,
      vitals,
    })
    const delegated = useDelegate && outcome.finalDamage > 0 ? input.applyDelegatedAuxDamage!(target, outcome.finalDamage) : undefined
    input.onExtraEnemyDamaged?.(target)
    return typeof delegated === 'number' ? delegated : outcome.hpDamage
  }

  private applyVitalPopPayoff(
    st: EnemyDirectionalVitalState, q: number, spec: SkillPassiveDirectionalVitalSpec, input: VitalHitResolutionInput,
  ): void {
    const { player, target, vitals, timedStatuses, pushVfx, nextSeq } = input
    st.vitalMask &= ~(1 << q)
    const vitalAttacker = input.attackerStats ?? buildEntityAssembledStatsFromResolved(player.combatEntity, 'earth')
    const vitalDmg = this.resolveVitalBonusStrike(vitalAttacker, spec.debuffId, Math.max(0.1, spec.vitalBonusMightMultiplier), 'hg_vital', input)

    const baseWard = Math.round(player.combatEntity.maxHp * spec.wardRefillMaxHpFraction)
    const wardAmt = input.wasWindup ? baseWard * 2 : baseWard
    if (wardAmt > 0) {
      if (player.combatEntity.stats.wardMax > 0) vitals.grantWard(player.combatEntity, wardAmt, 'ward_grant', spec.debuffId)
      else vitals.grantExternalWard(player.combatEntity, wardAmt, spec.debuffId)
    }
    if (spec.agileCooldownRefundSec > 0) input.reduceAgileCooldown(spec.agileCooldownRefundSec)

    const seq = nextSeq()
    pushVfx({
      id: `vfx_vital_hit_${seq}`, seq, kind: 'skill_burst', burstKind: spec.vitalHitBurstKind, vfxPackId: 'vfx_wuxing_burst',
      x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y,
      rotationRad: CARDINAL_VITAL_ANGLES_RAD[q]!, radiusPx: 72, worldScale: 1.35,
      anchorPlane: spec.vitalHitVfx3d.groundConform ? 'ground_25d' : 'body_25d',
      verticalOffsetPx: spec.vitalHitVfx3d.groundConform ? 0 : -14,
      element: 'earth', amount: vitalDmg, delayMs: 0, ttlMs: 460, vfx3d: spec.vitalHitVfx3d,
    })

    if (input.wasWindup && target.combatEntity.alive) {
      applyEnemyBreakGaugeDamage({ target, amount: spec.windupBreakDamageBonus, timedStatuses, pushVfx, nextSeq })
      if (spec.windupStaggerSec > 0) timedStatuses?.applyStagger({ target, staggerSec: spec.windupStaggerSec })
    }

    this.totalPopCount += 1
    if (!st.isGrandArrayActive) {
      st.singlePopCount += 1
      if (st.singlePopCount >= spec.singleHitsBeforeGrandArray) { st.isGrandArrayActive = true; st.vitalMask = GRAND_ARRAY_FULL_MASK }
      else st.vitalMask = 1 << ((q + 1 + (st.singlePopCount % 2)) % 4)
      return
    }
    if (st.vitalMask === 0) {
      const detDmg = target.combatEntity.alive
        ? this.resolveVitalBonusStrike(vitalAttacker, `${spec.debuffId}_detonate`, Math.max(0.2, spec.grandArrayBonusMightMultiplier), 'hg_vital_det', input)
        : 0
      const detSeq = nextSeq()
      pushVfx({
        id: `vfx_vital_detonate_${detSeq}`, seq: detSeq, kind: 'skill_burst', burstKind: spec.grandArrayDetonateBurstKind, vfxPackId: 'vfx_wuxing_burst',
        x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y,
        rotationRad: 0, radiusPx: 148, worldScale: 1.95, anchorPlane: 'ground_25d', verticalOffsetPx: 0,
        element: 'earth', amount: detDmg, delayMs: 0, ttlMs: 680, vfx3d: spec.grandArrayDetonateVfx3d,
      })
      st.isGrandArrayActive = false; st.singlePopCount = 0; st.vitalMask = 1 << ((q + 1 + (this.totalPopCount % 3)) % 4)
    }
  }
}
