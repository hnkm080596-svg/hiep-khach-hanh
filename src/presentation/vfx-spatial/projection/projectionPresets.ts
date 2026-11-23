// Canonical 2.5D axonometric camera projection presets and factory builders.

import { degToRad } from '../math/vecAndAngle'
import {
  OVERWORLD_GROUND_Y_SCALE,
  type Camera25DProjectionConfig,
  type ProjectionPresetId,
} from '../types/spatialTypes'

const DEFAULT_PROJECTION_FIELDS: Omit<
  Camera25DProjectionConfig,
  'id' | 'groundXScale' | 'groundYScale' | 'elevationZScale'
> = {
  obliqueShearX: 0,
  cameraYawRad: 0,
  cameraZoom: 1,
  worldOriginX: 0,
  worldOriginY: 0,
  screenOriginX: 0,
  screenOriginY: 0,
  baseDepthOffset: 0,
  depthYMultiplier: 1,
  depthZTieBreaker: 0.001,
}

export const PROJECTION_PRESETS: Readonly<Record<ProjectionPresetId, Camera25DProjectionConfig>> = {
  overworld_25d: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'overworld_25d',
    groundXScale: 1.0,
    groundYScale: OVERWORLD_GROUND_Y_SCALE,
    elevationZScale: 1.0,
  },
  combat_ground: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'combat_ground',
    groundXScale: 1.0,
    groundYScale: 0.55,
    elevationZScale: 1.0,
  },
  dimetric_2to1: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'dimetric_2to1',
    groundXScale: 1.0,
    groundYScale: 0.5,
    elevationZScale: 1.0,
  },
  actor_shadow: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'actor_shadow',
    groundXScale: 1.0,
    groundYScale: 0.45,
    elevationZScale: 1.0,
  },
  arena_dais: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'arena_dais',
    groundXScale: 0.88,
    groundYScale: 0.46,
    elevationZScale: 1.0,
  },
  skill_delivery: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'skill_delivery',
    groundXScale: 1.0,
    groundYScale: 0.78,
    elevationZScale: 1.0,
  },
  isotropic_topdown: {
    ...DEFAULT_PROJECTION_FIELDS,
    id: 'isotropic_topdown',
    groundXScale: 1.0,
    groundYScale: 1.0,
    elevationZScale: 1.0,
  },
}

export function getProjectionPreset(presetId: ProjectionPresetId): Camera25DProjectionConfig {
  return PROJECTION_PRESETS[presetId]
}

export function createCamera25DProjection(
  overrides: Partial<Camera25DProjectionConfig> & { preset?: ProjectionPresetId } = {},
): Camera25DProjectionConfig {
  const base = overrides.preset
    ? PROJECTION_PRESETS[overrides.preset]
    : PROJECTION_PRESETS.overworld_25d
  const groundYScale = overrides.groundYScale ?? base.groundYScale
  const elevationZScale = overrides.elevationZScale ?? base.elevationZScale
  return {
    ...base,
    ...overrides,
    groundYScale,
    elevationZScale,
  }
}

export function createCamera25DFromPitchYaw(
  pitchAboveHorizonDeg: number,
  cameraYawDeg = 0,
  cameraZoom = 1,
  screenOriginX = 0,
  screenOriginY = 0,
  options?: {
    readonly elevationMode?: 'pixel_art_upright' | 'physical_cos_pitch'
    readonly elevationZScale?: number
  },
): Camera25DProjectionConfig {
  const pitchRad = degToRad(pitchAboveHorizonDeg)
  const groundYScale = Math.max(0.05, Math.sin(pitchRad))
  const elevationZScale =
    options?.elevationZScale ??
    (options?.elevationMode === 'physical_cos_pitch' ? Math.max(0.05, Math.cos(pitchRad)) : 1.0)
  return createCamera25DProjection({
    id: `custom_pitch_${pitchAboveHorizonDeg}_yaw_${cameraYawDeg}`,
    groundXScale: 1.0,
    groundYScale,
    elevationZScale,
    cameraYawRad: degToRad(cameraYawDeg),
    cameraZoom,
    screenOriginX,
    screenOriginY,
  })
}
