// World-combat bridge connecting XinfaPassiveRuntimeV34 (all 15 v3.4 Heart Methods + Lien Kich ICD)
// into WorldCombatRuntime, WorldCombatHitResolver, and WorldCombatEnemyHooksHelper.
// Sole vitals writer: EntityVitalsSystem. Zero content-ID branching.

import type { CombatEntity, CombatSkillDef, SkillSlotId } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { StatModifier } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { computeEffectiveMpCost } from '../combat/WeaponCastValidator'
import { evaluateRuntimeSkillCast } from '../combat/wuxiaCombatBridge'
import {
  XinfaPassiveRuntimeV34,
  computeScaledMpRestore,
  type XinfaAutoHitOutcome,
  type XinfaDamagedOutcome,
  type XinfaIncomingDamageModifiers,
} from '../combat/XinfaPassiveRuntimeV34'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { isPointWithinWorldCirclePx46, px46ToMeters, worldDirToLogicalDeltaPx, worldGroundDeltaMeters } from './spatial/worldCombatMeters'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import { buildCalloutVfxEvent } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatM2Bridge, WorldCombatM2Context } from './WorldCombatM2Bridge'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface XinfaCombatPlayerRef {
  readonly id: string
  readonly position: { readonly x: number; readonly y: number }
  readonly combatEntity: CombatEntity
  iFrameRemainingSec?: number
}

function readCleanPerfectChuThienCount(ctx: WorldCombatM2Context | null | undefined): number {
  const activeSectId = ctx?.sect?.activeSectId
  if (!activeSectId) return 0
  const state = ctx.sect?.sectStateById[activeSectId]
  const raw = state?.cleanPerfectChuThienCount
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
}

function countDistinctTargetDebuffsV34(
  target: { readonly id: string; readonly brokenRemainingSec?: number },
  timedStatuses: WorldTimedStatusSystem | undefined,
  vanDocStacks: number,
  banNhuocStacks: number,
): number {
  let count = 0
  if ((target.brokenRemainingSec ?? 0) > 0 || timedStatuses?.isStaggered(target.id)) count += 1
  if (banNhuocStacks > 0 || (timedStatuses?.getArmorShredFraction(target.id) ?? 0) > 0) count += 1
  if ((timedStatuses?.getSlowFraction(target.id) ?? 0) > 0) count += 1
  if ((timedStatuses?.getAttackSlowFraction(target.id) ?? 0) > 0) count += 1
  if ((timedStatuses?.getHealCutFraction(target.id) ?? 0) > 0) count += 1
  if (vanDocStacks > 0 || (timedStatuses?.getActiveDotStacks(target.id) ?? 0) > 0) count += 1
  return count
}

export function mapElementToPianxiangV34(element: string): PianxiangId {
  if (element === 'metal') return 'gang'
  if (element === 'wood') return 'du'
  if (element === 'water') return 'yin'
  if (element === 'earth') return 'rou'
  return 'yang'
}

export function applyXinfaStepWorldEffects(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly dtSeconds: number
  readonly inCombat: boolean
  readonly player: XinfaCombatPlayerRef
  readonly enemies: readonly WorldEnemyActor[]
  readonly activePassiveIds?: readonly string[]
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly vitals: EntityVitalsSystem
  readonly resetAgileCooldown: () => void
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
}): void {
  const ce = input.player.combatEntity
  if (!ce.alive) return
  const out = input.runtime.step({
    dtSec: input.dtSeconds,
    inCombat: input.inCombat,
    activePassiveIds: input.activePassiveIds,
    playerMaxHp: ce.maxHp,
    playerMaxMp: ce.maxMp,
    playerCurrentWard: ce.currentWard + (ce.externalWard?.amount ?? 0),
  })
  if (out.expireSoDuongWardAmount > 0) {
    input.vitals.expireExternalWardAmount(ce, out.expireSoDuongWardAmount, 'xinfa_so_duong_ward')
  }
  if (out.grantWard > 0) {
    input.vitals.grantExternalWard(ce, out.grantWard, 'xinfa_kim_chung_ward')
  }
  if (out.healHp > 0) input.vitals.applyHealing(ce, out.healHp, 'healing', 'xinfa_v34_step')
  if (out.restoreMp > 0) {
    const mpAmt = computeScaledMpRestore(out.restoreMp, ce.stats.healingEffectivenessPercent)
    input.vitals.applyRealtimeRegen(ce, { mp: mpAmt }, 'xinfa_v34_step')
  }
  if (out.resetAgileCooldown) input.resetAgileCooldown()
  if (out.tryCleanseSingleDebuff && input.timedStatuses && input.timedStatuses.cleanseDebuffsByCount(input.player.id, 1, ce, input.vitals) > 0) input.runtime.notifyTayTuyDebuffCleansed()

  for (const tick of out.vanDocDotTicks) {
    const target = input.enemies.find((e) => e.id === tick.targetId && e.combatEntity.alive && e.actorState !== 'dead')
    if (!target) continue
    const baseInt = Math.max(12, Math.round((ce.stats.internalPower ?? ce.stats.might) * 0.14))
    const dotDmg = Math.max(4, Math.round(baseInt * tick.stacks))
    const floorHp = Math.max(target.spawnSpec.isImmortalDummy ? 1 : 0, target.nonLethalMinHp ?? 0)
    if (input.applyDamageToEnemy) {
      input.applyDamageToEnemy(target, dotDmg, floorHp)
    } else {
      input.vitals.applyDirectDamage(target.combatEntity, dotDmg, 'dot', input.player.id, floorHp)
      input.onEnemyDamaged?.(target)
    }
  }
}

export function applyXinfaAutoHitWorldEffects(input: {
  readonly outcome: XinfaAutoHitOutcome
  readonly player: XinfaCombatPlayerRef
  readonly target: WorldEnemyActor
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly applyBonusDamage?: (target: WorldEnemyActor, damage: number) => void
}): void {
  const { outcome, player, target, vitals, timedStatuses } = input
  if (outcome.healHp > 0 && player.combatEntity.alive) {
    vitals.applyHealing(player.combatEntity, outcome.healHp, 'healing', 'xinfa_v34_hit')
  }
  if (outcome.restoreMp > 0 && player.combatEntity.alive) {
    const mpAmt = computeScaledMpRestore(outcome.restoreMp, player.combatEntity.stats.healingEffectivenessPercent)
    vitals.applyRealtimeRegen(player.combatEntity, { mp: mpAmt }, 'xinfa_v34_hit')
  }
  if (outcome.bonusYinPulseDamage > 0 && target.combatEntity.alive) {
    if (input.applyBonusDamage) input.applyBonusDamage(target, outcome.bonusYinPulseDamage)
    else vitals.applyDirectDamage(target.combatEntity, outcome.bonusYinPulseDamage, 'damage', player.id, target.spawnSpec.isImmortalDummy ? 1 : 0)
  }
  if (!target.combatEntity.alive || !timedStatuses) return
  if (outcome.applyDefShredFraction > 0) {
    timedStatuses.applyArmorShred(target.id, outcome.applyDefShredFraction, outcome.applyDefShredDurationSec)
  }
  if (outcome.applySlowFraction > 0) {
    timedStatuses.applySlow(target.id, outcome.applySlowFraction, outcome.applySlowDurationSec)
  }
  if (outcome.applyAttackSlowFraction > 0) {
    timedStatuses.applyAttackSlow(target.id, outcome.applyAttackSlowFraction, outcome.applySlowDurationSec)
  }
}

function applyKimCangWardBreakShockwave(input: {
  readonly outcome: XinfaDamagedOutcome
  readonly player: XinfaCombatPlayerRef
  readonly allEnemies: readonly WorldEnemyActor[]
  readonly pxPerMeter?: number
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly minTargetHp: number
  readonly nextSeq?: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
}): void {
  const { outcome, player, allEnemies, vitals, timedStatuses } = input
  if (outcome.wardBreakShockwaveDamage <= 0 || outcome.wardBreakShockwaveRadiusPx <= 0) return
  if (input.nextSeq && input.pushVfx) {
    input.pushVfx(
      buildCalloutVfxEvent({
        seq: input.nextSeq(),
        burstKind: 'activity_callout',
        labelText: 'Kim Cang Nộ Mục!',
        position: player.position,
        element: 'metal',
      }),
    )
  }
  for (const enemy of allEnemies) {
    if (!enemy.combatEntity.alive || enemy.actorState === 'dead') continue
    if (!isPointWithinWorldCirclePx46(player.position, enemy.position, outcome.wardBreakShockwaveRadiusPx, input.pxPerMeter)) continue
    const floorHp = Math.max(enemy.spawnSpec.isImmortalDummy ? 1 : 0, enemy.nonLethalMinHp ?? 0, input.minTargetHp)
    if (input.applyDamageToEnemy) {
      input.applyDamageToEnemy(enemy, outcome.wardBreakShockwaveDamage, floorHp)
    } else {
      vitals.applyDirectDamage(enemy.combatEntity, outcome.wardBreakShockwaveDamage, 'damage', player.id, floorHp)
      input.onEnemyDamaged?.(enemy)
    }
    if (outcome.wardBreakStaggerSec > 0 && enemy.combatEntity.alive) {
      timedStatuses?.applyStagger({ target: enemy, staggerSec: outcome.wardBreakStaggerSec })
    }
  }
}

function applyXinfaDamagedWorldEffects(input: {
  readonly outcome: XinfaDamagedOutcome
  readonly player: XinfaCombatPlayerRef
  readonly allEnemies: readonly WorldEnemyActor[]
  readonly pxPerMeter?: number
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly minTargetHp: number
  readonly nextSeq?: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
}): void {
  const { outcome, player, vitals, timedStatuses } = input
  const ce = player.combatEntity
  if (!ce.alive) return
  if (outcome.healHp > 0) vitals.applyHealing(ce, outcome.healHp, 'healing', 'xinfa_v34_damaged')
  if (outcome.restoreMp > 0) {
    const mpAmt = computeScaledMpRestore(outcome.restoreMp, ce.stats.healingEffectivenessPercent)
    vitals.applyRealtimeRegen(ce, { mp: mpAmt }, 'xinfa_v34_damaged')
  }
  if (outcome.grantWard > 0) {
    vitals.grantExternalWard(ce, outcome.grantWard, 'xinfa_so_duong_ward')
  }
  if (outcome.cleanseSlowAndPoison && timedStatuses) {
    timedStatuses.cleanseSlowAndPoison(player.id)
  }
  applyKimCangWardBreakShockwave(input)
}

export function tryTriggerQuyTucLethalSave(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly player: XinfaCombatPlayerRef
  readonly allEnemies: readonly WorldEnemyActor[]
  readonly activePassiveIds?: readonly string[]
  readonly collisionWorld?: WorldCollisionWorld
  readonly vitals: EntityVitalsSystem
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  const ce = input.player.combatEntity
  const res = input.runtime.tryTriggerQuyTucRevive({
    activePassiveIds: input.activePassiveIds,
    playerMaxHp: ce.maxHp,
    playerMaxMp: ce.maxMp,
  })
  if (!res.triggered) return false
  input.vitals.surviveLethalHit(ce, res.healHp, res.restoreMp, 'quy_tuc_phuc_sinh')
  input.player.iFrameRemainingSec = Math.max(input.player.iFrameRemainingSec ?? 0, res.invulnDurationSec)
  input.pushVfx(
    buildCalloutVfxEvent({
      seq: input.nextSeq(),
      burstKind: 'activity_callout',
      labelText: 'Quy Tức Phục Sinh!',
      position: input.player.position,
      element: 'fire',
    }),
  )
  const zonePxPerMeter = input.collisionWorld?.getZonePxPerMeter()
  for (const enemy of input.allEnemies) {
    if (!enemy.combatEntity.alive || enemy.actorState === 'dead' || enemy.spawnSpec.isImmortalDummy) continue
    const delta = worldGroundDeltaMeters(enemy.position.x - input.player.position.x, enemy.position.y - input.player.position.y, zonePxPerMeter)
    if (delta.distM > px46ToMeters(res.knockbackRadiusPx)) continue
    const dirWx = delta.distM > 1e-4 ? delta.dwx / delta.distM : 1
    const dirWz = delta.distM > 1e-4 ? delta.dwz / delta.distM : 0
    const kbDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, px46ToMeters(res.knockbackPx), zonePxPerMeter)
    const desired = { x: enemy.position.x + kbDelta.dxPx, y: enemy.position.y + kbDelta.dyPx }
    const clamped = input.collisionWorld
      ? input.collisionWorld.clampWalkableStep(enemy.position, desired, Math.max(12, enemy.bodyRadiusPx ?? 14))
      : desired
    enemy.position.x = clamped.x
    enemy.position.y = clamped.y
  }
  return true
}

export function applyHazardDamageWithXinfaResists(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly activePassiveIds?: readonly string[]
  readonly playerEntity: CombatEntity
  readonly rawDamage: number
  readonly isPoisonHazard: boolean
  readonly isPoisonImmune?: boolean
  readonly incomingPianxiang: PianxiangId
  readonly reason: 'dot' | 'damage'
  readonly sourceId: string
  readonly minFloorHp: number
  readonly vitals: EntityVitalsSystem
}): { readonly applied: number; readonly totalAbsorbedAndDamage: number; readonly manaShieldAbsorbed: number; readonly wardBrokeNow: boolean; readonly mods: XinfaIncomingDamageModifiers } {
  const ce = input.playerEntity
  const mpRatio = ce.maxMp > 0 ? ce.currentMp / ce.maxMp : 0
  const mods = input.runtime.evaluateIncomingDamageModifiers({
    activePassiveIds: input.activePassiveIds,
    incomingPianxiang: input.incomingPianxiang,
    isPoisonHazard: input.isPoisonHazard,
    playerMpRatio: mpRatio,
  })
  if (input.isPoisonHazard && (mods.immuneToPoisonHazard || input.isPoisonImmune)) {
    return { applied: 0, totalAbsorbedAndDamage: 0, manaShieldAbsorbed: 0, wardBrokeNow: false, mods }
  }
  const drMult = Math.max(0.25, 1 - Math.max(-0.5, Math.min(0.75, ce.stats.finalDamageReductionPercent ?? 0)))
  const neiDefMult = Math.max(0.25, 1 - Math.max(0, Math.min(0.75, ce.stats.armorMitigationPercent ?? 0)))
  const pxRes =
    input.incomingPianxiang === 'du'
      ? ce.stats.woodResistance
      : input.incomingPianxiang === 'yin'
        ? ce.stats.waterResistance
        : input.incomingPianxiang === 'rou'
          ? ce.stats.earthResistance
          : input.incomingPianxiang === 'gang'
            ? ce.stats.metalResistance
            : ce.stats.fireResistance
  const elemResMult = 1 / (1 + Math.max(0, pxRes ?? 0) / 180)
  const rawScaled = input.rawDamage * mods.damageMultiplier * drMult * neiDefMult * elemResMult
  const scaledDmg = input.rawDamage > 0 && mods.damageMultiplier > 0 ? Math.max(1, Math.round(rawScaled)) : 0
  if (scaledDmg <= 0) return { applied: 0, totalAbsorbedAndDamage: 0, manaShieldAbsorbed: 0, wardBrokeNow: false, mods }
  const wardBefore = ce.currentWard + (ce.externalWard?.amount ?? 0)
  const res = input.vitals.resolveLandedHitAbsorbAndDamage(ce, {
    incomingDamage: scaledDmg,
    manaShieldFraction: mods.manaShieldFraction,
    ...(mods.manaShieldMaxMpFraction !== undefined ? { manaShieldMaxMpFraction: mods.manaShieldMaxMpFraction } : {}),
    ...(mods.manaShieldDamagePerMp !== undefined ? { manaShieldDamagePerMp: mods.manaShieldDamagePerMp } : {}),
    ...(mods.manaShieldMinMpFloorFraction !== undefined ? { manaShieldMinMpFloorFraction: mods.manaShieldMinMpFloorFraction } : {}),
    reason: input.reason,
    sourceId: input.sourceId,
    minTargetHp: input.minFloorHp,
  })
  const wardAfter = ce.currentWard + (ce.externalWard?.amount ?? 0)
  const wardBrokeNow = wardBefore > 0 && wardAfter <= 0
  const totalAbsorbedAndDamage = res.hpDamage + res.wardAbsorbed + res.externalWardAbsorbed + res.earthArmorAbsorbed
  return { applied: res.hpDamage, totalAbsorbedAndDamage, manaShieldAbsorbed: res.manaShieldAbsorbed, wardBrokeNow, mods }
}

export function buildXinfaLiveStatModifiersForPlayer(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly player: XinfaCombatPlayerRef
  readonly m2Context: WorldCombatM2Context | null
}): StatModifier[] {
  const ce = input.player.combatEntity
  const mpRatio = ce.maxMp > 0 ? ce.currentMp / ce.maxMp : 0
  const hasWard = ce.currentWard > 0 || (ce.externalWard?.amount ?? 0) > 0
  return input.runtime.buildLiveCombatStatModifiers({
    activePassiveIds: input.m2Context?.xinfaAutoActivePassiveIds,
    mainScrollId: input.m2Context?.v3MainScrollId ?? undefined,
    playerMpRatio: mpRatio,
    playerHasWard: hasWard,
    cleanPerfectChuThienCount: readCleanPerfectChuThienCount(input.m2Context),
  })
}

export function applyXinfaDodgeOrParryWorldEffects(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly kind: 'dodge'
  readonly activePassiveIds?: readonly string[]
  readonly player: XinfaCombatPlayerRef
  readonly vitals: EntityVitalsSystem
}): void {
  const ce = input.player.combatEntity
  if (!ce.alive) return
  const out = input.runtime.onPlayerDodgedOrParried({
    kind: input.kind,
    activePassiveIds: input.activePassiveIds,
    playerMaxHp: ce.maxHp,
    playerMaxMp: ce.maxMp,
  })
  if (out.restoreMp > 0) {
    const mpAmt = computeScaledMpRestore(out.restoreMp, ce.stats.healingEffectivenessPercent)
    input.vitals.applyRealtimeRegen(ce, { mp: mpAmt }, `xinfa_v34_${input.kind}`)
  }
  if (out.grantWard > 0) {
    input.vitals.grantExternalWard(ce, out.grantWard, 'xinfa_so_duong_ward')
  }
}

export function applyXinfaCastStartedWorldEffects(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly slotId: SkillSlotId
  readonly castGroupId: string
  readonly activePassiveIds?: readonly string[]
  readonly player: XinfaCombatPlayerRef
  readonly vitals: EntityVitalsSystem
}): void {
  const ce = input.player.combatEntity
  const out = input.runtime.onPlayerCastStarted({
    slotId: input.slotId,
    castGroupId: input.castGroupId,
    activePassiveIds: input.activePassiveIds,
    playerMaxMp: ce.maxMp,
  })
  if (out.restoreMp > 0 && ce.alive) {
    const mpAmt = computeScaledMpRestore(out.restoreMp, ce.stats.healingEffectivenessPercent)
    input.vitals.applyRealtimeRegen(ce, { mp: mpAmt }, 'xinfa_v34_cast')
  }
}

export function applyXinfaKillRewardWorldEffects(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly activePassiveIds?: readonly string[]
  readonly player: XinfaCombatPlayerRef | null
  readonly vitals: EntityVitalsSystem
  readonly resetAgileCooldown: () => void
}): void {
  const ce = input.player?.combatEntity
  if (!ce || !ce.alive) return
  const out = input.runtime.onPlayerEnemyKilled({
    activePassiveIds: input.activePassiveIds,
    playerMaxHp: ce.maxHp,
    playerMaxMp: ce.maxMp,
  })
  if (out.resetAgileCooldown) input.resetAgileCooldown()
  if (out.healHp > 0) input.vitals.applyHealing(ce, out.healHp, 'healing', 'thap_bo_kill')
  if (out.restoreMp > 0) {
    const mpAmt = computeScaledMpRestore(out.restoreMp, ce.stats.healingEffectivenessPercent)
    input.vitals.applyRealtimeRegen(ce, { mp: mpAmt }, 'thap_bo_kill')
  }
}

export function evaluateWorldPlayerPreHitV34(input: {
  readonly runtime?: XinfaPassiveRuntimeV34
  readonly activePassiveIds: readonly string[]
  readonly mainScrollId?: string | null
  readonly skillSlotId: SkillSlotId
  readonly skillPianxiang: PianxiangId
  readonly castGroupId?: string
  readonly target: { readonly id: string; readonly brokenRemainingSec?: number }
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly playerEntity: CombatEntity
  readonly isCounterHit: boolean
}): {
  readonly distinctDebuffs: number
  readonly extraDamageMult: number
  readonly extraCritRate: number
  readonly sucTheStacks: number
  readonly canTriggerMultiHit: boolean
  readonly forceMultiHit: boolean
  readonly forceGuaranteedCrit?: boolean
  readonly guaranteedCritMinMultiplier?: number
} {
  const rt = input.runtime
  const distinctDebuffs = countDistinctTargetDebuffsV34(
    input.target,
    input.timedStatuses,
    rt?.getVanDocStacks(input.target.id) ?? 0,
    rt?.getBanNhuocStacks(input.target.id) ?? 0,
  )
  if (!rt) {
    return {
      distinctDebuffs,
      extraDamageMult: 1,
      extraCritRate: 0,
      sucTheStacks: 0,
      canTriggerMultiHit: true,
      forceMultiHit: false,
    }
  }
  const targetIsSlowed =
    (input.timedStatuses?.getSlowFraction(input.target.id) ?? 0) > 0 ||
    (input.timedStatuses?.getAttackSlowFraction(input.target.id) ?? 0) > 0
  const mpRatio = input.playerEntity.maxMp > 0 ? input.playerEntity.currentMp / input.playerEntity.maxMp : 0
  const pre = rt.evaluatePreHit({
    activePassiveIds: input.activePassiveIds,
    mainScrollId: input.mainScrollId,
    skillSlotId: input.skillSlotId,
    skillPianxiang: input.skillPianxiang,
    castGroupId: input.castGroupId,
    targetId: input.target.id,
    targetIsSlowed,
    playerMpRatio: mpRatio,
    isCounterHit: input.isCounterHit,
  })
  return {
    distinctDebuffs,
    extraDamageMult: 1 + pre.extraTotalDamagePct,
    extraCritRate: pre.extraCritRate,
    sucTheStacks: pre.sucTheStacksUsed,
    canTriggerMultiHit: pre.canTriggerMultiHit,
    forceMultiHit: pre.forceGuaranteedMultiHit,
    forceGuaranteedCrit: pre.forceGuaranteedCrit,
    guaranteedCritMinMultiplier: pre.guaranteedCritMinMultiplier,
  }
}

export function evaluateWorldIncomingV34(input: {
  readonly runtime?: XinfaPassiveRuntimeV34
  readonly activePassiveIds: readonly string[]
  readonly element: string
  readonly playerEntity: CombatEntity
}): XinfaIncomingDamageModifiers | undefined {
  if (!input.runtime) return undefined
  const mpRatio = input.playerEntity.maxMp > 0 ? input.playerEntity.currentMp / input.playerEntity.maxMp : 0
  return input.runtime.evaluateIncomingDamageModifiers({
    activePassiveIds: input.activePassiveIds,
    incomingPianxiang: mapElementToPianxiangV34(input.element),
    playerMpRatio: mpRatio,
  })
}

export function triggerXinfaPlayerDamagedWorldEffects(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly activePassiveIds?: readonly string[]
  readonly mainScrollId?: string | null
  readonly player: XinfaCombatPlayerRef
  readonly allEnemies: readonly WorldEnemyActor[]
  readonly pxPerMeter?: number
  readonly totalWardBefore?: number
  readonly wardBrokeNow?: boolean
  readonly wasParry: boolean
  readonly playerGenGu: number
  readonly damageTaken?: number
  readonly isHeavyHit?: boolean
  readonly manaShieldAbsorbed?: number
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly minTargetHp: number
  readonly nextSeq?: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
}): void {
  const ce = input.player.combatEntity
  if (!ce.alive) return
  const totalWardAfter = ce.currentWard + (ce.externalWard?.amount ?? 0)
  const wardBrokeNow = input.wardBrokeNow ?? ((input.totalWardBefore ?? 0) > 0 && totalWardAfter <= 0)
  const outcome = input.runtime.onPlayerDamaged({
    activePassiveIds: input.activePassiveIds,
    mainScrollId: input.mainScrollId,
    wardBrokeNow,
    wasParry: input.wasParry,
    playerCurrentHp: ce.currentHp,
    playerMaxHp: ce.maxHp,
    playerMaxMp: ce.maxMp,
    playerGenGu: input.playerGenGu,
    damageTaken: input.damageTaken,
    isHeavyHit: input.isHeavyHit,
    manaShieldAbsorbed: input.manaShieldAbsorbed,
  })
  applyXinfaDamagedWorldEffects({
    outcome,
    player: input.player,
    allEnemies: input.allEnemies,
    pxPerMeter: input.pxPerMeter,
    vitals: input.vitals,
    timedStatuses: input.timedStatuses,
    minTargetHp: input.minTargetHp,
    nextSeq: input.nextSeq,
    pushVfx: input.pushVfx,
    applyDamageToEnemy: input.applyDamageToEnemy,
    onEnemyDamaged: input.onEnemyDamaged,
  })
}

function computePlayerSlotMpDiscountAndTalentMult(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly m2Bridge: WorldCombatM2Bridge
  readonly m2Context: WorldCombatM2Context | null
  readonly slotId: SkillSlotId
  readonly skillId: string
}): { readonly extraAutoDiscount: number; readonly mpCostReductionRate: number; readonly talentMpMultiplier: number } {
  const talentMpMultiplier = input.m2Context
    ? input.m2Bridge.talentState.getSkillCastModifiers(
        new Set(input.m2Context.progression.selectedTalentIds),
        input.slotId,
      ).mpCostMultiplier
    : 1
  const v3Meta = resolveV3MartialSkill(input.skillId, input.m2Context?.sectRegistry)
  const extraAutoDiscount =
    input.slotId === 'auto'
      ? input.runtime.computeExtraAutoMpDiscount({
          activePassiveIds: input.m2Context?.xinfaAutoActivePassiveIds,
          isOriginBasicSkill: v3Meta?.sourceKind === 'basic_origin',
          cleanPerfectChuThienCount: readCleanPerfectChuThienCount(input.m2Context),
        })
      : 0
  const baseReduction =
    input.m2Bridge.getLastLiveAssembledStats()?.mpCostReductionRate ??
    input.m2Context?.getV3AssembledStats?.()?.mpCostReductionRate ??
    0
  return {
    extraAutoDiscount,
    mpCostReductionRate: Math.min(0.5, baseReduction + extraAutoDiscount),
    talentMpMultiplier,
  }
}

export function resolvePlayerSlotMpCostModifiers(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly m2Bridge: WorldCombatM2Bridge
  readonly m2Context: WorldCombatM2Context | null
  readonly slotId: SkillSlotId
  readonly skillId: string
}): { readonly extraMpReduction: number; readonly talentMpMultiplier: number } {
  const { extraAutoDiscount, talentMpMultiplier } = computePlayerSlotMpDiscountAndTalentMult(input)
  return { extraMpReduction: extraAutoDiscount, talentMpMultiplier }
}

export function resolvePlayerSlotEffectiveMpCost(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly m2Bridge: WorldCombatM2Bridge
  readonly m2Context: WorldCombatM2Context | null
  readonly slotId: SkillSlotId
  readonly skill: CombatSkillDef
  readonly extraMpMultiplier?: number
}): number {
  const { mpCostReductionRate, talentMpMultiplier } = computePlayerSlotMpDiscountAndTalentMult({
    runtime: input.runtime,
    m2Bridge: input.m2Bridge,
    m2Context: input.m2Context,
    slotId: input.slotId,
    skillId: input.skill.skillId,
  })
  const discounted = computeEffectiveMpCost(input.skill.mpCost, mpCostReductionRate)
  const safeMult = Number.isFinite(talentMpMultiplier) && talentMpMultiplier > 0 ? talentMpMultiplier : 1
  const chainMult = typeof input.extraMpMultiplier === 'number' && input.extraMpMultiplier > 0 ? input.extraMpMultiplier : 1
  return Math.ceil(discounted * safeMult * chainMult)
}

export function evaluatePlayerSkillCastEligibility(input: {
  readonly runtime: XinfaPassiveRuntimeV34
  readonly m2Bridge: WorldCombatM2Bridge
  readonly m2Context: WorldCombatM2Context | null
  readonly player: XinfaCombatPlayerRef
  readonly slotId: SkillSlotId
  readonly skill: CombatSkillDef
  readonly requiredWeapon: WeaponQualificationKey
  readonly defeatTelemetry: CombatDefeatTelemetry
  readonly nowMs: number
  readonly extraMpMultiplier?: number
}): { readonly allowed: boolean; readonly effectiveMpCost: number } {
  const { mpCostReductionRate, talentMpMultiplier } = computePlayerSlotMpDiscountAndTalentMult({
    runtime: input.runtime,
    m2Bridge: input.m2Bridge,
    m2Context: input.m2Context,
    slotId: input.slotId,
    skillId: input.skill.skillId,
  })
  const chainMult = typeof input.extraMpMultiplier === 'number' && input.extraMpMultiplier > 0 ? input.extraMpMultiplier : 1
  const v3Entry = resolveV3MartialSkill(input.skill.skillId, input.m2Context?.sectRegistry)
  const betrayedSectIds = input.m2Context?.sect?.betrayalRecords.map((b) => b.sectId)
  const castCheck = evaluateRuntimeSkillCast({
    slotId: input.slotId,
    skill: input.skill,
    requiredWeapon: input.requiredWeapon,
    equippedWeapon: resolveEquippedWeaponQualification(input.m2Context?.equipment, Boolean(input.m2Context?.equipmentSuppressed)),
    isSkillLearned: true,
    activeSectId: input.m2Context?.sect?.activeSectId ?? null,
    sectExclusiveAffiliation: v3Entry?.sectExclusiveAffiliation ?? null,
    betrayedSectIds,
    currentMp: input.player.combatEntity.currentMp,
    mpCostReductionRate,
    talentMpMultiplier: talentMpMultiplier * chainMult,
    cooldownRemainingSec: 0,
    isSilenced: false,
  })
  const effectiveMpCost = castCheck.effectiveMpCost
  if (!castCheck.allowed || input.player.combatEntity.currentMp < effectiveMpCost) {
    input.defeatTelemetry.recordOutOfManaCastFailure({
      skillId: input.skill.skillId,
      slotId: input.slotId,
      requiredMp: effectiveMpCost,
      currentMp: input.player.combatEntity.currentMp,
      timestampMs: input.nowMs,
    })
    return { allowed: false, effectiveMpCost }
  }
  return { allowed: true, effectiveMpCost }
}
