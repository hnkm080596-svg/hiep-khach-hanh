// Domain service for 13-character Ming Ji ("Nhat Sinh Nhat Tu") behavioral telemetry,
// top-3 recommender scoring, and Stage 3+ permanent single-character crystallization.

import { MING_JI_INSCRIPTIONS } from '../../data/natal-weapon/natalWeaponCatalog'
import {
  MING_JI_CHARACTER_IDS,
  type MingJiCandidateScore,
  type MingJiCharacterId,
  type MingJiTelemetryCounters,
  type NatalWeaponSlice,
} from '../contracts/natalWeapon'
import type { ElementOrPhysical } from '../contracts/combat'
import type { ProfessionElement } from '../contracts/professionEconomy'

export function createDefaultMingJiTelemetry(): MingJiTelemetryCounters {
  return {
    damageByElement: {
      physical: 0,
      metal: 0,
      wood: 0,
      water: 0,
      fire: 0,
      earth: 0,
    },
    reactionsTriggered: 0,
    wardAbsorbed: 0,
    directHpLost: 0,
    effectiveHeal: 0,
    killsTotal: 0,
    professionCraftsByElement: {
      metal: 0,
      wood: 0,
      water: 0,
      fire: 0,
      earth: 0,
    },
    convoysCompleted: 0,
    sectDutiesCompleted: 0,
    lethalGuardsTriggered: 0,
  }
}

export interface MingJiCombatDelta {
  readonly damageElement?: ElementOrPhysical
  readonly damageAmount?: number
  readonly reactionsTriggered?: number
  readonly wardAbsorbed?: number
  readonly directHpLost?: number
  readonly effectiveHeal?: number
  readonly killsTotal?: number
  readonly lethalGuardsTriggered?: number
}

export function recordMingJiCombatTelemetry(slice: NatalWeaponSlice, delta: MingJiCombatDelta): void {
  const t = slice.telemetry
  if (delta.damageElement && delta.damageAmount && delta.damageAmount > 0) {
    t.damageByElement[delta.damageElement] = Math.round(
      t.damageByElement[delta.damageElement] + delta.damageAmount,
    )
  }
  if (delta.reactionsTriggered && delta.reactionsTriggered > 0) {
    t.reactionsTriggered += Math.trunc(delta.reactionsTriggered)
  }
  if (delta.wardAbsorbed && delta.wardAbsorbed > 0) {
    t.wardAbsorbed = Math.round(t.wardAbsorbed + delta.wardAbsorbed)
  }
  if (delta.directHpLost && delta.directHpLost > 0) {
    t.directHpLost = Math.round(t.directHpLost + delta.directHpLost)
  }
  if (delta.effectiveHeal && delta.effectiveHeal > 0) {
    t.effectiveHeal = Math.round(t.effectiveHeal + delta.effectiveHeal)
  }
  if (delta.killsTotal && delta.killsTotal > 0) {
    t.killsTotal += Math.trunc(delta.killsTotal)
  }
  if (delta.lethalGuardsTriggered && delta.lethalGuardsTriggered > 0) {
    t.lethalGuardsTriggered += Math.trunc(delta.lethalGuardsTriggered)
  }
}

export function recordMingJiProfessionTelemetry(
  slice: NatalWeaponSlice,
  delta: {
    readonly element?: ProfessionElement
    readonly crafts?: number
    readonly convoys?: number
    readonly sectDuties?: number
  },
): void {
  const t = slice.telemetry
  if (delta.element && delta.crafts && delta.crafts > 0) {
    t.professionCraftsByElement[delta.element] += Math.trunc(delta.crafts)
  }
  if (delta.convoys && delta.convoys > 0) {
    t.convoysCompleted += Math.trunc(delta.convoys)
  }
  if (delta.sectDuties && delta.sectDuties > 0) {
    t.sectDutiesCompleted += Math.trunc(delta.sectDuties)
  }
}

function scoreCharacter(id: MingJiCharacterId, t: MingJiTelemetryCounters): number {
  const d = t.damageByElement
  const p = t.professionCraftsByElement
  const scoreMap: Readonly<Record<MingJiCharacterId, number>> = {
    chien: d.fire * 0.08 + d.physical * 0.06 + t.killsTotal * 35,
    kiem: d.metal * 0.09 + d.physical * 0.05 + t.killsTotal * 30,
    the: t.directHpLost * 0.14 + t.lethalGuardsTriggered * 140 + t.killsTotal * 10,
    tam: t.wardAbsorbed * 0.15 + t.lethalGuardsTriggered * 120 + t.sectDutiesCompleted * 25,
    tinh: t.reactionsTriggered * 45 + (d.water + d.wood + d.earth) * 0.05,
    khi: p.metal * 95 + t.killsTotal * 5,
    khoang: p.metal * 75 + p.earth * 45 + d.earth * 0.03,
    lam: p.wood * 105 + t.effectiveHeal * 0.03,
    thao: p.water * 80 + p.wood * 50,
    dan: p.water * 100 + t.effectiveHeal * 0.08,
    tuu: p.fire * 110 + t.effectiveHeal * 0.04,
    tieu: t.convoysCompleted * 140 + p.earth * 80,
    hiep: t.sectDutiesCompleted * 90 + t.convoysCompleted * 65 + t.killsTotal * 12 + t.lethalGuardsTriggered * 80,
  }
  return Math.round(scoreMap[id] * 100) / 100
}

export function computeMingJiCandidates(
  telemetry: MingJiTelemetryCounters,
): readonly MingJiCandidateScore[] {
  const scored: MingJiCandidateScore[] = MING_JI_CHARACTER_IDS.map((characterId) => ({
    characterId,
    score: scoreCharacter(characterId, telemetry),
    category: MING_JI_INSCRIPTIONS[characterId].category,
  }))
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return MING_JI_CHARACTER_IDS.indexOf(a.characterId) - MING_JI_CHARACTER_IDS.indexOf(b.characterId)
  })
  return scored.slice(0, 3)
}

export interface CrystallizeMingJiResult {
  readonly ok: boolean
  readonly reason?: 'stage_3_required' | 'already_inscribed' | 'not_in_top_3_candidates'
  readonly inscribedCharacterId?: MingJiCharacterId
}

export function crystallizeMingJiInscription(
  slice: NatalWeaponSlice,
  characterId: MingJiCharacterId,
  nowMs: number,
): CrystallizeMingJiResult {
  if (slice.stage < 3) {
    return { ok: false, reason: 'stage_3_required' }
  }
  if (slice.inscribedCharacterId !== null) {
    return { ok: false, reason: 'already_inscribed' }
  }
  const top3 = computeMingJiCandidates(slice.telemetry)
  if (!top3.some((c) => c.characterId === characterId)) {
    return { ok: false, reason: 'not_in_top_3_candidates' }
  }
  slice.inscribedCharacterId = characterId
  slice.inscribedAtMs = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  return { ok: true, inscribedCharacterId: characterId }
}
