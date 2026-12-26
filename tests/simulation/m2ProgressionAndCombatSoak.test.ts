// Deterministic 120s (7,200 ticks @ 60Hz) headless M2 progression + combat soak test:
// exercises Sword Combat Box, Node Tree + Respec + Shared Passives, Body + Quan The + Ngu Can,
// Cross-Tier Blueprint/Mineral + Mount #7, Save/Reload parity, and Equipment-Suppressed Breakthrough Easter Egg.

import { describe, expect, it } from 'vitest'
import { MERIDIAN_IDS } from '@/core/body/BodyMeridiansV3'
import { getRealmStandardCumulativeInsight } from '@/core/cultivation/CultivationSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator, type SessionSaveStoragePort } from '@/core/orchestration/SessionCoordinator'
import { ORDINARY_APTITUDE_TALENT_ID } from '@/data/talents/talentPoolCatalog'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('simulation: 120s @ 60Hz deterministic M2 progression, equipment overhaul, and breakthrough soak', () => {
  it('runs 7,200 combat ticks with Sword Box, Nodes, Body, QuanThe, Training, Blueprints, Minerals, Save parity, and Suppressed Breakthrough', () => {
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    let persistedRaw: unknown | null = null
    const storage: SessionSaveStoragePort = {
      loadRaw: () => persistedRaw,
      saveRaw: (env) => {
        persistedRaw = structuredClone(env)
      },
    }

    const session = new SessionCoordinator({
      timeAuthority: clock,
      storage,
      random: createMulberry32(0x4d32_534f),
      autosaveIntervalSeconds: 60,
    })

    // Seed M2 inventory & insight cleanly via restoreAndSettle to verify full pipeline integration.
    const slices = session.getDetachedSlices()
    slices.progression!.ownedCultivationHeartMethodIds.push('cultivation_thanh_phong_tho_nap')
    slices.progression!.ownedCombatHeartMethodIds.push('thanh_phong_kiem_quyet')
    slices.progression!.ownedProfessionHeartMethodIds.push(
      'profession_kim_thiet_tuong',
      'profession_moc_lam_nong',
    )
    slices.progression!.selectedTalentIds = [ORDINARY_APTITUDE_TALENT_ID]
    slices.progression!.ordinaryAptitudeStarterSeedRolled = true
    slices.player.insightCurrent = 12_000
    slices.player.totalInsightGained = getRealmStandardCumulativeInsight('postnatal') + 12_000
    slices.player.combatExp = 1_000
    slices.equipment!.silver = 5_000
    slices.equipment!.materials.go_tho = 4
    slices.equipment!.materials.quang_sat = 10
    slices.equipment!.materials.than_cui = 10
    slices.equipment!.materials.bp_basic_weapon_postnatal = 1
    slices.equipment!.materials.han_thiet = 2
    slices.equipment!.bag.push(
      createEquipmentItemInstance({
        instanceId: 'soak_kp_helm',
        templateId: 'kp_helm_t0',
        nameKey: 'n',
        slotId: 'helmet',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
        tierOrigin: 'basic_blueprint',
        blueprintId: 'bp_basic_armor_postnatal',
        infusedMineralId: 'to_bang_tam',
      }),
      createEquipmentItemInstance({
        instanceId: 'soak_kp_armor',
        templateId: 'kp_armor_t0',
        nameKey: 'n',
        slotId: 'armor',
        tierIndex: 0,
        rarity: 'epic',
        origin: 'crafted',
        tierOrigin: 'masterwork_blueprint',
        blueprintId: 'bp_mw_o_kim_nhuyen_giap',
        blueprintPassiveId: 'ho_tam_nhuyen_giap',
      }),
      createEquipmentItemInstance({
        instanceId: 'soak_kp_armor_locked_gm',
        templateId: 'kp_armor_t2',
        nameKey: 'n',
        slotId: 'armor',
        tierIndex: 2,
        rarity: 'epic',
        origin: 'crafted',
        tierOrigin: 'basic_blueprint',
        blueprintId: 'bp_basic_armor_grandmaster',
      }),
    )

    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    // Pillar 1: equip cultivation & sword box, upgrade box, unlock node -> equip shared passive, test respec.
    expect(session.equipCultivationMethod('cultivation_thanh_phong_tho_nap').ok).toBe(true)
    expect(session.equipCombatBox('thanh_phong_kiem_quyet').ok).toBe(true)
    expect(session.upgradeCombatBoxLevel('thanh_phong_kiem_quyet').ok).toBe(true)
    expect(session.switchProfessionMethod('profession_kim_thiet_tuong').ok).toBe(true)
    expect(session.switchProfessionMethod('profession_moc_lam_nong').ok).toBe(true)
    const sameWeekSwitch = session.switchProfessionMethod('profession_kim_thiet_tuong')
    expect(sameWeekSwitch.ok).toBe(false)
    expect(sameWeekSwitch.reason).toBe('weekly_cooldown_active')
    expect(session.upgradeHeartMethodNode('combat', 'thanh_phong_kiem_quyet', 'tpkq_node_pierce').ok).toBe(true)
    const unlockPassive = session.upgradeHeartMethodNode(
      'combat',
      'thanh_phong_kiem_quyet',
      'tpkq_node_p_edge',
    )
    expect(unlockPassive.ok).toBe(true)
    expect(session.getDetachedSlices().progression!.unlockedPassiveIds).toContain('passive_keen_edge')

    // Respec and re-unlock to verify passive revocation & insight conservation.
    const respec = session.respecHeartMethodNodes('combat', 'thanh_phong_kiem_quyet')
    expect(respec.revokedPassiveIds).toContain('passive_keen_edge')
    expect(session.upgradeHeartMethodNode('combat', 'thanh_phong_kiem_quyet', 'tpkq_node_pierce').ok).toBe(true)
    expect(session.upgradeHeartMethodNode('combat', 'thanh_phong_kiem_quyet', 'tpkq_node_p_edge').ok).toBe(true)

    // Pillar 2: Body Refinement. P2 closed the legacy M2 Ngu Can training branch:
    // execNguCanTraining is a permanent stub returning 'failed' with zero cost/gain.
    expect(session.advanceBodyRefinement().ok).toBe(true)
    const staminaBeforePractice = session.getDetachedSlices().player.staminaCurrent
    const practiceRes = session.runNguCanTraining('strength_stone', false)
    expect(practiceRes.status).toBe('failed')
    expect(practiceRes.staminaDeducted).toBe(0)
    expect(session.getDetachedSlices().player.staminaCurrent).toBe(staminaBeforePractice)

    const awardRes = session.runNguCanTraining('strength_stone', true)
    expect(awardRes.status).toBe('failed')
    expect(awardRes.staminaDeducted).toBe(0)
    expect(awardRes.statGained).toBe(0)
    expect(session.getDetachedSlices().player.staminaCurrent).toBe(staminaBeforePractice)

    // Pillar 4: Equip Blueprint-forged & Mineral-infused gear + Linear Mount at Ma Phu + Realm Lock.
    expect(session.buyFromMerchant('shop_postnatal_weapon_iron_blade', 'soak_w1').ok).toBe(true)
    expect(session.upgradeMount({ bypassTownCheck: true }).ok).toBe(true)
    expect(session.equipBagItem('soak_w1').ok).toBe(true)
    expect(session.equipBagItem('soak_kp_helm').ok).toBe(true)
    expect(session.equipBagItem('soak_kp_armor').ok).toBe(true)
    expect(session.equipBagItem('soak_kp_armor_locked_gm')).toMatchObject({
      ok: false,
      reason: 'stat_requirement_unmet',
      statRequirement: {
        met: false,
        statKey: 'genGu',
        requiredValue: 60,
      },
    })
    expect(
      session.forgeEquipment({
        blueprintId: 'bp_basic_weapon_postnatal',
        weaponType: 'sword',
        mineralId: 'han_thiet',
        instanceId: 'soak_forged_bp',
      }).ok,
    ).toBe(true)

    // Run 7,200 ticks (120s @ 60Hz) in overworld combat with auto-combat + active skills.
    session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
    const dtMs = 1000 / 60
    for (let tick = 0; tick < 7_200; tick += 1) {
      monoMs += dtMs
      wallMs = 1_700_000_000_000 + Math.round(monoMs)
      const snap = session.stepFrame(dtMs)
      expect(Number.isFinite(snap.player.hp)).toBe(true)
      expect(Number.isFinite(snap.player.x)).toBe(true)
      expect(Number.isFinite(snap.player.y)).toBe(true)
      if (!snap.player.alive) session.dispatchCommand({ kind: 'respawn_player' })
      if (tick % 60 === 0 && snap.selectedTargetId) {
        const target = snap.enemies.find((e) => e.id === snap.selectedTargetId)
        if (target) {
          session.dispatchCommand({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: target.x, y: target.y } })
          session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: target.x, y: target.y } })
          session.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate', aimPoint: { x: target.x, y: target.y } })
        }
      }
    }
    // Scene10 (5400x3600) spaces west/east Son Tac camps ~2150px apart; 120s yields ~900+ EXP vs old 2000px map.
    expect(session.getSnapshot().combatExp).toBeGreaterThanOrEqual(800)

    // Verify 100% direct offline Insight settle via permanent co_ban_noi_cong Chu Thien/s (zero Quan The diversion).
    expect(session.getDetachedSlices().xinfaV3?.xinfaDeck.mainScrollId).toBe('co_ban_noi_cong')
    const preOfflineTotal = session.getDetachedSlices().player.totalInsightGained
    const savedBeforeOffline = session.saveNow()
    wallMs += 4 * 3600 * 1000
    const reloaded = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: createMulberry32(0x4d32_534f),
    })
    const restoreRes = reloaded.restoreAndSettle(savedBeforeOffline, wallMs)
    expect(restoreRes.restored).toBe(true)
    expect(reloaded.getDetachedSlices().player.totalInsightGained).toBeGreaterThan(preOfflineTotal)
    expect(reloaded.getDetachedSlices().progression?.bodyChapters.quanTheEnabled).toBe(false)

    // Pillar 3: Hit 6/6 Layer-0 sub-cap (16), complete Ch.1 & 8 meridians, enforce Dungeon/Boss gate, & trigger V3 Breakthrough.
    const anchorPos = { ...reloaded.getDetachedSlices().world.position }
    expect(
      reloaded.dispatchKernelCommand({
        moduleId: 'unit_stats_v3',
        action: 'credit_combat_exp',
        payload: { amount: 150_000 },
      }).ok,
    ).toBe(true)
    for (const statKey of ['tiLi', 'shenFa', 'genGu', 'neiLi', 'zhiJue', 'jingJue'] as const) {
      expect(
        reloaded.dispatchKernelCommand({
          moduleId: 'unit_stats_v3',
          action: 'train_layer0_stat',
          payload: { statKey, delta: 16 },
        }).ok,
      ).toBe(true)
    }
    for (const statKey of ['tiLi', 'shenFa', 'genGu', 'neiLi', 'zhiJue', 'jingJue'] as const) {
      expect(
        reloaded.dispatchKernelCommand({
          moduleId: 'unit_stats_v3',
          action: 'train_layer0_stat',
          payload: { statKey, delta: 125 },
        }).ok,
      ).toBe(true)
    }
    for (let step = 0; step < 24; step += 1) {
      expect(
        reloaded.dispatchKernelCommand({
          moduleId: 'body_meridians_v3',
          action: 'advance_chapter',
          payload: { chapter: 'toi_cot' },
        }).ok,
      ).toBe(true)
    }
    for (const meridianId of MERIDIAN_IDS) {
      expect(
        reloaded.dispatchKernelCommand({
          moduleId: 'body_meridians_v3',
          action: 'upgrade_meridian',
          payload: { meridianId, mode: 'full_rank' },
        }).ok,
      ).toBe(true)
    }
    const afterCultivation = reloaded.getDetachedSlices()
    // The same synthetic mid-game resources must no longer jump directly to the final realm.
    expect(afterCultivation.player.realmId).toBe('grandmaster')
    expect(afterCultivation.unitStatsV3?.realmId).toBe('grandmaster')
    expect(afterCultivation.world.position).toEqual(anchorPos)
    expect(afterCultivation.world.savedOverworldAnchor).toBeUndefined()
    expect(afterCultivation.progression!.activeBreakthroughCheckpoint).toBeUndefined()
    expect(afterCultivation.progression!.selectedTalentIds).toEqual([])
    expect(afterCultivation.progression!.pendingBreakthroughTalentChoices).toEqual([])
  }, 30_000)
})
