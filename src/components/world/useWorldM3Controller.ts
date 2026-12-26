// Presentation controller for M3 multi-zone portal/relay travel, 5-Port NPC shell, Prologue claims, and Sect UI.

import { getActivePinia } from 'pinia'
import type { CombatCommand } from '@/core/contracts/combat'
import type { SectActionOutcome } from '@/core/contracts/sect'
import type { NpcDialogueProfile, NpcSparRequest } from '@/core/npc/NpcDialogueContracts'
import type { NpcInteractionOutcome } from '@/core/npc/NpcInteractionAuthority'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { PrologueGuideAction } from '@/core/quest/PrologueGuideSystem'
import type { WorldNpcPlacementDef } from '@/core/world/WorldMapContract'
import { resolveNpcDialogueProfile } from '@/data/npcs/npcDialogueRegistry'
import { useUiNotificationStore, type UiToastTone } from '@/stores/uiNotificationStore'
import type { ActiveNpcDialogState, M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import type { WorldTransitionDirector } from '@/composables/useWorldTransitionDirector'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import { executeSectPanelAction, type SectPanelAction } from './dispatchM3Action'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

const ESCORT_AGENCY_NPC_IDS = new Set([
  'npc_lac_duong_escort',
  'npc_hac_thuy_convoy_master',
  'npc_tong_tieu_dau',
])

const ESCORT_SERVICE_KINDS = new Set(['escort', 'escort_agency', 'open_escort_agency'])
const MOUNT_SERVICE_KINDS = new Set(['stable', 'mount_merchant', 'open_mount_merchant'])
const RELAY_SERVICE_KINDS = new Set(['relay_station', 'open_relay_station'])
const PROFESSION_SERVICE_KINDS = new Set(['open_profession_master', 'profession', 'forge', 'blacksmith'])
const MERCHANT_SERVICE_KINDS = new Set(['open_merchant', 'merchant'])
const SECT_SERVICE_KINDS = new Set(['open_sect_recruitment', 'open_sect_hall', 'sect', 'sect_gate'])

const SECT_DUTY_LOG_SKIP_IDS = new Set([
  'unlock_v3_scroll',
  'unlock_sect_item',
  'select_natal_bug',
  'switch_branch_weekly',
  'promote_pouch',
])

function pushM3Toast(key: string, tone: UiToastTone, params?: Readonly<Record<string, string | number>>): void {
  if (!getActivePinia()) return
  useUiNotificationStore().pushToast({ key, params, tone })
}

function pushSectDutyCompletionNotice(
  action: SectPanelAction,
  outcome: SectActionOutcome,
  beforeContribution: number,
): void {
  if (!outcome.ok) return
  const gainedContribution = Math.max(0, (outcome.contribution ?? beforeContribution) - beforeContribution)
  if (action.kind === 'claim_auto_duty') {
    pushM3Toast(`sects.log.autoDuty.${action.dutyKey}`, 'success', {
      contribution: gainedContribution,
    })
    return
  }
  if (action.kind === 'duty' && !SECT_DUTY_LOG_SKIP_IDS.has(action.dutyId)) {
    const tone: UiToastTone = gainedContribution > 0 ? 'success' : 'info'
    const moodGain = outcome.moodRecoveryDelta ?? 0
    pushM3Toast(`sects.log.duty.${action.dutyId}`, tone, {
      contribution: gainedContribution,
      mood: moodGain,
    })
  }
}

type SuccessfulNpcOutcome = Extract<NpcInteractionOutcome, { readonly ok: true }>

function buildCanonicalNpcDialogState(
  npcId: string,
  npc: WorldNpcPlacementDef | undefined,
  profile: NpcDialogueProfile,
  outcome: SuccessfulNpcOutcome,
): ActiveNpcDialogState {
  const dialogKind = ESCORT_AGENCY_NPC_IDS.has(npcId)
    ? 'open_escort_agency'
    : outcome.kind === 'open_sect_hall'
      ? 'open_sect_hall'
      : (profile.serviceActionKind ?? outcome.kind)
  const extra: Partial<ActiveNpcDialogState> =
    outcome.kind === 'open_sect_recruitment' || outcome.kind === 'open_sect_hall'
      ? { sectId: outcome.sectId }
      : outcome.kind === 'open_profession_master'
        ? { professionElement: outcome.professionElement }
        : outcome.kind === 'open_merchant'
          ? { shopPriceMultiplier: outcome.priceMultiplier }
          : {}
  return {
    npcId,
    nameKey: npc?.nameKey ?? profile.nameKey,
    dialogKey: npc?.dialogKey ?? outcome.dialogKey,
    kind: dialogKind,
    ...extra,
  }
}

export function createWorldM3Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly dispatchWorldCommand?: (cmd: CombatCommand) => void
  readonly transitionDirector?: WorldTransitionDirector
  readonly onSyncM2: () => void
  readonly onOpenProfessionMarket?: () => void
  readonly onPrepareCommerce?: () => void
  readonly onSyncM7?: () => void
  readonly onClearGuidingWind?: () => void
}) {
  function syncM3Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    const resolved = coordinator.resolveMerchantUnitCost('starter_shop', 100)
    const mult =
      Number.isFinite(resolved.effectiveMultiplier) && resolved.effectiveMultiplier > 0
        ? resolved.effectiveMultiplier
        : 1
    deps.hudStore.syncM3State({
      sectSnapshot: coordinator.getSectStateSnapshot(),
      unlockedRelayStationIds: slices.world.unlockedRelayStationIds,
      travelZones: coordinator.listResolvedTravelZones(),
      merchantPriceMultiplier: mult,
    })
    deps.hudStore.syncWorldTelemetry(slices.world)
  }

  function openUnifiedWorldMapModal(legacyModeHint: 'relay' | 'boat' = 'relay'): void {
    syncM3Projection()
    deps.onSyncM7?.()
    if (deps.hudStore.activeM2Drawer) {
      deps.hudStore.setActiveM2Drawer(null)
    }
    deps.hudStore.setTravelToastKey(null)
    deps.hudStore.setRelayModalOpen(true, legacyModeHint)
  }

  function openRelayModal(): void {
    openUnifiedWorldMapModal('relay')
  }

  function openBoatMapModal(): void {
    openUnifiedWorldMapModal('boat')
  }

  function openEscortAgencyModal(): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      deps.hudStore.setActiveEscortConvoy(coordinator.getActiveEscortConvoy())
    }
    deps.hudStore.setActiveNpcDialog(null)
    if (deps.hudStore.activeM2Drawer) {
      deps.hudStore.setActiveM2Drawer(null)
    }
    deps.hudStore.setEscortModalOpen(true)
  }

  function handleBoatClick(_boatId: string): void {
    openUnifiedWorldMapModal('boat')
  }

  function commitBoatTeleport(zoneId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.teleportViaBoat(zoneId)
    if (outcome.ok) {
      playKyNgoUiSfx('IsWater01', Boolean(deps.hudStore.audioMuted))
      deps.hudStore.setRelayModalOpen(false)
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      coordinator.saveNowIfWritable()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
      deps.onSyncM2()
      syncM3Projection()
      return
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function teleportViaBoat(zoneId: string): void {
    if (deps.transitionDirector) {
      deps.transitionDirector.requestBoatTravel(zoneId, () => commitBoatTeleport(zoneId))
      return
    }
    commitBoatTeleport(zoneId)
  }

  function commitDirectZoneTeleport(zoneId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.teleportToZone(zoneId)
    if (outcome.ok) {
      playKyNgoUiSfx('bmse_entervillage01', Boolean(deps.hudStore.audioMuted))
      deps.hudStore.setRelayModalOpen(false)
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      deps.hudStore.setActiveIslandStationSpotId(null)
      coordinator.saveNowIfWritable()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
      deps.onSyncM2()
      syncM3Projection()
      return
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function teleportToZone(zoneId: string): void {
    if (deps.transitionDirector) {
      deps.transitionDirector.requestDirectZoneTravel(zoneId, () => commitDirectZoneTeleport(zoneId))
      return
    }
    commitDirectZoneTeleport(zoneId)
  }

  function openDrawerExclusive(drawer: M2DrawerId): void {
    if (drawer === 'sect') deps.hudStore.setSectStatusKey(null)
    if (drawer === 'merchant') deps.onPrepareCommerce?.()
    deps.onSyncM2()
    syncM3Projection()
    if (deps.hudStore.activeM2Drawer !== drawer) {
      deps.hudStore.setActiveM2Drawer(drawer)
    }
  }

  function dispatchSectAction(action: SectPanelAction): SectActionOutcome {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    if (action.kind === 'open_entry_quests') {
      deps.hudStore.syncM5State(coordinator.getM5Snapshot(), coordinator.timeAuthority.now())
      deps.hudStore.sectQuestDrawerRequested = true
      deps.hudStore.openM2Drawer('jianghu_chronicle')
      return { ok: true }
    }
    const beforeContribution = coordinator.getDetachedSlices().sect?.contribution ?? 0
    const outcome = executeSectPanelAction(coordinator, action)
    if (outcome.ok) {
      coordinator.saveNowIfWritable()
      deps.hudStore.setSectStatusKey(null)
      pushSectDutyCompletionNotice(action, outcome, beforeContribution)
    } else if (outcome.reason) {
      deps.hudStore.setSectStatusKey(`sects.errors.${outcome.reason}`)
    }
    deps.onSyncM2()
    syncM3Projection()
    return outcome
  }

  function commitPortalTrigger(portalId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.traverseWorldPortal(portalId)
    if (outcome.ok) {
      playKyNgoUiSfx('bmse_entervillage01', Boolean(deps.hudStore.audioMuted))
      coordinator.saveNowIfWritable()
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
      deps.onSyncM2()
      syncM3Projection()
      return
    }

    if (outcome.reason === 'out_of_portal_range') {
      deps.hudStore.setTravelToastKey('world.errors.moveCloserToInteract')
      return
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function handlePortalTrigger(portalId: string): void {
    if (deps.transitionDirector) {
      deps.transitionDirector.requestPortalTravel(portalId, () => commitPortalTrigger(portalId))
      return
    }
    commitPortalTrigger(portalId)
  }

  function handleRelayClick(relayId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    if (!slices.world.unlockedRelayStationIds.includes(relayId)) {
      const snap = coordinator.getSnapshot()
      const relay = coordinator
        .getResolvedWorldZone(slices.world.currentZoneId)
        ?.relayStations.find((r) => r.id === relayId)
      if (relay && Math.hypot(snap.player.x - relay.position.x, snap.player.y - relay.position.y) > 180) {
        deps.hudStore.setTravelToastKey('world.errors.moveCloserToInteract')
        return
      }
      deps.dispatchWorldCommand?.({ kind: 'interact_relay', relayId })
    }
    openUnifiedWorldMapModal('relay')
  }

  function commitFastTravelRelay(relayId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.fastTravelRelay(relayId)
    if (outcome.ok) {
      playKyNgoUiSfx('Horse01', Boolean(deps.hudStore.audioMuted))
      deps.hudStore.setRelayModalOpen(false)
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      coordinator.saveNowIfWritable()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
      deps.onSyncM2()
      syncM3Projection()
      return
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function fastTravelRelay(relayId: string): void {
    if (deps.transitionDirector) {
      deps.transitionDirector.requestRelayTravel(relayId, () => commitFastTravelRelay(relayId))
      return
    }
    commitFastTravelRelay(relayId)
  }

  function openCanonicalNpcDialog(
    coordinator: SessionCoordinator,
    npcId: string,
    npc: WorldNpcPlacementDef | undefined,
    profile: NpcDialogueProfile,
    outcome: SuccessfulNpcOutcome,
  ): void {
    if (outcome.kind === 'open_merchant') {
      const resolved = coordinator.resolveMerchantUnitCost('starter_shop', 100)
      deps.hudStore.setMerchantPriceMultiplier(resolved.effectiveMultiplier)
    }
    deps.hudStore.setNpcAffinity(npcId, coordinator.getNpcAffinity(npcId))
    deps.hudStore.setNpcGrantedDialogueNodeIds(
      npcId,
      coordinator.getGrantedNpcDialogueNodeIds(npcId),
    )
    deps.hudStore.setActiveNpcDialog(buildCanonicalNpcDialogState(npcId, npc, profile, outcome))
  }

  function dispatchFallbackNpcOutcome(
    coordinator: SessionCoordinator,
    outcome: SuccessfulNpcOutcome,
  ): void {
    deps.hudStore.setActiveNpcDialog(null)
    if (outcome.kind === 'open_merchant') {
      openDrawerExclusive('merchant')
      const resolved = coordinator.resolveMerchantUnitCost('starter_shop', 100)
      deps.hudStore.setMerchantPriceMultiplier(resolved.effectiveMultiplier)
      return
    }
    if (outcome.kind === 'open_profession_master') {
      if (outcome.professionElement === 'earth') openEscortAgencyModal()
      else if (outcome.professionElement && outcome.professionElement !== 'metal') openDrawerExclusive('merchant')
      else openProfessionDrawer()
      return
    }
    if (outcome.kind === 'enter_breakthrough_gate') {
      openDrawerExclusive('realm')
      return
    }
    if (outcome.kind === 'open_sect_recruitment' || outcome.kind === 'open_sect_hall') {
      openDrawerExclusive('sect')
      return
    }
    if (outcome.kind === 'open_relay_station') {
      openRelayModal()
      return
    }
    deps.hudStore.setTravelToastKey('npc.parkedServiceHint')
  }

  function handleNpcInteract(npcId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const snap = coordinator.getSnapshot()
    const zone = coordinator.getResolvedWorldZone(snap.zoneId)
    const npc = zone?.npcPlacements?.find((item) => item.npcId === npcId)
    const outcome = coordinator.interactWorldNpc(npcId)

    if (!outcome.ok) {
      if (outcome.reason === 'out_of_range') {
        deps.hudStore.setTravelToastKey('world.errors.moveCloserToInteract')
        return
      }
      deps.hudStore.setActiveNpcDialog({
        npcId,
        nameKey: npc?.nameKey ?? npcId,
        dialogKey: npc?.dialogKey ?? 'npc.blockedTitle',
        kind: 'blocked',
        blockedReason: outcome.reason,
      })
      return
    }

    if (deps.hudStore.guidedTargetNpcId === npcId) {
      deps.onClearGuidingWind?.()
    }

    const profile = resolveNpcDialogueProfile(npcId, {
      nameKey: npc?.nameKey,
      dialogKey: npc?.dialogKey,
      dialogKind: outcome.kind,
      ...(outcome.kind === 'open_profession_master' ? { professionElement: outcome.professionElement } : {}),
    })

    if (!profile.isFallback) {
      openCanonicalNpcDialog(coordinator, npcId, npc, profile, outcome)
      return
    }
    dispatchFallbackNpcOutcome(coordinator, outcome)
  }

  function openProfessionDrawer(): void {
    deps.hudStore.setActiveNpcDialog(null)
    if (deps.onOpenProfessionMarket) {
      deps.onOpenProfessionMarket()
      return
    }
    openDrawerExclusive('cong_tuong_forge')
  }

  function openNpcService(kind: string): void {
    deps.hudStore.setActiveNpcDialog(null)
    if (ESCORT_SERVICE_KINDS.has(kind)) {
      openEscortAgencyModal()
      return
    }
    if (MOUNT_SERVICE_KINDS.has(kind)) {
      deps.hudStore.setMountModalOpen(true)
      return
    }
    if (kind === 'ferry') {
      openBoatMapModal()
      return
    }
    if (RELAY_SERVICE_KINDS.has(kind)) {
      openRelayModal()
      return
    }
    if (PROFESSION_SERVICE_KINDS.has(kind)) {
      openProfessionDrawer()
      return
    }
    if (MERCHANT_SERVICE_KINDS.has(kind)) {
      openDrawerExclusive('merchant')
      return
    }
    if (kind === 'enter_breakthrough_gate') {
      openDrawerExclusive('realm')
      return
    }
    if (SECT_SERVICE_KINDS.has(kind)) {
      openDrawerExclusive('sect')
      return
    }
    deps.hudStore.setTravelToastKey('npc.parkedServiceHint')
  }

  function handleNpcGift(payload: {
    readonly npcId: string
    readonly materialId: string
    readonly newAffinity?: number
    readonly affinityDelta?: number
  }) {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const result = coordinator.interactNpcPort({
      kind: 'gift',
      npcId: payload.npcId,
      itemId: payload.materialId,
    })
    const nextAffinity =
      typeof result.affinity === 'number'
        ? result.affinity
        : coordinator.getNpcAffinity(payload.npcId)
    deps.hudStore.setNpcAffinity(payload.npcId, nextAffinity)
    if (result.ok) {
      playKyNgoUiSfx('ui_equip_jade', Boolean(deps.hudStore.audioMuted))
      coordinator.saveNowIfWritable()
      deps.onSyncM2()
      syncM3Projection()
    }
    return result
  }

  function handleNpcSpar(payload: Pick<NpcSparRequest, 'npcId'>) {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const result = coordinator.interactNpcPort({ kind: 'spar', npcId: payload.npcId })
    if (result.ok) {
      playKyNgoUiSfx('q_blade_voice', Boolean(deps.hudStore.audioMuted))
      deps.hudStore.setActiveNpcDialog(null)
      coordinator.saveNowIfWritable()
      deps.onSyncM2()
      syncM3Projection()
      pushM3Toast('npc.dialogue.ports.sparBtn', 'info')
    } else {
      pushM3Toast('npc.dialogue.ports.sparAffinityLocked', 'warning')
    }
    return result
  }

  function handleNpcImpart(payload: {
    readonly npcId: string
    readonly scrollId: string
    readonly offerId?: string
  }) {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const result = coordinator.interactNpcPort({
      kind: 'impart',
      npcId: payload.npcId,
      scrollId: payload.scrollId,
      ...(payload.offerId ? { offerId: payload.offerId } : {}),
    })
    if (result.ok) {
      coordinator.saveNowIfWritable()
      deps.onSyncM2()
      syncM3Projection()
      playKyNgoUiSfx('ui_scroll_impart', Boolean(deps.hudStore.audioMuted))
      pushM3Toast('npc.dialogue.ports.impartSuccess', 'success')
    } else {
      pushM3Toast('npc.dialogue.ports.impartUnavailable', 'warning')
    }
    return result
  }

  function handleNpcDialogueAffinity(payload: {
    readonly npcId: string
    readonly nodeId: string
    readonly affinityDelta: number
  }) {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, applied: false, reason: 'coordinator_unavailable' }
    const result = coordinator.recordNpcDialogueAffinityOnce(
      payload.npcId,
      payload.nodeId,
      payload.affinityDelta,
    )
    deps.hudStore.setNpcAffinity(payload.npcId, result.affinity)
    deps.hudStore.setNpcGrantedDialogueNodeIds(
      payload.npcId,
      coordinator.getGrantedNpcDialogueNodeIds(payload.npcId),
    )
    if (result.applied) {
      coordinator.saveNowIfWritable()
      deps.onSyncM2()
      syncM3Projection()
    }
    return result
  }

  function impartNpcScroll(npcId: string, scrollId: string): { readonly ok: boolean; readonly reason?: string } {
    return handleNpcImpart({ npcId, scrollId })
  }

  function claimPrologueMilestone(milestoneId: string) {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const result = coordinator.claimPrologueMilestone(milestoneId)
    if (result.ok) {
      coordinator.saveNowIfWritable()
      deps.onSyncM2()
      syncM3Projection()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
      playKyNgoUiSfx('uise_quest_finish01', Boolean(deps.hudStore.audioMuted))
      pushM3Toast('prologue.status.claimed', 'success')
    }
    return result
  }

  function guidePrologueMilestone(
    action: PrologueGuideAction,
    selectGuidingTarget?: (zoneId: string) => void,
    openDrawer?: (drawerId: M2DrawerId) => void,
  ): void {
    if (action.zoneId && selectGuidingTarget) {
      selectGuidingTarget(action.zoneId)
      if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
      return
    }
    if (action.panelId && openDrawer) {
      openDrawer(action.panelId)
    }
  }

  return {
    syncM3Projection,
    openRelayModal,
    openBoatMapModal,
    openEscortAgencyModal,
    dispatchSectAction,
    handlePortalTrigger,
    handleRelayClick,
    handleBoatClick,
    fastTravelRelay,
    teleportViaBoat,
    teleportToZone,
    handleNpcInteract,
    openProfessionDrawer,
    openNpcService,
    handleNpcGift,
    handleNpcDialogueAffinity,
    handleNpcSpar,
    handleNpcImpart,
    impartNpcScroll,
    claimPrologueMilestone,
    guidePrologueMilestone,
  }
}
