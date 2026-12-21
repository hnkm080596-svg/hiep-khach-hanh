// Pure state helpers extracted from worldHudStore to enforce strict < 700 LOC and <= 25 cognitive complexity.

import type { ConvoyEscortSnapshot } from '@/core/convoy/ConvoyEscortRuntime'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import type {
  ActorDebuffVisual,
  ElementSealBadgeVisual,
  WorldActorVisualState,
  WorldSkillSlotHudState,
} from '@/core/contracts/worldRuntime'
import type { CamDaiChallengeSpec } from '@/core/homestead/CamDaiChallengeCharts'
import type { KyBanChallengeSpec } from '@/core/homestead/KyBanGomokuEngine'
import type { KyNgoActiveSpawn, KyNgoResolutionOutcome } from '@/core/ky-ngo/KyNgoContracts'

export function areHudSkillSlotsEqual(
  prev: readonly WorldSkillSlotHudState[],
  next: readonly WorldSkillSlotHudState[],
): boolean {
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i]!
    const b = next[i]!
    if (
      a.slotId !== b.slotId
      || a.keyLabel !== b.keyLabel
      || a.skillId !== b.skillId
      || a.nameKey !== b.nameKey
      || a.element !== b.element
      || a.mpCost !== b.mpCost
      || a.cooldownSec !== b.cooldownSec
      || a.remainingCooldownSec !== b.remainingCooldownSec
      || a.engageRangePx !== b.engageRangePx
      || a.isReady !== b.isReady
      || a.locked !== b.locked
      || a.isPassive !== b.isPassive
      || a.isToggleActive !== b.isToggleActive
      || a.isActive !== b.isActive
      || a.activeRemainingSec !== b.activeRemainingSec
      || a.activeDurationSec !== b.activeDurationSec
      || a.isFusionActive !== b.isFusionActive
      || a.autoCastEnabled !== b.autoCastEnabled
      || a.charges !== b.charges
      || a.maxCharges !== b.maxCharges
    ) {
      return false
    }
  }
  return true
}

export function areLiveBossHpMapsEqual(
  prev: Readonly<Record<string, { hp: number; maxHp: number; alive: boolean }>>,
  next: Readonly<Record<string, { hp: number; maxHp: number; alive: boolean }>>,
): boolean {
  const prevKeys = Object.keys(prev)
  const nextKeys = Object.keys(next)
  if (prevKeys.length !== nextKeys.length) return false
  for (let i = 0; i < nextKeys.length; i += 1) {
    const key = nextKeys[i]!
    const a = prev[key]
    const b = next[key]
    if (!a || !b || a.hp !== b.hp || a.maxHp !== b.maxHp || a.alive !== b.alive) return false
  }
  return true
}

export function buildLiveBossHpMap(
  enemies: readonly WorldActorVisualState[],
): Record<string, { hp: number; maxHp: number; alive: boolean }> {
  const map: Record<string, { hp: number; maxHp: number; alive: boolean }> = {}
  for (const enemy of enemies) {
    if (enemy.tier === 'boss' && enemy.templateId) {
      map[enemy.templateId] = { hp: enemy.hp, maxHp: enemy.maxHp, alive: enemy.alive }
    }
  }
  return map
}

export interface KyNgoHudResettableFields {
  kyNgoActiveSpawn: KyNgoActiveSpawn | null
  kyNgoModalOpen: boolean
  kyNgoLastOutcome: KyNgoResolutionOutcome | null
  kyNgoAmbientToastDismissedSpawnId: string | null
  kyNgoCamDaiChallenge: { readonly choiceId: string; readonly spec: CamDaiChallengeSpec } | null
  kyNgoKyBanChallenge: { readonly choiceId: string; readonly spec: KyBanChallengeSpec } | null
  kyNgoLacThuChallenge: { readonly choiceId: string } | null
  kyNgoKneelRitual: { readonly choiceId: string; count: number; readonly targetCount: number } | null
  kyNgoCombatTrialActive: boolean
  kyNgoSatTran: { readonly active: boolean; readonly remainingSec: number; readonly durationSec: number } | null
  loggedKyNgoSpawnIds: string[]
  loggedM5RumorKeys: string[]
}

export function cloneHudTargetActor(actor: WorldActorVisualState | undefined): WorldActorVisualState | null {
  if (!actor) return null
  return {
    ...actor,
    activeSeals: actor.activeSeals.map((seal) => ({ ...seal })),
    ...(actor.jx1Auras ? { jx1Auras: [...actor.jx1Auras] } : {}),
    ...(actor.activeDebuffs ? { activeDebuffs: actor.activeDebuffs.map((d) => ({ ...d })) } : {}),
  }
}

function areSealsEqual(
  a: readonly ElementSealBadgeVisual[],
  b: readonly ElementSealBadgeVisual[],
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    const sa = a[i]!
    const sb = b[i]!
    if (sa.element !== sb.element || sa.stacks !== sb.stacks || sa.remainingSec !== sb.remainingSec) return false
  }
  return true
}

function areStringListsEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (!a && !b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}

const DEBUFF_FIELD_KEYS: readonly (keyof ActorDebuffVisual)[] = [
  'debuffId',
  'visualKind',
  'stacks',
  'maxStacks',
  'completed',
  'maxHpReductionPercent',
  'vitalMask',
  'baguaLitMask',
  'windupAmplified',
  'yinLit',
  'yangLit',
  'remainingSec',
]

function isSingleDebuffEqual(a: ActorDebuffVisual, b: ActorDebuffVisual): boolean {
  for (let i = 0; i < DEBUFF_FIELD_KEYS.length; i += 1) {
    const key = DEBUFF_FIELD_KEYS[i]!
    if (a[key] !== b[key]) return false
  }
  return true
}

function areDebuffsEqual(
  a: readonly ActorDebuffVisual[] | undefined,
  b: readonly ActorDebuffVisual[] | undefined,
): boolean {
  if (!a && !b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (!isSingleDebuffEqual(a[i]!, b[i]!)) return false
  }
  return true
}

const TARGET_SCALAR_KEYS: readonly (keyof WorldActorVisualState)[] = [
  'id',
  'kind',
  'templateId',
  'displayName',
  'nameKey',
  'x',
  'y',
  'facing',
  'pose',
  'hp',
  'maxHp',
  'mp',
  'maxMp',
  'ward',
  'earthArmor',
  'alive',
  'isSelectedTarget',
  'tier',
  'element',
  'hitFlashRemainingMs',
  'breakGauge',
  'maxBreakGauge',
  'windupProgressPct',
  'isBroken',
  'bossPhase',
  'activeTelegraphKind',
  'activeSkillId',
  'activeSkillNameKey',
  'enragedActive',
]

export function areHudTargetActorsEqual(
  prev: WorldActorVisualState | null,
  next: WorldActorVisualState | undefined,
): boolean {
  if (!prev && !next) return true
  if (!prev || !next) return false
  if (prev === next) return true
  for (let i = 0; i < TARGET_SCALAR_KEYS.length; i += 1) {
    const key = TARGET_SCALAR_KEYS[i]!
    if (prev[key] !== next[key]) return false
  }
  return (
    areSealsEqual(prev.activeSeals, next.activeSeals) &&
    areStringListsEqual(prev.jx1Auras, next.jx1Auras) &&
    areDebuffsEqual(prev.activeDebuffs, next.activeDebuffs)
  )
}

interface SnapshotUnitLite {
  readonly id: string
  readonly hp: number
  readonly maxHp: number
  readonly alive: boolean
  readonly x: number
  readonly y: number
}

function areSnapshotUnitsEqual(a: readonly SnapshotUnitLite[], b: readonly SnapshotUnitLite[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    const ua = a[i]!
    const ub = b[i]!
    if (
      ua.id !== ub.id ||
      ua.hp !== ub.hp ||
      ua.maxHp !== ub.maxHp ||
      ua.alive !== ub.alive ||
      ua.x !== ub.x ||
      ua.y !== ub.y
    ) {
      return false
    }
  }
  return true
}

function areFieldsEqual<T extends object>(prev: T, next: T, keys: readonly (keyof T)[]): boolean {
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!
    if (prev[key] !== next[key]) return false
  }
  return true
}

const DUNGEON_ARENA_SCALAR_KEYS: readonly (keyof DungeonArenaSnapshot)[] = [
  'dungeonId',
  'stage',
  'stageIndex',
  'bossPhase',
  'bossHp',
  'bossMaxHp',
  'livingEnemyCount',
  'totalWaveEnemyCount',
  'totalDamageDealt',
  'chestClaimUnlocked',
  'bonusTanTuScrollId',
  'rewardOfferId',
  'staminaLost',
  'startedAtMs',
  'endedAtMs',
]

export function areDungeonArenaSnapshotsEqual(
  prev: DungeonArenaSnapshot | null,
  next: DungeonArenaSnapshot | null,
): boolean {
  if (!prev && !next) return true
  if (!prev || !next) return false
  if (prev === next) return true
  return (
    areFieldsEqual(prev, next, DUNGEON_ARENA_SCALAR_KEYS) &&
    areSnapshotUnitsEqual(prev.enemies, next.enemies)
  )
}

const CONVOY_ESCORT_SCALAR_KEYS: readonly (keyof ConvoyEscortSnapshot)[] = [
  'status',
  'routeId',
  'cartHp',
  'cartMaxHp',
  'cartHpRatio',
  'progress01',
  'triggeredAmbushCount',
  'totalAmbushWaves',
  'ambushActive',
  'livingBanditCount',
  'silverPayout',
  'depositSilver',
  'depositReturned',
  'depositLost',
  'startedAtMs',
  'endedAtMs',
]

export function areConvoyEscortSnapshotsEqual(
  prev: ConvoyEscortSnapshot | null,
  next: ConvoyEscortSnapshot | null,
): boolean {
  if (!prev && !next) return true
  if (!prev || !next) return false
  if (prev === next) return true
  if (prev.cartPosition.x !== next.cartPosition.x || prev.cartPosition.y !== next.cartPosition.y) return false
  return (
    areFieldsEqual(prev, next, CONVOY_ESCORT_SCALAR_KEYS) &&
    areSnapshotUnitsEqual(prev.bandits, next.bandits)
  )
}

const SECT_EXIT_SCALAR_KEYS: readonly (keyof SectExitTrialSnapshot)[] = [
  'status',
  'formationId',
  'currentWave',
  'totalWaves',
  'livingEnemyCount',
  'totalEnemiesDefeated',
  'totalFormationEnemies',
  'lawfulExitCleared',
  'penaltySilver',
  'staminaLost',
  'startedAtMs',
  'endedAtMs',
]

export function areSectExitTrialSnapshotsEqual(
  prev: SectExitTrialSnapshot | null,
  next: SectExitTrialSnapshot | null,
): boolean {
  if (!prev && !next) return true
  if (!prev || !next) return false
  if (prev === next) return true
  return (
    areFieldsEqual(prev, next, SECT_EXIT_SCALAR_KEYS) &&
    areSnapshotUnitsEqual(prev.enemies, next.enemies)
  )
}

export function resetKyNgoHudFields(state: KyNgoHudResettableFields): void {
  state.kyNgoActiveSpawn = null
  state.kyNgoModalOpen = false
  state.kyNgoLastOutcome = null
  state.kyNgoAmbientToastDismissedSpawnId = null
  state.kyNgoCamDaiChallenge = null
  state.kyNgoKyBanChallenge = null
  state.kyNgoLacThuChallenge = null
  state.kyNgoKneelRitual = null
  state.kyNgoCombatTrialActive = false
  state.kyNgoSatTran = null
  state.loggedKyNgoSpawnIds = []
  state.loggedM5RumorKeys = []
}

export function appendUniqueBoundedHudKey(list: string[], key: string, maxItems = 128): void {
  if (!key || list.includes(key)) return
  list.push(key)
  if (list.length > maxItems) list.splice(0, list.length - maxItems)
}
