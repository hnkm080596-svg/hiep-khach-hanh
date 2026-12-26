import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { Ws3dHeroDissolveController } from '@/game/ws3d/ws3dPlayerDissolve'
import { collectNearbyZonePackIds, createWeightedZoneLoadTracker } from '@/game/ws3d/ws3dZoneLoadProgress'
import {
  BUTTERFLY_DREAM_CLOSE_MS, BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS, BUTTERFLY_DREAM_H,
  BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS, BUTTERFLY_DREAM_MIN_HOLD_MS, BUTTERFLY_DREAM_OPEN_MS,
  BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS, BUTTERFLY_DREAM_REFORM_PROGRESS, BUTTERFLY_DREAM_W, computeButterflyDreamAudioOpenness,
  evaluateButterflyDreamGpuSweep, isButterflyDreamOpaqueBlackBackdrop, renderButterflyDreamFrame,
  type CapturedTransitionScene,
} from './butterflyDreamTransition'

function createSyntheticScene(heroNx = 0.5, heroNy = 0.54): CapturedTransitionScene {
  const w = BUTTERFLY_DREAM_W, h = BUTTERFLY_DREAM_H
  const bg = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      bg[idx] = 216; bg[idx + 1] = 118 + ((x * 7 + y * 5) % 70); bg[idx + 2] = 48; bg[idx + 3] = 255
    }
  }
  return { width: w, height: h, bgRgba: bg, heroNx, heroNy }
}

describe('butterflyDreamTransition 2-pass WebGL circular sweep behind hero + peaceful dissolve', () => {
  it('dissolves hero into butterfly FIRST (0..36%) with zero jitter, then sweeps circular iris to 0 while butterfly keeps flying', () => {
    expect(BUTTERFLY_DREAM_CLOSE_MS).toBe(3200)
    expect(BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS).toBe(0)
    expect(BUTTERFLY_DREAM_MIN_HOLD_MS).toBeGreaterThanOrEqual(2200)
    expect(BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS).toBeGreaterThanOrEqual(300)
    expect(BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS).toBeGreaterThanOrEqual(500)

    const sDuringPeel = evaluateButterflyDreamGpuSweep({ phase: 'closing', progress01: 0.30, timeSec: 0.9, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    const sMidSweep = evaluateButterflyDreamGpuSweep({ phase: 'closing', progress01: 0.65, timeSec: 2.0, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    const sZero = evaluateButterflyDreamGpuSweep({ phase: 'closing', progress01: 0.99, timeSec: 3.15, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    expect(sDuringPeel.irisNorm01).toBe(1)
    expect(sDuringPeel.blackFade01).toBe(0)
    expect(sMidSweep.irisNorm01).toBeGreaterThan(0.1)
    expect(sMidSweep.irisNorm01).toBeLessThan(0.9)
    expect(sZero.irisNorm01).toBe(0)
    expect(sZero.blackFade01).toBe(1)

    const ctrl = new Ws3dHeroDissolveController()
    ctrl.playPeacefulDisintegrate()
    for (let ms = 0; ms <= 1250; ms += 25) {
      const frame = ctrl.getCurrentFrame()
      expect(frame.jitterPx).toBe(0)
      ctrl.step(0.025)
    }
    expect(ctrl.isHidden()).toBe(true)
  })

  it('wanders a SMALL delicate butterfly (<= 36px on 960px canvas) across a 100% opaque pitch-black void', () => {
    const w = BUTTERFLY_DREAM_W, h = BUTTERFLY_DREAM_H
    const out = new Uint8ClampedArray(w * h * 4)
    expect(isButterflyDreamOpaqueBlackBackdrop('covered', 0.5)).toBe(true)
    expect(isButterflyDreamOpaqueBlackBackdrop('closing', 0.5)).toBe(false)
    const sample = (t: number) => {
      renderButterflyDreamFrame({ out, phase: 'covered', progress01: 0.5, timeSec: t, sourceScene: null, destScene: null })
      let black = 0, lit = 0, sx = 0, sy = 0, minX = w, maxX = 0
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const idx = (y * w + x) * 4
          if (out[idx + 3] !== 255) throw new Error('Non-opaque pixel during covered')
          const lum = out[idx]! + out[idx + 1]! + out[idx + 2]!
          if (lum === 0) black += 1
          else if (lum > 140) { lit += 1; sx += x; sy += y; if (x < minX) minX = x; if (x > maxX) maxX = x }
        }
      }
      expect(black / (w * h)).toBeGreaterThan(0.992)
      expect(lit).toBeGreaterThan(18)
      expect(maxX - minX).toBeLessThanOrEqual(36)
      return { cx: sx / lit, cy: sy / lit }
    }
    const p1 = sample(1.0), p2 = sample(2.5), p3 = sample(4.1)
    expect(Math.max(Math.hypot(p2.cx - p1.cx, p2.cy - p1.cy), Math.hypot(p3.cx - p1.cx, p3.cy - p1.cy))).toBeGreaterThan(36)
  })

  it('sweeps scenery open completely (dark->bright + color) while butterfly flies, THEN scatters butterfly into reforming hero at 53%', () => {
    expect(BUTTERFLY_DREAM_OPEN_MS).toBe(3500)
    expect(BUTTERFLY_DREAM_REFORM_PROGRESS).toBeCloseTo(0.53, 2)
    const startOpen = evaluateButterflyDreamGpuSweep({ phase: 'opening', progress01: 0.0, timeSec: 3.0, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    const midOpen = evaluateButterflyDreamGpuSweep({ phase: 'opening', progress01: 0.24, timeSec: 3.8, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    const openDone = evaluateButterflyDreamGpuSweep({ phase: 'opening', progress01: 0.54, timeSec: 4.9, srcNx: 0.5, srcNy: 0.5, dstNx: 0.5, dstNy: 0.5 })!
    expect(startOpen.irisNorm01).toBe(0); expect(startOpen.blackFade01).toBe(1)
    expect(midOpen.irisNorm01).toBeGreaterThan(0.2); expect(midOpen.irisNorm01).toBeLessThan(0.75)
    expect(midOpen.blackFade01).toBeGreaterThan(0.15); expect(midOpen.blackFade01).toBeLessThan(0.85)
    expect(openDone.irisNorm01).toBe(1); expect(openDone.blackFade01).toBe(0)

    expect(computeButterflyDreamAudioOpenness('closing', 0.30)).toBe(1)
    expect(computeButterflyDreamAudioOpenness('closing', 0.95)).toBe(0)
    expect(computeButterflyDreamAudioOpenness('opening', 0.02)).toBe(0)
    expect(computeButterflyDreamAudioOpenness('opening', 0.54)).toBe(1)

    const w = BUTTERFLY_DREAM_W, h = BUTTERFLY_DREAM_H
    const out = new Uint8ClampedArray(w * h * 4)
    const dest = createSyntheticScene(0.5, 0.5)
    renderButterflyDreamFrame({ out, phase: 'opening', progress01: 0.24, timeSec: 3.8, sourceScene: null, destScene: dest })
    const cornerIdx = (16 * w + 20) * 4
    expect(out[cornerIdx]!).toBeGreaterThan(20)
    expect(out[cornerIdx]).toBe(out[cornerIdx + 1])
  })

  it('tracks real asset-counted boot progress monotonically from 0.16 to 1.0 without stuck 0.38 jumps', () => {
    let listener: ((completed: number, total: number) => void) | null = null
    const mockCache = {
      setLoadActivityListener: (fn: ((completed: number, total: number) => void) | null) => {
        listener = fn
      },
    } as unknown as import('@/game/ws3d/ws3dAssets').Ws3dAssetCache
    const events: Array<{ p: number; stage: string }> = []
    const tracker = createWeightedZoneLoadTracker(mockCache, true, (p, stage) => events.push({ p, stage }))
    tracker.beginTerrainStage()
    for (let i = 1; i <= 6; i += 1) listener!(i, 6)
    tracker.beginActorsStage(); tracker.reportActorUnit(1, 2); tracker.reportActorUnit(2, 2)
    tracker.beginShadersStage(); tracker.finishReady(); tracker.detach()
    expect(events[0]!.p).toBeCloseTo(0.16, 2)
    expect(events.some((e) => e.p > 0.39 && e.p < 0.67)).toBe(true)
    expect(events[events.length - 1]!.p).toBe(1)
    for (let i = 1; i < events.length; i += 1) expect(events[i]!.p).toBeGreaterThanOrEqual(events[i - 1]!.p)
    expect(collectNearbyZonePackIds(STARTER_ZONE_DEF, STARTER_ZONE_DEF.safeSpawn, []).length).toBeGreaterThan(0)
  })
})
