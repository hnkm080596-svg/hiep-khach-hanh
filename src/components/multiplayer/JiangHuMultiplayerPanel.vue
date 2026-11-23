<script setup lang="ts">
// M7 Inter-Tier Multiplayer Hub hosting Zone Shard Selection, Wuxia Peer Inspect Cards,
// World Chat, 1v1 Non-Lethal Duel (1 HP floor), 3-Player Co-op, Manual Convoy, and Wanted Level A.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  TOWN_SHARD_MAX_CAPACITY,
  TOWN_SHARD_MIN_CAPACITY,
  WILDERNESS_SHARD_MAX_CAPACITY,
  WILDERNESS_SHARD_MIN_CAPACITY,
} from '@/core/contracts/multiplayer'
import type { TransportConnectionMode } from '@/core/multiplayer/MultiplayerShardPort'
import type { M7ActionCommand, M7ActionResult, M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'
import ConvoyBountyTab from './ConvoyBountyTab.vue'
import DuelCoopTab from './DuelCoopTab.vue'
import ShardPeerInspectTab from './ShardPeerInspectTab.vue'

interface Props {
  m7Snapshot: M7UiSnapshot
  transportMode: TransportConnectionMode
  nowMs: number
  statusKey?: string | null
  runAction?: (cmd: M7ActionCommand) => M7ActionResult
}

defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M7ActionCommand): void }>()
const { t } = useI18n()

const activeTab = ref<'shard' | 'duel_coop' | 'convoy_pvp'>('shard')

const capacityLabel = computed(() =>
  t('multiplayer.capacitySummary', {
    townMin: TOWN_SHARD_MIN_CAPACITY,
    townMax: TOWN_SHARD_MAX_CAPACITY,
    wildMin: WILDERNESS_SHARD_MIN_CAPACITY,
    wildMax: WILDERNESS_SHARD_MAX_CAPACITY,
  }),
)
</script>

<template>
  <section class="multiplayer-panel" data-testid="multiplayer-hub-panel">
    <header class="hub-card">
      <div class="row-between">
        <div>
          <strong>{{ t('multiplayer.headerTitle') }}</strong>
          <p class="hint">{{ capacityLabel }}</p>
        </div>
        <span class="mode-pill" data-testid="badge-transport-mode">
          {{ t(`multiplayer.transportModes.${transportMode}`) }}
        </span>
      </div>
    </header>

    <nav class="subtab-bar">
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'shard' }"
        data-testid="m7-tab-shard"
        @click="activeTab = 'shard'"
      >
        {{ t('multiplayer.tabs.shard') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'duel_coop' }"
        data-testid="m7-tab-duel-coop"
        @click="activeTab = 'duel_coop'"
      >
        {{ t('multiplayer.tabs.duelCoop') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'convoy_pvp' }"
        data-testid="m7-tab-convoy-pvp"
        @click="activeTab = 'convoy_pvp'"
      >
        {{ t('multiplayer.tabs.convoyPvp') }}
      </button>
    </nav>

    <p v-if="statusKey" class="status-banner" data-testid="m7-status-banner">
      {{ t(statusKey) }}
    </p>

    <ShardPeerInspectTab
      v-if="activeTab === 'shard'"
      :m7-snapshot="m7Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />

    <DuelCoopTab
      v-else-if="activeTab === 'duel_coop'"
      :m7-snapshot="m7Snapshot"
      :now-ms="nowMs"
      :run-action="runAction"
      @action="(cmd) => emit('action', cmd)"
    />

    <ConvoyBountyTab
      v-else
      :m7-snapshot="m7Snapshot"
      :now-ms="nowMs"
      :run-action="runAction"
      @action="(cmd) => emit('action', cmd)"
    />
  </section>
</template>

<style scoped>
.multiplayer-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.hub-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
}
.row-between,
.subtab-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.subtab-bar {
  justify-content: flex-start;
}
.hint {
  margin: 2px 0 0;
  font-size: 11px;
  color: #b7cabd;
}
.mode-pill {
  padding: 2px 7px;
  border: 1px solid #537c5b;
  border-radius: 4px;
  background: #131a16;
  color: #9ae0a8;
  font-size: 10px;
}
.subtab-btn {
  padding: 5px 12px;
  border: 1px solid #485e4f;
  border-radius: 5px;
  background: #1a241e;
  color: #e6dac2;
  font-size: 12px;
  cursor: pointer;
}
.subtab-btn.is-active {
  border-color: #d6b262;
  background: #2f2616;
  color: #f4d68c;
}
.status-banner {
  margin: 0;
  padding: 7px 10px;
  border: 1px solid #8c523b;
  border-radius: 5px;
  background: #2b1914;
  color: #f2b7a0;
  font-size: 12px;
}
</style>
