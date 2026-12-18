#!/usr/bin/env node
// Bake Wave 4 Vo Dang HD-2D pixel-art combat sheets (11 sheets, 16 FPS, 1px sel-out, luma <= 242):
//   1)  combat/vd-sword-than-mon-hit     -> vd_sword_than_mon_hit.webp     (76x76,   4x2 8F @ 16FPS)
//   2)  combat/vd-quyen-mien-palm        -> vd_quyen_mien_palm.webp        (84x84,   4x2 8F @ 16FPS)
//   3)  combat/vd-quyen-bat-quai-yin     -> vd_quyen_bat_quai_yin.webp     (128x128, 4x2 8F @ 16FPS)
//   4)  combat/vd-quyen-bat-quai-yang    -> vd_quyen_bat_quai_yang.webp    (128x128, 4x2 8F @ 16FPS)
//   5)  combat/vd-bat-quai-yinyang-burst -> vd_bat_quai_yinyang_burst.webp (144x144, 4x2 8F @ 16FPS)
//   6)  combat/vd-cv-falling-sword       -> vd_cv_falling_sword.webp       (64x144,  4x2 8F @ 16FPS) [NEW]
//   7)  combat/vd-thai-cuc-kiem-seal     -> vd_thai_cuc_kiem_seal.webp     (144x144, 4x2 8F @ 16FPS, loop=true)
//   8)  combat/vd-thai-cuc-kiem-bagua-hit-> vd_thai_cuc_kiem_bagua_hit.webp(88x88,   4x2 8F @ 16FPS) [NEW]
//   9)  combat/vd-tcq-vortex-gather      -> vd_tcq_vortex_gather.webp      (144x144, 4x2 8F @ 16FPS) [NEW]
//   10) combat/vd-thai-cuc-quyen-ground  -> vd_thai_cuc_quyen_ground.webp  (144x144, 4x2 8F @ 16FPS)
//   11) combat/vd-thai-cuc-quyen-vortex  -> vd_thai_cuc_quyen_vortex.webp  (144x116, 4x2 8F @ 16FPS)
// Updates public/assets/hd2d/fx/fx-manifest.json and writes test-results/wave4-vodang-animsync/contact_wave4_vodang.png.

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
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'wave4-vodang-animsync', 'contact_wave4_vodang.png')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const INK_NAVY = [14, 21, 34]
const INK_SUMI = [20, 26, 36]
const INK_WARM = [38, 22, 10]
const INK_PURE = [12, 15, 20]

// 8 Bagua trigram patterns (3 bars: 1 = solid Yang, 0 = broken Yin)
const BAGUA_TRIGRAMS = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
]

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function smoothstep(e0, e1, x) {
  if (Math.abs(e1 - e0) < 1e-5) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / (e1 - e0))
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

const AZURE_RAMP = [
  [36, 86, 138],
  [76, 154, 212],
  [148, 214, 240],
  [226, 240, 242],
]

const GOLD_RAMP = [
  [124, 68, 18],
  [196, 128, 34],
  [236, 186, 78],
  [242, 232, 182],
]

const JADE_WHITE_RAMP = [
  [64, 96, 114],
  [136, 182, 198],
  [204, 228, 236],
  [238, 242, 242],
]

const SUMI_RAMP = [
  [18, 24, 34],
  [40, 50, 64],
  [84, 102, 118],
  [156, 176, 190],
]

const BW_WHITE_RAMP = [
  [164, 170, 178],
  [208, 213, 220],
  [232, 236, 240],
  [242, 242, 242],
]

const BW_BLACK_RAMP = [
  [12, 15, 20],
  [22, 26, 32],
  [46, 52, 60],
  [92, 98, 108],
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w4-vfx-'))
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
  const ix = Math.round(x); const iy = Math.round(y)
  if (ix < 2 || ix >= w - 2 || iy < 2 || iy >= h - 2 || a <= 0) return
  const idx = (iy * w + ix) * 4
  const sa = Math.min(255, a) / 255
  const da = rgba[idx + 3] / 255
  const outA = sa + da * (1 - sa)
  if (outA <= 1e-4) return
  rgba[idx] = Math.round((r * sa + rgba[idx] * da * (1 - sa)) / outA)
  rgba[idx + 1] = Math.round((g * sa + rgba[idx + 1] * da * (1 - sa)) / outA)
  rgba[idx + 2] = Math.round((b * sa + rgba[idx + 2] * da * (1 - sa)) / outA)
  rgba[idx + 3] = Math.round(outA * 255)
}

function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 140, outlineAlpha = 235) {
  const copy = new Uint8ClampedArray(rgba)
  for (let y = 2; y < h - 2; y += 1) {
    for (let x = 2; x < w - 2; x += 1) {
      const idx = (y * w + x) * 4
      if (copy[idx + 3] >= minSolidAlpha) continue
      const hit =
        copy[((y - 1) * w + x) * 4 + 3] >= minSolidAlpha ||
        copy[((y + 1) * w + x) * 4 + 3] >= minSolidAlpha ||
        copy[(y * w + x - 1) * 4 + 3] >= minSolidAlpha ||
        copy[(y * w + x + 1) * 4 + 3] >= minSolidAlpha
      if (hit && rgba[idx + 3] < outlineAlpha) {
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

function packGrid(frames, fw, fh, cols = 4) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * fw
  const sheetH = rows * fh
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let fi = 0; fi < frames.length; fi += 1) {
    const cx = (fi % cols) * fw
    const cy = Math.floor(fi / cols) * fh
    const src = frames[fi]
    for (let y = 0; y < fh; y += 1) {
      const dstOff = ((cy + y) * sheetW + cx) * 4
      const srcOff = y * fw * 4
      sheetRgba.set(src.subarray(srcOff, srcOff + fw * 4), dstOff)
    }
  }
  return { sheetRgba, sheetW, sheetH, cols, rows }
}

// Helper: evaluate classical Taiji S-curve Yin (-1) vs Yang (+1) at normalized (nx, ny) inside unit disk
function evalTaijiSide(nx, ny, rotRad, eyeRadius = 0.17) {
  const c = Math.cos(rotRad); const s = Math.sin(rotRad)
  const rx = nx * c - ny * s
  const ry = nx * s + ny * c
  const dTop = Math.hypot(rx, ry + 0.5)
  const dBot = Math.hypot(rx, ry - 0.5)
  if (dTop < eyeRadius) return -1
  if (dBot < eyeRadius) return 1
  if (dTop < 0.5) return 1
  if (dBot < 0.5) return -1
  return rx >= 0 ? 1 : -1
}

function drawBaguaTrigrams(rgba, w, h, cx, cy, rInner, rOuter, rotRad, colRgb, alpha) {
  for (let ti = 0; ti < 8; ti += 1) {
    const a0 = rotRad + (ti * Math.PI) / 4
    const pattern = BAGUA_TRIGRAMS[ti]
    const cosA = Math.cos(a0); const sinA = Math.sin(a0)
    const tx = -sinA; const ty = cosA
    for (let b = 0; b < 3; b += 1) {
      const rBar = lerp(rInner, rOuter, (b + 0.5) / 3)
      const halfSpan = rBar * 0.22
      const broken = pattern[b] === 0
      const steps = Math.max(10, Math.ceil(halfSpan * 2.5))
      for (let s = 0; s <= steps; s += 1) {
        const u = (s / steps) * 2 - 1
        if (broken && Math.abs(u) < 0.24) continue
        const px = cx + cosA * rBar + tx * u * halfSpan
        const py = cy + sinA * rBar + ty * u * halfSpan
        for (let dr = -1; dr <= 1; dr += 1) {
          blendPixel(rgba, w, h, px + cosA * dr * 0.7, py + sinA * dr * 0.7, colRgb[0], colRgb[1], colRgb[2], alpha)
        }
      }
    }
  }
}

// 1) combat/vd-sword-than-mon-hit (76x76, immediate F0 peak azure-silk cross-spark on snap contact)
function bakeThanMonHit() {
  const w = 76; const h = 76; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const env = 1 - smoothstep(0.50, 1.0, t)
    const armLen = lerp(28, 35, smoothstep(0, 0.45, t))
    const armHalfW = lerp(4.6, 1.3, t)
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const d1 = Math.abs(dx * 0.78 + dy * 0.62)
        const a1 = Math.abs(dx * 0.62 - dy * 0.78)
        const d2 = Math.abs(dx * 0.62 - dy * 0.78)
        const a2 = Math.abs(dx * 0.78 + dy * 0.62)
        const s1 = a1 <= armLen ? Math.max(0, 1 - d1 / Math.max(0.75, armHalfW * (1 - a1 / (armLen + 2)))) : 0
        const s2 = a2 <= armLen * 0.84 ? Math.max(0, 1 - d2 / Math.max(0.65, armHalfW * 0.90 * (1 - a2 / (armLen * 0.84 + 2)))) : 0
        const diamond = Math.max(0, 1 - (Math.abs(dx) + Math.abs(dy)) / lerp(16, 6, t))
        const ringR = lerp(13, 29, t)
        const ring = Math.max(0, 1 - Math.abs(r - ringR) / 2.4) * (1 - t * 0.8) * 0.82
        const v = clamp01(Math.max(s1, s2, diamond, ring)) * env
        if (v > 0.10) {
          const [cr, cg, cb] = sampleRamp(AZURE_RAMP, clamp01(0.25 + v * 0.85))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 252))
        }
      }
    }
    for (let m = 0; m < 6; m += 1) {
      const ang = m * (Math.PI / 3) + 0.35
      const dist = lerp(14, 32, t) + (m % 2) * 2
      const mx = cx + Math.cos(ang) * dist
      const my = cy + Math.sin(ang) * dist
      if (t < 0.88) {
        blendPixel(rgba, w, h, mx, my, 238, 242, 242, Math.round(245 * (1 - t * 0.6)))
        blendPixel(rgba, w, h, mx - Math.cos(ang) * 2, my - Math.sin(ang) * 2, 134, 212, 240, Math.round(210 * (1 - t * 0.6)))
      }
    }
    applyDarkSelOut(rgba, w, h, INK_NAVY, 125, 240)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.75, 0.28, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-sword-than-mon-hit', name: 'Nhieu Nhu Chi Kiem Snap Spark', sheet: 'vd_sword_than_mon_hit.webp', w, h, frames, loop: false, pivot: [38, 38] }
}

// 2) combat/vd-quyen-mien-palm (84x84, minimalist subtle translucent ink-white Taiji imprint flash, zero hands/cones)
function bakeMienTaijiImprint() {
  const w = 84; const h = 84; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = (fi + 0.4) / 7.4
    const rad = lerp(22, 32, smoothstep(0, 0.55, t))
    const rot = lerp(-0.3, 0.65, t)
    const env = smoothstep(0.0, 0.14, t) * (1 - smoothstep(0.56, 1.0, t))
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const nr = r / Math.max(1, rad)
        if (nr <= 1.09) {
          const rim = Math.max(0, 1 - Math.abs(r - rad) / 2.2)
          if (rim > 0.22) {
            blendPixel(rgba, w, h, x, y, 228, 238, 242, Math.round(rim * 235 * env))
          } else if (nr < 0.96) {
            const side = evalTaijiSide(dx / rad, dy / rad, rot)
            const edgeFade = smoothstep(0.97, 0.80, nr)
            if (side > 0) {
              blendPixel(rgba, w, h, x, y, 232, 240, 242, Math.round(186 * edgeFade * env))
            } else {
              blendPixel(rgba, w, h, x, y, 26, 36, 52, Math.round(176 * edgeFade * env))
            }
          }
        }
      }
    }
    applyDarkSelOut(rgba, w, h, INK_SUMI, 120, 225)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.72, 0.26, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-quyen-mien-palm', name: 'Vo Dang Mien Chuong Taiji Imprint', sheet: 'vd_quyen_mien_palm.webp', w, h, frames, loop: false, pivot: [42, 42] }
}

// 3 & 4) combat/vd-quyen-bat-quai-yin / yang (128x128, strictly ONE clean flat-ground Taiji ring)
function bakeBatQuaiSingleRing(polarity) {
  const isYin = polarity === 'yin'
  const w = 128; const h = 128; const cx = w / 2; const cy = h / 2
  const ramp = isYin ? AZURE_RAMP : GOLD_RAMP
  const ink = isYin ? INK_NAVY : INK_WARM
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = (fi + 0.4) / 7.4
    const env = smoothstep(0.0, 0.14, t) * (1 - smoothstep(0.62, 1.0, t))
    const outerR = lerp(42, 56, smoothstep(0, 0.55, t))
    const innerR = outerR - 12
    const rot = (isYin ? 1 : -1) * lerp(0, 0.72, t)
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const outerBand = Math.max(0, 1 - Math.abs(r - outerR) / 2.4)
        const innerBand = Math.max(0, 1 - Math.abs(r - innerR) / 1.8)
        const ringV = Math.max(outerBand, innerBand * 0.88) * env
        if (ringV > 0.14) {
          const [cr, cg, cb] = sampleRamp(ramp, clamp01(ringV * 1.15))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(ringV * 244))
        } else if (r > innerR + 1 && r < outerR - 1) {
          blendPixel(rgba, w, h, x, y, ink[0] + 10, ink[1] + 14, ink[2] + 22, Math.round(88 * env))
        } else if (r < innerR - 2 && r > 2) {
          const side = evalTaijiSide(dx / (innerR - 2), dy / (innerR - 2), rot)
          const radialFade = smoothstep(innerR - 2, innerR * 0.72, r)
          const targetSide = isYin ? -1 : 1
          if (side === targetSide) {
            const [cr, cg, cb] = sampleRamp(ramp, 0.78)
            blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(145 * radialFade * env))
          } else {
            blendPixel(rgba, w, h, x, y, ink[0] + 12, ink[1] + 16, ink[2] + 24, Math.round(120 * radialFade * env))
          }
        }
      }
    }
    const trigCol = sampleRamp(ramp, 0.9)
    drawBaguaTrigrams(rgba, w, h, cx, cy, innerR + 2, outerR - 2, rot, trigCol, Math.round(230 * env))
    applyDarkSelOut(rgba, w, h, ink, 130, 236)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.74, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return {
    id: isYin ? 'combat/vd-quyen-bat-quai-yin' : 'combat/vd-quyen-bat-quai-yang',
    name: isYin ? 'Bat Quai Single Ground Ring Yin' : 'Bat Quai Single Ground Ring Yang',
    sheet: isYin ? 'vd_quyen_bat_quai_yin.webp' : 'vd_quyen_bat_quai_yang.webp',
    w, h, frames, loop: false, pivot: [64, 64],
  }
}

// 5) combat/vd-bat-quai-yinyang-burst (144x144, single clean flat-ground Yin-Yang detonation ring)
function bakeBatQuaiYinYangBurst() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = (fi + 0.4) / 7.4
    const env = smoothstep(0.0, 0.14, t) * (1 - smoothstep(0.62, 1.0, t))
    const outerR = lerp(46, 65, smoothstep(0, 0.58, t))
    const innerR = outerR - 14
    const rot = lerp(0, 1.15, t)
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx) - rot
        const isYangHalf = Math.sin(ang) >= 0
        const ramp = isYangHalf ? GOLD_RAMP : AZURE_RAMP
        const outerBand = Math.max(0, 1 - Math.abs(r - outerR) / 2.8)
        const innerBand = Math.max(0, 1 - Math.abs(r - innerR) / 2.0)
        const ringV = Math.max(outerBand, innerBand * 0.92) * env
        if (ringV > 0.14) {
          const [cr, cg, cb] = sampleRamp(ramp, clamp01(0.35 + ringV * 0.65))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(ringV * 248))
        } else if (r > innerR + 1 && r < outerR - 1) {
          const [cr, cg, cb] = isYangHalf ? [64, 38, 14] : [18, 38, 62]
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(108 * env))
        } else if (r < innerR - 3) {
          const side = evalTaijiSide(dx / (innerR - 3), dy / (innerR - 3), rot)
          const radialFade = smoothstep(innerR - 3, innerR * 0.72, r)
          const [cr, cg, cb] = side > 0 ? sampleRamp(GOLD_RAMP, 0.72) : sampleRamp(AZURE_RAMP, 0.6)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(188 * radialFade * env))
        }
      }
    }
    drawBaguaTrigrams(rgba, w, h, cx, cy, innerR + 2, outerR - 2, rot, [238, 238, 224], Math.round(235 * env))
    applyDarkSelOut(rgba, w, h, INK_SUMI, 130, 240)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.74, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-bat-quai-yinyang-burst', name: 'Bat Quai Yin-Yang Ground Burst', sheet: 'vd_bat_quai_yinyang_burst.webp', w, h, frames, loop: false, pivot: [72, 72] }
}

// 6) combat/vd-cv-falling-sword (64x144, NEW vertical Taoist sky-sword pointing -Y)
function bakeChanVoFallingSword() {
  const w = 64; const h = 144; const cx = w / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const shimmer = 0.5 + 0.5 * Math.sin(t * Math.PI * 2)
    // Pommel (y=12..24), grip (y=24..40), gold crossguard (y=40..50), blade (y=50..136, tip at y=136)
    for (let y = 4; y < h - 4; y += 1) {
      for (let x = 4; x < w - 4; x += 1) {
        const dx = x - cx
        const adx = Math.abs(dx)
        // Trailing silk tassel above pommel
        if (y >= 4 && y < 22) {
          const wave = Math.sin(y * 0.32 - fi * 0.9) * 3.2 * (1 - y / 24)
          if (Math.abs(dx - wave) < 2.1) {
            const [cr, cg, cb] = sampleRamp(AZURE_RAMP, 0.72)
            blendPixel(rgba, w, h, x, y, cr, cg, cb, 215)
          }
        }
        // Pommel orb
        if (Math.hypot(dx, y - 22) <= 4.4) {
          const [cr, cg, cb] = sampleRamp(GOLD_RAMP, 0.75 + 0.2 * shimmer)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, 250)
        }
        // Grip wrapped in dark jade-ink
        if (y >= 24 && y <= 40 && adx <= 2.4) {
          const wrap = ((y + fi) % 3 === 0) ? 0.55 : 0.25
          const [cr, cg, cb] = sampleRamp(AZURE_RAMP, wrap)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, 245)
        }
        // Ornate Daoist gold crossguard with upturned wings
        if (y >= 38 && y <= 50) {
          const wingY = 44 - Math.min(4, adx * 0.25)
          const guardHalfW = 14.5
          if (adx <= guardHalfW && Math.abs(y - wingY) <= lerp(3.4, 1.8, adx / guardHalfW)) {
            const [cr, cg, cb] = sampleRamp(GOLD_RAMP, clamp01(0.65 + (1 - adx / guardHalfW) * 0.35))
            blendPixel(rgba, w, h, x, y, cr, cg, cb, 252)
          }
        }
        // Double-edged azure-silver Daoist blade tapering to razor tip at y=136
        if (y >= 49 && y <= 136) {
          const u = (y - 49) / (136 - 49)
          const halfW = u < 0.78 ? lerp(5.8, 4.4, u / 0.78) : lerp(4.4, 0.4, (u - 0.78) / 0.22)
          if (adx <= halfW) {
            const ridge = 1 - adx / Math.max(0.6, halfW)
            const pulse = 0.14 * Math.sin(u * 12 - t * Math.PI * 2)
            const lum = clamp01(0.32 + ridge * 0.65 + pulse)
            const [cr, cg, cb] = sampleRamp(AZURE_RAMP, lum)
            blendPixel(rgba, w, h, x, y, cr, cg, cb, 252)
          } else if (adx <= halfW + 4.5) {
            // Subtle celestial sword-qi aura along blade flanks
            const aura = (1 - (adx - halfW) / 4.5) * (0.45 + 0.2 * shimmer)
            const [cr, cg, cb] = sampleRamp(AZURE_RAMP, 0.78)
            blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(aura * 145))
          }
        }
      }
    }
    applyDarkSelOut(rgba, w, h, INK_NAVY, 175, 242)
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-cv-falling-sword', name: 'Chan Vo Falling Sky Sword', sheet: 'vd_cv_falling_sword.webp', w, h, frames, loop: false, pivot: [32, 134] }
}

// 7) combat/vd-thai-cuc-kiem-seal (144x144, LOOPING flat-ground spinning Bagua Taiji ring)
function bakeThaiCucKiemSeal() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const phase = (fi / 8) * Math.PI * 2
    const pulse = 0.5 + 0.5 * Math.sin(phase)
    const outerR = 62
    const midR = 48
    const coreR = 32
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const outerBand = Math.max(0, 1 - Math.abs(r - outerR) / 2.6)
        const midBand = Math.max(0, 1 - Math.abs(r - midR) / 2.0)
        const coreBand = Math.max(0, 1 - Math.abs(r - coreR) / 2.0)
        const waveGlow = 0.82 + 0.18 * Math.sin(ang * 4 - phase)
        if (outerBand > 0.15 || midBand > 0.15) {
          const v = Math.max(outerBand, midBand * 0.92) * waveGlow
          const [cr, cg, cb] = sampleRamp(JADE_WHITE_RAMP, clamp01(0.45 + v * 0.55))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 242))
        } else if (coreBand > 0.15) {
          const [cr, cg, cb] = sampleRamp(AZURE_RAMP, 0.72 + 0.2 * pulse)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(coreBand * 235))
        } else if (r < coreR - 1.5) {
          const side = evalTaijiSide(dx / (coreR - 1.5), dy / (coreR - 1.5), phase * 0.25)
          const [cr, cg, cb] = side > 0 ? sampleRamp(JADE_WHITE_RAMP, 0.85) : sampleRamp(SUMI_RAMP, 0.22)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, side > 0 ? 185 : 195)
        } else if (r > midR + 1.5 && r < outerR - 1.5) {
          // Subtle ink wash behind Bagua band for daytime contrast
          blendPixel(rgba, w, h, x, y, 22, 34, 48, 86)
        }
      }
    }
    drawBaguaTrigrams(rgba, w, h, cx, cy, midR + 2.5, outerR - 2.5, 0, [224, 238, 242], 235)
    applyDarkSelOut(rgba, w, h, INK_SUMI, 130, 238)
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-thai-cuc-kiem-seal', name: 'Thai Cuc Kiem Spinning Bagua Ring', sheet: 'vd_thai_cuc_kiem_seal.webp', w, h, frames, loop: true, pivot: [72, 72] }
}

// 8) combat/vd-thai-cuc-kiem-bagua-hit (104x104, Wave 5B explosive pure B&W Taiji burst, F0 peak!)
function bakeThaiCucKiemBaguaHit() {
  const w = 104; const h = 104; const cx = w / 2; const cy = h / 2
  const frames = []
  const sparks = [
    { ang: 0.25, spd: 48, ink: false },
    { ang: 1.05, spd: 46, ink: true },
    { ang: 1.82, spd: 49, ink: false },
    { ang: 2.58, spd: 45, ink: true },
    { ang: 3.38, spd: 48, ink: false },
    { ang: 4.18, spd: 46, ink: true },
    { ang: 4.95, spd: 49, ink: false },
    { ang: 5.72, spd: 45, ink: true },
  ]
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    // F0..F2 instant peak Taiji core; bold twin crescent shockwaves & radial burst rays explode outward through F5.
    const sealEnv = 1 - smoothstep(0.42, 1.02, t)
    const arcEnv = (0.92 + 0.08 * smoothstep(0.0, 0.16, t)) * (1 - smoothstep(0.64, 1.12, t))
    const shockEnv = 1 - smoothstep(0.54, 1.06, t)
    const taijiR = lerp(19, 27, smoothstep(0, 0.36, t))
    const rot = lerp(0.15, 2.05, t)
    const arcR = lerp(30, 49, smoothstep(0.0, 0.72, t))
    const shockR = lerp(25, 47, smoothstep(0.0, 0.68, t))

    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)

        // Crisp expanding monochrome detonation shockwave ring around the bursting Taiji emblem.
        const shockBand = Math.max(0, 1 - Math.abs(r - shockR) / lerp(3.0, 1.6, t)) * shockEnv
        if (shockBand > 0.16) {
          const isInkSeg = Math.sin(ang * 2 - rot * 1.35) < 0
          const [cr, cg, cb] = isInkSeg ? sampleRamp(BW_BLACK_RAMP, 0.10) : sampleRamp(BW_WHITE_RAMP, clamp01(0.62 + shockBand * 0.38))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(shockBand * 238))
        }

        // Core crisp pure B&W spinning Taiji seal (unmistakable Yin-Yang fish + bold eyes).
        if (sealEnv > 0.05 && r <= taijiR + 2.4) {
          const rimOuter = Math.max(0, 1 - Math.abs(r - (taijiR + 1.1)) / 1.8)
          const rimInner = Math.max(0, 1 - Math.abs(r - (taijiR - 0.8)) / 1.4)
          if (r > taijiR - 0.4 && rimOuter > 0.22) {
            blendPixel(rgba, w, h, x, y, INK_PURE[0], INK_PURE[1], INK_PURE[2], Math.round(248 * sealEnv))
          } else if (rimInner > 0.28 && r > taijiR - 2.2) {
            blendPixel(rgba, w, h, x, y, 240, 242, 242, Math.round(246 * sealEnv))
          } else if (r <= taijiR - 1.1) {
            const side = evalTaijiSide(dx / (taijiR - 1.1), dy / (taijiR - 1.1), rot, 0.20)
            if (side > 0) {
              blendPixel(rgba, w, h, x, y, 240, 242, 242, Math.round(246 * sealEnv))
            } else {
              blendPixel(rgba, w, h, x, y, 14, 18, 24, Math.round(246 * sealEnv))
            }
          }
        }

        // Bold twin opposing B&W brush-crescent ink-energy arcs erupting radially outward (F0..F6).
        if (arcEnv > 0.04) {
          const relA = Math.atan2(Math.sin(ang - rot * 1.25), Math.cos(ang - rot * 1.25))
          const isWhiteArc = relA >= -Math.PI * 0.46 && relA <= Math.PI * 0.46
          const isBlackArc = Math.abs(relA) >= Math.PI * 0.54
          if (isWhiteArc || isBlackArc) {
            const arcSpan = isWhiteArc ? Math.cos(relA * 1.65) : Math.cos((Math.PI - Math.abs(relA)) * 1.65)
            const halfW = lerp(7.4, 3.0, t) * clamp01(arcSpan)
            const band = halfW > 0.55 ? Math.max(0, 1 - Math.abs(r - arcR) / halfW) : 0
            if (band > 0.12) {
              const v = band * arcEnv
              const [cr, cg, cb] = isWhiteArc
                ? sampleRamp(BW_WHITE_RAMP, clamp01(0.68 + v * 0.32))
                : sampleRamp(BW_BLACK_RAMP, clamp01(0.03 + (1 - v) * 0.12))
              blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 252))
            }
          }
        }
      }
    }

    // Crisp monochrome white & black radial burst streaks + ink-spark droplets radiating outward.
    for (const sp of sparks) {
      const dist = lerp(24, sp.spd, smoothstep(0.0, 0.84, t))
      const a = sp.ang + t * 0.38
      const spEnv = (1 - smoothstep(0.62, 1.12, t))
      if (spEnv > 0.08) {
        const [cr, cg, cb] = sp.ink ? [14, 18, 24] : [242, 242, 242]
        // Radial burst dash tail
        for (let k = 0; k < 7; k += 1) {
          const rStep = dist - k * 1.85
          if (rStep < taijiR * 0.85) continue
          const sx = cx + Math.cos(a) * rStep
          const sy = cy + Math.sin(a) * rStep
          const rad = k <= 1 ? 2.1 : 1.35
          for (let oy = -2; oy <= 2; oy += 1) {
            for (let ox = -2; ox <= 2; ox += 1) {
              if (ox * ox + oy * oy <= rad * rad) {
                blendPixel(rgba, w, h, sx + ox, sy + oy, cr, cg, cb, Math.round(248 * (1 - k * 0.12) * spEnv))
              }
            }
          }
        }
      }
    }

    applyDarkSelOut(rgba, w, h, INK_PURE, 125, 244)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.72, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-thai-cuc-kiem-bagua-hit', name: 'Thai Cuc Kiem Taiji Burst Hit', sheet: 'vd_thai_cuc_kiem_bagua_hit.webp', w, h, frames, loop: false, pivot: [52, 52] }
}

// 8b) combat/vd-cv-sword-hit (112x112, Wave 5B pure B&W Taiji ground explosion per Chan Vo sky beam!)
function bakeChanVoTaijiGroundHit() {
  const w = 112; const h = 112; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const env = 1 - smoothstep(0.56, 1.12, t)
    const taijiR = lerp(22, 34, smoothstep(0, 0.45, t))
    const shockR = lerp(26, 51, smoothstep(0, 0.72, t))
    const rot = lerp(0, 1.35, t)

    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)

        // Expanding outer B&W sumi-e shockwave ring (alternating white light & ink stroke arcs).
        const outerShock = Math.max(0, 1 - Math.abs(r - shockR) / lerp(3.6, 2.0, t))
        const innerEcho = Math.max(0, 1 - Math.abs(r - shockR * 0.78) / 1.9) * 0.8
        if (outerShock > 0.14 || innerEcho > 0.14) {
          const v = Math.max(outerShock, innerEcho) * env
          const isInkArc = Math.sin(ang * 2 - rot * 1.4) < 0
          const [cr, cg, cb] = isInkArc ? sampleRamp(BW_BLACK_RAMP, 0.12) : sampleRamp(BW_WHITE_RAMP, clamp01(0.55 + v * 0.45))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 248))
        }

        // Crisp pure B&W Taiji ground emblem expanding right at impact point.
        if (r <= taijiR + 2.2) {
          const rim = Math.max(0, 1 - Math.abs(r - taijiR) / 2.0)
          if (rim > 0.24) {
            const rimCol = Math.sin(ang * 2 - rot) >= 0 ? [238, 240, 242] : [16, 20, 26]
            blendPixel(rgba, w, h, x, y, rimCol[0], rimCol[1], rimCol[2], Math.round(246 * env))
          } else if (r < taijiR - 1.0) {
            const side = evalTaijiSide(dx / (taijiR - 1.0), dy / (taijiR - 1.0), rot, 0.19)
            if (side > 0) {
              blendPixel(rgba, w, h, x, y, 238, 240, 242, Math.round(234 * env))
            } else {
              blendPixel(rgba, w, h, x, y, 14, 18, 24, Math.round(236 * env))
            }
          }
        }
      }
    }

    // 8 monochrome ink-and-white radial spark dashes.
    for (let s = 0; s < 8; s += 1) {
      const a = s * (Math.PI / 4) + rot * 0.4
      const d0 = lerp(24, 48, smoothstep(0, 0.78, t))
      const isInk = (s & 1) === 1
      const [cr, cg, cb] = isInk ? [16, 20, 26] : [240, 242, 242]
      for (let k = 0; k < 5; k += 1) {
        const px = cx + Math.cos(a) * (d0 - k * 1.6)
        const py = cy + Math.sin(a) * (d0 - k * 1.6)
        blendPixel(rgba, w, h, px, py, cr, cg, cb, Math.round(238 * (1 - k * 0.16) * env))
      }
    }

    applyDarkSelOut(rgba, w, h, INK_PURE, 125, 240)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.74, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-cv-sword-hit', name: 'Chan Vo B&W Taiji Ground Explosion', sheet: 'vd_cv_sword_hit.webp', w, h, frames, loop: false, pivot: [56, 56] }
}

// 8c) combat/vd-bac-dau-constellation (144x144, Wave 5B grand 7-star pure B&W Taiji resonance ground burst!)
function bakeChanVoSevenStarTaiji() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const env = 1 - smoothstep(0.58, 1.12, t)
    const outerR = lerp(48, 67, smoothstep(0, 0.62, t))
    const midR = outerR - 13
    const taijiR = lerp(28, 39, smoothstep(0, 0.48, t))
    const rot = lerp(0, 1.15, t)

    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const outerBand = Math.max(0, 1 - Math.abs(r - outerR) / 2.8)
        const midBand = Math.max(0, 1 - Math.abs(r - midR) / 2.0)
        if (outerBand > 0.14 || midBand > 0.14) {
          const v = Math.max(outerBand, midBand * 0.92) * env
          const isInkHalf = Math.sin(ang * 2 - rot) < -0.15 && outerBand > 0.25
          const [cr, cg, cb] = isInkHalf ? [16, 20, 26] : sampleRamp(BW_WHITE_RAMP, clamp01(0.55 + v * 0.45))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 248))
        } else if (r > midR + 1.5 && r < outerR - 1.5) {
          // Subtle ink ring wash behind white Bagua bars for daytime legibility.
          blendPixel(rgba, w, h, x, y, 16, 20, 26, Math.round(135 * env))
        } else if (r <= taijiR + 2.0) {
          const rim = Math.max(0, 1 - Math.abs(r - taijiR) / 2.0)
          if (rim > 0.25) {
            blendPixel(rgba, w, h, x, y, 238, 240, 242, Math.round(245 * env))
          } else if (r < taijiR - 1.0) {
            const side = evalTaijiSide(dx / (taijiR - 1.0), dy / (taijiR - 1.0), rot, 0.19)
            if (side > 0) {
              blendPixel(rgba, w, h, x, y, 238, 240, 242, Math.round(238 * env))
            } else {
              blendPixel(rgba, w, h, x, y, 14, 18, 24, Math.round(240 * env))
            }
          }
        }
      }
    }

    drawBaguaTrigrams(rgba, w, h, cx, cy, midR + 2.5, outerR - 2.5, -rot * 0.4, [238, 240, 242], Math.round(240 * env))

    // 7 bright pure-white Big Dipper star-nodes flaring around the outer ring.
    for (let st = 0; st < 7; st += 1) {
      const a = rot * 0.5 + (st * Math.PI * 2) / 7
      const sx = cx + Math.cos(a) * outerR
      const sy = cy + Math.sin(a) * outerR
      for (let oy = -3; oy <= 3; oy += 1) {
        for (let ox = -3; ox <= 3; ox += 1) {
          const d = Math.hypot(ox, oy)
          if (d <= 2.4) {
            blendPixel(rgba, w, h, sx + ox, sy + oy, 242, 242, 242, Math.round(248 * env))
          } else if (d <= 3.3) {
            blendPixel(rgba, w, h, sx + ox, sy + oy, 14, 18, 24, Math.round(235 * env))
          }
        }
      }
    }

    applyDarkSelOut(rgba, w, h, INK_PURE, 125, 242)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.74, 0.22, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-bac-dau-constellation', name: 'Chan Vo 7-Star B&W Taiji Resonance', sheet: 'vd_bac_dau_constellation.webp', w, h, frames, loop: false, pivot: [72, 72] }
}

// 9) combat/vd-tcq-vortex-gather (144x144, NEW Phase 1 inward sumi-e xuanwo + faz spiral vortex)
function bakeTcqVortexGather() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = (fi + 0.4) / 7.4
    const env = smoothstep(0.0, 0.14, t) * (1 - smoothstep(0.86, 1.0, t) * 0.18)
    const outerR = lerp(63, 46, t)
    const spin = t * 3.1
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        if (r > 66) continue
        const ang = Math.atan2(dy, dx)
        const fazRing = Math.max(0, 1 - Math.abs(r - outerR) / 2.4)
        if (fazRing > 0.14) {
          const [cr, cg, cb] = sampleRamp(JADE_WHITE_RAMP, 0.8)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(fazRing * 230 * env))
        }
        const normR = r / Math.max(12, outerR)
        if (normR <= 0.98 && r >= 5) {
          // Bold dual interlocking inward logarithmic sumi-e black & jade-white xuanwo ribbons
          const spiralArg = ang * 2 + normR * 5.6 - spin * 2.4
          const arm = Math.sin(spiralArg)
          const radialEnv = smoothstep(0.98, 0.78, normR) * smoothstep(0.08, 0.24, normR)
          if (arm > 0.18) {
            const v = smoothstep(0.18, 0.72, arm) * radialEnv * env
            const [cr, cg, cb] = sampleRamp(JADE_WHITE_RAMP, clamp01(0.55 + v * 0.45))
            blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 240))
          } else if (arm < -0.18) {
            const v = smoothstep(0.18, 0.72, -arm) * radialEnv * env
            const [cr, cg, cb] = sampleRamp(SUMI_RAMP, clamp01(0.08 + (1 - v) * 0.25))
            blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 242))
          }
        }
        if (r < 14) {
          const side = evalTaijiSide(dx / 14, dy / 14, spin)
          const [cr, cg, cb] = side > 0 ? sampleRamp(JADE_WHITE_RAMP, 0.9) : sampleRamp(SUMI_RAMP, 0.1)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(220 * env))
        }
      }
    }
    drawBaguaTrigrams(rgba, w, h, cx, cy, Math.max(22, outerR - 10), outerR - 2, -spin * 0.5, [224, 238, 242], Math.round(215 * env))
    applyDarkSelOut(rgba, w, h, INK_SUMI, 125, 234)
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-tcq-vortex-gather', name: 'Thai Cuc Quyen Vortex Gather', sheet: 'vd_tcq_vortex_gather.webp', w, h, frames, loop: false, pivot: [72, 72] }
}

// 10) combat/vd-thai-cuc-quyen-ground (144x144, Wave 5B crisp B&W horizontal rising Taiji ring burst)
function bakeTcqGroundPushBurst() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const ringEnv = 1 - smoothstep(0.64, 1.12, t)
    const centerEnv = 1 - smoothstep(0.36, 0.82, t)
    // Open bold outer Taiji shockwave ring immediately at F0 so 3 stacked horizontal tiers read clearly (LOW->MID->HIGH).
    const shockR = lerp(46, 67, smoothstep(0, 0.52, t))
    const taijiR = lerp(22, 29, smoothstep(0, 0.40, t))
    const rot = lerp(0, 1.20, t)
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        // Purely circular fading shockwave & secondary ripple (zero angular polygon distortion).
        const mainShock = Math.max(0, 1 - Math.abs(r - shockR) / lerp(3.5, 2.2, t))
        const innerRipple = Math.max(0, 1 - Math.abs(r - shockR * 0.72) / 2.0) * 0.85
        if (mainShock > 0.14 || innerRipple > 0.14) {
          const v = Math.max(mainShock, innerRipple) * ringEnv
          const isInkStreak = Math.sin(ang * 2 - rot * 1.35) < 0.0 && mainShock > 0.22
          const [cr, cg, cb] = isInkStreak ? sampleRamp(BW_BLACK_RAMP, 0.08) : sampleRamp(BW_WHITE_RAMP, clamp01(0.62 + v * 0.38))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 252))
        } else if (centerEnv > 0.06 && r <= taijiR + 1.6) {
          const rim = Math.max(0, 1 - Math.abs(r - taijiR) / 2.0)
          if (rim > 0.22) {
            blendPixel(rgba, w, h, x, y, 240, 242, 242, Math.round(rim * 240 * centerEnv))
          } else if (r < taijiR - 1.0) {
            const side = evalTaijiSide(dx / (taijiR - 1.0), dy / (taijiR - 1.0), rot, 0.20)
            const [cr, cg, cb] = side > 0 ? [240, 242, 242] : [14, 18, 24]
            blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(186 * centerEnv))
          }
        }
      }
    }
    applyDarkSelOut(rgba, w, h, INK_PURE, 125, 244)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.76, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-thai-cuc-quyen-ground', name: 'Thai Cuc Quyen Rising Taiji Ring', sheet: 'vd_thai_cuc_quyen_ground.webp', w, h, frames, loop: false, pivot: [72, 72] }
}

// 11) combat/vd-thai-cuc-quyen-vortex (144x116, grounded explosive fx_Ink sumi-e splashes & pearl-jade droplets)
function bakeTcqInkSplashBurst() {
  const w = 144; const h = 116; const cx = w / 2; const cy = Math.round(h * 0.78)
  const frames = []
  const splashes = [
    { ang: -2.95, spd: 68, size: 3.4, ink: true, curve: 0.42 },
    { ang: -2.56, spd: 72, size: 3.0, ink: false, curve: 0.36 },
    { ang: -2.14, spd: 68, size: 3.6, ink: true, curve: -0.28 },
    { ang: -1.78, spd: 70, size: 3.2, ink: false, curve: 0.24 },
    { ang: -1.36, spd: 70, size: 3.6, ink: true, curve: -0.24 },
    { ang: -1.00, spd: 68, size: 3.2, ink: false, curve: 0.28 },
    { ang: -0.58, spd: 72, size: 3.0, ink: true, curve: -0.36 },
    { ang: -0.19, spd: 68, size: 3.4, ink: false, curve: -0.42 },
    { ang: -2.74, spd: 54, size: 2.3, ink: false, curve: 0.48 },
    { ang: -1.57, spd: 64, size: 2.8, ink: true, curve: 0.16 },
    { ang: -0.40, spd: 54, size: 2.3, ink: true, curve: -0.48 },
  ]
  const droplets = [
    { ang: -3.02, spd: 70, r: 1.8, ink: true },
    { ang: -2.64, spd: 74, r: 2.0, ink: false },
    { ang: -2.26, spd: 72, r: 1.7, ink: true },
    { ang: -1.90, spd: 76, r: 2.0, ink: false },
    { ang: -1.56, spd: 74, r: 1.9, ink: true },
    { ang: -1.22, spd: 76, r: 2.0, ink: false },
    { ang: -0.84, spd: 72, r: 1.7, ink: true },
    { ang: -0.48, spd: 74, r: 2.0, ink: false },
    { ang: -0.12, spd: 70, r: 1.8, ink: true },
    { ang: -2.42, spd: 58, r: 1.5, ink: false },
    { ang: -0.72, spd: 58, r: 1.5, ink: false },
  ]
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const env = 1 - smoothstep(0.56, 1.0, t)
    const arcR = lerp(24, 58, smoothstep(0, 0.62, t))
    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = (x - cx) * 0.86; const dy = (y - cy) * 1.15
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        if (ang > 0.12 && ang < Math.PI - 0.12) continue
        const brushJitter = Math.sin(ang * 5 + fi * 0.65) * 3.2
        const band1 = Math.max(0, 1 - Math.abs(r - (arcR + brushJitter)) / 2.5)
        const band2 = Math.max(0, 1 - Math.abs(r - (arcR * 0.64 - brushJitter * 0.7)) / 1.9)
        const gap = 0.5 + 0.5 * Math.sin(ang * 3 + t * 2.4)
        const v = Math.max(band1 * smoothstep(0.24, 0.68, gap), band2 * smoothstep(0.32, 0.72, 1 - gap) * 0.88) * env
        if (v > 0.14) {
          const isInk = Math.sin(ang * 2 + fi * 0.4) < 0.12
          const [cr, cg, cb] = isInk ? sampleRamp(SUMI_RAMP, 0.10) : sampleRamp(JADE_WHITE_RAMP, 0.94)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 244))
        }
      }
    }
    for (const sp of splashes) {
      const headDist = lerp(20, sp.spd, smoothstep(0, 0.74, t))
      const [cr, cg, cb] = sp.ink ? sampleRamp(SUMI_RAMP, 0.08) : sampleRamp(JADE_WHITE_RAMP, 0.95)
      const [tr, tg, tb] = sp.ink ? sampleRamp(SUMI_RAMP, 0.24) : sampleRamp(JADE_WHITE_RAMP, 0.70)
      for (let k = 0; k < 10; k += 1) {
        const u = k / 9
        const d = headDist * (1 - u * 0.54)
        const a = sp.ang + sp.curve * u * u
        const grav = t * t * 12 * (1 - u * 0.5)
        const px = cx + Math.cos(a) * d
        const py = cy + Math.sin(a) * d * 0.84 + grav
        const kr = Math.max(0.85, sp.size * (1 - u * 0.76) * lerp(1.12, 0.62, t))
        for (let oy = -Math.ceil(kr); oy <= Math.ceil(kr); oy += 1) {
          for (let ox = -Math.ceil(kr); ox <= Math.ceil(kr); ox += 1) {
            if (ox * ox + oy * oy <= kr * kr) {
              blendPixel(rgba, w, h, px + ox, py + oy, k <= 1 ? cr : tr, k <= 1 ? cg : tg, k <= 1 ? cb : tb, Math.round(242 * (1 - u * 0.42) * env))
            }
          }
        }
      }
    }
    for (const dr of droplets) {
      const d = lerp(26, dr.spd, smoothstep(0, 0.84, t))
      const px = cx + Math.cos(dr.ang) * d
      const py = cy + Math.sin(dr.ang) * d * 0.86 + t * t * 14
      const [cr, cg, cb] = dr.ink ? sampleRamp(SUMI_RAMP, 0.09) : sampleRamp(JADE_WHITE_RAMP, 0.96)
      for (let oy = -Math.ceil(dr.r); oy <= Math.ceil(dr.r); oy += 1) {
        for (let ox = -Math.ceil(dr.r); ox <= Math.ceil(dr.r); ox += 1) {
          if (ox * ox + oy * oy <= dr.r * dr.r) {
            blendPixel(rgba, w, h, px + ox, py + oy, cr, cg, cb, Math.round(244 * env))
          }
        }
      }
    }
    applyDarkSelOut(rgba, w, h, INK_SUMI, 120, 236)
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.75, 0.24, (fi - 6)))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return { id: 'combat/vd-thai-cuc-quyen-vortex', name: 'Thai Cuc Quyen Ink Splash Burst', sheet: 'vd_thai_cuc_quyen_vortex.webp', w, h, frames, loop: false, pivot: [72, 90] }
}

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
meta = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
CELL_S = 96; HDR = 22; GAP = 6; COLS = 8
total_h = sum(HDR + CELL_S * 2 + GAP for _ in meta) + GAP
total_w = COLS * (CELL_S + 2) + 16
cs = Image.new('RGBA', (total_w, total_h), (24, 26, 34, 255))
draw = ImageDraw.Draw(cs)
cy = GAP
for item in meta:
  draw.rectangle([4, cy, total_w - 4, cy + HDR - 2], fill=(38, 42, 54, 255))
  draw.text((10, cy + 4), f"{item['id']} | {item['w']}x{item['h']} | {item['n']}F @ 16fps | {item['bytes']} B", fill=(224, 240, 248, 255))
  cy += HDR
  for fi, fp in enumerate(item['framePaths']):
    x0 = 8 + fi * (CELL_S + 2)
    img = Image.open(fp).convert('RGBA')
    scale = min((CELL_S - 6) / img.width, (CELL_S - 6) / img.height)
    nw = max(1, int(round(img.width * scale))); nh = max(1, int(round(img.height * scale)))
    rs = img.resize((nw, nh), Image.NEAREST)
    ox = (CELL_S - nw) // 2; oy = (CELL_S - nh) // 2
    light = Image.new('RGBA', (CELL_S, CELL_S), (214, 206, 188, 255)); light.alpha_composite(rs, (ox, oy))
    dark = Image.new('RGBA', (CELL_S, CELL_S), (22, 26, 36, 255)); dark.alpha_composite(rs, (ox, oy))
    cs.alpha_composite(light, (x0, cy))
    cs.alpha_composite(dark, (x0, cy + CELL_S))
    draw.rectangle([x0 - 1, cy - 1, x0 + CELL_S, cy + CELL_S * 2], outline=(68, 74, 90, 255))
    draw.text((x0 + 3, cy + 2), f"F{fi}", fill=(36, 40, 48, 255))
  cy += CELL_S * 2 + GAP
os.makedirs(os.path.dirname(out_path), exist_ok=True)
cs.save(out_path)
`
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w4-cs-'))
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

function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const results = [
    bakeThanMonHit(),
    bakeMienTaijiImprint(),
    bakeBatQuaiSingleRing('yin'),
    bakeBatQuaiSingleRing('yang'),
    bakeBatQuaiYinYangBurst(),
    bakeChanVoFallingSword(),
    bakeChanVoTaijiGroundHit(),
    bakeChanVoSevenStarTaiji(),
    bakeThaiCucKiemSeal(),
    bakeThaiCucKiemBaguaHit(),
    bakeTcqVortexGather(),
    bakeTcqGroundPushBurst(),
    bakeTcqInkSplashBurst(),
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

main()
