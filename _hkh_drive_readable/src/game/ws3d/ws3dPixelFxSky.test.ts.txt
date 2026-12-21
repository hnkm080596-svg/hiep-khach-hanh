import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import viLocale from '@/locales/vi.json'
import enLocale from '@/locales/en.json'
import { createContactShadowTexture } from './ws3dActorCanvas'
import { createActorSharedAssets, disposeActorSharedAssets } from './ws3dActorUi'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dEncounterSpotsLayer } from './ws3dEncounterSpotsLayer'
import { AUTO_SEASON_DURATION_SEC, resolveActiveSeason } from './ws3dLivingWorldTypes'
import { createProtoLivingWorldRuntime } from './ws3dOriginalZoneHelpers'
import { PIXELFX_SKY_HEIGHT, PIXELFX_SKY_WIDTH, resolvePixelFxSkyFeatures, Ws3dPixelFxSky } from './ws3dPixelFxSky'
import { getProtoZoneRoute } from './ws3dProtoCatalog'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import { createWs3dShaderUniforms } from './ws3dShaders'
import { Ws3dTownCrowdController } from './ws3dTownCrowd'
import { Ws3dWildlifeController } from './ws3dWildlife'
import { resolveEffectiveScheduleState, SCHEDULED_3D_ENCOUNTER_SPOTS } from '@/core/world/WorldScheduleSystem'

describe('ws3dPixelFxSky, 4-Season Sync & 3D Encounter Layer', () => {
  it('syncs 4-season auto cycle >= 1 game day (1440s) and honors persisted time vs manual overrides', () => {
    expect(AUTO_SEASON_DURATION_SEC).toBe(1440)
    expect(resolveActiveSeason('auto', 0, 1)).toBe('spring')
    expect(resolveActiveSeason('auto', 0, 2)).toBe('summer')
    expect(resolveActiveSeason('auto', 0, 3)).toBe('autumn')
    expect(resolveActiveSeason('auto', 0, 4)).toBe('winter')
    expect(resolveActiveSeason('winter', 0, 1)).toBe('winter')

    const dn = new Ws3dDayNightController()
    const persistedNight = dn.update(0, 0.1, 'auto', {}, 'clear', 'summer', 0.78)
    expect(persistedNight.phase).toBe('night')
    expect(persistedNight.nightFactor).toBeGreaterThan(0.7)

    // Manual override from LiveTuner overrides persisted auto clock immediately.
    const forcedNoon = dn.update(0, 0.1, 'noon', {}, 'clear', 'summer', 0.78)
    expect(forcedNoon.phase).toBe('noon')
    expect(forcedNoon.nightFactor).toBe(0)
  })

  it('renders 320x180 nearest-neighbor PixelFX sky for all 4 day/night phases + rain storm within HDR safety limits', () => {
    expect(resolvePixelFxSkyFeatures('sect_vo_dang')).toEqual({ aurora: true, moonlightFog: false })
    expect(resolvePixelFxSkyFeatures('town_hac_thuy')).toEqual({ aurora: false, moonlightFog: true })
    expect(resolvePixelFxSkyFeatures('town_gia_hung')).toEqual({ aurora: false, moonlightFog: true })
    expect(resolvePixelFxSkyFeatures('sect_ngu_doc')).toEqual({ aurora: false, moonlightFog: true })
    expect(resolvePixelFxSkyFeatures('foot_thieu_lam')).toEqual({ aurora: false, moonlightFog: false })

    const sky = new Ws3dPixelFxSky('sect_vo_dang')
    expect(sky.texture.minFilter).toBe(THREE.NearestFilter)
    expect(sky.texture.magFilter).toBe(THREE.NearestFilter)
    expect(sky.texture.generateMipmaps).toBe(false)
    expect(sky.mesh.renderOrder).toBe(-10)
    expect(sky.mesh.userData.ws3dHideInReflection).toBe(true)

    const cam = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 340)
    cam.position.set(0, 12.6, 30.5)
    cam.lookAt(0, 1.2, 0)
    const dn = new Ws3dDayNightController()

    // Night clear (stars + moon + aurora + 3 cloud bands)
    const night = dn.update(0, 0.1, 'night')
    sky.update(2.4, cam.position, night, 'clear', cam)
    const nightTop = sky.samplePixel(10, 4)
    expect(nightTop[3]).toBe(255)
    expect(nightTop[0]).toBeLessThan(60)
    expect(nightTop[2]).toBeLessThan(80)
    expect(sky.mesh.position.distanceTo(cam.position)).toBeLessThan(cam.far)
    expect(sky.mesh.scale.x).toBeGreaterThan(sky.mesh.scale.y)

    // Dawn, noon, dusk, and storm phases produce distinct palettes cleanly.
    const noon = dn.update(0, 0.1, 'noon')
    sky.update(4.0, cam.position, noon, 'clear', cam)
    const noonTop = sky.samplePixel(10, 4)
    expect(noonTop[2]).toBeGreaterThan(nightTop[2] + 60)

    const dawn = dn.update(0, 0.1, 'dawn')
    sky.update(5.0, cam.position, dawn, 'clear', cam)
    const dawnHorizon = sky.samplePixel(20, 122)
    expect(dawnHorizon[0]).toBeGreaterThan(150)

    const dusk = dn.update(0, 0.1, 'dusk')
    sky.update(6.0, cam.position, dusk, 'clear', cam)
    const duskHorizon = sky.samplePixel(20, 122)
    expect(duskHorizon[0]).toBeGreaterThan(140)

    // Storm flash spike stays strictly bounded for HalfFloat HDR pipeline.
    sky.update(6.42, cam.position, night, 'rain', cam)
    const mat = sky.mesh.material as THREE.MeshBasicMaterial
    expect(mat.color.r).toBeLessThanOrEqual(1.25)
    expect(sky.getDiagnostics()).toMatchObject({
      width: PIXELFX_SKY_WIDTH,
      height: PIXELFX_SKY_HEIGHT,
      lastPhase: 'night',
      lastWeather: 'rain',
    })

    sky.dispose()
  })

  it('spawns interactive 3D encounter spot meshes matching schedule and disposes cleanly', () => {
    const layer = new Ws3dEncounterSpotsLayer()
    const sched = resolveEffectiveScheduleState({ timeOfDayOverride: 'night' })
    expect(sched.isNightSchedule).toBe(true)

    const giaHungSpot = SCHEDULED_3D_ENCOUNTER_SPOTS.find((s) => s.encounterId === 'RQ-COM-01')!
    layer.syncSpots([{ ...giaHungSpot, source: 'scheduled' }])
    expect(layer.getActiveSpotIds()).toEqual(['RQ-COM-01'])
    expect(layer.getInteractiveMeshes()).toHaveLength(1)
    expect(layer.getInteractiveMeshes()[0]?.userData).toEqual({
      interactiveKind: 'encounterSpot',
      targetId: 'RQ-COM-01',
      ws3dHideInReflection: true,
    })
    let spinningCrystals = 0
    let neonRings = 0
    layer.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.OctahedronGeometry) spinningCrystals += 1
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.RingGeometry) neonRings += 1
    })
    expect(spinningCrystals).toBe(0)
    expect(neonRings).toBe(0)
    layer.update(1.5)
    layer.syncSpots([])
    expect(layer.getActiveSpotIds()).toEqual([])
    expect(layer.getInteractiveMeshes()).toHaveLength(0)
    layer.dispose()
  })

  it('switches WS3D crowd, disciples, and diurnal/nocturnal wildlife on day/dusk/night schedules', async () => {
    const dayState = resolveEffectiveScheduleState({ timeOfDayOverride: 'noon' })
    const duskState = resolveEffectiveScheduleState({ timeOfDayOverride: 'dusk' })
    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night' })

    const root = new THREE.Group()
    const shadowTex = createContactShadowTexture()
    const assets = createActorSharedAssets(shadowTex)
    const rigStore = new Ws3dRig2dAssetStore()
    const sheetRenderer = new Ws3dRig2dSheetRenderer(rigStore)
    const crowd = new Ws3dTownCrowdController(root, assets, rigStore, sheetRenderer, () => 0)
    const heroPos = new THREE.Vector3(0, 0, 10)

    crowd.setZone('town_gia_hung')
    crowd.update(1.0, 0.016, 0, heroPos, false, dayState)
    expect(crowd.getDiagnostic().visibleVendors).toBe(9)

    crowd.update(2.0, 0.016, 0, heroPos, false, duskState)
    const duskDiag = crowd.getDiagnostic()
    expect(duskDiag.visibleVendors).toBe(9)
    expect(duskDiag.vendors.every((v) => v.pose === 'walk')).toBe(true)

    crowd.update(3.0, 0.016, 0, heroPos, false, nightState)
    expect(crowd.getDiagnostic().visibleVendors).toBe(0)

    crowd.setZone('sect_tung_son_thieu_lam')
    crowd.update(4.0, 0.016, 0, heroPos, false, dayState)
    expect(crowd.getDiagnostic().visibleDisciples).toBe(8)
    crowd.update(5.0, 0.016, 0, heroPos, false, nightState)
    const tlNight = crowd.getDiagnostic()
    expect(tlNight.visibleDisciples).toBe(2)
    expect(tlNight.disciples.filter((d) => d.visible).every((d) => d.pose === 'idle')).toBe(true)

    crowd.dispose()
    sheetRenderer.dispose()
    rigStore.disposeAll()
    disposeActorSharedAssets(assets)
    shadowTex.dispose()

    // Verify diurnal ground animals hide at night while fireflies/bats become active.
    const fakeImg = { naturalWidth: 32, naturalHeight: 32 } as HTMLImageElement
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            schemaVersion: '1.0.0-hd2d-fx',
            mitAttribution: 'MIT',
            count: 2,
            effects: [
              { id: 'critters/butterfly', name: 'Butterfly', category: 'critters', sheet: 'b.webp', frameWidth: 32, frameHeight: 32, frameCount: 4, cols: 2, rows: 2, imageWidth: 64, imageHeight: 64, fps: 8, loop: true, pivot: [16, 16], mitAttribution: 'MIT' },
              { id: 'critters/bat', name: 'Bat', category: 'critters', sheet: 'bat.webp', frameWidth: 32, frameHeight: 32, frameCount: 4, cols: 2, rows: 2, imageWidth: 64, imageHeight: 64, fps: 8, loop: true, pivot: [16, 16], mitAttribution: 'MIT' },
            ],
          }),
          { status: 200 },
        )) as typeof fetch,
      loadImageFn: async () => fakeImg,
    })
    const wildlife = new Ws3dWildlifeController(cache, { minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, [], false, { wx: 20, wz: 20 })
    await wildlife.spawnAll([
      { kind: 'butterfly', count: 1 },
      { kind: 'bat', count: 1 },
      { kind: 'chicken_1', count: 1 },
      { kind: 'fireflies', count: 1 },
    ])
    const dn = new Ws3dDayNightController()
    const noonDn = dn.update(0, 0.1, 'noon')
    const nightDn = dn.update(0, 0.1, 'night')

    wildlife.update(0.05, 1.0, noonDn, new THREE.Vector3(0, 0, -1), dayState)
    expect(wildlife.root.getObjectByName('WS3D_ProceduralFireflyCores')?.visible).toBe(false)
    const meshesNoon = wildlife.root.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshesNoon.some((m) => m.visible)).toBe(true)

    wildlife.update(0.05, 2.0, nightDn, new THREE.Vector3(0, 0, -1), nightState)
    expect(wildlife.root.getObjectByName('WS3D_ProceduralFireflyCores')?.visible).toBe(true)
    const visibleNocturnalMeshes = wildlife.root.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.visible)
    // Only bat (non-instanced) + 2 procedural firefly InstancedMesh layers stay visible at night (butterfly + chicken_1 + chicken shadow hidden).
    expect(visibleNocturnalMeshes.filter((m) => !(m instanceof THREE.InstancedMesh))).toHaveLength(1)
    expect(visibleNocturnalMeshes.filter((m) => m instanceof THREE.InstancedMesh)).toHaveLength(2)

    wildlife.dispose()
    cache.disposeAll()
  })

  it('threads worldDayCount through ProtoLivingWorldRuntime so Day 2 auto season resolves to summer at elapsedSec=0 and exposes all M5 encounter error locales', () => {
    const route = getProtoZoneRoute('town_gia_hung')!
    const runtime = createProtoLivingWorldRuntime({
      wsUniforms: createWs3dShaderUniforms(),
      theme: route.biomeTheme,
      primaryHearth: null,
      scalableGrassMeshes: [],
      getGroundHeight: () => 0,
    })
    const ctx = runtime.resolveFrameContext(0, 'biome', 'auto', 2)
    expect(ctx.activeSeason).toBe('summer')
    expect(runtime.setSeasonMode('auto')).toBe('summer')

    const requiredErrorKeys = [
      'encounter_not_found',
      'encounter_schedule_mismatch',
      'daily_encounter_cap_reached',
      'out_of_range',
    ] as const
    for (const k of requiredErrorKeys) {
      const viStr = (viLocale.m5.errors as Record<string, string>)[k]
      const enStr = (enLocale.m5.errors as Record<string, string>)[k]
      expect(viStr).toBeTruthy()
      expect(enStr).toBeTruthy()
      expect(viStr).not.toContain('|')
      expect(enStr).not.toContain('|')
    }
  })
})
