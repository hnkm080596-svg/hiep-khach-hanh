import { createResultBook } from './MinigameReceipt'
// Pure deterministic World 3D Woodcutting engine (v3.8 "Chem Trung 3 Van Mo An Hien").
// 3 un-numbered randomly angled & staggered breathing wood-grain lines over the 642x492 3D trunk cutout.
// 10 Hoat Luc debited ONLY when all 3 grains are cleaved before 18s timer expires (0 HL on cancel/timeout).

export const WORLD_WOODCUT_HOAT_LUC_COST = 10
const WORLD_WOODCUT_STRIKE_COUNT = 3
export const WORLD_WOODCUT_STAGE_WIDTH = 642
export const WORLD_WOODCUT_STAGE_HEIGHT = 492
export const WORLD_WOODCUT_TIME_LIMIT_MS = 18_000
const WORLD_WOODCUT_MIN_VISIBLE_ALPHA = 0.22
export const WORLD_WOODCUT_MIN_YIELD = 8
export const WORLD_WOODCUT_MAX_YIELD = 10
const WORLD_TREE_RESPAWN_MIN_SEC = 0
const WORLD_TREE_RESPAWN_MAX_SEC = 0
const WORLD_TREE_ANTISTUCK_RADIUS_M = 0.85

export type WorldWoodcutGrade = 'pass' | 'good' | 'perfect'
export type WorldWoodcutSessionStatus = 'ready' | 'chopping' | 'completed' | 'failed' | 'cancelled'

const PROTECTED_STORY_TREE_IDS: ReadonlySet<string> = new Set([
  'story_sacred_peach_tree',
  'story_ancient_bodhi_tree',
  'story_wudang_immortal_pine',
])

export function isProtectedStoryTreeId(treeId: string | null | undefined): boolean {
  return Boolean(treeId && PROTECTED_STORY_TREE_IDS.has(treeId))
}

function clampUnit01(raw: number): number {
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

export function resolveWoodcutYieldByGrade(grade: WorldWoodcutGrade): 8 | 9 | 10 {
  if (grade === 'perfect') return 10
  if (grade === 'good') return 9
  return 8
}

export function rollWoodcutYieldQty(rng: () => number): 8 | 9 | 10 {
  const pick = Math.floor(clampUnit01(rng()) * 3)
  return pick <= 0 ? 8 : pick === 1 ? 9 : 10
}

export function rollWorldTreeRespawnSec(rng: () => number): number {
  return WORLD_TREE_RESPAWN_MIN_SEC + clampUnit01(rng()) * (WORLD_TREE_RESPAWN_MAX_SEC - WORLD_TREE_RESPAWN_MIN_SEC)
}

export function canRespawnFelledTree(input: {
  readonly elapsedRespawnSec: number
  readonly respawnDurationSec: number
  readonly heroDistFromTrunkM: number
}): boolean {
  if (input.elapsedRespawnSec + 1e-6 < input.respawnDurationSec) return false
  return input.heroDistFromTrunkM > WORLD_TREE_ANTISTUCK_RADIUS_M
}

export interface WorldWoodcutGrainLine {
  readonly index: 0 | 1 | 2
  readonly centerX: number
  readonly centerY: number
  readonly angleRad: number
  readonly lengthPx: number
  readonly phaseOffsetRad: number
  readonly breathSpeedRadPerSec: number
  readonly cleaved: boolean
}

export interface WorldWoodcutSlashInput {
  readonly startX: number
  readonly startY: number
  readonly endX: number
  readonly endY: number
}

export interface WorldWoodcutSlashResult {
  readonly hit: boolean
  readonly grainIndex: number | null
  readonly receipt?: WorldWoodcutSnapshot
  readonly newlyCompleted: boolean
}

export interface WorldWoodcutSnapshot {
  readonly treeId: string
  readonly status: WorldWoodcutSessionStatus
  readonly elapsedMs: number
  readonly remainingMs: number
  readonly progress01: number
  readonly strikesCompleted: number
  readonly totalStrikes: number
  readonly mistakes: number
  readonly estimatedGrade: WorldWoodcutGrade
  readonly grains: readonly WorldWoodcutGrainLine[]
}

export interface WorldWoodcutSession {
  getSnapshot(): WorldWoodcutSnapshot
  start(): WorldWoodcutSnapshot
  step(dtMs: number): { readonly snapshot: WorldWoodcutSnapshot; readonly newlyTriggeredStrikes: number }
  slash(input: WorldWoodcutSlashInput): WorldWoodcutSlashResult
  cancel(): WorldWoodcutSnapshot
}

export function computeGrainVisibilityAlpha(grain: WorldWoodcutGrainLine, elapsedMs: number): number {
  if (grain.cleaved) return 1
  const sec = Math.max(0, elapsedMs) / 1000
  const wave01 = 0.5 + 0.5 * Math.sin(sec * grain.breathSpeedRadPerSec + grain.phaseOffsetRad)
  return 0.08 + 0.76 * wave01
}

function generateRandomGrainLines(rng: () => number): WorldWoodcutGrainLine[] {
  const bandYs = [146, 246, 346]
  const order = [0, 1, 2].sort(() => clampUnit01(rng()) - 0.5)
  const grains: WorldWoodcutGrainLine[] = []
  let prevAngle = 99
  for (let i = 0; i < 3; i += 1) {
    const slotY = bandYs[order[i]!]! + (clampUnit01(rng()) - 0.5) * 32
    const cx = 258 + clampUnit01(rng()) * 126
    let angle = (clampUnit01(rng()) * 2 - 1) * 1.02
    if (Math.abs(angle - prevAngle) < 0.34) angle = angle >= 0 ? angle - 0.58 : angle + 0.58
    prevAngle = angle
    grains.push({
      index: i as 0 | 1 | 2,
      centerX: Math.round(cx),
      centerY: Math.round(slotY),
      angleRad: Number(angle.toFixed(4)),
      lengthPx: Math.round(156 + clampUnit01(rng()) * 28),
      phaseOffsetRad: Number(((i * 2.094) + clampUnit01(rng()) * 0.75).toFixed(4)),
      breathSpeedRadPerSec: Number((1.9 + clampUnit01(rng()) * 0.65).toFixed(4)),
      cleaved: false,
    })
  }
  return grains
}
function matchesGrainSlash(grain: WorldWoodcutGrainLine, slash: WorldWoodcutSlashInput, elapsedMs: number): number | null {
  if (grain.cleaved || computeGrainVisibilityAlpha(grain, elapsedMs) < WORLD_WOODCUT_MIN_VISIBLE_ALPHA) return null
  const dx = slash.endX - slash.startX
  const dy = slash.endY - slash.startY
  const slashLen = Math.hypot(dx, dy)
  if (slashLen < 56) return null
  const ux = Math.cos(grain.angleRad)
  const uy = Math.sin(grain.angleRad)
  const cosAngle = Math.abs((dx * ux + dy * uy) / slashLen)
  if (cosAngle < Math.cos((26 * Math.PI) / 180)) return null
  const midX = (slash.startX + slash.endX) * 0.5 - grain.centerX
  const midY = (slash.startY + slash.endY) * 0.5 - grain.centerY
  const perpDist = Math.abs(-midX * uy + midY * ux)
  const alongCenter = Math.abs(midX * ux + midY * uy)
  if (perpDist > 34 || alongCenter > grain.lengthPx * 0.52) return null
  const p0 = (slash.startX - grain.centerX) * ux + (slash.startY - grain.centerY) * uy
  const p1 = (slash.endX - grain.centerX) * ux + (slash.endY - grain.centerY) * uy
  if (Math.abs(p1 - p0) < grain.lengthPx * 0.46) return null
  return perpDist
}

function resolveGradeFromMistakes(mistakes: number): WorldWoodcutGrade {
  return mistakes <= 0 ? 'perfect' : mistakes === 1 ? 'good' : 'pass'
}

export function createWorldWoodcutSession(
  treeId: string,
  options?: { readonly random?: () => number; readonly autoStart?: boolean },
): WorldWoodcutSession {
  const rng = options?.random ?? (() => Math.random())
  let status: WorldWoodcutSessionStatus = options?.autoStart ? 'chopping' : 'ready'
  let elapsedMs = 0
  let mistakes = 0
  let strikesCompleted = 0
  const grains = generateRandomGrainLines(rng)

  const buildSnapshot = (): WorldWoodcutSnapshot => ({
    treeId,
    status,
    elapsedMs,
    remainingMs: Math.max(0, WORLD_WOODCUT_TIME_LIMIT_MS - elapsedMs),
    progress01: strikesCompleted / WORLD_WOODCUT_STRIKE_COUNT,
    strikesCompleted,
    totalStrikes: WORLD_WOODCUT_STRIKE_COUNT,
    mistakes,
    estimatedGrade: resolveGradeFromMistakes(mistakes),
    grains: grains.map((g) => ({ ...g })),
  })

  return {
    getSnapshot: buildSnapshot,
    start() {
      if (status === 'ready') status = 'chopping'
      return buildSnapshot()
    },
    step(dtMs: number) {
      if (status !== 'chopping') return { snapshot: buildSnapshot(), newlyTriggeredStrikes: 0 }
      elapsedMs = Math.min(WORLD_WOODCUT_TIME_LIMIT_MS, elapsedMs + Math.max(0, Number.isFinite(dtMs) ? dtMs : 0))
      if (elapsedMs >= WORLD_WOODCUT_TIME_LIMIT_MS && strikesCompleted < WORLD_WOODCUT_STRIKE_COUNT) status = 'failed'
      return { snapshot: buildSnapshot(), newlyTriggeredStrikes: 0 }
    },
    slash(input: WorldWoodcutSlashInput): WorldWoodcutSlashResult {
      if (status !== 'chopping') return { hit: false, grainIndex: null, newlyCompleted: false }
      let bestIdx = -1
      let bestDist = Infinity
      for (let i = 0; i < grains.length; i += 1) {
        const dist = matchesGrainSlash(grains[i]!, input, elapsedMs)
        if (dist !== null && dist < bestDist) { bestDist = dist; bestIdx = i }
      }
      if (bestIdx < 0) {
        mistakes += 1
        return { hit: false, grainIndex: null, newlyCompleted: false }
      }
      grains[bestIdx] = { ...grains[bestIdx]!, cleaved: true }
      strikesCompleted += 1
      if (strikesCompleted >= WORLD_WOODCUT_STRIKE_COUNT) status = 'completed'
      return { hit: true, grainIndex: bestIdx, newlyCompleted: status === 'completed',
        ...(status === 'completed' ? { receipt: results.finish(grains, buildSnapshot())! } : {}) }
    },
    cancel() {
      if (status === 'ready' || status === 'chopping') status = 'cancelled'
      return buildSnapshot()
    },
  }
}

const results = createResultBook<WorldWoodcutSnapshot>()
export const consumeWorldWoodcutResult = results.consume
