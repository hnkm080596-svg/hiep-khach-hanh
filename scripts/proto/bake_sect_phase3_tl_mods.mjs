// Hand-crafted pixelfx (MIT) HD-2D 16 FPS combat VFX modules for ALL 9 Thieu Lam [1] Auto skills
// plus HD-2D golden staff projectile-deflection flash (19 lossless WebP sheets).
// Pure ASCII, deterministic seeded RNG, zero disembodied cartoonish hands, crisp wooden-bronze staff arcs.

function drawControlledArc(p, core, meleeLib, sw, t, seed, toothAmp, inner) {
  const u = t - sw.t0
  if (u < 0) return
  const life = sw.sweep + sw.hold + sw.trail
  const pHead = core.clamp(u / sw.sweep)
  const head = inner ? Math.pow(pHead, 0.90) : 0.46 * pHead + 0.54 * pHead * pHead
  const tail = core.smooth(sw.sweep + sw.hold, life, u)
  const age = core.clamp(u / life)
  const U = sw.span * Math.max(0.44, head)
  const T = sw.span * tail
  const W = sw.W * (1 - tail * 0.50)
  if (tail < 1 && U - T > 0.02) {
    meleeLib.smear(p, sw, T, U, W, (uu, r, out) => {
      const v = (uu - T) / (U - T)
      let w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, inner ? 1.85 : 2.10)), 0.55)
      if (toothAmp > 0 && v < 0.46) {
        const tooth = 0.5 + 0.5 * core.noise(uu * 11.5 + seed * 0.7, seed)
        w *= 1 - toothAmp + toothAmp * tooth
      }
      if (w < 0.42) return
      const q = (sw.R - r) / w
      if (q < 0 || q > 1) return
      const n = sw.ramp.length - 1
      const idx = inner
        ? Math.round(q * n * 0.84 + age * 2.0 - v * 0.5)
        : q < 0.24 && age < 0.54
          ? 0
          : Math.round(q * n * 0.74 + age * 2.15 - v * 0.8 + 0.25)
      out.c = sw.ramp[n - core.clamp(idx, 0, n)]
      out.a = Math.min(1, v / 0.28) * (1 - tail * 0.14)
    })
  }
}

function drawJaggedRing(p, core, rOuter, rInner, u, ramp, seed, spikes, alpha) {
  if (alpha <= 0.06 || rOuter <= rInner) return
  const b = Math.ceil(rOuter + 5)
  p.shade(-b, -b, b, b, (x, y, out) => {
    const r = Math.hypot(x, y)
    const ang = Math.atan2(y, x)
    const jag = Math.sin(ang * spikes + seed) * 2.2 + Math.cos(ang * (spikes * 2 - 1) - u * 4.5) * 1.2
    const ro = rOuter + jag
    const ri = Math.max(0, rInner + jag * 0.52)
    if (r > ro || r < ri) return
    const q = (ro - r) / Math.max(1, ro - ri)
    const idx = q < 0.22 ? ramp.length - 1 : q < 0.50 ? ramp.length - 2 : q < 0.78 ? ramp.length - 3 : Math.max(1, ramp.length - 4)
    out.c = ramp[core.clamp(idx, 0, ramp.length - 1)]
    out.a = alpha * (1 - q * 0.30)
  })
}

function drawLotusPetal(p, cx, cy, ang, len, wid, colCore, colMid, colDeep, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(len + wid + 2)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = Math.abs(-dx * sn + dy * cs)
    if (u < -len * 0.15 || u > len) return
    const nu = (u + len * 0.15) / (len * 1.15)
    const hw = wid * Math.sin(Math.PI * Math.pow(nu, 0.75))
    if (v > hw) return
    out.c = v < hw * 0.42 && nu > 0.28 ? colCore : v < hw * 0.78 ? colMid : colDeep
    out.a = alpha
  })
}

function drawPixelStaffBar(p, x0, y0, x1, y1, halfThick, woodCols, capCols, alpha) {
  if (alpha <= 0.08) return
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.max(1, Math.hypot(dx, dy))
  const ux = dx / len
  const uy = dy / len
  const minX = Math.floor(Math.min(x0, x1) - halfThick - 2)
  const maxX = Math.ceil(Math.max(x0, x1) + halfThick + 2)
  const minY = Math.floor(Math.min(y0, y1) - halfThick - 2)
  const maxY = Math.ceil(Math.max(y0, y1) + halfThick + 2)
  p.shade(minX, minY, maxX, maxY, (lx, ly, out) => {
    const rx = lx - x0
    const ry = ly - y0
    const proj = rx * ux + ry * uy
    if (proj < -1 || proj > len + 1) return
    const perp = -rx * uy + ry * ux
    if (Math.abs(perp) > halfThick) return
    const endCap = proj < len * 0.16 || proj > len * 0.84
    const pal = endCap ? capCols : woodCols
    out.c = perp < -halfThick * 0.25 ? pal[2] : perp < halfThick * 0.45 ? pal[1] : pal[0]
    out.a = alpha
  })
}

function drawHorizontalCrescentWaveMod(core, cfg) {
  return {
    meta: {
      name: cfg.name,
      desc: cfg.desc,
      size: [cfg.w, cfg.h],
      origin: [Math.floor(cfg.w / 2), Math.floor(cfg.h / 2)],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: cfg.palette, accent: cfg.accent, seed: cfg.seed },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 4)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          const hw = Math.floor(cfg.w / 2) - 4
          const hh = Math.floor(cfg.h / 2) - 4
          // Convex blazing crescent wave leading toward +X with trailing fire tongues behind -X.
          p.shade(-hw, -hh, hw, hh, (x, y, out) => {
            const ny = y / Math.max(1, hh)
            if (Math.abs(ny) > 0.96) return
            const curveX = hw * 0.68 - ny * ny * (hw * 0.72)
            const leadThick = (6.8 + 1.8 * Math.sin(ph * core.TAU + ny * 3.0)) * (1 - ny * ny * 0.58)
            const tailLen = (22 + 6 * Math.sin(ny * 8.0 - ph * core.TAU * 2)) * (1 - ny * ny * 0.48)
            const distBehind = curveX - x
            if (distBehind < -1.5 || distBehind > leadThick + tailLen) return
            if (distBehind <= leadThick) {
              const q = Math.max(0, distBehind) / Math.max(1, leadThick)
              out.c = q < 0.28 ? C[6] : q < 0.58 ? C[5] : q < 0.82 ? C[4] : A[2]
              out.a = 0.98
              return
            }
            const tFrac = (distBehind - leadThick) / Math.max(1, tailLen)
            const streak = Math.sin(y * 0.65 + ph * core.TAU * 2 + x * 0.14)
            if (tFrac > 0.38 && streak < -0.15 + tFrac * 0.65) return
            out.c = tFrac < 0.35 ? A[3] : tFrac < 0.70 ? A[2] : A[1]
            out.a = core.clamp((1 - tFrac * 0.82) * 0.92)
          })
          // Cinder flecks streaming behind crescent horns
          for (let i = 0; i < 8; i += 1) {
            const mp = (ph + i / 8) % 1
            const sy = ((i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 4.5))
            const sx = hw * 0.45 - mp * (hw * 1.45)
            p.dot(sx, sy + Math.sin(mp * core.TAU + i) * 2.2, i % 2 === 0 ? C[6] : A[3], 1 - mp * 0.75)
            if (i % 3 === 0) p.dot(sx - 1, sy, A[2], (1 - mp) * 0.7)
          }
        },
      }
    },
  }
}

export function createThieuLamPhase3Specs(core, meleeLib, impactsLib) {
  const PAL_GOLD_IRON = ['#16110e', '#4c3416', '#8d6120', '#cc9632', '#f0c456', '#fae49c', '#fff6d8']
  const PAL_FIRE_GOLD = ['#180c0c', '#581a10', '#a63616', '#e0681e', '#f5a638', '#fce086', '#fff6d0']
  const PAL_CRIMSON_LOTUS = ['#1a0a0e', '#64121c', '#b42228', '#e64e28', '#f59c36', '#fce082', '#fff4cc']
  const PAL_WOOD_STAFF = ['#18100c', '#4f2d14', '#865022', '#c88836', '#efb852', '#fae094', '#fff5d4']

  // --- 1A. tl_phuc_ma_dao: Monastic Golden-Iron Saber Slash ---
  const saberPhucMaMod = {
    meta: {
      name: 'Thieu Lam Phuc Ma Dao Monastic Saber Arc',
      desc: 'Crisp golden-iron monastic saber arc slash with forge sparks.',
      size: [116, 80],
      origin: [34, 44],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, seed: 301 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[4], C[3]] })
      const mainSw = meleeLib.swing({
        cx: 16, cy: -4, R: 54, sy: 0.50, rot: -0.18,
        a0: -2.22, span: 3.05, dir: 1, W: 14.5, t0: 0, sweep: 0.135, hold: 0.045, trail: 0.28, ramp: C,
      })
      const rimSw = meleeLib.swing({
        cx: 14, cy: -2, R: 60, sy: 0.52, rot: -0.14,
        a0: -2.05, span: 2.85, dir: 1, W: 4.5, t0: 0.03, sweep: 0.14, hold: 0.04, trail: 0.26, ramp: C.slice(0, 6),
      })
      const tip = meleeLib.slashEnd(mainSw)
      let t = 0
      let hit = false
      return {
        update(dt) {
          t += dt
          if (!hit && t >= 0.12) {
            hit = true
            for (let i = 0; i < 12; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.55, 0.55)
              const sp = R.range(95, 210)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.20, 0.35))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          if (t >= 0.49) return
          drawControlledArc(p, core, meleeLib, rimSw, t, o.seed + 5, 0.30, true)
          drawControlledArc(p, core, meleeLib, mainSw, t, o.seed, 0.24, false)
          const g = t - 0.12
          if (g >= 0 && g < 0.20) core.sparkle(p, tip.x, tip.y, 9.5 * (1 - g / 0.20), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 1B. tl_phuc_ma_dao Hit Spark ---
  const saberPhucMaHitMod = {
    meta: {
      name: 'Thieu Lam Phuc Ma Dao Hit Spark',
      desc: 'Sharp golden-iron monastic saber impact cut and forge sparks.',
      size: [68, 64],
      origin: [34, 32],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, seed: 302 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 7, 0.2, { len: [10, 18], w: [1.4, 2.3], fwd: 0.5, back: 0.35, jag: 0.72, jit: 0.2 })
      const ps = new core.Particles({ rng: R, ground: () => 26, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 12; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(56, 138)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.26, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.44)
          if (u < 0.72) {
            const halfLen = 20 + 6 * core.ease.outCubic(Math.min(1, u / 0.3))
            const halfW = Math.max(0.9, 3.0 * (1 - u * 0.72))
            const cs = Math.cos(-0.42)
            const sn = Math.sin(-0.42)
            p.shade(-26, -22, 26, 22, (lx, ly, out) => {
              const s = lx * cs + ly * sn
              const d = Math.abs(-lx * sn + ly * cs)
              if (Math.abs(s) > halfLen) return
              const w = halfW * (1 - Math.abs(s) / halfLen)
              if (d > w) return
              out.c = u < 0.25 && d < w * 0.5 ? C[6] : d < w * 0.55 ? C[5] : C[3]
              out.a = u < 0.44 ? 1 : 1 - (u - 0.44) / 0.28
            })
          }
          if (u < 0.38) impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.45, 1 - u * 1.4, [C[1], C[3], C[5], C[6]], 1, 2.0)
          ps.draw(p)
        },
      }
    },
  }

  // --- 2A. tl_thien_truc_tuyet_dao: Golden-Ember Saber Arc ---
  const thienTrucArcMod = {
    meta: {
      name: 'Thieu Lam Thien Truc Tuyet Dao Ember Arc',
      desc: 'Twin-sweeping golden-ember saber arc with fire cinders launching crescent wave.',
      size: [120, 84],
      origin: [34, 46],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, seed: 311 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[4], C[3]] })
      const sw1 = meleeLib.swing({
        cx: 18, cy: -4, R: 56, sy: 0.56, rot: 0.16,
        a0: -2.20, span: 3.10, dir: 1, W: 15.5, t0: 0, sweep: 0.135, hold: 0.045, trail: 0.28, ramp: C,
      })
      const sw2 = meleeLib.swing({
        cx: 20, cy: -1, R: 44, sy: 0.48, rot: -0.22,
        a0: 0.85, span: 2.50, dir: -1, W: 8.5, t0: 0.06, sweep: 0.13, hold: 0.04, trail: 0.24, ramp: C.slice(0, 6),
      })
      const tip = meleeLib.slashEnd(sw1)
      let t = 0
      let hit = false
      return {
        update(dt) {
          t += dt
          if (!hit && t >= 0.11) {
            hit = true
            for (let i = 0; i < 16; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.65, 0.65)
              const sp = R.range(85, 220)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.24, 0.38))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          drawControlledArc(p, core, meleeLib, sw2, t, o.seed + 3, 0.34, true)
          drawControlledArc(p, core, meleeLib, sw1, t, o.seed, 0.30, false)
          const g = t - 0.11
          if (g >= 0 && g < 0.22) core.sparkle(p, tip.x, tip.y, 10.5 * (1 - g / 0.22), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 2B. Horizontal Pixel Golden-Ember Crescent Blade Wave Projectile ---
  const saberWaveProjMod = drawHorizontalCrescentWaveMod(core, {
    name: 'Thieu Lam Saber Crescent Blade Wave',
    desc: 'Looping horizontal golden-ember crescent saber wave projectile.',
    w: 84,
    h: 52,
    palette: PAL_FIRE_GOLD,
    accent: ['#4e180c', '#b43c14', '#ee8826', '#fce082'],
    seed: 312,
  })

  // --- 2C. Saber Wave Hit Burst ---
  const saberWaveHitMod = {
    meta: {
      name: 'Thieu Lam Saber Wave Fire Impact',
      desc: 'Golden fire burst with jagged flame ring and flying cinders.',
      size: [76, 72],
      origin: [38, 36],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, seed: 313 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 9, 0.1, { len: [12, 22], w: [1.6, 2.8], fwd: 0.4, back: 0.4, jag: 0.76, jit: 0.22 })
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 16; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(60, 150)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.46)
          if (u < 0.44) impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.65, 1 - u * 1.25, [C[1], C[2], C[4], C[6]], 1, 2.2)
          drawJaggedRing(p, core, 10 + 22 * core.ease.outCubic(u), Math.max(3, 5 + 16 * core.ease.outCubic(u)), u, C, o.seed, 9, Math.max(0.25, 1 - u * 0.82))
          ps.draw(p)
        },
      }
    },
  }

  // --- 3A. tl_tam_gioi_quy_thien: Blazing Buddhist Crimson-Gold Cleave ---
  const tamGioiCleaveMod = {
    meta: {
      name: 'Thieu Lam Tam Gioi Crimson-Gold Cleave',
      desc: 'Massive blazing Buddhist crimson-gold heavy saber cleave with lotus cinders.',
      size: [128, 92],
      origin: [36, 48],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: PAL_CRIMSON_LOTUS, seed: 321 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
      const swMain = meleeLib.swing({
        cx: 20, cy: -4, R: 60, sy: 0.62, rot: -0.14,
        a0: -2.30, span: 3.35, dir: 1, W: 18.5, t0: 0, sweep: 0.14, hold: 0.05, trail: 0.29, ramp: C,
      })
      const swOuter = meleeLib.swing({
        cx: 18, cy: -2, R: 66, sy: 0.64, rot: -0.10,
        a0: -2.12, span: 3.15, dir: 1, W: 6.0, t0: 0.03, sweep: 0.15, hold: 0.04, trail: 0.27, ramp: C.slice(0, 6),
      })
      const tip = meleeLib.slashEnd(swMain)
      const petals = Array.from({ length: 6 }, (_, i) => ({
        x: -4 + i * 11, y: R.range(-20, 16), vx: R.range(42, 110), vy: R.range(-48, -14),
        a: R.range(0, core.TAU), va: R.range(-7, 7), t0: 0.04 + i * 0.025, life: R.range(0.36, 0.50), max: 0.45,
      }))
      let t = 0
      let hit = false
      return {
        update(dt) {
          t += dt
          if (!hit && t >= 0.12) {
            hit = true
            for (let i = 0; i < 16; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.68, 0.68)
              const sp = R.range(95, 225)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.24, 0.40))
            }
          }
          for (const pt of petals) {
            if (t < pt.t0) continue
            pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.a += pt.va * dt
          }
          ps.update(dt)
        },
        draw(p) {
          drawControlledArc(p, core, meleeLib, swOuter, t, o.seed + 4, 0.36, true)
          drawControlledArc(p, core, meleeLib, swMain, t, o.seed, 0.32, false)
          const g = t - 0.115
          if (g >= 0 && g < 0.22) core.sparkle(p, tip.x, tip.y, 12 * (1 - g / 0.22), C[6], C[4], 0.5)
          for (const pt of petals) {
            if (t < pt.t0 || pt.life <= 0.05) continue
            drawLotusPetal(p, pt.x, pt.y, pt.a, 4.6, 2.2, C[6], C[4], C[2], core.clamp(pt.life / pt.max))
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 3B. tl_tam_gioi_quy_thien Blazing Crimson-Gold Crescent Wave Projectile ---
  const tamGioiWaveProjMod = drawHorizontalCrescentWaveMod(core, {
    name: 'Thieu Lam Tam Gioi Crimson-Gold Crescent Wave',
    desc: 'Blazing Buddhist crimson-gold lotus-flame crescent blade wave projectile.',
    w: 88,
    h: 56,
    palette: PAL_CRIMSON_LOTUS,
    accent: ['#5a0c18', '#b81e24', '#f26a26', '#fce082'],
    seed: 322,
  })

  // --- 3C. tl_tam_gioi_detonate Ground Ring: Tinh Viem Flaming Golden Lotus Mandala ---
  const tamGioiDetonateRingMod = {
    meta: {
      name: 'Thieu Lam Tinh Viem Lotus Mandala Ring',
      desc: 'Terrain-conforming blazing crimson-gold 8-petal Buddhist lotus mandala detonation ring.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.56,
      loop: false,
      fps: 16,
      options: { palette: PAL_CRIMSON_LOTUS, seed: 323 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const segs = Array.from({ length: 8 }, (_, i) => ({
        a: (i / 8) * core.TAU, gap: 0.62, dr: 0.14, w: 1.15,
      }))
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.54)
          const half = 66
          const rOuter = half * (0.34 + 0.64 * core.ease.outCubic(u))
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.55) / 0.48)
          drawJaggedRing(p, core, rOuter, Math.max(8, rOuter - 10 * (1 - u * 0.45)), u, C, o.seed, 12, alpha)
          // 8 blooming crimson-gold lotus petals radiating from mandala center
          const petalR = rOuter * 0.46
          const petalLen = Math.max(10, rOuter * 0.42)
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + u * 0.35
            drawLotusPetal(p, Math.cos(ang) * petalR, Math.sin(ang) * petalR, ang, petalLen, petalLen * 0.42, C[6], C[4], C[2], alpha)
          }
          // Inner Buddhist vajra-rune ring
          impactsLib.brokenRing(p, 0, 0, Math.max(8, rOuter * 0.42), Math.max(1.5, 3.2 * (1 - u * 0.4)), segs, 0.2 + u * 0.6, C[6], C[3], alpha, 0.96, half)
          // Radiant golden center star
          if (u < 0.62) core.sparkle(p, 0, 0, 16 * (1 - u / 0.62), C[6], C[4], 0.5)
        },
      }
    },
  }

  // --- 3D. tl_tam_gioi_detonate Upright Pillar: Rising Lotus Embers ---
  const tamGioiDetonateBurstMod = {
    meta: {
      name: 'Thieu Lam Tinh Viem Rising Lotus Flame Burst',
      desc: 'Upright erupting golden-crimson Buddhist lotus flame pillar and ascending embers.',
      size: [104, 104],
      origin: [52, 74],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: { palette: PAL_CRIMSON_LOTUS, seed: 324 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const embers = Array.from({ length: 18 }, (_, i) => ({
        x: R.range(-26, 26), y: R.range(-8, 12), vx: R.range(-26, 26), vy: R.range(-128, -58),
        sz: i % 3 === 0 ? 3 : 2, life: R.range(0.36, 0.54), max: 0.50,
      }))
      let t = 0
      return {
        update(dt) {
          t += dt
          for (const e of embers) { e.life -= dt; e.x += e.vx * dt; e.y += e.vy * dt }
        },
        draw(p) {
          const u = core.clamp(t / 0.52)
          const h = 58 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.72) + 12
          const baseW = 24 * (1 - u * 0.35)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.52) / 0.50)
          // Sculpted 3-tongue upright lotus flame crest
          p.shade(-42, -68, 42, 18, (x, y, out) => {
            if (y > 14 || y < -h) return
            const ny = (14 - y) / Math.max(1, h + 14)
            const sway = Math.sin(ny * 7.5 - u * 10) * 3.5 * ny
            const hw = baseW * Math.pow(Math.max(0, 1 - ny), 0.75) * (0.85 + 0.25 * Math.sin(ny * 12 + u * 8))
            const dx = Math.abs(x - sway)
            if (dx > hw) return
            const q = dx / Math.max(1, hw)
            out.c = q < 0.30 && ny < 0.65 ? C[6] : q < 0.58 ? C[5] : q < 0.82 ? C[3] : C[2]
            out.a = alpha
          })
          // Flanking angled lotus flame petals at base
          for (const side of [-1, 1]) {
            drawLotusPetal(p, side * (12 + u * 10), 2 - u * 8, -Math.PI * 0.5 + side * 0.55, 22 * (1 - u * 0.3), 8.5, C[6], C[4], C[2], alpha)
          }
          for (const e of embers) {
            if (e.life <= 0.04) continue
            const k = core.clamp(e.life / e.max)
            p.dot(e.x, e.y, k > 0.5 ? C[6] : C[4], k)
            if (e.sz >= 3) p.dot(e.x, e.y + 1, C[3], k * 0.85)
          }
        },
      }
    },
  }

  // --- 4A. la_han_phuc_ho_quyen: Fierce Golden Tiger-Aura Shockwave Punch Impact (ZERO hands!) ---
  const fistPhucHoMod = {
    meta: {
      name: 'Thieu Lam La Han Phuc Ho Tiger Shockwave',
      desc: 'Fierce golden tiger-aura shockwave punch burst with curved sweeping tiger-claw qi arcs and forge sparks (no hands).',
      size: [116, 88],
      origin: [32, 44],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, accent: ['#5a1a10', '#d6581c', '#ffaa38', '#fff4c4'], seed: 331 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 4)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 32, sparks: [C[6], C[5], A[2], C[3]] })
      for (let i = 0; i < 18; i += 1) {
        const a = R.range(-0.85, 0.85)
        const sp = R.range(90, 215)
        ps.spawn(core.P.SPARK, 14, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.44))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.44)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.50) / 0.52)
          // Bold compressed golden qi shockwave dome surging forward from the strike
          for (let ringIdx = 0; ringIdx < 2; ringIdx += 1) {
            const ru = core.clamp((u - ringIdx * 0.10) / 0.78)
            if (ru <= 0 || ru >= 1) continue
            const cx = 12 + ru * 34 + ringIdx * 8
            const rx = 10 + ru * 13
            const ry = 18 + ru * 18
            p.shade(cx - rx - 3, -ry - 3, Math.min(78, cx + rx + 3), ry + 3, (lx, ly, out) => {
              const q = Math.hypot((lx - cx) / Math.max(1, rx), ly / Math.max(1, ry))
              if (q > 1.02 || q < 0.54) return
              if (lx < cx - rx * 0.25) return
              out.c = q > 0.84 ? C[6] : q > 0.70 ? C[5] : ringIdx === 0 ? A[2] : C[3]
              out.a = alpha * (1 - ru * 0.45)
            })
          }
          // 3 bold curved sweeping tiger-claw qi arcs fanning diagonally across the shockfront (pure martial qi, zero hands!)
          const clawDefs = [
            { y0: -14, curve: -13, thick: 4.4 },
            { y0: 0, curve: -6, thick: 5.4 },
            { y0: 14, curve: 11, thick: 4.4 },
          ]
          for (const cd of clawDefs) {
            const clawLen = 34 + 34 * core.ease.outCubic(Math.min(1, u / 0.48))
            const startX = -10 + u * 20
            const endX = Math.min(76, startX + clawLen)
            const baseT = Math.max(1.4, cd.thick * (1 - u * 0.48))
            p.shade(startX - 2, -36, endX + 2, 36, (lx, ly, out) => {
              if (lx < startX || lx > endX) return
              const f = (lx - startX) / Math.max(1, endX - startX)
              const cy = cd.y0 + cd.curve * (f * f * 0.85) - Math.sin(f * Math.PI) * 3.5
              const hw = baseT * Math.sin(Math.PI * Math.pow(f, 0.72))
              const d = Math.abs(ly - cy)
              if (d > hw) return
              out.c = d < hw * 0.36 ? C[6] : f > 0.50 ? C[5] : A[2]
              out.a = alpha
            })
          }
          if (u < 0.42) core.sparkle(p, 26 + u * 24, 0, 14 * (1 - u / 0.42), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 4B. la_han_phuc_ho_quyen Stage 3: Heavy Shoulder-Ram Triple Golden Shockwave ---
  const fistPhucHoShoulderMod = {
    meta: {
      name: 'Thieu Lam La Han Shoulder Triple Shockwave',
      desc: 'Heavy monastic golden shoulder-ram blasting 3 concentric vajra compression shockwaves.',
      size: [112, 88],
      origin: [30, 44],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, accent: ['#5a1a10', '#d6581c', '#ffaa38', '#fff4c4'], seed: 332 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.accent, 4)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], A[2], C[3]] })
      for (let i = 0; i < 18; i += 1) {
        const a = R.range(-0.75, 0.75)
        const sp = R.range(90, 220)
        ps.spawn(core.P.SPARK, 10, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.25, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.52) / 0.50)
          // Fierce forward vajra blast rays behind the 3 compression shockwaves
          const rayLen = 28 + 44 * core.ease.outCubic(Math.min(1, u / 0.45))
          for (const ang of [-0.36, -0.14, 0.14, 0.36]) {
            const x1 = 4 + Math.cos(ang) * rayLen
            const y1 = Math.sin(ang) * rayLen
            p.line(2, 0, x1, y1, u < 0.35 ? C[6] : C[4], alpha * 0.85)
          }
          for (let i = 0; i < 3; i += 1) {
            const ru = core.clamp((u - i * 0.08) / 0.78)
            if (ru <= 0 || ru >= 1) continue
            const cx = 10 + ru * 42 + i * 6
            const rx = 10 + ru * 11
            const ry = 18 + ru * 20
            p.shade(cx - rx - 2, -ry - 2, cx + rx + 2, ry + 2, (lx, ly, out) => {
              const q = Math.hypot((lx - cx) / Math.max(1, rx), ly / Math.max(1, ry))
              if (q > 1.0 || q < 0.52) return
              if (lx < cx - rx * 0.25) return
              out.c = q > 0.84 ? C[6] : q > 0.68 ? C[5] : i === 0 ? A[2] : C[3]
              out.a = alpha * (1 - ru * 0.42)
            })
          }
          if (u < 0.48) {
            core.sparkle(p, 20 + u * 30, 0, 15 * (1 - u / 0.48), C[6], C[4], 0.5)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 5A. dai_luc_kim_cang_chuong: Directional Golden Vajra Palm Shockwave Cone (ZERO hands!) ---
  const daiLucPalmConeMod = {
    meta: {
      name: 'Thieu Lam Dai Luc Kim Cang Vajra Shock Cone',
      desc: 'Directional golden vajra palm shockwave cone with concentric Buddhist rune compression arcs.',
      size: [124, 84],
      origin: [24, 42],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, seed: 341 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 16; i += 1) {
        const a = R.range(-0.62, 0.62)
        const sp = R.range(100, 235)
        ps.spawn(core.P.SPARK, 12, R.range(-8, 8), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const reach = 28 + 56 * core.ease.outCubic(Math.min(1, u / 0.58))
          // Curved convex golden vajra shockwave crest (rounded parabolic front, zero flat vertical wall!)
          for (let wave = 0; wave < 3; wave += 1) {
            const frac = 1.0 - wave * 0.25
            const xTip = Math.min(88, reach * frac)
            const hSpan = 14 + (xTip / 88) * 24
            const thick = (wave === 0 ? 11.5 : 7.5) * (1 - u * 0.28)
            p.shade(-6, -38, 94, 38, (x, y, out) => {
              const ny = y / Math.max(1, hSpan)
              if (Math.abs(ny) > 0.98) return
              const frontX = xTip - ny * ny * (18 + wave * 4)
              const dist = frontX - x
              if (dist < 0 || dist > thick) return
              const taper = 1 - ny * ny * 0.55
              if (dist > thick * taper) return
              const q = dist / Math.max(1, thick * taper)
              out.c = wave === 0 ? (q < 0.30 ? C[6] : q < 0.66 ? C[5] : C[4]) : (q < 0.45 ? C[4] : C[3])
              out.a = alpha * (wave === 0 ? 1.0 : 0.85)
            })
          }
          // Forward golden qi gust needles piercing through the nested shock arcs
          for (const ang of [-0.42, -0.20, 0, 0.20, 0.42]) {
            const r0 = 8 + u * 16
            const r1 = Math.min(82, reach * 0.90)
            p.line(Math.cos(ang) * r0, Math.sin(ang) * r0, Math.cos(ang) * r1, Math.sin(ang) * r1, ang === 0 ? C[6] : C[4], alpha * 0.82)
          }
          if (u < 0.45) core.sparkle(p, Math.min(82, reach - 4), 0, 12 * (1 - u / 0.45), C[6], C[5], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 5B. dai_luc_kim_cang_chuong Target Vajra Seal Imprint ---
  const daiLucSealMod = {
    meta: {
      name: 'Thieu Lam Dai Luc Vajra Seal Imprint',
      desc: 'Crisp octagonal golden Buddhist vajra seal imprint flashing at impact.',
      size: [88, 88],
      origin: [44, 44],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, seed: 342 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const r = 14 + 22 * core.ease.outCubic(Math.min(1, u / 0.55))
          drawJaggedRing(p, core, r, Math.max(5, r - 5.5), u, C, o.seed, 8, alpha)
          // 8-spoke vajra lotus cross inside seal
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + u * 0.45
            drawLotusPetal(p, Math.cos(ang) * (r * 0.42), Math.sin(ang) * (r * 0.42), ang, r * 0.42, r * 0.16, C[6], C[4], C[2], alpha)
          }
          if (u < 0.55) core.sparkle(p, 0, 0, 12 * (1 - u / 0.55), C[6], C[5], 0.5)
        },
      }
    },
  }

  // --- 6A. thieu_lam_ban_nhuoc_chuong Casts 1-2: Fiery Vajra Palm Shockwave ---
  const banNhuocPalmWaveMod = {
    meta: {
      name: 'Thieu Lam Ban Nhuoc Fiery Vajra Shockwave',
      desc: 'Fiery golden-vermilion vajra palm shockwave with blazing lotus-rune rings (zero hands).',
      size: [124, 88],
      origin: [26, 44],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, seed: 351 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 18; i += 1) {
        const a = R.range(-0.68, 0.68)
        const sp = R.range(95, 235)
        ps.spawn(core.P.SPARK, 14, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const reach = 30 + 54 * core.ease.outCubic(Math.min(1, u / 0.56))
          // Fiery parabolic crescent shockwave fronts (organic curved fire-lotus crest, zero straight cutoff!)
          for (let wave = 0; wave < 2; wave += 1) {
            const xTip = Math.min(86, reach * (wave === 0 ? 1.0 : 0.66))
            const hSpan = 16 + (xTip / 86) * 24
            const thick = (wave === 0 ? 15.0 : 9.5) * (1 - u * 0.25)
            p.shade(-6, -40, 92, 40, (x, y, out) => {
              const ny = y / Math.max(1, hSpan)
              if (Math.abs(ny) > 0.98) return
              const flicker = Math.sin(y * 0.55 - u * 16 + wave * 2) * 2.2
              const frontX = xTip - ny * ny * 22 + flicker * (1 - ny * ny)
              const dist = frontX - x
              const localT = thick * (1 - ny * ny * 0.52)
              if (dist < 0 || dist > localT) return
              const q = dist / Math.max(1, localT)
              out.c = wave === 0
                ? (q < 0.25 ? C[6] : q < 0.55 ? C[5] : q < 0.82 ? C[3] : C[2])
                : (q < 0.40 ? C[4] : C[2])
              out.a = alpha
            })
          }
          // Expanding golden lotus seal emblem riding inside the fiery shockfront
          const sealX = Math.min(70, reach * 0.72)
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * core.TAU + u * 1.4
            drawLotusPetal(p, sealX + Math.cos(ang) * 7, Math.sin(ang) * 11, ang, 8.5, 3.2, C[6], C[5], C[3], alpha)
          }
          if (u < 0.42) core.sparkle(p, sealX, 0, 12 * (1 - u / 0.42), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 6B. tl_ban_nhuoc_3rd_sky_palm: Monumental Descending Golden Sky Buddha Palm Sacred Seal ---
  const skyBuddhaPalmDropMod = {
    meta: {
      name: 'Thieu Lam Sky Buddha Palm Descending Sacred Seal',
      desc: 'Monumental HD-2D descending golden Sky Buddha Palm sacred Dharma seal with halo & heaven beams.',
      size: [128, 144],
      origin: [64, 118],
      duration: 0.62,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, gold: ['#1a1008', '#683c10', '#b8741c', '#ebb038', '#fce07a', '#fff6d0'], seed: 352 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.gold, 6)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 22, sparks: [G[5], G[4], C[4], C[3]] })
      let t = 0
      let landed = false
      return {
        update(dt) {
          t += dt
          if (!landed && t >= 0.24) {
            landed = true
            for (let i = 0; i < 22; i += 1) {
              const a = R.range(-Math.PI, 0)
              const sp = R.range(70, 210)
              ps.spawn(core.P.SPARK, R.range(-18, 18), 4, Math.cos(a) * sp, Math.sin(a) * sp - 24, R.range(0.24, 0.42))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.62)
          const descentT = core.clamp(u / 0.42)
          const easeDrop = descentT * descentT * descentT
          const cy = -72 + 54 * easeDrop // plunges cleanly from heaven (-72) down to impact (-18)
          const alpha = Math.max(0.32, 1 - Math.max(0, u - 0.62) / 0.42)

          // Tapered golden heaven descent wake ABOVE the descending seal (tapers cleanly to a point well inside top edge!)
          if (u < 0.58) {
            const trailAlpha = alpha * (1 - u / 0.58) * 0.85
            const wakeTop = Math.max(-108, cy - 58)
            const wakeBot = cy - 16
            const wakeSpan = Math.max(10, wakeBot - wakeTop)
            p.shade(-30, wakeTop - 2, 30, wakeBot + 2, (x, y, out) => {
              if (y > wakeBot || y < wakeTop) return
              const vy = (y - wakeTop) / wakeSpan
              const localW = (18 + 6 * (1 - descentT)) * Math.pow(vy, 0.82)
              const ax = Math.abs(x)
              if (ax > localW) return
              const q = ax / Math.max(1, localW)
              if (q > 0.45 && Math.sin(x * 0.75 + u * 10) < 0.10) return
              out.c = q < 0.30 ? G[5] : q < 0.65 ? G[4] : C[3]
              out.a = trailAlpha * vy
            })
          }

          // Radiant 8-petal Buddhist Dharma mandala halo framing behind the descending golden palm seal
          const haloR = 36 + (u >= 0.40 ? (u - 0.40) * 18 : 0)
          p.shade(-58, cy - 58, 58, cy + 58, (x, y, out) => {
            const d = Math.hypot(x, y - cy)
            if (d > haloR + 3.2 || d < haloR - 3.6) return
            const ang = Math.atan2(y - cy, x)
            const notch = Math.sin(ang * 12 + u * 5)
            out.c = notch > 0.1 ? G[5] : C[4]
            out.a = alpha
          })

          // Monumental Sacred Golden Sky Buddha Palm Relief Seal (bold, unmistakable silhouette!)
          const sc = 1.06 + 0.18 * easeDrop
          const drawSacredPad = (ox, oy, rx, ry) => {
            const bx = Math.ceil(rx * sc + 3)
            const by = Math.ceil(ry * sc + 3)
            const pcx = ox * sc
            const pcy = cy + oy * sc
            p.shade(pcx - bx, pcy - by, pcx + bx, pcy + by, (lx, ly, out) => {
              const q = Math.hypot((lx - pcx) / (rx * sc), (ly - pcy) / (ry * sc))
              if (q > 1.0) return
              out.c = q < 0.40 ? G[5] : q < 0.76 ? G[4] : q < 0.92 ? C[3] : G[1]
              out.a = alpha
            })
          }
          drawSacredPad(0, 8, 15.5, 13.5)
          drawSacredPad(-16.5, 2, 4.4, 8.8)
          drawSacredPad(-11.0, -14.5, 3.8, 11.0)
          drawSacredPad(-3.8, -19.0, 3.9, 12.8)
          drawSacredPad(4.0, -18.2, 3.8, 12.2)
          drawSacredPad(11.6, -13.0, 3.7, 10.2)
          // Radiant Dharma lotus jewel carved in the center of the golden palm seal
          for (let i = 0; i < 4; i += 1) {
            const a = i * Math.PI * 0.5
            drawLotusPetal(p, 0, cy + 8 * sc, a, 8.2 * sc, 3.8 * sc, G[5], C[3], C[1], alpha)
          }

          // Impact horizontal shock flash on touchdown (u >= 0.36)
          if (u >= 0.36) {
            const iu = core.clamp((u - 0.36) / 0.58)
            const sw = 20 + 42 * core.ease.outCubic(iu)
            const sh = Math.max(3.0, 12 * (1 - iu * 0.58))
            p.shade(-60, -8, 60, 22, (x, y, out) => {
              const q = Math.hypot(x / sw, (y - 6) / sh)
              if (q > 1.0 || q < 0.42) return
              out.c = q > 0.76 ? G[5] : C[4]
              out.a = Math.max(0.30, 1 - iu * 0.72)
            })
            if (iu < 0.45) core.sparkle(p, 0, 6, 16 * (1 - iu / 0.45), G[5], C[4], 0.5)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 6C. tl_ban_nhuoc_3rd_sky_palm Ground Crater: Buddhist Mandala Crater + Shockwave ---
  const skyBuddhaCraterMod = {
    meta: {
      name: 'Thieu Lam Sky Buddha Palm Mandala Crater',
      desc: 'Terrain-conforming golden Buddhist mandala crater with cracked golden fissures and shockwave ring.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.62,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, earth: ['#1a120a', '#523816', '#946824', '#d8a436', '#fce082'], seed: 353 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const E = core.fit(o.earth, 5)
      const R = new core.Rng(o.seed)
      const cracks = Array.from({ length: 12 }, (_, i) => ({
        a: (i / 12) * core.TAU + R.range(-0.14, 0.14), r0: 12, r1: R.range(46, 64), wob: R.range(-0.18, 0.18),
      }))
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.62)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.58) / 0.45)
          const rRing = u < 0.34 ? 14 + u * 50 : 28 + 38 * core.ease.outCubic((u - 0.34) / 0.66)
          drawJaggedRing(p, core, rRing, Math.max(6, rRing - 9.5), u, C, o.seed, 16, alpha)
          // 8-petal golden Dharma mandala inscribed inside crater
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU
            drawLotusPetal(p, Math.cos(ang) * 20, Math.sin(ang) * 20, ang, 22, 8.5, C[6], E[3], E[1], alpha)
          }
          // Radial crater fissure lines bursting outward on touchdown
          if (u >= 0.25) {
            const cu = core.clamp((u - 0.25) / 0.35)
            for (const cr of cracks) {
              const rEnd = cr.r0 + (cr.r1 - cr.r0) * cu
              const rMid = (cr.r0 + rEnd) * 0.5
              const mx = Math.cos(cr.a + cr.wob) * rMid
              const my = Math.sin(cr.a + cr.wob) * rMid
              p.line(Math.cos(cr.a) * cr.r0, Math.sin(cr.a) * cr.r0, mx, my, E[4], alpha)
              p.line(mx, my, Math.cos(cr.a) * rEnd, Math.sin(cr.a) * rEnd, C[3], alpha * 0.9)
            }
          }
          if (u >= 0.30 && u < 0.65) core.sparkle(p, 0, 0, 15 * (1 - (u - 0.30) / 0.35), C[6], C[5], 0.5)
        },
      }
    },
  }

  // --- 7A. vi_da_tao_duong: Wooden-Bronze Pixel Staff Sweep Arc + Dust Burst ---
  const staffViDaMod = {
    meta: {
      name: 'Thieu Lam Vi Da Tao Duong Staff Sweep',
      desc: 'Crisp wooden-bronze pixel staff silhouette sweep arc with golden wind smear and ground dust burst.',
      size: [120, 84],
      origin: [32, 46],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_WOOD_STAFF, seed: 361 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[4], C[2]] })
      const swMain = meleeLib.swing({
        cx: 14, cy: -2, R: 56, sy: 0.44, rot: -0.08,
        a0: -2.15, span: 3.10, dir: 1, W: 13.0, t0: 0, sweep: 0.14, hold: 0.05, trail: 0.27, ramp: C,
      })
      const dustPuffs = Array.from({ length: 8 }, (_, i) => ({
        x: 6 + i * 9, y: 12 + R.range(-4, 8), vx: R.range(24, 72), vy: R.range(-24, -4),
        r: R.range(3.0, 5.2), t0: 0.06 + i * 0.02, life: 0.42, max: 0.42,
      }))
      const tip = meleeLib.slashEnd(swMain)
      let t = 0
      let hit = false
      return {
        update(dt) {
          t += dt
          if (!hit && t >= 0.12) {
            hit = true
            for (let i = 0; i < 10; i += 1) {
              const ang = Math.atan2(tip.dy, tip.dx) + R.range(-0.55, 0.55)
              const sp = R.range(75, 175)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(ang) * sp, Math.sin(ang) * sp, R.range(0.20, 0.34))
            }
          }
          for (const d of dustPuffs) {
            if (t < d.t0) continue
            d.life -= dt; d.x += d.vx * dt; d.y += d.vy * dt
          }
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.48)
          drawControlledArc(p, core, meleeLib, swMain, t, o.seed, 0.26, false)
          // Clear solid mahogany-wood + golden-iron capped pixel staff sweeping along the arc!
          if (u < 0.74) {
            const ang = -1.95 + Math.min(1, u / 0.42) * 2.75
            const sLen = 54
            const x0 = 6 - Math.cos(ang) * 14
            const y0 = -2 - Math.sin(ang) * 14 * 0.48
            const x1 = 6 + Math.cos(ang) * sLen
            const y1 = -2 + Math.sin(ang) * sLen * 0.48
            drawPixelStaffBar(p, x0, y0, x1, y1, 2.6, [C[1], C[2], C[3]], [C[3], C[5], C[6]], u < 0.52 ? 1.0 : 1 - (u - 0.52) / 0.22)
          }
          // Swept amber dust puffs
          for (const d of dustPuffs) {
            if (t < d.t0 || d.life <= 0.04) continue
            const k = core.clamp(d.life / d.max)
            p.shade(d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r, (lx, ly, out) => {
              if (Math.hypot(lx - d.x, ly - d.y) > d.r) return
              out.c = ly < d.y ? C[4] : C[2]
              out.a = k * 0.88
            })
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 7B. vi_da_tao_duong Staff Impact ---
  const staffViDaHitMod = {
    meta: {
      name: 'Thieu Lam Vi Da Staff Hit Impact',
      desc: 'Crisp wooden-gold staff strike shock ring and amber dust sparks.',
      size: [72, 68],
      origin: [36, 34],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_WOOD_STAFF, seed: 362 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 7, 0.15, { len: [10, 18], w: [1.5, 2.5], fwd: 0.45, back: 0.4, jag: 0.72, jit: 0.2 })
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 12; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(52, 130)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.44))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.44)
          if (u < 0.42) impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.5, 1 - u * 1.2, [C[1], C[2], C[4], C[6]], 1, 2.0)
          drawJaggedRing(p, core, 8 + 19 * core.ease.outCubic(u), Math.max(3, 4 + 13 * core.ease.outCubic(u)), u, C, o.seed, 8, Math.max(0.28, 1 - u * 0.80))
          ps.draw(p)
        },
      }
    },
  }

  // --- 8A. phong_ma_toan_truong: 360-deg Spinning Golden-Wind Pixel Staff Cyclone (Ground) ---
  const staffPhongMaCycloneMod = {
    meta: {
      name: 'Thieu Lam Phong Ma 360 Staff Cyclone',
      desc: 'Terrain-conforming 360-degree spinning golden-wind pixel staff cyclone ground vortex.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.54,
      loop: false,
      fps: 16,
      options: { palette: PAL_WOOD_STAFF, seed: 371 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.54)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.58) / 0.45)
          const rMax = 24 + 40 * core.ease.outCubic(Math.min(1, u / 0.65))
          // Twin spiral cyclone wind arms rotating rapidly 360 deg
          p.shade(-66, -66, 66, 66, (x, y, out) => {
            const r = Math.hypot(x, y)
            if (r < 8 || r > rMax) return
            const ang = Math.atan2(y, x)
            const spiral = Math.sin(ang * 3 - r * 0.16 - u * 14)
            const nr = r / Math.max(1, rMax)
            if (nr > 0.82 && spiral > -0.25) {
              out.c = spiral > 0.45 ? C[6] : C[4]
              out.a = alpha
              return
            }
            if (spiral > 0.25) {
              out.c = spiral > 0.72 ? C[5] : nr > 0.5 ? C[3] : C[2]
              out.a = alpha * 0.90
            }
          })
          // Spinning wooden-iron staff silhouette rotating 360 degrees inside the vortex!
          const spinAng = u * core.TAU * 1.75
          const sLen = Math.min(54, rMax * 0.92)
          drawPixelStaffBar(
            p,
            -Math.cos(spinAng) * sLen, -Math.sin(spinAng) * sLen,
            Math.cos(spinAng) * sLen, Math.sin(spinAng) * sLen,
            3.0, [C[1], C[2], C[3]], [C[4], C[5], C[6]], alpha,
          )
        },
      }
    },
  }

  // --- 8B. phong_ma_toan_truong Upright Swirling Staff Whirl ---
  const staffPhongMaWhirlMod = {
    meta: {
      name: 'Thieu Lam Phong Ma Staff Whirl Ribbon',
      desc: 'Upright swirling golden-wood staff-whirl arc and wind gusts wrapping the hero.',
      size: [128, 92],
      origin: [64, 50],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: { palette: PAL_WOOD_STAFF, seed: 372 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.52)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.56) / 0.46)
          // 2 stacked elliptical horizontal 360-deg wind whirl bands + staff silhouette
          for (let band = 0; band < 2; band += 1) {
            const cy = band === 0 ? 6 : -14
            const rx = (band === 0 ? 52 : 42) * (0.70 + 0.30 * core.ease.outCubic(Math.min(1, u / 0.45)))
            const ry = band === 0 ? 16 : 12
            const phase = u * core.TAU * 1.5 + band * 2.2
            p.shade(-60, cy - 22, 60, cy + 22, (x, y, out) => {
              const q = Math.hypot(x / Math.max(1, rx), (y - cy) / Math.max(1, ry))
              if (q > 1.05 || q < 0.66) return
              const ang = Math.atan2((y - cy) / ry, x / rx)
              const wave = Math.sin(ang * 2 - phase)
              if (wave < -0.35) return
              out.c = wave > 0.55 ? C[6] : q > 0.85 ? C[4] : C[2]
              out.a = alpha
            })
          }
          const stAng = u * core.TAU * 1.6
          drawPixelStaffBar(
            p,
            -Math.cos(stAng) * 46, -2 - Math.sin(stAng) * 14,
            Math.cos(stAng) * 46, -2 + Math.sin(stAng) * 14,
            2.8, [C[1], C[2], C[3]], [C[4], C[5], C[6]], alpha,
          )
        },
      }
    },
  }

  // --- 9A. thieu_lam_phuc_ma_thap_bat_con Spin: Blazing Golden-Iron Multi-Sweep Staff Arcs ---
  const phucMa18SpinMod = {
    meta: {
      name: 'Thieu Lam Phuc Ma 18 Con Multi-Sweep',
      desc: 'Blazing golden-iron monastic staff multi-sweep arc with double staff silhouettes and scripture sparks.',
      size: [136, 96],
      origin: [68, 52],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, wood: PAL_WOOD_STAFF, seed: 381 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const W = core.fit(o.wood, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 36, sparks: [C[6], C[5], C[4], C[3]] })
      const sw1 = meleeLib.swing({
        cx: 0, cy: -2, R: 58, sy: 0.54, rot: 0.14,
        a0: -2.4, span: 3.6, dir: 1, W: 15.0, t0: 0, sweep: 0.14, hold: 0.04, trail: 0.28, ramp: C,
      })
      const sw2 = meleeLib.swing({
        cx: 0, cy: 2, R: 52, sy: 0.50, rot: -0.22,
        a0: 0.7, span: 3.5, dir: -1, W: 13.0, t0: 0.07, sweep: 0.14, hold: 0.04, trail: 0.26, ramp: W,
      })
      let t = 0
      let burst = false
      return {
        update(dt) {
          t += dt
          if (!burst && t >= 0.10) {
            burst = true
            for (let i = 0; i < 16; i += 1) {
              const a = (i / 16) * core.TAU + R.range(-0.2, 0.2)
              const sp = R.range(70, 175)
              ps.spawn(core.P.SPARK, Math.cos(a) * 18, Math.sin(a) * 10, Math.cos(a) * sp, Math.sin(a) * sp * 0.65, R.range(0.24, 0.42))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.50)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.55) / 0.48)
          drawControlledArc(p, core, meleeLib, sw1, t, o.seed, 0.30, false)
          drawControlledArc(p, core, meleeLib, sw2, t, o.seed + 5, 0.28, false)
          // Crossed golden-iron monastic staff sweep silhouettes
          const ang1 = -0.35 + u * 3.8
          drawPixelStaffBar(p, -Math.cos(ang1) * 52, -Math.sin(ang1) * 22, Math.cos(ang1) * 52, Math.sin(ang1) * 22, 3.0, [W[1], W[2], W[4]], [C[4], C[5], C[6]], alpha)
          ps.draw(p)
        },
      }
    },
  }

  // --- 9B. tl_phuc_ma_18_slam Ground Ring: Golden Vajra-Script Staff Slam Shockwave ---
  const phucMa18SlamRingMod = {
    meta: {
      name: 'Thieu Lam Phuc Ma 18 Con Vajra Slam Ring',
      desc: 'Terrain-conforming golden vajra-script staff slam shockwave ring with Buddhist glyph ticks.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.56,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, fire: PAL_FIRE_GOLD, seed: 382 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const F = core.fit(o.fire, 7)
      const segs = Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * core.TAU, gap: 0.58, dr: 0.14, w: 1.2 }))
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.56)
          const half = 66
          const rOuter = half * (0.30 + 0.68 * core.ease.outCubic(u))
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.56) / 0.46)
          drawJaggedRing(p, core, rOuter, Math.max(6, rOuter - 11 * (1 - u * 0.45)), u, C, o.seed, 18, alpha)
          impactsLib.brokenRing(p, 0, 0, Math.max(8, rOuter * 0.62), Math.max(1.8, 3.8 * (1 - u * 0.4)), segs, 0.2 + u * 0.8, F[5], F[3], alpha, 0.96, half)
          // 8 golden vajra-prongs pointing radially along the scripture ring
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + u * 0.25
            drawLotusPetal(p, Math.cos(ang) * (rOuter * 0.58), Math.sin(ang) * (rOuter * 0.58), ang, 14, 4.2, C[6], F[4], F[2], alpha)
          }
          if (u < 0.52) core.sparkle(p, 0, 0, 14 * (1 - u / 0.52), C[6], C[5], 0.5)
        },
      }
    },
  }

  // --- 9C. tl_phuc_ma_18_slam Upright Staff Smash Pillar ---
  const phucMa18SlamPillarMod = {
    meta: {
      name: 'Thieu Lam Phuc Ma 18 Con Vertical Staff Slam',
      desc: 'Upright descending golden-bronze vajra staff smash silhouette with bursting shock crest.',
      size: [112, 112],
      origin: [56, 86],
      duration: 0.52,
      loop: false,
      fps: 16,
      options: { palette: PAL_FIRE_GOLD, wood: PAL_WOOD_STAFF, seed: 383 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const W = core.fit(o.wood, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 22, sparks: [C[6], C[5], C[4], C[3]] })
      const slamSw = meleeLib.swing({
        cx: -6, cy: -34, R: 46, sy: 0.92, rot: 0.12,
        a0: -2.20, span: 2.85, dir: 1, W: 15.0, t0: 0, sweep: 0.14, hold: 0.05, trail: 0.30, ramp: C,
      })
      for (let i = 0; i < 18; i += 1) {
        const a = R.range(-Math.PI, 0)
        const sp = R.range(72, 195)
        ps.spawn(core.P.SPARK, R.range(-10, 10), 0, Math.cos(a) * sp, Math.sin(a) * sp - 15, R.range(0.24, 0.48))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.52)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          // Dynamic overhead-to-earth smashing arc smear (replaces rigid geometric semicircle)
          drawControlledArc(p, core, meleeLib, slamSw, t, o.seed, 0.30, false)
          // Heavy golden-iron staff swinging down into ground impact
          const tilt = -0.32 * Math.max(0, 1 - u / 0.25)
          const topX = Math.sin(tilt) * 72
          const topY = -72 * Math.cos(tilt) + Math.min(1, u / 0.25) * 8
          drawPixelStaffBar(p, topX, topY, 0, 4, 4.0, [W[1], W[3], W[5]], [C[4], C[5], C[6]], alpha)
          // Upward erupting golden vajra splash pillars flanking the impact point
          const bw = 18 + 34 * core.ease.outCubic(u)
          const bh = Math.max(3, 14 * (1 - u * 0.55))
          p.shade(-52, -16, 52, 16, (x, y, out) => {
            const q = Math.hypot(x / bw, (y - 2) / bh)
            if (q > 1.0 || q < 0.42) return
            out.c = q > 0.76 ? C[6] : C[4]
            out.a = alpha
          })
          for (const side of [-1, 1]) {
            const pH = (16 + 24 * Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.72)) * (1 - u * 0.3)
            drawLotusPetal(p, side * (12 + u * 18), 2, -Math.PI * 0.5 + side * 0.42, pH, 6.0, C[6], C[4], C[2], alpha)
          }
          if (u < 0.45) core.sparkle(p, 0, 2, 16 * (1 - u / 0.45), C[6], C[5], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 9D. tl_staff_deflect_flash: Crisp HD-2D Golden Staff Deflection Flash (replaces 3D parry_clash dome!) ---
  const staffDeflectFlashMod = {
    meta: {
      name: 'Thieu Lam Staff Deflection Flash',
      desc: 'Crisp HD-2D golden vajra staff deflection flash with radiant cross-glint and crescent parry ward.',
      size: [96, 96],
      origin: [48, 48],
      duration: 0.40,
      loop: false,
      fps: 16,
      options: { palette: PAL_GOLD_IRON, seed: 384 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 8, 0, { len: [16, 28], w: [1.8, 3.0], fwd: 0.45, back: 0.45, jag: 0.72, jit: 0.18 })
      const ps = new core.Particles({ rng: R, ground: () => 40, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * core.TAU + R.range(-0.18, 0.18)
        const sp = R.range(72, 175)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.20, 0.40))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.40)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.52) / 0.50)
          // Crisp golden octagonal vajra deflection ward ring
          const r = 14 + 26 * core.ease.outCubic(u)
          drawJaggedRing(p, core, r, Math.max(5, r - 6.5 * (1 - u * 0.4)), u, C, o.seed, 8, alpha)
          // Diagonal golden deflecting staff glint bar + star burst
          drawPixelStaffBar(p, -22, 18, 22, -18, 2.2, [C[3], C[5], C[6]], [C[4], C[6], C[6]], alpha * (1 - u * 0.5))
          if (u < 0.52) impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.4, 1 - u * 1.15, [C[2], C[4], C[5], C[6]], 1, 2.4)
          core.sparkle(p, 0, 0, Math.max(5, 16 * (1 - u * 0.78)), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  return [
    { id: 'combat/tl-saber-phuc-ma', name: 'Thieu Lam Phuc Ma Dao Slash', sheet: 'tl_saber_phuc_ma.webp', mod: saberPhucMaMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [20, 16, 14], group: 'tl_a' },
    { id: 'combat/tl-saber-phuc-ma-hit', name: 'Thieu Lam Phuc Ma Dao Hit', sheet: 'tl_saber_phuc_ma_hit.webp', mod: saberPhucMaHitMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [20, 16, 14], group: 'tl_a' },
    { id: 'combat/tl-thien-truc-arc', name: 'Thieu Lam Thien Truc Arc', sheet: 'tl_thien_truc_arc.webp', mod: thienTrucArcMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 12, 10], group: 'tl_a' },
    { id: 'combat/tl-saber-wave-proj', name: 'Thieu Lam Saber Crescent Wave', sheet: 'tl_saber_wave_proj.webp', mod: saberWaveProjMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [26, 12, 10], group: 'tl_a' },
    { id: 'combat/tl-saber-wave-hit', name: 'Thieu Lam Saber Wave Hit', sheet: 'tl_saber_wave_hit.webp', mod: saberWaveHitMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 12, 10], group: 'tl_a' },
    { id: 'combat/tl-tam-gioi-cleave', name: 'Thieu Lam Tam Gioi Cleave', sheet: 'tl_tam_gioi_cleave.webp', mod: tamGioiCleaveMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 10, 12], group: 'tl_a' },
    { id: 'combat/tl-tam-gioi-wave-proj', name: 'Thieu Lam Tam Gioi Wave', sheet: 'tl_tam_gioi_wave_proj.webp', mod: tamGioiWaveProjMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [26, 10, 12], group: 'tl_a' },
    { id: 'combat/tl-tam-gioi-detonate-ring', name: 'Thieu Lam Tinh Viem Lotus Ring', sheet: 'tl_tam_gioi_detonate_ring.webp', mod: tamGioiDetonateRingMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 10, 12], group: 'tl_a' },
    { id: 'combat/tl-tam-gioi-detonate-burst', name: 'Thieu Lam Tinh Viem Flame Pillar', sheet: 'tl_tam_gioi_detonate_burst.webp', mod: tamGioiDetonateBurstMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 10, 12], group: 'tl_a' },
    { id: 'combat/tl-fist-phuc-ho', name: 'Thieu Lam Phuc Ho Tiger Shockwave', sheet: 'tl_fist_phuc_ho.webp', mod: fistPhucHoMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12], group: 'tl_a' },
    { id: 'combat/tl-fist-phuc-ho-shoulder', name: 'Thieu Lam Phuc Ho Shoulder Waves', sheet: 'tl_fist_phuc_ho_shoulder.webp', mod: fistPhucHoShoulderMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12], group: 'tl_b' },
    { id: 'combat/tl-dai-luc-palm-cone', name: 'Thieu Lam Dai Luc Palm Cone', sheet: 'tl_dai_luc_palm_cone.webp', mod: daiLucPalmConeMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12], group: 'tl_b' },
    { id: 'combat/tl-dai-luc-seal', name: 'Thieu Lam Dai Luc Vajra Seal', sheet: 'tl_dai_luc_seal.webp', mod: daiLucSealMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12], group: 'tl_b' },
    { id: 'combat/tl-ban-nhuoc-palm-wave', name: 'Thieu Lam Ban Nhuoc Palm Wave', sheet: 'tl_ban_nhuoc_palm_wave.webp', mod: banNhuocPalmWaveMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-sky-buddha-palm-drop', name: 'Thieu Lam Sky Buddha Palm Seal', sheet: 'tl_sky_buddha_palm_drop.webp', mod: skyBuddhaPalmDropMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [26, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-sky-buddha-crater', name: 'Thieu Lam Sky Buddha Crater', sheet: 'tl_sky_buddha_crater.webp', mod: skyBuddhaCraterMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 16, 10], group: 'tl_b' },
    { id: 'combat/tl-staff-vi-da', name: 'Thieu Lam Vi Da Staff Sweep', sheet: 'tl_staff_vi_da.webp', mod: staffViDaMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-staff-vi-da-hit', name: 'Thieu Lam Vi Da Staff Hit', sheet: 'tl_staff_vi_da_hit.webp', mod: staffViDaHitMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-staff-phong-ma-cyclone', name: 'Thieu Lam Phong Ma Staff Cyclone', sheet: 'tl_staff_phong_ma_cyclone.webp', mod: staffPhongMaCycloneMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-staff-phong-ma-whirl', name: 'Thieu Lam Phong Ma Staff Whirl', sheet: 'tl_staff_phong_ma_whirl.webp', mod: staffPhongMaWhirlMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 14, 10], group: 'tl_b' },
    { id: 'combat/tl-phuc-ma-18-spin', name: 'Thieu Lam Phuc Ma 18 Spin', sheet: 'tl_phuc_ma_18_spin.webp', mod: phucMa18SpinMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 14, 10], group: 'tl_c' },
    { id: 'combat/tl-phuc-ma-18-slam-ring', name: 'Thieu Lam Phuc Ma 18 Slam Ring', sheet: 'tl_phuc_ma_18_slam_ring.webp', mod: phucMa18SlamRingMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 14, 10], group: 'tl_c' },
    { id: 'combat/tl-phuc-ma-18-slam-pillar', name: 'Thieu Lam Phuc Ma 18 Slam Pillar', sheet: 'tl_phuc_ma_18_slam_pillar.webp', mod: phucMa18SlamPillarMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 14, 10], group: 'tl_c' },
    { id: 'combat/tl-staff-deflect-flash', name: 'Thieu Lam Staff Deflect Flash', sheet: 'tl_staff_deflect_flash.webp', mod: staffDeflectFlashMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [22, 16, 12], group: 'tl_c' },
  ]
}
