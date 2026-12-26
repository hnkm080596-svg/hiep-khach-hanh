// Cam Dai / Ky Ban pavilion minigame actions for the Six Arts homestead module.
// Split out of SixArtsHomesteadModule to keep that file under the QA LOC gate.

import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { applyWeaponMasteryDiminishingReturns, applyWuXingDiminishingReturns } from '../duong-thanh/DuongThanhSystem'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import type { KernelCommandResult, KernelModuleContext } from '../kernel/GameModule'
import { gainSixArtExp } from '../six-arts/SixArtsSystem'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  CAM_DAI_BGM_TRACKS,
  MUSIC_CHESS_COOLDOWN_MS,
  rollKyBanWuXingGain,
  type SixArtsHomesteadState,
} from './HomesteadSystem'

export const MUSIC_CHESS_ACTIVITY_ENERGY_COST = 15
export const MUSIC_CHESS_SIX_ART_EXP_GAIN = 60

const MINIGAME_MOOD_MIN = 14
const MINIGAME_MOOD_MAX = 24
const MINIGAME_EXP_MIN = 60
const MINIGAME_EXP_MAX = 90

type HomesteadPayload = Readonly<Record<string, unknown>> | undefined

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

function readStats(ctx: KernelModuleContext): Readonly<UnitStatsLayer0State> | undefined {
  return ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
}

function readLiveActivityEnergy(
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): { readonly value: number; readonly fromPool: boolean } {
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

function resolveHasDaTaiTalent(payload: HomesteadPayload, ctx: KernelModuleContext): boolean {
  return typeof payload?.hasDaTaiTalent === 'boolean' ? payload.hasDaTaiTalent : (readStats(ctx)?.hasDaTaiTalent ?? false)
}

function applyMinigameMoodRecovery(moodDelta: number, ctx: KernelModuleContext): void {
  if (moodDelta <= 0 || !ctx.hasModule(DUONG_THANH_MODULE_ID)) return
  ctx.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'recover_mood', payload: { delta: moodDelta } })
}

function trainWeaponMasteryGain(weaponKey: WeaponMasteryKey, ctx: KernelModuleContext): number {
  if (!ctx.hasModule(UNIT_STATS_MODULE_ID)) return 0
  const res = ctx.dispatchCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'train_weapon_mastery',
    payload: { weaponKey, delta: applyWeaponMasteryDiminishingReturns(0.6, readStats(ctx)?.layer0WeaponMasteries[weaponKey] ?? 0) },
  })
  if (res.ok && typeof res.data?.before === 'number' && typeof res.data?.after === 'number') {
    return Number((res.data.after - res.data.before).toFixed(4))
  }
  return 0
}

export function executePlayCamDai(
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const nowMs = ctx.nowMs()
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
  const artGain = gainSixArtExp({
    sixArts: state.sixArts,
    artKey: 'cam_nghe',
    baseExp,
    hasDaTaiTalent: resolveHasDaTaiTalent(payload, ctx),
  })
  const moodDelta = clampMinigameMood(payload?.moodRecovery)
  applyMinigameMoodRecovery(moodDelta, ctx)
  const masteryGained = trainWeaponMasteryGain('amluat', ctx)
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

export function executePlayKyBan(
  state: SixArtsHomesteadState,
  payload: HomesteadPayload,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (typeof payload?.movesCount !== 'number' || !Number.isInteger(payload.movesCount) || payload.movesCount < 1) {
    return { ok: false, reason: 'no_moves' }
  }
  const nowMs = ctx.nowMs()
  const spendRes = spendMusicChessActivityEnergy(payload, ctx)
  if (!spendRes.ok) return spendRes
  const steleId =
    typeof payload?.steleId === 'string' && payload.steleId.length > 0 ? payload.steleId : 'tran_lung_ky_cuc'
  state.musicChessPavilion.kyBanNextAvailableAtMs = nowMs + MUSIC_CHESS_COOLDOWN_MS
  if (payload.outcome === 'player_won' && !state.musicChessPavilion.solvedSteleIds.includes(steleId)) {
    state.musicChessPavilion.solvedSteleIds.push(steleId)
  }
  if (typeof payload?.suppressWuXingGain === 'boolean') {
    state.musicChessPavilion.suppressKyBanWuXingGain = payload.suppressWuXingGain
  }
  const baseExp = clampMinigameExp(payload?.expGain)
  const artGain = gainSixArtExp({
    sixArts: state.sixArts,
    artKey: 'ky_nghe',
    baseExp,
    hasDaTaiTalent: resolveHasDaTaiTalent(payload, ctx),
  })
  const moodDelta = clampMinigameMood(payload?.moodRecovery)
  applyMinigameMoodRecovery(moodDelta, ctx)
  let wuXingGained = 0
  const suppressWuXing =
    payload?.suppressWuXingGain === true ||
    payload?.outcome === 'conceded' ||
    state.musicChessPavilion.suppressKyBanWuXingGain === true
  const roll01 = clampRoll01(payload?.wuXingRoll01, nowMs)
  const rolledWuXing = suppressWuXing ? 0 : rollKyBanWuXingGain(roll01)
  const masteryGained = trainWeaponMasteryGain('amkhi', ctx)
  if (rolledWuXing > 0 && ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const wxRes = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'wuXing', delta: applyWuXingDiminishingReturns(rolledWuXing * 0.35, readStats(ctx)?.layer0BaseStats.wuXing ?? 0) },
    })
    if (wxRes.ok && typeof wxRes.data?.before === 'number' && typeof wxRes.data?.after === 'number') {
      wuXingGained = Number((wxRes.data.after - wxRes.data.before).toFixed(4))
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
