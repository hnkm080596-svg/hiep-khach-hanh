// 3D world-space interactive encounter spot props synced with WorldScheduleSystem (Phase 1).
// Uses authentic Song-Ming HD-2D diegetic props and subtle antique golden-ink motes (zero neon crystals/rings).

import * as THREE from 'three'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { WuxiaContentSlice } from '@/core/contracts/wuxiaContent'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import {
  encodeKyNgoEncounterTargetId,
  type KyNgoActiveSpawn,
  type KyNgoStepDef,
} from '@/core/ky-ngo/KyNgoContracts'
import type { ActiveEncounterRenderInput, SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  evaluateActiveWorldEncounterSpots,
  resolveEffectiveScheduleState,
  type ActiveWorldEncounterSpot,
  type EffectiveScheduleState,
  type ScheduleTimeOverride,
} from '@/core/world/WorldScheduleSystem'
import {
  buildDiegeticEncounterProp,
  createSharedDiegeticMaterials,
  stepDiegeticMotes,
  type DiegeticMoteCluster,
} from './ws3dDiegeticWorldProps'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import { registerHoverHighlightTarget } from './ws3dHoverHighlight'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import type { TransientKyNgoSpawnVisualInput } from './ws3dTransientKyNgoActorHelper'
import { isKyNgoKneelRitualActiveForZone } from './ws3dKyNgoRitualHelper'

interface EncounterSpotNode {
  readonly encounterId: string
  readonly zoneId: string
  readonly tier: 'common' | 'legendary'
  readonly wx: number
  readonly wz: number
  readonly group: THREE.Group
  readonly hitMesh: THREE.Mesh
  readonly motes: DiegeticMoteCluster
  readonly disposables: { dispose: () => void }[]
}

export class Ws3dEncounterSpotsLayer {
  public readonly root = new THREE.Group()
  private readonly nodes = new Map<string, EncounterSpotNode>()
  private readonly interactiveMeshes: THREE.Mesh[] = []
  private readonly sharedDisposables: { dispose: () => void }[] = []
  private readonly sharedMats = createSharedDiegeticMaterials(this.sharedDisposables)
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private syncGeneration = 0
  private lastSig = ''
  private reflectionExcluder: ((obj: THREE.Object3D) => void) | null = null
  private disposed = false

  private readonly hitGeo = new THREE.CylinderGeometry(0.76, 0.76, 2.25, 8)
  private readonly hitMat = new THREE.MeshBasicMaterial({
    visible: false,
    side: THREE.DoubleSide,
  })

  constructor() {
    this.root.name = 'WS3D_EncounterSpotsLayer'
  }

  public setCoordMapper(mapper: Ws3dCoordMapper): void {
    this.coordMapper = mapper
    this.syncGeneration += 1
    this.lastSig = ''
  }

  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void {
    this.groundHeightFn = fn
    this.syncGeneration += 1
    this.lastSig = ''
  }

  public setReflectionExcluder(fn: ((obj: THREE.Object3D) => void) | null): void {
    this.reflectionExcluder = fn
  }

  public getSyncGeneration(): number {
    return this.syncGeneration
  }

  public syncSpots(spots: readonly ActiveWorldEncounterSpot[]): void {
    if (this.disposed) return
    const sig = spots.map((s) => `${s.encounterId}:${s.zoneId}:${s.position.x}:${s.position.y}:${s.source}`).join('|')
    if (sig === this.lastSig) return
    this.lastSig = sig
    this.clearNodes()

    let idx = 0
    for (const spot of spots) {
      const worldPt = this.coordMapper.coreToWorldXZ(spot.position.x, spot.position.y)
      const groundY = this.groundHeightFn(worldPt.wx, worldPt.wz)
      const group = new THREE.Group()
      group.name = `WS3D_EncounterSpot_${spot.encounterId}`
      group.position.set(worldPt.wx, groundY, worldPt.wz)

      const nodeDisposables: { dispose: () => void }[] = []
      const built = buildDiegeticEncounterProp(
        spot.markerKind,
        spot.tier,
        this.sharedMats,
        nodeDisposables,
        idx * 1.9 + spot.position.x * 0.01,
      )
      group.add(built.group)

      const hitMesh = new THREE.Mesh(this.hitGeo, this.hitMat)
      hitMesh.position.y = 1.12
      hitMesh.userData = {
        interactiveKind: 'encounterSpot',
        targetId: spot.encounterId,
        ws3dHideInReflection: true,
      }
      registerHoverHighlightTarget(hitMesh, built.group)
      group.add(hitMesh)
      this.reflectionExcluder?.(hitMesh)
      for (const m of built.motes.items) { m.mesh.userData.ws3dDynamicMatrix = true; this.reflectionExcluder?.(m.mesh) }
      freezeWs3dStaticSubtree(group)

      this.root.add(group)
      this.interactiveMeshes.push(hitMesh)
      this.nodes.set(spot.encounterId, {
        encounterId: spot.encounterId,
        zoneId: spot.zoneId,
        tier: spot.tier,
        wx: worldPt.wx,
        wz: worldPt.wz,
        group,
        hitMesh,
        motes: built.motes,
        disposables: nodeDisposables,
      })
      idx += 1
    }
  }

  public update(elapsedSec: number): void {
    if (this.disposed || this.nodes.size === 0) return
    const clusters: DiegeticMoteCluster[] = []
    for (const node of this.nodes.values()) {
      clusters.push(node.motes)
    }
    stepDiegeticMotes(clusters, elapsedSec)
  }

  public getInteractiveMeshes(): readonly THREE.Mesh[] {
    return this.interactiveMeshes
  }

  public getActiveSpotIds(): readonly string[] {
    return [...this.nodes.keys()]
  }

  private clearNodes(): void {
    this.interactiveMeshes.length = 0
    for (const node of this.nodes.values()) {
      node.group.parent?.remove(node.group)
      for (const d of node.disposables) d.dispose()
    }
    this.nodes.clear()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearNodes()
    for (const d of this.sharedDisposables) d.dispose()
    this.sharedDisposables.length = 0
    this.hitGeo.dispose()
    this.hitMat.dispose()
    this.root.parent?.remove(this.root)
  }
}

interface ScheduleSyncMemo {
  fastSig: string
  fullSig: string
}

const scheduleSyncMemoMap = new WeakMap<Ws3dEncounterSpotsLayer, ScheduleSyncMemo>()

function resolveActiveKyNgoInput(
  coordinator: SessionCoordinator,
  zoneId: string,
): TransientKyNgoSpawnVisualInput | null {
  const readonlyFn = (
    coordinator as {
      getActiveKyNgoSpawnReadonly?: () =>
        | KyNgoActiveSpawn
        | { readonly activeSpawn: KyNgoActiveSpawn | null; readonly activeStepDef?: KyNgoStepDef | null }
        | null
    }
  ).getActiveKyNgoSpawnReadonly
  if (typeof readonlyFn === 'function') {
    const raw = readonlyFn.call(coordinator)
    if (!raw) return null
    const spawn = 'activeSpawn' in raw ? raw.activeSpawn : raw
    if (!spawn || spawn.zoneId !== zoneId) return null
    const step = ('activeStepDef' in raw ? raw.activeStepDef : undefined) ?? getKyNgoStepDef(spawn.stepId)
    return step ? { spawn, step } : null
  }
  const kyNgoSnap = coordinator.getKyNgoSnapshot?.()
  if (!kyNgoSnap?.activeSpawn || kyNgoSnap.activeSpawn.zoneId !== zoneId) return null
  const step = kyNgoSnap.activeStepDef ?? getKyNgoStepDef(kyNgoSnap.activeSpawn.stepId)
  return step ? { spawn: kyNgoSnap.activeSpawn, step } : null
}

function buildLightweightWuxiaSlice(
  renderInput: ActiveEncounterRenderInput,
): Pick<WuxiaContentSlice, 'questReceipts' | 'randomEncounters'> {
  return {
    questReceipts: {},
    randomEncounters: {
      commonDayBucket: 0,
      commonClaimedToday: renderInput.commonClaimedToday,
      lifetimeCommonClaimedCount: renderInput.commonClaimedToday,
      lastZoneRollCheckAtMs: 0,
      legendaryPityScore: 0,
      lastLegendaryTriggerAtMs: 0,
      activeEncounter: renderInput.activeRandom,
      claimedServerWindowIds: renderInput.serverWide.claimedByPlayer
        ? [renderInput.serverWide.windowId]
        : [],
    },
  }
}

function buildScheduleFastSig(params: {
  readonly zoneId: string
  readonly scheduleState: EffectiveScheduleState
  readonly zoneSafeSpawn?: WorldPoint
  readonly syncGen: number
  readonly commonClaimedToday: number
  readonly activeRandomId: string
  readonly activeRandomZone: string
  readonly activeRandomExpired: boolean
  readonly swWindowId: string
  readonly swPhase: string
  readonly swClaimed: boolean
  readonly swZoneId: string
  readonly swEncounterId: string
  readonly kyNgoSig: string
}): string {
  const safeKey = params.zoneSafeSpawn
    ? `${Math.round(params.zoneSafeSpawn.x)}:${Math.round(params.zoneSafeSpawn.y)}`
    : ''
  return [
    params.zoneId,
    params.scheduleState.summary.shichenId,
    params.scheduleState.overrideMode,
    params.scheduleState.activeWeather,
    safeKey,
    params.syncGen,
    params.commonClaimedToday,
    params.activeRandomId,
    params.activeRandomZone,
    params.activeRandomExpired ? 1 : 0,
    params.swWindowId,
    params.swPhase,
    params.swClaimed ? 1 : 0,
    params.swZoneId,
    params.swEncounterId,
    params.kyNgoSig,
  ].join('|')
}

function buildTransientKyNgoSpot(activeKyNgo: TransientKyNgoSpawnVisualInput): ActiveWorldEncounterSpot {
  return {
    encounterId: encodeKyNgoEncounterTargetId(activeKyNgo.spawn.stepId),
    tier: 'legendary',
    zoneId: activeKyNgo.spawn.zoneId,
    position: {
      x: activeKyNgo.spawn.position.x + 36,
      y: activeKyNgo.spawn.position.y + 8,
    },
    validShichenIds: ['ty'],
    markerKind: activeKyNgo.step.propKind,
    npcPackId: activeKyNgo.step.npcPackId,
    nameKey: activeKyNgo.step.titleKey,
    interactRadiusPx: 155,
    source: 'server_wide',
  }
}

interface KyNgoSyncVisibility {
  readonly activeKyNgo: TransientKyNgoSpawnVisualInput | null
  readonly hideActor: boolean
  readonly hideSpot: boolean
  readonly sig: string
}

function resolveKyNgoVisibility(
  coordinator: SessionCoordinator,
  zoneId: string,
  snapshot: WorldCombatStateSnapshot,
): KyNgoSyncVisibility {
  const activeKyNgo = resolveActiveKyNgoInput(coordinator, zoneId)
  if (!activeKyNgo) {
    return { activeKyNgo: null, hideActor: true, hideSpot: true, sig: '' }
  }
  const mode = activeKyNgo.step.interactionMode
  const hideKneel = mode === 'kneel_100' && isKyNgoKneelRitualActiveForZone(zoneId)
  const hideSat = mode === 'sat_tran_8c' && Boolean(snapshot.bacMinhSatTran?.active)
  const hideDuel = mode === 'boss_duel_9d' && Boolean(coordinator.getActiveKyNgoCombatTrial?.())
  const isMonolith = mode === 'stone_wall_24' || mode === 'boss_duel_9d'
  const hideSpot = hideSat || hideDuel
  const hideActor = hideKneel || hideSpot || isMonolith
  const posSig = `${Math.round(activeKyNgo.spawn.position.x)}:${Math.round(activeKyNgo.spawn.position.y)}`
  const sig = `${activeKyNgo.spawn.spawnId}:${activeKyNgo.spawn.stepId}:${posSig}:${activeKyNgo.spawn.engaged ? 1 : 0}:${hideActor ? 1 : 0}:${hideSpot ? 1 : 0}`
  return { activeKyNgo, hideActor, hideSpot, sig }
}

interface ResolvedSyncPayload {
  readonly fastSig: string
  readonly fullSig: string
  readonly wuxiaSlice: Pick<WuxiaContentSlice, 'questReceipts' | 'randomEncounters'> | null
  readonly swTargetZoneId: string | null
  readonly swEncounterId: string | null
  readonly swPhase: 'idle' | 'rumor' | 'active' | null
  readonly swWindowId: string | null
  readonly swClaimed: boolean
}

function buildPayloadFromRenderOrM5(
  coordinator: SessionCoordinator,
  zoneId: string,
  scheduleState: EffectiveScheduleState,
  zoneSafeSpawn: WorldPoint | undefined,
  syncGen: number,
  kyNgoSig: string,
  nowMs: number | undefined,
  renderInput: ActiveEncounterRenderInput | undefined,
): ResolvedSyncPayload {
  if (renderInput) {
    const fastSig = buildRenderInputFastSig(
      renderInput,
      zoneId,
      scheduleState,
      zoneSafeSpawn,
      syncGen,
      kyNgoSig,
      nowMs,
    )
    const sw = renderInput.serverWide
    return {
      fastSig,
      fullSig: fastSig,
      wuxiaSlice: buildLightweightWuxiaSlice(renderInput),
      swTargetZoneId: sw.targetZoneId,
      swEncounterId: sw.encounterId,
      swPhase: sw.phase,
      swWindowId: sw.windowId,
      swClaimed: Boolean(sw.claimedByPlayer),
    }
  }
  const m5 = coordinator.getM5Snapshot?.()
  const sw = m5?.serverWideEncounter
  const activeRandom = m5?.wuxiaContent?.randomEncounters?.activeEncounter
  const commonClaimedToday = m5?.wuxiaContent?.randomEncounters?.commonClaimedToday ?? 0
  const fastSig = buildScheduleFastSig({
    zoneId,
    scheduleState,
    zoneSafeSpawn,
    syncGen,
    commonClaimedToday,
    activeRandomId: activeRandom?.encounterId ?? '',
    activeRandomZone: activeRandom?.zoneId ?? '',
    activeRandomExpired: Boolean(activeRandom && nowMs !== undefined && nowMs >= activeRandom.expiresAtMs),
    swWindowId: sw?.windowId ?? '',
    swPhase: sw?.phase ?? '',
    swClaimed: Boolean(sw?.claimedByPlayer),
    swZoneId: sw?.targetZoneId ?? '',
    swEncounterId: sw?.encounterId ?? '',
    kyNgoSig,
  })
  const wuxiaSlice = m5?.wuxiaContent ?? null
  const receiptCount = wuxiaSlice ? Object.keys(wuxiaSlice.questReceipts).length : 0
  const claimedWinCount = wuxiaSlice ? wuxiaSlice.randomEncounters.claimedServerWindowIds.length : 0
  return {
    fastSig,
    fullSig: `${fastSig}|r:${receiptCount}|w:${claimedWinCount}`,
    wuxiaSlice,
    swTargetZoneId: sw?.targetZoneId ?? null,
    swEncounterId: sw?.encounterId ?? null,
    swPhase: sw?.phase ?? null,
    swWindowId: sw?.windowId ?? null,
    swClaimed: Boolean(sw?.claimedByPlayer),
  }
}

function buildRenderInputFastSig(
  renderInput: ActiveEncounterRenderInput,
  zoneId: string,
  scheduleState: EffectiveScheduleState,
  zoneSafeSpawn: WorldPoint | undefined,
  syncGen: number,
  kyNgoSig: string,
  nowMs: number | undefined,
): string {
  const activeRandom = renderInput.activeRandom
  return buildScheduleFastSig({
    zoneId,
    scheduleState,
    zoneSafeSpawn,
    syncGen,
    commonClaimedToday: renderInput.commonClaimedToday,
    activeRandomId: activeRandom?.encounterId ?? '',
    activeRandomZone: activeRandom?.zoneId ?? '',
    activeRandomExpired: Boolean(activeRandom && nowMs !== undefined && nowMs >= activeRandom.expiresAtMs),
    swWindowId: renderInput.serverWide.windowId,
    swPhase: renderInput.serverWide.phase,
    swClaimed: Boolean(renderInput.serverWide.claimedByPlayer),
    swZoneId: renderInput.serverWide.targetZoneId,
    swEncounterId: renderInput.serverWide.encounterId,
    kyNgoSig,
  })
}

export interface HostScheduleSyncInput {
  readonly coordinator: SessionCoordinator
  readonly encounterSpots: Ws3dEncounterSpotsLayer
  readonly zoneId: string
  readonly zoneSafeSpawn?: WorldPoint
  readonly snapshot: WorldCombatStateSnapshot
  readonly timeOfDayMode: ScheduleTimeOverride
  readonly activeWeather: string
  readonly actorLayer?: {
    setTransientKyNgoSpawn(spawn: TransientKyNgoSpawnVisualInput | null): void
  }
}

export function syncHostScheduleAndEncounters(input: HostScheduleSyncInput): EffectiveScheduleState {
  const scheduleState = resolveEffectiveScheduleState({
    worldTimeOfDay01: input.snapshot.worldTimeOfDay01,
    worldDayCount: input.snapshot.worldDayCount,
    timeOfDayOverride: input.timeOfDayMode,
    activeWeather: input.activeWeather,
  })
  const nowMs = input.coordinator.timeAuthority?.now?.()
  const renderInput = input.coordinator.getActiveEncounterRenderInput?.()
  const kyNgoVis = resolveKyNgoVisibility(input.coordinator, input.zoneId, input.snapshot)
  const memo = scheduleSyncMemoMap.get(input.encounterSpots)
  const syncGen = input.encounterSpots.getSyncGeneration()

  const payload = buildPayloadFromRenderOrM5(
    input.coordinator,
    input.zoneId,
    scheduleState,
    input.zoneSafeSpawn,
    syncGen,
    kyNgoVis.sig,
    nowMs,
    renderInput,
  )
  if (memo && memo.fullSig === payload.fullSig) {
    input.encounterSpots.update(input.snapshot.simElapsedSeconds)
    return scheduleState
  }

  input.actorLayer?.setTransientKyNgoSpawn(kyNgoVis.hideActor ? null : kyNgoVis.activeKyNgo)
  const baseSpots = evaluateActiveWorldEncounterSpots({
    zoneId: input.zoneId,
    scheduleState,
    wuxiaSlice: payload.wuxiaSlice,
    serverWideTargetZoneId: payload.swTargetZoneId,
    serverWideEncounterId: payload.swEncounterId,
    serverWidePhase: payload.swPhase,
    serverWideWindowId: payload.swWindowId,
    serverWideClaimedByPlayer: payload.swClaimed,
    nowMs,
    zoneSafeSpawn: input.zoneSafeSpawn,
  })
  const activeSpots: ActiveWorldEncounterSpot[] =
    kyNgoVis.activeKyNgo && !kyNgoVis.hideSpot
      ? [...baseSpots, buildTransientKyNgoSpot(kyNgoVis.activeKyNgo)]
      : [...baseSpots]
  input.encounterSpots.syncSpots(activeSpots)
  scheduleSyncMemoMap.set(input.encounterSpots, {
    fastSig: payload.fastSig,
    fullSig: payload.fullSig,
  })
  input.encounterSpots.update(input.snapshot.simElapsedSeconds)
  return scheduleState
}
