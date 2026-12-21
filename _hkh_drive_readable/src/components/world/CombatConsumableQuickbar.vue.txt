<script setup lang="ts">
// Bottom-Center right wing: 4-slot Huyen Kim V3 Quick-Item rack with manual [4..7] assignment & picker popover.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ProfessionEconomySlice } from '@/core/contracts/professionEconomy'
import { resolveWineDrinkCooldownRemainingMs } from '@/core/profession/WuXingProfessionSystem'
import { WUXIA_WINE_COOLDOWN_SEC, WUXIA_WINE_RECIPES_BY_OUTPUT_ID } from '@/data/professions/wineFishSilkCatalog'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { HUD_V3_MANIFEST, wuxiaHudV3Url } from '@/ui/wuxiaChrome'
import {
  listOwnedCombatConsumables,
  QUICK_CONSUMABLE_HOTKEYS,
  resolveQuickbarSlots,
  type QuickCombatConsumableEntry,
} from './combatConsumableHelpers'

const props = defineProps<{
  readonly equipment: EquipmentSlice | null
  readonly economy?: ProfessionEconomySlice | null
  readonly nowMs?: number
}>()

const emit = defineEmits<{
  (e: 'useConsumable', itemId: string): void
  (e: 'assignSlot', slotIndex: number, itemId: string | null): void
}>()

const { t, te, locale } = useI18n()
const stageDensity = useStageDensity()
const hudStore = getActivePinia() ? useWorldHudStore() : null
const rootRef = ref<HTMLElement | null>(null)
const pickerSlotIndex = ref<number | null>(null)

const tr = (key: string) => (te(key) ? t(key) : key)

function trFb(key: string, viText: string, enText: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  let raw = locale.value === 'en' ? enText : viText
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      raw = raw.replaceAll(`{${k}}`, String(v))
    }
  }
  return raw
}

const rackArtUrl = wuxiaHudV3Url('dock-right-quickrack')
const rackSockets = HUD_V3_MANIFEST.dock.rightQuickRack.sockets
const SLOT_HOTKEYS = QUICK_CONSUMABLE_HOTKEYS

function socketBoxStyle(idx: number): Record<string, string> {
  const s = rackSockets[idx]!
  return {
    left: `${s.leftPct}%`,
    top: `${s.topPct}%`,
    width: `${s.widthPct}%`,
    height: `${s.heightPct}%`,
  }
}

function socketCenterXPct(idx: number): string {
  const s = rackSockets[idx]!
  return `${(s.leftPct + s.widthPct * 0.5).toFixed(2)}%`
}

const slots = computed<readonly (QuickCombatConsumableEntry | null)[]>(() =>
  resolveQuickbarSlots(props.equipment),
)
const ownedConsumables = computed(() => listOwnedCombatConsumables(props.equipment))
const activePickerSlotEntry = computed(() =>
  pickerSlotIndex.value !== null ? (slots.value[pickerSlotIndex.value] ?? null) : null,
)

const pickerTitleText = computed(() => {
  const key = SLOT_HOTKEYS[pickerSlotIndex.value ?? 0] ?? '4'
  return trFb('hud.quickbar.pickerTitle', 'Ch\u1ecdn v\u1eadt ph\u1ea9m \u00f4 [{key}]', 'Assign Slot [{key}]', { key })
})
const clearBtnLabel = computed(() => trFb('hud.quickbar.clearBtn', 'G\u1ee1', 'Clear'))
const emptyOwnedLabel = computed(() =>
  trFb(
    'hud.quickbar.emptyOwnedHint',
    'Ch\u01b0a c\u00f3 \u0111an d\u01b0\u1ee3c hay t\u1eedu th\u1ef1c d\u00f9ng khi giao chi\u1ebfn.',
    'No combat-usable consumables in bag.',
  ),
)

function emptySlotTitle(idx: number): string {
  const key = SLOT_HOTKEYS[idx] ?? String(idx + 4)
  return trFb(
    'hud.quickbar.emptySlotHint',
    '\u00d4 [{key}] tr\u1ed1ng \u2014 nh\u1ea5n \u0111\u1ec3 g\u1eafn v\u1eadt ph\u1ea9m',
    'Slot [{key}] empty \u2014 click to assign',
    { key },
  )
}

function editBadgeTitle(idx: number): string {
  const key = SLOT_HOTKEYS[idx] ?? String(idx + 4)
  return trFb(
    'hud.quickbar.editBadgeTitle',
    '\u0110\u1ed5i ho\u1eb7c g\u1ee1 \u00f4 [{key}]',
    'Change or clear slot [{key}]',
    { key },
  )
}

function filledSlotTitle(item: QuickCombatConsumableEntry): string {
  if (item.qty <= 0) {
    return trFb(
      'hud.quickbar.depletedHint',
      '[{key}] {name} (\u0110\u00e3 h\u1ebft \u2014 b\u1ed5 sung s\u1ebd t\u1ef1 n\u1ea1p)',
      '[{key}] {name} (Out of stock \u2014 restocking refills)',
      { key: item.hotkeyLabel, name: tr(item.nameKey) },
    )
  }
  return `[${item.hotkeyLabel}] ${tr(item.nameKey)}`
}

const wineCdRemainingMs = computed(() => {
  const econ = props.economy ?? hudStore?.m4Snapshot?.professionEconomy ?? null
  const now = props.nowMs ?? hudStore?.m4NowMs ?? 0
  if (!econ || now <= 0) return 0
  return resolveWineDrinkCooldownRemainingMs(econ ?? undefined, now)
})

function itemCdRemainingSec(item: QuickCombatConsumableEntry | null): number {
  if (!item || item.qty <= 0 || wineCdRemainingMs.value <= 0) return 0
  if (!WUXIA_WINE_RECIPES_BY_OUTPUT_ID.has(item.itemId)) return 0
  return wineCdRemainingMs.value / 1000
}

function itemCdPct(item: QuickCombatConsumableEntry | null): number {
  const sec = itemCdRemainingSec(item)
  if (sec <= 0) return 0
  return Math.max(0, Math.min(100, (sec / WUXIA_WINE_COOLDOWN_SEC) * 100))
}

function handleSlotClick(item: QuickCombatConsumableEntry): void {
  if (item.qty <= 0) return
  closePicker()
  emit('useConsumable', item.itemId)
}

function openPickerForSlot(slotIdx: number): void {
  pickerSlotIndex.value = pickerSlotIndex.value === slotIdx ? null : slotIdx
}

function closePicker(): void {
  pickerSlotIndex.value = null
}

function pickConsumable(itemId: string): void {
  if (pickerSlotIndex.value === null) return
  emit('assignSlot', pickerSlotIndex.value, itemId)
  closePicker()
}

function clearActiveSlot(): void {
  if (pickerSlotIndex.value === null) return
  emit('assignSlot', pickerSlotIndex.value, null)
  closePicker()
}

let detachPickerListeners: (() => void) | null = null

function clearPickerListeners(): void {
  detachPickerListeners?.()
  detachPickerListeners = null
}

watch(pickerSlotIndex, (idx) => {
  clearPickerListeners()
  if (idx === null || typeof document === 'undefined') return
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (rootRef.value && target && rootRef.value.contains(target)) return
    closePicker()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    closePicker()
  }
  document.addEventListener('pointerdown', onPointerDown, true)
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true)
  detachPickerListeners = () => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true)
  }
})

watch(
  () => props.equipment === null,
  (isNull) => {
    if (isNull) closePicker()
  },
)

onDeactivated(() => {
  closePicker()
  clearPickerListeners()
})

onBeforeUnmount(() => {
  clearPickerListeners()
})
</script>

<template>
  <div ref="rootRef" class="combat-consumable-rack" :data-stage-density="stageDensity" data-testid="combat-consumable-quickbar">
    <img class="rack-bg" :src="rackArtUrl" alt="" aria-hidden="true" />
    <template v-for="(item, idx) in slots" :key="item ? `${idx}-${item.itemId}` : `empty-${idx}`">
      <div
        v-if="item"
        class="consumable-slot-wrap"
        :style="socketBoxStyle(idx)"
      >
        <button
          type="button"
          class="consumable-slot"
          :class="{ 'is-depleted': item.qty <= 0, 'is-picker-open': pickerSlotIndex === idx }"
          :title="filledSlotTitle(item)"
          :data-slot-index="idx"
          :data-testid="`btn-quick-consumable-${item.itemId}`"
          @click="handleSlotClick(item)"
          @contextmenu.prevent="openPickerForSlot(idx)"
        >
          <img :src="item.iconPath" :alt="tr(item.nameKey)" class="consumable-icon" />
          <div v-if="itemCdPct(item) > 0" class="consumable-cd-fill" :style="{ height: `${itemCdPct(item)}%` }" />
          <span v-if="itemCdRemainingSec(item) > 0.5" class="consumable-cd-sec">{{ Math.ceil(itemCdRemainingSec(item)) }}s</span>
          <span class="consumable-qty" :class="{ 'is-zero': item.qty <= 0 }">{{ item.qty }}</span>
        </button>
        <button
          type="button"
          class="consumable-edit-badge"
          :title="editBadgeTitle(idx)"
          :aria-label="editBadgeTitle(idx)"
          :data-testid="`btn-quick-slot-edit-${idx}`"
          @click.stop="openPickerForSlot(idx)"
        >
          <svg viewBox="0 0 12 12" class="edit-badge-svg" aria-hidden="true">
            <path d="M2 4.5h8M7.5 2.5L10 4.5L7.5 6.5M10 8H2M4.5 6L2 8l2.5 2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
      <button
        v-else
        type="button"
        class="consumable-slot is-empty"
        :class="{ 'is-picker-open': pickerSlotIndex === idx }"
        :style="socketBoxStyle(idx)"
        :title="emptySlotTitle(idx)"
        :aria-label="emptySlotTitle(idx)"
        :data-slot-index="idx"
        :data-testid="`btn-quick-slot-empty-${idx}`"
        @click="openPickerForSlot(idx)"
        @contextmenu.prevent="openPickerForSlot(idx)"
      >
        <span class="consumable-empty-plus" aria-hidden="true">+</span>
      </button>
    </template>

    <span
      v-for="(hk, idx) in SLOT_HOTKEYS"
      :key="`cap-${hk}`"
      class="rack-key-caption"
      :style="{ left: socketCenterXPct(idx) }"
      aria-hidden="true"
    >
      [{{ hk }}]
    </span>

    <section
      v-if="pickerSlotIndex !== null"
      class="quickbar-picker-popover"
      role="dialog"
      :aria-label="pickerTitleText"
      data-testid="quickbar-picker-popover"
    >
      <header class="picker-head">
        <strong class="picker-title">{{ pickerTitleText }}</strong>
        <div class="picker-head-actions">
          <button
            v-if="activePickerSlotEntry"
            type="button"
            class="picker-clear-btn"
            data-testid="btn-quickbar-clear-slot"
            @click="clearActiveSlot"
          >
            {{ clearBtnLabel }}
          </button>
          <button
            type="button"
            class="picker-close-btn"
            aria-label="Close"
            data-testid="btn-quickbar-close-picker"
            @click="closePicker"
          >
            x
          </button>
        </div>
      </header>

      <div v-if="ownedConsumables.length > 0" class="picker-list">
        <button
          v-for="opt in ownedConsumables"
          :key="opt.itemId"
          type="button"
          class="picker-item"
          :class="{ 'is-current': opt.assignedSlotIndex === pickerSlotIndex }"
          :data-testid="`btn-quickbar-pick-${opt.itemId}`"
          @click="pickConsumable(opt.itemId)"
        >
          <img :src="opt.iconPath" alt="" class="picker-item-icon" aria-hidden="true" />
          <span class="picker-item-name">{{ tr(opt.nameKey) }}</span>
          <span v-if="opt.assignedSlotIndex !== null" class="picker-item-slot">
            [{{ SLOT_HOTKEYS[opt.assignedSlotIndex] }}]
          </span>
          <span class="picker-item-qty">x{{ opt.qty }}</span>
        </button>
      </div>
      <p v-else class="picker-empty">{{ emptyOwnedLabel }}</p>
    </section>
  </div>
</template>

<style scoped>
.combat-consumable-rack {
  --rack-h: 54px;
  position: relative;
  height: var(--rack-h);
  aspect-ratio: 872 / 216;
  flex-shrink: 0;
  pointer-events: auto;
  z-index: 1;
}

.combat-consumable-rack[data-stage-density='compact'] {
  --rack-h: 48px;
}

.combat-consumable-rack[data-stage-density='tight'] {
  --rack-h: 43px;
}

.rack-bg {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  pointer-events: none;
}

.consumable-slot-wrap {
  position: absolute;
  z-index: 2;
}

.consumable-slot-wrap > .consumable-slot {
  inset: 0;
  width: 100%;
  height: 100%;
}

.consumable-slot {
  position: absolute;
  padding: 2px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  cursor: pointer;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  transition: transform 120ms ease, filter 120ms ease, background-color 120ms ease;
}

.consumable-slot.is-empty {
  cursor: pointer;
  background: rgba(12, 16, 14, 0.35);
}

.consumable-slot.is-empty:hover,
.consumable-slot.is-picker-open {
  background: rgba(214, 174, 92, 0.16);
}

.consumable-empty-plus {
  font-size: 13px;
  font-weight: 700;
  line-height: 1;
  color: rgba(232, 203, 134, 0.56);
  pointer-events: none;
}

.consumable-slot.is-empty:hover .consumable-empty-plus {
  color: #f6dc8d;
}

.consumable-slot:not(.is-empty):not(.is-depleted):hover {
  filter: brightness(1.16);
  transform: translateY(-1px);
}

.consumable-slot.is-depleted {
  opacity: 0.48;
  cursor: default;
}

.consumable-edit-badge {
  position: absolute;
  top: -2px;
  left: -2px;
  z-index: 5;
  width: 11px;
  height: 11px;
  padding: 0;
  border: 1px solid rgba(196, 158, 88, 0.72);
  border-radius: 2px;
  background: rgba(14, 18, 15, 0.92);
  color: #efd699;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0.82;
}

.consumable-edit-badge:hover {
  opacity: 1;
  background: rgba(58, 44, 19, 0.96);
  color: #fff6db;
}

.edit-badge-svg {
  width: 8px;
  height: 8px;
  display: block;
}

.consumable-icon {
  width: 92%;
  height: 92%;
  object-fit: contain;
  display: block;
}

.consumable-cd-fill {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(8, 10, 9, 0.78);
  pointer-events: none;
  z-index: 3;
}

.consumable-cd-sec {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--hk-font-mono);
  font-size: 9px;
  font-weight: 800;
  color: #f4d98b;
  text-shadow: 0 1px 2px #000;
  z-index: 4;
  pointer-events: none;
}

.consumable-qty {
  position: absolute;
  right: 1px;
  bottom: 0;
  z-index: 4;
  padding: 0 2px;
  border-radius: 2px;
  background: rgba(10, 12, 10, 0.88);
  color: #ffe7a8;
  font-family: var(--hk-font-mono);
  font-size: 8px;
  font-weight: 700;
  line-height: 1.15;
  pointer-events: none;
}

.consumable-qty.is-zero {
  color: #fca5a5;
}

.rack-key-caption {
  position: absolute;
  top: calc(100% + 2px);
  transform: translateX(-50%);
  font-family: var(--hk-font-display);
  font-size: 9px;
  font-weight: 700;
  line-height: 1;
  color: #dfd2b0;
  text-shadow: 0 1px 2px #000, 0 0 4px rgba(0, 0, 0, 0.95);
  white-space: nowrap;
  pointer-events: none;
}

.combat-consumable-rack[data-stage-density='tight'] .rack-key-caption {
  font-size: 8px;
}

.quickbar-picker-popover {
  position: absolute;
  bottom: calc(100% + 10px);
  right: 0;
  width: 244px;
  max-height: 248px;
  z-index: 30;
  padding: 8px;
  border-radius: 6px;
  border: 1px solid rgba(206, 168, 94, 0.68);
  background: linear-gradient(180deg, rgba(22, 26, 22, 0.98) 0%, rgba(12, 15, 13, 0.98) 100%);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.78);
  color: #f3e2be;
  font-family: var(--hk-font-ui, 'PC Paper Serif', serif);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 5px;
  border-bottom: 1px solid rgba(196, 158, 88, 0.3);
}

.picker-title {
  font-size: 12px;
  font-weight: 700;
  color: #f6dc9c;
}

.picker-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.picker-clear-btn {
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid rgba(196, 78, 62, 0.75);
  background: rgba(120, 32, 24, 0.85);
  color: #ffdcd6;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
}

.picker-clear-btn:hover {
  background: rgba(154, 42, 32, 0.95);
}

.picker-close-btn {
  width: 20px;
  height: 20px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid rgba(178, 138, 67, 0.45);
  background: rgba(34, 38, 32, 0.9);
  color: #e6d4ad;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
}

.picker-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  max-height: 186px;
  scrollbar-width: none;
}

.picker-list::-webkit-scrollbar {
  display: none;
}

.picker-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 5px 7px;
  border-radius: 4px;
  border: 1px solid rgba(168, 136, 76, 0.28);
  background: rgba(28, 32, 27, 0.85);
  color: #f0dfba;
  font-family: inherit;
  font-size: 11.5px;
  text-align: left;
  cursor: pointer;
}

.picker-item:hover {
  border-color: rgba(236, 198, 110, 0.72);
  background: rgba(54, 46, 28, 0.85);
  color: #fff6db;
}

.picker-item.is-current {
  border-color: #6bc49c;
  background: rgba(32, 82, 58, 0.46);
  color: #dcf9eb;
  font-weight: 700;
}

.picker-item-icon {
  width: 20px;
  height: 20px;
  object-fit: contain;
  flex-shrink: 0;
}

.picker-item-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.picker-item-slot {
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid rgba(212, 174, 94, 0.52);
  background: rgba(16, 20, 17, 0.9);
  color: #f3d284;
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
}

.picker-item-qty {
  font-family: var(--hk-font-mono);
  font-size: 10.5px;
  color: #bfe7d1;
  flex-shrink: 0;
}

.picker-empty {
  margin: 4px 0;
  font-size: 11px;
  color: #b7a889;
  text-align: center;
}
</style>
