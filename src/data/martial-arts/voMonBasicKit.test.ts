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
      expect(skill.canTriggerReactions).toBe(true)
      if (skill.element !== 'physical') {
        expect(skill.sealElement).toBeDefined()
      }
    }
    const autoSkill = VO_MON_SKILL_BY_SLOT.auto
    expect(autoSkill.skillId).toBe('vo_mon_tam_bo_quyen')
    expect(autoSkill.weaponQualification).toBe('fist')
    expect(autoSkill.element).toBe('physical')
    expect(autoSkill.fixedCadenceSec).toBe(0.65)
    expect(autoSkill.stages).toHaveLength(3)
    expect(autoSkill.stages.map((s) => s.animClipOverride)).toEqual([
      'attack_fist_1',
      'attack_fist_2',
      'attack_fist_3',
    ])
    expect(autoSkill.stages[2]!.knockbackPx).toBe(24)
    expect(autoSkill.stages[2]!.armorPierceFraction).toBe(0.1)
  })
})
