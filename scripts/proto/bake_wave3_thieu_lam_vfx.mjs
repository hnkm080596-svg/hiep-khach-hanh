#!/usr/bin/env node
// Bake Wave 3 Thieu Lam HD-2D pixel-art combat sheets (Buddha phantoms, Sky Palm, Van Tu, Cleaves, Rotor):
//   1)  combat/tl-fist-phuc-ho            -> tl_fist_phuc_ho.webp            (88x88,   4x2 8F @ 16FPS) [crisp punch impact, ZERO hand]
//   2)  combat/tl-fist-van-tu-imprint     -> tl_fist_van_tu_imprint.webp     (72x72,   4x2 8F @ 16FPS) [luminous golden Van Tu]
//   3)  combat/tl-dai-luc-sky-palm        -> tl_dai_luc_sky_palm.webp        (96x96,   4x2 8F @ 16FPS) [hollow fiery-gold 5-finger sky palm]
//   4)  combat/tl-dai-luc-ground-crater   -> tl_dai_luc_ground_crater.webp   (112x112, 4x2 8F @ 16FPS) [ground_flat golden palm crater]
//   5)  combat/tl-tam-gioi-buddha-phantom -> tl_tam_gioi_buddha_phantom.webp (128x128, 4x2 8F @ 16FPS) [Kim Than Ban Than Thuy Mac Buddha]
//   6)  combat/tl-tam-gioi-cleave         -> tl_tam_gioi_cleave.webp         (128x92,  4x2 8F @ 16FPS) [diagonal crimson-gold cleave]
//   7)  combat/tl-tam-gioi-cleave-vert    -> tl_tam_gioi_cleave_vert.webp    (96x112,  4x2 8F @ 16FPS) [vertical crimson-gold cleave]
//   8)  combat/tl-ban-nhuoc-buddha-press  -> tl_ban_nhuoc_buddha_press.webp  (128x128, 4x2 8F @ 16FPS) [Buddha phantom pressing palm overhead]
//   9)  combat/tl-phuc-ma-18-spin         -> tl_phuc_ma_18_spin.webp         (128x96,  4x2 8F @ 16FPS, loop=true) [sleek hollow gold-ink rotor]
//   10) combat/tl-phuc-ma-18-sanskrit-ring-> tl_phuc_ma_18_sanskrit_ring.webp(128x128, 4x2 8F @ 16FPS, loop=true) [thin ground Sanskrit ring]
// Updates public/assets/hd2d/fx/fx-manifest.json and writes test-results/wave3-thieu-lam/contact_wave3_vfx.png.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { renderSongMingBuddhaFrames } from './bake_wave3_buddha_svg.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'wave3-thieu-lam', 'contact_wave3_vfx.png')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const INK_BRONZE = [40, 18, 6]   // #281206

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0))
  return t * t * (3 - 2 * t)
}
function lerp(a, b, t) { return a + (b - a) * t }

function sampleRamp(ramp, t) {
  const u = clamp01(t) * (ramp.length - 1)
  const i = Math.min(ramp.length - 2, Math.floor(u))
  const f = u - i
  return [
    Math.round(lerp(ramp[i][0], ramp[i + 1][0], f)),
    Math.round(lerp(ramp[i][1], ramp[i + 1][1], f)),
    Math.round(lerp(ramp[i][2], ramp[i + 1][2], f)),
  ]
}

// Fiery gold palette: #281206 -> #c4741a -> #f5b942 -> #ffd97d -> #fff4c4 (capped <= 242)
const GOLD_PALM_RAMP = [
  [124, 62, 16],
  [196, 116, 26],
  [238, 178, 58],
  [242, 214, 122],
  [242, 238, 194],
]

const CRIMSON_GOLD_RAMP = [
  [84, 22, 12],
  [184, 48, 22],
  [232, 112, 34],
  [242, 192, 74],
  [242, 236, 186],
]

// --- PNG + Pillow WebP helpers ---
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc(h * (1 + w * 4))
  for (let y = 0; y < h; y += 1) {
    raw[y * (1 + w * 4)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })), pngChunk('IEND', Buffer.alloc(0))])
}
function writeLosslessWebp(rgba, w, h, outPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w3-vfx-'))
  try {
    const tmpPng = path.join(tmpDir, 'sheet.png')
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py = 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", lossless=True, quality=100, method=6)\n'
    const res = spawnSync('python', ['-c', py, tmpPng, outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Pillow WebP save failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outPath).size
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function blendPixel(rgba, w, h, x, y, r, g, b, a) {
  if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2 || a <= 0) return
  const idx = (y * w + x) * 4
  const sa = a / 255
  const da = rgba[idx + 3] / 255
  const outA = sa + da * (1 - sa)
  if (outA <= 1e-4) return
  rgba[idx] = Math.round((r * sa + rgba[idx] * da * (1 - sa)) / outA)
  rgba[idx + 1] = Math.round((g * sa + rgba[idx + 1] * da * (1 - sa)) / outA)
  rgba[idx + 2] = Math.round((b * sa + rgba[idx + 2] * da * (1 - sa)) / outA)
  rgba[idx + 3] = Math.round(outA * 255)
}

function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 165, outlineAlpha = 235, minNeighbors = 1) {
  const copy = new Uint8ClampedArray(rgba)
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      if (copy[idx + 3] >= minSolidAlpha) continue
      let neighbors = 0
      if (copy[((y - 1) * w + x) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[((y + 1) * w + x) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[(y * w + x - 1) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (copy[(y * w + x + 1) * 4 + 3] >= minSolidAlpha) neighbors += 1
      if (neighbors < minNeighbors) continue
      if (rgba[idx + 3] < outlineAlpha) {
        rgba[idx] = inkRgb[0]; rgba[idx + 1] = inkRgb[1]; rgba[idx + 2] = inkRgb[2]; rgba[idx + 3] = outlineAlpha
      }
    }
  }
}

function applyBayerDissolve(rgba, w, h, keepFrac) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      if (rgba[idx + 3] === 0) continue
      if (keepFrac <= BAYER_4X4[((y & 3) << 2) | (x & 3)]) {
        rgba[idx] = 0; rgba[idx + 1] = 0; rgba[idx + 2] = 0; rgba[idx + 3] = 0
      }
    }
  }
}

function capMaxLuma(rgba, maxChan = 242) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue
    if (rgba[i] > maxChan) rgba[i] = maxChan
    if (rgba[i + 1] > maxChan) rgba[i + 1] = maxChan
    if (rgba[i + 2] > maxChan) rgba[i + 2] = maxChan
  }
}

function clearEdgeMargin(rgba, w, h, margin = 2) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x < margin || x >= w - margin || y < margin || y >= h - margin) {
        const i = (y * w + x) * 4
        rgba[i] = 0; rgba[i + 1] = 0; rgba[i + 2] = 0; rgba[i + 3] = 0
      }
    }
  }
}

function packGrid(frames, w, h, cols) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * w
  const sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let idx = 0; idx < frames.length; idx += 1) {
    const col = idx % cols, row = Math.floor(idx / cols), fr = frames[idx]
    for (let y = 0; y < h; y += 1) {
      sheetRgba.set(fr.subarray(y * w * 4, (y + 1) * w * 4), ((row * h + y) * sheetW + col * w) * 4)
    }
  }
  return { cols, rows, sheetW, sheetH, sheetRgba }
}

// Signed distance to a rounded capsule segment
function sdCapsule(px, py, ax, ay, bx, by, r) {
  const pax = px - ax, pay = py - ay
  const bax = bx - ax, bay = by - ay
  const h = clamp01((pax * bax + pay * bay) / Math.max(1e-5, bax * bax + bay * bay))
  return Math.hypot(pax - bax * h, pay - bay * h) - r
}

function sdEllipse(px, py, cx, cy, rx, ry) {
  const dx = (px - cx) / rx, dy = (py - cy) / ry
  return (Math.hypot(dx, dy) - 1) * Math.min(rx, ry)
}

function sdBox(px, py, cx, cy, hw, hh) {
  const dx = Math.abs(px - cx) - hw
  const dy = Math.abs(py - cy) - hh
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)
}

function smin(a, b, k) {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k)
  return lerp(b, a, h) - k * h * (1 - h)
}

// Tapered rounded capsule SDF (smoothly narrows from rA at base to rB at fingertip)
function sdTaperedCapsule(px, py, ax, ay, bx, by, rA, rB) {
  const pax = px - ax, pay = py - ay
  const bax = bx - ax, bay = by - ay
  const h = clamp01((pax * bax + pay * bay) / Math.max(1e-5, bax * bax + bay * bay))
  const r = lerp(rA, rB, h)
  return Math.hypot(pax - bax * h, pay - bay * h) - r
}

// Sleek anatomical 5-finger calligraphic open palm SDF (slender tapered fingers with crisp gaps,
// inspired by classical fiery-gold temple palm imprints - ZERO chubby cartoon mitten!)
function sdCalligraphicPalm(nx, ny) {
  // Tapered sculptural palm heel & metacarpal arch
  const dHeel = sdEllipse(nx, ny, -0.02, 0.36, 0.30, 0.28)
  const dUpper = sdEllipse(nx, ny, 0.02, 0.10, 0.33, 0.21)
  let d = smin(dHeel, dUpper, 0.14)
  // 4 slender, gracefully fanned calligraphic fingers with wide readable gaps
  const fingers = [
    { ax: -0.25, ay: 0.02, bx: -0.35, by: -0.76, rA: 0.062, rB: 0.042 },
    { ax: -0.05, ay: -0.04, bx: -0.06, by: -0.95, rA: 0.064, rB: 0.044 },
    { ax: 0.15, ay: 0.00, bx: 0.22, by: -0.84, rA: 0.060, rB: 0.042 },
    { ax: 0.31, ay: 0.10, bx: 0.48, by: -0.56, rA: 0.054, rB: 0.036 },
  ]
  for (const f of fingers) {
    const df = sdTaperedCapsule(nx, ny, f.ax, f.ay, f.bx, f.by, f.rA, f.rB)
    d = smin(d, df, 0.032)
  }
  // Graceful slender angled thumb on the left side
  const dThumbBase = sdTaperedCapsule(nx, ny, -0.26, 0.38, -0.52, 0.14, 0.070, 0.058)
  const dThumbTip = sdTaperedCapsule(nx, ny, -0.51, 0.14, -0.72, -0.14, 0.056, 0.038)
  d = smin(d, smin(dThumbBase, dThumbTip, 0.035), 0.055)
  return d
}

// Counterclockwise sacred Buddhist Van Tu SDF in normalized coords [-1, 1]
function sdVanTu(nx, ny, halfThick = 0.115) {
  const L = 0.72
  // Central vertical bar & horizontal bar
  let d = Math.min(sdBox(nx, ny, 0, 0, halfThick, L), sdBox(nx, ny, 0, 0, L, halfThick))
  // 4 hooks of counterclockwise Buddhist Van Tu:
  // Top arm bends LEFT (-X), Bottom arm bends RIGHT (+X), Left arm bends DOWN (+Y), Right arm bends UP (-Y)
  const hTop = sdBox(nx, ny, -L * 0.5, -L + halfThick, L * 0.5 + halfThick, halfThick)
  const hBot = sdBox(nx, ny, L * 0.5, L - halfThick, L * 0.5 + halfThick, halfThick)
  const hLeft = sdBox(nx, ny, -L + halfThick, L * 0.5, halfThick, L * 0.5 + halfThick)
  const hRight = sdBox(nx, ny, L - halfThick, -L * 0.5, halfThick, L * 0.5 + halfThick)
  d = Math.min(d, hTop, hBot, hLeft, hRight)
  return d
}

// =========================================================================
// 1) tl_fist_phuc_ho (88x88, 8F): Crisp punch shockwave impact - ZERO HAND!
// =========================================================================
function bakeFistPhucHo() {
  const W = 88, H = 88, cx = 44, cy = 44
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const t = fi / 7
    const fade = fi <= 2 ? 1.0 : Math.max(0.14, 1 - (fi - 2) * 0.17)
    const rMain = 10 + Math.pow(t, 0.62) * 28
    const rInner = 6 + Math.pow(t, 0.75) * 19
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx, dy = y - cy
        const d = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        // Forward-biased kinetic shockwave ring + tiger-gold radial spikes (NO fist/hand shape!)
        const coneWave = 0.78 + 0.22 * Math.cos(ang * 2)
        const ring1 = Math.max(0, 1 - Math.abs(d - rMain * coneWave) / (4.4 - t * 1.4))
        const ring2 = fi <= 5 ? Math.max(0, 1 - Math.abs(d - rInner) / 2.8) * 0.85 : 0
        const rays = Math.pow(Math.abs(Math.cos(ang * 6 + 0.25)), 10) * Math.max(0, 1 - Math.abs(d - rMain * 0.86) / 14) * (fi <= 4 ? 0.95 : 0.45)
        const core = fi <= 3 ? Math.max(0, 1 - d / (15 - fi * 2.5)) : 0
        const s = clamp01(Math.max(ring1, ring2, rays, core) * fade)
        if (s < 0.22) continue
        const rgb = sampleRamp(GOLD_PALM_RAMP, s)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 250))
      }
    }
    // Kinetic punch sparks flying radially
    for (let k = 0; k < 10; k += 1) {
      const a = (k / 10) * Math.PI * 2 + fi * 0.08
      const dist = 10 + t * (22 + (k % 3) * 6)
      const sx = Math.round(cx + Math.cos(a) * dist)
      const sy = Math.round(cy + Math.sin(a) * dist)
      if (fi <= 6) {
        blendPixel(out, W, H, sx, sy, 242, 224, 132, Math.round(fade * 250))
        blendPixel(out, W, H, sx + 1, sy, 218, 146, 42, Math.round(fade * 200))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.56 : 0.24)
    applyDarkSelOut(out, W, H, INK_BRONZE, 175, 240, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-fist-phuc-ho', name: 'Thieu Lam La Han Phuc Ho Punch Impact', sheet: 'tl_fist_phuc_ho.webp', w: W, h: H, frames, loop: false, pivot: [44, 44] }
}

// =========================================================================
// 2) tl_fist_van_tu_imprint (88x88, 8F): PURE luminous golden Van Tu burst
//    + dynamic golden impact sparks (ZERO outer circle or oval ring!)
// =========================================================================
function bakeVanTuImprint() {
  const W = 88, H = 88, cx = 44, cy = 44
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const t = fi / 7
    const scale = fi === 0 ? 0.68 : fi === 1 ? 1.12 : fi <= 4 ? 1.04 + Math.sin((fi - 1) * 1.1) * 0.04 : 1.06
    const radius = 29 * scale
    const fade = fi === 0 ? 0.92 : fi <= 5 ? 1.0 : fi === 6 ? 0.72 : 0.36
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const nx = (x - cx) / radius
        const ny = (y - cy) / radius
        const dSym = sdVanTu(nx, ny, 0.132)
        // Subtle center impact star flash on F0-F2 only (NO circular ring!)
        const dRad = Math.hypot(nx, ny)
        const ang = Math.atan2(ny, nx)
        const starFlash = fi <= 2
          ? Math.pow(Math.abs(Math.cos(ang * 2)), 6) * Math.max(0, 1 - dRad / (1.28 - fi * 0.18)) * (fi === 0 ? 0.95 : fi === 1 ? 0.68 : 0.32)
          : 0
        if (dSym <= 0.15) {
          const core = dSym <= 0 ? clamp01(0.60 + Math.min(0.40, -dSym * 4.2)) : clamp01((0.15 - dSym) / 0.15) * 0.52
          const rgb = sampleRamp(GOLD_PALM_RAMP, core)
          const alpha = dSym <= 0 ? Math.round(252 * fade) : Math.round(core * 205 * fade)
          blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], alpha)
        } else if (starFlash > 0.22) {
          const rgb = sampleRamp(GOLD_PALM_RAMP, 0.55 + starFlash * 0.45)
          blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(starFlash * 220 * fade))
        }
      }
    }
    // 12 crisp golden impact sparks bursting radially outward starting immediately on F0..F6 (ZERO ring!)
    if (fi <= 6) {
      for (let k = 0; k < 12; k += 1) {
        const a = (k / 12) * Math.PI * 2 + (k % 2 === 0 ? 0.18 : -0.12)
        const dist = 15 + Math.pow(t, 0.58) * (22 + (k % 3) * 5)
        const sx = Math.round(cx + Math.cos(a) * dist)
        const sy = Math.round(cy + Math.sin(a) * dist)
        const midX = Math.round(cx + Math.cos(a) * (dist - 2.0))
        const midY = Math.round(cy + Math.sin(a) * (dist - 2.0))
        const tailX = Math.round(cx + Math.cos(a) * (dist - 4.2))
        const tailY = Math.round(cy + Math.sin(a) * (dist - 4.2))
        blendPixel(out, W, H, sx, sy, 242, 238, 194, Math.round(250 * fade))
        blendPixel(out, W, H, midX, midY, 240, 206, 102, Math.round(235 * fade))
        blendPixel(out, W, H, tailX, tailY, 214, 134, 34, Math.round(185 * fade))
      }
    }
    if (fi === 6) applyBayerDissolve(out, W, H, 0.68)
    if (fi === 7) applyBayerDissolve(out, W, H, 0.30)
    applyDarkSelOut(out, W, H, INK_BRONZE, 170, 245, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-fist-van-tu-imprint', name: 'Thieu Lam Golden Van Tu Burst', sheet: 'tl_fist_van_tu_imprint.webp', w: W, h: H, frames, loop: false, pivot: [44, 44] }
}

// =========================================================================
// 3) tl_dai_luc_sky_palm (112x112, 8F): Sleek hollow fiery-gold 5-finger
//    calligraphic palm with flame-licked fingertips & crisp center Van Tu
// =========================================================================
function bakeDaiLucSkyPalm() {
  const W = 112, H = 112, cx = 58, cy = 61
  const frames = []
  const tipFlames = [
    { x: -0.35, y: -0.78, len: 0.19 },
    { x: -0.06, y: -0.96, len: 0.23 },
    { x: 0.22, y: -0.85, len: 0.20 },
    { x: 0.49, y: -0.58, len: 0.17 },
    { x: -0.73, y: -0.16, len: 0.18 },
  ]
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const pulse = 0.98 + 0.03 * Math.sin(fi * 1.1)
    const rad = 43 * pulse
    const flameShift = fi * 0.92
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const nx = (x - cx) / rad
        const ny = (y - cy) / rad
        // Clean iconic calligraphic 5-finger silhouette (ZERO chaotic high-frequency finger wobble!)
        const dPalm = sdCalligraphicPalm(nx, ny)

        let tipFlameVal = 0
        for (let k = 0; k < tipFlames.length; k += 1) {
          const tf = tipFlames[k]
          const sway = Math.sin(flameShift + k * 1.7) * 0.035
          const dFlame = sdTaperedCapsule(nx, ny, tf.x, tf.y, tf.x + sway, tf.y - tf.len * (0.88 + 0.20 * Math.sin(flameShift * 1.3 + k)), 0.042, 0.008)
          if (dFlame < 0.028) tipFlameVal = Math.max(tipFlameVal, clamp01((0.028 - dFlame) / 0.052))
        }

        const dVan = sdVanTu((nx - 0.0) * 3.4, (ny - 0.26) * 3.4, 0.145)
        const vanRim = dVan > 0 && dVan < 0.16
        const vanCore = dVan <= 0 ? clamp01(0.78 + Math.min(0.22, -dVan * 3.8)) : 0

        if (dPalm <= 0.085 || tipFlameVal > 0.24 || vanCore > 0) {
          if (vanCore > 0) {
            const rgb = sampleRamp(GOLD_PALM_RAMP, 0.72 + vanCore * 0.28)
            blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], 252)
          } else if (dPalm <= 0) {
            // Luminous fiery-gold rim + warm glowing translucent amber interior so all 5 fingers read clearly from 20.6 deg!
            const edgeDist = -dPalm
            const rimHot = 1 - smoothstep(0.0, 0.105, edgeDist)
            const fingerBoost = ny < 0.05 ? 0.18 : 0.0
            const luma = clamp01(0.46 + rimHot * 0.54 + fingerBoost)
            if (vanRim) {
              // Crisp dark-bronze contrast halo around the center Van Tu so it pops clearly on the glowing palm!
              blendPixel(out, W, H, x, y, 78, 36, 12, 232)
            } else {
              const rgb = sampleRamp(GOLD_PALM_RAMP, luma)
              const alpha = Math.round(lerp(178, 250, clamp01(rimHot * 1.05 + fingerBoost)))
              blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], alpha)
            }
          } else {
            const outerGlow = clamp01((0.085 - dPalm) / 0.085)
            const s = Math.max(outerGlow * 0.80, tipFlameVal)
            if (s > 0.26) {
              const rgb = sampleRamp(GOLD_PALM_RAMP, 0.36 + s * 0.64)
              blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 228))
            }
          }
        }
      }
    }
    for (let k = 0; k < 6; k += 1) {
      const tf = tipFlames[k % tipFlames.length]
      const sx = Math.round(cx + (tf.x + Math.sin(fi * 1.4 + k * 2.1) * 0.11) * rad)
      const sy = Math.round(cy + (tf.y - 0.09 - ((fi + k * 3) % 5) * 0.045) * rad)
      blendPixel(out, W, H, sx, sy, 242, 228, 144, 230)
    }
    applyDarkSelOut(out, W, H, INK_BRONZE, 190, 242, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-dai-luc-sky-palm', name: 'Thieu Lam Dai Luc Fiery Calligraphic Sky Palm', sheet: 'tl_dai_luc_sky_palm.webp', w: W, h: H, frames, loop: false, pivot: [58, 61] }
}

// =========================================================================
// 4) tl_dai_luc_ground_crater (112x112, 8F, ground_flat): Matching sleek palm crater
// =========================================================================
function bakeDaiLucGroundCrater() {
  const W = 112, H = 112, cx = 58, cy = 60
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const t = fi / 7
    const fade = fi <= 3 ? 1.0 : Math.max(0.16, 1 - (fi - 3) * 0.2)
    const palmRad = 41 * (fi === 0 ? 0.88 : 1.0)
    const ringR = 26 + Math.pow(t, 0.6) * 26
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx, dy = y - cy
        const dist = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const nx = dx / palmRad
        const ny = dy / palmRad
        const dPalm = sdCalligraphicPalm(nx, ny)
        const dVan = sdVanTu(nx * 3.8, (ny - 0.27) * 3.8, 0.135)

        const palmRim = Math.max(0, 1 - Math.abs(dPalm) / 0.085)
        const palmFill = dPalm < 0 ? 0.30 * (1 - clamp01(-dPalm * 1.8)) : 0
        const vanMark = dVan <= 0 ? 0.88 : 0
        const shock = Math.max(0, 1 - Math.abs(dist - ringR) / (4.0 - t * 1.4)) * (0.76 + 0.24 * Math.sin(ang * 9))
        const crackAngle = Math.pow(Math.abs(Math.cos(ang * 5 + 0.35)), 14)
        const cracks = dist > 18 && dist < 50 ? crackAngle * (1 - dist / 54) * 0.78 : 0

        const s = clamp01(Math.max(palmRim * 0.98, vanMark, palmFill, shock * 0.85, cracks) * fade)
        if (s < 0.2) continue
        const rgb = sampleRamp(GOLD_PALM_RAMP, s)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 242))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.58 : 0.28)
    applyDarkSelOut(out, W, H, INK_BRONZE, 155, 225, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-dai-luc-ground-crater', name: 'Thieu Lam Dai Luc Ground Palm Crater', sheet: 'tl_dai_luc_ground_crater.webp', w: W, h: H, frames, loop: false, pivot: [58, 60] }
}

// =========================================================================
// 6a) tl_tam_gioi_cleave (128x96, 8F): Slash 1 - downward-forward diagonal (\)
//     strictly aimed FORWARD along +X toward the target!
// =========================================================================
function bakeTamGioiCleaveDiag() {
  const W = 128, H = 96, cx = 42, cy = 54
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const fade = fi === 0 ? 0.86 : fi <= 4 ? 1.0 : Math.max(0.16, 1 - (fi - 4) * 0.25)
    const headAng = lerp(-1.95, 0.68, Math.pow(clamp01((fi + 0.7) / 4.8), 0.72))
    const span = fi <= 2 ? 1.65 + fi * 0.44 : Math.max(0.82, 2.45 - (fi - 2) * 0.30)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const rx = (x - cx) * 0.90 + (y - cy) * 0.43
        const ry = -(x - cx) * 0.43 + (y - cy) * 0.90
        const d = Math.hypot(rx / 1.48, ry / 0.92)
        if (d < 20 || d > 54) continue
        const ang = Math.atan2(ry / 0.92, rx / 1.48)
        let delta = headAng - ang
        while (delta > Math.PI) delta -= Math.PI * 2
        while (delta < -Math.PI) delta += Math.PI * 2
        if (delta < 0 || delta > span) continue
        const u = delta / span
        const rNorm = (d - 20) / 34
        if (rNorm < 0.08 + u * 0.48) continue
        const leadingHot = Math.pow(1 - u, 1.0)
        const edgeSharp = Math.sin(clamp01((rNorm - 0.04) / 0.96) * Math.PI)
        const s = clamp01((leadingHot * 0.86 + rNorm * 0.38) * edgeSharp * fade)
        if (s < 0.18) continue
        const rgb = sampleRamp(CRIMSON_GOLD_RAMP, s)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 252))
      }
    }
    if (fi >= 1 && fi <= 5) {
      for (let k = 0; k < 6; k += 1) {
        const a = headAng - k * 0.14
        const ex = Math.cos(a) * 52 * 1.48
        const ey = Math.sin(a) * 52 * 0.92
        const sx = Math.round(cx + ex * 0.90 - ey * 0.43 + fi * 1.2)
        const sy = Math.round(cy + ex * 0.43 + ey * 0.90)
        blendPixel(out, W, H, sx, sy, 242, 224, 138, Math.round(fade * 240))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.56 : 0.26)
    applyDarkSelOut(out, W, H, INK_BRONZE, 175, 242, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-tam-gioi-cleave', name: 'Thieu Lam Tam Gioi Forward Down-Slash', sheet: 'tl_tam_gioi_cleave.webp', w: W, h: H, frames, loop: false, pivot: [64, 48] }
}

// =========================================================================
// 6b) tl_tam_gioi_cleave_up (128x96, 8F): Slash 2 - sweeping UPWARD-FORWARD (/)
//     cross-diagonal crimson-gold slash STILL strictly aimed FORWARD along +X!
// =========================================================================
function bakeTamGioiCleaveUp() {
  const W = 128, H = 96, cx = 42, cy = 44
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const fade = fi === 0 ? 0.86 : fi <= 4 ? 1.0 : Math.max(0.16, 1 - (fi - 4) * 0.25)
    const headAng = lerp(1.85, -0.72, Math.pow(clamp01((fi + 0.7) / 4.8), 0.72))
    const span = fi <= 2 ? 1.65 + fi * 0.44 : Math.max(0.82, 2.45 - (fi - 2) * 0.30)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const rx = (x - cx) * 0.90 - (y - cy) * 0.43
        const ry = (x - cx) * 0.43 + (y - cy) * 0.90
        const d = Math.hypot(rx / 1.48, ry / 0.92)
        if (d < 20 || d > 54) continue
        const ang = Math.atan2(ry / 0.92, rx / 1.48)
        let delta = ang - headAng
        while (delta > Math.PI) delta -= Math.PI * 2
        while (delta < -Math.PI) delta += Math.PI * 2
        if (delta < 0 || delta > span) continue
        const u = delta / span
        const rNorm = (d - 20) / 34
        if (rNorm < 0.08 + u * 0.48) continue
        const leadingHot = Math.pow(1 - u, 1.0)
        const edgeSharp = Math.sin(clamp01((rNorm - 0.04) / 0.96) * Math.PI)
        const s = clamp01((leadingHot * 0.86 + rNorm * 0.38) * edgeSharp * fade)
        if (s < 0.18) continue
        const rgb = sampleRamp(CRIMSON_GOLD_RAMP, s)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 252))
      }
    }
    if (fi >= 1 && fi <= 5) {
      for (let k = 0; k < 6; k += 1) {
        const a = headAng + k * 0.14
        const ex = Math.cos(a) * 52 * 1.48
        const ey = Math.sin(a) * 52 * 0.92
        const sx = Math.round(cx + ex * 0.90 + ey * 0.43 + fi * 1.2)
        const sy = Math.round(cy - ex * 0.43 + ey * 0.90)
        blendPixel(out, W, H, sx, sy, 242, 224, 138, Math.round(fade * 240))
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.56 : 0.26)
    applyDarkSelOut(out, W, H, INK_BRONZE, 175, 242, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-tam-gioi-cleave-up', name: 'Thieu Lam Tam Gioi Forward Up-Slash', sheet: 'tl_tam_gioi_cleave_up.webp', w: W, h: H, frames, loop: false, pivot: [64, 48] }
}

// =========================================================================
// 7) tl_tam_gioi_cleave_vert (104x128, 8F): Slash 3 - Heavy towering vertical
//    overhead sky-cleave (|) curving forward (+X) into blazing ground split!
// =========================================================================
function bakeTamGioiCleaveVert() {
  const W = 104, H = 128, cx = 24, cy = 64
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const fade = fi === 0 ? 0.90 : fi <= 4 ? 1.0 : Math.max(0.16, 1 - (fi - 4) * 0.26)
    const headAng = lerp(-1.38, 1.38, Math.pow(clamp01((fi + 0.85) / 4.2), 0.72))
    const span = fi <= 2 ? 1.55 + fi * 0.48 : Math.max(0.85, 2.55 - (fi - 2) * 0.34)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = (x - cx) / 1.18
        const dy = (y - cy) / 1.06
        const d = Math.hypot(dx, dy)
        if (d < 24 || d > 57) continue
        const ang = Math.atan2(dy, dx)
        let delta = headAng - ang
        while (delta > Math.PI) delta -= Math.PI * 2
        while (delta < -Math.PI) delta += Math.PI * 2
        if (delta < 0 || delta > span) continue
        const u = delta / span
        const rNorm = (d - 24) / 33
        if (rNorm < 0.08 + u * 0.44) continue
        const leadingHot = Math.pow(1 - u, 0.95)
        const edgeSharp = Math.sin(clamp01((rNorm - 0.03) / 0.97) * Math.PI)
        const s = clamp01((leadingHot * 0.88 + rNorm * 0.38) * edgeSharp * fade)
        if (s < 0.18) continue
        const rgb = sampleRamp(CRIMSON_GOLD_RAMP, s)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 252))
      }
    }
    if (fi >= 3 && fi <= 5) {
      const fInt = fi === 4 ? 1.0 : 0.76
      const fx = 56, fy = 110
      for (let y = 92; y < H - 2; y += 1) {
        for (let x = 16; x < W - 6; x += 1) {
          const d = Math.hypot((x - fx) / 34, (y - fy) / 11)
          const ring = Math.max(0, 1 - Math.abs(d - (0.55 + (fi - 3) * 0.24)) / 0.28)
          const core = fi === 3 ? Math.max(0, 1 - d / 0.55) : 0
          const s = clamp01(Math.max(ring, core) * fInt)
          if (s < 0.22) continue
          const rgb = sampleRamp(CRIMSON_GOLD_RAMP, 0.48 + s * 0.52)
          blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 242))
        }
      }
    }
    if (fi >= 6) applyBayerDissolve(out, W, H, fi === 6 ? 0.56 : 0.26)
    applyDarkSelOut(out, W, H, INK_BRONZE, 175, 242, 1)
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-tam-gioi-cleave-vert', name: 'Thieu Lam Tam Gioi Vertical Sky-Cleave', sheet: 'tl_tam_gioi_cleave_vert.webp', w: W, h: H, frames, loop: false, pivot: [48, 108] }
}

// =========================================================================
// 9) tl_phuc_ma_18_spin (128x96, 8F, loop=true): Sleek HOLLOW translucent
//    gold-ink rotor wind-sweep ring (Vo Anh Con Toan Phong) - ZERO opaque block!
// =========================================================================
function bakePhucMa18Spin() {
  const W = 128, H = 96, cx = 64, cy = 48
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const phase = (fi / 8) * Math.PI * 2
    // 3 tiered sleek hollow wind-ribbons at staggered heights (upper, mid, lower waist)
    const ribbons = [
      { yOff: -14, rx: 52, ry: 17, thick: 5.2, arms: 2, speed: 1, alphaMax: 225, phaseOff: 0.0 },
      { yOff: 1,   rx: 57, ry: 20, thick: 6.2, arms: 3, speed: 1, alphaMax: 242, phaseOff: 1.05 },
      { yOff: 16,  rx: 48, ry: 16, thick: 4.8, arms: 2, speed: 1, alphaMax: 210, phaseOff: 2.2 },
    ]
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        let bestS = 0
        let bestAlpha = 0
        let isInkTail = false
        for (const rb of ribbons) {
          const ex = (x - cx) / rb.rx
          const ey = (y - (cy + rb.yOff)) / rb.ry
          const distEll = Math.hypot(ex, ey)
          // STRICTLY HOLLOW CENTER: skip inner 62% so spinning hero stays crystal-clear!
          if (distEll < 0.68 || distEll > 1.08) continue
          const radialDist = Math.abs(distEll - 0.92) * rb.rx
          if (radialDist > rb.thick) continue
          const ang = Math.atan2(ey, ex)
          // Compute sleek tapered wind-ribbon arc along orbit
          const rawArc = ((ang - phase * rb.speed - rb.phaseOff) * rb.arms) % (Math.PI * 2)
          const normArc = ((rawArc + Math.PI * 4) % (Math.PI * 2)) / (Math.PI * 2)
          // Each ribbon occupies 56% of its sector, tapering razor-sharp at head & tail
          if (normArc > 0.62) continue
          const arcProfile = Math.sin((normArc / 0.62) * Math.PI)
          const radialProfile = 1 - radialDist / rb.thick
          const s = clamp01(radialProfile * arcProfile)
          if (s > bestS) {
            bestS = s
            bestAlpha = Math.round(s * rb.alphaMax)
            isInkTail = normArc > 0.44
          }
        }
        if (bestS < 0.18) continue
        if (isInkTail && bestS < 0.52) {
          // Subtle warm sumi-ink trailing wind accent
          blendPixel(out, W, H, x, y, 56, 32, 14, Math.round(bestAlpha * 0.78))
        } else {
          const rgb = sampleRamp(GOLD_PALM_RAMP, 0.35 + bestS * 0.65)
          blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], bestAlpha)
        }
      }
    }
    // Crisp orbiting golden spark motes along the outer rim
    for (let k = 0; k < 6; k += 1) {
      const a = phase + (k * Math.PI) / 3
      const sx = Math.round(cx + Math.cos(a) * 55)
      const sy = Math.round(cy + Math.sin(a) * 19 + (k % 2 === 0 ? -6 : 7))
      blendPixel(out, W, H, sx, sy, 242, 232, 174, 230)
      blendPixel(out, W, H, sx + 1, sy, 236, 182, 68, 185)
    }
    applyDarkSelOut(out, W, H, [46, 26, 12], 165, 200, 2)
    capMaxLuma(out, 238)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-phuc-ma-18-spin', name: 'Thieu Lam Vo Anh Con Toan Phong Rotor', sheet: 'tl_phuc_ma_18_spin.webp', w: W, h: H, frames, loop: true, pivot: [64, 48] }
}

// =========================================================================
// 10) tl_phuc_ma_18_sanskrit_ring (128x128, 8F, loop=true): Thin ground golden Sanskrit ring
// =========================================================================
function bakePhucMa18SanskritRing() {
  const W = 128, H = 128, cx = 64, cy = 64
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    // Seamless 8-fold symmetry: rotate by 2*PI/8 across 8 frames!
    const rot = (fi / 8) * ((Math.PI * 2) / 8)
    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx, dy = y - cy
        const d = Math.hypot(dx, dy)
        if (d < 36 || d > 60) continue // Strictly hollow center!
        const ang = Math.atan2(dy, dx) - rot
        // Delicate outer & inner golden concentric hairline circles
        const outerLine = Math.max(0, 1 - Math.abs(d - 56.5) / 1.7)
        const innerLine = Math.max(0, 1 - Math.abs(d - 42.5) / 1.5) * 0.85
        // 8 evenly spaced stylized Siddham/Sanskrit rune glyphs in the ring band (r=44..55)
        const sector = ((ang % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8
        const localU = sector * 49.5 // tangential px from glyph center
        const localV = d - 49.5      // radial px from band midline
        // Stylized calligraphy rune strokes (top bar + curved stem + diacritic hook)
        const topBar = sdBox(localU, localV, 0, 3.6, 4.2, 0.95)
        const stem = sdCapsule(localU, localV, -1.2, 3.4, 0.4, -3.5, 0.95)
        const curve = sdCapsule(localU, localV, 1.8, 2.8, 2.8, -1.6, 0.85)
        const dot = Math.hypot(localU - 2.6, localV + 3.2) - 1.1
        const dGlyph = Math.min(topBar, stem, curve, dot)
        const glyphVal = dGlyph <= 0.4 ? clamp01(1 - Math.max(0, dGlyph) / 0.4) * 0.95 : 0
        // Small lotus diamonds halfway between glyphs
        const midSector = (((ang + Math.PI / 8) % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4) - Math.PI / 8
        const diamond = Math.abs(midSector * 49.5) + Math.abs(localV) < 2.6 ? 0.72 : 0

        const s = clamp01(Math.max(outerLine, innerLine, glyphVal, diamond))
        if (s < 0.22) continue
        const rgb = sampleRamp(GOLD_PALM_RAMP, 0.4 + s * 0.56)
        blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], Math.round(s * 220))
      }
    }
    applyDarkSelOut(out, W, H, INK_BRONZE, 150, 195, 2)
    capMaxLuma(out, 232)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/tl-phuc-ma-18-sanskrit-ring', name: 'Thieu Lam Phuc Ma 18 Sanskrit Ground Ring', sheet: 'tl_phuc_ma_18_sanskrit_ring.webp', w: W, h: H, frames, loop: true, pivot: [64, 64] }
}

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
data = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
PAD, GAP, ROW_HDR = 12, 4, 20
max_cols = max(item['n'] for item in data)
cell_s = 96
w = PAD * 2 + max_cols * cell_s + (max_cols - 1) * GAP
h = PAD * 2 + 26 + sum(ROW_HDR + cell_s * 2 + GAP for _ in data)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 8), "WAVE 3 THIEU LAM PIXEL VFX CONTACT SHEET (TOP: DAY / BOT: NIGHT)", fill=(242, 224, 178, 255))
cy = PAD + 24
for item in data:
  draw.text((PAD, cy), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F, {item['bytes']} B)", fill=(248, 212, 124, 255))
  cy += ROW_HDR
  scale = min(cell_s / max(1, item['w']), cell_s / max(1, item['h']))
  rw = max(1, round(item['w'] * scale))
  rh = max(1, round(item['h'] * scale))
  ox = (cell_s - rw) // 2
  oy = (cell_s - rh) // 2
  for fi in range(item['n']):
    x0 = PAD + fi * (cell_s + GAP)
    fr = Image.open(item['framePaths'][fi]).convert("RGBA").resize((rw, rh), Image.Resampling.NEAREST)
    top = Image.new("RGBA", (cell_s, cell_s), (206, 198, 180, 255))
    top.alpha_composite(fr, (ox, oy))
    bot = Image.new("RGBA", (cell_s, cell_s), (22, 26, 36, 255))
    bot.alpha_composite(fr, (ox, oy))
    cs.paste(top, (x0, cy))
    cs.paste(bot, (x0, cy + cell_s))
    draw.rectangle([x0 - 1, cy - 1, x0 + cell_s, cy + cell_s * 2], outline=(68, 74, 90, 255))
    draw.text((x0 + 3, cy + 2), f"F{fi}", fill=(36, 40, 48, 255))
  cy += cell_s * 2 + GAP
os.makedirs(os.path.dirname(out_path), exist_ok=True)
cs.save(out_path)
`
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w3-vfx-cs-'))
  try {
    const jsonItems = renderedList.map((item) => {
      const framePaths = item.frames.map((rgba, fi) => {
        const fp = path.join(tmpDir, `${item.id.replace('/', '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(item.w, item.h, rgba))
        return fp
      })
      return { id: item.id, w: item.w, h: item.h, n: item.frames.length, bytes: item.bytes, framePaths }
    })
    const metaFile = path.join(tmpDir, 'cs.json')
    const pyFile = path.join(tmpDir, 'cs.py')
    fs.writeFileSync(metaFile, JSON.stringify(jsonItems), 'utf8')
    fs.writeFileSync(pyFile, py, 'utf8')
    const res = spawnSync('python', [pyFile, metaFile, CONTACT_SHEET_OUT], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const buddhaMastersDir = path.join(REPO_ROOT, 'test-results', 'wave5a-thieu-lam-polish')
  const buddhaFrames = await renderSongMingBuddhaFrames({ writeMastersDir: buddhaMastersDir })
  const results = [
    bakeFistPhucHo(),
    bakeVanTuImprint(),
    bakeDaiLucSkyPalm(),
    bakeDaiLucGroundCrater(),
    {
      id: 'combat/tl-tam-gioi-buddha-phantom', name: 'Thieu Lam Tam Gioi Song-Ming Buddha Phantom',
      sheet: 'tl_tam_gioi_buddha_phantom.webp', w: 128, h: 128, frames: buddhaFrames.tam_gioi, loop: false, pivot: [64, 108],
    },
    bakeTamGioiCleaveDiag(),
    bakeTamGioiCleaveUp(),
    bakeTamGioiCleaveVert(),
    {
      id: 'combat/tl-ban-nhuoc-buddha-press', name: 'Thieu Lam Ban Nhuoc Song-Ming Buddha Press',
      sheet: 'tl_ban_nhuoc_buddha_press.webp', w: 128, h: 128, frames: buddhaFrames.ban_nhuoc, loop: false, pivot: [64, 108],
    },
    bakePhucMa18Spin(),
    bakePhucMa18SanskritRing(),
  ]

  const newEntries = []
  const renderedList = []
  for (const item of results) {
    const packed = packGrid(item.frames, item.w, item.h, 4)
    const outPath = path.join(FX_DIR, item.sheet)
    const bytes = writeLosslessWebp(packed.sheetRgba, packed.sheetW, packed.sheetH, outPath)
    newEntries.push({
      id: item.id, name: item.name, category: 'combat', sheet: item.sheet,
      frameWidth: item.w, frameHeight: item.h, frameCount: item.frames.length,
      cols: packed.cols, rows: packed.rows, imageWidth: packed.sheetW, imageHeight: packed.sheetH,
      fps: 16, loop: item.loop, pivot: item.pivot, bytes,
      mitAttribution: 'Hiep Khach Hanh HD-2D Original Baker',
    })
    renderedList.push({ id: item.id, w: item.w, h: item.h, frames: item.frames, bytes })
    console.log(`[BAKED] ${item.id} -> ${item.sheet} (${item.w}x${item.h}, ${item.frames.length}F, ${bytes} B)`)
  }

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const newIds = new Set(newEntries.map((e) => e.id))
  const preserved = rawManifest.effects.filter((e) => !newIds.has(e.id))
  const nextEffects = [...preserved, ...newEntries]
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify({
    schemaVersion: '1.0.0-hd2d-fx',
    mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
    count: nextEffects.length,
    effects: nextEffects,
  }, null, 2) + '\n', 'utf8')
  buildContactSheet(renderedList)
  console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length}) & wrote ${CONTACT_SHEET_OUT}`)
}

main().then(() => process.exit(0)).catch((err) => { console.error('[WAVE3 BAKE FAILED]', err); process.exit(1) })
