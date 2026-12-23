// Authoritative 3D PvE Ho Tieu Escort Runtime along Quan Dao highways (Gia Hung & Lac Duong).
// Spends Hoat Luc (activityEnergy) + 25% Silver deposit, enforces 5/day cap, defends a 3D escort cart
// across 2-3 Son Tac ambush waves, and settles lawful Silver (0 Silver + deposit forfeited on cart break).

import { buildV3EnemyResolvedStats } from '../combat/EnemyStatsV3'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import { spendResourcePool, type ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { asCombatEntityId, type ZoneId } from '../foundation/ids'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

export const CONVOY_ESCORT_ROUTE_IDS = ['convoy_tier_normal', 'convoy_tier_precious', 'convoy_tier_secret_ledger'] as const
export const CONVOY_DAILY_CAP = 5
export const CONVOY_COMPLETION_ACTIVITY_ENERGY_COST = 25
const CONVOY_DEPOSIT_RATE = 0
export type ConvoyEscortRouteId = (typeof CONVOY_ESCORT_ROUTE_IDS)[number]
export type ConvoyEscortTier = 'normal' | 'precious' | 'secret_ledger'
export type ConvoyEscortStatus = 'idle' | 'in_progress' | 'completed' | 'cart_broken' | 'abandoned'

export interface ConvoyWaypoint {
  readonly x: number
  readonly y: number
}

export interface ConvoyEscortRouteDef {
  readonly routeId: ConvoyEscortRouteId
  readonly tier: ConvoyEscortTier
  readonly nameKey: string
  readonly descriptionKey: string
  readonly originZoneId: ZoneId
  readonly roadZoneId: ZoneId
  readonly destinationZoneId: ZoneId
  readonly minRealmId: RealmId
  readonly activityEnergyCost: number
  readonly baseSilverPayout: number
  readonly cartMaxHp: number
  readonly cartSpeedPxPerSec: number
  readonly ambushTriggers01: readonly number[]
  readonly banditsPerAmbush: number
  readonly waypoints: readonly ConvoyWaypoint[]
}

const ROAD_SO_CAP_WAYPOINTS: readonly ConvoyWaypoint[] = [
  { x: 644, y: 1083 }, { x: 1840, y: 1083 }, { x: 3036, y: 1083 }, { x: 4209, y: 1083 },
]

const ROAD_HIEM_DIA_WAYPOINTS: readonly ConvoyWaypoint[] = [
  { x: 164, y: 1613 }, { x: 1308, y: 1671 }, { x: 2569, y: 1480 }, { x: 3650, y: 1460 }, { x: 4670, y: 1454 },
]

export const CONVOY_ESCORT_ROUTES: readonly ConvoyEscortRouteDef[] = [
  {
    routeId: 'convoy_tier_normal', tier: 'normal',
    nameKey: 'convoy.routes.normal.name', descriptionKey: 'convoy.routes.normal.desc',
    originZoneId: 'town_gia_hung', roadZoneId: 'road_so_cap_giang_nam', destinationZoneId: 'town_lac_duong',
    minRealmId: 'postnatal', activityEnergyCost: CONVOY_COMPLETION_ACTIVITY_ENERGY_COST, baseSilverPayout: 180, cartMaxHp: 1200,
    cartSpeedPxPerSec: 88, ambushTriggers01: [0.35, 0.72], banditsPerAmbush: 2, waypoints: ROAD_SO_CAP_WAYPOINTS,
  },
  {
    routeId: 'convoy_tier_precious', tier: 'precious',
    nameKey: 'convoy.routes.precious.name', descriptionKey: 'convoy.routes.precious.desc',
    originZoneId: 'town_gia_hung', roadZoneId: 'road_so_cap_giang_nam', destinationZoneId: 'town_lac_duong',
    minRealmId: 'innate', activityEnergyCost: CONVOY_COMPLETION_ACTIVITY_ENERGY_COST, baseSilverPayout: 360, cartMaxHp: 1800,
    cartSpeedPxPerSec: 80, ambushTriggers01: [0.25, 0.55, 0.82], banditsPerAmbush: 3, waypoints: ROAD_SO_CAP_WAYPOINTS,
  },
  {
    routeId: 'convoy_tier_secret_ledger', tier: 'secret_ledger',
    nameKey: 'convoy.routes.secret_ledger.name', descriptionKey: 'convoy.routes.secret_ledger.desc',
    originZoneId: 'town_lac_duong', roadZoneId: 'road_hiem_dia_tay_nam', destinationZoneId: 'town_hac_thuy',
    minRealmId: 'grandmaster', activityEnergyCost: CONVOY_COMPLETION_ACTIVITY_ENERGY_COST, baseSilverPayout: 620, cartMaxHp: 2600,
    cartSpeedPxPerSec: 74, ambushTriggers01: [0.24, 0.54, 0.8], banditsPerAmbush: 3, waypoints: ROAD_HIEM_DIA_WAYPOINTS,
  },
]

const CONVOY_ESCORT_ROUTES_BY_ID: ReadonlyMap<ConvoyEscortRouteId, ConvoyEscortRouteDef> = new Map(
  CONVOY_ESCORT_ROUTES.map((r) => [r.routeId, r]),
)

export interface ConvoyBanditUnit {
  readonly id: string; readonly waveIndex: number; readonly nameKey: string
  readonly spritePackId: string; readonly position: ConvoyWaypoint; readonly entity: CombatEntity
}

export interface ConvoyBanditSnapshot {
  readonly id: string; readonly waveIndex: number; readonly nameKey: string
  readonly spritePackId: string; readonly hp: number; readonly maxHp: number
  readonly alive: boolean; readonly x: number; readonly y: number
}

export interface ConvoyEscortSnapshot {
  readonly status: ConvoyEscortStatus
  readonly routeId: ConvoyEscortRouteId | null
  readonly routeNameKey: string | null
  readonly tier: ConvoyEscortTier | null
  readonly originZoneId: ZoneId | null
  readonly roadZoneId: ZoneId | null
  readonly destinationZoneId: ZoneId | null
  readonly cartHp: number
  readonly cartMaxHp: number
  readonly cartHpRatio: number
  readonly progress01: number
  readonly cartPosition: ConvoyWaypoint
  readonly waypoints: readonly ConvoyWaypoint[]
  readonly triggeredAmbushCount: number
  readonly totalAmbushWaves: number
  readonly ambushActive: boolean
  readonly livingBanditCount: number
  readonly bandits: readonly ConvoyBanditSnapshot[]
  readonly activityEnergySpent: number
  readonly silverPayout: number
  readonly depositSilver: number
  readonly depositReturned: number
  readonly depositLost: number
  readonly startedAtMs: number
  readonly endedAtMs: number | null
}

export interface StartConvoyEscortInput {
  readonly routeId: ConvoyEscortRouteId
  readonly playerRealmId: RealmId
  readonly nowMs?: number
  readonly dailyConvoyCount?: number
  readonly availableSilver?: number
  readonly availableActivityEnergy?: number
  readonly silverPayoutBonusPct?: number
  readonly resourcePools?: ResourcePoolsV3State
  readonly spendActivityEnergy?: (amount: number) => boolean
  readonly spendDepositSilver?: (depositSilver: number) => boolean
}

function computePolylineLength(points: readonly ConvoyWaypoint[]): number {
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y)
  }
  return Math.max(1, total)
}

function samplePolyline(points: readonly ConvoyWaypoint[], progress01: number): ConvoyWaypoint {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1 || progress01 <= 0) return { ...points[0]! }
  if (progress01 >= 1) return { ...points[points.length - 1]! }
  const targetDist = computePolylineLength(points) * progress01
  let walked = 0
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!
    const b = points[i]!
    const segLen = Math.hypot(b.x - a.x, b.y - a.y)
    if (walked + segLen >= targetDist && segLen > 0) {
      const t = (targetDist - walked) / segLen
      return { x: Math.round(a.x + (b.x - a.x) * t), y: Math.round(a.y + (b.y - a.y) * t) }
    }
    walked += segLen
  }
  return { ...points[points.length - 1]! }
}

function buildAmbushBandit(route: ConvoyEscortRouteDef, waveIndex: number, idx: number, center: ConvoyWaypoint): ConvoyBanditUnit {
  const tierIdx = getRealmTierIndex(route.minRealmId)
  const stats = buildV3EnemyResolvedStats({
    realmId: route.minRealmId,
    tier: idx === 0 ? 'elite' : 'normal',
    zoneTierIndex: tierIdx,
    zoneId: route.roadZoneId,
    element: 'metal',
    archetypeRole: idx === 0 ? 'elite_champion' : 'melee_bruiser',
    maxHpBonus: waveIndex * 60,
  }).stats
  const angle = (idx / Math.max(1, route.banditsPerAmbush)) * Math.PI * 2 + 0.4
  const id = `${route.routeId}_ambush_w${waveIndex + 1}_b${idx + 1}`
  return {
    id, waveIndex,
    nameKey: idx === 0 ? 'enemies.son_tac_bc003.eliteName' : 'enemies.son_tac_bc003.name',
    spritePackId: 'mob_son_tac_bc003',
    position: { x: Math.round(center.x + Math.cos(angle) * 95), y: Math.round(center.y + Math.sin(angle) * 65) },
    entity: {
      id: asCombatEntityId(id), templateId: 'son_tac_bc003', name: id, type: 'enemy',
      baseStats: stats, stats, currentHp: stats.maxHp, maxHp: stats.maxHp, currentMp: stats.maxMp, maxMp: stats.maxMp,
      currentWard: 0, currentEarthArmor: 0, maxEarthArmor: stats.maxEarthArmor,
      secondsSinceLastHitLanded: 99, realmIndex: tierIdx, zoneTierIndex: tierIdx, alive: true, isElite: idx === 0,
    },
  }
}

export function computeEscortDepositSilver(baseSilverPayout: number): number {
  const safeBase = Math.max(1, Math.round(baseSilverPayout))
  return Math.max(0, Math.round(safeBase * CONVOY_DEPOSIT_RATE))
}

export function computeEscortSilverPayout(
  baseSilverPayout: number,
  cartHp: number,
  cartMaxHp: number,
  bonusPct = 0,
): number {
  const safeBase = Math.max(1, Math.round(baseSilverPayout))
  if (cartHp <= 0 || cartMaxHp <= 0) return 0
  const hpRatio = Math.max(0, Math.min(1, cartHp / cartMaxHp))
  const safeBonusMult = 1 + (Number.isFinite(bonusPct) && bonusPct > 0 ? bonusPct : 0)
  return Math.max(1, Math.round(safeBase * (0.3 + 0.7 * hpRatio) * safeBonusMult))
}

export class ConvoyEscortRuntime {
  private status: ConvoyEscortStatus = 'idle'
  private route: ConvoyEscortRouteDef | null = null
  private cartHp = 0
  private cartMaxHp = 0
  private progress01 = 0
  private cartPosition: ConvoyWaypoint = { x: 0, y: 0 }
  private pathLengthPx = 1
  private triggeredAmbushCount = 0
  private bandits: ConvoyBanditUnit[] = []
  private activityEnergySpent = 0
  private silverPayout = 0
  private silverPayoutBonusPct = 0
  private depositSilver = 0
  private depositDebited = false
  private depositReturned = 0
  private depositLost = 0
  private startedAtMs = 0
  private endedAtMs: number | null = null
  private pendingEnergyPool: ResourcePoolsV3State | undefined
  private pendingSpendEnergyFn: ((amount: number) => boolean) | undefined

  constructor(private readonly vitals: EntityVitalsSystem = new EntityVitalsSystem()) {}

  startEscort(input: StartConvoyEscortInput): { readonly ok: boolean; readonly reason?: string } {
    if (this.status === 'in_progress') return { ok: false, reason: 'escort_already_active' }
    const route = CONVOY_ESCORT_ROUTES_BY_ID.get(input.routeId)
    if (!route) return { ok: false, reason: 'unknown_route' }
    if (input.dailyConvoyCount !== undefined && input.dailyConvoyCount >= CONVOY_DAILY_CAP) {
      return { ok: false, reason: 'daily_convoy_cap_reached' }
    }
    if (input.availableActivityEnergy !== undefined && input.availableActivityEnergy + 1e-6 < route.activityEnergyCost) {
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
    if (input.resourcePools && input.resourcePools.activityEnergy + 1e-6 < route.activityEnergyCost) {
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
    const deposit = computeEscortDepositSilver(route.baseSilverPayout)
    if (deposit > 0 && input.availableSilver !== undefined && input.availableSilver < deposit) {
      return { ok: false, reason: 'insufficient_silver' }
    }
    let debitedDeposit = false
    if (deposit > 0 && input.spendDepositSilver) {
      if (!input.spendDepositSilver(deposit)) return { ok: false, reason: 'insufficient_silver' }
      debitedDeposit = true
    }
    this.route = route
    this.status = 'in_progress'
    this.cartMaxHp = route.cartMaxHp
    this.cartHp = route.cartMaxHp
    this.progress01 = 0
    this.pathLengthPx = computePolylineLength(route.waypoints)
    this.cartPosition = samplePolyline(route.waypoints, 0)
    this.triggeredAmbushCount = 0
    this.bandits = []
    // Ruling R11-A: Hoat Luc (25) is debited strictly upon escort completion, 0 lost on break/abandon.
    this.activityEnergySpent = 0
    this.pendingEnergyPool = input.resourcePools
    this.pendingSpendEnergyFn = input.spendActivityEnergy
    this.silverPayout = 0
    this.silverPayoutBonusPct =
      typeof input.silverPayoutBonusPct === 'number' && Number.isFinite(input.silverPayoutBonusPct) && input.silverPayoutBonusPct > 0
        ? input.silverPayoutBonusPct
        : 0
    this.depositSilver = deposit
    this.depositDebited = debitedDeposit
    this.depositReturned = 0
    this.depositLost = 0
    this.startedAtMs = Math.max(0, Math.trunc(input.nowMs ?? 0))
    this.endedAtMs = null
    return { ok: true }
  }

  getActiveBanditEntities(): readonly CombatEntity[] {
    return this.bandits.map((b) => b.entity)
  }

  getActiveBanditUnits(): readonly ConvoyBanditUnit[] {
    return this.bandits
  }

  tick(dtSeconds: number, nowMs = 0): { readonly ambushSpawned: boolean; readonly status: ConvoyEscortStatus } {
    if (this.status !== 'in_progress' || !this.route) return { ambushSpawned: false, status: this.status }
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0
    if (dt <= 0 || this.bandits.some((b) => b.entity.alive)) return { ambushSpawned: false, status: this.status }

    const step01 = (this.route.cartSpeedPxPerSec * dt) / this.pathLengthPx
    const nextTrigger = this.route.ambushTriggers01[this.triggeredAmbushCount]
    const nextProgress = Math.min(1, this.progress01 + step01)

    if (nextTrigger !== undefined && nextProgress >= nextTrigger) {
      this.progress01 = nextTrigger
      this.cartPosition = samplePolyline(this.route.waypoints, nextTrigger)
      const waveIdx = this.triggeredAmbushCount
      this.triggeredAmbushCount += 1
      this.bandits = Array.from({ length: this.route.banditsPerAmbush }, (_, idx) =>
        buildAmbushBandit(this.route!, waveIdx, idx, this.cartPosition),
      )
      return { ambushSpawned: true, status: this.status }
    }

    this.progress01 = nextProgress
    this.cartPosition = samplePolyline(this.route.waypoints, nextProgress)
    if (this.progress01 >= 1) {
      const energyCost = this.route.activityEnergyCost
      let paidEnergy = true
      if (this.pendingSpendEnergyFn) {
        paidEnergy = this.pendingSpendEnergyFn(energyCost)
      } else if (this.pendingEnergyPool) {
        paidEnergy = spendResourcePool(this.pendingEnergyPool, 'activityEnergy', energyCost).ok
      }
      this.pendingSpendEnergyFn = undefined
      this.pendingEnergyPool = undefined
      this.status = 'completed'
      this.activityEnergySpent = paidEnergy ? energyCost : 0
      this.silverPayout = paidEnergy
        ? computeEscortSilverPayout(
            this.route.baseSilverPayout,
            this.cartHp,
            this.cartMaxHp,
            this.silverPayoutBonusPct,
          )
        : 0
      this.depositReturned = this.depositDebited ? this.depositSilver : 0
      this.depositLost = 0
      this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    }
    return { ambushSpawned: false, status: this.status }
  }

  applyPlayerDamageToBandit(banditId: string, rawDamage: number, sourceId = 'player'): {
    readonly ok: boolean; readonly hpDamage: number; readonly ambushCleared: boolean
  } {
    if (this.status !== 'in_progress') return { ok: false, hpDamage: 0, ambushCleared: false }
    const safeDmg = Number.isFinite(rawDamage) ? Math.max(0, rawDamage) : 0
    if (safeDmg <= 0) return { ok: false, hpDamage: 0, ambushCleared: false }
    const target = this.bandits.find((b) => b.id === banditId && b.entity.alive)
    if (!target) return { ok: false, hpDamage: 0, ambushCleared: false }
    const hpDamage = this.vitals.applyDirectDamage(target.entity, safeDmg, 'damage', sourceId)
    return { ok: true, hpDamage, ambushCleared: !this.bandits.some((b) => b.entity.alive) }
  }

  applyBanditDamageToCart(rawDamage: number, nowMs = 0): {
    readonly ok: boolean; readonly cartHpRemaining: number; readonly status: ConvoyEscortStatus
    readonly silverPayout: number; readonly depositLost: number
  } {
    if (this.status !== 'in_progress' || !this.route) {
      return { ok: false, cartHpRemaining: this.cartHp, status: this.status, silverPayout: this.silverPayout, depositLost: 0 }
    }
    const safeDmg = Number.isFinite(rawDamage) ? Math.max(0, Math.round(rawDamage)) : 0
    this.cartHp = Math.max(0, this.cartHp - safeDmg)
    if (this.cartHp <= 0) {
      this.status = 'cart_broken'
      this.pendingSpendEnergyFn = undefined
      this.pendingEnergyPool = undefined
      this.silverPayout = 0
      this.depositReturned = 0
      this.depositLost = 0
      this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    }
    return { ok: true, cartHpRemaining: this.cartHp, status: this.status, silverPayout: this.silverPayout, depositLost: this.depositLost }
  }

  abandonEscort(nowMs = 0): { readonly ok: boolean; readonly depositLost: number } {
    if (this.status !== 'in_progress') return { ok: false, depositLost: 0 }
    this.status = 'abandoned'
    this.pendingSpendEnergyFn = undefined
    this.pendingEnergyPool = undefined
    this.silverPayout = 0
    this.depositReturned = 0
    this.depositLost = 0
    this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    return { ok: true, depositLost: 0 }
  }

  getSnapshot(): ConvoyEscortSnapshot {
    const r = this.route
    const livingBandits = this.bandits.filter((b) => b.entity.alive)
    return {
      status: this.status,
      routeId: r?.routeId ?? null,
      routeNameKey: r?.nameKey ?? null,
      tier: r?.tier ?? null,
      originZoneId: r?.originZoneId ?? null,
      roadZoneId: r?.roadZoneId ?? null,
      destinationZoneId: r?.destinationZoneId ?? null,
      cartHp: this.cartHp,
      cartMaxHp: this.cartMaxHp,
      cartHpRatio: this.cartMaxHp > 0 ? Math.max(0, Math.min(1, this.cartHp / this.cartMaxHp)) : 0,
      progress01: this.progress01,
      cartPosition: { ...this.cartPosition },
      waypoints: r ? r.waypoints.map((w) => ({ ...w })) : [],
      triggeredAmbushCount: this.triggeredAmbushCount,
      totalAmbushWaves: r?.ambushTriggers01.length ?? 0,
      ambushActive: this.status === 'in_progress' && livingBandits.length > 0,
      livingBanditCount: livingBandits.length,
      bandits: this.bandits.map((b) => ({
        id: b.id, waveIndex: b.waveIndex, nameKey: b.nameKey, spritePackId: b.spritePackId,
        hp: b.entity.currentHp, maxHp: b.entity.maxHp, alive: b.entity.alive, x: b.position.x, y: b.position.y,
      })),
      activityEnergySpent: this.activityEnergySpent,
      silverPayout: this.silverPayout,
      depositSilver: this.depositSilver,
      depositReturned: this.depositReturned,
      depositLost: this.depositLost,
      startedAtMs: this.startedAtMs,
      endedAtMs: this.endedAtMs,
    }
  }
}
