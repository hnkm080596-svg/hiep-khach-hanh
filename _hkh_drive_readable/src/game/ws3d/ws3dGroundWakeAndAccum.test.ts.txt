// Unit & integration tests for Ws3dGroundWakeField, Ws3dSeasonAccumulationController, audio cover hooks, and host/prewarm wiring.
// @vitest-environment jsdom

import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import Ws3dLiveTunerOverlay from '@/components/world/Ws3dLiveTunerOverlay.vue'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import type { Ws3dSceneManifest } from './ws3dSchema'
import { buildWs3dZone } from './ws3dZoneBuilder'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { WorldAmbientAudioController } from '@/game/audio/WorldAmbientAudioController'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dCollisionDebugOverlay } from './ws3dCollisionDebug'
import { Ws3dDayNightController } from './ws3dDayNight'
import { buildWs3dGrassCarpet, collectScalableGrassInstancedMeshes } from './ws3dGrassCarpet'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from './ws3dHeightfield'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import { createProtoSeasonFxBundle } from './ws3dSeasonGroundFx'
import {
  WAKE_FAST_TTL_SEC,
  WAKE_GRID_SIZE,
  WAKE_HALF_SAFE_SPAN_M,
  WAKE_INV_SPAN_M,
  WAKE_SLOW_TTL_SEC,
  Ws3dGroundWakeField,
} from './ws3dGroundWakeField'
import { attachLoadedZoneContext, stepHostGroundWakeAndPush } from './ws3dHostPrewarm'
import { DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, type Ws3dActiveSeason, type Ws3dLiveTunerOverrides } from './ws3dLivingWorldTypes'
import { createWs3dShaderUniforms, updateWs3dShaderUniforms } from './ws3dShaders'
import {
  AUTO_SEASON_ACCUM_SEC,
  MANUAL_SEASON_ACCUM_SEC,
  MELT_DRY_DURATION_SEC,
  SNOW_MELT_DURATION_SEC,
  Ws3dSeasonAccumulationController,
} from './ws3dSeasonAccumulation'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dWorldHost } from './Ws3dWorldHost'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'

function makeFakeAudioSnap(zoneId = 'tieu_vien_gia_vien'): WorldCombatStateSnapshot {
  return {
    snapshotTimestampMs: 1000,
    eventCursor: 1,
    zoneId,
    zoneTierIndex: 0,
    player: {
      id: 'player',
      kind: 'player',
      templateId: 'vo_mon_nam',
      spritePackId: 'vo_mon_nam_ba026',
      displayName: 'Hiep Khach',
      x: 500,
      y: 500,
      facing: 'south',
      pose: 'run',
      hp: 100,
      maxHp: 100,
      mp: 100,
      maxMp: 100,
      ward: 0,
      earthArmor: 0,
      alive: true,
      moveSpeedPxPerSec: 200,
      isMoving: true,
      isResting: false,
      isSelectedTarget: false,
      hitFlashRemainingMs: 0,
      activeSeals: [],
    },
    enemies: [],
    selectedTargetId: null,
    skillSlots: [],
    vfxEvents: [],
    audioEvents: [],
    isInCombat: false,
    autoCombatEnabled: false,
    isResting: false,
    playerRealmId: 'postnatal',
    playerSectId: null,
    combatExp: 0,
    insightCurrent: 0,
    totalInsightGained: 0,
    staminaCurrent: 480,
    staminaMax: 480,
    chuThienRemainderSeconds: 0,
    simTickCount: 1,
    simElapsedSeconds: 1,
  } as unknown as WorldCombatStateSnapshot
}

describe('game/ws3d Phase 2: Ws3dGroundWakeField & Ws3dSeasonAccumulationController', () => {
  const originalFetch = globalThis.fetch

  function stubOfflineDomImage(): void {
    class OfflineImage {
      public onload: (() => void) | null = null
      public onerror: (() => void) | null = null
      public decoding = 'async'
      public naturalWidth = 0
      public naturalHeight = 0
      public set src(_v: string) {
        queueMicrotask(() => { this.onerror?.() })
      }
    }
    vi.stubGlobal('Image', OfflineImage)
  }

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('configures 160x160 north-biased linear DataTexture, forward-biased parting, dash capsule continuity, and shelter suppression', () => {
    const wake = new Ws3dGroundWakeField(0, 0)
    const tex = wake.texture
    expect(tex.image.width).toBe(WAKE_GRID_SIZE)
    expect(tex.image.height).toBe(WAKE_GRID_SIZE)
    expect(tex.colorSpace).toBe(THREE.NoColorSpace)
    expect(tex.wrapS).toBe(THREE.RepeatWrapping)
    expect(tex.wrapT).toBe(THREE.RepeatWrapping)
    expect(tex.magFilter).toBe(THREE.LinearFilter)
    expect(tex.minFilter).toBe(THREE.LinearFilter)
    expect(tex.generateMipmaps).toBe(false)
    expect(tex.flipY).toBe(false)

    const uniforms = createWs3dShaderUniforms()
    expect(uniforms.uWakeMap.value.image.width).toBe(1)
    expect((uniforms.uWakeMap.value.image.data as Uint8Array).slice(0, 4)).toEqual(new Uint8Array([127, 127, 0, 0]))
    wake.writeUniforms(uniforms)
    expect(uniforms.uWakeMap.value).toBe(tex)
    expect(uniforms.uWakeParams.value.x).toBeCloseTo(0, 5)
    expect(uniforms.uWakeParams.value.y).toBeCloseTo(-8, 5)
    expect(uniforms.uWakeParams.value.z).toBeCloseTo(WAKE_INV_SPAN_M, 6)
    expect(uniforms.uWakeParams.value.w).toBeCloseTo(WAKE_HALF_SAFE_SPAN_M, 5)

    // North bias check: [-28..+12) Z and [-20..+20) X around (0, 0).
    wake.pushStep(0, -1.0, 0, -1, { strength: 1.0, allowSnowStamp: false })
    expect(wake.sampleAtWorld(-0.4, -0.5).fastWake01).toBeGreaterThan(0.2)
    expect(wake.sampleAtWorld(-0.4, -0.5).slowWake01).toBe(0)
    expect(wake.sampleAtWorld(-0.4, -0.5).dirX).toBeLessThan(-0.35)
    expect(wake.sampleAtWorld(-0.4, -0.5).dirZ).toBeLessThan(-0.15)
    expect(wake.sampleAtWorld(0.4, -0.5).dirX).toBeGreaterThan(0.35)
    expect(wake.sampleAtWorld(0.4, -0.5).dirZ).toBeLessThan(-0.15)
    expect(wake.sampleAtWorld(0, -29.1).fastWake01).toBe(0)
    expect(wake.sampleAtWorld(0, 12.1).fastWake01).toBe(0)

    // Dash segment (5.0m North in one frame) fills every 0.25m texel with ZERO gaps and stamps autumn slow-track wake when allowed.
    wake.reset(0, 0)
    wake.pushStep(0, -5.0, 0, -1, { strength: 1.4, dashBoost: 1.85, allowSlowTrack: true })
    for (let z = -0.25; z >= -4.75; z -= 0.25) {
      const s = wake.sampleAtWorld(0, z)
      expect(s.fastWake01, `gap in fastWake at z=${z}`).toBeGreaterThan(0.4)
      expect(s.slowWake01, `gap in slowWake at z=${z}`).toBeGreaterThan(0.4)
    }

    wake.dispose()
  })

  it('scrolls toroidally without wrap ghosting, decays cleanly to 0 at 120 FPS with 0 idle uploads, and clears on teleport', () => {
    const wake = new Ws3dGroundWakeField(0, 0)
    wake.pushStep(0, -1.5, 0, -1, { strength: 1.0, allowSnowStamp: true })
    expect(wake.sampleAtWorld(0, -0.75).fastWake01).toBeGreaterThan(0.3)

    // Scroll 1.25m north: old track near (0, -0.75) stays intact while newly entered north edge is clean.
    wake.pushStep(0, -2.75, 0, -1, { strength: 1.0, allowSnowStamp: true })
    expect(wake.sampleAtWorld(0, -0.75).fastWake01).toBeGreaterThan(0.3)
    const diagAfterScroll = wake.getDiagnostics()
    expect(diagAfterScroll.centerZ).toBeCloseTo(-10.75, 2)
    expect(wake.sampleAtWorld(0, diagAfterScroll.centerZ - 19.8).fastWake01).toBe(0)

    // Advance incrementally past 40m grid wrap to ensure clearing leading rows/cols prevents stale wrap artifacts.
    for (let step = 1; step <= 24; step += 1) {
      wake.pushStep(0, -2.75 - step * 2.0, 0, -1, { strength: 1.0, allowSnowStamp: true })
    }
    const wrappedDiag = wake.getDiagnostics()
    expect(wake.sampleAtWorld(0, wrappedDiag.centerZ - 19.75).fastWake01).toBe(0)

    // 120 FPS fractional decay reaches exact 0 cleanly for fastWake (3.5s) and slowWake (15.0s).
    const dt120 = 1 / 120
    const fastTicks = Math.ceil((WAKE_FAST_TTL_SEC + 0.15) * 120)
    for (let i = 0; i < fastTicks; i += 1) wake.update(dt120)
    const midSample = wake.sampleAtWorld(0, wrappedDiag.centerZ + 8.0)
    expect(midSample.fastWake01).toBe(0)
    expect(wake.getDiagnostics().hasActiveFast).toBe(false)
    expect(wake.getDiagnostics().hasActiveSlow).toBe(true)

    const remSlowTicks = Math.ceil((WAKE_SLOW_TTL_SEC - WAKE_FAST_TTL_SEC + 0.2) * 120)
    for (let i = 0; i < remSlowTicks; i += 1) wake.update(dt120)
    expect(wake.getDiagnostics().hasActiveSlow).toBe(false)
    expect(wake.getDiagnostics().activeTexelCount).toBe(0)
    expect(midSample.dirX).not.toBe(Number.NaN)

    // Idle clean frame performs 0 texture uploads (texture.version unchanged).
    const cleanVersion = wake.texture.version
    for (let i = 0; i < 10; i += 1) wake.update(0.016)
    expect(wake.texture.version).toBe(cleanVersion)

    // Teleport (> 8.0m) clears the entire buffer cleanly without leaving a streak.
    wake.pushStep(0, wrappedDiag.centerZ + 7.5, 0, -1, { strength: 1.0, allowSnowStamp: true })
    expect(wake.getDiagnostics().activeTexelCount).toBeGreaterThan(0)
    wake.pushStep(25, 25, 1, 0, { strength: 1.0, allowSnowStamp: true })
    expect(wake.getDiagnostics().activeTexelCount).toBe(0)
    expect(wake.getDiagnostics().centerX).toBeCloseTo(25, 2)
    expect(wake.getDiagnostics().centerZ).toBeCloseTo(17, 2)

    // Non-finite queries return safe neutral values; allowSnowStamp=false stamps only fastWake and decays cleanly to 0 idle uploads.
    wake.pushStep(26, 25, 1, 0, { allowSnowStamp: false })
    expect(wake.sampleAtWorld(26, 25).slowWake01).toBe(0)
    expect(wake.sampleAtWorld(26, 25).fastWake01).toBeGreaterThan(0.3)
    for (let i = 0; i < 60; i += 1) wake.update(0.1)
    expect(wake.getDiagnostics().activeTexelCount).toBe(0)
    const cleanAfterIdle = wake.texture.version
    wake.update(0.1)
    expect(wake.texture.version).toBe(cleanAfterIdle)
    expect(wake.sampleAtWorld(Number.NaN, Number.NaN)).toEqual({ dirX: 0, dirZ: 0, fastWake01: 0, slowWake01: 0 })
    wake.pushStep(Number.NaN, 25)
    expect(wake.getDiagnostics().centerX).toBeCloseTo(26, 2)

    wake.dispose()
  })

  it('ramps manual 40s & auto 165s accumulation, seeds mid-day auto boot, guards Summer falling-leaves, and runs Autumn->Winter burial & grass phenology', () => {
    const acc = new Ws3dSeasonAccumulationController('summer', 'summer')

    // Biome Summer guard: Summer falling-leaves (road_so_cap_giang_nam / sect_tung_son_thieu_lam) never accumulates autumn ground piles.
    for (let i = 0; i < 60; i += 1) acc.step(1.0, 'summer', 'falling-leaves', 'summer')
    expect(acc.getState().autumnLeafAccum01).toBe(0)
    expect(acc.getState().leafPresence01).toBe(0)
    expect(acc.getState().grassWither01).toBe(0)
    expect(acc.getState().grassPresence01).toBe(1)

    // Manual switch into autumn starts at 0% and ramps to 100% over 40s alongside grass wither (presence 1.0 -> 0.30).
    acc.setSeasonMode('autumn', 'autumn')
    expect(acc.getState().autumnLeafAccum01).toBe(0)
    acc.step(MANUAL_SEASON_ACCUM_SEC * 0.5, 'autumn', 'falling-leaves', 'autumn')
    expect(acc.getState().autumnLeafAccum01).toBeCloseTo(0.5, 3)
    expect(acc.getState().grassWither01).toBeCloseTo(0.5, 3)
    expect(acc.getState().grassPresence01).toBeCloseTo(0.65, 3)
    acc.step(MANUAL_SEASON_ACCUM_SEC * 0.5, 'autumn', 'falling-leaves', 'autumn')
    expect(acc.getState().autumnLeafAccum01).toBeCloseTo(1.0, 3)
    expect(acc.getState().leafPresence01).toBeCloseTo(1.0, 3)
    expect(acc.getState().grassWither01).toBeCloseTo(1.0, 3)
    expect(acc.getState().grassPresence01).toBeCloseTo(0.3, 3)

    // Autumn -> Winter rollover keeps autumnLeafAccum01 alive initially and smoothly buries leafPresence01 as snow rises 0.20 -> 0.65.
    acc.setSeasonMode('winter', 'winter')
    expect(acc.getState().snowAccum01).toBe(0)
    expect(acc.getState().autumnLeafAccum01).toBeCloseTo(1.0, 3)
    expect(acc.getState().leafPresence01).toBeCloseTo(1.0, 3)

    // 4s into winter: ease-out gives visible first dusting (~0.197); grass still at 0.30 before 0.35 snow fade.
    acc.step(4.0, 'winter', 'snow', 'winter')
    expect(acc.getState().seasonSnow01).toBeGreaterThan(0.18)
    expect(acc.getState().seasonSnow01).toBeLessThan(0.25)
    expect(acc.getState().leafPresence01).toBeGreaterThan(0.95)
    expect(acc.getState().grassPresence01).toBeCloseTo(0.3, 3)

    // Step to mid-burial (~13s total winter -> snowAccum ~0.325 -> seasonSnow ~0.425).
    acc.step(9.0, 'winter', 'snow', 'winter')
    const midWinter = acc.getState()
    expect(midWinter.seasonSnow01).toBeGreaterThan(0.36)
    expect(midWinter.seasonSnow01).toBeLessThan(0.60)
    expect(midWinter.leafPresence01).toBeGreaterThan(0.05)
    expect(midWinter.leafPresence01).toBeLessThan(0.95)
    expect(midWinter.grassPresence01).toBeGreaterThan(0.02)
    expect(midWinter.grassPresence01).toBeLessThan(0.3)

    // Finish 40s manual winter ramp: snow hits 0.88, leaves buried (0), winter grass buried (0).
    acc.step(27.0, 'winter', 'snow', 'winter')
    expect(acc.getState().snowAccum01).toBeCloseTo(1.0, 3)
    expect(acc.getState().seasonSnow01).toBeCloseTo(0.88, 3)
    expect(acc.getState().leafPresence01).toBe(0)
    expect(acc.getState().grassPresence01).toBe(0)

    // Accumulation phase stays dry (snowMelt01 = 0, meltWetness01 = 0).
    expect(acc.getState().snowMelt01).toBe(0)
    expect(acc.getState().meltWetness01).toBe(0)

    // Leaving winter triggers asymmetric 17s wet thaw (snowMelt01 > 0, meltWetness01 > 0) + 8s drying tail.
    acc.setSeasonMode('spring', 'spring')
    acc.step(SNOW_MELT_DURATION_SEC * 0.5, 'spring', 'cherry-blossoms', 'spring')
    expect(acc.getState().snowAccum01).toBeCloseTo(0.5, 3)
    expect(acc.getState().snowMelt01).toBeGreaterThan(0.8)
    expect(acc.getState().meltWetness01).toBeGreaterThan(0.5)
    acc.step(SNOW_MELT_DURATION_SEC * 0.5, 'spring', 'cherry-blossoms', 'spring')
    expect(acc.getState().snowAccum01).toBe(0)
    expect(acc.getState().meltWetness01).toBeGreaterThan(0.3)
    acc.step(MELT_DRY_DURATION_SEC + 0.5, 'spring', 'cherry-blossoms', 'spring')
    expect(acc.getState().snowMelt01).toBe(0)
    expect(acc.getState().meltWetness01).toBe(0)
    expect(acc.getState().grassWither01).toBe(0)
    expect(acc.getState().grassPresence01).toBe(1)

    // Auto mode ramps over 165s and seeds mid-day loads from clamp01(worldTimeOfDay01 / 0.12).
    const autoAcc = new Ws3dSeasonAccumulationController('auto', 'winter')
    autoAcc.seedFromAutoTimeOfDay('winter', 0.0)
    expect(autoAcc.getState().snowAccum01).toBe(0)
    autoAcc.step(AUTO_SEASON_ACCUM_SEC * 0.5, 'winter', 'snow', 'auto')
    expect(autoAcc.getState().snowAccum01).toBeCloseTo(0.5, 3)
    autoAcc.seedFromAutoTimeOfDay('winter', 0.25)
    expect(autoAcc.getState().snowAccum01).toBe(1)
    expect(autoAcc.getState().seasonSnow01).toBeCloseTo(0.88, 3)
    autoAcc.seedFromAutoTimeOfDay('autumn', 0.06)
    expect(autoAcc.getState().autumnLeafAccum01).toBeCloseTo(0.5, 3)
    expect(autoAcc.getState().grassWither01).toBeCloseTo(0.5, 3)

    // Live Tuner overrides apply immediately, preserve natural accumulation underneath, and release cleanly.
    autoAcc.setOverrides({ enabled: true, snowOverride: 0.75, leafAccumOverride: 0.6, meltOverride: 0.85, meltWetnessOverride: 0.65 })
    expect(autoAcc.getState().seasonSnow01).toBeCloseTo(0.75, 3)
    expect(autoAcc.getState().leafPresence01).toBeCloseTo(0.6, 3)
    expect(autoAcc.getState().snowMelt01).toBeCloseTo(0.85, 3)
    expect(autoAcc.getState().meltWetness01).toBeCloseTo(0.65, 3)
    autoAcc.setOverrides({ enabled: true, snowOverride: null, leafAccumOverride: null, meltOverride: null, meltWetnessOverride: null })
    expect(autoAcc.getState().seasonSnow01).toBe(0)
    expect(autoAcc.getState().snowMelt01).toBe(0)
    expect(autoAcc.getState().meltWetness01).toBe(0)
    expect(autoAcc.getState().leafPresence01).toBeCloseTo(0.5, 3)

    // Previewing snowOverride >= 0.65 in early winter must NOT permanently destroy underlying autumnLeafAccum01.
    const previewAcc = new Ws3dSeasonAccumulationController('autumn', 'autumn')
    previewAcc.step(MANUAL_SEASON_ACCUM_SEC, 'autumn', 'falling-leaves', 'autumn')
    previewAcc.setSeasonMode('winter', 'winter')
    previewAcc.step(2.0, 'winter', 'snow', 'winter')
    previewAcc.setOverrides({ enabled: true, snowOverride: 0.9, leafAccumOverride: null })
    previewAcc.step(15.0, 'winter', 'snow', 'winter')
    expect(previewAcc.getState().leafPresence01).toBe(0)
    previewAcc.setOverrides({ enabled: true, snowOverride: null, leafAccumOverride: null })
    expect(previewAcc.getState().autumnLeafAccum01).toBeCloseTo(1.0, 3)
    expect(previewAcc.getState().leafPresence01).toBeGreaterThan(0.15)
  })

  it('wires WorldAmbientAudioController cover footsteps, uniform defaults, and prewarm auto-season fix', () => {
    // 1. Audio ground-cover accumulation gate without breaking 4-arg update(...) signature.
    const events: string[] = []
    const fakeBridge = {
      getStatus: () => ({ manifestLoaded: true, webAudioAvailable: true, muted: false, masterVolume: 0.8, entryCount: 72, activeBgmId: 'bgm012', activeAmbientId: 'ambient_Scene031' }),
      trigger: (ev: { id: string; action: string }) => { if (ev.action === 'play_sfx') events.push(ev.id) },
    } as unknown as WuxiaAudioBridge
    const audioCtrl = new WorldAmbientAudioController(fakeBridge)
    const snap = makeFakeAudioSnap('tieu_vien_gia_vien')
    audioCtrl.setGroundCoverAccumulation(0.05, 0.0)
    audioCtrl.update(snap, 200, 1000, 'autumn')
    audioCtrl.update(snap, 200, 1200, 'autumn')
    expect(events[0]).toBe('Road00')

    events.length = 0
    audioCtrl.setGroundCoverAccumulation(0.45, 0.05)
    audioCtrl.update(snap, 200, 2200, 'autumn')
    audioCtrl.update(snap, 200, 2400, 'autumn')
    expect(events[0]).toBe('Leaves00')

    events.length = 0
    audioCtrl.setGroundCoverAccumulation(0.45, 0.40)
    audioCtrl.update(snap, 200, 2600, 'winter')
    audioCtrl.update(snap, 200, 2800, 'winter')
    expect(events[0]).toBe('Snow00')

    // 2. Standalone updateWs3dShaderUniforms preserves fallback behavior & supports optional grassWither / leafAccum01.
    const u = createWs3dShaderUniforms()
    const dn = new Ws3dDayNightController().update(0, 0.1, 'noon')
    updateWs3dShaderUniforms(u, 0.5, 1, dn, 'falling-leaves', 0.4, 0.2, { season: 'autumn', grassWither: 0.42, leafAccum01: 0.77 })
    expect(u.uGrassWither.value).toBeCloseTo(0.42, 4)
    expect(u.uLeafAccum01.value).toBeCloseTo(0.77, 4)

    // 3. attachLoadedZoneContext passes worldDayCount before initial setSeasonMode so Day 4 auto never flashes 'spring'.
    const seenModes: Array<{ mode: string; day?: number }> = []
    const mockHandle = {
      zoneRoot: new THREE.Group(), worldWidthM: 80, worldDepthM: 64,
      coordMapper: { pxPerMeterX: 46, pxPerMeterZ: 28.52, coreToWorldXZ: (x: number, y: number) => ({ wx: x / 46, wz: y / 28.52 }), worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46, y: wz * 28.52 }) },
      weatherDefault: 'clear', biomeTint: { skyTintDay: '#ffffff', skyTintDusk: '#ffffff', skyTintNight: '#111122', dayNightBias: 'balanced' },
      placedDepthCount: 0, hasWaterSurface: false, glowLightCount: 0, terrainMeshes: [], interactiveMeshes: [],
      getGroundHeight: () => 0, getWildlifeCount: () => 0, update: () => {}, updateSightlineOccluders: () => {},
      isPlayerOccluded: () => false, getMinOccludingAlpha: () => 1, dispose: () => {},
      setSeasonMode: (mode: string, ctx?: { readonly worldDayCount?: number }) => { seenModes.push({ mode, day: ctx?.worldDayCount }) },
    } as unknown as Ws3dZoneHandle
    const cache = new Ws3dAssetCache({ baseUrl: '/', fetchFn: async () => new Response('{}', { status: 404 }) })
    const dayNight = new Ws3dDayNightController()
    const wakeField = new Ws3dGroundWakeField()
    const accum = new Ws3dSeasonAccumulationController('auto', 'winter')
    attachLoadedZoneContext({
      handle: mockHandle, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      actorLayer: new Ws3dActorLayer(cache), vfxLayer: new Ws3dVfxLayer(cache),
      collisionDebug: new Ws3dCollisionDebugOverlay(false), scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(), sunLight: new THREE.DirectionalLight(), dayNight,
      playerCorePos: STARTER_ZONE_DEF.safeSpawn, cameraOrbitOverride: null,
      seasonMode: 'auto', worldDayCount: 4, simElapsedSeconds: 0,
      seasonAccumulation: accum, groundWakeField: wakeField,
      qualityProfile: 'low', softwareRenderer: true, liveTunerOverrides: DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
    })
    expect(seenModes[0]).toEqual({ mode: 'auto', day: 4 })
    expect(dayNight.getActiveSeason()).toBe('winter')
    wakeField.dispose(); cache.disposeAll()
  })

  it('persists Ws3dWorldHost accumulation & wake across zone switches and enforces shelter snow-stamp gate', async () => {
    stubOfflineDomImage()
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore(1000)
    const host = new Ws3dWorldHost({
      container: document.createElement('div'), coordinator, zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST, audioBridge: new WuxiaAudioBridge({ initialMuted: true }),
      initialSeasonMode: 'autumn',
    })
    try {
      host.stepSimulationFrame(100)
      expect(host.getSeasonAccumulationState().autumnLeafAccum01).toBeGreaterThan(0)
      coordinator.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
      for (let i = 0; i < 6; i += 1) host.stepSimulationFrame(50)
      expect(host.getGroundWakeDiagnostics().activeTexelCount).toBeGreaterThan(0)
      host.setLiveTunerOverrides({ ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, enabled: true, leafAccumOverride: 0.85 })
      expect(host.getSeasonAccumulationState().leafPresence01).toBeCloseTo(0.85, 3)

      const pushedSeasons: Array<Ws3dActiveSeason | undefined> = []
      const shelteredWake = new Ws3dGroundWakeField(0, 0)
      const winterState = {
        activeSeason: 'winter' as const, seasonMode: 'winter' as const,
        autumnLeafAccum01: 0, snowAccum01: 0.6, seasonSnow01: 0.62, snowMelt01: 0, meltWetness01: 0,
        grassWither01: 1, grassPresence01: 0.1, leafPresence01: 0,
        snowOverride: null, leafAccumOverride: null, meltOverride: null, meltWetnessOverride: null,
      }
      const stubZone = {
        canStampSnowAt: (wx: number, _wy: number, _wz: number) => wx < 5,
        triggerHeroPushImpulse: (_wx: number, _wz: number, _dx: number, _dz: number, _s: number, _db: number, season?: Ws3dActiveSeason) => {
          pushedSeasons.push(season)
        },
      } as unknown as Ws3dZoneHandle
      stepHostGroundWakeAndPush({
        groundWakeField: shelteredWake, zoneHandle: stubZone, accumState: winterState, activeSeason: 'winter',
        lastHeroX: 0, lastHeroZ: 0, wx: 1.0, groundY: 0, wz: 0, dtSec: 0.1, activeAnimClip: 'run',
      })
      expect(shelteredWake.sampleAtWorld(0.5, 0).fastWake01).toBeGreaterThan(0.3)
      expect(shelteredWake.sampleAtWorld(0.5, 0).slowWake01).toBe(0)
      expect(pushedSeasons[0]).toBe('winter')

      const autumnState = {
        activeSeason: 'autumn' as const, seasonMode: 'autumn' as const,
        autumnLeafAccum01: 0.85, snowAccum01: 0, seasonSnow01: 0, snowMelt01: 0, meltWetness01: 0,
        grassWither01: 0.4, grassPresence01: 0.8, leafPresence01: 0.85,
        snowOverride: null, leafAccumOverride: null, meltOverride: null, meltWetnessOverride: null,
      }
      shelteredWake.reset(0, 0)
      stepHostGroundWakeAndPush({
        groundWakeField: shelteredWake, zoneHandle: stubZone, accumState: autumnState, activeSeason: 'autumn',
        lastHeroX: 0, lastHeroZ: 0, wx: 1.0, groundY: 0, wz: 0, dtSec: 0.1, activeAnimClip: 'run',
      })
      expect(shelteredWake.sampleAtWorld(0.5, 0).fastWake01).toBeGreaterThan(0.3)
      expect(shelteredWake.sampleAtWorld(0.5, 0).slowWake01).toBeGreaterThan(0.3)

      shelteredWake.reset(6, 0)
      stepHostGroundWakeAndPush({
        groundWakeField: shelteredWake, zoneHandle: stubZone, accumState: winterState, activeSeason: 'winter',
        lastHeroX: 6, lastHeroZ: 0, wx: 7.0, groundY: 0, wz: 0, dtSec: 0.1, activeAnimClip: 'run',
      })
      expect(shelteredWake.sampleAtWorld(6.5, 0).fastWake01).toBeGreaterThan(0.3)
      expect(shelteredWake.sampleAtWorld(6.5, 0).slowWake01).toBe(0)
      shelteredWake.dispose()

      const savedLeaf = host.getSeasonAccumulationState().autumnLeafAccum01
      expect(savedLeaf).toBeGreaterThan(0)
      const hostPriv = host as unknown as {
        loadZoneScene: (z: typeof STARTER_ZONE_DEF, m: typeof STARTER_ZONE_GROUND_MANIFEST, init: boolean) => Promise<void>
      }
      await hostPriv.loadZoneScene(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, false)
      expect(host.getSeasonAccumulationState().autumnLeafAccum01).toBeGreaterThanOrEqual(savedLeaf)
      expect(host.getGroundWakeDiagnostics().activeTexelCount).toBe(0)
    } finally {
      host.destroy()
    }
  })

  it('exposes Autumn Leaves slider and Auto toggle on Ws3dLiveTunerOverlay', () => {
    const tunerHost = document.createElement('div')
    document.body.appendChild(tunerHost)
    const i18n = createI18n({ legacy: false, locale: 'vi', messages: { vi: viLocale, en: enLocale } })
    const patches: Partial<Ws3dLiveTunerOverrides>[] = []
    const app = createApp(Ws3dLiveTunerOverlay, {
      open: true, qualityProfile: 'high', seasonMode: 'autumn', timeOfDayMode: 'noon', weatherMode: 'biome',
      dofEnabled: true, overrides: { ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, enabled: true, leafAccumOverride: 0.45 },
      'onUpdate:overrides': (p: Partial<Ws3dLiveTunerOverrides>) => patches.push(p),
    })
    app.use(i18n); app.mount(tunerHost)
    const slider = tunerHost.querySelector('[data-testid="live-tuner-slider-leaf-accum"]') as HTMLInputElement
    const autoBtn = tunerHost.querySelector('[data-testid="live-tuner-leaf-accum-auto"]') as HTMLButtonElement
    expect(slider).not.toBeNull(); expect(autoBtn.textContent?.trim()).toBe('45%')
    slider.value = '0.75'; slider.dispatchEvent(new Event('input'))
    autoBtn.click()
    expect(patches).toEqual([{ leafAccumOverride: 0.75 }, { leafAccumOverride: null }])
    app.unmount(); tunerHost.remove()
  })

  it('suppresses proto & non-proto canStampSnowAt over water (including wide SeaSkirt & bank-snapped wy), hearths, and syncs snow override immediately', async () => {
    const protoScene = {
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'Test/CanStampSnow',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 6 },
      landscape: { glb: 'landscape.glb', albedoTexture: 'textures/albedo.png', heightfieldUrl: 'heightfield.json', enableFourSeasons: true },
      meshes: {},
      staticActors: [],
      instancedBatches: [],
      waterPlanes: [{ id: 'Water_SeaSkirt', center: [0, -0.4, 0], size: [60, 60], waterY: -0.2 }],
      pointLights: [],
      hearthZones: [{ wx: -6, wy: 1.0, wz: -6, radiusM: 4.0 }],
      anchors: {
        spawn: [0, 1.0, 0], worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
        npcs: [], portals: [], gatherNodes: [], shrine: [2, 1.0, 2],
      },
    }
    const protoHf = {
      minX: -20, maxX: 20, minZ: -20, maxZ: 20, cols: 5, rows: 5, cellSizeM: 10,
      heights: Array(25).fill(1.0).map((v, idx) => (Math.floor(idx / 5) >= 3 && idx % 5 >= 3 ? -0.5 : v)),
      walkable: Array(25).fill(1).map((v, idx) => (Math.floor(idx / 5) >= 3 && idx % 5 >= 3 ? 0 : v)),
    }
    const fallbackScene3d: Ws3dSceneManifest = {
      schemaVersion: '2.0.0-ws3d-scene',
      zoneId: 'custom_non_proto_snow',
      slug: 'custom_non_proto_snow',
      kitId: 'ws_modular',
      skinTheme: 'jiangnan_starter',
      worldWidthM: 60,
      worldDepthM: 40,
      biome: {
        climate: 'temperate', weatherDefault: 'clear', windStrength: 0.45, windAngleRad: 0.25, dayNightBias: 'balanced',
        skyTintDay: '#cfe4f2', skyTintDusk: '#d9825b', skyTintNight: '#162138', waterKind: 'stream',
        waterTintShallow: '#88e2d7', waterTintDeep: '#0a4e6b', wildlife: [],
      },
      groundRepeatM: 5.5,
      waterSurfaceY: -0.25,
      elevationRegions: [],
      surfacePatches: [],
      stairs: [],
      streams: [{ id: 'brook', points: [[4, 20, 3.0], [56, 20, 3.0]], bedDepthM: 1.1 }],
      bridges: [{ id: 'bridge_0', model: 'bridge_stone_arch.glb', wx: 30, wy: 0, wz: 20, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, spanWidthM: 3.6, spanLengthM: 6.4, archHeightM: 0.22 }],
      buildings: [], walls: [], props: [], fences: [], lanterns: [], foliage2d: [],
    }
    const zoneCache = new Ws3dAssetCache({
      baseUrl: '/',
      fetchFn: async (input) => {
        const url = String(input)
        if (url.endsWith('original_zones/thanh_phong_thon/scene.json')) {
          return new Response(JSON.stringify(protoScene), { status: 200 })
        }
        if (url.endsWith('original_zones/thanh_phong_thon/heightfield.json')) {
          return new Response(JSON.stringify(protoHf), { status: 200 })
        }
        if (url.endsWith('maps/custom_non_proto_snow/scene3d.json')) {
          return new Response(JSON.stringify(fallbackScene3d), { status: 200 })
        }
        return new Response(null, { status: 404 })
      },
      loadImageFn: async () => Promise.reject(new Error('offline')),
    })
    const zoneDn = new Ws3dDayNightController()
    const builtZone = await buildWs3dZone({ assetCache: zoneCache, dayNight: zoneDn, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST })
    const customZone = await buildWs3dZone({
      assetCache: zoneCache, dayNight: zoneDn,
      zoneDef: { ...STARTER_ZONE_DEF, id: 'custom_non_proto_snow' },
      groundManifest: { ...STARTER_ZONE_GROUND_MANIFEST, zoneId: 'custom_non_proto_snow', slug: 'custom_non_proto_snow' },
    })
    try {
      expect(builtZone.heightfield).toBeDefined()
      expect(builtZone.canStampSnowAt?.(0, 1.0, 0)).toBe(true)
      expect(builtZone.canStampSnowAt?.(-6, 1.0, -6)).toBe(false)
      expect(builtZone.canStampSnowAt?.(10, -0.4, 10)).toBe(false)
      // Bank-snapped wy (+1.0) over unwalkable SeaSkirt water (hfY=-0.5) must still reject snow stamping.
      expect(builtZone.canStampSnowAt?.(10, 1.0, 10)).toBe(false)

      // Immediate syncSeasonGroundState reflects external accumulation overrides before frame update().
      const acc = new Ws3dSeasonAccumulationController('summer', 'summer')
      builtZone.bindLivingWorldControllers?.({ seasonAccumulation: acc })
      const protoHandle = builtZone as {
        syncSeasonGroundState?: (s: Ws3dActiveSeason) => void
        getSeasonGroundFxDiagnostics?: () => {
          snowFootprintCount: number
          autumnLeafCarpetCount: number
          grassCarpetVisible: boolean
        }
      }
      // Below MIN_SNOW_FOR_PRINTS (0.25 < 0.35): 0 footprints, while leafAccumOverride 0.85 renders leaf carpet.
      acc.setOverrides({ enabled: true, snowOverride: 0.25, leafAccumOverride: 0.85 })
      protoHandle.syncSeasonGroundState?.('winter')
      builtZone.triggerHeroPushImpulse?.(0, 0, 1, 0, 1.0, 0, 'winter')
      builtZone.triggerHeroPushImpulse?.(1.0, 0, 1, 0, 1.0, 0, 'winter')
      expect(protoHandle.getSeasonGroundFxDiagnostics?.().snowFootprintCount).toBe(0)
      expect(protoHandle.getSeasonGroundFxDiagnostics?.().autumnLeafCarpetCount).toBeGreaterThan(0)

      // Zero leaf accumulation hides carpet; deep snow override (0.85) stamps footprints even in summer.
      acc.setOverrides({ enabled: true, snowOverride: 0.85, leafAccumOverride: 0.0 })
      protoHandle.syncSeasonGroundState?.('summer')
      builtZone.triggerHeroPushImpulse?.(0, 0, 1, 0, 1.0, 0, 'summer')
      builtZone.triggerHeroPushImpulse?.(1.0, 0, 1, 0, 1.0, 0, 'summer')
      expect(protoHandle.getSeasonGroundFxDiagnostics?.().autumnLeafCarpetCount).toBe(0)
      expect(protoHandle.getSeasonGroundFxDiagnostics?.().snowFootprintCount).toBeGreaterThanOrEqual(1)

      // Deep snow (snowOverride 0.85 -> grassPresence01 = 0) hides grassCarpetVisible without leaving stray visible tiles.
      const bundleDisposables: { dispose: () => void }[] = []
      const bundleRoot = new THREE.Group()
      const bundleSplat = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 2, 2, THREE.RGBAFormat)
      const bundleHf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(protoHf))
      const bundleUniforms = createWs3dShaderUniforms(0.45, 0.25)
      const bundleCarpet = buildWs3dGrassCarpet({
        root: bundleRoot, scene: protoScene as unknown as Ws3dWutongScene, heightfield: bundleHf,
        splatTex: bundleSplat, grassAlbedoTex: null, groundRepeatM: 7.0, sharedUniforms: bundleUniforms,
        disposables: bundleDisposables, minGroundY: -0.02,
      })
      expect(bundleCarpet).not.toBeNull()
      const bundle = createProtoSeasonFxBundle({
        root: bundleRoot, scene: protoScene as unknown as Ws3dWutongScene, heightfield: bundleHf, splatTex: bundleSplat,
        grassCarpetGroup: bundleCarpet, scalableGrassMeshes: collectScalableGrassInstancedMeshes(bundleRoot),
        enableFourSeasons: true, sharedUniforms: bundleUniforms, disposables: bundleDisposables,
        getActiveSeason: () => acc.getState().activeSeason, waterSurfaceY: -0.2, hasWater: true,
      })
      bundle.syncAccumulationState({ ...acc.getState(), activeSeason: 'winter' })
      expect(bundle.getDiagnostics().grassCarpetVisible).toBe(false)
      acc.setOverrides({ enabled: true, snowOverride: 0.0 })
      bundle.syncAccumulationState({ ...acc.getState(), activeSeason: 'summer' })
      expect(bundle.getDiagnostics().grassCarpetVisible).toBe(true)
      bundle.dispose(); bundleSplat.dispose()
      for (const d of bundleDisposables) d.dispose()

      // Non-proto fallback zone suppresses streams while allowing bridges over streams.
      expect(customZone.canStampSnowAt?.(10, 0, 6)).toBe(true)
      expect(customZone.canStampSnowAt?.(10, 0, 20)).toBe(false)
      expect(customZone.canStampSnowAt?.(30, 0.22, 20)).toBe(true)
    } finally {
      builtZone.dispose(); customZone.dispose(); zoneCache.disposeAll()
    }
  })
})
