<script setup lang="ts">
// Bespoke Song-Ming carved celadon-stone 3x3 Lo Shu (Lac Thu) Magic Square puzzle modal for Ky Ngo #7A.
// Zero auto-solve hints, zero live line-sum spoilers, countdown timer (default 120s), strict 1 submit.

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import {
  isCompleteLacThuGrid,
  LAC_THU_GRID_SIZE,
  validateLacThuGrid,
} from '@/core/ky-ngo/LacThuPuzzleValidator'

export interface LacThuPuzzleCompletionPayload {
  readonly passed: boolean
  readonly reason: 'solved' | 'wrong_solution' | 'timeout' | 'aborted'
  readonly grid: readonly (number | null)[]
}

const props = withDefaults(
  defineProps<{
    readonly timeLimitSec?: number
  }>(),
  {
    timeLimitSec: 120,
  },
)

const emit = defineEmits<{
  (e: 'complete', payload: LacThuPuzzleCompletionPayload): void
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const TILE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const

const grid = ref<(number | null)[]>(Array.from({ length: LAC_THU_GRID_SIZE }, () => null))
const selectedSlotIndex = ref<number | null>(0)
const selectedTrayTile = ref<number | null>(null)
const remainingSec = ref<number>(Math.max(5, Math.floor(props.timeLimitSec)))
const submitted = ref(false)
let timerHandle: ReturnType<typeof setInterval> | null = null

const placedSet = computed(() => {
  const s = new Set<number>()
  for (const val of grid.value) {
    if (typeof val === 'number') s.add(val)
  }
  return s
})

const isGridComplete = computed(() => isCompleteLacThuGrid(grid.value))

const formattedTimer = computed(() => {
  const sec = Math.max(0, remainingSec.value)
  const mins = Math.floor(sec / 60)
  const rem = sec % 60
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`
})

function stopTimer(): void {
  if (timerHandle !== null) {
    clearInterval(timerHandle)
    timerHandle = null
  }
}

function finishOnce(
  passed: boolean,
  reason: LacThuPuzzleCompletionPayload['reason'],
): void {
  if (submitted.value) return
  submitted.value = true
  stopTimer()
  emit('complete', {
    passed,
    reason,
    grid: [...grid.value],
  })
}

function placeNumberAtSlot(slotIdx: number, num: number): void {
  if (submitted.value || slotIdx < 0 || slotIdx >= LAC_THU_GRID_SIZE) return
  const next = [...grid.value]
  const existingIdx = next.indexOf(num)
  if (existingIdx >= 0 && existingIdx !== slotIdx) {
    next[existingIdx] = next[slotIdx] ?? null
  }
  next[slotIdx] = num
  grid.value = next
  selectedTrayTile.value = null
  const nextEmpty = next.findIndex((cell) => cell === null)
  selectedSlotIndex.value = nextEmpty >= 0 ? nextEmpty : null
}

function handleCellClick(slotIdx: number): void {
  if (submitted.value) return
  if (selectedTrayTile.value !== null) {
    placeNumberAtSlot(slotIdx, selectedTrayTile.value)
    return
  }
  if (selectedSlotIndex.value === slotIdx) {
    if (grid.value[slotIdx] !== null) {
      const next = [...grid.value]
      next[slotIdx] = null
      grid.value = next
    }
    return
  }
  if (selectedSlotIndex.value !== null) {
    const a = grid.value[selectedSlotIndex.value]
    if (a !== null && a !== undefined) {
      const next = [...grid.value]
      next[selectedSlotIndex.value] = grid.value[slotIdx] ?? null
      next[slotIdx] = a
      grid.value = next
      selectedSlotIndex.value = null
      return
    }
  }
  selectedSlotIndex.value = slotIdx
}

function handleTrayClick(num: number): void {
  if (submitted.value) return
  if (selectedSlotIndex.value !== null) {
    placeNumberAtSlot(selectedSlotIndex.value, num)
    return
  }
  selectedTrayTile.value = selectedTrayTile.value === num ? null : num
}

function handleClearAll(): void {
  if (submitted.value) return
  grid.value = Array.from({ length: LAC_THU_GRID_SIZE }, () => null)
  selectedTrayTile.value = null
  selectedSlotIndex.value = 0
}

function handleSubmit(): void {
  if (submitted.value || !isGridComplete.value) return
  const res = validateLacThuGrid(grid.value)
  finishOnce(res.ok, res.ok ? 'solved' : 'wrong_solution')
}

function handleLeave(): void {
  finishOnce(false, 'aborted')
}

function handleKeydown(event: KeyboardEvent): void {
  if (submitted.value) return
  if (event.code === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    handleLeave()
    return
  }
  if (event.code === 'Enter' && isGridComplete.value) {
    const activeTestId = (event.target as HTMLElement | null)?.getAttribute?.('data-testid')
    if (activeTestId === 'btn-lac-thu-clear' || activeTestId === 'btn-lac-thu-leave') return
    event.preventDefault()
    handleSubmit()
    return
  }
  const digit = Number(event.key)
  if (Number.isInteger(digit) && digit >= 1 && digit <= 9) {
    event.preventDefault()
    const target = selectedSlotIndex.value ?? grid.value.findIndex((c) => c === null)
    if (target >= 0) placeNumberAtSlot(target, digit)
    return
  }
  if ((event.code === 'Backspace' || event.code === 'Delete') && selectedSlotIndex.value !== null) {
    event.preventDefault()
    const next = [...grid.value]
    next[selectedSlotIndex.value] = null
    grid.value = next
    return
  }
  const cur = selectedSlotIndex.value ?? 0
  if (event.code === 'ArrowRight') {
    event.preventDefault()
    selectedSlotIndex.value = (cur + 1) % LAC_THU_GRID_SIZE
  } else if (event.code === 'ArrowLeft') {
    event.preventDefault()
    selectedSlotIndex.value = (cur + LAC_THU_GRID_SIZE - 1) % LAC_THU_GRID_SIZE
  } else if (event.code === 'ArrowDown') {
    event.preventDefault()
    selectedSlotIndex.value = (cur + 3) % LAC_THU_GRID_SIZE
  } else if (event.code === 'ArrowUp') {
    event.preventDefault()
    selectedSlotIndex.value = (cur + LAC_THU_GRID_SIZE - 3) % LAC_THU_GRID_SIZE
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  timerHandle = setInterval(() => {
    if (submitted.value) return
    remainingSec.value = Math.max(0, remainingSec.value - 1)
    if (remainingSec.value <= 0) {
      finishOnce(false, 'timeout')
    }
  }, 1000)
})

onBeforeUnmount(() => {
  stopTimer()
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <WuxiaMinigameShell variant="obsidian" backdrop-mode="standalone" layout="split" :badge="tr('kyNgo.worldBadge')" :title="tr('kyNgo.lacThu.title')" :aria-label="tr('kyNgo.lacThu.title')" test-id="lac-thu-puzzle-modal">
    <template #actions>
      <div class="lac-thu-timer" :class="{ 'is-urgent': remainingSec <= 20 }" data-testid="lac-thu-timer">{{ formattedTimer }}</div>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-lac-thu-leave" @click="handleLeave">{{ tr('kyNgo.lacThu.leaveBtn') }}</WuxiaActionButton>
    </template>
    <div class="lac-thu-stage-main">
      <p class="lac-thu-subtitle">{{ tr('kyNgo.lacThu.inscription') }}</p>
      <div class="lac-thu-board-wrap">
        <div class="lac-thu-grid" role="grid" :aria-label="tr('kyNgo.lacThu.gridAria')">
          <button v-for="(cellVal, idx) in grid" :key="idx" type="button" class="lac-thu-cell" :class="{ 'is-selected': selectedSlotIndex === idx, 'is-filled': cellVal !== null }" :disabled="submitted" :data-testid="`lac-thu-cell-${idx}`" @click="handleCellClick(idx)">
            <span v-if="cellVal !== null" class="lac-thu-cell__num">{{ cellVal }}</span>
            <span v-else class="lac-thu-cell__empty">.</span>
          </button>
        </div>
      </div>
    </div>
    <template #sidebar>
      <div class="lac-thu-tray-col">
        <p class="lac-thu-rule-note">{{ tr('kyNgo.lacThu.steleHint') }}</p>
        <div class="lac-thu-tray" data-testid="lac-thu-tile-tray">
          <button v-for="num in TILE_NUMBERS" :key="num" type="button" class="lac-thu-tile" :class="{ 'is-used': placedSet.has(num), 'is-picked': selectedTrayTile === num }" :disabled="submitted" :data-testid="`lac-thu-tile-${num}`" @click="handleTrayClick(num)">{{ num }}</button>
        </div>
        <p class="lac-thu-warning">{{ tr('kyNgo.lacThu.singleSubmitWarn') }}</p>
      </div>
    </template>
    <template #footer>
      <WuxiaActionButton :filter-art="false" :gold="false" :disabled="submitted" data-testid="btn-lac-thu-clear" @click="handleClearAll">{{ tr('kyNgo.lacThu.clearBtn') }}</WuxiaActionButton>
      <WuxiaActionButton :filter-art="false" :gold="true" :disabled="submitted || !isGridComplete" data-testid="btn-lac-thu-submit" @click="handleSubmit">{{ tr('kyNgo.lacThu.submitBtn') }}</WuxiaActionButton>
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.lac-thu-timer { padding: 4px 12px; border-radius: 4px; border: 1px solid rgba(207, 158, 66, 0.62); background: rgba(16, 22, 24, 0.9); color: #f6df9e; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.lac-thu-timer.is-urgent { border-color: #d65a47; color: #ffaaa0; background: rgba(86, 24, 18, 0.68); }
.lac-thu-stage-main { flex: 1 1 0; min-height: 0; width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 8px 14px; border-radius: 7px; border: 1.5px solid rgba(207, 158, 66, 0.38); background: radial-gradient(circle at 50% 45%, rgba(28, 42, 38, 0.76), rgba(10, 14, 15, 0.94)); box-sizing: border-box; }
.lac-thu-subtitle { margin: 0; font-size: 12.5px; line-height: 1.35; color: #c8d8cf; text-align: center; flex-shrink: 0; }
.lac-thu-board-wrap { width: min(438px, 100%); height: min(438px, 100%); max-height: calc(100% - 26px); aspect-ratio: 1; padding: 12px; border-radius: 8px; background: linear-gradient(145deg, #212f2b, #121b18); border: 2px solid rgba(207, 158, 66, 0.58); box-shadow: inset 0 4px 18px rgba(0, 0, 0, 0.68); box-sizing: border-box; }
.lac-thu-grid { width: 100%; height: 100%; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: 12px; }
.lac-thu-cell { border-radius: 7px; border: 1.5px solid rgba(154, 194, 180, 0.38); background: linear-gradient(160deg, rgba(40, 58, 53, 0.94), rgba(22, 34, 31, 0.97)); color: #f6e7bd; font-family: var(--hk-font-display, serif); font-size: 36px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.5); transition: border-color 0.14s ease, transform 0.1s ease; }
.lac-thu-cell:hover:not(:disabled) { border-color: #e4b65a; transform: translateY(-1px); }
.lac-thu-cell.is-selected { border-color: #f6df9e; box-shadow: 0 0 0 2px rgba(246, 223, 158, 0.35), inset 0 0 12px rgba(126, 227, 184, 0.24); }
.lac-thu-cell.is-filled { background: linear-gradient(155deg, rgba(58, 88, 78, 0.95), rgba(32, 50, 44, 0.98)); border-color: rgba(215, 168, 82, 0.78); }
.lac-thu-cell__empty { font-size: 24px; color: rgba(164, 194, 184, 0.35); }
.lac-thu-tray-col { display: flex; flex-direction: column; justify-content: space-between; gap: 12px; height: 100%; padding: 14px; border-radius: 7px; border: 1px solid rgba(207, 158, 66, 0.36); background: rgba(16, 22, 24, 0.76); box-sizing: border-box; }
.lac-thu-rule-note { margin: 0; font-size: 12.5px; line-height: 1.5; color: #dcd4be; }
.lac-thu-tray { flex: 1 1 auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(60px, 1fr)); gap: 10px; align-content: stretch; }
.lac-thu-tile { height: 100%; min-height: 60px; border-radius: 6px; border: 1.5px solid rgba(207, 158, 66, 0.64); background: linear-gradient(180deg, rgba(46, 62, 56, 0.94), rgba(24, 34, 31, 0.97)); color: #f7e6b8; font-family: var(--hk-font-display, serif); font-size: 24px; font-weight: 700; cursor: pointer; transition: border-color 0.14s ease, opacity 0.14s ease, transform 0.1s ease; }
.lac-thu-tile:hover:not(:disabled) { border-color: #f6df9e; transform: translateY(-1px); }
.lac-thu-tile.is-picked { border-color: #7ee3b8; background: rgba(38, 94, 78, 0.94); color: #ffffff; }
.lac-thu-tile.is-used { opacity: 0.42; border-style: dashed; }
.lac-thu-warning { margin: 0; padding: 9px 11px; border-radius: 6px; background: rgba(138, 44, 32, 0.26); border: 1px solid rgba(214, 96, 78, 0.44); color: #f4c2b8; font-size: 11.5px; line-height: 1.45; }
</style>
