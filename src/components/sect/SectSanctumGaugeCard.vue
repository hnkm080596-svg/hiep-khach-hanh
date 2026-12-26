<script setup lang="ts">
// Area B (Gauge, Auto-Duty Board, Meditation, Penance Guidance & Exit Trial) card for SectSanctumTab.
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { SectCombatGaugeSnapshot, SectDutyBoardState } from '@/core/contracts/sect'
import {
  getSectAutoDutyProgress,
  isSectAutoDutyClaimed,
  SECT_AUTO_DUTY_CATALOG,
} from '@/core/sect/sectAutoDutyBoard'
import {
  resolveSectExitFormationId,
  type SectExitFormationId,
  type SectExitTrialSnapshot,
} from '@/core/sect/SectExitTrialRuntime'
import SectIconGlyph from './SectIconGlyph.vue'
import SectOrnateFrame from './SectOrnateFrame.vue'
import { resolveSectDutyVisual, type SectPresentationTheme } from './sectPresentationThemes'

interface SectGuideTarget {
  readonly zoneId: string
  readonly npcId: string
}

interface Props {
  sectId: string
  theme: SectPresentationTheme
  gauge: SectCombatGaugeSnapshot
  dutyBoard?: SectDutyBoardState
  currentActivityEnergy: number
  hasConvertibleBranch: boolean
  isLawfulExitCleared: boolean
  needsPenance?: boolean
  penanceGuideTarget?: SectGuideTarget | null
  activeSectExitTrial?: SectExitTrialSnapshot | null
  currentZoneId?: string
  inCombat?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  dutyBoard: undefined,
  needsPenance: false,
  penanceGuideTarget: null,
  activeSectExitTrial: null,
  currentZoneId: undefined,
  inCombat: false,
})

const emit = defineEmits<{
  (e: 'action', payload: SectPanelAction): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
  (e: 'startSectExitTrial', formationId: SectExitFormationId): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const isOrnatePlaque = computed(() => props.theme.sanctumPlaqueStyle === 'ornate')

function sectText(
  subKey: string,
  fallbackKey: string,
  params?: Record<string, string | number>,
): string {
  const scoped = props.sectId ? `sects.${props.sectId}.sanctum.${subKey}` : ''
  if (scoped && te(scoped)) return params ? t(scoped, params) : t(scoped)
  return params ? t(fallbackKey, params) : t(fallbackKey)
}

const gaugeStateLabel = computed(() => sectText(`gaugeStates.${props.gauge.stateId}`, `sects.gaugeStates.${props.gauge.stateId}`))
const gaugeFillPercent = computed(() => {
  const cap = Math.max(1, props.gauge.capValue)
  return Math.min(100, Math.max(0, Math.round((props.gauge.primaryValue / cap) * 100)))
})

const autoDuties = computed(() => {
  const board = props.dutyBoard ?? {
    dayBucket: 0, weekBucket: 0, dailyKills: 0, dailyRestCycles: 0, dailyCraftOrDrills: 0,
    weeklyKills: 0, weeklyCraftOrDrills: 0, claimedDailyIds: [], claimedWeeklyIds: [],
  }
  return SECT_AUTO_DUTY_CATALOG.map((def) => {
    const progress = getSectAutoDutyProgress(board, def)
    const claimed = isSectAutoDutyClaimed(board, def)
    return {
      def,
      visual: resolveSectDutyVisual(props.sectId, def.dutyKey),
      progress: Math.min(def.targetCount, progress),
      claimed,
      canClaim: !claimed && progress >= def.targetCount,
    }
  })
})

const sutraChantMood = computed(() => props.gauge.sutraChantMood ?? null)
const claimShortLabel = computed(() => (te('sects.short.claimBtn') ? t('sects.short.claimBtn') : t('jianghu.quests.claimBtn')))
const penanceGuideLabel = computed(() => sectText('penanceGuideBtn', 'sects.sanctum.penanceGuideBtn'))
const sutraShortLabel = computed(() => {
  if (!te(props.theme.sutraBtnKey)) return props.theme.sutraBtnFallback
  const mood = sutraChantMood.value
  return mood
    ? t(props.theme.sutraBtnKey, { cost: mood.hoatLucCost, mood: mood.moodGain, used: mood.dailyUsed, cap: mood.dailyCap })
    : t(props.theme.sutraBtnKey)
})

const exitFormationId = computed<SectExitFormationId | null>(() => resolveSectExitFormationId(props.sectId))
const isExitTrialActive = computed(() => props.activeSectExitTrial?.status === 'active')
const isOutsideSectHq = computed(() => Boolean(props.currentZoneId) && props.currentZoneId !== props.theme.hqZoneId)

const lawfulExitButtonLabel = computed(() => {
  if (props.isLawfulExitCleared) {
    return te('sects.short.trialClearedBtn') ? t('sects.short.trialClearedBtn') : t('sectExit.trialClearedLabel')
  }
  const trial = props.activeSectExitTrial
  if (trial && trial.status === 'active') {
    return t('sectExit.trialActiveLabel', { wave: trial.currentWave, total: trial.totalWaves, alive: trial.livingEnemyCount })
  }
  return te(props.theme.lawfulExitBtnKey) ? t(props.theme.lawfulExitBtnKey) : props.theme.lawfulExitBtnFallback
})

function handleGuidePenance(): void {
  if (!props.penanceGuideTarget || !props.needsPenance || props.inCombat) return
  emit('guideZone', props.penanceGuideTarget.zoneId, props.penanceGuideTarget.npcId)
}

function handleStartSectExitTrial(): void {
  if (!exitFormationId.value || props.isLawfulExitCleared || isExitTrialActive.value || props.inCombat || isOutsideSectHq.value) return
  emit('startSectExitTrial', exitFormationId.value)
}

function showGaugeTooltip(ev: MouseEvent | FocusEvent): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: t(props.gauge.gaugeNameKey),
    badge: gaugeStateLabel.value,
    description: sectText('gaugeBalance', 'sects.gaugeBalance', {
      state: gaugeStateLabel.value,
      primary: Math.round(props.gauge.primaryValue),
      cap: props.gauge.capValue,
      secondary: props.gauge.secondaryValue,
      margin: props.gauge.marginValue,
    }),
  })
}

function showDutyTooltip(ev: MouseEvent | FocusEvent, item: (typeof autoDuties.value)[number]): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: te(item.def.nameKey) ? t(item.def.nameKey) : item.visual.fallbackLabel,
    badge: `+${item.def.contributionReward} ${t('sects.sanctum.contribShort')} (${item.progress}/${item.def.targetCount})`,
    description: te(item.def.descKey) ? t(item.def.descKey) : undefined,
  })
}

function showSutraTooltip(ev: MouseEvent | FocusEvent): void {
  const mood = sutraChantMood.value
  if (!mood) return
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: sutraShortLabel.value,
    description: t('sects.dutySutraChantMood', { cost: mood.hoatLucCost, mood: mood.moodGain, used: mood.dailyUsed, cap: mood.dailyCap }),
  })
}

function showExitTrialTooltip(ev: MouseEvent | FocusEvent): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: lawfulExitButtonLabel.value,
    description: sectText('dutyLawfulExitClear', 'sects.dutyLawfulExitClear'),
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <article class="s-card s-card--gauge">
    <SectOrnateFrame
      :variant="theme.frameVariant"
      :plaque-title="isOrnatePlaque ? t(gauge.gaugeNameKey) : undefined"
      compact
      class="gauge-frame"
    >
      <template v-if="!isOrnatePlaque">
        <h4 class="gauge-clean-title">{{ t(gauge.gaugeNameKey) }}</h4>
        <div class="gauge-flourish" aria-hidden="true">
          <svg viewBox="0 0 180 12" width="144" height="10">
            <path d="M6 6H74M106 6H174" stroke="currentColor" stroke-width="0.9" opacity="0.55" />
            <path d="M78 6C83 2 87 2 90 6C93 2 97 2 102 6C97 10 93 10 90 6C87 10 83 10 78 6Z" fill="currentColor" opacity="0.88" />
          </svg>
        </div>
      </template>

      <div
        class="gauge-meter-wrap"
        tabindex="0"
        @mouseenter="showGaugeTooltip($event)"
        @focus="showGaugeTooltip($event)"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <template v-if="theme.meterStyle === 'gold_lotus'">
          <div class="gauge-state-center">
            <span class="state-chip" :data-state="gauge.stateId">{{ gaugeStateLabel }}</span>
          </div>
          <div class="jeweled-meter">
            <div class="jeweled-track">
              <div class="jeweled-fill" :style="{ width: `${gaugeFillPercent}%` }" />
              <span class="jeweled-centered-num">{{ Math.round(gauge.primaryValue) }} / {{ gauge.capValue }}</span>
            </div>
            <SectIconGlyph kind="lotus_emblem" :size="26" class="lotus-cap-ornament" />
          </div>
        </template>

        <template v-else>
          <div class="row-between">
            <span class="jade-state-label" :data-state="gauge.stateId">{{ gaugeStateLabel }}</span>
            <strong class="meter-num">{{ Math.round(gauge.primaryValue) }} / {{ gauge.capValue }}</strong>
          </div>
          <div class="jade-orb-track">
            <div class="jade-orb-fill" :style="{ width: `${gaugeFillPercent}%` }" />
            <span
              class="jade-orb-tip"
              :style="{ left: `calc(${Math.max(3, Math.min(98, gaugeFillPercent))}% - 5px)` }"
              aria-hidden="true"
            />
          </div>
        </template>

        <div class="gauge-sub-metric">
          <span>{{ theme.secondaryMetricLabel }}: <strong>{{ gauge.secondaryValue }}</strong></span>
          <span aria-hidden="true">&middot;</span>
          <span>{{ Math.round(gauge.marginValue) >= 0 ? `+${Math.round(gauge.marginValue)}` : Math.round(gauge.marginValue) }}</span>
        </div>
      </div>

      <div class="auto-duties-box" data-testid="sect-auto-duties-list">
        <div
          v-for="item in autoDuties"
          :key="item.def.dutyKey"
          class="auto-duty-row"
          :data-testid="`sect-auto-duty-${item.def.dutyKey}`"
          tabindex="0"
          @mouseenter="showDutyTooltip($event, item)"
          @focus="showDutyTooltip($event, item)"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <span class="duty-icon-ring" :class="isOrnatePlaque ? 'is-bare' : 'is-medallion'">
            <SectIconGlyph kind="duty" :variant="item.visual.glyph" :size="isOrnatePlaque ? 24 : 28" />
          </span>
          <div class="auto-duty-copy">
            <strong class="duty-title">
              {{ te(item.visual.labelKey) ? t(item.visual.labelKey) : item.visual.fallbackLabel }}
            </strong>
            <span class="duty-sub">
              {{ item.def.contributionReward }} {{ t('sects.sanctum.contribShort') }} &middot; {{ item.progress }}/{{ item.def.targetCount }}
            </span>
          </div>
          <span v-if="item.claimed" class="duty-claimed-pill">{{ t('jianghu.quests.claimedBadge') }}</span>
          <button
            v-else
            type="button"
            class="s-btn s-btn--mini"
            :class="isOrnatePlaque ? 's-btn--dark-bronze' : 's-btn--slate-bronze'"
            :disabled="!item.canClaim"
            :data-testid="`btn-claim-sect-duty-${item.def.dutyKey}`"
            @click="emit('action', { kind: 'claim_auto_duty', dutyKey: item.def.dutyKey })"
          >
            {{ claimShortLabel }}
          </button>
        </div>
      </div>

      <div class="duties-footer">
        <button
          v-if="penanceGuideTarget"
          type="button"
          class="s-btn is-full is-compact"
          :class="isOrnatePlaque ? 's-btn--dark-bronze' : 's-btn--dark-amber'"
          :disabled="!needsPenance || inCombat"
          :title="penanceGuideLabel"
          data-testid="btn-sect-guide-penance"
          @click="handleGuidePenance"
        >
          {{ penanceGuideLabel }}
        </button>
        <button
          v-if="hasConvertibleBranch"
          type="button"
          class="s-btn s-btn--gold is-full is-compact"
          data-testid="btn-duty-convert-xuat-gia"
          @click="emit('action', { kind: 'duty', dutyId: 'convert_to_xuat_gia' })"
        >
          {{ t('sects.dutyConvertXuatGia') }}
        </button>
        <div class="duties-pair">
          <button
            v-if="sutraChantMood"
            type="button"
            class="s-btn"
            :class="isOrnatePlaque ? 's-btn--dark-bronze' : 's-btn--slate-silver'"
            :disabled="
              sutraChantMood.dailyUsed >= sutraChantMood.dailyCap ||
                currentActivityEnergy + 1e-6 < sutraChantMood.hoatLucCost
            "
            data-testid="btn-duty-sutra-chant"
            @click="emit('action', { kind: 'duty', dutyId: 'sutra_chant_mood' })"
            @mouseenter="showSutraTooltip($event)"
            @focus="showSutraTooltip($event)"
            @mouseleave="hideTooltip"
            @blur="hideTooltip"
          >
            {{ sutraShortLabel }}
          </button>
          <button
            type="button"
            class="s-btn"
            :class="isOrnatePlaque ? 's-btn--dark-bronze' : 's-btn--dark-amber'"
            :disabled="!exitFormationId || isLawfulExitCleared || isExitTrialActive || inCombat || isOutsideSectHq"
            data-testid="btn-duty-clear-lawful-exit"
            @click="handleStartSectExitTrial"
            @mouseenter="showExitTrialTooltip($event)"
            @focus="showExitTrialTooltip($event)"
            @mouseleave="hideTooltip"
            @blur="hideTooltip"
          >
            {{ lawfulExitButtonLabel }}
          </button>
        </div>
      </div>
    </SectOrnateFrame>
  </article>
</template>

<style scoped>
.s-card--gauge { position: relative; z-index: 1; grid-area: gauge; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.gauge-frame { flex: 1 1 auto; }
.row-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.meter-num { font-size: 12px; font-variant-numeric: tabular-nums; }
.gauge-clean-title { margin: 0; font-size: 14.5px; font-weight: 700; color: #f1f5fa; text-align: center; }
.gauge-flourish { display: flex; justify-content: center; color: #d8b86b; margin-top: -3px; }
.gauge-meter-wrap { display: flex; flex-direction: column; gap: 5px; cursor: help; }
.gauge-state-center { display: flex; justify-content: center; }
.state-chip { padding: 2px 12px; border-radius: 999px; border: 1px solid rgba(215, 158, 52, 0.68); background: rgba(112, 74, 22, 0.34); color: #ffe8a8; font-size: 11.5px; font-weight: 700; }

.jeweled-meter { position: relative; width: 100%; display: flex; align-items: center; padding-right: 13px; }
.jeweled-track { position: relative; flex: 1 1 auto; height: 17px; border-radius: 999px 0 0 999px; border: 1px solid rgba(215, 158, 52, 0.66); border-right: 0; background: linear-gradient(180deg, rgba(14, 9, 4, 0.88), rgba(26, 18, 8, 0.84)); overflow: hidden; box-shadow: inset 0 2px 3px -1px rgba(0, 0, 0, 0.72); -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 12px), rgba(0, 0, 0, 0.35) calc(100% - 5px), transparent 100%); mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 12px), rgba(0, 0, 0, 0.35) calc(100% - 5px), transparent 100%); }
.jeweled-fill { height: 100%; background: linear-gradient(90deg, #8e5415 0%, #d29332 58%, #ffe07c 100%); box-shadow: inset 0 1px 0 rgba(255, 244, 200, 0.52); }
.jeweled-centered-num { position: absolute; inset: 0; display: grid; place-items: center; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; color: #fff6dc; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.92); }
.lotus-cap-ornament { position: absolute; right: 0; top: 50%; transform: translateY(-56%); z-index: 2; pointer-events: none; }

.jade-state-label { font-size: 12px; font-weight: 700; color: #9be8c8; }
.jade-orb-track { position: relative; height: 8px; border-radius: 999px; border: 1px solid rgba(164, 184, 198, 0.42); background: rgba(10, 14, 18, 0.78); }
.jade-orb-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #1b5c48 0%, #41ba8e 70%, #9af5cf 100%); }
.jade-orb-tip { position: absolute; top: 50%; transform: translateY(-50%); width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid #e6fff4; background: #6bf2be; box-shadow: 0 0 8px rgba(107, 242, 190, 0.82); pointer-events: none; }
.gauge-sub-metric { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; color: var(--sect-muted); }
.gauge-sub-metric strong { color: var(--sect-accent-strong); }

.auto-duties-box { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 5px; overflow-y: auto; padding-right: 3px; scrollbar-width: thin; scrollbar-color: var(--sect-border, #b28a43) rgba(0, 0, 0, 0.22); }
.auto-duty-row { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 4px; border: 1px solid var(--sect-border-soft); background: rgba(12, 14, 18, 0.48); flex-shrink: 0; }
.duty-icon-ring { width: 30px; height: 30px; display: grid; place-items: center; flex-shrink: 0; }
.duty-icon-ring.is-medallion { width: 32px; height: 32px; border-radius: 50%; border: 1px solid rgba(176, 194, 214, 0.36); background: rgba(20, 27, 36, 0.8); }
.duty-icon-ring.is-bare { width: 26px; height: 26px; }
.auto-duty-copy { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.duty-title { font-size: 12px; color: var(--sect-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.duty-sub { font-size: 10.5px; color: var(--sect-muted); font-variant-numeric: tabular-nums; }
.duty-claimed-pill { padding: 2px 8px; border-radius: 4px; border: 1px solid rgba(82, 183, 136, 0.45); background: rgba(33, 128, 100, 0.2); color: #92eac2; font-size: 10.5px; font-weight: 700; white-space: nowrap; }

.duties-footer { display: flex; flex-direction: column; gap: 5px; margin-top: auto; padding-top: 4px; border-top: 1px solid var(--sect-border-soft); }
.duties-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.s-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 30px; padding: 4px 10px; border-radius: 4px; font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: transform 120ms ease, opacity 140ms ease; }
.s-btn.is-full { width: 100%; }
.s-btn.is-compact { min-height: 27px; font-size: 11.5px; }
.s-btn--mini { min-height: 26px; min-width: 54px; padding: 0 10px; font-size: 11.5px; }
.s-btn:not(:disabled):hover { transform: translateY(-1px); }
.s-btn:disabled { opacity: 0.44; cursor: not-allowed; }
.s-btn--gold { border: 1px solid #e4b558; background: linear-gradient(180deg, #b8822e 0%, #734d16 100%); color: #fff2c8; box-shadow: inset 0 1px 0 rgba(255, 232, 168, 0.36); }
.s-btn--dark-bronze { border: 1px solid rgba(215, 158, 52, 0.56); background: linear-gradient(180deg, rgba(44, 32, 16, 0.92), rgba(24, 17, 9, 0.96)); color: #f4dfae; }
.s-btn--slate-bronze { border: 1px solid rgba(182, 168, 134, 0.48); background: linear-gradient(180deg, rgba(36, 40, 46, 0.92), rgba(22, 26, 30, 0.96)); color: #ece3cc; }
.s-btn--slate-silver { border: 1px solid rgba(176, 194, 212, 0.56); background: linear-gradient(180deg, rgba(34, 44, 56, 0.92), rgba(20, 26, 34, 0.96)); color: #e8f0f8; }
.s-btn--dark-amber { border: 1px solid rgba(204, 158, 76, 0.62); background: linear-gradient(180deg, rgba(58, 42, 20, 0.92), rgba(32, 23, 11, 0.96)); color: #f5dfae; }
</style>
