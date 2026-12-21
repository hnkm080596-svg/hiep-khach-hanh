<script setup lang="ts">
// Floating confirmation popover for buying +1 Equipment Bag or Storage Bag slot.
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import { computed, onBeforeUnmount, onDeactivated, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { readGameUiFrame, useLiveGameUiFrame } from '@/composables/gameUiFrame'
import { WUXIA_COIN_ICON_URL } from './equipmentUiHelpers'

const props = defineProps<{
  open: boolean
  anchorEl: HTMLElement | null
  kind: 'bag' | 'storage'
  currentSlots: number
  nextSlots: number | null
  maxSlots: number
  silverCost: number
  silverBalance: number
  canExpand: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

const { t, te } = useI18n()
const liveFrame = useLiveGameUiFrame()
const popScale = computed(() => liveFrame.value?.scale ?? 1)
const popoverRef = ref<HTMLElement | null>(null)
const anchorRef = toRef(props, 'anchorEl')

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const keyPrefix = computed(() => (props.kind === 'bag' ? 'equipment.bagUi' : 'equipment.storage'))
const canAfford = computed(() => props.silverBalance >= props.silverCost)

function formatSilver(amount: number): string {
  return amount.toLocaleString('en-US')
}

function readBoundaryRect() {
  const f = readGameUiFrame()
  return { x: f.left, y: f.top, width: f.width, height: f.height }
}

const { floatingStyles } = useFloating(anchorRef, popoverRef, {
  open: toRef(props, 'open'),
  placement: 'bottom-end',
  strategy: 'fixed',
  whileElementsMounted: (refEl, floatEl, update) => autoUpdate(refEl, floatEl, update),
  middleware: [
    offset(6),
    flip(() => ({
      rootBoundary: readBoundaryRect(),
      fallbackPlacements: ['top-end', 'bottom-start', 'top-start'],
    })),
    shift(() => ({
      rootBoundary: readBoundaryRect(),
      padding: 10,
    })),
  ],
})

let detachListeners: (() => void) | null = null

function clearListeners(): void {
  detachListeners?.()
  detachListeners = null
}

watch(
  () => props.open,
  (isOpen) => {
    clearListeners()
    if (!isOpen || typeof document === 'undefined') return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (popoverRef.value?.contains(target) || props.anchorEl?.contains(target)) return
      emit('cancel')
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      emit('cancel')
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true)
    detachListeners = () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true)
    }
  },
)

onDeactivated(() => {
  clearListeners()
  if (props.open) emit('cancel')
})

onBeforeUnmount(() => {
  clearListeners()
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="popoverRef"
      class="bag-expand-popover"
      :style="floatingStyles"
      role="dialog"
      :aria-label="tr(`${keyPrefix}.expandConfirmTitle`)"
      data-testid="bag-expand-popover"
    >
      <WuxiaCard tone="dark" class="bag-expand-card" :style="popScale !== 1 ? { zoom: popScale } : undefined">
        <div class="bep-title">{{ tr(`${keyPrefix}.expandConfirmTitle`) }}</div>

        <p v-if="!canExpand" class="bep-max">{{ tr(`${keyPrefix}.maxSlotsHint`, { max: maxSlots }) }}</p>

        <template v-else>
          <div class="bep-row">
            <span>{{ tr(`${keyPrefix}.expandConfirmCapacity`, { next: nextSlots ?? maxSlots, max: maxSlots }) }}</span>
          </div>
          <div class="bep-row bep-cost-row">
            <img class="bep-coin" :src="WUXIA_COIN_ICON_URL" alt="" aria-hidden="true" />
            <span>{{ tr(`${keyPrefix}.expandConfirmCost`, { cost: formatSilver(silverCost) }) }}</span>
          </div>
          <div class="bep-row bep-bal" :class="canAfford ? 'is-ok' : 'is-lack'">
            <span>{{ tr(`${keyPrefix}.expandConfirmSilver`, { silver: formatSilver(silverBalance) }) }}</span>
          </div>
        </template>

        <div class="bep-actions">
          <button
            v-if="canExpand"
            type="button"
            class="bep-btn bep-btn-confirm"
            :disabled="!canAfford"
            data-testid="btn-confirm-bag-expand"
            @click="emit('confirm')"
          >
            {{ tr(`${keyPrefix}.expandConfirmBtn`) }}
          </button>
          <button
            type="button"
            class="bep-btn bep-btn-cancel"
            data-testid="btn-cancel-bag-expand"
            @click="emit('cancel')"
          >
            {{ tr('equipment.bagUi.cancelBtn') }}
          </button>
        </div>
      </WuxiaCard>
    </div>
  </Teleport>
</template>

<style scoped>
.bag-expand-popover {
  position: fixed;
  z-index: 140;
  width: 248px;
  pointer-events: auto;
}

.bag-expand-card {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: #f0e3c0;
  font-family: var(--hk-font-ui);
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.58);
}

.bep-title {
  font-size: 13px;
  font-weight: 700;
  color: #f3d284;
  border-bottom: 1px solid rgba(196, 155, 72, 0.3);
  padding-bottom: 5px;
}

.bep-row,
.bep-max {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.35;
  color: #e6d7b2;
  font-variant-numeric: tabular-nums;
}

.bep-coin {
  width: 15px;
  height: 15px;
  object-fit: contain;
  flex-shrink: 0;
}

.bep-bal.is-ok {
  color: #8cf0b8;
}

.bep-bal.is-lack {
  color: #ff9482;
}

.bep-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 4px;
}

.bep-btn {
  height: 26px;
  padding: 0 11px;
  border-radius: 4px;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.bep-btn-confirm {
  background: linear-gradient(180deg, #ecd082 0%, #c89636 100%);
  border: 1px solid #8a5e18;
  color: #2b1806;
}

.bep-btn-confirm:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.bep-btn-cancel {
  background: rgba(34, 42, 38, 0.92);
  border: 1px solid rgba(178, 138, 67, 0.45);
  color: #dfd0aa;
}
</style>
