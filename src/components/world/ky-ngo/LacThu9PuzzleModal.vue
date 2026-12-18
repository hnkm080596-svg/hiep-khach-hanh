<script setup lang="ts">
// Bespoke Song-Ming carved celadon-stone 3x3 Lo Shu (Lac Thu) Magic Square puzzle modal for Ky Ngo #7A.
// Zero auto-solve hints, zero live line-sum spoilers, countdown timer (default 120s), strict 1 submit.

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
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
  <div
    class="lac-thu-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="tr('kyNgo.lacThu.title')"
    data-testid="lac-thu-puzzle-modal"
    @click.self="handleLeave"
  >
    <section class="lac-thu-stele">
      <header class="lac-thu-head">
        <div>
          <span class="lac-thu-badge">{{ tr('kyNgo.worldBadge') }}</span>
          <h2 class="lac-thu-title">{{ tr('kyNgo.lacThu.title') }}</h2>
          <p class="lac-thu-subtitle">{{ tr('kyNgo.lacThu.inscription') }}</p>
        </div>
        <div class="lac-thu-meta">
          <div
            class="lac-thu-timer"
            :class="{ 'is-urgent': remainingSec <= 20 }"
            data-testid="lac-thu-timer"
          >
            {{ formattedTimer }}
          </div>
          <WuxiaButton
            variant="secondary"
            size="sm"
            data-testid="btn-lac-thu-leave"
            @click="handleLeave"
          >
            {{ tr('kyNgo.lacThu.leaveBtn') }}
          </WuxiaButton>
        </div>
      </header>

      <div class="lac-thu-workspace">
        <div class="lac-thu-board-wrap">
          <div class="lac-thu-grid" role="grid" :aria-label="tr('kyNgo.lacThu.gridAria')">
            <button
              v-for="(cellVal, idx) in grid"
              :key="idx"
              type="button"
              class="lac-thu-cell"
              :class="{
                'is-selected': selectedSlotIndex === idx,
                'is-filled': cellVal !== null,
              }"
              :disabled="submitted"
              :data-testid="`lac-thu-cell-${idx}`"
              @click="handleCellClick(idx)"
            >
              <span v-if="cellVal !== null" class="lac-thu-cell__num">{{ cellVal }}</span>
              <span v-else class="lac-thu-cell__empty">.</span>
            </button>
          </div>
        </div>

        <div class="lac-thu-tray-col">
          <p class="lac-thu-rule-note">{{ tr('kyNgo.lacThu.steleHint') }}</p>
          <div class="lac-thu-tray" data-testid="lac-thu-tile-tray">
            <button
              v-for="num in TILE_NUMBERS"
              :key="num"
              type="button"
              class="lac-thu-tile"
              :class="{
                'is-used': placedSet.has(num),
                'is-picked': selectedTrayTile === num,
              }"
              :disabled="submitted"
              :data-testid="`lac-thu-tile-${num}`"
              @click="handleTrayClick(num)"
            >
              {{ num }}
            </button>
          </div>
          <p class="lac-thu-warning">{{ tr('kyNgo.lacThu.singleSubmitWarn') }}</p>
        </div>
      </div>

      <footer class="lac-thu-foot">
        <WuxiaButton
          variant="secondary"
          size="sm"
          :disabled="submitted"
          data-testid="btn-lac-thu-clear"
          @click="handleClearAll"
        >
          {{ tr('kyNgo.lacThu.clearBtn') }}
        </WuxiaButton>
        <WuxiaActionButton
          :gold="true"
          :disabled="submitted || !isGridComplete"
          data-testid="btn-lac-thu-submit"
          @click="handleSubmit"
        >
          {{ tr('kyNgo.lacThu.submitBtn') }}
        </WuxiaActionButton>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.lac-thu-backdrop {
  position: absolute;
  inset: 0;
  z-index: 46;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: radial-gradient(circle at 50% 45%, rgba(16, 28, 26, 0.52), rgba(7, 11, 10, 0.84));
}

.lac-thu-stele {
  width: min(650px, calc(100vw - 32px));
  border-radius: 12px;
  background: linear-gradient(175deg, rgba(28, 41, 38, 0.98) 0%, rgba(18, 27, 25, 0.99) 100%);
  border: 2px solid #b89855;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.72), inset 0 0 0 2px rgba(102, 166, 146, 0.24);
  color: #e9e4d3;
  font-family: var(--hk-font-ui);
  overflow: hidden;
}

.lac-thu-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 15px 18px 12px;
  border-bottom: 1px solid rgba(184, 152, 85, 0.34);
  background: linear-gradient(90deg, rgba(44, 77, 68, 0.32), rgba(184, 152, 85, 0.1));
}

.lac-thu-badge {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(84, 158, 136, 0.2);
  border: 1px solid rgba(126, 212, 186, 0.45);
  color: #a8f0cf;
  font-size: 11px;
  font-weight: 700;
  margin-bottom: 4px;
}

.lac-thu-title {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  color: #f4dfab;
}

.lac-thu-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: #c2d2ca;
}

.lac-thu-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  flex-shrink: 0;
}

.lac-thu-timer {
  padding: 4px 12px;
  border-radius: 999px;
  border: 1px solid rgba(184, 152, 85, 0.58);
  background: rgba(14, 22, 20, 0.84);
  color: #f5de9a;
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.lac-thu-timer.is-urgent {
  border-color: #d65a47;
  color: #ffaaa0;
  background: rgba(86, 24, 18, 0.65);
}

.lac-thu-workspace {
  display: grid;
  grid-template-columns: 276px minmax(0, 1fr);
  gap: 18px;
  padding: 18px;
  align-items: center;
}

.lac-thu-board-wrap {
  padding: 12px;
  border-radius: 10px;
  background: linear-gradient(145deg, #2b3c37, #1b2824);
  border: 2px solid rgba(154, 186, 174, 0.36);
  box-shadow: inset 0 4px 16px rgba(0, 0, 0, 0.55);
}

.lac-thu-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.lac-thu-cell {
  aspect-ratio: 1;
  border-radius: 8px;
  border: 2px solid rgba(140, 178, 166, 0.34);
  background: linear-gradient(160deg, rgba(46, 64, 59, 0.92), rgba(29, 43, 39, 0.95));
  color: #f6e7bd;
  font-family: var(--hk-font-display, serif);
  font-size: 28px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.45);
  transition: border-color 0.14s ease, transform 0.1s ease, background 0.14s ease;
}

.lac-thu-cell:hover:not(:disabled) {
  border-color: #dfbc72;
  transform: translateY(-1px);
}

.lac-thu-cell.is-selected {
  border-color: #f3cf7a;
  box-shadow: 0 0 0 2px rgba(243, 207, 122, 0.35), inset 0 0 12px rgba(126, 224, 196, 0.2);
}

.lac-thu-cell.is-filled {
  background: linear-gradient(155deg, rgba(64, 94, 84, 0.95), rgba(37, 57, 51, 0.98));
  border-color: rgba(196, 165, 96, 0.72);
}

.lac-thu-cell__empty {
  font-size: 22px;
  color: rgba(164, 194, 184, 0.35);
}

.lac-thu-tray-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lac-thu-rule-note {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.5;
  color: #d7e2db;
}

.lac-thu-tray {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.lac-thu-tile {
  height: 46px;
  border-radius: 7px;
  border: 1.5px solid rgba(184, 152, 85, 0.62);
  background: linear-gradient(180deg, rgba(60, 76, 68, 0.92), rgba(36, 48, 43, 0.96));
  color: #f7e6b8;
  font-family: var(--hk-font-display, serif);
  font-size: 20px;
  font-weight: 800;
  cursor: pointer;
  transition: border-color 0.14s ease, opacity 0.14s ease, transform 0.1s ease;
}

.lac-thu-tile:hover:not(:disabled) {
  border-color: #f5d27a;
  transform: translateY(-1px);
}

.lac-thu-tile.is-picked {
  border-color: #7ee8c8;
  background: rgba(48, 108, 92, 0.9);
  color: #ffffff;
}

.lac-thu-tile.is-used {
  opacity: 0.45;
  border-style: dashed;
}

.lac-thu-warning {
  margin: 0;
  padding: 7px 10px;
  border-radius: 6px;
  background: rgba(145, 52, 38, 0.2);
  border: 1px solid rgba(208, 98, 82, 0.36);
  color: #f1bbb2;
  font-size: 12px;
  line-height: 1.4;
}

.lac-thu-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px 15px;
  border-top: 1px solid rgba(184, 152, 85, 0.28);
  background: rgba(14, 21, 19, 0.72);
}

@media (max-width: 620px) {
  .lac-thu-workspace {
    grid-template-columns: 1fr;
  }
}
</style>
