<script setup lang="ts">
// Compact translucent bottom-left HD-2D atmosphere controls cycling Time-of-Day and Weather.
import { useI18n } from 'vue-i18n'
import type {
  TimeOfDayMode,
  WeatherOverrideMode,
  Ws3dEnvironmentMode,
} from '@/game/PhaserHost'

const TIME_ORDER: readonly TimeOfDayMode[] = ['auto', 'dawn', 'noon', 'dusk', 'night']
const WEATHER_ORDER: readonly WeatherOverrideMode[] = [
  'biome',
  'clear',
  'rain',
  'cherry-blossoms',
  'falling-leaves',
  'snow',
  'spores',
  'mist',
]

const props = defineProps<{
  mode: Ws3dEnvironmentMode
}>()

const emit = defineEmits<{
  (e: 'change', next: Ws3dEnvironmentMode): void
}>()

const { t } = useI18n()

function cycleTime(): void {
  const idx = TIME_ORDER.indexOf(props.mode.timeOfDay)
  const next = TIME_ORDER[(idx + 1) % TIME_ORDER.length] ?? 'auto'
  emit('change', { timeOfDay: next, weather: props.mode.weather })
}

function cycleWeather(): void {
  const idx = WEATHER_ORDER.indexOf(props.mode.weather)
  const next = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length] ?? 'biome'
  emit('change', { timeOfDay: props.mode.timeOfDay, weather: next })
}
</script>

<template>
  <div class="hd2d-env-pills" data-testid="hud-hd2d-env-pills">
    <button
      type="button"
      class="env-pill-btn"
      data-testid="btn-hd2d-time"
      @click="cycleTime"
    >
      {{ t('hd2d.env.timePrefix') }}: {{ t(`hd2d.env.time.${props.mode.timeOfDay}`) }}
    </button>
    <button
      type="button"
      class="env-pill-btn"
      data-testid="btn-hd2d-weather"
      @click="cycleWeather"
    >
      {{ t('hd2d.env.weatherPrefix') }}: {{ t(`hd2d.env.weather.${props.mode.weather}`) }}
    </button>
  </div>
</template>

<style scoped>
.hd2d-env-pills {
  position: absolute;
  right: 14px;
  top: 68px;
  z-index: 16;
  display: flex;
  flex-direction: row;
  gap: 6px;
  pointer-events: none;
}

.env-pill-btn {
  pointer-events: auto;
  padding: 3.5px 9px;
  border-radius: 999px;
  border: 1px solid #4c6255;
  background: rgba(15, 22, 19, 0.86);
  color: #e6dac3;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
}

.env-pill-btn:hover {
  border-color: #d6b262;
  color: #f4d68c;
}
</style>
