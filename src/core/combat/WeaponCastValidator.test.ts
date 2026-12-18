// Unit tests for cast-time Weapon Lock, [Q] Basic Guard 0.15s fallback,
// mid-cast swap cancellation, Auto-Combat weapon filter, and Skill Slot HUD contract (v3.1.1).

import { describe, expect, it } from 'vitest'
import {
  buildSkillSlotHudContract,
  computeEffectiveMpCost,
  filterAutoCombatCastableSlots,
  shouldCancelMidCastOnWeaponSwap,
  validateSkillCastAtTime,
  type CastableSkillDescriptor,
} from './WeaponCastValidator'

const SWORD_SKILL: CastableSkillDescriptor = {
  skillId: 'vo_dang_thai_cuc_kiem',
  requiredWeaponTypes: ['kiem'],
  pianxiangType: 'rou',
  baseMpCost: 40,
}

const FLUTE_PARRY: CastableSkillDescriptor = {
  skillId: 'dao_hoa_bich_hai_do',
  requiredWeaponTypes: ['amluat'],
  pianxiangType: 'yin',
  baseMpCost: 20,
  isParrySkill: true,
  tags: ['parry'],
}

const ANY_STEP: CastableSkillDescriptor = {
  skillId: 'khinh_cong_luot',
  requiredWeaponTypes: ['any'],
  pianxiangType: 'yang',
  baseMpCost: 15,
}

describe('WeaponCastValidator & Conditional [Q] Parry (v3.2)', () => {
  it('blocks [1..4] at cast time on wrong weapon without consuming MP/CD, and caps -MP reduction at <= 50%', () => {
    expect(computeEffectiveMpCost(40, 0.85)).toBe(20) // Hard capped at 50%!

    const wrong = validateSkillCastAtTime({
      slotKey: 'slot2',
      skill: SWORD_SKILL,
      equippedWeaponType: 'dao',
      isSkillLearned: true,
      currentAffiliation: 'vo_dang',
      currentMp: 100,
      mpCostReductionRate: 0.25,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(wrong.allowed).toBe(false)
    expect(wrong.blockReason).toBe('wrong_weapon')

    const ok = validateSkillCastAtTime({
      slotKey: 'slot2',
      skill: SWORD_SKILL,
      equippedWeaponType: 'kiem',
      isSkillLearned: true,
      currentAffiliation: 'vo_dang',
      currentMp: 30,
      mpCostReductionRate: 0.25, // 40 * 0.75 = 30
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(ok.allowed).toBe(true)
    expect(ok.effectiveMpCost).toBe(30)
  })

  it('blocks [Q] when wrong weapon, empty slot, or non-parry-tagged skill (zero Basic Guard fallback)', () => {
    const wrongQ = validateSkillCastAtTime({
      slotKey: 'slotQ',
      skill: FLUTE_PARRY,
      equippedWeaponType: 'kiem',
      isSkillLearned: true,
      currentAffiliation: null,
      currentMp: 100,
      mpCostReductionRate: 0,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(wrongQ.allowed).toBe(false)
    expect(wrongQ.blockReason).toBe('wrong_weapon')

    const emptyQ = validateSkillCastAtTime({
      slotKey: 'slotQ',
      skill: null,
      equippedWeaponType: 'quyen',
      isSkillLearned: false,
      currentAffiliation: null,
      currentMp: 0,
      mpCostReductionRate: 0,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(emptyQ.allowed).toBe(false)
    expect(emptyQ.blockReason).toBe('not_learned')

    const nonParryQ = validateSkillCastAtTime({
      slotKey: 'slotQ',
      skill: SWORD_SKILL,
      equippedWeaponType: 'kiem',
      isSkillLearned: true,
      currentAffiliation: null,
      currentMp: 100,
      mpCostReductionRate: 0,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(nonParryQ.allowed).toBe(false)
    expect(nonParryQ.blockReason).toBe('not_learned')
  })

  it('cancels mid-cast channel on weapon swap, filters Auto-Combat slots, and builds transparent HUD contract', () => {
    expect(shouldCancelMidCastOnWeaponSwap(['kiem'], 'dao')).toBe(true)
    expect(shouldCancelMidCastOnWeaponSwap(['any'], 'dao')).toBe(false)

    const autoSlots = filterAutoCombatCastableSlots(
      [
        { slotKey: 'slot1', skill: SWORD_SKILL },
        { slotKey: 'slot2', skill: FLUTE_PARRY },
        { slotKey: 'slot3', skill: ANY_STEP },
        { slotKey: 'slotQ', skill: FLUTE_PARRY },
      ],
      'kiem',
    )
    expect(autoSlots.map((s) => s.slotKey)).toEqual(['slot1', 'slot3'])

    const hudPenalized = buildSkillSlotHudContract({
      validation: {
        slotKey: 'slot2',
        skill: SWORD_SKILL,
        equippedWeaponType: 'kiem',
        isSkillLearned: true,
        currentAffiliation: null,
        currentMp: 100,
        mpCostReductionRate: 0,
        cooldownRemainingSec: 0,
        isSilenced: false,
      },
      unitMainPianxiang: 'gang', // Rou skill vs Gang main nature -> penalized!
      exchangePianxiangActive: false,
    })
    expect(hudPenalized.offNaturePenalty).toBe(true)
    expect(hudPenalized.penaltyBypassReason).toBeNull()

    const hudBypassed = buildSkillSlotHudContract({
      validation: {
        slotKey: 'slot2',
        skill: SWORD_SKILL,
        equippedWeaponType: 'kiem',
        isSkillLearned: true,
        currentAffiliation: null,
        currentMp: 100,
        mpCostReductionRate: 0,
        cooldownRemainingSec: 0,
        isSilenced: false,
      },
      unitMainPianxiang: 'gang',
      exchangePianxiangActive: true,
      penaltyBypassReason: 'Thai Cuc Y >= 3',
    })
    expect(hudBypassed.offNaturePenalty).toBe(false)
    expect(hudBypassed.penaltyBypassReason).toBe('Thai Cuc Y >= 3')
  })

  it('[#4] allows casting learned skills regardless of sect affiliation (zero cast-time sect-lock)', () => {
    const res = validateSkillCastAtTime({
      slotKey: 'slot1',
      skill: { ...SWORD_SKILL, sectExclusiveAffiliation: 'vo_dang' },
      equippedWeaponType: 'kiem',
      isSkillLearned: true,
      currentAffiliation: null,
      currentMp: 100,
      mpCostReductionRate: 0,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(res.allowed).toBe(true)
    expect(res.blockReason).toBeNull()
  })
})
