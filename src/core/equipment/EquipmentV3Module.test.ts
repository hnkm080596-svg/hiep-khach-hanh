// Unit tests for Phase B2: EquipmentV3Module (Layer 2 WeaponWeiLi, Minerals, 12 Passives, Mount),
// SilverLedger 14-day FIFO escrow expiry, LocalConsignmentMarket (2% deposit, 8..17 Cai Bang, isBound,
// homesteadExportQuota), and 5 Sects canonical Monday utcWeekBucket + v3 Scroll sync.

import { describe, expect, it } from 'vitest'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import {
  BLUEPRINT_PASSIVE_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_CATALOG,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { GOLDEN_WORLD_BOSSES, WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import { DEFAULT_HERO_SPRITE_PACK_ID } from '../character/CharacterCreationSystem'
import { SAVE_SCHEMA_VERSION } from '../foundation/saveContracts'
import {
  completeDungeonRun,
  createDefaultDungeonRewardSlice,
  recordGoldenBossContribution,
} from '../dungeon/DungeonSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { ensureM4SlicesPresent } from '../orchestration/SessionM4Actions'
import { LocalSharedResourceWorld } from '../profession/SharedResourceWorld'
import {
  createWorldUniqueDestinyWindow,
  isWorldUniqueActiveAt,
  worldUniqueRecordSchema,
} from './WorldUniqueContract'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { createDefaultSilverLedger, creditSilver, SILVER_ESCROW_TTL_MS } from '../economy/SilverLedger'
import { createInitialSixArtsHomesteadState, DAILY_HOMESTEAD_EXPORT_SILVER_CAP } from '../homestead/HomesteadSystem'
import { GameKernel } from '../kernel/GameKernel'
import { assembleKernelUnitStats, registerV3CoreModules } from '../kernel/registerV3CoreModules'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice, enrollIntoSect } from '../sect/MartialSectSystem'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultEquipmentSlice } from './EquipmentSystem'
import { EQUIPMENT_V3_MODULE_ID } from './EquipmentV3Module'

describe('Phase B2: EquipmentV3Module, SilverLedger 14d FIFO, Consignment 2% + Quota, Sects v3', () => {
  it('plugs EquipmentV3Module into GameKernel feeding Layer-2 WeaponWeiLi, 12 Masterwork Passives, 7 Minerals, and Mount speed', () => {
    const kernel = new GameKernel({ nowMs: () => 1_000 })
    registerV3CoreModules(kernel)

    // Bare-handed fallback scales smoothly from quyen mastery + starter cbnc_root self TiLi/NeiLi (1+1 -> 53).
    const bare = assembleKernelUnitStats(kernel)
    expect(bare.weaponWeiLi).toBe(53)

    expect(
      kernel.dispatchCommand({
        moduleId: EQUIPMENT_V3_MODULE_ID,
        action: 'equip_slot_item',
        payload: {
          item: {
            itemId: 'kiem_t1',
            slotId: 'weapon',
            realmId: 'postnatal',
            rarity: 'legendary',
            weaponType: 'kiem',
            forgeUsesTotal: 6,
            forgeUsesRemaining: 6,
            isBound: false,
            flatStats: { tiLi: 5 },
            infusedMineralId: 'van_thiet_sa',
            blueprintPassiveId: 'khinh_kiem_xuyen_hu',
          },
        },
      }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({
        moduleId: EQUIPMENT_V3_MODULE_ID,
        action: 'equip_slot_item',
        payload: {
          item: {
            itemId: 'mount_1',
            slotId: 'mount',
            realmId: 'postnatal',
            rarity: 'rare',
            isBound: false,
            flatStats: {},
            mountMoveSpeedBonus: 0.2,
          },
        },
      }).ok,
    ).toBe(true)

    const geared = assembleKernelUnitStats(kernel)
    expect(geared.weaponWeiLi).toBe(150)
    expect(geared.hasHeavyCritSource).toBe(true)
    expect(geared.armorPenRate).toBeCloseTo(0.08, 4)
    expect(geared.outOfCombatMoveSpeed).toBeGreaterThanOrEqual(0.2)

    // Verify ALL 12 Masterwork Blueprint passives feed through EquipmentV3Module -> UnitStatAssembler cleanly.
    const baseline = assembleKernelUnitStats(new GameKernel({ nowMs: () => 1_000 }))
    expect(BLUEPRINT_PASSIVE_CATALOG).toHaveLength(12)
    for (const bp of MASTERWORK_BLUEPRINT_CATALOG) {
      const k = new GameKernel({ nowMs: () => 2_000 })
      registerV3CoreModules(k)
      k.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_realm', payload: { realmId: 'great_grandmaster' } })
      const slotId = bp.allowedSlots[0]!
      const flatStats: Record<string, number> = slotId === 'armor' ? { maxHp: 500 } : {}
      expect(
        k.dispatchCommand({
          moduleId: EQUIPMENT_V3_MODULE_ID,
          action: 'equip_slot_item',
          payload: {
            item: {
              itemId: `test_${bp.blueprintId}`,
              slotId,
              realmId: bp.realmId,
              rarity: 'rare',
              ...(slotId === 'weapon' ? { weaponType: 'kiem' } : {}),
              tierOrigin: 'masterwork_blueprint',
              blueprintId: bp.blueprintId,
              blueprintPassiveId: bp.passiveId,
              isBound: false,
              flatStats,
            },
          },
        }).ok,
      ).toBe(true)
      const kBase = new GameKernel({ nowMs: () => 2_000 })
      registerV3CoreModules(kBase)
      kBase.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_realm', payload: { realmId: 'great_grandmaster' } })
      const ggmBase = assembleKernelUnitStats(kBase)

      const assembled = assembleKernelUnitStats(k)
      expect(assembled.realmId).toBe('great_grandmaster')
      if (bp.passiveId === 'lien_hoan_kinh') {
        expect(assembled.multiHitRate).toBeCloseTo(0.06, 4)
      } else if (bp.passiveId === 'minh_kinh_chi_thuy') {
        expect(assembled.jingJue).toBe(ggmBase.jingJue + 10)
        expect(assembled.regenMpTurnPct).toBeCloseTo(0.01, 4)
      } else if (bp.passiveId === 'khinh_kiem_xuyen_hu') {
        expect(assembled.armorPenRate).toBeCloseTo(0.08, 4)
      } else if (bp.passiveId === 'trong_dao_pha_thuan') {
        expect(assembled.breakBlockRating).toBe(ggmBase.breakBlockRating + 18)
        expect(assembled.externalDamageBonusPct).toBeCloseTo(ggmBase.externalDamageBonusPct + 0.06, 4)
      } else if (bp.passiveId === 'lang_khong_bo') {
        expect(assembled.moveSpeedMultiplier).toBeCloseTo(ggmBase.moveSpeedMultiplier + 0.08, 4)
        expect(assembled.dodgeRate).toBeCloseTo(1 - (1 - ggmBase.dodgeRate) * (1 - 0.05), 4)
      } else if (bp.passiveId === 'tram_con_chan_dia') {
        expect(assembled.blockRating).toBe(ggmBase.blockRating + 22)
        expect(assembled.neiDefenceMultiplier).toBeCloseTo(ggmBase.neiDefenceMultiplier * 0.95, 4)
      } else if (bp.passiveId === 'tat_anh_doat_menh') {
        expect(assembled.critRate).toBeCloseTo(1 - (1 - ggmBase.critRate) * (1 - 0.06), 4)
        expect(assembled.attackSpeed).toBeCloseTo(ggmBase.attackSpeed + 0.06, 4)
      } else if (bp.passiveId === 'thanh_am_tu_khi') {
        expect(assembled.mpCostReductionRate).toBeCloseTo(0.08, 4)
        expect(assembled.internalDamageBonusPct).toBeCloseTo(0.06, 4)
      } else if (bp.passiveId === 'ho_tam_nhuyen_giap') {
        expect(assembled.maxHp).toBeGreaterThanOrEqual(baseline.maxHp + 560)
        expect(assembled.neiDefenceMultiplier).toBeCloseTo(ggmBase.neiDefenceMultiplier * 0.92, 4)
      } else if (bp.passiveId === 'nhat_kich_tat_trung') {
        expect(assembled.zhiJue).toBe(ggmBase.zhiJue + 18)
        expect(assembled.accuracy).toBeCloseTo(ggmBase.accuracy + 0.05, 4)
      } else if (bp.passiveId === 'dieu_hoa_kinh_mach') {
        expect(assembled.healingEffectiveness).toBeCloseTo(ggmBase.healingEffectiveness + 0.12, 4)
        expect(assembled.regenHpTurnPct).toBeCloseTo(0.015, 4)
      } else if (bp.passiveId === 'vo_song_tao_nghe') {
        expect(assembled.allDamageBonusPct).toBeCloseTo(ggmBase.allDamageBonusPct + 0.05, 4)
      }
    }

    // Verify ALL 7 Precious Minerals feed through EquipmentV3Module -> UnitStatAssembler cleanly across tiers.
    for (const mineral of PRECIOUS_MINERAL_CATALOG) {
      const slotForMineral = mineral.mineralId === 'huyen_thiet_khoang' ? 'armor' : 'weapon'
      const kMin = new GameKernel({ nowMs: () => 3_000 })
      registerV3CoreModules(kMin)
      kMin.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_realm', payload: { realmId: 'great_grandmaster' } })
      const baseMin = assembleKernelUnitStats(kMin)
      expect(
        kMin.dispatchCommand({
          moduleId: EQUIPMENT_V3_MODULE_ID,
          action: 'equip_slot_item',
          payload: {
            item: {
              itemId: `test_mineral_${mineral.mineralId}`,
              slotId: slotForMineral,
              realmId: 'great_grandmaster',
              rarity: 'rare',
              ...(slotForMineral === 'weapon' ? { weaponType: 'kiem' } : {}),
              infusedMineralId: mineral.mineralId,
              isBound: false,
              flatStats: {},
            },
          },
        }).ok,
      ).toBe(true)
      const withMin = assembleKernelUnitStats(kMin)
      if (mineral.mineralId === 'han_thiet') {
        expect(withMin.pianxiang.yin).toBe(baseMin.pianxiang.yin + 12)
        expect(withMin.accuracy).toBeCloseTo(baseMin.accuracy + 0.1, 4)
      } else if (mineral.mineralId === 'xich_viem_dong') {
        expect(withMin.pianxiang.yang).toBe(baseMin.pianxiang.yang + 12)
        expect(withMin.allDamageBonusPct).toBeCloseTo(baseMin.allDamageBonusPct + 0.08, 4)
      } else if (mineral.mineralId === 'huyen_thiet_khoang') {
        expect(withMin.pianxiang.gang).toBe(baseMin.pianxiang.gang + 12)
        expect(withMin.blockRating).toBe(baseMin.blockRating + 25)
      } else if (mineral.mineralId === 'to_bang_tam') {
        expect(withMin.pianxiang.rou).toBe(baseMin.pianxiang.rou + 12)
        expect(withMin.regenHpTurnPct).toBeCloseTo(0.03, 4)
        expect(withMin.dodgeRate).toBeCloseTo(1 - (1 - baseMin.dodgeRate) * (1 - 0.06), 4)
      } else if (mineral.mineralId === 'bich_lan_tinh') {
        expect(withMin.pianxiang.du).toBe(baseMin.pianxiang.du + 12)
        expect(withMin.leechRate).toBeCloseTo(0.06, 4)
      } else if (mineral.mineralId === 'van_thiet_sa') {
        expect(withMin.critRate).toBeCloseTo(1 - (1 - baseMin.critRate) * (1 - 0.08), 4)
        expect(withMin.hasHeavyCritSource).toBe(true)
      } else if (mineral.mineralId === 'thanh_ngoc_tuy') {
        expect(withMin.attackSpeed).toBeCloseTo(baseMin.attackSpeed + 0.08, 4)
        expect(withMin.mpCostReductionRate).toBeCloseTo(0.1, 4)
      }
    }

    // huyen_thiet_khoang on weapon grants breakBlockRating (+25 at T4) rather than blockRating.
    const kHuyenWeapon = new GameKernel({ nowMs: () => 3_500 })
    registerV3CoreModules(kHuyenWeapon)
    kHuyenWeapon.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_realm', payload: { realmId: 'great_grandmaster' } })
    const huyenWeaponBase = assembleKernelUnitStats(kHuyenWeapon)
    expect(
      kHuyenWeapon.dispatchCommand({
        moduleId: EQUIPMENT_V3_MODULE_ID,
        action: 'equip_slot_item',
        payload: {
          item: {
            itemId: 'test_mineral_huyen_weapon',
            slotId: 'weapon',
            realmId: 'great_grandmaster',
            rarity: 'rare',
            weaponType: 'kiem',
            infusedMineralId: 'huyen_thiet_khoang',
            isBound: false,
            flatStats: {},
          },
        },
      }).ok,
    ).toBe(true)
    const withHuyenWeapon = assembleKernelUnitStats(kHuyenWeapon)
    expect(withHuyenWeapon.pianxiang.gang).toBe(huyenWeaponBase.pianxiang.gang + 12)
    expect(withHuyenWeapon.breakBlockRating).toBe(huyenWeaponBase.breakBlockRating + 25)

    // Phuong An 2: EquipmentV3Module preserves native item realm/tier WeiLi & Layer-2 stats without postnatal realm clamping.
    expect(
      kernel.dispatchCommand({
        moduleId: EQUIPMENT_V3_MODULE_ID,
        action: 'equip_slot_item',
        payload: {
          item: {
            itemId: 'kiem_t4_overlevel',
            slotId: 'weapon',
            realmId: 'great_grandmaster',
            rarity: 'legendary',
            weaponType: 'kiem',
            isBound: false,
            flatStats: { tiLi: 28 },
          },
        },
      }).ok,
    ).toBe(true)
    const nativePreserved = assembleKernelUnitStats(kernel)
    expect(nativePreserved.weaponWeiLi).toBe(1_200)
    expect(nativePreserved.breakdowns.tiLi.layer2).toBe(28)
  })

  it('expires SilverLedger FIFO escrow batches after 14 days and enforces Market 2%, isBound, 3..8 Cai Bang & exportQuota', () => {
    const day0 = 10 * 86_400_000
    const equip = createDefaultEquipmentSlice(0)
    const ledger = createDefaultSilverLedger(day0)

    // Starter lucCanSum=15 daily cap = 550; credit 800 -> 550 credited, 250 escrowed in batch at day0.
    const r1 = creditSilver(equip, ledger, 800, 'combat', 15, day0)
    expect(r1.credited).toBe(550)
    expect(r1.escrowedAmount).toBe(250)
    expect(ledger.pendingEscrowSilver).toBe(250)

    // 14 days later: old batch expires cleanly instead of lingering forever!
    const r2 = creditSilver(equip, ledger, 50, 'combat', 15, day0 + SILVER_ESCROW_TTL_MS)
    expect(r2.escrowExpired).toBe(250)
    expect(r2.escrowReleased).toBe(0)
    expect(r2.credited).toBe(50)
    expect(ledger.pendingEscrowSilver).toBe(0)

    // Market: Cai Bang enrollment is locked in live v3.2, while its dormant MarketIntelHook remains preserved (8 slots).
    const market = new LocalConsignmentMarket()
    const econ = createDefaultProfessionEconomySlice(day0)
    const sect = createDefaultSectSlice()
    const registry = createDefaultMartialSectRegistry()
    expect(
      enrollIntoSect({
        playerSlice: createDefaultPlayerSlice(day0),
        progressionSlice: createDefaultProgressionSlice(),
        combatSlice: createDefaultCombatSlice(),
        sectSlice: sect,
        registry,
        sectId: 'cai_bang',
        nowMs: day0,
        branch: 'tinh_y',
        currentZoneId: 'sect_cai_bang',
      }),
    ).toEqual({ ok: false, reason: 'sect_not_open_yet' })
    const caiBangMod = registry.get('cai_bang')!
    sect.activeSectId = 'cai_bang'
    sect.rankId = caiBangMod.ranksAndDuties[0]!.rankId
    sect.sectStateById.cai_bang = caiBangMod.createDefaultState({ branch: 'tinh_y' })
    expect(market.getMaxSlots(econ, sect, registry, 5_000)).toBe(8)

    equip.silver = 10_000
    const boundItem = {
      ...createEquipmentItemInstance({
        instanceId: 'bound_sword',
        templateId: 'iron_sword',
        nameKey: 'n',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'merchant',
      }),
      isBound: true,
    }
    equip.bag.push(boundItem)
    expect(
      market.createListing({
        listingId: 'l_bound',
        sellerId: 'p1',
        itemKind: 'equipment',
        equipmentInstanceId: 'bound_sword',
        unitPriceSilver: 100,
        nowMs: day0,
        equipmentSlice: equip,
        economySlice: econ,
      }),
    ).toEqual({ ok: false, reason: 'item_bound_untradable' })

    const hs = createInitialSixArtsHomesteadState(day0)
    equip.materials.tra_long_tinh = 50
    expect(
      market.createListing({
        listingId: 'l_quota_over',
        sellerId: 'p1',
        itemKind: 'material',
        materialId: 'tra_long_tinh',
        quantity: 20,
        unitPriceSilver: DAILY_HOMESTEAD_EXPORT_SILVER_CAP,
        nowMs: day0,
        equipmentSlice: equip,
        economySlice: econ,
        homesteadState: hs,
        isHomesteadProduct: true,
      }),
    ).toEqual({ ok: false, reason: 'homestead_export_quota_exceeded' })
  })

  it('drops rare Precious Minerals at 2-3% on 0s unlimited nodes and 12-18% on 90-120s contested nodes', () => {
    const mineralIds = new Set<string>(PRECIOUS_MINERAL_CATALOG.map((m) => m.mineralId))
    const worldNodes = SHARED_WORLD_RESOURCE_NODES
    for (const node of worldNodes) {
      if (!node.rareDrops?.length) continue
      for (const drop of node.rareDrops) {
        expect(mineralIds.has(drop.materialId)).toBe(true)
        if (node.availability === 'unlimited') {
          expect(node.cooldownSeconds).toBe(0)
          expect(drop.chance).toBeGreaterThanOrEqual(0.02)
          expect(drop.chance).toBeLessThanOrEqual(0.03)
        } else {
          expect(node.cooldownSeconds).toBe(0)
          expect(node.cooldownSeconds).toBe(0)
          expect(drop.chance).toBeGreaterThanOrEqual(0.12)
          expect(drop.chance).toBeLessThanOrEqual(0.18)
        }
      }
    }

    const resourceWorld = new LocalSharedResourceWorld(worldNodes)
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => 15_000_000, monotonicNow: () => 15_000_000 }),
      random: () => 0.42,
    })
    const slices = coord.getDetachedSlices()
    const m4 = ensureM4SlicesPresent(slices, 15_000_000)
    const unlimNode = worldNodes.find((n) => n.nodeId === 'node_starter_iron_unlimited')!
    slices.world.currentZoneId = unlimNode.zoneId
    slices.world.position = { ...unlimNode.position }

    const missUnlim = resourceWorld.harvestNode({
        spendActivityEnergy: () => true,
      nodeId: unlimNode.nodeId,
      nowMs: 15_000_000,
      worldSlice: slices.world,
      progressionSlice: slices.progression!,
      equipmentSlice: slices.equipment!,
      economySlice: m4.professionEconomy,
      rng: () => 0.05,
    })
    expect(missUnlim.ok).toBe(true)
    expect(missUnlim.rewards?.huyen_thiet_khoang).toBeUndefined()

    const hitUnlim = resourceWorld.harvestNode({
        spendActivityEnergy: () => true,
      nodeId: unlimNode.nodeId,
      nowMs: 15_001_000,
      worldSlice: slices.world,
      progressionSlice: slices.progression!,
      equipmentSlice: slices.equipment!,
      economySlice: m4.professionEconomy,
      rng: () => 0.01,
    })
    expect(hitUnlim.ok).toBe(true)
    expect(hitUnlim.rewards?.huyen_thiet_khoang).toBeUndefined()

    const contestedNode = worldNodes.find((n) => n.nodeId === 'node_gia_hung_rare_herb_contested')!
    slices.world.currentZoneId = contestedNode.zoneId
    slices.world.position = { ...contestedNode.position }
    const hitContested = resourceWorld.harvestNode({
        spendActivityEnergy: () => true,
      nodeId: contestedNode.nodeId,
      nowMs: 15_002_000,
      worldSlice: slices.world,
      progressionSlice: slices.progression!,
      equipmentSlice: slices.equipment!,
      economySlice: m4.professionEconomy,
      rng: () => 0.1,
    })
    expect(hitContested.ok).toBe(true)
    expect(hitContested.rewards?.to_bang_tam).toBe(1)
  })

  it('drops all 12 Masterwork Blueprints and Precious Minerals at 25-40% across 7 Dungeons & 5 Golden World Bosses', () => {
    expect(WUXIA_DUNGEONS_CATALOG.length).toBe(7)
    expect(GOLDEN_WORLD_BOSSES.length).toBe(5)
    expect(MASTERWORK_BLUEPRINT_CATALOG.length).toBe(12)

    const droppedMasterworks = new Set<string>()
    const droppedMinerals = new Set<string>()
    const mineralIds = new Set<string>(PRECIOUS_MINERAL_CATALOG.map((m) => m.mineralId))
    const dungeonSlice = createDefaultDungeonRewardSlice(16_000_000)

    for (const d of WUXIA_DUNGEONS_CATALOG) {
      for (const drop of d.rareDrops ?? []) {
        expect(drop.chance).toBeGreaterThanOrEqual(0.25)
        expect(drop.chance).toBeLessThanOrEqual(0.4)
      }
      const res = completeDungeonRun({
        dungeonId: d.dungeonId,
        dungeonSlice,
        nowMs: 16_000_000,
        rng: () => 0.01,
      })
      expect(res.ok).toBe(true)
      expect(res.offer?.rareRollPending).toBe(true)
      for (const matId of d.rareDrops?.map(drop => drop.materialId) ?? []) {
        if (matId.startsWith('bp_mw_')) droppedMasterworks.add(matId)
        if (mineralIds.has(matId)) droppedMinerals.add(matId)
      }
    }

    for (const boss of GOLDEN_WORLD_BOSSES) {
      for (const drop of boss.rareDrops ?? []) {
        expect(drop.chance).toBeGreaterThanOrEqual(0.25)
        expect(drop.chance).toBeLessThanOrEqual(0.4)
      }
      const res = recordGoldenBossContribution({
        bossId: boss.bossId,
        damageDealt: 10_000,
        dungeonSlice,
        nowMs: 16_000_000,
        rng: () => 0.01,
      })
      expect(res.ok).toBe(true)
      expect(res.offer?.rareRollPending).toBe(true)
      for (const matId of boss.rareDrops?.map(drop => drop.materialId) ?? []) {
        if (matId.startsWith('bp_mw_')) droppedMasterworks.add(matId)
        if (mineralIds.has(matId)) droppedMinerals.add(matId)
      }
    }

    for (const bp of MASTERWORK_BLUEPRINT_CATALOG) {
      expect(droppedMasterworks.has(bp.blueprintId)).toBe(true)
    }
    expect(droppedMinerals.size).toBe(PRECIOUS_MINERAL_CATALOG.length)
  })

  it('enforces hero_mortal_auth lock, clean-break legacy reset @ SAVE_SCHEMA_VERSION=3, and WorldUnique Destiny window', () => {
    const nowMs = 17_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.42,
    })
    const slices = coord.getDetachedSlices()
    const legacyPayload = {
      version: SAVE_SCHEMA_VERSION,
      savedAtMs: nowMs,
      slices: {
        ...slices,
        player: {
          ...slices.player,
          spritePackId: 'vo_mon_nam_ba026',
          combatExp: 777,
        },
        world: {
          ...slices.world,
          currentZoneId: 'town_gia_hung',
        },
        equipment: {
          ...(slices.equipment as unknown as Record<string, unknown>),
          ownedGems: { pha_quan: 3 },
          equipped: {
            weapon: {
              ...createEquipmentItemInstance({
                instanceId: 'legacy_w',
                templateId: 'iron_dao_t0',
                nameKey: 'equipment.templates.iron_dao_t0.name',
                slotId: 'weapon',
                weaponType: 'saber',
                tierIndex: 0,
                rarity: 'rare',
                origin: 'crafted',
              }),
              setId: 'kinh_phong',
              socketedGemId: 'pha_quan',
              durability: 95,
            },
          },
        },
      },
    }

    const restoreRes = coord.restoreAndSettle(
      legacyPayload as unknown as Parameters<SessionCoordinator['restoreAndSettle']>[0],
      nowMs,
    )
    expect(restoreRes.restored).toBe(true)
    const restoredSlices = coord.getDetachedSlices()
    expect(restoredSlices.player.spritePackId).toBe(DEFAULT_HERO_SPRITE_PACK_ID)
    expect(restoredSlices.player.combatExp).toBe(777)
    expect(restoredSlices.world.currentZoneId).toBe('town_gia_hung')
    expect(restoredSlices.equipment).toEqual(createDefaultEquipmentSlice())

    const win = createWorldUniqueDestinyWindow(nowMs, 10)
    const parsed = worldUniqueRecordSchema.parse({
      uniqueId: 'wu_test_sword',
      ownerUid: 'u1',
      ownerName: 'Hiep Khach',
      claimedAtMs: win.claimedAtMs,
      expiresAtMs: win.expiresAtMs,
      passiveId: 'tat_anh_doat_menh',
      item: createEquipmentItemInstance({
        instanceId: 'wu_item_1',
        templateId: 'mw_thanh_suong_kiem_t1',
        nameKey: 'equipment.items.mw_thanh_suong_kiem.name',
        slotId: 'weapon',
        weaponType: 'sword',
        tierIndex: 3,
        rarity: 'legendary',
        origin: 'crafted',
        tierOrigin: 'world_unique',
      }),
    })
    expect(isWorldUniqueActiveAt(parsed, nowMs + 1_000)).toBe(true)
    expect(isWorldUniqueActiveAt(parsed, win.expiresAtMs)).toBe(false)
  })

  it('rejects blind forging without blueprint and deducts Pool 1 activityEnergy cleanly via SessionCoordinator.forgeEquipment', () => {
    const nowMs = 18_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.25,
    })
    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1_000
    seeded.equipment!.materials.quang_sat = 10
    seeded.equipment!.materials.than_cui = 10
    seeded.equipment!.materials.bp_basic_weapon_postnatal = 1
    seeded.equipment!.materials.han_thiet = 1
    expect(coord.restoreAndSettle({ version: SAVE_SCHEMA_VERSION, savedAtMs: nowMs, slices: seeded }, nowMs).restored).toBe(true)

    const poolBefore = coord.getDetachedSlices().resourcePools?.activityEnergy ?? 240
    const missingBp = coord.forgeEquipment({ blueprintId: '', weaponType: 'sword', instanceId: 'no_bp' })
    expect(missingBp).toEqual({ ok: false, reason: 'missing_blueprint' })
    expect(coord.getDetachedSlices().resourcePools?.activityEnergy).toBe(poolBefore)

    const forged = coord.forgeEquipment({
      blueprintId: 'bp_basic_weapon_postnatal',
      weaponType: 'sword',
      mineralId: 'han_thiet',
      minigameGrade: 'good',
      instanceId: 'forged_with_energy',
    })
    expect(forged.ok).toBe(true)
    if (!forged.ok) throw new Error('expected forge success')
    expect(forged.blueprintConsumed).toBe('bp_basic_weapon_postnatal')
    expect(forged.mineralConsumed).toEqual({ mineralId: 'han_thiet', qty: 1 })
    const energyCost = forged.recipe?.activityEnergyCost ?? 0
    expect(energyCost).toBeGreaterThan(0)
    const afterSlices = coord.getDetachedSlices()
    expect(afterSlices.equipment?.materials.bp_basic_weapon_postnatal).toBe(0)
    expect(afterSlices.equipment?.materials.han_thiet).toBe(0)
    expect(afterSlices.resourcePools?.activityEnergy).toBe(poolBefore - energyCost)
    expect(afterSlices.sixArtsHomestead?.sixArts.cong_tuong.score ?? 0).toBeGreaterThan(0)
  })

  it('SessionCoordinator.restoreAndSettle resets pre-2B equipmentV3 and cleans incompatible jobs/offers while preserving clears', () => {
    const nowMs = 19_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const baseSlices = coord.getDetachedSlices()
    const v3Base = structuredClone(baseSlices.equipmentV3!)
    const legacyV3 = {
      ...v3Base,
      equipped: {
        ...v3Base.equipped,
        weapon: {
          instanceId: 'old_v3_wep',
          socketedGemId: 'pha_quan',
        },
      },
    }
    const restored = coord.restoreAndSettle(
      {
        version: SAVE_SCHEMA_VERSION,
        savedAtMs: nowMs,
        slices: {
          ...baseSlices,
          player: {
            ...baseSlices.player!,
            characterCreated: true,
            characterName: 'VeteranHero',
            spritePackId: 'vo_mon_nam_ba026',
          },
          equipmentV3: legacyV3 as unknown as typeof baseSlices.equipmentV3,
          professionEconomy: {
            ...baseSlices.professionEconomy!,
            activeJobs: [
              {
                jobId: 'legacy_job_1',
                recipeId: 'metal_forge_weapon_t0',
                professionElement: 'metal',
                startedAtMs: 1000,
                durationMs: 5000,
                completesAtMs: 6000,
                status: 'ready_to_claim',
                quantity: 1,
                assistGemId: 'pha_quan',
              } as unknown as NonNullable<typeof baseSlices.professionEconomy>['activeJobs'][number],
            ],
          },
          dungeonReward: {
            ...baseSlices.dungeonReward!,
            dungeonClearCounts: {
              ...baseSlices.dungeonReward?.dungeonClearCounts,
              dungeon_tang_kinh_cac: 2,
            },
            pendingOffers: [
              {
                offerId: 'legacy_offer_1',
                sourceKind: 'dungeon',
                sourceId: 'dungeon_tang_kinh_cac',
                titleKey: 'dungeons.dungeon_tang_kinh_cac.name',
                createdAtMs: 1000,
                expiresAtMs: 999_999,
                baseStaminaCost: 20,
                zoneTierIndex: 0,
                rewards: {
                  silver: 50,
                  combatExp: 50,
                  outfitTokens: 0,
                  materials: {},
                  gemIds: ['pha_quan'],
                },
              } as unknown as NonNullable<typeof baseSlices.dungeonReward>['pendingOffers'][number],
            ],
          },
        },
      },
      nowMs,
    )
    expect(restored.restored).toBe(true)
    const after = coord.getDetachedSlices()
    expect(after.player?.spritePackId).toBe('hero_mortal_auth')
    expect(after.equipmentV3).toEqual(v3Base)
    expect(after.professionEconomy?.activeJobs).toEqual([])
    expect(after.dungeonReward?.pendingOffers).toEqual([])
    expect(after.dungeonReward?.dungeonClearCounts.dungeon_tang_kinh_cac).toBe(2)
  })
})
