// Invisible raycast hit targets for portals, relays, resource nodes, island spots, and boats,
// paired with Song-Ming HD-2D diegetic world props (zero neon floor rings or floating diamond icons).

import * as THREE from 'three'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'
import { getFishingDocksForZone } from '@/data/world/fishingDockCatalog'
import { getIncenseShrinesForZone } from '@/data/world/incenseShrineCatalog'
import { populateZoneDiegeticWorldProps } from './ws3dDiegeticWorldProps'
import { registerHoverHighlightTarget } from './ws3dHoverHighlight'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

export type ZoneInteractiveMarkerKind = 'portal' | 'relay' | 'resourceNode' | 'boat' | 'islandSpot' | 'incenseShrine' | 'fishingDock'

export interface BoatInteractiveMarkerSpot {
  readonly id: string
  readonly wx: number
  readonly wz: number
  readonly wy?: number
}

const RELAY_STELE_NAMES: ReadonlySet<string> = new Set([
  'Relay_StoneStele',
  'Stele_Relay_Monument',
])

function findRelaySteleVisualGroup(zoneGroup: THREE.Group, relayWx: number, relayWz: number): THREE.Object3D | null {
  let best: THREE.Object3D | null = null
  let bestDist = 5.5
  const wp = new THREE.Vector3()
  zoneGroup.traverse((obj) => {
    if (obj === zoneGroup || obj.name.startsWith('Stele_RQ_')) return
    const isNamedStele = RELAY_STELE_NAMES.has(obj.name)
    const hasSteleSlotChild =
      obj instanceof THREE.Group &&
      obj.children.some((c) => (c.userData as { ws3dMeshSlot?: string } | undefined)?.ws3dMeshSlot === 'cm_relay_stone_stele')
    if (!isNamedStele && !hasSteleSlotChild) return
    obj.getWorldPosition(wp)
    const dist = Math.hypot(wp.x - relayWx, wp.z - relayWz)
    if (dist <= bestDist) {
      bestDist = dist
      best = obj
    }
  })
  return best
}

type HitTargetFn = (
  wx: number,
  wz: number,
  kind: ZoneInteractiveMarkerKind,
  targetId: string,
  heightM: number,
  baseY?: number,
) => void

function registerRelayAndBoatTargets(
  zoneGroup: THREE.Group,
  zoneDef: WorldZoneDef,
  boatSpots: readonly BoatInteractiveMarkerSpot[],
  coordMapper: Ws3dCoordMapper,
  addHitTarget: HitTargetFn,
): {
  readonly steleHighlightByRelayId: ReadonlyMap<string, THREE.Object3D>
  readonly boatHighlightById: ReadonlyMap<string, THREE.Object3D>
} {
  const steleHighlightByRelayId = new Map<string, THREE.Object3D>()
  const boatHighlightById = new Map<string, THREE.Object3D>()
  const wp = new THREE.Vector3()
  for (const relay of zoneDef.relayStations) {
    const pos = coordMapper.coreToWorldXZ(relay.position.x, relay.position.y)
    const steleObj = findRelaySteleVisualGroup(zoneGroup, pos.wx, pos.wz)
    if (steleObj) {
      steleObj.getWorldPosition(wp)
      steleHighlightByRelayId.set(relay.id, steleObj)
      addHitTarget(wp.x, wp.z, 'relay', relay.id, 2.25, wp.y)
    } else {
      addHitTarget(pos.wx, pos.wz, 'relay', relay.id, 1.85)
    }
  }
  if (!isDungeonInstanceZoneId(zoneDef.id)) {
    for (const boat of boatSpots) {
      const boatObj = zoneGroup.getObjectByName(boat.id)
      if (boatObj) boatHighlightById.set(boat.id, boatObj)
      addHitTarget(boat.wx, boat.wz, 'boat', boat.id, 1.8, boat.wy)
    }
  }
  return { steleHighlightByRelayId, boatHighlightById }
}

function bindInteractiveHoverGroups(
  interactive: readonly THREE.Mesh[],
  hoverGroups: ReadonlyMap<string, THREE.Object3D>,
  steleHighlightByRelayId: ReadonlyMap<string, THREE.Object3D>,
  boatHighlightById: ReadonlyMap<string, THREE.Object3D>,
): void {
  for (const hitTarget of interactive) {
    const data = hitTarget.userData as { interactiveKind?: string; targetId?: string }
    const id = data.targetId ?? ''
    const propGroup = data.interactiveKind && id ? hoverGroups.get(`${data.interactiveKind}:${id}`) : undefined
    const fallbackGroup =
      data.interactiveKind === 'relay'
        ? steleHighlightByRelayId.get(id)
        : data.interactiveKind === 'boat'
          ? boatHighlightById.get(id)
          : undefined
    const highlightRoot = propGroup ?? fallbackGroup
    if (!highlightRoot) continue
    registerHoverHighlightTarget(hitTarget, highlightRoot)
    for (const child of hitTarget.children) registerHoverHighlightTarget(child, highlightRoot)
  }
  for (const boatObj of boatHighlightById.values()) {
    boatObj.traverse((child) => {
      if (child instanceof THREE.Mesh) registerHoverHighlightTarget(child, boatObj)
    })
  }
}

export function buildZoneInteractiveMarkers(
  zoneGroup: THREE.Group,
  zoneDef: WorldZoneDef,
  resourceNodes: readonly SharedResourceNodeDef[],
  getGroundHeight: (wx: number, wz: number) => number,
  disposables: { dispose: () => void }[],
  coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
  boatSpots: readonly BoatInteractiveMarkerSpot[] = [],
): THREE.Mesh[] {
  const interactive: THREE.Mesh[] = []
  const hitDiscGeo = new THREE.CircleGeometry(1.05, 16)
  hitDiscGeo.rotateX(-Math.PI / 2)
  const hitVolumeGeo = new THREE.CylinderGeometry(0.76, 0.86, 1.95, 8)
  const hitMat = new THREE.MeshBasicMaterial({
    visible: false,
    side: THREE.DoubleSide,
  })
  disposables.push(hitDiscGeo, hitVolumeGeo, hitMat)

  const addHitTarget = (
    wx: number,
    wz: number,
    kind: ZoneInteractiveMarkerKind,
    targetId: string,
    heightM: number,
    baseY?: number,
  ): void => {
    const groundY = typeof baseY === 'number' ? Math.max(getGroundHeight(wx, wz), baseY) : getGroundHeight(wx, wz)
    const hitVolume = new THREE.Mesh(hitVolumeGeo, hitMat)
    hitVolume.scale.set(1, Math.max(0.55, heightM / 1.95), 1)
    hitVolume.position.set(wx, groundY + heightM * 0.5, wz)
    hitVolume.userData = { interactiveKind: kind, targetId, ws3dHideInReflection: true }

    const hitDisc = new THREE.Mesh(hitDiscGeo, hitMat)
    hitDisc.position.set(0, -heightM * 0.5 + 0.04, 0)
    hitDisc.userData = { interactiveKind: kind, targetId, ws3dHideInReflection: true }
    hitVolume.add(hitDisc)
    freezeWs3dStaticSubtree(hitVolume)

    zoneGroup.add(hitVolume)
    interactive.push(hitVolume)
  }

  zoneGroup.updateMatrixWorld(true)

  for (const portal of zoneDef.portals) {
    const pos = coordMapper.coreToWorldXZ(portal.x, portal.y)
    addHitTarget(pos.wx, pos.wz, 'portal', portal.id, 2.15)
  }
  const { steleHighlightByRelayId, boatHighlightById } = registerRelayAndBoatTargets(
    zoneGroup,
    zoneDef,
    boatSpots,
    coordMapper,
    addHitTarget,
  )
  for (const node of resourceNodes) {
    if (node.zoneId !== zoneDef.id) continue
    const pos = coordMapper.coreToWorldXZ(node.position.x, node.position.y)
    addHitTarget(pos.wx, pos.wz, 'resourceNode', node.nodeId, 1.15)
  }
  for (const spot of zoneDef.islandSpots ?? []) {
    const pos = coordMapper.coreToWorldXZ(spot.position.x, spot.position.y)
    addHitTarget(pos.wx, pos.wz, 'islandSpot', spot.spotId, 1.75)
  }
  for (const shrine of getIncenseShrinesForZone(zoneDef.id)) {
    const pos = coordMapper.coreToWorldXZ(shrine.position.x, shrine.position.y)
    addHitTarget(pos.wx, pos.wz, 'incenseShrine', shrine.shrineId, 1.75)
  }
  for (const dock of getFishingDocksForZone(zoneDef.id)) {
    const pos = coordMapper.coreToWorldXZ(dock.position.x, dock.position.y)
    addHitTarget(pos.wx, pos.wz, 'fishingDock', dock.dockId, 1.55)
  }

  const hoverGroups = populateZoneDiegeticWorldProps({
    zoneGroup,
    zoneDef,
    resourceNodes,
    getGroundHeight,
    disposables,
    coordMapper,
  })
  bindInteractiveHoverGroups(interactive, hoverGroups, steleHighlightByRelayId, boatHighlightById)

  return interactive
}

function filterPlayableBoatSpots<T extends BoatInteractiveMarkerSpot>(
  boats: readonly T[],
  bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
): BoatInteractiveMarkerSpot[] {
  const out: BoatInteractiveMarkerSpot[] = []
  for (const b of boats) {
    if (b.wx < bounds.minX || b.wx > bounds.maxX || b.wz < bounds.minZ || b.wz > bounds.maxZ) continue
    if (out.some((p) => Math.hypot(p.wx - b.wx, p.wz - b.wz) < 3.0)) continue
    out.push(b)
  }
  return out
}

export function buildProtoInteractiveMarkersWithBoats(input: {
  readonly zoneRoot: THREE.Group
  readonly zoneDef: WorldZoneDef
  readonly playableBoundsM: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
  readonly boatPositions: readonly BoatInteractiveMarkerSpot[]
  readonly boatMeshes: readonly THREE.Mesh[]
  readonly suppressBoats: boolean
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly disposables: { dispose: () => void }[]
  readonly coordMapper: Ws3dCoordMapper
  readonly resourceNodes: readonly SharedResourceNodeDef[]
}): THREE.Mesh[] {
  const spots = input.suppressBoats ? [] : filterPlayableBoatSpots(input.boatPositions, input.playableBoundsM)
  const markers = buildZoneInteractiveMarkers(
    input.zoneRoot, input.zoneDef, input.resourceNodes, input.getGroundHeight, input.disposables, input.coordMapper, spots,
  )
  return input.suppressBoats ? markers : [...markers, ...input.boatMeshes]
}
