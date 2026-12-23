<script setup lang="ts">
// Standalone / Embedded Consignment Market panel wrapper (10% tax, 2% deposit, 48h TTL, 7d mail, 10-15 slots).
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ProfessionHeartMethodDef, ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import ConsignmentMarketTab from './ConsignmentMarketTab.vue'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  m4NowMs: number
  statusKey?: string | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  progression?: ProgressionSlice | null
  professionDefs?: readonly ProfessionHeartMethodDef[]
  professionCooldownDaysLeft?: number
  embedded?: boolean
  mailPopoverOpen?: boolean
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
  (e: 'v3Action', cmd: V3KernelAction): void
  (e: 'update:mailPopoverOpen', open: boolean): void
}>()

const { t, te } = useI18n()
watchSystemNotification(
  () => (props.statusKey ? (te(props.statusKey) ? t(props.statusKey) : props.statusKey) : null),
  'info',
  'm4',
)
</script>

<template>
  <section class="pm-panel" data-testid="profession-market-panel">
    <header v-if="!embedded" class="pm-head">
      <div class="pm-title-meta">
        <strong>{{ t('professions.tabs.market') }}</strong>
        <span class="paper-pill">{{ t('market.taxDepositNote') }}</span>
      </div>
      <div class="pm-badges">
        <span class="paper-pill paper-pill--gold">
          {{ t('equipment.silverLabel', { silver: Math.floor(equipment.silver) }) }}
        </span>
      </div>
    </header>

    <ConsignmentMarketTab
      :m4-snapshot="m4Snapshot"
      :equipment="equipment"
      :m4-now-ms="m4NowMs"
      :embedded="embedded"
      :mail-popover-open="mailPopoverOpen"
      :online-session-active="onlineSessionActive"
      :online-user-id="onlineUserId"
      :origin-id="originId"
      :online-wallet-silver="onlineWalletSilver"
      :online-loading="onlineLoading"
      :online-busy="onlineBusy"
      @action="(cmd) => emit('action', cmd)"
      @update:mail-popover-open="(val) => emit('update:mailPopoverOpen', val)"
    />
  </section>
</template>

<style scoped>
.pm-panel {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pm-panel > * {
  flex-shrink: 0;
}
.pm-panel::-webkit-scrollbar {
  display: none;
}
.pm-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.pm-title-meta,
.pm-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.paper-pill {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid rgba(139, 104, 52, 0.48);
  background: rgba(242, 232, 209, 0.8);
  font-size: 11px;
  color: #4b391e;
}
.paper-pill--gold {
  border-color: #b78d3e;
  background: rgba(250, 234, 191, 0.85);
  color: #6b4c14;
  font-weight: 700;
}
</style>
