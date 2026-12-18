<script setup lang="ts">
// Du Tien Dao live activity pill plus global dev visual & teleport tuner pill across zones.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import type { ActiveDuTienDaoActivity } from '@/core/homestead/DuTienDaoActivityRuntime'
import type { ActiveIslandActivitySnapshotMeta } from '@/core/world-combat/WorldCombatSnapshot'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import type { M2DrawerId } from '@/stores/worldHudStore'
import type { HomesteadPanelAction } from './useWorldHomesteadController'

const isDevToolsEnabled = import.meta.env.DEV

const props = withDefaults(
  defineProps<{
    readonly currentZoneId: string
    readonly activeDrawer: M2DrawerId | null
    readonly activeStationSpotId: string | null
    readonly activeActivity: ActiveDuTienDaoActivity | ActiveIslandActivitySnapshotMeta | null
    readonly statusKey: string | null
    readonly liveTunerOpen?: boolean
    readonly overworldFishingOpen?: boolean
  }>(),
  {
    liveTunerOpen: false,
    overworldFishingOpen: false,
  },
)

const emit = defineEmits<{
  (e: 'action', payload: HomesteadPanelAction): void
  (e: 'toggleLiveTuner'): void
}>()

const { t, te } = useI18n()
const isInDuTienDao = computed(() => props.currentZoneId === DU_TIEN_DAO_ZONE_ID)
const translatedStatus = computed(() => {
  if (props.activeStationSpotId || !props.statusKey) return null
  return te(props.statusKey) ? t(props.statusKey) : props.statusKey
})
watchSystemNotification(
  () => translatedStatus.value,
  () => (props.statusKey?.includes('.errors.') ? 'warning' : 'info'),
  'homestead',
)
</script>

<template>
  <template v-if="isInDuTienDao">
    <div
      v-if="activeActivity && !activeDrawer"
      class="island-activity-pill"
      data-testid="hud-island-activity-pill"
    >
      <span>
        {{
          t('homestead.activityPillProgress', {
            spot: te(`homestead.spots.${activeActivity.spotId}`) ? t(`homestead.spots.${activeActivity.spotId}`) : activeActivity.spotId,
            pct: Math.round(activeActivity.progress01 * 100),
          })
        }}
      </span>
      <button
        type="button"
        class="wind-clear-btn"
        data-testid="btn-cancel-island-activity-pill"
        @click="emit('action', { kind: 'cancel_spot' })"
      >
        {{ t('homestead.cancelBtn') }}
      </button>
    </div>
  </template>

  <button
    v-if="isDevToolsEnabled && !activeDrawer && !activeStationSpotId && !overworldFishingOpen"
    type="button"
    class="dtd-tuner-pill"
    :class="{ 'is-open': liveTunerOpen }"
    data-testid="btn-dtd-live-tuner-pill"
    :aria-label="t('settings.liveTuner.pillAria')"
    @click="emit('toggleLiveTuner')"
  >
    {{ t('settings.liveTuner.pillLabel') }}
  </button>
</template>

<style scoped>
.island-activity-pill {
  position: absolute;
  left: 50%;
  bottom: 234px;
  transform: translateX(-50%);
  z-index: 16;
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid #d4af5e;
  background: rgba(18, 25, 21, 0.92);
  color: #fae19e;
  font-size: 12px;
}
.wind-clear-btn {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid #4c7d6b;
  background: #17332a;
  color: #e2f7ee;
  font-size: 10px;
  cursor: pointer;
}
.dtd-tuner-pill {
  position: absolute;
  top: 62px;
  right: 16px;
  z-index: 17;
  pointer-events: auto;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(206, 168, 92, 0.82);
  background: rgba(24, 21, 16, 0.92);
  color: #f6dc9b;
  font-family: var(--hk-font-ui);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.42);
  transition: border-color 0.14s ease, background 0.14s ease;
}
.dtd-tuner-pill:hover,
.dtd-tuner-pill.is-open {
  border-color: #7ee3b8;
  background: rgba(24, 62, 48, 0.94);
  color: #e6fff4;
}
</style>
