// Pure TypeScript and Zod contracts for M2 Pillar 3 Breakthrough Gate and 2.5D 3-Phase Arena.
// Zero permadeath or loss on retreat; real equipped 4-skill box runs inside the 1000x800 dais.

import { z } from 'zod'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import { COMPASS_DIRECTIONS, WORLD_25D_GROUND_Y_RATIO } from '../foundation/spatial25d'
import {
  skillSlotIdSchema,
  worldPointSchema,
  type CombatSkillDef,
  type SkillSlotId,
} from './combat'
import { worldSkillSlotHudStateSchema } from './worldRuntime'

export const BREAKTHROUGH_QUALITY_GRADES = ['pham', 'huyen', 'dia', 'thien', 'vo_song'] as const
export type BreakthroughQualityGrade = (typeof BREAKTHROUGH_QUALITY_GRADES)[number]

export const BREAKTHROUGH_PHASE_IDS = [
  'mind_demon',
  'inner_fire',
  'grandmaster_phantom',
  'settled',
] as const
export type BreakthroughPhaseId = (typeof BREAKTHROUGH_PHASE_IDS)[number]

export const MIND_DEMON_SEAL_CHOICES = ['M1', 'M2', 'M3'] as const
export type MindDemonSealChoice = (typeof MIND_DEMON_SEAL_CHOICES)[number]

export const BREAKTHROUGH_ARENA_DIMENSIONS = {
  width: 1000,
  height: 800,
  daisCenter: { x: 500, y: 400 },
  daisRadiusPx: 380,
  groundYRatio: WORLD_25D_GROUND_Y_RATIO,
} as const

export const overworldAnchorSchema = z
  .object({
    zoneId: z.string().min(1),
    position: worldPointSchema,
    facing: z.enum(COMPASS_DIRECTIONS),
  })
  .strict()

export type OverworldAnchor = z.infer<typeof overworldAnchorSchema>

export interface BreakthroughGateEligibility {
  readonly currentRealmId: RealmId
  readonly nextRealmId: RealmId | null
  readonly subTier: number
  readonly eligibleStandard: boolean
  readonly eligibleExtreme: boolean
  readonly staminaCost: 0
  readonly missingInsight: number
}

export interface BreakthroughPlayerSkillPort {
  getEquippedSkills(): Readonly<Record<SkillSlotId, CombatSkillDef>>
  computeSkillDamageMultiplier(skill: CombatSkillDef): number
}

export const breakthroughArenaCommandSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('move_direction'),
      dx: z.number().finite(),
      dy: z.number().finite(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('cast_skill'),
      slotId: skillSlotIdSchema,
      aimPoint: worldPointSchema.nullable().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('channel_seal'),
      seal: z.enum(MIND_DEMON_SEAL_CHOICES),
    })
    .strict(),
  z.object({ kind: z.literal('focus_ward_or_parry') }).strict(),
  z.object({ kind: z.literal('retreat') }).strict(),
])

export type BreakthroughArenaCommand = z.infer<typeof breakthroughArenaCommandSchema>

export const breakthroughOutcomeSchema = z
  .object({
    status: z.enum(['ongoing', 'victory', 'retreated']),
    quality: z.enum(BREAKTHROUGH_QUALITY_GRADES).optional(),
    nextRealmId: z.enum(REALM_IDS).optional(),
    equipmentSuppressedCleared: z.boolean(),
    unlockedTalentRollPending: z.boolean(),
    zeroPenalty: z.literal(true),
  })
  .strict()

export type BreakthroughOutcome = z.infer<typeof breakthroughOutcomeSchema>

export const breakthroughArenaSnapshotSchema = z
  .object({
    targetRealmId: z.enum(REALM_IDS),
    phase: z.enum(BREAKTHROUGH_PHASE_IDS),
    waveIndex: z.number().int().min(1).max(9),
    totalWaves: z.number().int().min(1).max(9),
    equipmentSuppressed: z.boolean(),
    timerSeconds: z.number().finite().nonnegative(),
    playerPosition: worldPointSchema,
    playerHp: z.number().finite().nonnegative(),
    playerMaxHp: z.number().finite().positive(),
    playerMp: z.number().finite().nonnegative(),
    playerMaxMp: z.number().finite().positive(),
    playerWard: z.number().finite().nonnegative(),
    bossPosition: worldPointSchema,
    bossHp: z.number().finite().nonnegative(),
    bossMaxHp: z.number().finite().positive(),
    expectedMindDemonSeal: z.enum(MIND_DEMON_SEAL_CHOICES).nullable(),
    innerFireRingRadiusPx: z.number().finite().nonnegative(),
    qiNodes: z.array(worldPointSchema),
    parryWindowRemainingSec: z.number().finite().nonnegative(),
    skillSlots: z.array(worldSkillSlotHudStateSchema),
    outcome: breakthroughOutcomeSchema,
  })
  .strict()

export type BreakthroughArenaSnapshot = z.infer<typeof breakthroughArenaSnapshotSchema>
