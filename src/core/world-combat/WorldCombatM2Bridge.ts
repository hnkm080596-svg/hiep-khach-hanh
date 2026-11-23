// Bridges M2 Progression (CombatBoxExecutor, NodeSystem, Shared Passives, Body, Talents)
// and Equipment (7 slots, 10 Gems, 12 Cross-Tier Sets running in seconds) into WorldCombatRuntime.

import {
  BODY_REFINEMENT_TIERS,
  EIGHT_MERIDIANS,
  FIVE_ORGANS_LIST,
} from '../../data/body/bodyProgressionCatalog'
import {
  COMBAT_HEART_METHODS,
  getCombatHeartMethodById,
  getProfessionHeartMethodById,
  getSharedPassiveById,
} from '../../data/heart-methods/heartMethodsCatalog'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { ALL_TALENTS_BY_ID } from '../../data/talents/talentPoolCatalog'
import { aggregateBodyStatModifiers } from '../body/BodyProgressionSystem'
import type { BreakthroughPlayerSkillPort } from '../contracts/breakthrough'
import type { CombatSkillDef, SkillSlotId } from '../contracts/combat'
import type { EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice, SharedPassiveDef } from '../contracts/progression'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { ResolvedCombatStats, StatModifier } from '../contracts/stats'
import { EquipmentSetCombatRunner } from '../equipment/EquipmentSetCombatRunner'
import {
  aggregateEquipmentStatModifiers,
  resolveEffectiveSocketedGems,
} from '../equipment/EquipmentSystem'
import { aggregateAllCombatNodeAndPassiveModifiers, getCombatBoxExecutor } from '../nodes/CombatBoxExecutor'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import {
  collectSectCombatStatModifiers,
  evaluateActiveSectCombatGauge,
  isSectBranchNodeAllowed,
} from '../sect/MartialSectSystem'
import { resolveCombatStats } from '../stats/StatCalculator'
import {
  aggregateStaticTalentStatModifiers,
  buildLowHpTalentStatModifiers,
  TalentRealtimeCombatState,
} from '../talent/TalentSystem'
import {
  buildM4CombatStatModifiers,
  createNatalWeaponCombatTimers,
  resetNatalWeaponCombatTimers,
} from './WorldCombatM4Helper'

export interface WorldCombatM2Context {
  readonly progression: ProgressionSlice
  readonly equipment: EquipmentSlice
  readonly sect?: SectSlice
  readonly sectRegistry?: MartialSectRegistry
  readonly equipmentSuppressed?: boolean
  readonly natalWeapon?: NatalWeaponSlice
  readonly professionEconomy?: ProfessionEconomySlice
  readonly runtimeNowMs?: number
}

export interface M2CombatBonusOutput {
  readonly bonusDamage: number
  readonly healHp: number
  readonly restoreMp: number
  readonly shieldWard: number
  readonly agileCooldownReduceSec: number
}

export class WorldCombatM2Bridge {
  readonly setRunner = new EquipmentSetCombatRunner()
  readonly talentState = new TalentRealtimeCombatState()
  readonly m4Timers = createNatalWeaponCombatTimers()

  reset(): void {
    this.talentState.reset()
    resetNatalWeaponCombatTimers(this.m4Timers)
  }

  syncEquipmentSets(equipment: EquipmentSlice, suppressed = false): void {
    if (suppressed) {
      this.setRunner.syncFromEquipment({
        silver: 0,
        slotEnhanceLevels: { weapon: 0, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 0 },
        equipped: {},
        bag: [],
        overflowQueue: [],
        materials: {},
        ownedGems: {},
      })
      return
    }
    this.setRunner.syncFromEquipment(equipment)
  }

  resolveEquippedSkills(
    combatSlice: CombatSlice,
    progressionSlice: ProgressionSlice,
    equipmentSlice: EquipmentSlice,
    suppressed = false,
    sectRegistry?: MartialSectRegistry,
    sectSlice?: SectSlice,
  ): Readonly<Record<SkillSlotId, CombatSkillDef>> {
    const kit =
      getCombatHeartMethodById(combatSlice.equippedCombatKitId) ??
      sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ??
      COMBAT_HEART_METHODS[0]
    if (!kit) return VO_MON_SKILL_BY_SLOT

    const rawLevels = progressionSlice.combatTechniqueProgress[kit.id]?.nodeLevels ?? {}
    const nodeLevels: Record<string, number> = {}
    for (const [nid, lvl] of Object.entries(rawLevels)) {
      if (!sectSlice || !sectRegistry || isSectBranchNodeAllowed(sectSlice, sectRegistry, nid)) {
        nodeLevels[nid] = lvl
      }
    }
    const kitLevel = progressionSlice.combatTechniqueProgress[kit.id]?.level ?? 1
    const passives: SharedPassiveDef[] = []
    for (const pid of progressionSlice.equippedPassiveIds) {
      const def = getSharedPassiveById(pid) ?? sectRegistry?.findPassive(pid)
      if (def) passives.push(def)
    }

    let extraSkillDamagePct = 0
    if (!suppressed) {
      for (const entry of resolveEffectiveSocketedGems(equipmentSlice)) {
        for (const mod of entry.gem.socketModifiers) {
          if (mod.stat === 'skillDamagePercent') {
            extraSkillDamagePct += mod.flat ?? mod.percent ?? 0
          }
        }
      }
    }

    const executor = getCombatBoxExecutor(kit.archetype)
    const resolvedList = executor.resolveActiveSkills(
      kit,
      nodeLevels,
      passives,
      kitLevel,
      extraSkillDamagePct,
    )
    const bySlot: Record<SkillSlotId, CombatSkillDef> = { ...VO_MON_SKILL_BY_SLOT }
    for (const s of resolvedList) {
      bySlot[s.slotId] = s
    }
    return bySlot
  }

  createBreakthroughSkillPort(
    combatSlice: CombatSlice,
    progressionSlice: ProgressionSlice,
    equipmentSlice: EquipmentSlice,
    equipmentSuppressed: boolean,
    sectRegistry?: MartialSectRegistry,
    sectSlice?: SectSlice,
  ): BreakthroughPlayerSkillPort {
    const skills = this.resolveEquippedSkills(
      combatSlice,
      progressionSlice,
      equipmentSlice,
      equipmentSuppressed,
      sectRegistry,
      sectSlice,
    )
    return {
      getEquippedSkills: () => skills,
      computeSkillDamageMultiplier: (skill) => skill.powerMultiplier,
    }
  }

  getSkillHpDrainFraction(slotId: SkillSlotId, context: WorldCombatM2Context): number {
    if ((slotId !== 'special' && slotId !== 'ultimate') || !context.sect || !context.sectRegistry) return 0
    return evaluateActiveSectCombatGauge(context.sect, context.progression, context.sectRegistry).skillHpDrainFraction
  }

  resolvePlayerStats(input: {
    readonly zoneTierIndex: number
    readonly playerSlice: PlayerSlice
    readonly combatSlice: CombatSlice
    readonly context: WorldCombatM2Context
    readonly playerHpFraction?: number
  }): ResolvedCombatStats {
    const { zoneTierIndex, playerSlice, combatSlice, context, playerHpFraction = 1 } = input
    const { progression, equipment, sect, sectRegistry, equipmentSuppressed } = context
    const mods: StatModifier[] = []

    const combatKit =
      getCombatHeartMethodById(combatSlice.equippedCombatKitId) ??
      sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ??
      COMBAT_HEART_METHODS[0]
    if (combatKit) {
      const rawNodes = progression.combatTechniqueProgress[combatKit.id]?.nodeLevels ?? {}
      const combatNodeLevels: Record<string, number> = {}
      for (const [nid, lvl] of Object.entries(rawNodes)) {
        if (!sect || !sectRegistry || isSectBranchNodeAllowed(sect, sectRegistry, nid)) combatNodeLevels[nid] = lvl
      }
      const profId = progression.equippedHeartMethods.professionId
      const profKit = profId ? getProfessionHeartMethodById(profId) : undefined
      const profProg = profId ? progression.professionTechniqueProgress[profId] : undefined
      const equippedPassives = progression.equippedPassiveIds
        .map((id) => getSharedPassiveById(id) ?? sectRegistry?.findPassive(id))
        .filter((p): p is SharedPassiveDef => p !== undefined)

      mods.push(
        ...aggregateAllCombatNodeAndPassiveModifiers({
          combatKit,
          combatNodeLevels,
          professionKit: profKit,
          professionNodeLevels: profProg?.nodeLevels,
          equippedPassives,
        }),
      )
    }

    mods.push(
      ...aggregateBodyStatModifiers({
        progressionSlice: progression,
        refinementTiers: BODY_REFINEMENT_TIERS,
        meridians: EIGHT_MERIDIANS,
        organs: FIVE_ORGANS_LIST,
      }),
      ...aggregateStaticTalentStatModifiers(progression, ALL_TALENTS_BY_ID),
      ...buildLowHpTalentStatModifiers(new Set(progression.selectedTalentIds), playerHpFraction),
      ...this.talentState.getDynamicStatModifiers(),
      ...collectSectCombatStatModifiers(sect, progression, sectRegistry).modifiers,
    )

    if (!equipmentSuppressed) {
      mods.push(
        ...aggregateEquipmentStatModifiers(equipment),
        ...this.setRunner.getActiveBuffModifiers(),
      )
    }
    mods.push(
      ...buildM4CombatStatModifiers({
        natalWeapon: context.natalWeapon,
        professionEconomy: context.professionEconomy,
        equipmentSuppressed,
        nowMs: context.runtimeNowMs ?? 0,
      }),
    )

    return resolveCombatStats(playerSlice.baseStats, mods, { zoneTierIndex })
  }

  tick(dtSeconds: number, stats: ResolvedCombatStats, suppressed = false): M2CombatBonusOutput {
    this.talentState.tick(dtSeconds)
    if (suppressed) {
      return { bonusDamage: 0, healHp: 0, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec: 0 }
    }
    return this.setRunner.step(dtSeconds, stats)
  }

  onSkillCast(
    slotId: SkillSlotId,
    stats: ResolvedCombatStats,
    progression: ProgressionSlice,
    suppressed = false,
  ): M2CombatBonusOutput {
    if (slotId === 'agile') {
      this.talentState.recordEvadeOrAgileSkill(new Set(progression.selectedTalentIds))
    }
    if (suppressed) {
      return { bonusDamage: 0, healHp: 0, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec: 0 }
    }
    return this.setRunner.onSkillCast(slotId, stats)
  }

  onPlayerHit(input: {
    readonly isCrit: boolean
    readonly targetHasSeal: boolean
    readonly targetTelegraphing: boolean
    readonly playerHasWard: boolean
    readonly playerHpFraction: number
    readonly stats: ResolvedCombatStats
    readonly progression: ProgressionSlice
    readonly suppressed?: boolean
  }): M2CombatBonusOutput & { readonly extraFinalDamageMult: number; readonly extraPenetration: number } {
    const talentSet = new Set(input.progression.selectedTalentIds)
    this.talentState.recordPlayerHitLanded(talentSet)
    const talentBonus = this.talentState.consumeHitDamageBonuses(talentSet, {
      targetHasSealsOrLowHp: input.targetHasSeal,
      playerHpFraction: input.playerHpFraction,
    })
    const setRes = input.suppressed
      ? { bonusDamage: 0, healHp: 0, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec: 0 }
      : this.setRunner.onHit({
          isCrit: input.isCrit,
          targetHasSeal: input.targetHasSeal,
          targetTelegraphing: input.targetTelegraphing,
          playerHasWard: input.playerHasWard,
          stats: input.stats,
        })
    return {
      ...setRes,
      extraFinalDamageMult: 1 + talentBonus.finalDamageBonus,
      extraPenetration: talentBonus.extraPenetration,
    }
  }

  onReactionTriggered(stats: ResolvedCombatStats, suppressed = false): M2CombatBonusOutput {
    if (suppressed) {
      return { bonusDamage: 0, healHp: 0, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec: 0 }
    }
    return this.setRunner.onReactionTriggered(stats)
  }

  onEnemyKilled(expGained: number, playerSlice: PlayerSlice, progression: ProgressionSlice): void {
    const talentSet = new Set(progression.selectedTalentIds)
    this.talentState.recordPlayerKill(talentSet)
    if (talentSet.has('di_chien_duong_vo') && expGained > 0) {
      const bonusInsight = Number((expGained * 0.15).toFixed(4))
      playerSlice.insightCurrent = Number((playerSlice.insightCurrent + bonusInsight).toFixed(4))
      playerSlice.totalInsightGained = Number((playerSlice.totalInsightGained + bonusInsight).toFixed(4))
    }
  }

  onPlayerDamaged(input: {
    readonly damageTaken: number
    readonly playerHasWard: boolean
    readonly wardBrokeNow: boolean
    readonly stats: ResolvedCombatStats
    readonly progression: ProgressionSlice
    readonly suppressed?: boolean
  }): M2CombatBonusOutput {
    const talentSet = new Set(input.progression.selectedTalentIds)
    const wardShieldProc = this.talentState.recordPlayerDamaged(talentSet, input.wardBrokeNow)
    const setRes = input.suppressed
      ? { bonusDamage: 0, healHp: 0, restoreMp: 0, shieldWard: 0, agileCooldownReduceSec: 0 }
      : this.setRunner.onDamageTaken(input.damageTaken, input.playerHasWard, input.stats)
    return {
      ...setRes,
      shieldWard: setRes.shieldWard + (wardShieldProc ? Math.round(input.stats.maxHp * 0.1) : 0),
    }
  }
}
