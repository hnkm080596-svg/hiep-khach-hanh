// Sole authoritative writer of CombatEntity mutable vitals:
// currentHp, currentMp, currentWard, currentEarthArmor, and alive.

import type { CombatEntity } from '../contracts/combat'
import { EventBus } from '../foundation/eventBus'

export type VitalsChangeReason =
  | 'damage'
  | 'dot'
  | 'ward_break'
  | 'healing'
  | 'leech'
  | 'regen'
  | 'reaction'
  | 'reflection'
  | 'survive_lethal'
  | 'ward_spend'
  | 'ward_grant'
  | 'stat_refresh'
  | 'sacrifice'

export interface EntityVitalsChangedEvent {
  readonly type: 'entity_vitals_changed'
  readonly entityId: string
  readonly sourceId?: string
  readonly reason: VitalsChangeReason
  readonly hpBefore: number
  readonly hpAfter: number
  readonly maxHp: number
  readonly wardBefore: number
  readonly wardAfter: number
  readonly maxWard: number
  readonly mpBefore: number
  readonly mpAfter: number
  readonly maxMp: number
  readonly amount: number
  readonly killed: boolean
}

export interface CombatHealEvent {
  readonly type: 'heal'
  readonly sourceId?: string
  readonly targetId: string
  readonly value: number
}

export interface ArmorBrokenEvent {
  readonly type: 'armor_broken'
  readonly entityId: string
  readonly sourceId?: string
  readonly absorbedBeforeBreak: number
}

export type VitalsEventMap = Record<string, unknown> & {
  entity_vitals_changed: EntityVitalsChangedEvent
  heal: CombatHealEvent
  armor_broken: ArmorBrokenEvent
}

export interface VitalsEventSink {
  emit<K extends keyof VitalsEventMap>(event: K, payload: VitalsEventMap[K]): void
}

const ARMOR_BROKEN_ICD_SECONDS = 4.0

export interface LandedAbsorbInput {
  readonly incomingDamage: number
  readonly manaShieldFraction: number
  readonly reason: VitalsChangeReason
  readonly sourceId?: string
  readonly minTargetHp?: number
}

export interface LandedAbsorbResult {
  readonly earthArmorAbsorbed: number
  readonly externalWardAbsorbed: number
  readonly nativeWardAbsorbed: number
  readonly wardAbsorbed: number
  readonly manaShieldAbsorbed: number
  readonly hpDamage: number
  readonly targetKilled: boolean
}

export class EntityVitalsSystem {
  private readonly lastArmorBrokenAtSeconds = new Map<string, number>()

  constructor(
    private readonly eventBus: VitalsEventSink = new EventBus<VitalsEventMap>(),
    private readonly clockSeconds: () => number = () => 0,
  ) {}

  resetCooldowns(): void {
    this.lastArmorBrokenAtSeconds.clear()
  }

  setMaxEarthArmor(target: CombatEntity, max: number): void {
    const safeMax = Number.isFinite(max) ? Math.max(0, max) : 0
    target.maxEarthArmor = safeMax
    if (target.currentEarthArmor > safeMax) target.currentEarthArmor = safeMax
  }

  syncStatCeilings(target: CombatEntity): void {
    const safeUnreduced = Math.max(1, Math.round(target.stats.maxHp))
    target.unreducedMaxHp = safeUnreduced
    const redFrac = Math.min(0.75, Math.max(0, target.effectiveMaxHpReductionFraction ?? 0))
    const safeNextMaxHp = redFrac > 0 ? Math.max(1, Math.round(safeUnreduced * (1 - redFrac))) : safeUnreduced
    const prevMaxHp = Math.max(1, target.maxHp)
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target

    if (safeNextMaxHp !== prevMaxHp) {
      const ratio = target.alive ? Math.max(0, Math.min(1, target.currentHp / prevMaxHp)) : 1
      target.maxHp = safeNextMaxHp
      if (target.alive) target.currentHp = Math.max(1, Math.min(safeNextMaxHp, Math.round(safeNextMaxHp * ratio)))
      if (target.currentHp !== hpBefore) {
        this.emit(target, 'stat_refresh', Math.abs(target.currentHp - hpBefore), hpBefore, wardBefore, mpBefore)
      }
    } else if (target.currentHp > target.maxHp) {
      target.currentHp = target.maxHp
    }

    const safeNextMaxMp = Math.max(0, Math.round(target.stats.maxMp))
    target.maxMp = safeNextMaxMp
    if (target.currentMp > safeNextMaxMp) target.currentMp = safeNextMaxMp
    this.setMaxEarthArmor(target, target.stats.maxEarthArmor)
  }

  setEffectiveMaxHpReduction(target: CombatEntity, fraction: number, sourceId?: string): void {
    const baseMaxHp = Math.max(1, Math.round(target.unreducedMaxHp ?? target.maxHp))
    target.unreducedMaxHp = baseMaxHp
    const safeFrac = Math.min(0.75, Math.max(0, Number.isFinite(fraction) ? fraction : 0))
    const prevMaxHp = target.maxHp
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.effectiveMaxHpReductionFraction = safeFrac
    target.maxHp = safeFrac === 0 ? baseMaxHp : Math.max(1, Math.round(baseMaxHp * (1 - safeFrac)))
    if (target.alive && target.currentHp > target.maxHp) target.currentHp = Math.max(1, target.maxHp)
    if (target.maxHp !== prevMaxHp || target.currentHp !== hpBefore) {
      this.emit(target, 'stat_refresh', Math.abs(target.currentHp - hpBefore), hpBefore, wardBefore, mpBefore, sourceId)
    }
  }

  spendMp(target: CombatEntity, amount: number, sourceId?: string): number {
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    if (safeAmount <= 0) return 0
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.currentMp = Math.max(0, target.currentMp - safeAmount)
    const spent = mpBefore - target.currentMp
    if (spent > 0) this.emit(target, 'stat_refresh', 0, hpBefore, wardBefore, mpBefore, sourceId)
    return spent
  }

  restoreFullHp(target: CombatEntity, reason: VitalsChangeReason = 'regen', sourceId?: string): number {
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.alive = true
    target.currentHp = target.maxHp
    const applied = Math.max(0, target.currentHp - hpBefore)
    if (applied > 0) this.emit(target, reason, applied, hpBefore, wardBefore, mpBefore, sourceId)
    return applied
  }

  respawnAtFraction(target: CombatEntity, fraction: number, sourceId?: string): number {
    const safeFrac = Number.isFinite(fraction) ? Math.max(0.01, Math.min(1, fraction)) : 1
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.alive = true
    target.currentHp =
      safeFrac >= 1 ? target.maxHp : Math.max(1, Math.min(target.maxHp, Math.round(target.maxHp * safeFrac)))
    target.currentMp = target.maxMp
    target.currentWard = 0
    this.emit(target, 'healing', target.currentHp - hpBefore, hpBefore, wardBefore, mpBefore, sourceId)
    return target.currentHp - hpBefore
  }

  markDefeated(target: CombatEntity, sourceId?: string): void {
    if (target.undefeatable) {
      target.currentHp = Math.max(1, target.currentHp)
      target.alive = true
      return
    }
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.currentHp = 0
    target.alive = false
    if (hpBefore !== 0) this.emit(target, 'damage', hpBefore, hpBefore, wardBefore, mpBefore, sourceId)
  }

  reviveFromLethalGuard(target: CombatEntity, minHp = 1, sourceId = 'natal_weapon_guard'): number {
    const safeMinHp = Math.max(1, Math.min(target.maxHp, Math.round(minHp)))
    if (target.alive && target.currentHp >= safeMinHp) return 0
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.alive = true
    target.currentHp = safeMinHp
    const restored = Math.max(0, target.currentHp - hpBefore)
    this.emit(target, 'survive_lethal', restored, hpBefore, wardBefore, mpBefore, sourceId)
    return restored
  }

  forgeEarthArmor(target: CombatEntity, amount: number, reason: VitalsChangeReason, sourceId?: string): number {
    if (!target.alive) return 0
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    const before = Math.max(0, target.currentEarthArmor)
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    target.currentEarthArmor = Math.min(Math.max(0, target.maxEarthArmor), before + safeAmount)
    const applied = target.currentEarthArmor - before
    this.emit(target, reason, applied, hpBefore, wardBefore, mpBefore, sourceId)
    return applied
  }

  absorbEarthArmorDamage(
    target: CombatEntity,
    incomingDamage: number,
    reason: VitalsChangeReason,
    sourceId?: string,
  ): { absorbed: number; remainingDamage: number } {
    const safeIncoming = Number.isFinite(incomingDamage) ? Math.max(0, incomingDamage) : 0
    const armorBefore = Math.max(0, target.currentEarthArmor)
    const skip = reason === 'sacrifice' || reason === 'dot' || (sourceId !== undefined && sourceId === target.id)
    if (armorBefore <= 0 || safeIncoming <= 0 || skip) return { absorbed: 0, remainingDamage: safeIncoming }

    const absorbed = Math.min(armorBefore, safeIncoming)
    const armorAfter = armorBefore - absorbed
    target.currentEarthArmor = armorAfter

    if (armorAfter <= 0 && sourceId) {
      const now = this.clockSeconds()
      const lastBroken = this.lastArmorBrokenAtSeconds.get(target.id)
      if (lastBroken === undefined || now - lastBroken >= ARMOR_BROKEN_ICD_SECONDS - 1e-9) {
        this.lastArmorBrokenAtSeconds.set(target.id, now)
        this.eventBus.emit('armor_broken', {
          type: 'armor_broken',
          entityId: target.id,
          sourceId,
          absorbedBeforeBreak: armorBefore,
        })
      }
    }
    return { absorbed, remainingDamage: safeIncoming - absorbed }
  }

  resolveLandedHitAbsorbAndDamage(target: CombatEntity, input: LandedAbsorbInput): LandedAbsorbResult {
    const hpBefore = target.currentHp
    const wardBefore = target.currentWard
    const mpBefore = target.currentMp
    const incoming = Number.isFinite(input.incomingDamage) ? Math.max(0, input.incomingDamage) : 0
    target.secondsSinceLastHitLanded = 0

    const earth = this.absorbEarthArmorDamage(target, incoming, input.reason, input.sourceId)
    const bypassWard = input.reason === 'sacrifice'
    let externalWardAbsorbed = 0
    if (!bypassWard && target.externalWard && target.externalWard.amount > 0) {
      externalWardAbsorbed = Math.min(target.externalWard.amount, earth.remainingDamage)
      target.externalWard.amount -= externalWardAbsorbed
      if (target.externalWard.amount <= 0) target.externalWard = undefined
    }

    const afterExternal = earth.remainingDamage - externalWardAbsorbed
    const nativeWardAbsorbed = bypassWard ? 0 : Math.min(Math.max(0, target.currentWard), afterExternal)
    if (nativeWardAbsorbed > 0) target.currentWard = Math.max(0, target.currentWard - nativeWardAbsorbed)

    let remainingHpDamage = afterExternal - nativeWardAbsorbed
    const manaFrac = Number.isFinite(input.manaShieldFraction) ? Math.min(0.8, Math.max(0, input.manaShieldFraction)) : 0
    const manaShieldAbsorbed = Math.min(remainingHpDamage * manaFrac, Math.max(0, target.currentMp))
    if (manaShieldAbsorbed > 0) {
      target.currentMp = Math.max(0, target.currentMp - manaShieldAbsorbed)
      remainingHpDamage -= manaShieldAbsorbed
    }

    const rawFloor = Math.max(0, Math.round(input.minTargetHp ?? 0))
    const floorHp = target.undefeatable ? 1 : (rawFloor > 0 ? Math.min(Math.max(1, hpBefore), rawFloor) : 0)
    if (floorHp > 0) {
      target.currentHp = Math.max(floorHp, target.currentHp - Math.max(0, remainingHpDamage))
      target.alive = true
    } else {
      target.currentHp = Math.max(0, target.currentHp - Math.max(0, remainingHpDamage))
      if (target.currentHp <= 0) target.alive = false
    }

    const hpDamage = Math.max(0, hpBefore - target.currentHp)
    this.emit(target, input.reason, incoming, hpBefore, wardBefore, mpBefore, input.sourceId)
    return {
      earthArmorAbsorbed: earth.absorbed,
      externalWardAbsorbed,
      nativeWardAbsorbed,
      wardAbsorbed: externalWardAbsorbed + nativeWardAbsorbed,
      manaShieldAbsorbed,
      hpDamage,
      targetKilled: !target.alive,
    }
  }

  applyDirectDamage(target: CombatEntity, amount: number, reason: VitalsChangeReason, sourceId?: string, minTargetHp?: number): number {
    return this.resolveLandedHitAbsorbAndDamage(target, { incomingDamage: amount, manaShieldFraction: 0, reason, sourceId, minTargetHp }).hpDamage
  }

  grantWard(target: CombatEntity, amount: number, reason: VitalsChangeReason, sourceId?: string): number {
    if (!target.alive) return 0
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    target.currentWard = Math.min(target.stats.wardMax, target.currentWard + safeAmount)
    const applied = target.currentWard - wardBefore
    this.emit(target, reason, applied, hpBefore, wardBefore, mpBefore, sourceId)
    return applied
  }

  grantExternalWard(target: CombatEntity, amount: number, sourceId = 'set_bonus'): number {
    if (!target.alive) return 0
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    if (safeAmount <= 0) return 0
    const prev = target.externalWard?.amount ?? 0
    target.externalWard = { sourceId, amount: prev + safeAmount }
    return safeAmount
  }

  spendWard(target: CombatEntity, amount: number, reason: VitalsChangeReason, sourceId?: string): number {
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    target.currentWard = Math.max(0, target.currentWard - safeAmount)
    const spent = wardBefore - target.currentWard
    this.emit(target, reason, spent, hpBefore, wardBefore, mpBefore, sourceId)
    return spent
  }

  applyHealing(target: CombatEntity, amount: number, reason: VitalsChangeReason, sourceId?: string): number {
    if (!target.alive) return 0
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target
    const safeAmount = Number.isFinite(amount) ? Math.max(0, amount) : 0
    const effectiveness = reason === 'leech' ? 0 : Math.max(0, target.stats.healingEffectivenessPercent)
    const scaled = safeAmount * (1 + effectiveness)
    target.currentHp = Math.min(target.maxHp, target.currentHp + scaled)
    const actual = Math.max(0, target.currentHp - hpBefore)
    this.emit(target, reason, scaled, hpBefore, wardBefore, mpBefore, sourceId)
    if (actual > 0 && (reason === 'healing' || reason === 'leech')) {
      this.eventBus.emit('heal', { type: 'heal', sourceId, targetId: target.id, value: actual })
    }
    return actual
  }

  applyRealtimeRegen(
    target: CombatEntity,
    deltas: { readonly hp?: number; readonly mp?: number; readonly ward?: number },
    sourceId?: string,
  ): { hp: number; mp: number; ward: number } {
    const applied = { hp: 0, mp: 0, ward: 0 }
    if (!target.alive) return applied
    const { currentHp: hpBefore, currentWard: wardBefore, currentMp: mpBefore } = target

    if ((deltas.hp ?? 0) > 0 && Number.isFinite(deltas.hp)) {
      const scaled = deltas.hp! * (1 + Math.max(0, target.stats.healingEffectivenessPercent))
      target.currentHp = Math.min(target.maxHp, target.currentHp + scaled)
      applied.hp = Math.max(0, target.currentHp - hpBefore)
    }
    if ((deltas.mp ?? 0) > 0 && Number.isFinite(deltas.mp)) {
      target.currentMp = Math.min(target.maxMp, target.currentMp + deltas.mp!)
      applied.mp = Math.max(0, target.currentMp - mpBefore)
    }
    if ((deltas.ward ?? 0) > 0 && Number.isFinite(deltas.ward)) {
      target.currentWard = Math.min(target.stats.wardMax, target.currentWard + deltas.ward!)
      applied.ward = Math.max(0, target.currentWard - wardBefore)
    }
    if (applied.hp > 0 || applied.mp > 0 || applied.ward > 0) {
      this.emit(target, 'regen', applied.hp, hpBefore, wardBefore, mpBefore, sourceId)
    }
    return applied
  }

  private emit(
    target: CombatEntity,
    reason: VitalsChangeReason,
    amount: number,
    hpBefore: number,
    wardBefore: number,
    mpBefore: number,
    sourceId?: string,
  ): void {
    this.eventBus.emit('entity_vitals_changed', {
      type: 'entity_vitals_changed',
      entityId: target.id,
      sourceId,
      reason,
      hpBefore,
      hpAfter: target.currentHp,
      maxHp: target.maxHp,
      wardBefore,
      wardAfter: target.currentWard,
      maxWard: target.stats.wardMax,
      mpBefore,
      mpAfter: target.currentMp,
      maxMp: target.maxMp,
      amount,
      killed: !target.alive,
    })
  }
}
