<script setup lang="ts">
// Top-Right HUD stack: ornate Song-Ming Minimap with bottom audio/settings footer controls + BGM miniplayer.
import { getActivePinia, type Pinia } from 'pinia'
import { computed, getCurrentInstance, onMounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStageDensity } from '@/composables/gameUiFrame'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { resolveZoneAudioProfile } from '@/game/audio/WorldAmbientAudioController'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import WorldBgmMiniplayer from './WorldBgmMiniplayer.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'

interface Props {
  readonly zone: WorldZoneDef
  readonly groundManifest?: WorldZoneGroundManifestDef | null
  readonly playerPos: WorldPoint
  readonly playerFacing?: string
  readonly aimAngleRad?: number
  readonly enemies?: readonly WorldActorVisualState[]
  readonly boats?: readonly { readonly id: string; readonly x: number; readonly y: number }[]
  readonly resourceNodes?: readonly SharedResourceNodeDef[]
  readonly guidingWaypoints?: readonly WorldPoint[]
  readonly guidingTarget?: WorldPoint | null
  readonly simTickCount: number
  readonly simElapsedSeconds: number
  readonly audioMuted: boolean
  readonly savedVisible?: boolean
  readonly unlockedBgmTrackIds?: readonly string[]
  readonly selectedBgmTrackId?: string | null
  readonly effectiveBgmTrackId?: string
}

const props = withDefaults(defineProps<Props>(), {
  groundManifest: null,
  playerFacing: 'south',
  aimAngleRad: undefined,
  enemies: () => [],
  boats: () => [],
  resourceNodes: () => [],
  guidingWaypoints: () => [],
  guidingTarget: null,
  savedVisible: false,
  unlockedBgmTrackIds: () => [],
  selectedBgmTrackId: null,
  effectiveBgmTrackId: undefined,
})

const emit = defineEmits<{
  (e: 'openMap'): void
  (e: 'toggleMute'): void
  (e: 'openSettings'): void
  (e: 'selectBgmTrack', trackId: string | null): void
}>()

const { t, te } = useI18n()
const stageDensity = useStageDensity()
const appPinia = getCurrentInstance()?.appContext.config.globalProperties.$pinia as Pinia | undefined
const authSettingsRef = shallowRef(appPinia ? useAuthSettingsStore(appPinia) : null)
function ensureAuthSettings() {
  if (!authSettingsRef.value) {
    const active = getActivePinia()
    if (active) authSettingsRef.value = useAuthSettingsStore(active)
  }
  return authSettingsRef.value
}
onMounted(() => {
  if (!authSettingsRef.value && typeof queueMicrotask === 'function') queueMicrotask(() => { ensureAuthSettings() })
})

function trFallback(key: string, fallback: string): string {
  return te(key) ? t(key) : fallback
}

const muteTooltip = computed(() => (props.audioMuted ? t('hud.audioUnmute') : t('hud.audioMute')))
const effectiveBgmMuted = computed(() => Boolean(props.audioMuted || authSettingsRef.value?.bgmMuted))
const playPauseTooltip = computed(() =>
  effectiveBgmMuted.value
    ? trFallback('hud.bgmPlayer.playBgm', 'Phát nhạc nền')
    : trFallback('hud.bgmPlayer.pauseBgm', 'Tạm dừng nhạc nền'),
)
const resolvedEffectiveTrackId = computed(
  () => props.effectiveBgmTrackId ?? props.selectedBgmTrackId ?? resolveZoneAudioProfile(props.zone.id).bgmId,
)
function handleToggleBgmMute(): void {
  ensureAuthSettings()?.toggleBgmMuted()
}
function handleTogglePlayBgm(): void {
  const settings = ensureAuthSettings()
  if (props.audioMuted) {
    emit('toggleMute')
    if (settings?.bgmMuted) settings.toggleBgmMuted()
    return
  }
  if (settings) {
    settings.toggleBgmMuted()
    return
  }
  emit('toggleMute')
}
</script>

<template>
  <aside class="top-left-dock" :data-stage-density="stageDensity" data-df-ui data-testid="world-top-left-dock">
    <WorldZoneMinimap
      :zone="zone"
      :ground-manifest="groundManifest"
      :player-pos="playerPos"
      :player-facing="playerFacing"
      :aim-angle-rad="aimAngleRad"
      :enemies="enemies"
      :boats="boats"
      :resource-nodes="resourceNodes"
      :guiding-waypoints="guidingWaypoints"
      :guiding-target="guidingTarget"
      @open-map="emit('openMap')"
    >
      <template #footer>
        <span
          class="sr-only"
          data-testid="hud-sim-clock"
          :data-tick-count="String(simTickCount)"
          :data-sim-seconds="simElapsedSeconds.toFixed(2)"
        >
          {{ simTickCount }}
        </span>

        <button
          type="button"
          class="mini-bar-btn mini-bar-btn--icon"
          :class="{ 'is-muted': audioMuted }"
          data-testid="btn-toggle-mute"
          :title="muteTooltip"
          :aria-label="muteTooltip"
          @click.stop="emit('toggleMute')"
        >
          <svg v-if="audioMuted" viewBox="0 0 16 16" class="mini-svg" aria-hidden="true">
            <path d="M2 6h3l4-3v10L5 10H2zM11 6l3 4M14 6l-3 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else viewBox="0 0 16 16" class="mini-svg" aria-hidden="true">
            <path d="M2 6h3l4-3v10L5 10H2z" fill="currentColor" />
            <path d="M11.5 5.2a4 4 0 0 1 0 5.6M13.5 3.6a6.5 6.5 0 0 1 0 8.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
          <span class="sr-only">{{ audioMuted ? t('hud.audioUnmute') : t('hud.audioMute') }}</span>
        </button>

        <button
          type="button"
          class="mini-bar-btn mini-bar-btn--play"
          :class="{ 'is-paused': effectiveBgmMuted }"
          data-testid="btn-toggle-bgm-play"
          :aria-pressed="!effectiveBgmMuted"
          :title="playPauseTooltip"
          :aria-label="playPauseTooltip"
          @click.stop="handleTogglePlayBgm"
        >
          <svg v-if="effectiveBgmMuted" viewBox="0 0 16 16" class="mini-svg" aria-hidden="true">
            <path d="M4.5 3.2L12.8 8l-8.3 4.8z" fill="currentColor" />
          </svg>
          <svg v-else viewBox="0 0 16 16" class="mini-svg" aria-hidden="true">
            <rect x="4" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor" />
            <rect x="9.4" y="3.2" width="2.6" height="9.6" rx="0.6" fill="currentColor" />
          </svg>
          <span class="sr-only">{{ playPauseTooltip }}</span>
        </button>

        <button
          type="button"
          class="mini-bar-btn mini-bar-btn--icon"
          data-testid="btn-open-settings"
          :title="t('hud.miniBar.settings')"
          :aria-label="t('hud.miniBar.settings')"
          @click.stop="emit('openSettings')"
        >
          <svg viewBox="0 0 16 16" class="mini-svg" aria-hidden="true">
            <circle cx="8" cy="8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.4" />
            <path d="M8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </template>
    </WorldZoneMinimap>

    <WorldBgmMiniplayer
      :effective-track-id="resolvedEffectiveTrackId"
      :selected-bgm-track-id="selectedBgmTrackId"
      :unlocked-bgm-track-ids="unlockedBgmTrackIds"
      :bgm-muted="effectiveBgmMuted"
      @select-bgm-track="emit('selectBgmTrack', $event)"
      @toggle-bgm-mute="handleToggleBgmMute"
    />
  </aside>
</template>

<style scoped>
.top-left-dock {
  position: absolute;
  top: 10px;
  right: 14px;
  left: auto;
  z-index: 16;
  width: 212px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: none;
}

.top-left-dock[data-stage-density='compact'] {
  width: 198px;
}

.top-left-dock[data-stage-density='tight'] {
  top: 8px;
  right: 10px;
  left: auto;
  width: 188px;
  --mm-title-size: 13.5px;
}

.mini-bar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #ead7b4;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.mini-bar-btn:hover {
  background: rgba(214, 174, 92, 0.22);
  color: #fff6db;
}

.mini-bar-btn--icon {
  width: 24px;
}

.mini-bar-btn--play {
  min-width: 44px;
  height: 20px;
  padding: 0 10px;
  border: 1px solid rgba(218, 180, 98, 0.5);
  border-radius: 999px;
  background: rgba(24, 30, 24, 0.8);
  color: #f6df9e;
}

.mini-bar-btn--play:hover {
  border-color: rgba(244, 212, 134, 0.88);
  background: rgba(54, 46, 28, 0.85);
}

.mini-bar-btn--play.is-paused {
  color: #cbb996;
  border-color: rgba(168, 144, 96, 0.36);
}

.mini-bar-btn.is-muted {
  color: #9e8a6e;
}

.mini-svg {
  width: 13px;
  height: 13px;
  display: block;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
