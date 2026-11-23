// Canonical 10 Wu Xing reactions (5 Sinh + 5 Khac) as pure data definitions.
// All 10 relations are unlocked cleanly without pathway locks.

import type { ElementType } from '../../core/foundation/element'
import type {
  ReactionDefinition,
  ReactionPayoffStep,
  StackExpr,
} from '../../core/reaction/ReactionDefinition'
import type { BuffDefinitionId, ReactionId } from '../../core/reaction/ReactionTypes'

const stacks = (role: 'parent' | 'child' | 'attacker' | 'defender'): StackExpr => ({
  op: 'stacks',
  role,
})
const c = (value: number): StackExpr => ({ op: 'const', value })
const add = (...args: StackExpr[]): StackExpr => ({ op: 'add', args })
const mul = (...args: StackExpr[]): StackExpr => ({ op: 'mul', args })
const min = (...args: StackExpr[]): StackExpr => ({ op: 'min', args })
const max = (...args: StackExpr[]): StackExpr => ({ op: 'max', args })
const ceilHalf = (arg: StackExpr): StackExpr => ({ op: 'ceil_half', arg })
const floorHalf = (arg: StackExpr): StackExpr => ({ op: 'floor_half', arg })

const P = stacks('parent')
const A = stacks('attacker')
const D = stacks('defender')

export const REACTION_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  duong_viem: 'Dưỡng Viêm',
  luyen_tho: 'Luyện Thổ',
  duong_kim: 'Dưỡng Kim',
  tu_thuy: 'Tụ Thủy',
  nhuan_moc: 'Nhuận Mộc',
  tuc_viem: 'Tức Viêm',
  dung_kim: 'Dung Kim',
  doan_moc: 'Đoạn Mộc',
  xuyen_tho: 'Xuyên Thổ',
  tran_thuy: 'Trấn Thủy',
}

const REACTION_STATUS_BUFF_IDS = {
  bleed: 'reaction_bleed' as BuffDefinitionId,
  defenseBreak: 'defense_break' as BuffDefinitionId,
  defenseErosion: 'defense_erosion' as BuffDefinitionId,
  camCong: 'cam_cong' as BuffDefinitionId,
} as const

const TUC_VIEM_ATTACKER_DEFENDER_SUM_COEFF = 0.2
const TUC_VIEM_DEFENDER_BONUS_COEFF = 0.08
const TUC_VIEM_PUSH_GAUGE_PER_ATTACKER_STACK = -0.03

const sinh = (
  id: string,
  parent: ElementType,
  child: ElementType,
  selectionTiePriority: number,
  steps: readonly ReactionPayoffStep[],
): ReactionDefinition => ({
  id: id as ReactionId,
  relation: 'sinh',
  selectionTiePriority,
  elements: { parent, child },
  payoff: { steps },
})

const khac = (
  id: string,
  attacker: ElementType,
  defender: ElementType,
  selectionTiePriority: number,
  steps: readonly ReactionPayoffStep[],
): ReactionDefinition => ({
  id: id as ReactionId,
  relation: 'khac',
  selectionTiePriority,
  elements: { attacker, defender },
  payoff: { steps },
})

export const CANONICAL_REACTIONS: readonly ReactionDefinition[] = [
  // Sinh cycle: consume parent stacks, amplify and convert child stacks.
  sinh('duong_viem', 'wood', 'fire', 10, [
    { kind: 'add_child_stacks', stacks: ceilHalf(P) },
    {
      kind: 'add_child_modifier',
      modifierId: 'duong_viem',
      channel: 'periodic_damage',
      value: add(c(1), mul(c(0.05), P)),
    },
  ]),
  sinh('luyen_tho', 'fire', 'earth', 20, [
    { kind: 'add_child_stacks', stacks: ceilHalf(P) },
    { kind: 'push_gauge', fractionOfMax: mul(c(-0.03), P) },
  ]),
  sinh('duong_kim', 'earth', 'metal', 30, [
    { kind: 'add_child_stacks', stacks: ceilHalf(P) },
    {
      kind: 'add_child_modifier',
      modifierId: 'duong_kim',
      channel: 'elemental_penetration',
      operation: 'add',
      value: mul(c(4), P),
    },
  ]),
  sinh('tu_thuy', 'metal', 'water', 40, [
    { kind: 'add_child_stacks', stacks: ceilHalf(P) },
    {
      kind: 'extend_child_duration',
      seconds: floorHalf(P),
      maxRemaining: 5,
    },
  ]),
  sinh('nhuan_moc', 'water', 'wood', 50, [
    { kind: 'add_child_stacks', stacks: ceilHalf(P) },
    {
      kind: 'add_child_modifier',
      modifierId: 'nhuan_moc',
      channel: 'periodic_damage',
      value: add(c(1), mul(c(0.05), P)),
    },
  ]),

  // Khac cycle: consume both attacker and defender stacks for burst payoffs.
  khac('tuc_viem', 'water', 'fire', 60, [
    {
      kind: 'reaction_damage',
      coefficient: add(
        mul(c(TUC_VIEM_ATTACKER_DEFENDER_SUM_COEFF), add(A, D)),
        mul(c(TUC_VIEM_DEFENDER_BONUS_COEFF), D),
      ),
      damageProfile: 'reaction',
      element: 'attacker',
    },
    { kind: 'push_gauge', fractionOfMax: mul(c(TUC_VIEM_PUSH_GAUGE_PER_ATTACKER_STACK), A) },
  ]),
  khac('dung_kim', 'fire', 'metal', 70, [
    {
      kind: 'reaction_damage',
      coefficient: mul(c(0.35), add(A, D)),
      damageProfile: 'reaction',
      element: 'attacker',
    },
    {
      kind: 'apply_status',
      definitionId: REACTION_STATUS_BUFF_IDS.defenseBreak,
      stacks: A,
      durationOverride: min(c(3), ceilHalf(D)),
    },
  ]),
  khac('doan_moc', 'metal', 'wood', 80, [
    {
      kind: 'reaction_damage',
      coefficient: mul(c(0.15), add(A, D)),
      damageProfile: 'reaction',
      element: 'attacker',
    },
    {
      kind: 'apply_status',
      definitionId: REACTION_STATUS_BUFF_IDS.bleed,
      stacks: add(c(1), floorHalf(A)),
      modifier: {
        modifierId: 'doan_moc',
        channel: 'potency',
        value: add(c(1), mul(c(0.05), D)),
      },
    },
  ]),
  khac('xuyen_tho', 'wood', 'earth', 90, [
    {
      kind: 'reaction_damage',
      coefficient: mul(c(0.15), add(A, D)),
      damageProfile: 'reaction',
      element: 'attacker',
    },
    {
      kind: 'apply_status',
      definitionId: REACTION_STATUS_BUFF_IDS.defenseErosion,
      stacks: A,
    },
    {
      kind: 'heal_from_damage',
      fraction: mul(c(0.05), D),
      capRatio: 0.25,
      healTarget: 'source',
    },
  ]),
  khac('tran_thuy', 'earth', 'water', 100, [
    {
      kind: 'reaction_damage',
      coefficient: mul(c(0.1), add(A, D)),
      damageProfile: 'reaction',
      element: 'attacker',
    },
    { kind: 'push_gauge', fractionOfMax: mul(c(-0.04), A) },
    {
      kind: 'apply_status',
      definitionId: REACTION_STATUS_BUFF_IDS.camCong,
      durationOverride: min(c(2), max(c(1), add(D, c(-1)))),
      when: { role: 'attacker', op: 'gte', value: 3 },
    },
  ]),
]
