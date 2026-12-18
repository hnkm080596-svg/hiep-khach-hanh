<script setup lang="ts">
// Frameless locale toggle chips inside the Auth Scene drawer.
import { useI18n } from 'vue-i18n'
import {
  applyAppLocale,
  LOCALE_OPTIONS,
  type AppLocale,
  type I18nLocaleTarget,
} from '@/composables/locale'

const i18n = useI18n()
const { t, locale } = i18n

function selectLocale(option: AppLocale): void {
  void applyAppLocale(i18n as unknown as I18nLocaleTarget, option)
}
</script>

<template>
  <div class="login-locale" role="group" :aria-label="t('onboarding.auth.language')">
    <svg class="login-locale__globe" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18M5 6.5h14M5 17.5h14" />
    </svg>
    <button
      v-for="option in LOCALE_OPTIONS"
      :key="option"
      type="button"
      class="login-locale__option"
      :class="{ active: locale === option }"
      :aria-pressed="locale === option"
      :data-testid="`auth-locale-${option}`"
      @click="selectLocale(option)"
    >
      {{ t(`onboarding.auth.localeNames.${option}`) }}
    </button>
  </div>
</template>

<style scoped>
.login-locale {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: #c9bd9d;
}
.login-locale__globe {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
}
.login-locale__option {
  min-height: 34px;
  padding: 4px 12px;
  border: 0;
  background: none;
  color: #d8c89e;
  font: 500 14px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
  cursor: pointer;
}
.login-locale__option.active {
  color: #ffdf8e;
  font-weight: 700;
  border-bottom: 1px solid #c9a66a;
}
.login-locale__option:hover {
  color: #fff0bd;
}
</style>
