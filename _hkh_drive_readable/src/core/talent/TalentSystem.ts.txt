// Legacy Breakthrough Talent runtime stub (v3.2):
// Breakthrough talent rolling & picking are purged. Character talents now come strictly from
// Character Origin (Xuat Than) + active Heart Method Talents (Thien Phu Tam Phap).

import type { SkillSlotId } from '../contracts/combat'
import type { ProgressionSlice, TalentDef } from '../contracts/progression'
import type { StatModifier } from '../contracts/stats'

export function aggregateStaticTalentStatModifiers(
  _progressionSlice: ProgressionSlice,
  _byId?: ReadonlyMap<string, TalentDef>,
): StatModifier[] {
  return []
}

export class TalentRealtimeCombatState {
  reset(): void {
    // Breakthrough combat talents purged in v3.2.
  }

  tick(_dtSeconds: number): void {
    // No-op.
  }

  recordPlayerHitLanded(_talents: ReadonlySet<string>): void {
    // No-op.
  }

  recordPlayerKill(_talents: ReadonlySet<string>): void {
    // No-op.
  }

  recordPlayerDamaged(_talents: ReadonlySet<string>, _wardBrokeNow: boolean): boolean {
    return false
  }

  recordEvadeOrAgileSkill(_talents: ReadonlySet<string>): void {
    // No-op.
  }

  peekArmorPenetration(_talents: ReadonlySet<string>): number {
    return 0
  }

  getSkillCastModifiers(
    _talents: ReadonlySet<string>,
    _slotId: SkillSlotId,
  ): { readonly mpCostMultiplier: number; readonly scopedCritChanceBonus: number; readonly scopedCritDamageBonus: number } {
    return { mpCostMultiplier: 1, scopedCritChanceBonus: 0, scopedCritDamageBonus: 0 }
  }

  consumeHitDamageBonuses(
    _talents: ReadonlySet<string>,
    _input: { readonly targetHasSealsOrLowHp: boolean; readonly playerHpFraction: number },
  ): { readonly finalDamageBonus: number; readonly extraPenetration: number } {
    return { finalDamageBonus: 0, extraPenetration: 0 }
  }

  getIncomingDamageMultiplier(_talents: ReadonlySet<string>, _playerHpFraction: number): number {
    return 1
  }

  getDynamicStatModifiers(): StatModifier[] {
    return []
  }
}

export function buildLowHpTalentStatModifiers(
  _talents: ReadonlySet<string>,
  _hpFraction: number,
): StatModifier[] {
  return []
}
