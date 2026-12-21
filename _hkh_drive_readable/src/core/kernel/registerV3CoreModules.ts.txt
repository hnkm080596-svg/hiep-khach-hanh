// Registers the pluggable v3.1.1 core modules onto GameKernel and provides
// live 7-layer stat assembly directly from registered module contributions.

import { BODY_MERIDIANS_MODULE_ID, createBodyMeridiansFeatureModule } from '../body/BodyMeridiansModule'
import { createDuongThanhFeatureModule, DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { createResourcePoolsFeatureModule, RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import {
  createEquipmentV3FeatureModule,
  EQUIPMENT_V3_MODULE_ID,
  resolveMountMoveSpeedBonusV3,
  type EquipmentV3State,
} from '../equipment/EquipmentV3Module'
import { createSixArtsHomesteadFeatureModule, SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { createMingJiFeatureModule, MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import {
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
} from '../stats/CompactRealmCaps'
import { assembleUnitStats, type AssembledUnitStats } from '../stats/UnitStatAssembler'
import {
  createUnitStatsFeatureModule,
  UNIT_STATS_MODULE_ID,
  type UnitStatsLayer0State,
} from '../stats/UnitStatsModule'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import type { V3SectSkillPassivePort } from '../xinfa/V3SkillAndPassiveRegistry'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { createXinfaFeatureModule, XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import {
  buildSkillSlotHudContract,
  filterAutoCombatCastableSlots,
  shouldCancelMidCastOnWeaponSwap,
  validateSkillCastAtTime,
} from '../combat/WeaponCastValidator'
import { resolveWuxiaDamageHit } from '../combat/WuxiaDamagePipeline'
import {
  computeDungeonBossHpMultiplier,
  computeWeeklyLeaderboardDamage,
  evaluateCoopRewardEligibility,
  isEligibleForCoopDungeonChest,
} from '../dungeon/DungeonPolicyV3'
import {
  buildBlueprintAndMineralLayer2Contributions,
  computeWeaponWeiLi,
  resolveBareHandWeaponFallback,
} from '../equipment/EquipmentV3Policy'
import { resolveGuantongForCast } from '../xinfa/XinfaDeck'
import type { GameKernel } from './GameKernel'

export const V3_DOMAIN_POLICIES = {
  combat: {
    resolveWuxiaDamageHit,
    resolveGuantongForCast,
    validateSkillCastAtTime,
    buildSkillSlotHudContract,
    filterAutoCombatCastableSlots,
    shouldCancelMidCastOnWeaponSwap,
  },
  equipment: {
    computeWeaponWeiLi,
    resolveBareHandWeaponFallback,
    buildBlueprintAndMineralLayer2Contributions,
  },
  dungeon: {
    evaluateCoopRewardEligibility,
    computeDungeonBossHpMultiplier,
    isEligibleForCoopDungeonChest,
    computeWeeklyLeaderboardDamage,
  },
} as const

export function registerV3CoreModules(
  kernel: GameKernel,
  options?: { readonly sectRegistry?: V3SectSkillPassivePort },
): void {
  if (!kernel.hasModule(UNIT_STATS_MODULE_ID)) {
    kernel.registerModule(createUnitStatsFeatureModule())
  }
  if (!kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    kernel.registerModule(createResourcePoolsFeatureModule())
  }
  if (!kernel.hasModule(BODY_MERIDIANS_MODULE_ID)) {
    kernel.registerModule(createBodyMeridiansFeatureModule())
  }
  if (!kernel.hasModule(EQUIPMENT_V3_MODULE_ID)) {
    kernel.registerModule(createEquipmentV3FeatureModule())
  }
  if (!kernel.hasModule(XINFA_MODULE_ID)) {
    kernel.registerModule(createXinfaFeatureModule({ sectRegistry: options?.sectRegistry }))
  }
  if (!kernel.hasModule(DUONG_THANH_MODULE_ID)) {
    kernel.registerModule(createDuongThanhFeatureModule())
  }
  if (!kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
    kernel.registerModule(createSixArtsHomesteadFeatureModule())
  }
  if (!kernel.hasModule(MING_JI_MODULE_ID)) {
    kernel.registerModule(createMingJiFeatureModule())
  }
}

export function assembleKernelUnitStats(
  kernel: GameKernel,
  options?: {
    readonly hasSpecialistTalent?: boolean
    readonly mountMoveSpeedBonus?: number
  },
): AssembledUnitStats {
  const statsState = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const xinfaState = kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
  const equipState = kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)
  const mainScrollId = xinfaState?.xinfaDeck.mainScrollId ?? null
  const mainScrollPrimary = mainScrollId ? (XINFA_SCROLLS_BY_ID.get(mainScrollId)?.primaryPianxiang ?? null) : null
  const mountBonus = options?.mountMoveSpeedBonus ?? resolveMountMoveSpeedBonusV3(equipState)

  return assembleUnitStats({
    realmId: statsState?.realmId ?? 'postnatal',
    layer0BaseStats: statsState?.layer0BaseStats ?? createInitialLayer0BaseStats(),
    layer0WeaponMasteries: statsState?.layer0WeaponMasteries ?? createInitialWeaponMasteries(),
    contributions: kernel.collectStatContributions(),
    mainScrollPrimaryPianxiang: mainScrollPrimary,
    hasSpecialistTalent: options?.hasSpecialistTalent ?? statsState?.hasSpecialistTalent ?? false,
    mountMoveSpeedBonus: mountBonus,
  })
}
