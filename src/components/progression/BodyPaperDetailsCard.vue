<script setup lang="ts">
// Right column (31%) of Luyen The panel:
// Lightweight scalar RAF progress/currency feedback for both Tam Dac & Vo Hoc,
// interactive Ch.4 4-resonance tooltips, live Ngu Tinh bar in Ch.2, compact 1-row materials, zero inline banners.
import { computed, inject, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaEnergyTube from '@/components/common/WuxiaEnergyTube.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { MeridianId } from '@/core/body/BodyMeridiansV3'
import { PIANXIANG_IDS, type PianxiangId } from '@/core/pianxiang/pianxiang'
import type { PianxiangResonanceSummary } from '@/core/pianxiang/PianxiangThresholds'
import {
  WUXIA_VO_HOC_SEAL,
  wuxiaBodyArtUrl,
  wuxiaControlUrl,
  wuxiaSealIconUrl,
  wuxiaSealStateIconUrl,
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

export interface UnlockedMeridianDieuKhiItem {
  readonly id: MeridianId
  readonly rank: number
  readonly pianxiang: PianxiangId
}

const props = withDefaults(
  defineProps<{
    chapter: BodyChapterKey
    title: string
    identity: string
    progressLabel: string
    progressPct: number
    gainRows: readonly BodyDetailStatRow[]
    totalRows: readonly BodyDetailStatRow[]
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
    showDieuKhi: boolean
    selectedMeridian?: MeridianId
    activeMeridianPianxiang?: PianxiangId
    unlockedMeridians?: readonly UnlockedMeridianDieuKhiItem[]
    pianxiangResonance?: PianxiangResonanceSummary | null
    pourTargetId?: string
    pour: BodyPourSpec | null
  }>(),
  {
    costCombatExp: 0,
    availableCombatExp: 0,
    isLockedByGate: false,
    lockTooltipReason: null,
    selectedMeridian: undefined,
    activeMeridianPianxiang: 'yang',
    unlockedMeridians: () => [],
    pianxiangResonance: null,
    pourTargetId: '',
  },
)

const emit = defineEmits<{
  (e: 'invest'): void
  (e: 'allocatePianxiang', meridianId: MeridianId, nature: PianxiangId): void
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
const unlockedMeridianRows = computed(() => props.unlockedMeridians ?? [])

const lockBadgeText = computed(() => trBodyWithFallback(t, te, 'body.chapterLockBadge', 'Chưa Mở'))
const nguTinhTitle = computed(() =>
  trBodyWithFallback(t, te, 'body.nguTinhHarmonyTitle', 'Ngũ Tính & Cộng Hưởng (30/70/130/150)'),
)

const natureChips = computed(() => {
  const res = props.pianxiangResonance
  return PIANXIANG_IDS.map((px) => {
    const mono = res?.monoByNature[px]
    const raw = mono?.value ?? 0
    const val = Math.abs(raw - Math.round(raw)) < 0.05 ? Math.round(raw) : Number(raw.toFixed(1))
    return {
      id: px,
      label: t(`v3.pianxiang.${px}`),
      val,
      tier: mono?.activeTier ?? 0,
      nextTier: mono?.nextTier ?? 30,
      pointsToNext: mono?.pointsToNextTier ?? 30,
    }
  })
})

const harmonyReadout = computed(() => {
  const res = props.pianxiangResonance
  if (!res) return trBodyWithFallback(t, te, 'body.nguTinhInactive', 'Mốc Đơn: 30 / 70 / 130 / 150')
  const activeHarmonies = res.harmonies.filter((h) => h.active).map((h) => t(`v3.xinfa.harmonies.${h.id}`))
  if (activeHarmonies.length > 0) return activeHarmonies.join(' · ')
  const bestMono = natureChips.value.reduce((best, cur) => (cur.tier > best.tier ? cur : best), natureChips.value[0]!)
  if (bestMono && bestMono.tier > 0) {
    return `${bestMono.label} · ${t('v3.char.meridianRankLabel', { rank: bestMono.tier })}`
  }
  return trBodyWithFallback(t, te, 'body.nguTinhInactive', 'Mốc Đơn: 30 / 70 / 130 / 150')
})

function resolveBodyRowRichText(row: BodyDetailStatRow): string {
  return row.statKey === 'neiLi' && row.label === 'Nội Lực' ? '[[lc:neiLi]]' : row.label
}

function onHoverDieuKhi(event: MouseEvent | FocusEvent, px: PianxiangId): void {
  const hintKey = `v3.char.pianxiangMono.${px}`
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: t(`v3.pianxiang.${px}`),
    description: te(hintKey) ? t(hintKey) : t(`v3.pianxiang.${px}`),
  })
}

function onHoverResonance(event: MouseEvent | FocusEvent, chip: BodyResonanceChip): void {
  const reqText = trBodyWithFallback(
    t,
    te,
    'body.resonanceRankReq',
    'Yêu cầu cả 5 tạng đạt Bậc {rank}',
    { rank: chip.requiredMinRank },
  )
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: chip.label,
    badge: `Bậc ${chip.requiredMinRank}/4`,
    description: `${reqText}\n${chip.summary}`,
  })
}

function onHoverNatureChip(event: MouseEvent | FocusEvent, chip: (typeof natureChips.value)[number]): void {
  const monoTip = te('v3.char.pianxiangTooltipBody')
    ? t('v3.char.pianxiangTooltipBody', {
        val: chip.val,
        resist: chip.val,
        tier: chip.tier,
        next: chip.nextTier || trBodyWithFallback(t, te, 'body.maxShort', 'Tối đa'),
      })
    : `${chip.label}: ${chip.val} (Bậc ${chip.tier})`
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: chip.label,
    badge: `${chip.val}`,
    description: monoTip,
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
      <div class="body-card-title">
        <img :src="navArt" alt="" />
        <h2>{{ title }}</h2>
      </div>
      <p class="body-identity">{{ identity }}</p>

      <div class="body-progress-value">
        <span>{{ activePourMatchesTarget ? (pourLabel ?? progressLabel) : progressLabel }}</span>
      </div>
      <WuxiaEnergyTube :fill="activePourMatchesTarget ? (pourFill ?? progressPct) : progressPct" color="#eec76c" />

      <div class="body-scroll">
        <p v-if="gateHint" class="body-gate" data-testid="body-gate-hint">{{ gateHint }}</p>

        <div v-if="chapter === 'core' && resonances.length > 0" class="trieu-dan-resonances">
          <h3 class="body-section-title">{{ t('body.resonancesTitle') }}</h3>
          <div class="trieu-dan-resonance-list">
            <button
              v-for="chip in resonances"
              :key="chip.id"
              type="button"
              class="trieu-dan-resonance"
              :class="{ done: chip.done }"
              :data-testid="`body-resonance-${chip.id}`"
              @mouseenter="onHoverResonance($event, chip)"
              @focus="onHoverResonance($event, chip)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <span class="res-head">
                <strong>{{ chip.label }}</strong>
                <em>{{ chip.requiredMinRank }}/4</em>
              </span>
              <span v-if="chip.summary" class="res-summary">{{ chip.summary }}</span>
            </button>
          </div>
        </div>

        <template v-if="gainRows.length > 0">
          <h3 class="body-section-title">{{ t('body.gains') }}</h3>
          <dl class="body-stat-list">
            <div v-for="row in gainRows" :key="`g-${row.statKey ?? row.label}`">
              <dt><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="resolveBodyRowRichText(row)" /></dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>
        </template>

        <template v-if="totalRows.length > 0">
          <h3 class="body-section-title">{{ t('body.totalGains') }}</h3>
          <dl class="body-stat-list">
            <div v-for="row in totalRows" :key="`t-${row.statKey ?? row.label}`">
              <dt><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="resolveBodyRowRichText(row)" /></dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>
        </template>

        <div v-if="chapter === 'meridian'" class="body-ngutinh-summary" data-testid="body-ngutinh-summary">
          <div class="ngutinh-head">
            <h3 class="body-section-title">{{ nguTinhTitle }}</h3>
            <span class="ngutinh-harmony-badge" data-testid="body-ngutinh-harmony">{{ harmonyReadout }}</span>
          </div>
          <div class="ngutinh-chips">
            <button
              v-for="chip in natureChips"
              :key="chip.id"
              type="button"
              class="ngutinh-chip"
              :class="{ active: chip.tier > 0 }"
              :data-testid="`body-ngutinh-${chip.id}`"
              @mouseenter="onHoverNatureChip($event, chip)"
              @focus="onHoverNatureChip($event, chip)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <span>{{ chip.label }}</span>
              <b>{{ chip.val }}</b>
            </button>
          </div>
        </div>

        <div v-if="showDieuKhi && unlockedMeridianRows.length > 0" class="body-dieukhi-box">
          <h3 class="body-section-title">{{ t('v3.char.dieuKhiLabel') }}</h3>
          <div class="body-dieukhi-list" data-testid="body-dieukhi-list">
            <div
              v-for="item in unlockedMeridianRows"
              :key="item.id"
              class="body-dieukhi-item"
              :class="{ 'is-focused': item.id === selectedMeridian }"
              :data-testid="`dieu-khi-row-${item.id}`"
            >
              <div class="body-dieukhi-meta">
                <span class="body-dieukhi-name">{{ t(`v3.meridians.${item.id}`) }}</span>
                <em class="body-dieukhi-rank">{{ t('v3.char.meridianRankLabel', { rank: item.rank }) }}</em>
              </div>
              <div class="body-dieukhi-seals">
                <button
                  v-for="px in PIANXIANG_IDS"
                  :key="px"
                  type="button"
                  class="body-dieukhi-seal-btn"
                  :class="{ 'is-selected': item.pianxiang === px }"
                  :aria-pressed="item.pianxiang === px"
                  :aria-label="`${t(`v3.meridians.${item.id}`)} - ${t(`v3.pianxiang.${px}`)}`"
                  :data-seal-state="item.pianxiang === px ? 'active' : 'dim'"
                  :data-testid="`btn-meridian-pianxiang-${item.id}-${px}`"
                  @click="emit('allocatePianxiang', item.id, px)"
                  @mouseenter="onHoverDieuKhi($event, px)"
                  @focus="onHoverDieuKhi($event, px)"
                  @mouseleave="hideTooltip"
                  @blur="hideTooltip"
                >
                  <img
                    :src="wuxiaSealStateIconUrl(`pianxiang-${px}`, item.pianxiang === px ? 'active' : 'dim')"
                    :alt="t(`v3.pianxiang.${px}`)"
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
        <p v-else-if="chapter === 'meridian' && !isLockedByGate" class="body-dieukhi-hint">
          {{ trBodyWithFallback(t, te, 'body.dieuKhiRequiredHint', 'Đả thông mạch lên Bậc 1 để mở Điều Khí.') }}
        </p>
      </div>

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
    </WuxiaCard>
  </div>
</template>

<style scoped>
.body-details-wrap { height: 100%; min-height: 0; display: flex; flex-direction: column; margin: 0; }
.body-details-card {
  height: 100%; min-height: 0; display: flex; flex-direction: column;
  padding: 10px 12px 10px;
  transition: border-color 0.2s ease;
}
.body-details-card.is-pouring { border-color: #f3c860; }
.body-card-title { display: flex; align-items: center; gap: 8px; flex: none; }
.body-card-title img { width: 34px; height: 34px; object-fit: contain; }
.body-card-title h2 { margin: 0; font-size: 18px; color: #f3e4c4; line-height: 1.15; }
.body-identity { margin: 2px 0 3px; font-size: 12px; color: #cbbba0; flex: none; }
.body-progress-value { display: flex; justify-content: flex-end; font-size: 12px; margin-bottom: 2px; color: #e8d8b8; flex: none; }
.body-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: rgba(196, 154, 76, 0.52) transparent;
  margin-top: 5px;
}
.body-scroll::-webkit-scrollbar { width: 4px; }
.body-scroll::-webkit-scrollbar-track { background: transparent; }
.body-scroll::-webkit-scrollbar-thumb { background: rgba(196, 154, 76, 0.48); border-radius: 999px; }
.body-section-title { font-size: 11.5px; margin: 4px 0 2px; color: #d8be82; }
.body-stat-list { margin: 0 0 2px; }
.body-stat-list > div { display: flex; justify-content: space-between; padding: 1.5px 0; border-bottom: 1px solid #b28a4333; font-size: 12px; color: #f3e4c4; }
.body-stat-list dd { margin: 0; font-weight: 700; color: #a3d793; }

.trieu-dan-resonances { margin: 0 0 4px; }
.trieu-dan-resonance-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; margin-top: 2px; }
.trieu-dan-resonance {
  display: flex; flex-direction: column; align-items: flex-start; gap: 1px; text-align: left;
  padding: 3px 5px; border: 1px solid #8a744466; border-radius: 4px; background: #1c171099;
  color: #b49e78; font-size: 10.5px; cursor: pointer;
}
.trieu-dan-resonance.done { border-color: #e4be6a; background: linear-gradient(135deg, #352711cc, #1f3122bb); color: #f7e5b7; }
.res-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 4px; }
.res-head strong { font-size: 10.5px; font-weight: 700; }
.res-head em { font-style: normal; font-size: 10px; opacity: 0.85; }
.res-summary { font-size: 9.5px; color: #9fc797; line-height: 1.2; }

.body-ngutinh-summary {
  margin: 6px 0 4px; padding: 5px 6px; border-radius: 5px;
  border: 1px solid rgba(178, 138, 67, 0.36); background: rgba(18, 22, 18, 0.72);
}
.ngutinh-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 4px; }
.ngutinh-head .body-section-title { margin: 0; font-size: 11.5px; }
.ngutinh-harmony-badge { font-size: 10.5px; color: #a7d99c; font-weight: 600; }
.ngutinh-chips { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; }
.ngutinh-chip {
  display: flex; flex-direction: column; align-items: center; padding: 2px;
  border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.3); background: rgba(28, 24, 18, 0.8);
  color: #cbbba0; font-size: 10.5px; cursor: pointer;
}
.ngutinh-chip.active { border-color: #e4be6a; color: #ffe7a8; }
.ngutinh-chip b { font-size: 11.5px; color: #f3e4c4; }

.body-dieukhi-box { margin-top: 4px; }
.body-dieukhi-list { display: flex; flex-direction: column; gap: 3px; margin-top: 3px; }
.body-dieukhi-item {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.32);
  background: rgba(14, 20, 17, 0.72);
}
.body-dieukhi-item.is-focused { border-color: #f0c45c; background: rgba(44, 34, 16, 0.85); }
.body-dieukhi-meta { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
.body-dieukhi-name { font-size: 11.5px; font-weight: 700; color: #f0dfbc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.body-dieukhi-rank { font-style: normal; font-size: 10px; color: #ccb27e; white-space: nowrap; }
.body-dieukhi-seals { display: flex; align-items: center; gap: 2.5px; flex-shrink: 0; }
.body-dieukhi-seal-btn {
  display: grid; place-items: center; width: 20px; height: 20px; padding: 1px; border: 1px solid transparent; border-radius: 50%;
  background: transparent; cursor: pointer; opacity: 0.68; transition: transform 120ms ease, opacity 120ms ease, border-color 120ms ease;
}
.body-dieukhi-seal-btn:hover,
.body-dieukhi-seal-btn:focus-visible { outline: none; opacity: 1; transform: scale(1.08); }
.body-dieukhi-seal-btn.is-selected { opacity: 1; border-color: #ffd56e; background: rgba(242, 202, 107, 0.22); }
.body-dieukhi-seal-btn img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.body-dieukhi-hint { margin: 4px 0 0; font-size: 11.5px; color: #bfa97a; }

.body-gate { margin: 2px 0 4px; padding: 4px 6px; border-radius: 4px; background: rgba(112, 42, 28, 0.28); border: 1px solid rgba(226, 149, 122, 0.35); font-size: 11.5px; color: #f0ab92; }

.body-material-title { font-size: 12px; margin: 4px 0 2px; color: #ebd49e; flex: none; }
.body-materials { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: 6px; flex: none; }
.body-mat-row { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #a3d793; min-width: 0; white-space: nowrap; transition: color 0.15s ease; }
.body-mat-row.is-pouring { color: #ffe39a; }
.body-mat-row.is-missing { color: #d98a6f; }
.body-mat-slot { width: 30px; height: 30px; flex-shrink: 0; }
.body-mat-slot :deep(.wx-slot__img) { width: 84%; height: 84%; }

.body-invest-lock-wrap { display: flex; justify-content: center; flex: none; margin-top: 5px; }
.body-invest-lock-wrap.is-locked { cursor: not-allowed; }
.body-invest-lock-wrap :deep(.body-invest-btn:disabled) { pointer-events: none; }
.body-invest-btn { width: 204px; max-width: 100%; height: 38px; min-height: 36px; font-size: 16px; margin: 0 auto; flex: none; }
.body-invest-btn.is-pouring { opacity: 0.92; }

@media (max-width: 960px) {
  .body-details-wrap,
  .body-details-card {
    height: auto;
    flex: none;
  }
  .body-scroll {
    flex: none;
    overflow-y: visible;
    max-height: none;
  }
}
</style>
