<script setup lang="ts">
// Finite timed batch job queue (stops cleanly at maturity, manual claim required).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProfessionBatchJob, ProfessionEconomySlice } from '@/core/contracts/professionEconomy'
import type { M4ActionCommand } from '@/core/orchestration/SessionM4Actions'

interface Props {
  economy: ProfessionEconomySlice
  m4NowMs: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M4ActionCommand): void }>()
const { t } = useI18n()

const pendingJobs = computed(() =>
  props.economy.activeJobs.filter((job) => job.status !== 'claimed'),
)

function resolveJobSecondsLeft(job: ProfessionBatchJob): number {
  if (job.status === 'ready_to_claim' || props.m4NowMs >= job.completesAtMs) return 0
  return Math.max(0, Math.ceil((job.completesAtMs - props.m4NowMs) / 1000))
}

function isJobReady(job: ProfessionBatchJob): boolean {
  return job.status === 'ready_to_claim' || props.m4NowMs >= job.completesAtMs
}
</script>

<template>
  <section v-if="pendingJobs.length > 0" class="card">
    <div class="row-between">
      <h3>{{ t('professions.activeJobsTitle') }}</h3>
      <span class="hint">{{ t('professions.finiteJobNote') }}</span>
    </div>
    <div class="job-list">
      <article v-for="job in pendingJobs" :key="job.jobId" class="job-row">
        <div>
          <strong>{{ t(`professions.recipes.${job.recipeId}.name`) }} x{{ job.quantity }}</strong>
          <span class="meta">
            {{ ' | ' }}
            {{
              isJobReady(job)
                ? t('professions.jobReadyBadge')
                : t('professions.jobCountdown', { sec: resolveJobSecondsLeft(job) })
            }}
          </span>
        </div>
        <button
          type="button"
          class="act-btn"
          :disabled="!isJobReady(job)"
          :data-testid="`btn-claim-job-${job.jobId}`"
          @click="emit('action', { kind: 'profession_claim_job', jobId: job.jobId })"
        >
          {{ t('professions.claimJobBtn') }}
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.card {
  padding: 9px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint,
.meta {
  font-size: 11px;
  color: #a9bdb0;
}
.job-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.job-row {
  padding: 7px;
  border: 1px solid #2b3a31;
  border-radius: 5px;
  background: #111814;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.act-btn {
  padding: 3px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
