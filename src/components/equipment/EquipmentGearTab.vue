<script setup lang="ts">
// 2-column Trang Bi workspace (left: Paperdoll + Equipped Stats dark nine-slice; right: 8x5 Equipment Bag).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import type { EquipmentSlice, EquipmentSlotId } from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import EquipmentBagGrid from './EquipmentBagGrid.vue'
import EquipmentPaperdoll from './EquipmentPaperdoll.vue'
import {
  formatV3StatRichText,
  formatV3StatValue,
  summarizeEquippedStatsV3,
  type EquipmentHoverState,
} from './equipmentUiHelpers'

const props = defineProps<{
  equipment: EquipmentSlice
  playerRealmId?: RealmId
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const emit = defineEmits<{
  (e: 'unequipSlot', slotId: EquipmentSlotId): void
  (e: 'equipItem', instanceId: string): void
  (e: 'toggleItemLock', instanceId: string): void
  (e: 'switchEquipmentPage', pageIndex: number): void
  (e: 'unlockEquipmentPage'): void
  (e: 'unlockBagSlot'): void
  (e: 'openMountMerchant'): void
  (e: 'hoverEquip', state: EquipmentHoverState): void
  (e: 'leaveEquip'): void
  (e: 'lockModeChanged', active: boolean): void
}>()

const { t, te } = useI18n()

function tr(key: string): string {
  return te(key) ? t(key) : key
}

const summaryRows = computed(() => summarizeEquippedStatsV3(props.equipment))
</script>

<template>
  <div class="gear-layout" data-testid="equipment-gear-tab">
    <div class="gear-left">
      <EquipmentPaperdoll
        :equipment="equipment"
        :player-realm-id="playerRealmId"
        :v3-contracts="v3Contracts"
        @unequip-slot="(slotId) => emit('unequipSlot', slotId)"
        @open-mount-merchant="emit('openMountMerchant')"
        @switch-equipment-page="(idx) => emit('switchEquipmentPage', idx)"
        @unlock-equipment-page="emit('unlockEquipmentPage')"
        @hover-equip="(state) => emit('hoverEquip', state)"
        @leave-equip="emit('leaveEquip')"
      />

      <WuxiaCard as="section" class="gear-summary-card" data-testid="equipment-summary-card">
        <div class="gear-summary-head">
          <strong class="gear-summary-title">{{ tr('equipment.summaryTitle') }}</strong>
        </div>

        <ul v-if="summaryRows.length > 0" class="gear-summary-list">
          <li v-for="row in summaryRows" :key="row.statKey" class="gear-summary-row">
            <span class="gear-summary-name"><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="formatV3StatRichText(tr, row.statKey)" /></span>
            <strong class="gear-summary-val">{{ formatV3StatValue(row.statKey, row.kind, row.value) }}</strong>
          </li>
        </ul>
        <p v-else class="gear-summary-empty">{{ tr('equipment.emptySummary') }}</p>
      </WuxiaCard>
    </div>

    <WuxiaCard as="section" class="gear-bag-card" data-testid="equipment-bag-card">
      <EquipmentBagGrid
        :equipment="equipment"
        @equip-item="(id) => emit('equipItem', id)"
        @toggle-item-lock="(id) => emit('toggleItemLock', id)"
        @unlock-bag-slot="emit('unlockBagSlot')"
        @hover-equip="(state) => emit('hoverEquip', state)"
        @leave-equip="emit('leaveEquip')"
        @lock-mode-changed="(active) => emit('lockModeChanged', active)"
      />
    </WuxiaCard>
  </div>
</template>

<style scoped>
.gear-layout {
  display: grid;
  grid-template-columns: minmax(0, 412fr) minmax(0, 588fr);
  gap: 12px;
  height: 100%;
  min-height: 0;
}
.gear-left {
  display: grid;
  grid-template-rows: minmax(0, 1fr) 126px;
  gap: 6px;
  min-height: 0;
}
.gear-summary-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 14px 10px;
  min-height: 0;
}
.gear-summary-head {
  flex: 0 0 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.gear-summary-title {
  font-size: 12.5px;
  line-height: 18px;
  color: #e8c35a;
}
.gear-summary-list {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-auto-rows: 28px;
  column-gap: 12px;
  align-content: start;
  overflow-y: auto;
  scroll-snap-type: y proximity;
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.gear-summary-list::-webkit-scrollbar {
  display: none;
}
.gear-summary-row {
  box-sizing: border-box;
  height: 28px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 0 0 2px;
  overflow: hidden;
  scroll-snap-align: start;
  border-bottom: 1px solid rgba(216, 181, 106, 0.2);
  font-size: 11px;
  line-height: 1.3;
}
.gear-summary-name {
  color: #cbbba0;
  min-width: 0;
  overflow: visible;
  white-space: nowrap;
}
.gear-summary-val {
  color: #ebce84;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.gear-summary-empty {
  margin: 0;
  flex: 1 1 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  color: #a9956b;
  font-style: italic;
}
.gear-bag-card.wx-card {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 12px 14px 14px;
  clip-path: none;
}

@media (max-width: 920px) {
  .gear-layout {
    grid-template-columns: 1fr;
  }
}
</style>
