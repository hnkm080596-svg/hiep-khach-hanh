// Unit tests for hero_mortal_auth clip resolution, 2-layer horse Z-order occlusion, and sheet-card afterimages.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { createInitialSessionSlices } from '@/core/orchestration/SessionRestoreHelper'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { createActorBinding, createActorSharedAssets, disposeActorBinding, disposeActorSharedAssets } from './ws3dActorUi'
import { createContactShadowTexture } from './ws3dActorCanvas'
import {
  HERO_MORTAL_AUTH_PACK_ID,
  HERO_MORTAL_FOOT_LABEL_Y,
  HERO_MORTAL_FOOT_SHADOW_SCALE,
  HERO_MORTAL_MOUNTED_LABEL_Y,
  HERO_MORTAL_MOUNTED_SHADOW_SCALE_X,
  HERO_MORTAL_MOUNTED_SHADOW_SCALE_Z,
  isHeroMortalSheetPack,
  isHeroSaddleOrHandheldLanternLit,
  isHeroSheetCombatActionClip,
  resolveHeroMortalSheetClip,
} from './ws3dHeroSheetResolver'
import { Ws3dRig2dAfterimagePool } from './ws3dRig2dAfterimages'
import { Ws3dHeroLanternLight, resolveHeroLanternSideSign } from './ws3dHeroLanternLight'
import { RIG2D_SCHEMA_VERSION, Ws3dRig2dAssetStore, type Rig2dManifest, type Rig2dSheetPart } from './ws3dRig2dLoader'
import { computeRig2dSceneLighting, computeRig2dWarmLight01 } from './ws3dRig2dMath'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'

function makePlayer(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: HERO_MORTAL_AUTH_PACK_ID,
    displayName: 'Pham Nhan',
    x: 0,
    y: 0,
    facing: 'south',
    pose: 'idle',
    hp: 500,
    maxHp: 500,
    mp: 120,
    maxMp: 120,
    ward: 0,
    earthArmor: 0,
    alive: true,
    moveSpeedPxPerSec: 180,
    isMoving: false,
    isResting: false,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    activeSeals: [],
    inCombat: false,
    equippedWeaponType: 'sword',
    mountTier: 0,
    ...overrides,
  }
}

function makeBaseInput(overrides: Partial<Parameters<typeof resolveHeroMortalSheetClip>[0]> = {}) {
  return {
    player: makePlayer(),
    poseKey: 'idle',
    heroIsMoving: false,
    lowHpInjured: false,
    choreoClipOverride: undefined,
    fishingState: null,
    activeStationSpotId: null,
    mountToggleEnabled: true,
    activeWeather: 'clear',
    nightFactor: 0,
    qiBurstActive: false,
    ...overrides,
  }
}

describe('ws3dHeroSheetResolver', () => {
  it('identifies hero_mortal_auth and enforces strict priority across die, fishing, stations, rest, parry, agile, combat, mount, rain, and night', () => {
    expect(isHeroMortalSheetPack('hero_mortal_auth')).toBe(true)
    expect(isHeroMortalSheetPack('vo_mon_nam_ba026')).toBe(false)
    expect(isHeroMortalSheetPack(null)).toBe(false)

    // 1. Die overrides everything including mount and weather.
    const dead = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ alive: false, pose: 'die', mountTier: 3 }),
      poseKey: 'die',
      activeWeather: 'rain',
    }))
    expect(dead.clipName).toBe('die')
    expect(dead.isMounted).toBe(false)
    expect(dead.labelOffsetY).toBe(HERO_MORTAL_FOOT_LABEL_Y)

    // 2. All 6 phases of 2D fishing dismount automatically and pick dedicated sheet clips.
    const castFish = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2 }),
      fishingState: { active: true, phase: 'casting', elapsedSec: 0.2, castProgress01: 0.4, fishPosition: 0.5, fishInside: false, reeling: false, progress: 0 },
    }))
    expect(castFish.clipName).toBe('art_cau_ca_cast')
    expect(castFish.isMounted).toBe(false)

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      fishingState: { active: true, phase: 'waiting', elapsedSec: 1, castProgress01: 1, fishPosition: 0.5, fishInside: false, reeling: false, progress: 0.1 },
    })).clipName).toBe('art_cau_ca_wait')

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      fishingState: { active: true, phase: 'bite', elapsedSec: 2.2, castProgress01: 1, fishPosition: 0.5, fishInside: true, reeling: false, progress: 0.1 },
    })).clipName).toBe('art_cau_ca_bite')

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      fishingState: { active: true, phase: 'playing', elapsedSec: 3.4, castProgress01: 1, fishPosition: 0.5, fishInside: false, reeling: false, progress: 0.3 },
    })).clipName).toBe('art_cau_ca')

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      fishingState: { active: true, phase: 'won', elapsedSec: 4, castProgress01: 1, fishPosition: 0.5, fishInside: true, reeling: false, progress: 1 },
    })).clipName).toBe('art_cau_ca_won')

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      fishingState: { active: true, phase: 'lost', elapsedSec: 4, castProgress01: 1, fishPosition: 0.5, fishInside: false, reeling: false, progress: 0 },
    })).clipName).toBe('art_cau_ca_lost')

    // 3. Qi burst (breakthrough) dismounts cleanly.
    expect(resolveHeroMortalSheetClip(makeBaseInput({ player: makePlayer({ mountTier: 2 }), qiBurstActive: true })).clipName).toBe('qi_burst')

    // 4. Du Tien Dao 2D life-arts (Guqin, Reading, Herb, Mining) dismount cleanly.
    const guqin = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2 }),
      choreoClipOverride: 'art_cam_nghe',
      activeStationSpotId: 'art_cam_nghe',
    }))
    expect(guqin.clipName).toBe('art_cam_nghe')
    expect(guqin.isMounted).toBe(false)

    // 5. Rest (QT3 lotus pose) dismounts cleanly.
    const resting = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ isResting: true, pose: 'rest', mountTier: 2 }),
      poseKey: 'rest',
    }))
    expect(resting.clipName).toBe('rest')
    expect(resting.isMounted).toBe(false)

    // 6. Retired [Q] active-parry clips no longer override calm combat stance (purged in Slice D).
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ inCombat: true, activeAnimClip: 'parry_sword' }),
    })).clipName).toBe('idle')

    // 7. [Space] Than Phap maps to agile_dash (QT14) / khinh_cong_leap (SJ1).
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ inCombat: true, activeAnimClip: 'skill_vd_luu_van_dash' }),
    })).clipName).toBe('agile_dash')
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ inCombat: true, activeAnimClip: 'skill_tl_van_phat_leap' }),
    })).clipName).toBe('khinh_cong_leap')

    // 8. [1] Auto combat keeps calm idle/walk/run (zero arm swing) and dismounts even with mountTier >= 1.
    const combatIdle = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ inCombat: true, pose: 'attack', activeAnimClip: 'attack_nm_tu_bi_1', mountTier: 3 }),
      poseKey: 'attack',
      heroIsMoving: false,
    }))
    expect(combatIdle.clipName).toBe('idle')
    expect(combatIdle.isMounted).toBe(false)

    const combatKite = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ inCombat: true, pose: 'attack', activeAnimClip: 'attack_nm_tu_bi_1', isMoving: true, mountTier: 3 }),
      poseKey: 'attack',
      heroIsMoving: true,
    }))
    expect(combatKite.clipName).toBe('run')
    expect(combatKite.isMounted).toBe(false)

    // 9. Low-HP injured idle (<30% HP) routes to idle_relaxed_03 when standing still.
    expect(resolveHeroMortalSheetClip(makeBaseInput({ lowHpInjured: true })).clipName).toBe('idle_relaxed_03')
  })

  it('auto-mounts out-of-combat when mountTier >= 1, respects manual toggle, and activates rain umbrella & night lantern on foot', () => {
    // Auto-mount out-of-combat (idle / walk / run) with expanded nameplate & contact shadow anchors.
    const mountedIdle = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 1 }),
      mountToggleEnabled: true,
    }))
    expect(mountedIdle).toEqual({
      clipName: 'mount_idle',
      isMounted: true,
      labelOffsetY: HERO_MORTAL_MOUNTED_LABEL_Y,
      shadowScaleX: HERO_MORTAL_MOUNTED_SHADOW_SCALE_X,
      shadowScaleZ: HERO_MORTAL_MOUNTED_SHADOW_SCALE_Z,
    })

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2, isMoving: true, pose: 'walk' }),
      poseKey: 'walk',
      heroIsMoving: true,
      mountToggleEnabled: true,
    })).clipName).toBe('mount_walk')

    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2, isMoving: true, pose: 'run' }),
      poseKey: 'run',
      heroIsMoving: true,
      mountToggleEnabled: true,
    })).clipName).toBe('mount_run')

    // Manual toggle OFF dismounts smoothly to on-foot and restores calibrated foot anchors.
    const toggledOff = resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2 }),
      mountToggleEnabled: false,
    }))
    expect(toggledOff).toEqual({
      clipName: 'idle',
      isMounted: false,
      labelOffsetY: HERO_MORTAL_FOOT_LABEL_Y,
      shadowScaleX: HERO_MORTAL_FOOT_SHADOW_SCALE,
      shadowScaleZ: HERO_MORTAL_FOOT_SHADOW_SCALE,
    })

    // Rain umbrella activates on foot out-of-combat (and when mounted toggle is OFF), NOT while mounted.
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 0 }),
      activeWeather: 'rain',
      heroIsMoving: false,
    })).clipName).toBe('umbrella_idle')
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2 }),
      mountToggleEnabled: false,
      activeWeather: 'rain',
      heroIsMoving: true,
    })).clipName).toBe('umbrella_walk')
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      player: makePlayer({ mountTier: 2 }),
      mountToggleEnabled: true,
      activeWeather: 'rain',
      heroIsMoving: true,
    })).clipName).toBe('mount_run')

    // Night red lantern activates at nightFactor >= 0.45 when not raining, not mounted, not at station.
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      nightFactor: 0.72,
      heroIsMoving: false,
    })).clipName).toBe('lantern_idle')
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      nightFactor: 0.72,
      heroIsMoving: true,
    })).clipName).toBe('lantern_walk')
    // Rain takes precedence over night lantern.
    expect(resolveHeroMortalSheetClip(makeBaseInput({
      activeWeather: 'rain',
      nightFactor: 0.85,
      heroIsMoving: true,
    })).clipName).toBe('umbrella_walk')
  })

  it('renders 2-layer horse Z-order occlusion in Ws3dRig2dSheetRenderer and zero-FBO sheet-card afterimages', async () => {
    const mockManifest: Rig2dManifest = {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      spanM: 5.61,
      resPx: 176,
      bustResPx: 176,
      bustSpanM: 5.61,
      bustCamCenterY: 1.15,
      camCenterY: 1.15,
      camElevDeg: 20.6,
      steppedFps: 10,
      dirs: ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'],
      bones: ['root'],
      boneParents: [-1],
      slots: ['body'],
      clipSets: {},
      banks: {},
      actors: {
        hero_mortal_auth: { kind: 'sheet', sheet: 'sheets/hero_mortal_auth.sheet.json', heightM: 1.55, spanM: 8.0235, resPx: 176, camCenterY: 0.85 },
      },
      modular: {},
      weapons: {},
      busts: {},
    }
    const mockSheet: Rig2dSheetPart = {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'hero_mortal_auth',
      kind: 'sheet',
      heightM: 1.55,
      resPx: 176,
      spanM: 8.0235,
      camCenterY: 0.85,
      bodyCenterY: 0.85,
      camElevDeg: 20.6,
      dirs: ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'],
      pages: [
        { image: 'atlases/hero_mortal_auth_p0.png', width: 64, height: 64 },
        { image: 'atlases/hero_mortal_auth_p1.png', width: 64, height: 64 },
      ],
      clips: {
        idle: { fps: 2, loop: true, durationMs: 1000, frameCount: 4, firstFrameIdx: 0 },
        mount_idle: { fps: 5, loop: true, durationMs: 200, frameCount: 1, firstFrameIdx: 4 },
        agile_dash: { fps: 16, loop: false, durationMs: 250, frameCount: 4, firstFrameIdx: 0 },
        die: { fps: 7, loop: false, durationMs: 600, frameCount: 4, firstFrameIdx: 0 },
      },
      frames3d: [
        [[0, 0, 0], [100, 800, 0], [-100, 800, 0], [0, 850, 200]],
        [[0, 0, 0], [100, 800, 0], [-100, 800, 0], [0, 850, 200]],
        [[0, 0, 0], [100, 800, 0], [-100, 800, 0], [0, 850, 200]],
        [[0, 0, 0], [100, 800, 0], [-100, 800, 0], [0, 850, 200]],
        [[0, 0, 0], [100, 1000, 0], [-100, 1000, 0], [0, 1050, 200]],
      ],
      framesDir: Array.from({ length: 40 }, (_, i) => {
        const frameIdx = Math.floor(i / 8)
        return i >= 32
          ? ([0, 0, 0.2, 0.5, 0.3, 1.0, 1.0, 0.5, -0.8] as [number, number, number, number, number, number, number, number, number])
          : ([0, frameIdx * 0.2, 0, frameIdx * 0.2 + 0.2, 0.5, 1.2, 1.55, 0.5, 0] as [number, number, number, number, number, number, number, number, number])
      }),
      overlayByFrameDir: {
        '32': [1, 0, 0.5, 0.5, 0.7, 1.4, 1.6, 0.5, 0, 1], // south (dir 0): horse in front (zOrder = 1)
        '34': [1, 0, 0.5, 0.5, 0.7, 2.2, 1.6, 0.5, 0, 0], // east (dir 2): rider in front (zOrder = 0)
      },
    }

    const store = new Ws3dRig2dAssetStore({
      fetchJsonFn: async (url) => (url.includes('manifest.json') ? mockManifest : mockSheet),
      loadImageFn: async () => ({ width: 64, height: 64 } as unknown as CanvasImageSource),
    })
    await store.loadSheet('hero_mortal_auth')

    const shadowTex = createContactShadowTexture()
    const shared = createActorSharedAssets(shadowTex)
    const binding = createActorBinding('hero', shared, null, HERO_MORTAL_FOOT_LABEL_Y)
    const enemyBinding = createActorBinding('enemy_1', shared, null, 2.5)
    const sheetRenderer = new Ws3dRig2dSheetRenderer(store)

    // South facing mounted -> horse overlay in front (+Z > 0, renderOrder = 1) with aligned shared dissolve UV bounds.
    expect(sheetRenderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'mount_idle', activeAnimClip: 'mount_idle',
      facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, enableXray: true, occluded: true,
    })).toBe(true)
    expect(sheetRenderer.isHeroSlotActive('hero')).toBe(true)
    expect(sheetRenderer.isHeroXrayActive()).toBe(true)
    expect(sheetRenderer.getHeroStepCount()).toBe(1)

    const quadMesh = binding.group.getObjectByName('Rig2dQuad_hero') as THREE.Mesh
    const overlayMesh = binding.group.getObjectByName('Rig2dOverlayQuad_hero') as THREE.Mesh
    expect(overlayMesh).toBeTruthy()
    expect(overlayMesh.visible).toBe(true)
    expect(overlayMesh.position.z).toBeGreaterThan(0)
    expect(overlayMesh.renderOrder).toBe(1)

    // Verify rider and horse dissolve uCellVBounds map the shared world height y = 0.8m to the exact same rigNormV (0.8 / 1.8).
    const rBounds = ((quadMesh.material as THREE.MeshBasicMaterial).userData.rig2dLitHandle as { uCellVBounds: { value: THREE.Vector2 } }).uCellVBounds.value
    const oBounds = ((overlayMesh.material as THREE.MeshBasicMaterial).userData.rig2dLitHandle as { uCellVBounds: { value: THREE.Vector2 } }).uCellVBounds.value
    const riderNormAt08m = (0.2 - rBounds.x) / rBounds.y
    const horseNormAt08m = (0.6 - oBounds.x) / oBounds.y
    expect(riderNormAt08m).toBeCloseTo(0.8 / 1.8, 4)
    expect(horseNormAt08m).toBeCloseTo(0.8 / 1.8, 4)

    // East facing mounted -> rider in front, horse overlay behind (-Z < 0, renderOrder = -1).
    sheetRenderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'mount_idle', activeAnimClip: 'mount_idle',
      facing: 'east', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true,
    })
    expect(overlayMesh.visible).toBe(true)
    expect(overlayMesh.position.z).toBeLessThan(0)
    expect(overlayMesh.renderOrder).toBe(-1)

    // Dead Hero keeps crisp 100% solid opacity (NOT 0.42 ghost fade), whereas dead non-hero sheet actors still fade to 0.42.
    sheetRenderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'die', activeAnimClip: 'die',
      facing: 'east', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: false,
    })
    expect(sheetRenderer.getSlotDiagnostic('hero')?.opacity).toBe(1)
    sheetRenderer.stepActor({
      id: 'enemy_1', packId: 'hero_mortal_auth', binding: enemyBinding, pose: 'die', activeAnimClip: 'die',
      facing: 'east', camYawRad: 0, dtSec: 0.016, visible: true, isHero: false, alive: false,
    })
    expect(sheetRenderer.getSlotDiagnostic('enemy_1')?.opacity).toBeCloseTo(0.42, 3)

    // Dismounted idle -> horse overlay hidden cleanly and bodyCenterY = 0.85m sampled.
    sheetRenderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'idle', activeAnimClip: 'idle',
      facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: true, warmLantern01: 0,
    })
    expect(overlayMesh.visible).toBe(false)
    const litHandle = (quadMesh.material as THREE.MeshBasicMaterial).userData.rig2dLitHandle as { uSceneLightColor: { value: THREE.Color }; uSceneSunBoost: { value: number } }
    sheetRenderer.setSceneLighting(new THREE.Color(0x3a4868), 0.15)
    const nightBlueBefore = litHandle.uSceneLightColor.value.b
    const nightBoostBefore = litHandle.uSceneSunBoost.value
    sheetRenderer.stepActor({
      id: 'hero', packId: 'hero_mortal_auth', binding, pose: 'idle', activeAnimClip: 'idle',
      facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: true, warmLantern01: 1,
    })
    expect(litHandle.uSceneLightColor.value.r).toBeGreaterThan(litHandle.uSceneLightColor.value.b)
    expect(litHandle.uSceneLightColor.value.b).toBeGreaterThanOrEqual(nightBlueBefore)
    expect(litHandle.uSceneSunBoost.value).toBeGreaterThan(nightBoostBefore + 0.1)
    const hl = new THREE.Vector3(), hr = new THREE.Vector3(), tip = new THREE.Vector3(), body = new THREE.Vector3()
    expect(sheetRenderer.sampleSockets('hero', hl, hr, tip, body)).toBe(true)
    expect(body.y).toBeCloseTo(0.85, 3)

    // Zero-FBO sheet-card afterimage spawns, applies initial poseOffsetSec on frame 0 (frame 2 u0=0.4, NOT frame 0 u0=0.0).
    const pool = new Ws3dRig2dAfterimagePool(store)
    const ghost = pool.spawnAfterimage('hero_mortal_auth', 'skill_vd_luu_van_dash', 0x74f2ff)
    expect(ghost).not.toBeNull()
    ghost!.root.position.set(2, 0, -1)
    ghost!.update(0.14, 0.7, 0)
    expect(ghost!.root.children.length).toBe(1)
    const firstUv = ((ghost!.root.children[0] as THREE.Mesh).geometry.getAttribute('uv') as THREE.BufferAttribute).array
    expect(firstUv[0]).toBeCloseTo(0.4, 4)
    ghost!.dispose()

    pool.dispose()
    sheetRenderer.dispose()
    disposeActorBinding(enemyBinding)
    disposeActorBinding(binding)
    disposeActorSharedAssets(shared)
    shadowTex.dispose()
    store.disposeAll()
  })

  it('defaults fresh session slices to hero_mortal_auth and prevents [1] Auto strikes from resetting or speeding calm body loops', () => {
    const freshSlices = createInitialSessionSlices(1_700_000_000_000, STARTER_ZONE_DEF)
    expect(freshSlices.player.spritePackId).toBe(HERO_MORTAL_AUTH_PACK_ID)

    expect(isHeroSheetCombatActionClip('idle')).toBe(false)
    expect(isHeroSheetCombatActionClip('run')).toBe(false)
    expect(isHeroSheetCombatActionClip('mount_run')).toBe(false)
    expect(isHeroSheetCombatActionClip('parry')).toBe(false)
    expect(isHeroSheetCombatActionClip('agile_dash')).toBe(true)
    expect(isHeroSheetCombatActionClip('khinh_cong_leap')).toBe(true)

    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache)
    const capturedInputs: Array<{ activeAnimClip?: string; activeAnimSeq?: number; animTimeScale?: number }> = []
    const layerPriv = layer as unknown as {
      sheetRenderer: { stepActor: (inp: { activeAnimClip?: string; activeAnimSeq?: number; animTimeScale?: number }) => boolean }
    }
    const origStep = layerPriv.sheetRenderer.stepActor.bind(layerPriv.sheetRenderer)
    layerPriv.sheetRenderer.stepActor = (inp) => {
      capturedInputs.push({
        activeAnimClip: inp.activeAnimClip,
        activeAnimSeq: inp.activeAnimSeq,
        animTimeScale: inp.animTimeScale,
      })
      return true
    }

    try {
      // Calm [1] Auto combat strike at 2.0x attackSpeed must NOT forward activeAnimSeq or animTimeScale to calm 'idle'.
      layer.update(
        makePlayer({ inCombat: true, pose: 'attack', activeAnimClip: 'attack_nm_tu_bi_1', activeAnimSeq: 7, animTimeScale: 2.0, attackSpeed: 2.0 }),
        [], 0.1, 0, false, 0.016,
      )
      expect(capturedInputs[0]).toEqual({ activeAnimClip: 'idle', activeAnimSeq: undefined, animTimeScale: undefined })

      // [Space] agile dash MUST still forward activeAnimSeq & animTimeScale for crisp multi-charge retriggering.
      layer.update(
        makePlayer({ inCombat: true, pose: 'attack', activeAnimClip: 'skill_vd_luu_van_dash', activeAnimSeq: 8, animTimeScale: 1.5, attackSpeed: 1.5 }),
        [], 0.116, 0, false, 0.016,
      )
      expect(capturedInputs[1]).toEqual({ activeAnimClip: 'agile_dash', activeAnimSeq: 8, animTimeScale: 1.5 })
    } finally {
      layerPriv.sheetRenderer.stepActor = origStep
      layer.dispose()
      cache.disposeAll()
    }
  })

  it('lights the hero night lantern warmly with zero PointLight shader recompile and flips lantern side by facing', () => {
    const lantern = new Ws3dHeroLanternLight()
    const light = lantern.root.getObjectByName('WS3D_HeroNightLanternLight') as THREE.PointLight
    const halo = lantern.root.getObjectByName('WS3D_HeroNightLanternHalo') as THREE.Sprite
    expect(light).toBeInstanceOf(THREE.PointLight)
    expect(halo).toBeInstanceOf(THREE.Sprite)

    // Inactive at daytime: PointLight stays visible = true (avoids NUM_POINT_LIGHTS shader recompile) with 0 intensity.
    const dayWarm = lantern.update({ active: false, isWalking: false, nightFactor: 0, facing: 'south', camYawRad: 0, dtSec: 0.1, elapsedSec: 1.0 })
    expect(dayWarm).toBe(0)
    expect(light.visible).toBe(true)
    expect(light.intensity).toBe(0)
    expect(halo.visible).toBe(false)

    // Active at night facing east -> right side (+X) with warm PointLight intensity & soft additive halo.
    let nightWarm = 0
    for (let i = 0; i < 12; i += 1) {
      nightWarm = lantern.update({ active: true, isWalking: false, nightFactor: 0.9, facing: 'east', camYawRad: 0, dtSec: 0.05, elapsedSec: 1.0 + i * 0.05 })
    }
    expect(nightWarm).toBeGreaterThan(0.8)
    expect(light.visible).toBe(true)
    expect(light.intensity).toBeGreaterThan(3.5)
    expect(light.intensity).toBeLessThan(5.0)
    expect(light.distance).toBeCloseTo(9.5, 2)
    expect(light.decay).toBeCloseTo(1.85, 2)
    expect(halo.visible).toBe(true)
    expect((halo.material as THREE.SpriteMaterial).opacity).toBeLessThanOrEqual(0.20)
    expect((halo.material as THREE.SpriteMaterial).toneMapped).toBe(true)
    expect(resolveHeroLanternSideSign('east', null, 0)).toBe(1)
    expect(halo.position.x).toBeCloseTo(0.66, 2)
    expect(halo.position.y).toBeCloseTo(0.42, 1)

    // Facing west while walking flips lantern halo onto the character's screen-left hand (-X) with walk core offset (~-0.62m).
    lantern.update({ active: true, isWalking: true, nightFactor: 0.9, facing: 'west', camYawRad: 0, dtSec: 0.05, elapsedSec: 2.0 })
    expect(resolveHeroLanternSideSign('west', null, 0)).toBe(-1)
    expect(halo.position.x).toBeLessThan(-0.55)
    expect(halo.position.x).toBeGreaterThan(-0.68)

    // Camera yaw = 45 deg rotates lantern halo cleanly around Y in world space.
    lantern.update({ active: true, isWalking: false, nightFactor: 0.9, facing: 'east', camYawRad: Math.PI / 4, dtSec: 0.05, elapsedSec: 2.1 })
    expect(Math.hypot(halo.position.x, halo.position.z)).toBeGreaterThan(0.62)
    expect(halo.position.z).toBeLessThan(-0.4)

    // Deactivating fades back cleanly to intensity 0 while keeping PointLight.visible = true.
    for (let i = 0; i < 20; i += 1) {
      lantern.update({ active: false, isWalking: false, nightFactor: 0.1, facing: 'west', camYawRad: 0, dtSec: 0.05, elapsedSec: 2.5 + i * 0.05 })
    }
    expect(light.visible).toBe(true)
    expect(light.intensity).toBe(0)
    expect(halo.visible).toBe(false)
    lantern.dispose()
  })

  it('keeps mounted night saddle-lantern active, illuminates nearby sprites warmly at midnight, and holds lotus cushion + restRing smoothly across rest_enter/rest_exit', async () => {
    expect(isHeroSaddleOrHandheldLanternLit({
      heroVisible: true, clipName: 'mount_idle', isMounted: true, nightFactor: 0.9, inCombat: false,
    })).toBe(true)
    expect(isHeroSaddleOrHandheldLanternLit({
      heroVisible: true, clipName: 'mount_idle', isMounted: true, nightFactor: 0.9, inCombat: true,
    })).toBe(false)
    expect(isHeroSaddleOrHandheldLanternLit({
      heroVisible: true, clipName: 'mount_idle', isMounted: true, nightFactor: 0.2, inCombat: false,
    })).toBe(false)

    // Mounted night lantern keeps strong PointLight at saddle height without floating hand halo.
    const lantern = new Ws3dHeroLanternLight()
    const light = lantern.root.getObjectByName('WS3D_HeroNightLanternLight') as THREE.PointLight
    const halo = lantern.root.getObjectByName('WS3D_HeroNightLanternHalo') as THREE.Sprite
    let warm01 = 0
    for (let i = 0; i < 12; i += 1) {
      warm01 = lantern.update({
        active: true, isWalking: true, isMounted: true, nightFactor: 0.92,
        facing: 'east', camYawRad: 0, dtSec: 0.05, elapsedSec: 1.0 + i * 0.05,
      })
    }
    expect(warm01).toBeGreaterThan(0.85)
    expect(light.intensity).toBeGreaterThan(3.8)
    expect(light.intensity).toBeLessThan(5.5)
    expect(light.position.y).toBeGreaterThan(1.35)
    expect(halo.visible).toBe(false)
    lantern.dispose()

    // Midnight sprite sunBoost lowers cleanly to ~0.50 floor while local lanterns restore warm proximity tint.
    const midnightLight = new THREE.Color()
    const midnightBoost = computeRig2dSceneLighting({
      phase: 'night', nightFactor: 0.92, cycleProgress01: 0.74,
      sunDir: new THREE.Vector3(0.4, 0.5, 0.5).normalize(), tintColor: new THREE.Color(0xa4bce0),
      skyTopColor: new THREE.Color(0x091326), skyHorizonColor: new THREE.Color(0x1a2e52),
      fogColor: new THREE.Color(0x0c152b), fogDensity: 0.0064, fogStartM: 62, fogMaxOpacity: 0.3,
      ambientGlowStrength: 1.0, sunColor: new THREE.Color(0x7ca6ea), sunIntensity: 0.58,
    }, 'clear', new THREE.Color(0x7ca6ea), midnightLight)
    expect(midnightBoost).toBeCloseTo(0.5176, 3)

    expect(computeRig2dWarmLight01(2, 0, 0, [{ x: 0, y: 1.2, z: 0, radiusM: 10, intensity01: 1 }], 0)).toBeGreaterThan(0.75)
    expect(computeRig2dWarmLight01(25, 0, 0, [{ x: 0, y: 1.2, z: 0, radiusM: 10, intensity01: 1 }], 0)).toBe(0)

    // Sheet hero holds lotus cushion during rest_exit, ramps heroRestRing smoothly, and warms nearby NPC sprites.
    const restSheet: Rig2dSheetPart = {
      schemaVersion: RIG2D_SCHEMA_VERSION,
      id: 'hero_mortal_auth',
      kind: 'sheet',
      heightM: 1.55,
      resPx: 176,
      spanM: 8.0235,
      camCenterY: 0.85,
      bodyCenterY: 0.85,
      camElevDeg: 20.6,
      dirs: ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'],
      pages: [{ image: 'atlases/hero_mortal_auth_p0.png', width: 64, height: 64 }],
      clips: {
        idle: { fps: 2, loop: true, durationMs: 1000, frameCount: 1, firstFrameIdx: 0 },
        idle_relaxed_01: { fps: 2, loop: true, durationMs: 1000, frameCount: 1, firstFrameIdx: 0 },
        lantern_idle: { fps: 2, loop: true, durationMs: 1000, frameCount: 1, firstFrameIdx: 0 },
        rest_enter: { fps: 14, loop: false, durationMs: 429, frameCount: 1, firstFrameIdx: 0 },
        rest: { fps: 5, loop: true, durationMs: 800, frameCount: 1, firstFrameIdx: 0 },
        rest_exit: { fps: 16, loop: false, durationMs: 375, frameCount: 1, firstFrameIdx: 0 },
      },
      frames3d: [[[0, 0, 0], [100, 800, 0], [-100, 800, 0], [0, 850, 200]]],
      framesDir: Array.from({ length: 8 }, () => [0, 0, 0, 0.5, 0.5, 0.8, 1.5, 0.5, 0] as [number, number, number, number, number, number, number, number, number]),
    }
    const manifest: Rig2dManifest = {
      schemaVersion: RIG2D_SCHEMA_VERSION, spanM: 5.61, resPx: 176, bustResPx: 176, bustSpanM: 5.61,
      bustCamCenterY: 1.0, camCenterY: 1.0, camElevDeg: 20.6, steppedFps: 10,
      dirs: ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'],
      bones: ['root'], boneParents: [-1], slots: ['body'], clipSets: {}, banks: {},
      actors: { hero_mortal_auth: { kind: 'sheet', sheet: 'sheets/hero_mortal_auth.sheet.json', heightM: 1.55, spanM: 8.0235, resPx: 176, camCenterY: 0.85 } },
      modular: {}, weapons: {}, busts: {},
    }
    const shared = createActorSharedAssets(createContactShadowTexture())
    const store = new Ws3dRig2dAssetStore({
      fetchJsonFn: async (url) => (url.includes('manifest.json') ? manifest : restSheet),
      loadImageFn: async () => ({ width: 64, height: 64 } as unknown as CanvasImageSource),
    })
    await store.loadSheet('hero_mortal_auth')
    const renderer = new Ws3dRig2dSheetRenderer(store)
    renderer.setSceneLighting(midnightLight, midnightBoost)
    renderer.setWarmLightSources([{ x: 1, y: 1.15, z: 0, radiusM: 12, intensity01: 1 }])

    const npcBinding = createActorBinding('npc_lamp', shared, null, HERO_MORTAL_FOOT_LABEL_Y)
    npcBinding.group.position.set(1.5, 0, 0)
    renderer.stepActor({
      id: 'npc_lamp', packId: 'hero_mortal_auth', binding: npcBinding, pose: 'idle', facing: 'south',
      camYawRad: 0, dtSec: 0.05, visible: true, isHero: false, alive: true,
    })
    const npcQuad = npcBinding.group.getObjectByName('Rig2dQuad_npc_lamp') as THREE.Mesh
    const npcHandle = (npcQuad.material as THREE.MeshBasicMaterial).userData.rig2dLitHandle as { uSceneSunBoost: { value: number }; uSceneLightColor: { value: THREE.Color } }
    expect(npcHandle.uSceneSunBoost.value).toBeGreaterThan(midnightBoost + 0.20)
    expect(npcHandle.uSceneSunBoost.value).toBeLessThan(midnightBoost + 0.32)
    expect(npcHandle.uSceneLightColor.value.r).toBeGreaterThan(npcHandle.uSceneLightColor.value.b)

    // Hero rest_enter -> rest -> rest_exit keeps queuedTransitionClip predictable on Frame 0!
    const heroBinding = createActorBinding('hero', shared, null, HERO_MORTAL_FOOT_LABEL_Y)
    renderer.stepActor({ id: 'hero', packId: 'hero_mortal_auth', binding: heroBinding, pose: 'idle', facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: true })
    renderer.stepActor({ id: 'hero', packId: 'hero_mortal_auth', binding: heroBinding, pose: 'rest', facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: true })
    expect(renderer.getSlotDiagnostic('hero')?.clipName).toBe('rest_enter')
    expect(renderer.getActorQueuedTransitionClip('hero')).toBe('rest_enter')
    renderer.stepActor({ id: 'hero', packId: 'hero_mortal_auth', binding: heroBinding, pose: 'rest', facing: 'south', camYawRad: 0, dtSec: 0.5, visible: true, isHero: true, alive: true })
    renderer.stepActor({ id: 'hero', packId: 'hero_mortal_auth', binding: heroBinding, pose: 'rest', facing: 'south', camYawRad: 0, dtSec: 0.016, visible: true, isHero: true, alive: true })
    expect(renderer.getSlotDiagnostic('hero')?.clipName).toBe('rest')
    expect(renderer.previewActorQueuedTransitionClip('hero', 'hero_mortal_auth', 'lantern_idle', false)).toBe('rest_exit')

    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache)
    const layerPriv = layer as unknown as {
      heroRestRing: THREE.Mesh
      heroRestMat: THREE.MeshBasicMaterial
      heroRestRingRamp01: number
      sheetRenderer: Ws3dRig2dSheetRenderer
      rig2dStore: Ws3dRig2dAssetStore
    }
    const loadedHeroSheet = store.getSheetSync('hero_mortal_auth')
    layerPriv.rig2dStore.getActorKindSync = (id) => (id === 'hero_mortal_auth' ? 'sheet' : null)
    layerPriv.rig2dStore.getSheetSync = (id) => (id === 'hero_mortal_auth' ? loadedHeroSheet : null)

    // Initial calm idle frame -> foot circle hidden.
    layer.update(makePlayer({ isResting: false, pose: 'idle' }), [], 0.1, 0, false, 0.016)
    expect(layerPriv.heroRestRing.visible).toBe(false)

    // Press [Z] to rest -> rest_enter plays, meditation ramp rises smoothly, and foot circle remains hidden.
    layer.update(makePlayer({ isResting: true, pose: 'rest' }), [], 0.2, 0, false, 0.03)
    expect(layerPriv.sheetRenderer.getSlotDiagnostic('hero')?.clipName).toBe('rest_enter')
    expect(layerPriv.heroRestRing.visible).toBe(false)
    expect(layerPriv.heroRestMat.opacity).toBe(0)
    expect(layerPriv.heroRestRingRamp01).toBeGreaterThan(0)
    expect(layerPriv.heroRestRingRamp01).toBeLessThan(0.35)

    // Settle into rest -> ramp reaches steady state while foot circle remains permanently hidden.
    for (let i = 0; i < 16; i += 1) {
      layer.update(makePlayer({ isResting: true, pose: 'rest' }), [], 0.3 + i * 0.04, 0, false, 0.04)
    }
    expect(layerPriv.sheetRenderer.getSlotDiagnostic('hero')?.clipName).toBe('rest')
    expect(layerPriv.heroRestRing.visible).toBe(false)
    expect(layerPriv.heroRestMat.opacity).toBe(0)
    expect(layerPriv.heroRestRingRamp01).toBeGreaterThan(0.85)

    // Release rest -> rest_exit plays and ramp decays smoothly.
    layer.update(makePlayer({ isResting: false, pose: 'idle' }), [], 1.0, 0, false, 0.04)
    expect(layerPriv.sheetRenderer.getSlotDiagnostic('hero')?.clipName).toBe('rest_exit')
    expect(layerPriv.heroRestRing.visible).toBe(false)

    // After rest_exit completes -> returns cleanly to idle.
    for (let i = 0; i < 12; i += 1) {
      layer.update(makePlayer({ isResting: false, pose: 'idle' }), [], 1.05 + i * 0.05, 0, false, 0.05)
    }
    expect(layerPriv.sheetRenderer.getSlotDiagnostic('hero')?.clipName).toBe('idle')
    expect(layerPriv.heroRestRing.visible).toBe(false)
    expect(layerPriv.heroRestMat.opacity).toBe(0)

    layer.dispose()
    cache.disposeAll()
    renderer.dispose()
    disposeActorBinding(npcBinding)
    disposeActorBinding(heroBinding)
    disposeActorSharedAssets(shared)
    store.disposeAll()
  })

  it('suppresses handheld night lantern during active combat and 5s combat-exit cooldown', () => {
    const oocNight = resolveHeroMortalSheetClip(makeBaseInput({ nightFactor: 1.0, heroIsMoving: true }))
    expect(oocNight.clipName).toBe('lantern_walk')

    const suppressedNight = resolveHeroMortalSheetClip(makeBaseInput({ nightFactor: 1.0, heroIsMoving: true, suppressNightLantern: true }))
    expect(suppressedNight.clipName).toBe('run')
    expect(isHeroSaddleOrHandheldLanternLit({
      heroVisible: true, clipName: 'lantern_walk', isMounted: false, nightFactor: 1.0, inCombat: false, suppressNightLantern: true,
    })).toBe(false)

    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache)
    // Fight at midnight -> walk away right after combat drops -> lantern suppressed for 5s cooldown.
    layer.update(makePlayer({ inCombat: true, pose: 'attack' }), [], 0.1, 0, false, 0.016, { nightFactor: 1, tintColor: new THREE.Color(0x202840) } as never)
    expect(layer.getHeroActiveActionClip()).toBe('idle')
    layer.update(makePlayer({ inCombat: false, pose: 'run', isMoving: true }), [], 1.0, 0, false, 0.5, { nightFactor: 1, tintColor: new THREE.Color(0x202840) } as never)
    expect(layer.getHeroActiveActionClip()).toBe('run')
    layer.dispose()
    cache.disposeAll()
  })
})
