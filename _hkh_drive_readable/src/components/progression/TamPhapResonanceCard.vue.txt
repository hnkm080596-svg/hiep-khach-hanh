<script setup lang="ts">
// Right-column card beneath Noi Thi on Van Hanh tab: displays the 5 Ngu Tinh stat cells and active resonances.
// (Zero header pill, zero Guantong/Aoyi UI boxes, zero Tang prefix, zero scrollbar).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCalligraphyWord from '@/components/common/WuxiaCalligraphyWord.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import { useTooltip } from '@/composables/useTooltip'
import { PIANXIANG_IDS, type PianxiangId } from '@/core/pianxiang/pianxiang'
import type { PianxiangResonanceSummary } from '@/core/pianxiang/PianxiangThresholds'
import { resolvePianxiangProjection } from '@/ui/wuxiaCalligraphyProjection'
import { resolveDominantPianxiang } from './tamPhapViewModel'

interface Props {
  resonance: PianxiangResonanceSummary
}

const props = defineProps<Props>()
const { t, te, locale } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function formatNatureChipVal(raw: number): number {
  if (raw <= 1e-6) return 0
  if (Math.abs(raw - Math.round(raw)) < 0.05) return Math.round(raw)
  return Number(raw.toFixed(1))
}

function formatLiveMonoBonus(eff: PianxiangResonanceSummary['monoByNature'][PianxiangId]): string {
  if (eff.activeTier === 0) {
    const missing = Math.max(1, Math.ceil(eff.pointsToNextTier))
    const fallback = `Chưa đạt ngưỡng kích hoạt (cần thêm ${missing} điểm để mở Bậc 1).`
    return te('v3.xinfa.ui.monoInactiveTip') ? tr('v3.xinfa.ui.monoInactiveTip', { missing }) : fallback
  }
  if (eff.nature === 'yin') return tr('v3.xinfa.ui.monoEffectYin', { pct: Math.round(eff.damageBonusPct * 100) })
  if (eff.nature === 'rou') return tr('v3.xinfa.ui.monoEffectRou', { pct: Math.round(eff.damageTakenReductionPct * 100) })
  if (eff.nature === 'yang') return tr('v3.xinfa.ui.monoEffectYang', { hp: eff.regenHpPerTurn, mp: eff.regenMpPerTurn })
  if (eff.nature === 'gang') return tr('v3.xinfa.ui.monoEffectGang', { pct: Math.round(eff.critRateBonus * 100) })
  return tr('v3.xinfa.ui.monoEffectDu', { dmg: eff.poisonBonusDamage })
}

function onHoverNature(event: MouseEvent | FocusEvent, px: PianxiangId): void {
  const mono = props.resonance.monoByNature[px]
  const val = formatNatureChipVal(mono.value)
  const nextLabel = mono.nextTier ? `${mono.nextTier}` : tr('v3.char.maxThresholdReached')
  const baseLine = tr('v3.char.pianxiangTooltipBody', { val, resist: val, tier: mono.activeTier, next: nextLabel })
  const liveLine = formatLiveMonoBonus(mono)
  showTooltip(event.currentTarget as HTMLElement | null, {
    title: tr(`v3.pianxiang.${px}`),
    badge: `${val}`,
    description: `${baseLine}\n${liveLine}`,
  })
}

const dominant = computed(() => resolveDominantPianxiang(props.resonance))
const dominantEffect = computed(() => props.resonance.monoByNature[dominant.value.nature])
const activeHarmony = computed(
  () => props.resonance.harmonies.find((h) => h.active) ?? props.resonance.harmonies[0] ?? null,
)

function formatMonoEffectDesc(): string {
  const eff = dominantEffect.value
  if (eff.activeTier === 0) {
    return tr('v3.xinfa.ui.monoPendingDesc', {
      missing: Math.ceil(eff.pointsToNextTier),
      nature: tr(`v3.pianxiang.${dominant.value.nature}`),
    })
  }
  if (eff.nature === 'yin') return tr('v3.xinfa.ui.monoEffectYin', { pct: Math.round(eff.damageBonusPct * 100) })
  if (eff.nature === 'rou') return tr('v3.xinfa.ui.monoEffectRou', { pct: Math.round(eff.damageTakenReductionPct * 100) })
  if (eff.nature === 'yang') return tr('v3.xinfa.ui.monoEffectYang', { hp: eff.regenHpPerTurn, mp: eff.regenMpPerTurn })
  if (eff.nature === 'gang') return tr('v3.xinfa.ui.monoEffectGang', { pct: Math.round(eff.critRateBonus * 100) })
  return tr('v3.xinfa.ui.monoEffectDu', { dmg: eff.poisonBonusDamage })
}

function formatHarmonyDesc(harmonyId: string, active: boolean): string {
  if (!active) return tr('v3.xinfa.ui.harmonyNotMetDesc')
  return `${tr(`v3.xinfa.harmonies.${harmonyId}`)} · ${tr('v3.xinfa.ui.harmonyActiveDesc')}`
}
</script>

<template>
  <WuxiaCard as="article" class="tp-resonance-card" data-testid="tp-resonance-card">
    <div class="nat-strip">
      <div
        v-for="px in PIANXIANG_IDS"
        :key="px"
        class="nat-chip"
        :class="{
          'is-dom': px === dominant.nature && dominant.rawValue > 1e-6,
          'is-zero': resonance.monoByNature[px].value <= 1e-6,
        }"
        tabindex="0"
        @mouseenter="onHoverNature($event, px)"
        @focus="onHoverNature($event, px)"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <span class="nat-chip__head">
          <WuxiaCalligraphyWord
            v-if="locale === 'vi'"
            :word="resolvePianxiangProjection(px).word"
            kind="pianxiang"
            :proj-key="px"
            :full-label="tr(`v3.pianxiang.${px}`)"
          />
          <span v-else class="nat-chip__name">{{ tr(`v3.pianxiang.${px}`) }}</span>
        </span>
        <strong class="nat-chip__val">{{ formatNatureChipVal(resonance.monoByNature[px].value) }}</strong>
      </div>
    </div>

    <div class="syn-grid">
      <div class="syn-box" :class="dominantEffect.activeTier > 0 ? 'is-lit' : 'is-dim'">
        <span class="syn-tag">
          <WuxiaCalligraphyWord
            v-if="locale === 'vi'"
            :word="resolvePianxiangProjection(dominant.nature).word"
            kind="pianxiang"
            :proj-key="dominant.nature"
            :full-label="tr(`v3.pianxiang.${dominant.nature}`)"
          />
          <template v-else>{{ tr(`v3.pianxiang.${dominant.nature}`) }}</template>
        </span>
        <span class="syn-desc">
          <WuxiaRichText :text="formatMonoEffectDesc()" />
        </span>
      </div>

      <div class="syn-box" :class="activeHarmony?.active ? 'is-lit' : 'is-dim'">
        <span class="syn-tag">
          <WuxiaRichText
            :text="activeHarmony ? tr(`v3.xinfa.harmonies.${activeHarmony.id}`) : tr('v3.xinfa.harmonies.hon_nguyen')"
          />
        </span>
        <span class="syn-desc">
          <WuxiaRichText :text="formatHarmonyDesc(activeHarmony?.id ?? 'hon_nguyen', Boolean(activeHarmony?.active))" />
        </span>
      </div>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.tp-resonance-card {
  flex: 0 0 auto;
  max-height: 52%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
}

.nat-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 5px;
}

.nat-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  padding: 4px 2px 3px;
  border-radius: 4px;
  background: rgba(24, 31, 26, 0.85);
  border: 1px solid rgba(178, 138, 67, 0.3);
  font-size: 10.5px;
  color: #d8c8a4;
  overflow: visible;
}

.nat-chip__head {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 0;
  max-width: 100%;
  line-height: 1.3;
}

.nat-chip__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 700;
  color: #f4d27d;
}

.nat-chip__val {
  font-size: 12px;
  line-height: 1.28;
  font-variant-numeric: tabular-nums;
}

.nat-chip.is-dom {
  background: rgba(94, 54, 15, 0.78);
  border-color: #f4b942;
  color: #ffe39c;
}

.nat-chip.is-zero {
  opacity: 0.8;
  border-color: rgba(178, 138, 67, 0.24);
}

.syn-grid {
  flex: 0 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
  align-content: start;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.syn-grid::-webkit-scrollbar {
  display: none;
}

.syn-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px 7px;
  border-radius: 4px;
  background: rgba(22, 32, 26, 0.78);
  border: 1px solid rgba(130, 185, 136, 0.35);
}

.syn-box.is-dim {
  border-color: rgba(160, 135, 92, 0.25);
  opacity: 0.68;
}

.syn-tag {
  font-size: 11.5px;
  font-weight: 700;
  color: #f5cd6d;
  line-height: 1.3;
}

.syn-desc {
  font-size: 11px;
  line-height: 1.3;
  color: #e2d6bc;
}
</style>
