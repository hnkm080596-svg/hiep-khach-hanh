// Leaf wallet sync helper keeping orchestration modules strictly acyclic (0 Session* imports).

import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { GameKernel } from '../kernel/GameKernel'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'

export function syncEquipmentSilverToKernel(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  const eqSilver = slices.equipment ? Math.max(0, Math.round(slices.equipment.silver)) : 0
  if (slices.unitStatsV3) {
    slices.unitStatsV3.silverBalance = eqSilver
  }
  if (!kernel.hasModule(UNIT_STATS_MODULE_ID)) return
  kernel.dispatchCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'sync_progress',
    payload: { silverBalance: eqSilver },
  })
}
