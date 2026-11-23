<script setup lang="ts">
// M6 Dungeon & Bestiary Drawer hosting ClaimResourcePool (24h refill) header,
// 0-gear-drop indicator, and 3 sub-tabs (Dungeons, Bestiary & Bosses, Pending Reward Offers).
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RealmId } from '@/core/foundation/realm'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import BestiaryBossTab from './BestiaryBossTab.vue'
import DungeonRunTab from './DungeonRunTab.vue'
import RewardOffersTab from './RewardOffersTab.vue'

interface Props {
  m6Snapshot: M6UiSnapshot
  playerRealmId: RealmId
  nowMs: number
  statusKey?: string | null
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M6ActionCommand): void }>()
const { t } = useI18n()

const activeTab = ref<'dungeons' | 'bestiary' | 'offers'>('dungeons')

const staminaPct = computed(() => {
  const max = Math.max(1, props.m6Snapshot.staminaMax)
  return Math.min(100, Math.max(0, Math.round((props.m6Snapshot.staminaCurrent / max) * 100)))
})
</script>

<template>
  <section class="dungeon-panel" data-testid="dungeon-bestiary-panel">
    <header class="pool-card">
      <div class="row-between">
        <div>
          <strong>
            {{
              t('dungeon.poolHeader', {
                cur: Math.floor(m6Snapshot.staminaCurrent),
                max: Math.floor(m6Snapshot.staminaMax),
              })
            }}
          </strong>
          <p class="hint">{{ t('dungeon.poolRefillHint') }}</p>
        </div>
        <span class="badge-zero" data-testid="badge-m6-zero-equipment">
          {{ t('dungeon.zeroGearNote') }}
        </span>
      </div>
      <div class="bar-track">
        <div class="bar-fill" :style="{ width: `${staminaPct}%` }"></div>
      </div>
    </header>

    <nav class="subtab-bar">
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'dungeons' }"
        data-testid="m6-tab-dungeons"
        @click="activeTab = 'dungeons'"
      >
        {{ t('dungeon.tabs.dungeons') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'bestiary' }"
        data-testid="m6-tab-bestiary"
        @click="activeTab = 'bestiary'"
      >
        {{ t('dungeon.tabs.bestiary') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'offers' }"
        data-testid="m6-tab-offers"
        @click="activeTab = 'offers'"
      >
        {{ t('dungeon.tabs.offers', { count: m6Snapshot.dungeonReward.pendingOffers.length }) }}
      </button>
    </nav>

    <p v-if="statusKey" class="status-banner" data-testid="m6-status-banner">
      {{ t(statusKey) }}
    </p>

    <DungeonRunTab
      v-if="activeTab === 'dungeons'"
      :m6-snapshot="m6Snapshot"
      :player-realm-id="playerRealmId"
      @action="(cmd) => emit('action', cmd)"
    />

    <BestiaryBossTab
      v-else-if="activeTab === 'bestiary'"
      :m6-snapshot="m6Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />

    <RewardOffersTab
      v-else
      :m6-snapshot="m6Snapshot"
      :now-ms="nowMs"
      @action="(cmd) => emit('action', cmd)"
    />
  </section>
</template>

<style scoped>
.dungeon-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pool-card {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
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
.badge-zero {
  padding: 2px 6px;
  border: 1px solid #6a562d;
  border-radius: 4px;
  background: #131a16;
  color: #edd082;
  font-size: 10px;
}
.bar-track {
  height: 7px;
  border-radius: 999px;
  background: #0e1411;
  overflow: hidden;
  border: 1px solid #2b3830;
}
.bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #49916b, #87d6a7);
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
