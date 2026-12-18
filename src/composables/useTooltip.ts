// Shared floating tooltip reactive state for common UI slots, badges, and stats (Owner 19).

import { readonly, ref, shallowRef } from 'vue'

export interface WuxiaTooltipResourceRow {
  readonly label: string
  readonly have: number
  readonly need: number
  readonly iconUrl?: string
  readonly met?: boolean
}

export interface WuxiaTooltipLine {
  readonly text: string
  readonly literal?: boolean
}

export interface WuxiaTooltipPayload {
  readonly title: string
  readonly description?: string
  readonly descriptionLines?: readonly WuxiaTooltipLine[]
  readonly badge?: string
  readonly rarityColor?: string
  readonly resourcesTitle?: string
  readonly resources?: readonly WuxiaTooltipResourceRow[]
  readonly maxWidthPx?: number
}

export interface WuxiaTooltipAnchorRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

const activeContent = ref<WuxiaTooltipPayload | null>(null)
const activeReference = shallowRef<HTMLElement | null>(null)
const anchorRect = ref<WuxiaTooltipAnchorRect | null>(null)

export function useTooltip() {
  function showTooltip(targetEl: HTMLElement | null | undefined, payload: WuxiaTooltipPayload): void {
    activeContent.value = payload
    activeReference.value = targetEl ?? null
    if (targetEl && typeof targetEl.getBoundingClientRect === 'function') {
      const r = targetEl.getBoundingClientRect()
      anchorRect.value = { left: r.left, top: r.top, width: r.width, height: r.height }
      return
    }
    anchorRect.value = null
  }

  function hideTooltip(): void {
    activeContent.value = null
    activeReference.value = null
    anchorRect.value = null
  }

  return {
    content: readonly(activeContent),
    reference: activeReference,
    anchorRect: readonly(anchorRect),
    showTooltip,
    hideTooltip,
  }
}
