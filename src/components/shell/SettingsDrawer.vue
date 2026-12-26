<script setup lang="ts">
// In-game settings drawer mirroring tutienidle GamePanel + SettingsPanel 1:1 (Owner 19).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaModal from '@/components/common/WuxiaModal.vue'
import WuxiaSlider from '@/components/common/WuxiaSlider.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { applyAppLocale, LOCALE_OPTIONS, type I18nLocaleTarget } from '@/composables/locale'
import { activeUiScale, saveUiScale, UI_SCALE_OPTIONS } from '@/composables/uiScale'
import type { Ws3dQualityProfile, Ws3dSeasonMode } from '@/game/ws3d/ws3dLivingWorldTypes'
import type { TimeOfDayMode, WeatherOverrideMode } from '@/game/ws3d/ws3dSchema'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'

type SettingsTab = 'audio' | 'display' | 'system'
const isDevToolsEnabled = import.meta.env.DEV
type SupportedLocale = (typeof LOCALE_OPTIONS)[number]
type UiScaleOption = (typeof UI_SCALE_OPTIONS)[number]

const QUALITY_PRESETS: readonly Ws3dQualityProfile[] = ['low', 'medium', 'high', 'ultra']
const SEASON_PRESETS: readonly Ws3dSeasonMode[] = ['spring', 'summer', 'autumn', 'winter', 'auto']
const TIME_PRESETS: readonly TimeOfDayMode[] = ['auto', 'dawn', 'noon', 'dusk', 'night']
const WEATHER_PRESETS: readonly WeatherOverrideMode[] = [
  'biome',
  'clear',
  'rain',
  'snow',
  'cherry-blossoms',
  'falling-leaves',
  'mist',
]

withDefaults(
  defineProps<{
    open: boolean
    inWorld?: boolean
  }>(),
  { inWorld: false },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'saveNow'): void
  (e: 'returnToTitle'): void
  (e: 'openLiveTuner'): void
}>()

const i18n = useI18n()
const { t, te, locale } = i18n
const trHelp = (key: string, params?: Record<string, string | number>): string =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const settingsHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('settings', trHelp))
const authSettings = useAuthSettingsStore()
const activeTab = ref<SettingsTab>('audio')

const volumeChannels = computed(() => [
  {
    id: 'master',
    testId: 'settings-slider-master',
    label: t('settings.channels.master'),
    value: authSettings.masterVolume,
    apply: (v: number) => authSettings.setMasterVolume(v),
  },
  {
    id: 'bgm',
    testId: 'settings-slider-bgm',
    label: t('settings.channels.bgm'),
    value: authSettings.musicVolume,
    apply: (v: number) => authSettings.setMusicVolume(v),
  },
  {
    id: 'ambient',
    testId: 'settings-slider-ambient',
    label: t('settings.channels.ambient'),
    value: authSettings.ambientVolume,
    apply: (v: number) => authSettings.setAmbientVolume(v),
  },
  {
    id: 'sfx',
    testId: 'settings-slider-sfx',
    label: t('settings.channels.sfx'),
    value: authSettings.sfxVolume,
    apply: (v: number) => authSettings.setSfxVolume(v),
  },
  {
    id: 'ui',
    testId: 'settings-slider-ui',
    label: t('settings.channels.ui'),
    value: authSettings.uiVolume,
    apply: (v: number) => authSettings.setUiVolume(v),
  },
])

function selectScale(scale: UiScaleOption): void {
  saveUiScale(scale)
}

function selectLocale(next: SupportedLocale): void {
  void applyAppLocale(i18n as unknown as I18nLocaleTarget, next)
}
</script>

<template>
  <WuxiaModal
    :open="open"
    :title="t('settings.title')"
    :help-tooltip="settingsHelpTooltip"
    help-test-id="settings-help-btn"
    variant="paper"
    width="min(1065px, calc(100% - 16px))"
    height="min(608px, calc(100% - 16px))"
    @close="emit('close')"
  >
    <div class="wx-settings-panel" data-testid="settings-drawer">
      <nav class="wx-settings-panel__nav" :aria-label="t('settings.title')">
        <WuxiaTabButton
          class="wx-settings-panel__nav-seal"
          :selected="activeTab === 'audio'"
          data-testid="settings-tab-audio"
          @click="activeTab = 'audio'"
        >
          {{ t('settings.tabs.audio') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          class="wx-settings-panel__nav-seal"
          :selected="activeTab === 'display'"
          data-testid="settings-tab-display"
          @click="activeTab = 'display'"
        >
          {{ t('settings.tabs.display') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          class="wx-settings-panel__nav-seal"
          :selected="activeTab === 'system'"
          data-testid="settings-tab-system"
          @click="activeTab = 'system'"
        >
          {{ t('settings.tabs.system') }}
        </WuxiaTabButton>
      </nav>

      <div class="wx-settings-panel__workspace">
        <WuxiaCard
          v-if="activeTab === 'audio'"
          :title="t('settings.tabs.audio')"
          class="wx-settings-section"
        >
          <div class="wx-audio-stack">
            <label v-for="ch in volumeChannels" :key="ch.id" class="wx-audio-row">
              <span>{{ ch.label }}</span>
              <WuxiaSlider
                :model-value="Math.round(ch.value * 100)"
                :disabled="!authSettings.enabled"
                :test-id="ch.testId"
                :aria-label="ch.label"
                @update:model-value="(pct) => ch.apply(pct / 100)"
              />
              <span class="wx-audio-val">{{ Math.round(ch.value * 100) }}%</span>
            </label>
          </div>
          <div class="wx-toggle-strip">
            <WuxiaTabButton
              class="wx-toggle-btn"
              :selected="authSettings.enabled"
              data-testid="settings-toggle-mute"
              @click="authSettings.setEnabled(!authSettings.enabled)"
            >
              {{ t('onboarding.auth.settings.audioEnabled') }}
            </WuxiaTabButton>
            <WuxiaTabButton
              class="wx-toggle-btn"
              :selected="authSettings.reducedMotion"
              data-testid="settings-toggle-reduced-motion"
              @click="authSettings.setReducedMotion(!authSettings.reducedMotion)"
            >
              {{ t('settings.reducedMotionLabel') }}
            </WuxiaTabButton>
          </div>
          <p class="wx-section-note" data-testid="settings-audio-peritune-credit">
            {{ te('hud.bgmPlayer.perituneCredit') ? t('hud.bgmPlayer.perituneCredit') : 'Orchestral BGM: PeriTune (Sei Mutsuki) - CC BY 4.0' }}
          </p>
        </WuxiaCard>

        <template v-else-if="activeTab === 'display'">
          <WuxiaCard :title="t('settings.uiScaleLabel')" class="wx-settings-section">
            <div class="wx-chip-options">
              <WuxiaTabButton
                v-for="opt in UI_SCALE_OPTIONS"
                :key="opt"
                class="wx-chip-option"
                :selected="Math.abs(activeUiScale - opt) < 0.01"
                :data-testid="`settings-scale-${opt}`"
                @click="selectScale(opt)"
              >
                {{ Math.round(opt * 100) }}%
              </WuxiaTabButton>
            </div>
          </WuxiaCard>

          <WuxiaCard :title="t('settings.sections.ws3dDisplay')" class="wx-settings-section">
            <p class="wx-section-note">{{ t('settings.dofHint') }}</p>
            <div class="wx-toggle-strip">
              <WuxiaTabButton
                class="wx-toggle-btn"
                :selected="authSettings.dofEnabled"
                data-testid="settings-toggle-dof"
                @click="authSettings.setDofEnabled(!authSettings.dofEnabled)"
              >
                {{ t('settings.dofLabel') }}: {{ authSettings.dofEnabled ? t('settings.enabledState') : t('settings.disabledState') }}
              </WuxiaTabButton>
              <WuxiaTabButton
                class="wx-toggle-btn"
                :selected="authSettings.reducedMotion"
                data-testid="settings-toggle-reduced-motion"
                @click="authSettings.setReducedMotion(!authSettings.reducedMotion)"
              >
                {{ t('settings.reducedMotionLabel') }}: {{ authSettings.reducedMotion ? t('settings.enabledState') : t('settings.disabledState') }}
              </WuxiaTabButton>
              <WuxiaTabButton
                v-if="isDevToolsEnabled && inWorld"
                class="wx-toggle-btn"
                :selected="false"
                data-testid="settings-open-live-tuner"
                @click="emit('openLiveTuner')"
              >
                {{ t('settings.liveTuner.openBtn') }}
              </WuxiaTabButton>
            </div>
          </WuxiaCard>

          <WuxiaCard :title="t('settings.liveTuner.displayPresetsTitle')" class="wx-settings-section">
            <p class="wx-section-note">{{ t('settings.liveTuner.displayPresetsHint') }}</p>
            <div class="wx-preset-stack">
              <div class="wx-preset-row">
                <span class="wx-preset-lbl">{{ t('settings.liveTuner.qualityLabel') }}</span>
                <div class="wx-preset-chips">
                  <WuxiaTabButton
                    v-for="profile in QUALITY_PRESETS"
                    :key="profile"
                    class="wx-preset-btn"
                    :selected="authSettings.qualityProfile === profile"
                    :data-testid="`settings-quality-${profile}`"
                    @click="authSettings.setQualityProfile(profile)"
                  >
                    {{ t(`settings.liveTuner.qualityOptions.${profile}`) }}
                  </WuxiaTabButton>
                </div>
              </div>
              <div class="wx-preset-row">
                <span class="wx-preset-lbl">{{ t('settings.liveTuner.seasonLabel') }}</span>
                <div class="wx-preset-chips">
                  <WuxiaTabButton
                    v-for="mode in SEASON_PRESETS"
                    :key="mode"
                    class="wx-preset-btn"
                    :selected="authSettings.seasonMode === mode"
                    :data-testid="`settings-season-${mode}`"
                    @click="authSettings.setSeasonMode(mode)"
                  >
                    {{ t(`settings.liveTuner.seasonOptions.${mode}`) }}
                  </WuxiaTabButton>
                </div>
              </div>
              <div class="wx-preset-row">
                <span class="wx-preset-lbl">{{ t('settings.liveTuner.timeOfDayLabel') }}</span>
                <div class="wx-preset-chips">
                  <WuxiaTabButton
                    v-for="mode in TIME_PRESETS"
                    :key="mode"
                    class="wx-preset-btn"
                    :selected="authSettings.timeOfDayMode === mode"
                    :data-testid="`settings-time-${mode}`"
                    @click="authSettings.setTimeOfDayMode(mode)"
                  >
                    {{ t(`settings.liveTuner.timeOfDayOptions.${mode}`) }}
                  </WuxiaTabButton>
                </div>
              </div>
              <div class="wx-preset-row">
                <span class="wx-preset-lbl">{{ t('settings.liveTuner.weatherLabel') }}</span>
                <div class="wx-preset-chips">
                  <WuxiaTabButton
                    v-for="mode in WEATHER_PRESETS"
                    :key="mode"
                    class="wx-preset-btn"
                    :selected="authSettings.weatherMode === mode"
                    :data-testid="`settings-weather-${mode}`"
                    @click="authSettings.setWeatherMode(mode)"
                  >
                    {{ t(`settings.liveTuner.weatherOptions.${mode}`) }}
                  </WuxiaTabButton>
                </div>
              </div>
            </div>
          </WuxiaCard>

          <WuxiaCard :title="t('settings.controlSchemeTitle')" class="wx-settings-section">
            <p class="wx-section-note">{{ t('settings.controlSchemeDesc') }}</p>
            <div class="wx-toggle-strip">
              <WuxiaTabButton
                class="wx-toggle-btn"
                :selected="authSettings.controlScheme === 'mouse_keyboard'"
                data-testid="settings-control-scheme-mouse_keyboard"
                @click="authSettings.setControlScheme('mouse_keyboard')"
              >
                {{ t('settings.controlSchemeOptions.mouse_keyboard') }}
              </WuxiaTabButton>
              <WuxiaTabButton
                class="wx-toggle-btn"
                :selected="authSettings.controlScheme === 'keyboard_only'"
                data-testid="settings-control-scheme-keyboard_only"
                @click="authSettings.setControlScheme('keyboard_only')"
              >
                {{ t('settings.controlSchemeOptions.keyboard_only') }}
              </WuxiaTabButton>
            </div>
            <p class="wx-scheme-summary" data-testid="settings-control-scheme-summary">
              {{ t(`settings.controlSchemeSummary.${authSettings.controlScheme}`) }}
            </p>
          </WuxiaCard>

          <WuxiaCard :title="t('settings.localeLabel')" class="wx-settings-section">
            <p class="wx-section-note">{{ t('settings.languageNote') }}</p>
            <div class="wx-chip-options">
              <WuxiaTabButton
                v-for="loc in LOCALE_OPTIONS"
                :key="loc"
                class="wx-chip-option"
                :selected="locale === loc"
                :data-testid="`settings-locale-${loc}`"
                @click="selectLocale(loc)"
              >
                {{ t(`settings.locales.${loc}`) }}
              </WuxiaTabButton>
            </div>
          </WuxiaCard>
        </template>

        <template v-else>
          <p class="wx-settings-warning">{{ t('settings.autosaveNote') }}</p>
          <WuxiaCard :title="t('settings.sections.storage')" class="wx-settings-section">
            <div v-if="inWorld" class="wx-system-actions">
              <WuxiaActionButton
                class="wx-system-action-btn"
                data-testid="settings-save-now"
                @click="emit('saveNow')"
              >
                {{ t('hud.saveNow') }}
              </WuxiaActionButton>
              <WuxiaActionButton
                class="wx-system-action-btn"
                :danger="true"
                data-testid="settings-return-title"
                @click="emit('returnToTitle')"
              >
                {{ t('hud.returnToTitle') }}
              </WuxiaActionButton>
            </div>
            <p v-else class="wx-section-note">{{ t('settings.outOfWorldHint') }}</p>
          </WuxiaCard>
        </template>
      </div>
    </div>
  </WuxiaModal>
</template>

<style scoped>
.wx-settings-panel {
  height: 100%;
  width: 100%;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(140px, 190px) minmax(0, 1fr);
  gap: 16px;
  padding-top: 8px;
}

.wx-settings-panel__nav {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.wx-settings-panel__nav-seal {
  width: 100%;
  min-height: 44px;
  font-size: 16px;
}

.wx-settings-panel__workspace {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: 12px 4px 8px;
}
.wx-settings-panel__workspace::-webkit-scrollbar {
  display: none;
}

.wx-settings-section {
  flex-shrink: 0;
  --paper-text: #f3e4c4;
  --paper-text-soft: #d3bd92;
  --paper-line: rgba(178, 138, 67, 0.35);
  color: #f3e4c4;
}

.wx-audio-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 660px;
}

.wx-audio-row {
  display: grid;
  grid-template-columns: 170px minmax(0, 1fr) 48px;
  gap: 18px;
  align-items: center;
  font-size: 17px;
  color: #f3e4c4;
}

.wx-audio-val {
  min-width: 3ch;
  text-align: right;
  color: #d3bd92;
}

.wx-toggle-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
}

.wx-toggle-btn {
  min-height: 36px;
  padding: 0 16px;
  font-size: 14px;
}

.wx-preset-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wx-preset-row {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}

.wx-preset-lbl {
  font-size: 13px;
  font-weight: 600;
  color: #e6d4ad;
}

.wx-preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.wx-preset-btn {
  min-height: 30px;
  padding: 0 11px;
  font-size: 12.5px;
}

.wx-section-note {
  margin: 0 0 12px;
  color: #d3bd92;
  font-size: 13px;
}

.wx-scheme-summary {
  margin: 10px 0 0;
  color: #f3e4c4;
  font-size: 12.5px;
  line-height: 1.45;
  padding: 6px 10px;
  border-radius: 4px;
  border: 1px solid rgba(178, 138, 67, 0.32);
  background: rgba(20, 24, 21, 0.68);
}

.wx-chip-options {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.wx-chip-option {
  width: 140px;
  height: 44px;
  font-size: 17px;
}

.wx-settings-warning {
  flex-shrink: 0;
  margin: 0;
  padding: 9px 12px;
  color: #5b4528;
  border: 1px solid rgba(178, 138, 67, 0.45);
  background: rgba(242, 228, 200, 0.65);
  font-family: var(--hk-font-ui);
  font-size: 13.5px;
}

.wx-system-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 220px));
  gap: 12px;
}

.wx-system-action-btn {
  width: 220px;
  max-width: 100%;
  height: calc(220px * 324 / 1225);
  font-size: 15px;
}

@media (max-width: 760px) {
  .wx-settings-panel {
    grid-template-columns: 1fr;
    grid-template-rows: auto 1fr;
  }

  .wx-settings-panel__nav {
    flex-direction: row;
    flex-wrap: wrap;
  }

  .wx-settings-panel__nav-seal {
    width: auto;
    flex: 1 1 120px;
  }
}
</style>
