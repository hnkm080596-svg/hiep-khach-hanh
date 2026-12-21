// Clean single-owner reward applier for Ky Ngo outcomes (Wave 6A).
// Dispatches Fu Yuan, Insight, Weapon Mastery, Six Arts EXP, Exclusive Scrolls, Silver, Materials, and Story Flags
// strictly through existing authoritative owners without violating Rule A1.

import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { creditSilver } from '../economy/SilverLedger'
import { creditMaterialWithStorageGuard } from '../equipment/InventoryBagCatalog'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import { gainSixArtExp } from '../six-arts/SixArtsSystem'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { KyNgoRewardSpec } from './KyNgoContracts'

export interface ApplyKyNgoRewardsInput {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly reward: KyNgoRewardSpec
  readonly consumedItemId?: string
  readonly consumedMaterials?: Readonly<Record<string, number>>
  readonly consumedSilver?: number
  readonly nowMs: number
}

export interface ApplyKyNgoRewardsResult {
  readonly silverCredited: number
  readonly silverDeducted: number
  readonly insightCredited: number
  readonly fuYuanCredited: number
  readonly consumedItemId: string | null
  readonly consumedMaterials: Readonly<Record<string, number>>
  readonly scrollAcquired: string | null
  readonly unlockedStoryFlags: readonly string[]
}

function applySilverAndMaterials(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  reward: KyNgoRewardSpec,
  nowMs: number,
): number {
  let silverCredited = 0
  if (reward.silver && reward.silver > 0 && slices.equipment && slices.professionEconomy) {
    const unitStats =
      (kernel.hasModule(UNIT_STATS_MODULE_ID)
        ? kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
        : undefined) ?? slices.unitStatsV3
    const bodyState = kernel.getDetachedSlice<BodyChaptersV3State>('body_meridians_v3') ?? slices.bodyChaptersV3
    const xinfaState =
      (kernel.hasModule(XINFA_MODULE_ID)
        ? kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
        : undefined) ?? slices.xinfaV3
    const lucCanSum = computeSelfCultivatedBaseStats(unitStats, bodyState, xinfaState).lucCanSum
    silverCredited = creditSilver(
      slices.equipment,
      slices.professionEconomy.silverLedger,
      Math.trunc(reward.silver),
      'quest',
      lucCanSum,
      nowMs,
    ).credited
    if (silverCredited > 0 && kernel.hasModule(UNIT_STATS_MODULE_ID)) {
      kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'sync_progress',
        payload: { silverBalance: Math.max(0, Math.round(slices.equipment.silver)) },
      })
    }
  }
  if (reward.materials && slices.equipment) {
    for (const [matId, qty] of Object.entries(reward.materials)) {
      if (qty > 0) {
        creditMaterialWithStorageGuard(slices.equipment, matId, Math.trunc(qty), {
          economySlice: slices.professionEconomy,
          nowMs,
        })
      }
    }
  }
  return silverCredited
}

function applyWeaponMasteryRewards(kernel: GameKernel, reward: KyNgoRewardSpec): void {
  if (!reward.weaponMasteryExp || !kernel.hasModule(UNIT_STATS_MODULE_ID)) return
  for (const [key, delta] of Object.entries(reward.weaponMasteryExp)) {
    if (typeof delta !== 'number' || delta <= 0) continue
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_weapon_mastery',
      payload: { weaponKey: key as WeaponMasteryKey, delta },
    })
  }
}

function applySixArtsRewards(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  reward: KyNgoRewardSpec,
): void {
  if (!reward.sixArtsExp) return
  const hasHomestead = kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)
  for (const [key, exp] of Object.entries(reward.sixArtsExp)) {
    if (typeof exp !== 'number' || exp <= 0) continue
    if (hasHomestead) {
      kernel.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'award_six_art_exp',
        payload: { artKey: key as SixArtKey, baseExp: exp },
      })
    } else if (slices.sixArtsHomestead?.sixArts) {
      gainSixArtExp({
        sixArts: slices.sixArtsHomestead.sixArts,
        artKey: key as SixArtKey,
        baseExp: exp,
      })
    }
  }
}

function applySixArtsAndMasteries(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  reward: KyNgoRewardSpec,
): void {
  applyWeaponMasteryRewards(kernel, reward)
  applySixArtsRewards(slices, kernel, reward)
}

function consumeSingleMaterial(
  slices: SaveV1SlicesBundle,
  itemId: string | undefined,
): string | null {
  if (!itemId || !slices.equipment) return null
  const owned = slices.equipment.materials[itemId] ?? 0
  if (owned <= 0) return null
  const nextQty = Math.max(0, owned - 1)
  if (nextQty <= 0) delete slices.equipment.materials[itemId]
  else slices.equipment.materials[itemId] = nextQty
  return itemId
}

function consumeMaterialsBundle(
  slices: SaveV1SlicesBundle,
  bundle: Readonly<Record<string, number>> | undefined,
): Record<string, number> {
  const deducted: Record<string, number> = {}
  if (!bundle || !slices.equipment) return deducted
  for (const [matId, rawQty] of Object.entries(bundle)) {
    const qty = Math.trunc(rawQty)
    if (qty <= 0) continue
    const owned = slices.equipment.materials[matId] ?? 0
    const actual = Math.min(owned, qty)
    if (actual <= 0) continue
    const nextQty = Math.max(0, owned - actual)
    if (nextQty <= 0) delete slices.equipment.materials[matId]
    else slices.equipment.materials[matId] = nextQty
    deducted[matId] = actual
  }
  return deducted
}

function creditInsightReward(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  insight: number | undefined,
): number {
  if (!insight || insight <= 0) return 0
  const amount = Math.trunc(insight)
  if (kernel.hasModule(UNIT_STATS_MODULE_ID)) {
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'credit_insight',
      payload: { amount, countTowardTotal: true },
    })
    const synced = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    if (synced) {
      // The kernel stores whole insight; keep the player slice fractional remainder so
      // sub-1 tick accumulations are never truncated on a Ky Ngo reward grant.
      const fractional = Math.max(0, slices.player.insightCurrent - Math.floor(slices.player.insightCurrent))
      slices.player.insightCurrent = Number((synced.insightCurrent + fractional).toFixed(4))
      slices.player.totalInsightGained = Number(
        Math.max(synced.totalInsightGained, slices.player.totalInsightGained).toFixed(4),
      )
      return amount
    }
  }
  slices.player.insightCurrent = Number((slices.player.insightCurrent + amount).toFixed(4))
  slices.player.totalInsightGained = Number((slices.player.totalInsightGained + amount).toFixed(4))
  return amount
}

function creditFuYuanReward(kernel: GameKernel, fuYuanDelta: number | undefined): number {
  if (!fuYuanDelta || fuYuanDelta <= 0 || !kernel.hasModule(UNIT_STATS_MODULE_ID)) return 0
  const res = kernel.dispatchCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'train_layer0_stat',
    payload: { statKey: 'fuYuan', delta: Math.trunc(fuYuanDelta) },
  })
  if (!res.ok) return 0
  const before = Number(res.data?.before ?? 0)
  const after = Number(res.data?.after ?? before)
  return Math.max(0, after - before)
}

function acquireScrollReward(kernel: GameKernel, scrollId: string | undefined): string | null {
  if (!scrollId || !kernel.hasModule(XINFA_MODULE_ID)) return null
  const acquireRes = kernel.dispatchCommand({
    moduleId: XINFA_MODULE_ID,
    action: 'acquire_scroll',
    payload: { scrollId, viaKyNgo: true },
  })
  return acquireRes.ok ? scrollId : null
}

function applyStoryFlagRewards(
  slices: SaveV1SlicesBundle,
  storyFlags: readonly string[] | undefined,
): string[] {
  const unlocked: string[] = []
  if (!storyFlags) return unlocked
  for (const flag of storyFlags) {
    if (!flag || slices.world.storyFlags[flag]) continue
    slices.world.storyFlags[flag] = true
    unlocked.push(flag)
  }
  return unlocked
}

function deductConsumedSilver(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  consumedSilver: number | undefined,
): number {
  const amount = typeof consumedSilver === 'number' && Number.isFinite(consumedSilver) ? Math.trunc(consumedSilver) : 0
  if (amount <= 0 || !slices.equipment) return 0
  const owned = Math.max(0, Math.round(slices.equipment.silver))
  const actual = Math.min(owned, amount)
  if (actual <= 0) return 0
  slices.equipment.silver = owned - actual
  if (kernel.hasModule(UNIT_STATS_MODULE_ID)) {
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'sync_progress',
      payload: { silverBalance: slices.equipment.silver },
    })
  }
  return actual
}

export function applyKyNgoRewards(input: ApplyKyNgoRewardsInput): ApplyKyNgoRewardsResult {
  const { slices, kernel, reward, nowMs } = input
  const consumedItemId = consumeSingleMaterial(slices, input.consumedItemId)
  const consumedMaterials = consumeMaterialsBundle(slices, input.consumedMaterials)
  const silverDeducted = deductConsumedSilver(slices, kernel, input.consumedSilver)
  const silverCredited = applySilverAndMaterials(slices, kernel, reward, nowMs)
  const insightCredited = creditInsightReward(slices, kernel, reward.insight)
  const fuYuanCredited = creditFuYuanReward(kernel, reward.fuYuanDelta)
  applySixArtsAndMasteries(slices, kernel, reward)
  const scrollAcquired = acquireScrollReward(kernel, reward.scrollId)
  const unlockedStoryFlags = applyStoryFlagRewards(slices, reward.storyFlags)
  return {
    silverCredited,
    silverDeducted,
    insightCredited,
    fuYuanCredited,
    consumedItemId,
    consumedMaterials,
    scrollAcquired,
    unlockedStoryFlags,
  }
}
