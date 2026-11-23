<script setup lang="ts">
// Starter NPC Merchant catalog view enforcing Silver-only gear acquisition (zero mob drops).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MerchantCatalogEntry } from '@/core/contracts/equipment'
import { REALM_IDS, type RealmId } from '@/core/foundation/realm'

interface Props {
  entries: readonly MerchantCatalogEntry[]
  silver: number
  playerRealmId: RealmId
  currentZoneId?: string
  priceMultiplier?: number
  evaluatePrice?: (entryId: string, baseSilver: number) => number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'buyEntry', entryId: string): void }>()
const { t } = useI18n()

const taxStatusVariant = computed<'free_trade' | 'surcharge' | 'discount' | 'standard'>(() => {
  if (props.currentZoneId === 'town_hac_thuy') return 'free_trade'
  const mult = props.priceMultiplier ?? 1
  if (mult > 1) return 'surcharge'
  if (mult < 1) return 'discount'
  return 'standard'
})

const taxStatusText = computed(() => {
  if (taxStatusVariant.value === 'free_trade') return t('merchant.taxStatus.free_trade')
  const pct = Math.abs(Math.round(((props.priceMultiplier ?? 1) - 1) * 100))
  if (taxStatusVariant.value === 'surcharge') return t('merchant.taxStatus.surcharge', { pct })
  if (taxStatusVariant.value === 'discount') return t('merchant.taxStatus.discount', { pct })
  return t('merchant.taxStatus.standard')
})

function resolvePrice(entry: MerchantCatalogEntry): number {
  if (props.evaluatePrice) {
    const evaluated = props.evaluatePrice(entry.entryId, entry.silverPrice)
    if (Number.isFinite(evaluated) && evaluated > 0) return Math.round(evaluated)
  }
  return Math.max(1, Math.round(entry.silverPrice * (props.priceMultiplier ?? 1)))
}

function canAffordAndMeetRealm(entry: MerchantCatalogEntry): boolean {
  if (props.silver < resolvePrice(entry)) return false
  if (!entry.minRealmId) return true
  return REALM_IDS.indexOf(props.playerRealmId) >= REALM_IDS.indexOf(entry.minRealmId)
}
</script>

<template>
  <section class="merchant-panel" data-testid="merchant-panel">
    <header class="merchant-head">
      <h2>{{ t('merchant.title') }}</h2>
      <span class="silver-pill">{{ t('merchant.silverPurse', { silver: Math.floor(silver) }) }}</span>
    </header>
    <p class="no-drop-law">{{ t('merchant.noDropLaw') }}</p>
    <p
      class="tax-badge"
      :class="`is-${taxStatusVariant}`"
      :data-tax-status="taxStatusVariant"
      data-testid="merchant-tax-status-badge"
    >
      {{ taxStatusText }}
    </p>
    <p v-if="priceMultiplier && priceMultiplier !== 1" class="no-drop-law">
      {{ t('merchant.priceMultiplierNote', { mult: priceMultiplier.toFixed(2) }) }}
    </p>

    <div class="catalog-list">
      <article v-for="entry in entries" :key="entry.entryId" class="catalog-row">
        <div>
          <strong>{{ t(entry.nameKey) }}</strong>
          <span class="meta">
            | {{ t(`equipment.slots.${entry.slotId}`) }}
            | {{ t(`heartMethods.rarities.${entry.rarity}`) }}
          </span>
          <span v-if="entry.minRealmId" class="meta">
            | {{ t('merchant.minRealmReq', { realm: t(`realms.${entry.minRealmId}`) }) }}
          </span>
        </div>
        <button
          type="button"
          class="buy-btn"
          :disabled="!canAffordAndMeetRealm(entry)"
          :data-testid="`btn-buy-${entry.entryId}`"
          @click="emit('buyEntry', entry.entryId)"
        >
          {{ t('merchant.buyBtn', { price: resolvePrice(entry) }) }}
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.merchant-panel {
  color: #efe5cf;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.merchant-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #39483e;
  padding-bottom: 6px;
}
.merchant-head h2 {
  margin: 0;
  font-size: 14px;
  color: #f0d285;
}
.no-drop-law,
.meta {
  margin: 0;
  font-size: 11px;
  color: #9cb0a1;
}
.tax-badge {
  margin: 0;
  padding: 5px 8px;
  border-radius: 5px;
  font-size: 11px;
  border: 1px solid #35443a;
  background: #141c17;
  color: #c5d6cb;
}
.tax-badge.is-free_trade {
  border-color: #6ab582;
  background: #13251b;
  color: #9de0b0;
}
.tax-badge.is-surcharge {
  border-color: #a65743;
  background: #2b1814;
  color: #f4b29f;
}
.tax-badge.is-discount {
  border-color: #c29b4a;
  background: #261f12;
  color: #fae19e;
}
.catalog-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.catalog-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 5px;
  border: 1px solid #35443a;
  background: #18201b;
}
.silver-pill {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #8a7342;
  background: #2b2416;
  color: #f6dd9c;
}
.buy-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #8a7342;
  background: #2f2615;
  color: #fae19e;
  cursor: pointer;
}
.buy-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
