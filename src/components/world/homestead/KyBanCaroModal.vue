<script setup lang="ts">
// Mac Hoa 15x15 Caro/Gomoku pavilion modal for Du Tien Dao Ky Ban (100% tutienidle FX parity).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import {
  createKyBanGomokuSession,
  KY_BAN_BOARD_SIZE,
  type KyBanChallengeOutcome,
  type KyBanChallengeSpec,
  type KyBanGomokuSnapshot,
  type KyBanMatchOutcome,
  type KyBanMinigameOutcome,
} from '@/core/homestead/KyBanGomokuEngine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import KyBanGomokuStage from './KyBanGomokuStage.vue'

const VICTORY_TITLE_URL = '/assets/ui/wuxia-ui/homestead/ky-ban-victory-title.png'
const DEFEAT_TITLE_URL = '/assets/ui/wuxia-ui/homestead/ky-ban-defeat-title.png'
const WIN_OUTCOME_DELAY_MS = 1550

const props = withDefaults(
  defineProps<{
    readonly aiDelayMs?: number
    readonly baseRoll01?: number
    readonly challengeSpec?: KyBanChallengeSpec | null
  }>(),
  {
    aiDelayMs: 420,
    baseRoll01: 0.5,
    challengeSpec: null,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: KyBanMinigameOutcome): void
  (e: 'challengeResult', payload: KyBanChallengeOutcome): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const kyBanHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('ky_ban', tr))

const session = createKyBanGomokuSession({
  baseRoll01: props.baseRoll01,
  suppressWuXingGain: Boolean(props.challengeSpec?.suppressWuXingGain),
})
const snapshot = ref<KyBanGomokuSnapshot>(session.getSnapshot())
const stageRef = ref<InstanceType<typeof KyBanGomokuStage> | null>(null)
const fxBusy = ref(false)
const outcomeVisible = ref(false)
let challengeSettled = false
let aiTimer: ReturnType<typeof setTimeout> | null = null
let outcomeTimer: ReturnType<typeof setTimeout> | null = null
let openerEl: HTMLElement | null = null

const isChallengeMode = computed(() => Boolean(props.challengeSpec))
const isPlaying = computed(() => snapshot.value.status === 'playing')
const instantFx = computed(() => props.aiDelayMs <= 0 || prefersReducedMotion())
const canPlaceStone = computed(() => isPlaying.value && snapshot.value.turn === 'player' && !fxBusy.value)
const turnStatusKey = computed(() => {
  if (snapshot.value.status === 'playing') {
    if (snapshot.value.turn === 'player') return 'homestead.minigame.kyBan.playerTurn'
    return isChallengeMode.value ? 'kyNgo.kyBan.opponentTurn' : 'homestead.minigame.kyBan.aiTurn'
  }
  if (isChallengeMode.value) {
    return `kyNgo.kyBan.outcome.${snapshot.value.status}`
  }
  return `homestead.minigame.kyBan.outcome.${snapshot.value.status}`
})
const isArtOutcome = computed(() => snapshot.value.status === 'player_won' || snapshot.value.status === 'ai_won')
const isPositiveOutcome = computed(() =>
  isChallengeMode.value
    ? snapshot.value.status === 'player_won'
    : snapshot.value.status === 'player_won' || snapshot.value.status === 'draw',
)
const headerStatusText = computed(() => {
  if (isPlaying.value || isArtOutcome.value) return tr(turnStatusKey.value)
  return tr('homestead.minigame.kyBan.movesCount', { count: snapshot.value.movesCount })
})
const footerResultTitle = computed(() => {
  if (isArtOutcome.value) return tr(turnStatusKey.value)
  const statusSpecificKey =
    snapshot.value.status === 'conceded'
      ? 'homestead.minigame.kyBan.concededResultTitle'
      : 'homestead.minigame.kyBan.drawResultTitle'
  if (te(statusSpecificKey)) return tr(statusSpecificKey)
  return tr('homestead.minigame.kyBan.movesCount', { count: snapshot.value.movesCount })
})

function clearAiTimer(): void {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null }
}
function clearOutcomeTimer(): void {
  if (outcomeTimer) { clearTimeout(outcomeTimer); outcomeTimer = null }
}
function executeAiTurn(): void {
  aiTimer = null
  snapshot.value = session.playAiTurn().snapshot
}
function handleCellClick(index: number): void {
  if (!canPlaceStone.value) return
  const res = session.placePlayerStone(index)
  if (!res.ok) return
  snapshot.value = res.snapshot
  if (res.snapshot.status !== 'playing') return
  if (props.aiDelayMs <= 0) { executeAiTurn(); return }
  clearAiTimer()
  aiTimer = setTimeout(executeAiTurn, props.aiDelayMs)
}
function handleCellKeydown(event: KeyboardEvent, index: number): void {
  const size = snapshot.value.size
  const col = index % size
  const row = Math.floor(index / size)
  let nextCol = col
  let nextRow = row
  if (event.key === 'ArrowRight') nextCol = Math.min(size - 1, col + 1)
  else if (event.key === 'ArrowLeft') nextCol = Math.max(0, col - 1)
  else if (event.key === 'ArrowDown') nextRow = Math.min(size - 1, row + 1)
  else if (event.key === 'ArrowUp') nextRow = Math.max(0, row - 1)
  else return
  event.preventDefault()
  stageRef.value?.focusCell(nextRow * size + nextCol)
}
function settleChallengeOutcome(outcome: KyBanMatchOutcome | 'aborted'): void {
  if (!props.challengeSpec || challengeSettled) return
  challengeSettled = true
  clearAiTimer()
  clearOutcomeTimer()
  emit('challengeResult', {
    outcome,
    passed: outcome === 'player_won',
    movesCount: snapshot.value.movesCount,
    suppressWuXingGain: Boolean(props.challengeSpec.suppressWuXingGain),
    summary: outcome === 'aborted' ? null : session.toOutcome(),
  })
}
function handleRequestDismiss(): void {
  if (props.challengeSpec?.abortCountsAsFail) {
    const status = snapshot.value.status
    settleChallengeOutcome(status === 'playing' ? 'aborted' : status)
    return
  }
  if (isPlaying.value) emit('close')
}
function handleConcede(): void {
  clearAiTimer()
  snapshot.value = session.concede()
}
function handleClaimReward(): void {
  if (props.challengeSpec) {
    const status = snapshot.value.status
    settleChallengeOutcome(status === 'playing' ? 'conceded' : status)
    return
  }
  const outcome = session.toOutcome()
  if (outcome) emit('complete', outcome)
}
function buildCellAriaLabel(index: number, piece: number): string {
  const row = Math.floor(index / KY_BAN_BOARD_SIZE) + 1
  const col = (index % KY_BAN_BOARD_SIZE) + 1
  const stateKey = piece === 1 ? 'ariaCellBlack' : piece === 2 ? 'ariaCellWhite' : 'ariaCellEmpty'
  return tr(`homestead.minigame.kyBan.${stateKey}`, { row, col })
}
function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' && event.code !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  handleRequestDismiss()
}

watch(() => snapshot.value.status, (status) => {
  clearOutcomeTimer()
  if (status === 'playing') { outcomeVisible.value = false; return }
  const needsCascadeDelay = (status === 'player_won' || status === 'ai_won') && !instantFx.value
  if (!needsCascadeDelay) { outcomeVisible.value = true; return }
  outcomeVisible.value = false
  outcomeTimer = setTimeout(() => { outcomeTimer = null; outcomeVisible.value = true }, WIN_OUTCOME_DELAY_MS)
})

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
})
onBeforeUnmount(() => {
  clearAiTimer(); clearOutcomeTimer()
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="ky-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="ky-ban-dialog-title"
    data-testid="ky-ban-caro-modal"
    @click.self="!challengeSpec && !isPlaying && handleRequestDismiss()"
  >
    <WuxiaPanel
      variant="paper"
      class="ky-card"
      title-id="ky-ban-dialog-title"
      :help-tooltip="kyBanHelpTooltip"
      help-test-id="ky-ban-help-btn"
    >
      <template #header>
        <div class="ky-head-copy">
          <h2 id="ky-ban-dialog-title" class="wx-panel__title ky-title">
            {{ challengeSpec ? tr(challengeSpec.bannerTitleKey) : tr('homestead.minigame.kyBan.title') }}
          </h2>
          <p class="ky-sub" data-testid="ky-ban-turn-indicator">{{ headerStatusText }}</p>
        </div>
      </template>

      <template #actions>
        <WuxiaActionButton
          :class="{ 'is-hidden-action': !isPlaying }"
          :filter-art="false"
          :gold="false"
          :disabled="!isPlaying"
          :tabindex="isPlaying ? 0 : -1"
          :aria-hidden="!isPlaying"
          data-testid="btn-ky-ban-close"
          @click="handleRequestDismiss"
        >
          {{ tr('hud.m2.close') }}
        </WuxiaActionButton>
      </template>

      <div class="ky-layout">
        <div v-if="challengeSpec" class="ky-challenge-banner" data-testid="ky-ban-challenge-banner">
          <span class="ky-challenge-banner__tag">{{ tr('kyNgo.worldBadge') }}</span>
          <span class="ky-challenge-banner__sub">{{ tr(challengeSpec.bannerSubKey) }}</span>
        </div>

        <div class="ky-players-bar">
          <div class="ky-player-badge" :class="{ 'is-active': isPlaying && snapshot.turn === 'player' }">
            <span class="ky-stone-dot ky-stone-dot--black" aria-hidden="true" />
            <span>{{ tr('homestead.minigame.kyBan.blackPlayerLabel') }}</span>
          </div>
          <span class="ky-move-counter" data-testid="ky-ban-move-count">
            {{ tr('homestead.minigame.kyBan.movesCount', { count: snapshot.movesCount }) }}
          </span>
          <div class="ky-player-badge" :class="{ 'is-active': isPlaying && snapshot.turn === 'ai' }">
            <span class="ky-stone-dot ky-stone-dot--white" aria-hidden="true" />
            <span>{{ challengeSpec?.opponentLabelKey ? tr(challengeSpec.opponentLabelKey) : tr('homestead.minigame.kyBan.whiteAiLabel') }}</span>
          </div>
        </div>

        <div class="ky-stage-slot">
          <KyBanGomokuStage
            ref="stageRef"
            :snapshot="snapshot"
            :playing="isPlaying"
            :instant-fx="instantFx"
            :board-label="tr('homestead.minigame.kyBan.ariaBoardLabel')"
            :turn-label="headerStatusText"
            :cell-coord-label="buildCellAriaLabel"
            @select="handleCellClick"
            @navigate="handleCellKeydown"
            @fx-busy-change="fxBusy = $event"
          >
            <template #overlay>
              <div
                v-if="!isPlaying && snapshot.reward && outcomeVisible"
                class="ky-outcome-overlay"
                :class="isPositiveOutcome ? 'is-win' : 'is-loss'"
                data-testid="ky-ban-outcome-overlay"
              >
                <div class="ky-outcome-ceremony">
                  <span class="ky-outcome-halo" aria-hidden="true" />
                  <template v-if="isArtOutcome">
                    <img
                      :key="snapshot.status"
                      class="ky-outcome-art ky-outcome-art--wipe"
                      :src="snapshot.status === 'player_won' ? VICTORY_TITLE_URL : DEFEAT_TITLE_URL"
                      :alt="tr(turnStatusKey)"
                      draggable="false"
                    />
                    <span class="ky-outcome-rule ky-outcome-rule--wipe" aria-hidden="true" />
                    <div class="ky-outcome-caption" role="status" data-testid="ky-ban-outcome-label">{{ tr(turnStatusKey) }}</div>
                  </template>
                  <template v-else>
                    <h3 class="ky-outcome-calligraphy ky-outcome-art--wipe" role="status" data-testid="ky-ban-outcome-label">
                      {{ tr(turnStatusKey) }}
                    </h3>
                    <span class="ky-outcome-rule ky-outcome-rule--wipe" aria-hidden="true" />
                  </template>
                </div>
              </div>
            </template>
          </KyBanGomokuStage>
        </div>

        <div class="ky-footer-band" data-testid="ky-ban-footer-band">
          <div v-if="isPlaying" class="ky-playing-footer">
            <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-ky-ban-concede" @click="handleConcede">
              {{ isChallengeMode ? tr('kyNgo.kyBan.concedeChallengeBtn') : tr('homestead.minigame.kyBan.concedeBtn') }}
            </WuxiaActionButton>
          </div>

          <div v-else-if="snapshot.reward && outcomeVisible" class="ky-result-box" data-testid="ky-ban-result-summary">
            <div class="ky-result-copy">
              <strong class="ky-result-title">{{ footerResultTitle }}</strong>
              <div v-if="!challengeSpec?.hideHomesteadRewards" class="ky-result-rewards" data-testid="ky-ban-homestead-rewards">
                <span>{{ tr('homestead.minigame.kyBan.rewardExp', { exp: snapshot.reward.expGain }) }}</span>
                <span>{{ tr('homestead.minigame.kyBan.rewardMood', { mood: snapshot.reward.moodRecovery }) }}</span>
                <span>{{ tr('homestead.minigame.kyBan.rewardMastery') }}</span>
                <span>{{ tr('homestead.minigame.kyBan.rewardWuXing', { bonus: snapshot.reward.wuXingBonusEstimate }) }}</span>
              </div>
            </div>
            <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-ky-ban-claim-reward" @click="handleClaimReward">
              {{ isChallengeMode ? tr('kyNgo.kyBan.finishChallengeBtn') : tr('homestead.minigame.kyBan.claimRewardBtn') }}
            </WuxiaActionButton>
          </div>

          <div v-else class="ky-footer-pending" aria-hidden="true" />
        </div>
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.ky-backdrop { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.82); pointer-events: auto; }
.ky-card { width: min(1020px, 94%); height: 91%; max-height: 92%; display: flex; flex-direction: column; }
.ky-card.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.ky-card.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.ky-card .ky-head-copy .wx-panel__title.ky-title { margin: 0; font-size: 24px; line-height: 28px; color: #302519; }
.ky-head-copy { display: flex; flex-direction: column; gap: 2px; }
.ky-sub { margin: 0; font-family: var(--hk-font-ui); font-size: 12.5px; color: #5b4324; }
.ky-layout { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 7px; font-family: var(--hk-font-ui); }
.ky-challenge-banner { flex-shrink: 0; display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 8px; padding: 5px 12px; border-radius: 6px; border: 1px solid rgba(42, 104, 83, 0.45); background: linear-gradient(90deg, rgba(24, 62, 50, 0.14), rgba(184, 139, 61, 0.14), rgba(24, 62, 50, 0.14)); text-align: center; }
.ky-challenge-banner__tag { padding: 1px 8px; border-radius: 999px; border: 1px solid rgba(24, 74, 58, 0.44); background: rgba(24, 74, 58, 0.14); color: #195240; font-size: 11px; font-weight: 700; flex-shrink: 0; }
.ky-challenge-banner__sub { font-size: 12.5px; color: #1f5442; font-weight: 600; }
.ky-players-bar { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.ky-stage-slot { flex: 1 1 0; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; container-type: size; }
.is-hidden-action { visibility: hidden; pointer-events: none; }
.ky-player-badge { display: inline-flex; align-items: center; gap: 7px; padding: 4px 12px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.48); background: rgba(247, 238, 218, 0.85); color: #4e3920; font-size: 12px; font-weight: 600; transition: border-color 200ms ease, box-shadow 200ms ease; }
.ky-player-badge.is-active { border-color: #9e6b1e; background: rgba(255, 245, 214, 0.96); box-shadow: 0 0 12px rgba(196, 146, 56, 0.42); color: #2b1a09; }
.ky-move-counter { font-size: 12px; color: #5f482b; font-weight: 700; }
.ky-stone-dot { width: 14px; height: 14px; border-radius: 50%; flex-shrink: 0; }
.ky-stone-dot--black { background: radial-gradient(circle at 32% 28%, #5e6266 0%, #1f2022 44%, #09090a 82%); border: 1px solid rgba(0, 0, 0, 0.45); }
.ky-stone-dot--white { background: radial-gradient(circle at 32% 28%, #ffffff 0%, #f3efe4 58%, #c7bea8 94%); border: 1px solid rgba(72, 56, 34, 0.45); }
.ky-outcome-overlay { --ky-outcome-accent: #d6b56c; --ky-outcome-glow: rgba(191, 144, 42, 0.24); position: absolute; inset: 0; z-index: 9; display: grid; place-items: center; padding: 14px; overflow: hidden; background: rgba(7, 12, 16, 0.52); pointer-events: none; }
.ky-outcome-overlay.is-loss { --ky-outcome-accent: #bd5a48; --ky-outcome-glow: rgba(183, 55, 38, 0.24); }
.ky-outcome-ceremony { position: relative; max-width: min(88%, 620px); max-height: 100%; box-sizing: border-box; overflow: hidden; display: grid; place-items: center; isolation: isolate; gap: 6px; padding: 12px 22px; }
.ky-outcome-halo { position: absolute; z-index: -1; inset: -14% -8%; pointer-events: none; background: radial-gradient(ellipse, var(--ky-outcome-glow), transparent 68%); }
.ky-outcome-art { display: block; width: min(390px, 66%); height: auto; object-fit: contain; }
.ky-outcome-calligraphy { margin: 0; font-family: var(--hk-font-display); font-size: clamp(20px, 2.5vw, 25px); font-weight: 400; line-height: 1.25; max-width: 100%; overflow-wrap: anywhere; color: #ffe7a8; text-shadow: 0 3px 12px rgba(0, 0, 0, 0.9); text-align: center; }
.ky-outcome-rule { width: 68%; height: 1.5px; background: linear-gradient(90deg, transparent, var(--ky-outcome-accent), transparent); transform-origin: left center; }
.ky-outcome-caption { padding: 3px 14px; border-radius: 999px; background: rgba(12, 18, 22, 0.84); border: 1px solid rgba(214, 181, 108, 0.5); color: #f5df9e; font-size: 12.5px; font-weight: 600; }
.ky-footer-band { flex-shrink: 0; min-height: 68px; width: 100%; display: flex; align-items: stretch; }
.ky-playing-footer { width: 100%; min-height: 68px; box-sizing: border-box; display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.ky-footer-pending { width: 100%; min-height: 68px; }
.ky-result-box { width: 100%; min-height: 68px; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 12px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(244, 232, 206, 0.92); }
.ky-result-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ky-result-title { font-size: 13.5px; line-height: 1.2; color: #3a2710; }
.ky-result-rewards { display: flex; flex-wrap: wrap; gap: 3px 10px; font-size: 11.5px; line-height: 1.25; color: #1d5738; font-weight: 700; }
</style>
