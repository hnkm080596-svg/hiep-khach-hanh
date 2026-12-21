<script setup lang="ts">
// Auth Scene settings drawer content matching tutienidle LoginSettingsContent 1:1 (Owner 19).
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaSlider from '@/components/common/WuxiaSlider.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import {
  applyAppLocale,
  LOCALE_OPTIONS,
  type AppLocale,
  type I18nLocaleTarget,
} from '@/composables/locale'
import { activeUiScale, saveUiScale, UI_SCALE_OPTIONS } from '@/composables/uiScale'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

withDefaults(defineProps<{ hasSavedProgress?: boolean }>(), { hasSavedProgress: false })
const emit = defineEmits<{ (e: 'resetSave'): void }>()

const i18n = useI18n()
const { t, locale } = i18n
const settings = useAuthSettingsStore()
const confirmingReset = ref(false)

function selectScale(scale: number): void {
  saveUiScale(scale)
}

function selectLanguage(next: AppLocale): void {
  void applyAppLocale(i18n as unknown as I18nLocaleTarget, next)
}
</script>

<template>
  <div class="login-settings-content" data-testid="auth-settings-panel">
    <WuxiaCard :title="t('onboarding.auth.settings.audioTitle')" class="login-settings-card">
      <div class="settings-sliders">
        <label class="settings-slider">
          <span>{{ t('onboarding.auth.settings.masterVolume') }}</span>
          <WuxiaSlider
            :model-value="Math.round(settings.masterVolume * 100)"
            :disabled="!settings.enabled"
            :aria-label="t('onboarding.auth.settings.masterVolume')"
            @update:model-value="(pct) => settings.setMasterVolume(pct / 100)"
          />
          <strong>{{ Math.round(settings.masterVolume * 100) }}%</strong>
        </label>

        <label class="settings-slider">
          <span>{{ t('onboarding.auth.settings.musicVolume') }}</span>
          <WuxiaSlider
            :model-value="Math.round(settings.musicVolume * 100)"
            :disabled="!settings.enabled"
            :aria-label="t('onboarding.auth.settings.musicVolume')"
            @update:model-value="(pct) => settings.setMusicVolume(pct / 100)"
          />
          <strong>{{ Math.round(settings.musicVolume * 100) }}%</strong>
        </label>

        <label class="settings-slider">
          <span>{{ t('settings.channels.ambient') }}</span>
          <WuxiaSlider
            :model-value="Math.round(settings.ambientVolume * 100)"
            :disabled="!settings.enabled"
            :aria-label="t('settings.channels.ambient')"
            @update:model-value="(pct) => settings.setAmbientVolume(pct / 100)"
          />
          <strong>{{ Math.round(settings.ambientVolume * 100) }}%</strong>
        </label>

        <label class="settings-slider">
          <span>{{ t('onboarding.auth.settings.sfxVolume') }}</span>
          <WuxiaSlider
            :model-value="Math.round(settings.sfxVolume * 100)"
            :disabled="!settings.enabled"
            :aria-label="t('onboarding.auth.settings.sfxVolume')"
            @update:model-value="(pct) => settings.setSfxVolume(pct / 100)"
          />
          <strong>{{ Math.round(settings.sfxVolume * 100) }}%</strong>
        </label>

        <label class="settings-slider">
          <span>{{ t('settings.channels.ui') }}</span>
          <WuxiaSlider
            :model-value="Math.round(settings.uiVolume * 100)"
            :disabled="!settings.enabled"
            :aria-label="t('settings.channels.ui')"
            @update:model-value="(pct) => settings.setUiVolume(pct / 100)"
          />
          <strong>{{ Math.round(settings.uiVolume * 100) }}%</strong>
        </label>
      </div>

      <div class="settings-toggles">
        <WuxiaTabButton
          class="settings-toggle-btn"
          :selected="settings.enabled"
          data-testid="auth-setting-audio-enabled"
          @click="settings.setEnabled(!settings.enabled)"
        >
          {{ t('onboarding.auth.settings.audioEnabled') }}
        </WuxiaTabButton>
        <WuxiaTabButton
          class="settings-toggle-btn"
          :selected="settings.reducedMotion"
          data-testid="auth-setting-reduced-motion"
          @click="settings.setReducedMotion(!settings.reducedMotion)"
        >
          {{ t('onboarding.auth.settings.reducedMotion') }}
        </WuxiaTabButton>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('onboarding.auth.settings.uiScaleTitle')" class="login-settings-card">
      <div class="settings-chips">
        <WuxiaTabButton
          v-for="scale in UI_SCALE_OPTIONS"
          :key="scale"
          class="settings-chip-btn"
          :selected="Math.abs(activeUiScale - scale) < 0.01"
          @click="selectScale(scale)"
        >
          {{ Math.round(scale * 100) }}%
        </WuxiaTabButton>
      </div>
    </WuxiaCard>

    <WuxiaCard :title="t('onboarding.auth.language')" class="login-settings-card">
      <p class="settings-note">{{ t('settings.languageNote') }}</p>
      <div class="settings-chips">
        <WuxiaTabButton
          v-for="lang in LOCALE_OPTIONS"
          :key="lang"
          class="settings-chip-btn"
          :selected="locale === lang"
          :data-testid="`settings-locale-${lang}`"
          @click="selectLanguage(lang)"
        >
          {{ t(`onboarding.auth.localeNames.${lang}`) }}
        </WuxiaTabButton>
      </div>
    </WuxiaCard>

    <WuxiaCard
      v-if="hasSavedProgress"
      :title="t('onboarding.auth.settings.dataTitle')"
      class="login-settings-card"
    >
      <WuxiaActionButton
        v-if="!confirmingReset"
        class="settings-reset-btn"
        :danger="true"
        data-testid="auth-reset-save-btn"
        @click="confirmingReset = true"
      >
        {{ t('onboarding.auth.settings.resetSaveBtn') }}
      </WuxiaActionButton>
      <div v-else class="settings-reset-confirm">
        <p class="settings-reset-question">{{ t('onboarding.auth.settings.resetSaveConfirmQuestion') }}</p>
        <div class="settings-chips">
          <WuxiaTabButton
            class="settings-chip-btn"
            data-testid="auth-reset-save-cancel"
            @click="confirmingReset = false"
          >
            {{ t('onboarding.auth.settings.resetSaveCancelBtn') }}
          </WuxiaTabButton>
          <WuxiaActionButton
            class="settings-reset-confirm-btn"
            :danger="true"
            data-testid="auth-reset-save-confirm"
            @click="confirmingReset = false; emit('resetSave')"
          >
            {{ t('onboarding.auth.settings.resetSaveConfirmBtn') }}
          </WuxiaActionButton>
        </div>
      </div>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.login-settings-content {
  display: grid;
  gap: 14px;
  padding-top: 6px;
  color: #f3e4c4;
}

.login-settings-card {
  padding-top: 34px;
}

.settings-sliders {
  display: grid;
  gap: 8px;
}

.settings-slider {
  display: grid;
  grid-template-columns: 108px 1fr 44px;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  color: #f3e4c4;
}

.settings-slider strong {
  text-align: right;
  color: #d3bd92;
  font-weight: 600;
}

.settings-toggles {
  display: grid;
  gap: 8px;
  margin-top: 10px;
}

.settings-toggle-btn {
  width: 100%;
  min-height: 32px;
  font-size: 13.5px;
}

.settings-note {
  margin: 0 0 10px;
  color: #d3bd92;
  font-size: 12.5px;
}

.settings-chips {
  display: flex;
  gap: 8px;
}

.settings-chip-btn {
  flex: 1;
  min-height: 38px;
  font-size: 15px;
}

.settings-reset-btn {
  width: 100%;
  height: 44px;
  font-size: 14px;
}

.settings-reset-confirm {
  display: grid;
  gap: 10px;
}

.settings-reset-question {
  margin: 0;
  font-size: 13px;
  color: #f0cfc4;
}

.settings-reset-confirm-btn {
  flex: 1;
  height: 38px;
  font-size: 14px;
}
</style>
