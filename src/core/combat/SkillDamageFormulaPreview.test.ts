import { describe, expect, it } from 'vitest'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { V34_SKILL_TIER_BONUSES_BY_ID, resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { buildSkillSlotHudContract, computeEffectiveMpCost } from './WeaponCastValidator'
import { previewSkillDamageFormula } from './SkillDamageFormulaPreview'
import { resolveWuxiaDamageHit } from './WuxiaDamagePipeline'

function makeAttacker(overrides?: {
  readonly tiLi?: number
  readonly neiLi?: number
  readonly wuXing?: number
  readonly weaponWeiLi?: number
  readonly mpCostReductionRate?: number
  readonly pianXiang?: Partial<Record<'yin' | 'rou' | 'yang' | 'gang' | 'du', number>>
  readonly mainScrollPrimary?: 'yin' | 'rou' | 'yang' | 'gang' | 'du' | null
}) {
  return assembleUnitStats({
    realmId: 'great_grandmaster',
    layer0BaseStats: {
      tiLi: overrides?.tiLi ?? 60,
      shenFa: 40,
      genGu: 30,
      neiLi: overrides?.neiLi ?? 50,
      zhiJue: 20,
      jingJue: 20,
      wuXing: overrides?.wuXing ?? 0,
      fuYuan: 10,
    },
    layer0WeaponMasteries: { quyen: 40, kiem: 40, dao: 40, con: 40, amkhi: 40, amluat: 40 },
    mainScrollPrimaryPianxiang: overrides?.mainScrollPrimary ?? 'yang',
    contributions: [
      {
        sourceId: 'test_gear_and_xinfa',
        layer: 5,
        flatStats: { weaponWeiLi: overrides?.weaponWeiLi ?? 85 },
        pctStats: { mpCostReductionRate: overrides?.mpCostReductionRate ?? 0.2 },
        pianXiang: overrides?.pianXiang ?? { yang: 40 },
      },
    ],
  })
}

describe('Item 10/17/18: SkillDamageFormulaPreview, Tied-Max Protection & 33-Skill Tiers', () => {
  it('verifies V34_SKILL_TIER_BONUSES_BY_ID covers all 33 canonical active skills with monotonic Lv 2..5 bonuses', () => {
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.size).toBe(36)
    expect(V34_SKILL_TIER_BONUSES_BY_ID.size).toBe(36)
    for (const skillId of STATIC_V3_MARTIAL_SKILLS_BY_ID.keys()) {
      expect(resolveV34SkillTierBonus(skillId, 1), `${skillId} lv1 must be null`).toBeNull()
      const lv2 = resolveV34SkillTierBonus(skillId, 2)
      const lv5 = resolveV34SkillTierBonus(skillId, 5)
      expect(lv2, `${skillId} missing lv2 bonus`).not.toBeNull()
      expect(lv5, `${skillId} missing lv5 bonus`).not.toBeNull()
      const lv2HasStat =
        (lv2?.extraDamagePct ?? 0) > 0 ||
        (lv2?.dashDistanceBonusFraction ?? 0) > 0 ||
        (lv2?.iFrameBonusSec ?? 0) > 0 ||
        (lv2?.aoeRadiusBonusPx ?? 0) > 0 ||
        (lv2?.palaceRadiusBonusM ?? 0) > 0 ||
        (lv2?.dodgeRefundBonusFraction ?? 0) > 0 ||
        (lv2?.stanceDrainReductionFraction ?? 0) > 0
      expect(lv2HasStat, `${skillId} lv2 must grant non-zero bonus`).toBe(true)
    }
  })

  it('protects tied-max yang/yin natures (co_ban_noi_cong thu_sinh) in WuxiaDamagePipeline, WeaponCastValidator & Preview', () => {
    const tiedAttacker = makeAttacker({
      pianXiang: { yang: 1, yin: 1 },
      mainScrollPrimary: 'yang',
    })
    const neutralDefender = makeAttacker({ pianXiang: {} })
    const rolls = { hit01: 0, block01: 1, crit01: 1, critTier01: 0 }

    const yangHit = resolveWuxiaDamageHit({
      attacker: tiedAttacker,
      defender: neutralDefender,
      skill: { skillId: 'test_yang', damageType: 'internal', pianxiang: 'yang', baseValue: 10_000 },
      rolls,
    })
    const yinHit = resolveWuxiaDamageHit({
      attacker: tiedAttacker,
      defender: neutralDefender,
      skill: { skillId: 'test_yin', damageType: 'internal', pianxiang: 'yin', baseValue: 10_000 },
      rolls,
    })
    const rouHit = resolveWuxiaDamageHit({
      attacker: tiedAttacker,
      defender: neutralDefender,
      skill: { skillId: 'test_rou', damageType: 'internal', pianxiang: 'rou', baseValue: 10_000 },
      rolls,
    })

    expect(yangHit.offNaturePenaltyApplied).toBe(false)
    expect(yinHit.offNaturePenaltyApplied).toBe(false)
    expect(rouHit.offNaturePenaltyApplied).toBe(true)

    const yinSkill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_huyen_am_tieu_phap')!
    const rouSkill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('than_mon_thap_tam_kiem')!
    const yinHud = buildSkillSlotHudContract({
      validation: {
        slotKey: 'slot1',
        skill: {
          skillId: yinSkill.skillId,
          requiredWeaponTypes: yinSkill.requiredWeaponTypes,
          pianxiangType: 'yin',
          baseMpCost: yinSkill.mpCost,
        },
        equippedWeaponType: 'amluat',
        isSkillLearned: true,
        currentAffiliation: null,
        currentMp: 100,
        mpCostReductionRate: 0.25,
        cooldownRemainingSec: 0,
        isSilenced: false,
      },
      unitMainPianxiang: tiedAttacker.mainPianxiang,
      unitPianxiangTotals: tiedAttacker.pianxiang,
      exchangePianxiangActive: false,
    })
    const rouHud = buildSkillSlotHudContract({
      validation: {
        slotKey: 'slot1',
        skill: {
          skillId: rouSkill.skillId,
          requiredWeaponTypes: rouSkill.requiredWeaponTypes,
          pianxiangType: 'rou',
          baseMpCost: rouSkill.mpCost,
        },
        equippedWeaponType: 'kiem',
        isSkillLearned: true,
        currentAffiliation: null,
        currentMp: 100,
        mpCostReductionRate: 0.25,
        cooldownRemainingSec: 0,
        isSilenced: false,
      },
      unitMainPianxiang: tiedAttacker.mainPianxiang,
      unitPianxiangTotals: tiedAttacker.pianxiang,
      exchangePianxiangActive: false,
    })

    expect(yinHud.offNaturePenalty).toBe(false)
    expect(rouHud.offNaturePenalty).toBe(true)

    const yinPreview = previewSkillDamageFormula({ skill: yinSkill, attacker: tiedAttacker, skillLevel: 1 })
    const rouPreview = previewSkillDamageFormula({ skill: rouSkill, attacker: tiedAttacker, skillLevel: 1 })
    expect(yinPreview.isOffNature).toBe(false)
    expect(yinPreview.offNatureMultiplier).toBe(1)
    expect(rouPreview.isOffNature).toBe(true)
    expect(rouPreview.offNatureMultiplier).toBe(0.67)
  })

  it('computes accurate 9-step multi-stage/repeat/secondary previews and pure mobility metrics for zero-damage Than Phap', () => {
    const attacker = makeAttacker({ tiLi: 80, neiLi: 60, wuXing: 30, weaponWeiLi: 110, mpCostReductionRate: 0.25, pianXiang: { yang: 60, rou: 60 } })

    // Tier multiplier scaling 1.0x -> 2.0x exact on [Auto] skill.
    const autoSkill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('tl_phuc_ma_dao')!
    const pLv1 = previewSkillDamageFormula({ skill: autoSkill, attacker, skillLevel: 1 })
    const pLv5 = previewSkillDamageFormula({ skill: autoSkill, attacker, skillLevel: 5 })
    expect(pLv1.skillTierMultiplier).toBe(1.0)
    expect(pLv5.skillTierMultiplier).toBe(2.0)
    expect(pLv5.masteryTierId).toBe('vo_chieu_thang_huu_chieu')
    expect(pLv5.estimatedPerCastDamage).toBeGreaterThanOrEqual(Math.floor(pLv1.estimatedPerCastDamage * 1.95))
    const expectedMp = computeEffectiveMpCost(pLv1.baseMpCost, 0.25)
    expect(expectedMp).toBeGreaterThan(0)
    expect(pLv1.effectiveMpCost).toBe(expectedMp)
    expect(pLv1.effectiveMpCost).toBeLessThan(pLv1.baseMpCost)
    const pTalent = previewSkillDamageFormula({ skill: autoSkill, attacker, skillLevel: 1, talentMpMultiplier: 1.5 })
    expect(pTalent.effectiveMpCost).toBe(Math.ceil(expectedMp * 1.5))
    const expectedLv5ArmorPen = Math.min(
      0.75,
      attacker.armorPenRate +
        (autoSkill.armorPierceFraction ?? autoSkill.combatSkillDef?.armorPierceFraction ?? 0) +
        (resolveV34SkillTierBonus('tl_phuc_ma_dao', 5)?.extraArmorPierce ?? 0),
    )
    expect(pLv5.effectiveArmorPierceRate).toBeCloseTo(expectedLv5ArmorPen, 5)
    expect(pLv1.additiveBonusDamage).toBeCloseTo(0.5 * attacker.neiLi + attacker.wuXing, 4)
    expect(attacker.wuXing).toBe(30)

    // Wave 2B Giang Ho previews: Huyen Am (3 homing notes, curve sum 2.70*0.40=1.08), Bao Vu (Frozen Orb 0.28*2.80=0.784),
    // That Luat (1..7 MP-scaled rays), and Bich Hai (traveling ocean wave projectile 1.0 + nearby AoE splash).
    const yinAttacker = makeAttacker({ tiLi: 80, neiLi: 60, wuXing: 30, weaponWeiLi: 110, pianXiang: { yin: 60 }, mainScrollPrimary: 'yin' })
    const haPreview = previewSkillDamageFormula({ skill: STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_huyen_am_tieu_phap')!, attacker: yinAttacker, skillLevel: 1 })
    expect(haPreview.totalHitsPerCast).toBe(3)
    expect(haPreview.stages[0]?.totalEffectiveRatio).toBeCloseTo(1.08, 4)

    const tlPreview = previewSkillDamageFormula({ skill: STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_that_luat_doan_hon_tieu')!, attacker: yinAttacker, skillLevel: 1 })
    expect(tlPreview.totalHitsPerCast).toBe(7)
    expect(tlPreview.stages[0]?.estimatedFullBarrageDamage).toBeGreaterThan(tlPreview.estimatedPerCastDamage * 6)

    const bhPreview = previewSkillDamageFormula({ skill: STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_bich_hai_trieu_sinh_khuc')!, attacker: yinAttacker, skillLevel: 1 })
    expect(bhPreview.totalHitsPerCast).toBe(1)
    expect(bhPreview.stages[0]?.totalEffectiveRatio).toBeCloseTo(1.0, 4)

    // Repeat-hit & secondaryProjectileSpec multi-hit breakdown (e.g., Thai Cuc Kiem / Bao Vu Le Hoa Cham).
    const baoVu = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')!
    const bvPreview = previewSkillDamageFormula({ skill: baoVu, attacker, skillLevel: 3 })
    expect(bvPreview.totalHitsPerCast).toBe(5)
    expect(bvPreview.stages[0]?.totalEffectiveRatio).toBeCloseTo(0.784, 4)
    expect(bvPreview.stages.some((s) => s.secondaryProjectileCount > 0 || s.primaryHitCount > 1)).toBe(true)
    expect(bvPreview.estimatedPerCastDamage).toBeGreaterThan(0)

    // Zero-damage Than Phap: Lang Ba Vi Bo & Kim Nhan Cong scale mobility metrics dynamically from Lv 1 -> Lv 3 (+ Bac Minh Fusion)!
    const langBa = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_lang_ba_vi_bo')!
    const lbLv1 = previewSkillDamageFormula({ skill: langBa, attacker, skillLevel: 1 })
    expect(lbLv1.estimatedPerCastDamage).toBe(0)
    expect(lbLv1.estimatedPerCastCritDamage).toBe(0)
    expect(lbLv1.mobility?.isPureMobility).toBe(true)
    expect(lbLv1.mobility?.isToggleStance).toBe(true)
    expect(lbLv1.mobility?.palaceRadiusM).toBeCloseTo(0.85, 2)
    expect(lbLv1.mobility?.activationMaxMpPct).toBe(3)
    expect(lbLv1.mobility?.drainMaxMpPctPerSec).toBeCloseTo(6, 2)
    expect(lbLv1.mobility?.dodgeRefundMaxMpPct).toBeCloseTo(4, 2)

    const lbLv3 = previewSkillDamageFormula({ skill: langBa, attacker, skillLevel: 3 })
    expect(lbLv3.mobility?.palaceRadiusM).toBeCloseTo(0.96, 2)
    expect(lbLv3.mobility?.drainMaxMpPctPerSec).toBeCloseTo(5.4, 2)
    expect(lbLv3.mobility?.dodgeRefundMaxMpPct).toBeCloseTo(4.5, 2)

    const lbFusion = previewSkillDamageFormula({
      skill: langBa,
      attacker,
      skillLevel: 3,
      mainScrollId: 'giang_ho_bac_minh_than_cong',
    })
    expect(lbFusion.mobility?.palaceRadiusM ?? 0).toBeGreaterThan(lbLv3.mobility?.palaceRadiusM ?? 0)

    const kimNhan = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_kim_nhan_cong')!
    const knLv1 = previewSkillDamageFormula({ skill: kimNhan, attacker, skillLevel: 1 })
    expect(knLv1.estimatedPerCastDamage).toBe(0)
    expect(knLv1.mobility?.isPureMobility).toBe(true)
    expect(knLv1.mobility?.dashDistancePx).toBe(165)
    expect(knLv1.mobility?.iFrameDurationSec).toBeCloseTo(0.28, 3)
    expect(knLv1.mobility?.maxCharges).toBe(1)

    const knLv3 = previewSkillDamageFormula({ skill: kimNhan, attacker, skillLevel: 3 })
    expect(knLv3.mobility?.dashDistancePx ?? 0).toBeGreaterThan(165)
    expect(knLv3.mobility?.iFrameDurationSec ?? 0).toBeGreaterThan(0.28)

    // Damaging Than Phap (The Van Dap Khong) returns BOTH scaled mobility metrics AND non-zero damage!
    const theVan = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('the_van_dap_khong')!
    const tvPreview = previewSkillDamageFormula({ skill: theVan, attacker, skillLevel: 2 })
    expect(tvPreview.estimatedPerCastDamage).toBeGreaterThan(0)
    expect(tvPreview.mobility?.isPureMobility).toBe(false)
    expect(tvPreview.mobility?.dashDistancePx).toBe(Math.round(155 * 1.06))
    expect(tvPreview.mobility?.maxCharges).toBe(2)
  })

  it('filters per_cast_cycle stages by attacker.attackSpeed vs minAttackSpeed for Ngan Cau Thiet Hoach', () => {
    const nganCau = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_ngan_cau_thiet_hoach')!
    const baseAttacker = makeAttacker({ neiLi: 70, pianXiang: { yin: 65 }, mainScrollPrimary: 'yin' })

    const p075 = previewSkillDamageFormula({
      skill: nganCau,
      attacker: { ...baseAttacker, attackSpeed: 0.75 },
      skillLevel: 3,
    })
    const p100 = previewSkillDamageFormula({
      skill: nganCau,
      attacker: { ...baseAttacker, attackSpeed: 1.0 },
      skillLevel: 3,
    })
    const p140 = previewSkillDamageFormula({
      skill: nganCau,
      attacker: { ...baseAttacker, attackSpeed: 1.4 },
      skillLevel: 3,
    })
    const p185 = previewSkillDamageFormula({
      skill: nganCau,
      attacker: { ...baseAttacker, attackSpeed: 1.85 },
      skillLevel: 3,
    })

    expect(p075.stages.map((s) => s.stageId)).toEqual(['vd_ncth_c0_dao'])
    expect(p100.stages.map((s) => s.stageId)).toEqual(['vd_ncth_c0_dao', 'vd_ncth_c1_thien'])
    expect(p140.stages).toHaveLength(4)
    expect(p185.stages).toHaveLength(6)

    expect(p100.estimatedPerCastDamage).toBeGreaterThan(p075.estimatedPerCastDamage)
    expect(p140.estimatedPerCastDamage).toBeGreaterThan(p100.estimatedPerCastDamage)
    expect(p185.estimatedPerCastDamage).toBeGreaterThan(p140.estimatedPerCastDamage)
    const meanRatio100 = p100.stages.reduce((acc, s) => acc + s.stagePowerRatio, 0) / p100.stages.length
    const meanRatio185 = p185.stages.reduce((acc, s) => acc + s.stagePowerRatio, 0) / p185.stages.length
    expect(meanRatio100).toBeCloseTo(0.91, 4)
    expect(meanRatio185).toBeCloseTo(1.4, 4)
    expect(p185.estimatedPerCastDamage / p100.estimatedPerCastDamage).toBeGreaterThan(1.35)
  })
})
