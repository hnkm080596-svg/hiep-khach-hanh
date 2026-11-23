// Real-time elemental field zones (moc_chung charges & hoa_lien delayed burst) with anti-recursion ICD.

import type { ElementType } from '../foundation/element'

export type CombatFieldKind = 'moc_chung' | 'hoa_lien'

export interface ActiveCombatField {
  readonly fieldId: string
  readonly kind: CombatFieldKind
  readonly ownerId: string
  readonly targetId?: string
  readonly x: number
  readonly y: number
  readonly radiusPx: number
  remainingSeconds: number
  remainingCharges: number
}

export interface HoaLienBurstEvent {
  readonly fieldId: string
  readonly ownerId: string
  readonly targetId?: string
  readonly x: number
  readonly y: number
  readonly radiusPx: number
}

export type HoaLienSpawnResult =
  | { readonly spawned: true; readonly field: ActiveCombatField }
  | {
      readonly spawned: false
      readonly reason: 'lotus_sourced_blocked' | 'target_icd' | 'max_concurrent_reached'
    }

const HOA_LIEN_MAX_CONCURRENT_PER_OWNER = 2
const HOA_LIEN_PER_TARGET_ICD_SECONDS = 6.0
const HOA_LIEN_BURST_DELAY_SECONDS = 1.5
const HOA_LIEN_BURST_RADIUS_PX = 110

export class ReactionFieldSystem {
  private readonly fields: ActiveCombatField[] = []
  private readonly hoaLienTargetLastSpawnSeconds = new Map<string, number>()
  private nextFieldSeq = 0

  clear(): void {
    this.fields.length = 0
    this.hoaLienTargetLastSpawnSeconds.clear()
  }

  getActiveFieldsForOwner(
    ownerId: string,
    kind?: CombatFieldKind,
  ): readonly ActiveCombatField[] {
    return this.fields.filter(
      (f) => f.ownerId === ownerId && (kind === undefined || f.kind === kind),
    )
  }

  spawnMocChungField(input: {
    readonly ownerId: string
    readonly x: number
    readonly y: number
    readonly radiusPx?: number
    readonly durationSeconds?: number
    readonly maxCharges?: number
  }): ActiveCombatField {
    for (let i = this.fields.length - 1; i >= 0; i -= 1) {
      const f = this.fields[i]!
      if (f.ownerId === input.ownerId && f.kind === 'moc_chung') {
        this.fields.splice(i, 1)
      }
    }

    const field: ActiveCombatField = {
      fieldId: `field_moc_chung_${++this.nextFieldSeq}`,
      kind: 'moc_chung',
      ownerId: input.ownerId,
      x: input.x,
      y: input.y,
      radiusPx: input.radiusPx ?? 120,
      remainingSeconds: input.durationSeconds ?? 6.0,
      remainingCharges: input.maxCharges ?? 3,
    }
    this.fields.push(field)
    return field
  }

  onQualifyingFireHit(input: {
    readonly ownerId: string
    readonly hitX: number
    readonly hitY: number
    readonly element: ElementType | 'physical'
  }): boolean {
    if (input.element !== 'fire') {
      return false
    }
    for (let i = 0; i < this.fields.length; i += 1) {
      const field = this.fields[i]!
      if (field.ownerId !== input.ownerId || field.kind !== 'moc_chung') {
        continue
      }
      const dist = Math.hypot(input.hitX - field.x, input.hitY - field.y)
      if (dist <= field.radiusPx && field.remainingCharges > 0) {
        field.remainingCharges -= 1
        if (field.remainingCharges <= 0) {
          this.fields.splice(i, 1)
        }
        return true
      }
    }
    return false
  }

  trySpawnHoaLien(input: {
    readonly ownerId: string
    readonly targetId: string
    readonly x: number
    readonly y: number
    readonly nowSeconds: number
    readonly isLotusSourced?: boolean
    readonly maxConcurrentPerOwner?: number
    readonly perTargetIcdSeconds?: number
    readonly burstDelaySeconds?: number
    readonly radiusPx?: number
  }): HoaLienSpawnResult {
    if (input.isLotusSourced) {
      return { spawned: false, reason: 'lotus_sourced_blocked' }
    }

    const icdSeconds = input.perTargetIcdSeconds ?? HOA_LIEN_PER_TARGET_ICD_SECONDS
    const targetKey = `${input.ownerId}|${input.targetId}`
    const lastSpawn = this.hoaLienTargetLastSpawnSeconds.get(targetKey)
    if (lastSpawn !== undefined && input.nowSeconds - lastSpawn < icdSeconds) {
      return { spawned: false, reason: 'target_icd' }
    }

    const maxConcurrent = input.maxConcurrentPerOwner ?? HOA_LIEN_MAX_CONCURRENT_PER_OWNER
    const activeLotuses = this.getActiveFieldsForOwner(input.ownerId, 'hoa_lien')
    if (activeLotuses.length >= maxConcurrent) {
      return { spawned: false, reason: 'max_concurrent_reached' }
    }

    const field: ActiveCombatField = {
      fieldId: `field_hoa_lien_${++this.nextFieldSeq}`,
      kind: 'hoa_lien',
      ownerId: input.ownerId,
      targetId: input.targetId,
      x: input.x,
      y: input.y,
      radiusPx: input.radiusPx ?? HOA_LIEN_BURST_RADIUS_PX,
      remainingSeconds: input.burstDelaySeconds ?? HOA_LIEN_BURST_DELAY_SECONDS,
      remainingCharges: 1,
    }
    this.fields.push(field)
    this.hoaLienTargetLastSpawnSeconds.set(targetKey, input.nowSeconds)
    return { spawned: true, field }
  }

  tick(deltaSeconds: number): HoaLienBurstEvent[] {
    const dt = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0
    if (dt <= 0) {
      return []
    }
    const bursts: HoaLienBurstEvent[] = []
    for (let i = this.fields.length - 1; i >= 0; i -= 1) {
      const field = this.fields[i]!
      field.remainingSeconds -= dt
      if (field.remainingSeconds <= 1e-9) {
        if (field.kind === 'hoa_lien') {
          bursts.push({
            fieldId: field.fieldId,
            ownerId: field.ownerId,
            targetId: field.targetId,
            x: field.x,
            y: field.y,
            radiusPx: field.radiusPx,
          })
        }
        this.fields.splice(i, 1)
      }
    }
    return bursts.reverse()
  }
}
