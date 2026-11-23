<script setup lang="ts">
// Compact Wuxia Progression Bottleneck Advisor card (QI-D6 strict: zero aggregate Combat Power).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  MAX_BOTTLENECK_RECOMMENDATIONS,
  type BottleneckRecommendation,
  type BottleneckTargetDrawer,
} from '@/core/cultivation/ProgressionBottleneckAdvisor'

interface Props {
  recommendations: readonly BottleneckRecommendation[]
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'openDrawer', drawerId: BottleneckTargetDrawer): void }>()
const { t } = useI18n()

const visibleRecs = computed(() =>
  props.recommendations.slice(0, MAX_BOTTLENECK_RECOMMENDATIONS),
)
</script>

<template>
  <aside
    v-if="visibleRecs.length > 0"
    class="bottleneck-card"
    data-testid="hud-bottleneck-advisor"
  >
    <header class="advisor-head">
      <span class="advisor-title">{{ t('advisor.title') }}</span>
    </header>
    <div class="advisor-list">
      <button
        v-for="rec in visibleRecs"
        :key="rec.id"
        type="button"
        class="advisor-pill"
        :data-testid="`btn-bottleneck-${rec.id}`"
        @click="emit('openDrawer', rec.targetDrawer)"
      >
        <strong>{{ t(rec.titleKey, { current: rec.metricCurrent, target: rec.metricTarget }) }}</strong>
        <span class="advisor-desc">
          {{ t(rec.descriptionKey, { current: rec.metricCurrent, target: rec.metricTarget }) }}
        </span>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.bottleneck-card {
  position: absolute;
  left: 14px;
  bottom: 12px;
  width: 248px;
  z-index: 10;
  padding: 7px 9px;
  border-radius: 6px;
  border: 1px solid #485b4e;
  background: rgba(16, 22, 19, 0.9);
  color: #e9dec8;
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
}
.advisor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.advisor-title {
  font-size: 11px;
  font-weight: 700;
  color: #e6c678;
}
.advisor-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.advisor-pill {
  text-align: left;
  padding: 5px 7px;
  border-radius: 5px;
  border: 1px solid #4c6254;
  background: #1a241f;
  color: #efe5cf;
  font-size: 10.5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
}
.advisor-pill:hover {
  border-color: #d6b262;
}
.advisor-desc {
  font-size: 10px;
  color: #a9bdb0;
}
</style>
