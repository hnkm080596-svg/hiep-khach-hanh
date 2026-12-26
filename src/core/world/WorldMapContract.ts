// Clean world map and navigation contracts shared by gameplay runtime and Map Creation Studio.

import type { ElementType } from '../foundation/element'
import type { PortalId, ZoneId } from '../foundation/ids'
import type { WorldDirection, WorldPoint } from '../foundation/spatial25d'

export type WorldRegionCategory = 'town' | 'wilderness' | 'convoy_road' | 'sect_hub' | 'homestead'

export type WorldNpcRole =
  | 'merchant'
  | 'breakthrough_gate'
  | 'sect_envoy'
  | 'sect_elder'
  | 'profession_master'
  | 'beggar_intel'
  | 'magistrate'
  | 'relay_station'

export interface WorldNpcPlacementDef {
  readonly npcId: string
  readonly nameKey: string
  readonly role: WorldNpcRole
  readonly position: WorldPoint
  readonly interactRadiusPx: number
  readonly sectId?: string
  readonly professionElement?: ElementType
  readonly requiredSectId?: string
  readonly dialogKey: string
}

export interface WorldLandmarkPlacementDef {
  readonly landmarkId: string
  readonly nameKey: string
  readonly position: WorldPoint
  readonly interactRadiusPx: number
  readonly requiredSectId?: string
}

export interface World25dFootprintDef {
  readonly radiusX: number
  readonly radiusY: number
}

export interface WalkablePolygonDef {
  readonly id: string
  readonly points: readonly (readonly [number, number])[]
}

export interface WorldTerrainChunkDef {
  readonly id: string
  readonly row: number
  readonly col: number
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly textureUrl: string
}

export interface RectCollider {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface ZonePortalDef {
  readonly id: PortalId
  readonly zoneId: ZoneId
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly label: string
  readonly targetZoneId: ZoneId
  readonly targetSpawn: WorldPoint
  readonly arrowDirection: WorldDirection
  readonly requiredStoryFlag?: string
  readonly lockedHint?: string
  readonly portalVisualStyle?: 'pathway' | 'boat'
}

export interface WorldRelayStationDef {
  readonly id: string
  readonly label: string
  readonly position: WorldPoint
}

export interface WorldIslandSpotDef {
  readonly spotId: string
  readonly kind: 'duong_thanh' | 'luc_nghe'
  readonly position: WorldPoint
  readonly interactRadiusPx: number
}

export interface WorldZoneGroundManifestDef {
  readonly zoneId: ZoneId
  readonly slug: string
  readonly sourceWidth: number
  readonly sourceHeight: number
  readonly terrainBaseUrl: string
  readonly terrainChunks: readonly WorldTerrainChunkDef[]
  readonly actorFoot: World25dFootprintDef
  readonly plannerFoot: World25dFootprintDef
  readonly walkableSurfaces: readonly WalkablePolygonDef[]
  readonly walkableObstacles: readonly WalkablePolygonDef[]
}

export interface WorldZoneDef {
  readonly id: ZoneId
  readonly name: string
  readonly subtitle: string
  readonly description: string
  readonly isSafeZone: boolean
  // 0-based zone tier used to derive exponential K_zone = base * 10^zoneTierIndex.
  readonly zoneTierIndex: number
  readonly mapCoordinates: WorldPoint
  readonly width: number
  readonly height: number
  readonly pxPerMeter?: number
  readonly safeSpawn: WorldPoint
  readonly defaultUnlocked: boolean
  readonly unlockStoryFlag?: string
  readonly regionCategory?: WorldRegionCategory
  readonly taxPunishExemptForEvilSect?: boolean
  readonly colliders: readonly RectCollider[]
  readonly portals: readonly ZonePortalDef[]
  readonly relayStations: readonly WorldRelayStationDef[]
  readonly npcPlacements?: readonly WorldNpcPlacementDef[]
  readonly landmarks?: readonly WorldLandmarkPlacementDef[]
  readonly islandSpots?: readonly WorldIslandSpotDef[]
}

export interface PlayerWorldState {
  currentZoneId: ZoneId
  position: WorldPoint
  facing: WorldDirection
  unlockedZoneIds: ZoneId[]
  unlockedRelayStationIds: string[]
  storyFlags: Record<string, boolean>
}

export interface WorldActionOutcome {
  readonly ok: boolean
  readonly reason?: string
}

export interface ZoneWalkabilityPort {
  isPointBlocked(
    zoneId: ZoneId,
    x: number,
    y: number,
    padding?: number,
    storyFlags?: Readonly<Record<string, boolean>>,
  ): boolean
}
