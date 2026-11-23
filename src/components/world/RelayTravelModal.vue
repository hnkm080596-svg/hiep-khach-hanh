<script setup lang="ts">
// Modal listing all travelable zones and Relay Stations with 1-click fast travel.
import { useI18n } from 'vue-i18n'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { resolveZoneTitleKey } from './worldZoneTitles'

interface Props {
  travelZones: readonly WorldZoneDef[]
  unlockedRelayIds: readonly string[]
  currentZoneId: string
  guidedZoneId?: string | null
  satKhi: number
  redNameRelayExempt: boolean
  convoyLocked?: boolean
  errorKey?: string | null
}

defineProps<Props>()
const emit = defineEmits<{
  (e: 'travel', relayId: string): void
  (e: 'guide', zoneId: string): void
  (e: 'close'): void
}>()

const { t, te } = useI18n()

function formatZoneTitle(zone: WorldZoneDef): string {
  const key = resolveZoneTitleKey(zone.id)
  return key && te(key) ? t(key) : zone.name
}
</script>

<template>
  <div class="relay-backdrop" data-testid="relay-travel-modal" @click.self="emit('close')">
    <section class="relay-card">
      <header class="relay-head">
        <div>
          <h2>{{ t('relay.title') }}</h2>
          <p class="subtitle">{{ t('relay.subtitle') }}</p>
        </div>
        <button
          type="button"
          class="close-btn"
          data-testid="btn-close-relay-modal"
          @click="emit('close')"
        >
          {{ t('relay.closeBtn') }}
        </button>
      </header>

      <p v-if="satKhi > 0 && !redNameRelayExempt" class="warn-banner">
        {{ t('relay.satKhiWarning') }}
      </p>
      <p v-if="convoyLocked" class="warn-banner" data-testid="relay-convoy-lock-banner">
        {{ t('relay.errors.convoy_blocks_fast_travel') }}
      </p>
      <p v-if="errorKey" class="warn-banner">{{ t(errorKey) }}</p>

      <div class="zone-list">
        <article v-for="zone in travelZones" :key="zone.id" class="zone-block">
          <div class="row-between">
            <strong>{{ formatZoneTitle(zone) }}</strong>
            <div class="zone-actions">
              <button
                v-if="zone.id !== currentZoneId"
                type="button"
                class="guide-btn"
                :class="{ 'is-active': guidedZoneId === zone.id }"
                :data-testid="`btn-guide-zone-${zone.id}`"
                @click="emit('guide', zone.id)"
              >
                {{ guidedZoneId === zone.id ? t('ux.guidingWind.guidingBadge') : t('ux.guidingWind.guideBtn') }}
              </button>
              <span v-if="zone.id === currentZoneId" class="here-pill">
                {{ t('relay.currentZoneBadge') }}
              </span>
            </div>
          </div>

          <div v-for="relay in zone.relayStations" :key="relay.id" class="relay-row">
            <div>
              <span>{{ relay.label.includes('.') ? t(relay.label) : relay.label }}</span>
              <span
                class="status-pill"
                :class="{ 'is-open': unlockedRelayIds.includes(relay.id) }"
              >
                {{
                  unlockedRelayIds.includes(relay.id)
                    ? t('relay.unlockedBadge')
                    : t('relay.lockedBadge')
                }}
              </span>
            </div>
            <button
              type="button"
              class="travel-btn"
              :disabled="!unlockedRelayIds.includes(relay.id)"
              :data-testid="`btn-travel-relay-${relay.id}`"
              @click="emit('travel', relay.id)"
            >
              {{ t('relay.travelBtn') }}
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.relay-backdrop {
  position: absolute;
  inset: 0;
  z-index: 26;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 12, 10, 0.72);
}
.relay-card {
  width: min(560px, 92vw);
  max-height: 82vh;
  padding: 14px;
  border-radius: 8px;
  border: 1px solid #485b4e;
  background: #141c17;
  color: #efe5cf;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}
.relay-head,
.row-between,
.relay-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.relay-head h2 {
  margin: 0;
  font-size: 16px;
  color: #ebd08c;
}
.subtitle {
  margin: 2px 0 0;
  font-size: 11px;
  color: #9fb0a4;
}
.zone-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.zone-block {
  padding: 10px;
  border-radius: 6px;
  border: 1px solid #344339;
  background: #1a231e;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.here-pill,
.status-pill {
  margin-left: 6px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid #425348;
  background: #202a24;
  font-size: 11px;
}
.status-pill.is-open {
  border-color: #6ab582;
  color: #9de0b0;
}
.warn-banner {
  margin: 0;
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #8a4e40;
  background: #2a1815;
  color: #f4a896;
  font-size: 12px;
}
.close-btn,
.travel-btn,
.guide-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #8a7342;
  background: #2f2615;
  color: #fae19e;
  font-size: 12px;
  cursor: pointer;
}
.zone-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.guide-btn {
  padding: 3px 8px;
  border-color: #497864;
  background: #172a22;
  color: #9de0b0;
  font-size: 11px;
}
.guide-btn.is-active {
  border-color: #76e0b8;
  background: #1e3b2f;
}
.travel-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
</style>
