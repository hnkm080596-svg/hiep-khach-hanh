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
    expect(autoSkill.stages).toHaveLength(3)
    expect(autoSkill.stages.map((s) => s.animClipOverride)).toEqual([
      'attack_dc_chinh_kich_r',
      'attack_dc_cau_quyen_r',
      'attack_dc_tan_phach_3',
    ])
    expect(autoSkill.stages[0]!.variantSpecs?.map((v) => v.animClipOverride)).toEqual([
      'attack_dc_chinh_kich_l',
      'attack_dc_chinh_kich_r',
    ])
    expect(autoSkill.stages[1]!.variantSpecs?.map((v) => v.animClipOverride)).toEqual([
      'attack_dc_cau_quyen_l',
      'attack_dc_cau_quyen_r',
    ])
    expect(autoSkill.stages[2]!.stagePowerRatio).toBe(1.75)
    expect(autoSkill.stages[2]!.flatBonusDamageScale).toBe(1.75)
    expect(autoSkill.stages[2]!.knockbackPx).toBe(32)
    expect(autoSkill.stages[2]!.armorPierceFraction).toBe(0.12)
    expect(autoSkill.stages[2]!.windupVfx3d?.presetId).toBe('da_cau_tan_phach_windup')
    expect(autoSkill.stages[2]!.vfx.vfx3d?.presetId).toBe('da_cau_tan_phach_impact')
  })
})
