<script setup lang="ts">
// 2-column Online P2P Consignment Market UI with Guest-mode Lock Card, Market Mail popover, and Thuong Gia 0% deposit.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import type { EquipmentRarity, EquipmentSlice } from '@/core/contracts/equipment'
import { FIRST_SERVER_CONSIGNMENT_LOCKED } from '@/core/contracts/launchScope'
import type { ConsignmentListing } from '@/core/contracts/professionEconomy'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import { resolveOnlineConsignmentMaxSlots } from '@/services/market/ConsignmentServiceFactory'
import { resolveMaterialSlotVisual, resolveWeaponSlotArtUrl } from '@/ui/wuxiaRewardSlots'
import ConsignmentPostForm from './ConsignmentPostForm.vue'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  m4NowMs: number
  mailPopoverOpen?: boolean
  embedded?: boolean
  onlineSessionActive?: boolean
  onlineUserId?: string | null
  originId?: string | null
  onlineWalletSilver?: number | null
  onlineLoading?: boolean
  onlineBusy?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M4ActionCommand): void
  (e: 'update:mailPopoverOpen', open: boolean): void
}>()
const { t, te } = useI18n()
const DOT_SEP = ' \u00b7 '

const searchQuery = ref('')
const browseKind = ref<'all' | 'material' | 'equipment'>('all')
const sortAsc = ref(true)
const localMailOpen = ref(false)

const browseKindOptions = computed<readonly WuxiaDropdownOption[]>(() => [
  { value: 'all', label: t('market.filterAll') },
  { value: 'material', label: t('market.kindMaterial') },
  { value: 'equipment', label: t('market.kindEquipment') },
])

const isLaunchLocked = FIRST_SERVER_CONSIGNMENT_LOCKED
const isGuestLocked = computed(() => isLaunchLocked || !props.onlineSessionActive)
const isMarketBusy = computed(() => Boolean(props.onlineLoading || props.onlineBusy))
const ownSellerId = computed(() => props.onlineUserId?.trim() || 'local_player')

function emitMarketAction(cmd: M4ActionCommand): void {
  if (isLaunchLocked || isMarketBusy.value) return
  emit('action', cmd)
}
const isMailOpen = computed(() =>
  props.mailPopoverOpen !== undefined ? props.mailPopoverOpen : localMailOpen.value,
)

function toggleMailPopover(): void {
  if (props.mailPopoverOpen !== undefined) emit('update:mailPopoverOpen', !props.mailPopoverOpen)
  else localMailOpen.value = !localMailOpen.value
}

function isOwnListing(listing: ConsignmentListing): boolean {
  return listing.sellerId === ownSellerId.value || listing.sellerId === 'local_player'
}

const activePlayerSlotsUsed = computed(
  () => props.m4Snapshot.activeMarketListings.filter((l) => isOwnListing(l)).length,
)
const effectiveMaxSlots = computed(() =>
  resolveOnlineConsignmentMaxSlots(props.m4Snapshot.professionEconomy.bonusConsignmentSlots),
)
const unifiedSilverBalance = computed(() =>
  typeof props.onlineWalletSilver === 'number' && Number.isFinite(props.onlineWalletSilver)
    ? Math.max(0, Math.floor(props.onlineWalletSilver))
    : Math.max(0, Math.floor(props.equipment.silver)),
)
const cancelListingLabel = computed(() =>
  te('market.cancelListingOnlineBtn')
    ? t('market.cancelListingOnlineBtn')
    : t('market.cancelListingBtn'),
)
const slotsHintTitle = computed(() =>
  te('market.slotsAchievementHint') ? t('market.slotsAchievementHint') : undefined,
)
const unclaimedMails = computed(() =>
  props.m4Snapshot.professionEconomy.marketMail.filter((m) => !m.claimed),
)

function matName(matId: string): string {
  const key = `materials.${matId}`
  return te(key) ? t(key) : matId
}

function itemName(nameKey: string): string {
  return te(nameKey) ? t(nameKey) : nameKey
}

function sellerLabel(sellerId: string): string {
  if (sellerId === ownSellerId.value || sellerId === 'local_player') return t('market.selfSellerTag')
  return sellerId.length > 10 ? `${sellerId.slice(0, 6)}...${sellerId.slice(-4)}` : sellerId
}

function formatListingTitle(listing: ConsignmentListing): string {
  if (listing.itemKind === 'equipment' && listing.equipmentItem) {
    return itemName(listing.equipmentItem.nameKey)
  }
  return `${matName(listing.materialId ?? '')} \u00d7${listing.quantity}`
}

function listingSlotVisual(listing: ConsignmentListing): { icon: string; rarity: EquipmentRarity } {
  if (listing.itemKind === 'equipment') {
    if (listing.equipmentItem) {
      return {
        icon: resolveWeaponSlotArtUrl(
          listing.equipmentItem.slotId,
          listing.equipmentItem.weaponType,
          listing.equipmentItem.templateId,
          listing.equipmentItem.tierIndex,
        ),
        rarity: listing.equipmentItem.rarity,
      }
    }
    return { icon: resolveWeaponSlotArtUrl('weapon'), rarity: 'common' }
  }
  return resolveMaterialSlotVisual(listing.materialId ?? 'quang_sat')
}

function formatHoursLeft(listing: ConsignmentListing): number {
  const expires = listing.expiresAtMs ?? props.m4NowMs + 48 * 3_600_000
  return Math.max(1, Math.ceil((expires - props.m4NowMs) / 3_600_000))
}

const filteredListings = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = props.m4Snapshot.activeMarketListings.filter((l) => {
    if (browseKind.value !== 'all' && l.itemKind !== browseKind.value) return false
    if (!q) return true
    const hay = `${formatListingTitle(l)} ${sellerLabel(l.sellerId)}`.toLowerCase()
    return hay.includes(q)
  })
  return [...list].sort((a, b) =>
    sortAsc.value ? a.totalPriceSilver - b.totalPriceSilver : b.totalPriceSilver - a.totalPriceSilver,
  )
})
</script>

<template>
  <div class="market-shell">
    <!-- Guest / Local Mode Lock Card (v3.2 #2 + A6) -->
    <WuxiaCard
      v-if="isGuestLocked"
      as="section"
      :title="isLaunchLocked ? t('market.launchLock.title') : t('market.guestLock.title')"
      class="guest-lock-card"
      data-testid="consignment-guest-lock-card"
    >
      <p class="guest-lock-lead">
        {{ isLaunchLocked ? t('market.launchLock.description') : t('market.guestLock.description') }}
      </p>
      <span class="guest-lock-badge">
        {{ isLaunchLocked ? t('market.launchLock.badge') : t('market.guestLock.badge') }}
      </span>
    </WuxiaCard>

    <template v-else>
      <div v-if="isMailOpen" class="mail-popover-anchor" data-testid="market-mail-popover">
        <WuxiaCard :title="t('market.mailTitle')" class="mail-popover">
          <div class="mail-popover-bar">
            <span class="meta">{{ t('market.mailBtn', { count: unclaimedMails.length }) }}</span>
            <WuxiaButton variant="secondary" size="sm" data-testid="btn-close-market-mail" @click="toggleMailPopover">
              {{ t('hud.m2.close') }}
            </WuxiaButton>
          </div>
          <div v-if="unclaimedMails.length > 0" class="mail-list">
            <article v-for="mail in unclaimedMails" :key="mail.mailId" class="mail-row">
              <div>
                <strong>{{ t(`market.mailKinds.${mail.kind}`) }}</strong>
                <span class="meta">
                  <template v-if="mail.silverAmount > 0">
                    {{ DOT_SEP }}+{{ mail.silverAmount }} {{ t('professions.silverUnit') }}
                  </template>
                  <template v-if="mail.refundDepositSilver > 0">
                    (+{{ mail.refundDepositSilver }} {{ t('market.depositRefundLabel') }})
                  </template>
                  <template v-if="mail.materialId">
                    {{ DOT_SEP }}{{ matName(mail.materialId) }} &times;{{ mail.quantity }}
                  </template>
                  <template v-if="mail.equipmentItem">
                    {{ DOT_SEP }}{{ itemName(mail.equipmentItem.nameKey) }}
                  </template>
                </span>
              </div>
              <WuxiaActionButton
                :filter-art="false"
                :disabled="isMarketBusy"
                :data-testid="`btn-claim-mail-${mail.mailId}`"
                @click="emitMarketAction({ kind: 'market_claim_mail', mailId: mail.mailId })"
              >
                {{ t('market.claimMailBtn') }}
              </WuxiaActionButton>
            </article>
          </div>
          <p v-else class="meta">{{ t('market.mailEmpty') }}</p>
        </WuxiaCard>
      </div>

      <div class="market-grid">
        <WuxiaCard as="section" class="listings-card">
          <div class="toolbar-row">
            <div class="market-search-plaque">
              <input
                v-model="searchQuery"
                type="search"
                class="search-input"
                :placeholder="t('market.searchPlaceholder')"
                :aria-label="t('market.searchPlaceholder')"
                data-testid="market-search-input"
              />
            </div>
            <WuxiaDropdownButton
              :model-value="browseKind"
              :options="browseKindOptions"
              :label="t('market.filterAll')"
              size="sm"
              select-test-id="market-browse-filter"
              @update:model-value="(val) => (browseKind = val as 'all' | 'material' | 'equipment')"
            />
            <WuxiaActionButton
              :filter-art="true"
              :gold="false"
              class="market-compact-btn"
              data-testid="btn-market-sort"
              @click="sortAsc = !sortAsc"
            >
              {{ sortAsc ? t('market.sortAsc') : t('market.sortDesc') }}
            </WuxiaActionButton>
          </div>

          <div class="slots-meta-row">
            <span class="slot-pill" :title="slotsHintTitle" data-testid="market-slots-count">
              {{ t('market.slotsLabel', { used: activePlayerSlotsUsed, max: effectiveMaxSlots }) }}
            </span>
            <span class="slot-pill" data-testid="market-online-wallet">
              {{ t('market.onlineWalletPill', { silver: unifiedSilverBalance }) }}
            </span>
            <WuxiaButton
              v-if="!embedded"
              variant="secondary"
              size="sm"
              data-testid="btn-toggle-market-mail"
              @click="toggleMailPopover"
            >
              {{ t('market.mailBtn', { count: unclaimedMails.length }) }}
            </WuxiaButton>
          </div>

          <div class="listings-scroll">
            <p v-if="onlineLoading" class="empty-msg">{{ t('merchant.tabs.loadingConsignment') }}</p>
            <article
              v-for="listing in filteredListings"
              :key="listing.listingId"
              class="listing-row"
              :class="{ 'is-own': isOwnListing(listing) }"
            >
              <SlotView
                :variant="listing.itemKind === 'equipment' ? 'equipment' : 'item'"
                size="sm"
                :icon="listingSlotVisual(listing).icon"
                :rarity="listingSlotVisual(listing).rarity"
                :count="listing.quantity"
                :label="formatListingTitle(listing)"
              />
              <div class="listing-copy">
                <div class="listing-title-line">
                  <strong class="listing-name">{{ formatListingTitle(listing) }}</strong>
                  <span v-if="isOwnListing(listing)" class="self-badge">
                    {{ t('market.selfSellerTag') }}
                  </span>
                </div>
                <span class="meta">
                  {{ sellerLabel(listing.sellerId) }}{{ DOT_SEP }}{{ t('market.perUnitShort', { unit: listing.unitPriceSilver }) }}{{ DOT_SEP }}{{ t('market.hoursLeft', { hours: formatHoursLeft(listing) }) }}
                </span>
              </div>
              <WuxiaButton
                v-if="isOwnListing(listing)"
                variant="danger"
                size="sm"
                :disabled="isMarketBusy"
                :data-testid="`btn-cancel-listing-${listing.listingId}`"
                @click="emitMarketAction({ kind: 'market_cancel_listing', listingId: listing.listingId })"
              >
                {{ cancelListingLabel }}
              </WuxiaButton>
              <WuxiaActionButton
                v-else
                :filter-art="false"
                :disabled="isMarketBusy || unifiedSilverBalance < listing.totalPriceSilver"
                :data-testid="`btn-buy-listing-${listing.listingId}`"
                @click="emitMarketAction({ kind: 'market_buy_listing', listingId: listing.listingId })"
              >
                {{ listing.totalPriceSilver }} {{ t('professions.silverUnit') }}
              </WuxiaActionButton>
            </article>
            <p v-if="!onlineLoading && filteredListings.length === 0" class="empty-msg">{{ t('market.noMatchingListings') }}</p>
          </div>
        </WuxiaCard>

        <fieldset class="post-form-fieldset" :disabled="isMarketBusy" data-testid="market-post-form-fieldset">
          <ConsignmentPostForm
            :equipment="equipment"
            :m4-now-ms="m4NowMs"
            :origin-id="originId"
            :available-silver="unifiedSilverBalance"
            :active-slots-used="activePlayerSlotsUsed"
            :max-slots="effectiveMaxSlots"
            @action="emitMarketAction($event)"
          />
        </fieldset>
      </div>
    </template>
  </div>
</template>

<style scoped>
.market-shell { position: relative; display: flex; flex-direction: column; gap: 8px; }
.guest-lock-card.wx-card {
  display: flex; flex-direction: column; gap: 10px; padding: 24px 20px; align-items: flex-start;
  min-height: 280px; justify-content: center;
}
.guest-lock-lead { margin: 0; font-size: 13.5px; color: #f6e7c4; line-height: 1.5; }
.guest-lock-badge {
  padding: 4px 12px; border-radius: 999px; border: 1px solid #d99b43;
  background: rgba(138, 86, 22, 0.28); color: #ffd992; font-size: 11.5px; font-weight: 700;
}
.mail-popover-anchor {
  position: absolute; top: 0; right: 0; z-index: 12; width: min(460px, 100%);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.72); border-radius: 8px;
}
.mail-popover.wx-card { padding: 34px 14px 12px; display: flex; flex-direction: column; gap: 8px; max-height: 280px; overflow-y: auto; background: #141916; }
.mail-popover-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mail-list { display: flex; flex-direction: column; gap: 6px; }
.mail-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 5px; border: 1px solid rgba(178, 138, 67, 0.3); background: rgba(14, 20, 17, 0.85); font-size: 12px; }
.market-grid { display: grid; grid-template-columns: 1.35fr minmax(0, 1fr); gap: 10px; min-height: 416px; }
.post-form-fieldset { display: flex; flex-direction: column; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; }
.post-form-fieldset > * { flex: 1 1 auto; }
.listings-card.wx-card { display: flex; flex-direction: column; gap: 9px; min-height: 0; }
.toolbar-row, .slots-meta-row, .listing-title-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.slots-meta-row { justify-content: space-between; }
.market-search-plaque {
  position: relative;
  isolation: isolate;
  flex: 1 1 160px;
  min-width: 120px;
  height: 36px;
  padding: 1px;
  background: linear-gradient(180deg, rgba(196, 156, 78, 0.72) 0%, rgba(122, 98, 52, 0.85) 100%);
  clip-path: polygon(
    8px 0,
    calc(100% - 8px) 0,
    100% 8px,
    100% calc(100% - 8px),
    calc(100% - 8px) 100%,
    8px 100%,
    0 calc(100% - 8px),
    0 8px
  );
}
.market-search-plaque:focus-within {
  background: linear-gradient(180deg, #f0c45a 0%, #c99a4a 100%);
}
.search-input {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 0 11px;
  border: 0;
  outline: 0;
  background: rgba(11, 16, 13, 0.96);
  color: #f3e4c4;
  font-size: 12.5px;
  clip-path: polygon(
    7px 0,
    calc(100% - 7px) 0,
    100% 7px,
    100% calc(100% - 7px),
    calc(100% - 7px) 100%,
    7px 100%,
    0 calc(100% - 7px),
    0 7px
  );
}
.search-input::placeholder { color: #8f8266; }
.market-compact-btn.wx-action-btn,
.market-compact-btn.wx-action-btn.filter-art {
  flex: 0 0 auto;
  min-height: 36px;
  height: 36px;
  padding: 0 13px;
  font-size: 12px;
  white-space: nowrap;
}
.market-compact-btn.wx-action-btn::before,
.market-compact-btn.wx-action-btn.filter-art::before {
  border-width: 11px 14px;
  border-image-width: 11px 14px;
}
.slot-pill {
  padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.45);
  color: #f6dc93; font-size: 11px; font-weight: 700;
}
.listings-scroll {
  flex: 1 1 auto; max-height: 332px; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none;
  display: flex; flex-direction: column; gap: 7px;
}
.listings-scroll > * { flex-shrink: 0; }
.listings-scroll::-webkit-scrollbar { display: none; }
.listing-row {
  display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.28); background: rgba(15, 21, 18, 0.88);
}
.listing-row.is-own { border-color: #3fa68b; background: rgba(20, 44, 38, 0.72); }
.listing-copy { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.listing-name { font-size: 13px; color: #fff2cf; }
.self-badge {
  padding: 1px 6px; border-radius: 999px; border: 1px solid #46b593;
  background: rgba(63, 166, 139, 0.22); color: #8eead0; font-size: 10px; font-weight: 700;
}
.meta, .empty-msg { margin: 0; font-size: 11px; color: #bfb093; }
</style>
