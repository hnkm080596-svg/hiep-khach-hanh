#!/usr/bin/env node
// Bake all 8 HD-2D 16 FPS combat flipbooks for the 6 Origin Basic skills using patch-gg/pixelfx (MIT):
//   1) combat/basic-fist-imprint   (basic_fist_imprint.webp, 88x88)   - Quyen 3-imprint body seal
//   2) combat/basic-dao-cleave     (basic_dao_cleave.webp, 144x104)   - Heavy steel-amber saber cleave
//   3) combat/basic-con-smash      (basic_con_smash.webp, 128x128)    - Vertical wood-dust staff ground slam
//   4) combat/sword-slash          (combat_sword_slash.webp, 136x104) - Silver-mist sword arc
//   5) combat/sword-impact         (combat_sword_impact.webp, 136x80) - Silver-mist cross impact
//   6) combat/basic-amkhi-ray      (basic_amkhi_ray.webp, 96x32)      - Piercing silver needle ray
//   7) combat/basic-amkhi-hit      (basic_amkhi_hit.webp, 88x88)      - Crisp silver cross burst
//   8) combat/basic-cam-wave       (basic_cam_wave.webp, 160x160)     - 360-deg radial zither soundwaves
// Also updates public/assets/hd2d/fx/fx-manifest.json and writes basic6_pixelfx_contact_sheet.png.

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
const CONTACT_SHEET_OUT =
  'C:\\Users\\hnkm0\\.gemini\\antigravity\\brain\\1f8d1254-7ab6-4fae-9122-49e60cef4872\\basic6_pixelfx_contact_sheet.png'

const core = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'core', 'index.js')).href)
const meleeLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'melee', '_lib.js')).href)
const impactsLib = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'impacts', '_lib.js')).href)
const hitSparkMod = await import(pathToFileURL(path.join(PIXELFX_ROOT, 'src', 'fx', 'impacts', 'hit-spark.js')).href)

const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

// --- 1. Bo 1: Quyen Phap Co Ban (Pure Blunt Impact Burst - ZERO hand/fist icon) ---
const fistImprintMod = {
  meta: {
    name: 'Basic Fist Blunt Impact',
    desc: 'Crisp binary-alpha pixel impact starburst, broken shock arcs, kinetic wedges, and dithered warm dust.',
    tags: ['melee', 'fist', 'punch', 'impact', 'one-shot'],
    size: [56, 56],
    origin: [28, 28],
    duration: 0.48,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#141114', '#3b2e26', '#786656', '#b5a189', '#e6cfa3', '#fff0c8', '#ffffff'],
      seed: 13,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    const R = new core.Rng(o.seed)
    const ph = R.range(0, core.TAU)
    const aim = -0.18
    const spikes = impactsLib.spikes(R, 8, aim, { len: [10, 16], w: [1.5, 2.2], fwd: 0.5, back: 0.35, jag: 0.72, jit: 0.2 })
    const wedges = Array.from({ length: 6 }, (_, i) => ({
      a: (i / 6) * core.TAU + R.range(-0.2, 0.2),
      len: R.range(5, 10),
      w: R.range(2.2, 3.6),
      r0: R.range(7, 10),
      t0: R.range(0.0, 0.025),
      out: R.range(0.035, 0.055),
      back: R.range(0.08, 0.12),
    }))
    const segs = Array.from({ length: 5 }, (_, i) => ({
      a: aim + (i / 5) * core.TAU + R.range(-0.18, 0.18),
      gap: R.range(0.55, 0.82),
      dr: R.range(0.15, 0.38),
      w: R.range(0.7, 1.25),
    }))
    const puffs = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * core.TAU + R.range(-0.22, 0.22)
      const spd = R.range(24, 62)
      const life = R.range(0.24, 0.38)
      return {
        x: Math.cos(a) * R.range(5, 9),
        y: Math.sin(a) * R.range(4, 8),
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.75 - R.range(4, 14),
        r: R.range(2.1, 4.1),
        t0: R.range(0.04, 0.09),
        life,
        max: life,
      }
    })
    const ps = new core.Particles({ rng: R, ground: () => 22, sparks: [C[6], C[5], C[4], C[3]] })
    const bits = new core.Bits({ ground: () => 22 })
    for (let i = 0; i < 8; i += 1) {
      const a = R.range(0, core.TAU)
      const spd = R.range(58, 130)
      ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * spd, Math.sin(a) * spd, R.range(0.14, 0.26), i < 4 ? C[6] : C[5], 1, R.range(0, 0.04))
    }
    for (let i = 0; i < 5; i += 1) {
      const a = -Math.PI * 0.5 + R.range(-1.4, 1.4)
      const spd = R.range(42, 96)
      bits.add({ kind: core.B.CHUNK, x: R.range(-4, 4), y: R.range(-4, 4), vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, g: 0.9, drag: 0.65, bounce: 0.3, life: R.range(0.22, 0.36), a: R.range(0, core.TAU), va: R.range(-10, 10), s: 1 })
    }
    let t = 0
    return {
      update(dt) {
        t += dt
        for (const q of puffs) {
          if (t < q.t0) continue
          q.life -= dt
          q.vx -= q.vx * 4.5 * dt
          q.vy -= q.vy * 4.5 * dt
          q.x += q.vx * dt
          q.y += q.vy * dt
        }
        ps.update(dt)
        bits.update(dt)
      },
      draw(p) {
        if (t >= 0.41) return
        // f0..f1 uneven blunt core blob (lumpy organic silhouette, never symmetric circle)
        if (t < 0.09) {
          const R0 = t < 0.04 ? 8.6 : 6.2
          p.shade(-13, -13, 13, 13, (lx, ly, out) => {
            const d = Math.hypot(lx, ly * 1.08)
            const a = Math.atan2(ly, lx)
            const ro = R0 * (1 + 0.16 * Math.sin(5 * a + ph) + 0.09 * Math.cos(7 * a - ph))
            if (d > ro) return
            const q = d / ro
            out.c = t < 0.04 ? (q < 0.55 ? C[6] : q < 0.85 ? C[5] : C[4]) : q < 0.38 ? C[6] : q < 0.78 ? C[5] : C[3]
            out.a = 1
          })
        }
        // Asymmetric broken shock ring expanding cleanly across f1..f3
        const ru = core.clamp((t - 0.03) / 0.22)
        if (t >= 0.03 && ru < 0.98) {
          const rRing = 8 + 13 * core.ease.outCubic(ru)
          const th = Math.max(0.8, 2.8 * (1 - ru * 0.75))
          const ci = ru < 0.25 ? 6 : ru < 0.55 ? 5 : ru < 0.8 ? 4 : 3
          impactsLib.brokenRing(p, 0, 0, rRing, th, segs, 0.2 + ru * 0.72, C[ci], C[Math.max(1, ci - 2)], 1 - Math.pow(ru, 1.4), 0.94, 24)
        }
        // Crisp uneven impact starburst & snap ticks (f0..f2)
        if (t < 0.14) {
          const su = t / 0.14
          const sc = su < 0.32 ? 0.82 : su < 0.65 ? 1.15 : 0.92
          const th = su < 0.35 ? 1.0 : su < 0.7 ? 0.72 : 0.35
          impactsLib.star(p, 0, 0, spikes, sc, th, [C[1], C[3], C[5], C[6]], 1 - su * 0.5, 2.0)
        }
        // Radial kinetic wedges snapping out and back on impact
        for (const w of wedges) {
          const u = t - w.t0
          if (u < 0 || u > w.out + w.back) continue
          const s = u < w.out ? core.ease.outCubic(u / w.out) : 1 - core.ease.inQuad((u - w.out) / w.back)
          const L = w.len * s
          if (L < 1.2) continue
          const ca = Math.cos(w.a)
          const sa = Math.sin(w.a)
          const r0 = w.r0 + 2.2 * s
          const hw = (w.w * (0.65 + 0.35 * s)) * 0.5
          const tip = [ca * r0, sa * r0]
          const end = [ca * (r0 + L), sa * (r0 + L)]
          const nrm = [-sa * hw, ca * hw]
          const makeWedge = (g) => [
            [tip[0] - ca * g, tip[1] - sa * g],
            [end[0] + nrm[0] * (1 + g * 0.4) + ca * g, end[1] + nrm[1] * (1 + g * 0.4) + sa * g],
            [end[0] - nrm[0] * (1 + g * 0.4) + ca * g, end[1] - nrm[1] * (1 + g * 0.4) + sa * g],
          ]
          p.poly(makeWedge(1), C[1])
          p.poly(makeWedge(0), u < w.out + 0.025 ? C[6] : C[5])
        }
        // Hard-pixel 2-tone dust puffs + Bayer dither dissolve (zero translucent blur!)
        for (const q of puffs) {
          const k = q.life / q.max
          if (t < q.t0 || k <= 0.05) continue
          const r = q.r * (0.72 + (1 - k) * 0.48)
          const da = Math.pow(k, 1.15) * Math.min(1, (t - q.t0) / 0.025)
          p.shade(q.x - r - 1, q.y - r - 1, q.x + r + 1, q.y + r + 1, (lx, ly, out) => {
            const dx = lx - q.x
            const dy = ly - q.y
            const d = Math.hypot(dx, dy)
            if (d > r) return
            const lit = (dx + dy) / Math.max(1, r)
            out.c = lit < -0.25 ? C[4] : lit < 0.45 ? C[3] : C[2]
            out.a = da
          })
        }
        for (const b of bits.list) {
          if (b.life <= 0) continue
          const fa = Math.min(1, b.life / 0.14)
          p.dot(b.x, b.y, C[3], fa)
          p.dot(b.x + 1, b.y, C[2], fa)
        }
        ps.draw(p)
      },
    }
  },
}

// --- 2. Bo 2: Dao Phap Co Ban (Heavy Sweeping Bronze-Gold-Ink Saber Cleave) ---
const daoCleaveMod = {
  meta: {
    name: 'Basic Dao Heavy Cleave',
    desc: 'Broad sweeping heavy saber chop with dry-brush ink teeth, bronze-gold belly, and tangent steel sparks.',
    tags: ['melee', 'slash', 'saber', 'combat', 'one-shot'],
    size: [96, 76],
    origin: [32, 48],
    duration: 0.50,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#121014', '#382216', '#7a4620', '#bd7a32', '#e8b65c', '#f7dfa4', '#fff6dc', '#ffffff'],
      sparks: ['#ffffff', '#fff6dc', '#e8b65c', '#bd7a32'],
      seed: 21,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => 24, sparks: o.sparks })
    const A = meleeLib.swing({
      cx: 4,
      cy: -8,
      R: 38,
      sy: 0.78,
      rot: 0.18,
      a0: -2.25,
      a1: 0.92,
      span: 3.17,
      dir: 1,
      W: 16,
      t0: 0,
      sweep: 0.145,
      hold: 0.045,
      trail: 0.24,
      ramp: C,
      hot: 0.30,
    })
    const E = meleeLib.swing({
      ...A,
      R: 28,
      W: 5.5,
      a0: A.a0 + 0.32,
      span: 2.65,
      t0: 0.035,
      sweep: 0.135,
      hold: 0.03,
      trail: 0.20,
      ramp: C.slice(0, 6),
      hot: 0,
    })
    const tip = meleeLib.slashEnd(A)
    if (!Number.isFinite(tip.x) || !Number.isFinite(tip.y)) {
      throw new Error('Non-finite swing geometry in daoCleaveMod')
    }
    let t = 0
    let landed = false
    return {
      update(dt) {
        t += dt
        if (!landed && t >= 0.135) {
          landed = true
          for (let i = 0; i < 12; i += 1) {
            const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.55, 0.55)
            const sp = R.range(110, 235)
            ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.14, 0.28))
          }
          meleeLib.shavings(ps, R, A, 10, [C[6], C[5], C[4]], 0.35)
        }
        ps.update(dt)
      },
      draw(p) {
        if (t >= 0.44) return
        // Controlled non-saturating sweep acceleration so f0->f1->f2 physically travels down the chop arc.
        const drawChop = (sw, inner) => {
          const u = t - sw.t0
          if (u < 0) return
          const life = sw.sweep + sw.hold + sw.trail
          const pHead = core.clamp(u / sw.sweep)
          const head = inner ? Math.pow(pHead, 0.95) : (0.38 * pHead + 0.62 * pHead * pHead)
          const tail = core.smooth(sw.sweep + sw.hold, life, u)
          const age = core.clamp(u / life)
          const U = sw.span * Math.max(0.32, head)
          const T = sw.span * tail
          const W = sw.W * (1 - tail * 0.55)
          if (tail < 1 && U - T > 0.02) {
            meleeLib.smear(p, sw, T, U, W, (uu, r, out) => {
              const v = (uu - T) / (U - T)
              let w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 2.0)), 0.58)
              if (!inner && v < 0.38) {
                const tooth = 0.5 + 0.5 * core.noise(uu * 11.5 + 2.1, o.seed)
                w *= 0.64 + 0.36 * tooth
              }
              if (w < 0.45) return
              const q = (sw.R - r) / w
              if (q < 0 || q > 1) return
              const idx = inner
                ? Math.round(q * 4 + age * 2.2 - v * 0.6)
                : (q < 0.24 && age < 0.52 ? 0 : Math.round(q * 7 * 0.72 + age * 2.4 - v * 0.85 + 0.32))
              out.c = sw.ramp[(sw.ramp.length - 1) - core.clamp(idx, 0, sw.ramp.length - 1)]
              out.a = Math.min(1, v / 0.32) * (1 - tail * 0.18)
            })
          }
          if (!inner) {
            const th = 0.72 * (1 - core.clamp((u - sw.sweep - sw.hold) / (sw.trail + 0.12)))
            if (tail > 0.02 && th > 0.04) {
              meleeLib.trace(p, sw, sw.R - 1, 0, T, C[3], (uu) => th * (0.45 + 0.55 * (uu / sw.span)))
            }
          }
        }
        drawChop({ ...E, sweep: 0.145, t0: 0.028 }, true)
        drawChop({ ...A, sweep: 0.155 }, false)
        const g = t - 0.135
        if (g >= 0 && g < 0.21) {
          const gk = 1 - g / 0.21
          core.sparkle(p, tip.x, tip.y, 8 * core.ease.outBack(Math.min(1, g / 0.045)) * gk, C[7], C[5], 0.55)
        }
        ps.draw(p)
      },
    }
  },
}

// Draw an unmistakable real wooden quarterstaff with walnut woodgrain shading and brass ferrules.
function drawWoodenQuarterstaff(p, px, py, angleRad, lenPx, halfW, woodCols, metalCols, inkCol, alpha = 1) {
  const cs = Math.cos(angleRad)
  const sn = Math.sin(angleRad)
  const x0 = px - cs * 3
  const y0 = py - sn * 3
  const x1 = px + cs * lenPx
  const y1 = py + sn * lenPx
  const bx0 = Math.min(x0, x1) - halfW - 2
  const by0 = Math.min(y0, y1) - halfW - 2
  const bx1 = Math.max(x0, x1) + halfW + 2
  const by1 = Math.max(y0, y1) + halfW + 2
  p.shade(bx0, by0, bx1, by1, (lx, ly, out) => {
    const dx = lx - px
    const dy = ly - py
    const s = dx * cs + dy * sn
    if (s < -3.0 || s > lenPx) return
    const perp = -dx * sn + dy * cs
    const u = s / lenPx
    const isTipBand = u < 0.14 || u > 0.86
    const effW = isTipBand ? halfW + 0.35 : halfW
    if (Math.abs(perp) > effW + 1.0) return
    if (Math.abs(perp) > effW || s < -2.2 || s > lenPx - 0.8) {
      out.c = inkCol
      out.a = alpha
      return
    }
    const isCollar = (u >= 0.13 && u <= 0.17) || (u >= 0.83 && u <= 0.87)
    if (isCollar) {
      out.c = inkCol
      out.a = alpha
      return
    }
    if (isTipBand) {
      out.c = perp < -0.5 ? metalCols[2] : perp < 0.8 ? metalCols[1] : metalCols[0]
    } else {
      const grain = Math.sin(s * 0.55) > 0.65 && perp > 0 ? 1 : 0
      out.c = grain ? woodCols[0] : perp < -0.6 ? woodCols[2] : perp < 0.85 ? woodCols[1] : woodCols[0]
    }
    out.a = alpha
  })
}

// --- 3. Bo 3: Con Phap Co Ban (Real Wooden Quarterstaff Slam + Dust Shock Ring + Pebbles) ---
const conSmashMod = {
  meta: {
    name: 'Basic Con Wooden Staff Slam',
    desc: 'Real walnut-and-brass quarterstaff swings down from overhead, slams stone floor with starburst, dust ring, cracks, and debris.',
    tags: ['melee', 'staff', 'smash', 'blunt', 'ground', 'one-shot'],
    size: [88, 88],
    origin: [44, 68],
    duration: 0.50,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#18120e', '#4a2e1a', '#8b5830', '#c98d4f', '#d8c094', '#fff0c8', '#ffffff'],
      metal: ['#6d5634', '#b8934e', '#ecd28c'],
      dust: ['#544b40', '#857766', '#b8aa96'],
      seed: 33,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    const M = core.fit(o.metal, 3)
    const D = core.fit(o.dust, 3)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => 2, sparks: [C[6], C[5], C[3]] })
    const bits = new core.Bits({ ground: () => 2 })
    const crks = impactsLib.makeCracks(R, 4, { len: [10, 20], dive: 0.65, maxY: 11, forks: 0.35, x0: [2, 6] })
    const spikes = impactsLib.spikes(R, 7, -Math.PI * 0.5, { len: [9, 15], w: [1.5, 2.2], fwd: 0.7, back: 0.0, jag: 0.75, jit: 0.16 })
    const ringSegs = Array.from({ length: 6 }, (_, i) => ({
      a: (i / 6) * core.TAU + R.range(-0.15, 0.15),
      gap: R.range(0.38, 0.65),
      dr: R.range(0.12, 0.30),
      w: R.range(0.75, 1.15),
    }))
    const puffs = Array.from({ length: 18 }, (_, i) => {
      const ang = -Math.PI + (i / 17) * Math.PI + R.range(-0.18, 0.18)
      const spd = R.range(26, 94) * (i % 3 === 0 ? 1.15 : 0.75)
      const life = R.range(0.18, 0.31)
      return {
        x: Math.cos(ang) * R.range(2, 10),
        y: -R.range(0.5, 4.0),
        vx: Math.cos(ang) * spd,
        vy: -Math.abs(Math.sin(ang)) * R.range(10, 34),
        r: R.range(1.6, 3.6),
        t0: 0.125 + R.range(0.0, 0.055),
        life,
        max: life,
      }
    })
    const IMPACT_T = 0.125
    let t = 0
    let hit = false
    return {
      update(dt) {
        t += dt
        if (!hit && t >= IMPACT_T) {
          hit = true
          for (let i = 0; i < 10; i += 1) {
            const ang = -Math.PI * 0.5 + R.range(-1.25, 1.25)
            const sp = R.range(72, 165)
            ps.spawn(core.P.SPARK, R.range(-4, 4), -2, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.14, 0.25))
          }
          for (let i = 0; i < 9; i += 1) {
            const side = R.sign()
            bits.add({
              kind: core.B.CHUNK,
              x: side * R.range(1, 7),
              y: -2,
              vx: side * R.range(28, 95),
              vy: -R.range(78, 175),
              g: 0.95,
              drag: 0.45,
              bounce: 0.36,
              life: R.range(0.26, 0.35),
              a: R.range(0, core.TAU),
              va: R.range(-12, 12),
              s: i % 3 === 0 ? 2 : 1,
            })
          }
        }
        for (const q of puffs) {
          if (t < q.t0) continue
          q.life -= dt
          q.vx -= q.vx * 4.0 * dt
          q.vy -= q.vy * 3.5 * dt
          q.x += q.vx * dt
          q.y += q.vy * dt
        }
        ps.update(dt)
        bits.update(dt)
      },
      draw(p) {
        if (t >= 0.435) return
        // Staff kinematics across f0..f4 (overhead -> smear slam -> ground strike -> rebound -> Bayer dissolve)
        const staffLen = 35
        let px = -34
        let py = -5
        let ang = 0.14
        let staffAlpha = 1
        if (t < 0.06) {
          px = -28
          py = -22
          ang = -1.72
        } else if (t < IMPACT_T) {
          px = -31
          py = -14
          ang = -0.68
        } else if (t < 0.185) {
          px = -34
          py = -5
          ang = 0.14
        } else if (t < 0.25) {
          px = -34
          py = -7
          ang = -0.22
        } else if (t < 0.31) {
          px = -34
          py = -8
          ang = -0.24
          staffAlpha = 0.56
        } else {
          staffAlpha = 0
        }

        // Downward anticipation ticks above staff on f0
        if (t < 0.06) {
          for (const sy of [-56, -47, -38]) {
            p.line(-31, sy, -29, sy + 5, C[5], 0.9)
          }
        }

        // Bold wood-cream motion smear wedge behind the slamming staff on f1 -> f2 edge
        if (t >= 0.06 && t < 0.185) {
          const arcEnd = t < IMPACT_T ? -0.68 : 0.14
          const arcStart = t < IMPACT_T ? -1.72 : -0.95
          const smearA = t < IMPACT_T ? 1.0 : 0.48
          const arcSw = meleeLib.swing({ cx: -31, cy: -14, R: 35, sy: 1, rot: 0, a0: arcStart, dir: 1 })
          meleeLib.smear(p, arcSw, 0, Math.max(0.1, arcEnd - arcStart), 13, (uu, r, out) => {
            const v = uu / Math.max(0.05, arcEnd - arcStart)
            const w = 13 * Math.pow(v, 0.75)
            const q = (35 - r) / Math.max(1, w)
            if (q < 0 || q > 1) return
            out.c = q < 0.28 && v > 0.55 ? C[6] : v > 0.5 ? C[5] : C[4]
            out.a = smearA * (0.28 + 0.72 * v)
          })
        }

        // Floor cracks and blunt shock dome + impact starburst at ground contact (f2..f3)
        const qImp = t - IMPACT_T
        if (qImp >= 0 && qImp < 0.29) {
          const ku = qImp / 0.29
          // Dark floor cracks radiating under staff tip at (0, 0)
          impactsLib.drawCracks(
            p,
            crks,
            (c) => Math.min(c.len, (0.35 + 0.65 * core.ease.outCubic(Math.min(1, qImp / 0.08))) * c.len),
            (d) => Math.max(0, 1 - qImp / 0.14 - d / 24),
            [C[6], C[5], C[3], C[2]],
            C[0],
            D[2],
            ku < 0.68 ? 1 : 1 - (ku - 0.68) / 0.32,
          )
          // Elliptical ground shock dust ring flat across courtyard stone
          const rRing = 8 + 22 * core.ease.outCubic(ku)
          const th = Math.max(0.8, 2.6 * (1 - ku * 0.65))
          const ringC = ku < 0.25 ? C[5] : ku < 0.55 ? C[4] : D[1]
          impactsLib.brokenRing(p, 0, 1, rRing, th, ringSegs, 0.12 + ku * 0.72, ringC, D[0], 1 - Math.pow(ku, 1.3), 0.38, 16)
          // Blinding 1-frame impact starburst & semicircular dome right on strike (f2)
          if (qImp < 0.09) {
            const du = qImp / 0.09
            const rDome = 8 + 8 * core.ease.outCubic(du)
            p.shade(-rDome - 1, -rDome - 1, rDome + 1, 0, (lx, ly, out) => {
              const e = rDome - Math.hypot(lx, ly * 1.15)
              if (e < 0 || e > 3.2 || ly > 0) return
              out.c = e < 1.3 ? C[6] : C[5]
              out.a = 1 - du * 0.5
            })
            impactsLib.star(p, 0, -2, spikes, 0.85 + du * 0.25, 1.0 - du * 0.45, [C[1], C[3], C[5], C[6]], 1, 2.2)
          }
        }

        // Rebound speed ticks above tip on f3
        if (t >= 0.185 && t < 0.25) {
          p.line(-3, -22, 4, -20, C[5], 0.9)
          p.line(-6, -26, 2, -24, C[4], 0.8)
        }

        // Real wooden quarterstaff drawn cleanly over smear and behind front dust/sparks
        if (staffAlpha > 0.05) {
          drawWoodenQuarterstaff(p, px, py, ang, staffLen, 2.2, [C[1], C[2], C[3]], M, C[0], staffAlpha)
        }

        // Hard-pixel bilateral dust clouds + bouncing stone grit cubes
        for (const q of puffs) {
          const k = q.life / q.max
          if (t < q.t0 || k <= 0.05) continue
          const r = q.r * (0.75 + (1 - k) * 0.55)
          const da = Math.pow(k, 1.15) * Math.min(1, (t - q.t0) / 0.025)
          p.shade(q.x - r - 1, q.y - r - 1, q.x + r + 1, q.y + r + 1, (lx, ly, out) => {
            const dx = lx - q.x
            const dy = ly - q.y
            const d = Math.hypot(dx, dy)
            if (d > r) return
            const lit = (dx + dy) / Math.max(1, r)
            out.c = lit < -0.2 ? D[2] : lit < 0.45 ? D[1] : D[0]
            out.a = da
          })
        }
        for (const b of bits.list) {
          if (b.life <= 0) continue
          const fa = Math.min(1, b.life / 0.14)
          p.dot(b.x, b.y, D[2], fa)
          if (b.s > 1) p.dot(b.x + 1, b.y, D[1], fa)
        }
        ps.draw(p)
      },
    }
  },
}

// --- 4. Bo 4: Kiem Phap Co Ban (Sleek Razor Straight-Sword Lash + Diagonal Slash-Cut Flash) ---
const kiemSlashMod = {
  meta: {
    name: 'Basic Kiem Razor Lash',
    desc: 'Fast flattened horizontal-diagonal azure-silver straight-sword cut with sweeping curve speed streaks and razor tip glint.',
    tags: ['melee', 'slash', 'sword', 'combat', 'one-shot'],
    size: [96, 64],
    origin: [28, 36],
    duration: 0.48,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#101724', '#1d3354', '#2f5d94', '#5496d4', '#96ccf2', '#d4eefc', '#f2faff', '#ffffff'],
      sparks: ['#ffffff', '#d4eefc', '#96ccf2', '#5496d4'],
      seed: 42,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => 22, sparks: o.sparks })
    const A = meleeLib.swing({
      cx: 6,
      cy: -3,
      R: 46,
      sy: 0.34,
      rot: -0.22,
      a0: -2.05,
      a1: 0.68,
      span: 2.73,
      dir: 1,
      W: 8.2,
      t0: 0,
      sweep: 0.14,
      hold: 0.04,
      trail: 0.22,
      ramp: C,
      hot: 0.38,
    })
    const E = meleeLib.swing({
      ...A,
      R: 37,
      W: 2.8,
      a0: A.a0 + 0.32,
      span: 2.25,
      t0: 0.025,
      sweep: 0.125,
      hold: 0.03,
      trail: 0.18,
      ramp: C.slice(0, 6),
      hot: 0,
    })
    const tip = meleeLib.slashEnd(A)
    let t = 0
    let landed = false
    return {
      update(dt) {
        t += dt
        if (!landed && t >= 0.13) {
          landed = true
          for (let i = 0; i < 9; i += 1) {
            const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.42, 0.42)
            const sp = R.range(130, 260)
            ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.12, 0.24))
          }
          meleeLib.shavings(ps, R, A, 9, [C[6], C[5], C[4]], 0.4)
        }
        ps.update(dt)
      },
      draw(p) {
        if (t >= 0.415) return
        const drawBladeWhip = (sw, inner) => {
          const u = t - sw.t0
          if (u < 0) return
          const life = sw.sweep + sw.hold + sw.trail
          const pHead = core.clamp(u / sw.sweep)
          const head = inner ? Math.pow(pHead, 0.9) : (0.42 * pHead + 0.58 * pHead * pHead)
          const tail = core.smooth(sw.sweep + sw.hold, life, u)
          const age = core.clamp(u / life)
          const U = sw.span * Math.max(0.30, head)
          const T = sw.span * tail
          const W = sw.W * (1 - tail * 0.55)
          if (tail < 1 && U - T > 0.02) {
            meleeLib.smear(p, sw, T, U, W, (uu, r, out) => {
              const v = (uu - T) / (U - T)
              const w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 2.35)), 0.55)
              if (w < 0.35) return
              const q = (sw.R - r) / w
              if (q < 0 || q > 1) return
              const idx = inner
                ? Math.round(q * 4 + age * 2.2 - v * 0.6)
                : (q < 0.25 && age < 0.5 ? 0 : Math.round(q * 7 * 0.72 + age * 2.3 - v * 0.9 + 0.3))
              out.c = sw.ramp[(sw.ramp.length - 1) - core.clamp(idx, 0, sw.ramp.length - 1)]
              out.a = Math.min(1, v / 0.34)
            })
          }
          if (!inner) {
            const th = 0.76 * (1 - core.clamp((u - sw.sweep - sw.hold) / (sw.trail + 0.14)))
            if (tail > 0.02 && th > 0.04) {
              meleeLib.trace(p, sw, sw.R - 0.5, 0, T, C[3], (uu) => th * (0.45 + 0.55 * (uu / sw.span)))
            }
          }
        }
        drawBladeWhip(E, true)
        drawBladeWhip(A, false)
        const g = t - 0.125
        if (g >= 0 && g < 0.20) {
          core.sparkle(p, tip.x, tip.y, 7.5 * core.ease.outBack(Math.min(1, g / 0.04)) * (1 - g / 0.20), C[7], C[5], 0.5)
        }
        ps.draw(p)
      },
    }
  },
}

const kiemImpactMod = {
  meta: {
    name: 'Basic Kiem Slash Cut Flash',
    desc: 'Crisp tilted razor cut line with bright white cross-glint diamond core and directional azure-silver exit spark darts.',
    tags: ['impact', 'slash', 'sword', 'combat', 'one-shot'],
    size: [64, 56],
    origin: [32, 28],
    duration: 0.42,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#101724', '#1d3354', '#2f5d94', '#5496d4', '#96ccf2', '#d4eefc', '#f2faff', '#ffffff'],
      seed: 44,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const cutAng = -0.35
    const cs = Math.cos(cutAng)
    const sn = Math.sin(cutAng)
    const ps = new core.Particles({ rng: R, ground: () => 24, sparks: [C[7], C[6], C[5], C[3]] })
    for (let i = 0; i < 10; i += 1) {
      const a = cutAng + R.range(-0.48, 0.48)
      const spd = R.range(105, 225)
      ps.spawn(core.P.SPARK, R.range(-3, 5), R.range(-3, 3), Math.cos(a) * spd, Math.sin(a) * spd, R.range(0.14, 0.28))
    }
    let t = 0
    return {
      update(dt) {
        t += dt
        ps.update(dt)
      },
      draw(p) {
        if (t >= 0.37) return
        const u = core.clamp(t / 0.34)
        // Tapered diagonal razor cut line stretching then snapping from center outward
        if (u < 0.72) {
          const halfLen = 20 + 6 * core.ease.outCubic(Math.min(1, u / 0.35))
          const halfW = Math.max(0.8, 2.7 * (1 - u * 0.72))
          const splitGap = u < 0.3 ? 0 : (u - 0.3) * 24
          p.shade(-28, -14, 28, 14, (lx, ly, out) => {
            const s = lx * cs + ly * sn
            const d = Math.abs(-lx * sn + ly * cs)
            const ax = Math.abs(s)
            if (ax > halfLen || ax < splitGap) return
            const w = halfW * (1 - ax / halfLen)
            if (d > w + 0.4) return
            out.c = u < 0.25 && d < w * 0.55 ? C[7] : d < w * 0.5 ? C[6] : u < 0.45 ? C[4] : C[3]
            out.a = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.27
          })
        }
        // Perpendicular diamond core flash on f0..f1
        if (u < 0.36) {
          const pk = 1 - u / 0.36
          const crossLen = 12 * pk + 3
          p.line(-sn * crossLen, cs * crossLen, sn * crossLen, -cs * crossLen, u < 0.18 ? C[7] : C[5], pk)
          const dr = u < 0.18 ? 3 : 2
          for (let dy = -dr; dy <= dr; dy += 1) {
            for (let dx = -dr; dx <= dr; dx += 1) {
              if (Math.abs(dx) + Math.abs(dy) <= dr) p.px(dx, dy, u < 0.18 ? C[7] : C[6])
            }
          }
        }
        ps.draw(p)
      },
    }
  },
}

// --- 4. Bo 5: Am Khi Co Ban Light Ray (Piercing Silver Needle Streak) ---
const amkhiRayMod = {
  meta: {
    name: 'Basic Am Khi Needle Light Ray',
    desc: 'Razor-sharp piercing silver-white needle streak launched from overhead Am stamp to target.',
    tags: ['projectile', 'needle', 'light', 'combat', 'one-shot'],
    size: [96, 32],
    origin: [48, 16],
    duration: 0.46,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#121720', '#2b3544', '#637388', '#a8b9cc', '#dbe6f2', '#f2f7fc', '#ffffff'],
      seed: 55,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 7)
    const R = new core.Rng(o.seed)
    let t = 0
    return {
      update(dt) {
        t += dt
      },
      draw(p) {
        const u = core.clamp(t / 0.46)
        const fade = u < 0.78 ? 1.0 : core.clamp(1.0 - (u - 0.78) / 0.22)
        if (fade <= 0.02) return
        // Tapered silver light spear stretching from tail x=-36 to tip x=+38
        p.shade(-40, -8, 42, 8, (x, y, out) => {
          if (x > 38 || x < -36) return
          let hw = 0
          if (x >= 26) hw = 2.6 * (1 - (x - 26) / 12.5)
          else hw = 0.65 + 1.95 * Math.pow((x + 36) / 62, 1.35)
          const ay = Math.abs(y)
          if (ay > hw) return
          const normX = (x + 36) / 74
          const coreHot = ay < hw * 0.45 && normX > 0.35
          out.c = coreHot ? (normX > 0.7 ? C[6] : C[5]) : ay > hw * 0.78 ? C[2] : normX > 0.5 ? C[4] : C[3]
          out.a = fade * Math.min(1, (x + 36) / 10)
        })
        // Animated trailing spark glints behind needle
        for (let i = 0; i < 4; i += 1) {
          const phase = ((t * 9 + i * 0.27) % 1)
          const gx = 16 - phase * 48
          const gy = ((i % 2 === 0 ? 1 : -1) * (1.8 + R.range(0, 1.2)))
          p.dot(gx, gy, i === 0 ? C[6] : C[4], fade * (1 - phase))
        }
      },
    }
  },
}

// --- 5. Bo 6: Cam Phap Co Ban 360-deg Radial Acoustic Wave (ground_flat sy = 1.0) ---
const camWaveMod = {
  meta: {
    name: 'Basic Cam Soundwave Circle',
    desc: 'Crisp binary-alpha 360-degree jade-ivory guqin sonic wavefronts with harmonic swells, inner echo ring, and Bayer dither dissolve.',
    tags: ['water', 'sound', 'aoe', 'zither', 'combat', 'one-shot'],
    size: [160, 160],
    origin: [80, 80],
    duration: 0.52,
    loop: false,
    fps: 16,
    bg: 'ground',
    options: {
      palette: ['#101c22', '#1d3b42', '#336b73', '#5ba5a8', '#90d2cf', '#c9ede9', '#eefaf7', '#ffffff'],
      seed: 66,
    },
  },
  create(o) {
    const C = core.fit(o.palette, 8)
    const R = new core.Rng(o.seed)
    const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [C[7], C[6], C[5], C[4]] })
    for (let i = 0; i < 20; i += 1) {
      const ang = (i / 20) * core.TAU + R.range(-0.1, 0.1)
      const spd = R.range(95, 150)
      ps.spawn(core.P.SPARK, Math.cos(ang) * 18, Math.sin(ang) * 18, Math.cos(ang) * spd, Math.sin(ang) * spd, R.range(0.24, 0.42), i % 3 === 0 ? C[7] : i % 2 ? C[5] : C[6], 1, R.range(0, 0.06))
    }
    const spurs = Array.from({ length: 8 }, (_, i) => ({
      a: (i / 8) * core.TAU + R.range(-0.08, 0.08),
      phase: R.range(0, core.TAU),
      lenScale: i % 2 === 0 ? 1.15 : 0.85,
    }))
    let t = 0
    return {
      update(dt) {
        t += dt
        ps.update(dt)
      },
      draw(p) {
        const u = core.clamp(t / 0.48)
        if (u < 0.96) {
          const rOuter = 19 + 54 * core.ease.outCubic(u)
          const uInner = core.clamp((u - 0.08) / 0.88)
          const rInner = 11 + 48 * core.ease.outCubic(uInner)
          const outerStrength = u < 0.58 ? 1.0 : core.clamp(1 - (u - 0.58) / 0.38)
          const innerStrength = u < 0.08 ? 0 : u < 0.68 ? 0.95 : core.clamp(1 - (u - 0.68) / 0.30)

          // Sculpted 360-deg harmonic band with wave-crest swells, bright leading rim, jade belly, and clean Bayer tail.
          const drawSonicBand = (rad, halfW, strength, harmonicFreq, seedOff, hotLead) => {
            if (strength <= 0.06 || rad < 6 || halfW < 0.6) return
            const bound = Math.ceil(rad + halfW + 4)
            p.shade(-bound, -bound, bound, bound, (lx, ly, out) => {
              const d = Math.hypot(lx, ly)
              if (Math.abs(d - rad) > halfW + 2.4) return
              const ang = Math.atan2(ly, lx)
              const swell = Math.sin(ang * harmonicFreq + seedOff) * 1.35 + Math.cos(ang * (harmonicFreq * 2 - 1) - seedOff * 0.7) * 0.65
              const dr = d - (rad + swell)
              const localW = halfW * (0.84 + 0.28 * Math.sin(ang * harmonicFreq + seedOff))
              if (Math.abs(dr) > localW) return
              const gapWave = 0.5 + 0.5 * Math.sin(ang * (harmonicFreq + 2) + u * 5.2 + seedOff)
              const breakMask = strength < 0.65 ? core.clamp((gapWave - (0.68 - strength)) * 3.2) : 1
              if (breakMask <= 0.05) return
              const q = (dr + localW) / Math.max(0.5, localW * 2) // 0=inner trail, 1=outer leading crest
              const edgeEnv = 1 - Math.pow(Math.abs(q * 2 - 1), 1.65)
              const alpha = core.clamp(strength * breakMask * (0.42 + 0.68 * edgeEnv))
              if (alpha <= 0.08) return
              if (q > 0.72) out.c = hotLead ? C[7] : C[6]
              else if (q > 0.42) out.c = C[5]
              else if (q > 0.2) out.c = C[4]
              else out.c = C[3]
              out.a = alpha
            })
          }

          drawSonicBand(rOuter, Math.max(1.2, 4.4 * (1 - u * 0.52)), outerStrength, 6, 0.4, u < 0.52)
          if (innerStrength > 0.08) {
            drawSonicBand(rInner, Math.max(1.0, 3.0 * (1 - uInner * 0.45)), innerStrength, 4, 2.1, u < 0.36)
          }

          // 8 radial guqin harmonic resonance crests riding just outside the leading wavefront (f0..f4).
          if (u < 0.72) {
            const spurFade = u < 0.42 ? 1.0 : core.clamp(1 - (u - 0.42) / 0.30)
            for (const s of spurs) {
              const ca = Math.cos(s.a)
              const sa = Math.sin(s.a)
              const tx = -sa
              const ty = ca
              const arcR = rOuter + 1.4
              const halfSpan = (5.5 + 4.5 * (1 - u)) * s.lenScale
              const steps = Math.max(6, Math.ceil(halfSpan * 2.2))
              for (let k = -steps; k <= steps; k += 1) {
                const frac = k / steps
                const px = ca * (arcR - frac * frac * 2.2) + tx * (frac * halfSpan)
                const py = sa * (arcR - frac * frac * 2.2) + ty * (frac * halfSpan)
                const a = spurFade * (1 - Math.abs(frac) * 0.55)
                p.dot(px, py, Math.abs(frac) < 0.38 ? C[7] : C[5], a)
                if (Math.abs(frac) < 0.62) {
                  p.dot(px - ca * 1.1, py - sa * 1.1, C[4], a * 0.85)
                }
              }
            }
          }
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-basic6-'))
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

// Convert fractional alpha cleanly to binary {0, 255} via ordered 4x4 Bayer dithering (zero sub-pixel haze).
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

// Add crisp 1px sumi-ink outer outline around solid silhouette cores (keeps lone 1-2px flying sparks bright).
function applyDarkSelOut(rgba, w, h, inkRgb, minSolidAlpha = 190, outlineAlpha = 225, minNeighbors = 1) {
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

function renderPixelfxModule(spec) {
  const { mod, opts, frameCount, fps, cols, startOffsetSec = 0, selOutInk = null, binaryBayer = false } = spec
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
    const rgba = core.composite(bare, new Uint8ClampedArray(w * h * 4), null, opts.light ?? 0.24)
    if (binaryBayer) quantizeBinaryBayerAlpha(rgba, w, h)
    if (selOutInk) {
      applyDarkSelOut(rgba, w, h, selOutInk, binaryBayer ? 240 : 190, binaryBayer ? 255 : 225, binaryBayer ? 2 : 1)
    }
    capMaxLuma(rgba, 244)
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
    id: 'combat/basic-fist-imprint',
    name: 'Basic Fist Blunt Impact',
    category: 'combat',
    sheet: 'basic_fist_imprint.webp',
    mod: fistImprintMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    binaryBayer: true,
    selOutInk: [20, 17, 20],
    opts: { actor: false, light: 0, seed: 13 },
  },
  {
    id: 'combat/basic-dao-cleave',
    name: 'Basic Dao Heavy Cleave',
    category: 'combat',
    sheet: 'basic_dao_cleave.webp',
    mod: daoCleaveMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0.02,
    binaryBayer: true,
    selOutInk: [18, 16, 20],
    opts: { actor: false, light: 0, seed: 21 },
  },
  {
    id: 'combat/basic-con-smash',
    name: 'Basic Con Wooden Staff Slam',
    category: 'combat',
    sheet: 'basic_con_smash.webp',
    mod: conSmashMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    binaryBayer: true,
    selOutInk: [24, 18, 14],
    opts: { actor: false, light: 0, seed: 33 },
  },
  {
    id: 'combat/sword-slash',
    name: 'Sword slash',
    category: 'combat',
    sheet: 'combat_sword_slash.webp',
    mod: kiemSlashMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0.015,
    binaryBayer: true,
    selOutInk: [16, 23, 36],
    opts: { actor: false, light: 0, seed: 42 },
  },
  {
    id: 'combat/sword-impact',
    name: 'Sword impact spark',
    category: 'combat',
    sheet: 'combat_sword_impact.webp',
    mod: kiemImpactMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    binaryBayer: true,
    selOutInk: [16, 23, 36],
    opts: { actor: false, light: 0, seed: 44 },
  },
  {
    id: 'combat/basic-amkhi-ray',
    name: 'Basic Am Khi Light Ray',
    category: 'combat',
    sheet: 'basic_amkhi_ray.webp',
    mod: amkhiRayMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    selOutInk: [16, 21, 30],
    opts: { actor: false, light: 0.16, seed: 55 },
  },
  {
    id: 'combat/basic-amkhi-hit',
    name: 'Basic Am Khi Hit Burst',
    category: 'combat',
    sheet: 'basic_amkhi_hit.webp',
    mod: { ...hitSparkMod, meta: { ...hitSparkMod.meta, size: [88, 88], origin: [44, 44] } },
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    selOutInk: [16, 21, 30],
    opts: {
      actor: false,
      light: 0.26,
      height: 0,
      aim: 0.24,
      seed: 57,
      palette: ['#121720', '#2b3544', '#637388', '#a8b9cc', '#dbe6f2', '#f2f7fc', '#ffffff'],
    },
  },
  {
    id: 'combat/basic-cam-wave',
    name: 'Basic Cam 360 Soundwave',
    category: 'combat',
    sheet: 'basic_cam_wave.webp',
    mod: camWaveMod,
    frameCount: 8,
    cols: 4,
    fps: 16,
    startOffsetSec: 0,
    binaryBayer: true,
    selOutInk: [16, 28, 34],
    opts: { actor: false, light: 0, seed: 66 },
  },
]

function buildContactSheet(renderedList) {
  const py = `
import json, os, sys
from PIL import Image, ImageDraw
data = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
out_path = sys.argv[2]
PAD, GAP, ROW_HDR = 14, 6, 24
max_cw = 160
w = PAD * 2 + 8 * max_cw + 7 * GAP
row_heights = [ROW_HDR + (160 if item['h'] <= 112 else 192) for item in data]
h = PAD * 2 + 28 + sum(row_heights) + GAP * len(data)
cs = Image.new("RGBA", (w, h), (18, 20, 26, 255))
draw = ImageDraw.Draw(cs)
draw.text((PAD, 8), "HKH 6 BASIC SKILLS PIXELFX CONTACT SHEET (TOP: SUNLIT STONE / BOT: NIGHT COURTYARD)", fill=(242, 224, 178, 255))
cy = PAD + 26
for item in data:
  cell_h = 80 if item['h'] <= 112 else 96
  cell_w = min(max_cw, round(cell_h * item['w'] / max(1, item['h'])))
  draw.text((PAD, cy), f"{item['id']} ({item['w']}x{item['h']}, {item['n']}F @16FPS, {item['bytes']} B)", fill=(145, 228, 250, 255))
  cy += ROW_HDR
  for fi in range(item['n']):
    x0 = PAD + fi * (max_cw + GAP)
    fr = Image.open(item['framePaths'][fi]).convert("RGBA").resize((cell_w, cell_h), Image.Resampling.NEAREST)
    ox = (max_cw - cell_w) // 2
    top = Image.new("RGBA", (max_cw, cell_h), (206, 198, 180, 255))
    top.alpha_composite(fr, (ox, 0))
    bot = Image.new("RGBA", (max_cw, cell_h), (22, 26, 36, 255))
    bot.alpha_composite(fr, (ox, 0))
    cs.paste(top, (x0, cy))
    cs.paste(bot, (x0, cy + cell_h))
    draw.rectangle([x0 - 1, cy - 1, x0 + max_cw, cy + cell_h * 2], outline=(68, 74, 90, 255))
    draw.text((x0 + 4, cy + 2), f"f{fi}", fill=(40, 44, 52, 255))
  cy += cell_h * 2 + GAP
os.makedirs(os.path.dirname(out_path), exist_ok=True)
cs.save(out_path)
`
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-basic6-cs-'))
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
    const res = spawnSync('python', [pyFile, metaFile, CONTACT_SHEET_OUT], { encoding: 'utf8' })
    if (res.status !== 0) throw new Error(`Contact sheet failed: ${res.stderr || res.stdout}`)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

function main() {
  fs.mkdirSync(FX_DIR, { recursive: true })
  const newManifestEntries = []
  const renderedList = []

  for (const spec of SPECS) {
    const r = renderPixelfxModule(spec)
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
  buildContactSheet(renderedList)
  console.log(`[OK] Updated fx-manifest.json (count=${nextEffects.length}) & wrote ${CONTACT_SHEET_OUT}`)
}

main()
