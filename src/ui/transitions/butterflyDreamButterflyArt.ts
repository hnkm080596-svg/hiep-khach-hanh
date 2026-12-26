// Pure PixelFX-inspired delicate small spirit butterfly renderer (960x540 native grid),
// radial light-streak convergence, 4-point pixel stars, and dust-to-butterfly / butterfly-to-dust light core.

export interface ButterflyWanderState {
  readonly cx: number
  readonly cy: number
  readonly wingFold: number
  readonly bankDir: number
  readonly scale01: number
}

const FORE_POLY: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [3, -6], [8, -11], [13, -12.5], [16.5, -10.5], [16.5, -6], [13, -1.5], [7, 1], [2, 1.5],
]
const HIND_POLY: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [6, 1.5], [11, 4], [12.5, 8.5], [10.5, 12.5], [6.5, 13.5], [3, 11], [0.5, 6],
]
const FSPOTS: ReadonlyArray<readonly [number, number]> = [
  [13.2, -10.2], [15.2, -8.4], [14.6, -5.6], [11.6, -11.4],
]

const PALETTE: ReadonlyArray<readonly [number, number, number]> = [
  [12, 18, 42],
  [26, 46, 102],
  [42, 88, 176],
  [68, 148, 232],
  [116, 212, 255],
  [192, 244, 255],
  [255, 255, 255],
]
const GOLD_EYE: readonly [number, number, number] = [255, 198, 86]
const LOOP_DUR = 3.1
const FLAP_BURSTS: ReadonlyArray<readonly [number, number]> = [[0, 0.95], [1.48, 2.52]]
// Delicate critter scale on 960x540: ~10px per wing (~20 canvas px = ~40 screen px total open wingspan on 1080p)
const WING_UNIT_SCALE = 0.56

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)

function pointInPoly(pts: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!
    const [xj, yj] = pts[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function polyEdgeDist(pts: ReadonlyArray<readonly [number, number]>, x: number, y: number): number {
  let best = Infinity
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j]!, [bx, by] = pts[i]!
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1
    const u = clamp01(((x - ax) * dx + (y - ay) * dy) / l2)
    best = Math.min(best, Math.hypot(ax + dx * u - x, ay + dy * u - y))
  }
  return best
}

function resolveForewingTipRgb(u: number, v: number, r: number): readonly [number, number, number] | null {
  if (u + v * -0.45 <= 14.2 && !(r > 12.5 && v < -4)) return null
  for (const [sx, sy] of FSPOTS) {
    if (Math.hypot(u - sx, v - sy) < 1.35) return PALETTE[6]!
  }
  return PALETTE[0]!
}

function resolveHindwingEyeRgb(e: number, r: number, ang: number, u: number, v: number): readonly [number, number, number] | null {
  if (e < 1.9 && r > 8) return Math.sin(ang * 10) > 0.45 ? PALETTE[5]! : PALETTE[1]!
  const d = Math.hypot(u - 7.6, v - 9.4)
  if (d < 1.1) return PALETTE[6]!
  if (d < 2.2) return GOLD_EYE
  return null
}

function resolveWingRgb(hind: boolean, u: number, v: number): readonly [number, number, number] {
  const e = polyEdgeDist(hind ? HIND_POLY : FORE_POLY, u, v)
  if (e < 1.15) return PALETTE[1]!
  const r = Math.hypot(u, v), ang = Math.atan2(v, u)
  const special = hind ? resolveHindwingEyeRgb(e, r, ang, u, v) : resolveForewingTipRgb(u, v, r)
  if (special) return special
  if (r < 3.5) return PALETTE[3]!
  if (!hind && e < 2.8 && v < -2.5) return PALETTE[5]!
  return PALETTE[4]!
}

function computeButterflyWingFold(timeSec: number): number {
  const t = ((timeSec % LOOP_DUR) + LOOP_DUR) % LOOP_DUR
  for (const [a, b] of FLAP_BURSTS) {
    if (t >= a && t < b) {
      const beats = Math.round((b - a) * 6.5)
      const ph = ((t - a) / (b - a)) * beats
      return 0.15 + 0.85 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2))
    }
  }
  return 0.95
}

export function evaluateButterflyWander(input: {
  readonly timeSec: number; readonly width: number; readonly height: number
  readonly originNx: number; readonly originNy: number; readonly destNx: number; readonly destNy: number
  readonly emerge01: number; readonly converge01: number; readonly scale01?: number
}): ButterflyWanderState {
  const t = input.timeSec
  const ox = input.originNx * input.width, oy = input.originNy * input.height - 10
  const dx = input.destNx * input.width, dy = input.destNy * input.height - 10
  const roamAmpX = input.width * 0.16, roamAmpY = input.height * 0.13
  const loopT = ((t % LOOP_DUR) + LOOP_DUR) % LOOP_DUR
  let flapLift = 0
  for (const [s, e] of FLAP_BURSTS) {
    if (loopT >= s && loopT <= e) flapLift -= 7 * Math.sin(Math.PI * ((loopT - s) / (e - s)))
  }
  const wanderX = input.width * 0.5 + Math.sin(t * 1.12) * roamAmpX + Math.sin(t * 2.55 + 0.8) * (roamAmpX * 0.22)
  const wanderY = input.height * 0.47 + Math.sin(t * 1.68 + 0.45) * roamAmpY + Math.cos(t * 0.82) * (roamAmpY * 0.25) + flapLift
  const roamBlend = clamp01(input.emerge01)
  const easeR = roamBlend * roamBlend * (3 - 2 * roamBlend)
  const midX = ox + (wanderX - ox) * easeR, midY = oy + (wanderY - oy) * easeR
  const c = clamp01(input.converge01), easeC = c * c * (3 - 2 * c)
  return {
    cx: midX + (dx - midX) * easeC,
    cy: midY + (dy - midY) * easeC,
    wingFold: computeButterflyWingFold(t * (1 + c * 0.5)),
    bankDir: Math.cos(t * 1.12) >= 0 ? 1 : -1,
    scale01: clamp01(input.scale01 ?? 1),
  }
}

export function addGlowPixel(buf: Uint8ClampedArray, w: number, h: number, px: number, py: number, r: number, g: number, b: number, a01: number): void {
  if (px < 0 || py < 0 || px >= w || py >= h || a01 <= 0.004) return
  const idx = (py * w + px) * 4
  buf[idx] = Math.min(255, buf[idx]! + Math.round(r * a01))
  buf[idx + 1] = Math.min(255, buf[idx + 1]! + Math.round(g * a01))
  buf[idx + 2] = Math.min(255, buf[idx + 2]! + Math.round(b * a01))
}

function writePix1x1(buf: Uint8ClampedArray, w: number, h: number, px: number, py: number, rgb: readonly [number, number, number], a01: number): void {
  if (px < 0 || py < 0 || px >= w || py >= h || a01 <= 0.01) return
  const idx = (py * w + px) * 4
  buf[idx] = Math.round(buf[idx]! * (1 - a01) + rgb[0] * a01)
  buf[idx + 1] = Math.round(buf[idx + 1]! * (1 - a01) + rgb[1] * a01)
  buf[idx + 2] = Math.round(buf[idx + 2]! * (1 - a01) + rgb[2] * a01)
}

function stampDelicateHaloAndDust(
  buf: Uint8ClampedArray, w: number, h: number, cx: number, cy: number,
  state: ButterflyWanderState, timeSec: number, alpha: number,
): void {
  const wf = Math.max(0.15, state.wingFold)
  const glowR = Math.max(4, Math.round((9 + 3 * wf) * state.scale01))
  const glowStrength = alpha * (0.18 + 0.12 * wf)
  for (let gy = -glowR; gy <= glowR; gy += 1) {
    for (let gx = -glowR; gx <= glowR; gx += 1) {
      const d = Math.hypot(gx, gy) / glowR
      if (d < 1) addGlowPixel(buf, w, h, cx + gx, cy + gy, 108, 210, 255, (1 - d) * (1 - d) * glowStrength)
    }
  }
  for (let i = 0; i < 14; i += 1) {
    const age = (timeSec * 0.9 + i * 0.19) % 1.25
    const k = age / 1.25
    const trailA = Math.min(1, k * 6) * (1 - k) * alpha * state.scale01
    if (trailA <= 0.04) continue
    const tx = cx + Math.round(Math.sin(i * 4.1 + timeSec * 2.1) * 7 - state.bankDir * age * 11)
    const ty = cy + Math.round(Math.cos(i * 2.7) * 3 + age * 11 + age * age * 5)
    writePix1x1(buf, w, h, tx, ty, i % 4 === 0 ? GOLD_EYE : PALETTE[5]!, trailA)
  }
}

function stampTinyWingCell(
  buf: Uint8ClampedArray, w: number, h: number, cx: number, cy: number,
  gx: number, gy: number, wf: number, unitScale: number, alpha: number,
): void {
  if (gx === 0) return
  const u = (Math.abs(gx) - 0.6) / (wf * unitScale)
  const v = gy / unitScale
  if (u < 0) return
  const inFore = pointInPoly(FORE_POLY, u, v)
  const inHind = !inFore && pointInPoly(HIND_POLY, u, v)
  if (!inFore && !inHind) return
  let rgb = resolveWingRgb(inHind, u, v)
  if (wf < 0.5) {
    const s = 1 - (0.5 - wf) * 0.75
    rgb = [Math.round(rgb[0] * s), Math.round(rgb[1] * s), Math.round(rgb[2] * s)]
  }
  writePix1x1(buf, w, h, cx + gx, cy + gy, rgb, alpha)
}

export function stampSpiritButterfly(
  buf: Uint8ClampedArray, w: number, h: number, state: ButterflyWanderState, timeSec: number, opacity01: number,
): void {
  const alpha = clamp01(opacity01)
  if (alpha <= 0.01 || state.scale01 <= 0.04) return
  const cx = Math.round(state.cx), cy = Math.round(state.cy)
  const unitScale = WING_UNIT_SCALE * (0.35 + 0.65 * state.scale01)
  const wf = Math.max(0.15, state.wingFold)
  const maxGx = Math.ceil(17 * unitScale), maxGy = Math.ceil(14 * unitScale)
  stampDelicateHaloAndDust(buf, w, h, cx, cy, state, timeSec, alpha)
  for (let gy = -maxGy; gy <= maxGy; gy += 1) {
    for (let gx = -maxGx; gx <= maxGx; gx += 1) {
      stampTinyWingCell(buf, w, h, cx, cy, gx, gy, wf, unitScale, alpha)
    }
  }
  for (let by = -2; by <= 4; by += 1) writePix1x1(buf, w, h, cx, cy + by, by < 1 ? PALETTE[4]! : PALETTE[1]!, alpha)
  writePix1x1(buf, w, h, cx - 2, cy - 4, PALETTE[6]!, alpha * 0.9)
  writePix1x1(buf, w, h, cx + 2, cy - 4, PALETTE[6]!, alpha * 0.9)
}

export function stampPixelStar4(buf: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, armPx: number, a01: number): void {
  if (a01 <= 0.02) return
  const rx = Math.round(cx), ry = Math.round(cy), arm = Math.max(1, Math.round(armPx))
  addGlowPixel(buf, w, h, rx, ry, 255, 255, 255, a01)
  for (let d = 1; d <= arm; d += 1) {
    const f = a01 * (1 - d / (arm + 1))
    addGlowPixel(buf, w, h, rx + d, ry, 190, 245, 255, f)
    addGlowPixel(buf, w, h, rx - d, ry, 190, 245, 255, f)
    addGlowPixel(buf, w, h, rx, ry + d, 190, 245, 255, f)
    addGlowPixel(buf, w, h, rx, ry - d, 190, 245, 255, f)
  }
}
