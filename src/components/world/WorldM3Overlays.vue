<script setup lang="ts">
// Lazy-loaded M3 HUD overlays for Relay fast travel, 5-Port NPC dialog, Safe-Town Ma Phu & Tieu Cuc services, and always-mounted Ky Ngo rumors.
import { computed, defineAsyncComponent, type Component } from 'vue'
import { getActivePinia } from 'pinia'
import type {
  ConvoyEscortRouteId,
  ConvoyEscortSnapshot,
} from '@/core/convoy/ConvoyEscortRuntime'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { CamDaiChallengeOutcome } from '@/core/homestead/CamDaiChallengeCharts'
import type { KyBanChallengeOutcome } from '@/core/homestead/KyBanGomokuEngine'
import type { LacThuPuzzleCompletionPayload } from './ky-ngo/LacThu9PuzzleModal.vue'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import type { RealmId } from '@/core/foundation/realm'
import type { ImpartHeartMethodScrollPort, NpcSparRequest } from '@/core/npc/NpcDialogueContracts'
import type { M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { ORIGIN_IDS, type OriginId } from '@/data/character/originsCatalog'
import { type ActiveNpcDialogState, useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoAmbientToast from './KyNgoAmbientToast.vue'
import { getActiveWorldKyNgoController } from './useWorldKyNgoController'

function lazyOverlay(loader: () => Promise<Component>): Component {
  return defineAsyncComponent({ loader, suspensible: false })
}

const RelayTravelModal = lazyOverlay(() => import('./RelayTravelModal.vue'))
const NpcDialogOverlay = lazyOverlay(() => import('./NpcDialogOverlay.vue'))
const MountMerchantModal = lazyOverlay(() => import('@/components/equipment/MountMerchantModal.vue'))
const EscortAgencyModal = lazyOverlay(() => import('@/components/convoy/EscortAgencyModal.vue'))
const KyNgoDialogueModal = lazyOverlay(() => import('./KyNgoDialogueModal.vue'))
const LiBaiStoneWallModal = lazyOverlay(() => import('./ky-ngo/LiBaiStoneWallModal.vue'))
const CamDaiMinigameModal = lazyOverlay(() => import('./homestead/CamDaiMinigameModal.vue'))
const KyBanCaroModal = lazyOverlay(() => import('./homestead/KyBanCaroModal.vue'))
const LacThu9PuzzleModal = lazyOverlay(() => import('./ky-ngo/LacThu9PuzzleModal.vue'))
const KneelCounterOverlay = lazyOverlay(() => import('./ky-ngo/KneelCounterOverlay.vue'))
const SatTranCountdownPill = lazyOverlay(() => import('./ky-ngo/SatTranCountdownPill.vue'))

interface Props {
  relayModalOpen: boolean
  travelModalMode?: 'relay' | 'boat'
  travelZones: readonly WorldZoneDef[]
  unlockedRelayIds: readonly string[]
  unlockedZoneIds?: readonly string[]
  currentZoneId: string
  satKhi: number
  redNameRelayExempt: boolean
  convoyLocked?: boolean
  activeNpcDialog: ActiveNpcDialogState | null
  travelToastKey: string | null
  mountModalOpen?: boolean
  escortModalOpen?: boolean
  activeEscort?: ConvoyEscortSnapshot | null
  playerRealmId?: RealmId
  activeSectId?: string | null
  playerOriginId?: string | null
  v3Contracts?: V3OwnerUiContractsBundle | null
  npcAffinityById?: Readonly<Record<string, number>>
  npcGrantedDialogueNodesById?: Readonly<Record<string, readonly string[]>>
  impartHeartMethodScroll?: (npcId: string, scrollId: string) => { readonly ok: boolean; readonly reason?: string }
  equipment?: EquipmentSlice | null
  m5Snapshot?: M5UiSnapshot | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'travelRelay', relayId: string): void
  (e: 'teleportZone', zoneId: string): void
  (e: 'closeRelays'): void
  (e: 'closeNpcDialog'): void
  (e: 'openProfession'): void
  (e: 'openNpcService', kind: string): void
  (
    e: 'npcGift',
    payload: { npcId: string; materialId: string; newAffinity: number; affinityDelta: number },
  ): void
  (
    e: 'npcDialogueAffinity',
    payload: { npcId: string; nodeId: string; choiceId: string; affinityDelta: number; newAffinity: number },
  ): void
  (e: 'npcSpar', payload: NpcSparRequest): void
  (e: 'npcImpart', payload: { npcId: string; offerId: string; scrollId: string }): void
  (e: 'clearToast'): void
  (e: 'closeMountModal'): void
  (e: 'upgradeMount'): void
  (e: 'selectMount', mountId: string): void
  (e: 'closeEscortModal'): void
  (e: 'startEscort', routeId: ConvoyEscortRouteId): void
  (e: 'abandonEscort'): void
  (e: 'guideZone', zoneId: string): void
  (e: 'guideEscortRoad', zoneId: string, pos: { readonly x: number; readonly y: number }): void
}>()

const hudStore = getActivePinia() ? useWorldHudStore() : null

const resolvedEscortModalOpen = computed(() =>
  props.escortModalOpen !== undefined ? props.escortModalOpen : (hudStore?.escortModalOpen ?? false),
)
const resolvedActiveEscort = computed(() =>
  props.activeEscort !== undefined ? props.activeEscort : (hudStore?.activeEscortConvoy ?? null),
)
const resolvedConvoyLocked = computed(() =>
  Boolean(
    props.convoyLocked ||
      hudStore?.m7Snapshot?.fastTravelLockedByConvoy ||
      hudStore?.activeEscortConvoy?.status === 'in_progress',
  ),
)
const resolvedRealmId = computed<RealmId>(() => props.playerRealmId ?? hudStore?.activeRealmId ?? 'postnatal')
const resolvedSectId = computed(() =>
  props.activeSectId !== undefined ? props.activeSectId : (hudStore?.activeSectId ?? null),
)
const resolvedOriginId = computed<OriginId | null>(() => {
  const raw = props.playerOriginId !== undefined ? props.playerOriginId : (hudStore?.playerOriginId ?? null)
  return raw && (ORIGIN_IDS as readonly string[]).includes(raw) ? (raw as OriginId) : null
})
const resolvedV3Contracts = computed(() =>
  props.v3Contracts !== undefined ? props.v3Contracts : (hudStore?.v3Contracts ?? null),
)
const resolvedCongTuongScore = computed<number>(() => {
  const sixArts = resolvedV3Contracts.value?.sixArtsHomestead?.sixArts as
    | Readonly<Record<string, { score?: number }>>
    | undefined
  return typeof sixArts?.cong_tuong?.score === 'number' ? sixArts.cong_tuong.score : 0
})
const resolvedSelfNeiLi = computed<number>(() => {
  const v = resolvedV3Contracts.value?.automaticRealm?.selfStats?.neiLi
  return typeof v === 'number' ? v : 0
})
const resolvedSelfGenGu = computed<number>(() => {
  const v = resolvedV3Contracts.value?.automaticRealm?.selfStats?.genGu
  return typeof v === 'number' ? v : 0
})
const resolvedActivityEnergy = computed(() =>
  Number(resolvedV3Contracts.value?.hudHeaderAndPools.pools?.activityEnergy ?? 240),
)
const resolvedActivityEnergyMax = computed(() =>
  Number(resolvedV3Contracts.value?.hudHeaderAndPools.pools?.activityEnergyMax ?? 240),
)
const resolvedSilverDailyUsed = computed(() => Number(hudStore?.m4Snapshot?.silverDailyUsed ?? 0))
const resolvedSilverDailyCap = computed(() => Number(hudStore?.m4Snapshot?.silverDailyCap ?? 0))
const resolvedPendingEscrowSilver = computed(() =>
  Number(hudStore?.m4Snapshot?.professionEconomy.silverLedger.pendingEscrowSilver ?? 0),
)
const resolvedNpcAffinity = computed(() => {
  const id = props.activeNpcDialog?.npcId
  if (!id) return 0
  const map = props.npcAffinityById ?? hudStore?.npcAffinityById ?? {}
  return map[id] ?? 0
})
const resolvedGrantedDialogueNodeIds = computed<readonly string[]>(() => {
  const id = props.activeNpcDialog?.npcId
  if (!id) return []
  const map = props.npcGrantedDialogueNodesById ?? hudStore?.npcGrantedDialogueNodesById ?? {}
  return map[id] ?? []
})
const boundImpartScrollPort: ImpartHeartMethodScrollPort = (scrollId) => {
  const npcId = props.activeNpcDialog?.npcId
  if (!npcId || !props.impartHeartMethodScroll) {
    return { ok: false, reason: 'impart_port_unavailable' }
  }
  return props.impartHeartMethodScroll(npcId, scrollId)
}
const resolvedCompletedPrologueStepIds = computed<readonly string[]>(() => {
  const receipts = hudStore?.m5Snapshot?.wuxiaContent.questReceipts
  if (!receipts) return []
  return Object.keys(receipts).filter((key) => key.startsWith('PROLOGUE_'))
})
const resolvedOwnedScrollIds = computed<readonly string[]>(() => {
  const raw = resolvedV3Contracts.value?.xinfaAndSkillBar?.ownedScrollIds
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
})
const resolvedInventoryMaterials = computed<Readonly<Record<string, number>>>(
  () => props.equipment?.materials ?? hudStore?.equipment?.materials ?? {},
)
const resolvedStoryFlags = computed<Readonly<Record<string, boolean>>>(
  () => hudStore?.storyFlags ?? {},
)
const resolvedKyNgoActiveSpawn = computed(() => hudStore?.kyNgoActiveSpawn ?? null)
const resolvedM5Snapshot = computed(() =>
  props.m5Snapshot !== undefined ? props.m5Snapshot : (hudStore?.m5Snapshot ?? null),
)
const resolvedKyNgoModalOpen = computed(() => Boolean(hudStore?.kyNgoModalOpen))
const resolvedKyNgoLastOutcome = computed(() => hudStore?.kyNgoLastOutcome ?? null)
const resolvedLiBaiStoneWallOpen = computed(() => {
  if (!resolvedKyNgoModalOpen.value || resolvedKyNgoLastOutcome.value !== null) return false
  const stepId = resolvedKyNgoActiveSpawn.value?.stepId
  return Boolean(stepId && getKyNgoStepDef(stepId)?.interactionMode === 'stone_wall_24')
})
const resolvedKyNgoCamDaiChallenge = computed(() => hudStore?.kyNgoCamDaiChallenge ?? null)
const resolvedKyNgoKyBanChallenge = computed(() => hudStore?.kyNgoKyBanChallenge ?? null)
const resolvedKyNgoLacThuChallenge = computed(() => hudStore?.kyNgoLacThuChallenge ?? null)
const resolvedKyNgoKneelRitual = computed(() => hudStore?.kyNgoKneelRitual ?? null)
const resolvedKyNgoSatTran = computed(() => hudStore?.kyNgoSatTran ?? null)

function handleKyNgoChoice(choiceId: string): void {
  void getActiveWorldKyNgoController()?.submitChoice(choiceId)
}
function handleKyNgoAbort(): void {
  void getActiveWorldKyNgoController()?.abortAndClose('modal_dismissed')
}
function handleKyNgoCloseOutcome(): void {
  getActiveWorldKyNgoController()?.closeAfterOutcome()
}
function handleKyNgoCamDaiResult(payload: CamDaiChallengeOutcome): void {
  void getActiveWorldKyNgoController()?.completeCamDaiChallenge(payload)
}
function handleKyNgoKyBanResult(payload: KyBanChallengeOutcome): void {
  void getActiveWorldKyNgoController()?.completeKyBanChallenge(payload)
}
function handleKyNgoLacThuComplete(payload: LacThuPuzzleCompletionPayload): void {
  void getActiveWorldKyNgoController()?.completeLacThuPuzzle(payload)
}
function handleKyNgoKneelBow(): void {
  void getActiveWorldKyNgoController()?.handleKneelBow()
}
function handleKyNgoKneelAbort(count: number): void {
  void getActiveWorldKyNgoController()?.abortKneelRitual(count)
}
function forwardTravelRelay(relayId: string): void {
  emit('travelRelay', relayId)
}
function forwardTeleportZone(zoneId: string): void {
  emit('teleportZone', zoneId)
}
function forwardOpenNpcService(kind: string): void {
  emit('openNpcService', kind)
}
function forwardNpcGift(payload: { npcId: string; materialId: string; newAffinity: number; affinityDelta: number }): void {
  emit('npcGift', payload)
}
function forwardNpcDialogueAffinity(
  payload: { npcId: string; nodeId: string; choiceId: string; affinityDelta: number; newAffinity: number },
): void {
  emit('npcDialogueAffinity', payload)
}
function forwardNpcSpar(payload: NpcSparRequest): void {
  emit('npcSpar', payload)
}
function forwardNpcImpart(payload: { npcId: string; offerId: string; scrollId: string }): void {
  emit('npcImpart', payload)
}
function forwardStartEscort(routeId: ConvoyEscortRouteId): void {
  emit('startEscort', routeId)
}
</script>

<template>
  <div class="m3-overlays-layer">
    <RelayTravelModal
      v-if="relayModalOpen"
      :mode="travelModalMode"
      :travel-zones="travelZones"
      :unlocked-relay-ids="unlockedRelayIds"
      :unlocked-zone-ids="unlockedZoneIds ?? hudStore?.unlockedZoneIds ?? []"
      :current-zone-id="currentZoneId"
      :sat-khi="satKhi"
      :red-name-relay-exempt="redNameRelayExempt"
      :convoy-locked="resolvedConvoyLocked"
      :error-key="travelToastKey"
      :story-flags="resolvedStoryFlags"
      :in-combat="Boolean(hudStore?.isInCombat)"
      @travel="forwardTravelRelay"
      @teleport-zone="forwardTeleportZone"
      @close="emit('closeRelays')"
    />

    <NpcDialogOverlay
      v-if="activeNpcDialog"
      :dialog="activeNpcDialog"
      :player-realm-id="resolvedRealmId"
      :active-sect-id="resolvedSectId"
      :player-origin-id="resolvedOriginId"
      :initial-affinity="resolvedNpcAffinity"
      :cong-tuong-score="resolvedCongTuongScore"
      :self-nei-li="resolvedSelfNeiLi"
      :self-gen-gu="resolvedSelfGenGu"
      :granted-dialogue-node-ids="resolvedGrantedDialogueNodeIds"
      :completed-prologue-step-ids="resolvedCompletedPrologueStepIds"
      :owned-scroll-ids="resolvedOwnedScrollIds"
      :inventory-materials="resolvedInventoryMaterials"
      :impart-heart-method-scroll="boundImpartScrollPort"
      @close="emit('closeNpcDialog')"
      @open-profession="emit('openProfession')"
      @open-service="forwardOpenNpcService"
      @gift-given="forwardNpcGift"
      @dialogue-affinity-delta="forwardNpcDialogueAffinity"
      @request-spar="forwardNpcSpar"
      @impart-scroll="forwardNpcImpart"
    />

    <div
      v-if="mountModalOpen && equipment"
      class="ma-phu-modal-wrap"
      @click.self="emit('closeMountModal')"
    >
      <MountMerchantModal
        :equipment="equipment"
        :current-zone-id="currentZoneId"
        @upgrade-mount="emit('upgradeMount')"
        @select-mount="(mountId: string) => emit('selectMount', mountId)"
        @guide-zone="(zoneId: string) => { emit('closeMountModal'); emit('guideZone', zoneId) }"
        @close="emit('closeMountModal')"
      />
    </div>

    <EscortAgencyModal
      v-if="resolvedEscortModalOpen"
      :open="resolvedEscortModalOpen"
      :activity-energy="resolvedActivityEnergy"
      :activity-energy-max="resolvedActivityEnergyMax"
      :player-realm-id="resolvedRealmId"
      :current-zone-id="currentZoneId"
      :active-escort="resolvedActiveEscort"
      :player-silver="equipment?.silver ?? 0"
      :player-origin-id="resolvedOriginId"
      :silver-daily-used="resolvedSilverDailyUsed"
      :silver-daily-cap="resolvedSilverDailyCap"
      :pending-escrow-silver="resolvedPendingEscrowSilver"
      @close="emit('closeEscortModal')"
      @start-escort="forwardStartEscort"
      @abandon-escort="emit('abandonEscort')"
      @guide-escort-road="(zoneId: string, pos: { x: number; y: number }) => emit('guideEscortRoad', zoneId, pos)"
    />

    <KyNgoAmbientToast
      :active-spawn="resolvedKyNgoActiveSpawn"
      :m5-snapshot="resolvedM5Snapshot"
      :current-zone-id="currentZoneId"
    />

    <LiBaiStoneWallModal
      v-if="resolvedLiBaiStoneWallOpen"
      :open="resolvedLiBaiStoneWallOpen"
      :active-spawn="resolvedKyNgoActiveSpawn"
      @choose="handleKyNgoChoice"
      @abort="handleKyNgoAbort"
    />

    <KyNgoDialogueModal
      v-else-if="resolvedKyNgoModalOpen"
      :open="resolvedKyNgoModalOpen"
      :active-spawn="resolvedKyNgoActiveSpawn"
      :outcome="resolvedKyNgoLastOutcome"
      @choose="handleKyNgoChoice"
      @abort="handleKyNgoAbort"
      @close-outcome="handleKyNgoCloseOutcome"
    />

    <CamDaiMinigameModal
      v-if="resolvedKyNgoCamDaiChallenge"
      :challenge-spec="resolvedKyNgoCamDaiChallenge.spec"
      @challenge-result="handleKyNgoCamDaiResult"
    />

    <KyBanCaroModal
      v-if="resolvedKyNgoKyBanChallenge"
      :challenge-spec="resolvedKyNgoKyBanChallenge.spec"
      @challenge-result="handleKyNgoKyBanResult"
    />

    <LacThu9PuzzleModal
      v-if="resolvedKyNgoLacThuChallenge"
      @complete="handleKyNgoLacThuComplete"
    />

    <KneelCounterOverlay
      v-if="resolvedKyNgoKneelRitual"
      :count="resolvedKyNgoKneelRitual.count"
      :target-count="resolvedKyNgoKneelRitual.targetCount"
      @bow="handleKyNgoKneelBow"
      @abort="handleKyNgoKneelAbort"
    />

    <SatTranCountdownPill
      v-if="resolvedKyNgoSatTran?.active"
      :remaining-sec="resolvedKyNgoSatTran.remainingSec"
      :duration-sec="resolvedKyNgoSatTran.durationSec"
    />
  </div>
</template>

<style scoped>
.m3-overlays-layer {
  position: absolute; inset: 0; pointer-events: none;
}
.ma-phu-modal-wrap {
  position: absolute; inset: 0; z-index: 26; pointer-events: auto;
  display: flex; align-items: center; justify-content: center; padding: 14px;
}
</style>
