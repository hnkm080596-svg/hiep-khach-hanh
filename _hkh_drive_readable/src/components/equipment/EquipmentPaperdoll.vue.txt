<script setup lang="ts">
// 6-slot Wuxia Equipment Paperdoll with center Mount slot link
// (strictly 6 combat slots: weapon, armor, boots, helmet, necklace, ring; Mount opens Ma Phu).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance,
  type EquipmentSlice,
  type EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { resolveMountState } from '@/core/equipment/MountUpgradeSystem'
import type { RealmId } from '@/core/foundation/realm'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'
import PaperdollSocketCell from './PaperdollSocketCell.vue'
import ChienBaoPhoPageButtons from './ChienBaoPhoPageButtons.vue'
import {
  captureAnchorRect,
  LEFT_PAPERDOLL_SLOTS,
  resolveBlueprintPassiveDisplay,
  resolveItemForgeUsesDisplay,
  RIGHT_PAPERDOLL_SLOTS,
  type EquipmentHoverState,
} from './equipmentUiHelpers'

const props = defineProps<{
  equipment: EquipmentSlice
  playerRealmId?: RealmId
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const emit = defineEmits<{
  (e: 'unequipSlot', slotId: EquipmentSlotId): void
  (e: 'openMountMerchant'): void
  (e: 'switchEquipmentPage', pageIndex: number): void
  (e: 'unlockEquipmentPage'): void
  (e: 'hoverEquip', state: EquipmentHoverState): void
  (e: 'leaveEquip'): void
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const brushCircleUrl = wuxiaControlUrl('equipment-brush-circle-v1')
const mountState = computed(() => resolveMountState(props.equipment))

const activePassiveRows = computed(() => {
  const rows: Array<{
    readonly slotId: EquipmentSlotId
    readonly passiveNameKey: string
    readonly passiveDescKey: string
  }> = []
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    const item = props.equipment.equipped[slotId]
    const details = resolveBlueprintPassiveDisplay(item?.blueprintPassiveId)
    if (details) {
      rows.push({
        slotId,
        passiveNameKey: details.nameKey,
        passiveDescKey: details.descKey,
      })
    }
  }
  return rows
})

function equippedOf(slotId: EquipmentSlotId): EquipmentItemInstance | undefined {
  return props.equipment.equipped[slotId]
}

function enhanceOf(slotId: EquipmentSlotId): number {
  return props.equipment.slotEnhanceLevels[slotId] ?? 0
}

function forgeUsesOf(slotId: EquipmentSlotId) {
  return resolveItemForgeUsesDisplay(equippedOf(slotId))
}

function onSlotHover(el: HTMLElement, slotId: EquipmentSlotId): void {
  const item = equippedOf(slotId) ?? null
  emit('hoverEquip', {
    item,
    emptySlotId: item ? undefined : slotId,
    fromBag: false,
    anchorRect: captureAnchorRect(el),
  })
}

function onMountHover(el: HTMLElement): void {
  emit('hoverEquip', {
    item: null,
    mountState: mountState.value,
    fromBag: false,
    anchorRect: captureAnchorRect(el),
  })
}
</script>

<template>
  <div class="pd-wrap" data-testid="equipment-paperdoll">
    <div class="pd-stage">
      <img class="pd-ring" :src="brushCircleUrl" alt="" aria-hidden="true" />

      <div class="pd-col">
        <PaperdollSocketCell
          v-for="slotId in LEFT_PAPERDOLL_SLOTS"
          :key="slotId"
          :slot-id="slotId"
          :item="equippedOf(slotId)"
          :enhance-level="enhanceOf(slotId)"
          :forge-uses="forgeUsesOf(slotId)"
          @unequip="(id) => emit('unequipSlot', id)"
          @hover="(el) => onSlotHover(el, slotId)"
          @leave="emit('leaveEquip')"
        />
      </div>

      <div class="pd-center">
        <PaperdollSocketCell
          slot-id="mount"
          :is-mount="true"
          :mount-state="mountState"
          @open-mount-merchant="emit('leaveEquip'); emit('openMountMerchant')"
          @hover="(el) => onMountHover(el)"
          @leave="emit('leaveEquip')"
        />

        <div class="pd-center-sets" data-testid="paperdoll-passive-effect-slot">
          <div class="pd-set-badge-title">
            {{ tr('equipment.paperdollPassivesLabel') }} ({{ activePassiveRows.length }})
          </div>
          <div v-if="activePassiveRows.length > 0" class="pd-set-list">
            <div v-for="row in activePassiveRows" :key="`${row.slotId}_${row.passiveNameKey}`" class="pd-set-chip">
              <span class="pd-set-name">{{ tr(row.passiveNameKey) }}</span>
              <span class="pd-th-tag is-active">{{ tr(`equipment.slots.${row.slotId}`) }}</span>
            </div>
          </div>
          <p v-else class="pd-set-empty">{{ tr('equipment.noActivePassives') }}</p>
        </div>

        <ChienBaoPhoPageButtons
          :equipment="equipment"
          :v3-contracts="v3Contracts"
          @switch-equipment-page="(idx) => { emit('leaveEquip'); emit('switchEquipmentPage', idx) }"
          @unlock-equipment-page="emit('leaveEquip'); emit('unlockEquipmentPage')"
        />
      </div>

      <div class="pd-col">
        <PaperdollSocketCell
          v-for="slotId in RIGHT_PAPERDOLL_SLOTS"
          :key="slotId"
          :slot-id="slotId"
          :item="equippedOf(slotId)"
          :enhance-level="enhanceOf(slotId)"
          :forge-uses="forgeUsesOf(slotId)"
          @unequip="(id) => emit('unequipSlot', id)"
          @hover="(el) => onSlotHover(el, slotId)"
          @leave="emit('leaveEquip')"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pd-wrap {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.pd-stage {
  position: relative;
  isolation: isolate;
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: 94px minmax(0, 1fr) 94px;
  gap: 6px;
  align-items: stretch;
  padding: 2px 4px;
  min-height: 0;
}
.pd-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 76%;
  height: 92%;
  transform: translate(-50%, -50%);
  object-fit: contain;
  opacity: 0.6;
  pointer-events: none;
  z-index: -2;
}
.pd-col {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
  min-height: 0;
}
.pd-center {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 6px;
  align-items: stretch;
  justify-items: center;
  padding-top: 6px;
  padding-bottom: 15px;
  min-width: 0;
  min-height: 0;
}
.pd-center-sets {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.pd-set-badge-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #3a2a14;
  flex-shrink: 0;
}
.pd-set-list {
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.pd-set-list::-webkit-scrollbar {
  display: none;
}
.pd-set-chip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  border-radius: 4px;
  border: 1px solid rgba(154, 120, 62, 0.45);
  background: rgba(255, 248, 232, 0.78);
  font-size: 11px;
  color: #3a2a14;
}
.pd-set-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.pd-set-thresholds {
  display: inline-flex;
  gap: 2px;
  flex-shrink: 0;
}
.pd-th-tag {
  font-style: normal;
  color: #7c6745;
  font-weight: 600;
}
.pd-th-tag.is-active {
  color: #196b53;
  font-weight: 700;
}
.pd-set-empty {
  margin: 0;
  font-size: 11px;
  color: #7a6234;
  text-align: center;
}
</style>
