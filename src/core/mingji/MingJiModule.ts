// Pluggable GameFeatureModule owning Silent 13 Ming Ji Playstyle Telemetry (v3.2 Law 5 / A8).
// Records all 13 behavioral telemetry dimensions silently with ZERO Layer-6 combat stat contributions.

import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import type { KernelDomainEvent } from '../kernel/KernelEventBus'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { MING_JI_WORD_IDS, type MingJiWordId } from './MingJiCatalog'
import {
  clampSubMingJiSlotsForNeiLi,
  createInitialMingJiState,
  getMaxSubMingJiSlots,
  inscribeOrSwapMingJi,
  mingJiPersistedStateSchema,
  recordMingJiTelemetry,
  resolveMingJiUtilityBonuses,
  type MingJiPersistedState,
} from './MingJiSystem'

export const MING_JI_MODULE_ID = 'mingji_v3'

const SIX_ART_TO_MING_JI: Readonly<Record<string, MingJiWordId>> = {
  cong_tuong: 'khi',
  y_thuat: 'dan',
  doc_thuat: 'thao',
  tuu_nghe: 'tuu',
  cam_nghe: 'cam',
  ky_nghe: 'tinh',
}

const COMBAT_KIND_TO_MING_JI: Readonly<Record<string, MingJiWordId>> = {
  kill: 'chien',
  parry: 'kiem',
  breakthrough_or_body: 'the',
  encounter: 'duyen',
  offline_chuthien: 'tam',
  sect_duty: 'hiep',
}

function readSelfCultivatedNeiLi(ctx: KernelModuleContext): number {
  const stats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const body = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  const xinfa = ctx.getReadonlyState<XinfaPersistedState>('xinfa_v3')
  return computeSelfCultivatedBaseStats(stats, body, xinfa).neiLi
}

function recordAndEmit(state: MingJiPersistedState, wordId: MingJiWordId, delta: number, ctx: KernelModuleContext): void {
  const res = recordMingJiTelemetry(state, wordId, delta)
  if (res.newlyUnlocked) ctx.emit('mingji:word_unlocked', { wordId })
}

function handleMingJiKernelEvent(state: MingJiPersistedState, event: KernelDomainEvent, ctx: KernelModuleContext): void {
  if (event.type === 'duong_thanh:drill_completed' && event.payload?.qualifiesForTinhMingJi === true) {
    recordAndEmit(state, 'tinh', 5, ctx)
  } else if (event.type === 'duong_thanh:nhan_du_completed') {
    recordAndEmit(state, 'hiep', 4, ctx)
  } else if (event.type === 'homestead:plot_harvested') {
    recordAndEmit(state, 'thao', 5, ctx)
  } else if (event.type === 'homestead:pve_convoy_completed') {
    recordAndEmit(state, 'tieu', 10, ctx)
  } else if (event.type === 'homestead:music_chess_played') {
    recordAndEmit(state, 'cam', 5, ctx)
    recordAndEmit(state, 'tam', 5, ctx)
  } else if (event.type === 'homestead:six_art_crafted') {
    const word = SIX_ART_TO_MING_JI[String(event.payload?.artKey ?? '')]
    if (word) recordAndEmit(state, word, 5, ctx)
  } else if (event.type === 'combat:telemetry') {
    const word = COMBAT_KIND_TO_MING_JI[String(event.payload?.kind ?? '')]
    const delta = typeof event.payload?.delta === 'number' && event.payload.delta > 0 ? event.payload.delta : 1
    if (word) recordAndEmit(state, word, delta, ctx)
  }
}

function handleMingJiCommand(
  state: MingJiPersistedState,
  action: string,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const selfCultivatedNeiLi = readSelfCultivatedNeiLi(ctx)
  clampSubMingJiSlotsForNeiLi(state, selfCultivatedNeiLi)
  if (action === 'record_telemetry') {
    const wordId = payload?.wordId as MingJiWordId | undefined
    const delta = Number(payload?.delta ?? 0)
    if (!wordId || !(MING_JI_WORD_IDS as readonly string[]).includes(wordId) || delta <= 0) {
      return { ok: false, reason: 'invalid_telemetry_input' }
    }
    const res = recordMingJiTelemetry(state, wordId, delta)
    if (res.newlyUnlocked) ctx.emit('mingji:word_unlocked', { wordId })
    return { ok: true, data: { ...res } }
  }
  if (action === 'inscribe_or_swap') {
    const wordId = payload?.wordId as MingJiWordId
    const targetSlot = payload?.targetSlot as 'main' | 'sub0' | 'sub1'
    if (!(MING_JI_WORD_IDS as readonly string[]).includes(wordId)) {
      return { ok: false, reason: 'invalid_word_id' }
    }
    const useKernelWallet = typeof payload?.availableSilver !== 'number' && ctx.hasModule(UNIT_STATS_MODULE_ID)
    const availableSilver = useKernelWallet
      ? (ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.silverBalance ?? 0)
      : (typeof payload?.availableSilver === 'number' ? payload.availableSilver : 0)
    const res = inscribeOrSwapMingJi({
      state,
      targetSlot,
      wordId,
      selfCultivatedNeiLi,
      nowMs: ctx.nowMs(),
      availableSilver,
      inCombat: payload?.inCombat === true,
    })
    if (res.ok) {
      if (useKernelWallet && res.silverFeePaid > 0) {
        ctx.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'spend_silver', payload: { amount: res.silverFeePaid } })
      }
      ctx.emit('mingji:inscribed', { targetSlot, wordId, silverFeePaid: res.silverFeePaid })
    }
    return res.ok ? { ok: true, data: { silverFeePaid: res.silverFeePaid } } : { ok: false, reason: res.reason }
  }
  return { ok: false, reason: 'unknown_action' }
}

export function createMingJiFeatureModule(): GameFeatureModule<MingJiPersistedState> {
  return {
    id: MING_JI_MODULE_ID,
    saveSliceKey: 'mingJi',
    priority: 60,
    createInitialState: () => createInitialMingJiState(),
    validateState: (raw) => {
      const parsed = mingJiPersistedStateSchema.safeParse(raw)
      return parsed.success ? structuredClone(parsed.data) : createInitialMingJiState()
    },
    contributeStats(_state: MingJiPersistedState, _ctx: KernelModuleContext): readonly StatContribution[] {
      // v3.2 Law 5 (A8): 13 Ming Ji runs strictly as a silent playstyle telemetry recorder (0 Layer-6 combat stats).
      return []
    },
    handleCommand: handleMingJiCommand,
    onEvent: handleMingJiKernelEvent,
    exportUiContract(state: MingJiPersistedState, ctx: KernelModuleContext): Readonly<Record<string, unknown>> {
      const selfCultivatedNeiLi = readSelfCultivatedNeiLi(ctx)
      clampSubMingJiSlotsForNeiLi(state, selfCultivatedNeiLi)
      return {
        unlockedWordIds: [...state.unlockedWordIds],
        mainMingJiId: state.mainMingJiId,
        subMingJiIds: [...state.subMingJiIds],
        maxSubSlots: getMaxSubMingJiSlots(selfCultivatedNeiLi),
        telemetryCountersByWord: { ...state.telemetryCountersByWord },
        lastSwapWeekBucket: state.lastSwapWeekBucket,
        utilityBonuses: resolveMingJiUtilityBonuses(state),
      }
    },
  }
}
