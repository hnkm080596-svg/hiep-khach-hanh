<script setup lang="ts">
// Overworld 3D Fishing HUD overlay at Du Tien Dao South Cove: Stardew bamboo tension tube + live 3D rig sync.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import {
  createCauCaFishingSession,
  type CauCaFishingGrade,
  type CauCaFishingSession,
  type CauCaFishingSnapshot,
} from '@/core/homestead/CauCaFishingEngine'
import type { Ws3dOverworldFishingVisualState } from '@/game/ws3d/ws3dOverworldFishingRig'

export interface OverworldFishingCatchInfo {
  readonly fishId: string
  readonly qty: number
  readonly rarity: string
  readonly minigameGrade: CauCaFishingGrade
}

const TUBE_ART_URL = '/assets/ui/wuxia-ui/homestead/fishing-tube.png'
const FISH_KOI_URL = '/assets/ui/wuxia-ui/homestead/fishing-fish-koi.png'

const props = withDefaults(
  defineProps<{
    readonly canContinue?: boolean
    readonly lastCatch?: OverworldFishingCatchInfo | null
    readonly difficultyTier?: 0 | 1 | 2
    readonly randomFn?: () => number
  }>(),
  {
    canContinue: true,
    lastCatch: null,
    difficultyTier: 0,
    randomFn: () => Math.random(),
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly grade: CauCaFishingGrade }): void
  (e: 'visualUpdate', state: Ws3dOverworldFishingVisualState | null): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const activeKeys = new Set<string>()
let session: CauCaFishingSession = createCauCaFishingSession({
  difficultyTier: props.difficultyTier,
  random: props.randomFn,
})
const snap = ref<CauCaFishingSnapshot>(session.getSnapshot())
const earlyPullNotice = ref(false)
let rafId: number | null = null
let lastFrameMs: number | null = null
let earlyPullTimer: ReturnType<typeof setTimeout> | null = null
let completionEmitted = false

const isLive = computed(
  () =>
    snap.value.status === 'casting' ||
    snap.value.status === 'waiting' ||
    snap.value.status === 'bite' ||
    snap.value.status === 'playing',
)
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const zoneStyle = computed(() => ({
  top: `${(1 - snap.value.zoneCenter - snap.value.zoneHeight / 2) * 100}%`,
  height: `${snap.value.zoneHeight * 100}%`,
}))
const markerStyle = computed(() => ({
  top: `${(1 - snap.value.fishPosition) * 100}%`,
}))
const statusBadgeKey = computed(() => {
  if (snap.value.status === 'casting') return 'homestead.fishing.hud.castingHint'
  if (snap.value.status === 'waiting') return 'homestead.fishing.hud.waitingBadge'
  if (snap.value.status === 'bite') return 'homestead.fishing.hud.biteBadge'
  return snap.value.fishInside ? 'homestead.fishing.hud.hookedBadge' : 'homestead.fishing.hud.chasingBadge'
})
const liveHintKey = computed(() => {
  if (snap.value.status === 'casting') return 'homestead.fishing.hud.castingHint'
  if (snap.value.status === 'waiting') {
    return earlyPullNotice.value ? 'homestead.fishing.hud.earlyPullHint' : 'homestead.fishing.hud.waitingHint'
  }
  if (snap.value.status === 'bite') return 'homestead.fishing.hud.biteHint'
  return 'homestead.fishing.hud.controlsHint'
})
const resultTitleKey = computed(() => {
  if (snap.value.status === 'won') return 'homestead.fishing.hud.caughtTitle'
  if (snap.value.escapeReason === 'missed_bite') return 'homestead.fishing.hud.missedBiteTitle'
  return 'homestead.fishing.hud.escapedTitle'
})

function clearEarlyPullNotice(): void {
  if (earlyPullTimer !== null) {
    clearTimeout(earlyPullTimer)
    earlyPullTimer = null
  }
  earlyPullNotice.value = false
}

function triggerEarlyPullNotice(): void {
  clearEarlyPullNotice()
  earlyPullNotice.value = true
  earlyPullTimer = setTimeout(() => {
    earlyPullTimer = null
    earlyPullNotice.value = false
  }, 1200)
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function pushVisualState(current: CauCaFishingSnapshot): void {
  const phase: Ws3dOverworldFishingVisualState['phase'] =
    current.status === 'casting' ||
    current.status === 'waiting' ||
    current.status === 'bite' ||
    current.status === 'playing' ||
    current.status === 'won' ||
    current.status === 'lost'
      ? current.status
      : 'lost'
  emit('visualUpdate', {
    active: current.status !== 'cancelled',
    phase,
    elapsedSec: current.elapsedMs / 1000,
    castProgress01: current.castProgress01,
    fishPosition: current.fishPosition,
    fishInside: current.fishInside,
    reeling: current.reeling,
    progress: current.progress,
  })
}

function stepFrame(timestamp: number): void {
  if (!isLive.value) {
    stopLoop()
    return
  }
  const prevStatus = snap.value.status
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  const next = session.step(dt)
  if (next.status !== prevStatus && next.status === 'bite') {
    activeKeys.clear()
    clearEarlyPullNotice()
  }
  snap.value = next
  pushVisualState(next)
  if (next.status === 'won' && !completionEmitted) {
    completionEmitted = true
    stopLoop()
    const outcome = session.toOutcome()
    emit('complete', { grade: outcome?.grade ?? 'pass' })
    return
  }
  if (next.status === 'lost') {
    stopLoop()
    return
  }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startLoop(): void {
  stopLoop()
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startNewCast(): void {
  activeKeys.clear()
  clearEarlyPullNotice()
  completionEmitted = false
  session = createCauCaFishingSession({ difficultyTier: props.difficultyTier, random: props.randomFn })
  snap.value = session.getSnapshot()
  pushVisualState(snap.value)
  startLoop()
}

function handleStrike(): void {
  if (snap.value.status === 'waiting') {
    triggerEarlyPullNotice()
    return
  }
  if (snap.value.status !== 'bite') return
  activeKeys.clear()
  clearEarlyPullNotice()
  session.input({ type: 'strike' })
  snap.value = session.getSnapshot()
  pushVisualState(snap.value)
}

function applyReelControl(held: boolean, direction: -1 | 0 | 1): void {
  if (snap.value.status !== 'playing') return
  session.input({ type: 'reel', held, direction })
  snap.value = session.getSnapshot()
  pushVisualState(snap.value)
}

function handleCancel(): void {
  stopLoop()
  activeKeys.clear()
  clearEarlyPullNotice()
  session.cancel()
  emit('visualUpdate', null)
  emit('close')
}

function syncKeyboardReelState(): void {
  if (snap.value.status !== 'playing') return
  const up = activeKeys.has('Space') || activeKeys.has('KeyW') || activeKeys.has('ArrowUp')
  const down = activeKeys.has('KeyS') || activeKeys.has('ArrowDown')
  if (up && !down) applyReelControl(true, 1)
  else if (down && !up) applyReelControl(true, -1)
  else applyReelControl(false, -1)
}

function handleKeyDown(event: KeyboardEvent): void {
  const code = event.code || event.key
  if (code === 'Escape' || event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    handleCancel()
    return
  }
  if (code === 'Space' || code === 'KeyW' || code === 'ArrowUp' || code === 'KeyS' || code === 'ArrowDown') {
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.repeat || !isLive.value) return
    const pullKey = code === 'Space' || code === 'KeyW' || code === 'ArrowUp'
    if (snap.value.status === 'bite') {
      if (pullKey) handleStrike()
      return
    }
    if (snap.value.status === 'waiting') {
      if (pullKey) triggerEarlyPullNotice()
      return
    }
    if (snap.value.status === 'playing') {
      activeKeys.add(code)
      syncKeyboardReelState()
    }
  }
}

function handleKeyUp(event: KeyboardEvent): void {
  const code = event.code || event.key
  if (activeKeys.delete(code)) {
    event.preventDefault()
    event.stopImmediatePropagation()
    syncKeyboardReelState()
  }
}

function handleWindowBlur(): void {
  if (activeKeys.size > 0) {
    activeKeys.clear()
    applyReelControl(false, -1)
  }
}

onMounted(() => {
  pushVisualState(snap.value)
  startLoop()
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown as EventListener, { capture: true })
    window.addEventListener('keyup', handleKeyUp as EventListener, { capture: true })
    window.addEventListener('blur', handleWindowBlur)
  }
})

onBeforeUnmount(() => {
  stopLoop()
  activeKeys.clear()
  clearEarlyPullNotice()
  emit('visualUpdate', null)
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeyDown as EventListener, { capture: true })
    window.removeEventListener('keyup', handleKeyUp as EventListener, { capture: true })
    window.removeEventListener('blur', handleWindowBlur)
  }
})
</script>

<template>
  <div class="fish-hud-layer" data-testid="overworld-fishing-hud">
    <div v-if="snap.status === 'playing'" class="fishing-control">
      <img class="fishing-tube-art" :src="TUBE_ART_URL" alt="" aria-hidden="true" draggable="false" />
      <div class="fishing-track" data-testid="fishing-track" role="img" :aria-label="tr('homestead.fishing.hud.trackLabel')" :class="{ hooked: snap.fishInside }">
        <span class="catch-zone" data-testid="fishing-zone" :style="zoneStyle" />
        <span class="fish-marker" data-testid="fishing-marker" :style="markerStyle" aria-hidden="true">
          <img :src="FISH_KOI_URL" alt="" draggable="false" />
        </span>
      </div>
    </div>

    <section v-if="isLive" class="fish-dock fish-dock--live" :class="{ 'is-bite': snap.status === 'bite' }" data-testid="overworld-fishing-controls">
      <header class="fish-dock-head">
        <strong class="fish-dock-title">{{ tr('homestead.fishing.hud.title') }}</strong>
        <span
          class="fish-badge"
          :class="{ 'is-hooked': snap.status === 'playing' && snap.fishInside, 'is-bite': snap.status === 'bite' }"
          :data-testid="snap.status === 'bite' ? 'fishing-bite-badge' : undefined"
        >
          {{ tr(statusBadgeKey) }}
        </span>
        <span v-if="snap.status === 'playing'" class="fish-timer">{{ remainingSec }}s</span>
      </header>

      <div v-if="snap.status === 'playing'" class="fish-progress-row">
        <progress data-testid="fishing-progress" :aria-label="tr('homestead.fishing.hud.progressLabel')" :value="snap.progress" max="1" />
        <span class="fish-grade-chip">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
      </div>
      <div v-else-if="snap.status === 'bite'" class="fish-progress-row">
        <progress class="bite-window-bar" data-testid="fishing-bite-progress" :aria-label="tr('homestead.fishing.hud.biteWindowLabel')" :value="Math.max(0, 1 - snap.biteProgress01)" max="1" />
      </div>

      <p class="fish-hint" :class="{ 'is-alert': snap.status === 'bite' || earlyPullNotice }">{{ tr(liveHintKey) }}</p>

      <div class="fish-actions">
        <WuxiaActionButton
          v-if="snap.status === 'bite'"
          :filter-art="false"
          :gold="true"
          data-testid="btn-fishing-strike"
          @click="handleStrike"
        >
          {{ tr('homestead.fishing.hud.strikeBtn') }}
        </WuxiaActionButton>
        <template v-else-if="snap.status === 'playing'">
          <WuxiaActionButton
            :filter-art="false"
            :gold="true"
            data-testid="btn-fishing-reel-up"
            @pointerdown.prevent="applyReelControl(true, 1)"
            @pointerup.prevent="applyReelControl(false, -1)"
            @pointercancel="applyReelControl(false, -1)"
            @lostpointercapture="applyReelControl(false, -1)"
          >
            {{ tr('homestead.fishing.hud.reelUpBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton
            :filter-art="false"
            :gold="false"
            data-testid="btn-fishing-reel-down"
            @pointerdown.prevent="applyReelControl(true, -1)"
            @pointerup.prevent="applyReelControl(false, -1)"
            @pointercancel="applyReelControl(false, -1)"
            @lostpointercapture="applyReelControl(false, -1)"
          >
            {{ tr('homestead.fishing.hud.reelDownBtn') }}
          </WuxiaActionButton>
        </template>
        <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-fishing-cancel" @click="handleCancel">
          {{ tr('homestead.fishing.hud.cancelBtn') }}
        </WuxiaActionButton>
      </div>
    </section>

    <section v-else class="fish-dock fish-dock--result" data-testid="overworld-fishing-result">
      <header class="fish-dock-head">
        <strong class="fish-dock-title">{{ tr(resultTitleKey) }}</strong>
        <span v-if="snap.status === 'won'" class="fish-grade-chip is-final" data-testid="fishing-result-grade">
          {{ tr(`homestead.minigame.grades.${lastCatch?.minigameGrade ?? snap.estimatedGrade}`) }}
        </span>
      </header>

      <div v-if="snap.status === 'won' && lastCatch" class="fish-catch-card" data-testid="fishing-caught-summary">
        <strong class="fish-catch-name">{{ tr(`materials.${lastCatch.fishId}`) }} x{{ lastCatch.qty }}</strong>
        <span class="fish-catch-meta">{{ tr(`equipment.rarities.${lastCatch.rarity}`) }} - {{ tr('homestead.fishing.hud.zeroExpTag') }}</span>
      </div>
      <p v-else class="fish-hint">{{ tr('homestead.fishing.hud.zeroLossNote') }}</p>

      <div class="fish-actions">
        <WuxiaActionButton v-if="canContinue" :filter-art="false" :gold="true" data-testid="btn-fishing-again" @click="startNewCast">
          {{ tr('homestead.fishing.hud.fishAgainBtn') }}
        </WuxiaActionButton>
        <WuxiaActionButton :filter-art="false" :gold="!canContinue" data-testid="btn-fishing-done" @click="emit('close')">
          {{ tr('homestead.fishing.hud.doneBtn') }}
        </WuxiaActionButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.fish-hud-layer { position: absolute; inset: 0; z-index: 26; pointer-events: none; font-family: var(--hk-font-ui); }
.fishing-control { position: absolute; right: 28px; top: clamp(228px, 26vh, 260px); height: clamp(320px, 53vh, 520px); width: 116px; pointer-events: none; }
.fishing-tube-art { position: absolute; inset: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; user-select: none; }
.fishing-track { position: absolute; left: 30.9%; right: 30.9%; top: 7.6%; bottom: 14.9%; overflow: hidden; border-radius: 2px; }
.catch-zone { position: absolute; left: 1px; right: 1px; box-sizing: border-box; border-top: 2px solid #f7e39c; border-bottom: 2px solid #f7e39c; border-left: 1px solid rgba(247, 227, 156, 0.55); border-right: 1px solid rgba(247, 227, 156, 0.55); border-radius: 3px; background: linear-gradient(180deg, rgba(255, 232, 158, 0.28) 0%, rgba(217, 178, 82, 0.2) 50%, rgba(255, 232, 158, 0.28) 100%); box-shadow: inset 0 0 10px rgba(255, 232, 158, 0.4), 0 0 8px rgba(245, 207, 112, 0.34); transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease; }
.hooked .catch-zone { border-color: #a6ffcf; background: linear-gradient(180deg, rgba(123, 242, 201, 0.34) 0%, rgba(60, 208, 142, 0.22) 50%, rgba(123, 242, 201, 0.34) 100%); box-shadow: inset 0 0 12px rgba(158, 255, 214, 0.55), 0 0 12px rgba(107, 242, 184, 0.48); }
.fish-marker { position: absolute; left: 2px; right: 2px; height: 24px; transform: translateY(-50%); z-index: 2; display: flex; align-items: center; justify-content: center; }
.fish-marker img { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; display: block; }
.fish-dock { position: absolute; left: 24px; right: auto; bottom: 24px; width: min(392px, calc(100% - 176px)); pointer-events: auto; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 8px; border: 1.5px solid rgba(212, 175, 94, 0.72); background: linear-gradient(165deg, #12181a, #0b0e10); box-shadow: 0 12px 28px rgba(0, 0, 0, 0.65); color: #f3e4c2; }
.fish-dock.is-bite { border-color: rgba(255, 208, 92, 0.96); box-shadow: 0 0 24px rgba(255, 188, 66, 0.42), 0 12px 28px rgba(0, 0, 0, 0.68); }
.fish-dock-head { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.fish-dock-title { font-family: var(--hk-font-display); font-size: 20px; font-weight: 400; color: #f6dc9c; }
.fish-badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(180, 140, 68, 0.2); color: #e8c982; }
.fish-badge.is-hooked { background: rgba(58, 178, 128, 0.28); color: #9effd6; }
.fish-badge.is-bite { background: rgba(240, 142, 34, 0.34); color: #ffe08a; animation: hk-bite-pulse 0.65s ease-in-out infinite alternate; }
.fish-timer { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; color: #c7b48b; }
.fish-progress-row { display: flex; align-items: center; gap: 8px; }
.fish-progress-row progress { flex: 1; height: 10px; accent-color: #d8b566; }
.fish-progress-row .bite-window-bar { accent-color: #ff9c38; }
.fish-grade-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(212, 175, 94, 0.52); background: rgba(48, 36, 16, 0.75); color: #ffe39a; }
.fish-catch-card { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 6px; border: 1px solid rgba(110, 212, 168, 0.45); background: rgba(18, 46, 36, 0.65); }
.fish-catch-name { font-size: 14px; color: #c6ffe4; }
.fish-catch-meta, .fish-hint { margin: 0; font-size: 11.5px; color: #c8b893; }
.fish-hint.is-alert { color: #ffd98e; font-weight: 600; }
@keyframes hk-bite-pulse { from { transform: scale(1); } to { transform: scale(1.06); } }
.fish-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; touch-action: none; }
</style>
