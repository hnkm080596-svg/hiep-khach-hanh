<script setup lang="ts">
// Unified Commerce Hall shell composing NPC Merchant Guild, Online P2P Consignment Market (Guest-locked), and Ma Phu (Mount Merchant).
import { computed, onActivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import MerchantPanel from '@/components/equipment/MerchantPanel.vue'
import MountMerchantModal from '@/components/equipment/MountMerchantModal.vue'
import ProfessionMarketPanel from '@/components/profession/ProfessionMarketPanel.vue'
import type { EquipmentSlice, MerchantCatalogEntry } from '@/core/contracts/equipment'
import { isLocalMaterialOverflow } from '@/core/contracts/professionEconomy'
import { FIRST_SERVER_CONSIGNMENT_LOCKED } from '@/core/contracts/launchScope'
import type { ProfessionHeartMethodDef, ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { isZoneTaxPunishExempt } from '@/core/equipment/MerchantPricing'
import type { RealmId } from '@/core/foundation/realm'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'

type CommerceTab = 'merchant' | 'consignment' | 'mount'

interface Props {
  entries: readonly MerchantCatalogEntry[]
  silver: number
  playerRealmId: RealmId
  currentZoneId?: string
  priceMultiplier?: number
  originId?: string | null
  evaluatePrice?: (entryId: string, baseSilver: number) => number
  m4Snapshot?: M4UiSnapshot | null
  equipment?: EquipmentSlice | null
  m4NowMs?: number
  m4StatusKey?: string | null
  progression?: ProgressionSlice | null
  professionDefs?: readonly ProfessionHeartMethodDef[]
  professionCooldownDaysLeft?: number
  v3Contracts?: V3OwnerUiContractsBundle | null
  onlineSessionActive?: boolean
  onlineUserId?: string | null
  onlineWalletSilver?: number | null
  onlineLoading?: boolean
  initialTab?: CommerceTab
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'buyEntry', entryId: string): void
  (e: 'upgradeMount'): void
  (e: 'selectMount', mountId: string): void
  (e: 'guideZone', zoneId: string): void
  (e: 'm4Action', cmd: M4ActionCommand): void
  (e: 'v3Action', cmd: V3KernelAction): void
}>()

const { t, te } = useI18n()
const overflowMail = computed(() => props.m4Snapshot?.professionEconomy.marketMail.filter(
  (mail) => !mail.claimed && (props.m4NowMs ?? 0) <= mail.expiresAtMs && isLocalMaterialOverflow(mail),
) ?? [])
const lockIconUrl = wuxiaControlUrl('icon-lock-wuxia-v1')
const activeTab = ref<CommerceTab>(props.initialTab ?? 'merchant')
const mailPopoverOpen = ref(false)

const unclaimedMailCount = computed(
  () => props.m4Snapshot?.professionEconomy.marketMail.filter((m) => !m.claimed && !isLocalMaterialOverflow(m)).length ?? 0,
)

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

watch(
  () => props.initialTab,
  (next) => {
    if (next) activeTab.value = next
  },
)

watch(activeTab, () => {
  mailPopoverOpen.value = false
})

onActivated(() => {
  activeTab.value = props.initialTab ?? 'merchant'
  mailPopoverOpen.value = false
})
</script>

<template>
  <section class="commerce-hall" data-testid="commerce-hall-panel">
    <header class="commerce-top-bar">
      <nav class="commerce-subtabs" role="tablist">
        <WuxiaTabButton
          :selected="activeTab === 'merchant'"
          data-testid="commerce-tab-merchant"
          @click="activeTab = 'merchant'"
        >
          {{ t('merchant.tabs.merchant') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'consignment'"
          data-testid="commerce-tab-consignment"
          @click="activeTab = 'consignment'"
        >
          <span class="commerce-tab-label">
            <img
              v-if="FIRST_SERVER_CONSIGNMENT_LOCKED || !onlineSessionActive"
              :src="lockIconUrl"
              alt=""
              aria-hidden="true"
              class="commerce-lock-icon"
            />
            <span>{{ t('merchant.tabs.consignment') }}</span>
            <span v-if="FIRST_SERVER_CONSIGNMENT_LOCKED" class="commerce-not-open-pill" data-testid="consignment-not-open-tag">
              {{ t('merchant.tabs.notOpenTag') }}
            </span>
          </span>
          <span
            v-if="unclaimedMailCount > 0"
            class="commerce-mail-badge"
            data-testid="commerce-mail-badge"
          >
            {{ unclaimedMailCount > 9 ? '9+' : unclaimedMailCount }}
          </span>
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'mount'"
          data-testid="commerce-tab-mount"
          @click="activeTab = 'mount'"
        >
          {{ t('merchant.tabs.mount') }}
        </WuxiaTabButton>
      </nav>

      <div class="commerce-right-meta">
        <template v-if="activeTab === 'merchant'">
          <span
            v-if="originId === 'thuong_gia'"
            class="tax-pill is-discount"
            data-testid="merchant-thuong-gia-badge"
          >
            {{ t('merchant.thuongGiaDiscountBadge') }}
          </span>
          <span
            class="tax-pill"
            :class="`is-${taxStatusVariant}`"
            :data-tax-status="taxStatusVariant"
            data-testid="merchant-tax-status-badge"
          >
            {{ taxStatusText }}
          </span>
        </template>
        <template v-else-if="activeTab === 'consignment' && !FIRST_SERVER_CONSIGNMENT_LOCKED && onlineSessionActive && m4Snapshot">
          <WuxiaButton
            variant="secondary"
            size="sm"
            :active="mailPopoverOpen"
            data-testid="btn-toggle-market-mail"
            @click="mailPopoverOpen = !mailPopoverOpen"
          >
            {{ t('market.mailBtn', { count: unclaimedMailCount }) }}
          </WuxiaButton>
        </template>
        <span class="commerce-silver-pill" data-testid="commerce-silver-balance">
          {{ t('merchant.silverPurse', { silver: Math.floor(silver) }) }}
        </span>
      </div>
    </header>

    <div v-if="activeTab === 'merchant' && overflowMail.length" class="overflow-mail" data-testid="solo-overflow-mail">
      <WuxiaButton
        v-for="mail in overflowMail" :key="mail.mailId" variant="secondary" size="sm"
        data-testid="claim-overflow-mail"
        @click="emit('m4Action', { kind: 'market_claim_mail', mailId: mail.mailId })"
      >
        {{ t('market.claimMailBtn') }} · {{ te(`materials.${mail.materialId}`) ? t(`materials.${mail.materialId}`) : mail.materialId }} ×{{ mail.quantity }}
      </WuxiaButton>
    </div>

    <MerchantPanel
      v-if="activeTab === 'merchant'"
      :entries="entries"
      :silver="silver"
      :player-realm-id="playerRealmId"
      :current-zone-id="currentZoneId"
      :price-multiplier="priceMultiplier"
      :origin-id="originId"
      :evaluate-price="evaluatePrice"
      :equipment="equipment"
      :v3-contracts="v3Contracts"
      :embedded="true"
      @buy-entry="(entryId) => emit('buyEntry', entryId)"
    />

    <MountMerchantModal
      v-else-if="activeTab === 'mount' && equipment"
      :equipment="equipment"
      :current-zone-id="currentZoneId"
      :embedded="true"
      @upgrade-mount="emit('upgradeMount')"
      @select-mount="(mountId) => emit('selectMount', mountId)"
      @guide-zone="(zoneId) => emit('guideZone', zoneId)"
    />

    <ProfessionMarketPanel
      v-else-if="m4Snapshot && equipment"
      :m4-snapshot="m4Snapshot"
      :equipment="equipment"
      :m4-now-ms="m4NowMs ?? 0"
      :status-key="m4StatusKey"
      :v3-contracts="v3Contracts"
      :progression="progression"
      :profession-defs="professionDefs"
      :profession-cooldown-days-left="professionCooldownDaysLeft"
      :embedded="true"
      :mail-popover-open="mailPopoverOpen"
      :online-session-active="onlineSessionActive"
      :online-user-id="onlineUserId"
      :origin-id="originId"
      :online-wallet-silver="onlineWalletSilver"
      :online-loading="onlineLoading"
      @update:mail-popover-open="(open) => (mailPopoverOpen = open)"
      @action="(cmd) => emit('m4Action', cmd)"
      @v3-action="(cmd) => emit('v3Action', cmd)"
    />

    <p v-else class="commerce-fallback" data-testid="commerce-consignment-fallback">
      {{ t('merchant.tabs.loadingConsignment') }}
    </p>
  </section>
</template>

<style scoped>
.commerce-hall {
  flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 9px; overflow: hidden;
}
.overflow-mail { display: flex; gap: 6px; flex-wrap: wrap; max-height: 90px; overflow: auto; }
.commerce-top-bar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  padding-bottom: 6px; border-bottom: 1px solid rgba(178, 138, 67, 0.45);
}
.commerce-subtabs, .commerce-right-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.commerce-tab-label { display: inline-flex; align-items: center; gap: 5px; }
.commerce-lock-icon { width: 14px; height: 14px; object-fit: contain; flex-shrink: 0; }
.commerce-not-open-pill {
  display: inline-flex; align-items: center; margin-left: 4px; padding: 1px 6px;
  border-radius: 999px; border: 1px solid rgba(226, 178, 92, 0.72);
  background: rgba(94, 42, 24, 0.92); color: #ffe7b8; font-size: 9.5px; font-weight: 800; line-height: 1.2;
}
.commerce-mail-badge {
  display: inline-flex; align-items: center; justify-content: center; min-width: 17px; height: 17px;
  margin-left: 6px; padding: 0 4px; border-radius: 999px; border: 1px solid #f7dc96;
  background: #b53528; color: #fff6e0; font-size: 10px; font-weight: 800; line-height: 1;
}
.tax-pill, .commerce-silver-pill {
  padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700;
  border: 1px solid rgba(178, 138, 67, 0.65); background: rgba(20, 26, 20, 0.92); color: #f3e4c4;
}
.tax-pill.is-free_trade { border-color: #3ca384; background: rgba(21, 66, 54, 0.94); color: #93f0d3; }
.tax-pill.is-surcharge { border-color: #c85845; background: rgba(74, 24, 19, 0.94); color: #ffc5b8; }
.tax-pill.is-discount { border-color: #d9aa4e; background: rgba(66, 48, 17, 0.94); color: #ffe39c; }
.commerce-silver-pill { border-color: rgba(214, 173, 92, 0.72); color: #f6dc93; font-variant-numeric: tabular-nums; }
.commerce-fallback { margin: 18px auto; color: #5a4630; font-size: 13px; font-weight: 600; }
</style>
