// Unit tests validating M1 Vo Mon basic combat skill kit schema and element variety.

import { describe, expect, it } from 'vitest'
import { combatSkillDefSchema } from '../../core/contracts/combat'
import { VO_MON_BASIC_SKILLS, VO_MON_SKILL_BY_SLOT } from './voMonBasicKit'

describe('Data: voMonBasicKit', () => {
  it('defines 4 valid slots with Wu Xing elements and declarative stages', () => {
    expect(VO_MON_BASIC_SKILLS).toHaveLength(4)
    expect(Object.keys(VO_MON_SKILL_BY_SLOT)).toEqual(['auto', 'special', 'agile', 'ultimate'])
    for (const skill of VO_MON_BASIC_SKILLS) {
      expect(combatSkillDefSchema.safeParse(skill).success).toBe(true)
      expect(skill.canTriggerReactions).toBe(true)
      expect(skill.sealElement).toBeDefined()
    }
    expect(VO_MON_SKILL_BY_SLOT.auto.stages).toHaveLength(3)
  })
})
