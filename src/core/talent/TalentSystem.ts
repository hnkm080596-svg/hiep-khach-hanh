// Authoritative 34+1 Talent roller, Breakthrough 3-card drafter, Easter Egg transformer,
// and real-time seconds-driven Combat Talent modifier/buff runtime (Ch. #9).

import type { SkillSlotId } from '../contracts/combat'
import { MAX_EQUIPPED_TALENTS, type ProgressionSlice, type TalentDef } from '../contracts/progression'
import type { StatModifier } from '../contracts/stats'
import type { ElementType } from '../foundation/element'

const STARTER_ORDINARY_APTITUDE_CHANCE = 0.15

export interface TalentRollCatalog {
  readonly pool34: readonly TalentDef[]
  readonly ordinaryAptitudeId: string
  readonly greatWisdomId: string
  readonly byId: ReadonlyMap<string, TalentDef>
}

export function rollStarterTalent(input: {
  readonly progressionSlice: ProgressionSlice
  readonly catalog: TalentRollCatalog
  readonly roll01: () => number
}): { readonly rolledTalentId: string; readonly isOrdinaryAptitude: boolean } {
  const { progressionSlice, catalog, roll01 } = input
  // Idempotent guard: only roll ordinary starter seed once if no talents yet.
  if (
    !progressionSlice.ordinaryAptitudeStarterSeedRolled &&
    progressionSlice.selectedTalentIds.length === 0
  ) {
    progressionSlice.ordinaryAptitudeStarterSeedRolled = true
    if (roll01() < STARTER_ORDINARY_APTITUDE_CHANCE) {
      progressionSlice.selectedTalentIds = [catalog.ordinaryAptitudeId]
      return { rolledTalentId: catalog.ordinaryAptitudeId, isOrdinaryAptitude: true }
    }
  }
  const available = catalog.pool34.filter(
    (t) => !progressionSlice.selectedTalentIds.includes(t.talentId),
  )
  const pool = available.length > 0 ? available : catalog.pool34
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(roll01() * pool.length)))
  const picked = pool[idx]!.talentId
  if (
    progressionSlice.selectedTalentIds.length < MAX_EQUIPPED_TALENTS &&
    !progressionSlice.selectedTalentIds.includes(picked)
  ) {
    progressionSlice.selectedTalentIds.push(picked)
  }
  return { rolledTalentId: picked, isOrdinaryAptitude: false }
}

export function rollBreakthroughTalentChoices(input: {
  readonly progressionSlice: ProgressionSlice
  readonly catalog: TalentRollCatalog
  readonly activeProfessionElement: ElementType | null
  readonly roll01: () => number
}): readonly string[] {
  const { progressionSlice, catalog, activeProfessionElement, roll01 } = input
  if (progressionSlice.pendingBreakthroughTalentChoices.length > 0) {
    return [...progressionSlice.pendingBreakthroughTalentChoices]
  }
  const owned = new Set(progressionSlice.selectedTalentIds)
  const unowned = catalog.pool34.filter((t) => !owned.has(t.talentId))
  const chosen: string[] = []

  if (activeProfessionElement) {
    const profMatches = unowned.filter(
      (t) => t.category === 'profession' && t.professionElement === activeProfessionElement,
    )
    for (const match of profMatches.slice(0, 2)) {
      chosen.push(match.talentId)
    }
  }

  const remaining = unowned.filter((t) => !chosen.includes(t.talentId))
  while (chosen.length < 3 && remaining.length > 0) {
    const pickIdx = Math.min(remaining.length - 1, Math.floor(roll01() * remaining.length))
    const picked = remaining.splice(pickIdx, 1)[0]!
    chosen.push(picked.talentId)
  }

  progressionSlice.pendingBreakthroughTalentChoices = chosen
  return chosen
}

export function pickPendingBreakthroughTalent(
  progressionSlice: ProgressionSlice,
  talentId: string,
  replaceIndex?: number,
): boolean {
  if (!progressionSlice.pendingBreakthroughTalentChoices.includes(talentId)) return false
  if (progressionSlice.selectedTalentIds.includes(talentId)) {
    progressionSlice.pendingBreakthroughTalentChoices = []
    return true
  }
  if (progressionSlice.selectedTalentIds.length < MAX_EQUIPPED_TALENTS) {
    progressionSlice.selectedTalentIds.push(talentId)
    progressionSlice.pendingBreakthroughTalentChoices = []
    return true
  }
  if (
    replaceIndex !== undefined &&
    replaceIndex >= 0 &&
    replaceIndex < progressionSlice.selectedTalentIds.length
  ) {
    progressionSlice.selectedTalentIds[replaceIndex] = talentId
    progressionSlice.pendingBreakthroughTalentChoices = []
    return true
  }
  return false
}

export function transformOrdinaryAptitudeIfEligible(
  progressionSlice: ProgressionSlice,
  ordinaryId: string,
  greatWisdomId: string,
  equipmentSuppressedCleared: boolean,
): boolean {
  if (!equipmentSuppressedCleared) return false
  const idx = progressionSlice.selectedTalentIds.indexOf(ordinaryId)
  if (idx < 0) return false
  progressionSlice.selectedTalentIds[idx] = greatWisdomId
  return true
}

export function aggregateStaticTalentStatModifiers(
  progressionSlice: ProgressionSlice,
  byId: ReadonlyMap<string, TalentDef>,
): StatModifier[] {
  const mods: StatModifier[] = []
  for (const talentId of progressionSlice.selectedTalentIds) {
    const def = byId.get(talentId)
    if (!def) continue
    mods.push(...def.statModifiers)
  }

  // Talent #24 Nghich Canh Thanh Tai: +3% might and +3% maxHp per cleared breakthrough (max +9%).
  if (progressionSlice.selectedTalentIds.includes('nghich_canh_thanh_tai')) {
    const clears = Math.min(3, Object.keys(progressionSlice.breakthroughHistory).length)
    if (clears > 0) {
      const pct = clears * 0.03
      mods.push(
        {
          id: 'talent_nghich_canh_might',
          sourceId: 'nghich_canh_thanh_tai',
          sourceType: 'heart_method',
          stat: 'might',
          percent: pct,
        },
        {
          id: 'talent_nghich_canh_hp',
          sourceId: 'nghich_canh_thanh_tai',
          sourceType: 'heart_method',
          stat: 'maxHp',
          percent: pct,
        },
      )
    }
  }
  return mods
}

export class TalentRealtimeCombatState {
  private pierceStacks = 0
  private pierceRemainingSec = 0
  private comboHitsInWindow = 0
  private comboWindowSec = 0
  private comboProcIcdSec = 0
  private nextHitEmpowerPending = false
  private killRushStacks = 0
  private killRushRemainingSec = 0
  private dashBuffRemainingSec = 0
  private dashBuffIcdSec = 0
  private wardBreakShieldRemainingSec = 0
  private wardBreakIcdSec = 0

  reset(): void {
    this.pierceStacks = 0
    this.pierceRemainingSec = 0
    this.comboHitsInWindow = 0
    this.comboWindowSec = 0
    this.comboProcIcdSec = 0
    this.nextHitEmpowerPending = false
    this.killRushStacks = 0
    this.killRushRemainingSec = 0
    this.dashBuffRemainingSec = 0
    this.dashBuffIcdSec = 0
    this.wardBreakShieldRemainingSec = 0
    this.wardBreakIcdSec = 0
  }

  tick(dtSeconds: number): void {
    if (dtSeconds <= 0) return
    if (this.pierceRemainingSec > 0) {
      this.pierceRemainingSec = Math.max(0, this.pierceRemainingSec - dtSeconds)
      if (this.pierceRemainingSec === 0) this.pierceStacks = 0
    }
    if (this.comboWindowSec > 0) {
      this.comboWindowSec = Math.max(0, this.comboWindowSec - dtSeconds)
      if (this.comboWindowSec === 0) this.comboHitsInWindow = 0
    }
    this.comboProcIcdSec = Math.max(0, this.comboProcIcdSec - dtSeconds)
    if (this.killRushRemainingSec > 0) {
      this.killRushRemainingSec = Math.max(0, this.killRushRemainingSec - dtSeconds)
      if (this.killRushRemainingSec === 0) this.killRushStacks = 0
    }
    this.dashBuffRemainingSec = Math.max(0, this.dashBuffRemainingSec - dtSeconds)
    this.dashBuffIcdSec = Math.max(0, this.dashBuffIcdSec - dtSeconds)
    this.wardBreakShieldRemainingSec = Math.max(0, this.wardBreakShieldRemainingSec - dtSeconds)
    this.wardBreakIcdSec = Math.max(0, this.wardBreakIcdSec - dtSeconds)
  }

  recordPlayerHitLanded(talents: ReadonlySet<string>): void {
    if (talents.has('khi_xuyen_kim_thach')) {
      this.pierceStacks = Math.min(4, this.pierceStacks + 1)
      this.pierceRemainingSec = 8
    }
    if (talents.has('lien_hoan_bat_tuyet')) {
      this.comboHitsInWindow = this.comboWindowSec > 0 ? this.comboHitsInWindow + 1 : 1
      this.comboWindowSec = 6
      if (this.comboHitsInWindow >= 4 && this.comboProcIcdSec <= 0) {
        this.comboHitsInWindow = 0
        this.comboProcIcdSec = 4
        this.nextHitEmpowerPending = true
      }
    }
  }

  recordPlayerKill(talents: ReadonlySet<string>): void {
    if (!talents.has('tat_phong_sau_vu')) return
    this.killRushStacks = Math.min(3, this.killRushStacks + 1)
    this.killRushRemainingSec = 15
  }

  recordPlayerDamaged(talents: ReadonlySet<string>, wardBrokeNow: boolean): boolean {
    if (talents.has('tat_phong_sau_vu') && this.killRushStacks > 0) {
      this.killRushStacks -= 1
    }
    if (wardBrokeNow && talents.has('ho_the_cuong_khi') && this.wardBreakIcdSec <= 0) {
      this.wardBreakShieldRemainingSec = 4
      this.wardBreakIcdSec = 12
      return true
    }
    return false
  }

  recordEvadeOrAgileSkill(talents: ReadonlySet<string>): void {
    if (talents.has('dap_tuyet_vo_ngan') && this.dashBuffIcdSec <= 0) {
      this.dashBuffRemainingSec = 4
      this.dashBuffIcdSec = 8
    }
  }

  peekArmorPenetration(talents: ReadonlySet<string>): number {
    if (!talents.has('khi_xuyen_kim_thach') || this.pierceRemainingSec <= 0) return 0
    return this.pierceStacks * 0.02
  }

  getSkillCastModifiers(
    talents: ReadonlySet<string>,
    slotId: SkillSlotId,
  ): { readonly mpCostMultiplier: number; readonly scopedCritChanceBonus: number; readonly scopedCritDamageBonus: number } {
    if (talents.has('co_chu_nhat_trich') && (slotId === 'special' || slotId === 'ultimate')) {
      return { mpCostMultiplier: 1.1, scopedCritChanceBonus: 0.08, scopedCritDamageBonus: 0.14 }
    }
    return { mpCostMultiplier: 1, scopedCritChanceBonus: 0, scopedCritDamageBonus: 0 }
  }

  consumeHitDamageBonuses(
    talents: ReadonlySet<string>,
    input: { readonly targetHasSealsOrLowHp: boolean; readonly playerHpFraction: number },
  ): { readonly finalDamageBonus: number; readonly extraPenetration: number } {
    let finalDamageBonus = 0
    if (this.nextHitEmpowerPending) {
      this.nextHitEmpowerPending = false
      finalDamageBonus += 0.15
    }
    if (talents.has('thua_hu_nhi_nhap') && input.targetHasSealsOrLowHp) {
      finalDamageBonus += 0.12
    }
    if (talents.has('boi_thuy_nhat_chien') && input.playerHpFraction > 0.8) {
      finalDamageBonus += 0.06
    }
    const extraPenetration = this.pierceRemainingSec > 0 ? this.pierceStacks * 0.02 : 0
    return { finalDamageBonus, extraPenetration }
  }

  getIncomingDamageMultiplier(talents: ReadonlySet<string>, playerHpFraction: number): number {
    let mult = 1
    if (this.wardBreakShieldRemainingSec > 0) mult *= 0.88
    if (talents.has('boi_thuy_nhat_chien')) {
      if (playerHpFraction < 0.35) mult *= 0.88
      else if (playerHpFraction > 0.8) mult *= 1.04
    }
    return mult
  }

  getDynamicStatModifiers(): StatModifier[] {
    const mods: StatModifier[] = []
    if (this.killRushRemainingSec > 0 && this.killRushStacks > 0) {
      mods.push(
        {
          id: 'talent_tat_phong_speed',
          sourceId: 'tat_phong_sau_vu',
          sourceType: 'heart_method',
          stat: 'speed',
          percent: this.killRushStacks * 0.04,
        },
        {
          id: 'talent_tat_phong_move',
          sourceId: 'tat_phong_sau_vu',
          sourceType: 'heart_method',
          stat: 'moveSpeedMultiplier',
          percent: this.killRushStacks * 0.04,
        },
      )
    }
    if (this.dashBuffRemainingSec > 0) {
      mods.push(
        {
          id: 'talent_dap_tuyet_eva',
          sourceId: 'dap_tuyet_vo_ngan',
          sourceType: 'heart_method',
          stat: 'evasionRating',
          percent: 0.1,
        },
        {
          id: 'talent_dap_tuyet_move',
          sourceId: 'dap_tuyet_vo_ngan',
          sourceType: 'heart_method',
          stat: 'moveSpeedMultiplier',
          percent: 0.08,
        },
      )
    }
    return mods
  }
}

export function buildLowHpTalentStatModifiers(
  talents: ReadonlySet<string>,
  hpFraction: number,
): StatModifier[] {
  if (!talents.has('huyet_chien_bat_khuat') || hpFraction >= 0.45) return []
  return [
    {
      id: 'talent_huyet_chien_heal',
      sourceId: 'huyet_chien_bat_khuat',
      sourceType: 'heart_method',
      stat: 'healingEffectivenessPercent',
      flat: 0.35,
    },
    {
      id: 'talent_huyet_chien_leech',
      sourceId: 'huyet_chien_bat_khuat',
      sourceType: 'heart_method',
      stat: 'leechPercent',
      flat: 0.035,
    },
  ]
}
