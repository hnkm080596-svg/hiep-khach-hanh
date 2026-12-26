<script setup lang="ts">
// Floating hover/focus Equipment tooltip supporting side-by-side comparison without a 3rd column.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useLiveGameUiFrame } from '@/composables/gameUiFrame'
import type {
  EquipmentItemInstance,
  EquipmentSlice,
  EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { getMountTierDef, MAX_MOUNT_TIER, resolveActiveMountCompanionDef } from '@/core/equipment/MountUpgradeSystem'
import { computeSelfCultivatedBaseStats, evaluateEquipmentStatRequirement } from '@/core/stats/SelfCultivatedStats'
import {
  computeTooltipBoxStyle,
  DOT_SEP,
  formatFallbackText,
  formatV3StatRichText,
  formatV3StatValue,
  RARITY_COLORS,
  resolveBlueprintPassiveDisplay,
  resolveItemForgeUsesDisplay,
  resolveItemTierOriginKey,
  resolveItemV3BaseRows,
  resolveItemWeaponWeiLi,
  resolveMineralDisplayDetails,
  resolveMountRarity,
  resolveRealmIdFromTierIndex,
  resolveWeaponTypeV3Key,
  WUXIA_LOCK_ICON_URL,
  type EquipmentHoverState,
} from './equipmentUiHelpers'

const props = defineProps<{
  hover: EquipmentHoverState
  equipment: EquipmentSlice
  v3Contracts?: V3OwnerUiContractsBundle | null
  lockMode?: boolean
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : formatFallbackText(fallback, params)
}

const mountSlotLabel = computed(() => trFallback('equipment.mounts.ui.slotLabel', 'Tọa Kỵ'))
const mountMoveSpeedLabel = computed(() =>
  trFallback('equipment.mounts.ui.moveSpeedLabel', 'Tốc Độ Di Chuyển'),
)
const emptySlotTitleText = computed(() => {
  const slotId = props.hover.emptySlotId
  if (!slotId) return ''
  const slot = slotId === 'mount' ? mountSlotLabel.value : tr(`equipment.slots.${slotId}`)
  return tr('equipment.tooltip.emptySlotTitle', { slot })
})

const mountTipModel = computed(() => {
  const ms = props.hover.mountState
  if (!ms) return null
  const tier = Number.isFinite(ms.tier) ? Math.max(0, Math.trunc(ms.tier)) : 0
  const def = getMountTierDef(tier)
  const activeCompanion = resolveActiveMountCompanionDef(tier, ms.mountId)
  const rarity = resolveMountRarity(tier)
  const slotLabel = mountSlotLabel.value
  if (!def || tier <= 0) {
    return {
      tier: 0,
      slotLabel,
      title: tr('equipment.mounts.ui.noMountShort'),
      badge: slotLabel,
      flavor: tr('equipment.mounts.ui.noMountDesc'),
      moveSpeedPct: 0,
      rarityColor: '#b8ae97',
      hint: trFallback(
        'equipment.mounts.ui.tooltipClickOpenMaPhu',
        'Bấm vào ô để mở Mã Phu (Thương Nhân Buôn Ngựa).',
      ),
    }
  }
  return {
    tier: def.tier,
    slotLabel,
    title: tr(activeCompanion?.nameKey ?? def.nameKey),
    badge: trFallback('equipment.mounts.ui.tierShort', 'Bậc {tier}', { tier: def.tier }),
    flavor: tr(activeCompanion?.flavorKey ?? def.flavorKey),
    moveSpeedPct: Math.round(def.moveSpeedBonus * 100),
    rarityColor: rarity ? RARITY_COLORS[rarity] : '#b8ae97',
    hint:
      def.tier >= MAX_MOUNT_TIER
        ? tr('equipment.mounts.ui.maxTierTitle', { max: MAX_MOUNT_TIER })
        : trFallback(
            'equipment.mounts.ui.tooltipClickUpgradeMaPhu',
            'Bấm vào ô để mở Mã Phu nâng bậc Tọa Kỵ.',
          ),
  }
})

const equippedCounterpart = computed<EquipmentItemInstance | null>(() => {
  const item = props.hover.item
  if (!item || !props.hover.fromBag) return null
  const eq = props.equipment.equipped[item.slotId]
  if (!eq || eq.instanceId === item.instanceId) return null
  return eq
})

const tooltipCards = computed(() => {
  const item = props.hover.item
  if (!item) return []
  const list: Array<{ readonly roleKey: string; readonly item: EquipmentItemInstance }> = [
    {
      roleKey: props.hover.fromBag ? 'equipment.tooltip.candidateTitle' : 'equipment.tooltip.equippedCompareTitle',
      item,
    },
  ]
  if (equippedCounterpart.value) {
    list.push({
      roleKey: 'equipment.tooltip.equippedCompareTitle',
      item: equippedCounterpart.value,
    })
  }
  return list
})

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

const estimatedHeight = computed(() => {
  if (mountTipModel.value) return 220
  if (tooltipCards.value.length === 0) return 180
  let maxH = 340
  for (const entry of tooltipCards.value) {
    const subCount = entry.item.v3SubAffixes?.length ?? 0
    const mineralExtra = entry.item.infusedMineralId ? 110 : 30
    const passiveExtra = entry.item.blueprintPassiveId ? 70 : 0
    const weaponExtra = entry.item.slotId === 'weapon' ? 38 : 0
    const flagExtra = entry.item.locked ? 30 : 0
    const cardEst = 300 + subCount * 28 + mineralExtra + passiveExtra + weaponExtra + flagExtra
    if (cardEst > maxH) maxH = cardEst
  }
  return maxH
})

const liveFrame = useLiveGameUiFrame()
const popScale = computed(() => (props.hover.fromOverflow ? (liveFrame.value?.scale ?? 1) : 1))

const boxStyle = computed(() => {
  const s = popScale.value
  const rawW = tooltipCards.value.length > 1 ? 666 : 380
  const rawH = measuredHeight.value > 0 ? measuredHeight.value : estimatedHeight.value
  return computeTooltipBoxStyle(props.hover.anchorRect, Math.ceil(rawW * s), Math.ceil(rawH * s))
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
  [() => props.hover, tooltipCards],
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

const selfCultivatedStats = computed(
  () => props.v3Contracts?.automaticRealm?.selfStats ?? computeSelfCultivatedBaseStats(null, null, null),
)

function buildCardModel(item: EquipmentItemInstance) {
  const realmId = resolveRealmIdFromTierIndex(item.tierIndex)
  const tierOriginKey = resolveItemTierOriginKey(item)
  const forgeUses = resolveItemForgeUsesDisplay(item)
  const weaponWeiLi = resolveItemWeaponWeiLi(item, props.equipment)
  const baseRows = resolveItemV3BaseRows(item, props.equipment.slotEnhanceLevels[item.slotId] ?? 0)
  const v3Subs = item.v3SubAffixes ?? []
  const mineralInfo = resolveMineralDisplayDetails(item.infusedMineralId, item.tierIndex, item.slotId)
  const passiveInfo = resolveBlueprintPassiveDisplay(item.blueprintPassiveId)
  const weaponV3Key = item.slotId === 'weapon' ? resolveWeaponTypeV3Key(item.weaponType, item.templateId) : null
  const weaponTypeLabel = weaponV3Key && te(`v3.weapons.${weaponV3Key}`) ? t(`v3.weapons.${weaponV3Key}`) : null
  const statReq = evaluateEquipmentStatRequirement(item, selfCultivatedStats.value)
  return {
    item,
    realmId,
    tierOriginKey,
    forgeUses,
    weaponWeiLi,
    weaponTypeLabel,
    baseRows,
    v3Subs,
    mineralInfo,
    passiveInfo,
    statReq,
    rarityColor: RARITY_COLORS[item.rarity],
  }
}

function slotEnhanceOf(slotId: EquipmentSlotId): number {
  return props.equipment.slotEnhanceLevels[slotId] ?? 0
}
</script>

<template>
  <Teleport to="body" :disabled="!hover.fromOverflow">
    <aside
      ref="wrapRef"
      class="eq-tooltip-wrap"
      :class="{ 'is-teleported': Boolean(hover.fromOverflow) }"
      :style="boxStyle"
      role="tooltip"
      data-testid="equipment-hover-tooltip"
    >
      <div
        ref="contentRef"
        class="eq-tooltip-content"
        :style="hover.fromOverflow && popScale !== 1 ? { zoom: popScale } : undefined"
      >
    <WuxiaCard v-if="!hover.item && mountTipModel" as="div" class="eq-tip-card" data-testid="mount-hover-tooltip">
      <div class="eq-tip-role">{{ mountTipModel.slotLabel }}</div>
      <div class="eq-tip-head">
        <strong :style="{ color: mountTipModel.rarityColor }">{{ mountTipModel.title }}</strong>
        <span class="eq-tip-badge" :style="{ borderColor: mountTipModel.rarityColor, color: mountTipModel.rarityColor }">
          {{ mountTipModel.badge }}
        </span>
      </div>
      <p class="eq-tip-meta">{{ mountTipModel.flavor }}</p>
      <div v-if="mountTipModel.tier > 0" class="eq-tip-section">
        <div class="eq-tip-stat">
          <span>{{ mountMoveSpeedLabel }}</span>
          <strong>+{{ mountTipModel.moveSpeedPct }}%</strong>
        </div>
      </div>
      <p class="eq-tip-hint">{{ mountTipModel.hint }}</p>
    </WuxiaCard>

    <WuxiaCard v-else-if="!hover.item && hover.emptySlotId" as="div" class="eq-tip-card">
      <div class="eq-tip-head">
        <strong>{{ emptySlotTitleText }}</strong>
        <span v-if="hover.emptySlotId !== 'mount'" class="eq-tip-badge">+{{ slotEnhanceOf(hover.emptySlotId) }}</span>
      </div>
      <p v-if="hover.emptySlotId !== 'mount'" class="eq-tip-meta">
        {{ tr('equipment.tooltip.emptySlotHint', { level: slotEnhanceOf(hover.emptySlotId) }) }}
      </p>
      <p v-if="hover.emptySlotId === 'mount'" class="eq-tip-meta">{{ tr('equipment.mounts.ui.noMountDesc') }}</p>
    </WuxiaCard>

    <div v-else class="eq-tip-compare-row">
      <WuxiaCard v-for="(entry, idx) in tooltipCards" :key="entry.item.instanceId" as="div" class="eq-tip-card" :class="{ 'is-compare': tooltipCards.length > 1 }">
        <template v-for="card in [buildCardModel(entry.item)]" :key="card.item.instanceId">
          <div class="eq-tip-role">{{ tr(entry.roleKey) }}</div>
          <div class="eq-tip-head">
            <strong :style="{ color: card.rarityColor }">{{ tr(card.item.nameKey) }}</strong>
            <span class="eq-tip-badge" :style="{ borderColor: card.rarityColor, color: card.rarityColor }">
              {{ tr(`equipment.rarities.${card.item.rarity}`) }}
            </span>
          </div>

          <div class="eq-tip-kv-grid">
            <span>
              {{ card.item.slotId === 'mount' ? mountSlotLabel : tr(`equipment.slots.${card.item.slotId}`) }}<template v-if="card.weaponTypeLabel">{{ DOT_SEP }}{{ card.weaponTypeLabel }}</template><template v-if="card.item.slotId !== 'mount'"> (+{{ slotEnhanceOf(card.item.slotId) }})</template>
            </span>
            <span>{{ tr('equipment.tooltip.realmTierLabel') }}: {{ tr(`realms.${card.realmId}`) }}</span>
            <span>{{ tr('equipment.tooltip.tierOriginLabel') }}: {{ tr(card.tierOriginKey) }}</span>
            <span v-if="card.forgeUses && card.forgeUses.total > 0" data-testid="tooltip-forge-uses">
              {{ tr('equipment.tooltip.forgeUsesLabel') }}: {{ card.forgeUses.remaining }}/{{ card.forgeUses.total }}
              <em v-if="card.forgeUses.remaining <= 0" class="eq-tip-warn">
                ({{ tr('equipment.tooltip.forgeUsesExhausted') }})
              </em>
            </span>
          </div>

          <div
            v-if="card.statReq.statKey"
            class="eq-tip-stat-gate"
            :class="card.statReq.met ? 'is-met' : 'is-unmet'"
            data-testid="tooltip-equip-stat-gate"
          >
            <span>
              {{
                tr('equipment.tooltip.statRequirementLabel', {
                  stat: tr(`v3.stats.${card.statReq.statKey}`),
                  req: card.statReq.requiredValue,
                  cur: card.statReq.currentValue,
                })
              }}
              <template v-if="card.statReq.isMasterwork">
                ({{ tr('equipment.tooltip.masterworkGateTag') }})
              </template>
            </span>
            <strong>{{ card.statReq.met ? '\u2713' : '\u2717' }}</strong>
          </div>

          <div v-if="card.weaponWeiLi !== null" class="eq-tip-weili">
            {{ tr('equipment.tooltip.weaponWeiLiLabel') }}: <strong>{{ card.weaponWeiLi }}</strong>
          </div>

          <div v-if="card.item.locked" class="eq-tip-flags">
            <span class="eq-tip-flag eq-tip-flag--lock">
              <img :src="WUXIA_LOCK_ICON_URL" alt="" aria-hidden="true" class="eq-tip-flag-icon" />
              {{ tr('equipment.tooltip.lockedBadge') }}
            </span>
          </div>

          <div v-if="card.passiveInfo" class="eq-tip-section" data-testid="tooltip-blueprint-passive">
            <div class="eq-tip-sec-title">{{ tr('equipment.tooltip.blueprintPassiveTitle') }}: {{ tr(card.passiveInfo.nameKey) }}</div>
            <p class="eq-tip-meta"><WuxiaRichText :text="tr(card.passiveInfo.descKey)" /></p>
          </div>

          <div v-if="card.baseRows.length > 0" class="eq-tip-section">
            <div class="eq-tip-sec-title">{{ tr('equipment.tooltip.baseStatsLabel') }}</div>
            <div v-for="m in card.baseRows" :key="m.statKey" class="eq-tip-stat">
              <span><WuxiaRichText :literal="m.statKey === 'maxMp'" :text="formatV3StatRichText(tr, m.statKey)" /></span>
              <strong>{{ formatV3StatValue(m.statKey, m.kind, m.value) }}</strong>
            </div>
          </div>

          <div v-if="card.item.slotId !== 'mount'" class="eq-tip-section">
            <div class="eq-tip-sec-title">{{ tr('equipment.tooltip.subAffixesLabel') }}</div>
            <template v-if="card.v3Subs.length > 0">
              <div v-for="m in card.v3Subs" :key="m.id" class="eq-tip-stat">
                <span>
                  <WuxiaRichText :literal="m.statKey === 'maxMp'" :text="formatV3StatRichText(tr, m.statKey)" />
                </span>
                <strong>{{ formatV3StatValue(m.statKey, m.kind, m.value) }}</strong>
              </div>
            </template>
            <p v-else class="eq-tip-meta">{{ tr('equipment.tooltip.noSubAffixes') }}</p>
          </div>

          <div class="eq-tip-section" data-testid="tooltip-infused-mineral">
            <div class="eq-tip-sec-title">{{ tr('equipment.tooltip.mineralSectionLabel') }}</div>
            <p v-if="card.item.slotId === 'mount'" class="eq-tip-warn">{{ tr('equipment.mountNoMineralHint') }}</p>
            <template v-else-if="card.mineralInfo">
              <div class="eq-tip-stat">
                <span>{{ tr(card.mineralInfo.nameKey) }}</span>
                <strong v-if="card.mineralInfo.pianxiang">
                  <WuxiaRichText :text="tr('equipment.tooltip.mineralPianxiangLabel', { nature: tr(`v3.pianxiang.${card.mineralInfo.pianxiang}`) })" />
                  <template v-if="card.mineralInfo.pianxiangVal"> (+{{ card.mineralInfo.pianxiangVal }})</template>
                </strong>
              </div>
              <div v-for="row in card.mineralInfo.statRows" :key="row.statKey" class="eq-tip-stat">
                <span><WuxiaRichText :literal="row.statKey === 'maxMp'" :text="`${tr('equipment.mineralInfuseLabel')} ${formatV3StatRichText(tr, row.statKey)}`" /></span>
                <strong>{{ formatV3StatValue(row.statKey, row.kind, row.value) }}</strong>
              </div>
              <div v-if="card.mineralInfo.grantsHeavyCritSource" class="eq-tip-stat">
                <span>{{ tr('equipment.mineralInfuseLabel') }}</span>
                <strong>{{ tr('equipment.tooltip.mineralHeavyCritGrant') }}</strong>
              </div>
            </template>
            <p v-else class="eq-tip-meta">{{ tr('equipment.tooltip.noMineralLabel') }}</p>
          </div>

          <p v-if="idx === 0" class="eq-tip-hint">
            {{
              hover.fromOverflow
                ? tr('equipment.bagUi.overflowHint')
                : hover.fromBag
                  ? (lockMode ? tr('equipment.tooltip.clickToLockHint') : tr('equipment.tooltip.clickToEquipHint'))
                  : tr('equipment.tooltip.clickToUnequipHint')
            }}
          </p>
        </template>
      </WuxiaCard>
    </div>
    </div>
  </aside>
  </Teleport>
</template>

<style scoped>
.eq-tooltip-wrap {
  position: fixed;
  z-index: 80;
  pointer-events: none;
  max-width: calc(100% - 24px);
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: none;
}
.eq-tooltip-wrap.is-teleported {
  z-index: 160;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
}
.eq-tooltip-wrap::-webkit-scrollbar {
  display: none;
}
.eq-tip-compare-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.eq-tip-card.wx-card {
  width: 380px;
  padding: 13px 16px;
  box-shadow: 0 14px 32px rgba(0, 0, 0, 0.72);
  color: #f3e4c4;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.eq-tip-card.wx-card.is-compare {
  width: 328px;
}
.eq-tip-role {
  font-size: 11px;
  font-weight: 700;
  color: #cbbba0;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.eq-tip-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 16px;
}
.eq-tip-badge {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid #b28a43;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.eq-tip-kv-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 3px;
  color: #d8c8a8;
  font-size: 12.5px;
}
.eq-tip-weili {
  padding: 4px 9px;
  border-radius: 4px;
  border: 1px solid rgba(232, 195, 90, 0.48);
  background: rgba(232, 195, 90, 0.12);
  color: #f4d98b;
  font-size: 13px;
}
.eq-tip-flags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.eq-tip-flag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  border: 1px solid rgba(178, 138, 67, 0.5);
}
.eq-tip-flag-icon {
  width: 14px;
  height: 14px;
  object-fit: contain;
  flex-shrink: 0;
}
.eq-tip-flag--lock { color: #f6e0a2; background: rgba(178, 138, 67, 0.16); }
.eq-tip-flag--set { color: #7ce2c5; border-color: #3fa68b; background: rgba(63, 166, 139, 0.16); }
.eq-tip-section {
  padding-top: 6px;
  border-top: 1px solid rgba(178, 138, 67, 0.28);
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.eq-tip-sec-title {
  font-size: 12.5px;
  font-weight: 700;
  color: #e8c35a;
}
.eq-tip-stat {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  color: #ede6d6;
  font-size: 13px;
}
.eq-tip-stat strong { color: #7ce2c5; font-variant-numeric: tabular-nums; flex-shrink: 0; white-space: nowrap; }
.eq-tip-meta { margin: 0; color: #cbbba0; font-size: 12px; line-height: 1.4; }
.eq-tip-warn { margin: 0; color: #f4a492; font-size: 12px; }
.eq-tip-stat-gate {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 700;
}
.eq-tip-stat-gate.is-met {
  color: #82ebd0;
  border: 1px solid rgba(63, 166, 139, 0.48);
  background: rgba(63, 166, 139, 0.14);
}
.eq-tip-stat-gate.is-unmet {
  color: #f4a492;
  border: 1px solid rgba(201, 88, 70, 0.56);
  background: rgba(181, 68, 50, 0.18);
}
.eq-tip-hint { margin: 2px 0 0; padding-top: 6px; border-top: 1px dashed rgba(178, 138, 67, 0.28); color: #e8c35a; font-size: 11.5px; }
</style>
