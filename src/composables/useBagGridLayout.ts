// Responsive bag grid measurement composable backed by ResizeObserver and pure calculateBagGridLayout.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  BAG_GRID_GAP,
  BAG_GRID_TARGET_SLOT_SIZE,
  calculateBagGridLayout,
  type BagGridLayout,
} from '@/core/equipment/bagGridLayout'

export interface UseBagGridLayoutOptions {
  readonly defaultColumns?: number
  readonly defaultRows?: number
}

export function useBagGridLayout(options: UseBagGridLayoutOptions = {}) {
  const defaultColumns = options.defaultColumns ?? 14
  const defaultRows = options.defaultRows ?? 5

  const gridRef = ref<HTMLElement | null>(null)
  const layout = ref<BagGridLayout>({
    columns: defaultColumns,
    rows: defaultRows,
    slotSize: BAG_GRID_TARGET_SLOT_SIZE,
    gap: BAG_GRID_GAP,
  })

  let observer: ResizeObserver | null = null

  function measureRect(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
    const next = calculateBagGridLayout(width, height)
    if (
      next.columns !== layout.value.columns ||
      next.rows !== layout.value.rows ||
      next.slotSize !== layout.value.slotSize ||
      next.gap !== layout.value.gap
    ) {
      layout.value = next
    }
  }

  const stopWatch = watch(
    gridRef,
    (el) => {
      observer?.disconnect()
      observer = null
      if (!el) return

      // Measure unscaled CSS layout dimensions so CSS transform scaling on SceneDesignCanvas never inflates columns.
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        measureRect(el.clientWidth, el.clientHeight)
      } else {
        const rect = el.getBoundingClientRect()
        measureRect(rect.width, rect.height)
      }

      if (typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (!entry) return
        measureRect(entry.contentRect.width, entry.contentRect.height)
      })
      observer.observe(el)
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    stopWatch()
    observer?.disconnect()
    observer = null
  })

  const pageSize = computed(() => layout.value.columns * layout.value.rows)
  const gridStyle = computed(() => ({
    '--grid-columns': String(layout.value.columns),
    '--grid-gap': `${layout.value.gap}px`,
  }))

  return { gridRef, layout, pageSize, gridStyle }
}
