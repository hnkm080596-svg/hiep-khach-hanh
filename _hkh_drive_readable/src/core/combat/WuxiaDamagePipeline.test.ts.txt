// Comprehensive unit & invariant tests for the 9-Step WuxiaDamagePipeline (v3.1.1, Ch. #10).
// Covers 0/0 NaN guards, log(0) guards, Decision 2A (x0.67), Decision 3A (EXCHANGE_PIANXIANG),
// [Q] Perfect Parry before Dodge, Passive Block External-only, HU_DUN <= 60% cap, Leech & NeiLi suppression.

import { describe, expect, it } from 'vitest'
import type { StatContribution } from '../kernel/GameModule'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats, type AssembledUnitStats } from '../stats/UnitStatAssembler'
import {
  resolveWuxiaDamageHit,
  stepCombatPeriodicTurnEffects,
  type WuxiaDamageRolls,
} from './WuxiaDamagePipeline'

const NEUTRAL_ROLLS: WuxiaDamageRolls = { hit01: 0.0, block01: 0.99, crit01: 0.99, critTier01: 0.5 }

function makeUnit(
  realmId: 'postnatal' | 'great_grandmaster',
  overrides?: {
    readonly tiLi?: number
    readonly shenFa?: number
    readonly genGu?: number
    readonly neiLi?: number
    readonly wuXing?: number
    readonly contributions?: readonly StatContribution[]
    readonly mainScrollPrimary?: 'yin' | 'rou' | 'yang' | 'gang' | 'du' | null
  },
): AssembledUnitStats {
  const l0 = createInitialLayer0BaseStats()
  if (overrides?.tiLi !== undefined) l0.tiLi = overrides.tiLi
  if (overrides?.shenFa !== undefined) l0.shenFa = overrides.shenFa
  if (overrides?.genGu !== undefined) l0.genGu = overrides.genGu
  if (overrides?.neiLi !== undefined) l0.neiLi = overrides.neiLi
  if (overrides?.wuXing !== undefined) l0.wuXing = overrides.wuXing
  return assembleUnitStats({
    realmId,
    layer0BaseStats: l0,
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    contributions: overrides?.contributions ?? [],
    mainScrollPrimaryPianxiang: overrides?.mainScrollPrimary ?? null,
  })
}

describe('9-Step WuxiaDamagePipeline 1:1 XiaYiZhanJiangHu1 (v3.1.1)', () => {
  it('guards against 0/0 NaN, log(0), and negative matrix sums, always yielding finite damage >= 1 on hit', () => {
    const zeroUnit = makeUnit('postnatal', { tiLi: 0, shenFa: 0, genGu: 0, neiLi: 0, wuXing: 0 })
    const res = resolveWuxiaDamageHit({
      attacker: zeroUnit,
      defender: zeroUnit,
      skill: { skillId: 'test_internal', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(res.outcome).toBe('hit')
    expect(Number.isFinite(res.finalDamage)).toBe(true)
    expect(res.finalDamage).toBeGreaterThanOrEqual(1)
    expect(res.offNaturePenaltyApplied).toBe(false) // All 5 natures == 0 -> exempt!

    // Pure Yin attacker casting Yang skill -> opposing polarity (-0.38) clamps matrix sum >= 0 (never negative!).
    const pureYin = makeUnit('great_grandmaster', {
      contributions: [{ sourceId: 's', layer: 5, pianXiang: { yin: 120 } }],
    })
    const resOpp = resolveWuxiaDamageHit({
      attacker: pureYin,
      defender: zeroUnit,
      skill: { skillId: 'yang_cast', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(resOpp.finalDamage).toBeGreaterThanOrEqual(1)
    expect(resOpp.offNaturePenaltyApplied).toBe(true) // Decision 2A: GetMainPianxiang = yin != yang!
  })

  it('implements Decision 3A (EXCHANGE_PIANXIANG post-exponent x0.85 + bypass x0.67) without 7.2x convex spike', () => {
    const multiNatureStats = (withExchange: boolean) =>
      makeUnit('great_grandmaster', {
        neiLi: 80,
        contributions: [
          {
            sourceId: 'deck',
            layer: 5,
            pianXiang: { yin: 50, rou: 60, yang: 40, gang: 50, du: 50 },
            tags: withExchange ? ['EXCHANGE_PIANXIANG'] : [],
          },
        ],
        mainScrollPrimary: 'rou',
      })
    const defender = makeUnit('great_grandmaster', { neiLi: 80 })

    const normal = resolveWuxiaDamageHit({
      attacker: multiNatureStats(false),
      defender,
      skill: { skillId: 'yang_skill', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    const exchanged = resolveWuxiaDamageHit({
      attacker: multiNatureStats(true),
      defender,
      skill: { skillId: 'yang_skill', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })

    expect(normal.offNaturePenaltyApplied).toBe(true)
    expect(exchanged.offNaturePenaltyApplied).toBe(false)
    expect(exchanged.exchangePianxiangUsed).toBe(true)
    // Post-exponent sum is stronger than penalized normal cast, yet strictly bounded well below 4x (no 7.2x spike!).
    expect(exchanged.finalDamage).toBeGreaterThan(normal.finalDamage)
    expect(exchanged.finalDamage / normal.finalDamage).toBeLessThan(4.0)
  })

  it('checks [Q] Perfect Parry STRICTLY BEFORE passive Dodge and restricts Passive Block (-40%) to External only', () => {
    const attacker = makeUnit('postnatal', { tiLi: 16, contributions: [{ sourceId: 'w', layer: 2, flatStats: { weaponWeiLi: 80 } }] })
    const defender = makeUnit('postnatal', {
      contributions: [{ sourceId: 'def', layer: 3, flatStats: { blockRating: 80 }, pctStats: { dodgeRate: 0.99 } }],
    })

    // Even with hit01 = 0.99 (would have dodged!), Perfect Parry wins first!
    const parried = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'ext_strike', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      defenderPerfectParryActive: true,
      rolls: { hit01: 0.99, block01: 0.0, crit01: 0.99, critTier01: 0.5 },
    })
    expect(parried.outcome).toBe('perfect_parry')
    expect(parried.finalDamage).toBe(0)

    // Passive block reduces External by 40%, but Internal pierces Passive Block completely!
    const extUnblocked = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'ext', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.0, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
    })
    const extBlocked = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'ext', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.0, block01: 0.0, crit01: 0.99, critTier01: 0.5 },
    })
    expect(extBlocked.blocked).toBe(true)
    expect(extBlocked.finalDamage).toBeCloseTo(extUnblocked.finalDamage * 0.6, -1)

    const internalVsBlock = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'int', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls: { hit01: 0.0, block01: 0.0, crit01: 0.99, critTier01: 0.5 },
    })
    expect(internalVsBlock.blocked).toBe(false)
  })

  it('enforces HU_DUN <= 60% MaxHP cap, Leech x healingEffectiveness (-50% debuff), Back x1.2 & NeiLi suppression', () => {
    const attacker = makeUnit('great_grandmaster', {
      tiLi: 80,
      neiLi: 80,
      contributions: [
        {
          sourceId: 'atk',
          layer: 5,
          flatStats: { weaponWeiLi: 1400 },
          pianXiang: { rou: 150 },
          pctStats: { leechRate: 0.25, healingEffectiveness: -0.5 }, // -50% healing debuff -> 0.50x
        },
      ],
    })
    const defender = makeUnit('postnatal', {
      neiLi: 16,
      contributions: [{ sourceId: 'def', layer: 5, pianXiang: { gang: 80 } }],
    })

    const hitFront = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'heavy_ext', damageType: 'external', pianxiang: 'rou', baseValue: 30_000 },
      facing: 'front',
      defenderCurrentShield: 999_999, // Must clamp to 60% of defender.maxHp!
      rolls: NEUTRAL_ROLLS,
    })
    const hitBack = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'heavy_ext', damageType: 'external', pianxiang: 'rou', baseValue: 30_000 },
      facing: 'back',
      defenderCurrentShield: 0,
      rolls: NEUTRAL_ROLLS,
    })

    const expectedShieldCap = Math.floor(defender.maxHp * 0.6)
    expect(hitFront.shieldAbsorbed).toBeLessThanOrEqual(expectedShieldCap)
    expect(hitFront.oneWayCounterMultiplier).toBeGreaterThan(1.1) // Rou > Gang!
    expect(hitBack.finalDamage).toBeCloseTo(hitFront.finalDamage * 1.2, -1)
    // Leech uses hpDamage (post-shield) * 0.25 * 0.50 (healingEffectiveness debuff).
    expect(hitBack.leechedHp).toBe(Math.floor(hitBack.hpDamage * 0.25 * 0.5))

    // NeiLi suppression when defender has much higher NeiLi than attacker (capped at 0.795^3 = 0.5024).
    const weakAtk = makeUnit('postnatal', { neiLi: 10 })
    const strongDef = makeUnit('great_grandmaster', { neiLi: 80 })
    const suppressed = resolveWuxiaDamageHit({
      attacker: weakAtk,
      defender: strongDef,
      skill: { skillId: 'poke', damageType: 'external', pianxiang: 'yang', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(suppressed.neiLiSuppressionMultiplier).toBeCloseTo(Math.pow(0.795, 3), 4)
  })

  it('wires Guantong rules, Du poisonBonusDamage vs immunity, default 1.8x/2.3x crit pool, and Sect Port #2 overrides', () => {
    const gangHeavyAtk = makeUnit('great_grandmaster', {
      neiLi: 80,
      tiLi: 80,
      contributions: [
        {
          sourceId: 'kit',
          layer: 5,
          pianXiang: { gang: 150, du: 70 },
          pctStats: { critRate: 1.0 },
          tags: ['CRIT_SOURCE_HEAVY_1_8X'],
        },
      ],
      mainScrollPrimary: 'gang',
    })
    const immuneDef = makeUnit('great_grandmaster', {
      neiLi: 80,
      contributions: [{ sourceId: 'imm', layer: 5, tags: ['DEBUFF_IMMUNE'] }],
    })
    const vulnDef = makeUnit('great_grandmaster', { neiLi: 80 })

    // Default crit pool includes 1.5x, 1.8x (hasHeavyCritSource), and 2.3x (gang >= 150).
    const critHigh = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      skill: { skillId: 'heavy_strike', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0, block01: 0.99, crit01: 0, critTier01: 0.95 },
    })
    const critMid = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      skill: { skillId: 'heavy_strike', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0, block01: 0.99, crit01: 0, critTier01: 0.5 },
    })
    expect(critMid.critMultiplier).toBe(1.8)
    expect(critHigh.critMultiplier).toBe(2.3)

    // Du poisonBonusDamage applies against vulnerable defender, blocked by DEBUFF_IMMUNE.
    const duHitVuln = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      skill: { skillId: 'du_palm', damageType: 'internal', pianxiang: 'du', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    const duHitImmune = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: immuneDef,
      skill: { skillId: 'du_palm', damageType: 'internal', pianxiang: 'du', baseValue: 10_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(duHitVuln.finalDamage).toBeGreaterThan(duHitImmune.finalDamage)

    // Guantong synergy (giang_ho_thai_huyen_than_cong + giang_ho -> +12% damage, +6% armor pen) & Sect Port #2 override.
    const baseCast = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      skill: { skillId: 'taiji_cut', damageType: 'internal', pianxiang: 'yin', baseValue: 10_000, spellGroupId: 'giang_ho' },
      rolls: NEUTRAL_ROLLS,
    })
    const guantongAndSect = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      attackerMainScrollId: 'giang_ho_thai_huyen_than_cong',
      sectPianxiangOverride: 'gang',
      sectOpposedNeiLiMultiplier: 1.2,
      skill: { skillId: 'taiji_cut', damageType: 'internal', pianxiang: 'yin', baseValue: 10_000, spellGroupId: 'giang_ho' },
      rolls: NEUTRAL_ROLLS,
    })
    expect(guantongAndSect.offNaturePenaltyApplied).toBe(false)
    expect(guantongAndSect.finalDamage).toBeGreaterThan(baseCast.finalDamage)

    // v3.4 invariant: zero EXCHANGE_PIANXIANG on Heart Methods - Vo Dang Thai Cuc Guantong grants +14% dmg & +6% crit without EXCHANGE_PIANXIANG.
    const baseVdCast = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      skill: { skillId: 'vd_strike', damageType: 'internal', pianxiang: 'gang', baseValue: 10_000, spellGroupId: 'vo_dang' },
      rolls: NEUTRAL_ROLLS,
    })
    const guantongVdCast = resolveWuxiaDamageHit({
      attacker: gangHeavyAtk,
      defender: vulnDef,
      attackerMainScrollId: 'vo_dang_thai_cuc_than_cong',
      skill: { skillId: 'vd_strike', damageType: 'internal', pianxiang: 'gang', baseValue: 10_000, spellGroupId: 'vo_dang' },
      rolls: NEUTRAL_ROLLS,
    })
    expect(guantongVdCast.exchangePianxiangUsed).toBe(false)
    expect(guantongVdCast.activeGuantongEffectIds).toContain('thai_cuc_hoi_khi_25pct')
    expect(guantongVdCast.finalDamage).toBeGreaterThan(baseVdCast.finalDamage)
  })

  it('steps periodic 2.0s turn effects (Yang/Sinh Mach regen and Du poison aura vs immunity)', () => {
    const actor = makeUnit('great_grandmaster', {
      contributions: [
        { sourceId: 'yang_gem', layer: 5, pianXiang: { yang: 150 }, pctStats: { regenHpTurnPct: 0.02 } },
      ],
    })
    const poisonAttacker = makeUnit('great_grandmaster', {
      contributions: [{ sourceId: 'du', layer: 5, pianXiang: { du: 150 } }],
    })
    const step1 = stepCombatPeriodicTurnEffects({ phaseAccumSec: 0, dtSeconds: 1.5, actor, attackerForPoisonAura: poisonAttacker })
    expect(step1.turnsTriggered).toBe(0)
    expect(step1.nextPhaseAccumSec).toBeCloseTo(1.5, 4)

    const step2 = stepCombatPeriodicTurnEffects({
      phaseAccumSec: step1.nextPhaseAccumSec,
      dtSeconds: 2.6,
      actor,
      attackerForPoisonAura: poisonAttacker,
    })
    expect(step2.turnsTriggered).toBe(2)
    expect(step2.hpHealed).toBeGreaterThan(0)
    expect(step2.mpRestored).toBeGreaterThan(0)
    expect(step2.poisonAuraDamage).toBeGreaterThan(0)
  })

  it('enforces strict 35% MaxHP single-hit ceiling when isPvp is true while keeping PvE uncapped', () => {
    const whale = makeUnit('great_grandmaster', { tiLi: 300, neiLi: 300, contributions: [{ sourceId: 's', layer: 5, pianXiang: { yang: 300 } }] })
    const newbie = makeUnit('postnatal', { genGu: 10, neiLi: 10 })

    const pveHit = resolveWuxiaDamageHit({
      attacker: whale,
      defender: newbie,
      skill: { skillId: 'heavy_smash', damageType: 'external', pianxiang: 'yang', baseValue: 80_000 },
      isPvp: false,
      rolls: NEUTRAL_ROLLS,
    })
    const pvpHit = resolveWuxiaDamageHit({
      attacker: whale,
      defender: newbie,
      skill: { skillId: 'heavy_smash', damageType: 'external', pianxiang: 'yang', baseValue: 80_000 },
      isPvp: true,
      rolls: NEUTRAL_ROLLS,
    })

    const maxAllowedPvp = Math.floor(newbie.maxHp * 0.35)
    expect(pveHit.finalDamage).toBeGreaterThan(maxAllowedPvp)
    expect(pvpHit.finalDamage).toBe(maxAllowedPvp)
  })

  it('scales skill damage linearly across 5 Mastery Tiers (Lv 1 = 1.00x .. Lv 5 = 2.00x exact)', () => {
    const attacker = makeUnit('great_grandmaster', {
      tiLi: 120,
      neiLi: 120,
      contributions: [{ sourceId: 'w', layer: 2, flatStats: { weaponWeiLi: 700 } }],
    })
    const defender = makeUnit('postnatal', { genGu: 20, neiLi: 20 })

    const dmgByLevel: number[] = []
    for (let lv = 1; lv <= 5; lv += 1) {
      const hit = resolveWuxiaDamageHit({
        attacker,
        defender,
        skill: {
          skillId: 'five_tier_test',
          damageType: 'external',
          pianxiang: 'yang',
          baseValue: 20_000,
          skillNodeLevel: lv,
        },
        rolls: NEUTRAL_ROLLS,
      })
      dmgByLevel.push(hit.finalDamage)
    }
    expect(dmgByLevel[1]! / dmgByLevel[0]!).toBeCloseTo(1.25, 2)
    expect(dmgByLevel[2]! / dmgByLevel[0]!).toBeCloseTo(1.5, 2)
    expect(dmgByLevel[3]! / dmgByLevel[0]!).toBeCloseTo(1.75, 2)
    expect(dmgByLevel[4]! / dmgByLevel[0]!).toBeCloseTo(2.0, 2)
  })

  it('[#5] consumes am_duong_4 neiResistanceIgnorePct in normal & exchange internal damage and bat_dong regenMpTurnPct in periodic turns', () => {
    const resistantDefender = makeUnit('great_grandmaster', {
      neiLi: 80,
      contributions: [{ sourceId: 'def_res', layer: 5, pianXiang: { yang: 100, yin: 100, rou: 100, gang: 100, du: 100 } }],
    })
    const makeAttacker = (pen: number, withExchange: boolean) =>
      makeUnit('great_grandmaster', {
        neiLi: 80,
        contributions: [
          {
            sourceId: 'atk_pen',
            layer: 5,
            pianXiang: { yang: 100, gang: 40 },
            pctStats: pen > 0 ? { neiResistanceIgnorePct: pen } : undefined,
            tags: withExchange ? ['EXCHANGE_PIANXIANG'] : undefined,
          },
        ],
        mainScrollPrimary: 'yang',
      })

    // Normal matrix: 20% neiResistanceIgnorePct reduces defender internal resistance -> strictly higher damage.
    const normalBase = resolveWuxiaDamageHit({
      attacker: makeAttacker(0, false),
      defender: resistantDefender,
      skill: { skillId: 'int_normal', damageType: 'internal', pianxiang: 'yang', baseValue: 15_000 },
      rolls: NEUTRAL_ROLLS,
    })
    const normalPen = resolveWuxiaDamageHit({
      attacker: makeAttacker(0.2, false),
      defender: resistantDefender,
      skill: { skillId: 'int_normal', damageType: 'internal', pianxiang: 'yang', baseValue: 15_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(normalPen.finalDamage).toBeGreaterThan(normalBase.finalDamage)

    // Exchange matrix: 20% neiResistanceIgnorePct reduces defender internal resistance -> strictly higher damage.
    const exchangeBase = resolveWuxiaDamageHit({
      attacker: makeAttacker(0, true),
      defender: resistantDefender,
      skill: { skillId: 'int_exchange', damageType: 'internal', pianxiang: 'yang', baseValue: 15_000 },
      rolls: NEUTRAL_ROLLS,
    })
    const exchangePen = resolveWuxiaDamageHit({
      attacker: makeAttacker(0.2, true),
      defender: resistantDefender,
      skill: { skillId: 'int_exchange', damageType: 'internal', pianxiang: 'yang', baseValue: 15_000 },
      rolls: NEUTRAL_ROLLS,
    })
    expect(exchangePen.finalDamage).toBeGreaterThan(exchangeBase.finalDamage)

    // bat_dong gem regenMpTurnPct (3% maxMp per 2.0s turn) restores MP even without Yang resonance regen.
    const batDongActor = makeUnit('great_grandmaster', {
      neiLi: 80,
      contributions: [{ sourceId: 'gem_bat_dong_t4', layer: 2, pctStats: { regenMpTurnPct: 0.03 } }],
    })
    expect(batDongActor.pianxiangResonance.regenMpPerTurn).toBe(0)
    const mpStep = stepCombatPeriodicTurnEffects({ phaseAccumSec: 0, dtSeconds: 4.1, actor: batDongActor })
    expect(mpStep.turnsTriggered).toBe(2)
    expect(mpStep.mpRestored).toBe(Math.floor(batDongActor.maxMp * 0.03) * 2)
    expect(mpStep.mpRestored).toBeGreaterThan(0)
  })
})
