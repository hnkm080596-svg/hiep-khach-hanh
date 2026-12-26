import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const REPO_ROOT = 'E:\\HiepKhachHanh'
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const PROTO_DIR = path.join(REPO_ROOT, 'scripts', 'proto')
const PIXELFX_ROOT = path.join(REPO_ROOT, 'tools', 'wuxia-sprite-pipeline', 'work', '_pixelfx_src')
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'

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
  const len = Buffer.allocUnsafe(4); len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.allocUnsafe(4); crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.allocUnsafe(h * (1 + w * 4))
  for (let y = 0; y < h; y += 1) {
    raw[y * (1 + w * 4)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1)
  }
  const ihdr = Buffer.allocUnsafe(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 7 })), pngChunk('IEND', Buffer.alloc(0))])
}
function saveWebpViaPython(w, h, rgba, outPath) {
  const tmpPng = `${outPath}.tmp.png`
  fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
  const py = 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", lossless=True, quality=100, method=6)'
  const res = spawnSync('python', ['-c', py, tmpPng, outPath], { encoding: 'utf8' })
  if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng)
  if (res.status !== 0) throw new Error(res.stderr || res.stdout)
}

// Cinnabar-Vermilion & Warm Xuan-Paper Ivory Calligraphy Seal Qi Palette (counterpart to Thieu Lam WWM Gold Palette)
const SEAL_CINNABAR_PALETTE = [
  '#140b0a',
  '#421210',
  '#8c1e18',
  '#c82c22',
  '#e6563a',
  '#f2a478',
  '#f4e6cf',
  '#f7efe0',
]

const TWO_PI = Math.PI * 2
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a, b, t) => a + (b - a) * t
function smoothstep(e0, e1, x) {
  const denom = e1 - e0
  if (Math.abs(denom) < 1e-6) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / denom)
  return t * t * (3 - 2 * t)
}

function hash2(ix, iy, seed = 23) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) | 0
  n = Math.imul(n, 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function vnoise2(x, y, seed = 23) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
  return lerp(
    lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), ux),
    lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), ux),
    uy,
  )
}

function fbm2(x, y, oct = 3, seed = 23) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0
  for (let i = 0; i < oct; i += 1) {
    sum += amp * vnoise2(x * freq, y * freq, seed + i * 31)
    norm += amp; amp *= 0.5; freq *= 2.03
  }
  return sum / norm
}

function capMaxLuma(rgba, maxChan = 240) {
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

function packGrid(frames, w, h, cols = 4) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * w, sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let i = 0; i < frames.length; i += 1) {
    const col = i % cols, row = Math.floor(i / cols), fr = frames[i]
    for (let y = 0; y < h; y += 1) {
      sheetRgba.set(fr.subarray(y * w * 4, (y + 1) * w * 4), ((row * h + y) * sheetW + col * w) * 4)
    }
  }
  return { cols, rows, sheetW, sheetH, sheetRgba }
}

// Archaic 4-Quad Square Seal Script SDF ('Yi Tian Tu Long' Seal Impression inside [-1..1]^2)
// Returns sealFeature in [0..1] for carved square double-border + 4 quadrants of authentic seal-script strokes!
function evalCalligraphySquareSeal(nx, ny) {
  const ax = Math.abs(nx), ay = Math.abs(ny)
  const boxD = Math.max(ax, ay) - 0.76
  if (boxD > 0.16) return { boxD, carve: 0, frame: 0 }

  // Outer bold carved vermilion seal frame + inner cross divider
  const outerFrame = 1 - smoothstep(0.0, 0.042, Math.abs(Math.max(ax, ay) - 0.72))
  const innerFrame = (ax <= 0.65 && ay <= 0.65)
    ? (1 - smoothstep(0.0, 0.020, Math.abs(Math.max(ax, ay) - 0.62))) * 0.75
    : 0
  const crossDiv = (ax <= 0.62 && ay <= 0.62)
    ? Math.max(1 - smoothstep(0.0, 0.018, ax), 1 - smoothstep(0.0, 0.018, ay)) * 0.68
    : 0

  // 4 Quadrant Archaic Seal-Script Glyphs (Xiaozhuan geometric rounded strokes in each quadrant)
  let glyph = 0
  if (ax > 0.06 && ax < 0.57 && ay > 0.06 && ay < 0.57) {
    // Map quadrant local coords qx, qy in [-1..1]
    const qx = ((ax - 0.315) / 0.235) * Math.sign(nx)
    const qy = ((ay - 0.315) / 0.235) * Math.sign(ny)
    const qIdx = (nx >= 0 ? 1 : 0) + (ny >= 0 ? 2 : 0)
    const sw = 0.13
    const line = (d) => 1 - smoothstep(sw * 0.55, sw * 1.15, d)

    if (qIdx === 0) {
      // Top-left: 'Yi' seal pattern (vertical pillar + top bar + inner arch)
      glyph = Math.max(
        line(Math.abs(qx + 0.45)),
        qx > -0.2 ? line(Math.abs(qy + 0.52)) : 0,
        qx > -0.2 ? line(Math.abs(qy - 0.05)) : 0,
        (qx > -0.15 && qy > -0.05) ? line(Math.abs(Math.hypot(qx - 0.25, qy - 0.38) - 0.34)) : 0,
      )
    } else if (qIdx === 1) {
      // Top-right: 'Tian' seal pattern (two horizontal bars + central pillar + flared base arch)
      glyph = Math.max(
        line(Math.abs(qy + 0.58)),
        Math.abs(qx) < 0.65 ? line(Math.abs(qy + 0.08)) : 0,
        qy < 0.25 ? line(Math.abs(qx)) : 0,
        qy > -0.05 ? line(Math.abs(Math.hypot(qx, qy - 0.72) - 0.66)) : 0,
      )
    } else if (qIdx === 2) {
      // Bottom-left: 'Tu' seal pattern (enclosure hood + inner cross bars)
      glyph = Math.max(
        line(Math.abs(qy + 0.60)),
        line(Math.abs(qx + 0.55)),
        qy > -0.2 ? line(Math.abs(qy - 0.05)) : 0,
        qx > -0.35 ? line(Math.abs(qy - 0.52)) : 0,
        qx > -0.35 ? line(Math.abs(qx - 0.18)) : 0,
      )
    } else {
      // Bottom-right: 'Long' seal pattern (coiling S-spine + crown + 3 side ribs)
      glyph = Math.max(
        line(Math.abs(qx + 0.36 - 0.22 * Math.sin(qy * 2.6))),
        qx > -0.05 ? line(Math.abs(qy + 0.52)) : 0,
        qx > 0.0 ? line(Math.abs(qy)) : 0,
        qx > 0.0 ? line(Math.abs(qy - 0.50)) : 0,
        qx > -0.05 ? line(Math.abs(qx - 0.52)) : 0,
      )
    }
  }

  return {
    boxD,
    frame: Math.max(outerFrame, innerFrame, crossDiv),
    carve: glyph,
  }
}

// 1) combat/vd-ytdl-seal-drop-stream (144x208, 8F): PixelFX Vertical Cinnabar & Sumi-e Plunge Stream (like Thieu Lam palm drop!)
async function bakeSealDropStream(core, holyLib) {
  const W = 144, H = 208, ox = 72, oy = 184
  const { Particles, Lights, P, Rng, fit, sparkle, clamp: pClamp, lerp: pLerp, WHITE } = core
  const { oval } = holyLib
  const C = fit(SEAL_CINNABAR_PALETTE, 8)

  const mod = {
    meta: { size: [W, H], origin: [ox, oy], fps: 30, duration: 1.0, options: {} },
    create() {
      const R = new Rng(208)
      const ps = new Particles({ rng: R, ground: () => 0, sparks: [C[7], C[6], C[4], C[3]] })
      const lights = new Lights()
      let t = 0, plunged = false, hit = false
      const GATHER_END = 0.28, HIT_T = 0.56
      return {
        update(dt) {
          t += dt
          if (t < GATHER_END + 0.05) {
            for (let i = 0; i < 3; i += 1) {
              const ang = R.range(0, TWO_PI)
              const dist = R.range(18, 44) * (1 - 0.55 * pClamp(t / GATHER_END))
              const sx = Math.cos(ang) * dist, sy = -124 + Math.sin(ang) * dist * 0.62
              ps.spawn(R.chance(0.45) ? P.STAR : P.MOTE, sx, sy, -sx * 4.2, (-124 - sy) * 4.2, R.range(0.14, 0.26), R.chance(0.4) ? C[6] : C[4], R.range(0.8, 1.8))
            }
          }
          if (t >= GATHER_END && t <= HIT_T) {
            if (!plunged) { plunged = true; lights.add(0, -118, 48, C[4], 0.85, 0.18) }
            const u = pClamp((t - GATHER_END) / (HIT_T - GATHER_END))
            const tipY = pLerp(-122, 0, u * u * (0.35 + 0.65 * u))
            for (let i = 0; i < 4; i += 1) {
              ps.spawn(R.chance(0.35) ? P.SPARK : P.MOTE, R.sign() * R.range(3, 13), tipY - R.range(4, 38), R.range(-26, 26), -R.range(35, 95), R.range(0.14, 0.28), R.chance(0.45) ? C[6] : C[3], R.range(0.8, 1.5))
            }
          }
          if (!hit && t >= HIT_T) {
            hit = true
            lights.add(0, -14, 62, C[4], 0.9, 0.24)
            for (let i = 0; i < 18; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.1, 1.1), sp = R.range(55, 145)
              ps.spawn(P.EMBER, R.range(-6, 6), -2, Math.cos(a) * sp * 0.45, Math.sin(a) * sp * 0.55, R.range(0.24, 0.46), C[4])
            }
          }
          ps.update(dt); lights.update(dt)
        },
        draw(p) {
          ps.draw(p, 'back')
          if (t < GATHER_END) {
            const u = pClamp(t / GATHER_END), coreY = pLerp(-134, -118, u), ringRx = pLerp(34, 14, u), ringRy = ringRx * 0.42
            oval(p, 0, coreY, ringRx, ringRy, (g) => (Math.sin(g * 4 + t * 14) > 0 ? C[6] : C[3]), 0.5 + 0.45 * u)
            for (let k = -2; k <= 2; k += 1) {
              const xOff = k * pLerp(9, 2.5, u)
              p.line(xOff, coreY - pLerp(28, 16, u), xOff * 0.35, coreY + pLerp(22, 14, u), (v) => (v > 0.45 ? C[6] : C[3]), (v) => Math.sin(v * Math.PI) * (0.45 + 0.45 * u))
            }
            p.glow(0, coreY, 16 + 10 * u, C[3], 0.52)
            sparkle(p, 0, coreY, 7 + 8 * u, WHITE, C[5], 0.85)
          } else if (t <= HIT_T + 0.04) {
            const u = pClamp((t - GATHER_END) / (HIT_T - GATHER_END))
            const tipY = pLerp(-118, 0, u * u * (0.32 + 0.68 * u))
            const colW = pLerp(11, 20, u)
            // Outer sumi-ink & cinnabar plunge column
            p.beam(0, -142, 0, tipY, colW, (bu, bv) => (bv < 0.32 ? C[6] : bv < 0.68 ? C[4] : C[1]), (bu) => 0.35 + 0.65 * bu)
            sparkle(p, 0, tipY, 14 + 8 * u, WHITE, C[4], 0.9)
          } else {
            const u = pClamp((t - HIT_T) / 0.32)
            p.beam(0, -136, 0, 0, Math.max(1.5, 9 * (1 - u)), (bu, bv) => (bv < 0.4 ? C[6] : C[3]), () => (1 - u) * 0.75)
          }
          ps.draw(p, 'front'); lights.draw(p)
        },
      }
    },
  }

  const sampleTimes = [0.06, 0.16, 0.26, 0.36, 0.46, 0.55, 0.66, 0.78]
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(mod, { x: ox, y: oy })
  const frames = []
  let curT = 0
  for (let fi = 0; fi < 8; fi += 1) {
    while (curT + 1e-6 < sampleTimes[fi]) {
      const step = Math.min(1 / 60, sampleTimes[fi] - curT)
      fx.update(step); curT += step
    }
    core.clearFrame(frameBuf); fx.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.42)
    capMaxLuma(rgba, 240); clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }
  return { id: 'combat/vd-ytdl-seal-drop-stream', name: 'Vo Dang Y Thien Calligraphy Seal Condense & Plunge Stream', sheet: 'vd_ytdl_seal_drop_stream.webp', w: W, h: H, frames, loop: false, pivot: [ox, oy] }
}

// 2) combat/vd-ytdl-sky-seal-face (176x176, 8F): Descending Square Calligraphy Seal Wavefront (slams downward flat like Thieu Lam sky palm!)
function bakeSkySealWavefront() {
  const W = 176, H = 176, cx = 88, cy = 88
  const sealScale = W * 0.39
  const frames = []

  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const isGather = fi <= 2
    const gatherU = isGather ? (fi + 1) / 3 : 1.0
    const fade = fi === 0 ? 0.62 : fi === 1 ? 0.84 : fi <= 5 ? 0.98 : fi === 6 ? 0.72 : 0.30
    const rad = sealScale * (isGather ? lerp(0.84, 0.98, gatherU) : fi <= 5 ? 1.0 : 1.06 + (fi - 5) * 0.04)

    for (let y = 3; y < H - 3; y += 1) {
      for (let x = 3; x < W - 3; x += 1) {
        const dx = x - cx, dy = y - cy
        const nx = dx / rad, ny = dy / rad
        const seal = evalCalligraphySquareSeal(nx, ny)
        if (seal.boxD > 0.16) continue

        const grain = fbm2(nx * 5.0 + fi * 0.15, ny * 5.0, 3, 97)
        const idx = (y * W + x) * 4

        if (seal.boxD <= 0) {
          // Inside the square Calligraphy Seal: deep sumi-e black stone/jade bed + glowing carved Cinnabar-Vermilion & Ivory seal script!
          const feat = Math.max(seal.frame, seal.carve * 0.96)
          const presence = isGather ? smoothstep(0.1, 0.95, gatherU * 0.88 + grain * 0.3) : 1.0
          const alpha = clamp01((0.56 + 0.42 * feat) * presence * fade)
          if (alpha <= 0.02) continue
          if (feat > 0.35) {
            // Carved Vermilion Seal Rim & Seal-Script Characters with warm ivory highlight core
            const hot = smoothstep(0.45, 0.98, feat)
            out[idx] = Math.round(lerp(196, 236, hot))
            out[idx + 1] = Math.round(lerp(36, 128, hot * 0.65))
            out[idx + 2] = Math.round(lerp(26, 92, hot * 0.55))
          } else {
            // Rich translucent sumi-e ink interior of the descending seal block
            const sh = Math.round(14 + 18 * grain)
            out[idx] = sh; out[idx + 1] = sh + 1; out[idx + 2] = sh + 4
          }
          out[idx + 3] = Math.round(alpha * 255)
        } else {
          // Outer Xuan-paper & cinnabar Qi corona hugging the square seal edges
          const corona = Math.pow(clamp01(1 - seal.boxD / 0.16), 1.8) * (0.54 + 0.24 * grain) * fade
          if (corona <= 0.02) continue
          out[idx] = 228; out[idx + 1] = 176; out[idx + 2] = 148
          out[idx + 3] = Math.round(corona * 255)
        }
      }
    }
    capMaxLuma(out, 240); clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/vd-ytdl-sky-seal-face', name: 'Vo Dang Y Thien Descending Calligraphy Seal Face', sheet: 'vd_ytdl_sky_seal_face.webp', w: W, h: H, frames, loop: false, pivot: [88, 88] }
}

// 3) combat/vd-ytdl-seal-air-shockwave (208x144, 8F): Authentic PixelFX Ground-Slam Air Shockwave Dome + Floor Wave + Sparks!
async function bakeSealImpactShockwave(core, holyLib) {
  const W = 208, H = 144, ox = 104, oy = 114, SY = 0.36
  const { Particles, Lights, P, Rng, fit, sparkle, band, ease, seg, TAU, WHITE } = core
  const { oval } = holyLib
  const C = fit(SEAL_CINNABAR_PALETTE, 8)

  const mod = {
    meta: { size: [W, H], origin: [ox, oy], fps: 30, duration: 1.0, options: {} },
    create() {
      const R = new Rng(177)
      const ps = new Particles({ rng: R, ground: () => 0, sparks: [C[7], C[6], C[4], C[3], C[1]] })
      const lights = new Lights()
      let t = 0, spawned = false
      return {
        update(dt) {
          t += dt
          if (!spawned) {
            spawned = true
            lights.add(0, -18, 86, C[4], 0.92, 0.38)
            lights.add(0, -6, 44, C[6], 0.85, 0.10)
            for (let i = 0; i < 56; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.38, 1.38), sp = R.range(95, 255)
              ps.spawn(P.SPARK, R.range(-6, 6), -2, Math.cos(a) * sp, Math.sin(a) * sp * 0.82, R.range(0.24, 0.64), R.chance(0.35) ? C[1] : R.chance(0.5) ? C[4] : C[6])
            }
            for (let i = 0; i < 16; i += 1) {
              const a = -Math.PI / 2 + R.range(-1.22, 1.22), sp = R.range(52, 155)
              ps.spawn(P.STAR, R.range(-8, 8), -4, Math.cos(a) * sp, Math.sin(a) * sp * 0.75, R.range(0.28, 0.62), R.chance(0.45) ? C[7] : C[4], R.range(0.9, 2.1))
            }
            for (let i = 0; i < 20; i += 1) {
              ps.spawn(P.EMBER, R.range(-36, 36), -R.range(0, 5), R.range(-22, 22), -R.range(24, 68), R.range(0.35, 0.78), R.chance(0.5) ? C[4] : C[1])
            }
          }
          ps.update(dt); lights.update(dt)
        },
        draw(p) {
          const kWave = seg(t, 0, 0.46)
          if (kWave < 1) {
            const rWave = 10 + 82 * ease.outCubic(kWave)
            band(p, 0, 0, rWave, SY * 0.82, Math.max(1, 5.2 * (1 - kWave)), 1.12 - kWave, [C[1], C[3], C[5], C[6], C[7]], (g) => Math.sin(g) < 0, kWave < 0.14)
          }
          const kInner = seg(t, 0.05, 0.54)
          if (t >= 0.05 && kInner < 1) {
            const rIn = 8 + 60 * ease.outCubic(kInner)
            oval(p, 0, 0, rIn, rIn * SY * 0.82, (g) => (Math.sin(g * 5 + t * 12) > -0.2 ? C[6] : C[3]), (1 - kInner) * 0.85)
          }
          ps.draw(p, 'back')
          const dDome = seg(t, 0, 0.28)
          if (dDome < 1) {
            const rD = 12 + 52 * ease.outCubic(dDome)
            p.arc(0, 0, rD, Math.max(1, 3.6 * (1 - dDome)), Math.PI, TAU, (u, v) => (dDome < 0.16 || v > 0.58 ? C[7] : v > 0.28 ? C[4] : C[1]), 1.08 - dDome)
          }
          const colK = seg(t, 0, 0.24)
          if (colK < 1) {
            const colW = 14 * Math.pow(1 - colK, 1.5) + 2
            p.beam(0, -96 * (1 - colK * 0.25), 0, -2, colW, (bu, bv) => (bv < 0.42 ? C[7] : C[4]), (bu) => (0.25 + 0.75 * bu) * (1 - colK))
          }
          if (kWave < 1) {
            const rWave = 10 + 82 * ease.outCubic(kWave)
            band(p, 0, 0, rWave, SY * 0.82, Math.max(1, 5.2 * (1 - kWave)), 1.12 - kWave, [C[1], C[3], C[5], C[6], C[7]], (g) => Math.sin(g) >= 0, kWave < 0.14)
          }
          if (t < 0.08) sparkle(p, 0, -6, 20 * (1 - t / 0.08) + 6, WHITE, C[4], 0.9)
          ps.draw(p, 'front'); lights.draw(p)
        },
      }
    },
  }

  const sampleTimes = [0.02, 0.06, 0.11, 0.17, 0.24, 0.32, 0.42, 0.53]
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(mod, { x: ox, y: oy })
  const frames = []
  let curT = 0
  for (let fi = 0; fi < 8; fi += 1) {
    while (curT + 1e-6 < sampleTimes[fi]) {
      const step = Math.min(1 / 60, sampleTimes[fi] - curT)
      fx.update(step); curT += step
    }
    core.clearFrame(frameBuf); fx.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.40)
    const endFade = fi === 6 ? 0.72 : fi === 7 ? 0.36 : 1.0
    if (endFade < 1) for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.round(rgba[i] * endFade)
    capMaxLuma(rgba, 240); clearEdgeMargin(rgba, W, H, 3)
    frames.push(rgba)
  }
  return { id: 'combat/vd-ytdl-seal-air-shockwave', name: 'Vo Dang Y Thien Seal Ground-Impact Air Shockwave', sheet: 'vd_ytdl_seal_air_shockwave.webp', w: W, h: H, frames, loop: false, pivot: [ox, oy] }
}

// 4) combat/vd-ytdl-seal-ground-imprint (192x192, 8F, ground_flat): Lingering Stamped Square Calligraphy Seal Crater + Ink Fissures!
function bakeSealGroundImprint() {
  const W = 192, H = 192, cx = 96, cy = 96
  const sealScale = W * 0.35
  const frames = []

  // Precompute 12 radial sumi-e & cinnabar ground fracture fissures propagating from the 4 corners & edges of the square seal!
  const crackMask = new Float32Array(W * H)
  const crackDist = new Float32Array(W * H)
  for (let b = 0; b < 12; b += 1) {
    let dir = (b / 12) * TWO_PI + 0.22
    let px = cx + Math.cos(dir) * (sealScale * 0.68)
    let py = cy + Math.sin(dir) * (sealScale * 0.68)
    for (let s = 0; s < 7; s += 1) {
      const u0 = s / 7, u1 = (s + 1) / 7
      dir += (hash2(b * 17 + s, 13, 311) - 0.5) * 0.52
      const nx = px + Math.cos(dir) * 5.8
      const ny = py + Math.sin(dir) * 5.8
      const w = lerp(2.5, 0.75, u0)
      const x0 = Math.max(3, Math.floor(Math.min(px, nx) - w - 2)), x1 = Math.min(W - 4, Math.ceil(Math.max(px, nx) + w + 2))
      const y0 = Math.max(3, Math.floor(Math.min(py, ny) - w - 2)), y1 = Math.min(H - 4, Math.ceil(Math.max(py, ny) + w + 2))
      const vx = nx - px, vy = ny - py, l2 = Math.max(1e-5, vx * vx + vy * vy)
      for (let yy = y0; yy <= y1; yy += 1) {
        for (let xx = x0; xx <= x1; xx += 1) {
          const t = clamp01(((xx - px) * vx + (yy - py) * vy) / l2)
          const d = Math.hypot(xx - (px + vx * t), yy - (py + vy * t))
          if (d <= w) {
            const v = (1 - d / w) * lerp(1.0, 0.35, u0)
            const k = yy * W + xx
            if (v > crackMask[k]) { crackMask[k] = v; crackDist[k] = lerp(u0, u1, t) }
          }
        }
      }
      px = nx; py = ny
    }
  }

  const crackProg = [0.35, 0.78, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]
  const fadeCurve = [0.95, 1.0, 1.0, 0.98, 0.95, 0.88, 0.68, 0.38]

  for (let fi = 0; fi < 8; fi += 1) {
    const out = new Uint8ClampedArray(W * H * 4)
    const prog = crackProg[fi]
    const fade = fadeCurve[fi]
    const flash = fi <= 1 ? 1.18 - fi * 0.1 : 1.0

    for (let y = 3; y < H - 3; y += 1) {
      for (let x = 3; x < W - 3; x += 1) {
        const k = y * W + x
        const dx = x - cx, dy = y - cy
        const rPx = Math.hypot(dx, dy)
        if (rPx > 92) continue
        const nx = dx / sealScale, ny = dy / sealScale
        const seal = evalCalligraphySquareSeal(nx, ny)
        const rough = fbm2(nx * 6.5, ny * 6.5, 3, 409)

        let bedInk = 0
        let sealRed = 0
        let paperRim = 0

        // Localized scorched sumi-e ink crater bed tightly underneath the square seal (zero round mud circle!)
        if (seal.boxD <= 0.12) {
          bedInk = Math.max(bedInk, (1 - smoothstep(-0.04, 0.11, seal.boxD)) * 0.76)
          paperRim = Math.max(paperRim, (1 - smoothstep(0.0, 0.12, Math.abs(seal.boxD - 0.03))) * 0.56)
          if (seal.boxD <= 0) {
            const feat = Math.max(seal.frame, seal.carve * 0.96)
            // Weathered stone-stamp texture so it looks genuinely stamped into stone/earth!
            const stampWear = 0.75 + 0.35 * rough
            sealRed = Math.max(sealRed, feat * stampWear * flash)
          }
        }

        // Radial ink & vermilion kintsugi ground fissures propagating outward from the stamped seal
        const ck = crackMask[k]
        if (ck > 0.02 && crackDist[k] <= prog) {
          bedInk = Math.max(bedInk, ck * 0.85)
          paperRim = Math.max(paperRim, ck * 0.45)
          if (crackDist[k] < 0.45) sealRed = Math.max(sealRed, ck * (1 - crackDist[k] / 0.45) * 0.82)
        }

        // Broken outer calligraphic brush shock-ring on F0..F4
        if (fi <= 5) {
          const haloR = 76 + fi * 1.4
          const band = Math.exp(-Math.pow((rPx - haloR) / 2.8, 2)) * (1 - fi * 0.14)
          if (band > 0.04 && rough > 0.34) {
            bedInk = Math.max(bedInk, band * 0.72)
            paperRim = Math.max(paperRim, band * 0.52)
          }
        }

        const alpha = clamp01(Math.max(bedInk, sealRed, paperRim) * fade)
        if (alpha <= 0.02) continue

        const idx = k * 4
        if (sealRed > 0.32) {
          const hot = clamp01((sealRed - 0.32) / 0.75)
          out[idx] = Math.round(lerp(184, 236, hot))
          out[idx + 1] = Math.round(lerp(30, 96, hot * 0.6))
          out[idx + 2] = Math.round(lerp(22, 68, hot * 0.5))
        } else if (bedInk >= paperRim) {
          const sh = Math.round(12 + 16 * rough)
          out[idx] = sh; out[idx + 1] = sh + 1; out[idx + 2] = sh + 4
        } else {
          out[idx] = 236; out[idx + 1] = 228; out[idx + 2] = 212
        }
        out[idx + 3] = Math.round(alpha * 255)
      }
    }
    capMaxLuma(out, 240); clearEdgeMargin(out, W, H, 2)
    frames.push(out)
  }
  return { id: 'combat/vd-ytdl-seal-ground-imprint', name: 'Vo Dang Y Thien Stamped Calligraphy Seal Ground Imprint', sheet: 'vd_ytdl_seal_ground_imprint.webp', w: W, h: H, frames, loop: false, pivot: [96, 96] }
}

// Generate compact TypeScript stroke medians module for live 60 FPS stroke-by-stroke drawing of Ngan Cau Thiet Hoach!
function generateHanziMediansTs() {
  const poem = Array.from('武林至尊寶刀屠龍號令天下莫敢不從倚天不出誰與爭鋒')
  const uniqueChars = []
  for (const ch of poem) if (!uniqueChars.includes(ch)) uniqueChars.push(ch)
  const rawJson = JSON.parse(fs.readFileSync(path.join(PROTO_DIR, 'hanzi_24chars_data.json'), 'utf8'))

  // Normalize each character's medians into [10..86] inside a 96x96 canvas with subtle Hanh-Khai running-brush slant!
  const entries = uniqueChars.map((ch) => {
    const meds = rawJson[ch].m || rawJson[ch].medians
    const strokes = meds.map((pts) =>
      pts.map(([hx, hy]) => {
        const nx = hx / 1024
        const ny = (900 - hy) / 1024
        const sx = nx - (ny - 0.5) * 0.08
        const sy = ny - (nx - 0.5) * 0.04
        return [Math.round((10 + sx * 76) * 10) / 10, Math.round((10 + sy * 76) * 10) / 10]
      }),
    )
    return strokes
  })

  const lines = [
    '// Auto-generated stroke-order centerline medians (in 96x96 brush space) for the 22 unique Hanzi of Y Thien Do Long.',
    '// Used by Ws3dVfxVoDangLiveBrushPool to paint random characters live stroke-by-stroke at 60+ FPS with natural duration.',
    '',
    'export type HanziStrokePolyline = readonly (readonly [number, number])[]',
    'export type HanziCharacterStrokes = readonly HanziStrokePolyline[]',
    '',
    `export const HANZI_22_LIVE_STROKES: readonly HanziCharacterStrokes[] = ${JSON.stringify(entries)} as const`,
    '',
  ]
  const outTs = path.join(REPO_ROOT, 'src', 'game', 'ws3d', 'ws3dVfxVoDangHanziMedians.ts')
  fs.writeFileSync(outTs, lines.join('\n'), 'utf8')
  console.log(`Generated ws3dVfxVoDangHanziMedians.ts (${fs.statSync(outTs).size} B, ${entries.length} chars)`)
}

async function main() {
  const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
  const holyLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'holy', '_lib.js')).href)

  const specs = [
    await bakeSealDropStream(core, holyLib),
    bakeSkySealWavefront(),
    await bakeSealImpactShockwave(core, holyLib),
    bakeSealGroundImprint(),
  ]

  for (const s of specs) {
    const grid = packGrid(s.frames, s.w, s.h, 4)
    const outPath = path.join(FX_DIR, s.sheet)
    saveWebpViaPython(grid.sheetW, grid.sheetH, grid.sheetRgba, outPath)
    console.log(`Baked ${s.sheet} (${grid.sheetW}x${grid.sheetH}, ${fs.statSync(outPath).size} B)`)
  }

  // Remove old dragon assets completely
  for (const oldPath of [
    path.join(FX_DIR, 'vd_ytdl_ink_dragon.webp'),
    path.join(PROTO_DIR, 'vd_ytdl_dragon_master_256.png'),
  ]) {
    if (fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath)
      console.log(`Removed ${path.basename(oldPath)}`)
    }
  }

  // Update fx-manifest.json
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  manifest.effects = manifest.effects.filter((e) => e.id !== 'combat/vd-ytdl-ink-dragon')
  const byId = new Map(manifest.effects.map((e) => [e.id, e]))
  for (const s of specs) {
    const grid = packGrid(s.frames, s.w, s.h, 4)
    const entry = {
      id: s.id,
      name: s.name,
      category: 'combat',
      sheet: s.sheet,
      cols: grid.cols,
      rows: grid.rows,
      frameCount: s.frames.length,
      frameWidth: s.w,
      frameHeight: s.h,
      imageWidth: grid.sheetW,
      imageHeight: grid.sheetH,
      bytes: fs.statSync(path.join(FX_DIR, s.sheet)).size,
      fps: 16,
      loop: s.loop,
      pivot: s.pivot,
      mitAttribution: 'patch-gg/pixelfx (MIT) + HKH Vo Dang Calligraphy Seal Sculptor',
    }
    if (byId.has(entry.id)) Object.assign(byId.get(entry.id), entry)
    else { manifest.effects.push(entry); byId.set(entry.id, entry) }
  }
  manifest.count = manifest.effects.length
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(`Updated fx-manifest.json: count = ${manifest.count}`)

  generateHanziMediansTs()
}

main().catch((err) => { console.error(err); process.exit(1) })
