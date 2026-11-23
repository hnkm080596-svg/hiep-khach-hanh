<script setup lang="ts">
// Compact M2+M3 drawer and Relay Travel navigation toolbar mounted inside the overworld stage overlay.
import { useI18n } from 'vue-i18n'
import type { M2DrawerId } from '@/stores/worldHudStore'

interface Props {
  activeDrawer: M2DrawerId | null
}

defineProps<Props>()
const emit = defineEmits<{
  (e: 'toggle', drawerId: M2DrawerId): void
  (e: 'openRelays'): void
}>()

const { t } = useI18n()

const DRAWER_ITEMS: readonly { readonly id: M2DrawerId; readonly labelKey: string }[] = [
  { id: 'heart_methods', labelKey: 'hud.m2.heartMethods' },
  { id: 'progression', labelKey: 'hud.m2.progression' },
  { id: 'equipment', labelKey: 'hud.m2.equipment' },
  { id: 'natal_weapon', labelKey: 'hud.m2.natalWeapon' },
  { id: 'profession_market', labelKey: 'hud.m2.professionMarket' },
  { id: 'jianghu_chronicle', labelKey: 'hud.m2.jianghuChronicle' },
  { id: 'dungeon_bestiary', labelKey: 'hud.m2.dungeonBestiary' },
  { id: 'multiplayer_hub', labelKey: 'hud.m2.multiplayerHub' },
  { id: 'merchant', labelKey: 'hud.m2.merchant' },
  { id: 'sect', labelKey: 'hud.m2.sect' },
]
</script>

<template>
  <nav class="m2-toolbar" data-testid="hud-m2-toolbar">
    <button
      v-for="item in DRAWER_ITEMS"
      :key="item.id"
      type="button"
      class="m2-tab-btn"
      :class="{ 'is-active': activeDrawer === item.id }"
      :data-testid="`btn-drawer-${item.id}`"
      @click="emit('toggle', item.id)"
    >
      {{ t(item.labelKey) }}
    </button>
    <button
      type="button"
      class="m2-tab-btn m3-relay-btn"
      data-testid="btn-open-relays"
      @click="emit('openRelays')"
    >
      {{ t('hud.m2.relays') }}
    </button>
  </nav>
</template>

<style scoped>
.m2-toolbar {
  position: absolute;
  top: 12px;
  right: 14px;
  z-index: 16;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: calc(100% - 285px);
  gap: 4px;
  pointer-events: auto;
}

.m2-tab-btn {
  padding: 3.5px 7px;
  border: 1px solid #415147;
  border-radius: 5px;
  background: rgba(19, 27, 23, 0.9);
  color: #e6dac3;
  font-size: 10.5px;
  cursor: pointer;
}

.m2-tab-btn.is-active {
  border-color: #d6b262;
  color: #f4d68c;
  background: rgba(42, 36, 20, 0.94);
}

.m3-relay-btn {
  border-color: #5b7265;
}
</style>
