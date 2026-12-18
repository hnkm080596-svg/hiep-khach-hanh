// Accessible dialog focus containment (focus-on-open, Tab trap, Escape dismiss, trigger restore).

import { nextTick, onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from 'vue'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

const activeDialogStack: Array<() => HTMLElement | null> = []

function removeDialogFromStack(getter: () => HTMLElement | null): void {
  const index = activeDialogStack.lastIndexOf(getter)
  if (index >= 0) activeDialogStack.splice(index, 1)
}

function isTopmostActiveDialog(getter: () => HTMLElement | null): boolean {
  for (let i = activeDialogStack.length - 1; i >= 0; i -= 1) {
    const candidate = activeDialogStack[i]!()
    if (candidate && document.contains(candidate)) {
      return activeDialogStack[i] === getter
    }
  }
  return true
}

function cycleDialogTabFocus(
  card: HTMLElement | null,
  list: readonly HTMLElement[],
  shiftKey: boolean,
): void {
  if (list.length === 0) return
  if (list.length === 1) {
    list[0]!.focus()
    return
  }
  const first = list[0]!
  const last = list[list.length - 1]!
  const active = document.activeElement
  if (shiftKey) {
    const idx = Math.max(0, list.indexOf(active as HTMLElement) - 1)
    ;(active === first || active === card || !card?.contains(active) ? last : list[idx]!).focus()
    return
  }
  const idx = Math.min(list.length - 1, list.indexOf(active as HTMLElement) + 1)
  ;(active === last || !card?.contains(active) ? first : list[idx]!).focus()
}

export function useDialogFocus(
  cardRef: MaybeRefOrGetter<HTMLElement | null>,
  open: MaybeRefOrGetter<boolean>,
  options: {
    readonly onEscape: () => void
    readonly initialFocus?: 'first' | 'container' | (() => HTMLElement | null)
  },
): void {
  let lastTrigger: HTMLElement | null = null
  let keydownHandler: ((event: KeyboardEvent) => void) | null = null
  let mousedownHandler: ((event: MouseEvent) => void) | null = null
  let disposed = false
  const cardGetter = () => toValue(cardRef)

  function focusables(): HTMLElement[] {
    const el = toValue(cardRef)
    return el ? Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)) : []
  }

  function detachListeners(): void {
    if (keydownHandler) toValue(cardRef)?.removeEventListener('keydown', keydownHandler)
    keydownHandler = null
    if (mousedownHandler) document.removeEventListener('mousedown', mousedownHandler)
    mousedownHandler = null
  }

  function attachListeners(): void {
    keydownHandler = (event: KeyboardEvent) => {
      if (!isTopmostActiveDialog(cardGetter)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        options.onEscape()
        return
      }
      if (event.key !== 'Tab') return
      event.preventDefault()
      event.stopPropagation()
      cycleDialogTabFocus(toValue(cardRef), focusables(), event.shiftKey)
    }
    toValue(cardRef)?.addEventListener('keydown', keydownHandler)

    mousedownHandler = (event: MouseEvent) => {
      if (!isTopmostActiveDialog(cardGetter)) return
      const card = toValue(cardRef)
      const target = event.target
      if (!card || !(target instanceof Node) || card.contains(target)) return
      if (target instanceof Element && (target.closest(EDITABLE_SELECTOR) || target.closest('[role="dialog"]'))) {
        return
      }
      event.preventDefault()
    }
    document.addEventListener('mousedown', mousedownHandler)
  }

  const stopWatch = watch(
    () => toValue(open),
    async (isOpen) => {
      if (isOpen) {
        removeDialogFromStack(cardGetter)
        activeDialogStack.push(cardGetter)
        const activeElement = document.activeElement
        const activeInCard = activeElement instanceof HTMLElement && toValue(cardRef)?.contains(activeElement) === true
        if (lastTrigger === null || !activeInCard) {
          lastTrigger = activeElement instanceof HTMLElement ? activeElement : null
        }
        await nextTick()
        if (disposed || !toValue(open)) return
        const mode = options.initialFocus ?? 'first'
        const initialEl =
          typeof mode === 'function'
            ? mode()
            : mode === 'container'
              ? toValue(cardRef)
              : focusables()[0]
        ;(initialEl ?? toValue(cardRef))?.focus()
        attachListeners()
      } else {
        removeDialogFromStack(cardGetter)
        detachListeners()
        if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus()
        lastTrigger = null
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    disposed = true
    removeDialogFromStack(cardGetter)
    stopWatch()
    detachListeners()
    if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus()
  })
}
