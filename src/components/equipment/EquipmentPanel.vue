<script setup lang="ts">
// Top-level [B] Hanh Trang host combining Trang Bi (Paperdoll + Equipment Bag) and Tru Vat (Storage)
// with single-authority Storage sub-tabs hoisted cleanly into the right side of the header.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import {
  MAX_STACK_AMOUNT,
  type EquipmentSlice,
  type EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { StorageSubTabId } from '@/core/equipment/InventoryBagCatalog'
import type { RealmId } from '@/core/foundation/realm'
import EquipmentGearTab from './EquipmentGearTab.vue'
import EquipmentTooltipCard from './EquipmentTooltipCard.vue'
import StorageBagTab from './StorageBagTab.vue'
import StorageTooltipCard from './StorageTooltipCard.vue'
import type { EquipmentHoverState, StorageHoverState } from './equipmentUiHelpers'

const props = defineProps<{
  equipment: EquipmentSlice
  playerRealmId?: RealmId
  v3Contracts?: V3OwnerUiContractsBundle | null
  v3ActionError?: string | null
  v3ActionErrorSeq?: number
}>()

const emit = defineEmits<{
  (e: 'unequipSlot', slotId: EquipmentSlotId): void
  (e: 'equipItem', instanceId: string): void
  (e: 'toggleItemLock', instanceId: string): void
  (e: 'switchEquipmentPage', pageIndex: number): void
  (e: 'unlockEquipmentPage'): void
  (e: 'unlockBagPage'): void
  (e: 'unlockBagSlot'): void
  (e: 'unlockStoragePage'): void
  (e: 'unlockStorageSlot'): void
  (e: 'openMountMerchant'): void
  (e: 'v3Action', cmd: V3KernelAction): void
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const activeTab = ref<'gear' | 'storage'>('gear')
const activeStorageSubTab = ref<StorageSubTabId>('materials')
const lockModeActive = ref(false)
const hoveredEquip = ref<EquipmentHoverState | null>(null)
const hoveredStorage = ref<StorageHoverState | null>(null)

const resolvedRealmId = computed<RealmId>(
  () => props.playerRealmId ?? props.v3Contracts?.hudHeaderAndPools?.realmId ?? 'postnatal',
)

function clearHoverTooltips(): void {
  hoveredEquip.value = null
  hoveredStorage.value = null
}

function switchTab(tab: 'gear' | 'storage'): void {
  activeTab.value = tab
  if (tab === 'storage') {
    activeStorageSubTab.value = 'materials'
  }
  lockModeActive.value = false
  clearHoverTooltips()
}

function switchStorageSubTab(tab: StorageSubTabId): void {
  activeStorageSubTab.value = tab
  clearHoverTooltips()
}

onDeactivated(() => {
  clearHoverTooltips()
  lockModeActive.value = false
})

onBeforeUnmount(clearHoverTooltips)

function buildEquipmentHoverSyncKey(): string {
  const eq = props.equipment
  const eqHover = hoveredEquip.value
  const stHover = hoveredStorage.value
  const eqKey = eqHover?.item
    ? eqHover.fromOverflow
      ? `ov:${eq.overflowQueue.length}:${eq.overflowQueue.some((b) => b.instanceId === eqHover.item!.instanceId)}`
      : eqHover.fromBag
        ? `bag:${eq.bag.length}:${eq.bag.some((b) => b.instanceId === eqHover.item!.instanceId)}`
        : `slot:${eq.equipped[eqHover.item.slotId]?.instanceId ?? ''}`
    : eqHover?.emptySlotId
      ? `empty:${eq.equipped[eqHover.emptySlotId]?.instanceId ?? ''}`
      : eqHover?.mountState
        ? `mount:${eq.mountState?.tier ?? 0}:${eq.mountState?.mountId ?? ''}`
        : ''
  const stKey = stHover ? `st:${eq.materials[stHover.cell.itemId] ?? 0}` : ''
  return `${eq.activeEquipmentPageIndex}|${eqKey}|${stKey}`
}

watch(buildEquipmentHoverSyncKey, () => {
  const eqHover = hoveredEquip.value
  if (eqHover?.item) {
    const targetId = eqHover.item.instanceId
    const stillPresent = eqHover.fromOverflow
      ? props.equipment.overflowQueue.some((b) => b.instanceId === targetId)
      : eqHover.fromBag
        ? props.equipment.bag.some((b) => b.instanceId === targetId)
        : props.equipment.equipped[eqHover.item.slotId]?.instanceId === targetId
    if (!stillPresent) hoveredEquip.value = null
  } else if (eqHover?.emptySlotId && props.equipment.equipped[eqHover.emptySlotId]) {
    hoveredEquip.value = null
  } else if (eqHover?.mountState) {
    const nextTier = props.equipment.mountState?.tier ?? 0
    const nextMountId = props.equipment.mountState?.mountId ?? null
    if (eqHover.mountState.tier !== nextTier || eqHover.mountState.mountId !== nextMountId) {
      hoveredEquip.value = {
        ...eqHover,
        mountState: { tier: nextTier, mountId: nextMountId },
      }
    }
  }
  const stHover = hoveredStorage.value
  if (stHover) {
    const cell = stHover.cell
    const total = props.equipment.materials[cell.itemId] ?? 0
    const stackStart = cell.stackIndex * MAX_STACK_AMOUNT
    const remainingInStack = Math.max(0, Math.min(MAX_STACK_AMOUNT, total - stackStart))
    if (remainingInStack <= 0) {
      hoveredStorage.value = null
    } else if (remainingInStack !== cell.stackAmount || total !== cell.totalOwned) {
      hoveredStorage.value = {
        anchorRect: stHover.anchorRect,
        cell: { ...cell, stackAmount: remainingInStack, totalOwned: total },
      }
    }
  }
})
</script>

<template>
  <section class="eq-panel" data-testid="equipment-panel">
    <header class="eq-header">
      <div class="eq-tabs" role="tablist">
        <WuxiaTabButton
          :selected="activeTab === 'gear'"
          data-testid="eq-tab-gear"
          @click="switchTab('gear')"
        >
          {{ tr('equipment.tabs.gear') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeTab === 'storage'"
          data-testid="eq-tab-storage"
          @click="switchTab('storage')"
        >
          {{ tr('equipment.tabs.storage') }}
        </WuxiaTabButton>
      </div>

      <div v-if="activeTab === 'storage'" class="eq-storage-subtabs" role="tablist">
        <WuxiaTabButton
          :selected="activeStorageSubTab === 'materials'"
          data-testid="storage-subtab-materials"
          @click="switchStorageSubTab('materials')"
        >
          {{ tr('equipment.storage.tabs.materials') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeStorageSubTab === 'pills'"
          data-testid="storage-subtab-pills"
          @click="switchStorageSubTab('pills')"
        >
          {{ tr('equipment.storage.tabs.pills') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          :selected="activeStorageSubTab === 'food_wine'"
          data-testid="storage-subtab-food_wine"
          @click="switchStorageSubTab('food_wine')"
        >
          {{ tr('equipment.storage.tabs.food_wine') }}
        </WuxiaTabButton>
      </div>
    </header>

    <div class="eq-body">
      <EquipmentGearTab
        v-if="activeTab === 'gear'"
        :equipment="equipment"
        :player-realm-id="resolvedRealmId"
        :v3-contracts="v3Contracts"
        @unequip-slot="(slotId) => { hoveredEquip = null; emit('unequipSlot', slotId) }"
        @equip-item="(id) => { hoveredEquip = null; emit('equipItem', id) }"
        @toggle-item-lock="(id) => emit('toggleItemLock', id)"
        @switch-equipment-page="(idx) => { hoveredEquip = null; emit('switchEquipmentPage', idx) }"
        @unlock-equipment-page="hoveredEquip = null; emit('unlockEquipmentPage')"
        @unlock-bag-slot="emit('unlockBagSlot')"
        @open-mount-merchant="hoveredEquip = null; emit('openMountMerchant')"
        @hover-equip="(state) => (hoveredEquip = state)"
        @leave-equip="hoveredEquip = null"
        @lock-mode-changed="(active) => (lockModeActive = active)"
      />

      <StorageBagTab
        v-else
        :equipment="equipment"
        :active-sub-tab="activeStorageSubTab"
        :v3-contracts="v3Contracts"
        :v3-action-error="v3ActionError"
        :v3-action-error-seq="v3ActionErrorSeq"
        @unlock-storage-slot="emit('unlockStorageSlot')"
        @v3-action="(cmd) => emit('v3Action', cmd)"
        @hover-storage="(state) => (hoveredStorage = state)"
        @leave-storage="hoveredStorage = null"
      />
    </div>

    <EquipmentTooltipCard
      v-if="activeTab === 'gear' && hoveredEquip"
      :hover="hoveredEquip"
      :equipment="equipment"
      :v3-contracts="v3Contracts"
      :lock-mode="lockModeActive"
    />

    <StorageTooltipCard
      v-if="activeTab === 'storage' && hoveredStorage"
      :hover="hoveredStorage"
    />
  </section>
</template>

<style scoped>
.eq-panel {
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  height: 100%;
  min-height: 0;
}
.eq-header {
  flex: 0 0 auto;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
  min-width: 0;
  padding-bottom: 5px;
  border-bottom: 1px solid rgba(178, 138, 67, 0.45);
}
.eq-tabs,
.eq-storage-subtabs {
  flex: 0 0 auto;
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  align-items: center;
}
.eq-storage-subtabs {
  margin-left: auto;
}
.eq-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
</style>
