<script setup lang="ts">
// Single server-wide Consignment Market UI (10% tax, 2% deposit, 48h TTL, 7d mail, 10-15 slots).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import {
  CONSIGNMENT_DEPOSIT_RATE,
  CONSIGNMENT_TAX_RATE,
  type ConsignmentListing,
} from '@/core/contracts/professionEconomy'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  m4NowMs: number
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
    .filter(([, qty]) => qty > 0)
    .sort(([a], [b]) => a.localeCompare(b)),
)

const activePlayerSlotsUsed = computed(
  () =>
    props.m4Snapshot.activeMarketListings.filter((l) => l.sellerId === 'local_player').length,
)

const unclaimedMails = computed(() =>
  props.m4Snapshot.professionEconomy.marketMail.filter((m) => !m.claimed),
)

const previewQty = computed(() =>
  itemKind.value === 'equipment' ? 1 : Math.max(1, Math.trunc(listingQty.value || 1)),
)
const previewTotal = computed(() =>
  previewQty.value * Math.max(1, Math.trunc(listingPrice.value || 1)),
)
const previewDeposit = computed(() =>
  Math.max(1, Math.round(previewTotal.value * CONSIGNMENT_DEPOSIT_RATE)),
)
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

function sellerLabel(sellerId: string): string {
  if (sellerId === 'local_player') return t('market.selfSellerTag')
  const key = `market.seedSellers.${sellerId}`
  return te(key) ? t(key) : sellerId
}

function formatListingLabel(listing: ConsignmentListing): string {
  if (listing.itemKind === 'equipment' && listing.equipmentItem) {
    return `${itemName(listing.equipmentItem.nameKey)} (${t(`heartMethods.rarities.${listing.equipmentItem.rarity}`)})`
  }
  return `${matName(listing.materialId ?? '')} x${listing.quantity}`
}

function submitListing(): void {
  marketOpSeq += 1
  const listingId = `list_${Math.trunc(props.m4NowMs)}_${marketOpSeq}`
  if (itemKind.value === 'equipment') {
    const targetEquipId = selectedEquipId.value || props.equipment.bag[0]?.instanceId || ''
    emit('action', {
      kind: 'market_create_listing',
      listingId,
      itemKind: 'equipment',
      equipmentInstanceId: targetEquipId,
      unitPriceSilver: Math.max(1, Math.trunc(listingPrice.value || 1)),
    })
    return
  }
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
    quantity: previewQty.value,
    unitPriceSilver: Math.max(1, Math.trunc(listingPrice.value || 1)),
  })
}
</script>

<template>
  <div class="market-tab">
    <section class="card">
      <div class="row-between">
        <h3>{{ t('market.title') }}</h3>
        <span class="badge">
          {{ t('market.slotsLabel', { used: activePlayerSlotsUsed, max: m4Snapshot.maxConsignmentSlots }) }}
        </span>
      </div>
      <p class="hint">{{ t('market.lawsSummary') }}</p>

      <div class="form-grid">
        <select v-model="itemKind" class="mini-select" data-testid="select-listing-kind">
          <option value="material">{{ t('market.kindMaterial') }}</option>
          <option value="equipment">{{ t('market.kindEquipment') }}</option>
        </select>

        <select v-if="itemKind === 'material'" v-model="selectedMaterialId" class="mini-select">
          <option v-if="ownedMaterialEntries.length === 0" value="quang_sat">
            {{ matName('quang_sat') }} (0)
          </option>
          <option v-for="[matId, qty] in ownedMaterialEntries" :key="matId" :value="matId">
            {{ matName(matId) }} ({{ qty }})
          </option>
        </select>

        <select v-else v-model="selectedEquipId" class="mini-select">
          <option v-if="equipment.bag.length === 0" value="">{{ t('market.noBagItems') }}</option>
          <option v-for="item in equipment.bag" :key="item.instanceId" :value="item.instanceId">
            {{ itemName(item.nameKey) }} ({{ item.origin }})
          </option>
        </select>

        <label class="mini-label">
          {{ t('market.qtyLabel') }}
          <input
            v-model.number="listingQty"
            type="number"
            min="1"
            :disabled="itemKind === 'equipment'"
            class="num-input"
            data-testid="input-listing-qty"
          />
        </label>

        <label class="mini-label">
          {{ t('market.unitPriceLabel') }}
          <input
            v-model.number="listingPrice"
            type="number"
            min="1"
            class="num-input"
            data-testid="input-listing-price"
          />
        </label>

        <button
          type="button"
          class="act-btn"
          data-testid="btn-market-create-listing"
          @click="submitListing"
        >
          {{ t('market.createListingBtn') }}
        </button>
      </div>
      <p class="hint">
        {{ t('market.feePreview', { total: previewTotal, deposit: previewDeposit, net: previewNet }) }}
      </p>
    </section>

    <section class="card">
      <h3>{{ t('market.activeListingsTitle') }}</h3>
      <div class="list-box">
        <article
          v-for="listing in m4Snapshot.activeMarketListings"
          :key="listing.listingId"
          class="listing-row"
        >
          <div>
            <strong>{{ formatListingLabel(listing) }}</strong>
            <span class="meta">
              | {{ t('market.priceTag', { unit: listing.unitPriceSilver, total: listing.totalPriceSilver }) }}
              | {{ sellerLabel(listing.sellerId) }}
            </span>
          </div>
          <button
            v-if="listing.sellerId === 'local_player'"
            type="button"
            class="act-btn"
            :data-testid="`btn-cancel-listing-${listing.listingId}`"
            @click="emit('action', { kind: 'market_cancel_listing', listingId: listing.listingId })"
          >
            {{ t('market.cancelListingBtn') }}
          </button>
          <button
            v-else
            type="button"
            class="act-btn"
            :data-testid="`btn-buy-listing-${listing.listingId}`"
            @click="emit('action', { kind: 'market_buy_listing', listingId: listing.listingId })"
          >
            {{ t('market.buyListingBtn', { total: listing.totalPriceSilver }) }}
          </button>
        </article>
      </div>
    </section>

    <section class="card" v-if="unclaimedMails.length > 0">
      <h3>{{ t('market.mailTitle') }}</h3>
      <div class="list-box">
        <article v-for="mail in unclaimedMails" :key="mail.mailId" class="listing-row">
          <div>
            <strong>{{ t(`market.mailKinds.${mail.kind}`) }}</strong>
            <span class="meta">
              <template v-if="mail.silverAmount > 0">
                | +{{ mail.silverAmount }} {{ t('professions.silverUnit') }}
              </template>
              <template v-if="mail.refundDepositSilver > 0">
                (+{{ mail.refundDepositSilver }} {{ t('market.depositRefundLabel') }})
              </template>
              <template v-if="mail.materialId">
                | {{ matName(mail.materialId) }} x{{ mail.quantity }}
              </template>
            </span>
          </div>
          <button
            type="button"
            class="act-btn"
            :data-testid="`btn-claim-mail-${mail.mailId}`"
            @click="emit('action', { kind: 'market_claim_mail', mailId: mail.mailId })"
          >
            {{ t('market.claimMailBtn') }}
          </button>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.market-tab {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.card {
  padding: 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.row-between,
.listing-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint,
.meta {
  margin: 0;
  font-size: 11px;
  color: #a9bdb0;
}
.badge {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #485e4f;
  background: #18231d;
  font-size: 11px;
}
.form-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.mini-select,
.num-input {
  padding: 3px 6px;
  border: 1px solid #415147;
  border-radius: 4px;
  background: #121a15;
  color: #efe5cf;
  font-size: 11px;
}
.num-input {
  width: 72px;
}
.mini-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.list-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.listing-row {
  padding: 7px;
  border: 1px solid #2b3a31;
  border-radius: 5px;
  background: #111814;
}
.act-btn {
  padding: 4px 9px;
  border: 1px solid #4c6455;
  border-radius: 4px;
  background: #213027;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
</style>
