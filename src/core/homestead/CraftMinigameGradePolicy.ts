// Pure Wave 3 crafting minigame grade & x1/x3/x5 batch policy (20A SSOT #1.4 & #1.5).
// Pass: 100% EXP & base output; Good: +25% EXP + 30% chance x2; Perfect: +50% EXP + guaranteed +50%..+100% output.

export type CraftMinigameGrade = 'pass' | 'good' | 'perfect'

export const CRAFT_BATCH_SIZES = [1, 3, 5] as const
export type CraftBatchSize = (typeof CRAFT_BATCH_SIZES)[number]

function clampRoll01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

export function normalizeCraftMinigameGrade(raw: unknown): CraftMinigameGrade {
  if (raw === 'perfect' || raw === 'good') return raw
  return 'pass'
}

export function normalizeCraftBatchSize(raw: unknown): CraftBatchSize {
  if (raw === 3 || raw === 5) return raw
  return 1
}

export function computeCraftGradeExpMultiplier(grade: CraftMinigameGrade): number {
  if (grade === 'perfect') return 1.5
  if (grade === 'good') return 1.25
  return 1
}

export function resolveConsumableBatchOutputQty(input: {
  readonly baseOutputQty: number
  readonly batchCount: CraftBatchSize
  readonly grade: CraftMinigameGrade
  readonly rng: () => number
}): { readonly totalQty: number; readonly bonusQty: number } {
  const unitQty = Math.max(1, Math.floor(input.baseOutputQty))
  let totalQty = 0
  let bonusQty = 0

  for (let i = 0; i < input.batchCount; i += 1) {
    totalQty += unitQty
    if (input.grade === 'good') {
      if (clampRoll01(input.rng) < 0.3) {
        totalQty += unitQty
        bonusQty += unitQty
      }
    } else if (input.grade === 'perfect') {
      let extra = Math.max(1, Math.ceil(unitQty * 0.5))
      if (unitQty >= 2 && clampRoll01(input.rng) < 0.5) {
        extra += Math.floor(unitQty * 0.5)
      }
      totalQty += extra
      bonusQty += extra
    }
  }

  return { totalQty, bonusQty }
}
