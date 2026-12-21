// Zod schema and affine world coordinate mapper for the 1:1 Wutong Village prototype scene.

import { z } from 'zod'
import { WORLD_25D_GROUND_Y_RATIO } from '@/core/foundation/spatial25d'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import {
  coreToWorldXZ,
  WS3D_PX_PER_METER_X,
  WS3D_PX_PER_METER_Z,
  worldXZToCore,
} from './ws3dSchema'

export interface Ws3dCoordMapper {
  readonly pxPerMeterX: number
  readonly pxPerMeterZ: number
  readonly coreToWorldXZ: (x: number, y: number) => { readonly wx: number; readonly wz: number }
  readonly worldXZToCore: (wx: number, wz: number) => { readonly x: number; readonly y: number }
}

export const DEFAULT_WS3D_COORD_MAPPER: Ws3dCoordMapper = {
  pxPerMeterX: WS3D_PX_PER_METER_X,
  pxPerMeterZ: WS3D_PX_PER_METER_Z,
  coreToWorldXZ,
  worldXZToCore,
}

const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/
const FORBIDDEN_CHARS_RE = /[\\:\0]/

function isSafeProtoRelDir(value: string): boolean {
  if (!value || value.startsWith('/') || value.endsWith('/') || FORBIDDEN_CHARS_RE.test(value)) return false
  for (const seg of value.split('/')) {
    if (!seg || seg === '.' || seg === '..' || !SAFE_SEGMENT_RE.test(seg)) return false
  }
  return true
}

function isSafeProtoRelPath(value: string, allowedExts: readonly string[]): boolean {
  if (!value || value.startsWith('/') || FORBIDDEN_CHARS_RE.test(value)) return false
  const lower = value.toLowerCase()
  if (!allowedExts.some((ext) => lower.endsWith(ext))) return false
  for (const seg of value.split('/')) {
    if (!seg || seg === '.' || seg === '..' || !SAFE_SEGMENT_RE.test(seg)) return false
  }
  return true
}

const finiteNum = z.number().finite()
const vec2Tuple = z.tuple([finiteNum, finiteNum])
const vec3Tuple = z.tuple([finiteNum, finiteNum, finiteNum])
const quatTuple = z.tuple([finiteNum, finiteNum, finiteNum, finiteNum])
const instanceTransformTuple = z.tuple([
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
  finiteNum,
])

const safeProtoGlbSchema = z
  .string()
  .min(1)
  .refine((v) => isSafeProtoRelPath(v, ['.glb', '.gltf']), 'Expected safe relative .glb or .gltf path')

const safeProtoTexSchema = z
  .string()
  .min(1)
  .refine((v) => isSafeProtoRelPath(v, ['.png', '.webp']), 'Expected safe relative .png or .webp path')

const safeProtoJsonSchema = z
  .string()
  .min(1)
  .refine((v) => isSafeProtoRelPath(v, ['.json']), 'Expected safe relative .json path')

const safeProtoDirSchema = z
  .string()
  .min(1)
  .refine((v) => isSafeProtoRelDir(v), 'Expected safe relative directory path')

const protoBounds2dSchema = z.object({
  minX: finiteNum,
  maxX: finiteNum,
  minZ: finiteNum,
  maxZ: finiteNum,
})

const protoBounds3dSchema = protoBounds2dSchema.extend({
  minY: finiteNum,
  maxY: finiteNum,
})

const protoSeasonFoliageKindSchema = z.enum([
  'evergreen',
  'deciduous_crimson',
  'deciduous_gold',
  'blossom',
  'grass',
  'grass_tuft',
])

const protoMeshDefSchema = z.object({
  glb: safeProtoGlbSchema,
  category: z.string().min(1),
  isFoliage: z.boolean().optional(),
  alphaTest: z.number().finite().min(0).max(1).optional(),
  doubleSide: z.boolean().optional(),
  windSway: z.number().finite().min(0).max(2).optional(),
  swayHeightM: z.number().finite().positive().max(32).optional(),
  invertWindHeight: z.boolean().optional(),
  seasonFoliageKind: protoSeasonFoliageKindSchema.optional(),
  isInteractiveGrass: z.boolean().optional(),
  isWaterfall: z.boolean().optional(),
  castShadow: z.boolean().optional(),
})

const protoStaticActorSchema = z.object({
  id: z.string().min(1).max(160),
  meshSlot: z.string().min(1).max(160),
  pos: vec3Tuple,
  quat: quatTuple,
  scale: vec3Tuple,
  materialOverrides: z.record(z.string(), safeProtoTexSchema).optional(),
})

const protoInstancedBatchSchema = z.object({
  meshSlot: z.string().min(1).max(160),
  source: z.enum(['jh_ism', 'foliage']),
  isFoliage: z.boolean(),
  transforms: z.array(instanceTransformTuple),
})

const protoWaterPlaneSchema = z.object({
  id: z.string().min(1).max(120),
  center: vec3Tuple,
  size: vec2Tuple,
  waterY: finiteNum,
  useDepthMap: z.boolean().optional(),
})

const protoPointLightSchema = z.object({
  id: z.string().min(1).max(120),
  pos: vec3Tuple,
  color: z.string().min(1),
  intensity: z.number().finite().min(0).max(64),
  distance: z.number().finite().positive().max(120),
  alwaysLit: z.boolean().optional(),
  dayIntensityScale: z.number().finite().min(0).max(1).optional(),
})

const protoFxBillboardSchema = z.object({
  id: z.string().min(1).max(120),
  fxId: z.string().min(1).max(120),
  pos: vec3Tuple,
  scaleM: z.number().finite().positive().max(16),
  nightOnly: z.boolean().optional(),
  blending: z.enum(['normal', 'additive']).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  phaseOffset: z.number().finite().optional(),
})

const protoNpcAnchorSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  pos: vec3Tuple,
})

const protoPortalAnchorSchema = z.object({
  targetZoneId: z.string().min(1),
  label: z.string().min(1),
  pos: vec3Tuple,
})

const protoGatherAnchorSchema = z.object({
  id: z.string().min(1),
  element: z.string().min(1),
  pos: vec3Tuple,
})

const protoAnchorsSchema = z.object({
  spawn: vec3Tuple,
  worldScalePxPerMeter: z.number().finite().positive().max(256),
  playableBoundsM: protoBounds2dSchema,
  npcs: z.array(protoNpcAnchorSchema).default([]),
  banditZone: z
    .object({
      center: vec3Tuple,
      radiusM: z.number().finite().positive(),
      gatePos: vec3Tuple,
    })
    .optional(),
  portals: z.array(protoPortalAnchorSchema).default([]),
  gatherNodes: z.array(protoGatherAnchorSchema).default([]),
  shrine: vec3Tuple,
})

const protoHearthZoneSchema = z.object({
  wx: finiteNum,
  wy: finiteNum,
  wz: finiteNum,
  radiusM: z.number().finite().positive(),
})

export const ws3dWutongSceneSchema = z.object({
  schemaVersion: z.literal('1.0.0-ws3d-wutong-proto'),
  sourceMap: z.string().min(1),
  assetBaseDir: safeProtoDirSchema.optional(),
  enableFourSeasons: z.boolean().optional(),
  smoothGroundFilter: z.boolean().optional(),
  pixelWaterMode: z.boolean().optional(),
  originOffsetM: vec3Tuple,
  boundsM: protoBounds3dSchema,
  landscape: z.object({
    glb: safeProtoGlbSchema,
    albedoTexture: safeProtoTexSchema,
    heightfieldUrl: safeProtoJsonSchema,
    preserveEmbeddedMaterials: z.boolean().optional(),
    splatTexture: safeProtoTexSchema.optional(),
    earthTexture: safeProtoTexSchema.optional(),
    pebbleTexture: safeProtoTexSchema.optional(),
    groundRepeatM: z.number().finite().positive().max(32).optional(),
    smoothGroundFilter: z.boolean().optional(),
    enableFourSeasons: z.boolean().optional(),
    pixelWaterMode: z.boolean().optional(),
  }),
  meshes: z.record(z.string(), protoMeshDefSchema),
  staticActors: z.array(protoStaticActorSchema),
  instancedBatches: z.array(protoInstancedBatchSchema),
  waterPlanes: z.array(protoWaterPlaneSchema).default([]),
  pointLights: z.array(protoPointLightSchema).default([]),
  fxBillboards: z.array(protoFxBillboardSchema).optional(),
  hearthZones: z.array(protoHearthZoneSchema).optional(),
  anchors: protoAnchorsSchema,
})

export type Ws3dWutongScene = z.infer<typeof ws3dWutongSceneSchema>
export type Ws3dProtoMeshDef = z.infer<typeof protoMeshDefSchema>
export type Ws3dProtoInstancedBatch = z.infer<typeof protoInstancedBatchSchema>
export type Ws3dProtoFxBillboardDef = z.infer<typeof protoFxBillboardSchema>

const PLAYABLE_CORE_MARGIN_PX = 64

export function createProtoCoordMapper(
  scene: Ws3dWutongScene,
  zoneDef: Pick<WorldZoneDef, 'width' | 'height' | 'safeSpawn'>,
): Ws3dCoordMapper {
  const [spawnWx, , spawnWz] = scene.anchors.spawn
  const pb = scene.anchors.playableBoundsM
  const availLeft = Math.max(64, zoneDef.safeSpawn.x - PLAYABLE_CORE_MARGIN_PX)
  const availRight = Math.max(64, zoneDef.width - PLAYABLE_CORE_MARGIN_PX - zoneDef.safeSpawn.x)
  const availUp = Math.max(64, zoneDef.safeSpawn.y - PLAYABLE_CORE_MARGIN_PX)
  const availDown = Math.max(64, zoneDef.height - PLAYABLE_CORE_MARGIN_PX - zoneDef.safeSpawn.y)

  const spanLeftM = Math.max(1, spawnWx - pb.minX)
  const spanRightM = Math.max(1, pb.maxX - spawnWx)
  const spanUpM = Math.max(1, spawnWz - pb.minZ)
  const spanDownM = Math.max(1, pb.maxZ - spawnWz)

  const requestedX = Math.max(6, scene.anchors.worldScalePxPerMeter)
  const maxFitX = Math.min(
    availLeft / spanLeftM,
    availRight / spanRightM,
    availUp / (spanUpM * WORLD_25D_GROUND_Y_RATIO),
    availDown / (spanDownM * WORLD_25D_GROUND_Y_RATIO),
  )
  const pxPerMeterX = Math.max(4, Math.min(requestedX, maxFitX))
  const pxPerMeterZ = pxPerMeterX * WORLD_25D_GROUND_Y_RATIO
  const safeX = zoneDef.safeSpawn.x
  const safeY = zoneDef.safeSpawn.y

  return {
    pxPerMeterX,
    pxPerMeterZ,
    coreToWorldXZ(x: number, y: number) {
      return {
        wx: spawnWx + (x - safeX) / pxPerMeterX,
        wz: spawnWz + (y - safeY) / pxPerMeterZ,
      }
    },
    worldXZToCore(wx: number, wz: number) {
      return {
        x: safeX + (wx - spawnWx) * pxPerMeterX,
        y: safeY + (wz - spawnWz) * pxPerMeterZ,
      }
    },
  }
}
