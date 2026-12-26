<script setup lang="ts">
// Area A (Rank & Departure) card for SectSanctumTab supporting altar-gold and Yang Xuan-paper layouts.
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '@/composables/useTooltip'
import type { SectPanelAction } from '@/components/world/dispatchM3Action'
import type { SectRankDuty } from '@/core/sect/MartialSectKit'
import SectIconGlyph from './SectIconGlyph.vue'
import SectOrnateFrame from './SectOrnateFrame.vue'
import type { SectPresentationTheme } from './sectPresentationThemes'

interface SectGuideTarget {
  readonly zoneId: string
  readonly npcId: string
}

interface Props {
  sectId: string
  theme: SectPresentationTheme
  rankId: string | null
  contribution: number
  nextRankInfo: SectRankDuty | null
  meetsRealm?: boolean
  titleText: string
  rejoinCooldownDays?: number
  isLawfulExitCleared?: boolean
  isRankTrialCleared?: boolean
  rankTrialGuideTarget?: SectGuideTarget | null
  inCombat?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  meetsRealm: true,
  rejoinCooldownDays: 7,
  isLawfulExitCleared: true,
  isRankTrialCleared: true,
  rankTrialGuideTarget: null,
  inCombat: false,
})

const emit = defineEmits<{
  (e: 'action', payload: SectPanelAction): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const confirmBetrayOpen = ref(false)

const isOrnatePlaque = computed(() => props.theme.sanctumPlaqueStyle === 'ornate')
const canPromote = computed(
  () =>
    !props.inCombat &&
    props.meetsRealm &&
    props.isRankTrialCleared &&
    Boolean(props.nextRankInfo) &&
    props.contribution >= (props.nextRankInfo?.requiredContribution ?? Number.POSITIVE_INFINITY),
)
const showRankTrialGuide = computed(
  () => Boolean(props.nextRankInfo && props.rankTrialGuideTarget && !props.isRankTrialCleared),
)
const canLeaveLawfully = computed(() => !props.inCombat && Boolean(props.isLawfulExitCleared))

const contribProgressPct = computed(() => {
  const req = props.nextRankInfo?.requiredContribution ?? 0
  if (req <= 0) return 100
  return Math.min(100, Math.max(0, Math.round((props.contribution / req) * 100)))
})

const promoteShortLabel = computed(() =>
  te('sects.short.promoteBtn') ? t('sects.short.promoteBtn') : t('sects.promoteBtn'),
)
const rankTrialGuideLabel = computed(() => t('sects.sanctum.rankTrialGuideBtn'))
const leaveShortLabel = computed(() =>
  te('sects.short.leaveBtn') ? t('sects.short.leaveBtn') : t('sects.leaveLawfullyBtn'),
)
const betrayShortLabel = computed(() =>
  te('sects.short.betrayBtn') ? t('sects.short.betrayBtn') : t('sects.betrayBtn'),
)

function handleGuideRankTrial(): void {
  if (!props.rankTrialGuideTarget || props.inCombat) return
  emit('guideZone', props.rankTrialGuideTarget.zoneId, props.rankTrialGuideTarget.npcId)
}

function submitBetrayConfirmed(): void {
  confirmBetrayOpen.value = false
  emit('action', { kind: 'betray_sect', reason: 'voluntary' })
}

function showRankTooltip(ev: MouseEvent | FocusEvent): void {
  const el = ev.currentTarget as HTMLElement | null
  const rankTitle = props.rankId ? t(`sects.ranks.${props.rankId}`) : t(`sects.${props.sectId}.name`)
  const nextDesc = props.nextRankInfo
    ? t('sects.sanctum.nextRankLabel', { rank: t(`sects.ranks.${props.nextRankInfo.rankId}`) })
    : t('sects.sanctum.maxRankLabel')
  showTooltip(el, {
    title: rankTitle,
    badge: props.nextRankInfo
      ? `${Math.floor(props.contribution)} / ${props.nextRankInfo.requiredContribution}`
      : undefined,
    description: nextDesc,
  })
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <article class="s-card s-card--rank">
    <SectOrnateFrame
      :variant="theme.sanctumRankFrameVariant"
      :plaque-title="isOrnatePlaque ? titleText : undefined"
      :paper-bg-url="theme.sanctumPaperBgUrl"
      compact
      class="rank-frame"
    >
      <div v-if="isOrnatePlaque" class="rank-altar-body">
        <div class="rank-emblem-glow">
          <img
            v-if="theme.rankEmblemUrl"
            :src="theme.rankEmblemUrl"
            :alt="t(`sects.${sectId}.name`)"
            class="rank-emblem-lg"
          />
        </div>
        <strong
          class="rank-name is-centered"
          tabindex="0"
          @mouseenter="showRankTooltip($event)"
          @focus="showRankTooltip($event)"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          {{ rankId ? t(`sects.ranks.${rankId}`) : t(`sects.${sectId}.name`) }}
        </strong>

        <div
          class="jeweled-meter"
          tabindex="0"
          @mouseenter="showRankTooltip($event)"
          @focus="showRankTooltip($event)"
          @mouseleave="hideTooltip"
          @blur="hideTooltip"
        >
          <div class="jeweled-track">
            <div class="jeweled-fill" :style="{ width: `${contribProgressPct}%` }" />
            <span class="jeweled-centered-num">
              {{ Math.floor(contribution) }}
              <template v-if="nextRankInfo"> / {{ nextRankInfo.requiredContribution }}</template>
            </span>
          </div>
        </div>

        <div class="rank-actions">
          <button
            v-if="showRankTrialGuide"
            type="button"
            class="s-btn s-btn--dark-bronze is-full"
            :disabled="inCombat"
            :title="rankTrialGuideLabel"
            data-testid="btn-sect-guide-rank-trial"
            @click="handleGuideRankTrial"
          >
            {{ rankTrialGuideLabel }}
          </button>
          <button
            type="button"
            class="s-btn s-btn--gold is-full"
            :disabled="!canPromote"
            :title="t('sects.promoteBtn')"
            data-testid="btn-sect-promote"
            @click="emit('action', { kind: 'promote_rank' })"
          >
            {{ meetsRealm ? promoteShortLabel : t('sects.errors.insufficient_sect_realm') }}
          </button>

          <div class="exit-pair">
            <button
              type="button"
              class="s-btn s-btn--dark-bronze"
              :disabled="!canLeaveLawfully"
              :title="t('sects.leaveLawfullyBtn')"
              data-testid="btn-sect-leave-lawfully"
              @click="emit('action', { kind: 'leave_lawfully' })"
            >
              {{ leaveShortLabel }}
            </button>
            <button
              type="button"
              class="s-btn s-btn--crimson"
              :disabled="inCombat"
              :title="t('sects.betrayBtn')"
              data-testid="btn-sect-betray-open"
              @click="confirmBetrayOpen = true"
            >
              {{ betrayShortLabel }}
            </button>
          </div>
        </div>
      </div>

      <div v-else class="rank-xuan-body">
        <div class="rank-xuan-head">
          <h4 class="rank-xuan-title">{{ titleText }}</h4>
          <SectIconGlyph v-if="theme.showRankStampChop" kind="seal" variant="vermilion_square" />
        </div>

        <div class="rank-xuan-main">
          <img
            v-if="theme.rankEmblemUrl"
            :src="theme.rankEmblemUrl"
            :alt="t(`sects.${sectId}.name`)"
            class="rank-emblem-pendant"
          />
          <div class="rank-xuan-info">
            <div
              class="row-between"
              tabindex="0"
              @mouseenter="showRankTooltip($event)"
              @focus="showRankTooltip($event)"
              @mouseleave="hideTooltip"
              @blur="hideTooltip"
            >
              <strong class="rank-name is-xuan">
                {{ rankId ? t(`sects.ranks.${rankId}`) : t(`sects.${sectId}.name`) }}
              </strong>
              <strong class="meter-num is-xuan">
                {{ Math.floor(contribution) }}
                <template v-if="nextRankInfo"> / {{ nextRankInfo.requiredContribution }}</template>
              </strong>
            </div>
            <div class="xuan-meter-track">
              <div class="xuan-meter-fill" :style="{ width: `${contribProgressPct}%` }" />
            </div>
            <button
              v-if="showRankTrialGuide"
              type="button"
              class="s-btn s-btn--xuan-silver is-full"
              :disabled="inCombat"
              :title="rankTrialGuideLabel"
              data-testid="btn-sect-guide-rank-trial"
              @click="handleGuideRankTrial"
            >
              {{ rankTrialGuideLabel }}
            </button>
            <div class="rank-xuan-actions">
              <button
                type="button"
                class="s-btn s-btn--xuan-gold"
                :disabled="!canPromote"
                :title="t('sects.promoteBtn')"
                data-testid="btn-sect-promote"
                @click="emit('action', { kind: 'promote_rank' })"
              >
                {{ meetsRealm ? promoteShortLabel : t('sects.errors.insufficient_sect_realm') }}
              </button>
              <button
                type="button"
                class="s-btn s-btn--xuan-silver"
                :disabled="!canLeaveLawfully"
                :title="t('sects.leaveLawfullyBtn')"
                data-testid="btn-sect-leave-lawfully"
                @click="emit('action', { kind: 'leave_lawfully' })"
              >
                {{ leaveShortLabel }}
              </button>
              <button
                type="button"
                class="s-btn s-btn--xuan-crimson"
                :disabled="inCombat"
                :title="t('sects.betrayBtn')"
                data-testid="btn-sect-betray-open"
                @click="confirmBetrayOpen = true"
              >
                {{ betrayShortLabel }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="confirmBetrayOpen"
        class="confirm-box"
        :class="{ 'is-xuan': !isOrnatePlaque }"
        data-testid="sect-betray-confirm"
      >
        <strong>{{ t('sects.betrayConfirmTitle') }}</strong>
        <p class="confirm-desc">{{ t('sects.betrayConfirmDesc', { days: rejoinCooldownDays }) }}</p>
        <div class="exit-pair">
          <button
            type="button"
            class="s-btn s-btn--crimson"
            data-testid="btn-sect-betray-confirm"
            @click="submitBetrayConfirmed"
          >
            {{ t('sects.betrayConfirmBtn') }}
          </button>
          <button
            type="button"
            class="s-btn"
            :class="isOrnatePlaque ? 's-btn--dark-bronze' : 's-btn--xuan-silver'"
            data-testid="btn-sect-betray-cancel"
            @click="confirmBetrayOpen = false"
          >
            {{ t('sects.betrayCancelBtn') }}
          </button>
        </div>
      </div>
    </SectOrnateFrame>
  </article>
</template>

<style scoped>
.s-card--rank { position: relative; z-index: 1; grid-area: rank; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.rank-frame { flex: 1 1 auto; }
.row-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rank-altar-body { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 6px 2px 2px; }
.rank-emblem-glow { display: grid; place-items: center; width: 106px; height: 106px; border-radius: 50%; background: radial-gradient(circle, rgba(235, 178, 68, 0.22) 0%, rgba(180, 112, 26, 0.06) 58%, rgba(0, 0, 0, 0) 76%); }
.rank-emblem-lg { width: 92px; height: 92px; object-fit: contain; }
.rank-name { font-size: 15px; color: var(--sect-accent-strong); font-weight: 700; }
.rank-name.is-centered { text-align: center; }
.rank-name.is-xuan { color: #161b22; font-size: 13.5px; }
.rank-actions { width: 100%; margin-top: auto; display: flex; flex-direction: column; gap: 6px; }
.exit-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }

.rank-xuan-body { display: flex; flex-direction: column; gap: 7px; }
.rank-xuan-head { display: flex; align-items: center; gap: 7px; padding-bottom: 4px; border-bottom: 1px solid rgba(36, 44, 56, 0.2); }
.rank-xuan-title { margin: 0; font-size: 14px; font-weight: 700; color: #161b22; }
.rank-xuan-main { display: flex; align-items: center; gap: 10px; }
.rank-emblem-pendant { width: 64px; height: 64px; object-fit: contain; flex-shrink: 0; transform: rotate(-4deg); }
.rank-xuan-info { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.meter-num { font-size: 12px; font-variant-numeric: tabular-nums; }
.meter-num.is-xuan { color: #242b35; }
.xuan-meter-track { height: 8px; border-radius: 999px; border: 1px solid rgba(36, 56, 52, 0.34); background: rgba(24, 34, 38, 0.14); overflow: hidden; }
.xuan-meter-fill { height: 100%; background: linear-gradient(90deg, #3c7063 0%, #74baa6 100%); }
.rank-xuan-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }

.jeweled-meter { width: 100%; display: flex; align-items: center; cursor: help; }
.jeweled-track { position: relative; flex: 1 1 auto; height: 17px; border-radius: 999px; border: 1px solid rgba(215, 158, 52, 0.62); background: linear-gradient(180deg, rgba(10, 7, 3, 0.92), rgba(22, 16, 8, 0.88)); overflow: hidden; box-shadow: inset 0 1px 4px rgba(0, 0, 0, 0.72); }
.jeweled-fill { height: 100%; background: linear-gradient(90deg, #8e5415 0%, #d29332 58%, #ffe07c 100%); box-shadow: inset 0 1px 0 rgba(255, 244, 200, 0.5); }
.jeweled-centered-num { position: absolute; inset: 0; display: grid; place-items: center; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; color: #fff6dc; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.92); }

.s-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 30px; padding: 4px 10px; border-radius: 4px; font-family: var(--pc-font-body, 'PC Paper Serif', serif); font-size: 12px; font-weight: 700; white-space: nowrap; cursor: pointer; transition: transform 120ms ease, opacity 140ms ease; }
.s-btn.is-full { width: 100%; }
.s-btn:not(:disabled):hover { transform: translateY(-1px); }
.s-btn:disabled { opacity: 0.44; cursor: not-allowed; }
.s-btn--gold { border: 1px solid #e4b558; background: linear-gradient(180deg, #b8822e 0%, #734d16 100%); color: #fff2c8; box-shadow: inset 0 1px 0 rgba(255, 232, 168, 0.36); }
.s-btn--dark-bronze { border: 1px solid rgba(215, 158, 52, 0.56); background: linear-gradient(180deg, rgba(44, 32, 16, 0.92), rgba(24, 17, 9, 0.96)); color: #f4dfae; }
.s-btn--crimson { border: 1px solid #c95a49; background: linear-gradient(180deg, #7c241c 0%, #4e1510 100%); color: #ffdcd4; }
.s-btn--xuan-gold { border: 1px solid #b58732; background: linear-gradient(180deg, #eed28c 0%, #c69840 100%); color: #241706; min-height: 28px; }
.s-btn--xuan-silver { border: 1px solid rgba(48, 58, 70, 0.36); background: linear-gradient(180deg, #f4f7fa 0%, #d2dae2 100%); color: #161d26; min-height: 28px; }
.s-btn--xuan-crimson { border: 1px solid #8a241b; background: linear-gradient(180deg, #b84234 0%, #86241a 100%); color: #fff0ea; min-height: 28px; }

.confirm-box { padding: 7px 9px; border-radius: 5px; border: 1px solid #c95240; background: rgba(112, 28, 22, 0.32); display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; }
.confirm-box.is-xuan { background: rgba(185, 58, 43, 0.12); color: #52140d; }
.confirm-desc { margin: 0; font-size: 11px; line-height: 1.38; }
</style>
