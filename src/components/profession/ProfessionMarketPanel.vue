<script setup lang="ts">
// Shell panel hosting 5 Wu Xing Professions (0 Stamina), Shared Resource Nodes, and Consignment Market.
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import ConsignmentMarketTab from './ConsignmentMarketTab.vue'
import ProfessionCraftTab from './ProfessionCraftTab.vue'
import ProfessionNodesTab from './ProfessionNodesTab.vue'

interface Props {
  m4Snapshot: M4UiSnapshot
  equipment: EquipmentSlice
  m4NowMs: number
  statusKey?: string | null
}

defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M4ActionCommand): void
  (e: 'openHeartMethods'): void
}>()

const { t } = useI18n()
const activeTab = ref<'profession' | 'nodes' | 'market'>('profession')
</script>

<template>
  <section class="pm-panel" data-testid="profession-market-panel">
    <header class="pm-head">
      <div class="pm-tabs" role="tablist">
        <button
          type="button"
          class="pm-tab"
          :class="{ 'is-active': activeTab === 'profession' }"
          data-testid="m4-tab-profession"
          @click="activeTab = 'profession'"
        >
          {{ t('professions.tabs.profession') }}
        </button>
        <button
          type="button"
          class="pm-tab"
          :class="{ 'is-active': activeTab === 'nodes' }"
          data-testid="m4-tab-nodes"
          @click="activeTab = 'nodes'"
        >
          {{ t('professions.tabs.nodes') }}
        </button>
        <button
          type="button"
          class="pm-tab"
          :class="{ 'is-active': activeTab === 'market' }"
          data-testid="m4-tab-market"
          @click="activeTab = 'market'"
        >
          {{ t('professions.tabs.market') }}
        </button>
      </div>
      <div class="pm-badges">
        <span class="zero-pill">{{ t('professions.zeroStaminaBadge') }}</span>
        <span class="silver-pill">
          {{ t('equipment.silverLabel', { silver: Math.floor(equipment.silver) }) }}
        </span>
      </div>
    </header>

    <p v-if="statusKey" class="status-banner" data-testid="pm-status-banner">
      {{ t(statusKey) }}
    </p>

    <ProfessionCraftTab
      v-if="activeTab === 'profession'"
      :m4-snapshot="m4Snapshot"
      :equipment="equipment"
      :m4-now-ms="m4NowMs"
      @action="(cmd) => emit('action', cmd)"
      @open-heart-methods="emit('openHeartMethods')"
    />
    <ProfessionNodesTab
      v-else-if="activeTab === 'nodes'"
      :m4-snapshot="m4Snapshot"
      :m4-now-ms="m4NowMs"
      @action="(cmd) => emit('action', cmd)"
    />
    <ConsignmentMarketTab
      v-else
      :m4-snapshot="m4Snapshot"
      :equipment="equipment"
      :m4-now-ms="m4NowMs"
      @action="(cmd) => emit('action', cmd)"
    />
  </section>
</template>

<style scoped>
.pm-panel {
  color: #efe5cf;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pm-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.pm-tabs,
.pm-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.pm-tab {
  padding: 5px 10px;
  border: 1px solid #415147;
  border-radius: 4px;
  background: #1a231e;
  color: #e6dac3;
  font-size: 12px;
  cursor: pointer;
}
.pm-tab.is-active {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.zero-pill,
.silver-pill {
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid #485e4f;
  background: #121a15;
  font-size: 11px;
}
.zero-pill {
  border-color: #6b9664;
  color: #cde8c7;
}
.status-banner {
  margin: 0;
  padding: 6px 10px;
  border-radius: 5px;
  border: 1px solid #8a4e40;
  background: rgba(58, 28, 22, 0.9);
  color: #f6b5a5;
}
</style>
