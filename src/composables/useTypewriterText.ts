// Smooth character-by-character typewriter text reveal composable with click-to-finish and reduced-motion support.
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

export interface UseTypewriterOptions {
  readonly charsPerSec?: number
}

export function useTypewriterText(
  sourceText: Ref<string>,
  options?: UseTypewriterOptions,
) {
  const charsPerSec = Math.max(12, options?.charsPerSec ?? 52)
  const revealedCount = ref(0)
  let timerId: ReturnType<typeof setInterval> | null = null

  function stopTimer(): void {
    if (timerId !== null) {
      clearInterval(timerId)
      timerId = null
    }
  }

  function prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function finishNow(): void {
    stopTimer()
    revealedCount.value = sourceText.value.length
  }

  function restart(text: string): void {
    stopTimer()
    if (!text || prefersReducedMotion()) {
      revealedCount.value = text.length
      return
    }
    revealedCount.value = Math.min(text.length, 1)
    const intervalMs = Math.max(14, Math.round(1000 / charsPerSec))
    timerId = setInterval(() => {
      if (revealedCount.value >= sourceText.value.length) {
        stopTimer()
        return
      }
      revealedCount.value = Math.min(sourceText.value.length, revealedCount.value + 1)
    }, intervalMs)
  }

  watch(
    sourceText,
    (next) => {
      restart(next)
    },
    { immediate: true },
  )

  onBeforeUnmount(stopTimer)

  const displayedText = computed(() => sourceText.value.slice(0, revealedCount.value))
  const isTyping = computed(() => revealedCount.value < sourceText.value.length)

  return {
    displayedText,
    isTyping,
    finishNow,
  }
}
