#!/usr/bin/env node
// Portable baker for Slice D (Phase 4): ALL 4 [Space] Than Phap HD-2D 16 FPS Pixel Art VFX flipbooks
// (Kim Nhan Cong, Nhat Vi Do Giang, The Van Tung, Lang Ba Vi Bo = 12 lossless WebP sheets).
// Enforces binary {0, 255} Bayer 4x4 alpha, 1px dark sumi-ink sel-out, max-luma <= 244 (zero Bloom blowout),
// writes public/assets/hd2d/fx/tp_*.webp, updates fx-manifest.json, and emits slice_d_contact_than_phap.png.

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
const ARTIFACT_DIR = process.env.THAN_PHAP_PHASE4_ARTIFACT_DIR || path.join(REPO_ROOT, 'test-results', 'slice-d-thanphap-qa')

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

// Authentic Bagua 8 trigrams (outer->inner bar solidity: 1 = Yang solid, 0 = Yin broken).
const BAGUA_TRIGRAMS = [
  [1, 1, 1], // Qian
  [0, 1, 1], // Dui
  [1, 0, 1], // Li
  [0, 0, 1], // Zhen
  [1, 1, 0], // Xun
  [0, 1, 0], // Kan
  [1, 0, 0], // Gen
  [0, 0, 0], // Kun
]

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
        candidates.push(path.join(brainDir, entry.name, 'scratch', 'pixelfx'))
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-tp4-'))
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
    const minLit = fi < frames.length - 1 ? 28 : 16
    if (lit < minLit) {
      throw new Error(`${specId} frame ${fi} underfilled (${lit} < ${minLit} lit px); tighten dissolve timing`)
    }
  }
  if (nonEmptyFrames < frames.length) {
    throw new Error(`${specId} has blank trailing frames (${nonEmptyFrames}/${frames.length})`)
  }
}

// --- Shared Pixel Art Primitives ---

function drawFeather(p, cx, cy, ang, len, halfW, colTip, colBody, colQuill, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(len + halfW + 3)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = -dx * sn + dy * cs
    if (u < -len * 0.25 || u > len) return
    const nu = (u + len * 0.25) / (len * 1.25)
    // Slight swallow-wing curvature along spine.
    const spineV = Math.sin(nu * Math.PI) * halfW * 0.34
    const dv = Math.abs(v - spineV)
    let w = halfW * Math.sin(Math.PI * Math.pow(nu, 0.72))
    // Crisp feather barb notch near upper third.
    if (nu > 0.56 && nu < 0.68 && v > spineV) w *= 0.52
    if (dv > w) return
    if (dv < 0.85 && nu < 0.86) {
      out.c = colQuill
    } else if (nu > 0.58 || dv < w * 0.45) {
      out.c = colTip
    } else {
      out.c = colBody
    }
    out.a = alpha
  })
}

function drawReedLeaf(p, cx, cy, ang, len, halfW, colHi, colMid, colDeep, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(len + halfW + 4)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = -dx * sn + dy * cs
    if (u < -len * 0.5 || u > len * 0.5) return
    const nu = (u + len * 0.5) / len
    const bow = Math.sin(nu * Math.PI) * halfW * 0.55
    const dv = Math.abs(v - bow)
    const w = halfW * Math.sin(Math.PI * nu) * (1 - 0.18 * Math.abs(nu - 0.5))
    if (dv > w) return
    out.c = dv < 0.9 ? colHi : v > bow ? colMid : colDeep
    out.a = alpha
  })
}

function drawPixelRing(p, core, rOuter, rInner, u, ramp, seed, lobes, breakGate, alpha) {
  if (alpha <= 0.06 || rOuter <= rInner) return
  const b = Math.ceil(rOuter + 5)
  p.shade(-b, -b, b, b, (x, y, out) => {
    const r = Math.hypot(x, y)
    const ang = Math.atan2(y, x)
    const wave = Math.sin(ang * lobes + seed + u * 2.2) * 1.8 + Math.cos(ang * (lobes + 3) - u * 4.0) * 0.9
    const ro = rOuter + wave
    const ri = Math.max(0, rInner + wave * 0.55)
    if (r > ro || r < ri) return
    if (breakGate > 0) {
      const n = 0.5 + 0.5 * Math.sin(ang * (lobes + 2) + seed * 1.7 + r * 0.25)
      if (n < breakGate) return
    }
    const q = (ro - r) / Math.max(1, ro - ri)
    const idx = q < 0.26 ? ramp.length - 1 : q < 0.56 ? ramp.length - 2 : q < 0.82 ? ramp.length - 3 : Math.max(1, ramp.length - 4)
    out.c = ramp[core.clamp(idx, 0, ramp.length - 1)]
    out.a = alpha * (1 - q * 0.22)
  })
}

function drawCloudScrollLobe(p, cx, cy, ang, radius, colHi, colMid, colInk, alpha) {
  if (alpha <= 0.08 || radius < 2) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(radius * 2.1 + 3)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = -dx * sn + dy * cs
    // Main cloud puff + two curling auspicious cloud-scroll beads (Van Van).
    const dMain = Math.hypot(u, v)
    const dCurlA = Math.hypot(u - radius * 0.72, v - radius * 0.34)
    const dCurlB = Math.hypot(u + radius * 0.68, v + radius * 0.28)
    const inMain = dMain <= radius
    const inA = dCurlA <= radius * 0.62
    const inB = dCurlB <= radius * 0.52
    if (!inMain && !inA && !inB) return
    // Inner dark ink curl eye inside scroll head for authentic Wuxia brushwork.
    if (dCurlA < radius * 0.22 && dCurlA > radius * 0.06) {
      out.c = colInk
      out.a = alpha * 0.92
      return
    }
    const isTopRim = v < -radius * 0.14 || dMain < radius * 0.48
    out.c = isTopRim ? colHi : colMid
    out.a = alpha
  })
}

function drawLotusPetal(p, cx, cy, ang, len, wid, colHi, colMid, colDeep, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(len + wid + 3)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = Math.abs(-dx * sn + dy * cs)
    if (u < -len * 0.12 || u > len) return
    const nu = (u + len * 0.12) / (len * 1.12)
    const hw = wid * Math.sin(Math.PI * Math.pow(nu, 0.76))
    if (v > hw) return
    out.c = v < hw * 0.42 && nu > 0.26 ? colHi : v < hw * 0.78 ? colMid : colDeep
    out.a = alpha
  })
}

function drawBuddhistVanTu(p, halfSpan, armThick, rotRad, colCore, colMid, colEdge, alpha, shatter) {
  if (alpha <= 0.08 || halfSpan < 4) return
  const cs = Math.cos(rotRad)
  const sn = Math.sin(rotRad)
  const b = Math.ceil(halfSpan + armThick + 4)
  const ht = armThick * 0.5
  p.shade(-b, -b, b, b, (lx, ly, out) => {
    // Rotate into local Buddhist Van Tu (counter-clockwise facing arms) space.
    const x = lx * cs + ly * sn
    const y = -lx * sn + ly * cs
    const ax = Math.abs(x)
    const ay = Math.abs(y)
    const onH = ax <= halfSpan && ay <= ht
    const onV = ay <= halfSpan && ax <= ht
    // Four bent outer hooks of the traditional Buddhist Van Tu emblem.
    const hookTop = y <= -halfSpan + armThick && y >= -halfSpan && x <= 0 && x >= -halfSpan
    const hookBot = y >= halfSpan - armThick && y <= halfSpan && x >= 0 && x <= halfSpan
    const hookRight = x >= halfSpan - armThick && x <= halfSpan && y <= 0 && y >= -halfSpan
    const hookLeft = x <= -halfSpan + armThick && x >= -halfSpan && y >= 0 && y <= halfSpan
    if (!onH && !onV && !hookTop && !hookBot && !hookRight && !hookLeft) return
    if (shatter > 0) {
      const h = ((Math.round(lx * 3 + ly * 7) * 2654435761) >>> 24) / 255
      if (h < shatter) return
    }
    // Highlight centerline ridge of every arm.
    const nearCenter = (onH && ay <= ht * 0.45) || (onV && ax <= ht * 0.45)
      || (hookTop && Math.abs(y + halfSpan - ht) <= ht * 0.45)
      || (hookBot && Math.abs(y - halfSpan + ht) <= ht * 0.45)
      || (hookRight && Math.abs(x - halfSpan + ht) <= ht * 0.45)
      || (hookLeft && Math.abs(x + halfSpan - ht) <= ht * 0.45)
    out.c = nearCenter ? colCore : Math.hypot(x, y) < halfSpan * 0.72 ? colMid : colEdge
    out.a = alpha
  })
}

function drawBaguaTrigrams(p, ringR, barLen, barThick, barGap, rotRad, colHi, colMid, alpha, erode) {
  if (alpha <= 0.08) return
  for (let i = 0; i < 8; i += 1) {
    const theta = rotRad + (i * Math.PI) / 4
    const rx = Math.cos(theta)
    const ry = Math.sin(theta)
    const tx = -ry
    const ty = rx
    const bars = BAGUA_TRIGRAMS[i]
    for (let bi = 0; bi < 3; bi += 1) {
      const solid = bars[bi] === 1
      const rMid = ringR + (bi - 1) * (barThick + barGap)
      const cx = rx * rMid
      const cy = ry * rMid
      const halfL = barLen * 0.5
      const halfT = barThick * 0.5
      const b = Math.ceil(halfL + barThick + 2)
      p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
        const dx = lx - cx
        const dy = ly - cy
        const u = dx * tx + dy * ty
        const v = dx * rx + dy * ry
        if (Math.abs(u) > halfL || Math.abs(v) > halfT) return
        if (!solid && Math.abs(u) < barLen * 0.14) return
        if (erode > 0 && ((Math.round(lx * 5 + ly * 11 + i * 3) & 7) / 8) < erode) return
        out.c = Math.abs(v) < halfT * 0.45 ? colHi : colMid
        out.a = alpha
      })
    }
  }
}

function createThanPhapSpecs(core) {
  const PAL_KIM_NHAN = ['#1c140c', '#5e3c16', '#a46e24', '#d8a646', '#f2cf78', '#fbe8ad', '#fff6dc']
  const PAL_KIM_DUST = ['#241a10', '#664a28', '#a88044', '#deb872', '#f4dfa6']
  const PAL_NHAT_VI = ['#1a1008', '#603810', '#aa6a18', '#e49e26', '#f7c848', '#fde48a', '#fff6ce']
  const PAL_REED_JADE = ['#12221c', '#2a6250', '#52a684', '#98e0bc', '#d8f8e4']
  const PAL_THE_VAN = ['#121b26', '#284562', '#4a7da8', '#7cb4db', '#b6dff5', '#def3fc', '#f2fbff']
  const PAL_LANG_BA = ['#0c1d24', '#164a5c', '#22829c', '#3ec0d8', '#7ae4f2', '#bdf6fc', '#e8fcff']

  // --- 1A. Kim Nhan Cong: Takeoff Swallow-Feather Wind Burst (ground_flat) ---
  const kimNhanTakeoff = {
    meta: {
      name: 'Than Phap Kim Nhan Cong Takeoff',
      desc: 'Golden-ivory swallow-feather takeoff burst and wind-shear ring.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_KIM_NHAN, dust: PAL_KIM_DUST, seed: 401 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const D = core.fit(o.dust, 5)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const rOut = 14 + 28 * core.ease.outCubic(u)
          const thick = Math.max(2.6, 8.2 * (1 - u * 0.62))
          const breakGate = u > 0.52 ? (u - 0.52) * 1.15 : 0
          drawPixelRing(p, core, rOut, rOut - thick, u, C, 4.1, 6, breakGate, 0.98 * (1 - u * 0.34))
          if (u < 0.72) {
            const rIn = 8 + 18 * core.ease.outQuad(u)
            drawPixelRing(p, core, rIn, Math.max(2, rIn - 3.6 * (1 - u * 0.4)), u, D, 1.3, 4, u * 0.55, 0.90)
          }
          // 6 crisp golden-ivory swallow feathers bursting well past the wind-shear ring.
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * core.TAU + u * 0.55 + 0.25
            const dist = 13 + 31 * core.ease.outQuad(u) + (i % 2) * 3
            const len = 16.5 * (1 - u * 0.26)
            const wid = 4.5 * (1 - u * 0.22)
            drawFeather(p, Math.cos(ang) * dist, Math.sin(ang) * dist, ang + 0.35, len, wid, C[6], C[4], C[1], 0.98 * (1 - u * 0.24))
          }
          // Twin golden swallow-wing sweeps on f0-f3 for unmistakable Kim Nhan silhouette.
          if (u < 0.55) {
            const wf = 1 - u / 0.55
            for (const sgn of [-1, 1]) {
              drawFeather(p, sgn * (9 + u * 18), -3 + u * 8, sgn > 0 ? -0.35 : Math.PI + 0.35, 22 * wf + 8, 5.8 * wf + 2, C[6], C[5], C[2], 0.98)
            }
          }
          // Crisp golden wind flecks.
          for (let i = 0; i < 10; i += 1) {
            const ang = i * 0.63 + u * 1.4
            const dist = 14 + u * 29 + (i % 3) * 3
            p.dot(Math.cos(ang) * dist, Math.sin(ang) * dist, i % 2 === 0 ? C[6] : C[4], 0.92 * (1 - u * 0.35))
          }
        },
      }
    },
  }

  // --- 1B. Kim Nhan Cong: Trailing Wind-Feather Pixel Gusts (billboard) ---
  const kimNhanTrail = {
    meta: {
      name: 'Than Phap Kim Nhan Cong Wind Feather Trail',
      desc: 'Crisp golden-ivory swallow-feather wind gust streaks along dash vector.',
      size: [128, 72],
      origin: [64, 36],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_KIM_NHAN, seed: 402 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.48)
          // Three bold streamlined golden-ivory pixel wind gusts sweeping across 75% of canvas width.
          const lanes = [
            { y0: -14, amp: 6.5, phase: 0.0, thick: 5.0 },
            { y0: 1, amp: 5.0, phase: 1.4, thick: 6.8 },
            { y0: 15, amp: 6.0, phase: 2.8, thick: 4.5 },
          ]
          p.shade(-60, -32, 60, 32, (x, y, out) => {
            const nx = (x + 60) / 120
            const head = core.clamp(u * 1.15 + 0.48)
            const tail = core.clamp((u - 0.28) * 1.12)
            if (nx > head || nx < tail) return
            const seg = (nx - tail) / Math.max(0.12, head - tail)
            for (let li = 0; li < lanes.length; li += 1) {
              const ln = lanes[li]
              const cy = ln.y0 + Math.sin(nx * 5.8 - u * 5.5 + ln.phase) * ln.amp
              const halfT = ln.thick * Math.sin(Math.PI * core.clamp(seg)) * (1 - u * 0.28)
              const d = Math.abs(y - cy)
              if (d <= halfT) {
                const q = d / Math.max(0.5, halfT)
                out.c = q < 0.34 && seg > 0.35 ? C[6] : q < 0.72 ? C[5] : C[3]
                out.a = 0.98 * (1 - u * 0.22)
                return
              }
            }
          })
          // 6 bold tumbling swallow feathers riding the golden gust.
          for (let i = 0; i < 6; i += 1) {
            const fx = -46 + u * 54 + i * 16 - (i % 2) * 6
            const fy = -20 + i * 8 + Math.sin(u * 7.0 + i * 1.5) * 5.5
            const ang = -0.30 + Math.sin(u * 4.8 + i) * 0.48
            if (fx > -56 && fx < 56) {
              drawFeather(p, fx, fy, ang, 15.0 * (1 - u * 0.18), 4.2, C[6], C[4], C[1], 0.98 * (1 - u * 0.18))
            }
          }
          for (let i = 0; i < 8; i += 1) {
            const sx = -44 + ((i * 15 + u * 72) % 92)
            const sy = -20 + (i % 5) * 10
            p.dot(sx, sy, i % 2 === 0 ? C[6] : C[4], 0.9)
          }
        },
      }
    },
  }

  // --- 1C. Kim Nhan Cong: Dusty-Gold Landing Ripple (ground_flat) ---
  const kimNhanLand = {
    meta: {
      name: 'Than Phap Kim Nhan Cong Landing Ripple',
      desc: 'Clean dusty-gold landing ripple with settling golden swallow feathers.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_KIM_NHAN, dust: PAL_KIM_DUST, seed: 403 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const D = core.fit(o.dust, 5)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          const rOut = 19 + 22 * core.ease.outCubic(u)
          const thick = Math.max(2.6, 7.2 * (1 - u * 0.56))
          drawPixelRing(p, core, rOut, rOut - thick, u, D, 7.2, 8, u > 0.55 ? (u - 0.55) * 1.1 : 0, 0.96 * (1 - u * 0.30))
          const rGold = 13 + 16 * core.ease.outQuad(u)
          drawPixelRing(p, core, rGold, Math.max(2, rGold - 3.4 * (1 - u * 0.48)), u, C, 2.4, 5, u * 0.45, 0.94)
          // 4 settling swallow feathers around landing rim.
          for (let i = 0; i < 4; i += 1) {
            const ang = (i / 4) * core.TAU + 0.5 + u * 0.55
            const dist = 16 + 19 * core.ease.outQuad(u)
            drawFeather(p, Math.cos(ang) * dist, Math.sin(ang) * dist, ang + 0.9, 10.5 * (1 - u * 0.25), 3.0, C[6], C[4], C[2], 0.94 * (1 - u * 0.26))
          }
          for (let i = 0; i < 8; i += 1) {
            const ang = i * 0.78 + u * 0.8
            const dist = 16 + u * 24
            p.dot(Math.cos(ang) * dist, Math.sin(ang) * dist, D[4], 0.88)
          }
        },
      }
    },
  }

  // --- 2A. Nhat Vi Do Giang: Golden Reed-Leaf Water-Step Takeoff Ripple (ground_flat) ---
  const nhatViTakeoff = {
    meta: {
      name: 'Than Phap Nhat Vi Do Giang Takeoff',
      desc: 'Golden reed-leaf water-step takeoff ripple with river droplets.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_NHAT_VI, reed: PAL_REED_JADE, seed: 404 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.reed, 5)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          const r1 = 12 + 28 * core.ease.outCubic(u)
          drawPixelRing(p, core, r1, r1 - Math.max(2.6, 6.8 * (1 - u * 0.55)), u, C, 3.1, 8, u > 0.56 ? (u - 0.56) * 1.15 : 0, 0.98 * (1 - u * 0.26))
          const r2 = 7 + 19 * core.ease.outQuad(u)
          drawPixelRing(p, core, r2, Math.max(2, r2 - 3.2 * (1 - u * 0.4)), u, G, 6.5, 6, u * 0.42, 0.92)
          // Iconic floating single golden-jade river reed (Nhat Vi) skimming across water ring.
          const reedShift = -8 + u * 18
          drawReedLeaf(p, reedShift, 0, -0.16 + u * 0.12, 46 * (1 - u * 0.14), 6.2, C[6], G[3], G[1], 0.98 * (1 - u * 0.20))
          // Smaller reed slivers & golden water droplets.
          for (let i = 0; i < 4; i += 1) {
            const ang = (i / 4) * core.TAU + 0.4 + u * 0.6
            const d = 14 + u * 22
            drawReedLeaf(p, Math.cos(ang) * d, Math.sin(ang) * d, ang + 0.5, 11 * (1 - u * 0.25), 2.2, C[6], G[3], G[1], 0.90)
          }
          for (let i = 0; i < 8; i += 1) {
            const ang = i * 0.79 + u * 1.1
            const d = 14 + u * 26
            p.dot(Math.cos(ang) * d, Math.sin(ang) * d, i % 2 === 0 ? C[6] : G[4], 0.92)
          }
        },
      }
    },
  }

  // --- 2B. Nhat Vi Do Giang: Drifting Golden Reed-Blade Wind Streak (billboard) ---
  const nhatViReedStreak = {
    meta: {
      name: 'Than Phap Nhat Vi Do Giang Reed Wind Streak',
      desc: 'Saffron-gold reed-blade calligraphic wind streak across dash trajectory.',
      size: [128, 72],
      origin: [64, 36],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_NHAT_VI, reed: PAL_REED_JADE, seed: 405 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.reed, 5)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.44)
          // Primary arched monastic saffron-gold dash arc spanning 75% width + secondary reed-wind filament.
          p.shade(-60, -32, 60, 32, (x, y, out) => {
            const nx = (x + 60) / 120
            const head = core.clamp(u * 1.15 + 0.50)
            const tail = core.clamp((u - 0.28) * 1.12)
            if (nx > head || nx < tail) return
            const seg = (nx - tail) / Math.max(0.12, head - tail)
            const arcY = -Math.sin(nx * Math.PI) * 11 + Math.sin(nx * 5.0 - u * 4.5) * 2.5
            const halfW = 7.4 * Math.sin(Math.PI * core.clamp(seg)) * (1 - u * 0.24)
            const d1 = Math.abs(y - arcY)
            if (d1 <= halfW) {
              const q = d1 / Math.max(0.5, halfW)
              out.c = q < 0.34 ? C[6] : q < 0.70 ? C[4] : C[2]
              out.a = 0.98 * (1 - u * 0.18)
              return
            }
            const subY = arcY + 13 - nx * 4
            const d2 = Math.abs(y - subY)
            if (d2 <= halfW * 0.48) {
              out.c = seg > 0.45 ? C[5] : G[3]
              out.a = 0.94 * (1 - u * 0.22)
            }
          })
          // Gliding hero golden-jade reed blade leading the streak + 5 drifting reed leaves.
          const leadX = -26 + u * 56
          drawReedLeaf(p, leadX, -3, -0.06, 40 * (1 - u * 0.12), 5.6, C[6], G[3], G[1], 0.98)
          for (let i = 0; i < 5; i += 1) {
            const rx = -48 + ((i * 20 + u * 52) % 98)
            const ry = -18 + i * 9 + Math.cos(u * 5.5 + i) * 4
            drawReedLeaf(p, rx, ry, -0.22 + i * 0.14, 15.0, 2.8, C[6], C[4], G[2], 0.94 * (1 - u * 0.18))
          }
          for (let i = 0; i < 8; i += 1) {
            const sx = -44 + ((i * 14 + u * 70) % 92)
            const sy = -18 + (i % 4) * 11
            p.dot(sx, sy, i % 2 === 0 ? C[6] : C[4], 0.92)
          }
        },
      }
    },
  }

  // --- 2C. Nhat Vi Do Giang: Terrain-Conformed Golden Buddhist Reed-Swastika (Van Tu) Landing Ring ---
  const nhatViLandRing = {
    meta: {
      name: 'Than Phap Nhat Vi Do Giang Van Tu Landing Ring',
      desc: 'Golden Buddhist Van Tu swastika emblem inside expanding lotus-reed dharma shockwave.',
      size: [112, 112],
      origin: [56, 56],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: { palette: PAL_NHAT_VI, reed: PAL_REED_JADE, seed: 406 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.reed, 5)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.52)
          const pop = core.ease.outBack(Math.min(1, u / 0.24))
          const rOuter = 30 + 22 * core.ease.outCubic(u)
          const outerThick = Math.max(3.4, 9.8 * (1 - u * 0.52))
          const ringBreak = u > 0.58 ? (u - 0.58) * 1.25 : 0
          // Outer golden dharma shockwave ring (bold right at f0 impact so it frames the hero cleanly).
          drawPixelRing(p, core, rOuter, rOuter - outerThick, u, C, 8.2, 8, ringBreak, 0.98 * (1 - u * 0.24))
          // Inner lotus halo framing the Van Tu emblem.
          const rHalo = 21 + 10 * core.ease.outQuad(Math.min(1, u * 1.25))
          drawPixelRing(p, core, rHalo, rHalo - 3.6, u, C, 2.0, 8, u > 0.62 ? (u - 0.62) * 1.2 : 0, 0.96)
          // 8 golden-reed lotus petals radiating around the dharma ring.
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + u * 0.25
            const dist = rHalo - 1 + u * 6
            drawLotusPetal(p, Math.cos(ang) * dist, Math.sin(ang) * dist, ang, 11.5 * (1 - u * 0.26), 3.8, C[6], C[4], C[2], 0.95 * (1 - u * 0.26))
          }
          // Unmistakable central Buddhist Van Tu emblem (bold golden arms visible even around hero boots).
          const vanSpan = Math.min(22.5, 16.5 + 6.0 * pop)
          const shatter = u > 0.68 ? (u - 0.68) * 1.45 : 0
          drawBuddhistVanTu(p, vanSpan, 5.0, u * 0.16, C[6], C[4], C[3], 0.98 * (1 - u * 0.20), shatter)
          // Orbiting golden reed slivers & sparks.
          for (let i = 0; i < 4; i += 1) {
            const ang = (i / 4) * core.TAU + 0.35 + u * 0.7
            const d = rOuter - 2
            drawReedLeaf(p, Math.cos(ang) * d, Math.sin(ang) * d, ang + 1.1, 10, 2.2, C[6], G[3], G[1], 0.90 * (1 - u * 0.28))
          }
          for (let i = 0; i < 10; i += 1) {
            const ang = i * 0.628 + u * 0.9
            const d = 18 + u * 31
            p.dot(Math.cos(ang) * d, Math.sin(ang) * d, i % 2 === 0 ? C[6] : C[4], 0.92)
          }
        },
      }
    },
  }

  // --- 3A. The Van Tung: Taoist Azure-White Cloud-Scroll Step Puff (ground_flat & midair apex) ---
  const theVanTakeoff = {
    meta: {
      name: 'Than Phap The Van Tung Cloud Scroll Step',
      desc: 'Taoist azure-white auspicious cloud-scroll puff underfoot and at midair apex.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_THE_VAN, seed: 407 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const rRing = 11 + 25 * core.ease.outCubic(u)
          drawPixelRing(p, core, rRing, rRing - Math.max(2.4, 5.8 * (1 - u * 0.55)), u, C, 5.4, 6, u > 0.55 ? (u - 0.55) * 1.1 : 0, 0.94 * (1 - u * 0.28))
          // 5 curling Taoist auspicious cloud-scroll lobes (Van Van) unfurling symmetrically.
          for (let i = 0; i < 5; i += 1) {
            const ang = (i / 5) * core.TAU + u * 0.42
            const dist = 10 + 18 * core.ease.outQuad(u)
            const rad = (9.2 - u * 3.4) * (i % 2 === 0 ? 1.05 : 0.88)
            drawCloudScrollLobe(p, Math.cos(ang) * dist, Math.sin(ang) * dist, ang + 0.6, rad, C[6], C[4], C[1], 0.96 * (1 - u * 0.24))
          }
          // Crisp azure wind droplets.
          for (let i = 0; i < 8; i += 1) {
            const ang = i * 0.78 + u * 1.2
            const d = 14 + u * 26
            p.dot(Math.cos(ang) * d, Math.sin(ang) * d, i % 2 === 0 ? C[6] : C[3], 0.90)
          }
        },
      }
    },
  }

  // --- 3B. The Van Tung: Spiraling Sumi-e Ink-Cloud Wind Arc (billboard) ---
  const theVanCloudArc = {
    meta: {
      name: 'Than Phap The Van Tung Ink Cloud Arc',
      desc: 'Spiraling sumi-e ink-cloud wind arc replacing legacy 3D vd_luu_van_glide ribbons.',
      size: [128, 76],
      origin: [64, 38],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_THE_VAN, seed: 408 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.48)
          // Intertwining double-helix azure-white & deep sumi-indigo wind ribbons spanning 78% width.
          p.shade(-60, -34, 60, 34, (x, y, out) => {
            const nx = (x + 60) / 120
            const head = core.clamp(u * 1.15 + 0.52)
            const tail = core.clamp((u - 0.28) * 1.12)
            if (nx > head || nx < tail) return
            const seg = (nx - tail) / Math.max(0.12, head - tail)
            const env = Math.sin(Math.PI * core.clamp(seg)) * (1 - u * 0.22)
            const yA = Math.sin(nx * core.TAU * 1.15 - u * 5.0) * 13.5 - 3
            const yB = -Math.sin(nx * core.TAU * 1.15 - u * 5.0 + 0.8) * 12.0 + 4
            const wA = 6.6 * env
            const wB = 5.2 * env
            const dA = Math.abs(y - yA)
            if (dA <= wA) {
              const q = dA / Math.max(0.5, wA)
              out.c = q < 0.36 ? C[6] : q < 0.72 ? C[4] : C[2]
              out.a = 0.98
              return
            }
            const dB = Math.abs(y - yB)
            if (dB <= wB) {
              const q = dB / Math.max(0.5, wB)
              out.c = q < 0.38 ? C[5] : q < 0.74 ? C[3] : C[1]
              out.a = 0.94
            }
          })
          // 5 bold curling cloud-scroll tufts riding the spiraling ink arc.
          for (let i = 0; i < 5; i += 1) {
            const cx = -44 + u * 48 + i * 19
            if (cx < -54 || cx > 54) continue
            const cy = Math.sin(((cx + 60) / 120) * core.TAU * 1.15 - u * 5.0) * 12
            drawCloudScrollLobe(p, cx, cy, -0.25 + i * 0.3, 8.2 * (1 - u * 0.22), C[6], C[4], C[1], 0.96)
          }
          for (let i = 0; i < 8; i += 1) {
            const sx = -44 + ((i * 15 + u * 64) % 92)
            const sy = -20 + (i % 5) * 10
            p.dot(sx, sy, i % 2 === 0 ? C[6] : C[3], 0.88)
          }
        },
      }
    },
  }

  // --- 3C. The Van Tung: Gentle Azure Cloud-Ring Touchdown (ground_flat) ---
  const theVanLand = {
    meta: {
      name: 'Than Phap The Van Tung Cloud Ring Touchdown',
      desc: 'Gentle Taoist azure cloud-scroll touchdown ring.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_THE_VAN, seed: 409 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          const rOut = 10 + 27 * core.ease.outCubic(u)
          drawPixelRing(p, core, rOut, rOut - Math.max(2.2, 5.4 * (1 - u * 0.56)), u, C, 9.1, 6, u > 0.52 ? (u - 0.52) * 1.15 : 0, 0.94 * (1 - u * 0.28))
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * core.TAU + 0.3 + u * 0.35
            const dist = 12 + 20 * core.ease.outQuad(u)
            drawCloudScrollLobe(p, Math.cos(ang) * dist, Math.sin(ang) * dist, ang + 1.1, 7.6 * (1 - u * 0.32), C[6], C[4], C[1], 0.94 * (1 - u * 0.26))
          }
          for (let i = 0; i < 8; i += 1) {
            const ang = i * 0.78 - u * 0.9
            const d = 15 + u * 24
            p.dot(Math.cos(ang) * d, Math.sin(ang) * d, C[6], 0.88)
          }
        },
      }
    },
  }

  // --- 4A. Lang Ba Vi Bo: Jade-Cyan Pixel Water-Ripple & Bagua 8-Trigram Step Seal (ground_flat) ---
  const langBaTrigramStep = {
    meta: {
      name: 'Than Phap Lang Ba Vi Bo Bagua Water Step',
      desc: 'Jade-cyan pixel water ripples with authentic Bagua 8-trigram step seal.',
      size: [112, 112],
      origin: [56, 56],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: { palette: PAL_LANG_BA, seed: 410 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.52)
          const rot = u * 0.28
          // Outer expanding scalloped water-step ripple.
          const rOuter = 16 + 33 * core.ease.outCubic(u)
          const breakOuter = u > 0.58 ? (u - 0.58) * 1.2 : 0
          drawPixelRing(p, core, rOuter, rOuter - Math.max(2.6, 6.8 * (1 - u * 0.55)), u, C, 4.4, 8, breakOuter, 0.98 * (1 - u * 0.24))
          // Inner octagonal water-seal ring cradling the 8 trigrams.
          const rInner = 11 + 8 * core.ease.outQuad(Math.min(1, u * 1.4))
          drawPixelRing(p, core, rInner, rInner - 2.6, u, C, 1.2, 8, u > 0.65 ? (u - 0.65) * 1.1 : 0, 0.94)
          // Crisp central water-lotus droplet core.
          if (u < 0.78) {
            for (let i = 0; i < 4; i += 1) {
              const ang = rot + (i * Math.PI) / 2
              drawLotusPetal(p, Math.cos(ang) * 3, Math.sin(ang) * 3, ang, 7.5 * (1 - u * 0.35), 2.8, C[6], C[4], C[2], 0.94)
            }
          }
          // Authentic 8 pixel Bagua trigrams arranged in a crisp ring!
          const triR = 23 + 9 * core.ease.outQuad(u)
          const erode = u > 0.66 ? (u - 0.66) * 1.35 : 0
          drawBaguaTrigrams(p, triR, 11.5, 2.1, 1.3, rot, C[6], C[4], 0.98 * (1 - u * 0.20), erode)
          // Sparkling aqua water-foam droplets around perimeter.
          for (let i = 0; i < 12; i += 1) {
            const ang = i * 0.523 + u * 0.85
            const d = 16 + u * 33 + (i % 2) * 3
            p.dot(Math.cos(ang) * d, Math.sin(ang) * d, i % 2 === 0 ? C[6] : C[4], 0.92)
          }
        },
      }
    },
  }

  // --- 4B. Lang Ba Vi Bo: Watery Cyan-Silver Pixel Lotus-Mist Mirage Dash Burst (billboard) ---
  const langBaMirageBurst = {
    meta: {
      name: 'Than Phap Lang Ba Vi Bo Lotus Mist Mirage Burst',
      desc: 'Cyan-silver pixel water-lotus and mist mirage burst on dash launch.',
      size: [112, 88],
      origin: [56, 44],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_LANG_BA, seed: 411 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          // Side-view watery cyan-silver crescent mist burst + blooming upright lotus petals (non-ring billboard!).
          p.shade(-52, -38, 52, 38, (x, y, out) => {
            const r = Math.hypot(x * 0.88, y * 1.05)
            const ang = Math.atan2(y, x)
            // Sweeping upward/forward water-mist crescent arc opening toward +X.
            if (Math.abs(ang) > 2.15) return
            const rOut = 16 + 29 * core.ease.outCubic(u) + Math.sin(ang * 5 - u * 4) * 2.6
            const thick = Math.max(3.2, 10.5 * (1 - u * 0.54)) * Math.cos(ang * 0.42)
            if (r > rOut || r < rOut - thick) return
            if (u > 0.56 && Math.sin(ang * 9 + r * 0.35) < (u - 0.56) * 1.5) return
            const q = (rOut - r) / Math.max(1, thick)
            out.c = q < 0.30 ? C[6] : q < 0.66 ? C[4] : C[2]
            out.a = 0.98 * (1 - u * 0.22)
          })
          // Blossoming upright water-lotus fan (5 asymmetric petals rising cleanly).
          const petalAngles = [-2.25, -1.78, -1.32, -0.82, -0.35]
          for (let i = 0; i < petalAngles.length; i += 1) {
            const ang = petalAngles[i] + u * 0.22
            const dist = 6 + 22 * core.ease.outQuad(u) + (i % 2) * 3
            drawLotusPetal(p, Math.cos(ang) * dist, 10 + Math.sin(ang) * dist, ang, 17.5 * (1 - u * 0.24), 5.6 * (1 - u * 0.20), C[6], C[4], C[2], 0.98 * (1 - u * 0.20))
          }
          // Inner swirling silver-aqua star glint & mist droplets.
          if (u < 0.65) {
            core.sparkle(p, 2, 4, 14 * (1 - u / 0.65), C[6], C[4], 0.5)
          }
          for (let i = 0; i < 14; i += 1) {
            const ang = -2.4 + (i / 13) * 3.8 + u * 0.5
            const rx = 14 + u * 35
            const ry = 12 + u * 26
            p.dot(Math.cos(ang) * rx, Math.sin(ang) * ry, i % 2 === 0 ? C[6] : C[4], 0.94)
          }
        },
      }
    },
  }

  // --- 4C. Lang Ba Vi Bo: Shimmering Water-Droplet & Mist Exit Trail (billboard) ---
  const langBaRippleTrail = {
    meta: {
      name: 'Than Phap Lang Ba Vi Bo Water Droplet Trail',
      desc: 'Shimmering jade-cyan pixel water-wave and droplet mirage exit trail.',
      size: [128, 72],
      origin: [64, 36],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_LANG_BA, seed: 412 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.48)
          // Twin shimmering jade-cyan wave crests spanning 78% of canvas width.
          p.shade(-60, -32, 60, 32, (x, y, out) => {
            const nx = (x + 60) / 120
            const head = core.clamp(u * 1.15 + 0.50)
            const tail = core.clamp((u - 0.28) * 1.12)
            if (nx > head || nx < tail) return
            const seg = (nx - tail) / Math.max(0.12, head - tail)
            const env = Math.sin(Math.PI * core.clamp(seg)) * (1 - u * 0.22)
            const y1 = Math.sin(nx * core.TAU * 1.4 - u * 6.0) * 10.5 - 5
            const y2 = Math.cos(nx * core.TAU * 1.25 - u * 5.0) * 9.5 + 7
            const d1 = Math.abs(y - y1)
            if (d1 <= 6.4 * env) {
              const q = d1 / Math.max(0.5, 6.4 * env)
              out.c = q < 0.36 ? C[6] : q < 0.72 ? C[4] : C[2]
              out.a = 0.98
              return
            }
            const d2 = Math.abs(y - y2)
            if (d2 <= 4.8 * env) {
              const q = d2 / Math.max(0.5, 4.8 * env)
              out.c = q < 0.38 ? C[5] : C[3]
              out.a = 0.94
            }
          })
          // Floating water-lotus mist petals & diamond sparkles.
          for (let i = 0; i < 6; i += 1) {
            const dx = -46 + u * 54 + i * 16
            if (dx < -56 || dx > 56) continue
            const dy = -18 + (i % 3) * 16 + Math.sin(u * 6.5 + i * 1.4) * 5.0
            drawLotusPetal(p, dx, dy, -0.28 + i * 0.18, 11.5 * (1 - u * 0.20), 3.6, C[6], C[4], C[2], 0.95)
          }
          for (let i = 0; i < 12; i += 1) {
            const sx = -48 + ((i * 11 + u * 74) % 98)
            const sy = -22 + (i % 6) * 8.5
            p.dot(sx, sy, i % 2 === 0 ? C[6] : C[4], 0.92)
          }
        },
      }
    },
  }

  return [
    { id: 'combat/tp-kim-nhan-takeoff', name: 'Than Phap Kim Nhan Cong Takeoff', sheet: 'tp_kim_nhan_takeoff.webp', mod: kimNhanTakeoff, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [28, 20, 12] },
    { id: 'combat/tp-kim-nhan-trail', name: 'Than Phap Kim Nhan Cong Trail', sheet: 'tp_kim_nhan_trail.webp', mod: kimNhanTrail, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [28, 20, 12] },
    { id: 'combat/tp-kim-nhan-land', name: 'Than Phap Kim Nhan Cong Land', sheet: 'tp_kim_nhan_land.webp', mod: kimNhanLand, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [28, 20, 12] },
    { id: 'combat/tp-nhat-vi-takeoff', name: 'Than Phap Nhat Vi Do Giang Takeoff', sheet: 'tp_nhat_vi_takeoff.webp', mod: nhatViTakeoff, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 16, 10] },
    { id: 'combat/tp-nhat-vi-reed-streak', name: 'Than Phap Nhat Vi Do Giang Reed Streak', sheet: 'tp_nhat_vi_reed_streak.webp', mod: nhatViReedStreak, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 16, 10] },
    { id: 'combat/tp-nhat-vi-land-ring', name: 'Than Phap Nhat Vi Do Giang Van Tu Land Ring', sheet: 'tp_nhat_vi_land_ring.webp', mod: nhatViLandRing, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 16, 10] },
    { id: 'combat/tp-the-van-takeoff', name: 'Than Phap The Van Tung Takeoff', sheet: 'tp_the_van_takeoff.webp', mod: theVanTakeoff, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [18, 27, 38] },
    { id: 'combat/tp-the-van-cloud-arc', name: 'Than Phap The Van Tung Cloud Arc', sheet: 'tp_the_van_cloud_arc.webp', mod: theVanCloudArc, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [18, 27, 38] },
    { id: 'combat/tp-the-van-land', name: 'Than Phap The Van Tung Land', sheet: 'tp_the_van_land.webp', mod: theVanLand, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [18, 27, 38] },
    { id: 'combat/tp-lang-ba-trigram-step', name: 'Than Phap Lang Ba Vi Bo Bagua Step', sheet: 'tp_lang_ba_trigram_step.webp', mod: langBaTrigramStep, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 29, 36] },
    { id: 'combat/tp-lang-ba-mirage-burst', name: 'Than Phap Lang Ba Vi Bo Mirage Burst', sheet: 'tp_lang_ba_mirage_burst.webp', mod: langBaMirageBurst, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 29, 36] },
    { id: 'combat/tp-lang-ba-ripple-trail', name: 'Than Phap Lang Ba Vi Bo Ripple Trail', sheet: 'tp_lang_ba_ripple_trail.webp', mod: langBaRippleTrail, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 29, 36] },
  ]
}

function renderPixelfxModule(core, spec) {
  const { mod, opts, frameCount, fps, cols, selOutInk = null } = spec
  const [w, h] = mod.meta.size
  const [ox, oy] = mod.meta.origin
  const bare = core.createFrame(w, h)
  const inst = core.createFx(mod, { x: ox, y: oy, ...opts })
  const rows = Math.ceil(frameCount / cols)
  const frames = []
  for (let i = 0; i < frameCount; i += 1) {
    if (i > 0) inst.update(1 / fps)
    core.clearFrame(bare)
    inst.draw(bare)
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0)
    quantizeBinaryBayerAlpha(rgba, w, h)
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
    'def cell_h_for(item): return 74 if item["h"] <= 80 else 96',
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

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-tp4-cs-'))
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
  const allSpecs = createThanPhapSpecs(core)

  fs.mkdirSync(FX_DIR, { recursive: true })
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true })

  const newManifestEntries = []
  const rendered = []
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
    rendered.push({ spec, w: r.w, h: r.h, frames: r.frames, bytes })
    console.log(`[BAKED] ${spec.id} -> ${spec.sheet} (${r.w}x${r.h}, ${spec.frameCount}F, ${bytes} B)`)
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

  const csPath = path.join(ARTIFACT_DIR, 'slice_d_contact_than_phap.png')
  buildContactSheet(
    pythonBin,
    'HKH SLICE D: ALL 4 [SPACE] THAN PHAP HD-2D 16 FPS PIXEL FLIPBOOKS (KIM NHAN, NHAT VI, THE VAN, LANG BA)',
    rendered,
    csPath,
  )
  console.log(`[OK] Baked ${allSpecs.length} Slice D Than Phap sheets (${(totalBytes / 1024).toFixed(1)} KB total), manifest count=${nextEffects.length}`)
  console.log(`[CS] ${csPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
