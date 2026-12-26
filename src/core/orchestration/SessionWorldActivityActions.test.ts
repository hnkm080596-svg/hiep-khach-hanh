import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// Integration tests for Wuxia v3.3 backend seams:
// - Cam Dai & Ky Ban minigame payload clamping ([14..24] mood, [60..90] exp, [0..1] roll)
// - Mixed-map safe region checks for [Z] Rest & Online Chu Thien
// - Origin starter weapon preservation & Merchant scroll manual impartation
// - 3D Dungeon Arena, Rule A13 Sect Exit Trials, PvE Escort Convoy, Prologue milestones & 5-Port NPC facade.

import { afterMinigame } from '../../../tests/fixtures/settlement'
import { describe, expect, it } from 'vitest'
import { STARTER_MERCHANT_BY_ID } from '../../data/shops/starterMerchantCatalog'
import { WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { SAFE_ZONE_REST_REASON } from '../combat/CombatActionGuard'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { TimeAuthority } from '../idle/TimeAuthority'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import { getResolvedWorldZone } from '../world/WorldZoneRegistry'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { SessionCoordinator } from './SessionCoordinator'
import { isPositionAllowedForSafeRest } from './SessionHomesteadActions'
import { resolveAssassinTierLocator } from './SessionM6Actions'
import { parseAndValidateRestoreBundle } from './SessionRestoreHelper'

function createCreatedSession(
  startWallMs = 1_760_500_000_000,
  originId: 'vo_gia' | 'du_hiep' | 'thuong_gia' = 'vo_gia',
  random: () => number = () => 0.25,
) {
  let wallMs = startWallMs
  let monoMs = 0
  const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
  const session = new SessionCoordinator({ timeAuthority: clock, random })
  session.startNewCharacter({
    characterName: 'Wire Tester',
    originId,
    gender: 'male',
    wuXing: 6,
    fuYuan: 4,
    hairId: 'default',
    outfitId: 'default',
  })
  return {
    session,
    clock,
    advanceMs: (ms: number) => {
      wallMs += ms
      monoMs += ms
    },
    nowMs: () => wallMs,
  }
}

describe('Wuxia v3.3 SessionWorldActivityActions & backend wiring seams', () => {
  it('clamps Cam Dai & Ky Ban minigame payloads ([14..24] mood, [60..90] exp, [0..1] wuXingRoll01) while keeping baseline defaults', () => {
    const { session } = createCreatedSession()

    const camRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.play_cam_dai',
      songBuffId: 'thanh_tam_pho',
      trackId: 'bgm007',
      moodRecovery: 99,
      expGain: 250,
    }))
    expect(camRes.ok).toBe(true)
    expect(camRes.data?.moodDelta).toBe(24)
    expect(camRes.data?.sixArtExpGained).toBe(90)
    expect((camRes.data?.musicChessPavilion as { selectedBgmTrackId?: string } | undefined)?.selectedBgmTrackId).toBe('bgm007')

    const kyRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.play_ky_ban',
      steleId: 'tran_lung_ky_cuc',
      moodRecovery: 2,
      expGain: 10,
      wuXingRoll01: -5,
    }))
    expect(kyRes.ok).toBe(true)
    expect(kyRes.data?.moodDelta).toBe(14)
    expect(kyRes.data?.sixArtExpGained).toBe(60)
    expect(Number(kyRes.data?.wuXingGained ?? 0)).toBeGreaterThanOrEqual(0)
  })

  it('enforces safeZoneBounds on mixed maps for [Z] Rest and Online Chu Thien with graceful isSafeZone fallback', () => {
    expect(isPositionAllowedForSafeRest('zone_starter_courtyard', { x: 2162, y: 1358 })).toBe(true)
    expect(isPositionAllowedForSafeRest('zone_starter_courtyard', { x: 3294, y: 1275 })).toBe(false)
    expect(isPositionAllowedForSafeRest('zone_starter_courtyard', null)).toBe(true)
    expect(isPositionAllowedForSafeRest('sect_vo_dang', { x: 3200, y: 1600 })).toBe(true)
    expect(isPositionAllowedForSafeRest('sect_vo_dang', { x: 400, y: 400 })).toBe(false)

    const { session, nowMs } = createCreatedSession()
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = 'zone_starter_courtyard'
    slices.world.position = { x: 3294, y: 1275 } // Outside inner village sanctuary on mixed map
    expect(session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices }, nowMs()).restored).toBe(true)

    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toEqual({
      ok: false,
      reason: SAFE_ZONE_REST_REASON,
    })
    expect(session.toggleChuThienCultivation()).toEqual({ ok: false, reason: 'must_be_in_safe_zone' })

    const safeSlices = session.getDetachedSlices()
    safeSlices.world.position = { x: 2162, y: 1358 } // Inside inner village sanctuary
    expect(session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: safeSlices }, nowMs()).restored).toBe(true)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true })
    expect(session.toggleChuThienCultivation().ok).toBe(true)
  })

  it('preserves Origin starter weapon in applyCharacterCreation and unlocks Xinfa scroll on Thương Hội manual purchase', () => {
    const { session, nowMs } = createCreatedSession(1_760_500_000_000, 'du_hiep')
    const afterStart = session.getDetachedSlices()
    expect(afterStart.equipment?.equipped.weapon?.weaponType).toBe('saber')
    expect(afterStart.equipmentV3?.equipped.weapon?.weaponType).toBe('dao')

    // applyCharacterCreation must also keep the Origin starter weapon equipped (no legacy unequip_slot).
    session.applyCharacterCreation({
      characterName: 'Applied Sword',
      originId: 'vo_gia',
      gender: 'male',
      wuXing: 5,
      fuYuan: 5,
      hairId: 'default',
      outfitId: 'default',
    })
    const afterApply = session.getDetachedSlices()
    expect(afterApply.equipment?.equipped.weapon?.weaponType).toBe('sword')
    expect(afterApply.equipmentV3?.equipped.weapon?.weaponType).toBe('kiem')

    // Give Silver and purchase giang_ho_ngu_phong_kiem_quyet manual from Merchant -> immediately unlocked in xinfaV3.
    afterApply.equipment!.silver = 1_000
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: afterApply }, nowMs())
    const xinfaBefore = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfaBefore.ownedScrollIds).not.toContain('giang_ho_ngu_phong_kiem_quyet')

    expect(STARTER_MERCHANT_BY_ID.get('shop_scroll_giang_ho_ngu_phong_kiem_quyet')?.category).toBe('manuals')
    const buyRes = session.buyFromMerchant('shop_scroll_giang_ho_ngu_phong_kiem_quyet', 'scroll_buy_1')
    expect(buyRes.ok).toBe(true)
    const xinfaAfter = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfaAfter.ownedScrollIds).toContain('giang_ho_ngu_phong_kiem_quyet')
    const postBuySlices = session.getDetachedSlices()
    expect(postBuySlices.equipment!.materials.scroll_manual_giang_ho_ngu_phong_kiem_quyet).toBeUndefined()

    // Duplicate manual purchase must be blocked with 0 Silver burned!
    const silverAfterFirst = postBuySlices.equipment!.silver
    const dupRes = session.buyFromMerchant('shop_scroll_giang_ho_ngu_phong_kiem_quyet', 'scroll_buy_2')
    expect(dupRes).toEqual({ ok: false, reason: 'scroll_already_owned', scrollId: 'giang_ho_ngu_phong_kiem_quyet' })
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverAfterFirst)
  })

  it('orchestrates 3D Dungeon Arena, Rule A13 Sect Exit Trials, and PvE Escort Convoy with live 3D combat bridge', () => {
    const { session, nowMs } = createCreatedSession(1_760_500_000_000, 'vo_gia', () => 0.1)

    // 1) Dungeon Arena enter -> spawns live Wave 1 actors in WorldCombatRuntime -> retreat clears them
    expect(session.getActiveDungeonArena()).toBeNull()
    const enterRes = session.enterDungeonArena('dungeon_tang_kinh_cac')
    expect(enterRes.ok).toBe(true)
    expect(enterRes.state?.dungeonId).toBe('dungeon_tang_kinh_cac')
    expect(enterRes.state?.stage).toBe('wave_1_elites')
    // Eased Tang Kinh Cac Wave 1: 0 Elite + 2 Normal disciples (split from 1E+3N burst)
    const wave1Enemies = session.getSnapshot().enemies
    expect(wave1Enemies.length).toBe(2)
    expect(wave1Enemies.filter((e) => e.tier === 'elite')).toHaveLength(0)
    expect(wave1Enemies.filter((e) => e.tier === 'normal')).toHaveLength(2)

    const retreatRes = session.retreatDungeonArena()
    expect(retreatRes.ok).toBe(true)
    expect(retreatRes.previousZoneId).toBe('tieu_vien_gia_vien')
    expect(session.getActiveDungeonArena()).toBeNull()
    expect(session.getSnapshot().enemies.length).toBe(0)

    // 2) Full Innate Dungeon Arena victory imparts dropped Giang Ho Tan Tu scroll automatically!
    const innateSlices = session.getDetachedSlices()
    innateSlices.player.realmId = 'innate'
    innateSlices.unitStatsV3!.realmId = 'innate'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: innateSlices }, nowMs())
    expect(session.enterDungeonArena('dungeon_co_lo_ren').ok).toBe(true)
    const hitCb = session.combatRuntime.activityBridge.getCallbacks()!
    for (let wave = 0; wave < 3; wave += 1) {
      for (const unit of session.worldActivities.dungeonArena.getActiveUnits()) {
        const actor = session.getSnapshot().enemies.find((e) => e.id === unit.id)
        expect(actor).toBeDefined()
        hitCb.onDynamicActorDamaged?.({
          tag: 'dungeon_arena',
          target: { id: unit.id, combatEntity: unit.entity } as never,
          rawDamage: unit.entity.maxHp + 500,
          hpDamage: unit.entity.maxHp + 500,
          killerId: 'player',
          nowMs: nowMs() + wave * 1_000,
        })
      }
    }
    const doneArena = session.getActiveDungeonArena()
    expect(doneArena?.stage).toBe('victory')
    // R10-A: the Tan Tu scroll no longer drops on victory; it rolls only when the Stamina chest is claimed.
    expect(doneArena?.bonusTanTuScrollId).toBeNull()
    expect(doneArena?.chestClaimUnlocked).toBe(true)
    const xinfaAfterDungeon = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfaAfterDungeon.ownedScrollIds).not.toContain(doneArena!.bonusTanTuScrollId ?? '__none__')

    // 3) Sect Exit Trials: 7-way chan_vo_that_tiet splits damage across all 7 live 3D actors & sets lawfulExitCleared on victory!
    const voDangSlices = session.getDetachedSlices()
    voDangSlices.world.currentZoneId = 'sect_vo_dang'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 3_500, slices: voDangSlices }, nowMs() + 3_500)
    expect(enrollReturningSectMemberForTest(session, 'vo_dang', undefined, 'wudang_thai_cuc_vo_chieu').ok).toBe(true)
    expect(session.getActiveSectExitTrial()).toBeNull()
    const wudangTrial = session.startSectExitTrial('chan_vo_that_tiet')
    expect(wudangTrial.ok).toBe(true)
    expect(wudangTrial.state?.sharedDamageLink).toBe(true)
    expect(session.getSnapshot().enemies.filter((e) => e.id.startsWith('chan_vo_that_tiet_')).length).toBe(7)
    expect((session.getDetachedSlices().sect?.sectStateById.vo_dang as { lawfulExitCleared?: boolean } | undefined)?.lawfulExitCleared).toBe(false)

    const units7 = session.worldActivities.sectExitTrial.getActiveWaveUnits()
    const playerEntity = session.combatRuntime.getPlayerCombatEntity()!
    const playerHpBeforeReflect = playerEntity.currentHp
    hitCb.onDynamicActorDamaged?.({
      tag: 'sect_exit_trial',
      target: { id: units7[0]!.id, combatEntity: units7[0]!.entity } as never,
      rawDamage: 700,
      hpDamage: 700,
      killerId: 'player',
      nowMs: nowMs() + 4_000,
    })
    for (const u of units7) expect(u.entity.currentHp).toBe(u.entity.maxHp - 100)
    expect(playerEntity.currentHp).toBe(playerHpBeforeReflect - 70)
    // Chip down all 7 linked swordsmen in survivable blows while healing between exchanges -> victory sets lawfulExitCleared!
    for (let strike = 0; strike < 30 && session.getActiveSectExitTrial()?.status === 'active'; strike += 1) {
      session.combatRuntime.hitPipeline.vitals.restoreFullHp(playerEntity, 'regen', 'test_potion')
      const chunk = Math.min(3_500, units7[0]!.entity.currentHp * 7 + 7)
      hitCb.onDynamicActorDamaged?.({
        tag: 'sect_exit_trial',
        target: { id: units7[0]!.id, combatEntity: units7[0]!.entity } as never,
        rawDamage: chunk,
        hpDamage: chunk,
        killerId: 'player',
        nowMs: nowMs() + 5_000 + strike * 200,
      })
    }
    expect(session.getActiveSectExitTrial()?.status).toBe('victory')
    expect((session.getDetachedSlices().sect?.sectStateById.vo_dang as { lawfulExitCleared?: boolean } | undefined)?.lawfulExitCleared).toBe(true)

    const shaolinTrial = session.startSectExitTrial('thap_bat_dong_nhan')
    expect(shaolinTrial.ok).toBe(true)
    expect(session.retreatSectExitTrial().ok).toBe(true)
    expect(session.getActiveSectExitTrial()).toBeNull()

    // 4) PvE Escort Convoy (R11-A): pauses off-route, 0 Silver deposit, spawns live ambush bandits on roadZoneId, and debits 25 Hoat Luc only on completion
    const fundedConvoySlices = session.getDetachedSlices()
    if (fundedConvoySlices.equipment) fundedConvoySlices.equipment.silver = Math.max(fundedConvoySlices.equipment.silver, 200)
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 5_000, slices: fundedConvoySlices }, nowMs() + 5_000)
    const energyBefore = session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.activityEnergy
    const silverBefore = session.getDetachedSlices().equipment!.silver
    const startConvoy = session.startEscortConvoy('convoy_tier_normal')
    expect(startConvoy.ok).toBe(true)
    expect(startConvoy.state?.status).toBe('in_progress')
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverBefore)
    expect(session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.activityEnergy).toBe(energyBefore)

    // Still in homestead (NOT on road_so_cap_giang_nam) -> cart MUST NOT advance!
    session.worldActivities.stepTick(4.0, nowMs() + 6_000)
    expect(session.getActiveEscortConvoy()?.progress01).toBe(0)

    // Move onto road_so_cap_giang_nam -> cart advances, spawns live 3D ambush bandits, clears via bridge!
    const roadSlices = session.getDetachedSlices()
    roadSlices.world.currentZoneId = 'road_so_cap_giang_nam'
    roadSlices.world.position = { x: 2500, y: 1125 }
    if (roadSlices.equipment) roadSlices.equipment.silver = silverBefore
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 7_000, slices: roadSlices }, nowMs() + 7_000)
    const startOnRoad = session.startEscortConvoy('convoy_tier_normal')
    expect(startOnRoad.ok).toBe(true)

    let sawLiveBanditIn3d = false
    for (let i = 0; i < 60; i += 1) {
      const snap = session.worldActivities.convoyEscort.getSnapshot()
      if (snap.status === 'completed') break
      if (snap.ambushActive) {
        if (session.combatRuntime.hasDynamicActorsWithTag('convoy_escort')) sawLiveBanditIn3d = true
        for (const b of session.worldActivities.convoyEscort.getActiveBanditUnits()) {
          if (b.entity.alive) {
            hitCb.onDynamicActorDamaged?.({
              tag: 'convoy_escort',
              target: { id: b.id, combatEntity: b.entity } as never,
              rawDamage: b.entity.maxHp + 500,
              hpDamage: b.entity.maxHp + 500,
              killerId: 'player',
              nowMs: nowMs() + 8_000 + i * 2000,
            })
          }
        }
      }
      session.worldActivities.stepTick(2.0, nowMs() + 8_000 + i * 2000)
    }
    expect(sawLiveBanditIn3d).toBe(true)
    const finalEscort = session.getActiveEscortConvoy()
    expect(finalEscort?.status).toBe('completed')
    expect(finalEscort?.silverPayout).toBe(180)
    const silverAfter = session.getDetachedSlices().equipment!.silver
    expect(silverAfter).toBe(silverBefore + 180)
    session.getActiveEscortConvoy()
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverAfter)
  })

  it('idempotently claims Chapter 0 Prologue milestones and executes 5-Port NPC gift/spar/impart cleanly', () => {
    const { session, nowMs } = createCreatedSession()

    // PROLOGUE_01 (equip_main_xinfa) is ready immediately after character creation!
    const beforeClaim = session.getDetachedSlices()
    const silverBefore = beforeClaim.equipment!.silver
    const insightBefore = beforeClaim.player.insightCurrent
    const herbBefore = beforeClaim.equipment!.materials.cam_thao ?? 0

    const claim1 = session.claimPrologueMilestone('PROLOGUE_01')
    expect(claim1).toEqual({ ok: true })
    const afterClaim = session.getDetachedSlices()
    expect(afterClaim.equipment!.silver).toBe(silverBefore + 80)
    expect(afterClaim.player.insightCurrent).toBe(insightBefore + 60)
    expect(afterClaim.equipment!.materials.cam_thao).toBe(herbBefore + 3)

    // Second claim is idempotently rejected
    expect(session.claimPrologueMilestone('PROLOGUE_01')).toEqual({
      ok: false,
      reason: 'prologue_step_already_claimed',
    })

    // 5-Port NPC interactions: gift consumes material if present & persists affinity, spar & impart validate cleanly
    const prepSlices = session.getDetachedSlices()
    prepSlices.equipment!.materials.tam_that = 2
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: prepSlices }, nowMs())

    const gift1 = session.interactNpcPort({ kind: 'gift', npcId: 'npc_gia_hung_thieu_lam_envoy', itemId: 'tam_that' })
    expect(gift1.ok).toBe(true)
    expect(gift1.affinity).toBe(18)
    expect(session.getDetachedSlices().equipment!.materials.tam_that).toBe(1)

    const gift2 = session.interactNpcPort({ kind: 'gift', npcId: 'npc_gia_hung_thieu_lam_envoy', itemId: 'tam_that' })
    expect(gift2.ok).toBe(true)
    expect(gift2.affinity).toBe(36)
    expect(session.getDetachedSlices().equipment!.materials.tam_that).toBe(0)
    expect(session.getNpcAffinity('npc_gia_hung_thieu_lam_envoy')).toBe(36)

    // P0-5: Gifting with 0 owned materials MUST fail without awarding affinity!
    const giftEmpty = session.interactNpcPort({ kind: 'gift', npcId: 'npc_gia_hung_thieu_lam_envoy', itemId: 'tam_that' })
    expect(giftEmpty.ok).toBe(false)
    expect(giftEmpty.reason).toBe('insufficient_gift_item')
    expect(session.getNpcAffinity('npc_gia_hung_thieu_lam_envoy')).toBe(36)

    // P2-1: Dialogue affinity persists cleanly via DuongThanhModule once per nodeId!
    const dlg1 = session.recordNpcDialogueAffinityOnce('npc_gia_hung_thieu_lam_envoy', 'sect_gate_phat_dao', 8)
    expect(dlg1).toEqual({ ok: true, applied: true, npcId: 'npc_gia_hung_thieu_lam_envoy', affinity: 44, affinityDelta: 8 })
    const dlg2 = session.recordNpcDialogueAffinityOnce('npc_gia_hung_thieu_lam_envoy', 'sect_gate_phat_dao', 8)
    expect(dlg2).toEqual({ ok: true, applied: false, npcId: 'npc_gia_hung_thieu_lam_envoy', affinity: 44, affinityDelta: 0 })
    expect(session.getGrantedNpcDialogueNodeIds('npc_gia_hung_thieu_lam_envoy')).toContain('sect_gate_phat_dao')

    // Friendly 1-HP spar spawns a live non-lethal opponent in WorldCombatRuntime
    const sparRes = session.interactNpcPort({ kind: 'spar', npcId: 'npc_gia_hung_thieu_lam_envoy' })
    expect(sparRes.ok).toBe(true)
    expect(sparRes.sparRequest?.stopAtHp).toBe(1)
    expect(session.combatRuntime.hasDynamicActorsWithTag('npc_spar')).toBe(true)

    // Affinity >= 20 alone is blocked until joining matching sect (thieu_lam) -> sect_mismatch!
    const deniedImpart = session.interactNpcPort({
      kind: 'impart',
      npcId: 'npc_gia_hung_thieu_lam_envoy',
      scrollId: 'thieu_lam_thien_tong_van_thu',
    })
    expect(deniedImpart.ok).toBe(false)
    expect(deniedImpart.reason).toBe('impart_condition_unmet')

    // After clearing spar & joining thieu_lam at Shaolin HQ, rank-0 starter is auto-imparted on enroll
    // (so envoy offer rejects cleanly as scroll_already_owned while Vo Dang remains blocked; merchant envoy imparts fresh scroll cleanly).
    const joinShaolinSlices = session.getDetachedSlices()
    joinShaolinSlices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    joinShaolinSlices.equipment!.materials.lua_tuyet = 3
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 500, slices: joinShaolinSlices }, nowMs() + 500)
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'tuc_gia').ok).toBe(true)
    const deniedVoDangImpart = session.interactNpcPort({
      kind: 'impart',
      npcId: 'npc_gia_hung_thieu_lam_envoy',
      scrollId: 'vo_dang_noi_dan_tam_phap',
    })
    expect(deniedVoDangImpart.ok).toBe(false)
    const dupEnrollImpart = session.interactNpcPort({
      kind: 'impart',
      npcId: 'npc_gia_hung_thieu_lam_envoy',
      scrollId: 'thieu_lam_thien_tong_van_thu',
    })
    expect(dupEnrollImpart.ok).toBe(false)
    expect(dupEnrollImpart.reason).toBe('scroll_already_owned')

    for (let i = 0; i < 3; i += 1) {
      expect(session.interactNpcPort({ kind: 'gift', npcId: 'npc_gia_hung_merchant', itemId: 'lua_tuyet' }).ok).toBe(true)
    }
    const merchantImpart = session.interactNpcPort({
      kind: 'impart',
      npcId: 'npc_gia_hung_merchant',
      scrollId: 'giang_ho_huyen_am_tieu_phap',
    })
    expect(merchantImpart.ok).toBe(true)
    const xinfa = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfa.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')
    expect(xinfa.ownedScrollIds).toContain('giang_ho_huyen_am_tieu_phap')
  })

  it('triggers M6 golden_boss_contribute on live Golden World Boss hits and assassin_complete on live target defeat (Tier 3 on combat road)', () => {
    const { session, nowMs } = createCreatedSession()
    expect(resolveAssassinTierLocator(3).zoneId).toBe('road_hiem_dia_tay_nam')
    expect(session.getM6Snapshot().goldenWorldBosses.find((b) => b.bossId === 'boss_gold_earth')?.zoneId).toBe('sect_vo_dang')

    // 1) Golden World Boss live hits accumulate weeklyWorldBossDamage cleanly WITHOUT emitting a 1-hit chest offer;
    // PendingBattleRewardOffer emits ONLY on boss kill with zero double-counting!
    const cb = session.combatRuntime.activityBridge.getCallbacks()!
    const mockBoss = {
      combatEntity: { alive: false },
      id: 'spawn_world_boss_gold_metal__0',
      spawnSpec: { spawnId: 'spawn_world_boss_gold_metal', zoneId: 'sect_tung_son_thieu_lam', templateId: 'boss_gold_metal', tier: 'boss' },
    } as never
    cb.onWorldEnemyHit?.({ target: mockBoss, hpDamage: 450, nowMs: nowMs() })
    cb.onWorldEnemyHit?.({ target: mockBoss, hpDamage: 550, nowMs: nowMs() + 500 })
    const m6MidFight = session.getM6Snapshot()
    expect(m6MidFight.dungeonReward.weeklyWorldBossDamage).toBe(1_000)
    expect(m6MidFight.dungeonReward.pendingOffers.filter((o) => o.sourceKind === 'golden_world_boss')).toHaveLength(0)

    cb.onWorldEnemyDefeated?.({ target: mockBoss, killerId: 'player', nowMs: nowMs() + 900 })
    cb.onWorldEnemyDefeated?.({ target: mockBoss, killerId: 'player', nowMs: nowMs() + 950 })
    const m6AfterBoss = session.getM6Snapshot()
    expect(m6AfterBoss.dungeonReward.weeklyWorldBossDamage).toBe(1_000)
    expect(m6AfterBoss.dungeonReward.pendingOffers.filter((o) => o.sourceKind === 'golden_world_boss')).toHaveLength(1)

    // 2) Active Assassin Contract completes automatically when matching live target is defeated
    expect(session.performM6Action({ kind: 'assassin_accept', zoneTierIndex: 3 }).ok).toBe(true)
    const mockTier3Target = {
      combatEntity: { alive: false },
      id: 'boss_road_hiem_dia__0',
      spawnSpec: { spawnId: 'boss_road_hiem_dia', zoneId: 'road_hiem_dia_tay_nam', templateId: 'boss_tam_ma_tong_su', tier: 'boss' },
    } as never
    cb.onWorldEnemyDefeated?.({ target: mockTier3Target, killerId: 'player', nowMs: nowMs() + 1_000 })
    const m6AfterAssassin = session.getM6Snapshot()
    expect(m6AfterAssassin.dungeonReward.activeAssassinContract).toBeNull()
    expect(m6AfterAssassin.dungeonReward.pendingOffers.some((o) => o.sourceKind === 'assassin_boss')).toBe(true)
  })

  it('enforces ~0.35s rest stand-up hold on move without sliding, and instant-cancels rest hold on cast_skill', () => {
    const { session, advanceMs } = createCreatedSession(1_760_700_000_000)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true })
    expect(session.getSnapshot().player.isResting).toBe(true)

    const startX = session.getSnapshot().player.x
    const startY = session.getSnapshot().player.y
    session.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    expect(session.getSnapshot().player.isResting).toBe(false)

    // Hold duration (0.20s < 0.35s): stands in place cleanly with zero ground sliding
    advanceMs(200)
    session.stepFrame(200)
    expect(session.getSnapshot().player.x).toBeCloseTo(startX, 3)
    expect(session.getSnapshot().player.y).toBeCloseTo(startY, 3)

    // Once 0.35s elapses, continuous directional steering moves hero forward
    advanceMs(250)
    session.stepFrame(250)
    expect(session.getSnapshot().player.x).toBeGreaterThan(startX + 1)

    // Also test move_to from rest holds XZ locomotion for ~0.35s without ground sliding, and [Space] agile force-cancels rest hold immediately
    session.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 0 })
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true })
    expect(session.getSnapshot().player.isResting).toBe(true)
    const walkFromX = session.getSnapshot().player.x
    const walkFromY = session.getSnapshot().player.y
    session.dispatchCommand({ kind: 'move_to', target: { x: walkFromX + 200, y: walkFromY }, stopRadiusPx: 14 })
    expect(session.getSnapshot().player.isResting).toBe(false)
    advanceMs(200)
    session.stepFrame(200)
    expect(session.getSnapshot().player.x).toBeCloseTo(walkFromX, 3)
    advanceMs(250)
    session.stepFrame(250)
    expect(session.getSnapshot().player.x).toBeGreaterThan(walkFromX + 1)

    // Equip a [Space] Than Phap agile skill onto slot3, re-rest, and cast [Space]: clears rest + 0.35s hold immediately and dashes on cast
    session.dispatchKernelCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'vo_dang_the_van_tung' } })
    session.kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'sync_external_unlocks', payload: { skillIds: ['the_van_dap_khong'] } })
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: 'the_van_dap_khong' }).ok).toBe(true)
    session.dispatchCommand({ kind: 'stop_move' })
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true })
    const xBeforeAgile = session.getSnapshot().player.x
    expect(session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', steerDirection: { dx: 1, dy: 0 } })).toMatchObject({ ok: true })
    expect(session.getSnapshot().player.isResting).toBe(false)
    expect(session.getSnapshot().player.x).toBeGreaterThan(xBeforeAgile)
  })

  it('exposes zero-clone encounter/storyFlags accessors, shouldSkipKyNgoPoll, and drains Chu Thien cap / Xinfa feedback events', () => {
    const { session, advanceMs } = createCreatedSession(1_760_710_000_000)
    const sf = session.getStoryFlagsReadonly()
    expect(typeof sf).toBe('object')
    expect(session.getActiveKyNgoSpawnReadonly()).toBeNull()
    const enc = session.getActiveEncounterRenderInput()
    expect(enc).toHaveProperty('commonClaimedToday')
    expect(enc).toHaveProperty('activeRandom')
    expect(enc).toHaveProperty('serverWide')
    expect(enc.storyFlags).toBe(sf)
    expect(typeof session.shouldSkipKyNgoPoll()).toBe('boolean')

    // Drain any baseline events and verify Lv 1 -> 2 basic skill level-up, cast-threshold level-up, timed Xinfa study completion, and Chu Thien daily cap auto-stop
    session.drainUiFeedbackEvents()

    // 1) Lv 1 -> 2 basic skill upgrade via upgradeBasicSkill must emit basic_skill_leveled
    const xinfaBefore = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    const starterBasicId = xinfaBefore.learnedSkillIds.find((id) => id.startsWith('skill_basic_')) ?? 'skill_basic_quyen_phap'
    for (let i = 0; i < 100; i += 1) {
      session.kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'record_skill_cast', payload: { skillId: starterBasicId } })
    }
    const castEvents = session.drainUiFeedbackEvents()
    expect(castEvents.some((e) => e.kind === 'basic_skill_leveled' && e.skillId === starterBasicId && e.newLevel === 2)).toBe(true)

    // 2) Timed Xinfa study completion on stepFrame emits xinfa_node_unlocked with timedCompletion=true
    session.dispatchKernelCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 5_000 } })
    session.drainUiFeedbackEvents()
    const studyRes = session.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'co_ban_noi_cong',
      nodeId: 'cbnc_luyen_hinh',
    })
    expect(studyRes.ok).toBe(true)
    const activeJob = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.activeLearningJobs[0]
    expect(activeJob).toBeDefined()
    const waitMs = Math.max(2_000, (activeJob!.endsAtMs - 1_760_710_000_000) + 1_000)
    const waitSec = Math.ceil(waitMs / 1_000)
    for (let s = 0; s < waitSec; s += 1) {
      advanceMs(1_000)
      session.stepFrame(1_000)
    }
    const studyEvents = session.drainUiFeedbackEvents()
    expect(
      studyEvents.some((e) => e.kind === 'xinfa_node_unlocked' && e.scrollId === 'co_ban_noi_cong' && e.nodeId === 'cbnc_luyen_hinh' && e.timedCompletion),
    ).toBe(true)

    // 3) Chu Thien daily cap auto-stop pushes chu_thien_daily_cap_reached
    const slices = session.getDetachedSlices()
    slices.player.isCultivatingChuThien = false
    slices.player.onlineChuThienSecToday = 14_399
    slices.player.onlineChuThienUtcDay = Math.floor((1_760_710_000_000 + waitSec * 1_000) / 86_400_000)
    session.restoreAndSettle({ version: 3, savedAtMs: 1_760_710_000_000 + waitSec * 1_000, slices }, 1_760_710_000_000 + waitSec * 1_000)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true, chuThienToggled: true })
    for (let i = 0; i < 3; i += 1) {
      advanceMs(1_000)
      session.stepFrame(1_000)
    }
    const events = session.drainUiFeedbackEvents()
    expect(events.some((e) => e.kind === 'chu_thien_daily_cap_reached')).toBe(true)
  })

  it('teleports player into all 7 Bi Canh instances, enforces entry guards, prevents zone-follow zombies, and cleans up on victory/defeat/reload', () => {
    const { session, nowMs, advanceMs } = createCreatedSession(1_760_800_000_000, 'vo_gia', () => 0.1)

    // 1) All 7 dungeons transition currentZoneId -> dungeon_*, place player at arena entrance & enemies ahead in walkable formation.
    for (const dungeon of WUXIA_DUNGEONS_CATALOG) {
      const preSlices = session.getDetachedSlices()
      preSlices.world.currentZoneId = 'town_gia_hung'
      preSlices.world.position = { x: 2208, y: 1200 }
      preSlices.player.isCultivatingChuThien = true
      session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: preSlices }, nowMs())
      session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })

      const entered = session.enterDungeonArena(dungeon.dungeonId)
      expect(entered.ok).toBe(true)
      const arenaZone = getResolvedWorldZone(dungeon.dungeonId)!
      expect(session.getSnapshot().zoneId).toBe(dungeon.dungeonId)
      expect(session.getSnapshot().player.x).toBe(arenaZone.safeSpawn.x)
      expect(session.getSnapshot().player.y).toBe(arenaZone.safeSpawn.y)
      expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
      expect(session.getDetachedSlices().combat.autoCombatEnabled).toBe(false)
      expect(session.shouldSkipKyNgoPoll()).toBe(true)
      for (const e of session.getSnapshot().enemies) {
        expect(e.y).toBeLessThan(session.getSnapshot().player.y)
      }

      // Entry guard: cannot re-enter another dungeon while active inside an arena.
      expect(session.enterDungeonArena('dungeon_tang_kinh_cac')).toEqual({ ok: false, reason: 'dungeon_already_active' })

      const ret = session.retreatDungeonArena()
      expect(ret).toEqual({ ok: true, previousZoneId: 'town_gia_hung' })
      expect(session.getSnapshot().zoneId).toBe('town_gia_hung')
      expect(session.getSnapshot().player.x).toBe(2208)
      expect(session.getSnapshot().player.y).toBe(1200)
      expect(session.getActiveDungeonArena()).toBeNull()
      expect(session.getDetachedSlices().dungeonReward?.activeDungeonId).toBeNull()
      expect(session.combatRuntime.hasDynamicActorsWithTag('dungeon_arena')).toBe(false)
    }

    // Rest state cancels cleanly upon entering a Bi Canh instance.
    const restSlices = session.getDetachedSlices()
    restSlices.world.currentZoneId = 'town_gia_hung'
    restSlices.world.position = { x: 2208, y: 1200 }
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: restSlices }, nowMs())
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true }).ok).toBe(true)
    advanceMs(100)
    session.stepFrame(100)
    expect(session.getSnapshot().isResting).toBe(true)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    expect(session.getSnapshot().isResting).toBe(false)
    session.retreatDungeonArena()

    // 2) Real lethal combat death via applyEnemyDamageToPlayer + respawnPlayer + map switch leaves 0 dungeon zombies.
    const rdSlices = session.getDetachedSlices()
    rdSlices.world.currentZoneId = 'road_hiem_dia_tay_nam'
    rdSlices.world.position = { x: 1850, y: 1120 }
    if (rdSlices.equipment) rdSlices.equipment.silver = 250
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: rdSlices }, nowMs())
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    const liveEnemy = session.worldActivities.dungeonArena.getActiveUnits()[0]!
    const playerEntity = session.combatRuntime.getPlayerCombatEntity()!
    session.worldActivities.dungeonArena.applyEnemyDamageToPlayer(liveEnemy.id, playerEntity.maxHp + 9_999, nowMs() + 500)
    expect(session.getActiveDungeonArena()?.stage).toBe('defeat')
    expect(session.worldActivities.dungeonArena.getActiveUnits()).toEqual([])

    const respawnRes = session.respawnPlayer()
    expect(respawnRes).toEqual({ ok: true, destinationZoneId: 'road_hiem_dia_tay_nam' })
    expect(session.getSnapshot().zoneId).toBe('road_hiem_dia_tay_nam')
    expect(session.getDetachedSlices().equipment?.silver).toBe(250)
    expect(session.getActiveDungeonArena()).toBeNull()
    expect(session.combatRuntime.hasDynamicActorsWithTag('dungeon_arena')).toBe(false)
    expect(session.teleportToZone('town_gia_hung')).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })
    expect(session.combatRuntime.hasDynamicActorsWithTag('dungeon_arena')).toBe(false)

    // 3) Sect Exit reflect-death + respawn + map change leaves 0 Bronze Monk zombies on Du Tien Dao or Gia Hung.
    const tlSlices = session.getDetachedSlices()
    tlSlices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs(), slices: tlSlices }, nowMs())
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam').ok).toBe(true)
    expect(session.startSectExitTrial('thap_bat_dong_nhan').ok).toBe(true)
    const hitCb = session.combatRuntime.activityBridge.getCallbacks()!
    const monk = session.worldActivities.sectExitTrial.getActiveWaveUnits()[0]!
    const massiveSelfHit = session.combatRuntime.getPlayerCombatEntity()!.maxHp * 10
    hitCb.onDynamicActorDamaged?.({
      tag: 'sect_exit_trial',
      target: { id: monk.id, combatEntity: monk.entity } as never,
      rawDamage: massiveSelfHit,
      hpDamage: massiveSelfHit,
      killerId: 'player',
      nowMs: nowMs() + 900,
    })
    expect(session.worldActivities.sectExitTrial.getActiveWaveUnits()).toEqual([])
    expect(session.respawnPlayer()).toEqual({ ok: true, destinationZoneId: 'tieu_vien_gia_vien' })
    expect(session.combatRuntime.hasDynamicActorsWithTag('sect_exit_trial')).toBe(false)
    expect(session.teleportToZone('town_gia_hung')).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })
    expect(session.combatRuntime.hasDynamicActorsWithTag('sect_exit_trial')).toBe(false)

    // 3b) Sect Exit started in town_gia_hung auto-retreats if player unexpectedly switches to sect_tung_son_thieu_lam.
    expect(session.startSectExitTrial('thap_bat_dong_nhan').ok).toBe(true)
    expect(session.combatRuntime.hasDynamicActorsWithTag('sect_exit_trial')).toBe(true)
    const seMoveInternals = session as unknown as { slices: { world: { currentZoneId: string; position: { x: number; y: number } } } }
    seMoveInternals.slices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    seMoveInternals.slices.world.position = { ...getResolvedWorldZone('sect_tung_son_thieu_lam')!.safeSpawn }
    session.combatRuntime.resetZoneRuntime(
      getResolvedWorldZone('sect_tung_son_thieu_lam')!,
      session.getDetachedSlices().player,
      seMoveInternals.slices.world as never,
      session.getDetachedSlices().combat,
      nowMs() + 950,
    )
    session.worldActivities.syncDynamicActorsAfterZoneReset()
    expect(session.getActiveSectExitTrial()).toBeNull()
    expect(session.combatRuntime.hasDynamicActorsWithTag('sect_exit_trial')).toBe(false)

    // 4) Unexpected map change while active auto-abandons dungeon arena (0 zone-follow).
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    const mutableInternals = session as unknown as { slices: { world: { currentZoneId: string; position: { x: number; y: number } } } }
    mutableInternals.slices.world.currentZoneId = 'town_gia_hung'
    mutableInternals.slices.world.position = { x: 2208, y: 1200 }
    session.combatRuntime.resetZoneRuntime(
      getResolvedWorldZone('town_gia_hung')!,
      session.getDetachedSlices().player,
      mutableInternals.slices.world as never,
      session.getDetachedSlices().combat,
      nowMs() + 1_100,
    )
    session.worldActivities.syncDynamicActorsAfterZoneReset()
    expect(isDungeonInstanceZoneId(session.getSnapshot().zoneId)).toBe(false)
    expect(session.getActiveDungeonArena()).toBeNull()
    expect(session.combatRuntime.hasDynamicActorsWithTag('dungeon_arena')).toBe(false)
    expect(session.getDetachedSlices().dungeonReward?.activeDungeonId).toBeNull()

    // Also verify M7 snapshot handles dungeon_* instances cleanly without shard errors.
    expect(session.enterDungeonArena('dungeon_duoc_vuong_coc').ok).toBe(true)
    const m7InDungeon = session.getM7Snapshot()
    expect(m7InDungeon.currentZoneId).toBe('dungeon_duoc_vuong_coc')
    expect(m7InDungeon.shards).toEqual([])
    expect(m7InDungeon.nearbyPeers).toEqual([])
    expect(session.performM7Action({ kind: 'join_shard' })).toEqual({ ok: false, reason: 'feature_not_open_yet' })
    session.retreatDungeonArena()

    // 5) Entry guards reject dead / inCombat / active convoy / active Sect Exit trial.
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    session.retreatDungeonArena()

    // In combat guard (unconditional: attack live enemy in road_so_cap_giang_nam so isInCombat() === true):
    const cbtSlices = session.getDetachedSlices()
    cbtSlices.world.currentZoneId = 'road_so_cap_giang_nam'
    cbtSlices.world.position = { ...getResolvedWorldZone('road_so_cap_giang_nam')!.safeSpawn }
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 1_500, slices: cbtSlices }, nowMs() + 1_500)
    const targetMob = session.getSnapshot().enemies.find((e) => e.alive)
    expect(targetMob).toBeDefined()
    session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
    session.dispatchCommand({ kind: 'move_to', target: { x: targetMob!.x, y: targetMob!.y }, stopRadiusPx: 32 })
    for (let s = 0; s < 30; s += 1) {
      advanceMs(100)
      session.stepFrame(100)
    }
    session.dispatchCommand({ kind: 'select_target', actorId: targetMob!.id })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: targetMob!.x, y: targetMob!.y } })
    advanceMs(100)
    session.stepFrame(100)
    expect(session.isInCombat()).toBe(true)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac')).toEqual({ ok: false, reason: 'locked_in_combat' })
    const combatEnt = session.combatRuntime.getPlayerCombatEntity()!
    for (let c = 0; c < 12; c += 1) {
      advanceMs(1_000)
      session.stepFrame(1_000)
    }

    // Active convoy guard:
    const cvSlices = session.getDetachedSlices()
    cvSlices.equipment!.silver = 300
    cvSlices.world.currentZoneId = 'road_so_cap_giang_nam'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 10_000, slices: cvSlices }, nowMs() + 10_000)
    expect(session.startEscortConvoy('convoy_tier_normal').ok).toBe(true)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac')).toEqual({ ok: false, reason: 'convoy_blocks_dungeon' })
    session.abandonEscortConvoy()

    // Active Sect Exit Trial guard:
    const vdSlices = session.getDetachedSlices()
    vdSlices.world.currentZoneId = 'sect_vo_dang'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 11_000, slices: vdSlices }, nowMs() + 11_000)
    expect(session.startSectExitTrial('chan_vo_that_tiet').ok).toBe(true)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac')).toEqual({ ok: false, reason: 'activity_already_active' })
    session.retreatSectExitTrial()

    // Dead guard:
    session.triggerScriptedDefeat('test_guard', 'combat.defeatDock.subtitle')
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac')).toEqual({ ok: false, reason: 'player_not_alive' })
    session.respawnPlayer()

    // 6) Victory flow: stays in arena -> claim chest -> exit restores previousZoneId & stops polling (getActiveDungeonArena() === null).
    const vicSlices = session.getDetachedSlices()
    vicSlices.world.currentZoneId = 'town_gia_hung'
    vicSlices.world.position = { x: 2208, y: 1200 }
    vicSlices.player.realmId = 'innate'
    vicSlices.unitStatsV3!.realmId = 'innate'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 12_000, slices: vicSlices }, nowMs() + 12_000)
    expect(session.enterDungeonArena('dungeon_co_lo_ren').ok).toBe(true)
    const cb2 = session.combatRuntime.activityBridge.getCallbacks()!
    for (let wave = 0; wave < 3; wave += 1) {
      for (const unit of session.worldActivities.dungeonArena.getActiveUnits()) {
        cb2.onDynamicActorDamaged?.({
          tag: 'dungeon_arena',
          target: { id: unit.id, combatEntity: unit.entity } as never,
          rawDamage: unit.entity.maxHp + 999,
          hpDamage: unit.entity.maxHp + 999,
          killerId: 'player',
          nowMs: nowMs() + 13_000 + wave * 500,
        })
      }
    }
    expect(session.getSnapshot().zoneId).toBe('dungeon_co_lo_ren')
    expect(session.getActiveDungeonArena()?.stage).toBe('victory')
    expect(session.getSnapshot().enemies).toHaveLength(0)
    const offerId = session.getActiveDungeonArena()!.rewardOfferId!
    expect(session.performM6Action({ kind: 'reward_claim', offerId, tier: 1 }).ok).toBe(true)
    const leaveRes = session.retreatDungeonArena()
    expect(leaveRes).toEqual({ ok: true, previousZoneId: 'town_gia_hung' })
    expect(session.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(session.getActiveDungeonArena()).toBeNull()
    expect(combatEnt).toBeDefined()

    // 7) Live WorldCombatRuntime.tick 3-wave combat progression (real V3 combat -> Wave 2 -> Boss -> Victory with 0 zombies).
    const liveSlices = session.getDetachedSlices()
    liveSlices.world.currentZoneId = 'town_gia_hung'
    liveSlices.world.position = { x: 2208, y: 1200 }
    liveSlices.player.realmId = 'great_grandmaster'
    liveSlices.combat.lastHpRatio = 1
    liveSlices.combat.lastMpRatio = 1
    liveSlices.unitStatsV3!.realmId = 'great_grandmaster'
    liveSlices.unitStatsV3!.layer0BaseStats.tiLi = 280
    liveSlices.unitStatsV3!.layer0BaseStats.genGu = 260
    liveSlices.unitStatsV3!.layer0BaseStats.shenFa = 200
    liveSlices.unitStatsV3!.layer0BaseStats.neiLi = 180
    liveSlices.unitStatsV3!.layer0WeaponMasteries.quyen = 200
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs() + 12_500, slices: liveSlices }, nowMs() + 12_500)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    expect(session.getSnapshot().enemies.length).toBeGreaterThan(0)
    for (let tick = 0; tick < 200; tick += 1) {
      const arenaSnap = session.getActiveDungeonArena()
      if (!arenaSnap || arenaSnap.stage === 'victory' || arenaSnap.stage === 'defeat') break
      const liveTarget = session.getSnapshot().enemies.find((e) => e.alive)
      if (liveTarget) {
        session.dispatchCommand({ kind: 'move_to', target: { x: liveTarget.x, y: liveTarget.y + 30 }, stopRadiusPx: 36 })
        session.dispatchCommand({ kind: 'select_target', actorId: liveTarget.id })
        session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: liveTarget.x, y: liveTarget.y } })
      }
      advanceMs(100)
      session.stepFrame(100)
    }
    expect(session.getSnapshot().zoneId).toBe('dungeon_tang_kinh_cac')
    expect(session.getActiveDungeonArena()?.stage).toBe('victory')
    expect(session.combatRuntime.hasDynamicActorsWithTag('dungeon_arena')).toBe(false)
    expect(session.retreatDungeonArena().ok).toBe(true)
    expect(session.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(session.getActiveDungeonArena()).toBeNull()

    // 8) Save restore recovery from saved dungeon_* zone resets to tieu_vien_gia_vien cleanly.
    const dirtyEnv = session.saveNow()
    const dirtySlices = dirtyEnv.slices as unknown as ReturnType<SessionCoordinator['getDetachedSlices']>
    dirtySlices.world.currentZoneId = 'dungeon_vo_lam_loi_dai_tuan'
    dirtySlices.dungeonReward!.activeDungeonId = 'dungeon_vo_lam_loi_dai_tuan'
    const parsedDirty = parseAndValidateRestoreBundle(dirtyEnv)
    expect(parsedDirty.ok).toBe(true)
    expect(parsedDirty.slices?.world.currentZoneId).toBe('tieu_vien_gia_vien')
    expect(parsedDirty.slices?.dungeonReward.activeDungeonId).toBeNull()
  })
})
