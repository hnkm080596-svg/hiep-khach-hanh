#!/usr/bin/env node
// Bake Wave 5C 15 bespoke Warcraft-3-inspired Heart Method Aura 256x256 lossless WebP
// R/G/B/A flow-phase maps -> public/assets/hd2d/auras/aura_<scrollId>.webp:
//   R = crisp dark-ink structural outline & silhouette base
//   G = internal qi meridian flow-conduit mask
//   B = continuous 0..1 Flow-Phase coordinate parameterized along each geometric path
//   A = crisp master alpha (hollow center r < 0.48 for giang_ho_bac_minh_than_cong!)
// Also emits test-results/wave5c-heart-auras/contact_wave5c_15_auras_grid.png.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const OUT_DIR = path.join(REPO_ROOT, 'public', 'assets', 'hd2d', 'auras')
const CONTACT_OUT = path.join(REPO_ROOT, 'test-results', 'wave5c-heart-auras', 'contact_wave5c_15_auras_grid.png')

const W = 256
const H = 256
const CX = W / 2
const CY = H / 2
const TWO_PI = Math.PI * 2

const BAGUA_TRIGRAMS = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
]

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v }
function smoothstep(e0, e1, x) {
  if (Math.abs(e1 - e0) < 1e-6) return x >= e1 ? 1 : 0
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
function fract(x) { return x - Math.floor(x) }
function hexToRgb01(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
}

// --- Minimal PNG encoder + Pillow lossless WebP writer ---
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

  function strokeSegment(ax, ay, bx, by, inkHW, condHW, ph0, ph1, weight = 3, taperEnd = 0) {
    const pad = Math.ceil(inkHW) + 2
    const minX = Math.max(2, Math.floor(Math.min(ax, bx)) - pad)
    const maxX = Math.min(W - 3, Math.ceil(Math.max(ax, bx)) + pad)
    const minY = Math.max(2, Math.floor(Math.min(ay, by)) - pad)
    const maxY = Math.min(H - 3, Math.ceil(Math.max(ay, by)) + pad)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const { dist, t } = distToSegment(x + 0.5, y + 0.5, ax, ay, bx, by)
        const scale = taperEnd > 0 ? Math.max(0.22, 1 - taperEnd * t) : 1
        const ih = inkHW * scale
        const ch = condHW * scale
        if (dist > ih + 1.0) continue
        const inkM = 1 - smoothstep(Math.max(0.2, ih - 0.8), ih + 0.8, dist)
        const condM = ch > 0.15 ? 1 - smoothstep(Math.max(0.1, ch - 0.7), ch + 0.7, dist) : 0
        stamp(x, y, inkM, condM, ph0 + (ph1 - ph0) * t, Math.max(inkM, condM), weight + condM)
      }
    }
  }

  function strokePolyline(pts, inkHW, condHW, phStart, phEnd, weight = 3, closed = false, widthFn = null) {
    const segCount = closed ? pts.length : pts.length - 1
    if (segCount <= 0) return
    let totalLen = 0
    const lens = []
    for (let i = 0; i < segCount; i += 1) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      lens.push(l); totalLen += l
    }
    if (totalLen < 1e-4) return
    let acc = 0
    for (let i = 0; i < segCount; i += 1) {
      const a = pts[i]; const b = pts[(i + 1) % pts.length]
      const u0 = acc / totalLen
      const u1 = (acc + lens[i]) / totalLen
      acc += lens[i]
      const wScale = widthFn ? widthFn((u0 + u1) * 0.5) : 1
      strokeSegment(
        a[0], a[1], b[0], b[1],
        inkHW * wScale, condHW * wScale,
        phStart + (phEnd - phStart) * u0,
        phStart + (phEnd - phStart) * u1,
        weight,
      )
    }
  }

  function strokeRing(radius, inkHW, condHW, dir = 1, phaseOffset = 0, weight = 3, cx = CX, cy = CY) {
    const rMin = Math.max(0, radius - inkHW - 2)
    const rMax = radius + inkHW + 2
    const minX = Math.max(2, Math.floor(cx - rMax))
    const maxX = Math.min(W - 3, Math.ceil(cx + rMax))
    const minY = Math.max(2, Math.floor(cy - rMax))
    const maxY = Math.min(H - 3, Math.ceil(cy + rMax))
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x + 0.5 - cx; const dy = y + 0.5 - cy
        const r = Math.hypot(dx, dy)
        if (r < rMin || r > rMax) continue
        const d = Math.abs(r - radius)
        if (d > inkHW + 1.0) continue
        const inkM = 1 - smoothstep(Math.max(0.2, inkHW - 0.8), inkHW + 0.8, d)
        const condM = condHW > 0.15 ? 1 - smoothstep(Math.max(0.1, condHW - 0.7), condHW + 0.7, d) : 0
        const angPh = fract(Math.atan2(dy, dx) / TWO_PI + 1)
        const ph = dir >= 0 ? fract(angPh + phaseOffset) : fract(1 - angPh + phaseOffset)
        stamp(x, y, inkM, condM, ph, Math.max(inkM, condM), weight + condM)
      }
    }
  }

  function strokeArc(radius, a0, a1, inkHW, condHW, ph0, ph1, weight = 3, steps = 24, widthFn = null) {
    const pts = []
    for (let i = 0; i <= steps; i += 1) {
      const a = a0 + (a1 - a0) * (i / steps)
      pts.push([CX + Math.cos(a) * radius, CY + Math.sin(a) * radius])
    }
    strokePolyline(pts, inkHW, condHW, ph0, ph1, weight, false, widthFn)
  }

  function stampNode(nx, ny, outerR, innerR, phase, shape = 'circle', weight = 6) {
    const pad = Math.ceil(outerR) + 2
    const minX = Math.max(2, Math.floor(nx - pad))
    const maxX = Math.min(W - 3, Math.ceil(nx + pad))
    const minY = Math.max(2, Math.floor(ny - pad))
    const maxY = Math.min(H - 3, Math.ceil(ny + pad))
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x + 0.5 - nx; const dy = y + 0.5 - ny
        let d = Math.hypot(dx, dy)
        if (shape === 'diamond') d = Math.abs(dx) + Math.abs(dy)
        else if (shape === 'star4') d = Math.pow(Math.pow(Math.abs(dx), 0.72) + Math.pow(Math.abs(dy), 0.72), 1 / 0.72)
        if (d > outerR + 1.2) continue
        const inkM = 1 - smoothstep(outerR - 0.9, outerR + 0.9, d)
        const condM = 1 - smoothstep(innerR - 0.8, innerR + 0.8, d)
        stamp(x, y, inkM, condM, phase, Math.max(inkM, condM), weight + condM)
      }
    }
  }

  function clearInsideRadius(rCut) {
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (Math.hypot(x + 0.5 - CX, y + 0.5 - CY) < rCut) {
          const idx = y * W + x
          inkBuf[idx] = 0; condBuf[idx] = 0; phaseBuf[idx] = 0; alphaBuf[idx] = 0; weightBuf[idx] = 0
        }
      }
    }
  }

  function toRgba() {
    const rgba = new Uint8ClampedArray(W * H * 4)
    for (let i = 0; i < W * H; i += 1) {
      const a = clamp01(alphaBuf[i])
      if (a <= 0.01) continue
      rgba[i * 4] = Math.round(clamp01(inkBuf[i]) * 255)
      rgba[i * 4 + 1] = Math.round(clamp01(condBuf[i]) * 255)
      rgba[i * 4 + 2] = Math.round(clamp01(phaseBuf[i]) * 255)
      rgba[i * 4 + 3] = Math.round(a * 255)
    }
    return rgba
  }

  return { stamp, strokeSegment, strokePolyline, strokeRing, strokeArc, stampNode, clearInsideRadius, toRgba }
}

// 1) co_ban_noi_cong (T1) - Minimalist Breath Orbit (Healing Ward): twin hairline rings + 4 cardinal meridian notches
function bakeCoBanNoiCong() {
  const c = createFlowCanvas()
  c.strokeRing(104, 3.0, 1.5, 1, 0.0, 3)
  c.strokeRing(76, 2.6, 1.25, -1, 0.25, 3)
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2
    const ca = Math.cos(a); const sa = Math.sin(a)
    c.strokeSegment(CX + ca * 64, CY + sa * 64, CX + ca * 116, CY + sa * 116, 3.4, 1.7, i * 0.25, i * 0.25 + 0.12, 5)
    c.stampNode(CX + ca * 104, CY + sa * 104, 8.2, 4.4, i * 0.25, 'diamond', 6)
    c.stampNode(CX + ca * 76, CY + sa * 76, 5.5, 2.8, fract(1 - i * 0.25), 'circle', 6)
    // Delicate intermediate breath arcs at diagonals
    const am = a + Math.PI / 4
    c.strokeArc(90, am - 0.26, am + 0.26, 2.2, 1.0, i * 0.25 + 0.05, i * 0.25 + 0.2, 4, 12)
  }
  return c.toRgba()
}

// 2) thieu_lam_thien_tong_van_thu (T2) - WC3 Devotion Aura: 4-Arm Sacred Buddhist Cross + Diamond Shield Frame + 4 corner swastikas
function bakeThienTongVanThu() {
  const c = createFlowCanvas()
  // Diamond Shield Frame (45 deg rotated square)
  const rd = 96
  const dPts = [0, 1, 2, 3].map((k) => {
    const a = k * (Math.PI / 2)
    return [CX + Math.cos(a) * rd, CY + Math.sin(a) * rd]
  })
  c.strokePolyline(dPts, 4.6, 2.4, 0, 1, 4, true)
  const dIn = [0, 1, 2, 3].map((k) => {
    const a = k * (Math.PI / 2)
    return [CX + Math.cos(a) * 74, CY + Math.sin(a) * 74]
  })
  c.strokePolyline(dIn, 3.0, 1.4, 1, 0, 3, true)

  // Bold 4-Arm Flared Buddhist Cross extending out to r=118 (radial outward phase 0->1!)
  for (let k = 0; k < 4; k += 1) {
    const a = k * (Math.PI / 2)
    const ca = Math.cos(a); const sa = Math.sin(a)
    const tx = -sa; const ty = ca
    // Main central beam
    c.strokeSegment(CX + ca * 22, CY + sa * 22, CX + ca * 116, CY + sa * 116, 6.2, 3.2, 0.05, 0.98, 6)
    // Flared Devotion cross shoulders + spear head
    const shoulderR = 86; const tipR = 118; const flare = 16
    c.strokeSegment(CX + ca * shoulderR - tx * flare, CY + sa * shoulderR - ty * flare, CX + ca * tipR, CY + sa * tipR, 4.2, 2.1, 0.65, 1.0, 5)
    c.strokeSegment(CX + ca * shoulderR + tx * flare, CY + sa * shoulderR + ty * flare, CX + ca * tipR, CY + sa * tipR, 4.2, 2.1, 0.65, 1.0, 5)
    c.strokeSegment(CX + ca * shoulderR - tx * flare, CY + sa * shoulderR - ty * flare, CX + ca * shoulderR + tx * flare, CY + sa * shoulderR + ty * flare, 3.6, 1.8, 0.58, 0.72, 5)
  }

  // 4 corner Buddhist swastika knots in diagonal quadrants
  for (let k = 0; k < 4; k += 1) {
    const a = k * (Math.PI / 2) + Math.PI / 4
    const kx = CX + Math.cos(a) * 74
    const ky = CY + Math.sin(a) * 74
    const arm = 12
    const ph = k * 0.25
    for (let s = 0; s < 4; s += 1) {
      const sa0 = s * (Math.PI / 2)
      const sa1 = sa0 + Math.PI / 2
      const mx = kx + Math.cos(sa0) * arm
      const my = ky + Math.sin(sa0) * arm
      const ex = mx + Math.cos(sa1) * (arm * 0.78)
      const ey = my + Math.sin(sa1) * (arm * 0.78)
      c.strokeSegment(kx, ky, mx, my, 3.0, 1.4, ph, ph + 0.14, 5)
      c.strokeSegment(mx, my, ex, ey, 3.0, 1.4, ph + 0.14, ph + 0.24, 5)
    }
  }
  c.stampNode(CX, CY, 18, 10, 0.0, 'diamond', 7)
  return c.toRgba()
}

// 3) vo_dang_noi_dan_tam_phap (T2) - WC3 Brilliance Aura: Twin Interlocking Tilted Orbital Ellipses + 6 Daoist Star Beads
function bakeNoiDanTamPhap() {
  const c = createFlowCanvas()
  const tilts = [Math.PI * 0.23, -Math.PI * 0.23]
  const rx = 114; const ry = 52
  const segs = 72
  for (let ei = 0; ei < 2; ei += 1) {
    const tilt = tilts[ei]
    const ct = Math.cos(tilt); const st = Math.sin(tilt)
    const dir = ei === 0 ? 1 : -1
    const outerPts = []
    const innerPts = []
    for (let i = 0; i < segs; i += 1) {
      const th = (i / segs) * TWO_PI * dir
      const lx = Math.cos(th) * rx; const ly = Math.sin(th) * ry
      outerPts.push([CX + lx * ct - ly * st, CY + lx * st + ly * ct])
      const lx2 = Math.cos(th) * (rx - 14); const ly2 = Math.sin(th) * (ry - 11)
      innerPts.push([CX + lx2 * ct - ly2 * st, CY + lx2 * st + ly2 * ct])
    }
    c.strokePolyline(outerPts, 5.0, 2.6, ei * 0.5, ei * 0.5 + 1.0, 5, true)
    c.strokePolyline(innerPts, 2.8, 1.3, ei * 0.5 + 0.2, ei * 0.5 + 1.2, 4, true)
    // 2 apogee star beads per ellipse
    for (const sign of [-1, 1]) {
      const bx = CX + sign * rx * ct
      const by = CY + sign * rx * st
      c.stampNode(bx, by, 10.5, 5.5, sign > 0 ? ei * 0.5 : fract(ei * 0.5 + 0.5), 'star4', 7)
    }
  }
  // 2 equatorial intersection star beads (total 6 Daoist star beads!)
  c.stampNode(CX, CY - 58, 9.5, 5.0, 0.25, 'star4', 7)
  c.stampNode(CX, CY + 58, 9.5, 5.0, 0.75, 'star4', 7)
  // Small Dan-Tian crucible core
  c.strokeRing(26, 3.6, 1.8, 1, 0, 5)
  return c.toRgba()
}

// 4) thieu_lam_kim_chung_trao (T3) - WC3 Devotion Heavy Bastion: Heavy Octagonal Riveted Iron-Bell Polygon
function bakeKimChungTrao() {
  const c = createFlowCanvas()
  const buildOct = (r) => Array.from({ length: 8 }, (_, k) => {
    const a = k * (Math.PI / 4) + Math.PI / 8
    return [CX + Math.cos(a) * r, CY + Math.sin(a) * r]
  })
  const octOuter = buildOct(117)
  const octMid = buildOct(90)
  const octInner = buildOct(56)
  c.strokePolyline(octOuter, 6.2, 3.1, 0, 1, 5, true)
  c.strokePolyline(octMid, 4.4, 2.2, 1, 0, 4, true)
  c.strokePolyline(octInner, 3.6, 1.8, 0.125, 1.125, 4, true)

  for (let k = 0; k < 8; k += 1) {
    const pOut = octOuter[k]; const pMid = octMid[k]; const pIn = octInner[k]
    const ph = k / 8
    // Armored buttress spoke + rivet shield plate
    c.strokeSegment(pIn[0], pIn[1], pOut[0], pOut[1], 4.6, 2.2, ph, ph + 0.12, 5)
    c.stampNode(pOut[0], pOut[1], 10.5, 5.2, ph, 'diamond', 7)
    c.stampNode(pMid[0], pMid[1], 6.4, 3.0, fract(1 - ph), 'circle', 6)
    // Mid-plate bastion chevron
    const nextOut = octOuter[(k + 1) % 8]
    const nextMid = octMid[(k + 1) % 8]
    const mx = (pOut[0] + nextOut[0]) * 0.5; const my = (pOut[1] + nextOut[1]) * 0.5
    const mmx = (pMid[0] + nextMid[0]) * 0.5; const mmy = (pMid[1] + nextMid[1]) * 0.5
    c.strokeSegment(mmx, mmy, mx, my, 3.2, 1.5, ph + 0.04, ph + 0.10, 4)
  }
  return c.toRgba()
}

// 5) vo_dang_cuu_duong_cong (T3) - WC3 Immolation / Solar Flare Ring: 9-Pointed Curved Sunburst Star
function bakeVoDangCuuDuong() {
  const c = createFlowCanvas()
  c.strokeRing(44, 4.4, 2.2, 1, 0, 5)
  const rays = 9
  for (let k = 0; k < rays; k += 1) {
    const baseA = (k / rays) * TWO_PI
    // Sweeping S-curved solar flame blade from r=42 out to sharp tip r=119
    const spine = []
    const steps = 20
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps
      const r = 42 + u * 77
      const bend = Math.sin(u * Math.PI * 1.15) * 0.24 + u * 0.12
      spine.push([CX + Math.cos(baseA + bend) * r, CY + Math.sin(baseA + bend) * r])
    }
    c.strokePolyline(spine, 6.2, 3.1, 0.0, 1.0, 6, false, (u) => Math.max(0.28, 1.15 - u * 0.85))
    // Secondary solar spike between primary flame blades
    const midA = baseA + Math.PI / rays
    c.strokeSegment(
      CX + Math.cos(midA) * 48, CY + Math.sin(midA) * 48,
      CX + Math.cos(midA + 0.06) * 90, CY + Math.sin(midA + 0.06) * 90,
      4.0, 1.9, 0.15, 0.85, 5, 0.72,
    )
    c.stampNode(spine[steps][0], spine[steps][1], 5.0, 2.6, 0.98, 'diamond', 6)
  }
  return c.toRgba()
}

// 6) giang_ho_van_doc_chan_kinh (T3) - WC3 Unholy + Thorns Aura: Jagged 5-Point Poison Thorn-Brier Pentagram
function bakeVanDocChanKinh() {
  const c = createFlowCanvas()
  const verts = Array.from({ length: 5 }, (_, k) => {
    const a = -Math.PI / 2 + (k * TWO_PI) / 5
    return [CX + Math.cos(a) * 116, CY + Math.sin(a) * 116]
  })
  // Jagged Pentagram {5/2} star chords with barbed thorns
  for (let k = 0; k < 5; k += 1) {
    const a = verts[k]; const b = verts[(k + 2) % 5]
    const ph0 = (k * 0.23) % 1
    const ph1 = ph0 + 0.42
    // Jagged serrated spine along star chord
    const pts = []
    const steps = 14
    const dx = b[0] - a[0]; const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const nx = -dy / len; const ny = dx / len
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps
      const jag = s === 0 || s === steps ? 0 : (s % 2 === 0 ? 1 : -1) * 4.2 * Math.sin(u * Math.PI)
      pts.push([a[0] + dx * u + nx * jag, a[1] + dy * u + ny * jag])
    }
    c.strokePolyline(pts, 4.8, 2.3, ph0, ph1, 5, false)

    // Curling serrated brier vine arching outside each pentagon side
    const nextV = verts[(k + 1) % 5]
    const vine = []
    for (let s = 0; s <= 16; s += 1) {
      const u = s / 16
      const mx = a[0] + (nextV[0] - a[0]) * u
      const my = a[1] + (nextV[1] - a[1]) * u
      const angOut = Math.atan2(my - CY, mx - CX)
      const swell = Math.sin(u * Math.PI) * 14 + Math.sin(u * Math.PI * 5) * 3.5
      vine.push([mx + Math.cos(angOut) * swell, my + Math.sin(angOut) * swell])
    }
    c.strokePolyline(vine, 3.8, 1.8, ph0 + 0.1, ph0 + 0.55, 4, false)
    // Sharp outward thorn barbs along the vine
    for (let bi = 3; bi <= 13; bi += 3) {
      const p = vine[bi]
      const outA = Math.atan2(p[1] - CY, p[0] - CX) + (bi % 2 === 0 ? 0.35 : -0.35)
      c.strokeSegment(p[0], p[1], p[0] + Math.cos(outA) * 13, p[1] + Math.sin(outA) * 13, 3.4, 1.5, ph0 + 0.25, ph0 + 0.48, 5, 0.8)
    }
    c.stampNode(a[0], a[1], 8.5, 4.4, ph0, 'diamond', 7)
  }
  return c.toRgba()
}

// 7) giang_ho_huyen_am_tam_phap (T3) - WC3 Frost Armor: Sharp 6-Point Crystalline Ice Snowflake Hexagram
function bakeHuyenAmTamPhap() {
  const c = createFlowCanvas()
  // Interlocking 6-point hexagram (two crisp equilateral triangles)
  for (let tri = 0; tri < 2; tri += 1) {
    const pts = [0, 1, 2].map((k) => {
      const a = tri * (Math.PI / 3) + (k * TWO_PI) / 3 - Math.PI / 2
      return [CX + Math.cos(a) * 86, CY + Math.sin(a) * 86]
    })
    c.strokePolyline(pts, 4.2, 2.1, tri * 0.5, tri * 0.5 + 1.0, 4, true)
  }
  // 6 Razor-sharp dendritic ice crystal branches extending out to r=119
  for (let k = 0; k < 6; k += 1) {
    const a = (k * TWO_PI) / 6 - Math.PI / 2
    const ca = Math.cos(a); const sa = Math.sin(a)
    c.strokeSegment(CX + ca * 14, CY + sa * 14, CX + ca * 119, CY + sa * 119, 4.8, 2.4, 0.0, 1.0, 6, 0.45)
    // Two pairs of 60-degree dendritic snowflake chevron barbs per branch
    for (const [baseR, barbLen, phStart] of [[58, 24, 0.45], [88, 20, 0.72]]) {
      const bx = CX + ca * baseR; const by = CY + sa * baseR
      for (const sgn of [-1, 1]) {
        const ba = a + sgn * (Math.PI / 3)
        c.strokeSegment(bx, by, bx + Math.cos(ba) * barbLen, by + Math.sin(ba) * barbLen, 3.4, 1.7, phStart, Math.min(1, phStart + 0.25), 5, 0.65)
      }
    }
    c.stampNode(CX + ca * 117, CY + sa * 117, 6.2, 3.3, 0.98, 'diamond', 7)
  }
  c.stampNode(CX, CY, 16, 8.5, 0.0, 'diamond', 7)
  return c.toRgba()
}

// 8) giang_ho_thien_nhan_quyet (T3) - WC3 Command + Vampiric Scythes: 4 Curved Crimson Scythe-Blades Pinwheel
function bakeThienNhanQuyet() {
  const c = createFlowCanvas()
  c.strokeRing(38, 3.8, 1.9, 1, 0, 4)
  for (let k = 0; k < 4; k += 1) {
    const baseA = k * (Math.PI / 2)
    // Outer sweeping curved sickle blade spine + razor cutting edge
    const outerEdge = []
    const innerEdge = []
    const steps = 26
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps
      const rOut = 44 + Math.pow(u, 0.72) * 74
      const angOut = baseA + u * 1.28
      outerEdge.push([CX + Math.cos(angOut) * rOut, CY + Math.sin(angOut) * rOut])

      const rIn = 40 + Math.pow(u, 0.95) * 78
      const angIn = baseA + 0.22 + u * 1.06
      innerEdge.push([CX + Math.cos(angIn) * rIn, CY + Math.sin(angIn) * rIn])
    }
    c.strokePolyline(outerEdge, 6.4, 3.4, 0.0, 1.0, 6, false, (u) => 0.35 + 0.85 * Math.sin(u * Math.PI * 0.85 + 0.2))
    c.strokePolyline(innerEdge, 4.2, 2.0, 0.15, 1.0, 5, false, (u) => 0.25 + 0.75 * Math.sin(u * Math.PI * 0.85 + 0.15))
    // Trailing crimson crescent slash arc behind each blade
    c.strokeArc(96, baseA - 0.32, baseA + 0.05, 3.0, 1.5, 0.6, 0.95, 4, 14, (u) => 0.3 + 0.7 * u)
    const tip = outerEdge[steps]
    c.stampNode(tip[0], tip[1], 6.4, 3.5, 0.98, 'star4', 7)
  }
  return c.toRgba()
}

// 9) thieu_lam_cuu_duong_cong (T4) - WC3 Endurance Vortex + Flame Wheel: 12-Spoke Dharma Flame-Wheel
function bakeThieuLamCuuDuong() {
  const c = createFlowCanvas()
  c.strokeRing(38, 4.6, 2.3, 1, 0, 5)
  c.strokeRing(84, 5.2, 2.6, 1, 0.2, 5)
  c.strokeRing(94, 3.2, 1.5, -1, 0.5, 4)
  for (let k = 0; k < 12; k += 1) {
    const a = (k * TWO_PI) / 12
    const ca = Math.cos(a); const sa = Math.sin(a)
    // Spoke surging radially from hub (r=38) to rim (r=94)
    c.strokeSegment(CX + ca * 38, CY + sa * 38, CX + ca * 94, CY + sa * 94, 4.2, 2.0, 0.05, 0.68, 5)
    // Fiery outer Dharma flame prong flaring out from r=92 to r=119 with flame curve
    const prong = []
    for (let s = 0; s <= 10; s += 1) {
      const u = s / 10
      const r = 92 + u * 27
      const bend = Math.sin(u * Math.PI) * 0.11 + u * 0.07
      prong.push([CX + Math.cos(a + bend) * r, CY + Math.sin(a + bend) * r])
    }
    c.strokePolyline(prong, 5.4, 2.7, 0.68, 1.0, 6, false, (u) => Math.max(0.26, 1.1 - u * 0.8))
    // Forked twin flame tongue on alternating prongs
    if (k % 2 === 0) {
      c.strokeSegment(CX + ca * 94, CY + sa * 94, CX + Math.cos(a - 0.14) * 111, CY + Math.sin(a - 0.14) * 111, 3.2, 1.5, 0.72, 0.96, 4, 0.75)
    }
  }
  return c.toRgba()
}

// 10) vo_dang_thai_cuc_than_cong (T4) - WC3 Twin-Polarity Yin-Yang Compass: Swirling Taiji S-Curve + Octagonal Bagua Trigrams
function bakeThaiCucThanCong() {
  const c = createFlowCanvas()
  // Crisp Octagonal Bagua Compass Frame (no circular rim!)
  const buildOct = (r) => Array.from({ length: 8 }, (_, k) => {
    const a = k * (Math.PI / 4) + Math.PI / 8
    return [CX + Math.cos(a) * r, CY + Math.sin(a) * r]
  })
  c.strokePolyline(buildOct(118), 5.0, 2.5, 0, 1, 5, true)
  c.strokePolyline(buildOct(84), 3.8, 1.9, 1, 0, 4, true)

  // 8 Bold Bagua Trigrams centered on the 8 flat octagon sides
  for (let ti = 0; ti < 8; ti += 1) {
    const a0 = (ti * Math.PI) / 4
    const pat = BAGUA_TRIGRAMS[ti]
    const ca = Math.cos(a0); const sa = Math.sin(a0)
    const tx = -sa; const ty = ca
    const ph = fract(1 - ti / 8)
    for (let b = 0; b < 3; b += 1) {
      const rBar = 88 + b * 6.0
      const halfSpan = 14.5
      if (pat[b] === 0) {
        c.strokeSegment(CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan, CX + ca * rBar - tx * 3.5, CY + sa * rBar - ty * 3.5, 2.6, 1.35, ph, ph + 0.05, 5)
        c.strokeSegment(CX + ca * rBar + tx * 3.5, CY + sa * rBar + ty * 3.5, CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan, 2.6, 1.35, ph + 0.05, ph + 0.1, 5)
      } else {
        c.strokeSegment(CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan, CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan, 2.6, 1.35, ph, ph + 0.1, 5)
      }
    }
  }

  // Iconic Swirling Yin-Yang Taiji Core (R = 66) with glowing S-curve meridian!
  const R_TJ = 66
  c.strokeRing(R_TJ, 4.8, 2.5, 1, 0, 6)
  // Fill Yin dark-ink silhouette gently on one side + Yang luminous edge on other
  for (let y = Math.floor(CY - R_TJ); y <= Math.ceil(CY + R_TJ); y += 1) {
    for (let x = Math.floor(CX - R_TJ); x <= Math.ceil(CX + R_TJ); x += 1) {
      const dx = x + 0.5 - CX; const dy = y + 0.5 - CY
      const r = Math.hypot(dx, dy)
      if (r >= R_TJ - 2.5) continue
      const nx = dx / R_TJ; const ny = dy / R_TJ
      const dTop = Math.hypot(nx, ny + 0.5)
      const dBot = Math.hypot(nx, ny - 0.5)
      const isYang = dTop < 0.16 ? false : dBot < 0.16 ? true : dTop < 0.5 ? true : dBot < 0.5 ? false : nx >= 0
      const ph = fract(Math.atan2(dy, dx) / TWO_PI + 1)
      if (!isYang) {
        c.stamp(x, y, 0.88, 0.0, ph, 0.62, 1.5)
      } else {
        c.stamp(x, y, 0.45, 0.42, ph, 0.46, 1.5)
      }
    }
  }
  // Luminous S-curve dividing Taiji cleanly (flowing light stream right through the S!)
  const sPts = []
  for (let i = 0; i <= 20; i += 1) {
    const a = -Math.PI / 2 + (i / 20) * Math.PI
    sPts.push([CX + Math.cos(a) * (R_TJ * 0.5), CY - R_TJ * 0.5 + Math.sin(a) * (R_TJ * 0.5)])
  }
  for (let i = 0; i <= 20; i += 1) {
    const a = -Math.PI / 2 - (i / 20) * Math.PI
    sPts.push([CX + Math.cos(a) * (R_TJ * 0.5), CY + R_TJ * 0.5 + Math.sin(a) * (R_TJ * 0.5)])
  }
  c.strokePolyline(sPts, 5.0, 2.7, 0.0, 1.0, 7, false)
  // Twin Taiji eyes
  c.stampNode(CX, CY - R_TJ * 0.5, 11.5, 6.2, 0.25, 'circle', 8)
  c.stampNode(CX, CY + R_TJ * 0.5, 11.5, 6.2, 0.75, 'circle', 8)
  return c.toRgba()
}

// 11) giang_ho_than_chieu_cong (T4) - WC3 Tranquility / Sacred Blooming Lotus: 8-Petal Lotus Blossom + Dew Nodes
function bakeThanChieuCong() {
  const c = createFlowCanvas()
  function drawPetal(angle, rStart, rTip, halfW, ph0, ph1, weight) {
    const ca = Math.cos(angle); const sa = Math.sin(angle)
    const tx = -sa; const ty = ca
    const leftPts = []
    const rightPts = []
    const steps = 18
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps
      const r = rStart + (rTip - rStart) * u
      const bulge = Math.sin(Math.pow(u, 0.85) * Math.PI) * halfW
      leftPts.push([CX + ca * r - tx * bulge, CY + sa * r - ty * bulge])
      rightPts.push([CX + ca * r + tx * bulge, CY + sa * r + ty * bulge])
    }
    c.strokePolyline(leftPts, 4.4, 2.2, ph0, ph1, weight, false)
    c.strokePolyline(rightPts, 4.4, 2.2, ph0, ph1, weight, false)
    // Glowing central lotus vein blooming outward
    c.strokeSegment(CX + ca * rStart, CY + sa * rStart, CX + ca * (rTip - 5), CY + sa * (rTip - 5), 3.4, 1.8, ph0, ph1, weight + 1, 0.55)
  }
  // 8 Outer Blooming Sacred Lotus Petals (out to r=119!)
  for (let k = 0; k < 8; k += 1) {
    const a = (k * TWO_PI) / 8
    drawPetal(a, 24, 119, 25, 0.0, 1.0, 5)
    // Diamond dew-node floating cleanly between outer petals
    const da = a + Math.PI / 8
    c.stampNode(CX + Math.cos(da) * 102, CY + Math.sin(da) * 102, 7.2, 3.8, 0.85, 'diamond', 7)
  }
  // 8 Offset Inner Petals (r=18..76)
  for (let k = 0; k < 8; k += 1) {
    const a = (k * TWO_PI) / 8 + Math.PI / 8
    drawPetal(a, 16, 76, 17, 0.0, 0.72, 4)
  }
  c.strokeRing(22, 3.8, 2.0, 1, 0, 6)
  return c.toRgba()
}

// 12) thieu_lam_dich_can_kinh (T5) - WC3 Grand Paladin Sacred Mandala: Interlocking Square + Rotated Diamond + 16 Vajra Spokes
function bakeDichCanKinh() {
  const c = createFlowCanvas()
  // Interlocking Axis-Aligned Square + 45-Deg Rotated Diamond (8-point Sacred Star Frame!)
  const S = 84
  const sqPts = [[CX - S, CY - S], [CX + S, CY - S], [CX + S, CY + S], [CX - S, CY + S]]
  const R_DIA = S * Math.SQRT2
  const diaPts = [[CX, CY - R_DIA], [CX + R_DIA, CY], [CX, CY + R_DIA], [CX - R_DIA, CY]]
  c.strokePolyline(sqPts, 5.2, 2.6, 0, 1, 5, true)
  c.strokePolyline(diaPts, 5.2, 2.6, 0.5, 1.5, 5, true)

  // Inner smaller interlocking square & diamond
  const S2 = 52
  const sqIn = [[CX - S2, CY - S2], [CX + S2, CY - S2], [CX + S2, CY + S2], [CX - S2, CY + S2]]
  const R2 = S2 * Math.SQRT2
  const diaIn = [[CX, CY - R2], [CX + R2, CY], [CX, CY + R2], [CX - R2, CY]]
  c.strokePolyline(sqIn, 3.2, 1.6, 1, 0, 4, true)
  c.strokePolyline(diaIn, 3.2, 1.6, 0.5, -0.5, 4, true)

  // 16 Vajra Spokes surging radially from core out to r=119 (8 primary double-pronged dorjes + 8 spears)
  for (let k = 0; k < 16; k += 1) {
    const a = (k * TWO_PI) / 16
    const ca = Math.cos(a); const sa = Math.sin(a)
    const tx = -sa; const ty = ca
    const isPrimary = k % 2 === 0
    const tipR = isPrimary ? 119 : 106
    c.strokeSegment(CX + ca * 26, CY + sa * 26, CX + ca * tipR, CY + sa * tipR, isPrimary ? 4.4 : 3.2, isPrimary ? 2.2 : 1.5, 0.0, 1.0, 6)
    if (isPrimary) {
      // Dorje twin prongs at each primary tip
      c.strokeSegment(CX + ca * 102 - tx * 11, CY + sa * 102 - ty * 11, CX + ca * 118, CY + sa * 118, 3.4, 1.6, 0.78, 1.0, 6)
      c.strokeSegment(CX + ca * 102 + tx * 11, CY + sa * 102 + ty * 11, CX + ca * 118, CY + sa * 118, 3.4, 1.6, 0.78, 1.0, 6)
      c.stampNode(CX + ca * 117, CY + sa * 117, 5.8, 3.0, 0.98, 'diamond', 7)
    }
  }
  c.strokeRing(26, 4.0, 2.0, 1, 0, 6)
  return c.toRgba()
}

// 13) vo_dang_thuan_duong_vo_cuc (T5) - WC3 Trueshot Star-Chart Astrolabe: 7-Star Big Dipper + Precision Crosshairs + Azimuth Ticks
function bakeThuanDuongVoCuc() {
  const c = createFlowCanvas()
  // Segmented precision azimuth astrolabe dial (r=98 + inner r=84)
  for (let q = 0; q < 4; q += 1) {
    const a0 = q * (Math.PI / 2) + 0.12
    const a1 = (q + 1) * (Math.PI / 2) - 0.12
    c.strokeArc(98, a0, a1, 4.4, 2.2, q * 0.25, (q + 1) * 0.25, 4, 20)
    c.strokeArc(84, a0 + 0.06, a1 - 0.06, 2.8, 1.4, (q + 1) * 0.25, q * 0.25, 4, 18)
  }
  // 36 Precision nested azimuth graduation ticks
  for (let k = 0; k < 36; k += 1) {
    const a = (k * TWO_PI) / 36
    const major = k % 3 === 0
    const r0 = major ? 82 : 90
    const r1 = major ? 108 : 103
    c.strokeSegment(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0, CX + Math.cos(a) * r1, CY + Math.sin(a) * r1, major ? 3.0 : 2.0, major ? 1.5 : 0.9, k / 36, k / 36 + 0.03, 4)
  }
  // 4 Iconic Trueshot Cardinal Sighting Crosshairs extending outside the astrolabe to r=120!
  for (let k = 0; k < 4; k += 1) {
    const a = k * (Math.PI / 2)
    const ca = Math.cos(a); const sa = Math.sin(a)
    const tx = -sa; const ty = ca
    c.strokeSegment(CX + ca * 76, CY + sa * 76, CX + ca * 120, CY + sa * 120, 4.6, 2.3, k * 0.25, k * 0.25 + 0.15, 6)
    c.strokeSegment(CX + ca * 108 - tx * 12, CY + sa * 108 - ty * 12, CX + ca * 108 + tx * 12, CY + sa * 108 + ty * 12, 3.2, 1.6, k * 0.25, k * 0.25 + 0.1, 6)
  }
  // Eccentric tilted celestial ecliptic arc inside astrolabe
  const ecl = []
  for (let i = 0; i <= 48; i += 1) {
    const th = (i / 48) * TWO_PI
    const lx = Math.cos(th) * 80; const ly = Math.sin(th) * 44
    const tilt = -0.52
    ecl.push([CX + 8 + lx * Math.cos(tilt) - ly * Math.sin(tilt), CY - 6 + lx * Math.sin(tilt) + ly * Math.cos(tilt)])
  }
  c.strokePolyline(ecl, 2.8, 1.4, 0, 1, 3, true)

  // Unmistakable 7-Star Big Dipper (Bac Dau That Tinh) Constellation + Star-Chords!
  const dipper = [
    [CX - 64, CY - 28], // 1 Dubhe
    [CX - 34, CY - 40], // 2 Merak
    [CX - 10, CY - 14], // 3 Phecda
    [CX + 14, CY + 4],  // 4 Megrez
    [CX + 50, CY - 8],  // 5 Alioth
    [CX + 58, CY + 28], // 6 Mizar
    [CX + 20, CY + 36], // 7 Alkaid (bowl closes cleanly back to Megrez!)
  ]
  for (let i = 0; i < dipper.length - 1; i += 1) {
    c.strokeSegment(dipper[i][0], dipper[i][1], dipper[i + 1][0], dipper[i + 1][1], 4.2, 2.2, i / 7, (i + 1) / 7, 7)
  }
  // Close the Dipper bowl cleanly (star 7 -> star 4)
  c.strokeSegment(dipper[6][0], dipper[6][1], dipper[3][0], dipper[3][1], 3.4, 1.7, 6 / 7, 1.0, 6)
  for (let i = 0; i < dipper.length; i += 1) {
    c.stampNode(dipper[i][0], dipper[i][1], 10.0, 5.4, i / 7, 'star4', 8)
  }
  return c.toRgba()
}

// 14) giang_ho_thai_huyen_than_cong (T5) - WC3 Arcane/Chaos Vortex: Asymmetric 3-Arm Logarithmic Calligraphic Ink-Wave Spiral
function bakeThaiHuyenThanCong() {
  const c = createFlowCanvas()
  for (let arm = 0; arm < 3; arm += 1) {
    const baseA = (arm * TWO_PI) / 3
    const pts = []
    const steps = 42
    for (let s = 0; s <= steps; s += 1) {
      const u = s / steps
      const r = 18 + Math.pow(u, 1.08) * 101
      const ang = baseA + u * 3.85 + Math.sin(u * Math.PI * 2) * 0.08
      pts.push([CX + Math.cos(ang) * r, CY + Math.sin(ang) * r])
    }
    // Dynamic calligraphic brush thickness: thick middle sweep, razor-whipped tail
    c.strokePolyline(pts, 7.2, 3.6, 0.0, 1.0, 6, false, (u) => {
      const env = Math.sin(u * Math.PI * 0.88 + 0.12)
      return 0.30 + 0.90 * env
    })
    // Secondary trailing ink-flick brush slash flanking each spiral arm
    const flick = []
    for (let s = 0; s <= 16; s += 1) {
      const u = 0.35 + (s / 16) * 0.58
      const r = 24 + Math.pow(u, 1.05) * 96
      const ang = baseA + u * 3.85 - 0.32
      flick.push([CX + Math.cos(ang) * r, CY + Math.sin(ang) * r])
    }
    c.strokePolyline(flick, 3.8, 1.9, 0.35, 0.98, 5, false, (u) => 0.25 + 0.75 * Math.sin(u * Math.PI))
    // Expressive ink splatter dots off tail
    const tailEnd = pts[steps]
    c.stampNode(tailEnd[0], tailEnd[1], 5.4, 2.8, 0.98, 'circle', 6)
    const midTail = pts[Math.floor(steps * 0.78)]
    const mAng = Math.atan2(midTail[1] - CY, midTail[0] - CX) - 0.18
    c.stampNode(CX + Math.cos(mAng) * 112, CY + Math.sin(mAng) * 112, 4.4, 2.2, 0.86, 'diamond', 6)
  }
  return c.toRgba()
}

// 15) giang_ho_bac_minh_than_cong (T5) - PURE B&W Hollow-Center 64-Hexagram Outer Magic Circle (Pairs w/ Lang Ba!)
// CRITICAL INTERLOCKING GEOMETRY:
//   - r_norm < 0.48 (r < 61.4 px) MUST be 100% HOLLOW (alpha === 0) so Lang Ba's 2.4m inner Cuu Cung Do
//     fits edge-to-edge inside Bac Minh's 4.8m outer ring!
//   - 8 inner seam socket clasps at k*PI/4 + PI/8 lock seamlessly to Lang Ba's 8 octagon vertices!
//   - 64 Chu Dich Hexagrams (Luc Thap Tu Quai) occupy r = 78..104 px around the grand ring!
function bakeBacMinhThanCong() {
  const c = createFlowCanvas()
  const R_INNER_SEAM = 65.5   // r_norm = 0.512 (sits right on edge of r=0.50 Lang Ba aperture!)
  const R_WAVE_MID = 72.5
  const R_HEX_INNER = 78.5
  const R_HEX_OUTER = 104.0
  const R_GRAND_IN = 109.5
  const R_GRAND_OUT = 120.5

  // 1) Inner Interlocking Seam Collar (CCW pure-white qi stream) + Outer Grand Seal Rim (CW stream)
  c.strokeRing(R_INNER_SEAM, 4.4, 2.3, -1, 0.0, 6)
  c.strokeRing(R_GRAND_IN, 3.4, 1.7, -1, 0.25, 5)
  c.strokeRing(R_GRAND_OUT, 4.8, 2.5, 1, 0.0, 6)

  // 2) Abyssal-Tide Undulating Wave Circuit in inner channel (r = 70..75.5)
  const wavePts = []
  const wSteps = 128
  for (let i = 0; i < wSteps; i += 1) {
    const a = (i / wSteps) * TWO_PI
    const r = R_WAVE_MID + Math.sin(a * 16) * 2.8
    wavePts.push([CX + Math.cos(a) * r, CY + Math.sin(a) * r])
  }
  c.strokePolyline(wavePts, 2.4, 1.15, 0, 1, 4, true)

  // 3) 64 Authentic Chu Dich Hexagrams (Luc Thap Tu Quai, 0..63 binary 6-bar glyphs) in r = 78.5..104.0!
  for (let hi = 0; hi < 64; hi += 1) {
    const a = (hi / 64) * TWO_PI
    const ca = Math.cos(a); const sa = Math.sin(a)
    const tx = -sa; const ty = ca
    const ph = hi / 64
    // Permute bits cleanly so adjacent hexagrams show rich alternating broken/solid I-Ching texture
    const code = (hi * 29 + 11) & 63
    for (let bit = 0; bit < 6; bit += 1) {
      const rBar = R_HEX_INNER + bit * ((R_HEX_OUTER - R_HEX_INNER) / 5.2)
      const halfSpan = 2.0 + (bit / 5) * 0.75
      const solid = ((code >> bit) & 1) === 1
      if (solid) {
        c.strokeSegment(
          CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan,
          CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan,
          1.12, 0.58, ph, ph + 0.015, 4,
        )
      } else {
        const gap = 0.72
        c.strokeSegment(
          CX + ca * rBar - tx * halfSpan, CY + sa * rBar - ty * halfSpan,
          CX + ca * rBar - tx * gap, CY + sa * rBar - ty * gap,
          1.12, 0.58, ph, ph + 0.008, 4,
        )
        c.strokeSegment(
          CX + ca * rBar + tx * gap, CY + sa * rBar + ty * gap,
          CX + ca * rBar + tx * halfSpan, CY + sa * rBar + ty * halfSpan,
          1.12, 0.58, ph + 0.008, ph + 0.015, 4,
        )
      }
    }
  }

  // 4) 8 Octagonal Inner Seam Socket Clasps at k*PI/4 + PI/8 (exact interlock with Lang Ba's 8 octagon corners!)
  //    plus 8 outer abyssal diamond crests at the same 8 angles + 8 cardinal outer ticks!
  for (let k = 0; k < 8; k += 1) {
    const aOct = k * (Math.PI / 4) + Math.PI / 8
    const ph = k / 8
    c.stampNode(CX + Math.cos(aOct) * R_INNER_SEAM, CY + Math.sin(aOct) * R_INNER_SEAM, 5.2, 2.8, ph, 'diamond', 8)
    c.strokeSegment(
      CX + Math.cos(aOct) * R_GRAND_IN, CY + Math.sin(aOct) * R_GRAND_IN,
      CX + Math.cos(aOct) * 124.5, CY + Math.sin(aOct) * 124.5,
      3.6, 1.8, ph, ph + 0.06, 7,
    )
    c.stampNode(CX + Math.cos(aOct) * R_GRAND_OUT, CY + Math.sin(aOct) * R_GRAND_OUT, 5.6, 3.0, ph, 'diamond', 8)

    const aCard = k * (Math.PI / 4)
    c.strokeSegment(
      CX + Math.cos(aCard) * R_GRAND_IN, CY + Math.sin(aCard) * R_GRAND_IN,
      CX + Math.cos(aCard) * 124.0, CY + Math.sin(aCard) * 124.0,
      2.8, 1.4, fract(1 - ph), fract(1 - ph + 0.05), 6,
    )
  }

  // Strictly enforce 100% hollow center r_norm < 0.475 (r < 60.8 px) -> alpha === 0!
  c.clearInsideRadius(60.8)
  return c.toRgba()
}

const AURA_BUILDERS = [
  { id: 'co_ban_noi_cong', tier: 1, label: 'T1 Co Ban (Breath Orbit)', ink: 0x101b16, pri: 0x73b496, acc: 0xe4f7ec, build: bakeCoBanNoiCong },
  { id: 'thieu_lam_thien_tong_van_thu', tier: 2, label: 'T2 Thien Tong (Devotion Cross)', ink: 0x261505, pri: 0xd49a34, acc: 0xffe6a8, build: bakeThienTongVanThu },
  { id: 'vo_dang_noi_dan_tam_phap', tier: 2, label: 'T2 Noi Dan (Brilliance Orbits)', ink: 0x0b1f22, pri: 0x48b8a8, acc: 0xc8fff6, build: bakeNoiDanTamPhap },
  { id: 'thieu_lam_kim_chung_trao', tier: 3, label: 'T3 Kim Chung (Iron Octagon)', ink: 0x241604, pri: 0xe2aa32, acc: 0xffec9e, build: bakeKimChungTrao },
  { id: 'vo_dang_cuu_duong_cong', tier: 3, label: 'T3 VD Cuu Duong (9-Sunburst)', ink: 0x261406, pri: 0xe68c2e, acc: 0xffe8a4, build: bakeVoDangCuuDuong },
  { id: 'giang_ho_van_doc_chan_kinh', tier: 3, label: 'T3 Van Doc (5-Thorn Pentagram)', ink: 0x140a1d, pri: 0x5cc448, acc: 0xc078ff, build: bakeVanDocChanKinh },
  { id: 'giang_ho_huyen_am_tam_phap', tier: 3, label: 'T3 Huyen Am (6-Snowflake)', ink: 0x081424, pri: 0x4ca0de, acc: 0xd4f4ff, build: bakeHuyenAmTamPhap },
  { id: 'giang_ho_thien_nhan_quyet', tier: 3, label: 'T3 Thien Nhan (4-Scythe Wheel)', ink: 0x22080b, pri: 0xd6403c, acc: 0xffbea8, build: bakeThienNhanQuyet },
  { id: 'thieu_lam_cuu_duong_cong', tier: 4, label: 'T4 TL Cuu Duong (12-Dharma)', ink: 0x260d04, pri: 0xe86c22, acc: 0xffd86e, build: bakeThieuLamCuuDuong },
  { id: 'vo_dang_thai_cuc_than_cong', tier: 4, label: 'T4 Thai Cuc (YinYang Bagua)', ink: 0x0c1619, pri: 0x3da49e, acc: 0xf4fbf8, build: bakeThaiCucThanCong },
  { id: 'giang_ho_than_chieu_cong', tier: 4, label: 'T4 Than Chieu (8-Petal Lotus)', ink: 0x0e1522, pri: 0x5b8ec4, acc: 0xfff0c4, build: bakeThanChieuCong },
  { id: 'thieu_lam_dich_can_kinh', tier: 5, label: 'T5 Dich Can (16-Vajra Mandala)', ink: 0x221403, pri: 0xe2a628, acc: 0xfff4bc, build: bakeDichCanKinh },
  { id: 'vo_dang_thuan_duong_vo_cuc', tier: 5, label: 'T5 Thuan Duong (7-Star Astrolabe)', ink: 0x180b24, pri: 0x8e5ad0, acc: 0xffe088, build: bakeThuanDuongVoCuc },
  { id: 'giang_ho_thai_huyen_than_cong', tier: 5, label: 'T5 Thai Huyen (3-Arm Spiral)', ink: 0x080e14, pri: 0x4882ab, acc: 0xe0f4ff, build: bakeThaiHuyenThanCong },
  { id: 'giang_ho_bac_minh_than_cong', tier: 5, label: 'T5 Bac Minh (64-Hex B&W Hollow)', ink: 0x0c0f14, pri: 0xd8dfe8, acc: 0xf2f5f8, build: bakeBacMinhThanCong },
]

function simulateFlowShader(flowRgba, inkHex, priHex, accHex, tSec) {
  const ink = hexToRgb01(inkHex).map((v) => Math.pow(v, 2.2) * 0.45)
  const pri = hexToRgb01(priHex).map((v) => Math.pow(v, 2.2))
  const acc = hexToRgb01(accHex).map((v) => Math.pow(v, 2.2))
  const out = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i += 1) {
    const a = flowRgba[i * 4 + 3] / 255
    if (a <= 0.01) continue
    const inkM = flowRgba[i * 4] / 255
    const condM = flowRgba[i * 4 + 1] / 255
    const ph = flowRgba[i * 4 + 2] / 255

    const d1 = fract(tSec * 0.68 - ph)
    const c1 = Math.exp(-d1 * 8.5) * (1 - smoothstep(0.94, 1.0, d1)) + smoothstep(0.94, 1.0, d1) * 0.85
    const d2 = fract(-tSec * 0.92 - ph + 0.5)
    const c2 = Math.exp(-d2 * 10.5) * (1 - smoothstep(0.95, 1.0, d2)) + smoothstep(0.95, 1.0, d2) * 0.72
    const wave = clamp01(Math.max(c1, c2 * 0.84))
    const glint = smoothstep(0.72, 0.97, wave)

    const baseMix = 0.28 + 0.66 * Math.pow(wave, 0.85) + glint * 0.22
    const lr = ink[0] * (1 - condM) + (pri[0] * (1 - wave * 0.82) + acc[0] * (wave * 0.82)) * baseMix * condM
    const lg = ink[1] * (1 - condM) + (pri[1] * (1 - wave * 0.82) + acc[1] * (wave * 0.82)) * baseMix * condM
    const lb = ink[2] * (1 - condM) + (pri[2] * (1 - wave * 0.82) + acc[2] * (wave * 0.82)) * baseMix * condM

    out[i * 4] = Math.min(255, Math.round(Math.pow(clamp01(lr), 1 / 2.2) * 255))
    out[i * 4 + 1] = Math.min(255, Math.round(Math.pow(clamp01(lg), 1 / 2.2) * 255))
    out[i * 4 + 2] = Math.min(255, Math.round(Math.pow(clamp01(lb), 1 / 2.2) * 255))
    out[i * 4 + 3] = Math.round(clamp01(a * Math.max(inkM * 0.96, condM * (0.86 + 0.14 * wave))) * 255)
  }
  return out
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(path.dirname(CONTACT_OUT), { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w5c-auras-'))
  try {
    const manifestMeta = []
    for (const entry of AURA_BUILDERS) {
      const flowRgba = entry.build()
      // Verify Bac Minh hollow center invariant (r_norm < 0.45 -> alpha === 0)
      if (entry.id === 'giang_ho_bac_minh_than_cong') {
        for (let y = 0; y < H; y += 1) {
          for (let x = 0; x < W; x += 1) {
            const rn = Math.hypot(x + 0.5 - CX, y + 0.5 - CY) / (W * 0.5)
            if (rn < 0.45 && flowRgba[(y * W + x) * 4 + 3] !== 0) {
              throw new Error(`Bac Minh hollow center violated at (${x},${y}) r_norm=${rn.toFixed(3)}`)
            }
          }
        }
      }
      const rawPng = path.join(tmpDir, `${entry.id}_raw.png`)
      fs.writeFileSync(rawPng, encodePNG(W, H, flowRgba))
      const simDayPng = path.join(tmpDir, `${entry.id}_sim0.png`)
      const simPhasePng = path.join(tmpDir, `${entry.id}_sim1.png`)
      fs.writeFileSync(simDayPng, encodePNG(W, H, simulateFlowShader(flowRgba, entry.ink, entry.pri, entry.acc, 0.25)))
      fs.writeFileSync(simPhasePng, encodePNG(W, H, simulateFlowShader(flowRgba, entry.ink, entry.pri, entry.acc, 0.72)))
      const outWebp = path.join(OUT_DIR, `aura_${entry.id}.webp`)
      manifestMeta.push({ id: entry.id, label: entry.label, rawPng, simDayPng, simPhasePng, outWebp })
    }

    const metaPath = path.join(tmpDir, 'meta.json')
    fs.writeFileSync(metaPath, JSON.stringify({ items: manifestMeta, contactOut: CONTACT_OUT }), 'utf8')
    const pyCode = `
import json, os, sys
from PIL import Image, ImageDraw
cfg = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
items = cfg['items']
for it in items:
    im = Image.open(it['rawPng']).convert('RGBA')
    im.save(it['outWebp'], 'WEBP', lossless=True, quality=100, method=6)
    sz = os.path.getsize(it['outWebp'])
    print(f"[BAKED] aura_{it['id']}.webp ({im.width}x{im.height}, {sz} B)")

# Build 5x3 high-res contact sheet (each card shows Daylight Sand + Night Ground side-by-side at 2 phases!)
COLS = 5
ROWS = 3
SUB = 152
PAD = 10
HDR = 24
CARD_W = SUB * 2 + 6
CARD_H = HDR + SUB + 6
total_w = PAD + COLS * (CARD_W + PAD)
total_h = PAD + ROWS * (CARD_H + PAD) + 34
sheet = Image.new('RGBA', (total_w, total_h), (20, 22, 28, 255))
draw = ImageDraw.Draw(sheet)
draw.text((14, 10), 'Wave 5C - All 15 Distinct WC3-Inspired Heart Method Auras (Left: Daylight Sand t=0.25s | Right: Night Ground t=0.72s)', fill=(242, 232, 200, 255))

for idx, it in enumerate(items):
    col = idx % COLS
    row = idx // COLS
    x0 = PAD + col * (CARD_W + PAD)
    y0 = 34 + PAD + row * (CARD_H + PAD)
    draw.rectangle([x0, y0, x0 + CARD_W, y0 + CARD_H], fill=(32, 36, 46, 255), outline=(88, 96, 114, 255))
    draw.text((x0 + 6, y0 + 5), f"{idx+1:02d}. {it['label']}", fill=(238, 240, 246, 255))
    s0 = Image.open(it['simDayPng']).convert('RGBA').resize((SUB, SUB), Image.BILINEAR)
    s1 = Image.open(it['simPhasePng']).convert('RGBA').resize((SUB, SUB), Image.BILINEAR)
    bg_day = Image.new('RGBA', (SUB, SUB), (194, 178, 148, 255))
    bg_day.alpha_composite(s0, (0, 0))
    bg_night = Image.new('RGBA', (SUB, SUB), (18, 22, 32, 255))
    bg_night.alpha_composite(s1, (0, 0))
    sheet.alpha_composite(bg_day, (x0 + 2, y0 + HDR + 2))
    sheet.alpha_composite(bg_night, (x0 + SUB + 4, y0 + HDR + 2))

sheet.save(cfg['contactOut'])
print(f"[CONTACT] {cfg['contactOut']} ({sheet.width}x{sheet.height})")
`
    const pyFile = path.join(tmpDir, 'pack.py')
    fs.writeFileSync(pyFile, pyCode, 'utf8')
    const res = spawnSync('python', [pyFile, metaPath], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Python WebP/contact bake failed: ${res.stderr || res.stdout}`)
    process.stdout.write(res.stdout)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main()
