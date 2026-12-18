// Comprehensive unit & integration tests covering all 14 Wuxia v3.4 Heart Method realtime passive kits.

import { describe, expect, it } from 'vitest'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { computeEffectiveMpCost } from './WeaponCastValidator'
import { evaluateXinfaDefensiveModifiers, evaluateXinfaPostHitEffects, evaluateXinfaTickRegen } from './XinfaCombatEffectsV3'
import {
  computePureChuThienRatio,
  hasCoBanOutOfCombatRegenX2,
  hasThienTamMissingHpRegen,
} from './XinfaPassiveRuntimeTypesV34'
import { XinfaPassiveRuntimeV34 } from './XinfaPassiveRuntimeV34'

describe('Wuxia v3.4 All 14 Heart Method Realtime Passive Kits (XinfaPassiveRuntimeV34)', () => {
  it('#1 co_ban_noi_cong: Co Ban Tho Nap (+10 + 1% HP, OOC x2) & Boi Nguyen (+6 + 1.5% MP, -10% Origin Basic MP without double-sub)', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['psv_co_ban', 'psv_boi_nguyen']
    expect(evaluateXinfaTickRegen({ activePassiveIds: passives })).toEqual({
      flatHpRegenPerTick: 10,
      flatMpRegenPerTick: 6,
    })
    expect(hasCoBanOutOfCombatRegenX2(passives)).toBe(true)

    const originDiscount = rt.computeExtraAutoMpDiscount({ activePassiveIds: passives, isOriginBasicSkill: true })
    const nonOriginDiscount = rt.computeExtraAutoMpDiscount({ activePassiveIds: passives, isOriginBasicSkill: false })
    expect(originDiscount).toBeCloseTo(0.1, 4)
    expect(nonOriginDiscount).toBe(0)

    // Verify zero double-subtraction in computeEffectiveMpCost (10 MP with 10% reduction -> exact 9, not 8!).
    expect(computeEffectiveMpCost(10, 0.1)).toBe(9)
    expect(computeEffectiveMpCost(20, 0.5)).toBe(10)
    // Hard -50% MP cost floor: even 0.80 reduction caps at 50% (20 -> 10).
    expect(computeEffectiveMpCost(20, 0.8)).toBe(10)
  })

  it('#2 thieu_lam_thien_tong_van_thu: Thien Tam Khi Lieu (missing HP + 1.2s ICD auto heal/MP) & La Han Dinh Than (5 stacks +2% AS/-2% DR, 4s)', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_thien_tam_khi_lieu', 'passive_tl_la_han_dinh_than']
    expect(hasThienTamMissingHpRegen(passives)).toBe(true)

    // Hit 1 triggers 1.5% MaxHP + 2% MaxMP heal and 1 stack Thien Dinh.
    const hit1 = rt.onPlayerHitLanded({
      activePassiveIds: passives,
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
    })
    expect(hit1.healHp).toBe(15)
    expect(hit1.restoreMp).toBe(4)

    // Immediate Hit 2..6 inside 1.2s ICD: 0 heal, stacks cap at 5 (+10% AS, -10% DR).
    for (let i = 0; i < 6; i += 1) {
      const h = rt.onPlayerHitLanded({
        activePassiveIds: passives,
        skillSlotId: 'auto',
        targetId: 'e1',
        isCrit: false,
        multiHitTriggered: false,
        multiHitIcdSec: 1.5,
        playerMaxHp: 1000,
        playerMaxMp: 200,
      })
      expect(h.healHp).toBe(0)
      expect(h.restoreMp).toBe(0)
    }
    expect(rt.getThienDinhStacks()).toBe(5)
    const mods5 = rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 1, playerHasWard: false })
    expect(mods5.find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.1, 4)
    expect(mods5.find((m) => m.stat === 'finalDamageReductionPercent')?.percent).toBeCloseTo(0.1, 4)

    // Step 1.3s -> ICD clears, next hit heals again; step 4.1s -> Thien Dinh decays to 0.
    rt.step({ dtSec: 1.3, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    const hitAfterIcd = rt.onPlayerHitLanded({
      activePassiveIds: passives,
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
    })
    expect(hitAfterIcd.healHp).toBe(15)
    rt.step({ dtSec: 4.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(rt.getThienDinhStacks()).toBe(0)
  })

  it('#3 thieu_lam_kim_chung_trao: 15% Ward on combat enter, 10s unhit / 14s CD reform, +12% Ext while Ward > 0, 15% reflect & Ward-break AoE (NEVER on [Q])', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_hoanh_luyen_kim_chung', 'passive_tl_kim_cang_no_muc']

    // Entering combat grants 15% MaxHP Ward.
    const enterOut = rt.step({ dtSec: 0.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(enterOut.grantWard).toBe(150)

    // While Ward > 0, +12% External Damage.
    const modsWard = rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 1, playerHasWard: true })
    expect(modsWard.find((m) => m.stat === 'externalDamageFlat')?.percent).toBeCloseTo(0.12, 4)
    expect(rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 1, playerHasWard: false })).toHaveLength(0)

    // 15% passive damage reflection in defensive modifiers.
    expect(evaluateXinfaDefensiveModifiers({ defenderPassiveIds: passives, incomingPianxiang: 'gang' }).thornsReflectFraction).toBeCloseTo(0.15, 4)

    // [Q] Parry does NOT trigger Kim Cang shockwave even if wardBrokeNow=true.
    const parryBreak = rt.onPlayerDamaged({
      activePassiveIds: passives,
      wardBrokeNow: true,
      wasParry: true,
      playerCurrentHp: 800,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 80,
    })
    expect(parryBreak.wardBreakShockwaveDamage).toBe(0)

    // True Ward break triggers genGu-scaled AoE shockwave + stagger with 6s ICD.
    const realBreak = rt.onPlayerDamaged({
      activePassiveIds: passives,
      wardBrokeNow: true,
      wasParry: false,
      playerCurrentHp: 800,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 80,
    })
    expect(realBreak.wardBreakShockwaveDamage).toBe(Math.round(30 + 80 * 4.5))
    expect(realBreak.wardBreakShockwaveRadiusPx).toBe(135)
    expect(realBreak.wardBreakStaggerSec).toBeCloseTo(0.6, 4)

    // Second Ward break inside 6s ICD does not trigger shockwave.
    const blockedBreak = rt.onPlayerDamaged({
      activePassiveIds: passives,
      wardBrokeNow: true,
      wasParry: false,
      playerCurrentHp: 750,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 80,
    })
    expect(blockedBreak.wardBreakShockwaveDamage).toBe(0)

    // 10s unhit reforms 15% Ward and puts 14s reform CD on timer.
    expect(rt.step({ dtSec: 9.5, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 }).grantWard).toBe(0)
    expect(rt.step({ dtSec: 0.6, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 }).grantWard).toBe(150)
    expect(rt.step({ dtSec: 11.0, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 }).grantWard).toBe(0)
    expect(rt.step({ dtSec: 3.5, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 }).grantWard).toBe(150)
  })

  it('#4 thieu_lam_cuu_duong_cong: -18% Yin/Poison (incl. poison hazards), 4% MP on hit (1.2s ICD), MP>=50% +14% dmg/+10% AS, <35% HP save + cleanse (22s CD)', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_thanh_phong_phat_son', 'passive_tl_lang_gia_cuu_duong']

    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: passives, incomingPianxiang: 'gang', isPoisonHazard: true, playerMpRatio: 0.8 }).damageMultiplier).toBeCloseTo(0.82, 4)
    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: passives, incomingPianxiang: 'yin', playerMpRatio: 0.8 }).damageMultiplier).toBeCloseTo(0.82, 4)

    const preHighMp = rt.evaluatePreHit({ activePassiveIds: passives, skillSlotId: 'auto', skillPianxiang: 'yang', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 0.6 })
    const preLowMp = rt.evaluatePreHit({ activePassiveIds: passives, skillSlotId: 'auto', skillPianxiang: 'yang', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 0.4 })
    expect(preHighMp.extraTotalDamagePct).toBeCloseTo(0.14, 4)
    expect(preLowMp.extraTotalDamagePct).toBe(0)
    expect(rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 0.6, playerHasWard: false }).find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.1, 4)

    const dmgLowHp = rt.onPlayerDamaged({
      activePassiveIds: passives,
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 300,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 40,
    })
    expect(dmgLowHp.restoreMp).toBe(8)
    expect(dmgLowHp.healHp).toBe(180)
    expect(dmgLowHp.cleanseSlowAndPoison).toBe(true)

    // Inside 22s CD, second <35% HP hit does not re-trigger save heal.
    rt.step({ dtSec: 10, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    const dmgInsideCd = rt.onPlayerDamaged({
      activePassiveIds: passives,
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 250,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 40,
    })
    expect(dmgInsideCd.healHp).toBe(0)
    expect(dmgInsideCd.cleanseSlowAndPoison).toBe(false)
    expect(dmgInsideCd.restoreMp).toBe(8)
  })

  it('#5 thieu_lam_dich_can_kinh: full debuff/poison immunity, Ban Nhuoc -4%x3 def shred, Tay Tuy Bat Hoai 30% Phat Quang AoE, 0 EXCHANGE_PIANXIANG', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_dich_can_tay_tuy', 'passive_tl_ban_nhuoc_pha_chuong', 'passive_tl_tay_tuy_bat_hoai']

    const inc = rt.evaluateIncomingDamageModifiers({ activePassiveIds: passives, incomingPianxiang: 'du', isPoisonHazard: true, playerMpRatio: 1 })
    expect(inc.immuneToPoisonHazard).toBe(true)
    expect(inc.immuneToSlowAndShred).toBe(true)
    expect(inc.immuneToColdPoisonAttackSlow).toBe(true)

    // 4 consecutive [Auto] hits stack Ban Nhuoc shred up to 3 stacks = 12% def shred.
    let lastShred = 0
    for (let i = 0; i < 4; i += 1) {
      lastShred = rt.onPlayerHitLanded({
        activePassiveIds: passives,
        skillSlotId: 'auto',
        targetId: 'boss1',
        isCrit: false,
        multiHitTriggered: false,
        multiHitIcdSec: 1.5,
        playerMaxHp: 1000,
        playerMaxMp: 200,
      }).applyDefShredFraction
    }
    expect(rt.getBanNhuocStacks('boss1')).toBe(3)
    expect(lastShred).toBeCloseTo(0.12, 4)

    // Tay Tuy Bat Hoai radiates 30% Phat Quang AoE shockwave on [Auto] hit.
    const post = evaluateXinfaPostHitEffects({ attackerPassiveIds: passives, finalDamage: 300 })
    expect(post.splashDamage).toBe(90)
    expect(post.splashRadiusPx).toBe(115)
  })

  it('#6 vo_dang_noi_dan_tam_phap & #7 vo_dang_cuu_duong_cong: Agile/Dodge Thanh Hu burst + Mien Ly MP scaling + So Duong MP/Ward', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const ndPassives = ['passive_vd_noi_dan_dieu_tuc', 'passive_vd_thanh_hu_linh_bo']
    const castOut = rt.onPlayerCastStarted({ slotId: 'agile', castGroupId: 'cg_ag1', activePassiveIds: ndPassives, playerMaxMp: 200 })
    expect(castOut.restoreMp).toBe(10)
    const mods = rt.buildLiveCombatStatModifiers({ activePassiveIds: ndPassives, playerMpRatio: 1, playerHasWard: false })
    expect(mods.find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.15, 4)
    expect(mods.find((m) => m.stat === 'moveSpeedMultiplier')?.percent).toBeCloseTo(0.12, 4)
    // Dodge inside 4s ICD does NOT double-restore MP.
    expect(rt.onPlayerDodgedOrParried({ kind: 'dodge', activePassiveIds: ndPassives, playerMaxHp: 1000, playerMaxMp: 200 }).restoreMp).toBe(0)

    const cdPassives = ['passive_vd_mien_ly_tang_cham', 'passive_vd_so_duong_ho_khi']
    expect(rt.evaluatePreHit({ activePassiveIds: cdPassives, skillSlotId: 'auto', skillPianxiang: 'yang', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 0.8 }).extraTotalDamagePct).toBeCloseTo(0.12, 4)
    const hitTakenRes = rt.onPlayerDamaged({ activePassiveIds: cdPassives, wardBrokeNow: false, wasParry: false, playerCurrentHp: 900, playerMaxHp: 1000, playerMaxMp: 200, playerGenGu: 40 })
    expect(hitTakenRes.restoreMp).toBe(7)
    expect(hitTakenRes.grantWard).toBe(80)
    const expireStep = rt.step({ dtSec: 4.1, inCombat: true, activePassiveIds: cdPassives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 80 })
    expect(expireStep.expireSoDuongWard).toBe(true)
  })

  it('#8 vo_dang_thai_cuc_than_cong: Suc The 1.5s/Dodge, multi-target cast preservation, miss non-consumption, & Tinh Cong 5% MaxMP on hit taken with 1.5s ICD', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_vd_thai_cuc_suc_the', 'passive_vd_tinh_cong_hu_thuc']

    // Every 1.5s in combat without attacking grants +1 stack up to 3.
    rt.step({ dtSec: 3.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(rt.getSucTheStacks()).toBe(2)
    // Dodge jumps instantly to 3 stacks.
    rt.onPlayerDodgedOrParried({ kind: 'dodge', activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(rt.getSucTheStacks()).toBe(3)

    // Multi-target cast: target 1 & target 2 in same castGroupId BOTH receive all 3 stacks, while live sucTheStacks resets to 0!
    rt.onPlayerCastStarted({ slotId: 'auto', castGroupId: 'cg_aoe', activePassiveIds: passives, playerMaxMp: 200 })
    expect(rt.evaluatePreHit({ activePassiveIds: passives, skillSlotId: 'auto', skillPianxiang: 'rou', castGroupId: 'cg_aoe', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1 }).sucTheStacksUsed).toBe(3)
    rt.onPlayerHitLanded({ activePassiveIds: passives, skillSlotId: 'auto', castGroupId: 'cg_aoe', targetId: 'e1', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(rt.getSucTheStacks()).toBe(0)
    expect(rt.evaluatePreHit({ activePassiveIds: passives, skillSlotId: 'auto', skillPianxiang: 'rou', castGroupId: 'cg_aoe', targetId: 'e2', targetIsSlowed: false, playerMpRatio: 1 }).sucTheStacksUsed).toBe(3)

    // Misses do NOT consume Suc The stacks (only onPlayerHitLanded consumes!).
    rt.onPlayerDodgedOrParried({ kind: 'dodge', activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(rt.getSucTheStacks()).toBe(3)
    rt.onPlayerCastStarted({ slotId: 'auto', castGroupId: 'cg_miss', activePassiveIds: passives, playerMaxMp: 200 })
    expect(rt.getSucTheStacks()).toBe(3)

    // Tinh Cong Hu Thuc: restores 5% MaxMP when hit taken with 1.5s ICD (damage reflection handled by XinfaCombatEffectsV3).
    const firstHit = rt.onPlayerDamaged({ activePassiveIds: passives, wardBrokeNow: false, wasParry: false, playerCurrentHp: 900, playerMaxHp: 1000, playerMaxMp: 200, playerGenGu: 40 })
    expect(firstHit.restoreMp).toBe(10)
    const icdBlocked = rt.onPlayerDamaged({ activePassiveIds: passives, wardBrokeNow: false, wasParry: false, playerCurrentHp: 850, playerMaxHp: 1000, playerMaxMp: 200, playerGenGu: 40 })
    expect(icdBlocked.restoreMp).toBe(0)
    rt.step({ dtSec: 1.6, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    const afterIcd = rt.onPlayerDamaged({ activePassiveIds: passives, wardBrokeNow: false, wasParry: false, playerCurrentHp: 800, playerMaxHp: 1000, playerMaxMp: 200, playerGenGu: 40 })
    expect(afterIcd.restoreMp).toBe(10)
  })

  it('#9 vo_dang_thuan_duong_vo_cuc: +16% Yang/Rou, -20% Yin/Poison, cold/poison slow immunity, 35% splash, & cleanPerfectChuThienCount scaling', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_vd_thuan_duong_chan_khi', 'passive_vd_tu_tieu_tien_xa', 'passive_vd_hau_ky_vo_cuc']

    expect(rt.evaluatePreHit({ activePassiveIds: passives, skillSlotId: 'auto', skillPianxiang: 'rou', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1 }).extraTotalDamagePct).toBeCloseTo(0.16, 4)
    const inc = rt.evaluateIncomingDamageModifiers({ activePassiveIds: passives, incomingPianxiang: 'yin', playerMpRatio: 1 })
    expect(inc.damageMultiplier).toBeCloseTo(0.8, 4)
    expect(inc.immuneToColdPoisonAttackSlow).toBe(true)
    expect(evaluateXinfaPostHitEffects({ attackerPassiveIds: passives, finalDamage: 200 }).splashDamage).toBe(70)

    expect(computePureChuThienRatio(45)).toBeCloseTo(0.5, 4)
    expect(computePureChuThienRatio(150)).toBe(1)
    expect(rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 1, playerHasWard: false, cleanPerfectChuThienCount: 90 }).find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.18, 4)
    expect(rt.computeExtraAutoMpDiscount({ activePassiveIds: passives, isOriginBasicSkill: false, cleanPerfectChuThienCount: 90 })).toBeCloseTo(0.2, 4)
  })

  it('#10 giang_ho_thai_huyen_than_cong: Thap Bo kill/10s reset+haste, Ngo Cau 28% splash, & Bach Thu 200% AS cap / 0.75s ICD / unarmed vs armed', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_gh_thap_bo_nhat_sat', 'passive_gh_ngo_cau_suong_tuyet', 'passive_gh_bach_thu_thai_huyen']

    // Kill resets agile CD, heals 10% HP + 20% MP, grants 5s +20% AS.
    const killOut = rt.onPlayerEnemyKilled({ activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 300 })
    expect(killOut).toEqual({ resetAgileCooldown: true, healHp: 100, restoreMp: 60 })
    expect(rt.buildLiveCombatStatModifiers({ activePassiveIds: passives, playerMpRatio: 1, playerHasWard: false }).find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.2, 4)

    // Boss fallback: every 10s in combat triggers the same reset/restore/haste!
    const bossTick = rt.step({ dtSec: 10.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 300, playerCurrentWard: 0 })
    expect(bossTick.resetAgileCooldown).toBe(true)
    expect(bossTick.healHp).toBe(100)
    expect(bossTick.restoreMp).toBe(60)

    // Ngo Cau 28% splash.
    expect(evaluateXinfaPostHitEffects({ attackerPassiveIds: passives, finalDamage: 500 }).splashDamage).toBe(140)

    // Bach Thu Thai Huyen in UnitStatAssembler: 2.0 maxAttackSpeed, 0.75s multiHitIcdSec, unarmed divine WeiLi vs armed +20% CritDmg!
    const unarmedStats = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 80, neiLi: 80, shenFa: 80 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [
        { sourceId: 'unarmed', layer: 2, tags: ['WEAPON_IS_UNARMED_OR_QUYEN'] },
        { sourceId: 'th', layer: 5, pctStats: { attackSpeedPct: 1.5 }, tags: ['BACH_THU_THAI_HUYEN', 'ATTACK_SPEED_CAP_200', 'MULTIHIT_ICD_HALF'] },
      ],
    })
    const armedStats = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 80, neiLi: 80, shenFa: 80 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [
        { sourceId: 'wep', layer: 2, flatStats: { weaponWeiLi: 250 } },
        { sourceId: 'th', layer: 5, pctStats: { attackSpeedPct: 1.5 }, tags: ['BACH_THU_THAI_HUYEN', 'ATTACK_SPEED_CAP_200', 'MULTIHIT_ICD_HALF'] },
      ],
    })
    expect(unarmedStats.maxAttackSpeed).toBe(2.0)
    expect(unarmedStats.attackSpeed).toBe(2.0)
    expect(unarmedStats.multiHitIcdSec).toBe(0.75)
    expect(unarmedStats.weaponWeiLi).toBeGreaterThanOrEqual(200)
    expect(unarmedStats.critDamageBonusPct).toBe(0)
    expect(armedStats.critDamageBonusPct).toBeCloseTo(0.2, 4)
  })

  it('#11 giang_ho_van_doc_chan_kinh & #12 giang_ho_huyen_am_tam_phap: 6 poison stacks + -30% hazard + cold slow +12% crit + 4 stacks', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const vdPassives = ['passive_gh_van_doc_thuc_cot', 'passive_gh_bach_doc_bat_xam']

    let lastOut = rt.onPlayerHitLanded({ activePassiveIds: vdPassives, skillSlotId: 'auto', targetId: 'e1', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    for (let i = 0; i < 6; i += 1) {
      lastOut = rt.onPlayerHitLanded({ activePassiveIds: vdPassives, skillSlotId: 'auto', targetId: 'e1', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    }
    expect(rt.getVanDocStacks('e1')).toBe(6)
    expect(lastOut.applyAttackSlowFraction).toBeCloseTo(0.18, 4)
    expect(rt.evaluatePreHit({ activePassiveIds: vdPassives, skillSlotId: 'auto', skillPianxiang: 'du', targetId: 'e1', targetIsSlowed: true, playerMpRatio: 1 }).extraTotalDamagePct).toBeCloseTo(0.24, 4)
    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: vdPassives, incomingPianxiang: 'du', isPoisonHazard: true, playerMpRatio: 1 }).damageMultiplier).toBeCloseTo(0.7, 4)
    const dotStep = rt.step({ dtSec: 1.05, inCombat: true, activePassiveIds: vdPassives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(dotStep.vanDocDotTicks).toEqual([{ targetId: 'e1', stacks: 6 }])

    const haRt = new XinfaPassiveRuntimeV34()
    const haPassives = ['passive_gh_huyen_bang_han_khi', 'passive_gh_huyen_am_nhiep_khi']
    const haHit = haRt.onPlayerHitLanded({ activePassiveIds: haPassives, skillSlotId: 'auto', targetId: 'e2', isCrit: true, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(haHit.applySlowFraction).toBeCloseTo(0.22, 4)
    expect(haHit.applyAttackSlowFraction).toBeCloseTo(0.12, 4)
    expect(haHit.restoreMp).toBe(5)
    expect(haRt.evaluatePreHit({ activePassiveIds: haPassives, skillSlotId: 'auto', skillPianxiang: 'yin', targetId: 'e2', targetIsSlowed: true, playerMpRatio: 1 }).extraCritRate).toBeCloseTo(0.12, 4)
    for (let i = 0; i < 4; i += 1) {
      haRt.onPlayerHitLanded({ activePassiveIds: haPassives, skillSlotId: 'auto', targetId: 'e2', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    }
    expect(haRt.buildLiveCombatStatModifiers({ activePassiveIds: haPassives, playerMpRatio: 1, playerHasWard: false }).find((m) => m.stat === 'internalPower')?.percent).toBeCloseTo(0.16, 4)
  })

  it('#13 giang_ho_thien_nhan_quyet & #14 giang_ho_than_chieu_cong: 3rd-hit Lien Kich (ICD), -25% MP 4s, 20% MP shield, & Quy Tuc lethal revive 90s CD', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const tnPassives = ['passive_gh_thien_nhan_lien_phong', 'passive_gh_tat_phong_luu_anh']

    // Hits 1 & 2 do not force Lien Kich; Hit 3 forces guaranteed Lien Kich + restores 2% MaxMP!
    expect(rt.evaluatePreHit({ activePassiveIds: tnPassives, skillSlotId: 'auto', skillPianxiang: 'rou', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1 }).forceGuaranteedMultiHit).toBe(false)
    rt.onPlayerHitLanded({ activePassiveIds: tnPassives, skillSlotId: 'auto', targetId: 'e1', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    rt.onPlayerHitLanded({ activePassiveIds: tnPassives, skillSlotId: 'auto', targetId: 'e1', isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(rt.evaluatePreHit({ activePassiveIds: tnPassives, skillSlotId: 'auto', skillPianxiang: 'rou', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1 }).forceGuaranteedMultiHit).toBe(true)
    const hit3 = rt.onPlayerHitLanded({ activePassiveIds: tnPassives, skillSlotId: 'auto', targetId: 'e1', isCrit: false, multiHitTriggered: true, multiHitIcdSec: 1.5, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(hit3.restoreMp).toBe(4)
    expect(rt.getMultiHitIcdRemainingSec()).toBeCloseTo(1.5, 4)

    // Agile or Dodge grants -25% Auto MP cost for 4s.
    rt.onPlayerCastStarted({ slotId: 'agile', castGroupId: 'cg_ag', activePassiveIds: tnPassives, playerMaxMp: 200 })
    expect(rt.computeExtraAutoMpDiscount({ activePassiveIds: tnPassives, isOriginBasicSkill: false })).toBeCloseTo(0.25, 4)
    rt.step({ dtSec: 4.1, inCombat: true, activePassiveIds: tnPassives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(rt.computeExtraAutoMpDiscount({ activePassiveIds: tnPassives, isOriginBasicSkill: false })).toBe(0)

    // Than Chieu Cong: 20% mana shield when MP >= 35% (0 below 35%) + Quy Tuc lethal save (1.5s invuln, 30% HP, 35% MP, 90s CD).
    const tcPassives = ['passive_gh_than_chieu_ho_the', 'passive_gh_quy_tuc_phuc_sinh']
    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: tcPassives, incomingPianxiang: 'gang', playerMpRatio: 0.4 }).manaShieldFraction).toBeCloseTo(0.2, 4)
    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: tcPassives, incomingPianxiang: 'gang', playerMpRatio: 0.3 }).manaShieldFraction).toBe(0)

    const revive1 = rt.tryTriggerQuyTucRevive({ activePassiveIds: tcPassives, playerMaxHp: 1000, playerMaxMp: 200 })
    expect(revive1).toEqual({
      triggered: true,
      healHp: 300,
      restoreMp: 70,
      invulnDurationSec: 1.5,
      knockbackRadiusPx: 145,
      knockbackPx: 65,
    })
    expect(rt.evaluateIncomingDamageModifiers({ activePassiveIds: tcPassives, incomingPianxiang: 'gang', playerMpRatio: 0.5 }).isInvulnerable).toBe(true)
    expect(rt.tryTriggerQuyTucRevive({ activePassiveIds: tcPassives, playerMaxHp: 1000, playerMaxMp: 200 }).triggered).toBe(false)
    rt.step({ dtSec: 90.1, inCombat: true, activePassiveIds: tcPassives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(rt.tryTriggerQuyTucRevive({ activePassiveIds: tcPassives, playerMaxHp: 1000, playerMaxMp: 200 }).triggered).toBe(true)
  })

  it('#15 giang_ho_bac_minh_than_cong: Hap Khi (3.5%/5% MP + 10% Yin pulse, 0.8s ICD), Di Than (+10%/+14% linear MP dmg), & Bach Xuyen (MainOnly 18% MP shield capped 6% MaxMP 0.6s ICD + 8% Ward 8s ICD)', () => {
    const subRt = new XinfaPassiveRuntimeV34()
    const subPassives = ['passive_gh_bac_minh_hap_khi', 'passive_gh_di_than_quy_hai']
    const mainPassives = [...subPassives, 'passive_gh_bac_minh_bach_xuyen']

    // Sub mode: Hap Khi restores 3.5% MaxMP (7 of 200) + 10% dealtDamage Yin pulse (15 of 150), blocked inside 0.8s ICD.
    const subHit1 = subRt.onPlayerHitLanded({
      activePassiveIds: subPassives,
      mainScrollId: 'co_ban_noi_cong',
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      dealtDamage: 150,
    })
    expect(subHit1.restoreMp).toBe(7)
    expect(subHit1.bonusYinPulseDamage).toBe(15)
    const subHit2 = subRt.onPlayerHitLanded({
      activePassiveIds: subPassives,
      mainScrollId: 'co_ban_noi_cong',
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      dealtDamage: 150,
    })
    expect(subHit2.restoreMp).toBe(0)
    expect(subHit2.bonusYinPulseDamage).toBe(0)

    // Sub mode: Di Than scales linearly up to +10% with mpRatio (at 50% MP -> +5%, at 100% MP -> +10%).
    expect(subRt.evaluatePreHit({ activePassiveIds: subPassives, mainScrollId: 'co_ban_noi_cong', skillSlotId: 'auto', skillPianxiang: 'yin', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 0.5 }).extraTotalDamagePct).toBeCloseTo(0.05, 4)
    expect(subRt.evaluatePreHit({ activePassiveIds: subPassives, mainScrollId: 'co_ban_noi_cong', skillSlotId: 'auto', skillPianxiang: 'gang', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1.0 }).extraTotalDamagePct).toBeCloseTo(0.10, 4)

    // Main mode: Hap Khi restores 5% MaxMP (10 of 200) and Di Than scales up to +14% linearly with mpRatio.
    const mainRt = new XinfaPassiveRuntimeV34()
    const mainHit = mainRt.onPlayerHitLanded({
      activePassiveIds: mainPassives,
      mainScrollId: 'giang_ho_bac_minh_than_cong',
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      dealtDamage: 240,
    })
    expect(mainHit.restoreMp).toBe(10)
    expect(mainHit.bonusYinPulseDamage).toBe(24)
    expect(mainRt.evaluatePreHit({ activePassiveIds: mainPassives, mainScrollId: 'giang_ho_bac_minh_than_cong', skillSlotId: 'auto', skillPianxiang: 'yin', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 1.0 }).extraTotalDamagePct).toBeCloseTo(0.14, 4)
    expect(mainRt.evaluatePreHit({ activePassiveIds: mainPassives, mainScrollId: 'giang_ho_bac_minh_than_cong', skillSlotId: 'auto', skillPianxiang: 'yin', targetId: 'e1', targetIsSlowed: false, playerMpRatio: 0.5 }).extraTotalDamagePct).toBeCloseTo(0.07, 4)

    // MainOnly Bach Xuyen: MP >= 25% -> 18% mana shield capped at 6% MaxMP; MP < 25% -> 0.
    const incHigh = mainRt.evaluateIncomingDamageModifiers({ activePassiveIds: mainPassives, incomingPianxiang: 'gang', playerMpRatio: 0.30 })
    expect(incHigh.manaShieldFraction).toBeCloseTo(0.18, 4)
    expect(incHigh.manaShieldMaxMpFraction).toBeCloseTo(0.06, 4)
    expect(mainRt.evaluateIncomingDamageModifiers({ activePassiveIds: mainPassives, incomingPianxiang: 'gang', playerMpRatio: 0.24 }).manaShieldFraction).toBe(0)

    // After absorbing damage via MP shield + taking a heavy hit -> 0.6s shield ICD engages AND grants 8% MaxHP Ward (80) on 8s ICD.
    const heavyOut = mainRt.onPlayerDamaged({
      activePassiveIds: mainPassives,
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 820,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 40,
      damageTaken: 180,
      isHeavyHit: true,
      manaShieldAbsorbed: 12,
    })
    expect(heavyOut.grantWard).toBe(80)
    expect(mainRt.evaluateIncomingDamageModifiers({ activePassiveIds: mainPassives, incomingPianxiang: 'gang', playerMpRatio: 0.80 }).manaShieldFraction).toBe(0)

    // Second heavy hit inside 8s Ward CD grants 0 Ward; stepping 0.65s clears 0.6s MP shield ICD.
    const heavyInsideCd = mainRt.onPlayerDamaged({
      activePassiveIds: mainPassives,
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 640,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 40,
      damageTaken: 180,
      isHeavyHit: true,
      manaShieldAbsorbed: 0,
    })
    expect(heavyInsideCd.grantWard).toBe(0)
    mainRt.step({ dtSec: 0.65, inCombat: true, activePassiveIds: mainPassives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 80 })
    expect(mainRt.evaluateIncomingDamageModifiers({ activePassiveIds: mainPassives, incomingPianxiang: 'gang', playerMpRatio: 0.80 }).manaShieldFraction).toBeCloseTo(0.18, 4)

    // Than Chieu (20% @ >=35% MP) winning over Bach Xuyen (18% @ >=25% MP) MUST NOT put Bach Xuyen 0.6s shield ICD on cooldown!
    const dualRt = new XinfaPassiveRuntimeV34()
    const dualPassives = [...mainPassives, 'passive_gh_than_chieu_ho_the']
    const incAt50 = dualRt.evaluateIncomingDamageModifiers({ activePassiveIds: dualPassives, incomingPianxiang: 'gang', playerMpRatio: 0.50 })
    expect(incAt50.manaShieldFraction).toBeCloseTo(0.20, 4)
    expect(incAt50.manaShieldMaxMpFraction).toBeUndefined()
    dualRt.onPlayerDamaged({
      activePassiveIds: dualPassives,
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 850,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 40,
      damageTaken: 100,
      isHeavyHit: false,
      manaShieldAbsorbed: 25,
    })
    // Immediately at 30% MP (< 35% Than Chieu threshold), Bach Xuyen MUST still be ready (0.18)!
    const incAt30 = dualRt.evaluateIncomingDamageModifiers({ activePassiveIds: dualPassives, incomingPianxiang: 'gang', playerMpRatio: 0.30 })
    expect(incAt30.manaShieldFraction).toBeCloseTo(0.18, 4)
    expect(incAt30.manaShieldMaxMpFraction).toBeCloseTo(0.06, 4)

    // Explicit non-Bac-Minh mainScrollId strictly forces Sub scaling even if bach_xuyen tag is present.
    expect(
      dualRt.evaluatePreHit({
        activePassiveIds: mainPassives,
        mainScrollId: 'co_ban_noi_cong',
        skillSlotId: 'auto',
        skillPianxiang: 'yin',
        targetId: 'e1',
        targetIsSlowed: false,
        playerMpRatio: 1.0,
      }).extraTotalDamagePct,
    ).toBeCloseTo(0.10, 4)
  })
})
