<script setup lang="ts">
// Right column (1fr) of 1:1 Hiep Tich panel: single scrollable Chi Tiet Chi So card (Owner 03).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { useTooltip } from '@/composables/useTooltip'
import { computePeriodicTurnRegenPreview } from '@/core/combat/WuxiaDamagePipeline'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { formatStatNumber } from './characterProgressionHelpers'
import SixArtsDetailSection from './SixArtsDetailSection.vue'

const props = defineProps<{
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const DETAIL_STAT_LABEL_FALLBACKS: Readonly<Record<string, string>> = {
  regenHpPerTick: 'Hồi Khí Huyết / 2s',
  regenMpPerTick: 'Hồi Nội Lực / 2s',
  battleStaminaRegenPerSec: 'Hồi Thể Khí / s',
}

const DETAIL_STAT_DESC_FALLBACKS: Readonly<Record<string, string>> = {
  regenHpPerTick: 'Lượng Khí Huyết hồi phục mỗi nhịp 2 giây từ Tâm Pháp, Cộng Hưởng và % Khí Huyết tối đa.',
  battleStaminaRegenPerSec: 'Tốc độ hồi phục Thể Khí chiến đấu mỗi giây dùng cho Võ Kỹ và Thân Pháp.',
}

function resolveDetailLabel(id: string): string {
  const key = `v3.char.detailStats.${id}.label`
  return te(key) ? t(key) : DETAIL_STAT_LABEL_FALLBACKS[id] ?? key
}

const detailRows = computed(() => {
  const a = props.v3Contracts?.unitStats.assembled
  if (!a) {
    return [
      { id: 'maxHp', value: '600' },
      { id: 'maxMp', value: '120' },
      { id: 'battleStaminaRegenPerSec', value: '10/s' },
      { id: 'attackSpeed', value: '100.0%' },
      { id: 'accuracy', value: '100%' },
      { id: 'critRate', value: '5.0%' },
      { id: 'dodgeRate', value: '5.0%' },
    ]
  }
  const pct = (rate: number) => `${(rate * 100).toFixed(1)}%`
  const neiDefPct = `${((1 - a.neiDefenceMultiplier) * 100).toFixed(1)}%`
  const { hpHealed: hpPerTick, mpRestored: mpPerTick } = computePeriodicTurnRegenPreview(a)
  return [
    { id: 'maxHp', value: formatStatNumber(a.maxHp) },
    { id: 'regenHpPerTick', value: formatStatNumber(hpPerTick) },
    { id: 'maxMp', value: formatStatNumber(a.maxMp) },
    { id: 'regenMpPerTick', value: formatStatNumber(mpPerTick) },
    { id: 'battleStaminaRegenPerSec', value: `${Number(a.battleStaminaRegenPerSec.toFixed(2))}/s` },
    { id: 'attackSpeed', value: pct(a.attackSpeed) },
    { id: 'critRate', value: pct(a.critRate) },
    { id: 'multiHitRate', value: pct(a.multiHitRate) },
    { id: 'criticalAvoidance', value: pct(a.criticalAvoidance) },
    { id: 'weaponWeiLi', value: formatStatNumber(a.weaponWeiLi) },
    { id: 'externalDamageFlat', value: formatStatNumber(a.externalDamageFlat) },
    { id: 'externalDamageBonusPct', value: pct(a.externalDamageBonusPct) },
    { id: 'internalDamageBonusPct', value: pct(a.internalDamageBonusPct) },
    { id: 'allDamageBonusPct', value: pct(a.allDamageBonusPct) },
    { id: 'accuracy', value: pct(a.accuracy) },
    { id: 'neiDefence', value: neiDefPct },
    { id: 'damageTakenReductionPct', value: pct(a.damageTakenReductionPct) },
    { id: 'dodgeRate', value: pct(a.dodgeRate) },
    { id: 'blockRating', value: formatStatNumber(a.blockRating) },
    { id: 'breakBlockRating', value: formatStatNumber(a.breakBlockRating) },
    { id: 'armorPenRate', value: pct(a.armorPenRate) },
    { id: 'mpCostReductionRate', value: pct(a.mpCostReductionRate) },
    { id: 'leechRate', value: pct(a.leechRate) },
    { id: 'healingEffectiveness', value: pct(a.healingEffectiveness) },
    { id: 'startShieldMaxHpRate', value: pct(a.startShieldMaxHpRate) },
    { id: 'regenHpTurnPct', value: pct(a.regenHpTurnPct) },
    { id: 'regenMpTurnPct', value: pct(a.regenMpTurnPct) },
    { id: 'moveSpeedMultiplier', value: pct(a.moveSpeedMultiplier) },
    { id: 'qingGong', value: formatStatNumber(a.qingGong) },
  ]
})

function onHoverDetail(event: MouseEvent | FocusEvent, id: string, value: string): void {
  const label = resolveDetailLabel(id)
  const hintKey = `v3.char.detailStats.${id}.desc`
  const description = te(hintKey) ? t(hintKey) : DETAIL_STAT_DESC_FALLBACKS[id]
  showTooltip(event.currentTarget as HTMLElement, {
    title: label,
    badge: value,
    description,
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <aside class="char-detail-col" data-testid="character-detail-scroll">
    <WuxiaCard as="section" :title="t('v3.char.detailsTitle')" class="char-detail-card">
      <dl class="char-detail-list">
        <div
          v-for="row in detailRows"
          :key="row.id"
          tabindex="0"
          @mouseenter="onHoverDetail($event, row.id, row.value)"
          @mouseleave="hideTooltip"
          @focus="onHoverDetail($event, row.id, row.value)"
          @blur="hideTooltip"
        >
          <dt>{{ resolveDetailLabel(row.id) }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>
    </WuxiaCard>
    <SixArtsDetailSection :v3-contracts="v3Contracts" />
  </aside>
</template>

<style scoped>
.char-detail-col {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.char-detail-card {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.char-detail-list {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  padding-bottom: 12px;
  mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 18px), transparent);
}

.char-detail-list::-webkit-scrollbar {
  display: none;
}

.char-detail-list > div {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 9px 2px;
  border-bottom: 1px solid #a98b4230;
  font-size: 14px;
  color: #f3e4c4;
  cursor: default;
}

.char-detail-list > div:hover {
  background: rgba(223, 188, 113, 0.08);
}

.char-detail-list dd {
  margin: 0;
  font-weight: 700;
  color: #dfbc71;
  font-variant-numeric: tabular-nums;
}
</style>
