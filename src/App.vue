<script setup lang="ts">
// Root shell gating WorldViewport behind Auth Entry (Scene 01) and Character Creation (Scene 01B).
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, type Component } from 'vue'
import { installGlobalWuxiaUiAudio } from '@/game/audio/WuxiaUiAudioDirector'
import { useI18n } from 'vue-i18n'
import ToastContainer from '@/components/common/ToastContainer.vue'
import Tooltip from '@/components/common/Tooltip.vue'
import AuthEntryScreen from '@/components/onboarding/AuthEntryScreen.vue'
import AppVersionBadge from '@/components/shell/AppVersionBadge.vue'
import ErrorBoundary from '@/components/shell/ErrorBoundary.vue'
import LoadingScreen from '@/components/shell/LoadingScreen.vue'
import { hasValidStoredBackendSession, inspectLocalCharacterSave } from '@/composables/resumeSession'
import type { CharacterCreationDraft } from '@/core/character/CharacterCreationSystem'
import {
  getLoadedCharacterCreationScreen,
  loadCharacterCreationScreenModule,
  releaseCharacterCreationPreloadResources,
} from '@/presentation/assets/characterCreationPreload'
import type { AuthSession } from '@/services/auth/AuthService'
import { authService } from '@/services/auth/AuthServiceFactory'
import { isCloudOnlySaveMode } from '@/services/firebase/FirebaseConfig'
import { reconcileAuthenticatedCloudSave } from '@/services/save/CloudSaveSyncHelper'
import { clearSharedCloudMemoryStorage } from '@/services/save/LocalSaveRepository'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useWorldHudStore } from '@/stores/worldHudStore'

const AsyncCharacterCreationScreen = defineAsyncComponent(loadCharacterCreationScreenModule)
const WorldViewport = defineAsyncComponent(() => import('@/components/world/WorldViewport.vue'))

const activeSession = shallowRef<AuthSession | null>(null)
const cloudReconciling = ref(false)
const cloudReconciledSessionId = ref<string | null>(null)
const cloudSaveUnavailable = ref(false)
const hasCompletedAuthEntryOnce = ref(false)
let authReconcileSeq = 0
const needsCharacterCreation = ref(false)
const pendingCreation = shallowRef<CharacterCreationDraft | null>(null)
const activeCharacterCreationComponent = shallowRef<Component>(AsyncCharacterCreationScreen)
const authSettings = useAuthSettingsStore()
const hudStore = useWorldHudStore()
const { t, te } = useI18n()
const cloudOnlyMode = computed(() => isCloudOnlySaveMode())

function hasCompletedCharacterCreation(userId?: string, authMode?: AuthSession['mode']): boolean {
  const status = inspectLocalCharacterSave(userId, authMode)
  hudStore.setSaveQuarantined(status.quarantined)
  return status.completed
}

async function handleAuthenticated(session: AuthSession): Promise<void> {
  hasCompletedAuthEntryOnce.value = true
  const seq = ++authReconcileSeq
  const isCloudOnly = isCloudOnlySaveMode()
  hudStore.setAudioMuted(!authSettings.enabled)
  pendingCreation.value = null
  cloudSaveUnavailable.value = false

  if (isCloudOnly && (session.mode === 'guest' || !session.userId)) {
    cloudSaveUnavailable.value = true
    hudStore.setSaveQuarantined(false)
    cloudReconciledSessionId.value = null
    activeSession.value = null
    return
  }

  let cloudUnavailable = false
  if (session.mode !== 'guest' && session.userId) {
    cloudReconciling.value = true
    try {
      const reconcileRes = await reconcileAuthenticatedCloudSave({ session })
      cloudUnavailable =
        reconcileRes.source === 'cloud_unavailable' || reconcileRes.source === 'cloud_payload_invalid'
      if (!cloudUnavailable) cloudReconciledSessionId.value = session.sessionId
    } catch {
      cloudUnavailable = true
    } finally {
      if (seq === authReconcileSeq) {
        cloudReconciling.value = false
      }
    }
    if (seq !== authReconcileSeq) return
  } else {
    cloudReconciledSessionId.value = null
  }

  if (isCloudOnly && cloudUnavailable) {
    cloudSaveUnavailable.value = true
    hudStore.setSaveQuarantined(false)
    cloudReconciledSessionId.value = null
    needsCharacterCreation.value = false
    activeSession.value = null
    return
  }

  needsCharacterCreation.value = !hasCompletedCharacterCreation(session.userId, session.mode)
  if (cloudUnavailable) {
    hudStore.setSaveQuarantined(true)
  }
  if (needsCharacterCreation.value) {
    activeCharacterCreationComponent.value =
      getLoadedCharacterCreationScreen() ?? AsyncCharacterCreationScreen
  } else {
    releaseCharacterCreationPreloadResources()
  }
  activeSession.value = session
}

function handleCharacterCreationConfirm(draft: CharacterCreationDraft): void {
  releaseCharacterCreationPreloadResources()
  pendingCreation.value = draft
  needsCharacterCreation.value = false
}

function handleCreationApplied(): void {
  pendingCreation.value = null
  if (activeSession.value?.mode === 'register') {
    activeSession.value = { ...activeSession.value, mode: 'login' }
  }
}

function handleReturnToAuth(): void {
  authReconcileSeq += 1
  pendingCreation.value = null
  needsCharacterCreation.value = false
  cloudReconciledSessionId.value = null
  cloudSaveUnavailable.value = false
  hudStore.resetSessionHudState()
  clearSharedCloudMemoryStorage()
  if (isCloudOnlySaveMode()) {
    void authService.logout()
  }
  activeSession.value = null
}

function handleErrorBoundaryRetry(): void {
  cloudReconciledSessionId.value = null
}

function handleWorldCloudUnavailable(): void {
  hasCompletedAuthEntryOnce.value = true
  authReconcileSeq += 1
  pendingCreation.value = null
  needsCharacterCreation.value = false
  cloudReconciledSessionId.value = null
  hudStore.resetSessionHudState()
  clearSharedCloudMemoryStorage()
  if (isCloudOnlySaveMode()) {
    void authService.logout()
  }
  activeSession.value = null
  cloudSaveUnavailable.value = true
}

function reloadBrowserPage(): void {
  if (typeof window !== 'undefined') window.location.reload()
}

let uninstallGlobalUiAudio: (() => void) | null = null
onBeforeUnmount(() => { uninstallGlobalUiAudio?.(); uninstallGlobalUiAudio = null })

onMounted(async () => {
  uninstallGlobalUiAudio = installGlobalWuxiaUiAudio()
  if (!isCloudOnlySaveMode() || activeSession.value || !hasValidStoredBackendSession()) return
  hasCompletedAuthEntryOnce.value = true
  const bootSeq = authReconcileSeq
  cloudReconciling.value = true
  try {
    const resumed = await authService.resumeStoredSession()
    if (resumed.ok) {
      await handleAuthenticated(resumed.session)
    }
  } finally {
    if (authReconcileSeq === bootSeq) {
      cloudReconciling.value = false
    }
  }
})
</script>

<template>
  <ErrorBoundary @return-to-title="handleReturnToAuth" @retry="handleErrorBoundaryRetry">
    <Suspense>
      <template #default>
        <LoadingScreen v-if="cloudReconciling" mode="boot" :progress="0.08" />
        <AuthEntryScreen
          v-else-if="!activeSession"
          :skip-curtain="hasCompletedAuthEntryOnce"
          @authenticated="handleAuthenticated"
        />
        <component
          :is="activeCharacterCreationComponent"
          v-else-if="needsCharacterCreation"
          @confirm="handleCharacterCreationConfirm"
          @back="handleReturnToAuth"
        />
        <WorldViewport
          v-else
          :inert="cloudOnlyMode && hudStore.saveQuarantined"
          :initial-creation="pendingCreation"
          :user-id="activeSession?.userId ?? null"
          :auth-mode="activeSession?.mode ?? 'guest'"
          :skip-initial-cloud-reconcile="Boolean(activeSession?.sessionId && cloudReconciledSessionId === activeSession.sessionId)"
          @creation-applied="handleCreationApplied"
          @return-to-title="handleReturnToAuth"
          @cloud-unavailable="handleWorldCloudUnavailable"
        />
      </template>
      <template #fallback>
        <LoadingScreen mode="boot" :progress="0.14" />
      </template>
    </Suspense>
    <ToastContainer :suppressed="Boolean(activeSession && !needsCharacterCreation && !cloudReconciling)" />
    <Tooltip />
    <AppVersionBadge :in-world="Boolean(activeSession && !needsCharacterCreation && !cloudReconciling)" />
    <div
      v-if="cloudSaveUnavailable"
      class="save-quarantine-banner"
      data-testid="cloud-save-unavailable-banner"
      role="alert"
    >
      {{ te('settings.cloudSaveUnavailableBanner') ? t('settings.cloudSaveUnavailableBanner') : 'settings.cloudSaveUnavailableBanner' }}
    </div>
    <div
      v-else-if="hudStore.saveQuarantined"
      class="save-quarantine-banner"
      data-testid="save-quarantine-banner"
      role="alert"
    >
      <span>
        {{
          cloudOnlyMode && te('settings.cloudSaveConflictBanner')
            ? t('settings.cloudSaveConflictBanner')
            : t('settings.saveQuarantinedBanner')
        }}
      </span>
      <button
        v-if="cloudOnlyMode"
        type="button"
        class="banner-reload-btn"
        data-testid="btn-reload-cloud-conflict"
        @click="reloadBrowserPage"
      >
        {{ te('errorBoundary.retry') ? t('errorBoundary.retry') : 'Tải lại' }}
      </button>
    </div>
    <div
      v-else-if="cloudOnlyMode && hudStore.cloudSaveFailed"
      class="save-quarantine-banner"
      data-testid="cloud-save-failed-banner"
      role="status"
    >
      {{ t('settings.cloudSavePendingBanner') }}
    </div>
  </ErrorBoundary>
</template>

<style scoped>
.save-quarantine-banner {
  position: fixed;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 90;
  max-width: min(680px, 92vw);
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid #d67662;
  background: rgba(58, 18, 14, 0.94);
  color: #ffe2dc;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
}
.banner-reload-btn {
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 4px;
  border: 1px solid #f0b286;
  background: rgba(154, 46, 32, 0.85);
  color: #fff3eb;
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.banner-reload-btn:hover {
  background: rgba(186, 58, 40, 0.95);
}
</style>
