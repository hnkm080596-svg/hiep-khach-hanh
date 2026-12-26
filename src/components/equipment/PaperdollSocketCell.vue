<script setup lang="ts">
// Single socket button on EquipmentPaperdoll backed by full-fidelity SlotView (88x88 side, 96x96 mount, +N enhance).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import type { EquipmentItemInstance, EquipmentSlotId, MountState } from '@/core/contracts/equipment'
import { getMountTierDef, resolveActiveMountCompanionDef } from '@/core/equipment/MountUpgradeSystem'
import {
  resolveEmptyEquipmentSlotIconUrl,
  resolveEquipmentItemIconUrl,
  resolveMountIconUrl,
} from '@/ui/wuxiaItemIcons'
import {
  formatFallbackText,
  resolveMountRarity,
  WUXIA_LOCK_ICON_URL,
} from './equipmentUiHelpers'

const props = defineProps<{
  slotId: EquipmentSlotId
  item?: EquipmentItemInstance
  enhanceLevel?: number
  forgeUses?: { readonly remaining: number; readonly total: number } | null
  isMount?: boolean
  mountState?: MountState
}>()

const emit = defineEmits<{
  (e: 'unequip', slotId: EquipmentSlotId): void
  (e: 'openMountMerchant'): void
  (e: 'hover', el: HTMLElement): void
  (e: 'leave'): void
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : formatFallbackText(fallback, params)
}

const isMountSlot = computed(() => Boolean(props.isMount || props.slotId === 'mount'))
const mountTier = computed(() => {
  const raw = props.mountState?.tier ?? 0
  return Number.isFinite(raw) ? Math.max(0, Math.trunc(raw)) : 0
})
const mountDef = computed(() => getMountTierDef(mountTier.value))
const activeMountCompanion = computed(() => resolveActiveMountCompanionDef(mountTier.value, props.mountState?.mountId))
const isSlotEmpty = computed(() => (isMountSlot.value ? mountTier.value <= 0 : !props.item))
const slotRarity = computed(() => (isMountSlot.value ? resolveMountRarity(mountTier.value) : props.item?.rarity))
const slotForegroundIcon = computed(() => {
  if (isSlotEmpty.value) return undefined
  return isMountSlot.value
    ? resolveMountIconUrl(props.mountState?.mountId, props.mountState?.tier)
    : resolveEquipmentItemIconUrl(
        props.slotId,
        props.item?.weaponType,
        props.item?.templateId,
        props.item?.tierIndex,
      )
})
const slotBackgroundIcon = computed(() =>
  isSlotEmpty.value ? resolveEmptyEquipmentSlotIconUrl(props.slotId) : undefined,
)
const slotLabelText = computed(() => {
  if (isMountSlot.value) {
    return trFallback('equipment.mounts.ui.slotLabel', 'Tọa Kỵ')
  }
  return tr(`equipment.slots.${props.slotId}`)
})
const slotAriaLabel = computed(() => {
  if (isMountSlot.value) {
    return mountDef.value
      ? tr('equipment.mounts.ui.tierTitle', { tier: mountDef.value.tier, name: tr(activeMountCompanion.value?.nameKey ?? mountDef.value.nameKey) })
      : slotLabelText.value
  }
  return props.item ? tr(props.item.nameKey) : slotLabelText.value
})
const mountCornerBadge = computed(() =>
  isMountSlot.value && mountTier.value >= 1
    ? trFallback('equipment.mounts.ui.tierShort', 'Bậc {tier}', { tier: mountTier.value })
    : undefined,
)
const resolvedEnhanceLevel = computed(() => (isMountSlot.value ? undefined : props.enhanceLevel))
const slotTestId = computed(() =>
  isMountSlot.value ? 'btn-open-ma-phu-from-paperdoll' : `paperdoll-slot-${props.slotId}`,
)

function handleSocketClick(): void {
  if (isMountSlot.value) {
    emit('openMountMerchant')
    return
  }
  if (props.item) {
    emit('unequip', props.slotId)
  }
}
</script>

<template>
  <div
    class="pd-cell"
    :class="{ 'pd-cell--mount': isMountSlot }"
    :data-testid="isMountSlot ? 'paperdoll-mount-summary' : undefined"
  >
    <SlotView
      variant="socket"
      :size="isMountSlot ? 'xl' : 'lg'"
      :rarity="slotRarity"
      :empty="isSlotEmpty"
      :icon="slotForegroundIcon"
      :background-icon="slotBackgroundIcon"
      :label="slotAriaLabel"
      :enhance-level="resolvedEnhanceLevel"
      :enhance-test-id="isMountSlot ? undefined : `slot-enhance-${slotId}`"
      :corner-badge="mountCornerBadge"
      :badge-tone="mountCornerBadge ? 'gold' : undefined"
      :interactive="true"
      :suppress-tooltip="true"
      class="pd-socket"
      :class="{ 'is-filled': !isSlotEmpty, 'pd-socket--mount': isMountSlot }"
      :data-testid="slotTestId"
      @click="handleSocketClick"
      @hover="(el) => emit('hover', el)"
      @leave="emit('leave')"
    >
      <template #overlay>
        <img
          v-if="!isMountSlot && item?.locked"
          :src="WUXIA_LOCK_ICON_URL"
          alt=""
          aria-hidden="true"
          class="pd-corner-icon"
        />
        <span
          v-if="!isMountSlot && item && forgeUses && forgeUses.total > 0"
          class="pd-dur-pill"
          :class="{ 'is-broken': forgeUses.remaining <= 0 }"
          :data-testid="`forge-uses-${slotId}`"
        >
          {{ forgeUses.remaining }}/{{ forgeUses.total }}
        </span>
      </template>
    </SlotView>
    <span class="pd-slot-label">{{ slotLabelText }}</span>
  </div>
</template>

<style scoped>
.pd-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.pd-corner-icon {
  position: absolute;
  top: 3px;
  right: 4px;
  z-index: 5;
  width: 17px;
  height: 17px;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85));
}

.pd-dur-pill {
  position: absolute;
  bottom: 3px;
  right: 4px;
  z-index: 5;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(10, 14, 11, 0.88);
  color: #8be0c5;
  font-size: 9.5px;
  font-weight: 700;
}

.pd-dur-pill.is-broken {
  color: #f49b8a;
}

.pd-socket--mount :deep(.wx-slot__corner) {
  top: 2px;
  right: 2px;
  padding: 1px 5px;
  border-radius: 999px;
  background: rgba(12, 16, 13, 0.9);
  border: 1px solid rgba(212, 175, 94, 0.72);
  font-weight: 700;
}

.pd-slot-label {
  font-size: 12px;
  font-weight: 700;
  color: #3a2a14;
  text-align: center;
  line-height: 1.08;
}
</style>
