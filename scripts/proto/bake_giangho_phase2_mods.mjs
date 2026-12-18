// Hand-crafted pixelfx (MIT) combat VFX module factory for Phase 2: All 8 Giang Ho [1] Auto skills.
// Produces 21 crisp 16 FPS pixel-art flipbook modules (pure ASCII, deterministic seeded RNG).

function drawPixelPetal(p, cx, cy, ang, size, colRim, colCore, colDark, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const rx = size * 1.15
  const ry = size * 0.72
  const b = Math.ceil(rx + 2)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = -dx * sn + dy * cs
    const q = (u * u) / (rx * rx) + (v * v) / (ry * ry)
    if (q > 1.0) return
    if (u > rx * 0.55 && Math.abs(v) < ry * 0.25) return
    out.c = q < 0.34 ? colCore : v < 0 ? colRim : colDark
    out.a = alpha
  })
}

function drawBlossomCluster(p, cx, cy, rot, rad, colBright, colMid, colDeep, colCenter, alpha) {
  if (alpha <= 0.08) return
  for (let i = 0; i < 5; i += 1) {
    const a = rot + (i / 5) * Math.PI * 2
    const px = cx + Math.cos(a) * rad * 0.55
    const py = cy + Math.sin(a) * rad * 0.55
    drawPixelPetal(p, px, py, a, rad * 0.52, colMid, colBright, colDeep, alpha)
  }
  p.dot(cx, cy, colCenter, alpha)
  p.dot(cx + 1, cy, colBright, alpha * 0.85)
}

function drawControlledSlash(p, core, meleeLib, sw, t, seed, toothAmp, inner) {
  const u = t - sw.t0
  if (u < 0) return
  const life = sw.sweep + sw.hold + sw.trail
  const pHead = core.clamp(u / sw.sweep)
  const head = inner ? Math.pow(pHead, 0.90) : 0.48 * pHead + 0.52 * pHead * pHead
  const tail = core.smooth(sw.sweep + sw.hold, life, u)
  const age = core.clamp(u / life)
  const U = sw.span * Math.max(0.46, head)
  const T = sw.span * tail
  const W = sw.W * (1 - tail * 0.52)
  if (tail < 1 && U - T > 0.02) {
    meleeLib.smear(p, sw, T, U, W, (uu, r, out) => {
      const v = (uu - T) / (U - T)
      let w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, inner ? 1.85 : 2.15)), 0.56)
      if (toothAmp > 0 && v < 0.44) {
        const tooth = 0.5 + 0.5 * core.noise(uu * 12.0 + seed * 0.7, seed)
        w *= 1 - toothAmp + toothAmp * tooth
      }
      if (w < 0.4) return
      const q = (sw.R - r) / w
      if (q < 0 || q > 1) return
      const n = sw.ramp.length - 1
      const idx = inner
        ? Math.round(q * n * 0.85 + age * 2.1 - v * 0.55)
        : q < 0.24 && age < 0.54
          ? 0
          : Math.round(q * n * 0.74 + age * 2.2 - v * 0.85 + 0.3)
      out.c = sw.ramp[n - core.clamp(idx, 0, n)]
      out.a = Math.min(1, v / 0.30) * (1 - tail * 0.16)
    })
  }
  if (!inner) {
    const th = 0.74 * (1 - core.clamp((u - sw.sweep - sw.hold) / (sw.trail + 0.12)))
    if (tail > 0.02 && th > 0.04) {
      meleeLib.trace(p, sw, sw.R - 0.6, 0, T, sw.ramp[2], (uu) => th * (0.45 + 0.55 * (uu / sw.span)))
    }
  }
}

export function createGiangHoPhase2Specs(core, meleeLib, impactsLib) {
  // --- 1A. Ngu Phong Kiem Quyet: Wind-Jade Sword Crescent Slash + Trailing Breeze Arcs ---
  const nguPhongSlashMod = {
    meta: {
      name: 'Giang Ho Ngu Phong Wind-Jade Slash',
      desc: 'Sweeping wind-jade straight-sword crescent slash with twin trailing breeze ribbons and bamboo-leaf motes.',
      size: [112, 76],
      origin: [34, 42],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1c1e', '#174240', '#26756b', '#44ab94', '#7ee0be', '#bdf7df', '#e8fdf4', '#f4fffa'],
        seed: 201,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 8)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[7], C[6], C[5], C[3]] })
      const mainSw = meleeLib.swing({
        cx: 12, cy: -4, R: 54, sy: 0.42, rot: -0.20,
        a0: -2.18, span: 2.95, dir: 1, W: 11.5, t0: 0, sweep: 0.14, hold: 0.045, trail: 0.28, ramp: C,
      })
      const breezeOuter = meleeLib.swing({
        cx: 10, cy: -2, R: 60, sy: 0.44, rot: -0.16,
        a0: -2.02, span: 2.85, dir: 1, W: 4.4, t0: 0.035, sweep: 0.15, hold: 0.04, trail: 0.26, ramp: C.slice(0, 7),
      })
      const breezeInner = meleeLib.swing({
        cx: 14, cy: -5, R: 40, sy: 0.38, rot: -0.24,
        a0: -1.85, span: 2.40, dir: 1, W: 4.0, t0: 0.055, sweep: 0.14, hold: 0.03, trail: 0.24, ramp: C.slice(0, 6),
      })
      const tip = meleeLib.slashEnd(mainSw)
      const leaves = Array.from({ length: 7 }, (_, i) => ({
        x: -6 + i * 9,
        y: R.range(-18, 12),
        vx: R.range(48, 118),
        vy: R.range(-36, 22),
        a: R.range(0, core.TAU),
        va: R.range(-9, 9),
        t0: 0.05 + i * 0.028,
        life: R.range(0.32, 0.48),
        max: 0.42,
      }))
      let t = 0
      let landed = false
      return {
        update(dt) {
          t += dt
          if (!landed && t >= 0.13) {
            landed = true
            for (let i = 0; i < 11; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.46, 0.46)
              const sp = R.range(115, 240)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.14, 0.28))
            }
            meleeLib.shavings(ps, R, mainSw, 10, [C[6], C[5], C[4]], 0.30)
          }
          for (const lf of leaves) {
            if (t < lf.t0) continue
            lf.life -= dt
            lf.x += lf.vx * dt
            lf.y += lf.vy * dt
            lf.vx *= 1 - 2.2 * dt
            lf.a += lf.va * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.50) return
          drawControlledSlash(p, core, meleeLib, breezeInner, t, o.seed + 3, 0.18, true)
          drawControlledSlash(p, core, meleeLib, mainSw, t, o.seed, 0.24, false)
          drawControlledSlash(p, core, meleeLib, breezeOuter, t, o.seed + 7, 0.32, true)
          const g = t - 0.125
          if (g >= 0 && g < 0.20) {
            core.sparkle(p, tip.x, tip.y, 8.5 * core.ease.outBack(Math.min(1, g / 0.045)) * (1 - g / 0.20), C[7], C[5], 0.5)
          }
          for (const lf of leaves) {
            if (t < lf.t0 || lf.life <= 0.04) continue
            const k = core.clamp(lf.life / lf.max)
            drawPixelPetal(p, lf.x, lf.y, lf.a, 2.5, C[5], C[6], C[2], k)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 1B. Ngu Phong Kiem Quyet Impact: Wind-Jade Cross Cut + Gale Spiral Ticks ---
  const nguPhongImpactMod = {
    meta: {
      name: 'Giang Ho Ngu Phong Wind Impact',
      desc: 'Crisp diagonal jade wind-cut flash with swirling gale spiral ticks and exit motes.',
      size: [72, 64],
      origin: [36, 32],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1c1e', '#174240', '#26756b', '#44ab94', '#7ee0be', '#bdf7df', '#e8fdf4', '#f4fffa'],
        seed: 202,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 8)
      const R = new core.Rng(o.seed)
      const cutAng = -0.34
      const cs = Math.cos(cutAng)
      const sn = Math.sin(cutAng)
      const segs = Array.from({ length: 4 }, (_, i) => ({
        a: cutAng + (i / 4) * core.TAU + R.range(-0.18, 0.18),
        gap: R.range(0.55, 0.78),
        dr: R.range(0.14, 0.34),
        w: R.range(0.75, 1.2),
      }))
      const ps = new core.Particles({ rng: R, ground: () => 26, sparks: [C[7], C[6], C[5], C[3]] })
      for (let i = 0; i < 14; i += 1) {
        const a = cutAng + R.range(-0.68, 0.68) + (i % 3 === 0 ? Math.PI : 0)
        const spd = R.range(64, 155)
        ps.spawn(core.P.SPARK, R.range(-4, 4), R.range(-3, 3), Math.cos(a) * spd, Math.sin(a) * spd, R.range(0.28, 0.47))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.48) return
          const u = core.clamp(t / 0.47)
          if (u < 0.84) {
            const halfLen = 22 + 8 * core.ease.outCubic(Math.min(1, u / 0.34))
            const halfW = Math.max(0.9, 3.1 * (1 - u * 0.72))
            const splitGap = u < 0.30 ? 0 : (u - 0.30) * 26
            p.shade(-32, -18, 32, 18, (lx, ly, out) => {
              const s = lx * cs + ly * sn
              const d = Math.abs(-lx * sn + ly * cs)
              const ax = Math.abs(s)
              if (ax > halfLen || ax < splitGap) return
              const w = halfW * (1 - ax / halfLen)
              if (d > w + 0.4) return
              out.c = u < 0.24 && d < w * 0.55 ? C[7] : d < w * 0.52 ? C[6] : u < 0.45 ? C[4] : C[3]
              out.a = u < 0.48 ? 1 : 1 - (u - 0.48) / 0.36
            })
          }
          const ru = core.clamp((t - 0.03) / 0.42)
          if (t >= 0.03 && ru < 0.98) {
            const r = 8 + 19 * core.ease.outCubic(ru)
            impactsLib.brokenRing(p, 0, 0, r, Math.max(0.85, 2.5 * (1 - ru * 0.65)), segs, 0.20 + ru * 0.72, ru < 0.42 ? C[6] : C[4], C[2], Math.max(0.25, 1 - ru * 0.85), 0.85, 22)
          }
          if (u < 0.36) {
            core.sparkle(p, 0, 0, 10 * (1 - u / 0.36), C[7], C[5], 0.5)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 2A. Cuong Phong Dao Phap: Heavy Steel-Amber Whirling Saber Flurry + Crimson Bleed Sparks ---
  const cuongPhongFlurryMod = {
    meta: {
      name: 'Giang Ho Cuong Phong Whirling Saber Flurry',
      desc: 'Fierce double-cross heavy steel-amber whirling saber flurry with dry-brush ink teeth and crimson bleed sparks.',
      size: [120, 88],
      origin: [32, 48],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: {
        palette: ['#161012', '#4a2314', '#8f441c', '#cf7a2a', '#f0b650', '#fae09e', '#fff4d4', '#fffaf0'],
        bleed: ['#521016', '#9e1c24', '#db3434', '#ff6e54'],
        seed: 211,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 8)
      const B = core.fit(o.bleed, 4)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[7], C[5], B[3], B[2]] })
      const sw1 = meleeLib.swing({
        cx: 18, cy: -6, R: 46, sy: 0.72, rot: 0.20,
        a0: -2.25, span: 3.15, dir: 1, W: 16.0, t0: 0, sweep: 0.135, hold: 0.04, trail: 0.27, ramp: C,
      })
      const sw2 = meleeLib.swing({
        cx: 22, cy: -2, R: 42, sy: 0.64, rot: -0.22,
        a0: 0.92, span: 2.85, dir: -1, W: 13.0, t0: 0.085, sweep: 0.135, hold: 0.04, trail: 0.26, ramp: C,
      })
      const innerRing = meleeLib.swing({
        cx: 20, cy: -4, R: 30, sy: 0.68, rot: 0.12,
        a0: -1.90, span: 2.75, dir: 1, W: 5.5, t0: 0.03, sweep: 0.14, hold: 0.03, trail: 0.24, ramp: C.slice(0, 6),
      })
      const tip1 = meleeLib.slashEnd(sw1)
      const tip2 = meleeLib.slashEnd(sw2)
      let t = 0
      let hit1 = false
      let hit2 = false
      return {
        update(dt) {
          t += dt
          if (!hit1 && t >= 0.125) {
            hit1 = true
            for (let i = 0; i < 12; i += 1) {
              const ang = Math.atan2(tip1.dy, tip1.dx) + R.range(-0.62, 0.62)
              const sp = R.range(105, 220)
              const col = i % 3 === 0 ? B[3] : i % 2 === 0 ? C[7] : C[5]
              ps.spawn(core.P.SPARK, tip1.x, tip1.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.22, 0.36), col)
            }
            meleeLib.shavings(ps, R, sw1, 9, [C[6], C[5], B[3]], 0.38)
          }
          if (!hit2 && t >= 0.21) {
            hit2 = true
            for (let i = 0; i < 12; i += 1) {
              const ang = Math.atan2(tip2.dy, tip2.dx) + R.range(-0.68, 0.68)
              const sp = R.range(95, 205)
              const col = i % 2 === 0 ? B[3] : C[6]
              ps.spawn(core.P.SPARK, tip2.x, tip2.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.22, 0.34), col)
            }
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.51) return
          drawControlledSlash(p, core, meleeLib, innerRing, t, o.seed + 2, 0.22, true)
          drawControlledSlash(p, core, meleeLib, sw1, t, o.seed, 0.36, false)
          drawControlledSlash(p, core, meleeLib, sw2, t, o.seed + 5, 0.34, false)
          // Crimson bleed accent flicks riding outer rim during flurry peak
          if (t >= 0.06 && t < 0.28) {
            const k = 1 - Math.abs((t - 0.16) / 0.14)
            meleeLib.trace(p, sw1, sw1.R - 3, 0.6, sw1.span * 0.92, B[2], k * 0.85, 0, 3.2)
          }
          const g1 = t - 0.12
          if (g1 >= 0 && g1 < 0.18) {
            core.sparkle(p, tip1.x, tip1.y, 8 * (1 - g1 / 0.18), C[7], C[5], 0.5)
          }
          const g2 = t - 0.205
          if (g2 >= 0 && g2 < 0.18) {
            core.sparkle(p, tip2.x, tip2.y, 7.5 * (1 - g2 / 0.18), B[3], C[5], 0.5)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 2B. Cuong Phong Dao Phap Impact: Steel-Amber Slash + Crimson Bleed Sparks ---
  const cuongPhongBleedMod = {
    meta: {
      name: 'Giang Ho Cuong Phong Bleed Impact',
      desc: 'Jagged saber laceration X-cut with amber forge sparks and crimson bleed droplets.',
      size: [72, 64],
      origin: [36, 32],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: {
        palette: ['#180e10', '#5a161c', '#a82228', '#e6423c', '#ff8258', '#f5c668', '#fff2cc'],
        seed: 212,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 7, 0.25, { len: [10, 17], w: [1.5, 2.3], fwd: 0.55, back: 0.35, jag: 0.78, jit: 0.2 })
      const drops = Array.from({ length: 16 }, (_, i) => {
        const a = -1.0 + (i / 15) * 2.5 + R.range(-0.22, 0.22)
        const spd = R.range(34, 96)
        return {
          x: R.range(-4, 4), y: R.range(-4, 4),
          vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - R.range(16, 40),
          r: i % 3 === 0 ? 2.4 : 1.6, life: R.range(0.36, 0.50), max: 0.46,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(56, 138)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.28, 0.48))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const d of drops) {
            d.life -= dt
            d.vy += 170 * dt
            d.x += d.vx * dt
            d.y += d.vy * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.47)
          if (u < 0.78) {
            for (const ang of [-0.46, 0.52]) {
              const cs = Math.cos(ang)
              const sn = Math.sin(ang)
              const halfLen = 19 + 7 * core.ease.outCubic(Math.min(1, u / 0.3))
              const halfW = Math.max(0.95, 2.9 * (1 - u * 0.74))
              p.shade(-26, -22, 26, 22, (lx, ly, out) => {
                const s = lx * cs + ly * sn
                const d = Math.abs(-lx * sn + ly * cs)
                const ax = Math.abs(s)
                if (ax > halfLen) return
                const w = halfW * (1 - ax / halfLen)
                if (d > w) return
                out.c = u < 0.24 && d < w * 0.5 ? C[6] : d < w * 0.55 ? C[5] : C[3]
                out.a = u < 0.46 ? 1 : 1 - (u - 0.46) / 0.32
              })
            }
          }
          if (u < 0.36) {
            impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.4, 1 - u * 1.4, [C[1], C[3], C[5], C[6]], 1 - u * 0.5, 2.0)
          }
          for (const d of drops) {
            if (d.life <= 0.03) continue
            const k = core.clamp(d.life / d.max)
            p.shade(d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1, (lx, ly, out) => {
              const dist = Math.hypot(lx - d.x, ly - d.y)
              if (dist > d.r) return
              out.c = dist < d.r * 0.5 ? C[4] : C[2]
              out.a = k
            })
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 3A. Truy Hon Doc Tieu: Looping Horizontal Poison Throwing Dart (facing +X) ---
  const truyHonDartMod = {
    meta: {
      name: 'Giang Ho Truy Hon Poison Dart',
      desc: 'Horizontal pixel forged-steel poison throwing dart with glowing venom-barbed head and swirling toxic emerald wake.',
      size: [80, 32],
      origin: [40, 16],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        palette: ['#0c1c10', '#1a4722', '#2f8234', '#5ec94a', '#a8f06e', '#e2fcd0', '#f4ffea'],
        steel: ['#1e2530', '#4f5d70', '#96a8bd', '#dce6f0'],
        seed: 221,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const ST = core.fit(o.steel, 4)
      const DART_HEAD = [
        '.....kk.......',
        '....kGGk......',
        '..sskgVVkk....',
        'kSSSsGVVVVkk..',
        'kLLLLVVVVVWWwk',
        'kDDDsGVVVVkk..',
        '..ddkgVVkk....',
        '....kGGk......',
        '.....kk.......',
      ]
      let t = 0
      return {
        update(dt) {
          t += dt
        },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Turbulent toxic emerald wake trailing from x=+14 back to x=-34
          p.shade(-36, -10, 22, 10, (x, y, out) => {
            if (x > 16 || x < -34) return
            const nx = (x + 34) / 50 // 0=tail, 1=head
            const wave = Math.sin(x * 0.28 - ph * core.TAU * 2) * (1.8 * (1 - nx * 0.45))
            const dy = Math.abs(y - wave)
            const hw = (0.8 + 4.4 * Math.pow(nx, 0.9)) * (0.82 + 0.24 * Math.cos(x * 0.45 - ph * core.TAU))
            if (dy > hw) return
            const q = dy / Math.max(0.5, hw)
            const edgeFade = Math.min(1, nx / 0.22) * (1 - q * 0.55)
            if (edgeFade < 0.16) return
            out.c = q < 0.30 && nx > 0.48 ? C[5] : q < 0.58 ? C[4] : q < 0.82 ? C[3] : C[2]
            out.a = core.clamp(edgeFade)
          })
          // 2 thin venom-air slipstream streaks peeling off barbs
          for (const side of [-1, 1]) {
            const pSlip = (ph + (side > 0 ? 0.5 : 0)) % 1
            const sx = 18 - pSlip * 46
            const sy = side * (4.2 + pSlip * 2.2)
            p.line(sx, sy, sx - 10, sy + side * 0.8, C[4], 1 - pSlip * 0.7)
          }
          // Iron shaft + emerald tassel tail
          p.line(-6, -1, 14, -1, ST[3])
          p.line(-6, 0, 14, 0, ST[2])
          p.line(-6, 1, 14, 1, ST[1])
          const flutter = Math.sin(ph * core.TAU) * 1.6
          p.line(-6, 0, -14, -2 + flutter, C[3], 0.95)
          p.line(-6, 0, -13, 2 + flutter * 0.7, C[4], 0.95)
          // Pixel barbed venom dart head facing +X (x=14..28)
          p.sprite(
            DART_HEAD,
            { k: C[0], s: ST[2], S: ST[2], L: ST[3], d: ST[0], D: ST[1], g: C[2], G: C[3], V: C[4], W: C[5], w: C[6] },
            14,
            -4,
          )
          // Trailing venom bubbles
          for (let i = 0; i < 6; i += 1) {
            const bp = (ph + i / 6) % 1
            const bx = 12 - bp * 44
            const by = Math.sin(i * 2.1 + ph * core.TAU) * (3.2 + bp * 3.8)
            p.dot(bx, by, i % 2 === 0 ? C[5] : C[3], 1 - bp * 0.85)
            if (i % 2 === 0) p.dot(bx - 1, by, C[2], (1 - bp) * 0.75)
          }
        },
      }
    },
  }

  // --- 3B. Truy Hon Doc Tieu Impact: Venom Burst & Toxic Mist Puffs ---
  const truyHonHitMod = {
    meta: {
      name: 'Giang Ho Truy Hon Venom Burst',
      desc: 'Crisp emerald pierce flash bursting into splashing toxic venom drops and Bayer-dithered poison clouds.',
      size: [72, 72],
      origin: [36, 36],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1c10', '#1a4722', '#2f8234', '#5ec94a', '#a8f06e', '#e2fcd0', '#f4ffea'],
        seed: 222,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 8, 0, { len: [10, 18], w: [1.4, 2.2], fwd: 0.4, back: 0.4, jag: 0.75, jit: 0.25 })
      const segs = Array.from({ length: 5 }, (_, i) => ({
        a: (i / 5) * core.TAU + R.range(-0.2, 0.2),
        gap: R.range(0.48, 0.76), dr: R.range(0.15, 0.35), w: R.range(0.8, 1.3),
      }))
      const puffs = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * core.TAU + R.range(-0.22, 0.22)
        const sp = R.range(26, 68)
        return {
          x: Math.cos(a) * R.range(3, 8), y: Math.sin(a) * R.range(3, 8),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.range(6, 18),
          r: R.range(2.8, 4.8), t0: R.range(0.02, 0.08), life: R.range(0.38, 0.50), max: 0.46,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 12; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(58, 138)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const q of puffs) {
            if (t < q.t0) continue
            q.life -= dt
            q.vx *= 1 - 4.0 * dt
            q.vy *= 1 - 3.6 * dt
            q.x += q.vx * dt
            q.y += q.vy * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.44)
          if (u < 0.35) {
            impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.55, 1.0 - u * 1.4, [C[1], C[3], C[4], C[6]], 1, 2.2)
          }
          const ru = core.clamp((t - 0.02) / 0.26)
          if (t >= 0.02 && ru < 0.96) {
            impactsLib.brokenRing(p, 0, 0, 7 + 17 * core.ease.outCubic(ru), Math.max(0.8, 2.8 * (1 - ru * 0.7)), segs, 0.2 + ru * 0.75, ru < 0.35 ? C[5] : C[3], C[1], 1 - ru, 0.92, 24)
          }
          for (const q of puffs) {
            const k = core.clamp(q.life / q.max)
            if (t < q.t0 || k <= 0.06) continue
            const r = q.r * (0.7 + (1 - k) * 0.5)
            p.shade(q.x - r - 1, q.y - r - 1, q.x + r + 1, q.y + r + 1, (lx, ly, out) => {
              const dx = lx - q.x
              const dy = ly - q.y
              const d = Math.hypot(dx, dy)
              if (d > r) return
              const lit = (dx + dy) / Math.max(1, r)
              out.c = lit < -0.25 ? C[4] : lit < 0.4 ? C[3] : C[2]
              out.a = Math.pow(k, 1.15)
            })
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 4A. Man Thien Hoa Vu: Looping Horizontal Poisoned Plum-Petal Dart (3-fan projectile) ---
  const manThienDartMod = {
    meta: {
      name: 'Giang Ho Man Thien Plum-Petal Dart',
      desc: 'Sleek silver-emerald dart escorted by orbiting pink-crimson poisoned plum petals and blossom-venom slipstream.',
      size: [76, 36],
      origin: [38, 18],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        venom: ['#102016', '#1f5430', '#3ea14a', '#7ce06e', '#c6f798', '#ecffe0'],
        petal: ['#6e1836', '#c43664', '#f2749e', '#ffc2d8'],
        seed: 231,
      },
    },
    create(o) {
      const V = core.fit(o.venom, 6)
      const PL = core.fit(o.petal, 4)
      const DART = [
        '...kk..........',
        '..kPPk.........',
        '.kPPpkkVVkk....',
        'kkVVVVVWWWWkk..',
        'kPPPPVVWWWWWWwk',
        'kkVVVVVWWWWkk..',
        '.kPPpkkVVkk....',
        '..kPPk.........',
        '...kk..........',
      ]
      let t = 0
      return {
        update(dt) {
          t += dt
        },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Dual helical emerald + plum-rose slipstream ribbon behind dart
          p.shade(-34, -11, 20, 11, (x, y, out) => {
            if (x > 16 || x < -32) return
            const nx = (x + 32) / 48
            const waveA = Math.sin(x * 0.26 - ph * core.TAU * 2) * 3.2 * (1 - nx * 0.35)
            const waveB = -waveA
            const dA = Math.abs(y - waveA)
            const dB = Math.abs(y - waveB)
            const hw = 1.0 + 2.4 * nx
            if (dA <= hw) {
              out.c = dA < hw * 0.45 ? V[4] : V[3]
              out.a = core.clamp(Math.min(1, nx / 0.25) * (1 - dA / (hw * 1.25)))
              return
            }
            if (dB <= hw * 0.85) {
              out.c = dB < hw * 0.4 ? PL[3] : PL[2]
              out.a = core.clamp(Math.min(1, nx / 0.28) * (1 - dB / (hw * 1.15)) * 0.92)
            }
          })
          // Sleek razor dart head with crimson-pink plum petal wings
          p.line(-4, 0, 15, 0, V[5])
          p.sprite(DART, { k: V[0], V: V[3], W: V[4], w: V[5], P: PL[2], p: PL[3] }, 13, -4)
          // 3 swirling plum petals riding the slipstream in seamless loop
          for (let i = 0; i < 3; i += 1) {
            const pLoop = (ph + i / 3) % 1
            const px = 14 - pLoop * 42
            const py = Math.sin(pLoop * core.TAU * 2 + i * 2.1) * (4.5 + pLoop * 3.0)
            drawPixelPetal(p, px, py, pLoop * core.TAU + i, 2.8 - pLoop * 0.7, PL[2], PL[3], PL[1], 1 - pLoop * 0.55)
          }
          // Poison-glint flecks
          for (let i = 0; i < 4; i += 1) {
            const sp = (ph + i * 0.25 + 0.12) % 1
            p.dot(10 - sp * 38, (i % 2 === 0 ? 1 : -1) * (3 + sp * 4), i % 2 === 0 ? V[5] : PL[3], 1 - sp * 0.8)
          }
        },
      }
    },
  }

  // --- 4B. Man Thien Hoa Vu Impact: Blossom-Venom Burst ---
  const manThienHitMod = {
    meta: {
      name: 'Giang Ho Man Thien Blossom-Venom Burst',
      desc: 'Explosive radial burst of poisoned emerald rings and spinning crimson-pink plum petals.',
      size: [80, 80],
      origin: [40, 40],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: {
        venom: ['#102016', '#1f5430', '#3ea14a', '#7ce06e', '#c6f798', '#ecffe0'],
        petal: ['#6e1836', '#c43664', '#f2749e', '#ffc2d8'],
        seed: 232,
      },
    },
    create(o) {
      const V = core.fit(o.venom, 6)
      const PL = core.fit(o.petal, 4)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 8, 0.2, { len: [12, 20], w: [1.5, 2.4], fwd: 0.4, back: 0.4, jag: 0.72, jit: 0.22 })
      const segs = Array.from({ length: 6 }, (_, i) => ({
        a: (i / 6) * core.TAU + R.range(-0.18, 0.18),
        gap: R.range(0.45, 0.72), dr: R.range(0.14, 0.30), w: R.range(0.85, 1.3),
      }))
      const petals = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * core.TAU + R.range(-0.2, 0.2)
        const sp = R.range(42, 102)
        return {
          x: Math.cos(a) * 4, y: Math.sin(a) * 4,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.range(4, 16),
          a: R.range(0, core.TAU), va: R.range(-10, 10),
          size: R.range(2.7, 3.8), life: R.range(0.40, 0.52), max: 0.46,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [V[5], V[4], PL[3], PL[2]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(60, 145)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const pt of petals) {
            pt.life -= dt
            pt.vx *= 1 - 3.2 * dt
            pt.vy *= 1 - 2.8 * dt
            pt.x += pt.vx * dt
            pt.y += pt.vy * dt
            pt.a += pt.va * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.44)
          if (u < 0.36) {
            impactsLib.star(p, 0, 0, spikes, 0.9 + u * 0.45, 1.0 - u * 1.4, [V[1], V[2], V[4], V[5]], 1, 2.2)
          }
          const ru = core.clamp((t - 0.02) / 0.28)
          if (t >= 0.02 && ru < 0.96) {
            impactsLib.brokenRing(p, 0, 0, 8 + 20 * core.ease.outCubic(ru), Math.max(0.9, 3.0 * (1 - ru * 0.68)), segs, 0.18 + ru * 0.72, ru < 0.4 ? V[4] : V[3], V[1], 1 - ru, 0.94, 26)
          }
          if (u < 0.26) {
            drawBlossomCluster(p, 0, 0, u * 2.5, 9 + u * 8, PL[3], PL[2], PL[1], V[5], 1 - u / 0.26)
          }
          for (const pt of petals) {
            const k = core.clamp(pt.life / pt.max)
            if (k <= 0.08) continue
            drawPixelPetal(p, pt.x, pt.y, pt.a, pt.size, PL[2], PL[3], PL[1], k)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 5A. Bao Vu Le Hoa Cham: Compact Razor Silver-Emerald Pear-Blossom Needle (clear air gap across 5x rapid volley) ---
  const baoVuNeedleMod = {
    meta: {
      name: 'Giang Ho Bao Vu Pear-Blossom Needle',
      desc: 'Compact razor silver-emerald piercing needle with lavender-jade shimmer wake and pear-blossom glints.',
      size: [60, 24],
      origin: [30, 12],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        palette: ['#101c1a', '#24584c', '#4ca678', '#8ae89c', '#d0fae0', '#eefcf5', '#f5f0ff'],
        accent: ['#6a54a8', '#b89cf5', '#e4d4ff'],
        seed: 241,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 3)
      let t = 0
      return {
        update(dt) {
          t += dt
        },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Compact razor-tapered silver needle + crisp emerald-lavender wake (-24..+26)
          p.shade(-26, -8, 27, 8, (x, y, out) => {
            if (x > 25 || x < -24) return
            let hw = 0
            if (x >= 14) hw = 2.5 * (1 - (x - 14) / 11.5)
            else if (x >= 4) hw = 2.5
            else hw = 0.55 + 1.95 * Math.pow((x + 24) / 28, 1.2)
            const ay = Math.abs(y)
            if (ay > hw + 1.5) return
            const nx = (x + 24) / 49
            if (ay <= hw) {
              if (ay < hw * 0.45 && nx > 0.35) out.c = nx > 0.70 ? C[5] : C[4]
              else if (x >= 4) out.c = y < 0 ? C[5] : C[3]
              else out.c = ay > hw * 0.65 ? C[2] : C[3]
              out.a = core.clamp(Math.min(1, nx / 0.20))
              return
            }
            const shimmer = Math.sin(x * 0.42 - ph * core.TAU * 2)
            if (nx > 0.26 && shimmer > 0.18) {
              out.c = shimmer > 0.60 ? A[2] : A[1]
              out.a = core.clamp((nx - 0.22) * 0.92)
            }
          })
          // Pear-blossom diamond cross-glint near tip + tiny orbiting petal & motes
          const gx = 16 + Math.sin(ph * core.TAU) * 1.5
          core.sparkle(p, gx, 0, 4.4, C[5], A[2], 0.45)
          const pp = ph
          drawPixelPetal(p, 8 - pp * 28, (Math.sin(pp * core.TAU) >= 0 ? -1 : 1) * (3.6 + pp * 2.0), pp * core.TAU, 2.0, A[2], C[5], A[1], 1 - pp * 0.55)
          for (let i = 0; i < 4; i += 1) {
            const mp = (ph + i / 4) % 1
            const mx = 10 - mp * 32
            const my = (i % 2 === 0 ? 1 : -1) * (2.8 + Math.sin(mp * core.TAU) * 1.4)
            p.dot(mx, my, i % 2 === 0 ? C[5] : A[2], 1 - mp * 0.80)
          }
        },
      }
    },
  }

  // --- 5B. Bao Vu Le Hoa Cham Hit: Crisp Piercing Needle Impact Spark ---
  const baoVuHitMod = {
    meta: {
      name: 'Giang Ho Bao Vu Needle Hit Spark',
      desc: 'Crisp compact emerald-silver-lavender piercing cross-glint with tiny pear petals.',
      size: [64, 64],
      origin: [32, 32],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: {
        palette: ['#101c1a', '#24584c', '#4ca678', '#8ae89c', '#d0fae0', '#eefcf5'],
        accent: ['#6a54a8', '#b89cf5', '#e4d4ff'],
        seed: 242,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 6)
      const A = core.fit(o.accent, 3)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 6, 0.12, { len: [10, 18], w: [1.2, 1.9], fwd: 0.4, back: 0.4, jag: 0.72, jit: 0.18 })
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[5], C[3], A[2], A[1]] })
      for (let i = 0; i < 12; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(48, 122)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.28, 0.47))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.47)
          if (u < 0.56) {
            impactsLib.star(p, 0, 0, spikes, 0.8 + u * 0.55, 1 - u * 1.30, [C[1], A[1], C[3], C[5]], 1 - u * 0.4, 1.8)
            core.sparkle(p, 0, 0, 10 * (1 - u * 1.40), C[5], A[2], 0.5)
          }
          // 4 bursting white-jade pear petals fluttering cleanly out through f7
          if (u < 0.98) {
            for (let i = 0; i < 4; i += 1) {
              const a = i * (Math.PI * 0.5) + 0.42
              const dist = 5 + 20 * core.ease.outCubic(u)
              drawPixelPetal(p, Math.cos(a) * dist, Math.sin(a) * dist, a + u * 3.4, 2.6 - u * 0.5, C[4], C[5], A[1], Math.max(0.22, 1 - u * 0.82))
            }
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 5C. Toai Mach Climax (Ground 144x144): Grand Pear-Lotus Venom Meridian Shatter ---
  const toaiMachBurstMod = {
    meta: {
      name: 'Giang Ho Toai Mach Lotus-Venom Burst',
      desc: 'Grand T5 ground-conforming 8-petal pear-lotus meridian shatter with emerald-violet fracture veins and toxin wave.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.54,
      loop: false,
      fps: 16,
      options: {
        venom: ['#0f1c16', '#1e4f34', '#3da65e', '#84eb8c', '#cefad0', '#f0fff4'],
        violet: ['#2e1d52', '#6e4ac2', '#b492f5', '#e4d6ff'],
        seed: 245,
      },
    },
    create(o) {
      const V = core.fit(o.venom, 6)
      const P = core.fit(o.violet, 4)
      const R = new core.Rng(o.seed)
      const veins = Array.from({ length: 8 }, (_, i) => {
        const a0 = (i / 8) * core.TAU + R.range(-0.1, 0.1)
        const pts = [[Math.cos(a0) * 6, Math.sin(a0) * 6]]
        for (let k = 1; k <= 5; k += 1) {
          const r = 6 + k * 10.5
          const a = a0 + R.range(-0.16, 0.16)
          pts.push([Math.cos(a) * r, Math.sin(a) * r])
        }
        return pts
      })
      const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [V[5], V[3], P[3], P[2]] })
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * core.TAU + R.range(-0.1, 0.1)
        const sp = R.range(85, 165)
        ps.spawn(core.P.SPARK, Math.cos(a) * 14, Math.sin(a) * 14, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.40))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.50)
          if (u >= 0.96) return
          const fade = u < 0.56 ? 1 : core.clamp(1 - (u - 0.56) / 0.40)

          // Expanding outer emerald-violet meridian shockwave ring with jagged angular fracture break on f5..f7
          const rRing = 18 + 44 * core.ease.outCubic(u)
          const halfW = Math.max(1.6, 5.8 * (1 - u * 0.50))
          const bnd = Math.ceil(rRing + halfW + 4)
          p.shade(-bnd, -bnd, bnd, bnd, (lx, ly, out) => {
            const d = Math.hypot(lx, ly)
            if (Math.abs(d - rRing) > halfW + 3.0) return
            const ang = Math.atan2(ly, lx)
            const petalWave = Math.cos(ang * 8) * 3.4
            const dr = d - (rRing + petalWave)
            if (Math.abs(dr) > halfW) return
            const gapWave = 0.5 + 0.5 * Math.sin(ang * 8 + u * 4.5)
            const brk = fade < 0.65 ? core.clamp((gapWave - (0.68 - fade)) * 3.2) : 1
            if (brk <= 0.1) return
            const q = (dr + halfW) / (halfW * 2)
            out.c = q > 0.70 ? V[5] : q > 0.42 ? V[3] : q > 0.18 ? P[2] : P[1]
            out.a = fade * brk * (0.50 + 0.50 * (1 - Math.abs(q * 2 - 1)))
          })

          // 8-petal blooming pear-lotus seal in center expanding then shattering
          if (u < 0.84) {
            const lu = u / 0.84
            const lotusR = 14 + 30 * core.ease.outCubic(Math.min(1, lu * 1.25))
            const petalFade = lu < 0.56 ? 1 : 1 - (lu - 0.56) / 0.44
            for (let i = 0; i < 8; i += 1) {
              const a = (i / 8) * core.TAU + lu * 0.25
              const px = Math.cos(a) * lotusR * 0.58
              const py = Math.sin(a) * lotusR * 0.58
              drawPixelPetal(p, px, py, a, 8.2 * (1 - lu * 0.22), i % 2 === 0 ? V[3] : P[2], V[5], i % 2 === 0 ? V[1] : P[1], petalFade)
            }
          }

          // 8 jagged meridian fracture lightning veins radiating outward
          if (u < 0.74) {
            const reach = Math.min(1, u / 0.22)
            const vFade = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.29
            for (const pts of veins) {
              const segCount = Math.max(1, Math.floor(reach * (pts.length - 1)))
              for (let k = 0; k < segCount; k += 1) {
                const a = pts[k]
                const b = pts[k + 1]
                p.line(a[0], a[1], b[0], b[1], k < 2 ? V[5] : P[3], vFade)
                p.line(a[0] + 1, a[1], b[0] + 1, b[1], V[2], vFade * 0.75)
              }
            }
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 5D. Toai Mach Climax (Billboard 112x96): Vertical Pear-Needle & Venom Blossom Eruption ---
  const toaiMachSpireMod = {
    meta: {
      name: 'Giang Ho Toai Mach Vertical Eruption',
      desc: 'Grand radial pear-blossom needle burst and emerald-lavender meridian shock spikes erupting upward.',
      size: [112, 96],
      origin: [56, 62],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: {
        venom: ['#0f1c16', '#1e4f34', '#3da65e', '#84eb8c', '#cefad0', '#f0fff4'],
        violet: ['#2e1d52', '#6e4ac2', '#b492f5', '#e4d6ff'],
        seed: 246,
      },
    },
    create(o) {
      const V = core.fit(o.venom, 6)
      const P = core.fit(o.violet, 4)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 10, -Math.PI * 0.5, { len: [16, 30], w: [1.6, 2.8], fwd: 0.65, back: 0.15, jag: 0.76, jit: 0.18 })
      const needles = Array.from({ length: 14 }, (_, i) => {
        const a = -Math.PI * 0.94 + (i / 13) * Math.PI * 0.88 + R.range(-0.06, 0.06)
        return { a, len: R.range(13, 22), spd: R.range(86, 155), t0: R.range(0, 0.06) }
      })
      const petals = Array.from({ length: 16 }, (_, i) => {
        const a = -Math.PI * 0.96 + (i / 15) * Math.PI * 0.92 + R.range(-0.1, 0.1)
        const sp = R.range(44, 112)
        return {
          x: Math.cos(a) * 6, y: Math.sin(a) * 6 - 4,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.range(16, 42),
          a: R.range(0, core.TAU), va: R.range(-9, 9), life: R.range(0.42, 0.54), max: 0.48,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [V[5], V[3], P[3], P[2]] })
      for (let i = 0; i < 20; i += 1) {
        const a = -Math.PI * 0.5 + R.range(-1.35, 1.35)
        const sp = R.range(78, 190)
        ps.spawn(core.P.SPARK, 0, -4, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.47))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const pt of petals) {
            pt.life -= dt
            pt.vx *= 1 - 2.4 * dt
            pt.vy *= 1 - 2.0 * dt
            pt.x += pt.vx * dt
            pt.y += pt.vy * dt
            pt.a += pt.va * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.50) return
          const u = core.clamp(t / 0.47)
          if (u < 0.52) {
            const su = u / 0.52
            impactsLib.star(p, 0, -4, spikes, 0.84 + su * 0.48, 1.0 - su * 0.78, [P[0], P[2], V[3], V[5]], 1 - su * 0.35, 2.6)
            core.sparkle(p, 0, -6, 13 * (1 - su * 0.75), V[5], P[3], 0.55)
          }
          // Radial silver-emerald needles shooting out from meridian shatter across f0..f5
          for (const nd of needles) {
            const nu = core.clamp((t - nd.t0) / 0.38)
            if (t < nd.t0 || nu >= 0.96) continue
            const r0 = 7 + nu * nd.spd * 0.32
            const r1 = r0 + nd.len * (1 - nu * 0.35)
            const ca = Math.cos(nd.a)
            const sa = Math.sin(nd.a)
            const fade = nu < 0.62 ? 1 : 1 - (nu - 0.62) / 0.34
            p.line(ca * r0, -4 + sa * r0, ca * r1, -4 + sa * r1, nu < 0.45 ? V[5] : V[3], fade)
            p.line(ca * (r0 + 1), -3 + sa * (r0 + 1), ca * (r1 - 1), -3 + sa * (r1 - 1), P[2], fade * 0.82)
          }
          for (const pt of petals) {
            const k = core.clamp(pt.life / pt.max)
            if (k <= 0.08) continue
            drawPixelPetal(p, pt.x, pt.y, pt.a, 3.3, P[2], V[5], V[2], k)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 6A. Huyen Am Cam Phap: Looping Horizontal Deep-Indigo/Jade Guqin Sonic Ripple Projectile ---
  const huyenAmWaveMod = {
    meta: {
      name: 'Giang Ho Huyen Am Guqin Sonic Wave',
      desc: 'Horizontal deep-indigo and icy-jade double-arc guqin sonic ripple projectile with harmonic vibrations.',
      size: [84, 48],
      origin: [42, 24],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        palette: ['#0c1528', '#18325e', '#265c96', '#3e9ac2', '#7ad9eb', '#c6f2fc', '#edfaff'],
        seed: 251,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) {
          t += dt
        },
        draw(p) {
          const ph = (t / 0.50) % 1
          const pulse = Math.sin(ph * core.TAU) * 1.4
          // Leading curved sonic bow + trailing secondary harmonic wave arc (facing +X)
          p.shade(-36, -20, 36, 20, (x, y, out) => {
            const ay = Math.abs(y)
            if (ay > 18) return
            const curve1 = 22 - (y * y) * 0.068 + Math.sin(y * 0.45 - ph * core.TAU) * 1.1 + pulse
            const d1 = curve1 - x
            const w1 = 7.6 * Math.max(0.15, 1 - Math.pow(ay / 18.5, 1.8))
            if (d1 >= -1.2 && d1 <= w1) {
              const q = (d1 + 1.2) / (w1 + 1.2)
              out.c = q < 0.22 ? C[6] : q < 0.46 ? C[5] : q < 0.72 ? C[4] : C[2]
              out.a = core.clamp(1 - Math.pow(ay / 19, 2.2))
              return
            }
            const curve2 = 5 - (y * y) * 0.056 + Math.cos(y * 0.52 - ph * core.TAU) * 1.2
            const d2 = curve2 - x
            const w2 = 5.4 * Math.max(0.15, 1 - Math.pow(ay / 15.5, 1.8))
            if (ay < 15 && d2 >= -0.8 && d2 <= w2) {
              const q = (d2 + 0.8) / (w2 + 0.8)
              out.c = q < 0.28 ? C[5] : q < 0.62 ? C[3] : C[1]
              out.a = core.clamp((1 - Math.pow(ay / 15.5, 2.0)) * 0.92)
              return
            }
            // Vibrating guqin string chord lines trailing behind wave
            if (x < curve2 - 2 && x > -34 && ay < 12) {
              const strWave = Math.sin(x * 0.34 - ph * core.TAU * 2) * 1.8
              const onStr = Math.abs(Math.abs(y - strWave) - 5.2) < 1.05 || Math.abs(y + strWave * 0.7) < 0.95
              if (onStr) {
                const tailK = core.clamp((x + 34) / 36)
                out.c = tailK > 0.5 ? C[4] : C[2]
                out.a = tailK * 0.88
              }
            }
          })
          for (let i = 0; i < 6; i += 1) {
            const sp = (ph + i / 6) % 1
            const sx = 16 - sp * 46
            const sy = Math.sin(i * 1.9 + ph * core.TAU) * 12
            p.dot(sx, sy, i % 2 === 0 ? C[6] : C[4], 1 - sp * 0.82)
          }
        },
      }
    },
  }

  // --- 6B. Huyen Am Cam Phap Ground Splash (112x112, 54px icy-yin water-ripple splash) ---
  const huyenAmSplashMod = {
    meta: {
      name: 'Giang Ho Huyen Am 54px Icy-Yin Ripple',
      desc: 'Terrain-conforming deep-indigo and frosty-cyan water ripple splash expanding across 54px AoE radius.',
      size: [112, 112],
      origin: [56, 56],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1528', '#18325e', '#265c96', '#3e9ac2', '#7ad9eb', '#c6f2fc', '#edfaff'],
        seed: 252,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * core.TAU + R.range(-0.12, 0.12)
        const sp = R.range(60, 115)
        ps.spawn(core.P.SPARK, Math.cos(a) * 10, Math.sin(a) * 10, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.20, 0.36))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.49)
          if (u >= 0.98) return
          const drawRing = (rad, halfW, strength, phOff) => {
            if (strength <= 0.08) return
            const b = Math.ceil(rad + halfW + 4)
            p.shade(-b, -b, b, b, (lx, ly, out) => {
              const d = Math.hypot(lx, ly)
              if (Math.abs(d - rad) > halfW + 2.8) return
              const ang = Math.atan2(ly, lx)
              // Multi-harmonic incommensurate circular water ripple (zero polygon corners)
              const swell = Math.sin(ang * 3 + phOff - u * 2.1) * 0.95 + Math.cos(ang * 5 - phOff * 1.3) * 0.65 + Math.sin(ang * 7 + phOff) * 0.35
              const dr = d - (rad + swell)
              if (Math.abs(dr) > halfW) return
              const gapWave = 0.5 + 0.5 * Math.sin(ang * 7 + u * 4.8 + phOff) * Math.cos(ang * 2 - phOff)
              const brk = strength < 0.68 ? core.clamp((gapWave - (0.64 - strength)) * 3.0) : 1
              if (brk <= 0.08) return
              const q = (dr + halfW) / (halfW * 2)
              out.c = q > 0.72 ? C[6] : q > 0.44 ? C[5] : q > 0.20 ? C[3] : C[1]
              out.a = core.clamp(strength * brk * (0.48 + 0.52 * (1 - Math.abs(q * 2 - 1))))
            })
          }
          const outerStr = u < 0.50 ? 1 : core.clamp(1 - (u - 0.50) / 0.48)
          const uIn = core.clamp((u - 0.10) / 0.88)
          const innerStr = u < 0.10 ? 0 : u < 0.56 ? 0.92 : core.clamp(1 - (u - 0.56) / 0.42)
          drawRing(12 + 37 * core.ease.outCubic(u), Math.max(1.2, 4.4 * (1 - u * 0.46)), outerStr, 0.4)
          drawRing(7 + 30 * core.ease.outCubic(uIn), Math.max(1.0, 2.9 * (1 - uIn * 0.44)), innerStr, 1.9)
          // 8 fine icy water droplets splashing cleanly off the outer circular ripple
          if (u < 0.72) {
            const rf = 12 + 37 * core.ease.outCubic(u)
            const sf = 1 - u / 0.72
            for (let i = 0; i < 8; i += 1) {
              const a = (i / 8) * core.TAU + 0.3 + u * 0.3
              p.line(Math.cos(a) * (rf - 1.5), Math.sin(a) * (rf - 1.5), Math.cos(a) * (rf + 5.5 * sf), Math.sin(a) * (rf + 5.5 * sf), C[6], sf)
            }
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 6C. Huyen Am Cam Phap Upright Water-Frost Splash (72x64) ---
  const huyenAmHitMod = {
    meta: {
      name: 'Giang Ho Huyen Am Frost Splash Burst',
      desc: 'Upright icy-yin water crown burst with frost droplets and indigo-cyan sonic flash.',
      size: [72, 64],
      origin: [36, 40],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0c1528', '#18325e', '#265c96', '#3e9ac2', '#7ad9eb', '#c6f2fc', '#edfaff'],
        seed: 253,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const drops = Array.from({ length: 18 }, (_, i) => {
        const a = -Math.PI * 0.94 + (i / 17) * Math.PI * 0.88 + R.range(-0.1, 0.1)
        const sp = R.range(48, 128)
        return {
          x: Math.cos(a) * 6, y: Math.sin(a) * 5,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.range(20, 44),
          r: i % 3 === 0 ? 2.6 : 1.7, life: R.range(0.36, 0.50), max: 0.46,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 18, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 14; i += 1) {
        const a = -Math.PI * 0.5 + R.range(-1.25, 1.25)
        ps.spawn(core.P.SPARK, 0, -6, Math.cos(a) * R.range(60, 145), Math.sin(a) * R.range(60, 145), R.range(0.24, 0.47))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const d of drops) {
            d.life -= dt
            d.vy += 180 * dt
            d.x += d.vx * dt
            d.y += d.vy * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.46)
          // Rising icy water crown arcs + sonic frost spires
          if (u < 0.72) {
            const ku = u / 0.72
            const r = 10 + 18 * core.ease.outCubic(ku)
            const h = 23 * Math.sin(Math.PI * Math.pow(ku, 0.58))
            p.shade(-30, -32, 30, 8, (lx, ly, out) => {
              if (ly > 4) return
              const nx = lx / Math.max(1, r)
              if (Math.abs(nx) > 1) return
              const archY = -h * (1 - nx * nx * 0.58) + Math.sin(lx * 0.55) * 2.2
              const dy = ly - archY
              if (dy < 0 || dy > 7.5 * (1 - ku * 0.45)) return
              out.c = dy < 2.0 ? C[6] : dy < 4.2 ? C[4] : C[2]
              out.a = 1 - ku * 0.52
            })
          }
          if (u < 0.38) core.sparkle(p, 0, -9, 12 * (1 - u / 0.38), C[6], C[4], 0.5)
          for (const d of drops) {
            if (d.life <= 0.03) continue
            const k = core.clamp(d.life / d.max)
            p.shade(d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1, (lx, ly, out) => {
              const dist = Math.hypot(lx - d.x, ly - d.y)
              if (dist > d.r) return
              out.c = dist < d.r * 0.5 ? C[6] : C[4]
              out.a = k
            })
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 7A. That Luat Doan Hon Cam: Looping Horizontal Haunting Teal-Violet Crescent Blade-Wave ---
  const thatLuatCrescentMod = {
    meta: {
      name: 'Giang Ho That Luat Crescent Blade-Wave',
      desc: 'Haunting teal-violet crescent guqin blade-wave slicing horizontally with ghostly trailing harmonic wisps.',
      size: [88, 64],
      origin: [44, 32],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: {
        teal: ['#0c1c22', '#174952', '#268a8e', '#4ed4cc', '#a4f5ee', '#e4fcfb'],
        violet: ['#1d1438', '#482c82', '#8258c9', '#c2a4f8'],
        seed: 261,
      },
    },
    create(o) {
      const T = core.fit(o.teal, 6)
      const V = core.fit(o.violet, 4)
      let t = 0
      return {
        update(dt) {
          t += dt
        },
        draw(p) {
          const ph = (t / 0.50) % 1
          const shimmer = Math.sin(ph * core.TAU) * 1.2
          // Sweeping razor crescent blade facing +X (outer edge x~+28 at center, horns sweeping back to x~-12, y~+-26)
          p.shade(-38, -28, 34, 28, (x, y, out) => {
            const ay = Math.abs(y)
            if (ay > 27) return
            const outerX = 27 - (y * y) * 0.056 + shimmer
            const innerX = 11 - (y * y) * 0.036 + Math.sin(y * 0.35 - ph * core.TAU) * 1.1
            if (x <= outerX && x >= innerX) {
              const thick = Math.max(0.5, outerX - innerX)
              const q = (outerX - x) / thick // 0 = leading razor edge, 1 = concave violet back
              if (q < 0.22) out.c = T[5]
              else if (q < 0.48) out.c = T[4]
              else if (q < 0.72) out.c = T[3]
              else if (q < 0.88) out.c = V[2]
              else out.c = V[1]
              out.a = core.clamp(1 - Math.pow(ay / 27.5, 3.0))
              return
            }
            // Trailing haunting spectral ribbons peeling off the crescent back
            if (x < innerX && x > -36 && ay < 24) {
              const distBack = innerX - x
              const ribWave = Math.sin(x * 0.24 - ph * core.TAU * 2 + y * 0.14)
              const band = Math.abs((y % 11) + 5.5 - 5.5)
              if (ribWave > 0.22 && distBack < 30 - ay * 0.6 && band < 2.2) {
                const k = core.clamp(1 - distBack / 30)
                out.c = ribWave > 0.65 ? T[3] : V[2]
                out.a = k * 0.88
              }
            }
          })
          // 3 glowing phantom harmonic wisps orbiting behind the crescent
          for (let i = 0; i < 3; i += 1) {
            const wp = (ph + i / 3) % 1
            const wx = 8 - wp * 42
            const wy = (i - 1) * 11 + Math.sin(wp * core.TAU * 2 + i) * 3.5
            p.dot(wx, wy, T[5], 1 - wp * 0.7)
            p.dot(wx - 1, wy, V[3], (1 - wp * 0.7) * 0.9)
            p.dot(wx - 2, wy, V[2], (1 - wp * 0.7) * 0.7)
          }
        },
      }
    },
  }

  // --- 7B. That Luat Doan Hon Cam Impact: Sonic-Shatter Burst ---
  const thatLuatHitMod = {
    meta: {
      name: 'Giang Ho That Luat Sonic-Shatter Burst',
      desc: 'Spectral teal-violet harmonic shatter shards and broken chord wave arcs.',
      size: [80, 72],
      origin: [40, 36],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: {
        teal: ['#0c1c22', '#174952', '#268a8e', '#4ed4cc', '#a4f5ee', '#e4fcfb'],
        violet: ['#1d1438', '#482c82', '#8258c9', '#c2a4f8'],
        seed: 262,
      },
    },
    create(o) {
      const T = core.fit(o.teal, 6)
      const V = core.fit(o.violet, 4)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 8, -0.2, { len: [12, 22], w: [1.5, 2.5], fwd: 0.45, back: 0.45, jag: 0.78, jit: 0.22 })
      const segs = Array.from({ length: 6 }, (_, i) => ({
        a: (i / 6) * core.TAU + R.range(-0.16, 0.16),
        gap: R.range(0.45, 0.74), dr: R.range(0.14, 0.34), w: R.range(0.85, 1.35),
      }))
      const shards = Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * core.TAU + R.range(-0.22, 0.22)
        const sp = R.range(48, 118)
        return {
          x: Math.cos(a) * 5, y: Math.sin(a) * 5,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          a, len: R.range(4.8, 9.2), life: R.range(0.38, 0.52), max: 0.46, isViolet: i % 2 === 1,
        }
      })
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [T[5], T[4], V[3], V[2]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(0, core.TAU)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * R.range(60, 145), Math.sin(a) * R.range(60, 145), R.range(0.24, 0.47))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const s of shards) {
            s.life -= dt
            s.vx *= 1 - 3.6 * dt
            s.vy *= 1 - 3.6 * dt
            s.x += s.vx * dt
            s.y += s.vy * dt
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          const u = core.clamp(t / 0.44)
          if (u < 0.38) {
            impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.5, 1 - u * 1.4, [V[0], V[2], T[3], T[5]], 1, 2.2)
          }
          const ru = core.clamp((t - 0.02) / 0.28)
          if (t >= 0.02 && ru < 0.95) {
            impactsLib.brokenRing(p, 0, 0, 8 + 20 * core.ease.outCubic(ru), Math.max(0.9, 3.0 * (1 - ru * 0.65)), segs, 0.16 + ru * 0.72, ru < 0.4 ? T[4] : V[3], V[1], 1 - ru, 0.90, 26)
          }
          // Flying angular crystal/harmonic shards
          for (const s of shards) {
            const k = core.clamp(s.life / s.max)
            if (k <= 0.08) continue
            const ca = Math.cos(s.a)
            const sa = Math.sin(s.a)
            const hl = s.len * (0.5 + 0.5 * k)
            const colHi = s.isViolet ? V[3] : T[5]
            const colLo = s.isViolet ? V[2] : T[3]
            p.line(s.x - ca * hl, s.y - sa * hl, s.x + ca * hl, s.y + sa * hl, colHi, k)
            p.line(s.x - ca * hl * 0.6, s.y - sa * hl * 0.6 + 1, s.x + ca * hl * 0.6, s.y + sa * hl * 0.6 + 1, colLo, k * 0.85)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 8A. Bich Hai Trieu Sinh Khuc: Jade-Sea Tidal Wave (Ground 144x144) ---
  const bichHaiTideMod = {
    meta: {
      name: 'Giang Ho Bich Hai Jade-Sea Tide',
      desc: 'Terrain-conforming 360-degree emerald-turquoise tidal wave surging outward with curling white seafoam breakers.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.54,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0a242c', '#124e58', '#1e858c', '#38c2ba', '#82eae0', '#cef9f4', '#effefc'],
        seed: 271,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 22; i += 1) {
        const a = (i / 22) * core.TAU + R.range(-0.1, 0.1)
        const sp = R.range(78, 138)
        ps.spawn(core.P.SPARK, Math.cos(a) * 14, Math.sin(a) * 14, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.42))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.50)
          if (u >= 0.96) return
          const outerStr = u < 0.56 ? 1 : core.clamp(1 - (u - 0.56) / 0.40)
          const uIn = core.clamp((u - 0.12) / 0.84)
          const innerStr = u < 0.12 ? 0 : u < 0.64 ? 0.92 : core.clamp(1 - (u - 0.64) / 0.32)

          const drawTideBand = (rad, halfW, strength, rotOff, foamHot) => {
            if (strength <= 0.06) return
            const b = Math.ceil(rad + halfW + 6)
            p.shade(-b, -b, b, b, (lx, ly, out) => {
              const d = Math.hypot(lx, ly)
              if (Math.abs(d - rad) > halfW + 4.5) return
              const ang = Math.atan2(ly, lx)
              // Organic multi-harmonic swirling ocean wave crest (zero rigid polygon corners)
              const crest = Math.sin(ang * 3 + rotOff - u * 2.4) * 1.45 + Math.cos(ang * 5 - rotOff * 1.4 + u * 1.6) * 0.95 + Math.sin(ang * 7 + rotOff) * 0.50
              const dr = d - (rad + crest)
              const locW = halfW * (0.85 + 0.22 * Math.sin(ang * 3 + rotOff - u * 1.5))
              if (Math.abs(dr) > locW) return
              const q = (dr + locW) / (locW * 2) // 0=deep trough, 1=white seafoam crest
              const gap = 0.5 + 0.5 * Math.sin(ang * 7 + u * 5.0 + rotOff) * Math.cos(ang * 2 - rotOff)
              const brk = strength < 0.64 ? core.clamp((gap - (0.64 - strength)) * 3.0) : 1
              if (brk <= 0.08) return
              if (q > 0.78) out.c = foamHot ? C[6] : C[5]
              else if (q > 0.56) out.c = C[5]
              else if (q > 0.34) out.c = C[3]
              else if (q > 0.15) out.c = C[2]
              else out.c = C[1]
              out.a = core.clamp(strength * brk * (0.52 + 0.58 * (1 - Math.pow(Math.abs(q * 2 - 1), 1.6))))
            })
          }

          drawTideBand(16 + 48 * core.ease.outCubic(u), Math.max(1.8, 7.6 * (1 - u * 0.45)), outerStr, 0.3, u < 0.58)
          drawTideBand(10 + 40 * core.ease.outCubic(uIn), Math.max(1.4, 4.6 * (1 - uIn * 0.42)), innerStr, 1.8, u < 0.40)
          drawTideBand(5 + 27 * core.ease.outCubic(uIn), Math.max(1.1, 2.8 * (1 - uIn * 0.48)), innerStr * 0.72, 3.1, false)

          // Curling white seafoam breaker caps riding outer tidal crest
          if (u < 0.74) {
            const rf = 16 + 48 * core.ease.outCubic(u)
            const sf = u < 0.45 ? 1 : 1 - (u - 0.45) / 0.29
            for (let i = 0; i < 10; i += 1) {
              const a = (i / 10) * core.TAU + u * 0.45
              const ca = Math.cos(a)
              const sa = Math.sin(a)
              const tx = -sa
              const ty = ca
              for (let k = -4; k <= 4; k += 1) {
                const f = k / 4
                const px = ca * (rf + 2.5 - f * f * 2.2) + tx * f * 5.5
                const py = sa * (rf + 2.5 - f * f * 2.2) + ty * f * 5.5
                p.dot(px, py, Math.abs(f) < 0.45 ? C[6] : C[4], sf * (1 - Math.abs(f) * 0.45))
              }
            }
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 8B. Bich Hai Trieu Sinh Khuc Secondary Echo Ripple (Ground 136x136) ---
  const bichHaiEchoMod = {
    meta: {
      name: 'Giang Ho Bich Hai Echo Ripple',
      desc: 'Secondary harmonic sea-jade echo wave with sparkling tidal nodes and subtle pink blossom buds.',
      size: [136, 136],
      origin: [68, 68],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: {
        palette: ['#0a242c', '#124e58', '#1e858c', '#38c2ba', '#82eae0', '#cef9f4', '#effefc'],
        blossom: ['#c94a76', '#ff8fb8', '#ffd2e4'],
        seed: 272,
      },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const B = core.fit(o.blossom, 3)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [C[6], C[5], C[4], B[2]] })
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * core.TAU + R.range(-0.1, 0.1)
        const sp = R.range(65, 118)
        ps.spawn(core.P.SPARK, Math.cos(a) * 14, Math.sin(a) * 14, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.20, 0.36))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.49)
          if (u >= 0.98) return
          const fade = u < 0.48 ? 1 : core.clamp(1 - (u - 0.48) / 0.50)
          const r1 = 14 + 44 * core.ease.outCubic(u)
          const r2 = 8 + 37 * core.ease.outCubic(core.clamp((u - 0.08) / 0.92))
          for (const [rad, hw, phOff] of [[r1, Math.max(1.2, 4.6 * (1 - u * 0.46)), 0.2], [r2, Math.max(1.0, 3.0 * (1 - u * 0.42)), 1.6]]) {
            const b = Math.ceil(rad + hw + 4)
            p.shade(-b, -b, b, b, (lx, ly, out) => {
              const d = Math.hypot(lx, ly)
              if (Math.abs(d - rad) > hw + 3.0) return
              const ang = Math.atan2(ly, lx)
              // Organic multi-harmonic circular echo ripple (zero rigid hexagon)
              const swell = Math.sin(ang * 3 + phOff - u * 2.2) * 1.1 + Math.cos(ang * 5 - phOff * 1.3) * 0.7 + Math.sin(ang * 7 + phOff) * 0.4
              const dr = d - (rad + swell)
              if (Math.abs(dr) > hw) return
              const gap = 0.5 + 0.5 * Math.sin(ang * 7 + u * 5.0 + phOff) * Math.cos(ang * 2 - phOff)
              const brk = fade < 0.68 ? core.clamp((gap - (0.64 - fade)) * 3.0) : 1
              if (brk <= 0.08) return
              const q = (dr + hw) / (hw * 2)
              out.c = q > 0.72 ? C[6] : q > 0.40 ? C[4] : C[2]
              out.a = fade * brk * (0.48 + 0.52 * (1 - Math.abs(q * 2 - 1)))
            })
          }
          // 6 delicate pink peach buds riding harmonic nodes through f7
          if (u < 0.96) {
            const bf = u < 0.56 ? 1 : core.clamp(1 - (u - 0.56) / 0.40)
            for (let i = 0; i < 6; i += 1) {
              const a = (i / 6) * core.TAU + u * 0.65
              const px = Math.cos(a) * (r1 - 1)
              const py = Math.sin(a) * (r1 - 1)
              drawPixelPetal(p, px, py, a + 0.6, 2.8, B[1], B[2], B[0], bf)
            }
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 8C. Bich Hai 3rd-Cast Climax: Grand Peach Blossom Tidal Surge (Ground 168x168) ---
  const bichHaiBlossomTideMod = {
    meta: {
      name: 'Giang Ho Bich Hai 3rd-Cast Peach Blossom Tide',
      desc: 'Grand T5 terrain-conforming swirling jade-turquoise ocean tide crowned with vivid pink peach blossoms and seafoam.',
      size: [168, 168],
      origin: [84, 84],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: {
        water: ['#0a242c', '#124e58', '#1e858c', '#38c2ba', '#82eae0', '#cef9f4', '#effefc'],
        blossom: ['#7d1b42', '#d44276', '#ff8ab4', '#ffd0e4', '#fff0f6'],
        seed: 275,
      },
    },
    create(o) {
      const W = core.fit(o.water, 7)
      const B = core.fit(o.blossom, 5)
      const R = new core.Rng(o.seed)
      const clusters = Array.from({ length: 8 }, (_, i) => ({
        a0: (i / 8) * core.TAU,
        rFrac: i % 2 === 0 ? 0.96 : 0.68,
        size: i % 2 === 0 ? 6.2 : 4.8,
      }))
      const loosePetals = Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * core.TAU + R.range(-0.15, 0.15)
        return { a, r0: R.range(12, 26), r1: R.range(54, 74), spin: R.range(0.6, 1.4), sz: R.range(2.4, 3.6) }
      })
      const ps = new core.Particles({ rng: R, ground: () => 999, sparks: [W[6], W[4], B[3], B[2]] })
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * core.TAU + R.range(-0.1, 0.1)
        const sp = R.range(85, 165)
        ps.spawn(core.P.SPARK, Math.cos(a) * 16, Math.sin(a) * 16, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.44))
      }
      let t = 0
      return {
        update(dt) {
          t += dt
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.52)
          if (u >= 0.96) return
          const fade = u < 0.48 ? 1 : core.clamp(1 - (u - 0.48) / 0.48)
          const rOuter = 18 + 50 * core.ease.outCubic(u)
          const uMid = core.clamp((u - 0.08) / 0.92)
          const rMid = 10 + 42 * core.ease.outCubic(uMid)

          // Grand swirling circular ocean surge bands with organic foam break (zero rigid hexagon)
          const drawSwirl = (rad, halfW, str, phOff) => {
            if (str <= 0.06) return
            const b = Math.ceil(rad + halfW + 7)
            p.shade(-b, -b, b, b, (lx, ly, out) => {
              const d = Math.hypot(lx, ly)
              if (Math.abs(d - rad) > halfW + 5) return
              const ang = Math.atan2(ly, lx)
              const swirl = Math.sin(ang * 3 - u * 3.4 + phOff) * 1.5 + Math.cos(ang * 5 + u * 2.2 - phOff) * 1.05 + Math.sin(ang * 7 + phOff) * 0.55
              const dr = d - (rad + swirl)
              if (Math.abs(dr) > halfW) return
              const gap = 0.5 + 0.5 * Math.sin(ang * 7 + u * 5.0 + phOff) * Math.cos(ang * 2 - phOff)
              const brk = str < 0.65 ? core.clamp((gap - (0.66 - str)) * 3.1) : 1
              if (brk <= 0.08) return
              const q = (dr + halfW) / (halfW * 2)
              if (q > 0.78) out.c = W[6]
              else if (q > 0.55) out.c = W[4]
              else if (q > 0.30) out.c = W[3]
              else out.c = W[1]
              out.a = core.clamp(str * brk * (0.55 + 0.55 * (1 - Math.abs(q * 2 - 1))))
            })
          }
          drawSwirl(rOuter, Math.max(2.0, 8.8 * (1 - u * 0.44)), fade, 0.2)
          drawSwirl(rMid, Math.max(1.5, 5.4 * (1 - uMid * 0.42)), u < 0.08 ? 0 : fade * 0.92, 1.9)
          drawSwirl(6 + 28 * core.ease.outCubic(uMid), Math.max(1.1, 3.0 * (1 - uMid * 0.48)), u < 0.12 ? 0 : fade * 0.74, 3.4)

          // 8 blooming pink peach-blossom clusters riding the grand tidal spiral
          for (const cl of clusters) {
            const a = cl.a0 + u * 0.75
            const rr = rOuter * cl.rFrac
            drawBlossomCluster(p, Math.cos(a) * rr, Math.sin(a) * rr, a, cl.size * (0.75 + 0.3 * Math.sin(u * Math.PI)), B[3], B[2], B[1], B[4], fade)
          }
          // 18 swirling pink peach petals flung outward by the tidal vortex
          for (const lp of loosePetals) {
            const a = lp.a + u * lp.spin
            const rr = lp.r0 + (lp.r1 - lp.r0) * core.ease.outCubic(u)
            drawPixelPetal(p, Math.cos(a) * rr, Math.sin(a) * rr, a + u * 3, lp.sz, B[2], B[3], B[1], fade)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 8D. Bich Hai 3rd-Cast Climax: Rising Peach Blossom Tidal Crest (Billboard 128x96) ---
  const bichHaiBlossomCrestMod = {
    meta: {
      name: 'Giang Ho Bich Hai Rising Blossom Crest',
      desc: 'Surging upright jade sea-spray wave crest and swirling vortex of pink-rose pixel peach blossoms rising into the air.',
      size: [128, 96],
      origin: [64, 70],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: {
        water: ['#0a242c', '#124e58', '#1e858c', '#38c2ba', '#82eae0', '#cef9f4', '#effefc'],
        blossom: ['#7d1b42', '#d44276', '#ff8ab4', '#ffd0e4', '#fff0f6'],
        seed: 276,
      },
    },
    create(o) {
      const W = core.fit(o.water, 7)
      const B = core.fit(o.blossom, 5)
      const R = new core.Rng(o.seed)
      const petals = Array.from({ length: 16 }, (_, i) => {
        const ang = (i / 16) * core.TAU
        return {
          ang,
          rad0: R.range(10, 28),
          rad1: R.range(30, 56),
          y0: R.range(-8, 6),
          rise: R.range(24, 58),
          spin: (i % 2 === 0 ? 1 : -1) * R.range(2.2, 4.5),
          sz: R.range(2.6, 4.0),
          t0: R.range(0.0, 0.08),
        }
      })
      const spray = Array.from({ length: 18 }, (_, i) => {
        const a = -Math.PI * 0.92 + (i / 17) * Math.PI * 0.84 + R.range(-0.08, 0.08)
        const sp = R.range(62, 168)
        return {
          x: Math.cos(a) * R.range(6, 18), y: R.range(-6, 4),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - R.range(24, 52),
          r: i % 3 === 0 ? 2.4 : 1.5, life: R.range(0.28, 0.48), max: 0.44,
        }
      })
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const d of spray) {
            d.life -= dt
            d.vy += 240 * dt
            d.x += d.vx * dt
            d.y += d.vy * dt
          }
        },
        draw(p) {
          const u = core.clamp(t / 0.56)
          if (u >= 0.96) return
          const fade = u < 0.58 ? 1 : core.clamp(1 - (u - 0.58) / 0.38)

          // Twin curling jade ocean wave crests rising left & right from ground
          if (u < 0.80) {
            const wu = u / 0.80
            const waveH = 44 * Math.sin(Math.PI * Math.pow(wu, 0.58))
            const spreadX = 14 + 28 * core.ease.outCubic(wu)
            for (const side of [-1, 1]) {
              p.shade(-58, -62, 58, 12, (lx, ly, out) => {
                if (ly > 6 || side * lx < 2) return
                const dx = Math.abs(lx) - spreadX
                const env = Math.exp(-((dx / 17) ** 2))
                if (env < 0.14) return
                const crestY = -waveH * env + Math.sin(lx * 0.32 + wu * 4.2) * 2.2
                const dy = ly - crestY
                if (dy < 0 || dy > 14 * env) return
                const q = dy / Math.max(1, 14 * env)
                out.c = q < 0.24 ? W[6] : q < 0.48 ? W[4] : q < 0.76 ? W[3] : W[1]
                out.a = core.clamp(fade * env * (1 - q * 0.32))
              })
            }
          }

          // Rising ocean spray droplets
          for (const d of spray) {
            if (d.life <= 0.04) continue
            const k = core.clamp(d.life / d.max)
            p.shade(d.x - d.r - 1, d.y - d.r - 1, d.x + d.r + 1, d.y + d.r + 1, (lx, ly, out) => {
              const dist = Math.hypot(lx - d.x, ly - d.y)
              if (dist > d.r) return
              out.c = dist < d.r * 0.5 ? W[6] : W[4]
              out.a = k * fade
            })
          }

          // Swirling vortex of 16 vivid pink-rose pixel peach blossoms ascending into the air
          for (const pt of petals) {
            if (t < pt.t0) continue
            const pu = core.clamp((t - pt.t0) / 0.50)
            const curAng = pt.ang + pu * pt.spin
            const rad = pt.rad0 + (pt.rad1 - pt.rad0) * core.ease.outCubic(pu)
            const px = Math.cos(curAng) * rad
            const py = pt.y0 - pt.rise * core.ease.outCubic(pu) + Math.sin(curAng) * 5
            const pFade = pu < 0.65 ? 1 : 1 - (pu - 0.65) / 0.35
            drawPixelPetal(p, px, py, curAng, pt.sz, B[2], B[3], B[1], pFade)
          }
          // 2 hero blossom clusters floating near crest peak
          if (u >= 0.08 && u < 0.82) {
            const cf = u < 0.55 ? 1 : 1 - (u - 0.55) / 0.27
            drawBlossomCluster(p, -22 - u * 12, -26 - u * 16, u * 2.2, 5.5, B[3], B[2], B[1], B[4], cf)
            drawBlossomCluster(p, 24 + u * 12, -30 - u * 14, -u * 2.0, 5.2, B[3], B[2], B[1], B[4], cf)
          }
        },
      }
    },
  }

  return [
    { id: 'combat/gh-ngu-phong-slash', name: 'Giang Ho Ngu Phong Wind-Jade Slash', sheet: 'gh_ngu_phong_slash.webp', mod: nguPhongSlashMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0.04, binaryBayer: true, selOutInk: [12, 28, 30], group: 'a', opts: { actor: false, light: 0, seed: 201 } },
    { id: 'combat/gh-ngu-phong-impact', name: 'Giang Ho Ngu Phong Wind Impact', sheet: 'gh_ngu_phong_impact.webp', mod: nguPhongImpactMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 28, 30], group: 'a', opts: { actor: false, light: 0, seed: 202 } },
    { id: 'combat/gh-cuong-phong-flurry', name: 'Giang Ho Cuong Phong Whirling Saber Flurry', sheet: 'gh_cuong_phong_flurry.webp', mod: cuongPhongFlurryMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0.045, binaryBayer: true, selOutInk: [22, 16, 18], group: 'a', opts: { actor: false, light: 0, seed: 211 } },
    { id: 'combat/gh-cuong-phong-bleed', name: 'Giang Ho Cuong Phong Bleed Impact', sheet: 'gh_cuong_phong_bleed.webp', mod: cuongPhongBleedMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [24, 14, 16], group: 'a', opts: { actor: false, light: 0, seed: 212 } },
    { id: 'combat/gh-truy-hon-dart', name: 'Giang Ho Truy Hon Poison Dart', sheet: 'gh_truy_hon_dart.webp', mod: truyHonDartMod, frameCount: 8, cols: 4, fps: 16, loop: true, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 28, 16], group: 'a', opts: { actor: false, light: 0, seed: 221 } },
    { id: 'combat/gh-truy-hon-hit', name: 'Giang Ho Truy Hon Venom Burst', sheet: 'gh_truy_hon_hit.webp', mod: truyHonHitMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 28, 16], group: 'a', opts: { actor: false, light: 0, seed: 222 } },
    { id: 'combat/gh-man-thien-dart', name: 'Giang Ho Man Thien Plum-Petal Dart', sheet: 'gh_man_thien_dart.webp', mod: manThienDartMod, frameCount: 8, cols: 4, fps: 16, loop: true, startOffsetSec: 0, binaryBayer: true, selOutInk: [16, 30, 22], group: 'a', opts: { actor: false, light: 0, seed: 231 } },
    { id: 'combat/gh-man-thien-hit', name: 'Giang Ho Man Thien Blossom-Venom Burst', sheet: 'gh_man_thien_hit.webp', mod: manThienHitMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [16, 30, 22], group: 'a', opts: { actor: false, light: 0, seed: 232 } },
    { id: 'combat/gh-bao-vu-needle', name: 'Giang Ho Bao Vu Pear-Blossom Needle', sheet: 'gh_bao_vu_needle.webp', mod: baoVuNeedleMod, frameCount: 8, cols: 4, fps: 16, loop: true, startOffsetSec: 0, binaryBayer: true, selOutInk: [16, 28, 26], group: 'b', opts: { actor: false, light: 0, seed: 241 } },
    { id: 'combat/gh-bao-vu-hit', name: 'Giang Ho Bao Vu Needle Hit Spark', sheet: 'gh_bao_vu_hit.webp', mod: baoVuHitMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [16, 28, 26], group: 'b', opts: { actor: false, light: 0, seed: 242 } },
    { id: 'combat/gh-toai-mach-burst', name: 'Giang Ho Toai Mach Lotus-Venom Burst', sheet: 'gh_toai_mach_burst.webp', mod: toaiMachBurstMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [15, 28, 22], group: 'b', opts: { actor: false, light: 0, seed: 245 } },
    { id: 'combat/gh-toai-mach-spire', name: 'Giang Ho Toai Mach Vertical Eruption', sheet: 'gh_toai_mach_spire.webp', mod: toaiMachSpireMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [15, 28, 22], group: 'b', opts: { actor: false, light: 0, seed: 246 } },
    { id: 'combat/gh-huyen-am-wave', name: 'Giang Ho Huyen Am Guqin Sonic Wave', sheet: 'gh_huyen_am_wave.webp', mod: huyenAmWaveMod, frameCount: 8, cols: 4, fps: 16, loop: true, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 21, 40], group: 'b', opts: { actor: false, light: 0, seed: 251 } },
    { id: 'combat/gh-huyen-am-splash', name: 'Giang Ho Huyen Am 54px Icy-Yin Ripple', sheet: 'gh_huyen_am_splash.webp', mod: huyenAmSplashMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 21, 40], group: 'b', opts: { actor: false, light: 0, seed: 252 } },
    { id: 'combat/gh-huyen-am-hit', name: 'Giang Ho Huyen Am Frost Splash Burst', sheet: 'gh_huyen_am_hit.webp', mod: huyenAmHitMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [12, 21, 40], group: 'b', opts: { actor: false, light: 0, seed: 253 } },
    { id: 'combat/gh-that-luat-crescent', name: 'Giang Ho That Luat Crescent Blade-Wave', sheet: 'gh_that_luat_crescent.webp', mod: thatLuatCrescentMod, frameCount: 8, cols: 4, fps: 16, loop: true, startOffsetSec: 0, binaryBayer: true, selOutInk: [14, 24, 38], group: 'b', opts: { actor: false, light: 0, seed: 261 } },
    { id: 'combat/gh-that-luat-hit', name: 'Giang Ho That Luat Sonic-Shatter Burst', sheet: 'gh_that_luat_hit.webp', mod: thatLuatHitMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [14, 24, 38], group: 'b', opts: { actor: false, light: 0, seed: 262 } },
    { id: 'combat/gh-bich-hai-tide', name: 'Giang Ho Bich Hai Jade-Sea Tide', sheet: 'gh_bich_hai_tide.webp', mod: bichHaiTideMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [10, 36, 44], group: 'b', opts: { actor: false, light: 0, seed: 271 } },
    { id: 'combat/gh-bich-hai-echo', name: 'Giang Ho Bich Hai Echo Ripple', sheet: 'gh_bich_hai_echo.webp', mod: bichHaiEchoMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [10, 36, 44], group: 'b', opts: { actor: false, light: 0, seed: 272 } },
    { id: 'combat/gh-bich-hai-blossom-tide', name: 'Giang Ho Bich Hai 3rd-Cast Peach Blossom Tide', sheet: 'gh_bich_hai_blossom_tide.webp', mod: bichHaiBlossomTideMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [10, 36, 44], group: 'b', opts: { actor: false, light: 0, seed: 275 } },
    { id: 'combat/gh-bich-hai-blossom-crest', name: 'Giang Ho Bich Hai Rising Blossom Crest', sheet: 'gh_bich_hai_blossom_crest.webp', mod: bichHaiBlossomCrestMod, frameCount: 8, cols: 4, fps: 16, loop: false, startOffsetSec: 0, binaryBayer: true, selOutInk: [10, 36, 44], group: 'b', opts: { actor: false, light: 0, seed: 276 } },
  ]
}
