// Declarative combat state tracker for pre-contact foot seals, extended parry counter stances,
// current-MP damage reduction wards, AoE taunts, passive DoT rings, Yin-Yang counter marks,
// uncontrollable 8-station Bagua barrages, and 8-trigram passive Bagua arrays.
// Zero sectId/skillId/kitId branching; all vitals mutations route through EntityVitalsSystem.

import { buildEntityAssembledStatsFromResolved, resolveWuxiaAuxBonusHit } from '../combat/assembledCombatAdapter'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type {
  BodyAuraKind, CombatEntity, CombatSkillDef, ElementOrPhysical, GroundAuraKind,
  SkillCurrentMpDamageReductionSpec, SkillMpScaledMultiStageSpec,
  SkillPassiveBaguaTrigramArraySpec, SkillPassiveDotAuraSpec, SkillPassiveYinYangCounterMarkSpec,
  SkillPreContactFootVisualSpec, SkillSlotId, SkillStageDeliverySpec, SkillUncontrollableBaguaBarrageSpec,
} from '../contracts/combat'
import type { ActorDebuffVisual, SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

const SLOTS_LIST: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']
const FULL_TRIGRAM_MASK = 0xff

export interface PendingPreContactVisual {
  remainingSec: number; readonly presetId: string; readonly targetId: string | null
  readonly fallbackPos: WorldPoint; readonly aimAngleRad: number; readonly radiusPx: number
  readonly worldScale: number; readonly element: ElementOrPhysical; readonly vfxPackId: string | null
}

export interface PendingMpScaledStage {
  remainingSec: number; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly aimPoint: WorldPoint | null; readonly castGroupId: string; readonly mpCost: number
}

export interface TauntedEnemyState {
  remainingSec: number; dummyStrikeCooldownSec: number; dummyWindupElapsedSec: number
}

export interface ActiveBaguaBarrageState {
  readonly skill: CombatSkillDef; readonly spec: SkillUncontrollableBaguaBarrageSpec
  targetId: string; lastTargetPos: WorldPoint; readonly returnAnchor: WorldPoint
  nextStationIndex: number; stepTimerSec: number
}

function pickSlotSkillSpec<TSpec>(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  lockedSlots: ReadonlySet<SkillSlotId> | undefined,
  getter: (sk: CombatSkillDef) => TSpec | undefined,
): { readonly skill: CombatSkillDef; readonly spec: TSpec } | null {
  for (const slotId of SLOTS_LIST) {
    if (lockedSlots?.has(slotId)) continue
    const sk = skillsBySlot[slotId]
    const spec = getter(sk)
    if (spec) return { skill: sk, spec }
  }
  return null
}

export function findActiveMpScaledMultiStage(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, lockedSlots?: ReadonlySet<SkillSlotId>,
): SkillMpScaledMultiStageSpec | null {
  return pickSlotSkillSpec(skillsBySlot, lockedSlots, (s) => s.mpScaledMultiStageSpec)?.spec ?? null
}

export function computeFloatingSwordCount(currentMp: number, spec: SkillMpScaledMultiStageSpec | null): number {
  if (!spec) return 1
  const extra = Math.floor(Math.max(0, currentMp) / Math.max(1, spec.mpThresholdPerExtraStage))
  return Math.max(spec.minStages, Math.min(spec.maxStages, spec.minStages + extra))
}

export function buildDeclarativeBurstVfx(input: {
  readonly seq: number; readonly burstKind: string; readonly x: number; readonly y: number
  readonly fromX: number; readonly fromY: number; readonly rotationRad: number; readonly radiusPx: number
  readonly element: ElementOrPhysical; readonly textureSlot?: string; readonly worldScale?: number; readonly amount?: number
}): SkillVfxEvent {
  return {
    id: `vfx_decl_${input.seq}`, seq: input.seq, kind: 'skill_burst', burstKind: input.burstKind,
    vfxPackId: 'vfx_wuxing_burst', x: input.x, y: input.y, fromX: input.fromX, fromY: input.fromY,
    rotationRad: input.rotationRad, radiusPx: input.radiusPx, worldScale: input.worldScale ?? 1.45,
    anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: input.element,
    ...(input.amount !== undefined ? { amount: input.amount } : {}), delayMs: 0, ttlMs: 560,
    vfx3d: {
      presetId: input.burstKind, meshKind: 'shockwave_ring',
      textureSlot: input.textureSlot ?? 'tex_vd_tai_chi_yinyang', elementPalette: input.element,
      hdrIntensity: 2.05, lightRadiusM: 4.5, lightColorHex: '#ffe69c', hitstopMs: 14, cameraShakePx: 1.8, groundConform: true,
    },
  }
}

function popcount8(mask: number): number {
  let count = 0
  let bits = mask & FULL_TRIGRAM_MASK
  while (bits > 0) {
    count += bits & 1
    bits >>= 1
  }
  return count
}

export class WorldBaguaAndYinYangTracker {
  pendingPreContactVisuals: PendingPreContactVisual[] = []
  pendingMpScaledStages: PendingMpScaledStage[] = []
  activeMpDrBuff: { readonly buffId: string; readonly maxReductionFraction: number; remainingSec: number; readonly bodyAuraKind?: BodyAuraKind } | null = null
  readonly tauntedEnemies = new Map<string, TauntedEnemyState>()
  readonly yinYangMarks = new Map<string, { yinLit: boolean; yangLit: boolean }>()
  readonly targetBaguaMasks = new Map<string, number>()
  activeBaguaBarrage: ActiveBaguaBarrageState | null = null
  barrageRemainingSwords: number | null = null
  barrageCastGroupId: string | null = null
  dotAuraAccumSec = 0
  activeDotAura: { readonly skill: CombatSkillDef; readonly spec: SkillPassiveDotAuraSpec } | null = null
  activeYinYangMark: { readonly skill: CombatSkillDef; readonly spec: SkillPassiveYinYangCounterMarkSpec } | null = null
  activeBaguaArray: { readonly skill: CombatSkillDef; readonly spec: SkillPassiveBaguaTrigramArraySpec } | null = null

  reset(): void {
    this.pendingPreContactVisuals = []; this.pendingMpScaledStages = []
    this.activeMpDrBuff = null; this.activeBaguaBarrage = null
    this.barrageRemainingSwords = null; this.barrageCastGroupId = null
    this.tauntedEnemies.clear(); this.yinYangMarks.clear(); this.targetBaguaMasks.clear()
    this.dotAuraAccumSec = 0
    this.activeDotAura = null; this.activeYinYangMark = null; this.activeBaguaArray = null
  }

  syncPassiveSpecs(skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, lockedSlots?: ReadonlySet<SkillSlotId>): void {
    this.activeDotAura = pickSlotSkillSpec(skillsBySlot, lockedSlots, (s) => s.passiveDotAuraSpec)
    this.activeYinYangMark = pickSlotSkillSpec(skillsBySlot, lockedSlots, (s) => s.passiveYinYangCounterMarkSpec)
    this.activeBaguaArray = pickSlotSkillSpec(skillsBySlot, lockedSlots, (s) => s.passiveBaguaTrigramArraySpec)
    if (!this.activeYinYangMark) this.yinYangMarks.clear()
    if (!this.activeBaguaArray) this.targetBaguaMasks.clear()
  }

  clearTarget(targetId: string): void {
    this.yinYangMarks.delete(targetId)
    this.tauntedEnemies.delete(targetId)
    this.targetBaguaMasks.delete(targetId)
  }

  cancelActiveMotion(player: { uninterruptibleAnimRemainingSec: number; iFrameRemainingSec: number }): void {
    this.pendingPreContactVisuals = []; this.pendingMpScaledStages = []
    this.barrageRemainingSwords = null; this.barrageCastGroupId = null
    if (this.activeBaguaBarrage) {
      this.activeBaguaBarrage = null
      player.uninterruptibleAnimRemainingSec = 0
      player.iFrameRemainingSec = 0
    }
  }

  startBarrageSwordOverride(count: number, castGroupId: string): void {
    this.barrageRemainingSwords = Math.max(0, count)
    this.barrageCastGroupId = castGroupId
  }

  clearBarrageIfIdle(): void {
    if (this.pendingMpScaledStages.length === 0) {
      this.barrageRemainingSwords = null
      this.barrageCastGroupId = null
    }
  }

  notifyBarrageSwordLaunched(castGroupId: string): void {
    if (this.barrageRemainingSwords !== null && this.barrageCastGroupId === castGroupId) {
      this.barrageRemainingSwords = Math.max(0, this.barrageRemainingSwords - 1)
    }
  }

  syncBarrageSwordRecovery(attackPoseRemainingSec: number, hasQueuedCastStages: boolean): void {
    if (
      this.barrageRemainingSwords !== null &&
      this.pendingMpScaledStages.length === 0 &&
      !hasQueuedCastStages &&
      attackPoseRemainingSec <= 0
    ) {
      this.barrageRemainingSwords = null
      this.barrageCastGroupId = null
    }
  }

  getBarrageSwordOverride(): number | null {
    return this.barrageRemainingSwords
  }

  hasPendingMpScaledStages(): boolean { return this.pendingMpScaledStages.length > 0 }

  getIncomingMpDrMultiplier(player: { readonly combatEntity: CombatEntity }): number {
    if (!this.activeMpDrBuff || this.activeMpDrBuff.remainingSec <= 0) return 1
    const mpRatio = Math.max(0, Math.min(1, player.combatEntity.currentMp / Math.max(1, player.combatEntity.maxMp)))
    return Math.max(0.1, 1 - mpRatio * this.activeMpDrBuff.maxReductionFraction)
  }

  getActiveBodyAuraKind(): BodyAuraKind | null {
    return this.activeMpDrBuff && this.activeMpDrBuff.remainingSec > 0 ? (this.activeMpDrBuff.bodyAuraKind ?? null) : null
  }

  getPassiveGroundAuraKind(): GroundAuraKind | null {
    return this.activeBaguaArray?.spec.groundAuraKind ?? this.activeDotAura?.spec.groundAuraKind ?? null
  }

  getBaguaLitMask(): number | undefined {
    return this.activeBaguaArray?.spec.groundAuraKind ? 0 : undefined
  }

  getYinYangDebuffVisual(targetId: string, enemies: readonly WorldEnemyActor[]): ActorDebuffVisual | null {
    if (!this.activeYinYangMark) return null
    const st = this.yinYangMarks.get(targetId)
    if (!st || (!st.yinLit && !st.yangLit)) return null
    const target = enemies.find((e) => e.id === targetId)
    if (!target || !target.combatEntity.alive || target.actorState === 'dead') return null
    return {
      debuffId: this.activeYinYangMark.spec.debuffId, visualKind: 'yin_yang_mark',
      stacks: (st.yinLit ? 1 : 0) + (st.yangLit ? 1 : 0), maxStacks: 2, yinLit: st.yinLit, yangLit: st.yangLit,
    }
  }

  getTargetBaguaDebuffVisual(targetId: string, enemies: readonly WorldEnemyActor[]): ActorDebuffVisual | null {
    if (!this.activeBaguaArray) return null
    const mask = this.targetBaguaMasks.get(targetId) ?? 0
    if (mask <= 0 || mask >= FULL_TRIGRAM_MASK) return null
    const target = enemies.find((e) => e.id === targetId)
    if (!target || !target.combatEntity.alive || target.actorState === 'dead') return null
    return {
      debuffId: this.activeBaguaArray.spec.debuffId,
      visualKind: this.activeBaguaArray.spec.targetDebuffVisualKind,
      stacks: popcount8(mask),
      maxStacks: 8,
      baguaLitMask: mask,
    }
  }

  applyYinYangCounterMark(input: {
    readonly player: { readonly id: string; readonly position: WorldPoint; readonly combatEntity: CombatEntity }
    readonly attackerStats?: AssembledUnitStats | null
    readonly target: WorldEnemyActor; readonly hitPipeline: CombatHitPipeline; readonly minTargetHp: number
    readonly random?: () => number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
    readonly applyDelegatedDamage?: (target: WorldEnemyActor, damage: number) => number
    readonly onCheckTargetDefeated: (target: WorldEnemyActor) => void
  }): void {
    const active = this.activeYinYangMark
    const { player, target, hitPipeline, nextSeq, pushVfx } = input
    if (!active || !target.combatEntity.alive) return
    const { spec } = active
    const st = this.yinYangMarks.get(target.id) ?? { yinLit: false, yangLit: false }
    if ((input.random?.() ?? 0.5) < 0.5) {
      const mpAmt = Math.max(1, Math.round(player.combatEntity.maxMp * spec.yinMpRestoreFraction))
      hitPipeline.vitals.applyRealtimeRegen(player.combatEntity, { mp: mpAmt }, 'yin_mark')
      st.yinLit = true
      if (spec.yinStampBurstKind) {
        pushVfx(buildDeclarativeBurstVfx({ seq: nextSeq(), burstKind: spec.yinStampBurstKind, x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y, rotationRad: 0, radiusPx: 72, element: 'earth' }))
      }
    } else {
      const hpAmt = Math.max(1, Math.round(player.combatEntity.maxHp * spec.yangHpRestoreFraction))
      hitPipeline.vitals.applyHealing(player.combatEntity, hpAmt, 'healing', 'yang_mark')
      st.yangLit = true
      if (spec.yangStampBurstKind) {
        pushVfx(buildDeclarativeBurstVfx({ seq: nextSeq(), burstKind: spec.yangStampBurstKind, x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y, rotationRad: 0, radiusPx: 72, element: 'earth' }))
      }
    }
    this.yinYangMarks.set(target.id, st)
    if (!st.yinLit || !st.yangLit) return

    this.yinYangMarks.delete(target.id)
    const flatBonus = Math.round(player.combatEntity.maxHp * spec.coexistenceMaxHpRatio + player.combatEntity.maxMp * spec.coexistenceMaxMpRatio)
    const attacker = input.attackerStats ?? buildEntityAssembledStatsFromResolved(player.combatEntity, 'earth')
    const useDelegate = Boolean(target.delegateDamageToActivityBridge && target.dynamicTag && input.applyDelegatedDamage)
    const detOutcome = resolveWuxiaAuxBonusHit({
      attacker,
      attackerEntity: player.combatEntity,
      targetEntity: target.combatEntity,
      targetElement: target.spawnSpec.element,
      skipVitalsApply: useDelegate,
      hitGroupId: `hg_yinyang_det_${nextSeq()}`,
      element: 'earth',
      skillId: 'yin_yang_counter_detonate',
      powerMultiplier: spec.coexistenceMightMultiplier,
      flatBonus,
      minTargetHp: input.minTargetHp,
      vitals: hitPipeline.vitals,
    })
    const appliedDmg = useDelegate && detOutcome.finalDamage > 0
      ? input.applyDelegatedDamage!(target, detOutcome.finalDamage)
      : detOutcome.hpDamage
    pushVfx(buildDeclarativeBurstVfx({ seq: nextSeq(), burstKind: spec.detonateBurstKind, x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y, rotationRad: 0, radiusPx: 128, element: 'earth', worldScale: 1.75, amount: appliedDmg }))
    input.onCheckTargetDefeated(target)
  }

  advanceTargetBaguaOnHit(input: {
    readonly target: WorldEnemyActor
    readonly player: { readonly id: string; readonly position: WorldPoint; readonly combatEntity: CombatEntity }
    readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline
    readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
    readonly onGrandSwordHitEnemy: (target: WorldEnemyActor, passiveSkill: CombatSkillDef, payoffMult: number, breakDmg: number, hitGroupId: string) => void
  }): void {
    const active = this.activeBaguaArray
    if (!active || !input.player.combatEntity.alive) return
    const { skill: passiveSkill, spec } = active
    const prevMask = this.targetBaguaMasks.get(input.target.id) ?? 0
    let nextBit = 0
    for (let b = 0; b < 8; b += 1) {
      if ((prevMask & (1 << b)) === 0) { nextBit = b; break }
    }
    const mask = (prevMask | (1 << nextBit)) & FULL_TRIGRAM_MASK
    input.pushVfx(buildDeclarativeBurstVfx({
      seq: input.nextSeq(), burstKind: spec.trigramLitBurstKind,
      x: input.target.position.x, y: input.target.position.y, fromX: input.player.position.x, fromY: input.player.position.y,
      rotationRad: (nextBit * Math.PI) / 4, radiusPx: 92, element: passiveSkill.element, textureSlot: 'tex_tho_bagua_array', worldScale: 1.25,
      amount: popcount8(mask),
    }))
    if (mask < FULL_TRIGRAM_MASK) {
      if (input.target.combatEntity.alive && input.target.actorState !== 'dead') {
        this.targetBaguaMasks.set(input.target.id, mask)
      } else {
        this.targetBaguaMasks.delete(input.target.id)
      }
      return
    }

    // Strictly on the 8th hit (mask === 0xff): delete mask BEFORE payoff to prevent recursive triggers.
    this.targetBaguaMasks.delete(input.target.id)
    const mpRestore = Math.max(1, Math.round(input.player.combatEntity.maxMp * spec.mpRestoreMaxMpFraction))
    input.hitPipeline.vitals.applyRealtimeRegen(input.player.combatEntity, { mp: mpRestore }, 'chan_vo_bagua_8')
    const center = { x: input.target.position.x, y: input.target.position.y }
    input.pushVfx(buildDeclarativeBurstVfx({
      seq: input.nextSeq(), burstKind: spec.grandSwordBurstKind,
      x: center.x, y: center.y, fromX: input.player.position.x, fromY: input.player.position.y,
      rotationRad: 0, radiusPx: spec.payoffRadiusPx, element: passiveSkill.element, textureSlot: 'tex_tho_bagua_array', worldScale: 2.1,
    }))
    const hitGroupId = `hg_bagua_grand_${input.nextSeq()}`
    for (const aoeTarget of input.collisionWorld.queryActorsInCircle(center, spec.payoffRadiusPx, input.enemies)) {
      input.onGrandSwordHitEnemy(aoeTarget, passiveSkill, spec.payoffMightMultiplier, spec.payoffBreakDamage, hitGroupId)
    }
  }

  schedulePreContactVisual(
    skill: CombatSkillDef, stage: SkillStageDeliverySpec, startOffsetSec: number,
    primaryTargetId: string | null, impactGroundPoint: WorldPoint, aimAngleRad: number, effectiveAoeRadiusPx: number,
  ): void {
    const spec: SkillPreContactFootVisualSpec | undefined = stage.preContactFootVisualSpec
    if (!spec) return
    const safeFps = Math.max(1, stage.animFps)
    const delaySec = Math.max(0, (spec.frame - Math.round(startOffsetSec * safeFps)) / safeFps)
    this.pendingPreContactVisuals.push({
      remainingSec: delaySec, presetId: spec.presetId, targetId: primaryTargetId,
      fallbackPos: { ...impactGroundPoint }, aimAngleRad, radiusPx: Math.max(64, effectiveAoeRadiusPx),
      worldScale: stage.vfx.worldScale, element: skill.element, vfxPackId: stage.vfx.vfxPackId,
    })
  }

  applyStageMpWardAndTaunt(
    stage: SkillStageDeliverySpec, playerPos: WorldPoint, enemies: readonly WorldEnemyActor[], nowMs: number, applyTaunt: boolean,
  ): void {
    const m: SkillCurrentMpDamageReductionSpec | undefined = stage.currentMpDamageReductionSpec
    if (m) {
      this.activeMpDrBuff = { buffId: m.buffId, maxReductionFraction: m.maxReductionFraction, remainingSec: m.durationSec, bodyAuraKind: m.bodyAuraKind }
    }
    if (!applyTaunt || !stage.tauntRadiusPx) return
    const dur = stage.tauntDurationSec ?? 4.5
    for (const enemy of enemies) {
      if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) continue
      const dist = Math.hypot(enemy.position.x - playerPos.x, enemy.position.y - playerPos.y)
      if (dist > stage.tauntRadiusPx + enemy.bodyRadiusPx) continue
      this.tauntedEnemies.set(enemy.id, { remainingSec: dur, dummyStrikeCooldownSec: 0.25, dummyWindupElapsedSec: 0 })
      enemy.lastCombatTimestampMs = nowMs; enemy.dummyOutOfCombatSec = 0
      if (!enemy.spawnSpec.isImmortalDummy) {
        enemy.actorState = 'chase'; enemy.lastPathProgressAtMs = nowMs; enemy.lastProgressDistPx = dist
        enemy.basicCooldownRemainingSec = Math.min(enemy.basicCooldownRemainingSec, 0.25)
      }
    }
  }
}
