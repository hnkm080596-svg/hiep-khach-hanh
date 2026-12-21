<script setup lang="ts">
// Slim inline Daily Nhan Du activity strip (0..100 points + 25/50/75/100 milestone chips) inside Giang Ho Chi.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import type { RecurringScheduleState } from '@/core/contracts/wuxiaContent'
import {
  NHAN_DU_CHEST_REWARDS,
  NHAN_DU_CHEST_THRESHOLDS,
  type M5ActionCommand,
} from '@/core/orchestration/SessionM5Actions'

const props = defineProps<{
  readonly recurringSchedule: RecurringScheduleState
}>()

const emit = defineEmits<{
  (e: 'action', cmd: M5ActionCommand): void
}>()

const { t } = useI18n()

const dailyPoints = computed(() =>
  Math.min(100, Math.max(0, props.recurringSchedule.dailyActivityPoints ?? 0)),
)
const claimedThresholds = computed(() => props.recurringSchedule.claimedDailyChestThresholds ?? [])

function milestoneRewardTooltip(threshold: (typeof NHAN_DU_CHEST_THRESHOLDS)[number]): string {
  const r = NHAN_DU_CHEST_REWARDS[threshold]
  return `+${r.silver} ${t('jianghu.rewards.silver')} \u00b7 +${r.insightCurrent} ${t('jianghu.rewards.insight')}`
}
</script>

<template>
  <WuxiaCard class="nhan-du-strip" data-testid="daily-nhan-du-board">
    <div class="nhan-du-layout">
      <div class="nhan-du-head">
        <strong class="nhan-du-points" data-testid="nhan-du-daily-points">
          {{ t('jianghu.quests.nhanDuBoard.shortTitle', { points: dailyPoints }) }}
        </strong>
        <span class="nhan-du-sub">{{ t('jianghu.quests.nhanDuBoard.shortHint') }}</span>
      </div>

      <div class="nhan-du-progress-col">
        <div class="nhan-du-track" aria-hidden="true">
          <div class="nhan-du-fill" :style="{ width: `${dailyPoints}%` }" />
          <span class="nhan-du-tick" style="left: 25%" />
          <span class="nhan-du-tick" style="left: 50%" />
          <span class="nhan-du-tick" style="left: 75%" />
        </div>

        <div class="nhan-du-milestones">
          <div
            v-for="threshold in NHAN_DU_CHEST_THRESHOLDS"
            :key="threshold"
            class="milestone-wrap"
            :data-testid="`nhan-du-chest-card-${threshold}`"
          >
            <button
              type="button"
              class="milestone-chip"
              :class="{
                'is-claimed': claimedThresholds.includes(threshold),
                'is-ready': !claimedThresholds.includes(threshold) && dailyPoints >= threshold,
              }"
              :title="milestoneRewardTooltip(threshold)"
              :disabled="claimedThresholds.includes(threshold) || dailyPoints < threshold"
              :data-testid="`btn-nhan-du-chest-${threshold}`"
              @click="emit('action', { kind: 'nhan_du_claim_chest', threshold })"
            >
              <template v-if="claimedThresholds.includes(threshold)">
                &#10003; {{ t('jianghu.quests.nhanDuBoard.milestoneShort', { threshold }) }}
              </template>
              <template v-else-if="dailyPoints >= threshold">
                &#10022; {{ t('jianghu.quests.nhanDuBoard.milestoneClaimShort', { threshold }) }}
              </template>
              <template v-else>
                {{ t('jianghu.quests.nhanDuBoard.milestoneShort', { threshold }) }}
              </template>
            </button>
          </div>
        </div>
      </div>
    </div>
  </WuxiaCard>
</template>

<style scoped>
.nhan-du-strip.wx-card {
  flex: 0 0 auto;
  padding: 14px 18px;
}
.nhan-du-layout {
  display: grid;
  grid-template-columns: 156px minmax(0, 1fr);
  align-items: center;
  gap: 14px;
}
.nhan-du-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.nhan-du-points {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  color: #ffe39c;
  font-variant-numeric: tabular-nums;
}
.nhan-du-sub {
  font-size: 10.5px;
  line-height: 1.25;
  color: #c5b699;
}
.nhan-du-progress-col {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.nhan-du-track {
  position: relative;
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: rgba(12, 18, 15, 0.94);
  border: 1px solid rgba(196, 156, 82, 0.42);
  overflow: hidden;
}
.nhan-du-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #3fa68b 0%, #c8a246 65%, #f0c95e 100%);
}
.nhan-du-tick {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(236, 206, 138, 0.28);
  pointer-events: none;
}
.nhan-du-milestones {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.milestone-wrap {
  min-width: 0;
  display: flex;
}
.milestone-chip {
  width: 100%;
  height: 26px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid rgba(178, 138, 67, 0.44);
  background: rgba(20, 26, 22, 0.94);
  color: #cbbba0;
  font: 700 11px/1 var(--hk-font-ui);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: filter 120ms ease, border-color 120ms ease;
}
.milestone-chip.is-claimed {
  border-color: #3fa68b;
  background: rgba(34, 88, 72, 0.34);
  color: #8eead0;
  cursor: default;
}
.milestone-chip.is-ready {
  border-color: #f4cd68;
  background: linear-gradient(180deg, #ecd082 0%, #c89636 100%);
  color: #261605;
  font-weight: 800;
  box-shadow: 0 0 8px rgba(235, 190, 82, 0.26);
}
.milestone-chip.is-ready:hover {
  filter: brightness(1.08);
}
.milestone-chip:disabled:not(.is-claimed) {
  opacity: 0.72;
  cursor: not-allowed;
}
</style>
