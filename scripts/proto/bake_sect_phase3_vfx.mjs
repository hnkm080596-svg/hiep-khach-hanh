#!/usr/bin/env node
// Portable baker for Slice C (Phase 3): ALL 15 Sect [1] Auto HD-2D 16 FPS Pixel Art VFX flipbooks
// (9 Thieu Lam + 6 Vo Dang = 42 lossless WebP sheets).
// Enforces binary {0, 255} Bayer 4x4 alpha, 1px dark sumi-ink sel-out, max-luma <= 244 (zero Bloom blowout),
// writes public/assets/hd2d/fx/{tl,vd}_*.webp, updates fx-manifest.json, and emits 4 zoomed QA contact sheets.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createThieuLamPhase3Specs } from './bake_sect_phase3_tl_mods.mjs'
import { createVoDangPhase3Specs } from './bake_sect_phase3_vd_mods.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const ARTIFACT_DIR = process.env.SECT_PHASE3_ARTIFACT_DIR || path.join(REPO_ROOT, 'test-results', 'slice-c-sect-qa')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

function resolvePixelfxRoot() {
  const candidates = []
  if (process.env.PIXELFX_ROOT) candidates.push(process.env.PIXELFX_ROOT)
  candidates.push(path.join(REPO_ROOT, '..', 'pixelfx'))
  candidates.push(path.join(REPO_ROOT, 'tools', 'pixelfx'))
  const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain')
  if (fs.existsSync(brainDir)) {
    for (const entry of fs.readdirSync(brainDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        candidates.push(path.join(brainDir, entry.name, 'scratch', 'pixelfx_src'))
      }
    }
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'src', 'core', 'index.js'))) return dir
  }
  throw new Error('Could not locate pixelfx checkout. Set PIXELFX_ROOT env var or clone patch-gg/pixelfx.')
}

function resolvePythonBin() {
  for (const bin of [process.env.PYTHON_BIN, 'python3', 'python'].filter(Boolean)) {
    const chk = spawnSync(bin, ['-c', 'import PIL'], { encoding: 'utf8' })
    if (chk.status === 0) return bin
  }
  throw new Error('Python with Pillow (PIL) is required to encode lossless WebP sheets and contact sheets.')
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

function writeLosslessWebp(pythonBin, rgba, w, h, outWebp) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-sect3-'))
  const tmpPng = path.join(tmpDir, 'sheet.png')
  try {
    fs.writeFileSync(tmpPng, encodePNG(w, h, rgba))
    const py = [
      'import sys',
      'from PIL import Image',
      'im = Image.open(sys.argv[1]).convert("RGBA")',
      'im.save(sys.argv[2], format="WEBP", lossless=True, quality=100, method=6)',
    ].join('\n')
    const res = spawnSync(pythonBin, ['-c', py, tmpPng, outWebp], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`WebP encode failed: ${res.stderr || res.stdout}`)
    return fs.statSync(outWebp).size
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
      if (a >= 196) {
        rgba[idx + 3] = 255
        continue
      }
      if (a < 44) {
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

function capMaxLuma(rgba, maxChan = 244) {
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] === 0) continue
    if (rgba[i] > maxChan) rgba[i] = maxChan
    if (rgba[i + 1] > maxChan) rgba[i + 1] = maxChan
    if (rgba[i + 2] > maxChan) rgba[i + 2] = maxChan
  }
}

function assertBinaryAlphaAndContent(specId, frames) {
  let nonEmptyFrames = 0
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
    if (lit > 0) nonEmptyFrames += 1
    const minLit = fi < frames.length - 1 ? 12 : 6
    if (lit < minLit) {
      throw new Error(`${specId} frame ${fi} underfilled (${lit} < ${minLit} lit px); tighten dissolve timing to avoid dead frames`)
    }
  }
  if (nonEmptyFrames < frames.length) {
    throw new Error(`${specId} has blank trailing frames (${nonEmptyFrames}/${frames.length})`)
  }
}

function renderPixelfxModule(core, spec) {
  const { mod, opts, frameCount, fps, cols, startOffsetSec = 0, selOutInk = null, binaryBayer = true } = spec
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
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0)
    if (binaryBayer) quantizeBinaryBayerAlpha(rgba, w, h)
    if (selOutInk) applyDarkSelOut(rgba, w, h, selOutInk, 240, 255, 2)
    capMaxLuma(rgba, 244)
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
    'def cell_h_for(item): return 64 if item["h"] <= 48 else (88 if item["h"] <= 96 else 112)',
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

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-sect3-cs-'))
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
  const pixelfxRoot = resolvePixelfxRoot()
  const pythonBin = resolvePythonBin()
  const core = await import(pathToFileURL(path.join(pixelfxRoot, 'src', 'core', 'index.js')).href)
  const meleeLib = await import(pathToFileURL(path.join(pixelfxRoot, 'src', 'fx', 'melee', '_lib.js')).href)
  const impactsLib = await import(pathToFileURL(path.join(pixelfxRoot, 'src', 'fx', 'impacts', '_lib.js')).href)

  const tlSpecs = createThieuLamPhase3Specs(core, meleeLib, impactsLib)
  const vdSpecs = createVoDangPhase3Specs(core, meleeLib, impactsLib)
  const allSpecs = [...tlSpecs, ...vdSpecs]

  fs.mkdirSync(FX_DIR, { recursive: true })
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })

  const newManifestEntries = []
  const renderedTl = []
  const renderedVd = []
  let totalBytes = 0

  for (const spec of allSpecs) {
    const r = renderPixelfxModule(core, spec)
    const outWebp = path.join(FX_DIR, spec.sheet)
    const bytes = writeLosslessWebp(pythonBin, r.sheetRgba, r.sheetW, r.sheetH, outWebp)
    totalBytes += bytes
    newManifestEntries.push({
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
    const rec = { spec, w: r.w, h: r.h, frames: r.frames, bytes }
    if (spec.id.startsWith('combat/tl-')) renderedTl.push(rec)
    else renderedVd.push(rec)
    console.log(`[BAKED] ${spec.id} -> ${spec.sheet} (${r.w}x${r.h}, ${spec.frameCount}F, loop=${spec.loop}, ${bytes} B)`)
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

  const tlHalf = Math.ceil(renderedTl.length / 2)
  const vdHalf = Math.ceil(renderedVd.length / 2)
  const csTlA = path.join(ARTIFACT_DIR, 'slice_c_contact_tl_a.png')
  const csTlB = path.join(ARTIFACT_DIR, 'slice_c_contact_tl_b.png')
  const csVdA = path.join(ARTIFACT_DIR, 'slice_c_contact_vd_a.png')
  const csVdB = path.join(ARTIFACT_DIR, 'slice_c_contact_vd_b.png')
  buildContactSheet(pythonBin, 'HKH SLICE C THIEU LAM VFX CONTACT SHEET A (SABERS, TINH VIEM, LA HAN, DAI LUC)', renderedTl.slice(0, tlHalf), csTlA)
  buildContactSheet(pythonBin, 'HKH SLICE C THIEU LAM VFX CONTACT SHEET B (BAN NHUOC SKY PALM, STAFFS, PHUC MA 18, DEFLECT)', renderedTl.slice(tlHalf), csTlB)
  buildContactSheet(pythonBin, 'HKH SLICE C VO DANG VFX CONTACT SHEET A (NHIEU NHU, CHAN VO, BAC DAU, THAI CUC KIEM)', renderedVd.slice(0, vdHalf), csVdA)
  buildContactSheet(pythonBin, 'HKH SLICE C VO DANG VFX CONTACT SHEET B (THAI CUC SEAL, MIEN, BAT QUAI YIN/YANG, THAI CUC QUYEN)', renderedVd.slice(vdHalf), csVdB)
  console.log(`[OK] Baked ${allSpecs.length} Slice C Sect sheets (${(totalBytes / 1024).toFixed(1)} KB total), manifest count=${nextEffects.length}`)
  console.log(`[CS] ${csTlA}`)
  console.log(`[CS] ${csTlB}`)
  console.log(`[CS] ${csVdA}`)
  console.log(`[CS] ${csVdB}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
