<script setup lang="ts">
// Middle column (39%) of 1:1 Hiep Tich panel: 3-layer Luc Can hexagon radar -> 5 Ngu Khi An seals -> 6 Binh Khi Pho seals (Owner 03).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import {
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  type WeaponMasteryKey,
} from '@/core/stats/CompactRealmCaps'
import {
  wuxiaLucCanSealUrl,
  wuxiaSealStateIconUrl,
  type WuxiaLucCanStatKey,
  type WuxiaSealVisualState,
} from '@/ui/wuxiaChrome'
import {
  CORE_SIX_STAT_KEYS,
  PIANXIANG_ORDER,
  WEAPON_MASTERY_ORDER,
  classifyWeaponMasteryTier,
  formatStatNumber,
  formatStatSourceBreakdown,
  resolveCoreBreakdown,
} from './characterProgressionHelpers'
import LucCanHexagonChart, { type LucCanHexRow } from './LucCanHexagonChart.vue'

const props = defineProps<{
  playerRealmId: RealmId
  baseStats: FiveBaseStats
  equippedWeaponType: WeaponMasteryKey
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const assembled = computed(() => props.v3Contracts?.unitStats.assembled ?? null)
const resolvedRealmId = computed<RealmId>(() => assembled.value?.realmId ?? props.playerRealmId)

const coreStatRows = computed<readonly LucCanHexRow[]>(() => {
  return CORE_SIX_STAT_KEYS.map((key) => {
    const bd = resolveCoreBreakdown(key, assembled.value, props.baseStats, resolvedRealmId.value)
    const cap = Math.max(1, bd.realmCap)
    const isDim = bd.finalTotal <= 1e-6
    const isMaxed = bd.finalTotal >= cap
    const visualState: WuxiaSealVisualState = isDim ? 'dim' : isMaxed ? 'active' : 'normal'
    return {
      key: key as WuxiaLucCanStatKey,
      label: t(`v3.stats.${key}`),
      value: bd.finalTotal,
      baseValue: bd.layer0,
      cap: bd.realmCap,
      visualState,
      icon: wuxiaLucCanSealUrl(key as WuxiaLucCanStatKey, visualState),
      breakdown: bd,
    }
  })
})

function sanitizeStatVal(raw: number | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 0
}

const pianxiangSeals = computed(() => {
  const totals = assembled.value?.pianxiang
  const resists = assembled.value?.pianxiangResists
  const resonance = assembled.value?.pianxiangResonance
  const mainNature = assembled.value?.mainPianxiang ?? null
  const maxRaw = Math.max(0, ...PIANXIANG_ORDER.map((px) => sanitizeStatVal(totals?.[px])))

  return PIANXIANG_ORDER.map((px) => {
    const rawVal = sanitizeStatVal(totals?.[px])
    const rawResist = sanitizeStatVal(resists?.[px] ?? rawVal)
    const mono = resonance?.monoByNature?.[px]
    const isDormant = rawVal <= 1e-6
    const isTiedMax = !isDormant && maxRaw > 1e-6 && Math.abs(rawVal - maxRaw) <= 1e-6
    const isMain = !isDormant && (mainNature === px || isTiedMax)
    const visualState: WuxiaSealVisualState = isDormant ? 'dim' : isMain ? 'active' : 'normal'
    return {
      id: px,
      value: rawVal,
      resist: rawResist,
      activeTier: mono?.activeTier ?? 0,
      nextTier: mono?.nextTier ?? (rawVal < 30 ? 30 : null),
      isDormant,
      isMain,
      visualState,
      icon: wuxiaSealStateIconUrl(`pianxiang-${px}`, visualState),
    }
  })
})

const weaponSeals = computed(() => {
  const cap = GLOBAL_WEAPON_MASTERY_CAP
  const masteries = assembled.value?.weaponMasteries
  const extBonus = assembled.value?.weaponMasteryExtBonus

  return WEAPON_MASTERY_ORDER.map((wk) => {
    const rawValue = sanitizeStatVal(masteries?.[wk])
    const value = Math.round(rawValue)
    const extRate = extBonus?.[wk] ?? Math.min(0.2, 0.001 * rawValue)
    const tierInfo = classifyWeaponMasteryTier(value)
    const isEquipped = props.equippedWeaponType === wk
    const visualState: WuxiaSealVisualState = rawValue <= 1e-6 ? 'dim' : isEquipped ? 'active' : 'normal'
    return {
      id: wk,
      value,
      cap,
      extPct: (extRate * 100).toFixed(1),
      tier: tierInfo.tier,
      isEquipped,
      visualState,
      icon: wuxiaSealStateIconUrl(`weapon-${wk}`, visualState),
    }
  })
})

function onHoverStat(el: HTMLElement, row: LucCanHexRow): void {
  const descKey = `v3.char.coreStatEffectTooltips.${row.key}`
  const effectText = te(descKey) ? t(descKey) : row.label
  const breakdownLine = formatStatSourceBreakdown(row.breakdown, (k, p) => t(k, p))
  showTooltip(el, {
    title: row.label,
    badge: `${formatStatNumber(row.value)} / ${formatStatNumber(row.cap)}`,
    description: `${effectText}\n${breakdownLine}`,
  })
}

function onHoverPianxiang(event: MouseEvent | FocusEvent, seal: (typeof pianxiangSeals.value)[number]): void {
  const label = t(`v3.pianxiang.${seal.id}`)
  const buffKey = `v3.char.pianxiangMono.${seal.id}`
  const extraHint = te(buffKey) ? t(buffKey) : ''
  const nextLabel = seal.nextTier ? `${seal.nextTier}` : t('v3.char.maxThresholdReached')
  showTooltip(event.currentTarget as HTMLElement, {
    title: label,
    badge: seal.isMain ? t('v3.char.mainPianxiangBadge') : undefined,
    description: `${t('v3.char.pianxiangTooltipBody', { val: formatStatNumber(seal.value), resist: formatStatNumber(seal.resist), tier: seal.activeTier, next: nextLabel })}${extraHint ? `\n${extraHint}` : ''}`,
  })
}

function onHoverWeapon(event: MouseEvent | FocusEvent, w: (typeof weaponSeals.value)[number]): void {
  const tierName = t(`v3.char.weaponTiers.${w.tier}`)
  showTooltip(event.currentTarget as HTMLElement, {
    title: t(`v3.weapons.${w.id}`),
    badge: tierName,
    description: t('v3.char.weaponTooltipBody', {
      val: w.value,
      cap: w.cap,
      extPct: w.extPct,
    }),
  })
}

function sealAria(prefix: string, nameKey: string, val: number): string {
  return `${prefix} ${t(nameKey)}: ${formatStatNumber(val)}`
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section class="char-core-col">
    <WuxiaCard :title="t('v3.char.coreTitle')" class="char-core-card">
      <LucCanHexagonChart
        :rows="coreStatRows"
        :realm-cap="GLOBAL_LUC_CAN_TOTAL_CAP"
        @hover-stat="onHoverStat"
        @leave-stat="hideTooltip"
      />
    </WuxiaCard>

    <WuxiaCard :title="t('v3.char.fiveNaturesShort')" class="char-seals-card">
      <div class="char-seal-strip char-seal-strip--five" data-testid="v3-five-natures-seals">
        <button
          v-for="seal in pianxiangSeals"
          :key="seal.id"
          type="button"
          class="seal-emblem-btn"
          :class="[
            `seal-nature--${seal.id}`,
            { 'is-dormant': seal.isDormant, 'is-active': !seal.isDormant, 'is-main': seal.isMain },
          ]"
          :data-seal-state="seal.visualState"
          :data-testid="`pianxiang-seal-${seal.id}`"
          :aria-label="sealAria('', `v3.pianxiang.${seal.id}`, seal.value)"
          @mouseenter="onHoverPianxiang($event, seal)"
          @mouseleave="hideTooltip"
          @focus="onHoverPianxiang($event, seal)"
          @blur="hideTooltip"
        >
          <img class="seal-emblem__img" :src="seal.icon" :alt="t(`v3.pianxiang.${seal.id}`)" />
        </button>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('v3.char.weaponMasteriesShort')" class="char-seals-card">
      <div class="char-seal-strip char-seal-strip--six" data-testid="v3-six-weapons-seals">
        <button
          v-for="w in weaponSeals"
          :key="w.id"
          type="button"
          class="seal-emblem-btn seal-emblem-btn--weapon"
          :class="[`tier-${w.tier}`, { 'is-equipped': w.isEquipped }]"
          :data-seal-state="w.visualState"
          :data-testid="`v3-mastery-${w.id}`"
          :aria-label="sealAria('', `v3.weapons.${w.id}`, w.value)"
          @mouseenter="onHoverWeapon($event, w)"
          @mouseleave="hideTooltip"
          @focus="onHoverWeapon($event, w)"
          @blur="hideTooltip"
        >
          <img class="seal-emblem__img" :src="w.icon" :alt="t(`v3.weapons.${w.id}`)" />
        </button>
      </div>
    </WuxiaCard>
  </section>
</template>

<style scoped>
.char-core-col {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto auto;
  gap: 12px;
  min-height: 0;
}

.char-core-card {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.char-seals-card {
  padding-top: 34px;
  padding-bottom: 12px;
}

.char-seal-strip {
  display: grid;
  align-items: center;
  justify-items: center;
  gap: 6px;
}

.char-seal-strip--five {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.char-seal-strip--six {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.seal-emblem-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  aspect-ratio: 1 / 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  box-shadow: none;
  cursor: pointer;
  transition: transform 150ms ease, filter 160ms ease;
}

.seal-emblem-btn--weapon {
  width: 46px;
  height: 46px;
}

.seal-emblem__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.seal-emblem-btn:hover {
  transform: translateY(-1px) scale(1.06);
  filter: brightness(1.12);
}

.seal-emblem-btn:focus-visible {
  outline: none;
  transform: translateY(-1px) scale(1.06);
  filter: brightness(1.12) drop-shadow(0 0 4px rgba(242, 202, 107, 0.7));
}
</style>
