<script setup lang="ts">
// Right-column visual octagon item picker & fee-breakdown consignment poster for Cho Ky Gui.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { CONSIGNMENT_TAX_RATE } from '@/core/contracts/professionEconomy'
import { computeConsignmentDepositSilver } from '@/core/market/LocalConsignmentMarket'
import type { M4ActionCommand } from '@/core/orchestration/SessionM4Actions'
import { resolveMaterialSlotVisual, resolveWeaponSlotArtUrl } from '@/ui/wuxiaRewardSlots'

interface Props {
  equipment: EquipmentSlice
  m4NowMs: number
  originId?: string | null
  availableSilver?: number | null
  activeSlotsUsed?: number
  maxSlots?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M4ActionCommand): void }>()
const { t, te } = useI18n()

let marketOpSeq = 1
const itemKind = ref<'material' | 'equipment'>('material')
const selectedMaterialId = ref<string>('quang_sat')
const selectedEquipId = ref<string>('')
const listingQty = ref<number>(1)
const listingPrice = ref<number>(100)

const ownedMaterialEntries = computed(() =>
  Object.entries(props.equipment.materials)
    .filter(([matId, qty]) => qty > 0 && !matId.startsWith('bound_'))
    .sort(([a], [b]) => a.localeCompare(b)),
)

const listableBagItems = computed(() =>
  props.equipment.bag.filter(
    (item) =>
      item.slotId !== 'mount' &&
      !item.isBound &&
      !item.locked &&
      props.equipment.pendingForgePreview?.instanceId !== item.instanceId,
  ),
)

watch(
  ownedMaterialEntries,
  (entries) => {
    if (entries.length === 0) {
      selectedMaterialId.value = 'quang_sat'
      return
    }
    if (!entries.some(([id]) => id === selectedMaterialId.value)) {
      selectedMaterialId.value = entries[0]![0]
    }
  },
  { immediate: true },
)

watch(
  listableBagItems,
  (bag) => {
    if (bag.length === 0) {
      selectedEquipId.value = ''
      return
    }
    if (!bag.some((item) => item.instanceId === selectedEquipId.value)) {
      selectedEquipId.value = bag[0]!.instanceId
    }
  },
  { immediate: true },
)

const maxSelectedMaterialQty = computed(() =>
  Math.max(1, props.equipment.materials[selectedMaterialId.value] ?? 0),
)

function clampMaterialQty(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num) || num < 1) return 1
  return Math.min(Math.trunc(num), maxSelectedMaterialQty.value)
}

watch(itemKind, (nextKind) => {
  if (nextKind === 'equipment') {
    listingQty.value = 1
  } else {
    listingQty.value = clampMaterialQty(listingQty.value)
  }
})

watch([selectedMaterialId, maxSelectedMaterialQty], () => {
  if (itemKind.value === 'material') {
    listingQty.value = clampMaterialQty(listingQty.value)
  }
})

function onQtyInput(event: Event): void {
  if (itemKind.value === 'equipment') {
    listingQty.value = 1
    return
  }
  const inputEl = event.target as HTMLInputElement | null
  const rawStr = inputEl?.value ?? ''
  if (rawStr === '') return
  const parsed = Number(rawStr)
  if (!Number.isFinite(parsed)) return
  const clamped = Math.min(Math.max(1, Math.trunc(parsed)), maxSelectedMaterialQty.value)
  listingQty.value = clamped
  if (inputEl && String(clamped) !== rawStr) {
    inputEl.value = String(clamped)
  }
}

function onQtyBlur(event: Event): void {
  const clamped = itemKind.value === 'equipment' ? 1 : clampMaterialQty(listingQty.value)
  listingQty.value = clamped
  const inputEl = event.target as HTMLInputElement | null
  if (inputEl && inputEl.value !== String(clamped)) {
    inputEl.value = String(clamped)
  }
}
const MAX_UNIT_PRICE_SILVER = 9_999_999

function clampUnitPrice(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(num) || num < 1) return 1
  return Math.min(MAX_UNIT_PRICE_SILVER, Math.trunc(num))
}

function onPriceInput(event: Event): void {
  const inputEl = event.target as HTMLInputElement | null
  const rawStr = inputEl?.value ?? ''
  if (rawStr === '') return
  const parsed = Number(rawStr)
  if (!Number.isFinite(parsed)) return
  const clamped = clampUnitPrice(parsed)
  listingPrice.value = clamped
  if (inputEl && String(clamped) !== rawStr) {
    inputEl.value = String(clamped)
  }
}

function onPriceBlur(event: Event): void {
  const clamped = clampUnitPrice(listingPrice.value)
  listingPrice.value = clamped
  const inputEl = event.target as HTMLInputElement | null
  if (inputEl && inputEl.value !== String(clamped)) {
    inputEl.value = String(clamped)
  }
}

const previewQty = computed(() => {
  if (itemKind.value === 'equipment') return 1
  const raw = Math.max(1, Math.trunc(listingQty.value || 1))
  return Math.min(raw, maxSelectedMaterialQty.value)
})
const previewUnitPrice = computed(() => clampUnitPrice(listingPrice.value))
const previewTotal = computed(() => previewQty.value * previewUnitPrice.value)
const previewDeposit = computed(() =>
  computeConsignmentDepositSilver(previewTotal.value, props.originId),
)
const effectiveSilverBalance = computed(() =>
  typeof props.availableSilver === 'number' && Number.isFinite(props.availableSilver)
    ? Math.max(0, Math.floor(props.availableSilver))
    : Math.max(0, Math.floor(props.equipment.silver)),
)
const hasOpenListingSlot = computed(() =>
  typeof props.maxSlots === 'number' && typeof props.activeSlotsUsed === 'number'
    ? props.activeSlotsUsed < props.maxSlots
    : true,
)
const canPostListing = computed(() => {
  if (!hasOpenListingSlot.value || effectiveSilverBalance.value < previewDeposit.value) return false
  if (!Number.isFinite(listingPrice.value) || Math.trunc(listingPrice.value) < 1) return false
  return itemKind.value === 'equipment'
    ? listableBagItems.value.length > 0 && Boolean(selectedEquipId.value || listableBagItems.value[0])
    : ownedMaterialEntries.value.length > 0 && (props.equipment.materials[selectedMaterialId.value] ?? 0) > 0
})
const previewNet = computed(() =>
  Math.max(0, previewTotal.value - Math.round(previewTotal.value * CONSIGNMENT_TAX_RATE)),
)

function matName(matId: string): string {
  const key = `materials.${matId}`
  return te(key) ? t(key) : matId
}

function itemName(nameKey: string): string {
  return te(nameKey) ? t(nameKey) : nameKey
}

function submitListing(): void {
  marketOpSeq += 1
  const listingId = `list_${Math.trunc(props.m4NowMs)}_${marketOpSeq}`
  if (itemKind.value === 'equipment') {
    listingQty.value = 1
    const targetEquipId = selectedEquipId.value || listableBagItems.value[0]?.instanceId || ''
    emit('action', {
      kind: 'market_create_listing',
      listingId,
      itemKind: 'equipment',
      equipmentInstanceId: targetEquipId,
      unitPriceSilver: previewUnitPrice.value,
    })
    return
  }
  const safeQty = previewQty.value
  listingQty.value = safeQty
  listingPrice.value = previewUnitPrice.value
  const fallbackMat = ownedMaterialEntries.value[0]?.[0] ?? selectedMaterialId.value
  const matId =
    (props.equipment.materials[selectedMaterialId.value] ?? 0) > 0
      ? selectedMaterialId.value
      : fallbackMat
  emit('action', {
    kind: 'market_create_listing',
    listingId,
    itemKind: 'material',
    materialId: matId,
    quantity: safeQty,
    unitPriceSilver: previewUnitPrice.value,
  })
}
</script>

<template>
  <WuxiaCard as="aside" :title="t('market.postTitle')" class="post-card">
    <div class="kind-tabs">
      <WuxiaTabButton
        class="kind-tab-btn"
        :selected="itemKind === 'material'"
        data-testid="btn-listing-kind-material"
        @click="itemKind = 'material'"
      >
        {{ t('market.kindMaterial') }}
      </WuxiaTabButton>
      <WuxiaTabButton
        class="kind-tab-btn"
        :selected="itemKind === 'equipment'"
        data-testid="btn-listing-kind-equipment"
        @click="itemKind = 'equipment'"
      >
        {{ t('market.kindEquipment') }}
      </WuxiaTabButton>
    </div>

    <div class="picker-grid" data-testid="market-item-picker">
      <template v-if="itemKind === 'material'">
        <SlotView
          v-for="[matId, qty] in ownedMaterialEntries"
          :key="matId"
          variant="item"
          size="sm"
          interactive
          :icon="resolveMaterialSlotVisual(matId).icon"
          :rarity="resolveMaterialSlotVisual(matId).rarity"
          :count="qty"
          :selected="selectedMaterialId === matId"
          :label="matName(matId)"
          :description="`${matName(matId)} \u00d7${qty}`"
          :data-testid="`market-pick-mat-${matId}`"
          @click="selectedMaterialId = matId"
        />
        <p v-if="ownedMaterialEntries.length === 0" class="meta">{{ matName('quang_sat') }} (0)</p>
      </template>
      <template v-else>
        <SlotView
          v-for="item in listableBagItems"
          :key="item.instanceId"
          variant="equipment"
          size="sm"
          interactive
          :icon="resolveWeaponSlotArtUrl(item.slotId, item.weaponType, item.templateId, item.tierIndex)"
          :rarity="item.rarity"
          :selected="selectedEquipId === item.instanceId"
          :label="itemName(item.nameKey)"
          :description="t(`heartMethods.rarities.${item.rarity}`)"
          :data-testid="`market-pick-equip-${item.instanceId}`"
          @click="selectedEquipId = item.instanceId"
        />
        <p v-if="listableBagItems.length === 0" class="meta">{{ t('market.noBagItems') }}</p>
      </template>
    </div>

    <div class="input-pair">
      <label class="field-box">
        <span class="field-lbl">{{ t('market.qtyLabel') }}</span>
        <input
          v-model.number="listingQty"
          type="number"
          min="1"
          :max="itemKind === 'equipment' ? 1 : maxSelectedMaterialQty"
          :disabled="itemKind === 'equipment' || ownedMaterialEntries.length === 0"
          class="dark-input"
          data-testid="input-listing-qty"
          @input="onQtyInput"
          @blur="onQtyBlur"
        />
      </label>
      <label class="field-box">
        <span class="field-lbl">{{ t('market.unitPriceLabel') }}</span>
        <input
          v-model.number="listingPrice"
          type="number"
          min="1"
          max="9999999"
          class="dark-input"
          data-testid="input-listing-price"
          @input="onPriceInput"
          @blur="onPriceBlur"
        />
      </label>
    </div>

    <div class="fee-table">
      <div class="fee-row">
        <span>{{ t('market.totalPriceRow') }}</span>
        <strong>{{ previewTotal }} {{ t('professions.silverUnit') }}</strong>
      </div>
      <div class="fee-row">
        <span>{{ t('market.depositRow') }}</span>
        <strong class="amber" data-testid="market-preview-deposit">
          {{ previewDeposit }} {{ t('professions.silverUnit') }}
          <template v-if="previewDeposit === 0 && originId === 'thuong_gia'">
            ({{ t('market.freeDepositThuongGia') }})
          </template>
        </strong>
      </div>
      <div class="fee-row">
        <span>{{ t('market.netAfterTaxRow') }}</span>
        <strong class="emerald">{{ previewNet }} {{ t('professions.silverUnit') }}</strong>
      </div>
    </div>

    <WuxiaActionButton
      class="post-cta"
      :filter-art="false"
      :gold="canPostListing"
      :disabled="!canPostListing"
      data-testid="btn-market-create-listing"
      @click="submitListing"
    >
      {{ t('market.post48hBtn') }}
    </WuxiaActionButton>
  </WuxiaCard>
</template>

<style scoped>
.post-card.wx-card { display: flex; flex-direction: column; gap: 9px; min-height: 0; }
.kind-tabs { display: flex; align-items: center; gap: 6px; }
.kind-tab-btn { flex: 1 1 0; }
.picker-grid {
  display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.3); background: rgba(12, 17, 14, 0.82);
  max-height: 118px; overflow-y: auto; scrollbar-width: none;
}
.picker-grid::-webkit-scrollbar { display: none; }
.input-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.field-box { display: flex; flex-direction: column; gap: 4px; }
.field-lbl { font-size: 11px; color: #d6c5a3; }
.dark-input {
  width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 5px;
  border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(12, 17, 14, 0.92);
  color: #f6e7c4; font-size: 13px; font-weight: 700; text-align: center;
}
.fee-table {
  display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.28); background: rgba(12, 17, 14, 0.78);
  font-size: 11.5px; color: #cbbba0;
}
.fee-row { display: flex; justify-content: space-between; align-items: center; }
.fee-row strong { color: #f6e7c4; font-variant-numeric: tabular-nums; }
.fee-row strong.amber { color: #f4c868; }
.fee-row strong.emerald { color: #74e3b8; }
.post-cta { width: 100%; margin-top: auto; }
.meta { margin: 0; font-size: 11px; color: #bfb093; }
</style>
