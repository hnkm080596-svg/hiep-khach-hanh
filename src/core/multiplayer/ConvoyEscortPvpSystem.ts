// Authoritative Manual Convoy Escort, PK Warmup Telegraph & Robbery (0.55 contraband + +100 satKhi),
// Level A Wanted Capture (100% contraband confiscation + fine + 300s prison debuff, 0 char delete),
// and online-only Sat Khi decay (-10 per 600s outside Safe Zones). Rule A13 pure.

import type { EquipmentSlice } from '../contracts/equipment'
import {
  CONVOY_ROBBERY_FRACTION,
  CONVOY_ROBBERY_SAT_KHI_PENALTY,
  NOVICE_CONVOY_ROAD_ZONE_ID,
  PK_WARMUP_TELEGRAPH_SEC,
  PRISON_DEBUFF_DURATION_MS,
  SAT_KHI_DECAY_INTERVAL_SEC,
  SAT_KHI_DECAY_STEP,
  activeManualConvoySchema,
  type ActiveManualConvoy,
  type MultiplayerSlice,
} from '../contracts/multiplayer'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { SectSlice } from '../contracts/sect'
import { creditSilver } from '../economy/SilverLedger'
import type { ZoneId } from '../foundation/ids'
import type { RealmId } from '../foundation/realm'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { changeSectKillingIntent } from '../sect/MartialSectSystem'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type {
  ConvoyDeliverOutcome,
  ConvoyRobberyOutcome,
  MultiplayerActionResult,
  WantedCaptureOutcome,
} from './MultiplayerShardPort'

export function isZoneConvoyPvpEnabled(zoneId: ZoneId, zone?: WorldZoneDef): boolean {
  if (!zone || zone.isSafeZone) return false
  if (zone.regionCategory !== 'convoy_road') return false
  return zoneId !== NOVICE_CONVOY_ROAD_ZONE_ID
}

function isSectVowBlockingConvoyPk(sect: SectSlice, registry: MartialSectRegistry): boolean {
  if (!sect.activeSectId) return false
  const mod = registry.get(sect.activeSectId)
  const gauge = mod?.ports.combatGaugeHook?.evaluateCombatGauge?.(
    sect.sectStateById[sect.activeSectId] ?? {},
    { satKhi: sect.satKhi, activePassiveWeight: 0 },
  )
  return gauge?.blocksConvoyPk === true
}

export function startManualConvoy(input: {
  readonly multiplayer: MultiplayerSlice
  readonly equipment: EquipmentSlice
  readonly routeZoneId: ZoneId
  readonly depositSilver: number
  readonly cargoValueSilver: number
  readonly nowMs: number
}): MultiplayerActionResult<ActiveManualConvoy> {
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  if (input.multiplayer.prisonDebuffUntilMs > safeNow) {
    return { ok: false, reason: 'prison_debuff_active' }
  }
  if (input.multiplayer.activeConvoy) {
    return { ok: false, reason: 'convoy_already_active' }
  }
  const deposit = Math.max(0, Math.round(input.depositSilver))
  const cargoValue = Math.max(1, Math.round(input.cargoValueSilver))
  if (input.equipment.silver < deposit) {
    return { ok: false, reason: 'insufficient_silver_for_deposit' }
  }
  input.equipment.silver -= deposit
  const convoy = activeManualConvoySchema.parse({
    convoyId: `convoy_${safeNow}_${input.routeZoneId}`,
    routeZoneId: input.routeZoneId,
    pvpEnabled: input.routeZoneId !== NOVICE_CONVOY_ROAD_ZONE_ID,
    depositSilver: deposit,
    cargoValueSilver: cargoValue,
    progress01: 0,
    pkTelegraphRemainingSec: 0,
    robbedFraction: 0,
  })
  input.multiplayer.activeConvoy = convoy
  return { ok: true, data: convoy }
}

export function deliverManualConvoy(input: {
  readonly multiplayer: MultiplayerSlice
  readonly equipment: EquipmentSlice
  readonly profession: ProfessionEconomySlice
  readonly realmId: RealmId
  readonly nowMs: number
}): ConvoyDeliverOutcome {
  const convoy = input.multiplayer.activeConvoy
  if (!convoy) {
    return {
      ok: false,
      reason: 'no_active_convoy',
      depositRefunded: 0,
      creditedRewardSilver: 0,
      cappedRemainder: 0,
    }
  }
  const remainingRatio = Math.max(0, 1 - convoy.robbedFraction)
  const depositRefunded = Math.round(convoy.depositSilver * remainingRatio)
  const rawCargoReward = Math.round(convoy.cargoValueSilver * remainingRatio)
  input.equipment.silver += depositRefunded
  const credit = creditSilver(
    input.equipment,
    input.profession.silverLedger,
    rawCargoReward,
    'convoy',
    input.realmId,
    input.nowMs,
  )
  input.multiplayer.activeConvoy = null
  return {
    ok: true,
    depositRefunded,
    creditedRewardSilver: credit.credited,
    cappedRemainder: credit.cappedRemainder,
  }
}

export function initiateConvoyPkTelegraph(input: {
  readonly multiplayer: MultiplayerSlice
  readonly sect: SectSlice
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
}): MultiplayerActionResult<{ readonly telegraphSec: number }> {
  if (input.zone.isSafeZone) {
    return { ok: false, reason: 'safe_zone_blocks_pk' }
  }
  if (input.zone.regionCategory !== 'convoy_road') {
    return { ok: false, reason: 'not_convoy_road_no_pvp' }
  }
  if (!isZoneConvoyPvpEnabled(input.zone.id, input.zone)) {
    return { ok: false, reason: 'novice_convoy_road_no_pvp' }
  }
  if (isSectVowBlockingConvoyPk(input.sect, input.sectRegistry)) {
    return { ok: false, reason: 'sect_vow_blocks_convoy_pk' }
  }
  if (input.multiplayer.activeConvoy) {
    input.multiplayer.activeConvoy.pkTelegraphRemainingSec = PK_WARMUP_TELEGRAPH_SEC
  }
  return { ok: true, data: { telegraphSec: PK_WARMUP_TELEGRAPH_SEC } }
}

export function triggerConvoyPkRobbery(input: {
  readonly multiplayer: MultiplayerSlice
  readonly sect: SectSlice
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
  readonly targetConvoyCargoSilver: number
  readonly elapsedTelegraphSec: number
  readonly robberyFraction?: number
}): ConvoyRobberyOutcome {
  if (input.zone.isSafeZone) {
    return {
      ok: false,
      reason: 'safe_zone_blocks_pk',
      stolenSilver: 0,
      satKhiAfter: input.sect.satKhi,
      wantedBountySilver: input.multiplayer.wantedBountySilver,
    }
  }
  const roadDenyReason =
    input.zone.regionCategory !== 'convoy_road'
      ? 'not_convoy_road_no_pvp'
      : !isZoneConvoyPvpEnabled(input.zone.id, input.zone)
        ? 'novice_convoy_road_no_pvp'
        : null
  if (roadDenyReason) {
    return {
      ok: false,
      reason: roadDenyReason,
      stolenSilver: 0,
      satKhiAfter: input.sect.satKhi,
      wantedBountySilver: input.multiplayer.wantedBountySilver,
    }
  }
  if (isSectVowBlockingConvoyPk(input.sect, input.sectRegistry)) {
    return {
      ok: false,
      reason: 'sect_vow_blocks_convoy_pk',
      stolenSilver: 0,
      satKhiAfter: input.sect.satKhi,
      wantedBountySilver: input.multiplayer.wantedBountySilver,
    }
  }
  if (input.elapsedTelegraphSec < PK_WARMUP_TELEGRAPH_SEC) {
    return {
      ok: false,
      reason: 'pk_warmup_telegraph_incomplete',
      stolenSilver: 0,
      satKhiAfter: input.sect.satKhi,
      wantedBountySilver: input.multiplayer.wantedBountySilver,
    }
  }

  const rawFraction = input.robberyFraction ?? CONVOY_ROBBERY_FRACTION
  const fraction = Math.max(0.5, Math.min(0.6, rawFraction))
  const safeCargo = Math.max(1, Math.round(input.targetConvoyCargoSilver))
  const stolenSilver = Math.max(1, Math.round(safeCargo * fraction))

  input.multiplayer.stolenContrabandSilver += stolenSilver
  input.multiplayer.wantedBountySilver += Math.round(stolenSilver * 1.2)
  const satKhiAfter = changeSectKillingIntent(
    input.sect,
    input.sectRegistry,
    CONVOY_ROBBERY_SAT_KHI_PENALTY,
  )
  if (input.multiplayer.activeConvoy) {
    input.multiplayer.activeConvoy.robbedFraction = Math.min(
      1,
      input.multiplayer.activeConvoy.robbedFraction + fraction,
    )
    input.multiplayer.activeConvoy.pkTelegraphRemainingSec = 0
  }

  return {
    ok: true,
    stolenSilver,
    satKhiAfter,
    wantedBountySilver: input.multiplayer.wantedBountySilver,
  }
}

export function settleWantedCaptureLevelA(input: {
  readonly multiplayer: MultiplayerSlice
  readonly equipment: EquipmentSlice
  readonly sect: SectSlice
  readonly sectRegistry: MartialSectRegistry
  readonly fineSilver?: number
  readonly nowMs: number
}): WantedCaptureOutcome {
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  const isWanted =
    input.sect.satKhi > 0 ||
    input.multiplayer.wantedBountySilver > 0 ||
    input.multiplayer.stolenContrabandSilver > 0
  if (!isWanted) {
    return {
      ok: false,
      reason: 'not_wanted',
      confiscatedContrabandSilver: 0,
      finePaidSilver: 0,
      prisonDebuffUntilMs: input.multiplayer.prisonDebuffUntilMs,
      satKhiAfter: input.sect.satKhi,
    }
  }

  const confiscatedContrabandSilver = input.multiplayer.stolenContrabandSilver
  input.multiplayer.stolenContrabandSilver = 0

  const requestedFine = Math.max(
    0,
    Math.round(input.fineSilver ?? input.multiplayer.wantedBountySilver),
  )
  const finePaidSilver = Math.min(input.equipment.silver, requestedFine)
  input.equipment.silver = Math.max(0, input.equipment.silver - finePaidSilver)
  input.multiplayer.wantedBountySilver = 0

  const prisonDebuffUntilMs = Math.max(
    input.multiplayer.prisonDebuffUntilMs,
    safeNow + PRISON_DEBUFF_DURATION_MS,
  )
  input.multiplayer.prisonDebuffUntilMs = prisonDebuffUntilMs
  input.multiplayer.satKhiDecayAccumSec = 0

  const satKhiAfter =
    input.sect.satKhi > 0
      ? changeSectKillingIntent(input.sect, input.sectRegistry, -input.sect.satKhi)
      : 0

  return {
    ok: true,
    confiscatedContrabandSilver,
    finePaidSilver,
    prisonDebuffUntilMs,
    satKhiAfter,
  }
}

export function tickOnlineSatKhiDecay(input: {
  readonly multiplayer: MultiplayerSlice
  readonly sect: SectSlice
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
  readonly dtSeconds: number
}): number {
  if (input.zone.isSafeZone || input.sect.satKhi <= 0) return 0
  const dt = Number.isFinite(input.dtSeconds) && input.dtSeconds > 0 ? input.dtSeconds : 0
  if (dt <= 0) return 0

  input.multiplayer.satKhiDecayAccumSec += dt
  let totalDecayed = 0
  while (
    input.multiplayer.satKhiDecayAccumSec >= SAT_KHI_DECAY_INTERVAL_SEC &&
    input.sect.satKhi > 0
  ) {
    input.multiplayer.satKhiDecayAccumSec -= SAT_KHI_DECAY_INTERVAL_SEC
    const step = Math.min(SAT_KHI_DECAY_STEP, input.sect.satKhi)
    changeSectKillingIntent(input.sect, input.sectRegistry, -step)
    totalDecayed += step
  }
  if (input.sect.satKhi <= 0) {
    input.multiplayer.satKhiDecayAccumSec = 0
  }
  return totalDecayed
}
