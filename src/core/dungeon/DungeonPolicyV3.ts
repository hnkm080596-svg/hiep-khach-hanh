// Dungeon & World Boss V3.1.3 Policy (Ch. #11):
// - Zero mob/boss gear drops strictly.
// - Co-op chest rewards gated strictly by clear status and >= 5% damage contribution (0 realm clamping).
// - Solo mode keeps Boss HP at 1.0x (zero NPC follow/companion); leaderboard tracks player damage only.
// - Co-op 2-3 human players scales Boss HP +65%/extra human and requires >= 5% contribution to claim chest.

const COOP_EXTRA_HUMAN_HP_SCALE = 0.65
const COOP_MIN_CONTRIBUTION_RATIO = 0.05

export function evaluateCoopRewardEligibility(input: {
  readonly contributionRatio: number
  readonly cleared?: boolean
}): { readonly eligible: boolean; readonly reason?: 'coop_not_cleared' | 'coop_contribution_too_low' } {
  if (input.cleared === false) return { eligible: false, reason: 'coop_not_cleared' }
  if (!isEligibleForCoopDungeonChest(input.contributionRatio)) {
    return { eligible: false, reason: 'coop_contribution_too_low' }
  }
  return { eligible: true }
}

export function computeDungeonBossHpMultiplier(input: {
  readonly worldMode: 'solo' | 'online_hub' | 'coop_instance'
  readonly humanPlayerCount: number
}): number {
  if (input.worldMode !== 'coop_instance') return 1.0
  const extraHumans = Math.max(0, Math.min(2, Math.trunc(input.humanPlayerCount) - 1))
  return Number((1.0 + extraHumans * COOP_EXTRA_HUMAN_HP_SCALE).toFixed(4))
}

export function isEligibleForCoopDungeonChest(contributionRatio: number): boolean {
  return Number.isFinite(contributionRatio) && contributionRatio >= COOP_MIN_CONTRIBUTION_RATIO
}

export function computeWeeklyLeaderboardDamage(playerDamageDealt: number): number {
  return Number.isFinite(playerDamageDealt) && playerDamageDealt > 0 ? Math.round(playerDamageDealt) : 0
}
