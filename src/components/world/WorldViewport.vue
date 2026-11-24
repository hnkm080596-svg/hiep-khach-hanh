<script setup lang="ts">
// Thin Vue shell composing PhaserHost, SessionCoordinator boot/restore, and read-only HUD panels.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CombatCommand, SkillSlotId } from '@/core/contracts/combat'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import { STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'
import { mountPhaserHost, type MountedPhaserHost, type Ws3dEnvironmentMode } from '@/game/PhaserHost'
import { LocalSaveRepository } from '@/services/save/LocalSaveRepository'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatVitalsHud from './CombatVitalsHud.vue'
import CombatDefeatReportCard from './CombatDefeatReportCard.vue'
import Hd2dEnvironmentPills from './Hd2dEnvironmentPills.vue'
import OfflineReportModal from './OfflineReportModal.vue'
import ProgressionBottleneckCard from './ProgressionBottleneckCard.vue'
import SkillBarHud from './SkillBarHud.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldM2Toolbar from './WorldM2Toolbar.vue'
import { createWorldViewportControllers } from './createWorldViewportControllers'
import { resolveZoneTitleKey } from './worldZoneTitles'

const WorldM2DrawerHost = defineAsyncComponent(() => import('./WorldM2DrawerHost.vue'))
const WorldM3Overlays = defineAsyncComponent(() => import('./WorldM3Overlays.vue'))
const BreakthroughArenaHud = defineAsyncComponent(
  () => import('@/components/breakthrough/BreakthroughArenaHud.vue'),
)

const { t, te } = useI18n()
const hudStore = useWorldHudStore()

const canvasContainer = ref<HTMLElement | null>(null)
const envMode = ref<Ws3dEnvironmentMode>({ timeOfDay: 'auto', weather: 'biome' })
let coordinator: SessionCoordinator | null = null
let phaserHost: MountedPhaserHost | null = null
let disposed = false
let lastProjectedSimSeconds = -1
let lastUiSig = ''
const lastInteractedNpcId = ref<string | null>(null)

const controllers = createWorldViewportControllers({
  hudStore,
  getCoordinator: () => coordinator,
  getPhaserHost: () => phaserHost,
  isDisposed: () => disposed,
  dispatchWorldCommand,
})
const {
  m2: m2Controller,
  m3: m3Controller,
  m4: m4Controller,
  m5: m5Controller,
  m6: m6Controller,
  m7: m7Controller,
  syncAllProjections,
  handleToggleDrawer,
  syncDrawersOnTick,
} = controllers

const isOverlayBlockingWorld = computed(() =>
  Boolean(
    hudStore.activeM2Drawer ||
      hudStore.relayModalOpen ||
      hudStore.activeNpcDialog ||
      hudStore.offlineReport ||
      hudStore.activeArenaSnapshot,
  ),
)

function formatZoneLabelById(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}

watch(isOverlayBlockingWorld, (blocked) => {
  phaserHost?.setWorldInputEnabled(!blocked)
  if (!blocked) lastInteractedNpcId.value = null
})

watch(
  [() => hudStore.activeNpcDialog?.npcId ?? null, () => hudStore.activeM2Drawer, lastInteractedNpcId],
  ([dialogNpcId, activeDrawer, clickedNpcId]) => {
    const talkingNpcId = dialogNpcId ?? (activeDrawer ? clickedNpcId : null)
    phaserHost?.setActiveDialogNpcId?.(talkingNpcId)
  },
)

function handleWorldNpcClick(npcId: string): void {
  lastInteractedNpcId.value = npcId
  m3Controller.handleNpcInteract(npcId)
}

function dispatchWorldCommand(cmd: CombatCommand): void {
  if (phaserHost) {
    phaserHost.dispatchCommand(cmd)
    return
  }
  coordinator?.dispatchCommand(cmd)
}

function handleCastSkill(slotId: SkillSlotId): void { m3Controller.clearPendingNpcInteract(); dispatchWorldCommand({ kind: 'cast_skill', slotId }) }
function handleToggleRest(): void { m3Controller.clearPendingNpcInteract(); dispatchWorldCommand({ kind: 'toggle_rest' }) }
function handleToggleAutoCombat(): void { m3Controller.clearPendingNpcInteract(); dispatchWorldCommand({ kind: 'toggle_auto_combat', enabled: !hudStore.autoCombatEnabled }) }
function handleRespawn(): void { dispatchWorldCommand({ kind: 'respawn_player' }) }
function handleSaveNow(): void { if (coordinator) { coordinator.saveNow(); hudStore.markSaved() } }
function handleToggleMute(): void {
  if (!phaserHost) return
  const nextMuted = !phaserHost.isAudioMuted()
  phaserHost.setAudioMuted(nextMuted)
  hudStore.setAudioMuted(nextMuted)
}
function handleEnvironmentChange(next: Ws3dEnvironmentMode): void {
  envMode.value = next
  phaserHost?.setEnvironmentMode?.(next)
}

function handleToggleCollisionDebug(): void {
  const next = !hudStore.collisionDebugVisible
  hudStore.setCollisionDebugVisible(next)
  phaserHost?.setCollisionDebugVisible(next)
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.code === 'F3') {
    event.preventDefault()
    handleToggleCollisionDebug()
  } else if (event.code === 'Escape') {
    if (hudStore.activeNpcDialog) hudStore.setActiveNpcDialog(null)
    else if (hudStore.relayModalOpen) hudStore.setRelayModalOpen(false)
    else if (hudStore.activeM2Drawer) hudStore.setActiveM2Drawer(null)
  }
}

function handleConfirmBreakthroughExit(): void {
  m2Controller.confirmArenaExit()
  syncAllProjections()
}

function evaluateMerchantPrice(entryId: string, baseSilver: number): number {
  return coordinator?.evaluateSectMerchantPrice(entryId, baseSilver) ?? baseSilver
}

onMounted(async () => {
  window.addEventListener('keydown', handleGlobalKeydown)
  const hostEl = canvasContainer.value
  const activeCoordinator = new SessionCoordinator({ storage: new LocalSaveRepository() })
  coordinator = activeCoordinator

  const restoreResult = activeCoordinator.bootOrRestore()
  const initialSnapshot = activeCoordinator.getSnapshot()
  hudStore.applySnapshot(initialSnapshot)
  syncAllProjections()
  hudStore.setOfflineReport(restoreResult.offlineReport)

  const zoneDef =
    activeCoordinator.getResolvedWorldZone(initialSnapshot.zoneId) ??
    getWorldZone(initialSnapshot.zoneId)
  const groundManifest =
    getZoneGroundManifest(initialSnapshot.zoneId) ?? getZoneGroundManifest(STARTER_ZONE_ID)
  if (!hostEl || !zoneDef || !groundManifest) {
    return
  }

  lastProjectedSimSeconds = -1
  lastUiSig = ''

  const mounted = await mountPhaserHost({
    container: hostEl,
    coordinator: activeCoordinator,
    zoneDef,
    groundManifest,
    initialCollisionDebug: hudStore.collisionDebugVisible,
    initialWorldInputEnabled: !isOverlayBlockingWorld.value,
    translate: (key) => t(key),
    onClickPortal: m3Controller.handlePortalTrigger,
    onClickRelay: m3Controller.handleRelayClick,
    onClickNpc: handleWorldNpcClick,
    onReady: () => !disposed && hudStore.setPhaserReady(true),
    onZoneTransitionChange: (transitioning, zoneId) => !disposed && hudStore.setZoneTransition(transitioning, zoneId),
    onSnapshot: (snap) => {
      if (disposed) return
      m3Controller.pollPendingNpcInteract()
      const uiSig = `${snap.selectedTargetId ?? ''}:${snap.isResting ? 1 : 0}:${snap.autoCombatEnabled ? 1 : 0}:${snap.player.alive ? 1 : 0}:${snap.zoneId}`
      if (
        snap.simTickCount === 1 ||
        uiSig !== lastUiSig ||
        snap.simElapsedSeconds - lastProjectedSimSeconds >= 0.08
      ) {
        lastProjectedSimSeconds = snap.simElapsedSeconds
        lastUiSig = uiSig
        const realmChanged = snap.playerRealmId !== hudStore.activeRealmId
        const zoneChanged = snap.zoneId !== hudStore.currentZoneId
        const sectChanged = snap.playerSectId !== hudStore.activeSectId
        hudStore.applySnapshot(snap)
        if (
          activeCoordinator.getDetachedSlices().world.unlockedRelayStationIds.length !==
          hudStore.unlockedRelayStationIds.length
        ) {
          m3Controller.syncM3Projection()
        }
        syncDrawersOnTick(realmChanged, zoneChanged || sectChanged, !snap.player.alive)
      }
    },
  })

  if (disposed) {
    mounted.destroy()
    return
  }
  phaserHost = mounted
  mounted.setEnvironmentMode?.(envMode.value)
  mounted.setWorldInputEnabled(!isOverlayBlockingWorld.value)
  hudStore.setAudioMuted(mounted.isAudioMuted())
  await m2Controller.resumeArenaIfActive()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
  disposed = true
  phaserHost?.destroy()
  phaserHost = null
  coordinator = null
  hudStore.setPhaserReady(false)
  hudStore.setZoneTransition(false, null)
  hudStore.setArenaSnapshot(null)
})
</script>

<template>
  <main class="wuxia-shell">
    <WorldHudHeader
      :active-realm-id="hudStore.activeRealmId"
      :active-sect-id="hudStore.activeSectId"
      :current-zone-id="hudStore.currentZoneId"
      :equipped-title-id="hudStore.m5Snapshot?.wuxiaContent.equippedTitleId ?? null"
      :sim-tick-count="hudStore.simTickCount"
      :sim-elapsed-seconds="hudStore.simElapsedSeconds"
      :phaser-ready="hudStore.phaserReady"
    />

    <div class="wuxia-stage">
      <section ref="canvasContainer" class="wuxia-viewport" data-testid="phaser-host"></section>
      <div v-if="hudStore.zoneTransitioning" class="zone-transition-curtain" data-testid="world-zone-transition-curtain">
        {{ t('world.zoneTransitionLoading', { zone: formatZoneLabelById(hudStore.transitionTargetZoneId ?? hudStore.currentZoneId) }) }}
      </div>
      <div v-if="hudStore.guidedZoneId && hudStore.guidingRoute && !hudStore.activeArenaSnapshot" class="guiding-wind-pill" data-testid="hud-guiding-wind-pill">
        <span>{{ t('ux.guidingWind.pillText', { zone: formatZoneLabelById(hudStore.guidedZoneId), hops: hudStore.guidingRoute.steps.length }) }}</span>
        <button type="button" class="wind-clear-btn" data-testid="btn-clear-guiding-wind" @click="controllers.selectGuidingTarget(null)">
          {{ t('ux.guidingWind.clearBtn') }}
        </button>
      </div>

      <WorldM2Toolbar
        v-if="!hudStore.activeArenaSnapshot"
        :active-drawer="hudStore.activeM2Drawer"
        @toggle="handleToggleDrawer"
        @open-relays="m3Controller.openRelayModal()"
      />

      <Hd2dEnvironmentPills
        v-if="!hudStore.activeArenaSnapshot"
        :mode="envMode"
        @change="handleEnvironmentChange"
      />

      <CombatVitalsHud
        v-if="!hudStore.activeArenaSnapshot"
        :player-display-name="hudStore.playerDisplayName"
        :hp="hudStore.playerHp" :max-hp="hudStore.playerMaxHp"
        :mp="hudStore.playerMp" :max-mp="hudStore.playerMaxMp"
        :ward="hudStore.playerWard" :earth-armor="hudStore.playerEarthArmor"
        :alive="hudStore.playerAlive" :is-in-combat="hudStore.isInCombat" :is-resting="hudStore.isResting"
        :combat-exp="hudStore.projectedCombatExp" :insight-pool="hudStore.insightPool"
        :stamina="hudStore.stamina" :stamina-max="hudStore.staminaMax"
        :chu-thien-remainder-seconds="hudStore.chuThienRemainderSeconds"
        :selected-target="hudStore.selectedTarget"
        @respawn="handleRespawn"
      />

      <ProgressionBottleneckCard v-if="!hudStore.activeArenaSnapshot && hudStore.bottlenecks.length > 0" :recommendations="hudStore.bottlenecks" @open-drawer="controllers.openDrawerExclusiveOrToggle" />
      <CombatDefeatReportCard v-if="!hudStore.activeArenaSnapshot && hudStore.defeatReport" :report="hudStore.defeatReport" @open-drawer="controllers.openDrawerExclusiveOrToggle" @dismiss="controllers.dismissDefeatReport" />

      <SkillBarHud
        v-if="!hudStore.activeArenaSnapshot"
        :skill-slots="hudStore.skillSlots" :is-resting="hudStore.isResting" :auto-combat-enabled="hudStore.autoCombatEnabled"
        :saved-visible="hudStore.savedAtSimSeconds !== null" :audio-muted="hudStore.audioMuted" :collision-debug-visible="hudStore.collisionDebugVisible"
        @cast-skill="handleCastSkill" @toggle-rest="handleToggleRest" @toggle-auto-combat="handleToggleAutoCombat"
        @save-now="handleSaveNow" @toggle-mute="handleToggleMute" @toggle-collision-debug="handleToggleCollisionDebug"
      />

      <WorldM2DrawerHost
        v-if="hudStore.activeM2Drawer && !hudStore.activeArenaSnapshot && hudStore.progression && hudStore.equipment && hudStore.breakthroughEligibility"
        :active-drawer="hudStore.activeM2Drawer" :progression="hudStore.progression" :equipment="hudStore.equipment"
        :breakthrough-eligibility="hudStore.breakthroughEligibility" :equipped-combat-kit-id="hudStore.equippedCombatKitId"
        :player-realm-id="hudStore.activeRealmId" :player-sect-id="hudStore.activeSectId"
        :insight-pool="hudStore.insightPool" :projected-combat-exp="hudStore.projectedCombatExp"
        :projected-profession-exp="hudStore.projectedProfessionExp" :offline-max-hours="hudStore.offlineMaxHours"
        :profession-cooldown-days-left="hudStore.professionCooldownDaysLeft" :base-stats="hudStore.baseStats"
        :effective-stat-cap="hudStore.effectiveStatCap" :sect-snapshot="hudStore.sectSnapshot"
        :sect-status-key="hudStore.travelToastKey" :merchant-price-multiplier="hudStore.merchantPriceMultiplier"
        :evaluate-merchant-price="evaluateMerchantPrice" :m4-snapshot="hudStore.m4Snapshot"
        :m4-now-ms="hudStore.m4NowMs" :m4-status-key="hudStore.m4StatusKey"
        :current-zone-id="hudStore.currentZoneId" :m5-snapshot="hudStore.m5Snapshot"
        :m5-status-key="hudStore.m5StatusKey" :m6-snapshot="hudStore.m6Snapshot"
        :m6-status-key="hudStore.m6StatusKey" :m7-snapshot="hudStore.m7Snapshot"
        :m7-status-key="hudStore.m7StatusKey" :m7-transport-mode="hudStore.m7TransportMode"
        :run-m7-action="m7Controller.handleM7Action"
        @action="m2Controller.dispatchPanelAction" @sect-action="m3Controller.dispatchSectAction"
        @m4-action="m4Controller.handleM4Action" @m5-action="m5Controller.handleM5Action"
        @m6-action="m6Controller.handleM6Action" @m7-action="m7Controller.handleM7Action"
        @open-drawer="handleToggleDrawer" @start-breakthrough="m2Controller.startBreakthrough"
        @close="hudStore.setActiveM2Drawer(null)"
      />

      <WorldM3Overlays
        v-if="!hudStore.activeArenaSnapshot"
        :relay-modal-open="hudStore.relayModalOpen" :travel-zones="hudStore.travelZones"
        :unlocked-relay-ids="hudStore.unlockedRelayStationIds" :current-zone-id="hudStore.currentZoneId"
        :guided-zone-id="hudStore.guidedZoneId" :sat-khi="hudStore.sectSnapshot?.sect.satKhi ?? 0"
        :red-name-relay-exempt="hudStore.sectSnapshot?.redNameRelayExempt ?? false"
        :convoy-locked="hudStore.m7Snapshot?.fastTravelLockedByConvoy ?? false"
        :active-npc-dialog="hudStore.activeNpcDialog" :travel-toast-key="hudStore.travelToastKey"
        @travel-relay="m3Controller.fastTravelRelay" @guide-zone="controllers.selectGuidingTarget"
        @close-relays="hudStore.setRelayModalOpen(false)" @close-npc-dialog="hudStore.setActiveNpcDialog(null)"
        @open-profession="m3Controller.openProfessionDrawer" @clear-toast="hudStore.setTravelToastKey(null)"
      />

      <BreakthroughArenaHud
        v-if="hudStore.activeArenaSnapshot"
        :snapshot="hudStore.activeArenaSnapshot"
        @command="m2Controller.dispatchArenaCommand"
        @confirm-exit="handleConfirmBreakthroughExit"
      />
    </div>

    <OfflineReportModal
      v-if="hudStore.offlineReport"
      :report="hudStore.offlineReport"
      @dismiss="hudStore.dismissOfflineReport()"
    />
  </main>
</template>

<style scoped>
.wuxia-shell { display: flex; flex-direction: column; width: 100vw; height: 100vh; background: #101412; color: #e9dec8; font-family: 'Segoe UI', system-ui, sans-serif; overflow: hidden; }
.wuxia-stage { position: relative; flex: 1; min-height: 0; width: 100%; display: flex; }
.wuxia-viewport { flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
.zone-transition-curtain { position: absolute; left: 50%; top: 88px; transform: translateX(-50%); z-index: 25; pointer-events: none; padding: 6px 14px; border-radius: 999px; border: 1px solid #b58d40; background: rgba(16, 22, 19, 0.88); color: #f4d68c; font-size: 12px; }
.guiding-wind-pill { position: absolute; left: 50%; top: 52px; transform: translateX(-50%); z-index: 15; display: flex; align-items: center; gap: 8px; padding: 4px 10px; border-radius: 999px; border: 1px solid #76e0b8; background: rgba(14, 26, 22, 0.9); color: #bff2dd; font-size: 11px; }
.wind-clear-btn { padding: 1px 7px; border-radius: 999px; border: 1px solid #4c7d6b; background: #17332a; color: #e2f7ee; font-size: 10px; cursor: pointer; }
</style>
