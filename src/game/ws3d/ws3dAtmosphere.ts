// Unified WS 3D atmosphere controller: GPU 3-tier snowfall, botanical leaves, rain, God-Rays, and valley mist.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dProtoFxBillboardDef } from './ws3dProtoSchema'
import { bakeSnowGroundHeightTexture, Ws3dGpuSnowfallController } from './ws3dGpuSnowfall'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import { resolveSeasonWeatherDefault, type Ws3dActiveSeason, type Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import type { Hd2dFxEntryDef, WeatherOverrideMode, Ws3dFogSheetAnchor, Ws3dLightBeamAnchor } from './ws3dSchema'
import type { Ws3dShaderUniforms } from './ws3dShaders'
import type { Ws3dWaterArea } from './ws3dWater'
import { isAmbientWindSuppressedZone, Ws3dAmbientWindWeather, type AmbientWindDiagnostics } from './ws3dAmbientWindWeather'
import {
  createMistPuffTexture, createPixelFlakeTexture, createRainSplashPool, createRainStreakTexture,
  createWeatherParticlePool, FOG_SHEET_FRAG, FOG_SHEET_VERT, LIGHT_BEAM_FRAG, LIGHT_BEAM_VERT,
  normalizeWeatherKind, RAIN_SPLASH_FRAG, RAIN_SPLASH_VERT, resolveEffectiveWeather, sampleRainWindAt,
  sampleWindAt, stepWeatherParticleMesh, WEATHER_STYLE_TABLE, type ActiveWeatherKind,
  type ParticleInstance, type RainSplashInstance, type WeatherParallaxState, type WeatherStepOptions,
} from './ws3dWeatherParticles'

export type { ActiveWeatherKind }
export { resolveEffectiveWeather, sampleRainWindAt, sampleWindAt }

export interface Ws3dWorldBounds { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
interface FxBillboard {
  readonly mesh: THREE.Mesh; readonly texture: THREE.Texture; readonly material: THREE.MeshBasicMaterial
  readonly entry: Hd2dFxEntryDef; readonly nightOnly: boolean; readonly baseOpacity: number
  readonly phaseOffsetSec: number; lastFrame: number
}

const NOOP_RAYCAST = (): void => undefined
const WEATHER_COUNT_SCALE: Readonly<Record<Ws3dQualityProfile, number>> = { low: 0.4, medium: 0.7, high: 1.0, ultra: 1.0 }

function isAdditiveFxId(fxId: string): boolean {
  const low = fxId.toLowerCase()
  return low.includes('fire') || low.includes('brazier') || low.includes('campfire') || low.includes('firefl') || low.includes('ember')
}

export class Ws3dAtmosphereController {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache; private readonly biomeDefault: string
  private readonly disposables: { dispose: () => void }[] = []
  private readonly dummy = new THREE.Object3D()
  private readonly particles: ParticleInstance[]; private readonly rainSplashes: RainSplashInstance[]
  private readonly getGroundHeight?: (wx: number, wz: number) => number
  private readonly particleMesh: THREE.InstancedMesh; private readonly particleMat: THREE.MeshBasicMaterial
  private readonly rainSplashMesh: THREE.InstancedMesh; private readonly gpuSnowfall: Ws3dGpuSnowfallController
  private readonly beamGroup = new THREE.Group(); private readonly fogGroup = new THREE.Group()
  private readonly beamEntries: Array<{ readonly mesh: THREE.Mesh; readonly groundPos: THREE.Vector3; readonly heightM: number; readonly baseRotY: number }> = []
  private readonly beamAxis = new THREE.Vector3(); private readonly beamView = new THREE.Vector3()
  private readonly beamRight = new THREE.Vector3(); private readonly beamNormal = new THREE.Vector3()
  private readonly beamRotMat = new THREE.Matrix4()
  private readonly beamUniforms = { uTime: { value: 0 }, uOpacity: { value: 0.095 }, uColor: { value: new THREE.Color(0xfff1cc) } }
  private readonly fogEntries: Array<{ readonly uniforms: Record<string, THREE.IUniform>; readonly baseOpacity: number }> = []
  private readonly fxBillboards: FxBillboard[] = []; private readonly ambientWind: Ws3dAmbientWindWeather
  private readonly mistTex: THREE.DataTexture; private readonly flakeTex: THREE.DataTexture; private readonly rainStreakTex: THREE.DataTexture
  private readonly enableFourSeasons: boolean
  private readonly indoorSuppressed: boolean
  private activeKind: ActiveWeatherKind; private appliedMapKind: ActiveWeatherKind | null = null
  private activeSeason: Ws3dActiveSeason = 'summer'
  private qualityProfile: Ws3dQualityProfile = 'high'
  private readonly parallaxState: WeatherParallaxState = { prevFocusX: 0, prevFocusZ: 0, initialized: false }
  private disposed = false

  constructor(
    assetCache: Ws3dAssetCache, biomeWeatherDefault: string, bounds: Ws3dWorldBounds, waterAreas: readonly Ws3dWaterArea[] = [],
    lightBeams?: readonly Ws3dLightBeamAnchor[], fogSheets?: readonly Ws3dFogSheetAnchor[], getGroundHeight?: (wx: number, wz: number) => number,
    ambientWindOpts?: { readonly zoneId?: string; readonly indoorSuppressed?: boolean; readonly sharedUniforms?: Ws3dShaderUniforms },
  ) {
    this.root.name = 'WS3D_Atmosphere'; this.root.userData.ws3dHideInReflection = true; this.root.raycast = NOOP_RAYCAST
    this.assetCache = assetCache; this.biomeDefault = biomeWeatherDefault; this.getGroundHeight = getGroundHeight
    this.indoorSuppressed = Boolean(ambientWindOpts?.indoorSuppressed ?? isAmbientWindSuppressedZone(ambientWindOpts?.zoneId))
    this.enableFourSeasons = Boolean(
      (ambientWindOpts?.sharedUniforms?.uEnableFourSeasons?.value ?? 0) >= 0.5
      && !this.indoorSuppressed,
    )
    this.activeKind = normalizeWeatherKind(biomeWeatherDefault)
    this.particles = createWeatherParticlePool(480); this.rainSplashes = createRainSplashPool(128)
    this.mistTex = createMistPuffTexture(this.disposables); this.flakeTex = createPixelFlakeTexture(this.disposables); this.rainStreakTex = createRainStreakTexture(this.disposables)

    const pGeo = new THREE.PlaneGeometry(0.18, 0.28)
    pGeo.setAttribute('aAlphaFade', new THREE.InstancedBufferAttribute(new Float32Array(480).fill(1.0), 1))
    pGeo.setAttribute('aTileVariant', new THREE.InstancedBufferAttribute(new Float32Array(480).fill(-1.0), 1))
    this.particleMat = new THREE.MeshBasicMaterial({ map: getShared1x1WhiteTexture(), color: 0xffffff, transparent: true, alphaTest: 0.01, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
    this.particleMat.customProgramCacheKey = () => 'ws3d_weather_particle_v2'
    this.particleMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aAlphaFade;\nattribute float aTileVariant;\nvarying float vWsAlphaFade;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nif (aTileVariant > -0.5) {\n  float wsIdx = floor(aTileVariant + 0.5);\n  vMapUv = (vec2(mod(wsIdx, 2.0), 1.0 - floor(wsIdx * 0.5)) + vMapUv) * 0.5;\n}\n#endif')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWsAlphaFade = aAlphaFade;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWsAlphaFade;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing) diffuseColor.rgb *= vec3(0.76, 0.72, 0.68);\n#endif\ndiffuseColor.a *= clamp(vWsAlphaFade, 0.0, 1.0);')
    }
    this.syncParticleMap(this.activeKind)
    this.particleMesh = new THREE.InstancedMesh(pGeo, this.particleMat, 480)
    this.particleMesh.frustumCulled = false; this.particleMesh.renderOrder = 6; this.particleMesh.raycast = NOOP_RAYCAST
    this.disposables.push(pGeo, this.particleMat); this.root.add(this.particleMesh)

    const sGeo = new THREE.PlaneGeometry(0.46, 0.46); sGeo.rotateX(-Math.PI / 2)
    sGeo.setAttribute('aPulse', new THREE.InstancedBufferAttribute(new Float32Array(128), 1))
    const sMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xc8e4f4) }, uOpacity: { value: 0.62 } },
      vertexShader: RAIN_SPLASH_VERT, fragmentShader: RAIN_SPLASH_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    })
    this.rainSplashMesh = new THREE.InstancedMesh(sGeo, sMat, 128); this.rainSplashMesh.frustumCulled = false; this.rainSplashMesh.raycast = NOOP_RAYCAST
    this.disposables.push(sGeo, sMat); this.root.add(this.rainSplashMesh)

    this.gpuSnowfall = new Ws3dGpuSnowfallController(ambientWindOpts?.sharedUniforms)
    if (getGroundHeight) {
      const snowBounds = { minX: bounds.minX - 24, maxX: bounds.maxX + 24, minZ: bounds.minZ - 24, maxZ: bounds.maxZ + 24 }
      this.gpuSnowfall.setGroundHeightmap(bakeSnowGroundHeightTexture(snowBounds, getGroundHeight, this.disposables))
    }
    this.disposables.push(this.gpuSnowfall); this.root.add(this.gpuSnowfall.mesh)

    this.buildLightBeams(bounds, lightBeams); this.buildFogSheets(bounds, waterAreas, fogSheets)
    this.ambientWind = new Ws3dAmbientWindWeather({
      zoneId: ambientWindOpts?.zoneId ?? null,
      indoorSuppressed: ambientWindOpts?.indoorSuppressed ?? isAmbientWindSuppressedZone(ambientWindOpts?.zoneId),
      getGroundHeight,
    })
    this.root.add(this.ambientWind.root)
  }

  public getAmbientWindDiagnostics(): AmbientWindDiagnostics { return this.ambientWind.getDiagnostics() }
  public getActiveWeatherKind(): ActiveWeatherKind { return this.activeKind }
  public getGpuSnowCount(): number { return this.gpuSnowfall.getActiveCount() }
  public setSeason(season: Ws3dActiveSeason): void {
    this.activeSeason = season
    this.ambientWind.setSeason(season)
  }
  public setQualityProfile(profile: Ws3dQualityProfile): void {
    this.qualityProfile = profile; this.gpuSnowfall.setQualityProfile(profile)
    this.fogGroup.visible = profile !== 'low'
  }

  private buildLightBeams(bounds: Ws3dWorldBounds, custom?: readonly Ws3dLightBeamAnchor[]): void {
    const spanX = bounds.maxX - bounds.minX; const spanZ = bounds.maxZ - bounds.minZ
    const anchors: readonly Ws3dLightBeamAnchor[] = custom && custom.length > 0 ? custom : [
      { wx: bounds.minX + spanX * 0.28, wz: bounds.minZ + spanZ * 0.36, widthM: 5.4, heightM: 18.0, rotY: 0.12 },
      { wx: bounds.minX + spanX * 0.54, wz: bounds.minZ + spanZ * 0.34, widthM: 6.0, heightM: 19.0, rotY: -0.08 },
      { wx: bounds.minX + spanX * 0.74, wz: bounds.minZ + spanZ * 0.42, widthM: 5.2, heightM: 17.5, rotY: 0.05 },
    ]
    const mat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms, vertexShader: LIGHT_BEAM_VERT, fragmentShader: LIGHT_BEAM_FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    })
    const geo = new THREE.PlaneGeometry(1, 1); this.disposables.push(geo, mat); this.beamGroup.name = 'WS3D_LightBeams'
    for (const a of anchors) {
      const widthM = a.widthM ?? 5.4; const heightM = a.heightM ?? 18.0
      const groundY = a.wy ?? (this.getGroundHeight ? this.getGroundHeight(a.wx, a.wz) : 0)
      const groundPos = new THREE.Vector3(a.wx, groundY, a.wz)
      const m = new THREE.Mesh(geo, mat); m.position.copy(groundPos)
      m.scale.set(widthM, heightM, 1); m.renderOrder = 5; m.raycast = NOOP_RAYCAST
      this.beamEntries.push({ mesh: m, groundPos, heightM, baseRotY: a.rotY ?? 0.05 })
      this.beamGroup.add(m)
    }
    this.alignLightBeamsToSun(this.beamAxis.set(0.48, 0.58, 0.65).normalize(), 0)
    this.root.add(this.beamGroup)
  }

  private alignLightBeamsToSun(sunDir: THREE.Vector3, camYawRad = 0): void {
    const sx = Number.isFinite(sunDir.x) ? sunDir.x : 0.48
    const sy = Number.isFinite(sunDir.y) ? sunDir.y : 0.58
    const sz = Number.isFinite(sunDir.z) ? sunDir.z : 0.65
    this.beamAxis.set(sx, Math.max(0.32, sy), sz)
    if (this.beamAxis.lengthSq() < 1e-6) this.beamAxis.set(0.48, 0.58, 0.65)
    this.beamAxis.normalize()
    const safeYaw = Number.isFinite(camYawRad) ? camYawRad : 0
    for (const entry of this.beamEntries) {
      const yaw = safeYaw + entry.baseRotY
      this.beamView.set(Math.sin(yaw), 0, Math.cos(yaw))
      this.beamRight.crossVectors(this.beamAxis, this.beamView)
      if (this.beamRight.lengthSq() < 1e-5) this.beamRight.set(1, 0, 0)
      else this.beamRight.normalize()
      this.beamNormal.crossVectors(this.beamRight, this.beamAxis).normalize()
      this.beamRotMat.makeBasis(this.beamRight, this.beamAxis, this.beamNormal)
      entry.mesh.quaternion.setFromRotationMatrix(this.beamRotMat)
      entry.mesh.position.copy(entry.groundPos).addScaledVector(this.beamAxis, entry.heightM * 0.42)
    }
  }

  private buildFogSheets(bounds: Ws3dWorldBounds, waterAreas: readonly Ws3dWaterArea[], custom?: readonly Ws3dFogSheetAnchor[]): void {
    const spanX = bounds.maxX - bounds.minX; const spanZ = bounds.maxZ - bounds.minZ
    const anchors: Ws3dFogSheetAnchor[] = custom && custom.length > 0 ? [...custom] : [
      { wx: bounds.minX + spanX * 0.32, wy: 0.55, wz: bounds.minZ + spanZ * 0.28, widthM: 22, depthM: 12, rotY: 0.1, opacity: 0.2 },
      { wx: bounds.minX + spanX * 0.68, wy: 0.62, wz: bounds.minZ + spanZ * 0.31, widthM: 24, depthM: 12, rotY: -0.14, opacity: 0.18 },
    ]
    if ((!custom || custom.length === 0) && waterAreas.length > 0) {
      const step = Math.max(1, Math.floor(waterAreas.length / 3))
      for (let i = 0; i < waterAreas.length && anchors.length < 5; i += step) {
        const wa = waterAreas[i]!
        anchors.push({ wx: (wa.minX + wa.maxX) * 0.5, wy: 0.25, wz: (wa.minZ + wa.maxZ) * 0.5, widthM: 18, depthM: 8.5, rotY: (i % 2 === 0 ? 1 : -1) * 0.08, opacity: 0.2 })
      }
    }
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2); this.disposables.push(geo)
    this.fogGroup.name = 'WS3D_FogSheets'
    for (let i = 0; i < anchors.length; i += 1) {
      const a = anchors[i]!; const baseOpacity = a.opacity ?? 0.2
      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 }, uOpacity: { value: baseOpacity }, uFogColor: { value: new THREE.Color(0xdfeee6) }, uPhaseOffset: { value: i * 1.37 },
      }
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: FOG_SHEET_VERT, fragmentShader: FOG_SHEET_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
      const mesh = new THREE.Mesh(geo, mat); mesh.position.set(a.wx, a.wy ?? 0.35, a.wz); mesh.scale.set(a.widthM ?? 18, 1, a.depthM ?? 9)
      mesh.rotation.y = a.rotY ?? 0; mesh.renderOrder = 4; mesh.raycast = NOOP_RAYCAST
      this.disposables.push(mat); this.fogGroup.add(mesh); this.fogEntries.push({ uniforms, baseOpacity })
    }
    this.root.add(this.fogGroup)
  }

  public async spawnFxBillboard(
    fxId: string, wx: number, wy: number, wz: number, scaleM: number,
    options: { readonly nightOnly?: boolean; readonly opacity?: number; readonly blending?: 'normal' | 'additive'; readonly phaseOffset?: number } = {},
  ): Promise<void> {
    if (this.disposed) return
    const manifest = await this.assetCache.loadFxManifest(); if (this.disposed || !manifest) return
    const entry = manifest.effects.find((e) => e.id === fxId); if (!entry) return
    const baseTex = await this.assetCache.loadFxTexture(entry); if (this.disposed) return
    const tex = baseTex.clone(); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter
    tex.generateMipmaps = false; tex.repeat.set(1 / entry.cols, 1 / entry.rows); tex.offset.set(0, 1 - 1 / entry.rows); tex.needsUpdate = true
    const wM = (entry.frameWidth / 32) * scaleM; const hM = (entry.frameHeight / 32) * scaleM
    const pivotFromBottom = entry.pivot ? Math.max(0, (entry.frameHeight - entry.pivot[1]) / entry.frameHeight) : 0.08
    const geo = new THREE.PlaneGeometry(wM, hM)
    geo.translate(0, hM * (0.5 - pivotFromBottom), 0)
    const baseOpacity = options.opacity ?? 0.94
    const useAdditive = options.blending ? options.blending === 'additive' : isAdditiveFxId(fxId) && !fxId.endsWith('-flame')
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: options.nightOnly ? 0 : baseOpacity,
      depthWrite: false, blending: useAdditive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, forceSinglePass: true,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(wx, wy, wz); mesh.renderOrder = 7; mesh.raycast = NOOP_RAYCAST
    if (options.nightOnly) mesh.visible = false
    const defaultPhase = (this.fxBillboards.length * 0.43 + Math.abs(wx * 0.17 + wz * 0.23)) % 4.0
    this.disposables.push(tex, geo, mat); this.root.add(mesh)
    this.fxBillboards.push({
      mesh, texture: tex, material: mat, entry, nightOnly: options.nightOnly ?? false, baseOpacity,
      phaseOffsetSec: options.phaseOffset ?? defaultPhase, lastFrame: -1,
    })
  }

  public spawnSceneFxBillboards(
    billboards?: readonly Ws3dProtoFxBillboardDef[],
  ): Promise<void> {
    if (!billboards || billboards.length === 0) return Promise.resolve()
    const tasks: Promise<void>[] = []
    for (const b of billboards) {
      tasks.push(this.spawnFxBillboard(b.fxId, b.pos[0], b.pos[1], b.pos[2], b.scaleM, {
        nightOnly: b.nightOnly, opacity: b.opacity, blending: b.blending, phaseOffset: b.phaseOffset,
      }))
    }
    return Promise.all(tasks).then(() => undefined)
  }

  private syncParticleMap(kind: ActiveWeatherKind): void {
    if (this.appliedMapKind === kind) return
    this.appliedMapKind = kind
    const nextMap = kind === 'mist' ? this.mistTex : kind === 'rain' ? this.rainStreakTex : this.flakeTex
    swapWs3dMaterialMap(this.particleMat, nextMap)
  }

  public update(
    deltaSec: number, elapsedSec: number, focusWorldPos: THREE.Vector3, mode: WeatherOverrideMode,
    dayNight: Ws3dDayNightState, windStrength: number, windAngleRad: number,
    options?: Pick<WeatherStepOptions, 'camYawRad' | 'cameraPos'>,
  ): void {
    if (this.disposed) return
    const effectiveDefault = this.enableFourSeasons
      ? resolveSeasonWeatherDefault(this.activeSeason, this.biomeDefault)
      : this.biomeDefault
    const rawKind = resolveEffectiveWeather(mode, effectiveDefault)
    this.activeKind =
      this.indoorSuppressed &&
      (rawKind === 'snow' || rawKind === 'rain' || rawKind === 'falling-leaves' || rawKind === 'cherry-blossoms')
        ? 'clear'
        : rawKind
    const camYawRad = options?.camYawRad ?? 0
    this.ambientWind.update(deltaSec, elapsedSec, focusWorldPos, windStrength, windAngleRad, dayNight.nightFactor, camYawRad)
    const gustEnvelope01 = this.ambientWind.getGustEnvelope01()
    this.updatePrecipitation(deltaSec, elapsedSec, focusWorldPos, dayNight, windStrength, windAngleRad, camYawRad, gustEnvelope01, options?.cameraPos)
    this.updateBeamsFogAndFx(elapsedSec, dayNight, camYawRad)
  }

  private updatePrecipitation(
    deltaSec: number, elapsedSec: number, focusWorldPos: THREE.Vector3, dayNight: Ws3dDayNightState,
    windStrength: number, windAngleRad: number, camYawRad: number, gustEnvelope01: number, cameraPos?: THREE.Vector3,
  ): void {
    if (this.activeKind === 'snow') {
      this.particleMesh.visible = false; this.rainSplashMesh.visible = false; this.gpuSnowfall.setVisible(true)
      const groundBaseY = this.getGroundHeight ? this.getGroundHeight(focusWorldPos.x, focusWorldPos.z) : focusWorldPos.y
      this.gpuSnowfall.update({
        elapsedSec, deltaSec, focusPos: focusWorldPos, cameraPos, camYawRad, groundBaseY,
        windStrength, windAngleRad, gustEnvelope01, dayNightTint: dayNight.tintColor, farMistColor: dayNight.fogColor, nightFactor: dayNight.nightFactor,
      })
      return
    }
    this.gpuSnowfall.setVisible(false)
    if (this.activeKind !== 'falling-leaves' && this.activeKind !== 'cherry-blossoms') this.syncParticleMap(this.activeKind)
    else this.appliedMapKind = this.activeKind
    const spec = WEATHER_STYLE_TABLE[this.activeKind]
    this.rainSplashMesh.visible = this.activeKind === 'rain'; this.particleMesh.visible = spec.count > 0
    if (spec.count <= 0) return
    this.particleMat.color.setHex(spec.colorHex); this.particleMat.opacity = spec.opacity
    const wind = this.activeKind === 'rain' ? sampleRainWindAt(elapsedSec, windStrength, windAngleRad) : sampleWindAt(0, 0, elapsedSec, windStrength, windAngleRad)
    stepWeatherParticleMesh(
      this.activeKind, spec, this.particles, this.particleMesh, this.rainSplashMesh, this.dummy, deltaSec, elapsedSec,
      focusWorldPos, wind.x, wind.z, this.rainSplashes, this.getGroundHeight,
      { camYawRad, cameraPos, parallaxState: this.parallaxState, countScale: WEATHER_COUNT_SCALE[this.qualityProfile], gustEnvelope01 },
    )
  }

  private updateBeamsFogAndFx(elapsedSec: number, dayNight: Ws3dDayNightState, camYawRad = 0): void {
    this.beamUniforms.uTime.value = elapsedSec
    this.alignLightBeamsToSun(dayNight.sunDir, camYawRad)
    const sunUpVis = Math.max(0, Math.min(1, dayNight.sunDir.y / 0.12))
    const dayVis = Math.max(0, 1 - dayNight.nightFactor * 1.65) * sunUpVis
    const beamScale = this.activeKind === 'rain' ? 0 : this.activeKind === 'mist' ? 0.65 : 1.0
    this.beamGroup.visible = this.qualityProfile !== 'low' && dayVis * beamScale > 0.04
    this.beamUniforms.uOpacity.value = 0.095 * dayVis * beamScale
    this.beamUniforms.uColor.value.setHex(dayNight.phase === 'dawn' || dayNight.phase === 'dusk' ? 0xffd59c : 0xfff3d4)

    if (this.fogGroup.visible) {
      const fogBoost = (this.activeKind === 'mist' || this.activeKind === 'rain' ? 1.55 : 1.0) * (1 + dayNight.nightFactor * 0.25)
      for (const f of this.fogEntries) {
        f.uniforms.uTime!.value = elapsedSec; f.uniforms.uOpacity!.value = Math.min(0.42, f.baseOpacity * fogBoost)
        ;(f.uniforms.uFogColor!.value as THREE.Color).copy(dayNight.fogColor)
      }
    }

    const nightVis = Math.max(0, Math.min(1, (dayNight.nightFactor - 0.25) / 0.3))
    for (const fx of this.fxBillboards) {
      fx.mesh.rotation.y = camYawRad
      if (fx.nightOnly) { fx.mesh.visible = nightVis > 0.02; fx.material.opacity = fx.baseOpacity * nightVis; if (!fx.mesh.visible) continue }
      const phaseTime = Math.max(0, elapsedSec + fx.phaseOffsetSec)
      const frame = Math.floor(phaseTime * fx.entry.fps) % fx.entry.frameCount
      if (frame !== fx.lastFrame) {
        fx.lastFrame = frame; const col = frame % fx.entry.cols; const row = Math.floor(frame / fx.entry.cols)
        fx.texture.offset.set(col / fx.entry.cols, 1 - (row + 1) / fx.entry.rows)
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.ambientWind.dispose(); this.root.parent?.remove(this.root)
    for (const d of this.disposables) d.dispose(); this.disposables.length = 0; this.fxBillboards.length = 0
  }
}
