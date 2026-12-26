<script setup lang="ts">
// Top-Center unified 3-slice Huyen Kim resource & Shichen clock ribbon.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { ResourcePoolKey } from '@/core/economy/ResourcePoolsV3'
import type { RealmId } from '@/core/foundation/realm'
import { resolveWorldClockSummary } from '@/core/world/WorldClock'
import {
  WUXIA_VO_HOC_SEAL,
  wuxiaControlUrl,
  wuxiaHudV3Url,
  wuxiaSealIconUrl,
} from '@/ui/wuxiaChrome'
import WorldResourcePoolPopover, { type ResourcePoolDisplayInfo } from './WorldResourcePoolPopover.vue'

interface Props {
  activeRealmId: RealmId
  activeSectId: string | null
  equippedTitleId?: string | null
  silver?: number
  insightPool?: number
  combatExp?: number
  v3Contracts?: V3OwnerUiContractsBundle | null
  poolFeedbackKey?: string | null
  poolFeedbackTone?: 'success' | 'error' | null
  poolPopoverOpen?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  equippedTitleId: null,
  silver: 0,
  insightPool: 0,
  combatExp: undefined,
  v3Contracts: null,
  poolFeedbackKey: null,
  poolFeedbackTone: null,
  poolPopoverOpen: undefined,
})

const emit = defineEmits<{
  (e: 'openCharacter'): void
  (e: 'convertPool', payload: {
    readonly fromPool: ResourcePoolKey
    readonly toPool: ResourcePoolKey
    readonly requestedOutPct: number
  }): void
  (e: 'popoverOpenChange', open: boolean): void
}>()

const { t, te } = useI18n()
const stageDensity = useStageDensity()
const headerEl = ref<HTMLElement | null>(null)
const internalPopoverOpen = ref(false)
const effectivePopoverOpen = computed(() =>
  props.poolPopoverOpen !== undefined ? props.poolPopoverOpen : internalPopoverOpen.value,
)

function setPopoverOpen(next: boolean): void {
  internalPopoverOpen.value = next
  emit('popoverOpenChange', next)
}

watch(() => props.poolPopoverOpen, (val) => {
  if (val !== undefined) internalPopoverOpen.value = val
})

function onDocPointerDown(event: PointerEvent): void {
  if (!effectivePopoverOpen.value) return
  if (headerEl.value && !headerEl.value.contains(event.target as Node)) {
    setPopoverOpen(false)
  }
}

onMounted(() => document.addEventListener('pointerdown', onDocPointerDown, true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointerDown, true))

const ribbonCapLeftUrl = wuxiaHudV3Url('ribbon-cap-left')
const ribbonTrackMidUrl = wuxiaHudV3Url('ribbon-track-mid')
const ribbonCapRightUrl = wuxiaHudV3Url('ribbon-cap-right')
const ribbonDividerUrl = wuxiaHudV3Url('ribbon-divider')
const shichenDialUrl = wuxiaHudV3Url('shichen-dial')
const poolActivityUrl = wuxiaHudV3Url('pool-hoat-luc')
const poolSpiritUrl = wuxiaHudV3Url('pool-tinh-luc')
const poolStaminaUrl = wuxiaHudV3Url('pool-the-luc')

const ESSENCE_ICON = wuxiaControlUrl('resource-essence-v1')
const COIN_ICON = wuxiaControlUrl('resource-coin-v1')
const insightIconSrc = ref(wuxiaSealIconUrl('tam-dac'))
const combatExpIconSrc = ref(wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL))

const effectiveCombatExp = computed(() =>
  props.combatExp !== undefined ? props.combatExp : (props.v3Contracts?.hudHeaderAndPools.combatExp ?? 0),
)
const combatExpTitle = computed(() =>
  te('hud.currency.combatExp') ? t('hud.currency.combatExp') : t('hud.combatExpLabel'),
)
void props.activeRealmId
void props.activeSectId
void props.equippedTitleId

function numField(rec: Readonly<Record<string, unknown>> | null | undefined, key: string, fallback: number): number {
  const v = rec?.[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function pctMapField(rec: Readonly<Record<string, unknown>> | null | undefined, mapKey: string, poolKey: ResourcePoolKey): number {
  const m = rec?.[mapKey]
  if (!m || typeof m !== 'object') return 0
  const v = (m as Readonly<Record<string, unknown>>)[poolKey]
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

const poolsSummary = computed<readonly ResourcePoolDisplayInfo[]>(() => {
  const raw = props.v3Contracts?.hudHeaderAndPools.pools ?? null
  return [
    {
      key: 'activityEnergy',
      current: numField(raw, 'activityEnergy', 360),
      max: numField(raw, 'activityEnergyMax', 360),
      dailyOutPct: pctMapField(raw, 'dailyConvertedOutByPool', 'activityEnergy'),
      dailyInPct: pctMapField(raw, 'dailyConvertedInByPool', 'activityEnergy'),
    },
    {
      key: 'cultivationSpirit',
      current: numField(raw, 'cultivationSpirit', 240),
      max: numField(raw, 'cultivationSpiritMax', 240),
      dailyOutPct: pctMapField(raw, 'dailyConvertedOutByPool', 'cultivationSpirit'),
      dailyInPct: pctMapField(raw, 'dailyConvertedInByPool', 'cultivationSpirit'),
    },
    {
      key: 'combatStamina',
      current: numField(raw, 'combatStamina', 480),
      max: numField(raw, 'combatStaminaMax', 480),
      dailyOutPct: pctMapField(raw, 'dailyConvertedOutByPool', 'combatStamina'),
      dailyInPct: pctMapField(raw, 'dailyConvertedInByPool', 'combatStamina'),
    },
  ]
})

const worldClockSummary = computed(
  () => props.v3Contracts?.hudHeaderAndPools.worldClock ?? resolveWorldClockSummary(undefined, undefined),
)

const playedDayCount = computed(() => {
  const raw = props.v3Contracts?.hudHeaderAndPools.playedDayCount
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1
})

const worldClockCompact = computed(() => {
  const c = worldClockSummary.value
  return t('hud.clock.compact', {
    shichen: t(`hud.clock.shichen.${c.shichenId}`),
    phase: t(`hud.clock.phase.${c.phase}`),
  })
})

const worldClockTooltip = computed(() => {
  const c = worldClockSummary.value
  return t('hud.clock.tooltip', {
    day: playedDayCount.value,
    shichen: t(`hud.clock.shichen.${c.shichenId}`),
    phase: t(`hud.clock.phase.${c.phase}`),
  })
})

function formatAmount(val: number): string {
  return Math.max(0, Math.floor(val)).toLocaleString('en-US')
}
</script>

<template>
  <header
    ref="headerEl"
    class="currency-ribbon"
    :data-stage-density="stageDensity"
    data-df-ui
    data-testid="world-currency-ribbon"
  >
    <h1 class="sr-only">{{ t('app.title') }}</h1>

    <div class="ribbon-3slice">
      <img class="ribbon-cap ribbon-cap--left" :src="ribbonCapLeftUrl" alt="" aria-hidden="true" />

      <div class="ribbon-mid" :style="{ backgroundImage: `url('${ribbonTrackMidUrl}')` }">
        <button
          type="button"
          class="ribbon-seg ribbon-seg--pools"
          data-testid="btn-open-tra-dao-popover"
          :title="t('hud.currency.traDaoHint')"
          @click="setPopoverOpen(!effectivePopoverOpen)"
        >
          <span class="pool-item" data-testid="hud-pool-activity">
            <img :src="poolActivityUrl" alt="" class="chip-icon chip-icon--pool" />
            <b>{{ Math.floor(poolsSummary[0]?.current ?? 240) }}/{{ poolsSummary[0]?.max ?? 240 }}</b>
          </span>
          <span class="seal-dot" aria-hidden="true" />
          <span class="pool-item" data-testid="hud-pool-spirit">
            <img :src="poolSpiritUrl" alt="" class="chip-icon chip-icon--pool" />
            <b>{{ Math.floor(poolsSummary[1]?.current ?? 240) }}/{{ poolsSummary[1]?.max ?? 240 }}</b>
          </span>
          <span class="seal-dot" aria-hidden="true" />
          <span class="pool-item" data-testid="hud-pool-stamina">
            <img :src="poolStaminaUrl" alt="" class="chip-icon chip-icon--pool" />
            <b>{{ Math.floor(poolsSummary[2]?.current ?? 480) }}/{{ poolsSummary[2]?.max ?? 480 }}</b>
          </span>
          <span class="chip-plus" aria-hidden="true">+</span>
        </button>

        <img class="ribbon-divider" :src="ribbonDividerUrl" alt="" aria-hidden="true" />

        <div class="ribbon-seg ribbon-seg--num" data-testid="hud-currency-silver" :title="t('hud.currency.silver')">
          <img :src="COIN_ICON" alt="" class="chip-icon" />
          <b class="fixed-amt">{{ formatAmount(silver) }}</b>
        </div>

        <img class="ribbon-divider" :src="ribbonDividerUrl" alt="" aria-hidden="true" />

        <div class="ribbon-seg ribbon-seg--num" data-testid="hud-currency-insight" :title="t('hud.currency.insight')">
          <img :src="insightIconSrc" alt="" class="chip-icon" @error="insightIconSrc = ESSENCE_ICON" />
          <b class="fixed-amt">{{ formatAmount(insightPool) }}</b>
        </div>

        <img class="ribbon-divider" :src="ribbonDividerUrl" alt="" aria-hidden="true" />

        <div class="ribbon-seg ribbon-seg--num" data-testid="hud-currency-combat-exp" :title="combatExpTitle">
          <img :src="combatExpIconSrc" alt="" class="chip-icon" @error="combatExpIconSrc = ESSENCE_ICON" />
          <b class="fixed-amt">{{ formatAmount(effectiveCombatExp) }}</b>
        </div>

        <img class="ribbon-divider" :src="ribbonDividerUrl" alt="" aria-hidden="true" />

        <div
          class="ribbon-seg ribbon-seg--clock"
          data-testid="hud-world-clock"
          :data-shichen="worldClockSummary.shichenId"
          :data-phase="worldClockSummary.phase"
          :title="worldClockTooltip"
        >
          <img :src="shichenDialUrl" alt="" class="shichen-dial-icon" />
          <span class="clock-day">{{ t('hud.clock.dayTag', { day: playedDayCount }) }}</span>
          <span class="seal-dot" aria-hidden="true" />
          <b>{{ worldClockCompact }}</b>
        </div>
      </div>

      <img class="ribbon-cap ribbon-cap--right" :src="ribbonCapRightUrl" alt="" aria-hidden="true" />
    </div>

    <WorldResourcePoolPopover
      v-if="effectivePopoverOpen"
      :pools="poolsSummary"
      :mood-score="v3Contracts?.hudHeaderAndPools?.moodScore ?? 85"
      :mood-multiplier="v3Contracts?.hudHeaderAndPools?.moodMultiplier ?? 1.2"
      :feedback-key="poolFeedbackKey"
      :feedback-tone="poolFeedbackTone"
      @convert-pool="(payload) => emit('convertPool', payload)"
      @close="setPopoverOpen(false)"
    />
  </header>
</template>

<style scoped>
.currency-ribbon {
  position: absolute;
  top: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 26;
  max-width: calc(100% - 460px);
  pointer-events: none;
}

.ribbon-3slice {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 36px;
}

.ribbon-cap {
  height: 100%;
  width: auto;
  flex-shrink: 0;
  object-fit: contain;
  display: block;
  pointer-events: none;
}

.ribbon-cap--left {
  margin-right: -14px;
  z-index: 2;
}

.ribbon-cap--right {
  margin-left: -10px;
  z-index: 2;
}

.ribbon-mid {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 100%;
  padding: 0 12px 0 14px;
  background-repeat: repeat-x;
  background-size: auto 100%;
  background-position: left center;
  color: #f4d98b;
  font-family: var(--hk-font-display);
  font-size: 11px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: auto;
  z-index: 1;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.62);
}

.ribbon-seg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0 2px;
}

button.ribbon-seg {
  cursor: pointer;
  border-radius: 4px;
  transition: filter 140ms ease, background 140ms ease;
}

button.ribbon-seg:hover {
  background: rgba(232, 195, 90, 0.14);
  filter: brightness(1.1);
}

.ribbon-seg--num {
  min-width: 48px;
  justify-content: center;
}

.ribbon-seg--clock {
  padding-right: 4px;
}

.fixed-amt {
  font-family: var(--hk-font-mono);
  font-size: 11px;
  color: #f8ebd0;
  font-weight: 700;
}

.ribbon-seg b {
  color: #f8ebd0;
  font-weight: 700;
}

.ribbon-divider {
  height: 70%;
  width: auto;
  flex-shrink: 0;
  object-fit: contain;
  opacity: 0.92;
  pointer-events: none;
}

.chip-icon {
  width: 15px;
  height: 15px;
  object-fit: contain;
  flex-shrink: 0;
}

.chip-icon--pool {
  width: 17px;
  height: 17px;
}

.shichen-dial-icon {
  width: 34px;
  height: 34px;
  margin: -3px 2px -3px 0;
  object-fit: contain;
  flex-shrink: 0;
  border-radius: 50%;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.75);
}

.pool-item {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.chip-plus {
  margin-left: 1px;
  color: #e8c35a;
  font-weight: 800;
}

.clock-day {
  color: #dfc896;
  font-size: 10.5px;
}

.seal-dot {
  display: inline-block;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgba(232, 195, 90, 0.72);
  flex-shrink: 0;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.currency-ribbon[data-stage-density='compact'] {
  max-width: calc(100% - 430px);
}
.currency-ribbon[data-stage-density='compact'] .ribbon-3slice { height: 33px; }
.currency-ribbon[data-stage-density='compact'] .ribbon-mid { gap: 6px; font-size: 10.5px; }
.currency-ribbon[data-stage-density='compact'] .shichen-dial-icon { width: 31px; height: 31px; }

.currency-ribbon[data-stage-density='tight'] {
  top: 6px;
  max-width: calc(100% - 396px);
}
.currency-ribbon[data-stage-density='tight'] .ribbon-3slice { height: 30px; }
.currency-ribbon[data-stage-density='tight'] .ribbon-mid { gap: 4px; font-size: 9.8px; padding: 0 8px 0 10px; }
.currency-ribbon[data-stage-density='tight'] .fixed-amt { font-size: 10px; }
.currency-ribbon[data-stage-density='tight'] .chip-icon { width: 13px; height: 13px; }
.currency-ribbon[data-stage-density='tight'] .shichen-dial-icon { width: 28px; height: 28px; }
</style>
