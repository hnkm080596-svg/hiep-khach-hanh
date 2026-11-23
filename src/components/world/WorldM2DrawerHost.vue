<script setup lang="ts">
// Lazy-loaded M2 overlay drawer host bridging read-only projections and panel intents.
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BreakthroughGateEligibility } from '@/core/contracts/breakthrough'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { RealmId } from '@/core/foundation/realm'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import type { M7ActionCommand, M7ActionResult, M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'
import type { TransportConnectionMode } from '@/core/multiplayer/MultiplayerShardPort'
import { EQUIPMENT_SET_CATALOG } from '@/data/equipment/equipmentSetsCatalog'
import { WU_XING_GEM_CATALOG } from '@/data/equipment/gemsAndItemsCatalog'
import {
  COMBAT_HEART_METHODS,
  CULTIVATION_HEART_METHODS,
  PROFESSION_HEART_METHODS,
} from '@/data/heart-methods/heartMethodsCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import { ALL_TALENTS_BY_ID } from '@/data/talents/talentPoolCatalog'
import type { M2DrawerId } from '@/stores/worldHudStore'
import { collectAvailablePassives, type M2PanelAction } from './dispatchM2Action'
import { mergeSectHeartMethodCatalogs, type SectPanelAction } from './dispatchM3Action'

const HeartMethodPanel = defineAsyncComponent(
  () => import('@/components/progression/HeartMethodPanel.vue'),
)
const CharacterProgressionPanel = defineAsyncComponent(
  () => import('@/components/progression/CharacterProgressionPanel.vue'),
)
const EquipmentPanel = defineAsyncComponent(
  () => import('@/components/equipment/EquipmentPanel.vue'),
)
const MerchantPanel = defineAsyncComponent(
  () => import('@/components/equipment/MerchantPanel.vue'),
)
const NatalWeaponPanel = defineAsyncComponent(
  () => import('@/components/natal-weapon/NatalWeaponPanel.vue'),
)
const ProfessionMarketPanel = defineAsyncComponent(
  () => import('@/components/profession/ProfessionMarketPanel.vue'),
)
const JiangHuChroniclePanel = defineAsyncComponent(
  () => import('@/components/jianghu/JiangHuChroniclePanel.vue'),
)
const DungeonBestiaryPanel = defineAsyncComponent(
  () => import('@/components/dungeon/DungeonBestiaryPanel.vue'),
)
const JiangHuMultiplayerPanel = defineAsyncComponent(
  () => import('@/components/multiplayer/JiangHuMultiplayerPanel.vue'),
)
const SectPanel = defineAsyncComponent(() => import('@/components/sect/SectPanel.vue'))

interface Props {
  activeDrawer: M2DrawerId
  progression: ProgressionSlice
  equipment: EquipmentSlice
  breakthroughEligibility: BreakthroughGateEligibility
  equippedCombatKitId: string
  playerRealmId: RealmId
  playerSectId: string | null
  insightPool: number
  projectedCombatExp: number
  projectedProfessionExp: number
  offlineMaxHours: number
  professionCooldownDaysLeft: number
  baseStats: FiveBaseStats
  effectiveStatCap: number
  sectSnapshot?: SectUiSnapshot | null
  sectStatusKey?: string | null
  merchantPriceMultiplier?: number
  evaluateMerchantPrice?: (entryId: string, baseSilver: number) => number
  m4Snapshot?: M4UiSnapshot | null
  m4NowMs?: number
  m4StatusKey?: string | null
  currentZoneId?: string
  m5Snapshot?: M5UiSnapshot | null
  m5StatusKey?: string | null
  m6Snapshot?: M6UiSnapshot | null
  m6StatusKey?: string | null
  m7Snapshot?: M7UiSnapshot | null
  m7StatusKey?: string | null
  m7TransportMode?: TransportConnectionMode
  runM7Action?: (cmd: M7ActionCommand) => M7ActionResult
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'action', payload: M2PanelAction): void
  (e: 'sectAction', payload: SectPanelAction): void
  (e: 'm4Action', payload: M4ActionCommand): void
  (e: 'm5Action', payload: M5ActionCommand): void
  (e: 'm6Action', payload: M6ActionCommand): void
  (e: 'm7Action', payload: M7ActionCommand): void
  (e: 'openDrawer', drawerId: M2DrawerId): void
  (e: 'startBreakthrough', equipmentSuppressed: boolean): void
  (e: 'close'): void
}>()

const { t } = useI18n()

const mergedCatalogs = computed(() =>
  mergeSectHeartMethodCatalogs({
    baseCultivation: CULTIVATION_HEART_METHODS,
    baseCombat: COMBAT_HEART_METHODS,
    basePassives: collectAvailablePassives(
      props.progression,
      COMBAT_HEART_METHODS,
      PROFESSION_HEART_METHODS,
    ),
    sectSnapshot: props.sectSnapshot ?? null,
  }),
)
const talentDefs = computed(() => [...ALL_TALENTS_BY_ID.values()])

const drawerTitleKey = computed(() => {
  switch (props.activeDrawer) {
    case 'heart_methods':
      return 'hud.m2.heartMethods'
    case 'progression':
      return 'hud.m2.progression'
    case 'equipment':
      return 'hud.m2.equipment'
    case 'natal_weapon':
      return 'hud.m2.natalWeapon'
    case 'profession_market':
      return 'hud.m2.professionMarket'
    case 'jianghu_chronicle':
      return 'hud.m2.jianghuChronicle'
    case 'dungeon_bestiary':
      return 'hud.m2.dungeonBestiary'
    case 'multiplayer_hub':
      return 'hud.m2.multiplayerHub'
    case 'merchant':
      return 'hud.m2.merchant'
    case 'sect':
      return 'hud.m2.sect'
  }
})
</script>

<template>
  <div
    class="m2-drawer-backdrop"
    data-testid="m2-drawer-host"
    @click.self="emit('close')"
  >
    <div class="m2-drawer-card">
      <header class="m2-drawer-head">
        <h2>{{ t(drawerTitleKey) }}</h2>
        <button
          type="button"
          class="m2-close-btn"
          data-testid="btn-close-m2-drawer"
          @click="emit('close')"
        >
          {{ t('hud.m2.close') }}
        </button>
      </header>

      <div class="m2-drawer-body">
        <HeartMethodPanel
          v-if="activeDrawer === 'heart_methods'"
          :progression="progression"
          :equipped-combat-kit-id="equippedCombatKitId"
          :player-realm-id="playerRealmId"
          :player-sect-id="playerSectId"
          :insight-pool="insightPool"
          :projected-combat-exp="projectedCombatExp"
          :profession-exp="projectedProfessionExp"
          :offline-max-hours="offlineMaxHours"
          :cultivation-defs="mergedCatalogs.cultivationDefs"
          :combat-defs="mergedCatalogs.combatDefs"
          :profession-defs="PROFESSION_HEART_METHODS"
          :passive-defs="mergedCatalogs.passiveDefs"
          :profession-cooldown-days-left="professionCooldownDaysLeft"
          @equip-cultivation="(id) => emit('action', { kind: 'equip_cultivation', methodId: id })"
          @equip-combat="(id) => emit('action', { kind: 'equip_combat', kitId: id })"
          @upgrade-combat-level="emit('action', { kind: 'upgrade_combat_level' })"
          @upgrade-node="
            (slotKind, techniqueId, nodeId) =>
              emit('action', { kind: 'upgrade_node', slotKind, techniqueId, nodeId })
          "
          @respec-nodes="
            (slotKind, techniqueId) => emit('action', { kind: 'respec_nodes', slotKind, techniqueId })
          "
          @toggle-passive="(passiveId) => emit('action', { kind: 'toggle_passive', passiveId })"
          @equip-profession="(id) => emit('action', { kind: 'equip_profession', methodId: id })"
          @learn-profession="
            (id) => emit('m4Action', { kind: 'profession_learn_method', methodId: id })
          "
        />

        <CharacterProgressionPanel
          v-else-if="activeDrawer === 'progression'"
          :base-stats="baseStats"
          :effective-stat-cap="effectiveStatCap"
          :progression="progression"
          :breakthrough-eligibility="breakthroughEligibility"
          :talent-defs="talentDefs"
          @toggle-quan-the="(enabled) => emit('action', { kind: 'toggle_quan_the', enabled })"
          @advance-body-chapter="
            (chapter) => emit('action', { kind: 'advance_body_chapter', chapter })
          "
          @advance-hidden-trial="emit('action', { kind: 'advance_hidden_trial' })"
          @complete-training-game="
            (gameId) => emit('action', { kind: 'complete_training_game', gameId })
          "
          @roll-starter-talent="emit('action', { kind: 'roll_starter_talent' })"
          @choose-talent="(talentId) => emit('action', { kind: 'choose_talent', talentId })"
          @start-breakthrough="(suppressed) => emit('startBreakthrough', suppressed)"
        />

        <EquipmentPanel
          v-else-if="activeDrawer === 'equipment'"
          :equipment="equipment"
          :set-defs="EQUIPMENT_SET_CATALOG"
          :gem-defs="WU_XING_GEM_CATALOG"
          @enhance-slot="(slotId) => emit('action', { kind: 'enhance_slot', slotId })"
          @unequip-slot="(slotId) => emit('action', { kind: 'unequip_slot', slotId })"
          @equip-item="(instanceId) => emit('action', { kind: 'equip_item', instanceId })"
          @wash-item="(instanceId) => emit('action', { kind: 'wash_item', instanceId })"
          @refine-item="(instanceId) => emit('action', { kind: 'refine_item', instanceId })"
          @dissolve-item="(instanceId) => emit('action', { kind: 'dissolve_item', instanceId })"
          @socket-slot-gem="
            (slotId, gemId) => emit('action', { kind: 'socket_slot_gem', slotId, gemId })
          "
          @unsocket-slot-gem="(slotId) => emit('action', { kind: 'unsocket_slot_gem', slotId })"
        />

        <SectPanel
          v-else-if="activeDrawer === 'sect' && sectSnapshot"
          :sect-snapshot="sectSnapshot"
          :progression="progression"
          :status-message-key="sectStatusKey"
          @action="(payload) => emit('sectAction', payload)"
        />

        <NatalWeaponPanel
          v-else-if="activeDrawer === 'natal_weapon' && m4Snapshot"
          :m4-snapshot="m4Snapshot"
          :equipment="equipment"
          :player-realm-id="playerRealmId"
          :status-key="m4StatusKey"
          @action="(cmd) => emit('m4Action', cmd)"
        />

        <ProfessionMarketPanel
          v-else-if="activeDrawer === 'profession_market' && m4Snapshot"
          :m4-snapshot="m4Snapshot"
          :equipment="equipment"
          :m4-now-ms="m4NowMs ?? 0"
          :status-key="m4StatusKey"
          @action="(cmd) => emit('m4Action', cmd)"
          @open-heart-methods="emit('openDrawer', 'heart_methods')"
        />

        <JiangHuChroniclePanel
          v-else-if="activeDrawer === 'jianghu_chronicle' && m5Snapshot"
          :m5-snapshot="m5Snapshot"
          :current-zone-id="currentZoneId ?? ''"
          :player-realm-id="playerRealmId"
          :player-sect-id="playerSectId"
          :market-slot-bonus="m4Snapshot?.professionEconomy.bonusConsignmentSlots ?? 0"
          :now-ms="m4NowMs ?? 0"
          :status-key="m5StatusKey"
          @action="(cmd) => emit('m5Action', cmd)"
        />

        <DungeonBestiaryPanel
          v-else-if="activeDrawer === 'dungeon_bestiary' && m6Snapshot"
          :m6-snapshot="m6Snapshot"
          :player-realm-id="playerRealmId"
          :now-ms="m4NowMs ?? 0"
          :status-key="m6StatusKey"
          @action="(cmd) => emit('m6Action', cmd)"
        />

        <JiangHuMultiplayerPanel
          v-else-if="activeDrawer === 'multiplayer_hub' && m7Snapshot"
          :m7-snapshot="m7Snapshot"
          :transport-mode="m7TransportMode ?? 'local_authoritative'"
          :now-ms="m4NowMs ?? 0"
          :status-key="m7StatusKey"
          :run-action="runM7Action"
          @action="(cmd) => emit('m7Action', cmd)"
        />

        <MerchantPanel
          v-else-if="activeDrawer === 'merchant'"
          :entries="STARTER_MERCHANT_CATALOG"
          :silver="equipment.silver"
          :player-realm-id="playerRealmId"
          :current-zone-id="currentZoneId"
          :price-multiplier="merchantPriceMultiplier"
          :evaluate-price="evaluateMerchantPrice"
          @buy-entry="(entryId) => emit('action', { kind: 'buy_merchant_entry', entryId })"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.m2-drawer-backdrop {
  position: absolute;
  inset: 0;
  z-index: 24;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(8, 12, 10, 0.72);
  backdrop-filter: blur(2px);
}
.m2-drawer-card {
  width: min(920px, 94vw);
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  border: 1px solid #485b4e;
  border-radius: 8px;
  background: #131a16;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.65);
  overflow: hidden;
}
.m2-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid #2e3b33;
  background: #19221d;
}
.m2-drawer-head h2 {
  margin: 0;
  font-size: 15px;
  color: #ebd08c;
}
.m2-close-btn {
  padding: 4px 10px;
  border: 1px solid #4f6356;
  border-radius: 4px;
  background: #232f28;
  color: #efe5cf;
  cursor: pointer;
}
.m2-drawer-body {
  padding: 14px;
  overflow-y: auto;
}
</style>
