// @vitest-environment jsdom
// Online P2P SupabaseConsignmentService SQL/RPC contract tests + Guest Mode lock UI & controller tests.

import thuongGiaMigrationSql from '../../../supabase/migrations/202612040001_wuxia_thuong_gia_zero_deposit.sql?raw'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, nextTick, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import CommerceHallPanel from '@/components/world/CommerceHallPanel.vue'
import { createWorldM4Controller } from '@/components/world/useWorldM4Controller'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import {
  computeOnlineConsignmentDeposit,
  hasActiveOnlineSession,
  SupabaseConsignmentService,
} from './SupabaseConsignmentService'
import type { SupabaseConfig } from './SupabaseConfig'
import type { StoredSupabaseSession } from './SupabaseSession'

const FAKE_CONFIG: SupabaseConfig = {
  url: 'https://demo.supabase.co',
  anonKey: 'anon_demo_key',
}

const ONLINE_SESSION: StoredSupabaseSession = {
  mode: 'login',
  sessionId: 'sess-online-1',
  userId: 'user-online-123',
  accessToken: 'jwt-access-token',
  refreshToken: 'jwt-refresh-token',
  expiresAtMs: Date.now() + 3_600_000,
}

const GUEST_SESSION: StoredSupabaseSession = {
  mode: 'guest',
  sessionId: 'sess-guest-1',
  userId: 'guest-local',
  accessToken: '',
  refreshToken: '',
  expiresAtMs: 0,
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

describe('Pass 2B-1: SupabaseConsignmentService & Guest Lock', () => {
  it('validates online session checks and Thuong Gia 0% consignment deposit calculation', () => {
    expect(hasActiveOnlineSession({ config: FAKE_CONFIG, session: ONLINE_SESSION })).toBe(true)
    expect(hasActiveOnlineSession({ config: FAKE_CONFIG, session: GUEST_SESSION })).toBe(false)
    expect(hasActiveOnlineSession({ config: null, session: ONLINE_SESSION })).toBe(false)

    expect(computeOnlineConsignmentDeposit(1_000, 'thuong_gia')).toEqual({
      depositSilver: 0,
      depositRateBps: 0,
      taxRate: 0.1,
    })
    expect(computeOnlineConsignmentDeposit(1_000, 'vo_lam_the_gia')).toEqual({
      depositSilver: 20,
      depositRateBps: 200,
      taxRate: 0.1,
    })
  })

  it('matches exact Supabase SQL RPC signatures, enforces equipment qty=1, bound & <17 cap guards', async () => {
    const requestMock = vi.fn(async (_cfg: SupabaseConfig, path: string, init?: RequestInit) => {
      if (path.startsWith('/rest/v1/player_wallets')) {
        return [{ user_id: 'user-online-123', market_silver: 4200, pending_escrow_silver: 100, escrow_expires_at: null }]
      }
      if (path.startsWith('/rest/v1/consignment_listings_v3')) {
        return [
          {
            listing_id: 'lst-uuid-1',
            seller_id: 'other-seller-456',
            item_kind: 'material',
            item_payload: { materialId: 'quang_sat', quantity: 5 },
            is_bound: false,
            unit_price_silver: 40,
            quantity: 5,
            total_price_silver: 200,
            deposit_silver: 4,
            status: 'active',
            created_at: '2026-12-03T10:00:00Z',
            expires_at: '2026-12-05T10:00:00Z',
          },
        ]
      }
      if (path.startsWith('/rest/v1/market_mail_claims')) {
        return [
          {
            mail_id: 'mail-uuid-1',
            recipient_id: 'user-online-123',
            kind: 'sale_proceeds',
            silver_amount: 900,
            refund_deposit_silver: 20,
            item_payload: null,
            claimed: false,
            created_at: '2026-12-03T10:00:00Z',
            expires_at: '2026-12-10T10:00:00Z',
          },
        ]
      }
      if (path === '/rest/v1/rpc/create_consignment_listing_v3') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        expect(body).toHaveProperty('p_item_kind')
        expect(body).toHaveProperty('p_item_payload')
        expect(body).toHaveProperty('p_is_bound', false)
        expect(body).toHaveProperty('p_unit_price_silver')
        expect(body).toHaveProperty('p_quantity')
        expect(body).toHaveProperty('p_duration_hours')
        expect(body).toHaveProperty('p_idempotency_key')
        expect(body).not.toHaveProperty('p_origin_id')
        expect(body).not.toHaveProperty('p_max_slots')
        expect(body.p_item_payload).not.toHaveProperty('originId')
        return { ok: true, listingId: 'new-listing-uuid', depositSilver: 0, walletSilver: 4200 }
      }
      if (path === '/rest/v1/rpc/purchase_consignment_listing_v3') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        expect(body).toEqual({
          p_listing_id: 'lst-uuid-1',
          p_idempotency_key: 'buy-idem-1',
        })
        return {
          ok: true,
          listingId: 'lst-uuid-1',
          totalPriceSilver: 200,
          itemKind: 'material',
          quantity: 5,
          itemPayload: { materialId: 'quang_sat', quantity: 5 },
          walletSilver: 4000,
        }
      }
      if (path === '/rest/v1/rpc/claim_market_mail_v3') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        expect(body).toEqual({
          p_mail_id: 'mail-uuid-1',
          p_idempotency_key: 'claim-idem-1',
        })
        return { ok: true, mailId: 'mail-uuid-1', kind: 'sale_proceeds', creditedSilver: 920, walletSilver: 4920 }
      }
      if (path === '/rest/v1/rpc/sync_unified_player_wallet_v3') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        expect(body).toEqual({
          p_local_silver: 1500,
          p_idempotency_key: 'sync-idem-1',
          p_allow_downward_sync: false,
        })
        return { ok: true, walletSilver: 1500, dailyPveSyncedSilver: 500, pveSyncDayBucket: 20500 }
      }
      if (path === '/rest/v1/rpc/cancel_consignment_listing_v3') {
        const body = JSON.parse(String(init?.body ?? '{}'))
        expect(body).toEqual({
          p_listing_id: 'new-listing-uuid',
          p_idempotency_key: 'cancel-idem-1',
        })
        return { ok: true, listingId: 'new-listing-uuid', forfeitedDepositSilver: 10, walletSilver: 4190 }
      }
      throw new Error(`Unexpected path: ${path}`)
    })

    const service = new SupabaseConsignmentService({
      config: FAKE_CONFIG,
      resolveSession: async () => ONLINE_SESSION,
      request: requestMock as never,
    })

    const walletRes = await service.fetchPlayerWallet()
    expect(walletRes.ok).toBe(true)
    expect(walletRes.wallet?.marketSilver).toBe(4200)

    const listingsRes = await service.listActiveListings()
    expect(listingsRes.ok).toBe(true)
    expect(listingsRes.listings[0]?.materialId).toBe('quang_sat')

    const mailRes = await service.listUnclaimedMail()
    expect(mailRes.ok).toBe(true)
    expect(mailRes.mail[0]?.silverAmount).toBe(900)

    // Client guards: equipment qty != 1, bound item, mount item, and 3..8 Achievement-scaled slot cap
    const craftedWeapon = createEquipmentItemInstance({
      instanceId: 'crafted_wpn_online_1',
      templateId: 'crafted_cuu_duong_t0_weapon',
      nameKey: 'equipment.items.crafted_weapon_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
    })
    expect(
      (
        await service.createListing({
          itemKind: 'equipment',
          quantity: 2,
          equipmentItem: craftedWeapon,
          unitPriceSilver: 500,
          idempotencyKey: 'bad-qty',
        })
      ).reason,
    ).toBe('invalid_listing')

    expect(
      (
        await service.createListing({
          itemKind: 'equipment',
          quantity: 1,
          equipmentItem: { ...craftedWeapon, isBound: true },
          unitPriceSilver: 500,
          idempotencyKey: 'bad-bound',
        })
      ).reason,
    ).toBe('item_is_bound')

    expect(
      (
        await service.createListing({
          itemKind: 'equipment',
          quantity: 1,
          equipmentItem: craftedWeapon,
          unitPriceSilver: 500,
          idempotencyKey: 'cap-exceeded-default',
          currentActiveOwnedCount: 3,
        })
      ).reason,
    ).toBe('listing_slot_cap_reached')

    expect(
      (
        await service.createListing({
          itemKind: 'equipment',
          quantity: 1,
          equipmentItem: craftedWeapon,
          unitPriceSilver: 500,
          idempotencyKey: 'cap-exceeded-max',
          currentActiveOwnedCount: 8,
          maxSlots: 16,
        })
      ).reason,
    ).toBe('listing_slot_cap_reached')

    // Valid Thuong Gia equipment listing at 7/8 Achievement-scaled slots succeeds with 0% deposit & walletSilver
    const createdRes = await service.createListing({
      itemKind: 'equipment',
      quantity: 1,
      equipmentItem: craftedWeapon,
      unitPriceSilver: 500,
      idempotencyKey: 'create-idem-1',
      originId: 'thuong_gia',
      currentActiveOwnedCount: 7,
      maxSlots: 8,
    })
    expect(createdRes.ok).toBe(true)
    expect(createdRes.expectedDepositSilver).toBe(0)
    expect(createdRes.walletSilver).toBe(4200)

    const syncRes = await service.syncUnifiedWallet({
      localSilver: 1500,
      idempotencyKey: 'sync-idem-1',
    })
    expect(syncRes.ok).toBe(true)
    expect(syncRes.walletSilver).toBe(1500)

    const purchaseRes = await service.purchaseListing({
      listingId: 'lst-uuid-1',
      idempotencyKey: 'buy-idem-1',
    })
    expect(purchaseRes.ok).toBe(true)
    expect(purchaseRes.walletSilver).toBe(4000)

    const claimRes = await service.claimMarketMail({
      mailId: 'mail-uuid-1',
      idempotencyKey: 'claim-idem-1',
    })
    expect(claimRes.ok).toBe(true)
    expect(claimRes.creditedSilver).toBe(920)
    expect(claimRes.walletSilver).toBe(4920)

    const cancelRes = await service.cancelListing({
      listingId: 'new-listing-uuid',
      idempotencyKey: 'cancel-idem-1',
    })
    expect(cancelRes.ok).toBe(true)
    expect(cancelRes.listingId).toBe('new-listing-uuid')
    expect(cancelRes.walletSilver).toBe(4190)
  })

  it('locks Consignment sub-tab cleanly in Guest mode while keeping NPC Merchant & Ma Phu open', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.setAuthContext('guest', null)
    const nowMs = 15_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
    })
    m4.syncM4Projection()

    // First-server launch lock (or guest session) blocks any consignment market command (both controller & core coordinator)
    const blockedRes = m4.handleM4Action({
      kind: 'market_create_listing',
      listingId: 'guest_try_1',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 1,
      unitPriceSilver: 100,
    })
    expect(blockedRes.ok).toBe(false)
    expect(blockedRes.reason).toBe('feature_not_open_yet')

    expect(
      coord.performM4Action({
        kind: 'market_create_listing',
        listingId: 'core_bypass_try',
        itemKind: 'material',
        materialId: 'quang_sat',
        quantity: 1,
        unitPriceSilver: 100,
      }),
    ).toEqual({ ok: false, reason: 'feature_not_open_yet' })

    // UI: CommerceHallPanel shows Merchant NPC open, Consignment locked card in Guest mode, and Ma Phu tab open
    const eq = createDefaultEquipmentSlice()
    const mounted = mountComp(CommerceHallPanel, {
      entries: STARTER_MERCHANT_CATALOG,
      silver: 1000,
      playerRealmId: 'postnatal',
      currentZoneId: 'sect_ngu_doc',
      priceMultiplier: 1.2,
      originId: 'thuong_gia',
      m4Snapshot: hudStore.m4Snapshot,
      equipment: eq,
      m4NowMs: nowMs,
      onlineSessionActive: false,
    })

    // sect_ngu_doc shows free_trade tax exempt badge AND Thuong Gia -10% badge!
    const taxBadge = mounted.host.querySelector('[data-testid="merchant-tax-status-badge"]')
    expect(taxBadge?.getAttribute('data-tax-status')).toBe('free_trade')
    expect(mounted.host.querySelector('[data-testid="merchant-thuong-gia-badge"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="merchant-panel"]')).not.toBeNull()

    // Switch to Consignment tab -> Guest Lock card rendered, zero post button
    ;(mounted.host.querySelector('[data-testid="commerce-tab-consignment"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-market-create-listing"]')).toBeNull()

    // Switch to Ma Phu tab -> MountMerchantModal rendered cleanly
    ;(mounted.host.querySelector('[data-testid="commerce-tab-mount"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="mount-merchant-modal"]')).not.toBeNull()

    mounted.unmount()
  })

  it('ships additive Thuong Gia 0% deposit & 16-slot cap SQL migration with mail kind receipt (P1-3 + P2-3)', () => {
    const sql = thuongGiaMigrationSql
    expect(sql).toContain('CHECK (deposit_rate_bps IN (0, 200))')
    expect(sql).toContain('CHECK (deposit_silver >= 0)')
    expect(sql).toContain('IF v_active_listings >= 16 THEN')
    expect(sql).toContain('FROM public.character_saves_v3')
    expect(sql).toContain("IF v_effective_origin_id = 'thuong_gia' THEN")
    expect(sql).toContain('v_deposit_rate_bps := 0;')
    expect(sql).toContain('v_deposit := 0;')
    expect(sql).toContain("'kind', v_mail.kind")
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3')
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.claim_market_mail_v3')
  })
})
