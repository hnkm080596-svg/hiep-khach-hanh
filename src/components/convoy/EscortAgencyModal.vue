<script setup lang="ts">
// Wuxia parchment Tieu Cuc modal for 3D PvE Ho Tieu Escort contracts (Gia Hung / Lac Duong).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaModal from '@/components/common/WuxiaModal.vue'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import {
  computeEscortDepositSilver,
  CONVOY_ESCORT_ROUTES,
  type ConvoyEscortRouteDef,
  type ConvoyEscortRouteId,
  type ConvoyEscortSnapshot,
  type ConvoyWaypoint,
} from '@/core/convoy/ConvoyEscortRuntime'
import { getRealmTierIndex, type RealmId } from '@/core/foundation/realm'
import { getOriginPassiveModifiers } from '@/data/character/originsCatalog'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'

interface Props {
  open: boolean
  activityEnergy: number
  activityEnergyMax?: number
  playerRealmId: RealmId
  currentZoneId?: string
  routes?: readonly ConvoyEscortRouteDef[]
  activeEscort?: ConvoyEscortSnapshot | null
  playerSilver?: number
  playerOriginId?: string | null
  silverDailyUsed?: number
  silverDailyCap?: number
  pendingEscrowSilver?: number
}

const props = withDefaults(defineProps<Props>(), {
  activityEnergyMax: 360,
  currentZoneId: 'town_gia_hung',
  routes: () => CONVOY_ESCORT_ROUTES,
  activeEscort: null,
  playerSilver: Number.POSITIVE_INFINITY,
  playerOriginId: null,
  silverDailyUsed: 0,
  silverDailyCap: 0,
  pendingEscrowSilver: 0,
})

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'startEscort', routeId: ConvoyEscortRouteId): void
  (e: 'guideEscortRoad', zoneId: string, position: ConvoyWaypoint): void
  (e: 'abandonEscort'): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const escortHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('escort_agency', tr))

const playerRealmIdx = computed(() => getRealmTierIndex(props.playerRealmId))
const energyCur = computed(() => Math.max(0, Math.floor(props.activityEnergy)))
const energyMax = computed(() => Math.max(1, Math.floor(props.activityEnergyMax)))
const energyPct = computed(() => Math.min(100, Math.max(0, Math.round((energyCur.value / energyMax.value) * 100))))

const hasLiveEscort = computed(() => props.activeEscort?.status === 'in_progress')
const showActiveCard = computed(() => Boolean(props.activeEscort && props.activeEscort.status !== 'idle'))

const escortProgressPct = computed(() =>
  Math.min(100, Math.max(0, Math.round((props.activeEscort?.progress01 ?? 0) * 100))),
)
const cartHpPct = computed(() =>
  Math.min(100, Math.max(0, Math.round((props.activeEscort?.cartHpRatio ?? 0) * 100))),
)

function formatZoneName(zoneId: string | null): string {
  if (!zoneId) return ''
  const worldKey = resolveZoneTitleKey(zoneId)
  if (worldKey && te(worldKey)) return t(worldKey)
  return zoneId
}

const convoyBonusPct = computed(() =>
  props.playerOriginId ? Math.max(0, getOriginPassiveModifiers(props.playerOriginId).convoySilverBonusPct) : 0,
)
const convoyBonusDisplayPct = computed(() => Math.round(convoyBonusPct.value * 100))

function effectiveMaxPayout(route: ConvoyEscortRouteDef): number {
  return Math.max(1, Math.round(route.baseSilverPayout * (1 + convoyBonusPct.value)))
}

const safeSilverDailyCap = computed(() => Math.max(0, Math.floor(props.silverDailyCap ?? 0)))
const safeSilverDailyUsed = computed(() => Math.max(0, Math.floor(props.silverDailyUsed ?? 0)))
const safePendingEscrowSilver = computed(() => Math.max(0, Math.floor(props.pendingEscrowSilver ?? 0)))
const silverDailyRemaining = computed(() => Math.max(0, safeSilverDailyCap.value - safeSilverDailyUsed.value))
const highestRoutePayout = computed(() =>
  props.routes.reduce((max, r) => Math.max(max, effectiveMaxPayout(r)), 0),
)
const showSilverCapNotice = computed(
  () =>
    safeSilverDailyCap.value > 0 &&
    (silverDailyRemaining.value < highestRoutePayout.value || safePendingEscrowSilver.value > 0),
)

function requiredDeposit(route: ConvoyEscortRouteDef): number {
  return props.playerOriginId === 'thuong_gia' ? 0 : computeEscortDepositSilver(route.baseSilverPayout)
}

function isRecommendedRealmMet(route: ConvoyEscortRouteDef): boolean {
  return playerRealmIdx.value >= getRealmTierIndex(route.minRealmId)
}

function canAcceptRoute(route: ConvoyEscortRouteDef): boolean {
  if (hasLiveEscort.value) return false
  if (props.playerSilver < requiredDeposit(route)) return false
  return energyCur.value >= route.activityEnergyCost
}

function routeDisableHint(route: ConvoyEscortRouteDef): string | null {
  if (hasLiveEscort.value) return t('convoy.errors.escortActive')
  const deposit = requiredDeposit(route)
  if (props.playerSilver < deposit) {
    return t('convoy.errors.insufficientDeposit', { deposit })
  }
  if (energyCur.value < route.activityEnergyCost) {
    return t('convoy.errors.insufficientEnergy', { cost: route.activityEnergyCost })
  }
  return null
}

</script>

<template>
  <WuxiaModal
    :open="open"
    variant="paper"
    :title="t('convoy.agencyTitle')"
    :help-tooltip="escortHelpTooltip"
    help-test-id="escort-help-btn"
    width="min(900px, 94%)"
    @close="emit('close')"
  >
    <section class="escort-modal-body" data-testid="escort-agency-modal">
      <header class="escort-top-bar">
        <div class="top-rules-wrap">
          <span class="deposit-rule-pill" data-testid="escort-deposit-rule">{{ t('convoy.depositRule') }}</span>
          <span
            v-if="convoyBonusDisplayPct > 0"
            class="origin-bonus-pill"
            data-testid="escort-merchant-origin-bonus"
          >
            {{ t('convoy.merchantOriginBonusBadge', { pct: convoyBonusDisplayPct }) }}
          </span>
        </div>
        <div class="energy-pill" data-testid="escort-activity-energy">
          <strong class="energy-label">
            {{ t('convoy.activityEnergyShort', { cur: energyCur, max: energyMax }) }}
          </strong>
          <div class="energy-track" aria-hidden="true">
            <span class="energy-fill" :style="{ width: `${energyPct}%` }" />
          </div>
        </div>
      </header>

      <aside
        v-if="showSilverCapNotice"
        class="silver-cap-notice"
        :class="{ 'is-full': silverDailyRemaining <= 0 }"
        data-testid="escort-silver-cap-notice"
      >
        {{
          silverDailyRemaining <= 0
            ? t('convoy.dailySilverCapFullNotice', {
                used: safeSilverDailyUsed,
                cap: safeSilverDailyCap,
                escrow: safePendingEscrowSilver,
              })
            : t('convoy.dailySilverCapPartialNotice', {
                remaining: silverDailyRemaining,
                cap: safeSilverDailyCap,
                escrow: safePendingEscrowSilver,
              })
        }}
      </aside>

      <!-- Active / Recently Settled Escort Progress Card -->
      <article v-if="showActiveCard && activeEscort" class="active-escort-card" data-testid="escort-active-progress">
        <div class="active-head">
          <div class="active-title-wrap">
            <strong class="active-title">
              {{ activeEscort.routeNameKey ? t(activeEscort.routeNameKey) : t('convoy.agencyTitle') }}
            </strong>
            <span
              class="status-pill"
              :class="`is-${activeEscort.status}`"
              data-testid="escort-status-badge"
            >
              {{ t(`convoy.status.${activeEscort.status}`) }}
            </span>
            <span v-if="activeEscort.ambushActive" class="status-pill is-ambush" data-testid="escort-ambush-alert">
              {{ t('convoy.ambushAlert', { count: activeEscort.livingBanditCount }) }}
            </span>
          </div>
          <span class="route-path-meta">
            {{ formatZoneName(activeEscort.originZoneId) }} &rarr; {{ formatZoneName(activeEscort.roadZoneId) }} &rarr;
            {{ formatZoneName(activeEscort.destinationZoneId) }}
          </span>
        </div>

        <div class="meters-grid">
          <div class="meter-block">
            <div class="meter-row">
              <span>{{ t('convoy.cartHpLabel') }}</span>
              <strong data-testid="escort-cart-hp">
                {{ Math.round(activeEscort.cartHp) }} / {{ Math.round(activeEscort.cartMaxHp) }}
              </strong>
            </div>
            <div class="bar-track" aria-hidden="true">
              <span class="bar-fill is-hp" :style="{ width: `${cartHpPct}%` }" />
            </div>
          </div>

          <div class="meter-block">
            <div class="meter-row">
              <span>{{ t('convoy.routeProgressLabel') }}</span>
              <strong data-testid="escort-progress-pct">{{ escortProgressPct }}%</strong>
            </div>
            <div class="bar-track" aria-hidden="true">
              <span class="bar-fill is-progress" :style="{ width: `${escortProgressPct}%` }" />
            </div>
          </div>
        </div>

        <div class="active-foot">
          <span class="route-path-meta">
            {{
              t('convoy.ambushCounter', {
                done: activeEscort.triggeredAmbushCount,
                total: activeEscort.totalAmbushWaves,
              })
            }}
          </span>
          <span
            v-if="activeEscort.status === 'completed' || activeEscort.status === 'cart_broken'"
            class="payout-badge"
            data-testid="escort-settled-payout"
          >
            {{
              t('convoy.settledPayoutLabel', {
                silver: activeEscort.silverPayout,
                deposit: activeEscort.depositReturned,
                lost: activeEscort.depositLost,
              })
            }}
          </span>
          <div v-if="hasLiveEscort" class="active-btns">
            <WuxiaButton
              variant="secondary"
              size="sm"
              data-testid="btn-abandon-escort"
              @click="emit('abandonEscort')"
            >
              {{ t('convoy.abandonBtn') }}
            </WuxiaButton>
          </div>
        </div>
      </article>

      <!-- 3-Tier Escort Routes -->
      <div class="routes-grid" data-testid="escort-routes-list">
        <article
          v-for="route in routes"
          :key="route.routeId"
          class="route-card"
          :class="{ 'is-disabled': !canAcceptRoute(route) }"
          :data-testid="`escort-route-${route.routeId}`"
        >
          <div class="route-head">
            <div class="route-badges">
              <span class="tier-pill" :class="`is-${route.tier}`">
                {{ t(`convoy.tiers.${route.tier}`) }}
              </span>
              <span
                class="realm-pill"
                :class="{ 'is-threat': !isRecommendedRealmMet(route) }"
                :data-testid="!isRecommendedRealmMet(route) ? `escort-threat-seal-${route.routeId}` : undefined"
              >
                {{
                  isRecommendedRealmMet(route)
                    ? t(`realms.${route.minRealmId}`)
                    : t('convoy.threatSealBadge', { realm: t(`realms.${route.minRealmId}`) })
                }}
              </span>
            </div>
            <strong class="route-payout" :data-testid="`escort-payout-${route.routeId}`">
              {{ t('convoy.silverPayoutLabel', { silver: effectiveMaxPayout(route) }) }}
            </strong>
          </div>

          <h4 class="route-title">{{ t(route.nameKey) }}</h4>
          <p class="route-desc">{{ t(route.descriptionKey) }}</p>

          <div class="route-specs">
            <span class="spec-chip">
              {{ formatZoneName(route.originZoneId) }} &rarr; {{ formatZoneName(route.destinationZoneId) }}
            </span>
            <span class="spec-chip" :data-testid="`escort-cost-${route.routeId}`">
              {{ t('convoy.energyCostLabel', { cost: route.activityEnergyCost }) }}
            </span>
            <span class="spec-chip" :data-testid="`escort-deposit-${route.routeId}`">
              {{ t('convoy.depositCostLabel', { deposit: requiredDeposit(route) }) }}
            </span>
            <span class="spec-chip">
              {{ t('convoy.cartSpecLabel', { hp: route.cartMaxHp, waves: route.ambushTriggers01.length }) }}
            </span>
          </div>

          <footer class="route-footer">
            <span v-if="routeDisableHint(route)" class="disable-hint">
              {{ routeDisableHint(route) }}
            </span>
            <span v-else class="ready-hint">{{ t('convoy.readyToDepartHint') }}</span>
            <WuxiaActionButton
              :filter-art="false"
              :gold="canAcceptRoute(route)"
              :disabled="!canAcceptRoute(route)"
              :data-testid="`btn-start-escort-${route.routeId}`"
              @click="emit('startEscort', route.routeId)"
            >
              {{ t('convoy.acceptEscortBtn') }}
            </WuxiaActionButton>
          </footer>
        </article>
      </div>
    </section>
  </WuxiaModal>
</template>

<style scoped>
.escort-modal-body { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; padding: 4px 2px 2px; color: #302519; }
.escort-top-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.top-rules-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.deposit-rule-pill { padding: 4px 10px; border-radius: 6px; border: 1px solid rgba(178, 138, 67, 0.55); background: rgba(255, 243, 212, 0.85); color: #6e4a12; font-size: 11px; font-weight: 600; }
.origin-bonus-pill { padding: 4px 9px; border-radius: 999px; border: 1px solid #9e7430; background: rgba(232, 195, 90, 0.28); color: #64400b; font-size: 11px; font-weight: 700; }
.silver-cap-notice { padding: 7px 11px; border-radius: 6px; border: 1px solid rgba(178, 138, 67, 0.65); background: rgba(255, 246, 220, 0.92); color: #634414; font-size: 11.5px; line-height: 1.4; font-weight: 600; }
.silver-cap-notice.is-full { border-color: rgba(168, 60, 50, 0.65); background: rgba(255, 236, 228, 0.94); color: #7e2119; }
.active-head, .active-foot, .route-head, .route-footer, .meter-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.active-title-wrap, .active-btns, .route-badges, .route-specs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.energy-pill { display: inline-flex; align-items: center; gap: 8px; padding: 4px 11px; border-radius: 999px; border: 1px solid #b28a43; background: rgba(48, 37, 25, 0.92); color: #f7e6c4; }
.energy-label { font-size: 11.5px; font-variant-numeric: tabular-nums; }
.energy-track { width: 88px; height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.16); overflow: hidden; }
.energy-fill { display: block; height: 100%; background: linear-gradient(90deg, #3fa68b, #e8c35a); }
.active-escort-card { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 6px; border: 1.5px solid #9e7430; background: rgba(255, 248, 232, 0.92); box-shadow: inset 0 0 12px rgba(178, 138, 67, 0.18); }
.active-title { font-size: 15px; color: #302519; }
.route-path-meta { font-size: 11.5px; color: #6b5330; font-weight: 600; }
.status-pill { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
.status-pill.is-in_progress { background: rgba(47, 125, 101, 0.18); color: #1b5a46; border: 1px solid #2f7d65; }
.status-pill.is-completed { background: rgba(178, 138, 67, 0.24); color: #6e4a12; border: 1px solid #b28a43; }
.status-pill.is-cart_broken, .status-pill.is-ambush { background: rgba(181, 53, 40, 0.18); color: #8c2016; border: 1px solid #b53528; }
.status-pill.is-abandoned { background: rgba(110, 98, 84, 0.16); color: #5b4d3e; border: 1px solid #8a7a67; }
.meters-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.meter-block { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; }
.bar-track { height: 7px; border-radius: 999px; background: rgba(48, 37, 25, 0.14); overflow: hidden; }
.bar-fill { display: block; height: 100%; }
.bar-fill.is-hp { background: linear-gradient(90deg, #b53528, #44a379); }
.bar-fill.is-progress { background: linear-gradient(90deg, #b28a43, #e6b84c); }
.payout-badge { padding: 3px 10px; border-radius: 999px; border: 1px solid #b28a43; background: #fff3d1; color: #70490f; font-size: 11.5px; font-weight: 700; }
.routes-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.route-card { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border-radius: 6px; border: 1px solid #b28a43; background: rgba(255, 250, 238, 0.9); }
.route-card.is-disabled { opacity: 0.78; }
.tier-pill, .realm-pill { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
.tier-pill.is-normal { background: rgba(47, 125, 101, 0.15); color: #1e5745; border: 1px solid #2f7d65; }
.tier-pill.is-precious { background: rgba(178, 138, 67, 0.22); color: #6e4a12; border: 1px solid #b28a43; }
.tier-pill.is-secret_ledger { background: rgba(154, 48, 38, 0.16); color: #7e2119; border: 1px solid #a83c32; }
.realm-pill { border: 1px solid rgba(110, 86, 48, 0.45); color: #543d1f; background: rgba(235, 220, 188, 0.55); }
.realm-pill.is-threat { border-color: #a83226; color: #8c1e14; background: rgba(181, 53, 40, 0.16); }
.route-payout { font-size: 12.5px; color: #8c5a0d; }
.route-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif); font-size: 21px; font-weight: 400; color: #302519; line-height: 1.32; padding-block: 2px; }
.route-desc { margin: 0; font-size: 11.5px; color: #5b4831; line-height: 1.4; }
.spec-chip { padding: 2px 7px; border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.42); background: rgba(242, 228, 200, 0.6); font-size: 10.5px; font-weight: 600; color: #463421; }
.route-footer { margin-top: auto; padding-top: 7px; border-top: 1px solid rgba(178, 138, 67, 0.35); }
.disable-hint { font-size: 10.5px; color: #9c2b20; font-weight: 600; }
.ready-hint { font-size: 10.5px; color: #266b53; font-weight: 600; }
@media (max-width: 780px) { .routes-grid, .meters-grid { grid-template-columns: 1fr; } }
</style>
