<script setup lang="ts">
// M5 JiangHu Chronicle drawer hosting Quests, Achievements/Titles, and Cosmetic Wardrobe.
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RealmId } from '@/core/foundation/realm'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import AchievementTitleTab from './AchievementTitleTab.vue'
import OutfitWardrobeTab from './OutfitWardrobeTab.vue'
import QuestJournalTab from './QuestJournalTab.vue'

interface Props {
  m5Snapshot: M5UiSnapshot
  currentZoneId: string
  playerRealmId: RealmId
  playerSectId: string | null
  marketSlotBonus: number
  nowMs: number
  statusKey?: string | null
}

defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t } = useI18n()

const activeTab = ref<'quests' | 'achievements' | 'wardrobe'>('quests')
</script>

<template>
  <section class="jianghu-panel" data-testid="jianghu-chronicle-panel">
    <nav class="subtab-bar">
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'quests' }"
        data-testid="m5-tab-quests"
        @click="activeTab = 'quests'"
      >
        {{ t('jianghu.tabs.quests') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'achievements' }"
        data-testid="m5-tab-achievements"
        @click="activeTab = 'achievements'"
      >
        {{ t('jianghu.tabs.achievements') }}
      </button>
      <button
        type="button"
        class="subtab-btn"
        :class="{ 'is-active': activeTab === 'wardrobe' }"
        data-testid="m5-tab-wardrobe"
        @click="activeTab = 'wardrobe'"
      >
        {{ t('jianghu.tabs.wardrobe') }}
      </button>
    </nav>

    <p v-if="statusKey" class="status-banner" data-testid="m5-status-banner">
      {{ t(statusKey) }}
    </p>

    <QuestJournalTab
      v-if="activeTab === 'quests'"
      :m5-snapshot="m5Snapshot"
      :current-zone-id="currentZoneId"
      :player-realm-id="playerRealmId"
      :player-sect-id="playerSectId"
      :now-ms="nowMs"
      @action="(cmd) => emit('action', cmd)"
    />

    <AchievementTitleTab
      v-else-if="activeTab === 'achievements'"
      :m5-snapshot="m5Snapshot"
      :market-slot-bonus="marketSlotBonus"
      @action="(cmd) => emit('action', cmd)"
    />

    <OutfitWardrobeTab
      v-else
      :m5-snapshot="m5Snapshot"
      @action="(cmd) => emit('action', cmd)"
    />
  </section>
</template>

<style scoped>
.jianghu-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.subtab-bar {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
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
