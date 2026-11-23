<script setup lang="ts">
// Modal summarizing bounded 8h offline settlement rewards upon restore.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OfflineSettlementReport } from '@/core/contracts/saveSlices'

interface Props {
  report: OfflineSettlementReport
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'dismiss'): void }>()
const { t } = useI18n()

const formattedDuration = computed(() => {
  const total = Math.max(0, Math.floor(props.report.clampedElapsedSeconds))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) return t('offline.durationHours', { hours, min: mins })
  if (mins > 0) return t('offline.durationMinutes', { min: mins, sec: secs })
  return t('offline.durationSeconds', { sec: secs })
})

const statDeltas = computed(() => {
  const d = props.report.nguCanDelta
  return [
    { key: 'strength', val: d.strength },
    { key: 'dexterity', val: d.dexterity },
    { key: 'intelligence', val: d.intelligence },
    { key: 'attunement', val: d.attunement },
    { key: 'vitality', val: d.vitality },
  ].filter((item) => item.val > 0)
})
</script>

<template>
  <div class="offline-backdrop" data-testid="offline-report-modal">
    <section class="offline-card">
      <header class="offline-head">
        <h2>{{ t('offline.title') }}</h2>
        <span v-if="report.wasCapped" class="cap-badge">{{ t('offline.cappedBadge') }}</span>
      </header>

      <ul class="offline-rows">
        <li>
          <span>{{ t('offline.elapsedLabel') }}</span>
          <strong>{{ formattedDuration }}</strong>
        </li>
        <li>
          <span>{{ t('offline.insightGained') }}</span>
          <strong>+{{ report.insightGained.toFixed(1) }}</strong>
        </li>
        <li>
          <span>{{ t('offline.staminaRecovered') }}</span>
          <strong>+{{ Math.floor(report.staminaRecovered) }}</strong>
        </li>
        <li v-if="report.chuThienMinorGained > 0">
          <span>{{ t('offline.chuThienMinor') }}</span>
          <strong>+{{ report.chuThienMinorGained }}</strong>
        </li>
        <li v-if="report.chuThienMajorGained > 0">
          <span>{{ t('offline.chuThienMajor') }}</span>
          <strong>+{{ report.chuThienMajorGained }}</strong>
        </li>
        <li v-if="report.chuThienPerfectGained > 0">
          <span>{{ t('offline.chuThienPerfect') }}</span>
          <strong>+{{ report.chuThienPerfectGained }}</strong>
        </li>
      </ul>

      <div v-if="statDeltas.length > 0" class="ngu-can-section">
        <p class="ngu-can-title">{{ t('offline.nguCanBonus') }}</p>
        <div class="ngu-can-list">
          <span v-for="stat in statDeltas" :key="stat.key" class="ngu-can-pill">
            {{ t(`stats.${stat.key}`) }} +{{ stat.val.toFixed(1) }}
          </span>
        </div>
      </div>

      <button
        type="button"
        class="claim-btn"
        data-testid="btn-dismiss-offline"
        @click="emit('dismiss')"
      >
        {{ t('offline.claimButton') }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.offline-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(8, 12, 10, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 40;
}

.offline-card {
  width: 360px;
  padding: 18px 20px;
  border-radius: 8px;
  border: 1px solid #b89855;
  background: #161d19;
  color: #efe5cf;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.6);
}

.offline-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.offline-head h2 {
  margin: 0;
  font-size: 16px;
  color: #f0d285;
}

.cap-badge {
  padding: 2px 6px;
  border-radius: 4px;
  background: #3d3119;
  color: #f2d282;
  font-size: 11px;
}

.offline-rows {
  list-style: none;
  padding: 0;
  margin: 0 0 12px 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
}

.offline-rows li {
  display: flex;
  justify-content: space-between;
}

.ngu-can-section {
  margin-bottom: 14px;
}

.ngu-can-title {
  margin: 0 0 6px 0;
  font-size: 12px;
  color: #a9b8ad;
}

.ngu-can-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ngu-can-pill {
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid #485e50;
  background: #202b24;
  font-size: 11px;
}

.claim-btn {
  width: 100%;
  padding: 8px 12px;
  border-radius: 5px;
  border: 1px solid #d4b062;
  background: #3a3019;
  color: #fae3a2;
  font-weight: 600;
  cursor: pointer;
}
</style>
