// Pure Vuon Duoc Match-2 (card memory) engine for Du Tien Dao Herb Garden (Wave 2).
// Replaces 6 timed plots with 3 selectable pools (herb/poison/crop_silk), 4x3 (12 cards, 6 pairs), 35s round, 0 loss on cancel.

import type { EquipmentRarity } from '../contracts/equipment'
import { REAL_HERBS_CATALOG } from '../../data/professions/realHerbsCatalog'
import { FARM_CROPS_CATALOG } from '../../data/professions/wineFishSilkCatalog'

export const VUON_DUOC_PAIRS = 6
export const VUON_DUOC_GRID_SIZE = 12
const VUON_DUOC_BASE_REWARD_ITEMS = 8
export const VUON_DUOC_PREVIEW_MS = 1_200
export const VUON_DUOC_MISMATCH_MS = 550
export const VUON_DUOC_DURATION_MS = 35_000

export type VuonDuocPoolId = 'herb' | 'poison' | 'crop_silk'
export type VuonDuocGrade = 'pass' | 'good' | 'perfect'
export type VuonDuocStatus = 'preview' | 'playing' | 'won' | 'lost' | 'cancelled'

export interface VuonDuocPoolCandidate {
  readonly materialId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly rarity: EquipmentRarity
  readonly weight: number
}

export interface VuonDuocCardState {
  readonly index: number
  readonly pairId: number
  readonly materialId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly rarity: EquipmentRarity
  readonly state: 'hidden' | 'revealed' | 'matched'
}

export interface VuonDuocSnapshot {
  readonly status: VuonDuocStatus
  readonly poolId: VuonDuocPoolId
  readonly masteryScore: number
  readonly cards: readonly VuonDuocCardState[]
  readonly revealedIndices: readonly number[]
  readonly matchedPairs: number
  readonly totalPairs: number
  readonly mistakes: number
  readonly combo: number
  readonly maxCombo: number
  readonly score: number
  readonly elapsedMs: number
  readonly remainingMs: number
  readonly previewRemainingMs: number
  readonly estimatedGrade: VuonDuocGrade
}

export interface VuonDuocOutcome {
  readonly status: 'won' | 'lost' | 'cancelled'
  readonly poolId: VuonDuocPoolId
  readonly grade: VuonDuocGrade | null
  readonly matchedMaterialIds: readonly string[]
  readonly mistakes: number
  readonly maxCombo: number
  readonly elapsedMs: number
  readonly score: number
}

export interface VuonDuocMatch2Session {
  flipCard(index: number): { readonly ok: boolean; readonly reason?: string }
  step(deltaMs: number): VuonDuocSnapshot
  cancel(): VuonDuocOutcome
  getSnapshot(): VuonDuocSnapshot
  toOutcome(): VuonDuocOutcome | null
}

interface InternalCard {
  readonly index: number
  readonly pairId: number
  readonly materialId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly rarity: EquipmentRarity
  state: 'hidden' | 'revealed' | 'matched'
}

interface InternalMatch2State {
  status: VuonDuocStatus
  readonly poolId: VuonDuocPoolId
  readonly masteryScore: number
  readonly cards: InternalCard[]
  revealedIndices: number[]
  pendingMismatchIndices: number[]
  mismatchRemainingMs: number
  previewRemainingMs: number
  elapsedMs: number
  matchedPairs: number
  mistakes: number
  combo: number
  maxCombo: number
  score: number
  readonly matchedMaterialIds: string[]
}

const RARITY_BONUS_ORDER: Readonly<Record<EquipmentRarity, number>> = {
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
}

function clampUnit01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

function resolveVuonDuocMasteryTier(masteryScore: number): 1 | 2 | 3 | 4 {
  const safe = Math.max(0, Math.floor(Number.isFinite(masteryScore) ? masteryScore : 0))
  if (safe >= 150) return 4
  if (safe >= 100) return 3
  if (safe >= 50) return 2
  return 1
}

export function resolveVuonDuocPoolCandidates(
  poolId: VuonDuocPoolId,
  masteryScore: number,
): readonly VuonDuocPoolCandidate[] {
  const safeScore = Math.max(0, Math.floor(Number.isFinite(masteryScore) ? masteryScore : 0))
  const tier = resolveVuonDuocMasteryTier(safeScore)

  if (poolId === 'crop_silk') {
    const out: VuonDuocPoolCandidate[] = FARM_CROPS_CATALOG.filter((c) => c.id !== 'la_dau_tam').map((c) => ({
      materialId: c.id,
      nameKey: c.nameKey,
      iconPath: c.iconPath,
      rarity: c.rarity,
      weight: c.rarity === 'uncommon' ? 3 + tier : 5,
    }))
    out.push({
      materialId: 'to_tam',
      nameKey: 'materials.to_tam',
      iconPath: '/assets/ui/wuxia-ui/icons/items/materials/to_tam.png',
      rarity: 'uncommon',
      weight: 4 + tier,
    })
    if (safeScore >= 50) {
      out.push({
        materialId: 'lua_tuyet',
        nameKey: 'materials.lua_tuyet',
        iconPath: '/assets/ui/wuxia-ui/icons/items/materials/lua_tuyet.png',
        rarity: 'rare',
        weight: safeScore >= 150 ? 5 : safeScore >= 100 ? 4 : 2,
      })
    }
    return out
  }

  const targetCategory = poolId === 'poison' ? 'toxic' : 'medicinal'
  const filtered = REAL_HERBS_CATALOG.filter((h) => h.category === targetCategory && h.realmTier <= tier).map((h) => ({
    materialId: h.id,
    nameKey: h.nameKey,
    iconPath: h.iconPath,
    rarity: h.rarity,
    weight: Math.max(1, 6 - h.realmTier + (h.realmTier === tier ? 2 : 0)),
  }))

  if (poolId === 'poison' && filtered.length < 2) {
    for (const fallbackId of ['tam_that', 'cam_thao']) {
      const h = REAL_HERBS_CATALOG.find((item) => item.id === fallbackId)
      if (h) {
        filtered.push({
          materialId: h.id,
          nameKey: h.nameKey,
          iconPath: h.iconPath,
          rarity: h.rarity,
          weight: 1,
        })
      }
    }
  }
  return filtered
}

export function computeVuonDuocGrade(mistakes: number, elapsedMs: number): VuonDuocGrade {
  if (mistakes <= 2 && elapsedMs <= 20_000) return 'perfect'
  if (mistakes <= 5) return 'good'
  return 'pass'
}

function pickWeightedCandidate(
  candidates: readonly VuonDuocPoolCandidate[],
  rng: () => number,
): VuonDuocPoolCandidate {
  const total = candidates.reduce((acc, c) => acc + c.weight, 0)
  let pick = clampUnit01(rng) * Math.max(1, total)
  for (const item of candidates) {
    pick -= item.weight
    if (pick < 0) return item
  }
  return candidates[0]!
}

function addMaterialQty(map: Record<string, number>, materialId: string, qty: number): void {
  map[materialId] = (map[materialId] ?? 0) + qty
}

export function rollVuonDuocRewards(input: {
  readonly poolId: VuonDuocPoolId
  readonly masteryScore: number
  readonly grade: VuonDuocGrade
  readonly matchedMaterialIds?: readonly string[]
  readonly rng: () => number
}): Readonly<Record<string, number>> {
  const candidates = resolveVuonDuocPoolCandidates(input.poolId, input.masteryScore)
  const allowedIds = new Set(candidates.map((c) => c.materialId))
  const rewards: Record<string, number> = {}

  const validSubmitted = (input.matchedMaterialIds ?? []).filter((id) => allowedIds.has(id)).slice(0, VUON_DUOC_PAIRS)
  for (const id of validSubmitted) addMaterialQty(rewards, id, 1)

  // Award 6 matched items plus 2 extra weighted pool items (8 base total, matching prior 8-pair economy).
  const fillCount = Math.max(0, VUON_DUOC_BASE_REWARD_ITEMS - validSubmitted.length)
  for (let i = 0; i < fillCount; i += 1) {
    addMaterialQty(rewards, pickWeightedCandidate(candidates, input.rng).materialId, 1)
  }

  const bonusCount = input.grade === 'perfect' ? 4 : input.grade === 'good' ? 2 : 0
  if (bonusCount > 0) {
    const weightedRare = [...candidates].sort((a, b) => RARITY_BONUS_ORDER[b.rarity] - RARITY_BONUS_ORDER[a.rarity])
    const rarePool = weightedRare.slice(0, Math.max(1, Math.ceil(weightedRare.length / 2)))
    for (let i = 0; i < bonusCount; i += 1) {
      const idx = Math.min(rarePool.length - 1, Math.floor(clampUnit01(input.rng) * rarePool.length))
      addMaterialQty(rewards, rarePool[idx]!.materialId, 1)
    }
  }
  return rewards
}

function buildMatch2Deck(
  poolId: VuonDuocPoolId,
  masteryScore: number,
  rng: () => number,
): InternalCard[] {
  const candidates = resolveVuonDuocPoolCandidates(poolId, masteryScore)
  const chosen: VuonDuocPoolCandidate[] = []
  for (let p = 0; p < VUON_DUOC_PAIRS; p += 1) {
    chosen.push(p < candidates.length ? candidates[p]! : pickWeightedCandidate(candidates, rng))
  }
  const pairs: Array<{ readonly pairId: number; readonly item: VuonDuocPoolCandidate }> = []
  chosen.forEach((item, pairId) => {
    pairs.push({ pairId, item }, { pairId, item })
  })
  for (let i = pairs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(clampUnit01(rng) * (i + 1))
    const tmp = pairs[i]!
    pairs[i] = pairs[j]!
    pairs[j] = tmp
  }
  return pairs.map((entry, index) => ({
    index,
    pairId: entry.pairId,
    materialId: entry.item.materialId,
    nameKey: entry.item.nameKey,
    iconPath: entry.item.iconPath,
    rarity: entry.item.rarity,
    state: 'revealed',
  }))
}

function finishPreview(s: InternalMatch2State): void {
  if (s.status !== 'preview') return
  s.status = 'playing'
  s.previewRemainingMs = 0
  for (const card of s.cards) {
    if (card.state === 'revealed') card.state = 'hidden'
  }
}

function clearPendingMismatch(s: InternalMatch2State): void {
  if (s.pendingMismatchIndices.length === 0) return
  for (const idx of s.pendingMismatchIndices) {
    const card = s.cards[idx]
    if (card && card.state === 'revealed') card.state = 'hidden'
  }
  s.pendingMismatchIndices = []
  s.mismatchRemainingMs = 0
  s.revealedIndices = []
}

function handleSecondCardFlip(s: InternalMatch2State): void {
  const [firstIdx, secondIdx] = s.revealedIndices
  const first = s.cards[firstIdx!]!
  const second = s.cards[secondIdx!]!
  if (first.materialId === second.materialId) {
    first.state = 'matched'
    second.state = 'matched'
    s.matchedPairs += 1
    s.combo += 1
    s.maxCombo = Math.max(s.maxCombo, s.combo)
    s.score += 100 + s.combo * 25
    s.matchedMaterialIds.push(first.materialId)
    s.revealedIndices = []
    if (s.matchedPairs >= VUON_DUOC_PAIRS) s.status = 'won'
    return
  }
  s.mistakes += 1
  s.combo = 0
  s.pendingMismatchIndices = [firstIdx!, secondIdx!]
  s.mismatchRemainingMs = VUON_DUOC_MISMATCH_MS
}

function buildMatch2Snapshot(s: InternalMatch2State): VuonDuocSnapshot {
  return {
    status: s.status,
    poolId: s.poolId,
    masteryScore: s.masteryScore,
    cards: s.cards.map((c) => ({ ...c })),
    revealedIndices: [...s.revealedIndices],
    matchedPairs: s.matchedPairs,
    totalPairs: VUON_DUOC_PAIRS,
    mistakes: s.mistakes,
    combo: s.combo,
    maxCombo: s.maxCombo,
    score: s.score,
    elapsedMs: Math.round(s.elapsedMs),
    remainingMs: Math.max(0, Math.round(VUON_DUOC_DURATION_MS - s.elapsedMs)),
    previewRemainingMs: Math.max(0, Math.round(s.previewRemainingMs)),
    estimatedGrade: computeVuonDuocGrade(s.mistakes, s.elapsedMs),
  }
}

function buildMatch2Outcome(s: InternalMatch2State): VuonDuocOutcome | null {
  if (s.status === 'preview' || s.status === 'playing') return null
  return {
    status: s.status,
    poolId: s.poolId,
    grade: s.status === 'won' ? computeVuonDuocGrade(s.mistakes, s.elapsedMs) : null,
    matchedMaterialIds: [...s.matchedMaterialIds],
    mistakes: s.mistakes,
    maxCombo: s.maxCombo,
    elapsedMs: Math.round(s.elapsedMs),
    score: s.score,
  }
}

export function createVuonDuocMatch2Session(opts: {
  readonly poolId: VuonDuocPoolId
  readonly masteryScore?: number
  readonly random?: () => number
}): VuonDuocMatch2Session {
  const rng = opts.random ?? (() => 0.35)
  const masteryScore = Math.max(0, Math.floor(opts.masteryScore ?? 0))
  const s: InternalMatch2State = {
    status: 'preview',
    poolId: opts.poolId,
    masteryScore,
    cards: buildMatch2Deck(opts.poolId, masteryScore, rng),
    revealedIndices: [],
    pendingMismatchIndices: [],
    mismatchRemainingMs: 0,
    previewRemainingMs: VUON_DUOC_PREVIEW_MS,
    elapsedMs: 0,
    matchedPairs: 0,
    mistakes: 0,
    combo: 0,
    maxCombo: 0,
    score: 0,
    matchedMaterialIds: [],
  }

  return {
    flipCard(index: number) {
      if (s.status !== 'preview' && s.status !== 'playing') return { ok: false, reason: 'session_ended' }
      if (!Number.isInteger(index) || index < 0 || index >= s.cards.length) return { ok: false, reason: 'invalid_card' }
      if (s.status === 'preview') finishPreview(s)
      if (s.pendingMismatchIndices.length > 0) clearPendingMismatch(s)
      const card = s.cards[index]!
      if (card.state !== 'hidden') return { ok: false, reason: 'card_already_revealed' }
      card.state = 'revealed'
      s.revealedIndices = [...s.revealedIndices, index]
      if (s.revealedIndices.length === 2) handleSecondCardFlip(s)
      return { ok: true }
    },
    step(deltaMs: number): VuonDuocSnapshot {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0) return buildMatch2Snapshot(s)
      if (s.status === 'preview') {
        s.previewRemainingMs -= deltaMs
        if (s.previewRemainingMs <= 0) finishPreview(s)
        return buildMatch2Snapshot(s)
      }
      if (s.status !== 'playing') return buildMatch2Snapshot(s)
      if (s.mismatchRemainingMs > 0) {
        s.mismatchRemainingMs -= deltaMs
        if (s.mismatchRemainingMs <= 0) clearPendingMismatch(s)
      }
      s.elapsedMs = Math.min(VUON_DUOC_DURATION_MS, s.elapsedMs + deltaMs)
      if (s.elapsedMs >= VUON_DUOC_DURATION_MS && s.status === 'playing') s.status = 'lost'
      return buildMatch2Snapshot(s)
    },
    cancel(): VuonDuocOutcome {
      if (s.status === 'preview' || s.status === 'playing') s.status = 'cancelled'
      return buildMatch2Outcome(s)!
    },
    getSnapshot: () => buildMatch2Snapshot(s),
    toOutcome: () => buildMatch2Outcome(s),
  }
}
