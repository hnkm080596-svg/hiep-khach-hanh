// Unit tests for Wuxia hero dissolve peel/reform timeline, opaque fallen hero,
// 256x256 proxy dissolve uniforms, 3D travel/respawn HDR VFX, and host contracts.
// @vitest-environment jsdom

import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { buildRespawnBeamVfx } from '@/core/world-combat/WorldCombatCastHelper'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { mountPhaserHost } from '@/game/PhaserHost'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDynamicLightPool } from './ws3dDynamicLightPool'
import {
  applyFallbackSpriteVisuals,
  createActorBinding,
  createActorSharedAssets,
  disposeActorBinding,
  disposeActorSharedAssets,
} from './ws3dActorUi'
import {
  bindHeroDissolveController,
  evaluateHeroDissolveFrame,
  HERO_DISSOLVE_PALETTE,
  HERO_DISSOLVE_TIMINGS,
  Ws3dHeroDissolveController,
} from './ws3dPlayerDissolve'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { createSyntheticRig2dV3Fixtures } from '../../../tests/helpers/ws3dRig2dTestFixtures'
import { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import {
  TRAVEL_RESPAWN_VFX_DURATIONS_MS,
  Ws3dTravelRespawnVfxController,
} from './ws3dTravelRespawnVfx'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dWorldHost } from './Ws3dWorldHost'

function createMockWebGlRenderer(): {
  readonly renderer: THREE.WebGLRenderer
  readonly renderSpy: ReturnType<typeof vi.fn>
} {
  let activeTarget: THREE.WebGLRenderTarget | null = null
  const clearColor = new THREE.Color(0x000000)
  let clearAlpha = 1
  const renderSpy = vi.fn()
  const mock = {
    toneMapping: THREE.NoToneMapping,
    shadowMap: { enabled: false, needsUpdate: false },
    getRenderTarget: () => activeTarget,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { activeTarget = t },
    getClearColor: (out: THREE.Color) => out.copy(clearColor),
    getClearAlpha: () => clearAlpha,
    setClearColor: (c: THREE.ColorRepresentation, a = 1) => {
      clearColor.set(c)
      clearAlpha = a
    },
    clear: vi.fn(),
    render: renderSpy,
  } as unknown as THREE.WebGLRenderer
  return { renderer: mock, renderSpy }
}

function createSyntheticStoreForDissolve(): Ws3dRig2dAssetStore {
  const { files, buffers } = createSyntheticRig2dV3Fixtures()
  return new Ws3dRig2dAssetStore({
    baseUrl: '/',
    fetchJsonFn: async (url) => files[url.replace(/^\//, '').split('?')[0] ?? ''] ?? null,
    fetchBufferFn: async (url) => buffers[url.replace(/^\//, '').split('?')[0] ?? ''] ?? null,
    loadImageFn: async () => ({ width: 256, height: 256 } as CanvasImageSource),
  })
}

describe('ws3dPlayerDissolve timeline & controller', () => {
  it('evaluates Peel (Crown -> Feet, 0..1200ms) with 28ms jitter, peak flash, cosine cut, and hidden lock', () => {
    const ctrl = new Ws3dHeroDissolveController()
    const f0 = ctrl.playDisintegrate()
    expect(f0.phase).toBe('peeling')
    expect(f0.mode).toBe(0)
    expect(f0.hidden).toBe(false)
    expect(f0.jitterPx).toBeCloseTo(1.6, 4)
    expect(f0.rimGlowHex).toBe(HERO_DISSOLVE_PALETTE.peelGlowHex)

    // 28ms square-wave jitter flips sign between buckets inside 0..220ms.
    expect(evaluateHeroDissolveFrame('peeling', 0).jitterPx).toBeCloseTo(1.6, 4)
    expect(evaluateHeroDissolveFrame('peeling', 28).jitterPx).toBeCloseTo(-1.6, 4)
    expect(evaluateHeroDissolveFrame('peeling', 56).jitterPx).toBeCloseTo(1.6, 4)
    expect(evaluateHeroDissolveFrame('peeling', 196).jitterPx).toBeCloseTo(-1.6, 4)

    // 220..300ms: peak white-gold flash, zero jitter.
    const fFlash = evaluateHeroDissolveFrame('peeling', 250)
    expect(fFlash.mode).toBe(0)
    expect(fFlash.jitterPx).toBe(0)
    expect(fFlash.flash).toBe(1)

    // 300..1150ms: cosine-eased top-down discard (mode = 1, cutV sweeps top -> bottom).
    const fStart = evaluateHeroDissolveFrame('peeling', 300)
    const fMid = evaluateHeroDissolveFrame('peeling', 725)
    const fEnd = evaluateHeroDissolveFrame('peeling', 1140)
    expect(fStart.mode).toBe(1)
    expect(fMid.mode).toBe(1)
    expect(fEnd.mode).toBe(1)
    expect(fStart.cutV).toBeCloseTo(HERO_DISSOLVE_TIMINGS.cutTopV, 4)
    expect(fMid.cutV).toBeCloseTo((HERO_DISSOLVE_TIMINGS.cutTopV + HERO_DISSOLVE_TIMINGS.cutBottomV) * 0.5, 3)
    expect(fEnd.cutV).toBeLessThan(0.06)
    expect(fStart.cutV).toBeGreaterThan(fMid.cutV)
    expect(fMid.cutV).toBeGreaterThan(fEnd.cutV)

    // >= 1150ms: locks hidden (mode = 3) and remains locked across extended waits until reform/unhide.
    ctrl.step(1.16)
    expect(ctrl.getCurrentFrame().mode).toBe(3)
    expect(ctrl.isHidden()).toBe(true)
    ctrl.step(3.0)
    expect(ctrl.getCurrentFrame().mode).toBe(3)
    expect(ctrl.isHidden()).toBe(true)

    // Explicit unhide clears hidden lock back to idle.
    ctrl.setTransitionHidden(false)
    expect(ctrl.isHidden()).toBe(false)
    expect(ctrl.isActive()).toBe(false)
    expect(ctrl.getCurrentFrame().mode).toBe(0)
  })

  it('evaluates Reform (Feet -> Crown, 0..1350ms) with hidden gather, bottom-up rise, and jade completion flash', () => {
    const ctrl = new Ws3dHeroDissolveController()
    const f0 = ctrl.playArrivalReform()
    expect(f0.mode).toBe(3)
    expect(f0.hidden).toBe(true)
    expect(f0.rimGlowHex).toBe(HERO_DISSOLVE_PALETTE.reformGlowHex)

    // 0..300ms remains hidden while ground ring gathers.
    ctrl.step(0.25)
    expect(ctrl.isHidden()).toBe(true)
    expect(ctrl.getCurrentFrame().mode).toBe(3)

    // 300..1150ms bottom-up materialization (mode = 2, cutV rises bottom -> top).
    ctrl.step(0.15) // 400ms
    const fEarly = ctrl.getCurrentFrame()
    expect(fEarly.mode).toBe(2)
    expect(fEarly.hidden).toBe(false)

    ctrl.step(0.325) // 725ms midpoint
    const fMid = ctrl.getCurrentFrame()
    expect(fMid.mode).toBe(2)
    expect(fMid.cutV).toBeGreaterThan(fEarly.cutV)

    ctrl.step(0.375) // 1100ms
    const fLate = ctrl.getCurrentFrame()
    expect(fLate.mode).toBe(2)
    expect(fLate.cutV).toBeGreaterThan(fMid.cutV)

    // 1150..1350ms gentle jade completion flash.
    ctrl.step(0.1) // 1200ms
    const fFinish = ctrl.getCurrentFrame()
    expect(fFinish.mode).toBe(0)
    expect(fFinish.hidden).toBe(false)
    expect(fFinish.flash).toBeGreaterThan(0.1)
    expect(fFinish.rimGlowHex).toBe(HERO_DISSOLVE_PALETTE.reformGlowHex)

    // >= 1350ms finishes cleanly to idle.
    ctrl.step(0.2) // 1400ms
    expect(ctrl.isActive()).toBe(false)
    expect(ctrl.isHidden()).toBe(false)
    expect(ctrl.getCurrentFrame().mode).toBe(0)
    expect(ctrl.getCurrentFrame().flash).toBe(0)
  })
})

describe('Opaque fallen hero (1.0) vs dead enemy (0.42) & Rig2D dissolve uniforms', () => {
  it('keeps fallen hero opaque (1.0) and dead enemies translucent (0.42) in Rig2D pool and fallback sprite', async () => {
    const { renderer, renderSpy } = createMockWebGlRenderer()
    const store = createSyntheticStoreForDissolve()
    await Promise.all([store.loadActor('vo_mon_nam_ba026'), store.loadActor('mob_son_tac_bc003')])
    const pool = new Ws3dRig2dPool(store)
    pool.setRenderer(renderer)

    const shared = createActorSharedAssets(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
    const heroBinding = createActorBinding('hero', shared, null, 2.5)
    const enemyBinding = createActorBinding('enemy_1', shared, null, 2.5)

    // 1. Rig2D Pool: dead hero stays 1.0 opaque; dead enemy fades to 0.42 transparent.
    pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, isHero: true, alive: false,
    })
    pool.stepActor({
      id: 'enemy_1', packId: 'mob_son_tac_bc003', binding: enemyBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, isHero: false, alive: false,
    })

    const heroQuad = heroBinding.group.getObjectByName('Rig2dQuad_hero') as THREE.Mesh
    const enemyQuad = enemyBinding.group.getObjectByName('Rig2dQuad_enemy_1') as THREE.Mesh
    const heroMat = heroQuad.material as THREE.MeshBasicMaterial
    const enemyMat = enemyQuad.material as THREE.MeshBasicMaterial
    expect(heroMat.opacity).toBe(1)
    expect(heroMat.transparent).toBe(false)
    expect(enemyMat.opacity).toBeCloseTo(0.42, 4)
    expect(enemyMat.transparent).toBe(true)
    expect((heroQuad.customDepthMaterial as THREE.MeshDepthMaterial).depthPacking).toBe(THREE.BasicDepthPacking)

    // Bound dissolve controller applies jitter, re-bake, and hidden lock automatically.
    const dissolveCtrl = new Ws3dHeroDissolveController()
    bindHeroDissolveController(renderer, dissolveCtrl)
    dissolveCtrl.playDisintegrate()
    renderSpy.mockClear()
    pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, isHero: true, alive: false,
    })
    expect(heroQuad.position.x).toBeGreaterThan(0.02)
    expect(renderSpy).toHaveBeenCalled()

    dissolveCtrl.step(1.2)
    pool.stepActor({
      id: 'hero', packId: 'vo_mon_nam_ba026', binding: heroBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, isHero: true, alive: false,
    })
    expect(heroQuad.visible).toBe(false)
    expect(heroBinding.shadowMesh.visible).toBe(false)
    bindHeroDissolveController(renderer, null)

    // 2. ws3dActorUi fallback sprite: dead hero = 1.0, dead enemy = 0.42.
    const heroFb = createActorBinding('hero_fb', shared, null, 2.5)
    const enemyFb = createActorBinding('enemy_fb', shared, null, 2.5)
    heroFb.spriteMat.map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    enemyFb.spriteMat.map = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    applyFallbackSpriteVisuals(heroFb, true, true, 0, false)
    applyFallbackSpriteVisuals(enemyFb, true, false, 0, false)
    expect(heroFb.spriteMat.opacity).toBe(1)
    expect(heroFb.spriteMat.transparent).toBe(false)
    expect(enemyFb.spriteMat.opacity).toBeCloseTo(0.42, 4)
    expect(enemyFb.spriteMat.transparent).toBe(true)

    heroFb.spriteMat.map.dispose()
    enemyFb.spriteMat.map.dispose()

    // 3. Ws3dRig2dSheetRenderer: dead whole-body sheets keep 0.42 opacity and apply uDissolveMode / uCellVBounds.
    await store.loadSheet('boss_sheet_01')
    const sheetRenderer = new Ws3dRig2dSheetRenderer(store)
    const sheetBinding = createActorBinding('boss_sheet', shared, null, 2.5)
    sheetRenderer.stepActor({
      id: 'boss_sheet', packId: 'boss_sheet_01', binding: sheetBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, alive: false, dissolve: dissolveCtrl.playDisintegrate(),
    })
    const sheetQuad = sheetBinding.group.getObjectByName('Rig2dQuad_boss_sheet') as THREE.Mesh
    const sheetMat = sheetQuad.material as THREE.MeshBasicMaterial
    expect(sheetMat.opacity).toBeCloseTo(0.42, 4)
    expect(sheetMat.transparent).toBe(true)
    const litHandle = sheetMat.userData.rig2dLitHandle as {
      uDissolveMode: { value: number }
      uDissolveTime: { value: number }
      uCellUBounds: { value: THREE.Vector2 }
      uCellVBounds: { value: THREE.Vector2 }
    }
    expect(litHandle.uDissolveMode.value).toBe(0)
    expect(litHandle.uCellUBounds.value.y).toBeGreaterThan(0.1)
    expect(litHandle.uCellVBounds.value.y).toBeGreaterThan(0.1)
    expect(sheetQuad.position.x).toBeGreaterThan(0.01)
    const activePeel = dissolveCtrl.step(0.55)
    sheetRenderer.stepActor({
      id: 'boss_sheet', packId: 'boss_sheet_01', binding: sheetBinding, pose: 'die', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, alive: false, dissolve: activePeel,
    })
    expect(litHandle.uDissolveMode.value).toBe(1)
    expect(litHandle.uDissolveTime.value).toBeCloseTo(0.55, 3)
    expect(sheetQuad.castShadow).toBe(false)
    const bounds = { bottomY: 0, topY: 0, widthM: 0 }
    expect(sheetRenderer.getSlotSilhouetteBounds('boss_sheet', bounds)).toBe(true)
    expect(bounds.topY).toBeGreaterThan(bounds.bottomY)
    expect(bounds.widthM).toBeGreaterThan(0.1)

    sheetRenderer.stepActor({
      id: 'boss_sheet', packId: 'boss_sheet_01', binding: sheetBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.1, visible: true, alive: true, dissolve: null,
    })
    expect(sheetQuad.castShadow).toBe(true)

    sheetRenderer.dispose()
    disposeActorBinding(sheetBinding)
    disposeActorBinding(heroBinding)
    disposeActorBinding(enemyBinding)
    disposeActorBinding(heroFb)
    disposeActorBinding(enemyFb)
    disposeActorSharedAssets(shared)
    pool.dispose()
    store.disposeAll()
  })
})

describe('ws3dTravelRespawnVfx & Ws3dWorldHost / PhaserHost contracts', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('enforces linear HDR shader law and completes disintegrate, departure seal, and arrival reform lifecycles', () => {
    const vfx = new Ws3dTravelRespawnVfxController()

    // Verify all procedural materials obey toneMapped: false, AdditiveBlending, depthWrite: false, zero tonemapping/colorspace chunks.
    const materials: THREE.ShaderMaterial[] = []
    vfx.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        materials.push(obj.material)
      }
    })
    expect(materials.length).toBeGreaterThanOrEqual(5)
    for (const mat of materials) {
      expect(mat.toneMapped).toBe(false)
      expect(mat.blending).toBe(THREE.AdditiveBlending)
      expect(mat.depthWrite).toBe(false)
      expect(mat.fragmentShader).not.toContain('tonemapping_fragment')
      expect(mat.fragmentShader).not.toContain('colorspace_fragment')
    }

    // Disintegrate: descending golden scan ring 1.75m -> 0.05m over 300..1150ms, finishes at 1200ms.
    vfx.playDisintegrate()
    expect(vfx.getActiveState().mode).toBe('disintegrate')
    expect(vfx.getActiveState().durationMs).toBe(TRAVEL_RESPAWN_VFX_DURATIONS_MS.disintegrate)
    for (let i = 0; i < 4; i += 1) vfx.update(0.075, 10, 0, 5, 0) // 300ms
    const yAt300 = vfx.getActiveState().scanRingHeightM
    for (let i = 0; i < 5; i += 1) vfx.update(0.085, 10, 0, 5, 0) // 725ms
    const yAt725 = vfx.getActiveState().scanRingHeightM
    for (let i = 0; i < 4; i += 1) vfx.update(0.1, 10, 0, 5, 0) // 1125ms
    const yAt1125 = vfx.getActiveState().scanRingHeightM
    expect(yAt300).toBeGreaterThan(1.65)
    expect(yAt725).toBeLessThan(1.0)
    expect(yAt725).toBeGreaterThan(0.8)
    expect(yAt1125).toBeLessThan(0.15)
    expect(vfx.getActiveCount()).toBeGreaterThan(0)
    vfx.update(0.1, 10, 0, 5, 0) // >= 1200ms
    expect(vfx.getActiveState().active).toBe(false)
    expect(vfx.getActiveCount()).toBe(0)

    // Departure seal: 650ms duration.
    vfx.playDepartureSeal()
    expect(vfx.getActiveState().durationMs).toBe(650)
    vfx.update(0.1, 10, 0, 5, 0)
    expect(vfx.getActiveCount()).toBeGreaterThanOrEqual(4)
    for (let i = 0; i < 6; i += 1) vfx.update(0.1, 10, 0, 5, 0)
    expect(vfx.getActiveState().active).toBe(false)

    // Arrival reform: 1350ms respawn vs 1650ms home/relay.
    vfx.playArrivalReform('respawn')
    expect(vfx.getActiveState().durationMs).toBe(1350)
    vfx.playArrivalReform('home')
    expect(vfx.getActiveState().durationMs).toBe(1650)
    vfx.update(0.1, 10, 0, 5, 0)
    expect(vfx.getActiveCount()).toBeGreaterThanOrEqual(4)
    for (let i = 0; i < 16; i += 1) vfx.update(0.1, 10, 0, 5, 0)
    expect(vfx.getActiveState().active).toBe(false)

    // Plugged cleanly into Ws3dVfxLayer.
    const vfxLayer = new Ws3dVfxLayer()
    vfxLayer.playHeroArrivalReform('relay')
    vfxLayer.update(0.1, 500, 420, 0)
    expect(vfxLayer.getVfxStats().activeMeshFxCount).toBeGreaterThan(0)
    vfxLayer.dispose()
    vfx.dispose()
  })

  it('uses zero vertical light pillar and drives outward particle shatter on disintegrate + inward particle convergence on arrival', () => {
    const vfx = new Ws3dTravelRespawnVfxController()

    // Strictly zero vertical light pillar / cylinder shaft meshes anywhere in the hierarchy.
    const meshNames: string[] = []
    let cylinderGeoCount = 0
    vfx.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshNames.push(obj.name)
        if (obj.geometry instanceof THREE.CylinderGeometry) cylinderGeoCount += 1
      }
    })
    expect(cylinderGeoCount).toBe(0)
    expect(meshNames.some((n) => /shaft|pillar|beam/i.test(n))).toBe(false)
    expect(meshNames).toContain('WS3D_HeroPixelMotes')
    expect(meshNames).toContain('WS3D_HeroEnergyStreaks')
    expect(meshNames).toContain('WS3D_HeroPixelStars')

    // Disintegrate: dense pixel particles shatter & expand outward away from hero body.
    vfx.playDisintegrate()
    for (let i = 0; i < 4; i += 1) vfx.update(0.1, 0, 0, 0, 0) // 400ms
    const disEarly = vfx.getActiveState()
    expect(disEarly.activeParticleCount).toBeGreaterThanOrEqual(40)
    for (let i = 0; i < 5; i += 1) vfx.update(0.1, 0, 0, 0, 0) // 900ms
    const disLate = vfx.getActiveState()
    expect(disLate.activeParticleCount).toBeGreaterThanOrEqual(120)
    expect(disLate.meanParticleRadiusM).toBeGreaterThan(disEarly.meanParticleRadiusM + 0.15)

    // Arrival reform: hundreds of particles gather in outer cloud and strictly converge INWARD onto hero silhouette.
    vfx.playArrivalReform('respawn')
    vfx.update(0.075, 0, 0, 0, 0)
    vfx.update(0.075, 0, 0, 0, 0) // 150ms gather cloud
    const arrGather = vfx.getActiveState()
    expect(arrGather.activeParticleCount).toBeGreaterThanOrEqual(100)
    expect(arrGather.meanParticleRadiusM).toBeGreaterThan(1.0)
    for (let i = 0; i < 8; i += 1) vfx.update(0.095, 0, 0, 0, 0) // ~910ms near lock-in
    const arrConverged = vfx.getActiveState()
    expect(arrConverged.activeParticleCount).toBeGreaterThanOrEqual(100)
    expect(arrConverged.meanParticleRadiusM).toBeLessThan(arrGather.meanParticleRadiusM - 0.35)

    // Edge cases: NaN/negative/zero dt, rapid mode interruption, and post-dispose safety.
    vfx.update(Number.NaN, 0, 0, 0, 0)
    vfx.update(-2, 0, 0, 0, 0)
    vfx.update(0, 0, 0, 0, 0)
    expect(Number.isFinite(vfx.getActiveState().meanParticleRadiusM)).toBe(true)
    expect(Number.isFinite(vfx.getActiveState().scanRingHeightM)).toBe(true)

    vfx.playDepartureSeal()
    vfx.update(0.08, 0, 0, 0, 0)
    expect(vfx.getActiveState().mode).toBe('departure_seal')
    expect(vfx.getActiveState().activeParticleCount).toBeGreaterThanOrEqual(100)

    vfx.dispose()
    vfx.dispose() // idempotent
    vfx.playDisintegrate()
    vfx.update(0.1, 0, 0, 0, 0)
    expect(vfx.getActiveState().active).toBe(false)
    expect(vfx.getActiveCount()).toBe(0)
  })

  it('suppresses legacy respawn_beam vortex_pillar, aligns prone die & mounted silhouettes, and hides auras while dissolved', () => {
    // 1. Real core respawn_beam SkillVfxEvent must NEVER spawn legacy vortex_pillar or pool meshes.
    const vfxLayer = new Ws3dVfxLayer()
    vfxLayer.enqueueEvents([buildRespawnBeamVfx(99, { x: 500, y: 420 })])
    vfxLayer.update(0.05, 500, 420, 0, { playerTransitionHidden: true })
    expect(vfxLayer.getVfxStats().activeMeshFxCount).toBe(0)
    expect(vfxLayer.getHeartMethodAuraController().getActiveCount()).toBe(0)
    expect(vfxLayer.getBodyAuraController().getActiveCount()).toBe(0)
    vfxLayer.dispose()

    // 2. Contour ring stays hidden during pre-peel flash (t < 300ms), and locks to prone die (0.64m) & mounted (2.32m) bounds.
    const vfx = new Ws3dTravelRespawnVfxController()
    const scanRing = vfx.root.getObjectByName('WS3D_HeroContourRing') as THREE.Mesh
    vfx.playDisintegrate()
    vfx.update(0.1, 0, 0, 0, 0, { bottomY: 0, topY: 0.64, widthM: 1.82 })
    vfx.update(0.1, 0, 0, 0, 0, { bottomY: 0, topY: 0.64, widthM: 1.82 })
    vfx.update(0.07, 0, 0, 0, 0, { bottomY: 0, topY: 0.64, widthM: 1.82 }) // 270ms flash: ring must NOT float yet
    expect(scanRing.visible).toBe(false)
    vfx.update(0.08, 0, 0, 0, 0, { bottomY: 0, topY: 0.64, widthM: 1.82 }) // 350ms prone peel start
    expect(scanRing.visible).toBe(true)
    expect(scanRing.position.y).toBeLessThan(0.68)
    expect(scanRing.scale.x).toBeGreaterThan(0.55)

    vfx.playArrivalReform('home')
    for (let i = 0; i < 11; i += 1) vfx.update(0.1, 0, 0, 0, 0, { bottomY: 0, topY: 2.32, widthM: 1.00 }) // 1100ms near crown
    expect(vfx.getActiveState().scanRingHeightM).toBeGreaterThan(2.0)
    vfx.dispose()

    // 3. Dissolve controller hides auras during peel/hidden/gather/rise and restores them on completion.
    const dissolve = new Ws3dHeroDissolveController()
    expect(dissolve.isAuraHidden()).toBe(false)
    dissolve.playDisintegrate()
    expect(dissolve.isAuraHidden()).toBe(false) // 0..300ms still visible
    dissolve.step(0.45)
    expect(dissolve.isAuraHidden()).toBe(true) // peeling
    dissolve.step(0.8)
    expect(dissolve.isAuraHidden()).toBe(true) // hidden_locked
    dissolve.playArrivalReform()
    expect(dissolve.isAuraHidden()).toBe(true) // 0..300ms hidden gather
    dissolve.step(0.6)
    expect(dissolve.isAuraHidden()).toBe(true) // rising reform
    dissolve.step(0.6)
    expect(dissolve.isAuraHidden()).toBe(false) // 1200ms reformed
  })

  it('wires Ws3dWorldHost & PhaserHost shared transition contracts, SFX triggers, and screen Y projection', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch
    const container = document.createElement('div')
    document.body.appendChild(container)
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(1000)

    const audioBridge = new WuxiaAudioBridge({ initialMuted: false })
    const triggerSpy = vi.spyOn(audioBridge, 'trigger')
    const host = new Ws3dWorldHost({
      container,
      coordinator,
      zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge,
    })

    const screenY = host.getHeroScreenYNormalized()
    expect(screenY).not.toBeNull()
    expect(screenY!).toBeGreaterThanOrEqual(0)
    expect(screenY!).toBeLessThanOrEqual(1)

    host.playHeroDisintegrate()
    expect(triggerSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'burst', category: 'combat', action: 'play_sfx' }))

    host.playHeroDepartureSeal()
    expect(triggerSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'gl_skill_buff_001', category: 'combat', action: 'play_sfx' }))

    triggerSpy.mockClear()
    host.playHeroArrivalReform('respawn')
    expect(triggerSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'fight_curea_001', category: 'combat', action: 'play_sfx' }))
    expect(triggerSpy).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'bmse_entervillage01' }))

    triggerSpy.mockClear()
    host.playHeroArrivalReform('home')
    expect(triggerSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'fight_curea_001', category: 'combat', action: 'play_sfx' }))
    expect(triggerSpy).toHaveBeenCalledWith(expect.objectContaining({ id: 'bmse_entervillage01', category: 'ui', action: 'play_sfx' }))

    host.setHeroTransitionHidden(true)
    host.stepSimulationFrame(16)
    host.setHeroTransitionHidden(false)
    host.stepSimulationFrame(16)
    host.destroy()

    // Also verify MountedPhaserHost forwards all 5 shared contract methods.
    const mounted = await mountPhaserHost({
      container, coordinator, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST, initialMuted: true,
    })
    expect(typeof mounted.playHeroDisintegrate).toBe('function')
    expect(typeof mounted.playHeroDepartureSeal).toBe('function')
    expect(typeof mounted.playHeroArrivalReform).toBe('function')
    expect(typeof mounted.setHeroTransitionHidden).toBe('function')
    expect(typeof mounted.getHeroScreenYNormalized).toBe('function')
    expect(mounted.getHeroScreenYNormalized()).not.toBeNull()
    mounted.playHeroDisintegrate()
    mounted.playHeroDepartureSeal()
    mounted.playHeroArrivalReform('relay')
    mounted.setHeroTransitionHidden(false)
    mounted.destroy()
    container.remove()
  })

  it('keeps HeroNightLanternLight ancestor chain visible across setHeroVisualVanished and syncs dynamic light budget synchronously', () => {
    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache)
    layer.setHeroVisualVanished(true)
    const lanternLight = layer.root.getObjectByName('WS3D_HeroNightLanternLight')
    expect(lanternLight).toBeInstanceOf(THREE.PointLight)
    let cur: THREE.Object3D | null = lanternLight!
    while (cur) {
      expect(cur.visible).toBe(true)
      if (cur === layer.root) break
      cur = cur.parent
    }
    expect(cur).toBe(layer.root)
    layer.dispose()
    cache.disposeAll()

    const lightRoot = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const emitters = [0, 1, 2, 3].map((i) => ({
      id: `l_${i}`,
      pos: [i * 2, 2, 0] as const,
      color: '#ffbc62',
      intensity: 4,
      distance: 14,
    }))
    const pool = new Ws3dDynamicLightPool(lightRoot, emitters, disposables)
    pool.syncVisibleBudget(2)
    const lights = lightRoot.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
    expect(lights).toHaveLength(12)
    expect(lights.map((l) => l.visible)).toEqual([
      true, true, false, false, false, false, false, false, false, false, false, false,
    ])
    pool.syncVisibleBudget(4)
    expect(lights.map((l) => l.visible)).toEqual([
      true, true, true, true, false, false, false, false, false, false, false, false,
    ])
    expect(lights[4]!.position.y).toBe(-1000)
    expect(lights[4]!.intensity).toBe(0)
    pool.dispose()
  })
})
