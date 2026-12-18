// Shared delayed HP hit-ghost flash, heavy-hit micro-shake, and cubic drain animation for HUD bars.
import { onBeforeUnmount, reactive, watch } from 'vue'

export interface HpHitGhostState {
  active: boolean
  ghostPct: number
  fromPct: number
  isFlash: boolean
  isDraining: boolean
  isHeavyShake: boolean
  startedAtMs: number
}

const HEAVY_HIT_DROP_PCT = 8

export function useHpHitGhost(
  getHpPct: () => number,
  getTargetId?: () => string | null,
): HpHitGhostState {
  const initialPct = getHpPct()
  const state = reactive<HpHitGhostState>({
    active: false,
    ghostPct: initialPct,
    fromPct: initialPct,
    isFlash: false,
    isDraining: false,
    isHeavyShake: false,
    startedAtMs: 0,
  })

  let lastTargetId = getTargetId ? getTargetId() : null
  let prevHpPct = initialPct
  let rafId: number | null = null

  function stepHitAnim(nowMs: number): void {
    if (!state.active) {
      rafId = null
      return
    }
    if (state.startedAtMs < 0) state.startedAtMs = nowMs
    const elapsedSec = Math.max(0, (nowMs - state.startedAtMs) / 1000)
    const cur = getHpPct()
    state.isFlash = elapsedSec < 0.09
    state.isHeavyShake = state.isHeavyShake && elapsedSec < 0.16
    state.isDraining = elapsedSec >= 0.24
    if (elapsedSec >= 0.68) {
      state.active = false
      state.ghostPct = cur
      state.isFlash = false
      state.isHeavyShake = false
      state.isDraining = false
      rafId = null
      return
    }
    if (elapsedSec >= 0.24) {
      const t01 = Math.min(1, (elapsedSec - 0.24) / 0.44)
      const eased = 1 - (1 - t01) ** 3
      state.ghostPct = Math.max(cur, state.fromPct + (cur - state.fromPct) * eased)
    }
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(stepHitAnim)
    }
  }

  watch(
    () => [getTargetId ? getTargetId() : null, getHpPct()] as const,
    ([nextId, nextPct]) => {
      if (getTargetId && nextId !== lastTargetId) {
        lastTargetId = nextId
        prevHpPct = nextPct
        state.active = false
        state.fromPct = nextPct
        state.ghostPct = nextPct
        state.isFlash = false
        state.isHeavyShake = false
        state.isDraining = false
        return
      }
      if (nextPct < prevHpPct) {
        const dropPct = prevHpPct - nextPct
        state.fromPct = state.active ? Math.max(state.ghostPct, prevHpPct) : prevHpPct
        state.ghostPct = state.fromPct
        state.startedAtMs = -1
        state.isFlash = true
        state.isHeavyShake = dropPct >= HEAVY_HIT_DROP_PCT
        state.isDraining = false
        state.active = true
        if (rafId === null && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          rafId = window.requestAnimationFrame(stepHitAnim)
        }
      } else if (nextPct > prevHpPct) {
        state.ghostPct = nextPct
        state.fromPct = nextPct
        state.isHeavyShake = false
        state.active = false
      }
      prevHpPct = nextPct
    },
  )

  onBeforeUnmount(() => {
    if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId)
      rafId = null
    }
  })

  return state
}
