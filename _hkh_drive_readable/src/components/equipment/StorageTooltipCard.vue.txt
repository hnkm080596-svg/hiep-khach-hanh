<script setup lang="ts">
// Floating hover/focus tooltip for Storage Bag (Tru Vat) items, materials, minerals, blueprints, and consumables.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import {
  BLUEPRINT_BY_ID,
  PRECIOUS_MINERAL_BY_ID,
  getMineralForgeCostByTier,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import {
  computeTooltipBoxStyle,
  formatV3StatRichText,
  formatV3StatValue,
  RARITY_COLORS,
  resolveBlueprintPassiveDisplay,
  resolveMineralDisplayDetails,
  type StorageHoverState,
} from './equipmentUiHelpers'

const props = defineProps<{
  hover: StorageHoverState
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const wrapRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const measuredHeight = ref(0)
let resizeObserver: ResizeObserver | null = null

function syncMeasuredHeight(): void {
  const el = contentRef.value ?? wrapRef.value
  if (!el) return
  const nextH = Math.ceil(el.scrollHeight || el.offsetHeight || 0)
  if (nextH > 0 && nextH !== measuredHeight.value) {
    measuredHeight.value = nextH
  }
}

const meta = computed(() => props.hover.cell.meta)
const rarityColor = computed(() => RARITY_COLORS[meta.value.quality])
const mineralDef = computed(() => PRECIOUS_MINERAL_BY_ID[meta.value.id] ?? null)
const mineralPreview = computed(() =>
  mineralDef.value ? resolveMineralDisplayDetails(mineralDef.value.mineralId, 0, 'weapon') : null,
)
const blueprintDef = computed(() => BLUEPRINT_BY_ID[meta.value.id] ?? null)
const blueprintPassive = computed(() =>
  blueprintDef.value?.passiveId ? resolveBlueprintPassiveDisplay(blueprintDef.value.passiveId) : null,
)
const estimatedHeight = computed(() => (mineralDef.value || blueprintDef.value ? 320 : 240))
const boxStyle = computed(() => {
  const height = measuredHeight.value > 0 ? measuredHeight.value : estimatedHeight.value
  return computeTooltipBoxStyle(props.hover.anchorRect, 380, height)
})

onMounted(() => {
  syncMeasuredHeight()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(syncMeasuredHeight)
    const target = contentRef.value ?? wrapRef.value
    if (target) resizeObserver.observe(target)
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

watch(
  () => props.hover,
  () => {
    measuredHeight.value = 0
    syncMeasuredHeight()
    if (resizeObserver) {
      resizeObserver.disconnect()
      const target = contentRef.value ?? wrapRef.value
      if (target) resizeObserver.observe(target)
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <aside
    ref="wrapRef"
    class="st-tooltip-wrap"
    :style="boxStyle"
    role="tooltip"
    data-testid="storage-hover-tooltip"
  >
    <div ref="contentRef" class="st-tooltip-content">
      <WuxiaCard as="div" class="st-tooltip">
        <div class="st-tip-head">
          <strong :style="{ color: rarityColor }">{{ tr(meta.nameKey) }}</strong>
          <span class="st-tip-badge" :style="{ borderColor: rarityColor, color: rarityColor }">
            {{ tr(`equipment.rarities.${meta.quality}`) }}
          </span>
        </div>

        <div class="st-tip-row">
          <span>{{ tr('equipment.storage.ownedLabel', { count: hover.cell.totalOwned }) }}</span>
          <span>{{ tr(`equipment.storage.categories.${meta.category}`) }}</span>
        </div>

        <p class="st-tip-desc">
          <WuxiaRichText :text="tr(meta.descKey)" />
        </p>

        <div v-if="mineralDef && mineralPreview" class="st-tip-sec">
          <div class="st-tip-sec-title">{{ tr('equipment.tooltip.mineralTitle') }}</div>
          <div v-if="mineralPreview.pianxiang" class="st-tip-kv">
            <span><WuxiaRichText :text="tr('equipment.tooltip.mineralPianxiangLabel', { nature: tr(`v3.pianxiang.${mineralPreview.pianxiang}`) })" /></span>
            <strong v-if="mineralPreview.pianxiangVal">+{{ mineralPreview.pianxiangVal }}</strong>
          </div>
          <div v-for="row in mineralPreview.statRows" :key="row.statKey" class="st-tip-kv">
            <span><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="formatV3StatRichText(tr, row.statKey)" /></span>
            <strong>{{ formatV3StatValue(row.statKey, row.kind, row.value) }}</strong>
          </div>
          <div v-if="mineralPreview.grantsHeavyCritSource" class="st-tip-kv">
            <span>{{ tr('equipment.tooltip.mineralHeavyCritLabel') }}</span>
            <strong>{{ tr('equipment.tooltip.mineralHeavyCritGrant') }}</strong>
          </div>
          <p class="st-tip-meta">
            {{
              tr('equipment.tooltip.mineralCostRange', {
                c0: getMineralForgeCostByTier(0),
                c1: getMineralForgeCostByTier(1),
                c2: getMineralForgeCostByTier(2),
                c3: getMineralForgeCostByTier(3),
              })
            }}
          </p>
        </div>

        <div v-else-if="blueprintDef" class="st-tip-sec">
          <div class="st-tip-sec-title">{{ tr('equipment.tooltip.blueprintTitle') }}</div>
          <div class="st-tip-kv">
            <span>{{ tr('equipment.tooltip.tierOriginLabel') }}</span>
            <strong>{{ tr(`equipment.tierOrigins.${blueprintDef.kind === 'masterwork' ? 'masterwork_blueprint' : 'basic_blueprint'}`) }}</strong>
          </div>
          <div class="st-tip-kv">
            <span>{{ tr('equipment.tooltip.realmReqLabel') }}</span>
            <strong>{{ tr(`realms.${blueprintDef.realmId}`) }}</strong>
          </div>
          <div v-if="blueprintPassive" class="st-tip-kv">
            <span>{{ tr(blueprintPassive.nameKey) }}</span>
            <strong><WuxiaRichText :text="tr(blueprintPassive.descKey)" /></strong>
          </div>
        </div>

        <p v-if="meta.isAlcohol" class="st-tip-warn">{{ tr('equipment.storage.alcoholWarning') }}</p>
        <p class="st-tip-meta">{{ tr('equipment.storage.sourceLabel') }}: {{ tr(meta.sourceKey) }}</p>
        <p class="st-tip-hint">
          {{ meta.canConsume ? tr('equipment.storage.canConsumeHint') : tr('equipment.storage.materialOnlyHint') }}
        </p>
      </WuxiaCard>
    </div>
  </aside>
</template>

<style scoped>
.st-tooltip-wrap {
  position: fixed;
  z-index: 80;
  width: min(380px, calc(100% - 24px));
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
  pointer-events: none;
}
.st-tooltip-wrap::-webkit-scrollbar {
  display: none;
}
.st-tooltip.wx-card {
  width: 100%;
  box-sizing: border-box;
  padding: 13px 16px;
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.72);
  color: #f3e4c4;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.st-tip-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 16px;
}
.st-tip-badge {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid #b28a43;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.st-tip-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: #dfbc71;
  font-weight: 600;
  font-size: 12.5px;
}
.st-tip-desc {
  margin: 0;
  color: #ede6d6;
  font-size: 13px;
  line-height: 1.45;
}
.st-tip-sec {
  padding-top: 6px;
  border-top: 1px solid rgba(178, 138, 67, 0.28);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.st-tip-sec-title { font-size: 12.5px; font-weight: 700; color: #e8c35a; }
.st-tip-kv { display: flex; justify-content: space-between; gap: 8px; color: #ede6d6; font-size: 12.5px; }
.st-tip-kv strong { color: #7ce2c5; }
.st-tip-meta { margin: 0; color: #cbbba0; font-size: 12px; }
.st-tip-warn { margin: 0; color: #f4a492; font-size: 12px; }
.st-tip-hint { margin: 2px 0 0; padding-top: 6px; border-top: 1px dashed rgba(178, 138, 67, 0.28); color: #e8c35a; font-size: 12px; }
</style>
