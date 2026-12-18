#!/usr/bin/env node
// Bake all 5 Wave 2B Giang Ho HD-2D 16 FPS Pixel Art VFX flipbooks (lossless WebP + fx-manifest.json):
//   1) combat/gh-ngu-phong-slash      -> gh_ngu_phong_slash.webp      (120x104, origin [60, 88], 8F @16FPS, 1-shot)
//   2) combat/gh-huyen-am-wave        -> gh_huyen_am_wave.webp        (84x48,   origin [42, 24], 8F @16FPS, loop)
//   3) combat/gh-that-luat-crescent   -> gh_that_luat_crescent.webp   (96x52,   origin [48, 26], 8F @16FPS, loop)
//   4) combat/gh-bao-vu-orb           -> gh_bao_vu_orb.webp           (72x72,   origin [36, 36], 8F @16FPS, loop)
//   5) combat/gh-bich-hai-wave-crash  -> gh_bich_hai_wave_crash.webp  (160x104, origin [80, 86], 8F @16FPS, 1-shot)
// Enforces binary {0, 255} Bayer 4x4 alpha, 1px dark-ink sel-out, max-luma <= 242 (zero Bloom blowout),
// updates public/assets/hd2d/fx/fx-manifest.json, and emits test-results/wave2b-giang-ho/wave2b_fx_contact_sheet.png.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const PIXELFX_ROOT =
  process.env.PIXELFX_ROOT || path.join(REPO_ROOT, 'tools', 'wuxia-sprite-pipeline', 'work', '_pixelfx_src')
const ARTIFACT_DIR = path.join(REPO_ROOT, 'test-results', 'wave2b-giang-ho')
const CONTACT_SHEET_OUT = path.join(ARTIFACT_DIR, 'wave2b_fx_contact_sheet.png')

const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
const meleeLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'melee', '_lib.js')).href)
const natureLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'nature', '_lib.js')).href)
const waterLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', '_lib.js')).href)
const arcaneLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'arcane', '_lib.js')).href)

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

function resolvePythonBin() {
  for (const bin of [process.env.PYTHON_BIN, 'python3', 'python'].filter(Boolean)) {
    const chk = spawnSync(bin, ['-c', 'import PIL'], { encoding: 'utf8' })
    if (chk.status === 0) return bin
  }
  throw new Error('Python with Pillow (PIL) is required to encode lossless WebP sheets.')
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
function encodePNG(w, h, rgba) {
  const chunk = (type, data) => {
    const out = Buffer.allocUnsafe(8 + data.length + 4)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, 4, 'ascii')
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
    return out
  }
  const raw = Buffer.allocUnsafe(h * (1 + w * 4))
  for (let y = 0; y < h; y += 1) {
    const rowOff = y * (1 + w * 4)
    raw[rowOff] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, rowOff + 1)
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
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function writeLosslessWebp(pythonBin, rgba, w, h, outPath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w2b-webp-'))
  try {
    const tmpPng = path.join(tmpDir, 'sheet.png')
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py =
      'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert("RGBA").save(sys.argv[2], "WEBP", lossless=True, quality=100, method=6)\n'
    const res = spawnSync(pythonBin, ['-c', py, tmpPng, outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`WebP encode failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outPath).size
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function clearEdgeMargin(rgba, w, h, margin = 2) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (x < margin || x >= w - margin || y < margin || y >= h - margin) {
        const i = (y * w + x) * 4
        rgba[i] = 0
        rgba[i + 1] = 0
        rgba[i + 2] = 0
        rgba[i + 3] = 0
      }
    }
  }
}

function quantizeBinaryBayerAlpha(rgba, w, h) {
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      const a = rgba[idx + 3]
      if (a === 0) continue
      if (a >= 192) {
        rgba[idx + 3] = 255
        continue
      }
      if (a < 42) {
        rgba[idx] = 0
        rgba[idx + 1] = 0
        rgba[idx + 2] = 0
        rgba[idx + 3] = 0
        continue
      }
      const thr = BAYER_4X4[((y & 3) << 2) | (x & 3)]
      if (a / 255 > thr) {
        rgba[idx + 3] = 255
      } else {
        rgba[idx] = 0
        rgba[idx + 1] = 0
        rgba[idx + 2] = 0
        rgba[idx + 3] = 0
      }
    }
  }
}

function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 240, outlineAlpha = 255, minNeighbors = 2) {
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
        rgba[idx] = inkRgb[0]
        rgba[idx + 1] = inkRgb[1]
        rgba[idx + 2] = inkRgb[2]
        rgba[idx + 3] = outlineAlpha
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

function assertBinaryAlphaAndContent(specId, frames) {
  for (let fi = 0; fi < frames.length; fi += 1) {
    const fr = frames[fi]
    let lit = 0
    for (let i = 3; i < fr.length; i += 4) {
      const a = fr[i]
      if (a !== 0 && a !== 255) {
        throw new Error(`${specId} frame ${fi} violated binary alpha {0,255}: found alpha=${a}`)
      }
      if (a === 255) lit += 1
    }
    const minLit = fi < frames.length - 1 ? 24 : 12
    if (lit < minLit) {
      throw new Error(`${specId} frame ${fi} underfilled (${lit} < ${minLit} lit px)`)
    }
  }
}

function renderPixelfxModule(spec) {
  const {
    mod,
    opts,
    frameCount,
    fps,
    cols,
    startOffsetSec = 0,
    selOutInk = null,
    selOutMinNeighbors = 2,
    binaryBayer = true,
  } = spec
  const [w, h] = mod.meta.size
  const [ox, oy] = mod.meta.origin
  const bare = core.createFrame(w, h)
  const inst = core.createFx(mod, { x: ox, y: oy, ...opts })
  if (startOffsetSec > 0) inst.update(startOffsetSec)
  const rows = Math.ceil(frameCount / cols)
  const frames = []
  for (let i = 0; i < frameCount; i += 1) {
    if (i > 0) inst.update(1 / fps)
    core.clearFrame(bare)
    if (typeof inst.drawBack === 'function') inst.drawBack(bare)
    inst.draw(bare)
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0)
    if (binaryBayer) quantizeBinaryBayerAlpha(rgba, w, h)
    if (selOutInk) applyDarkSelOut(rgba, w, h, selOutInk, 240, 255, selOutMinNeighbors)
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, w, h, 2)
    frames.push(rgba)
  }
  assertBinaryAlphaAndContent(spec.id, frames)
  const sheetW = cols * w
  const sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let idx = 0; idx < frames.length; idx += 1) {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const fr = frames[idx]
    for (let y = 0; y < h; y += 1) {
      const srcOff = y * w * 4
      const dstOff = ((row * h + y) * sheetW + col * w) * 4
      sheetRgba.set(fr.subarray(srcOff, srcOff + w * 4), dstOff)
    }
  }
  return { w, h, cols, rows, sheetW, sheetH, frames, sheetRgba, pivot: [ox, oy] }
}

// =========================================================================
// 1) combat/gh-ngu-phong-slash: Wind-Vortex / Sword-Tornado Slash
//    Adapted from pixelfx nature/tornado.js + melee/spin-slash.js
//    Size [120, 104], origin [60, 88], startOffsetSec 0, 8F @ 16 FPS.
// =========================================================================
const nguPhongTornadoSlashMod = {
  meta: {
    name: 'Giang Ho Ngu Phong Wind-Vortex Sword Tornado',
    desc: 'Swirling jade-emerald & pearl-white wind-funnel tornado wrapped in spinning sword-qi crescents and bamboo leaves.',
    size: [120, 104],
    origin: [60, 88],
    duration: 0.5,
    loop: false,
    fps: 16,
    options: {
      palette: ['#0c1e20', '#164543', '#237a6e', '#3fb59c', '#7ce4c4', '#bdf7df', '#e4fcf2', '#f2fffa'],
      dust: ['#1b3430', '#2e5d52', '#529482', '#8fd1ba', '#d2f2e4'],
      leaves: ['#103622', '#266d42', '#58bc76', '#baf4be'],
      seed: 201,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const D = core.fit(o.dust, 5)
    const L = core.fit(o.leaves, 4)
    const DIM = [C[0], C[0], C[1], C[2], C[3], C[4], C[5], C[6]]
    const R = new core.Rng(o.seed)
    const SY = 0.28
    const FH = 72
    const ps = new core.Particles({ rng: R, ground: () => 4, sparks: [C[7], C[6], C[5], C[3]] })

    // 3 tiered spinning sword-qi rings spiraling up the funnel (melee/spin-slash.js)
    const rings = [
      { sw: meleeLib.swing({ cx: 0, cy: -20, R: 28, sy: 0.30, rot: -0.10, a0: 0.4, dir: -1, k: 0.15 }), W: 8.5, t0: 0.0 },
      { sw: meleeLib.swing({ cx: 0, cy: -42, R: 38, sy: 0.28, rot: 0.08, a0: -1.3, dir: -1, k: 0.14 }), W: 11.5, t0: 0.02 },
      { sw: meleeLib.swing({ cx: 0, cy: -62, R: 44, sy: 0.26, rot: -0.06, a0: 2.1, dir: -1, k: 0.12 }), W: 8.0, t0: 0.05 },
    ]
    const leaves = Array.from({ length: 12 }, (_, i) => ({
      u0: 0.08 + (i / 12) * 0.80,
      th0: (i / 12) * core.TAU + R.range(-0.2, 0.2),
      spin: R.range(7, 13),
      rBoost: R.range(1.12, 1.42),
      len: R.range(6.0, 8.2),
      wid: R.range(1.9, 2.7),
      flSpd: R.range(6, 11),
    }))
    let t = 0
    let flared = false

    const funnelGeo = (tt) => {
      const uT = core.clamp(tt / 0.5)
      const ph = uT * core.TAU * 2.4
      const grow = 0.78 + 0.26 * core.ease.outCubic(Math.min(1, uT / 0.32))
      const taper = uT < 0.56 ? 1 : core.clamp(1 - (uT - 0.56) / 0.48)
      return {
        FH: FH * grow,
        ph,
        uT,
        fade: uT < 0.62 ? 1 : core.clamp(1 - (uT - 0.62) / 0.40),
        bodyFade: uT < 0.54 ? 1 : core.clamp(1 - (uT - 0.54) / 0.36),
        ax: (u) => 5.5 * Math.sin(ph - 3.0 * u) * (0.2 + 0.8 * u) + 2.2 * Math.sin(2 * ph - 5.2 * u) * u,
        rad: (u) => (4.5 + 18 * Math.pow(u, 1.35) + 12 * Math.pow(core.smooth(0.72, 1, u), 2)) * (0.45 + 0.55 * taper),
      }
    }

    const drawFunnelBody = (p, g) => {
      if (g.bodyFade <= 0.12) return
      const rot = g.ph * 1.4
      const minY = -Math.ceil(g.FH) + 1
      const maxY = g.uT > 0.60 ? -Math.round((g.uT - 0.60) * 42) : 0
      for (let y = minY; y <= maxY; y += 1) {
        const u = -y / Math.max(1, g.FH)
        const cx = g.ax(u)
        const r = g.rad(u)
        const rowFade = Math.min(1, u * 6 + 0.36) * (1 - core.smooth(0.88, 1.02, u)) * g.bodyFade
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x += 1) {
          const c = (x + 0.5 - cx) / Math.max(0.8, r)
          if (Math.abs(c) > 1) continue
          const n = core.tileNoise(((Math.acos(core.clamp(c, -1, 1)) + rot) * 5) / core.TAU, y * 0.32, 5, 0, o.seed)
          if (g.bodyFade < 0.75 && n < (0.75 - g.bodyFade) * 0.9) continue
          const v = -c * 0.52 + 0.24 + n * 0.58
          let col = v > 0.58 ? C[6] : v > 0.26 ? C[5] : v > -0.06 ? C[4] : v > -0.36 ? C[3] : C[2]
          if (u < 0.24) col = core.mix(col, D[v > 0.25 ? 4 : v > -0.15 ? 3 : 2], 0.55 * (1 - u / 0.24))
          p.blend(x, y, col, (0.42 + 0.48 * Math.sqrt(Math.max(0, 1 - c * c))) * rowFade)
        }
      }
    }

    const drawWindBands = (p, g, back) => {
      for (let j = 0; j < 36; j += 1) {
        const Rg = core.rng(o.seed + 13, j)
        const u = (j + Rg.range(0.1, 0.9)) / 36
        if (u > 0.97) continue
        const cx = g.ax(u)
        const r = g.rad(u) * Rg.range(1.04, 1.18)
        const y0 = -u * g.FH
        const K = Rg.int(2, 4)
        const span = Rg.range(0.85, 2.2)
        const head = Rg.range(0, core.TAU) + g.ph * (K * 0.55)
        const lvl = Rg.next()
        for (let s = 0; s <= span; s += 0.55 / Math.max(2, r)) {
          const th = head - s
          const sn = Math.sin(th)
          if (sn > 0 === back) continue
          const k = s / span
          const x = cx + r * Math.cos(th)
          const y = y0 + r * SY * sn
          const lit = Math.cos(th) < 0.25
          let ci = lvl < 0.16 ? 2 : k < 0.20 && lvl > 0.45 ? 7 : k < 0.50 ? (lit ? 6 : 5) : lit ? 5 : 4
          if (back) ci = Math.max(1, ci - 2)
          const a = (k < 0.55 ? 1 : 2 * (1 - k)) * g.fade
          p.dot(x, y, C[ci], a)
        }
      }
    }

    const drawSwordRing = (p, g, ringDef, half) => {
      const lt = t - ringDef.t0
      if (lt < 0) return
      const sw = ringDef.sw
      const ramp = half < 0 ? DIM : C
      const SW = 0.20
      const turn = 1 - Math.pow(1 - core.clamp(lt / SW), 1.55)
      const U = core.TAU * Math.max(0.28, turn)
      const cxOff = g.ax(core.clamp(-sw.cy / FH, 0, 1))
      const shiftedSw = { ...sw, cx: sw.cx + cxOff * 0.7 }
      if (lt < SW + 0.12) {
        meleeLib.smear(
          p,
          shiftedSw,
          Math.max(0, U - 4.4),
          U,
          ringDef.W * (0.75 + 0.35 * (1 - g.uT * 0.45)),
          (u, r, out) => {
            const lead = U - u
            const w = ringDef.W * Math.pow(core.clamp(lead / 0.85), 0.45) * (0.45 + 0.55 * Math.exp(-lead / 2.2))
            if (w < 0.5) return
            const q = (shiftedSw.R - r) / w
            if (q < 0 || q > 1) return
            const ci = q < 0.24 ? 0 : Math.round(q * 6.5 + g.uT * 2.2)
            out.c = ramp[7 - core.clamp(ci, 0, 7)]
            out.a = core.clamp((0.55 + 0.45 * Math.min(1, lead / 0.6)) * g.fade)
          },
          half,
        )
      }
      if (lt >= SW * 0.65) {
        const k = core.clamp(1 - (lt - SW * 0.65) / 0.32) * g.fade
        if (k > 0.08) {
          meleeLib.trace(
            p,
            shiftedSw,
            shiftedSw.R - 0.5,
            0,
            core.TAU,
            ramp[5],
            (u) => core.clamp(k * 1.4 - core.rand(Math.floor(u * 26), 5) * 0.7) * 0.95,
            half,
          )
        }
      }
    }

    const drawSkirtAndLeaves = (p, g, back) => {
      const cx0 = g.ax(0)
      // Swirling wind-dust base skirt grounding the funnel foot at y = 0 (origin y = 88)
      for (let j = 0; j < 10; j += 1) {
        const Rg = core.rng(o.seed + 31, j)
        const rr = Rg.range(8, 26) * (0.78 + 0.36 * core.ease.outCubic(g.uT))
        const th0 = Rg.range(0, core.TAU) + g.ph * 1.5
        const span = Rg.range(0.75, 1.45)
        for (let s = 0; s < span; s += 0.6 / Math.max(4, rr)) {
          const th = th0 - s
          const sn = Math.sin(th)
          if (sn > 0 === back) continue
          const k = 1 - s / span
          p.dot(cx0 + rr * Math.cos(th), 1.0 + rr * 0.22 * sn, D[k > 0.55 ? 4 : k > 0.25 ? 3 : 2], k * g.fade)
        }
      }
      // Bamboo wind leaves spiraling upward around the tornado
      for (const lf of leaves) {
        const u = core.clamp(lf.u0 + g.uT * 0.34, 0.05, 0.98)
        const th = lf.th0 + g.ph * 1.15
        const sn = Math.sin(th)
        if (sn > 0 === back) continue
        const rr = g.rad(u) * lf.rBoost + 4
        const lx = g.ax(u) + Math.cos(th) * rr
        const ly = -u * g.FH + sn * rr * SY
        natureLib.drawLeaf(p, lx, ly, lf.len, lf.wid, th + g.uT * lf.spin, g.uT * lf.flSpd, L, g.fade)
      }
    }

    return {
      update(dt) {
        t += dt
        if (!flared && t >= 0.12) {
          flared = true
          for (let i = 0; i < 16; i += 1) {
            const a = (i / 16) * core.TAU + R.range(-0.2, 0.2)
            const sp = R.range(75, 165)
            ps.spawn(core.P.SPARK, Math.cos(a) * 16, -34 + Math.sin(a) * 18, Math.cos(a) * sp, Math.sin(a) * sp - 24, R.range(0.18, 0.34))
          }
        }
        ps.update(dt)
      },
      drawBack(p) {
        const g = funnelGeo(t)
        if (g.fade <= 0.05) return
        drawSkirtAndLeaves(p, g, true)
        drawWindBands(p, g, true)
        for (const rg of rings) drawSwordRing(p, g, rg, -1)
        drawFunnelBody(p, g)
      },
      draw(p) {
        const g = funnelGeo(t)
        if (g.fade <= 0.05) return
        drawWindBands(p, g, false)
        for (const rg of rings) drawSwordRing(p, g, rg, 1)
        drawSkirtAndLeaves(p, g, false)
        // Bright sword-qi cross glint on tornado midsection during peak frames
        if (g.uT >= 0.12 && g.uT <= 0.62) {
          const gp = 1 - Math.abs((g.uT - 0.34) / 0.28)
          const gx = g.ax(0.58) + 18 * Math.cos(g.ph)
          const gy = -42 + 6 * Math.sin(g.ph)
          core.sparkle(p, gx, gy, 8.5 * gp, C[7], C[5], 0.55 * gp)
        }
        ps.draw(p)
      },
    }
  },
}

// =========================================================================
// 2) combat/gh-huyen-am-wave: Glowing Pixel Musical Note (eighth-note) +
//    Twisting Song-Ming Jade-Indigo & Pearl-Gold Arcane Missile Ribbon
//    Adapted from pixelfx arcane/arcane-missiles.js (84x48, loop=true).
// =========================================================================
const huyenAmMusicalNoteMod = {
  meta: {
    name: 'Giang Ho Huyen Am Arcane Musical Note',
    desc: 'Crisp glowing pixel eighth-note leading a twisting Song-Ming jade-indigo, azure-violet, and pearl-gold arcane missile ribbon.',
    size: [84, 48],
    origin: [42, 24],
    duration: 0.5,
    loop: true,
    fps: 16,
    options: {
      arcane: ['#101836', '#243a78', '#4468b8', '#6e8ef0', '#96c8ff', '#d4ecff', '#f0faff'],
      gold: ['#684812', '#b88628', '#e8c25c', '#f5e8b0'],
      seed: 251,
    },
  },
  create(o) {
    const A = core.fit(o.arcane, 7)
    const G = core.fit(o.gold, 4)
    // Bold, unmistakable 22x26 pixel eighth-note (musical note) silhouette facing +X
    const NOTE_SPRITE = [
      '..........kkkk........',
      '.........kGGGGk.......',
      '.........kWWGGGk......',
      '.........kWWGGGGk.....',
      '.........kWWkGGGGk....',
      '.........kWWk.GGGGk...',
      '.........kWWk..GGGGk..',
      '.........kWWk...kGGGk.',
      '.........kWWk....kGGGk',
      '.........kWWk.....kGGk',
      '.........kWWk.....kGk.',
      '.........kWWk......k..',
      '.........kWWk.........',
      '.........kWWk.........',
      '.........kWWk.........',
      '....kkkkkkWWk.........',
      '..kkCCCCWWWWk.........',
      '.kCCCWWWWWWWk.........',
      'kCCCWWWWWWWWk.........',
      'kCCWWWWWWWWk..........',
      'kCCCWWWWWWk...........',
      '.kCCCWWWWk............',
      '..kkCCCCk.............',
      '....kkkk..............',
    ]
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const ph = (t / 0.5) % 1
        const bobY = Math.sin(ph * core.TAU) * 1.6

        // Twisting arcane missile ribbon trailing smoothly behind the note head (x=-38..+14)
        for (let x = -38; x <= 14; x += 0.5) {
          const nx = (x + 38) / 52 // 0=tail tip, 1=note junction
          const spineY = Math.sin(x * 0.16 - ph * core.TAU * 2) * (3.0 * (1 - nx * 0.45)) + (4 + bobY) * nx
          const w = (0.7 + 3.6 * Math.pow(nx, 0.85)) * (0.86 + 0.16 * Math.cos(x * 0.35 - ph * core.TAU))
          const aBase = Math.min(1, nx / 0.18)
          for (let q = -w; q <= w; q += 0.5) {
            const v = Math.abs(q) / Math.max(0.5, w)
            const col = v < 0.34 ? (nx > 0.5 ? A[6] : A[5]) : v < 0.68 ? (nx > 0.38 ? A[4] : A[3]) : A[2]
            p.dot(x, spineY + q, col, aBase * (v < 0.72 ? 1 : 0.72))
          }
          // Twin counter-twisting pearl-gold & luminous azure energy strands (arcane-missiles.js)
          for (const [sOff, isGold] of [[0, true], [Math.PI, false]]) {
            const stPh = nx * 9.5 - ph * core.TAU * 2 + sOff
            if (Math.cos(stPh) > -0.25) {
              const sy = spineY + Math.sin(stPh) * (w + 2.4)
              const col = isGold ? (Math.cos(stPh) > 0.45 ? G[3] : G[2]) : Math.cos(stPh) > 0.45 ? A[6] : A[4]
              p.dot(x, sy, col, aBase)
            }
          }
        }

        // Crisp glowing pixel eighth-note (bold readable musical note silhouette leading the arc!)
        const nx0 = 15
        const ny0 = Math.round(-12 + bobY)
        p.sprite(
          NOTE_SPRITE,
          { k: A[0], C: A[4], W: A[6], G: G[2] },
          nx0,
          ny0,
        )
        // Bright pearl-gold sparkle glint on upper-left crest of flag & lower notehead
        core.sparkle(p, nx0 + 13, ny0 + 3, 4.2 + 1.2 * Math.sin(ph * core.TAU), G[3], A[5], 0.5)
        p.dot(nx0 + 5, ny0 + 18, G[3], 1)
        p.dot(nx0 + 6, ny0 + 18, A[6], 1)

        // Orbiting tiny musical motes trailing along the arcane wake
        for (let i = 0; i < 6; i += 1) {
          const mp = (ph + i / 6) % 1
          const mx = 12 - mp * 48
          const my = Math.sin(mp * core.TAU * 2 + i * 1.7) * (7.5 + mp * 4.5) + bobY * (1 - mp)
          p.dot(mx, my, i % 2 === 0 ? G[3] : A[6], 1 - mp * 0.72)
          p.dot(mx - 1, my, i % 2 === 0 ? G[2] : A[4], (1 - mp * 0.72) * 0.85)
        }
      },
    }
  },
}

// =========================================================================
// 3) combat/gh-that-luat-crescent: Piercing Harmonic Jade-Gold Sonic Ray
//    Adapted from pixelfx arcane/arcane-beam.js + crescent harmonic shock
//    Size [96, 52], origin [48, 26], 8F @ 16 FPS, loop=true.
// =========================================================================
const thatLuatSonicRayMod = {
  meta: {
    name: 'Giang Ho That Luat Piercing Sonic Ray',
    desc: 'Sleek piercing harmonic jade-gold sonic beam ray with twisting energy strands and a razor crescent shock nose.',
    size: [96, 52],
    origin: [48, 26],
    duration: 0.5,
    loop: true,
    fps: 16,
    options: {
      jade: ['#0b1c24', '#164a56', '#248c94', '#46cfc8', '#9cf4ec', '#e2fcfb'],
      gold: ['#684810', '#be8a24', '#f0ca5c', '#f5f0ce'],
      seed: 261,
    },
  },
  create(o) {
    const J = core.fit(o.jade, 6)
    const G = core.fit(o.gold, 4)
    const LV = [G[3], J[5], G[2], J[4], J[3], J[2]]
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const ph = (t / 0.5) % 1
        // 1) Piercing banded sonic beam body from x=-42 to x=+34 (arcane/arcane-beam.js)
        const X0 = -42
        const X1 = 34
        const L = X1 - X0
        for (let d = 0; d <= L; d += 0.5) {
          const x = X0 + d
          const u = d / L // 0=tail, 1=head
          const taper = Math.min(1, u / 0.25) * (0.72 + 0.35 * u)
          const w = 5.4 * taper * (1 + 0.12 * Math.sin(d * 0.32 - ph * core.TAU * 2))
          const pulse = core.fract(d * 0.032 - ph * 2) < 0.14 ? 1 : 0
          for (let q0 = -w * 1.25; q0 <= w * 1.25; q0 += 0.5) {
            const q = Math.abs(q0) / Math.max(0.5, w)
            let lv = q < 0.22 ? 0 : q < 0.42 ? 1 : q < 0.62 ? 2 : q < 0.84 ? 3 : q < 1.0 ? 4 : 5
            lv = Math.max(0, lv - pulse)
            if (lv === 5 && arcaneLib.bayer(x, q0) > (1.25 - q) / 0.25) continue
            p.px(x, q0, LV[lv])
          }
          // 3 twisting harmonic strands around the piercing ray (arcane/arcane-beam.js)
          for (let s = 0; s < 3; s += 1) {
            const ang = d * 0.19 - ph * core.TAU * 2 + (s * core.TAU) / 3
            if (Math.cos(ang) > -0.15) {
              const off = Math.sin(ang) * (w * 1.15 + 1.2)
              p.dot(x, off, s === 0 ? G[3] : Math.cos(ang) > 0.5 ? J[5] : J[4], taper)
            }
          }
        }

        // 2) Razor forward-swept harmonic crescent shock-head at x=+16..+43
        const shimmer = Math.sin(ph * core.TAU) * 0.9
        p.shade(4, -22, 45, 22, (x, y, out) => {
          const ay = Math.abs(y)
          if (ay > 21) return
          const outerX = 41 - (y * y) * 0.072 + shimmer
          const innerX = 29 - (y * y) * 0.052 + Math.sin(y * 0.42 - ph * core.TAU) * 0.8
          if (x <= outerX && x >= innerX) {
            const thick = Math.max(0.5, outerX - innerX)
            const q = (outerX - x) / thick
            out.c = q < 0.24 ? G[3] : q < 0.50 ? G[2] : q < 0.76 ? J[4] : J[2]
            out.a = core.clamp(1 - Math.pow(ay / 21.5, 2.6))
          }
        })

        // 3) Leading sonic spearhead flare & trailing spark streaks
        core.sparkle(p, 37 + shimmer * 0.5, 0, 5.5 + 1.2 * Math.sin(ph * core.TAU * 2), G[3], J[4], 0.5)
        for (let i = 0; i < 6; i += 1) {
          const sp = (ph + i / 6) % 1
          const sx = 24 - sp * 62
          const sy = (i % 2 === 0 ? 1 : -1) * (6.5 + sp * 9.0 + Math.sin(sp * core.TAU + i) * 2.0)
          p.line(sx, sy, sx - 5, sy, i % 2 === 0 ? G[2] : J[4], 1 - sp * 0.78)
        }
      },
    }
  },
}

// =========================================================================
// 4) combat/gh-bao-vu-orb: Spinning Gilded-Brass & Pear-Blossom Silver
//    Mechanical Needle-Orb (Diablo II Frozen Orb)
//    Adapted from pixelfx arcane/arcane-orb.js (72x72, origin [36, 36], loop=true).
// =========================================================================
const baoVuMechanicalOrbMod = {
  meta: {
    name: 'Giang Ho Bao Vu Mechanical Needle-Orb',
    desc: 'Spinning Tang-Sect gilded-brass and pear-blossom silver mechanical needle-orb with glowing jade core and orbiting silver rings.',
    size: [72, 72],
    origin: [36, 36],
    duration: 0.5,
    loop: true,
    fps: 16,
    options: {
      jade: ['#0c201a', '#1a4c3e', '#2f8a6e', '#62d49a', '#b6f8ce', '#eefef4'],
      brass: ['#3a2610', '#7c541e', '#c48e36', '#edd076', '#f4ecc4'],
      silver: ['#484468', '#8a86b8', '#cfc8f2', '#f0eeff'],
      seed: 243,
    },
  },
  create(o) {
    const J = core.fit(o.jade, 6)
    const B = core.fit(o.brass, 5)
    const S = core.fit(o.silver, 4)
    const RAD = 14.5
    const ORBIT_RINGS = [
      { r: 25.5, sy: 0.30, rot: 0.42, beads: 3, turn: 1 },
      { r: 23.0, sy: 0.34, rot: -0.62, beads: 3, turn: -1 },
    ]
    let t = 0

    const drawOrbitRing = (p, ph, ringDef, near) => {
      const rot = ringDef.rot + 0.08 * Math.sin(ph * core.TAU)
      const cr = Math.cos(rot)
      const sr = Math.sin(rot)
      const steps = 72
      const pos = (g) => {
        const lx = Math.cos(g) * ringDef.r
        const ly = Math.sin(g) * ringDef.r * ringDef.sy
        return [lx * cr - ly * sr, lx * sr + ly * cr]
      }
      for (let j = 0; j < steps; j += 1) {
        const g = (j / steps) * core.TAU
        const z = Math.sin(g)
        if (z > 0 !== near) continue
        const [x, y] = pos(g)
        p.dot(x, y, near ? S[2] : S[1], near ? 0.85 : 0.55)
      }
      for (let b = 0; b < ringDef.beads; b += 1) {
        const g = ph * core.TAU * ringDef.turn + (b * core.TAU) / ringDef.beads
        for (let k = 0; k < 6; k += 1) {
          const gg = g - Math.sign(ringDef.turn) * k * 0.09
          if (Math.sin(gg) > 0 !== near) continue
          const [x, y] = pos(gg)
          p.dot(x, y, k === 0 ? S[3] : k < 3 ? J[4] : S[2], k < 4 ? 1 : 1 - (k - 3) / 3)
        }
      }
    }

    const drawNeedleSpokes = (p, ph) => {
      // 6 spinning razor silver pear-blossom needle tips protruding from the mechanical orb housing
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * core.TAU + ph * core.TAU
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const r0 = RAD - 1
        const r1 = RAD + 12.5
        p.line(ca * r0, sa * r0, ca * r1, sa * r1, S[3], 1)
        p.line(ca * r0 - sa, sa * r0 + ca, ca * (r1 - 3.5) - sa * 0.4, sa * (r1 - 3.5) + ca * 0.4, S[2], 0.95)
        p.line(ca * r0 + sa, sa * r0 - ca, ca * (r1 - 4.5) + sa * 0.4, sa * (r1 - 4.5) - ca * 0.4, J[4], 0.85)
        p.dot(ca * (r1 + 1), sa * (r1 + 1), J[5], 1)
      }
    }

    return {
      update(dt) {
        t += dt
      },
      drawBack(p) {
        const ph = (t / 0.5) % 1
        for (const rg of ORBIT_RINGS) drawOrbitRing(p, ph, rg, false)
      },
      draw(p) {
        const ph = (t / 0.5) % 1
        drawNeedleSpokes(p, ph)

        // Core mechanical sphere: dark-jade glass housing + gilded-brass equatorial & meridian bands
        p.shade(-18, -18, 18, 18, (x, y, out) => {
          const d = Math.hypot(x, y)
          if (d > RAD + 0.6) return
          const nd = d / RAD
          if (nd > 0.84) {
            // Faceted gilded-brass mechanical outer rim (lit top-left, shadowed bottom-right)
            const lit = (-x - y) / Math.max(1, d)
            out.c = lit > 0.45 ? B[4] : lit > -0.1 ? B[3] : lit > -0.6 ? B[2] : B[1]
            out.a = 1
            return
          }
          // Rotating brass mechanical cross-ribs across the casing
          const rotA = Math.atan2(y, x) - ph * core.TAU
          const onRib = Math.abs(Math.sin(rotA * 2)) < 0.14 && nd > 0.44
          if (onRib) {
            out.c = -x - y > 0 ? B[3] : B[2]
            out.a = 0.96
            return
          }
          out.c = nd > 0.62 ? J[1] : J[2]
          out.a = 0.95
        })

        // Swirling jade-emerald inner energy arms (arcane/arcane-orb.js)
        for (const [s0, main] of [[0, 1], [Math.PI, 1], [Math.PI / 2, 0], [(3 * Math.PI) / 2, 0]]) {
          for (let u = 0.08; u <= 0.82; u += 0.02) {
            const a = ph * core.TAU + s0 + u * 3.6
            const rr = u * RAD * 0.84
            const x = Math.cos(a) * rr
            const y = Math.sin(a) * rr
            p.dot(x, y, main ? (u < 0.35 ? J[5] : J[4]) : J[3], main ? 1 : 0.8)
          }
        }

        // Pulsing pear-blossom emerald heart & gilded specular spot
        const pulse = 0.88 + 0.14 * Math.sin(ph * core.TAU * 2)
        p.circle(0, 0, 4.4 * pulse, J[3], 1)
        p.circle(0, 0, 3.0 * pulse, J[4], 1)
        p.circle(0, 0, 1.7 * pulse, J[5], 1)
        p.circle(-RAD * 0.44, -RAD * 0.46, 1.5, B[4], 1)

        for (const rg of ORBIT_RINGS) drawOrbitRing(p, ph, rg, true)
        core.sparkle(p, -RAD * 0.44, -RAD * 0.46, 2.2 + Math.max(0, Math.sin(ph * core.TAU)) * 2.0, B[4], J[4], 0.45)
      },
    }
  },
}

// =========================================================================
// 5) combat/gh-bich-hai-wave-crash: Directional Crashing Jade-Teal Ocean Wave
//    Adapted & elevated from pixelfx water/wave-crash.js
//    Size [160, 104], symmetric origin [80, 86], fade = 1 on f0, 8F @ 16 FPS.
// =========================================================================
const bichHaiWaveCrashMod = {
  meta: {
    name: 'Giang Ho Bich Hai Crashing Jade Ocean Wave',
    desc: 'Towering curling Song-Ming jade-teal ocean wave with backlit face, foaming white barrel crest, vertical spray curtains, and crashing surf.',
    size: [160, 104],
    origin: [80, 86],
    duration: 0.5,
    loop: false,
    fps: 16,
    options: {
      palette: ['#092028', '#0f4450', '#187580', '#2bb0b2', '#64ddd6', '#b8f5f0', '#dffbfa', '#f2fffe'],
      seed: 277,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const S = o.seed
    const SY = 0.22
    const EDGE = 74
    const CRASH = 0.165 // Lip slams into target cleanly on f2-f3!
    const ps = new core.Particles({ rng: R, ground: () => 4, sparks: [C[7], C[6], C[5], C[4]] })
    const rings = new waterLib.Ripples({ sy: SY })
    const puffs = []
    const drops = new waterLib.Drops({
      sy: SY,
      g: 760,
      drag: 0.28,
      onLand: (d) => {
        rings.add(d.x, d.z, 1.0, 4 + d.s * 2.2, 0.22, { n: 1, k: 0.9, hot: 0.04 })
      },
    })

    const crestX = (tt) =>
      tt < CRASH
        ? -26 + 34 * core.ease.inOutSine(core.clamp(tt / CRASH))
        : 8 + 38 * core.ease.outCubic(core.clamp((tt - CRASH) / 0.34))
    const crestH = (tt) =>
      tt < CRASH
        ? 30 + 18 * core.ease.outCubic(core.clamp(tt / CRASH))
        : 46 * (1 - core.ease.outCubic(core.clamp((tt - CRASH) / 0.24))) + 9 * (1 - core.smooth(CRASH, 0.50, tt))
    const faceW = (tt) => (tt < CRASH ? 18 - 8 * core.smooth(0, CRASH, tt) : 10 + 14 * core.smooth(CRASH, 0.40, tt))
    const lipK = (tt) => core.clamp(0.32 + (tt / CRASH) * 0.68)

    const heightAt = (x, tt) => {
      const xc = crestX(tt)
      const A = crestH(tt)
      const dx = x - xc
      return A * Math.exp(-((dx / (dx < 0 ? 28 : faceW(tt))) ** 2))
    }
    const lipAt = (s, tt) => {
      const k = lipK(tt)
      const xc = crestX(tt)
      const A = crestH(tt)
      return [
        xc + 2 + s * 32 * Math.pow(k, 0.78),
        -A - 5 * s * (1 - s) * (1 + 3.2 * k) + s * s * A * core.ease.inQuad(k) * 0.96,
        (11 - 7.5 * s) * (0.55 + 0.45 * k),
      ]
    }
    const addPuff = (x, y, vx, vy, r0, r1, life) => puffs.push({ x, y, vx, vy, r0, r1, life, max: life })

    // Pre-seed crest spray on f0 so the towering wave starts roaring immediately!
    for (let i = 0; i < 12; i += 1) {
      drops.add({
        x: -18 + R.range(-8, 12),
        z: R.range(-4, 4),
        h: R.range(24, 42),
        vx: R.range(25, 85),
        vz: R.range(-12, 12),
        vh: R.range(30, 120),
        s: i % 3 === 0 ? 3 : 2,
      })
    }

    let t = 0
    let crashed = false

    const drawBody = (p, fade) => {
      const xc = crestX(t)
      const A = crestH(t)
      for (let X = -EDGE; X < EDGE; X += 1) {
        const x = X + 0.5
        const h = heightAt(x, t)
        const edge = 1 - core.smooth(EDGE - 18, EDGE, Math.abs(x))
        if (h < 0.8 || edge <= 0) continue
        const face = x > xc
        const near = Math.exp(-(((x - xc) / 10) ** 2))
        const a = fade * edge * 1.4
        for (let Y = Math.floor(-h); Y < 0; Y += 1) {
          const y = Y + 0.5
          const u = (y + h) / Math.max(1, h)
          const depth = y + h
          let col
          if (depth < 1.3) col = near > 0.42 && A > 12 && core.noise(x * 0.55 + t * 14, S) > -0.45 ? C[7] : face ? C[5] : C[6]
          else if (depth < 3.0 && near > 0.3 && A > 12) col = core.noise2(x * 0.45, y * 0.45 + t * 9, S + 1) > -0.15 ? C[7] : C[6]
          else {
            const win = near * (1 - u) * 1.7
            const up = core.noise2((x * 0.85 - y * 0.35) * 0.75, y * 0.14 + t * 7, S + 2)
            const wind = core.noise2(x * 0.20 - t * 4, y * 0.85, S + 3)
            const fi = up > 0.50 && u < 0.85 ? 6 : win > 0.78 ? 5 : win > 0.44 || up > 0.28 ? 4 : win > 0.18 || up > 0.04 ? 3 : u < 0.6 ? 2 : 1
            const bi = u < 0.16 ? 4 : wind > 0.50 ? 4 : wind > 0.22 || u < 0.34 ? 3 : u < 0.72 ? 2 : 1
            col = C[Math.round(bi + (fi - bi) * core.smooth(xc - 6, xc + 6, x))]
          }
          p.dot(X, Y, col, a)
        }
      }
    }

    const drawCurl = (p, fade) => {
      if (t >= CRASH + 0.03) return
      const cells = new Map()
      for (let s = 0; s <= 1; s += 0.012) {
        const [x, y, w] = lipAt(s, t)
        const [x2, y2] = lipAt(Math.min(1, s + 0.012), t)
        const tx = x2 - x
        const ty = y2 - y
        const l = Math.hypot(tx, ty) || 1
        const nx = ty / l
        const ny = -tx / l
        for (let q = 0; q <= 1; q += 0.5 / Math.max(1, w)) {
          const px = x + nx * (q - 0.5) * w
          const py = y + ny * (q - 0.5) * w
          const key = Math.floor(py) * 1024 + Math.floor(px)
          const c = q < 0.20 ? C[7] : q < 0.38 ? (s > 0.75 ? C[7] : C[6]) : q < 0.58 ? C[5] : q < 0.78 ? C[4] : C[3]
          const cur = cells.get(key)
          if (!cur || q < cur.q) cells.set(key, { x: px, y: py, c, q })
        }
      }
      for (const c of cells.values()) p.dot(c.x, c.y, c.c, fade)
      const [tipX, tipY] = lipAt(1, t)
      core.sparkle(p, tipX, tipY, 5.5, C[7], C[5], 0.55)
    }

    const drawSeaBase = (p, fade) => {
      const xc = crestX(t)
      const xMin = Math.max(-EDGE, Math.floor(xc - 36))
      const xMax = Math.min(EDGE, Math.ceil(xc + 44))
      for (let X = xMin; X < xMax; X += 1) {
        const x = X + 0.5
        const uFoot = (x - xMin) / Math.max(1, xMax - xMin)
        const env = Math.sin(Math.PI * core.clamp(uFoot))
        const a = fade * env
        if (a <= 0.14) continue
        const g = core.noise(x * 0.28 - t * 6, S + 4)
        p.dot(X, 0, g > 0.35 ? C[7] : C[5], a)
        if (env > 0.35) p.dot(X, 1, C[3], a * 0.9)
        if (env > 0.62) p.dot(X, 2, C[1], a * 0.8)
      }
    }

    return {
      update(dt) {
        t += dt
        if (!crashed && t >= CRASH) {
          crashed = true
          const [X0] = lipAt(1, CRASH - 1e-3)
          // Crashing ocean droplets + towering vertical spray curtain + foam billows!
          for (let i = 0; i < 36; i += 1) {
            const a = R.range(-0.85, 0.55) * Math.PI
            const v = R.range(45, 165)
            drops.add({
              x: X0 + R.range(-8, 8),
              z: R.range(-6, 6),
              h: R.range(3, 12),
              vx: Math.cos(a) * v * 0.85 + 28,
              vz: Math.sin(a) * v * 0.45,
              vh: R.range(160, 340),
              s: i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 1,
            })
          }
          // Vertical spray curtain shooting up at impact point
          for (let i = 0; i < 16; i += 1) {
            drops.add({
              x: X0 + R.range(-5, 6),
              z: R.range(-3, 3),
              h: R.range(4, 14),
              vx: R.range(-18, 34),
              vz: R.range(-8, 8),
              vh: R.range(240, 360),
              s: i % 2 === 0 ? 2 : 1,
            })
          }
          for (let i = 0; i < 24; i += 1) {
            addPuff(
              X0 + R.range(-14, 12),
              -R.range(2, 16),
              R.range(-25, 135),
              -R.range(35, 155),
              R.range(2.0, 3.6),
              R.range(4.2, 7.2),
              R.range(0.24, 0.38),
            )
          }
          for (let i = 0; i < 20; i += 1) {
            const a = R.range(-Math.PI * 0.92, -Math.PI * 0.08)
            const v = R.range(55, 175)
            ps.spawn(core.P.FLAKE, X0 + R.range(-8, 8), -R.range(4, 18), Math.cos(a) * v + 32, Math.sin(a) * v, R.range(0.24, 0.42), i % 2 === 0 ? C[7] : C[6], R.range(0.9, 1.8))
          }
          rings.add(X0, 0, 8, 44, 0.34, { n: 2, gap: 4, k: 1.1, hot: 0.08 })
        }
        if (crashed && t < 0.42) {
          addPuff(crestX(t) + R.range(-6, 14), -R.range(2, 8), R.range(25, 75), -R.range(25, 75), 1.8, 4.4, 0.24)
        }
        for (let i = puffs.length - 1; i >= 0; i -= 1) {
          const f = puffs[i]
          f.life -= dt
          if (f.life <= 0) {
            puffs.splice(i, 1)
            continue
          }
          f.vx -= f.vx * 2.8 * dt
          f.vy += (210 - f.vy * 2.4) * dt
          f.x += f.vx * dt
          f.y = Math.min(f.y + f.vy * dt, -1)
        }
        drops.update(dt)
        rings.update(dt)
        ps.update(dt)
      },
      drawBack(p) {
        // Strictly fade = 1 on f0! Dissolves cleanly only near the end (t > 0.34).
        const fade = t <= 0.34 ? 1 : core.clamp(1 - (t - 0.34) / 0.18)
        drawSeaBase(p, fade)
        rings.draw(p, C, -1)
        drops.draw(p, C, 'back')
      },
      draw(p) {
        const fade = t <= 0.34 ? 1 : core.clamp(1 - (t - 0.34) / 0.18)
        drawBody(p, fade)
        drawCurl(p, fade)
        rings.draw(p, C, 1)
        if (crashed) {
          const k = core.clamp(1 - (t - CRASH) / 0.36)
          const x1 = Math.min(EDGE - 4, crestX(t) + 18)
          for (let X = -28; X < x1; X += 1) {
            const n = 1 - Math.abs(core.noise2(X * 0.32, t * 2.4, S + 7)) * 3.8
            if (n > 0.85 - k * 0.9) p.dot(X, 0, n > 1.2 - k ? C[7] : C[6], fade)
            if (n > 1.15 - k * 0.8) p.dot(X, 1, C[5], fade)
          }
        }
        for (const f of puffs) {
          const g = 1 - f.life / f.max
          const rad = (f.r0 + (f.r1 - f.r0) * core.ease.outCubic(g)) * (1 - core.smooth(0.62, 1, g))
          if (rad > 0.8) waterLib.billow(p, f.x, f.y, rad, C, fade)
        }
        drops.draw(p, C, 'front')
        const crashF = (t - CRASH) / 0.08
        if (crashF >= 0 && crashF < 1) {
          const [X0] = lipAt(1, CRASH - 1e-3)
          p.circle(X0, -4, 9.5 * (1 - crashF * 0.35), C[7], 1)
          p.ellipse(X0, 0, 16, 3.2, (d) => (d < 0.6 ? C[7] : C[6]))
        }
        ps.draw(p)
      },
    }
  },
}

function buildContactSheet(pythonBin, title, renderedList, outPath) {
  const py = [
    'import json, os, sys',
    'from PIL import Image, ImageDraw',
    'data = json.load(open(sys.argv[1], "r", encoding="utf-8"))',
    'title = sys.argv[2]',
    'out_path = sys.argv[3]',
    'PAD, GAP, ROW_HDR = 14, 6, 22',
    'max_cw = 168',
    'w = PAD * 2 + 8 * max_cw + 7 * GAP',
    'def cell_h_for(item): return 72 if item["h"] <= 56 else (96 if item["h"] <= 80 else 116)',
    'row_heights = [ROW_HDR + cell_h_for(item) * 2 for item in data]',
    'h = PAD * 2 + 28 + sum(row_heights) + GAP * len(data)',
    'cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))',
    'draw = ImageDraw.Draw(cs)',
    'draw.text((PAD, 8), title, fill=(242, 224, 178, 255))',
    'cy = PAD + 26',
    'for item in data:',
    '  ch = cell_h_for(item)',
    '  cw = min(max_cw, round(ch * item["w"] / max(1, item["h"])))',
    '  tag = "LOOP" if item["loop"] else "1-SHOT"',
    '  draw.text((PAD, cy), f"{item[\'id\']} ({item[\'w\']}x{item[\'h\']}, {item[\'n\']}F @16FPS {tag}, {item[\'bytes\']} B)", fill=(145, 228, 250, 255))',
    '  cy += ROW_HDR',
    '  for fi in range(item["n"]):',
    '    x0 = PAD + fi * (max_cw + GAP)',
    '    fr = Image.open(item["framePaths"][fi]).convert("RGBA").resize((cw, ch), Image.Resampling.NEAREST)',
    '    ox = (max_cw - cw) // 2',
    '    top = Image.new("RGBA", (max_cw, ch), (206, 198, 180, 255))',
    '    top.alpha_composite(fr, (ox, 0))',
    '    bot = Image.new("RGBA", (max_cw, ch), (22, 26, 36, 255))',
    '    bot.alpha_composite(fr, (ox, 0))',
    '    cs.paste(top, (x0, cy))',
    '    cs.paste(bot, (x0, cy + ch))',
    '    draw.rectangle([x0 - 1, cy - 1, x0 + max_cw, cy + ch * 2], outline=(68, 74, 90, 255))',
    '    draw.text((x0 + 4, cy + 2), f"f{fi}", fill=(40, 44, 52, 255))',
    '  cy += ch * 2 + GAP',
    'os.makedirs(os.path.dirname(out_path), exist_ok=True)',
    'cs.save(out_path)',
  ].join('\n')

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w2b-cs-'))
  try {
    const jsonItems = renderedList.map((item) => {
      const framePaths = item.frames.map((rgba, fi) => {
        const fp = path.join(tmpDir, `${item.spec.id.replace('/', '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(item.w, item.h, rgba))
        return fp
      })
      return { id: item.spec.id, w: item.w, h: item.h, n: item.frames.length, loop: item.spec.loop, bytes: item.bytes, framePaths }
    })
    const metaFile = path.join(tmpDir, 'cs.json')
    const pyFile = path.join(tmpDir, 'cs.py')
    fs.writeFileSync(metaFile, JSON.stringify(jsonItems), 'utf8')
    fs.writeFileSync(pyFile, py, 'utf8')
    const res = spawnSync(pythonBin, [pyFile, metaFile, title, outPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  const pythonBin = resolvePythonBin()
  const specs = [
    {
      id: 'combat/gh-ngu-phong-slash',
      name: 'Giang Ho Ngu Phong Wind-Vortex Sword Tornado',
      sheet: 'gh_ngu_phong_slash.webp',
      mod: nguPhongTornadoSlashMod,
      frameCount: 8,
      cols: 4,
      fps: 16,
      loop: false,
      startOffsetSec: 0,
      binaryBayer: true,
      selOutInk: [12, 28, 30],
      selOutMinNeighbors: 2,
      opts: { actor: false, light: 0, seed: 201 },
    },
    {
      id: 'combat/gh-huyen-am-wave',
      name: 'Giang Ho Huyen Am Arcane Musical Note',
      sheet: 'gh_huyen_am_wave.webp',
      mod: huyenAmMusicalNoteMod,
      frameCount: 8,
      cols: 4,
      fps: 16,
      loop: true,
      startOffsetSec: 0,
      binaryBayer: true,
      selOutInk: [14, 22, 46],
      selOutMinNeighbors: 2,
      opts: { actor: false, light: 0, seed: 251 },
    },
    {
      id: 'combat/gh-that-luat-crescent',
      name: 'Giang Ho That Luat Piercing Sonic Ray',
      sheet: 'gh_that_luat_crescent.webp',
      mod: thatLuatSonicRayMod,
      frameCount: 8,
      cols: 4,
      fps: 16,
      loop: true,
      startOffsetSec: 0,
      binaryBayer: true,
      selOutInk: [12, 26, 36],
      selOutMinNeighbors: 2,
      opts: { actor: false, light: 0, seed: 261 },
    },
    {
      id: 'combat/gh-bao-vu-orb',
      name: 'Giang Ho Bao Vu Mechanical Needle-Orb',
      sheet: 'gh_bao_vu_orb.webp',
      mod: baoVuMechanicalOrbMod,
      frameCount: 8,
      cols: 4,
      fps: 16,
      loop: true,
      startOffsetSec: 0,
      binaryBayer: true,
      selOutInk: [16, 26, 22],
      selOutMinNeighbors: 2,
      opts: { actor: false, light: 0, seed: 243 },
    },
    {
      id: 'combat/gh-bich-hai-wave-crash',
      name: 'Giang Ho Bich Hai Crashing Jade Ocean Wave',
      sheet: 'gh_bich_hai_wave_crash.webp',
      mod: bichHaiWaveCrashMod,
      frameCount: 8,
      cols: 4,
      fps: 16,
      loop: false,
      startOffsetSec: 0,
      binaryBayer: true,
      selOutInk: [10, 34, 42],
      selOutMinNeighbors: 2,
      opts: { actor: false, light: 0, seed: 277 },
    },
  ]

  fs.mkdirSync(FX_DIR, { recursive: true })
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })

  const newEntries = []
  const rendered = []
  let totalBytes = 0

  for (const spec of specs) {
    const r = renderPixelfxModule(spec)
    const outWebp = path.join(FX_DIR, spec.sheet)
    const bytes = writeLosslessWebp(pythonBin, r.sheetRgba, r.sheetW, r.sheetH, outWebp)
    totalBytes += bytes
    newEntries.push({
      id: spec.id,
      name: spec.name,
      category: 'combat',
      sheet: spec.sheet,
      frameWidth: r.w,
      frameHeight: r.h,
      frameCount: spec.frameCount,
      cols: r.cols,
      rows: r.rows,
      imageWidth: r.sheetW,
      imageHeight: r.sheetH,
      fps: spec.fps,
      loop: spec.loop,
      pivot: r.pivot,
      bytes,
      mitAttribution: 'patch-gg/pixelfx (MIT)',
    })
    rendered.push({ spec, w: r.w, h: r.h, frames: r.frames, bytes })
    console.log(`[BAKED] ${spec.id} -> ${spec.sheet} (${r.w}x${r.h}, ${spec.frameCount}F, loop=${spec.loop}, ${bytes} B)`)
  }

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const newIds = new Set(newEntries.map((e) => e.id))
  const preserved = rawManifest.effects.filter((e) => !newIds.has(e.id))
  const nextEffects = [...preserved, ...newEntries]
  const nextManifest = {
    schemaVersion: '1.0.0-hd2d-fx',
    mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
    count: nextEffects.length,
    effects: nextEffects,
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8')

  buildContactSheet(
    pythonBin,
    'HKH WAVE 2B GIANG HO 5 SKILL UPGRADES (NGU PHONG TORNADO, HUYEN AM NOTES, THAT LUAT RAY, BAO VU ORB, BICH HAI WAVE)',
    rendered,
    CONTACT_SHEET_OUT,
  )
  console.log(`[OK] Baked ${specs.length} Wave 2B sheets (${(totalBytes / 1024).toFixed(1)} KB total), manifest count=${nextEffects.length}`)
  console.log(`[CS] ${CONTACT_SHEET_OUT}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
