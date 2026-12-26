// Unit tests verifying all 7 Self-Explanatory V3 Owner UI Contracts & hot-unplugging resilience.

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { registerV3CoreModules } from '../kernel/registerV3CoreModules'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { buildV3OwnerUiContracts } from './v3UiContracts'

describe('7 Self-Explanatory V3 Owner UI Contracts (v3.1.1, Ch. #04)', () => {
  it('projects all 7 contracts cleanly from GameKernel and degrades gracefully when a module is unplugged', () => {
    const kernel = new GameKernel({ nowMs: () => 10_000 })
    registerV3CoreModules(kernel)

    const bundle = buildV3OwnerUiContracts({ kernel, nowMs: 10_000, worldMode: 'solo' })
    expect(bundle.schemaVersion).toBe(3)
    expect(bundle.hudHeaderAndPools.realmId).toBe('postnatal')
    expect(bundle.hudHeaderAndPools.realmTotalCap).toBe(300)
    expect(bundle.hudHeaderAndPools.restHotkeyLabel).toBe('[Z]')
    expect(bundle.hudHeaderAndPools.pools?.activityEnergyMax).toBe(360)
    expect(bundle.hudHeaderAndPools.pools?.cultivationSpiritMax).toBe(240)
    expect(bundle.hudHeaderAndPools.pools?.combatStaminaMax).toBe(480)
    expect(bundle.unitStats.assembled.maxHp).toBeGreaterThanOrEqual(450)
    expect(bundle.unitStats.assembled.tiLi).toBeGreaterThanOrEqual(1)
    expect(bundle.unitStats.assembled.genGu).toBeGreaterThanOrEqual(1)
    expect(bundle.unitStats.assembled.neiLi).toBeGreaterThanOrEqual(1)
    expect(bundle.unitStats.bodyAndMeridians).not.toBeNull()
    expect(bundle.xinfaAndSkillBar?.mainScrollId).toBe('co_ban_noi_cong')
    expect(bundle.xinfaAndSkillBar?.ownedScrollIds).toContain('co_ban_noi_cong')
    expect(bundle.duongThanh?.moodScore).toBe(85)
    expect(bundle.sixArtsHomestead?.homesteadLevel).toBe(1)
    expect(bundle.mingJi?.mainMingJiId).toBeNull()
    expect(bundle.skillBarHud).toHaveLength(4)
    expect(bundle.skillBarHud.map((s) => s.slotKey)).toEqual(['slot1', 'slot2', 'slot3', 'slot4'])
    expect(bundle.automaticRealm.resolvedRealmId).toBe('postnatal')
    expect(bundle.automaticRealm.achievedMilestones).toEqual(['postnatal'])
    expect(bundle.equipmentSectMarket.equipmentV3).not.toBeNull()
    expect(bundle.equipmentSectMarket.controlsSchema).toBe('qcbh_v3')
    expect(bundle.equipmentSectMarket.pveEscortOnly).toBe(true)
    expect(bundle.equipmentSectMarket.satKhiDormant).toBe(true)
    expect(bundle.equipmentSectMarket.consignmentTaxRate).toBe(0.1)
    expect(bundle.equipmentSectMarket.consignmentDepositRate).toBe(0.02)

    // Hot-unplug MingJi module -> bundle still builds cleanly with mingJi = null.
    expect(kernel.unregisterModule(MING_JI_MODULE_ID)).toBe(true)
    const afterUnplug = buildV3OwnerUiContracts({ kernel, nowMs: 11_000 })
    expect(afterUnplug.mingJi).toBeNull()
    expect(afterUnplug.unitStats.assembled.realmId).toBe('postnatal')
    expect(afterUnplug.skillBarHud).toHaveLength(4)
  })

  it('resolves real weapon lock, mpCost, and Guantong/Exchange bypass from skill catalog with zero slotQ', () => {
    let wallMs = 20_000
    const kernel = new GameKernel({ nowMs: () => wallMs })
    registerV3CoreModules(kernel)

    const learnTimed = (scrollId: string, nodeId: string) => {
      const start = kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'start_node_learning',
        payload: { scrollId, nodeId },
      })
      expect(start.ok, `start_node_learning failed for ${scrollId}/${nodeId}: ${start.reason}`).toBe(true)
      wallMs = (start.data?.job as { endsAtMs: number }).endsAtMs + 1_000
      kernel.step1Hz(1)
    }

    expect(
      kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 50_000 } }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 50_000 } }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'set_affiliation_and_talents',
        payload: { activeSectId: 'vo_dang' },
      }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'vo_dang_noi_dan_tam_phap' } }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'giang_ho_huyen_am_tieu_phap' } }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'bk_vd_thai_cuc_kiem' } }).ok,
    ).toBe(true)
    // Equip vo_dang_noi_dan_tam_phap (rou Heart Method) in Main, then learn yin skill (skill_gh_huyen_am_tieu_phap, amluat) -> offNaturePenalty = true, no [Q] parry.
    learnTimed('vo_dang_noi_dan_tam_phap', 'vdnd_root')
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'equip_main_scroll', payload: { scrollId: 'vo_dang_noi_dan_tam_phap' } }).ok,
    ).toBe(true)
    learnTimed('giang_ho_huyen_am_tieu_phap', 'ghhatp_root')
    learnTimed('giang_ho_huyen_am_tieu_phap', 'ghhatp_skill')
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'equip_skill', payload: { slotKey: 'slot1', skillId: 'skill_gh_huyen_am_tieu_phap' } }).ok,
    ).toBe(true)

    const bundleAmluat = buildV3OwnerUiContracts({ kernel, nowMs: wallMs + 500, equippedWeaponOverride: 'amluat' })
    const slot1Amluat = bundleAmluat.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(slot1Amluat.skillId).toBe('skill_gh_huyen_am_tieu_phap')
    expect(slot1Amluat.requiredWeaponTypes).toEqual(['amluat'])
    expect(slot1Amluat.castBlockReason).toBeNull()
    expect(slot1Amluat.offNaturePenalty).toBe(true)
    expect(bundleAmluat.skillBarHud.some((s) => s.slotKey === 'slotQ')).toBe(false)

    // Learn & equip bk_vd_thai_cuc_kiem (vo_dang_thai_cuc_kiem, rou, kiem) into slot1 -> weapon lock enforces kiem, zero slotQ emitted!
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_root')
    learnTimed('bk_vd_thai_cuc_kiem', 'bkvdtck_skill')
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'equip_skill', payload: { slotKey: 'slot1', skillId: 'vo_dang_thai_cuc_kiem' } }).ok,
    ).toBe(true)
    const bundleWrongWep = buildV3OwnerUiContracts({ kernel, nowMs: wallMs + 550, equippedWeaponOverride: 'dao' })
    const slot1Dao = bundleWrongWep.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(slot1Dao.castBlockReason).toBe('wrong_weapon')
    expect(bundleWrongWep.skillBarHud.some((s) => s.slotKey === 'slotQ')).toBe(false)

    const bundleKiem = buildV3OwnerUiContracts({ kernel, nowMs: wallMs + 600, equippedWeaponOverride: 'kiem' })
    const slot1Kiem = bundleKiem.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(slot1Kiem.castBlockReason).toBeNull()
    expect(slot1Kiem.offNaturePenalty).toBe(false)
    expect(bundleKiem.skillBarHud.some((s) => s.slotKey === 'slotQ')).toBe(false)

    // Dynamic extraMpReductionBySlot (e.g., Tat Phong Luu Anh -25%) + 50% hard cap & talentMpMultiplierBySlot
    // Base vo_dang_thai_cuc_kiem = 22 MP -> with 25% extra discount = ceil(22 * 0.75) = 17 MP; with 60% clamped to 50% = 11 MP.
    const lowWithoutExtra = buildV3OwnerUiContracts({
      kernel,
      nowMs: wallMs + 650,
      equippedWeaponOverride: 'kiem',
      currentMp: 17,
    })
    expect(lowWithoutExtra.skillBarHud.find((s) => s.slotKey === 'slot1')?.castBlockReason).toBe('low_mp')

    const readyWithExtra = buildV3OwnerUiContracts({
      kernel,
      nowMs: wallMs + 650,
      equippedWeaponOverride: 'kiem',
      currentMp: 17,
      extraMpReductionBySlot: { slot1: 0.25 },
    })
    const slot1Dynamic = readyWithExtra.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(slot1Dynamic.effectiveMpCost).toBe(17)
    expect(slot1Dynamic.castBlockReason).toBeNull()

    const cappedAt50 = buildV3OwnerUiContracts({
      kernel,
      nowMs: wallMs + 650,
      equippedWeaponOverride: 'kiem',
      currentMp: 11,
      extraMpReductionBySlot: { slot1: 0.8 },
    })
    expect(cappedAt50.skillBarHud.find((s) => s.slotKey === 'slot1')?.effectiveMpCost).toBe(11)
    expect(cappedAt50.skillBarHud.find((s) => s.slotKey === 'slot1')?.castBlockReason).toBeNull()
  })
})
