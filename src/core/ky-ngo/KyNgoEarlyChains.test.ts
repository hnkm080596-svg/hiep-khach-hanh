// Comprehensive Wave 6B test suite for Ky Ngo #1 Van Doc Chan Kinh (kn_01)
// and Ky Ngo #2 Man Thien Hoa Vu (kn_02), covering pure resolution, SessionCoordinator
// EntityVitalsSystem MP drain / non-lethal poison hurt / Quy Tuc Phuc Sinh bypass,
// and boundary thresholds.

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  createDefaultKyNgoPlayerSlice,
  forceSpawnStepForTesting,
  getKyNgoStepDef,
  resolveKyNgoAttempt,
} from './index'

const NOW_MS = 1_760_000_000_000

function createConfiguredSession(opts: {
  readonly realmId?: 'postnatal' | 'innate'
  readonly neiLi?: number
  readonly wuXing?: number
  readonly fuYuan?: number
  readonly amkhi?: number
  readonly equipQuyTuc?: boolean
  readonly hpRatio?: number
} = {}): { readonly session: SessionCoordinator; readonly advanceMs: (deltaMs: number) => void } {
  let wall = NOW_MS
  let mono = 0
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => wall, monotonicNow: () => mono }),
  })
  session.startNewCharacter({
    characterName: 'Wave6B Hero',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 5,
    fuYuan: 5,
  })
  const slices = session.getDetachedSlices()
  const stats = slices.unitStatsV3 as UnitStatsLayer0State
  if (opts.realmId) {
    slices.player.realmId = opts.realmId
    stats.realmId = opts.realmId
  }
  if (opts.neiLi !== undefined) stats.layer0BaseStats.neiLi = opts.neiLi
  if (opts.wuXing !== undefined) stats.layer0BaseStats.wuXing = opts.wuXing
  if (opts.fuYuan !== undefined) stats.layer0BaseStats.fuYuan = opts.fuYuan
  if (opts.amkhi !== undefined) stats.layer0WeaponMasteries.amkhi = opts.amkhi
  if (opts.equipQuyTuc && slices.xinfaV3) {
    slices.xinfaV3.ownedScrollIds.push('giang_ho_than_chieu_cong')
    slices.xinfaV3.scrollGraphsById.giang_ho_than_chieu_cong = {
      nodeLevels: { ghtc_root: 1, ghtc_psv_quy_tuc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    slices.xinfaV3.unlockedPassiveIds.push('passive_gh_than_chieu_quy_tuc')
    slices.xinfaV3.xinfaDeck.mainScrollId = 'giang_ho_than_chieu_cong'
  }
  if (opts.hpRatio !== undefined) {
    slices.combat.lastHpRatio = opts.hpRatio
  }
  wall += 1000
  mono += 1000
  session.restoreAndSettle({ version: 3, savedAtMs: wall, slices }, wall)
  return {
    session,
    advanceMs: (deltaMs: number) => {
      wall += deltaMs
      mono += deltaMs
    },
  }
}

describe('Wave 6B: Ky Ngo #1 Van Doc Chan Kinh (kn_01)', () => {
  it('declares canonical road spawns, wounded npcPose, poison_gourd prop, and zero kim_sang_duoc shortcut', () => {
    const step = getKyNgoStepDef('kn_01')!
    expect(step.spawnZones).toEqual(['road_so_cap_giang_nam', 'road_hiem_dia_tay_nam'])
    expect(step.eligibility.timeWindow).toBe('any')
    expect(step.npcPose).toBe('hurt')
    expect(step.propKind).toBe('poison_gourd')
    expect(step.introSfxId).toBe('bmse_collectpoison01')
    expect(step.choices.map((c) => c.choiceId)).toEqual(['kn_01_channel_qi', 'kn_01_loot_leave'])
    expect(step.choices.every((c) => c.requiredItemId !== 'kim_sang_duoc')).toBe(true)
  })

  it('triggers venom backlash scripted defeat bypassing Quy Tuc Phuc Sinh, drains MP to 0, emits backlash VFX, and consumes spawn when Nei Li < 18 and maxMp < 220', () => {
    const { session, advanceMs } = createConfiguredSession({
      realmId: 'postnatal',
      neiLi: 12,
      wuXing: 20,
      fuYuan: 10,
      equipQuyTuc: true,
    })
    const beforeSnap = session.getSnapshot()
    expect(beforeSnap.player.alive).toBe(true)
    expect(beforeSnap.player.maxMp).toBeLessThan(220)
    expect(beforeSnap.player.mp).toBeGreaterThan(0)

    session.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'road_so_cap_giang_nam' })
    const res = session.resolveKyNgoChoice('kn_01_channel_qi')

    expect(res.outcome.status).toBe('scripted_defeat')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(res.outcome.sfxIds).toEqual(['bighurt', 'collapse'])
    expect(res.outcome.triggerScriptedDefeat).toEqual({
      sourceId: 'kn_01_venom_backlash',
      reasonKey: 'world.kyNgo.defeat.kn01VenomBacklash',
    })
    expect(res.scriptedDefeated).toBe(true)

    advanceMs(16)
    const afterSnap = session.stepFrame(16)
    expect(afterSnap.player.alive).toBe(false)
    expect(afterSnap.player.hp).toBe(0)
    expect(afterSnap.player.mp).toBe(0)
    expect(afterSnap.scriptedDefeatReasonKey).toBe('world.kyNgo.defeat.kn01VenomBacklash')
    expect(afterSnap.vfxEvents.some((ev) => ev.burstKind === 'ky_ngo_venom_backlash')).toBe(true)
    expect(afterSnap.audioEvents.filter((ev) => ev.id === 'collapse')).toHaveLength(1)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('handles kn_01 save safely with 0 current MP (non-lethal, stays at 0 MP, no NaN)', () => {
    const { session, advanceMs } = createConfiguredSession({
      realmId: 'innate',
      neiLi: 20,
      wuXing: 12,
      fuYuan: 10,
    })
    // Drain MP to 0 via an initial failed attempt on a fresh session? Easier: restore with lastMpRatio = 0.
    const slices = session.getDetachedSlices()
    slices.combat.lastMpRatio = 0
    advanceMs(1000)
    session.restoreAndSettle({ version: 3, savedAtMs: NOW_MS + 2000, slices }, NOW_MS + 2000)
    expect(session.getSnapshot().player.mp).toBe(0)

    session.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'road_so_cap_giang_nam' })
    const res = session.resolveKyNgoChoice('kn_01_channel_qi')
    expect(res.outcome.status).toBe('secret_success')
    expect(res.outcome.awardedScrollId).toBe('giang_ho_van_doc_chan_kinh')
    const snap = session.getSnapshot()
    expect(snap.player.alive).toBe(true)
    expect(snap.player.mp).toBe(0)
    expect(Number.isFinite(snap.player.mp)).toBe(true)
  })

  it('enforces exact boundary neiLi=17 & maxMp=219 -> backlash, while neiLi=18 OR maxMp=220 -> passes Inner Qi check', () => {
    const sliceFail = createDefaultKyNgoPlayerSlice(NOW_MS)
    forceSpawnStepForTesting(sliceFail, 'kn_01', { nowMs: NOW_MS })
    const failRes = resolveKyNgoAttempt({
      slice: sliceFail,
      choiceId: 'kn_01_channel_qi',
      nowMs: NOW_MS + 1000,
      permanentWuXing: 15,
      permanentFuYuan: 10,
      layer0NeiLi: 17,
      assembledMaxMp: 219,
    })
    expect(failRes.status).toBe('scripted_defeat')
    expect(sliceFail.activeSpawn).toBeNull()

    const slicePassNeiLi = createDefaultKyNgoPlayerSlice(NOW_MS)
    forceSpawnStepForTesting(slicePassNeiLi, 'kn_01', { nowMs: NOW_MS })
    const passNeiLi = resolveKyNgoAttempt({
      slice: slicePassNeiLi,
      choiceId: 'kn_01_channel_qi',
      nowMs: NOW_MS + 1000,
      permanentWuXing: 10,
      permanentFuYuan: 10,
      layer0NeiLi: 18,
      assembledMaxMp: 120,
    })
    expect(passNeiLi.status).toBe('secret_success')
    expect(passNeiLi.awardedScrollId).toBe('giang_ho_van_doc_chan_kinh')

    const slicePassMp = createDefaultKyNgoPlayerSlice(NOW_MS)
    forceSpawnStepForTesting(slicePassMp, 'kn_01', { nowMs: NOW_MS })
    const passMp = resolveKyNgoAttempt({
      slice: slicePassMp,
      choiceId: 'kn_01_channel_qi',
      nowMs: NOW_MS + 1000,
      permanentWuXing: 10,
      permanentFuYuan: 10,
      layer0NeiLi: 4,
      assembledMaxMp: 220,
    })
    expect(passMp.status).toBe('secret_success')
    expect(passMp.awardedScrollId).toBe('giang_ho_van_doc_chan_kinh')
  })

  it('drains 60% current MP non-lethally, awards +4 fuYuan, Silver/herbs, qi-channel VFX, preserves kernel state, and unlocks Van Doc Chan Kinh when wuXing >= 10', () => {
    const { session, advanceMs } = createConfiguredSession({
      realmId: 'innate',
      neiLi: 20,
      wuXing: 10,
      fuYuan: 10,
    })
    const beforeSnap = session.getSnapshot()
    const beforeMp = beforeSnap.player.mp
    const beforeFuYuan = session.getKyNgoSnapshot().permanentFuYuan

    session.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'road_so_cap_giang_nam' })
    const res = session.resolveKyNgoChoice('kn_01_channel_qi')

    expect(res.outcome.status).toBe('secret_success')
    expect(res.outcome.awardedScrollId).toBe('giang_ho_van_doc_chan_kinh')
    expect(res.outcome.sfxIds).toEqual(['fight_curea_001', 'btse_levelup01'])
    expect(res.rewardResult?.scrollAcquired).toBe('giang_ho_van_doc_chan_kinh')
    expect(res.rewardResult?.fuYuanCredited).toBe(4)

    const immediateSnap = session.getSnapshot()
    expect(immediateSnap.player.mp).toBe(beforeMp - Math.round(beforeMp * 0.6))
    advanceMs(16)
    const afterSnap = session.stepFrame(16)
    expect(afterSnap.player.alive).toBe(true)
    expect(afterSnap.vfxEvents.some((ev) => ev.burstKind === 'ky_ngo_qi_channel')).toBe(true)
    expect(session.getKyNgoSnapshot().permanentFuYuan).toBe(beforeFuYuan + 4)
    expect(session.getKyNgoSnapshot().permanentWuXing).toBe(10)
    expect(session.getKyNgoSnapshot().layer0NeiLi).toBe(20)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    const slices = session.getDetachedSlices()
    expect(slices.xinfaV3?.ownedScrollIds).toContain('giang_ho_van_doc_chan_kinh')
    expect(slices.sixArtsHomestead?.sixArts.doc_thuat.exp).toBeGreaterThan(0)
    expect(slices.equipment?.materials.cam_thao).toBeGreaterThanOrEqual(3)
    expect(slices.equipment?.materials.duong_quy).toBeGreaterThanOrEqual(2)
  })

  it('saves Elder with 60% MP drain, +4 fuYuan, herbs & hint but grants NO manual when permanent wuXing < 10', () => {
    const { session, advanceMs } = createConfiguredSession({
      realmId: 'innate',
      neiLi: 20,
      wuXing: 9,
      fuYuan: 10,
    })
    const beforeMp = session.getSnapshot().player.mp
    const beforeFuYuan = session.getKyNgoSnapshot().permanentFuYuan

    session.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'road_hiem_dia_tay_nam' })
    const res = session.resolveKyNgoChoice('kn_01_channel_qi')

    expect(res.outcome.status).toBe('gate_failed')
    expect(res.outcome.narrativeKey).toBe('kyNgo.steps.kn_01.outcomeLowWuXing')
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(res.outcome.sfxIds).toEqual(['fight_curea_001'])
    expect(res.rewardResult?.scrollAcquired).toBeNull()
    expect(res.rewardResult?.fuYuanCredited).toBe(4)

    const immediateSnap = session.getSnapshot()
    expect(immediateSnap.player.mp).toBe(beforeMp - Math.round(beforeMp * 0.6))
    advanceMs(16)
    const afterSnap = session.stepFrame(16)
    expect(afterSnap.player.alive).toBe(true)
    expect(afterSnap.vfxEvents.some((ev) => ev.burstKind === 'ky_ngo_qi_channel')).toBe(true)
    expect(session.getKyNgoSnapshot().permanentFuYuan).toBe(beforeFuYuan + 4)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_01')
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_van_doc_chan_kinh')
  })

  it('grants small Silver + herbs with 0 fuYuan and consumes spawn on Choice 2 (kn_01_loot_leave)', () => {
    const { session } = createConfiguredSession({
      realmId: 'postnatal',
      neiLi: 2,
      wuXing: 5,
      fuYuan: 10,
    })
    const beforeFuYuan = session.getKyNgoSnapshot().permanentFuYuan
    session.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'road_so_cap_giang_nam' })
    const res = session.resolveKyNgoChoice('kn_01_loot_leave')

    expect(res.outcome.status).toBe('normal_fallback')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(res.outcome.sfxIds).toEqual(['uise_common_reward01'])
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(res.rewardResult?.fuYuanCredited).toBe(0)
    expect(session.getKyNgoSnapshot().permanentFuYuan).toBe(beforeFuYuan)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    const mats = session.getDetachedSlices().equipment?.materials ?? {}
    expect(mats.cam_thao).toBeGreaterThanOrEqual(2)
    expect(mats.duong_quy).toBeGreaterThanOrEqual(1)
  })
})

describe('Wave 6B: Ky Ngo #2 Man Thien Hoa Vu (kn_02)', () => {
  const BOX_IDS = ['kn_02_box_left', 'kn_02_box_center', 'kn_02_box_right'] as const

  it('declares town_lac_duong & town_gia_hung spawns, tangmen_three_boxes prop, and three_boxes UI mode', () => {
    const step = getKyNgoStepDef('kn_02')!
    expect(step.spawnZones).toEqual(['town_lac_duong', 'town_gia_hung'])
    expect(step.eligibility.timeWindow).toBe('any')
    expect(step.propKind).toBe('tangmen_three_boxes')
    expect(step.interactionMode).toBe('three_boxes')
    expect(step.choices.map((c) => c.choiceId)).toEqual([...BOX_IDS, 'kn_02_leave'])
  })

  it.each(BOX_IDS)(
    'succeeds on %s when amkhi >= 35 and wuXing >= 15, unlocking Man Thien Hoa Vu and granting amkhi EXP',
    (boxId) => {
      const { session } = createConfiguredSession({
        realmId: 'postnatal',
        wuXing: 15,
        fuYuan: 10,
        amkhi: 35,
      })
      const beforeAmkhi = session.getKyNgoSnapshot().assembledWeaponMasteries.amkhi ?? 0
      expect(beforeAmkhi).toBeGreaterThanOrEqual(35)

      session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_lac_duong' })
      const res = session.resolveKyNgoChoice(boxId)

      expect(res.outcome.status).toBe('secret_success')
      expect(res.outcome.consumedSpawn).toBe(true)
      expect(res.outcome.awardedScrollId).toBe('giang_ho_man_thien_hoa_vu')
      expect(res.outcome.sfxIds).toEqual(['gl_skill_buff_001', 'btse_levelup01'])
      expect(res.rewardResult?.scrollAcquired).toBe('giang_ho_man_thien_hoa_vu')
      expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
      expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_man_thien_hoa_vu')
      expect((session.getKyNgoSnapshot().assembledWeaponMasteries.amkhi ?? 0)).toBeGreaterThan(beforeAmkhi)
    },
  )

  it.each(BOX_IDS)(
    'triggers non-lethal 45% maxHp poisoned needle trap on %s when amkhi < 35, applies poisoned debuff, emits needle burst VFX, and vanishes',
    (boxId) => {
      const { session, advanceMs } = createConfiguredSession({
        realmId: 'postnatal',
        wuXing: 25,
        fuYuan: 10,
        amkhi: 34,
      })
      const beforeSnap = session.getSnapshot()
      const expectedDmg = Math.round(beforeSnap.player.maxHp * 0.45)

      session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_gia_hung' })
      const res = session.resolveKyNgoChoice(boxId)

      expect(res.outcome.ok).toBe(false)
      expect(res.outcome.status).toBe('gate_failed')
      expect(res.outcome.consumedSpawn).toBe(true)
      expect(res.outcome.narrativeKey).toBe('kyNgo.steps.kn_02.outcomeTrap')
      expect(res.outcome.triggerHeroClip).toBe('hurt')
      expect(res.outcome.sfxIds).toEqual(['sfx_dart_throw', 'bighurt'])
      expect(res.outcome.awardedScrollId).toBeUndefined()
      expect(res.outcome.reward).toBeUndefined()

      const immediateSnap = session.getSnapshot()
      expect(immediateSnap.player.hp).toBe(Math.max(1, beforeSnap.player.hp - expectedDmg))
      expect(immediateSnap.player.pose).toBe('hurt')
      expect(immediateSnap.player.activeDebuffs?.some((d) => d.visualKind === 'poisoned')).toBe(true)

      advanceMs(16)
      const afterSnap = session.stepFrame(16)
      expect(afterSnap.player.alive).toBe(true)
      expect(afterSnap.vfxEvents.some((ev) => ev.burstKind === 'ky_ngo_needle_burst')).toBe(true)
      expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    },
  )

  it('clamps non-lethal needle trap hurt strictly to >= 1 HP when hero starts below 45% HP', () => {
    const { session } = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 20,
      fuYuan: 10,
      amkhi: 10,
      hpRatio: 0.1,
    })
    const beforeSnap = session.getSnapshot()
    expect(beforeSnap.player.hp).toBeLessThan(beforeSnap.player.maxHp * 0.45)

    session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_lac_duong' })
    session.resolveKyNgoChoice('kn_02_box_center')

    const afterSnap = session.getSnapshot()
    expect(afterSnap.player.alive).toBe(true)
    expect(afterSnap.player.hp).toBe(1)
  })

  it('applies real -15% moveSpeed slow from poisoned debuff on trap hit and clears it on respawnPlayer', () => {
    const { session, advanceMs } = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 20,
      fuYuan: 10,
      amkhi: 10,
    })
    advanceMs(16)
    const baselineSnap = session.stepFrame(16)
    const baseMoveSpeed = baselineSnap.player.moveSpeedPxPerSec
    expect(baseMoveSpeed).toBeGreaterThan(0)

    session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_lac_duong' })
    session.resolveKyNgoChoice('kn_02_box_left')
    advanceMs(16)
    const poisonedSnap = session.stepFrame(16)
    expect(poisonedSnap.player.activeDebuffs?.some((d) => d.visualKind === 'poisoned')).toBe(true)
    expect(poisonedSnap.player.moveSpeedPxPerSec).toBeLessThan(baseMoveSpeed)
    expect(poisonedSnap.player.moveSpeedPxPerSec / baseMoveSpeed).toBeCloseTo(0.85, 1)

    // Scripted defeat + respawnPlayer must clear lingering poisoned debuff & restore normal move speed.
    session.triggerScriptedDefeat('test_clear_poison', 'world.kyNgo.defeat.kn01VenomBacklash')
    advanceMs(16)
    session.stepFrame(16)
    session.respawnPlayer()
    advanceMs(16)
    const respawnedSnap = session.stepFrame(16)
    expect(respawnedSnap.player.alive).toBe(true)
    expect(respawnedSnap.player.activeDebuffs?.some((d) => d.visualKind === 'poisoned') ?? false).toBe(false)
    expect(respawnedSnap.player.moveSpeedPxPerSec).toBe(baseMoveSpeed)
  })

  it('disarms cleanly and awards Silver + amkhi EXP + hint (0 manual) when amkhi >= 35 and wuXing < 15', () => {
    const { session } = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 14,
      fuYuan: 10,
      amkhi: 35,
    })
    const beforeAmkhi = session.getKyNgoSnapshot().assembledWeaponMasteries.amkhi ?? 0

    session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_lac_duong' })
    const res = session.resolveKyNgoChoice('kn_02_box_right')

    expect(res.outcome.status).toBe('gate_failed')
    expect(res.outcome.narrativeKey).toBe('kyNgo.steps.kn_02.outcomeLowWuXing')
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(res.outcome.sfxIds).toEqual(['uise_common_reward01'])
    expect(res.rewardResult?.scrollAcquired).toBeNull()
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_man_thien_hoa_vu')
    expect((session.getKyNgoSnapshot().assembledWeaponMasteries.amkhi ?? 0)).toBeGreaterThan(beforeAmkhi)
  })

  it('consumes spawn quietly on kn_02_leave with zero damage and zero manual', () => {
    const { session } = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 20,
      fuYuan: 10,
      amkhi: 10,
    })
    const beforeHp = session.getSnapshot().player.hp
    session.forceSpawnKyNgoStepForTesting('kn_02', { zoneId: 'town_gia_hung' })
    const res = session.resolveKyNgoChoice('kn_02_leave')

    expect(res.outcome.status).toBe('aborted')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(session.getSnapshot().player.hp).toBe(beforeHp)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })
})
