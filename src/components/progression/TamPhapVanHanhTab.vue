<script setup lang="ts">
// Tab 1 (Van Hanh): Codex Grid | Full-height 1+3 Orbit Stage | Right stack (Noi Thi Stats + Resonance).
// Supports 2-way selection (scroll_first <-> slot_first), drag-and-drop, and detached Equip/Unequip CTAs.
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import { getCombinedSharedPassivesMap } from './tamPhapTreeVisuals'
import { wuxiaBackdropUrl, wuxiaRealmArtUrl } from '@/ui/wuxiaChrome'
import TamPhapCircleSlot from './TamPhapCircleSlot.vue'
import TamPhapCodexSidebar from './TamPhapCodexSidebar.vue'
import TamPhapResonanceCard from './TamPhapResonanceCard.vue'
import { resolveTalentPassiveScopeLabel, trWithFallback } from './tamPhapTreeVisuals'
import {
  ALL_XINFA_SCROLLS,
  buildDeckAggregatedRows,
  findXinfaScrollDef,
  getGraphRootLevel,
  parseXinfaUiState,
  XINFA_STAT_ROW_LABEL_FALLBACKS,
} from './tamPhapViewModel'

type SlotTarget = { readonly kind: 'main' } | { readonly kind: 'sub'; readonly index: number }
type VanHanhSelection =
  | { readonly mode: 'idle' }
  | { readonly mode: 'scroll_first'; readonly scrollId: string }
  | { readonly mode: 'slot_first'; readonly slot: SlotTarget }

interface Props {
  v3Contracts: V3OwnerUiContractsBundle
  playerRealmId: RealmId
  activeSectId: string | null
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
  (e: 'toggleChuThien'): void
}>()

const { t, te } = useI18n()
const isCultivatingChuThien = computed(() => Boolean(props.v3Contracts.hudHeaderAndPools?.isCultivatingChuThien))
const selection = ref<VanHanhSelection>({ mode: 'idle' })
const orbitHovered = ref(false)
const orbitPaused = ref(false)
const draggingScrollId = ref<string | null>(null)
const dragOverTarget = ref<SlotTarget | null>(null)

const paperFrameUrl = `url('${wuxiaRealmArtUrl('active-card-frame-v1.svg')}')`
const orbitBgUrl = `url('${wuxiaBackdropUrl('tamphap-vanhanh-bg')}')`
const ui = computed(() => parseXinfaUiState(props.v3Contracts))
const resonance = computed(() => props.v3Contracts.unitStats.assembled.pianxiangResonance)
const mainDef = computed(() => findXinfaScrollDef(ui.value.mainScrollId))
const statRows = computed(() =>
  buildDeckAggregatedRows(
    ui.value.activeDeckFlatStats,
    ui.value.activeDeckPctStats,
    ui.value.chuThienInsightPerSec,
    props.v3Contracts.unitStats.assembled,
  ),
)

function statRowRichText(key: string): string {
  const lbl = trFallback(
    `v3.xinfa.ui.statRows.${key}`,
    XINFA_STAT_ROW_LABEL_FALLBACKS[key] ?? `v3.xinfa.ui.statRows.${key}`,
  )
  return key === 'neiLi' && lbl === 'Nội Lực' ? '[[lc:neiLi]]' : lbl
}

const learnedHeartScrollIds = computed<readonly string[]>(() => {
  const ownedSet = new Set(ui.value.ownedScrollIds)
  return ALL_XINFA_SCROLLS
    .filter(
      (s) =>
        s.manualCategory !== 'martial_skill' &&
        ownedSet.has(s.scrollId) &&
        getGraphRootLevel(s, ui.value.scrollGraphsById[s.scrollId]) >= 1,
    )
    .map((s) => s.scrollId)
})

watch([learnedHeartScrollIds, () => ui.value.maxSubScrollSlots], ([learned, maxSubs]) => {
  const sel = selection.value
  if (sel.mode === 'scroll_first' && !learned.includes(sel.scrollId)) {
    clearSelection()
  } else if (sel.mode === 'slot_first' && sel.slot.kind === 'sub' && sel.slot.index >= maxSubs) {
    clearSelection()
  }
})

const activeAutoPassives = computed(() =>
  ui.value.activeAutoPassiveIds.map((passiveId) => {
    const def = getCombinedSharedPassivesMap().get(passiveId)
    const mainOnly = Boolean(def?.mainOnly)
    return {
      passiveId,
      name: def ? tr(def.nameKey) : passiveId,
      desc: def?.descKey && te(def.descKey) ? tr(def.descKey) : '',
      mainOnly,
      scopeLabel: resolveTalentPassiveScopeLabel(mainOnly, tr, te),
    }
  }),
)

const subSlotEntries = computed(() =>
  Array.from({ length: ui.value.maxSubScrollSlots }, (_, index) => {
    const id = ui.value.subScrollIds[index] ?? null
    return {
      index,
      scrollId: id,
      scroll: findXinfaScrollDef(id),
      angleDeg: (360 / Math.max(1, ui.value.maxSubScrollSlots)) * index,
    }
  }),
)

const wheelPaused = computed(
  () => orbitPaused.value || orbitHovered.value || selection.value.mode !== 'idle' || ui.value.maxSubScrollSlots <= 1,
)

const candidateScrollId = computed<string | null>(() => {
  if (draggingScrollId.value) return draggingScrollId.value
  return selection.value.mode === 'scroll_first' ? selection.value.scrollId : null
})

const sidebarSelectedScrollId = computed<string | null>(() =>
  selection.value.mode === 'scroll_first' ? selection.value.scrollId : null,
)

const equippableSidebarIds = computed<readonly string[]>(() => {
  if (selection.value.mode !== 'slot_first') return []
  const target = selection.value.slot
  return learnedHeartScrollIds.value.filter((id) => canEquipScrollToSlot(id, target))
})

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return trWithFallback(tr, te, key, fallback, params)
}

const equipCtaText = computed(() => trFallback('v3.xinfa.ui.equipCta', 'Trang bị'))
const unequipCtaText = computed(() => trFallback('v3.xinfa.ui.unequipCta', 'Tháo'))

function isSameSlotTarget(a: SlotTarget | null, b: SlotTarget | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false
  return a.kind === 'main' || (b.kind === 'sub' && a.index === b.index)
}

function isSlotSelected(target: SlotTarget): boolean {
  return selection.value.mode === 'slot_first' && isSameSlotTarget(selection.value.slot, target)
}

function canEquipScrollToSlot(scrollId: string, target: SlotTarget): boolean {
  if (!learnedHeartScrollIds.value.includes(scrollId)) return false
  if (target.kind === 'main') return ui.value.mainScrollId !== scrollId
  const occupantId = ui.value.subScrollIds[target.index] ?? null
  if (occupantId === scrollId) return false
  const existingSubIdx = ui.value.subScrollIds.indexOf(scrollId)
  if (existingSubIdx >= 0 && target.index >= ui.value.subScrollIds.length) return false
  return true
}

function isSlotHighlighted(target: SlotTarget): boolean {
  const scrollId = candidateScrollId.value
  return Boolean(scrollId && canEquipScrollToSlot(scrollId, target))
}

function showEquipCtaFor(target: SlotTarget): boolean {
  if (selection.value.mode !== 'scroll_first') return false
  return canEquipScrollToSlot(selection.value.scrollId, target)
}

function showUnequipCtaFor(target: SlotTarget, occupantId: string | null): boolean {
  if (!occupantId) return false
  if (selection.value.mode === 'slot_first') return isSameSlotTarget(selection.value.slot, target)
  if (selection.value.mode === 'scroll_first') return selection.value.scrollId === occupantId
  return false
}

function clearSelection(): void {
  selection.value = { mode: 'idle' }
  orbitPaused.value = false
  draggingScrollId.value = null
  dragOverTarget.value = null
}

function equipScrollIntoSlot(scrollId: string, target: SlotTarget): void {
  if (target.kind === 'main') {
    if (ui.value.mainScrollId !== scrollId) {
      emit('v3Action', { kind: 'xinfa_v3.equip_main_scroll', scrollId })
    }
    clearSelection()
    return
  }
  const occupantId = ui.value.subScrollIds[target.index] ?? null
  if (occupantId === scrollId) {
    clearSelection()
    return
  }
  emit('v3Action', { kind: 'xinfa_v3.equip_sub_scroll', scrollId, slotIndex: target.index })
  clearSelection()
}

function equipSelectedScrollTo(target: SlotTarget): void {
  if (selection.value.mode !== 'scroll_first') return
  equipScrollIntoSlot(selection.value.scrollId, target)
}

function unequipSlot(target: SlotTarget): void {
  if (target.kind === 'main') {
    if (ui.value.mainScrollId) {
      emit('v3Action', { kind: 'xinfa_v3.equip_main_scroll', scrollId: null })
    }
    clearSelection()
    return
  }
  const occupantId = ui.value.subScrollIds[target.index] ?? null
  if (occupantId) {
    emit('v3Action', { kind: 'xinfa_v3.unequip_sub_scroll', scrollId: occupantId })
  }
  clearSelection()
}

function onClickSlot(target: SlotTarget): void {
  if (selection.value.mode === 'scroll_first') {
    if (canEquipScrollToSlot(selection.value.scrollId, target)) {
      equipScrollIntoSlot(selection.value.scrollId, target)
      return
    }
    selection.value = { mode: 'slot_first', slot: target }
    orbitPaused.value = true
    return
  }
  if (isSlotSelected(target)) {
    clearSelection()
    return
  }
  selection.value = { mode: 'slot_first', slot: target }
  orbitPaused.value = true
}

function onSelectLeftScroll(scrollId: string): void {
  if (selection.value.mode === 'slot_first') {
    if (canEquipScrollToSlot(scrollId, selection.value.slot)) {
      equipScrollIntoSlot(scrollId, selection.value.slot)
    } else {
      selection.value = { mode: 'scroll_first', scrollId }
      orbitPaused.value = true
    }
    return
  }
  if (selection.value.mode === 'scroll_first' && selection.value.scrollId === scrollId) {
    clearSelection()
    return
  }
  selection.value = { mode: 'scroll_first', scrollId }
  orbitPaused.value = true
}

function onDragStartScroll(scrollId: string): void {
  draggingScrollId.value = scrollId
  orbitPaused.value = true
}

function onDragEndScroll(): void {
  draggingScrollId.value = null
  dragOverTarget.value = null
  if (selection.value.mode === 'idle') orbitPaused.value = false
}

function onDropOnSlot(event: DragEvent, target: SlotTarget): void {
  const rawId =
    event.dataTransfer?.getData('application/x-hkh-xinfa-scroll') ||
    event.dataTransfer?.getData('text/plain') ||
    draggingScrollId.value ||
    ''
  draggingScrollId.value = null
  dragOverTarget.value = null
  if (!rawId || !canEquipScrollToSlot(rawId, target)) {
    if (selection.value.mode === 'idle') orbitPaused.value = false
    return
  }
  equipScrollIntoSlot(rawId, target)
}

onActivated(() => {
  orbitHovered.value = false
  clearSelection()
})

onDeactivated(() => {
  orbitHovered.value = false
  clearSelection()
})
</script>

<template>
  <div class="tp-vanhanh-grid" data-testid="xinfa-vanhanh-tab">
    <TamPhapCodexSidebar
      mode="van_hanh"
      :owned-scroll-ids="ui.ownedScrollIds"
      :graphs-by-id="ui.scrollGraphsById"
      :active-learning-jobs="ui.activeLearningJobs"
      :main-scroll-id="ui.mainScrollId"
      :sub-scroll-ids="ui.subScrollIds"
      :selected-scroll-id="sidebarSelectedScrollId"
      :equippable-scroll-ids="equippableSidebarIds"
      :active-sect-id="activeSectId"
      :now-ms="nowMs"
      @select-scroll="onSelectLeftScroll"
      @drag-start-scroll="onDragStartScroll"
      @drag-end-scroll="onDragEndScroll"
      @filter-changed="clearSelection"
    />

    <section
      class="tp-parchment-stage tp-orbit-stage"
      :style="{ '--tp-parchment-border': paperFrameUrl, '--tp-orbit-bg': orbitBgUrl }"
      data-testid="tp-orbit-stage"
      @mouseenter="orbitHovered = true"
      @mouseleave="orbitHovered = false"
      @focusin="orbitHovered = true"
      @focusout="orbitHovered = false"
      @click.self="clearSelection"
    >
      <div class="tp-orbit-center" data-testid="tp-slot-main">
        <div class="tp-slot-anchor">
          <div v-if="showEquipCtaFor({ kind: 'main' })" class="tp-detached-cta-wrap">
            <button
              type="button"
              class="tp-detached-cta tp-detached-cta--equip"
              data-testid="tp-cta-equip-main"
              @click.stop="equipSelectedScrollTo({ kind: 'main' })"
            >
              {{ equipCtaText }}
            </button>
          </div>
          <div v-else-if="showUnequipCtaFor({ kind: 'main' }, ui.mainScrollId)" class="tp-detached-cta-wrap">
            <button
              type="button"
              class="tp-detached-cta tp-detached-cta--unequip"
              data-testid="tp-cta-unequip-main"
              @click.stop="unequipSlot({ kind: 'main' })"
            >
              {{ unequipCtaText }}
            </button>
          </div>
          <TamPhapCircleSlot
            size="main"
            :scroll="mainDef"
            :role-label="tr('v3.xinfa.ui.mainRole')"
            :caption="mainDef ? tr(mainDef.nameKey) : tr('v3.xinfa.ui.emptyMain')"
            :selected="isSlotSelected({ kind: 'main' })"
            :target-highlighted="isSlotHighlighted({ kind: 'main' })"
            :drop-active="isSameSlotTarget(dragOverTarget, { kind: 'main' }) && isSlotHighlighted({ kind: 'main' })"
            :meteor-seed-deg="38"
            @select="onClickSlot({ kind: 'main' })"
            @drag-enter-slot="dragOverTarget = { kind: 'main' }"
            @drag-leave-slot="isSameSlotTarget(dragOverTarget, { kind: 'main' }) && (dragOverTarget = null)"
            @drop-scroll="onDropOnSlot($event, { kind: 'main' })"
          />
        </div>
      </div>

      <div class="tp-orbit-wheel" :class="{ 'is-paused': wheelPaused }">
        <div
          v-for="sub in subSlotEntries"
          :key="sub.index"
          class="tp-orbit-arm"
          :style="{ '--orbit-deg': `${sub.angleDeg}deg` }"
          :data-testid="`tp-slot-sub-${sub.index}`"
        >
          <div class="tp-orbit-counter" :class="{ 'is-paused': wheelPaused }">
            <div class="tp-slot-anchor">
              <div v-if="showEquipCtaFor({ kind: 'sub', index: sub.index })" class="tp-detached-cta-wrap">
                <button
                  type="button"
                  class="tp-detached-cta tp-detached-cta--equip"
                  :data-testid="`tp-cta-equip-sub-${sub.index}`"
                  @click.stop="equipSelectedScrollTo({ kind: 'sub', index: sub.index })"
                >
                  {{ equipCtaText }}
                </button>
              </div>
              <div v-else-if="showUnequipCtaFor({ kind: 'sub', index: sub.index }, sub.scrollId)" class="tp-detached-cta-wrap">
                <button
                  type="button"
                  class="tp-detached-cta tp-detached-cta--unequip"
                  :data-testid="`tp-cta-unequip-sub-${sub.index}`"
                  @click.stop="unequipSlot({ kind: 'sub', index: sub.index })"
                >
                  {{ unequipCtaText }}
                </button>
              </div>
              <TamPhapCircleSlot
                size="sub"
                :scroll="sub.scroll"
                :role-label="tr('v3.xinfa.ui.subBadgeShort', { idx: sub.index + 1 })"
                :caption="sub.scroll ? tr(sub.scroll.nameKey) : tr('v3.xinfa.ui.emptySub', { idx: sub.index + 1 })"
                :selected="isSlotSelected({ kind: 'sub', index: sub.index })"
                :target-highlighted="isSlotHighlighted({ kind: 'sub', index: sub.index })"
                :drop-active="isSameSlotTarget(dragOverTarget, { kind: 'sub', index: sub.index }) && isSlotHighlighted({ kind: 'sub', index: sub.index })"
                :meteor-seed-deg="(sub.index + 1) * 115"
                @select="onClickSlot({ kind: 'sub', index: sub.index })"
                @drag-enter-slot="dragOverTarget = { kind: 'sub', index: sub.index }"
                @drag-leave-slot="isSameSlotTarget(dragOverTarget, { kind: 'sub', index: sub.index }) && (dragOverTarget = null)"
                @drop-scroll="onDropOnSlot($event, { kind: 'sub', index: sub.index })"
              />
            </div>
          </div>
        </div>
      </div>
    </section>

    <div class="tp-right-stack">
      <WuxiaCard as="aside" class="tp-right-card" :title="tr('v3.char.detailsTitle')" data-testid="tp-vanhanh-stats">
        <div class="stat-list">
          <div
            v-for="row in statRows"
            :key="row.key"
            class="stat-row"
          >
            <span class="stat-row__label">
              <WuxiaRichText
                :literal="row.key === 'maxMp'"
                :text="statRowRichText(row.key)"
              />
            </span>
            <strong class="stat-row__val">
              {{
                row.key === 'chuThien' && ui.missingMainScrollWarning
                  ? tr('v3.xinfa.ui.chuThienNeedMainWithTotal', { total: ui.totalChuThienPerSec.toFixed(2) })
                  : row.formattedValue
              }}
            </strong>
          </div>
          <div class="auto-passives-block" data-testid="tp-auto-passives-list">
            <h6 class="auto-passives-title">{{ tr('v3.xinfa.ui.autoPassivesTitle') }}</h6>
            <p v-if="activeAutoPassives.length === 0" class="auto-passives-empty">
              {{ tr('v3.xinfa.ui.autoPassivesEmpty') }}
            </p>
            <ul v-else class="auto-passives-items">
              <li v-for="p in activeAutoPassives" :key="p.passiveId" class="auto-passive-item">
                <div class="auto-passive-head">
                  <strong>{{ p.name }}</strong>
                  <em class="auto-passive-badge" :class="p.mainOnly ? 'is-main-only' : 'is-all-slots'">
                    {{ p.scopeLabel }}
                  </em>
                </div>
                <span v-if="p.desc">{{ p.desc }}</span>
              </li>
            </ul>
          </div>
        </div>
      </WuxiaCard>

      <div class="tp-chuthien-bar" data-testid="tp-vanhanh-chuthien-bar">
        <span class="tp-chuthien-status">
          {{ isCultivatingChuThien ? tr('v3.xinfa.ui.chuThienStatusOn') : tr('v3.xinfa.ui.chuThienStatusOff') }}
        </span>
        <button
          type="button"
          class="tp-chuthien-toggle-btn"
          :class="{ 'is-active': isCultivatingChuThien }"
          data-testid="btn-xinfa-toggle-chu-thien"
          @click="emit('toggleChuThien')"
        >
          {{ isCultivatingChuThien ? tr('v3.xinfa.ui.chuThienToggleStop') : tr('v3.xinfa.ui.chuThienToggleStart') }}
        </button>
      </div>

      <TamPhapResonanceCard :resonance="resonance" />
    </div>
  </div>
</template>

<style scoped>
.tp-vanhanh-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 0.94fr) minmax(0, 1.12fr) minmax(0, 0.94fr); gap: 14px; }
.tp-parchment-stage { position: relative; background-color: #f4e7ce; background-image: var(--tp-orbit-bg); background-position: center; background-size: cover; background-repeat: no-repeat; background-clip: padding-box; border: 14px solid transparent; border-image: var(--tp-parchment-border) 24 / 14px stretch; box-shadow: 0 3px 10px rgba(48, 32, 14, 0.25); color: #241708; overflow: hidden; }
.tp-orbit-stage { height: 100%; min-height: 0; }
.tp-orbit-center { position: absolute; left: 50%; top: 50%; width: max-content; transform: translate(-50%, -50%); z-index: 6; }
.tp-orbit-wheel { position: absolute; left: 50%; top: 50%; width: 0; height: 0; z-index: 5; animation: tp-orbit-wheel 32s linear infinite; }
.tp-orbit-wheel.is-paused { animation-play-state: paused; }
.tp-orbit-arm { position: absolute; top: 0; left: 0; width: 0; height: 0; transform: rotate(var(--orbit-deg, 0deg)) translateY(-124px) rotate(calc(-1 * var(--orbit-deg, 0deg))); }
.tp-orbit-counter { position: absolute; top: 0; left: 0; width: max-content; transform: translate(-50%, -50%); animation: tp-orbit-counter 32s linear infinite; }
.tp-orbit-counter.is-paused { animation-play-state: paused; }
.tp-slot-anchor { position: relative; display: inline-flex; flex-direction: column; align-items: center; }
.tp-detached-cta-wrap { position: absolute; bottom: calc(100% + 2px); left: 50%; transform: translateX(-50%); z-index: 12; }
.tp-detached-cta { padding: 2px 9px; border-radius: 999px; font-family: inherit; font-size: 10px; font-weight: 800; line-height: 1.2; letter-spacing: 0.02em; white-space: nowrap; cursor: pointer; box-shadow: 0 2px 6px rgba(24, 15, 6, 0.45); transition: transform 120ms ease, filter 120ms ease; }
.tp-detached-cta:hover { transform: translateY(-1px); filter: brightness(1.1); }
.tp-detached-cta--equip { border: 1px solid #f2c96c; background: linear-gradient(180deg, #27583e, #153423); color: #bdf8d6; }
.tp-detached-cta--unequip { border: 1px solid #d97a63; background: linear-gradient(180deg, #69271f, #3e1510); color: #ffdfd3; }
@keyframes tp-orbit-wheel { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes tp-orbit-counter { from { transform: translate(-50%, -50%) rotate(0deg); } to { transform: translate(-50%, -50%) rotate(-360deg); } }
@media (prefers-reduced-motion: reduce) { .tp-orbit-wheel, .tp-orbit-counter { animation: none; } }
.tp-right-stack { display: flex; flex-direction: column; gap: 10px; min-height: 0; height: 100%; }
.tp-right-card { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; overflow: hidden; }
.stat-list { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 2px; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
.stat-list::-webkit-scrollbar { display: none; }
.stat-row { display: flex; align-items: center; justify-content: space-between; padding: 5px 6px; border-bottom: 1px solid rgba(178, 138, 67, 0.18); font-size: 12.5px; }
.stat-row:last-child { border-bottom: 0; }
.stat-row__label { color: #d6c5a1; }
.stat-row__val { color: #f7d98a; font-variant-numeric: tabular-nums; }
.auto-passives-block { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(178, 138, 67, 0.28); display: flex; flex-direction: column; gap: 4px; }
.auto-passives-title { margin: 0; font-size: 11.5px; font-weight: 700; color: #f3d796; }
.auto-passives-empty { margin: 0; font-size: 11px; color: #9f9278; }
.auto-passives-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.auto-passive-item { padding: 4px 6px; border-radius: 3px; background: rgba(16, 26, 20, 0.78); border: 1px solid rgba(105, 196, 144, 0.35); display: flex; flex-direction: column; gap: 1px; font-size: 11px; }
.auto-passive-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.auto-passive-badge { font-style: normal; font-size: 9.5px; font-weight: 700; padding: 1px 5px; border-radius: 3px; white-space: nowrap; }
.auto-passive-badge.is-main-only { background: rgba(176, 114, 42, 0.24); border: 1px solid rgba(235, 178, 84, 0.56); color: #ffe299; }
.auto-passive-badge.is-all-slots { background: rgba(105, 196, 144, 0.16); border: 1px solid rgba(105, 196, 144, 0.42); color: #b5f5d0; }
.auto-passive-item strong { color: #96eab9; font-size: 11.5px; }
.auto-passive-item span { color: #c7c0ab; line-height: 1.3; }
.tp-chuthien-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border-radius: 5px; border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(24, 19, 14, 0.9); }
.tp-chuthien-status { font-size: 11.5px; font-weight: 700; color: #ebd6a6; }
.tp-chuthien-toggle-btn { padding: 4px 10px; border-radius: 999px; border: 1px solid #d4a853; background: linear-gradient(180deg, #27583e, #153423); color: #d8fbe6; font-family: inherit; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.tp-chuthien-toggle-btn.is-active { border-color: #d97a63; background: linear-gradient(180deg, #69271f, #3e1510); color: #ffdfd3; }
</style>
