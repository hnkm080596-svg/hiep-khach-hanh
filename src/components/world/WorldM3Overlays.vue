<script setup lang="ts">
// Lazy-loaded M3 HUD overlays for Relay fast travel, NPC dialog, and non-blocking travel notices.
import { defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { ActiveNpcDialogState } from '@/stores/worldHudStore'

const RelayTravelModal = defineAsyncComponent(() => import('./RelayTravelModal.vue'))
const NpcDialogOverlay = defineAsyncComponent(() => import('./NpcDialogOverlay.vue'))

interface Props {
  relayModalOpen: boolean
  travelZones: readonly WorldZoneDef[]
  unlockedRelayIds: readonly string[]
  currentZoneId: string
  guidedZoneId?: string | null
  satKhi: number
  redNameRelayExempt: boolean
  convoyLocked?: boolean
  activeNpcDialog: ActiveNpcDialogState | null
  travelToastKey: string | null
}

defineProps<Props>()
const emit = defineEmits<{
  (e: 'travelRelay', relayId: string): void
  (e: 'guideZone', zoneId: string): void
  (e: 'closeRelays'): void
  (e: 'closeNpcDialog'): void
  (e: 'openProfession'): void
  (e: 'clearToast'): void
}>()

const { t } = useI18n()
</script>

<template>
  <div>
    <div v-if="travelToastKey" class="m3-toast" data-testid="m3-travel-toast">
      <span>{{ t(travelToastKey) }}</span>
      <button type="button" class="m3-toast-x" @click="emit('clearToast')">x</button>
    </div>

    <RelayTravelModal
      v-if="relayModalOpen"
      :travel-zones="travelZones"
      :unlocked-relay-ids="unlockedRelayIds"
      :current-zone-id="currentZoneId"
      :guided-zone-id="guidedZoneId"
      :sat-khi="satKhi"
      :red-name-relay-exempt="redNameRelayExempt"
      :convoy-locked="convoyLocked"
      :error-key="travelToastKey"
      @travel="(relayId) => emit('travelRelay', relayId)"
      @guide="(zoneId) => emit('guideZone', zoneId)"
      @close="emit('closeRelays')"
    />

    <NpcDialogOverlay
      v-if="activeNpcDialog"
      :dialog="activeNpcDialog"
      @close="emit('closeNpcDialog')"
      @open-profession="emit('openProfession')"
    />
  </div>
</template>

<style scoped>
.m3-toast {
  position: absolute;
  top: 52px;
  right: 14px;
  z-index: 22;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 5px;
  border: 1px solid #8a4e40;
  background: rgba(38, 22, 18, 0.94);
  color: #f6b5a5;
  font-size: 12px;
}
.m3-toast-x {
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
}
</style>
