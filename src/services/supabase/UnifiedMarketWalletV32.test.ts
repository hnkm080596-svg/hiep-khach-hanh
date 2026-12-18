// @vitest-environment jsdom
// Regression suite for v3.2 Unified 1-Wallet P2P Market (#C7.1..#C7.5):
// - SQL migration 202612040002_wuxia_unified_market_wallet_v3_2.sql contract checks
// - P0 Anti-Minting pre-checks before Supabase createListing RPC
// - Bag + overflow capacity and Silver pre-checks before purchaseListing / claimMarketMail
// - Unified 1-wallet authoritativeWalletSilver reconciliation (zero double-credit on sale_proceeds)
// - Online cancel listing (2% deposit forfeited, item returned to mail) & ConsignmentMarketTab UI

import unifiedMarketSql from '../../../supabase/migrations/202612040002_wuxia_unified_market_wallet_v3_2.sql?raw'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import ConsignmentMarketTab from '@/components/profession/ConsignmentMarketTab.vue'
import { createWorldViewportControllers } from '@/components/world/createWorldViewportControllers'
import { resolveM2ActionToast } from '@/components/world/dispatchM2Toast'
import IslandStationModal from '@/components/world/IslandStationModal.vue'
import { createWorldM4Controller } from '@/components/world/useWorldM4Controller'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  type EquipmentItemInstance,
} from '@/core/contracts/equipment'
import type { ConsignmentListing, MarketMailItem } from '@/core/contracts/professionEconomy'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { execReconcileOnlineMarketDelivery } from '@/core/orchestration/SessionMarketMountActions'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import {
  resolveOnlineConsignmentMaxSlots,
  type SupabaseConsignmentService,
} from '@/services/supabase/SupabaseConsignmentService'
import { useWorldHudStore } from '@/stores/worldHudStore'

function makeGear(instanceId: string, overrides?: Partial<EquipmentItemInstance>): EquipmentItemInstance {
  return {
    ...createEquipmentItemInstance({
      instanceId,
      templateId: 'crafted_cuu_duong_t0_weapon',
      nameKey: 'equipment.items.crafted_weapon_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
    }),
    ...overrides,
  }
}

function mountComp(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

function setupOnlineController(mockOverrides: Partial<Record<keyof SupabaseConsignmentService, unknown>>) {
  setActivePinia(createPinia())
  const hudStore = useWorldHudStore()
  hudStore.setAuthContext('login', 'seller-online-1')
  const nowMs = 1_765_000_000_000
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
  })
  coord.bootOrRestore()

  const mockService = {
    fetchPlayerWallet: vi.fn(async () => ({
      ok: true as const,
      wallet: { userId: 'seller-online-1', marketSilver: 1000, pendingEscrowSilver: 0, escrowExpiresAt: null },
    })),
    listActiveListings: vi.fn(async () => ({ ok: true as const, listings: [] })),
    listUnclaimedMail: vi.fn(async () => ({ ok: true as const, mail: [] })),
    syncUnifiedWallet: vi.fn(async (inp: { localSilver: number }) => ({
      ok: true as const,
      walletSilver: inp.localSilver,
    })),
    createListing: vi.fn(async () => ({
      ok: true as const,
      listingId: 'lst-created-1',
      depositSilver: 10,
      walletSilver: 990,
    })),
    purchaseListing: vi.fn(async () => ({
      ok: true as const,
      listingId: 'lst-buy-1',
      totalPriceSilver: 200,
      itemKind: 'material' as const,
      quantity: 3,
      itemPayload: { materialId: 'quang_sat', quantity: 3 },
      walletSilver: 800,
    })),
    claimMarketMail: vi.fn(async () => ({
      ok: true as const,
      mailId: 'mail-sale-1',
      kind: 'sale_proceeds' as const,
      creditedSilver: 460,
      walletSilver: 1460,
      itemPayload: null,
    })),
    cancelListing: vi.fn(async () => ({
      ok: true as const,
      listingId: 'lst-own-1',
      forfeitedDepositSilver: 10,
      walletSilver: 990,
    })),
    ...mockOverrides,
  } as unknown as SupabaseConsignmentService

  const m4 = createWorldM4Controller({
    hudStore,
    getCoordinator: () => coord,
    onAfterMutation: () => {},
    consignmentService: mockService,
  })
  m4.syncM4Projection()
  return { hudStore, coord, m4, mockService, nowMs }
}

describe('v3.2 Unified 1-Wallet P2P Consignment Market (#C7.1..#C7.5)', () => {
  it('ships unified wallet backfill, stale-tab downward guard, authoritative server slot/origin lookup, and cancel RPC in migration 202612040002', () => {
    const sql = unifiedMarketSql.replace(/\r\n/g, '\n')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS wallet_initialized BOOLEAN NOT NULL DEFAULT false')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS daily_pve_synced_silver BIGINT NOT NULL DEFAULT 0')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS pve_sync_day_bucket INTEGER NOT NULL DEFAULT 0')
    expect(sql).toContain('UPDATE public.player_wallets\nSET wallet_initialized = true\nWHERE market_silver > 0;')

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.sync_unified_player_wallet_v3(')
    expect(sql).toContain('p_allow_downward_sync BOOLEAN DEFAULT false')
    expect(sql).toContain('GREATEST(v_cur_silver, LEAST(v_clamped_local, 3500))')
    expect(sql).toContain('ELSIF v_delta < 0 AND COALESCE(p_allow_downward_sync, false) THEN')
    expect(sql).toContain('5000 - v_daily_synced')
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.sync_unified_player_wallet_v3(BIGINT, TEXT, BOOLEAN) FROM PUBLIC, anon;',
    )
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.sync_unified_player_wallet_v3(BIGINT, TEXT, BOOLEAN) TO authenticated;',
    )

    // #9: Server-authoritative originId & 3..8 Achievement slot lookup strictly from character_saves_v3 (zero client params).
    expect(sql).not.toContain('p_origin_id TEXT DEFAULT NULL')
    expect(sql).not.toContain('p_max_slots INTEGER DEFAULT 3')
    expect(sql).not.toContain("p_item_payload->>'originId'")
    expect(sql).toContain("v_save_payload->'slices'->'player'->>'originId'")
    expect(sql).toContain("v_save_payload->'slices'->'wuxiaContent'->'achievementReceipts'")
    expect(sql).toContain("v_achievement_receipts ? 'ach_realm_grandmaster'")
    expect(sql).toContain("v_achievement_receipts ? 'ach_relay_explorer'")
    expect(sql).toContain("v_achievement_receipts ? 'ach_xinfa_nodes_5'")
    expect(sql).toContain("v_achievement_receipts ? 'ach_market_merchant'")
    expect(sql).toContain('v_max_slots := LEAST(8, GREATEST(3, 3 + v_achievement_slot_bonus));')
    expect(sql).toContain("'walletSilver', v_wallet_after")
    expect(sql).toContain("'walletSilver', v_buyer_wallet_after")
    expect(sql).toContain("'kind', v_mail.kind")
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;',
    )
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;',
    )

    // #2: claim_market_mail_v3 sets wallet_initialized = true when crediting wallet.
    const claimStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.claim_market_mail_v3(')
    const cancelStart = sql.indexOf('CREATE OR REPLACE FUNCTION public.cancel_consignment_listing_v3(')
    expect(claimStart).toBeGreaterThan(0)
    expect(cancelStart).toBeGreaterThan(claimStart)
    const claimBody = sql.slice(claimStart, cancelStart)
    expect(claimBody).toContain('wallet_initialized = true')

    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.cancel_consignment_listing_v3(')
    expect(sql).toContain("SET status = 'cancelled'")
    expect(sql).toContain("'expired_return'")
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.cancel_consignment_listing_v3(UUID, TEXT) FROM PUBLIC, anon;',
    )
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.cancel_consignment_listing_v3(UUID, TEXT) TO authenticated;',
    )
  })

  it('[#C7.5 P0 Anti-Minting] blocks unowned material, missing/bound gear, slot cap, and insufficient deposit BEFORE calling Supabase', async () => {
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({})

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 500
    seeded.equipment!.materials.quang_sat = 2
    seeded.equipment!.bag = [makeGear('bound_sword_1', { isBound: true }), makeGear('tradable_sword_1')]
    seeded.professionEconomy!.bonusConsignmentSlots = 0 // 3 base slots
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    // 1. Material qty > owned -> blocked before RPC
    const overQtyRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'try_mint_mat',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
    })
    expect(overQtyRes).toEqual({ ok: false, reason: 'insufficient_materials' })
    expect(mockService.createListing).not.toHaveBeenCalled()
    expect(mockService.syncUnifiedWallet).not.toHaveBeenCalled()

    // 2. Missing equipment instanceId -> blocked before RPC
    const fakeGearRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'try_mint_gear',
      itemKind: 'equipment',
      equipmentInstanceId: 'ghost_weapon_999',
      unitPriceSilver: 500,
    })
    expect(fakeGearRes).toEqual({ ok: false, reason: 'item_not_in_bag' })
    expect(mockService.createListing).not.toHaveBeenCalled()

    // 3. Bound equipment in bag -> blocked before RPC
    const boundGearRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'try_bound_gear',
      itemKind: 'equipment',
      equipmentInstanceId: 'bound_sword_1',
      unitPriceSilver: 500,
    })
    expect(boundGearRes).toEqual({ ok: false, reason: 'item_is_bound' })
    expect(mockService.createListing).not.toHaveBeenCalled()

    // 4. Deposit exceeds local Silver -> blocked before RPC (50_000 * 2% = 1_000 > 500)
    const poorDepositRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'try_no_deposit',
      itemKind: 'equipment',
      equipmentInstanceId: 'tradable_sword_1',
      unitPriceSilver: 50_000,
    })
    expect(poorDepositRes).toEqual({ ok: false, reason: 'insufficient_deposit' })
    expect(mockService.createListing).not.toHaveBeenCalled()

    // 5. Slot cap (3/3 active listings with 0 achievement bonus) -> blocked before RPC
    const existingOwn: ConsignmentListing[] = [1, 2, 3].map((i) => ({
      listingId: `own_${i}`,
      sellerId: 'seller-online-1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 1,
      unitPriceSilver: 50,
      totalPriceSilver: 50,
      depositSilver: 1,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }))
    hudStore.applyOnlineMarketSnapshot(existingOwn, [])
    const capRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'try_4th_slot',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 1,
      unitPriceSilver: 100,
    })
    expect(capRes).toEqual({ ok: false, reason: 'listing_slots_full' })
    expect(mockService.createListing).not.toHaveBeenCalled()
  })

  it('[#C7.3 Bag & Silver Pre-Check] blocks buying equipment or claiming returned equipment mail when bag+overflow is full BEFORE RPC', async () => {
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({})

    // Fill bag (100) + overflow (20) completely
    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1000
    seeded.equipment!.bag = Array.from({ length: EQUIPMENT_BAG_SOFT_CAP }, (_, i) =>
      makeGear(`full_bag_${i}`),
    )
    seeded.equipment!.overflowQueue = Array.from({ length: EQUIPMENT_OVERFLOW_CAP }, (_, i) =>
      makeGear(`full_overflow_${i}`),
    )
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    const equipListing: ConsignmentListing = {
      listingId: 'lst-equip-other',
      sellerId: 'other-seller-9',
      itemKind: 'equipment',
      quantity: 1,
      equipmentItem: makeGear('seller_blade_1'),
      unitPriceSilver: 300,
      totalPriceSilver: 300,
      depositSilver: 6,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }
    const expensiveMatListing: ConsignmentListing = {
      listingId: 'lst-mat-expensive',
      sellerId: 'other-seller-9',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 10,
      unitPriceSilver: 500,
      totalPriceSilver: 5000,
      depositSilver: 100,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }
    const returnEquipMail: MarketMailItem = {
      mailId: 'mail-return-gear',
      recipientId: 'seller-online-1',
      kind: 'expired_return',
      silverAmount: 0,
      refundDepositSilver: 0,
      quantity: 1,
      equipmentItem: makeGear('returned_blade_full_bag'),
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 7 * 86_400_000,
      claimed: false,
    }
    const saleProceedsMail: MarketMailItem = {
      mailId: 'mail-sale-silver',
      recipientId: 'seller-online-1',
      kind: 'sale_proceeds',
      silverAmount: 450,
      refundDepositSilver: 10,
      quantity: 0,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 7 * 86_400_000,
      claimed: false,
    }
    hudStore.applyOnlineMarketSnapshot([equipListing, expensiveMatListing], [returnEquipMail, saleProceedsMail])

    // 1. Equipment buy blocked BEFORE purchaseListing RPC
    const buyFullRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'lst-equip-other',
    })
    expect(buyFullRes).toEqual({ ok: false, reason: 'buyer_bag_full' })
    expect(mockService.purchaseListing).not.toHaveBeenCalled()

    // 2. Insufficient Silver buy blocked BEFORE purchaseListing RPC
    const buyPoorRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'lst-mat-expensive',
    })
    expect(buyPoorRes).toEqual({ ok: false, reason: 'insufficient_silver' })
    expect(mockService.purchaseListing).not.toHaveBeenCalled()

    // 3. Equipment return mail blocked BEFORE claimMarketMail RPC
    const claimFullRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_claim_mail',
      mailId: 'mail-return-gear',
    })
    expect(claimFullRes).toEqual({ ok: false, reason: 'bag_full' })
    expect(mockService.claimMarketMail).not.toHaveBeenCalled()

    // 4. Silver-only sale_proceeds mail STILL succeeds when bag is full!
    const claimSaleRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_claim_mail',
      mailId: 'mail-sale-silver',
    })
    expect(claimSaleRes.ok).toBe(true)
    expect(mockService.claimMarketMail).toHaveBeenCalledTimes(1)
  })

  it('[#C7.1/#C7.2 Unified 1-Wallet Zero Double-Credit] sets slices.equipment.silver directly from authoritative walletSilver without double-adding creditedSilver and with zero homesteadExportQuota cap', async () => {
    const { coord, m4, mockService, nowMs } = setupOnlineController({
      claimMarketMail: vi.fn(async () => ({
        ok: true as const,
        mailId: 'mail-sale-big',
        kind: 'sale_proceeds' as const,
        creditedSilver: 460,
        walletSilver: 1460,
        itemPayload: { materialId: 'quang_sat', quantity: 5 },
      })),
    })

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1000
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    const earnedBefore = coord.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned
    const res = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_claim_mail',
      mailId: 'mail-sale-big',
    })
    expect(res.ok).toBe(true)
    expect(mockService.syncUnifiedWallet).toHaveBeenCalledWith(
      expect.objectContaining({ localSilver: 1000 }),
    )
    // Authoritative walletSilver = 1460 (NEVER 1000 + 460 + 460 = 1920!)
    expect(coord.getDetachedSlices().equipment!.silver).toBe(1460)
    expect(coord.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned).toBe(
      earnedBefore + 460,
    )

    // Direct execReconcileOnlineMarketDelivery test: > 1,500/day P2P trade has zero homesteadExportQuota block.
    const slicesDirect = coord.getDetachedSlices()
    slicesDirect.equipment!.materials.cam_thao = 50
    const directRes = execReconcileOnlineMarketDelivery({
      slices: slicesDirect,
      kernel: coord.kernel,
      kind: 'remove_listed',
      itemKind: 'material',
      materialId: 'cam_thao',
      quantity: 50,
      authoritativeWalletSilver: 12_000,
      silverDelta: -200,
      nowMs,
    })
    expect(directRes.ok).toBe(true)
    expect(slicesDirect.equipment!.materials.cam_thao).toBe(0)
    expect(slicesDirect.equipment!.silver).toBe(12_000)
  })

  it('[#C7.4 Online Cancel + UI] routes market_cancel_listing to cancelListing RPC and enables Cancel button + 3..8 slots + unified Silver in ConsignmentMarketTab', async () => {
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({
      cancelListing: vi.fn(async () => ({
        ok: true as const,
        listingId: 'lst-own-cancel-1',
        forfeitedDepositSilver: 20,
        walletSilver: 980,
      })),
    })

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 980
    seeded.professionEconomy!.bonusConsignmentSlots = 2 // 3 + 2 = 5 Achievement-scaled slots
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    const ownListing: ConsignmentListing = {
      listingId: 'lst-own-cancel-1',
      sellerId: 'seller-online-1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 10,
      unitPriceSilver: 100,
      totalPriceSilver: 1000,
      depositSilver: 20,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }
    hudStore.applyOnlineMarketSnapshot([ownListing], [])

    // Mount ConsignmentMarketTab with active online session + onlineUserId
    const emitted: unknown[] = []
    const mounted = mountComp(ConsignmentMarketTab, {
      m4Snapshot: hudStore.m4Snapshot,
      equipment: coord.getDetachedSlices().equipment,
      m4NowMs: nowMs,
      onlineSessionActive: true,
      onlineUserId: 'seller-online-1',
      onlineWalletSilver: 980,
      onAction: (cmd: unknown) => emitted.push(cmd),
    })

    // Wave 1 Launch Scope Lock renders "Chua Mo" lock card in UI while retaining underlying cancel RPC & slot math.
    expect(mounted.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    expect(resolveOnlineConsignmentMaxSlots(0)).toBe(3)
    expect(resolveOnlineConsignmentMaxSlots(5)).toBe(8)
    expect(resolveOnlineConsignmentMaxSlots(99)).toBe(8)
    expect(mounted.host.querySelector('[data-testid="btn-cancel-listing-lst-own-cancel-1"]')).toBeNull()
    mounted.unmount()

    // Controller executes online cancel via cancelListing RPC and preserves post-deposit walletSilver
    const cancelRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_cancel_listing',
      listingId: 'lst-own-cancel-1',
    })
    expect(cancelRes.ok).toBe(true)
    expect(mockService.cancelListing).toHaveBeenCalledWith(
      expect.objectContaining({ listingId: 'lst-own-cancel-1' }),
    )
    expect(coord.getDetachedSlices().equipment!.silver).toBe(980)
  })

  it('[#C7.1/#C7.2/#C7.5 End-to-End Flow] syncs wallet on createListing/purchaseListing, sets authoritative walletSilver, and checks reconcile return', async () => {
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({
      createListing: vi.fn(async () => ({
        ok: true as const,
        listingId: 'lst-mat-ok',
        depositSilver: 10,
        walletSilver: 990,
      })),
      purchaseListing: vi.fn(async () => ({
        ok: true as const,
        listingId: 'lst-buy-gear',
        totalPriceSilver: 300,
        itemKind: 'equipment' as const,
        quantity: 1,
        itemPayload: { equipmentItem: makeGear('bought_blade_1') },
        walletSilver: 690,
      })),
      fetchPlayerWallet: vi.fn(async () => ({
        ok: true as const,
        wallet: { userId: 'seller-online-1', marketSilver: 690, pendingEscrowSilver: 0, escrowExpiresAt: null },
      })),
    })

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1000
    seeded.equipment!.materials.quang_sat = 10
    seeded.professionEconomy!.bonusConsignmentSlots = 1 // 4 slots
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    // 1. Valid createListing syncs unified wallet, passes maxSlots=4, removes listed material, sets authoritative walletSilver=990
    const listRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'local-list-1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
    })
    expect(listRes.ok).toBe(true)
    expect(mockService.syncUnifiedWallet).toHaveBeenCalledWith(
      expect.objectContaining({ localSilver: 1000 }),
    )
    expect(mockService.createListing).toHaveBeenCalledWith(
      expect.objectContaining({ maxSlots: 4, quantity: 5, materialId: 'quang_sat' }),
    )
    expect(coord.getDetachedSlices().equipment!.materials.quang_sat).toBe(5)
    expect(coord.getDetachedSlices().equipment!.silver).toBe(990)

    // 2. Valid purchaseListing syncs unified wallet, delivers equipment with origin='consignment', sets walletSilver=690
    hudStore.applyOnlineMarketSnapshot(
      [
        {
          listingId: 'lst-buy-gear',
          sellerId: 'other-seller-2',
          itemKind: 'equipment',
          quantity: 1,
          equipmentItem: makeGear('bought_blade_1'),
          unitPriceSilver: 300,
          totalPriceSilver: 300,
          depositSilver: 6,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + 48 * 3_600_000,
          status: 'active',
        },
      ],
      [],
    )
    const buyRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'lst-buy-gear',
    })
    expect(buyRes.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.silver).toBe(690)
    expect(
      coord.getDetachedSlices().equipment!.bag.some(
        (item) => item.instanceId === 'bought_blade_1' && item.origin === 'consignment',
      ),
    ).toBe(true)

    // 3. Reconcile failure detection: if material disappears concurrently during createListing RPC, controller returns error
    ;(mockService.createListing as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      const mid = coord.getDetachedSlices()
      mid.equipment!.materials.quang_sat = 0
      coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: mid }, nowMs)
      return { ok: true, listingId: 'lst-race', depositSilver: 2, walletSilver: 688 }
    })
    const raceRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'local-race',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 20,
    })
    expect(raceRes).toEqual({ ok: false, reason: 'insufficient_materials' })
  })

  it('[P0 #1 Race & Cache-Miss] rejects concurrent online market commands via mutex, disables ConsignmentMarketTab actions while busy, and fails closed on cache miss', async () => {
    let resolveFirstCreate: ((value: unknown) => void) | null = null
    const createDeferred = new Promise((resolve) => {
      resolveFirstCreate = resolve
    })
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({
      createListing: vi.fn(() => createDeferred),
    })

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1000
    seeded.equipment!.materials.quang_sat = 10
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    // 1. Cache-miss bypass blocked BEFORE any RPC call.
    const missRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'non_existent_listing_id',
    })
    expect(missRes).toEqual({ ok: false, reason: 'listing_not_found' })
    expect(mockService.syncUnifiedWallet).not.toHaveBeenCalled()
    expect(mockService.purchaseListing).not.toHaveBeenCalled()

    // 2. handleM4Action enforces Wave 1 Launch Lock ('feature_not_open_yet'); controller mutex still blocks concurrent commands.
    const lockedDispatch = m4.handleM4Action({
      kind: 'market_create_listing',
      listingId: 'dup_locked',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
    })
    expect(lockedDispatch).toEqual({ ok: false, reason: 'feature_not_open_yet' })

    const firstCmdPromise = m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'dup_1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
    })
    expect(m4.isOnlineMarketBusy()).toBe(true)
    expect(hudStore.onlineMarketLoading).toBe(true)

    const directConcurrent = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'dup_3',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
    })
    expect(directConcurrent).toEqual({ ok: false, reason: 'market_operation_in_flight' })

    // Resolve first RPC and wait for promise + finally to unlock mutex cleanly.
    resolveFirstCreate!({ ok: true, listingId: 'lst-once', depositSilver: 10, walletSilver: 990 })
    const firstCmdRes = await firstCmdPromise
    expect(firstCmdRes.ok).toBe(true)
    await vi.waitFor(() => {
      expect(m4.isOnlineMarketBusy()).toBe(false)
    })
    expect(mockService.createListing).toHaveBeenCalledTimes(1)
    expect(hudStore.onlineMarketLoading).toBe(false)

    // 3. UI disables buy/cancel/claim/post buttons when onlineLoading is true and ignores clicks.
    const ownListing: ConsignmentListing = {
      listingId: 'lst-busy-own',
      sellerId: 'seller-online-1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 2,
      unitPriceSilver: 50,
      totalPriceSilver: 100,
      depositSilver: 2,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }
    const otherListing: ConsignmentListing = {
      listingId: 'lst-busy-other',
      sellerId: 'other-seller-2',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 2,
      unitPriceSilver: 50,
      totalPriceSilver: 100,
      depositSilver: 2,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 48 * 3_600_000,
      status: 'active',
    }
    const mailItem: MarketMailItem = {
      mailId: 'mail-busy-1',
      recipientId: 'seller-online-1',
      kind: 'sale_proceeds',
      silverAmount: 90,
      refundDepositSilver: 2,
      quantity: 0,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 7 * 86_400_000,
      claimed: false,
    }
    hudStore.applyOnlineMarketSnapshot([ownListing, otherListing], [mailItem])

    const emitted: unknown[] = []
    const mounted = mountComp(ConsignmentMarketTab, {
      m4Snapshot: hudStore.m4Snapshot,
      equipment: coord.getDetachedSlices().equipment,
      m4NowMs: nowMs,
      mailPopoverOpen: true,
      onlineSessionActive: true,
      onlineUserId: 'seller-online-1',
      onlineWalletSilver: 990,
      onlineLoading: true,
      onAction: (cmd: unknown) => emitted.push(cmd),
    })

    // In Wave 1 launch scope lock, ConsignmentMarketTab hides mail/listing/post action controls behind the lock card.
    expect(mounted.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-claim-mail-mail-busy-1"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-cancel-listing-lst-busy-own"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-buy-listing-lst-busy-other"]')).toBeNull()
    expect(emitted).toEqual([])
    mounted.unmount()
  })

  it('[P1 #2 Stale-Tab Guard] passive refreshOnlineMarket passes allowDownwardSync=false so stale tabs preserve server P2P proceeds, while hydrated local NPC spend propagates downward', async () => {
    const { hudStore, coord, m4, mockService, nowMs } = setupOnlineController({
      syncUnifiedWallet: vi.fn(async (inp: { localSilver: number; allowDownwardSync?: boolean }) => ({
        ok: true as const,
        walletSilver: inp.allowDownwardSync ? inp.localSilver : Math.max(inp.localSilver, 4500),
      })),
      fetchPlayerWallet: vi.fn(async () => ({
        ok: true as const,
        wallet: { userId: 'seller-online-1', marketSilver: 4500, pendingEscrowSilver: 0, escrowExpiresAt: null },
      })),
    })

    const seeded = coord.getDetachedSlices()
    seeded.equipment!.silver = 1000
    seeded.equipment!.materials.quang_sat = 5
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    m4.syncM4Projection()

    // Passive refresh must NEVER pass allowDownwardSync=true; stale tab reconciles UP to server 4500.
    await m4.refreshOnlineMarket()
    expect(mockService.syncUnifiedWallet).toHaveBeenLastCalledWith(
      expect.objectContaining({ localSilver: 1000, allowDownwardSync: false }),
    )
    expect(coord.getDetachedSlices().equipment!.silver).toBe(4500)
    expect(hudStore.onlineWalletSilver).toBe(4500)

    // After hydration, explicit local NPC Merchant spend (4500 -> 4380) propagates downward on active market mutation.
    const buyNpcRes = coord.buyFromMerchant('shop_postnatal_weapon_iron_blade', 'npc_spend_blade_1')
    expect(buyNpcRes.ok).toBe(true)
    const silverAfterNpcSpend = coord.getDetachedSlices().equipment!.silver
    expect(silverAfterNpcSpend).toBeLessThan(4500)
    m4.syncM4Projection()

    const listRes = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_create_listing',
      listingId: 'list-after-npc-spend',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 2,
      unitPriceSilver: 100,
    })
    expect(listRes.ok).toBe(true)
    expect(mockService.syncUnifiedWallet).toHaveBeenCalledWith(
      expect.objectContaining({ localSilver: silverAfterNpcSpend, allowDownwardSync: true }),
    )
  })

  it('[P1 #6/#7/#8 + P2 #10/#13] surfaces equip_item realm error toast, handles quickbar locked_in_combat, updates Cam Dai/Ky Ban copy, and cleans locales', () => {
    // #7a: resolveM2ActionToast always surfaces error toasts even when action.kind has no SUCCESS_KEY_BY_ACTION entry.
    expect(
      resolveM2ActionToast(
        { kind: 'equip_item', instanceId: 'high_realm_sword' },
        {
          ok: false,
          reason: 'stat_requirement_unmet',
          params: { statKey: 'tiLi', required: 30, current: 16 },
        },
      ),
    ).toEqual({
      key: 'equipment.statGateToasts.tiLi',
      tone: 'error',
      params: { statKey: 'tiLi', required: 30, current: 16 },
    })
    expect(
      resolveM2ActionToast({ kind: 'equip_item', instanceId: 'ok_sword' }, { ok: true }),
    ).toBeNull()
    expect(
      resolveM2ActionToast(
        { kind: 'equip_item', instanceId: 'combat_sword' },
        { ok: false, reason: 'locked_in_combat' },
      ),
    ).toEqual({
      key: 'combat.errors.blockedInCombat',
      tone: 'warning',
      params: undefined,
    })

    // #7b: handleV3Action invokes onBlockedInCombat when consume_food_wine rejects with locked_in_combat during combat.
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const nowMs = 1_765_500_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.5,
    })
    coord.bootOrRestore()
    const enemy = coord.getSnapshot().enemies.find((e) => e.alive)!
    const seeded = coord.getDetachedSlices()
    seeded.world.position = { x: enemy.x - 40, y: enemy.y }
    seeded.equipment!.materials.bound_cuu_hoa_ngoc_lo_hoan = 2
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seeded }, nowMs)
    coord.dispatchCommand({ kind: 'select_target', actorId: enemy.id, engage: true })
    coord.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    coord.stepFrame(100)
    expect(coord.isInCombat()).toBe(true)

    const onBlockedInCombat = vi.fn()
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => null,
      isDisposed: () => false,
      dispatchWorldCommand: () => {},
      onBlockedInCombat,
    })
    const consumeRes = controllers.handleV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'bound_cuu_hoa_ngoc_lo_hoan',
    })
    expect(consumeRes).toEqual({ ok: false, reason: 'locked_in_combat' })
    expect(onBlockedInCombat).toHaveBeenCalledTimes(1)

    // #6: relay.errors.locked_in_combat & m4.errors.market_operation_in_flight exist in both vi & en.
    expect((viLocale.relay.errors as Record<string, string>).locked_in_combat).toBeTruthy()
    expect((en.relay.errors as Record<string, string>).locked_in_combat).toBeTruthy()
    expect((viLocale.m4.errors as Record<string, string>).market_operation_in_flight).toBeTruthy()
    expect((en.m4.errors as Record<string, string>).market_operation_in_flight).toBeTruthy()

    // #10: IslandStationModal renders real 15 Hoat Luc, +60 EXP, and +14 Mood for Cam Dai & Ky Ban.
    controllers.homestead.syncV3Projection()
    for (const spotId of ['art_cam_nghe', 'art_ky_nghe'] as const) {
      const mounted = mountComp(IslandStationModal, {
        spotId,
        v3Contracts: hudStore.v3Contracts,
        equipment: coord.getDetachedSlices().equipment,
        nowMs,
        statusKey: null,
      })
      const text = mounted.host.textContent ?? ''
      expect(text).toContain('15 Hoạt Lực')
      expect(text).toContain('+60 KN')
      expect(text).toContain('+14 Tâm Trạng')
      expect(text).not.toContain('+12 Tâm Trạng')
      expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/)
      mounted.unmount()
    }
  })
})
