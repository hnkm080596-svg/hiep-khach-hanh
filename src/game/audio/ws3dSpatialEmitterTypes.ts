// Shared 3D spatial audio emitter types, acoustic presets, and clustering helpers.

export type SpatialEmitterKind = 'waterfall' | 'stream' | 'fire' | 'torch' | 'forge' | 'bell'

export interface SpatialEmitterSpec {
  readonly id: string
  readonly kind: SpatialEmitterKind
  readonly entryId: string
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly refDistance: number
  readonly maxDistance: number
  readonly rolloffFactor: number
  readonly distanceModel: DistanceModelType
  readonly baseVolume: number
  readonly periodicSec?: number
}

export interface ZoneSpatialAudioLayout {
  readonly zoneId: string
  readonly isIndoor: boolean
  readonly bambooDensity01: number
  readonly emitters: readonly SpatialEmitterSpec[]
}

interface EmitterPreset {
  readonly entryId: string
  readonly refDistance: number
  readonly maxDistance: number
  readonly rolloffFactor: number
  readonly distanceModel: DistanceModelType
  readonly baseVolume: number
  readonly clusterRadiusM: number
  readonly periodicSec?: number
}

const SPATIAL_EMITTER_PRESETS: Readonly<Record<SpatialEmitterKind, EmitterPreset>> = {
  waterfall: { entryId: 'env_waterfall_heavy', refDistance: 5.5, maxDistance: 46.0, rolloffFactor: 1.0, distanceModel: 'inverse', baseVolume: 0.62, clusterRadiusM: 6.0 },
  stream: { entryId: 'env_stream_flow', refDistance: 3.2, maxDistance: 24.0, rolloffFactor: 1.15, distanceModel: 'inverse', baseVolume: 0.42, clusterRadiusM: 9.0 },
  fire: { entryId: 'env_fire_crackle', refDistance: 2.2, maxDistance: 19.0, rolloffFactor: 1.3, distanceModel: 'inverse', baseVolume: 0.48, clusterRadiusM: 3.6 },
  torch: { entryId: 'env_torch_flame', refDistance: 1.5, maxDistance: 13.0, rolloffFactor: 1.0, distanceModel: 'linear', baseVolume: 0.34, clusterRadiusM: 3.5 },
  forge: { entryId: 'env_forge_ember', refDistance: 2.6, maxDistance: 22.0, rolloffFactor: 1.2, distanceModel: 'inverse', baseVolume: 0.48, clusterRadiusM: 4.5 },
  bell: { entryId: 'env_temple_bell', refDistance: 7.0, maxDistance: 76.0, rolloffFactor: 0.85, distanceModel: 'inverse', baseVolume: 0.54, clusterRadiusM: 12.0, periodicSec: 31.0 },
}

export function classifyAudioEmitterToken(rawToken: string): SpatialEmitterKind | null {
  const s = rawToken.toLowerCase()
  if (s.includes('waterfall') || s.includes('cascade')) return 'waterfall'
  if (s.includes('waterwheel')) return 'stream'
  if (s.includes('bell_drum_tower') || s.includes('bell_tower')) return 'bell'
  if (s.includes('open_stone_forge') || s.includes('forge_tools')) return 'forge'
  if (s.includes('campfire') || s.includes('roast_pig_fire') || s.includes('cauldron')) return 'fire'
  if (s.includes('brazier') || s.includes('camp_torch')) return 'torch'
  return null
}

export function pushClusteredEmitter(
  list: SpatialEmitterSpec[], kind: SpatialEmitterKind, idSeed: string, wx: number, wy: number, wz: number,
): void {
  if (!Number.isFinite(wx) || !Number.isFinite(wz)) return
  const safeY = Number.isFinite(wy) ? wy : 0
  const preset = SPATIAL_EMITTER_PRESETS[kind]
  const minSq = preset.clusterRadiusM * preset.clusterRadiusM
  for (const existing of list) {
    if (existing.kind !== kind) continue
    const dx = existing.wx - wx
    const dz = existing.wz - wz
    if (dx * dx + dz * dz <= minSq) return
  }
  list.push({
    id: `${kind}_${idSeed}_${list.length}`, kind, entryId: preset.entryId, wx, wy: safeY, wz,
    refDistance: preset.refDistance, maxDistance: preset.maxDistance,
    rolloffFactor: preset.rolloffFactor, distanceModel: preset.distanceModel,
    baseVolume: preset.baseVolume, periodicSec: preset.periodicSec,
  })
}
