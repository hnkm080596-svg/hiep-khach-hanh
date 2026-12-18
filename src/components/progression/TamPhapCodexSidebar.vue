<script setup lang="ts">
// Left codex grid card shared by Van Hanh and Tam Phap tabs:
// 5 Ngu Tinh icon toggle filters + owned-only SlotView scroll tiles with hover synergy Tooltips and drag support.
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useTooltip } from '@/composables/useTooltip'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import { PIANXIANG_IDS, type PianxiangId } from '@/core/pianxiang/pianxiang'
import type {
  ScrollGraphProgress,
  XinfaLearningJob,
  XinfaScrollDef,
} from '@/core/xinfa/XinfaContracts'
import { wuxiaSealStateIconUrl, wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import {
  ALL_XINFA_SCROLLS,
  computeLearningJobProgress,
  computeScrollChuThienBreakdown,
  getGraphRootLevel,
} from './tamPhapViewModel'
import { buildScrollSynergyTooltip } from './xinfaSynergyTooltip'

interface Props {
  mode: 'van_hanh' | 'tam_phap'
  ownedScrollIds: readonly string[]
  graphsById: Readonly<Record<string, ScrollGraphProgress>>
  activeLearningJobs: readonly XinfaLearningJob[]
  mainScrollId: string | null
  subScrollIds: readonly string[]
  selectedScrollId: string | null
  equippableScrollIds?: readonly string[]
  activeSectId: string | null
  nowMs: number
}

const props = withDefaults(defineProps<Props>(), {
  equippableScrollIds: () => [],
})
const emit = defineEmits<{
  (e: 'selectScroll', scrollId: string): void
  (e: 'dragStartScroll', scrollId: string): void
  (e: 'dragEndScroll'): void
  (e: 'filterChanged'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const natureFilter = ref<'all' | PianxiangId>('all')
const categoryFilter = ref<'all' | 'heart_method' | 'martial_skill'>('all')

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : fallback
}

function resolveScrollRarity(quality: XinfaScrollDef['quality']): EquipmentRarity {
  if (quality >= 5) return 'legendary'
  if (quality === 4) return 'epic'
  if (quality === 3) return 'rare'
  if (quality === 2) return 'uncommon'
  return 'common'
}

function onHoverScroll(el: HTMLElement, scroll: XinfaScrollDef): void {
  showTooltip(el, buildScrollSynergyTooltip(scroll, tr))
}

function onSelectScroll(scrollId: string): void {
  hideTooltip()
  emit('selectScroll', scrollId)
}

function onDragStartTile(event: DragEvent, scrollId: string): void {
  if (props.mode !== 'van_hanh') return
  hideTooltip()
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-hkh-xinfa-scroll', scrollId)
    event.dataTransfer.setData('text/plain', scrollId)
  }
  emit('dragStartScroll', scrollId)
}

function onDragEndTile(): void {
  if (props.mode !== 'van_hanh') return
  emit('dragEndScroll')
}

function toggleNature(px: PianxiangId): void {
  natureFilter.value = natureFilter.value === px ? 'all' : px
  emit('filterChanged')
}

function setCategoryFilter(next: 'all' | 'heart_method' | 'martial_skill'): void {
  categoryFilter.value = next
  emit('filterChanged')
}

function matchesNatureFilter(scroll: XinfaScrollDef, nature: 'all' | PianxiangId): boolean {
  if (nature === 'all') return true
  if (scroll.primaryPianxiang === nature) return true
  return scroll.nodes.some((n) => (n.pianXiangBonus?.[nature] ?? 0) > 0)
}

function getRoleBadge(scroll: XinfaScrollDef): { readonly label: string; readonly kind: 'main' | 'sub' | 'study' | 'learned' | 'martial' } | null {
  const scrollId = scroll.scrollId
  if (props.mode === 'tam_phap') {
    const job = props.activeLearningJobs.find((j) => j.scrollId === scrollId)
    if (job) {
      const { progressPct } = computeLearningJobProgress(job, props.nowMs)
      return { label: `${progressPct}%`, kind: 'study' }
    }
    if (scroll.manualCategory === 'martial_skill') {
      return { label: tr('v3.xinfa.ui.manualCategories.martialShort'), kind: 'martial' }
    }
  }
  if (props.mainScrollId === scrollId) return { label: tr('v3.xinfa.ui.mainRole'), kind: 'main' }
  const subIdx = props.subScrollIds.indexOf(scrollId)
  if (subIdx >= 0) return { label: tr('v3.xinfa.ui.subBadgeShort', { idx: subIdx + 1 }), kind: 'sub' }
  if (props.mode === 'van_hanh') {
    const breakdown = computeScrollChuThienBreakdown(scroll, props.graphsById[scrollId], props.mainScrollId, props.subScrollIds)
    if (breakdown.slotRole === 'learned') {
      return { label: `${Math.round(breakdown.weight * 100)}%`, kind: 'learned' }
    }
  }
  return null
}

const ownedScrolls = computed<readonly XinfaScrollDef[]>(() => {
  const ownedSet = new Set(props.ownedScrollIds)
  return ALL_XINFA_SCROLLS.filter((s) => ownedSet.has(s.scrollId))
})

const heartMethodCount = computed(() => ownedScrolls.value.filter((s) => s.manualCategory !== 'martial_skill').length)
const martialManualCount = computed(() => ownedScrolls.value.filter((s) => s.manualCategory === 'martial_skill').length)
const equippableSet = computed(() => new Set(props.equippableScrollIds))

const filteredScrolls = computed<readonly XinfaScrollDef[]>(() => {
  let pool: readonly XinfaScrollDef[] =
    props.mode === 'van_hanh'
      ? ownedScrolls.value.filter(
          (s) => s.manualCategory !== 'martial_skill' && getGraphRootLevel(s, props.graphsById[s.scrollId]) >= 1,
        )
      : ownedScrolls.value
  if (props.mode === 'tam_phap' && categoryFilter.value !== 'all') {
    pool =
      categoryFilter.value === 'martial_skill'
        ? pool.filter((s) => s.manualCategory === 'martial_skill')
        : pool.filter((s) => s.manualCategory !== 'martial_skill')
  }
  const byNature = pool.filter((s) => matchesNatureFilter(s, natureFilter.value))
  return [...byNature].sort((a, b) => {
    if (b.quality !== a.quality) return b.quality - a.quality
    return a.scrollId.localeCompare(b.scrollId)
  })
})

const emptyStateText = computed(() =>
  props.mode === 'van_hanh'
    ? trFallback('v3.xinfa.ui.emptyLearnedHeartMethods', 'Chưa có Tâm Pháp đạt Khởi Mạch phù hợp bộ lọc.')
    : trFallback('v3.xinfa.ui.emptyOwnedLibrary', 'Chưa sở hữu bí kíp phù hợp bộ lọc.'),
)
</script>

<template>
  <WuxiaCard
    as="article"
    class="tp-left-card"
    :title="mode === 'van_hanh' ? tr('v3.xinfa.ui.learnedTitle') : tr('v3.xinfa.ui.libraryTitle')"
    data-testid="tp-codex-sidebar"
  >
    <div v-if="mode === 'tam_phap'" class="tp-cat-tabs" role="group" data-testid="tp-category-filter">
      <button
        type="button"
        class="tp-cat-btn"
        :class="{ 'is-active': categoryFilter === 'all' }"
        data-testid="tp-cat-all"
        @click="setCategoryFilter('all')"
      >
        {{ tr('v3.xinfa.ui.manualCategories.all', { count: ownedScrolls.length }) }}
      </button>
      <button
        type="button"
        class="tp-cat-btn"
        :class="{ 'is-active': categoryFilter === 'heart_method' }"
        data-testid="tp-cat-heart"
        @click="setCategoryFilter('heart_method')"
      >
        {{ tr('v3.xinfa.ui.manualCategories.heartMethods', { count: heartMethodCount }) }}
      </button>
      <button
        type="button"
        class="tp-cat-btn"
        :class="{ 'is-active': categoryFilter === 'martial_skill' }"
        data-testid="tp-cat-martial"
        @click="setCategoryFilter('martial_skill')"
      >
        {{ tr('v3.xinfa.ui.manualCategories.martialManuals', { count: martialManualCount }) }}
      </button>
    </div>

    <div class="tp-nature-toggles" role="group" :aria-label="tr('v3.char.fiveNaturesShort')" data-testid="tp-nature-filter">
      <button
        v-for="px in PIANXIANG_IDS"
        :key="px"
        type="button"
        class="tp-nature-toggle"
        :class="{ 'is-active': natureFilter === px }"
        :aria-pressed="natureFilter === px"
        :title="tr(`v3.pianxiang.${px}`)"
        :data-testid="`tp-nature-filter-${px}`"
        @click="toggleNature(px)"
      >
        <img
          :src="wuxiaSealStateIconUrl(`pianxiang-${px}`, natureFilter === px ? 'active' : natureFilter !== 'all' ? 'dim' : 'normal')"
          :alt="tr(`v3.pianxiang.${px}`)"
        />
      </button>
    </div>

    <div class="tp-tile-grid" data-testid="tp-scroll-grid">
      <p v-if="filteredScrolls.length === 0" class="tp-tile-empty" data-testid="tp-scroll-empty">
        {{ emptyStateText }}
      </p>
      <SlotView
        v-for="scroll in filteredScrolls"
        :key="scroll.scrollId"
        variant="item"
        :fill-container="true"
        :interactive="true"
        :draggable="mode === 'van_hanh'"
        :suppress-tooltip="true"
        :rarity="resolveScrollRarity(scroll.quality)"
        :icon="wuxiaXinfaBookUrl(scroll.primaryPianxiang, scroll.scrollId)"
        :label="tr(scroll.nameKey)"
        :selected="selectedScrollId === scroll.scrollId"
        :highlighted="equippableSet.has(scroll.scrollId)"
        class="tp-tile"
        :class="{
          'is-equipped': mainScrollId === scroll.scrollId || subScrollIds.includes(scroll.scrollId),
          'is-focused': selectedScrollId === scroll.scrollId,
          'is-equippable-target': equippableSet.has(scroll.scrollId),
        }"
        :data-testid="`tp-tile-${scroll.scrollId}`"
        @click="onSelectScroll(scroll.scrollId)"
        @hover="(el) => onHoverScroll(el, scroll)"
        @leave="hideTooltip"
        @dragstart="(e) => onDragStartTile(e, scroll.scrollId)"
        @dragend="onDragEndTile"
      >
        <template #overlay>
          <span
            v-if="getRoleBadge(scroll)"
            class="tp-tile__badge"
            :class="`tp-tile__badge--${getRoleBadge(scroll)!.kind}`"
          >
            {{ getRoleBadge(scroll)!.label }}
          </span>
          <span class="sr-only">{{ tr(scroll.nameKey) }}</span>
        </template>
      </SlotView>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.tp-left-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  height: 100%;
}

.tp-cat-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  flex: none;
}

.tp-cat-btn {
  padding: 4px 4px;
  border-radius: 3px;
  border: 1px solid rgba(178, 138, 67, 0.42);
  background: rgba(18, 26, 21, 0.85);
  color: #cbb992;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.tp-cat-btn.is-active {
  border-color: #eab94f;
  background: rgba(54, 41, 20, 0.95);
  color: #ffe399;
}

.tp-nature-toggles {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  justify-items: center;
  align-items: center;
  gap: 4px;
  flex: none;
}

.tp-nature-toggle {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  aspect-ratio: 1 / 1;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  box-shadow: none;
  cursor: pointer;
  transition: transform 140ms ease, filter 150ms ease;
}

.tp-nature-toggle img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.tp-nature-toggle:hover {
  transform: translateY(-1px) scale(1.07);
  filter: brightness(1.12);
}

.tp-nature-toggle:focus-visible {
  outline: none;
  transform: translateY(-1px) scale(1.07);
  filter: brightness(1.12) drop-shadow(0 0 4px rgba(242, 202, 107, 0.7));
}

.tp-tile-grid {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: max-content;
  gap: 6px;
  align-content: start;
  padding: 6px 5px 4px 2px;
}

.tp-tile-grid::-webkit-scrollbar {
  display: none;
}

.tp-tile-empty {
  grid-column: 1 / -1;
  margin: 20px 6px;
  padding: 12px 10px;
  border-radius: 4px;
  border: 1px dashed rgba(178, 138, 67, 0.38);
  background: rgba(16, 23, 19, 0.75);
  color: #cbb992;
  font-size: 12px;
  line-height: 1.45;
  text-align: center;
}

.tp-tile {
  width: 100%;
  height: auto;
  aspect-ratio: 1 / 1;
  padding: 2px;
}

.tp-tile.is-equipped {
  filter: drop-shadow(0 0 5px rgba(212, 166, 74, 0.55));
}

.tp-tile.is-equippable-target {
  border-radius: 6px;
  filter: drop-shadow(0 0 8px rgba(110, 232, 162, 0.85));
}

.tp-tile__badge {
  position: absolute;
  top: -4px;
  right: -4px;
  z-index: 5;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.1;
  border: 1px solid rgba(255, 255, 255, 0.25);
  white-space: nowrap;
}

.tp-tile__badge--main {
  background: #9c5b16;
  color: #ffe7a3;
  border-color: #f5cd6d;
}

.tp-tile__badge--sub {
  background: #1d4234;
  color: #9cf0c6;
  border-color: #52b788;
}

.tp-tile__badge--study {
  background: #6b490c;
  color: #ffe588;
  border-color: #ffd166;
}

.tp-tile__badge--learned {
  background: #22303c;
  color: #b7d7f0;
  border-color: #6b9bc3;
}

.tp-tile__badge--martial {
  background: #472016;
  color: #f8cfb2;
  border-color: #c9774d;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
