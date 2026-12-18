#!/usr/bin/env node
// Bake Track B Vo Dang HD-2D pixel-art combat sheets (16 FPS, 1px sel-out, luma <= 242):
//   1) combat/vd-thai-cuc-kiem-taiji-inner   -> vd_thai_cuc_kiem_taiji_inner.webp   (144x144, 4x2 8F @ 16FPS, loop=true)
//   2) combat/vd-thai-cuc-kiem-cuucung-outer -> vd_thai_cuc_kiem_cuucung_outer.webp (144x144, 4x2 8F @ 16FPS, loop=true, hollow r < 42)
//   3) combat/vd-thai-cuc-quyen-ground        -> vd_thai_cuc_quyen_ground.webp        (144x144, 4x2 8F @ 16FPS, circular rings only)
// Updates public/assets/hd2d/fx/fx-manifest.json and writes test-results/track-b/contact_track_b.png.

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
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'track-b', 'contact_track_b.png')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const INK_PURE = [12, 15, 20]

// 8 Bagua trigram patterns (3 bars: 1 = solid Yang, 0 = broken Yin)
const BAGUA_TRIGRAMS = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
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

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function lerp(a, b, t) { return a + (b - a) * t }
function smoothstep(e0, e1, x) {
  if (Math.abs(e1 - e0) < 1e-5) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-trackb-vfx-'))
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
      const halfSpan = rBar * 0.21
      const broken = pattern[b] === 0
      const steps = Math.max(12, Math.ceil(halfSpan * 2.5))
      for (let s = 0; s <= steps; s += 1) {
        const u = (s / steps) * 2 - 1
        if (broken && Math.abs(u) < 0.25) continue
        const px = cx + cosA * rBar + tx * u * halfSpan
        const py = cy + sinA * rBar + ty * u * halfSpan
        for (let dr = -1; dr <= 1; dr += 1) {
          blendPixel(rgba, w, h, px + cosA * dr * 0.72, py + sinA * dr * 0.72, colRgb[0], colRgb[1], colRgb[2], alpha)
        }
      }
    }
  }
}

// 1) combat/vd-thai-cuc-kiem-taiji-inner (144x144, 4x2 8F loop, crisp B&W inner Yin-Yang disc R ~ 60)
function bakeThaiCucKiemTaijiInner() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const phase = (fi / 8) * Math.PI * 2
    const rimPulse = 0.5 + 0.5 * Math.sin(phase)
    const discR = 60
    const innerEdge = discR - 2.6

    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        if (r > discR + 1.8) continue

        const outerBorder = Math.max(0, 1 - Math.abs(r - discR) / 1.8)
        if (outerBorder > 0.25 && r >= innerEdge) {
          const gleam = 0.5 + 0.5 * Math.sin(ang * 2 - phase)
          const [cr, cg, cb] = gleam > 0.38
            ? sampleRamp(BW_WHITE_RAMP, 0.78 + 0.22 * rimPulse)
            : sampleRamp(BW_BLACK_RAMP, 0.14)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, 245)
        } else if (r < discR - 1.2) {
          const nx = dx / (discR - 1.2)
          const ny = dy / (discR - 1.2)
          const side = evalTaijiSide(nx, ny, 0, 0.175)
          const radialShade = smoothstep(0.08, 0.96, r / discR)
          if (side > 0) {
            const [cr, cg, cb] = sampleRamp(BW_WHITE_RAMP, 0.64 + 0.34 * (1 - radialShade * 0.45))
            blendPixel(rgba, w, h, x, y, cr, cg, cb, 244)
          } else {
            const [cr, cg, cb] = sampleRamp(BW_BLACK_RAMP, 0.08 + 0.24 * (1 - radialShade))
            blendPixel(rgba, w, h, x, y, cr, cg, cb, 246)
          }
        }
      }
    }

    applyDarkSelOut(rgba, w, h, INK_PURE, 130, 242)
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return {
    id: 'combat/vd-thai-cuc-kiem-taiji-inner',
    name: 'Thai Cuc Kiem Inner Taiji Disc',
    sheet: 'vd_thai_cuc_kiem_taiji_inner.webp',
    w, h, frames, loop: true, pivot: [72, 72],
  }
}

// 2) combat/vd-thai-cuc-kiem-cuucung-outer (144x144, 4x2 8F loop, HOLLOW CENTER r < 42, circular Cuu Cung Bagua ring)
function bakeThaiCucKiemCuuCungOuter() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  const innerRimR = 45.2
  const midTrackR = 62.6
  const outerRimR = 66.8
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const phase = (fi / 8) * Math.PI * 2
    const pulse = 0.5 + 0.5 * Math.sin(phase)

    for (let y = 2; y < h - 2; y += 1) {
      for (let x = 2; x < w - 2; x += 1) {
        const dx = x - cx; const dy = y - cy
        const r = Math.hypot(dx, dy)
        if (r < 42.6 || r > 69.2) continue
        const ang = Math.atan2(dy, dx)

        // Annulus dark sumi-e ink backing band so B&W Bagua trigrams read boldly on all terrains.
        if (r >= innerRimR + 0.8 && r <= outerRimR - 0.8) {
          const [br, bg, bb] = sampleRamp(BW_BLACK_RAMP, 0.10)
          blendPixel(rgba, w, h, x, y, br, bg, bb, 198)
        }

        const innerBand = Math.max(0, 1 - Math.abs(r - innerRimR) / 2.0)
        const midBand = Math.max(0, 1 - Math.abs(r - midTrackR) / 1.45)
        const outerBand = Math.max(0, 1 - Math.abs(r - outerRimR) / 2.15)
        if (outerBand > 0.16) {
          const wave = 0.5 + 0.5 * Math.sin(ang * 4 - phase)
          const [cr, cg, cb] = wave > 0.24
            ? sampleRamp(BW_WHITE_RAMP, clamp01(0.56 + outerBand * 0.44))
            : sampleRamp(BW_BLACK_RAMP, 0.16)
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(outerBand * 246))
        }
        if (innerBand > 0.18 || midBand > 0.22) {
          const v = Math.max(innerBand, midBand * 0.88)
          const [cr, cg, cb] = sampleRamp(BW_WHITE_RAMP, clamp01(0.62 + 0.36 * pulse))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 240))
        }

        // 8 radial palace divider ticks (Cuu Cung grid notches strictly inside annulus r = 46..63).
        const palaceOffset = Math.abs(Math.sin((ang - Math.PI / 8) * 4))
        if (palaceOffset < 0.055 && r >= innerRimR + 1.4 && r <= outerRimR - 1.6) {
          const tickAlpha = r <= innerRimR + 4.4 || r >= midTrackR - 2.0 ? 228 : 130
          blendPixel(rgba, w, h, x, y, 224, 228, 234, tickAlpha)
        }
      }
    }

    drawBaguaTrigrams(rgba, w, h, cx, cy, 48.2, 60.2, 0, [238, 240, 242], 244)
    applyDarkSelOut(rgba, w, h, INK_PURE, 128, 238)

    // Guarantee strictly hollow interior (r < 42) so inner Taiji spins cleanly without overlap mud.
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (Math.hypot(x - cx, y - cy) < 42) {
          const idx = (y * w + x) * 4
          rgba[idx] = 0; rgba[idx + 1] = 0; rgba[idx + 2] = 0; rgba[idx + 3] = 0
        }
      }
    }

    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return {
    id: 'combat/vd-thai-cuc-kiem-cuucung-outer',
    name: 'Thai Cuc Kiem Outer Cuu Cung Ring',
    sheet: 'vd_thai_cuc_kiem_cuucung_outer.webp',
    w, h, frames, loop: true, pivot: [72, 72],
  }
}

// 3) combat/vd-thai-cuc-quyen-ground (144x144, 4x2 8F, purely circular B&W Taiji + circular rings, ZERO polygon/distort edges)
function bakeTcqGroundPushBurst() {
  const w = 144; const h = 144; const cx = w / 2; const cy = h / 2
  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const rgba = new Uint8ClampedArray(w * h * 4)
    const t = fi / 7
    const ringEnv = 1 - smoothstep(0.64, 1.12, t)
    const centerEnv = 1 - smoothstep(0.36, 0.82, t)
    const shockR = lerp(44, 66, smoothstep(0, 0.56, t))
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
          const [cr, cg, cb] = isInkStreak
            ? sampleRamp(BW_BLACK_RAMP, 0.08)
            : sampleRamp(BW_WHITE_RAMP, clamp01(0.62 + v * 0.38))
          blendPixel(rgba, w, h, x, y, cr, cg, cb, Math.round(v * 250))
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
    if (fi >= 6) applyBayerDissolve(rgba, w, h, lerp(0.76, 0.24, fi - 6))
    capMaxLuma(rgba)
    frames.push(rgba)
  }
  return {
    id: 'combat/vd-thai-cuc-quyen-ground',
    name: 'Thai Cuc Quyen Rising Taiji Ring',
    sheet: 'vd_thai_cuc_quyen_ground.webp',
    w, h, frames, loop: false, pivot: [72, 72],
  }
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-trackb-cs-'))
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
    bakeThaiCucKiemTaijiInner(),
    bakeThaiCucKiemCuuCungOuter(),
    bakeTcqGroundPushBurst(),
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
