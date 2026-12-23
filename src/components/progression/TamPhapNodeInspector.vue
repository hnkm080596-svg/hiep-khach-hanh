<script setup lang="ts">
// Right inspector card of Tab 2 Tam Phap (Noi Thi):
// Strictly 3-line stacked header with progressive calligraphy medallions, real Tam Dac readiness bar,
// cast-count gate warning, and explicit Thien Phu scope + full description.
import { computed, onBeforeUnmount, onDeactivated, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip, type WuxiaTooltipResourceRow } from '@/composables/useTooltip'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import {
  computeXinfaNodeLevelMultiplier,
  getMartialSkillMasteryTier,
  getXinfaMasteryTier,
  type TalentNodeDef,
  type XinfaLearningJob,
  type XinfaScrollDef,
} from '@/core/xinfa/XinfaContracts'
import { getCombinedSharedPassivesMap } from './tamPhapTreeVisuals'
import { WUXIA_VO_HOC_SEAL, wuxiaSealIconUrl, wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import {
  buildInspectorTierMedalTooltip,
  formatTamPhapNodeStatusLabel,
  resolveSkillCastGate,
  resolveTalentPassiveScopeLabel,
  trWithFallback,
  type NodeConditionLine,
  type TamPhapNodeStatus,
} from './tamPhapTreeVisuals'
import {
  computeLearningJobProgress,
  MARTIAL_SKILL_TIER_FALLBACKS,
  previewNodeLearning,
  XINFA_MASTERY_TIER_FALLBACKS,
} from './tamPhapViewModel'
import { buildNodeMasteryTierTooltip, formatV34TierBonusSummary } from './xinfaSynergyTooltip'
import { resolveV34SkillTierBonus } from '@/data/xinfa/v34SkillTierBonuses'

interface Props {
  scroll: XinfaScrollDef | null
  selectedNode: TalentNodeDef | null
  selectedNodeIconUrl?: string
  currentLevel?: number
  rootLevel?: number
  nodeStatus: TamPhapNodeStatus
  conditionLines?: readonly NodeConditionLine[]
  activeJob: XinfaLearningJob | null
  wuXing: number
  wuXingDiscountRate: number
  insightCurrent?: number
  combatExpCurrent?: number
  skillCastCountsById?: Readonly<Record<string, number>>
  startBlockedReason: string | null
  nowMs: number
}

const props = withDefaults(defineProps<Props>(), {
  selectedNodeIconUrl: undefined,
  currentLevel: 0,
  rootLevel: 0,
  conditionLines: () => [],
  insightCurrent: 0,
  combatExpCurrent: 0,
  skillCastCountsById: () => ({}),
})

const emit = defineEmits<{ (e: 'v3Action', cmd: V3KernelAction): void }>()
const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const tamDacIconUrl = wuxiaSealIconUrl('tam-dac')
const combatExpIconUrl = wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return trWithFallback(tr, te, key, fallback, params)
}

const headerIcon = computed(() => {
  if (props.selectedNodeIconUrl) return props.selectedNodeIconUrl
  if (props.scroll) return wuxiaXinfaBookUrl(props.scroll.primaryPianxiang, props.scroll.scrollId)
  return wuxiaSealIconUrl('tam-dac')
})
const isSelfFramedSeal = computed(() => headerIcon.value.includes('/wuxia-seals/'))
const isHeartMethodRoot = computed(() =>
  Boolean(props.scroll && props.scroll.manualCategory !== 'martial_skill' && props.selectedNode?.isRoot),
)
const isSkillNode = computed(() => Boolean(props.selectedNode?.type === 1))
const isStatNode = computed(() =>
  Boolean(props.selectedNode && !isHeartMethodRoot.value && props.selectedNode.type === 2),
)
const clampedTierLevel = computed<0 | 1 | 2 | 3 | 4 | 5>(() => {
  const n = Math.max(0, Math.min(5, Math.trunc(props.currentLevel)))
  return n as 0 | 1 | 2 | 3 | 4 | 5
})

const headerNameText = computed(() => {
  if (isHeartMethodRoot.value && props.scroll) return tr(props.scroll.nameKey)
  return props.selectedNode ? tr(props.selectedNode.nameKey) : ''
})

const medalIconUrl = computed(() => {
  if (isHeartMethodRoot.value) {
    return `/assets/ui/wuxia-ui/icons/mastery-tiers/xinfa-tier-${clampedTierLevel.value}.png`
  }
  if (isSkillNode.value) {
    return `/assets/ui/wuxia-ui/icons/mastery-tiers/vohoc-tier-${clampedTierLevel.value}.png`
  }
  return null
})

const medalTitleText = computed(() => {
  if (isHeartMethodRoot.value) {
    const tier = getXinfaMasteryTier(clampedTierLevel.value)
    return tier
      ? trFallback(tier.nameKey, XINFA_MASTERY_TIER_FALLBACKS[tier.level])
      : trFallback('v3.xinfa.ui.masteryTierZero', 'Chưa Nhập Môn')
  }
  if (isSkillNode.value) {
    const tier = getMartialSkillMasteryTier(clampedTierLevel.value)
    return tier
      ? trFallback(tier.nameKey, MARTIAL_SKILL_TIER_FALLBACKS[tier.level])
      : trFallback('v3.voHoc.masteryTierZero', 'Chưa Luyện Chiêu')
  }
  return ''
})

const activeProgress = computed(() =>
  props.activeJob ? computeLearningJobProgress(props.activeJob, props.nowMs) : null,
)
const nextTargetLevel = computed(() =>
  props.selectedNode ? Math.min(props.selectedNode.maxLevel, props.currentLevel + 1) : 1,
)
const preview = computed(() =>
  props.selectedNode && props.scroll && props.currentLevel < props.selectedNode.maxLevel
    ? previewNodeLearning(
        props.selectedNode,
        props.wuXing,
        props.wuXingDiscountRate,
        nextTargetLevel.value,
        props.scroll.tier,
      )
    : null,
)

const currentMultiplier = computed(() =>
  props.currentLevel >= 1 ? computeXinfaNodeLevelMultiplier(props.currentLevel) : 1,
)
const isRootCapBlocked = computed(() =>
  Boolean(
    props.selectedNode &&
      !props.selectedNode.isRoot &&
      props.selectedNode.maxLevel > 1 &&
      props.currentLevel < props.selectedNode.maxLevel &&
      props.currentLevel >= props.rootLevel,
  ),
)
const skillCastGate = computed(() =>
  resolveSkillCastGate(props.selectedNode, props.currentLevel, props.skillCastCountsById),
)

const needPrefixText = computed(() => trFallback('v3.xinfa.ui.needPrefix', 'Cần:'))

interface NodeEffectLine {
  readonly text: string
  readonly literal?: boolean
}

function pushRecordEffectLines(
  lines: NodeEffectLine[],
  record: Readonly<Record<string, number | undefined>> | undefined,
  format: (k: string, v: number) => string,
  isLiteral?: (k: string) => boolean,
): void {
  if (!record) return
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === 'number' && v !== 0) lines.push({ text: format(k, v), literal: isLiteral?.(k) })
  }
}

function buildNodeEffectLines(node: TalentNodeDef): readonly NodeEffectLine[] {
  const lines: NodeEffectLine[] = []
  const mult = currentMultiplier.value

  if (node.isRoot && props.scroll && props.scroll.chuThienPerSec > 0) {
    const rate = props.scroll.chuThienPerSec * mult
    lines.push({ text: `${tr('v3.xinfa.ui.permanentChuThienHeader')} +${rate.toFixed(2)}/s` })
  }
  if (node.unlocksSkillId) {
    const skillName = te(`skills.${node.unlocksSkillId}.name`) ? t(`skills.${node.unlocksSkillId}.name`) : node.unlocksSkillId
    lines.push({ text: skillName, literal: true })
    if (node.skillWeaponLock) {
      const weaponText = node.skillWeaponLock === 'any'
        ? tr('v3.voHoc.weaponAny')
        : tr(`v3.weapons.${node.skillWeaponLock}`)
      lines.push({ text: `${tr('v3.voHoc.heldWeaponShort')} ${weaponText}` })
    }
  }
  if (node.unlocksPassiveId) {
    const pDef = getCombinedSharedPassivesMap().get(node.unlocksPassiveId)
    const scopeLabel = resolveTalentPassiveScopeLabel(Boolean(pDef?.mainOnly), tr, te)
    lines.push({
      text: trFallback('v3.xinfa.ui.passiveScopeLine', `Phạm vi: ${scopeLabel}`, { scope: scopeLabel }),
    })
    lines.push({ text: pDef ? tr(pDef.nameKey) : node.unlocksPassiveId, literal: true })
    if (pDef?.descKey && te(pDef.descKey)) lines.push({ text: t(pDef.descKey), literal: true })
  }
  pushRecordEffectLines(
    lines,
    node.flatStats,
    (k, v) => {
      const label = tr(`v3.xinfa.ui.statRows.${k}`)
      const display = k === 'neiLi' && label === 'Nội Lực' ? '[[lc:neiLi]]' : label
      return `${display} +${Number((v * mult).toFixed(1))}`
    },
    (k) => k === 'maxMp',
  )
  pushRecordEffectLines(
    lines,
    node.pctStats,
    (k, v) =>
      `${te(`v3.xinfa.ui.statRows.${k}`) ? t(`v3.xinfa.ui.statRows.${k}`) : k} +${(v * mult * 100).toFixed(1)}%`,
    (k) => k === 'maxMp' || k === 'maxMpPct',
  )
  pushRecordEffectLines(
    lines,
    node.pianXiangBonus,
    (px, v) => `${tr(`v3.pianxiang.${px}`)} +${Number((v * mult).toFixed(1))}`,
  )
  if (lines.length === 0 && props.scroll) {
    lines.push({ text: tr(`v3.pianxiang.${props.scroll.primaryPianxiang}`) })
  }
  return lines
}

function appendNextTierTooltipPreview(
  basePayload: ReturnType<typeof buildInspectorTierMedalTooltip>,
  kind: 'heart_root' | 'martial_skill',
  scroll: XinfaScrollDef,
  node: TalentNodeDef,
  currentLevel: number,
): ReturnType<typeof buildInspectorTierMedalTooltip> {
  if (currentLevel >= 5) return basePayload
  const nextLv = Math.min(5, Math.max(1, currentLevel + 1)) as 1 | 2 | 3 | 4 | 5
  if (kind === 'heart_root') {
    const nextTip = buildNodeMasteryTierTooltip({ scroll, node, tierLevel: nextLv, currentLevel, tr, te })
    const extraLines = (nextTip.descriptionLines ?? []).slice(1)
    if (extraLines.length === 0) return basePayload
    return { ...basePayload, descriptionLines: [...(basePayload.descriptionLines ?? []), ...extraLines] }
  }
  const skillId = node.unlocksSkillId ?? ''
  const bonus = skillId && nextLv >= 2 ? resolveV34SkillTierBonus(skillId, nextLv) : null
  if (!bonus) return basePayload
  const parts = formatV34TierBonusSummary(bonus, tr)
  if (parts.length === 0) return basePayload
  return {
    ...basePayload,
    descriptionLines: [
      ...(basePayload.descriptionLines ?? []),
      { text: tr('v3.xinfa.masteryTierTip.effectPreviewHeader') },
      { text: parts.join(' \u00b7 '), literal: true },
    ],
  }
}

function onHoverTierMedal(event: MouseEvent | FocusEvent, kind: 'heart_root' | 'martial_skill'): void {
  if (!props.scroll || !props.selectedNode) return
  const basePayload = buildInspectorTierMedalTooltip({
    scroll: props.scroll,
    node: props.selectedNode,
    kind,
    currentLevel: props.currentLevel,
    tr,
    te,
  })
  showTooltip(
    event.currentTarget as HTMLElement | null,
    appendNextTierTooltipPreview(basePayload, kind, props.scroll, props.selectedNode, props.currentLevel),
  )
}

function statusText(status: TamPhapNodeStatus): string {
  return formatTamPhapNodeStatusLabel(status, tr, te)
}

function handleStartWrapperClick(): void {
  if (props.startBlockedReason) pushSystemNotification(props.startBlockedReason, 'warning')
}

function onHoverStudyAction(event: MouseEvent | FocusEvent): void {
  if (!props.selectedNode || !preview.value) return
  const resources: WuxiaTooltipResourceRow[] = [
    { label: tr('v3.char.insightLabel'), have: props.insightCurrent, need: preview.value.cost, iconUrl: tamDacIconUrl },
  ]
  if (preview.value.combatExpCost > 0) {
    resources.push({
      label: tr('hud.combatExpLabel'),
      have: props.combatExpCurrent,
      need: preview.value.combatExpCost,
      iconUrl: combatExpIconUrl,
    })
  }
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: headerNameText.value,
    description: props.startBlockedReason ?? tr('v3.xinfa.ui.studyTooltip'),
    resourcesTitle: needPrefixText.value,
    resources,
  })
}

const statusPrefixText = computed(() => trFallback('v3.xinfa.ui.statusPrefix', 'Tình trạng'))
const emptyLibraryText = computed(() =>
  trFallback('v3.xinfa.ui.emptyOwnedLibrary', 'Chưa sở hữu bí kíp phù hợp bộ lọc.'),
)
const castGateWarningText = computed(() => {
  if (!skillCastGate.value || skillCastGate.value.met) return ''
  return trFallback(
    'v3.xinfa.ui.errors.insufficient_skill_casts',
    `Cần thi triển chiêu thức này trong giao tranh ${skillCastGate.value.current}/${skillCastGate.value.required} lần để lĩnh ngộ bậc kế tiếp.`,
    { current: skillCastGate.value.current, required: skillCastGate.value.required },
  )
})
const maxedNoteText = computed(() => {
  if (isStatNode.value) return trFallback('v3.xinfa.ui.statMaxedNote', 'Đã đạt cấp tối đa.')
  if (isSkillNode.value) {
    return trFallback('v3.voHoc.masteryMaxedNote', 'Đã đạt cực cảnh Vô Chiêu Thắng Hữu Chiêu.')
  }
  return tr('v3.xinfa.ui.masteryMaxedNote')
})

const cancelButtonText = computed(() =>
  trFallback('v3.xinfa.ui.cancelLearningShortBtn', 'Hủy Lĩnh Ngộ'),
)

watch([() => props.selectedNode?.nodeId, () => props.scroll?.scrollId], hideTooltip)

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <WuxiaCard as="aside" class="tp-right-tree" :title="tr('v3.char.detailsTitle')" data-testid="tp-node-inspector">
    <header v-if="selectedNode && scroll" class="detail-head">
      <div class="detail-icon-wrap" :class="{ 'is-seal': isSelfFramedSeal }">
        <img :src="headerIcon" :alt="headerNameText" />
      </div>
      <div class="detail-head-copy">
        <h5 class="detail-title" data-testid="tp-inspector-title">{{ headerNameText }}</h5>

        <div
          v-if="medalIconUrl"
          class="detail-medal-line"
          data-testid="tp-mastery-medal"
          tabindex="0"
          @mouseenter="onHoverTierMedal($event, isHeartMethodRoot ? 'heart_root' : 'martial_skill')"
          @focus="onHoverTierMedal($event, isHeartMethodRoot ? 'heart_root' : 'martial_skill')"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <img
            class="detail-medal-img"
            :class="isHeartMethodRoot ? 'detail-medal-img--circle' : 'detail-medal-img--oct'"
            :src="medalIconUrl"
            :alt="medalTitleText"
          />
        </div>
        <p v-else-if="isStatNode" class="detail-stat-level" data-testid="tp-stat-level-line">
          {{ tr('v3.xinfa.ui.nodeLevelLine', { level: currentLevel, max: selectedNode.maxLevel }) }}
        </p>

        <p class="detail-status-line" :class="`is-${nodeStatus}`" data-testid="tp-node-status-line">
          <span class="detail-status-lbl">{{ statusPrefixText }}:</span>
          <strong>{{ statusText(nodeStatus) }}</strong>
        </p>
      </div>
    </header>

    <div class="detail-body">
      <template v-if="selectedNode && scroll">
        <p v-if="isRootCapBlocked" class="tp-root-cap-warn" data-testid="tp-root-cap-warning">
          {{ tr('v3.xinfa.ui.errors.requires_higher_xinfa_level', { required: currentLevel + 1 }) }}
        </p>

        <p v-if="skillCastGate && !skillCastGate.met" class="tp-cast-gate-warn" data-testid="tp-cast-gate-warning">
          {{ castGateWarningText }}
        </p>

        <h6 class="detail-sec-title">{{ tr('v3.xinfa.ui.effectsTitle') }}</h6>
        <ul class="detail-effects">
          <li
            v-for="(line, idx) in buildNodeEffectLines(selectedNode)"
            :key="idx"
            class="skill-effect"
            :class="{ met: currentLevel >= 1 }"
          >
            <template v-if="line.literal">{{ line.text }}</template>
            <WuxiaRichText v-else :text="line.text" />
          </li>
        </ul>

        <template v-if="nodeStatus === 'locked' && conditionLines.length > 0">
          <h6 class="detail-sec-title">{{ tr('v3.xinfa.ui.conditionsTitle') }}</h6>
          <ul class="detail-conditions">
            <li v-for="cond in conditionLines" :key="cond.key" :class="{ 'is-met': cond.met }">
              <WuxiaRichText :text="cond.text" />
            </li>
          </ul>
        </template>
      </template>
      <p v-else class="tp-insp-empty" data-testid="tp-inspector-empty">
        {{ emptyLibraryText }}
      </p>
    </div>

    <div v-if="selectedNode && scroll" class="detail-actions">
      <div v-if="activeJob && activeProgress" class="learning-timer-card" data-testid="tp-active-learning-card">
        <div class="ltc-head">
          <span>{{ tr('v3.xinfa.ui.progressLabel') }}</span>
          <strong>{{ activeProgress.progressPct }}%</strong>
        </div>
        <div class="ltc-bar">
          <div class="ltc-bar-fill" :style="{ width: `${activeProgress.progressPct}%` }" />
        </div>
        <button
          type="button"
          class="btn-cancel-learn"
          data-testid="btn-cancel-node-learning"
          @click="emit('v3Action', { kind: 'xinfa_v3.cancel_node_learning', scrollId: scroll.scrollId, nodeId: selectedNode.nodeId })"
        >
          {{ cancelButtonText }}
        </button>
      </div>

      <div v-else-if="preview && nodeStatus !== 'learned'" class="tp-study-actions">
        <div class="ltc-need-inline" data-testid="tp-study-need-line">
          <span class="ltc-need-prefix">{{ needPrefixText }}</span>
          <span
            class="ltc-need-item"
            :class="insightCurrent >= preview.cost ? 'is-met' : 'is-lack'"
            data-testid="tp-study-resource-row"
          >
            <img :src="tamDacIconUrl" alt="" aria-hidden="true" />
            <strong>{{ preview.cost.toLocaleString() }} {{ tr('v3.char.insightLabel') }}</strong>
          </span>
          <template v-if="preview.combatExpCost > 0">
            <span class="ltc-need-sep" aria-hidden="true">&middot;</span>
            <span
              class="ltc-need-item"
              :class="combatExpCurrent >= preview.combatExpCost ? 'is-met' : 'is-lack'"
              data-testid="tp-study-combatexp-row"
            >
              <img :src="combatExpIconUrl" alt="" aria-hidden="true" />
              <strong>{{ preview.combatExpCost.toLocaleString() }} {{ tr('hud.combatExpLabel') }}</strong>
            </span>
          </template>
        </div>
        <div
          class="start-btn-wrap"
          :class="{ 'is-disabled': Boolean(startBlockedReason) }"
          @click="handleStartWrapperClick"
          @mouseenter="onHoverStudyAction"
          @focusin="onHoverStudyAction"
          @mouseleave="hideTooltip"
          @focusout="hideTooltip"
        >
          <button
            type="button"
            class="skill-upgrade-btn"
            :disabled="Boolean(startBlockedReason)"
            data-testid="btn-start-node-learning"
            @click.stop="hideTooltip(); emit('v3Action', { kind: 'xinfa_v3.start_node_learning', scrollId: scroll.scrollId, nodeId: selectedNode.nodeId })"
          >
            {{
              preview.combatExpCost > 0
                ? tr('v3.xinfa.ui.startLearningDual', { cost: preview.cost, combatExp: preview.combatExpCost })
                : tr('v3.xinfa.ui.startLearningSimple', { cost: preview.cost })
            }}
          </button>
        </div>
      </div>

      <p v-else-if="nodeStatus === 'learned' && selectedNode.maxLevel > 1" class="tp-maxed-note" data-testid="tp-node-maxed-note">
        {{ maxedNoteText }}
      </p>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.tp-right-tree.wx-card--titled { display: flex; flex-direction: column; gap: 6px; min-height: 0; height: 100%; padding: 36px 14px 10px; }
.detail-head { flex: none; display: flex; align-items: center; gap: 10px; padding-bottom: 8px; border-bottom: 1px solid #9d8049; }
.detail-icon-wrap { width: 46px; height: 46px; flex: none; border-radius: 50%; border: 1.5px solid #c9a640; background: #1c231e; display: grid; place-items: center; overflow: hidden; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45); }
.detail-icon-wrap.is-seal { border: 0; background: transparent; box-shadow: none; }
.detail-icon-wrap img { width: 82%; height: 82%; object-fit: contain; }
.detail-icon-wrap.is-seal img { width: 100%; height: 100%; }
.detail-head-copy { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.detail-title { margin: 0; font-size: 16px; line-height: 1.32; font-weight: 700; color: #f3e0b5; }
.detail-medal-line { display: inline-flex; align-items: center; gap: 6px; cursor: help; width: fit-content; }
.detail-medal-line:focus-visible { outline: 1px solid #ebc368; border-radius: 4px; }
.detail-medal-img { width: 28px; height: 28px; object-fit: contain; flex: none; }
.detail-medal-img--circle { border-radius: 50%; }
.detail-medal-img--oct { border-radius: 4px; }
.detail-stat-level { margin: 0; font-size: 12px; font-weight: 700; color: #e2cfa1; }
.detail-status-line { margin: 0; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #b3a077; }
.detail-status-lbl { opacity: 0.85; }
.detail-status-line strong { font-weight: 700; }
.detail-status-line.is-learned strong { color: #ffd98e; }
.detail-status-line.is-partial strong { color: #8cf0b8; }
.detail-status-line.is-learning strong { color: #ffd166; }
.detail-status-line.is-available strong { color: #e8d5a8; }
.detail-status-line.is-locked strong { color: #9c8f77; }
.detail-body { min-height: 0; flex: 1; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; -ms-overflow-style: none; padding-right: 2px; }
.detail-body::-webkit-scrollbar { display: none; }
.tp-root-cap-warn, .tp-cast-gate-warn { margin: 0 0 6px; padding: 4px 7px; border-radius: 4px; border: 1px solid rgba(226, 152, 74, 0.55); background: rgba(64, 34, 14, 0.72); font-size: 11px; color: #ffd18a; line-height: 1.35; }
.tp-cast-gate-warn { border-color: rgba(218, 96, 82, 0.65); background: rgba(68, 22, 18, 0.76); color: #ffb9ad; }
.tp-insp-empty { margin: 28px 6px; text-align: center; font-size: 12px; color: #b7a98a; }
.detail-sec-title { margin: 6px 0 4px; padding-top: 5px; border-top: 1px solid #8a713c55; font-size: 12.5px; font-weight: 600; color: #f0d9a0; }
.detail-sec-title:first-child { margin-top: 2px; border-top: 0; padding-top: 0; }
.detail-effects, .detail-conditions { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.skill-effect { font-size: 12.5px; line-height: 1.48; color: #c2b08b; transition: color 0.45s ease-out, text-shadow 0.45s ease-out; }
.skill-effect::before { content: '\2022  '; color: #c9a640; }
.skill-effect.met { color: #ffd98e; text-shadow: 0 0 9px rgba(255, 191, 94, 0.45); }
.detail-conditions li { font-size: 11.5px; line-height: 1.4; color: #e2a493; }
.detail-conditions li.is-met { color: #9be0a8; }
.detail-actions { flex: none; display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px solid #8a713c55; }
.learning-timer-card { display: flex; flex-direction: column; gap: 6px; padding: 8px 9px; border-radius: 5px; background: rgba(18, 25, 21, 0.88); border: 1px solid rgba(201, 166, 64, 0.45); }
.tp-study-actions { display: flex; flex-direction: column; gap: 6px; }
.ltc-head { display: flex; justify-content: space-between; font-size: 11.5px; color: #eedeb8; }
.ltc-head strong { color: #ffd166; }
.ltc-need-inline { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 12px; line-height: 1.35; }
.ltc-need-prefix { color: #d8c6a2; font-weight: 600; }
.ltc-need-item { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ltc-need-item img { width: 16px; height: 16px; object-fit: contain; }
.ltc-need-item.is-met strong { color: #8cf0b8; }
.ltc-need-item.is-lack strong { color: #ff7664; }
.ltc-need-sep { color: #9c8c6c; }
.ltc-bar { height: 7px; border-radius: 999px; background: #0d110e; border: 1px solid rgba(178, 138, 67, 0.45); overflow: hidden; }
.ltc-bar-fill { height: 100%; background: linear-gradient(90deg, #b87414, #f5cd6d); }
.start-btn-wrap { width: 100%; }
.start-btn-wrap.is-disabled { cursor: not-allowed; }
.skill-upgrade-btn { width: 100%; padding: 7px 10px; border: 1px solid #c9a640; border-radius: 6px; background: linear-gradient(180deg, #3d2f18, #241b0d); color: #ffd98e; font: 600 12px/1.3 var(--hk-font-display, 'PC Paper Serif', serif); cursor: pointer; transition: border-color 150ms ease, color 150ms ease, filter 150ms ease; }
.skill-upgrade-btn:hover:not(:disabled) { border-color: #ffe39f; color: #fff2cf; filter: brightness(1.08); }
.skill-upgrade-btn:disabled { opacity: 0.45; cursor: not-allowed; pointer-events: none; }
.btn-cancel-learn { width: 100%; padding: 7px 10px; border-radius: 6px; border: 1px solid #c9725b; background: linear-gradient(180deg, #6b2820, #471813); color: #ffebd2; font: 600 11.5px/1.3 var(--hk-font-display, 'PC Paper Serif', serif); cursor: pointer; }
.tp-maxed-note { margin: 0; font-size: 11.5px; font-weight: 600; color: #96eab9; text-align: center; }
</style>
