import { enrollReturningSectMemberForTest } from '../orchestration/sectEnrollmentTestFixture'
// Unit and integration tests for M4 5 Wu Xing Professions (0 Stamina strictly), finite batch jobs,
// Gem Forge Assist, Alcohol/Xuat Gia sect block, SharedResourceWorld, SilverLedger UTC+0,
// LocalConsignmentMarket (10% tax / 2% deposit / 48h TTL / 10-15 slots), and Save v1 roundtrip.

import { describe, expect, it } from 'vitest'
import { PROFESSION_HEART_METHODS } from '../../data/heart-methods/heartMethodsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { GIA_HUNG_TOWN_ID } from '../../data/maps/giaHungZoneManifest'
import { LAC_DUONG_TOWN_ID } from '../../data/maps/lacDuongZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '../../data/maps/starterZoneManifest'
import { THIEU_LAM_ZONE_ID } from '../../data/maps/thieuLamZoneManifest'
import { PROFESSION_CONSUMABLES, PROFESSION_RECIPES } from '../../data/professions/wuXingProfessionCatalog'
import { WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import { createInMemorySaveStorage, LocalSaveRepository } from '../../services/save/LocalSaveRepository'
import {
  createDefaultM2SaveV1Slices,
  createDefaultSaveV1Slices,
  SaveCoordinator,
} from '../../services/save/SaveCoordinator'
import {
  BASE_CONSIGNMENT_SLOTS,
  CONSIGNMENT_LISTING_TTL_MS,
  MARKET_MAIL_TTL_MS,
  MAX_CONSIGNMENT_SLOTS,
  PROFESSION_ELEMENTS,
  computeDailySilverCapFromLucCanSum,
} from '../contracts/professionEconomy'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { MartialSectModule } from '../sect/MartialSectKit'
import { createDefaultSectSlice, advanceSectEntryTrial, enrollIntoSect } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { createDefaultSilverLedger, creditSilver, getUtcDayBucket } from '../economy/SilverLedger'
import { LocalSharedResourceWorld } from './SharedResourceWorld'
import {
  claimMatureProfessionJob,
  consumeProfessionItem,
  createDefaultProfessionEconomySlice,
  executeManualProfessionCraft,
  getEquippedProfessionElement,
  startTimedProfessionJob,
  stepProfessionJobs,
} from './WuXingProfessionSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

describe('M4 5-Element Wu Xing Professions, Shared Nodes & Consignment Market', () => {
  it('enforces 0 Stamina across all 5 professions, matures finite batch jobs once without auto-loop, and applies Gem Forge Assist', () => {
    let nowMs = 1_700_000_000_000
    const timeAuth = new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs })
    const storageMem: { raw: unknown | null } = { raw: null }
    const coord = new SessionCoordinator({
      timeAuthority: timeAuth,
      storage: {
        loadRaw: () => storageMem.raw,
        saveRaw: (env) => {
          storageMem.raw = env
        },
      },
    })

    const beforeStamina = coord.getDetachedSlices().player.staminaCurrent
    expect(beforeStamina).toBe(480)
    expect(PROFESSION_ELEMENTS).toHaveLength(5)
    for (const el of PROFESSION_ELEMENTS) {
      expect(PROFESSION_RECIPES.some((r) => r.element === el)).toBe(true)
    }
    expect(PROFESSION_CONSUMABLES.some((c) => c.isAlcohol)).toBe(true)

    // Restore save owning Metal Profession Heart Method, then bind Metal via Slot 3.
    const ownedProfBundle = coord.getDetachedSlices()
    ownedProfBundle.progression!.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id)
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: ownedProfBundle }, nowMs).restored).toBe(true)
    expect(coord.switchProfessionMethod(PROFESSION_HEART_METHODS[0]!.id).ok).toBe(true)
    expect(coord.getM4Snapshot().activeProfessionElement).toBe('metal')

    // Wrong-element craft must fail cleanly.
    const wrongElem = coord.performM4Action({
      kind: 'profession_start_job',
      recipeId: 'wood_burn_charcoal',
      jobId: 'job_wrong',
    })
    expect(wrongElem).toEqual({ ok: false, reason: 'matching_profession_required' })

    // Manual WASD move along dry clearing to starter iron node and harvest (0 Stamina).
    const starterIronNode = coord
      .getM4Snapshot()
      .zoneResourceNodes.find((n) => n.nodeId === 'node_starter_iron_unlimited')!
    const ironApproach = coord.getDetachedSlices()
    ironApproach.world.position = { x: starterIronNode.position.x + 115, y: starterIronNode.position.y }
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: ironApproach }, nowMs).restored).toBe(true)
    const snapNow = coord.getSnapshot()
    const dx = starterIronNode.position.x - snapNow.player.x
    const dy = starterIronNode.position.y - snapNow.player.y
    const dist = Math.hypot(dx, dy)
    if (dist > 1) coord.dispatchCommand({ kind: 'move_direction', dx: dx / dist, dy: dy / dist })
    for (let i = 0; i < 120; i += 1) {
      nowMs += 50
      coord.stepFrame(50)
      const cur = coord.getSnapshot()
      if (Math.hypot(starterIronNode.position.x - cur.player.x, starterIronNode.position.y - cur.player.y) <= 80) {
        coord.dispatchCommand({ kind: 'stop_move' })
        break
      }
    }
    const harvestRes = coord.performM4Action({ kind: 'world_harvest_node', nodeId: 'node_starter_iron_unlimited' })
    expect(harvestRes.ok).toBe(true)
    expect(coord.getDetachedSlices().player.staminaCurrent).toBe(480)

    // Prepare materials directly inside standalone slices to test finite job lifecycle & offline settle.
    const slices = createDefaultM2SaveV1Slices(nowMs)
    slices.progression.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id)
    slices.progression.equippedHeartMethods.professionId = PROFESSION_HEART_METHODS[0]!.id
    slices.equipment.materials = { tinh_luyen_thiet: 6, go_than: 2 }

    // Blueprint gating: zero blind equipment crafting without the required Basic Blueprint.
    expect(
      startTimedProfessionJob({
        recipeId: 'metal_forge_weapon_t0',
        quantity: 1,
        jobId: 'job_blade_missing_bp',
        nowMs,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_materials' })

    slices.equipment.materials.bp_basic_weapon_postnatal = 1
    const startRes = startTimedProfessionJob({
      recipeId: 'metal_forge_weapon_t0',
      quantity: 1,
      jobId: 'job_blade_1',
      nowMs,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
    })
    expect(startRes.ok).toBe(true)
    expect(startRes.job?.status).toBe('in_progress')
    expect(slices.equipment.materials.bp_basic_weapon_postnatal).toBe(0)

    // Before maturity: cannot claim.
    expect(
      claimMatureProfessionJob({
        jobId: 'job_blade_1',
        nowMs: nowMs + 10_000,
        playerSlice: slices.player,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
        natalWeaponSlice: slices.natalWeapon,
      }).reason,
    ).toBe('job_not_ready')

    // At maturity + step: turns ready_to_claim and stays finite (never spawns a new loop job).
    const matured = stepProfessionJobs(slices.professionEconomy, nowMs + 40_000)
    expect(matured).toBe(1)
    expect(slices.professionEconomy.activeJobs).toHaveLength(1)
    expect(slices.professionEconomy.activeJobs[0]?.status).toBe('ready_to_claim')

    const claimRes = claimMatureProfessionJob({
      jobId: 'job_blade_1',
      nowMs: nowMs + 40_000,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
      natalWeaponSlice: slices.natalWeapon,
    })
    expect(claimRes.ok).toBe(true)
    expect(slices.professionEconomy.activeJobs[0]?.status).toBe('claimed')
    expect(slices.equipment.bag).toHaveLength(1)
    expect(slices.equipment.bag[0]?.slotId).toBe('weapon')
    expect(slices.equipment.bag[0]?.blueprintId).toBe('bp_basic_weapon_postnatal')
    expect(slices.player.staminaCurrent).toBe(480)
    expect(slices.natalWeapon.exp).toBeGreaterThan(0)
  })

  it('blocks alcohol for Thieu Lam Xuat Gia, allows Tuc Gia with real combat stats, and verifies offline job settle', () => {
    const nowMs = 2_000_000_000_000
    const timeAuth = new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs })
    const coord = new SessionCoordinator({ timeAuthority: timeAuth })

    // Enroll as Thieu Lam Xuat Gia monk at the physical Shaolin mountain gate.
    const atShaolin = coord.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: atShaolin }, nowMs)
    expect(enrollReturningSectMemberForTest(coord, 'thieu_lam', 'xuat_gia').ok).toBe(true)

    const registry = createDefaultMartialSectRegistry()
    const slices = createDefaultM2SaveV1Slices(nowMs)
    const xuatGiaSect = createDefaultSectSlice()
    enrollIntoSect({
      sectId: 'thieu_lam',
      branch: 'xuat_gia',
      sectSlice: xuatGiaSect,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      combatSlice: slices.combat,
      registry,
      nowMs,
      currentZoneId: 'sect_tung_son_thieu_lam',
    })
    slices.equipment.materials = {
      my_tuu_ngo_dao: 2,
      thanh_tam_tra: 2,
      luong_kho_chien_tieu: 2,
      quang_sat: 4,
      than_cui: 2,
    }

    // Alcohol is blocked for Xuat Gia, tea & food are allowed with 0 stamina cost.
    expect(
      consumeProfessionItem({
        consumableId: 'my_tuu_ngo_dao',
        nowMs,
        playerSlice: slices.player,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
        sectSlice: xuatGiaSect,
        sectRegistry: registry,
      }),
    ).toEqual({ ok: false, reason: 'alcohol_forbidden_by_sect' })
    expect(
      consumeProfessionItem({
        consumableId: 'thanh_tam_tra',
        nowMs,
        playerSlice: slices.player,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
        sectSlice: xuatGiaSect,
        sectRegistry: registry,
      }).ok,
    ).toBe(true)

    // Switch to Tuc Gia and drink alcohol -> succeeds and buffs player Insight & activeCombatBuffs.
    const tucGiaSect = createDefaultSectSlice()
    advanceSectEntryTrial(tucGiaSect, registry, 'thieu_lam', 10, 'tuc_gia')
    slices.player.sectId = null
    enrollIntoSect({
      sectId: 'thieu_lam',
      branch: 'tuc_gia',
      sectSlice: tucGiaSect,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      combatSlice: slices.combat,
      registry,
      nowMs,
    })
    slices.sect = tucGiaSect
    const insightBefore = slices.player.insightCurrent
    expect(
      consumeProfessionItem({
        consumableId: 'my_tuu_ngo_dao',
        nowMs,
        playerSlice: slices.player,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
        sectSlice: tucGiaSect,
        sectRegistry: registry,
      }).ok,
    ).toBe(true)
    expect(slices.player.insightCurrent).toBe(insightBefore + 300)
    expect(slices.player.staminaCurrent).toBe(480)

    // Manual minigame craft & high-score check.
    slices.progression.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id)
    slices.progression.equippedHeartMethods.professionId = PROFESSION_HEART_METHODS[0]!.id
    expect(getEquippedProfessionElement(slices.progression)).toBe('metal')
    expect(
      executeManualProfessionCraft({
        recipeId: 'metal_smelt_iron_ingot',
        minigameScore01: 0.92,
        instanceIdPrefix: 'manual_test',
        nowMs,
        playerSlice: slices.player,
        progressionSlice: slices.progression,
        equipmentSlice: slices.equipment,
        economySlice: slices.professionEconomy,
        natalWeaponSlice: slices.natalWeapon,
      }).ok,
    ).toBe(true)
    expect(slices.equipment.materials.tinh_luyen_thiet).toBeGreaterThanOrEqual(2)

    // Offline restore must settle in-progress profession jobs to ready_to_claim cleanly.
    startTimedProfessionJob({
      recipeId: 'metal_smelt_iron_ingot',
      quantity: 1,
      jobId: 'offline_smelt',
      nowMs,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
    })
    const coord2 = new SessionCoordinator({ timeAuthority: timeAuth })
    const restored = coord2.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs + 60_000)
    expect(restored.restored).toBe(true)
    expect(coord2.getM4Snapshot().professionEconomy.activeJobs[0]?.status).toBe('ready_to_claim')
  })

  it('enforces SharedResourceWorld contested cooldowns, UTC+0 SilverLedger cap vs uncapped market_sale, LocalConsignmentMarket, and Save v1 roundtrip', () => {
    const worldApi = new LocalSharedResourceWorld()
    const prog = createDefaultProgressionSlice()
    prog.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id, PROFESSION_HEART_METHODS[2]!.id)
    prog.equippedHeartMethods.professionId = PROFESSION_HEART_METHODS[0]!.id
    const equip = createDefaultEquipmentSlice()
    equip.silver = 5_000
    const econ = createDefaultProfessionEconomySlice(0)

    // Contested node in Thieu Lam enforces cooldown cleanly.
    const thieuLamOre = SHARED_WORLD_RESOURCE_NODES.find(
      (n) => n.nodeId === 'node_thieu_lam_ancient_ore_contested',
    )!
    const thieuLamWorld = {
      currentZoneId: THIEU_LAM_ZONE_ID,
      position: { ...thieuLamOre.position },
      facing: 'south' as const,
      unlockedZoneIds: [THIEU_LAM_ZONE_ID, GIA_HUNG_TOWN_ID],
      unlockedRelayStationIds: [],
      storyFlags: {},
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    expect(
      worldApi.harvestNode({
        spendActivityEnergy: () => true,
        nodeId: 'node_thieu_lam_ancient_ore_contested',
        nowMs: 1_000,
        worldSlice: thieuLamWorld,
        progressionSlice: prog,
        equipmentSlice: equip,
        economySlice: econ,
      }).ok,
    ).toBe(true)
    expect(
      worldApi.harvestNode({
        spendActivityEnergy: () => true,
        nodeId: 'node_thieu_lam_ancient_ore_contested',
        nowMs: 50_000,
        worldSlice: thieuLamWorld,
        progressionSlice: prog,
        equipmentSlice: equip,
        economySlice: econ,
      }),
    ).toMatchObject({ ok: true, hoatLucSpent: 20 })
    expect(
      worldApi.harvestNode({
        spendActivityEnergy: () => true,
        nodeId: 'node_thieu_lam_ancient_ore_contested',
        nowMs: 121_000,
        worldSlice: thieuLamWorld,
        progressionSlice: prog,
        equipmentSlice: equip,
        economySlice: econ,
      }).ok,
    ).toBe(true)

    // UTC+0 SilverLedger cap with FIFO pending escrow & market_sale bypass.
    const ledger = createDefaultSilverLedger(0)
    const cap = computeDailySilverCapFromLucCanSum(15)
    const c1 = creditSilver(equip, ledger, cap + 700, 'convoy', 15, 1_000)
    expect(c1.credited).toBe(cap)
    expect(c1.escrowedAmount).toBe(700)
    expect(c1.cappedRemainder).toBe(0)
    expect(ledger.pendingEscrowSilver).toBe(700)
    expect(c1.bypassedDailyCap).toBe(false)

    // market_sale & market_refund are completely uncapped even when daily cap is full.
    const cMarket = creditSilver(equip, ledger, 2_500, 'market_sale', 15, 2_000)
    expect(cMarket.credited).toBe(2_500)
    expect(cMarket.bypassedDailyCap).toBe(true)
    expect(ledger.lifetimeMarketEarned).toBe(2_500)

    // UTC+0 rollover resets dailyGeneralEarned and releases FIFO escrow up to daily cap before queueing new credit.
    const nextUtcDayMs = 86_400_000 + 100
    expect(getUtcDayBucket(nextUtcDayMs)).toBe(1)
    const cNextDay = creditSilver(equip, ledger, 120, 'general', 15, nextUtcDayMs)
    expect(cNextDay.escrowReleased).toBe(cap)
    expect(cNextDay.credited).toBe(cap)
    expect(cNextDay.escrowedAmount).toBe(120)
    expect(cNextDay.dailyUsed).toBe(cap)
    expect(ledger.pendingEscrowSilver).toBe(700 - cap + 120)

    // Clock rollback must NOT reset dailyGeneralEarned.
    const cRollback = creditSilver(equip, ledger, 10, 'general', 15, 1_000)
    expect(cRollback.utcDayBucket).toBe(1)
    expect(cRollback.dailyUsed).toBe(cap)
    expect(ledger.pendingEscrowSilver).toBe(700 - cap + 130)

    // Consignment Market: 2% deposit, 3-8 slot cap via marketIntelHook, 10% tax net 0.90, origin: 'consignment', 48h & 7d TTL.
    const market = new LocalConsignmentMarket()
    const registry = createDefaultMartialSectRegistry()
    const brokerSect: MartialSectModule = {
      identity: {
        sectId: 'test_broker_sect',
        sectElement: 'earth',
        alignment: 'neutral',
        hubZoneId: GIA_HUNG_TOWN_ID,
        keyNpcIds: [],
      },
      entryTrial: { trialQuestIds: [] },
      ranksAndDuties: [],
      heartMethods: {
        cultivationHeartMethodIds: [],
        combatHeartMethodIds: ['vo_mon_tam_bo_quyen'],
        sectExclusive: true,
      },
      betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: false },
      createDefaultState: () => ({}),
      validatePersistedState: () => ({ ok: true, value: {}, errors: [] }),
      ports: {
        marketIntelHook: {
          getConsignmentSlotDelta: () => 5,
        },
      },
    }
    registry.register(brokerSect)
    const brokerSectSlice = createDefaultSectSlice()
    brokerSectSlice.activeSectId = 'test_broker_sect'
    expect(market.getMaxSlots(econ)).toBe(BASE_CONSIGNMENT_SLOTS)
    expect(market.getMaxSlots(econ, brokerSectSlice, registry)).toBe(MAX_CONSIGNMENT_SLOTS)

    const blade = createEquipmentItemInstance({
      instanceId: 'listed_blade_1',
      templateId: 'crafted_weapon_t0',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
    })
    equip.bag.push(blade)
    const silverBeforeList = equip.silver
    const listRes = market.createListing({
      listingId: 'list_1',
      sellerId: 'seller_a',
      itemKind: 'equipment',
      equipmentInstanceId: 'listed_blade_1',
      unitPriceSilver: 1_000,
      nowMs: 10_000,
      equipmentSlice: equip,
      economySlice: econ,
    })
    expect(listRes.ok).toBe(true)
    expect(listRes.listing?.depositSilver).toBe(20) // 2% upfront deposit.
    expect(equip.silver).toBe(silverBeforeList - 20)

    const buyerEquip = createDefaultEquipmentSlice()
    buyerEquip.silver = 2_000
    const buyRes = market.buyListing({
      listingId: 'list_1',
      buyerId: 'buyer_b',
      nowMs: 20_000,
      buyerEquipmentSlice: buyerEquip,
      economySlice: econ,
    })
    expect(buyRes.ok).toBe(true)
    expect(buyerEquip.silver).toBe(1_000)
    expect(buyerEquip.bag[0]?.origin).toBe('consignment')
    expect(buyRes.mail?.silverAmount).toBe(900) // 10% tax deducted -> 90%.
    expect(buyRes.mail?.refundDepositSilver).toBe(20)

    const claimMailRes = market.claimMail({
      mailId: buyRes.mail!.mailId,
      nowMs: 30_000,
      selfLucCanSum: 15,
      equipmentSlice: equip,
      economySlice: econ,
    })
    expect(claimMailRes.ok).toBe(true)
    expect(claimMailRes.creditedSilver).toBe(920) // 900 net + 20 deposit refund uncapped.

    // Bag-full protection: cancelListing & claimMail must preserve active listing / unclaimed mail without deleting item.
    const cancelBlade = createEquipmentItemInstance({
      instanceId: 'cancel_blade_1',
      templateId: 'crafted_weapon_t0',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
    })
    const sellerBagTest = createDefaultEquipmentSlice()
    sellerBagTest.silver = 1_000
    sellerBagTest.bag.push(cancelBlade)
    const cancelListRes = market.createListing({
      listingId: 'list_cancel_full',
      sellerId: 'seller_bag',
      itemKind: 'equipment',
      equipmentInstanceId: 'cancel_blade_1',
      unitPriceSilver: 200,
      nowMs: 35_000,
      equipmentSlice: sellerBagTest,
      economySlice: econ,
    })
    expect(cancelListRes.ok).toBe(true)
    const makeFiller = (idx: number) =>
      createEquipmentItemInstance({
        instanceId: `filler_${idx}`,
        templateId: 'crafted_weapon_t0',
        nameKey: 'f',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'common',
        origin: 'crafted',
      })
    for (let i = 0; i < 100; i += 1) sellerBagTest.bag.push(makeFiller(i))
    for (let i = 0; i < 20; i += 1) sellerBagTest.overflowQueue.push(makeFiller(100 + i))
    expect(
      market.cancelListing({
        listingId: 'list_cancel_full',
        sellerId: 'seller_bag',
        nowMs: 36_000,
        equipmentSlice: sellerBagTest,
        economySlice: econ,
      }),
    ).toEqual({ ok: false, reason: 'bag_full' })
    expect(econ.consignmentListings.find((l) => l.listingId === 'list_cancel_full')?.status).toBe('active')
    sellerBagTest.overflowQueue.pop()
    expect(
      market.cancelListing({
        listingId: 'list_cancel_full',
        sellerId: 'seller_bag',
        nowMs: 37_000,
        equipmentSlice: sellerBagTest,
        economySlice: econ,
      }).ok,
    ).toBe(true)
    expect(sellerBagTest.overflowQueue.some((i) => i.instanceId === 'cancel_blade_1')).toBe(true)

    // 48h expiry returns item to expired_return mail; > 7d mail expires.
    equip.materials.quang_sat = 5
    const expList = market.createListing({
      listingId: 'list_expire',
      sellerId: 'seller_a',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
      nowMs: 50_000,
      equipmentSlice: equip,
      economySlice: econ,
    })
    expect(expList.ok).toBe(true)
    expect(market.expireListings(econ, 50_000 + CONSIGNMENT_LISTING_TTL_MS)).toBe(1)
    const expMail = econ.marketMail.find((m) => m.kind === 'expired_return')!
    expect(expMail).toBeDefined()
    expect(
      market.claimMail({
        mailId: expMail.mailId,
        nowMs: 50_000 + CONSIGNMENT_LISTING_TTL_MS + MARKET_MAIL_TTL_MS + 1,
        selfLucCanSum: 15,
        equipmentSlice: equip,
        economySlice: econ,
      }),
    ).toEqual({ ok: false, reason: 'mail_not_found_or_expired' })

    // Save v1 coordinator roundtrips M4 slices cleanly & preserves M1 legacy omit parity.
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const saveCoord = new SaveCoordinator(repo)
    expect(saveCoord.registry.listKeys()).toContain('natalWeapon')
    expect(saveCoord.registry.listKeys()).toContain('professionEconomy')

    const m4Bundle = createDefaultM2SaveV1Slices(10_000)
    m4Bundle.natalWeapon.stage = 3
    m4Bundle.natalWeapon.inscribedCharacterId = 'chien'
    m4Bundle.natalWeapon.inscribedAtMs = 10_000
    saveCoord.saveSlices(m4Bundle, 20_000)
    const loaded = saveCoord.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.natalWeapon?.inscribedCharacterId).toBe('chien')

    // Invalid: inscribed character missing timestamp must fail Zod superRefine.
    const missingTsM4 = createDefaultM2SaveV1Slices(10_000)
    missingTsM4.natalWeapon.stage = 3
    missingTsM4.natalWeapon.inscribedCharacterId = 'chien'
    missingTsM4.natalWeapon.inscribedAtMs = null
    expect(saveCoord.parseAndValidateEnvelope({ version: 3, savedAtMs: 10_000, slices: missingTsM4 }).ok).toBe(false)

    // Invalid: stage < 3 with non-null inscribedCharacterId must fail Zod superRefine.
    const invalidM4 = createDefaultM2SaveV1Slices(10_000)
    invalidM4.natalWeapon.stage = 2
    invalidM4.natalWeapon.inscribedCharacterId = 'chien'
    invalidM4.natalWeapon.inscribedAtMs = 10_000
    expect(saveCoord.parseAndValidateEnvelope({ version: 3, savedAtMs: 10_000, slices: invalidM4 }).ok).toBe(false)

    // M1 save omitting M4 slices still loads cleanly.
    const legacyM1 = createDefaultSaveV1Slices(1_000)
    expect(saveCoord.saveSlices(legacyM1, 2_000).slices.natalWeapon).toBeUndefined()
    expect(saveCoord.loadFromRepository().ok).toBe(true)
  })

  it('keeps Slot 3 unequipped at fresh boot and unlocks apprentice profession methods via learn action or profession_master NPC', () => {
    const nowMs = 3_000_000_000_000
    const timeAuth = new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs })
    const coord = new SessionCoordinator({ timeAuthority: timeAuth })

    // Fresh boot keeps Slot 3 unequipped & empty ownedProfessionHeartMethodIds for M2 E2E parity.
    const fresh = coord.getDetachedSlices()
    expect(fresh.progression?.equippedHeartMethods.professionId).toBeNull()
    expect(fresh.progression?.ownedProfessionHeartMethodIds).toEqual([])

    // Invalid/unknown methodId rejected cleanly.
    expect(
      coord.performM4Action({ kind: 'profession_learn_method', methodId: 'unknown_method' }),
    ).toEqual({ ok: false, reason: 'invalid_profession_method' })

    // Learn apprentice Moc method -> duplicate rejected -> switchProfessionMethod succeeds immediately.
    expect(
      coord.performM4Action({ kind: 'profession_learn_method', methodId: 'profession_moc_lam_nong' }).ok,
    ).toBe(true)
    expect(
      coord.performM4Action({ kind: 'profession_learn_method', methodId: 'profession_moc_lam_nong' }),
    ).toMatchObject({ ok: false, reason: 'already_owned' })
    expect(coord.switchProfessionMethod('profession_moc_lam_nong').ok).toBe(true)
    expect(coord.getM4Snapshot().activeProfessionElement).toBe('wood')

    // Interacting with Lac Duong metal profession_master NPC opens the Lo Ren service without auto-unlocking legacy profession heart methods.
    const coord2 = new SessionCoordinator({ timeAuthority: timeAuth })
    const masterMetal = coord2
      .getResolvedWorldZone(LAC_DUONG_TOWN_ID)!
      .npcPlacements!.find((n) => n.npcId === 'npc_lac_duong_master_metal')!
    const slicesAtLacDuong = createDefaultM2SaveV1Slices(nowMs)
    slicesAtLacDuong.world.currentZoneId = LAC_DUONG_TOWN_ID
    slicesAtLacDuong.world.unlockedZoneIds.push(LAC_DUONG_TOWN_ID)
    slicesAtLacDuong.world.position = { ...masterMetal.position }
    expect(coord2.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: slicesAtLacDuong }, nowMs).restored).toBe(true)
    expect(coord2.getDetachedSlices().progression?.ownedProfessionHeartMethodIds).not.toContain('profession_kim_thiet_tuong')

    const npcRes = coord2.interactWorldNpc('npc_lac_duong_master_metal')
    expect(npcRes.ok).toBe(true)
    if (npcRes.ok) expect(npcRes.kind).toBe('open_profession_master')
    expect(coord2.getDetachedSlices().progression?.ownedProfessionHeartMethodIds).not.toContain('profession_kim_thiet_tuong')
  })

  it('[#11] enforces 60s wine CD and single active wine buff in consumeProfessionItem, and replaces PQ-HOA legacy thanh_tam_tra', () => {
    const startMs = 4_000_000_000_000
    const slices = createDefaultM2SaveV1Slices(startMs)
    slices.equipment.materials.ruou_thieu_dao_tu = 2
    slices.equipment.materials.ruou_do_khang = 2

    const first = consumeProfessionItem({
      consumableId: 'ruou_thieu_dao_tu',
      nowMs: startMs,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
    })
    expect(first.ok).toBe(true)
    expect(slices.professionEconomy.activeConsumableBuffs.filter((b) => b.isAlcohol)).toHaveLength(1)

    // Drinking a second wine within 60s fails with consumable_on_cooldown without consuming materials.
    const blocked = consumeProfessionItem({
      consumableId: 'ruou_do_khang',
      nowMs: startMs + 30_000,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
    })
    expect(blocked).toMatchObject({ ok: false, reason: 'consumable_on_cooldown' })
    expect(slices.equipment.materials.ruou_do_khang).toBe(2)

    // After 60s cooldown, drinking another wine succeeds and replaces the prior alcohol buff (zero 6-wine stacking).
    const second = consumeProfessionItem({
      consumableId: 'ruou_do_khang',
      nowMs: startMs + 60_000,
      playerSlice: slices.player,
      progressionSlice: slices.progression,
      equipmentSlice: slices.equipment,
      economySlice: slices.professionEconomy,
    })
    expect(second.ok).toBe(true)
    const activeAlcohol = slices.professionEconomy.activeConsumableBuffs.filter((b) => b.isAlcohol)
    expect(activeAlcohol).toHaveLength(1)
    expect(activeAlcohol[0]?.consumableId).toBe('ruou_do_khang')

    // PQ-HOA rewards live v3.2 wine (zero legacy thanh_tam_tra); consumables carry zero legacy Wu Xing resists.
    expect(WUXIA_QUESTS_BY_ID.get('PQ-HOA')?.rewards.materials).toEqual({ ruou_truc_diep_thanh: 2 })
    const legacyWuXingResists = new Set([
      'metalResistance',
      'woodResistance',
      'waterResistance',
      'fireResistance',
      'earthResistance',
    ])
    for (const c of PROFESSION_CONSUMABLES) {
      for (const m of c.statModifiers) {
        expect(legacyWuXingResists.has(m.stat), `${c.consumableId} leaked legacy ${m.stat}`).toBe(false)
      }
    }
  })
})
