<script setup lang="ts">
// 5-Chapter Luyen The panel: free preview on all 5 chapter tabs (Toi Cot, Ky Kinh, Cuu Chuyen, Ngu Khi, Kim Cang),
// direct meridian/organ selection, Ch.4 auto-advance on 4/4 organ cap, 1024x936 figure stage, zero blur/drop-shadow lag.
import { computed, nextTick, onBeforeUnmount, onDeactivated, provide, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip } from '@/composables/useTooltip'
import {
  buildBodyLayer1Contribution,
  createInitialBodyChaptersV3State,
  evaluateBodyChapterLocks,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MERIDIAN_IDS,
  ORGAN_IDS,
  normalizeBodyChaptersV3State,
  resolveOrganRanks,
  type BodyChapterLockInfo,
  type BodyChaptersLockSummary,
  type BodyChaptersV3State,
  type MeridianId,
  type OrganId,
} from '@/core/body/BodyMeridiansV3'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { evaluatePianxiangResonance, type PianxiangResonanceSummary } from '@/core/pianxiang/PianxiangThresholds'
import BodyCycleAndCoreFigure from './BodyCycleAndCoreFigure.vue'
import BodyMeridianFigure from './BodyMeridianFigure.vue'
import BodyPaperDetailsCard from './BodyPaperDetailsCard.vue'
import BodyRefinementFigure from './BodyRefinementFigure.vue'
import {
  BODY_POUR_VISUAL,
  buildBodyChapterDetailsView,
  resolveBodyChapterLockText,
  trBodyWithFallback,
  type BodyChapterKey,
  type BodyPourSpec,
  type BodyPourVisualState,
} from './bodyPourChannel'

const props = withDefaults(
  defineProps<{
    progression: ProgressionSlice
    playerRealmId?: RealmId
    insightPool?: number
    combatExpPool?: number
    v3Contracts?: V3OwnerUiContractsBundle | null
    v3ActionError?: string | null
    v3ActionErrorSeq?: number
  }>(),
  {
    playerRealmId: 'postnatal',
    insightPool: 0,
    combatExpPool: 0,
    v3Contracts: null,
    v3ActionError: null,
    v3ActionErrorSeq: 0,
  },
)

const emit = defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const chapter = ref<BodyChapterKey>('refinement')
const selectedMeridian = ref<MeridianId>('nham')
const selectedOrgan = ref<OrganId>('can')
const pourSpec = ref<BodyPourSpec | null>(null)
let pourSeq = 0
let investAttemptSeq = 0

async function confirmInvestNotification(attemptId: number, errSeqBefore: number): Promise<void> {
  await nextTick()
  if (attemptId !== investAttemptSeq) return
  if ((props.v3ActionErrorSeq ?? 0) > errSeqBefore || props.v3ActionError) {
    pourSpec.value = null
    return
  }
  pushSystemNotification(t('body.investSubmitted'), 'success')
}

watch(
  () => props.v3ActionErrorSeq,
  (seq, prev) => {
    if (!seq || seq === prev || !props.v3ActionError) return
    pourSpec.value = null
    const bodyErrKey = `body.errors.${props.v3ActionError}`
    if (te(bodyErrKey)) {
      pushSystemNotification(t(bodyErrKey), 'warning')
    } else if (te(`body.${props.v3ActionError}`)) {
      pushSystemNotification(t(`body.${props.v3ActionError}`), 'warning')
    } else {
      pushSystemNotification(t('body.errors.unknown_action'), 'warning')
    }
  },
)

provide<BodyPourVisualState>(BODY_POUR_VISUAL, reactive({ spec: null, progressAbs: 0 }))

const insight = computed(() => props.v3Contracts?.hudHeaderAndPools.insightCurrent ?? props.insightPool ?? 0)
const combatExp = computed(() => props.v3Contracts?.hudHeaderAndPools.combatExp ?? props.combatExpPool ?? 0)

const bodyState = computed<BodyChaptersV3State>(() => {
  const raw = props.v3Contracts?.unitStats.bodyAndMeridians
  if (raw && typeof raw === 'object' && 'meridianRanks' in raw) {
    return normalizeBodyChaptersV3State(raw as unknown as BodyChaptersV3State)
  }
  return createInitialBodyChaptersV3State()
})

const chapterLocks = computed<BodyChaptersLockSummary>(() => {
  const rawLocks = props.v3Contracts?.unitStats.bodyAndMeridians?.chapterLocks
  if (
    rawLocks &&
    typeof rawLocks === 'object' &&
    'toi_cot' in rawLocks &&
    'meridian' in rawLocks &&
    'cuu_chuyen' in rawLocks &&
    'ngu_tang' in rawLocks &&
    'kim_cang' in rawLocks
  ) {
    return rawLocks as BodyChaptersLockSummary
  }
  return evaluateBodyChapterLocks(bodyState.value)
})

const organRanks = computed(() => resolveOrganRanks(bodyState.value))
const maxOrganRank = MAX_ORGAN_RANK

watch(
  () => [selectedOrgan.value, organRanks.value[selectedOrgan.value]] as const,
  ([id, rank], prev) => {
    const prevId = prev?.[0]
    const prevRank = prev?.[1]
    if (id === prevId && (prevRank ?? 0) < MAX_ORGAN_RANK && (rank ?? 0) >= MAX_ORGAN_RANK) {
      const nextOpen = ORGAN_IDS.find((cand) => (organRanks.value[cand] ?? 0) < MAX_ORGAN_RANK)
      if (nextOpen && nextOpen !== id) {
        selectedOrgan.value = nextOpen
      }
    }
  },
)

const unlockedMeridiansForDieuKhi = computed(() =>
  MERIDIAN_IDS.filter((id) => (bodyState.value.meridianRanks[id] ?? 0) > 0).map((id) => ({
    id,
    rank: bodyState.value.meridianRanks[id] ?? 0,
    pianxiang: bodyState.value.meridianPianxiangAlloc[id] ?? 'yang',
  })),
)

const livePianxiangResonance = computed<PianxiangResonanceSummary>(() => {
  const assembled = props.v3Contracts?.unitStats.assembled
  if (assembled && 'pianxiangResonance' in assembled && assembled.pianxiangResonance) {
    return assembled.pianxiangResonance
  }
  const totals: Record<PianxiangId, number> = { yin: 0, rou: 0, yang: 0, gang: 0, du: 0 }
  for (const id of MERIDIAN_IDS) {
    const rank = bodyState.value.meridianRanks[id] ?? 0
    if (rank <= 0) continue
    const px = bodyState.value.meridianPianxiangAlloc[id] ?? 'yang'
    totals[px] += rank
  }
  const baseNeiLi = buildBodyLayer1Contribution(bodyState.value).flatStats?.neiLi ?? 0
  return evaluatePianxiangResonance({ totals, neiLi: baseNeiLi })
})

function resolveLockForChapter(tabId: BodyChapterKey): BodyChapterLockInfo {
  const locks = chapterLocks.value
  if (tabId === 'meridian') return locks.meridian
  if (tabId === 'cycle') return locks.cuu_chuyen
  if (tabId === 'core') return locks.ngu_tang
  if (tabId === 'kim_cang') return locks.kim_cang
  return locks.toi_cot
}

function isTabLocked(tabId: BodyChapterKey): boolean {
  if (tabId === 'refinement') return false
  const lock = resolveLockForChapter(tabId)
  return !lock.unlocked
}

watch(chapter, () => {
  pourSpec.value = null
})

const chapterTabs = computed(() =>
  (
    [
      { id: 'refinement' as const, label: trBodyWithFallback(t, te, 'body.tabLabels.refinement', t('body.bodyRefinement')) },
      { id: 'meridian' as const, label: trBodyWithFallback(t, te, 'body.tabLabels.meridian', t('body.meridians')) },
      { id: 'cycle' as const, label: trBodyWithFallback(t, te, 'body.tabLabels.cycle', t('body.nineTurnsQi')) },
      { id: 'core' as const, label: trBodyWithFallback(t, te, 'body.tabLabels.core', t('body.fiveOrgans')) },
      { id: 'kim_cang' as const, label: trBodyWithFallback(t, te, 'body.tabLabels.kim_cang', 'Kim Cang') },
    ] as const
  ).map((tab) => {
    const lock = resolveLockForChapter(tab.id)
    const locked = isTabLocked(tab.id)
    return {
      ...tab,
      locked,
      lockReason: locked ? resolveBodyChapterLockText(lock, t, te) : null,
    }
  }),
)

const detailsView = computed(() =>
  buildBodyChapterDetailsView({
    chapter: chapter.value,
    state: bodyState.value,
    insight: insight.value,
    combatExp: combatExp.value,
    selectedMeridian: selectedMeridian.value,
    selectedOrgan: selectedOrgan.value,
    chapterLocks: chapterLocks.value,
    t,
    te,
  }),
)

function handleSelectChapter(tabId: BodyChapterKey): void {
  hideTooltip()
  chapter.value = tabId
}

function onHoverChapterTab(
  event: MouseEvent | FocusEvent,
  tab: (typeof chapterTabs.value)[number],
): void {
  if (!tab.locked) return
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: tab.label,
    badge: trBodyWithFallback(t, te, 'body.chapterLockBadge', 'Chưa Mở'),
    description: tab.lockReason ?? undefined,
  })
}

function handleInvest(): void {
  const view = detailsView.value
  if (isTabLocked(chapter.value) || view.actionDisabled) return
  const attemptId = ++investAttemptSeq
  const errSeqBefore = props.v3ActionErrorSeq ?? 0

  pourSeq += 1
  pourSpec.value = {
    id: pourSeq,
    chapter: chapter.value,
    targetId: view.pourTargetId,
    haveFrom: view.available,
    haveTo: Math.max(0, view.available - view.insightCost),
    consumed: view.insightCost,
    combatExpHaveFrom: view.availableCombatExp,
    combatExpHaveTo: Math.max(0, view.availableCombatExp - view.combatExpCost),
    combatExpConsumed: view.combatExpCost,
    fillFrom: view.fillCur,
    fillTo: Math.min(view.fillCap, view.fillCur + 1),
    cap: view.fillCap,
    visualFromAbs: view.pourVisualFromAbs,
    visualToAbs: view.pourVisualToAbs,
  }

  if (chapter.value === 'refinement') {
    emit('v3Action', { kind: 'body_meridians_v3.advance_chapter', chapter: 'toi_cot' })
  } else if (chapter.value === 'meridian') {
    emit('v3Action', {
      kind: 'body_meridians_v3.upgrade_meridian',
      meridianId: selectedMeridian.value,
      mode: 'full_rank',
    })
  } else if (chapter.value === 'cycle') {
    emit('v3Action', { kind: 'body_meridians_v3.advance_chapter', chapter: 'cuu_chuyen' })
  } else if (chapter.value === 'kim_cang') {
    emit('v3Action', { kind: 'body_meridians_v3.advance_chapter', chapter: 'kim_cang' })
  } else {
    emit('v3Action', {
      kind: 'body_meridians_v3.advance_chapter',
      chapter: 'ngu_tang',
      organId: selectedOrgan.value,
    })
  }
  void confirmInvestNotification(attemptId, errSeqBefore)
}

function handleAllocatePianxiang(meridianId: MeridianId, nature: PianxiangId): void {
  emit('v3Action', {
    kind: 'body_meridians_v3.allocate_meridian_pianxiang',
    meridianId,
    pianxiang: nature,
  })
}

function handleSelectMeridian(id: MeridianId): void {
  if (selectedMeridian.value !== id) pourSpec.value = null
  selectedMeridian.value = id
}

function handleSelectOrgan(id: OrganId): void {
  if (selectedOrgan.value !== id) pourSpec.value = null
  selectedOrgan.value = id
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section class="body-layout" data-testid="body-meridians-panel">
    <nav class="body-chapters" :aria-label="t('body.chaptersTitle')">
      <span
        v-for="tab in chapterTabs"
        :key="tab.id"
        class="body-tab-lock-wrap"
        :class="{ 'is-locked': tab.locked }"
        :data-testid="`wrap-body-chapter-${tab.id}`"
        @mouseenter="onHoverChapterTab($event, tab)"
        @focusin="onHoverChapterTab($event, tab)"
        @mouseleave="hideTooltip"
        @focusout="hideTooltip"
      >
        <WuxiaTabButton
          class="family-pill"
          :class="{ 'is-preview-locked': tab.locked }"
          :selected="chapter === tab.id"
          :data-locked="tab.locked ? 'true' : 'false'"
          :data-testid="`btn-body-chapter-${tab.id}`"
          @click="handleSelectChapter(tab.id)"
        >
          <span class="tab-label-row">
            <span>{{ tab.label }}</span>
            <svg
              v-if="tab.locked"
              class="tab-lock-glyph"
              :data-testid="`body-tab-lock-${tab.id}`"
              viewBox="0 0 16 16"
              width="13"
              height="13"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M5 7V5a3 3 0 0 1 6 0v2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2z"
              />
            </svg>
          </span>
        </WuxiaTabButton>
      </span>
    </nav>

    <div class="body-center">
      <div class="body-stage">
        <Transition name="chapter-swap">
          <BodyRefinementFigure
            v-if="chapter === 'refinement'"
            key="refinement"
            :toi-cot-level="bodyState.toiCotLevel"
          />
          <BodyMeridianFigure
            v-else-if="chapter === 'meridian'"
            key="meridian"
            :meridian-ranks="bodyState.meridianRanks"
            :meridian-pianxiang-alloc="bodyState.meridianPianxiangAlloc"
            :required-rank="MAX_MERIDIAN_RANK"
            :selected-id="selectedMeridian"
            @select-meridian="handleSelectMeridian"
          />
          <BodyCycleAndCoreFigure
            v-else
            :key="chapter"
            :mode="chapter"
            :cuu-chuyen-step="bodyState.cuuChuyenStep"
            :organ-ranks="organRanks"
            :max-organ-rank="maxOrganRank"
            :selected-organ-id="selectedOrgan"
            :kim-cang-level="bodyState.kimCangLevel"
            @select-organ="handleSelectOrgan"
          />
        </Transition>
      </div>
    </div>

    <BodyPaperDetailsCard
      :chapter="chapter"
      :title="detailsView.title"
      :identity="detailsView.identity"
      :progress-label="detailsView.progressLabel"
      :progress-pct="detailsView.progressPct"
      :gain-rows="detailsView.gainRows"
      :total-rows="detailsView.totalRows"
      :resonances="detailsView.resonances"
      :cost-insight="detailsView.insightCost"
      :available-insight="detailsView.available"
      :cost-combat-exp="detailsView.combatExpCost"
      :available-combat-exp="detailsView.availableCombatExp"
      :action-label="detailsView.actionLabel"
      :action-disabled="detailsView.actionDisabled"
      :is-locked-by-gate="detailsView.isLockedByGate"
      :lock-tooltip-reason="detailsView.lockTooltipReason"
      :gate-hint="detailsView.gateHint"
      :show-dieu-khi="detailsView.showDieuKhi"
      :selected-meridian="selectedMeridian"
      :unlocked-meridians="unlockedMeridiansForDieuKhi"
      :pianxiang-resonance="livePianxiangResonance"
      :pour-target-id="detailsView.pourTargetId"
      :pour="pourSpec"
      @invest="handleInvest"
      @allocate-pianxiang="handleAllocatePianxiang"
    />
  </section>
</template>

<style scoped>
.body-layout {
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: 18% minmax(0, 1fr) 31%;
  gap: 10px;
  padding: 6px 8px 6px 4px;
  box-sizing: border-box;
}

.body-chapters {
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 8px;
  padding: 6px 4px 4px 6px;
}

.body-tab-lock-wrap {
  display: block;
  width: 100%;
}

.family-pill {
  width: 100%;
  min-height: 38px;
}

.family-pill.is-preview-locked {
  opacity: 0.78;
}

.tab-label-row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}

.tab-lock-glyph {
  flex: none;
  opacity: 0.85;
}

.body-center {
  container-type: size;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  padding: 4px;
}

.body-stage {
  position: relative;
  width: min(100cqw, calc(100cqh * 1024 / 936));
  height: auto;
  aspect-ratio: 1024 / 936;
  flex: none;
  isolation: isolate;
  overflow: visible;
}

.chapter-swap-enter-active {
  transition: opacity 0.35s ease-out 0.04s, transform 0.35s ease-out 0.04s;
}
.chapter-swap-leave-active {
  transition: opacity 0.2s ease-in, transform 0.2s ease-in;
}
.chapter-swap-enter-from {
  opacity: 0;
  transform: scale(1.03);
}
.chapter-swap-leave-to {
  opacity: 0;
  transform: scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .chapter-swap-enter-active, .chapter-swap-leave-active { animation: none; transition: none; }
}

@media (max-width: 960px) {
  .body-layout {
    flex: none;
    grid-template-columns: 1fr;
    grid-template-rows: auto auto auto;
    height: auto;
    align-content: start;
    gap: 10px;
    padding: 6px 6px 14px;
  }
  .body-chapters {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0;
    margin-bottom: 4px;
  }
  .body-tab-lock-wrap {
    width: auto;
    flex: 1 1 120px;
  }
  .body-center {
    height: 260px;
    padding: 6px 4px;
  }
  .body-layout :deep(.body-details-wrap),
  .body-layout :deep(.body-details-card) {
    height: auto;
  }
  .body-layout :deep(.body-scroll) {
    overflow-y: visible;
    max-height: none;
  }
}
</style>
