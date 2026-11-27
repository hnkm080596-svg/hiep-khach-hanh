// Unit tests validating M1 Vo Mon basic combat skill kit schema and element variety.

import { describe, expect, it } from 'vitest'
import { combatSkillDefSchema } from '../../core/contracts/combat'
import { VO_MON_BASIC_SKILLS, VO_MON_SKILL_BY_SLOT } from './voMonBasicKit'

describe('Data: voMonBasicKit', () => {
  it('defines 4 valid slots with Da Cau Quyen (3-stage fist auto) and Wu Xing reaction skills', () => {
    expect(VO_MON_BASIC_SKILLS).toHaveLength(4)
    expect(Object.keys(VO_MON_SKILL_BY_SLOT)).toEqual(['auto', 'special', 'agile', 'ultimate'])
    for (const skill of VO_MON_BASIC_SKILLS) {
      expect(combatSkillDefSchema.safeParse(skill).success).toBe(true)
      if (skill.element !== 'physical') {
        expect(skill.canTriggerReactions).toBe(true)
        expect(skill.sealElement).toBeDefined()
      }
    }
    const autoSkill = VO_MON_SKILL_BY_SLOT.auto
    expect(autoSkill.skillId).toBe('vo_mon_tam_bo_quyen')
    expect(autoSkill.weaponQualification).toBe('fist')
    expect(autoSkill.element).toBe('physical')
    expect(autoSkill.canTriggerReactions).toBe(false)
    expect(autoSkill.scalesWithDaCauQuyen).toBe(true)
    expect(autoSkill.fixedCadenceSec).toBe(0.65)
    expect(autoSkill.engageRangePx).toBe(68)
    expect(autoSkill.meleeContactStandoffM).toBe(1.48)
    expect(autoSkill.meleeGapCloseRangeM).toBe(3.0)
    expect(autoSkill.stages).toHaveLength(3)
    expect(autoSkill.stages.map((s) => s.animClipOverride)).toEqual([
      'attack_dc_chinh_kich_l',
      'attack_dc_cau_quyen_r',
      'attack_dc_tan_phach_3',
    ])
    expect(autoSkill.stages.map((s) => s.chainedAnimClipOverride)).toEqual([
      'attack_dc_chinh_kich_l_chain',
      'attack_dc_cau_quyen_r_chain',
      'attack_dc_tan_phach_3_chain',
    ])
    expect(autoSkill.stages.map((s) => [s.animFrames, s.animFps, s.contactFrame])).toEqual([
      [29, 24, 9],
      [29, 24, 9],
      [41, 24, 16],
    ])
    expect(autoSkill.stages.map((s) => [s.chainedAnimFrames, s.chainedContactFrame, s.chainedFollowThroughFrame])).toEqual([
      [25, 5, 11],
      [25, 5, 11],
      [36, 11, undefined],
    ])
    expect(autoSkill.stages[0]!.variantSpecs?.map((v) => v.animClipOverride)).toEqual([
      'attack_dc_chinh_kich_l',
      'attack_dc_chinh_kich_r',
    ])
    expect(autoSkill.stages[0]!.variantSpecs?.map((v) => v.chainedAnimClipOverride)).toEqual([
      'attack_dc_chinh_kich_l_chain',
      'attack_dc_chinh_kich_r_chain',
    ])
    expect(autoSkill.stages[0]!.variantSpecs?.map((v) => v.targetHurtAnimClip)).toEqual([
      'hurt_colong_l1',
      'hurt_colong_r1',
    ])
    expect(autoSkill.stages[1]!.variantSpecs?.map((v) => v.animClipOverride)).toEqual([
      'attack_dc_cau_quyen_l',
      'attack_dc_cau_quyen_r',
    ])
    expect(autoSkill.stages[1]!.targetHurtAnimClip).toBe('hurt_colong_t1')
    const st3 = autoSkill.stages[2]!
    expect(st3.stagePowerRatio).toBe(0.65)
    expect(st3.flatBonusDamageScale).toBe(0.65)
    expect(st3.targetHurtAnimClip).toBe('hurt_colong_l1')
    expect(st3.armorPierceFraction).toBe(0.12)
    expect(st3.vfx.vfx3d?.presetId).toBe('colong_091_tan_phach_cast')
    expect(st3.repeatHitSpec?.hitCount).toBe(2)
    expect(st3.repeatHitSpec?.firstPulseDelaySec).toBe(0.25)
    expect(st3.repeatHitSpec?.perHitPowerRatio).toBe(1.1)
    expect(st3.repeatHitSpec?.perHitFlatBonusScale).toBe(1.1)
    expect(st3.repeatHitSpec?.perHitKnockbackPx).toBe(38)
    expect(st3.repeatHitSpec?.perHitTargetHurtAnimClip).toBe('hurt_colong_t1')
    expect(st3.repeatHitSpec?.perHitVfx3d?.presetId).toBe('colong_091_tan_phach_hit2')
  })
})
