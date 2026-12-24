// Pure zero-dependency Chinese 5-Shade Sumi-e Ink ('Mac Phan Ngu Sac') & Hair-Brush Calligraphy Engine.
// Composites unified continuous ink density fields over fibrous warm ivory Xuan-paper wash (zero white sticker seams!).

export const Y_THIEN_24_POEM = Array.from('武林至尊寶刀屠龍號令天下莫敢不從倚天不出誰與爭鋒')

export const UNIQUE_22_CHARS = (() => {
  const out = []
  for (const ch of Y_THIEN_24_POEM) {
    if (!out.includes(ch)) out.push(ch)
  }
  return out
})()

export const POEM_24_TO_ATLAS_ROW = Y_THIEN_24_POEM.map((ch) => UNIQUE_22_CHARS.indexOf(ch))

export function hash2(ix, iy, seed = 1) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

export function vnoise2(x, y, seed = 1) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed)
  const b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed)
  const d = hash2(ix + 1, iy + 1, seed)
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy
}

export function fbm2(x, y, oct = 3, seed = 1) {
  let sum = 0
  let amp = 0.5
  let freq = 1
  let norm = 0
  for (let i = 0; i < oct; i += 1) {
    sum += amp * vnoise2(x * freq, y * freq, seed + i * 37)
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

export function smoothstep(e0, e1, x) {
  const denom = e1 - e0
  if (Math.abs(denom) < 1e-6) return x >= e1 ? 1 : 0
  const t = clamp((x - e0) / denom, 0, 1)
  return t * t * (3 - 2 * t)
}

export function blendOver(buf, w, h, x, y, r, g, b, a01) {
  if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2 || a01 <= 0.004) return
  const idx = (y * w + x) * 4
  const sa = clamp(a01, 0, 1)
  const da = buf[idx + 3] / 255
  const outA = sa + da * (1 - sa)
  if (outA <= 1e-5) return
  const sr = Math.min(241, Math.max(0, r))
  const sg = Math.min(241, Math.max(0, g))
  const sb = Math.min(241, Math.max(0, b))
  buf[idx] = Math.round((sr * sa + buf[idx] * da * (1 - sa)) / outA)
  buf[idx + 1] = Math.round((sg * sa + buf[idx + 1] * da * (1 - sa)) / outA)
  buf[idx + 2] = Math.round((sb * sa + buf[idx + 2] * da * (1 - sa)) / outA)
  buf[idx + 3] = Math.round(clamp(outA * 255, 0, 255))
}

// Two-Field Sumi-e Canvas:
// - paperField: warm ivory Xuan-paper dry-brush wash underneath all strokes
// - inkField: unified continuous black/charcoal ink density (crossing strokes merge cleanly with ZERO white seam!)
// - accentField / accentType: optional cinnabar-vermilion seal/acupoint ink
export function createSumiCanvas(w, h) {
  return {
    w,
    h,
    paper: new Float32Array(w * h),
    ink: new Float32Array(w * h),
    cinnabar: new Float32Array(w * h),
  }
}

// Stamp a continuous Chinese hair-brush stroke into a SumiCanvas (merges seamlessly with existing ink!)
export function stampBrushStroke(canvas, samples, opts = {}) {
  if (samples.length < 2) return
  const { w, h, paper, ink } = canvas
  const paperSpread = opts.paperSpread ?? 5.5
  const paperStrength = opts.paperStrength ?? 0.66
  const inkWeight = opts.inkWeight ?? 1.0
  const feibaiStart = opts.feibaiStart ?? 0.36
  const feibaiStrength = opts.feibaiStrength ?? 0.68
  const wetBleed = opts.wetBleed ?? 1.4
  const seed = opts.seed ?? 17
  const targetField = opts.isCinnabar ? canvas.cinnabar : ink

  let minX = w, minY = h, maxX = 0, maxY = 0
  for (const s of samples) {
    const pad = s.r + paperSpread + 3
    if (s.x - pad < minX) minX = s.x - pad
    if (s.y - pad < minY) minY = s.y - pad
    if (s.x + pad > maxX) maxX = s.x + pad
    if (s.y + pad > maxY) maxY = s.y + pad
  }
  const x0 = Math.max(2, Math.floor(minX))
  const y0 = Math.max(2, Math.floor(minY))
  const x1 = Math.min(w - 3, Math.ceil(maxX))
  const y1 = Math.min(h - 3, Math.ceil(maxY))

  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      let bestNorm = 999
      let bestDist = 999
      let bestR = 1
      let bestU = 0
      let bestLat = 0

      for (let i = 0; i < samples.length - 1; i += 1) {
        const a = samples[i]
        const b = samples[i + 1]
        const vx = b.x - a.x
        const vy = b.y - a.y
        const segLen2 = vx * vx + vy * vy
        const t = segLen2 > 1e-6 ? clamp(((px - a.x) * vx + (py - a.y) * vy) / segLen2, 0, 1) : 0
        const cx = a.x + vx * t
        const cy = a.y + vy * t
        const dx = px - cx
        const dy = py - cy
        const d = Math.hypot(dx, dy)
        const r = a.r + (b.r - a.r) * t
        const norm = d / Math.max(0.4, r + paperSpread)
        if (norm < bestNorm) {
          bestNorm = norm
          bestDist = d
          bestR = r
          bestU = a.u + (b.u - a.u) * t
          const segLen = Math.sqrt(Math.max(1e-6, segLen2))
          bestLat = (dx * (-vy) + dy * vx) / segLen
        }
      }

      if (bestDist > bestR + paperSpread + 1.5) continue
      const idx = py * w + px

      // Longitudinal bristle texture running along the brush hairs (high-freq across width, low-freq along u)
      const bristle = vnoise2(bestLat * 1.55 + 60, bestU * 4.4, seed)
      const fineBristle = vnoise2(bestLat * 2.7 + 190, bestU * 7.5, seed + 29)

      // 1) Soft frayed Xuan-paper dry-brush wash underneath (NOT a hard uniform sticker border!)
      if (paperStrength > 0) {
        const pOuter = bestR + paperSpread * (0.35 + 0.85 * bristle)
        if (bestDist <= pOuter) {
          const pVal = smoothstep(pOuter, bestR * 0.4, bestDist) * paperStrength * (0.68 + 0.32 * fineBristle)
          if (pVal > paper[idx]) paper[idx] = pVal
        }
      }

      // 2) 5-Shade Sumi-e Ink with soft wet-bleed edge + authentic Feibai dry-brush hair splits
      const edgeR = bestR * (0.96 + 0.10 * bristle)
      if (bestDist <= edgeR + wetBleed) {
        // Core is deep 'tieu mac' (1.0), outer 1.4px bleeds through 'dam mac' charcoal gray
        let dens = smoothstep(edgeR + wetBleed, Math.max(0, edgeR - 1.1), bestDist) * inkWeight
        if (bestU > feibaiStart && bestR > 1.0) {
          const dry = smoothstep(feibaiStart, 0.97, bestU) * feibaiStrength
          // Carve parallel ivory-paper gaps between split wolf-hair bristles!
          if (fineBristle < dry * 0.72 && Math.abs(bestLat) < bestR * 0.82) {
            const keep = clamp((fineBristle / Math.max(0.05, dry * 0.72)) * 0.28, 0.03, 1.0)
            dens *= keep
            // Expose warm Xuan-paper fiber inside the feibai split!
            paper[idx] = Math.max(paper[idx], 0.84 * paperStrength)
          }
        }
        if (dens > targetField[idx]) targetField[idx] = dens
      }
    }
  }
}

// Carve / erase ink partially (e.g. for dragon scale highlights, open mouth gap, eye socket separation, or mist veil!)
export function eraseInkSoft(canvas, cx, cy, rx, ry, angleRad, strength = 0.7, addPaper = 0.4) {
  const { w, h, ink, paper } = canvas
  const cosA = Math.cos(angleRad), sinA = Math.sin(angleRad)
  const maxR = Math.max(rx, ry) + 2
  const x0 = Math.max(2, Math.floor(cx - maxR)), x1 = Math.min(w - 3, Math.ceil(cx + maxR))
  const y0 = Math.max(2, Math.floor(cy - maxR)), y1 = Math.min(h - 3, Math.ceil(cy + maxR))
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const dx = px - cx, dy = py - cy
      const lx = (dx * cosA + dy * sinA) / Math.max(0.5, rx)
      const ly = (-dx * sinA + dy * cosA) / Math.max(0.5, ry)
      const d = Math.hypot(lx, ly)
      if (d > 1.0) continue
      const f = smoothstep(1.0, 0.15, d)
      const idx = py * w + px
      ink[idx] *= 1 - clamp(f * strength, 0, 0.96)
      if (addPaper > 0) paper[idx] = Math.max(paper[idx], f * addPaper)
    }
  }
}

// Stamp organic sumi-e ink droplet or cinnabar brush dab into SumiCanvas
export function stampInkDab(canvas, cx, cy, rx, ry, angleRad, weight = 1.0, paperHalo = 0.55, isCinnabar = false, seed = 11) {
  const { w, h, paper, ink, cinnabar } = canvas
  const target = isCinnabar ? cinnabar : ink
  const cosA = Math.cos(angleRad), sinA = Math.sin(angleRad)
  const maxR = Math.max(rx, ry) + 4.5
  const x0 = Math.max(2, Math.floor(cx - maxR)), x1 = Math.min(w - 3, Math.ceil(cx + maxR))
  const y0 = Math.max(2, Math.floor(cy - maxR)), y1 = Math.min(h - 3, Math.ceil(cy + maxR))
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const dx = px - cx, dy = py - cy
      const lx = (dx * cosA + dy * sinA) / Math.max(0.45, rx)
      const ly = (-dx * sinA + dy * cosA) / Math.max(0.45, ry)
      const grain = vnoise2(px * 0.55, py * 0.55, seed)
      const d = Math.hypot(lx, ly) * (0.90 + 0.22 * grain)
      const idx = py * w + px
      if (paperHalo > 0 && d <= 1.65) {
        const pa = smoothstep(1.65, 0.7, d) * paperHalo
        if (pa > paper[idx]) paper[idx] = pa
      }
      if (d <= 1.08) {
        const ia = smoothstep(1.08, 0.45, d) * weight
        if (ia > target[idx]) target[idx] = ia
      }
    }
  }
}

// Stamp Song-dynasty sumi-e cloud wash ('Mac Van': soft turbulent ink-wash or ivory Xuan-paper mist)
export function stampSumiCloud(canvas, cx, cy, rx, ry, inkDensity, paperDensity, seed = 91) {
  const { w, h, paper, ink } = canvas
  const x0 = Math.max(2, Math.floor(cx - rx - 4)), x1 = Math.min(w - 3, Math.ceil(cx + rx + 4))
  const y0 = Math.max(2, Math.floor(cy - ry - 4)), y1 = Math.min(h - 3, Math.ceil(cy + ry + 4))
  for (let py = y0; py <= y1; py += 1) {
    for (let px = x0; px <= x1; px += 1) {
      const nx = (px - cx) / Math.max(1, rx)
      const ny = (py - cy) / Math.max(1, ry)
      const d = Math.hypot(nx, ny)
      if (d > 1.28) continue
      const n = fbm2(px * 0.06, py * 0.06, 3, seed)
      const f = smoothstep(1.20, 0.18, d + (n - 0.5) * 0.52)
      if (f <= 0.01) continue
      const idx = py * w + px
      if (paperDensity > 0) paper[idx] = Math.max(paper[idx], f * paperDensity)
      if (inkDensity > 0) ink[idx] = Math.max(ink[idx], f * inkDensity * (0.55 + 0.6 * n))
    }
  }
}

// Resolve SumiCanvas into final RGBA Uint8ClampedArray using authentic 5-Shade Sumi-e ('Mac Phan Ngu Sac'):
// 1. Warm Ivory Xuan-Paper dry-brush backing (#efe8d6 .. #dfd4bc)
// 2. Wet charcoal bleed ('dam mac' #4a4e58 -> 'trong mac' #23262e -> 'tieu mac' deep pine-soot #0b0d12)
// 3. Optional Cinnabar-Vermilion seal ink (#c6271d .. #df3a2c)
export function resolveSumiCanvas(canvas, globalAlpha = 1.0, seed = 1) {
  const { w, h, paper, ink, cinnabar } = canvas
  const out = new Uint8ClampedArray(w * h * 4)

  for (let py = 2; py < h - 2; py += 1) {
    for (let px = 2; px < w - 2; px += 1) {
      const idx = py * w + px
      const p = clamp(paper[idx], 0, 1)
      const k = clamp(ink[idx], 0, 1)
      const c = clamp(cinnabar[idx], 0, 1)
      if (p <= 0.005 && k <= 0.005 && c <= 0.005) continue

      const tex = fbm2(px * 0.17, py * 0.17, 2, seed)

      // Pass 1: Warm Ivory Xuan-Paper wash backing
      if (p > 0.005) {
        const pr = Math.round(233 + 8 * tex)
        const pg = Math.round(225 + 8 * tex)
        const pb = Math.round(206 + 9 * tex)
        blendOver(out, w, h, px, py, pr, pg, pb, p * globalAlpha)
      }

      // Pass 2: 5-Shade Sumi-e Ink (graduating smoothly from misty charcoal wash to deep pine-soot black)
      if (k > 0.005) {
        // Dam mac (light wash ~68..76) -> Trong mac (~28..34) -> Tieu mac (~10..15)
        const deep = smoothstep(0.22, 0.85, k)
        const baseLuma = Math.round(74 * (1 - deep) + (10 + 7 * (1 - tex)) * deep)
        const ir = baseLuma
        const ig = baseLuma + 1
        const ib = baseLuma + 4
        const ia = clamp(k * 1.08, 0, 1) * globalAlpha
        blendOver(out, w, h, px, py, ir, ig, ib, ia)
      }

      // Pass 3: Cinnabar-Vermilion Acupoint / Seal Ink
      if (c > 0.005) {
        const core = smoothstep(0.3, 0.95, c)
        const cr = Math.round(176 + 44 * core - 10 * (1 - tex))
        const cg = Math.round(28 + 16 * core)
        const cb = Math.round(20 + 10 * core)
        blendOver(out, w, h, px, py, cr, cg, cb, clamp(c * 1.1, 0, 1) * globalAlpha)
      }
    }
  }
  return out
}

export function svgPathToPolygon(dStr, transformPt) {
  const tokens = dStr.match(/[MLQCZ]|-?\d+(?:\.\d+)?/g) || []
  const polys = []
  let curr = []
  let i = 0
  let cx = 0, cy = 0, sx = 0, sy = 0
  while (i < tokens.length) {
    const cmd = tokens[i++]
    if (cmd === 'M') {
      if (curr.length >= 3) polys.push(curr)
      cx = Number(tokens[i++]); cy = Number(tokens[i++])
      sx = cx; sy = cy
      curr = [transformPt(cx, cy)]
    } else if (cmd === 'L') {
      cx = Number(tokens[i++]); cy = Number(tokens[i++])
      curr.push(transformPt(cx, cy))
    } else if (cmd === 'Q') {
      const qx = Number(tokens[i++]), qy = Number(tokens[i++])
      const ex = Number(tokens[i++]), ey = Number(tokens[i++])
      for (let s = 1; s <= 8; s += 1) {
        const t = s / 8, mt = 1 - t
        curr.push(transformPt(mt * mt * cx + 2 * mt * t * qx + t * t * ex, mt * mt * cy + 2 * mt * t * qy + t * t * ey))
      }
      cx = ex; cy = ey
    } else if (cmd === 'C') {
      const c1x = Number(tokens[i++]), c1y = Number(tokens[i++])
      const c2x = Number(tokens[i++]), c2y = Number(tokens[i++])
      const ex = Number(tokens[i++]), ey = Number(tokens[i++])
      for (let s = 1; s <= 10; s += 1) {
        const t = s / 10, mt = 1 - t
        curr.push(transformPt(
          mt * mt * mt * cx + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * ex,
          mt * mt * mt * cy + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * ey,
        ))
      }
      cx = ex; cy = ey
    } else if (cmd === 'Z') {
      curr.push(transformPt(sx, sy))
      if (curr.length >= 3) polys.push(curr)
      curr = []
    }
  }
  if (curr.length >= 3) polys.push(curr)
  return polys
}

export function rasterizeHanziStrokeMask(w, h, polys, medianPts, progress01 = 1.0) {
  const mask = new Float32Array(w * h)
  let cum = null
  let maxArc = Infinity
  let tipPt = null
  if (medianPts && medianPts.length >= 2) {
    cum = [0]
    for (let i = 1; i < medianPts.length; i += 1) {
      cum.push(cum[i - 1] + Math.hypot(medianPts[i][0] - medianPts[i - 1][0], medianPts[i][1] - medianPts[i - 1][1]))
    }
    const totalLen = Math.max(1e-4, cum[cum.length - 1])
    if (progress01 < 0.999) {
      maxArc = totalLen * clamp(progress01, 0, 1)
      for (let i = 0; i < cum.length - 1; i += 1) {
        if (maxArc <= cum[i + 1] || i === cum.length - 2) {
          const segT = clamp((maxArc - cum[i]) / Math.max(1e-5, cum[i + 1] - cum[i]), 0, 1)
          tipPt = [
            medianPts[i][0] + (medianPts[i + 1][0] - medianPts[i][0]) * segT,
            medianPts[i][1] + (medianPts[i + 1][1] - medianPts[i][1]) * segT,
          ]
          break
        }
      }
    } else {
      tipPt = medianPts[medianPts.length - 1]
    }
  }

  const subOffsets = [0.25, 0.75]
  for (let py = 2; py < h - 2; py += 1) {
    for (const oy of subOffsets) {
      const sy = py + oy
      const xHits = []
      for (const poly of polys) {
        for (let i = 0; i < poly.length - 1; i += 1) {
          const p0 = poly[i], p1 = poly[i + 1]
          if ((p0[1] <= sy && p1[1] > sy) || (p1[1] <= sy && p0[1] > sy)) {
            const t = (sy - p0[1]) / (p1[1] - p0[1])
            xHits.push(p0[0] + t * (p1[0] - p0[0]))
          }
        }
      }
      if (xHits.length < 2) continue
      xHits.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xHits.length; k += 2) {
        const xa = Math.max(2, Math.floor(xHits[k]))
        const xb = Math.min(w - 3, Math.ceil(xHits[k + 1]))
        for (let px = xa; px <= xb; px += 1) {
          for (const ox of subOffsets) {
            const sx = px + ox
            if (sx >= xHits[k] && sx <= xHits[k + 1]) mask[py * w + px] += 0.25
          }
        }
      }
    }
  }

  if (progress01 < 0.999 && medianPts && medianPts.length >= 2 && cum) {
    for (let py = 2; py < h - 2; py += 1) {
      for (let px = 2; px < w - 2; px += 1) {
        const idx = py * w + px
        if (mask[idx] <= 0) continue
        let bestD2 = Infinity
        let bestArc = 0
        for (let i = 0; i < medianPts.length - 1; i += 1) {
          const ax = medianPts[i][0], ay = medianPts[i][1]
          const vx = medianPts[i + 1][0] - ax, vy = medianPts[i + 1][1] - ay
          const l2 = vx * vx + vy * vy
          const t = l2 > 1e-6 ? clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1) : 0
          const dx = px - (ax + vx * t), dy = py - (ay + vy * t)
          const d2 = dx * dx + dy * dy
          if (d2 < bestD2) {
            bestD2 = d2
            bestArc = cum[i] + t * (cum[i + 1] - cum[i])
          }
        }
        mask[idx] *= smoothstep(maxArc + 2.4, maxArc - 1.2, bestArc)
      }
    }
  }
  return { mask, tipPt }
}

export function renderCalligraphyCharCell(cellW, cellH, charData, revealFraction, isNewlyCompleted, seed = 1) {
  const canvas = createSumiCanvas(cellW, cellH)
  const strokes = charData.strokes || charData.s
  const medians = charData.medians || charData.m
  const pad = 10
  const availW = cellW - pad * 2
  const availH = cellH - pad * 2

  const transformPt = (hx, hy) => {
    const nx = hx / 1024
    const ny = (900 - hy) / 1024
    const slantedX = nx - (ny - 0.5) * 0.085
    const tiltedY = ny - (nx - 0.5) * 0.045
    return [pad + slantedX * availW, pad + tiltedY * availH]
  }

  const transformedMedians = medians.map((m) => m.map(([mx, my]) => transformPt(mx, my)))
  const strokeLens = transformedMedians.map((pts) => {
    let len = 0
    for (let i = 1; i < pts.length; i += 1) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    return Math.max(4, len)
  })
  const totalCharLen = strokeLens.reduce((a, b) => a + b, 0)
  const targetLen = totalCharLen * clamp(revealFraction, 0, 1)

  let activeTip = null
  let acc = 0

  for (let s = 0; s < strokes.length; s += 1) {
    const sLen = strokeLens[s]
    if (acc >= targetLen) break
    const localProg = clamp((targetLen - acc) / sLen, 0, 1)
    const polys = svgPathToPolygon(strokes[s], transformPt)
    const { mask, tipPt } = rasterizeHanziStrokeMask(cellW, cellH, polys, transformedMedians[s], localProg)
    for (let k = 0; k < mask.length; k += 1) {
      if (mask[k] > canvas.ink[k]) canvas.ink[k] = mask[k]
    }
    if (localProg < 0.999 && tipPt) activeTip = tipPt
    else if (s === strokes.length - 1 && revealFraction < 0.999) activeTip = tipPt
    acc += sLen
  }

  // Soft fibrous Xuan-paper brush-wash halo behind the entire character (wide soft frayed wash, NOT a sharp sticker line!)
  const haloR = 5
  for (let py = 2; py < cellH - 2; py += 1) {
    for (let px = 2; px < cellW - 2; px += 1) {
      let maxNear = 0
      for (let dy = -haloR; dy <= haloR; dy += 1) {
        const yy = py + dy
        if (yy < 0 || yy >= cellH) continue
        for (let dx = -haloR; dx <= haloR; dx += 1) {
          const xx = px + dx
          if (xx < 0 || xx >= cellW) continue
          const d = Math.hypot(dx, dy)
          if (d > haloR + 0.5) continue
          const v = canvas.ink[yy * cellW + xx] * smoothstep(haloR + 0.5, 0.5, d)
          if (v > maxNear) maxNear = v
        }
      }
      if (maxNear > 0.015) {
        const fiber = vnoise2(px * 0.48, py * 0.19, seed + 19)
        canvas.paper[py * cellW + px] = Math.max(canvas.paper[py * cellW + px], clamp(maxNear * (0.62 + 0.40 * fiber), 0, 0.86))
      }
    }
  }

  // Subtle internal feibai dry-brush texture inside thick strokes
  for (let py = 2; py < cellH - 2; py += 1) {
    for (let px = 2; px < cellW - 2; px += 1) {
      const idx = py * cellW + px
      if (canvas.ink[idx] > 0.85) {
        const streak = vnoise2(px * 0.45 + py * 0.2, py * 0.9, seed + 71)
        if (streak < 0.14) canvas.ink[idx] *= 0.68
      }
    }
  }

  if (activeTip && revealFraction < 0.995) {
    stampInkDab(canvas, activeTip[0], activeTip[1], 3.0, 3.0, 0, 0.92, 0.7, true, seed + 3)
  }
  if (isNewlyCompleted) {
    const lastMed = transformedMedians[transformedMedians.length - 1]
    const endPt = lastMed[lastMed.length - 1]
    stampInkDab(canvas, clamp(endPt[0] + 4, 6, cellW - 7), clamp(endPt[1] + 3, 6, cellH - 7), 2.1, 1.3, 0.6, 0.95, 0.5, false, seed + 9)
    stampInkDab(canvas, clamp(endPt[0] - 5, 6, cellW - 7), clamp(endPt[1] + 4, 6, cellH - 7), 1.5, 1.1, -0.4, 0.85, 0.45, false, seed + 11)
  }

  return resolveSumiCanvas(canvas, 1.0, seed)
}
