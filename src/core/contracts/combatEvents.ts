// Pure TypeScript and Zod contracts for 2.5D combat commands, hit outcomes, and telemetry events.

import { z } from 'zod'
import type { ElementType, WuxingRelation } from '../foundation/element'
import type { CombatEntityId, SkillId } from '../foundation/ids'
import type { ElementOrPhysical } from './combatVfx3d'

export const SKILL_SLOT_IDS = ['auto', 'special', 'agile', 'ultimate'] as const
export const skillSlotIdSchema = z.enum(SKILL_SLOT_IDS)
export type SkillSlotId = z.infer<typeof skillSlotIdSchema>

export const CONTROL_SCHEME_IDS = ['mouse_keyboard', 'keyboard_only'] as const
export type ControlSchemeId = (typeof CONTROL_SCHEME_IDS)[number]

const DAMAGE_TYPES = ['physical', 'primordial', 'elemental'] as const
export const damageTypeSchema = z.enum(DAMAGE_TYPES)
export type DamageType = z.infer<typeof damageTypeSchema>

export const worldPointSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict()

export const combatCommandSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('move_direction'), dx: z.number().finite(), dy: z.number().finite() }).strict(),
  z.object({ kind: z.literal('move_to'), target: worldPointSchema, stopRadiusPx: z.number().finite().positive().optional() }).strict(),
  z.object({ kind: z.literal('stop_move') }).strict(),
  z.object({ kind: z.literal('select_target'), actorId: z.string().min(1).nullable(), engage: z.boolean().optional() }).strict(),
  z.object({
    kind: z.literal('cast_skill'),
    slotId: skillSlotIdSchema,
    aimPoint: worldPointSchema.nullable().optional(),
    steerDirection: z.object({ dx: z.number().finite(), dy: z.number().finite() }).strict().nullable().optional(),
  }).strict(),
  z.object({ kind: z.literal('toggle_rest'), active: z.boolean().optional() }).strict(),
  z.object({ kind: z.literal('toggle_auto_combat'), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal('toggle_auto_attack'), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal('set_mount_ride'), enabled: z.boolean() }).strict(),
  z.object({ kind: z.literal('use_portal'), portalId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('interact_relay'), relayId: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('respawn_player') }).strict(),
])

export type CombatCommand = z.infer<typeof combatCommandSchema>

export type HitOutcome = 'miss' | 'absorbed' | 'taken'
export type EvadeLayer = 'none' | 'spatial_miss' | 'accuracy_evasion'

export interface CombatHitOutcome {
  readonly sourceId: CombatEntityId
  readonly targetId: CombatEntityId
  readonly hitGroupId: string
  readonly outcome: HitOutcome
  readonly damageType: DamageType
  readonly rawDamage: number
  readonly finalDamage: number
  readonly hpDamage: number
  readonly earthArmorAbsorbed: number
  readonly externalWardAbsorbed: number
  readonly wardAbsorbed: number
  readonly manaShieldAbsorbed: number
  readonly critical: boolean
  readonly dodged: boolean
  readonly blocked: boolean
  readonly glancing?: boolean
  readonly backstab?: boolean
  readonly parried?: boolean
  readonly postureBroken?: boolean
  readonly evadeLayer: EvadeLayer
  readonly targetKilled: boolean
  readonly triggeredReaction?: {
    readonly reactionId: string
    readonly relation: Exclude<WuxingRelation, 'neutral'>
    readonly triggerElement: ElementType
    readonly damageDealt: number
  }
}

export type CombatTelemetryEvent =
  | {
      readonly type: 'skill_cast'
      readonly timestampMs: number
      readonly actorId: string
      readonly skillId: SkillId
      readonly slotId: SkillSlotId
      readonly element: ElementOrPhysical
      readonly inCombat?: boolean
    }
  | {
      readonly type: 'hit_resolved'
      readonly timestampMs: number
      readonly outcome: CombatHitOutcome
    }
  | {
      readonly type: 'reaction_triggered'
      readonly timestampMs: number
      readonly sourceId: string
      readonly targetId: string
      readonly reactionId: string
      readonly relation: 'sinh' | 'khac'
      readonly triggerElement: ElementType
      readonly damageDealt: number
      readonly x: number
      readonly y: number
    }
  | {
      readonly type: 'actor_defeated'
      readonly firstVictory?: { readonly nameKey: string; readonly staminaSpent: number; readonly exhausted: boolean }
      readonly timestampMs: number
      readonly actorId: string
      readonly killerId: string
      readonly templateId?: string
      readonly isBoss: boolean
      readonly isElite: boolean
      readonly combatExpGained: number
    }
  | {
      readonly type: 'vitals_changed'
      readonly timestampMs: number
      readonly entityId: string
      readonly hpBefore: number
      readonly hpAfter: number
      readonly maxHp: number
      readonly mpAfter: number
      readonly maxMp: number
      readonly wardAfter: number
      readonly earthArmorAfter: number
      readonly reason: string
    }
