#!/usr/bin/env node
// Bake Wave 5B Lang Ba Vi Bo Cuu Cung Do (Nine Palaces Lo Shu) 256x256 lossless WebP
// R/G/B/A flow-phase map -> public/assets/hd2d/fx/tp_lang_ba_cuu_cung_flow.webp:
//   R = crisp sumi-e Black Ink structural line mask
//   G = crisp luminous White inner meridian conduit mask
//   B = continuous 0..1 Flow-Phase coordinate (outer ring + octagon + Lo Shu 1->9 Nine Palaces lattice)
//   A = crisp alpha mask (open palace interiors remain transparent so terrain breathes cleanly)
// Updates fx-manifest.json entry 'combat/tp-lang-ba-cuu-cung' (256x256, 1x1, fps=16, loop=true)
// and generates test-results/wave5b-vodang-langba/contact_wave5b_vodang_langba.png.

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
const OUT_WEBP = path.join(FX_DIR, 'tp_lang_ba_cuu_cung_flow.webp')
const CONTACT_SHEET_OUT = path.join(REPO_ROOT, 'test-results', 'wave5b-vodang-langba', 'contact_wave5b_vodang_langba.png')

const W = 256
const H = 256
const CX = W / 2
const CY = H / 2

const BAGUA_TRIGRAMS = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
]

// Classical Lo Shu Nine Palaces cell coordinates (gx, gy in {-1, 0, +1}) in sacred 1..9 order:
//   4 (NW) | 9 (N) | 2 (NE)
//   3 (W)  | 5 (C) | 7 (E)
//   8 (SW) | 1 (S) | 6 (SE)
const LO_SHU_SEQUENCE = [
  { num: 1, gx: 0, gy: 1 },
  { num: 2, gx: 1, gy: -1 },
  { num: 3, gx: -1, gy: 0 },
  { num: 4, gx: -1, gy: -1 },
  { num: 5, gx: 0, gy: 0 },
  { num: 6, gx: 1, gy: 1 },
  { num: 7, gx: 1, gy: 0 },
  { num: 8, gx: -1, gy: 1 },
  { num: 9, gx: 0, gy: -1 },
]

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function smoothstep(e0, e1, x) {
  if (Math.abs(e1 - e0) < 1e-6) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
function fract(x) { return x - Math.floor(x) }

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
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}
function writeLosslessWebp(rgba, w, h, outPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w5b-lb-'))
  try {
    const tmpPng = path.join(tmpDir, 'flow.png')
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py = 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", lossless=True, quality=100, method=6)\n'
    const res = spawnSync('python', ['-c', py, tmpPng, outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Pillow WebP save failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outPath).size
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

// Segment SDF returning { dist, t } where t in [0, 1] along segment AB.
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax; const vy = by - ay
  const wx = px - ax; const wy = py - ay
  const lenSq = vx * vx + vy * vy
  const t = lenSq > 1e-6 ? clamp01((wx * vx + wy * vy) / lenSq) : 0
  const dx = px - (ax + vx * t)
  const dy = py - (ay + vy * t)
  return { dist: Math.hypot(dx, dy), t }
}

function evalTaijiSide(nx, ny, rotRad, eyeRadius = 0.21) {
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

function buildFlowMap() {
  const inkBuf = new Float32Array(W * H)
  const whiteBuf = new Float32Array(W * H)
  const phaseBuf = new Float32Array(W * H)
  const phaseWeightBuf = new Float32Array(W * H)
  const alphaBuf = new Float32Array(W * H)

  function stamp(x, y, ink, white, phase, alpha, weight = 1) {
    if (x < 2 || x >= W - 2 || y < 2 || y >= H - 2) return
    const idx = y * W + x
    if (ink > inkBuf[idx]) inkBuf[idx] = ink
    if (white > whiteBuf[idx]) whiteBuf[idx] = white
    if (alpha > alphaBuf[idx]) alphaBuf[idx] = alpha
    if (weight >= phaseWeightBuf[idx]) {
      phaseBuf[idx] = fract(phase)
      phaseWeightBuf[idx] = weight
    }
  }

  function strokeSegment(ax, ay, bx, by, inkHalfW, whiteHalfW, phase0, phase1, weight = 2) {
    const pad = Math.ceil(inkHalfW) + 2
    const minX = Math.max(2, Math.floor(Math.min(ax, bx)) - pad)
    const maxX = Math.min(W - 3, Math.ceil(Math.max(ax, bx)) + pad)
    const minY = Math.max(2, Math.floor(Math.min(ay, by)) - pad)
    const maxY = Math.min(H - 3, Math.ceil(Math.max(ay, by)) + pad)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const { dist, t } = distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by)
        if (dist > inkHalfW + 0.8) continue
        const inkM = 1 - smoothstep(inkHalfW - 0.7, inkHalfW + 0.7, dist)
        const whiteM = 1 - smoothstep(whiteHalfW - 0.65, whiteHalfW + 0.65, dist)
        const ph = phase0 + (phase1 - phase0) * t
        stamp(x, y, inkM, whiteM, ph, Math.max(inkM, whiteM), weight + whiteM)
      }
    }
  }

  // 1) Outer Sacred Circle Rim (R = 119) + Inner Compass Circle (R = 103)
  const R_OUTER = 118.5
  const R_INNER = 102.5
  for (let y = 2; y < H - 2; y += 1) {
    for (let x = 2; x < W - 2; x += 1) {
      const dx = x + 0.5 - CX
      const dy = y + 0.5 - CY
      const r = Math.hypot(dx, dy)
      const ang = Math.atan2(dy, dx)
      const angPhase = fract(ang / (Math.PI * 2) + 1)

      const dOuter = Math.abs(r - R_OUTER)
      if (dOuter <= 5.8) {
        const inkM = 1 - smoothstep(4.2, 5.6, dOuter)
        const whiteM = 1 - smoothstep(2.1, 3.1, dOuter)
        stamp(x, y, inkM, whiteM, angPhase, inkM, 3 + whiteM)
      }

      const dInner = Math.abs(r - R_INNER)
      if (dInner <= 4.4) {
        const inkM = 1 - smoothstep(3.0, 4.2, dInner)
        const whiteM = 1 - smoothstep(1.4, 2.3, dInner)
        stamp(x, y, inkM, whiteM, fract(1 - angPhase), inkM, 3 + whiteM)
      }
    }
  }

  // 2) Delicate 8 Song-Ming Bagua Trigrams in the outer collar (r = 106.5 .. 114.5)
  for (let ti = 0; ti < 8; ti += 1) {
    const a0 = (ti * Math.PI) / 4
    const pattern = BAGUA_TRIGRAMS[ti]
    const cosA = Math.cos(a0); const sinA = Math.sin(a0)
    const tx = -sinA; const ty = cosA
    const basePh = ti / 8
    for (let b = 0; b < 3; b += 1) {
      const rBar = 107.0 + b * 3.4
      const halfSpan = 10.5
      const broken = pattern[b] === 0
      if (broken) {
        const gap = 2.6
        strokeSegment(
          CX + cosA * rBar - tx * halfSpan, CY + sinA * rBar - ty * halfSpan,
          CX + cosA * rBar - tx * gap, CY + sinA * rBar - ty * gap,
          1.7, 0.9, basePh, basePh + 0.04, 2,
        )
        strokeSegment(
          CX + cosA * rBar + tx * gap, CY + sinA * rBar + ty * gap,
          CX + cosA * rBar + tx * halfSpan, CY + sinA * rBar + ty * halfSpan,
          1.7, 0.9, basePh + 0.04, basePh + 0.08, 2,
        )
      } else {
        strokeSegment(
          CX + cosA * rBar - tx * halfSpan, CY + sinA * rBar - ty * halfSpan,
          CX + cosA * rBar + tx * halfSpan, CY + sinA * rBar + ty * halfSpan,
          1.7, 0.9, basePh, basePh + 0.08, 2,
        )
      }
    }
  }

  // 3) Sacred Octagonal Ring (R_OCT = 94.5) framing the 3x3 Nine Palaces square
  const R_OCT = 94.5
  for (let k = 0; k < 8; k += 1) {
    const a0 = k * (Math.PI / 4) + Math.PI / 8
    const a1 = (k + 1) * (Math.PI / 4) + Math.PI / 8
    const ax = CX + Math.cos(a0) * R_OCT
    const ay = CY + Math.sin(a0) * R_OCT
    const bx = CX + Math.cos(a1) * R_OCT
    const by = CY + Math.sin(a1) * R_OCT
    strokeSegment(ax, ay, bx, by, 4.0, 2.1, k / 8, (k + 1) / 8, 4)

    // Delicate radial tether from octagon vertex to inner compass circle
    const ox = CX + Math.cos(a0) * R_INNER
    const oy = CY + Math.sin(a0) * R_INNER
    strokeSegment(ax, ay, ox, oy, 2.8, 1.35, k / 8, k / 8 + 0.04, 2)
  }

  // 4) Sacred 3x3 Nine Palaces (Cuu Cung) Calligraphic Lattice (S = 60 -> 3 cells of 40x40)
  const S = 60
  const C = 20
  // Outer square perimeter parameterized continuously 0..1 clockwise
  strokeSegment(CX - S, CY - S, CX + S, CY - S, 4.2, 2.25, 0.00, 0.25, 5)
  strokeSegment(CX + S, CY - S, CX + S, CY + S, 4.2, 2.25, 0.25, 0.50, 5)
  strokeSegment(CX + S, CY + S, CX - S, CY + S, 4.2, 2.25, 0.50, 0.75, 5)
  strokeSegment(CX - S, CY + S, CX - S, CY - S, 4.2, 2.25, 0.75, 1.00, 5)

  // Inner 3x3 grid dividers parameterized smoothly so light streams crisscross all 9 palaces!
  strokeSegment(CX - C, CY - S, CX - C, CY + S, 3.6, 1.9, 0.08, 0.58, 4.5)
  strokeSegment(CX + C, CY + S, CX + C, CY - S, 3.6, 1.9, 0.33, 0.83, 4.5)
  strokeSegment(CX - S, CY - C, CX + S, CY - C, 3.6, 1.9, 0.58, 1.08, 4.5)
  strokeSegment(CX + S, CY + C, CX - S, CY + C, 3.6, 1.9, 0.83, 1.33, 4.5)

  // Decorative Song-Ming corner fret brackets outside the 4 corners of the 3x3 square
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (let ci = 0; ci < corners.length; ci += 1) {
    const [sx, sy] = corners[ci]
    const cx0 = CX + sx * (S + 5)
    const cy0 = CY + sy * (S + 5)
    const ph = ci * 0.25
    strokeSegment(cx0, cy0, cx0 - sx * 12, cy0, 2.1, 0.95, ph, ph + 0.05, 3)
    strokeSegment(cx0, cy0, cx0, cy0 - sy * 12, 2.1, 0.95, ph, ph + 0.05, 3)
  }

  // 5) Continuous Lo Shu 1->2->3->4->5->6->7->8->9 winding Nine-Palaces meridian path + star nodes!
  const CELL_STEP = 40
  for (let i = 0; i < LO_SHU_SEQUENCE.length - 1; i += 1) {
    const a = LO_SHU_SEQUENCE[i]
    const b = LO_SHU_SEQUENCE[i + 1]
    const ax = CX + a.gx * CELL_STEP
    const ay = CY + a.gy * CELL_STEP
    const bx = CX + b.gx * CELL_STEP
    const by = CY + b.gy * CELL_STEP
    const ph0 = i / 8
    const ph1 = (i + 1) / 8
    // Delicate ink-bordered Lo Shu qi conduit threading strictly 1->2->3->4->5->6->7->8->9!
    strokeSegment(ax, ay, bx, by, 2.2, 1.05, ph0, ph1, 5.2)
  }

  for (let i = 0; i < LO_SHU_SEQUENCE.length; i += 1) {
    const node = LO_SHU_SEQUENCE[i]
    if (node.num === 5) continue // Center Palace 5 holds the Taiji Eye
    const nx = CX + node.gx * CELL_STEP
    const ny = CY + node.gy * CELL_STEP
    const ph = i / 8

    // Crisp B&W Lo Shu constellation node (ring + diamond) synced to exact 1..9 flow phase
    for (let oy = -10; oy <= 10; oy += 1) {
      for (let ox = -10; ox <= 10; ox += 1) {
        const px = Math.round(nx + ox)
        const py = Math.round(ny + oy)
        const r = Math.hypot(ox, oy)
        const manh = Math.abs(ox) + Math.abs(oy)
        const ringInk = 1 - smoothstep(1.5, 2.6, Math.abs(r - 7.8))
        const ringWhite = 1 - smoothstep(0.65, 1.5, Math.abs(r - 7.8))
        const starInk = 1 - smoothstep(4.8, 6.2, manh)
        const starWhite = 1 - smoothstep(3.0, 4.3, manh)
        const inkM = Math.max(ringInk, starInk)
        const whiteM = Math.max(ringWhite * 0.9, starWhite)
        if (inkM > 0.02 || whiteM > 0.02) {
          stamp(px, py, inkM, whiteM, ph, Math.max(inkM, whiteM), 6)
        }
      }
    }
  }

  // 6) Center Palace 5: Delicate Crisp Pure B&W Taiji Eye (R = 14.5)
  const R_TAIJI = 14.5
  for (let oy = -18; oy <= 18; oy += 1) {
    for (let ox = -18; ox <= 18; ox += 1) {
      const px = Math.round(CX + ox)
      const py = Math.round(CY + oy)
      const r = Math.hypot(ox, oy)
      if (r > R_TAIJI + 3.0) continue
      const angPh = fract(Math.atan2(oy, ox) / (Math.PI * 2) + 1)
      if (r >= R_TAIJI - 1.2) {
        const rimInk = 1 - smoothstep(1.2, 2.5, Math.abs(r - R_TAIJI))
        const rimWhite = 1 - smoothstep(0.4, 1.1, Math.abs(r - (R_TAIJI - 0.3)))
        if (rimInk > 0.02) stamp(px, py, rimInk, rimWhite, angPh, rimInk, 7)
      } else {
        const side = evalTaijiSide(ox / (R_TAIJI - 1.2), oy / (R_TAIJI - 1.2), 0.35, 0.22)
        if (side > 0) {
          // Yang white fish: solid white conduit with crisp outer rim
          stamp(px, py, 0.92, 1.0, angPh, 0.96, 7)
        } else {
          // Yin black fish: pure pitch-black ink with zero white
          stamp(px, py, 1.0, 0.0, angPh, 0.96, 7)
        }
      }
    }
  }

  const rgba = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i += 1) {
    const a = clamp01(alphaBuf[i])
    if (a <= 0.01) continue
    rgba[i * 4] = Math.round(clamp01(inkBuf[i]) * 255)
    rgba[i * 4 + 1] = Math.round(clamp01(whiteBuf[i]) * 255)
    rgba[i * 4 + 2] = Math.round(clamp01(phaseBuf[i]) * 255)
    rgba[i * 4 + 3] = Math.round(a * 255)
  }
  return rgba
}

// Simulate the exact linear-HDR -> sRGB GLSL flowing-light shader at time tSec for contact sheet visual review!
function simulateCuuCungShaderFrame(flowRgba, tSec) {
  const out = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i += 1) {
    const a = flowRgba[i * 4 + 3] / 255
    if (a <= 0.01) continue
    const inkMask = flowRgba[i * 4] / 255
    const conduitMask = flowRgba[i * 4 + 1] / 255
    const flowPhase = flowRgba[i * 4 + 2] / 255

    const d1 = fract(tSec * 0.65 - flowPhase)
    const c1 = Math.exp(-d1 * 9.0) * (1 - smoothstep(0.94, 1.0, d1)) + smoothstep(0.94, 1.0, d1) * 0.88
    const d2 = fract(-tSec * 0.95 - flowPhase)
    const c2 = Math.exp(-d2 * 11.5) * (1 - smoothstep(0.95, 1.0, d2)) + smoothstep(0.95, 1.0, d2) * 0.78
    const flowWave = clamp01(Math.max(c1, c2 * 0.90))
    const tipGlint = smoothstep(0.72, 0.97, flowWave)

    const streamLum = (0.15 + (0.94 - 0.15) * Math.pow(flowWave, 0.85)) + tipGlint * 0.20
    const gain = Math.min(1.12, streamLum)
    const linR = 0.004 * (1 - conduitMask) + 0.895 * gain * conduitMask
    const linG = 0.006 * (1 - conduitMask) + 0.922 * gain * conduitMask
    const linB = 0.009 * (1 - conduitMask) + 0.950 * gain * conduitMask
    const r = Math.round(Math.pow(clamp01(linR), 1 / 2.2) * 255)
    const g = Math.round(Math.pow(clamp01(linG), 1 / 2.2) * 255)
    const b = Math.round(Math.pow(clamp01(linB), 1 / 2.2) * 255)
    const outA = Math.round(clamp01(a * Math.max(inkMask * 0.98, conduitMask * (0.88 + 0.12 * flowWave))) * 255)
    out[i * 4] = Math.min(255, r)
    out[i * 4 + 1] = Math.min(255, g)
    out[i * 4 + 2] = Math.min(255, b)
    out[i * 4 + 3] = outA
  }
  return out
}

function buildWave5BContactSheet(flowRgba, bytesFlow) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const byId = new Map(manifest.effects.map((e) => [e.id, e]))
  const sheetIds = [
    'combat/vd-cv-sword-hit',
    'combat/vd-bac-dau-constellation',
    'combat/vd-thai-cuc-kiem-bagua-hit',
    'combat/vd-thai-cuc-quyen-ground',
  ]

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w5b-cs-'))
  try {
    const simPaths = []
    for (let fi = 0; fi < 8; fi += 1) {
      const simRgba = simulateCuuCungShaderFrame(flowRgba, fi * 0.18)
      const fp = path.join(tmpDir, `lb_sim_${fi}.png`)
      fs.writeFileSync(fp, encodePNG(W, H, simRgba))
      simPaths.push(fp)
    }

    const meta = {
      fxDir: FX_DIR,
      outPath: CONTACT_SHEET_OUT,
      sheets: sheetIds.map((id) => {
        const e = byId.get(id)
        if (!e) throw new Error(`Missing manifest entry ${id}`)
        return e
      }),
      cuuCungSim: {
        id: 'combat/tp-lang-ba-cuu-cung (256x256 R/G/B/A Flow Shader x8 Phases)',
        bytes: bytesFlow,
        framePaths: simPaths,
      },
    }

    const py = `
import json, os, sys
from PIL import Image, ImageDraw
meta = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
CELL_S = 104; HDR = 24; GAP = 8; COLS = 8
rows_count = len(meta['sheets']) + 1
total_h = rows_count * (HDR + CELL_S * 2 + GAP) + GAP
total_w = COLS * (CELL_S + 2) + 16
cs = Image.new('RGBA', (total_w, total_h), (24, 26, 34, 255))
draw = ImageDraw.Draw(cs)
cy = GAP

def paste_row(title, frames):
    global cy
    draw.rectangle([4, cy, total_w - 4, cy + HDR - 2], fill=(38, 42, 54, 255))
    draw.text((10, cy + 5), title, fill=(235, 240, 246, 255))
    cy += HDR
    for fi, img in enumerate(frames[:COLS]):
        x0 = 8 + fi * (CELL_S + 2)
        scale = min((CELL_S - 6) / img.width, (CELL_S - 6) / img.height)
        nw = max(1, int(round(img.width * scale))); nh = max(1, int(round(img.height * scale)))
        rs = img.resize((nw, nh), Image.NEAREST if img.width <= 160 else Image.BILINEAR)
        ox = (CELL_S - nw) // 2; oy = (CELL_S - nh) // 2
        light = Image.new('RGBA', (CELL_S, CELL_S), (214, 206, 188, 255)); light.alpha_composite(rs, (ox, oy))
        dark = Image.new('RGBA', (CELL_S, CELL_S), (22, 26, 36, 255)); dark.alpha_composite(rs, (ox, oy))
        cs.alpha_composite(light, (x0, cy))
        cs.alpha_composite(dark, (x0, cy + CELL_S))
        draw.rectangle([x0 - 1, cy - 1, x0 + CELL_S, cy + CELL_S * 2], outline=(68, 74, 90, 255))
        draw.text((x0 + 3, cy + 2), f"F{fi}", fill=(36, 40, 48, 255))
    cy += CELL_S * 2 + GAP

for s in meta['sheets']:
    im = Image.open(os.path.join(meta['fxDir'], s['sheet'])).convert('RGBA')
    fw, fh, cols, n = s['frameWidth'], s['frameHeight'], s['cols'], s['frameCount']
    frames = []
    for fi in range(n):
        rx = (fi % cols) * fw; ry = (fi // cols) * fh
        frames.append(im.crop((rx, ry, rx + fw, ry + fh)))
    paste_row(f"{s['id']} | {fw}x{fh} | {n}F @ {s['fps']}fps | {s['bytes']} B", frames)

lb = meta['cuuCungSim']
lb_frames = [Image.open(fp).convert('RGBA') for fp in lb['framePaths']]
paste_row(f"{lb['id']} | {lb['bytes']} B", lb_frames)

os.makedirs(os.path.dirname(meta['outPath']), exist_ok=True)
cs.save(meta['outPath'])
`
    const metaFile = path.join(tmpDir, 'cs.json')
    const pyFile = path.join(tmpDir, 'cs.py')
    fs.writeFileSync(metaFile, JSON.stringify(meta), 'utf8')
    fs.writeFileSync(pyFile, py, 'utf8')
    const res = spawnSync('python', [pyFile, metaFile], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const flowRgba = buildFlowMap()
  const bytes = writeLosslessWebp(flowRgba, W, H, OUT_WEBP)
  console.log(`[BAKED] combat/tp-lang-ba-cuu-cung -> tp_lang_ba_cuu_cung_flow.webp (${W}x${H}, 1F flow map, ${bytes} B)`)

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const entry = {
    id: 'combat/tp-lang-ba-cuu-cung',
    name: 'Lang Ba Cuu Cung Do Flow Map',
    category: 'combat',
    sheet: 'tp_lang_ba_cuu_cung_flow.webp',
    frameWidth: W,
    frameHeight: H,
    frameCount: 1,
    cols: 1,
    rows: 1,
    imageWidth: W,
    imageHeight: H,
    fps: 16,
    loop: true,
    pivot: [128, 128],
    bytes,
    mitAttribution: 'Hiep Khach Hanh HD-2D Original Baker',
  }
  const preserved = rawManifest.effects.filter((e) => e.id !== entry.id)
  const nextEffects = [...preserved, entry]
  fs.writeFileSync(
    MANIFEST_PATH,
    JSON.stringify({
      schemaVersion: '1.0.0-hd2d-fx',
      mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
      count: nextEffects.length,
      effects: nextEffects,
    }, null, 2) + '\n',
    'utf8',
  )
  buildWave5BContactSheet(flowRgba, bytes)
  console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length}) & wrote ${CONTACT_SHEET_OUT}`)
}

main()
