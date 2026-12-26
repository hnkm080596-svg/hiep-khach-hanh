<script setup lang="ts">
// Station interaction modal opened after walking to / clicking a Du Tien Dao island station (v3.2 #3, #15, #16).
import type { RealmId } from '@/core/foundation/realm'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { DU_TIEN_DAO_ACTIVITY_SPOTS } from '@/core/homestead/DuTienDaoIslandCatalog'
import { CAM_DAI_BGM_TRACKS, DAILY_FARM_MINIGAME_CAP, DAILY_GARDEN_MINIGAME_CAP, DAILY_MINING_MINIGAME_CAP } from '@/core/homestead/HomesteadSystem'
import {
  MUSIC_CHESS_ACTIVITY_ENERGY_COST,
  MUSIC_CHESS_SIX_ART_EXP_GAIN,
} from '@/core/homestead/SixArtsHomesteadModule'
import { isTrainingDrillAtCap } from '@/core/duong-thanh/DuongThanhSystem'
import { formatStatNumber } from '@/components/progression/characterProgressionHelpers'

import { resolveSixArtTierProgress } from '@/core/six-arts/SixArtsSystem'
import {
  getRealmDuongThanhCaps,
  WEAPON_MASTERY_KEYS,
  type Layer0BaseStatKey,
  type SixArtKey,
  type WeaponMasteryKey,
} from '@/core/stats/CompactRealmCaps'
import type { CamDaiMinigameOutcome } from '@/core/homestead/CamDaiRhythmEngine'
import type { KyBanMinigameOutcome } from '@/core/homestead/KyBanGomokuEngine'
import AlchemyPoisonStationPanel from './AlchemyPoisonStationPanel.vue'
import BreweryFishingSilkStationPanel from './BreweryFishingSilkStationPanel.vue'
import CanhNongStationPanel from './CanhNongStationPanel.vue'
import HerbGardenStationSection from './HerbGardenStationSection.vue'
import KhaiKhoangStationPanel from './KhaiKhoangStationPanel.vue'
import CamDaiMinigameModal from './homestead/CamDaiMinigameModal.vue'
import KyBanCaroModal from './homestead/KyBanCaroModal.vue'
import { getFishingDockRemainingCooldownSec } from '@/data/world/fishingDockCatalog'
import type { HomesteadPanelAction } from './useWorldHomesteadController'
import { buildIslandStationHelpTooltip } from '@/ui/panelHelpTooltips'

const NO_RAW_PRACTICE_SPOTS = new Set<string>([
  'art_cong_tuong',
  'art_trong_duoc',
  'art_y_thuat',
  'art_doc_thuat',
  'art_cam_nghe',
  'art_ky_nghe',
  'art_tuu_nghe',
  'art_cau_ca',
  'art_khai_khoang',
  'art_canh_nong',
])

const props = defineProps<{
  readonly spotId: string
  readonly v3Contracts: V3OwnerUiContractsBundle | null
  readonly equipment: EquipmentSlice | null
  readonly nowMs: number
  readonly statusKey: string | null
  readonly lastGardenRewards?: Readonly<Record<string, number>> | null
  readonly lastMiningRewards?: Readonly<Record<string, number>> | null
  readonly lastFarmRewards?: Readonly<Record<string, number>> | null
  readonly activeFishingDockId?: string | null
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'action', payload: HomesteadPanelAction): void
  (e: 'openHeartMethods'): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const spotSpec = computed(
  () => DU_TIEN_DAO_ACTIVITY_SPOTS.find((s) => s.spotId === props.spotId) ?? null,
)
const stationHelpTooltip = computed(() =>
  buildIslandStationHelpTooltip(props.spotId ?? '', tr),
)
const spiritShoalCooldownSec = computed(() => {
  const map = (props.v3Contracts?.sixArtsHomestead as { spiritShoalReadyAtByDockId?: Record<string, number> } | undefined)?.spiritShoalReadyAtByDockId
  return getFishingDockRemainingCooldownSec(map, props.activeFishingDockId, props.nowMs)
})

const practiceButtonLabel = computed(() =>
  spotSpec.value?.poolType === 'spirit'
    ? t('homestead.station.practiceSpiritDrillBtn')
    : t('homestead.station.practiceBtn'),
)

const showRawPracticeButton = computed(() => !NO_RAW_PRACTICE_SPOTS.has(props.spotId))

const sixArtsRecord = computed(
  () =>
    (props.v3Contracts?.sixArtsHomestead?.sixArts as
      | Partial<Record<SixArtKey, { score: number; exp: number }>>
      | undefined) ?? {},
)

const EXP_GRANTING_SIX_ART_SPOTS = new Set<string>([
  'art_cam_nghe',
  'art_ky_nghe',
  'art_y_thuat',
  'art_doc_thuat',
  'art_tuu_nghe',
  'art_cong_tuong',
])

const currentSixArtEntry = computed(() => {
  if (props.spotId === 'art_trong_duoc') return null
  const key = spotSpec.value?.linkedSixArtKey
  if (!key) return null
  return { key, entry: sixArtsRecord.value[key] ?? { score: 0, exp: 0 } }
})

const currentSixArtDisplay = computed(() => {
  const cur = currentSixArtEntry.value
  if (!cur) return null
  const info = resolveSixArtTierProgress(Number(cur.entry.score ?? 0), Number(cur.entry.exp ?? 0))
  const tierName = te(`v3.char.sixArtTierNames.${info.tierTitleId}`) ? t(`v3.char.sixArtTierNames.${info.tierTitleId}`) : info.tierTitleId
  const params = { tier: info.tier, maxTier: info.maxTier, tierName, score: info.score, max: info.maxScore }
  const hasExpBar = EXP_GRANTING_SIX_ART_SPOTS.has(props.spotId)
  const labelText = hasExpBar && te('homestead.station.sixArtLevelWithExp')
    ? t('homestead.station.sixArtLevelWithExp', params)
    : t('homestead.station.sixArtLevel', params)
  return { key: cur.key, score: info.score, expPct: info.tierProgressPct, hasExpBar, labelText }
})

const activityEnergy = computed(() =>
  Number(props.v3Contracts?.hudHeaderAndPools.pools?.activityEnergy ?? 0),
)

const dailyGardenRunCount = computed(() =>
  Number(props.v3Contracts?.sixArtsHomestead?.dailyGardenRunCount ?? 0),
)
const dailyGardenRunCap = computed(() =>
  Number(props.v3Contracts?.sixArtsHomestead?.dailyGardenRunCap ?? DAILY_GARDEN_MINIGAME_CAP),
)
const dailyMiningRunCount = computed(() => Number(props.v3Contracts?.sixArtsHomestead?.dailyMiningRunCount ?? 0))
const dailyMiningRunCap = computed(() => Number(props.v3Contracts?.sixArtsHomestead?.dailyMiningRunCap ?? DAILY_MINING_MINIGAME_CAP))
const dailyFarmRunCount = computed(() => Number(props.v3Contracts?.sixArtsHomestead?.dailyFarmRunCount ?? 0))
const dailyFarmRunCap = computed(() => Number(props.v3Contracts?.sixArtsHomestead?.dailyFarmRunCap ?? DAILY_FARM_MINIGAME_CAP))

const isCultivatingChuThien = computed(() =>
  Boolean(props.v3Contracts?.hudHeaderAndPools.isCultivatingChuThien),
)
const missingMainHeartMethod = computed(() =>
  Boolean(props.v3Contracts?.xinfaAndSkillBar?.missingMainScrollWarning),
)

const foodStatGained = computed(() =>
  Number(props.v3Contracts?.sixArtsHomestead?.permanentFoodStatGained ?? 0),
)

const pavilion = computed(
  () =>
    (props.v3Contracts?.sixArtsHomestead?.musicChessPavilion as {
      activeSongBuffId?: string | null
      solvedSteleIds?: readonly string[]
      camDaiNextAvailableAtMs?: number
      kyBanNextAvailableAtMs?: number
      unlockedBgmTrackIds?: readonly string[]
      selectedBgmTrackId?: string | null
    } | null) ?? null,
)

const camDaiCooldownRemainingMs = computed(() =>
  Math.max(0, (pavilion.value?.camDaiNextAvailableAtMs ?? 0) - props.nowMs),
)
const kyBanCooldownRemainingMs = computed(() =>
  Math.max(0, (pavilion.value?.kyBanNextAvailableAtMs ?? 0) - props.nowMs),
)

function formatCooldownText(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`
}

// #16 Fix: Read canonical layer0BaseStats and layer0WeaponMasteries directly from UnitStatsModule export.
const layer0Summary = computed(
  () =>
    (props.v3Contracts?.unitStats?.layer0Summary as
      | {
          layer0BaseStats?: Record<Layer0BaseStatKey, number>
          layer0WeaponMasteries?: Record<WeaponMasteryKey, number>
          layer0SubCap?: number
          awarenessSubCap?: number
          weaponMasteryCap?: number
        }
      | null
      | undefined) ?? null,
)

const liveRealmId = computed<RealmId>(
  () => (props.v3Contracts?.hudHeaderAndPools?.realmId as RealmId | undefined) ?? 'postnatal',
)
const liveBaseStats = computed(() => layer0Summary.value?.layer0BaseStats ?? null)
const liveWeaponMasteries = computed(() => layer0Summary.value?.layer0WeaponMasteries ?? null)
const liveCoreSubCap = computed(
  () =>
    layer0Summary.value?.layer0SubCap ??
    props.v3Contracts?.hudHeaderAndPools.layer0SubCap ??
    getRealmDuongThanhCaps(liveRealmId.value).lucCanCap,
)
const liveMasteryCap = computed(
  () =>
    layer0Summary.value?.weaponMasteryCap ??
    props.v3Contracts?.hudHeaderAndPools.weaponMasteryCap ??
    getRealmDuongThanhCaps(liveRealmId.value).weaponMasteryCap,
)
const liveAwarenessCap = computed(
  () => layer0Summary.value?.awarenessSubCap ?? liveCoreSubCap.value,
)

const DRILL_STAT_KEYS_BY_ID: Readonly<Record<string, readonly Layer0BaseStatKey[]>> = {
  nganh_cong: ['genGu', 'tiLi'],
  khinh_cong: ['shenFa'],
  noi_cong: ['neiLi'],
  nhan_nhi_cong: ['zhiJue', 'jingJue'],
  doc_sach_ngo_dao: ['wuXing'],
}

const genericDrillProgress = computed(() => {
  const drillId = spotSpec.value?.linkedTrainingDrillId
  if (!drillId || drillId === 'dien_vo_binh_khi' || drillId === 'noi_cong') return null
  const keys = DRILL_STAT_KEYS_BY_ID[drillId] ?? []
  const baseStats = liveBaseStats.value
  const masteries = liveWeaponMasteries.value
  const capFor = (k: Layer0BaseStatKey): number => {
    if (k === 'wuXing') return 200
    if (k === 'zhiJue' || k === 'jingJue') return liveAwarenessCap.value
    return liveCoreSubCap.value
  }
  const rows = keys.map((key) => {
    const val = Number(baseStats?.[key] ?? 0)
    const cap = capFor(key)
    return { key, val, cap }
  })
  const atCap =
    baseStats && masteries
      ? isTrainingDrillAtCap({ drillId, realmId: liveRealmId.value, baseStats, weaponMasteries: masteries })
      : rows.length > 0 && rows.every((r) => r.val >= r.cap)
  return { rows, atCap }
})

const noiCongStatProgress = computed(() => ({
  neiLi: Number(liveBaseStats.value?.neiLi ?? 0),
  cap: liveCoreSubCap.value,
  atCap: (liveBaseStats.value?.neiLi ?? 0) >= liveCoreSubCap.value,
}))

const weaponMasteryStates = computed(() => {
  const cap = liveMasteryCap.value
  const baseStats = liveBaseStats.value
  const masteries = liveWeaponMasteries.value
  return WEAPON_MASTERY_KEYS.map((key) => {
    const score = masteries?.[key] ?? 0
    const atCap =
      baseStats && masteries
        ? isTrainingDrillAtCap({
            drillId: 'dien_vo_binh_khi',
            realmId: liveRealmId.value,
            targetWeaponKey: key,
            baseStats,
            weaponMasteries: masteries,
          })
        : score >= cap
    return { key, score, cap, atCap }
  })
})

const unlockedBgmTrackIds = computed<readonly string[]>(() => pavilion.value?.unlockedBgmTrackIds ?? [])
const selectedBgmTrackId = computed<string | null>(() => pavilion.value?.selectedBgmTrackId ?? null)

const camDaiMinigameOpen = ref(false)
const kyBanMinigameOpen = ref(false)
const hasEnoughMusicChessEnergy = computed(
  () => activityEnergy.value >= MUSIC_CHESS_ACTIVITY_ENERGY_COST,
)
const canLaunchCamDai = computed(
  () => camDaiCooldownRemainingMs.value === 0 && hasEnoughMusicChessEnergy.value,
)
const canLaunchKyBan = computed(
  () => kyBanCooldownRemainingMs.value === 0 && hasEnoughMusicChessEnergy.value,
)

function openCamDaiMinigame(): void {
  if (!canLaunchCamDai.value) return
  camDaiMinigameOpen.value = true
}

function handleCamDaiComplete(outcome: CamDaiMinigameOutcome): void {
  camDaiMinigameOpen.value = false
  const payload: HomesteadPanelAction & {
    readonly minigameScore: number
    readonly grade: CamDaiMinigameOutcome['grade']
    readonly accuracyPct: number
    readonly trackId: string
    readonly moodRecovery: number
    readonly expGain: number
  } = {
    kind: 'play_music',
    songBuffId: 'thanh_tam_pho_thien_khuc',
    minigameScore: outcome.score,
    grade: outcome.grade,
    accuracyPct: outcome.accuracyPct,
    trackId: outcome.trackId,
    moodRecovery: outcome.reward.moodRecovery,
    expGain: outcome.reward.expGain,
  }
  emit('action', payload)
}

function openKyBanMinigame(): void {
  if (!canLaunchKyBan.value) return
  kyBanMinigameOpen.value = true
}

function handleKyBanComplete(outcome: KyBanMinigameOutcome): void {
  kyBanMinigameOpen.value = false
  const payload: HomesteadPanelAction & {
    readonly outcome: KyBanMinigameOutcome['outcome']
    readonly movesCount: number
    readonly wuXingRoll01: number
    readonly moodRecovery: number
    readonly expGain: number
  } = {
    kind: 'solve_chess',
    steleId: 'tran_lung_ky_cuc',
    outcome: outcome.outcome,
    movesCount: outcome.movesCount,
    wuXingRoll01: outcome.reward.wuXingRoll01,
    moodRecovery: outcome.reward.moodRecovery,
    expGain: outcome.reward.expGain,
  }
  emit('action', payload)
}

watchSystemNotification(
  () => (props.statusKey ? (te(props.statusKey) ? t(props.statusKey) : props.statusKey) : null),
  () => (props.statusKey?.includes('.errors.') ? 'warning' : 'info'),
  'homestead',
)
</script>

<template>
  <HerbGardenStationSection v-if="spotId === 'art_trong_duoc'" :six-arts="sixArtsRecord" :activity-energy="activityEnergy" :daily-run-count="dailyGardenRunCount" :daily-run-cap="dailyGardenRunCap" :last-rewards="lastGardenRewards ?? null" @close="emit('close')" @complete-match2="(p) => emit('action', { kind: 'complete_garden_match2', poolId: p.poolId, grade: p.grade, matchedMaterialIds: p.matchedMaterialIds })" />
  <KhaiKhoangStationPanel v-else-if="spotId === 'art_khai_khoang'" :cong-tuong-score="sixArtsRecord.cong_tuong?.score ?? 0" :activity-energy="activityEnergy" :daily-run-count="dailyMiningRunCount" :daily-run-cap="dailyMiningRunCap" :equipment="equipment" :last-rewards="lastMiningRewards ?? null" @close="emit('close')" @complete-mining="(p) => emit('action', { kind: 'complete_mining_match3', grade: p.grade, clearedByTile: p.clearedByTile, veinBursts: p.veinBursts, coreDetonations: p.coreDetonations })" />
  <CanhNongStationPanel v-else-if="spotId === 'art_canh_nong'" :six-arts="sixArtsRecord" :activity-energy="activityEnergy" :daily-run-count="dailyFarmRunCount" :daily-run-cap="dailyFarmRunCap" :equipment="equipment" :last-rewards="lastFarmRewards ?? null" @close="emit('close')" @complete-farm="(p) => emit('action', { kind: 'complete_farm_harvest', poolId: p.poolId, grade: p.grade, harvestedByMaterial: p.harvestedByMaterial, hoanhTaoBursts: p.hoanhTaoBursts })" />
  <div v-else class="station-backdrop" data-testid="island-station-backdrop" @click.self="emit('close')">
    <WuxiaPanel
      variant="paper"
      class="station-modal-card"
      data-testid="island-station-modal"
      :help-tooltip="stationHelpTooltip"
      help-test-id="island-station-help-btn"
    >
      <template #header>
        <h2 class="wx-panel__title station-title">
          {{ te(`homestead.spots.${spotId}`) ? t(`homestead.spots.${spotId}`) : spotId }}
        </h2>
      </template>

      <template #actions>
        <WuxiaActionButton
          :filter-art="false"
          :gold="false"
          data-testid="btn-close-island-station"
          @click="emit('close')"
        >
          {{ t('hud.m2.close') }}
        </WuxiaActionButton>
      </template>

      <div class="station-body">
        <div v-if="currentSixArtDisplay" class="station-art-header">
          <div class="station-art-meta">
            <strong>{{ t(`homestead.sixArtsNames.${currentSixArtDisplay.key}`) }}</strong>
            <span class="station-art-score" data-testid="island-station-six-art-score">
              {{ currentSixArtDisplay.labelText }}
            </span>
            <div
              v-if="currentSixArtDisplay.hasExpBar"
              class="station-six-art-bar"
              data-testid="island-station-six-art-exp-bar"
              aria-hidden="true"
            >
              <div class="station-six-art-bar-fill" :style="{ transform: `scaleX(${Math.max(0, Math.min(1, currentSixArtDisplay.expPct / 100))})` }" />
            </div>
          </div>
          <WuxiaActionButton
            v-if="showRawPracticeButton"
            :filter-art="false"
            data-testid="btn-station-start-activity"
            @click="emit('action', { kind: 'start_spot', spotId })"
          >
            {{ practiceButtonLabel }}
          </WuxiaActionButton>
        </div>

        <AlchemyPoisonStationPanel
          v-if="spotId === 'art_y_thuat' || spotId === 'art_doc_thuat'"
          :profession="spotId === 'art_doc_thuat' ? 'doc_thuat' : 'y_thuat'"
          :profession-score="currentSixArtEntry?.entry.score ?? 0"
          :activity-energy="activityEnergy"
          :equipment="equipment"
          @craft-recipe="(p) => emit('action', { kind: 'craft_alchemy_poison', recipeId: p.recipeId, batchCount: p.batchCount, minigameGrade: p.minigameGrade })"
        />

        <div v-else-if="spotId === 'art_cam_nghe'" class="station-section" data-testid="station-cam-dai">
          <h3 class="station-sec-title">{{ t('homestead.station.zitherTitle') }}</h3>
          <p v-if="camDaiCooldownRemainingMs > 0" class="station-cooldown" data-testid="cam-dai-cooldown">
            {{ tr('homestead.station.cooldownRemaining', { time: formatCooldownText(camDaiCooldownRemainingMs) }) }}
          </p>
          <p v-else-if="!hasEnoughMusicChessEnergy" class="station-cooldown" data-testid="cam-dai-low-energy">
            {{ tr('homestead.errors.insufficient_activity_energy') }}
          </p>
          <div class="station-row-actions station-row-actions--wrap">
            <WuxiaActionButton
              :filter-art="false"
              :gold="canLaunchCamDai"
              :disabled="!canLaunchCamDai"
              data-testid="btn-open-cam-dai-minigame"
              @click="openCamDaiMinigame"
            >
              {{ tr('homestead.minigame.camDai.openBtn', { cost: MUSIC_CHESS_ACTIVITY_ENERGY_COST }) }}
            </WuxiaActionButton>
          </div>
          <p class="station-muted" data-testid="cam-dai-station-reward-hint">
            {{ tr('homestead.minigame.camDai.rewardRangeHint', { baseExp: MUSIC_CHESS_SIX_ART_EXP_GAIN, baseMood: 14, maxExp: 90, maxMood: 24 }) }}
          </p>
          <div class="cam-khuc-box" data-testid="cam-khuc-selector">
            <strong class="station-sec-title">{{ tr('homestead.camKhuc.selectorTitle') }}</strong>
            <div class="cam-khuc-list">
              <button
                v-for="track in CAM_DAI_BGM_TRACKS"
                :key="track.trackId"
                type="button"
                class="bgm-track-btn"
                :class="{ 'is-active': selectedBgmTrackId === track.trackId, 'is-locked': !unlockedBgmTrackIds.includes(track.trackId) }"
                :disabled="!unlockedBgmTrackIds.includes(track.trackId)"
                :title="unlockedBgmTrackIds.includes(track.trackId) ? tr(track.nameKey) : tr('hud.bgmPlayer.lockedHint')"
                :data-testid="`btn-select-bgm-${track.trackId}`"
                @click="emit('action', { kind: 'select_bgm_track', trackId: track.trackId })"
              >
                <svg v-if="!unlockedBgmTrackIds.includes(track.trackId)" viewBox="0 0 16 16" class="bgm-track-lock" aria-hidden="true">
                  <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.4" />
                  <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.4" />
                </svg>
                <span>{{ tr(track.nameKey) }}</span>
              </button>
              <button
                type="button"
                class="bgm-track-btn"
                :class="{ 'is-active': selectedBgmTrackId === null }"
                data-testid="btn-select-bgm-default"
                @click="emit('action', { kind: 'select_bgm_track', trackId: null })"
              >
                {{ tr('homestead.camKhuc.zoneDefaultBtn') }}
              </button>
            </div>
          </div>
        </div>

        <div v-else-if="spotId === 'art_ky_nghe'" class="station-section" data-testid="station-ky-ban">
          <h3 class="station-sec-title">{{ t('homestead.station.chessTitle') }}</h3>
          <p v-if="kyBanCooldownRemainingMs > 0" class="station-cooldown" data-testid="ky-ban-cooldown">
            {{ tr('homestead.station.cooldownRemaining', { time: formatCooldownText(kyBanCooldownRemainingMs) }) }}
          </p>
          <p v-else-if="!hasEnoughMusicChessEnergy" class="station-cooldown" data-testid="ky-ban-low-energy">
            {{ tr('homestead.errors.insufficient_activity_energy') }}
          </p>
          <div class="station-row-actions station-row-actions--wrap">
            <WuxiaActionButton
              :filter-art="false"
              :gold="canLaunchKyBan"
              :disabled="!canLaunchKyBan"
              data-testid="btn-solve-chess-tran-lung"
              @click="openKyBanMinigame"
            >
              {{
                t('homestead.station.solveChessBtn', {
                  cost: MUSIC_CHESS_ACTIVITY_ENERGY_COST,
                  exp: MUSIC_CHESS_SIX_ART_EXP_GAIN,
                })
              }}
            </WuxiaActionButton>
          </div>
        </div>

        <BreweryFishingSilkStationPanel
          v-else-if="spotId === 'art_tuu_nghe' || spotId === 'art_cau_ca'"
          :spot-id="spotId"
          :tuu-nghe-score="sixArtsRecord.tuu_nghe?.score ?? 0"
          :activity-energy="activityEnergy"
          :equipment="equipment"
          :food-stat-gained="foodStatGained"
          :blocks-alcohol-consumables="v3Contracts?.equipmentSectMarket?.sectPrecepts?.blocksAlcoholConsumables ?? false"
          :blocks-meat-consumables="v3Contracts?.equipmentSectMarket?.sectPrecepts?.blocksMeatConsumables ?? false"
          :active-fishing-dock-id="activeFishingDockId"
          :spirit-shoal-cooldown-sec="spiritShoalCooldownSec"
          @brew-wine="(p) => emit('action', { kind: 'brew_island_wine', recipeId: p.recipeId, batchCount: p.batchCount, minigameGrade: p.minigameGrade })"
          @catch-fish="emit('action', { kind: 'start_fishing_minigame' })"
          @sell-fish="(fishId) => emit('action', { kind: 'sell_island_fish', fishId })"
          @consume-food-wine="(itemId) => emit('action', { kind: 'consume_food_wine', itemId })"
        />

        <div v-else-if="spotId === 'drill_dien_vo'" class="station-section">
          <h3 class="station-sec-title">{{ t('homestead.station.weaponDrillTitle') }}</h3>
          <div class="station-list">
            <div v-for="w in weaponMasteryStates" :key="w.key" class="station-row station-row--weapon">
              <span class="station-weapon-label" :data-testid="`station-weapon-progress-${w.key}`">
                <WuxiaRichText :text="`${t(`v3.weapons.${w.key}`)}: ${formatStatNumber(w.score)} / ${w.cap}`" />
              </span>
              <WuxiaActionButton
                :filter-art="false"
                :gold="!w.atCap"
                :disabled="w.atCap"
                :data-testid="`btn-station-drill-weapon-${w.key}`"
                @click="emit('action', { kind: 'start_spot', spotId: 'drill_dien_vo', targetWeaponKey: w.key })"
              >
                {{ w.atCap ? t('homestead.station.atCapBtn') : t('homestead.station.trainWeaponBtn') }}
              </WuxiaActionButton>
            </div>
          </div>
        </div>

        <div v-else-if="spotId === 'drill_noi_cong_rest'" class="station-section">
          <div class="station-art-header">
            <div class="station-art-meta">
              <strong>{{ t('homestead.spots.drill_noi_cong_rest') }}</strong>
              <span class="station-art-score" data-testid="station-noi-cong-progress">
                {{ tr('v3.char.statNames.neiLi') }}: {{ formatStatNumber(noiCongStatProgress.neiLi) }} / {{ noiCongStatProgress.cap }}
              </span>
              <span class="station-art-score">{{ t('v3.char.drillCostNote') }}</span>
            </div>
            <WuxiaActionButton
              :filter-art="false"
              :gold="!noiCongStatProgress.atCap"
              :disabled="noiCongStatProgress.atCap"
              data-testid="btn-station-start-activity"
              @click="emit('action', { kind: 'start_spot', spotId: 'drill_noi_cong_rest' })"
            >
              {{ noiCongStatProgress.atCap ? t('homestead.station.atCapBtn') : practiceButtonLabel }}
            </WuxiaActionButton>
          </div>

          <h3 class="station-sec-title">{{ t('homestead.chuThienTitle') }}</h3>
          <p class="station-muted">{{ t('homestead.chuThienDesc') }}</p>
          <div v-if="missingMainHeartMethod" class="station-warn-row" data-testid="chu-thien-missing-scroll-hint">
            <span>{{ t('homestead.chuThienMissingScrollHint') }}</span>
            <WuxiaActionButton
              class="station-warn-btn"
              :filter-art="false"
              data-testid="btn-station-open-heart-methods"
              @click="emit('openHeartMethods')"
            >
              {{ t('homestead.openHeartMethodsBtn') }}
            </WuxiaActionButton>
          </div>
          <div class="station-art-header">
            <span class="station-art-score" data-testid="chu-thien-cultivation-status">
              {{ isCultivatingChuThien ? t('homestead.chuThienActiveBadge') : t('homestead.chuThienIdleBadge') }}
            </span>
            <WuxiaActionButton
              :filter-art="false"
              data-testid="btn-toggle-chu-thien-cultivation"
              @click="emit('action', { kind: 'toggle_chu_thien' })"
            >
              {{ isCultivatingChuThien ? t('homestead.chuThienStopBtn') : t('homestead.chuThienStartBtn') }}
            </WuxiaActionButton>
          </div>
        </div>

        <div v-else-if="genericDrillProgress" class="station-section" data-testid="station-generic-drill">
          <div class="station-art-header">
            <div class="station-art-meta">
              <span
                v-for="row in genericDrillProgress.rows"
                :key="row.key"
                class="station-art-score"
                :data-testid="`station-drill-stat-${row.key}`"
              >
                {{ tr(`v3.char.statNames.${row.key}`) }}: {{ formatStatNumber(row.val) }}/{{ row.cap }}
              </span>
              <span class="station-art-score">{{ t('v3.char.drillCostNote') }}</span>
            </div>
            <WuxiaActionButton
              :filter-art="false"
              :gold="!genericDrillProgress.atCap"
              :disabled="genericDrillProgress.atCap"
              data-testid="btn-station-start-activity"
              @click="emit('action', { kind: 'start_spot', spotId })"
            >
              {{ genericDrillProgress.atCap ? t('homestead.station.atCapBtn') : practiceButtonLabel }}
            </WuxiaActionButton>
          </div>
        </div>
      </div>
    </WuxiaPanel>
    <CamDaiMinigameModal
      v-if="camDaiMinigameOpen && spotId === 'art_cam_nghe'"
      :initial-track-id="selectedBgmTrackId"
      @close="camDaiMinigameOpen = false"
      @complete="handleCamDaiComplete"
    />
    <KyBanCaroModal
      v-if="kyBanMinigameOpen && spotId === 'art_ky_nghe'"
      @close="kyBanMinigameOpen = false"
      @complete="handleKyBanComplete"
    />
  </div>
</template>

<style scoped>
.station-backdrop {
  position: absolute; inset: 0; z-index: 24; display: flex; align-items: center; justify-content: center;
  padding: 12px; background: transparent; pointer-events: auto;
}
.station-modal-card { width: min(960px, calc(100% - 20px)); height: min(620px, calc(100% - 20px)); max-height: calc(100% - 20px); }
.station-modal-card:has(.wx-mg-backdrop) { visibility: hidden; pointer-events: none; }
.station-title { margin: 0; font-size: 28px; line-height: 32px; color: #302519; }
.station-body { flex: 1 1 0; min-height: 0; overflow-y: auto; padding-right: 4px; display: flex; flex-direction: column; gap: 12px; color: #302519; font-family: var(--hk-font-ui); }
.station-warn-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 11px; border-radius: 6px; border: 1px solid rgba(182, 108, 36, 0.55);
  background: rgba(255, 241, 206, 0.88); color: #6a360d; font-size: 11.5px; font-weight: 600;
}
.station-warn-btn { white-space: nowrap; flex-shrink: 0; }
.station-art-header {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.45); background: rgba(242, 232, 209, 0.72);
}
.station-art-meta { display: flex; flex-direction: column; gap: 2px; }
.station-art-score { font-size: 12px; color: #5c4526; }
.station-six-art-bar { width: 180px; max-width: 100%; height: 6px; border-radius: 999px; background: rgba(122, 95, 52, 0.22); overflow: hidden; margin-top: 2px; }
.station-six-art-bar-fill { width: 100%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #b6842c 0%, #e0b75a 100%); transform-origin: left center; transition: transform 180ms ease; }
.station-section { display: flex; flex-direction: column; gap: 8px; }
.station-sec-title { margin: 0; font-size: 14px; color: #463218; }
.station-list { display: flex; flex-direction: column; gap: 6px; }
.station-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 10px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.35);
  background: rgba(255, 250, 238, 0.65); font-size: 12.5px;
}
.station-row--weapon { border-color: rgba(154, 118, 56, 0.52); background: rgba(20, 26, 20, 0.92); color: #f3e4c4; }
.station-weapon-label { font-weight: 600; font-variant-numeric: tabular-nums; }
.station-row-actions { display: flex; align-items: center; gap: 6px; }
.station-row-actions--wrap { flex-wrap: wrap; }
.station-muted { margin: 0; font-size: 12px; color: #6b573b; }
.station-cooldown { margin: 0; font-size: 12px; font-weight: 700; color: #8c3219; }
.cam-khuc-box { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px solid rgba(139, 104, 52, 0.3); }
.cam-khuc-list { display: flex; flex-wrap: wrap; gap: 6px; }
.bgm-track-btn {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 4px 10px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.5);
  background: rgba(255, 250, 238, 0.85); color: #3d2c17; font-size: 11.5px; cursor: pointer;
}
.bgm-track-btn.is-active { border-color: #2c7a57; background: rgba(44, 122, 87, 0.18); font-weight: 700; color: #194d36; }
.bgm-track-btn.is-locked { opacity: 0.55; cursor: not-allowed; }
.bgm-track-lock { width: 11px; height: 11px; flex-shrink: 0; }
</style>
