<script setup lang="ts">
// Pure 2-tab Heart Method (Tam Phap) container: Van Hanh (1+3 orbit) | Tam Phap (Skill Tree & Timed Study).
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip } from '@/composables/useTooltip'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import TamPhapSkillTreeTab from './TamPhapSkillTreeTab.vue'
import TamPhapVanHanhTab from './TamPhapVanHanhTab.vue'
import { buildChuThienEmblemTooltip, parseXinfaUiState } from './tamPhapViewModel'

interface Props {
  progression: ProgressionSlice
  playerRealmId: RealmId
  playerSectId: string | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  v3ActionError?: string | null
  v3ActionErrorSeq?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
  (e: 'toggleChuThien'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const activeTab = ref<'van_hanh' | 'tam_phap'>('van_hanh')
const liveOffsetMs = ref(0)
let timerHandle: ReturnType<typeof setInterval> | null = null

const ERROR_FALLBACKS: Readonly<Record<string, string>> = {
  insufficient_skill_casts: 'Chưa đủ lượt thi triển chiêu thức trong giao tranh để lĩnh ngộ bậc kế tiếp.',
  invalid_sub_slot_index: 'Vị trí ô Phụ Tâm Pháp không hợp lệ.',
}

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const contracts = computed<V3OwnerUiContractsBundle | null>(() => props.v3Contracts ?? null)
const xinfaUi = computed(() => (contracts.value ? parseXinfaUiState(contracts.value) : null))
const effectiveNowMs = computed(() => (contracts.value?.generatedAtMs ?? 0) + liveOffsetMs.value)
const isChuThienPaused = computed(
  () => !xinfaUi.value || xinfaUi.value.missingMainScrollWarning || xinfaUi.value.chuThienInsightPerSec <= 0,
)

function onHoverChuThienEmblem(event: MouseEvent | FocusEvent): void {
  if (!xinfaUi.value) return
  showTooltip(
    event.currentTarget as HTMLElement | null,
    buildChuThienEmblemTooltip({ xinfaUi: xinfaUi.value, tr, te }),
  )
}

watch(
  () => props.v3Contracts?.generatedAtMs,
  () => {
    liveOffsetMs.value = 0
  },
)

watch(activeTab, () => {
  hideTooltip()
})

onMounted(() => {
  timerHandle = setInterval(() => {
    if (xinfaUi.value && xinfaUi.value.activeLearningJobs.length > 0) {
      liveOffsetMs.value += 500
    }
  }, 500)
})

onDeactivated(hideTooltip)

onBeforeUnmount(() => {
  hideTooltip()
  if (timerHandle !== null) clearInterval(timerHandle)
})

const errorBannerText = computed(() => {
  if (!props.v3ActionError) return null
  if (props.v3ActionError === 'insufficient_skill_casts' && te('v3.xinfa.ui.errors.insufficient_skill_casts_action')) {
    return t('v3.xinfa.ui.errors.insufficient_skill_casts_action')
  }
  const exactKey = `v3.xinfa.ui.errors.${props.v3ActionError}`
  if (te(exactKey) && !ERROR_FALLBACKS[props.v3ActionError]) return t(exactKey)
  if (te(exactKey)) {
    const candidate = t(exactKey)
    if (!candidate.includes('{')) return candidate
  }
  return ERROR_FALLBACKS[props.v3ActionError] ?? tr('v3.xinfa.ui.errors.unknown_error')
})
watchSystemNotification(errorBannerText, 'error', () => props.v3ActionErrorSeq ?? 0)
</script>

<template>
  <section class="tp-panel" data-testid="heart-method-panel">
    <div class="tp-tabs-bar" role="tablist">
      <div class="tp-mode-tabs">
        <button
          type="button"
          class="tp-mode-tab"
          :class="{ 'is-active': activeTab === 'van_hanh' }"
          data-testid="tp-tab-van-hanh"
          @click="activeTab = 'van_hanh'"
        >
          {{ tr('v3.xinfa.ui.tabVanHanh') }}
        </button>
        <button
          type="button"
          class="tp-mode-tab"
          :class="{ 'is-active': activeTab === 'tam_phap' }"
          data-testid="tp-tab-tam-phap"
          @click="activeTab = 'tam_phap'"
        >
          {{ tr('v3.xinfa.ui.tabTamPhap') }}
        </button>
      </div>
      <button
        v-if="xinfaUi"
        type="button"
        class="tp-permanent-chuthien"
        :class="{ 'is-paused': isChuThienPaused }"
        :aria-label="tr('v3.xinfa.ui.permanentChuThienHeader')"
        data-testid="tp-permanent-chuthien"
        @mouseenter="onHoverChuThienEmblem"
        @focus="onHoverChuThienEmblem"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <svg class="tp-ct-orbit-svg" viewBox="0 0 56 56">
          <circle class="tp-ct-ring-outer" cx="28" cy="28" r="24.5" aria-hidden="true" />
          <g class="tp-ct-orbit-spin" aria-hidden="true">
            <circle class="tp-ct-orb" cx="28" cy="3.5" r="2.7" />
          </g>
          <text
            class="tp-ct-rate"
            x="28"
            y="29"
            text-anchor="middle"
            dominant-baseline="central"
            paint-order="stroke"
          >
            {{ isChuThienPaused ? '0' : xinfaUi.chuThienInsightPerSec.toFixed(2) }}
          </text>
        </svg>
      </button>
    </div>

    <template v-if="contracts">
      <TamPhapVanHanhTab
        v-if="activeTab === 'van_hanh'"
        :v3-contracts="contracts"
        :player-realm-id="playerRealmId"
        :active-sect-id="playerSectId"
        :now-ms="effectiveNowMs"
        @v3-action="emit('v3Action', $event)"
        @toggle-chu-thien="emit('toggleChuThien')"
      />
      <TamPhapSkillTreeTab
        v-else
        :v3-contracts="contracts"
        :active-sect-id="playerSectId"
        :now-ms="effectiveNowMs"
        @v3-action="emit('v3Action', $event)"
      />
    </template>
  </section>
</template>

<style scoped>
.tp-panel {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tp-tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 52px;
  padding: 2px 0;
  flex-shrink: 0;
}

.tp-mode-tabs {
  display: flex;
  gap: 8px;
}

.tp-mode-tab {
  padding: 6px 20px;
  border: 1px solid rgba(178, 138, 67, 0.55);
  border-radius: 4px;
  background: rgba(23, 33, 27, 0.88);
  color: #d8c69e;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
  cursor: pointer;
}

.tp-mode-tab.is-active {
  border-color: #eab94f;
  background: rgba(47, 37, 20, 0.96);
  color: #ffe399;
  box-shadow: 0 2px 6px rgba(48, 37, 25, 0.25);
}

.tp-permanent-chuthien {
  position: relative;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  box-shadow: none;
  cursor: help;
  flex-shrink: 0;
  transition: transform 140ms ease, filter 160ms ease, opacity 160ms ease;
}

.tp-permanent-chuthien:hover,
.tp-permanent-chuthien:focus-visible {
  outline: none;
  transform: scale(1.06);
  filter: brightness(1.08);
}

.tp-permanent-chuthien.is-paused {
  background: transparent;
  box-shadow: none;
  opacity: 0.56;
}

.tp-ct-orbit-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.tp-ct-ring-outer {
  fill: none;
  stroke: #8c5a12;
  stroke-width: 1.7;
  stroke-dasharray: 4 3;
}

.tp-ct-orbit-spin {
  transform-origin: 28px 28px;
  animation: tp-ct-orbit 6s linear infinite;
}

.tp-ct-orb {
  fill: #e8b038;
  stroke: #6e450a;
  stroke-width: 0.85;
  filter: drop-shadow(0 0 2px rgba(212, 152, 34, 0.7));
}

.tp-permanent-chuthien.is-paused .tp-ct-ring-outer {
  stroke: rgba(138, 114, 72, 0.6);
}

.tp-permanent-chuthien.is-paused .tp-ct-orbit-spin {
  animation-play-state: paused;
}

.tp-permanent-chuthien.is-paused .tp-ct-orb {
  fill: #9b8c72;
  stroke: #5e5340;
  filter: none;
}

.tp-ct-rate {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 17px;
  font-weight: 400;
  fill: #14100a;
  stroke: #e7b546;
  stroke-width: 2.8px;
  stroke-linejoin: round;
  letter-spacing: 0.01em;
  pointer-events: none;
}

.tp-permanent-chuthien.is-paused .tp-ct-rate {
  fill: #2a241c;
  stroke: #c7a96a;
}

@keyframes tp-ct-orbit {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tp-ct-orbit-spin {
    animation: none;
  }
}
</style>
