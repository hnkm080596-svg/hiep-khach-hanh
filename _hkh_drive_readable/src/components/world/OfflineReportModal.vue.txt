<script setup lang="ts">
// Ornate scroll modal summarizing bounded 8h offline settlement rewards upon restore.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import WuxiaOrnateDialog from '@/components/common/WuxiaOrnateDialog.vue'
import WuxiaOrnateDivider from '@/components/common/WuxiaOrnateDivider.vue'
import type { OfflineSettlementReport } from '@/core/contracts/saveSlices'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'

interface Props {
  report: OfflineSettlementReport
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'dismiss'): void }>()
const { t, te } = useI18n()
const trHelp = (key: string, params?: Record<string, string | number>): string =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const offlineHelpTooltip = computed(() =>
  buildStandaloneModalHelpTooltip('offline_report', trHelp),
)

const formattedDuration = computed(() => {
  const total = Math.max(0, Math.floor(props.report.clampedElapsedSeconds))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) return t('offline.durationHours', { hours, min: mins })
  if (mins > 0) return t('offline.durationMinutes', { min: mins, sec: secs })
  return t('offline.durationSeconds', { sec: secs })
})
</script>

<template>
  <div class="offline-backdrop" data-testid="offline-report-modal">
    <WuxiaOrnateDialog
      :title="t('offline.title')"
      badge="none"
      width="min(560px, 94%)"
      role="dialog"
      aria-modal="true"
    >
      <div class="offline-head-row">
        <span v-if="report.wasCapped" class="cap-badge">{{ t('offline.cappedBadge') }}</span>
        <WuxiaHelpButton :tooltip="offlineHelpTooltip" variant="paper" test-id="offline-report-help-btn" />
      </div>
      <WuxiaOrnateDivider />
      <div class="offline-summary-box">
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
      </div>

      <template #actions>
        <WuxiaActionButton
          :filter-art="false"
          gold
          class="claim-btn"
          data-testid="btn-dismiss-offline"
          @click="emit('dismiss')"
        >
          {{ t('offline.claimButton') }}
        </WuxiaActionButton>
      </template>
    </WuxiaOrnateDialog>
  </div>
</template>

<style scoped>
.offline-backdrop {
  position: fixed;
  inset: 0;
  background: var(--wx-modal-backdrop-bg, rgba(8, 12, 10, 0.72));
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 42;
  pointer-events: auto;
}

.offline-head-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-height: 28px;
}

.cap-badge {
  margin-right: auto;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid #9d7533;
  background: rgba(178, 138, 67, 0.22);
  color: #5b3d12;
  font-size: 12px;
  font-weight: 700;
}

.offline-summary-box {
  width: 100%;
  margin-top: 8px;
  padding: 12px 16px;
  border-radius: 6px;
  border: 1px solid rgba(154, 118, 56, 0.55);
  background: rgba(246, 236, 212, 0.82);
  box-shadow: inset 0 0 0 2px rgba(178, 138, 67, 0.18);
  box-sizing: border-box;
}

.offline-rows {
  list-style: none;
  padding: 0;
  margin: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 14px;
  color: #2f2314;
}

.offline-rows li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba(154, 118, 56, 0.24);
}

.offline-rows li:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.offline-rows strong {
  color: #1c5b43;
  font-variant-numeric: tabular-nums;
}

.claim-btn {
  min-width: 170px;
  min-height: 40px;
  font-size: 15px;
}
</style>
