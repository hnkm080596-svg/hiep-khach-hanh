// Wandering Sword HD-2D shader suite: living wind, quantized 4-season hue remap, Bayer/smooth terrain splats, snow/hearth melt, and waterfalls.

import * as THREE from 'three'
import { enforceSinglePassMaterial } from './ws3dMaterialPolicy'
import type { ActiveWeatherKind } from './ws3dAtmosphere'
import type { Ws3dDayNightState } from './ws3dDayNight'
import {
  BAYER_GLSL_HELPER,
  buildLivingSurfaceMapChunk,
  buildLivingVertexProjectChunk,
  buildTerrainMapFragmentChunk,
  CLOUD_NOISE_GLSL_HELPER,
  FOLIAGE_LIGHTING_END_CHUNK,
  LIVING_SURFACE_ROUGHNESS_CHUNK,
  LIVING_WORLDPOS_VERTEX_CHUNK,
  SEASON_COLOR_GLSL_HELPER,
  SNOW_SHELTER_GLSL_HELPER,
  TERRAIN_SPLAT_UNIFORM_DECLS,
  VALUE_NOISE_GLSL_HELPER,
  WATERFALL_EMISSIVE_FRAGMENT_CHUNK,
  WATERFALL_MAP_FRAGMENT_CHUNK,
  WORLD_NORMAL_VERTEX_CHUNK,
} from './ws3dLivingShaderChunks'
import {
  resolveSeasonFoliageKindIndex,
  resolveSeasonWeights,
  type Ws3dActiveSeason,
  type Ws3dSeasonFoliageKind,
} from './ws3dLivingWorldTypes'

export type Ws3dSnowProfile = 0 | 1 | 2 | 3 | 4

export const WS3D_SNOW_PROFILE = {
  TERRAIN_SOLID: 0,
  CANOPY_FOLIAGE: 1,
  BAMBOO_REED: 2,
  CLIFF_ROCK: 3,
  SHELTERED_NONE: 4,
} as const

export const WS3D_MAX_SHELTER_BOXES = 4
export const WS3D_MAX_HEARTHS = 4

export interface Ws3dShaderUniforms {
  readonly uTime: { value: number }
  readonly uWetness: { value: number }
  readonly uNightGlow: { value: number }
  readonly uCloudOffset: { value: THREE.Vector2 }
  readonly uWindStrength: { value: number }
  readonly uWindDir: { value: THREE.Vector2 }
  readonly uCloudStrength: { value: number }
  readonly uHeroPos: { value: THREE.Vector3 }
  readonly uHeroPush: { value: THREE.Vector4 }
  readonly uSeasonSnow: { value: number }
  readonly uSnowMelt: { value: number }
  readonly uMeltWetness: { value: number }
  readonly uSeasonFoliageTint: { value: THREE.Color }
  readonly uSeasonWeights: { value: THREE.Vector4 }
  readonly uEnableFourSeasons: { value: number }
  readonly uSmoothGround: { value: number }
  readonly uHearthPos: { value: THREE.Vector4 }
  readonly uHearthPositions: { value: THREE.Vector4[] }
  readonly uPuddleStrength: { value: number }
  readonly uShelterBoxMin: { value: THREE.Vector4[] }
  readonly uShelterBoxMax: { value: THREE.Vector4[] }
  readonly uSunDir: { value: THREE.Vector3 }
  readonly uSunColor: { value: THREE.Color }
  readonly uWakeMap: { value: THREE.DataTexture }
  readonly uWakeParams: { value: THREE.Vector4 }
  readonly uGrassWither: { value: number }
  readonly uLeafAccum01: { value: number }
}

export interface Ws3dArchShaderOptions {
  readonly foliageSway?: number
  readonly hasEmissiveMap?: boolean
  readonly isFoliage?: boolean
  readonly swayHeightM?: number
  readonly swayMinY?: number
  readonly invertWindHeight?: boolean
  readonly seasonFoliageKind?: Ws3dSeasonFoliageKind | null
  readonly isInteractiveGrass?: boolean
  readonly isLowCover?: boolean
  readonly snowProfile?: Ws3dSnowProfile
  readonly boundsMinY?: number
  readonly boundsSpanY?: number
  readonly albedoLift?: number
}

export interface Ws3dTerrainShaderParams {
  readonly splatTex: THREE.Texture | null
  readonly dirtTex: THREE.Texture | null
  readonly flagstoneTex: THREE.Texture | null
  readonly pebbleTex: THREE.Texture | null
  readonly secondaryTurfTex?: THREE.Texture | null
  readonly worldW: number
  readonly worldD: number
  readonly worldOriginX?: number
  readonly worldOriginZ?: number
  readonly groundRepeatM: number
  readonly materialName?: string
}

export interface Ws3dHearthInput {
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly radiusM: number
}

export interface Ws3dShaderUpdateOptions {
  readonly season?: Ws3dActiveSeason
  readonly snowOverride?: number | null
  readonly snowMelt?: number | null
  readonly meltWetness?: number | null
  readonly wetnessOverride?: number | null
  readonly grassWither?: number | null
  readonly leafAccum01?: number | null
  readonly heroPos?: THREE.Vector3 | null
  readonly heroPush?: { readonly dirX: number; readonly dirZ: number; readonly strength: number; readonly dashBoost: number } | null
  readonly hearth?: Ws3dHearthInput | null
  readonly hearths?: readonly Ws3dHearthInput[] | null
}

const SEASON_FOLIAGE_TINTS: Readonly<Record<Ws3dActiveSeason, THREE.Color>> = {
  spring: new THREE.Color('#c4f0cb'),
  summer: new THREE.Color('#ffffff'),
  autumn: new THREE.Color('#d9a45c'),
  winter: new THREE.Color('#cfe0f0'),
}
const TMP_SEASON_WEIGHTS = new THREE.Vector4()
let defaultNeutralWakeTex: THREE.DataTexture | null = null

function getDefaultNeutralWakeTexture(): THREE.DataTexture {
  if (defaultNeutralWakeTex) return defaultNeutralWakeTex
  const tex = new THREE.DataTexture(new Uint8Array([127, 127, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.name = 'WS3D_NeutralWake1x1'
  tex.colorSpace = THREE.NoColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.flipY = false
  tex.needsUpdate = true
  defaultNeutralWakeTex = tex
  return tex
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

export function getSeasonFoliageTintColor(season: Ws3dActiveSeason): THREE.Color {
  return SEASON_FOLIAGE_TINTS[season] ?? SEASON_FOLIAGE_TINTS.summer
}

export function createWs3dShaderUniforms(windStrength = 0.5, windAngleRad = 0.25): Ws3dShaderUniforms {
  return {
    uTime: { value: 0 },
    uWetness: { value: 0 },
    uNightGlow: { value: 0.14 },
    uCloudOffset: { value: new THREE.Vector2(0, 0) },
    uWindStrength: { value: windStrength },
    uWindDir: { value: new THREE.Vector2(Math.cos(windAngleRad), Math.sin(windAngleRad)) },
    uCloudStrength: { value: 1.0 },
    uHeroPos: { value: new THREE.Vector3(0, 0, 0) },
    uHeroPush: { value: new THREE.Vector4(0, 0, 0, 0) },
    uSeasonSnow: { value: 0 },
    uSnowMelt: { value: 0 },
    uMeltWetness: { value: 0 },
    uSeasonFoliageTint: { value: new THREE.Color('#ffffff') },
    uSeasonWeights: { value: new THREE.Vector4(0, 1, 0, 0) },
    uEnableFourSeasons: { value: 0 },
    uSmoothGround: { value: 0 },
    uHearthPos: { value: new THREE.Vector4(0, 0, 0, 0) },
    uHearthPositions: { value: Array.from({ length: WS3D_MAX_HEARTHS }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uPuddleStrength: { value: 0 },
    uShelterBoxMin: { value: Array.from({ length: WS3D_MAX_SHELTER_BOXES }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uShelterBoxMax: { value: Array.from({ length: WS3D_MAX_SHELTER_BOXES }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uSunDir: { value: new THREE.Vector3(0.48, 0.58, 0.65).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1a9).multiplyScalar(3.15) },
    uWakeMap: { value: getDefaultNeutralWakeTexture() },
    uWakeParams: { value: new THREE.Vector4(0, 0, 0.025, 0) },
    uGrassWither: { value: 0 },
    uLeafAccum01: { value: 0 },
  }
}

function blendScalarUniform(
  uniform: { value: number },
  overrideVal: number | null | undefined,
  target: number,
  blendRate: number,
): void {
  if (overrideVal !== null && overrideVal !== undefined) {
    uniform.value = clamp01(overrideVal)
    return
  }
  uniform.value += (target - uniform.value) * blendRate
}

export function computeSnowAwareSeasonWeights(
  season: Ws3dActiveSeason,
  snow01: number,
): readonly [number, number, number, number] {
  const [wsSp, wsSu, wsAu, wsWi] = resolveSeasonWeights(season)
  const snowCoverW = clamp01((snow01 - 0.08) / 0.52)
  return [
    wsSp * (1 - snowCoverW),
    wsSu * (1 - snowCoverW),
    wsAu * (1 - snowCoverW * 0.45),
    Math.max(wsWi, snowCoverW),
  ]
}

function syncWeatherAndSeasonUniforms(
  uniforms: Ws3dShaderUniforms,
  dtSec: number,
  effectiveWeather: ActiveWeatherKind,
  activeSeason: Ws3dActiveSeason,
  options?: Ws3dShaderUpdateOptions,
): void {
  const targetWet = effectiveWeather === 'rain' ? 0.92 : effectiveWeather === 'mist' ? 0.28 : 0.0
  const wetBlend = Math.min(1, Math.max(0.02, dtSec * (targetWet > uniforms.uWetness.value ? 0.85 : 0.35)))
  blendScalarUniform(uniforms.uWetness, options?.wetnessOverride, targetWet, wetBlend)

  const rateBlend = Math.min(1, Math.max(0.12, dtSec * 3.0))
  const targetSnow = activeSeason === 'winter' || effectiveWeather === 'snow' ? 0.88 : 0.0
  blendScalarUniform(uniforms.uSeasonSnow, options?.snowOverride, targetSnow, rateBlend)

  const targetMelt = activeSeason !== 'winter' && effectiveWeather !== 'snow' && uniforms.uSeasonSnow.value > 0.005 ? 1.0 : 0.0
  blendScalarUniform(uniforms.uSnowMelt, options?.snowMelt, targetMelt, rateBlend)
  blendScalarUniform(uniforms.uMeltWetness, options?.meltWetness, 0.0, rateBlend)

  const targetWither = activeSeason === 'autumn' || activeSeason === 'winter' ? 1.0 : 0.0
  blendScalarUniform(uniforms.uGrassWither, options?.grassWither, targetWither, rateBlend)

  const targetLeaf = activeSeason === 'autumn' ? 1.0 : 0.0
  blendScalarUniform(uniforms.uLeafAccum01, options?.leafAccum01, targetLeaf, rateBlend)

  const seasonBlend = Math.min(1, Math.max(0.18, dtSec * 4.0))
  uniforms.uSeasonFoliageTint.value.lerp(getSeasonFoliageTintColor(activeSeason), seasonBlend)
  const [wsSp, wsSu, wsAu, wsWi] = computeSnowAwareSeasonWeights(activeSeason, uniforms.uSeasonSnow.value)
  TMP_SEASON_WEIGHTS.set(wsSp, wsSu, wsAu, wsWi)
  uniforms.uSeasonWeights.value.lerp(TMP_SEASON_WEIGHTS, seasonBlend)
  uniforms.uPuddleStrength.value =
    clamp01((uniforms.uWetness.value - 0.12) / 0.88) * (1 - uniforms.uSeasonSnow.value * 0.72)
}

function syncHearthUniforms(uniforms: Ws3dShaderUniforms, options?: Ws3dShaderUpdateOptions): void {
  if (options?.hearths) {
    for (let i = 0; i < WS3D_MAX_HEARTHS; i += 1) {
      const h = options.hearths[i]
      if (h) uniforms.uHearthPositions.value[i]?.set(h.wx, h.wy, h.wz, h.radiusM)
      else uniforms.uHearthPositions.value[i]?.set(0, 0, 0, 0)
    }
    const h0 = options.hearths[0]
    if (h0) uniforms.uHearthPos.value.set(h0.wx, h0.wy, h0.wz, h0.radiusM)
    else uniforms.uHearthPos.value.set(0, 0, 0, 0)
    return
  }
  if (options?.hearth) {
    uniforms.uHearthPos.value.set(options.hearth.wx, options.hearth.wy, options.hearth.wz, options.hearth.radiusM)
    uniforms.uHearthPositions.value[0]?.set(options.hearth.wx, options.hearth.wy, options.hearth.wz, options.hearth.radiusM)
  } else if (options && 'hearth' in options && options.hearth === null) {
    uniforms.uHearthPos.value.set(0, 0, 0, 0)
    for (let i = 0; i < WS3D_MAX_HEARTHS; i += 1) uniforms.uHearthPositions.value[i]?.set(0, 0, 0, 0)
  }
}

function syncSunAndHeroUniforms(
  uniforms: Ws3dShaderUniforms,
  elapsedSec: number,
  dayNight: Ws3dDayNightState,
  effectiveWeather: ActiveWeatherKind,
  windStrength: number,
  options?: Ws3dShaderUpdateOptions,
): void {
  if (options?.heroPos) uniforms.uHeroPos.value.copy(options.heroPos)
  if (options?.heroPush) {
    uniforms.uHeroPush.value.set(options.heroPush.dirX, options.heroPush.dirZ, options.heroPush.strength, options.heroPush.dashBoost)
  }
  syncHearthUniforms(uniforms, options)
  const glowRamp = Math.max(0, Math.min(1, (dayNight.nightFactor - 0.25) / 0.42))
  uniforms.uNightGlow.value = 0.12 + glowRamp * 2.15
  const cloudDrift = Math.max(0.35, windStrength * 1.15)
  uniforms.uCloudOffset.value.set(elapsedSec * cloudDrift * 0.92, elapsedSec * cloudDrift * 0.38)
  const dayFactor = Math.max(0, 1 - dayNight.nightFactor * 1.35)
  const weatherAtten = effectiveWeather === 'rain' ? 0.25 : effectiveWeather === 'mist' ? 0.5 : 1.0
  uniforms.uCloudStrength.value = dayFactor * weatherAtten
  if (dayNight.sunDir.lengthSq() > 1e-6) uniforms.uSunDir.value.copy(dayNight.sunDir).normalize()
  if (dayNight.sunColor && dayNight.sunIntensity !== undefined) {
    uniforms.uSunColor.value.copy(dayNight.sunColor).multiplyScalar(dayNight.sunIntensity)
  } else {
    uniforms.uSunColor.value.setHex(0xfff1a9).multiplyScalar(Math.max(0.4, 3.15 * (1 - dayNight.nightFactor * 0.55)))
  }
}

export function updateWs3dShaderUniforms(
  uniforms: Ws3dShaderUniforms, dtSec: number, elapsedSec: number, dayNight: Ws3dDayNightState,
  effectiveWeather: ActiveWeatherKind, windStrength: number, windAngleRad: number, options?: Ws3dShaderUpdateOptions,
): void {
  uniforms.uTime.value = elapsedSec
  uniforms.uWindStrength.value = windStrength
  uniforms.uWindDir.value.set(Math.cos(windAngleRad), Math.sin(windAngleRad))
  syncWeatherAndSeasonUniforms(uniforms, dtSec, effectiveWeather, options?.season ?? 'summer', options)
  syncSunAndHeroUniforms(uniforms, elapsedSec, dayNight, effectiveWeather, windStrength, options)
}

export function bindSharedLivingFragmentUniforms(target: Record<string, THREE.IUniform>, sharedUniforms: Ws3dShaderUniforms): void {
  target.uTime = sharedUniforms.uTime
  target.uWetness = sharedUniforms.uWetness
  target.uSeasonSnow = sharedUniforms.uSeasonSnow
  target.uSnowMelt = sharedUniforms.uSnowMelt
  target.uMeltWetness = sharedUniforms.uMeltWetness
  target.uSeasonFoliageTint = sharedUniforms.uSeasonFoliageTint
  target.uSeasonWeights = sharedUniforms.uSeasonWeights
  target.uEnableFourSeasons = sharedUniforms.uEnableFourSeasons
  target.uSmoothGround = sharedUniforms.uSmoothGround
  target.uHearthPos = sharedUniforms.uHearthPos
  target.uHearthPositions = sharedUniforms.uHearthPositions
  target.uPuddleStrength = sharedUniforms.uPuddleStrength
  target.uShelterBoxMin = sharedUniforms.uShelterBoxMin
  target.uShelterBoxMax = sharedUniforms.uShelterBoxMax
  target.uSunDir = sharedUniforms.uSunDir
  target.uSunColor = sharedUniforms.uSunColor
  target.uWindDir = sharedUniforms.uWindDir
  target.uWakeMap = sharedUniforms.uWakeMap
  target.uWakeParams = sharedUniforms.uWakeParams
  target.uGrassWither = sharedUniforms.uGrassWither
  target.uLeafAccum01 = sharedUniforms.uLeafAccum01
}

function resolveDefaultSnowProfile(options: Ws3dArchShaderOptions, isFoliage: boolean): Ws3dSnowProfile {
  if (options.snowProfile !== undefined) return options.snowProfile
  const isLowCover = options.isLowCover ?? options.isInteractiveGrass
  return isFoliage && !isLowCover ? WS3D_SNOW_PROFILE.CANOPY_FOLIAGE : WS3D_SNOW_PROFILE.TERRAIN_SOLID
}

function resolveArchShaderConfig(
  mat: THREE.MeshStandardMaterial, fadeUniform: { value: number } | null, options: Ws3dArchShaderOptions,
) {
  const swayAmp = options.foliageSway ?? 0
  const hasSway = swayAmp > 0.001
  const isFoliage = options.isFoliage ?? hasSway
  const swayHeightM = Math.max(0.15, options.swayHeightM ?? (isFoliage ? 1.4 : 1.0))
  const swayMinY = Number.isFinite(options.swayMinY) ? (options.swayMinY as number) : 0
  const invertWindHeight = options.invertWindHeight === true ? 1.0 : 0.0
  const boundsMinY = Number.isFinite(options.boundsMinY) ? (options.boundsMinY as number) : 0
  const boundsSpanY = Math.max(0.15, Number.isFinite(options.boundsSpanY) ? (options.boundsSpanY as number) : swayHeightM)
  const snowProfile = resolveDefaultSnowProfile(options, isFoliage)
  const isLowCover = options.isLowCover ?? options.isInteractiveGrass
  const albedoLift = options.albedoLift ?? (snowProfile === WS3D_SNOW_PROFILE.CLIFF_ROCK ? 1.34 : isFoliage && !isLowCover ? 1.22 : 1.0)
  const seasonKind = resolveSeasonFoliageKindIndex(options.seasonFoliageKind)
  const isInteractiveGrass = hasSway && Boolean(options.isInteractiveGrass)
  const hasFade = Boolean(fadeUniform)
  const hasEmissive = options.hasEmissiveMap ?? Boolean(mat.emissiveMap)
  const cacheKey = `ws3d_arch_v2_f${hasFade ? 1 : 0}_s${hasSway ? 1 : 0}_fol${isFoliage ? 1 : 0}_ig${isInteractiveGrass ? 1 : 0}_e${hasEmissive ? 1 : 0}`
  return {
    swayAmp, hasSway, isFoliage, swayHeightM, swayMinY, invertWindHeight,
    boundsMinY, boundsSpanY, snowProfile, albedoLift, seasonKind,
    isInteractiveGrass, hasFade, hasEmissive, cacheKey,
  }
}

export function applyWsArchShader(
  mat: THREE.MeshStandardMaterial,
  sharedUniforms: Ws3dShaderUniforms,
  fadeUniform: { value: number } | null = null,
  options: Ws3dArchShaderOptions = {},
): void {
  const cfg = resolveArchShaderConfig(mat, fadeUniform, options)
  const {
    swayAmp, hasSway, isFoliage, swayHeightM, swayMinY, invertWindHeight,
    boundsMinY, boundsSpanY, snowProfile, albedoLift, seasonKind,
    isInteractiveGrass, hasFade, hasEmissive, cacheKey,
  } = cfg

  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (shader) => {
    bindSharedLivingFragmentUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uNightGlow = sharedUniforms.uNightGlow
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength
    shader.uniforms.uWindDir = sharedUniforms.uWindDir
    shader.uniforms.uSeasonKind = { value: seasonKind }
    shader.uniforms.uSnowProfile = { value: snowProfile }
    shader.uniforms.uBoundsMinY = { value: boundsMinY }
    shader.uniforms.uBoundsSpanY = { value: boundsSpanY }
    shader.uniforms.uAlbedoLift = { value: albedoLift }
    if (hasSway) {
      shader.uniforms.uSwayAmp = { value: swayAmp }
      shader.uniforms.uSwayHeightM = { value: swayHeightM }
      shader.uniforms.uSwayMinY = { value: swayMinY }
      shader.uniforms.uInvertWindHeight = { value: invertWindHeight }
    }
    if (isInteractiveGrass) {
      shader.uniforms.uHeroPos = sharedUniforms.uHeroPos
      shader.uniforms.uHeroPush = sharedUniforms.uHeroPush
    }
    if (fadeUniform) shader.uniforms.uFadeAlpha = fadeUniform

    const vertHeader = [
      'varying vec3 vWsWorldPos;',
      'varying vec3 vWorldNormal;',
      'varying float vWsNormH;',
      isFoliage ? 'attribute float aTreeHide;\nvarying float vWsTreeFade;' : '',
      'uniform float uBoundsMinY;\nuniform float uBoundsSpanY;',
      hasSway
        ? 'uniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\nuniform float uSwayAmp;\nuniform float uSwayHeightM;\nuniform float uSwayMinY;\nuniform float uInvertWindHeight;'
        : '',
      isInteractiveGrass
        ? 'uniform vec3 uHeroPos;\nuniform vec4 uHeroPush;\nuniform sampler2D uWakeMap;\nuniform vec4 uWakeParams;\nuniform float uGrassWither;\nuniform vec4 uSeasonWeights;'
        : '',
    ].filter(Boolean).join('\n')

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertHeader}`)
      .replace('#include <begin_vertex>', isFoliage ? '#include <begin_vertex>\nvWsTreeFade = 1.0 - clamp(aTreeHide, 0.0, 1.0);' : '#include <begin_vertex>')
      .replace('#include <defaultnormal_vertex>', WORLD_NORMAL_VERTEX_CHUNK)
      .replace('#include <project_vertex>', buildLivingVertexProjectChunk({ hasSway, isInteractiveGrass, emitWorldPosVarying: true, emitNormHVarying: true }))
      .replace('#include <worldpos_vertex>', LIVING_WORLDPOS_VERTEX_CHUNK)

    const fragHeader = [
      'uniform float uTime;\nuniform float uWetness;\nuniform float uNightGlow;\nuniform float uSeasonSnow;\nuniform float uSnowMelt;\nuniform float uMeltWetness;',
      'uniform vec3 uSeasonFoliageTint;\nuniform vec4 uSeasonWeights;\nuniform float uEnableFourSeasons;\nuniform vec2 uWindDir;',
      'uniform float uSmoothGround;\nuniform float uSeasonKind;\nuniform float uSnowProfile;\nuniform vec4 uHearthPos;\nuniform vec4 uHearthPositions[4];\nuniform float uPuddleStrength;',
      'uniform float uAlbedoLift;\nuniform vec3 uSunDir;\nuniform vec3 uSunColor;',
      `uniform vec4 uShelterBoxMin[${WS3D_MAX_SHELTER_BOXES}];\nuniform vec4 uShelterBoxMax[${WS3D_MAX_SHELTER_BOXES}];`,
      hasFade ? 'uniform float uFadeAlpha;' : '',
      isFoliage ? 'varying float vWsTreeFade;' : '',
      'varying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nvarying float vWsNormH;',
      BAYER_GLSL_HELPER,
      VALUE_NOISE_GLSL_HELPER,
      SNOW_SHELTER_GLSL_HELPER,
      isFoliage ? SEASON_COLOR_GLSL_HELPER : '',
    ].filter(Boolean).join('\n')

    const doubleSideNormalFix = isFoliage
      ? '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing && vWorldNormal.y > 0.35) { normal = -normal; nonPerturbedNormal = normal; }\nelse if (!gl_FrontFacing && dot(vWorldNormal, uSunDir) > 0.0) { normal = -normal; nonPerturbedNormal = normal; }\n#endif'
      : '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing && vWorldNormal.y > 0.35) { normal = -normal; nonPerturbedNormal = normal; }\n#endif'

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragHeader}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${buildLivingSurfaceMapChunk({ isFoliage, hasFade, hasTreeHide: isFoliage, includePuddleRipples: false })}`)
      .replace('#include <normal_fragment_begin>', doubleSideNormalFix)
      .replace('#include <roughnessmap_fragment>', LIVING_SURFACE_ROUGHNESS_CHUNK)

    if (isFoliage) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', FOLIAGE_LIGHTING_END_CHUNK)
    }

    if (hasEmissive) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nfloat wsGlowScale = min(uNightGlow, 1.55);\ntotalEmissiveRadiance *= wsGlowScale;\ntotalEmissiveRadiance = min(totalEmissiveRadiance, vec3(0.92, 0.72, 0.42));',
      )
    }
  }
  mat.needsUpdate = true
}

function resolveTerrainSurfaceBlendKind(materialName?: string): number {
  const lower = (materialName || '').toLowerCase()
  if (lower.includes('mat_paving')) return 2.0
  return lower.includes('mat_turf') ? 1.0 : 0.0
}

function resolveTerrainSnowProfile(materialName?: string): Ws3dSnowProfile {
  const lower = (materialName || '').toLowerCase()
  return lower.includes('cliff') || lower.includes('rock') ? WS3D_SNOW_PROFILE.CLIFF_ROCK : WS3D_SNOW_PROFILE.TERRAIN_SOLID
}

export function applyWsDepthWindShader(
  depthMat: THREE.MeshDepthMaterial,
  sharedUniforms: Ws3dShaderUniforms,
  options: Ws3dArchShaderOptions,
): void {
  const swayAmp = options.foliageSway ?? 0
  const isFoliage = options.isFoliage ?? swayAmp > 0.001
  if (!isFoliage || swayAmp <= 0.001) return
  const safeHeight = Math.max(0.15, options.swayHeightM ?? 1.4)
  const swayMinY = Number.isFinite(options.swayMinY) ? (options.swayMinY as number) : 0
  const invertWindHeight = options.invertWindHeight === true ? 1.0 : 0.0
  const isInteractiveGrass = Boolean(options.isInteractiveGrass)
  const cacheKey = isInteractiveGrass ? 'ws3d_depth_wind_v1_ig1' : 'ws3d_depth_wind_v1'
  depthMat.customProgramCacheKey = () => cacheKey
  depthMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength
    shader.uniforms.uWindDir = sharedUniforms.uWindDir
    shader.uniforms.uSwayAmp = { value: swayAmp }
    shader.uniforms.uSwayHeightM = { value: safeHeight }
    shader.uniforms.uSwayMinY = { value: swayMinY }
    shader.uniforms.uInvertWindHeight = { value: invertWindHeight }
    if (isInteractiveGrass) {
      shader.uniforms.uHeroPos = sharedUniforms.uHeroPos
      shader.uniforms.uHeroPush = sharedUniforms.uHeroPush
      shader.uniforms.uWakeMap = sharedUniforms.uWakeMap
      shader.uniforms.uWakeParams = sharedUniforms.uWakeParams
      shader.uniforms.uGrassWither = sharedUniforms.uGrassWither
      shader.uniforms.uSeasonWeights = sharedUniforms.uSeasonWeights
    }
    const heroDecl = isInteractiveGrass
      ? '\nuniform vec3 uHeroPos;\nuniform vec4 uHeroPush;\nuniform sampler2D uWakeMap;\nuniform vec4 uWakeParams;\nuniform float uGrassWither;\nuniform vec4 uSeasonWeights;'
      : ''
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\nuniform float uSwayAmp;\nuniform float uSwayHeightM;\nuniform float uSwayMinY;\nuniform float uInvertWindHeight;${heroDecl}`,
      )
      .replace('#include <project_vertex>', buildLivingVertexProjectChunk({ hasSway: true, isInteractiveGrass, emitWorldPosVarying: false }))
  }
  depthMat.needsUpdate = true
}

export function applyWsTerrainShader(
  mat: THREE.MeshStandardMaterial,
  params: Ws3dTerrainShaderParams,
  sharedUniforms: Ws3dShaderUniforms,
): void {
  const hasSplat = Boolean(params.splatTex)
  const hasDirt = Boolean(params.dirtTex)
  const hasFlagstone = Boolean(params.flagstoneTex)
  const hasPebble = Boolean(params.pebbleTex)
  const hasSecondaryTurf = Boolean(params.secondaryTurfTex)
  const surfaceBlendKind = resolveTerrainSurfaceBlendKind(params.materialName)
  const terrainSnowProfile = resolveTerrainSnowProfile(params.materialName)
  const needsSeasonBlend = hasSplat || surfaceBlendKind > 0.5
  const secTag = hasSecondaryTurf ? '_st1' : ''
  const cacheKey = hasSplat || surfaceBlendKind > 0.5
    ? `ws3d_terrain_v3_s${hasSplat ? 1 : 0}_d${hasDirt ? 1 : 0}_f${hasFlagstone ? 1 : 0}_p${hasPebble ? 1 : 0}${secTag}`
    : `ws3d_terrain_v3_s0_d${hasDirt ? 1 : 0}_f${hasFlagstone ? 1 : 0}_p${hasPebble ? 1 : 0}_b0${secTag}`

  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (shader) => {
    bindSharedLivingFragmentUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uCloudOffset = sharedUniforms.uCloudOffset
    shader.uniforms.uCloudStrength = sharedUniforms.uCloudStrength
    shader.uniforms.uSurfaceBlendKind = { value: surfaceBlendKind }
    shader.uniforms.uSnowProfile = { value: terrainSnowProfile }
    shader.uniforms.uAlbedoLift = { value: terrainSnowProfile === WS3D_SNOW_PROFILE.CLIFF_ROCK ? 1.32 : 1.0 }
    if (hasSplat) {
      const splatImg = params.splatTex?.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | undefined
      const splatW = Math.max(1, splatImg?.naturalWidth ?? splatImg?.width ?? 1)
      const splatH = Math.max(1, splatImg?.naturalHeight ?? splatImg?.height ?? 1)
      shader.uniforms.uSplatMap = { value: params.splatTex }
      shader.uniforms.uSplatSize = { value: new THREE.Vector2(splatW, splatH) }
      shader.uniforms.uDirtTex = { value: params.dirtTex ?? params.splatTex }
      shader.uniforms.uFlagstoneTex = { value: params.flagstoneTex ?? params.splatTex }
      shader.uniforms.uPebbleTex = { value: params.pebbleTex ?? params.splatTex }
      shader.uniforms.uSecondaryTurfTex = { value: params.secondaryTurfTex ?? params.splatTex }
      shader.uniforms.uWorldOrigin = { value: new THREE.Vector2(params.worldOriginX ?? 0, params.worldOriginZ ?? 0) }
      shader.uniforms.uWorldSize = { value: new THREE.Vector2(params.worldW, params.worldD) }
      shader.uniforms.uGroundRepeatM = { value: params.groundRepeatM }
      shader.uniforms.uHasDirt = { value: hasDirt ? 1.0 : 0.0 }
      shader.uniforms.uHasFlagstone = { value: hasFlagstone ? 1.0 : 0.0 }
      shader.uniforms.uHasPebble = { value: hasPebble ? 1.0 : 0.0 }
      shader.uniforms.uHasSecondaryTurf = { value: hasSecondaryTurf ? 1.0 : 0.0 }
    }

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nvarying float vWsNormH;')
      .replace('#include <defaultnormal_vertex>', WORLD_NORMAL_VERTEX_CHUNK)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWsWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWsNormH = 0.0;')

    const splatDecls = hasSplat ? TERRAIN_SPLAT_UNIFORM_DECLS : ''
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;\nuniform float uWetness;\nuniform vec2 uCloudOffset;\nuniform float uCloudStrength;\nuniform vec2 uWindDir;
uniform float uSeasonSnow;\nuniform float uSnowMelt;\nuniform float uMeltWetness;\nuniform vec4 uSeasonWeights;\nuniform float uEnableFourSeasons;\nuniform float uSmoothGround;
uniform float uSnowProfile;\nuniform float uAlbedoLift;\nuniform vec4 uHearthPos;\nuniform vec4 uHearthPositions[4];\nuniform float uPuddleStrength;\nuniform float uSurfaceBlendKind;
uniform vec3 uSunDir;\nuniform vec3 uSunColor;
uniform vec4 uShelterBoxMin[${WS3D_MAX_SHELTER_BOXES}];\nuniform vec4 uShelterBoxMax[${WS3D_MAX_SHELTER_BOXES}];
${splatDecls}
varying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nvarying float vWsNormH;
${BAYER_GLSL_HELPER}
${CLOUD_NOISE_GLSL_HELPER}
${SNOW_SHELTER_GLSL_HELPER}
${needsSeasonBlend ? SEASON_COLOR_GLSL_HELPER : ''}`,
      )
      .replace('#include <map_fragment>', buildTerrainMapFragmentChunk(hasSplat, needsSeasonBlend))
      .replace('#include <roughnessmap_fragment>', LIVING_SURFACE_ROUGHNESS_CHUNK)
  }
  mat.needsUpdate = true
}

export function applyWsWaterfallShader(
  mat: THREE.MeshStandardMaterial,
  sharedUniforms: Ws3dShaderUniforms,
  halfWidthM?: number,
): void {
  const matName = (mat.name || '').toLowerCase()
  if (matName.includes('cliff') || matName.includes('turf') || matName.includes('rock')) {
    mat.transparent = false; mat.depthWrite = true
    mat.roughness = matName.includes('wet') ? 0.38 : 0.88; mat.metalness = 0.02
    const profile = matName.includes('turf') ? WS3D_SNOW_PROFILE.TERRAIN_SOLID : WS3D_SNOW_PROFILE.CLIFF_ROCK
    applyWsArchShader(mat, sharedUniforms, null, { foliageSway: 0, isFoliage: false, snowProfile: profile })
    return
  }
  if (mat.map) { mat.map.wrapS = THREE.RepeatWrapping; mat.map.wrapT = THREE.RepeatWrapping; mat.map.needsUpdate = true }
  mat.emissive.setHex(0x000000); mat.emissiveMap = null
  if (matName.includes('spray')) { mat.opacity = Math.min(mat.opacity, 0.36); mat.color.setHex(0x9ad8d8) }
  else if (matName.includes('foam')) { mat.opacity = Math.min(mat.opacity, 0.72); mat.color.setHex(0xa6e0de) }
  else mat.color.multiplyScalar(0.82)
  mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide
  enforceSinglePassMaterial(mat)
  mat.roughness = 0.28; mat.metalness = 0.04
  const resolvedHalfWidthM = halfWidthM && halfWidthM > 0.1 ? halfWidthM : (matName.includes('spray') ? 2.214 : 2.05)
  mat.customProgramCacheKey = () => 'ws3d_waterfall_v1'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime
    shader.uniforms.uNightGlow = sharedUniforms.uNightGlow
    shader.uniforms.uSeasonSnow = sharedUniforms.uSeasonSnow
    shader.uniforms.uWfHalfWidth = { value: resolvedHalfWidthM }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWfLocalX;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWfLocalX = position.x;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uNightGlow;\nuniform float uSeasonSnow;\nuniform float uWfHalfWidth;\nvarying float vWfLocalX;')
      .replace('#include <map_fragment>', WATERFALL_MAP_FRAGMENT_CHUNK)
      .replace('#include <emissivemap_fragment>', WATERFALL_EMISSIVE_FRAGMENT_CHUNK)
  }
  mat.needsUpdate = true
}
