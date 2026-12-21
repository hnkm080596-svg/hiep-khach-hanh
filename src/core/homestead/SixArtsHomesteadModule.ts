// Pluggable GameFeatureModule owning Six Arts (0..200), Du Tien Dao (6 fixed farm plots, zero island level),
// Food/Wine & 8h Cam Dai/Ky Ban Pavilion (15 Hoat Luc + 60 cam_nghe/ky_nghe EXP), and 100% PvE Escort (v3.2).
// Atomically debits Pool 1 activityEnergy, credits/debits Silver, contributes mastered WuXing,
// and emits telemetry events for silent MingJiModule.

import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { EquipmentSlice } from '../contracts/equipment'
import type { SilverLedgerState } from '../contracts/professionEconomy'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { createDefaultSilverLedger, creditSilver } from '../economy/SilverLedger'
import type { RealmId } from '../foundation/realm'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  KernelOfflineSettleInput,
  StatContribution,
} from '../kernel/GameModule'
import {
  computeAllSixArtsEfficiencyMultipliers,
  computeMasteredSixArtsWuXingBonus,
  evaluateSixArtCraftCompletion,
  gainSixArtExp,
} from '../six-arts/SixArtsSystem'
import {
  FLAT_FUYUAN_CAP,
  FLAT_WUXING_CAP,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  LAYER0_BASE_STAT_KEYS,
  SIX_ARTS_KEYS,
  type Layer0BaseStatKey,
  type SixArtKey,
} from '../stats/CompactRealmCaps'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import {
  DEFAULT_ISLAND_ACTIVITY_ENERGY_COST,
  DEFAULT_ISLAND_SIX_ART_EXP_GAIN,
  DuTienDaoActivityTracker,
  executeSettleIslandActivity,
  executeStartIslandActivity,
} from './DuTienDaoActivityRuntime'
import {
  computeDuTienDaoEfficiencyMultiplier,
  DU_TIEN_DAO_ACTIVITY_SPOTS,
  DU_TIEN_DAO_FERRY_TARGET_ZONE_ID,
  DU_TIEN_DAO_ZONE_ID,
  getDuTienDaoClusterSummary,
  getUnlockedDuTienDaoSpots,
  isDuTienDaoSpotUnlocked,
} from './DuTienDaoIslandCatalog'
import {
  CAM_DAI_BGM_TRACKS,
  claimCoopHomesteadVisitReward,
  completePveConvoy,
  computeHomesteadUpgradeSilverCost,
  consumeDailyGardenRun,
  consumeDailyMiningRun,
  consumeHomesteadExportQuota,
  createInitialSixArtsHomesteadState,
  DAILY_COOP_VISIT_REWARD_CAP,
  DAILY_GARDEN_MINIGAME_CAP,
  DAILY_HOMESTEAD_EXPORT_SILVER_CAP,
  DAILY_MINING_MINIGAME_CAP,
  DAILY_PVE_CONVOY_CAP,
  isTravelBlockedByPveConvoy,
  MAX_HOMESTEAD_LEVEL,
  MUSIC_CHESS_COOLDOWN_MS,
  normalizeHomesteadPlots,
  rollKyBanWuXingGain,
  sixArtsHomesteadStateSchema,
  startPveConvoy,
  stripGhostHermitScrollIds,
  syncHomesteadDailyBuckets,
  upgradeHomesteadLevel,
  type SixArtsHomesteadState,
} from './HomesteadSystem'

export const SIX_ARTS_HOMESTEAD_MODULE_ID = 'six_arts_homestead_v3'
export const MUSIC_CHESS_ACTIVITY_ENERGY_COST = 15
export const MUSIC_CHESS_SIX_ART_EXP_GAIN = 60

const PERMANENT_FOOD_STAT_CAP = 12
const MINIGAME_MOOD_MIN = 14
const MINIGAME_MOOD_MAX = 24
const MINIGAME_EXP_MIN = 60
const MINIGAME_EXP_MAX = 90

function clampMinigameMood(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return MINIGAME_MOOD_MIN
  return Math.max(MINIGAME_MOOD_MIN, Math.min(MINIGAME_MOOD_MAX, raw))
}

function clampMinigameExp(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return MUSIC_CHESS_SIX_ART_EXP_GAIN
  return Math.max(MINIGAME_EXP_MIN, Math.min(MINIGAME_EXP_MAX, raw))
}

function clampRoll01(raw: unknown, fallbackNowMs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(1, raw))
  }
  return ((fallbackNowMs / 1000) % 97) / 97
}

type HomesteadPayload = Readonly<Record<string, unknown>> | undefined
type HomesteadActionHandler = (
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
) => KernelCommandResult

function readStats(ctx: KernelModuleContext): Readonly<UnitStatsLayer0State> | undefined {
  return ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
}

function readRealm(ctx: KernelModuleContext): RealmId {
  return readStats(ctx)?.realmId ?? 'postnatal'
}

function readLiveActivityEnergy(payload: HomesteadPayload, ctx: KernelModuleContext): { readonly value: number; readonly fromPool: boolean } {
  if (ctx.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    const pools = ctx.getReadonlyState<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    return { value: pools?.activityEnergy ?? 0, fromPool: true }
  }
  return { value: Number(payload?.availableActivityEnergy ?? 0), fromPool: false }
}

function spendMusicChessActivityEnergy(
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const energy = readLiveActivityEnergy(payload, ctx)
  if (energy.fromPool) {
    if (energy.value + 1e-6 < MUSIC_CHESS_ACTIVITY_ENERGY_COST) {
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
    return ctx.dispatchCommand({
      moduleId: RESOURCE_POOLS_MODULE_ID,
      action: 'spend_pool',
      payload: { poolKey: 'activityEnergy', amount: MUSIC_CHESS_ACTIVITY_ENERGY_COST },
    })
  }
  if (typeof payload?.availableActivityEnergy === 'number' && energy.value + 1e-6 < MUSIC_CHESS_ACTIVITY_ENERGY_COST) {
    return { ok: false, reason: 'insufficient_activity_energy' }
  }
  return { ok: true }
}

function runSixArtCraftCompletion(
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const artKey = payload?.artKey as SixArtKey | undefined
  if (!artKey || !(SIX_ARTS_KEYS as readonly string[]).includes(artKey)) {
    return { ok: false, reason: 'invalid_six_art_key' }
  }
  const status = payload?.status === 'awarded' ? 'awarded' : payload?.status === 'failed' ? 'failed' : 'cancelled'
  const cost = Math.max(0, Number(payload?.activityEnergyCost ?? DEFAULT_ISLAND_ACTIVITY_ENERGY_COST))
  const energy = readLiveActivityEnergy(payload, ctx)
  if (status === 'awarded' && energy.fromPool && energy.value + 1e-6 < cost) {
    return { ok: false, reason: 'insufficient_activity_energy' }
  }
  const hasDaTai = typeof payload?.hasDaTaiTalent === 'boolean' ? payload.hasDaTaiTalent : (readStats(ctx)?.hasDaTaiTalent ?? false)
  const originYThuatBonus = artKey === 'y_thuat' ? getOriginPassiveModifiers(readStats(ctx)?.originId).yThuatExpGainBonusPct : 0
  const rawBaseExp = Number(payload?.baseExpGain ?? DEFAULT_ISLAND_SIX_ART_EXP_GAIN)
  const res = evaluateSixArtCraftCompletion({
    sixArts: state.sixArts,
    artKey,
    targetRealmId: (payload?.targetRealmId as RealmId | undefined) ?? readRealm(ctx),
    activityEnergyCost: cost,
    status,
    baseExpGain: Math.round(rawBaseExp * (1 + Math.max(0, originYThuatBonus))),
    hasDaTaiTalent: hasDaTai,
  })
  if (res.ok && status === 'awarded') {
    if (energy.fromPool && res.debitedActivityEnergy > 0) {
      ctx.dispatchCommand({
        moduleId: RESOURCE_POOLS_MODULE_ID,
        action: 'spend_pool',
        payload: { poolKey: 'activityEnergy', amount: res.debitedActivityEnergy },
      })
    }
    ctx.emit('homestead:six_art_crafted', { artKey, newScore: res.newScore })
  }
  return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
}

function readGlobalStatCap(statKey: Layer0BaseStatKey): number {
  if (statKey === 'wuXing') return FLAT_WUXING_CAP
  if (statKey === 'fuYuan') return FLAT_FUYUAN_CAP
  return GLOBAL_LUC_CAN_TOTAL_CAP
}

function readSelfLucCanSum(ctx: KernelModuleContext): number {
  const stats = readStats(ctx)
  const body = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  const xinfa = ctx.getReadonlyState<XinfaPersistedState>('xinfa_v3')
  return computeSelfCultivatedBaseStats(stats, body, xinfa).lucCanSum
}

function executePlayCamDai(
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const nowMs = ctx.nowMs()
  if (nowMs < state.musicChessPavilion.camDaiNextAvailableAtMs) {
    return {
      ok: false,
      reason: 'cam_dai_on_cooldown',
      data: { nextAvailableAtMs: state.musicChessPavilion.camDaiNextAvailableAtMs },
    }
  }
  const spendRes = spendMusicChessActivityEnergy(payload, ctx)
  if (!spendRes.ok) return spendRes
  const songBuffId =
    typeof payload?.songBuffId === 'string' && payload.songBuffId.length > 0 ? payload.songBuffId : 'thanh_tam_pho'
  const durationMs = Math.round(Math.max(60_000, Number(payload?.durationMs ?? 1_800_000)))
  state.musicChessPavilion.camDaiNextAvailableAtMs = nowMs + MUSIC_CHESS_COOLDOWN_MS
  state.musicChessPavilion.activeSongBuffId = songBuffId
  state.musicChessPavilion.activeSongExpiresAtMs = nowMs + durationMs
  const requestedTrackId = typeof payload?.trackId === 'string' ? payload.trackId : ''
  const isKnownTrack = Boolean(requestedTrackId && CAM_DAI_BGM_TRACKS.some((t) => t.trackId === requestedTrackId))
  const trackToUnlock =
    isKnownTrack && !state.musicChessPavilion.unlockedBgmTrackIds.includes(requestedTrackId)
      ? requestedTrackId
      : CAM_DAI_BGM_TRACKS.find((t) => !state.musicChessPavilion.unlockedBgmTrackIds.includes(t.trackId))?.trackId
  if (trackToUnlock) state.musicChessPavilion.unlockedBgmTrackIds.push(trackToUnlock)
  if (isKnownTrack && state.musicChessPavilion.unlockedBgmTrackIds.includes(requestedTrackId)) {
    state.musicChessPavilion.selectedBgmTrackId = requestedTrackId
  } else if (!state.musicChessPavilion.selectedBgmTrackId) {
    state.musicChessPavilion.selectedBgmTrackId = trackToUnlock ?? CAM_DAI_BGM_TRACKS[0]?.trackId ?? null
  }
  const baseExp = clampMinigameExp(payload?.expGain)
  const hasDaTai = typeof payload?.hasDaTaiTalent === 'boolean' ? payload.hasDaTaiTalent : (readStats(ctx)?.hasDaTaiTalent ?? false)
  const artGain = gainSixArtExp({
    sixArts: state.sixArts,
    artKey: 'cam_nghe',
    baseExp,
    hasDaTaiTalent: hasDaTai,
  })
  const moodDelta = clampMinigameMood(payload?.moodRecovery)
  if (moodDelta > 0 && ctx.hasModule(DUONG_THANH_MODULE_ID)) {
    ctx.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'recover_mood', payload: { delta: moodDelta } })
  }
  let masteryGained = 0
  if (ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const res = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_weapon_mastery',
      payload: { weaponKey: 'amluat', delta: 1 },
    })
    if (res.ok && typeof res.data?.before === 'number' && typeof res.data?.after === 'number') {
      masteryGained = Number((res.data.after - res.data.before).toFixed(4))
    }
  }
  ctx.emit('homestead:music_chess_played', {
    mode: 'cam_dai',
    songBuffId,
    weaponMasteryKey: 'amluat',
    masteryGained,
    sixArtKey: 'cam_nghe',
    sixArtExpGained: artGain.expGained,
    hoatLucSpent: MUSIC_CHESS_ACTIVITY_ENERGY_COST,
  })
  return {
    ok: true,
    data: {
      mode: 'cam_dai',
      moodDelta,
      masteryKey: 'amluat',
      masteryGained,
      hoatLucSpent: MUSIC_CHESS_ACTIVITY_ENERGY_COST,
      sixArtKey: 'cam_nghe',
      sixArtExpGained: artGain.expGained,
      newSixArtScore: artGain.scoreAfter,
      nextAvailableAtMs: state.musicChessPavilion.camDaiNextAvailableAtMs,
      musicChessPavilion: structuredClone(state.musicChessPavilion),
    },
  }
}

function executePlayKyBan(
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const nowMs = ctx.nowMs()
  if (nowMs < state.musicChessPavilion.kyBanNextAvailableAtMs) {
    return {
      ok: false,
      reason: 'ky_ban_on_cooldown',
      data: { nextAvailableAtMs: state.musicChessPavilion.kyBanNextAvailableAtMs },
    }
  }
  const spendRes = spendMusicChessActivityEnergy(payload, ctx)
  if (!spendRes.ok) return spendRes
  const steleId =
    typeof payload?.steleId === 'string' && payload.steleId.length > 0 ? payload.steleId : 'tran_lung_ky_cuc'
  state.musicChessPavilion.kyBanNextAvailableAtMs = nowMs + MUSIC_CHESS_COOLDOWN_MS
  if (!state.musicChessPavilion.solvedSteleIds.includes(steleId)) {
    state.musicChessPavilion.solvedSteleIds.push(steleId)
  }
  if (typeof payload?.suppressWuXingGain === 'boolean') {
    state.musicChessPavilion.suppressKyBanWuXingGain = payload.suppressWuXingGain
  }
  const baseExp = clampMinigameExp(payload?.expGain)
  const hasDaTai = typeof payload?.hasDaTaiTalent === 'boolean' ? payload.hasDaTaiTalent : (readStats(ctx)?.hasDaTaiTalent ?? false)
  const artGain = gainSixArtExp({
    sixArts: state.sixArts,
    artKey: 'ky_nghe',
    baseExp,
    hasDaTaiTalent: hasDaTai,
  })
  const moodDelta = clampMinigameMood(payload?.moodRecovery)
  if (moodDelta > 0 && ctx.hasModule(DUONG_THANH_MODULE_ID)) {
    ctx.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'recover_mood', payload: { delta: moodDelta } })
  }
  let masteryGained = 0
  let wuXingGained = 0
  const suppressWuXing =
    payload?.suppressWuXingGain === true ||
    payload?.outcome === 'conceded' ||
    state.musicChessPavilion.suppressKyBanWuXingGain === true
  const roll01 = clampRoll01(payload?.wuXingRoll01, nowMs)
  const rolledWuXing = suppressWuXing ? 0 : rollKyBanWuXingGain(roll01)
  if (ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const masteryRes = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_weapon_mastery',
      payload: { weaponKey: 'amkhi', delta: 1 },
    })
    if (masteryRes.ok && typeof masteryRes.data?.before === 'number' && typeof masteryRes.data?.after === 'number') {
      masteryGained = Number((masteryRes.data.after - masteryRes.data.before).toFixed(4))
    }
    if (rolledWuXing > 0) {
      const wxRes = ctx.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'train_layer0_stat',
        payload: { statKey: 'wuXing', delta: rolledWuXing },
      })
      if (wxRes.ok && typeof wxRes.data?.before === 'number' && typeof wxRes.data?.after === 'number') {
        wuXingGained = Number((wxRes.data.after - wxRes.data.before).toFixed(4))
      }
    }
  }
  ctx.emit('homestead:music_chess_played', {
    mode: 'ky_ban',
    steleId,
    weaponMasteryKey: 'amkhi',
    masteryGained,
    wuXingGained,
    sixArtKey: 'ky_nghe',
    sixArtExpGained: artGain.expGained,
    hoatLucSpent: MUSIC_CHESS_ACTIVITY_ENERGY_COST,
  })
  return {
    ok: true,
    data: {
      mode: 'ky_ban',
      moodDelta,
      masteryKey: 'amkhi',
      masteryGained,
      wuXingGained,
      hoatLucSpent: MUSIC_CHESS_ACTIVITY_ENERGY_COST,
      sixArtKey: 'ky_nghe',
      sixArtExpGained: artGain.expGained,
      newSixArtScore: artGain.scoreAfter,
      nextAvailableAtMs: state.musicChessPavilion.kyBanNextAvailableAtMs,
      musicChessPavilion: structuredClone(state.musicChessPavilion),
    },
  }
}

const HOMESTEAD_ACTION_HANDLERS: Readonly<Record<string, HomesteadActionHandler>> = {
  upgrade_homestead: (state, payload, ctx) => {
    const hasWallet = ctx.hasModule(UNIT_STATS_MODULE_ID) && typeof payload?.availableSilver !== 'number'
    const silver = hasWallet ? (readStats(ctx)?.silverBalance ?? 0) : Number(payload?.availableSilver ?? 0)
    const res = upgradeHomesteadLevel({ state, availableSilver: silver })
    if (res.ok) {
      if (hasWallet && res.silverSpent > 0) {
        ctx.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'spend_silver', payload: { amount: res.silverSpent } })
      }
      if (res.unlockedHermitScrollId) {
        ctx.emit('homestead:hermit_scroll_unlocked', { scrollId: res.unlockedHermitScrollId, level: res.newLevel })
      }
    }
    return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
  },
  consume_daily_garden_run: (state, payload, ctx) => {
    const energy = readLiveActivityEnergy(payload, ctx)
    const res = consumeDailyGardenRun({ state, availableActivityEnergy: energy.value, nowMs: ctx.nowMs() })
    if (res.ok && energy.fromPool && res.debitedActivityEnergy > 0) {
      ctx.dispatchCommand({
        moduleId: RESOURCE_POOLS_MODULE_ID,
        action: 'spend_pool',
        payload: { poolKey: 'activityEnergy', amount: res.debitedActivityEnergy },
      })
    }
    return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
  },
  consume_daily_mining_run: (state, payload, ctx) => {
    const energy = readLiveActivityEnergy(payload, ctx)
    const res = consumeDailyMiningRun({ state, availableActivityEnergy: energy.value, nowMs: ctx.nowMs() })
    if (res.ok && energy.fromPool && res.debitedActivityEnergy > 0) {
      ctx.dispatchCommand({
        moduleId: RESOURCE_POOLS_MODULE_ID,
        action: 'spend_pool',
        payload: { poolKey: 'activityEnergy', amount: res.debitedActivityEnergy },
      })
    }
    return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
  },
  complete_six_art_craft: (state, payload, ctx) => runSixArtCraftCompletion(state, payload, ctx),
  consume_food_wine: (state, payload, ctx) => {
    if (payload?.isAlcohol === true && payload?.blocksAlcohol === true) return { ok: false, reason: 'sect_precept_blocks_alcohol' }
    if (payload?.isMeat === true && payload?.blocksMeat === true) return { ok: false, reason: 'sect_precept_blocks_meat' }
    const statKey = payload?.permanentStatKey as Layer0BaseStatKey | undefined
    const reqDelta = Math.max(0, Number(payload?.permanentStatDelta ?? 0))
    const requireHeadroom = payload?.requirePermanentStatHeadroom === true
    if (requireHeadroom && statKey && (LAYER0_BASE_STAT_KEYS as readonly string[]).includes(statKey) && reqDelta > 0) {
      if (state.permanentFoodStatGained >= PERMANENT_FOOD_STAT_CAP) {
        return { ok: false, reason: 'lifetime_elixir_cap_reached' }
      }
      const stats = readStats(ctx)
      if (stats) {
        const cap = readGlobalStatCap(statKey)
        if ((stats.layer0BaseStats[statKey] ?? 0) >= cap) {
          return { ok: false, reason: 'stat_at_cap' }
        }
      }
    }
    const moodDelta = Math.max(0, Number(payload?.moodRecovery ?? 10))
    if (moodDelta > 0 && ctx.hasModule(DUONG_THANH_MODULE_ID)) {
      ctx.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'recover_mood', payload: { delta: moodDelta } })
    }
    let permanentApplied = 0
    if (statKey && (LAYER0_BASE_STAT_KEYS as readonly string[]).includes(statKey) && reqDelta > 0) {
      const headroom = Math.max(0, PERMANENT_FOOD_STAT_CAP - state.permanentFoodStatGained)
      const requestedStatDelta = Math.min(headroom, reqDelta)
      if (requestedStatDelta > 0) {
        if (ctx.hasModule(UNIT_STATS_MODULE_ID)) {
          const statRes = ctx.dispatchCommand({
            moduleId: UNIT_STATS_MODULE_ID,
            action: 'train_layer0_stat',
            payload: { statKey, delta: requestedStatDelta },
          })
          const beforeVal = statRes.data?.before
          const afterVal = statRes.data?.after
          permanentApplied =
            statRes.ok && typeof beforeVal === 'number' && typeof afterVal === 'number'
              ? Number(Math.max(0, afterVal - beforeVal).toFixed(4))
              : (statRes.ok ? requestedStatDelta : 0)
        } else {
          permanentApplied = requestedStatDelta
        }
        if (permanentApplied > 0) {
          state.permanentFoodStatGained = Number((state.permanentFoodStatGained + permanentApplied).toFixed(4))
        }
      }
    }
    const statDelta = permanentApplied
    const statPayload = statKey ? { statKey, statDelta } : {}
    ctx.emit('homestead:food_wine_consumed', { moodDelta, permanentApplied, ...statPayload })
    return {
      ok: true,
      data: { moodDelta, permanentApplied, ...statPayload, permanentFoodStatGained: state.permanentFoodStatGained },
    }
  },
  play_cam_dai: (state, payload, ctx) => executePlayCamDai(state, payload, ctx),
  play_ky_ban: (state, payload, ctx) => executePlayKyBan(state, payload, ctx),
  set_ky_ban_suppress_wuxing: (state, payload, ctx) => {
    const suppress = Boolean(payload?.suppress)
    state.musicChessPavilion.suppressKyBanWuXingGain = suppress
    ctx.emit('homestead:ky_ban_wuxing_toggle_changed', { suppressKyBanWuXingGain: suppress })
    return { ok: true, data: { suppressKyBanWuXingGain: suppress } }
  },
  select_bgm_track: (state, payload, ctx) => {
    const rawTrackId = payload?.trackId
    if (rawTrackId === null || rawTrackId === '') {
      state.musicChessPavilion.selectedBgmTrackId = null
      ctx.emit('homestead:bgm_track_selected', { trackId: null })
      return { ok: true, data: { selectedBgmTrackId: null } }
    }
    const trackId = typeof rawTrackId === 'string' ? rawTrackId : ''
    const isThemeSong = trackId === 'giang_son_huu_mong'
    const valid = isThemeSong || CAM_DAI_BGM_TRACKS.some((t) => t.trackId === trackId)
    if (!valid || (!isThemeSong && !state.musicChessPavilion.unlockedBgmTrackIds.includes(trackId))) {
      return { ok: false, reason: 'bgm_track_locked' }
    }
    state.musicChessPavilion.selectedBgmTrackId = trackId
    ctx.emit('homestead:bgm_track_selected', { trackId })
    return { ok: true, data: { selectedBgmTrackId: trackId } }
  },
  play_music_chess: (state, payload, ctx) => {
    const hasStele = typeof payload?.steleId === 'string' && payload.steleId.length > 0
    const hasSong = typeof payload?.songBuffId === 'string' && payload.songBuffId.length > 0
    if (hasStele && !hasSong) return executePlayKyBan(state, payload, ctx)
    return executePlayCamDai(state, payload, ctx)
  },
  consume_export_quota: (state, payload, ctx) => {
    const res = consumeHomesteadExportQuota(state, Number(payload?.saleSilver ?? 0), ctx.nowMs())
    return res.ok ? { ok: true, data: { remainingQuota: res.remainingQuota } } : { ok: false, reason: res.reason }
  },
  claim_coop_visit: (state, _payload, ctx) => {
    const res = claimCoopHomesteadVisitReward(state, ctx.nowMs())
    return res.ok ? { ok: true, data: { remainingToday: res.remainingToday } } : { ok: false, reason: res.reason }
  },
  start_pve_convoy: (state, payload, ctx) => {
    return startPveConvoy({
      state,
      convoyId: String(payload?.convoyId ?? ''),
      routeId: String(payload?.routeId ?? ''),
      activityCostOnComplete: Number(payload?.activityCostOnComplete ?? 25),
      rewardSilver: Number(payload?.rewardSilver ?? 120),
      nowMs: ctx.nowMs(),
    })
  },
  abandon_pve_convoy: (state) => {
    state.activePveConvoyState = null
    return { ok: true }
  },
  complete_pve_convoy: (state, payload, ctx) => {
    const energy = readLiveActivityEnergy(payload, ctx)
    const res = completePveConvoy({
      state,
      availableActivityEnergy: energy.value,
      nowMs: ctx.nowMs(),
    })
    if (res.ok) {
      if (energy.fromPool && res.debitedActivityEnergy > 0) {
        ctx.dispatchCommand({
          moduleId: RESOURCE_POOLS_MODULE_ID,
          action: 'spend_pool',
          payload: { poolKey: 'activityEnergy', amount: res.debitedActivityEnergy },
        })
      }
      const boostedReward = res.rewardSilver
      let creditedSilver = boostedReward
      if (boostedReward > 0) {
        const externalLedger = payload?.silverLedger as SilverLedgerState | undefined
        const ledger = externalLedger ?? createDefaultSilverLedger(ctx.nowMs())
        const tempEquip = { silver: 0 } as EquipmentSlice
        const outcome = creditSilver(tempEquip, ledger, boostedReward, 'convoy', readSelfLucCanSum(ctx), ctx.nowMs())
        creditedSilver = outcome.credited
        if (creditedSilver > 0 && payload?.skipUnitStatsCredit !== true && ctx.hasModule(UNIT_STATS_MODULE_ID)) {
          ctx.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_silver', payload: { amount: creditedSilver } })
        }
      }
      ctx.emit('homestead:pve_convoy_completed', { rewardSilver: creditedSilver })
      return { ok: true, data: { ...res, rewardSilver: creditedSilver, rawRewardSilver: boostedReward } }
    }
    return { ok: false, reason: res.reason }
  },
  query_island_spot: (state, payload) => {
    const spotId = typeof payload?.spotId === 'string' ? payload.spotId : ''
    const spot = DU_TIEN_DAO_ACTIVITY_SPOTS.find((item) => item.spotId === spotId)
    if (!spot) return { ok: false, reason: 'unknown_island_spot' }
    return {
      ok: true,
      data: {
        spotId: spot.spotId,
        unlocked: isDuTienDaoSpotUnlocked(spot.spotId, state.homesteadLevel),
        spot,
      },
    }
  },
  award_six_art_exp: (state, payload, ctx) => {
    const artKey = typeof payload?.artKey === 'string' ? (payload.artKey as SixArtKey) : null
    const baseExp = Number(payload?.baseExp ?? 0)
    if (!artKey || !SIX_ARTS_KEYS.includes(artKey)) {
      return { ok: false, reason: 'invalid_six_art_key' }
    }
    if (!Number.isFinite(baseExp) || baseExp <= 0) {
      return { ok: false, reason: 'invalid_six_art_exp' }
    }
    const hasDaTai = typeof payload?.hasDaTaiTalent === 'boolean' ? payload.hasDaTaiTalent : (readStats(ctx)?.hasDaTaiTalent ?? false)
    const res = gainSixArtExp({ sixArts: state.sixArts, artKey, baseExp: Math.trunc(baseExp), hasDaTaiTalent: hasDaTai })
    ctx.emit('homestead:six_art_exp_awarded', {
      artKey,
      expGained: res.expGained,
      scoreAfter: res.scoreAfter,
    })
    return { ok: true, data: { artKey, ...res } }
  },
}

export function createSixArtsHomesteadFeatureModule(): GameFeatureModule<SixArtsHomesteadState> {
  const activityTracker = new DuTienDaoActivityTracker()

  return {
    id: SIX_ARTS_HOMESTEAD_MODULE_ID,
    saveSliceKey: 'sixArtsHomestead',
    priority: 50,
    createInitialState: (nowMs) => createInitialSixArtsHomesteadState(nowMs),
    validateState: (raw, nowMs) => {
      const parsed = sixArtsHomesteadStateSchema.safeParse(raw)
      if (!parsed.success) return createInitialSixArtsHomesteadState(nowMs)
      const data = structuredClone(parsed.data)
      data.homesteadLevel = 1
      data.unlockedHermitScrollIds = stripGhostHermitScrollIds(data.unlockedHermitScrollIds)
      data.plots = normalizeHomesteadPlots(data.plots)
      return data
    },
    resetRuntime(): void {
      activityTracker.reset()
    },
    settleOffline(state: SixArtsHomesteadState, input: KernelOfflineSettleInput) {
      syncHomesteadDailyBuckets(state, input.nowMs)
      state.unlockedHermitScrollIds = stripGhostHermitScrollIds(state.unlockedHermitScrollIds)
      state.plots = normalizeHomesteadPlots(state.plots)
      return { maturePlotCount: 0 }
    },
    onTick1Hz(state: SixArtsHomesteadState, _dtSeconds: number, ctx: KernelModuleContext): boolean {
      const pav = state.musicChessPavilion
      if (pav.activeSongBuffId && ctx.nowMs() >= pav.activeSongExpiresAtMs) {
        pav.activeSongBuffId = null
        return true
      }
      return false
    },
    onTick60Hz(state: SixArtsHomesteadState, dtSeconds: number, ctx: KernelModuleContext): void {
      const ready = activityTracker.stepAndTakeReady(dtSeconds)
      if (!ready) return
      executeSettleIslandActivity(activityTracker, state, ready, ctx, (artKey, activityEnergyCost, baseExpGain) =>
        runSixArtCraftCompletion(state, { artKey, activityEnergyCost, status: 'awarded', baseExpGain }, ctx),
      )
    },
    contributeStats(state: SixArtsHomesteadState, ctx: KernelModuleContext): readonly StatContribution[] {
      const out: StatContribution[] = []
      const bonusWuXing = computeMasteredSixArtsWuXingBonus(state.sixArts)
      if (bonusWuXing > 0) {
        out.push({ sourceId: 'six_arts_mastery_wuxing', layer: 6, flatStats: { wuXing: bonusWuXing } })
      }
      if (
        state.musicChessPavilion.activeSongBuffId &&
        ctx.nowMs() < state.musicChessPavilion.activeSongExpiresAtMs
      ) {
        out.push({
          sourceId: 'homestead_pavilion_song',
          layer: 3,
          pctStats: {
            allDamageBonusPct: 0.05,
            moveSpeedMultiplier: 0.03,
          },
        })
      }
      return out
    },
    handleCommand(state, action, payload, ctx): KernelCommandResult {
      if (action === 'peek_active_anim_clip') return { ok: true, data: { animActionKey: activityTracker.getActiveAnimActionKey(), nowMs: ctx.nowMs() } }
      if (action === 'mark_homestead_activity_done') { state.hasCompletedHomesteadActivity = true; return { ok: true, data: { hasCompletedHomesteadActivity: true } } }
      if (action === 'start_island_activity') { const res = executeStartIslandActivity(activityTracker, state, payload, ctx); if (res.ok) state.hasCompletedHomesteadActivity = true; return res }
      if (action === 'cancel_island_activity') { const res = activityTracker.cancel(ctx.nowMs()); if (!res.ok) return { ok: false, reason: res.reason }; ctx.emit('homestead:island_activity_cancelled', { spotId: res.spotId }); return { ok: true, data: { cancelledSpotId: res.spotId, debitedAmount: 0 } } }
      const handler = HOMESTEAD_ACTION_HANDLERS[action]
      if (!handler) return { ok: false, reason: 'unknown_action' }
      const res = handler(state, payload, ctx)
      if (res.ok && (action === 'consume_daily_garden_run' || action === 'consume_daily_mining_run' || action === 'complete_six_art_craft' || action === 'play_cam_dai' || action === 'play_ky_ban' || action === 'play_music_chess')) {
        state.hasCompletedHomesteadActivity = true
      }
      return res
    },
    exportUiContract(state: SixArtsHomesteadState): Readonly<Record<string, unknown>> {
      return {
        homesteadLevel: state.homesteadLevel,
        maxHomesteadLevel: MAX_HOMESTEAD_LEVEL,
        nextUpgradeSilverCost: computeHomesteadUpgradeSilverCost(state.homesteadLevel),
        unlockedHermitScrollIds: [...state.unlockedHermitScrollIds],
        sixArts: structuredClone(state.sixArts),
        masteredSixArtsWuXingBonus: computeMasteredSixArtsWuXingBonus(state.sixArts),
        plots: structuredClone(state.plots),
        musicChessPavilion: structuredClone(state.musicChessPavilion),
        camDaiBgmTracks: CAM_DAI_BGM_TRACKS,
        musicChessCooldownMs: MUSIC_CHESS_COOLDOWN_MS,
        permanentFoodStatGained: state.permanentFoodStatGained,
        dailyHomesteadExportSilver: state.dailyHomesteadExportSilver,
        dailyHomesteadExportCap: DAILY_HOMESTEAD_EXPORT_SILVER_CAP,
        dailyCoopVisitRewardCount: state.dailyCoopVisitRewardCount,
        dailyCoopVisitCap: DAILY_COOP_VISIT_REWARD_CAP,
        dailyPveConvoyCount: state.dailyPveConvoyCount,
        dailyPveConvoyCap: DAILY_PVE_CONVOY_CAP,
        dailyGardenRunCount: state.dailyGardenRunCount,
        dailyGardenRunCap: DAILY_GARDEN_MINIGAME_CAP,
        dailyMiningRunCount: state.dailyMiningRunCount,
        dailyMiningRunCap: DAILY_MINING_MINIGAME_CAP,
        hasCompletedHomesteadActivity: Boolean(state.hasCompletedHomesteadActivity),
        travelBlockedByConvoy: isTravelBlockedByPveConvoy(state),
        duTienDaoZoneId: DU_TIEN_DAO_ZONE_ID,
        ferryTargetZoneId: DU_TIEN_DAO_FERRY_TARGET_ZONE_ID,
        allFunctionsOpen: true,
        islandEfficiencyMultiplier: computeDuTienDaoEfficiencyMultiplier(state.homesteadLevel),
        sixArtsEfficiencyMultipliers: computeAllSixArtsEfficiencyMultipliers(state.sixArts),
        islandClusterSummary: getDuTienDaoClusterSummary(state.homesteadLevel),
        unlockedIslandSpots: getUnlockedDuTienDaoSpots(state.homesteadLevel),
        activeIslandActivity: activityTracker.getSnapshot(),
        lastIslandActivityOutcome: activityTracker.getLastOutcome(),
        allIslandSpots: DU_TIEN_DAO_ACTIVITY_SPOTS.map((spot) => ({ ...spot, unlocked: true })),
      }
    },
  }
}
