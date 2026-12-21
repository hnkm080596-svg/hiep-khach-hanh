// O(1) Combat Defeat Telemetry collector using fixed RingBuffer(64) and capped skill buckets (32).
// Produces normalized [0, 100] post-defeat breakdown targeting modern drawers only (never manual retreat).

import type { SkillSlotId } from '../contracts/combat'
import type { ZoneId } from '../foundation/ids'

export const MAX_TELEMETRY_SKILL_BUCKETS = 32
export const TELEMETRY_RING_BUFFER_CAPACITY = 64

export type DefeatCauseCategory =
  | 'telegraph_avoidance'
  | 'qi_management'
  | 'defensive_gear'
  | 'crowd_control'

export type DefeatRecommendationDrawer = 'equipment' | 'heart_methods' | 'progression'

export interface TelemetryEventRecord {
  readonly kind: 'damage' | 'out_of_mana' | 'cc'
  readonly timestampMs: number
  readonly sourceId: string
  readonly detailId: string
  readonly amount: number
  readonly isTelegraph: boolean
  readonly dodged: boolean
}

export interface TelemetrySkillBucketSnapshot {
  readonly sourceSkillId: string
  readonly hitCount: number
  readonly telegraphHitCount: number
  readonly totalDamage: number
}

export interface DefeatTelemetryReport {
  readonly zoneId: ZoneId
  readonly defeatedAtMs: number
  readonly totalDamageTaken: number
  readonly telegraphDamageTaken: number
  readonly undodgedTelegraphHits: number
  readonly outOfManaCastFailures: number
  readonly totalCcDurationMs: number
  readonly scores: Readonly<Record<DefeatCauseCategory, number>>
  readonly primaryCause: DefeatCauseCategory
  readonly secondaryCause: DefeatCauseCategory | null
  readonly recommendedDrawer: DefeatRecommendationDrawer
  readonly secondaryDrawer: DefeatRecommendationDrawer | null
  readonly skillBreakdown: readonly TelemetrySkillBucketSnapshot[]
  readonly recentEventsCount: number
}

export class RingBuffer<T> {
  private readonly buffer: (T | undefined)[]
  private writeIndex = 0
  private count = 0

  constructor(private readonly maxCapacity = TELEMETRY_RING_BUFFER_CAPACITY) {
    const cap = Math.max(1, Math.trunc(maxCapacity))
    this.maxCapacity = cap
    this.buffer = new Array<T | undefined>(cap)
  }

  get size(): number {
    return this.count
  }

  get capacity(): number {
    return this.maxCapacity
  }

  push(item: T): void {
    this.buffer[this.writeIndex] = item
    this.writeIndex = (this.writeIndex + 1) % this.maxCapacity
    if (this.count < this.maxCapacity) this.count += 1
  }

  toArray(): readonly T[] {
    if (this.count === 0) return []
    const out: T[] = []
    const start = this.count < this.maxCapacity ? 0 : this.writeIndex
    for (let i = 0; i < this.count; i += 1) {
      const idx = (start + i) % this.maxCapacity
      const entry = this.buffer[idx]
      if (entry !== undefined) out.push(entry)
    }
    return out
  }

  clear(): void {
    this.buffer.fill(undefined)
    this.writeIndex = 0
    this.count = 0
  }
}

interface MutableSkillBucket {
  hitCount: number
  telegraphHitCount: number
  totalDamage: number
}

const CAUSE_TO_DRAWER: Readonly<Record<DefeatCauseCategory, DefeatRecommendationDrawer>> = {
  telegraph_avoidance: 'progression',
  qi_management: 'heart_methods',
  defensive_gear: 'equipment',
  crowd_control: 'heart_methods',
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function computeCauseScores(input: {
  readonly totalDamageTaken: number
  readonly telegraphDamageTaken: number
  readonly undodgedTelegraphHits: number
  readonly outOfManaCastFailures: number
  readonly totalCcDurationMs: number
  readonly playerMaxHp: number
}): Readonly<Record<DefeatCauseCategory, number>> {
  const safeMaxHp = Math.max(1, input.playerMaxHp)
  const telegraphShare =
    input.totalDamageTaken > 0 ? input.telegraphDamageTaken / input.totalDamageTaken : 0

  const telegraphScore =
    input.undodgedTelegraphHits > 0 || input.telegraphDamageTaken > 0
      ? clampScore(telegraphShare * 70 + Math.min(30, input.undodgedTelegraphHits * 10))
      : 0

  const qiScore =
    input.outOfManaCastFailures > 0
      ? clampScore((input.outOfManaCastFailures / 4) * 100)
      : 0

  const ccScore =
    input.totalCcDurationMs > 0
      ? clampScore((input.totalCcDurationMs / 3000) * 100)
      : 0

  const nonTelegraphShare = Math.max(0, 1 - telegraphShare)
  const hpPressureRatio = Math.min(1, input.totalDamageTaken / (safeMaxHp * 1.25))
  const gearScore =
    input.totalDamageTaken > 0
      ? clampScore(nonTelegraphShare * 55 + hpPressureRatio * 45)
      : 0

  return {
    telegraph_avoidance: telegraphScore,
    qi_management: qiScore,
    defensive_gear: gearScore,
    crowd_control: ccScore,
  }
}

export class CombatDefeatTelemetry {
  private readonly recentEvents = new RingBuffer<TelemetryEventRecord>(TELEMETRY_RING_BUFFER_CAPACITY)
  private readonly skillBuckets = new Map<string, MutableSkillBucket>()
  private totalDamageTaken = 0
  private telegraphDamageTaken = 0
  private undodgedTelegraphHits = 0
  private outOfManaCastFailures = 0
  private totalCcDurationMs = 0
  private encounterDefeatReported = false
  private lastReport: DefeatTelemetryReport | null = null

  recordDamageTaken(input: {
    readonly sourceId: string
    readonly sourceSkillId: string
    readonly damageTaken: number
    readonly isTelegraph: boolean
    readonly dodged: boolean
    readonly timestampMs: number
  }): void {
    const safeDmg = Number.isFinite(input.damageTaken) ? Math.max(0, input.damageTaken) : 0
    this.recentEvents.push({
      kind: 'damage',
      timestampMs: input.timestampMs,
      sourceId: input.sourceId,
      detailId: input.sourceSkillId,
      amount: safeDmg,
      isTelegraph: input.isTelegraph,
      dodged: input.dodged,
    })

    if (input.dodged || safeDmg <= 0) return

    this.totalDamageTaken += safeDmg
    if (input.isTelegraph) {
      this.telegraphDamageTaken += safeDmg
      this.undodgedTelegraphHits += 1
    }

    const bucket = this.resolveOrAllocateSkillBucket(input.sourceSkillId)
    bucket.hitCount += 1
    if (input.isTelegraph) bucket.telegraphHitCount += 1
    bucket.totalDamage += safeDmg
  }

  private resolveOrAllocateSkillBucket(sourceSkillId: string): MutableSkillBucket {
    const existing = this.skillBuckets.get(sourceSkillId)
    if (existing) return existing
    if (this.skillBuckets.size < MAX_TELEMETRY_SKILL_BUCKETS) {
      const created: MutableSkillBucket = { hitCount: 0, telegraphHitCount: 0, totalDamage: 0 }
      this.skillBuckets.set(sourceSkillId, created)
      return created
    }
    let otherBucket = this.skillBuckets.get('other')
    if (!otherBucket) {
      let lowestKey: string | null = null
      let lowestDamage = Number.POSITIVE_INFINITY
      for (const [k, v] of this.skillBuckets) {
        if (v.totalDamage < lowestDamage) {
          lowestDamage = v.totalDamage
          lowestKey = k
        }
      }
      if (lowestKey !== null) {
        const evicted = this.skillBuckets.get(lowestKey)!
        this.skillBuckets.delete(lowestKey)
        otherBucket = { ...evicted }
      } else {
        otherBucket = { hitCount: 0, telegraphHitCount: 0, totalDamage: 0 }
      }
      this.skillBuckets.set('other', otherBucket)
    }
    return otherBucket
  }

  recordOutOfManaCastFailure(input: {
    readonly skillId: string
    readonly slotId: SkillSlotId
    readonly requiredMp: number
    readonly currentMp: number
    readonly timestampMs: number
  }): void {
    this.outOfManaCastFailures += 1
    this.recentEvents.push({
      kind: 'out_of_mana',
      timestampMs: input.timestampMs,
      sourceId: input.slotId,
      detailId: input.skillId,
      amount: Math.max(0, input.requiredMp - input.currentMp),
      isTelegraph: false,
      dodged: false,
    })
  }

  recordCrowdControl(input: {
    readonly sourceId: string
    readonly effectKind: string
    readonly durationMs: number
    readonly timestampMs: number
  }): void {
    const safeDuration = Number.isFinite(input.durationMs) ? Math.max(0, input.durationMs) : 0
    if (safeDuration <= 0) return
    this.totalCcDurationMs += safeDuration
    this.recentEvents.push({
      kind: 'cc',
      timestampMs: input.timestampMs,
      sourceId: input.sourceId,
      detailId: input.effectKind,
      amount: safeDuration,
      isTelegraph: false,
      dodged: false,
    })
  }

  buildDefeatReport(input: {
    readonly zoneId: ZoneId
    readonly playerMaxHp: number
    readonly defeatedAtMs: number
  }): DefeatTelemetryReport {
    if (this.encounterDefeatReported && this.lastReport) {
      return structuredClone(this.lastReport)
    }

    const scores = computeCauseScores({
      totalDamageTaken: this.totalDamageTaken,
      telegraphDamageTaken: this.telegraphDamageTaken,
      undodgedTelegraphHits: this.undodgedTelegraphHits,
      outOfManaCastFailures: this.outOfManaCastFailures,
      totalCcDurationMs: this.totalCcDurationMs,
      playerMaxHp: input.playerMaxHp,
    })

    const sortedCauses = (Object.keys(scores) as DefeatCauseCategory[]).sort((a, b) => {
      if (scores[b] !== scores[a]) return scores[b] - scores[a]
      return a.localeCompare(b)
    })

    const primaryCause = sortedCauses[0]!
    const candidateSecondary = sortedCauses[1]
    const secondaryCause =
      candidateSecondary && scores[candidateSecondary] > 0 ? candidateSecondary : null

    const skillBreakdown: TelemetrySkillBucketSnapshot[] = [...this.skillBuckets.entries()]
      .map(([sourceSkillId, b]) => ({
        sourceSkillId,
        hitCount: b.hitCount,
        telegraphHitCount: b.telegraphHitCount,
        totalDamage: Math.round(b.totalDamage),
      }))
      .sort((a, b) => b.totalDamage - a.totalDamage)

    const report: DefeatTelemetryReport = {
      zoneId: input.zoneId,
      defeatedAtMs: input.defeatedAtMs,
      totalDamageTaken: Math.round(this.totalDamageTaken),
      telegraphDamageTaken: Math.round(this.telegraphDamageTaken),
      undodgedTelegraphHits: this.undodgedTelegraphHits,
      outOfManaCastFailures: this.outOfManaCastFailures,
      totalCcDurationMs: Math.round(this.totalCcDurationMs),
      scores,
      primaryCause,
      secondaryCause,
      recommendedDrawer: CAUSE_TO_DRAWER[primaryCause],
      secondaryDrawer: secondaryCause ? CAUSE_TO_DRAWER[secondaryCause] : null,
      skillBreakdown,
      recentEventsCount: this.recentEvents.size,
    }

    this.encounterDefeatReported = true
    this.lastReport = report
    return structuredClone(report)
  }

  getLastDefeatReport(): DefeatTelemetryReport | null {
    return this.lastReport ? structuredClone(this.lastReport) : null
  }

  dismissLastDefeatReport(): void {
    this.lastReport = null
  }

  resetEncounter(): void {
    this.recentEvents.clear()
    this.skillBuckets.clear()
    this.totalDamageTaken = 0
    this.telegraphDamageTaken = 0
    this.undodgedTelegraphHits = 0
    this.outOfManaCastFailures = 0
    this.totalCcDurationMs = 0
    this.encounterDefeatReported = false
  }

  getRecentEvents(): readonly TelemetryEventRecord[] {
    return this.recentEvents.toArray()
  }

  getSkillBucketCount(): number {
    return this.skillBuckets.size
  }
}
