<script setup lang="ts">
// 1v1 Non-Lethal Sparring Duel (1 HP floor, 60s cooldown, 0 death penalty)
// and 3-Player Co-op Party Arena (0 tickets, 24h ClaimResourcePool on clear).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DUEL_HP_FLOOR, MAX_COOP_PARTY_SIZE } from '@/core/contracts/multiplayer'
import type { M7ActionCommand, M7ActionResult, M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'
import { WUXIA_DUNGEONS_CATALOG } from '@/data/dungeons/wuxiaDungeonsCatalog'

interface Props {
  m7Snapshot: M7UiSnapshot
  nowMs: number
  runAction?: (cmd: M7ActionCommand) => M7ActionResult
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M7ActionCommand): void }>()
const { t } = useI18n()

const coopDungeons = WUXIA_DUNGEONS_CATALOG.filter((d) => d.allowCoop)
const selectedCoopDungeonId = ref<string>(coopDungeons[0]?.dungeonId ?? 'dungeon_co_lo_ren')

const duelCooldownSec = computed(() =>
  Math.max(0, Math.ceil((props.m7Snapshot.duelCooldownUntilMs - props.nowMs) / 1000)),
)

function dispatchStep(cmd: M7ActionCommand): M7ActionResult | undefined {
  if (props.runAction) return props.runAction(cmd)
  emit('action', cmd)
  return undefined
}

function startDuel(): void {
  const peer = props.m7Snapshot.nearbyPeers.find((p) => !p.peerId.startsWith('local@'))
  const invite = dispatchStep({
    kind: 'duel_invite',
    opponentId: peer?.peerId ?? 'peer_vo_mon_1',
    opponentName: peer?.displayName ?? 'Tieu Su Muoi',
    opponentMaxHp: 220,
  })
  if (invite && !invite.ok) return
  dispatchStep({ kind: 'duel_accept' })
}

function resolveDuelWin(): void {
  if (props.m7Snapshot.activeDuel?.status === 'active') {
    const strike = dispatchStep({ kind: 'duel_strike', target: 'opponent', rawDamage: 9999 })
    if (!strike || !strike.ok || strike.details?.completed) return
  }
  dispatchStep({ kind: 'duel_finish', winnerId: 'local_player' })
}

function createCoopParty(): void {
  const createRes = dispatchStep({ kind: 'coop_create', dungeonId: selectedCoopDungeonId.value })
  if (createRes && !createRes.ok) return
  const j1 = dispatchStep({ kind: 'coop_join', memberId: 'ally_1' })
  if (j1 && !j1.ok) return
  dispatchStep({ kind: 'coop_join', memberId: 'ally_2' })
}

function clearCoopParty(): void {
  const coop = props.m7Snapshot.activeCoop
  if (!coop || coop.status === 'forming') {
    const begin = dispatchStep({ kind: 'coop_begin_starting', baseBossHp: 5000 })
    if (begin && !begin.ok) return
  }
  if (!coop || coop.status === 'forming' || coop.status === 'starting') {
    const act = dispatchStep({ kind: 'coop_activate' })
    if (act && !act.ok) return
  }
  dispatchStep({ kind: 'coop_complete' })
}
</script>

<template>
  <div class="duel-coop-tab">
    <section class="card">
      <div class="row-between">
        <h3>{{ t('multiplayer.duel.title') }}</h3>
        <span class="law-pill" data-testid="badge-duel-non-lethal">
          {{ t('multiplayer.duel.nonLethalBadge', { floor: DUEL_HP_FLOOR }) }}
        </span>
      </div>
      <p class="meta">
        {{ t('multiplayer.duel.statsLine', { wins: m7Snapshot.duelWins, cd: duelCooldownSec }) }}
      </p>

      <article v-if="m7Snapshot.activeDuel" class="sub-card" data-testid="active-duel-box">
        <div class="row-between">
          <strong>{{ m7Snapshot.activeDuel.opponentName }}</strong>
          <span class="pill">{{ t(`multiplayer.duel.statuses.${m7Snapshot.activeDuel.status}`) }}</span>
        </div>
        <p class="meta">
          HP: {{ m7Snapshot.activeDuel.challengerHp }} vs {{ m7Snapshot.activeDuel.opponentHp }}
          <template v-if="m7Snapshot.activeDuel.winnerId">
            | {{ t('multiplayer.duel.winnerLabel', { winner: m7Snapshot.activeDuel.winnerId }) }}
          </template>
        </p>
      </article>

      <div class="btn-row">
        <button
          type="button"
          class="act-btn primary"
          :disabled="Boolean(m7Snapshot.activeDuel && m7Snapshot.activeDuel.status !== 'finished')"
          data-testid="btn-duel-start"
          @click="startDuel"
        >
          {{ t('multiplayer.duel.startBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          :disabled="!m7Snapshot.activeDuel || m7Snapshot.activeDuel.status === 'finished'"
          data-testid="btn-duel-resolve-win"
          @click="resolveDuelWin"
        >
          {{ t('multiplayer.duel.resolveWinBtn') }}
        </button>
      </div>
    </section>

    <section class="card">
      <div class="row-between">
        <h3>{{ t('multiplayer.coop.title') }}</h3>
        <span class="law-pill" data-testid="badge-coop-claim-pool">
          {{ t('multiplayer.coop.claimPoolZeroTicketBadge') }}
        </span>
      </div>
      <p class="meta">
        {{ t('multiplayer.coop.clearsLine', { clears: m7Snapshot.coopClears, max: MAX_COOP_PARTY_SIZE }) }}
      </p>

      <article v-if="m7Snapshot.activeCoop" class="sub-card" data-testid="active-coop-box">
        <div class="row-between">
          <strong>{{ t(`dungeons.${m7Snapshot.activeCoop.dungeonId}.name`) }}</strong>
          <span class="pill">{{ t(`multiplayer.coop.statuses.${m7Snapshot.activeCoop.status}`) }}</span>
        </div>
        <p class="meta">
          {{
            t('multiplayer.coop.partyProgress', {
              count: m7Snapshot.activeCoop.memberIds.length,
              max: MAX_COOP_PARTY_SIZE,
              hp: m7Snapshot.activeCoop.currentBossHp,
            })
          }}
        </p>
      </article>

      <div class="btn-row">
        <select v-model="selectedCoopDungeonId" class="coop-select" data-testid="select-coop-dungeon">
          <option v-for="dg in coopDungeons" :key="dg.dungeonId" :value="dg.dungeonId">
            {{ t(dg.nameKey) }}
          </option>
        </select>
        <button
          type="button"
          class="act-btn primary"
          data-testid="btn-coop-create"
          @click="createCoopParty"
        >
          {{ t('multiplayer.coop.createBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          :disabled="!m7Snapshot.activeCoop || m7Snapshot.activeCoop.status === 'cleared' || m7Snapshot.activeCoop.status === 'failed'"
          data-testid="btn-coop-clear"
          @click="clearCoopParty"
        >
          {{ t('multiplayer.coop.clearBtn') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.duel-coop-tab {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.sub-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sub-card {
  background: #111814;
  border-color: #2b3a31;
}
.row-between,
.btn-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.btn-row {
  justify-content: flex-start;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.meta {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.law-pill,
.pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.law-pill {
  border-color: #537c5b;
  color: #9ae0a8;
}
.coop-select {
  padding: 4px 6px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #18211c;
  color: #efe5cf;
  font-size: 11px;
}
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
