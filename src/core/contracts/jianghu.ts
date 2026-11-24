// Pure TypeScript and Zod contracts for Tier 3 Jianghu Social & Progression Profile
// (insight, karma, reputation, fortune). Optional on PlayerSlice for Save v1 compatibility.

import { z } from 'zod'

export const JIANGHU_REPUTATION_TIERS = [
  'nameless',
  'rising_hero',
  'grand_chivalrous',
  'jianghu_supreme',
] as const
export type JianghuReputationTier = (typeof JIANGHU_REPUTATION_TIERS)[number]

export const JIANGHU_ALIGNMENT_BANDS = ['chivalrous', 'neutral', 'notorious'] as const
export type JianghuAlignmentBand = (typeof JIANGHU_ALIGNMENT_BANDS)[number]

const MAX_JIANGHU_INSIGHT = 10_000
const MAX_JIANGHU_KARMA_ABS = 10_000
const MAX_JIANGHU_REPUTATION = 1_000_000
const MAX_JIANGHU_FORTUNE = 1_000

export const jianghuProfileSchema = z
  .object({
    insight: z.number().finite().min(0).max(MAX_JIANGHU_INSIGHT),
    karma: z.number().finite().min(-MAX_JIANGHU_KARMA_ABS).max(MAX_JIANGHU_KARMA_ABS),
    reputation: z.number().finite().min(0).max(MAX_JIANGHU_REPUTATION),
    fortune: z.number().finite().min(0).max(MAX_JIANGHU_FORTUNE),
  })
  .strict()

export type JianghuProfile = z.infer<typeof jianghuProfileSchema>

export function createDefaultJianghuProfile(): JianghuProfile {
  return {
    insight: 0,
    karma: 0,
    reputation: 0,
    fortune: 0,
  }
}

export function resolveJianghuProfile(profile?: JianghuProfile): JianghuProfile {
  if (!profile) return createDefaultJianghuProfile()
  return {
    insight: profile.insight,
    karma: profile.karma,
    reputation: profile.reputation,
    fortune: profile.fortune,
  }
}
