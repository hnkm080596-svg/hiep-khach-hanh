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
} from '../../data/heart-methods/heartMethodsCatalog'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { ALL_TALENTS_BY_ID } from '../../data/talents/talentPoolCatalog'
import { aggregateBodyStatModifiers } from '../body/BodyProgressionSystem'
import type { BreakthroughPlayerSkillPort } from '../contracts/breakthrough'
import type { CombatSkillDef, ElementOrPhysical, SkillSlotId } from '../contracts/combat'
import type { EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { ResolvedCombatStats, StatModifier } from '../contracts/stats'
import { EquipmentSetCombatRunner } from '../equipment/EquipmentSetCombatRunner'
import {
  aggregateEquipmentStatModifiers,
  resolveEffectiveSocketedGems,
} from '../equipment/EquipmentSystem'
import { buildUnarmedMasteryStatModifiers, isPlayerBareHanded } from '../equipment/UnarmedMastery'
import type { ElementType } from '../foundation/element'
import { applyDaCauQuyenScalingToSkill } from '../heart-method/DaCauQuyenMastery'
import { aggregateAllCombatNodeAndPassiveModifiers, getCombatBoxExecutor } from '../nodes/CombatBoxExecutor'
import { DualSealAffixRunner } from '../nodes/DualSealAffixRunner'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import {
  collectSectCombatStatModifiers,
  evaluateActiveSectCombatGauge,
} from '../sect/MartialSectSystem'
import { resolveCombatStats } from '../stats/StatCalculator'
import {
  aggregateStaticTalentStatModifiers,
  buildLowHpTalentStatModifiers,
  TalentRealtimeCombatState,
} from '../talent/TalentSystem'
import {
  applySectElementChannelOverride,
  collectActiveDualSealAffixes,
  filterAllowedSectNodeLevels,
  grantKillWeaponQualification,
  grantReactionElementQualification,
  mergeDualSealIntoM2Output,
  mergeDualSealOutcomes,
  resolveBridgeAttackQualifications,
  resolveBridgeDefenderWeaponQualification,
  resolveEquippedSharedPassives,
  type M2CombatBonusOutput,
} from './WorldCombatDualSealHelper'
import {
  buildM4CombatStatModifiers,
  createNatalWeaponCombatTimers,
  resetNatalWeaponCombatTimers,
} from './WorldCombatM4Helper'

export type { M2CombatBonusOutput }

export interface WorldCombatM2Context {
  readonly progression: ProgressionSlice
  readonly equipment: EquipmentSlice
  readonly equippedCombatKitId?: string
  readonly sect?: SectSlice
  readonly sectRegistry?: MartialSectRegistry
  readonly equipmentSuppressed?: boolean
  readonly natalWeapon?: NatalWeaponSlice
  readonly professionEconomy?: ProfessionEconomySlice
  readonly runtimeNowMs?: number
}

const GEM_SEAL_INJECTION_ICD_SEC = 4.0
const EMPTY_M2_BONUS: M2CombatBonusOutput = {
  bonusDamage: 0,
  healHp: 0,
  restoreMp: 0,
  shieldWard: 0,
  agileCooldownReduceSec: 0,
}

export class WorldCombatM2Bridge {
  readonly setRunner = new EquipmentSetCombatRunner()
  readonly talentState = new TalentRealtimeCombatState()
  readonly dualSealRunner = new DualSealAffixRunner()
  readonly m4Timers = createNatalWeaponCombatTimers()
  private gemSealIcdRemainingSec = 0
  private autoHitCounter = 0

  reset(): void {
    this.talentState.reset()
    this.dualSealRunner.reset()
    resetNatalWeaponCombatTimers(this.m4Timers)
    this.gemSealIcdRemainingSec = 0
    this.autoHitCounter = 0
  }

  syncEquipmentSets(equipment: EquipmentSlice, suppressed = false): void {
    if (suppressed) {
      this.setRunner.syncFromEquipment({
        silver: 0, slotEnhanceLevels: { weapon: 0, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 0 },
        equipped: {}, bag: [], overflowQueue: [], materials: {}, ownedGems: {},
      })
      return
    }
    this.setRunner.syncFromEquipment(equipment)
  }

  resolveEquippedSkills(
    combatSlice: CombatSlice, progressionSlice: ProgressionSlice, _equipmentSlice: EquipmentSlice,
    _suppressed = false, sectRegistry?: MartialSectRegistry, sectSlice?: SectSlice,
    slotOverrideSkillIds?: Partial<Readonly<Record<SkillSlotId, string>>>,
  ): Readonly<Record<SkillSlotId, CombatSkillDef>> {
    const kit =
      getCombatHeartMethodById(combatSlice.equippedCombatKitId) ??
      sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ??
      COMBAT_HEART_METHODS[0]
    if (!kit) return VO_MON_SKILL_BY_SLOT

    let effectiveKit = kit
    if (slotOverrideSkillIds && kit.empoweredSkills && kit.empoweredSkills.length > 0) {
      const byId = new Map(kit.empoweredSkills.map((s) => [s.skillId, s]))
      const substituted = kit.skills.map((baseSkill) => {
        const overrideId = slotOverrideSkillIds[baseSkill.slotId]
        const replacement = overrideId ? byId.get(overrideId) : undefined
        return replacement && replacement.slotId === baseSkill.slotId ? replacement : baseSkill
      })
      effectiveKit = { ...kit, skills: substituted }
    }

    const nodeLevels = filterAllowedSectNodeLevels(progressionSlice.combatTechniqueProgress[kit.id]?.nodeLevels ?? {}, sectSlice, sectRegistry)
    const kitLevel = progressionSlice.combatTechniqueProgress[kit.id]?.level ?? 1
    const passives = resolveEquippedSharedPassives(progressionSlice.equippedPassiveIds, sectRegistry)
    const resolvedList = getCombatBoxExecutor(effectiveKit.archetype).resolveActiveSkills(effectiveKit, nodeLevels, passives, kitLevel, 0)
    const bySlot: Record<SkillSlotId, CombatSkillDef> = { ...VO_MON_SKILL_BY_SLOT }
    for (const s of resolvedList) {
      const scaled = applyDaCauQuyenScalingToSkill(s, progressionSlice)
      bySlot[s.slotId] = applySectElementChannelOverride(scaled, sectRegistry, sectSlice)
    }
    return bySlot
  }

  tryConsumeGemSealInjection(
    slotId: SkillSlotId,
    equipment: EquipmentSlice,
    suppressed = false,
  ): ElementType | null {
    if (suppressed || this.gemSealIcdRemainingSec > 0) return null
    const triggerSlot = slotId === 'special' || slotId === 'ultimate'
    if (slotId === 'auto') this.autoHitCounter += 1
    if (!triggerSlot && !(slotId === 'auto' && this.autoHitCounter % 3 === 0)) return null
    const gemEntry = resolveEffectiveSocketedGems(equipment).find(
      (entry) => entry.slotId === 'weapon' || entry.slotId === 'ring',
    )
    if (!gemEntry) return null
    this.gemSealIcdRemainingSec = GEM_SEAL_INJECTION_ICD_SEC
    return gemEntry.gem.element
  }

  createBreakthroughSkillPort(
    combatSlice: CombatSlice, progressionSlice: ProgressionSlice, equipmentSlice: EquipmentSlice,
    equipmentSuppressed: boolean, sectRegistry?: MartialSectRegistry, sectSlice?: SectSlice,
  ): BreakthroughPlayerSkillPort {
    const skills = this.resolveEquippedSkills(combatSlice, progressionSlice, equipmentSlice, equipmentSuppressed, sectRegistry, sectSlice)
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
    readonly extraTimedModifiers?: readonly StatModifier[]
  }): ResolvedCombatStats {
    const { zoneTierIndex, playerSlice, combatSlice, context, playerHpFraction = 1 } = input
    const { progression, equipment, sect, sectRegistry, equipmentSuppressed } = context
    const mods: StatModifier[] = []

    const combatKit =
      getCombatHeartMethodById(combatSlice.equippedCombatKitId) ??
      sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ??
      COMBAT_HEART_METHODS[0]
    if (combatKit) {
      const combatNodeLevels = filterAllowedSectNodeLevels(
        progression.combatTechniqueProgress[combatKit.id]?.nodeLevels ?? {},
        sect,
        sectRegistry,
      )
      const profId = progression.equippedHeartMethods.professionId
      const profKit = profId ? getProfessionHeartMethodById(profId) : undefined
      const profProg = profId ? progression.professionTechniqueProgress[profId] : undefined
      const equippedPassives = resolveEquippedSharedPassives(progression.equippedPassiveIds, sectRegistry)
      this.dualSealRunner.syncActiveAffixes(
        collectActiveDualSealAffixes(combatKit, combatNodeLevels, equippedPassives, sectRegistry),
      )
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
      ...this.dualSealRunner.getActiveBuffModifiers(),
      ...collectSectCombatStatModifiers(sect, progression, sectRegistry).modifiers,
      ...(input.extraTimedModifiers ?? []),
    )

    if (!equipmentSuppressed) {
      mods.push(
        ...aggregateEquipmentStatModifiers(equipment),
        ...this.setRunner.getActiveBuffModifiers(),
      )
    }
    if (isPlayerBareHanded(equipment, equipmentSuppressed)) {
      mods.push(
        ...buildUnarmedMasteryStatModifiers({
          realmId: playerSlice.realmId,
          baseStats: playerSlice.baseStats,
          weaponSlotEnhanceLevel: equipmentSuppressed ? 0 : equipment.slotEnhanceLevels.weapon,
        }),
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

  resolveAttackQualifications(
    context: WorldCombatM2Context,
    skillElement: ElementOrPhysical,
    skillWeaponQualification?: WeaponQualificationKey,
  ): {
    readonly weaponKey: WeaponQualificationKey
    readonly weaponQualification: number
    readonly elementQualification: number
  } {
    return resolveBridgeAttackQualifications({
      equippedCombatKitId: context.equippedCombatKitId,
      sectRegistry: context.sectRegistry,
      progression: context.progression,
      skillElement,
      skillWeaponQualification,
    })
  }

  resolveDefenderWeaponQualification(
    progression: ProgressionSlice,
    weaponKey: WeaponQualificationKey,
  ): number {
    return resolveBridgeDefenderWeaponQualification(progression, weaponKey)
  }

  tick(dtSeconds: number, stats: ResolvedCombatStats, suppressed = false): M2CombatBonusOutput {
    this.talentState.tick(dtSeconds)
    this.dualSealRunner.tick(dtSeconds)
    this.gemSealIcdRemainingSec = Math.max(0, this.gemSealIcdRemainingSec - dtSeconds)
    if (suppressed) return EMPTY_M2_BONUS
    return this.setRunner.step(dtSeconds, stats)
  }

  onSkillCast(
    slotId: SkillSlotId, stats: ResolvedCombatStats, progression: ProgressionSlice,
    suppressed = false, targetSealStacks: Partial<Readonly<Record<ElementType, number>>> = {},
  ): M2CombatBonusOutput {
    if (slotId === 'agile') this.talentState.recordEvadeOrAgileSkill(new Set(progression.selectedTalentIds))
    const castOutcome = this.dualSealRunner.evaluateEvent({ event: 'on_skill_cast', targetSealStacks, stats, qualifications: progression.qualifications })
    const ds = slotId === 'agile'
      ? mergeDualSealOutcomes(castOutcome, this.dualSealRunner.evaluateEvent({ event: 'on_agile_cast', targetSealStacks, stats, qualifications: progression.qualifications }))
      : castOutcome
    const setRes = suppressed ? EMPTY_M2_BONUS : this.setRunner.onSkillCast(slotId, stats)
    return mergeDualSealIntoM2Output(setRes, ds)
  }

  onPlayerHit(input: {
    readonly isCrit: boolean; readonly targetHasSeal: boolean; readonly targetSealStacks?: Partial<Readonly<Record<ElementType, number>>>
    readonly targetMpRatio?: number; readonly targetTelegraphing: boolean; readonly playerHasWard: boolean; readonly playerHpFraction: number
    readonly stats: ResolvedCombatStats; readonly progression: ProgressionSlice; readonly suppressed?: boolean
  }): M2CombatBonusOutput & { readonly extraFinalDamageMult: number; readonly extraPenetration: number } {
    const talentSet = new Set(input.progression.selectedTalentIds)
    this.talentState.recordPlayerHitLanded(talentSet)
    const talentBonus = this.talentState.consumeHitDamageBonuses(talentSet, { targetHasSealsOrLowHp: input.targetHasSeal, playerHpFraction: input.playerHpFraction })
    const hitDs = this.dualSealRunner.evaluateEvent({
      event: 'on_hit', targetSealStacks: input.targetSealStacks ?? {}, stats: input.stats,
      qualifications: input.progression.qualifications, targetMpRatio: input.targetMpRatio,
    })
    const ds = input.isCrit
      ? mergeDualSealOutcomes(hitDs, this.dualSealRunner.evaluateEvent({
          event: 'on_crit', targetSealStacks: input.targetSealStacks ?? {}, stats: input.stats,
          qualifications: input.progression.qualifications, targetMpRatio: input.targetMpRatio,
        }))
      : hitDs
    const setRes = input.suppressed ? EMPTY_M2_BONUS : this.setRunner.onHit({
      isCrit: input.isCrit, targetHasSeal: input.targetHasSeal, targetTelegraphing: input.targetTelegraphing,
      playerHasWard: input.playerHasWard, stats: input.stats,
    })
    return { ...mergeDualSealIntoM2Output(setRes, ds), extraFinalDamageMult: 1 + talentBonus.finalDamageBonus, extraPenetration: talentBonus.extraPenetration }
  }

  onReactionTriggered(
    stats: ResolvedCombatStats, suppressed = false, progression?: ProgressionSlice,
    targetSealStacks: Partial<Readonly<Record<ElementType, number>>> = {}, triggerElement?: ElementType, playerSlice?: PlayerSlice,
  ): M2CombatBonusOutput {
    if (progression && playerSlice && triggerElement) grantReactionElementQualification({ playerSlice, progression, triggerElement })
    const ds = this.dualSealRunner.evaluateEvent({ event: 'on_reaction_triggered', targetSealStacks, stats, qualifications: progression?.qualifications })
    return mergeDualSealIntoM2Output(suppressed ? EMPTY_M2_BONUS : this.setRunner.onReactionTriggered(stats), ds)
  }

  onEnemyKilled(
    expGained: number, playerSlice: PlayerSlice, progression: ProgressionSlice,
    context?: WorldCombatM2Context, killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    const talentSet = new Set(progression.selectedTalentIds)
    this.talentState.recordPlayerKill(talentSet)
    if (talentSet.has('di_chien_duong_vo') && expGained > 0) {
      const bonusInsight = Number((expGained * 0.15).toFixed(4))
      playerSlice.insightCurrent = Number((playerSlice.insightCurrent + bonusInsight).toFixed(4))
      playerSlice.totalInsightGained = Number((playerSlice.totalInsightGained + bonusInsight).toFixed(4))
    }
    if (expGained > 0 && context) {
      grantKillWeaponQualification({
        equippedCombatKitId: context.equippedCombatKitId, sectRegistry: context.sectRegistry,
        playerSlice, progression, killElement, skillWeaponQualification,
      })
    }
  }

  onPlayerDamaged(input: {
    readonly damageTaken: number; readonly playerHasWard: boolean; readonly wardBrokeNow: boolean
    readonly stats: ResolvedCombatStats; readonly progression: ProgressionSlice
    readonly targetSealStacks?: Partial<Readonly<Record<ElementType, number>>>; readonly suppressed?: boolean
  }): M2CombatBonusOutput {
    const talentSet = new Set(input.progression.selectedTalentIds)
    const wardShieldProc = this.talentState.recordPlayerDamaged(talentSet, input.wardBrokeNow)
    const dsDmg = this.dualSealRunner.evaluateEvent({
      event: 'on_damage_taken', targetSealStacks: input.targetSealStacks ?? {}, stats: input.stats, qualifications: input.progression.qualifications,
    })
    const setRes = input.suppressed ? EMPTY_M2_BONUS : this.setRunner.onDamageTaken(input.damageTaken, input.playerHasWard, input.stats)
    const merged = mergeDualSealIntoM2Output(setRes, dsDmg, wardShieldProc ? Math.round(input.stats.maxHp * 0.1) : 0)
    if (!input.wardBrokeNow) return merged
    const dsBreak = this.dualSealRunner.evaluateEvent({
      event: 'on_ward_break', targetSealStacks: input.targetSealStacks ?? {}, stats: input.stats, qualifications: input.progression.qualifications,
    })
    return mergeDualSealIntoM2Output(merged, dsBreak)
  }
}
