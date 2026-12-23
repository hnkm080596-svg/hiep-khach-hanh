<script setup lang="ts">
// 3-column NPC Merchant Guild view: left category filter, center chamfered octagon grid, right Appraisal & comparison.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import type { EquipmentSlice, MerchantCatalogEntry } from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { isZoneTaxPunishExempt } from '@/core/equipment/MerchantPricing'
import type { RealmId } from '@/core/foundation/realm'
import { computeSelfCultivatedBaseStats } from '@/core/stats/SelfCultivatedStats'
import { resolveMerchantScrollId } from '@/data/shops/starterMerchantCatalog'
import { resolveMaterialSlotVisual } from '@/ui/wuxiaRewardSlots'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import {
  DOT_SEP,
  RARITY_COLORS,
  resolveWeaponSlotArtUrl,
  resolveWeaponTypeV3Key,
} from './equipmentUiHelpers'
import {
  buildMerchantComparisonRows,
  evaluateMerchantEntryStatRequirement,
  isMerchantBlueprintEntry,
  isMerchantManualEntry,
  matchesMerchantCategory,
  MERCHANT_CATEGORIES,
  resolveMerchantFlavorKey,
  type MerchantCategoryId,
} from './merchantAppraisalHelpers'

interface Props {
  entries: readonly MerchantCatalogEntry[]
  silver: number
  playerRealmId: RealmId
  currentZoneId?: string
  priceMultiplier?: number
  originId?: string | null
  evaluatePrice?: (entryId: string, baseSilver: number) => number
  equipment?: EquipmentSlice | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  embedded?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'buyEntry', entryId: string): void }>()
const { t, te } = useI18n()

const activeCategory = ref<MerchantCategoryId>('all')
const realmEligibleOnly = ref(false)
const selectedEntryId = ref<string | null>(null)

const taxStatusVariant = computed<'free_trade' | 'surcharge' | 'discount' | 'standard'>(() => {
  if (isZoneTaxPunishExempt(props.currentZoneId)) return 'free_trade'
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

const selfCultivatedStats = computed(
  () => props.v3Contracts?.automaticRealm?.selfStats ?? computeSelfCultivatedBaseStats(null, null, null),
)

function meetsEntryEquipStat(entry: MerchantCatalogEntry): boolean {
  return evaluateMerchantEntryStatRequirement(entry, selfCultivatedStats.value).met
}

const filteredEntries = computed(() =>
  props.entries.filter((entry) => {
    if (!matchesMerchantCategory(entry, activeCategory.value)) return false
    if (realmEligibleOnly.value && !meetsEntryEquipStat(entry)) return false
    return true
  }),
)

watch(
  filteredEntries,
  (list) => {
    if (list.length === 0) {
      selectedEntryId.value = null
      return
    }
    if (!selectedEntryId.value || !list.some((e) => e.entryId === selectedEntryId.value)) {
      selectedEntryId.value = list[0]!.entryId
    }
  },
  { immediate: true },
)

const selectedEntry = computed<MerchantCatalogEntry | null>(
  () => filteredEntries.value.find((e) => e.entryId === selectedEntryId.value) ?? filteredEntries.value[0] ?? null,
)

const selectedStatReq = computed(() =>
  selectedEntry.value ? evaluateMerchantEntryStatRequirement(selectedEntry.value, selfCultivatedStats.value) : null,
)

function categoryCount(categoryId: MerchantCategoryId): number {
  return props.entries.filter((e) => {
    if (!matchesMerchantCategory(e, categoryId)) return false
    if (realmEligibleOnly.value && !meetsEntryEquipStat(e)) return false
    return true
  }).length
}

function resolvePrice(entry: MerchantCatalogEntry): number {
  if (props.evaluatePrice) {
    const evaluated = props.evaluatePrice(entry.entryId, entry.silverPrice)
    if (Number.isFinite(evaluated) && evaluated > 0) return Math.round(evaluated)
  }
  return Math.max(1, Math.round(entry.silverPrice * (props.priceMultiplier ?? 1)))
}

const ownedScrollIds = computed<readonly string[]>(() => {
  const raw = props.v3Contracts?.xinfaAndSkillBar?.ownedScrollIds
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
})

function isEntryAlreadyOwned(entry: MerchantCatalogEntry): boolean {
  const scrollId = resolveMerchantScrollId(entry.entryId)
  return Boolean(scrollId && ownedScrollIds.value.includes(scrollId))
}

function canPurchaseEntry(entry: MerchantCatalogEntry): boolean {
  return !isEntryAlreadyOwned(entry) && props.silver >= resolvePrice(entry)
}

function resolveEntryIcon(entry: MerchantCatalogEntry): string {
  if (isMerchantManualEntry(entry) && entry.iconPath) {
    return entry.iconPath
  }
  const painted = resolveItemIconUrlById(entry.materialId ?? entry.templateId, {
    slotId: entry.slotId,
    weaponType: entry.weaponType,
    tierIndex: entry.tierIndex,
  })
  if (painted) return painted
  if (entry.iconPath) return entry.iconPath
  if (entry.entryKind === 'material') {
    return resolveMaterialSlotVisual(entry.materialId ?? entry.templateId).icon
  }
  return resolveWeaponSlotArtUrl(
    entry.slotId ?? 'weapon',
    entry.weaponType,
    entry.templateId,
    entry.tierIndex,
  )
}

function resolveEntryBackgroundIcon(entry: MerchantCatalogEntry): string | undefined {
  if (isMerchantManualEntry(entry) && entry.slotId === 'weapon' && entry.iconPath) {
    return resolveWeaponSlotArtUrl('weapon', entry.weaponType, entry.templateId, entry.tierIndex)
  }
  return undefined
}

function formatEntrySubtitle(entry: MerchantCatalogEntry): string {
  if (isMerchantManualEntry(entry)) {
    return [t('merchant.categories.manuals'), t(`heartMethods.rarities.${entry.rarity}`)].join(DOT_SEP)
  }
  if (isMerchantBlueprintEntry(entry)) {
    return [t('merchant.categories.blueprints'), t(`realms.${entry.minRealmId ?? 'postnatal'}`)].join(DOT_SEP)
  }
  if (entry.entryKind === 'material') {
    return [t('merchant.categories.seeds'), t(`heartMethods.rarities.${entry.rarity}`)].join(DOT_SEP)
  }
  const slotId = entry.slotId ?? 'weapon'
  const parts = [t(`equipment.slots.${slotId}`)]
  const weaponV3Key = slotId === 'weapon' ? resolveWeaponTypeV3Key(entry.weaponType, entry.templateId) : null
  if (weaponV3Key) {
    const v3Key = `v3.weapons.${weaponV3Key}`
    if (te(v3Key)) parts.push(t(v3Key))
  }
  parts.push(t(`heartMethods.rarities.${entry.rarity}`))
  return parts.join(DOT_SEP)
}

const comparisonRows = computed(() =>
  selectedEntry.value
    ? buildMerchantComparisonRows(
        selectedEntry.value,
        props.equipment,
        (k, p) => (te(k) ? t(k, p ?? {}) : k),
        te,
        ownedScrollIds.value,
        selfCultivatedStats.value,
      )
    : [],
)

const selectedFlavorText = computed(() => {
  if (!selectedEntry.value) return ''
  const key = resolveMerchantFlavorKey(selectedEntry.value)
  return te(key) ? t(key) : ''
})
</script>

<template>
  <section class="merchant-panel" data-testid="merchant-panel">
    <header v-if="!embedded" class="merchant-head">
      <div class="head-meta">
        <span class="paper-pill paper-pill--gold">{{ t('merchant.silverPurse', { silver: Math.floor(silver) }) }}</span>
        <span
          v-if="originId === 'thuong_gia'"
          class="tax-badge is-discount"
          data-testid="merchant-thuong-gia-badge"
        >
          {{ t('merchant.thuongGiaDiscountBadge') }}
        </span>
        <span
          class="tax-badge"
          :class="`is-${taxStatusVariant}`"
          :data-tax-status="taxStatusVariant"
          data-testid="merchant-tax-status-badge"
        >
          {{ taxStatusText }}
        </span>
      </div>
    </header>

    <div class="merchant-grid">
      <!-- Column 1: Category Filter Rail -->
      <aside class="cat-rail">
        <div class="cat-list">
          <WuxiaTabButton
            v-for="cat in MERCHANT_CATEGORIES"
            :key="cat.id"
            class="cat-btn"
            :selected="activeCategory === cat.id"
            :data-testid="`merchant-filter-${cat.id}`"
            @click="activeCategory = cat.id"
          >
            <span>{{ t(cat.labelKey) }}</span>
            <span class="cat-count">{{ categoryCount(cat.id) }}</span>
          </WuxiaTabButton>
        </div>

        <button
          type="button"
          class="realm-toggle-card"
          :class="{ 'is-active': realmEligibleOnly }"
          data-testid="merchant-realm-filter-toggle"
          @click="realmEligibleOnly = !realmEligibleOnly"
        >
          <strong class="realm-toggle-title">
            {{ realmEligibleOnly ? '\u2713 ' : '' }}{{ t('merchant.filterRealmEligible') }}
          </strong>
          <span class="realm-toggle-sub">{{ t('merchant.filterRealmSub') }}</span>
        </button>
      </aside>

      <!-- Column 2: Single-Frame Octagon Slot Grid -->
      <WuxiaCard as="section" :title="t('merchant.gridTitle')" class="goods-card">
        <div v-if="filteredEntries.length > 0" class="octagon-grid" data-testid="merchant-slot-grid">
          <SlotView
            v-for="entry in filteredEntries"
            :key="entry.entryId"
            variant="equipment"
            size="lg"
            interactive
            :icon="resolveEntryIcon(entry)"
            :background-icon="resolveEntryBackgroundIcon(entry)"
            :rarity="entry.rarity"
            :count="resolvePrice(entry)"
            :selected="selectedEntry?.entryId === entry.entryId"
            :locked="isEntryAlreadyOwned(entry)"
            allow-select-when-locked
            :label="t(entry.nameKey)"
            :description="formatEntrySubtitle(entry)"
            :data-testid="`merchant-slot-${entry.entryId}`"
            @click="selectedEntryId = entry.entryId"
          />
        </div>
        <p v-else class="grid-empty" data-testid="merchant-empty-state">{{ t('merchant.emptyCategoryHint') }}</p>
      </WuxiaCard>

      <!-- Column 3: Appraisal & Stat Comparison Inspector -->
      <WuxiaCard as="aside" :title="t('merchant.inspectorTitle')" class="inspector-card" data-testid="merchant-appraisal-card">
        <template v-if="selectedEntry">
          <div class="insp-header">
            <SlotView
              variant="equipment"
              size="md"
              :icon="resolveEntryIcon(selectedEntry)"
              :background-icon="resolveEntryBackgroundIcon(selectedEntry)"
              :rarity="selectedEntry.rarity"
              :label="t(selectedEntry.nameKey)"
              suppress-tooltip
            />
            <div class="insp-title-col">
              <strong class="insp-name" :style="{ color: RARITY_COLORS[selectedEntry.rarity] }">
                {{ t(selectedEntry.nameKey) }}
              </strong>
              <span class="insp-sub">
                <WuxiaRichText :text="formatEntrySubtitle(selectedEntry)" />
              </span>
              <span
                v-if="isEntryAlreadyOwned(selectedEntry)"
                class="owned-manual-badge"
                data-testid="merchant-manual-owned-badge"
              >
                {{ t('merchant.alreadyOwnedBadge') }}
              </span>
            </div>
          </div>

          <div class="compare-box">
            <span class="compare-head">{{ t('merchant.compareHeading') }}</span>
            <div v-for="row in comparisonRows" :key="row.key" class="compare-row">
              <span class="stat-label">{{ row.label }}</span>
              <span class="stat-val">
                {{ row.valueText }}
                <span v-if="row.deltaText" class="stat-delta" :class="`is-${row.direction}`">
                  {{ row.deltaText }}
                </span>
              </span>
            </div>
            <div v-if="selectedStatReq?.statKey" class="compare-row" data-testid="merchant-equip-stat-req">
              <span class="stat-label">{{ t('merchant.equipStatReqLabel') }}</span>
              <span class="stat-val" :class="selectedStatReq.met ? 'is-up' : 'is-down'">
                {{ t(`v3.stats.${selectedStatReq.statKey}`) }} {{ selectedStatReq.requiredValue }}
                ({{ selectedStatReq.currentValue }})
                {{ selectedStatReq.met ? '\u2713' : '\u2717' }}
              </span>
            </div>
          </div>

          <p v-if="selectedFlavorText" class="flavor-copy">
            <WuxiaRichText :text="selectedFlavorText" />
          </p>
          <p v-if="selectedEntry.entryKind === 'equipment'" class="flavor-copy" data-testid="merchant-tier1-variance-hint">
            {{ t('merchant.tier1VarianceHint') }}
          </p>

          <footer class="insp-footer">
            <div class="price-row">
              <span class="price-label">{{ t('merchant.listedPriceLabel') }}</span>
              <strong class="price-val">{{ resolvePrice(selectedEntry) }} {{ t('jianghu.rewards.silver') }}</strong>
            </div>
            <WuxiaActionButton
              class="buy-cta"
              :filter-art="false"
              :gold="canPurchaseEntry(selectedEntry)"
              :disabled="!canPurchaseEntry(selectedEntry)"
              :data-testid="`btn-buy-${selectedEntry.entryId}`"
              @click="emit('buyEntry', selectedEntry.entryId)"
            >
              {{ isEntryAlreadyOwned(selectedEntry) ? t('merchant.alreadyOwnedBtn') : t('merchant.buyNowBtn') }}
            </WuxiaActionButton>
          </footer>
        </template>
        <p v-else class="grid-empty">{{ t('merchant.emptyInspectorHint') }}</p>
      </WuxiaCard>
    </div>
  </section>
</template>

<style scoped>
.merchant-panel {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none;
  display: flex; flex-direction: column; gap: 8px;
}
.merchant-panel > * { flex-shrink: 0; }
.merchant-panel::-webkit-scrollbar { display: none; }
.merchant-head { display: flex; flex-direction: column; gap: 5px; padding-bottom: 6px; border-bottom: 1px solid rgba(178, 138, 67, 0.45); }
.head-meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.paper-pill { padding: 3px 10px; border-radius: 999px; border: 1px solid #b28a43; background: rgba(232, 195, 90, 0.25); color: #5b3e11; font-weight: 700; font-size: 12px; }
.tax-badge { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; border: 1px solid #8a6d38; background: rgba(48, 37, 25, 0.08); color: #302519; }
.tax-badge.is-free_trade { border-color: #2f6f60; background: rgba(47, 111, 96, 0.16); color: #1d5144; }
.tax-badge.is-surcharge { border-color: #993728; background: rgba(181, 68, 50, 0.16); color: #7e2114; }
.tax-badge.is-discount { border-color: #9e7426; background: rgba(232, 195, 90, 0.25); color: #6c4b11; }
.merchant-grid {
  display: grid;
  grid-template-columns: 152px minmax(0, 1fr) 310px;
  gap: 10px;
  min-height: 416px;
}
.cat-rail { display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
.cat-list { display: flex; flex-direction: column; gap: 6px; }
.cat-btn { width: 100%; height: 36px; justify-content: space-between; padding: 0 11px; font-size: 12.5px; }
.cat-count { font-size: 11px; opacity: 0.85; font-variant-numeric: tabular-nums; }
.realm-toggle-card {
  width: 100%; text-align: left; padding: 9px 10px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(20, 26, 22, 0.92);
  color: #d6c5a3; display: flex; flex-direction: column; gap: 3px; cursor: pointer;
}
.realm-toggle-card.is-active { border-color: #46b593; background: rgba(24, 54, 44, 0.92); color: #a3f2d7; }
.realm-toggle-title { font-size: 12px; color: #8be7c9; }
.realm-toggle-sub { font-size: 10.5px; color: #b9aa8e; }
.goods-card.wx-card, .inspector-card.wx-card { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.octagon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
  gap: 10px;
  justify-items: center;
  align-content: start;
  flex: 1 1 auto;
  overflow-y: auto;
  scrollbar-width: none;
  padding: 4px 2px;
}
.octagon-grid::-webkit-scrollbar { display: none; }
.grid-empty { margin: auto; text-align: center; font-size: 12px; color: #bfb093; padding: 18px 8px; }
.insp-header { display: flex; align-items: center; gap: 10px; }
.insp-title-col { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.insp-name { font-size: 15px; line-height: 1.25; }
.insp-sub { font-size: 11.5px; color: #cbbba0; }
.owned-manual-badge { align-self: flex-start; padding: 2px 8px; border-radius: 999px; border: 1px solid #3fa68b; background: rgba(63, 166, 139, 0.18); color: #8be6cb; font-size: 10.5px; font-weight: 700; }
.compare-box {
  padding: 9px 11px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.34); background: rgba(12, 17, 14, 0.86);
  display: flex; flex-direction: column; gap: 6px;
}
.compare-head { font-size: 11px; font-style: italic; color: #bfb093; border-bottom: 1px solid rgba(178, 138, 67, 0.2); padding-bottom: 4px; }
.compare-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; }
.stat-label { color: #d6c5a3; }
.stat-val { color: #f6e7c4; font-weight: 700; font-variant-numeric: tabular-nums; }
.stat-delta { font-size: 11px; margin-left: 3px; }
.is-up { color: #67e0b0; }
.is-down { color: #f07d6a; }
.flavor-copy { margin: 0; font-size: 12px; line-height: 1.5; color: #dfd0b0; }
.insp-footer { margin-top: auto; display: flex; flex-direction: column; gap: 8px; padding-top: 8px; border-top: 1px solid rgba(178, 138, 67, 0.25); }
.price-row { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; }
.price-label { color: #cbbba0; }
.price-val { color: #ffe39c; font-size: 14px; font-variant-numeric: tabular-nums; }
.buy-cta { width: 100%; }
</style>
