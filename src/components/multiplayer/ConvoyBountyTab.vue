<script setup lang="ts">
// Manual Convoy Escort (Fast-Travel Lock, 0-PvP Starter Road vs PvP Road),
// 3s PK Warmup Robbery (+100 Sat Khi, 55% Contraband), and Level A Bounty Capture.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveZoneTitleKey } from '@/components/world/worldZoneTitles'
import {
  HIEM_DIA_CONVOY_ROAD_ZONE_ID,
  NOVICE_CONVOY_ROAD_ZONE_ID,
  PK_WARMUP_TELEGRAPH_SEC,
} from '@/core/contracts/multiplayer'
import type { M7ActionCommand, M7ActionResult, M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'

interface Props {
  m7Snapshot: M7UiSnapshot
  nowMs: number
  runAction?: (cmd: M7ActionCommand) => M7ActionResult
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M7ActionCommand): void }>()
const { t, te } = useI18n()

function formatConvoyRouteName(routeZoneId: string): string {
  const key = resolveZoneTitleKey(routeZoneId)
  return key && te(key) ? t(key) : routeZoneId
}

const prisonSecondsLeft = computed(() =>
  Math.max(0, Math.ceil((props.m7Snapshot.prisonDebuffUntilMs - props.nowMs) / 1000)),
)

function dispatchStep(cmd: M7ActionCommand): M7ActionResult | undefined {
  if (props.runAction) return props.runAction(cmd)
  emit('action', cmd)
  return undefined
}

function deliverConvoy(): void {
  const adv = dispatchStep({ kind: 'convoy_advance', deltaProgress01: 1 })
  if (adv && !adv.ok) return
  dispatchStep({ kind: 'convoy_deliver' })
}

function robPvpConvoy(): void {
  const tele = dispatchStep({ kind: 'convoy_pk_telegraph' })
  if (tele && !tele.ok) return
  dispatchStep({
    kind: 'convoy_pk_robbery',
    targetConvoyCargoSilver: props.m7Snapshot.activeConvoy?.cargoValueSilver ?? 260,
    elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
    robberyFraction: 0.55,
  })
}
</script>

<template>
  <div class="convoy-tab">
    <section class="card">
      <div class="row-between">
        <h3>{{ t('multiplayer.convoy.title') }}</h3>
        <span
          v-if="m7Snapshot.fastTravelLockedByConvoy"
          class="lock-pill"
          data-testid="convoy-fast-travel-lock"
        >
          {{ t('multiplayer.convoy.fastTravelLockedBadge') }}
        </span>
      </div>
      <p class="desc">{{ t('multiplayer.convoy.rulesSummary') }}</p>

      <article
        v-if="m7Snapshot.activeConvoy"
        class="sub-card"
        data-testid="active-convoy-box"
        :data-route-zone-id="m7Snapshot.activeConvoy.routeZoneId"
      >
        <div class="row-between">
          <strong data-testid="active-convoy-route-label">
            {{ formatConvoyRouteName(m7Snapshot.activeConvoy.routeZoneId) }}
          </strong>
          <span class="pill">
            {{ m7Snapshot.activeConvoy.pvpEnabled ? t('multiplayer.convoy.pvpRouteTag') : t('multiplayer.convoy.safeRouteTag') }}
          </span>
        </div>
        <p class="meta">
          {{
            t('multiplayer.convoy.cargoLine', {
              cargo: m7Snapshot.activeConvoy.cargoValueSilver,
              deposit: m7Snapshot.activeConvoy.depositSilver,
              pct: Math.round(m7Snapshot.activeConvoy.progress01 * 100),
            })
          }}
        </p>
      </article>

      <div class="btn-row">
        <button
          type="button"
          class="act-btn primary"
          :disabled="Boolean(m7Snapshot.activeConvoy) || prisonSecondsLeft > 0"
          data-testid="btn-convoy-start-safe"
          @click="
            dispatchStep({
              kind: 'convoy_start',
              routeZoneId: NOVICE_CONVOY_ROAD_ZONE_ID,
              depositSilver: 0,
              cargoValueSilver: 120,
            })
          "
        >
          {{ t('multiplayer.convoy.startSafeBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          :disabled="Boolean(m7Snapshot.activeConvoy) || prisonSecondsLeft > 0"
          data-testid="btn-convoy-start-pvp"
          @click="
            dispatchStep({
              kind: 'convoy_start',
              routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
              depositSilver: 40,
              cargoValueSilver: 260,
            })
          "
        >
          {{ t('multiplayer.convoy.startPvpBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          :disabled="Boolean(m7Snapshot.activeConvoy) || prisonSecondsLeft > 0"
          data-testid="btn-convoy-start-hiem-dia"
          @click="
            dispatchStep({
              kind: 'convoy_start',
              routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
              depositSilver: 100,
              cargoValueSilver: 600,
            })
          "
        >
          {{ t('multiplayer.convoy.startHiemDiaBtn') }}
        </button>
        <button
          type="button"
          class="act-btn"
          :disabled="!m7Snapshot.activeConvoy"
          data-testid="btn-convoy-deliver"
          @click="deliverConvoy"
        >
          {{ t('multiplayer.convoy.deliverBtn') }}
        </button>
      </div>
    </section>

    <section class="card">
      <div class="row-between">
        <h3>{{ t('multiplayer.bounty.title') }}</h3>
        <span class="pill" data-testid="bounty-sat-khi-pill">
          {{ t('multiplayer.bounty.satKhiBadge', { val: Math.floor(m7Snapshot.satKhi) }) }}
        </span>
      </div>
      <p class="meta" data-testid="bounty-telemetry-line">
        {{
          t('multiplayer.bounty.telemetryLine', {
            contraband: m7Snapshot.stolenContrabandSilver,
            bounty: m7Snapshot.wantedBountySilver,
            prisonSec: prisonSecondsLeft,
          })
        }}
      </p>
      <p class="desc">{{ t('multiplayer.bounty.levelASummary') }}</p>

      <div class="btn-row">
        <button
          type="button"
          class="act-btn"
          data-testid="btn-convoy-rob-pvp"
          @click="robPvpConvoy"
        >
          {{ t('multiplayer.bounty.robPvpBtn') }}
        </button>
        <button
          type="button"
          class="act-btn primary"
          data-testid="btn-bounty-capture-level-a"
          @click="dispatchStep({ kind: 'wanted_capture_level_a' })"
        >
          {{ t('multiplayer.bounty.captureLevelABtn') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.convoy-tab {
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
.desc,
.meta {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.lock-pill,
.pill {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.lock-pill {
  border-color: #9e4b3c;
  color: #f6b5a5;
  background: #2b1814;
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
