#!/usr/bin/env node
// Bake all Step 1 HD-2D lossless WebP assets for the 9-Point Visual & Combat VFX Polish Pass:
//   - Auras: aura_giang_ho_bac_minh_than_cong.webp (Solo vortex), aura_giang_ho_bac_minh_fusion.webp (Fused Cuu Cung + 64-Hex)
//   - FX (Bich Hai): gh_bich_hai_wave_proj.webp, gh_bich_hai_3rd_wave_proj.webp, gh_bich_hai_wave_explode.webp,
//                    gh_bich_hai_tide.webp, gh_bich_hai_blossom_tide.webp, gh_bich_hai_blossom_crest.webp
//   - FX (Vi Da):    tl_staff_vi_da.webp (112x176 padded >=12% top/bot margin, zero clipping)
//   - FX (Palms):    tl_dai_luc_sky_palm.webp, tl_palm_air_shockwave.webp,
//                    tl_dai_luc_ground_crater.webp, tl_sky_buddha_crater.webp
//   - FX (Tam Gioi): tl_tam_gioi_detonate_ring.webp (6-spoked Luc Dao Luan Hoi Samsara wheel)

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { renderCanvas2dPolishSheets } from './bake_polish_9pt_canvas2d.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const AURA_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'auras')
const FX_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'fx')
const MANIFEST_PATH = path.join(FX_DIR, 'fx-manifest.json')
const CONTACT_AURAS = path.join(REPO_ROOT, 'test-results', 'polish-9pt', 'contact_bac_minh_auras.png')
const CONTACT_FX = path.join(REPO_ROOT, 'test-results', 'polish-9pt', 'contact_polish_9pt_fx.png')

const W = 256
const H = 256
const CX = 128
const CY = 128
const TWO_PI = Math.PI * 2
const BAGUA_TRIGRAMS = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
]
const LO_SHU_SEQUENCE = [
  { gx: 0, gy: 1 }, { gx: 1, gy: -1 }, { gx: -1, gy: 0 },
  { gx: -1, gy: -1 }, { gx: 0, gy: 0 }, { gx: 1, gy: 1 },
  { gx: 1, gy: 0 }, { gx: -1, gy: 1 }, { gx: 0, gy: -1 },
]

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function smoothstep(e0, e1, x) {
  if (Math.abs(e1 - e0) < 1e-6) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
function fract(x) { return x - Math.floor(x) }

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
    raw[y * (1 + w * 4)] = 0
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (1 + w * 4) + 1)
  }
  const ihdr = Buffer.allocUnsafe(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 7 })), chunk('IEND', Buffer.alloc(0))])
}

function writeLosslessWebpBatch(items) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-p9-webp-'))
  try {
    const meta = []
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i]
      const pngPath = path.join(tmpDir, `${i}.png`)
      fs.writeFileSync(pngPath, encodePNG(it.w, it.h, it.rgba))
      meta.push({ pngPath, outPath: it.outPath })
    }
    const metaPath = path.join(tmpDir, 'meta.json')
    fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8')
    const py = 'import json,os,sys\nfrom PIL import Image\nfor it in json.load(open(sys.argv[1],encoding="utf-8")):\n  im=Image.open(it["pngPath"]).convert("RGBA")\n  os.makedirs(os.path.dirname(it["outPath"]),exist_ok=True)\n  im.save(it["outPath"],"WEBP",lossless=True,quality=100,method=6)\n  print(os.path.basename(it["outPath"]), os.path.getsize(it["outPath"]))\n'
    const res = spawnSync('python', ['-c', py, metaPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`WebP batch encode failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax; const vy = by - ay
  const wx = px - ax; const wy = py - ay
  const lenSq = vx * vx + vy * vy
  const t = lenSq > 1e-6 ? clamp01((wx * vx + wy * vy) / lenSq) : 0
  return { dist: Math.hypot(px - (ax + vx * t), py - (ay + vy * t)), t }
}

function createFlowCanvas() {
  const inkBuf = new Float32Array(W * H)
  const condBuf = new Float32Array(W * H)
  const phaseBuf = new Float32Array(W * H)
  const weightBuf = new Float32Array(W * H)
  const alphaBuf = new Float32Array(W * H)

  function stamp(x, y, ink, cond, phase, alpha, weight = 1) {
    if (x < 2 || x >= W - 2 || y < 2 || y >= H - 2) return
    const idx = y * W + x
    if (ink > inkBuf[idx]) inkBuf[idx] = ink
    if (cond > condBuf[idx]) condBuf[idx] = cond
    if (alpha > alphaBuf[idx]) alphaBuf[idx] = alpha
    if (weight >= weightBuf[idx]) {
      phaseBuf[idx] = fract(phase)
      weightBuf[idx] = weight
    }
  }
  function strokeSegment(ax, ay, bx, by, inkHW, condHW, ph0, ph1, weight = 3) {
    const pad = Math.ceil(inkHW) + 2
    const minX = Math.max(2, Math.floor(Math.min(ax, bx)) - pad)
    const maxX = Math.min(W - 3, Math.ceil(Math.max(ax, bx)) + pad)
    const minY = Math.max(2, Math.floor(Math.min(ay, by)) - pad)
    const maxY = Math.min(H - 3, Math.ceil(Math.max(ay, by)) + pad)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const { dist, t } = distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by)
        if (dist > inkHW + 0.9) continue
        const inkM = 1 - smoothstep(Math.max(0.2, inkHW - 0.75), inkHW + 0.75, dist)
        const condM = condHW > 0.15 ? 1 - smoothstep(Math.max(0.1, condHW - 0.65), condHW + 0.65, dist) : 0
        stamp(x, y, inkM, condM, ph0 + (ph1 - ph0) * t, Math.max(inkM, condM), weight + condM)
      }
    }
  }
  function strokePolyline(pts, inkHW, condHW, phStart, phEnd, weight = 3, closed = false, widthFn = null) {
    const segCount = closed ? pts.length : pts.length - 1
    let totalLen = 0; const lens = []
    for (let i = 0; i < segCount; i += 1) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]); lens.push(l); totalLen += l
    }
    if (totalLen < 1e-4) return
    let acc = 0
    for (let i = 0; i < segCount; i += 1) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length]
      const u0 = acc / totalLen; const u1 = (acc + lens[i]) / totalLen; acc += lens[i]
      const wScale = widthFn ? widthFn((u0 + u1) * 0.5) : 1
      strokeSegment(a[0], a[1], b[0], b[1], inkHW * wScale, condHW * wScale, phStart + (phEnd - phStart) * u0, phStart + (phEnd - phStart) * u1, weight)
    }
  }
  function strokeRing(radius, inkHW, condHW, dir = 1, phaseOffset = 0, weight = 3) {
    const rMin = Math.max(0, radius - inkHW - 2); const rMax = radius + inkHW + 2
    for (let y = Math.max(2, Math.floor(CY - rMax)); y <= Math.min(H - 3, Math.ceil(CY + rMax)); y += 1) {
      for (let x = Math.max(2, Math.floor(CX - rMax)); x <= Math.min(W - 3, Math.ceil(CX + rMax)); x += 1) {
        const dx = x + 0.5 - CX; const dy = y + 0.5 - CY; const r = Math.hypot(dx, dy)
        if (r < rMin || r > rMax) continue
        const d = Math.abs(r - radius); if (d > inkHW + 0.9) continue
        const inkM = 1 - smoothstep(Math.max(0.2, inkHW - 0.75), inkHW + 0.75, d)
        const condM = condHW > 0.15 ? 1 - smoothstep(Math.max(0.1, condHW - 0.65), condHW + 0.65, d) : 0
        const angPh = fract(Math.atan2(dy, dx) / TWO_PI + 1)
        const ph = dir >= 0 ? fract(angPh + phaseOffset) : fract(1 - angPh + phaseOffset)
        stamp(x, y, inkM, condM, ph, Math.max(inkM, condM), weight + condM)
      }
    }
  }
  function stampNode(nx, ny, outerR, innerR, phase, shape = 'circle', weight = 6) {
    const pad = Math.ceil(outerR) + 2
    for (let y = Math.max(2, Math.floor(ny - pad)); y <= Math.min(H - 3, Math.ceil(ny + pad)); y += 1) {
      for (let x = Math.max(2, Math.floor(nx - pad)); x <= Math.min(W - 3, Math.ceil(nx + pad)); x += 1) {
        const dx = x + 0.5 - nx; const dy = y + 0.5 - ny
        const d = shape === 'diamond' ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy)
        if (d > outerR + 1.1) continue
        const inkM = 1 - smoothstep(outerR - 0.85, outerR + 0.85, d)
        const condM = 1 - smoothstep(innerR - 0.75, innerR + 0.75, d)
        stamp(x, y, inkM, condM, phase, Math.max(inkM, condM), weight + condM)
      }
    }
  }
  function toRgba() {
    const rgba = new Uint8ClampedArray(W * H * 4)
    for (let i = 0; i < W * H; i += 1) {
      const a = clamp01(alphaBuf[i]); if (a <= 0.01) continue
      rgba[i * 4] = Math.round(clamp01(inkBuf[i]) * 255)
      rgba[i * 4 + 1] = Math.round(clamp01(condBuf[i]) * 255)
      rgba[i * 4 + 2] = Math.round(clamp01(phaseBuf[i]) * 255)
      rgba[i * 4 + 3] = Math.round(a * 255)
    }
    return rgba
  }
  return { stamp, strokeSegment, strokePolyline, strokeRing, stampNode, toRgba }
}

function drawOuterBacMinhHexArray(c) {
  const R_INNER_SEAM = 65.5
  const R_WAVE_MID = 72.5
  const R_HEX_INNER = 78.5
  const R_HEX_OUTER = 104.0
  const R_GRAND_IN = 109.5
  const R_GRAND_OUT = 120.5

  c.strokeRing(R_INNER_SEAM, 4.0, 2.1, -1, 0.0, 5)
  c.strokeRing(R_GRAND_IN, 3.2, 1.6, -1, 0.25, 4)
  c.strokeRing(R_GRAND_OUT, 4.6, 2.3, 1, 0.0, 5)

  const wavePts = []
  for (let i = 0; i < 128; i += 1) {
    const a = (i / 128) * TWO_PI
    const r = R_WAVE_MID + Math.sin(a * 16) * 2.7
    wavePts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r])
  }
  c.strokePolyline(wavePts, 2.2, 1.1, 0, 1, 4, true)

  for (let hi = 0; hi < 64; hi += 1) {
    const a = (hi / 64) * TWO_PI
    const ca = Math.cos(a); const sa = Math.sin(a); const tx = -sa; const ty = ca
    const ph = hi / 64
    const code = (hi * 29 + 11) & 63
    for (let bit = 0; bit < 6; bit += 1) {
      const rBar = R_HEX_INNER + bit * ((R_HEX_OUTER - R_HEX_INNER) / 5.2)
      const halfSpan = 1.95 + (bit / 5) * 0.72
      const solid = ((code >> bit) & 1) === 1
      if (solid) {
        c.strokeSegment(CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan, CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan, 1.1, 0.56, ph, ph + 0.015, 3.5)
      } else {
        const gap = 0.7
        c.strokeSegment(CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan, CX + ca * rBar - tx * gap, CY + sa * rBar - ty * gap, 1.1, 0.56, ph, ph + 0.008, 3.5)
        c.strokeSegment(CX + ca * rBar + tx * gap, CY + sa * rBar + ty * gap, CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan, 1.1, 0.56, ph + 0.008, ph + 0.015, 3.5)
      }
    }
  }

  for (let k = 0; k < 8; k += 1) {
    const aOct = k * (Math.PI / 4) + Math.PI / 8
    const ph = k / 8
    c.stampNode(CX + Math.cos(aOct) * R_INNER_SEAM, CY + Math.sin(aOct) * R_INNER_SEAM, 4.8, 2.6, ph, 'diamond', 7)
    c.strokeSegment(CX + Math.cos(aOct) * R_GRAND_IN, CY + Math.sin(aOct) * R_GRAND_IN, CX + Math.cos(aOct) * 124.5, CY + Math.sin(aOct) * 124.5, 3.4, 1.7, ph, ph + 0.06, 6)
    c.stampNode(CX + Math.cos(aOct) * R_GRAND_OUT, CY + Math.sin(aOct) * R_GRAND_OUT, 5.2, 2.8, ph, 'diamond', 7)
    const aCard = k * (Math.PI / 4)
    c.strokeSegment(CX + Math.cos(aCard) * R_GRAND_IN, CY + Math.sin(aCard) * R_GRAND_IN, CX + Math.cos(aCard) * 124.0, CY + Math.sin(aCard) * 124.0, 2.6, 1.3, fract(1 - ph), fract(1 - ph + 0.05), 5.5)
  }
}

// Item 1a: Solo Bac Minh - Full-disc North-Sea black-and-white inward vortex absorption core
function bakeBacMinhSolo() {
  const c = createFlowCanvas()
  drawOuterBacMinhHexArray(c)
  c.strokeRing(58.5, 2.6, 1.25, 1, 0.125, 4)
  c.strokeRing(20.5, 3.0, 1.5, -1, 0.5, 5)
  // 8 inward-curving North-Sea spiral siphon conduits drawing qi inward from r=62 down to r=20
  const armCount = 8
  const segs = 28
  for (let arm = 0; arm < armCount; arm += 1) {
    const baseAng = (arm / armCount) * TWO_PI
    const pts = []
    for (let s = 0; s <= segs; s += 1) {
      const u = s / segs
      const r = 62.5 - u * 42.0
      const twist = Math.pow(u, 1.12) * 1.45
      pts.push([CX + Math.cos(baseAng + twist) * r, CY + Math.sin(baseAng + twist) * r])
    }
    c.strokePolyline(pts, 3.1, 1.55, 0.0, 0.85, 5, false, (u) => 1.0 - u * 0.35)
  }
  return c.toRgba()
}

function evalTaijiSide(nx, ny, rotRad, eyeRadius = 0.22) {
  const cs = Math.cos(rotRad); const sn = Math.sin(rotRad)
  const rx = nx * cs - ny * sn; const ry = nx * sn + ny * cs
  const dTop = Math.hypot(rx, ry + 0.5); const dBot = Math.hypot(rx, ry - 0.5)
  if (dTop < eyeRadius) return -1
  if (dBot < eyeRadius) return 1
  if (dTop < 0.5) return 1
  if (dBot < 0.5) return -1
  return rx >= 0 ? 1 : -1
}

// Item 1b: Fused Bac Minh + Lang Ba Cuu Cung - 64-Hex outer + Cuu Cung Bagua octagon nested cleanly inside
function bakeBacMinhFusion() {
  const c = createFlowCanvas()
  drawOuterBacMinhHexArray(c)

  // Compact nested Bagua Octagon at R=52 (rNorm=0.406 -> meets FLOW_SEAL_FRAG bridge glow!)
  const R_OCT = 52.0
  for (let k = 0; k < 8; k += 1) {
    const a0 = k * (Math.PI / 4) + Math.PI / 8
    const a1 = (k + 1) * (Math.PI / 4) + Math.PI / 8
    const ax = CX + Math.cos(a0) * R_OCT; const ay = CY + Math.sin(a0) * R_OCT
    const bx = CX + Math.cos(a1) * R_OCT; const by = CY + Math.sin(a1) * R_OCT
    c.strokeSegment(ax, ay, bx, by, 3.0, 1.5, k / 8, (k + 1) / 8, 4.5)
    // Spokes connecting inner Cuu Cung octagon vertices straight into Bac Minh inner clasps (R=65.5)
    c.strokeSegment(ax, ay, CX + Math.cos(a0) * 65.5, CY + Math.sin(a0) * 65.5, 2.4, 1.2, k / 8, k / 8 + 0.06, 5)
  }

  // 8 Delicate Bagua Trigrams orbiting inside r=54..61
  for (let ti = 0; ti < 8; ti += 1) {
    const a0 = (ti * Math.PI) / 4
    const pattern = BAGUA_TRIGRAMS[ti]
    const cosA = Math.cos(a0); const sinA = Math.sin(a0); const tx = -sinA; const ty = cosA
    const basePh = ti / 8
    for (let b = 0; b < 3; b += 1) {
      const rBar = 54.0 + b * 2.5
      const halfSpan = 6.8
      if (pattern[b] === 0) {
        c.strokeSegment(CX + cosA * rBar - tx * halfSpan, CY + sinA * rBar - ty * halfSpan, CX + cosA * rBar - tx * 1.6, CY + sinA * rBar - ty * 1.6, 1.15, 0.58, basePh, basePh + 0.04, 3)
        c.strokeSegment(CX + cosA * rBar + tx * 1.6, CY + sinA * rBar + ty * 1.6, CX + cosA * rBar + tx * halfSpan, CY + sinA * rBar + ty * halfSpan, 1.15, 0.58, basePh + 0.04, basePh + 0.08, 3)
      } else {
        c.strokeSegment(CX + cosA * rBar - tx * halfSpan, CY + sinA * rBar - ty * halfSpan, CX + cosA * rBar + tx * halfSpan, CY + sinA * rBar + ty * halfSpan, 1.15, 0.58, basePh, basePh + 0.08, 3)
      }
    }
  }

  // 3x3 Cuu Cung Square Grid (S=32 -> cell=21.3)
  const S = 32; const C = 10.67; const CELL = 21.33
  c.strokeSegment(CX - S, CY - S, CX + S, CY - S, 3.0, 1.5, 0.00, 0.25, 5)
  c.strokeSegment(CX + S, CY - S, CX + S, CY + S, 3.0, 1.5, 0.25, 0.50, 5)
  c.strokeSegment(CX + S, CY + S, CX - S, CY + S, 3.0, 1.5, 0.50, 0.75, 5)
  c.strokeSegment(CX - S, CY + S, CX - S, CY - S, 3.0, 1.5, 0.75, 1.00, 5)
  c.strokeSegment(CX - C, CY - S, CX - C, CY + S, 2.4, 1.2, 0.08, 0.58, 4.5)
  c.strokeSegment(CX + C, CY + S, CX + C, CY - S, 2.4, 1.2, 0.33, 0.83, 4.5)
  c.strokeSegment(CX - S, CY - C, CX + S, CY - C, 2.4, 1.2, 0.58, 1.08, 4.5)
  c.strokeSegment(CX + S, CY + C, CX - S, CY + C, 2.4, 1.2, 0.83, 1.33, 4.5)

  // Lo Shu 1->9 Nine Palaces winding conduit + 8 outer star nodes
  for (let i = 0; i < LO_SHU_SEQUENCE.length - 1; i += 1) {
    const a = LO_SHU_SEQUENCE[i]; const b = LO_SHU_SEQUENCE[i + 1]
    c.strokeSegment(CX + a.gx * CELL, CY + a.gy * CELL, CX + b.gx * CELL, CY + b.gy * CELL, 1.75, 0.88, i / 8, (i + 1) / 8, 5.5)
  }
  for (let i = 0; i < LO_SHU_SEQUENCE.length; i += 1) {
    const n = LO_SHU_SEQUENCE[i]; if (n.gx === 0 && n.gy === 0) continue
    c.stampNode(CX + n.gx * CELL, CY + n.gy * CELL, 4.8, 2.6, i / 8, 'diamond', 6.2)
  }

  // Center Pure B&W Taiji Eye (R=9.0)
  const R_TJ = 9.0
  for (let oy = -12; oy <= 12; oy += 1) {
    for (let ox = -12; ox <= 12; ox += 1) {
      const r = Math.hypot(ox, oy); if (r > R_TJ + 2.2) continue
      const angPh = fract(Math.atan2(oy, ox) / TWO_PI + 1)
      if (r >= R_TJ - 0.9) {
        const rimInk = 1 - smoothstep(0.9, 2.1, Math.abs(r - R_TJ))
        const rimW = 1 - smoothstep(0.3, 0.9, Math.abs(r - R_TJ))
        if (rimInk > 0.02) c.stamp(CX + ox, CY + oy, rimInk, rimW, angPh, rimInk, 7)
      } else {
        const side = evalTaijiSide(ox / (R_TJ - 0.9), oy / (R_TJ - 0.9), 0.35, 0.22)
        c.stamp(CX + ox, CY + oy, side > 0 ? 0.92 : 1.0, side > 0 ? 1.0 : 0.0, angPh, 0.96, 7)
      }
    }
  }
  return c.toRgba()
}

function simulateFlowShader(flowRgba, tSec) {
  const out = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i += 1) {
    const a = flowRgba[i * 4 + 3] / 255; if (a <= 0.01) continue
    const inkM = flowRgba[i * 4] / 255; const condM = flowRgba[i * 4 + 1] / 255; const ph = flowRgba[i * 4 + 2] / 255
    const d1 = fract(tSec * 0.72 - ph); const c1 = Math.exp(-d1 * 5.6) * (1 - smoothstep(0.92, 1, d1)) + smoothstep(0.92, 1, d1) * 0.92
    const d2 = fract(-tSec * 0.94 - ph + 0.5); const c2 = Math.exp(-d2 * 7.2) * (1 - smoothstep(0.94, 1, d2)) + smoothstep(0.94, 1, d2) * 0.82
    const wave = clamp01(Math.max(c1, c2 * 0.88))
    const lum = (0.24 + 0.72 * Math.pow(wave, 0.74)) + smoothstep(0.62, 0.97, wave) * 0.18
    const lin = clamp01(0.005 * (1 - condM) + 0.92 * Math.min(1.0, lum) * condM)
    const v = Math.min(255, Math.round(Math.pow(lin, 1 / 2.2) * 255))
    out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = Math.min(255, Math.round(v * 1.02))
    out[i * 4 + 3] = Math.round(clamp01(a * Math.max(inkM * 0.98, condM * (0.9 + 0.1 * wave))) * 255)
  }
  return out
}

function packGrid(frames, w, h, cols = 4) {
  const rows = Math.ceil(frames.length / cols)
  const sheetW = cols * w; const sheetH = rows * h
  const sheetRgba = new Uint8ClampedArray(sheetW * sheetH * 4)
  for (let i = 0; i < frames.length; i += 1) {
    const col = i % cols; const row = Math.floor(i / cols); const fr = frames[i]
    for (let y = 0; y < h; y += 1) {
      sheetRgba.set(fr.subarray(y * w * 4, (y + 1) * w * 4), ((row * h + y) * sheetW + col * w) * 4)
    }
  }
  return { cols, rows, sheetW, sheetH, sheetRgba }
}

function writeContactSheets(auraPairs, fxSheets) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-p9-cs-'))
  try {
    const auraCfg = auraPairs.map((p, idx) => {
      const f0 = path.join(tmpDir, `a_${idx}_0.png`); const f1 = path.join(tmpDir, `a_${idx}_1.png`)
      fs.writeFileSync(f0, encodePNG(W, H, simulateFlowShader(p.rgba, 0.25)))
      fs.writeFileSync(f1, encodePNG(W, H, simulateFlowShader(p.rgba, 0.72)))
      return { label: p.label, f0, f1 }
    })
    const fxCfg = fxSheets.map((s) => ({
      id: s.id, w: s.w, h: s.h, n: s.frames.length,
      framePaths: s.frames.map((fr, fi) => {
        const fp = path.join(tmpDir, `${s.id.replace(/[^a-z0-9]/gi, '_')}_${fi}.png`)
        fs.writeFileSync(fp, encodePNG(s.w, s.h, fr))
        return fp
      }),
    }))
    const cfgPath = path.join(tmpDir, 'cfg.json')
    fs.writeFileSync(cfgPath, JSON.stringify({ auraCfg, fxCfg, outAuras: CONTACT_AURAS, outFx: CONTACT_FX }), 'utf8')
    const py = `
import json, os
from PIL import Image, ImageDraw
cfg = json.load(open(r'${cfgPath.replace(/\\/g, '\\\\')}', encoding='utf-8'))

os.makedirs(os.path.dirname(cfg['outAuras']), exist_ok=True)
ac = Image.new('RGBA', (560, 290), (20, 24, 30, 255))
ad = ImageDraw.Draw(ac)
ad.text((12, 8), 'Bac Minh Aurass: Left = Solo Vortex (1.56m) | Right = Fused Cuu Cung (1.56m)', fill=(235, 240, 248, 255))
for idx, it in enumerate(cfg['auraCfg']):
    x0 = 16 + idx * 270
    ad.text((x0, 32), it['label'], fill=(246, 224, 160, 255))
    bg = Image.new('RGBA', (120, 120), (192, 176, 146, 255))
    bg.alpha_composite(Image.open(it['f0']).resize((120, 120), Image.BILINEAR))
    ac.alpha_composite(bg, (x0, 52))
    bg2 = Image.new('RGBA', (120, 120), (16, 22, 32, 255))
    bg2.alpha_composite(Image.open(it['f1']).resize((120, 120), Image.BILINEAR))
    ac.alpha_composite(bg2, (x0 + 126, 52))
ac.save(cfg['outAuras'])

CELL = 104; HDR = 22; GAP = 6
w = 16 + 8 * (CELL + 2)
h = 28 + len(cfg['fxCfg']) * (HDR + CELL + GAP)
fc = Image.new('RGBA', (w, h), (18, 20, 28, 255))
fd = ImageDraw.Draw(fc)
fd.text((10, 6), '9-Point Polish Pass: Re-baked HD-2D Pixel FX Contact Sheet', fill=(246, 224, 160, 255))
cy = 28
for item in cfg['fxCfg']:
    fd.text((10, cy + 3), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F)", fill=(224, 236, 248, 255))
    cy += HDR
    for fi, fp in enumerate(item['framePaths']):
        x0 = 8 + fi * (CELL + 2)
        bg = Image.new('RGBA', (CELL, CELL), (24, 30, 42, 255) if fi % 2 == 0 else (34, 40, 52, 255))
        im = Image.open(fp).convert('RGBA')
        sc = min((CELL - 4) / max(1, im.width), (CELL - 4) / max(1, im.height))
        rs = im.resize((max(1, round(im.width * sc)), max(1, round(im.height * sc))), Image.NEAREST)
        bg.alpha_composite(rs, ((CELL - rs.width) // 2, (CELL - rs.height) // 2))
        fc.alpha_composite(bg, (x0, cy))
        fd.rectangle([x0, cy, x0 + CELL - 1, cy + CELL - 1], outline=(68, 76, 94, 255))
    cy += CELL + GAP
fc.save(cfg['outFx'])
print('[CONTACT]', cfg['outAuras'], cfg['outFx'])
`
    const res = spawnSync('python', ['-c', py], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function main() {
  const soloAura = bakeBacMinhSolo()
  const fusionAura = bakeBacMinhFusion()
  const canvasSheets = await renderCanvas2dPolishSheets()

  const encodeJobs = [
    { w: W, h: H, rgba: soloAura, outPath: path.join(AURA_DIR, 'aura_giang_ho_bac_minh_than_cong.webp') },
    { w: W, h: H, rgba: fusionAura, outPath: path.join(AURA_DIR, 'aura_giang_ho_bac_minh_fusion.webp') },
  ]
  const packedSheets = canvasSheets.map((s) => {
    const p = packGrid(s.frames, s.w, s.h, 4)
    const outPath = path.join(FX_DIR, s.sheet)
    encodeJobs.push({ w: p.sheetW, h: p.sheetH, rgba: p.sheetRgba, outPath })
    return { ...s, ...p, outPath }
  })

  writeLosslessWebpBatch(encodeJobs)

  const rawManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'))
  const entries = packedSheets.map((s) => ({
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
    mitAttribution: 'Hiep Khach Hanh HD-2D Original Baker',
  }))
  const overrideIds = new Set(entries.map((e) => e.id))
  const nextEffects = [...rawManifest.effects.filter((e) => !overrideIds.has(e.id)), ...entries]
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify({ schemaVersion: '1.0.0-hd2d-fx', mitAttribution: rawManifest.mitAttribution ?? 'patch-gg/pixelfx (MIT)', count: nextEffects.length, effects: nextEffects }, null, 2)}\n`, 'utf8')

  writeContactSheets(
    [{ label: 'Bac Minh Solo (Vortex)', rgba: soloAura }, { label: 'Bac Minh + Lang Ba (Fused)', rgba: fusionAura }],
    canvasSheets,
  )
  console.log(`[OK] Baked ${entries.length} FX sheets & 2 Bac Minh flow maps cleanly!`)
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1) })
