<script setup lang="ts">
// Auth Scene opening screen with Wuxia wordmark and 5 stacked ink-gold action buttons.
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import AuthPillButton from './AuthPillButton.vue'
import LoginLogoBlock from './LoginLogoBlock.vue'

const logo = useTemplateRef<InstanceType<typeof LoginLogoBlock>>('logo')

defineExpose({
  prepareArt: (signal: AbortSignal) =>
    logo.value ? logo.value.prepare(signal) : Promise.resolve(),
})

defineProps<{
  resumeAvailable: boolean
  ready: boolean
  busy: boolean
  error: string
  cloudOnly?: boolean
}>()

const emit = defineEmits<{
  authenticate: [mode: 'login' | 'register']
  play: []
  settings: []
  exit: []
}>()

const { t, te } = useI18n()
const allowSelfSignup = import.meta.env.VITE_ALLOW_SELF_SIGNUP !== 'false'
</script>

<template>
  <section class="login-opening" data-testid="login-opening">
    <LoginLogoBlock ref="logo" />
    <nav class="login-opening__actions" :aria-label="t('onboarding.auth.eyebrow')">
      <AuthPillButton
        data-testid="opening-login-button"
        :disabled="busy"
        @click="emit('authenticate', 'login')"
      >
        {{ t('onboarding.auth.tabs.login') }}
      </AuthPillButton>
      <AuthPillButton
        data-testid="opening-register-button"
        :disabled="busy || !allowSelfSignup"
        @click="emit('authenticate', 'register')"
      >
        {{ t('onboarding.auth.createAccount') }}
      </AuthPillButton>
      <AuthPillButton
        :data-testid="resumeAvailable ? 'auth-continue-button' : 'auth-guest-button'"
        :disabled="busy || !ready || Boolean(cloudOnly) || (!resumeAvailable && !allowSelfSignup)"
        :aria-busy="busy"
        @click="emit('play')"
      >
        {{ resumeAvailable ? t('onboarding.auth.continueNoName') : t('onboarding.auth.guest.button') }}
      </AuthPillButton>
      <AuthPillButton
        data-testid="opening-settings-button"
        :disabled="busy"
        @click="emit('settings')"
      >
        {{ t('onboarding.auth.settingsTitle') }}
      </AuthPillButton>
      <AuthPillButton
        data-testid="opening-exit-button"
        :disabled="busy"
        @click="emit('exit')"
      >
        {{ t('onboarding.auth.exit.title') }}
      </AuthPillButton>
      <p v-if="cloudOnly" class="login-opening__hint" data-testid="auth-cloud-only-hint">
        {{
          te('onboarding.auth.cloudOnlyPlaytestHint')
            ? t('onboarding.auth.cloudOnlyPlaytestHint')
            : 'onboarding.auth.cloudOnlyPlaytestHint'
        }}
      </p>
      <p v-if="error" class="login-opening__error" role="alert">{{ error }}</p>
    </nav>
  </section>
</template>

<style scoped>
.login-opening {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: start;
  justify-items: center;
  padding: 46px 96px;
}
.login-opening :deep(.login-logo) {
  width: 540px;
}
.login-opening__actions {
  position: absolute;
  left: 565px;
  top: 295px;
  width: 310px;
  display: grid;
  gap: 2px;
  z-index: 11;
}
.login-opening__actions :deep(.auth-pill-button) {
  min-height: 68px;
  font-size: 27px;
}
.login-opening__error {
  color: #983a23;
  background: #f5ead6e6;
  padding: 10px 12px;
  margin: 6px 0 0;
  font-size: 16px;
  border: 1px solid #b99559;
  text-align: center;
}
.login-opening__hint {
  color: #4f3a1f;
  background: #f5ead6d9;
  padding: 6px 10px;
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.35;
  border: 1px solid #b99559;
  text-align: center;
}

.auth-entry-pending .login-opening :deep(.login-logo),
.auth-entry-pending .login-opening__actions > :deep(.auth-pill-button),
.auth-entry-pending .login-opening__hint {
  visibility: hidden;
  opacity: 0;
  transform: translateY(-18px);
}
.auth-entry-ready .login-opening :deep(.login-logo),
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button) {
  animation: auth-menu-enter 280ms ease-out both;
}
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button:nth-child(1)) {
  animation-delay: 140ms;
}
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button:nth-child(2)) {
  animation-delay: 200ms;
}
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button:nth-child(3)) {
  animation-delay: 260ms;
}
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button:nth-child(4)) {
  animation-delay: 320ms;
}
.auth-entry-ready .login-opening__actions > :deep(.auth-pill-button:nth-child(5)) {
  animation-delay: 380ms;
}
@keyframes auth-menu-enter {
  from {
    visibility: hidden;
    opacity: 0;
    transform: translateY(-18px);
  }
  to {
    visibility: visible;
    opacity: 1;
    transform: translateY(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .auth-entry-ready .login-opening :deep(.login-logo),
  .auth-entry-ready .login-opening__actions > :deep(.auth-pill-button) {
    animation: none;
    visibility: visible;
    opacity: 1;
    transform: none;
  }
}
:global(html[data-reduced-motion='true'] .auth-entry-ready .login-logo),
:global(html[data-reduced-motion='true'] .auth-entry-ready .login-opening__actions > .auth-pill-button) {
  animation: none;
  visibility: visible;
  opacity: 1;
  transform: none;
}
</style>
