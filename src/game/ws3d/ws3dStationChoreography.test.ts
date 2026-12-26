// Unit tests for Pillar #4 & #5: 6 weapon drill loadouts, per-spot facing, Mai Hoa Thung wooden posts, fishing split, showcase & Rig2D transitions.
// @vitest-environment jsdom

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { setSnapshotIslandActivity } from '@/core/world-combat/WorldCombatSnapshot'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import { createRig2dPlaybackState, stepRig2dPlayback } from './ws3dRig2dPlayback'
import { resolveHeroRig2dLoadout } from './ws3dRig2dWardrobe'
import { HERO_MORTAL_AUTH_PACK_ID, resolveHeroMortalSheetClip } from './ws3dHeroSheetResolver'
import {
  CANONICAL_MAI_HOA_THUNG_POSTS,
  dispatchHostCommandWithChoreographyCancel,
  extractMaiHoaThungPostsFromScene,
  resolveFishingClipName,
  resolveMaiHoaThungStep,
  resolveSpotFacing,
  STATION_SHOWCASE_EXIT_SEC,
  STATION_SHOWCASE_SPOT_IDS,
  StationShowcaseDirector,
} from './ws3dStationChoreography'

function makeTestBank(extraClips: readonly string[] = []) {
  const clips = new Map<string, number>([
    ['idle', 1.0],
    ['idle_relaxed_01', 1.4],
    ['idle_relaxed_04', 1.4],
    ['walk_relaxed', 0.8],
    ['run_relaxed', 0.6],
    ['run_stop', 0.45],
    ['attack', 0.6],
    ['hurt', 0.4],
    ['die', 1.0],
    ['rest', 1.2],
    ['drill_noi_cong', 1.2],
    ['rest_enter', 0.7],
    ['rest_exit', 0.9],
    ['sit_enter', 0.6],
    ['sit_exit', 0.6],
    ['art_cam_nghe', 1.2],
    ['crouch_enter', 0.5],
    ['crouch_exit', 0.5],
    ['art_trong_duoc', 1.2],
    ['forge_enter', 0.5],
    ['forge_exit', 0.5],
    ['art_cong_tuong', 1.2],
  ])
  for (const c of extraClips) clips.set(c, 1.0)
  return {
    hasClip: (name: string) => clips.has(name),
    getDurationSec: (name: string) => clips.get(name) ?? 1.0,
  }
}

describe('ws3dStationChoreography & Rig2D Transitions', () => {
  it('equips the exact drill weapon out-of-combat during drill_weapon_* and stays bare-handed for quyen & fishing', () => {
    const cases = [
      ['drill_weapon_quyen', null],
      ['drill_weapon_kiem', 'wp2001a_sword'],
      ['drill_weapon_dao', 'wp3001a_saber'],
      ['drill_weapon_con', 'wp4002a_staff'],
      ['drill_weapon_amkhi', 'wp_dagger'],
      ['drill_weapon_amluat', 'wp_flute'],
      ['art_cau_ca_wait', null],
      ['art_cau_ca_bite', null],
      ['art_cau_ca', null],
    ] as const
    for (const [activeAnimClip, expectedRightWeapon] of cases) {
      const loadout = resolveHeroRig2dLoadout({
        packId: 'vo_mon_nam_ba026',
        pose: 'idle',
        equippedWeaponType: 'fist',
        inCombat: false,
        activeAnimClip,
      })
      expect(loadout.rightWeaponId).toBe(expectedRightWeapon)
      expect(loadout.leftWeaponId).toBeNull()
    }
  })

  it('resolves exact per-spot facings and splits fishing between waiting idle and active reeling/hook', () => {
    expect(resolveSpotFacing('art_cam_nghe')).toBe('south')
    expect(resolveSpotFacing('art_ky_nghe')).toBe('east')
    expect(resolveSpotFacing('art_cong_tuong')).toBe('east')
    expect(resolveSpotFacing('art_y_thuat')).toBe('north')
    expect(resolveSpotFacing('art_doc_thuat')).toBe('north')
    expect(resolveSpotFacing('art_tuu_nghe')).toBe('north-east')
    expect(resolveSpotFacing('art_trong_duoc')).toBe('north')
    expect(resolveSpotFacing('art_khai_khoang')).toBe('north')
    expect(resolveSpotFacing('drill_nganh_cong')).toBe('north')
    expect(resolveSpotFacing('drill_doc_sach')).toBe('south')
    expect(resolveSpotFacing('drill_nhan_nhi_cong')).toBe('north')
    expect(resolveSpotFacing('drill_noi_cong_rest')).toBe('south')
    expect(resolveSpotFacing('drill_dien_vo')).toBe('south')
    expect(resolveSpotFacing('art_cau_ca')).toBe('east')
    expect(resolveSpotFacing('drill_khinh_cong')).toBe('south-east')

    expect(resolveFishingClipName(null)).toBeNull()
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'casting',
        elapsedSec: 0.2,
        castProgress01: 0.4,
        fishPosition: 0.5,
        fishInside: false,
        reeling: false,
        progress: 0,
      }),
    ).toBe('art_cau_ca_cast')
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'waiting',
        elapsedSec: 0.9,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: false,
        reeling: false,
        progress: 0.1,
      }),
    ).toBe('art_cau_ca_wait')
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'bite',
        elapsedSec: 1.4,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: true,
        reeling: false,
        progress: 0.1,
      }),
    ).toBe('art_cau_ca_bite')
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'playing',
        elapsedSec: 1.5,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: false,
        reeling: true,
        progress: 0.4,
      }),
    ).toBe('art_cau_ca')
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'won',
        elapsedSec: 2.0,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: true,
        reeling: false,
        progress: 1,
      }),
    ).toBe('art_cau_ca_won')
    expect(
      resolveFishingClipName({
        active: true,
        phase: 'lost',
        elapsedSec: 2.0,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: false,
        reeling: false,
        progress: 0,
      }),
    ).toBe('art_cau_ca_lost')
  })

  it('choreographs Mai Hoa Thung across 7 wooden posts with parabolic hops, ~5m west-facing backflip with 3 afterimages, and true ground shadow Y', () => {
    const groundFn = (wx: number, wz: number) => 2.0 + Math.sin(wx * 0.1) * 0.05 + wz * 0.01
    const posts = extractMaiHoaThungPostsFromScene(null)
    expect(posts).toHaveLength(7)
    expect(posts[0]).toEqual(CANONICAL_MAI_HOA_THUNG_POSTS[0])

    // Scene extraction when KhinhCongStepping_0..6 exist in scene graph
    const group = new THREE.Group()
    const boxMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 8))
    boxMesh.name = 'KhinhCongStepping_0'
    boxMesh.position.set(16.9, 2.2, 18.9) // topY = 2.8
    group.add(boxMesh)
    const extracted = extractMaiHoaThungPostsFromScene(group)
    expect(extracted[0]?.wx).toBeCloseTo(16.9, 2)
    expect(extracted[0]?.topY).toBeCloseTo(2.8, 2)

    const anchorGroundY = groundFn(14.5, 16.5)
    // Start toe-tap -> jump_start
    const s0 = resolveMaiHoaThungStep({
      progress01: 0.005,
      anchorWx: 14.5,
      anchorGroundY,
      anchorWz: 16.5,
      groundHeightFn: groundFn,
    })
    expect(s0.clipName).toBe('jump_start')
    expect(s0.wx).toBeCloseTo(14.5, 2)

    // Mid hop from Anchor -> Post 0 -> parabolic arc peaks above max(anchor, post0) + 0.44m
    const hop0Mid = resolveMaiHoaThungStep({
      progress01: 0.056,
      anchorWx: 14.5,
      anchorGroundY,
      anchorWz: 16.5,
      groundHeightFn: groundFn,
    })
    expect(hop0Mid.clipName).toBe('jump_air')
    expect(hop0Mid.wy).toBeGreaterThan((CANONICAL_MAI_HOA_THUNG_POSTS[0]?.topY ?? 0) + 0.35)
    expect(hop0Mid.groundY).toBeCloseTo(groundFn(hop0Mid.wx, hop0Mid.wz), 5)

    // Reaching Post 6 near end of Phase 1
    const nearPost6 = resolveMaiHoaThungStep({
      progress01: 0.699,
      anchorWx: 14.5,
      anchorGroundY,
      anchorWz: 16.5,
      groundHeightFn: groundFn,
    })
    expect(nearPost6.wx).toBeCloseTo(CANONICAL_MAI_HOA_THUNG_POSTS[6]?.wx ?? 0, 1)
    expect(nearPost6.wz).toBeCloseTo(CANONICAL_MAI_HOA_THUNG_POSTS[6]?.wz ?? 0, 1)

    // Phase 2 aerial backflip peaking ~5.0m facing west/north-west with 3 afterimage checkpoints (0.25/0.55/0.85)
    const seenAfterimages = new Set<number>()
    let maxBackflipY = 0
    for (let p = 0.71; p <= 0.91; p += 0.02) {
      const step = resolveMaiHoaThungStep({
        progress01: p,
        anchorWx: 14.5,
        anchorGroundY,
        anchorWz: 16.5,
        groundHeightFn: groundFn,
      })
      expect(step.clipName).toBe('jump_backflip')
      expect(step.facing === 'west' || step.facing === 'north-west').toBe(true)
      maxBackflipY = Math.max(maxBackflipY, step.wy)
      if (step.afterimageSlotIdx !== null) seenAfterimages.add(step.afterimageSlotIdx)
      expect(step.groundY).toBeCloseTo(groundFn(step.wx, step.wz), 5)
    }
    expect(maxBackflipY).toBeGreaterThanOrEqual(4.9)
    expect(seenAfterimages.size).toBe(3)

    // Phase 3 landing at anchor
    const land = resolveMaiHoaThungStep({
      progress01: 0.95,
      anchorWx: 14.5,
      anchorGroundY,
      anchorWz: 16.5,
      groundHeightFn: groundFn,
    })
    expect(land.clipName).toBe('jump_land')
    expect(land.wx).toBeCloseTo(14.5, 2)
    expect(land.wz).toBeCloseTo(16.5, 2)
  })

  it('frames station showcase smoothly across intro/open/closing and cancels immediately on WASD or rest toggle', () => {
    expect(STATION_SHOWCASE_SPOT_IDS.size).toBe(10)
    expect(STATION_SHOWCASE_SPOT_IDS.has('art_canh_nong')).toBe(true)
    expect(STATION_SHOWCASE_SPOT_IDS.has('art_cau_ca')).toBe(true)
    const director = new StationShowcaseDirector()
    director.setState({ spotId: 'art_cam_nghe', phase: 'intro', progress01: 0.5 })
    expect(director.isUnthrottled60Fps()).toBe(true)
    const midOrbit = director.resolveOrbitOverride()!
    expect(midOrbit.distM).toBeGreaterThan(15.2)
    expect(midOrbit.distM).toBeLessThan(32.6)
    expect(director.resolveHeroOverride()).toEqual({ spotId: 'art_cam_nghe', clipName: 'art_cam_nghe', facing: 'south' })

    director.setState({ spotId: 'art_cam_nghe', phase: 'closing', progress01: 0.5 })
    expect(director.isUnthrottled60Fps()).toBe(true)
    expect(director.resolveHeroOverride()?.clipName).toBeNull()

    // Smooth 60 FPS step progression across intro -> open -> closing -> null
    director.setState({ spotId: 'art_cam_nghe', phase: 'intro', progress01: 0 })
    director.step(0.6)
    expect(director.getState()?.phase).toBe('intro')
    director.step(0.65)
    expect(director.getState()?.phase).toBe('open')
    expect(director.isUnthrottled60Fps()).toBe(true)
    director.setState({ spotId: 'art_cam_nghe', phase: 'closing', progress01: 0 })
    director.step(STATION_SHOWCASE_EXIT_SEC * 0.5)
    expect(director.getState()?.phase).toBe('closing')
    director.step(STATION_SHOWCASE_EXIT_SEC * 0.6)
    expect(director.getState()).toBeNull()

    const dispatch = vi.fn(() => ({ ok: true }))
    const toggleChuThien = vi.fn()
    const cancelIslandActivity = vi.fn()
    const restingSnap = { isResting: true } as WorldCombatStateSnapshot
    setSnapshotIslandActivity(restingSnap, {
      spotId: 'drill_khinh_cong',
      animActionKey: 'drill_khinh_cong',
      progress01: 0.3,
      durationSec: 4.4,
    })
    dispatchHostCommandWithChoreographyCancel({
      cmd: { kind: 'move_direction', dx: 1, dy: 0 },
      lastSnapshot: restingSnap,
      showcaseDirector: director,
      dispatch,
      getSnapshot: () => ({ isResting: false } as WorldCombatStateSnapshot),
      toggleChuThien,
      cancelIslandActivity,
    })
    expect(director.isCameraActive()).toBe(false)
    expect(cancelIslandActivity).toHaveBeenCalledTimes(1)

    // Pressing toggle_rest while Chu Thien is keeping snapshot resting calls toggleChuThien fallback
    dispatch.mockClear()
    dispatchHostCommandWithChoreographyCancel({
      cmd: { kind: 'toggle_rest' },
      lastSnapshot: restingSnap,
      showcaseDirector: director,
      dispatch,
      getSnapshot: () => restingSnap,
      toggleChuThien,
    })
    expect(dispatch).toHaveBeenCalledWith({ kind: 'toggle_rest', active: false })
    expect(toggleChuThien).toHaveBeenCalledTimes(1)
  })

  it('plays Tier-1 rest_enter/rest_exit smoothly, interrupts immediately on WASD/attack, and emits Tier-2 0.15s crossfade', () => {
    const bank = makeTestBank()
    const st = createRig2dPlaybackState()

    // Initial idle step
    const init = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'idle_relaxed_01', ...bank })
    expect(init.clipName).toBe('idle_relaxed_01')

    // Toggle rest ON -> queues rest_enter then settles into drill_noi_cong
    const sit1 = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'drill_noi_cong', ...bank })
    expect(sit1.clipName).toBe('rest_enter')
    expect(sit1.transitionActive).toBe(true)
    expect(sit1.blendFromClip).toBe('idle_relaxed_01')
    expect(sit1.blendT).toBeGreaterThan(0)
    expect(sit1.blendT).toBeLessThan(1)

    stepRig2dPlayback(st, { dtSec: 0.72, requestedClip: 'drill_noi_cong', ...bank })
    const settledRest = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'drill_noi_cong', ...bank })
    expect(settledRest.clipName).toBe('drill_noi_cong')
    expect(settledRest.transitionActive).toBeUndefined()

    // Toggle [Z] OFF -> plays full rest_exit (~0.9s) cleanly even if idle roller shifts relaxed variant
    const stand1 = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'idle_relaxed_01', ...bank })
    expect(stand1.clipName).toBe('rest_exit')
    const stand2 = stepRig2dPlayback(st, { dtSec: 0.4, requestedClip: 'idle_relaxed_04', ...bank })
    expect(stand2.clipName).toBe('rest_exit')
    stepRig2dPlayback(st, { dtSec: 0.55, requestedClip: 'idle_relaxed_04', ...bank })
    const stoodUp = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'idle_relaxed_04', ...bank })
    expect(stoodUp.clipName).toBe('idle_relaxed_04')

    // Sit down again and test immediate WASD interrupt MID rest_enter -> instant walk_relaxed + 0.15s crossfade
    stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'drill_noi_cong', ...bank })
    expect(st.clipName).toBe('rest_enter')
    const wasdInterrupt = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'walk_relaxed', ...bank })
    expect(wasdInterrupt.clipName).toBe('walk_relaxed')
    expect(wasdInterrupt.transitionActive).toBeUndefined()
    expect(wasdInterrupt.blendFromClip).toBe('rest_enter')
    expect(wasdInterrupt.blendT).toBeCloseTo(0.016 / 0.15, 2)

    // Run -> idle triggers run_stop, and sit/crouch/forge stations queue enter/exit cleanly
    stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'run_relaxed', ...bank })
    const runStop = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'idle_relaxed_01', ...bank })
    expect(runStop.clipName).toBe('run_stop')

    stepRig2dPlayback(st, { dtSec: 0.5, requestedClip: 'idle_relaxed_01', ...bank })
    const sitStation = stepRig2dPlayback(st, { dtSec: 0.016, requestedClip: 'art_cam_nghe', ...bank })
    expect(sitStation.clipName).toBe('sit_enter')

    // Settled lotus rest -> safe non-combat WASD, umbrella_idle, lantern_idle, or mount_idle plays rest_exit first,
    // whereas inCombat / attack / hurt interrupts rest_exit immediately.
    const lotusBank = makeTestBank(['umbrella_idle', 'lantern_idle', 'mount_idle'])
    const safeExits = ['walk_relaxed', 'run_relaxed', 'umbrella_idle', 'lantern_idle', 'mount_idle'] as const
    for (const targetClip of safeExits) {
      const lotusState = createRig2dPlaybackState()
      stepRig2dPlayback(lotusState, { dtSec: 0.016, requestedClip: 'idle_relaxed_01', ...lotusBank })
      stepRig2dPlayback(lotusState, { dtSec: 0.016, requestedClip: 'rest', ...lotusBank })
      stepRig2dPlayback(lotusState, { dtSec: 0.75, requestedClip: 'rest', ...lotusBank })
      const settled = stepRig2dPlayback(lotusState, { dtSec: 0.016, requestedClip: 'rest', ...lotusBank })
      expect(settled.clipName).toBe('rest')
      const exitStart = stepRig2dPlayback(lotusState, { dtSec: 0.016, requestedClip: targetClip, inCombat: false, ...lotusBank })
      expect(exitStart.clipName, `Expected ${targetClip} to queue rest_exit`).toBe('rest_exit')
      expect(exitStart.transitionActive).toBe(true)
      stepRig2dPlayback(lotusState, { dtSec: 0.95, requestedClip: targetClip, inCombat: false, ...lotusBank })
      const finished = stepRig2dPlayback(lotusState, { dtSec: 0.016, requestedClip: targetClip, inCombat: false, ...lotusBank })
      expect(finished.clipName).toBe(targetClip)
    }

    const combatInterruptState = createRig2dPlaybackState()
    stepRig2dPlayback(combatInterruptState, { dtSec: 0.016, requestedClip: 'idle_relaxed_01', ...lotusBank })
    stepRig2dPlayback(combatInterruptState, { dtSec: 0.016, requestedClip: 'rest', ...lotusBank })
    stepRig2dPlayback(combatInterruptState, { dtSec: 0.75, requestedClip: 'rest', ...lotusBank })
    stepRig2dPlayback(combatInterruptState, { dtSec: 0.016, requestedClip: 'rest', ...lotusBank })
    const combatWalk = stepRig2dPlayback(combatInterruptState, { dtSec: 0.016, requestedClip: 'walk_relaxed', inCombat: true, ...lotusBank })
    expect(combatWalk.clipName).toBe('walk_relaxed')
    expect(combatWalk.transitionActive).toBeUndefined()
  })

  it('forwards Tier-2 crossfade params from Ws3dActorLayer into Ws3dRig2dPool.stepActor on pose transitions', () => {
    const assetCache = new Ws3dAssetCache()
    const fakeBundle = {
      manifest: { version: 1, resPx: 256, spanM: 3.4, camCenterY: 1.0, dirs: 8, actors: {}, slots: [] },
      def: { resPx: 256, spanM: 3.4, camCenterY: 1.0 },
      bank: {
        clips: new Map([
          ['idle', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_01', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_02', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_03', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_04', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_05', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_06', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_07', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['rest_enter', { durationMs: 700, frameCount: 7, loop: false, firstFrameIdx: 10 }],
          ['drill_noi_cong', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 17 }],
        ]),
      },
    }
    const storeSpy = vi
      .spyOn(Ws3dRig2dAssetStore.prototype, 'getActorSync')
      .mockImplementation(() => fakeBundle as never)
    const stepCalls: Array<{
      id: string
      activeAnimClip?: string | null
      blendFromClip?: string | null
      blendFromTimeSec?: number
      blendT?: number
    }> = []
    const poolSpy = vi.spyOn(Ws3dRig2dPool.prototype, 'stepActor').mockImplementation((input) => {
      if (input.id === 'hero') {
        stepCalls.push({
          id: input.id,
          activeAnimClip: input.activeAnimClip ?? undefined,
          blendFromClip: input.blendFromClip ?? undefined,
          blendFromTimeSec: input.blendFromTimeSec,
          blendT: input.blendT,
        })
      }
      return true
    })
    try {
      const layer = new Ws3dActorLayer(assetCache)
      const basePlayer = {
        id: 'hero',
        kind: 'player' as const,
        templateId: 'hero',
        displayName: 'Test',
        spritePackId: 'vo_mon_nam_ba026',
        x: 100,
        y: 100,
        pose: 'idle' as const,
        facing: 'south' as const,
        alive: true,
        hp: 100,
        maxHp: 100,
        mp: 100,
        maxMp: 100,
        ward: 0,
        earthArmor: 0,
        moveSpeedPxPerSec: 220,
        isMoving: false,
        isResting: false,
        isSelectedTarget: false,
        inCombat: false,
        hitFlashRemainingMs: 0,
        activeSeals: [],
      }
      layer.update(basePlayer, [], 0.016, 0, false, 0.016)
      layer.update({ ...basePlayer, pose: 'rest', isResting: true }, [], 0.032, 0, false, 0.016)
      expect(stepCalls).toHaveLength(2)
      expect(stepCalls[0]?.activeAnimClip).toBeTruthy()
      expect(stepCalls[1]?.blendFromClip).toBe(stepCalls[0]?.activeAnimClip)
      expect(stepCalls[1]?.blendT).toBeGreaterThan(0)
      expect(stepCalls[1]?.blendT).toBeLessThan(1)
      layer.dispose()
    } finally {
      storeSpy.mockRestore()
      poolSpy.mockRestore()
      assetCache.disposeAll()
    }
  })

  it('keeps Ws3dActorLayer hero clip & blendFromClip consistent on partial banks even when idle_relaxed_07 is absent', () => {
    const assetCache = new Ws3dAssetCache()
    const partialBundle = {
      manifest: { version: 1, resPx: 256, spanM: 3.4, camCenterY: 1.0, dirs: 8, actors: {}, slots: [] },
      def: { resPx: 256, spanM: 3.4, camCenterY: 1.0 },
      bank: {
        clips: new Map([
          ['idle', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['idle_relaxed_01', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
          ['rest_enter', { durationMs: 700, frameCount: 7, loop: false, firstFrameIdx: 10 }],
          ['drill_noi_cong', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 17 }],
        ]),
      },
    }
    const storeSpy = vi
      .spyOn(Ws3dRig2dAssetStore.prototype, 'getActorSync')
      .mockImplementation(() => partialBundle as never)
    const randSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    const stepCalls: Array<{ activeAnimClip?: string | null; blendFromClip?: string | null }> = []
    const poolSpy = vi.spyOn(Ws3dRig2dPool.prototype, 'stepActor').mockImplementation((input) => {
      if (input.id === 'hero') {
        stepCalls.push({ activeAnimClip: input.activeAnimClip ?? undefined, blendFromClip: input.blendFromClip ?? undefined })
      }
      return true
    })
    try {
      const layer = new Ws3dActorLayer(assetCache)
      const basePlayer = {
        id: 'hero',
        kind: 'player' as const,
        templateId: 'hero',
        displayName: 'Test',
        spritePackId: 'vo_mon_nam_ba026',
        x: 100,
        y: 100,
        pose: 'idle' as const,
        facing: 'south' as const,
        alive: true,
        hp: 100,
        maxHp: 100,
        mp: 100,
        maxMp: 100,
        ward: 0,
        earthArmor: 0,
        moveSpeedPxPerSec: 220,
        isMoving: false,
        isResting: false,
        isSelectedTarget: false,
        inCombat: false,
        hitFlashRemainingMs: 0,
        activeSeals: [],
      }
      layer.update(basePlayer, [], 0.016, 0, false, 0.016)
      layer.update({ ...basePlayer, pose: 'rest', isResting: true }, [], 0.032, 0, false, 0.016)
      expect(stepCalls).toHaveLength(2)
      expect(stepCalls[0]?.activeAnimClip).toBe('idle')
      expect(stepCalls[1]?.blendFromClip).toBe('idle')

      // Low-HP injured idle (idle_relaxed_03 missing from partial bank) must stay consistent with blendFromClip.
      stepCalls.length = 0
      const freshLayerLowHp = new Ws3dActorLayer(assetCache)
      freshLayerLowHp.update({ ...basePlayer, hp: 20, maxHp: 100 }, [], 0.016, 0, false, 0.016)
      freshLayerLowHp.update({ ...basePlayer, hp: 20, maxHp: 100, pose: 'rest', isResting: true }, [], 0.032, 0, false, 0.016)
      expect(stepCalls).toHaveLength(2)
      expect(stepCalls[1]?.blendFromClip).toBe(stepCalls[0]?.activeAnimClip)
      freshLayerLowHp.dispose()

      // In-combat sword stance (combat_idle_sword missing from partial bank) must stay consistent with blendFromClip.
      stepCalls.length = 0
      const freshLayerCombat = new Ws3dActorLayer(assetCache)
      freshLayerCombat.update({ ...basePlayer, inCombat: true, equippedWeaponType: 'sword' }, [], 0.016, 0, false, 0.016)
      freshLayerCombat.update({ ...basePlayer, inCombat: true, equippedWeaponType: 'sword', pose: 'rest', isResting: true }, [], 0.032, 0, false, 0.016)
      expect(stepCalls).toHaveLength(2)
      expect(stepCalls[1]?.blendFromClip).toBe(stepCalls[0]?.activeAnimClip)
      freshLayerCombat.dispose()

      // Missing walk_relaxed and skill_* on partial bank must resolve consistently with blendFromClip.
      const combatPartialBundle = {
        ...partialBundle,
        bank: {
          clips: new Map([
            ['idle', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
            ['attack', { durationMs: 600, frameCount: 6, loop: false, firstFrameIdx: 10 }],
            ['rest_enter', { durationMs: 700, frameCount: 7, loop: false, firstFrameIdx: 16 }],
            ['drill_noi_cong', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 23 }],
          ]),
        },
      }
      storeSpy.mockImplementation(() => combatPartialBundle as never)
      stepCalls.length = 0
      const freshLayerSkill = new Ws3dActorLayer(assetCache)
      freshLayerSkill.update({ ...basePlayer, pose: 'walk', isMoving: true }, [], 0.016, 0, false, 0.016)
      freshLayerSkill.update({ ...basePlayer, activeAnimClip: 'skill_tl_la_han', activeAnimSeq: 1 }, [], 0.032, 0, false, 0.016)
      freshLayerSkill.update({ ...basePlayer, activeAnimClip: undefined, activeAnimSeq: 1 }, [], 0.048, 0, false, 0.016)
      expect(stepCalls).toHaveLength(3)
      expect(stepCalls[0]?.activeAnimClip).toBe('idle')
      expect(stepCalls[1]?.blendFromClip).toBe('idle')
      expect(stepCalls[1]?.activeAnimClip).toBe('attack')
      expect(stepCalls[2]?.blendFromClip).toBe('attack')
      freshLayerSkill.dispose()

      // Partial bank lacking 'idle' completely must still resolve to an existing clip and preserve Tier-2 crossfade.
      const noIdleBundle = {
        ...partialBundle,
        bank: {
          clips: new Map([
            ['idle_relaxed_01', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 0 }],
            ['rest_enter', { durationMs: 700, frameCount: 7, loop: false, firstFrameIdx: 10 }],
            ['drill_noi_cong', { durationMs: 1000, frameCount: 10, loop: true, firstFrameIdx: 17 }],
          ]),
        },
      }
      storeSpy.mockImplementation(() => noIdleBundle as never)
      stepCalls.length = 0
      const freshLayerNoIdle = new Ws3dActorLayer(assetCache)
      freshLayerNoIdle.update(basePlayer, [], 0.016, 0, false, 0.016)
      freshLayerNoIdle.update({ ...basePlayer, pose: 'rest', isResting: true }, [], 0.032, 0, false, 0.016)
      expect(stepCalls).toHaveLength(2)
      expect(stepCalls[0]?.activeAnimClip).toBe('idle_relaxed_01')
      expect(stepCalls[1]?.blendFromClip).toBe('idle_relaxed_01')
      freshLayerNoIdle.dispose()

      layer.dispose()
    } finally {
      randSpy.mockRestore()
      storeSpy.mockRestore()
      poolSpy.mockRestore()
      assetCache.disposeAll()
    }
  })

  it('routes art_cong_tuong on hero_mortal_auth to art_y_thuat (never woodcut) while keeping legacy hammer+blade_blank loadout', () => {
    const basePlayer = {
      id: 'player',
      kind: 'player' as const,
      templateId: 'vo_mon_nam',
      spritePackId: HERO_MORTAL_AUTH_PACK_ID,
      displayName: 'Tho Ren',
      x: 100,
      y: 100,
      facing: 'east' as const,
      pose: 'idle' as const,
      hp: 300,
      maxHp: 300,
      mp: 100,
      maxMp: 100,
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
      equippedWeaponType: 'sword' as const,
      mountTier: 2,
    }

    const choreoRes = resolveHeroMortalSheetClip({
      player: basePlayer,
      poseKey: 'idle',
      heroIsMoving: false,
      lowHpInjured: false,
      choreoClipOverride: 'art_cong_tuong',
      fishingState: null,
      activeStationSpotId: 'art_cong_tuong',
      mountToggleEnabled: true,
      activeWeather: 'clear',
      nightFactor: 0,
    })
    expect(choreoRes.clipName).toBe('art_y_thuat')
    expect(choreoRes.clipName).not.toBe('art_cong_tuong')
    expect(choreoRes.clipName).not.toBe('woodcut')
    expect(choreoRes.isMounted).toBe(false)

    const triggeredRes = resolveHeroMortalSheetClip({
      player: basePlayer,
      poseKey: 'idle',
      heroIsMoving: false,
      lowHpInjured: false,
      choreoClipOverride: undefined,
      fishingState: null,
      activeStationSpotId: null,
      mountToggleEnabled: true,
      activeWeather: 'clear',
      nightFactor: 0,
      triggeredActionClip: 'art_cong_tuong',
    })
    expect(triggeredRes.clipName).toBe('art_y_thuat')

    const directPlayerClipRes = resolveHeroMortalSheetClip({
      player: { ...basePlayer, activeAnimClip: 'art_cong_tuong' },
      poseKey: 'idle',
      heroIsMoving: false,
      lowHpInjured: false,
      choreoClipOverride: undefined,
      fishingState: null,
      activeStationSpotId: 'art_cong_tuong',
      mountToggleEnabled: true,
      activeWeather: 'clear',
      nightFactor: 0,
    })
    expect(directPlayerClipRes.clipName).toBe('art_y_thuat')

    const woodcutRes = resolveHeroMortalSheetClip({
      player: basePlayer,
      poseKey: 'idle',
      heroIsMoving: false,
      lowHpInjured: false,
      choreoClipOverride: undefined,
      fishingState: null,
      activeStationSpotId: null,
      mountToggleEnabled: true,
      activeWeather: 'clear',
      nightFactor: 0,
      triggeredActionClip: 'woodcut',
    })
    expect(woodcutRes.clipName).toBe('woodcut')

    const legacyLoadout = resolveHeroRig2dLoadout({
      packId: 'vo_mon_nam_ba026',
      pose: 'idle',
      equippedWeaponType: 'sword',
      activeAnimClip: 'art_cong_tuong',
    })
    expect(legacyLoadout.rightWeaponId).toBe('wp_hammer')
    expect(legacyLoadout.leftWeaponId).toBe('wp_blade_blank')
  })
})
