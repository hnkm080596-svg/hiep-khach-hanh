// Extracted homestead, training drill, Six Arts, and Xinfa notification/callout/SFX feedback helpers.

import { getActivePinia } from 'pinia'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { formatStatNumber } from '@/components/progression/characterProgressionHelpers'
import type { CauCaFishingGrade } from '@/core/homestead/CauCaFishingEngine'
import type { DuTienDaoActivityOutcome } from '@/core/homestead/DuTienDaoActivityRuntime'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '@/core/homestead/SixArtsHomesteadModule'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import type { KernelCommandResult } from '@/core/kernel/GameModule'
import type { SessionCoordinator, SessionUiFeedbackEvent } from '@/core/orchestration/SessionCoordinator'
import { resolveSkillDisplayNameKey } from '@/core/xinfa/XinfaContracts'
import { ISLAND_FISH_BY_ID } from '@/data/professions/wineFishSilkCatalog'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { playKyNgoUiSfx, type KyNgoSfxId } from '@/components/world/ky-ngo/kyNgoSfxCatalog'

function resolveHomesteadDrillSfx(spotId: string): KyNgoSfxId {
  const s = spotId.toLowerCase()
  if (s.includes('forge') || s.includes('ren') || s.includes('smith')) return 'q_blacksmith_01'
  if (s.includes('meditat') || s.includes('toa_thien') || s.includes('study') || s.includes('thu')) return 'ui_meridian_pulse'
  if (s.includes('martial') || s.includes('vo') || s.includes('wooden') || s.includes('coc')) return 'sfx_fist_strike'
  return 'uise_common_reward01'
}

function resolveCraftProfessionSfx(actionKind: string, prof: string): KyNgoSfxId {
  if (actionKind === 'brew_island_wine' || prof === 'tuu_nghe') return 'Drink01'
  if (prof === 'doc_thuat') return 'bmse_collectpoison01'
  if (prof === 'nau_an' || prof === 'tra_dao') return 'Cooking01'
  if (prof === 'det_lua' || prof === 'may_va') return 'bmse_collectcloth01'
  return 'uise_party_craftpotion01'
}
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import type { OverworldFishingCatchInfo } from './homestead/OverworldFishingHud.vue'
import type { HomesteadPanelAction, HomesteadStationAction } from './useWorldHomesteadController'

export type HomesteadTranslateFn = (key: string, params?: Record<string, string | number>) => string | null

const DEFAULT_STAT_LABELS: Readonly<Record<string, string>> = {
  tiLi: 'Tý Lực',
  shenFa: 'Thân Pháp',
  genGu: 'Căn Cốt',
  neiLi: 'Nội Lực',
  zhiJue: 'Trực Giác',
  jingJue: 'Cảnh Giác',
  wuXing: 'Ngộ Tính',
  fuYuan: 'Phúc Duyên',
}

const DEFAULT_WEAPON_LABELS: Readonly<Record<string, string>> = {
  kiem: 'Kiếm Pháp',
  dao: 'Đao Pháp',
  con: 'Côn Pháp',
  quyen: 'Quyền Cước',
  amkhi: 'Ám Khí',
  amluat: 'Cầm Binh',
}

const DEFAULT_SIX_ART_LABELS: Readonly<Record<string, string>> = {
  cong_tuong: 'Công Tượng',
  cam_nghe: 'Cầm Nghệ',
  ky_nghe: 'Kỳ Nghệ',
  y_thuat: 'Y Thuật',
  doc_thuat: 'Độc Thuật',
  tuu_nghe: 'Tửu Nghệ',
}

function tr(
  translate: HomesteadTranslateFn | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  const localized = translate?.(key, params)
  if (typeof localized === 'string' && localized.length > 0 && localized !== key) return localized
  if (!params) return fallback
  return Object.entries(params).reduce((acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)), fallback)
}

function emitLootLog(text: string): void {
  if (!text || !getActivePinia()) return
  useUiNotificationStore().pushChatEntry({ channel: 'loot', text, tone: 'success' })
}

function emitSystemLog(text: string, tone: 'info' | 'warning' = 'warning'): void {
  if (!text || !getActivePinia()) return
  useUiNotificationStore().pushChatEntry({ channel: 'system', text, tone })
}

function emitCallouts(coordinator: SessionCoordinator, lines: readonly string[]): void {
  for (const line of lines.slice(0, 4)) {
    if (line.trim()) coordinator.combatRuntime?.pushActivityCallout(line)
  }
}

function resolveMaterialName(translate: HomesteadTranslateFn | undefined, itemId: string): string {
  const matFallback = itemId.replaceAll('_', ' ')
  const viaMat = translate?.(`materials.${itemId}`)
  if (viaMat && viaMat !== `materials.${itemId}`) return viaMat
  const viaConsumable = translate?.(`items.consumables.${itemId}.name`)
  if (viaConsumable && viaConsumable !== `items.consumables.${itemId}.name`) return viaConsumable
  const fish = ISLAND_FISH_BY_ID.get(itemId)
  if (fish) return tr(translate, fish.nameKey, matFallback)
  return matFallback
}

function collectStatAndMasteryGains(
  outcome: DuTienDaoActivityOutcome,
  translate: HomesteadTranslateFn | undefined,
): string[] {
  const parts: string[] = []
  for (const [key, raw] of Object.entries(outcome.appliedStatGains ?? {})) {
    if (typeof raw !== 'number' || raw <= 0) continue
    const label = tr(translate, `v3.stats.${key}`, DEFAULT_STAT_LABELS[key] ?? key)
    parts.push(`+${formatStatNumber(raw)} ${label}`)
  }
  for (const [wepKey, raw] of Object.entries(outcome.appliedWeaponMasteryGains ?? {})) {
    if (typeof raw !== 'number' || raw <= 0) continue
    const label = tr(translate, `v3.weapons.${wepKey}`, DEFAULT_WEAPON_LABELS[wepKey] ?? wepKey)
    parts.push(`+${formatStatNumber(raw)} ${label}`)
  }
  return parts
}

export function emitIslandActivityOutcomeFeedback(input: {
  readonly coordinator: SessionCoordinator
  readonly outcome: DuTienDaoActivityOutcome
  readonly audioMuted: boolean
  readonly translate?: HomesteadTranslateFn
}): void {
  const { coordinator, outcome, audioMuted, translate } = input
  const spotLabel = tr(translate, `homestead.spots.${outcome.spotId}`, outcome.spotId)
  if (outcome.status === 'completed' && outcome.ok) {
    const gains = collectStatAndMasteryGains(outcome, translate)
    const costs: string[] = []
    if ((outcome.debitedAmount ?? 0) > 0) {
      const poolName = outcome.debitedPoolKey === 'activityEnergy'
        ? tr(translate, 'v3.pools.activityEnergy', 'Hoạt Lực')
        : tr(translate, 'v3.pools.cultivationSpirit', 'Tinh Lực')
      costs.push(`-${formatStatNumber(outcome.debitedAmount!)} ${poolName}`)
    }
    if ((outcome.moodCost ?? 0) > 0) {
      costs.push(`-${formatStatNumber(outcome.moodCost!)} ${tr(translate, 'v3.duongThanh.mood', 'Tâm Trạng')}`)
    }
    const summary = gains.length > 0 ? gains.join(', ') : tr(translate, 'homestead.drillCompletedShort', 'Hoàn tất rèn luyện')
    const suffix = costs.length > 0 ? ` (${costs.join(' · ')})` : ''
    emitLootLog(`${spotLabel}: ${summary}${suffix}`)
    emitCallouts(coordinator, gains.length > 0 ? gains : [spotLabel])
    playKyNgoUiSfx(resolveHomesteadDrillSfx(outcome.spotId), audioMuted)
    return
  }
  if (outcome.status === 'cancelled') {
    emitSystemLog(tr(translate, 'homestead.drillCancelledLog', `Đã hủy ${spotLabel} (0 mất khí lực).`, { spot: spotLabel }), 'info')
    return
  }
  const reasonText = tr(translate, `homestead.errors.${outcome.reason ?? 'blocked'}`, outcome.reason ?? 'blocked')
  emitSystemLog(tr(translate, 'homestead.outcomeFailed', `Không thể hoàn tất ${spotLabel}: ${reasonText}.`, { spot: spotLabel, reason: reasonText }), 'warning')
}

function formatRewardMap(
  rewards: Readonly<Record<string, number>> | undefined,
  translate: HomesteadTranslateFn | undefined,
): string[] {
  const list: string[] = []
  for (const [id, qty] of Object.entries(rewards ?? {})) {
    if (typeof qty !== 'number' || qty <= 0) continue
    list.push(`+${qty} ${resolveMaterialName(translate, id)}`)
  }
  return list
}

function emitMusicFeedback(data: Readonly<Record<string, unknown>> | undefined, coordinator: SessionCoordinator, audioMuted: boolean, translate?: HomesteadTranslateFn): void {
  const exp = typeof data?.sixArtExpGained === 'number' ? data.sixArtExpGained : 0
  const mood = typeof data?.moodDelta === 'number' ? data.moodDelta : 0
  const artName = tr(translate, 'homestead.sixArtsNames.cam_nghe', 'Cầm Nghệ')
  const parts = [exp > 0 ? `+${exp} EXP ${artName}` : '', mood > 0 ? `+${mood} ${tr(translate, 'v3.duongThanh.mood', 'Tâm Trạng')}` : ''].filter(Boolean)
  if (parts.length === 0) return
  emitLootLog(`${tr(translate, 'homestead.spots.art_cam_nghe', 'Cầm Đài')}: ${parts.join(', ')}`)
  emitCallouts(coordinator, exp > 0 ? [`+${exp} EXP ${artName}`] : parts)
  playKyNgoUiSfx('sfx_guqin_wave', audioMuted)
}

function emitChessFeedback(data: Readonly<Record<string, unknown>> | undefined, coordinator: SessionCoordinator, audioMuted: boolean, translate?: HomesteadTranslateFn): void {
  const exp = typeof data?.sixArtExpGained === 'number' ? data.sixArtExpGained : 0
  const wx = typeof data?.wuXingGained === 'number' ? data.wuXingGained : 0
  const mood = typeof data?.moodDelta === 'number' ? data.moodDelta : 0
  const artName = tr(translate, 'homestead.sixArtsNames.ky_nghe', 'Kỳ Nghệ')
  const wxName = tr(translate, 'v3.stats.wuXing', 'Ngộ Tính')
  const parts = [
    exp > 0 ? `+${exp} EXP ${artName}` : '',
    `+${formatStatNumber(wx)} ${wxName}`,
    mood > 0 ? `+${mood} ${tr(translate, 'v3.duongThanh.mood', 'Tâm Trạng')}` : '',
  ].filter(Boolean)
  emitLootLog(`${tr(translate, 'homestead.spots.art_ky_nghe', 'Kỳ Bàn')}: ${parts.join(', ')}`)
  emitCallouts(coordinator, [exp > 0 ? `+${exp} EXP ${artName}` : '', wx > 0 ? `+${formatStatNumber(wx)} ${wxName}` : ''].filter(Boolean))
  playKyNgoUiSfx('ui_weiqi_stone', audioMuted)
}

function emitCraftBrewFeedback(actionKind: string, data: Readonly<Record<string, unknown>> | undefined, coordinator: SessionCoordinator, audioMuted: boolean, translate?: HomesteadTranslateFn): void {
  const outId = typeof data?.outputItemId === 'string' ? data.outputItemId : ''
  const qty = typeof data?.outputQty === 'number' ? data.outputQty : 1
  const exp = typeof data?.expGained === 'number' ? data.expGained : 0
  const defaultProf = actionKind === 'brew_island_wine' ? 'tuu_nghe' : 'y_thuat'
  const prof = typeof data?.profession === 'string' ? data.profession : defaultProf
  const profLabel = tr(translate, `homestead.sixArtsNames.${prof}`, DEFAULT_SIX_ART_LABELS[prof] ?? prof)
  const parts = [outId ? `+${qty} ${resolveMaterialName(translate, outId)}` : '', exp > 0 ? `+${exp} EXP ${profLabel}` : ''].filter(Boolean)
  if (parts.length === 0) return
  emitLootLog(`${profLabel}: ${parts.join(', ')}`)
  emitCallouts(coordinator, parts)
  playKyNgoUiSfx(resolveCraftProfessionSfx(actionKind, prof), audioMuted)
}

function emitFishOrConsumeFeedback(action: HomesteadPanelAction, data: Readonly<Record<string, unknown>> | undefined, coordinator: SessionCoordinator, audioMuted: boolean, translate?: HomesteadTranslateFn): void {
  if (action.kind === 'catch_island_fish') {
    const fishId = typeof data?.fishId === 'string' ? data.fishId : ''
    const qty = typeof data?.qty === 'number' ? data.qty : 1
    if (!fishId) return
    const bonusId = typeof data?.bonusMaterialId === 'string' && data.bonusMaterialId ? data.bonusMaterialId : null
    const parts = [`+${qty} ${resolveMaterialName(translate, fishId)}`, bonusId ? `+1 ${resolveMaterialName(translate, bonusId)}` : ''].filter(Boolean)
    emitLootLog(`${tr(translate, 'homestead.spots.art_cau_ca', 'Câu Cá')}: ${parts.join(', ')}`)
    emitCallouts(coordinator, parts)
    playKyNgoUiSfx('ui_fishing_splash', audioMuted)
    return
  }
  if (action.kind === 'sell_island_fish') {
    const silver = typeof data?.silverGained === 'number' ? data.silverGained : 0
    const pending = Number(data?.silverEscrowed ?? 0)
    const released = Number(data?.escrowReleased ?? 0)
    const text = tr(translate, 'offers.silverReceipt', '+{credited} / {pending} / +{released}', { credited: silver, pending, released })
    emitLootLog(`${tr(translate, 'homestead.spots.art_cau_ca', 'Câu Cá')}: ${text}`)
    emitCallouts(coordinator, [text])
    playKyNgoUiSfx('ui_coin_pouch', audioMuted)
    return
  }
  if (action.kind === 'consume_food_wine') {
    emitConsumeFoodWineFeedback(action.itemId, data, coordinator, audioMuted, translate)
  }
}

function emitConsumeFoodWineFeedback(
  itemId: string,
  data: Readonly<Record<string, unknown>> | undefined,
  coordinator: SessionCoordinator,
  audioMuted: boolean,
  translate?: HomesteadTranslateFn,
): void {
  const applied = typeof data?.permanentApplied === 'number' ? data.permanentApplied : 0
  const statKey = typeof data?.statKey === 'string' ? data.statKey : ''
  const mood = typeof data?.moodDelta === 'number' ? data.moodDelta : 0
  const hp = typeof data?.hpRestored === 'number' ? Math.round(data.hpRestored) : 0
  const mp = typeof data?.mpRestored === 'number' ? Math.round(data.mpRestored) : 0
  const parts = [
    applied > 0 && statKey ? `+${formatStatNumber(applied)} ${tr(translate, `v3.stats.${statKey}`, DEFAULT_STAT_LABELS[statKey] ?? statKey)}` : '',
    mood > 0 ? `+${mood} ${tr(translate, 'v3.duongThanh.mood', 'Tâm Trạng')}` : '',
    hp > 0 ? `+${hp} HP` : '',
    mp > 0 ? `+${mp} ${tr(translate, 'hud.mpShort', 'Nội Lực')}` : '',
  ].filter(Boolean)
  const itemLabel = resolveMaterialName(translate, itemId)
  emitLootLog(parts.length > 0 ? `${itemLabel}: ${parts.join(', ')}` : itemLabel)
  emitCallouts(coordinator, parts.length > 0 ? parts : [itemLabel])
  const isDrink = /wine|tuu|tra|tea|ruou/i.test(itemId)
  playKyNgoUiSfx(isDrink ? 'Drink01' : 'ui_consume_elixir', audioMuted)
}

export function emitHomesteadActionSuccessFeedback(input: {
  readonly coordinator: SessionCoordinator
  readonly action: HomesteadPanelAction
  readonly data: Readonly<Record<string, unknown>> | undefined
  readonly audioMuted: boolean
  readonly translate?: HomesteadTranslateFn
}): void {
  const { coordinator, action, data, audioMuted, translate } = input
  if (action.kind === 'play_music') {
    emitMusicFeedback(data, coordinator, audioMuted, translate)
  } else if (action.kind === 'solve_chess') {
    emitChessFeedback(data, coordinator, audioMuted, translate)
  } else if (action.kind === 'craft_alchemy_poison' || action.kind === 'brew_island_wine') {
    emitCraftBrewFeedback(action.kind, data, coordinator, audioMuted, translate)
  } else if (action.kind === 'complete_garden_match2' || action.kind === 'complete_mining_match3' || action.kind === 'complete_farm_harvest') {
    const spotKey = action.kind === 'complete_garden_match2' ? 'art_trong_duoc' : action.kind === 'complete_farm_harvest' ? 'art_canh_nong' : 'art_khai_khoang'
    const fallback = action.kind === 'complete_garden_match2' ? 'Vườn Dược' : action.kind === 'complete_farm_harvest' ? 'Điền Trang' : 'Khai Khoáng'
    const spotLabel = tr(translate, `homestead.spots.${spotKey}`, fallback)
    const parts = formatRewardMap(data?.rewards as Readonly<Record<string, number>> | undefined, translate)
    if (parts.length > 0) {
      emitLootLog(`${spotLabel}: ${parts.join(', ')}`)
      emitCallouts(coordinator, parts.slice(0, 2))
      playKyNgoUiSfx(action.kind === 'complete_mining_match3' ? 'bmse_collectore01' : 'bmse_collectherb01', audioMuted)
    }
  } else {
    emitFishOrConsumeFeedback(action, data, coordinator, audioMuted, translate)
  }
}

function handleSingleUiFeedbackEvent(
  coordinator: SessionCoordinator,
  evt: SessionUiFeedbackEvent,
  audioMuted: boolean,
  translate: HomesteadTranslateFn | undefined,
): void {
  if (evt.kind === 'chu_thien_daily_cap_reached') {
    const msg = tr(translate, 'homestead.chuThienErrors.daily_online_chu_thien_cap_reached', 'Đã đạt giới hạn 4 giờ/ngày tọa thiền Chu Thiên trực tuyến.')
    if (getActivePinia()) pushSystemNotification(msg, 'warning')
    else emitSystemLog(msg, 'warning')
    return
  }
  if (evt.kind === 'basic_skill_leveled') {
    const skillName = tr(translate, resolveSkillDisplayNameKey(evt.skillId, evt.newLevel), evt.skillId)
    const msg = `${skillName} (Lv.${evt.newLevel}/5)`
    emitLootLog(tr(translate, 'hud.chat.basicSkillLeveledLog', `Chiêu thức ${skillName} tăng lên Bậc ${evt.newLevel}/5`, { skill: skillName, level: evt.newLevel }))
    emitCallouts(coordinator, [msg])
    playKyNgoUiSfx('ui_meridian_pulse', audioMuted)
    return
  }
  if (evt.kind === 'xinfa_node_unlocked') {
    const scroll = XINFA_SCROLLS_BY_ID.get(evt.scrollId)
    const scrollName = scroll ? tr(translate, scroll.nameKey, evt.scrollId) : evt.scrollId
    const node = scroll?.nodes.find((n) => n.nodeId === evt.nodeId)
    const nodeName = node ? tr(translate, node.nameKey, evt.nodeId) : evt.nodeId
    emitLootLog(tr(translate, 'hud.chat.xinfaStudyCompletedLog', `Hoàn tất lĩnh ngộ ${scrollName} - ${nodeName} (Bậc ${evt.newLevel})`, { scroll: scrollName, node: nodeName, level: evt.newLevel }))
    emitCallouts(coordinator, [`${scrollName} (Lv.${evt.newLevel})`])
    playKyNgoUiSfx('ui_scroll_impart', audioMuted)
    return
  }
  if (evt.kind === 'realm_milestone_advanced') {
    const newRealmName = tr(translate, `realms.${evt.newRealmId}`, evt.newRealmId)
    const toastMsg = tr(
      translate,
      'v3.realm.autoPromotedToast',
      `Công lực viên mãn, tự nhiên bước vào ${newRealmName}`,
      { realm: newRealmName },
    )
    const logMsg = tr(
      translate,
      'hud.chat.realmMilestoneAdvancedLog',
      `Tích lũy hậu thực, cảnh giới tự nhiên tiến nhập ${newRealmName}.`,
      { realm: newRealmName },
    )
    emitLootLog(logMsg)
    if (getActivePinia()) pushSystemNotification(toastMsg, 'success')
    emitCallouts(coordinator, [newRealmName])
    playKyNgoUiSfx('btse_levelup01', audioMuted)
  }
}

export function extractCaughtFishOutcome(data: Readonly<Record<string, unknown>> | undefined): OverworldFishingCatchInfo | null {
  const fishId = typeof data?.fishId === 'string' ? data.fishId : ''
  if (!fishId) return null
  const qty = typeof data?.qty === 'number' ? data.qty : 1
  const bonusMaterialId = typeof data?.bonusMaterialId === 'string' && data.bonusMaterialId ? data.bonusMaterialId : null
  const grade: CauCaFishingGrade =
    data?.minigameGrade === 'perfect' || data?.minigameGrade === 'good' ? data.minigameGrade : 'pass'
  return { fishId, qty, rarity: ISLAND_FISH_BY_ID.get(fishId)?.rarity ?? 'common', minigameGrade: grade, bonusMaterialId }
}

function dispatchCraftBatchAction(coordinator: SessionCoordinator, action: HomesteadStationAction): KernelCommandResult | null {
  if (action.kind === 'craft_alchemy_poison') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison', receipt: action.receipt,
      recipeId: action.recipeId, batchCount: action.batchCount, minigameGrade: action.minigameGrade,
    })
  }
  if (action.kind === 'brew_island_wine') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.brew_island_wine', receipt: action.receipt,
      recipeId: action.recipeId, batchCount: action.batchCount, minigameGrade: action.minigameGrade,
    })
  }
  if (action.kind === 'complete_garden_match2') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_garden_match2', receipt: action.receipt,
      poolId: action.poolId, grade: action.grade, matchedMaterialIds: action.matchedMaterialIds,
    })
  }
  if (action.kind === 'complete_mining_match3') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_mining_match3', receipt: action.receipt,
      grade: action.grade, clearedByTile: action.clearedByTile, veinBursts: action.veinBursts, coreDetonations: action.coreDetonations,
    })
  }
  if (action.kind === 'complete_farm_harvest') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_farm_harvest', receipt: action.receipt,
      poolId: action.poolId, grade: action.grade, harvestedByMaterial: action.harvestedByMaterial, hoanhTaoBursts: action.hoanhTaoBursts,
    })
  }
  return null
}

function dispatchMinigameOrCraftAction(coordinator: SessionCoordinator, action: HomesteadStationAction): KernelCommandResult | null {
  const craftRes = dispatchCraftBatchAction(coordinator, action)
  if (craftRes !== null) return craftRes
  if (action.kind === 'play_music') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.play_cam_dai', receipt: action.receipt,
      songBuffId: action.songBuffId, trackId: action.trackId || undefined, moodRecovery: action.moodRecovery, expGain: action.expGain,
    })
  }
  if (action.kind === 'solve_chess') {
    return coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.play_ky_ban', receipt: action.receipt,
      steleId: action.steleId, moodRecovery: action.moodRecovery, expGain: action.expGain, wuXingRoll01: action.wuXingRoll01,
    })
  }
  return null
}

export function dispatchHomesteadCoordinatorAction(coordinator: SessionCoordinator, action: HomesteadStationAction): KernelCommandResult {
  const craftRes = dispatchMinigameOrCraftAction(coordinator, action)
  if (craftRes !== null) return craftRes
  switch (action.kind) {
    case 'start_spot':
      return coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'start_island_activity',
        payload: { spotId: action.spotId, targetWeaponKey: action.targetWeaponKey },
      })
    case 'cancel_spot':
      return coordinator.dispatchKernelCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'cancel_island_activity' })
    case 'catch_island_fish':
      return coordinator.dispatchV3Action({
        kind: 'six_arts_homestead_v3.catch_island_fish', receipt: action.receipt,
        ...(action.minigameGrade ? { minigameGrade: action.minigameGrade } : {}),
        ...(action.dockId ? { dockId: action.dockId } : {}),
      })
    case 'sell_island_fish':
      return coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.sell_island_fish', fishId: action.fishId, qty: action.qty })
    case 'consume_food_wine':
      return coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: action.itemId })
    case 'select_bgm_track':
      return coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.select_bgm_track', trackId: action.trackId })
    case 'toggle_chu_thien': {
      const res = coordinator.toggleChuThienCultivation()
      if (res.ok && !coordinator.getDetachedSlices().player.isCultivatingChuThien && coordinator.getSnapshot().isResting) {
        coordinator.dispatchCommand({ kind: 'toggle_rest', active: false })
      }
      return res
    }
    case 'convert_pool':
      return coordinator.dispatchKernelCommand({
        moduleId: RESOURCE_POOLS_MODULE_ID, action: 'convert_pool_pct',
        payload: { fromPool: action.fromPool, toPool: action.toPool, requestedOutPct: action.requestedOutPct },
      })
    default:
      return { ok: false, reason: 'unsupported_homestead_action' }
  }
}

export function drainCoordinatorUiFeedbackEvents(input: {
  readonly coordinator: SessionCoordinator
  readonly audioMuted: boolean
  readonly translate?: HomesteadTranslateFn
}): void {
  const events = input.coordinator.drainUiFeedbackEvents?.() ?? []
  for (const evt of events) {
    handleSingleUiFeedbackEvent(input.coordinator, evt, input.audioMuted, input.translate)
  }
}
