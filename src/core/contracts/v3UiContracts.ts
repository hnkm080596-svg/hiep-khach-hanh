// Self-Explanatory UI State Contracts (v3.1.1, Ch. #04 Sec 3.2 - Decision A2).
// Pure readonly projections built directly from GameKernel + UnitStatAssembler for Owner-Designed UI.
// Zero Vue/Pinia imports; zero hidden formulas required on the presentation side.

import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import {
  buildSkillSlotHudContract,
  type CastableSkillDescriptor,
  type SkillSlotHudContract,
} from '../combat/WeaponCastValidator'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import { EQUIPMENT_V3_MODULE_ID, resolveMountMoveSpeedBonusV3, type EquipmentV3State } from '../equipment/EquipmentV3Module'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import type { StatContribution, StatLayerIndex } from '../kernel/GameModule'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import {
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  type WeaponMasteryKey,
} from '../stats/CompactRealmCaps'
import { evaluateAutomaticRealmProgress, type AutomaticRealmProgressInfo } from '../stats/SelfCultivatedStats'
import { assembleUnitStats, type AssembledUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { resolveV3MartialSkill, type V3SectSkillPassivePort } from '../xinfa/V3SkillAndPassiveRegistry'
import type { SkillSlotKey, XinfaPersistedState } from '../xinfa/XinfaContracts'
import { resolveGuantongForCast } from '../xinfa/XinfaDeck'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { resolveWorldClockSummary, type WorldClockSummary } from '../world/WorldClock'

const HUD_SKILL_SLOT_KEYS: readonly SkillSlotKey[] = ['slot1', 'slot2', 'slot3', 'slot4']

export interface V3OwnerUiContractsBundle {
  readonly schemaVersion: 3
  readonly generatedAtMs: number
  // 1. Top HUD Header, Layer-0 Progression Summary & 3 Independent 24h Pools + Tra Dao (4A)
  readonly hudHeaderAndPools: {
    readonly realmId: AssembledUnitStats['realmId']
    readonly realmTotalCap: number
    readonly layer: number
    readonly silverBalance: number
    readonly insightCurrent: number
    readonly combatExp: number
    readonly totalInsightGained: number
    readonly realmInsightAccumulated: number
    readonly activeSectId: string | null
    readonly layer0SubCap: number
    readonly weaponMasteryCap: number
    readonly currentZoneId: string | null
    readonly isCultivatingChuThien: boolean
    readonly pools: Readonly<Record<string, unknown>> | null
    readonly moodScore: number
    readonly moodMultiplier: number
    readonly worldMode: 'solo' | 'online_hub' | 'coop_instance'
    readonly restHotkeyLabel: '[Z]'
    readonly worldClock: WorldClockSummary
    readonly playedDayCount?: number
  }
  // 2. Character 7-Layer Stats, Layer-0 Summary, 5 Pianxiang, 8 Meridians (+8..+32) & Quan The
  readonly unitStats: {
    readonly assembled: AssembledUnitStats
    readonly layer0Summary: Readonly<Record<string, unknown>> | null
    readonly bodyAndMeridians: Readonly<Record<string, unknown>> | null
  }
  // 3. Xinfa Deck (1+3), Shared Passive Pool (4/6/8/10), Guantong/Aoyi & Tan Cong 80%
  readonly xinfaAndSkillBar: Readonly<Record<string, unknown>> | null
  // 3b. Evaluated 5-Slot QCBH Skill Bar HUD State ([1..4][Q], Weapon Lock, -MP <= 50%, Basic Guard)
  readonly skillBarHud: readonly SkillSlotHudContract[]
  // 4. Duong Thanh (6 Training Drills, Mood & NPC Gifting -> Skill Teaching / Quest Chains; zero NPC follow)
  readonly duongThanh: Readonly<Record<string, unknown>> | null
  // 5. Homestead 3D (Lv 1..12, 4 Hermit Scrolls) + 6 Six Arts (0..200) + PvE Escort
  readonly sixArtsHomestead: Readonly<Record<string, unknown>> | null
  // 6. Standalone 13 Ming Ji (Layer 6, 1+2 slots, weekly swap cooldown)
  readonly mingJi: Readonly<Record<string, unknown>> | null
  // 6b. Organic Automatic Canh Gioi Title Milestone & Self-Cultivated Summary (zero breakthrough lock)
  readonly automaticRealm: AutomaticRealmProgressInfo
  // 7. Equipment V3 (7 slots, WeaponWeiLi, Blueprints & Minerals), Sect & Market Metadata
  readonly equipmentSectMarket: {
    readonly registeredKernelModuleIds: readonly string[]
    readonly equipmentV3: Readonly<Record<string, unknown>> | null
    readonly consignmentTaxRate: 0.1
    readonly consignmentDepositRate: 0.02
    readonly pveEscortOnly: true
    readonly satKhiDormant: true
    readonly controlsSchema: 'qcbh_v3'
    readonly sectPrecepts?: {
      readonly blocksAlcoholConsumables: boolean
      readonly blocksMeatConsumables: boolean
    }
  }
}

export interface BuildV3OwnerUiContractsInput {
  readonly kernel: GameKernel
  readonly nowMs: number
  readonly worldMode?: 'solo' | 'online_hub' | 'coop_instance'
  readonly currentZoneId?: string | null
  readonly isCultivatingChuThien?: boolean
  readonly currentMp?: number
  readonly isSilenced?: boolean
  readonly equippedWeaponOverride?: WeaponMasteryKey
  readonly cooldownsBySlot?: Readonly<Partial<Record<SkillSlotKey, number>>>
  readonly extraMpReductionBySlot?: Readonly<Partial<Record<SkillSlotKey, number>>>
  readonly talentMpMultiplierBySlot?: Readonly<Partial<Record<SkillSlotKey, number>>>
  readonly activeSkillsForHud?: Readonly<Partial<Record<SkillSlotKey, CastableSkillDescriptor | null>>>
  readonly betrayedSectIds?: readonly string[]
  readonly sectRegistry?: V3SectSkillPassivePort
  readonly extraLiveContributions?: readonly StatContribution[]
  readonly worldTimeOfDay01?: number
  readonly worldDayCount?: number
  readonly playedDayCount?: number
  readonly sectPrecepts?: {
    readonly blocksAlcoholConsumables: boolean
    readonly blocksMeatConsumables: boolean
  }
}

function assembleKernelStatsWithLiveContributions(
  kernel: GameKernel,
  extraLiveContributions: readonly StatContribution[],
): AssembledUnitStats {
  const statsState = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const xinfaState = kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
  const equipState = kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)
  const mainScrollId = xinfaState?.xinfaDeck.mainScrollId ?? null
  const mainScrollPrimary = mainScrollId ? (XINFA_SCROLLS_BY_ID.get(mainScrollId)?.primaryPianxiang ?? null) : null
  const baseByLayer = kernel.collectStatContributions()
  const mergedByLayer: Record<StatLayerIndex, StatContribution[]> = {
    0: [...baseByLayer[0]],
    1: [...baseByLayer[1]],
    2: [...baseByLayer[2]],
    3: [...baseByLayer[3]],
    4: [...baseByLayer[4]],
    5: [...baseByLayer[5]],
    6: [...baseByLayer[6]],
  }
  for (const contrib of extraLiveContributions) {
    mergedByLayer[contrib.layer].push(contrib)
  }
  return assembleUnitStats({
    realmId: statsState?.realmId ?? 'postnatal',
    layer0BaseStats: statsState?.layer0BaseStats ?? createInitialLayer0BaseStats(),
    layer0WeaponMasteries: statsState?.layer0WeaponMasteries ?? createInitialWeaponMasteries(),
    contributions: mergedByLayer,
    mainScrollPrimaryPianxiang: mainScrollPrimary,
    hasSpecialistTalent: statsState?.hasSpecialistTalent ?? false,
    mountMoveSpeedBonus: resolveMountMoveSpeedBonusV3(equipState),
  })
}

function readNum(rec: Readonly<Record<string, unknown>> | null | undefined, key: string, fallback: number): number {
  const v = rec?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function resolveFallbackHudSkillId(
  slotKey: SkillSlotKey,
  loadout: Partial<Record<SkillSlotKey, string | null>>,
): string | null {
  if (slotKey === 'slot2' || slotKey === 'slot4' || slotKey === 'slotQ') return null
  const raw = loadout[slotKey]
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

function buildFallbackSlotDescriptor(input: {
  readonly fallbackSkillId: string | null
  readonly catalogEntry: ReturnType<typeof resolveV3MartialSkill>
  readonly equippedWeaponType: WeaponMasteryKey
  readonly assembled: AssembledUnitStats
}): CastableSkillDescriptor | null {
  const { fallbackSkillId, catalogEntry } = input
  if (!fallbackSkillId) return null
  const toggleSpec = catalogEntry?.combatSkillDef?.toggleStanceSpec
  const baseMpCost = toggleSpec
    ? Math.max(1, Math.round(input.assembled.maxMp * toggleSpec.activationMaxMpFraction))
    : (catalogEntry?.mpCost ?? 0)
  return {
    skillId: fallbackSkillId,
    requiredWeaponTypes: catalogEntry?.requiredWeaponTypes ?? [input.equippedWeaponType],
    pianxiangType: catalogEntry?.pianxiangType ?? input.assembled.mainPianxiang ?? 'gang',
    baseMpCost,
    ...(catalogEntry?.tags ? { tags: catalogEntry.tags } : {}),
    ...(catalogEntry?.sectExclusiveAffiliation
      ? { sectExclusiveAffiliation: catalogEntry.sectExclusiveAffiliation }
      : {}),
  }
}

function buildHudSkillSlotContracts(input: {
  readonly buildOpts: BuildV3OwnerUiContractsInput
  readonly assembled: AssembledUnitStats
  readonly xinfaContract: Readonly<Record<string, unknown>> | null
  readonly equipContract: Readonly<Record<string, unknown>> | null
  readonly activeSectId: string | null
}): readonly SkillSlotHudContract[] {
  const resolvedWeapon = (input.equipContract?.resolvedWeapon as { weaponType?: WeaponMasteryKey } | undefined)?.weaponType
  const equippedWeaponType: WeaponMasteryKey = input.buildOpts.equippedWeaponOverride ?? resolvedWeapon ?? 'quyen'
  const currentMp = input.buildOpts.currentMp ?? input.assembled.maxMp
  const loadout = (input.xinfaContract?.equippedSkillLoadout as Partial<Record<SkillSlotKey, string | null>> | undefined) ?? {}
  const learnedSet = new Set<string>(
    Array.isArray(input.xinfaContract?.learnedSkillIds)
      ? (input.xinfaContract!.learnedSkillIds as string[])
      : [],
  )
  const mainScrollId =
    typeof input.xinfaContract?.mainScrollId === 'string' && input.xinfaContract.mainScrollId.length > 0
      ? input.xinfaContract.mainScrollId
      : null
  const globalExchangeActive = Boolean(
    input.assembled.exchangePianxiangEnabled || input.xinfaContract?.exchangePianxiangEnabled,
  )

  return HUD_SKILL_SLOT_KEYS.map((slotKey) => {
    const providedSkill = input.buildOpts.activeSkillsForHud?.[slotKey]
    const fallbackSkillId = resolveFallbackHudSkillId(slotKey, loadout)
    const lookupId = fallbackSkillId ?? providedSkill?.skillId ?? null
    const catalogEntry = lookupId ? resolveV3MartialSkill(lookupId, input.buildOpts.sectRegistry) : undefined
    const descriptor =
      providedSkill !== undefined
        ? providedSkill
        : buildFallbackSlotDescriptor({ fallbackSkillId, catalogEntry, equippedWeaponType, assembled: input.assembled })
    const isLearned =
      descriptor !== null &&
      (input.buildOpts.activeSkillsForHud !== undefined || learnedSet.has(descriptor.skillId))
    const guantongGroups = catalogEntry?.spellGroupIds ?? (catalogEntry?.spellGroupId ? [catalogEntry.spellGroupId] : [])
    const guantongGrantsExchange =
      Boolean(mainScrollId && guantongGroups.length > 0) &&
      resolveGuantongForCast(mainScrollId, guantongGroups).some((rule) => rule.grantsExchangePianxiang)
    const exchangePianxiangActive = globalExchangeActive || guantongGrantsExchange

    const isToggleSpec = Boolean(catalogEntry?.combatSkillDef?.toggleStanceSpec)
    const extraReduction = input.buildOpts.extraMpReductionBySlot?.[slotKey] ?? 0
    const safeExtraReduction = Number.isFinite(extraReduction) && extraReduction > 0 ? extraReduction : 0
    const slotMpReductionRate = isToggleSpec ? 0 : Math.min(0.5, Math.max(0, input.assembled.mpCostReductionRate) + safeExtraReduction)
    const slotTalentMpMultiplier = isToggleSpec ? 1 : (input.buildOpts.talentMpMultiplierBySlot?.[slotKey] ?? 1)

    return buildSkillSlotHudContract({
      validation: {
        slotKey,
        skill: descriptor,
        equippedWeaponType,
        isSkillLearned: isLearned,
        currentAffiliation: input.activeSectId,
        betrayedSectIds: input.buildOpts.betrayedSectIds,
        currentMp,
        mpCostReductionRate: slotMpReductionRate,
        talentMpMultiplier: slotTalentMpMultiplier,
        cooldownRemainingSec: input.buildOpts.cooldownsBySlot?.[slotKey] ?? 0,
        isSilenced: Boolean(input.buildOpts.isSilenced),
      },
      unitMainPianxiang: input.assembled.mainPianxiang,
      unitPianxiangTotals: input.assembled.pianxiang,
      exchangePianxiangActive,
      penaltyBypassReason: guantongGrantsExchange && !globalExchangeActive ? 'GUANTONG_EXCHANGE' : undefined,
    })
  })
}

export function buildV3OwnerUiContracts(input: BuildV3OwnerUiContractsInput): V3OwnerUiContractsBundle {
  const all = input.kernel.exportAllUiContracts()
  const assembled =
    input.extraLiveContributions && input.extraLiveContributions.length > 0
      ? assembleKernelStatsWithLiveContributions(input.kernel, input.extraLiveContributions)
      : assembleKernelUnitStats(input.kernel)
  const unitStatsRaw = all[UNIT_STATS_MODULE_ID] ?? null
  const equipRaw = all[EQUIPMENT_V3_MODULE_ID] ?? null
  const xinfaRaw = all[XINFA_MODULE_ID] ?? null
  const duongThanh = all[DUONG_THANH_MODULE_ID] ?? null
  const worldMode = input.worldMode ?? 'solo'
  const layer = readNum(unitStatsRaw, 'layer', 1)
  const silverBalance = readNum(unitStatsRaw, 'silverBalance', 0)
  const insightCurrent = readNum(unitStatsRaw, 'insightCurrent', 0)
  const combatExp = readNum(unitStatsRaw, 'combatExp', 0)
  const totalInsightGained = readNum(unitStatsRaw, 'totalInsightGained', 0)
  const realmInsightAccumulated = readNum(unitStatsRaw, 'realmInsightAccumulated', totalInsightGained)
  const activeSectId = typeof unitStatsRaw?.activeSectId === 'string' ? unitStatsRaw.activeSectId : null
  const layer0SubCap = readNum(unitStatsRaw, 'layer0SubCap', GLOBAL_LUC_CAN_TOTAL_CAP)
  const weaponMasteryCap = readNum(unitStatsRaw, 'weaponMasteryCap', GLOBAL_WEAPON_MASTERY_CAP)
  const moodScore = typeof duongThanh?.moodScore === 'number' ? duongThanh.moodScore : 85
  const moodMultiplier = typeof duongThanh?.moodMultiplier === 'number' ? duongThanh.moodMultiplier : 1.2
  const bodySlice = input.kernel.getDetachedSlice<BodyChaptersV3State>(BODY_MERIDIANS_MODULE_ID)
  const xinfaSlice = input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
  const unitStatsSlice = input.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const automaticRealm = evaluateAutomaticRealmProgress(unitStatsSlice, bodySlice, xinfaSlice, assembled.realmId)
  const skillBarHud = buildHudSkillSlotContracts({
    buildOpts: input,
    assembled,
    xinfaContract: xinfaRaw,
    equipContract: equipRaw,
    activeSectId,
  })

  // exportAllUiContracts(), assembleKernelUnitStats(), and helpers already return freshly detached objects.
  return {
    schemaVersion: 3,
    generatedAtMs: input.nowMs,
    hudHeaderAndPools: {
      realmId: assembled.realmId,
      realmTotalCap: assembled.realmBudget.totalCap,
      layer,
      silverBalance,
      insightCurrent,
      combatExp,
      totalInsightGained,
      realmInsightAccumulated,
      activeSectId,
      layer0SubCap,
      weaponMasteryCap,
      currentZoneId: input.currentZoneId ?? null,
      isCultivatingChuThien: Boolean(input.isCultivatingChuThien),
      pools: all[RESOURCE_POOLS_MODULE_ID] ?? null,
      moodScore,
      moodMultiplier,
      worldMode,
      restHotkeyLabel: '[Z]',
      worldClock: resolveWorldClockSummary(input.worldTimeOfDay01, input.worldDayCount),
      playedDayCount:
        typeof input.playedDayCount === 'number' && Number.isFinite(input.playedDayCount) && input.playedDayCount >= 1
          ? Math.floor(input.playedDayCount)
          : 1,
    },
    unitStats: {
      assembled,
      layer0Summary: unitStatsRaw,
      bodyAndMeridians: all[BODY_MERIDIANS_MODULE_ID] ?? null,
    },
    xinfaAndSkillBar: xinfaRaw,
    skillBarHud,
    duongThanh,
    sixArtsHomestead: all[SIX_ARTS_HOMESTEAD_MODULE_ID] ?? null,
    mingJi: all[MING_JI_MODULE_ID] ?? null,
    automaticRealm,
    equipmentSectMarket: {
      registeredKernelModuleIds: input.kernel.listModuleIds(),
      equipmentV3: equipRaw,
      consignmentTaxRate: 0.1,
      consignmentDepositRate: 0.02,
      pveEscortOnly: true,
      satKhiDormant: true,
      controlsSchema: 'qcbh_v3',
      ...(input.sectPrecepts ? { sectPrecepts: input.sectPrecepts } : {}),
    },
  }
}
