// Pure clock-driven caster temporary buff tracker owned by WorldTimedStatusSystem.
// Manages move speed boosts/slows, periodic bonuses, transform damage amp, non-lethal HP floor,
// weapon aura kind, and dynamic skill slot overrides with zero skillId/sectId branching.

import type { GroundAuraKind, SkillMaxHpShredSpec, SkillSlotId, WeaponAuraKind } from '../contracts/combat'
import type { StatModifier } from '../contracts/stats'

export interface CasterTempBuffInput {
  readonly casterId: string
  readonly buffId: string
  readonly durationSec: number
  readonly moveSpeedBoostFraction?: number
  readonly moveSpeedMultiplier?: number
  readonly periodicDamageBonusPercent?: number
  readonly periodicMatchToken?: string
  readonly damageMultiplier?: number
  readonly nonLethalFloorHp?: number
  readonly selfNonLethalFloorHp?: number
  readonly unresistableEffects?: boolean
  readonly weaponAuraKind?: WeaponAuraKind
  readonly groundAuraKind?: GroundAuraKind
  readonly onHitMaxHpShredSpec?: SkillMaxHpShredSpec
  readonly slotOverrides?: Partial<Readonly<Record<SkillSlotId, string>>>
  readonly statModifiers?: readonly StatModifier[]
}

interface CasterTempBuffEntry {
  readonly buffId: string
  readonly casterId: string
  remainingSec: number
  readonly moveSpeedBoostFraction: number
  readonly moveSpeedMultiplier: number
  readonly periodicDamageBonusPercent: number
  readonly periodicMatchToken?: string
  readonly damageMultiplier: number
  readonly nonLethalFloorHp: number
  readonly selfNonLethalFloorHp: number
  readonly unresistableEffects: boolean
  readonly weaponAuraKind?: WeaponAuraKind
  readonly groundAuraKind?: GroundAuraKind
  readonly onHitMaxHpShredSpec?: SkillMaxHpShredSpec
  readonly slotOverrides?: Partial<Readonly<Record<SkillSlotId, string>>>
  readonly statModifiers: readonly StatModifier[]
}

export interface ActiveTransformVisualState {
  readonly buffId: string
  readonly remainingSec: number
  readonly weaponAuraKind?: WeaponAuraKind
  readonly groundAuraKind?: GroundAuraKind
}

export class WorldCasterBuffTracker {
  private readonly buffs = new Map<string, CasterTempBuffEntry>()

  reset(preservePlayerMedicine = false): void {
    for (const [key, buff] of this.buffs) {
      if (preservePlayerMedicine && buff.casterId === 'player' && buff.buffId.startsWith('consumable_')) continue
      this.buffs.delete(key)
    }
  }

  apply(input: CasterTempBuffInput): void {
    if (!Number.isFinite(input.durationSec) || input.durationSec <= 0) return
    const safeMult =
      input.moveSpeedMultiplier !== undefined && Number.isFinite(input.moveSpeedMultiplier)
        ? Math.min(1.35, Math.max(0.25, input.moveSpeedMultiplier))
        : 1.0
    const safeDmgMult =
      input.damageMultiplier !== undefined && Number.isFinite(input.damageMultiplier)
        ? Math.min(3.0, Math.max(1.0, input.damageMultiplier))
        : 1.0
    const safeFloorHp =
      input.nonLethalFloorHp !== undefined && Number.isFinite(input.nonLethalFloorHp)
        ? Math.min(10, Math.max(0, Math.round(input.nonLethalFloorHp)))
        : 0
    const safeSelfFloorHp =
      input.selfNonLethalFloorHp !== undefined && Number.isFinite(input.selfNonLethalFloorHp)
        ? Math.min(10, Math.max(0, Math.round(input.selfNonLethalFloorHp)))
        : 0
    this.buffs.set(`${input.casterId}|${input.buffId}`, {
      buffId: input.buffId,
      casterId: input.casterId,
      remainingSec: input.durationSec,
      moveSpeedBoostFraction: Math.min(0.35, Math.max(0, input.moveSpeedBoostFraction ?? 0)),
      moveSpeedMultiplier: safeMult,
      periodicDamageBonusPercent: Math.max(0, input.periodicDamageBonusPercent ?? 0),
      periodicMatchToken: input.periodicMatchToken,
      damageMultiplier: safeDmgMult,
      nonLethalFloorHp: safeFloorHp,
      selfNonLethalFloorHp: safeSelfFloorHp,
      unresistableEffects: Boolean(input.unresistableEffects),
      weaponAuraKind: input.weaponAuraKind,
      groundAuraKind: input.groundAuraKind,
      onHitMaxHpShredSpec: input.onHitMaxHpShredSpec ? { ...input.onHitMaxHpShredSpec } : undefined,
      slotOverrides: input.slotOverrides ? { ...input.slotOverrides } : undefined,
      statModifiers: input.statModifiers ? [...input.statModifiers] : [],
    })
  }

  clear(casterId: string, buffId: string): void {
    this.buffs.delete(`${casterId}|${buffId}`)
  }

  getCasterBuffRemainingSec(casterId: string, buffId: string): number {
    const rem = this.buffs.get(`${casterId}|${buffId}`)?.remainingSec ?? 0
    return rem > 0 ? rem : 0
  }

  stepTimers(dtSeconds: number): void {
    for (const [key, buff] of this.buffs.entries()) {
      buff.remainingSec -= dtSeconds
      if (buff.remainingSec <= 0) this.buffs.delete(key)
    }
  }

  getCasterDamageMultiplier(casterId: string): number {
    let mult = 1.0
    for (const buff of this.buffs.values()) {
      if (buff.casterId === casterId && buff.remainingSec > 0 && buff.damageMultiplier > 1) {
        mult *= buff.damageMultiplier
      }
    }
    return Math.min(3.0, mult)
  }

  getCasterNonLethalFloorHp(casterId: string): number {
    let floorHp = 0
    for (const buff of this.buffs.values()) {
      if (buff.casterId === casterId && buff.remainingSec > 0 && buff.nonLethalFloorHp > floorHp) {
        floorHp = buff.nonLethalFloorHp
      }
    }
    return floorHp
  }

  getCasterSelfNonLethalFloorHp(casterId: string): number {
    let floorHp = 0
    for (const buff of this.buffs.values()) {
      if (buff.casterId === casterId && buff.remainingSec > 0 && buff.selfNonLethalFloorHp > floorHp) {
        floorHp = buff.selfNonLethalFloorHp
      }
    }
    return floorHp
  }

  hasCasterUnresistableEffects(casterId: string): boolean {
    for (const buff of this.buffs.values()) {
      if (buff.casterId === casterId && buff.remainingSec > 0 && buff.unresistableEffects) return true
    }
    return false
  }

  getCasterOnHitMaxHpShredSpec(casterId: string): SkillMaxHpShredSpec | null {
    for (const buff of this.buffs.values()) {
      if (buff.casterId === casterId && buff.remainingSec > 0 && buff.onHitMaxHpShredSpec) {
        return buff.onHitMaxHpShredSpec
      }
    }
    return null
  }

  getActiveSlotOverrideSkillId(casterId: string, slotId: SkillSlotId): string | null {
    for (const buff of this.buffs.values()) {
      if (buff.casterId !== casterId || buff.remainingSec <= 0) continue
      const overrideId = buff.slotOverrides?.[slotId]
      if (overrideId) return overrideId
    }
    return null
  }

  getActiveSlotOverrides(casterId: string): Partial<Readonly<Record<SkillSlotId, string>>> | undefined {
    let merged: Partial<Record<SkillSlotId, string>> | undefined
    for (const buff of this.buffs.values()) {
      if (buff.casterId !== casterId || buff.remainingSec <= 0 || !buff.slotOverrides) continue
      merged = { ...(merged ?? {}), ...buff.slotOverrides }
    }
    return merged
  }

  getActiveTransformVisual(casterId: string): ActiveTransformVisualState | null {
    for (const buff of this.buffs.values()) {
      if (buff.casterId !== casterId || buff.remainingSec <= 0) continue
      if (
        buff.weaponAuraKind ||
        buff.groundAuraKind ||
        buff.slotOverrides ||
        buff.nonLethalFloorHp > 0 ||
        buff.selfNonLethalFloorHp > 0 ||
        buff.damageMultiplier > 1
      ) {
        return {
          buffId: buff.buffId,
          remainingSec: buff.remainingSec,
          weaponAuraKind: buff.weaponAuraKind,
          groundAuraKind: buff.groundAuraKind,
        }
      }
    }
    return null
  }

  getPeriodicDamageMultiplier(casterId: string, effectId: string): number {
    let bonus = 0
    for (const buff of this.buffs.values()) {
      if (buff.casterId !== casterId || buff.remainingSec <= 0 || buff.periodicDamageBonusPercent <= 0) continue
      if (!buff.periodicMatchToken || effectId.includes(buff.periodicMatchToken)) {
        bonus += buff.periodicDamageBonusPercent
      }
    }
    return 1 + Math.min(0.6, bonus)
  }

  getActiveCasterStatModifiers(casterId: string): StatModifier[] {
    const mods: StatModifier[] = []
    let maxMoveBoost = 0
    let minMoveMult = 1
    for (const buff of this.buffs.values()) {
      if (buff.casterId !== casterId || buff.remainingSec <= 0) continue
      if (buff.moveSpeedBoostFraction > maxMoveBoost) maxMoveBoost = buff.moveSpeedBoostFraction
      if (buff.moveSpeedMultiplier < minMoveMult) minMoveMult = buff.moveSpeedMultiplier
      mods.push(...buff.statModifiers)
    }
    if (maxMoveBoost > 0) {
      mods.push({
        id: `timed_move_boost_${casterId}`,
        sourceId: 'timed_status',
        sourceType: 'buff',
        stat: 'moveSpeedMultiplier',
        percent: maxMoveBoost,
      })
    }
    if (minMoveMult < 0.999) {
      mods.push({
        id: `timed_move_mult_${casterId}`,
        sourceId: 'timed_status',
        sourceType: 'buff',
        stat: 'moveSpeedMultiplier',
        multiplier: minMoveMult,
      })
    }
    return mods
  }
}
