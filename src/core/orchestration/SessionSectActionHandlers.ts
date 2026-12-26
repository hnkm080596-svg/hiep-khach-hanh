// Post-command side effects for sect actions: pool spend, scroll impart, mood recovery,
// duty telemetry, and betray-sect skill unequip. Split out of SessionCoordinatorBootstrap
// to keep execSessionPerformSectAction under the QA complexity gate.

import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommandResult } from '../kernel/GameModule'
import { resolveStaticV3MartialSkill } from '../../data/xinfa/v3MartialSkillsCatalog'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'

export interface SectActionResultLike {
  readonly ok: boolean
  readonly activityEnergyCost?: number
  readonly unlockedV3ScrollId?: string
  readonly moodRecoveryDelta?: number
}

function spendSectActivityEnergy(
  kernel: GameKernel,
  activityEnergyCost: number | undefined,
): boolean {
  if (typeof activityEnergyCost !== 'number' || activityEnergyCost <= 0) return true
  if (!kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) return true
  const spendRes = kernel.dispatchCommand({
    moduleId: RESOURCE_POOLS_MODULE_ID,
    action: 'spend_pool',
    payload: { poolKey: 'activityEnergy', amount: activityEnergyCost },
  })
  return spendRes.ok
}

function applySectMoodRecovery(
  kernel: GameKernel,
  moodRecoveryDelta: number | undefined,
): void {
  if (typeof moodRecoveryDelta !== 'number' || moodRecoveryDelta <= 0) return
  if (!kernel.hasModule(DUONG_THANH_MODULE_ID)) return
  kernel.dispatchCommand({
    moduleId: DUONG_THANH_MODULE_ID,
    action: 'recover_mood',
    payload: { delta: moodRecoveryDelta },
  })
}

function unequipBetrayedSectSkills(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
}): void {
  const betrayedSet = new Set((input.slices.sect?.betrayalRecords ?? []).map((b) => b.sectId))
  if (betrayedSet.size === 0) return
  const xinfaSnap = input.kernel.hasModule(XINFA_MODULE_ID)
    ? input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
    : input.slices.xinfaV3
  for (const slotKey of ['slot1', 'slot3'] as const) {
    const equippedId = xinfaSnap?.equippedSkillLoadout?.[slotKey]
    const aff = equippedId ? resolveStaticV3MartialSkill(equippedId)?.sectExclusiveAffiliation : null
    if (!aff || !betrayedSet.has(aff)) continue
    if (input.kernel.hasModule(XINFA_MODULE_ID)) {
      input.kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey, skillId: null },
      })
    }
    if (input.slices.xinfaV3?.equippedSkillLoadout) {
      input.slices.xinfaV3.equippedSkillLoadout[slotKey] = null
    }
  }
}

export function applySectActionSideEffects(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly cmdKind: string
  readonly result: SectActionResultLike
  readonly availableActivityEnergy: number
  readonly impartHeartMethodScroll: (scrollId: string) => KernelCommandResult
  readonly recordDutyTelemetry: () => void
}): { readonly energySpentOk: boolean } {
  const { result } = input
  const energySpentOk = spendSectActivityEnergy(input.kernel, result.activityEnergyCost)
  if (!energySpentOk) return { energySpentOk: false }
  if (result.unlockedV3ScrollId && input.kernel.hasModule(XINFA_MODULE_ID)) {
    input.impartHeartMethodScroll(result.unlockedV3ScrollId)
  }
  applySectMoodRecovery(input.kernel, result.moodRecoveryDelta)
  if (input.cmdKind === 'duty' || input.cmdKind === 'claim_auto_duty') {
    input.recordDutyTelemetry()
  }
  if (input.cmdKind === 'betray_sect') {
    unequipBetrayedSectSkills({ slices: input.slices, kernel: input.kernel })
  }
  return { energySpentOk: true }
}

export function resolveSectActivityEnergy(
  kernel: GameKernel,
  slices: SaveV1SlicesBundle,
): number {
  const pools = kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  return pools?.activityEnergy ?? slices.resourcePools?.activityEnergy ?? 360
}
