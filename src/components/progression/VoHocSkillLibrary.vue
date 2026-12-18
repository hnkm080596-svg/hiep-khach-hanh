<script setup lang="ts">
// Left column of Vo Hoc (Items 19 & 22-VoHoc):
// Crisp Filter Bar (All/Vo/Than role tabs + Ngu Tinh pills + Luc Binh dropdown + Hop binh khi toggle),
// pure SlotView grid with M3 corner ink tags, draggable DnD, and slot_first illumination.
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import { useTooltip } from '@/composables/useTooltip'
import { PIANXIANG_IDS, type PianxiangId } from '@/core/pianxiang/pianxiang'
import { WEAPON_MASTERY_KEYS } from '@/core/stats/CompactRealmCaps'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import { wuxiaSealStateIconUrl, wuxiaSkillIconUrl, wuxiaSkillTagUrl } from '@/ui/wuxiaChrome'
import type {
  VoHocInteractionMode,
  VoHocPianxiangFilter,
  VoHocRoleFilter,
  VoHocSkillItemVm,
  VoHocWeaponFilter,
} from './voHocViewModel'
import { buildVoHocSkillTooltip } from './xinfaSynergyTooltip'

const props = withDefaults(
  defineProps<{
    skills: readonly VoHocSkillItemVm[]
    selectedSkillId: string | null
    totalCount?: number
    roleFilter?: VoHocRoleFilter
    pianxiangFilter?: VoHocPianxiangFilter
    weaponFilter?: VoHocWeaponFilter
    onlyMatchingWeapon?: boolean
    interactionMode?: VoHocInteractionMode
    activeSlotKey?: SkillSlotKey | null
  }>(),
  {
    totalCount: undefined,
    roleFilter: 'all',
    pianxiangFilter: 'all',
    weaponFilter: 'all',
    onlyMatchingWeapon: false,
    interactionMode: 'idle',
    activeSlotKey: null,
  },
)

const emit = defineEmits<{
  (e: 'selectSkill', skillId: string): void
  (e: 'equipSkill', slotKey: SkillSlotKey, skillId: string): void
  (e: 'dragSkillStart', skillId: string): void
  (e: 'dragSkillEnd'): void
  (e: 'update:roleFilter', value: VoHocRoleFilter): void
  (e: 'update:pianxiangFilter', value: VoHocPianxiangFilter): void
  (e: 'update:weaponFilter', value: VoHocWeaponFilter): void
  (e: 'update:onlyMatchingWeapon', value: boolean): void
  (e: 'resetFilters'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const vanTagUrl = wuxiaSkillTagUrl('van')

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trOr(key: string, fallback: string): string {
  return te(key) ? t(key) : fallback
}

const roleTabs = computed(() => [
  { id: 'all' as const, label: trOr('v3.voHoc.filterTabs.all', 'T\u1ea5t c\u1ea3') },
  { id: 'slot1' as const, label: trOr('v3.voHoc.filterTabs.vo', 'V\u00f5') },
  { id: 'slot3' as const, label: trOr('v3.voHoc.filterTabs.than', 'Th\u00e2n') },
])

const weaponFilterOptions = computed<readonly WuxiaDropdownOption[]>(() => [
  { value: 'all', label: trOr('v3.voHoc.filterWeaponAll', 'M\u1ecdi binh kh\u00ed') },
  ...WEAPON_MASTERY_KEYS.map((w) => ({ value: w, label: t(`v3.weapons.${w}`) })),
  { value: 'any', label: t('v3.voHoc.weaponAny') },
])

const isFilteredOut = computed(() => props.skills.length === 0 && (props.totalCount ?? 0) > 0)

function isSlotFirstActive(): boolean {
  return (
    props.interactionMode === 'slot_first' &&
    (props.activeSlotKey === 'slot1' || props.activeSlotKey === 'slot3')
  )
}

function isSlotFirstMatch(item: VoHocSkillItemVm): boolean {
  return isSlotFirstActive() && item.slotRole === props.activeSlotKey && item.isLearned && !item.sectLocked
}

function isSlotFirstDimmed(item: VoHocSkillItemVm): boolean {
  return isSlotFirstActive() && item.slotRole !== props.activeSlotKey
}

function togglePianxiang(px: PianxiangId): void {
  emit('update:pianxiangFilter', props.pianxiangFilter === px ? 'all' : px)
}

function onHoverSkill(el: HTMLElement, item: VoHocSkillItemVm): void {
  showTooltip(el, buildVoHocSkillTooltip(item, tr))
}

function onSelectSkill(skillId: string): void {
  hideTooltip()
  emit('selectSkill', skillId)
}

function onQuickEquip(item: VoHocSkillItemVm): void {
  if (!item.isLearned || item.sectLocked) return
  hideTooltip()
  emit('equipSkill', item.slotRole, item.skillId)
}

function onDragStartTile(event: DragEvent, item: VoHocSkillItemVm): void {
  if (!item.isLearned || item.sectLocked) return
  hideTooltip()
  if (event.dataTransfer) {
    event.dataTransfer.setData('text/plain', item.skillId)
    event.dataTransfer.effectAllowed = 'move'
  }
  emit('dragSkillStart', item.skillId)
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <WuxiaCard
    as="aside"
    class="vh-col"
    :title="`${t('v3.voHoc.codexTitle')} (${skills.length})`"
    data-testid="vohoc-skill-library"
  >
    <div class="vh-filter-bar" data-testid="vohoc-filter-bar">
      <div class="vh-filter-row1">
        <div class="vh-role-tabs" role="group" :aria-label="trOr('v3.voHoc.filterRoleLabel', 'Ph\u00e2n lo\u1ea1i chi\u00eau')">
          <button
            v-for="tab in roleTabs"
            :key="tab.id"
            type="button"
            class="vh-role-btn"
            :class="{ 'is-active': roleFilter === tab.id }"
            :aria-pressed="roleFilter === tab.id"
            :data-testid="`vohoc-filter-role-${tab.id}`"
            @click="emit('update:roleFilter', tab.id)"
          >
            {{ tab.label }}
          </button>
        </div>

        <button
          type="button"
          class="vh-match-weapon-btn"
          :class="{ 'is-active': onlyMatchingWeapon }"
          :aria-pressed="onlyMatchingWeapon"
          data-testid="vohoc-filter-matching-weapon"
          @click="emit('update:onlyMatchingWeapon', !onlyMatchingWeapon)"
        >
          {{ onlyMatchingWeapon ? '\u2713 ' : '' }}{{ trOr('v3.voHoc.filterMatchingWeapon', 'H\u1ee3p binh kh\u00ed') }}
        </button>
      </div>

      <div class="vh-filter-row2">
        <div class="vh-nature-pills" role="group" :aria-label="t('v3.char.fiveNaturesShort')">
          <button
            v-for="px in PIANXIANG_IDS"
            :key="px"
            type="button"
            class="vh-nature-pill"
            :class="{ 'is-active': pianxiangFilter === px }"
            :aria-pressed="pianxiangFilter === px"
            :title="t(`v3.pianxiang.${px}`)"
            :data-testid="`vohoc-filter-pianxiang-${px}`"
            @click="togglePianxiang(px)"
          >
            <img
              :src="wuxiaSealStateIconUrl(`pianxiang-${px}`, pianxiangFilter === px ? 'active' : pianxiangFilter !== 'all' ? 'dim' : 'normal')"
              :alt="t(`v3.pianxiang.${px}`)"
            />
          </button>
        </div>

        <WuxiaDropdownButton
          class="vh-weapon-dropdown"
          size="sm"
          :model-value="weaponFilter"
          :options="weaponFilterOptions"
          :label="trOr('v3.voHoc.filterWeaponAll', 'M\u1ecdi binh kh\u00ed')"
          select-test-id="vohoc-filter-weapon"
          @update:model-value="(val) => emit('update:weaponFilter', val as VoHocWeaponFilter)"
        />
      </div>
    </div>

    <div v-if="isFilteredOut" class="vh-empty" data-testid="vohoc-filter-empty">
      <p>{{ trOr('v3.voHoc.filterEmptyHint', 'Kh\u00f4ng c\u00f3 chi\u00eau th\u1ee9c ph\u00f9 h\u1ee3p b\u1ed9 l\u1ecdc.') }}</p>
      <button
        type="button"
        class="vh-reset-filter-btn"
        data-testid="vohoc-reset-filters-btn"
        @click="emit('resetFilters')"
      >
        {{ trOr('v3.voHoc.resetFiltersBtn', '\u0110\u1eb7t l\u1ea1i b\u1ed9 l\u1ecdc') }}
      </button>
    </div>

    <div v-else-if="skills.length === 0" class="vh-empty" data-testid="vohoc-codex-empty">
      {{ t('v3.voHoc.codexEmpty') }}
    </div>

    <div v-else class="vh-slot-grid" data-testid="vohoc-skill-grid">
      <SlotView
        v-for="item in skills"
        :key="item.skillId"
        variant="item"
        :fill-container="true"
        :interactive="true"
        :draggable="item.isLearned && !item.sectLocked"
        :suppress-tooltip="true"
        :icon="wuxiaSkillIconUrl(item.iconName)"
        :label="t(item.nameKey)"
        :selected="selectedSkillId === item.skillId"
        :highlighted="isSlotFirstMatch(item)"
        class="vh-skill-tile"
        :class="{
          'is-equipped': Boolean(item.equippedInSlot),
          'is-mismatch': !item.matchesHeldWeapon && !isSlotFirstMatch(item),
          'is-slot-match': isSlotFirstMatch(item),
          'is-slot-dimmed': isSlotFirstDimmed(item),
        }"
        :data-testid="`vohoc-codex-skill-${item.skillId}`"
        @click="onSelectSkill(item.skillId)"
        @dblclick="onQuickEquip(item)"
        @hover="(el) => onHoverSkill(el, item)"
        @leave="hideTooltip"
        @dragstart="onDragStartTile($event, item)"
        @dragend="emit('dragSkillEnd')"
      >
        <template #overlay>
          <img
            v-if="item.typeTagId"
            class="vh-ink-tag vh-ink-tag--type"
            :src="wuxiaSkillTagUrl(item.typeTagId)"
            :data-tag-id="item.typeTagId"
            alt=""
            aria-hidden="true"
          />
          <img
            v-if="item.equippedInSlot"
            class="vh-ink-tag vh-ink-tag--van"
            :src="vanTagUrl"
            data-tag-id="van"
            alt=""
            aria-hidden="true"
          />
          <span class="sr-only">{{ t(item.nameKey) }}</span>
        </template>
      </SlotView>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.vh-col.wx-card--titled {
  position: relative;
  height: 100%;
  min-height: 0;
  padding: 36px 9px 9px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  clip-path: none;
}

.vh-filter-bar {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 2px;
}

.vh-filter-row1,
.vh-filter-row2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}

.vh-role-tabs {
  display: inline-grid;
  grid-template-columns: repeat(3, auto);
  gap: 3px;
}

.vh-role-btn,
.vh-match-weapon-btn {
  padding: 3px 8px;
  border-radius: 3px;
  border: 1px solid rgba(178, 138, 67, 0.38);
  background: rgba(18, 24, 20, 0.88);
  color: #cbb992;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease, color 140ms ease;
}

.vh-role-btn.is-active {
  border-color: #eab94f;
  background: rgba(58, 43, 20, 0.96);
  color: #ffe399;
}

.vh-match-weapon-btn.is-active {
  border-color: #46b593;
  background: rgba(22, 54, 43, 0.94);
  color: #9ff3d5;
}

.vh-nature-pills {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.vh-nature-pill {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: transform 130ms ease, filter 130ms ease;
}

.vh-nature-pill img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.vh-nature-pill:hover,
.vh-nature-pill:focus-visible {
  outline: none;
  transform: scale(1.1);
  filter: brightness(1.14);
}

.vh-weapon-dropdown {
  flex: 1 1 auto;
  min-width: 98px;
  height: 30px;
}

.vh-weapon-dropdown :deep(.wx-dropdown__button) {
  font-size: 11.5px;
  padding: 0 10px;
}

.vh-empty {
  margin: auto;
  padding: 14px 10px;
  text-align: center;
  font-size: 12px;
  color: #b7a98a;
  line-height: 1.45;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.vh-empty p { margin: 0; }

.vh-reset-filter-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #d4a64a;
  background: rgba(54, 40, 18, 0.9);
  color: #ffe399;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}

.vh-slot-grid {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: max-content;
  gap: 10px 8px;
  align-content: start;
  padding: 8px 6px 6px 6px;
}

.vh-slot-grid::-webkit-scrollbar { display: none; }

.vh-skill-tile {
  width: 100%;
  height: auto;
  aspect-ratio: 1 / 1;
  padding: 3px;
}

.vh-skill-tile.is-equipped {
  filter: drop-shadow(0 0 5px rgba(212, 166, 74, 0.45));
}

.vh-skill-tile.is-mismatch :deep(.wx-slot__content) {
  opacity: 0.56;
  filter: saturate(0.42) brightness(0.84);
}

.vh-skill-tile.is-slot-dimmed {
  opacity: 0.34;
  filter: grayscale(0.75);
}

.vh-skill-tile.is-slot-match {
  filter: drop-shadow(0 0 7px rgba(245, 205, 113, 0.8));
}

.vh-ink-tag {
  position: absolute;
  z-index: 4;
  width: auto;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 1px 1.2px rgba(0, 0, 0, 0.8));
}

.vh-ink-tag--type { height: 31%; max-width: 53%; top: -5px; left: -6px; }
.vh-ink-tag--van { height: 35%; max-width: 42%; top: -6px; right: -6px; z-index: 5; }

.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
