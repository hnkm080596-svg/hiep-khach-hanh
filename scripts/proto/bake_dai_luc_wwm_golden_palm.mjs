#!/usr/bin/env node
// Bake Where Winds Meet (Guardian Palm / Vi Da Chinh Phap grounded 3rd strike) VFX suite
// for Dai Luc Kim Cang Chuong (and grand T5 crater variant):
//   1) combat/tl-sky-buddha-palm-drop -> tl_sky_buddha_palm_drop.webp (144x208, 4x2 8F, vertical golden Qi condense + plunge stream)
//   2) combat/tl-dai-luc-sky-palm     -> tl_dai_luc_sky_palm.webp     (160x160, 4x2 8F, condensing golden Qi palm wavefront)
//   3) combat/tl-palm-air-shockwave   -> tl_palm_air_shockwave.webp   (208x144, 4x2 8F, pure PixelFX golden dome + floor wave + sparks)
//   4) combat/tl-dai-luc-ground-crater-> tl_dai_luc_ground_crater.webp(192x192, 4x2 8F, luminous golden Buddhist palm imprint on ground)
//   5) combat/tl-sky-buddha-crater    -> tl_sky_buddha_crater.webp    (192x192, 4x2 8F, grand golden Vajra lotus palm imprint for T5)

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
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'dai-luc-wwm')
const PIXELFX_ROOT =
  process.env.PIXELFX_ROOT ||
  path.join(REPO_ROOT, 'tools', 'wuxia-sprite-pipeline', 'work', '_pixelfx_src')

const TWO_PI = Math.PI * 2
const WWM_GOLD_PALETTE = [
  '#2c1405',
  '#68300a',
  '#b55b12',
  '#e89624',
  '#f8c346',
  '#ffe588',
  '#fff6c8',
  '#ffffff',
]

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v }
function lerp(a, b, t) { return a + (b - a) * t }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0))
  return t * t * (3 - 2 * t)
}

function hash2(ix, iy, seed = 23) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) | 0
  n = Math.imul(n, 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function valueNoise2D(x, y, seed = 23) {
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

function fbm2D(x, y, octaves = 4, seed = 23) {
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-dl-wwm-'))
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

function capMaxLuma(rgba, maxChan = 242) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue
    if (rgba[i] > maxChan) rgba[i] = maxChan
    if (rgba[i + 1] > maxChan) rgba[i + 1] = maxChan
    if (rgba[i + 2] > maxChan) rgba[i + 2] = maxChan
  }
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

// =========================================================================
// Refined Buddhist Vajra Open-Palm SDF (Fingertips pointing -Y / TOP)
// Graceful, slender Wuxia proportions matching Where Winds Meet Guardian Palm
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

const FINGER_SPECS = [
  // Index, Middle, Ring, Little Finger (gracefully fanned like WWM Buddhist mudra palm)
  { ax: -0.20, ay: -0.01, bx: -0.34, by: -0.68, rA: 0.056, rB: 0.038 },
  { ax: -0.03, ay: -0.06, bx: -0.05, by: -0.81, rA: 0.059, rB: 0.040 },
  { ax: 0.14, ay: -0.03, bx: 0.23, by: -0.69, rA: 0.055, rB: 0.038 },
  { ax: 0.27, ay: 0.06, bx: 0.47, by: -0.47, rA: 0.048, rB: 0.033 },
]

function evalWwmVajraPalm(rawNx, rawNy) {
  const nx = rawNx + 0.025
  const ny = rawNy - 0.14

  const dCoreUpper = sdRotEllipse(nx, ny, 0.03, 0.07, 0.275, 0.19, 0.05)
  const dCoreLower = sdRotEllipse(nx, ny, 0.01, 0.30, 0.23, 0.20, -0.02)
  const dThenar = sdRotEllipse(nx, ny, -0.16, 0.24, 0.165, 0.20, 0.28)
  let dPalm = smin(dCoreUpper, dCoreLower, 0.12)
  dPalm = smin(dPalm, dThenar, 0.10)

  let dFingers = 1e6
  let meridianDist = 1e6
  // Palm heart center in (nx, ny)
  const heartX = 0.01
  const heartY = 0.20

  for (let i = 0; i < FINGER_SPECS.length; i += 1) {
    const f = FINGER_SPECS[i]
    const seg = sdTaperedSegment(nx, ny, f.ax, f.ay, f.bx, f.by, f.rA, f.rB)
    const joint = Math.sin(seg.t * Math.PI * 3) * 0.0035
    const df = seg.dist - joint
    if (df < dFingers) dFingers = df
    // Internal meridian energy channel from palm heart to fingertip
    const mSeg = sdTaperedSegment(nx, ny, heartX, heartY, lerp(f.ax, f.bx, 0.90), lerp(f.ay, f.by, 0.90), 0.008, 0.004)
    if (mSeg.dist < meridianDist) meridianDist = mSeg.dist
  }

  // Opposable sculpted Thumb
  const thProx = sdTaperedSegment(nx, ny, -0.22, 0.28, -0.44, 0.10, 0.066, 0.052)
  const thDist = sdTaperedSegment(nx, ny, -0.44, 0.10, -0.60, -0.14, 0.052, 0.036)
  const dThumb = smin(thProx.dist, thDist.dist, 0.036)
  const thMeridian = sdTaperedSegment(nx, ny, heartX, heartY, -0.55, -0.09, 0.008, 0.004)
  if (thMeridian.dist < meridianDist) meridianDist = thMeridian.dist

  const dTotal = smin(dPalm, Math.min(dFingers, dThumb), 0.026)

  // Dharma-Lotus Chakra emblem inside the palm heart
  const hDx = nx - heartX
  const hDy = ny - heartY
  const hR = Math.hypot(hDx, hDy)
  const hAng = Math.atan2(hDy, hDx)
  const lotusPetalR = 0.115 + 0.022 * Math.cos(hAng * 8)
  const dChakraOuter = Math.abs(hR - lotusPetalR)
  const dChakraInner = Math.abs(hR - 0.052)
  const spokeSin = Math.abs(Math.sin(hAng * 4)) * hR
  const dSpokes = hR > 0.050 && hR < lotusPetalR ? spokeSin : 1e6
  const dChakra = Math.min(dChakraOuter, dChakraInner, dSpokes)

  // Sculpted palmar crease arcs (life line & heart line in molten gold)
  const dCrease1 = Math.abs(Math.hypot(nx - (-0.25), ny - 0.06) - 0.24) + (nx > 0.03 || ny < 0.02 || ny > 0.34 ? 1.0 : 0)
  const dCrease2 = Math.abs(Math.hypot(nx - 0.06, ny - (-0.24)) - 0.32) + (Math.abs(nx - 0.03) > 0.20 || ny < 0.02 ? 1.0 : 0)

  return {
    d: dTotal,
    dPalm,
    meridianDist: Math.min(meridianDist, dCrease1, dCrease2),
    dChakra,
    hR,
    nx,
    ny,
  }
}

// =========================================================================
// 1) combat/tl-sky-buddha-palm-drop (144x208, 8F):
//    Vertical Golden Qi Condensation Overhead (F0-F2) -> Plunging Qi Stream (F3-F5) -> Golden Thread Afterimage (F6-F7)
//    Built directly on the PixelFX core renderer!
// =========================================================================
async function bakePixelfxGoldenQiStream(core, holyLib) {
  const W = 144
  const H = 208
  const ox = 72
  const oy = 184
  const TOP = -168
  const SY = 0.36

  const { Particles, Lights, P, Rng, fit, sparkle, clamp: pClamp, lerp: pLerp, WHITE } = core
  const { oval } = holyLib
  const C = fit(WWM_GOLD_PALETTE, 8)

  const streamEffectMod = {
    meta: { size: [W, H], origin: [ox, oy], fps: 30, duration: 1.0, options: {} },
    create() {
      const R = new Rng(108)
      const ps = new Particles({ rng: R, ground: () => 0, sparks: [WHITE, C[6], C[5], C[4]] })
      const lights = new Lights()
      let t = 0
      let plunged = false
      let hit = false

      // Timeline:
      // 0.00..0.28: Overhead Golden Qi Gather (F0, F1, F2)
      // 0.28..0.58: Rapid Vertical Golden Qi Stream Plunge (F3, F4, F5)
      // 0.58..0.88: Thinning Golden Qi Thread Afterimage + rising motes (F6, F7)
      const GATHER_END = 0.28
      const HIT_T = 0.56

      return {
        update(dt) {
          t += dt
          // Gather motes spiraling inward toward overhead core (0, -124)
          if (t < GATHER_END + 0.05) {
            for (let i = 0; i < 3; i += 1) {
              const ang = R.range(0, TWO_PI)
              const dist = R.range(18, 44) * (1 - 0.55 * pClamp(t / GATHER_END))
              const sx = Math.cos(ang) * dist
              const sy = -124 + Math.sin(ang) * dist * 0.62
              ps.spawn(
                R.chance(0.45) ? P.STAR : P.MOTE,
                sx, sy,
                -sx * 4.2, (-124 - sy) * 4.2,
                R.range(0.14, 0.26),
                R.chance(0.4) ? WHITE : C[5],
                R.range(0.8, 1.8),
              )
            }
          }
          // Plunge stream sparks shedding upward along the sides of the falling golden Qi column
          if (t >= GATHER_END && t <= HIT_T) {
            if (!plunged) {
              plunged = true
              lights.add(0, -118, 48, C[5], 0.85, 0.18)
            }
            const u = pClamp((t - GATHER_END) / (HIT_T - GATHER_END))
            const tipY = pLerp(-122, 0, u * u * (0.35 + 0.65 * u))
            for (let i = 0; i < 4; i += 1) {
              ps.spawn(
                R.chance(0.35) ? P.SPARK : P.MOTE,
                R.sign() * R.range(3, 12),
                tipY - R.range(4, 38),
                R.range(-26, 26),
                -R.range(35, 95),
                R.range(0.14, 0.28),
                R.chance(0.4) ? C[6] : C[4],
                R.range(0.8, 1.5),
              )
            }
          }
          if (!hit && t >= HIT_T) {
            hit = true
            lights.add(0, -14, 62, C[5], 0.9, 0.24)
            for (let i = 0; i < 18; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.1, 1.1)
              const sp = R.range(55, 145)
              ps.spawn(P.EMBER, R.range(-6, 6), -2, Math.cos(a) * sp * 0.45, Math.sin(a) * sp * 0.55, R.range(0.24, 0.46), C[5])
            }
          }
          ps.update(dt)
          lights.update(dt)
        },
        draw(p) {
          ps.draw(p, 'back')

          if (t < GATHER_END) {
            // Phase 1: Overhead Golden Qi Condensation Vortex + slender golden guide thread to ground
            const u = pClamp(t / GATHER_END)
            const coreY = pLerp(-134, -118, u)
            const ringRx = pLerp(34, 13, u)
            const ringRy = ringRx * 0.42
            const spin = t * 14
            // Converging overhead golden Qi rings
            oval(p, 0, coreY, ringRx, ringRy, (g) => (Math.sin(g * 3 + spin) > 0 ? C[6] : C[4]), 0.45 + 0.45 * u)
            oval(p, 0, coreY + 4, ringRx * 0.66, ringRy * 0.66, (g) => (Math.cos(g * 2 - spin) > 0 ? WHITE : C[5]), 0.55 + 0.4 * u)
            // Vertical golden Qi wisps condensing into the overhead focal orb
            for (let k = -2; k <= 2; k += 1) {
              const xOff = k * pLerp(9, 2.5, u)
              const yTop = coreY - pLerp(28, 16, u) + Math.abs(k) * 3
              const yBot = coreY + pLerp(22, 14, u)
              p.line(xOff, yTop, xOff * 0.35, yBot, (v) => (v > 0.45 && v < 0.8 ? C[6] : C[4]), (v) => Math.sin(v * Math.PI) * (0.45 + 0.45 * u))
            }
            p.glow(0, coreY, 16 + 10 * u, C[4], 0.52 * (0.4 + 0.6 * u))
            sparkle(p, 0, coreY, 7 + 9 * u, WHITE, C[5], 0.85)
            // Faint golden alignment thread & closing ring on target floor (like WWM pre-strike golden focus)
            const groundR = pLerp(24, 9, u)
            oval(p, 0, 0, groundR, groundR * SY, (g) => (Math.sin(g * 4 - spin) > 0 ? C[6] : C[4]), 0.32 + 0.42 * u)
            p.glowLine(0, coreY + 8, 0, -2, 4, C[4], 0.16 + 0.22 * u)
          } else if (t < HIT_T + 0.03) {
            // Phase 2: Concentrated Golden Qi Stream plunging straight down!
            const u = pClamp((t - GATHER_END) / (HIT_T - GATHER_END))
            const tipY = pLerp(-116, 0, Math.pow(u, 1.35))
            const tailY = Math.max(TOP + 6, tipY - pLerp(58, 118, u))
            const beamW = pLerp(8, 13, u)

            // Outer helical golden Qi ribbons wrapping the descending stream
            const segs = 18
            for (let strand = 0; strand < 2; strand += 1) {
              const phase0 = strand * Math.PI + t * 24
              for (let s = 0; s < segs; s += 1) {
                const f0 = s / segs
                const f1 = (s + 1) / segs
                const yA = pLerp(tailY, tipY - 4, f0)
                const yB = pLerp(tailY, tipY - 4, f1)
                const ampA = (4 + 8 * (1 - f0 * 0.45)) * Math.sin(f0 * Math.PI)
                const ampB = (4 + 8 * (1 - f1 * 0.45)) * Math.sin(f1 * Math.PI)
                const xA = Math.sin(phase0 + f0 * 7.5) * ampA
                const xB = Math.sin(phase0 + f1 * 7.5) * ampB
                p.line(xA, yA, xB, yB, f1 > 0.65 ? C[6] : C[4], 0.55 + 0.35 * f1)
              }
            }

            // High-speed vertical golden wind/Qi streaks flanking the column
            for (const [dx, alphaK, lenK] of [[-11, 0.45, 0.65], [-6, 0.78, 0.88], [6, 0.78, 0.85], [11, 0.45, 0.62]]) {
              const sy0 = Math.max(TOP + 4, tailY - 26 * lenK)
              const sy1 = tipY - 8
              if (sy1 > sy0 + 4) {
                p.line(dx, sy0, dx * 0.75, sy1, (v) => (v > 0.68 ? C[6] : C[4]), (v) => v * alphaK)
              }
            }

            // Main golden Qi stream shaft + blazing white-gold spearhead
            if (tipY - 3 > tailY) {
              p.beam(0, tailY, 0, tipY - 3, beamW, (bu, bv) => (bv < 0.34 ? WHITE : bv < 0.68 ? C[6] : C[4]), (bu) => 0.32 + 0.68 * bu)
            }
            // Condensed golden Qi palm-bolt head at tipY
            p.beam(0, tipY - 12, 0, tipY, beamW + 5, (bu, bv) => (bv < 0.48 || u > 0.9 ? WHITE : bv < 0.78 ? C[6] : C[4]))
            p.glowLine(0, tailY + 10, 0, tipY, 18, C[4], 0.58)
            p.glow(0, tipY - 5, 22, C[5], 0.68)
            sparkle(p, 0, tipY - 4, 11 + 5 * u, WHITE, C[5], 0.88)
          } else {
            // Phase 3: Post-touchdown golden sky-to-ground thread afterimage thinning cleanly
            const ai = pClamp((t - HIT_T) / 0.28)
            if (ai < 1) {
              const w = 1 + 5 * Math.pow(1 - ai, 2)
              p.beam(0, TOP + 18, 0, -2, w, (bu, bv) => (bv < 0.45 ? C[6] : C[4]), (bu) => (0.22 + 0.78 * bu) * (1 - ai * 0.82))
              p.glowLine(0, TOP + 30, 0, -4, 11 * (1 - ai * 0.6), C[4], 0.42 * (1 - ai))
            }
          }

          ps.draw(p, 'front')
          lights.draw(p)
        },
      }
    },
  }

  const sampleTimes = [0.06, 0.16, 0.26, 0.34, 0.44, 0.55, 0.64, 0.76]
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(streamEffectMod, { x: ox, y: oy })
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
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.42)
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }

  return {
    id: 'combat/tl-sky-buddha-palm-drop',
    name: 'Thieu Lam WWM Golden Qi Condense & Plunge Stream',
    sheet: 'tl_sky_buddha_palm_drop.webp',
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [ox, oy],
    mit: 'patch-gg/pixelfx (MIT) + HKH WWM Golden Qi Stream',
  }
}

// =========================================================================
// 2) combat/tl-dai-luc-sky-palm (160x160, 8F):
//    Luminous Golden Qi Palm Wavefront (F0-F2 swirling golden Qi condensation ->
//    F3-F5 descending golden Qi palm aura -> F6-F7 golden impact dispersion)
// =========================================================================
function bakeGoldenQiPalmWavefront() {
  const W = 160
  const H = 160
  const cx = 80
  const cy = 80
  const handScale = W * 0.365
  const frames = []

  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const isGather = fi <= 2
    const isPlunge = fi >= 3 && fi <= 5
    const gatherU = isGather ? (fi + 1) / 3 : 1.0
    const fade = fi === 0 ? 0.58 : fi === 1 ? 0.80 : fi <= 5 ? 0.96 : fi === 6 ? 0.70 : 0.28
    const pulse = isGather ? lerp(0.84, 0.98, gatherU) : fi <= 5 ? 1.0 : fi === 6 ? 1.06 : 1.12
    const rad = handScale * pulse

    for (let y = 3; y < H - 3; y += 1) {
      for (let x = 3; x < W - 3; x += 1) {
        const dx = x - cx
        const dy = y - cy
        const nx = dx / rad
        const ny = dy / rad
        const distR = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const hand = evalWwmVajraPalm(nx, ny)

        let alpha = 0
        let heat = 0.5

        // Swirling golden Qi ribbons converging into the palm silhouette
        if (isGather) {
          const targetR = lerp(56, 22, gatherU)
          const band = Math.exp(-Math.pow((distR - targetR) / 10.5, 2))
          const arm = Math.pow(Math.max(0, Math.cos(ang * 3 - distR * 0.09 + fi * 1.15)), 2.2)
          const swirlA = band * (0.28 + 0.72 * arm) * (1.05 - 0.35 * gatherU)
          if (swirlA > alpha) {
            alpha = swirlA * 0.82
            heat = 0.45 + 0.45 * arm
          }
        }

        // Translucent Golden Qi Palm Energy Contour (soft glowing aura, zero stiff cookie-cutter slab)
        if (hand.d <= 0.11) {
          const swirl = fbm2D(nx * 4.6 + fi * 0.2, ny * 4.6 - fi * 0.55, 3, 97)
          if (hand.d <= 0) {
            const edgeDist = -hand.d
            const rim = 1 - smoothstep(0.0, 0.052, edgeDist)
            const meridian = 1 - smoothstep(0.0, 0.022, hand.meridianDist)
            const chakra = (1 - smoothstep(0.0, 0.018, hand.dChakra)) * (1 - smoothstep(0.14, 0.18, hand.hR))
            const palmPresence = isGather ? smoothstep(0.15, 0.95, gatherU * 0.85 + swirl * 0.35) : 1.0
            const interiorQi = (0.18 + swirl * 0.24) * palmPresence
            const feature = Math.max(interiorQi, rim * 0.86 * palmPresence, meridian * 0.62 * palmPresence, chakra * 0.74 * palmPresence)
            if (feature > alpha) {
              alpha = feature
              heat = clamp01(0.42 + rim * 0.44 + chakra * 0.32 + meridian * 0.24 + swirl * 0.14)
            }
          } else {
            // Soft golden Qi outer corona around palm & fingers
            const corona = Math.pow(clamp01(1 - hand.d / 0.11), 1.7) * (0.44 + 0.22 * swirl) * (isGather ? gatherU : 1.0)
            if (corona > alpha) {
              alpha = corona
              heat = 0.32 + 0.25 * corona
            }
          }
        }

        // Plunge concentric golden Qi pressure arc around palm wavefront (F3..F5)
        if (isPlunge) {
          const ringR = 54 + (fi - 3) * 5
          const ringBand = Math.exp(-Math.pow((distR - ringR) / 4.2, 2))
          const arcBreak = Math.pow(Math.max(0, Math.cos(ang * 2 + fi * 0.85)), 1.4)
          const rA = ringBand * arcBreak * 0.64
          if (rA > alpha) {
            alpha = rA
            heat = 0.58 + 0.3 * ringBand
          }
        }

        // Touchdown radial golden burst wisps (F6..F7)
        if (fi >= 6) {
          const ray = Math.pow(Math.max(0, Math.cos(ang * 8 + fi * 0.7)), 5)
          const zone = smoothstep(-0.02, 0.12, hand.d) * (1 - smoothstep(0.14, 0.42, hand.d))
          const wA = zone * ray * (fi === 6 ? 0.68 : 0.36)
          if (wA > alpha) {
            alpha = wA
            heat = 0.72
          }
        }

        const outA = Math.round(clamp01(alpha * fade) * 255)
        if (outA <= 4) continue

        // Rich Buddhist molten-gold color ramp (zero gray!)
        let r; let g; let b
        if (heat < 0.35) {
          const u = heat / 0.35
          r = lerp(182, 232, u); g = lerp(94, 152, u); b = lerp(18, 34, u)
        } else if (heat < 0.72) {
          const u = (heat - 0.35) / 0.37
          r = lerp(232, 242, u); g = lerp(152, 206, u); b = lerp(34, 88, u)
        } else {
          const u = (heat - 0.72) / 0.28
          r = 242; g = lerp(206, 236, u); b = lerp(88, 182, u)
        }
        const idx = (y * W + x) * 4
        out[idx] = Math.round(r)
        out[idx + 1] = Math.round(g)
        out[idx + 2] = Math.round(b)
        out[idx + 3] = outA
      }
    }

    capMaxLuma(out, 242)
    clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }

  return {
    id: 'combat/tl-dai-luc-sky-palm',
    name: 'Thieu Lam WWM Golden Qi Palm Wavefront',
    sheet: 'tl_dai_luc_sky_palm.webp',
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [80, 80],
    mit: 'Hiep Khach Hanh WWM Golden Qi Sculptor',
  }
}

// =========================================================================
// 3) combat/tl-palm-air-shockwave (208x144, 8F):
//    Pure PixelFX Golden Qi Ground-Impact Shockwave Dome + Expanding Golden Floor Wave + Flying Golden Sparks
//    ZERO gray dust, ZERO mud smoke, ZERO stone chunks!
// =========================================================================
async function bakePixelfxGoldenImpactShockwave(core, holyLib) {
  const W = 208
  const H = 144
  const ox = 104
  const oy = 114
  const SY = 0.36

  const { Particles, Lights, P, Rng, fit, sparkle, band, ease, seg, TAU, WHITE } = core
  const { oval } = holyLib
  const C = fit(WWM_GOLD_PALETTE, 8)

  const shockEffectMod = {
    meta: { size: [W, H], origin: [ox, oy], fps: 30, duration: 1.0, options: {} },
    create() {
      const R = new Rng(77)
      const ps = new Particles({ rng: R, ground: () => 0, sparks: [WHITE, C[6], C[5], C[4]] })
      const lights = new Lights()
      let t = 0
      let spawned = false

      return {
        update(dt) {
          t += dt
          if (!spawned) {
            spawned = true
            lights.add(0, -18, 86, C[5], 0.95, 0.38)
            lights.add(0, -6, 44, WHITE, 0.85, 0.10)
            // 58 crisp golden impact sparks arcing outward like WWM Guardian Palm 3rd strike!
            for (let i = 0; i < 58; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.38, 1.38)
              const sp = R.range(95, 255)
              ps.spawn(P.SPARK, R.range(-6, 6), -2, Math.cos(a) * sp, Math.sin(a) * sp * 0.82, R.range(0.24, 0.64))
            }
            // 18 radiant 4-point golden star glints
            for (let i = 0; i < 18; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.22, 1.22)
              const sp = R.range(52, 155)
              ps.spawn(
                P.STAR,
                R.range(-8, 8), -4,
                Math.cos(a) * sp, Math.sin(a) * sp * 0.75,
                R.range(0.28, 0.62),
                R.chance(0.45) ? WHITE : C[6],
                R.range(0.9, 2.2),
              )
            }
            // 20 rising golden Qi embers off the palm imprint zone
            for (let i = 0; i < 20; i += 1) {
              ps.spawn(
                P.EMBER,
                R.range(-36, 36), -R.range(0, 5),
                R.range(-22, 22), -R.range(24, 68),
                R.range(0.35, 0.78),
                R.chance(0.5) ? C[5] : C[4],
              )
            }
          }
          if (t < 0.42 && R.chance(0.75)) {
            const rx = R.range(-56, 56)
            ps.spawn(P.EMBER, rx, R.range(-3, 4), R.range(-12, 12), -R.range(18, 42), R.range(0.28, 0.55), C[5])
          }
          ps.update(dt)
          lights.update(dt)
        },
        draw(p) {
          // Far half of expanding golden floor shockwave ring
          const kWave = seg(t, 0, 0.46)
          if (kWave < 1) {
            const rWave = 10 + 82 * ease.outCubic(kWave)
            band(
              p, 0, 0, rWave, SY * 0.82,
              Math.max(1, 5.2 * (1 - kWave)),
              1.12 - kWave,
              C.slice(3),
              (g) => Math.sin(g) < 0,
              kWave < 0.14,
            )
          }
          // Secondary inner golden Qi ripple ring
          const kInner = seg(t, 0.05, 0.54)
          if (t >= 0.05 && kInner < 1) {
            const rIn = 8 + 60 * ease.outCubic(kInner)
            oval(p, 0, 0, rIn, rIn * SY * 0.82, (g) => (Math.sin(g * 5 + t * 12) > -0.2 ? C[6] : C[4]), (1 - kInner) * 0.85)
          }

          ps.draw(p, 'back')

          // Golden hemispherical air-shock dome snapping over the strike (clean luminous golden Qi, zero dirt!)
          const dDome = seg(t, 0, 0.28)
          if (dDome < 1) {
            const rD = 12 + 52 * ease.outCubic(dDome)
            p.arc(
              0, 0, rD, Math.max(1, 3.6 * (1 - dDome)),
              Math.PI, TAU,
              (u, v) => (dDome < 0.16 || v > 0.58 ? WHITE : v > 0.28 ? C[6] : C[4]),
              1.08 - dDome,
            )
            for (let g = Math.PI * 1.08; g < TAU - 0.18; g += 0.42) {
              p.glow(Math.cos(g) * rD, Math.sin(g) * rD, 9, C[4], 0.32 * (1 - dDome))
            }
          }

          // Upward golden Qi column flash on F0..F2
          const colK = seg(t, 0, 0.24)
          if (colK < 1) {
            const colW = 14 * Math.pow(1 - colK, 1.5) + 2
            p.beam(0, -96 * (1 - colK * 0.25), 0, -2, colW, (bu, bv) => (bv < 0.42 ? WHITE : C[5]), (bu) => (0.25 + 0.75 * bu) * (1 - colK))
          }

          // Near half of expanding golden floor shockwave ring
          if (kWave < 1) {
            const rWave = 10 + 82 * ease.outCubic(kWave)
            band(
              p, 0, 0, rWave, SY * 0.82,
              Math.max(1, 5.2 * (1 - kWave)),
              1.12 - kWave,
              C.slice(3),
              (g) => Math.sin(g) >= 0,
              kWave < 0.14,
            )
          }

          if (t < 0.08) {
            sparkle(p, 0, -6, 20 * (1 - t / 0.08) + 6, WHITE, C[5], 0.9)
          }

          ps.draw(p, 'front')
          lights.draw(p)
        },
      }
    },
  }

  const sampleTimes = [0.02, 0.06, 0.11, 0.17, 0.24, 0.32, 0.42, 0.53]
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(shockEffectMod, { x: ox, y: oy })
  const frames = []
  let curT = 0
  for (let fi = 0; fi < sampleTimes.length; fi += 1) {
    while (curT + 1e-6 < sampleTimes[fi]) {
      const step = Math.min(1 / 60, sampleTimes[fi] - curT)
      fx.update(step)
      curT += step
    }
    core.clearFrame(frameBuf)
    fx.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.40)
    const endFade = fi === 6 ? 0.72 : fi === 7 ? 0.36 : 1.0
    if (endFade < 1) {
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.round(rgba[i] * endFade)
    }
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 3)
    frames.push(rgba)
  }

  return {
    id: 'combat/tl-palm-air-shockwave',
    name: 'Thieu Lam WWM Golden Qi Ground Shockwave & Sparks',
    sheet: 'tl_palm_air_shockwave.webp',
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [ox, oy],
    mit: 'patch-gg/pixelfx (MIT) + HKH WWM Golden Shockwave',
  }
}

// =========================================================================
// 4) combat/tl-dai-luc-ground-crater & combat/tl-sky-buddha-crater (192x192, 8F):
//    Where Winds Meet (Guardian Palm 3rd Strike) Luminous Golden Palm Imprint on the Ground!
//    Supersampled at 576x576 -> 192x192 for razor-sharp golden filigree, 5 fingers, Dharma seal,
//    golden kintsugi fissures, and broken calligraphic golden shock-halo (ZERO brown mud pit!).
// =========================================================================
function buildGoldenKintsugiCracks(size, isGrand, seedBase) {
  const crackBuf = new Float32Array(size * size)
  const distNormBuf = new Float32Array(size * size)
  const half = size * 0.5
  const handScale = size * 0.365

  // Emit golden kintsugi fractures directly from the 5 fingertips + palm knuckles + heel (organic, not spokes!)
  const anchors = [
    { nx: -0.365, ny: -0.54, ang: -1.98 }, // Index tip
    { nx: -0.075, ny: -0.67, ang: -1.60 }, // Middle tip
    { nx: 0.205, ny: -0.55, ang: -1.15 },  // Ring tip
    { nx: 0.445, ny: -0.33, ang: -0.68 },  // Little tip
    { nx: -0.625, ny: 0.00, ang: -3.08 },  // Thumb tip
    { nx: 0.26, ny: 0.22, ang: 0.32 },     // Hypothenar right
    { nx: 0.14, ny: 0.45, ang: 1.15 },     // Heel right
    { nx: -0.18, ny: 0.45, ang: 2.02 },    // Heel left
    { nx: -0.34, ny: 0.26, ang: 2.62 },    // Thenar left
  ]
  if (isGrand) {
    anchors.push(
      { nx: -0.22, ny: -0.36, ang: -2.35 },
      { nx: 0.34, ny: -0.08, ang: -0.15 },
      { nx: -0.02, ny: 0.48, ang: 1.58 },
    )
  }

  function drawSeg(x0, y0, x1, y1, halfW, intensity, dNorm0, dNorm1) {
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
        if (dist > halfW + 1.8) continue
        const core = (1 - smoothstep(halfW * 0.25, halfW + 1.4, dist)) * intensity
        const idx = y * size + x
        if (core > crackBuf[idx]) {
          crackBuf[idx] = core
          distNormBuf[idx] = lerp(dNorm0, dNorm1, t)
        }
      }
    }
  }

  for (let b = 0; b < anchors.length; b += 1) {
    const anc = anchors[b]
    let px = half + anc.nx * handScale
    let py = half + anc.ny * handScale
    let dir = anc.ang + (hash2(b, 3, seedBase) - 0.5) * 0.22
    const steps = isGrand ? 7 : 6
    const stepLen = size * (isGrand ? 0.030 : 0.026)

    for (let s = 0; s < steps; s += 1) {
      const u0 = s / steps
      const u1 = (s + 1) / steps
      dir += (hash2(b * 19 + s, 11, seedBase) - 0.5) * 0.58
      const nx = px + Math.cos(dir) * stepLen
      const ny = py + Math.sin(dir) * stepLen
      const w = lerp(isGrand ? 2.8 : 2.3, 0.85, u0)
      const inten = lerp(1.0, 0.34, u0)
      drawSeg(px, py, nx, ny, w, inten, u0, u1)

      if (s === 2 || (isGrand && s === 4)) {
        const fSign = hash2(b, s + 41, seedBase) > 0.5 ? 1 : -1
        let fx = nx
        let fy = ny
        let fDir = dir + fSign * (0.58 + hash2(b, s + 73, seedBase) * 0.32)
        for (let fs = 0; fs < 3; fs += 1) {
          fDir += (hash2(b * 31 + fs, s + 97, seedBase) - 0.5) * 0.44
          const fnx = fx + Math.cos(fDir) * stepLen * 0.72
          const fny = fy + Math.sin(fDir) * stepLen * 0.72
          drawSeg(fx, fy, fnx, fny, w * 0.62, inten * 0.72 * (1 - fs * 0.25), u1, Math.min(1, u1 + 0.25))
          fx = fnx
          fy = fny
        }
      }
      px = nx
      py = ny
    }
  }

  return { crackBuf, distNormBuf }
}

function renderWwmGoldenPalmImprint576(cracks, isGrand, progU, flashBoost) {
  const S = 576
  const half = S * 0.5
  const handScale = S * 0.365
  const rgba = new Uint8ClampedArray(S * S * 4)

  const haloR = S * (isGrand ? 0.435 : 0.415)
  const innerHaloR = S * 0.352

  for (let y = 6; y < S - 6; y += 1) {
    for (let x = 6; x < S - 6; x += 1) {
      const idx = y * S + x
      const dx = x - half
      const dy = y - half
      const rPx = Math.hypot(dx, dy)
      if (rPx > S * 0.482) continue

      const nx = dx / handScale
      const ny = dy / handScale
      const ang = Math.atan2(dy, dx)
      const hand = evalWwmVajraPalm(nx, ny)
      const noise = fbm2D(nx * 5.2, ny * 5.2, 3, 131)

      // 1) Golden Palm Filigree Contour + Sculpted Molten-Gold Inner Channels
      let goldE = 0
      let darkBedA = 0

      if (hand.d <= 0.085) {
        // Soft localized scorched-amber contrast bed ONLY beneath and tight around the palm (ZERO circular mud disc!)
        const bedMask = 1 - smoothstep(-0.04, 0.075, hand.d)
        darkBedA = Math.max(darkBedA, bedMask * (isGrand ? 0.62 : 0.56))

        if (hand.d <= 0) {
          const depthIn = -hand.d
          // Crisp bright molten-gold outer contour line + softer inner golden bevel glow (like WWM 01:00.500!)
          const outerFiligree = 1 - smoothstep(0.0, 0.024, depthIn)
          const bevelGlow = smoothstep(0.008, 0.036, depthIn) * (1 - smoothstep(0.036, 0.105, depthIn))
          // Subtle inner finger-pad & palm-hollow golden shimmer
          const meridianGlow = (1 - smoothstep(0.0, 0.017, hand.meridianDist)) * 0.78
          const chakraMask = (1 - smoothstep(0.0, 0.014, hand.dChakra)) * (1 - smoothstep(0.135, 0.165, hand.hR))
          const palmShimmer = (0.16 + 0.18 * noise) * (1 - 0.35 * smoothstep(0.04, 0.16, depthIn))

          goldE = Math.max(
            outerFiligree * 0.98,
            bevelGlow * 0.52,
            meridianGlow,
            chakraMask * (isGrand ? 0.95 : 0.84),
            palmShimmer,
          )
        } else {
          // Exterior golden Qi bloom hugging the 5 fingers & palm border
          const bloom = Math.pow(clamp01(1 - hand.d / 0.085), 2.1) * 0.54
          goldE = Math.max(goldE, bloom)
        }
      }

      // 2) Golden Kintsugi Fissures propagating outward from fingertips & knuckles
      const rawCrack = cracks.crackBuf[idx]
      if (rawCrack > 0.02 && cracks.distNormBuf[idx] <= progU) {
        const crackReachFade = 1 - smoothstep(Math.max(0, progU - 0.18), progU + 0.02, cracks.distNormBuf[idx])
        const cE = rawCrack * (0.65 + 0.35 * crackReachFade)
        goldE = Math.max(goldE, cE * 0.94)
        darkBedA = Math.max(darkBedA, Math.min(0.48, rawCrack * 0.52))
      }

      // 3) Broken Calligraphic Golden Qi Shock-Halo Ring (matching WWM 01:00.625-01:00.875!)
      const activeHaloR = haloR * lerp(0.84, 1.0, progU)
      const dHalo = Math.abs(rPx - activeHaloR)
      if (dHalo < 11.0) {
        // 3 sweeping calligraphic brush-stroke arcs with tapered gaps (never a clunky solid circle!)
        const strokeWave = Math.cos(ang * 3 - 0.45) + 0.35 * Math.sin(ang * 7 + 1.1)
        const arcMask = smoothstep(-0.22, 0.42, strokeWave)
        const radialCore = 1 - smoothstep(0.0, isGrand ? 4.2 : 3.4, dHalo)
        const radialGlow = Math.pow(clamp01(1 - dHalo / 11.0), 2.0) * 0.36
        const haloE = (radialCore * 0.92 + radialGlow) * arcMask
        goldE = Math.max(goldE, haloE)
        darkBedA = Math.max(darkBedA, radialGlow * arcMask * 0.34)
      }

      // Grand T5 variant (La Han Ban Nhuoc Chuong final palm): secondary inner lotus-petal golden filigree arc
      if (isGrand) {
        const lotusR = innerHaloR * (1 + 0.032 * Math.abs(Math.cos(ang * 6))) * lerp(0.86, 1.0, progU)
        const dLotus = Math.abs(rPx - lotusR)
        if (dLotus < 6.5) {
          const segMask = smoothstep(-0.1, 0.45, Math.sin(ang * 6 + 0.5))
          const lE = (1 - smoothstep(0.0, 2.6, dLotus)) * 0.78 * segMask
          goldE = Math.max(goldE, lE)
        }
      }

      // Fine radial golden spark motes & micro-streaks inside the shock-halo (WWM golden dust glitter)
      if (rPx > handScale * 0.65 && rPx < activeHaloR * 1.05) {
        const cellX = Math.floor(x / 7)
        const cellY = Math.floor(y / 7)
        const spHash = hash2(cellX, cellY, isGrand ? 509 : 401)
        if (spHash > 0.958) {
          const cxCell = cellX * 7 + 3.5
          const cyCell = cellY * 7 + 3.5
          const dSp = Math.hypot(x - cxCell, y - cyCell)
          if (dSp < 2.6) {
            goldE = Math.max(goldE, (1 - dSp / 2.6) * 0.88 * progU)
          }
        }
      }

      goldE = clamp01(goldE * (1.0 + flashBoost * 0.32))
      const totalA = clamp01(Math.max(darkBedA, goldE * 0.97))
      if (totalA <= 0.018) continue

      // Color synthesis: blend dark scorched-amber contrast bed (#211004) with blazing molten Buddhist gold!
      let gr; let gg; let gb
      if (goldE < 0.25) {
        const u = goldE / 0.25
        gr = lerp(118, 186, u); gg = lerp(54, 96, u); gb = lerp(10, 18, u)
      } else if (goldE < 0.58) {
        const u = (goldE - 0.25) / 0.33
        gr = lerp(186, 238, u); gg = lerp(96, 174, u); gb = lerp(18, 42, u)
      } else if (goldE < 0.84) {
        const u = (goldE - 0.58) / 0.26
        gr = lerp(238, 242, u); gg = lerp(174, 218, u); gb = lerp(42, 114, u)
      } else {
        const u = (goldE - 0.84) / 0.16
        gr = 242; gg = lerp(218, 238, u); gb = lerp(114, 188, u)
      }

      const bedR = 32; const bedG = 16; const bedB = 5
      const goldWeight = clamp01(goldE * 1.12)
      const outR = lerp(bedR, gr, goldWeight)
      const outG = lerp(bedG, gg, goldWeight)
      const outB = lerp(bedB, gb, goldWeight)

      const o = idx * 4
      rgba[o] = Math.round(clamp(outR, 0, 242))
      rgba[o + 1] = Math.round(clamp(outG, 0, 242))
      rgba[o + 2] = Math.round(clamp(outB, 0, 242))
      rgba[o + 3] = Math.round(totalA * 255)
    }
  }
  return rgba
}

function bakeWwmGoldenPalmImprint(isGrand, id, name, sheet) {
  const W = 192
  const H = 192
  const cracks = buildGoldenKintsugiCracks(576, isGrand, isGrand ? 911 : 617)
  const progCurve = [0.52, 0.82, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]
  const flashCurve = [0.85, 0.50, 0.22, 0.0, 0.0, 0.0, 0.0, 0.0]

  const frames = []
  let settled576 = null
  let settled192 = null

  for (let fi = 0; fi < 8; fi += 1) {
    let fr
    if (fi >= 3 && settled192) {
      fr = new Uint8ClampedArray(settled192)
    } else {
      const raw576 = renderWwmGoldenPalmImprint576(cracks, isGrand, progCurve[fi], flashCurve[fi])
      if (fi === 3) settled576 = raw576
      fr = downsampleBoxRgba(raw576, 576, 576, W, H)
      if (fi === 3) settled192 = new Uint8ClampedArray(fr)
    }
    capMaxLuma(fr, 242)
    clearEdgeMargin(fr, W, H, 2)
    frames.push(fr)
  }

  return {
    spec: {
      id,
      name,
      sheet,
      w: W,
      h: H,
      frames,
      loop: false,
      pivot: [96, 96],
      mit: 'Hiep Khach Hanh WWM Guardian Palm Golden Imprint Sculptor',
    },
    settled576,
  }
}

function writeProofImages(imprint576, specs) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-wwm-proof-'))
  try {
    const impPath = path.join(tmpDir, 'imprint576.png')
    fs.writeFileSync(impPath, encodePNG(576, 576, imprint576))

    const items = specs.map((s) => ({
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
        impPath,
        outImprint: path.join(OUT_DIR, 'palm_imprint_576.png'),
        outContact: path.join(OUT_DIR, 'contact_dai_luc_wwm.png'),
        items,
      }),
      'utf8',
    )

    const py = `
import json, os, sys
from PIL import Image, ImageDraw
cfg = json.load(open(sys.argv[1], encoding="utf-8"))
os.makedirs(os.path.dirname(cfg["outImprint"]), exist_ok=True)

imp = Image.open(cfg["impPath"]).convert("RGBA")
canvas = Image.new("RGBA", (1188, 620), (20, 22, 28, 255))
dr = ImageDraw.Draw(canvas)
dr.text((16, 8), "Dai Luc Kim Cang Chuong (WWM Guardian Palm 3rd Strike) - Left: Day Earth | Right: Night Stone", fill=(246, 224, 158, 255))
bgDay = Image.new("RGBA", (576, 576), (112, 98, 74, 255))
bgDay.alpha_composite(imp)
canvas.alpha_composite(bgDay, (12, 32))
bgNight = Image.new("RGBA", (576, 576), (34, 38, 46, 255))
bgNight.alpha_composite(imp)
canvas.alpha_composite(bgNight, (600, 32))
canvas.save(cfg["outImprint"])

CELL = 132; HDR = 22; GAP = 8
w = 16 + 8 * (CELL + 3)
h = 32 + len(cfg["items"]) * (HDR + CELL + GAP)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
cd = ImageDraw.Draw(cs)
cd.text((10, 6), "Dai Luc Kim Cang Chuong WWM Golden Qi Stream + Shockwave + Ground Palm Imprint (8F)", fill=(246, 224, 158, 255))
cy = 32
for item in cfg["items"]:
    cd.text((10, cy + 3), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F)", fill=(224, 236, 248, 255))
    cy += HDR
    for fi, fp in enumerate(item["framePaths"]):
        x0 = 8 + fi * (CELL + 3)
        bg_col = (104, 90, 68, 255) if fi % 2 == 0 else (30, 34, 44, 255)
        bg = Image.new("RGBA", (CELL, CELL), bg_col)
        im = Image.open(fp).convert("RGBA")
        sc = min((CELL - 4) / max(1, im.width), (CELL - 4) / max(1, im.height))
        rs = im.resize((max(1, round(im.width * sc)), max(1, round(im.height * sc))), Image.Resampling.NEAREST)
        bg.alpha_composite(rs, ((CELL - rs.width) // 2, (CELL - rs.height) // 2))
        cs.alpha_composite(bg, (x0, cy))
        cd.rectangle([x0, cy, x0 + CELL - 1, cy + CELL - 1], outline=(76, 84, 98, 255))
    cy += CELL + GAP
cs.save(cfg["outContact"])
print("[PROOF]", cfg["outImprint"], cfg["outContact"])
`
    const res = spawnSync('python', ['-c', py, cfgPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Proof render failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
  const holyLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'holy', '_lib.js')).href)

  const qiStream = await bakePixelfxGoldenQiStream(core, holyLib)
  const skyPalm = bakeGoldenQiPalmWavefront()
  const shockwave = await bakePixelfxGoldenImpactShockwave(core, holyLib)
  const regImprint = bakeWwmGoldenPalmImprint(
    false,
    'combat/tl-dai-luc-ground-crater',
    'Thieu Lam Dai Luc WWM Luminous Golden Palm Imprint',
    'tl_dai_luc_ground_crater.webp',
  )
  const grandImprint = bakeWwmGoldenPalmImprint(
    true,
    'combat/tl-sky-buddha-crater',
    'Thieu Lam Ban Nhuoc Grand Luminous Golden Vajra Palm Imprint',
    'tl_sky_buddha_crater.webp',
  )

  const specs = [qiStream, skyPalm, shockwave, regImprint.spec, grandImprint.spec]
  const packed = specs.map((s) => {
    const grid = packGrid(s.frames, s.w, s.h, 4)
    const outPath = path.join(FX_DIR, s.sheet)
    return { ...s, ...grid, outPath }
  })

  writeLosslessWebpBatch(packed.map((p) => ({ w: p.sheetW, h: p.sheetH, rgba: p.sheetRgba, outPath: p.outPath })))

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const fxList = Array.isArray(rawManifest.effects) ? rawManifest.effects : rawManifest
  for (const s of packed) {
    const entry = {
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
      bytes: fs.statSync(path.join(FX_DIR, s.sheet)).size,
      fps: 16,
      loop: s.loop,
      pivot: s.pivot,
      mitAttribution: s.mit,
    }
    const idx = fxList.findIndex((e) => e.id === s.id)
    if (idx >= 0) fxList[idx] = { ...fxList[idx], ...entry }
    else fxList.push(entry)
  }
  if (!Array.isArray(rawManifest)) rawManifest.count = fxList.length
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(rawManifest, null, 2)}\n`, 'utf8')
  writeProofImages(regImprint.settled576, specs)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
