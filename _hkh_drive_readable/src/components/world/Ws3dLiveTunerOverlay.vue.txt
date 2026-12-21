<script setup lang="ts">
// Floating live visual tuner overlay for 4 seasons, day/night, weather, quality, shader overrides, and zone teleport.
import { useI18n } from 'vue-i18n'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type {
  Ws3dLiveTunerOverrides,
  Ws3dQualityProfile,
  Ws3dSeasonMode,
} from '@/game/ws3d/ws3dLivingWorldTypes'
import type { TimeOfDayMode, WeatherOverrideMode } from '@/game/ws3d/ws3dSchema'
import { resolveZoneTitleKey } from './worldZoneTitles'
import Ws3dHeartAuraTunerSection from './Ws3dHeartAuraTunerSection.vue'
import Ws3dKyNgoTunerSection from './Ws3dKyNgoTunerSection.vue'
import Ws3dSkillVfxTunerSection from './Ws3dSkillVfxTunerSection.vue'

const props = withDefaults(
  defineProps<{
    readonly open: boolean
    readonly qualityProfile: Ws3dQualityProfile
    readonly seasonMode: Ws3dSeasonMode
    readonly timeOfDayMode: TimeOfDayMode
    readonly weatherMode: WeatherOverrideMode
    readonly dofEnabled: boolean
    readonly overrides: Ws3dLiveTunerOverrides
    readonly currentZoneId?: string
    readonly travelZones?: readonly WorldZoneDef[]
  }>(),
  { currentZoneId: '', travelZones: () => [] },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'reset'): void
  (e: 'update:qualityProfile', value: Ws3dQualityProfile): void
  (e: 'update:seasonMode', value: Ws3dSeasonMode): void
  (e: 'update:timeOfDayMode', value: TimeOfDayMode): void
  (e: 'update:weatherMode', value: WeatherOverrideMode): void
  (e: 'update:dofEnabled', value: boolean): void
  (e: 'update:overrides', patch: Partial<Ws3dLiveTunerOverrides>): void
  (e: 'teleportZone', zoneId: string): void
}>()

const { t, te } = useI18n()

function formatTeleportZoneLabel(zone: WorldZoneDef): string {
  const key = resolveZoneTitleKey(zone.id)
  return key && te(key) ? t(key) : zone.name
}

const QUALITY_OPTIONS: readonly Ws3dQualityProfile[] = ['low', 'medium', 'high', 'ultra']
const SEASON_OPTIONS: readonly Ws3dSeasonMode[] = ['spring', 'summer', 'autumn', 'winter', 'auto']
const TIME_OPTIONS: readonly TimeOfDayMode[] = ['auto', 'dawn', 'noon', 'dusk', 'night']
const WEATHER_OPTIONS: readonly WeatherOverrideMode[] = [
  'biome',
  'clear',
  'rain',
  'snow',
  'cherry-blossoms',
  'falling-leaves',
  'mist',
]

function readRangeValue(event: Event): number {
  const input = event.target as HTMLInputElement | null
  const num = input ? Number(input.value) : 0
  return Number.isFinite(num) ? num : 0
}

function handleWindInput(event: Event): void {
  emit('update:overrides', { windStrength: readRangeValue(event) })
}

function handleSnowInput(event: Event): void {
  emit('update:overrides', { snowOverride: readRangeValue(event) })
}

function handleLeafAccumInput(event: Event): void {
  emit('update:overrides', { leafAccumOverride: readRangeValue(event) })
}

function handleWetnessInput(event: Event): void {
  emit('update:overrides', { wetnessOverride: readRangeValue(event) })
}

function handleBloomInput(event: Event): void {
  emit('update:overrides', { bloomStrength: readRangeValue(event) })
}

function handleFogInput(event: Event): void {
  emit('update:overrides', { fogOpacityScale: readRangeValue(event) })
}
</script>

<template>
  <aside
    v-if="open"
    class="ws3d-tuner"
    data-testid="ws3d-live-tuner-overlay"
    :aria-label="t('settings.liveTuner.title')"
  >
    <header class="ws3d-tuner__head">
      <div class="ws3d-tuner__title-wrap">
        <h3 class="ws3d-tuner__title">{{ t('settings.liveTuner.title') }}</h3>
        <p class="ws3d-tuner__sub">{{ t('settings.liveTuner.subtitle') }}</p>
      </div>
      <div class="ws3d-tuner__head-actions">
        <button
          type="button"
          class="ws3d-tuner__mini-btn"
          data-testid="live-tuner-reset"
          @click="emit('reset')"
        >
          {{ t('settings.liveTuner.resetBtn') }}
        </button>
        <button
          type="button"
          class="ws3d-tuner__mini-btn is-close"
          data-testid="live-tuner-close"
          @click="emit('close')"
        >
          {{ t('settings.liveTuner.closeBtn') }}
        </button>
      </div>
    </header>

    <div class="ws3d-tuner__body">
      <Ws3dSkillVfxTunerSection
        :overrides="props.overrides"
        @update:overrides="emit('update:overrides', $event)"
      />

      <section class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.seasonLabel') }}</span>
        <div class="ws3d-tuner__chips">
          <button
            v-for="mode in SEASON_OPTIONS"
            :key="mode"
            type="button"
            class="ws3d-tuner__chip"
            :class="{ 'is-active': props.seasonMode === mode }"
            :data-testid="`live-tuner-season-${mode}`"
            @click="emit('update:seasonMode', mode)"
          >
            {{ t(`settings.liveTuner.seasonOptions.${mode}`) }}
          </button>
        </div>
      </section>

      <section class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.timeOfDayLabel') }}</span>
        <div class="ws3d-tuner__chips">
          <button
            v-for="mode in TIME_OPTIONS"
            :key="mode"
            type="button"
            class="ws3d-tuner__chip"
            :class="{ 'is-active': props.timeOfDayMode === mode }"
            :data-testid="`live-tuner-time-${mode}`"
            @click="emit('update:timeOfDayMode', mode)"
          >
            {{ t(`settings.liveTuner.timeOfDayOptions.${mode}`) }}
          </button>
        </div>
      </section>

      <section class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.weatherLabel') }}</span>
        <div class="ws3d-tuner__chips">
          <button
            v-for="mode in WEATHER_OPTIONS"
            :key="mode"
            type="button"
            class="ws3d-tuner__chip"
            :class="{ 'is-active': props.weatherMode === mode }"
            :data-testid="`live-tuner-weather-${mode}`"
            @click="emit('update:weatherMode', mode)"
          >
            {{ t(`settings.liveTuner.weatherOptions.${mode}`) }}
          </button>
        </div>
      </section>

      <section class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.qualityLabel') }}</span>
        <div class="ws3d-tuner__chips">
          <button
            v-for="profile in QUALITY_OPTIONS"
            :key="profile"
            type="button"
            class="ws3d-tuner__chip"
            :class="{ 'is-active': props.qualityProfile === profile }"
            :data-testid="`live-tuner-quality-${profile}`"
            @click="emit('update:qualityProfile', profile)"
          >
            {{ t(`settings.liveTuner.qualityOptions.${profile}`) }}
          </button>
        </div>
      </section>

      <section class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.overridesSection') }}</span>

        <label class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.windLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="2"
            step="0.05"
            :value="props.overrides.windStrength"
            data-testid="live-tuner-slider-wind"
            @input="handleWindInput"
          />
          <span class="ws3d-tuner__val">{{ props.overrides.windStrength.toFixed(2) }}</span>
        </label>

        <div class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.snowLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="1"
            step="0.05"
            :value="props.overrides.snowOverride ?? 0"
            data-testid="live-tuner-slider-snow"
            @input="handleSnowInput"
          />
          <button
            type="button"
            class="ws3d-tuner__auto-tag"
            :class="{ 'is-auto': props.overrides.snowOverride === null }"
            data-testid="live-tuner-snow-auto"
            @click="emit('update:overrides', { snowOverride: null })"
          >
            {{
              props.overrides.snowOverride === null
                ? t('settings.liveTuner.autoBadge')
                : `${Math.round(props.overrides.snowOverride * 100)}%`
            }}
          </button>
        </div>

        <div class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.leafAccumLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="1"
            step="0.05"
            :value="props.overrides.leafAccumOverride ?? 0"
            data-testid="live-tuner-slider-leaf-accum"
            @input="handleLeafAccumInput"
          />
          <button
            type="button"
            class="ws3d-tuner__auto-tag"
            :class="{ 'is-auto': (props.overrides.leafAccumOverride ?? null) === null }"
            data-testid="live-tuner-leaf-accum-auto"
            @click="emit('update:overrides', { leafAccumOverride: null })"
          >
            {{
              (props.overrides.leafAccumOverride ?? null) === null
                ? t('settings.liveTuner.autoBadge')
                : `${Math.round((props.overrides.leafAccumOverride ?? 0) * 100)}%`
            }}
          </button>
        </div>

        <div class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.wetnessLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="1"
            step="0.05"
            :value="props.overrides.wetnessOverride ?? 0"
            data-testid="live-tuner-slider-wetness"
            @input="handleWetnessInput"
          />
          <button
            type="button"
            class="ws3d-tuner__auto-tag"
            :class="{ 'is-auto': props.overrides.wetnessOverride === null }"
            data-testid="live-tuner-wetness-auto"
            @click="emit('update:overrides', { wetnessOverride: null })"
          >
            {{
              props.overrides.wetnessOverride === null
                ? t('settings.liveTuner.autoBadge')
                : `${Math.round(props.overrides.wetnessOverride * 100)}%`
            }}
          </button>
        </div>

        <label class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.bloomLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="1.5"
            step="0.05"
            :value="props.overrides.bloomStrength"
            data-testid="live-tuner-slider-bloom"
            @input="handleBloomInput"
          />
          <span class="ws3d-tuner__val">{{ props.overrides.bloomStrength.toFixed(2) }}</span>
        </label>

        <label class="ws3d-tuner__slider-row">
          <span class="ws3d-tuner__slider-name">{{ t('settings.liveTuner.fogLabel') }}</span>
          <input
            type="range"
            class="ws3d-tuner__range"
            min="0"
            max="2.5"
            step="0.05"
            :value="props.overrides.fogOpacityScale"
            data-testid="live-tuner-slider-fog"
            @input="handleFogInput"
          />
          <span class="ws3d-tuner__val">{{ props.overrides.fogOpacityScale.toFixed(2) }}</span>
        </label>

        <div class="ws3d-tuner__toggles">
          <button
            type="button"
            class="ws3d-tuner__toggle"
            :class="{ 'is-active': props.dofEnabled }"
            data-testid="live-tuner-toggle-dof"
            @click="emit('update:dofEnabled', !props.dofEnabled)"
          >
            {{ t('settings.liveTuner.dofToggleLabel') }}
          </button>
          <button
            type="button"
            class="ws3d-tuner__toggle"
            :class="{ 'is-active': props.overrides.ignDitherEnabled }"
            data-testid="live-tuner-toggle-ign"
            @click="emit('update:overrides', { ignDitherEnabled: !props.overrides.ignDitherEnabled })"
          >
            {{ t('settings.liveTuner.ignDitherLabel') }}
          </button>
        </div>
      </section>

      <Ws3dHeartAuraTunerSection
        :overrides="props.overrides"
        @update:overrides="emit('update:overrides', $event)"
      />

      <Ws3dKyNgoTunerSection />

      <section v-if="props.travelZones.length > 0" class="ws3d-tuner__group">
        <span class="ws3d-tuner__label">{{ t('settings.liveTuner.teleportLabel') }}</span>
        <div class="ws3d-tuner__tp-grid">
          <button
            v-for="zone in props.travelZones"
            :key="zone.id"
            type="button"
            class="ws3d-tuner__chip is-teleport"
            :class="{ 'is-active': props.currentZoneId === zone.id }"
            :disabled="props.currentZoneId === zone.id"
            :data-testid="`live-tuner-teleport-${zone.id}`"
            @click="emit('teleportZone', zone.id)"
          >
            {{ formatTeleportZoneLabel(zone) }}
          </button>
        </div>
      </section>
    </div>

    <footer class="ws3d-tuner__foot">{{ t('settings.liveTuner.hotkeyHint') }}</footer>
  </aside>
</template>

<style scoped>
.ws3d-tuner {
  position: absolute; top: 96px; right: 16px; z-index: 34; pointer-events: auto;
  width: 416px; max-height: calc(100% - 164px); display: flex; flex-direction: column;
  border-radius: 9px; border: 1px solid rgba(196, 158, 86, 0.82);
  background: rgba(18, 16, 12, 0.985); box-shadow: 0 12px 28px rgba(0, 0, 0, 0.58);
  color: #f4e6c7; font-family: var(--hk-font-ui);
}
.ws3d-tuner__head {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;
  padding: 7px 11px 6px; border-bottom: 1px solid rgba(182, 145, 76, 0.34);
}
.ws3d-tuner__title-wrap { min-width: 0; }
.ws3d-tuner__title { margin: 0; font-size: 13px; font-weight: 700; color: #f6dc9b; }
.ws3d-tuner__sub { margin: 1px 0 0; font-size: 10px; color: #cbb68a; }
.ws3d-tuner__head-actions { display: flex; gap: 5px; flex-shrink: 0; }
.ws3d-tuner__mini-btn {
  padding: 3px 8px; border-radius: 5px; border: 1px solid rgba(182, 145, 76, 0.65);
  background: rgba(45, 38, 27, 0.94); color: #f3e4c4; font-size: 10.5px; font-weight: 600; cursor: pointer;
}
.ws3d-tuner__mini-btn.is-close { border-color: rgba(206, 118, 92, 0.72); color: #fbd2c4; }
.ws3d-tuner__body {
  padding: 7px 11px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto;
  scrollbar-width: thin; scrollbar-color: rgba(212, 166, 74, 0.72) rgba(20, 17, 12, 0.5);
}
.ws3d-tuner__group { display: flex; flex-direction: column; gap: 3px; }
.ws3d-tuner__label { font-size: 10.5px; font-weight: 700; color: #dec183; letter-spacing: 0.02em; }
.ws3d-tuner__chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ws3d-tuner__tp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }
.ws3d-tuner__chip.is-teleport {
  padding: 3px 5px; font-size: 10px; text-align: left;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.ws3d-tuner__chip,
.ws3d-tuner__toggle {
  padding: 3px 7px; border-radius: 5px; border: 1px solid rgba(164, 134, 80, 0.55);
  background: rgba(38, 33, 24, 0.94); color: #e6d5b2; font-size: 10.5px; font-weight: 600; cursor: pointer;
}
.ws3d-tuner__chip.is-active,
.ws3d-tuner__toggle.is-active {
  border-color: #7ee3b8; background: rgba(25, 68, 52, 0.96); color: #e8fff5;
}
.ws3d-tuner__slider-row {
  display: grid; grid-template-columns: 90px minmax(0, 1fr) 50px; align-items: center; gap: 6px;
  font-size: 10.5px; line-height: 1.15;
}
.ws3d-tuner__slider-name { color: #e2d1ae; }
.ws3d-tuner__range { width: 100%; accent-color: #d7ad5c; cursor: pointer; }
.ws3d-tuner__val { text-align: right; color: #f6dc9b; font-variant-numeric: tabular-nums; }
.ws3d-tuner__auto-tag {
  padding: 2px 5px; border-radius: 4px; border: 1px solid rgba(164, 134, 80, 0.55);
  background: rgba(45, 38, 27, 0.92); color: #f6dc9b; font-size: 10px; cursor: pointer;
}
.ws3d-tuner__auto-tag.is-auto { border-color: rgba(126, 227, 184, 0.68); color: #bff2dd; }
.ws3d-tuner__toggles { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 1px; }
.ws3d-tuner__foot {
  padding: 4px 11px 6px; border-top: 1px solid rgba(182, 145, 76, 0.28);
  font-size: 10px; color: #b5a076; text-align: center;
}
</style>
