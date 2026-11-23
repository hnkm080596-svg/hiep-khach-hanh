// Deterministic 120s (7,200 ticks @ 60Hz) headless M2 progression + combat soak test:
// exercises Sword Combat Box, Node Tree + Respec + Shared Passives, Body + Quan The + Ngu Can,
// Cross-Tier Set + Gems + Mount #7, Save/Reload parity, and Equipment-Suppressed Breakthrough Easter Egg.

import { describe, expect, it } from 'vitest'
import { QUAN_THE_REQUIRED_INSIGHT } from '@/core/body/QuanTheDiversion'
import { getRealmStandardCumulativeInsight } from '@/core/cultivation/CultivationSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator, type SessionSaveStoragePort } from '@/core/orchestration/SessionCoordinator'
import { GREAT_WISDOM_TALENT_ID, ORDINARY_APTITUDE_TALENT_ID } from '@/data/talents/talentPoolCatalog'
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

describe('simulation: 120s @ 60Hz deterministic M2 progression, equipment sets, and breakthrough soak', () => {
  it('runs 7,200 combat ticks with Sword Box, Nodes, Body, QuanThe, Training, Sets, Gems, Save parity, and Suppressed Breakthrough', () => {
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
    slices.equipment!.ownedGems['liet_tam'] = 2
    slices.equipment!.ownedGems['huyet_phach'] = 1
    slices.equipment!.bag.push(
      createEquipmentItemInstance({
        instanceId: 'soak_kp_helm',
        templateId: 'kp_helm_t0',
        nameKey: 'n',
        slotId: 'helmet',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
        setId: 'kinh_phong',
      }),
      createEquipmentItemInstance({
        instanceId: 'soak_kp_armor',
        templateId: 'kp_armor_t2',
        nameKey: 'n',
        slotId: 'armor',
        tierIndex: 2,
        rarity: 'epic',
        origin: 'crafted',
        setId: 'kinh_phong',
      }),
    )

    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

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
    expect(unlockPassive.unlockedPassiveId).toBe('passive_keen_edge')
    expect(session.equipPassive('passive_keen_edge').ok).toBe(true)

    // Respec and re-unlock to verify passive revocation & insight conservation.
    const respec = session.respecHeartMethodNodes('combat', 'thanh_phong_kiem_quyet')
    expect(respec.revokedPassiveIds).toContain('passive_keen_edge')
    expect(session.getDetachedSlices().progression!.equippedPassiveIds).toEqual([])
    expect(session.upgradeHeartMethodNode('combat', 'thanh_phong_kiem_quyet', 'tpkq_node_pierce').ok).toBe(true)
    expect(session.upgradeHeartMethodNode('combat', 'thanh_phong_kiem_quyet', 'tpkq_node_p_edge').ok).toBe(true)
    expect(session.equipPassive('passive_keen_edge').ok).toBe(true)

    // Pillar 2: Body Refinement + Ngu Can Training WWM stamina law.
    expect(session.advanceBodyRefinement().ok).toBe(true)
    const staminaBeforePractice = session.getDetachedSlices().player.staminaCurrent
    const practiceRes = session.runNguCanTraining('strength_stone', false)
    expect(practiceRes.status).toBe('failed')
    expect(practiceRes.staminaDeducted).toBe(0)
    expect(session.getDetachedSlices().player.staminaCurrent).toBe(staminaBeforePractice)

    const awardRes = session.runNguCanTraining('strength_stone', true)
    expect(awardRes.status).toBe('awarded')
    expect(awardRes.staminaDeducted).toBeGreaterThan(0)
    expect(awardRes.statGained).toBeGreaterThan(0)

    // Pillar 4: Equip 2-piece Cross-Tier Kinh Phong Set + Mount #7 + Gems.
    expect(session.buyFromMerchant('shop_postnatal_weapon_iron_blade', 'soak_w1').ok).toBe(true)
    expect(session.buyFromMerchant('shop_postnatal_mount_courier_steed', 'soak_m1').ok).toBe(true)
    expect(session.equipBagItem('soak_w1').ok).toBe(true)
    expect(session.equipBagItem('soak_m1').ok).toBe(true)
    expect(session.equipBagItem('soak_kp_helm').ok).toBe(true)
    expect(session.equipBagItem('soak_kp_armor').ok).toBe(true)
    expect(session.socketGem('weapon', 'liet_tam').ok).toBe(true)
    expect(session.socketGem('mount', 'liet_tam').ok).toBe(false)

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

    // Verify Quan The 40% diversion during offline restore.
    expect(session.toggleQuanThe(true)).toBe(true)
    const savedBeforeOffline = session.saveNow()
    wallMs += 4 * 3600 * 1000
    const reloaded = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: createMulberry32(0x4d32_534f),
    })
    const restoreRes = reloaded.restoreAndSettle(savedBeforeOffline, wallMs)
    expect(restoreRes.restored).toBe(true)
    const postProg = reloaded.getDetachedSlices().progression!
    expect(postProg.bodyChapters.quanTheProgress).toBeGreaterThan(0)
    expect(postProg.bodyChapters.quanTheProgress).toBeLessThanOrEqual(QUAN_THE_REQUIRED_INSIGHT)

    // Disable auto-combat and verify zero-penalty retreat + anchor preservation first.
    reloaded.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
    const anchorPos = { ...reloaded.getDetachedSlices().world.position }
    expect(reloaded.enterBreakthroughArena({ equipmentSuppressed: true }).accepted).toBe(true)
    const retreatSnap = reloaded.dispatchBreakthroughCommand({ kind: 'retreat' }, 0.016)
    expect(retreatSnap?.outcome.status).toBe('retreated')
    expect(retreatSnap?.outcome.zeroPenalty).toBe(true)
    expect(reloaded.getDetachedSlices().world.position).toEqual(anchorPos)

    // Pillar 3: Complete Equipment-Suppressed Breakthrough Arena (9 waves) -> Easter Egg transform + anchor restore.
    const entered = reloaded.enterBreakthroughArena({ equipmentSuppressed: true })
    expect(entered.accepted).toBe(true)

    let guard = 0
    while (reloaded.getBreakthroughArenaSnapshot() && guard < 400) {
      guard += 1
      const arena = reloaded.getBreakthroughArenaSnapshot()!
      if (arena.phase === 'mind_demon' && arena.expectedMindDemonSeal) {
        reloaded.dispatchBreakthroughCommand({ kind: 'channel_seal', seal: arena.expectedMindDemonSeal }, 0.05)
      }
      if (arena.phase === 'inner_fire' && arena.qiNodes[0]) {
        const dx = arena.qiNodes[0].x - arena.playerPosition.x
        const dy = arena.qiNodes[0].y - arena.playerPosition.y
        if (Math.hypot(dx, dy) > 10) {
          reloaded.dispatchBreakthroughCommand({ kind: 'move_direction', dx, dy }, 0.1)
        } else {
          reloaded.dispatchBreakthroughCommand({ kind: 'focus_ward_or_parry' }, 0.05)
        }
      }
      if (arena.phase === 'grandmaster_phantom' && arena.parryWindowRemainingSec > 0) {
        reloaded.dispatchBreakthroughCommand({ kind: 'focus_ward_or_parry' }, 0.05)
      }
      if (reloaded.getBreakthroughArenaSnapshot()) {
        reloaded.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'ultimate' }, 0.05)
      }
      if (reloaded.getBreakthroughArenaSnapshot()) {
        reloaded.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'special' }, 0.05)
      }
      if (reloaded.getBreakthroughArenaSnapshot()) {
        reloaded.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'auto' }, 0.05)
      }
      if (reloaded.getBreakthroughArenaSnapshot()) {
        monoMs += 200
        reloaded.stepFrame(200)
      }
    }

    const finalOutcome = reloaded.getLastBreakthroughOutcome()
    expect(finalOutcome?.status).toBe('victory')
    expect(finalOutcome?.nextRealmId).toBe('innate')
    expect(finalOutcome?.equipmentSuppressedCleared).toBe(true)

    const finalSlices = reloaded.getDetachedSlices()
    expect(finalSlices.player.realmId).toBe('innate')
    expect(finalSlices.world.position).toEqual(anchorPos)
    expect(finalSlices.world.savedOverworldAnchor).toBeUndefined()
    expect(finalSlices.progression!.activeBreakthroughCheckpoint).toBeUndefined()
    expect(finalSlices.progression!.selectedTalentIds).not.toContain(ORDINARY_APTITUDE_TALENT_ID)
    expect(finalSlices.progression!.selectedTalentIds).toContain(GREAT_WISDOM_TALENT_ID)
  }, 30_000)
})
