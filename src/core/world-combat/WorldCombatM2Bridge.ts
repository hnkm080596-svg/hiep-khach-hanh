// Bridges M2 Progression (CombatBoxExecutor, NodeSystem, Shared Passives, Body, Talents)
// and Equipment (7 slots, Blueprint Passives, Precious Minerals) into WorldCombatRuntime.

import {
  BODY_REFINEMENT_TIERS,
  EIGHT_MERIDIANS,
  FIVE_ORGANS_LIST,
} from '../../data/body/bodyProgressionCatalog'
import { getCombatHeartMethodById, COMBAT_HEART_METHODS, getProfessionHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import { aggregateBodyStatModifiers } from '../body/BodyProgressionSystem'
import type { CombatSkillDef, ElementOrPhysical, SkillSlotId } from '../contracts/combat'
import type { EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectCombatGaugeSnapshot, SectSlice } from '../contracts/sect'
import type { ResolvedCombatStats, StatModifier } from '../contracts/stats'
import {
  applyCombatModifiersToAssembledStats,
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '../combat/assembledCombatAdapter'
import { aggregateEquipmentStatModifiers } from '../equipment/EquipmentSystem'
import { buildUnarmedMasteryStatModifiers, isPlayerBareHanded } from '../equipment/UnarmedMastery'
import type { ElementType } from '../foundation/element'
import { aggregateAllCombatNodeAndPassiveModifiers, getCombatBoxExecutor } from '../nodes/CombatBoxExecutor'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { skillSlotIdToSlotKey } from '../combat/weaponKeyBridge'
import { resolveStaticV3MartialSkill } from '../../data/xinfa/v3MartialSkillsCatalog'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import { DEFAULT_STARTER_BASIC_SKILL_ID, type SkillSlotKey, type XinfaStaminaSpec } from '../xinfa/XinfaContracts'
import {
  collectSectCombatStatModifiers,
  evaluateActiveSectCombatGauge,
} from '../sect/MartialSectSystem'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import {
  aggregateStaticTalentStatModifiers,
  buildLowHpTalentStatModifiers,
  TalentRealtimeCombatState,
} from '../talent/TalentSystem'
import {
  applySectElementChannelOverride,
  filterAllowedSectNodeLevels,
  grantKillWeaponQualification,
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
  readonly getV3AssembledStats?: () => AssembledUnitStats
  readonly v3MainScrollId?: string | null
  readonly v3MainScrollRootLevel?: number
  readonly previewMainHeartScrollId?: string | null
  readonly xinfaAutoActivePassiveIds?: readonly string[]
  readonly xinfaLoadout?: Readonly<Partial<Record<SkillSlotKey, string | null>>>
  readonly xinfaLearnedSkillIds?: readonly string[]
  readonly xinfaSkillNodeLevels?: Readonly<Record<string, number>>
  readonly xinfaStaminaSpec?: XinfaStaminaSpec
  readonly onBonusCombatInsight?: (rawBonusInsight: number) => void
}

const PURGED_LEGACY_WUXING_VO_MON_SKILLS: ReadonlySet<string> = new Set([
  'vo_mon_liem_hoa_chuong',
  'vo_mon_lac_bo_than_phap',
  'vo_mon_cuu_cung_chan_dia',
])

function makeEmptySlotPlaceholderSkill(slotId: SkillSlotId): CombatSkillDef {
  return {
    skillId: `empty_slot_${slotId}`,
    slotId,
    nameKey: 'hud.skillSlotLockedHint',
    descriptionKey: 'hud.combatV3.tooltip.locked',
    element: 'physical',
    damageType: 'physical',
    damageComponents: [{ kind: 'physical', ratio: 1 }],
    powerMultiplier: 0,
    mpCost: 0,
    cooldownSec: 0,
    engageRangePx: 1,
    canTriggerReactions: false,
    comboExecutionMode: 'per_cast_cycle',
    stages: [
      {
        stageId: `empty_slot_${slotId}_stage`,
        animKey: 'attack',
        animFrames: 1,
        animFps: 20,
        contactFrame: 0,
        stagePowerRatio: 0,
        targetingMode: 'melee_arc',
        forwardGroundOffsetPx: 0,
        defaultAoeRadiusPx: 1,
        vfx: {
          burstKind: 'empty_slot_noop',
          vfxPackId: 'vfx_slash_basic',
          vfxFps: 24,
          vfxStartFrame: 0,
          vfxEndFrame: 1,
          vfxPeakFrame: 0,
          anchorPlane: 'body_25d',
          verticalOffsetPx: 0,
          worldScale: 0.1,
        },
      },
    ],
  }
}

export const NEUTRAL_EMPTY_SLOTS_DEFAULT: Readonly<Record<SkillSlotId, CombatSkillDef>> = {
  auto:
    resolveStaticV3MartialSkill(DEFAULT_STARTER_BASIC_SKILL_ID)?.combatSkillDef ??
    makeEmptySlotPlaceholderSkill('auto'),
  special: makeEmptySlotPlaceholderSkill('special'),
  agile: makeEmptySlotPlaceholderSkill('agile'),
  ultimate: makeEmptySlotPlaceholderSkill('ultimate'),
}

const EMPTY_M2_BONUS: M2CombatBonusOutput = {
  bonusDamage: 0,
  healHp: 0,
  restoreMp: 0,
  shieldWard: 0,
  agileCooldownReduceSec: 0,
}

function buildEquippedSkillsCacheSig(
  kitId: string,
  kitLevel: number,
  nodeLevels: Readonly<Record<string, number>>,
  passiveIds: readonly string[],
  sectId: string,
  overrides: Partial<Readonly<Record<SkillSlotId, string>>> | undefined,
  xinfa: Readonly<Partial<Record<SkillSlotKey, string | null>>> | undefined,
): string {
  const nKey = Object.entries(nodeLevels).map(([k, v]) => `${k}:${v}`).join(',')
  const oKey = overrides ? `${overrides.auto ?? ''},${overrides.special ?? ''},${overrides.agile ?? ''},${overrides.ultimate ?? ''}` : ''
  const xKey = xinfa ? `${xinfa.slot1 ?? ''},${xinfa.slot2 ?? ''},${xinfa.slot3 ?? ''},${xinfa.slot4 ?? ''},${xinfa.slotQ ?? ''}` : ''
  return `${kitId}|${kitLevel}|${sectId}|${passiveIds.join(',')}|${nKey}|${oKey}|${xKey}`
}

function buildLiveModsSignature(mods: readonly StatModifier[]): string {
  if (mods.length === 0) return ''
  let sig = ''
  for (let i = 0; i < mods.length; i += 1) {
    const m = mods[i]!
    if (i > 0) sig += ';'
    sig += `${m.id}|${m.stat}|${m.flat ?? 0}|${m.percent ?? 0}|${m.multiplier ?? 1}|${m.stacks ?? 1}`
  }
  return sig
}

export class WorldCombatM2Bridge {
  readonly talentState = new TalentRealtimeCombatState()
  readonly m4Timers = createNatalWeaponCombatTimers()
  private cachedSkillsSig = ''
  private cachedSkillsResult: Readonly<Record<SkillSlotId, CombatSkillDef>> | null = null
  private cachedTalentIdsRef: readonly string[] | null = null
  private cachedTalentIdsLen = -1
  private cachedTalentSet: ReadonlySet<string> = new Set()
  private cachedAssembledInput: AssembledUnitStats | null = null
  private cachedAssembledZoneTier = -1
  private cachedLiveModsSig = ''
  private cachedLiveAssembledStats: AssembledUnitStats | null = null
  private cachedAssembledResolved: ResolvedCombatStats | null = null
  private lastLiveAssembledStats: AssembledUnitStats | null = null

  private getSelectedTalentSet(selectedTalentIds: readonly string[]): ReadonlySet<string> {
    if (this.cachedTalentIdsRef === selectedTalentIds && this.cachedTalentIdsLen === selectedTalentIds.length) {
      return this.cachedTalentSet
    }
    this.cachedTalentIdsRef = selectedTalentIds
    this.cachedTalentIdsLen = selectedTalentIds.length
    this.cachedTalentSet = new Set(selectedTalentIds)
    return this.cachedTalentSet
  }

  getLastLiveAssembledStats(): AssembledUnitStats | null {
    return this.lastLiveAssembledStats
  }

  reset(): void {
    this.talentState.reset()
    resetNatalWeaponCombatTimers(this.m4Timers)
    this.cachedSkillsSig = ''
    this.cachedSkillsResult = null
    this.cachedTalentIdsRef = null
    this.cachedTalentIdsLen = -1
    this.cachedTalentSet = new Set()
    this.cachedAssembledInput = null
    this.cachedAssembledZoneTier = -1
    this.cachedLiveModsSig = ''
    this.cachedLiveAssembledStats = null
    this.cachedAssembledResolved = null
    this.lastLiveAssembledStats = null
  }

  resolveEquippedSkills(
    combatSlice: CombatSlice, progressionSlice: ProgressionSlice, _equipmentSlice: EquipmentSlice,
    _suppressed = false, sectRegistry?: MartialSectRegistry, sectSlice?: SectSlice,
    slotOverrideSkillIds?: Partial<Readonly<Record<SkillSlotId, string>>>,
    xinfaLoadout?: Readonly<Partial<Record<SkillSlotKey, string | null>>>,
  ): Readonly<Record<SkillSlotId, CombatSkillDef>> {
    const kit =
      getCombatHeartMethodById(combatSlice.equippedCombatKitId) ??
      sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ??
      COMBAT_HEART_METHODS[0]
    if (!kit) return NEUTRAL_EMPTY_SLOTS_DEFAULT

    const rawNodes = progressionSlice.combatTechniqueProgress[kit.id]?.nodeLevels ?? {}
    const kitLevel = progressionSlice.combatTechniqueProgress[kit.id]?.level ?? 1
    const sig = buildEquippedSkillsCacheSig(kit.id, kitLevel, rawNodes, progressionSlice.equippedPassiveIds, sectSlice?.activeSectId ?? '', slotOverrideSkillIds, xinfaLoadout)
    if (this.cachedSkillsResult && sig === this.cachedSkillsSig) return this.cachedSkillsResult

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

    const nodeLevels = filterAllowedSectNodeLevels(rawNodes, sectSlice, sectRegistry)
    const passives = resolveEquippedSharedPassives(progressionSlice.equippedPassiveIds, sectRegistry)
    const resolvedList = getCombatBoxExecutor(effectiveKit.archetype).resolveActiveSkills(effectiveKit, nodeLevels, passives, kitLevel, 0)
    const hasFullXinfaLoadout = Boolean(
      xinfaLoadout && ('slot2' in xinfaLoadout || 'slot3' in xinfaLoadout || 'slot4' in xinfaLoadout),
    )
    const fallbackV3Auto =
      resolveStaticV3MartialSkill('skill_basic_quyen_phap')?.combatSkillDef ??
      resolveStaticV3MartialSkill(DEFAULT_STARTER_BASIC_SKILL_ID)?.combatSkillDef ??
      NEUTRAL_EMPTY_SLOTS_DEFAULT.auto
    const bySlot: Record<SkillSlotId, CombatSkillDef> = hasFullXinfaLoadout
      ? { ...NEUTRAL_EMPTY_SLOTS_DEFAULT, auto: fallbackV3Auto }
      : { ...NEUTRAL_EMPTY_SLOTS_DEFAULT }
    for (const s of resolvedList) {
      if (PURGED_LEGACY_WUXING_VO_MON_SKILLS.has(s.skillId)) continue
      if (hasFullXinfaLoadout) continue
      bySlot[s.slotId] = applySectElementChannelOverride(s, sectRegistry, sectSlice)
    }
    if (xinfaLoadout) {
      this.applyXinfaLoadoutOverrides(bySlot, xinfaLoadout, resolvedList, sectRegistry, sectSlice)
    }
    this.cachedSkillsSig = sig
    this.cachedSkillsResult = bySlot
    return bySlot
  }

  private applyXinfaLoadoutOverrides(
    bySlot: Record<SkillSlotId, CombatSkillDef>,
    xinfaLoadout: Readonly<Partial<Record<SkillSlotKey, string | null>>>,
    equippedKitSkills: readonly CombatSkillDef[],
    sectRegistry?: MartialSectRegistry,
    sectSlice?: SectSlice,
  ): void {
    for (const slotId of ['auto', 'special', 'agile', 'ultimate'] as const) {
      const v3Id = xinfaLoadout[skillSlotIdToSlotKey(slotId)]
      if (typeof v3Id !== 'string' || v3Id.length === 0 || PURGED_LEGACY_WUXING_VO_MON_SKILLS.has(v3Id)) continue
      const existingId = bySlot[slotId]?.skillId
      if (existingId === v3Id) continue
      const def =
        resolveV3MartialSkill(v3Id, sectRegistry)?.combatSkillDef ??
        equippedKitSkills.find((s) => v3Id === s.skillId)
      if (!def || def.slotId !== slotId) continue
      bySlot[slotId] = applySectElementChannelOverride(def, sectRegistry, sectSlice)
    }
  }

  getActiveSectCombatGauge(context: WorldCombatM2Context | null): SectCombatGaugeSnapshot | null {
    if (!context?.sect || !context.sectRegistry) return null
    return evaluateActiveSectCombatGauge(
      context.sect,
      context.progression,
      context.sectRegistry,
      context.xinfaAutoActivePassiveIds,
    )
  }

  getSkillHpDrainFraction(slotId: SkillSlotId, context: WorldCombatM2Context): number {
    if ((slotId !== 'auto' && slotId !== 'special' && slotId !== 'ultimate') || !context.sect || !context.sectRegistry) return 0
    return evaluateActiveSectCombatGauge(
      context.sect,
      context.progression,
      context.sectRegistry,
      context.xinfaAutoActivePassiveIds,
    ).skillHpDrainFraction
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
    const selectedTalentSet = this.getSelectedTalentSet(progression.selectedTalentIds)
    const realtimeMods: StatModifier[] = [
      ...buildLowHpTalentStatModifiers(selectedTalentSet, playerHpFraction),
      ...this.talentState.getDynamicStatModifiers(),
      ...(input.extraTimedModifiers ?? []),
    ]

    if (context.getV3AssembledStats) {
      const assembled = context.getV3AssembledStats()
      const liveV3Mods: StatModifier[] = [
        ...realtimeMods,
        ...collectSectCombatStatModifiers(sect, progression, sectRegistry, context.xinfaAutoActivePassiveIds).modifiers,
        ...buildM4CombatStatModifiers({
          professionEconomy: context.professionEconomy,
          equipmentSuppressed,
          nowMs: context.runtimeNowMs ?? 0,
        }),
      ]
      const modsSig = buildLiveModsSignature(liveV3Mods)
      if (
        this.cachedAssembledResolved &&
        this.cachedAssembledInput === assembled &&
        this.cachedAssembledZoneTier === zoneTierIndex &&
        this.cachedLiveModsSig === modsSig &&
        this.cachedLiveAssembledStats !== null
      ) {
        this.lastLiveAssembledStats = this.cachedLiveAssembledStats
        return this.cachedAssembledResolved
      }
      const liveAssembled = applyCombatModifiersToAssembledStats(assembled, liveV3Mods)
      const resolved = buildResolvedCombatStatsFromAssembled({
        assembled,
        zoneTierIndex,
        timedModifiers: liveV3Mods,
      })
      this.cachedAssembledInput = assembled
      this.cachedAssembledZoneTier = zoneTierIndex
      this.cachedLiveModsSig = modsSig
      this.cachedLiveAssembledStats = liveAssembled
      this.cachedAssembledResolved = resolved
      this.lastLiveAssembledStats = liveAssembled
      return resolved
    }

    const staticMods: StatModifier[] = []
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
      staticMods.push(
        ...aggregateAllCombatNodeAndPassiveModifiers({
          combatKit,
          combatNodeLevels,
          professionKit: profKit,
          professionNodeLevels: profProg?.nodeLevels,
          equippedPassives,
        }),
      )
    }

    staticMods.push(
      ...aggregateBodyStatModifiers({
        progressionSlice: progression,
        refinementTiers: BODY_REFINEMENT_TIERS,
        meridians: EIGHT_MERIDIANS,
        organs: FIVE_ORGANS_LIST,
      }),
      ...aggregateStaticTalentStatModifiers(progression),
      ...collectSectCombatStatModifiers(sect, progression, sectRegistry).modifiers,
    )

    if (!equipmentSuppressed) {
      staticMods.push(...aggregateEquipmentStatModifiers(equipment))
    }
    if (isPlayerBareHanded(equipment, equipmentSuppressed)) {
      staticMods.push(
        ...buildUnarmedMasteryStatModifiers({
          baseStats: playerSlice.baseStats,
          weaponSlotEnhanceLevel: equipmentSuppressed ? 0 : equipment.slotEnhanceLevels.weapon,
        }),
      )
    }
    staticMods.push(
      ...buildM4CombatStatModifiers({
        natalWeapon: context.natalWeapon,
        professionEconomy: context.professionEconomy,
        equipmentSuppressed,
        nowMs: context.runtimeNowMs ?? 0,
      }),
    )

    const fallbackAssembled = buildFallbackPlayerAssembledStats({
      realmId: playerSlice.realmId,
      baseStats: playerSlice.baseStats,
    })
    return buildResolvedCombatStatsFromAssembled({
      assembled: fallbackAssembled,
      zoneTierIndex,
      timedModifiers: [...staticMods, ...realtimeMods],
    })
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

  tick(dtSeconds: number, _stats: ResolvedCombatStats, _suppressed = false): M2CombatBonusOutput {
    this.talentState.tick(dtSeconds)
    return EMPTY_M2_BONUS
  }

  onSkillCast(
    slotId: SkillSlotId, _stats: ResolvedCombatStats, progression: ProgressionSlice,
    _suppressed = false, _targetSealStacks: Partial<Readonly<Record<ElementType, number>>> = {},
  ): M2CombatBonusOutput {
    if (slotId === 'agile') this.talentState.recordEvadeOrAgileSkill(this.getSelectedTalentSet(progression.selectedTalentIds))
    return EMPTY_M2_BONUS
  }

  onPlayerHit(input: {
    readonly isCrit: boolean; readonly targetHasSeal: boolean; readonly targetSealStacks?: Partial<Readonly<Record<ElementType, number>>>
    readonly targetMpRatio?: number; readonly targetTelegraphing: boolean; readonly playerHasWard: boolean; readonly playerHpFraction: number
    readonly stats: ResolvedCombatStats; readonly progression: ProgressionSlice; readonly suppressed?: boolean
  }): M2CombatBonusOutput & { readonly extraFinalDamageMult: number; readonly extraPenetration: number } {
    const talentSet = this.getSelectedTalentSet(input.progression.selectedTalentIds)
    this.talentState.recordPlayerHitLanded(talentSet)
    const talentBonus = this.talentState.consumeHitDamageBonuses(talentSet, { targetHasSealsOrLowHp: input.targetHasSeal, playerHpFraction: input.playerHpFraction })
    return { ...EMPTY_M2_BONUS, extraFinalDamageMult: 1 + talentBonus.finalDamageBonus, extraPenetration: talentBonus.extraPenetration }
  }

  onEnemyKilled(
    expGained: number, playerSlice: PlayerSlice, progression: ProgressionSlice,
    context?: WorldCombatM2Context, killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    const talentSet = this.getSelectedTalentSet(progression.selectedTalentIds)
    this.talentState.recordPlayerKill(talentSet)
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
    const talentSet = this.getSelectedTalentSet(input.progression.selectedTalentIds)
    const wardShieldProc = this.talentState.recordPlayerDamaged(talentSet, input.wardBrokeNow)
    if (!wardShieldProc) return EMPTY_M2_BONUS
    return { ...EMPTY_M2_BONUS, shieldWard: Math.round(input.stats.maxHp * 0.1) }
  }
}
