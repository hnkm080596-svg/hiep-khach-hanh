// 3D anatomical character socket resolution and front/back depth sorting in 2.5D space.

import {
  composeSpatialFrames,
  createSpatialFrame3D,
  localPointToWorld,
} from '../math/spatialFrame3D'
import type {
  Camera25DProjectionConfig,
  ChiralitySign,
  ReadonlyLocalVec3,
  ReadonlyWorldVec3,
  ScreenPoint2D,
  SpatialBasis3D,
  WorldVec3,
} from '../types/spatialTypes'
import { projectWorldToScreen } from './camera25dProjector'
import { PROJECTION_PRESETS } from './projectionPresets'

export type CanonicalActorSocketId =
  | 'foot_ground'
  | 'root_shadow'
  | 'pelvis'
  | 'torso_center'
  | 'chest'
  | 'hand_main'
  | 'hand_off'
  | 'weapon_origin'
  | 'weapon_tip'
  | 'head_top'
  | 'overhead_ui'
  | 'back_aura'
  | 'front_slash'

export type VfxDepthOcclusionPolicy =
  | 'ground_decal_under_shadow'
  | 'ground_shockwave_over_shadow'
  | 'behind_actor_body'
  | 'socket_natural_3d'
  | 'in_front_of_actor_body'
  | 'aerial_canopy_overlay'

export interface ActorSocketSpec3D {
  readonly socketId: CanonicalActorSocketId | string
  readonly localOffset: ReadonlyLocalVec3
  readonly localYawOffsetRad?: number
  readonly localPitchOffsetRad?: number
  readonly localRollOffsetRad?: number
  readonly defaultOcclusionPolicy: VfxDepthOcclusionPolicy
}

const DEFAULT_ACTOR_SOCKET_CATALOG_3D: Readonly<
  Record<CanonicalActorSocketId, ActorSocketSpec3D>
> = {
  foot_ground: {
    socketId: 'foot_ground',
    localOffset: { x: 0, y: 0, z: 0 },
    defaultOcclusionPolicy: 'ground_shockwave_over_shadow',
  },
  root_shadow: {
    socketId: 'root_shadow',
    localOffset: { x: 0, y: 0, z: 0 },
    defaultOcclusionPolicy: 'ground_decal_under_shadow',
  },
  pelvis: {
    socketId: 'pelvis',
    localOffset: { x: 0, y: 0, z: 22 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  torso_center: {
    socketId: 'torso_center',
    localOffset: { x: 0, y: 0, z: 34 },
    defaultOcclusionPolicy: 'in_front_of_actor_body',
  },
  chest: {
    socketId: 'chest',
    localOffset: { x: 6, y: 0, z: 42 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  hand_main: {
    socketId: 'hand_main',
    localOffset: { x: 16, y: 12, z: 38 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  hand_off: {
    socketId: 'hand_off',
    localOffset: { x: 14, y: -12, z: 36 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  weapon_origin: {
    socketId: 'weapon_origin',
    localOffset: { x: 20, y: 14, z: 40 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  weapon_tip: {
    socketId: 'weapon_tip',
    localOffset: { x: 46, y: 14, z: 44 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
  head_top: {
    socketId: 'head_top',
    localOffset: { x: 0, y: 0, z: 64 },
    defaultOcclusionPolicy: 'in_front_of_actor_body',
  },
  overhead_ui: {
    socketId: 'overhead_ui',
    localOffset: { x: 0, y: 0, z: 82 },
    defaultOcclusionPolicy: 'aerial_canopy_overlay',
  },
  back_aura: {
    socketId: 'back_aura',
    localOffset: { x: -10, y: 0, z: 34 },
    defaultOcclusionPolicy: 'behind_actor_body',
  },
  front_slash: {
    socketId: 'front_slash',
    localOffset: { x: 24, y: 0, z: 36 },
    defaultOcclusionPolicy: 'socket_natural_3d',
  },
}

export interface ActorHostState25D {
  readonly worldPosition: ReadonlyWorldVec3
  readonly facingYawRad: number
  readonly pitchRad?: number
  readonly rollRad?: number
  readonly scale?: number | Partial<ReadonlyLocalVec3>
  readonly chirality?: ChiralitySign
  readonly visualFootOffsetY?: number
  readonly screenFootOffsetY?: number
  readonly worldFootOffsetY?: number
  readonly actorRenderDepth?: number
}

export interface ResolvedActorSocket25D {
  readonly socketId: string
  readonly worldPosition: WorldVec3
  readonly socketFrame3D: SpatialBasis3D
  readonly screenPosition: ScreenPoint2D
  readonly groundShadowScreenPosition: ScreenPoint2D
  readonly relativeGroundYToActor: number
  readonly isInFrontOfActorBody: boolean
  readonly depthSortKey: number
}

export function resolveActorSocket25D(
  actor: ActorHostState25D,
  socketOrId: CanonicalActorSocketId | ActorSocketSpec3D,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  occlusionPolicyOverride?: VfxDepthOcclusionPolicy,
): ResolvedActorSocket25D {
  const spec: ActorSocketSpec3D =
    typeof socketOrId === 'string'
      ? DEFAULT_ACTOR_SOCKET_CATALOG_3D[socketOrId]
      : socketOrId

  const footWorldOrigin: WorldVec3 = {
    x: actor.worldPosition.x,
    y: actor.worldPosition.y + (actor.worldFootOffsetY ?? 0),
    z: actor.worldPosition.z,
  }
  const screenFootOffsetPx = actor.screenFootOffsetY ?? actor.visualFootOffsetY ?? 0

  const actorFrame = createSpatialFrame3D({
    origin: footWorldOrigin,
    yawRad: actor.facingYawRad,
    pitchRad: actor.pitchRad ?? 0,
    rollRad: actor.rollRad ?? 0,
    scale: actor.scale ?? 1,
    chirality: actor.chirality ?? 1,
  })

  const childSocketLocalFrame = createSpatialFrame3D({
    origin: spec.localOffset,
    yawRad: spec.localYawOffsetRad ?? 0,
    pitchRad: spec.localPitchOffsetRad ?? 0,
    rollRad: spec.localRollOffsetRad ?? 0,
    scale: 1,
    chirality: 1,
  })

  const socketFrame3D = composeSpatialFrames(actorFrame, childSocketLocalFrame)
  const worldPosition = localPointToWorld(actorFrame, spec.localOffset)
  const rawScreenPosition = projectWorldToScreen(worldPosition, projection)
  const rawGroundShadow = projectWorldToScreen(
    { x: worldPosition.x, y: worldPosition.y, z: 0 },
    projection,
  )

  const actorFootScreen = projectWorldToScreen(footWorldOrigin, projection)
  const actorBaseDepth = actor.actorRenderDepth ?? actorFootScreen.depthSortKey

  const dxFromActor = worldPosition.x - footWorldOrigin.x
  const dyFromActor = worldPosition.y - footWorldOrigin.y
  const relativeGroundYToActor =
    -dxFromActor * Math.sin(projection.cameraYawRad) +
    dyFromActor * Math.cos(projection.cameraYawRad)

  const isInFrontOfActorBody = relativeGroundYToActor >= -0.01
  const policy = occlusionPolicyOverride ?? spec.defaultOcclusionPolicy

  const depthSortKey = computeVfxRenderDepthKey(
    policy,
    actorBaseDepth,
    relativeGroundYToActor,
    worldPosition.z,
  )

  return {
    socketId: spec.socketId,
    worldPosition,
    socketFrame3D,
    screenPosition: {
      x: rawScreenPosition.x,
      y: rawScreenPosition.y + screenFootOffsetPx,
      groundY: rawScreenPosition.groundY + screenFootOffsetPx,
      elevationZ: rawScreenPosition.elevationZ,
      depthSortKey,
    },
    groundShadowScreenPosition: {
      x: rawGroundShadow.x,
      y: rawGroundShadow.y + screenFootOffsetPx,
      groundY: rawGroundShadow.groundY + screenFootOffsetPx,
      elevationZ: 0,
      depthSortKey: rawGroundShadow.depthSortKey,
    },
    relativeGroundYToActor,
    isInFrontOfActorBody,
    depthSortKey,
  }
}

function computeVfxRenderDepthKey(
  policy: VfxDepthOcclusionPolicy,
  actorBaseDepth: number,
  relativeGroundYToActor = 0,
  elevationZ = 0,
): number {
  const zTieBreak = elevationZ * 0.0005
  switch (policy) {
    case 'ground_decal_under_shadow':
      return actorBaseDepth - 2.0
    case 'ground_shockwave_over_shadow':
      return actorBaseDepth - 0.8 + zTieBreak
    case 'behind_actor_body':
      return actorBaseDepth - 0.35 + zTieBreak
    case 'in_front_of_actor_body':
      return actorBaseDepth + 0.35 + zTieBreak
    case 'aerial_canopy_overlay':
      return actorBaseDepth + 5.0 + elevationZ * 0.01
    case 'socket_natural_3d': {
      const signOffset = relativeGroundYToActor >= -0.01 ? 0.35 : -0.35
      return actorBaseDepth + signOffset + relativeGroundYToActor * 0.01 + zTieBreak
    }
  }
}
