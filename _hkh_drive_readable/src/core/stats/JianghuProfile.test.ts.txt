// Unit tests for Tier 3 Jianghu Social & Progression Profile:
// insight (<= 20% node discount), karma alignment, reputation (10->15 slots, 2%->1% deposit,
// invariant 10% market tax), and fortune (PvE/Profession only, 0% PvP or Outfit Gacha).

import { describe, expect, it } from 'vitest'
import { createDefaultJianghuProfile, jianghuProfileSchema } from '../contracts/jianghu'
import { CONSIGNMENT_TAX_RATE } from '../contracts/professionEconomy'
import { LocalOutfitGachaRpc } from '../cosmetic/LocalOutfitGachaRpc'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import { respecHeartMethodNodes, upgradeHeartMethodNode } from '../nodes/NodeSystem'
import {
  claimMatureProfessionJob,
  createDefaultProfessionEconomySlice,
  startTimedProfessionJob,
} from '../profession/WuXingProfessionSystem'
import { triggerOnlineRandomEncounter } from '../quest/RandomEncounterDirector'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { createDefaultPlayerSlice } from '@/services/save/slices/playerSlice'
import {
  INVARIANT_CONSIGNMENT_TAX_RATE,
  MAX_FORTUNE_ENCOUNTER_PITY_BONUS,
  MAX_FORTUNE_PROFESSION_YIELD_BONUS,
  MAX_NODE_INSIGHT_DISCOUNT,
  MIN_CONSIGNMENT_DEPOSIT_RATE,
  computeDiscountedNodeInsightCost,
  computeEffectiveInsight,
  computeFortunePveProfessionBonuses,
  computeKarmaAlignmentStatus,
  computeNodeInsightDiscount,
  computeReputationMarketBenefits,
} from './JianghuProfile'
import { getCombatHeartMethodById } from '@/data/heart-methods/heartMethodsCatalog'

describe('Tier 3: Jianghu Social & Progression Profile', () => {
  it('caps Ngo Tinh node insightCurrent discount at 20% and prevents respec infinite-insight exploit', () => {
    expect(jianghuProfileSchema.safeParse(createDefaultJianghuProfile()).success).toBe(true)
    expect(computeEffectiveInsight(10, 0)).toBe(0)
    expect(computeNodeInsightDiscount(0)).toBe(0)

    const highEff = computeEffectiveInsight(10_000, 10_000)
    const maxDiscount = computeNodeInsightDiscount(highEff)
    expect(maxDiscount).toBeLessThanOrEqual(MAX_NODE_INSIGHT_DISCOUNT)
    expect(maxDiscount).toBeGreaterThan(0.19)
    expect(computeDiscountedNodeInsightCost(100, 0.99)).toBe(80)

    const player = createDefaultPlayerSlice(1_000)
    player.insightCurrent = 1_000
    player.totalInsightGained = 1_000
    const prog = createDefaultProgressionSlice()
    const kit = getCombatHeartMethodById('vo_mon_basic_kit')!
    const rootNode = kit.nodes[0]!
    const baseCost = rootNode.insightCostByLevel[0]!

    const up = upgradeHeartMethodNode({
      playerSlice: player,
      progressionSlice: prog,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
      nodeId: rootNode.nodeId,
      insightDiscountFraction: 0.2,
    })
    expect(up.ok).toBe(true)
    expect(up.insightSpent).toBe(Math.round(baseCost * 0.8))

    // Even if respec is called with 0 discount, insightCurrent can never exceed totalInsightGained.
    const respec = respecHeartMethodNodes({
      playerSlice: player,
      progressionSlice: prog,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
      insightDiscountFraction: 0,
    })
    expect(respec.ok).toBe(true)
    expect(player.insightCurrent).toBeLessThanOrEqual(player.totalInsightGained)
  })

  it('computes Karma alignment status and clears chivalrous perks when Sat Khi is active', () => {
    expect(computeKarmaAlignmentStatus(0, 0).band).toBe('neutral')
    const chiv = computeKarmaAlignmentStatus(1_000, 0)
    expect(chiv.band).toBe('chivalrous')
    expect(chiv.merchantDiscountFraction).toBe(0.05)

    const red = computeKarmaAlignmentStatus(1_000, 100)
    expect(red.band).toBe('notorious')
    expect(red.isRedName).toBe(true)
    expect(red.merchantDiscountFraction).toBe(0)
  })

  it('scales Reputation market slots 3->8 while hard-locking invariant 2% deposit and 10% market tax', () => {
    const market = new LocalConsignmentMarket()
    const economy = createDefaultProfessionEconomySlice(1_000)
    const sellerEquip = createDefaultEquipmentSlice(10_000)
    const buyerEquip = createDefaultEquipmentSlice(10_000)
    sellerEquip.materials.iron_ore = 20

    expect(market.getMaxSlots(economy, undefined, undefined, 0)).toBe(3)
    expect(market.getMaxSlots(economy, undefined, undefined, 600)).toBe(6)
    expect(market.getMaxSlots(economy, undefined, undefined, 5_000)).toBe(8)

    const lowRep = computeReputationMarketBenefits(0)
    const highRep = computeReputationMarketBenefits(5_000)
    expect(lowRep.depositRate).toBe(0.02)
    expect(highRep.depositRate).toBe(MIN_CONSIGNMENT_DEPOSIT_RATE)
    expect(highRep.depositRate).toBe(0.02)
    expect(lowRep.taxRate).toBe(INVARIANT_CONSIGNMENT_TAX_RATE)
    expect(highRep.taxRate).toBe(CONSIGNMENT_TAX_RATE)

    // Create listing with max reputation -> deposit stays invariant 2% (20 silver on 1000), sale tax stays 10% (100 silver).
    const listed = market.createListing({
      listingId: 'rep_list_1',
      sellerId: 'seller_a',
      itemKind: 'material',
      materialId: 'iron_ore',
      quantity: 10,
      unitPriceSilver: 100,
      nowMs: 2_000,
      equipmentSlice: sellerEquip,
      economySlice: economy,
      reputation: 5_000,
    })
    expect(listed.ok).toBe(true)
    expect(listed.listing?.depositSilver).toBe(20)

    const sold = market.buyListing({
      listingId: 'rep_list_1',
      buyerId: 'buyer_b',
      nowMs: 3_000,
      buyerEquipmentSlice: buyerEquip,
      economySlice: economy,
    })
    expect(sold.ok).toBe(true)
    expect(sold.mail?.silverAmount).toBe(900) // 1000 - 10% invariant tax = 900
    expect(sold.mail?.refundDepositSilver).toBe(20)
  })

  it('restricts Fortune strictly to PvE encounter pity and Profession yield with 0% Gacha/PvP effect', () => {
    const low = computeFortunePveProfessionBonuses(0)
    const max = computeFortunePveProfessionBonuses(1_000)
    expect(low.encounterPityMultiplier).toBe(1)
    expect(low.professionYieldBonus).toBe(0)
    expect(max.encounterPityMultiplier).toBeLessThanOrEqual(1 + MAX_FORTUNE_ENCOUNTER_PITY_BONUS)
    expect(max.encounterPityMultiplier).toBeGreaterThan(1.25)
    expect(max.professionYieldBonus).toBeLessThanOrEqual(MAX_FORTUNE_PROFESSION_YIELD_BONUS)
    expect(max.professionYieldBonus).toBeGreaterThan(0.17)
    expect(max.pvpCombatMultiplier).toBe(1)
    expect(max.gachaRateDelta).toBe(0)

    // PvE Random Encounter pity accelerates with fortune.
    const w0 = createDefaultWuxiaContentSlice(10_000)
    const wHigh = createDefaultWuxiaContentSlice(10_000)
    triggerOnlineRandomEncounter({
      wuxiaSlice: w0,
      nowMs: 10_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
      fortune: 0,
    })
    triggerOnlineRandomEncounter({
      wuxiaSlice: wHigh,
      nowMs: 10_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
      fortune: 500,
    })
    expect(wHigh.randomEncounters.legendaryPityScore).toBeGreaterThan(w0.randomEncounters.legendaryPityScore)

    // Profession batch job benefits from fortune material yield bonus.
    const playerHigh = createDefaultPlayerSlice(1_000)
    playerHigh.jianghu = { insight: 0, karma: 0, reputation: 0, fortune: 1_000 }
    const prog = createDefaultProgressionSlice()
    prog.ownedProfessionHeartMethodIds.push('profession_kim_thiet_tuong')
    prog.equippedHeartMethods.professionId = 'profession_kim_thiet_tuong'
    const equip = createDefaultEquipmentSlice(1_000)
    equip.materials.quang_sat = 100
    equip.materials.than_cui = 100
    const econ = createDefaultProfessionEconomySlice(1_000)
    const started = startTimedProfessionJob({
      recipeId: 'metal_smelt_iron_ingot',
      quantity: 10,
      jobId: 'job_fortune_1',
      nowMs: 1_000,
      progressionSlice: prog,
      equipmentSlice: equip,
      economySlice: econ,
    })
    expect(started.ok).toBe(true)
    const claimed = claimMatureProfessionJob({
      jobId: 'job_fortune_1',
      nowMs: started.job!.completesAtMs + 1_000,
      playerSlice: playerHigh,
      progressionSlice: prog,
      equipmentSlice: equip,
      economySlice: econ,
    })
    expect(claimed.ok).toBe(true)
    expect(equip.materials.tinh_luyen_thiet).toBeGreaterThan(10)

    // Outfit Gacha RPC is 100% deterministic & completely immune to Fortune.
    const gacha = new LocalOutfitGachaRpc()
    const gSliceA = createDefaultWuxiaContentSlice(1_000)
    const gSliceB = createDefaultWuxiaContentSlice(1_000)
    gSliceA.cosmeticGacha.outfitTokens = 10
    gSliceB.cosmeticGacha.outfitTokens = 10
    const seq = [0.5, 0.2, 0.8, 0.4, 0.1, 0.6, 0.9, 0.3, 0.7, 0.25]
    let iA = 0
    let iB = 0
    const pullA = gacha.pullOutfits({ count: 10, nowMs: 2_000, wuxiaSlice: gSliceA, roll01: () => seq[iA++ % seq.length]! })
    const pullB = gacha.pullOutfits({ count: 10, nowMs: 2_000, wuxiaSlice: gSliceB, roll01: () => seq[iB++ % seq.length]! })
    expect(pullA.items).toEqual(pullB.items)
  })
})
