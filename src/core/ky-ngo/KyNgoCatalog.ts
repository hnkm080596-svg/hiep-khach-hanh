// Unified facade over all 19 Ky Ngo steps across all 9 exclusive manual chains.

import { KY_NGO_EARLY_CHAIN_STEPS } from './KyNgoCatalogEarlyChains'
import { KY_NGO_LATE_CHAIN_STEPS } from './KyNgoCatalogLateChains'
import type { KyNgoChainId, KyNgoStepDef, KyNgoStepId } from './KyNgoContracts'

export const KY_NGO_STEPS: readonly KyNgoStepDef[] = [
  ...KY_NGO_EARLY_CHAIN_STEPS,
  ...KY_NGO_LATE_CHAIN_STEPS,
] as const

const KY_NGO_STEPS_BY_ID: ReadonlyMap<KyNgoStepId, KyNgoStepDef> = new Map(
  KY_NGO_STEPS.map((step) => [step.stepId, step]),
)

export function getKyNgoStepDef(stepId: KyNgoStepId): KyNgoStepDef | undefined {
  return KY_NGO_STEPS_BY_ID.get(stepId)
}

export function listKyNgoStepsForChain(chainId: KyNgoChainId): readonly KyNgoStepDef[] {
  return KY_NGO_STEPS.filter((step) => step.chainId === chainId).sort(
    (a, b) => a.orderInChain - b.orderInChain,
  )
}
