// Hand-crafted pixelfx (MIT) HD-2D 16 FPS combat VFX modules for ALL 6 Vo Dang [1] Auto skills (18 lossless WebP sheets).
// Pure ASCII, deterministic seeded RNG, zero disembodied hands, clear visual split between
// Thai Cuc Kiem (Spinning Taiji Sword Array) and Thai Cuc Quyen (Twin Yin-Yang Palm Vortex).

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
    const jag = Math.sin(ang * spikes + seed) * 2.0 + Math.cos(ang * (spikes * 2 - 1) - u * 4.5) * 1.1
    const ro = rOuter + jag
    const ri = Math.max(0, rInner + jag * 0.5)
    if (r > ro || r < ri) return
    const q = (ro - r) / Math.max(1, ro - ri)
    const idx = q < 0.24 ? ramp.length - 1 : q < 0.52 ? ramp.length - 2 : q < 0.80 ? ramp.length - 3 : Math.max(1, ramp.length - 4)
    out.c = ramp[core.clamp(idx, 0, ramp.length - 1)]
    out.a = alpha * (1 - q * 0.28)
  })
}

function drawPixelSword(p, cx, cy, ang, len, halfW, bladeCols, hiltCol, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const b = Math.ceil(len * 0.65 + halfW + 5)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const u = dx * cs + dy * sn
    const v = -dx * sn + dy * cs
    const av = Math.abs(v)
    // Hilt guard around u = -len*0.36
    const guardU = -len * 0.34
    if (Math.abs(u - guardU) <= 1.5 && av <= halfW * 2.1) {
      out.c = hiltCol
      out.a = alpha
      return
    }
    if (u < -len * 0.48 || u > len * 0.52) return
    if (u < guardU) {
      if (av > halfW * 0.55) return
      out.c = hiltCol
      out.a = alpha
      return
    }
    const f = (u - guardU) / Math.max(1, len * 0.52 - guardU)
    const taper = f > 0.72 ? Math.max(0.2, 1 - (f - 0.72) / 0.28) : 1.0
    const hw = halfW * taper
    if (av > hw) return
    out.c = v < -hw * 0.15 ? bladeCols[2] : av < hw * 0.5 ? bladeCols[1] : bladeCols[0]
    out.a = alpha
  })
}

function drawTaijiDisc(p, cx, cy, radius, spinRad, darkCol, midDarkCol, lightCol, coreLightCol, rimCol, alpha) {
  if (alpha <= 0.08 || radius <= 3) return
  const cs = Math.cos(-spinRad)
  const sn = Math.sin(-spinRad)
  const b = Math.ceil(radius + 3)
  p.shade(cx - b, cy - b, cx + b, cy + b, (lx, ly, out) => {
    const dx = lx - cx
    const dy = ly - cy
    const r = Math.hypot(dx, dy)
    if (r > radius) return
    if (r >= radius - 2.2) {
      out.c = rimCol
      out.a = alpha
      return
    }
    const rx = dx * cs - dy * sn
    const ry = dx * sn + dy * cs
    const half = radius * 0.5
    const dTop = Math.hypot(rx, ry + half)
    const dBot = Math.hypot(rx, ry - half)
    let isYang = rx >= 0
    if (dTop <= half) isYang = true
    if (dBot <= half) isYang = false
    const eyeR = Math.max(1.8, radius * 0.14)
    if (dTop <= eyeR) isYang = false
    if (dBot <= eyeR) isYang = true
    if (isYang) {
      out.c = r < radius * 0.72 ? coreLightCol : lightCol
    } else {
      out.c = r < radius * 0.65 ? darkCol : midDarkCol
    }
    out.a = alpha
  })
}

function drawTrigramBars(p, cx, cy, ang, dist, brokenMask, colHi, colMid, alpha) {
  if (alpha <= 0.08) return
  const cs = Math.cos(ang)
  const sn = Math.sin(ang)
  const tx = -sn
  const ty = cs
  for (let bar = 0; bar < 3; bar += 1) {
    const rOff = dist + bar * 3.2
    const bx = cx + cs * rOff
    const by = cy + sn * rOff
    const broken = ((brokenMask >> bar) & 1) === 1
    for (let s = -6; s <= 6; s += 1) {
      if (broken && Math.abs(s) <= 1) continue
      const px = bx + tx * s
      const py = by + ty * s
      p.dot(px, py, bar === 2 ? colHi : colMid, alpha)
    }
  }
}

export function createVoDangPhase3Specs(core, meleeLib, impactsLib) {
  const PAL_AZURE_SWORD = ['#0e1522', '#1c3a62', '#2d68a6', '#4aa4df', '#8cd4f8', '#ccf0ff', '#f0fbff']
  const PAL_AZURE_GOLD = ['#121622', '#244070', '#3d74b4', '#6ab2e6', '#d8b454', '#f8df86', '#fff5d2']
  const PAL_SUMI_AZURE = ['#0e1218', '#1e2838', '#3c526e', '#6ea4c8', '#b8def2', '#e2f0f8', '#f4f8fc']
  const PAL_CLOUD_JADE = ['#0e1a1c', '#1c424a', '#2e7682', '#52b2be', '#9ce0e6', '#d6f5f6', '#f2fcfc']
  const PAL_BAGUA_YIN = ['#0c101a', '#1b2c4e', '#2f548c', '#508cd0', '#8ec8f4', '#cde8fc', '#edf7ff']
  const PAL_BAGUA_YANG = ['#1a100a', '#5c2810', '#a84c18', '#e48628', '#f8be4c', '#fce492', '#fff6d4']
  const PAL_SUMI_JADE = ['#0c1414', '#1d3030', '#365e5c', '#5e9e96', '#a4d8cf', '#dcf4ee', '#f2fbf8']

  // --- 10A. vd_than_mon_thap_tam_kiem: Taoist Piercing Sword Thrust & Cross-Slash ---
  const swordThanMonMod = {
    meta: {
      name: 'Vo Dang Nhieu Nhu Chi Kiem Piercing Thrust & Cross-Slash',
      desc: 'Crisp azure-silver Taoist sword thrust needle plus quick diagonal cross-slash.',
      size: [120, 76],
      origin: [26, 38],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_SWORD, seed: 401 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[6], C[5], C[4], C[3]] })
      const sw = meleeLib.swing({
        cx: 28, cy: 0, R: 46, sy: 0.56, rot: -0.35,
        a0: -1.75, span: 2.60, dir: 1, W: 9.5, t0: 0.05, sweep: 0.13, hold: 0.04, trail: 0.22, ramp: C,
      })
      for (let i = 0; i < 12; i += 1) {
        const a = R.range(-0.42, 0.42)
        const sp = R.range(115, 240)
        ps.spawn(core.P.SPARK, 22, R.range(-5, 5), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.18, 0.36))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.44)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.52) / 0.50)
          // Sharp horizontal Taoist piercing thrust lance along +X
          const len = 32 + 58 * core.ease.outCubic(Math.min(1, u / 0.40))
          const startX = -8 + u * 24
          const endX = Math.min(88, startX + len)
          const hwMax = Math.max(1.4, 5.2 * (1 - u * 0.55))
          p.shade(startX - 2, -14, endX + 2, 14, (x, y, out) => {
            if (x < startX || x > endX) return
            const f = (x - startX) / Math.max(1, endX - startX)
            const hw = hwMax * (f < 0.72 ? 0.55 + 0.45 * (f / 0.72) : Math.max(0.1, 1 - (f - 0.72) / 0.28))
            const ay = Math.abs(y)
            if (ay > hw) return
            out.c = ay < hw * 0.34 ? C[6] : f > 0.62 ? C[5] : ay < hw * 0.72 ? C[4] : C[2]
            out.a = alpha
          })
          // Quick cross-slash sweep framing the thrust
          drawControlledArc(p, core, meleeLib, sw, t, o.seed, 0.22, false)
          if (u < 0.44) core.sparkle(p, Math.min(82, endX - 4), 0, 11 * (1 - u / 0.44), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 10B. vd_than_mon_thap_tam_kiem Hit Glint ---
  const swordThanMonHitMod = {
    meta: {
      name: 'Vo Dang Nhieu Nhu Chi Kiem Piercing Glint',
      desc: 'Crisp azure-silver cross-cut impact glint.',
      size: [68, 68],
      origin: [34, 34],
      duration: 0.42,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_SWORD, seed: 402 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 28, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 10; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(60, 145)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.20, 0.42))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.42)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.50) / 0.52)
          for (const ang of [-0.52, 0.52]) {
            const hl = 14 + 14 * core.ease.outCubic(Math.min(1, u / 0.35))
            const hw = Math.max(1.0, 2.8 * (1 - u * 0.65))
            const cs = Math.cos(ang)
            const sn = Math.sin(ang)
            p.shade(-28, -28, 28, 28, (x, y, out) => {
              const s = x * cs + y * sn
              const d = Math.abs(-x * sn + y * cs)
              if (Math.abs(s) > hl) return
              const w = hw * (1 - Math.abs(s) / hl)
              if (d > w) return
              out.c = d < w * 0.42 ? C[6] : C[4]
              out.a = alpha
            })
          }
          if (u < 0.45) core.sparkle(p, 0, 0, 12 * (1 - u / 0.45), C[6], C[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 11A. vo_dang_chan_vo_that_tiet: Horizontal HD-2D Pixel Flying Sword Projectile (LOOP) ---
  const cvFlyingSwordMod = {
    meta: {
      name: 'Vo Dang Chan Vo Flying Sword Projectile',
      desc: 'Looping horizontal azure-gold HD-2D pixel flying sword with starlight qi ribbon trailing -X.',
      size: [92, 44],
      origin: [46, 22],
      duration: 0.50,
      loop: true,
      fps: 16,
      options: { palette: PAL_AZURE_GOLD, seed: 411 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const ph = (t / 0.50) % 1
          // Flowing azure-gold qi slipstream tail behind -X
          p.shade(-42, -16, 32, 16, (x, y, out) => {
            if (x > 26) return
            const fx = (26 - x) / 68
            const waveY = Math.sin(x * 0.22 + ph * core.TAU * 2) * (1.8 + fx * 3.5)
            const hw = (5.8 * (1 - fx * 0.72)) * (0.82 + 0.22 * Math.sin(x * 0.35 - ph * core.TAU))
            const d = Math.abs(y - waveY)
            if (d > hw) return
            out.c = d < hw * 0.35 ? C[6] : fx < 0.45 ? C[3] : C[2]
            out.a = core.clamp(0.95 - fx * 0.48)
          })
          // Crisp horizontal pixel flying sword blade pointing +X with golden crossguard
          drawPixelSword(p, 10, 0, 0, 56, 3.0, [C[2], C[3], C[6]], C[5], 1.0)
          // Sparkling golden Big Dipper star flecks streaming past blade
          for (let i = 0; i < 6; i += 1) {
            const mp = (ph + i / 6) % 1
            const sx = 28 - mp * 64
            const sy = (i % 2 === 0 ? 1 : -1) * (4 + (i % 3) * 3.2)
            p.dot(sx, sy, i % 2 === 0 ? C[5] : C[6], 1 - mp * 0.7)
          }
          core.sparkle(p, 34, 0, 5.5 + 1.5 * Math.sin(ph * core.TAU), C[6], C[5], 0.5)
        },
      }
    },
  }

  // --- 11B. vo_dang_chan_vo_that_tiet Flying Sword Hit ---
  const cvSwordHitMod = {
    meta: {
      name: 'Vo Dang Chan Vo Flying Sword Impact',
      desc: 'Azure-gold sword impact star burst.',
      size: [72, 72],
      origin: [36, 36],
      duration: 0.44,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_GOLD, seed: 412 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const spikes = impactsLib.spikes(R, 7, 0.1, { len: [12, 20], w: [1.5, 2.5], fwd: 0.45, back: 0.4, jag: 0.72, jit: 0.2 })
      const ps = new core.Particles({ rng: R, ground: () => 30, sparks: [C[6], C[5], C[3], C[2]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(0, core.TAU)
        const sp = R.range(60, 150)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.44))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.44)
          if (u < 0.48) impactsLib.star(p, 0, 0, spikes, 0.85 + u * 0.55, 1 - u * 1.25, [C[1], C[3], C[5], C[6]], 1, 2.2)
          drawJaggedRing(p, core, 10 + 20 * core.ease.outCubic(u), Math.max(4, 5 + 14 * core.ease.outCubic(u)), u, C, o.seed, 7, Math.max(0.28, 1 - u * 0.80))
          ps.draw(p)
        },
      }
    },
  }

  // --- 11C. vd_cv_trigram_spark: Bagua Trigram Hit Spark ---
  const cvTrigramSparkMod = {
    meta: {
      name: 'Vo Dang Chan Vo Bagua Trigram Spark',
      desc: 'Crisp octagonal azure-gold Bagua trigram seal hit spark.',
      size: [92, 92],
      origin: [46, 46],
      duration: 0.46,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_GOLD, seed: 413 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const masks = [0, 1, 2, 3, 4, 5, 6, 7]
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.46)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const r = 14 + 22 * core.ease.outCubic(Math.min(1, u / 0.58))
          drawJaggedRing(p, core, r, Math.max(6, r - 4.5), u, C, o.seed, 8, alpha)
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + u * 0.35
            drawTrigramBars(p, 0, 0, ang, Math.max(10, r * 0.62), masks[i], C[6], C[4], alpha)
          }
          if (u < 0.52) core.sparkle(p, 0, 0, 12 * (1 - u / 0.52), C[6], C[5], 0.5)
        },
      }
    },
  }

  // --- 11D. vd_bac_dau_dai_kiem_giang: Epic Grand Big Dipper Descending Azure Sword ---
  const bacDauGrandSwordMod = {
    meta: {
      name: 'Vo Dang Bac Dau Grand Descending Azure Sword',
      desc: 'Monumental HD-2D Grand Big Dipper celestial azure-gold sword plunging into the earth.',
      size: [120, 156],
      origin: [60, 130],
      duration: 0.62,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_GOLD, sky: PAL_AZURE_SWORD, seed: 414 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const S = core.fit(o.sky, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 22, sparks: [C[6], C[5], S[5], S[4]] })
      let t = 0
      let landed = false
      return {
        update(dt) {
          t += dt
          if (!landed && t >= 0.20) {
            landed = true
            for (let i = 0; i < 24; i += 1) {
              const a = R.range(-Math.PI, 0)
              const sp = R.range(72, 220)
              ps.spawn(core.P.SPARK, R.range(-12, 12), 4, Math.cos(a) * sp, Math.sin(a) * sp - 24, R.range(0.24, 0.44))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          const u = core.clamp(t / 0.62)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.62) / 0.42)
          const dropT = core.clamp(u / 0.36)
          const easeDrop = dropT * dropT * dropT
          // Keep full pommel + celestial wake comfortably inside top margin (originY=130 -> yMin=-126) on frame 0!
          const bladeCy = -54 + 14 * easeDrop

          // Tapered celestial speed-streaks ABOVE crossguard fading cleanly before top edge (zero rectangular cut!)
          if (u < 0.56) {
            const trA = alpha * (1 - u / 0.56) * 0.78
            const topY = Math.max(-120, bladeCy - 66)
            const botY = bladeCy - 20
            const spanY = Math.max(10, botY - topY)
            for (const sx of [-18, -10, 10, 18]) {
              for (let y = Math.ceil(topY); y <= Math.floor(botY); y += 1) {
                const vy = (y - topY) / spanY
                if (vy < 0.12) continue
                p.dot(sx, y, Math.abs(sx) <= 10 ? S[5] : S[3], trA * vy)
              }
            }
          }

          // Ornate Taoist Golden Crossguard & Pommel + Monumental Razor-Edged Celestial Grand Sword plunging straight down!
          const guardY = bladeCy - 30
          // Golden winged Taoist crossguard
          p.shade(-24, guardY - 5, 24, guardY + 5, (x, y, out) => {
            const ax = Math.abs(x)
            const wingY = guardY - (ax > 10 ? (ax - 10) * 0.25 : 0)
            const halfH = ax < 6 ? 4.2 : Math.max(1.2, 3.6 - ax * 0.11)
            if (Math.abs(y - wingY) > halfH) return
            out.c = Math.abs(y - wingY) < halfH * 0.45 ? C[6] : C[5]
            out.a = alpha
          })
          // Golden hilt + pommel jewel above crossguard (top at guardY - 18 = -102, well below y=-126!)
          p.shade(-4, guardY - 18, 4, guardY - 3, (x, y, out) => {
            if (Math.abs(x) > 2.6) return
            out.c = y < guardY - 14 ? C[6] : Math.abs(x) < 1.2 ? C[5] : C[4]
            out.a = alpha
          })
          // Razor-edged broad azure-silver celestial sword blade plunging into ground (+Y)
          p.shade(-11, guardY + 3, 11, bladeCy + 54, (x, y, out) => {
            if (y < guardY + 3 || y > bladeCy + 52) return
            const f = (y - (guardY + 3)) / Math.max(1, bladeCy + 52 - (guardY + 3))
            const hw = f < 0.78 ? 8.2 * (1 - f * 0.12) : Math.max(0.6, 7.2 * (1 - (f - 0.78) / 0.22))
            const ax = Math.abs(x)
            if (ax > hw) return
            out.c = ax < 1.8 ? C[6] : ax < hw * 0.56 ? S[5] : ax < hw * 0.85 ? S[3] : S[1]
            out.a = alpha
          })

          // 7 radiant golden Big Dipper star sparkles ascending along the blade!
          for (let i = 0; i < 7; i += 1) {
            const sy = -96 + i * 16 + Math.sin(u * 8 + i) * 3
            const sx = Math.sin(i * 1.15 + u * 4.5) * (20 + i * 1.6)
            core.sparkle(p, sx, sy, 5.0 + (i === 6 ? 2.5 : 0), C[6], C[5], 0.5)
          }

          // Touchdown horizontal azure-gold star shockwave
          if (u >= 0.30) {
            const iu = core.clamp((u - 0.30) / 0.62)
            const sw = 20 + 38 * core.ease.outCubic(iu)
            const sh = Math.max(3.0, 12 * (1 - iu * 0.60))
            p.shade(-58, -12, 58, 22, (x, y, out) => {
              const q = Math.hypot(x / sw, (y - 6) / sh)
              if (q > 1.0 || q < 0.40) return
              out.c = q > 0.76 ? C[6] : S[4]
              out.a = Math.max(0.28, 1 - iu * 0.70)
            })
            if (iu < 0.45) core.sparkle(p, 0, 6, 16 * (1 - iu / 0.45), C[6], C[5], 0.5)
          }
          ps.draw(p)
        },
      }
    },
  }

  // --- 11E. vd_bac_dau_dai_kiem_giang Ground: Terrain-Conformed 7-Star Big Dipper Constellation ---
  const bacDauConstellationMod = {
    meta: {
      name: 'Vo Dang Bac Dau 7-Star Ground Constellation',
      desc: 'Terrain-conforming 7-star Big Dipper ladle constellation with azure-gold starlight bonds and outer rune ring.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.62,
      loop: false,
      fps: 16,
      options: { palette: PAL_AZURE_GOLD, sky: PAL_AZURE_SWORD, seed: 415 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const S = core.fit(o.sky, 7)
      // Authentic 7-star Big Dipper (Bac Dau That Tinh) ladle coordinates inside 144x144
      const stars = [
        [-42, -16], // 1: Thien Xu (Dubhe)
        [-24, -10], // 2: Thien Tuyen (Merak)
        [-8, 0],    // 3: Thien Co (Phecda)
        [8, 6],     // 4: Thien Quyen (Megrez)
        [14, 24],   // 5: Ngoc Hanh (Alioth)
        [36, 22],   // 6: Khai Duong (Mizar)
        [36, -4],   // 7: Dao Quang (Alkaid)
      ]
      const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]]
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.62)
          const half = 66
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.58) / 0.45)
          const rRing = half * (0.36 + 0.62 * core.ease.outCubic(u))
          drawJaggedRing(p, core, rRing, Math.max(8, rRing - 7.5), u, S, o.seed, 14, alpha)

          // Crisp azure-gold constellation bond lines linking the 7 Big Dipper stars
          for (const [i0, i1] of edges) {
            const [x0, y0] = stars[i0]
            const [x1, y1] = stars[i1]
            p.line(x0, y0, x1, y1, S[4], alpha)
            p.line(x0, y0 + 1, x1, y1 + 1, C[5], alpha * 0.85)
          }
          // 7 radiant golden-white Big Dipper stars pulsing sequentially
          for (let i = 0; i < stars.length; i += 1) {
            const [sx, sy] = stars[i]
            const pulse = 5.5 + 2.5 * Math.sin(u * core.TAU * 2 - i * 0.7)
            core.sparkle(p, sx, sy, pulse, C[6], C[5], 0.5)
            p.shade(sx - 3, sy - 3, sx + 3, sy + 3, (lx, ly, out) => {
              if (Math.hypot(lx - sx, ly - sy) > 2.8) return
              out.c = C[6]
              out.a = alpha
            })
          }
        },
      }
    },
  }

  // --- 12A. vo_dang_thai_cuc_kiem Casts 1-2: Sumi-e Ink-and-Azure Taiji Sword-Silk Arc (FIXES INVISIBLE!) ---
  const thaiCucKiemArcMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Kiem Ink-Silk Sword Arc',
      desc: 'Graceful HD-2D sumi-e ink and azure Taiji sword-silk dual-ribbon arc (casts 1-2 visible!).',
      size: [124, 88],
      origin: [34, 46],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_AZURE, azure: PAL_AZURE_SWORD, seed: 421 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.azure, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], A[5], A[4], C[2]] })
      // Dual counter-flowing Yin (deep sumi-ink) & Yang (bright azure-pearl) silk sword arcs!
      const swYang = meleeLib.swing({
        cx: 18, cy: -4, R: 56, sy: 0.54, rot: -0.16,
        a0: -2.25, span: 3.15, dir: 1, W: 12.5, t0: 0, sweep: 0.145, hold: 0.05, trail: 0.27, ramp: A,
      })
      const swYin = meleeLib.swing({
        cx: 16, cy: 2, R: 46, sy: 0.50, rot: 0.14,
        a0: -1.95, span: 2.80, dir: 1, W: 8.5, t0: 0.03, sweep: 0.15, hold: 0.05, trail: 0.26, ramp: [C[0], C[1], C[1], C[2], C[3], C[5], C[6]],
      })
      const tip = meleeLib.slashEnd(swYang)
      let t = 0
      let burst = false
      return {
        update(dt) {
          t += dt
          if (!burst && t >= 0.12) {
            burst = true
            for (let i = 0; i < 12; i += 1) {
              const a = Math.atan2(tip.dy, tip.dx) + R.range(-0.6, 0.6)
              const sp = R.range(70, 175)
              ps.spawn(core.P.SPARK, tip.x, tip.y, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.22, 0.38))
            }
          }
          ps.update(dt)
        },
        draw(p) {
          drawControlledArc(p, core, meleeLib, swYin, t, o.seed + 5, 0.20, true)
          drawControlledArc(p, core, meleeLib, swYang, t, o.seed, 0.22, false)
          const g = t - 0.12
          if (g >= 0 && g < 0.22) core.sparkle(p, tip.x, tip.y, 10 * (1 - g / 0.22), C[6], A[4], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 12B. vd_thai_cuc_kiem_climax Upright: Sumi-e Spinning Taiji Sword Array (6 Orbiting Pixel Swords!) ---
  const thaiCucKiemArrayMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Kiem Spinning Sword Array',
      desc: 'Distinct Cast 3 Climax: 6 orbiting ink-azure pixel sword blades swirling in a Sumi-e Taiji Sword Array.',
      size: [144, 112],
      origin: [72, 60],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_AZURE, azure: PAL_AZURE_SWORD, gold: PAL_AZURE_GOLD, seed: 422 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.azure, 7)
      const G = core.fit(o.gold, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.60)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.60) / 0.42)
          const rx = 24 + 26 * core.ease.outCubic(Math.min(1, u / 0.50))
          const ry = 14 + 16 * core.ease.outCubic(Math.min(1, u / 0.50))
          // Crisp thin Yin-ink & Yang-azure silk track so the 6 orbiting swords stand out boldly!
          p.shade(-66, -46, 66, 46, (x, y, out) => {
            const q = Math.hypot(x / Math.max(1, rx), (y + 4) / Math.max(1, ry))
            if (q > 1.04 || q < 0.84) return
            const ang = Math.atan2((y + 4) / ry, x / rx)
            const wave = Math.sin(ang * 2 - u * 10)
            out.c = wave >= 0 ? (wave > 0.55 ? C[6] : A[4]) : C[1]
            out.a = alpha * 0.88
          })
          // 6 bold orbiting pixel Taoist sword blades slicing around the array (clearly readable swords!)
          for (let i = 0; i < 6; i += 1) {
            const ang = (i / 6) * core.TAU + u * core.TAU * 0.90
            const sx = Math.cos(ang) * (rx * 0.94)
            const sy = Math.sin(ang) * (ry * 0.94) - 4
            const bladeAng = ang + 0.48
            const isYang = i % 2 === 0
            drawPixelSword(
              p, sx, sy, bladeAng, 42, 3.0,
              isYang ? [A[2], A[5], C[6]] : [C[0], C[2], A[5]],
              G[5], alpha,
            )
            if (u < 0.72) core.sparkle(p, sx + Math.cos(bladeAng) * 18, sy + Math.sin(bladeAng) * 18, 4.5, C[6], G[5], 0.5)
          }
          if (u < 0.56) core.sparkle(p, 0, -4, 15 * (1 - u / 0.56), C[6], A[4], 0.5)
        },
      }
    },
  }

  // --- 12C. vd_thai_cuc_kiem_climax Ground: Sharp Sumi-e Black-White Taiji Ground Seal ---
  const thaiCucKiemSealMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Kiem Sumi-e Ground Seal',
      desc: 'Terrain-conforming black-white Sumi-e Taiji ground diagram ringed by azure sword-rune ticks.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_AZURE, azure: PAL_AZURE_SWORD, seed: 423 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const A = core.fit(o.azure, 7)
      const masks = [0, 1, 2, 3, 4, 5, 6, 7]
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.60)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.60) / 0.42)
          const rOuter = 26 + 38 * core.ease.outCubic(Math.min(1, u / 0.55))
          drawJaggedRing(p, core, rOuter, Math.max(8, rOuter - 6.5), u, A, o.seed, 12, alpha)
          drawTaijiDisc(p, 0, 0, rOuter * 0.58, u * core.TAU * 0.65, C[0], C[1], C[5], C[6], A[4], alpha)
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU - u * 0.4
            drawTrigramBars(p, 0, 0, ang, rOuter * 0.68, masks[i], A[5], C[4], alpha)
          }
        },
      }
    },
  }

  // --- 13. vo_dang_mien_chuong: Flowing Azure-White Cloud-Water Silk Palm Wave (ZERO hands!) ---
  const quyenMienPalmMod = {
    meta: {
      name: 'Vo Dang Mien Chuong Cloud-Water Silk Wave',
      desc: 'Flowing azure-white cloud-water silk palm wave with curling S-scroll water plumes (zero hands).',
      size: [120, 84],
      origin: [28, 42],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_CLOUD_JADE, seed: 431 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(-0.65, 0.65)
        const sp = R.range(72, 180)
        ps.spawn(core.P.SPARK, 12, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const reach = 24 + 50 * core.ease.outCubic(Math.min(1, u / 0.62))
          // Twin undulating cloud-silk S-waves flowing outward along +X (kept cleanly inside right margin!)
          for (const side of [-1, 1]) {
            p.shade(-6, -36, 84, 36, (x, y, out) => {
              if (x < -2 || x > reach) return
              const fx = (x + 2) / Math.max(1, reach + 2)
              const cy = side * (6 + fx * 12) + Math.sin(fx * Math.PI * 2.2 - u * 7) * 6.5 * side
              const hw = (3.5 + 5.5 * Math.sin(fx * Math.PI)) * (1 - u * 0.25)
              const d = Math.abs(y - cy)
              if (d > hw) return
              out.c = d < hw * 0.36 ? C[6] : d < hw * 0.70 ? C[4] : C[2]
              out.a = alpha
            })
          }
          // Crescent cloud-water palm pressure crest at the front (max right x = 72 + 11 = 83 -> 28 + 83 = 111 < 118!)
          const cx = Math.min(72, reach - 2)
          const ry = 14 + 14 * core.ease.outCubic(u)
          p.shade(cx - 18, -ry - 3, cx + 12, ry + 3, (lx, ly, out) => {
            const q = Math.hypot((lx - cx) / 10, ly / Math.max(1, ry))
            if (q > 1.0 || q < 0.56 || lx < cx - 3) return
            out.c = q > 0.84 ? C[6] : q > 0.70 ? C[5] : C[3]
            out.a = alpha
          })
          ps.draw(p)
        },
      }
    },
  }

  // --- 14A/B Helper: Distinct Yin (Azure-Ink) vs Yang (Amber-Gold) Bagua Palm Pulse ---
  function makeBaguaPalmMod(isYang, seed) {
    const pal = isYang ? PAL_BAGUA_YANG : PAL_BAGUA_YIN
    return {
      meta: {
        name: isYang ? 'Vo Dang Bat Quai Yang Palm Pulse' : 'Vo Dang Bat Quai Yin Palm Pulse',
        desc: isYang
          ? 'Amber-gold Yang Bagua curved palm shockwave with solid Yang trigram glyph.'
          : 'Azure-ink Yin Bagua curved palm shockwave with broken Yin trigram glyph.',
        size: [116, 84],
        origin: [28, 42],
        duration: 0.48,
        loop: false,
        fps: 16,
        options: { palette: pal, seed },
      },
      create(o) {
        const C = core.fit(o.palette, 7)
        const R = new core.Rng(o.seed)
        const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[3]] })
        for (let i = 0; i < 14; i += 1) {
          const a = R.range(-0.65, 0.65)
          const sp = R.range(85, 195)
          ps.spawn(core.P.SPARK, 16, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.44))
        }
        let t = 0
        return {
          update(dt) { t += dt; ps.update(dt) },
          draw(p) {
            const u = core.clamp(t / 0.48)
            const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
            const cx = 14 + 40 * core.ease.outCubic(Math.min(1, u / 0.58))
            const rx = 14 + u * 10
            const ry = 20 + u * 14
            const dir = isYang ? 1 : -1
            // Trailing curved silk ribbons feeding into the Bagua palm crescent (stays well inside bounds!)
            for (const side of [-1, 1]) {
              p.shade(-18, -36, cx + 6, 36, (x, y, out) => {
                if (x < -14 || x > cx - 2) return
                const f = (x + 14) / Math.max(1, cx + 12)
                const cy = side * (4 + f * 15) + Math.sin(f * Math.PI * 1.6 * dir - u * 6) * 4.5
                const hw = (2.2 + 3.6 * f) * (1 - u * 0.25)
                if (Math.abs(y - cy) > hw) return
                out.c = Math.abs(y - cy) < hw * 0.42 ? C[5] : C[3]
                out.a = alpha * 0.88
              })
            }
            // Convex Bagua crescent shockwave head
            p.shade(cx - rx - 4, -ry - 4, Math.min(82, cx + rx + 4), ry + 4, (lx, ly, out) => {
              const q = Math.hypot((lx - cx) / Math.max(1, rx), ly / Math.max(1, ry))
              if (q > 1.04 || q < 0.56) return
              if (lx < cx - rx * 0.30) return
              const ang = Math.atan2(ly, lx - cx)
              const band = Math.sin(ang * 3 * dir - u * 10)
              out.c = q > 0.86 ? C[6] : band > 0.2 ? C[5] : q > 0.70 ? C[4] : C[2]
              out.a = alpha
            })
            // Crisp Yin (broken 111) or Yang (solid 000) Bagua trigram floating at the pulse core
            drawTrigramBars(p, cx - 2, 0, 0, -4, isYang ? 0 : 7, C[6], C[4], alpha)
            if (u < 0.44) core.sparkle(p, Math.min(78, cx + 8), 0, 11 * (1 - u / 0.44), C[6], C[5], 0.5)
            ps.draw(p)
          },
        }
      },
    }
  }
  const quyenBatQuaiYinMod = makeBaguaPalmMod(false, 441)
  const quyenBatQuaiYangMod = makeBaguaPalmMod(true, 442)

  // --- 14C. vd_bat_quai_yinyang_burst Ground: Luong Nghi Chan Spinning Yin-Yang Bagua Detonation ---
  const batQuaiYinYangBurstMod = {
    meta: {
      name: 'Vo Dang Luong Nghi Chan Yin-Yang Bagua Ring',
      desc: 'Terrain-conforming spinning azure-Yin and amber-Yang Bagua shockwave detonation.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.56,
      loop: false,
      fps: 16,
      options: { yin: PAL_BAGUA_YIN, yang: PAL_BAGUA_YANG, seed: 443 },
    },
    create(o) {
      const YI = core.fit(o.yin, 7)
      const YA = core.fit(o.yang, 7)
      const masks = [0, 1, 2, 3, 4, 5, 6, 7]
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.56)
          const half = 66
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.56) / 0.46)
          const rOuter = half * (0.34 + 0.64 * core.ease.outCubic(u))
          // Dual-polarity expanding shock ring (Yin azure on left arc, Yang amber on right arc, rotating!)
          const spin = u * core.TAU * 0.85
          p.shade(-half, -half, half, half, (x, y, out) => {
            const r = Math.hypot(x, y)
            const ang = Math.atan2(y, x)
            const jag = Math.sin(ang * 8 + spin) * 2.2
            const ro = rOuter + jag
            const ri = Math.max(8, ro - 10 * (1 - u * 0.42))
            if (r > ro || r < ri) return
            const rel = Math.sin(ang - spin)
            const pal = rel >= 0 ? YA : YI
            const q = (ro - r) / Math.max(1, ro - ri)
            out.c = q < 0.25 ? pal[6] : q < 0.60 ? pal[4] : pal[2]
            out.a = alpha
          })
          // Spinning Yin-Yang core + 8 alternating Yin/Yang Bagua trigrams
          drawTaijiDisc(p, 0, 0, rOuter * 0.44, spin * 1.4, YI[1], YI[2], YA[4], YA[6], YI[5], alpha)
          for (let i = 0; i < 8; i += 1) {
            const ang = (i / 8) * core.TAU + spin * 0.5
            const pal = i % 2 === 0 ? YA : YI
            drawTrigramBars(p, 0, 0, ang, rOuter * 0.58, masks[i], pal[6], pal[4], alpha)
          }
        },
      }
    },
  }

  // --- 14D. vd_bat_quai_yinyang_burst Upright: Dual-Polarity Yin-Yang Shockwave Flash ---
  const batQuaiYinYangFlashMod = {
    meta: {
      name: 'Vo Dang Luong Nghi Chan Upright Burst',
      desc: 'Upright colliding Yin-azure and Yang-amber vortex burst.',
      size: [104, 96],
      origin: [52, 54],
      duration: 0.50,
      loop: false,
      fps: 16,
      options: { yin: PAL_BAGUA_YIN, yang: PAL_BAGUA_YANG, seed: 444 },
    },
    create(o) {
      const YI = core.fit(o.yin, 7)
      const YA = core.fit(o.yang, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 36, sparks: [YA[6], YA[4], YI[5], YI[3]] })
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * core.TAU + R.range(-0.15, 0.15)
        const sp = R.range(68, 175)
        ps.spawn(core.P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.50)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.54) / 0.48)
          const r = 16 + 26 * core.ease.outCubic(u)
          const spin = u * core.TAU * 1.15
          // Dual-polarity expanding Yin-azure / Yang-amber upright shock ring
          p.shade(-48, -44, 48, 44, (x, y, out) => {
            const d = Math.hypot(x, y)
            const ang = Math.atan2(y, x)
            const ro = r + Math.sin(ang * 6 + spin) * 2.4
            const ri = Math.max(6, ro - 8.5 * (1 - u * 0.38))
            if (d > ro || d < ri) return
            const pal = Math.sin(ang - spin) >= 0 ? YA : YI
            out.c = d > ro - 2.6 ? pal[6] : pal[4]
            out.a = alpha
          })
          // Bold colliding Yin & Yang polarity orbs orbiting inside the detonation
          for (const side of [-1, 1]) {
            const ang = spin + (side === 1 ? 0 : Math.PI)
            const ox = Math.cos(ang) * (r * 0.44)
            const oy = Math.sin(ang) * (r * 0.34)
            const pal = side === 1 ? YA : YI
            const orbR = 11.5 * (1 - u * 0.25)
            p.shade(ox - 15, oy - 15, ox + 15, oy + 15, (lx, ly, out) => {
              const d = Math.hypot(lx - ox, ly - oy)
              if (d > orbR) return
              out.c = d < orbR * 0.45 ? pal[6] : d < orbR * 0.78 ? pal[4] : pal[2]
              out.a = alpha
            })
          }
          if (u < 0.52) core.sparkle(p, 0, 0, 18 * (1 - u / 0.52), YA[6], YI[5], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 15A. vo_dang_thai_cuc_quyen Casts 1-2: Flowing Ink-and-Jade Taiji Circular Palm Push (ZERO hands!) ---
  const quyenThaiCucPalmMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Quyen Ink-Jade Palm Push',
      desc: 'Flowing sumi-ink and jade circular Taiji palm push shockwave (zero hands).',
      size: [120, 88],
      origin: [30, 44],
      duration: 0.48,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_JADE, seed: 451 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 34, sparks: [C[6], C[5], C[4], C[2]] })
      for (let i = 0; i < 14; i += 1) {
        const a = R.range(-0.7, 0.7)
        const sp = R.range(72, 185)
        ps.spawn(core.P.SPARK, 16, R.range(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.24, 0.46))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.48)
          const alpha = Math.max(0.28, 1 - Math.max(0, u - 0.54) / 0.48)
          const cx = 14 + 34 * core.ease.outCubic(Math.min(1, u / 0.58))
          const rx = 14 + u * 14
          const ry = 18 + u * 16
          // Twin counter-flowing Yin-ink & Yang-jade S-silk arms propelling the circular Taiji palm push
          for (const side of [-1, 1]) {
            p.shade(-22, -36, cx + 8, 36, (x, y, out) => {
              if (x < -18 || x > cx + 2) return
              const f = (x + 18) / Math.max(1, cx + 20)
              const cy = side * (6 + Math.sin(f * Math.PI) * 14)
              const hw = 3.2 + 3.8 * f
              if (Math.abs(y - cy) > hw) return
              out.c = side === 1 ? (Math.abs(y - cy) < hw * 0.45 ? C[6] : C[4]) : (Math.abs(y - cy) < hw * 0.45 ? C[2] : C[1])
              out.a = alpha * 0.90
            })
          }
          // Counter-swirling Yin (deep ink) + Yang (jade-pearl) Taiji circular palm rings (kept cleanly inside bounds!)
          p.shade(cx - rx - 4, -ry - 4, Math.min(84, cx + rx + 4), ry + 4, (lx, ly, out) => {
            const q = Math.hypot((lx - cx) / Math.max(1, rx), ly / Math.max(1, ry))
            if (q > 1.04 || q < 0.58) return
            const ang = Math.atan2(ly / ry, (lx - cx) / rx)
            const swirl = Math.sin(ang * 2 - u * 10)
            if (swirl >= 0) {
              out.c = q > 0.85 ? C[6] : swirl > 0.5 ? C[5] : C[4]
              out.a = alpha
            } else {
              out.c = q > 0.85 ? C[2] : C[1]
              out.a = alpha * 0.94
            }
          })
          drawTaijiDisc(p, cx, 0, 11 * (1 - u * 0.20), u * core.TAU, C[0], C[1], C[5], C[6], C[4], alpha)
          ps.draw(p)
        },
      }
    },
  }

  // --- 15B. vd_thai_cuc_quyen_climax Upright: Twin Yin-Yang Palm Vortex (ZERO SWORDS!) ---
  const thaiCucQuyenVortexMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Quyen Twin Yin-Yang Palm Vortex',
      desc: 'Distinct Cast 3 Climax: Twin orbiting Sumi-Ink & Jade-Pearl Taiji Spheres erupting in a giant ink shockwave (zero swords).',
      size: [144, 116],
      origin: [72, 62],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_JADE, gold: PAL_BAGUA_YANG, seed: 452 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.gold, 7)
      const R = new core.Rng(o.seed)
      const ps = new core.Particles({ rng: R, ground: () => 46, sparks: [C[6], C[5], G[5], C[2]] })
      for (let i = 0; i < 20; i += 1) {
        const a = (i / 20) * core.TAU + R.range(-0.15, 0.15)
        const sp = R.range(60, 180)
        ps.spawn(core.P.SPARK, 0, -4, Math.cos(a) * sp, Math.sin(a) * sp * 0.72, R.range(0.28, 0.54))
      }
      let t = 0
      return {
        update(dt) { t += dt; ps.update(dt) },
        draw(p) {
          const u = core.clamp(t / 0.60)
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.60) / 0.42)
          // Expanding circular sumi-ink & jade palm vortex shockwave
          const rx = 20 + 44 * core.ease.outCubic(u)
          const ry = 16 + 32 * core.ease.outCubic(u)
          const spin = u * core.TAU * 1.45
          p.shade(-68, -54, 68, 48, (x, y, out) => {
            const dy = y + 4
            const q = Math.hypot(x / Math.max(1, rx), dy / Math.max(1, ry))
            if (q > 1.05 || q < 0.62) return
            const ang = Math.atan2(dy / ry, x / rx)
            const arm = Math.sin(ang * 2 - spin - q * 3.5)
            if (arm >= 0) {
              out.c = q > 0.88 ? C[6] : arm > 0.55 ? C[5] : C[4]
              out.a = alpha
            } else {
              out.c = arm < -0.55 ? C[0] : C[1]
              out.a = alpha * 0.94
            }
          })
          // Twin swirling Taiji Energy Spheres (Yin Ink Sphere & Yang Pearl-Jade Sphere!)
          const orbDist = 30 * (1 - Math.abs(u - 0.40) * 0.75) + 8
          const orbR = 12 + 4 * Math.sin(u * Math.PI)
          const ox1 = Math.cos(spin) * orbDist
          const oy1 = -4 + Math.sin(spin) * (orbDist * 0.55)
          const ox2 = -ox1
          const oy2 = -4 - Math.sin(spin) * (orbDist * 0.55)
          // Yin Sphere (Sumi Ink core with jade-gold rim)
          p.shade(ox1 - orbR - 2, oy1 - orbR - 2, ox1 + orbR + 2, oy1 + orbR + 2, (lx, ly, out) => {
            const d = Math.hypot(lx - ox1, ly - oy1)
            if (d > orbR) return
            out.c = d > orbR * 0.78 ? C[4] : d > orbR * 0.42 ? C[1] : C[0]
            out.a = alpha
          })
          // Yang Sphere (Pearl-White core with jade & warm gold halo)
          p.shade(ox2 - orbR - 2, oy2 - orbR - 2, ox2 + orbR + 2, oy2 + orbR + 2, (lx, ly, out) => {
            const d = Math.hypot(lx - ox2, ly - oy2)
            if (d > orbR) return
            out.c = d < orbR * 0.48 ? C[6] : d < orbR * 0.80 ? C[5] : G[5]
            out.a = alpha
          })
          // Central golden Taiji palm shock burst on sphere convergence
          if (u < 0.65) core.sparkle(p, 0, -4, 15 * (1 - u / 0.65), C[6], G[5], 0.5)
          ps.draw(p)
        },
      }
    },
  }

  // --- 15C. vd_thai_cuc_quyen_climax Ground: Twin-Vortex Ink-Jade Shockwave Ring ---
  const thaiCucQuyenGroundMod = {
    meta: {
      name: 'Vo Dang Thai Cuc Quyen Ink-Jade Vortex Ground',
      desc: 'Terrain-conforming swirling sumi-ink and jade spiral palm vortex ring.',
      size: [144, 144],
      origin: [72, 72],
      duration: 0.60,
      loop: false,
      fps: 16,
      options: { palette: PAL_SUMI_JADE, gold: PAL_BAGUA_YANG, seed: 453 },
    },
    create(o) {
      const C = core.fit(o.palette, 7)
      const G = core.fit(o.gold, 7)
      let t = 0
      return {
        update(dt) { t += dt },
        draw(p) {
          const u = core.clamp(t / 0.60)
          const half = 66
          const alpha = Math.max(0.30, 1 - Math.max(0, u - 0.60) / 0.42)
          const rOuter = half * (0.34 + 0.64 * core.ease.outCubic(u))
          const spin = u * core.TAU * 1.1
          // Swirling Yin-Ink and Yang-Jade spiral wave arms (clearly different from Kiem's trigram sword seal!)
          p.shade(-half, -half, half, half, (x, y, out) => {
            const r = Math.hypot(x, y)
            if (r < 6 || r > rOuter) return
            const ang = Math.atan2(y, x)
            const spiral = Math.sin(ang * 2 - r * 0.14 - spin)
            const nr = r / Math.max(1, rOuter)
            if (nr > 0.84) {
              out.c = spiral >= 0 ? C[6] : C[1]
              out.a = alpha
              return
            }
            if (spiral > 0.30) {
              out.c = spiral > 0.72 ? C[6] : C[4]
              out.a = alpha * 0.92
            } else if (spiral < -0.35) {
              out.c = spiral < -0.72 ? C[0] : C[1]
              out.a = alpha * 0.92
            }
          })
          drawTaijiDisc(p, 0, 0, rOuter * 0.36, -spin, C[0], C[1], C[5], C[6], G[5], alpha)
        },
      }
    },
  }

  return [
    { id: 'combat/vd-sword-than-mon', name: 'Vo Dang Nhieu Nhu Chi Kiem Sword Thrust', sheet: 'vd_sword_than_mon.webp', mod: swordThanMonMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 20, 32], group: 'vd_a' },
    { id: 'combat/vd-sword-than-mon-hit', name: 'Vo Dang Nhieu Nhu Chi Kiem Hit Glint', sheet: 'vd_sword_than_mon_hit.webp', mod: swordThanMonHitMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 20, 32], group: 'vd_a' },
    { id: 'combat/vd-cv-flying-sword', name: 'Vo Dang Chan Vo Flying Sword', sheet: 'vd_cv_flying_sword.webp', mod: cvFlyingSwordMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: true, selOutInk: [16, 22, 34], group: 'vd_a' },
    { id: 'combat/vd-cv-sword-hit', name: 'Vo Dang Chan Vo Sword Impact', sheet: 'vd_cv_sword_hit.webp', mod: cvSwordHitMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [16, 22, 34], group: 'vd_a' },
    { id: 'combat/vd-cv-trigram-spark', name: 'Vo Dang Chan Vo Trigram Spark', sheet: 'vd_cv_trigram_spark.webp', mod: cvTrigramSparkMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [16, 22, 34], group: 'vd_a' },
    { id: 'combat/vd-bac-dau-grand-sword', name: 'Vo Dang Bac Dau Grand Sword', sheet: 'vd_bac_dau_grand_sword.webp', mod: bacDauGrandSwordMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 20, 34], group: 'vd_a' },
    { id: 'combat/vd-bac-dau-constellation', name: 'Vo Dang Bac Dau Constellation', sheet: 'vd_bac_dau_constellation.webp', mod: bacDauConstellationMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 20, 34], group: 'vd_a' },
    { id: 'combat/vd-thai-cuc-kiem-arc', name: 'Vo Dang Thai Cuc Kiem Arc', sheet: 'vd_thai_cuc_kiem_arc.webp', mod: thaiCucKiemArcMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 18, 24], group: 'vd_a' },
    { id: 'combat/vd-thai-cuc-kiem-array', name: 'Vo Dang Thai Cuc Kiem Sword Array', sheet: 'vd_thai_cuc_kiem_array.webp', mod: thaiCucKiemArrayMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 18, 26], group: 'vd_a' },
    { id: 'combat/vd-thai-cuc-kiem-seal', name: 'Vo Dang Thai Cuc Kiem Ground Seal', sheet: 'vd_thai_cuc_kiem_seal.webp', mod: thaiCucKiemSealMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 18, 26], group: 'vd_b' },
    { id: 'combat/vd-quyen-mien-palm', name: 'Vo Dang Mien Chuong Palm Wave', sheet: 'vd_quyen_mien_palm.webp', mod: quyenMienPalmMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [14, 26, 28], group: 'vd_b' },
    { id: 'combat/vd-quyen-bat-quai-yin', name: 'Vo Dang Bat Quai Yin Palm', sheet: 'vd_quyen_bat_quai_yin.webp', mod: quyenBatQuaiYinMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 16, 26], group: 'vd_b' },
    { id: 'combat/vd-quyen-bat-quai-yang', name: 'Vo Dang Bat Quai Yang Palm', sheet: 'vd_quyen_bat_quai_yang.webp', mod: quyenBatQuaiYangMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [24, 14, 10], group: 'vd_b' },
    { id: 'combat/vd-bat-quai-yinyang-burst', name: 'Vo Dang Luong Nghi Chan Ring', sheet: 'vd_bat_quai_yinyang_burst.webp', mod: batQuaiYinYangBurstMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [16, 18, 24], group: 'vd_b' },
    { id: 'combat/vd-bat-quai-yinyang-flash', name: 'Vo Dang Luong Nghi Chan Flash', sheet: 'vd_bat_quai_yinyang_flash.webp', mod: batQuaiYinYangFlashMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [16, 18, 24], group: 'vd_b' },
    { id: 'combat/vd-quyen-thai-cuc-palm', name: 'Vo Dang Thai Cuc Quyen Palm', sheet: 'vd_quyen_thai_cuc_palm.webp', mod: quyenThaiCucPalmMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 20, 20], group: 'vd_b' },
    { id: 'combat/vd-thai-cuc-quyen-vortex', name: 'Vo Dang Thai Cuc Quyen Vortex', sheet: 'vd_thai_cuc_quyen_vortex.webp', mod: thaiCucQuyenVortexMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 20, 20], group: 'vd_b' },
    { id: 'combat/vd-thai-cuc-quyen-ground', name: 'Vo Dang Thai Cuc Quyen Ground', sheet: 'vd_thai_cuc_quyen_ground.webp', mod: thaiCucQuyenGroundMod, opts: {}, frameCount: 8, fps: 16, cols: 4, loop: false, selOutInk: [12, 20, 20], group: 'vd_b' },
  ]
}
