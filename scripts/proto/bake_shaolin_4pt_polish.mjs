#!/usr/bin/env node
// Bake all 4 Shaolin VFX polish deliverables into public/assets/hd2d/fx/ and update fx-manifest.json:
//   1a) combat/tl-dai-luc-ground-crater -> tl_dai_luc_ground_crater.webp (160x160, 4x2 8F @ 16FPS, pure physical recessed soil handprint)
//   1b) combat/tl-sky-buddha-crater     -> tl_sky_buddha_crater.webp     (160x160, 4x2 8F @ 16FPS, grand deep physical soil handprint)
//   1c) combat/tl-dai-luc-sky-palm       -> tl_dai_luc_sky_palm.webp       (160x160, 4x2 8F @ 16FPS, pure translucent compressed-air palm)
//   1d) combat/tl-palm-air-shockwave     -> tl_palm_air_shockwave.webp     (192x128, 4x2 8F @ 16FPS, pixelfx impacts/ground-slam dust/air)
//   3)  combat/tl-tam-gioi-detonate-burst-> tl_tam_gioi_detonate_burst.webp(224x200, 4x2 8F @ 16FPS, pixelfx explosions/plasma-explosion)
//   4)  combat/tl-phuc-ma-18-spin-outer  -> tl_phuc_ma_18_spin_outer.webp  (160x112, 4x2 8F @ 16FPS, loop=true, outer wind rotor)
//
// Supports optional --crater-src <png> override to derive crater heightfield from an external depth/relief PNG.
// Outputs inspection proofs: test-results/shaolin-4pt/handprint_relief_512.png and contact_shaolin_4pt.png.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'shaolin-4pt')
const PIXELFX_ROOT =
  process.env.PIXELFX_ROOT ||
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pixelfx_src'

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const TWO_PI = Math.PI * 2

function resolveArgFlag(name) {
  for (let i = 2; i < process.argv.length; i += 1) {
    const a = process.argv[i]
    if (a === name && i + 1 < process.argv.length) return process.argv[i + 1]
    if (a.startsWith(`${name}=`)) return a.slice(name.length + 1)
  }
  return null
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
function lerp(a, b, t) { return a + (b - a) * t }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0))
  return t * t * (3 - 2 * t)
}

function hash2(ix, iy, seed = 17) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) | 0
  n = Math.imul(n, 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function valueNoise2D(x, y, seed = 17) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed)
  const b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed)
  const d = hash2(ix + 1, iy + 1, seed)
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy)
}

function fbm2D(x, y, octaves = 4, seed = 17) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 31)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / Math.max(1e-6, norm)
}

// --- PNG + Lossless WebP helpers ---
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
  const len = Buffer.allocUnsafe(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.allocUnsafe(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.allocUnsafe(h * (1 + w * 4))
  for (let y = 0; y < h; y += 1) {
    raw[y * (1 + w * 4)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1)
  }
  const ihdr = Buffer.allocUnsafe(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 7 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function writeLosslessWebpBatch(items) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-s4-webp-'))
  try {
    const meta = items.map((it, i) => {
      const pngPath = path.join(tmpDir, `${i}.png`)
      fs.writeFileSync(pngPath, encodePNG(it.w, it.h, it.rgba))
      return { pngPath, outPath: it.outPath }
    })
    const metaPath = path.join(tmpDir, 'meta.json')
    fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8')
    const py = [
      'import json, os, sys',
      'from PIL import Image',
      'for it in json.load(open(sys.argv[1], encoding="utf-8")):',
      '  im = Image.open(it["pngPath"]).convert("RGBA")',
      '  os.makedirs(os.path.dirname(it["outPath"]), exist_ok=True)',
      '  im.save(it["outPath"], "WEBP", lossless=True, quality=100, method=6)',
      '  print(os.path.basename(it["outPath"]), os.path.getsize(it["outPath"]))',
    ].join('\n')
    const res = spawnSync('python', ['-c', py, metaPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`WebP batch failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function loadOptionalCraterPng(pngPath, size = 512) {
  const py = [
    'import sys',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGBA").resize((int(sys.argv[2]), int(sys.argv[2])), Image.Resampling.LANCZOS)',
    'sys.stdout.buffer.write(im.tobytes())',
  ].join('\n')
  const res = spawnSync('python', ['-c', py, pngPath, String(size)], { encoding: 'buffer', maxBuffer: size * size * 8 })
  if (res.status !== 0) throw new Error(`Failed reading --crater-src ${pngPath}: ${res.stderr?.toString()}`)
  return new Uint8Array(res.stdout)
}

function packGrid(frames, w, h, cols = 4) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * w
  const sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let i = 0; i < frames.length; i += 1) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const fr = frames[i]
    for (let y = 0; y < h; y += 1) {
      sheetRgba.set(fr.subarray(y * w * 4, (y + 1) * w * 4), ((row * h + y) * sheetW + col * w) * 4)
    }
  }
  return { cols, rows, sheetW, sheetH, sheetRgba }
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

function capMaxLuma(rgba, maxChan = 242) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue
    if (rgba[i] > maxChan) rgba[i] = maxChan
    if (rgba[i + 1] > maxChan) rgba[i + 1] = maxChan
    if (rgba[i + 2] > maxChan) rgba[i + 2] = maxChan
  }
}

// =========================================================================
// Shared Anatomical 5-Finger Open Palm SDF (1:1 Alignment: Air Palm == Crater)
// Coordinate frame: [-1, 1] x [-1, 1], fingertips strictly pointing -Y (TOP)
// =========================================================================
function smin(a, b, k) {
  const h = clamp01(0.5 + (0.5 * (b - a)) / Math.max(1e-5, k))
  return lerp(b, a, h) - k * h * (1 - h)
}

function sdTaperedSegment(px, py, ax, ay, bx, by, rA, rB) {
  const pax = px - ax
  const pay = py - ay
  const bax = bx - ax
  const bay = by - ay
  const lenSq = Math.max(1e-6, bax * bax + bay * bay)
  const t = clamp01((pax * bax + pay * bay) / lenSq)
  const r = lerp(rA, rB, t)
  return { dist: Math.hypot(pax - bax * t, pay - bay * t) - r, t }
}

function sdRotEllipse(px, py, cx, cy, rx, ry, rotRad) {
  const cs = Math.cos(rotRad)
  const sn = Math.sin(rotRad)
  const dx = px - cx
  const dy = py - cy
  const lx = dx * cs + dy * sn
  const ly = -dx * sn + dy * cs
  return (Math.hypot(lx / rx, ly / ry) - 1) * Math.min(rx, ry)
}

// Returns exact anatomical hand signed distance + smooth C-inf sculpted palmar/phalanx depth (0..1.2).
// ZERO Buddhist swastika, ZERO Voronoi crease seams, ZERO cartoon stick fingers!
function evalAnatomicalHand(rawNx, rawNy) {
  const nx = rawNx + 0.03
  const ny = rawNy - 0.13

  // Unified smooth organic palm core (slightly narrower wrist heel, wider knuckle arch)
  const dCoreUpper = sdRotEllipse(nx, ny, 0.03, 0.06, 0.30, 0.20, 0.05)
  const dCoreLower = sdRotEllipse(nx, ny, 0.01, 0.30, 0.25, 0.21, -0.02)
  const dThenarWeb = sdRotEllipse(nx, ny, -0.17, 0.24, 0.18, 0.22, 0.30)
  let dPalm = smin(dCoreUpper, dCoreLower, 0.14)
  dPalm = smin(dPalm, dThenarWeb, 0.12)

  // Sculpted natural 4 fingers (Index, Middle, Ring, Pinky) with crisp finger-web separation & clear proportions
  const fingerDefs = [
    { ax: -0.22, ay: -0.02, bx: -0.34, by: -0.66, rA: 0.060, rB: 0.047, padScale: 0.96 },
    { ax: -0.03, ay: -0.07, bx: -0.05, by: -0.78, rA: 0.063, rB: 0.049, padScale: 1.04 },
    { ax: 0.15, ay: -0.04, bx: 0.23, by: -0.68, rA: 0.059, rB: 0.046, padScale: 0.96 },
    { ax: 0.29, ay: 0.05, bx: 0.48, by: -0.46, rA: 0.052, rB: 0.040, padScale: 0.88 },
  ]

  let dFingers = 1e6
  let fingerMod = 1.0
  for (let i = 0; i < fingerDefs.length; i += 1) {
    const f = fingerDefs[i]
    const seg = sdTaperedSegment(nx, ny, f.ax, f.ay, f.bx, f.by, f.rA, f.rB)
    const jointRipple = Math.sin(seg.t * Math.PI * 3) * 0.0045
    const df = seg.dist - jointRipple
    if (df < dFingers) {
      dFingers = df
      // Subtle phalanx pad fullness + slightly deeper distal fingertip print
      const crease = 0.90 + 0.10 * Math.abs(Math.sin(seg.t * Math.PI * 2.8))
      const tipBoost = 1.0 + 0.18 * smoothstep(0.66, 0.92, seg.t)
      fingerMod = crease * tipBoost * f.padScale
    }
  }

  // Opposable sculpted Thumb (distinct separated web gap from index finger)
  const thProx = sdTaperedSegment(nx, ny, -0.24, 0.28, -0.46, 0.09, 0.072, 0.058)
  const thDist = sdTaperedSegment(nx, ny, -0.46, 0.09, -0.62, -0.15, 0.058, 0.046)
  const dThumb = smin(thProx.dist, thDist.dist, 0.04)
  const thumbBlend = 1 - smoothstep(-0.02, 0.08, dThumb)
  const thumbTipBoost = 1.0 + 0.16 * smoothstep(0.45, 0.92, thDist.t)

  const dTotal = smin(dPalm, Math.min(dFingers, dThumb), 0.032)
  const insideMask = 1 - smoothstep(-0.016, 0.016, dTotal)

  // Smooth C-inf indentation profile from rim inward (ZERO sharp polygon seam lines!)
  const rimSlope = clamp01(Math.pow(clamp01(-dTotal / 0.095), 0.62))
  // Broad gentle Gaussian pads (thenar, hypothenar, metacarpal ball) and smooth palmar hollow
  const gThenar = Math.exp(-(Math.pow((nx + 0.15) / 0.18, 2) + Math.pow((ny - 0.24) / 0.20, 2))) * 0.22
  const gHypo = Math.exp(-(Math.pow((nx - 0.20) / 0.14, 2) + Math.pow((ny - 0.24) / 0.21, 2))) * 0.16
  const gBall = Math.exp(-(Math.pow((nx - 0.02) / 0.26, 2) + Math.pow((ny - 0.01) / 0.11, 2))) * 0.20
  const gHollow = Math.exp(-(Math.pow((nx - 0.01) / 0.14, 2) + Math.pow((ny - 0.21) / 0.13, 2))) * 0.28

  const digitWeight = 1 - smoothstep(-0.02, 0.06, dFingers)
  const digitScale = lerp(1.0, fingerMod, digitWeight)
  const thumbScale = lerp(1.0, thumbTipBoost, thumbBlend)

  const anatomyDepth = clamp01(
    rimSlope * (0.86 + gThenar + gHypo + gBall - gHollow) * digitScale * thumbScale,
  ) * insideMask

  return {
    d: dTotal,
    dPalm,
    insideMask,
    anatomyDepth,
    nx,
    ny,
  }
}

// =========================================================================
// 1A/1B) 512x512 -> 160x160 Physically-Lit Anatomical Heightfield + Normal/AO Crater Sculptor
// =========================================================================
function buildCraterCrackField(size, isGrand, seedBase) {
  const crackBuf = new Float32Array(size * size)
  const branches = isGrand ? 13 : 9
  const half = size * 0.5
  const maxReach = size * (isGrand ? 0.455 : 0.415)

  function carveSeg(x0, y0, x1, y1, halfW, depth) {
    const pad = Math.ceil(halfW + 3)
    const minX = Math.max(4, Math.floor(Math.min(x0, x1)) - pad)
    const maxX = Math.min(size - 5, Math.ceil(Math.max(x0, x1)) + pad)
    const minY = Math.max(4, Math.floor(Math.min(y0, y1)) - pad)
    const maxY = Math.min(size - 5, Math.ceil(Math.max(y0, y1)) + pad)
    const vx = x1 - x0
    const vy = y1 - y0
    const lenSq = Math.max(1e-4, vx * vx + vy * vy)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const t = clamp01(((x - x0) * vx + (y - y0) * vy) / lenSq)
        const dist = Math.hypot(x - (x0 + vx * t), y - (y0 + vy * t))
        if (dist > halfW + 1.5) continue
        const trench = (1 - smoothstep(halfW * 0.3, halfW + 0.6, dist)) * depth
        if (trench > crackBuf[y * size + x]) crackBuf[y * size + x] = trench
      }
    }
  }

  // Radiate primary & lightly-forked jagged cracks strictly from the outer soil berm outward
  for (let b = 0; b < branches; b += 1) {
    const a0 = (b / branches) * TWO_PI + (hash2(b, 1, seedBase) - 0.5) * 0.20
    const r0 = size * 0.21
    const totalLen = maxReach * (0.78 + hash2(b, 2, seedBase) * 0.20)
    let cx = half + Math.cos(a0) * r0
    let cy = half + Math.sin(a0) * r0
    let ang = a0
    const segs = 6
    const stepLen = (totalLen - r0) / segs
    for (let s = 0; s < segs; s += 1) {
      const u = s / segs
      ang += (hash2(b * 13 + s, 5, seedBase) - 0.5) * 0.42
      const nx = cx + Math.cos(ang) * stepLen
      const ny = cy + Math.sin(ang) * stepLen
      const hw = lerp(isGrand ? 2.5 : 2.0, 0.55, u)
      const dp = lerp(0.92, 0.24, u)
      carveSeg(cx, cy, nx, ny, hw, dp)
      if (s === 2 && hash2(b * 7 + s, 9, seedBase) > 0.35) {
        const side = hash2(b + s, 11, seedBase) > 0.5 ? 1 : -1
        const fa = ang + side * (0.28 + hash2(b, s, seedBase) * 0.24)
        const flen = stepLen * (1.35 + hash2(s, b, seedBase) * 0.65)
        const fx1 = nx + Math.cos(fa) * flen * 0.55
        const fy1 = ny + Math.sin(fa) * flen * 0.55
        const fa2 = fa + (hash2(s, b + 3, seedBase) - 0.5) * 0.28
        const fx2 = fx1 + Math.cos(fa2) * flen * 0.45
        const fy2 = fy1 + Math.sin(fa2) * flen * 0.45
        carveSeg(nx, ny, fx1, fy1, hw * 0.65, dp * 0.68)
        carveSeg(fx1, fy1, fx2, fy2, hw * 0.40, dp * 0.42)
      }
      cx = nx
      cy = ny
    }
  }
  return crackBuf
}

function buildSculptedHeightfield512(isGrand, optionalSrc512 = null) {
  const S = 512
  const half = S * 0.5
  const handScale = S * (isGrand ? 0.382 : 0.372)
  const H = new Float32Array(S * S)
  const handMaskBuf = new Float32Array(S * S)
  const handDistBuf = new Float32Array(S * S)
  const anatomyBuf = new Float32Array(S * S)
  const dishMaskBuf = new Float32Array(S * S)
  const crackBuf = buildCraterCrackField(S, isGrand, isGrand ? 701 : 409)

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const idx = y * S + x
      const dx = x - half
      const dy = y - half
      const radNorm = Math.hypot(dx, dy) / (S * 0.47)
      const nx = dx / handScale
      const ny = dy / handScale

      const hand = evalAnatomicalHand(nx, ny)
      const nCoarse = fbm2D(x * 0.025, y * 0.025, 3, 29) - 0.5
      const nMed = fbm2D(x * 0.085, y * 0.085, 3, 53) - 0.5
      const nFine = fbm2D(x * 0.24, y * 0.24, 2, 97) - 0.5

      // Optional --crater-src <png> override blends external depth/relief cleanly with sculpted profile
      let handPit = hand.anatomyDepth * (isGrand ? 1.18 : 1.04)
      if (optionalSrc512) {
        const a = optionalSrc512[idx * 4 + 3] / 255
        const luma = (optionalSrc512[idx * 4] * 0.3 + optionalSrc512[idx * 4 + 1] * 0.59 + optionalSrc512[idx * 4 + 2] * 0.11) / 255
        const extRelief = a * (0.58 - luma) * 1.35
        handPit = lerp(handPit, extRelief + handPit * 0.25, clamp01(a * 0.85))
      }

      // Shallow impact basin + raised displaced soil berm lip + cracks strictly outside finger-web perimeter
      const dish = (1 - smoothstep(0.28, 0.86, radNorm + nCoarse * 0.14)) * (isGrand ? 0.18 : 0.13)
      const bermBand = smoothstep(-0.015, 0.045, hand.d) * (1 - smoothstep(0.055, 0.21, hand.d))
      const soilBerm = bermBand * (0.46 + Math.max(0, nMed * 0.44 + nCoarse * 0.28)) * (isGrand ? 1.24 : 1.08)
      // Gate cracks outside hand.d >= 0.075 AND outside finger-web valley (hand.dPalm >= 0.09) so 5 fingers stay crystal clear!
      const outerCrackGate = smoothstep(0.055, 0.135, hand.d) * smoothstep(0.04, 0.15, hand.dPalm)
      const crackTrench = crackBuf[idx] * outerCrackGate * (isGrand ? 0.60 : 0.48) * (1 - smoothstep(0.68, 0.98, radNorm))

      const hVal =
        -handPit -
        dish -
        crackTrench +
        soilBerm +
        nMed * 0.065 +
        nFine * 0.032

      H[idx] = hVal
      handMaskBuf[idx] = hand.insideMask
      handDistBuf[idx] = hand.d
      anatomyBuf[idx] = hand.anatomyDepth
      dishMaskBuf[idx] = clamp01(Math.max(hand.insideMask, dish * 2.2, soilBerm * 2.8, crackTrench * 1.9))
    }
  }
  return { size: S, H, handMaskBuf, handDistBuf, anatomyBuf, dishMaskBuf, crackBuf }
}

// Shade 512x512 heightfield with top-left sunlight, sunlit lower-right cavity walls, and sculpted palmar relief -> return 512 RGBA
function shadeHeightfield512(hf, isGrand, crackProgress = 1.0, fadeAlpha = 1.0) {
  const S = hf.size
  const half = S * 0.5
  const rgba = new Uint8ClampedArray(S * S * 4)
  // Top-left directional sun vector (matches HKH isometric pixel-art light angle)
  const lx = -0.58
  const ly = -0.68
  const lz = 0.45

  // Pure physical earth & dark subsoil palette (ZERO gold paint, ZERO Swastika!)
  const SOIL_DEEP_PIT = [22, 16, 11]      // #16100b cast-shadow recessed cavity wall & fissure core
  const SOIL_SHADE = [50, 38, 25]         // #322619 shaded crater pit floor
  const SOIL_MID = [86, 66, 44]           // #56422c packed courtyard soil & palmar ridge
  const SOIL_WARM = [126, 98, 67]         // #7e6243 sunlit lower-right cavity wall & earthen edge
  const SOIL_LIP = [166, 134, 94]         // #a6865e dry upturned sunlit soil berm crest

  for (let y = 2; y < S - 2; y += 1) {
    for (let x = 2; x < S - 2; x += 1) {
      const idx = y * S + x
      const dx = x - half
      const dy = y - half
      const radNorm = Math.hypot(dx, dy) / (S * 0.47)
      if (radNorm > 1.0) continue

      const hC = hf.H[idx]
      const crackMask = 1 - smoothstep(crackProgress - 0.14, crackProgress + 0.02, radNorm * 0.92)
      const handGate = smoothstep(0.055, 0.135, hf.handDistBuf[idx])
      const crackHere = hf.crackBuf[idx] * crackMask * handGate
      const effH = hC + (hf.crackBuf[idx] * handGate - crackHere) * (isGrand ? 0.65 : 0.52)

      // Central difference height gradient -> physical surface normal
      const hL = hf.H[y * S + (x - 2)]
      const hR = hf.H[y * S + (x + 2)]
      const hU = hf.H[(y - 2) * S + x]
      const hD = hf.H[(y + 2) * S + x]
      const bumpScale = 9.2
      const gx = ((hL - hR) * 0.25) * bumpScale
      const gy = ((hU - hD) * 0.25) * bumpScale
      const invLen = 1 / Math.hypot(gx, gy, 1.0)
      const nx = gx * invLen
      const ny = gy * invLen
      const nz = invLen

      const ndotl = clamp01(nx * lx + ny * ly + nz * lz)

      // Balanced AO keeps shadow walls deep dark while preserving sunlit inner slopes & palmar mounds
      const hAvg = (hf.H[(y - 6) * S + x] + hf.H[(y + 6) * S + x] + hf.H[y * S + (x - 6)] + hf.H[y * S + (x + 6)]) * 0.25
      const concavity = clamp01((hAvg - effH) * 2.0)
      const pitDepth = clamp01(-effH * 0.88)
      const ao = clamp01(1 - pitDepth * 0.34 - concavity * 0.28 - crackHere * 0.28)

      // Soft organic perimeter alpha so crater blends seamlessly onto courtyard stone/dirt (zero square border!)
      const nEdge = fbm2D(x * 0.04, y * 0.04, 3, 141) * 0.12
      const radialFade = 1 - smoothstep(0.74, 0.98, radNorm + nEdge)
      const handMask = hf.handMaskBuf[idx]
      const featurePresence = clamp01(
        Math.max(
          handMask * 0.98,
          Math.pow(clamp01(crackHere * 1.4), 0.75) * 0.92,
          smoothstep(0.02, 0.16, Math.abs(effH)) * 0.96,
        ),
      )
      const alpha01 = clamp01(featurePresence * radialFade * fadeAlpha)
      if (alpha01 <= 0.02) continue

      const reliefShade = ndotl * 0.76 * ao
      const cavityTerm = -pitDepth * 0.18 + (effH > 0.04 ? effH * 0.85 : 0) - crackHere * 0.26
      const anatomyTerm = handMask * (hf.anatomyBuf[idx] * 0.12 - 0.08)
      const tone = clamp01(0.22 + reliefShade + cavityTerm + anatomyTerm)
      let rgb
      if (tone < 0.20) {
        const u = tone / 0.20
        rgb = [lerp(SOIL_DEEP_PIT[0], SOIL_SHADE[0], u), lerp(SOIL_DEEP_PIT[1], SOIL_SHADE[1], u), lerp(SOIL_DEEP_PIT[2], SOIL_SHADE[2], u)]
      } else if (tone < 0.44) {
        const u = (tone - 0.20) / 0.24
        rgb = [lerp(SOIL_SHADE[0], SOIL_MID[0], u), lerp(SOIL_SHADE[1], SOIL_MID[1], u), lerp(SOIL_SHADE[2], SOIL_MID[2], u)]
      } else if (tone < 0.70) {
        const u = (tone - 0.44) / 0.26
        rgb = [lerp(SOIL_MID[0], SOIL_WARM[0], u), lerp(SOIL_MID[1], SOIL_WARM[1], u), lerp(SOIL_MID[2], SOIL_WARM[2], u)]
      } else {
        const u = (tone - 0.70) / 0.30
        rgb = [lerp(SOIL_WARM[0], SOIL_LIP[0], u), lerp(SOIL_WARM[1], SOIL_LIP[1], u), lerp(SOIL_WARM[2], SOIL_LIP[2], u)]
      }

      // Subtle dry soil dust/grit flecks on sunlit berm & crater rim
      const grit = hash2(x >> 1, y >> 1, 313)
      if (effH > 0.07 && grit > 0.87) {
        rgb[0] = Math.min(168, rgb[0] + 18)
        rgb[1] = Math.min(138, rgb[1] + 14)
        rgb[2] = Math.min(98, rgb[2] + 10)
      }

      const o = idx * 4
      rgba[o] = Math.round(clamp(rgb[0], 12, 182))
      rgba[o + 1] = Math.round(clamp(rgb[1], 9, 150))
      rgba[o + 2] = Math.round(clamp(rgb[2], 7, 112))
      rgba[o + 3] = Math.round(alpha01 * 246)
    }
  }
  return rgba
}

function downsampleBoxRgba(srcRgba, srcW, srcH, dstW, dstH) {
  const out = new Uint8ClampedArray(dstW * dstH * 4)
  const scaleX = srcW / dstW
  const scaleY = srcH / dstH
  for (let dy = 0; dy < dstH; dy += 1) {
    const sy0 = Math.floor(dy * scaleY)
    const sy1 = Math.min(srcH, Math.ceil((dy + 1) * scaleY))
    for (let dx = 0; dx < dstW; dx += 1) {
      const sx0 = Math.floor(dx * scaleX)
      const sx1 = Math.min(srcW, Math.ceil((dx + 1) * scaleX))
      let rSum = 0; let gSum = 0; let bSum = 0; let aSum = 0; let n = 0
      for (let sy = sy0; sy < sy1; sy += 1) {
        for (let sx = sx0; sx < sx1; sx += 1) {
          const si = (sy * srcW + sx) * 4
          const a = srcRgba[si + 3] / 255
          rSum += srcRgba[si] * a
          gSum += srcRgba[si + 1] * a
          bSum += srcRgba[si + 2] * a
          aSum += a
          n += 1
        }
      }
      const di = (dy * dstW + dx) * 4
      if (aSum <= 1e-4 || n === 0) continue
      out[di] = Math.round(rSum / aSum)
      out[di + 1] = Math.round(gSum / aSum)
      out[di + 2] = Math.round(bSum / aSum)
      out[di + 3] = Math.round(clamp01(aSum / n) * 255)
    }
  }
  return out
}

function bakeEarthenHandprintCrater(hf, isGrand, id, name, sheet) {
  const W = 160
  const H = 160
  const frames = []
  // F0..F2: rapid soil punch-in & crack propagation; F3..F7: crisp full settled recessed crater (engine handles ~2.6s hold + ~0.9s fade!)
  const crackProgs = [0.58, 0.84, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]
  let settled512 = null
  let settled160 = null
  for (let fi = 0; fi < 8; fi += 1) {
    let fr
    if (fi >= 3 && settled160) {
      fr = new Uint8ClampedArray(settled160)
    } else {
      const raw512 = shadeHeightfield512(hf, isGrand, crackProgs[fi], fi === 0 ? 0.92 : 1.0)
      if (fi === 2) settled512 = raw512
      fr = downsampleBoxRgba(raw512, 512, 512, W, H)
      if (fi === 2) settled160 = new Uint8ClampedArray(fr)
    }
    if (fi <= 1) {
      for (let k = 0; k < 14; k += 1) {
        const a = (k / 14) * TWO_PI + fi * 0.25
        const r = 46 + fi * 12 + (k % 3) * 5
        const sx = Math.round(80 + Math.cos(a) * r)
        const sy = Math.round(80 + Math.sin(a) * r)
        blendPixel(fr, W, H, sx, sy, 168, 152, 128, fi === 0 ? 155 : 95)
        blendPixel(fr, W, H, sx + 1, sy, 140, 124, 102, fi === 0 ? 120 : 70)
      }
    }
    clearEdgeMargin(fr, W, H, 2)
    frames.push(fr)
  }
  return {
    spec: { id, name, sheet, w: W, h: H, frames, loop: false, pivot: [80, 80], mit: 'Hiep Khach Hanh HD-2D Soil Sculptor' },
    settled512,
  }
}

// =========================================================================
// 1C) Pure Near-Colorless Translucent Compressed-Air Sky Palm (160x160, 8F)
//     Derived 1:1 from evalAnatomicalHand(nx, ny) for exact touchdown match!
// =========================================================================
function bakeCompressedAirSkyPalm() {
  const W = 160
  const H = 160
  const cx = 80
  const cy = 80
  // Exact scale match to buildSculptedHeightfield512 (handScale = 512 * 0.372 -> at 160px = 160 * 0.372)
  const handScale = W * 0.372
  const frames = []

  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const isGather = fi <= 2
    const isPlunge = fi >= 3 && fi <= 5
    const gatherU = isGather ? fi / 2 : 1.0
    const fade = fi === 0 ? 0.72 : fi === 1 ? 0.88 : fi <= 5 ? 0.96 : fi === 6 ? 0.78 : 0.32
    const pulse = isGather ? lerp(0.92, 1.0, gatherU) : fi === 6 ? 1.04 : 1.09
    const rad = handScale * pulse

    for (let y = 2; y < H - 2; y += 1) {
      for (let x = 2; x < W - 2; x += 1) {
        const dx = x - cx
        const dy = y - cy
        const nx = dx / rad
        const ny = dy / rad
        const hand = evalAnatomicalHand(nx, ny)

        let alpha = 0
        let r = 232
        let g = 240
        let b = 246

        if (hand.d <= 0.065) {
          if (hand.d <= 0) {
            // Pure near-colorless translucent compressed air: crisp Fresnel refraction rim + watery-clear interior
            const edgeDist = -hand.d
            const outerRim = 1 - smoothstep(0.0, 0.044, edgeDist)
            const innerRim = smoothstep(0.014, 0.050, edgeDist) * (1 - smoothstep(0.050, 0.105, edgeDist))
            const waveRip = 0.5 + 0.5 * Math.sin((ny * 15 - fi * 1.35) + Math.sin(nx * 7.5) * 1.1)
            const swirlTex = fbm2D(nx * 5.0, ny * 5.0 - fi * 0.45, 3, 211)
            const gatherShape = isGather ? smoothstep(0.0, 0.82, 0.25 + gatherU * 0.75 + swirlTex * 0.45) : 1.0
            const bodyAlpha = (0.14 + hand.anatomyDepth * 0.15 + waveRip * 0.07 + swirlTex * 0.08) * gatherShape
            alpha = Math.max(bodyAlpha, outerRim * 0.90 * (0.58 + 0.42 * gatherU), innerRim * 0.26 * gatherShape)
            if (outerRim > 0.42) {
              r = 242; g = 244; b = 246
            } else {
              r = 224; g = 235; b = 244
            }
          } else {
            const halo = clamp01(1 - hand.d / 0.065)
            alpha = halo * 0.24 * (isGather ? 0.55 + 0.45 * gatherU : 1.0)
            r = 228; g = 238; b = 246
          }
        }

        // Gather swirl currents (F0..F2): translucent compressed-air ribbons spiraling inward into the palm
        if (isGather) {
          const distR = Math.hypot(dx, dy)
          const ang = Math.atan2(dy, dx)
          const targetR = lerp(66, 26, gatherU)
          const swirlBand = Math.exp(-Math.pow((distR - targetR) / 11.0, 2))
          const spiralArm = Math.pow(Math.max(0, Math.cos(ang * 3 - distR * 0.085 + fi * 1.25)), 2.5)
          const innerBand = Math.exp(-Math.pow((distR - targetR * 0.56) / 8.5, 2)) * Math.pow(Math.max(0, Math.sin(ang * 2 + distR * 0.1 - fi * 1.4)), 2)
          const streamVal = Math.max(swirlBand * (0.34 + 0.66 * spiralArm), innerBand * 0.68) * (1 - gatherU * 0.24)
          if (streamVal > 0.10) {
            const sAlpha = streamVal * 0.62
            if (sAlpha > alpha) {
              alpha = sAlpha
              r = 238; g = 242; b = 246
            }
          }
        }

        // Plunge slipstream wind streaks (F3..F5): crisp silver-white vertical air wakes flanking fingers & palm edge
        if (isPlunge) {
          const streakNoise = Math.pow(Math.max(0, Math.sin(nx * 22 + fi * 0.75)), 9)
          const wakeZone = smoothstep(-0.82, -0.25, ny) * (1 - smoothstep(0.35, 0.80, ny)) * smoothstep(0.02, 0.15, hand.d) * (1 - smoothstep(0.15, 0.36, hand.d))
          const wakeAlpha = wakeZone * streakNoise * 0.54
          if (wakeAlpha > alpha) {
            alpha = wakeAlpha
            r = 238; g = 242; b = 246
          }
        }

        // Touchdown air burst dispersion (F6..F7): radial air wisps dispersing cleanly without any fake oval ring
        if (fi >= 6) {
          const ang = Math.atan2(dy, dx)
          const wispNoise = Math.pow(Math.max(0, Math.cos(ang * 7 + fi * 0.9)), 4)
          const burstZone = smoothstep(0.0, 0.18, hand.d) * (1 - smoothstep(0.18, 0.44, hand.d))
          const wispAlpha = burstZone * wispNoise * (fi === 6 ? 0.50 : 0.24)
          if (wispAlpha > alpha) {
            alpha = wispAlpha
            r = 236; g = 242; b = 246
          }
        }

        const finalAlpha = Math.round(clamp01(alpha * fade) * 255)
        if (finalAlpha > 3) blendPixel(out, W, H, x, y, r, g, b, finalAlpha)
      }
    }

    if (fi >= 6) {
      const thresh = fi === 6 ? 0.72 : 0.42
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          const i = (y * W + x) * 4
          if (out[i + 3] > 0 && BAYER_4X4[((y & 3) << 2) | (x & 3)] > thresh) {
            out[i + 3] = Math.round(out[i + 3] * (fi === 6 ? 0.6 : 0.3))
          }
        }
      }
    }
    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }

  return {
    id: 'combat/tl-dai-luc-sky-palm',
    name: 'Thieu Lam Translucent Compressed-Air Sky Palm',
    sheet: 'tl_dai_luc_sky_palm.webp',
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [80, 80],
    mit: 'Hiep Khach Hanh HD-2D Air Sculptor',
  }
}

// =========================================================================
// 1D) tl_palm_air_shockwave (192x128, 8F) from real pixelfx impacts/ground-slam
// =========================================================================
async function bakePixelfxGroundSlamShockwave(core) {
  const slamMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'impacts', 'ground-slam.js')).href)
  const [srcW, srcH] = slamMod.meta.size
  const [ox, oy] = slamMod.meta.origin
  const outW = 192
  const outH = 128
  // Place pixelfx ground line (oy=164) at row 108 -> 20px below oy keeps full front band ring unclipped!
  const cropX0 = ox - Math.floor(outW / 2)
  const cropY0 = oy - 108

  const frameBuf = core.createFrame(srcW, srcH)
  const fx = core.createFx(slamMod, {
    x: ox,
    y: oy,
    palette: ['#42362a', '#645443', '#8c7d6c', '#b4aea4', '#d8dee4', '#edf2f7', '#ffffff'],
    stone: '#735a3d',
    reach: 62,
    seed: 5,
  })

  // Sample 8 key moments across the punchiest 0.02..1.38s impact->dust->dissipation curve
  const sampleTimes = [0.02, 0.08, 0.16, 0.28, 0.44, 0.66, 0.96, 1.38]
  const frames = []
  let curT = 0
  for (let fi = 0; fi < sampleTimes.length; fi += 1) {
    const dt = Math.max(0, sampleTimes[fi] - curT)
    if (dt > 0) {
      fx.update(dt)
      curT = sampleTimes[fi]
    }
    core.clearFrame(frameBuf)
    fx.draw(frameBuf)
    const fullRgba = core.composite(frameBuf, new Uint8ClampedArray(srcW * srcH * 4), null, 0.34)
    const out = new Uint8ClampedArray(outW * outH * 4)
    const endFade = fi === 6 ? 0.68 : fi === 7 ? 0.32 : 1.0

    for (let y = 3; y < outH - 3; y += 1) {
      const sy = cropY0 + y
      if (sy < 0 || sy >= srcH) continue
      const relGroundY = sy - oy
      if (relGroundY > 14) continue
      const floorFade = relGroundY > 10 ? Math.max(0, 1 - (relGroundY - 10) / 4.5) : 1.0
      for (let x = 3; x < outW - 3; x += 1) {
        const sx = cropX0 + x
        if (sx < 0 || sx >= srcW) continue
        // Suppress ground-slam's tiny internal central cracks below ground line so our 3D handprint crater shines through!
        if (relGroundY > 2 && Math.abs(sx - ox) < 28 && relGroundY > 3) {
          // Allow front shock ring arc (which sits near y ~ +10 at center) while hiding static central dent cracks at y = 3..7
          if (relGroundY < 8) continue
        }
        const si = (sy * srcW + sx) * 4
        const a = Math.round(fullRgba[si + 3] * floorFade * endFade)
        if (a <= 4) continue
        const di = (y * outW + x) * 4
        out[di] = Math.min(242, fullRgba[si])
        out[di + 1] = Math.min(242, fullRgba[si + 1])
        out[di + 2] = Math.min(242, fullRgba[si + 2])
        out[di + 3] = a
      }
    }
    clearEdgeMargin(out, outW, outH, 3)
    frames.push(out)
  }

  return {
    id: 'combat/tl-palm-air-shockwave',
    name: 'Thieu Lam Pixelfx Ground-Slam Air & Dust Shockwave',
    sheet: 'tl_palm_air_shockwave.webp',
    w: outW,
    h: outH,
    frames,
    loop: false,
    pivot: [Math.floor(outW / 2), 108],
    mit: 'patch-gg/pixelfx (MIT)',
  }
}

// =========================================================================
// 3) tl_tam_gioi_detonate_burst (224x200, 8F) from real pixelfx explosions/plasma-explosion
//    Full unclipped native bounds recolored to Luc Dao Hoa Kim (crimson-amber-gold-white)
// =========================================================================
async function bakePixelfxTamGioiPlasmaBurst(core) {
  const plasmaMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'explosions', 'plasma-explosion.js')).href)
  const [srcW, srcH] = plasmaMod.meta.size
  const [ox, oy] = plasmaMod.meta.origin
  const outW = srcW
  const outH = srcH

  const frameBuf = core.createFrame(srcW, srcH)
  const fx = core.createFx(plasmaMod, {
    x: ox,
    y: oy,
    palette: ['#28080a', '#7c1414', '#c83416', '#f27820', '#ffba42', '#ffea98', '#ffffff'],
    accent: ['#360612', '#8c121e', '#dc3824', '#ff8e3c', '#ffe29a'],
    seed: 7,
  })

  const sampleTimes = [0.04, 0.12, 0.20, 0.29, 0.38, 0.48, 0.60, 0.76]
  const frames = []
  let curT = 0
  for (let fi = 0; fi < sampleTimes.length; fi += 1) {
    const dt = Math.max(0, sampleTimes[fi] - curT)
    if (dt > 0) {
      fx.update(dt)
      curT = sampleTimes[fi]
    }
    core.clearFrame(frameBuf)
    fx.draw(frameBuf)
    const fullRgba = core.composite(frameBuf, new Uint8ClampedArray(srcW * srcH * 4), null, 0.40)
    const out = new Uint8ClampedArray(outW * outH * 4)
    const endFade = fi === 7 ? 0.50 : 1.0

    for (let y = 3; y < outH - 3; y += 1) {
      for (let x = 3; x < outW - 3; x += 1) {
        const si = (y * srcW + x) * 4
        const a = Math.round(fullRgba[si + 3] * endFade)
        if (a <= 4) continue
        out[si] = Math.min(242, fullRgba[si])
        out[si + 1] = Math.min(242, fullRgba[si + 1])
        out[si + 2] = Math.min(242, fullRgba[si + 2])
        out[si + 3] = a
      }
    }
    clearEdgeMargin(out, outW, outH, 3)
    frames.push(out)
  }

  return {
    id: 'combat/tl-tam-gioi-detonate-burst',
    name: 'Thieu Lam Tam Gioi Pixelfx Plasma Explosion',
    sheet: 'tl_tam_gioi_detonate_burst.webp',
    w: outW,
    h: outH,
    frames,
    loop: false,
    pivot: [ox, oy],
    mit: 'patch-gg/pixelfx (MIT)',
  }
}

// =========================================================================
// 4) tl_phuc_ma_18_spin_outer (160x112, 8F, loop=true): Outer cyclone ring matching
//    tl_phuc_ma_18_spin.webp style with strictly hollow center & attack-range span!
// =========================================================================
function bakePhucMa18SpinOuter() {
  const W = 160
  const H = 112
  const cx = 80
  const cy = 56
  const GOLD_RAMP = [
    [168, 108, 28],
    [224, 168, 56],
    [240, 208, 104],
    [242, 230, 162],
    [242, 240, 202],
  ]
  const sampleGold = (t) => {
    const u = clamp01(t) * (GOLD_RAMP.length - 1)
    const i = Math.min(GOLD_RAMP.length - 2, Math.floor(u))
    const f = u - i
    return [
      Math.round(lerp(GOLD_RAMP[i][0], GOLD_RAMP[i + 1][0], f)),
      Math.round(lerp(GOLD_RAMP[i][1], GOLD_RAMP[i + 1][1], f)),
      Math.round(lerp(GOLD_RAMP[i][2], GOLD_RAMP[i + 1][2], f)),
    ]
  }

  const frames = []
  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const phase = (fi / 8) * TWO_PI
    // 3 outer wind-sweep tiers matching tl_phuc_ma_18_spin.webp long sweeping ribbon cadence (arms 2,3,2), strictly hollow center!
    const ribbons = [
      { yOff: -12, rx: 69, ry: 22, thick: 7.4, arms: 2, dir: 1, alphaMax: 238, phaseOff: 0.45 },
      { yOff: 2, rx: 75, ry: 25, thick: 8.6, arms: 3, dir: 1, alphaMax: 248, phaseOff: 1.40 },
      { yOff: 15, rx: 67, ry: 22, thick: 7.0, arms: 2, dir: 1, alphaMax: 228, phaseOff: 2.35 },
    ]
    for (let y = 3; y < H - 3; y += 1) {
      for (let x = 3; x < W - 3; x += 1) {
        let bestS = 0
        let bestAlpha = 0
        let isInkTail = false
        for (const rb of ribbons) {
          const ex = (x - cx) / rb.rx
          const ey = (y - (cy + rb.yOff)) / rb.ry
          const distEll = Math.hypot(ex, ey)
          // Strictly hollow center so inner cyclone & hero stay 100% clear!
          if (distEll < 0.74 || distEll > 1.07) continue
          const radialDist = Math.abs(distEll - 0.93) * rb.rx
          if (radialDist > rb.thick) continue
          const ang = Math.atan2(ey, ex)
          const rawArc = ((ang - phase * rb.dir - rb.phaseOff) * rb.arms) % TWO_PI
          const normArc = ((rawArc + TWO_PI * 2) % TWO_PI) / TWO_PI
          if (normArc > 0.64) continue
          const arcProfile = Math.sin((normArc / 0.64) * Math.PI)
          const radialProfile = 1 - radialDist / rb.thick
          const s = clamp01(radialProfile * arcProfile)
          if (s > bestS) {
            bestS = s
            bestAlpha = Math.round(s * rb.alphaMax)
            isInkTail = normArc > 0.46
          }
        }
        if (bestS < 0.16) continue
        if (isInkTail && bestS < 0.48) {
          blendPixel(out, W, H, x, y, 72, 42, 16, Math.round(bestAlpha * 0.72))
        } else {
          const rgb = sampleGold(0.38 + bestS * 0.62)
          blendPixel(out, W, H, x, y, rgb[0], rgb[1], rgb[2], bestAlpha)
        }
      }
    }
    // Orbiting sparks around outer perimeter
    for (let k = 0; k < 8; k += 1) {
      const a = phase + (k * Math.PI) / 4
      const sx = Math.round(cx + Math.cos(a) * 73)
      const sy = Math.round(cy + Math.sin(a) * 24 + (k % 2 === 0 ? -7 : 8))
      blendPixel(out, W, H, sx, sy, 242, 236, 186, 232)
      blendPixel(out, W, H, sx + 1, sy, 238, 194, 82, 190)
    }
    // Subtle dark sel-out contour around bright arcs (only crisp outer edge, never overpowering cream-gold body)
    const copy = new Uint8ClampedArray(out)
    for (let y = 3; y < H - 3; y += 1) {
      for (let x = 3; x < W - 3; x += 1) {
        const idx = (y * W + x) * 4
        if (copy[idx + 3] >= 175) continue
        const n4 =
          (copy[((y - 1) * W + x) * 4 + 3] >= 175 ? 1 : 0) +
          (copy[((y + 1) * W + x) * 4 + 3] >= 175 ? 1 : 0) +
          (copy[(y * W + x - 1) * 4 + 3] >= 175 ? 1 : 0) +
          (copy[(y * W + x + 1) * 4 + 3] >= 175 ? 1 : 0)
        if (n4 >= 2 && out[idx + 3] < 165) {
          out[idx] = 52; out[idx + 1] = 30; out[idx + 2] = 12; out[idx + 3] = 175
        }
      }
    }
    capMaxLuma(out, 238)
    clearEdgeMargin(out, W, H, 3)
    frames.push(out)
  }

  return {
    id: 'combat/tl-phuc-ma-18-spin-outer',
    name: 'Thieu Lam Phuc Ma 18 Outer Cyclone Tier',
    sheet: 'tl_phuc_ma_18_spin_outer.webp',
    w: W,
    h: H,
    frames,
    loop: true,
    pivot: [cx, cy],
    mit: 'Hiep Khach Hanh HD-2D Original Baker',
  }
}

function writeContactSheets(regCrater512, airPalmFrames, allSpecs) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-s4-cs-'))
  try {
    // 1) handprint_relief_512.png: Left=512x512 sunken soil relief, Middle=160x160 crater F3, Right=crater+air-palm 1:1 alignment overlay
    const relief512Path = path.join(tmpDir, 'relief512.png')
    const airF3Path = path.join(tmpDir, 'air_f3.png')
    fs.writeFileSync(relief512Path, encodePNG(512, 512, regCrater512))
    fs.writeFileSync(airF3Path, encodePNG(160, 160, airPalmFrames[3]))

    const itemData = allSpecs.map((s) => ({
      id: s.id,
      w: s.w,
      h: s.h,
      n: s.frames.length,
      framePaths: s.frames.map((fr, fi) => {
        const fp = path.join(tmpDir, `${s.id.replace(/[^a-z0-9]/gi, '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(s.w, s.h, fr))
        return fp
      }),
    }))
    const cfgPath = path.join(tmpDir, 'cfg.json')
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        relief512Path,
        airF3Path,
        craterF3Path: itemData[0].framePaths[3],
        outRelief: path.join(OUT_DIR, 'handprint_relief_512.png'),
        outContact: path.join(OUT_DIR, 'contact_shaolin_4pt.png'),
        items: itemData,
      }),
      'utf8',
    )

    const py = `
import json, os, sys
from PIL import Image, ImageDraw
cfg = json.load(open(sys.argv[1], encoding="utf-8"))
os.makedirs(os.path.dirname(cfg["outRelief"]), exist_ok=True)

# 1) Handprint 512 relief + 1:1 Air Palm alignment proof
r512 = Image.open(cfg["relief512Path"]).convert("RGBA")
cr160 = Image.open(cfg["craterF3Path"]).convert("RGBA").resize((320, 320), Image.Resampling.NEAREST)
air160 = Image.open(cfg["airF3Path"]).convert("RGBA").resize((320, 320), Image.Resampling.NEAREST)
ov = Image.new("RGBA", (320, 320), (88, 76, 54, 255))
ov.alpha_composite(cr160)
ov.alpha_composite(air160)
proof = Image.new("RGBA", (880, 560), (24, 26, 32, 255))
pd = ImageDraw.Draw(proof)
pd.text((16, 8), "Shaolin 4-Pt Handprint Relief (512x512 Heightfield Normal+AO) & 1:1 Air Palm Touchdown Alignment", fill=(246, 228, 178, 255))
bg512 = Image.new("RGBA", (512, 512), (88, 76, 54, 255))
bg512.alpha_composite(r512)
proof.alpha_composite(bg512, (16, 32))
pd.text((544, 32), "160x160 Air Palm (F3) over Dirt", fill=(210, 232, 248, 255))
bgAir = Image.new("RGBA", (320, 240), (88, 76, 54, 255))
bgAir.alpha_composite(air160.crop((0, 40, 320, 280)))
proof.alpha_composite(bgAir, (544, 52))
pd.text((544, 300), "1:1 Air Palm + Crater Overlay", fill=(210, 232, 248, 255))
proof.alpha_composite(ov.crop((0, 40, 320, 280)), (544, 320))
proof.save(cfg["outRelief"])

# 2) Full 6-sheet Contact Sheet (Day dirt + Dark checkerboard)
CELL = 118; HDR = 22; GAP = 6
w = 16 + 8 * (CELL + 2)
h = 30 + len(cfg["items"]) * (HDR + CELL + GAP)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
cd = ImageDraw.Draw(cs)
cd.text((10, 6), "Shaolin 4-Pt Polish HD-2D Flipbooks (16 FPS, 8F)", fill=(246, 224, 160, 255))
cy = 30
for item in cfg["items"]:
    cd.text((10, cy + 3), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F)", fill=(224, 236, 248, 255))
    cy += HDR
    for fi, fp in enumerate(item["framePaths"]):
        x0 = 8 + fi * (CELL + 2)
        bg_col = (94, 82, 58, 255) if fi % 2 == 0 else (26, 30, 40, 255)
        bg = Image.new("RGBA", (CELL, CELL), bg_col)
        im = Image.open(fp).convert("RGBA")
        sc = min((CELL - 4) / max(1, im.width), (CELL - 4) / max(1, im.height))
        rs = im.resize((max(1, round(im.width * sc)), max(1, round(im.height * sc))), Image.Resampling.NEAREST)
        bg.alpha_composite(rs, ((CELL - rs.width) // 2, (CELL - rs.height) // 2))
        cs.alpha_composite(bg, (x0, cy))
        cd.rectangle([x0, cy, x0 + CELL - 1, cy + CELL - 1], outline=(72, 80, 96, 255))
    cy += CELL + GAP
cs.save(cfg["outContact"])
print("[CONTACT]", cfg["outRelief"], cfg["outContact"])
`
    const res = spawnSync('python', ['-c', py, cfgPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  const craterSrcArg = resolveArgFlag('--crater-src')
  let optionalSrc512 = null
  if (craterSrcArg) {
    const absSrc = path.resolve(craterSrcArg)
    if (!fs.existsSync(absSrc)) throw new Error(`--crater-src file not found: ${absSrc}`)
    optionalSrc512 = loadOptionalCraterPng(absSrc, 512)
    console.log(`[CRATER SRC] Loaded ${absSrc} (512x512 override)`)
  }

  const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
  const hfRegular = buildSculptedHeightfield512(false, optionalSrc512)
  const hfGrand = buildSculptedHeightfield512(true, optionalSrc512)

  const regCraterRes = bakeEarthenHandprintCrater(
    hfRegular, false, 'combat/tl-dai-luc-ground-crater', 'Thieu Lam Dai Luc Recessed Soil Handprint Crater', 'tl_dai_luc_ground_crater.webp',
  )
  const grandCraterRes = bakeEarthenHandprintCrater(
    hfGrand, true, 'combat/tl-sky-buddha-crater', 'Thieu Lam Ban Nhuoc Grand Recessed Soil Handprint Crater', 'tl_sky_buddha_crater.webp',
  )
  const airPalm = bakeCompressedAirSkyPalm()
  const slamShockwave = await bakePixelfxGroundSlamShockwave(core)
  const plasmaBurst = await bakePixelfxTamGioiPlasmaBurst(core)
  const phucMaOuter = bakePhucMa18SpinOuter()

  const specs = [regCraterRes.spec, grandCraterRes.spec, airPalm, slamShockwave, plasmaBurst, phucMaOuter]
  const packed = specs.map((s) => {
    const grid = packGrid(s.frames, s.w, s.h, 4)
    const outPath = path.join(FX_DIR, s.sheet)
    return { ...s, ...grid, outPath }
  })

  writeLosslessWebpBatch(packed.map((p) => ({ w: p.sheetW, h: p.sheetH, rgba: p.sheetRgba, outPath: p.outPath })))

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const entries = packed.map((s) => ({
    id: s.id,
    name: s.name,
    category: 'combat',
    sheet: s.sheet,
    frameWidth: s.w,
    frameHeight: s.h,
    frameCount: s.frames.length,
    cols: s.cols,
    rows: s.rows,
    imageWidth: s.sheetW,
    imageHeight: s.sheetH,
    fps: 16,
    loop: s.loop,
    pivot: s.pivot,
    bytes: fs.statSync(s.outPath).size,
    mitAttribution: s.mit,
  }))
  const overrideIds = new Set(entries.map((e) => e.id))
  const nextEffects = [...rawManifest.effects.filter((e) => !overrideIds.has(e.id)), ...entries]
  fs.writeFileSync(
    MANIFEST_PATH,
    `${JSON.stringify({ schemaVersion: '1.0.0-hd2d-fx', mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)', count: nextEffects.length, effects: nextEffects }, null, 2)}\n`,
    'utf8',
  )

  writeContactSheets(regCraterRes.settled512, airPalm.frames, specs)
  console.log(`[OK] Baked ${entries.length} Shaolin 4-pt FX sheets & updated fx-manifest.json (count=${nextEffects.length})`)
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
