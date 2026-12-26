<script setup lang="ts">
// Registry-driven Paper/Huyen Kim overlay drawer host bridging Pinia/props projections to domain panels (Owner 19).
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import { useTooltip } from '@/composables/useTooltip'
import { buildV3EnemyResolvedStats } from '@/core/combat/EnemyStatsV3'
import { PIANXIANG_TO_LEGACY_ELEMENT } from '@/core/combat/weaponKeyBridge'
import type {
  CombatEquipmentSlotId,
  EquipmentSlice,
  EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { RealmId } from '@/core/foundation/realm'
import type { PrologueMilestoneId } from '@/core/quest/PrologueGuideSystem'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { M4ActionCommand, M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import type { M6ActionCommand, M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import type { SectExitFormationId, SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import type { WorldBossLiveStatus } from '@/components/dungeon/BestiaryBossTab.vue'
import { resolveRealmIdFromZoneTier } from '@/data/dungeons/wuxiaDungeonsCatalog'
import { getWorldSpawnsForZone, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { GOLDEN_WORLD_BOSS_LOCATORS } from '@/data/enemies/wave6WildernessSpawns'
import { PROFESSION_HEART_METHODS } from '@/data/heart-methods/heartMethodsCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import { type M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import { buildDrawerHelpTooltip } from '@/ui/panelHelpTooltips'
import type { M2PanelAction } from './dispatchM2Action'
import type { SectPanelAction } from './dispatchM3Action'
import type { HomesteadPanelAction } from './useWorldHomesteadController'
import { resolveWorldDrawerEntry } from './worldDrawerRegistry'

const props = defineProps<{
  activeDrawer: M2DrawerId
  progression?: ProgressionSlice | null
  equipment?: EquipmentSlice | null
  equippedCombatKitId?: string
  playerRealmId?: RealmId
  playerSectId?: string | null
  insightPool?: number
  projectedCombatExp?: number
  projectedProfessionExp?: number
  offlineMaxHours?: number
  professionCooldownDaysLeft?: number
  baseStats?: FiveBaseStats | null
  effectiveStatCap?: number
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
  activeArena?: DungeonArenaSnapshot | null
  activeSectExitTrial?: SectExitTrialSnapshot | null
  runV3Action?: (cmd: V3KernelAction) => unknown
  v3Contracts?: V3OwnerUiContractsBundle | null
  homesteadStatusKey?: string | null
}>()

const emit = defineEmits<{
  (e: 'action', payload: M2PanelAction): void
  (e: 'sectAction', payload: SectPanelAction): void
  (e: 'm4Action', payload: M4ActionCommand): void
  (e: 'm5Action', payload: M5ActionCommand): void
  (e: 'm6Action', payload: M6ActionCommand): void
  (e: 'enterDungeonArena', dungeonId: string): void
  (e: 'startSectExitTrial', formationId: SectExitFormationId): void
  (e: 'claimPrologueMilestone', stepId: PrologueMilestoneId): void
  (e: 'homesteadAction', payload: HomesteadPanelAction): void
  (e: 'v3Action', payload: V3KernelAction): void
  (e: 'openDrawer', drawerId: M2DrawerId): void
  (e: 'openMountMerchant'): void
  (e: 'guideZone', zoneId: string, npcId?: string | null): void
  (e: 'guideToWorldTarget', zoneId: string, pos: { readonly x: number; readonly y: number }): void
  (e: 'close'): void
}>()

const { t, te } = useI18n()
const { hideTooltip } = useTooltip()
const hudStore = getActivePinia() ? useWorldHudStore() : null

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const drawerEntry = computed(() => resolveWorldDrawerEntry(props.activeDrawer))
const activeDrawerHelpTooltip = computed(() => buildDrawerHelpTooltip(props.activeDrawer, tr))
const resolvedProgression = computed(() => props.progression ?? hudStore?.progression ?? null)
const resolvedEquipment = computed(() => props.equipment ?? hudStore?.equipment ?? null)
const resolvedCombatKitId = computed(() => props.equippedCombatKitId ?? hudStore?.equippedCombatKitId ?? '')
const resolvedRealmId = computed<RealmId>(() => props.playerRealmId ?? hudStore?.activeRealmId ?? 'postnatal')
const resolvedSectId = computed(() => (props.playerSectId !== undefined ? props.playerSectId : (hudStore?.activeSectId ?? null)))
const resolvedInsight = computed(() => props.insightPool ?? hudStore?.insightPool ?? 0)
const resolvedCombatExp = computed(() => props.projectedCombatExp ?? hudStore?.projectedCombatExp ?? 0)
const resolvedProfessionCooldown = computed(() => props.professionCooldownDaysLeft ?? hudStore?.professionCooldownDaysLeft ?? 0)
const resolvedBaseStats = computed(() => props.baseStats ?? hudStore?.baseStats ?? null)
const resolvedSectSnap = computed(() => (props.sectSnapshot !== undefined ? props.sectSnapshot : (hudStore?.sectSnapshot ?? null)))
const resolvedSectStatusKey = computed(() => (props.sectStatusKey !== undefined ? props.sectStatusKey : (hudStore?.sectStatusKey ?? null)))
const resolvedPriceMult = computed(() => props.merchantPriceMultiplier ?? hudStore?.merchantPriceMultiplier ?? 1)
const resolvedM4Snap = computed(() => (props.m4Snapshot !== undefined ? props.m4Snapshot : (hudStore?.m4Snapshot ?? null)))
const resolvedNowMs = computed(() => props.m4NowMs ?? hudStore?.m4NowMs ?? 0)
const resolvedM4StatusKey = computed(() => (props.m4StatusKey !== undefined ? props.m4StatusKey : (hudStore?.m4StatusKey ?? null)))
const resolvedZoneId = computed(() => props.currentZoneId ?? hudStore?.currentZoneId ?? '')
const resolvedM5Snap = computed(() => (props.m5Snapshot !== undefined ? props.m5Snapshot : (hudStore?.m5Snapshot ?? null)))
const resolvedM5StatusKey = computed(() => (props.m5StatusKey !== undefined ? props.m5StatusKey : (hudStore?.m5StatusKey ?? null)))
const resolvedM6Snap = computed(() => (props.m6Snapshot !== undefined ? props.m6Snapshot : (hudStore?.m6Snapshot ?? null)))
const resolvedM6StatusKey = computed(() => (props.m6StatusKey !== undefined ? props.m6StatusKey : (hudStore?.m6StatusKey ?? null)))
const resolvedActiveArena = computed(() => (props.activeArena !== undefined ? props.activeArena : (hudStore?.activeDungeonArena ?? null)))
const resolvedActiveSectExitTrial = computed(() =>
  props.activeSectExitTrial !== undefined ? props.activeSectExitTrial : (hudStore?.activeSectExitTrial ?? null),
)
const resolvedVisitedZoneIds = computed<readonly string[]>(() => {
  const visited = new Set<string>()
  if (resolvedZoneId.value) visited.add(resolvedZoneId.value)
  for (const id of hudStore?.unlockedZoneIds ?? []) visited.add(id)
  const unlockedRelays = new Set<string>(hudStore?.unlockedRelayStationIds ?? [])
  for (const zone of hudStore?.travelZones ?? []) {
    if (zone.relayStations.some((r) => unlockedRelays.has(r.id))) visited.add(zone.id)
  }
  return [...visited]
})
const resolvedEnemiesDefeatedCount = computed(() => hudStore?.enemyKillsTotal ?? 0)
const resolvedWorldBossStatuses = computed<readonly WorldBossLiveStatus[]>(() => {
  const bosses = resolvedM6Snap.value?.goldenWorldBosses ?? []
  const defeatedSpawns = hudStore?.defeatedSpawns ?? {}
  const liveByTpl = hudStore?.liveEnemyHpByTemplateId ?? {}
  const nowMs = resolvedNowMs.value
  return bosses.map((boss) => {
    const loc = GOLDEN_WORLD_BOSS_LOCATORS[boss.bossId]
    const zoneId = loc?.zoneId ?? boss.zoneId
    const spawnId = loc?.spawnId ?? `spawn_world_${boss.bossId}`
    const spawnSpec = getWorldSpawnsForZone(zoneId).find((s) => s.spawnId === spawnId)
    const tpl = WAVE1_ENEMY_TEMPLATES[boss.bossId]
    const v3MaxHp = buildV3EnemyResolvedStats({
      realmId: spawnSpec?.realmId ?? tpl?.realmId ?? resolveRealmIdFromZoneTier(boss.zoneTierIndex),
      tier: 'boss',
      zoneTierIndex: spawnSpec?.zoneTierIndex ?? boss.zoneTierIndex,
      zoneId,
      element: spawnSpec?.element ?? tpl?.element ?? PIANXIANG_TO_LEGACY_ELEMENT[boss.pianxiang],
      archetypeRole: tpl?.archetypeRole ?? 'world_boss',
      jx1Auras: tpl?.jx1Auras,
      hpBandFactor: tpl?.hpBandFactor,
      maxHpBonus: tpl?.maxHpBonus ?? 0,
      speedOverride: tpl?.speed,
    }).stats.maxHp
    const respawnAtMs = defeatedSpawns[spawnId] ?? 0
    const isRespawning = respawnAtMs > nowMs
    const respawnRemainingSec = isRespawning ? Math.max(1, Math.ceil((respawnAtMs - nowMs) / 1000)) : 0
    const live = liveByTpl[boss.bossId]
    const maxHp = live && live.maxHp > 0 ? live.maxHp : v3MaxHp
    return {
      bossId: boss.bossId,
      zoneId,
      position: loc?.position ?? { x: 2400, y: 1400 },
      status: isRespawning ? 'respawning' : 'alive',
      hp: isRespawning ? 0 : live && live.alive ? live.hp : maxHp,
      maxHp,
      respawnRemainingSec,
    }
  })
})
const resolvedDungeonsEnteredCount = computed(() => {
  const reward = resolvedM6Snap.value?.dungeonReward
  if (!reward) return 0
  let total = reward.activeDungeonId ? 1 : 0
  for (const count of Object.values(reward.dungeonClearCounts)) total += Math.max(0, Math.floor(count))
  return total
})
const resolvedV3Contracts = computed(() => (props.v3Contracts !== undefined ? props.v3Contracts : (hudStore?.v3Contracts ?? null)))
const resolvedOriginId = computed(() => hudStore?.playerOriginId ?? null)
const resolvedOnlineSessionActive = computed(() => Boolean(hudStore && hudStore.authMode !== 'guest' && hudStore.onlineUserId))
const resolvedOnlineUserId = computed(() => hudStore?.onlineUserId ?? null)
const resolvedOnlineWalletSilver = computed(() => hudStore?.onlineWalletSilver ?? null)
const resolvedOnlineLoading = computed(() => hudStore?.onlineMarketLoading ?? false)
const resolvedEquippedWeaponType = computed<WeaponMasteryKey>(() => {
  const eq = resolvedV3Contracts.value?.equipmentSectMarket.equipmentV3 as
    | { resolvedWeapon?: { weaponType?: WeaponMasteryKey } }
    | null
    | undefined
  return eq?.resolvedWeapon?.weaponType ?? 'quyen'
})

const lastV3Error = ref<string | null>(null)
const lastV3ErrorSeq = ref(0)

watch(
  () => props.activeDrawer,
  () => {
    lastV3Error.value = null
    hideTooltip()
  },
)
onDeactivated(() => {
  lastV3Error.value = null
  hideTooltip()
})
onBeforeUnmount(() => {
  hideTooltip()
})

function handleV3Action(cmd: V3KernelAction): void {
  const res = props.runV3Action?.(cmd) as { ok?: boolean; reason?: string } | undefined
  if (res && res.ok === false) {
    lastV3Error.value = typeof res.reason === 'string' ? res.reason : 'unknown_error'
    lastV3ErrorSeq.value += 1
  } else {
    lastV3Error.value = null
  }
  emit('v3Action', cmd)
  if (!props.runV3Action && cmd.kind === 'resource_pools_v3.convert_pool_pct') {
    const fromPool = cmd.fromPool
    const toPool = cmd.toPool
    if (
      (fromPool === 'activityEnergy' || fromPool === 'cultivationSpirit' || fromPool === 'combatStamina') &&
      (toPool === 'activityEnergy' || toPool === 'cultivationSpirit' || toPool === 'combatStamina')
    ) {
      emit('homesteadAction', { kind: 'convert_pool', fromPool, toPool, requestedOutPct: cmd.requestedOutPct })
    }
  }
}
</script>

<template>
  <div class="m2-drawer-backdrop" data-testid="m2-drawer-host" @click.self="emit('close')">
    <section
      v-if="activeDrawer === 'sect'"
      class="m2-drawer-card m2-drawer-card--obsidian"
      :data-owner="drawerEntry.ownerId"
      role="dialog"
      :aria-label="t(drawerEntry.titleKey)"
    >
      <span class="obsidian-inner-border" aria-hidden="true" />
      <svg class="obsidian-corner is-tl" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M2 36V7L7 2H36M7 29V9L9 7H29M13 22V13H22M13 17H17V13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.45"
          stroke-linecap="square"
        />
        <rect x="4.5" y="4.5" width="3" height="3" fill="currentColor" />
      </svg>
      <svg class="obsidian-corner is-tr" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M38 36V7L33 2H4M33 29V9L31 7H11M27 22V13H18M27 17H23V13"
          fill="none"
          stroke="currentColor"
          stroke-width="1.45"
          stroke-linecap="square"
        />
        <rect x="32.5" y="4.5" width="3" height="3" fill="currentColor" />
      </svg>
      <svg class="obsidian-corner is-bl" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M2 4V33L7 38H36M7 11V31L9 33H29M13 18V27H22M13 23H17V27"
          fill="none"
          stroke="currentColor"
          stroke-width="1.45"
          stroke-linecap="square"
        />
        <rect x="4.5" y="32.5" width="3" height="3" fill="currentColor" />
      </svg>
      <svg class="obsidian-corner is-br" viewBox="0 0 40 40" aria-hidden="true">
        <path
          d="M38 4V33L33 38H4M33 11V31L31 33H11M27 18V27H18M27 23H23V27"
          fill="none"
          stroke="currentColor"
          stroke-width="1.45"
          stroke-linecap="square"
        />
        <rect x="32.5" y="32.5" width="3" height="3" fill="currentColor" />
      </svg>

      <div class="m2-drawer-body m2-drawer-body--obsidian">
        <KeepAlive :max="2">
          <component
            :is="drawerEntry.component"
            v-if="resolvedSectSnap && resolvedProgression"
            :sect-snapshot="resolvedSectSnap"
            :progression="resolvedProgression"
            :current-zone-id="resolvedZoneId"
            :guided-zone-id="hudStore?.guidedZoneId ?? null"
            :status-message-key="resolvedSectStatusKey"
            :now-ms="resolvedNowMs"
            :v3-contracts="resolvedV3Contracts"
            :active-sect-exit-trial="resolvedActiveSectExitTrial"
            :help-tooltip="activeDrawerHelpTooltip"
            :closable="true"
            @action="(payload: SectPanelAction) => emit('sectAction', payload)"
            @start-sect-exit-trial="(formationId: SectExitFormationId) => emit('startSectExitTrial', formationId)"
            @guide-zone="(zoneId: string, npcId?: string | null) => emit('guideZone', zoneId, npcId)"
            @close="emit('close')"
          />
        </KeepAlive>
      </div>
    </section>

    <WuxiaPanel
      v-else
      variant="paper"
      class="m2-drawer-card"
      :data-owner="drawerEntry.ownerId"
      :help-tooltip="activeDrawerHelpTooltip"
      help-test-id="m2-drawer-help-btn"
    >
      <template #header>
        <div class="m2-drawer-title-group">
          <h1 class="wx-panel__title m2-drawer-title">{{ t(drawerEntry.titleKey) }}</h1>
        </div>
      </template>

      <div class="m2-drawer-body">
        <KeepAlive :max="6">
          <component
            :is="drawerEntry.component" v-if="activeDrawer === 'heart_methods' && resolvedProgression"
          :progression="resolvedProgression" :player-realm-id="resolvedRealmId" :player-sect-id="resolvedSectId"
          :v3-contracts="resolvedV3Contracts" :v3-action-error="lastV3Error" :v3-action-error-seq="lastV3ErrorSeq"
          @v3-action="handleV3Action" @toggle-chu-thien="emit('homesteadAction', { kind: 'toggle_chu_thien' })"
        />
        <component
          :is="drawerEntry.component"
          v-else-if="activeDrawer === 'progression' && resolvedProgression && resolvedBaseStats"
          :base-stats="resolvedBaseStats" :progression="resolvedProgression"
          :v3-contracts="resolvedV3Contracts"
          :player-name="hudStore?.playerDisplayName ?? ''" :player-realm-id="resolvedRealmId" :player-sect-id="resolvedSectId"
          :equipped-title-id="hudStore?.m5Snapshot?.wuxiaContent.equippedTitleId ?? null"
          :equipped-weapon-type="resolvedEquippedWeaponType" :insight-pool="resolvedInsight" :equipped-combat-kit-id="resolvedCombatKitId"
          @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'body' && resolvedProgression"
          :progression="resolvedProgression" :player-realm-id="resolvedRealmId" :insight-pool="resolvedInsight"
          :combat-exp-pool="resolvedCombatExp" :v3-contracts="resolvedV3Contracts" :v3-action-error="lastV3Error" :v3-action-error-seq="lastV3ErrorSeq" @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'realm' && resolvedProgression"
          :progression="resolvedProgression" :player-realm-id="resolvedRealmId"
          :player-sect-id="resolvedSectId" :insight-pool="resolvedInsight" :v3-contracts="resolvedV3Contracts"
          @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'martial_arts' && resolvedProgression"
          :progression="resolvedProgression" :equipped-combat-kit-id="resolvedCombatKitId"
          :v3-contracts="resolvedV3Contracts" :v3-action-error="lastV3Error" :v3-action-error-seq="lastV3ErrorSeq" @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'equipment' && resolvedEquipment"
          :equipment="resolvedEquipment"
          :player-realm-id="resolvedRealmId" :v3-contracts="resolvedV3Contracts"
          :v3-action-error="lastV3Error" :v3-action-error-seq="lastV3ErrorSeq"
          @unequip-slot="(slotId: EquipmentSlotId) => emit('action', { kind: 'unequip_slot', slotId })"
          @equip-item="(instanceId: string) => emit('action', { kind: 'equip_item', instanceId })"
          @toggle-item-lock="(instanceId: string) => emit('action', { kind: 'toggle_equipment_item_lock', instanceId })"
          @switch-equipment-page="(pageIndex: number) => emit('action', { kind: 'switch_equipment_page', pageIndex })"
          @unlock-equipment-page="emit('action', { kind: 'unlock_equipment_page' })"
          @unlock-bag-page="emit('action', { kind: 'unlock_bag_page' })"
          @unlock-bag-slot="emit('action', { kind: 'unlock_bag_slot' })"
          @unlock-storage-page="emit('action', { kind: 'unlock_storage_page' })"
          @unlock-storage-slot="emit('action', { kind: 'unlock_storage_slot' })"
          @open-mount-merchant="emit('openMountMerchant')"
          @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'cong_tuong_forge' && resolvedEquipment"
          :equipment="resolvedEquipment" :current-zone-id="resolvedZoneId" :v3-contracts="resolvedV3Contracts" :v3-action-error="lastV3Error" :v3-action-error-seq="lastV3ErrorSeq"
          @enhance-slot="(slotId: EquipmentSlotId) => emit('action', { kind: 'enhance_slot', slotId })"
          @toggle-item-lock="(instanceId: string) => emit('action', { kind: 'toggle_equipment_item_lock', instanceId })"
          @wash-item="(instanceId: string, opts?: { lockedIndices?: readonly number[]; commitImmediately?: boolean }) => emit('action', { kind: 'wash_item', instanceId, ...opts })"
          @commit-forge-preview="(instanceId?: string) => emit('action', { kind: 'commit_forge_preview', instanceId })"
          @discard-forge-preview="emit('action', { kind: 'discard_forge_preview' })"
          @refine-item="(instanceId: string) => emit('action', { kind: 'refine_item', instanceId })"
          @dissolve-item="(instanceId: string) => emit('action', { kind: 'dissolve_item', instanceId })"
          @forge-equipment="(payload: { blueprintId: string; slotId?: CombatEquipmentSlotId; weaponType?: WeaponQualificationKey; mineralId?: string; minigameGrade?: 'pass' | 'good' | 'perfect' }) => emit('action', { kind: 'forge_equipment', ...payload })"
          @v3-action="handleV3Action"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'jianghu_chronicle' && resolvedM5Snap"
          :m5-snapshot="resolvedM5Snap" :current-zone-id="resolvedZoneId" :player-realm-id="resolvedRealmId"
          :start-in-sect-quests="hudStore?.sectQuestDrawerRequested ?? false"
          :player-sect-id="resolvedSectId" :market-slot-bonus="resolvedM4Snap?.professionEconomy.bonusConsignmentSlots ?? 0"
          :now-ms="resolvedNowMs" :status-key="resolvedM5StatusKey" :v3-contracts="resolvedV3Contracts"
          :visited-zone-ids="resolvedVisitedZoneIds" :dungeons-entered-count="resolvedDungeonsEnteredCount"
          :enemies-defeated-count="resolvedEnemiesDefeatedCount"
          @action="(cmd: M5ActionCommand) => emit('m5Action', cmd)"
          @guide-to-world-target="(zoneId: string, point: { x: number; y: number }) => emit('guideToWorldTarget', zoneId, point)"
          @open-panel="(panel: 'heart_methods' | 'dungeon_bestiary' | 'sect') => hudStore?.setActiveM2Drawer(panel)"
          @guide-zone="(zone: string) => { hudStore?.setActiveM2Drawer(null); emit('guideZone', zone) }"
          @claim-prologue-step="(payload: { stepId: PrologueMilestoneId; rewards: WuxiaRewardBundle }) => emit('claimPrologueMilestone', payload.stepId)"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'dungeon_bestiary' && resolvedM6Snap"
          :m6-snapshot="resolvedM6Snap" :player-realm-id="resolvedRealmId" :now-ms="resolvedNowMs" :status-key="resolvedM6StatusKey"
          :v3-contracts="resolvedV3Contracts" :arena-snapshot="resolvedActiveArena" :world-boss-statuses="resolvedWorldBossStatuses"
          :requested-tab="hudStore?.dungeonDrawerRequestedTab ?? null" :requested-tab-seq="hudStore?.dungeonDrawerTabSeq ?? 0"
          @action="(cmd: M6ActionCommand) => emit('m6Action', cmd)" @v3-action="handleV3Action"
          @enter-dungeon-arena="(dungeonId: string) => emit('enterDungeonArena', dungeonId)"
          @guide-to-world-target="(zoneId: string, pos: { x: number; y: number }) => emit('guideToWorldTarget', zoneId, pos)"
        />
        <component
          :is="drawerEntry.component" v-else-if="activeDrawer === 'merchant' && resolvedEquipment"
          :entries="STARTER_MERCHANT_CATALOG" :silver="resolvedEquipment.silver" :player-realm-id="resolvedRealmId"
          :current-zone-id="resolvedZoneId" :price-multiplier="resolvedPriceMult" :origin-id="resolvedOriginId" :evaluate-price="evaluateMerchantPrice"
          :m4-snapshot="resolvedM4Snap" :equipment="resolvedEquipment" :m4-now-ms="resolvedNowMs" :m4-status-key="resolvedM4StatusKey"
          :progression="resolvedProgression" :profession-defs="PROFESSION_HEART_METHODS"
          :profession-cooldown-days-left="resolvedProfessionCooldown" :v3-contracts="resolvedV3Contracts"
          :online-session-active="resolvedOnlineSessionActive" :online-user-id="resolvedOnlineUserId"
          :online-wallet-silver="resolvedOnlineWalletSilver" :online-loading="resolvedOnlineLoading"
          @buy-entry="(entryId: string) => emit('action', { kind: 'buy_merchant_entry', entryId })"
          @upgrade-mount="emit('action', { kind: 'upgrade_mount' })"
          @select-mount="(mountId: string) => emit('action', { kind: 'select_mount', mountId })"
          @m4-action="(cmd: M4ActionCommand) => emit('m4Action', cmd)"
          @guide-zone="(zoneId: string) => emit('guideZone', zoneId)"
          @v3-action="handleV3Action"
        />
        </KeepAlive>
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.m2-drawer-backdrop {
  position: absolute;
  inset: 0;
  z-index: 23;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: var(--wx-modal-backdrop-bg, radial-gradient(ellipse at center, rgba(10, 12, 10, 0.14) 0%, rgba(8, 10, 9, 0.44) 100%));
  pointer-events: auto;
}
.m2-drawer-card {
  width: min(1065px, calc(100% - 16px));
  height: min(608px, calc(100% - 16px));
  max-height: 100%;
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.56);
}
.m2-drawer-card:has(.wx-mg-backdrop) {
  visibility: hidden;
  pointer-events: none;
}
.m2-drawer-card--obsidian {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 10px 12px 10px;
  border-radius: 5px;
  border: 1.5px solid #cf9e42;
  background:
    radial-gradient(ellipse 68% 36% at 50% 0%, rgba(164, 118, 42, 0.16) 0%, rgba(14, 17, 20, 0) 70%),
    linear-gradient(180deg, #111519 0%, #090c0f 100%);
  color: #f4e6c4;
  overflow: hidden;
  box-shadow:
    inset 0 0 32px rgba(0, 0, 0, 0.72),
    0 24px 60px rgba(0, 0, 0, 0.76);
}
.obsidian-inner-border {
  position: absolute;
  inset: 4px;
  border: 1px solid rgba(215, 158, 52, 0.42);
  border-radius: 3px;
  pointer-events: none;
  z-index: 1;
}
.obsidian-corner {
  position: absolute;
  width: 34px;
  height: 34px;
  color: #e4b65a;
  pointer-events: none;
  z-index: 2;
}
.obsidian-corner.is-tl { top: 2px; left: 2px; }
.obsidian-corner.is-tr { top: 2px; right: 2px; }
.obsidian-corner.is-bl { bottom: 2px; left: 2px; }
.obsidian-corner.is-br { bottom: 2px; right: 2px; }

.m2-drawer-title-group {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding-left: 6px;
}
.m2-drawer-title {
  margin: 0;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-weight: 400;
  font-size: 46px;
  line-height: 49px;
  color: #302519;
}
.m2-drawer-body {
  flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
  padding: 2px 2px 0 0; font-family: var(--hk-font-ui); color: #302519;
}
.m2-drawer-body--obsidian {
  position: relative;
  z-index: 2;
  padding: 0;
  color: #f4e6c4;
}

@media (max-width: 960px) {
  .m2-drawer-card {
    height: min(94vh, calc(100% - 12px));
  }
  .m2-drawer-body {
    overflow-y: auto;
    overflow-x: hidden;
    -webkit-overflow-scrolling: touch;
  }
}
</style>
