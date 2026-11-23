// Unified WS 3D atmosphere controller: weather particles, additive fire/glow FX, sunlit God-Rays, and valley mist.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Hd2dFxEntryDef, WeatherOverrideMode, Ws3dFogSheetAnchor, Ws3dLightBeamAnchor } from './ws3dSchema'
import type { Ws3dWaterArea } from './ws3dWater'
import {
  createMistPuffTexture,
  createPixelFlakeTexture,
  createWeatherParticlePool,
  FOG_SHEET_FRAG,
  FOG_SHEET_VERT,
  LIGHT_BEAM_FRAG,
  LIGHT_BEAM_VERT,
  normalizeWeatherKind,
  resolveEffectiveWeather,
  sampleWindAt,
  stepWeatherParticleMesh,
  WEATHER_STYLE_TABLE,
  type ActiveWeatherKind,
  type ParticleInstance,
} from './ws3dWeatherParticles'

export type { ActiveWeatherKind }
export { resolveEffectiveWeather, sampleWindAt }

export interface Ws3dWorldBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

interface FxBillboard {
  readonly mesh: THREE.Mesh
  readonly texture: THREE.Texture
  readonly material: THREE.MeshBasicMaterial
  readonly entry: Hd2dFxEntryDef
  readonly nightOnly: boolean
  readonly baseOpacity: number
  lastFrame: number
}

const NOOP_RAYCAST = (): void => undefined

function isAdditiveFxId(fxId: string): boolean {
  const low = fxId.toLowerCase()
  return low.includes('fire') || low.includes('brazier') || low.includes('campfire') || low.includes('firefl') || low.includes('ember')
}

export class Ws3dAtmosphereController {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache
  private readonly biomeDefault: string
  private readonly disposables: { dispose: () => void }[] = []

  private readonly dummy = new THREE.Object3D()
  private readonly particles: ParticleInstance[]
  private readonly particleMesh: THREE.InstancedMesh
  private readonly particleMat: THREE.MeshBasicMaterial
  private readonly rainSplashMesh: THREE.InstancedMesh
  private readonly beamGroup = new THREE.Group()
  private readonly beamUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.095 },
    uColor: { value: new THREE.Color(0xfff1cc) },
  }
  private readonly fogEntries: Array<{ readonly uniforms: Record<string, THREE.IUniform>; readonly baseOpacity: number }> = []
  private readonly fxBillboards: FxBillboard[] = []

  private readonly mistTex: THREE.DataTexture
  private readonly flakeTex: THREE.DataTexture
  private activeKind: ActiveWeatherKind
  private appliedMapKind: ActiveWeatherKind | null = null
  private disposed = false

  constructor(
    assetCache: Ws3dAssetCache,
    biomeWeatherDefault: string,
    bounds: Ws3dWorldBounds,
    waterAreas: readonly Ws3dWaterArea[] = [],
    lightBeams?: readonly Ws3dLightBeamAnchor[],
    fogSheets?: readonly Ws3dFogSheetAnchor[],
  ) {
    this.root.name = 'WS3D_Atmosphere'
    this.root.raycast = NOOP_RAYCAST
    this.assetCache = assetCache
    this.biomeDefault = biomeWeatherDefault
    this.activeKind = normalizeWeatherKind(biomeWeatherDefault)
    this.particles = createWeatherParticlePool(220)
    this.mistTex = createMistPuffTexture(this.disposables)
    this.flakeTex = createPixelFlakeTexture(this.disposables)

    const pGeo = new THREE.PlaneGeometry(0.18, 0.28)
    this.particleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.syncParticleMap(this.activeKind)
    this.particleMesh = new THREE.InstancedMesh(pGeo, this.particleMat, 220)
    this.particleMesh.frustumCulled = false
    this.particleMesh.raycast = NOOP_RAYCAST
    this.disposables.push(pGeo, this.particleMat)
    this.root.add(this.particleMesh)

    const sGeo = new THREE.RingGeometry(0.08, 0.16, 12)
    sGeo.rotateX(-Math.PI / 2)
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xbce6f2,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.rainSplashMesh = new THREE.InstancedMesh(sGeo, sMat, 72)
    this.rainSplashMesh.frustumCulled = false
    this.rainSplashMesh.raycast = NOOP_RAYCAST
    this.disposables.push(sGeo, sMat)
    this.root.add(this.rainSplashMesh)

    this.buildLightBeams(bounds, lightBeams)
    this.buildFogSheets(bounds, waterAreas, fogSheets)
  }

  private buildLightBeams(bounds: Ws3dWorldBounds, custom?: readonly Ws3dLightBeamAnchor[]): void {
    const spanX = bounds.maxX - bounds.minX
    const spanZ = bounds.maxZ - bounds.minZ
    const anchors: readonly Ws3dLightBeamAnchor[] =
      custom && custom.length > 0
        ? custom
        : [
            { wx: bounds.minX + spanX * 0.28, wy: 7.4, wz: bounds.minZ + spanZ * 0.36, widthM: 5.4, heightM: 18.0, rotY: 0.12, tiltZ: -0.36 },
            { wx: bounds.minX + spanX * 0.54, wy: 7.8, wz: bounds.minZ + spanZ * 0.34, widthM: 6.0, heightM: 19.0, rotY: -0.08, tiltZ: -0.38 },
            { wx: bounds.minX + spanX * 0.74, wy: 7.2, wz: bounds.minZ + spanZ * 0.42, widthM: 5.2, heightM: 17.5, rotY: 0.05, tiltZ: -0.35 },
          ]

    const mat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms,
      vertexShader: LIGHT_BEAM_VERT,
      fragmentShader: LIGHT_BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const geo = new THREE.PlaneGeometry(1, 1)
    this.disposables.push(geo, mat)
    this.beamGroup.name = 'WS3D_LightBeams'
    for (const a of anchors) {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(a.wx, a.wy ?? 7.2, a.wz)
      m.scale.set(a.widthM ?? 5.4, a.heightM ?? 18.0, 1)
      m.rotation.set(0.14, a.rotY ?? 0.05, a.tiltZ ?? -0.36)
      m.renderOrder = 5
      m.raycast = NOOP_RAYCAST
      this.beamGroup.add(m)
    }
    this.root.add(this.beamGroup)
  }

  private buildFogSheets(bounds: Ws3dWorldBounds, waterAreas: readonly Ws3dWaterArea[], custom?: readonly Ws3dFogSheetAnchor[]): void {
    const spanX = bounds.maxX - bounds.minX
    const spanZ = bounds.maxZ - bounds.minZ
    const anchors: Ws3dFogSheetAnchor[] =
      custom && custom.length > 0
        ? [...custom]
        : [
            { wx: bounds.minX + spanX * 0.32, wy: 0.55, wz: bounds.minZ + spanZ * 0.28, widthM: 22, depthM: 12, rotY: 0.1, opacity: 0.2 },
            { wx: bounds.minX + spanX * 0.68, wy: 0.62, wz: bounds.minZ + spanZ * 0.31, widthM: 24, depthM: 12, rotY: -0.14, opacity: 0.18 },
          ]
    if ((!custom || custom.length === 0) && waterAreas.length > 0) {
      const step = Math.max(1, Math.floor(waterAreas.length / 3))
      for (let i = 0; i < waterAreas.length && anchors.length < 5; i += step) {
        const wa = waterAreas[i]!
        anchors.push({
          wx: (wa.minX + wa.maxX) * 0.5,
          wy: 0.25,
          wz: (wa.minZ + wa.maxZ) * 0.5,
          widthM: 18,
          depthM: 8.5,
          rotY: (i % 2 === 0 ? 1 : -1) * 0.08,
          opacity: 0.2,
        })
      }
    }

    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    this.disposables.push(geo)
    const fogGroup = new THREE.Group()
    fogGroup.name = 'WS3D_FogSheets'
    for (let i = 0; i < anchors.length; i += 1) {
      const a = anchors[i]!
      const baseOpacity = a.opacity ?? 0.2
      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uOpacity: { value: baseOpacity },
        uFogColor: { value: new THREE.Color(0xdfeee6) },
        uPhaseOffset: { value: i * 1.37 },
      }
      const mat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FOG_SHEET_VERT,
        fragmentShader: FOG_SHEET_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      this.disposables.push(mat)
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(a.wx, a.wy ?? 0.35, a.wz)
      mesh.scale.set(a.widthM ?? 18, 1, a.depthM ?? 9)
      mesh.rotation.y = a.rotY ?? 0
      mesh.renderOrder = 4
      mesh.raycast = NOOP_RAYCAST
      fogGroup.add(mesh)
      this.fogEntries.push({ uniforms, baseOpacity })
    }
    this.root.add(fogGroup)
  }

  public async spawnFxBillboard(
    fxId: string,
    wx: number,
    wy: number,
    wz: number,
    scaleM: number,
    options: { readonly nightOnly?: boolean; readonly opacity?: number } = {},
  ): Promise<void> {
    if (this.disposed) return
    const manifest = await this.assetCache.loadFxManifest()
    if (this.disposed || !manifest) return
    const entry = manifest.effects.find((e) => e.id === fxId)
    if (!entry) return

    const baseTex = await this.assetCache.loadFxTexture(entry)
    if (this.disposed) return
    const tex = baseTex.clone()
    tex.magFilter = THREE.NearestFilter
    tex.minFilter = THREE.NearestFilter
    tex.generateMipmaps = false
    tex.repeat.set(1 / entry.cols, 1 / entry.rows)
    tex.offset.set(0, 1 - 1 / entry.rows)
    tex.needsUpdate = true

    const wM = (entry.frameWidth / 32) * scaleM
    const hM = (entry.frameHeight / 32) * scaleM
    const geo = new THREE.PlaneGeometry(wM, hM)
    const baseOpacity = options.opacity ?? 0.92
    const additive = isAdditiveFxId(fxId)
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(wx, wy + hM * 0.5, wz)
    mesh.renderOrder = 7
    mesh.raycast = NOOP_RAYCAST
    this.disposables.push(tex, geo, mat)
    this.root.add(mesh)
    this.fxBillboards.push({ mesh, texture: tex, material: mat, entry, nightOnly: options.nightOnly ?? false, baseOpacity, lastFrame: -1 })
  }

  private syncParticleMap(kind: ActiveWeatherKind): void {
    if (this.appliedMapKind === kind) return
    this.appliedMapKind = kind
    const nextMap = kind === 'mist' ? this.mistTex : kind === 'rain' ? null : this.flakeTex
    if (this.particleMat.map !== nextMap) {
      this.particleMat.map = nextMap
      this.particleMat.needsUpdate = true
    }
  }

  public update(
    deltaSec: number,
    elapsedSec: number,
    focusWorldPos: THREE.Vector3,
    mode: WeatherOverrideMode,
    dayNight: Ws3dDayNightState,
    windStrength: number,
    windAngleRad: number,
  ): void {
    if (this.disposed) return
    this.activeKind = resolveEffectiveWeather(mode, this.biomeDefault)
    this.syncParticleMap(this.activeKind)
    const spec = WEATHER_STYLE_TABLE[this.activeKind]
    this.rainSplashMesh.visible = this.activeKind === 'rain'
    this.particleMesh.visible = spec.count > 0
    if (spec.count > 0) {
      this.particleMat.color.setHex(spec.colorHex)
      this.particleMat.opacity = spec.opacity
      const wind = sampleWindAt(focusWorldPos.x, focusWorldPos.z, elapsedSec, windStrength, windAngleRad)
      stepWeatherParticleMesh(
        this.activeKind, spec, this.particles, this.particleMesh, this.rainSplashMesh,
        this.dummy, deltaSec, elapsedSec, focusWorldPos, wind.x, wind.z,
      )
    }

    this.beamUniforms.uTime.value = elapsedSec
    const dayVis = Math.max(0, 1 - dayNight.nightFactor * 1.65)
    const beamScale = this.activeKind === 'rain' ? 0.12 : this.activeKind === 'mist' ? 0.65 : 1.0
    this.beamGroup.visible = dayVis * beamScale > 0.04
    this.beamUniforms.uOpacity.value = 0.095 * dayVis * beamScale
    this.beamUniforms.uColor.value.setHex(dayNight.phase === 'dawn' || dayNight.phase === 'dusk' ? 0xffd59c : 0xfff3d4)

    const fogBoost = (this.activeKind === 'mist' ? 1.55 : this.activeKind === 'rain' ? 1.25 : 1.0) * (1 + dayNight.nightFactor * 0.25)
    for (const f of this.fogEntries) {
      f.uniforms.uTime!.value = elapsedSec
      f.uniforms.uOpacity!.value = Math.min(0.42, f.baseOpacity * fogBoost)
      ;(f.uniforms.uFogColor!.value as THREE.Color).copy(dayNight.fogColor)
    }

    const nightVis = Math.max(0, Math.min(1, (dayNight.nightFactor - 0.25) / 0.3))
    for (const fx of this.fxBillboards) {
      if (fx.nightOnly) {
        fx.mesh.visible = nightVis > 0.02
        fx.material.opacity = fx.baseOpacity * nightVis
        if (!fx.mesh.visible) continue
      }
      const frame = Math.floor(elapsedSec * fx.entry.fps) % fx.entry.frameCount
      if (frame !== fx.lastFrame) {
        fx.lastFrame = frame
        const col = frame % fx.entry.cols
        const row = Math.floor(frame / fx.entry.cols)
        fx.texture.offset.set(col / fx.entry.cols, 1 - (row + 1) / fx.entry.rows)
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.root.parent?.remove(this.root)
    for (const d of this.disposables) d.dispose()
    this.disposables.length = 0
    this.fxBillboards.length = 0
  }
}
