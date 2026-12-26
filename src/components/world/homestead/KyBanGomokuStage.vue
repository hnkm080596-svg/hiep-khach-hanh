<script setup lang="ts">
// Mac Hoa & Kinh Khi 15x15 Gomoku stage for Du Tien Dao Ky Ban pavilion.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  KY_BAN_STAR_INDICES,
  type KyBanGomokuSnapshot,
  type KyBanWinningLine,
} from '@/core/homestead/KyBanGomokuEngine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { playWuxiaUiCue } from '@/game/audio/WuxiaUiAudioDirector'
import { resolveHomesteadSfxVolume } from './homesteadAudioPrefs'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'

interface StoneFlight {
  readonly id: number
  readonly index: number
  readonly stone: 1 | 2
  readonly toX: number
  readonly toY: number
  readonly dxPct: number
  readonly dyPct: number
}
interface StoneImpactFx { readonly id: number; readonly index: number; readonly stone: 1 | 2; readonly x: number; readonly y: number }
interface WinBurstMote { readonly id: number; readonly x0: number; readonly y0: number; readonly dx: number; readonly dy: number; readonly size: number; readonly delayMs: number }

const props = defineProps<{
  readonly snapshot: KyBanGomokuSnapshot
  readonly playing: boolean
  readonly instantFx: boolean
  readonly boardLabel: string
  readonly turnLabel: string
  readonly cellCoordLabel: (index: number, piece: number) => string
}>()

const emit = defineEmits<{
  (e: 'select', index: number): void
  (e: 'navigate', event: KeyboardEvent, index: number): void
  (e: 'fxBusyChange', busy: boolean): void
}>()

const STAR_SET = new Set<number>(KY_BAN_STAR_INDICES)
const WIND_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const
const DUST_PUFFS = Array.from({ length: 10 }, (_, i) => ({
  id: i, deg: i * 36 + (i % 2 === 0 ? 8 : -8), dist: 24 + (i % 3) * 7, size: 5 + (i % 3) * 2,
}))
const SCENE_BG_URL = '/assets/ui/wuxia-ui/homestead/ky-ban-scene-bg.jpg'
const STAGE_FRAME_URL = wuxiaControlUrl('character-card-nine-slice-v2')

const boardRef = ref<HTMLElement | null>(null)
const activeFlights = ref<StoneFlight[]>([])
const activeImpacts = ref<StoneImpactFx[]>([])
const winBurstMotes = ref<WinBurstMote[]>([])
const activeWinningLine = ref<KyBanWinningLine | null>(null)
const boardShakeStone = ref<0 | 1 | 2>(0)
const pendingSet = ref<Set<number>>(new Set())
const lastLandedMove = ref<number | null>(props.snapshot.lastMove)

const timers = new Set<ReturnType<typeof setTimeout>>()
let nextId = 1
let shakeSeq = 0
let unmounted = false
let prevBoard = [...props.snapshot.board]
let audioCtx: AudioContext | null = null

function schedule(fn: () => void, ms: number): void {
  const id = setTimeout(() => { timers.delete(id); if (!unmounted) fn() }, ms)
  timers.add(id)
}
function clearAllTimers(): void {
  for (const id of timers) clearTimeout(id)
  timers.clear()
}
function cellCenterPct(index: number, size: number): { readonly x: number; readonly y: number } {
  const safeSize = Math.max(1, size)
  return { x: (((index % safeSize) + 0.5) / safeSize) * 100, y: ((Math.floor(index / safeSize) + 0.5) / safeSize) * 100 }
}
function shouldSkipFx(): boolean {
  return props.instantFx || prefersReducedMotion()
}
function playStoneClack(stone: 1 | 2): void {
  if (shouldSkipFx()) return
  const vol = resolveHomesteadSfxVolume()
  if (vol <= 0) return
  if (playWuxiaUiCue({ id: 'ui_weiqi_stone', volume: stone === 1 ? 0.56 : 0.48, allowPitchJitter: true })) return
  if (typeof window === 'undefined' || !window.AudioContext) return
  try {
    if (!audioCtx) audioCtx = new window.AudioContext()
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') void audioCtx.resume()
    const now = audioCtx.currentTime
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(stone === 1 ? 210 : 265, now)
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.065)
    gain.gain.setValueAtTime(Math.max(0.002, 0.08 * vol), now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.085)
  } catch (err) { void err }
}
function triggerBoardShake(stone: 1 | 2): void {
  if (shouldSkipFx()) return
  const token = (shakeSeq += 1)
  boardShakeStone.value = 0
  Promise.resolve().then(() => { if (!unmounted && shakeSeq === token) boardShakeStone.value = stone })
  schedule(() => { if (shakeSeq === token && boardShakeStone.value === stone) boardShakeStone.value = 0 }, 210)
}
function spawnImpactAt(index: number, stone: 1 | 2): void {
  const { x, y } = cellCenterPct(index, props.snapshot.size)
  const impactId = nextId++
  activeImpacts.value = [...activeImpacts.value, { id: impactId, index, stone, x, y }]
  triggerBoardShake(stone)
  playStoneClack(stone)
  schedule(() => { activeImpacts.value = activeImpacts.value.filter((item) => item.id !== impactId) }, 540)
}
function activateWinningConstellation(detected: KyBanWinningLine): void {
  activeWinningLine.value = detected
  if (shouldSkipFx()) return
  const motes: WinBurstMote[] = []
  for (let s = 0; s < detected.indices.length; s += 1) {
    const idx = detected.indices[s]!
    const { x, y } = cellCenterPct(idx, props.snapshot.size)
    for (let i = 0; i < 8; i += 1) {
      const angle = ((i * 45 + s * 18) * Math.PI) / 180
      const dist = 20 + (i % 3) * 12
      motes.push({ id: nextId++, x0: x, y0: y, dx: Number((Math.cos(angle) * dist).toFixed(1)), dy: Number((Math.sin(angle) * dist).toFixed(1)), size: 3.5 + (i % 3) * 1.5, delayMs: s * 220 + 180 + (i % 3) * 20 })
    }
  }
  winBurstMotes.value = motes
  schedule(() => { triggerBoardShake(detected.stone) }, 920)
}
function resetStageVisuals(lastMove: number | null, winLine: KyBanWinningLine | null): void {
  clearAllTimers(); activeFlights.value = []; activeImpacts.value = []; winBurstMotes.value = []
  boardShakeStone.value = 0; pendingSet.value = new Set(); activeWinningLine.value = winLine; lastLandedMove.value = lastMove
}
function launchFlight(index: number, stone: 1 | 2): void {
  const target = cellCenterPct(index, props.snapshot.size)
  // Bowls sit at 7.8% and 92.2% of the 642x492 split arena; centered 89.5%-tall 1:1 board (~440px) spans 15.7%..84.3% (width 68.6%).
  const fromX = stone === 1 ? -11.5 : 111.5
  const flightId = nextId++
  activeFlights.value = [...activeFlights.value, {
    id: flightId, index, stone, toX: target.x, toY: target.y,
    dxPct: Number(((fromX - target.x) * 15).toFixed(1)), dyPct: Number(((50 - target.y) * 15).toFixed(1)),
  }]
  schedule(() => {
    const updated = new Set(pendingSet.value); updated.delete(index); pendingSet.value = updated
    activeFlights.value = activeFlights.value.filter((f) => f.id !== flightId)
    lastLandedMove.value = index
    spawnImpactAt(index, stone)
  }, 320)
}
function diffBoardAdditions(nextBoard: readonly number[]) {
  const added: Array<{ readonly idx: number; readonly stone: 1 | 2 }> = []
  let totalStones = 0
  for (let i = 0; i < nextBoard.length; i += 1) {
    const curr = nextBoard[i] ?? 0
    if (curr !== 0) totalStones += 1
    if ((prevBoard[i] ?? 0) === 0 && (curr === 1 || curr === 2)) added.push({ idx: i, stone: curr })
  }
  return { added, totalStones }
}

const canClickCells = computed(() => props.playing && props.snapshot.turn === 'player' && activeFlights.value.length === 0)
const winningStoneRank = computed(() => {
  const map = new Map<number, number>()
  const line = activeWinningLine.value
  if (!line) return map
  line.indices.forEach((idx, rank) => map.set(idx, rank + 1))
  return map
})

watch(() => activeFlights.value.length > 0, (busy) => emit('fxBusyChange', busy), { immediate: true })

const boardSig = computed(() => {
  const b = props.snapshot.board
  const last = props.snapshot.lastMove ?? -1
  return `${last}:${last >= 0 ? (b[last] ?? 0) : 0}:${props.snapshot.status}:${props.snapshot.movesCount}`
})

watch(boardSig, () => {
  const { board, lastMove, status, winningLine } = props.snapshot
  const { added, totalStones } = diffBoardAdditions(board)
  const boardReset = totalStones === 0 || board.length !== prevBoard.length
  prevBoard = [...board]
  if (boardReset) { resetStageVisuals(lastMove, winningLine); return }
  if (status === 'conceded') {
    const updated = new Set<number>()
    activeFlights.value = []; pendingSet.value = updated; lastLandedMove.value = lastMove
    if (winningLine && !activeWinningLine.value) activateWinningConstellation(winningLine)
    return
  }
  if (shouldSkipFx()) {
    activeFlights.value = []; pendingSet.value = new Set(); lastLandedMove.value = lastMove
    if (winningLine && !activeWinningLine.value) activateWinningConstellation(winningLine)
    return
  }
  if (added.length > 0) {
    const nextPending = new Set(pendingSet.value)
    for (const item of added) nextPending.add(item.idx)
    pendingSet.value = nextPending
    for (const item of added) launchFlight(item.idx, item.stone)
  }
  if (winningLine && !activeWinningLine.value) {
    const delay = added.length > 0 ? 370 : 50
    schedule(() => { if (!activeWinningLine.value) activateWinningConstellation(winningLine) }, delay)
  }
})

if (props.snapshot.winningLine) activeWinningLine.value = props.snapshot.winningLine

function focusCell(index: number): void {
  const btn = boardRef.value?.querySelector(`[data-testid="ky-ban-cell-${index}"]`) as HTMLButtonElement | null
  btn?.focus()
}
defineExpose({ focusCell })

onBeforeUnmount(() => {
  unmounted = true; clearAllTimers(); emit('fxBusyChange', false)
  if (audioCtx && typeof audioCtx.close === 'function') { void audioCtx.close(); audioCtx = null }
})
</script>

<template>
  <div class="ky-arena-shell" :style="{ '--ky-stage-frame': `url('${STAGE_FRAME_URL}')` }" data-testid="ky-ban-arena">
    <p class="sr-only" data-testid="ky-ban-turn">{{ turnLabel }}</p>
    <img class="ky-table-bg" :src="SCENE_BG_URL" alt="" aria-hidden="true" draggable="false" />
    <span class="ky-arena-frame" aria-hidden="true" />
    <div class="ky-bowl ky-bowl--black" :class="{ 'is-active-turn': playing && snapshot.turn === 'player' }" data-testid="ky-ban-bowl-black" aria-hidden="true" />
    <div class="ky-bowl ky-bowl--white" :class="{ 'is-active-turn': playing && snapshot.turn === 'ai' }" data-testid="ky-ban-bowl-white" aria-hidden="true" />

    <div class="ky-stage" :class="{ 'is-shaking-black': boardShakeStone === 1, 'is-shaking-white': boardShakeStone === 2 }">
      <div
        ref="boardRef"
        class="ky-board-grid"
        data-testid="ky-ban-board"
        role="grid"
        :aria-label="boardLabel"
        :style="{ gridTemplateColumns: `repeat(${snapshot.size}, 1fr)`, gridTemplateRows: `repeat(${snapshot.size}, 1fr)` }"
      >
        <button
          v-for="(piece, idx) in snapshot.board"
          :key="idx"
          v-memo="[piece, lastLandedMove === idx, pendingSet.has(idx), winningStoneRank.get(idx) ?? 0, canClickCells]"
          type="button"
          class="ky-cell"
          :class="{ 'is-star': STAR_SET.has(idx), 'last-move': lastLandedMove === idx, 'is-winning-cell': winningStoneRank.has(idx) }"
          :data-testid="`ky-ban-cell-${idx}`"
          :aria-label="cellCoordLabel(idx, piece)"
          :aria-disabled="!canClickCells || piece !== 0"
          @keydown="emit('navigate', $event, idx)"
          @click="canClickCells && piece === 0 && emit('select', idx)"
        >
          <span
            v-if="piece !== 0"
            class="ky-stone"
            :class="[piece === 1 ? 'ky-stone--black' : 'ky-stone--white', { 'is-awaiting-drop': pendingSet.has(idx), 'is-winning-stone': winningStoneRank.has(idx) }]"
            :style="winningStoneRank.has(idx) ? { '--win-delay': `${((winningStoneRank.get(idx) ?? 1) - 1) * 220}ms` } : undefined"
          >
            <i v-if="winningStoneRank.has(idx)" class="ky-stone-win-halo" />
            <span v-if="lastLandedMove === idx && !pendingSet.has(idx)" class="ky-stone__last-marker" data-testid="ky-ban-last-move" />
          </span>
        </button>
      </div>

      <div class="ky-fx-layer" aria-hidden="true">
        <div
          v-for="imp in activeImpacts" :key="`imp-${imp.id}`" class="ky-stone-impact"
          :class="imp.stone === 1 ? 'is-black' : 'is-white'" data-testid="ky-ban-stone-impact"
          :style="{ left: `${imp.x.toFixed(2)}%`, top: `${imp.y.toFixed(2)}%` }"
        >
          <span class="ky-impact-ring ky-impact-ring--outer" />
          <span class="ky-impact-ring ky-impact-ring--inner" />
          <span v-for="deg in WIND_ANGLES" :key="`w-${deg}`" class="ky-impact-wind" :style="{ '--wind-deg': `${deg}deg` }" />
          <span v-for="puff in DUST_PUFFS" :key="`p-${puff.id}`" class="ky-impact-dust" :style="{ width: `${puff.size}px`, height: `${puff.size}px`, '--puff-deg': `${puff.deg}deg`, '--puff-dist': `${puff.dist}px` }" />
        </div>

        <span
          v-for="mote in winBurstMotes" :key="`wm-${mote.id}`" class="ky-win-mote"
          :style="{ left: `${mote.x0.toFixed(2)}%`, top: `${mote.y0.toFixed(2)}%`, width: `${mote.size}px`, height: `${mote.size}px`, '--mote-dx': `${mote.dx}px`, '--mote-dy': `${mote.dy}px`, '--mote-delay': `${mote.delayMs}ms` }"
        />

        <div
          v-for="flight in activeFlights" :key="`fl-${flight.id}`" class="ky-flying-actor"
          :class="flight.stone === 1 ? 'is-black' : 'is-white'" data-testid="ky-ban-flying-stone"
          :style="{ left: `${flight.toX.toFixed(2)}%`, top: `${flight.toY.toFixed(2)}%`, '--fly-dx': `${flight.dxPct}%`, '--fly-dy': `${flight.dyPct}%`, '--flip-dir': flight.stone === 1 ? '360deg' : '-360deg' }"
        >
          <div class="ky-flying-mover">
            <span class="ky-flying-shadow" />
            <div class="ky-flying-3d"><span class="ky-flying-disc" :class="flight.stone === 1 ? 'ky-stone--black' : 'ky-stone--white'" /></div>
          </div>
        </div>
      </div>
    </div>
    <slot name="overlay" />
  </div>
</template>

<style src="./kyBanGomokuFx.css"></style>
<style scoped>
.ky-arena-shell {
  position: relative;
  width: 100%;
  height: 100%;
  max-height: 100%;
  max-width: 100%;
  border-radius: 6px;
  background: #ece2c9;
  overflow: hidden;
  isolation: isolate;
  box-shadow: 0 10px 28px rgba(42, 26, 10, 0.34);
}
.ky-table-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; user-select: none; z-index: 0; }
.ky-arena-frame { position: absolute; inset: 0; z-index: 10; pointer-events: none; box-sizing: border-box; border: 12px solid transparent; border-image-source: var(--ky-stage-frame); border-image-slice: 160; border-image-width: 12px; border-image-repeat: stretch; }
.ky-bowl { position: absolute; z-index: 1; width: 11.4%; aspect-ratio: 1; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; opacity: 0; transition: opacity 260ms ease, transform 260ms ease; }
.ky-bowl--black { left: 7.8%; top: 50%; border: 1.5px solid rgba(180, 136, 56, 0.75); box-shadow: 0 0 18px 4px rgba(42, 30, 16, 0.45), inset 0 0 12px rgba(218, 175, 86, 0.55); }
.ky-bowl--white { left: 92.2%; top: 50%; border: 1.5px solid rgba(180, 136, 56, 0.75); box-shadow: 0 0 18px 4px rgba(180, 136, 56, 0.45), inset 0 0 12px rgba(255, 244, 214, 0.65); }
.ky-bowl.is-active-turn { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
.ky-stage {
  position: absolute; top: 0; bottom: 0; left: 0; right: 0; margin: auto; height: 89.5%; max-width: 89.5%; width: auto; aspect-ratio: 1;
  z-index: 2; perspective: 760px;
  background: linear-gradient(155deg, rgba(244, 230, 198, 0.95), rgba(229, 206, 158, 0.97));
  box-shadow: 0 6px 20px rgba(42, 26, 10, 0.32), 0 0 0 2px rgba(72, 48, 22, 0.76);
}
.ky-board-grid { position: relative; z-index: 1; display: grid; width: 100%; height: 100%; background: transparent; border: 1px solid rgba(45, 32, 18, 0.68); contain: style; }
.ky-cell { position: relative; display: grid; place-items: center; min-width: 0; min-height: 0; width: 100%; height: 100%; border: 0.5px solid rgba(52, 37, 20, 0.46); border-radius: 0; padding: 0; margin: 0; background: transparent; cursor: pointer; touch-action: manipulation; }
.ky-cell[aria-disabled='true'] { cursor: default; }
.ky-cell:hover:not([aria-disabled='true']) { background: rgba(196, 154, 76, 0.24); }
.ky-cell:focus-visible { outline: 2px solid #8f2418; outline-offset: -2px; z-index: 2; }
.ky-cell.is-star::before { content: ''; position: absolute; width: 5px; height: 5px; border-radius: 50%; background: #2b1d10; pointer-events: none; }
.ky-cell.last-move { box-shadow: inset 0 0 0 1.5px #9e2218; }
.ky-stone { position: relative; z-index: 3; width: 78%; height: 78%; aspect-ratio: 1; border-radius: 50%; box-shadow: 1px 2px 4px rgba(0, 0, 0, 0.58); }
.ky-stone.is-awaiting-drop { opacity: 0; pointer-events: none; }
.ky-stone--black { background: radial-gradient(circle at 32% 28%, #5e6266 0%, #1f2022 44%, #09090a 82%); border: 1px solid rgba(255, 255, 255, 0.18); }
.ky-stone--white { background: radial-gradient(circle at 32% 28%, #ffffff 0%, #f3efe4 58%, #c7bea8 94%); border: 1px solid rgba(72, 56, 34, 0.45); }
.ky-stone__last-marker { position: absolute; inset: 28%; border-radius: 50%; border: 1.5px solid #9e2218; pointer-events: none; }
.ky-fx-layer { position: absolute; inset: 0; z-index: 6; pointer-events: none; overflow: visible; }
.ky-stone-impact { position: absolute; width: 0; height: 0; pointer-events: none; z-index: 6; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
