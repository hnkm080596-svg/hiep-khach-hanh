// Unit tests for Slice B Boss scale presence, attack_2/attack_3 Rig2D sheet playback,
// 4-boss missing-'die' 0.55s HD-2D dissolve fallback, and Vietnamese world nameplates.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { paintEnemyHud, resolveEnemyTierBadge } from './ws3dActorCanvas'
import { createActorBinding, createActorSharedAssets, disposeActorBinding, disposeActorSharedAssets } from './ws3dActorUi'
import {
  BOSS_DEFEAT_DISSOLVE_DURATION_SEC,
  BOSS_PACKS_MISSING_DIE_CLIP,
  DORMANT_BOSS_PACK_ID,
  evaluateBossMissingDieDissolve,
  isBossMissingDieClip,
  resolveBossVisualScale,
  Ws3dBossDissolveTracker,
} from './ws3dBossVisualsHelper'
import type { Rig2dLoadedSheetBundle, Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'

function makeBossActor(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'boss_test_1',
    kind: 'enemy',
    templateId: 'boss_tu_bao_trang_chu',
    spritePackId: 'boss_tu_bao_trang_chu',
    displayName: 'Tụ Bảo Trang Chủ',
    x: 500,
    y: 420,
    facing: 'west',
    pose: 'idle',
    hp: 3000,
    maxHp: 4000,
    mp: 300,
    maxMp: 300,
    ward: 0,
    earthArmor: 0,
    alive: true,
    isResting: false,
    isMoving: false,
    moveSpeedPxPerSec: 0,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    tier: 'boss',
    element: 'metal',
    activeSeals: [{ element: 'fire', stacks: 3, remainingSec: 5 }],
    ...overrides,
  }
}

function makeFakeSheetBundle(packId: string, clipNames: readonly string[], heightM = 1.6): Rig2dLoadedSheetBundle {
  const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
  tex.needsUpdate = true
  const clips = new Map<string, { readonly name: string; readonly firstFrameIdx: number; readonly frameCount: number; readonly durationMs: number; readonly fps: number; readonly loop: boolean }>()
  const frames3d: Array<[[number, number, number], [number, number, number], [number, number, number], [number, number, number]]> = []
  const framesDir: Array<[number, number, number, number, number, number, number, number, number]> = []
  let cursor = 0
  for (const name of clipNames) {
    clips.set(name, { name, firstFrameIdx: cursor, frameCount: 4, durationMs: 400, fps: 10, loop: name === 'idle' })
    for (let f = 0; f < 4; f += 1) {
      frames3d.push([[0, 0, 0], [0, 800, 0], [0, 800, 0], [0, 1000, 0]])
      for (let d = 0; d < 8; d += 1) {
        framesDir.push([0, 0, 0, 0.25, 0.25, 1.4, heightM, 0.5, 0.0])
      }
      cursor += 1
    }
  }
  return {
    manifest: {} as unknown as Rig2dLoadedSheetBundle['manifest'],
    def: {
      id: packId,
      heightM,
      resPx: 128,
      spanM: 2.5,
      camCenterY: heightM * 0.5,
      camElevDeg: 20.6,
      dirs: ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'],
      clips: [...clips.values()].map((c) => ({
        name: c.name, firstFrame: c.firstFrameIdx, frameCount: c.frameCount, durationMs: c.durationMs, loop: c.loop,
      })),
      frames3d,
      framesDir,
    } as unknown as Rig2dLoadedSheetBundle['def'],
    clips,
    textures: [tex],
  }
}

describe('Boss Scale Presence, Missing-Die Dissolve & attack_2/attack_3 Playback', () => {
  it('boosts humanoid bosses under 2.0m to 2.12m-2.22m without shrinking >=2.0m beasts or touching dormant boss', () => {
    const humanoidHeights: readonly [string, number][] = [
      ['boss_huyet_cot_ma_quan', 1.55],
      ['boss_vo_lam_loi_chu', 1.55],
      ['boss_xich_thiet_lo_chu', 1.55],
      ['boss_tu_bao_trang_chu', 1.5956],
      ['boss_gold_water', 1.5956],
      ['boss_gold_metal', 1.6412],
      ['boss_gold_fire', 1.7324],
      ['boss_tam_ma_tong_su', 1.7324],
      ['boss_ho_kinh_kim_cang', 1.8235],
      ['boss_van_doc_duoc_vuong', 1.8235],
      ['boss_gold_wood', 1.8691],
      ['boss_gold_earth', 1.9603],
    ]
    for (const [packId, rawH] of humanoidHeights) {
      const scale = resolveBossVisualScale(packId, 'boss', rawH)
      const effectiveH = rawH * scale
      expect(scale, packId).toBeGreaterThan(1.0)
      expect(effectiveH, packId).toBeGreaterThanOrEqual(2.05)
      expect(effectiveH, packId).toBeLessThanOrEqual(2.26)
    }

    // Never shrink >= 2.0m beasts (boss_tu_tuong_co_ton 2.3706m) or touch dormant boss_cu_mang_yeu_vuong.
    expect(resolveBossVisualScale('boss_tu_tuong_co_ton', 'boss', 2.3706)).toBe(1)
    expect(resolveBossVisualScale(DORMANT_BOSS_PACK_ID, 'boss', 5.5618)).toBe(1)
    expect(resolveBossVisualScale('boss_huyet_cot_ma_quan', 'normal', 1.55)).toBe(1)
  })

  it('detects all 4 missing-die bosses and executes 0.55s hit-flash + pixel alpha dissolve cleanly', () => {
    for (const id of ['boss_gold_metal', 'boss_gold_earth', 'boss_tu_bao_trang_chu', 'boss_van_doc_duoc_vuong']) {
      expect(BOSS_PACKS_MISSING_DIE_CLIP.has(id)).toBe(true)
      expect(isBossMissingDieClip(id, 'boss', null)).toBe(true)
    }
    expect(isBossMissingDieClip('boss_huyet_cot_ma_quan', 'boss', true)).toBe(false)
    expect(isBossMissingDieClip('boss_custom_test', 'boss', false)).toBe(true)
    expect(isBossMissingDieClip(DORMANT_BOSS_PACK_ID, 'boss', false)).toBe(false)

    // Verify phase 0 flash (cutV >= 1.0 full sprite visible) -> phase 1 top-down peel (cutV descending) -> hidden at >= 0.55s.
    const t0 = evaluateBossMissingDieDissolve(0.02)
    expect(t0.hitFlashRemainingMs).toBeGreaterThan(80)
    expect(t0.dissolve.active).toBe(true)
    expect(t0.dissolve.cutV).toBeGreaterThanOrEqual(1.0)
    expect(t0.dissolve.hidden).toBe(false)
    expect(t0.finished).toBe(false)

    const tMid = evaluateBossMissingDieDissolve(0.33)
    expect(tMid.dissolve.cutV).toBeGreaterThan(0.25)
    expect(tMid.dissolve.cutV).toBeLessThan(0.75)
    expect(tMid.opacity).toBeLessThan(0.85)
    expect(tMid.finished).toBe(false)

    const tDone = evaluateBossMissingDieDissolve(BOSS_DEFEAT_DISSOLVE_DURATION_SEC)
    expect(tDone.dissolve.cutV).toBeLessThanOrEqual(0)
    expect(tDone.dissolve.hidden).toBe(true)
    expect(tDone.opacity).toBe(0)
    expect(tDone.finished).toBe(true)

    // Verify vanished-on-death tracker holds missing-die boss cleanly across frames.
    const tracker = new Ws3dBossDissolveTracker()
    const boss = makeBossActor({ id: 'b_vanish', spritePackId: 'boss_tu_bao_trang_chu' })
    tracker.trackAliveEnemy(boss, 'boss_tu_bao_trang_chu', 1.33, true)
    const rec = tracker.tryBeginVanishedBossDissolve('b_vanish')
    expect(rec).not.toBeNull()
    expect(tracker.advanceVanishedRecord(rec!, 0.25).finished).toBe(false)
    expect(tracker.advanceVanishedRecord(rec!, 0.35).finished).toBe(true)
    tracker.remove('b_vanish')
    expect(tracker.getActiveCount()).toBe(0)
  })

  it('plays attack_2 and attack_3 clips verbatim and scales sheet quad around grounded foot pivot', () => {
    const bundle = makeFakeSheetBundle('boss_huyet_cot_ma_quan', ['idle', 'attack', 'attack_2', 'attack_3', 'die'], 1.55)
    const fakeStore = {
      getSheetSync: (id: string) => (id === 'boss_huyet_cot_ma_quan' ? bundle : null),
    } as unknown as Ws3dRig2dAssetStore
    const renderer = new Ws3dRig2dSheetRenderer(fakeStore)
    const shadowTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 128]), 1, 1, THREE.RGBAFormat)
    const shared = createActorSharedAssets(shadowTex)
    const binding = createActorBinding('boss_a2', shared, null, 2.75)

    const ok2 = renderer.stepActor({
      id: 'boss_a2', packId: 'boss_huyet_cot_ma_quan', binding, pose: 'attack', facing: 'west',
      camYawRad: 0, dtSec: 0.05, visible: true, activeAnimClip: 'attack_2', activeAnimSeq: 1, visualScale: 1.42,
    })
    expect(ok2).toBe(true)
    expect(renderer.getSlotDiagnostic('boss_a2')?.clipName).toBe('attack_2')

    // Confirm quad height scales by 1.42x while keeping foot pivot y0 === 0.
    const slotMesh = binding.group.children.find((c) => c.name === 'Rig2dSheetGroup_boss_a2')?.children[0] as THREE.Mesh
    const pos = slotMesh.geometry.getAttribute('position') as THREE.BufferAttribute
    expect(pos.getY(0)).toBeCloseTo(0, 4)
    expect(pos.getY(2)).toBeCloseTo(1.55 * 1.42, 3)

    const ok3 = renderer.stepActor({
      id: 'boss_a2', packId: 'boss_huyet_cot_ma_quan', binding, pose: 'attack', facing: 'west',
      camYawRad: 0, dtSec: 0.05, visible: true, activeAnimClip: 'attack_3', activeAnimSeq: 2, visualScale: 1.42,
    })
    expect(ok3).toBe(true)
    expect(renderer.getSlotDiagnostic('boss_a2')?.clipName).toBe('attack_3')

    renderer.dispose()
    disposeActorBinding(binding)
    disposeActorSharedAssets(shared)
    shadowTex.dispose()
  })

  it('paints Vietnamese [Thủ Lĩnh]/[Đầu Mục]/[Tinh Anh] nameplates and strips dead Wu Xing activeSeals', () => {
    expect(resolveEnemyTierBadge('boss')).toBe('[Thủ Lĩnh] ')
    expect(resolveEnemyTierBadge('leader')).toBe('[Đầu Mục] ')
    expect(resolveEnemyTierBadge('elite')).toBe('[Tinh Anh] ')
    expect(resolveEnemyTierBadge('normal')).toBe('')

    const drawnTexts: string[] = []
    const fakeCtx = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      strokeText: vi.fn((text: string) => drawnTexts.push(text)),
      fillText: vi.fn(),
      font: '',
      textAlign: '',
      textBaseline: '',
      lineWidth: 0,
      strokeStyle: '',
      fillStyle: '',
    }
    const fakeCanvas = { width: 256, height: 72, getContext: () => fakeCtx } as unknown as HTMLCanvasElement
    const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)

    paintEnemyHud(fakeCanvas, tex, makeBossActor({ displayName: 'Kim Mao Sư Vương', activeSeals: [{ element: 'fire', stacks: 3, remainingSec: 5 }] }))
    expect(drawnTexts).toEqual(['[Thủ Lĩnh] Kim Mao Sư Vương'])
    expect(drawnTexts.join(' ')).not.toContain('Hoa')
    expect(drawnTexts.join(' ')).not.toContain('[BOSS]')

    // Verify Break Gauge & Ward bars render cleanly when present on boss nameplate.
    fakeCtx.fillRect.mockClear()
    paintEnemyHud(fakeCanvas, tex, makeBossActor({ ward: 250, breakGauge: 80, maxBreakGauge: 200 }))
    expect(fakeCtx.fillRect.mock.calls.length).toBeGreaterThanOrEqual(5)
    tex.dispose()
  })
})
