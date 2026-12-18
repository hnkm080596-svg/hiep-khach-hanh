// Real Online P2P Consignment Market Client powered by Supabase PostgREST + Atomic RPCs (v3.2 #2 + A6 + #C7).
// Matches exact SQL schemas/RPC signatures in 202611280001, 202612010001,
// and 202612040002_wuxia_unified_market_wallet_v3_2.sql. Locked cleanly in Guest/Local mode.

import {
  equipmentItemInstanceSchema,
  type EquipmentItemInstance,
} from '@/core/contracts/equipment'
import {
  CONSIGNMENT_DEPOSIT_RATE,
  CONSIGNMENT_TAX_RATE,
  type ConsignmentListing,
  type MarketMailItem,
} from '@/core/contracts/professionEconomy'
import { getOriginPassiveModifiers } from '@/data/character/originsCatalog'
import { getSupabaseConfig, type SupabaseConfig } from './SupabaseConfig'
import { requestSupabase, SupabaseHttpError } from './SupabaseHttp'
import {
  readSupabaseSession,
  resolveSupabaseSession,
  type StoredSupabaseSession,
} from './SupabaseSession'

const ONLINE_CONSIGNMENT_MIN_SLOTS = 3
const ONLINE_CONSIGNMENT_MAX_SLOTS = 8
const ONLINE_CONSIGNMENT_DEFAULT_DURATION_HOURS = 48

export function resolveOnlineConsignmentMaxSlots(bonusConsignmentSlots?: number): number {
  const bonus =
    typeof bonusConsignmentSlots === 'number' && Number.isFinite(bonusConsignmentSlots)
      ? Math.max(0, Math.min(5, Math.trunc(bonusConsignmentSlots)))
      : 0
  return Math.max(
    ONLINE_CONSIGNMENT_MIN_SLOTS,
    Math.min(ONLINE_CONSIGNMENT_MAX_SLOTS, ONLINE_CONSIGNMENT_MIN_SLOTS + bonus),
  )
}

function clampOnlineConsignmentMaxSlots(maxSlots?: number): number {
  const raw =
    typeof maxSlots === 'number' && Number.isFinite(maxSlots)
      ? Math.trunc(maxSlots)
      : ONLINE_CONSIGNMENT_MIN_SLOTS
  return Math.max(ONLINE_CONSIGNMENT_MIN_SLOTS, Math.min(ONLINE_CONSIGNMENT_MAX_SLOTS, raw))
}

function parseOptionalWalletSilver(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.trunc(raw))
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return Math.max(0, Math.trunc(parsed))
  }
  return undefined
}

export interface OnlinePlayerWalletSnapshot {
  readonly userId: string
  readonly marketSilver: number
  readonly pendingEscrowSilver: number
  readonly escrowExpiresAt: string | null
}

interface RawConsignmentRow {
  readonly listing_id: string
  readonly seller_id: string
  readonly item_kind: 'material' | 'equipment'
  readonly item_payload: Record<string, unknown> | null
  readonly is_bound: boolean
  readonly unit_price_silver: number | string
  readonly quantity: number
  readonly total_price_silver: number | string
  readonly deposit_silver: number | string
  readonly status: 'active' | 'sold' | 'cancelled' | 'expired'
  readonly created_at: string
  readonly expires_at: string
}

interface RawMarketMailRow {
  readonly mail_id: string
  readonly recipient_id: string
  readonly kind: 'sale_proceeds' | 'expired_return'
  readonly silver_amount: number | string
  readonly refund_deposit_silver: number | string
  readonly item_payload: Record<string, unknown> | null
  readonly claimed: boolean
  readonly created_at: string
  readonly expires_at: string
}

interface RawWalletRow {
  readonly user_id: string
  readonly market_silver: number | string
  readonly pending_escrow_silver: number | string
  readonly escrow_expires_at: string | null
}

export interface CreateOnlineListingInput {
  readonly itemKind: 'material' | 'equipment'
  readonly materialId?: string
  readonly quantity: number
  readonly equipmentItem?: EquipmentItemInstance
  readonly unitPriceSilver: number
  readonly durationHours?: number
  readonly idempotencyKey: string
  readonly originId?: string | null
  readonly currentActiveOwnedCount?: number
  readonly maxSlots?: number
}

export interface OnlineSyncWalletResult {
  readonly ok: boolean
  readonly reason?: string
  readonly walletSilver?: number
  readonly dailyPveSyncedSilver?: number
  readonly pveSyncDayBucket?: number
}

export interface OnlineCreateListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly depositSilver?: number
  readonly expectedDepositSilver?: number
  readonly walletSilver?: number
}

export interface OnlinePurchaseListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly totalPriceSilver?: number
  readonly itemKind?: 'material' | 'equipment'
  readonly quantity?: number
  readonly itemPayload?: Readonly<Record<string, unknown>>
  readonly walletSilver?: number
}

export interface OnlineClaimMailResult {
  readonly ok: boolean
  readonly reason?: string
  readonly mailId?: string
  readonly kind?: 'sale_proceeds' | 'expired_return' | 'purchased_item'
  readonly creditedSilver?: number
  readonly itemPayload?: Readonly<Record<string, unknown>> | null
  readonly walletSilver?: number
}

export interface OnlineCancelListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly forfeitedDepositSilver?: number
  readonly walletSilver?: number
}

export function hasActiveOnlineSession(options?: {
  readonly config?: SupabaseConfig | null
  readonly session?: StoredSupabaseSession | null
}): boolean {
  const cfg = options && 'config' in options ? options.config : getSupabaseConfig()
  if (!cfg) return false
  const session = options && 'session' in options ? options.session : readSupabaseSession()
  if (!session) return false
  if (session.mode !== 'login' && session.mode !== 'register') return false
  return session.accessToken.trim().length > 0 && Boolean(session.userId?.trim())
}

export function computeOnlineConsignmentDeposit(
  totalPriceSilver: number,
  originId?: string | null,
): { readonly depositSilver: number; readonly depositRateBps: number; readonly taxRate: number } {
  const safeTotal = Math.max(0, Math.trunc(Number.isFinite(totalPriceSilver) ? totalPriceSilver : 0))
  const mult = Math.max(0, getOriginPassiveModifiers(originId).consignmentDepositRateMultiplier)
  if (safeTotal <= 0 || mult <= 0) {
    return { depositSilver: 0, depositRateBps: 0, taxRate: CONSIGNMENT_TAX_RATE }
  }
  const depositSilver = Math.max(1, Math.ceil(safeTotal * CONSIGNMENT_DEPOSIT_RATE * mult))
  return {
    depositSilver,
    depositRateBps: Math.round(CONSIGNMENT_DEPOSIT_RATE * mult * 10_000),
    taxRate: CONSIGNMENT_TAX_RATE,
  }
}

function parseIsoMs(raw: string | undefined): number {
  if (!raw) return 0
  const parsed = Date.parse(raw)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

function mapRawListingRow(row: RawConsignmentRow): ConsignmentListing | null {
  const payload = row.item_payload ?? {}
  let equipmentItem: EquipmentItemInstance | undefined
  if (row.item_kind === 'equipment') {
    const rawEquip = payload.equipmentItem ?? payload
    const parsedEquip = equipmentItemInstanceSchema.safeParse(rawEquip)
    if (parsedEquip.success) equipmentItem = parsedEquip.data
  }
  const materialId = typeof payload.materialId === 'string' && payload.materialId.length > 0 ? payload.materialId : undefined
  const unitPrice = Math.max(1, Math.trunc(Number(row.unit_price_silver) || 1))
  const totalPrice = Math.max(1, Math.trunc(Number(row.total_price_silver) || unitPrice * row.quantity))
  return {
    listingId: row.listing_id,
    sellerId: row.seller_id,
    itemKind: row.item_kind,
    ...(materialId ? { materialId } : {}),
    quantity: Math.max(1, Math.trunc(row.quantity)),
    ...(equipmentItem ? { equipmentItem } : {}),
    unitPriceSilver: unitPrice,
    totalPriceSilver: totalPrice,
    depositSilver: Math.max(0, Math.trunc(Number(row.deposit_silver) || 0)),
    createdAtMs: parseIsoMs(row.created_at),
    expiresAtMs: parseIsoMs(row.expires_at),
    status: row.status,
  }
}

function mapRawMailRow(row: RawMarketMailRow): MarketMailItem {
  const payload = row.item_payload ?? {}
  const rawEquip = payload.equipmentItem ?? (payload.instanceId ? payload : null)
  const parsedEquip = rawEquip ? equipmentItemInstanceSchema.safeParse(rawEquip) : null
  const materialId = typeof payload.materialId === 'string' && payload.materialId.length > 0 ? payload.materialId : undefined
  const qty = typeof payload.quantity === 'number' && Number.isFinite(payload.quantity) ? Math.max(0, Math.trunc(payload.quantity)) : 0
  return {
    mailId: row.mail_id,
    recipientId: row.recipient_id,
    kind: row.kind,
    silverAmount: Math.max(0, Math.trunc(Number(row.silver_amount) || 0)),
    refundDepositSilver: Math.max(0, Math.trunc(Number(row.refund_deposit_silver) || 0)),
    ...(materialId ? { materialId } : {}),
    quantity: qty,
    ...(parsedEquip?.success ? { equipmentItem: parsedEquip.data } : {}),
    createdAtMs: parseIsoMs(row.created_at),
    expiresAtMs: parseIsoMs(row.expires_at),
    claimed: Boolean(row.claimed),
  }
}

export interface SupabaseConsignmentServiceDeps {
  readonly config?: SupabaseConfig | null
  readonly resolveSession?: () => Promise<StoredSupabaseSession | null>
  readonly request?: typeof requestSupabase
}

export class SupabaseConsignmentService {
  private readonly getConfigFn: () => SupabaseConfig | null
  private readonly resolveSessionFn: () => Promise<StoredSupabaseSession | null>
  private readonly requestFn: typeof requestSupabase

  constructor(deps: SupabaseConsignmentServiceDeps = {}) {
    this.getConfigFn = () => ('config' in deps ? (deps.config ?? null) : getSupabaseConfig())
    this.requestFn = deps.request ?? requestSupabase
    this.resolveSessionFn =
      deps.resolveSession ??
      (async () => {
        const cfg = this.getConfigFn()
        if (!cfg) return null
        return resolveSupabaseSession(cfg)
      })
  }

  private async requireOnlineAuth(): Promise<
    | { readonly ok: true; readonly config: SupabaseConfig; readonly session: StoredSupabaseSession }
    | { readonly ok: false; readonly reason: 'guest_online_required' }
  > {
    const config = this.getConfigFn()
    if (!config) return { ok: false, reason: 'guest_online_required' }
    const session = await this.resolveSessionFn()
    if (!hasActiveOnlineSession({ config, session })) {
      return { ok: false, reason: 'guest_online_required' }
    }
    return { ok: true, config, session: session! }
  }

  async fetchPlayerWallet(): Promise<{
    readonly ok: boolean
    readonly reason?: string
    readonly wallet?: OnlinePlayerWalletSnapshot
  }> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }
    try {
      const rows = await this.requestFn<RawWalletRow[]>(
        auth.config,
        '/rest/v1/player_wallets?select=user_id,market_silver,pending_escrow_silver,escrow_expires_at,updated_at',
        { method: 'GET' },
        auth.session.accessToken,
      )
      const row = Array.isArray(rows) ? rows[0] : undefined
      return {
        ok: true,
        wallet: row
          ? {
              userId: row.user_id,
              marketSilver: Math.max(0, Math.trunc(Number(row.market_silver) || 0)),
              pendingEscrowSilver: Math.max(0, Math.trunc(Number(row.pending_escrow_silver) || 0)),
              escrowExpiresAt: row.escrow_expires_at,
            }
          : {
              userId: auth.session.userId ?? '',
              marketSilver: 0,
              pendingEscrowSilver: 0,
              escrowExpiresAt: null,
            },
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }

  async listActiveListings(): Promise<{
    readonly ok: boolean
    readonly reason?: string
    readonly listings: readonly ConsignmentListing[]
  }> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason, listings: [] }
    try {
      const rows = await this.requestFn<RawConsignmentRow[]>(
        auth.config,
        '/rest/v1/consignment_listings_v3?select=*&status=eq.active&order=created_at.desc',
        { method: 'GET' },
        auth.session.accessToken,
      )
      const listings = (Array.isArray(rows) ? rows : [])
        .map(mapRawListingRow)
        .filter((entry): entry is ConsignmentListing => entry !== null)
      return { ok: true, listings }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err), listings: [] }
    }
  }

  async listUnclaimedMail(): Promise<{
    readonly ok: boolean
    readonly reason?: string
    readonly mail: readonly MarketMailItem[]
  }> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason, mail: [] }
    try {
      const rows = await this.requestFn<RawMarketMailRow[]>(
        auth.config,
        '/rest/v1/market_mail_claims?select=*&claimed=eq.false&order=created_at.desc',
        { method: 'GET' },
        auth.session.accessToken,
      )
      const mail = (Array.isArray(rows) ? rows : []).map(mapRawMailRow)
      return { ok: true, mail }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err), mail: [] }
    }
  }

  async syncUnifiedWallet(input: {
    readonly localSilver: number
    readonly idempotencyKey: string
    readonly allowDownwardSync?: boolean
  }): Promise<OnlineSyncWalletResult> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }
    if (!input.idempotencyKey.trim()) {
      return { ok: false, reason: 'invalid_arguments' }
    }
    const safeLocalSilver = Math.max(
      0,
      Math.trunc(Number.isFinite(input.localSilver) ? input.localSilver : 0),
    )
    try {
      const rpcRes = await this.requestFn<{
        readonly ok: boolean
        readonly reason?: string
        readonly walletSilver?: number | string
        readonly dailyPveSyncedSilver?: number | string
        readonly pveSyncDayBucket?: number | string
      }>(
        auth.config,
        '/rest/v1/rpc/sync_unified_player_wallet_v3',
        {
          method: 'POST',
          body: JSON.stringify({
            p_local_silver: safeLocalSilver,
            p_idempotency_key: input.idempotencyKey,
            p_allow_downward_sync: Boolean(input.allowDownwardSync),
          }),
        },
        auth.session.accessToken,
      )
      if (!rpcRes) return { ok: false, reason: 'empty_rpc_response' }
      return {
        ok: Boolean(rpcRes.ok),
        reason: rpcRes.reason,
        walletSilver: parseOptionalWalletSilver(rpcRes.walletSilver),
        dailyPveSyncedSilver: parseOptionalWalletSilver(rpcRes.dailyPveSyncedSilver),
        pveSyncDayBucket: parseOptionalWalletSilver(rpcRes.pveSyncDayBucket),
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }

  async createListing(input: CreateOnlineListingInput): Promise<OnlineCreateListingResult> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }

    const check = validateCreateListingInput(input)
    if (!check.ok) return { ok: false, reason: check.reason }
    const { unitPrice, qty } = check

    const depositSpec = computeOnlineConsignmentDeposit(unitPrice * qty, input.originId)
    const durationHours = Math.max(
      1,
      Math.min(72, Math.trunc(input.durationHours ?? ONLINE_CONSIGNMENT_DEFAULT_DURATION_HOURS)),
    )
    const itemPayload = buildCreateListingPayload(input, qty, depositSpec)

    try {
      const rpcRes = await this.requestFn<{
        readonly ok: boolean
        readonly reason?: string
        readonly listingId?: string
        readonly depositSilver?: number | string
        readonly walletSilver?: number | string
      }>(
        auth.config,
        '/rest/v1/rpc/create_consignment_listing_v3',
        {
          method: 'POST',
          body: JSON.stringify({
            p_item_kind: input.itemKind,
            p_item_payload: itemPayload,
            p_is_bound: false,
            p_unit_price_silver: unitPrice,
            p_quantity: qty,
            p_duration_hours: durationHours,
            p_idempotency_key: input.idempotencyKey,
          }),
        },
        auth.session.accessToken,
      )
      return {
        ok: Boolean(rpcRes?.ok),
        reason: rpcRes?.reason,
        listingId: rpcRes?.listingId,
        depositSilver: parseOptionalWalletSilver(rpcRes?.depositSilver),
        expectedDepositSilver: depositSpec.depositSilver,
        walletSilver: parseOptionalWalletSilver(rpcRes?.walletSilver),
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }

  async purchaseListing(input: {
    readonly listingId: string
    readonly idempotencyKey: string
  }): Promise<OnlinePurchaseListingResult> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }
    if (!input.listingId.trim() || !input.idempotencyKey.trim()) {
      return { ok: false, reason: 'invalid_arguments' }
    }
    try {
      const rpcRes = await this.requestFn<OnlinePurchaseListingResult>(
        auth.config,
        '/rest/v1/rpc/purchase_consignment_listing_v3',
        {
          method: 'POST',
          body: JSON.stringify({
            p_listing_id: input.listingId,
            p_idempotency_key: input.idempotencyKey,
          }),
        },
        auth.session.accessToken,
      )
      if (!rpcRes) return { ok: false, reason: 'empty_rpc_response' }
      return {
        ...rpcRes,
        walletSilver: parseOptionalWalletSilver(rpcRes.walletSilver),
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }

  async claimMarketMail(input: {
    readonly mailId: string
    readonly idempotencyKey: string
  }): Promise<OnlineClaimMailResult> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }
    if (!input.mailId.trim() || !input.idempotencyKey.trim()) {
      return { ok: false, reason: 'invalid_arguments' }
    }
    try {
      const rpcRes = await this.requestFn<OnlineClaimMailResult>(
        auth.config,
        '/rest/v1/rpc/claim_market_mail_v3',
        {
          method: 'POST',
          body: JSON.stringify({
            p_mail_id: input.mailId,
            p_idempotency_key: input.idempotencyKey,
          }),
        },
        auth.session.accessToken,
      )
      if (!rpcRes) return { ok: false, reason: 'empty_rpc_response' }
      return {
        ...rpcRes,
        walletSilver: parseOptionalWalletSilver(rpcRes.walletSilver),
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }

  async cancelListing(input: {
    readonly listingId: string
    readonly idempotencyKey: string
  }): Promise<OnlineCancelListingResult> {
    const auth = await this.requireOnlineAuth()
    if (!auth.ok) return { ok: false, reason: auth.reason }
    if (!input.listingId.trim() || !input.idempotencyKey.trim()) {
      return { ok: false, reason: 'invalid_arguments' }
    }
    try {
      const rpcRes = await this.requestFn<{
        readonly ok: boolean
        readonly reason?: string
        readonly listingId?: string
        readonly forfeitedDepositSilver?: number | string
        readonly walletSilver?: number | string
      }>(
        auth.config,
        '/rest/v1/rpc/cancel_consignment_listing_v3',
        {
          method: 'POST',
          body: JSON.stringify({
            p_listing_id: input.listingId,
            p_idempotency_key: input.idempotencyKey,
          }),
        },
        auth.session.accessToken,
      )
      if (!rpcRes) return { ok: false, reason: 'empty_rpc_response' }
      return {
        ok: Boolean(rpcRes.ok),
        reason: rpcRes.reason,
        listingId: rpcRes.listingId,
        forfeitedDepositSilver: parseOptionalWalletSilver(rpcRes.forfeitedDepositSilver),
        walletSilver: parseOptionalWalletSilver(rpcRes.walletSilver),
      }
    } catch (err) {
      return { ok: false, reason: formatRpcError(err) }
    }
  }
}

function validateCreateListingInput(
  input: CreateOnlineListingInput,
):
  | { readonly ok: false; readonly reason: string }
  | { readonly ok: true; readonly unitPrice: number; readonly qty: number; readonly maxSlots: number } {
  const unitPrice = Math.trunc(input.unitPriceSilver)
  const qty = input.itemKind === 'equipment' ? 1 : Math.trunc(input.quantity)
  const maxSlots = clampOnlineConsignmentMaxSlots(input.maxSlots)
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || !Number.isFinite(qty) || qty < 1) {
    return { ok: false, reason: 'invalid_listing' }
  }
  if (input.itemKind === 'equipment' && input.quantity !== 1) {
    return { ok: false, reason: 'invalid_listing' }
  }
  if ((input.currentActiveOwnedCount ?? 0) >= maxSlots) {
    return { ok: false, reason: 'listing_slot_cap_reached' }
  }
  if (input.itemKind === 'equipment') {
    if (!input.equipmentItem) return { ok: false, reason: 'invalid_listing' }
    if (input.equipmentItem.slotId === 'mount') return { ok: false, reason: 'mount_cannot_be_listed' }
    if (input.equipmentItem.isBound) return { ok: false, reason: 'item_is_bound' }
    return { ok: true, unitPrice, qty, maxSlots }
  }
  if (!input.materialId) return { ok: false, reason: 'invalid_listing' }
  if (input.materialId.startsWith('bound_')) return { ok: false, reason: 'item_is_bound' }
  return { ok: true, unitPrice, qty, maxSlots }
}

function buildCreateListingPayload(
  input: CreateOnlineListingInput,
  qty: number,
  depositSpec: { readonly depositSilver: number; readonly depositRateBps: number },
): Record<string, unknown> {
  const common = {
    bound: false,
    depositRateBps: depositSpec.depositRateBps,
    expectedDepositSilver: depositSpec.depositSilver,
  }
  if (input.itemKind === 'equipment') {
    return { ...common, equipmentItem: input.equipmentItem }
  }
  return { ...common, materialId: input.materialId, quantity: qty }
}

function formatRpcError(err: unknown): string {
  if (err instanceof SupabaseHttpError) {
    return `supabase_http_${err.status}`
  }
  return 'network_error'
}
