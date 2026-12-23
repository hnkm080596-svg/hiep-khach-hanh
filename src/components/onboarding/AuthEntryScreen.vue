<script setup lang="ts">
// Scene 01 Auth Entry composition root for Hiep Khach Hanh.
// Owns auth flow, cloud-curtain reveal, ambient music ('Giang Son Huu Mong'),
// slide-in drawer (Login/Register/Settings/Exit), and solo/online resume detection.
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  clearSavedJourneyForReset,
  consumeResetNotice,
  inspectLocalCharacterSave,
  readResumeCandidate,
  type ResumeCandidate,
} from '@/composables/resumeSession'
import { useAuthSceneMusic } from '@/composables/useAuthSceneMusic'
import {
  preloadCharacterCreation,
  runOpeningCurtainPreload,
} from '@/presentation/assets/characterCreationPreload'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { authService as defaultAuthService } from '@/services/auth/AuthServiceFactory'
import { isCloudOnlySaveMode } from '@/services/firebase/FirebaseConfig'
import {
  isValidLoginId,
  isValidPassword,
  type AuthenticationMode,
  type AuthErrorCode,
  type AuthService,
  type AuthSession,
} from '@/services/auth/AuthService'
import AuthConfirmModal from '@/components/scenes/login/AuthConfirmModal.vue'
import AuthCredentialForm from '@/components/scenes/login/AuthCredentialForm.vue'
import AuthOpeningCurtain from '@/components/scenes/login/AuthOpeningCurtain.vue'
import AuthPillButton from '@/components/scenes/login/AuthPillButton.vue'
import LoginLocaleChips from '@/components/scenes/login/LoginLocaleChips.vue'
import LoginOpening from '@/components/scenes/login/LoginOpening.vue'
import LoginSceneVista from '@/components/scenes/login/LoginSceneVista.vue'
import LoginSettingsContent from '@/components/scenes/login/LoginSettingsContent.vue'
import LoginSideDrawer from '@/components/scenes/login/LoginSideDrawer.vue'
import SceneDesignCanvas from './SceneDesignCanvas.vue'

const props = withDefaults(
  defineProps<{
    service?: AuthService
    skipCurtain?: boolean
    cloudOnly?: boolean
  }>(),
  { service: undefined, skipCurtain: false, cloudOnly: undefined },
)

const emit = defineEmits<{ authenticated: [session: AuthSession] }>()
const { t, te } = useI18n()
const authMusic = useAuthSceneMusic()
const activeAuthService = computed(() => props.service ?? defaultAuthService)
const cloudOnlyMode = computed(() => props.cloudOnly ?? isCloudOnlySaveMode())

const opening = useTemplateRef<InstanceType<typeof LoginOpening>>('opening')
const vista = useTemplateRef<InstanceType<typeof LoginSceneVista>>('vista')
const curtain = useTemplateRef<InstanceType<typeof AuthOpeningCurtain>>('curtain')

const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')
const entryPending = shallowRef(!props.skipCurtain && !isJsdom && !prefersReducedMotion())
const openingProgress = shallowRef(entryPending.value ? 0.08 : 1)
const openingStageKey = shallowRef<string>('authOpening.stages.opening')

const mode = ref<'login' | 'register'>('login')
const loginId = ref('')
const password = ref('')
const submitting = ref(false)
const error = ref('')
const drawer = shallowRef<'auth' | 'settings' | 'exit' | null>(null)
const exited = ref(false)

const resume = ref<ResumeCandidate | null>(null)
const resumeReady = ref(false)
const resetNotice = consumeResetNotice()
const crossAccountAck = ref<(() => void) | null>(null)

const allowSelfSignup = import.meta.env.VITE_ALLOW_SELF_SIGNUP !== 'false'
const validId = computed(() => isValidLoginId(loginId.value))
const canSubmit = computed(() => validId.value && isValidPassword(password.value) && !submitting.value)
const storedGuestSession = computed(() =>
  resume.value?.stored && resume.value.session.mode === 'guest' ? resume.value : null,
)

const drawerTitle = computed(() => {
  if (drawer.value === 'settings') return t('onboarding.auth.settingsTitle')
  if (drawer.value === 'exit') return t('onboarding.auth.exit.title')
  return t(`onboarding.auth.tabs.${mode.value}`)
})

let bootController: AbortController | null = null
let screenDisposed = false

function warmCreationInBackground(): void {
  if (!isJsdom && !props.skipCurtain) void preloadCharacterCreation()
}

async function runCurtainReveal(): Promise<void> {
  const needsCreationPreload = cloudOnlyMode.value || !inspectLocalCharacterSave().completed
  if (!entryPending.value) {
    if (needsCreationPreload) warmCreationInBackground()
    return
  }
  bootController = new AbortController()
  const { signal } = bootController
  let timedOut = false
  const safetyTimer = window.setTimeout(
    () => {
      timedOut = true
      openingProgress.value = 1
      entryPending.value = false
    },
    needsCreationPreload ? 8500 : 2400,
  )
  try {
    await runOpeningCurtainPreload({
      curtainTask: curtain.value?.prepare(signal),
      authTasks: [opening.value?.prepareArt(signal), vista.value?.prepare(signal)],
      skipCreationPreload: !needsCreationPreload,
      signal,
      onUpdate: (progress01, stageKey) => {
        if (timedOut) return
        openingProgress.value = progress01
        openingStageKey.value = stageKey
      },
    })
    if (signal.aborted || timedOut) return
    openingProgress.value = 1
    await curtain.value?.open(signal)
    if (!signal.aborted && !timedOut) entryPending.value = false
  } catch {
    if (!signal.aborted && !timedOut) entryPending.value = false
  } finally {
    window.clearTimeout(safetyTimer)
  }
}

onMounted(() => {
  resume.value = cloudOnlyMode.value ? null : readResumeCandidate()
  resumeReady.value = true
  void runCurtainReveal()
})

onBeforeUnmount(() => {
  screenDisposed = true
  bootController?.abort()
  bootController = null
})

function revealAuthentication(nextMode: 'login' | 'register'): void {
  if (submitting.value) return
  if (!allowSelfSignup && nextMode === 'register') return
  mode.value = nextMode
  error.value = ''
  drawer.value = 'auth'
  if (nextMode === 'register') warmCreationInBackground()
}

function requireAccountSwitchAck(action: () => void): void {
  if (storedGuestSession.value) {
    crossAccountAck.value = () => {
      crossAccountAck.value = null
      action()
    }
    return
  }
  action()
}

function formatAuthError(code: AuthErrorCode, fallbackMessage: string): string {
  const key = `onboarding.auth.errors.${code}`
  return te(key) ? t(key) : fallbackMessage
}

async function continueSaved(): Promise<void> {
  const candidate = resume.value
  if (!candidate || submitting.value) return
  submitting.value = true
  error.value = ''

  const scheduleResetSubmitting = (): void => {
    window.setTimeout(() => {
      if (!screenDisposed) submitting.value = false
    }, 50)
  }

  if (candidate.stored) {
    const result = await activeAuthService.value.resumeStoredSession()
    if (!result.ok) {
      submitting.value = false
      error.value = formatAuthError(result.code, result.message)
      return
    }
    emit('authenticated', result.session)
    scheduleResetSubmitting()
    return
  }

  emit('authenticated', candidate.session)
  scheduleResetSubmitting()
}

async function authenticate(authenticationMode: AuthenticationMode): Promise<void> {
  if (submitting.value) return
  if (authenticationMode === 'guest' && cloudOnlyMode.value) {
    error.value = formatAuthError('server_unavailable', 'onboarding.auth.errors.server_unavailable')
    return
  }
  if (authenticationMode !== 'guest' && !canSubmit.value) return

  submitting.value = true
  error.value = ''
  const result = await activeAuthService.value.authenticate(
    authenticationMode,
    authenticationMode === 'guest' ? undefined : { loginId: loginId.value, password: password.value },
  )

  if (!result.ok) {
    submitting.value = false
    error.value = formatAuthError(result.code, result.message)
    return
  }

  emit('authenticated', result.session)
  window.setTimeout(() => {
    if (!screenDisposed) submitting.value = false
  }, 50)
}

function submit(): void {
  if (!canSubmit.value) return
  requireAccountSwitchAck(() => void authenticate(mode.value))
}

function playOrContinue(): void {
  if (!resumeReady.value || submitting.value || cloudOnlyMode.value) return
  if (resume.value) {
    void continueSaved()
    return
  }
  if (allowSelfSignup) {
    requireAccountSwitchAck(() => void authenticate('guest'))
    return
  }
  revealAuthentication('login')
}

function confirmExit(): void {
  drawer.value = null
  exited.value = true
}

function handleResetSavedProgress(): void {
  clearSavedJourneyForReset()
  resume.value = cloudOnlyMode.value ? null : readResumeCandidate()
  drawer.value = null
  warmCreationInBackground()
}
</script>

<template>
  <SceneDesignCanvas>
    <LoginSceneVista ref="vista" />
    <main
      class="auth-screen"
      :class="entryPending ? 'auth-entry-pending' : 'auth-entry-ready'"
      :inert="entryPending"
      data-testid="auth-screen"
      data-hkh-scene="login"
    >
      <section v-if="exited" class="auth-exited" data-testid="auth-exited">
        <h2>{{ t('onboarding.auth.exit.exited') }}</h2>
        <AuthPillButton
          variant="secondary"
          data-testid="auth-exit-return"
          @click="exited = false"
        >
          {{ t('onboarding.auth.exit.return') }}
        </AuthPillButton>
      </section>

      <LoginOpening
        v-else
        ref="opening"
        :resume-available="Boolean(resume)"
        :ready="resumeReady"
        :busy="submitting"
        :error="drawer === null ? error : ''"
        :cloud-only="cloudOnlyMode"
        @authenticate="revealAuthentication"
        @play="playOrContinue"
        @settings="drawer = 'settings'"
        @exit="drawer = 'exit'"
      />

      <button
        v-if="!exited"
        type="button"
        class="auth-music-badge"
        :class="{ 'is-playing': authMusic.isPlaying.value, 'is-muted': authMusic.effectiveMuted.value }"
        data-testid="auth-music-badge"
        :title="t('onboarding.auth.music.trackTitle')"
        :aria-label="t('onboarding.auth.music.trackTitle')"
        @click="authMusic.toggleMute()"
      >
        <span class="auth-music-badge__icon" aria-hidden="true">
          <svg v-if="authMusic.effectiveMuted.value" viewBox="0 0 24 24" class="auth-music-badge__svg">
            <path d="M11 5 6 9H2v6h4l5 4V5Z" fill="currentColor" />
            <path d="m22 9-6 6m0-6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
          <svg v-else viewBox="0 0 24 24" class="auth-music-badge__svg">
            <path d="M9 18V5l12-2v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            <circle cx="6" cy="18" r="3" fill="currentColor" />
            <circle cx="18" cy="16" r="3" fill="currentColor" />
          </svg>
        </span>
        <span class="auth-music-badge__name">{{ t('onboarding.auth.music.trackTitle') }}</span>
      </button>

      <LoginSideDrawer
        :open="drawer !== null"
        :busy="submitting"
        :title="drawerTitle"
        @close="drawer = null"
      >
        <template v-if="drawer === 'auth'">
          <AuthCredentialForm
            v-model:login-id="loginId"
            v-model:password="password"
            :mode="mode"
            :can-submit="canSubmit"
            :submitting="submitting"
            :error="error"
            :reset-notice="resetNotice"
            @submit="submit"
            @switch-mode="revealAuthentication"
          />
          <LoginLocaleChips />
        </template>

        <LoginSettingsContent
          v-else-if="drawer === 'settings'"
          :has-saved-progress="Boolean(resume)"
          @reset-save="handleResetSavedProgress"
        />

        <section v-else-if="drawer === 'exit'" class="auth-exit-confirm">
          <p>{{ t('onboarding.auth.exit.question') }}</p>
          <div class="auth-exit-confirm__actions">
            <AuthPillButton
              variant="secondary"
              data-testid="auth-exit-cancel"
              @click="drawer = null"
            >
              {{ t('onboarding.auth.exit.cancel') }}
            </AuthPillButton>
            <AuthPillButton
              variant="secondary"
              data-testid="auth-exit-confirm"
              @click="confirmExit"
            >
              {{ t('onboarding.auth.exit.confirm') }}
            </AuthPillButton>
          </div>
        </section>
      </LoginSideDrawer>

      <AuthConfirmModal
        :open="crossAccountAck !== null"
        :title="t('onboarding.auth.crossAccount.title')"
        :message="t('onboarding.auth.crossAccount.body')"
        :confirm-label="t('onboarding.auth.crossAccount.confirm')"
        @confirm="crossAccountAck?.()"
        @cancel="crossAccountAck = null"
      />
    </main>

    <AuthOpeningCurtain
      v-if="entryPending"
      ref="curtain"
      :progress="openingProgress"
      :stage-key="openingStageKey"
    />
  </SceneDesignCanvas>
</template>

<style scoped>
.auth-screen { position: absolute; inset: 0; z-index: 1; overflow: clip; color: #30271b; }
.auth-exited { position: absolute; left: 455px; top: 300px; width: 530px; padding: 36px; box-sizing: border-box; text-align: center; background: #f5e6c9eb; border: 3px double #aa8645; box-shadow: 0 16px 40px rgba(34, 24, 12, 0.35); }
.auth-exited h2 { margin: 0 0 24px; font: 600 28px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif); color: #3a2912; }
.auth-exit-confirm p { font: 500 21px / 1.45 var(--hk-font-ui, 'PC Paper Serif', serif); margin: 0 0 20px; color: #f0e1bf; }
.auth-exit-confirm__actions { display: flex; gap: 12px; }
.auth-music-badge { position: absolute; left: 28px; bottom: 22px; z-index: 12; display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border: 1px solid rgba(185, 145, 72, 0.65); border-radius: 999px; background: linear-gradient(180deg, rgba(44, 33, 17, 0.84), rgba(22, 16, 8, 0.9)); color: #f5e6c6; font: 600 13.5px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif); letter-spacing: 0.04em; cursor: pointer; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.45); transition: filter 150ms ease, border-color 150ms ease; }
.auth-music-badge:hover { filter: brightness(1.1); border-color: #f3cc68; }
.auth-music-badge__icon { display: inline-flex; align-items: center; color: #e0b665; }
.auth-music-badge__svg { width: 15px; height: 15px; }
.auth-music-badge.is-muted { opacity: 0.72; }
</style>
