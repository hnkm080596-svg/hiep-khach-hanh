// Unit tests for Tier 4 Passive Qi Budget (Breakthrough Quality bonus) and
// Dual-Seal Conditional Affixes (targetSeal x selfStack, clock-driven ICD >= 2.0s)
// covering all 4 showcase builds: Wudang, Shaolin, Five-Venom, and Peach-Blossom.

import { describe, expect, it } from 'vitest'
import { CANONICAL_DUAL_SEAL_AFFIXES, getDualSealAffixById } from '@/data/heart-methods/dualSealAffixCatalog'
import { createDefaultPlayerSlice } from '@/services/save/slices/playerSlice'
import { dualSealAffixDefSchema, MIN_DUAL_SEAL_ICD_SECONDS } from '../contracts/dualSealAffix'
import type { SharedPassiveDef } from '../contracts/progression'
import { createDefaultQualificationProfile } from '../contracts/qualifications'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { resolveCombatStats } from '../stats/StatCalculator'
import { DualSealAffixRunner } from './DualSealAffixRunner'
import {
  equipSharedPassive,
  getBestBreakthroughQuality,
  getMaxPassiveQiBudget,
  getUsedPassiveQiWeight,
} from './NodeSystem'

describe('Tier 4: Passive Qi Budget & Dual-Seal Conditional Affixes', () => {
  it('enforces Passive Qi Budget and expands budget by Breakthrough Quality (pham..vo_song)', () => {
    const player = createDefaultPlayerSlice(1_000)
    const prog = createDefaultProgressionSlice()
    const passives: Record<string, SharedPassiveDef> = {
      p_heavy_1: { passiveId: 'p_heavy_1', nameKey: 'a', descriptionKey: 'a', tags: ['t'], modifiers: [], passiveWeight: 3 },
      p_heavy_2: { passiveId: 'p_heavy_2', nameKey: 'b', descriptionKey: 'b', tags: ['t'], modifiers: [], passiveWeight: 3 },
      p_heavy_3: { passiveId: 'p_heavy_3', nameKey: 'c', descriptionKey: 'c', tags: ['t'], modifiers: [], passiveWeight: 3 },
    }
    const resolvePassive = (id: string) => passives[id]
    prog.unlockedPassiveIds = ['p_heavy_1', 'p_heavy_2', 'p_heavy_3']

    // Postnatal + pham = 6 budget -> fits 2 weight-3 passives (6/6), blocks 3rd (9 > 6).
    expect(getMaxPassiveQiBudget('postnatal', 'pham')).toBe(6)
    expect(equipSharedPassive(player, prog, 'p_heavy_1', resolvePassive).ok).toBe(true)
    expect(equipSharedPassive(player, prog, 'p_heavy_2', resolvePassive).ok).toBe(true)
    expect(getUsedPassiveQiWeight(prog.equippedPassiveIds, resolvePassive)).toBe(6)
    const blocked = equipSharedPassive(player, prog, 'p_heavy_3', resolvePassive)
    expect(blocked).toEqual({ ok: false, reason: 'passive_qi_budget_exceeded' })

    // Earning vo_song breakthrough quality adds +4 budget (6 + 4 = 10 >= 9) -> now succeeds!
    prog.breakthroughHistory.innate = { quality: 'vo_song', equipmentSuppressedCleared: true }
    expect(getBestBreakthroughQuality(prog)).toBe('vo_song')
    expect(getMaxPassiveQiBudget('postnatal', 'vo_song')).toBe(10)
    expect(equipSharedPassive(player, prog, 'p_heavy_3', resolvePassive).ok).toBe(true)
    expect(getUsedPassiveQiWeight(prog.equippedPassiveIds, resolvePassive)).toBe(9)
  })

  it('rejects any Dual-Seal affix schema with ICD < 2.0s', () => {
    const sample = structuredClone(CANONICAL_DUAL_SEAL_AFFIXES[0]!)
    const bad = { ...sample, icdSeconds: 1.5 }
    expect(dualSealAffixDefSchema.safeParse(bad).success).toBe(false)
    for (const affix of CANONICAL_DUAL_SEAL_AFFIXES) {
      expect(affix.icdSeconds).toBeGreaterThanOrEqual(MIN_DUAL_SEAL_ICD_SECONDS)
    }
  })

  it('runs Showcase 1 (Wudang Sword Speed Crit) & Showcase 2 (Shaolin Fist Ward Reflect) with strict ICD', () => {
    const stats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 100, vitality: 100 })
    const quals = createDefaultQualificationProfile()
    quals.weapons.sword = 140
    quals.weapons.fist = 140

    // Showcase 1: Wudang Taiji Sword Intent
    const wudangRunner = new DualSealAffixRunner()
    wudangRunner.syncActiveAffixes([getDualSealAffixById('affix_taiji_sword_intent')!])
    for (let i = 0; i < 3; i += 1) {
      wudangRunner.evaluateEvent({ event: 'on_hit', targetSealStacks: { earth: 1 }, stats, qualifications: quals })
    }
    const trigger1 = wudangRunner.evaluateEvent({
      event: 'on_agile_cast',
      targetSealStacks: { earth: 1 },
      stats,
      qualifications: quals,
    })
    expect(trigger1.triggeredAffixIds).toEqual(['affix_taiji_sword_intent'])
    expect(trigger1.cooldownReduceBySlot.ultimate).toBe(1.2)
    expect(wudangRunner.getActiveBuffModifiers().length).toBeGreaterThan(0)

    // Rebuilding stacks during ICD must NOT re-trigger before 5.0s elapsed.
    for (let i = 0; i < 3; i += 1) {
      wudangRunner.evaluateEvent({ event: 'on_hit', targetSealStacks: { earth: 1 }, stats, qualifications: quals })
    }
    wudangRunner.tick(2.5)
    const blockedByIcd = wudangRunner.evaluateEvent({
      event: 'on_agile_cast',
      targetSealStacks: { earth: 1 },
      stats,
      qualifications: quals,
    })
    expect(blockedByIcd.triggeredAffixIds).toEqual([])
    wudangRunner.tick(3.0)
    const afterIcd = wudangRunner.evaluateEvent({
      event: 'on_agile_cast',
      targetSealStacks: { earth: 1 },
      stats,
      qualifications: quals,
    })
    expect(afterIcd.triggeredAffixIds).toEqual(['affix_taiji_sword_intent'])

    // Showcase 2: Shaolin Vajra Ward Rebound
    const shaolinRunner = new DualSealAffixRunner()
    shaolinRunner.syncActiveAffixes([getDualSealAffixById('affix_vajra_ward_rebound')!])
    for (let i = 0; i < 3; i += 1) {
      shaolinRunner.evaluateEvent({ event: 'on_damage_taken', targetSealStacks: { metal: 1 }, stats, qualifications: quals })
    }
    const rebound = shaolinRunner.evaluateEvent({
      event: 'on_ward_break',
      targetSealStacks: { metal: 1 },
      stats,
      qualifications: quals,
    })
    expect(rebound.triggeredAffixIds).toEqual(['affix_vajra_ward_rebound'])
    expect(rebound.bonusDamage).toBeGreaterThan(0)
    expect(rebound.shieldWard).toBe(Math.round(stats.maxHp * 0.12))
  })

  it('runs Showcase 3 (Five-Venom Poison Chain) & Showcase 4 (Peach-Blossom Flute MP Burn) deterministically', () => {
    const stats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, attunement: 120, intelligence: 100 })
    const quals = createDefaultQualificationProfile()
    quals.weapons.hidden_flute = 150

    // Showcase 3: Five-Venom requires >= 4 wood target seals + 3 self stacks on reaction trigger.
    const venomRunner = new DualSealAffixRunner()
    venomRunner.syncActiveAffixes([getDualSealAffixById('affix_five_gu_poison_chain')!])
    for (let i = 0; i < 3; i += 1) {
      venomRunner.evaluateEvent({ event: 'on_hit', targetSealStacks: { wood: 3 }, stats, qualifications: quals })
    }
    const tooFewWoodSeals = venomRunner.evaluateEvent({
      event: 'on_reaction_triggered',
      targetSealStacks: { wood: 3 },
      stats,
      qualifications: quals,
    })
    expect(tooFewWoodSeals.triggeredAffixIds).toEqual([])
    const guBurst = venomRunner.evaluateEvent({
      event: 'on_reaction_triggered',
      targetSealStacks: { wood: 4 },
      stats,
      qualifications: quals,
    })
    expect(guBurst.triggeredAffixIds).toEqual(['affix_five_gu_poison_chain'])
    expect(guBurst.bonusDamage).toBeGreaterThan(0)
    expect(guBurst.healCutFraction).toBe(0.35)

    // Showcase 4: Peach-Blossom triggers on hit only when target has >= 2 water seals and MP ratio <= 0.40.
    const peachRunner = new DualSealAffixRunner()
    peachRunner.syncActiveAffixes([getDualSealAffixById('affix_emerald_sea_qi_drain')!])
    for (let i = 0; i < 3; i += 1) {
      peachRunner.evaluateEvent({ event: 'on_skill_cast', targetSealStacks: { water: 2 }, stats, qualifications: quals })
    }
    const highTargetMp = peachRunner.evaluateEvent({
      event: 'on_hit',
      targetSealStacks: { water: 2 },
      stats,
      qualifications: quals,
      targetMpRatio: 0.75,
    })
    expect(highTargetMp.triggeredAffixIds).toEqual([])
    const drained = peachRunner.evaluateEvent({
      event: 'on_hit',
      targetSealStacks: { water: 2 },
      stats,
      qualifications: quals,
      targetMpRatio: 0.35,
    })
    expect(drained.triggeredAffixIds).toEqual(['affix_emerald_sea_qi_drain'])
    expect(drained.targetMpDrainRatio).toBe(0.04)
    expect(drained.slowFraction).toBe(0.25)
  })
})
