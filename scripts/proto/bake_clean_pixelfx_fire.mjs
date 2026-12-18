#!/usr/bin/env node
// Bake 4 clean flame-only animated PixelFX WebP sprite sheets flat into public/assets/hd2d/fx/,
// update fx-manifest.json, and render a visual contact sheet for inspection.
// Adapted from patch-gg/pixelfx (MIT) & Sprite Fusion open-source fire (MIT, Hugo Duprez).

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const DEFAULT_CONTACT_PATH =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pixelfx_clean_fire_contact_sheet.png'

const TAU = Math.PI * 2
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const wrap = (x, m) => {
  const r = x % m
  return r < 0 ? r + m : r === 0 ? 0 : r
}

// ---------------------------------------------------------------------------
// Deterministic PRNG & Periodic Noise (MIT, patch-gg/pixelfx)
// ---------------------------------------------------------------------------

function hash(...ns) {
  let h = 0x9e3779b9
  for (const n of ns) {
    h = Math.imul(h ^ (n | 0), 0x85ebca6b)
    h ^= h >>> 13
    h = Math.imul(h, 0xc2b2ae35)
    h ^= h >>> 16
  }
  return h >>> 0
}

const rand = (...ns) => hash(...ns) / 4294967296

class Rng {
  constructor(seed = 1) {
    this.s = seed >>> 0 || 1
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  range(a, b) {
    return a + (b - a) * this.next()
  }
  int(a, b) {
    return Math.floor(this.range(a, b + 1))
  }
  chance(p) {
    return this.next() < p
  }
}

const rng = (...ns) => new Rng(hash(...ns))

function pnoise(x, period, seed = 0) {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  const a = rand(wrap(i, period), seed)
  const b = rand(wrap(i + 1, period), seed)
  return (a + (b - a) * u) * 2 - 1
}

function noiseFor(D) {
  return (tt, rate, seed = 0, off = 0) => {
    const P = Math.max(2, Math.round(rate * D))
    return pnoise((wrap(tt, D) / D) * P + off, P, seed)
  }
}

function looped(t, D, count, seed, make, draw) {
  for (let i = 0; i < count; i += 1) {
    const r = rng(seed, i)
    const born = r.next() * D
    const q = make(r, i)
    for (let age = wrap(t - born, D); age < q.life; age += D) {
      draw(q, age, i)
    }
  }
}

// ---------------------------------------------------------------------------
// Colors & Pixel Buffer Painter (MIT, patch-gg/pixelfx)
// ---------------------------------------------------------------------------

const rgb = (r, g, b) => ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0
const red = (c) => c & 255
const green = (c) => (c >>> 8) & 255
const blue = (c) => (c >>> 16) & 255

function hex(h) {
  if (typeof h === 'number') return h >>> 0
  let s = h.replace('#', '')
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2]
  const v = parseInt(s.slice(0, 6), 16)
  return rgb((v >> 16) & 255, (v >> 8) & 255, v & 255)
}

function mix(a, b, t) {
  const k = clamp(t)
  return rgb(
    red(a) + (red(b) - red(a)) * k,
    green(a) + (green(b) - green(a)) * k,
    blue(a) + (blue(b) - blue(a)) * k,
  )
}

function fit(list, n) {
  const r = list.map(hex)
  if (r.length === n) return r
  return Array.from({ length: n }, (_, i) => r[Math.round((i * (r.length - 1)) / Math.max(1, n - 1))])
}

const WHITE = hex('#ffffff')
const SMOKE_RAMP = ['#8c7d82', '#6f6470', '#544b57', '#3c3642', '#28232d'].map(hex)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

function createFrame(w, h) {
  return { w, h, color: new Uint32Array(w * h), light: new Uint32Array(w * h) }
}

function clearFrame(f) {
  f.color.fill(0)
  f.light.fill(0)
}

class Painter {
  constructor(frame) {
    this.w = frame.w
    this.h = frame.h
    this.C = frame.color
    this.L = frame.light
    this.tx = 0
    this.ty = 0
  }
  place(x, y) {
    this.tx = x
    this.ty = y
    return this
  }
  toX(x) {
    return this.tx + x
  }
  toY(y) {
    return this.ty + y
  }
  cellX(x) {
    return Math.floor(this.toX(Math.floor(x) + 0.5))
  }
  cellY(y) {
    return Math.floor(this.toY(Math.floor(y) + 0.5))
  }
  put(sx, sy, c, a = 1) {
    if (!c) return
    if (a < 1 && a <= BAYER[((sy & 3) << 2) | (sx & 3)]) return
    if (sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) return
    this.C[sy * this.w + sx] = c >>> 0
  }
  add(sx, sy, c, k = 1) {
    if (k <= 0.004 || sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) return
    const i = sy * this.w + sx
    const d = this.L[i]
    const r = Math.min(255, (d & 255) + (c & 255) * k) | 0
    const g = Math.min(255, ((d >>> 8) & 255) + ((c >>> 8) & 255) * k) | 0
    const b = Math.min(255, ((d >>> 16) & 255) + ((c >>> 16) & 255) * k) | 0
    this.L[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
  }
  blendPx(sx, sy, c, a) {
    if (!c || a <= 0.004 || sx < 0 || sy < 0 || sx >= this.w || sy >= this.h) return
    const i = sy * this.w + sx
    const d = this.C[i]
    const da = (d >>> 24) / 255
    const oa = a + da * (1 - a)
    const k = a / oa
    const ch = (s) => (((c >>> s) & 255) * k + ((d >>> s) & 255) * (1 - k)) & 255
    this.C[i] = ((((oa * 255) & 255) << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0
  }
  blend(x, y, c, a) {
    this.blendPx(this.cellX(x), this.cellY(y), c, a)
  }
  px(x, y, c) {
    this.put(this.cellX(x), this.cellY(y), c, 1)
  }
  dot(x, y, c, a = 1) {
    if (a > 0) this.put(this.cellX(x), this.cellY(y), c, a)
  }
  line(x0, y0, x1, y1, c, a = 1) {
    let sx = this.cellX(x0)
    let sy = this.cellY(y0)
    const ex = this.cellX(x1)
    const ey = this.cellY(y1)
    const dx = Math.abs(ex - sx)
    const dy = -Math.abs(ey - sy)
    const stepx = sx < ex ? 1 : -1
    const stepy = sy < ey ? 1 : -1
    let err = dx + dy
    for (;;) {
      this.put(sx, sy, c, a)
      if (sx === ex && sy === ey) break
      const e2 = 2 * err
      if (e2 >= dy) {
        err += dy
        sx += stepx
      }
      if (e2 <= dx) {
        err += dx
        sy += stepy
      }
    }
  }
  glow(x, y, r, c, k = 0.5) {
    if (r < 1 || k <= 0.004) return
    const cx = this.toX(x)
    const cy = this.toY(y)
    const x0 = Math.floor(cx - r)
    const x1 = Math.ceil(cx + r)
    const y0 = Math.floor(cy - r)
    const y1 = Math.ceil(cy + r)
    for (let sy = y0; sy <= y1; sy += 1) {
      const dy = (sy + 0.5 - cy) / r
      for (let sx = x0; sx <= x1; sx += 1) {
        const dx = (sx + 0.5 - cx) / r
        const d = dx * dx + dy * dy
        if (d >= 1) continue
        const f = 1 - Math.sqrt(d)
        this.add(sx, sy, c, f * f * k)
      }
    }
  }
}

function composite(f) {
  const out = new Uint8ClampedArray(f.w * f.h * 4)
  const C = f.color
  const L = f.light
  for (let i = 0; i < f.w * f.h; i += 1) {
    const c = C[i]
    const l = L[i] & 0xffffff
    const ca = c >>> 24
    let r = c & 255
    let g = (c >>> 8) & 255
    let b = (c >>> 16) & 255
    let a = ca
    if (l) {
      const lr = l & 255
      const lg = (l >>> 8) & 255
      const lb = (l >>> 16) & 255
      if (a < 255) {
        const pa = a / 255
        const pr = r * pa + lr
        const pg = g * pa + lg
        const pb = b * pa + lb
        const na = Math.min(1, Math.max(pa, Math.max(lr, lg, lb) / 255))
        if (na > 0) {
          r = Math.min(255, pr / na)
          g = Math.min(255, pg / na)
          b = Math.min(255, pb / na)
          a = na * 255
        }
      } else {
        r = Math.min(255, r + lr)
        g = Math.min(255, g + lg)
        b = Math.min(255, b + lb)
      }
    }
    const j = i * 4
    out[j] = r
    out[j + 1] = g
    out[j + 2] = b
    out[j + 3] = a
  }
  return out
}

function upscaleNearest(rgba, w, h, k) {
  if (k === 1) return rgba
  const out = new Uint8ClampedArray(w * k * h * k * 4)
  const src = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h)
  const dst = new Uint32Array(out.buffer)
  for (let y = 0; y < h * k; y += 1) {
    const sy = (y / k) | 0
    for (let x = 0; x < w * k; x += 1) {
      dst[y * w * k + x] = src[sy * w + ((x / k) | 0)]
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// Fire Primitives (Flame, Smoke, Embers, Sparks - No Props, No Floor Halo)
// ---------------------------------------------------------------------------

const hotFirst = (F) => [...F].reverse()
const LAYERS = [
  [1, 1, 6],
  [0.76, 0.86, 4],
  [0.54, 0.68, 2],
  [0.3, 0.42, 0],
]
const BIG_LAYERS = [
  [1, 1, 6],
  [0.82, 0.9, 5],
  [0.64, 0.78, 4],
  [0.46, 0.62, 3],
  [0.26, 0.42, 1],
  [0.12, 0.22, 0],
]
const WARM_LAYERS = [
  [1, 1, 6],
  [0.78, 0.88, 5],
  [0.54, 0.7, 3],
  [0.28, 0.44, 2],
]
const BACK_LAYERS = [
  [1, 1, 7],
  [0.76, 0.86, 5],
  [0.54, 0.68, 3],
  [0.3, 0.42, 2],
]
const CALM_LAYERS = [
  [1, 1, 5],
  [0.82, 0.88, 3],
  [0.62, 0.74, 2],
  [0.4, 0.56, 1],
  [0.2, 0.34, 0],
]

function flameTongueLayer(p, x, y, h, w, sx, N, n, col, lw, lh, jit = 0.5, wob = 1.1, tipExp = 0.85, baseJitScale = 1) {
  if (h < 1) return
  const L = h * lh
  for (let r = 0; r <= L; r += 1) {
    const u = r / Math.max(1, L)
    const jScale = baseJitScale < 1 ? baseJitScale + (1 - baseJitScale) * Math.min(1, r / 3) : 1
    const half = w * lw * Math.pow(1 - u, tipExp) * Math.min(1, (r + 1.5) / 3.5) + N(9, n, r * 0.45) * jit * jScale
    if (half < 0.28) continue
    const cx = x + sx * u * u * lh + N(4, n + 7, r * 0.2) * u * wob
    const Y = Math.round(y - r)
    for (let px = Math.round(cx - half), x1 = Math.round(cx + half); px <= x1; px += 1) {
      p.px(px, Y, col)
    }
  }
}

function flameTongue(p, x, y, h, w, sx, N, n, H, layers = LAYERS, jit = 0.5, wob = 1.1, tipExp = 0.85, baseJitScale = 1) {
  if (h < 1) return
  for (const [lw, lh, ri] of layers) {
    flameTongueLayer(p, x, y, h, w, sx, N, n, H[ri], lw, lh, jit, wob, tipExp, baseJitScale)
  }
}

function flameCrownBase(p, cx, cy, rx, ry, lift, N, seed, H, fl) {
  const x0 = Math.floor(cx - rx - 1)
  const x1 = Math.ceil(cx + rx + 1)
  const y0 = Math.floor(cy - ry - lift - 1)
  const y1 = Math.ceil(cy + ry + 1)
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const nx = (x - cx) / rx
      const curveY = cy - lift * Math.min(1, nx * nx)
      const jit = N(9, seed, x * 0.65 + y * 0.4) * 0.28
      const dy = (y - curveY) / ry
      const d = nx * nx + dy * dy + jit
      if (d > 1) continue
      let c = H[6]
      if (d < 0.2 * fl) c = H[3]
      else if (d < 0.52 * fl) c = H[4]
      else if (d < 0.8) c = H[5]
      p.px(x, y, c)
    }
  }
}

function solid(p, x, y, r, c) {
  if (r < 0.6) return p.px(x, y, c)
  const cx = p.toX(x)
  const cy = p.toY(y)
  const r2 = r * r
  for (let sy = Math.floor(cy - r); sy <= Math.ceil(cy + r); sy += 1) {
    const dy = sy + 0.5 - cy
    const s2 = r2 - dy * dy
    if (s2 < 0) continue
    const s = Math.sqrt(s2)
    for (let sx = Math.ceil(cx - s - 0.5); sx <= Math.floor(cx + s - 0.5); sx += 1) {
      p.put(sx, sy, c, 1)
    }
  }
}

function soft(p, x, y, r, c, a) {
  if (a <= 0.004) return
  if (r < 0.5) return p.blend(x, y, c, a)
  const cx = p.toX(x)
  const cy = p.toY(y)
  const r2 = r * r
  for (let sy = Math.floor(cy - r); sy <= Math.ceil(cy + r); sy += 1) {
    const dy = sy + 0.5 - cy
    const s2 = r2 - dy * dy
    if (s2 < 0) continue
    const s = Math.sqrt(s2)
    for (let sx = Math.ceil(cx - s - 0.5); sx <= Math.floor(cx + s - 0.5); sx += 1) {
      p.blendPx(sx, sy, c, a)
    }
  }
}

function firePuff(p, x, y, k, size, frac, H, glowK = 0.14) {
  const age = 1 - k
  const n = H.length
  const heat = Math.min(0.999, Math.pow(age, 0.62) + frac * 0.1)
  const idx = Math.min(n - 2, Math.floor(heat * (n - 1)))
  const r = size * (0.55 + 0.45 * Math.min(1, age * 7)) * (1 - age * 0.55)
  const c = H[idx]
  if (idx >= n - 2) {
    soft(p, x, y, r, c, Math.min(1, k * 3) * 0.85)
    return
  }
  solid(p, x, y, r, H[Math.min(n - 1, idx + 2)])
  solid(p, x - r * 0.16, y - r * 0.22, r * 0.78, c)
  if (r > 1.6) solid(p, x, y - r * 0.9, r * 0.42, c)
  if (idx <= 3 && r > 1.8) solid(p, x - r * 0.28, y - r * 0.34, r * 0.36, H[Math.max(0, idx - 1)])
  if (idx < 6) p.glow(x, y, r * 1.8 + 1.5, c, glowK * k)
}

function lick(p, x, y, k, s, H) {
  const r = s * (0.4 + 0.6 * k)
  solid(p, x, y, r + 0.6, k > 0.5 ? H[5] : H[6])
  if (k > 0.35) solid(p, x, y - 0.3, r * 0.6, k > 0.7 ? H[2] : H[4])
}

const rampAt = (r, t) => r[Math.min(r.length - 1, Math.max(0, Math.floor(t * r.length)))]

function smokePuff(p, x, y, k, size, col = 0, aMul = 1) {
  const age = 1 - k
  const r = size * (0.65 + Math.min(1, age * 2.5) * 0.42 + age * 0.36)
  const a = Math.min(1, age * 12) * Math.min(1, k * 2.5) * 0.56 * aMul
  if (a <= 0.01) return
  const c = col ? mix(col, rampAt(SMOKE_RAMP, age), age) : rampAt(SMOKE_RAMP, age * 1.05)
  soft(p, x, y, r, c, a * 0.45)
  soft(p, x + r * 0.05, y + r * 0.06, r * 0.74, c, a * 0.62)
  if (age < 0.5) soft(p, x - r * 0.22, y - r * 0.3, r * 0.5, mix(c, WHITE, 0.12), a * 0.38 * (1 - age * 2))
}

function ember(p, x, y, k, size, cols, ph, fadeAlpha = 1) {
  if (fadeAlpha <= 0.04) return
  if (k < 0.25 && Math.sin(ph) < 0) return
  const c = k > 0.6 ? cols[0] : k > 0.3 ? cols[1] : cols[2]
  const drawPx = (px, py, col, a) => (a >= 0.99 ? p.px(px, py, col) : p.blend(px, py, col, a))
  if (size >= 2) {
    const rim = k > 0.45 ? cols[2] : cols[3]
    drawPx(x - 1, y, rim, fadeAlpha)
    drawPx(x + 1, y, rim, fadeAlpha)
    drawPx(x, y - 1, rim, fadeAlpha)
    drawPx(x, y + 1, rim, fadeAlpha)
    drawPx(x, y, c, fadeAlpha)
    p.glow(x, y, 4.0, c, 0.32 * k * fadeAlpha)
    return
  }
  drawPx(x, y, c, fadeAlpha)
  if (size > 1.4) drawPx(x, y + 1, cols[3], fadeAlpha)
  p.glow(x, y, 2.4 + size * 0.7, c, 0.28 * k * fadeAlpha)
}

function spark(p, x, y, vx, vy, k, cols, fadeAlpha = 1) {
  if (fadeAlpha <= 0.04) return
  const sp = Math.hypot(vx, vy) || 1
  const ux = vx / sp
  const uy = vy / sp
  const len = Math.min(6.0, 1 + sp * 0.021)
  const head = k > 0.6 ? cols[0] : k > 0.3 ? cols[1] : cols[2]
  const tailCol = k > 0.5 ? head : cols[cols.length - 1]
  const steps = Math.max(2, Math.ceil(len * 2))
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps
    const px = x - ux * len * (1 - u)
    const py = y - uy * len * (1 - u)
    const col = u < 0.55 ? tailCol : head
    if (fadeAlpha >= 0.99) p.px(px, py, col)
    else p.blend(px, py, col, fadeAlpha)
  }
  p.glow(x, y, 2.4, head, 0.36 * k * fadeAlpha)
}

function along(x, v, a, k, t) {
  if (k <= 0) return [x + v * t + 0.5 * a * t * t, v + a * t]
  const e = Math.exp(-k * t)
  const vt = a / k
  return [x + vt * t + ((v - vt) * (1 - e)) / k, vt + (v - vt) * e]
}

function drift(x, y, vx, vy, t, ax, ay, kx, ky) {
  const X = along(x, vx, ax, kx, t)
  const Y = along(y, vy, ay, ky, t)
  return [X[0], Y[0], X[1], Y[1]]
}

function edgeMarginFade(x, y, minX, maxX, minY, maxY, pad = 3.5) {
  const fx = clamp(Math.min(x - minX, maxX - x) / pad)
  const fy = clamp(Math.min(y - minY, maxY - y) / pad)
  return fx * fy
}

// ---------------------------------------------------------------------------
// Shared Flame Palette & Four Clean Flame-Only Draw Functions
// ---------------------------------------------------------------------------

const FIRE_PALETTE = ['#4a1712', '#8a1f17', '#c9281f', '#f2561d', '#ff8a2a', '#ffc23d', '#ffe26b', '#fff3a6', '#ffffff']
const ROOT_PALETTE = ['#1b2a8a', '#3a62e0', '#7fb4ff']
const SMOKE_TINT = hex('#6b6174')

function buildTongueBurner({ tongues, height: HC, seed, D, NL, leanBase = 0, leanAmp = 0.12 }) {
  const R = new Rng(seed)
  const T = tongues.map(([dx, y, h, w, back, hot], i) => ({
    dx: dx + R.range(-0.3, 0.3),
    y,
    h: 2.5 + HC * h * R.range(0.92, 1.08),
    w: w * R.range(0.92, 1.08),
    back: Boolean(back),
    hot: Boolean(hot),
    env: h,
    n: (seed * 7 + i) * 13,
  }))
  const fla = (tt) => 0.74 + 0.16 * NL(tt, 7.3, seed + 1) + 0.1 * NL(tt, 19, seed + 2)
  const lean = (tt) => leanBase + NL(tt, 0.9, seed + 90) * leanAmp
  const heightOf = (i, tt) => {
    const { h, n } = T[i]
    const leap = Math.max(0, NL(tt, 2.6, n + 70) - 0.55) * 1.35
    return (h + 0.24 * h * NL(tt, 3.3, n) + h * leap) * (0.9 + 0.1 * fla(tt))
  }
  const sweepOf = (i, tt, h) =>
    NL(tt, 2.2, T[i].n + 40) * (1 + h * 0.08) + lean(tt) * h * 0.9 - clamp(T[i].dx * 0.28, -2.5, 2.5)
  const tipOf = (i, tt) => {
    const h = heightOf(i, tt)
    return [T[i].dx + sweepOf(i, tt, h) * 0.85, T[i].y - h * 0.88 + 2.5, h]
  }
  const drawTongues = (p, t, H, N, backOnly) => {
    if (backOnly) {
      for (let i = 0; i < T.length; i += 1) {
        if (!T[i].back) continue
        const { dx, y, w, n } = T[i]
        const h = heightOf(i, t)
        flameTongue(p, dx, y, h, w, sweepOf(i, t, h), N, n, H, BACK_LAYERS, 0.5, 1.05 + h * 0.04)
      }
      return
    }
    // Paint front tongues pass-by-pass from coolest outer rim to hottest white heart
    // so adjacent tongues merge into one cohesive roaring flame without internal red seams
    const maxLayers = Math.max(BIG_LAYERS.length, WARM_LAYERS.length)
    for (let li = 0; li < maxLayers; li += 1) {
      for (let i = 0; i < T.length; i += 1) {
        if (T[i].back) continue
        const layers = T[i].hot ? BIG_LAYERS : WARM_LAYERS
        if (li >= layers.length) continue
        const [lw, lh, ri] = layers[li]
        const { dx, y, w, n } = T[i]
        const h = heightOf(i, t)
        flameTongueLayer(p, dx, y, h, w, sweepOf(i, t, h), N, n, H[ri], lw, lh, 0.5, 1.05 + h * 0.04)
      }
    }
  }
  return { T, fla, lean, tipOf, drawTongues, D }
}

function drawCampfireFlame(p, t, D, seed = 3) {
  const F = fit(FIRE_PALETTE, 9)
  const H = hotFirst(F)
  const NL = noiseFor(D)
  const N = (rate, s = 0, off = 0) => NL(t, rate, s, off)
  const SMOKE = mix(SMOKE_TINT, H[6], 0.25)
  const SPARKS = [H[1], H[2], H[4], H[5]]
  const EMB = [H[1], H[2], H[4], H[6]]
  // [dx, baseY, heightShare, halfWidth, isBack, hasWhiteCore] - curved bowl base
  const tongues = [
    [-6.6, -2.1, 0.44, 1.8, 1, 0],
    [6.6, -2.1, 0.48, 1.8, 1, 0],
    [-3.0, -2.2, 0.8, 2.1, 1, 0],
    [3.2, -2.2, 0.84, 2.1, 1, 0],
    [-10.0, -2.6, 0.22, 1.4, 0, 0],
    [10.2, -2.6, 0.24, 1.4, 0, 0],
    [-7.4, -1.8, 0.4, 2.0, 0, 0],
    [7.6, -1.8, 0.43, 2.0, 0, 0],
    [-4.1, -1.1, 0.66, 2.6, 0, 1],
    [4.3, -1.1, 0.7, 2.6, 0, 1],
    [0, -0.5, 1.0, 3.6, 0, 1],
  ]
  const burner = buildTongueBurner({ tongues, height: 19.5, seed, D, NL, leanBase: 0, leanAmp: 0.11 })
  const fl = burner.fla(t)

  // Bounds in 1x space around origin (24, 53) in 48x56: x in [-21, 21], y in [-49, 0]
  looped(
    t,
    D,
    36,
    seed + 300,
    (r) => ({ x: r.range(-4.5, 4.5), y: -15 - r.range(0, 6), vx: r.range(-2, 2), vy: -r.range(9, 15), life: r.range(1.1, 1.65), s: r.range(2.0, 3.0) }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 3, -15, 1.6, 1.1)
      const sx = x + NL(t - age, 0.8, seed + 60) * (1.6 + 2.2 * age)
      const fade = edgeMarginFade(sx, y, -21, 21, -48, 1, 5.5)
      smokePuff(p, sx, y, 1 - age / q.life, q.s, SMOKE, fade * 0.78)
    },
  )

  const puffs = []
  looped(
    t,
    D,
    burner.T.length * 20,
    seed + 200,
    (r, j) => {
      const i = j % burner.T.length
      const fire = r.range(0.14, 0.28)
      const smokes = r.chance(0.4)
      return {
        i,
        fire,
        smokes,
        sl: r.range(0.65, 1.1),
        ox: r.range(-1, 1),
        oy: r.range(0, 3),
        vx: r.range(-4, 4),
        vy: -r.range(14, 26),
        s: r.range(0.8, 1.5) * (0.8 + 0.55 * burner.T[i].env),
        f: r.next(),
        life: fire + (smokes ? 1.1 : 0),
      }
    },
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      const [x, y, vx, vy] = drift(tx + q.ox, ty + q.oy, q.vx, q.vy, Math.min(age, q.fire), 0, -90, 5, 3.2)
      if (age < q.fire) {
        puffs.push([x, y, 1 - age / q.fire, q.s, q.f])
        return
      }
      if (age - q.fire > q.sl) return
      const [sx, sy] = drift(x, y, vx * 0.6, vy * 0.6 - 5, age - q.fire, 2, -13, 1.6, 1.2)
      const fade = edgeMarginFade(sx, sy, -21, 21, -48, 1, 5.5)
      smokePuff(p, sx, sy, 1 - (age - q.fire) / q.sl, q.s * 0.7, 0, fade * 0.7)
    },
  )

  burner.drawTongues(p, t, H, N, true)
  flameCrownBase(p, 0, -1.6, 10.4, 1.7, 1.7, N, seed + 17, H, fl)
  burner.drawTongues(p, t, H, N, false)

  // Base flame puffs licking up organically from the coal crown
  looped(
    t,
    D,
    72,
    seed + 210,
    (r) => ({ x: r.range(-8.8, 8.8), y: -r.range(1.2, 4.2), vx: r.range(-4, 4), vy: -r.range(18, 34), life: r.range(0.15, 0.28), s: r.range(1.0, 1.75), f: r.next() }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 0, -90, 5, 3.2)
      firePuff(p, x, y, 1 - age / q.life, q.s, q.f, H, 0)
    },
  )

  looped(
    t,
    D,
    burner.T.length * 10,
    seed + 220,
    (r, j) => ({ i: j % burner.T.length, vx: r.range(-3, 3), vy: -r.range(11, 20), s: r.range(0.85, 1.5) * (0.8 + 0.5 * burner.T[j % burner.T.length].env), life: 0.25 }),
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      lick(p, tx + q.vx * age, ty - 1.5 + q.vy * age, 1 - age / q.life, q.s, H)
    },
  )

  for (const [x, y, k, s, f] of puffs) firePuff(p, x, y, k, s, f, H, 0.12)

  // Upward popping sparks (no floor bounce, stays cleanly inside frame bounds)
  looped(
    t,
    D,
    4,
    seed + 400,
    (r) => ({ x: r.range(-6, 6), y: -r.range(3.5, 7), n: r.int(3, 5), s: r.int(0, 1e6), life: 0.58 }),
    (q, age) => {
      if (age < 0.08) {
        p.px(q.x, q.y, WHITE)
        p.glow(q.x, q.y, 4.5, H[1], 0.55 * (1 - age / 0.08))
      }
      const r = new Rng(q.s)
      for (let j = 0; j < q.n; j += 1) {
        const a = -Math.PI / 2 + r.range(-0.45, 0.45)
        const sp = r.range(65, 118)
        const life = r.range(0.24, 0.52)
        if (age >= life) continue
        const [x, y, vx, vy] = drift(q.x, q.y, Math.cos(a) * sp, Math.sin(a) * sp, age, 0, -25, 2.4, 2.2)
        const fade = edgeMarginFade(x, y, -20, 20, -47, 0.5, 4.5)
        spark(p, x, y, vx, vy, 1 - age / life, SPARKS, fade)
      }
    },
  )

  // Wandering embers rising in the thermal plume
  looped(
    t,
    D,
    28,
    seed + 500,
    (r) => ({ x: r.range(-6, 6), y: -r.range(6, 15), vx: r.range(-11, 11), vy: -r.range(22, 46), life: r.range(0.95, 1.7), s: r.chance(0.15) ? 2 : r.range(1, 1.5), a: r.range(0, 6.3), b: r.range(0, 6.3) }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 0, -20, 1.8, 1.7)
      const ex = x + 5 * (Math.sin(age * 2.3 + q.a) - Math.sin(q.a))
      const ey = y + 1.8 * (Math.sin(age * 3 + q.b) - Math.sin(q.b))
      const fade = edgeMarginFade(ex, ey, -20, 20, -47, 0.5, 4.5)
      ember(p, ex, ey, 1 - age / q.life, q.s, EMB, age * 40 + q.a, fade)
    },
  )

  // Tight internal flame-core light only (no oversized halo, no floorLight)
  p.glow(0, -7, 6.5, H[0], 0.16 * fl)
  p.glow(burner.lean(t) * 6, -11, 8.5, H[2], 0.14 * fl)
}

function drawBrazierFlame(p, t, D, seed = 8) {
  const F = fit(FIRE_PALETTE, 9)
  const H = hotFirst(F)
  const NL = noiseFor(D)
  const N = (rate, s = 0, off = 0) => NL(t, rate, s, off)
  const SMOKE = mix(SMOKE_TINT, H[6], 0.25)
  const SPARKS = [H[1], H[2], H[4], H[5]]
  const EMB = [H[1], H[2], H[4], H[6]]
  const tongues = [
    [-4.8, -1.8, 0.5, 1.8, 1, 0],
    [5.0, -1.8, 0.54, 1.8, 1, 0],
    [-2.2, -1.9, 0.82, 2.0, 1, 0],
    [2.4, -1.9, 0.85, 2.0, 1, 0],
    [-7.5, -2.1, 0.24, 1.4, 0, 0],
    [7.7, -2.1, 0.26, 1.4, 0, 0],
    [-5.2, -1.5, 0.44, 1.9, 0, 0],
    [5.4, -1.5, 0.47, 1.9, 0, 0],
    [-2.8, -0.9, 0.68, 2.5, 0, 1],
    [3.0, -0.9, 0.72, 2.5, 0, 1],
    [0, -0.5, 1.0, 3.3, 0, 1],
  ]
  const burner = buildTongueBurner({ tongues, height: 18.0, seed, D, NL, leanBase: 0, leanAmp: 0.09 })
  const fl = burner.fla(t)

  // Light smoke curling off concentrated iron-brazier fire
  looped(
    t,
    D,
    18,
    seed + 300,
    (r) => ({ x: r.range(-3.5, 3.5), y: -14 - r.range(0, 5), vx: r.range(-1.8, 1.8), vy: -r.range(8.5, 13), life: r.range(0.9, 1.3), s: r.range(1.7, 2.4) }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 2.2, -13, 1.7, 1.15)
      const sx = x + NL(t - age, 0.8, seed + 60) * (1.2 + 1.6 * age)
      const fade = edgeMarginFade(sx, y, -16, 16, -39, 0.5, 5.0)
      smokePuff(p, sx, y, 1 - age / q.life, q.s, SMOKE, fade * 0.6)
    },
  )

  const puffs = []
  looped(
    t,
    D,
    burner.T.length * 18,
    seed + 200,
    (r, j) => {
      const i = j % burner.T.length
      const fire = r.range(0.14, 0.26)
      const smokes = r.chance(0.28)
      return {
        i,
        fire,
        smokes,
        sl: r.range(0.55, 0.88),
        ox: r.range(-0.8, 0.8),
        oy: r.range(0, 2.5),
        vx: r.range(-3.5, 3.5),
        vy: -r.range(14, 24),
        s: r.range(0.8, 1.45) * (0.8 + 0.55 * burner.T[i].env),
        f: r.next(),
        life: fire + (smokes ? 0.88 : 0),
      }
    },
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      const [x, y, vx, vy] = drift(tx + q.ox, ty + q.oy, q.vx, q.vy, Math.min(age, q.fire), 0, -90, 5, 3.2)
      if (age < q.fire) {
        puffs.push([x, y, 1 - age / q.fire, q.s, q.f])
        return
      }
      if (age - q.fire > q.sl) return
      const [sx, sy] = drift(x, y, vx * 0.5, vy * 0.5 - 5, age - q.fire, 2, -11, 1.6, 1.2)
      const fade = edgeMarginFade(sx, sy, -16, 16, -39, 0.5, 5.0)
      smokePuff(p, sx, sy, 1 - (age - q.fire) / q.sl, q.s * 0.65, 0, fade * 0.56)
    },
  )

  burner.drawTongues(p, t, H, N, true)
  flameCrownBase(p, 0, -1.4, 8.0, 1.55, 1.4, N, seed + 19, H, fl)
  burner.drawTongues(p, t, H, N, false)

  looped(
    t,
    D,
    54,
    seed + 210,
    (r) => ({ x: r.range(-6.4, 6.4), y: -r.range(1.0, 3.4), vx: r.range(-3, 3), vy: -r.range(16, 30), life: r.range(0.14, 0.25), s: r.range(0.9, 1.55), f: r.next() }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 0, -85, 5, 3.2)
      firePuff(p, x, y, 1 - age / q.life, q.s, q.f, H, 0)
    },
  )

  looped(
    t,
    D,
    burner.T.length * 10,
    seed + 220,
    (r, j) => ({ i: j % burner.T.length, vx: r.range(-2.5, 2.5), vy: -r.range(11, 20), s: r.range(0.85, 1.45) * (0.8 + 0.5 * burner.T[j % burner.T.length].env), life: 0.24 }),
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      lick(p, tx + q.vx * age, ty - 1.5 + q.vy * age, 1 - age / q.life, q.s, H)
    },
  )

  for (const [x, y, k, s, f] of puffs) firePuff(p, x, y, k, s, f, H, 0.12)

  // Streaming sparks & embers rising rapidly in concentrated draught
  looped(
    t,
    D,
    40,
    seed + 600,
    (r) => {
      const side = r.range(-1, 1)
      return {
        x: side * 5.2,
        y: -r.range(2.5, 13),
        vx: side * r.range(5, 20),
        vy: -r.range(42, 78),
        life: r.range(0.42, 0.96),
        a: r.range(0, 6.3),
        w: r.range(1.8, 3.2),
        m: r.range(2, 5.0),
        big: r.chance(0.14),
      }
    },
    (q, age) => {
      const [x, y, vx, vy] = drift(q.x, q.y, q.vx, q.vy, age, 0, -14, 2.2, 2.15)
      const k = 1 - age / q.life
      const wob = q.m * (Math.sin(age * q.w + q.a) - Math.sin(q.a)) * Math.min(1, age * 1.5)
      const wv = q.m * q.w * Math.cos(age * q.w + q.a) * Math.min(1, age * 1.5)
      const px = x + wob
      const fade = edgeMarginFade(px, y, -16, 16, -39, 0.5, 4.5)
      if (Math.hypot(vx + wv, vy) > 36) spark(p, px, y, vx + wv, vy, k, SPARKS, fade)
      else ember(p, px, y, k, q.big ? 2 : 1, EMB, age * 40 + q.a, fade)
    },
  )

  p.glow(0, -6.5, 6, H[0], 0.16 * fl)
  p.glow(burner.lean(t) * 5, -10.5, 8, H[2], 0.14 * fl)
}

function drawTorchFlame(p, t, D, seed = 4) {
  const F = fit(FIRE_PALETTE, 9)
  const H = hotFirst(F)
  const NL = noiseFor(D)
  const N = (rate, s = 0, off = 0) => NL(t, rate, s, off)
  const SMOKE = mix(SMOKE_TINT, H[6], 0.25)
  const EMB = [H[1], H[2], H[4], H[6]]
  const tongues = [
    [-1.4, -1.2, 0.72, 1.8, 1, 0],
    [1.6, -1.2, 0.68, 1.8, 1, 0],
    [-2.0, -1.3, 0.44, 1.4, 0, 0],
    [2.2, -1.3, 0.48, 1.4, 0, 0],
    [0, -0.5, 1.0, 2.8, 0, 1],
  ]
  // Wind-swept bias leans gracefully right (+x) with gust variation
  const burner = buildTongueBurner({ tongues, height: 17.5, seed, D, NL, leanBase: 0.18, leanAmp: 0.12 })
  const fl = burner.fla(t)

  // Light wind-swept smoke trailing rightward and upward
  looped(
    t,
    D,
    12,
    seed + 300,
    (r) => ({ x: r.range(-1, 3.0), y: -14 - r.range(0, 4), vx: r.range(2, 5.5), vy: -r.range(9, 13.5), life: r.range(0.85, 1.25), s: r.range(1.6, 2.2) }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 6.5, -13, 1.6, 1.1)
      const sx = x + NL(t - age, 1.0, seed + 60) * (1.0 + 1.5 * age)
      const fade = edgeMarginFade(sx, y, -13, 13, -40, 0.5, 4.5)
      smokePuff(p, sx, y, 1 - age / q.life, q.s, SMOKE, fade * 0.56)
    },
  )

  const puffs = []
  looped(
    t,
    D,
    burner.T.length * 16,
    seed + 200,
    (r, j) => {
      const i = j % burner.T.length
      const fire = r.range(0.14, 0.28)
      const smokes = r.chance(0.35)
      return {
        i,
        fire,
        smokes,
        sl: r.range(0.5, 0.88),
        ox: r.range(-0.6, 1.0),
        oy: r.range(0, 2.5),
        vx: r.range(0, 6.5),
        vy: -r.range(14, 24),
        s: r.range(0.75, 1.35) * (0.8 + 0.55 * burner.T[i].env),
        f: r.next(),
        life: fire + (smokes ? 0.88 : 0),
      }
    },
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      const [x, y, vx, vy] = drift(tx + q.ox, ty + q.oy, q.vx, q.vy, Math.min(age, q.fire), 8, -85, 4.5, 3.2)
      if (age < q.fire) {
        puffs.push([x, y, 1 - age / q.fire, q.s, q.f])
        return
      }
      if (age - q.fire > q.sl) return
      const [sx, sy] = drift(x, y, vx * 0.5, vy * 0.5 - 4, age - q.fire, 5.5, -12, 1.6, 1.2)
      const fade = edgeMarginFade(sx, sy, -13, 13, -40, 0.5, 4.5)
      smokePuff(p, sx, sy, 1 - (age - q.fire) / q.sl, q.s * 0.65, 0, fade * 0.52)
    },
  )

  burner.drawTongues(p, t, H, N, true)
  flameCrownBase(p, 0.1, -1.3, 3.0, 1.35, 0.8, N, seed + 23, H, fl)
  burner.drawTongues(p, t, H, N, false)

  looped(
    t,
    D,
    burner.T.length * 10,
    seed + 220,
    (r, j) => ({ i: j % burner.T.length, vx: r.range(0, 5.5), vy: -r.range(11, 20), s: r.range(0.8, 1.35) * (0.8 + 0.5 * burner.T[j % burner.T.length].env), life: 0.24 }),
    (q, age) => {
      const [tx, ty] = burner.tipOf(q.i, t - age)
      lick(p, tx + q.vx * age, ty - 1.5 + q.vy * age, 1 - age / q.life, q.s, H)
    },
  )

  for (const [x, y, k, s, f] of puffs) firePuff(p, x, y, k, s, f, H, 0.12)

  // Wind-swept trailing embers
  looped(
    t,
    D,
    18,
    seed + 500,
    (r) => ({ x: r.range(-1.5, 3.0), y: -r.range(5, 14), vx: r.range(2, 10), vy: -r.range(20, 42), life: r.range(0.65, 1.2), s: r.chance(0.15) ? 2 : r.range(1, 1.5), a: r.range(0, 6.3), b: r.range(0, 6.3) }),
    (q, age) => {
      const [x, y] = drift(q.x, q.y, q.vx, q.vy, age, 7.5, -17, 1.8, 1.7)
      const ex = x + 2.2 * (Math.sin(age * 2.5 + q.a) - Math.sin(q.a))
      const ey = y + 1.4 * (Math.sin(age * 3 + q.b) - Math.sin(q.b))
      const fade = edgeMarginFade(ex, ey, -13, 13, -40, 0.5, 4.0)
      ember(p, ex, ey, 1 - age / q.life, q.s, EMB, age * 40 + q.a, fade)
    },
  )

  p.glow(0.6, -6.5, 5.5, H[0], 0.16 * fl)
  p.glow(1.5, -10.5, 7.5, H[2], 0.13 * fl)
}

function drawLanternFlame(p, t, D, seed = 2) {
  const F = fit(FIRE_PALETTE, 9)
  const H = hotFirst(F)
  const RT = fit(ROOT_PALETTE, 3)
  const NL = noiseFor(D)
  const N = (rate, s = 0, off = 0) => NL(t, Math.max(1.0, rate * 0.45), s, off)

  const fl = 0.88 + 0.07 * NL(t, 2, seed + 1) + 0.05 * NL(t, 5, seed + 2)
  const stretch = Math.max(0, NL(t, 1.0, seed + 3) - 0.25) * 0.45
  const h = 13.5 * (1 + stretch) * (0.94 + 0.06 * fl)
  const sway = Math.sin((t / D) * TAU) * 1.1 + NL(t, 1.5, seed + 5) * 0.5

  // Calm tapered candle flame seated cleanly above pivot (0, 0), zero dark smoke
  flameTongue(p, 0, 0, h, 2.8, sway, N, seed * 31, H, CALM_LAYERS, 0.2, 0.5, 0.72, 0.15)

  // Subtle blue candle root tucked cleanly inside the base rows (<= pivot.y)
  p.px(-1, 0, RT[0])
  p.px(0, 0, RT[1])
  p.px(1, 0, RT[0])
  p.px(0, -1, RT[2])

  // Golden motes gently drifting in the warm lantern glow (minimal/no dark smoke)
  const cy = -h * 0.48
  looped(
    t,
    D,
    14,
    seed + 400,
    (r) => ({ x: r.range(-8.5, 8.5), y: -r.range(4, 21), vx: r.range(-2.0, 2.0), vy: -r.range(2.2, 5.5), life: r.range(1.1, 1.8), ph: r.range(0, 6.3) }),
    (q, age) => {
      const mx = q.x + q.vx * age + Math.sin(age * 2.2 + q.ph) * 1.1
      const my = q.y + q.vy * age
      const d = Math.hypot(mx, my - cy)
      const env = Math.min(1, age * 2.4, (q.life - age) * 2.4) * clamp(1.2 - d / 13)
      const fade = env * edgeMarginFade(mx, my, -9.5, 9.5, -25, 0.0, 2.5)
      if (fade > 0.14) {
        p.blend(mx, my, fade > 0.5 ? H[1] : H[2], Math.min(1, fade * 1.25))
        p.glow(mx, my, 2.2, H[2], 0.24 * fade)
      }
    },
  )

  p.glow(sway * 0.35, -Math.max(5.5, h * 0.45), 5.0, H[1], 0.22 * fl)
}

// ---------------------------------------------------------------------------
// PNG Encoder & Pixel Font (for WebP conversion & Contact Sheet)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return table
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function encodePNG(w, h, rgba) {
  const stride = w * 4
  const raw = Buffer.alloc((stride + 1) * h)
  const src = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength)
  for (let y = 0; y < h; y += 1) {
    const o = y * (stride + 1)
    raw[o] = 1
    for (let x = 0; x < stride; x += 1) {
      raw[o + 1 + x] = (src[y * stride + x] - (x >= 4 ? src[y * stride + x - 4] : 0)) & 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const FONT_MINI = (() => {
  const raw = {
    A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.',
    E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..', G: '.##|#..|#.#|#.#|.##', H: '#.#|#.#|###|#.#|#.#',
    I: '###|.#.|.#.|.#.|###', J: '..#|..#|..#|#.#|.#.', K: '#.#|#.#|##.|#.#|#.#', L: '#..|#..|#..|#..|###',
    M: '#.#|###|###|#.#|#.#', N: '##.|#.#|#.#|#.#|#.#', O: '.#.|#.#|#.#|#.#|.#.', P: '##.|#.#|##.|#..|#..',
    Q: '.#.|#.#|#.#|##.|.##', R: '##.|#.#|##.|#.#|#.#', S: '.##|#..|.#.|..#|##.', T: '###|.#.|.#.|.#.|.#.',
    U: '#.#|#.#|#.#|#.#|###', V: '#.#|#.#|#.#|#.#|.#.', W: '#.#|#.#|###|###|#.#', X: '#.#|#.#|.#.|#.#|#.#',
    Y: '#.#|#.#|.#.|.#.|.#.', Z: '###|..#|.#.|#..|###',
    0: '###|#.#|#.#|#.#|###', 1: '.#.|##.|.#.|.#.|###', 2: '##.|..#|.#.|#..|###', 3: '##.|..#|.#.|..#|##.',
    4: '#.#|#.#|###|..#|..#', 5: '###|#..|##.|..#|##.', 6: '.##|#..|###|#.#|###', 7: '###|..#|.#.|.#.|.#.',
    8: '###|#.#|###|#.#|###', 9: '###|#.#|###|..#|##.',
    '-': '...|...|###|...|...', ':': '.|#|.|#|.', '/': '..#|..#|.#.|#..|#..', '.': '.|.|.|.|#',
    '[': '##|#.|#.|#.|##', ']': '##|.#|.#|.#|##', '(': '.#|#.|#.|#.|.#', ')': '#.|.#|.#|.#|#.',
    '=': '...|###|...|###|...', '+': '...|.#.|###|.#.|...', ',': '..|..|..|.#|#.',
  }
  const out = {}
  for (const [ch, spec] of Object.entries(raw)) {
    const rows = spec.split('|')
    out[ch] = { w: rows[0].length, rows: rows.map((r) => [...r].map((c) => c === '#')) }
  }
  return out
})()

// ---------------------------------------------------------------------------
// Canvas Helpers for Sprite Sheet Packing & Contact Sheet Rendering
// ---------------------------------------------------------------------------

function createCanvas(w, h, fill = [0, 0, 0, 0]) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i += 1) data.set(fill, i * 4)
  return {
    w,
    h,
    data,
    blit(src, sw, sh, x, y) {
      for (let yy = 0; yy < sh; yy += 1) {
        const ty = y + yy
        if (ty < 0 || ty >= h) continue
        for (let xx = 0; xx < sw; xx += 1) {
          const tx = x + xx
          if (tx < 0 || tx >= w) continue
          const s = (yy * sw + xx) * 4
          const d = (ty * w + tx) * 4
          data[d] = src[s]
          data[d + 1] = src[s + 1]
          data[d + 2] = src[s + 2]
          data[d + 3] = src[s + 3]
        }
      }
    },
    paste(src, sw, sh, x, y) {
      for (let yy = 0; yy < sh; yy += 1) {
        const ty = y + yy
        if (ty < 0 || ty >= h) continue
        for (let xx = 0; xx < sw; xx += 1) {
          const tx = x + xx
          if (tx < 0 || tx >= w) continue
          const s = (yy * sw + xx) * 4
          const d = (ty * w + tx) * 4
          const sa = src[s + 3] / 255
          const da = data[d + 3] / 255
          const oa = sa + da * (1 - sa)
          if (oa <= 0) continue
          for (let c = 0; c < 3; c += 1) {
            data[d + c] = Math.round((src[s + c] * sa + data[d + c] * da * (1 - sa)) / oa)
          }
          data[d + 3] = Math.round(oa * 255)
        }
      }
    },
    pasteAlpha(src, sw, sh, x, y, borderAlert = 2) {
      for (let yy = 0; yy < sh; yy += 1) {
        const ty = y + yy
        if (ty < 0 || ty >= h) continue
        for (let xx = 0; xx < sw; xx += 1) {
          const tx = x + xx
          if (tx < 0 || tx >= w) continue
          const s = (yy * sw + xx) * 4
          const d = (ty * w + tx) * 4
          const a = src[s + 3]
          const isBorder = xx < borderAlert || xx >= sw - borderAlert || yy < borderAlert || yy >= sh - borderAlert
          if (isBorder && a > 0) {
            data[d] = 255
            data[d + 1] = 48
            data[d + 2] = 64
            data[d + 3] = 255
          } else {
            data[d] = a
            data[d + 1] = a
            data[d + 2] = a
            data[d + 3] = 255
          }
        }
      }
    },
    checkerRect(x, y, rw, rh, tile = 8, c0 = [28, 22, 28, 255], c1 = [40, 32, 39, 255]) {
      for (let yy = Math.max(0, y); yy < Math.min(h, y + rh); yy += 1) {
        for (let xx = Math.max(0, x); xx < Math.min(w, x + rw); xx += 1) {
          const odd = (((xx - x) / tile) | 0) + (((yy - y) / tile) | 0)
          data.set((odd & 1) === 0 ? c0 : c1, (yy * w + xx) * 4)
        }
      }
    },
    rect(x, y, rw, rh, rgba) {
      for (let yy = Math.max(0, y); yy < Math.min(h, y + rh); yy += 1) {
        for (let xx = Math.max(0, x); xx < Math.min(w, x + rw); xx += 1) {
          data.set(rgba, (yy * w + xx) * 4)
        }
      }
    },
    text(str, x, y, k = 2, rgbColor = [228, 218, 200]) {
      let cx = x
      for (const rawCh of String(str)) {
        const g = FONT_MINI[rawCh] ?? FONT_MINI[rawCh.toUpperCase()]
        if (!g) {
          cx += 3 * k
          continue
        }
        for (let r = 0; r < 5; r += 1) {
          for (let c = 0; c < g.w; c += 1) {
            if (!g.rows[r][c]) continue
            this.rect(cx + c * k, y + r * k, k, k, [...rgbColor, 255])
          }
        }
        cx += (g.w + 1) * k
      }
    },
  }
}

// ---------------------------------------------------------------------------
// Baking Specs, Validation, WebP Conversion, and Contact Sheet
// ---------------------------------------------------------------------------

const FIRE_SPECS = [
  {
    id: 'fire/campfire-flame',
    name: 'Campfire flame',
    sheet: 'campfire-flame.webp',
    baseW: 48,
    baseH: 56,
    scale: 2,
    frameWidth: 96,
    frameHeight: 112,
    frameCount: 32,
    cols: 8,
    rows: 4,
    fps: 12,
    pivot: [48, 106],
    seed: 3,
    draw: drawCampfireFlame,
  },
  {
    id: 'fire/brazier-flame',
    name: 'Brazier flame',
    sheet: 'brazier-flame.webp',
    baseW: 40,
    baseH: 48,
    scale: 2,
    frameWidth: 80,
    frameHeight: 96,
    frameCount: 32,
    cols: 8,
    rows: 4,
    fps: 12,
    pivot: [40, 90],
    seed: 8,
    draw: drawBrazierFlame,
  },
  {
    id: 'fire/torch-flame',
    name: 'Torch flame',
    sheet: 'torch-flame.webp',
    baseW: 32,
    baseH: 48,
    scale: 2,
    frameWidth: 64,
    frameHeight: 96,
    frameCount: 24,
    cols: 6,
    rows: 4,
    fps: 12,
    pivot: [32, 90],
    seed: 4,
    draw: drawTorchFlame,
  },
  {
    id: 'fire/lantern-flame',
    name: 'Lantern flame',
    sheet: 'lantern-flame.webp',
    baseW: 24,
    baseH: 32,
    scale: 2,
    frameWidth: 48,
    frameHeight: 64,
    frameCount: 24,
    cols: 6,
    rows: 4,
    fps: 12,
    pivot: [24, 58],
    seed: 2,
    draw: drawLanternFlame,
  },
]

function renderSpecFrames(spec) {
  const D = spec.frameCount / spec.fps
  const originX = spec.pivot[0] / spec.scale
  const originY = spec.pivot[1] / spec.scale
  const frame = createFrame(spec.baseW, spec.baseH)
  const painter = new Painter(frame)
  const frames = []

  const renderAtTime = (t) => {
    clearFrame(frame)
    painter.place(originX, originY)
    spec.draw(painter, t, D, spec.seed)
    return upscaleNearest(composite(frame), spec.baseW, spec.baseH, spec.scale)
  }

  for (let i = 0; i < spec.frameCount; i += 1) {
    const rgba = renderAtTime(i / spec.fps)
    frames.push(rgba)
  }

  // Verify seamless loop: t === D must match t === 0 identically
  const loopClosure = renderAtTime(D)
  const f0 = frames[0]
  for (let i = 0; i < f0.length; i += 1) {
    if (f0[i] !== loopClosure[i]) {
      throw new Error(`${spec.id}: loop seam mismatch at byte ${i}`)
    }
  }

  // Verify outer 2px margin has zero alpha across all frames and base sits near pivot
  let maxRowAcrossAll = -1
  let minRowAcrossAll = spec.frameHeight
  let borderLeakCount = 0
  const leaksByEdge = { top: 0, bottom: 0, left: 0, right: 0 }
  for (let fi = 0; fi < frames.length; fi += 1) {
    const buf = frames[fi]
    for (let y = 0; y < spec.frameHeight; y += 1) {
      for (let x = 0; x < spec.frameWidth; x += 1) {
        const a = buf[(y * spec.frameWidth + x) * 4 + 3]
        if (a === 0) continue
        if (y < minRowAcrossAll) minRowAcrossAll = y
        if (y > maxRowAcrossAll) maxRowAcrossAll = y
        if (x < 2 || x >= spec.frameWidth - 2 || y < 2 || y >= spec.frameHeight - 2) {
          borderLeakCount += 1
          if (y < 2) leaksByEdge.top += 1
          if (y >= spec.frameHeight - 2) leaksByEdge.bottom += 1
          if (x < 2) leaksByEdge.left += 1
          if (x >= spec.frameWidth - 2) leaksByEdge.right += 1
        }
      }
    }
  }
  if (borderLeakCount > 0) {
    throw new Error(`${spec.id}: ${borderLeakCount} border pixels leaked alpha within 2px edge margin (${JSON.stringify(leaksByEdge)})`)
  }
  if (maxRowAcrossAll < spec.pivot[1] - 2 || maxRowAcrossAll > spec.pivot[1] + 1) {
    throw new Error(
      `${spec.id}: base row ${maxRowAcrossAll} misaligned with pivot.y=${spec.pivot[1]} (h=${spec.frameHeight})`,
    )
  }

  return { frames, minRowAcrossAll, maxRowAcrossAll }
}

function writeLosslessWebpFromPng(pngBuf, outWebpPath, expectedRgba) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-pixelfx-'))
  const tmpPng = path.join(tmpDir, 'sheet.png')
  const tmpVerify = path.join(tmpDir, 'decoded.raw')
  try {
    fs.writeFileSync(tmpPng, pngBuf)
    const pyCode = [
      'import sys',
      'from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGBA")',
      'im.save(sys.argv[2], format="WEBP", lossless=True, quality=100, method=6)',
      'dec = Image.open(sys.argv[2]).convert("RGBA")',
      'with open(sys.argv[3], "wb") as f: f.write(dec.tobytes())',
    ].join('\n')
    let res = spawnSync('python', ['-c', pyCode, tmpPng, outWebpPath, tmpVerify], { encoding: 'utf8' })
    if (res.error) res = spawnSync('python3', ['-c', pyCode, tmpPng, outWebpPath, tmpVerify], { encoding: 'utf8' })
    if (res.status !== 0) {
      throw new Error(`WebP encode failed for ${outWebpPath}: ${res.stderr || res.error?.message}`)
    }
    const decoded = fs.readFileSync(tmpVerify)
    if (decoded.length !== expectedRgba.length) {
      throw new Error(`Decoded WebP byte length mismatch for ${outWebpPath}`)
    }
    let straightTranslucentHits = 0
    for (let i = 0; i < decoded.length; i += 4) {
      if (
        decoded[i] !== expectedRgba[i] ||
        decoded[i + 1] !== expectedRgba[i + 1] ||
        decoded[i + 2] !== expectedRgba[i + 2] ||
        decoded[i + 3] !== expectedRgba[i + 3]
      ) {
        throw new Error(`Lossless WebP roundtrip mismatch at pixel ${i / 4} for ${outWebpPath}`)
      }
      const a = decoded[i + 3]
      if (a > 0 && a < 255 && (decoded[i] > a || decoded[i + 1] > a || decoded[i + 2] > a)) {
        straightTranslucentHits += 1
      }
    }
    if (straightTranslucentHits === 0) {
      throw new Error(`${outWebpPath}: expected straight-alpha translucent pixels (RGB > alpha), got 0`)
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  const webp = fs.readFileSync(outWebpPath)
  const tag = webp.subarray(12, 16).toString('ascii')
  if (tag !== 'VP8L' || webp[20] !== 0x2f || ((webp.readUInt32LE(21) >>> 28) & 1) !== 1) {
    throw new Error(`Invalid VP8L alpha WebP produced at ${outWebpPath} (tag=${tag})`)
  }
  return webp.length
}

function readDecodedWebpFrames(webpPath, spec) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-webp-read-'))
  const tmpRaw = path.join(tmpDir, 'sheet.raw')
  try {
    const pyCode = [
      'import sys',
      'from PIL import Image',
      'dec = Image.open(sys.argv[1]).convert("RGBA")',
      'with open(sys.argv[2], "wb") as f: f.write(dec.tobytes())',
    ].join('\n')
    let res = spawnSync('python', ['-c', pyCode, webpPath, tmpRaw], { encoding: 'utf8' })
    if (res.error) res = spawnSync('python3', ['-c', pyCode, webpPath, tmpRaw], { encoding: 'utf8' })
    if (res.status !== 0) {
      throw new Error(`WebP decode failed for ${webpPath}: ${res.stderr || res.error?.message}`)
    }
    const raw = fs.readFileSync(tmpRaw)
    const sheetW = spec.cols * spec.frameWidth
    const out = []
    for (let idx = 0; idx < spec.frameCount; idx += 1) {
      const col = idx % spec.cols
      const row = Math.floor(idx / spec.cols)
      const cell = new Uint8ClampedArray(spec.frameWidth * spec.frameHeight * 4)
      for (let yy = 0; yy < spec.frameHeight; yy += 1) {
        const srcOff = ((row * spec.frameHeight + yy) * sheetW + col * spec.frameWidth) * 4
        const dstOff = yy * spec.frameWidth * 4
        cell.set(raw.subarray(srcOff, srcOff + spec.frameWidth * 4), dstOff)
      }
      out.push(cell)
    }
    return out
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function updateFxManifest(entriesById) {
  const raw = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const preserved = raw.effects.filter((e) => !entriesById.has(e.id))
  const nextEffects = [...preserved, ...FIRE_SPECS.map((s) => entriesById.get(s.id))]
  const updated = {
    schemaVersion: '1.0.0-hd2d-fx',
    mitAttribution: raw.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
    count: nextEffects.length,
    effects: nextEffects,
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(updated, null, 2) + '\n', 'utf8')
}

function pickSixFrames(frameCount) {
  return Array.from({ length: 6 }, (_, i) => Math.round((i * (frameCount - 1)) / 5))
}

function renderContactSheet(renderedSpecs, outPath) {
  const displayZoom = 2
  const pad = 16
  const cellGap = 12
  const headerH = 38
  const rowTitleH = 22
  const frameLabelH = 14
  const maxCols = 6
  const maxDisplayW = Math.max(...renderedSpecs.map((r) => r.spec.frameWidth * displayZoom))
  const canvasW = pad * 2 + maxCols * maxDisplayW + (maxCols - 1) * cellGap

  let canvasH = pad + headerH
  for (const { spec } of renderedSpecs) {
    const rgbaH = spec.frameHeight * displayZoom
    const alphaH = spec.frameHeight
    canvasH += rowTitleH + frameLabelH + rgbaH + 8 + alphaH + pad
  }

  const img = createCanvas(canvasW, canvasH, [14, 12, 17, 255])
  img.text('CLEAN PIXELFX FIRE CONTACT SHEET - 6 EVENLY SPACED FRAMES + ALPHA MASK', pad, pad + 6, 2, [242, 224, 186])
  img.text('CHECK: ZERO 2D LOGS/BOWLS/STICKS, ZERO FLOORLIGHT, ZERO CLIPPING, BASE FLUSH AT PIVOT', pad, pad + 20, 1, [166, 158, 176])

  let cursorY = pad + headerH
  for (const { spec, frames, minRowAcrossAll, maxRowAcrossAll } of renderedSpecs) {
    const cw = spec.frameWidth * displayZoom
    const ch = spec.frameHeight * displayZoom
    const picked = pickSixFrames(spec.frameCount)
    const rowWidth = picked.length * cw + (picked.length - 1) * cellGap
    const startX = pad + Math.floor((canvasW - pad * 2 - rowWidth) / 2)

    img.text(
      `${spec.id} (${spec.frameWidth}x${spec.frameHeight}, ${spec.frameCount}F @${spec.fps}FPS, PIVOT=[${spec.pivot[0]},${spec.pivot[1]}], Y=${minRowAcrossAll}..${maxRowAcrossAll})`,
      pad,
      cursorY,
      2,
      [255, 202, 112],
    )
    cursorY += rowTitleH

    picked.forEach((fi, j) => {
      const x = startX + j * (cw + cellGap)
      img.text(`F${String(fi).padStart(2, '0')} (${(fi / spec.fps).toFixed(2)}S)`, x, cursorY, 2, [175, 168, 186])
      const fy = cursorY + frameLabelH

      // Dark warm stone checkerboard backdrop with 1px frame outline and cyan pivot baseline ticks
      img.rect(x - 1, fy - 1, cw + 2, ch + 2, [74, 62, 76, 255])
      img.checkerRect(x, fy, cw, ch, 8, [32, 26, 30, 255], [46, 38, 43, 255])
      const up = upscaleNearest(frames[fi], spec.frameWidth, spec.frameHeight, displayZoom)
      img.paste(up, cw, ch, x, fy)
      const py = fy + spec.pivot[1] * displayZoom
      img.rect(x - 5, py, 4, 2, [80, 225, 255, 255])
      img.rect(x + cw + 1, py, 4, 2, [80, 225, 255, 255])

      // Alpha mask strip directly centered beneath each frame (1x output size, red = border leak)
      const ax = x + Math.floor((cw - spec.frameWidth) / 2)
      const ay = fy + ch + 8
      img.rect(ax - 1, ay - 1, spec.frameWidth + 2, spec.frameHeight + 2, [58, 62, 82, 255])
      img.pasteAlpha(frames[fi], spec.frameWidth, spec.frameHeight, ax, ay, 2)
      img.rect(ax - 3, ay + spec.pivot[1], 2, 1, [80, 225, 255, 255])
      img.rect(ax + spec.frameWidth + 1, ay + spec.pivot[1], 2, 1, [80, 225, 255, 255])
    })

    cursorY += frameLabelH + ch + 8 + spec.frameHeight + pad
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, encodePNG(canvasW, canvasH, img.data))
}

function main() {
  const args = process.argv.slice(2)
  const contactArgIdx = args.indexOf('--contact-sheet')
  const contactPath = contactArgIdx >= 0 && args[contactArgIdx + 1] ? args[contactArgIdx + 1] : DEFAULT_CONTACT_PATH

  fs.mkdirSync(FX_DIR, { recursive: true })
  const manifestEntries = new Map()
  const renderedSpecs = []

  for (const spec of FIRE_SPECS) {
    const { frames, minRowAcrossAll, maxRowAcrossAll } = renderSpecFrames(spec)
    const sheetW = spec.cols * spec.frameWidth
    const sheetH = spec.rows * spec.frameHeight
    const sheet = createCanvas(sheetW, sheetH, [0, 0, 0, 0])
    frames.forEach((rgba, idx) => {
      const col = idx % spec.cols
      const row = Math.floor(idx / spec.cols)
      sheet.blit(rgba, spec.frameWidth, spec.frameHeight, col * spec.frameWidth, row * spec.frameHeight)
    })

    const outWebp = path.join(FX_DIR, spec.sheet)
    const bytes = writeLosslessWebpFromPng(encodePNG(sheetW, sheetH, sheet.data), outWebp, sheet.data)
    const decodedFrames = readDecodedWebpFrames(outWebp, spec)
    manifestEntries.set(spec.id, {
      id: spec.id,
      name: spec.name,
      category: 'fire',
      sheet: spec.sheet,
      frameWidth: spec.frameWidth,
      frameHeight: spec.frameHeight,
      frameCount: spec.frameCount,
      cols: spec.cols,
      rows: spec.rows,
      imageWidth: sheetW,
      imageHeight: sheetH,
      fps: spec.fps,
      loop: true,
      pivot: spec.pivot,
      bytes,
      mitAttribution: 'patch-gg/pixelfx (MIT)',
    })
    renderedSpecs.push({ spec, frames: decodedFrames, minRowAcrossAll, maxRowAcrossAll })
    console.log(
      `[OK] ${spec.id} -> ${spec.sheet} (${sheetW}x${sheetH}, ${bytes} B, ySpan=${minRowAcrossAll}..${maxRowAcrossAll})`,
    )
  }

  updateFxManifest(manifestEntries)
  renderContactSheet(renderedSpecs, contactPath)
  console.log(`[OK] Updated fx-manifest.json (${15 + manifestEntries.size} effects) & rendered ${contactPath}`)
}

main()
