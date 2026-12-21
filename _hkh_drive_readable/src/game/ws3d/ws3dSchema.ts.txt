// Zod contracts (v2 multi-tier Wandering Sword grammar) and spatial projection helpers for WS 3D HD-2D.

import { z } from 'zod'
import {
  COMPASS_DIRECTIONS,
  WORLD_25D_GROUND_Y_RATIO,
  type CompassDirection,
} from '@/core/foundation/spatial25d'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'

export type {
  ModularHairId,
  ModularOutfitId,
} from './ws3dModularWardrobe'

export const WS3D_PX_PER_METER_X = 46
export const WS3D_PX_PER_METER_Z = WS3D_PX_PER_METER_X * WORLD_25D_GROUND_Y_RATIO

export type TimeOfDayMode = 'auto' | 'dawn' | 'noon' | 'dusk' | 'night'

export type WeatherOverrideMode =
  | 'biome'
  | 'clear'
  | 'rain'
  | 'cherry-blossoms'
  | 'falling-leaves'
  | 'snow'
  | 'spores'
  | 'mist'

export interface Ws3dEnvironmentMode {
  readonly timeOfDay: TimeOfDayMode
  readonly weather: WeatherOverrideMode
}

export function coreToWorldXZ(x: number, y: number): { readonly wx: number; readonly wz: number } {
  return { wx: x / WS3D_PX_PER_METER_X, wz: y / WS3D_PX_PER_METER_Z }
}

export function worldXZToCore(wx: number, wz: number): { readonly x: number; readonly y: number } {
  return { x: wx * WS3D_PX_PER_METER_X, y: wz * WS3D_PX_PER_METER_Z }
}

const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/
const FORBIDDEN_REL_PATH_CHARS_RE = /[\\:\0]/

function isSafeRelAsset(value: string, allowedExts: readonly string[]): boolean {
  if (!value || value.startsWith('/') || FORBIDDEN_REL_PATH_CHARS_RE.test(value)) return false
  const lower = value.toLowerCase()
  if (!allowedExts.some((ext) => lower.endsWith(ext))) return false
  for (const seg of value.split('/')) {
    if (!seg || seg === '.' || seg === '..' || !SAFE_SEGMENT_RE.test(seg)) return false
  }
  return true
}

const safePngOrWebpSchema = z
  .string()
  .min(1)
  .refine((val) => isSafeRelAsset(val, ['.png', '.webp']), 'Expected safe relative .png or .webp asset path')

const safeGlbSchema = z
  .string()
  .min(1)
  .refine((val) => isSafeRelAsset(val, ['.glb', '.gltf']), 'Expected safe relative .glb or .gltf asset path')

const safeIdSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, 'Invalid identifier slug')
const safeSpriteKeySchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, 'Invalid sprite or action key')
const finiteNum = z.number().finite()
const positiveFinite = z.number().finite().positive()
const positiveScale = z.number().finite().positive().max(24)

export const ws3dSurfaceKindSchema = z.enum(['grass', 'flagstone', 'dirt', 'pebble'])
export type Ws3dSurfaceKind = z.infer<typeof ws3dSurfaceKindSchema>

const glowConfigSchema = z.union([
  z.boolean(),
  z
    .object({
      color: z.string().min(1).optional(),
      intensity: z.number().finite().min(0).max(16).optional(),
      radiusM: z.number().finite().positive().max(40).optional(),
      offsetY: finiteNum.optional(),
      alwaysLit: z.boolean().optional(),
    })
    .strict(),
])

export const ws3dPlacementSchema = z
  .object({
    id: z.string().min(1).max(96),
    model: safeGlbSchema,
    wx: finiteNum,
    wy: finiteNum.default(0),
    wz: finiteNum,
    rotY: finiteNum.default(0),
    scaleX: positiveScale.default(1),
    scaleY: positiveScale.default(1),
    scaleZ: positiveScale.default(1),
    occluderGroupId: z.string().min(1).max(96).optional(),
    emitsGlow: glowConfigSchema.optional(),
    foliageSway: z.number().finite().min(0).max(2).optional(),
  })
  .strict()

export const ws3dBridgePlacementSchema = ws3dPlacementSchema
  .extend({
    spanWidthM: positiveFinite.default(3.6),
    spanLengthM: positiveFinite.default(6.0),
    archHeightM: z.number().finite().min(0).max(3).default(0.18),
  })
  .strict()

export const ws3dElevationRegionSchema = z
  .object({
    id: z.string().min(1).max(96),
    minX: finiteNum,
    maxX: finiteNum,
    minZ: finiteNum,
    maxZ: finiteNum,
    elevationM: finiteNum,
    surface: ws3dSurfaceKindSchema.default('grass'),
    walkable: z.boolean().default(true),
  })
  .strict()

export const ws3dSurfacePatchSchema = z
  .object({
    id: z.string().min(1).max(96),
    minX: finiteNum,
    maxX: finiteNum,
    minZ: finiteNum,
    maxZ: finiteNum,
    surface: ws3dSurfaceKindSchema,
  })
  .strict()

export const ws3dStairDefSchema = z
  .object({
    id: z.string().min(1).max(96),
    wx: finiteNum,
    wz: finiteNum,
    widthM: positiveFinite,
    lengthM: positiveFinite,
    fromY: finiteNum,
    toY: finiteNum,
    ascentDir: z.enum(['north', 'south', 'east', 'west']),
  })
  .strict()

export const ws3dStreamDefSchema = z
  .object({
    id: z.string().min(1).max(96),
    points: z.array(z.tuple([finiteNum, finiteNum, positiveFinite])).min(2),
    bedDepthM: z.number().finite().min(0.3).max(3.5).default(1.15),
  })
  .strict()

export const ws3dFoliage2dSchema = z
  .object({
    id: z.string().min(1).max(96),
    sprite: safePngOrWebpSchema,
    wx: finiteNum,
    wy: finiteNum.default(0),
    wz: finiteNum,
    widthM: positiveFinite,
    heightM: positiveFinite,
    sway: z.number().finite().min(0).max(2).default(0.05),
    castShadow: z.boolean().default(true),
    occluderGroupId: z.string().min(1).max(96).optional(),
  })
  .strict()

const ws3dWildlifeEntrySchema = z.object({ kind: z.string().min(1), count: z.number().int().min(0).max(64) }).strict()

const ws3dBiomeSchema = z
  .object({
    climate: z.string().min(1).default('temperate'),
    weatherDefault: z.string().min(1).default('clear'),
    windStrength: z.number().finite().min(0).max(3).default(0.45),
    windAngleRad: finiteNum.default(0.28),
    dayNightBias: z.string().min(1).default('balanced'),
    skyTintDay: z.string().min(1).default('#cfe4f2'),
    skyTintDusk: z.string().min(1).default('#d9825b'),
    skyTintNight: z.string().min(1).default('#162138'),
    waterKind: z.string().min(1).default('stream'),
    waterTintShallow: z.string().min(1).default('#88e2d7'),
    waterTintDeep: z.string().min(1).default('#0a4e6b'),
    wildlife: z.array(ws3dWildlifeEntrySchema).default([]),
  })
  .strict()

const lightBeamAnchorSchema = z
  .object({
    wx: finiteNum, wy: finiteNum.optional(), wz: finiteNum,
    widthM: positiveFinite.optional(), heightM: positiveFinite.optional(),
    rotY: finiteNum.optional(), tiltZ: finiteNum.optional(),
  })
  .strict()

const fogSheetAnchorSchema = z
  .object({
    wx: finiteNum, wy: finiteNum.optional(), wz: finiteNum,
    widthM: positiveFinite.optional(), depthM: positiveFinite.optional(),
    rotY: finiteNum.optional(), opacity: z.number().finite().min(0.01).max(0.8).optional(),
  })
  .strict()

export const ws3dSceneManifestSchema = z
  .object({
    schemaVersion: z.literal('2.0.0-ws3d-scene'),
    zoneId: z.string().min(1),
    slug: safeIdSlugSchema,
    kitId: safeIdSlugSchema,
    skinTheme: safeIdSlugSchema,
    worldWidthM: positiveFinite,
    worldDepthM: positiveFinite,
    biome: ws3dBiomeSchema,
    groundRepeatM: positiveFinite.default(5.5),
    waterSurfaceY: z.number().finite().min(-2.0).max(1.0).default(-0.25),
    elevationRegions: z.array(ws3dElevationRegionSchema).default([]),
    surfacePatches: z.array(ws3dSurfacePatchSchema).default([]),
    stairs: z.array(ws3dStairDefSchema).default([]),
    streams: z.array(ws3dStreamDefSchema).default([]),
    bridges: z.array(ws3dBridgePlacementSchema).default([]),
    buildings: z.array(ws3dPlacementSchema).default([]),
    walls: z.array(ws3dPlacementSchema).default([]),
    props: z.array(ws3dPlacementSchema).default([]),
    fences: z.array(ws3dPlacementSchema).default([]),
    lanterns: z.array(ws3dPlacementSchema).default([]),
    foliage2d: z.array(ws3dFoliage2dSchema).default([]),
    lightBeams: z.array(lightBeamAnchorSchema).optional(),
    fogSheets: z.array(fogSheetAnchorSchema).optional(),
  })
  .strict()

export type Ws3dPlacementDef = z.infer<typeof ws3dPlacementSchema>
export type Ws3dBridgePlacementDef = z.infer<typeof ws3dBridgePlacementSchema>
export type Ws3dElevationRegionDef = z.infer<typeof ws3dElevationRegionSchema>
export type Ws3dSurfacePatchDef = z.infer<typeof ws3dSurfacePatchSchema>
export type Ws3dStairDef = z.infer<typeof ws3dStairDefSchema>
export type Ws3dStreamDef = z.infer<typeof ws3dStreamDefSchema>
export type Ws3dFoliage2dDef = z.infer<typeof ws3dFoliage2dSchema>
export type Ws3dSceneManifest = z.infer<typeof ws3dSceneManifestSchema>
export type Ws3dLightBeamAnchor = z.infer<typeof lightBeamAnchorSchema>
export type Ws3dFogSheetAnchor = z.infer<typeof fogSheetAnchorSchema>

export type Ws3dCategoryKey = 'buildings' | 'bridges' | 'walls' | 'props' | 'fences' | 'lanterns'
export const WS3D_SCENE_CATEGORIES: readonly Ws3dCategoryKey[] = ['buildings', 'bridges', 'walls', 'props', 'fences', 'lanterns']

// Retained FX sprite sheet and fallback character sprite pack schemas.
const fxEntrySchema = z
  .object({
    id: z.string().min(1), name: z.string().min(1), category: z.string().min(1), sheet: safePngOrWebpSchema,
    frameWidth: z.number().int().positive(), frameHeight: z.number().int().positive(),
    frameCount: z.number().int().positive(), cols: z.number().int().positive(), rows: z.number().int().positive(),
    imageWidth: z.number().int().positive(), imageHeight: z.number().int().positive(),
    fps: z.number().finite().positive().max(120), loop: z.boolean(),
    pivot: z.tuple([finiteNum, finiteNum]), bytes: z.number().int().positive().optional(),
    mitAttribution: z.string().min(1),
  })
  .strict()

export const hd2dFxManifestSchema = z
  .object({
    schemaVersion: z.literal('1.0.0-hd2d-fx'),
    mitAttribution: z.string().min(1),
    count: z.number().int().positive(),
    effects: z.array(fxEntrySchema).min(1),
  })
  .strict()

export type Hd2dFxEntryDef = z.infer<typeof fxEntrySchema>
export type Hd2dFxManifest = z.infer<typeof hd2dFxManifestSchema>

const spriteDirEntrySchema = z
  .object({
    composite: safePngOrWebpSchema.optional(),
    layers: z.object({ body: safePngOrWebpSchema.optional(), head: safePngOrWebpSchema.optional(), weapon: safePngOrWebpSchema.optional() }).strict().optional(),
  })
  .strict()
  .refine((entry) => Boolean(entry.composite || entry.layers?.body), { message: 'Sprite direction entry requires composite or layers.body path' })

const COMPASS_SET = new Set<string>(COMPASS_DIRECTIONS)
const compassDirectionSchema = z.enum(COMPASS_DIRECTIONS as readonly [CompassDirection, ...CompassDirection[]])

const spriteActionSchema = z
  .object({
    fps: z.number().int().min(1).max(120),
    loop: z.boolean(),
    frameCount: z.number().int().min(1).max(512),
    directions: z.record(z.string(), spriteDirEntrySchema).refine(
      (dirs) => Object.keys(dirs).length > 0 && Object.keys(dirs).every((k) => COMPASS_SET.has(k)),
      'Action directions must be non-empty and use valid compass directions',
    ),
  })
  .strict()

export const hd2dSpritePackSchema = z
  .object({
    schemaVersion: z.literal('1.0.0-wuxia-sprite'),
    packId: safeSpriteKeySchema,
    displayName: z.string().min(1),
    characterCode: z.string().min(1),
    cellSize: z.number().int().min(32).max(512),
    displayScale: z.number().finite().positive().max(4).optional(),
    filterMode: z.enum(['NEAREST', 'LINEAR']).optional(),
    worldHeightM: positiveFinite.optional(),
    footPivot: z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) }).strict(),
    defaultAction: safeSpriteKeySchema,
    defaultDirection: compassDirectionSchema,
    actions: z.record(safeSpriteKeySchema, spriteActionSchema).refine(
      (actions) => Object.keys(actions).length > 0 && !WUXIA_FORBIDDEN_POSES.some((pose) => Object.prototype.hasOwnProperty.call(actions, pose)),
      'Actions must be non-empty and use canonical rest pose only',
    ),
  })
  .strict()

export type Hd2dSpritePackManifest = z.infer<typeof hd2dSpritePackSchema>
