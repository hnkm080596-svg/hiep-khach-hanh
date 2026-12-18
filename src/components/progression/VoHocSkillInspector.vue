<script setup lang="ts">
// Right column of Vo Hoc (Item 18 - Noi Thi):
// Clean SlotView hero, 3-row header, top-to-bottom frameless prose & unlocked tier effects directly on
// WuxiaCard lacquer ground separated only by thin gold dividers, and live damage/mobility metrics (zero px/i-frame/algebra).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCalligraphyWord from '@/components/common/WuxiaCalligraphyWord.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import type { ControlSchemeId } from '@/core/contracts/combat'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import { resolvePianxiangProjection } from '@/ui/wuxiaCalligraphyProjection'
import { wuxiaSkillIconUrl } from '@/ui/wuxiaChrome'
import {
  buildTierMilestonesForSkill,
  resolveSkillFormulaFallback,
  type VoHocJingjieTierVm,
  type VoHocSkillItemVm,
} from './voHocViewModel'
import { formatV34TierBonusSummary, resolveMartialMasteryTierName } from './xinfaSynergyTooltip'

const props = defineProps<{
  skill: VoHocSkillItemVm | null
  heldWeapon: WeaponMasteryKey
  mainPianxiang: PianxiangId | null
  selectedSlotKey: SkillSlotKey | null
  jingjieTiers: readonly VoHocJingjieTierVm[]
  controlScheme?: ControlSchemeId
}>()

const { t, te, locale } = useI18n()
const sepDot = ' \u00b7 '
const mpIconUrl = '/assets/ui/wuxia-ui/controls/icon-mp-cost-v1.png'

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trOr(key: string, fallback: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : fallback
}

const formula = computed(() => {
  if (!props.skill) return null
  return props.skill.formulaPreview ?? resolveSkillFormulaFallback(props.skill, props.mainPianxiang)
})

const skillTypeLabel = computed(() => {
  if (!props.skill) return ''
  if (props.skill.skillTier === 'tuyet') return t('v3.voHoc.slotRoles.slot2')
  if (props.skill.skillTier === 'tran') return t('v3.voHoc.slotRoles.slot4')
  if (props.skill.slotRole === 'slot3') return t('v3.voHoc.slotRoles.slot3')
  return t('v3.voHoc.slotRoles.slot1')
})

const skillNatureLabel = computed(() =>
  props.skill ? t(`v3.pianxiang.${props.skill.pianxiangType}`) : '',
)

const effectiveMpCost = computed(() =>
  props.skill?.effectiveMpCost ?? formula.value?.effectiveMpCost ?? props.skill?.mpCost ?? 0,
)

const chargesUnitLabel = computed(() => trOr('v3.voHoc.chargesUnit', 't\u1ea7ng'))
const hitsUnitLabel = computed(() => trOr('v3.voHoc.hitsUnit', '\u0111\u00f2n'))

const unlockedTierRows = computed(() => {
  if (!props.skill || props.skill.skillNodeLevel < 2) return []
  const list = props.skill.tierMilestones ?? buildTierMilestonesForSkill(props.skill.skillId, props.skill.skillNodeLevel)
  return list
    .filter((m) => m.level <= props.skill!.skillNodeLevel)
    .map((m) => ({
      level: m.level,
      tierName: resolveMartialMasteryTierName(m.level, tr),
      summary: formatV34TierBonusSummary(m.bonus, tr).join(' \u00b7 '),
    }))
    .filter((r) => r.summary.length > 0)
})

const advancedUnlockedDesc = computed(() => {
  if (!props.skill || props.skill.skillNodeLevel < 5) return ''
  const advKey = `skills.${props.skill.skillId}.advancedDesc`
  return te(advKey) ? t(advKey) : ''
})

const formulaNatureHint = computed(() => {
  if (!formula.value) return ''
  if (formula.value.isOffNature) return trOr('v3.voHoc.offNatureFormulaTag', 'Ngh\u1ecbch h\u1ec7 \u00d70.67')
  if (props.skill?.exchangeBypass) return `${t('v3.voHoc.exchangeBypassBadge')} \u00d70.85`
  return trOr('v3.voHoc.onNatureFormulaTag', 'Thu\u1eadn h\u1ec7 \u00d71.00')
})

const externalScalingText = computed(() => {
  const statName = tr('v3.stats.tiLi')
  return trOr(
    'v3.voHoc.scalingExternal',
    `Ngo\u1ea1i c\u00f4ng \u00b7 ${statName} & Binh Kh\u00ed`,
    { stat: statName },
  )
})

const internalScalingPrefix = computed(() =>
  trOr('v3.voHoc.scalingInternalPrefix', 'N\u1ed9i c\u00f4ng \u00b7 '),
)

const armorPiercePct = computed(() =>
  formula.value ? Math.round(formula.value.effectiveArmorPierceRate * 100) : 0,
)

function formatDashDistance(meters: number): string {
  const safeM = Number.isFinite(meters) && meters > 0 ? meters : 0
  const mStr = safeM.toFixed(1)
  const zhangStr = Math.max(0.1, safeM / 3.33).toFixed(1)
  return trOr('v3.voHoc.dashDistanceValue', `${zhangStr} tr\u01b0\u1ee3ng (${mStr} m)`, {
    zhang: zhangStr,
    m: mStr,
  })
}

function formatSecDuration(sec: number, decimals = 2): string {
  const secStr = sec.toFixed(decimals)
  return trOr('v3.voHoc.secUnit', `${secStr} gi\u00e2y`, { sec: secStr })
}
</script>

<template>
  <WuxiaCard as="aside" class="vh-col vh-insp-col" :title="t('v3.char.detailsTitle')" data-testid="vohoc-skill-inspector">
    <template v-if="skill && formula">
      <header class="insp-hero">
        <div class="insp-icon-box">
          <SlotView
            variant="item"
            :fill-container="true"
            :suppress-tooltip="true"
            :icon="wuxiaSkillIconUrl(skill.iconName)"
            :label="t(skill.nameKey)"
          />
        </div>

        <div class="insp-header-rows">
          <h3 class="insp-title" data-testid="vohoc-insp-name">{{ t(skill.nameKey) }}</h3>

          <div class="insp-type-row" data-testid="vohoc-insp-type-row">
            <span class="insp-skill-type">{{ skillTypeLabel }}</span>
            <span class="insp-dot">{{ sepDot }}</span>
            <span class="insp-nature" :class="`is-${skill.pianxiangType}`">
              <WuxiaCalligraphyWord
                v-if="locale === 'vi'"
                :word="resolvePianxiangProjection(skill.pianxiangType).word"
                kind="pianxiang"
                :proj-key="skill.pianxiangType"
                :full-label="skillNatureLabel"
                :preceded-by-text="true"
              />
              <template v-else>{{ skillNatureLabel }}</template>
            </span>
          </div>

          <div class="insp-mp-row" data-testid="vohoc-insp-mp-row">
            <img class="insp-mp-icon" :src="mpIconUrl" alt="" aria-hidden="true" />
            <span class="insp-mp-val" data-testid="vohoc-insp-mp">{{ effectiveMpCost }}</span>
            <span v-if="effectiveMpCost < formula.baseMpCost" class="insp-mp-base">({{ formula.baseMpCost }})</span>
          </div>
        </div>
      </header>

      <hr class="insp-divider" />

      <div class="insp-body">
        <p class="insp-desc" data-testid="vohoc-insp-desc">
          <WuxiaRichText :text="t(skill.descKey)" />
        </p>

        <template v-if="advancedUnlockedDesc">
          <hr class="insp-divider" />
          <p class="insp-advanced-desc" data-testid="vohoc-insp-advanced-desc">
            <WuxiaRichText :text="advancedUnlockedDesc" />
          </p>
        </template>

        <template v-if="unlockedTierRows.length > 0">
          <hr class="insp-divider" />
          <ul class="insp-unlocked-tiers" data-testid="vohoc-unlocked-tier-descs">
            <li v-for="row in unlockedTierRows" :key="row.level" class="insp-tier-row">
              <strong class="insp-tier-name">{{ row.tierName }}:</strong>
              <span class="insp-tier-text">{{ row.summary }}</span>
            </li>
          </ul>
        </template>

        <hr class="insp-divider" />

        <section
          v-if="formula.mobility?.isPureMobility"
          class="insp-formula-card is-mobility"
          data-testid="vohoc-mobility-card"
        >
          <div class="insp-formula-head">
            <span class="insp-formula-title">{{ trOr('v3.voHoc.mobilityMetricsTitle', 'Th\u00f4ng S\u1ed1 Th\u00e2n Ph\u00e1p') }}</span>
          </div>
          <div class="insp-metric-grid">
            <div class="insp-metric-row">
              <span>{{ trOr('v3.voHoc.dashDistanceLabel', 'C\u1ef1 ly l\u01b0\u1edbt') }}</span>
              <strong>{{ formatDashDistance(formula.mobility.dashMeterDistance) }}</strong>
            </div>
            <div class="insp-metric-row">
              <span>{{ trOr('v3.voHoc.evadeWindowLabel', 'Khinh th\u00e2n tr\u00e1nh \u0111\u00f2n') }}</span>
              <strong>{{ formatSecDuration(formula.mobility.iFrameDurationSec, 2) }}</strong>
            </div>
            <div class="insp-metric-row">
              <span>{{ trOr('v3.voHoc.chargesCooldownLabel', 'T\u00edch t\u1ee5 / H\u1ed3i chi\u00eau') }}</span>
              <strong>{{ formula.mobility.maxCharges }} {{ chargesUnitLabel }} {{ sepDot }} {{ formatSecDuration(formula.mobility.agileCooldownSec, 1) }}</strong>
            </div>
          </div>
        </section>

        <section
          v-else
          class="insp-formula-card"
          :class="formula.isOffNature ? 'is-off-nature' : 'is-on-nature'"
          data-testid="vohoc-formula-card"
        >
          <div class="insp-formula-head">
            <span class="insp-formula-title">{{ trOr('v3.voHoc.damageEstimateTitle', 'S\u00e1t Th\u01b0\u01a1ng \u01af\u1edbc T\u00ednh') }}</span>
          </div>

          <div class="insp-dmg-hero" :title="formulaNatureHint">
            <strong class="insp-dmg-val" data-testid="vohoc-formula-estimate">
              ~{{ formula.estimatedPerCastDamage.toLocaleString() }}
            </strong>
            <span class="insp-dmg-crit">
              ({{ trOr('v3.voHoc.critShortLabel', 'B\u1ea1o') }} {{ formula.estimatedPerCastCritDamage.toLocaleString() }})
            </span>
            <span v-if="formula.totalHitsPerCast > 1" class="insp-dmg-hits">
              {{ formula.totalHitsPerCast }} {{ hitsUnitLabel }}
            </span>
          </div>

          <p class="insp-formula-expr" data-testid="vohoc-formula-expr">
            <span class="insp-formula-prefix">{{ trOr('v3.voHoc.scalingPrefix', 'D\u1ef1a tr\u00ean:') }}</span>
            <template v-if="formula.damageType === 'external'">
              {{ ' ' }}{{ externalScalingText }}
            </template>
            <template v-else>
              {{ ' ' }}{{ internalScalingPrefix }}<WuxiaCalligraphyWord
                v-if="locale === 'vi'"
                :word="resolvePianxiangProjection(skill.pianxiangType).word"
                kind="pianxiang"
                :proj-key="skill.pianxiangType"
                :full-label="skillNatureLabel"
                :preceded-by-text="true"
              /><template v-else>{{ skillNatureLabel }}</template>
            </template>
          </p>

          <div v-if="armorPiercePct > 0 || formula.mobility" class="insp-metric-grid">
            <div v-if="armorPiercePct > 0" class="insp-metric-row" data-testid="vohoc-armor-pierce-row">
              <span>{{ trOr('v3.voHoc.formulaArmorPenLabel', 'Xuy\u00ean gi\u00e1p') }}</span>
              <strong>{{ armorPiercePct }}%</strong>
            </div>
            <div v-if="formula.mobility" class="insp-metric-row">
              <span>{{ trOr('v3.voHoc.dashDistanceLabel', 'C\u1ef1 ly l\u01b0\u1edbt') }}</span>
              <strong>{{ formatDashDistance(formula.mobility.dashMeterDistance) }}</strong>
            </div>
            <div v-if="formula.mobility" class="insp-metric-row">
              <span>{{ trOr('v3.voHoc.evadeWindowLabel', 'Khinh th\u00e2n tr\u00e1nh \u0111\u00f2n') }}</span>
              <strong>{{ formatSecDuration(formula.mobility.iFrameDurationSec, 2) }}</strong>
            </div>
          </div>
        </section>
      </div>
    </template>

    <div v-else class="vh-insp-empty" data-testid="vohoc-inspector-empty">
      {{ t('v3.voHoc.inspectorEmpty') }}
    </div>
  </WuxiaCard>
</template>

<style scoped>
.vh-col.wx-card--titled {
  position: relative;
  height: 100%;
  min-height: 0;
  padding: 36px 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.insp-hero {
  flex: 0 0 auto;
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
}

.insp-icon-box { position: relative; width: 58px; height: 58px; }
.insp-header-rows { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.insp-title { margin: 0; font-size: 15px; font-weight: 700; color: #fff2cf; line-height: 1.32; padding-block: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.insp-type-row { display: flex; align-items: center; gap: 5px; font-size: 12px; line-height: 1.35; overflow: visible; }
.insp-skill-type { color: #e2d1a8; font-weight: 600; }
.insp-dot { color: #9c865b; }
.insp-nature { display: inline-flex; align-items: center; font-weight: 700; overflow: visible; }
.insp-nature.is-yin { color: #7dd3fc; }
.insp-nature.is-rou { color: #86efac; }
.insp-nature.is-yang { color: #fca55a; }
.insp-nature.is-gang { color: #fde047; }
.insp-nature.is-du { color: #c084fc; }

.insp-mp-row { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #a7d8ff; font-weight: 700; font-variant-numeric: tabular-nums; }
.insp-mp-icon { width: 16px; height: 16px; object-fit: contain; display: block; }
.insp-mp-base { font-size: 10.5px; color: #7f94a8; text-decoration: line-through; font-weight: 500; }

.insp-divider {
  flex: 0 0 auto;
  width: 100%;
  height: 1px;
  margin: 0;
  border: 0;
  background: linear-gradient(90deg, transparent, rgba(196, 154, 76, 0.55) 18%, rgba(196, 154, 76, 0.55) 82%, transparent);
}

.insp-body {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.insp-body::-webkit-scrollbar { display: none; }
.insp-desc { margin: 0; font-size: 12px; line-height: 1.5; color: #dfd4bb; }

.insp-advanced-desc {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 11.5px;
  line-height: 1.48;
  color: #f4df9d;
}

.insp-unlocked-tiers {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.insp-tier-row { font-size: 11px; line-height: 1.38; color: #dfeedf; }
.insp-tier-name { color: #8cf0b8; margin-right: 4px; }

.insp-formula-card {
  margin-top: 0;
  padding: 0;
  border: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.insp-formula-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.insp-formula-title { font-size: 11.5px; font-weight: 700; color: #e8d8b0; }

.insp-dmg-hero { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; }
.insp-dmg-val { font-size: 18px; font-weight: 800; font-variant-numeric: tabular-nums; color: #ffe69c; }
.insp-formula-card.is-on-nature .insp-dmg-val { color: #9ff7c4; }
.insp-formula-card.is-off-nature .insp-dmg-val { color: #ff8a7a; }
.insp-dmg-crit { font-size: 11px; color: #d6c5a0; font-variant-numeric: tabular-nums; }
.insp-formula-card.is-on-nature .insp-dmg-crit { color: #bfead0; }
.insp-formula-card.is-off-nature .insp-dmg-crit { color: #f5b8ad; }
.insp-dmg-hits { font-size: 10.5px; color: #f5cd6d; font-weight: 700; }

.insp-formula-expr { margin: 0; font-size: 11.5px; color: #e4d4af; line-height: 1.4; }
.insp-formula-prefix { color: #b7a47b; font-weight: 600; }
.insp-metric-grid { display: flex; flex-direction: column; gap: 3px; padding-top: 2px; }
.insp-metric-row { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: #c7baa0; }
.insp-metric-row strong { color: #faecc8; font-variant-numeric: tabular-nums; }

.vh-insp-empty { margin: auto; text-align: center; font-size: 13px; color: #b5a480; line-height: 1.5; padding: 16px; }
</style>
