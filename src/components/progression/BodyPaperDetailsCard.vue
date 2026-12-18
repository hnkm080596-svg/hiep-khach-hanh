<script setup lang="ts">
// Right column (31%) of Luyen The panel (v3.6):
// Zero-scroll compact layout: 1-row 4 resonance seals (Ch.2 Dai Chu Thien & Ch.4 Ngu Khi) with full hover tooltips,
// compact 2-column stat comparison (Left: Next Step | Right: Current Total), pinned Resource row + Action Button.
// Zero Dieu Khi / Ngu Tinh UI.

import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaEnergyTube from '@/components/common/WuxiaEnergyTube.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useTooltip } from '@/composables/useTooltip'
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
  type BodyResonanceChip,
} from './bodyPourChannel'

const ROMAN_TIERS: Readonly<Record<1 | 2 | 3 | 4, string>> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
}

const props = withDefaults(
  defineProps<{
    chapter: BodyChapterKey
    title: string
    identity: string
    nextInCycleHint?: string | null
    progressLabel: string
    progressPct: number
    gainRows: readonly BodyDetailStatRow[]
    totalRows: readonly BodyDetailStatRow[]
    resonanceTitle?: string | null
    resonances: readonly BodyResonanceChip[]
    costInsight: number
    availableInsight: number
    costCombatExp?: number
    availableCombatExp?: number
    actionLabel: string
    actionDisabled: boolean
    isLockedByGate?: boolean
    lockTooltipReason?: string | null
    gateHint: string | null
    pourTargetId?: string
    pour: BodyPourSpec | null
  }>(),
  {
    nextInCycleHint: null,
    resonanceTitle: null,
    costCombatExp: 0,
    availableCombatExp: 0,
    isLockedByGate: false,
    lockTooltipReason: null,
    pourTargetId: '',
  },
)

const emit = defineEmits<{
  (e: 'invest'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const fallbackTamDacIcon = wuxiaControlUrl('resource-essence-v1')
const tamDacIconSrc = ref(wuxiaSealIconUrl('tam-dac'))
const voHocIconSrc = ref(wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL))
const combatExpTooltipDesc = computed(() =>
  te('hud.currency.combatExpDesc') ? t('hud.currency.combatExpDesc') : undefined,
)
const lockBadgeText = computed(() => trBodyWithFallback(t, te, 'body.chapterLockBadge', 'Chưa Mở'))
const emptyStatText = computed(() => trBodyWithFallback(t, te, 'body.emptyStatPlaceholder', 'Chưa khai mở'))
const maxedStatText = computed(() => trBodyWithFallback(t, te, 'body.maxedStatPlaceholder', 'Đã tối đa'))

function resolveBodyRowRichText(row: BodyDetailStatRow): string {
  return row.statKey === 'neiLi' && row.label === t('v3.stats.neiLi') ? '[[lc:neiLi]]' : row.label
}

function onHoverResonance(event: MouseEvent | FocusEvent, chip: BodyResonanceChip): void {
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: chip.label,
    badge: `${chip.requiredSteps}/${chip.maxSteps}`,
    description: `${chip.requirementText}\n${chip.summary}`,
  })
}

function onHoverInvestLock(event: MouseEvent | FocusEvent): void {
  if (!props.isLockedByGate || !props.lockTooltipReason) return
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: props.title,
    badge: lockBadgeText.value,
    description: props.lockTooltipReason,
  })
}

const navArt = computed(() => {
  const suffix = props.chapter === 'refinement' ? 'ren' : props.chapter === 'meridian' ? 'khai' : 'dan'
  return wuxiaBodyArtUrl(`navigation-${suffix}-lit-v1`)
})

const isPouring = ref(false)
const pourHave = ref<number | null>(null)
const pourCombatExpHave = ref<number | null>(null)
const pourFill = ref<number | null>(null)
const pourLabel = ref<string | null>(null)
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
  pourLabel.value = null
  if (pourVisual) pourVisual.spec = null
}

onBeforeUnmount(() => {
  clearPour()
  hideTooltip()
})
onDeactivated(() => {
  clearPour()
  hideTooltip()
})

watch(
  () => props.chapter,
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
  pourLabel.value = `${Math.round(spec.fillFrom)} / ${cap}`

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
    pourLabel.value = `${Math.round(curFill)} / ${cap}`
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
            <p class="body-identity">{{ identity }}</p>
          </div>
        </div>
        <div class="body-progress-row">
          <span v-if="nextInCycleHint" class="body-next-hint" data-testid="body-next-cycle-hint">{{ nextInCycleHint }}</span>
          <span class="body-progress-value">{{ activePourMatchesTarget ? (pourLabel ?? progressLabel) : progressLabel }}</span>
        </div>
        <WuxiaEnergyTube :fill="activePourMatchesTarget ? (pourFill ?? progressPct) : progressPct" color="#eec76c" />
      </div>

      <div class="body-middle">
        <p v-if="gateHint" class="body-gate" data-testid="body-gate-hint">{{ gateHint }}</p>

        <div
          v-if="resonances.length > 0"
          class="body-resonance-block"
          data-testid="body-resonance-row"
        >
          <h3 v-if="resonanceTitle" class="body-section-title">{{ resonanceTitle }}</h3>
          <div class="body-resonance-seals">
            <button
              v-for="chip in resonances"
              :key="chip.id"
              type="button"
              class="resonance-seal-btn"
              :class="{ done: chip.done }"
              :data-testid="`body-resonance-${chip.id}`"
              :aria-label="chip.label"
              @mouseenter="onHoverResonance($event, chip)"
              @focus="onHoverResonance($event, chip)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <span class="seal-medallion" aria-hidden="true">{{ ROMAN_TIERS[chip.tier] }}</span>
              <span class="seal-name">{{ chip.shortLabel }}</span>
              <span class="seal-step">{{ chip.requiredSteps }}/{{ chip.maxSteps }}</span>
            </button>
          </div>
        </div>

        <div class="body-stats-two-col" data-testid="body-stats-two-col">
          <div class="body-stat-col" data-testid="body-col-gains">
            <h3 class="body-section-title">{{ t('body.gains') }}</h3>
            <dl v-if="gainRows.length > 0" class="body-stat-list">
              <div v-for="row in gainRows" :key="`g-${row.statKey ?? row.label}`">
                <dt><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="resolveBodyRowRichText(row)" /></dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
            <p v-else class="body-stat-empty" data-testid="body-gains-empty">{{ maxedStatText }}</p>
          </div>

          <div class="body-stat-col body-stat-col--right" data-testid="body-col-totals">
            <h3 class="body-section-title">{{ t('body.totalGains') }}</h3>
            <dl v-if="totalRows.length > 0" class="body-stat-list">
              <div v-for="row in totalRows" :key="`t-${row.statKey ?? row.label}`">
                <dt><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="resolveBodyRowRichText(row)" /></dt>
                <dd>{{ row.value }}</dd>
              </div>
            </dl>
            <p v-else class="body-stat-empty" data-testid="body-totals-empty">{{ emptyStatText }}</p>
          </div>
        </div>
      </div>

      <div class="body-footer">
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

        <span
          class="body-invest-lock-wrap"
          :class="{ 'is-locked': isLockedByGate }"
          @mouseenter="onHoverInvestLock"
          @focusin="onHoverInvestLock"
          @mouseleave="hideTooltip"
          @focusout="hideTooltip"
        >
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
        </span>
      </div>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.body-details-wrap { height: 100%; min-height: 0; display: flex; flex-direction: column; margin: 0; }
.body-details-card {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 8px 10px 8px;
  gap: 5px;
  transition: border-color 0.2s ease;
}
.body-details-card.is-pouring { border-color: #f3c860; }
.body-card-head { flex: none; display: flex; flex-direction: column; gap: 3px; }
.body-card-title { display: flex; align-items: center; gap: 7px; }
.body-card-title img { width: 30px; height: 30px; object-fit: contain; flex: none; }
.body-title-stack { min-width: 0; flex: 1; }
.body-card-title h2 {
  margin: 0;
  font-size: 16px;
  color: #f3e4c4;
  line-height: 1.15;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.body-identity {
  margin: 1px 0 0;
  font-size: 11px;
  color: #cbbba0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.body-progress-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: #e8d8b8;
}
.body-next-hint {
  color: #f5cd72;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.body-progress-value { margin-left: auto; flex: none; font-weight: 700; }

.body-middle {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: rgba(196, 154, 76, 0.45) transparent;
}
.body-gate {
  margin: 0;
  padding: 3px 6px;
  border-radius: 4px;
  background: rgba(112, 42, 28, 0.28);
  border: 1px solid rgba(226, 149, 122, 0.35);
  font-size: 10.5px;
  line-height: 1.25;
  color: #f0ab92;
  flex: none;
}

.body-section-title {
  font-size: 11px;
  margin: 0 0 3px;
  color: #d8be82;
  font-weight: 700;
}

.body-resonance-block { flex: none; }
.body-resonance-seals {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.resonance-seal-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 4px 2px;
  border-radius: 5px;
  border: 1px solid rgba(154, 124, 68, 0.42);
  background: rgba(24, 19, 13, 0.78);
  color: #b49e78;
  cursor: pointer;
  transition: border-color 0.14s ease, transform 0.14s ease, background 0.14s ease;
}
.resonance-seal-btn:hover,
.resonance-seal-btn:focus-visible {
  outline: none;
  border-color: #f0c45c;
  transform: translateY(-1px);
}
.resonance-seal-btn.done {
  border-color: #e4be6a;
  background: linear-gradient(155deg, rgba(64, 46, 18, 0.92), rgba(28, 52, 36, 0.88));
  color: #fae8ba;
}
.seal-medallion {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid rgba(188, 152, 82, 0.55);
  background: rgba(46, 36, 20, 0.9);
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 800;
  color: #d6ba7c;
}
.resonance-seal-btn.done .seal-medallion {
  border-color: #ffe392;
  background: radial-gradient(circle, #f7d26c 0%, #a86c14 100%);
  color: #3a1d04;
}
.seal-name {
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.15;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.seal-step {
  font-size: 8.5px;
  opacity: 0.82;
  line-height: 1.1;
}

.body-stats-two-col {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  align-content: start;
}
.body-stat-col {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.body-stat-col--right {
  padding-left: 8px;
  border-left: 1px solid rgba(178, 138, 67, 0.28);
}
.body-stat-list { margin: 0; }
.body-stat-list > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  padding: 2px 0;
  border-bottom: 1px solid rgba(178, 138, 67, 0.2);
  font-size: 11px;
  line-height: 1.25;
  color: #f3e4c4;
}
.body-stat-list dt {
  min-width: 0;
  white-space: normal;
  word-break: break-word;
  line-height: 1.2;
}
.body-stat-list dd {
  margin: 0;
  flex: none;
  font-weight: 700;
  color: #a3d793;
  white-space: nowrap;
}
.body-stat-empty {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: #9e8c6e;
  font-style: italic;
}

.body-footer {
  flex: none;
  margin-top: auto;
  padding-top: 4px;
  border-top: 1px solid rgba(178, 138, 67, 0.26);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.body-material-title { font-size: 11px; margin: 0; color: #ebd49e; }
.body-materials {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.body-mat-row {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #a3d793;
  min-width: 0;
  white-space: nowrap;
  transition: color 0.15s ease;
}
.body-mat-row.is-pouring { color: #ffe39a; }
.body-mat-row.is-missing { color: #d98a6f; }
.body-mat-slot { width: 28px; height: 28px; flex-shrink: 0; }
.body-mat-slot :deep(.wx-slot__img) { width: 84%; height: 84%; }

.body-invest-lock-wrap { display: flex; justify-content: center; flex: none; margin-top: 2px; }
.body-invest-lock-wrap.is-locked { cursor: not-allowed; }
.body-invest-lock-wrap :deep(.body-invest-btn:disabled) { pointer-events: none; }
.body-invest-btn { width: 214px; max-width: 100%; height: 36px; min-height: 34px; font-size: 15px; margin: 0 auto; }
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
