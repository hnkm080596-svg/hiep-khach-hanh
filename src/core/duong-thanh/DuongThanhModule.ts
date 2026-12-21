// Pluggable GameFeatureModule owning Duong Thanh (Mood, 6 Training Drills, Nhan Du & NPC Skill Teaching / Quest Chains).
// Atomically debits Pool 2 cultivationSpirit, applies Layer-0 stat/mastery gains to UnitStatsModule,
// reads real MingJi affinity bonus, and emits telemetry & taught-skill events for MingJiModule & XinfaModule.

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import type { NpcGiftTier } from '../../data/npcs/npcTeachingCatalog'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  KernelOfflineSettleInput,
} from '../kernel/GameModule'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { resolveMingJiUtilityBonuses, type MingJiPersistedState } from '../mingji/MingJiSystem'
import type { Layer0BaseStatKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  computeTrainingDrillOutcome,
  createInitialDuongThanhState,
  duongThanhStateSchema,
  getMoodEfficiencyMultiplier,
  isTrainingDrillAtCap,
  recoverMoodScore,
  syncDuongThanhDayBucket,
  type DuongThanhState,
  type TrainingDrillId,
  TRAINING_DRILL_IDS,
} from './DuongThanhSystem'
import {
  buildNpcTeachingProjection,
  COMPANION_FOLLOW_SUPPORTED,
  completeNpcTeachingQuest,
  giftNpcForTeaching,
} from './NpcGiftTeachingSystem'

export const DUONG_THANH_MODULE_ID = 'duong_thanh_v3'

const DRILL_SPIRIT_COST = 20

export interface DuongThanhDrillCompletedEvent {
  readonly drillId: TrainingDrillId
  readonly source: 'homestead' | 'direct'
  readonly spiritCost: number
  readonly moodCost: number
  readonly efficiencyMultiplier: number
  readonly qualifiesForTinhMingJi: boolean
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly appliedStatGains: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly appliedWeaponMasteryGains: Readonly<Partial<Record<WeaponMasteryKey, number>>>
}

const pendingHomesteadDrillEvents = new WeakMap<DuongThanhState, DuongThanhDrillCompletedEvent[]>()

function readMingJiAffinityBonus(ctx: KernelModuleContext): number {
  const mj = ctx.getReadonlyState<MingJiPersistedState>(MING_JI_MODULE_ID)
  if (!mj) return 0
  return resolveMingJiUtilityBonuses(mj).npcAffinityBonus ?? 0
}

function validateAndDebitDrill(
  drillId: TrainingDrillId | undefined,
  status: 'practice' | 'awarded',
  targetWeaponKey: WeaponMasteryKey | undefined,
  stats: Readonly<UnitStatsLayer0State> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult | null {
  if (!drillId || !(TRAINING_DRILL_IDS as readonly string[]).includes(drillId)) {
    return { ok: false, reason: 'invalid_drill_id' }
  }
  if (status !== 'awarded') return null
  if (
    stats &&
    isTrainingDrillAtCap({
      drillId,
      targetWeaponKey,
      realmId: stats.realmId,
      baseStats: stats.layer0BaseStats,
      weaponMasteries: stats.layer0WeaponMasteries,
    })
  ) {
    return { ok: false, reason: 'stat_at_cap' }
  }
  if (ctx.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    const debit = ctx.dispatchCommand({
      moduleId: RESOURCE_POOLS_MODULE_ID,
      action: 'spend_pool',
      payload: { poolKey: 'cultivationSpirit', amount: DRILL_SPIRIT_COST },
    })
    if (!debit.ok) return { ok: false, reason: 'insufficient_cultivation_spirit' }
  }
  return null
}

function recordAwardedDrillGainsAndEmit(
  state: DuongThanhState,
  drillId: TrainingDrillId,
  targetWeaponKey: WeaponMasteryKey | undefined,
  source: 'homestead' | 'direct',
  res: ReturnType<typeof computeTrainingDrillOutcome>,
  ctx: KernelModuleContext,
): {
  readonly appliedStatGains: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly appliedWeaponMasteryGains: Readonly<Partial<Record<WeaponMasteryKey, number>>>
} {
  let appliedStatGains: Readonly<Partial<Record<Layer0BaseStatKey, number>>> = res.statGains
  let appliedWeaponMasteryGains: Readonly<Partial<Record<WeaponMasteryKey, number>>> = res.weaponMasteryGains
  if (ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const statsRes = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'apply_training_gains',
      payload: {
        statGains: res.statGains,
        weaponMasteryGains: res.weaponMasteryGains,
        enforceRealmCap: true,
      },
    })
    const rawStat = statsRes.data?.appliedStatGains as Readonly<Partial<Record<Layer0BaseStatKey, number>>> | undefined
    const rawMastery = statsRes.data?.appliedWeaponMasteryGains as Readonly<Partial<Record<WeaponMasteryKey, number>>> | undefined
    if (rawStat) appliedStatGains = { ...rawStat }
    if (rawMastery) appliedWeaponMasteryGains = { ...rawMastery }
  }
  const drillEvent: DuongThanhDrillCompletedEvent = {
    drillId,
    source,
    spiritCost: res.spiritCost,
    moodCost: res.moodCost,
    efficiencyMultiplier: res.efficiencyMultiplier,
    qualifiesForTinhMingJi: res.qualifiesForTinhMingJi,
    ...(targetWeaponKey ? { targetWeaponKey } : {}),
    appliedStatGains,
    appliedWeaponMasteryGains,
  }
  if (source === 'homestead') {
    const queue = pendingHomesteadDrillEvents.get(state) ?? []
    queue.push(drillEvent)
    pendingHomesteadDrillEvents.set(state, queue)
  }
  ctx.emit('duong_thanh:drill_completed', drillEvent as unknown as Readonly<Record<string, unknown>>)
  return { appliedStatGains, appliedWeaponMasteryGains }
}

function handleRunDrill(
  state: DuongThanhState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const drillId = payload?.drillId as TrainingDrillId | undefined
  const status = payload?.status === 'practice' ? 'practice' : 'awarded'
  const targetWeaponKey = payload?.targetWeaponKey as WeaponMasteryKey | undefined
  const stats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const precheckError = validateAndDebitDrill(drillId, status, targetWeaponKey, stats, ctx)
  if (precheckError) return precheckError

  const hasTalent = typeof payload?.hasCanCoThamHauTalent === 'boolean'
    ? payload.hasCanCoThamHauTalent
    : (stats?.hasCanCoThamHauTalent ?? false)
  const originMoodDecayMult = getOriginPassiveModifiers(stats?.originId).drillMoodDecayMultiplier
  const res = computeTrainingDrillOutcome({
    state,
    drillId: drillId!,
    targetWeaponKey,
    status,
    hasCanCoThamHauTalent: hasTalent,
    facilityEfficiencyMultiplier:
      typeof payload?.facilityEfficiencyMultiplier === 'number' ? payload.facilityEfficiencyMultiplier : undefined,
    moodDecayMultiplier: originMoodDecayMult,
    currentBaseStats: stats?.layer0BaseStats,
    currentWeaponMasteries: stats?.layer0WeaponMasteries,
    nowMs: ctx.nowMs(),
  })
  const applied =
    res.ok && status === 'awarded'
      ? recordAwardedDrillGainsAndEmit(
          state,
          drillId!,
          targetWeaponKey,
          payload?.source === 'homestead' ? 'homestead' : 'direct',
          res,
          ctx,
        )
      : { appliedStatGains: res.statGains, appliedWeaponMasteryGains: res.weaponMasteryGains }
  return {
    ok: true,
    data: {
      ...res,
      appliedStatGains: applied.appliedStatGains,
      appliedWeaponMasteryGains: applied.appliedWeaponMasteryGains,
      ...(targetWeaponKey ? { targetWeaponKey } : {}),
      realEfficiencyMultiplier: res.efficiencyMultiplier,
    },
  }
}

function handleGiftNpc(
  state: DuongThanhState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const npcId = typeof payload?.npcId === 'string' ? payload.npcId : ''
  if (!npcId) return { ok: false, reason: 'invalid_npc_id' }
  const giftTier: NpcGiftTier = payload?.giftTier === 'favorite' ? 'favorite' : 'normal'
  const mingJiBonus =
    typeof payload?.mingJiAffinityBonusPct === 'number' ? payload.mingJiAffinityBonusPct : readMingJiAffinityBonus(ctx)
  const res = giftNpcForTeaching({
    state,
    npcId,
    giftTier,
    mingJiAffinityBonusPct: mingJiBonus,
    nowMs: ctx.nowMs(),
  })
  ctx.emit('duong_thanh:npc_gifted', { npcId, newAffinity: res.newAffinity, unlockedQuestId: res.unlockedQuestId })
  return { ok: true, data: { ...res } }
}

function handleCompleteNpcQuest(
  state: DuongThanhState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const npcId = typeof payload?.npcId === 'string' ? payload.npcId : ''
  if (!npcId) return { ok: false, reason: 'invalid_npc_id' }
  const res = completeNpcTeachingQuest({ state, npcId })
  if (!res.ok) return { ok: false, reason: res.reason }
  if (res.rewardInsight > 0 && ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'credit_insight',
      payload: { amount: res.rewardInsight, countTowardTotal: true },
    })
  }
  ctx.emit('duong_thanh:npc_skill_taught', {
    npcId,
    questId: res.questId,
    scrollId: res.rewardScrollId,
  })
  return { ok: true, data: { ...res } }
}

function handleSetNpcAffinity(
  state: DuongThanhState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const npcId = typeof payload?.npcId === 'string' ? payload.npcId : ''
  if (!npcId) return { ok: false, reason: 'invalid_npc_id' }
  const raw = typeof payload?.affinity === 'number' && Number.isFinite(payload.affinity) ? payload.affinity : 0
  const clamped = Math.max(0, Math.min(100, Math.round(raw)))
  state.npcAffinityById[npcId] = clamped
  ctx.emit('duong_thanh:npc_affinity_updated', { npcId, affinity: clamped })
  return { ok: true, data: { npcId, affinity: clamped } }
}

function handleRecordDialogueAffinityOnce(
  state: DuongThanhState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const npcId = typeof payload?.npcId === 'string' ? payload.npcId : ''
  const nodeId = typeof payload?.nodeId === 'string' ? payload.nodeId : ''
  if (!npcId || !nodeId) return { ok: false, reason: 'invalid_dialogue_node' }
  const receiptId = `npc_dlg_${npcId}__${nodeId}`
  const current = state.npcAffinityById[npcId] ?? 0
  if (state.claimedAffinityReceiptIds.includes(receiptId)) {
    return { ok: true, data: { applied: false, npcId, affinity: current, affinityDelta: 0 } }
  }
  const rawDelta = typeof payload?.delta === 'number' && Number.isFinite(payload.delta) ? payload.delta : 0
  const next = Math.max(0, Math.min(100, Math.round(current + rawDelta)))
  const appliedDelta = next - current
  state.claimedAffinityReceiptIds.push(receiptId)
  state.npcAffinityById[npcId] = next
  ctx.emit('duong_thanh:npc_affinity_updated', { npcId, affinity: next, receiptId })
  return { ok: true, data: { applied: true, npcId, affinity: next, affinityDelta: appliedDelta } }
}

function handleDuongThanhCommand(
  state: DuongThanhState,
  action: string,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (action === 'run_drill') return handleRunDrill(state, payload, ctx)
  if (action === 'gift_npc') return handleGiftNpc(state, payload, ctx)
  if (action === 'set_npc_affinity') return handleSetNpcAffinity(state, payload, ctx)
  if (action === 'record_dialogue_affinity_once') return handleRecordDialogueAffinityOnce(state, payload, ctx)
  if (action === 'complete_npc_quest') return handleCompleteNpcQuest(state, payload, ctx)
  if (action === 'recover_mood') {
    const after = recoverMoodScore(state, Number(payload?.delta ?? 0))
    return { ok: true, data: { moodScore: after } }
  }
  if (action === 'drain_completed_drill_events') {
    const queued = pendingHomesteadDrillEvents.get(state) ?? []
    pendingHomesteadDrillEvents.delete(state)
    return { ok: true, data: { events: queued.map((ev) => ({ ...ev })) } }
  }
  return { ok: false, reason: 'unknown_action' }
}

export function createDuongThanhFeatureModule(): GameFeatureModule<DuongThanhState> {
  return {
    id: DUONG_THANH_MODULE_ID,
    saveSliceKey: 'duongThanh',
    priority: 40,
    createInitialState: (nowMs) => createInitialDuongThanhState(nowMs),
    validateState: (raw, nowMs) => {
      const parsed = duongThanhStateSchema.safeParse(raw)
      return parsed.success ? structuredClone(parsed.data) : createInitialDuongThanhState(nowMs)
    },
    settleOffline(state: DuongThanhState, input: KernelOfflineSettleInput) {
      syncDuongThanhDayBucket(state, input.nowMs)
      return { moodScore: state.moodScore, moodDayBucket: state.moodDayBucket }
    },
    handleCommand: handleDuongThanhCommand,
    exportUiContract(state: DuongThanhState): Readonly<Record<string, unknown>> {
      return {
        moodScore: state.moodScore,
        moodMultiplier: getMoodEfficiencyMultiplier(state.moodScore),
        dailyTrainingCount: state.dailyTrainingCount,
        npcAffinityById: { ...state.npcAffinityById },
        claimedAffinityReceiptIds: [...state.claimedAffinityReceiptIds],
        taughtSkillIds: [...state.taughtSkillIds],
        unlockedNpcQuestIds: [...state.unlockedNpcQuestIds],
        completedNpcQuestIds: [...state.completedNpcQuestIds],
        npcTeachingProfiles: buildNpcTeachingProjection(state),
        companionFollowSupported: COMPANION_FOLLOW_SUPPORTED,
      }
    },
  }
}
