// Leaf consumable buff/material side-effect helper keeping homestead craft orchestration strictly acyclic.

import { PROFESSION_CONSUMABLES_BY_ID } from '../../data/professions/wuXingProfessionCatalog'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { decrementMaterialClean } from '../equipment/InventoryBagCatalog'
import type { GameKernel } from '../kernel/GameKernel'
import { recordWineDrinkTimestamp } from '../profession/WuXingProfessionSystem'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export function applyConsumableSideEffects(
  slices: SaveV1SlicesBundle,
  consumableKey: string,
  nowMs: number,
  kernel?: GameKernel,
): void {
  const { equipment } = ensureM2SlicesPresent(slices)
  decrementMaterialClean(equipment.materials, consumableKey, 1)
  const profDef = PROFESSION_CONSUMABLES_BY_ID.get(consumableKey)
  if (!profDef) return
  if (profDef.insightGain > 0) {
    slices.player.insightCurrent += profDef.insightGain
    slices.player.totalInsightGained += profDef.insightGain
    if (kernel?.hasModule(UNIT_STATS_MODULE_ID)) {
      kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'credit_insight',
        payload: { amount: profDef.insightGain, totalAmount: profDef.insightGain, countTowardTotal: true },
      })
    }
  }
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  if (profDef.isAlcohol) {
    recordWineDrinkTimestamp(professionEconomy, safeNow)
  }
  professionEconomy.activeConsumableBuffs = [
    ...professionEconomy.activeConsumableBuffs.filter((b) =>
      (profDef.isAlcohol ? !b.isAlcohol : b.consumableId !== profDef.consumableId) && safeNow < b.expiresAtMs,
    ),
    {
      consumableId: profDef.consumableId,
      nameKey: profDef.nameKey,
      isAlcohol: profDef.isAlcohol,
      expiresAtMs: safeNow + profDef.durationSeconds * 1_000,
      insightBonusMultiplier: profDef.insightBonusMultiplier,
      statModifiers: [...profDef.statModifiers],
    },
  ]
}
