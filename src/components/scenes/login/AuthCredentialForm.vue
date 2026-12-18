<script setup lang="ts">
// Login/Register credential form with format hints, password visibility toggle, and notices.
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { isValidLoginId } from '@/services/auth/AuthService'
import AuthPillButton from './AuthPillButton.vue'

const loginId = defineModel<string>('loginId', { required: true })
const password = defineModel<string>('password', { required: true })

const props = defineProps<{
  mode: 'login' | 'register'
  canSubmit: boolean
  submitting: boolean
  error: string
  resetNotice: boolean
}>()

const emit = defineEmits<{ submit: []; switchMode: [next: 'login' | 'register'] }>()
const { t } = useI18n()
const showPassword = shallowRef(false)
const invalidId = computed(() => Boolean(loginId.value && !isValidLoginId(loginId.value)))
const allowSelfSignup = import.meta.env.VITE_ALLOW_SELF_SIGNUP !== 'false'
</script>

<template>
  <form
    id="auth-credential-panel"
    class="auth-form"
    data-hkh-region="form"
    @submit.prevent="emit('submit')"
  >
    <div class="auth-mode-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        class="auth-mode-tabs__tab"
        :class="{ active: mode === 'login' }"
        :aria-selected="mode === 'login'"
        data-testid="auth-tab-login"
        @click="emit('switchMode', 'login')"
      >
        {{ t('onboarding.auth.tabs.login') }}
      </button>
      <button
        v-if="allowSelfSignup"
        type="button"
        role="tab"
        class="auth-mode-tabs__tab"
        :class="{ active: mode === 'register' }"
        :aria-selected="mode === 'register'"
        data-testid="auth-tab-register"
        @click="emit('switchMode', 'register')"
      >
        {{ t('onboarding.auth.tabs.register') }}
      </button>
    </div>

    <div class="auth-field-row">
      <label class="sr-only" for="auth-input-id">{{ t('onboarding.auth.labels.loginId') }}</label>
      <div class="auth-field">
        <svg class="auth-field__icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="7" r="4" fill="currentColor" />
          <path d="M4 21v-3a8 8 0 0 1 16 0v3Z" fill="currentColor" />
        </svg>
        <input
          id="auth-input-id"
          v-model.trim="loginId"
          autocomplete="username"
          maxlength="20"
          data-testid="auth-input-id"
          :placeholder="t('onboarding.auth.labels.loginId')"
          :title="t('onboarding.auth.placeholders.loginId')"
          :aria-invalid="invalidId ? true : undefined"
          :aria-describedby="invalidId ? 'auth-error-id' : undefined"
        />
      </div>
    </div>

    <div class="auth-field-row">
      <label class="sr-only" for="auth-input-password">{{ t('onboarding.auth.labels.password') }}</label>
      <div class="auth-field">
        <svg class="auth-field__icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="5" y="10" width="14" height="12" rx="1" fill="currentColor" />
          <path d="M8 10V6a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M12 15v3" stroke="#ece1c9" stroke-width="2" />
        </svg>
        <input
          id="auth-input-password"
          v-model="password"
          data-testid="auth-input-password"
          :autocomplete="props.mode === 'register' ? 'new-password' : 'current-password'"
          :type="showPassword ? 'text' : 'password'"
          class="auth-field__password"
          :placeholder="t('onboarding.auth.labels.password')"
          :title="t('onboarding.auth.placeholders.password')"
        />
        <button
          class="auth-field__reveal"
          type="button"
          :aria-pressed="showPassword"
          :aria-label="t('onboarding.auth.showPassword')"
          @click="showPassword = !showPassword"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.5" />
            <path v-if="showPassword" d="m4 3 16 18" />
          </svg>
        </button>
      </div>
    </div>

    <div class="login-notices" aria-live="polite" aria-atomic="true">
      <p v-if="invalidId" id="auth-error-id" class="login-notices__line is-error">
        {{ t('onboarding.auth.errors.invalidId') }} {{ t('onboarding.auth.placeholders.loginId') }}
      </p>
      <p v-else-if="error" id="auth-error-submit" class="login-notices__line is-error" role="alert">
        {{ error }}
      </p>
      <p v-else-if="resetNotice" class="login-notices__line">
        {{ t('onboarding.auth.saveCleared') }}
      </p>
      <p v-else class="login-notices__line is-hint">
        {{ t('onboarding.auth.placeholders.loginId') }} | {{ t('onboarding.auth.placeholders.password') }}
      </p>
    </div>

    <AuthPillButton
      type="submit"
      data-testid="auth-submit-button"
      :disabled="!canSubmit"
      :aria-busy="submitting"
    >
      {{ submitting ? t('onboarding.auth.submitting') : t(`onboarding.auth.submit.${mode}`) }}
    </AuthPillButton>
  </form>
</template>

<style scoped>
.auth-form {
  display: grid;
  gap: 12px;
  text-align: left;
}
.auth-mode-tabs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 1px;
  background: #8f7844;
  border: 1px solid #8f7844;
}
.auth-mode-tabs__tab {
  min-height: 40px;
  border: 0;
  background: #1c150c;
  color: #c9b588;
  font: 600 16px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
  cursor: pointer;
}
.auth-mode-tabs__tab.active {
  background: #352714;
  color: #ffdf8e;
  box-shadow: inset 0 -2px 0 #d4a94e;
}
.auth-field-row {
  display: grid;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
.auth-field {
  position: relative;
  display: flex;
  align-items: center;
  border: 1px solid #8f7a4e;
  border-radius: 3px;
  background: linear-gradient(110deg, #f3e7c9, #e7d7ae);
  box-shadow: inset 0 1px 3px #00000026;
}
.auth-field:focus-within {
  outline: 2px solid #ba9857;
  outline-offset: 1px;
}
.auth-field__icon {
  position: absolute;
  z-index: 2;
  left: 12px;
  width: 18px;
  height: 18px;
  color: #6b5a35;
  pointer-events: none;
}
.auth-field input {
  position: relative;
  z-index: 2;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 8px 14px 8px 40px;
  border: 0;
  border-radius: 4px;
  outline: none;
  background: transparent;
  color: #2f2415;
  font: 500 16px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
}
.auth-field input::placeholder {
  color: #7c6d4e;
  opacity: 1;
}
.auth-field input.auth-field__password {
  padding-right: 42px;
}
.auth-field__reveal {
  position: absolute;
  z-index: 2;
  right: 0;
  top: 0;
  bottom: 0;
  width: 40px;
  padding: 10px;
  border: 0;
  background: none;
  color: #6b5a35;
  cursor: pointer;
}
.auth-field__reveal svg {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
}
.login-notices {
  min-height: 36px;
  display: grid;
  align-items: center;
}
.login-notices__line {
  margin: 0;
  color: #d8c89e;
  font-size: 13px;
  line-height: 1.4;
}
.login-notices__line.is-hint {
  color: #b7a37a;
}
.login-notices__line.is-error {
  color: #f08e77;
}
</style>
