<script setup lang="ts">
// Overworld 3D Fishing inside unified WuxiaMinigameShell 960x620 cutoutStage (v3.8):
// Left 642x492 transparent 3D close-up camera window + bamboo tension tube; right 272px sidebar; bottom Start/Reel controls.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import { ISLAND_FISH_CATALOG } from '@/data/professions/wineFishSilkCatalog'
import { FISHING_PERFECT_RARE_ARTIFACTS, getFishingDockById, getFishingDockHoatLucCost } from '@/data/world/fishingDockCatalog'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import {
  createCauCaFishingSession,
  type CauCaFishingGrade,
  type CauCaFishingSession,
  type CauCaFishingSnapshot,
} from '@/core/homestead/CauCaFishingEngine'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import type { Ws3dOverworldFishingVisualState } from '@/game/ws3d/ws3dOverworldFishingRig'
import { isHomesteadWorldAudioMuted } from './homesteadAudioPrefs'

export interface OverworldFishingCatchInfo {
  readonly fishId: string
  readonly qty: number
  readonly rarity: string
  readonly minigameGrade: CauCaFishingGrade
  readonly bonusMaterialId?: string | null
}

const TUBE_ART_URL = '/assets/ui/wuxia-ui/homestead/fishing-tube.png'
const FISH_KOI_URL = '/assets/ui/wuxia-ui/homestead/fishing-fish-koi.png'

const props = withDefaults(
  defineProps<{
    readonly canContinue?: boolean
    readonly autoStart?: boolean
    readonly lastCatch?: OverworldFishingCatchInfo | null
    readonly dockId?: string | null
    readonly equipment?: EquipmentSlice | null
    readonly difficultyTier?: 0 | 1 | 2
    readonly randomFn?: () => number
  }>(),
  {
    canContinue: true,
    autoStart: true,
    lastCatch: null,
    dockId: null,
    equipment: null,
    difficultyTier: 0,
    randomFn: () => Math.random(),
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly grade: CauCaFishingGrade; readonly receipt: object }): void
  (e: 'visualUpdate', state: Ws3dOverworldFishingVisualState | null): void
  (e: 'eatFish', fishId: string): void
  (e: 'sellFish', fishId: string): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const activeKeys = new Set<string>()
let session: CauCaFishingSession = createCauCaFishingSession({
  difficultyTier: props.difficultyTier,
  random: props.randomFn,
})
const readyPhase = ref(!props.autoStart)
const snap = ref<CauCaFishingSnapshot>(session.getSnapshot())
const earlyPullNotice = ref(false)
let rafId: number | null = null
let lastFrameMs: number | null = null
let earlyPullTimer: ReturnType<typeof setTimeout> | null = null
let completionEmitted = false

const isLive = computed(
  () =>
    !readyPhase.value &&
    (snap.value.status === 'casting' ||
      snap.value.status === 'waiting' ||
      snap.value.status === 'bite' ||
      snap.value.status === 'playing'),
)
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const zoneStyle = computed(() => ({
  top: `${(1 - snap.value.zoneCenter - snap.value.zoneHeight / 2) * 100}%`,
  height: `${snap.value.zoneHeight * 100}%`,
}))
const markerStyle = computed(() => ({ top: `${(1 - snap.value.fishPosition) * 100}%` }))
const statusBadgeKey = computed(() => {
  if (readyPhase.value) return 'homestead.fishing.hud.readyBadge'
  if (snap.value.status === 'casting') return 'homestead.fishing.hud.castingHint'
  if (snap.value.status === 'waiting') return 'homestead.fishing.hud.waitingBadge'
  if (snap.value.status === 'bite') return 'homestead.fishing.hud.biteBadge'
  return snap.value.fishInside ? 'homestead.fishing.hud.hookedBadge' : 'homestead.fishing.hud.chasingBadge'
})
const liveHintKey = computed(() => {
  if (snap.value.status === 'casting') return 'homestead.fishing.hud.castingHint'
  if (snap.value.status === 'waiting') return earlyPullNotice.value ? 'homestead.fishing.hud.earlyPullHint' : 'homestead.fishing.hud.waitingHint'
  if (snap.value.status === 'bite') return 'homestead.fishing.hud.biteHint'
  return 'homestead.fishing.hud.controlsHint'
})
const resultTitleKey = computed(() => {
  if (snap.value.status === 'won') return 'homestead.fishing.hud.caughtTitle'
  if (snap.value.escapeReason === 'missed_bite') return 'homestead.fishing.hud.missedBiteTitle'
  return 'homestead.fishing.hud.escapedTitle'
})
const activeDock = computed(() => getFishingDockById(props.dockId))
const possibleDrops = computed(() => [
  ...ISLAND_FISH_CATALOG.map((f) => ({
    id: f.id,
    isSpecialty: (activeDock.value?.speciesWeightMultipliers[f.id] ?? 1) > 1,
  })),
  ...FISHING_PERFECT_RARE_ARTIFACTS.map((id) => ({ id, isSpecialty: false })),
])
const sessionCollected = ref<Record<string, number>>({})
watch(
  () => props.lastCatch,
  (caught) => {
    if (!caught) return
    const next = { ...sessionCollected.value, [caught.fishId]: (sessionCollected.value[caught.fishId] ?? 0) + caught.qty }
    if (caught.bonusMaterialId) next[caught.bonusMaterialId] = (next[caught.bonusMaterialId] ?? 0) + 1
    sessionCollected.value = next
  },
  { immediate: true },
)
const collectedEntries = computed(() =>
  Object.entries(sessionCollected.value)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ id, qty })),
)
const ownedFishEntries = computed(() => {
  const mats = props.equipment?.materials
  if (!mats) return []
  return ISLAND_FISH_CATALOG
    .map((f) => ({ id: f.id, sellSilver: f.sellSilver, qty: Math.max(0, Math.floor(mats[f.id] ?? 0)) }))
    .filter((f) => f.qty > 0)
})

function clearEarlyPullNotice(): void {
  if (earlyPullTimer !== null) { clearTimeout(earlyPullTimer); earlyPullTimer = null }
  earlyPullNotice.value = false
}

function triggerEarlyPullNotice(): void {
  clearEarlyPullNotice()
  earlyPullNotice.value = true
  playKyNgoUiSfx('ui_error_seal', isHomesteadWorldAudioMuted())
  earlyPullTimer = setTimeout(() => { earlyPullTimer = null; earlyPullNotice.value = false }, 1200)
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function pushVisualState(current: CauCaFishingSnapshot): void {
  const phase: Ws3dOverworldFishingVisualState['phase'] =
    readyPhase.value
      ? 'waiting'
      : current.status === 'casting' || current.status === 'waiting' || current.status === 'bite' || current.status === 'playing' || current.status === 'won' || current.status === 'lost'
        ? current.status
        : 'lost'
  emit('visualUpdate', {
    active: current.status !== 'cancelled',
    phase,
    elapsedSec: readyPhase.value ? 0 : current.elapsedMs / 1000,
    castProgress01: readyPhase.value ? 0 : current.castProgress01,
    fishPosition: current.fishPosition,
    fishInside: current.fishInside,
    reeling: current.reeling,
    progress: current.progress,
    facing: activeDock.value?.facing ?? 'east',
    dockId: props.dockId ?? null,
  })
}
function stepFrame(timestamp: number): void {
  if (!isLive.value) { stopLoop(); return }
  const prevStatus = snap.value.status
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  const next = session.step(dt)
  if (next.status !== prevStatus && next.status === 'bite') {
    activeKeys.clear()
    clearEarlyPullNotice()
    playKyNgoUiSfx('ui_fishing_splash', isHomesteadWorldAudioMuted())
  }
  snap.value = next
  pushVisualState(next)
  if (next.status === 'won' && !completionEmitted) {
    completionEmitted = true
    stopLoop()
    const receipt = session.toOutcome()
    if (receipt?.grade) emit('complete', { grade: receipt.grade, receipt })
    return
  }
  if (next.status === 'lost') { stopLoop(); return }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startLoop(): void {
  stopLoop()
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startNewCast(): void {
  if (!props.canContinue) return
  readyPhase.value = false
  playKyNgoUiSfx('ui_fishing_cast', isHomesteadWorldAudioMuted())
  activeKeys.clear()
  clearEarlyPullNotice()
  completionEmitted = false
  session = createCauCaFishingSession({ difficultyTier: props.difficultyTier, random: props.randomFn })
  snap.value = session.getSnapshot()
  pushVisualState(snap.value)
  startLoop()
}

function handleStrike(): void {
  if (snap.value.status === 'waiting') { triggerEarlyPullNotice(); return }
  if (snap.value.status !== 'bite') return
  activeKeys.clear()
  clearEarlyPullNotice()
  playKyNgoUiSfx('ui_fishing_splash', isHomesteadWorldAudioMuted())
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
function handleStagePointerDown(): void {
  if (readyPhase.value) return
  if (snap.value.status === 'bite' || snap.value.status === 'waiting') { handleStrike(); return }
  if (snap.value.status === 'playing') applyReelControl(true, 1)
}

function handleStagePointerUp(): void {
  if (snap.value.status === 'playing') applyReelControl(false, -1)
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
  if ((code === 'Space' || code === 'Enter') && readyPhase.value) {
    event.preventDefault()
    startNewCast()
    return
  }
  if (code !== 'Space' && code !== 'KeyW' && code !== 'ArrowUp' && code !== 'KeyS' && code !== 'ArrowDown') return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.repeat || !isLive.value) return
  const pullKey = code === 'Space' || code === 'KeyW' || code === 'ArrowUp'
  if (snap.value.status === 'bite') { if (pullKey) handleStrike(); return }
  if (snap.value.status === 'waiting') { if (pullKey) triggerEarlyPullNotice(); return }
  if (snap.value.status === 'playing') { activeKeys.add(code); syncKeyboardReelState() }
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
  if (activeKeys.size > 0) { activeKeys.clear(); applyReelControl(false, -1) }
}

onMounted(() => {
  pushVisualState(snap.value)
  if (!readyPhase.value) startLoop()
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
  <WuxiaMinigameShell
    variant="paper"
    backdrop-mode="seamless"
    layout="split"
    :cutout-stage="true"
    test-id="overworld-fishing-hud"
    title-id="fish-modal-title"
    aria-labelledby="fish-modal-title"
    @backdrop-click="isLive && handleCancel()"
  >
    <template #header>
      <div class="fish-head">
        <h2 id="fish-modal-title" class="fish-title">{{ tr('homestead.fishing.hud.title') }}</h2>
        <span class="fish-dock-chip">{{ activeDock ? tr(activeDock.nameKey) + ' / ' : '' }}{{ tr('homestead.fishing.hud.costChip', { cost: getFishingDockHoatLucCost(props.dockId) }) }}</span>
      </div>
    </template>

    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-fishing-cancel" @click="handleCancel">
        {{ isLive ? tr('homestead.fishing.hud.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div
      class="fish-cutout-stage"
      data-testid="fishing-camera-stage"
      @pointerdown.prevent="handleStagePointerDown"
      @pointerup.prevent="handleStagePointerUp"
      @pointercancel="handleStagePointerUp"
      @pointerleave="handleStagePointerUp"
    >
      <div v-if="snap.status === 'bite' && !readyPhase" class="fish-bite-callout" data-testid="fishing-bite-callout">
        {{ tr('homestead.fishing.hud.biteBadge') }}
      </div>
      <div v-if="snap.status === 'playing' && !readyPhase" class="fishing-control">
        <img class="fishing-tube-art" :src="TUBE_ART_URL" alt="" aria-hidden="true" draggable="false" />
        <div class="fishing-track" data-testid="fishing-track" role="img" :aria-label="tr('homestead.fishing.hud.trackLabel')" :class="{ hooked: snap.fishInside }">
          <span class="catch-zone" data-testid="fishing-zone" :style="zoneStyle" />
          <span class="fish-marker" data-testid="fishing-marker" :style="markerStyle" aria-hidden="true">
            <img :src="FISH_KOI_URL" alt="" draggable="false" />
          </span>
        </div>
      </div>
    </div>
    <template #sidebar>
      <div class="fish-sidebar" data-testid="fishing-right-hud">
        <div class="fish-side-card" data-testid="overworld-fishing-controls">
          <div class="fish-metric-row">
            <span
              class="fish-badge"
              :class="{ 'is-hooked': snap.status === 'playing' && snap.fishInside, 'is-bite': snap.status === 'bite' && !readyPhase }"
              :data-testid="snap.status === 'bite' && !readyPhase ? 'fishing-bite-badge' : undefined"
            >
              {{ tr(statusBadgeKey) }}
            </span>
            <span v-if="snap.status === 'playing' && !readyPhase" class="fish-timer">{{ remainingSec }}s</span>
            <span v-else class="fish-grade-chip">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          </div>
          <div v-if="snap.status === 'playing' && !readyPhase" class="fish-progress-row">
            <progress data-testid="fishing-progress" :aria-label="tr('homestead.fishing.hud.progressLabel')" :value="snap.progress" max="1" />
            <span class="fish-grade-chip">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          </div>
          <div v-else-if="snap.status === 'bite' && !readyPhase" class="fish-progress-row">
            <progress class="bite-window-bar" data-testid="fishing-bite-progress" :aria-label="tr('homestead.fishing.hud.biteWindowLabel')" :value="Math.max(0, 1 - snap.biteProgress01)" max="1" />
          </div>
        </div>

        <div class="fish-side-card" data-testid="fishing-possible-drops">
          <strong class="fish-side-label">{{ tr('homestead.fishing.hud.possibleLabel') }}</strong>
          <div class="fish-drop-row">
            <span
              v-for="drop in possibleDrops"
              :key="drop.id"
              class="fish-drop-pill"
              :class="{ 'is-specialty': drop.isSpecialty }"
              :title="tr(`materials.${drop.id}`)"
              :data-testid="`fishing-possible-${drop.id}`"
            >
              <img v-if="resolveItemIconUrlById(drop.id)" :src="resolveItemIconUrlById(drop.id)!" alt="" draggable="false" />
              <span v-else class="fish-drop-fallback">{{ tr(`materials.${drop.id}`).slice(0, 2) }}</span>
            </span>
          </div>
        </div>

        <div class="fish-side-card fish-side-card--grow" data-testid="fishing-collected-drops">
          <strong class="fish-side-label">{{ tr('homestead.fishing.hud.collectedLabel') }}</strong>
          <div v-if="collectedEntries.length > 0" class="fish-collected-grid">
            <div v-for="entry in collectedEntries" :key="entry.id" class="fish-collected-item" :data-testid="`fishing-collected-${entry.id}`">
              <img v-if="resolveItemIconUrlById(entry.id)" :src="resolveItemIconUrlById(entry.id)!" alt="" draggable="false" />
              <strong>x{{ entry.qty }}</strong>
            </div>
          </div>
          <span v-else class="fish-empty-note">{{ tr('homestead.fishing.hud.collectedEmpty') }}</span>
          <div v-if="!isLive && ownedFishEntries.length > 0" class="fish-bag-list" data-testid="fishing-owned-bag">
            <div v-for="item in ownedFishEntries" :key="item.id" class="fish-bag-row">
              <span class="fish-bag-name">{{ tr(`materials.${item.id}`) }} x{{ item.qty }}</span>
              <div class="fish-bag-btns">
                <button type="button" class="fish-mini-btn" :data-testid="`btn-eat-fish-${item.id}`" @click="emit('eatFish', item.id)">{{ tr('homestead.fishing.eatBtn') }}</button>
                <button type="button" class="fish-mini-btn is-gold" :data-testid="`btn-sell-fish-${item.id}`" @click="emit('sellFish', item.id)">{{ tr('homestead.fishing.sellBtn', { silver: item.sellSilver }) }}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
    <template #footer>
      <div v-if="readyPhase" class="fish-footer-row" data-testid="overworld-fishing-ready">
        <span class="fish-hint">{{ tr('homestead.fishing.hud.readyHint') }}</span>
        <WuxiaActionButton :filter-art="false" :gold="canContinue" :disabled="!canContinue" data-testid="btn-fishing-start" @click="startNewCast">
          {{ tr('homestead.fishing.hud.startBtn') }}
        </WuxiaActionButton>
      </div>
      <div v-else-if="isLive" class="fish-footer-row">
        <span class="fish-hint" :class="{ 'is-alert': snap.status === 'bite' || earlyPullNotice }">{{ tr(liveHintKey) }}</span>
        <div class="fish-actions">
          <WuxiaActionButton v-if="snap.status === 'bite'" :filter-art="false" :gold="true" data-testid="btn-fishing-strike" @click="handleStrike">
            {{ tr('homestead.fishing.hud.strikeBtn') }}
          </WuxiaActionButton>
          <template v-else-if="snap.status === 'playing'">
            <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-fishing-reel-up" @pointerdown.prevent="applyReelControl(true, 1)" @pointerup.prevent="applyReelControl(false, -1)" @pointercancel="applyReelControl(false, -1)" @lostpointercapture="applyReelControl(false, -1)">
              {{ tr('homestead.fishing.hud.reelUpBtn') }}
            </WuxiaActionButton>
            <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-fishing-reel-down" @pointerdown.prevent="applyReelControl(true, -1)" @pointerup.prevent="applyReelControl(false, -1)" @pointercancel="applyReelControl(false, -1)" @lostpointercapture="applyReelControl(false, -1)">
              {{ tr('homestead.fishing.hud.reelDownBtn') }}
            </WuxiaActionButton>
          </template>
        </div>
      </div>
      <div v-else class="fish-footer-row" data-testid="overworld-fishing-result">
        <div class="fish-result-copy">
          <strong>{{ tr(resultTitleKey) }}</strong>
          <span v-if="snap.status === 'won' && lastCatch" data-testid="fishing-caught-summary">
            {{ tr(`materials.${lastCatch.fishId}`) }} x{{ lastCatch.qty }} ({{ tr(`homestead.minigame.grades.${lastCatch.minigameGrade}`) }})
          </span>
          <span v-else>{{ tr('homestead.fishing.hud.zeroLossNote') }}</span>
        </div>
        <WuxiaActionButton :filter-art="false" :gold="canContinue" :disabled="!canContinue" data-testid="btn-fishing-again" @click="startNewCast">
          {{ tr('homestead.fishing.hud.castAgainBtn') }}
        </WuxiaActionButton>
      </div>
    </template>
  </WuxiaMinigameShell>
</template>
<style scoped>
.fish-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.fish-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.fish-dock-chip, .fish-badge, .fish-grade-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.92); color: #463218; }
.fish-grade-chip, .fish-badge.is-hooked { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.fish-badge.is-bite { background: linear-gradient(180deg, #f07b5a, #c93b32); color: #fff7eb; border-color: #8f221b; }
.fish-cutout-stage { position: relative; flex: 1 1 0; width: 100%; height: 100%; min-height: 0; border-radius: 8px; border: 1px solid rgba(214, 168, 74, 0.55); box-shadow: inset 0 0 24px rgba(10, 8, 5, 0.36); cursor: pointer; user-select: none; overflow: hidden; }
.fish-bite-callout { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); padding: 5px 16px; border-radius: 999px; border: 1px solid #f3dc97; background: rgba(168, 44, 34, 0.92); color: #fff7eb; font-size: 13px; font-weight: 700; pointer-events: none; }
.fishing-control { position: absolute; top: 16px; bottom: 16px; right: 16px; width: 58px; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.fishing-tube-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; pointer-events: none; }
.fishing-track { position: relative; width: 28px; height: 84%; border-radius: 14px; overflow: hidden; background: rgba(18, 28, 24, 0.72); border: 1px solid rgba(196, 159, 92, 0.65); }
.fishing-track.hooked { border-color: #5bc98a; }
.catch-zone { position: absolute; left: 2px; right: 2px; border-radius: 8px; background: linear-gradient(180deg, rgba(108, 224, 154, 0.72), rgba(54, 168, 102, 0.78)); border: 1px solid rgba(215, 255, 228, 0.85); }
.fish-marker { position: absolute; left: 50%; width: 24px; height: 24px; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; }
.fish-marker img { width: 100%; height: 100%; object-fit: contain; }
.fish-sidebar { height: 100%; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.fish-side-card { padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(242, 232, 209, 0.86); display: flex; flex-direction: column; gap: 7px; }
.fish-side-card--grow { flex: 1 1 0; min-height: 0; overflow: hidden; }
.fish-side-label { font-size: 11.5px; color: #463218; }
.fish-metric-row, .fish-progress-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.fish-timer { font-family: var(--hk-font-display); font-size: 22px; font-weight: 700; line-height: 1; color: #2f2214; font-variant-numeric: tabular-nums; }
.fish-progress-row progress { flex: 1 1 0; height: 10px; accent-color: #2d8a5e; }
.bite-window-bar { accent-color: #c93b32; }
.fish-drop-row { display: flex; flex-wrap: wrap; gap: 5px; }
.fish-drop-pill { width: 28px; height: 28px; padding: 2px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(252, 246, 232, 0.92); display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.fish-drop-pill.is-specialty { border-color: #c9831d; background: rgba(255, 241, 206, 0.96); box-shadow: inset 0 0 0 1px rgba(201, 131, 29, 0.45); }
.fish-drop-pill img, .fish-collected-item img { width: 100%; height: 100%; object-fit: contain; }
.fish-drop-fallback { font-size: 10px; font-weight: 700; color: #543d20; }
.fish-collected-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.fish-collected-item { height: 28px; padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(58, 150, 104, 0.42); background: rgba(232, 246, 238, 0.88); display: flex; align-items: center; justify-content: center; gap: 4px; font-size: 11.5px; color: #194d35; }
.fish-collected-item img { width: 20px; height: 20px; }
.fish-empty-note { font-size: 11px; color: #6c5130; font-style: italic; }
.fish-bag-list { display: flex; flex-direction: column; gap: 4px; overflow-y: auto; border-top: 1px dashed rgba(139, 104, 52, 0.36); padding-top: 6px; margin-top: 2px; }
.fish-bag-row { display: flex; align-items: center; justify-content: space-between; gap: 4px; font-size: 11px; color: #3d2c19; }
.fish-bag-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.fish-bag-btns { display: flex; gap: 4px; flex-shrink: 0; }
.fish-mini-btn { padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(252, 246, 232, 0.94); color: #463218; font-size: 10.5px; font-weight: 700; cursor: pointer; }
.fish-mini-btn.is-gold { background: rgba(243, 220, 151, 0.85); border-color: #9c7224; }
.fish-footer-row { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.fish-hint { font-size: 12.5px; font-weight: 600; color: #463218; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fish-hint.is-alert { color: #a82c22; font-weight: 700; }
.fish-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.fish-result-copy { display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12.5px; color: #3d2c19; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
