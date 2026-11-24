// Canonical Tier 4 Dual-Seal Conditional Affix catalog for the 4 showcase builds:
// Sword Speed Crit (Wudang), Fist Ward Reflect (Shaolin), Poison Chain (Five-Venom),
// and Flute Control MP Burn (Peach-Blossom). Pure data-driven with zero sectId branches.

import {
  dualSealAffixDefSchema,
  type DualSealAffixDef,
} from '../../core/contracts/dualSealAffix'

export const CANONICAL_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  {
    // Showcase 1: Sword Speed Crit (Wudang archetype - Taiji Sword Intent)
    affixId: 'affix_taiji_sword_intent',
    nameKey: 'dualSealAffixes.affix_taiji_sword_intent.name',
    descriptionKey: 'dualSealAffixes.affix_taiji_sword_intent.desc',
    tags: ['sword', 'earth', 'crit', 'agile'],
    buildStackOnEvent: 'on_hit',
    triggerEvent: 'on_agile_cast',
    requiredTargetSeal: 'earth',
    requiredTargetSealStacks: 1,
    selfStackId: 'thai_cuc_y',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 8,
    icdSeconds: 5.0,
    qualificationRequirement: { weapon: 'sword', minWeapon: 120 },
    payoff: {
      cooldownReduceSlot: 'ultimate',
      cooldownReduceSec: 1.2,
      buffDurationSec: 4,
      buffModifiers: [
        {
          id: 'ds_taiji_earth_pen',
          sourceId: 'affix_taiji_sword_intent',
          sourceType: 'heart_method',
          stat: 'earthPenetration',
          flat: 12,
        },
        {
          id: 'ds_taiji_crit_dmg',
          sourceId: 'affix_taiji_sword_intent',
          sourceType: 'heart_method',
          stat: 'critDamageRating',
          flat: 80,
        },
      ],
    },
  },
  {
    // Showcase 2: Fist Ward Reflect (Shaolin archetype - Vajra Rebound)
    affixId: 'affix_vajra_ward_rebound',
    nameKey: 'dualSealAffixes.affix_vajra_ward_rebound.name',
    descriptionKey: 'dualSealAffixes.affix_vajra_ward_rebound.desc',
    tags: ['fist', 'metal', 'ward', 'guard'],
    buildStackOnEvent: 'on_damage_taken',
    triggerEvent: 'on_ward_break',
    requiredTargetSeal: 'metal',
    requiredTargetSealStacks: 1,
    selfStackId: 'kim_cang_kinh',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 10,
    icdSeconds: 6.0,
    qualificationRequirement: { weapon: 'fist', minWeapon: 120 },
    payoff: {
      bonusDamageMightRatio: 0.65,
      bonusDamageElement: 'metal',
      shieldWardMaxHpRatio: 0.12,
      buffDurationSec: 4,
      buffModifiers: [
        {
          id: 'ds_vajra_guard',
          sourceId: 'affix_vajra_ward_rebound',
          sourceType: 'heart_method',
          stat: 'guardRating',
          percent: 0.15,
        },
        {
          id: 'ds_vajra_avoid',
          sourceId: 'affix_vajra_ward_rebound',
          sourceType: 'heart_method',
          stat: 'critAvoidanceRating',
          percent: 0.15,
        },
      ],
    },
  },
  {
    // Showcase 3: Poison Chain (Five-Venom archetype - Five-Gu Resonance Chain)
    affixId: 'affix_five_gu_poison_chain',
    nameKey: 'dualSealAffixes.affix_five_gu_poison_chain.name',
    descriptionKey: 'dualSealAffixes.affix_five_gu_poison_chain.desc',
    tags: ['hidden_flute', 'wood', 'poison', 'reaction'],
    buildStackOnEvent: 'on_hit',
    triggerEvent: 'on_reaction_triggered',
    requiredTargetSeal: 'wood',
    requiredTargetSealStacks: 4,
    selfStackId: 'co_doc_an',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 10,
    icdSeconds: 5.0,
    qualificationRequirement: { weapon: 'hidden_flute', minWeapon: 120 },
    payoff: {
      bonusDamageMightRatio: 0.45,
      bonusDamageElement: 'wood',
      healCutFraction: 0.35,
      buffDurationSec: 4,
      buffModifiers: [
        {
          id: 'ds_five_gu_potency',
          sourceId: 'affix_five_gu_poison_chain',
          sourceType: 'heart_method',
          stat: 'ailmentPotencyRating',
          percent: 0.12,
        },
      ],
    },
  },
  {
    // Showcase 4: Flute Control MP Burn (Peach-Blossom archetype - Emerald Sea Qi Drain)
    affixId: 'affix_emerald_sea_qi_drain',
    nameKey: 'dualSealAffixes.affix_emerald_sea_qi_drain.name',
    descriptionKey: 'dualSealAffixes.affix_emerald_sea_qi_drain.desc',
    tags: ['hidden_flute', 'water', 'control', 'mp_burn'],
    buildStackOnEvent: 'on_skill_cast',
    triggerEvent: 'on_hit',
    requiredTargetSeal: 'water',
    requiredTargetSealStacks: 2,
    selfStackId: 'am_luat_van',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 9,
    icdSeconds: 4.5,
    qualificationRequirement: { weapon: 'hidden_flute', minWeapon: 120 },
    maxTargetMpRatio: 0.4,
    payoff: {
      targetMpDrainMaxRatio: 0.04,
      slowFraction: 0.25,
      buffDurationSec: 2.5,
      buffModifiers: [
        {
          id: 'ds_emerald_potency',
          sourceId: 'affix_emerald_sea_qi_drain',
          sourceType: 'heart_method',
          stat: 'ailmentPotencyRating',
          percent: 0.15,
        },
      ],
    },
  },
].map((entry) => dualSealAffixDefSchema.parse(entry))

const DUAL_SEAL_AFFIX_BY_ID: ReadonlyMap<string, DualSealAffixDef> = new Map(
  CANONICAL_DUAL_SEAL_AFFIXES.map((entry) => [entry.affixId, entry]),
)

export function getDualSealAffixById(affixId: string): DualSealAffixDef | undefined {
  return DUAL_SEAL_AFFIX_BY_ID.get(affixId)
}
