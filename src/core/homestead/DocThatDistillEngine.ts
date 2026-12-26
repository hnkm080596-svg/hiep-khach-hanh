import { createResultBook } from './MinigameReceipt'
// Pure Doc That (Doc Thuat) poison distillation minigame engine (~13s, supports x1/x3/x5 batch).
// Tap glowing essence (+18) & catalyst (+30) bubbles across 6 cauldron slots with combo streaks & Tran Doc purify.

import type { CraftMinigameGrade } from './CraftMinigameGradePolicy'

export const DOC_THAT_DURATION_MS = 13_000
const DOC_THAT_SLOT_COUNT = 6
const DOC_THAT_SPAWN_INTERVAL_MS = 850
export const DOC_THAT_MAX_BACKLASH = 4
export const DOC_THAT_MAX_PURIFY_CHARGE = 4
export const DOC_THAT_EARLY_PERFECT_PURITY = 130
const DOC_THAT_MIN_WIN_PURITY = 45
const DOC_THAT_PURIFY_PER_MIASMA = 14
const DOC_THAT_PURIFY_MIN_GAIN = 12

export type DocThatBubbleKind = 'empty' | 'essence' | 'catalyst' | 'miasma'
export type DocThatStatus = 'playing' | 'won' | 'failed' | 'cancelled'

export interface DocThatCauldronSlot {
  readonly slotIndex: number
  readonly kind: DocThatBubbleKind
  readonly ttlMs: number
  readonly maxTtlMs: number
}

export interface DocThatHitFeedback {
  readonly slotIndex: number
  readonly kind: DocThatBubbleKind | 'purify'
  readonly purityDelta: number
  readonly clearedSlots?: readonly number[]
  readonly seq: number
}

export interface DocThatSnapshot {
  readonly status: DocThatStatus
  readonly purity: number
  readonly backlashCount: number
  readonly maxBacklash: number
  readonly combo: number
  readonly maxCombo: number
  readonly comboMultiplier: number
  readonly purifyCharge: number
  readonly maxPurifyCharge: number
  readonly purifyReady: boolean
  readonly purifyUsedCount: number
  readonly elapsedMs: number
  readonly remainingMs: number
  readonly slots: readonly DocThatCauldronSlot[]
  readonly estimatedGrade: CraftMinigameGrade
  readonly lastHit?: DocThatHitFeedback
}

export interface DocThatOutcome {
  readonly status: 'won' | 'failed' | 'cancelled'
  readonly grade: CraftMinigameGrade | null
  readonly purity: number
  readonly backlashCount: number
  readonly maxCombo: number
  readonly purifyUsedCount: number
}

export interface DocThatDistillSession {
  tapSlot(slotIndex: number): { readonly ok: boolean; readonly hitKind?: DocThatBubbleKind; readonly purityDelta?: number }
  triggerPurify(): { readonly ok: boolean; readonly clearedCount: number; readonly purityGain: number }
  step(deltaMs: number): DocThatSnapshot
  cancel(): DocThatOutcome
  getSnapshot(): DocThatSnapshot
  toOutcome(): DocThatOutcome | null
}

export function computeDocThatGrade(purity: number, backlashCount: number): CraftMinigameGrade {
  if ((purity >= 110 && backlashCount === 0) || purity >= 125) return 'perfect'
  if (purity >= 78) return 'good'
  return 'pass'
}

function computeDocThatComboMultiplier(combo: number): number {
  return 1 + Math.min(4, Math.max(0, combo)) * 0.125
}

interface MutableSlot {
  readonly slotIndex: number
  kind: DocThatBubbleKind
  ttlMs: number
  maxTtlMs: number
}

interface InternalDocState {
  status: DocThatStatus
  purity: number
  backlashCount: number
  combo: number
  maxCombo: number
  purifyCharge: number
  purifyUsedCount: number
  elapsedMs: number
  spawnAccumMs: number
  hitSeq: number
  lastHit?: DocThatHitFeedback
  slots: MutableSlot[]
}

function clampUnit01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.35
  return Math.max(0, Math.min(0.999999, raw))
}

function spawnIntoFreeSlot(s: InternalDocState, rng: () => number): void {
  const free = s.slots.filter((slot) => slot.kind === 'empty')
  if (free.length === 0) return
  const pickSlot = free[Math.min(free.length - 1, Math.floor(clampUnit01(rng) * free.length))]!
  const roll = clampUnit01(rng)
  if (roll < 0.28) {
    pickSlot.kind = 'miasma'
    pickSlot.ttlMs = 2_100
    pickSlot.maxTtlMs = 2_100
  } else if (roll < 0.46) {
    pickSlot.kind = 'catalyst'
    pickSlot.ttlMs = 1_850
    pickSlot.maxTtlMs = 1_850
  } else {
    pickSlot.kind = 'essence'
    pickSlot.ttlMs = 2_200
    pickSlot.maxTtlMs = 2_200
  }
}

function buildSnapshot(s: InternalDocState): DocThatSnapshot {
  return {
    status: s.status,
    purity: s.purity,
    backlashCount: s.backlashCount,
    maxBacklash: DOC_THAT_MAX_BACKLASH,
    combo: s.combo,
    maxCombo: s.maxCombo,
    comboMultiplier: computeDocThatComboMultiplier(s.combo),
    purifyCharge: s.purifyCharge,
    maxPurifyCharge: DOC_THAT_MAX_PURIFY_CHARGE,
    purifyReady: s.purifyCharge >= DOC_THAT_MAX_PURIFY_CHARGE,
    purifyUsedCount: s.purifyUsedCount,
    elapsedMs: Math.round(s.elapsedMs),
    remainingMs: Math.max(0, Math.round(DOC_THAT_DURATION_MS - s.elapsedMs)),
    slots: s.slots.map((slot) => ({ ...slot })),
    estimatedGrade: computeDocThatGrade(s.purity, s.backlashCount),
    ...(s.lastHit ? { lastHit: s.lastHit } : {}),
  }
}

function buildOutcome(s: InternalDocState): DocThatOutcome | null {
  if (s.status === 'playing') return null
  return {
    status: s.status,
    grade: s.status === 'won' ? computeDocThatGrade(s.purity, s.backlashCount) : null,
    purity: s.purity,
    backlashCount: s.backlashCount,
    maxCombo: s.maxCombo,
    purifyUsedCount: s.purifyUsedCount,
  }
}

function applyTapEffect(s: InternalDocState, slotIndex: number, hitKind: Exclude<DocThatBubbleKind, 'empty'>): number {
  if (hitKind === 'miasma') {
    const prevPurity = s.purity
    s.purity = Math.max(0, s.purity - 16)
    s.backlashCount += 1
    s.combo = 0
    const delta = s.purity - prevPurity
    s.lastHit = { slotIndex, kind: 'miasma', purityDelta: delta, seq: ++s.hitSeq }
    if (s.backlashCount >= DOC_THAT_MAX_BACKLASH) {
      s.status = 'failed'
    }
    return delta
  }
  const baseGain = hitKind === 'catalyst' ? 30 : 18
  const purityDelta = Math.round(baseGain * computeDocThatComboMultiplier(s.combo))
  s.purity += purityDelta
  s.combo += 1
  if (s.combo > s.maxCombo) s.maxCombo = s.combo
  s.purifyCharge = Math.min(DOC_THAT_MAX_PURIFY_CHARGE, s.purifyCharge + 1)
  s.lastHit = { slotIndex, kind: hitKind, purityDelta, seq: ++s.hitSeq }
  if (s.purity >= DOC_THAT_EARLY_PERFECT_PURITY) {
    s.status = 'won'
  }
  return purityDelta
}

export function createDocThatDistillSession(opts?: { readonly random?: () => number }): DocThatDistillSession {
  const rng = opts?.random ?? (() => 0.62)
  const slots: MutableSlot[] = Array.from({ length: DOC_THAT_SLOT_COUNT }, (_, slotIndex) => ({
    slotIndex,
    kind: slotIndex === 0 ? 'essence' : 'empty',
    ttlMs: slotIndex === 0 ? 2_200 : 0,
    maxTtlMs: slotIndex === 0 ? 2_200 : 0,
  }))
  const s: InternalDocState = {
    status: 'playing',
    purity: 0,
    backlashCount: 0,
    combo: 0,
    maxCombo: 0,
    purifyCharge: 0,
    purifyUsedCount: 0,
    elapsedMs: 0,
    spawnAccumMs: 0,
    hitSeq: 0,
    slots,
  }

  return {
    tapSlot(slotIndex: number) {
      if (s.status !== 'playing' || !Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= DOC_THAT_SLOT_COUNT) {
        return { ok: false }
      }
      const slot = s.slots[slotIndex]!
      if (slot.kind === 'empty') return { ok: false }
      const hitKind = slot.kind
      slot.kind = 'empty'
      slot.ttlMs = 0
      slot.maxTtlMs = 0
      const purityDelta = applyTapEffect(s, slotIndex, hitKind)
      return { ok: true, hitKind, purityDelta }
    },
    triggerPurify() {
      if (s.status !== 'playing' || s.purifyCharge < DOC_THAT_MAX_PURIFY_CHARGE) {
        return { ok: false, clearedCount: 0, purityGain: 0 }
      }
      const clearedSlots: number[] = []
      for (const slot of s.slots) {
        if (slot.kind === 'miasma') {
          clearedSlots.push(slot.slotIndex)
          slot.kind = 'empty'
          slot.ttlMs = 0
          slot.maxTtlMs = 0
        }
      }
      const clearedCount = clearedSlots.length
      const purityGain = clearedCount > 0 ? clearedCount * DOC_THAT_PURIFY_PER_MIASMA : DOC_THAT_PURIFY_MIN_GAIN
      s.purity += purityGain
      s.purifyCharge = 0
      s.purifyUsedCount += 1
      s.lastHit = {
        slotIndex: -1,
        kind: 'purify',
        purityDelta: purityGain,
        clearedSlots,
        seq: ++s.hitSeq,
      }
      if (s.purity >= DOC_THAT_EARLY_PERFECT_PURITY) {
        s.status = 'won'
      }
      return { ok: true, clearedCount, purityGain }
    },
    step(deltaMs: number): DocThatSnapshot {
      if (s.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return buildSnapshot(s)
      const stepMs = Math.min(deltaMs, Math.max(0, DOC_THAT_DURATION_MS - s.elapsedMs))
      for (const slot of s.slots) {
        if (slot.kind === 'empty') continue
        slot.ttlMs = Math.max(0, slot.ttlMs - stepMs)
        if (slot.ttlMs === 0) {
          slot.kind = 'empty'
          slot.maxTtlMs = 0
        }
      }
      s.spawnAccumMs += stepMs
      let spawned = 0
      while (s.spawnAccumMs >= DOC_THAT_SPAWN_INTERVAL_MS && spawned < 3) {
        s.spawnAccumMs -= DOC_THAT_SPAWN_INTERVAL_MS
        spawnIntoFreeSlot(s, rng)
        spawned += 1
      }
      s.elapsedMs = Math.min(DOC_THAT_DURATION_MS, s.elapsedMs + stepMs)
      if (s.elapsedMs >= DOC_THAT_DURATION_MS && s.status === 'playing') {
        s.status = s.purity >= DOC_THAT_MIN_WIN_PURITY ? 'won' : 'failed'
      }
      return buildSnapshot(s)
    },
    cancel(): DocThatOutcome {
      if (s.status === 'playing') s.status = 'cancelled'
      return buildOutcome(s)!
    },
    getSnapshot: () => buildSnapshot(s),
    toOutcome: () => results.finish(s, buildOutcome(s)),
  }
}

const results = createResultBook<DocThatOutcome>()
export const consumeDocThatDistillResult = results.consume
