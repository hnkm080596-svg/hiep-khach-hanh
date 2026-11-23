// Internal helpers for MartialSectSystem keeping MartialSectSystem < 400 LOC
// and Rule A13 isolated (zero concrete sectId literals).

import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import type { ProgressionSlice } from '../contracts/progression'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { MartialSectModule, SectModuleDutyResult } from './MartialSectKit'
import type { MartialSectRegistry } from './MartialSectRegistry'

const FALLBACK_CULTIVATION_ID = 'cultivation_vo_mon_basic'

export function getSectBranchRanks(
  module: MartialSectModule,
  sectState: Record<string, unknown> | undefined,
) {
  const branch = typeof sectState?.branch === 'string' ? sectState.branch : undefined
  const filtered = module.ranksAndDuties.filter((r) => !r.branch || !branch || r.branch === branch)
  return filtered.length > 0 ? filtered : module.ranksAndDuties
}

export function revokeSectExclusiveAssets(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatSlice: CombatSlice
  readonly sectSlice: SectSlice
  readonly registry: MartialSectRegistry
  readonly targetSect: string
  readonly lockPermanently: boolean
}): { readonly revokedHeartMethodIds: string[]; readonly revokedPassiveIds: string[] } {
  const { playerSlice, progressionSlice, combatSlice, sectSlice, registry, targetSect, lockPermanently } = input
  const exclusiveMethods = registry.listExclusiveHeartMethodIds(targetSect)
  const exclusivePassives = registry.listExclusivePassiveIds(targetSect)
  const methodSet = new Set(exclusiveMethods)
  const passiveSet = new Set(exclusivePassives)

  if (methodSet.has(progressionSlice.equippedHeartMethods.cultivationId)) {
    const fallback = progressionSlice.ownedCultivationHeartMethodIds.find((id) => !methodSet.has(id)) ?? FALLBACK_CULTIVATION_ID
    if (!progressionSlice.ownedCultivationHeartMethodIds.includes(fallback)) {
      progressionSlice.ownedCultivationHeartMethodIds.push(fallback)
    }
    progressionSlice.equippedHeartMethods.cultivationId = fallback
    playerSlice.insightPerSecondBase = 1.0
  }
  if (methodSet.has(combatSlice.equippedCombatKitId)) {
    const fallbackKit = progressionSlice.ownedCombatHeartMethodIds.find((id) => !methodSet.has(id)) ?? VO_MON_BASIC_KIT_ID
    if (!progressionSlice.ownedCombatHeartMethodIds.includes(fallbackKit)) {
      progressionSlice.ownedCombatHeartMethodIds.push(fallbackKit)
    }
    combatSlice.equippedCombatKitId = fallbackKit
  }

  progressionSlice.equippedPassiveIds = progressionSlice.equippedPassiveIds.filter((id) => !passiveSet.has(id))
  if (lockPermanently) {
    for (const id of exclusiveMethods) {
      if (!sectSlice.lockedSectHeartMethodIds.includes(id)) sectSlice.lockedSectHeartMethodIds.push(id)
    }
    for (const id of exclusivePassives) {
      if (!sectSlice.lockedSectPassiveIds.includes(id)) sectSlice.lockedSectPassiveIds.push(id)
    }
  }
  return { revokedHeartMethodIds: [...exclusiveMethods], revokedPassiveIds: [...exclusivePassives] }
}

function syncRankAfterBranchDuty(
  dutyId: string,
  mod: MartialSectModule,
  state: Record<string, unknown>,
  sectSlice: SectSlice,
): void {
  if (dutyId === 'convert_to_xuat_gia') {
    const ranks = getSectBranchRanks(mod, state)
    sectSlice.rankId = ranks[0]?.rankId ?? sectSlice.rankId
    return
  }
  if (!mod.ranksAndDuties.some((r) => Boolean(r.branch))) return
  const ranks = getSectBranchRanks(mod, state)
  if (!sectSlice.rankId || ranks.some((r) => r.rankId === sectSlice.rankId)) return

  const prevRank = mod.ranksAndDuties.find((r) => r.rankId === sectSlice.rankId)
  const prevBranchRanks = prevRank?.branch
    ? mod.ranksAndDuties.filter((r) => r.branch === prevRank.branch)
    : mod.ranksAndDuties
  const prevIdx = prevBranchRanks.findIndex((r) => r.rankId === sectSlice.rankId)
  const mappedRank = prevIdx >= 0 ? ranks[Math.min(prevIdx, ranks.length - 1)] : ranks[0]
  sectSlice.rankId = mappedRank?.rankId ?? sectSlice.rankId
}

export function applyModuleDutySideEffects(input: {
  readonly dutyId: string
  readonly res: SectModuleDutyResult
  readonly mod: MartialSectModule
  readonly state: Record<string, unknown>
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly sectSlice: SectSlice
}): void {
  const { dutyId, res, mod, state, playerSlice, progressionSlice, sectSlice } = input
  if (res.contributionDelta && res.contributionDelta > 0) sectSlice.contribution += res.contributionDelta
  if (res.clearSatKhi) sectSlice.satKhi = 0
  if (res.unlockedCultivationId && !progressionSlice.ownedCultivationHeartMethodIds.includes(res.unlockedCultivationId)) {
    progressionSlice.ownedCultivationHeartMethodIds.push(res.unlockedCultivationId)
  }
  if (res.unlockedCombatKitId && !progressionSlice.ownedCombatHeartMethodIds.includes(res.unlockedCombatKitId)) {
    progressionSlice.ownedCombatHeartMethodIds.push(res.unlockedCombatKitId)
    progressionSlice.combatTechniqueProgress[res.unlockedCombatKitId] = { level: 1, nodeLevels: {} }
  }
  if (res.unlockedPassiveId && !progressionSlice.unlockedPassiveIds.includes(res.unlockedPassiveId)) {
    progressionSlice.unlockedPassiveIds.push(res.unlockedPassiveId)
  }
  if (res.purgeCultivationIds?.length) {
    const purgeSet = new Set(res.purgeCultivationIds)
    if (purgeSet.has(progressionSlice.equippedHeartMethods.cultivationId)) {
      progressionSlice.equippedHeartMethods.cultivationId = FALLBACK_CULTIVATION_ID
      playerSlice.insightPerSecondBase = 1.0
    }
  }
  if (res.purgePassiveIds?.length) {
    const pSet = new Set(res.purgePassiveIds)
    progressionSlice.equippedPassiveIds = progressionSlice.equippedPassiveIds.filter((id) => !pSet.has(id))
  }
  syncRankAfterBranchDuty(dutyId, mod, state, sectSlice)
}
