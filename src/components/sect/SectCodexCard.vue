<script setup lang="ts">
// Enrolled Sect Sanctum Heart Method & Martial Codex unlock list (v3.3 + Wave 36).
// Displays real V3 scrolls from xinfaCatalogV3 with concise cost inline and full rank/branch rules on hover tooltip.
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import { useTooltip, type WuxiaTooltipLine } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import type { SectRankDuty, SectV3ScrollCodexEntry } from '@/core/sect/MartialSectKit'
import type { XinfaQuality } from '@/core/xinfa/XinfaContracts'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import SectOrnateFrame from './SectOrnateFrame.vue'
import type { SectFrameVariant } from './sectPresentationThemes'

interface Props {
  v3CodexScrolls?: readonly SectV3ScrollCodexEntry[]
  ownedV3ScrollIds?: readonly string[]
  contribution?: number
  currentRankIndex?: number
  ranks?: readonly SectRankDuty[]
  activeBranch?: string | null
  codexBookIcon: string
  titleText?: string
  frameVariant?: SectFrameVariant
  plaqueStyle?: 'ornate' | 'clean'
  paperBgUrl?: string
}

const props = withDefaults(defineProps<Props>(), {
  v3CodexScrolls: () => [],
  ownedV3ScrollIds: () => [],
  contribution: 0,
  currentRankIndex: 0,
  ranks: () => [],
  activeBranch: null,
  titleText: undefined,
  frameVariant: 'gold',
  plaqueStyle: 'ornate',
  paperBgUrl: undefined,
})

const emit = defineEmits<{ (e: 'action', payload: SectPanelAction): void }>()
const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const ownedScrollSet = computed(() => new Set(props.ownedV3ScrollIds ?? []))

function resolveScrollRarity(quality: XinfaQuality | number | undefined): EquipmentRarity {
  if (!quality || quality <= 1) return 'common'
  if (quality === 2) return 'uncommon'
  if (quality === 3) return 'rare'
  if (quality === 4) return 'epic'
  return 'legendary'
}

const v3Entries = computed(() =>
  (props.v3CodexScrolls ?? []).map((entry) => {
    const def = XINFA_SCROLLS_BY_ID.get(entry.scrollId)
    const reqRank = props.ranks?.[entry.requiredRankIndex]
    const learned = ownedScrollSet.value.has(entry.scrollId)
    const meetsRank = (props.currentRankIndex ?? 0) >= entry.requiredRankIndex
    const meetsBranch = !entry.requiredBranch || props.activeBranch === entry.requiredBranch
    const meetsContrib = (props.contribution ?? 0) >= entry.contributionCost
    return {
      entry,
      name: def ? tr(def.nameKey) : entry.scrollId,
      rarity: resolveScrollRarity(def?.quality),
      isMartialSkill: def?.manualCategory === 'martial_skill',
      chuThienPerSec: def?.chuThienPerSec ?? 0,
      bookIcon: def ? wuxiaXinfaBookUrl(def.primaryPianxiang, def.scrollId) : props.codexBookIcon,
      reqRankLabel: reqRank ? tr(`sects.ranks.${reqRank.rankId}`) : `#${entry.requiredRankIndex + 1}`,
      learned,
      meetsRank,
      meetsBranch,
      meetsContrib,
      canUnlock: !learned && meetsRank && meetsBranch && meetsContrib,
    }
  }),
)

const totalCodexCount = computed(() => v3Entries.value.length)
const learnedCodexCount = computed(() => v3Entries.value.filter((item) => item.learned).length)
const isXuanPaper = computed(() => props.frameVariant === 'xuan_paper')
const isOrnatePlaque = computed(() => props.plaqueStyle === 'ornate')

const learnedBadgeText = computed(() =>
  te('sects.short.learnedBadge') ? t('sects.short.learnedBadge') : 'Đã Học',
)
const linhHoiShortText = computed(() =>
  te('sects.short.linhHoiBtn') ? t('sects.short.linhHoiBtn') : 'Lĩnh Hội',
)
const contribUnitText = computed(() =>
  te('sects.short.contribUnit') ? t('sects.short.contribUnit') : 'Cống Hiến',
)

function showCodexTooltip(ev: MouseEvent | FocusEvent, item: (typeof v3Entries.value)[number]): void {
  const el = ev.currentTarget as HTMLElement | null
  const lines: WuxiaTooltipLine[] = [
    {
      text: tr('sects.sanctum.codexCostAndRank', {
        cost: item.entry.contributionCost,
        rank: item.reqRankLabel,
      }),
      literal: true,
    },
  ]
  if (!item.isMartialSkill && item.chuThienPerSec > 0) {
    lines.push({
      text: `+${item.chuThienPerSec.toFixed(2)}/s Chu Thiên`,
      literal: true,
    })
  }
  if (!item.meetsBranch) {
    lines.push({
      text: tr('sects.errors.branch_locked'),
      literal: true,
    })
  } else if (!item.learned && !item.meetsRank) {
    lines.push({
      text: tr('sects.errors.insufficient_sect_rank'),
      literal: true,
    })
  }
  showTooltip(el, {
    title: item.name,
    badge: tr(
      item.isMartialSkill
        ? 'v3.xinfa.ui.manualCategories.martialShort'
        : 'v3.xinfa.ui.manualCategories.heartShort',
    ),
    descriptionLines: lines,
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <article class="s-card s-card--codex">
    <SectOrnateFrame
      :variant="frameVariant"
      :plaque-title="isOrnatePlaque ? (titleText || t('sects.sanctum.codexCardTitle')) : undefined"
      :plaque-badge="isOrnatePlaque ? `${learnedCodexCount}/${totalCodexCount}` : undefined"
      :plaque-badge-test-id="isOrnatePlaque ? 'sect-codex-count' : undefined"
      :paper-bg-url="paperBgUrl"
      compact
      class="codex-frame"
    >
      <div v-if="!isOrnatePlaque" class="codex-clean-head">
        <h4 class="codex-heading">{{ titleText || t('sects.sanctum.codexCardTitle') }}</h4>
        <span class="codex-count-badge" data-testid="sect-codex-count">
          {{ learnedCodexCount }}/{{ totalCodexCount }}
        </span>
      </div>

      <div class="codex-scroll" :class="{ 'is-xuan': isXuanPaper }" data-testid="sect-codex-scroll">
        <div
          v-for="item in v3Entries"
          :key="item.entry.scrollId"
          class="codex-row"
          :class="{ 'is-xuan': isXuanPaper }"
          :data-testid="`sect-v3-codex-${item.entry.scrollId}`"
          tabindex="0"
          @mouseenter="showCodexTooltip($event, item)"
          @focus="showCodexTooltip($event, item)"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <div class="codex-book-tile" :class="{ 'is-xuan': isXuanPaper }">
            <SlotView
              variant="item"
              size="sm"
              fill-container
              suppress-tooltip
              :rarity="item.rarity"
              :icon="item.bookIcon"
              :label="item.name"
              class="codex-book-slot"
            />
          </div>

          <div class="codex-copy">
            <strong class="codex-title">{{ item.name }}</strong>
            <div class="codex-meta-line">
              <span
                class="codex-cat-pill"
                :class="[item.isMartialSkill ? 'is-martial' : 'is-heart', { 'is-xuan': isXuanPaper }]"
                :data-testid="`sect-codex-cat-${item.entry.scrollId}`"
              >
                {{
                  tr(
                    item.isMartialSkill
                      ? 'v3.xinfa.ui.manualCategories.martialShort'
                      : 'v3.xinfa.ui.manualCategories.heartShort',
                  )
                }}
              </span>
              <span class="codex-cost-txt">
                {{ item.entry.contributionCost }} {{ contribUnitText }}
              </span>
            </div>
          </div>

          <span
            v-if="item.learned"
            class="learned-tag"
            :class="{ 'is-xuan': isXuanPaper }"
            :data-testid="`sect-v3-learned-${item.entry.scrollId}`"
          >
            {{ learnedBadgeText }}
          </span>
          <button
            v-else
            type="button"
            class="codex-unlock-btn"
            :class="{ 'is-xuan': isXuanPaper }"
            :disabled="!item.canUnlock"
            :data-testid="`btn-linh-hoi-${item.entry.scrollId}`"
            @click="emit('action', { kind: 'unlock_v3_scroll', scrollId: item.entry.scrollId })"
          >
            {{ linhHoiShortText }}
          </button>
        </div>
      </div>
    </SectOrnateFrame>
  </article>
</template>

<style scoped>
.s-card--codex { position: relative; z-index: 1; grid-area: codex; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.codex-frame { flex: 1 1 auto; }
.codex-clean-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 5px; border-bottom: 1px solid rgba(36, 44, 56, 0.2); }
.codex-heading { margin: 0; font-size: 13.5px; font-weight: 700; color: inherit; }
.codex-count-badge { padding: 1px 8px; border-radius: 999px; border: 1px solid rgba(36, 44, 56, 0.28); background: rgba(24, 32, 42, 0.08); color: #161b22; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; flex-shrink: 0; }

.codex-scroll { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; padding-right: 4px; scrollbar-width: thin; scrollbar-color: var(--sect-border, #b28a43) rgba(0, 0, 0, 0.22); }
.codex-scroll.is-xuan { gap: 4px; scrollbar-color: #6b7685 rgba(20, 28, 38, 0.08); }
.codex-scroll > * { flex-shrink: 0; }

.codex-row { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 4px; border: 1px solid rgba(215, 158, 52, 0.34); background: linear-gradient(180deg, rgba(24, 17, 9, 0.62), rgba(14, 10, 5, 0.74)); transition: border-color 140ms ease; }
.codex-row:hover { border-color: rgba(235, 185, 88, 0.72); }
.codex-row.is-xuan { padding: 4px 8px; border-color: rgba(36, 44, 56, 0.22); background: rgba(255, 255, 255, 0.36); }
.codex-row.is-xuan:hover { border-color: rgba(36, 44, 56, 0.46); background: rgba(255, 255, 255, 0.52); }

.codex-book-tile { width: 34px; height: 34px; flex-shrink: 0; }
.codex-book-tile.is-xuan { width: 32px; height: 32px; }
.codex-book-slot { padding: 2px; }
.codex-book-slot :deep(.wx-slot__img) { width: 82%; height: 82%; object-fit: cover; border-radius: 3px; }

.codex-copy { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.codex-title { font-size: 12.5px; line-height: 1.25; color: var(--sect-text, #f7ebd0); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.codex-row.is-xuan .codex-title { color: #161b22; }
.codex-meta-line { display: flex; align-items: center; gap: 6px; min-width: 0; }
.codex-cost-txt { font-size: 10.5px; color: var(--sect-muted, #cbb88f); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.codex-row.is-xuan .codex-cost-txt { color: #4b5563; }

.codex-cat-pill { padding: 1px 6px; border-radius: 3px; font-size: 9.5px; font-weight: 700; white-space: nowrap; flex-shrink: 0; border: 1px solid rgba(178, 138, 67, 0.45); }
.codex-cat-pill.is-heart { background: rgba(24, 58, 43, 0.78); color: #9cf0c6; border-color: rgba(82, 183, 136, 0.55); }
.codex-cat-pill.is-martial { background: rgba(74, 34, 22, 0.82); color: #f8cfb2; border-color: rgba(201, 119, 77, 0.55); }
.codex-cat-pill.is-xuan.is-heart { background: rgba(33, 128, 100, 0.14); color: #145c46; border-color: rgba(33, 128, 100, 0.42); }
.codex-cat-pill.is-xuan.is-martial { background: rgba(154, 104, 34, 0.14); color: #704210; border-color: rgba(154, 104, 34, 0.42); }

.learned-tag { min-width: 68px; padding: 4px 10px; border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.32); background: rgba(28, 22, 14, 0.86); color: #c2b18d; font-size: 11px; font-weight: 700; text-align: center; white-space: nowrap; flex-shrink: 0; }
.learned-tag.is-xuan { border-color: rgba(40, 48, 58, 0.24); background: rgba(212, 220, 228, 0.72); color: #505b68; }

.codex-unlock-btn { min-width: 68px; height: 27px; padding: 0 10px; border-radius: 4px; border: 1px solid #d79e34; background: linear-gradient(180deg, #986b24 0%, #634213 100%); color: #ffeaad; font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-size: 11.5px; font-weight: 700; white-space: nowrap; flex-shrink: 0; cursor: pointer; transition: transform 120ms ease, opacity 140ms ease; }
.codex-unlock-btn:not(:disabled):hover { transform: translateY(-1px); }
.codex-unlock-btn:disabled { opacity: 0.46; cursor: not-allowed; }
.codex-unlock-btn.is-xuan { border-color: #b48532; background: linear-gradient(180deg, #eed28e 0%, #c69842 100%); color: #241706; }
</style>
