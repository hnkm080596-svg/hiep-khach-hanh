// Thin orchestration helper bridging Du Tien Dao homestead upgrades, Main Heart Method Chu Thien gating,
// offline Chu Thien resolution, combatExp kernel wallet delta sync, and storage food/wine consumption.

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import {
  ISLAND_FISH_BY_ID,
  WUXIA_WINE_COOLDOWN_SEC,
  WUXIA_WINE_RECIPES_BY_OUTPUT_ID,
} from '../../data/professions/wineFishSilkCatalog'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import { resolveWineDrinkCooldownRemainingMs } from '../profession/WuXingProfessionSystem'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import { getConsumableMetaById } from '../equipment/InventoryBagCatalog'
import { CHU_THIEN_MEDITATION_CYCLE_SECONDS, DEFAULT_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { utcDayBucket } from '../idle/GameClock'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { MAX_HOMESTEAD_LEVEL, type SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommand, KernelCommandResult } from '../kernel/GameModule'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { evaluateManualWuXingGate } from '../ky-ngo/KyNgoResolutionEngine'
import { computeMasteredSixArtsWuXingBonus } from '../six-arts/SixArtsSystem'
import { FLAT_WUXING_CAP } from '../stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  computeNodeUpgradeCosts,
  getNodeLevel,
  getScrollRootLevel,
  meetsTalentNodeCondition,
} from '../xinfa/TalentGraph'
import { hasRequiredSkillCastsForNodeUpgrade } from '../xinfa/XinfaLearningJobs'
import { isBasicCastSkill, type XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { isPositionInSafeRegion, ZONE_SAFE_REGION_SPECS } from '../../data/world/safeZoneBounds'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { applyConsumableSideEffects } from './SessionConsumableEffects'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent, getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { tryInterceptHerbsAlchemyCommand } from './SessionHerbsAlchemyActions'
import { recordKernelCommandGameplayAction, recordRealGameplayAction } from './SessionSectQuestActions'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'

interface IslandActivityUiCache {
  readonly epoch: number
  readonly spotId: string | null
  readonly animActionKey: string | null
  readonly durationSec: number
  readonly initialElapsedSec: number
  readonly baseNowMs: number | null
  readonly targetWeaponKey?: string
  lastNowMs: number | null
  lastResult: ResolvedIslandActivityMeta | null
}

const islandAnimClipCache = new WeakMap<GameKernel, IslandActivityUiCache>()

function peekHomesteadAnimClipAndNowMs(kernel: GameKernel | undefined): { readonly animActionKey: string | null; readonly nowMs: number | null } {
  if (!kernel?.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) return { animActionKey: null, nowMs: null }
  const peeked = kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'peek_active_anim_clip' })
  if (!peeked.ok || !peeked.data) return { animActionKey: null, nowMs: null }
  const rawClip = peeked.data.animActionKey
  const animActionKey = typeof rawClip === 'string' && rawClip.trim() ? rawClip.trim() : null
  const rawNow = peeked.data.nowMs
  const nowMs = typeof rawNow === 'number' && Number.isFinite(rawNow) && rawNow >= 0 ? Math.trunc(rawNow) : null
  return { animActionKey, nowMs }
}

function peekKernelNowMs(kernel: GameKernel | undefined): number | null {
  return peekHomesteadAnimClipAndNowMs(kernel).nowMs
}

export function isPositionAllowedForSafeRest(
  zoneId: SaveV1SlicesBundle['world']['currentZoneId'],
  position?: { readonly x: number; readonly y: number } | null,
): boolean {
  if (zoneId === DU_TIEN_DAO_ZONE_ID) return true
  const hasSpec = Object.prototype.hasOwnProperty.call(ZONE_SAFE_REGION_SPECS, zoneId)
  if (hasSpec && position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
    return isPositionInSafeRegion(zoneId, position)
  }
  return getResolvedZoneDef(zoneId)?.isSafeZone === true
}

function resolveBaseInsightGainMultiplier(
  slices: SaveV1SlicesBundle,
  kernel?: GameKernel,
): number {
  if (kernel?.hasModule(UNIT_STATS_MODULE_ID)) {
    const assembled = assembleKernelUnitStats(kernel)
    if (Number.isFinite(assembled.insightGainMultiplier) && assembled.insightGainMultiplier > 0) {
      return assembled.insightGainMultiplier
    }
  }
  const wuXing = slices.unitStatsV3?.layer0BaseStats.wuXing ?? 0
  const originPct = getOriginPassiveModifiers(slices.player.originId).chuThienInsightGainPct
  return 1 + 0.005 * Math.max(0, wuXing) + Math.max(0, originPct)
}

function computeOnlineWineChuThienBonusPct(slices: SaveV1SlicesBundle, nowMs: number): number {
  const buffs = slices.professionEconomy?.activeConsumableBuffs
  if (!buffs || buffs.length === 0) return 0
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  let bonus = 0
  for (const buff of buffs) {
    if (safeNow < buff.expiresAtMs && buff.insightBonusMultiplier > 1) {
      bonus += buff.insightBonusMultiplier - 1
    }
  }
  return Number(bonus.toFixed(6))
}

function computeOfflineWineChuThienBonusPct(slices: SaveV1SlicesBundle, nowMs: number | null): number {
  const buffs = slices.professionEconomy?.activeConsumableBuffs
  if (!buffs || buffs.length === 0) return 0
  const baselineMs = Math.max(slices.clock.lastSavedWallMs, slices.clock.lastSettledAtMs)
  const checkNowMs = nowMs !== null && Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : baselineMs
  if (checkNowMs <= baselineMs) {
    return computeOnlineWineChuThienBonusPct(slices, baselineMs)
  }
  const clampedElapsedMs = Math.min(checkNowMs - baselineMs, DEFAULT_MAX_OFFLINE_SECONDS * 1_000)
  if (clampedElapsedMs <= 0) return 0
  const windowEndMs = baselineMs + clampedElapsedMs
  let bonus = 0
  for (const buff of buffs) {
    if (buff.insightBonusMultiplier <= 1 || buff.expiresAtMs <= baselineMs) continue
    const overlapMs = Math.max(0, Math.min(buff.expiresAtMs, windowEndMs) - baselineMs)
    if (overlapMs > 0) {
      bonus += (buff.insightBonusMultiplier - 1) * (overlapMs / clampedElapsedMs)
    }
  }
  return Number(bonus.toFixed(6))
}

export interface ResolvedIslandActivityMeta {
  readonly spotId: string
  readonly animActionKey: string
  readonly progress01: number
  readonly durationSec: number
  readonly targetWeaponKey?: string
}

function resolveFromCachedIslandActivity(
  kernel: GameKernel, cached: IslandActivityUiCache,
): ResolvedIslandActivityMeta | null | undefined {
  if (cached.animActionKey === null || !cached.spotId) return null
  const { animActionKey, nowMs } = peekHomesteadAnimClipAndNowMs(kernel)
  if (!animActionKey) {
    islandAnimClipCache.set(kernel, { epoch: cached.epoch, spotId: null, animActionKey: null, durationSec: 0, initialElapsedSec: 0, baseNowMs: null, lastNowMs: null, lastResult: null })
    return null
  }
  if (nowMs === null || cached.baseNowMs === null || nowMs < cached.baseNowMs) return undefined
  if (nowMs === cached.lastNowMs && cached.lastResult) return cached.lastResult
  const durationSec = Math.max(0.01, cached.durationSec)
  const elapsedSec = Math.max(0, Math.min(durationSec, cached.initialElapsedSec + (nowMs - cached.baseNowMs) * 0.001))
  const progress01 = Math.min(1, Math.max(0, Number((elapsedSec / durationSec).toFixed(4))))
  const next: ResolvedIslandActivityMeta = {
    spotId: cached.spotId, animActionKey, progress01, durationSec: cached.durationSec,
    ...(cached.targetWeaponKey ? { targetWeaponKey: cached.targetWeaponKey } : {}),
  }
  cached.lastNowMs = nowMs; cached.lastResult = next
  return next
}

export function resolveActiveIslandActivityMeta(
  kernel: GameKernel,
  currentZoneId?: string,
): ResolvedIslandActivityMeta | null {
  if (currentZoneId !== undefined && currentZoneId !== DU_TIEN_DAO_ZONE_ID) return null
  if (!kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) return null
  const epoch = kernel.getStateEpoch(); const cached = islandAnimClipCache.get(kernel)
  if (cached && cached.epoch === epoch) {
    const fast = resolveFromCachedIslandActivity(kernel, cached)
    if (fast !== undefined) return fast
  }
  const active = kernel.exportModuleUiContract(SIX_ARTS_HOMESTEAD_MODULE_ID)?.activeIslandActivity as
    | { readonly spotId?: unknown; readonly animActionKey?: unknown; readonly progress01?: unknown; readonly elapsedSec?: unknown; readonly durationSec?: unknown; readonly targetWeaponKey?: unknown }
    | null | undefined
  if (active && typeof active.spotId === 'string' && typeof active.animActionKey === 'string' && active.animActionKey.trim()) {
    const animActionKey = active.animActionKey.trim()
    const durationSec = typeof active.durationSec === 'number' && Number.isFinite(active.durationSec) ? active.durationSec : 2.5
    const progress01 = typeof active.progress01 === 'number' && Number.isFinite(active.progress01) ? active.progress01 : 0
    const initialElapsedSec = typeof active.elapsedSec === 'number' && Number.isFinite(active.elapsedSec) ? active.elapsedSec : progress01 * durationSec
    const targetWeaponKey = typeof active.targetWeaponKey === 'string' && active.targetWeaponKey ? active.targetWeaponKey : undefined
    const result: ResolvedIslandActivityMeta = { spotId: active.spotId, animActionKey, progress01, durationSec, ...(targetWeaponKey ? { targetWeaponKey } : {}) }
    const baseNowMs = peekKernelNowMs(kernel)
    islandAnimClipCache.set(kernel, { epoch, spotId: active.spotId, animActionKey, durationSec, initialElapsedSec, baseNowMs, targetWeaponKey, lastNowMs: baseNowMs, lastResult: result })
    return result
  }
  islandAnimClipCache.set(kernel, { epoch, spotId: null, animActionKey: null, durationSec: 0, initialElapsedSec: 0, baseNowMs: null, lastNowMs: null, lastResult: null })
  return null
}

export interface FindCheapestXinfaNodeOptions {
  readonly unitStats?: Readonly<UnitStatsLayer0State>
  readonly homesteadState?: Readonly<SixArtsHomesteadState>
  readonly bodyWuXingBonus?: number
  readonly availableCombatExp?: number
}

export function findCheapestV3XinfaNodeCost(
  xinfaState: XinfaPersistedState | undefined,
  _activeSectId?: string | null,
  options?: FindCheapestXinfaNodeOptions,
): number {
  if (!xinfaState) return Number.POSITIVE_INFINITY
  const stats = options?.unitStats
  const hs = options?.homesteadState
  const sixArtsScores = hs
    ? {
        cong_tuong: hs.sixArts.cong_tuong.score,
        y_thuat: hs.sixArts.y_thuat.score,
        doc_thuat: hs.sixArts.doc_thuat.score,
        tuu_nghe: hs.sixArts.tuu_nghe.score,
        cam_nghe: hs.sixArts.cam_nghe.score,
        ky_nghe: hs.sixArts.ky_nghe.score,
      }
    : undefined
  const sixArtsWuXing = hs ? computeMasteredSixArtsWuXingBonus(hs.sixArts) : 0
  const permanentLearningWuXing = stats
    ? Math.min(
        FLAT_WUXING_CAP,
        Math.max(0, stats.layer0BaseStats.wuXing + (options?.bodyWuXingBonus ?? 0) + sixArtsWuXing),
      )
    : 0
  const wuXingDiscountRate = Math.min(0.2, 0.001 * permanentLearningWuXing)
  const conditionCtx = stats
    ? {
        layer0BaseStats: stats.layer0BaseStats,
        layer0WeaponMasteries: stats.layer0WeaponMasteries,
        sixArts: sixArtsScores,
      }
    : undefined
  const activeJobKeys = new Set(xinfaState.activeLearningJobs.map((j) => `${j.scrollId}\0${j.nodeId}`))
  const availableCombatExp = options?.availableCombatExp ?? Number.POSITIVE_INFINITY

  let minCost = Number.POSITIVE_INFINITY
  for (const scrollId of xinfaState.ownedScrollIds) {
    const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)
    if (!scroll) continue
    if (stats) {
      const gate = evaluateManualWuXingGate(
        scrollId,
        stats.layer0BaseStats.wuXing,
        stats.layer0BaseStats.fuYuan,
      )
      const bypassOwnedThaiHuyen =
        gate.reason === 'wu_xing_too_high_for_thai_huyen' && xinfaState.ownedScrollIds.includes(scrollId)
      if (!gate.ok && !bypassOwnedThaiHuyen) continue
    }
    const graph = xinfaState.scrollGraphsById[scrollId]
    const rootLevel = getScrollRootLevel(xinfaState, scroll)
    for (const node of scroll.nodes) {
      if (activeJobKeys.has(`${scrollId}\0${node.nodeId}`)) continue
      const curLevel = getNodeLevel(graph, node.nodeId)
      if (curLevel >= node.maxLevel) continue
      if (!node.isRoot && node.maxLevel > 1 && curLevel >= rootLevel) continue
      if (!node.prerequisiteNodeIds.every((pid) => getNodeLevel(graph, pid) >= 1)) continue
      if (conditionCtx && !meetsTalentNodeCondition(node.condition, conditionCtx)) continue
      if (!hasRequiredSkillCastsForNodeUpgrade(xinfaState, node, curLevel)) continue
      const costs = computeNodeUpgradeCosts({
        scrollTier: scroll.tier,
        node,
        targetLevel: curLevel + 1,
        wuXingDiscountRate,
      })
      if (costs.insightCost <= 0) continue
      if (costs.combatExpCost > availableCombatExp) continue
      if (costs.insightCost < minCost) minCost = costs.insightCost
    }
  }
  return minCost
}

function hasUsableMainHeartMethod(
  kernel: GameKernel | undefined,
  slices: SaveV1SlicesBundle,
): boolean {
  if (kernel?.hasModule(XINFA_MODULE_ID)) {
    const xinfaContract = kernel.exportModuleUiContract(XINFA_MODULE_ID)
    return Boolean(xinfaContract?.mainScrollId) && xinfaContract?.missingMainScrollWarning !== true
  }
  const xinfaState = slices.xinfaV3
  if (!xinfaState) return true
  return Boolean(xinfaState.xinfaDeck.mainScrollId)
}

export function resolveOfflineChuThienConfig(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel?: GameKernel
  readonly mingJiOfflineInsightRate?: number
  readonly nowMs?: number
}): {
  readonly baseInsightPerSecondOverride: number | undefined
  readonly cultivationActive: boolean | undefined
  readonly remainderModSeconds: number | undefined
  readonly combinedOfflineInsightMult: number
} {
  const xinfaContract = input.kernel?.hasModule(XINFA_MODULE_ID)
    ? input.kernel.exportModuleUiContract(XINFA_MODULE_ID)
    : undefined
  const xinfaState =
    input.kernel?.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID) ?? input.slices.xinfaV3
  const missingMainScroll =
    (xinfaContract !== undefined &&
      (xinfaContract.missingMainScrollWarning === true || !xinfaContract.mainScrollId)) ||
    (xinfaState !== undefined && !xinfaState.xinfaDeck.mainScrollId)

  const hasMainScroll = !missingMainScroll
  if (!hasMainScroll) {
    return { baseInsightPerSecondOverride: 0, cultivationActive: false, remainderModSeconds: undefined, combinedOfflineInsightMult: 1 }
  }

  const baseInsightPerSecondOverride =
    typeof xinfaContract?.chuThienInsightPerSec === 'number' &&
    Number.isFinite(xinfaContract.chuThienInsightPerSec)
      ? xinfaContract.chuThienInsightPerSec
      : typeof xinfaContract?.totalChuThienPerSec === 'number' &&
          Number.isFinite(xinfaContract.totalChuThienPerSec)
        ? xinfaContract.totalChuThienPerSec
        : undefined
  // Read assembled insightGainMultiplier (1 + 0.005 * wuXing + pctTotals.chuThienInsightGainPct)
  // plus active wine timed chuThienInsightGainPct buff; strictly ZERO mingJiOfflineInsightRate.
  const baseInsightMult = resolveBaseInsightGainMultiplier(input.slices, input.kernel)
  const effectiveNowMs = input.nowMs ?? peekKernelNowMs(input.kernel)
  const wineBonusPct = computeOfflineWineChuThienBonusPct(input.slices, effectiveNowMs)
  const combinedOfflineInsightMult = Number((baseInsightMult + wineBonusPct).toFixed(6))
  const useDuTienDaoCycle =
    input.slices.player.isCultivatingChuThien !== undefined || input.slices.player.characterCreated === true
  const remainderModSeconds = useDuTienDaoCycle ? CHU_THIEN_MEDITATION_CYCLE_SECONDS : undefined
  return {
    baseInsightPerSecondOverride,
    cultivationActive: hasMainScroll,
    remainderModSeconds,
    combinedOfflineInsightMult,
  }
}

export const MAX_ONLINE_CHU_THIEN_SEC_PER_DAY = 14_400

function syncOnlineChuThienDailyBucket(
  player: SaveV1SlicesBundle['player'],
  nowMs: number,
): { readonly usedSec: number; readonly remainingSec: number } {
  const todayBucket = Math.max(0, utcDayBucket(nowMs))
  if (player.onlineChuThienUtcDay !== todayBucket) {
    player.onlineChuThienUtcDay = todayBucket
    player.onlineChuThienSecToday = 0
  }
  const usedSec = Math.max(0, player.onlineChuThienSecToday ?? 0)
  return {
    usedSec,
    remainingSec: Math.max(0, MAX_ONLINE_CHU_THIEN_SEC_PER_DAY - usedSec),
  }
}

export function execToggleChuThienCultivation(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly stopMove?: () => void
  readonly forceDisable?: boolean
  readonly inCombat?: boolean
  readonly isAlive?: boolean
  readonly playerPosition?: { readonly x: number; readonly y: number } | null
  readonly nowMs?: number
}): KernelCommandResult {
  const currentlyActive = input.slices.player.isCultivatingChuThien === true
  if (input.forceDisable || currentlyActive) {
    input.slices.player.isCultivatingChuThien = false
    return { ok: true, data: { isCultivatingChuThien: false, chuThienRemainderSeconds: input.slices.player.chuThienRemainderSeconds } }
  }
  const effectivePos = input.playerPosition === undefined ? input.slices.world.position : input.playerPosition
  if (!isPositionAllowedForSafeRest(input.slices.world.currentZoneId, effectivePos)) return { ok: false, reason: 'must_be_in_safe_zone' }
  if (input.inCombat === true) return { ok: false, reason: 'locked_in_combat' }
  if (input.isAlive === false) return { ok: false, reason: 'player_not_alive' }
  if (!hasUsableMainHeartMethod(input.kernel, input.slices)) return { ok: false, reason: 'missing_main_heart_method' }
  const effectiveNowMs = input.nowMs ?? peekKernelNowMs(input.kernel) ?? 0
  const { remainingSec } = syncOnlineChuThienDailyBucket(input.slices.player, effectiveNowMs)
  if (remainingSec <= 0) return { ok: false, reason: 'daily_online_chu_thien_cap_reached' }
  input.stopMove?.()
  if (resolveActiveIslandActivityMeta(input.kernel, input.slices.world.currentZoneId)) {
    input.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'cancel_island_activity' })
  }
  input.slices.player.isCultivatingChuThien = true
  return { ok: true, data: { isCultivatingChuThien: true, chuThienRemainderSeconds: input.slices.player.chuThienRemainderSeconds } }
}

export function stepChuThienMeditation1Hz(input: {
  readonly slices: SaveV1SlicesBundle; readonly kernel: GameKernel; readonly sectRegistry: MartialSectRegistry
  readonly combatSnapshot: Pick<WorldCombatStateSnapshot, 'isInCombat' | 'player'> & { readonly snapshotTimestampMs?: number }
}): { readonly insightCredited: boolean; readonly cleared: boolean; readonly dailyCapReached?: boolean } {
  if (input.slices.player.isCultivatingChuThien !== true) return { insightCredited: false, cleared: false }
  const xinfaContract = input.kernel.hasModule(XINFA_MODULE_ID) ? (input.kernel.exportModuleUiContract(XINFA_MODULE_ID) ?? null) : null
  const missingMainHeart =
    (xinfaContract !== null && (xinfaContract.missingMainScrollWarning === true || !xinfaContract.mainScrollId)) ||
    (xinfaContract === null && Boolean(input.slices.xinfaV3 && !input.slices.xinfaV3.xinfaDeck.mainScrollId))
  const hasActiveSpot = Boolean(resolveActiveIslandActivityMeta(input.kernel, input.slices.world.currentZoneId))
  const playerPos =
    Number.isFinite(input.combatSnapshot.player.x) && Number.isFinite(input.combatSnapshot.player.y)
      ? { x: input.combatSnapshot.player.x, y: input.combatSnapshot.player.y }
      : input.slices.world.position
  const mustStop =
    missingMainHeart ||
    !isPositionAllowedForSafeRest(input.slices.world.currentZoneId, playerPos) ||
    input.combatSnapshot.player.isMoving ||
    input.combatSnapshot.isInCombat ||
    !input.combatSnapshot.player.alive ||
    hasActiveSpot
  if (mustStop) {
    input.slices.player.isCultivatingChuThien = false
    return { insightCredited: false, cleared: true }
  }

  const nowMs = input.combatSnapshot.snapshotTimestampMs ?? peekKernelNowMs(input.kernel) ?? 0
  const dailyProgress = syncOnlineChuThienDailyBucket(input.slices.player, nowMs)
  if (dailyProgress.remainingSec <= 0) {
    input.slices.player.isCultivatingChuThien = false
    return { insightCredited: false, cleared: true, dailyCapReached: true }
  }
  input.slices.player.onlineChuThienSecToday = Number((dailyProgress.usedSec + 1).toFixed(3))

  const prevRem = Math.max(0, input.slices.player.chuThienRemainderSeconds ?? 0)
  input.slices.player.chuThienRemainderSeconds = Number(
    ((prevRem + 1) % CHU_THIEN_MEDITATION_CYCLE_SECONDS).toFixed(3),
  )

  const activeRate =
    typeof xinfaContract?.chuThienInsightPerSec === 'number' &&
    Number.isFinite(xinfaContract.chuThienInsightPerSec)
      ? xinfaContract.chuThienInsightPerSec
      : typeof xinfaContract?.totalChuThienPerSec === 'number' &&
          Number.isFinite(xinfaContract.totalChuThienPerSec)
        ? xinfaContract.totalChuThienPerSec
        : Math.max(0, input.slices.player.insightPerSecondBase)

  const { progression } = ensureM2SlicesPresent(input.slices)
  const sect = ensureSectSlicePresent(input.slices)
  const baseInsightMult = resolveBaseInsightGainMultiplier(input.slices, input.kernel)
  const wineBonusPct = computeOnlineWineChuThienBonusPct(input.slices, nowMs)
  const totalInsightMult = Math.max(0, baseInsightMult + wineBonusPct)
  const gauge = evaluateActiveSectCombatGauge(sect, progression, input.sectRegistry)
  const sectMult = gauge.blocksAlcoholConsumables && sect.satKhi > 0 ? 0.5 : 1
  const delta = Number((activeRate * totalInsightMult * sectMult).toFixed(4))

  if (delta > 0) {
    const prevFloor = Math.floor(input.slices.player.insightCurrent)
    input.slices.player.insightCurrent = Number((input.slices.player.insightCurrent + delta).toFixed(4))
    input.slices.player.totalInsightGained = Number((input.slices.player.totalInsightGained + delta).toFixed(4))
    const floorDelta = Math.floor(input.slices.player.insightCurrent) - prevFloor
    if (floorDelta > 0 && input.kernel.hasModule(UNIT_STATS_MODULE_ID)) {
      input.kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'credit_insight',
        payload: { amount: floorDelta, countTowardTotal: true },
      })
    }
  }
  return { insightCredited: delta > 0, cleared: false }
}

export function execUpgradeDuTienDaoHomestead(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
}): KernelCommandResult {
  const homesteadState = input.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  if (!homesteadState) return { ok: false, reason: 'homestead_module_unavailable' }
  if (homesteadState.homesteadLevel >= MAX_HOMESTEAD_LEVEL) {
    return { ok: false, reason: 'homestead_max_level' }
  }

  const { equipment } = ensureM2SlicesPresent(input.slices)
  const eqSilver = Math.max(0, Math.round(equipment.silver))
  const unitStats = input.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  if (unitStats && eqSilver !== unitStats.silverBalance) {
    input.kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'sync_progress',
      payload: { silverBalance: eqSilver },
    })
  }
  const res = input.kernel.dispatchCommand({
    moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
    action: 'upgrade_homestead',
  })
  if (res.ok) {
    const afterStats = input.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    if (afterStats) {
      equipment.silver = Math.max(0, Math.round(afterStats.silverBalance))
    }
  }
  return res
}

function resolveConsumablePayload(rawPayload: Readonly<Record<string, unknown>>): string | null {
  const raw = rawPayload.itemId
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

function isMeatMeta(meta: NonNullable<ReturnType<typeof getConsumableMetaById>>): boolean {
  if (ISLAND_FISH_BY_ID.has(meta.id)) return true
  return 'isMeat' in meta && (meta as { readonly isMeat?: boolean }).isMeat === true
}

function buildConsumePayload(
  rawPayload: Readonly<Record<string, unknown>>,
  meta: ReturnType<typeof getConsumableMetaById>,
  blocksAlcoholBySect: boolean,
  blocksMeatBySect: boolean,
): Record<string, unknown> {
  if (meta) {
    const payload: Record<string, unknown> = {
      itemId: meta.id,
      isAlcohol: Boolean(meta.isAlcohol),
      blocksAlcohol: blocksAlcoholBySect,
      isMeat: isMeatMeta(meta),
      blocksMeat: blocksMeatBySect,
      moodRecovery: meta.moodRecovery ?? 10,
    }
    if (meta.permanentStatKey) payload.permanentStatKey = meta.permanentStatKey
    if (meta.permanentStatDelta) payload.permanentStatDelta = meta.permanentStatDelta
    return payload
  }
  const statKey = rawPayload.permanentStatKey
  const statDelta = rawPayload.permanentStatDelta
  const moodRecovery = rawPayload.moodRecovery ?? 10
  const payload: Record<string, unknown> = {
    ...rawPayload,
    isAlcohol: Boolean(rawPayload.isAlcohol),
    blocksAlcohol: Boolean(rawPayload.blocksAlcohol) || blocksAlcoholBySect,
    isMeat: Boolean(rawPayload.isMeat),
    blocksMeat: Boolean(rawPayload.blocksMeat) || blocksMeatBySect,
    moodRecovery,
  }
  if (statKey) payload.permanentStatKey = statKey
  else delete payload.permanentStatKey
  if (statDelta) payload.permanentStatDelta = statDelta
  else delete payload.permanentStatDelta
  return payload
}

function validateConsumableUsage(input: {
  readonly consumableKey: string
  readonly meta: ReturnType<typeof getConsumableMetaById>
  readonly ownedQty: number
  readonly inCombat: boolean
  readonly blocksAlcohol: boolean
  readonly blocksMeat: boolean
  readonly economy: ProfessionEconomySlice | undefined
  readonly nowMs: number
}): KernelCommandResult | null {
  const { consumableKey, meta, ownedQty, inCombat, blocksAlcohol, blocksMeat, economy, nowMs } = input
  if (!meta || !meta.canConsume) return { ok: false, reason: 'item_not_consumable' }
  if (ownedQty < 1) return { ok: false, reason: 'insufficient_materials' }
  if (inCombat && meta.usableInCombat === false) return { ok: false, reason: 'locked_in_combat' }
  const isAlcohol = Boolean(meta.isAlcohol)
  if (isAlcohol && blocksAlcohol) return { ok: false, reason: 'sect_precept_blocks_alcohol' }
  if (isMeatMeta(meta) && blocksMeat) return { ok: false, reason: 'sect_precept_blocks_meat' }
  const wineRecipe = WUXIA_WINE_RECIPES_BY_OUTPUT_ID.get(consumableKey)
  const cooldownSec = wineRecipe?.cooldownSec ?? (isAlcohol ? (meta.cooldownSec ?? WUXIA_WINE_COOLDOWN_SEC) : 0)
  if (!isAlcohol || cooldownSec <= 0) return null
  const remainingMs = resolveWineDrinkCooldownRemainingMs(economy, nowMs, cooldownSec)
  if (remainingMs <= 0) return null
  return {
    ok: false,
    reason: 'consumable_on_cooldown',
    data: { cooldownRemainingSec: Math.ceil(remainingMs / 1_000) },
  }
}

function execConsumeFoodWineCommand(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly command: KernelCommand
  readonly nowMs: number
  readonly inCombat?: boolean
}): KernelCommandResult {
  const rawPayload = input.command.payload ?? {}
  const consumableKey = resolveConsumablePayload(rawPayload)
  const { progression, equipment } = ensureM2SlicesPresent(input.slices)
  const sect = ensureSectSlicePresent(input.slices)
  const gauge = evaluateActiveSectCombatGauge(sect, progression, input.sectRegistry)
  const meta = consumableKey ? getConsumableMetaById(consumableKey) : null
  const inCombat = input.inCombat === true || rawPayload.inCombat === true

  if (consumableKey) {
    const blocked = validateConsumableUsage({
      consumableKey,
      meta,
      ownedQty: equipment.materials[consumableKey] ?? 0,
      inCombat,
      blocksAlcohol: gauge.blocksAlcoholConsumables,
      blocksMeat: gauge.blocksMeatConsumables === true,
      economy: input.slices.professionEconomy,
      nowMs: input.nowMs,
    })
    if (blocked) return blocked
  } else if (rawPayload.allowRawTestDish !== true) {
    return { ok: false, reason: 'item_not_consumable' }
  }

  const res = input.kernel.dispatchCommand({
    ...input.command,
    payload: buildConsumePayload(rawPayload, meta, gauge.blocksAlcoholConsumables, gauge.blocksMeatConsumables === true),
  })
  if (res.ok && consumableKey) {
    applyConsumableSideEffects(input.slices, consumableKey, input.nowMs)
  }
  return res
}

/** Gifts an owned bag material/consumable item to a standing world NPC at 0 Cultivation Spirit cost. */
function execGiftNpcCommand(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly command: KernelCommand
}): KernelCommandResult {
  const giftKey = resolveConsumablePayload(input.command.payload ?? {})
  if (!giftKey) {
    return input.kernel.dispatchCommand(input.command)
  }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  if ((equipment.materials[giftKey] ?? 0) < 1) {
    return { ok: false, reason: 'insufficient_gift_item' }
  }
  const res = input.kernel.dispatchCommand(input.command)
  if (res.ok) {
    equipment.materials[giftKey] = Math.max(0, (equipment.materials[giftKey] ?? 0) - 1)
  }
  return res
}

/** Routes homestead food/wine consumption, NPC item gifting, and combatExp kernel delta sync. */
export function execInterceptedKernelCommand(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly command: KernelCommand
  readonly nowMs: number
  readonly inCombat?: boolean
}): KernelCommandResult {
  const { command } = input
  const beforeCombatExp =
    input.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.combatExp ?? 0
  let res: KernelCommandResult
  if (command.moduleId === SIX_ARTS_HOMESTEAD_MODULE_ID && command.action === 'consume_food_wine') {
    res = execConsumeFoodWineCommand(input)
  } else if (command.moduleId === 'duong_thanh_v3' && command.action === 'gift_npc') {
    res = execGiftNpcCommand(input)
  } else {
    res = input.kernel.dispatchCommand(command)
  }
  const afterCombatExp =
    input.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.combatExp ?? 0
  const combatExpDelta = afterCombatExp - beforeCombatExp
  if (combatExpDelta !== 0) {
    input.slices.player.combatExp = Math.max(
      0,
      Number((input.slices.player.combatExp + combatExpDelta).toFixed(4)),
    )
  }
  return res
}

const CONTEXT_SYNC_MODULE_IDS = new Set([
  XINFA_MODULE_ID,
  'duong_thanh_v3',
  'equipment_v3',
  UNIT_STATS_MODULE_ID,
  BODY_MERIDIANS_MODULE_ID,
  SIX_ARTS_HOMESTEAD_MODULE_ID,
  MING_JI_MODULE_ID,
])

function syncKernelInsightDelta(
  slices: SaveV1SlicesBundle,
  beforeStats: UnitStatsLayer0State | undefined,
  afterStats: UnitStatsLayer0State | undefined,
): void {
  if (!afterStats) return
  const beforeInsight = beforeStats?.insightCurrent ?? 0
  const beforeTotal = beforeStats?.totalInsightGained ?? 0
  const delta = afterStats.insightCurrent - beforeInsight
  if (delta !== 0) {
    slices.player.insightCurrent = Math.max(0, Number((slices.player.insightCurrent + delta).toFixed(4)))
  }
  if (afterStats.totalInsightGained > beforeTotal) {
    slices.player.totalInsightGained = Math.max(slices.player.totalInsightGained, afterStats.totalInsightGained)
  }
}

const ISLAND_ACTIVITY_STANDUP_ACTIONS = new Set([
  'start_island_activity', 'complete_garden_match2', 'complete_mining_match3', 'craft_alchemy_poison',
  'brew_island_wine', 'play_cam_dai', 'play_ky_ban', 'play_music_chess', 'catch_island_fish', 'complete_six_art_craft',
])

const PROLOGUE_HOMESTEAD_COMPLETION_ACTIONS = new Set([
  ...ISLAND_ACTIVITY_STANDUP_ACTIONS,
  'plant_herb', 'harvest_herb',
])

export function execSessionKernelCommand(input: {
  readonly kernel: GameKernel; readonly slices: SaveV1SlicesBundle; readonly sectRegistry: MartialSectRegistry
  readonly combatRuntime: WorldCombatRuntime; readonly command: KernelCommand
  readonly nowMs: number; readonly inCombat: boolean; readonly rng: () => number
}): { readonly res: KernelCommandResult; readonly needContextSync: boolean; readonly syncPassives: boolean } {
  const { kernel, slices, sectRegistry, combatRuntime, command, nowMs, inCombat, rng } = input
  const beforeStats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const effectiveCommand: KernelCommand =
    command.moduleId === SIX_ARTS_HOMESTEAD_MODULE_ID && command.action === 'complete_pve_convoy'
      ? { ...command, payload: { ...command.payload, silverLedger: ensureM4SlicesPresent(slices, nowMs).professionEconomy.silverLedger } }
      : command
  const herbsRes = tryInterceptHerbsAlchemyCommand({
    kernel, slices, combatRuntime, inCombat, nowMs, rng,
    onPlotHarvested: () => recordRealGameplayAction({ slices, kernel, event: 'herb_harvested', nowMs, rng }),
    onAlchemyPoisonCrafted: () => recordRealGameplayAction({ slices, kernel, event: 'alchemy_poison_crafted', nowMs, rng }),
  }, effectiveCommand)
  const res = herbsRes ?? execInterceptedKernelCommand({ kernel, slices, sectRegistry, command: effectiveCommand, nowMs, inCombat })
  if (res.ok) {
    if (effectiveCommand.moduleId === SIX_ARTS_HOMESTEAD_MODULE_ID && ISLAND_ACTIVITY_STANDUP_ACTIONS.has(effectiveCommand.action)) {
      slices.player.isCultivatingChuThien = false
      combatRuntime.dispatchCommand({ kind: 'toggle_rest', active: false }, slices.player, slices.world, slices.combat, nowMs)
    }
    if (effectiveCommand.moduleId === SIX_ARTS_HOMESTEAD_MODULE_ID && PROLOGUE_HOMESTEAD_COMPLETION_ACTIONS.has(effectiveCommand.action)) {
      kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'mark_homestead_activity_done' })
      if (slices.sixArtsHomestead) slices.sixArtsHomestead.hasCompletedHomesteadActivity = true
    }
    recordKernelCommandGameplayAction({ slices, kernel, moduleId: effectiveCommand.moduleId, action: effectiveCommand.action, payload: effectiveCommand.payload, nowMs, rng })
  }
  const afterStats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  syncKernelInsightDelta(slices, beforeStats, afterStats)
  const needContextSync = CONTEXT_SYNC_MODULE_IDS.has(command.moduleId) || Boolean(beforeStats && afterStats && afterStats.silverBalance !== beforeStats.silverBalance)
  const syncPassives = res.ok && (command.moduleId === XINFA_MODULE_ID || command.moduleId === 'duong_thanh_v3')
  return { res, needContextSync, syncPassives }
}

export function handleSessionSkillCastTelemetry(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly skillId: string
  readonly inCombat?: boolean
  readonly onBasicLeveledUp: () => void
}): void {
  if (input.inCombat !== true) return
  const res = input.kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'record_skill_cast', payload: { skillId: input.skillId } })
  if (!res.ok || !res.data || typeof res.data.casts !== 'number' || !input.slices.xinfaV3) return
  const castMap = (input.slices.xinfaV3.skillCastCountsById ??= {})
  castMap[input.skillId] = res.data.casts
  if (isBasicCastSkill(input.skillId)) {
    const basicMap = (input.slices.xinfaV3.basicSkillCastCountsById ??= {})
    basicMap[input.skillId] = res.data.casts
    if (res.data.leveledUp === true) input.onBasicLeveledUp()
  }
}
