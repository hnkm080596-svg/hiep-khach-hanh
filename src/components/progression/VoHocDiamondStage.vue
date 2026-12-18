<script setup lang="ts">
// Center-top full-width square parchment stage (Item 16 & 19):
// 1:1 square matching center column width with Binh/Tinh seal ribbon, 3-petal lotus flower
// (large Vo upper-middle, symmetric Phan/Than lower diagonals), bottom-centered Trang bi/Thao CTA, and DnD drop.
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import { wuxiaBackdropUrl, wuxiaRealmArtUrl, wuxiaSealStateIconUrl, wuxiaSkillIconUrl } from '@/ui/wuxiaChrome'
import type {
  VoHocDiamondSlotVm,
  VoHocInteractionMode,
  VoHocSkillItemVm,
} from './voHocViewModel'
import { buildVoHocSlotTooltip } from './xinfaSynergyTooltip'

const props = withDefaults(
  defineProps<{
    heldWeapon: WeaponMasteryKey
    mainPianxiang: PianxiangId | null
    globalExchangeActive: boolean
    diamondSlots: readonly VoHocDiamondSlotVm[]
    selectedSlotKey: SkillSlotKey | null
    interactionMode?: VoHocInteractionMode
    selectedSkill?: VoHocSkillItemVm | null
    draggingSkillId?: string | null
    draggingSlotRole?: SkillSlotKey | null
    inCombat?: boolean
  }>(),
  {
    interactionMode: 'idle',
    selectedSkill: null,
    draggingSkillId: null,
    draggingSlotRole: null,
    inCombat: false,
  },
)

const emit = defineEmits<{
  (e: 'selectSlot', slotKey: SkillSlotKey): void
  (e: 'equipSkill', slotKey: SkillSlotKey, skillId: string): void
  (e: 'unequipSkill', slotKey: SkillSlotKey): void
  (e: 'dropSkill', slotKey: SkillSlotKey, skillId: string): void
  (e: 'clearSelection'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const hoveredSlotKey = ref<SkillSlotKey | null>(null)
const dragOverSlotKey = ref<SkillSlotKey | null>(null)
const sepDiamond = ' \u25c6 '
const paperFrameUrl = `url('${wuxiaRealmArtUrl('active-card-frame-v1.svg')}')`
const stageBgUrl = `url('${wuxiaBackdropUrl('vohoc-stage-bg')}')`

const heldWeaponSealUrl = computed(() => wuxiaSealStateIconUrl(`weapon-${props.heldWeapon}`, 'active'))
const mainPianxiangSealUrl = computed(() =>
  props.mainPianxiang ? wuxiaSealStateIconUrl(`pianxiang-${props.mainPianxiang}`, 'active') : null,
)

const slotMap = computed(() => new Map(props.diamondSlots.map((s) => [s.meta.slotKey, s])))
const slot1 = computed(() => slotMap.value.get('slot1') ?? null)
const slot3 = computed(() => slotMap.value.get('slot3') ?? null)

const orderedSlots = computed(() =>
  [slot1.value, slot3.value].filter((s): s is VoHocDiamondSlotVm => s !== null),
)

const illuminatedTargetSlot = computed<'slot1' | 'slot3' | null>(() => {
  if (props.draggingSkillId && (props.draggingSlotRole === 'slot1' || props.draggingSlotRole === 'slot3')) {
    return props.draggingSlotRole
  }
  const sk = props.selectedSkill
  if (props.interactionMode === 'skill_first' && sk && sk.isLearned && !sk.sectLocked) {
    if (
      (sk.slotRole === 'slot1' || sk.slotRole === 'slot3') &&
      (sk.equippedInSlot !== sk.slotRole || sk.isStarterFallback)
    ) {
      return sk.slotRole
    }
  }
  return null
})

interface DetachedCtaState {
  readonly kind: 'equip' | 'unequip'
  readonly slotKey: 'slot1' | 'slot3'
  readonly skillId: string
  readonly label: string
}

const detachedCta = computed<DetachedCtaState | null>(() => {
  const sk = props.selectedSkill
  if (props.interactionMode === 'skill_first' && sk) {
    if (sk.slotRole !== 'slot1' && sk.slotRole !== 'slot3') return null
    if (!sk.isLearned || sk.sectLocked) return null
    if (sk.equippedInSlot !== sk.slotRole || sk.isStarterFallback) {
      return {
        kind: 'equip',
        slotKey: sk.slotRole,
        skillId: sk.skillId,
        label: trOr('v3.voHoc.equipShortBtn', 'Trang b\u1ecb'),
      }
    }
    return null
  }

  if (props.selectedSlotKey === 'slot1' || props.selectedSlotKey === 'slot3') {
    const activeVm = slotMap.value.get(props.selectedSlotKey)
    if (activeVm?.skill && activeVm.canUnequip && !activeVm.skill.isStarterFallback) {
      return {
        kind: 'unequip',
        slotKey: props.selectedSlotKey,
        skillId: activeVm.skill.skillId,
        label: trOr('v3.voHoc.unequipSlotBtn', 'Th\u00e1o'),
      }
    }
  }
  return null
})

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trOr(key: string, fallback: string): string {
  return te(key) ? t(key) : fallback
}

function slotLabelName(slot: VoHocDiamondSlotVm): string {
  if (slot.skill) return t(slot.skill.nameKey)
  return t('v3.voHoc.slotAriaEmpty', { role: t(slot.meta.roleNameKey) })
}

function isSlotSelected(slotKey: SkillSlotKey): boolean {
  return props.selectedSlotKey !== null && props.selectedSlotKey === slotKey
}

function isSlotAuraActive(slotKey: SkillSlotKey): boolean {
  return (
    isSlotSelected(slotKey) ||
    illuminatedTargetSlot.value === slotKey ||
    dragOverSlotKey.value === slotKey
  )
}

function slotCellClasses(slot: VoHocDiamondSlotVm) {
  const key = slot.meta.slotKey
  const isTarget = illuminatedTargetSlot.value === key
  return [
    `vh-cell--${key}`,
    {
      'is-equipped': Boolean(slot.skill),
      'is-empty': !slot.skill,
      'is-selected': isSlotSelected(key),
      'is-hovered': hoveredSlotKey.value === key,
      'is-warn': slot.wrongWeapon,
      'is-target-glow': isTarget,
      'is-drag-over': dragOverSlotKey.value === key,
    },
  ]
}

function onHoverSlot(event: MouseEvent | FocusEvent, slot: VoHocDiamondSlotVm): void {
  hoveredSlotKey.value = slot.meta.slotKey
  showTooltip(event.currentTarget as HTMLElement | null, buildVoHocSlotTooltip(slot, tr))
}

function onHoverHeldWeapon(event: MouseEvent | FocusEvent): void {
  const weaponName = t(`v3.weapons.${props.heldWeapon}`)
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: weaponName,
    description: t('v3.voHoc.heldWeaponTooltipDesc', { weapon: weaponName }),
  })
}

function onHoverMainPianxiang(event: MouseEvent | FocusEvent): void {
  const natureName = props.mainPianxiang
    ? t(`v3.pianxiang.${props.mainPianxiang}`)
    : t('v3.voHoc.noMainPianxiang')
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: natureName,
    badge: props.globalExchangeActive ? t('v3.voHoc.exchangeBypassBadge') : undefined,
    description: t('v3.voHoc.mainPianxiangTooltipDesc', { nature: natureName }),
  })
}

function onLeaveSlot(): void {
  hoveredSlotKey.value = null
  hideTooltip()
}

function onDragOverSlot(event: DragEvent, slotKey: SkillSlotKey): void {
  if (props.draggingSlotRole && props.draggingSlotRole !== slotKey) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOverSlotKey.value = slotKey
}

function onDragLeaveSlot(event: DragEvent, slotKey: SkillSlotKey): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  if (dragOverSlotKey.value === slotKey) dragOverSlotKey.value = null
}

function onDropOnSlot(event: DragEvent, slotKey: SkillSlotKey): void {
  dragOverSlotKey.value = null
  event.preventDefault()
  const transferred = event.dataTransfer?.getData('text/plain') || props.draggingSkillId || ''
  if (!transferred) return
  emit('dropSkill', slotKey, transferred)
}

function triggerDetachedCta(): void {
  const cta = detachedCta.value
  if (!cta) return
  if (cta.kind === 'equip') emit('equipSkill', cta.slotKey, cta.skillId)
  else emit('unequipSkill', cta.slotKey)
}

onDeactivated(onLeaveSlot)
onBeforeUnmount(onLeaveSlot)
</script>

<template>
  <section
    class="vh-parchment-stage"
    :style="{ '--vh-parchment-border': paperFrameUrl, '--vh-stage-bg': stageBgUrl }"
    data-testid="vohoc-center-stage"
    @click.self="emit('clearSelection')"
  >
    <div class="vh-context-ribbon" @click.self="emit('clearSelection')">
      <span
        class="vh-ctx-item"
        data-testid="vohoc-held-weapon"
        tabindex="0"
        @mouseenter="onHoverHeldWeapon"
        @focus="onHoverHeldWeapon"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <span class="vh-ctx-label">{{ t('v3.voHoc.heldWeaponShort') }}</span>
        <img class="vh-ctx-seal" :src="heldWeaponSealUrl" :alt="t(`v3.weapons.${heldWeapon}`)" />
        <span class="sr-only">{{ t(`v3.weapons.${heldWeapon}`) }}</span>
      </span>

      <span class="vh-ctx-sep" aria-hidden="true">{{ sepDiamond }}</span>

      <span
        class="vh-ctx-item"
        data-testid="vohoc-main-pianxiang"
        tabindex="0"
        @mouseenter="onHoverMainPianxiang"
        @focus="onHoverMainPianxiang"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <span class="vh-ctx-label">{{ t('v3.voHoc.mainPianxiangShort') }}</span>
        <img
          v-if="mainPianxiangSealUrl && mainPianxiang"
          class="vh-ctx-seal"
          :src="mainPianxiangSealUrl"
          :alt="t(`v3.pianxiang.${mainPianxiang}`)"
        />
        <strong v-else class="vh-ctx-none">{{ t('v3.voHoc.noMainPianxiang') }}</strong>
        <span v-if="mainPianxiang" class="sr-only">{{ t(`v3.pianxiang.${mainPianxiang}`) }}</span>
      </span>

      <template v-if="globalExchangeActive">
        <span class="vh-ctx-sep" aria-hidden="true">{{ sepDiamond }}</span>
        <span class="vh-bypass-chip">{{ t('v3.voHoc.exchangeBypassBadge') }}</span>
      </template>
    </div>

    <div class="vh-formation-arena" @click.self="emit('clearSelection')">
      <div class="vh-diamond-dock" data-testid="vohoc-diamond-dock" @click.self="emit('clearSelection')">
        <div class="vh-ds-cluster" data-testid="vohoc-ds-cluster" @click.self="emit('clearSelection')">
          <div
            v-for="slot in orderedSlots"
            :key="slot.meta.slotKey"
            class="vh-cell"
            :class="slotCellClasses(slot)"
          >
            <svg class="vh-cell-svg" viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <clipPath :id="`vh-cell-clip-${slot.meta.slotKey}`">
                  <polygon points="50,5 95,50 50,95 5,50" />
                </clipPath>
              </defs>
              <polygon class="vh-cell-outer" points="50,2 98,50 50,98 2,50" />
              <polygon class="vh-cell-poly" points="50,5 95,50 50,95 5,50" />
              <g :clip-path="`url(#vh-cell-clip-${slot.meta.slotKey})`">
                <image
                  v-if="slot.skill"
                  :href="wuxiaSkillIconUrl(slot.skill.iconName)"
                  x="19"
                  y="18"
                  width="62"
                  height="62"
                  preserveAspectRatio="xMidYMid slice"
                />
                <text v-else class="vh-empty-plus" x="50" y="57" text-anchor="middle">+</text>
              </g>
              <text
                class="vh-key-badge"
                x="50"
                y="87"
                text-anchor="middle"
              >
                {{ slot.meta.shortKey }}
              </text>
            </svg>

            <span
              v-if="isSlotAuraActive(slot.meta.slotKey)"
              class="vh-diamond-aura"
              :class="{
                'is-target-glow': illuminatedTargetSlot === slot.meta.slotKey,
                'is-drag-over': dragOverSlotKey === slot.meta.slotKey,
              }"
              aria-hidden="true"
            />

            <button
              type="button"
              class="vh-cell-hit"
              :data-testid="`vohoc-slot-${slot.meta.slotKey}`"
              :aria-label="`${slot.meta.shortKey}: ${slotLabelName(slot)}`"
              :aria-pressed="isSlotSelected(slot.meta.slotKey)"
              @click="emit('selectSlot', slot.meta.slotKey)"
              @mouseenter="onHoverSlot($event, slot)"
              @focus="onHoverSlot($event, slot)"
              @mouseleave="onLeaveSlot"
              @blur="onLeaveSlot"
              @dragover="onDragOverSlot($event, slot.meta.slotKey)"
              @dragleave="onDragLeaveSlot($event, slot.meta.slotKey)"
              @drop="onDropOnSlot($event, slot.meta.slotKey)"
            >
              <span class="sr-only">{{ slotLabelName(slot) }}</span>
            </button>
          </div>
        </div>
      </div>

      <div v-if="detachedCta" class="vh-detached-cta-wrap">
        <WuxiaActionButton
          class="vh-detached-cta"
          :gold="detachedCta.kind === 'equip'"
          :danger="detachedCta.kind === 'unequip'"
          :disabled="inCombat"
          :filter-art="true"
          :title="inCombat ? t('v3.voHoc.errors.blocked_in_combat') : undefined"
          :data-testid="detachedCta.kind === 'equip' ? 'vohoc-detached-equip-btn' : 'vohoc-detached-unequip-btn'"
          @click="triggerDetachedCta"
        >
          {{ detachedCta.label }}
        </WuxiaActionButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
@property --vh-diamond-beam-angle {
  syntax: '<angle>';
  initial-value: 0deg;
  inherits: false;
}

.vh-parchment-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  flex: 0 0 auto;
  align-self: stretch;
  padding: 6px;
  display: flex;
  flex-direction: column;
  background-color: #f4e7ce;
  background-image: var(--vh-stage-bg);
  background-position: center;
  background-size: cover;
  background-repeat: no-repeat;
  background-clip: padding-box;
  border: 10px solid transparent;
  border-image: var(--vh-parchment-border) 24 / 10px stretch;
  box-shadow: 0 3px 10px rgba(48, 32, 14, 0.25);
  color: #241708;
  overflow: hidden;
  box-sizing: border-box;
}

.vh-context-ribbon {
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  background: linear-gradient(90deg, rgba(244, 231, 206, 0.16), rgba(244, 231, 206, 0.84) 18%, rgba(244, 231, 206, 0.84) 82%, rgba(244, 231, 206, 0.16));
  border-top: 1px solid rgba(154, 114, 51, 0.34);
  border-bottom: 1px solid rgba(154, 114, 51, 0.34);
  font-size: 11px;
  font-weight: 700;
  color: #3a2610;
  margin-bottom: 4px;
  flex-shrink: 0;
  white-space: nowrap;
}

.vh-ctx-item { display: inline-flex; align-items: center; gap: 4px; cursor: default; }
.vh-ctx-label { color: #4a3317; font-weight: 700; }
.vh-ctx-seal { width: 24px; height: 24px; object-fit: contain; display: block; filter: drop-shadow(0 1px 2px rgba(24, 16, 6, 0.35)); }
.vh-ctx-none { font-size: 10.5px; color: #6e5534; font-weight: 600; }
.vh-ctx-sep { color: #9c7432; font-size: 8px; }
.vh-bypass-chip { padding: 1px 5px; border-radius: 3px; background: rgba(28, 108, 77, 0.14); border: 1px solid rgba(28, 108, 77, 0.45); color: #195f44; font-size: 10px; font-weight: 700; }

.vh-formation-arena {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  border-radius: 4px;
  overflow: visible;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-bottom: 36px;
}

.vh-diamond-dock {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
}

.vh-ds-cluster {
  position: relative;
  width: 236px;
  height: 136px;
  flex-shrink: 0;
}

.vh-detached-cta-wrap {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  z-index: 8;
}

.vh-detached-cta.wx-action-btn.filter-art {
  min-height: 30px;
  padding: 4px 16px;
  font-size: 12px;
  white-space: nowrap;
}

.vh-cell {
  position: absolute;
  pointer-events: none;
  filter: drop-shadow(0 5px 12px rgba(36, 23, 8, 0.44));
  transition: transform 140ms ease, filter 140ms ease;
}

.vh-cell--slot1 { left: 18px; top: 10px; width: 114px; height: 114px; z-index: 4; }
.vh-cell--slot3 { left: 126px; top: 24px; width: 88px; height: 88px; z-index: 3; }

.vh-cell.is-hovered { filter: drop-shadow(0 6px 14px rgba(212, 166, 74, 0.56)) brightness(1.07); }
.vh-cell.is-target-glow { filter: drop-shadow(0 0 10px rgba(250, 204, 21, 0.72)); }
.vh-cell.is-drag-over { transform: scale(1.06); filter: drop-shadow(0 0 14px rgba(110, 231, 183, 0.9)); }

.vh-cell-svg { width: 100%; height: 100%; display: block; pointer-events: none; }
.vh-cell-outer { fill: rgba(14, 11, 8, 0.9); stroke: rgba(182, 144, 72, 0.65); stroke-width: 2; }
.vh-cell-poly { fill: rgba(24, 21, 17, 0.95); stroke: rgba(192, 152, 82, 0.74); stroke-width: 2.2; stroke-linejoin: round; transition: stroke 140ms ease, fill 140ms ease; }
.vh-cell.is-empty .vh-cell-poly { fill: rgba(26, 22, 18, 0.86); stroke: rgba(162, 126, 66, 0.44); }
.vh-cell.is-equipped .vh-cell-poly { fill: rgba(26, 23, 18, 0.96); stroke: rgba(226, 182, 90, 0.9); }
.vh-cell.is-selected .vh-cell-poly { stroke: #f5cd6d; stroke-width: 2.5; }
.vh-cell.is-warn .vh-cell-poly { stroke: #e05a47; }

.vh-diamond-aura {
  --vh-diamond-beam-angle: 0deg;
  position: absolute;
  inset: 2%;
  z-index: 5;
  pointer-events: none;
  background: conic-gradient(
    from var(--vh-diamond-beam-angle) at 50% 50%,
    rgba(253, 224, 71, 0) 0deg,
    rgba(253, 224, 71, 0) 28deg,
    rgba(245, 158, 11, 0.48) 88deg,
    rgba(253, 224, 71, 0.92) 142deg,
    #fffbeb 168deg,
    rgba(253, 224, 71, 0) 184deg,
    rgba(253, 224, 71, 0) 208deg,
    rgba(245, 158, 11, 0.48) 268deg,
    rgba(253, 224, 71, 0.92) 322deg,
    #fffbeb 348deg,
    rgba(253, 224, 71, 0) 360deg
  );
  clip-path: polygon(
    evenodd,
    50% 0%, 100% 50%, 50% 100%, 0% 50%, 50% 0%,
    50% 7%, 7% 50%, 50% 93%, 93% 50%, 50% 7%
  );
  filter: drop-shadow(0 0 5px rgba(250, 204, 21, 0.82));
  animation: vh-diamond-aura-spin 2.1s linear infinite;
}

.vh-diamond-aura.is-target-glow {
  background: conic-gradient(
    from var(--vh-diamond-beam-angle) at 50% 50%,
    rgba(110, 231, 183, 0) 0deg,
    rgba(110, 231, 183, 0.45) 75deg,
    rgba(253, 224, 71, 0.95) 148deg,
    #ffffff 172deg,
    rgba(110, 231, 183, 0) 188deg,
    rgba(110, 231, 183, 0.45) 255deg,
    rgba(253, 224, 71, 0.95) 328deg,
    #ffffff 352deg,
    rgba(110, 231, 183, 0) 360deg
  );
  filter: drop-shadow(0 0 7px rgba(250, 204, 21, 0.92));
  animation-duration: 1.5s;
}

@keyframes vh-diamond-aura-spin {
  to {
    --vh-diamond-beam-angle: 360deg;
  }
}

@media (prefers-reduced-motion: reduce) {
  .vh-diamond-aura {
    animation: none;
  }
}

.vh-empty-plus { fill: rgba(235, 198, 116, 0.68); font-size: 20px; font-weight: 700; pointer-events: none; }
.vh-key-badge { fill: #f6df9e; font-size: 12px; font-weight: 800; paint-order: stroke; stroke: rgba(10, 8, 6, 0.96); stroke-width: 3px; pointer-events: none; }
.vh-cell--slot3 .vh-key-badge { font-size: 14px; }

.vh-cell-hit {
  position: absolute;
  inset: 0;
  z-index: 6;
  padding: 0;
  border: 0;
  background: transparent;
  pointer-events: auto;
  clip-path: polygon(50% 4%, 96% 50%, 50% 96%, 4% 50%);
  cursor: pointer;
}

.vh-cell-hit:focus-visible { outline: 2px solid #f0c45a; outline-offset: 2px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; pointer-events: none; }
</style>
