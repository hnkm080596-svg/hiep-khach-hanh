<script setup lang="ts">
import { meetsSectRankRealm } from '@/core/sect/MartialSectSystem'
// Tab 2 (Tong Mon) Bespoke Enrolled Sect Sanctum orchestrating Banner, RankCard, GaugeCard, and CodexCard (Rule A13 pure).
import { getActivePinia } from 'pinia'
import { computed } from 'vue'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { useI18n } from 'vue-i18n'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { SectExitFormationId, SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import { wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import SectBackdropStage from './SectBackdropStage.vue'
import SectCodexCard from './SectCodexCard.vue'
import SectSanctumBanner from './SectSanctumBanner.vue'
import SectSanctumGaugeCard from './SectSanctumGaugeCard.vue'
import SectSanctumRankCard from './SectSanctumRankCard.vue'
import { getSectPresentationTheme } from './sectPresentationThemes'

interface Props {
  sectSnapshot: SectUiSnapshot
  progression: ProgressionSlice
  currentZoneId?: string
  rejoinCooldownDays?: number
  v3Contracts?: V3OwnerUiContractsBundle | null
  activeSectExitTrial?: SectExitTrialSnapshot | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', payload: SectPanelAction): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
  (e: 'startSectExitTrial', formationId: SectExitFormationId): void
}>()

const { t, te } = useI18n()

const activeSectId = computed(() => props.sectSnapshot.sect.activeSectId ?? '')
const theme = computed(() => getSectPresentationTheme(activeSectId.value))
const activeSectMeta = computed(() =>
  props.sectSnapshot.availableSects.find((s) => s.sectId === activeSectId.value),
)

function sectText(subKey: string, fallbackKey: string): string {
  const scoped = activeSectId.value ? `sects.${activeSectId.value}.sanctum.${subKey}` : ''
  if (scoped && te(scoped)) return t(scoped)
  return t(fallbackKey)
}

const activePersistedState = computed<Record<string, unknown>>(
  () => props.sectSnapshot.sect.sectStateById[activeSectId.value] ?? {},
)
const activeBranch = computed<string | null>(() => {
  const raw = activePersistedState.value.branch
  return typeof raw === 'string' && raw.length > 0 ? raw : null
})
const hasConvertibleBranch = computed(() => activeBranch.value === 'tuc_gia')
const isLawfulExitCleared = computed(() => Boolean(activePersistedState.value.lawfulExitCleared))

const branchFilteredRanks = computed(() => {
  const ranks = activeSectMeta.value?.ranksAndDuties ?? []
  return activeBranch.value ? ranks.filter((r) => !r.branch || r.branch === activeBranch.value) : ranks
})

const currentRankIndex = computed(() =>
  Math.max(0, branchFilteredRanks.value.findIndex((r) => r.rankId === props.sectSnapshot.sect.rankId)),
)

const nextRankInfo = computed(() => {
  const idx = branchFilteredRanks.value.findIndex((r) => r.rankId === props.sectSnapshot.sect.rankId)
  if (idx < 0 || idx + 1 >= branchFilteredRanks.value.length) return null
  return branchFilteredRanks.value[idx + 1] ?? null
})

const nextRankTrialQuest = computed(() => {
  const targetIdx = currentRankIndex.value + 1
  return activeSectMeta.value?.sectQuests?.find(
    (q) => q.pillar === 'rank_trial' && q.grantsRankClearanceIndex === targetIdx,
  ) ?? null
})

const isRankTrialCleared = computed(() => {
  if (!nextRankTrialQuest.value) return true
  const raw = activePersistedState.value.rankTrialClearedIndex
  return typeof raw === 'number' && raw >= currentRankIndex.value + 1
})

const rankTrialGuideTarget = computed(() => {
  const q = nextRankTrialQuest.value
  if (!q) return null
  const zoneId = q.steps[0]?.guidance.zoneId ?? activeSectMeta.value?.hubZoneId ?? ''
  return zoneId ? { zoneId, npcId: q.giverNpcId } : null
})

const penanceQuest = computed(
  () => activeSectMeta.value?.sectQuests?.find((q) => q.pillar === 'penance') ?? null,
)

const penanceGuideTarget = computed(() => {
  const q = penanceQuest.value
  if (!q) return null
  const zoneId = q.steps[0]?.guidance.zoneId ?? activeSectMeta.value?.hubZoneId ?? ''
  return zoneId ? { zoneId, npcId: q.giverNpcId } : null
})

const needsPenance = computed(() => {
  const st = activePersistedState.value
  const penanceSec = typeof st.penanceRemainingSeconds === 'number' ? st.penanceRemainingSeconds : 0
  return (
    penanceSec > 0 ||
    st.tangKinhCacFrozen === true ||
    props.sectSnapshot.sect.satKhi > 0 ||
    props.sectSnapshot.gauge.marginValue < 0
  )
})

const ownedV3ScrollIds = computed<readonly string[]>(() => {
  const raw = props.v3Contracts?.xinfaAndSkillBar?.ownedScrollIds
  return Array.isArray(raw) ? (raw as string[]) : []
})

const currentActivityEnergy = computed(() =>
  Number(props.v3Contracts?.hudHeaderAndPools.pools?.activityEnergy ?? 360),
)
const inCombat = computed(() => {
  try {
    return getActivePinia() ? Boolean(useWorldHudStore().isInCombat) : false
  } catch {
    return false
  }
})
const codexBookIcon = computed(() => wuxiaXinfaBookUrl(theme.value.nature))
</script>

<template>
  <section
    v-if="activeSectId"
    class="sanctum-shell"
    :data-sect-theme="activeSectId"
    :data-sect-layout="theme.layoutMode"
    :style="theme.cssVars"
    data-testid="sect-active-view"
  >
    <SectBackdropStage
      :backdrop-image-url="theme.sanctumBackdropImageUrl ?? theme.backdropImageUrl"
      :motion-style="theme.backdropMotion"
      :veil-css="theme.sanctumBackdropVeil ?? theme.backdropVeil"
      :backdrop-opacity="theme.sanctumBackdropOpacity ?? theme.backdropOpacity"
      :backdrop-blur-px="theme.backdropBlurPx"
    />

    <SectSanctumBanner
      :sect-id="activeSectId"
      :theme="theme"
      :active-branch="activeBranch"
      :rank-id="sectSnapshot.sect.rankId"
      :contribution="sectSnapshot.sect.contribution"
    />

    <div class="sanctum-grid">
      <SectSanctumRankCard
        :sect-id="activeSectId"
        :theme="theme"
        :rank-id="sectSnapshot.sect.rankId"
        :contribution="sectSnapshot.sect.contribution"
        :next-rank-info="nextRankInfo"
        :meets-realm="meetsSectRankRealm(v3Contracts?.hudHeaderAndPools.realmId ?? 'postnatal', currentRankIndex + 1)"
        :title-text="sectText('rankCardTitle', 'sects.sanctum.rankCardTitle')"
        :rejoin-cooldown-days="rejoinCooldownDays"
        :is-lawful-exit-cleared="isLawfulExitCleared"
        :is-rank-trial-cleared="isRankTrialCleared"
        :rank-trial-guide-target="rankTrialGuideTarget"
        :in-combat="inCombat"
        @action="emit('action', $event)"
        @guide-zone="(zoneId, npcId) => emit('guideZone', zoneId, npcId)"
      />

      <SectSanctumGaugeCard
        :sect-id="activeSectId"
        :theme="theme"
        :gauge="sectSnapshot.gauge"
        :duty-board="sectSnapshot.sect.dutyBoard"
        :current-activity-energy="currentActivityEnergy"
        :has-convertible-branch="hasConvertibleBranch"
        :is-lawful-exit-cleared="isLawfulExitCleared"
        :needs-penance="needsPenance"
        :penance-guide-target="penanceGuideTarget"
        :active-sect-exit-trial="activeSectExitTrial"
        :current-zone-id="currentZoneId"
        :in-combat="inCombat"
        @action="emit('action', $event)"
        @guide-zone="(zoneId, npcId) => emit('guideZone', zoneId, npcId)"
        @start-sect-exit-trial="(formationId) => emit('startSectExitTrial', formationId)"
      />

      <SectCodexCard
        v-if="activeSectMeta"
        :v3-codex-scrolls="activeSectMeta.v3CodexScrolls"
        :owned-v3-scroll-ids="ownedV3ScrollIds"
        :contribution="sectSnapshot.sect.contribution"
        :current-rank-index="currentRankIndex"
        :ranks="branchFilteredRanks"
        :active-branch="activeBranch"
        :codex-book-icon="codexBookIcon"
        :title-text="sectText('codexCardTitle', 'sects.sanctum.codexCardTitle')"
        :frame-variant="theme.sanctumCodexFrameVariant"
        :plaque-style="theme.sanctumPlaqueStyle"
        :paper-bg-url="theme.sanctumPaperBgUrl"
        @action="emit('action', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.sanctum-shell {
  position: relative;
  overflow: hidden;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 11px 10px;
  border-radius: 6px;
  border: 1.5px solid var(--sect-border);
  background: var(--sect-stage-bg);
  color: var(--sect-text);
  box-shadow: inset 0 0 28px rgba(0, 0, 0, 0.36);
}

.sanctum-grid {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  gap: 10px;
  grid-template-columns: 0.85fr 1.05fr 1.1fr;
  grid-template-areas: 'rank gauge codex';
}

.sanctum-shell[data-sect-layout='altar_symmetrical'] .sanctum-grid {
  grid-template-columns: 0.78fr 1.05fr 1.17fr;
  grid-template-areas: 'rank gauge codex';
}

.sanctum-shell[data-sect-layout='taiji_dual_polarity'] .sanctum-grid {
  grid-template-columns: 0.92fr 0.28fr 1.02fr;
  grid-template-rows: auto 1fr;
  grid-template-areas:
    'gauge . rank'
    'gauge . codex';
  gap: 9px 10px;
}
</style>
