#!/usr/bin/env node
// Bake 3 transparent HD-2D combat flipbooks using patch-gg/pixelfx (MIT) with Wuxia palettes:
//   1) combat_sword_slash.webp  (melee/sword-slash without dummy actor, celadon-ink steel palette)
//   2) combat_sword_impact.webp (impacts/hit-spark without actor, Wuxia spirit-blade burst)
//   3) combat_langba_step.webp  (custom pixelfx water/jade step ripple + glints on circular sy=1 ground plane)
// Also updates public/assets/hd2d/fx/fx-manifest.json (including voy_sword_cleave.webp) and writes a
// stone-checker + alpha contact sheet for mandatory read_file visual review.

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
const PIXELFX_ROOT =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pixelfx_src'
const SCRATCH_OUT =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\scratch\\pilot_vfx\\pixelfx_combat_contact_sheet.png'

const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
const waterLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'water', '_lib.js')).href)
const swordSlashMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'melee', 'sword-slash.js')).href)
const hitSparkMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'impacts', 'hit-spark.js')).href)

// Custom MIT pixelfx ripple-step module sized cleanly for 3D ground_flat quad (sy = 1.0 circular!)
const langbaStepMod = {
  meta: {
    name: 'Lang Ba step ripple',
    desc: 'Concentric celadon-jade water ripples bursting outward on a ground step and breaking into crisp glinting dashes.',
    tags: ['water', 'ripple', 'qinggong', 'combat', 'one-shot'],
    size: [96, 96],
    origin: [48, 48],
    duration: 0.625,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#102638', '#1b4965', '#2a7f9e', '#3db4cc', '#6be0ee', '#aaf5ff', '#e4fdff', '#ffffff'],
      seed: 19,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => 0, sparks: [core.WHITE, C[6], C[5], C[3]] })
    let t = 0
    for (let i = 0; i < 14; i += 1) {
      const ang = R.range(0, core.TAU)
      const spd = R.range(48, 125)
      ps.spawn(
        core.P.SPARK,
        Math.cos(ang) * 4,
        Math.sin(ang) * 4,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        R.range(0.18, 0.42),
        R.chance(0.45) ? core.WHITE : C[6],
        1,
        R.range(0, 0.04),
      )
    }
    return {
      update(dt) {
        t += dt
        ps.update(dt)
      },
      draw(p) {
        const u = core.clamp(t / 0.56)
        if (u < 1) {
          const rOuter = 6 + 34 * core.ease.outExpo(u)
          const rInner = 4 + 23 * core.ease.outCubic(u)
          const power = Math.pow(1 - u, 1.35)
          waterLib.ring(p, 0, 0, rOuter, 1.0, power, C, {
            n: 2,
            gap: 4.5,
            half: 0,
            hot: u < 0.25,
            glint: power,
            seed: o.seed,
            wob: 0.75 + u * 1.1,
          })
          waterLib.ring(p, 0, 0, rInner, 1.0, power * 0.85, C, {
            n: 1,
            gap: 3,
            half: 0,
            hot: u < 0.16,
            glint: 0,
            seed: o.seed + 7,
            wob: 0.45,
          })
          // Crisp Bagua/lotus core diamond flash on frame 0-1
          if (u < 0.22) {
            const rad = 7 * (1 - u / 0.22)
            for (let dy = -Math.ceil(rad); dy <= Math.ceil(rad); dy += 1) {
              for (let dx = -Math.ceil(rad); dx <= Math.ceil(rad); dx += 1) {
                const m = Math.abs(dx) + Math.abs(dy)
                if (m <= rad * 0.5) p.px(dx, dy, core.WHITE)
                else if (m <= rad) p.px(dx, dy, C[5])
              }
            }
          }
          p.glow(0, 0, 14, C[5], 0.24 * power)
        }
        ps.draw(p)
      },
    }
  },
}

function encodePNG(width, height, rgba) {
  const crcTable = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crcTable[n] = c >>> 0
  }
  const crc32 = (buf) => {
    let c = 0xffffffff
    for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const out = Buffer.allocUnsafe(8 + data.length + 4)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, 4, 'ascii')
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
    return out
  }
  const raw = Buffer.allocUnsafe(height * (1 + width * 4))
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (1 + width * 4)
    raw[rowOff] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, rowOff + 1)
  }
  const ihdr = Buffer.allocUnsafe(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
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

function writeLosslessWebp(rgba, w, h, outWebp) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-pfx-combat-'))
  const tmpPng = path.join(tmpDir, 'sheet.png')
  try {
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py = [
      'import sys',
      'from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGBA")',
      'im.save(sys.argv[2], format="WEBP", lossless=True, quality=100, method=6)',
    ].join('\n')
    const res = spawnSync('python', ['-c', py, tmpPng, outWebp], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`WebP encode failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outWebp).size
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function inspectWebpMetadata(webpPath) {
  const py = [
    'import json, sys',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGBA")',
    'print(json.dumps({"w": im.width, "h": im.height}))',
  ].join('\n')
  const res = spawnSync('python', ['-c', py, webpPath], { encoding: 'utf8' })
  if (res.status !== 0) throw new Error(`Failed reading ${webpPath}: ${res.stderr}`)
  return JSON.parse(res.stdout.trim())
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

function renderPixelfxModule(mod, opts, frameCount, fps, cols, startOffsetSec = 0) {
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
    inst.draw(bare)
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0.36)
    clearEdgeMargin(rgba, w, h, 2)
    frames.push(rgba)
  }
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

const SPECS = [
  {
    id: 'combat/sword-slash',
    name: 'Sword slash',
    category: 'combat',
    sheet: 'combat_sword_slash.webp',
    mod: swordSlashMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0.025,
    opts: {
      actor: false,
      light: 0.34,
      radius: 38,
      seed: 2,
      palette: ['#141b26', '#1e4266', '#2e72a4', '#4ec0e2', '#9ef0ff', '#dffcff', '#ffffff'],
      sparks: ['#ffffff', '#bdf4ff', '#62d8f8', '#2e72a4'],
    },
  },
  {
    id: 'combat/sword-impact',
    name: 'Sword impact spark',
    category: 'combat',
    sheet: 'combat_sword_impact.webp',
    mod: hitSparkMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    opts: {
      actor: false,
      light: 0.38,
      height: 36,
      aim: 0.14,
      seed: 4,
      palette: ['#18263a', '#24527a', '#3588b8', '#52c8e8', '#a4f2ff', '#dffcff', '#ffffff'],
    },
  },
  {
    id: 'combat/langba-step',
    name: 'Lang Ba water step',
    category: 'combat',
    sheet: 'combat_langba_step.webp',
    mod: langbaStepMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    opts: {
      actor: false,
      light: 0.30,
      seed: 19,
    },
  },
]

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
data = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
Z = 2
PAD, GAP, ROW_HDR = 16, 8, 22
max_cols = 6
max_cw = max(item['w'] * Z for item in data)
w = PAD * 2 + max_cols * max_cw + (max_cols - 1) * GAP
h = PAD * 2 + 28 + sum(ROW_HDR + item['h'] * Z + PAD for item in data)
cs = Image.new("RGBA", (w, h), (22, 23, 28, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 10), "HKH PIXELFX COMBAT PILOT (6 KEY FRAMES EACH @ 16 FPS)", fill=(242, 224, 178, 255))
cy = PAD + 28
for item in data:
  draw.text((PAD, cy), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F @16FPS, {item['bytes']} B)", fill=(140, 225, 250, 255))
  cy += ROW_HDR
  cw, ch = item['w'] * Z, item['h'] * Z
  idxs = [round(i * (item['n'] - 1) / (max_cols - 1)) for i in range(max_cols)]
  for j, fi in enumerate(idxs):
    x0 = PAD + j * (cw + GAP)
    tile = Image.new("RGBA", (cw, ch), (108, 104, 88, 255))
    td = ImageDraw.Draw(tile)
    for ty in range(0, ch, 16):
      for tx in range(0, cw, 16):
        if ((tx // 16) + (ty // 16)) % 2 == 1:
          td.rectangle([tx, ty, tx + 15, ty + 15], fill=(124, 118, 100, 255))
    fr = Image.open(item['framePaths'][fi]).convert("RGBA").resize((cw, ch), Image.Resampling.NEAREST)
    tile.alpha_composite(fr)
    cs.paste(tile, (x0, cy))
    draw.text((x0 + 4, cy + 3), f"f{fi}", fill=(255, 240, 180, 255))
    draw.rectangle([x0 - 1, cy - 1, x0 + cw, cy + ch], outline=(90, 96, 112, 255))
  cy += ch + PAD
os.makedirs(os.path.dirname(out_path), exist_ok=True)
cs.save(out_path)
`
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-pfx-cs-'))
  try {
    const jsonItems = renderedList.map((item) => {
      const framePaths = item.frames.map((rgba, fi) => {
        const fp = path.join(tmpDir, `${item.spec.id.replace('/', '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(item.w, item.h, rgba))
        return fp
      })
      return { id: item.spec.id, w: item.w, h: item.h, n: item.frames.length, bytes: item.bytes, framePaths }
    })
    const metaFile = path.join(tmpDir, 'cs.json')
    const pyFile = path.join(tmpDir, 'cs.py')
    fs.writeFileSync(metaFile, JSON.stringify(jsonItems), 'utf8')
    fs.writeFileSync(pyFile, py, 'utf8')
    const res = spawnSync('python', [pyFile, metaFile, SCRATCH_OUT], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const newManifestEntries = []
  const renderedList = []

  // Also include voy_sword_cleave.webp already generated by bake_pilot_voy_sword_sprite.mjs
  const voyPath = path.join(FX_DIR, 'voy_sword_cleave.webp')
  if (!fs.existsSync(voyPath)) throw new Error('Missing voy_sword_cleave.webp; run bake_pilot_voy_sword_sprite.mjs first')
  const voyMeta = inspectWebpMetadata(voyPath)
  const voyBytes = fs.statSync(voyPath).size
  newManifestEntries.push({
    id: 'combat/voy-sword-cleave',
    name: 'Overhead Vo Y Sword Cleave',
    category: 'combat',
    sheet: 'voy_sword_cleave.webp',
    frameWidth: 88,
    frameHeight: 88,
    frameCount: 12,
    cols: 4,
    rows: 3,
    imageWidth: voyMeta.w,
    imageHeight: voyMeta.h,
    fps: 16,
    loop: false,
    pivot: [44, 44],
    bytes: voyBytes,
    mitAttribution: 'HiepKhachHanh CoLong3D + MRRengi/rng-vfx (MIT)',
  })

  for (const spec of SPECS) {
    const r = renderPixelfxModule(spec.mod, spec.opts, spec.frameCount, spec.fps, spec.cols, spec.startOffsetSec ?? 0)
    const outWebp = path.join(FX_DIR, spec.sheet)
    const bytes = writeLosslessWebp(r.sheetRgba, r.sheetW, r.sheetH, outWebp)
    newManifestEntries.push({
      id: spec.id,
      name: spec.name,
      category: spec.category,
      sheet: spec.sheet,
      frameWidth: r.w,
      frameHeight: r.h,
      frameCount: spec.frameCount,
      cols: r.cols,
      rows: r.rows,
      imageWidth: r.sheetW,
      imageHeight: r.sheetH,
      fps: spec.fps,
      loop: false,
      pivot: r.pivot,
      bytes,
      mitAttribution: 'patch-gg/pixelfx (MIT)',
    })
    renderedList.push({ spec, w: r.w, h: r.h, frames: r.frames, bytes })
    console.log(`[OK] ${spec.id} -> ${spec.sheet} (${r.w}x${r.h}, ${spec.frameCount}F, ${bytes} B)`)
  }

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const newIds = new Set(newManifestEntries.map((e) => e.id))
  const preserved = rawManifest.effects.filter((e) => !newIds.has(e.id))
  const nextEffects = [...preserved, ...newManifestEntries]
  const nextManifest = {
    schemaVersion: '1.0.0-hd2d-fx',
    mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)',
    count: nextEffects.length,
    effects: nextEffects,
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2) + '\n', 'utf8')
  buildContactSheet(renderedList)
  console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length}) & wrote ${SCRATCH_OUT}`)
}

main()
