#!/usr/bin/env node
// Bake authentic PixelFX Geyser & Water VFX suite for Bich Hai Trieu Sinh Khuc
// (skill_gh_bich_hai_trieu_sinh_khuc), replacing legacy Canvas2D vector water sheets with
// patch-gg/pixelfx (MIT) fx/water/geyser.js as the primary eruption VFX:
//   1) combat/gh-bich-hai-wave-explode   -> gh_bich_hai_wave_explode.webp   (184x168, 4x2 8F, primary PixelFX geyser)
//   2) combat/gh-bich-hai-wave-crash     -> gh_bich_hai_wave_crash.webp     (184x168, 4x2 8F, PixelFX geyser tide surge)
//   3) combat/gh-bich-hai-blossom-crest  -> gh_bich_hai_blossom_crest.webp  (216x176, 4x2 8F, 3rd-cast tri-geyser climax)
//   4) combat/gh-bich-hai-wave-proj      -> gh_bich_hai_wave_proj.webp      (160x88,  4x2 8F, PixelFX water-jet projectile)
//   5) combat/gh-bich-hai-3rd-wave-proj  -> gh_bich_hai_3rd_wave_proj.webp  (176x96,  4x2 8F, grand PixelFX water-jet climax proj)
//   6) combat/gh-bich-hai-tide           -> gh_bich_hai_tide.webp           (144x144, 4x2 8F, circular PixelFX jade-sea tide pool)
//   7) combat/gh-bich-hai-blossom-tide   -> gh_bich_hai_blossom_tide.webp   (160x160, 4x2 8F, grand circular PixelFX jade maelstrom)
//   8) combat/gh-bich-hai-echo           -> gh_bich_hai_echo.webp           (144x144, 4x2 8F, circular PixelFX acoustic jade ripples)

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
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'bich-hai-geyser')
const PIXELFX_ROOT =
  process.env.PIXELFX_ROOT ||
  path.join(REPO_ROOT, 'tools', 'wuxia-sprite-pipeline', 'work', '_pixelfx_src')

// Luminous Bich Hai (Jade-Emerald Sea) 8-step PixelFX palette
const JADE_SEA_PALETTE = [
  '#061c24',
  '#0b3946',
  '#136270',
  '#1d94a0',
  '#32c5c6',
  '#6ce7dc',
  '#bafbf0',
  '#f0fffd',
]

// Deeper moonlit-jade variant for 3rd-cast Tri-Geyser Climax
const CLIMAX_JADE_PALETTE = [
  '#051a24',
  '#0a3b4c',
  '#12697a',
  '#1ca0ad',
  '#36d0ce',
  '#78eee2',
  '#c6fdf3',
  '#f4fffe',
]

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-bh-geyser-'))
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

function flipHorizontalRgba(rgba, w, h) {
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const s = (y * w + x) * 4
      const d = (y * w + (w - 1 - x)) * 4
      out[d] = rgba[s]
      out[d + 1] = rgba[s + 1]
      out[d + 2] = rgba[s + 2]
      out[d + 3] = rgba[s + 3]
    }
  }
  return out
}

function stepFxTo(fx, curT, targetT) {
  let t = curT
  while (t + 1e-6 < targetT) {
    const dt = Math.min(1 / 60, targetT - t)
    fx.update(dt)
    t += dt
  }
  return targetT
}

// =========================================================================
// 1 & 2) Authentic PixelFX Geyser (184x168, origin [92, 146]):
//        Primary Bich Hai Trieu Sinh eruption (wave-explode & wave-crash)
// =========================================================================
function bakeSinglePixelfxGeyser(core, geyserMod, { id, name, sheet, palette, height, seed, sampleTimes }) {
  const W = 184
  const H = 168
  const ox = 92
  const oy = 146
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(geyserMod, { x: ox, y: oy, palette, height, seed })
  const frames = []
  let curT = 0

  for (let fi = 0; fi < sampleTimes.length; fi += 1) {
    curT = stepFxTo(fx, curT, sampleTimes[fi])
    core.clearFrame(frameBuf)
    fx.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.34)
    if (fi === 7) {
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.round(rgba[i] * 0.68)
    }
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }

  return {
    id,
    name,
    sheet,
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [ox, oy],
    mit: 'patch-gg/pixelfx fx/water/geyser (MIT)',
  }
}

// =========================================================================
// 3) 3rd-Cast Climax Tri-Geyser Eruption (216x176, origin [108, 152]):
//    3 authentic PixelFX geyser.js columns erupting in harmonic triad!
// =========================================================================
function bakeClimaxTriGeyser(core, geyserMod) {
  const W = 216
  const H = 176
  const ox = 108
  const oy = 152
  const frameBuf = core.createFrame(W, H)

  const fxLeft = core.createFx(geyserMod, { x: ox - 40, y: oy + 2, palette: JADE_SEA_PALETTE, height: 74, seed: 19 })
  const fxRight = core.createFx(geyserMod, { x: ox + 40, y: oy + 2, palette: JADE_SEA_PALETTE, height: 78, seed: 27 })
  const fxCenter = core.createFx(geyserMod, { x: ox, y: oy, palette: CLIMAX_JADE_PALETTE, height: 112, seed: 4 })

  const centerTimes = [1.12, 1.19, 1.32, 1.54, 1.88, 2.28, 2.78, 3.18]
  let tCenter = 0
  let tFlank = 0
  const frames = []

  for (let fi = 0; fi < centerTimes.length; fi += 1) {
    const targetC = centerTimes[fi]
    const targetF = Math.max(0.95, targetC - 0.07)
    tCenter = stepFxTo(fxCenter, tCenter, targetC)
    stepFxTo(fxLeft, tFlank, targetF)
    tFlank = stepFxTo(fxRight, tFlank, targetF)

    core.clearFrame(frameBuf)
    fxLeft.draw(frameBuf)
    fxRight.draw(frameBuf)
    fxCenter.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.36)
    if (fi === 7) {
      for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.round(rgba[i] * 0.68)
    }
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }

  return {
    id: 'combat/gh-bich-hai-blossom-crest',
    name: 'Bich Hai 3rd-Cast Climax Tri-Geyser Eruption',
    sheet: 'gh_bich_hai_blossom_crest.webp',
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [ox, oy],
    mit: 'patch-gg/pixelfx fx/water/geyser x3 (MIT)',
  }
}

// =========================================================================
// 4 & 5) Authentic PixelFX Water-Jet Projectiles (facing +X nose):
//        gh_bich_hai_wave_proj (160x88) & gh_bich_hai_3rd_wave_proj (176x96)
// =========================================================================
function bakePixelfxJadeWaterProjectile(core, waterJetMod, { id, name, sheet, W, H, isClimax }) {
  const frameBuf = core.createFrame(W, H)
  const fxMain = core.createFx(waterJetMod, {
    x: 20,
    y: Math.round(H * 0.44),
    palette: isClimax ? CLIMAX_JADE_PALETTE : JADE_SEA_PALETTE,
    length: Math.round(W * 0.68),
    seed: isClimax ? 9 : 3,
  })
  const fxSub = isClimax
    ? core.createFx(waterJetMod, {
        x: 28,
        y: Math.round(H * 0.54),
        palette: JADE_SEA_PALETTE,
        length: Math.round(W * 0.56),
        seed: 17,
      })
    : null

  const frames = []
  let curT = 0
  for (let fi = 0; fi < 8; fi += 1) {
    const targetT = (fi / 8) * 1.0 + 0.04
    curT = stepFxTo(fxMain, curT, targetT)
    if (fxSub) stepFxTo(fxSub, curT - (targetT - (fi > 0 ? ((fi - 1) / 8) * 1.0 + 0.04 : 0)), targetT)
    core.clearFrame(frameBuf)
    if (fxSub) fxSub.draw(frameBuf)
    fxMain.draw(frameBuf)
    const raw = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.34)
    // Flip horizontally so the bright condensed nozzle crest leads at +X (right) and spray trails behind at -X!
    const rgba = flipHorizontalRgba(raw, W, H)
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }

  return {
    id,
    name,
    sheet,
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [Math.round(W / 2), Math.round(H / 2)],
    mit: 'patch-gg/pixelfx fx/water/water-jet (MIT)',
  }
}

// =========================================================================
// 6, 7 & 8) Circular Top-Down PixelFX Ground Tide & Acoustic Ripples
//           (SY = 1.0 circular symmetry for ground_flat terrain meshes!)
// =========================================================================
function bakeCircularPixelfxJadeTide(core, waterLib, { id, name, sheet, size, mode, palette, seed }) {
  const W = size
  const H = size
  const cx = size / 2
  const cy = size / 2
  const maxR = size * 0.44
  const { fit, cycle, smooth, ease, TAU, WHITE } = core
  const { ring, lace } = waterLib
  const C = fit(palette, 8)

  const tideMod = {
    meta: { size: [W, H], origin: [cx, cy], fps: 30, duration: 1.0, options: {} },
    draw(p, t) {
      const u = Math.min(1, Math.max(0, t))
      const fade = u < 0.15 ? 0.65 + (u / 0.15) * 0.35 : u > 0.72 ? Math.max(0.22, 1 - (u - 0.72) / 0.36) : 1.0
      const outerR = maxR * (0.28 + 0.72 * ease.outCubic(u))
      const innerR = maxR * (0.14 + 0.56 * ease.outQuad(u))

      if (mode !== 'echo') {
        // Translucent jade-sea vortex pool bed + spiral seafoam arms around the geyser vent
        p.shade(-maxR, -maxR, maxR, maxR, (x, y, out) => {
          const r = Math.hypot(x, y)
          if (r > outerR) return
          const rho = r / Math.max(1, outerR)
          const th = Math.atan2(y, x)
          const poolAlpha = (1 - smooth(0.58, 1.0, rho)) * 0.46 * fade
          if (poolAlpha > 0.03) {
            p.blend(x, y, rho < 0.32 ? C[2] : C[1], poolAlpha)
          }
          const arms = mode === 'blossom' ? 6 : 4
          const spiral = th * arms + Math.log(Math.max(0.06, rho)) * 5.2 - u * TAU * 1.15
          const crest = Math.pow(0.5 + 0.5 * Math.cos(spiral), mode === 'blossom' ? 12 : 16)
          const env = smooth(0.10, 0.28, rho) * (1 - smooth(0.74, 0.98, rho)) * fade
          const val = crest * env
          if (val > 0.20) {
            out.c = val > 0.68 ? WHITE : val > 0.44 ? C[6] : val > 0.28 ? C[5] : C[4]
          }
        })

        // Boiling seafoam lace collar around center geyser vent
        const laceR = maxR * (mode === 'blossom' ? 0.34 : 0.28) * (0.8 + 0.3 * Math.sin(u * Math.PI))
        lace(p, 0, 0, laceR, laceR, 0.92 * fade, C, u * 2.4, seed)
      }

      // Authentic PixelFX water/_lib.js expanding circular wave rings (SY = 1.0 for 3D ground_flat!)
      ring(p, 0, 0, outerR, 1.0, 1.15 * fade, C, {
        n: mode === 'blossom' ? 3 : 2,
        gap: mode === 'blossom' ? 3.2 : 2.6,
        half: 0,
        hot: u < 0.32,
        glint: 0.9 * fade,
        seed,
        wob: 0.8 + u * 1.2,
      })

      if (u > 0.06) {
        ring(p, 0, 0, innerR, 1.0, 0.92 * fade, C, {
          n: 2,
          gap: 2.2,
          half: 0,
          hot: u < 0.24,
          glint: 0.7 * fade,
          seed: seed + 7,
          wob: 0.6 + u * 0.9,
        })
      }

      if (mode === 'blossom' && u > 0.14) {
        const thirdR = maxR * (0.08 + 0.38 * ease.outQuad((u - 0.14) / 0.86))
        ring(p, 0, 0, thirdR, 1.0, 0.88 * fade, C, {
          n: 2,
          gap: 2.0,
          half: 0,
          hot: true,
          glint: 0.85 * fade,
          seed: seed + 15,
          wob: 0.5,
        })
      }

      // Winking seafoam star glints on wave crests
      cycle(u, 1.0, mode === 'blossom' ? 18 : 12, seed + 11, (g) => g.range(0.22, 0.45), (age, life, r) => {
        const ang = r.range(0, TAU)
        const rad = outerR * r.range(0.45, 0.96)
        const k = Math.sin((Math.PI * age) / life) * fade
        if (k < 0.22) return
        const gx = Math.cos(ang) * rad
        const gy = Math.sin(ang) * rad
        p.px(gx, gy, WHITE)
        if (k > 0.55) {
          p.px(gx + 1, gy, C[6]); p.px(gx - 1, gy, C[6])
          p.px(gx, gy + 1, C[6]); p.px(gx, gy - 1, C[6])
        }
        p.glow(gx, gy, 5, C[5], 0.32 * k)
      })

      p.glow(0, 0, maxR * 0.55, C[4], (mode === 'echo' ? 0.12 : 0.22) * fade)
    },
  }

  const sampleTimes = [0.06, 0.17, 0.29, 0.42, 0.55, 0.68, 0.81, 0.93]
  const frameBuf = core.createFrame(W, H)
  const fx = core.createFx(tideMod, { x: cx, y: cy })
  const frames = []
  let curT = 0
  for (let fi = 0; fi < sampleTimes.length; fi += 1) {
    curT = stepFxTo(fx, curT, sampleTimes[fi])
    core.clearFrame(frameBuf)
    fx.draw(frameBuf)
    const rgba = core.composite(frameBuf, new Uint8ClampedArray(W * H * 4), null, 0.30)
    capMaxLuma(rgba, 242)
    clearEdgeMargin(rgba, W, H, 2)
    frames.push(rgba)
  }

  return {
    id,
    name,
    sheet,
    w: W,
    h: H,
    frames,
    loop: false,
    pivot: [cx, cy],
    mit: 'patch-gg/pixelfx fx/water/_lib+whirlpool (MIT)',
  }
}

function updateManifest(results) {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const byId = new Map(manifest.effects.map((e) => [e.id, e]))
  for (const r of results) {
    const packed = packGrid(r.frames, r.w, r.h, 4)
    const entry = {
      id: r.id,
      name: r.name,
      category: 'combat',
      sheet: r.sheet,
      cols: packed.cols,
      rows: packed.rows,
      frameCount: r.frames.length,
      frameWidth: r.w,
      frameHeight: r.h,
      imageWidth: packed.sheetW,
      imageHeight: packed.sheetH,
      bytes: fs.statSync(path.join(FX_DIR, r.sheet)).size,
      fps: 16,
      loop: r.loop,
      pivot: r.pivot,
      mitAttribution: r.mit,
    }
    if (byId.has(r.id)) {
      Object.assign(byId.get(r.id), entry)
    } else {
      manifest.effects.push(entry)
      byId.set(r.id, entry)
    }
  }
  manifest.count = manifest.effects.length
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

async function main() {
  const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
  const geyserMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', 'geyser.js')).href)
  const waterJetMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', 'water-jet.js')).href)
  const waterLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', '_lib.js')).href)

  const geyserTimesMain = [1.10, 1.18, 1.29, 1.48, 1.82, 2.22, 2.76, 3.16]
  const geyserTimesCrash = [1.12, 1.20, 1.34, 1.56, 1.90, 2.30, 2.80, 3.18]

  const results = [
    bakeSinglePixelfxGeyser(core, geyserMod, {
      id: 'combat/gh-bich-hai-wave-explode',
      name: 'Bich Hai Primary PixelFX Jade Geyser Eruption',
      sheet: 'gh_bich_hai_wave_explode.webp',
      palette: JADE_SEA_PALETTE,
      height: 102,
      seed: 4,
      sampleTimes: geyserTimesMain,
    }),
    bakeSinglePixelfxGeyser(core, geyserMod, {
      id: 'combat/gh-bich-hai-wave-crash',
      name: 'Bich Hai PixelFX Jade Geyser Tide Surge',
      sheet: 'gh_bich_hai_wave_crash.webp',
      palette: JADE_SEA_PALETTE,
      height: 98,
      seed: 11,
      sampleTimes: geyserTimesCrash,
    }),
    bakeClimaxTriGeyser(core, geyserMod),
    bakePixelfxJadeWaterProjectile(core, waterJetMod, {
      id: 'combat/gh-bich-hai-wave-proj',
      name: 'Bich Hai PixelFX Jade Water-Jet Projectile',
      sheet: 'gh_bich_hai_wave_proj.webp',
      W: 160,
      H: 88,
      isClimax: false,
    }),
    bakePixelfxJadeWaterProjectile(core, waterJetMod, {
      id: 'combat/gh-bich-hai-3rd-wave-proj',
      name: 'Bich Hai 3rd-Cast Climax PixelFX Jade Water-Jet Projectile',
      sheet: 'gh_bich_hai_3rd_wave_proj.webp',
      W: 176,
      H: 96,
      isClimax: true,
    }),
    bakeCircularPixelfxJadeTide(core, waterLib, {
      id: 'combat/gh-bich-hai-tide',
      name: 'Bich Hai Circular PixelFX Jade Tide Pool',
      sheet: 'gh_bich_hai_tide.webp',
      size: 144,
      mode: 'tide',
      palette: JADE_SEA_PALETTE,
      seed: 5,
    }),
    bakeCircularPixelfxJadeTide(core, waterLib, {
      id: 'combat/gh-bich-hai-blossom-tide',
      name: 'Bich Hai Climax Circular PixelFX Jade Maelstrom',
      sheet: 'gh_bich_hai_blossom_tide.webp',
      size: 160,
      mode: 'blossom',
      palette: CLIMAX_JADE_PALETTE,
      seed: 13,
    }),
    bakeCircularPixelfxJadeTide(core, waterLib, {
      id: 'combat/gh-bich-hai-echo',
      name: 'Bich Hai Circular PixelFX Acoustic Jade Ripples',
      sheet: 'gh_bich_hai_echo.webp',
      size: 144,
      mode: 'echo',
      palette: JADE_SEA_PALETTE,
      seed: 21,
    }),
  ]

  const batch = results.map((r) => {
    const packed = packGrid(r.frames, r.w, r.h, 4)
    return {
      w: packed.sheetW,
      h: packed.sheetH,
      rgba: packed.sheetRgba,
      outPath: path.join(FX_DIR, r.sheet),
    }
  })

  writeLosslessWebpBatch(batch)
  updateManifest(results)

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const proofPack = packGrid(results[0].frames, results[0].w, results[0].h, 4)
  const proofPath = path.join(OUT_DIR, 'geyser_primary_sheet.png')
  fs.writeFileSync(proofPath, encodePNG(proofPack.sheetW, proofPack.sheetH, proofPack.sheetRgba))

  for (const r of results) {
    const covs = r.frames.map((fr) => {
      let lit = 0
      for (let i = 3; i < fr.length; i += 4) if (fr[i] > 12) lit += 1
      return ((lit / (r.w * r.h)) * 100).toFixed(1)
    })
    console.log(`[AUDIT] ${r.sheet} (${r.w}x${r.h}): cov=[${covs.join(', ')}]%`)
  }
  console.log('[PROOF]', proofPath)
}

main().catch((err) => {
  console.error('[BAKE FAILED]', err)
  process.exit(1)
})
