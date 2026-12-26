<script setup lang="ts">
// Mac Hoa 15x15 Caro/Gomoku pavilion modal for Du Tien Dao Ky Ban (100% tutienidle FX parity).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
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
  if (!props.challengeSpec && snapshot.value.playerMoves === 0) { emit('close'); return }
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
  <WuxiaMinigameShell
    :variant="isChallengeMode ? 'obsidian' : 'paper'"
    :backdrop-mode="isChallengeMode ? 'standalone' : 'seamless'"
    layout="split"
    test-id="ky-ban-caro-modal"
    title-id="ky-ban-dialog-title"
    aria-labelledby="ky-ban-dialog-title"
    :help-tooltip="kyBanHelpTooltip"
    help-test-id="ky-ban-help-btn"
    @backdrop-click="!challengeSpec && !isPlaying && handleRequestDismiss()"
  >
    <template #header>
      <div class="ky-head-copy">
        <h2 id="ky-ban-dialog-title" class="ky-title" :class="{ 'is-obsidian': isChallengeMode }">
          {{ challengeSpec ? tr(challengeSpec.bannerTitleKey) : tr('homestead.minigame.kyBan.title') }}
        </h2>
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

    <template #sidebar>
      <div class="ky-sidebar" :class="{ 'is-obsidian': isChallengeMode }">
        <div v-if="challengeSpec" class="ky-challenge-banner" data-testid="ky-ban-challenge-banner">
          <span class="ky-challenge-banner__tag">{{ tr('kyNgo.worldBadge') }}</span>
          <span class="ky-challenge-banner__sub">{{ tr(challengeSpec.bannerSubKey) }}</span>
        </div>

        <div class="ky-duel-card">
          <div class="ky-player-badge" :class="{ 'is-active': isPlaying && snapshot.turn === 'player' }">
            <span class="ky-stone-dot ky-stone-dot--black" aria-hidden="true" />
            <span>{{ tr('homestead.minigame.kyBan.blackPlayerLabel') }}</span>
          </div>

          <div class="ky-vs-strip">
            <span class="ky-move-counter" data-testid="ky-ban-move-count">
              {{ tr('homestead.minigame.kyBan.movesCount', { count: snapshot.movesCount }) }}
            </span>
            <span class="ky-grid-spec">15 &times; 15</span>
          </div>

          <div class="ky-player-badge" :class="{ 'is-active': isPlaying && snapshot.turn === 'ai' }">
            <span class="ky-stone-dot ky-stone-dot--white" aria-hidden="true" />
            <span>{{ challengeSpec?.opponentLabelKey ? tr(challengeSpec.opponentLabelKey) : tr('homestead.minigame.kyBan.whiteAiLabel') }}</span>
          </div>
        </div>

        <div class="ky-turn-card">
          <span class="ky-board-caption">{{ tr('homestead.minigame.kyBan.ariaBoardLabel') }}</span>
          <p class="ky-sub" :class="{ 'is-obsidian': isChallengeMode }" data-testid="ky-ban-turn-indicator">{{ headerStatusText }}</p>
        </div>
      </div>
    </template>

    <template #footer>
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
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.ky-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.ky-title.is-obsidian { color: #f6df9e; }
.ky-head-copy { display: flex; align-items: center; gap: 10px; }
.ky-stage-slot { flex: 1 1 0; min-height: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.is-hidden-action { visibility: hidden; pointer-events: none; }
.ky-sidebar { height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; font-family: var(--hk-font-ui); }
.ky-challenge-banner { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(126, 227, 184, 0.42); background: rgba(20, 48, 40, 0.56); }
.ky-challenge-banner__tag { padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(126, 227, 184, 0.48); background: rgba(24, 68, 54, 0.72); color: #a8f4d4; font-size: 10.5px; font-weight: 700; }
.ky-challenge-banner__sub { font-size: 12.5px; line-height: 1.45; color: #e2f5ec; font-weight: 600; }
.ky-duel-card, .ky-turn-card { padding: 14px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.46); background: rgba(242, 232, 209, 0.84); display: flex; flex-direction: column; gap: 12px; }
.ky-sidebar.is-obsidian .ky-duel-card, .ky-sidebar.is-obsidian .ky-turn-card { border-color: rgba(207, 158, 66, 0.36); background: rgba(16, 22, 25, 0.78); }
.ky-duel-card { flex: 1 1 auto; justify-content: center; }
.ky-player-badge { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 7px; border: 1.5px solid rgba(139, 104, 52, 0.48); background: rgba(250, 243, 226, 0.9); color: #463218; font-size: 13px; font-weight: 700; transition: border-color 200ms ease, box-shadow 200ms ease; }
.ky-sidebar.is-obsidian .ky-player-badge { border-color: rgba(207, 158, 66, 0.38); background: rgba(24, 32, 36, 0.92); color: #e8dab8; }
.ky-player-badge.is-active { border-color: #c2872b; background: rgba(255, 246, 218, 0.98); box-shadow: 0 0 14px rgba(196, 146, 56, 0.42); color: #2b1a09; }
.ky-sidebar.is-obsidian .ky-player-badge.is-active { border-color: #f6df9e; background: rgba(46, 58, 52, 0.95); color: #fff4cf; }
.ky-vs-strip { display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; border-radius: 5px; background: rgba(139, 104, 52, 0.12); font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ky-sidebar.is-obsidian .ky-vs-strip { background: rgba(207, 158, 66, 0.12); }
.ky-move-counter { color: #533d21; }
.ky-sidebar.is-obsidian .ky-move-counter { color: #f1dca3; }
.ky-grid-spec { font-size: 11.5px; color: #7a5c33; }
.ky-sidebar.is-obsidian .ky-grid-spec { color: #b9ab8d; }
.ky-board-caption { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #7a5c33; }
.ky-sidebar.is-obsidian .ky-board-caption { color: #b9ab8d; }
.ky-sub { margin: 0; font-size: 13px; font-weight: 700; line-height: 1.4; color: #2f2214; }
.ky-sub.is-obsidian { color: #f6df9e; }
.ky-stone-dot { width: 16px; height: 16px; border-radius: 50%; flex-shrink: 0; }
.ky-stone-dot--black { background: radial-gradient(circle at 32% 28%, #5e6266 0%, #1f2022 44%, #09090a 82%); border: 1px solid rgba(0, 0, 0, 0.45); }
.ky-stone-dot--white { background: radial-gradient(circle at 32% 28%, #ffffff 0%, #f3efe4 58%, #c7bea8 94%); border: 1px solid rgba(72, 56, 34, 0.45); }
.ky-outcome-overlay { --ky-outcome-accent: #d6b56c; --ky-outcome-glow: rgba(191, 144, 42, 0.24); position: absolute; inset: 0; z-index: 9; display: grid; place-items: center; padding: 14px; overflow: hidden; background: rgba(7, 12, 16, 0.56); pointer-events: none; }
.ky-outcome-overlay.is-loss { --ky-outcome-accent: #bd5a48; --ky-outcome-glow: rgba(183, 55, 38, 0.24); }
.ky-outcome-ceremony { position: relative; max-width: min(90%, 560px); max-height: 100%; box-sizing: border-box; overflow: hidden; display: grid; place-items: center; isolation: isolate; gap: 6px; padding: 12px 20px; }
.ky-outcome-halo { position: absolute; z-index: -1; inset: -14% -8%; pointer-events: none; background: radial-gradient(ellipse, var(--ky-outcome-glow), transparent 68%); }
.ky-outcome-art { display: block; width: min(360px, 74%); height: auto; object-fit: contain; }
.ky-outcome-calligraphy { margin: 0; font-family: var(--hk-font-display); font-size: 24px; font-weight: 400; line-height: 1.25; max-width: 100%; overflow-wrap: anywhere; color: #ffe7a8; text-shadow: 0 3px 12px rgba(0, 0, 0, 0.9); text-align: center; }
.ky-outcome-rule { width: 68%; height: 1.5px; background: linear-gradient(90deg, transparent, var(--ky-outcome-accent), transparent); transform-origin: left center; }
.ky-outcome-caption { padding: 3px 14px; border-radius: 999px; background: rgba(12, 18, 22, 0.86); border: 1px solid rgba(214, 181, 108, 0.5); color: #f5df9e; font-size: 12.5px; font-weight: 600; }
.ky-footer-band { width: 100%; display: flex; align-items: center; }
.ky-playing-footer { width: 100%; display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.ky-footer-pending { width: 100%; height: 36px; }
.ky-result-box { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ky-result-copy { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; min-width: 0; }
.ky-result-title { font-size: 13.5px; line-height: 1.2; color: inherit; }
.ky-result-rewards { display: inline-flex; flex-wrap: wrap; gap: 3px 10px; font-size: 11.5px; line-height: 1.25; color: #1d5738; font-weight: 700; }
</style>
