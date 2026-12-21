// Pure TypeScript and Zod contracts for legacy Save v3 Breakthrough Anchor & Outcome persistence.

import { z } from 'zod'
import { COMPASS_DIRECTIONS } from '../foundation/spatial25d'
import { worldPointSchema } from './combat'

export const BREAKTHROUGH_QUALITY_GRADES = ['pham', 'huyen', 'dia', 'thien', 'vo_song'] as const
export type BreakthroughQualityGrade = (typeof BREAKTHROUGH_QUALITY_GRADES)[number]

export const overworldAnchorSchema = z
  .object({
    zoneId: z.string().min(1),
    position: worldPointSchema,
    facing: z.enum(COMPASS_DIRECTIONS),
  })
  .strict()

export type OverworldAnchor = z.infer<typeof overworldAnchorSchema>
