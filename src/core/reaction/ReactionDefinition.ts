// Data-driven Wu Xing reaction definitions and stack-expression payoff DSL.
// Zero per-reaction branches in core engines.

import type { ElementType } from '../foundation/element'

export type ReactionId = string
export type BuffDefinitionId = string
export type ReactionRelation = 'sinh' | 'khac'
export type ReactionParticipantRole = 'parent' | 'child' | 'attacker' | 'defender'

export type StackExpr =
  | { readonly op: 'const'; readonly value: number }
  | { readonly op: 'stacks'; readonly role: ReactionParticipantRole }
  | { readonly op: 'add' | 'mul' | 'min' | 'max'; readonly args: readonly StackExpr[] }
  | { readonly op: 'ceil_half' | 'floor_half'; readonly arg: StackExpr }

export interface ReactionElementRelation {
  readonly parent?: ElementType
  readonly child?: ElementType
  readonly attacker?: ElementType
  readonly defender?: ElementType
}

export type ReactionPayoffStep =
  | { readonly kind: 'add_child_stacks'; readonly stacks: StackExpr }
  | {
      readonly kind: 'add_child_modifier'
      readonly modifierId: string
      readonly channel: 'potency' | 'periodic_damage' | 'elemental_penetration'
      readonly operation?: 'add' | 'multiply' | 'set'
      readonly value: StackExpr
    }
  | {
      readonly kind: 'extend_child_duration'
      readonly seconds: StackExpr
      readonly maxRemaining: number
    }
  | {
      readonly kind: 'reaction_damage'
      readonly coefficient: StackExpr
      readonly damageProfile: 'reaction'
      readonly element: 'attacker'
    }
  | {
      readonly kind: 'apply_status'
      readonly definitionId: BuffDefinitionId
      readonly stacks?: StackExpr
      readonly durationOverride?: StackExpr
      readonly maxDuration?: number
      readonly modifier?: {
        readonly modifierId: string
        readonly channel: 'potency'
        readonly value: StackExpr
      }
      readonly when?: {
        readonly role: ReactionParticipantRole
        readonly op: 'gte' | 'lt'
        readonly value: number
      }
    }
  | { readonly kind: 'push_gauge'; readonly fractionOfMax: StackExpr }
  | {
      readonly kind: 'heal_from_damage'
      readonly fraction: StackExpr
      readonly capRatio: number
      readonly healTarget: 'source'
    }

export interface ReactionPayoffDefinition {
  readonly steps: readonly ReactionPayoffStep[]
}

export interface ReactionDefinition {
  readonly id: ReactionId
  readonly relation: ReactionRelation
  readonly selectionTiePriority: number
  readonly elements: ReactionElementRelation
  readonly payoff: ReactionPayoffDefinition
}

export type ReactionRoleStacks = Readonly<Partial<Record<ReactionParticipantRole, number>>>

export function evalReactionStackExpr(
  expr: StackExpr,
  roleStacks: ReactionRoleStacks,
  reactionId: string,
): number {
  switch (expr.op) {
    case 'const':
      return expr.value
    case 'stacks': {
      const value = roleStacks[expr.role]
      if (value === undefined) {
        throw new Error(
          `StackExpr: role '${expr.role}' is missing in reaction '${reactionId}'`,
        )
      }
      return value
    }
    case 'add':
      return expr.args.reduce((sum, a) => sum + evalReactionStackExpr(a, roleStacks, reactionId), 0)
    case 'mul':
      return expr.args.reduce((prod, a) => prod * evalReactionStackExpr(a, roleStacks, reactionId), 1)
    case 'min':
      return expr.args.length === 0
        ? 0
        : Math.min(...expr.args.map((a) => evalReactionStackExpr(a, roleStacks, reactionId)))
    case 'max':
      return expr.args.length === 0
        ? 0
        : Math.max(...expr.args.map((a) => evalReactionStackExpr(a, roleStacks, reactionId)))
    case 'ceil_half':
      return Math.ceil(evalReactionStackExpr(expr.arg, roleStacks, reactionId) / 2)
    case 'floor_half':
      return Math.floor(evalReactionStackExpr(expr.arg, roleStacks, reactionId) / 2)
  }
}
