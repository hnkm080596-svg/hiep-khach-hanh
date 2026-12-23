<script setup lang="ts">
// Tab 2 (Tam Phap): Codex Grid | Fixed-Viewport Zero-Pan/Zero-Zoom 5-Tier DAG + Bottom-Right Lotus Tan Cong | Noi Thi Inspector.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getActivePinia } from 'pinia'
import ConfirmModal from '@/components/common/ConfirmModal.vue'
import { useWorldHudStore } from '@/stores/worldHudStore'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { TalentNodeDef, XinfaLearningJob } from '@/core/xinfa/XinfaContracts'
import { wuxiaBackdropUrl, wuxiaSealIconUrl } from '@/ui/wuxiaChrome'
import TamPhapCodexSidebar from './TamPhapCodexSidebar.vue'
import TamPhapNodeInspector from './TamPhapNodeInspector.vue'
import TamPhapTreeNode from './TamPhapTreeNode.vue'
import {
  buildTamPhapConditionCtx,
  buildTamPhapConditionLines,
  buildTamPhapNodeTooltipPayload,
  formatTamPhapNodeStatusLabel,
  formatTamPhapNodeSubText,
  resolveTamPhapEdgeState,
  resolveTamPhapNodeStatus,
  resolveTamPhapNodeVisual,
  resolveTamPhapStartBlockedReason,
  type TamPhapNodeStatus,
} from './tamPhapTreeVisuals'
import {
  computeDagNodeLayout,
  computeLearningJobProgress,
  DAG_VIEW_H,
  DAG_VIEW_W,
  findXinfaScrollDef,
  getGraphNodeLevel,
  getGraphRootLevel,
  parseXinfaUiState,
} from './tamPhapViewModel'

interface Props {
  v3Contracts: V3OwnerUiContractsBundle
  activeSectId: string | null
  nowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'v3Action', cmd: V3KernelAction): void }>()

const { t, te } = useI18n()
const sepDot = ' \u00b7 '
const ui = computed(() => parseXinfaUiState(props.v3Contracts))
const insightCurrent = computed(() => props.v3Contracts.hudHeaderAndPools.insightCurrent)
const combatExpCurrent = computed(() => props.v3Contracts.hudHeaderAndPools.combatExp ?? 0)
const tanCongIconUrl = wuxiaSealIconUrl('tan-cong')
const treeBgUrl = `url('${wuxiaBackdropUrl('tamphap-tree-bg')}')`
const tanCongImgFailed = ref(false)

const selectedScrollId = ref<string | null>(null)
const selectedNodeId = ref<string>('')

function pickPreferredOwnedScrollId(): string | null {
  const ownedSet = new Set(ui.value.ownedScrollIds)
  if (ownedSet.size === 0) return null
  if (selectedScrollId.value && ownedSet.has(selectedScrollId.value) && findXinfaScrollDef(selectedScrollId.value)) {
    return selectedScrollId.value
  }
  const activeOwned = ui.value.activeLearningJobs.find((j) => ownedSet.has(j.scrollId))?.scrollId
  if (activeOwned && findXinfaScrollDef(activeOwned)) return activeOwned
  if (ui.value.mainScrollId && ownedSet.has(ui.value.mainScrollId) && findXinfaScrollDef(ui.value.mainScrollId)) {
    return ui.value.mainScrollId
  }
  for (const id of ui.value.ownedScrollIds) {
    if (findXinfaScrollDef(id)) return id
  }
  return null
}

watch(
  () => ui.value.ownedScrollIds,
  () => {
    selectedScrollId.value = pickPreferredOwnedScrollId()
  },
  { immediate: true },
)

const selectedScroll = computed(() => (selectedScrollId.value ? findXinfaScrollDef(selectedScrollId.value) : null))
const selectedGraph = computed(() =>
  selectedScroll.value ? ui.value.scrollGraphsById[selectedScroll.value.scrollId] : undefined,
)
const selectedScrollRootLevel = computed(() =>
  selectedScroll.value ? getGraphRootLevel(selectedScroll.value, selectedGraph.value) : 0,
)
const dagLayout = computed(() => computeDagNodeLayout(selectedScroll.value?.nodes ?? []))
const positionedNodes = computed(() => dagLayout.value.positionedNodes)
const paintNodes = computed(() => [...positionedNodes.value].sort((a, b) => b.yPx - a.yPx))

watch(
  selectedScroll,
  (scroll) => {
    if (!scroll) {
      selectedNodeId.value = ''
      return
    }
    const activeJob = ui.value.activeLearningJobs.find((j) => j.scrollId === scroll.scrollId)
    if (activeJob) {
      selectedNodeId.value = activeJob.nodeId
      return
    }
    if (!scroll.nodes.some((n) => n.nodeId === selectedNodeId.value)) {
      selectedNodeId.value = scroll.nodes[0]?.nodeId ?? ''
    }
  },
  { immediate: true },
)

const selectedPlacedNode = computed(
  () => positionedNodes.value.find((p) => p.node.nodeId === selectedNodeId.value) ?? positionedNodes.value[0] ?? null,
)
const selectedNode = computed<TalentNodeDef | null>(() => selectedPlacedNode.value?.node ?? null)
const conditionCtx = computed(() => buildTamPhapConditionCtx(props.v3Contracts))

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : fallback
}

function getActiveJobForNode(scrollId: string, nodeId: string): XinfaLearningJob | null {
  return ui.value.activeLearningJobs.find((j) => j.scrollId === scrollId && j.nodeId === nodeId) ?? null
}

function resolveNodeStatus(node: TalentNodeDef): TamPhapNodeStatus {
  if (!selectedScroll.value) return 'locked'
  return resolveTamPhapNodeStatus({
    node,
    scrollId: selectedScroll.value.scrollId,
    nodeLevels: selectedGraph.value?.nodeLevels ?? {},
    activeLearningJobs: ui.value.activeLearningJobs,
    ctx: conditionCtx.value,
  })
}

function toTreeNodeStatus(status: TamPhapNodeStatus): 'learned' | 'learning' | 'available' | 'locked' {
  return status === 'partial' ? 'available' : status
}

function resolveEdgeState(fromNodeId: string, toNodeId: string) {
  if (!selectedScroll.value) return 'locked'
  return resolveTamPhapEdgeState({
    fromNodeId,
    toNodeId,
    scrollId: selectedScroll.value.scrollId,
    nodeLevels: selectedGraph.value?.nodeLevels ?? {},
    activeLearningJobs: ui.value.activeLearningJobs,
  })
}

const isOwned = computed(() =>
  Boolean(selectedScroll.value && ui.value.ownedScrollIds.includes(selectedScroll.value.scrollId)),
)
// Leaving a sect never blocks owned/learned Heart Methods; only Tan Cong forgets a scroll.
const isSectBlocked = computed(() => false)

function getBlockedReasonForNode(node: TalentNodeDef | null): string | null {
  if (!selectedScroll.value) return null
  return resolveTamPhapStartBlockedReason({
    node,
    scroll: selectedScroll.value,
    isOwned: isOwned.value,
    isSectBlocked: isSectBlocked.value,
    nodeLevels: selectedGraph.value?.nodeLevels ?? {},
    ctx: conditionCtx.value,
    activeJobsCount: ui.value.activeLearningJobs.length,
    maxParallelLearningSlots: ui.value.maxParallelLearningSlots,
    effectiveWuXing: ui.value.effectiveWuXingForLearning,
    wuXingDiscountRate: ui.value.wuXingDiscountRate,
    insightCurrent: insightCurrent.value,
    combatExpCurrent: combatExpCurrent.value,
    skillCastCountsById: ui.value.skillCastCountsById,
    tr,
    te,
  })
}

function canStartNodeNow(node: TalentNodeDef): boolean {
  const st = resolveNodeStatus(node)
  return (st === 'available' || st === 'partial') && getBlockedReasonForNode(node) === null
}

function buildNodeSubText(node: TalentNodeDef): string {
  if (!selectedScroll.value) return ''
  return formatTamPhapNodeSubText({
    node,
    scrollTier: selectedScroll.value.tier,
    currentLevel: getGraphNodeLevel(selectedGraph.value, node.nodeId),
    status: resolveNodeStatus(node),
    activeJob: getActiveJobForNode(selectedScroll.value.scrollId, node.nodeId),
    effectiveWuXing: ui.value.effectiveWuXingForLearning,
    wuXingDiscountRate: ui.value.wuXingDiscountRate,
    nowMs: props.nowMs,
    sepDot,
    tr,
    te,
  })
}

function buildNodeTooltipBadge(node: TalentNodeDef): string {
  if (!selectedScroll.value) return ''
  const st = resolveNodeStatus(node)
  const label = formatTamPhapNodeStatusLabel(st, tr, te)
  if (st === 'learning') {
    const job = getActiveJobForNode(selectedScroll.value.scrollId, node.nodeId)
    if (job) return `${label} (${computeLearningJobProgress(job, props.nowMs).progressPct}%)`
  }
  return label
}

function buildNodeTooltip(node: TalentNodeDef) {
  return buildTamPhapNodeTooltipPayload({
    node,
    manualCategory: selectedScroll.value?.manualCategory,
    scrollTier: selectedScroll.value?.tier,
    currentLevel: getGraphNodeLevel(selectedGraph.value, node.nodeId),
    status: resolveNodeStatus(node),
    effectiveWuXing: ui.value.effectiveWuXingForLearning,
    wuXingDiscountRate: ui.value.wuXingDiscountRate,
    insightCurrent: insightCurrent.value,
    combatExpCurrent: combatExpCurrent.value,
    skillCastCountsById: ui.value.skillCastCountsById,
    tr,
    te,
  })
}

const activeJobOnSelectedNode = computed(() =>
  selectedScroll.value && selectedNode.value
    ? getActiveJobForNode(selectedScroll.value.scrollId, selectedNode.value.nodeId)
    : null,
)
const selectedNodeVisual = computed(() =>
  selectedPlacedNode.value && selectedScroll.value
    ? resolveTamPhapNodeVisual(selectedPlacedNode.value.node, selectedScroll.value, selectedPlacedNode.value.depth)
    : null,
)
const selectedConditionLines = computed(() =>
  selectedNode.value && selectedScroll.value
    ? buildTamPhapConditionLines({
        node: selectedNode.value,
        scroll: selectedScroll.value,
        nodeLevels: selectedGraph.value?.nodeLevels ?? {},
        ctx: conditionCtx.value,
        tr,
      })
    : [],
)

const selectedNodeLevel = computed(() =>
  selectedNode.value ? getGraphNodeLevel(selectedGraph.value, selectedNode.value.nodeId) : 0,
)

const confirmTanCongOpen = ref(false)
const inCombat = computed(() => {
  try {
    return getActivePinia() ? Boolean(useWorldHudStore().isInCombat) : false
  } catch {
    return false
  }
})
const canTanCong = computed(() => {
  if (!selectedScroll.value || inCombat.value) return false
  const g = selectedGraph.value
  const hasNodes = Boolean(g && Object.values(g.nodeLevels).some((lv) => lv > 0))
  const hasCompleted = Boolean(
    g && (hasNodes || g.netPaidInsight > 0 || (g.netPaidCombatExp ?? 0) > 0),
  )
  return hasCompleted || ui.value.activeLearningJobs.some((j) => j.scrollId === selectedScroll.value!.scrollId)
})

const emptyLibraryText = computed(() =>
  trFallback('v3.xinfa.ui.emptyOwnedLibrary', 'Chưa sở hữu bí kíp phù hợp bộ lọc.'),
)
const needPrefixText = computed(() => trFallback('v3.xinfa.ui.needPrefix', 'Cần:'))

const startBlockedReason = computed<string | null>(() => getBlockedReasonForNode(selectedNode.value))

function handleConfirmTanCong(): void {
  const scrollId = selectedScroll.value?.scrollId
  confirmTanCongOpen.value = false
  if (!scrollId || inCombat.value) return
  emit('v3Action', { kind: 'xinfa_v3.tan_cong_scroll', scrollId })
}
</script>

<template>
  <div class="tp-tree-grid" data-testid="xinfa-skill-tree-tab">
    <TamPhapCodexSidebar
      mode="tam_phap"
      :owned-scroll-ids="ui.ownedScrollIds"
      :graphs-by-id="ui.scrollGraphsById"
      :active-learning-jobs="ui.activeLearningJobs"
      :main-scroll-id="ui.mainScrollId"
      :sub-scroll-ids="ui.subScrollIds"
      :selected-scroll-id="selectedScroll?.scrollId ?? null"
      :active-sect-id="activeSectId"
      :now-ms="nowMs"
      @select-scroll="selectedScrollId = $event"
    />

    <WuxiaCard
      as="article"
      class="tp-tree-card"
      :title="selectedScroll ? tr(selectedScroll.nameKey) : tr('v3.xinfa.ui.tabTamPhap')"
      data-testid="tp-tree-stage"
    >
      <div class="tp-tree-viewport" :style="{ '--tp-tree-bg': treeBgUrl }">
        <div v-if="!selectedScroll" class="tp-tree-empty" data-testid="tp-tree-empty">
          {{ emptyLibraryText }}
        </div>
        <template v-else>
          <div class="tp-tree-graph">
            <svg
              class="tp-tree-edges"
              :viewBox="`0 0 ${DAG_VIEW_W} ${DAG_VIEW_H}`"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <g
                v-for="edge in dagLayout.edges"
                :key="edge.key"
                :class="['skill-edge', `edge--${resolveEdgeState(edge.fromNodeId, edge.toNodeId)}`]"
              >
                <line
                  class="edge-line"
                  :x1="edge.fromX"
                  :y1="edge.fromY"
                  :x2="edge.toX"
                  :y2="edge.toY"
                  vector-effect="non-scaling-stroke"
                />
                <line
                  v-if="resolveEdgeState(edge.fromNodeId, edge.toNodeId) === 'learned' || resolveEdgeState(edge.fromNodeId, edge.toNodeId) === 'learning'"
                  class="edge-flow"
                  :x1="edge.fromX"
                  :y1="edge.fromY"
                  :x2="edge.toX"
                  :y2="edge.toY"
                  pathLength="100"
                  vector-effect="non-scaling-stroke"
                />
              </g>
            </svg>

            <TamPhapTreeNode
              v-for="placed in paintNodes"
              :key="placed.node.nodeId"
              class="tp-positioned-node"
              :style="{ left: `${placed.leftPct}%`, top: `${placed.topPct}%` }"
              :node-id="placed.node.nodeId"
              :status="toTreeNodeStatus(resolveNodeStatus(placed.node))"
              :unlocked="getGraphNodeLevel(selectedGraph, placed.node.nodeId) >= 1"
              :selected="selectedNode?.nodeId === placed.node.nodeId"
              :can-start-now="canStartNodeNow(placed.node)"
              :frame-kind="resolveTamPhapNodeVisual(placed.node, selectedScroll, placed.depth).frameKind"
              :icon-url="resolveTamPhapNodeVisual(placed.node, selectedScroll, placed.depth).iconUrl"
              :label="tr(placed.node.nameKey)"
              :sub-text="buildNodeSubText(placed.node)"
              :tooltip-title="tr(placed.node.nameKey)"
              :tooltip-desc="buildNodeTooltip(placed.node).description"
              :tooltip-desc-lines="buildNodeTooltip(placed.node).descriptionLines"
              :tooltip-badge="buildNodeTooltipBadge(placed.node)"
              :tooltip-resources-title="needPrefixText"
              :tooltip-resources="buildNodeTooltip(placed.node).resources"
              :learning-progress="
                resolveNodeStatus(placed.node) === 'learning' && getActiveJobForNode(selectedScroll.scrollId, placed.node.nodeId)
                  ? computeLearningJobProgress(getActiveJobForNode(selectedScroll.scrollId, placed.node.nodeId)!, nowMs)
                  : null
              "
              @select="selectedNodeId = $event"
            />
          </div>

          <button
            type="button"
            class="tan-cong-icon-btn"
            :disabled="!canTanCong"
            :title="tr('v3.xinfa.ui.tanCongTooltip')"
            :aria-label="tr('v3.xinfa.ui.tanCongShort')"
            data-testid="btn-v3-tan-cong"
            @click="confirmTanCongOpen = true"
          >
            <img
              v-if="!tanCongImgFailed"
              class="tan-cong-icon-img"
              :src="tanCongIconUrl"
              alt=""
              @error="tanCongImgFailed = true"
            />
            <svg v-else class="tan-cong-lotus-svg" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="9" r="3.4" fill="currentColor" />
              <path d="M18 14c-3.8 0-6.2 2.4-6.8 6.4l2.9 1.3c1-1.9 2.2-2.8 3.9-2.8s2.9.9 3.9 2.8l2.9-1.3c-.6-4-3-6.4-6.8-6.4Z" fill="currentColor" />
              <path d="M9.5 23.6c0 2.1 3.7 3.8 8.5 3.8s8.5-1.7 8.5-3.8c-1.8-.9-4.7-1.4-8.5-1.4s-6.7.5-8.5 1.4Z" fill="currentColor" />
              <path d="M6.5 28.4c3.4 1.6 7.4 2.4 11.5 2.4s8.1-.8 11.5-2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity="0.72" />
            </svg>
            <span class="sr-only">{{ tr('v3.xinfa.ui.tanCongShort') }}</span>
          </button>
        </template>
      </div>
    </WuxiaCard>

    <TamPhapNodeInspector
      :scroll="selectedScroll"
      :selected-node="selectedNode"
      :selected-node-icon-url="selectedNodeVisual?.iconUrl"
      :current-level="selectedNodeLevel"
      :root-level="selectedScrollRootLevel"
      :node-status="selectedNode ? resolveNodeStatus(selectedNode) : 'locked'"
      :condition-lines="selectedConditionLines"
      :active-job="activeJobOnSelectedNode"
      :wu-xing="ui.effectiveWuXingForLearning"
      :wu-xing-discount-rate="ui.wuXingDiscountRate"
      :insight-current="insightCurrent"
      :combat-exp-current="combatExpCurrent"
      :skill-cast-counts-by-id="ui.skillCastCountsById"
      :start-blocked-reason="startBlockedReason"
      :now-ms="nowMs"
      @v3-action="emit('v3Action', $event)"
    />
    <ConfirmModal
      :open="confirmTanCongOpen"
      :title="tr('v3.xinfa.ui.tanCongShort')"
      :message="tr('v3.xinfa.ui.tanCongTooltip')"
      danger
      @confirm="handleConfirmTanCong"
      @cancel="confirmTanCongOpen = false"
    />
  </div>
</template>

<style scoped>
.tp-tree-grid { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 0.88fr) minmax(0, 1.24fr) minmax(0, 0.88fr); gap: 14px; }
.tp-tree-card.wx-card--titled { height: 100%; min-height: 0; display: flex; flex-direction: column; padding: 38px 12px 12px; }
.tp-tree-viewport { position: relative; flex: 1; min-height: 0; overflow: hidden; border-radius: 5px; background-color: #151916; background-image: radial-gradient(circle at 50% 48%, rgba(212, 166, 74, 0.05) 0%, rgba(14, 21, 16, 0.14) 60%, rgba(10, 14, 11, 0.34) 100%), var(--tp-tree-bg); background-position: center; background-size: cover; background-repeat: no-repeat; user-select: none; }
.tp-tree-empty { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; text-align: center; color: #cbb992; font-size: 13px; }
.tp-tree-graph { position: absolute; inset: 0; width: 100%; height: 100%; }
.tp-tree-edges { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; z-index: 1; }
.tp-positioned-node { position: absolute; transform: translate(-50%, -50%); z-index: 2; }
.tp-positioned-node:hover, .tp-positioned-node:focus-within, .tp-positioned-node.selected { z-index: 4; }
.skill-edge .edge-line { stroke: #c9a640; stroke-width: 1.8px; opacity: 0.85; }
.skill-edge.edge--locked .edge-line { stroke: #7a6844; opacity: 0.5; }
.skill-edge.edge--learned .edge-line { stroke: #ffd88a; stroke-width: 2.6px; opacity: 1; filter: drop-shadow(0 0 4px #ffbf5e) drop-shadow(0 0 8px rgba(212, 152, 61, 0.56)); }
.skill-edge.edge--learning .edge-line { stroke: #f2b645; stroke-width: 2.3px; opacity: 0.95; filter: drop-shadow(0 0 4px rgba(242, 182, 69, 0.65)); }
.skill-edge .edge-flow { stroke: #fff3cf; stroke-width: 3.4px; stroke-linecap: round; stroke-dasharray: 10 100; animation: edge-flow-run 2.2s linear infinite; filter: drop-shadow(0 0 4px #ffbf5e) drop-shadow(0 0 8px #d4983d); }
.skill-edge.edge--learning .edge-flow { stroke: #ffe08a; animation-duration: 1.5s; }
@keyframes edge-flow-run { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -110; } }

.tan-cong-icon-btn {
  position: absolute; right: 10px; bottom: 10px; z-index: 5; width: 44px; height: 44px; padding: 3px;
  border-radius: 50%; border: 1.5px solid rgba(196, 102, 82, 0.78);
  background: radial-gradient(circle at 40% 35%, rgba(44, 22, 18, 0.96), rgba(14, 11, 10, 0.98));
  color: #f8d8b0; display: grid; place-items: center; overflow: hidden; cursor: pointer;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.56), inset 0 0 8px rgba(0, 0, 0, 0.55);
  transition: transform 140ms ease, border-color 140ms ease, filter 140ms ease;
}
.tan-cong-icon-btn:hover:not(:disabled) { border-color: #f4b77a; transform: scale(1.06); filter: brightness(1.12); }
.tan-cong-icon-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.tan-cong-icon-img { width: 34px; height: 34px; object-fit: contain; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.65)); }
.tan-cong-lotus-svg { width: 24px; height: 24px; object-fit: contain; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (prefers-reduced-motion: reduce) { .skill-edge .edge-flow { animation: none; } }
</style>
