// Unit & integration tests for Da Cau Quyen infinite punch mastery, L/R alternating stances,
// charged Tan Phach Hoi Sinh 3rd hit, damage evolution, dummy cap, 9,999 hook, and Tattered Page forfeiture.

import { describe, expect, it } from 'vitest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT, VO_MON_TAN_TU_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { CombatEntity } from '../contracts/combat'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from './HeartMethodSystem'
import {
  applyDaCauQuyenScalingToSkill,
  DA_CAU_DISCOVERY_THRESHOLD,
  DA_CAU_DUMMY_PUNCH_CAP,
  DA_CAU_THAI_HUYEN_HOOK_THRESHOLD,
  evaluateDaCauQuyenMastery,
  recordDaCauQuyenPunchLanded,
} from './DaCauQuyenMastery'
import { createDefaultSectSlice, advanceSectEntryTrial, betraySect, enrollIntoSect } from '../sect/MartialSectSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { resolveCombatStats } from '../stats/StatCalculator'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import { WorldComboSystem } from '../world-combat/WorldComboSystem'
import { progressionSliceSchema } from '../contracts/progression'

function makeEntity(id: string, might: number, armorRating: number): CombatEntity {
  const ent = createInitialCombatEntity({
    id, templateId: id, name: id, type: id === 'hero' ? 'player' : 'enemy',
    baseStats: { strength: 50, dexterity: 50, intelligence: 50, attunement: 50, vitality: 50 },
    zoneTierIndex: 1, realmIndex: 1,
  })
  const base = resolveCombatStats({ strength: 50, dexterity: 50, intelligence: 50, attunement: 50, vitality: 50 }, [], { zoneTierIndex: 1 })
  ent.stats = { ...base, might, armorRating, maxHp: 50_000, criticalRate: 0, blockChance: 0, evasionRating: 0, accuracyRating: 10_000 }
  ent.baseStats = ent.stats
  ent.maxHp = 50_000
  ent.currentHp = 50_000
  return ent
}

describe('Core: DaCauQuyenMastery', () => {
  it('stays hidden until 100 punches, caps Immortal Wooden Dummy at 100, and advances infinitely on real enemies', () => {
    const prog = createDefaultProgressionSlice()
    expect(evaluateDaCauQuyenMastery(prog.daCauQuyen).discovered).toBe(false)

    for (let i = 0; i < DA_CAU_DUMMY_PUNCH_CAP - 1; i += 1) {
      const r = recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: true })
      expect(r.incremented).toBe(true)
      expect(r.discoveredNow).toBe(false)
    }
    expect(prog.daCauQuyen!.punchCount).toBe(99)

    // 100th punch on dummy triggers Khai Ngo discovery
    const r100 = recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: true })
    expect(r100.incremented).toBe(true)
    expect(r100.discoveredNow).toBe(true)
    expect(r100.newTier).toBe(1)
    expect(evaluateDaCauQuyenMastery(prog.daCauQuyen).discovered).toBe(true)

    // 101st punch on dummy is capped
    const r101Dummy = recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: true })
    expect(r101Dummy.incremented).toBe(false)
    expect(r101Dummy.blockedByDummyCap).toBe(true)
    expect(prog.daCauQuyen!.punchCount).toBe(DA_CAU_DISCOVERY_THRESHOLD)

    // Real combat enemy advances beyond 100
    const r101Real = recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: false })
    expect(r101Real.incremented).toBe(true)
    expect(r101Real.newPunchCount).toBe(101)
  })

  it('unlocks Thai Huyen Kinh hook at 9,999 punches and scales linear y/100 infinitely beyond Tier 10 (999,999)', () => {
    const prog = createDefaultProgressionSlice()
    prog.daCauQuyen!.punchCount = DA_CAU_THAI_HUYEN_HOOK_THRESHOLD - 1
    expect(evaluateDaCauQuyenMastery(prog.daCauQuyen).thaiHuyenQuestHookUnlocked).toBe(false)

    const hookHit = recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: false })
    expect(hookHit.newPunchCount).toBe(9_999)
    expect(hookHit.thaiHuyenHookUnlockedNow).toBe(true)
    expect(hookHit.newTier).toBe(4)

    // Beyond 999,999: tier caps at 10, linear bonus y/100 keeps growing infinitely!
    prog.daCauQuyen!.punchCount = 1_500_000
    const snap = evaluateDaCauQuyenMastery(prog.daCauQuyen)
    expect(snap.tier).toBe(10)
    expect(snap.nextTierPunches).toBeNull()
    expect(snap.linearFlatBonusDamage).toBe(15_000)
    expect(snap.primordialRatio).toBe(0.55)
    expect(snap.armorPierceBonus).toBe(0.4)
    expect(snap.unlockedStageCount).toBe(3)
    expect(progressionSliceSchema.safeParse(prog).success).toBe(true)
  })

  it('unlocks stances progressively (T0-2 Chinh Kich L/R -> T3-5 Chinh Kich + Cau Quyen L/R -> T6+ charged Tan Phach 3rd hit)', () => {
    const prog = createDefaultProgressionSlice()
    const baseAuto = VO_MON_SKILL_BY_SLOT.auto
    const combo = new WorldComboSystem()

    // T0: 1 stage, only Chinh Kich L/R alternating naturally
    const sT0 = applyDaCauQuyenScalingToSkill(baseAuto, prog)
    expect(sT0.stages).toHaveLength(1)
    let seed = 0
    const rng = () => {
      seed = (seed + 0.37) % 1
      return seed
    }
    const c1 = combo.resolveAndAdvanceCast({ skill: sT0, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: rng })
    const c2 = combo.resolveAndAdvanceCast({ skill: sT0, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: rng })
    expect(['attack_dc_chinh_kich_l', 'attack_dc_chinh_kich_r']).toContain(c1.stage.animClipOverride)
    expect(['attack_dc_chinh_kich_l', 'attack_dc_chinh_kich_r']).toContain(c2.stage.animClipOverride)
    expect(c1.comboEntryMode).toBe('from_stance')
    expect(c2.comboEntryMode).toBe('from_stance')
    expect(c1.animStartOffsetSec).toBe(0)
    expect(c2.animStartOffsetSec).toBe(0)
    expect(c1.cooldownSec).toBe(1.17)
    expect(c2.cooldownSec).toBe(1.17)
    expect(c2.stage.animClipOverride).not.toBe(c1.stage.animClipOverride)

    // T3 (3,500 punches): 2 stages with combined Chinh Kich + Cau Quyen L/R variant pools
    prog.daCauQuyen!.punchCount = 3_500
    const sT3 = applyDaCauQuyenScalingToSkill(baseAuto, prog)
    expect(sT3.stages).toHaveLength(2)
    expect(sT3.stages[0]!.variantSpecs).toHaveLength(4)
    expect(sT3.armorPierceFraction).toBeGreaterThanOrEqual(0.08)
    expect(sT3.damageComponents).toEqual([{ kind: 'physical', ratio: 1 }])

    // T6 (60,000 punches): 3 stages, 3rd hit is 1:1 Co Long 091 (2 hits: 0.65x @ 0.67s + 1.10x @ 0.92s = 1.75x total)
    prog.daCauQuyen!.punchCount = 60_000
    const sT6 = applyDaCauQuyenScalingToSkill(baseAuto, prog)
    expect(sT6.stages).toHaveLength(3)
    const fin = sT6.stages[2]!
    expect(fin.animClipOverride).toBe('attack_dc_tan_phach_3')
    expect(fin.stagePowerRatio).toBe(0.65)
    expect(fin.flatBonusDamageScale).toBe(0.65)
    expect(fin.targetHurtAnimClip).toBe('hurt_colong_l1')
    expect(fin.vfx.vfx3d?.presetId).toBe('colong_091_tan_phach_cast')
    expect(fin.repeatHitSpec?.hitCount).toBe(2)
    expect(fin.repeatHitSpec?.perHitPowerRatio).toBe(1.1)
    expect(fin.repeatHitSpec?.perHitFlatBonusScale).toBe(1.1)
    expect(fin.repeatHitSpec?.perHitTargetHurtAnimClip).toBe('hurt_colong_t1')
    expect(fin.repeatHitSpec?.perHitVfx3d?.presetId).toBe('colong_091_tan_phach_hit2')
    expect(sT6.damageComponents).toEqual([
      { kind: 'physical', ratio: 0.78 },
      { kind: 'primordial', ratio: 0.22 },
    ])
  })

  it('deals strictly higher damage with y/100 linear bonus, primordial evolution, and 1.75x 2-hit 091 finisher', () => {
    const pipeline = new CombatHitPipeline()
    pipeline.setRandomSource(() => 0.99)
    const hero = makeEntity('hero', 200, 0)
    const armoredBoss = makeEntity('boss', 100, 3_500)

    const prog0 = createDefaultProgressionSlice()
    const skill0 = applyDaCauQuyenScalingToSkill(VO_MON_SKILL_BY_SLOT.auto, prog0)
    const hit0 = pipeline.resolveActionHit(hero, armoredBoss, {
      hitGroupId: 'hg_0', damageType: skill0.damageType, components: skill0.damageComponents,
      powerMultiplier: skill0.powerMultiplier, flatBonusDamage: skill0.flatBonusDamage,
      armorPierceFraction: skill0.armorPierceFraction, unevadable: true,
    })

    const prog10 = createDefaultProgressionSlice()
    prog10.daCauQuyen!.punchCount = 999_999
    const skill10 = applyDaCauQuyenScalingToSkill(VO_MON_SKILL_BY_SLOT.auto, prog10)
    const hit10Fast = pipeline.resolveActionHit(hero, armoredBoss, {
      hitGroupId: 'hg_10_fast', damageType: skill10.damageType, components: skill10.damageComponents,
      powerMultiplier: skill10.powerMultiplier, flatBonusDamage: skill10.flatBonusDamage,
      armorPierceFraction: skill10.armorPierceFraction, unevadable: true,
    })
    const stage3 = skill10.stages[2]!
    const hit10Phase1 = pipeline.resolveActionHit(hero, armoredBoss, {
      hitGroupId: 'hg_10_091_p1', damageType: skill10.damageType, components: skill10.damageComponents,
      powerMultiplier: skill10.powerMultiplier * stage3.stagePowerRatio,
      flatBonusDamage: (skill10.flatBonusDamage ?? 0) * (stage3.flatBonusDamageScale ?? 1),
      armorPierceFraction: (skill10.armorPierceFraction ?? 0) + (stage3.armorPierceFraction ?? 0),
      unevadable: true,
    })
    const hit10Phase2 = pipeline.resolveActionHit(hero, armoredBoss, {
      hitGroupId: 'hg_10_091_p2', damageType: skill10.damageType, components: skill10.damageComponents,
      powerMultiplier: skill10.powerMultiplier * (stage3.repeatHitSpec?.perHitPowerRatio ?? 1.1),
      flatBonusDamage: (skill10.flatBonusDamage ?? 0) * (stage3.repeatHitSpec?.perHitFlatBonusScale ?? 1.1),
      armorPierceFraction: (skill10.armorPierceFraction ?? 0) + (stage3.armorPierceFraction ?? 0),
      unevadable: true,
    })

    expect(hit10Fast.finalDamage).toBeGreaterThan(hit0.finalDamage + 9_900)
    expect(hit10Phase1.finalDamage + hit10Phase2.finalDamage).toBeGreaterThan(hit10Fast.finalDamage * 1.65)
  })

  it('permanently forfeits Tattered Page and Da Cau Quyen upon joining any sect and falls back to plain Vo Mon Tan Tu on exit', () => {
    const registry = createDefaultMartialSectRegistry()
    const player = createDefaultPlayerSlice(0)
    const prog = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()
    prog.daCauQuyen!.punchCount = 12_345
    prog.daCauQuyen!.thaiHuyenQuestHookUnlocked = true

    advanceSectEntryTrial(sect, registry, 'vo_dang', 3)
    const enrolled = enrollIntoSect({
      playerSlice: player, progressionSlice: prog, combatSlice: combat,
      sectSlice: sect, registry, sectId: 'vo_dang', nowMs: 1_000,
    })
    expect(enrolled.ok).toBe(true)
    expect(prog.ownedCombatHeartMethodIds).not.toContain(VO_MON_BASIC_KIT_ID)
    expect(prog.daCauQuyen).toEqual({
      punchCount: 0,
      tatteredPageForfeited: true,
      thaiHuyenQuestHookUnlocked: false,
    })
    expect(combat.equippedCombatKitId).not.toBe(VO_MON_BASIC_KIT_ID)

    // Leaving/betraying later NEVER restores Tattered Page
    const betrayed = betraySect({
      playerSlice: player, progressionSlice: prog, combatSlice: combat,
      sectSlice: sect, registry, nowMs: 2_000, reason: 'voluntary',
    })
    expect(betrayed.ok).toBe(true)
    expect(combat.equippedCombatKitId).toBe(VO_MON_TAN_TU_KIT_ID)
    expect(prog.ownedCombatHeartMethodIds).not.toContain(VO_MON_BASIC_KIT_ID)
    expect(recordDaCauQuyenPunchLanded({ progression: prog, targetIsImmortalDummy: false }).incremented).toBe(false)
  })
})
