// Hand-crafted pixelfx (MIT) HD-2D 16 FPS combat VFX module factory for Slice B:
// 13 Boss elemental bursts/rings/zones/Phase 2 Bao Khi/Defeat shatter + 3 Ranged Normal Mob bolts + 7 Boss Volley projectiles.
// Pure ASCII, deterministic seeded RNG, binary Bayer 4x4 alpha friendly, zero blurry gradients, zero empty frames.

function drawCrescentArc(p, core, meleeLib, sw, t, seed, toothAmp) {
  const u = t - sw.t0
  if (u < 0) return
  const life = sw.sweep + sw.hold + sw.trail
  const pHead = core.clamp(u / sw.sweep)
  const head = 0.45 * pHead + 0.55 * pHead * pHead
  const tail = core.smooth(sw.sweep + sw.hold, life, u)
  const age = core.clamp(u / life)
  const U = sw.span * Math.max(0.42, head)
  const T = sw.span * tail
  const W = sw.W * (1 - tail * 0.48)
  if (tail < 1 && U - T > 0.02) {
    meleeLib.smear(p, sw, T, U, W, (uu, r, out) => {
      const v = (uu - T) / (U - T)
      let w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 1.95)), 0.55)
      if (toothAmp > 0 && v < 0.48) {
        const tooth = 0.5 + 0.5 * core.noise(uu * 11.0 + seed * 0.7, seed)
        w *= 1 - toothAmp + toothAmp * tooth
      }
      if (w < 0.45) return
      const q = (sw.R - r) / w
      if (q < 0 || q > 1) return
      const n = sw.ramp.length - 1
      const idx = q < 0.24 && age < 0.55 ? 0 : Math.round(q * n * 0.78 + age * 2.1 - v * 0.8 + 0.25)
      out.c = sw.ramp[n - core.clamp(idx, 0, n)]
      out.a = Math.min(1, v / 0.28) * (1 - tail * 0.14)
    })
  }
}

function drawJaggedRing(p, core, rOuter, rInner, u, ramp, seed, spikes, alpha) {
  if (alpha <= 0.05 || rOuter <= rInner) return
  const b = Math.ceil(rOuter + 5)
  p.shade(-b, -b, b, b, (x, y, out) => {
    const r = Math.hypot(x, y)
    const ang = Math.atan2(y, x)
    const jag = Math.sin(ang * spikes + seed) * 2.4 + Math.cos(ang * (spikes * 2 - 1) - u * 4.0) * 1.4
    const ro = rOuter + jag
    const ri = Math.max(0, rInner + jag * 0.55)
    if (r > ro || r < ri) return
    const q = (ro - r) / Math.max(1, ro - ri)
    const idx = q < 0.22 ? ramp.length - 1 : q < 0.48 ? ramp.length - 2 : q < 0.76 ? ramp.length - 3 : Math.max(1, ramp.length - 4)
    out.c = ramp[core.clamp(idx, 0, ramp.length - 1)]
    out.a = alpha * (1 - q * 0.35)
  })
}

function drawPixelDiamond(p, cx, cy, rx, ry, colBright, colMid, colDark, alpha) {
  if (alpha <= 0.08) return
  const bx = Math.ceil(rx + 1)
  const by = Math.ceil(ry + 1)
  p.shade(cx - bx, cy - by, cx + bx, cy + by, (lx, ly, out) => {
    const d = Math.abs(lx - cx) / Math.max(0.5, rx) + Math.abs(ly - cy) / Math.max(0.5, ry)
    if (d > 1) return
    out.c = d < 0.38 ? colBright : lx < cx ? colMid : colDark
    out.a = alpha
  })
}

function drawGroundShockRingMod(core, impactsLib, cfg) {
  return {
    meta: {
      name: cfg.name,
      desc: cfg.desc,
      size: [cfg.size, cfg.size],
      origin: [cfg.size / 2, cfg.size / 2],
      duration: 0.50,
      loop: Boolean(cfg.loop),
      fps: 16,
      options: { palette: cfg.palette, accent: cfg.accent, seed: cfg.seed },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 4)
      const R = new core.Rng(o.seed)
      const half = cfg.size * 0.5 - 6
      const segs = Array.from({ length: cfg.segCount ?? 8 }, (_, i) => ({
        a: (i / (cfg.segCount ?? 8)) * core.TAU + R.range(-0.14, 0.14),
        gap: R.range(0.52, 0.78),
        dr: R.range(0.08, 0.24),
        w: R.range(0.85, 1.35),
      }))
      const shards = Array.from({ length: cfg.shardCount ?? 14 }, (_, i) => {
        const a = (i / (cfg.shardCount ?? 14)) * core.TAU + R.range(-0.18, 0.18)
        return { a, r0: R.range(half * 0.28, half * 0.48), spd: R.range(42, 82), sz: R.range(2.2, 4.2), phase: R.range(0, 1) }
      })
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = cfg.loop ? (t / 0.50) % 1 : core.clamp(t / 0.48)
          const rMain = cfg.loop
            ? half * (0.46 + 0.44 * ((u + 0.25) % 1))
            : half * (0.28 + 0.68 * core.ease.outCubic(u))
          const thick = cfg.loop ? 7.5 : Math.max(3.2, 11.5 * (1 - u * 0.52))
          const alphaMain = cfg.loop ? 0.92 : Math.max(0.32, 1 - Math.max(0, u - 0.58) / 0.46)
          drawJaggedRing(p, core, rMain, Math.max(4, rMain - thick), u, C, o.seed, cfg.spikes ?? 10, alphaMain)
          const rInner = cfg.loop
            ? half * (0.22 + 0.52 * ((u + 0.72) % 1))
            : Math.max(6, rMain * 0.64)
          impactsLib.brokenRing(
            p, 0, 0, rInner, Math.max(1.4, 3.6 * (1 - u * 0.45)), segs,
            0.15 + u * 0.75, A[3], A[1], Math.max(0.34, alphaMain * 0.92), 0.95, half,
          )
          // Radial runes / fissure ticks
          for (let i = 0; i < (cfg.ticks ?? 8); i += 1) {
            const ang = (i / (cfg.ticks ?? 8)) * core.TAU + (cfg.spin ?? 0) * u
            const r1 = Math.max(6, rMain - thick - 4)
            const r2 = Math.min(half, rMain + 3)
            p.line(Math.cos(ang) * r1, Math.sin(ang) * r1, Math.cos(ang) * r2, Math.sin(ang) * r2, A[2], alphaMain * 0.85)
          }
          for (const sh of shards) {
            const pu = cfg.loop ? (u + sh.phase) % 1 : u
            const rr = Math.min(half - 2, sh.r0 + pu * sh.spd * 0.45)
            const sx = Math.cos(sh.a) * rr
            const sy = Math.sin(sh.a) * rr
            drawPixelDiamond(p, sx, sy, sh.sz, sh.sz * 0.8, C[6], A[3], C[2], Math.max(0.28, 1 - pu * 0.68))
          }
        },
      }
    },
  }
}

function drawGroundHazardPoolMod(core, cfg) {
  return {
    meta: {
      name: cfg.name,
      desc: cfg.desc,
      size: [144, 144],
      origin: [72, 72],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: cfg.palette, accent: cfg.accent, seed: cfg.seed },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 4)
      const R = new core.Rng(o.seed)
      const bubbles = Array.from({ length: 14 }, (_, i) => {
        const ang = (i / 14) * core.TAU + R.range(-0.2, 0.2)
        const rad = R.range(10, 52)
        return { x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, rMax: R.range(4.2, 7.6), ph: R.range(0, 1) }
      })
      const cracks = Array.from({ length: 10 }, (_, i) => ({
        a: (i / 10) * core.TAU + R.range(-0.18, 0.18),
        r0: R.range(8, 22),
        r1: R.range(42, 62),
        wob: R.range(-0.22, 0.22),
      }))
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Irregular bubbling ground pool with crisp notched pixel boundary
          p.shade(-66, -66, 66, 66, (x, y, out) => {
            const r = Math.hypot(x, y)
            const ang = Math.atan2(y, x)
            const rim = 59 + Math.sin(ang * 7 + ph * core.TAU) * 2.5 + Math.cos(ang * 11 - ph * core.TAU) * 1.8
            if (r > rim) return
            const nr = r / rim
            const swirl = Math.sin(r * 0.22 - ph * core.TAU + ang * 3)
            if (nr > 0.86) {
              out.c = swirl > 0 ? C[5] : C[3]
              out.a = 0.94
              return
            }
            const blotch = Math.sin(x * 0.15 + ph * core.TAU) * Math.cos(y * 0.15 - ph * core.TAU)
            if (cfg.isMagma) {
              if (Math.abs(swirl) > 0.72 || blotch > 0.56) {
                out.c = blotch > 0.7 ? A[3] : C[5]
                out.a = 0.92
              } else {
                out.c = nr > 0.55 ? C[2] : C[1]
                out.a = 0.76
              }
            } else {
              out.c = blotch > 0.45 ? C[4] : blotch > -0.15 ? C[3] : C[2]
              out.a = nr < 0.25 ? 0.68 : 0.78
            }
          })
          // Glowing magma fissures or toxic veins
          for (const cr of cracks) {
            const midR = (cr.r0 + cr.r1) * 0.5
            const mx = Math.cos(cr.a + cr.wob) * midR
            const my = Math.sin(cr.a + cr.wob) * midR
            const col = cfg.isMagma ? A[2] : A[1]
            p.line(Math.cos(cr.a) * cr.r0, Math.sin(cr.a) * cr.r0, mx, my, col, 0.9)
            p.line(mx, my, Math.cos(cr.a) * cr.r1, Math.sin(cr.a) * cr.r1, A[3], 0.85)
          }
          // Popping pixel bubbles / ember pockets
          for (const b of bubbles) {
            const bp = (ph + b.ph) % 1
            const rr = b.rMax * (0.35 + 0.65 * Math.sin(bp * Math.PI))
            const popped = bp > 0.74
            p.shade(b.x - rr - 1, b.y - rr - 1, b.x + rr + 1, b.y + rr + 1, (lx, ly, out) => {
              const d = Math.hypot(lx - b.x, ly - b.y)
              if (d > rr) return
              if (popped && d < rr * 0.58) return
              out.c = d < rr * 0.45 ? C[6] : popped ? A[3] : C[4]
              out.a = 0.95
            })
          }
        },
      }
    },
  }
}

export function createBossVfxSpecs(core, meleeLib, impactsLib) {
  // --- 1. boss_metal_cleave: Heavy golden-steel broadsaber cleave ---
  const bossMetalCleaveMod = {
    meta: {
      name: 'Boss Metal Golden Cleave',
      desc: 'Massive heavy golden-steel broadsaber cleave arc with molten gold sparks and sumi-ink edge.',
      size: [128, 88],
      origin: [36, 48],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: ['#161210', '#4a3314', '#8e621c', '#d1982e', '#f2c858', '#fae69c', '#fff6d8'], seed: 501 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
      const mainSw = meleeLib.swing({ cx: 20, cy: -4, R: 58, sy: 0.58, rot: -0.14, a0: -2.25, span: 3.25, dir: 1, W: 16.5, t0: 0, sweep: 0.14, hold: 0.05, trail: 0.29, ramp: C })
      const rimSw = meleeLib.swing({ cx: 18, cy: -2, R: 64, sy: 0.60, rot: -0.10, a0: -2.05, span: 3.05, dir: 1, W: 5.5, t0: 0.03, sweep: 0.15, hold: 0.04, trail: 0.27, ramp: C.slice(0, 6) })
      const tip = meleeLib.slashEnd(mainSw)
      let t = 0
      let hit = false
      return {
        update(dt) {
          t += dt
          if (!hit && t >= 0.12) {
            hit = true
            for (let i = 0; i < 16; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.65, 0.65)
              const sp = R.range(90, 210)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.24, 0.42))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          drawCrescentArc(p, core, meleeLib, rimSw, t, o.seed + 3, 0.34)
          drawCrescentArc(p, core, meleeLib, mainSw, t, o.seed, 0.28)
          const g = t - 0.11
          if (g >= 0 && g < 0.22) core.sparkle(p, tip.x, tip.y, 11 * (1 - g / 0.22), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 2. boss_metal_ring: Expanding Golden Vajra Shockwave Ring ---
  const bossMetalRingMod = drawGroundShockRingMod(core, impactsLib, {
    name: 'Boss Metal Vajra Ring',
    desc: 'Expanding golden Vajra shockwave ring with metallic rune shards.',
    size: 144,
    palette: ['#18120e', '#5a3a12', '#9c6c1e', '#dba432', '#f5ce5e', '#fce99e', '#fff5d4'],
    accent: ['#4d2214', '#b86820', '#f0b844', '#fff0b8'],
    seed: 502,
    spikes: 12,
    ticks: 12,
    spin: 0.4,
  })

  // --- 3. boss_wood_venom_burst: Emerald-Violet Miao Venom Eruption ---
  const bossWoodVenomBurstMod = {
    meta: {
      name: 'Boss Wood Venom Eruption',
      desc: 'Toxic Miao emerald-violet venom burst with acid fang spikes and rising spore clouds.',
      size: [112, 112],
      origin: [56, 56],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1a12', '#1a4a28', '#2d883e', '#58cc54', '#9af274', '#d8fcb8', '#eefce4'],
        violet: ['#2a1230', '#6a247a', '#b644cc', '#e896f5'],
        seed: 503,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const V = core.fit(o.violet, 4)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 10, 0.18, { len: [18, 34], w: [2.2, 3.8], fwd: 0.45, back: 0.35, jag: 0.78, jit: 0.25 })
      const blobs = Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * core.TAU + R.range(-0.18, 0.18)
        const sp = R.range(42, 106)
        return { x: Math.cos(a) * 6, y: Math.sin(a) * 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 18, r: R.range(3.2, 5.8), isViolet: i % 3 === 0, life: R.range(0.42, 0.54), max: 0.50 }
      })
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const b of blobs) { b.life -= dt; b.vx *= 1 - 2.6 * dt; b.vy += 90 * dt; b.x += b.vx * dt; b.y += b.vy * dt }
        },
        draw(p) {
          const u = core.clamp(t / 0.48)
          if (u < 0.48) impactsLib.star(p, 0, 0, spikes, 0.8 + u * 0.85, 1.0 - u * 1.1, [C[1], C[3], C[4], C[6]], 1, 2.8)
          drawJaggedRing(p, core, 12 + 34 * core.ease.outCubic(u), Math.max(4, 6 + 26 * core.ease.outCubic(u)), u, [V[0], V[1], V[2], C[3], C[4], C[5], C[6]], o.seed, 9, Math.max(0.28, 1 - u * 0.78))
          for (const b of blobs) {
            const k = core.clamp(b.life / b.max)
            if (k <= 0.08) continue
            const r = b.r * (0.65 + (1 - k) * 0.45)
            p.shade(b.x - r - 1, b.y - r - 1, b.x + r + 1, b.y + r + 1, (lx, ly, out) => {
              const d = Math.hypot(lx - b.x, ly - b.y)
              if (d > r) return
              out.c = b.isViolet ? (d < r * 0.45 ? V[3] : V[2]) : (d < r * 0.45 ? C[5] : C[3])
              out.a = Math.max(0.32, k)
            })
          }
        },
      }
    },
  }

  // --- 4. boss_wood_miasma_zone: Looping Toxic Emerald-Violet Ground Pool ---
  const bossWoodMiasmaZoneMod = drawGroundHazardPoolMod(core, {
    name: 'Boss Wood Miasma Ground Pool',
    desc: 'Looping bubbling emerald-violet poison ground hazard pool.',
    palette: ['#0a1810', '#163e22', '#266e34', '#48b24c', '#8ae668', '#caf89e', '#ecffe0'],
    accent: ['#32143a', '#7c2a94', '#c252e0', '#ec9eff'],
    seed: 504,
    isMagma: false,
  })

  // --- 5. boss_water_frost_wave: Azure-Ice Tidal Sword Wave ---
  const bossWaterFrostWaveMod = {
    meta: {
      name: 'Boss Water Frost Wave',
      desc: 'Crashing azure-ice wave with jagged frost crystals and foaming sea-spray crests.',
      size: [128, 96],
      origin: [34, 50],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: ['#0c1824', '#163c5e', '#246ea3', '#42ace0', '#84dcf8', '#ccf2ff', '#eefaff'], seed: 505 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const sw = meleeLib.swing({ cx: 20, cy: 0, R: 56, sy: 0.62, rot: -0.06, a0: -2.0, span: 2.95, dir: 1, W: 16, t0: 0, sweep: 0.16, hold: 0.05, trail: 0.27, ramp: C })
      const shards = Array.from({ length: 12 }, (_, i) => ({
        x: -10 + i * 7.5, y: R.range(-24, 22), vx: R.range(48, 120), vy: R.range(-22, 22),
        rx: R.range(3.2, 5.8), ry: R.range(1.8, 3.0), t0: i * 0.016,
      }))
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const s of shards) { if (t >= s.t0) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - 2.4 * dt } }
        },
        draw(p) {
          drawCrescentArc(p, core, meleeLib, sw, t, o.seed, 0.42)
          const u = core.clamp(t / 0.48)
          for (const s of shards) {
            if (t < s.t0) continue
            drawPixelDiamond(p, s.x, s.y, s.rx, s.ry, C[6], C[4], C[2], Math.max(0.32, 1 - u * 0.72))
          }
        },
      }
    },
  }

  // --- 6. boss_water_tide_ring: Azure-Frost Concentric Tidal Ring ---
  const bossWaterTideRingMod = drawGroundShockRingMod(core, impactsLib, {
    name: 'Boss Water Tide Ring',
    desc: 'Concentric ocean-jade and frost-crystal shockwave ring.',
    size: 144,
    palette: ['#0c1824', '#163c5e', '#2272a6', '#42b2e0', '#86e2f8', '#ccf4ff', '#eefaff'],
    accent: ['#102e44', '#2a8ab8', '#74e8e0', '#e0fffa'],
    seed: 506,
    spikes: 8,
    ticks: 8,
    spin: -0.6,
  })

  // --- 7. boss_fire_flame_cone: Roaring Vermilion Flame Cone ---
  const bossFireFlameConeMod = {
    meta: {
      name: 'Boss Fire Flame Cone',
      desc: 'Roaring vermilion-crimson flame lotus burst cone with licking fire tongues and embers.',
      size: [128, 96],
      origin: [28, 48],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: ['#1c0a0c', '#621414', '#b4261c', '#e65422', '#fa9632', '#fcd668', '#fff2c4'], seed: 507 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const tongues = Array.from({ length: 14 }, (_, i) => {
        const ang = -0.68 + (i / 13) * 1.36 + R.range(-0.08, 0.08)
        return { ang, len: R.range(48, 86), w: R.range(5.5, 9.5), ph: R.range(0, 1) }
      })
      const embers = Array.from({ length: 18 }, () => {
        const ang = R.range(-0.78, 0.78)
        const sp = R.range(90, 210)
        return { x: 4, y: R.range(-6, 6), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, sz: R.range(1.6, 3.0) }
      })
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const e of embers) { e.x += e.vx * dt; e.y += e.vy * dt; e.vx *= 1 - 1.8 * dt }
        },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const reach = 0.35 + 0.65 * core.ease.outCubic(Math.min(1, u / 0.45))
          const fade = u < 0.58 ? 1 : Math.max(0.32, 1 - (u - 0.58) / 0.46)
          for (const tg of tongues) {
            const maxL = tg.len * reach
            const cs = Math.cos(tg.ang)
            const sn = Math.sin(tg.ang)
            const steps = 14
            for (let k = 1; k <= steps; k += 1) {
              const frac = k / steps
              const dist = frac * maxL
              const wob = Math.sin(frac * 6.0 - u * 12 + tg.ph * 6) * 2.8 * frac
              const cx = cs * dist - sn * wob
              const cy = sn * dist + cs * wob
              const r = Math.max(1.4, tg.w * (1 - frac * 0.68) * (1 - Math.max(0, u - 0.55) * 0.8))
              p.shade(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, (lx, ly, out) => {
                const d = Math.hypot(lx - cx, ly - cy)
                if (d > r) return
                out.c = frac < 0.28 ? C[6] : frac < 0.52 ? C[5] : frac < 0.76 ? C[4] : C[3]
                out.a = fade * (1 - frac * 0.25)
              })
            }
          }
          for (const e of embers) {
            drawPixelDiamond(p, e.x, e.y, e.sz, e.sz * 0.7, C[6], C[4], C[2], fade)
          }
        },
      }
    },
  }

  // --- 8. boss_fire_magma_zone: Looping Molten Magma / Blood-Furnace Ground Pool ---
  const bossFireMagmaZoneMod = drawGroundHazardPoolMod(core, {
    name: 'Boss Fire Magma Ground Pool',
    desc: 'Looping cracked molten magma furnace hazard pool with glowing fissures.',
    palette: ['#1a0b0c', '#481214', '#861d18', '#c83b1c', '#f27828', '#facc54', '#fff0b8'],
    accent: ['#5a1018', '#c62822', '#ff8e32', '#ffe88e'],
    seed: 508,
    isMagma: true,
  })

  // --- 9. boss_earth_quake_slam: Crushing Sandstone Quake Slam ---
  const bossEarthQuakeSlamMod = {
    meta: {
      name: 'Boss Earth Quake Slam',
      desc: 'Crushing amber-sandstone earthquake slam with flying pixel boulder chunks and dust.',
      size: [128, 112],
      origin: [64, 72],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: ['#1a130e', '#4d321c', '#82552b', '#b87e3c', '#e2ad58', '#f6d688', '#fff2cc'], seed: 509 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const rocks = Array.from({ length: 14 }, (_, i) => {
        const ang = -Math.PI * 0.92 + (i / 13) * Math.PI * 0.84 + R.range(-0.1, 0.1)
        const sp = R.range(64, 145)
        return { x: R.range(-12, 12), y: R.range(-6, 4), vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 24, rx: R.range(3.2, 6.2), ry: R.range(2.6, 5.0) }
      })
      const spikes = impactsLib.spikes(R, 9, -Math.PI * 0.5, { len: [16, 32], w: [2.6, 4.4], fwd: 0.65, back: 0.25, jag: 0.82, jit: 0.22 })
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const rk of rocks) { rk.vy += 260 * dt; rk.x += rk.vx * dt; rk.y += rk.vy * dt }
        },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const fade = u < 0.60 ? 1 : Math.max(0.32, 1 - (u - 0.60) / 0.44)
          if (u < 0.52) impactsLib.star(p, 0, -4, spikes, 0.85 + u * 0.75, 1.0 - u * 1.1, [C[1], C[2], C[4], C[6]], fade, 3.0)
          // Crushing sandstone shock-ellipse at base
          const rx = 18 + 38 * core.ease.outCubic(u)
          const ry = 8 + 16 * core.ease.outCubic(u)
          p.shade(-60, -28, 60, 28, (x, y, out) => {
            const q = (x * x) / (rx * rx) + (y * y) / (ry * ry)
            if (q > 1 || q < 0.55) return
            out.c = q > 0.82 ? C[5] : C[3]
            out.a = fade
          })
          for (const rk of rocks) {
            drawPixelDiamond(p, rk.x, rk.y, rk.rx, rk.ry, C[5], C[3], C[1], fade)
          }
        },
      }
    },
  }

  // --- 10. boss_earth_shock_ring: Shattering Sandstone Fissure Ring ---
  const bossEarthShockRingMod = drawGroundShockRingMod(core, impactsLib, {
    name: 'Boss Earth Shock Ring',
    desc: 'Shattering earth-fissure shockwave ring with radial cracks and sandstone chunks.',
    size: 144,
    palette: ['#1a130e', '#4d321c', '#82552b', '#b87e3c', '#e2ad58', '#f6d688', '#fff2cc'],
    accent: ['#3a2010', '#8c5826', '#d89a42', '#fae098'],
    seed: 510,
    spikes: 9,
    ticks: 10,
    spin: 0.15,
  })

  // --- 11A. boss_phase2_baokhi: Dramatic Crimson-Gold Phase 2 Bao Khi Shockwave Ring ---
  const bossPhase2BaoKhiMod = drawGroundShockRingMod(core, impactsLib, {
    name: 'Boss Phase 2 Bao Khi Shockwave',
    desc: 'Dramatic crimson-gold Phase 2 Bao Khi detonation shockwave ring.',
    size: 160,
    palette: ['#1c0912', '#641028', '#b01c42', '#e8385c', '#ff7460', '#ffd268', '#fff2cc'],
    accent: ['#420c18', '#b82038', '#ff6454', '#ffe280'],
    seed: 511,
    spikes: 14,
    ticks: 16,
    segCount: 10,
    shardCount: 20,
    spin: 0.55,
  })

  // --- 11B. boss_phase2_pillar: Rising Crimson-Gold Demonic Qi Pillar ---
  const bossPhase2PillarMod = {
    meta: {
      name: 'Boss Phase 2 Bao Khi Pillar',
      desc: 'Rising crimson-gold Qi eruption pillar with swirling demonic rings and embers.',
      size: [112, 128],
      origin: [56, 108],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: ['#1a0810', '#641026', '#b81e42', '#ee4658', '#ff8e4c', '#ffd668', '#fff2c8'], seed: 512 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const embers = Array.from({ length: 18 }, () => ({
        x: R.range(-26, 26), y: R.range(-6, 6), vx: R.range(-28, 28), vy: R.range(-190, -90), sz: R.range(2.0, 3.6),
      }))
      let t = 0
      return {
        update(dt) { t += dt; for (const e of embers) { e.x += e.vx * dt; e.y += e.vy * dt } },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const h = 98 * core.ease.outCubic(Math.min(1, u / 0.35))
          const hwBase = 24 * (1 - Math.max(0, u - 0.45) * 0.85)
          const fade = u < 0.62 ? 1 : Math.max(0.32, 1 - (u - 0.62) / 0.42)
          p.shade(-44, -104, 44, 14, (x, y, out) => {
            if (y > 8 || y < -h) return
            const ny = Math.max(0, (-y) / Math.max(1, h))
            const wob = Math.sin(ny * 9 - u * 14) * 3.0
            const hw = Math.max(2.5, hwBase * (1.1 - ny * 0.45) + wob)
            const ax = Math.abs(x)
            if (ax > hw) return
            const q = ax / hw
            out.c = q < 0.28 ? C[6] : q < 0.55 ? C[5] : q < 0.80 ? C[3] : C[2]
            out.a = fade * (1 - ny * 0.25)
          })
          // 2 rising crimson-gold vortex collars
          for (let k = 0; k < 2; k += 1) {
            const cy = -14 - ((u + k * 0.45) % 1) * 76
            const rx = 28 + k * 6
            p.shade(-40, cy - 8, 40, cy + 8, (x, y, out) => {
              const q = (x * x) / (rx * rx) + ((y - cy) * (y - cy)) / 24
              if (q > 1 || q < 0.58) return
              out.c = k === 0 ? C[5] : C[3]
              out.a = fade
            })
          }
          for (const e of embers) {
            drawPixelDiamond(p, e.x, e.y, e.sz, e.sz * 1.1, C[6], C[4], C[2], fade)
          }
        },
      }
    },
  }

  // --- 12. boss_defeat_dissolve: HD-2D Sumi-Ink & Crimson-Gold Ember Shatter ---
  const bossDefeatDissolveMod = {
    meta: {
      name: 'Boss Defeat Ink-Ember Dissolve',
      desc: 'HD-2D sumi-ink and crimson-gold pixel shatter burst on boss defeat.',
      size: [112, 112],
      origin: [56, 64],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: {
        ink: ['#0e0d12', '#24202b', '#443a4d', '#74647a'],
        ember: ['#741428', '#d82658', '#ff8c42', '#ffd866', '#fff2cc'],
        seed: 513,
      },
    },
    create(o) {
      const IK = core.fit(o.ink, 4)
      const EM = core.fit(o.ember, 5)
      const R = new core.Rng(o.seed)
      const shards = Array.from({ length: 28 }, (_, i) => {
        const ang = (i / 28) * core.TAU + R.range(-0.18, 0.18)
        const sp = R.range(36, 128)
        return {
          x: R.range(-14, 14), y: R.range(-24, 14),
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - R.range(24, 68),
          sz: R.range(2.2, 5.2), isEmber: i % 2 === 0,
        }
      })
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const s of shards) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 1 - 1.8 * dt; s.vy -= 22 * dt }
        },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const fade = u < 0.55 ? 1 : Math.max(0.30, 1 - (u - 0.55) / 0.48)
          if (u < 0.35) {
            core.sparkle(p, 0, -8, 16 * (1 - u / 0.35), EM[4], EM[1], 0.5)
          }
          drawJaggedRing(p, core, 10 + 38 * core.ease.outCubic(u), Math.max(4, 6 + 31 * core.ease.outCubic(u)), u, [IK[0], IK[1], EM[1], EM[2], EM[3], EM[4]], o.seed, 11, fade * 0.9)
          for (const s of shards) {
            drawPixelDiamond(
              p, s.x, s.y, s.sz, s.sz * 0.85,
              s.isEmber ? EM[4] : IK[3],
              s.isEmber ? EM[2] : IK[2],
              s.isEmber ? EM[1] : IK[1],
              fade,
            )
          }
        },
      }
    },
  }

  // --- 13. mob_arrow: Feathered Pixel Arrow (cung_thu_luc_lam) ---
  const mobArrowMod = {
    meta: {
      name: 'Mob Feathered Pixel Arrow',
      desc: 'Crisp wooden feathered arrow with forged iron broadhead and white wind slipstream.',
      size: [72, 24],
      origin: [36, 12],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        wood: ['#22140c', '#683f22', '#a86b3a', '#d8a060'],
        steel: ['#1c222a', '#647284', '#b4c4d4', '#eef4fa'],
        fletch: ['#5a1618', '#b82e2e', '#f07462', '#f2e8d4'],
        seed: 521,
      },
    },
    create(o) {
      const W = core.fit(o.wood, 4)
      const ST = core.fit(o.steel, 4)
      const F = core.fit(o.fletch, 4)
      const HEAD = [
        '..kk......',
        '.kSSkk....',
        'kSLLLLkk..',
        'kLLLLLWWwk',
        'kSDDDDkk..',
        '.kDDkk....',
        '..kk......',
      ]
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Crisp wind slipstream streaks trailing behind arrow
          for (const sy of [-4, 0, 4]) {
            const sx = 12 - ((ph + (sy === 0 ? 0.5 : 0)) % 1) * 34
            p.line(sx, sy, sx - 14, sy, ST[3], sy === 0 ? 0.85 : 0.65)
          }
          // Wooden arrow shaft (-22..+18)
          p.line(-22, -1, 18, -1, W[3])
          p.line(-22, 0, 18, 0, W[2])
          p.line(-22, 1, 18, 1, W[1])
          // Crimson-white feathered fletching at tail (-24..-12)
          p.line(-24, -4, -14, -1, F[3])
          p.line(-22, -3, -13, -1, F[1])
          p.line(-24, 4, -14, 1, F[3])
          p.line(-22, 3, -13, 1, F[1])
          // Steel broadhead facing +X
          p.sprite(HEAD, { k: ST[0], S: ST[1], D: ST[1], L: ST[2], W: ST[3], w: ST[3] }, 16, -3)
        },
      }
    },
  }

  // --- 14. mob_dart: Spinning Steel Throwing Dart (am_khi_thu_giang_ho) ---
  const mobDartMod = {
    meta: {
      name: 'Mob Spinning Throwing Dart',
      desc: 'Spinning dark-steel throwing dart with cold silver-blue glint trail.',
      size: [64, 28],
      origin: [32, 14],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { steel: ['#141a24', '#3d4c64', '#7a94b4', '#c2d8f0', '#edf6ff'], wake: ['#1b3554', '#4082b8', '#8ad0f8'], seed: 522 },
    },
    create(o) {
      const ST = core.fit(o.steel, 5)
      const WK = core.fit(o.wake, 3)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Cold silver-blue slipstream wake
          p.shade(-28, -8, 14, 8, (x, y, out) => {
            if (x > 10 || x < -26) return
            const nx = (x + 26) / 36
            const hw = 0.8 + 4.2 * nx
            if (Math.abs(y) > hw) return
            out.c = Math.abs(y) < hw * 0.45 ? WK[2] : WK[1]
            out.a = core.clamp(nx * 0.95)
          })
          // Spinning 4-point steel shuriken/dart head at +12
          const ang = ph * core.TAU * 2
          for (let i = 0; i < 4; i += 1) {
            const a = ang + (i * Math.PI) * 0.5
            const tx = 12 + Math.cos(a) * 9.5
            const ty = Math.sin(a) * 9.5
            p.line(12, 0, tx, ty, i % 2 === 0 ? ST[4] : ST[3], 1)
            p.line(12 + Math.cos(a + 0.3) * 3, Math.sin(a + 0.3) * 3, tx, ty, ST[2], 1)
          }
          drawPixelDiamond(p, 12, 0, 3.6, 3.6, ST[4], ST[2], ST[1], 1)
        },
      }
    },
  }

  // --- 15. mob_poison_needle: Emerald Poison Needle (doc_su_mieu_cuong) ---
  const mobPoisonNeedleMod = {
    meta: {
      name: 'Mob Emerald Poison Needle',
      desc: 'Slender barbed emerald poison needle trailing toxic droplets.',
      size: [64, 24],
      origin: [32, 12],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#0c1c10', '#1c5024', '#38983c', '#74e05a', '#bef88a', '#ecffe0'], seed: 523 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          p.shade(-26, -7, 26, 7, (x, y, out) => {
            if (x > 24 || x < -24) return
            const nx = (x + 24) / 48
            const wave = Math.sin(x * 0.35 - ph * core.TAU * 2) * 1.4 * (1 - nx)
            const hw = x > 14 ? 2.6 * (1 - (x - 14) / 10.5) : 0.7 + 2.2 * nx
            if (Math.abs(y - wave) > hw) return
            out.c = Math.abs(y - wave) < hw * 0.42 && nx > 0.5 ? C[5] : nx > 0.4 ? C[4] : C[3]
            out.a = core.clamp(0.35 + nx * 0.75)
          })
          for (let i = 0; i < 5; i += 1) {
            const dp = (ph + i / 5) % 1
            p.dot(14 - dp * 38, (i % 2 === 0 ? 1 : -1) * (3 + dp * 3.5), i % 2 === 0 ? C[4] : C[3], 1 - dp * 0.75)
          }
          core.sparkle(p, 18, 0, 4.2, C[5], C[3], 0.5)
        },
      }
    },
  }

  // --- 16. boss_proj_gold_saber: Blazing Golden Saber-Qi Crescent Wave ---
  const bossProjGoldSaberMod = {
    meta: {
      name: 'Boss Golden Saber Crescent Wave',
      desc: 'Blazing golden vertical-crescent saber-qi wave facing +X.',
      size: [84, 44],
      origin: [42, 22],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#1a100c', '#683812', '#b8741e', '#ecb236', '#fae074', '#fff4cc'], seed: 531 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Curved golden saber crescent facing +X with fiery wake behind
          p.shade(-36, -19, 34, 19, (x, y, out) => {
            const ny = y / 18
            if (Math.abs(ny) > 1) return
            const leadX = 28 - ny * ny * 26
            const backX = leadX - (10 + 18 * (1 - ny * ny))
            if (x > leadX || x < backX - 20) return
            if (x >= backX) {
              const q = (leadX - x) / Math.max(1, leadX - backX)
              out.c = q < 0.25 ? C[5] : q < 0.55 ? C[4] : q < 0.82 ? C[3] : C[2]
              out.a = 1
              return
            }
            const tailFrac = 1 - (backX - x) / 20
            const streak = Math.sin(y * 0.65 - ph * core.TAU * 2)
            if (streak > -0.15) {
              out.c = tailFrac > 0.55 ? C[3] : C[2]
              out.a = core.clamp(tailFrac * 0.92)
            }
          })
          for (let i = 0; i < 6; i += 1) {
            const sp = (ph + i / 6) % 1
            p.dot(18 - sp * 46, Math.sin(i * 2.2) * 14, C[5], 1 - sp * 0.72)
          }
        },
      }
    },
  }

  // --- 17. boss_proj_venom_fang: Serpentine Emerald-Violet Venom Fang ---
  const bossProjVenomFangMod = {
    meta: {
      name: 'Boss Serpentine Venom Fang',
      desc: 'Fanged emerald-violet venom projectile with dripping toxic miasma wake.',
      size: [76, 32],
      origin: [38, 16],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { venom: ['#0c1a10', '#1d5628', '#42b046', '#94f26a', '#e0ffc4'], violet: ['#3a1444', '#9e34ba', '#ea92f8'], seed: 532 },
    },
    create(o) {
      const V = core.fit(o.venom, 5)
      const P = core.fit(o.violet, 3)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          p.shade(-34, -12, 32, 12, (x, y, out) => {
            if (x > 30 || x < -32) return
            const nx = (x + 32) / 62
            const wave = Math.sin(x * 0.24 - ph * core.TAU * 2) * 2.6 * (1 - nx * 0.5)
            const hw = x > 14 ? 7.2 * (1 - (x - 14) / 17) : 1.2 + 5.8 * nx
            const dy = Math.abs(y - wave)
            if (dy > hw) return
            out.c = dy < hw * 0.35 && nx > 0.55 ? V[4] : dy > hw * 0.72 ? P[1] : nx > 0.45 ? V[3] : V[2]
            out.a = core.clamp(0.32 + nx * 0.8)
          })
          // Twin white-emerald fangs at snout
          p.line(18, -5, 29, -2, V[4])
          p.line(18, 5, 29, 2, V[4])
          core.sparkle(p, 22, 0, 5.2, V[4], P[2], 0.5)
        },
      }
    },
  }

  // --- 18. boss_proj_azure_sword: Azure-Cyan Water Sword-Qi Crescent ---
  const bossProjAzureSwordMod = {
    meta: {
      name: 'Boss Azure Sword-Qi Crescent',
      desc: 'Razor azure-cyan sword-qi crescent wave with icy mist slipstream.',
      size: [84, 40],
      origin: [42, 20],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#0c1826', '#184874', '#2c88cc', '#60d0f4', '#b8f2ff', '#eefcff'], seed: 533 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          p.shade(-36, -17, 34, 17, (x, y, out) => {
            const ny = y / 16
            if (Math.abs(ny) > 1) return
            const leadX = 28 - ny * ny * 24
            const backX = leadX - (8 + 14 * (1 - ny * ny))
            if (x > leadX || x < backX - 22) return
            if (x >= backX) {
              const q = (leadX - x) / Math.max(1, leadX - backX)
              out.c = q < 0.28 ? C[5] : q < 0.60 ? C[4] : C[3]
              out.a = 1
              return
            }
            const tf = 1 - (backX - x) / 22
            if (Math.cos(y * 0.55 - ph * core.TAU * 2) > -0.2) {
              out.c = tf > 0.5 ? C[3] : C[2]
              out.a = core.clamp(tf * 0.9)
            }
          })
          core.sparkle(p, 26, 0, 5.5, C[5], C[3], 0.45)
        },
      }
    },
  }

  // --- 19. boss_proj_gold_coin: Spinning Square-Hole Golden Copper Coin ---
  const bossProjGoldCoinMod = {
    meta: {
      name: 'Boss Spinning Golden Coin',
      desc: 'Spinning ancient square-hole golden copper coin with gleaming treasure trail.',
      size: [64, 36],
      origin: [32, 18],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#1c1208', '#684210', '#b87e1c', '#eab838', '#fae27a', '#fff6d4'], seed: 534 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Gleaming golden coin wake
          p.shade(-28, -9, 10, 9, (x, y, out) => {
            if (x > 8 || x < -26) return
            const nx = (x + 26) / 34
            const hw = 1.0 + 5.8 * nx
            if (Math.abs(y) > hw) return
            out.c = Math.abs(y) < hw * 0.42 ? C[4] : C[3]
            out.a = core.clamp(nx * 0.88)
          })
          // Ancient round coin with center square hole spinning in perspective
          const spinScale = 0.45 + 0.55 * Math.abs(Math.cos(ph * core.TAU * 2))
          const rx = 10.5 * spinScale
          const ry = 10.5
          p.shade(2, -12, 26, 12, (x, y, out) => {
            const dx = (x - 14) / Math.max(2.5, rx)
            const dy = y / ry
            const d = Math.hypot(dx, dy)
            if (d > 1) return
            if (Math.abs(dx) < 0.30 && Math.abs(dy) < 0.30) return
            out.c = d > 0.80 ? C[5] : d < 0.46 ? C[2] : (dx + dy < 0 ? C[4] : C[3])
            out.a = 1
          })
          core.sparkle(p, 14 + rx * 0.6, -4, 4.4, C[5], C[4], 0.5)
        },
      }
    },
  }

  // --- 20. boss_proj_fire_feather: Vermilion Zhu Que Flaming Feather ---
  const bossProjFireFeatherMod = {
    meta: {
      name: 'Boss Vermilion Fire Feather',
      desc: 'Blazing vermilion Zhu Que phoenix feather projectile with fiery ember plume.',
      size: [80, 36],
      origin: [40, 18],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#1c0a0c', '#6e1614', '#c42e1c', '#f06824', '#fab442', '#fff0b8'], seed: 535 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Flaming feather silhouette facing +X
          p.shade(-34, -14, 34, 14, (x, y, out) => {
            if (x > 32 || x < -32) return
            const nx = (x + 32) / 64
            const wave = Math.sin(x * 0.25 - ph * core.TAU * 2) * 2.0 * (1 - nx)
            const hw = x > 10 ? 8.5 * Math.pow(1 - (x - 10) / 23, 0.7) : 1.5 + 7.5 * Math.pow(nx / 0.66, 0.85)
            const dy = Math.abs(y - wave)
            if (dy > hw) return
            const barb = Math.sin((x - dy * 1.4) * 0.85)
            if (dy > hw * 0.68 && barb < -0.25) return
            out.c = dy < 1.6 && nx > 0.3 ? C[5] : dy < hw * 0.45 ? C[4] : dy < hw * 0.78 ? C[3] : C[2]
            out.a = core.clamp(0.38 + nx * 0.75)
          })
          for (let i = 0; i < 6; i += 1) {
            const ep = (ph + i / 6) % 1
            p.dot(14 - ep * 42, (i % 2 === 0 ? 1 : -1) * (4 + ep * 5), C[4], 1 - ep * 0.78)
          }
        },
      }
    },
  }

  // --- 21. boss_proj_demon_sword: Dark-Crimson Demonic Flying Sword ---
  const bossProjDemonSwordMod = {
    meta: {
      name: 'Boss Dark-Crimson Demon Sword',
      desc: 'Menacing dark-crimson and sumi-ink demonic flying sword with blood-qi trail.',
      size: [88, 36],
      origin: [44, 18],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#120810', '#480c1c', '#981834', '#e03452', '#ff7a78', '#ffe4d8'], ink: ['#14121c', '#30283d', '#5e4e72'], seed: 536 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      const IK = core.fit(o.ink, 3)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Blood-ink aura trailing behind sword
          p.shade(-40, -13, 36, 13, (x, y, out) => {
            if (x > 34 || x < -38) return
            const nx = (x + 38) / 72
            const wave = Math.sin(x * 0.22 - ph * core.TAU * 2) * 2.6 * (1 - nx * 0.5)
            const hw = x > 18 ? 4.8 * (1 - (x - 18) / 17) : 1.0 + 6.4 * nx
            const dy = Math.abs(y - wave)
            if (dy > hw) return
            out.c = dy < hw * 0.35 ? C[4] : dy > hw * 0.75 ? IK[1] : C[2]
            out.a = core.clamp(0.32 + nx * 0.78)
          })
          // Sharp crimson-steel demon blade (-12..+32) + crossguard at x=-10
          p.line(-10, -8, -10, 8, IK[2])
          p.line(-9, -7, -9, 7, C[3])
          p.line(-18, 0, -10, 0, IK[2])
          p.line(-9, -2, 24, -1, C[3])
          p.line(-9, 0, 32, 0, C[5])
          p.line(-9, 2, 24, 1, C[2])
          core.sparkle(p, 28, 0, 5.4, C[5], C[3], 0.5)
        },
      }
    },
  }

  // --- 22. boss_proj_amber_bolt: Piercing Amber-Gold Elite Bolt ---
  const bossProjAmberBoltMod = {
    meta: {
      name: 'Boss/Elite Amber Piercing Bolt',
      desc: 'Crisp piercing amber-gold spear-bolt with glowing tail for Elites and generic hostile shots.',
      size: [72, 28],
      origin: [36, 14],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: ['#1c1108', '#6e3a10', '#c4741c', '#f5ae34', '#fce07c', '#fff6d8'], seed: 537 },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          p.shade(-30, -10, 30, 10, (x, y, out) => {
            if (x > 28 || x < -28) return
            const nx = (x + 28) / 56
            const hw = x > 14 ? 5.6 * (1 - (x - 14) / 14.5) : 0.9 + 4.8 * nx
            const dy = Math.abs(y)
            if (dy > hw) return
            out.c = dy < hw * 0.36 && nx > 0.45 ? C[5] : dy < hw * 0.68 ? C[4] : C[3]
            out.a = core.clamp(0.35 + nx * 0.78)
          })
          const sx = 12 - ph * 34
          p.line(sx, -5, sx - 10, -4, C[4], 0.85)
          p.line(sx, 5, sx - 10, 4, C[4], 0.85)
          core.sparkle(p, 20, 0, 4.8, C[5], C[3], 0.5)
        },
      }
    },
  }

  return [
    // Group A: Boss Elemental Bursts, Rings, Zones, Phase 2 Bao Khi & Defeat Dissolve
    { id: 'combat/boss-metal-cleave', name: 'Boss Metal Golden Cleave', sheet: 'boss_metal_cleave.webp', group: 'a', mod: bossMetalCleaveMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [20, 16, 14] },
    { id: 'combat/boss-metal-ring', name: 'Boss Metal Vajra Ring', sheet: 'boss_metal_ring.webp', group: 'a', mod: bossMetalRingMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12] },
    { id: 'combat/boss-wood-venom-burst', name: 'Boss Wood Venom Burst', sheet: 'boss_wood_venom_burst.webp', group: 'a', mod: bossWoodVenomBurstMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 24, 16] },
    { id: 'combat/boss-wood-miasma-zone', name: 'Boss Wood Miasma Zone', sheet: 'boss_wood_miasma_zone.webp', group: 'a', mod: bossWoodMiasmaZoneMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [12, 22, 14] },
    { id: 'combat/boss-water-frost-wave', name: 'Boss Water Frost Wave', sheet: 'boss_water_frost_wave.webp', group: 'a', mod: bossWaterFrostWaveMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 22, 32] },
    { id: 'combat/boss-water-tide-ring', name: 'Boss Water Tide Ring', sheet: 'boss_water_tide_ring.webp', group: 'a', mod: bossWaterTideRingMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 22, 32] },
    { id: 'combat/boss-fire-flame-cone', name: 'Boss Fire Flame Cone', sheet: 'boss_fire_flame_cone.webp', group: 'a', mod: bossFireFlameConeMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 12, 12] },
    { id: 'combat/boss-fire-magma-zone', name: 'Boss Fire Magma Zone', sheet: 'boss_fire_magma_zone.webp', group: 'a', mod: bossFireMagmaZoneMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [26, 12, 12] },
    { id: 'combat/boss-earth-quake-slam', name: 'Boss Earth Quake Slam', sheet: 'boss_earth_quake_slam.webp', group: 'a', mod: bossEarthQuakeSlamMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 18, 12] },
    { id: 'combat/boss-earth-shock-ring', name: 'Boss Earth Shock Ring', sheet: 'boss_earth_shock_ring.webp', group: 'a', mod: bossEarthShockRingMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 18, 12] },
    { id: 'combat/boss-phase2-baokhi', name: 'Boss Phase 2 Bao Khi Shockwave', sheet: 'boss_phase2_baokhi.webp', group: 'a', mod: bossPhase2BaoKhiMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [28, 10, 18] },
    { id: 'combat/boss-phase2-pillar', name: 'Boss Phase 2 Bao Khi Pillar', sheet: 'boss_phase2_pillar.webp', group: 'a', mod: bossPhase2PillarMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [28, 10, 18] },
    { id: 'combat/boss-defeat-dissolve', name: 'Boss Defeat Dissolve Shatter', sheet: 'boss_defeat_dissolve.webp', group: 'a', mod: bossDefeatDissolveMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [16, 12, 18] },

    // Group B: 3 Ranged Normal Mob Pixel Bolts + 7 Boss Volley Pixel Projectiles
    { id: 'combat/mob-arrow', name: 'Mob Feathered Pixel Arrow', sheet: 'mob_arrow.webp', group: 'b', mod: mobArrowMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [18, 14, 12] },
    { id: 'combat/mob-dart', name: 'Mob Spinning Steel Dart', sheet: 'mob_dart.webp', group: 'b', mod: mobDartMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [16, 20, 28] },
    { id: 'combat/mob-poison-needle', name: 'Mob Emerald Poison Needle', sheet: 'mob_poison_needle.webp', group: 'b', mod: mobPoisonNeedleMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [12, 24, 14] },
    { id: 'combat/boss-proj-gold-saber', name: 'Boss Gold Saber Wave', sheet: 'boss_proj_gold_saber.webp', group: 'b', mod: bossProjGoldSaberMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [24, 16, 10] },
    { id: 'combat/boss-proj-venom-fang', name: 'Boss Venom Fang Volley', sheet: 'boss_proj_venom_fang.webp', group: 'b', mod: bossProjVenomFangMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [12, 22, 14] },
    { id: 'combat/boss-proj-azure-sword', name: 'Boss Azure Sword-Qi Wave', sheet: 'boss_proj_azure_sword.webp', group: 'b', mod: bossProjAzureSwordMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [12, 22, 34] },
    { id: 'combat/boss-proj-gold-coin', name: 'Boss Spinning Gold Coin', sheet: 'boss_proj_gold_coin.webp', group: 'b', mod: bossProjGoldCoinMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [24, 16, 10] },
    { id: 'combat/boss-proj-fire-feather', name: 'Boss Vermilion Fire Feather', sheet: 'boss_proj_fire_feather.webp', group: 'b', mod: bossProjFireFeatherMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [26, 12, 12] },
    { id: 'combat/boss-proj-demon-sword', name: 'Boss Demon Flying Sword', sheet: 'boss_proj_demon_sword.webp', group: 'b', mod: bossProjDemonSwordMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [20, 10, 16] },
    { id: 'combat/boss-proj-amber-bolt', name: 'Boss/Elite Amber Bolt', sheet: 'boss_proj_amber_bolt.webp', group: 'b', mod: bossProjAmberBoltMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [24, 14, 10] },
  ]
}
