import { describe, expect, it } from 'vitest'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import {
  GIA_HUNG_TOWN_DEF,
  GIA_HUNG_TOWN_ID,
  THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_ID,
} from '../../data/world/giaHungTownCatalog'
import { HAC_THUY_TOWN_DEF, HAC_THUY_TOWN_ID } from '../../data/maps/hacThuyZoneManifest'
import { nguDocModule } from '../sect/modules/ngu_doc/nguDocModule'
import { thieuLamModule } from '../sect/modules/thieu_lam/thieuLamModule'
import { interactWithZoneNpc } from './NpcInteractionAuthority'

describe('NpcInteractionAuthority', () => {
  it('validates proximity, Breakthrough Arena lock, and typed NPC outcomes across Gia Hung Town', () => {
    const world = createDefaultWorldSlice()
    world.currentZoneId = GIA_HUNG_TOWN_ID
    world.position = { x: 0, y: 0 }

    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, 'npc_gia_hung_merchant', {
        satKhi: 0,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toEqual({ ok: false, reason: 'out_of_range' })

    const envoy = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_thieu_lam_envoy')!
    world.position = { ...envoy.position }
    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, envoy.npcId, {
        satKhi: 0,
        activeSectId: null,
        inBreakthroughArena: true,
      }),
    ).toEqual({ ok: false, reason: 'in_breakthrough_arena' })

    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, envoy.npcId, {
        satKhi: 2,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toEqual({
      ok: true,
      npcId: envoy.npcId,
      dialogKey: envoy.dialogKey,
      kind: 'open_sect_recruitment',
      sectId: 'thieu_lam',
    })

    const gate = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_breakthrough_gate')!
    world.position = { ...gate.position }
    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, gate.npcId, {
        satKhi: 0,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toMatchObject({ ok: true, kind: 'enter_breakthrough_gate' })

    const beggar = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_beggar_outpost')!
    world.position = { ...beggar.position }
    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, beggar.npcId, {
        satKhi: 3,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toMatchObject({ ok: true, kind: 'open_beggar_intel' })
  })

  it('enforces orthodox town satKhi > 0 lock vs exempt towns and applies MartialSectKit merchantPriceHook', () => {
    const world = createDefaultWorldSlice()
    world.currentZoneId = GIA_HUNG_TOWN_ID
    const merchant = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_merchant')!
    world.position = { ...merchant.position }

    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, merchant.npcId, {
        satKhi: 1,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toEqual({ ok: false, reason: 'sat_khi_locked' })

    const fireMaster = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_master_fire')!
    world.position = { ...fireMaster.position }
    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, fireMaster.npcId, {
        satKhi: 1,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toEqual({ ok: false, reason: 'sat_khi_locked' })

    // Evil-sect-exempt town permits merchants even when satKhi > 0.
    world.position = { ...merchant.position }
    const exemptTown = { ...GIA_HUNG_TOWN_DEF, taxPunishExemptForEvilSect: true }
    const merchantOutcome = interactWithZoneNpc(world, exemptTown, merchant.npcId, {
      satKhi: 5,
      activeSectId: 'thieu_lam',
      inBreakthroughArena: false,
      merchantPriceHook: thieuLamModule.ports.merchantPriceHook,
      sectState: thieuLamModule.createDefaultState({ branch: 'tuc_gia' }),
    })
    expect(merchantOutcome).toMatchObject({ ok: true, kind: 'open_merchant', priceMultiplier: 1 })
  })

  it('enforces requiredSectId gating on Shaolin hub elders vs open recruitment/precept NPCs', () => {
    const world = createDefaultWorldSlice()
    world.currentZoneId = THIEU_LAM_ZONE_ID

    const huyenTu = THIEU_LAM_ZONE_DEF.npcPlacements!.find((n) => n.npcId === 'npc_thieu_lam_huyen_tu')!
    world.position = { ...huyenTu.position }
    expect(
      interactWithZoneNpc(world, THIEU_LAM_ZONE_DEF, huyenTu.npcId, {
        satKhi: 0,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toMatchObject({ ok: true, kind: 'open_sect_recruitment', sectId: 'thieu_lam' })

    const huyenTich = THIEU_LAM_ZONE_DEF.npcPlacements!.find((n) => n.npcId === 'npc_thieu_lam_huyen_tich')!
    world.position = { ...huyenTich.position }
    expect(
      interactWithZoneNpc(world, THIEU_LAM_ZONE_DEF, huyenTich.npcId, {
        satKhi: 0,
        activeSectId: null,
        inBreakthroughArena: false,
      }),
    ).toMatchObject({ ok: true, kind: 'open_sect_hall', sectId: 'thieu_lam' })

    for (const restrictedId of ['npc_thieu_lam_huyen_kho', 'npc_thieu_lam_kho_tue', 'npc_thieu_lam_tao_dia_tang']) {
      const npc = THIEU_LAM_ZONE_DEF.npcPlacements!.find((n) => n.npcId === restrictedId)!
      world.position = { ...npc.position }
      expect(
        interactWithZoneNpc(world, THIEU_LAM_ZONE_DEF, restrictedId, {
          satKhi: 0,
          activeSectId: null,
          inBreakthroughArena: false,
        }),
      ).toEqual({ ok: false, reason: 'sect_restricted' })

      expect(
        interactWithZoneNpc(world, THIEU_LAM_ZONE_DEF, restrictedId, {
          satKhi: 0,
          activeSectId: 'thieu_lam',
          inBreakthroughArena: false,
        }),
      ).toMatchObject({ ok: true, kind: 'open_sect_hall', sectId: 'thieu_lam' })
    }
  })

  it('clamps evil-sect merchant surcharge to 1.0x and allows red-name trade in Hac Thuy Bien Tran vs 1.2x in orthodox towns', () => {
    const world = createDefaultWorldSlice()
    world.currentZoneId = GIA_HUNG_TOWN_ID
    const giaHungMerchant = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_merchant')!
    world.position = { ...giaHungMerchant.position }

    const orthodoxOutcome = interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, giaHungMerchant.npcId, {
      satKhi: 0,
      activeSectId: 'ngu_doc',
      inBreakthroughArena: false,
      merchantPriceHook: nguDocModule.ports.merchantPriceHook,
      sectState: nguDocModule.createDefaultState(),
    })
    expect(orthodoxOutcome).toMatchObject({ ok: true, kind: 'open_merchant', priceMultiplier: 1.2 })

    world.currentZoneId = HAC_THUY_TOWN_ID
    const hacThuyMerchant = HAC_THUY_TOWN_DEF.npcPlacements!.find(
      (n) => n.npcId === 'npc_hac_thuy_black_market_merchant',
    )!
    world.position = { ...hacThuyMerchant.position }
    const hacThuyOutcome = interactWithZoneNpc(world, HAC_THUY_TOWN_DEF, hacThuyMerchant.npcId, {
      satKhi: 25,
      activeSectId: 'ngu_doc',
      inBreakthroughArena: false,
      merchantPriceHook: nguDocModule.ports.merchantPriceHook,
      sectState: nguDocModule.createDefaultState(),
    })
    expect(hacThuyOutcome).toMatchObject({ ok: true, kind: 'open_merchant', priceMultiplier: 1 })
  })
})
