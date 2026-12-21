<script setup lang="ts">
// Redesigned M6 Dungeon & Bestiary Drawer forwarding live 3D arena launch and world Guiding Wind [F].
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { RealmId } from '@/core/foundation/realm'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import BestiaryBossTab, {
  type WorldAssassinLiveStatus,
  type WorldBossLiveStatus,
  type WorldGuidePosition,
} from './BestiaryBossTab.vue'
import DungeonRunTab from './DungeonRunTab.vue'
import RewardOffersTab from './RewardOffersTab.vue'

interface Props {
  m6Snapshot: M6UiSnapshot
  playerRealmId: RealmId
  nowMs: number
  statusKey?: string | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  arenaSnapshot?: DungeonArenaSnapshot | null
  worldBossStatuses?: readonly WorldBossLiveStatus[]
  activeAssassinLiveStatus?: WorldAssassinLiveStatus | null
  requestedTab?: 'dungeons' | 'bestiary' | 'offers' | null
  requestedTabSeq?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', cmd: M6ActionCommand): void
  (e: 'v3Action', cmd: V3KernelAction): void
  (e: 'enterDungeonArena', dungeonId: string): void
  (e: 'guideToWorldTarget', zoneId: string, position: WorldGuidePosition): void
}>()
const { t, te } = useI18n()

const activeTab = ref<'dungeons' | 'bestiary' | 'offers'>('dungeons')

watch(
  () => [props.requestedTab, props.requestedTabSeq] as const,
  ([tab, seq]) => {
    if (tab && (seq ?? 0) > 0) {
      activeTab.value = tab
    }
  },
  { immediate: true },
)

function tr(key: string): string {
  return te(key) ? t(key) : key
}

const pools = computed(() => props.v3Contracts?.hudHeaderAndPools.pools ?? null)
const rawStaminaCur = computed(() =>
  pools.value && typeof pools.value.combatStamina === 'number'
    ? pools.value.combatStamina
    : props.m6Snapshot.staminaCurrent,
)
const displayStaminaCur = computed(() => Math.floor(rawStaminaCur.value + 1e-6))
const displayStaminaMax = computed(() =>
  pools.value && typeof pools.value.combatStaminaMax === 'number'
    ? Math.floor(pools.value.combatStaminaMax)
    : Math.floor(props.m6Snapshot.staminaMax),
)
const staminaPct = computed(() => {
  const max = Math.max(1, displayStaminaMax.value)
  return Math.min(100, Math.max(0, Math.round((displayStaminaCur.value / max) * 100)))
})
const pendingOfferCount = computed(() => props.m6Snapshot.dungeonReward.pendingOffers.length)

watchSystemNotification(() => (props.statusKey ? tr(props.statusKey) : null), 'info', 'm6')
</script>

<template>
  <section class="dungeon-panel" data-testid="dungeon-bestiary-panel">
    <header class="dg-header">
      <div class="dg-nav-row">
        <nav class="subtab-bar" role="tablist">
          <WuxiaTabButton
            :selected="activeTab === 'dungeons'"
            data-testid="m6-tab-dungeons"
            @click="activeTab = 'dungeons'"
          >
            {{ t('dungeon.tabs.dungeons') }}
          </WuxiaTabButton>
          <WuxiaTabButton
            :selected="activeTab === 'bestiary'"
            data-testid="m6-tab-bestiary"
            @click="activeTab = 'bestiary'"
          >
            {{ t('dungeon.tabs.bestiary') }}
          </WuxiaTabButton>
          <WuxiaTabButton
            :selected="activeTab === 'offers'"
            data-testid="m6-tab-offers"
            @click="activeTab = 'offers'"
          >
            <span>{{ t('offers.shortTabLabel') }}</span>
            <span v-if="pendingOfferCount > 0" class="offer-badge">
              {{ pendingOfferCount > 9 ? '9+' : pendingOfferCount }}
            </span>
          </WuxiaTabButton>
        </nav>

        <div class="stamina-pill" :title="t('dungeon.poolRefillHint')" data-testid="dungeon-stamina-bar">
          <strong class="stamina-label">
            {{ t('dungeon.staminaShort', { cur: displayStaminaCur, max: displayStaminaMax }) }}
          </strong>
          <div class="stamina-track" aria-hidden="true">
            <span class="stamina-fill" :style="{ width: `${staminaPct}%` }" />
          </div>
        </div>
      </div>
    </header>

    <DungeonRunTab
      v-if="activeTab === 'dungeons'"
      :m6-snapshot="m6Snapshot"
      :player-realm-id="playerRealmId"
      :arena-snapshot="arenaSnapshot"
      @action="(cmd) => emit('action', cmd)"
      @enter-dungeon-arena="(dungeonId) => emit('enterDungeonArena', dungeonId)"
      @open-offers="activeTab = 'offers'"
    />

    <BestiaryBossTab
      v-else-if="activeTab === 'bestiary'"
      :m6-snapshot="m6Snapshot"
      :world-boss-statuses="worldBossStatuses"
      :active-assassin-live-status="activeAssassinLiveStatus"
      @action="(cmd) => emit('action', cmd)"
      @guide-to-world-target="(zoneId, pos) => emit('guideToWorldTarget', zoneId, pos)"
    />

    <RewardOffersTab
      v-else
      :m6-snapshot="m6Snapshot"
      :stamina-current="rawStaminaCur"
      :now-ms="nowMs"
      @action="(cmd) => emit('action', cmd)"
    />
  </section>
</template>

<style scoped>
.dungeon-panel { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; -ms-overflow-style: none; display: flex; flex-direction: column; gap: 8px; }
.dungeon-panel > * { flex-shrink: 0; }
.dungeon-panel::-webkit-scrollbar { display: none; }
.dg-header { display: flex; flex-direction: column; gap: 6px; padding-bottom: 6px; border-bottom: 1px solid rgba(178, 138, 67, 0.45); }
.dg-nav-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
.subtab-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
.offer-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 17px; height: 17px; margin-left: 6px; padding: 0 4px; border-radius: 999px; border: 1px solid #f7dc96; background: #b53528; color: #fff6e0; font-size: 10px; font-weight: 800; line-height: 1; }
.stamina-pill { display: inline-flex; align-items: center; gap: 9px; padding: 5px 12px; border-radius: 999px; border: 1px solid rgba(178, 138, 67, 0.65); background: rgba(20, 26, 21, 0.94); color: #f6e7c4; }
.stamina-label { font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.stamina-track { width: 96px; height: 6px; border-radius: 999px; background: rgba(255, 255, 255, 0.12); overflow: hidden; }
.stamina-fill { display: block; height: 100%; background: linear-gradient(90deg, #3fa68b, #e8c35a); }
</style>
