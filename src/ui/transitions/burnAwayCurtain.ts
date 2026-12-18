// Self-contained 320x180 pixel-art burn-away curtain renderer for Wuxia defeat respawn.
// Closing: superellipse (ux^4 + uy^4)^0.25 + 2-scale FBM ember edge burns inward to #120c0e ink.
// Covered: #120c0e cover smoulders along diagonal ember veins; Opening: center + 2 satellite holes burn out.

export type BurnAwayPhase = 'idle' | 'closing' | 'covered' | 'opening'

export const BURN_CANVAS_W = 320
export const BURN_CANVAS_H = 180
export const BURN_CLOSE_MS = 1150
export const BURN_MIN_HOLD_MS = 520
export const BURN_OPEN_MS = 1150

type Rgb = readonly [number, number, number]

const PIXEL_COUNT = BURN_CANVAS_W * BURN_CANVAS_H
const FIELD_SCALE = 90
const HALO_RANGE = 24
const INK_RGB: Rgb = [18, 12, 14]
const CHAR_RGB: Rgb = [38, 17, 16]
const SCORCH_RGB: Rgb = [46, 24, 16]
const WARM_RGB: Rgb = [255, 162, 50]
const EMBER_RAMP: readonly Rgb[] = [
  [74, 23, 18], [138, 31, 23], [201, 40, 31],
  [242, 86, 29], [255, 138, 42], [255, 194, 61],
  [255, 226, 107], [255, 243, 166], [255, 255, 255],
]

interface ScalarField { readonly f: Float32Array; readonly g: Float32Array; readonly lo: number; readonly hi: number }
interface BurnStaticFields {
  readonly inF: ScalarField
  readonly outF: ScalarField
  readonly heat: Float32Array
  readonly phase: Uint8Array
  readonly fleck: Float32Array
  readonly vein: Float32Array
}

const STATIC_CACHE = new Map<number, BurnStaticFields>()
const IMAGE_DATA_CACHE = new WeakMap<CanvasRenderingContext2D, ImageData>()

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

function rand3(a: number, b: number, c: number): number {
  let h = Math.imul(0x9e3779b9 ^ (a | 0), 0x85ebca6b)
  h = Math.imul((h ^ (h >>> 13)) ^ (b | 0), 0xc2b2ae35)
  h = Math.imul((h ^ (h >>> 16)) ^ (c | 0), 0x85ebca6b)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

function noise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  const top = rand3(ix, iy, seed) + (rand3(ix + 1, iy, seed) - rand3(ix, iy, seed)) * ux
  const bot = rand3(ix, iy + 1, seed) + (rand3(ix + 1, iy + 1, seed) - rand3(ix, iy + 1, seed)) * ux
  return (top + (bot - top) * uy) * 2 - 1
}

function fbm(x: number, y: number, seed: number, octaves: number): number {
  let sum = 0, amp = 0.5, norm = 0, sx = x, sy = y
  for (let o = 0; o < octaves; o += 1) {
    sum += noise2(sx, sy, seed + o * 101) * amp
    norm += amp; sx *= 2.03; sy *= 2.03; amp *= 0.5
  }
  return sum / norm
}

function buildField(evalFn: (x: number, y: number) => number): ScalarField {
  const f = new Float32Array(PIXEL_COUNT), g = new Float32Array(PIXEL_COUNT)
  let lo = Infinity, hi = -Infinity
  for (let y = 0; y < BURN_CANVAS_H; y += 1) {
    for (let x = 0; x < BURN_CANVAS_W; x += 1) {
      const v = evalFn(x + 0.5, y + 0.5)
      f[y * BURN_CANVAS_W + x] = v
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
  }
  for (let y = 0; y < BURN_CANVAS_H; y += 1) {
    const ya = Math.max(0, y - 1), yb = Math.min(BURN_CANVAS_H - 1, y + 1)
    for (let x = 0; x < BURN_CANVAS_W; x += 1) {
      const xa = Math.max(0, x - 1), xb = Math.min(BURN_CANVAS_W - 1, x + 1)
      const gx = (f[y * BURN_CANVAS_W + xb]! - f[y * BURN_CANVAS_W + xa]!) / (xb - xa)
      const gy = (f[yb * BURN_CANVAS_W + x]! - f[ya * BURN_CANVAS_W + x]!) / (yb - ya)
      g[y * BURN_CANVAS_W + x] = 1 / clamp(Math.hypot(gx, gy), 0.45, 3)
    }
  }
  return { f, g, lo, hi }
}

function getStaticFields(seed: number): BurnStaticFields {
  const cached = STATIC_CACHE.get(seed)
  if (cached) return cached
  const s = seed * 13, halfW = BURN_CANVAS_W * 0.5, halfH = BURN_CANVAS_H * 0.5
  const inF = buildField((x, y) => {
    const ux = (x - halfW) / halfW, uy = (y - halfH) / halfH
    const m = Math.pow(ux * ux * ux * ux + uy * uy * uy * uy, 0.25)
    return (1 - m) * FIELD_SCALE + 14 * fbm(x / 44, y / 44, s, 3) + 2.4 * fbm(x / 7, y / 7, s + 9, 2) + 7 * (0.5 - y / BURN_CANVAS_H)
  })
  const ox = halfW + (rand3(s, 1, 5) * 52 - 26), oy = halfH + (rand3(s, 2, 5) * 20 - 14)
  const sats = [-1, 1].map((side, idx) => ({
    x: ox + side * (70 + rand3(s, 10 + idx, 7) * 40),
    y: oy + (rand3(s, 20 + idx, 7) * 80 - 40),
    d: 30 + rand3(s, 30 + idx, 7) * 14,
  }))
  const outF = buildField((x, y) => {
    let v = Math.hypot((x - ox) / halfW, (y - oy) / halfH) * FIELD_SCALE
    for (const sat of sats) v = Math.min(v, sat.d + Math.hypot((x - sat.x) / halfW, (y - sat.y) / halfH) * FIELD_SCALE * 1.15)
    return v + 13 * fbm(x / 40, y / 40, s + 21, 3) + 2.4 * fbm(x / 7, y / 7, s + 33, 2)
  })
  const heat = new Float32Array(PIXEL_COUNT), phase = new Uint8Array(PIXEL_COUNT)
  const fleck = new Float32Array(PIXEL_COUNT), vein = new Float32Array(PIXEL_COUNT)
  for (let i = 0; i < PIXEL_COUNT; i += 1) {
    const x = i % BURN_CANVAS_W, y = (i / BURN_CANVAS_W) | 0
    heat[i] = 0.5 + 0.5 * noise2(x / 13, y / 13, s + 41)
    phase[i] = Math.min(63, Math.floor((0.5 + 0.5 * noise2(x / 23, y / 23, s + 43)) * 64))
    fleck[i] = rand3(x, y, s + 45) < 0.04 ? 9 + 22 * rand3(x, y, s + 47) : 0
    const rx = x * 0.8 + y * 0.6, ry = y * 0.8 - x * 0.6
    vein[i] = Math.min(Math.abs(noise2(rx / 11, ry / 9, s + 61)), Math.abs(noise2(ry / 5.5, rx / 5, s + 63)) * 1.5)
  }
  const built: BurnStaticFields = { inF, outF, heat, phase, fleck, vein }
  STATIC_CACHE.set(seed, built)
  return built
}

function writeRgb(buf: Uint8ClampedArray, o: number, rgb: Rgb, warmBoost: number, alpha = 255): void {
  buf[o] = Math.min(255, rgb[0] + Math.round(WARM_RGB[0] * warmBoost))
  buf[o + 1] = Math.min(255, rgb[1] + Math.round(WARM_RGB[1] * warmBoost))
  buf[o + 2] = Math.min(255, rgb[2] + Math.round(WARM_RGB[2] * warmBoost))
  buf[o + 3] = alpha
}

const pickEmberRgb = (u: number, hv: number): Rgb =>
  u < 0.9 ? (hv > 0.6 ? EMBER_RAMP[8]! : EMBER_RAMP[7]!) : EMBER_RAMP[clamp(7 - Math.floor(u * 1.18), 0, 6)]!

const pickVeinRgb = (hm: number): Rgb => EMBER_RAMP[clamp(1 + Math.floor(hm * 5.2), 1, 6)]!

function renderCoveredVeins(buf: Uint8ClampedArray, fields: BurnStaticFields, progress01: number, clockSec: number): void {
  const p = clamp(progress01, 0, 1), smoulderRadius = 8 + 20 * p, sk = 0.35 + 0.65 * p
  const pulse = 0.85 + 0.15 * Math.sin(clockSec * 6.5)
  const { outF, heat, phase, vein } = fields
  for (let i = 0; i < PIXEL_COUNT; i += 1) {
    const o = i * 4, dist = outF.f[i]! - outF.lo
    if (dist < smoulderRadius) {
      const hv = clamp(heat[i]! + 0.25 * Math.sin(clockSec * 5.5 + (phase[i]! / 63) * 11), 0, 1)
      const hm = (1 - dist / smoulderRadius) * sk * (0.7 + 0.55 * hv) * pulse
      if (vein[i]! < 0.045 + 0.085 * hm) writeRgb(buf, o, pickVeinRgb(hm), 0.36 * hm)
      else writeRgb(buf, o, INK_RGB, 0.22 * hm * hm)
    } else {
      buf[o] = INK_RGB[0]; buf[o + 1] = INK_RGB[1]; buf[o + 2] = INK_RGB[2]; buf[o + 3] = 255
    }
  }
}

function shadeHaloPixel(buf: Uint8ClampedArray, o: number, e: number, inPhase: boolean): void {
  if (e <= -HALO_RANGE) { buf[o + 3] = 0; return }
  const u = 1 + e / HALO_RANGE
  const haloAlpha = Math.round(clamp(u * u * (inPhase ? 175 : 135), 0, 220))
  writeRgb(buf, o, inPhase && e > -3 ? SCORCH_RGB : WARM_RGB, u * 0.35, haloAlpha)
}

function shadeCoveredPixel(
  buf: Uint8ClampedArray,
  fields: BurnStaticFields,
  i: number,
  e: number,
  s: number,
  smoulderFade: number,
  clockSec: number,
  frontPixels: number[],
): void {
  const o = i * 4
  const hv = clamp(fields.heat[i]! + 0.28 * Math.sin(clockSec * 5.5 + (fields.phase[i]! / 63) * 11), 0, 1)
  const th = 0.6 + 0.6 * hv, u = s / th
  if (u < 6.4) {
    if (u < 1.0) frontPixels.push(i)
    writeRgb(buf, o, pickEmberRgb(u, hv), u < 4.6 ? 0.35 * (1 - u / 4.6) : 0)
    return
  }
  const outDist = fields.outF.f[i]! - fields.outF.lo
  if (smoulderFade > 0 && outDist < 28) {
    const hm = (1 - outDist / 28) * smoulderFade * (0.7 + 0.5 * hv)
    if (fields.vein[i]! < 0.045 + 0.08 * hm) { writeRgb(buf, o, pickVeinRgb(hm), 0.3 * hm); return }
  }
  const fleckReach = fields.fleck[i]! * (0.8 + 0.4 * hv)
  if (fleckReach > 0 && s < fleckReach && Math.sin(clockSec * 13 + fields.phase[i]! * 1.7) > -0.45) {
    const fv = clamp((s - 6.4 * th) / Math.max(1, fleckReach - 6.4 * th), 0, 1)
    writeRgb(buf, o, EMBER_RAMP[clamp(4 - Math.floor(fv * 3.5), 1, 4)]!, 0.2 * (1 - fv))
    return
  }
  writeRgb(buf, o, u < 8.0 ? CHAR_RGB : INK_RGB, e < 22 ? 0.18 * (1 - e / 22) ** 2 : 0)
}

function stampFrontFlames(buf: Uint8ClampedArray, frontPixels: readonly number[], clockSec: number, seed: number): void {
  for (let idx = 0; idx < frontPixels.length; idx += 3) {
    const i = frontPixels[idx]!, x = i % BURN_CANVAS_W, y = (i / BURN_CANVAS_W) | 0
    const h = 2 + Math.floor(rand3(x, y >> 2, seed + 53) * 6 * (0.65 + 0.35 * Math.sin(clockSec * 12 + x * 0.4)))
    for (let r = 1; r <= h; r += 1) {
      const py = y - r
      if (py < 0) break
      const u = r / h
      const rgb = u < 0.35 ? EMBER_RAMP[7]! : u < 0.7 ? EMBER_RAMP[4]! : EMBER_RAMP[2]!
      writeRgb(buf, (py * BURN_CANVAS_W + x) * 4, rgb, 0.15, Math.round((1 - u * 0.55) * 255))
    }
  }
}

function renderBurnEdgePass(
  buf: Uint8ClampedArray,
  fields: BurnStaticFields,
  inPhase: boolean,
  progress01: number,
  clockSec: number,
  seed: number,
): void {
  const p = clamp(progress01, 0, 1), field = inPhase ? fields.inF : fields.outF
  const k = inPhase
    ? field.lo - 8 + (field.hi - field.lo + 24) * Math.pow(p, 1.25)
    : field.lo - 4 + (field.hi - field.lo + 32) * (1 - (1 - p) * (1 - p))
  const smoulderFade = !inPhase && p < 0.35 ? 1 - p / 0.35 : 0
  const frontPixels: number[] = []
  for (let i = 0; i < PIXEL_COUNT; i += 1) {
    const e = inPhase ? k - field.f[i]! : field.f[i]! - k
    if (e < 0) shadeHaloPixel(buf, i * 4, e, inPhase)
    else shadeCoveredPixel(buf, fields, i, e, e * field.g[i]!, smoulderFade, clockSec, frontPixels)
  }
  stampFrontFlames(buf, frontPixels, clockSec, seed)
}

export function renderBurnAwayFrame(rgba: Uint8ClampedArray, phase: BurnAwayPhase, progress01: number, clockSec: number, seed = 3): void {
  if (phase === 'idle') { rgba.fill(0); return }
  const fields = getStaticFields(seed)
  if (phase === 'covered') { renderCoveredVeins(rgba, fields, progress01, clockSec); return }
  renderBurnEdgePass(rgba, fields, phase === 'closing', progress01, clockSec, seed)
}

export function drawBurnAwayToCanvas(canvas: HTMLCanvasElement, phase: BurnAwayPhase, progress01: number, clockSec: number, seed = 3): void {
  if (canvas.width !== BURN_CANVAS_W) canvas.width = BURN_CANVAS_W
  if (canvas.height !== BURN_CANVAS_H) canvas.height = BURN_CANVAS_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  let img = IMAGE_DATA_CACHE.get(ctx)
  if (!img || img.width !== BURN_CANVAS_W || img.height !== BURN_CANVAS_H) {
    img = ctx.createImageData(BURN_CANVAS_W, BURN_CANVAS_H)
    IMAGE_DATA_CACHE.set(ctx, img)
  }
  renderBurnAwayFrame(img.data, phase, progress01, clockSec, seed)
  ctx.putImageData(img, 0, 0)
}
