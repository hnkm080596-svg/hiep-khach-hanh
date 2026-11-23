<script setup lang="ts">
// HUD overlay for the 2.5D 3-Phase Breakthrough Arena with equipped skills and quality outcome.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  MIND_DEMON_SEAL_CHOICES,
  type BreakthroughArenaCommand,
  type BreakthroughArenaSnapshot,
} from '@/core/contracts/breakthrough'

interface Props {
  snapshot: BreakthroughArenaSnapshot
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'command', cmd: BreakthroughArenaCommand): void
  (e: 'confirmExit'): void
}>()

const { t } = useI18n()

function pct(cur: number, max: number): string {
  if (max <= 0) return '0%'
  return `${Math.max(0, Math.min(100, (cur / max) * 100)).toFixed(1)}%`
}

const playerHpPct = computed(() => pct(props.snapshot.playerHp, props.snapshot.playerMaxHp))
const playerMpPct = computed(() => pct(props.snapshot.playerMp, props.snapshot.playerMaxMp))
const bossHpPct = computed(() => pct(props.snapshot.bossHp, props.snapshot.bossMaxHp))
const isSettled = computed(() => props.snapshot.outcome.status !== 'ongoing')
</script>

<template>
  <section class="arena-hud" data-testid="breakthrough-arena-hud">
    <header class="arena-top">
      <div class="arena-title-group">
        <h2>{{ t('breakthrough.arenaTitle') }}</h2>
        <span class="pill">{{ t(`realms.${snapshot.targetRealmId}`) }}</span>
        <span class="pill">{{ t(`breakthrough.phases.${snapshot.phase}`) }}</span>
        <span class="pill">
          {{ t('breakthrough.waveProgress', { wave: snapshot.waveIndex, total: snapshot.totalWaves }) }}
        </span>
        <span v-if="snapshot.equipmentSuppressed" class="pill pill-warn">
          {{ t('breakthrough.suppressedBadge') }}
        </span>
      </div>
      <div class="arena-top-right">
        <span class="timer-pill">{{ snapshot.timerSeconds.toFixed(1) }}s</span>
        <button
          type="button"
          class="retreat-btn"
          data-testid="btn-arena-retreat"
          @click="emit('command', { kind: 'retreat' })"
        >
          {{ t('breakthrough.retreatBtn') }}
        </button>
      </div>
    </header>

    <div class="boss-bar-wrap">
      <div class="bar-track">
        <div class="bar-fill boss-fill" :style="{ width: bossHpPct }"></div>
      </div>
      <span class="bar-num">{{ Math.ceil(snapshot.bossHp) }} / {{ Math.ceil(snapshot.bossMaxHp) }}</span>
    </div>

    <div class="arena-prompts">
      <div v-if="snapshot.phase === 'mind_demon'" class="prompt-card" data-testid="arena-seal-prompt">
        <span>{{ t('breakthrough.sealPrompt') }}</span>
        <div class="seal-btns">
          <button
            v-for="seal in MIND_DEMON_SEAL_CHOICES"
            :key="seal"
            type="button"
            class="seal-btn"
            :class="{ 'is-expected': snapshot.expectedMindDemonSeal === seal }"
            :data-testid="`btn-seal-${seal}`"
            @click="emit('command', { kind: 'channel_seal', seal })"
          >
            {{ seal }}
          </button>
        </div>
      </div>

      <button
        v-else-if="snapshot.phase === 'inner_fire' && snapshot.qiNodes.length > 0"
        type="button"
        class="prompt-card space-btn"
        data-testid="btn-arena-ward"
        @click="emit('command', { kind: 'focus_ward_or_parry' })"
      >
        {{ t('breakthrough.spaceWardPrompt') }}
      </button>

      <button
        v-else-if="snapshot.phase === 'grandmaster_phantom' && snapshot.parryWindowRemainingSec > 0"
        type="button"
        class="prompt-card space-btn is-parry"
        data-testid="btn-arena-parry"
        @click="emit('command', { kind: 'focus_ward_or_parry' })"
      >
        {{ t('breakthrough.spaceParryPrompt') }}
      </button>
    </div>

    <footer class="arena-bottom">
      <div class="player-bars">
        <div class="bar-track">
          <div class="bar-fill hp-fill" :style="{ width: playerHpPct }"></div>
        </div>
        <div class="bar-track">
          <div class="bar-fill mp-fill" :style="{ width: playerMpPct }"></div>
        </div>
        <span class="safe-note">{{ t('breakthrough.retreatSafeNote') }}</span>
      </div>

      <div class="skill-row">
        <button
          v-for="slot in snapshot.skillSlots"
          :key="slot.slotId"
          type="button"
          class="arena-skill-btn"
          :disabled="!slot.isReady"
          :data-testid="`arena-skill-${slot.slotId}`"
          @click="emit('command', { kind: 'cast_skill', slotId: slot.slotId, aimPoint: null })"
        >
          <span>[{{ slot.keyLabel }}] {{ t(slot.nameKey) }}</span>
          <span v-if="slot.remainingCooldownSec > 0.05">{{ slot.remainingCooldownSec.toFixed(1) }}s</span>
        </button>
      </div>
    </footer>

    <div v-if="isSettled" class="outcome-backdrop" data-testid="breakthrough-outcome-modal">
      <section class="outcome-card">
        <h3>
          {{
            snapshot.outcome.status === 'victory'
              ? t('breakthrough.victoryTitle')
              : t('breakthrough.retreatedTitle')
          }}
        </h3>
        <p v-if="snapshot.outcome.quality" class="quality-line">
          {{ t('breakthrough.qualityLabel') }}:
          <strong>{{ t(`breakthrough.grades.${snapshot.outcome.quality}`) }}</strong>
        </p>
        <p v-if="snapshot.outcome.unlockedTalentRollPending" class="talent-note">
          {{ t('breakthrough.talentPendingNotice') }}
        </p>
        <p class="safe-note">{{ t('breakthrough.retreatSafeNote') }}</p>
        <button
          type="button"
          class="confirm-btn"
          data-testid="btn-arena-confirm-exit"
          @click="emit('confirmExit')"
        >
          {{ t('breakthrough.confirmBtn') }}
        </button>
      </section>
    </div>
  </section>
</template>

<style scoped>
.arena-hud {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 14px;
  pointer-events: none;
  z-index: 25;
  color: #f0e6d2;
}
.arena-top,
.boss-bar-wrap,
.arena-prompts,
.arena-bottom {
  pointer-events: auto;
}
.arena-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: rgba(16, 22, 19, 0.88);
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid #4d5e52;
}
.arena-title-group {
  display: flex;
  align-items: center;
  gap: 8px;
}
.arena-title-group h2 {
  margin: 0;
  font-size: 15px;
  color: #f2d282;
}
.pill,
.timer-pill {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #44574a;
  background: #1b241f;
  font-size: 12px;
}
.pill-warn {
  border-color: #d97a54;
  color: #ffb89c;
}
.arena-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.retreat-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #7f9486;
  background: #233029;
  color: #e9dec8;
  cursor: pointer;
}
.boss-bar-wrap {
  width: 440px;
  margin: 8px auto 0 auto;
  text-align: center;
}
.bar-track {
  height: 10px;
  border-radius: 5px;
  background: #0d1210;
  border: 1px solid #39463d;
  overflow: hidden;
  margin-bottom: 4px;
}
.bar-fill {
  height: 100%;
}
.boss-fill {
  background: linear-gradient(90deg, #992e2e, #e6614e);
}
.hp-fill {
  background: linear-gradient(90deg, #a63434, #d9574e);
}
.mp-fill {
  background: linear-gradient(90deg, #2d6fa8, #57a9e6);
}
.bar-num {
  font-size: 11px;
}
.arena-prompts {
  display: flex;
  justify-content: center;
}
.prompt-card {
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid #b59148;
  background: rgba(18, 24, 21, 0.92);
  color: #f6dc9b;
  display: flex;
  align-items: center;
  gap: 8px;
}
.seal-btns,
.skill-row {
  display: flex;
  gap: 6px;
}
.seal-btn,
.arena-skill-btn {
  padding: 5px 10px;
  border-radius: 4px;
  border: 1px solid #5c7163;
  background: #1d2721;
  color: #f0e6d2;
  cursor: pointer;
}
.seal-btn.is-expected,
.space-btn.is-parry {
  border-color: #ffd56b;
  background: #3d3116;
}
.arena-bottom {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 12px;
  background: rgba(16, 22, 19, 0.9);
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid #3f4e44;
}
.player-bars {
  width: 220px;
}
.safe-note {
  font-size: 11px;
  color: #9cb0a1;
}
.outcome-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(8, 12, 10, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  z-index: 40;
}
.outcome-card {
  width: 340px;
  padding: 18px;
  border-radius: 8px;
  border: 1px solid #c9a252;
  background: #171f1b;
  text-align: center;
}
.confirm-btn {
  width: 100%;
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 5px;
  border: 1px solid #d4b062;
  background: #382d17;
  color: #fce29f;
  cursor: pointer;
  font-weight: 600;
}
</style>
