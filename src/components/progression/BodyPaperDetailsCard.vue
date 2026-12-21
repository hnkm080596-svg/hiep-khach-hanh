<script setup lang="ts">
// Right column (33%) of Luyen The panel (v3.6):
// Anchored strictly to active progression frontier + merged 4-group grand total across all 5 chapters.
// Generous inset padding keeps all typography clear of the WuxiaCard 15px 9-slice border frame.

import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaEnergyTube from '@/components/common/WuxiaEnergyTube.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import {
  WUXIA_VO_HOC_SEAL,
  wuxiaBodyArtUrl,
  wuxiaControlUrl,
  wuxiaSealIconUrl,
} from '@/ui/wuxiaChrome'
import { formatStatNumber } from './characterProgressionHelpers'
import {
  BODY_POUR_VISUAL,
  trBodyWithFallback,
  type BodyChapterKey,
  type BodyDetailStatRow,
  type BodyPourSpec,
  type BodyStatGroup,
} from './bodyPourChannel'

const props = withDefaults(
  defineProps<{
    frontierChapter: BodyChapterKey
    title: string
    progressPct: number
    statGroups: readonly BodyStatGroup[]
    allMaxed?: boolean
    costInsight: number
    availableInsight: number
    costCombatExp?: number
    availableCombatExp?: number
    actionLabel: string
    actionDisabled: boolean
    pourTargetId?: string
    pour: BodyPourSpec | null
  }>(),
  {
    allMaxed: false,
    costCombatExp: 0,
    availableCombatExp: 0,
    pourTargetId: '',
  },
)

const emit = defineEmits<{
  (e: 'invest'): void
}>()

const { t, te } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const fallbackTamDacIcon = wuxiaControlUrl('resource-essence-v1')
const tamDacIconSrc = ref(wuxiaSealIconUrl('tam-dac'))
const voHocIconSrc = ref(wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL))
const combatExpTooltipDesc = computed(() =>
  te('hud.currency.combatExpDesc') ? t('hud.currency.combatExpDesc') : undefined,
)
const grandTotalHeading = computed(() =>
  trBodyWithFallback(t, te, 'body.grandTotalHeading', 'Tổng Chỉ Số Luyện Thể'),
)
const emptyStatText = computed(() =>
  trBodyWithFallback(t, te, 'body.emptyStatPlaceholder', 'Chưa khai mở'),
)
const allMaxedHint = computed(() =>
  trBodyWithFallback(t, te, 'body.allMaxedHint', 'Đã tu luyện tới đỉnh Luyện Thể.'),
)

function resolveBodyRowRichText(row: BodyDetailStatRow): string {
  return row.statKey === 'neiLi' && row.label === t('v3.stats.neiLi') ? '[[lc:neiLi]]' : row.label
}

const navArt = computed(() => {
  const suffix = props.frontierChapter === 'refinement' ? 'ren' : props.frontierChapter === 'meridian' ? 'khai' : 'dan'
  return wuxiaBodyArtUrl(`navigation-${suffix}-lit-v1`)
})

const isPouring = ref(false)
const pourHave = ref<number | null>(null)
const pourCombatExpHave = ref<number | null>(null)
const pourFill = ref<number | null>(null)
let pourRaf = 0

function clearPour(): void {
  if (pourRaf !== 0 && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(pourRaf)
  }
  pourRaf = 0
  isPouring.value = false
  pourHave.value = null
  pourCombatExpHave.value = null
  pourFill.value = null
  if (pourVisual) pourVisual.spec = null
}

onBeforeUnmount(clearPour)
onDeactivated(clearPour)

watch(
  () => props.frontierChapter,
  () => {
    clearPour()
  },
)

function startPour(spec: BodyPourSpec): void {
  clearPour()
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  const FILL_MS = 650
  const cap = Math.max(1, spec.cap)
  const fillDelta = Math.max(0.01, spec.fillTo - spec.fillFrom)
  const visDelta = spec.visualToAbs - spec.visualFromAbs
  const haveDelta = spec.haveTo - spec.haveFrom
  const combatExpDelta = spec.combatExpHaveTo - spec.combatExpHaveFrom

  if (pourVisual) {
    pourVisual.spec = spec
    pourVisual.progressAbs = spec.visualFromAbs
  }
  isPouring.value = true
  pourHave.value = spec.haveFrom
  pourCombatExpHave.value = spec.combatExpHaveFrom
  pourFill.value = Math.min(100, (spec.fillFrom / cap) * 100)

  const startedAt = performance.now()
  const tick = () => {
    const elapsed = performance.now() - startedAt
    const f = Math.min(1, elapsed / FILL_MS)
    const eased = 1 - Math.pow(1 - f, 3)
    const curFill = spec.fillFrom + fillDelta * eased
    if (pourVisual) pourVisual.progressAbs = spec.visualFromAbs + visDelta * eased
    pourHave.value = spec.haveFrom + haveDelta * eased
    pourCombatExpHave.value = spec.combatExpHaveFrom + combatExpDelta * eased
    pourFill.value = Math.min(100, (curFill / cap) * 100)
    if (f < 1) pourRaf = requestAnimationFrame(tick)
    else clearPour()
  }
  pourRaf = requestAnimationFrame(tick)
}

watch(
  () => props.pour,
  (spec) => {
    if (!spec) clearPour()
    else if (spec.consumed > 0 || spec.combatExpConsumed > 0) startPour(spec)
  },
)

const activePourMatchesTarget = computed(
  () => isPouring.value && (!props.pourTargetId || props.pour?.targetId === props.pourTargetId),
)
const displayedFill = computed(() =>
  activePourMatchesTarget.value && pourFill.value !== null ? pourFill.value : props.progressPct,
)
const displayedPct = computed(() => Math.min(100, Math.max(0, Math.round(displayedFill.value))))
const displayedAvailable = computed(() =>
  pourHave.value !== null ? Math.max(0, Math.round(pourHave.value)) : props.availableInsight,
)
const displayedCombatExp = computed(() =>
  pourCombatExpHave.value !== null ? Math.max(0, Math.round(pourCombatExpHave.value)) : props.availableCombatExp,
)
const costMet = computed(() => isPouring.value || displayedAvailable.value >= props.costInsight)
const combatExpCostMet = computed(() => isPouring.value || displayedCombatExp.value >= props.costCombatExp)
</script>

<template>
  <div class="body-details-wrap">
    <WuxiaCard class="body-details-card" :class="{ 'is-pouring': isPouring }">
      <div class="body-card-head">
        <div class="body-card-title">
          <img :src="navArt" alt="" />
          <div class="body-title-stack">
            <h2>{{ title }}</h2>
          </div>
        </div>
        <div class="body-progress-bar-row">
          <div class="body-bar-track">
            <WuxiaEnergyTube :fill="displayedFill" color="#eec76c" />
          </div>
          <span class="body-progress-pct" data-testid="body-progress-pct">{{ displayedPct }}%</span>
        </div>
      </div>

      <div class="body-middle" data-testid="body-middle-scroll">
        <h3 class="body-total-heading">{{ grandTotalHeading }}</h3>
        <div v-if="statGroups.length > 0" class="body-total-groups" data-testid="body-total-groups">
          <section
            v-for="group in statGroups"
            :key="group.id"
            class="body-stat-group"
            :data-testid="`body-stat-group-${group.id}`"
          >
            <h4 class="body-group-title">{{ group.title }}</h4>
            <dl class="body-group-grid">
              <div
                v-for="row in group.rows"
                :key="row.statKey"
                class="body-stat-cell"
                :data-stat-key="row.statKey"
              >
                <dt><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="resolveBodyRowRichText(row)" /></dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
          </section>
        </div>
        <p v-else class="body-stat-empty" data-testid="body-totals-empty">{{ emptyStatText }}</p>
      </div>

      <div class="body-footer">
        <p v-if="allMaxed" class="body-maxed-note" data-testid="body-all-maxed-hint">{{ allMaxedHint }}</p>
        <template v-else>
          <h3 class="body-material-title">{{ t('body.material') }}</h3>
          <div class="body-materials">
            <div
              class="body-mat-row"
              :class="{ 'is-missing': !costMet, 'is-pouring': isPouring }"
              data-testid="body-cost-insight"
            >
              <div class="body-mat-slot">
                <SlotView :label="t('v3.char.insightLabel')" size="sm" fill-container>
                  <template #icon>
                    <img
                      class="wx-slot__img"
                      :src="tamDacIconSrc"
                      :alt="t('v3.char.insightLabel')"
                      @error="tamDacIconSrc = fallbackTamDacIcon"
                    />
                  </template>
                </SlotView>
              </div>
              <b>{{ formatStatNumber(displayedAvailable) }} / {{ formatStatNumber(costInsight) }}</b>
            </div>
            <div
              v-if="costCombatExp > 0"
              class="body-mat-row"
              :class="{ 'is-missing': !combatExpCostMet, 'is-pouring': isPouring }"
              data-testid="body-cost-combat-exp"
            >
              <div class="body-mat-slot">
                <SlotView
                  :label="t('hud.combatExpLabel')"
                  :description="combatExpTooltipDesc"
                  size="sm"
                  fill-container
                >
                  <template #icon>
                    <img
                      class="wx-slot__img"
                      :src="voHocIconSrc"
                      :alt="t('hud.combatExpLabel')"
                      @error="voHocIconSrc = fallbackTamDacIcon"
                    />
                  </template>
                </SlotView>
              </div>
              <b>{{ formatStatNumber(displayedCombatExp) }} / {{ formatStatNumber(costCombatExp) }}</b>
            </div>
          </div>
        </template>

        <div class="body-invest-row">
          <WuxiaActionButton
            :gold="!actionDisabled"
            class="body-invest-btn"
            :class="{ 'is-pouring': isPouring }"
            :disabled="actionDisabled"
            data-testid="btn-body-invest"
            @click="emit('invest')"
          >
            {{ actionLabel }}
          </WuxiaActionButton>
        </div>
      </div>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.body-details-wrap { height: 100%; min-height: 0; display: flex; flex-direction: column; margin: 0; min-width: 0; }
.body-details-card {
  height: 100%;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 20px 22px 18px;
  gap: 8px;
  overflow: hidden;
  transition: border-color 0.2s ease;
}
.body-details-card.is-pouring { border-color: #f3c860; }
.body-card-head { flex: none; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.body-card-title { display: flex; align-items: center; gap: 7px; min-width: 0; }
.body-card-title img { width: 26px; height: 26px; object-fit: contain; flex: none; }
.body-title-stack { min-width: 0; flex: 1; }
.body-card-title h2 {
  margin: 0;
  font-size: 15px;
  color: #f3e4c4;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.body-progress-bar-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.body-bar-track {
  flex: 1 1 auto;
  min-width: 0;
}
.body-progress-pct {
  flex: none;
  font-size: 11.5px;
  font-weight: 700;
  color: #f1cf7a;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.body-middle {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: rgba(196, 154, 76, 0.45) transparent;
}
.body-total-heading {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  color: #d8be82;
  letter-spacing: 0.02em;
  flex: none;
}
.body-total-groups {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.body-stat-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.body-group-title {
  margin: 0;
  padding-bottom: 2px;
  border-bottom: 1px solid rgba(178, 138, 67, 0.34);
  font-size: 10.5px;
  font-weight: 700;
  color: #ebd49e;
  letter-spacing: 0.02em;
}
.body-group-grid {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 10px;
  row-gap: 3px;
}
.body-stat-cell {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  min-width: 0;
  padding: 2px 0;
  border-bottom: 1px solid rgba(178, 138, 67, 0.16);
  font-size: 11px;
  line-height: 1.25;
  color: #e9dcc0;
}
.body-stat-cell dt {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.body-stat-cell dd {
  margin: 0;
  flex: none;
  font-weight: 700;
  color: #a3d793;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.body-stat-empty {
  margin: 4px 0 0;
  font-size: 11px;
  color: #9e8c6e;
  font-style: italic;
}

.body-footer {
  flex: none;
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid rgba(178, 138, 67, 0.28);
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.body-maxed-note {
  margin: 2px 0;
  font-size: 11px;
  color: #f1cf7a;
  text-align: center;
}
.body-material-title { font-size: 11px; margin: 0; color: #ebd49e; }
.body-materials {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.body-mat-row {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: #a3d793;
  min-width: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: color 0.15s ease;
}
.body-mat-row.is-pouring { color: #ffe39a; }
.body-mat-row.is-missing { color: #d98a6f; }
.body-mat-slot { width: 26px; height: 26px; flex-shrink: 0; }
.body-mat-slot :deep(.wx-slot__img) { width: 84%; height: 84%; }

.body-invest-row { display: flex; justify-content: center; flex: none; margin-top: 2px; }
.body-invest-btn { width: 204px; max-width: 100%; height: 34px; min-height: 32px; font-size: 14.5px; margin: 0 auto; }
.body-invest-btn.is-pouring { opacity: 0.92; }

@media (max-width: 960px) {
  .body-details-wrap,
  .body-details-card {
    height: auto;
    flex: none;
  }
  .body-middle {
    flex: none;
    overflow-y: visible;
    max-height: none;
  }
}
</style>
