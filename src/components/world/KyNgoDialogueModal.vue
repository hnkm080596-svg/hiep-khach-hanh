<script setup lang="ts">
// Unified Song-Ming Ink-Scroll Modal for Wave 6A Per-Player Async Ky Ngo Encounters.
// Features typewriter narration, NPC portrait plaque, branching choices, outcome reward summary,
// and mandatory close-confirmation warning ("Roi di se khien Ky Ngo lap tuc bien mat").

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import KyNgoThreeBoxesPicker from '@/components/world/KyNgoThreeBoxesPicker.vue'
import { useTypewriterText } from '@/composables/useTypewriterText'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import type {
  KyNgoActiveSpawn,
  KyNgoChoiceSpec,
  KyNgoResolutionOutcome,
} from '@/core/ky-ngo/KyNgoContracts'

const props = defineProps<{
  readonly open: boolean
  readonly activeSpawn: KyNgoActiveSpawn | null
  readonly outcome: KyNgoResolutionOutcome | null
}>()

const emit = defineEmits<{
  (e: 'choose', choiceId: string): void
  (e: 'abort'): void
  (e: 'closeOutcome'): void
}>()

const { t, te } = useI18n()
const confirmLeaveOpen = ref(false)
const busy = ref(false)

function tr(key: string): string {
  return te(key) ? t(key) : key
}

const activeStep = computed(() => {
  const stepId = props.activeSpawn?.stepId ?? props.outcome?.stepId
  return stepId ? (getKyNgoStepDef(stepId) ?? null) : null
})

const isResolved = computed(() => props.outcome !== null)
const isThreeBoxesMode = computed(
  () => !isResolved.value && activeStep.value?.interactionMode === 'three_boxes',
)
const threeBoxChoices = computed(() =>
  activeStep.value ? activeStep.value.choices.filter((c) => c.boxVariant !== undefined) : [],
)
const footerChoices = computed(() => {
  if (!activeStep.value) return []
  return isThreeBoxesMode.value
    ? activeStep.value.choices.filter((c) => c.boxVariant === undefined)
    : activeStep.value.choices
})
const hasRewardPills = computed(() => {
  const r = props.outcome?.reward
  if (!r) return false
  return Boolean(
    r.silver ||
      r.insight ||
      r.fuYuanDelta ||
      (r.materials && Object.keys(r.materials).length > 0) ||
      (r.sixArtsExp && Object.keys(r.sixArtsExp).length > 0) ||
      (r.weaponMasteryExp && Object.keys(r.weaponMasteryExp).length > 0),
  )
})

const rawNarrative = computed(() => {
  if (props.outcome) return tr(props.outcome.narrativeKey)
  if (activeStep.value) return tr(activeStep.value.teaserKey)
  return ''
})

const { displayedText, isTyping, finishNow } = useTypewriterText(rawNarrative, { charsPerSec: 52 })

watch(
  [() => props.open, () => props.activeSpawn?.spawnId, () => props.outcome?.status] as const,
  () => {
    confirmLeaveOpen.value = false
    busy.value = false
  },
)

function handleChoiceClick(choice: KyNgoChoiceSpec): void {
  if (busy.value) return
  if (isTyping.value) {
    finishNow()
    return
  }
  if (choice.kind === 'leave') {
    confirmLeaveOpen.value = true
    return
  }
  busy.value = true
  emit('choose', choice.choiceId)
}

function handleBoxSelect(choiceId: string): void {
  if (busy.value || confirmLeaveOpen.value) return
  if (isTyping.value) finishNow()
  busy.value = true
  emit('choose', choiceId)
}

function handleRequestClose(): void {
  if (isResolved.value) {
    emit('closeOutcome')
    return
  }
  confirmLeaveOpen.value = true
}

function confirmLeaveNow(): void {
  confirmLeaveOpen.value = false
  emit('abort')
}

function handleModalKeydown(event: KeyboardEvent): void {
  if (!props.open || !activeStep.value || event.code !== 'Escape') return
  event.preventDefault()
  if (confirmLeaveOpen.value) {
    confirmLeaveOpen.value = false
    return
  }
  handleRequestClose()
}

onMounted(() => {
  window.addEventListener('keydown', handleModalKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleModalKeydown)
})
</script>

<template>
  <div
    v-if="open && activeStep"
    class="ky-ngo-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="tr(activeStep.titleKey)"
    data-testid="ky-ngo-dialogue-modal"
    @click.self="handleRequestClose"
  >
    <section class="ky-ngo-scroll" :class="{ 'ky-ngo-scroll--wide': isThreeBoxesMode }">
      <header class="ky-ngo-head">
        <div class="ky-ngo-portrait" aria-hidden="true">
          <span class="ky-ngo-portrait__seal">{{ tr('kyNgo.worldBadge') }}</span>
        </div>
        <div class="ky-ngo-head__meta">
          <div class="ky-ngo-head__badges">
            <span class="ky-ngo-badge ky-ngo-badge--jade">{{ tr('kyNgo.worldBadge') }}</span>
            <span v-if="!isResolved" class="ky-ngo-badge ky-ngo-badge--warn" data-testid="ky-ngo-close-warning-badge">
              {{ tr('kyNgo.ui.closeWarningBanner') }}
            </span>
          </div>
          <h2 class="ky-ngo-title" data-testid="ky-ngo-modal-title">{{ tr(activeStep.titleKey) }}</h2>
          <p class="ky-ngo-speaker">{{ tr(activeStep.npcNameKey) }}</p>
        </div>
        <WuxiaButton
          variant="secondary"
          size="sm"
          data-testid="btn-ky-ngo-close"
          @click="handleRequestClose"
        >
          {{ isResolved ? tr('kyNgo.ui.doneBtn') : tr('kyNgo.ui.leaveBtn') }}
        </WuxiaButton>
      </header>

      <div class="ky-ngo-body" @click="isTyping && finishNow()">
        <p class="ky-ngo-narrative" data-testid="ky-ngo-narrative">{{ displayedText }}</p>

        <KyNgoThreeBoxesPicker
          v-if="isThreeBoxesMode && threeBoxChoices.length > 0"
          :choices="threeBoxChoices"
          :disabled="busy || confirmLeaveOpen"
          @select="handleBoxSelect"
        />

        <div v-if="outcome?.clueKey" class="ky-ngo-clue" data-testid="ky-ngo-clue">
          <strong class="ky-ngo-clue__label">{{ tr('kyNgo.ui.clueHeader') }}</strong>
          <span>{{ tr(outcome.clueKey) }}</span>
        </div>

        <div v-if="outcome?.awardedScrollId" class="ky-ngo-manual-award" data-testid="ky-ngo-awarded-scroll">
          <span class="ky-ngo-manual-award__tag">{{ tr('kyNgo.ui.manualUnlockedTag') }}</span>
          <strong>{{ tr(`xinfa.scrolls.${outcome.awardedScrollId}`) }}</strong>
        </div>

        <div v-if="hasRewardPills && outcome?.reward" class="ky-ngo-reward-row">
          <span v-if="outcome.reward.silver" class="ky-ngo-pill">
            +{{ outcome.reward.silver }} {{ tr('kyNgo.ui.silverUnit') }}
          </span>
          <span v-if="outcome.reward.insight" class="ky-ngo-pill">
            +{{ outcome.reward.insight }} {{ tr('kyNgo.ui.insightUnit') }}
          </span>
          <span v-if="outcome.reward.fuYuanDelta" class="ky-ngo-pill ky-ngo-pill--jade">
            +{{ outcome.reward.fuYuanDelta }} {{ tr('kyNgo.ui.fuYuanUnit') }}
          </span>
          <span v-if="outcome.reward.weaponMasteryExp?.amkhi" class="ky-ngo-pill ky-ngo-pill--jade">
            +{{ outcome.reward.weaponMasteryExp.amkhi }} {{ tr('kyNgo.ui.amkhiMasteryUnit') }}
          </span>
          <span v-if="outcome.reward.weaponMasteryExp?.amluat" class="ky-ngo-pill ky-ngo-pill--jade">
            +{{ outcome.reward.weaponMasteryExp.amluat }} {{ tr('kyNgo.ui.amluatMasteryUnit') }}
          </span>
          <span
            v-for="(exp, artKey) in outcome.reward.sixArtsExp"
            :key="artKey"
            class="ky-ngo-pill ky-ngo-pill--jade"
          >
            +{{ exp }} {{ tr(`homestead.sixArtsNames.${artKey}`) }}
          </span>
          <span
            v-for="(qty, matId) in outcome.reward.materials"
            :key="matId"
            class="ky-ngo-pill"
          >
            +{{ qty }} {{ tr(`materials.${matId}`) }}
          </span>
        </div>
      </div>

      <footer class="ky-ngo-choices">
        <template v-if="!isResolved">
          <button
            v-for="choice in footerChoices"
            :key="choice.choiceId"
            type="button"
            class="ky-ngo-choice-btn"
            :class="{ 'ky-ngo-choice-btn--leave': choice.kind === 'leave' }"
            :disabled="busy"
            :data-testid="`ky-ngo-choice-${choice.choiceId}`"
            @click="handleChoiceClick(choice)"
          >
            <span class="ky-ngo-choice-btn__text">{{ tr(choice.labelKey) }}</span>
          </button>
        </template>
        <div v-else class="ky-ngo-resolved-foot">
          <WuxiaActionButton :gold="true" data-testid="btn-ky-ngo-complete-close" @click="emit('closeOutcome')">
            {{ tr('kyNgo.ui.doneBtn') }}
          </WuxiaActionButton>
        </div>
      </footer>

      <div v-if="confirmLeaveOpen" class="ky-ngo-confirm-overlay" data-testid="ky-ngo-leave-confirm">
        <div class="ky-ngo-confirm-card">
          <h3 class="ky-ngo-confirm-card__title">{{ tr('kyNgo.ui.confirmLeaveTitle') }}</h3>
          <p class="ky-ngo-confirm-card__body">{{ tr('kyNgo.ui.confirmLeaveBody') }}</p>
          <div class="ky-ngo-confirm-card__actions">
            <WuxiaButton variant="secondary" size="sm" data-testid="btn-ky-ngo-stay" @click="confirmLeaveOpen = false">
              {{ tr('kyNgo.ui.stayBtn') }}
            </WuxiaButton>
            <WuxiaActionButton :danger="true" data-testid="btn-ky-ngo-confirm-leave" @click="confirmLeaveNow">
              {{ tr('kyNgo.ui.confirmLeaveBtn') }}
            </WuxiaActionButton>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ky-ngo-backdrop {
  position: absolute; inset: 0; z-index: 44; pointer-events: auto;
  display: flex; align-items: flex-end; justify-content: center;
  padding: 20px 24px 36px;
  background: radial-gradient(circle at 50% 60%, rgba(16, 14, 10, 0.18), rgba(8, 7, 5, 0.44));
}
.ky-ngo-scroll {
  position: relative; width: min(760px, calc(100vw - 36px));
  border-radius: 12px;
  background: linear-gradient(180deg, rgba(251, 244, 229, 0.98) 0%, rgba(238, 223, 194, 0.98) 100%);
  border: 2px solid #b88b3d;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.65), inset 0 0 0 2px rgba(42, 104, 83, 0.24);
  color: #2b1d11; font-family: var(--hk-font-ui); overflow: hidden;
}
.ky-ngo-scroll--wide {
  width: min(840px, calc(100vw - 36px));
}
.ky-ngo-head {
  display: flex; align-items: flex-start; gap: 14px;
  padding: 14px 18px 12px;
  border-bottom: 1px solid rgba(148, 109, 50, 0.32);
  background: linear-gradient(90deg, rgba(24, 54, 44, 0.1), rgba(184, 139, 61, 0.08));
}
.ky-ngo-portrait {
  width: 56px; height: 56px; border-radius: 10px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(145deg, #1b4235, #112a22);
  border: 2px solid #d5ab5a; box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.45);
}
.ky-ngo-portrait__seal {
  font-family: var(--hk-font-display, serif); font-size: 13px; font-weight: 800;
  color: #f6dc9b; text-align: center; line-height: 1.15;
}
.ky-ngo-head__meta { flex: 1; min-width: 0; }
.ky-ngo-head__badges { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; }
.ky-ngo-badge {
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
}
.ky-ngo-badge--jade {
  background: rgba(24, 74, 58, 0.14); border: 1px solid rgba(24, 74, 58, 0.44); color: #195240;
}
.ky-ngo-badge--warn {
  background: rgba(142, 39, 28, 0.12); border: 1px solid rgba(142, 39, 28, 0.38); color: #8b261d;
}
.ky-ngo-title { margin: 0; font-size: 19px; font-weight: 800; color: #361f10; }
.ky-ngo-speaker { margin: 2px 0 0; font-size: 13px; font-weight: 600; color: #5b432b; }
.ky-ngo-body { padding: 14px 20px 10px; min-height: 92px; }
.ky-ngo-narrative {
  margin: 0; font-size: 15px; line-height: 1.58; color: #2a1d12; white-space: pre-line;
}
.ky-ngo-clue {
  margin-top: 10px; padding: 8px 12px; border-radius: 7px;
  background: rgba(27, 66, 53, 0.08); border-left: 3px solid #2b6f59;
  font-size: 13px; color: #204538; display: flex; flex-direction: column; gap: 2px;
}
.ky-ngo-clue__label { font-size: 11.5px; letter-spacing: 0.04em; text-transform: uppercase; }
.ky-ngo-manual-award {
  margin-top: 10px; padding: 10px 14px; border-radius: 8px;
  background: linear-gradient(90deg, rgba(184, 139, 61, 0.2), rgba(43, 111, 89, 0.16));
  border: 1px solid #b88b3d; display: flex; align-items: center; gap: 10px; font-size: 15px; color: #47250e;
}
.ky-ngo-manual-award__tag {
  padding: 2px 8px; border-radius: 5px; background: #8b261d; color: #fdf1d5; font-size: 11px; font-weight: 800;
}
.ky-ngo-reward-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.ky-ngo-pill {
  padding: 3px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
  background: rgba(164, 120, 44, 0.16); border: 1px solid rgba(164, 120, 44, 0.42); color: #543712;
}
.ky-ngo-pill--jade {
  background: rgba(28, 92, 70, 0.15); border-color: rgba(28, 92, 70, 0.45); color: #195340;
}
.ky-ngo-choices {
  display: flex; flex-direction: column; gap: 7px;
  padding: 10px 18px 16px; border-top: 1px solid rgba(148, 109, 50, 0.24);
}
.ky-ngo-choice-btn {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  width: 100%; padding: 9px 14px; border-radius: 8px; text-align: left;
  border: 1px solid rgba(145, 104, 45, 0.56);
  background: rgba(255, 250, 240, 0.88); color: #2b1d11;
  font-size: 14px; font-weight: 700; cursor: pointer; transition: background 0.14s, transform 0.1s;
}
.ky-ngo-choice-btn:hover:not(:disabled) {
  background: rgba(246, 229, 192, 0.98); border-color: #a67222; transform: translateX(2px);
}
.ky-ngo-choice-btn--leave { background: rgba(232, 220, 198, 0.72); color: #5f4c36; }
.ky-ngo-resolved-foot { display: flex; justify-content: flex-end; }
.ky-ngo-confirm-overlay {
  position: absolute; inset: 0; z-index: 6;
  display: flex; align-items: center; justify-content: center;
  background: rgba(18, 13, 8, 0.72); padding: 16px;
}
.ky-ngo-confirm-card {
  width: min(440px, 100%); padding: 16px 18px; border-radius: 10px;
  background: #fbf2df; border: 2px solid #9f2d21;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
}
.ky-ngo-confirm-card__title { margin: 0 0 6px; font-size: 16px; font-weight: 800; color: #7a1f16; }
.ky-ngo-confirm-card__body { margin: 0 0 14px; font-size: 13.5px; line-height: 1.48; color: #3c2817; }
.ky-ngo-confirm-card__actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
