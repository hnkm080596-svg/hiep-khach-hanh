// Authoritative M4 Natal Weapon, 5-Element Wu Xing Profession, Shared Resource, and Consignment Market
// orchestration actions for SessionCoordinator. Zero concrete sectId branches (Rule A13).

import { getProfessionHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import type { EquipmentSlice } from '../contracts/equipment'
import {
  computeDailySilverCapFromLucCanSum,
  isLocalMaterialOverflow,
  type ConsignmentListing,
  type ProfessionEconomySlice,
  type ProfessionElement,
  type SharedResourceNodeDef,
} from '../contracts/professionEconomy'
import type { MingJiCandidateScore, MingJiCharacterId, NatalWeaponPath, NatalWeaponSlice, NatalWeaponType } from '../contracts/natalWeapon'
import type { ProgressionSlice } from '../contracts/progression'
import { FIRST_SERVER_CONSIGNMENT_LOCKED } from '../contracts/launchScope'
import type { PlayerSlice, SaveV1SlicesBundle } from '../contracts/saveSlices'
import { getUtcDayBucket, syncLedgerDayBucket } from '../economy/SilverLedger'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import { createInitialResourcePoolsState, spendResourcePool } from '../economy/ResourcePoolsV3'
import { unlockProfessionHeartMethod } from '../heart-method/HeartMethodSystem'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import type { GameKernel } from '../kernel/GameKernel'
import {
  computeMingJiCandidates,
  crystallizeMingJiInscription,
  recordMingJiProfessionTelemetry,
} from '../natal-weapon/MingJiSystem'
import {
  advanceNatalWeaponStage,
  createDefaultNatalWeaponSlice,
  selectNatalWeaponTypeOrPath,
  upgradeNatalWeaponGrade,
} from '../natal-weapon/NatalWeaponSystem'
import { LocalSharedResourceWorld } from '../profession/SharedResourceWorld'
import {
  claimMatureProfessionJob,
  consumeProfessionItem,
  createDefaultProfessionEconomySlice,
  executeManualProfessionCraft,
  getEquippedProfessionElement,
  startTimedProfessionJob,
  stepProfessionJobs,
} from '../profession/WuXingProfessionSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'

export type M4ActionCommand =
  | { readonly kind: 'natal_select'; readonly weaponType?: NatalWeaponType; readonly selectedPath?: NatalWeaponPath }
  | { readonly kind: 'natal_advance_stage' }
  | { readonly kind: 'natal_upgrade_grade' }
  | { readonly kind: 'natal_crystallize_mingji'; readonly characterId: MingJiCharacterId }
  | {
      readonly kind: 'profession_start_job'
      readonly recipeId: string
      readonly quantity?: number
      readonly jobId: string
    }
  | { readonly kind: 'profession_claim_job'; readonly jobId: string }
  | {
      readonly kind: 'profession_manual_craft'
      readonly recipeId: string
      readonly minigameScore01: number
      readonly instanceIdPrefix?: string
    }
  | { readonly kind: 'profession_consume'; readonly consumableId: string }
  | { readonly kind: 'profession_learn_method'; readonly methodId: string }
  | { readonly kind: 'world_harvest_node'; readonly nodeId: string }
  | {
      readonly kind: 'market_create_listing'
      readonly listingId: string
      readonly itemKind: 'material' | 'equipment'
      readonly materialId?: string
      readonly quantity?: number
      readonly equipmentInstanceId?: string
      readonly unitPriceSilver: number
      readonly sellerId?: string
    }
  | { readonly kind: 'market_buy_listing'; readonly listingId: string; readonly buyerId?: string }
  | { readonly kind: 'market_cancel_listing'; readonly listingId: string; readonly sellerId?: string }
  | { readonly kind: 'market_claim_mail'; readonly mailId: string }

export interface M4UiSnapshot {
  readonly natalWeapon: NatalWeaponSlice
  readonly mingJiCandidates: readonly MingJiCandidateScore[]
  readonly professionEconomy: ProfessionEconomySlice
  readonly activeProfessionElement: ProfessionElement | null
  readonly silverDailyUsed: number
  readonly silverDailyCap: number
  readonly maxConsignmentSlots: number
  readonly zoneResourceNodes: readonly SharedResourceNodeDef[]
  readonly activeMarketListings: readonly ConsignmentListing[]
}

export interface M4ActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly details?: Record<string, unknown>
}

const DEFAULT_LOCAL_MARKET = new LocalConsignmentMarket()
const DEFAULT_RESOURCE_WORLD = new LocalSharedResourceWorld()

export function ensureM4SlicesPresent(
  slices: SaveV1SlicesBundle,
  nowMs = 0,
): { readonly natalWeapon: NatalWeaponSlice; readonly professionEconomy: ProfessionEconomySlice } {
  if (!slices.natalWeapon) slices.natalWeapon = createDefaultNatalWeaponSlice()
  if (!slices.professionEconomy) slices.professionEconomy = createDefaultProfessionEconomySlice(nowMs)
  return { natalWeapon: slices.natalWeapon, professionEconomy: slices.professionEconomy }
}

export function execSettleOfflineM4Jobs(slices: SaveV1SlicesBundle, nowMs: number): void {
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  syncLedgerDayBucket(professionEconomy.silverLedger, nowMs)
  stepProfessionJobs(professionEconomy, nowMs)
  DEFAULT_LOCAL_MARKET.expireListings(professionEconomy, nowMs)
}

export function execStepM4Runtime(slices: SaveV1SlicesBundle, nowMs: number): void {
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  stepProfessionJobs(professionEconomy, nowMs)
  DEFAULT_LOCAL_MARKET.expireListings(professionEconomy, nowMs)
}

export function execRecordSectDutyTelemetry(slices: SaveV1SlicesBundle): void {
  const { natalWeapon } = ensureM4SlicesPresent(slices)
  recordMingJiProfessionTelemetry(natalWeapon, { sectDuties: 1 })
}

export function execGetM4Snapshot(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  nowMs: number,
  kernel?: GameKernel,
): M4UiSnapshot {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  syncLedgerDayBucket(professionEconomy.silverLedger, nowMs)
  const lucCanSum = resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum

  const activeMarketListings = DEFAULT_LOCAL_MARKET.listActiveListings(professionEconomy, nowMs)
  const maxConsignmentSlots = DEFAULT_LOCAL_MARKET.getMaxSlots(
    professionEconomy,
    sect,
    sectRegistry,
    slices.player.jianghu?.reputation ?? 0,
  )
  const silverDailyUsed =
    professionEconomy.silverLedger.utcDayBucket === getUtcDayBucket(nowMs)
      ? professionEconomy.silverLedger.dailyGeneralEarned
      : 0

  return structuredClone({
    natalWeapon,
    mingJiCandidates: computeMingJiCandidates(natalWeapon.telemetry),
    professionEconomy,
    activeProfessionElement: getEquippedProfessionElement(progression),
    silverDailyUsed,
    silverDailyCap: computeDailySilverCapFromLucCanSum(lucCanSum),
    maxConsignmentSlots,
    zoneResourceNodes: DEFAULT_RESOURCE_WORLD.listZoneNodes(slices.world.currentZoneId),
    activeMarketListings,
  })
}

function execNatalWeaponAction(
  cmd: Extract<
    M4ActionCommand,
    { readonly kind: 'natal_select' | 'natal_advance_stage' | 'natal_upgrade_grade' | 'natal_crystallize_mingji' }
  >,
  natalWeapon: NatalWeaponSlice,
  player: PlayerSlice,
  equipment: EquipmentSlice,
  nowMs: number,
): M4ActionResult {
  if (cmd.kind === 'natal_select') {
    selectNatalWeaponTypeOrPath(natalWeapon, { weaponType: cmd.weaponType, selectedPath: cmd.selectedPath })
    return { ok: true }
  }
  if (cmd.kind === 'natal_advance_stage') {
    const res = advanceNatalWeaponStage(natalWeapon, player.realmId, equipment)
    return { ok: res.ok, reason: res.reason, details: { stage: res.stage } }
  }
  if (cmd.kind === 'natal_upgrade_grade') {
    const res = upgradeNatalWeaponGrade(natalWeapon, equipment)
    return { ok: res.ok, reason: res.reason, details: { grade: res.grade } }
  }
  const res = crystallizeMingJiInscription(natalWeapon, cmd.characterId, nowMs)
  return { ok: res.ok, reason: res.reason, details: { inscribedCharacterId: res.inscribedCharacterId } }
}

function execProfessionOrWorldAction(
  cmd: Extract<
    M4ActionCommand,
    {
      readonly kind:
        | 'profession_start_job'
        | 'profession_claim_job'
        | 'profession_manual_craft'
        | 'profession_consume'
        | 'profession_learn_method'
        | 'world_harvest_node'
    }
  >,
  slices: SaveV1SlicesBundle,
  progression: ProgressionSlice,
  equipment: EquipmentSlice,
  natalWeapon: NatalWeaponSlice,
  professionEconomy: ProfessionEconomySlice,
  sectRegistry: MartialSectRegistry,
  nowMs: number,
  rng?: () => number,
  kernel?: GameKernel,
): M4ActionResult {
  const spendActivityEnergy = (amount: number): boolean => {
    if (kernel?.hasModule(RESOURCE_POOLS_MODULE_ID)) return kernel.dispatchCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'spend_pool', payload: { poolKey: 'activityEnergy', amount } }).ok
    slices.resourcePools ??= createInitialResourcePoolsState(nowMs)
    return spendResourcePool(slices.resourcePools, 'activityEnergy', amount).ok
  }
  const sect = ensureSectSlicePresent(slices)
  if (cmd.kind === 'profession_learn_method') {
    const method = getProfessionHeartMethodById(cmd.methodId)
    if (!method || method.rarity !== 'common') return { ok: false, reason: 'invalid_profession_method' }
    const res = unlockProfessionHeartMethod({ progressionSlice: progression, professionMethod: method })
    return { ok: res.ok, reason: res.reason, details: { methodId: method.id, element: method.element } }
  }
  if (cmd.kind === 'profession_start_job') {
    const res = startTimedProfessionJob({
      recipeId: cmd.recipeId,
      quantity: cmd.quantity,
      jobId: cmd.jobId,
      spendActivityEnergy,
      nowMs,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      sectSlice: sect,
      sectRegistry,
    })
    return { ok: res.ok, reason: res.reason, details: res.job ? { job: structuredClone(res.job) } : undefined }
  }
  if (cmd.kind === 'profession_claim_job') {
    const res = claimMatureProfessionJob({
      jobId: cmd.jobId,
      nowMs,
      playerSlice: slices.player,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      natalWeaponSlice: natalWeapon,
      selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
    })
    return { ok: res.ok, reason: res.reason, details: { silverCredited: res.silverCredited ?? 0 } }
  }
  if (cmd.kind === 'profession_manual_craft') {
    const res = executeManualProfessionCraft({
      recipeId: cmd.recipeId,
      minigameScore01: cmd.minigameScore01,
      spendActivityEnergy,
      instanceIdPrefix: cmd.instanceIdPrefix ?? `manual_${nowMs}`,
      nowMs,
      playerSlice: slices.player,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      natalWeaponSlice: natalWeapon,
      selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
      craftQualityBonus: 0,
    })
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'profession_consume') {
    const res = consumeProfessionItem({
      consumableId: cmd.consumableId,
      nowMs,
      playerSlice: slices.player,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      sectSlice: sect,
      sectRegistry,
      wineDurationBonus: 0,
    })
    return { ok: res.ok, reason: res.reason }
  }
  // World node gathering grants real v3.2 herbs/crops/ores + rare Precious Minerals with 0 legacy Wu Xing EXP.
  const prevExpByElement = { ...professionEconomy.professionExpByElement }
  const res = DEFAULT_RESOURCE_WORLD.harvestNode({
    nodeId: cmd.nodeId,
    nowMs,
    worldSlice: slices.world,
    progressionSlice: progression,
    equipmentSlice: equipment,
    economySlice: professionEconomy,
    spendActivityEnergy,
    ...(rng ? { rng } : {}),
  })
  professionEconomy.professionExpByElement = prevExpByElement
  return {
    ok: res.ok,
    reason: res.reason,
    details: { rewards: res.rewards, hoatLucSpent: res.hoatLucSpent },
  }
}

function execMarketAction(
  cmd: Extract<
    M4ActionCommand,
    {
      readonly kind:
        | 'market_create_listing'
        | 'market_buy_listing'
        | 'market_cancel_listing'
        | 'market_claim_mail'
    }
  >,
  slices: SaveV1SlicesBundle,
  equipment: EquipmentSlice,
  professionEconomy: ProfessionEconomySlice,
  sectRegistry: MartialSectRegistry,
  nowMs: number,
  kernel?: GameKernel,
): M4ActionResult {
  const pending = cmd.kind === 'market_claim_mail'
    ? professionEconomy.marketMail.find((mail) => mail.mailId === cmd.mailId && !mail.claimed)
    : undefined
  if (FIRST_SERVER_CONSIGNMENT_LOCKED && !(pending && isLocalMaterialOverflow(pending))) {
    return { ok: false, reason: 'feature_not_open_yet' }
  }
  const sect = ensureSectSlicePresent(slices)
  if (cmd.kind === 'market_create_listing') {
    const res = DEFAULT_LOCAL_MARKET.createListing({
      listingId: cmd.listingId,
      sellerId: cmd.sellerId ?? 'local_player',
      itemKind: cmd.itemKind,
      materialId: cmd.materialId,
      quantity: cmd.quantity,
      equipmentInstanceId: cmd.equipmentInstanceId,
      unitPriceSilver: cmd.unitPriceSilver,
      nowMs,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      sectSlice: sect,
      sectRegistry,
      reputation: slices.player.jianghu?.reputation ?? 0,
      originId: slices.player.originId,
    })
    return { ok: res.ok, reason: res.reason, details: res.listing ? { listing: structuredClone(res.listing) } : undefined }
  }
  if (cmd.kind === 'market_buy_listing') {
    const res = DEFAULT_LOCAL_MARKET.buyListing({
      listingId: cmd.listingId,
      buyerId: cmd.buyerId ?? 'local_player',
      nowMs,
      buyerEquipmentSlice: equipment,
      economySlice: professionEconomy,
    })
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'market_cancel_listing') {
    const res = DEFAULT_LOCAL_MARKET.cancelListing({
      listingId: cmd.listingId,
      sellerId: cmd.sellerId ?? 'local_player',
      nowMs,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
    })
    return { ok: res.ok, reason: res.reason }
  }
  const res = DEFAULT_LOCAL_MARKET.claimMail({
    mailId: cmd.mailId,
    claimerId: 'local_player',
    nowMs,
    selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
    equipmentSlice: equipment,
    economySlice: professionEconomy,
  })
  return { ok: res.ok, reason: res.reason, details: { creditedSilver: res.creditedSilver ?? 0 } }
}

export function execPerformM4Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly cmd: M4ActionCommand
  readonly sectRegistry: MartialSectRegistry
  readonly nowMs: number
  readonly kernel?: GameKernel
  readonly rng?: () => number
}): M4ActionResult {
  const { slices, cmd, sectRegistry, nowMs, rng } = input
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(slices, nowMs)

  const beforeSilver = equipment.silver
  const res =
    cmd.kind === 'natal_select' ||
    cmd.kind === 'natal_advance_stage' ||
    cmd.kind === 'natal_upgrade_grade' ||
    cmd.kind === 'natal_crystallize_mingji'
      ? execNatalWeaponAction(cmd, natalWeapon, slices.player, equipment, nowMs)
      : cmd.kind === 'profession_start_job' ||
          cmd.kind === 'profession_claim_job' ||
          cmd.kind === 'profession_manual_craft' ||
          cmd.kind === 'profession_consume' ||
          cmd.kind === 'profession_learn_method' ||
          cmd.kind === 'world_harvest_node'
        ? execProfessionOrWorldAction(
            cmd,
            slices,
            progression,
            equipment,
            natalWeapon,
            professionEconomy,
            sectRegistry,
            nowMs,
            rng,
            input.kernel,
          )
        : execMarketAction(cmd, slices, equipment, professionEconomy, sectRegistry, nowMs, input.kernel)
  if (input.kernel && equipment.silver !== beforeSilver) {
    syncEquipmentSilverToKernel(input.kernel, slices)
  }
  return res
}
