<script setup lang="ts">
// Lo Ren Cong Tuong workbench (Huong 2B):
// Strictly 2 tabs: Forge Craft (Blueprint-Gated Forging + Precious Mineral Infusion) and Enhance/Wash/Refine/Dissolve.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import type {
  CombatEquipmentSlotId,
  EquipmentSlice,
  EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import { resolveSixArtTierProgress } from '@/core/six-arts/SixArtsSystem'
import { resolveEquipmentItemIconUrl } from '@/ui/wuxiaItemIcons'
import {
  DOT_SEP,
  formatV3StatRichText,
  formatV3StatValue,
  RARITY_COLORS,
  resolveBlueprintPassiveDisplay,
  resolveItemForgeUsesDisplay,
  resolveItemTierOriginKey,
  resolveItemV3BaseRows,
  resolveMineralDisplayDetails,
  WUXIA_LOCK_ICON_URL,
} from './equipmentUiHelpers'
import {
  collectForgeItemsBySource,
  resolveForgePreviewData,
  type ForgeSourceTab,
} from './congTuongForgeUiHelpers'
import ForgeCraftTab from './ForgeCraftTab.vue'

type ForgeModeTab = 'enhance' | 'craft'

const props = defineProps<{
  readonly equipment: EquipmentSlice
  readonly currentZoneId?: string
  readonly v3Contracts?: V3OwnerUiContractsBundle | null
  readonly v3ActionError?: string | null
  readonly v3ActionErrorSeq?: number
}>()

const emit = defineEmits<{
  (e: 'enhanceSlot', slotId: EquipmentSlotId): void
  (e: 'toggleItemLock', instanceId: string): void
  (e: 'washItem', instanceId: string, opts?: { readonly lockedIndices?: readonly number[]; readonly commitImmediately?: boolean }): void
  (e: 'commitForgePreview', instanceId?: string): void
  (e: 'discardForgePreview'): void
  (e: 'refineItem', instanceId: string): void
  (e: 'dissolveItem', instanceId: string): void
  (
    e: 'forgeEquipment',
    payload: {
      readonly blueprintId: string
      readonly slotId?: CombatEquipmentSlotId
      readonly weaponType?: WeaponQualificationKey
      readonly mineralId?: string
      readonly minigameGrade?: CraftMinigameGrade
    },
  ): void
  (e: 'v3Action', cmd: V3KernelAction): void
}>()

const { t, te } = useI18n()
function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const modeTab = ref<ForgeModeTab>('enhance')
const sourceTab = ref<ForgeSourceTab>('equipped')
const selectedInstanceId = ref<string | null>(null)
const lockedAffixIndices = ref<number[]>([])

const congTuongScore = computed(() => {
  const sixArts = props.v3Contracts?.sixArtsHomestead?.sixArts as
    | { cong_tuong?: { score?: number; exp?: number } }
    | undefined
  return Number(sixArts?.cong_tuong?.score ?? 0)
})
const congTuongExpProgress = computed(() => {
  const sixArts = props.v3Contracts?.sixArtsHomestead?.sixArts as
    | { cong_tuong?: { score?: number; exp?: number } }
    | undefined
  const info = resolveSixArtTierProgress(
    Number(sixArts?.cong_tuong?.score ?? 0),
    Number(sixArts?.cong_tuong?.exp ?? 0),
  )
  const bracket = tr(`v3.forge.brackets.${forgeMeta.value.perks.bracketId}`)
  const scoreLine = te('v3.forge.skillScoreWithExpLabel')
    ? t('v3.forge.skillScoreWithExpLabel', {
        tier: info.tier,
        maxTier: info.maxTier,
        bracket,
        score: info.score,
        max: info.maxScore,
      })
    : `Bậc ${info.tier}/${info.maxTier} · ${bracket}`
  const craftOnlyNote = te('v3.forge.craftOnlyExpNote')
    ? t('v3.forge.craftOnlyExpNote')
    : 'Chỉ Chế Tạo tăng KN Công Tượng (Cường Hóa = 0 KN)'
  return { score: info.score, expPct: info.tierProgressPct, scoreLine, craftOnlyNote }
})

const itemList = computed(() => collectForgeItemsBySource(props.equipment, sourceTab.value))

watch(
  [sourceTab, itemList],
  () => {
    const entries = itemList.value
    if (!entries.some((e) => e.item.instanceId === selectedInstanceId.value)) {
      selectedInstanceId.value = entries[0]?.item.instanceId ?? null
    }
  },
  { immediate: true },
)

watch(selectedInstanceId, () => {
  lockedAffixIndices.value = []
})

const selectedEntry = computed(
  () => itemList.value.find((e) => e.item.instanceId === selectedInstanceId.value) ?? itemList.value[0] ?? null,
)
const selectedItem = computed(() => selectedEntry.value?.item ?? null)

watch(
  () => selectedItem.value?.v3SubAffixes?.length ?? 0,
  (subCount) => {
    if (lockedAffixIndices.value.some((idx) => idx >= subCount)) {
      lockedAffixIndices.value = lockedAffixIndices.value.filter((idx) => idx < subCount)
    }
  },
)
const forgeUses = computed(() => resolveItemForgeUsesDisplay(selectedItem.value ?? undefined))
const selectedTierOriginKey = computed(() =>
  selectedItem.value ? resolveItemTierOriginKey(selectedItem.value) : null,
)
const selectedPassiveInfo = computed(() =>
  resolveBlueprintPassiveDisplay(selectedItem.value?.blueprintPassiveId),
)
const selectedMineralInfo = computed(() =>
  selectedItem.value
    ? resolveMineralDisplayDetails(
        selectedItem.value.infusedMineralId,
        selectedItem.value.tierIndex,
        selectedItem.value.slotId,
      )
    : null,
)
const forgeMeta = computed(() =>
  resolveForgePreviewData(props.equipment, selectedItem.value, lockedAffixIndices.value.length, congTuongScore.value),
)
const baseRows = computed(() =>
  selectedItem.value ? resolveItemV3BaseRows(selectedItem.value, forgeMeta.value.slotEnhanceLevel) : [],
)
const hasPendingWashPreview = computed(() => Boolean(props.equipment.pendingForgePreview))
const canWashOrRefine = computed(() => {
  const item = selectedItem.value
  if (!item || item.slotId === 'mount' || hasPendingWashPreview.value) return false
  if ((item.v3SubAffixes?.length ?? 0) === 0) return false
  return (forgeUses.value?.remaining ?? 0) > 0
})
const canWash = computed(
  () => canWashOrRefine.value && props.equipment.silver >= forgeMeta.value.washCost,
)
const canRefine = computed(
  () => canWashOrRefine.value && props.equipment.silver >= forgeMeta.value.refineCost,
)

function toggleAffixLock(idx: number): void {
  const cur = [...lockedAffixIndices.value]
  const pos = cur.indexOf(idx)
  if (pos >= 0) {
    cur.splice(pos, 1)
    lockedAffixIndices.value = cur
    return
  }
  const subCount = selectedItem.value?.v3SubAffixes?.length ?? 0
  const maxLocks = Math.min(forgeMeta.value.perks.maxLockedAffixes, Math.max(0, subCount - 1))
  if (cur.length < maxLocks) lockedAffixIndices.value = [...cur, idx]
}

function triggerWashPreview(): void {
  const item = selectedItem.value
  if (!item) return
  emit('washItem', item.instanceId, {
    lockedIndices: [...lockedAffixIndices.value],
    commitImmediately: false,
  })
}

function triggerDissolve(): void {
  const item = selectedItem.value
  if (!item) return
  emit('dissolveItem', item.instanceId)
}

watchSystemNotification(
  () => {
    if (!props.v3ActionError) return null
    const homesteadKey = `homestead.errors.${props.v3ActionError}`
    return te(homesteadKey) ? t(homesteadKey) : tr(props.v3ActionError)
  },
  'error',
  () => props.v3ActionErrorSeq ?? 0,
)
</script>

<template>
  <section class="forge-panel" data-testid="cong-tuong-forge-panel">
    <WuxiaCard as="section" class="forge-perk-banner">
      <div class="forge-perk-row">
        <div class="forge-score-col">
          <strong data-testid="forge-cong-tuong-score">
            {{ congTuongExpProgress.scoreLine }}
          </strong>
          <div class="forge-exp-bar-row">
            <div class="forge-exp-bar" data-testid="forge-cong-tuong-exp-bar" aria-hidden="true">
              <div class="forge-exp-bar-fill" :style="{ width: `${congTuongExpProgress.expPct}%` }" />
            </div>
            <span class="forge-craft-only-note" data-testid="forge-craft-only-exp-note">
              {{ congTuongExpProgress.craftOnlyNote }}
            </span>
          </div>
        </div>
        <div class="forge-perk-actions">
          <nav class="forge-mode-tabs" role="tablist">
            <WuxiaTabButton
              :selected="modeTab === 'craft'"
              data-testid="forge-mode-craft"
              @click="modeTab = 'craft'"
            >
              {{ tr('v3.forge.modes.craft') }}
            </WuxiaTabButton>
            <WuxiaTabButton
              :selected="modeTab === 'enhance'"
              data-testid="forge-mode-enhance"
              @click="modeTab = 'enhance'"
            >
              {{ tr('v3.forge.modes.enhance') }}
            </WuxiaTabButton>
          </nav>
          <span class="forge-silver-pill">{{ tr('equipment.silverLabel', { silver: Math.floor(equipment.silver) }) }}</span>
        </div>
      </div>
    </WuxiaCard>

    <ForgeCraftTab
      v-if="modeTab === 'craft'"
      :equipment="equipment"
      :cong-tuong-score="congTuongScore"
      :v3-contracts="v3Contracts"
      @forge-equipment="(payload) => emit('forgeEquipment', payload)"
    />

    <div v-else class="forge-columns">
      <WuxiaCard as="aside" class="forge-list-card">
        <div class="forge-source-tabs">
          <WuxiaTabButton
            :selected="sourceTab === 'equipped'"
            data-testid="forge-source-equipped"
            @click="sourceTab = 'equipped'"
          >
            {{ tr('v3.forge.tabEquipped') }}
          </WuxiaTabButton>
          <WuxiaTabButton
            :selected="sourceTab === 'bag'"
            data-testid="forge-source-bag"
            @click="sourceTab = 'bag'"
          >
            {{ tr('v3.forge.tabBag', { count: equipment.bag.length }) }}
          </WuxiaTabButton>
        </div>

        <div class="forge-items-scroll">
          <button
            v-for="entry in itemList"
            :key="entry.item.instanceId"
            type="button"
            class="forge-item-btn"
            :class="{ 'is-selected': selectedItem?.instanceId === entry.item.instanceId }"
            :data-testid="`forge-item-${entry.item.instanceId}`"
            @click="selectedInstanceId = entry.item.instanceId"
          >
            <img
              :src="resolveEquipmentItemIconUrl(entry.item.slotId, entry.item.weaponType, entry.item.templateId, entry.item.tierIndex)"
              alt=""
              aria-hidden="true"
              class="forge-item-thumb"
            />
            <div class="forge-item-meta">
              <div class="forge-item-top">
                <strong :style="{ color: RARITY_COLORS[entry.item.rarity] }">
                  {{ tr(entry.item.nameKey) }}
                </strong>
                <span>+{{ equipment.slotEnhanceLevels[entry.item.slotId] ?? 0 }}</span>
              </div>
              <div class="forge-item-sub">
                <span>
                  {{ tr(`equipment.slots.${entry.item.slotId}`) }}
                  <template v-if="entry.item.blueprintPassiveId">{{ DOT_SEP }}{{ tr('v3.forge.masterworkBadge') }}</template>
                </span>
                <span>
                  {{ tr('equipment.tooltip.forgeUsesLabel') }}: {{ resolveItemForgeUsesDisplay(entry.item)?.remaining }}/{{ resolveItemForgeUsesDisplay(entry.item)?.total }}
                </span>
              </div>
            </div>
          </button>
          <p v-if="itemList.length === 0" class="forge-muted">{{ tr('v3.forge.emptySource') }}</p>
        </div>
      </WuxiaCard>

      <WuxiaCard v-if="selectedItem" as="div" class="forge-work-card" data-testid="forge-workbench">
        <div class="forge-item-head">
          <div class="forge-selected-lead">
            <img
              :src="resolveEquipmentItemIconUrl(selectedItem.slotId, selectedItem.weaponType, selectedItem.templateId, selectedItem.tierIndex)"
              alt=""
              aria-hidden="true"
              class="forge-selected-thumb"
            />
            <div>
              <h3 class="forge-item-title" :style="{ color: RARITY_COLORS[selectedItem.rarity] }">
                {{ tr(selectedItem.nameKey) }}
              </h3>
              <p class="forge-muted">
                {{ tr(`equipment.slots.${selectedItem.slotId}`) }}{{ DOT_SEP }}+{{ forgeMeta.slotEnhanceLevel }}
                <template v-if="forgeUses">
                  {{ DOT_SEP }}<strong data-testid="forge-selected-durability">{{ tr('equipment.tooltip.forgeUsesLabel') }}: {{ forgeUses.remaining }}/{{ forgeUses.total }}</strong>
                </template>
              </p>
            </div>
          </div>
          <div class="forge-head-actions">
            <WuxiaActionButton
              :filter-art="false"
              :disabled="!forgeMeta.canEnhanceSlot"
              data-testid="btn-forge-enhance"
              @click="emit('enhanceSlot', selectedItem.slotId)"
            >
              {{
                forgeMeta.canEnhanceSlot
                  ? tr('v3.forge.enhanceBtn', { next: forgeMeta.slotEnhanceLevel + 1, cost: forgeMeta.enhanceCost })
                  : tr('v3.forge.enhanceCapped')
              }}
            </WuxiaActionButton>
            <WuxiaActionButton
              :filter-art="false"
              data-testid="btn-forge-toggle-lock"
              @click="emit('toggleItemLock', selectedItem.instanceId)"
            >
              <span class="forge-inline-label">
                <img
                  v-if="selectedItem.locked"
                  :src="WUXIA_LOCK_ICON_URL"
                  alt=""
                  aria-hidden="true"
                  class="forge-inline-icon"
                />
                {{ selectedItem.locked ? tr('v3.forge.unlockItem') : tr('v3.forge.lockItem') }}
              </span>
            </WuxiaActionButton>
          </div>
        </div>

        <div class="forge-stats-grid">
          <div v-for="row in baseRows" :key="row.statKey" class="forge-stat-chip">
            <span><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="formatV3StatRichText(tr, row.statKey)" /></span>
            <strong>{{ formatV3StatValue(row.statKey, row.kind, row.value) }}</strong>
          </div>
        </div>

        <div class="forge-section">
          <div class="forge-section-head">
            <strong>{{ tr('v3.forge.subAffixesTitle', { count: selectedItem.v3SubAffixes?.length ?? 0 }) }}</strong>
            <span>{{ tr('v3.forge.lockLimitHint', { max: forgeMeta.perks.maxLockedAffixes }) }}</span>
          </div>
          <p v-if="(selectedItem.v3SubAffixes?.length ?? 0) === 0" class="forge-muted">
            {{ tr('v3.forge.zeroSubAffixesHint') }}
          </p>
          <div v-else class="forge-affix-list">
            <label v-for="(aff, idx) in selectedItem.v3SubAffixes" :key="aff.id" class="forge-affix-row">
              <input
                type="checkbox"
                :checked="lockedAffixIndices.includes(idx)"
                :disabled="!lockedAffixIndices.includes(idx) && (forgeMeta.perks.maxLockedAffixes === 0 || lockedAffixIndices.length >= Math.min(forgeMeta.perks.maxLockedAffixes, Math.max(0, (selectedItem.v3SubAffixes?.length ?? 1) - 1)))"
                :data-testid="`chk-forge-lock-${idx}`"
                @change="toggleAffixLock(idx)"
              />
              <span><WuxiaRichText :literal="aff.statKey === 'maxMp'" :text="formatV3StatRichText(tr, aff.statKey)" :preceded-by-text="true" /></span>
              <strong>{{ formatV3StatValue(aff.statKey, aff.kind, aff.value) }}</strong>
            </label>
          </div>

          <div class="forge-actions-row">
            <WuxiaActionButton :filter-art="false" :disabled="!canWash" data-testid="btn-forge-wash" @click="triggerWashPreview">
              {{ tr('v3.forge.washBtn', { cost: forgeMeta.washCost }) }}
            </WuxiaActionButton>
            <WuxiaActionButton :filter-art="false" :disabled="!canRefine" data-testid="btn-forge-refine" @click="emit('refineItem', selectedItem.instanceId)">
              {{ tr('v3.forge.refineBtn', { cost: forgeMeta.refineCost }) }}
            </WuxiaActionButton>
            <WuxiaActionButton
              v-if="selectedEntry?.source === 'bag'"
              :filter-art="false"
              :danger="true"
              :disabled="Boolean(selectedItem.locked) || hasPendingWashPreview"
              data-testid="btn-forge-dissolve"
              @click="triggerDissolve"
            >
              {{ tr('v3.forge.dissolveBtn') }}
            </WuxiaActionButton>
          </div>

          <div v-if="forgeMeta.hasActiveWashPreview && equipment.pendingForgePreview" class="forge-preview-box" data-testid="forge-wash-preview-box">
            <strong>{{ tr('v3.forge.washPreviewTitle') }}</strong>
            <div class="forge-affix-list">
              <div v-for="cand in equipment.pendingForgePreview.candidateV3SubAffixes" :key="cand.id" class="forge-affix-row">
                <span><WuxiaRichText :literal="cand.statKey === 'maxMp'" :text="formatV3StatRichText(tr, cand.statKey)" /></span>
                <strong>{{ formatV3StatValue(cand.statKey, cand.kind, cand.value) }}</strong>
              </div>
            </div>
            <div class="forge-actions-row">
              <WuxiaActionButton :filter-art="false" data-testid="btn-forge-commit-wash" @click="emit('commitForgePreview', selectedItem.instanceId)">
                {{ tr('v3.forge.commitWashBtn') }}
              </WuxiaActionButton>
              <WuxiaActionButton :filter-art="false" data-testid="btn-forge-discard-wash" @click="emit('discardForgePreview')">
                {{ tr('v3.forge.discardWashBtn') }}
              </WuxiaActionButton>
            </div>
          </div>
        </div>

        <div class="forge-section" data-testid="forge-provenance-section">
          <div class="forge-section-head">
            <strong>{{ tr('equipment.tooltip.tierOriginLabel') }}: {{ selectedTierOriginKey ? tr(selectedTierOriginKey) : '' }}</strong>
            <span v-if="selectedMineralInfo" class="forge-inline-label">
              {{ tr('equipment.tooltip.mineralSectionLabel') }}: {{ tr(selectedMineralInfo.nameKey) }}
            </span>
          </div>
          <p v-if="selectedPassiveInfo" class="forge-muted">
            <strong>{{ tr(selectedPassiveInfo.nameKey) }}</strong>: <WuxiaRichText :text="tr(selectedPassiveInfo.descKey)" />
          </p>
          <div v-if="selectedMineralInfo" class="forge-stats-grid">
            <div v-if="selectedMineralInfo.pianxiang" class="forge-stat-chip">
              <span><WuxiaRichText :text="tr('equipment.tooltip.mineralPianxiangLabel', { nature: tr(`v3.pianxiang.${selectedMineralInfo.pianxiang}`) })" /></span>
              <strong v-if="selectedMineralInfo.pianxiangVal">+{{ selectedMineralInfo.pianxiangVal }}</strong>
            </div>
            <div v-for="row in selectedMineralInfo.statRows" :key="row.statKey" class="forge-stat-chip">
              <span><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="formatV3StatRichText(tr, row.statKey)" /></span>
              <strong>{{ formatV3StatValue(row.statKey, row.kind, row.value) }}</strong>
            </div>
            <div v-if="selectedMineralInfo.grantsHeavyCritSource" class="forge-stat-chip">
              <span>{{ tr('equipment.tooltip.mineralHeavyCritGrant') }}</span>
            </div>
          </div>
          <p v-else class="forge-muted">{{ tr('equipment.tooltip.noMineralLabel') }}</p>
        </div>
      </WuxiaCard>
    </div>
  </section>
</template>

<style scoped>
.forge-panel { display: flex; flex-direction: column; gap: 10px; }
.forge-perk-row, .forge-perk-actions, .forge-mode-tabs, .forge-source-tabs, .forge-item-top, .forge-item-sub, .forge-item-head, .forge-head-actions, .forge-section-head {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px;
}
.forge-actions-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 10px; }
.forge-silver-pill { padding: 2px 9px; border-radius: 999px; border: 1px solid #b78d3e; background: rgba(250, 234, 191, 0.85); color: #6b4c14; font-weight: 700; font-size: 11.5px; }
.forge-score-col { display: flex; flex-direction: column; gap: 3px; }
.forge-exp-bar-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.forge-exp-bar { width: 160px; max-width: 100%; height: 6px; border-radius: 999px; background: rgba(122, 95, 52, 0.22); overflow: hidden; }
.forge-exp-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #b6842c 0%, #e0b75a 100%); transition: width 180ms ease; }
.forge-craft-only-note { font-size: 11px; color: #6d5736; }
.forge-columns { display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr); gap: 10px; }
.forge-inline-label { display: inline-flex; align-items: center; gap: 5px; }
.forge-inline-icon { width: 16px; height: 16px; object-fit: contain; flex-shrink: 0; }
.forge-items-scroll { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; max-height: 360px; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; }
.forge-items-scroll::-webkit-scrollbar { display: none; }
.forge-item-btn {
  display: flex; flex-direction: row; align-items: center; gap: 8px; text-align: left; padding: 6px 8px; border-radius: 5px;
  border: 1px solid rgba(139, 104, 52, 0.4); background: rgba(34, 29, 22, 0.88); color: #f1e4c9; cursor: pointer;
}
.forge-item-meta { display: flex; flex-direction: column; gap: 3px; flex: 1 1 auto; min-width: 0; }
.forge-item-thumb {
  width: 32px; height: 32px; object-fit: contain; flex-shrink: 0; border-radius: 4px;
  border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(14, 18, 16, 0.86); padding: 2px;
}
.forge-selected-lead { display: flex; align-items: center; gap: 10px; min-width: 0; }
.forge-selected-thumb {
  width: 44px; height: 44px; object-fit: contain; flex-shrink: 0; border-radius: 6px;
  border: 1px solid rgba(212, 175, 94, 0.65); background: rgba(14, 18, 16, 0.9); padding: 3px;
}
.forge-item-btn.is-selected { border-color: #f0c45a; background: rgba(62, 50, 31, 0.96); }
.forge-item-sub, .forge-muted { font-size: 11px; color: #cbbba0; }
.forge-work-card { display: flex; flex-direction: column; gap: 10px; }
.forge-item-title { margin: 0; font-size: 16px; }
.forge-stats-grid { display: flex; flex-wrap: wrap; gap: 6px; }
.forge-stat-chip {
  display: inline-flex; gap: 6px; padding: 3px 8px; border-radius: 4px;
  border: 1px solid rgba(212, 175, 94, 0.42); background: rgba(44, 36, 24, 0.92); color: #f5e6c5; font-size: 12px;
}
.forge-section { display: flex; flex-direction: column; gap: 7px; padding-top: 8px; border-top: 1px dashed rgba(139, 104, 52, 0.42); }
.forge-affix-list { display: flex; flex-direction: column; gap: 4px; }
.forge-affix-row { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
.forge-preview-box { padding: 8px; border-radius: 5px; border: 1px solid #3f9c7e; background: rgba(32, 92, 72, 0.12); display: flex; flex-direction: column; gap: 6px; }
</style>
