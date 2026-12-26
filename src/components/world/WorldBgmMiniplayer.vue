<script setup lang="ts">
// Compact Song-Ming HUD BGM miniplayer with quick mute toggle and expandable track selector drawer.
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CAM_DAI_BGM_TRACKS } from '@/core/homestead/HomesteadSystem'
import { PERITUNE_WUXIA_BGM_TRACK_IDS } from '@/game/audio/WorldAmbientAudioController'

const GIANG_SON_TRACK_ID = 'giang_son_huu_mong'

const props = withDefaults(
  defineProps<{
    readonly effectiveTrackId?: string
    readonly selectedBgmTrackId?: string | null
    readonly unlockedBgmTrackIds?: readonly string[]
    readonly bgmMuted?: boolean
  }>(),
  {
    effectiveTrackId: undefined,
    selectedBgmTrackId: null,
    unlockedBgmTrackIds: () => [],
    bgmMuted: false,
  },
)

const emit = defineEmits<{
  (e: 'selectBgmTrack', trackId: string | null): void
  (e: 'toggleBgmMute'): void
}>()

const { t, te } = useI18n()
const rootRef = ref<HTMLElement | null>(null)
const popoverOpen = ref(false)

function tr(key: string, fallback: string, params?: Record<string, string | number>): string {
  if (!te(key)) return fallback
  return params ? t(key, params) : t(key)
}

function resolveTrackLabel(trackKey: string): string {
  const playerKey = `hud.bgmPlayer.zoneTrackNames.${trackKey}`
  if (te(playerKey)) return t(playerKey)
  if (trackKey === GIANG_SON_TRACK_ID) {
    return tr('hud.bgmPlayer.themeSong', tr('onboarding.auth.music.trackTitle', 'Giang Son Huu Mong'))
  }
  const camKey = `homestead.camKhuc.tracks.${trackKey}`
  if (te(camKey)) return t(camKey)
  return trackKey
}

const activeTrackKey = computed(() => props.effectiveTrackId || props.selectedBgmTrackId || 'bgm001')
const activeTrackLabel = computed(() => resolveTrackLabel(activeTrackKey.value))
const unlockedSet = computed(() => new Set(props.unlockedBgmTrackIds))
const unlockedCamDaiCount = computed(
  () => CAM_DAI_BGM_TRACKS.filter((track) => unlockedSet.value.has(track.trackId)).length,
)

const titleLabel = computed(() => tr('hud.bgmPlayer.title', 'BGM'))
const zoneDefaultLabel = computed(() =>
  tr('hud.bgmPlayer.zoneDefault', tr('homestead.camKhuc.zoneDefaultBtn', 'Zone Default')),
)
const themeSongLabel = computed(() =>
  tr('hud.bgmPlayer.themeSong', tr('onboarding.auth.music.trackTitle', 'Giang Son Huu Mong')),
)
const muteTooltip = computed(() =>
  props.bgmMuted
    ? tr('hud.bgmPlayer.unmuteBgm', tr('hud.audioUnmute', 'Unmute BGM'))
    : tr('hud.bgmPlayer.muteBgm', tr('hud.audioMute', 'Mute BGM')),
)
const lockedHintLabel = computed(() => tr('hud.bgmPlayer.lockedHint', 'Locked'))
const unlockedCountLabel = computed(() =>
  tr('hud.bgmPlayer.unlockedCount', `${unlockedCamDaiCount.value}/${CAM_DAI_BGM_TRACKS.length}`, {
    unlocked: unlockedCamDaiCount.value,
    total: CAM_DAI_BGM_TRACKS.length,
  }),
)
const nowPlayingLabel = computed(() => tr('hud.bgmPlayer.nowPlayingPrefix', 'Now playing:'))
const perituneCreditLabel = computed(() =>
  tr('hud.bgmPlayer.perituneCredit', 'Orchestral BGM: PeriTune (Sei Mutsuki) - CC BY 4.0'),
)

function closePopover(): void {
  if (!popoverOpen.value) return
  popoverOpen.value = false
  unbindOutsideDismiss()
}

function handleDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (rootRef.value && target && rootRef.value.contains(target)) return
  closePopover()
}

function handleDocumentKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closePopover()
}

function bindOutsideDismiss(): void {
  if (typeof document === 'undefined') return
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeyDown)
}

function unbindOutsideDismiss(): void {
  if (typeof document === 'undefined') return
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeyDown)
}

function togglePopover(): void {
  popoverOpen.value = !popoverOpen.value
  if (popoverOpen.value) bindOutsideDismiss()
  else unbindOutsideDismiss()
}

onBeforeUnmount(() => {
  unbindOutsideDismiss()
})
</script>

<template>
  <div ref="rootRef" class="world-bgm-miniplayer" data-testid="world-bgm-miniplayer">
    <div class="bgm-bar" :class="{ 'is-muted': bgmMuted }" :title="`${nowPlayingLabel} ${activeTrackLabel}`">
      <span class="bgm-note" :class="{ 'is-playing': !bgmMuted }" aria-hidden="true">
        <svg viewBox="0 0 16 16" class="bgm-svg">
          <path d="M6 12V3.5l7-1.5v8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="4.3" cy="12" r="2" fill="currentColor" />
          <circle cx="11.3" cy="10.5" r="2" fill="currentColor" />
        </svg>
      </span>
      <span class="bgm-track-label" data-testid="world-bgm-track-name">{{ activeTrackLabel }}</span>
      <button
        type="button"
        class="bgm-icon-btn"
        :class="{ 'is-muted': bgmMuted }"
        data-testid="btn-toggle-bgm-mute"
        :aria-pressed="bgmMuted"
        :aria-label="muteTooltip"
        :title="muteTooltip"
        @click="emit('toggleBgmMute')"
      >
        <svg v-if="bgmMuted" viewBox="0 0 16 16" class="bgm-svg" aria-hidden="true">
          <path d="M2.5 6h2.7l3.3-2.6v9.2L5.2 10H2.5zM11 6l3 4M14 6l-3 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 16 16" class="bgm-svg" aria-hidden="true">
          <path d="M2.5 6h2.7l3.3-2.6v9.2L5.2 10H2.5z" fill="currentColor" />
          <path d="M11 5.4a3.6 3.6 0 0 1 0 5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </button>
      <button
        type="button"
        class="bgm-icon-btn"
        :class="{ 'is-open': popoverOpen }"
        data-testid="btn-toggle-bgm-list"
        :aria-expanded="popoverOpen"
        :aria-label="titleLabel"
        :title="titleLabel"
        @click="togglePopover"
      >
        <svg viewBox="0 0 16 16" class="bgm-svg bgm-chevron" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </div>

    <section v-if="popoverOpen" class="bgm-popover" data-testid="world-bgm-popover">
      <header class="bgm-pop-head">
        <strong class="bgm-pop-title">{{ titleLabel }}</strong>
        <span class="bgm-pop-badge" data-testid="world-bgm-unlocked-badge">{{ unlockedCountLabel }}</span>
      </header>
      <p class="bgm-pop-now">{{ nowPlayingLabel }} {{ activeTrackLabel }}</p>
      <div class="bgm-pop-list">
        <button type="button" class="bgm-pop-item" :class="{ 'is-active': selectedBgmTrackId === null }" data-testid="btn-bgm-select-default" @click="emit('selectBgmTrack', null)">
          <span class="bgm-item-name">{{ zoneDefaultLabel }}</span>
        </button>
        <button type="button" class="bgm-pop-item" :class="{ 'is-active': selectedBgmTrackId === GIANG_SON_TRACK_ID }" :data-testid="`btn-bgm-select-${GIANG_SON_TRACK_ID}`" @click="emit('selectBgmTrack', GIANG_SON_TRACK_ID)">
          <span class="bgm-item-name">{{ themeSongLabel }}</span>
        </button>
        <button
          v-for="ptId in PERITUNE_WUXIA_BGM_TRACK_IDS" :key="ptId" type="button" class="bgm-pop-item"
          :class="{ 'is-active': selectedBgmTrackId === ptId }" :data-testid="`btn-bgm-select-${ptId}`"
          :title="resolveTrackLabel(ptId)" @click="emit('selectBgmTrack', ptId)"
        >
          <span class="bgm-item-name">{{ resolveTrackLabel(ptId) }}</span>
        </button>
        <button
          v-for="track in CAM_DAI_BGM_TRACKS" :key="track.trackId" type="button" class="bgm-pop-item"
          :class="{ 'is-active': selectedBgmTrackId === track.trackId, 'is-locked': !unlockedSet.has(track.trackId) }"
          :disabled="!unlockedSet.has(track.trackId)" :data-testid="`btn-bgm-select-${track.trackId}`"
          :title="unlockedSet.has(track.trackId) ? resolveTrackLabel(track.trackId) : lockedHintLabel"
          :aria-label="unlockedSet.has(track.trackId) ? resolveTrackLabel(track.trackId) : `${resolveTrackLabel(track.trackId)} - ${lockedHintLabel}`"
          @click="emit('selectBgmTrack', track.trackId)"
        >
          <span class="bgm-item-name">{{ resolveTrackLabel(track.trackId) }}</span>
          <svg v-if="!unlockedSet.has(track.trackId)" viewBox="0 0 16 16" class="bgm-lock-svg" :data-testid="`bgm-lock-${track.trackId}`" aria-hidden="true">
            <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.4" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.4" />
          </svg>
        </button>
      </div>
      <p v-if="unlockedCamDaiCount < CAM_DAI_BGM_TRACKS.length" class="bgm-pop-hint" data-testid="world-bgm-locked-hint">{{ lockedHintLabel }}</p>
      <p class="bgm-pop-hint" data-testid="world-bgm-peritune-credit">{{ perituneCreditLabel }}</p>
    </section>
  </div>
</template>

<style scoped>
.world-bgm-miniplayer { position: relative; width: 100%; pointer-events: auto; font-family: var(--hk-font-ui, 'PC Paper Serif', serif); }
.bgm-bar {
  display: flex; align-items: center; gap: 5px; height: 26px; padding: 0 6px;
  border: 1px solid rgba(196, 158, 88, 0.45); border-radius: 4px;
  background: linear-gradient(180deg, rgba(22, 26, 21, 0.92), rgba(14, 17, 14, 0.94));
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.48); color: #f2deb4;
}
.bgm-bar.is-muted { color: #9c8c72; border-color: rgba(148, 126, 86, 0.34); }
.bgm-note { display: inline-flex; align-items: center; color: #e2b866; flex-shrink: 0; }
.bgm-note.is-playing { animation: bgmNoteSway 2.4s ease-in-out infinite; }
.bgm-bar.is-muted .bgm-note { color: #8c7e65; }
@keyframes bgmNoteSway { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.5px); } }
@media (prefers-reduced-motion: reduce) { .bgm-note.is-playing { animation: none; } }
:global(html[data-reduced-motion='true']) .bgm-note.is-playing { animation: none; }
.bgm-svg { width: 12px; height: 12px; display: block; }
.bgm-track-label { flex: 1 1 auto; min-width: 0; font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bgm-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 3px;
  background: transparent; color: #e6d1a4; cursor: pointer; flex-shrink: 0; transition: background 120ms ease, color 120ms ease;
}
.bgm-icon-btn:hover { background: rgba(214, 174, 92, 0.22); color: #fff6db; }
.bgm-icon-btn.is-muted { color: #9d8b70; }
.bgm-chevron { transition: transform 140ms ease; }
.bgm-icon-btn.is-open .bgm-chevron { transform: rotate(180deg); }
.bgm-popover {
  position: absolute; top: calc(100% + 5px); right: 0; width: 236px; z-index: 26; padding: 8px;
  border: 1px solid rgba(206, 168, 94, 0.58); border-radius: 5px;
  background: linear-gradient(175deg, rgba(24, 27, 22, 0.97), rgba(15, 17, 14, 0.98));
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.72), inset 0 0 14px rgba(212, 174, 94, 0.08);
  color: #f3e2be; display: flex; flex-direction: column; gap: 6px;
}
.bgm-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 4px; border-bottom: 1px solid rgba(196, 158, 88, 0.28); }
.bgm-pop-title { font-size: 12px; font-weight: 700; color: #f6dc9c; }
.bgm-pop-badge { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: rgba(44, 122, 87, 0.28); border: 1px solid rgba(125, 196, 174, 0.45); color: #9ae4c9; }
.bgm-pop-now { margin: 0; font-size: 10.5px; color: #bda882; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bgm-pop-list { display: flex; flex-direction: column; gap: 3px; max-height: 224px; overflow-y: auto; padding-right: 2px; }
.bgm-pop-item {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; padding: 5px 7px; text-align: left;
  border: 1px solid rgba(168, 136, 76, 0.24); border-radius: 4px; background: rgba(32, 34, 28, 0.65);
  color: #ebd9b4; font-family: inherit; font-size: 11px; cursor: pointer; transition: border-color 120ms ease, background 120ms ease;
}
.bgm-pop-item:hover:not(:disabled):not(.is-active) { border-color: rgba(236, 198, 110, 0.65); background: rgba(54, 46, 30, 0.72); color: #fff6dc; }
.bgm-pop-item.is-active { border-color: #6bc49c; background: rgba(36, 94, 68, 0.45); color: #dcf9eb; font-weight: 700; }
.bgm-pop-item:focus-visible { outline: 1px solid #e8c35a; outline-offset: -1px; }
.bgm-pop-item.is-locked { opacity: 0.56; cursor: not-allowed; color: #9e9179; }
.bgm-item-name { min-width: 0; flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bgm-lock-svg { width: 11px; height: 11px; flex-shrink: 0; color: #a79980; }
.bgm-pop-hint { margin: 2px 0 0; font-size: 9.5px; line-height: 1.35; color: #a79980; }
</style>
