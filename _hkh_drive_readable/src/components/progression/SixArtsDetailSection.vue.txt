<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { resolveSixArtTierProgress } from '@/core/six-arts/SixArtsSystem'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'

const SIX_ARTS_ORDER: readonly SixArtKey[] = [
  'cong_tuong',
  'cam_nghe',
  'ky_nghe',
  'y_thuat',
  'doc_thuat',
  'tuu_nghe',
]

const props = defineProps<{
  v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const { t, te } = useI18n()

const sectionTitle = computed(() =>
  te('v3.char.sixArtsTitle') ? t('v3.char.sixArtsTitle') : 'Lục Nghệ',
)

const sixArtsRows = computed(() => {
  const sixArts = (props.v3Contracts?.sixArtsHomestead?.sixArts as
    | Partial<Record<SixArtKey, { readonly score?: number; readonly exp?: number }>>
    | undefined) ?? {}
  return SIX_ARTS_ORDER.map((key) => {
    const raw = sixArts[key]
    const info = resolveSixArtTierProgress(Number(raw?.score ?? 0), Number(raw?.exp ?? 0))
    const tierName = te(`v3.char.sixArtTierNames.${info.tierTitleId}`)
      ? t(`v3.char.sixArtTierNames.${info.tierTitleId}`)
      : info.tierTitleId
    const valueText = te('v3.char.sixArtScoreExp')
      ? t('v3.char.sixArtScoreExp', {
          tier: info.tier,
          maxTier: info.maxTier,
          tierName,
          score: info.score,
          max: info.maxScore,
        })
      : `Bậc ${info.tier}/${info.maxTier} · ${tierName}`
    const tooltipText = te('v3.char.sixArtProficiencyTooltip')
      ? t('v3.char.sixArtProficiencyTooltip', { score: info.score, max: info.maxScore })
      : `${info.score} / ${info.maxScore}`
    return {
      key,
      label: te(`homestead.sixArtsNames.${key}`) ? t(`homestead.sixArtsNames.${key}`) : key,
      score: info.score,
      expPct: info.tierProgressPct,
      valueText,
      tooltipText,
    }
  })
})
</script>

<template>
  <WuxiaCard as="section" :title="sectionTitle" class="six-arts-detail-card" data-testid="char-six-arts-section">
    <ul class="six-arts-list">
      <li
        v-for="art in sixArtsRows"
        :key="art.key"
        class="six-art-row"
        :title="art.tooltipText"
        :data-testid="`char-six-art-${art.key}`"
      >
        <div class="six-art-head">
          <span class="six-art-name">{{ art.label }}</span>
          <strong class="six-art-val" :data-testid="`char-six-art-val-${art.key}`">{{ art.valueText }}</strong>
        </div>
        <div class="six-art-bar-track" aria-hidden="true">
          <div class="six-art-bar-fill" :style="{ width: `${art.expPct}%` }" />
        </div>
      </li>
    </ul>
  </WuxiaCard>
</template>

<style scoped>
.six-arts-detail-card {
  flex: 0 0 auto;
}
.six-arts-detail-card.wx-card--titled {
  padding: 38px 12px 12px;
}
.six-arts-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.six-art-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 3px 2px 5px;
  border-bottom: 1px solid #a98b4230;
}
.six-art-row:last-child {
  border-bottom: 0;
  padding-bottom: 1px;
}
.six-art-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.six-art-name {
  font-size: 12.5px;
  line-height: 1.35;
  color: #f3e4c4;
}
.six-art-val {
  font-size: 12.5px;
  font-weight: 700;
  color: #dfbc71;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.six-art-bar-track {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: rgba(14, 20, 17, 0.92);
  border: 1px solid rgba(196, 156, 82, 0.34);
  overflow: hidden;
}
.six-art-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #b6842c 0%, #f0cb72 100%);
}
</style>
