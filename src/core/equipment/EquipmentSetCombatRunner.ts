// Executes all 36 [2/4/6] Set activeBonuses in real-time seconds (Ch. #12).
// Handles cooldowns, timed buff StatModifiers, periodic shield/bursts, combo stacks, and procs.

import type { SkillSlotId } from '../contracts/combat'
import type { EquipmentSlice, SetActiveBonusDescriptor } from '../contracts/equipment'
import type { ResolvedCombatStats, StatModifier } from '../contracts/stats'
import { resolveEquippedSets } from './EquipmentSystem'

export interface EquipmentSetProcEffects {
  readonly bonusDamage: number
  readonly healHp: number
  readonly restoreMp: number
  readonly shieldWard: number
  readonly agileCooldownReduceSec: number
  readonly triggeredEffectIds: readonly string[]
}

const EMPTY_PROC_EFFECTS: EquipmentSetProcEffects = {
  bonusDamage: 0,
  healHp: 0,
  restoreMp: 0,
  shieldWard: 0,
  agileCooldownReduceSec: 0,
  triggeredEffectIds: [],
}

function resolveScaleBase(
  source: SetActiveBonusDescriptor['scaleSource'],
  stats: ResolvedCombatStats,
): number {
  const highestElem = Math.max(
    stats.woodPower,
    stats.firePower,
    stats.earthPower,
    stats.metalPower,
    stats.waterPower,
    stats.primordialPower,
  )
  if (source === 'physical') return stats.might
  if (source === 'elemental') return highestElem
  if (source === 'highest') return Math.max(stats.might, highestElem)
  if (source === 'max_hp') return stats.maxHp
  return stats.maxMp
}

export class EquipmentSetCombatRunner {
  private unlocked: readonly SetActiveBonusDescriptor[] = []
  private readonly cooldowns = new Map<string, number>()
  private readonly activeBuffs = new Map<string, { readonly bonus: SetActiveBonusDescriptor; remainingSec: number }>()

  private critCounter = 0
  private reactionCounter = 0
  private distinctSkillSlots = new Set<SkillSlotId>()
  private langBaPrimed = false
  private banThachPeriodicSec = 0
  private banThachShieldActiveSec = 0
  private kimCangWindowSec = 0
  private kimCangRecentDamage = 0
  private delayedAfterimagePendingSec = 0
  private delayedAfterimageDamage = 0
  private bleedRemainingSec = 0
  private bleedDps = 0
  private frostZoneRemainingSec = 0
  private frostZoneDps = 0
  private lastMixedKind: 'auto' | 'skill' | null = null

  syncFromEquipment(slice: EquipmentSlice): void {
    const resolved = resolveEquippedSets(slice)
    this.unlocked = resolved.activeSets.flatMap((s) => s.unlockedBonuses)
  }

  getUnlockedEffectIds(): readonly string[] {
    return this.unlocked.map((b) => b.effectId)
  }

  getActiveBuffModifiers(): StatModifier[] {
    const mods: StatModifier[] = []
    for (const entry of this.activeBuffs.values()) {
      mods.push(...entry.bonus.passiveModifiers)
    }
    return mods
  }

  private tryTrigger(bonus: SetActiveBonusDescriptor): boolean {
    if ((this.cooldowns.get(bonus.effectId) ?? 0) > 0) return false
    if (bonus.cooldownSec > 0) {
      this.cooldowns.set(bonus.effectId, bonus.cooldownSec)
    }
    if (bonus.durationSec > 0 && bonus.passiveModifiers.length > 0) {
      this.activeBuffs.set(bonus.effectId, { bonus, remainingSec: bonus.durationSec })
    }
    return true
  }

  private advanceTimerMaps(dt: number): void {
    for (const [id, rem] of this.cooldowns.entries()) {
      if (rem <= dt) this.cooldowns.delete(id)
      else this.cooldowns.set(id, rem - dt)
    }
    for (const [id, entry] of this.activeBuffs.entries()) {
      entry.remainingSec -= dt
      if (entry.remainingSec <= 0) this.activeBuffs.delete(id)
    }
    if (this.kimCangWindowSec > 0) {
      this.kimCangWindowSec = Math.max(0, this.kimCangWindowSec - dt)
      if (this.kimCangWindowSec === 0) this.kimCangRecentDamage = 0
    }
  }

  private stepSustainedEffects(
    dt: number,
    stats: ResolvedCombatStats,
  ): { bonusDamage: number; shieldWard: number; triggered: string[] } {
    let bonusDamage = 0
    let shieldWard = 0
    const triggered: string[] = []

    if (this.delayedAfterimagePendingSec > 0) {
      this.delayedAfterimagePendingSec = Math.max(0, this.delayedAfterimagePendingSec - dt)
      if (this.delayedAfterimagePendingSec === 0 && this.delayedAfterimageDamage > 0) {
        bonusDamage += this.delayedAfterimageDamage
        this.delayedAfterimageDamage = 0
        triggered.push('lang_ba_6_detonate')
      }
    }

    if (this.bleedRemainingSec > 0) {
      const tick = Math.min(this.bleedRemainingSec, dt)
      this.bleedRemainingSec -= tick
      bonusDamage += this.bleedDps * tick
    }

    if (this.frostZoneRemainingSec > 0) {
      const tick = Math.min(this.frostZoneRemainingSec, dt)
      this.frostZoneRemainingSec -= tick
      bonusDamage += this.frostZoneDps * tick
    }

    const banThach6 = this.unlocked.find((b) => b.effectId === 'ban_thach_6')
    if (banThach6) {
      const out = this.stepBanThachPeriodic(dt, banThach6, stats)
      bonusDamage += out.bonusDamage
      shieldWard += out.shieldWard
      triggered.push(...out.triggered)
    }
    return { bonusDamage, shieldWard, triggered }
  }

  private stepBanThachPeriodic(
    dt: number,
    bonus: SetActiveBonusDescriptor,
    stats: ResolvedCombatStats,
  ): { bonusDamage: number; shieldWard: number; triggered: string[] } {
    let bonusDamage = 0
    let shieldWard = 0
    const triggered: string[] = []
    if (this.banThachShieldActiveSec > 0) {
      this.banThachShieldActiveSec = Math.max(0, this.banThachShieldActiveSec - dt)
      if (this.banThachShieldActiveSec === 0) {
        bonusDamage += resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
        triggered.push('ban_thach_6_burst')
      }
    }
    this.banThachPeriodicSec += dt
    if (this.banThachPeriodicSec >= 5 && this.tryTrigger(bonus)) {
      this.banThachPeriodicSec = 0
      this.banThachShieldActiveSec = 4
      shieldWard += stats.maxHp * 0.1
      triggered.push('ban_thach_6')
    }
    return { bonusDamage, shieldWard, triggered }
  }

  step(dtSeconds: number, stats: ResolvedCombatStats): EquipmentSetProcEffects {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0
    if (dt <= 0) return EMPTY_PROC_EFFECTS
    this.advanceTimerMaps(dt)
    const out = this.stepSustainedEffects(dt, stats)
    return {
      bonusDamage: Math.round(out.bonusDamage * 100) / 100,
      healHp: 0,
      restoreMp: 0,
      shieldWard: Math.round(out.shieldWard * 100) / 100,
      agileCooldownReduceSec: 0,
      triggeredEffectIds: out.triggered,
    }
  }

  onSkillCast(slotId: SkillSlotId, stats: ResolvedCombatStats): EquipmentSetProcEffects {
    let bonusDamage = 0
    let healHp = 0
    let restoreMp = 0
    const triggered: string[] = []

    const isAuto = slotId === 'auto'
    const kind = isAuto ? 'auto' : 'skill'
    const alternated = this.lastMixedKind !== null && this.lastMixedKind !== kind
    this.lastMixedKind = kind
    this.distinctSkillSlots.add(slotId)

    for (const bonus of this.unlocked) {
      const id = bonus.effectId
      if (id === 'lang_ba_2' && slotId === 'agile' && this.tryTrigger(bonus)) {
        this.langBaPrimed = true
        triggered.push(id)
      } else if ((id === 'ngu_khi_2' || id === 'han_suong_2') && !isAuto && this.tryTrigger(bonus)) {
        restoreMp += id === 'ngu_khi_2' ? resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff : 0
        triggered.push(id)
      } else if (id === 'am_duong_2' && alternated && this.tryTrigger(bonus)) {
        restoreMp += resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
        triggered.push(id)
      } else if (id === 'can_khon_4' && this.distinctSkillSlots.size >= 3 && this.tryTrigger(bonus)) {
        this.distinctSkillSlots.clear()
        bonusDamage += resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
        triggered.push(id)
      } else if (id === 'can_khon_6' && slotId === 'ultimate' && this.tryTrigger(bonus)) {
        bonusDamage += resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
        healHp += stats.maxHp * 0.05
        restoreMp += stats.maxMp * 0.05
        triggered.push(id)
      }
    }

    return { bonusDamage, healHp, restoreMp, shieldWard: 0, agileCooldownReduceSec: 0, triggeredEffectIds: triggered }
  }

  private tryApplyOnHitBonus(
    bonus: SetActiveBonusDescriptor,
    targetHasSeal: boolean,
    targetTelegraphing: boolean,
    playerHasWard: boolean,
    stats: ResolvedCombatStats,
  ): { bonusDamage: number; healHp: number; triggered: boolean } {
    if (bonus.effectId === 'ngu_khi_4' && !targetHasSeal) return { bonusDamage: 0, healHp: 0, triggered: false }
    if (bonus.effectId === 'pha_tran_4' && !targetTelegraphing) return { bonusDamage: 0, healHp: 0, triggered: false }
    if (bonus.effectId === 'kim_cang_4' && !playerHasWard) return { bonusDamage: 0, healHp: 0, triggered: false }
    if (!this.tryTrigger(bonus)) return { bonusDamage: 0, healHp: 0, triggered: false }
    const bonusDamage = bonus.damageScaleCoeff > 0 ? resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff : 0
    const healHp = bonus.effectId === 'du_hiep_6' ? stats.maxHp * 0.05 : 0
    return { bonusDamage, healHp, triggered: true }
  }

  private tryApplyOnCritBonus(
    bonus: SetActiveBonusDescriptor,
    stats: ResolvedCombatStats,
  ): { bonusDamage: number; agileCooldownReduceSec: number; triggered: boolean } {
    if (bonus.effectId === 'kinh_phong_6' && this.critCounter < 3) {
      return { bonusDamage: 0, agileCooldownReduceSec: 0, triggered: false }
    }
    if (!this.tryTrigger(bonus)) return { bonusDamage: 0, agileCooldownReduceSec: 0, triggered: false }
    if (bonus.effectId === 'kinh_phong_6') this.critCounter = 0

    const scaled = resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
    if (bonus.effectId === 'lang_ba_6') {
      this.delayedAfterimagePendingSec = 0.5
      this.delayedAfterimageDamage = scaled
      return { bonusDamage: 0, agileCooldownReduceSec: 0, triggered: true }
    }
    if (bonus.effectId === 'tuyet_anh_4') {
      this.bleedRemainingSec = 3
      this.bleedDps = scaled / 3
      return { bonusDamage: 0, agileCooldownReduceSec: 0, triggered: true }
    }
    return {
      bonusDamage: scaled,
      agileCooldownReduceSec: bonus.effectId === 'tuyet_anh_6' ? 1 : 0,
      triggered: true,
    }
  }

  onHit(input: {
    readonly isCrit: boolean
    readonly targetHasSeal: boolean
    readonly targetTelegraphing: boolean
    readonly playerHasWard: boolean
    readonly stats: ResolvedCombatStats
  }): EquipmentSetProcEffects {
    const { isCrit, targetHasSeal, targetTelegraphing, playerHasWard, stats } = input
    let bonusDamage = 0
    let healHp = 0
    let agileCooldownReduceSec = 0
    const triggered: string[] = []
    if (isCrit) this.critCounter += 1

    for (const bonus of this.unlocked) {
      if (bonus.triggerEvent === 'on_hit') {
        const hitRes = this.tryApplyOnHitBonus(bonus, targetHasSeal, targetTelegraphing, playerHasWard, stats)
        if (hitRes.triggered) {
          bonusDamage += hitRes.bonusDamage
          healHp += hitRes.healHp
          triggered.push(bonus.effectId)
        }
      } else if (bonus.effectId === 'lang_ba_4' && this.langBaPrimed && this.tryTrigger(bonus)) {
        this.langBaPrimed = false
        bonusDamage += resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
        triggered.push(bonus.effectId)
      } else if (isCrit && bonus.triggerEvent === 'on_crit') {
        const critRes = this.tryApplyOnCritBonus(bonus, stats)
        if (critRes.triggered) {
          bonusDamage += critRes.bonusDamage
          agileCooldownReduceSec += critRes.agileCooldownReduceSec
          triggered.push(bonus.effectId)
        }
      }
    }

    return { bonusDamage, healHp, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec, triggeredEffectIds: triggered }
  }

  onReactionTriggered(stats: ResolvedCombatStats): EquipmentSetProcEffects {
    let bonusDamage = 0
    let restoreMp = 0
    const triggered: string[] = []
    this.reactionCounter += 1

    for (const bonus of this.unlocked) {
      if (bonus.triggerEvent !== 'on_reaction_triggered') continue
      if (bonus.effectId === 'am_duong_6' && this.reactionCounter < 2) continue
      if (!this.tryTrigger(bonus)) continue
      if (bonus.effectId === 'am_duong_6') this.reactionCounter = 0
      if (bonus.effectId === 'ngu_khi_6') restoreMp += stats.maxMp * 0.08
      const scaled = resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
      if (bonus.effectId === 'han_suong_6') {
        this.frostZoneRemainingSec = 3
        this.frostZoneDps = scaled / 3
      } else {
        bonusDamage += scaled
      }
      triggered.push(bonus.effectId)
    }

    return { bonusDamage, healHp: 0, restoreMp, shieldWard: 0, agileCooldownReduceSec: 0, triggeredEffectIds: triggered }
  }

  onDamageTaken(
    damageTaken: number,
    playerHasWard: boolean,
    stats: ResolvedCombatStats,
  ): EquipmentSetProcEffects {
    let bonusDamage = 0
    let healHp = 0
    let shieldWard = 0
    const triggered: string[] = []

    this.kimCangWindowSec = 3
    this.kimCangRecentDamage += Math.max(0, damageTaken)

    for (const bonus of this.unlocked) {
      if (bonus.triggerEvent !== 'on_damage_taken') continue
      if (bonus.effectId === 'huyen_thiet_6' && !playerHasWard) continue
      if (bonus.effectId === 'kim_cang_6' && this.kimCangRecentDamage <= stats.maxHp * 0.2) continue
      if (!this.tryTrigger(bonus)) continue

      const scaled = resolveScaleBase(bonus.scaleSource, stats) * bonus.damageScaleCoeff
      if (bonus.scaleSource === 'max_hp') shieldWard += scaled
      else bonusDamage += scaled
      if (bonus.effectId === 'huyen_thiet_6') healHp += stats.maxHp * 0.05
      if (bonus.effectId === 'kim_cang_6') {
        healHp += stats.maxHp * 0.06
        this.kimCangRecentDamage = 0
      }
      triggered.push(bonus.effectId)
    }

    return { bonusDamage, healHp, restoreMp: 0, shieldWard, agileCooldownReduceSec: 0, triggeredEffectIds: triggered }
  }
}
