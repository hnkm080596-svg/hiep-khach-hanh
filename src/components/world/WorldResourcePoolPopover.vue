<script setup lang="ts">
// Interactive Tra Dao Chuyen Khi popover displaying 3 independent 24h pools (-20% fee, <=30%/day cap).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import type { ResourcePoolKey } from '@/core/economy/ResourcePoolsV3'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { wuxiaHudV3Url } from '@/ui/wuxiaChrome'

export interface ResourcePoolDisplayInfo {
  readonly key: ResourcePoolKey
  readonly current: number
  readonly max: number
  readonly dailyOutPct: number
  readonly dailyInPct: number
}

const props = withDefaults(
  defineProps<{
    readonly pools: readonly ResourcePoolDisplayInfo[]
    readonly moodScore?: number
    readonly moodMultiplier?: number
    readonly feedbackKey?: string | null
    readonly feedbackTone?: 'success' | 'error' | null
  }>(),
  {
    moodScore: 85,
    moodMultiplier: 1.2,
    feedbackKey: null,
    feedbackTone: null,
  },
)

const moodCompact = computed(
  () => `${Math.round(props.moodScore ?? 85)}/100 (${(props.moodMultiplier ?? 1.2).toFixed(2)}x)`,
)

const emit = defineEmits<{
  (e: 'convertPool', payload: {
    readonly fromPool: ResourcePoolKey
    readonly toPool: ResourcePoolKey
    readonly requestedOutPct: number
  }): void
  (e: 'close'): void
}>()

const { t, te } = useI18n()

const fromPool = ref<ResourcePoolKey>('activityEnergy')
const toPool = ref<ResourcePoolKey>('cultivationSpirit')

const POOL_META: Readonly<Record<ResourcePoolKey, { readonly labelKey: string; readonly icon: string }>> = {
  activityEnergy: { labelKey: 'v3.pools.activityEnergy', icon: wuxiaHudV3Url('pool-hoat-luc') },
  cultivationSpirit: { labelKey: 'v3.pools.cultivationSpirit', icon: wuxiaHudV3Url('pool-tinh-luc') },
  combatStamina: { labelKey: 'v3.pools.combatStamina', icon: wuxiaHudV3Url('pool-the-luc') },
}

const PCT_STEPS: readonly number[] = [10, 20, 30]

const isSamePool = computed(() => fromPool.value === toPool.value)

function tr(key: string, fallbackKey: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  return params ? t(fallbackKey, params) : t(fallbackKey)
}

const trHelp = (key: string, params?: Record<string, string | number>): string =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const poolHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('resource_pools', trHelp))

function poolLabel(key: ResourcePoolKey): string {
  return t(POOL_META[key].labelKey)
}

function formatPct(pct01: number): number {
  return Math.min(30, Math.max(0, Math.round(pct01 * 100)))
}
watchSystemNotification(
  () => (props.feedbackKey ? (te(props.feedbackKey) ? t(props.feedbackKey) : props.feedbackKey) : null),
  () => (props.feedbackTone === 'error' ? 'error' : 'success'),
  'pool',
)

function poolFillScaleX(pool: ResourcePoolDisplayInfo): string {
  if (pool.max <= 0) return 'scaleX(0)'
  const ratio = Math.max(0, Math.min(1, pool.current / pool.max))
  return `scaleX(${ratio.toFixed(4)})`
}

function selectSource(key: ResourcePoolKey): void {
  fromPool.value = key
  if (toPool.value === key) {
    toPool.value = key === 'activityEnergy' ? 'cultivationSpirit' : 'activityEnergy'
  }
}
</script>

<template>
  <WuxiaCard
    as="section"
    class="tra-dao-popover"
    data-testid="world-resource-pool-popover"
    role="dialog"
    :aria-label="t('v3.pools.traDaoExchange')"
  >
    <header class="tra-dao-head">
      <div class="tra-dao-title-wrap">
        <strong class="tra-dao-title">{{ tr('hud.traDao.title', 'v3.pools.traDaoExchange') }}</strong>
        <span class="tra-dao-mood-pill" data-testid="popover-mood-pill">
          {{ t('hud.currency.mood') }}: <b>{{ moodCompact }}</b>
        </span>
      </div>
      <div class="tra-dao-head-actions">
        <WuxiaHelpButton :tooltip="poolHelpTooltip" variant="dark" test-id="resource-pool-help-btn" />
        <WuxiaButton variant="secondary" size="sm" data-testid="btn-close-tra-dao" @click="emit('close')">
          {{ t('common.close') }}
        </WuxiaButton>
      </div>
    </header>

    <div class="tra-dao-pools">
      <div
        v-for="pool in pools"
        :key="pool.key"
        class="tra-dao-pool-card"
        :data-testid="`popover-pool-${pool.key}`"
      >
        <div class="tra-dao-pool-top">
          <span class="tra-dao-pool-name">
            <img :src="POOL_META[pool.key].icon" alt="" class="tra-dao-pool-icon" />
            <span>{{ poolLabel(pool.key) }}</span>
          </span>
          <strong>{{ Math.floor(pool.current) }} / {{ pool.max }}</strong>
        </div>
        <div class="tra-dao-track">
          <div class="tra-dao-fill" :class="`is-${pool.key}`" :style="{ transform: poolFillScaleX(pool) }" />
        </div>
        <div class="tra-dao-caps">
          <span>{{ tr('hud.traDao.dailyOut', 'v3.pools.traDaoExchange', { pct: formatPct(pool.dailyOutPct) }) }}</span>
          <span>{{ tr('hud.traDao.dailyIn', 'v3.pools.traDaoExchange', { pct: formatPct(pool.dailyInPct) }) }}</span>
        </div>
      </div>
    </div>

    <div class="tra-dao-exchange-box">
      <div class="tra-dao-selectors">
        <div class="tra-dao-col">
          <span class="tra-dao-col-label">{{ tr('hud.traDao.fromLabel', 'v3.pools.activityEnergy') }}</span>
          <div class="tra-dao-chip-row">
            <button
              v-for="pool in pools"
              :key="`from-${pool.key}`"
              type="button"
              class="tra-dao-chip"
              :class="{ 'is-selected': fromPool === pool.key }"
              :data-testid="`btn-tra-dao-from-${pool.key}`"
              @click="selectSource(pool.key)"
            >
              {{ poolLabel(pool.key) }}
            </button>
          </div>
        </div>
        <div class="tra-dao-col">
          <span class="tra-dao-col-label">{{ tr('hud.traDao.toLabel', 'v3.pools.cultivationSpirit') }}</span>
          <div class="tra-dao-chip-row">
            <button
              v-for="pool in pools"
              :key="`to-${pool.key}`"
              type="button"
              class="tra-dao-chip"
              :class="{ 'is-selected': toPool === pool.key }"
              :disabled="pool.key === fromPool"
              :data-testid="`btn-tra-dao-to-${pool.key}`"
              @click="toPool = pool.key"
            >
              {{ poolLabel(pool.key) }}
            </button>
          </div>
        </div>
      </div>

      <div class="tra-dao-actions">
        <WuxiaActionButton
          v-for="pct in PCT_STEPS"
          :key="pct"
          :filter-art="false"
          :disabled="isSamePool"
          :data-testid="`btn-tra-dao-convert-${pct}`"
          @click="emit('convertPool', { fromPool, toPool, requestedOutPct: pct / 100 })"
        >
          {{ tr('hud.traDao.convertPctBtn', 'v3.pools.traDaoExchange', { pct }) }}
        </WuxiaActionButton>
      </div>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.tra-dao-popover.wx-card {
  position: absolute;
  top: calc(100% + 8px);
  left: 50%;
  right: auto;
  transform: translateX(-50%);
  z-index: 32;
  width: min(448px, 94vw);
  max-width: 448px;
  pointer-events: auto;
  padding: 14px 16px;
  color: #efe5cf;
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.78);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.tra-dao-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-bottom: 1px solid rgba(178, 138, 67, 0.32);
  padding-bottom: 8px;
}

.tra-dao-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.tra-dao-title-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.tra-dao-mood-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(196, 156, 78, 0.45);
  background: rgba(24, 34, 28, 0.86);
  font-size: 11px;
  color: #dfd0ac;
}

.tra-dao-mood-pill b {
  color: #f6dc9b;
}

.tra-dao-title {
  color: #f4d98b;
  font-size: 15px;
}

.tra-dao-pools {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.tra-dao-pool-card {
  padding: 7px 9px;
  border-radius: 6px;
  border: 1px solid #2e3d35;
  background: rgba(20, 29, 25, 0.88);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tra-dao-pool-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}

.tra-dao-pool-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #e6dac3;
}

.tra-dao-pool-icon {
  width: 18px;
  height: 18px;
  object-fit: contain;
}

.tra-dao-track {
  height: 7px;
  border-radius: 999px;
  background: #0b100e;
  overflow: hidden;
  border: 1px solid #28352f;
}

.tra-dao-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  transition: transform 0.15s ease;
}

.tra-dao-fill.is-activityEnergy {
  background: linear-gradient(90deg, #1f8a6e, #5ce0ba);
}

.tra-dao-fill.is-cultivationSpirit {
  background: linear-gradient(90deg, #2b6cb0, #63b3ed);
}

.tra-dao-fill.is-combatStamina {
  background: linear-gradient(90deg, #b7791f, #ecc94b);
}

.tra-dao-caps {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #a9bda9;
}

.tra-dao-exchange-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(178, 138, 67, 0.24);
}

.tra-dao-selectors {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.tra-dao-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.tra-dao-col-label {
  font-size: 12px;
  color: #e4c887;
  font-weight: 700;
}

.tra-dao-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.tra-dao-chip {
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid #3c4d43;
  background: #17201c;
  color: #dcd1ba;
  font-size: 11.5px;
  cursor: pointer;
}

.tra-dao-chip.is-selected {
  border-color: #e8c35a;
  background: #2f2814;
  color: #ffe7a1;
}

.tra-dao-chip:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tra-dao-actions {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.tra-dao-feedback {
  margin: 0;
  font-size: 12px;
  padding: 5px 9px;
  border-radius: 4px;
}

.tra-dao-feedback.is-error {
  background: rgba(126, 46, 33, 0.38);
  color: #f6b5a5;
  border: 1px solid #b54432;
}

.tra-dao-feedback.is-success {
  background: rgba(31, 107, 88, 0.38);
  color: #a6f2d8;
  border: 1px solid #3fa68b;
}
</style>
