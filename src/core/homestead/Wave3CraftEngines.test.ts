// Deterministic unit & integration tests for Wave 3 craft minigame engines, grade policy, and x1/x3/x5 batching.
import { afterMinigame } from '../../../tests/fixtures/settlement'
import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from './SixArtsHomesteadModule'
import type { SixArtsHomesteadState } from './HomesteadSystem'
import {
  computeCraftGradeExpMultiplier,
  normalizeCraftBatchSize,
  normalizeCraftMinigameGrade,
  resolveConsumableBatchOutputQty,
} from './CraftMinigameGradePolicy'
import {
  computeCongTuongForgeGrade,
  createCongTuongForgeSession,
  FORGE_QUENCH_TIMEOUT_MS,
  FORGE_STRIKE_COUNT,
  FORGE_STRIKE_TIMEOUT_MS,
} from './CongTuongForgeEngine'
import {
  computeLoDanQualityGrade,
  createLoDanAlchemySession,
  LO_DAN_DURATION_MS,
  LO_DAN_EXTREME_FAIL_MS,
  LO_DAN_HERB_WINDOWS,
  LO_DAN_PHASES,
} from './LoDanAlchemyEngine'
import {
  computeDocThatGrade,
  createDocThatDistillSession,
  DOC_THAT_DURATION_MS,
  DOC_THAT_MAX_BACKLASH,
  DOC_THAT_MAX_PURIFY_CHARGE,
} from './DocThatDistillEngine'
import {
  computeTuuPhuongGrade,
  createTuuPhuongDistillSession,
  TUU_PHUONG_DISTILL_MS,
  TUU_PHUONG_SEAL_MS,
} from './TuuPhuongDistillEngine'

function advanceForgeUntilCenter(step: (dt: number) => { readonly indicator01: number }): void {
  for (let i = 0; i < 60; i += 1) {
    const snap = step(40)
    if (snap.indicator01 >= 0.41 && snap.indicator01 <= 0.59) return
  }
}

describe('Wave 3 Craft Minigame Engines, Batching & Grade Policy', () => {
  it('computes 3-tier EXP multipliers and x1/x3/x5 batch outputs deterministically', () => {
    expect(normalizeCraftMinigameGrade('perfect')).toBe('perfect')
    expect(normalizeCraftMinigameGrade('good')).toBe('good')
    expect(normalizeCraftMinigameGrade('unknown')).toBe('pass')

    expect(normalizeCraftBatchSize(3)).toBe(3)
    expect(normalizeCraftBatchSize(5)).toBe(5)
    expect(normalizeCraftBatchSize(9)).toBe(1)

    expect(computeCraftGradeExpMultiplier('pass')).toBe(1)
    expect(computeCraftGradeExpMultiplier('good')).toBe(1.25)
    expect(computeCraftGradeExpMultiplier('perfect')).toBe(1.5)

    expect(
      resolveConsumableBatchOutputQty({ baseOutputQty: 2, batchCount: 3, grade: 'pass', rng: () => 0.1 }),
    ).toEqual({ totalQty: 6, bonusQty: 0 })

    expect(
      resolveConsumableBatchOutputQty({ baseOutputQty: 2, batchCount: 3, grade: 'good', rng: () => 0.1 }),
    ).toEqual({ totalQty: 12, bonusQty: 6 })

    expect(
      resolveConsumableBatchOutputQty({ baseOutputQty: 2, batchCount: 5, grade: 'perfect', rng: () => 0.1 }),
    ).toEqual({ totalQty: 20, bonusQty: 10 })
  })

  it('CongTuongForgeEngine scores 5 hammer blows + 1 quench into perfect win, fail on cold timeouts, and cancel with null grade', () => {
    expect(computeCongTuongForgeGrade(600)).toBe('perfect')
    expect(computeCongTuongForgeGrade(450)).toBe('good')
    expect(computeCongTuongForgeGrade(250)).toBe('pass')

    const s = createCongTuongForgeSession({ random: () => 0.25 })
    for (let i = 0; i < FORGE_STRIKE_COUNT; i += 1) {
      advanceForgeUntilCenter((dt) => s.step(dt))
      expect(s.strike().ok).toBe(true)
    }
    expect(s.getSnapshot().phase).toBe('quenching')
    advanceForgeUntilCenter((dt) => s.step(dt))
    expect(s.quench().ok).toBe(true)
    const outcome = s.toOutcome()
    expect(outcome?.status).toBe('won')
    expect(outcome?.grade).toBe('perfect')

    const timedOut = createCongTuongForgeSession()
    for (let i = 0; i < FORGE_STRIKE_COUNT; i += 1) timedOut.step(FORGE_STRIKE_TIMEOUT_MS + 10)
    timedOut.step(FORGE_QUENCH_TIMEOUT_MS + 10)
    expect(timedOut.toOutcome()).toMatchObject({ status: 'failed', grade: null })

    const cancelled = createCongTuongForgeSession()
    expect(cancelled.cancel()).toMatchObject({ status: 'cancelled', grade: null })
  })

  it('LoDanAlchemyEngine rewards steady band + timed herb drops and fails cleanly on extreme heat', () => {
    expect(computeLoDanQualityGrade(90)).toBe('perfect')
    expect(computeLoDanQualityGrade(70)).toBe('good')
    expect(computeLoDanQualityGrade(45)).toBe('pass')

    const s = createLoDanAlchemySession()
    const [w1Start, w1End] = LO_DAN_HERB_WINDOWS[0]!
    const [w2Start, w2End] = LO_DAN_HERB_WINDOWS[1]!
    const w1Center = Math.round((w1Start + w1End) / 2)
    const w2Center = Math.round((w2Start + w2End) / 2)

    for (let ms = 0; ms < LO_DAN_DURATION_MS; ms += 500) {
      s.step(500)
      const snap = s.getSnapshot()
      const targetMid = (snap.optimalMin + snap.optimalMax) / 2
      if (snap.heat < targetMid - 4) s.stokeBellows()
      else if (snap.heat > snap.optimalMax - 2) s.ventSteam()
      if (Math.abs(snap.elapsedMs - w1Center) <= 300 || Math.abs(snap.elapsedMs - w2Center) <= 300) {
        s.dropHerb()
      }
    }
    const won = s.toOutcome()
    expect(won?.status).toBe('won')
    expect(won?.grade).toBe('perfect')
    expect(won?.herbDropsCompleted).toBe(2)

    const burned = createLoDanAlchemySession()
    burned.setStoking(true)
    for (let i = 0; i < 6; i += 1) burned.stokeBellows()
    burned.step(LO_DAN_EXTREME_FAIL_MS + 50)
    expect(burned.toOutcome()).toMatchObject({ status: 'failed', grade: null })

    expect(createLoDanAlchemySession().cancel()).toMatchObject({ status: 'cancelled', grade: null })
  })

  it('LoDanAlchemyEngine transitions 3 thermal phases with 0.6s smooth easing and emits lastDropFeedback', () => {
    expect(LO_DAN_PHASES).toHaveLength(3)
    const s = createLoDanAlchemySession()
    const stepWarm = (totalMs: number) => {
      for (let left = totalMs; left > 0; left -= 500) {
        s.step(Math.min(500, left))
        if (s.getSnapshot().heat < 52) s.stokeBellows()
      }
    }
    expect(s.getSnapshot().phaseIndex).toBe(0)
    expect(s.getSnapshot().optimalMin).toBe(35)
    expect(s.getSnapshot().optimalMax).toBe(60)
    expect(s.getSnapshot().lastDropFeedback).toBeUndefined()

    const outside = s.dropHerb()
    expect(outside).toEqual({ ok: true, timing: 'outside' })
    expect(s.getSnapshot().lastDropFeedback).toEqual({ windowIndex: -1, timing: 'outside', seq: 1 })

    stepWarm(4_500)
    expect(s.getSnapshot().phaseIndex).toBe(1)
    expect(s.getSnapshot().optimalMin).toBe(35)
    s.step(300)
    expect(s.getSnapshot().optimalMin).toBe(45)
    expect(s.getSnapshot().optimalMax).toBe(70)
    s.step(300)
    expect(s.getSnapshot().optimalMin).toBe(55)
    expect(s.getSnapshot().optimalMax).toBe(80)

    s.step(500)
    const win1 = s.dropHerb()
    expect(win1).toEqual({ ok: true, timing: 'exact' })
    expect(s.getSnapshot().lastDropFeedback).toEqual({ windowIndex: 0, timing: 'exact', seq: 2 })

    stepWarm(4_200)
    expect(s.getSnapshot().phaseIndex).toBe(2)
    s.step(300)
    expect(s.getSnapshot().optimalMin).toBe(47.5)
    expect(s.getSnapshot().optimalMax).toBe(71)
    s.step(300)
    expect(s.getSnapshot().optimalMin).toBe(40)
    expect(s.getSnapshot().optimalMax).toBe(62)
  })

  it('LoDanAlchemyEngine integrates smooth frame-rate-independent thermal velocity across stoking, venting, dual-hold, and rail clamps', () => {
    const coarse = createLoDanAlchemySession()
    const fine = createLoDanAlchemySession()

    coarse.setStoking(true)
    fine.setStoking(true)
    coarse.step(600)
    for (let i = 0; i < 30; i += 1) fine.step(20)

    const cSnap = coarse.getSnapshot()
    const fSnap = fine.getSnapshot()
    expect(cSnap.isStoking).toBe(true)
    expect(cSnap.isVenting).toBe(false)
    expect(cSnap.heatExact).toBeGreaterThan(55)
    expect(cSnap.heatExact).toBeCloseTo(fSnap.heatExact, 1)
    expect(cSnap.heat).toBe(Math.round(cSnap.heatExact * 10) / 10)

    // Venting-only cools faster (-30/s net) while dual-hold damps velocity smoothly toward 0/s.
    coarse.setVenting(true)
    expect(coarse.getSnapshot().isVenting).toBe(true)
    const beforeDualHold = coarse.getSnapshot().heatExact
    coarse.step(500)
    const afterDualHold = coarse.getSnapshot().heatExact
    expect(Math.abs(afterDualHold - beforeDualHold)).toBeLessThan(2.5)

    coarse.setStoking(false)
    coarse.step(2_500)
    const bottomRail = coarse.getSnapshot()
    expect(bottomRail.heatExact).toBe(0)

    // Verify releasing all controls cools passively (-15/s) from mid heat and top rail clamps at 100.
    const coolSession = createLoDanAlchemySession()
    coolSession.step(1_000)
    expect(coolSession.getSnapshot().heatExact).toBeLessThan(40)
    expect(coolSession.getSnapshot().heatExact).toBeGreaterThan(33)

    const topSession = createLoDanAlchemySession()
    topSession.setStoking(true)
    topSession.step(4_000)
    expect(topSession.getSnapshot().heatExact).toBe(100)

    // Reaching terminal status clears active hold flags cleanly.
    topSession.step(LO_DAN_EXTREME_FAIL_MS + 50)
    expect(topSession.getSnapshot().status).toBe('failed')
    expect(topSession.getSnapshot().isStoking).toBe(false)
    expect(topSession.getSnapshot().isVenting).toBe(false)
  })

  it('DocThatDistillEngine collects essence/catalyst to perfect purity, fails at 4 miasma backlashes, and cancels cleanly', () => {
    expect(computeDocThatGrade(120, 0)).toBe('perfect')
    expect(computeDocThatGrade(85, 1)).toBe('good')
    expect(computeDocThatGrade(50, 2)).toBe('pass')

    const safeSession = createDocThatDistillSession({ random: () => 0.42 })
    for (let t = 0; t < DOC_THAT_DURATION_MS && safeSession.getSnapshot().status === 'playing'; t += 450) {
      safeSession.step(450)
      for (const slot of safeSession.getSnapshot().slots) {
        if (slot.kind === 'essence' || slot.kind === 'catalyst') {
          safeSession.tapSlot(slot.slotIndex)
        }
      }
    }
    const won = safeSession.toOutcome()
    expect(won?.status).toBe('won')
    expect(won?.grade).toBe('perfect')

    const trapSession = createDocThatDistillSession({ random: () => 0.1 })
    for (let t = 0; t < DOC_THAT_DURATION_MS && trapSession.getSnapshot().status === 'playing'; t += 900) {
      trapSession.step(900)
      for (const slot of trapSession.getSnapshot().slots) {
        if (slot.kind === 'miasma') trapSession.tapSlot(slot.slotIndex)
      }
    }
    expect(trapSession.getSnapshot().backlashCount).toBe(DOC_THAT_MAX_BACKLASH)
    expect(trapSession.toOutcome()).toMatchObject({ status: 'failed', grade: null })

    expect(createDocThatDistillSession().cancel()).toMatchObject({ status: 'cancelled', grade: null })
  })

  it('DocThatDistillEngine scales combo multipliers up to 1.5x, charges Tran Doc to 4, and purifies miasma traps', () => {
    let rollVal = 0.62
    const s = createDocThatDistillSession({ random: () => rollVal })
    expect(s.triggerPurify()).toEqual({ ok: false, clearedCount: 0, purityGain: 0 })

    // Hit 1 (slot 0 essence): combo 0 -> +18, combo becomes 1, purifyCharge 1.
    expect(s.tapSlot(0)).toMatchObject({ ok: true, hitKind: 'essence', purityDelta: 18 })
    expect(s.getSnapshot().combo).toBe(1)
    expect(s.getSnapshot().comboMultiplier).toBe(1.125)
    expect(s.getSnapshot().purifyCharge).toBe(1)

    // Spawn 3 more essence/catalyst hits to reach combo 4 (1.5x) & purifyReady = true.
    for (let i = 0; i < 3; i += 1) {
      rollVal = i === 2 ? 0.35 : 0.62
      s.step(850)
      const targetSlot = s.getSnapshot().slots.find((sl) => sl.kind === 'essence' || sl.kind === 'catalyst')!
      s.tapSlot(targetSlot.slotIndex)
    }
    const readySnap = s.getSnapshot()
    expect(readySnap.combo).toBe(4)
    expect(readySnap.maxCombo).toBe(4)
    expect(readySnap.comboMultiplier).toBe(1.5)
    expect(readySnap.purifyCharge).toBe(DOC_THAT_MAX_PURIFY_CHARGE)
    expect(readySnap.purifyReady).toBe(true)

    // Spawn 2 miasma traps, hit 1st miasma (resets combo to 0, keeps purifyCharge 4), then triggerPurify to clear remaining miasma (+14).
    rollVal = 0.1
    s.step(850)
    s.step(850)
    const miasmaSlots = s.getSnapshot().slots.filter((sl) => sl.kind === 'miasma')
    expect(miasmaSlots.length).toBeGreaterThanOrEqual(2)
    s.tapSlot(miasmaSlots[0]!.slotIndex)
    expect(s.getSnapshot().combo).toBe(0)
    expect(s.getSnapshot().maxCombo).toBe(4)
    expect(s.getSnapshot().comboMultiplier).toBe(1)
    expect(s.getSnapshot().purifyReady).toBe(true)

    const purityBeforePurify = s.getSnapshot().purity
    const remainingMiasmas = s.getSnapshot().slots.filter((sl) => sl.kind === 'miasma').length
    const purifyRes = s.triggerPurify()
    expect(purifyRes).toEqual({
      ok: true,
      clearedCount: remainingMiasmas,
      purityGain: remainingMiasmas * 14,
    })
    const afterPurify = s.getSnapshot()
    expect(afterPurify.purity).toBe(purityBeforePurify + remainingMiasmas * 14)
    expect(afterPurify.purifyCharge).toBe(0)
    expect(afterPurify.purifyReady).toBe(false)
    expect(afterPurify.purifyUsedCount).toBe(1)
    expect(afterPurify.slots.some((sl) => sl.kind === 'miasma')).toBe(false)

    // Purifying with 0 miasmas on board still awards minimum +12 purity.
    rollVal = 0.62
    for (let i = 0; i < 4; i += 1) {
      s.step(850)
      const es = s.getSnapshot().slots.find((sl) => sl.kind === 'essence')
      if (es) s.tapSlot(es.slotIndex)
    }
    if (s.getSnapshot().status === 'playing' && s.getSnapshot().purifyReady) {
      const pBefore = s.getSnapshot().purity
      expect(s.triggerPurify()).toEqual({ ok: true, clearedCount: 0, purityGain: 12 })
      expect(s.getSnapshot().purity).toBe(pBefore + 12)
    }
  })

  it('TuuPhuongDistillEngine catches heart stream cleanly, locks wax seal bonus, and cancels with zero penalty', () => {
    expect(computeTuuPhuongGrade(90)).toBe('perfect')
    expect(computeTuuPhuongGrade(70)).toBe('good')
    expect(computeTuuPhuongGrade(40)).toBe('pass')

    const s = createTuuPhuongDistillSession()
    for (let ms = 0; ms < TUU_PHUONG_DISTILL_MS; ms += 100) {
      const snap = s.getSnapshot()
      s.setJarCatching(snap.streamPhase === 'heart')
      s.step(100)
    }
    expect(s.getSnapshot().stage).toBe('sealing')
    for (let ms = 0; ms < TUU_PHUONG_SEAL_MS; ms += 40) {
      const snap = s.step(40)
      if (snap.sealIndicator01 >= 0.41 && snap.sealIndicator01 <= 0.59) {
        s.sealJar()
        break
      }
    }
    expect(s.toOutcome()).toMatchObject({ status: 'won', grade: 'perfect' })

    const empty = createTuuPhuongDistillSession()
    empty.step(TUU_PHUONG_DISTILL_MS + TUU_PHUONG_SEAL_MS + 50)
    expect(empty.toOutcome()).toMatchObject({ status: 'failed', grade: null })

    expect(createTuuPhuongDistillSession().cancel()).toMatchObject({ status: 'cancelled', grade: null })
  })

  it('applies batchCount x3 and minigameGrade bonuses cleanly across SessionCoordinator alchemy, wine, and forging', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.1 })
    session.bootOrRestore()

    const slices = session.getDetachedSlices()
    slices.equipment!.silver = 5_000
    slices.equipment!.materials.cam_thao = 40
    slices.equipment!.materials.tam_that = 40
    slices.equipment!.materials.duong_quy = 40
    slices.equipment!.materials.cao_luong = 40
    slices.equipment!.materials.gao_nep = 40
    slices.equipment!.materials.quang_sat = 20
    slices.equipment!.materials.than_cui = 20
    slices.equipment!.materials.bp_basic_weapon_postnatal = 1
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    const alcRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison',
      recipeId: 'recipe_kim_sang_duoc',
      batchCount: 3,
      minigameGrade: 'perfect',
    }))
    expect(alcRes.ok).toBe(true)
    expect(alcRes.data?.batchCount).toBe(3)
    expect(alcRes.data?.minigameGrade).toBe('perfect')
    expect(Number(alcRes.data?.outputQty ?? 0)).toBeGreaterThanOrEqual(6)

    const brewRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.brew_island_wine',
      recipeId: 'recipe_ruou_thieu_dao_tu',
      batchCount: 3,
      minigameGrade: 'perfect',
    }))
    expect(brewRes.ok).toBe(true)
    expect(brewRes.data?.batchCount).toBe(3)
    expect(Number(brewRes.data?.outputQty ?? 0)).toBeGreaterThanOrEqual(6)

    const forgeRes = session.forgeEquipment({
      blueprintId: 'bp_basic_weapon_postnatal',
      slotId: 'weapon',
      weaponType: 'sword',
      minigameGrade: 'perfect',
      instanceId: 'wave3_perfect_sword',
    })
    expect(forgeRes.ok).toBe(true)
    expect('minigameGrade' in forgeRes).toBe(true)
    if ('minigameGrade' in forgeRes) {
      expect(forgeRes.minigameGrade).toBe('perfect')
      expect(forgeRes.congTuongExpAwarded).toBeGreaterThan(149)
    }

    const hs = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hs.sixArts.y_thuat.exp + hs.sixArts.y_thuat.score * 100).toBeGreaterThan(0)
    expect(hs.sixArts.tuu_nghe.exp + hs.sixArts.tuu_nghe.score * 100).toBeGreaterThan(0)
    expect(hs.sixArts.cong_tuong.score).toBeGreaterThanOrEqual(1)
  })
})
