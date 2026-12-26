// Presentation controller for Professions, Shared Resource Nodes, and Online P2P Consignment Market (Guest-locked).

import { getActivePinia } from 'pinia'
import type { CombatCommand } from '@/core/contracts/combat'
import { FIRST_SERVER_CONSIGNMENT_LOCKED } from '@/core/contracts/launchScope'
import {
  EQUIPMENT_OVERFLOW_CAP,
  equipmentItemInstanceSchema,
  type EquipmentItemInstance,
  type EquipmentSlice,
} from '@/core/contracts/equipment'
import type { ConsignmentListing } from '@/core/contracts/professionEconomy'
import { getEquipmentBagCapacity } from '@/core/equipment/EquipmentBagPageSystem'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M4ActionCommand, M4ActionResult } from '@/core/orchestration/SessionM4Actions'
import type { ReconcileOnlineMarketDeliveryPayload } from '@/core/orchestration/SessionMarketMountActions'
import {
  computeOnlineConsignmentDeposit,
  createOnlineConsignmentService,
  hasActiveOnlineSession,
  resolveOnlineConsignmentMaxSlots,
  type OnlineConsignmentServicePort,
  type OnlinePurchaseListingResult,
} from '@/services/market/ConsignmentServiceFactory'
import { playKyNgoUiSfx, type KyNgoSfxId } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'

function resolveHarvestNodeSfx(nodeId: string): KyNgoSfxId {
  const n = nodeId.toLowerCase()
  if (/ore|mine|rock|iron|copper|jade|crystal|stone|khoang|quang/.test(n)) return 'bmse_collectore01'
  if (/wood|tree|bamboo|pine|timber|log|go|truc/.test(n)) return 'bmse_collectwood01'
  if (/poison|venom|scorpion|spider|snake|toad|centipede|doc|trung/.test(n)) return 'bmse_collectpoison01'
  if (/silk|cloth|cotton|hemp|flax|cocoon|lua|vai|to/.test(n)) return 'bmse_collectcloth01'
  if (/chest|treasure|relic|box|ruong|bao/.test(n)) return 'bmse_treasurecollect01'
  return 'bmse_collectherb01'
}

function resolveM4SuccessSfx(cmd: M4ActionCommand): KyNgoSfxId | null {
  if (cmd.kind === 'world_harvest_node') return resolveHarvestNodeSfx(cmd.nodeId)
  if (cmd.kind === 'profession_consume') return 'ui_consume_elixir'
  if (cmd.kind === 'profession_learn_method') return 'ui_scroll_impart'
  if (cmd.kind === 'natal_advance_stage' || cmd.kind === 'natal_upgrade_grade') return 'ui_breakthrough_gong'
  if (cmd.kind === 'natal_select' || cmd.kind === 'natal_crystallize_mingji') return 'ui_meridian_pulse'
  if (cmd.kind === 'profession_manual_craft' || cmd.kind === 'profession_start_job') {
    const r = cmd.recipeId.toLowerCase()
    if (/forge|ren|weapon|armor|blade|sword/.test(r)) return 'uise_party_craftforge01'
    if (/cook|food|dish|meal|mon|an/.test(r)) return 'Cooking01'
    if (/wine|brew|tuu|tea|tra/.test(r)) return 'Drink01'
    if (/cloth|silk|tailor|robe|may|lua/.test(r)) return 'bmse_collectcloth01'
    return 'uise_party_craftpotion01'
  }
  if (cmd.kind === 'profession_claim_job') return 'uise_common_reward01'
  return null
}
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM4ErrorKey(reason?: string): string {
  if (reason === 'alcohol_forbidden_by_sect') {
    return 'sects.errors.alcohol_forbidden_by_sect'
  }
  if (reason === 'guest_online_required') {
    return 'market.guestLock.actionBlocked'
  }
  return `m4.errors.${reason ?? 'blocked'}`
}

function isMarketCommand(cmd: M4ActionCommand): boolean {
  return (
    cmd.kind === 'market_create_listing' ||
    cmd.kind === 'market_buy_listing' ||
    cmd.kind === 'market_cancel_listing' ||
    (cmd.kind === 'market_claim_mail' && !cmd.mailId.startsWith('mail_ovf_'))
  )
}

function extractMailReturnItem(
  payload: Readonly<Record<string, unknown>> | null | undefined,
  mailKind?: 'sale_proceeds' | 'expired_return' | 'purchased_item',
): {
  readonly itemKind?: 'material' | 'equipment'
  readonly materialId?: string
  readonly quantity?: number
  readonly equipmentItem?: EquipmentItemInstance
  readonly itemPayload?: Readonly<Record<string, unknown>>
} {
  if (!payload || typeof payload !== 'object' || mailKind === 'sale_proceeds') return {}
  const parsedEquip = equipmentItemInstanceSchema.safeParse(payload.equipmentItem ?? payload)
  if (parsedEquip.success) {
    return {
      itemKind: 'equipment',
      quantity: 1,
      equipmentItem: parsedEquip.data as EquipmentItemInstance,
      itemPayload: payload,
    }
  }
  const materialId =
    typeof payload.materialId === 'string' && payload.materialId.length > 0
      ? payload.materialId
      : undefined
  if (!materialId) return {}
  const rawQty =
    typeof payload.quantity === 'number' && Number.isFinite(payload.quantity)
      ? Math.max(1, Math.trunc(payload.quantity))
      : 1
  return { itemKind: 'material', materialId, quantity: rawQty, itemPayload: payload }
}

function pushMarketToast(key: string, tone: 'success' | 'warning' | 'error'): void {
  if (!getActivePinia()) return
  useUiNotificationStore().pushToast({ key, tone })
}

function hasEquipmentBagCapacity(equipment: EquipmentSlice | undefined): boolean {
  if (!equipment) return false
  return (
    equipment.bag.length < getEquipmentBagCapacity(equipment) ||
    equipment.overflowQueue.length < EQUIPMENT_OVERFLOW_CAP
  )
}

function validateMaterialForListing(
  cmd: Extract<M4ActionCommand, { readonly kind: 'market_create_listing' }>,
  equipment: EquipmentSlice | undefined,
): { readonly ok: true; readonly qty: number } | { readonly ok: false; readonly reason: string } {
  const qty = Math.trunc(cmd.quantity ?? 0)
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, reason: 'invalid_price_or_quantity' }
  if (!cmd.materialId) return { ok: false, reason: 'invalid_listing' }
  if (cmd.materialId.startsWith('bound_')) return { ok: false, reason: 'item_is_bound' }
  if ((equipment?.materials[cmd.materialId] ?? 0) < qty) {
    return { ok: false, reason: 'insufficient_materials' }
  }
  return { ok: true, qty }
}

function validateEquipmentForListing(
  cmd: Extract<M4ActionCommand, { readonly kind: 'market_create_listing' }>,
  equipment: EquipmentSlice | undefined,
):
  | { readonly ok: true; readonly equipItem: EquipmentItemInstance }
  | { readonly ok: false; readonly reason: string } {
  if (cmd.quantity !== undefined && Math.trunc(cmd.quantity) !== 1) {
    return { ok: false, reason: 'invalid_listing' }
  }
  const equipItem = equipment?.bag.find((item) => item.instanceId === cmd.equipmentInstanceId)
  if (!equipItem) return { ok: false, reason: 'item_not_in_bag' }
  if (equipItem.slotId === 'mount') return { ok: false, reason: 'mount_cannot_be_listed' }
  if (equipItem.isBound) return { ok: false, reason: 'item_is_bound' }
  return { ok: true, equipItem }
}

function precheckOnlineCreateListing(
  cmd: Extract<M4ActionCommand, { readonly kind: 'market_create_listing' }>,
  slices: ReturnType<SessionCoordinator['getDetachedSlices']>,
  ownCount: number,
):
  | { readonly ok: false; readonly reason: string }
  | {
      readonly ok: true
      readonly qty: number
      readonly unitPrice: number
      readonly equipItem?: EquipmentItemInstance
      readonly maxSlots: number
      readonly expectedDepositSilver: number
      readonly localSilver: number
    } {
  const unitPrice = Math.trunc(cmd.unitPriceSilver)
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return { ok: false, reason: 'invalid_price_or_quantity' }
  }
  const maxSlots = resolveOnlineConsignmentMaxSlots(slices.professionEconomy?.bonusConsignmentSlots)
  if (ownCount >= maxSlots) return { ok: false, reason: 'listing_slots_full' }

  let qty = 1
  let equipItem: EquipmentItemInstance | undefined
  if (cmd.itemKind === 'material') {
    const matCheck = validateMaterialForListing(cmd, slices.equipment)
    if (!matCheck.ok) return matCheck
    qty = matCheck.qty
  } else {
    const eqCheck = validateEquipmentForListing(cmd, slices.equipment)
    if (!eqCheck.ok) return eqCheck
    equipItem = eqCheck.equipItem
  }

  const expectedDepositSilver = computeOnlineConsignmentDeposit(
    unitPrice * qty,
    slices.player.originId ?? null,
  ).depositSilver
  const localSilver = Math.max(0, Math.trunc(slices.equipment?.silver ?? 0))
  if (localSilver < expectedDepositSilver) return { ok: false, reason: 'insufficient_deposit' }
  return { ok: true, qty, unitPrice, equipItem, maxSlots, expectedDepositSilver, localSilver }
}

function precheckOnlinePurchaseListing(
  cachedListing: ConsignmentListing | undefined,
  onlineUserId: string | null,
  equipment: EquipmentSlice | undefined,
): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  if (!cachedListing) return { ok: false, reason: 'listing_not_found' }
  if (cachedListing.sellerId === onlineUserId) {
    return { ok: false, reason: 'cannot_buy_own_listing' }
  }
  if (cachedListing.itemKind === 'equipment' && !hasEquipmentBagCapacity(equipment)) {
    return { ok: false, reason: 'buyer_bag_full' }
  }
  if ((equipment?.silver ?? 0) < cachedListing.totalPriceSilver) {
    return { ok: false, reason: 'insufficient_silver' }
  }
  return { ok: true }
}

function buildPurchasedReconcilePayload(
  res: OnlinePurchaseListingResult,
): ReconcileOnlineMarketDeliveryPayload {
  const payload = res.itemPayload ?? {}
  const parsedEquip =
    res.itemKind === 'equipment'
      ? equipmentItemInstanceSchema.safeParse(payload.equipmentItem ?? payload)
      : null
  const silverPatch =
    typeof res.walletSilver === 'number'
      ? { authoritativeWalletSilver: res.walletSilver }
      : typeof res.totalPriceSilver === 'number'
        ? { silverDelta: -res.totalPriceSilver }
        : {}
  return {
    kind: 'deliver_purchased',
    itemKind: res.itemKind,
    materialId: typeof payload.materialId === 'string' ? payload.materialId : undefined,
    quantity: res.quantity ?? 1,
    equipmentItem: parsedEquip?.success ? (parsedEquip.data as EquipmentItemInstance) : undefined,
    ...silverPatch,
  }
}

function checkCachedBuyOrCancelErr(
  cmd: M4ActionCommand,
  listings: readonly { readonly listingId: string; readonly sellerId: string; readonly totalPriceSilver: number }[],
  onlineUserId: string | null,
  walletSilver: number,
): string | null {
  if (cmd.kind === 'market_buy_listing') {
    const cached = listings.find((entry) => entry.listingId === cmd.listingId)
    return cached && walletSilver < cached.totalPriceSilver ? 'insufficient_silver' : null
  }
  if (cmd.kind === 'market_cancel_listing') {
    const cached = listings.find((entry) => entry.listingId === cmd.listingId)
    if (!cached || cached.sellerId === onlineUserId || cached.sellerId === 'local_player') return null
    return 'not_listing_owner'
  }
  return null
}

export function createWorldM4Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly dispatchWorldCommand?: (cmd: CombatCommand) => void
  readonly onAfterMutation: () => void
  readonly consignmentService?: OnlineConsignmentServicePort
}) {
  const consignmentService = deps.consignmentService ?? createOnlineConsignmentService()
  let onlineOpSeq = 0
  let onlineMarketBusy = false
  let onlineRefreshInFlight = false

  function isOnlineMarketAvailable(): boolean {
    if (deps.hudStore.authMode === 'guest') return false
    if (deps.consignmentService) return true
    return hasActiveOnlineSession()
  }

  function syncM4Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM4State(coordinator.getM4Snapshot(), coordinator.timeAuthority.now())
  }

  function shouldAllowDownwardWalletSync(localSilver: number): boolean {
    const knownServerSilver = deps.hudStore.onlineWalletSilver
    return typeof knownServerSilver === 'number' && localSilver < knownServerSilver
  }

  async function syncUnifiedWalletBeforeMutation(
    coordinator: SessionCoordinator,
    localSilver: number,
    syncIdemKey: string,
    allowDownwardSync = false,
  ): Promise<
    | { readonly ok: true; readonly walletSilver?: number }
    | { readonly ok: false; readonly reason?: string }
  > {
    if (typeof consignmentService.syncUnifiedWallet !== 'function') {
      return { ok: true }
    }
    const syncRes = await consignmentService.syncUnifiedWallet({
      localSilver,
      idempotencyKey: syncIdemKey,
      allowDownwardSync,
    })
    if (!syncRes.ok) return { ok: false, reason: syncRes.reason }
    if (typeof syncRes.walletSilver === 'number') {
      coordinator.reconcileOnlineMarketDelivery({
        kind: 'sync_wallet',
        authoritativeWalletSilver: syncRes.walletSilver,
      })
    }
    return { ok: true, walletSilver: syncRes.walletSilver }
  }

  async function refreshOnlineMarket(options?: { readonly skipWalletSync?: boolean }): Promise<void> {
    if (!isOnlineMarketAvailable()) {
      deps.hudStore.setOnlineMarketMeta(null, false)
      return
    }
    onlineRefreshInFlight = true
    let resolvedWallet: number | null = deps.hudStore.onlineWalletSilver
    deps.hudStore.setOnlineMarketMeta(resolvedWallet, true)
    try {
      const coordinator = deps.getCoordinator()
      let syncedSilver: number | null = deps.hudStore.onlineWalletSilver
      if (
        !options?.skipWalletSync &&
        coordinator &&
        typeof consignmentService.syncUnifiedWallet === 'function'
      ) {
        const localSilver = Math.max(0, Math.trunc(coordinator.getDetachedSlices().equipment?.silver ?? 0))
        onlineOpSeq += 1
        const syncIdem = `sync_${Math.trunc(coordinator.timeAuthority.now())}_${onlineOpSeq}`
        const syncRes = await syncUnifiedWalletBeforeMutation(coordinator, localSilver, syncIdem, false)
        if (syncRes.ok && typeof syncRes.walletSilver === 'number') {
          syncedSilver = syncRes.walletSilver
          deps.onAfterMutation()
        }
      }
      const [listingsRes, mailRes, walletRes] = await Promise.all([
        consignmentService.listActiveListings(),
        consignmentService.listUnclaimedMail(),
        consignmentService.fetchPlayerWallet(),
      ])
      if (listingsRes.ok && mailRes.ok) {
        deps.hudStore.applyOnlineMarketSnapshot(listingsRes.listings, mailRes.mail)
      }
      resolvedWallet =
        walletRes.ok && typeof walletRes.wallet?.marketSilver === 'number'
          ? walletRes.wallet.marketSilver
          : syncedSilver
    } finally {
      onlineRefreshInFlight = false
      deps.hudStore.setOnlineMarketMeta(resolvedWallet, onlineMarketBusy)
    }
  }

  function prepareMarketForDrawer(): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      syncM4Projection()
      if (!FIRST_SERVER_CONSIGNMENT_LOCKED) {
        void refreshOnlineMarket()
      } else {
        deps.hudStore.setOnlineMarketMeta(null, false)
      }
    }
    deps.hudStore.setM4StatusKey(null)
  }

  function openCommerceDrawer(): void {
    const isClosing = deps.hudStore.activeM2Drawer === 'merchant'
    if (isClosing) {
      deps.hudStore.setActiveM2Drawer('merchant')
      return
    }
    prepareMarketForDrawer()
    deps.hudStore.setActiveM2Drawer('merchant')
  }

  function failOnlineMarket(reason?: string): M4ActionResult {
    const key = resolveM4ErrorKey(reason)
    deps.hudStore.setM4StatusKey(key)
    pushMarketToast(key, 'error')
    return { ok: false, reason }
  }

  async function finalizeOnlineMarketSuccess(
    coordinator: SessionCoordinator,
    toastKey: string,
    authoritativeWalletSilver?: number,
  ): Promise<M4ActionResult> {
    if (typeof authoritativeWalletSilver === 'number') {
      deps.hudStore.setOnlineMarketMeta(authoritativeWalletSilver, onlineMarketBusy)
    }
    coordinator.saveNowIfWritable()
    deps.onAfterMutation()
    await refreshOnlineMarket({ skipWalletSync: true })
    playKyNgoUiSfx('ui_coin_pouch', Boolean(deps.hudStore.audioMuted))
    pushMarketToast(toastKey, 'success')
    return { ok: true }
  }

  async function execOnlineCreateListing(
    coordinator: SessionCoordinator,
    cmd: Extract<M4ActionCommand, { readonly kind: 'market_create_listing' }>,
    idemKey: string,
  ): Promise<M4ActionResult> {
    const slices = coordinator.getDetachedSlices()
    const ownCount =
      deps.hudStore.m4Snapshot?.activeMarketListings.filter(
        (l) => l.sellerId === deps.hudStore.onlineUserId,
      ).length ?? 0
    const pre = precheckOnlineCreateListing(cmd, slices, ownCount)
    if (!pre.ok) return failOnlineMarket(pre.reason)

    const syncRes = await syncUnifiedWalletBeforeMutation(
      coordinator,
      pre.localSilver,
      `${idemKey}_sync`,
      shouldAllowDownwardWalletSync(pre.localSilver),
    )
    if (!syncRes.ok) return failOnlineMarket(syncRes.reason)
    if (typeof syncRes.walletSilver === 'number' && syncRes.walletSilver < pre.expectedDepositSilver) {
      return failOnlineMarket('insufficient_deposit')
    }

    const res = await consignmentService.createListing({
      itemKind: cmd.itemKind,
      materialId: cmd.materialId,
      quantity: pre.qty,
      equipmentItem: pre.equipItem,
      unitPriceSilver: pre.unitPrice,
      idempotencyKey: idemKey,
      originId: slices.player.originId ?? null,
      currentActiveOwnedCount: ownCount,
      maxSlots: pre.maxSlots,
    })
    if (!res.ok) return failOnlineMarket(res.reason)

    const silverPatch =
      typeof res.walletSilver === 'number'
        ? { authoritativeWalletSilver: res.walletSilver }
        : { silverDelta: -(res.depositSilver ?? pre.expectedDepositSilver) }
    const reconcileRes = coordinator.reconcileOnlineMarketDelivery({
      kind: 'remove_listed',
      itemKind: cmd.itemKind,
      materialId: cmd.materialId,
      quantity: pre.qty,
      equipmentInstanceId: cmd.equipmentInstanceId,
      ...silverPatch,
    })
    if (!reconcileRes.ok) return failOnlineMarket(reconcileRes.reason)
    return finalizeOnlineMarketSuccess(coordinator, 'market.onlineToasts.listed', res.walletSilver)
  }

  async function execOnlinePurchaseListing(
    coordinator: SessionCoordinator,
    listingId: string,
    idemKey: string,
  ): Promise<M4ActionResult> {
    const slices = coordinator.getDetachedSlices()
    const cachedListing = deps.hudStore.m4Snapshot?.activeMarketListings.find(
      (entry) => entry.listingId === listingId,
    )
    const pre = precheckOnlinePurchaseListing(cachedListing, deps.hudStore.onlineUserId, slices.equipment)
    if (!pre.ok) return failOnlineMarket(pre.reason)

    const localSilver = Math.max(0, Math.trunc(slices.equipment?.silver ?? 0))
    const syncRes = await syncUnifiedWalletBeforeMutation(
      coordinator,
      localSilver,
      `${idemKey}_sync`,
      shouldAllowDownwardWalletSync(localSilver),
    )
    if (!syncRes.ok) return failOnlineMarket(syncRes.reason)
    if (
      cachedListing &&
      typeof syncRes.walletSilver === 'number' &&
      syncRes.walletSilver < cachedListing.totalPriceSilver
    ) {
      return failOnlineMarket('insufficient_silver')
    }

    const res = await consignmentService.purchaseListing({ listingId, idempotencyKey: idemKey })
    if (!res.ok) return failOnlineMarket(res.reason)
    const reconcileRes = coordinator.reconcileOnlineMarketDelivery(buildPurchasedReconcilePayload(res))
    if (!reconcileRes.ok) return failOnlineMarket(reconcileRes.reason)
    return finalizeOnlineMarketSuccess(coordinator, 'market.onlineToasts.purchased', res.walletSilver)
  }

  async function execOnlineClaimMail(
    coordinator: SessionCoordinator,
    mailId: string,
    idemKey: string,
  ): Promise<M4ActionResult> {
    const slices = coordinator.getDetachedSlices()
    const cachedMail = deps.hudStore.m4Snapshot?.professionEconomy.marketMail.find(
      (entry) => entry.mailId === mailId,
    )
    if (
      cachedMail &&
      cachedMail.kind !== 'sale_proceeds' &&
      Boolean(cachedMail.equipmentItem) &&
      !hasEquipmentBagCapacity(slices.equipment)
    ) {
      return failOnlineMarket('bag_full')
    }

    const localSilver = Math.max(0, Math.trunc(slices.equipment?.silver ?? 0))
    const syncRes = await syncUnifiedWalletBeforeMutation(
      coordinator,
      localSilver,
      `${idemKey}_sync`,
      shouldAllowDownwardWalletSync(localSilver),
    )
    if (!syncRes.ok) return failOnlineMarket(syncRes.reason)

    const res = await consignmentService.claimMarketMail({ mailId, idempotencyKey: idemKey })
    if (!res.ok) return failOnlineMarket(res.reason)
    const mailKind = res.kind ?? cachedMail?.kind
    const restoredItem = extractMailReturnItem(res.itemPayload, mailKind)
    const reconcileRes = coordinator.reconcileOnlineMarketDelivery({
      kind: 'credit_mail_silver',
      ...(mailKind ? { mailKind } : {}),
      ...restoredItem,
      silverDelta: res.creditedSilver ?? 0,
      ...(typeof res.walletSilver === 'number'
        ? { authoritativeWalletSilver: res.walletSilver }
        : {}),
    })
    if (!reconcileRes.ok) return failOnlineMarket(reconcileRes.reason)
    return finalizeOnlineMarketSuccess(coordinator, 'market.onlineToasts.mailClaimed', res.walletSilver)
  }

  async function execOnlineCancelListing(
    coordinator: SessionCoordinator,
    listingId: string,
    idemKey: string,
  ): Promise<M4ActionResult> {
    const cachedListing = deps.hudStore.m4Snapshot?.activeMarketListings.find(
      (entry) => entry.listingId === listingId,
    )
    if (
      cachedListing &&
      cachedListing.sellerId !== deps.hudStore.onlineUserId &&
      cachedListing.sellerId !== 'local_player'
    ) {
      return failOnlineMarket('not_listing_owner')
    }

    const localSilver = Math.max(0, Math.trunc(coordinator.getDetachedSlices().equipment?.silver ?? 0))
    const syncRes = await syncUnifiedWalletBeforeMutation(coordinator, localSilver, `${idemKey}_sync`)
    if (!syncRes.ok) return failOnlineMarket(syncRes.reason)

    const res = await consignmentService.cancelListing({ listingId, idempotencyKey: idemKey })
    if (!res.ok) return failOnlineMarket(res.reason)
    if (typeof res.walletSilver === 'number') {
      coordinator.reconcileOnlineMarketDelivery({
        kind: 'sync_wallet',
        authoritativeWalletSilver: res.walletSilver,
      })
    }
    return finalizeOnlineMarketSuccess(coordinator, 'market.onlineToasts.cancelled', res.walletSilver)
  }

  async function executeOnlineMarketCommand(
    coordinator: SessionCoordinator,
    cmd: M4ActionCommand,
  ): Promise<M4ActionResult> {
    if (onlineMarketBusy) {
      return failOnlineMarket('market_operation_in_flight')
    }
    onlineMarketBusy = true
    deps.hudStore.setOnlineMarketMeta(deps.hudStore.onlineWalletSilver, true)
    try {
      onlineOpSeq += 1
      const idemKey = `mkt_${Math.trunc(coordinator.timeAuthority.now())}_${onlineOpSeq}`
      if (cmd.kind === 'market_create_listing') return await execOnlineCreateListing(coordinator, cmd, idemKey)
      if (cmd.kind === 'market_buy_listing') return await execOnlinePurchaseListing(coordinator, cmd.listingId, idemKey)
      if (cmd.kind === 'market_claim_mail') return await execOnlineClaimMail(coordinator, cmd.mailId, idemKey)
      if (cmd.kind === 'market_cancel_listing') return await execOnlineCancelListing(coordinator, cmd.listingId, idemKey)
      return failOnlineMarket('blocked')
    } finally {
      onlineMarketBusy = false
      deps.hudStore.setOnlineMarketMeta(deps.hudStore.onlineWalletSilver, onlineRefreshInFlight)
    }
  }

  function precheckOnlineMarketSync(
    coordinator: SessionCoordinator,
    cmd: M4ActionCommand,
  ): string | null {
    if (onlineMarketBusy) return 'market_operation_in_flight'
    const listings = deps.hudStore.m4Snapshot?.activeMarketListings ?? []
    const slices = coordinator.getDetachedSlices()
    if (cmd.kind === 'market_create_listing') {
      const ownCount = listings.filter((l) => l.sellerId === deps.hudStore.onlineUserId).length
      const pre = precheckOnlineCreateListing(cmd, slices, ownCount)
      return pre.ok ? null : (pre.reason ?? 'blocked')
    }
    const wallet = deps.hudStore.onlineWalletSilver ?? Math.max(0, Math.trunc(slices.equipment?.silver ?? 0))
    return checkCachedBuyOrCancelErr(cmd, listings, deps.hudStore.onlineUserId, wallet)
  }

  function handleM4Action(cmd: M4ActionCommand): M4ActionResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    if (isMarketCommand(cmd)) {
      if (FIRST_SERVER_CONSIGNMENT_LOCKED) {
        const key = resolveM4ErrorKey('feature_not_open_yet')
        deps.hudStore.setM4StatusKey(key)
        pushMarketToast(key, 'warning')
        return { ok: false, reason: 'feature_not_open_yet' }
      }
      if (!isOnlineMarketAvailable()) {
        const key = resolveM4ErrorKey('guest_online_required')
        deps.hudStore.setM4StatusKey(key)
        pushMarketToast(key, 'warning')
        return { ok: false, reason: 'guest_online_required' }
      }
      const preErr = precheckOnlineMarketSync(coordinator, cmd)
      if (preErr) return failOnlineMarket(preErr)
      void executeOnlineMarketCommand(coordinator, cmd)
      return { ok: true }
    }

    const result = coordinator.performM4Action(cmd)
    if (!result.ok) {
      deps.hudStore.setM4StatusKey(resolveM4ErrorKey(result.reason))
      if (cmd.kind === 'market_claim_mail') pushMarketToast(resolveM4ErrorKey(result.reason), 'warning')
      syncM4Projection()
      return result
    }

    deps.hudStore.setM4StatusKey(null)
    const sfxId = resolveM4SuccessSfx(cmd)
    if (sfxId) playKyNgoUiSfx(sfxId, Boolean(deps.hudStore.audioMuted))
    coordinator.saveNowIfWritable()
    syncM4Projection()
    deps.onAfterMutation()
    return result
  }

  return {
    syncM4Projection,
    refreshOnlineMarket,
    prepareMarketForDrawer,
    openCommerceDrawer,
    handleM4Action,
    executeOnlineMarketCommand,
    isOnlineMarketBusy: () => onlineMarketBusy,
  }
}
