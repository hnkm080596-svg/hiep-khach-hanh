// Pure 60 FPS Canvas 2D golden spiral particle vortex renderer for Chapter 4 Ngu Khi Quy Tang:
// Draws 5 independent fine cosmic gold-dust spiral vortexes inside the torso with zero connecting wires.

import type { OrganId } from '@/core/body/BodyMeridiansV3'

export interface NguKhiSpiralOrganInput {
  readonly id: OrganId
  readonly xPct: number
  readonly yPct: number
  readonly rank: number
}

export interface NguKhiSpiralPulse {
  readonly organId: OrganId
  readonly progress: number
}

interface SpiralMote {
  readonly organId: OrganId
  readonly cx: number
  readonly cy: number
  readonly intensity: number
  readonly phase: number
  readonly speed: number
  readonly armOffset: number
  readonly angleJitter: number
  readonly twistRad: number
  readonly spinRate: number
  readonly minR: number
  readonly maxR: number
  readonly rScatter: number
  readonly radiusPx: number
  readonly alphaWeight: number
  readonly paletteIdx: 0 | 1 | 2
}

interface SpiralStar {
  readonly organId: OrganId
  readonly cx: number
  readonly cy: number
  readonly intensity: number
  readonly phase: number
  readonly speed: number
  readonly armOffset: number
  readonly twistRad: number
  readonly spinRate: number
  readonly minR: number
  readonly maxR: number
  readonly sizePx: number
  readonly rotRad: number
  readonly paletteIdx: 0 | 1 | 2
}

interface OrganCoreAura {
  readonly organId: OrganId
  readonly cx: number
  readonly cy: number
  readonly minR: number
  readonly maxR: number
  readonly auraRadiusPx: number
  readonly coreRadiusPx: number
  readonly armCount: number
  readonly twistRad: number
  readonly spinRate: number
  readonly baseAngle: number
  readonly intensity: number
  readonly isHeart: boolean
}

export interface NguKhiSpiralState {
  readonly width: number
  readonly height: number
  readonly scale: number
  readonly auras: readonly OrganCoreAura[]
  readonly motes: readonly SpiralMote[]
  readonly stars: readonly SpiralStar[]
}

const TWO_PI = Math.PI * 2
const PALETTE_RGB: readonly [string, string, string] = ['255, 226, 138', '238, 178, 66', '255, 244, 208']

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function heartbeatBoost(timeSec: number): number {
  const phase = (timeSec * 0.92) % 1
  const beat1 = Math.exp(-Math.pow((phase - 0.14) / 0.08, 2))
  const beat2 = 0.6 * Math.exp(-Math.pow((phase - 0.33) / 0.09, 2))
  return 1 + 0.12 * (beat1 + beat2)
}

export function createNguKhiSpiralState(
  width: number,
  height: number,
  organs: readonly NguKhiSpiralOrganInput[],
): NguKhiSpiralState {
  const safeW = Math.max(160, width)
  const safeH = Math.max(160, height)
  const scale = Math.min(safeW, safeH) / 402
  const auras: OrganCoreAura[] = []
  const motes: SpiralMote[] = []
  const stars: SpiralStar[] = []

  organs.forEach((organ, organIdx) => {
    const rank = Math.max(0, Math.min(9, Math.trunc(organ.rank)))
    if (rank < 1) return

    const rng = mulberry32(0x51a9d3 + organIdx * 1009 + rank * 37)
    const cx = (organ.xPct / 100) * safeW
    const cy = (organ.yPct / 100) * safeH
    const isHeart = organ.id === 'tam'
    const rankFrac = rank / 9
    const radiusScale = (0.72 + rankFrac * 0.28) * (isHeart ? 1.1 : 1.0)
    const intensity = 0.48 + rankFrac * 0.52
    const armCount = 2
    const minR = 1.6 * scale * radiusScale
    const maxR = 18.2 * scale * radiusScale
    const twistRad = 3.55
    const spinRate = 0.78 + rankFrac * 0.36
    const baseAngle = organIdx * 1.15 + rng() * 0.5

    auras.push({
      organId: organ.id,
      cx,
      cy,
      minR,
      maxR,
      auraRadiusPx: maxR * 1.38,
      coreRadiusPx: (3.6 + rankFrac * 1.6) * scale * (isHeart ? 1.12 : 1.0),
      armCount,
      twistRad,
      spinRate,
      baseAngle,
      intensity,
      isHeart,
    })

    const moteCount = 28 + Math.round(rank * 3.2)
    for (let i = 0; i < moteCount; i += 1) {
      const armIdx = i % armCount
      const ambient = i % 5 === 0
      const roll = rng()
      motes.push({
        organId: organ.id,
        cx,
        cy,
        intensity,
        phase: (i + rng() * 0.75) / moteCount,
        speed: 0.13 + rng() * 0.08,
        armOffset: baseAngle + (armIdx / armCount) * TWO_PI + (ambient ? (rng() - 0.5) * 1.1 : 0),
        angleJitter: ambient ? (rng() - 0.5) * 0.75 : (rng() - 0.5) * 0.34,
        twistRad,
        spinRate,
        minR,
        maxR: maxR * (ambient ? 1.08 : 1.0),
        rScatter: (rng() - 0.5) * (ambient ? 4.2 : 2.6) * scale,
        radiusPx: (0.42 + rng() * 0.72) * scale,
        alphaWeight: ambient ? 0.58 : 0.72 + rng() * 0.28,
        paletteIdx: roll < 0.44 ? 0 : roll < 0.78 ? 1 : 2,
      })
    }

    const starCount = 3 + Math.floor(rank / 3)
    for (let i = 0; i < starCount; i += 1) {
      const armIdx = i % armCount
      stars.push({
        organId: organ.id,
        cx,
        cy,
        intensity,
        phase: (i + 0.2 + rng() * 0.5) / starCount,
        speed: 0.12 + rng() * 0.07,
        armOffset: baseAngle + (armIdx / armCount) * TWO_PI + (rng() - 0.5) * 0.26,
        twistRad,
        spinRate,
        minR: minR * 1.4,
        maxR: maxR * 0.88,
        sizePx: (1.25 + rng() * 1.05) * scale,
        rotRad: (rng() - 0.5) * 0.6,
        paletteIdx: i % 2 === 0 ? 2 : 0,
      })
    }
  })

  return { width: safeW, height: safeH, scale, auras, motes, stars }
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.beginPath()
  for (let i = 0; i < 8; i += 1) {
    const rad = i % 2 === 0 ? r : r * 0.24
    const ang = (i * Math.PI) / 4
    const px = Math.cos(ang) * rad
    const py = Math.sin(ang) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawDustArmPass(
  ctx: CanvasRenderingContext2D,
  aura: OrganCoreAura,
  timeSec: number,
  widthBase: number,
  alphaBase: number,
  rgb: string,
): void {
  const segments = 16
  ctx.lineCap = 'round'
  for (let arm = 0; arm < aura.armCount; arm += 1) {
    const armOffset = aura.baseAngle + (arm / aura.armCount) * TWO_PI
    for (let s = 0; s < segments; s += 1) {
      const f0 = s / segments
      const f1 = (s + 1) / segments
      const r0 = aura.minR + (aura.maxR - aura.minR) * Math.pow(f0, 0.88)
      const r1 = aura.minR + (aura.maxR - aura.minR) * Math.pow(f1, 0.88)
      const t0 = armOffset + timeSec * aura.spinRate - f0 * aura.twistRad
      const t1 = armOffset + timeSec * aura.spinRate - f1 * aura.twistRad
      const taper = (1 - f0) * (1 - f0 * 0.45)
      ctx.strokeStyle = `rgba(${rgb}, ${(taper * alphaBase).toFixed(3)})`
      ctx.lineWidth = Math.max(0.4, widthBase * (1 - f0 * 0.72))
      ctx.beginPath()
      ctx.moveTo(aura.cx + Math.cos(t0) * r0, aura.cy + Math.sin(t0) * r0)
      ctx.lineTo(aura.cx + Math.cos(t1) * r1, aura.cy + Math.sin(t1) * r1)
      ctx.stroke()
    }
  }
}

function drawVortexCoreAndArms(
  ctx: CanvasRenderingContext2D,
  aura: OrganCoreAura,
  timeSec: number,
  scale: number,
  pulseBoost: number,
): void {
  const beat = aura.isHeart ? heartbeatBoost(timeSec) : 1
  const flare = Math.min(1.5, beat + pulseBoost * 0.5)
  const auraR = aura.auraRadiusPx * (1 + pulseBoost * 0.3)
  const grad = ctx.createRadialGradient(aura.cx, aura.cy, 0, aura.cx, aura.cy, auraR)
  grad.addColorStop(0, `rgba(255, 240, 184, ${Math.min(0.55, 0.28 * aura.intensity * flare).toFixed(3)})`)
  grad.addColorStop(0.28, `rgba(246, 198, 86, ${Math.min(0.28, 0.14 * aura.intensity * flare).toFixed(3)})`)
  grad.addColorStop(0.66, `rgba(218, 152, 46, ${(0.05 * aura.intensity * flare).toFixed(3)})`)
  grad.addColorStop(1, 'rgba(218, 152, 46, 0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(aura.cx, aura.cy, auraR, 0, TWO_PI)
  ctx.fill()

  const boostScale = 1 + pulseBoost * 0.35
  // Wide soft outer mist nebula followed by fine shimmering inner filament.
  drawDustArmPass(ctx, aura, timeSec, 4.4 * scale, 0.065 * aura.intensity * boostScale, '238, 182, 72')
  drawDustArmPass(ctx, aura, timeSec, 1.45 * scale, 0.13 * aura.intensity * boostScale, '255, 228, 146')

  // Warm soft luminous core.
  const coreGrad = ctx.createRadialGradient(aura.cx, aura.cy, 0, aura.cx, aura.cy, aura.coreRadiusPx * flare)
  coreGrad.addColorStop(0, `rgba(255, 250, 226, ${Math.min(0.9, 0.66 * aura.intensity * flare).toFixed(3)})`)
  coreGrad.addColorStop(0.45, `rgba(255, 214, 110, ${Math.min(0.6, 0.36 * aura.intensity * flare).toFixed(3)})`)
  coreGrad.addColorStop(1, 'rgba(240, 178, 64, 0)')
  ctx.fillStyle = coreGrad
  ctx.beginPath()
  ctx.arc(aura.cx, aura.cy, aura.coreRadiusPx * flare, 0, TWO_PI)
  ctx.fill()
}

export function renderNguKhiSpiralCanvas(
  ctx: CanvasRenderingContext2D,
  state: NguKhiSpiralState,
  timeSec: number,
  pulse?: NguKhiSpiralPulse | null,
): void {
  ctx.clearRect(0, 0, state.width, state.height)
  if (state.auras.length === 0) return

  const pulseValid = pulse && pulse.progress >= 0 && pulse.progress <= 1 ? pulse : null
  const pulseBell = pulseValid ? Math.sin(pulseValid.progress * Math.PI) : 0

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  for (const aura of state.auras) {
    const isPulsed = pulseValid?.organId === aura.organId
    const boost = isPulsed ? pulseBell : 0
    drawVortexCoreAndArms(ctx, aura, timeSec, state.scale, boost)

    if (isPulsed && pulseValid) {
      const rippleR = aura.maxR * (0.55 + pulseValid.progress * 0.9)
      const rippleAlpha = (1 - pulseValid.progress) * 0.36
      ctx.strokeStyle = `rgba(255, 232, 152, ${rippleAlpha.toFixed(3)})`
      ctx.lineWidth = Math.max(0.9, 1.5 * state.scale * (1 - pulseValid.progress * 0.6))
      ctx.beginPath()
      ctx.arc(aura.cx, aura.cy, rippleR, 0, TWO_PI)
      ctx.stroke()
    }
  }

  for (const mote of state.motes) {
    const u = (mote.phase + timeSec * mote.speed) % 1
    const lifeAlpha = smoothstep01(0, 0.22, u) * (1 - smoothstep01(0.75, 1, u))
    if (lifeAlpha <= 0.01) continue

    const radialFrac = 1 - u
    const r = Math.max(0.6, mote.minR + (mote.maxR - mote.minR) * Math.pow(radialFrac, 0.88) + mote.rScatter * radialFrac)
    const theta = mote.armOffset + timeSec * mote.spinRate - radialFrac * mote.twistRad + mote.angleJitter * (0.35 + 0.65 * radialFrac)
    const px = mote.cx + Math.cos(theta) * r
    const py = mote.cy + Math.sin(theta) * r
    const rgb = PALETTE_RGB[mote.paletteIdx]
    const boost = pulseValid?.organId === mote.organId ? 1 + pulseBell * 0.32 : 1
    const alpha = Math.min(0.88, lifeAlpha * mote.intensity * mote.alphaWeight * 0.82 * boost)

    ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`
    ctx.beginPath()
    ctx.arc(px, py, mote.radiusPx * (0.72 + 0.32 * (1 - u * 0.45)), 0, TWO_PI)
    ctx.fill()
  }

  for (const star of state.stars) {
    const u = (star.phase + timeSec * star.speed) % 1
    const lifeAlpha = smoothstep01(0, 0.24, u) * (1 - smoothstep01(0.72, 1, u))
    if (lifeAlpha <= 0.01) continue

    const radialFrac = 1 - u
    const r = star.minR + (star.maxR - star.minR) * Math.pow(radialFrac, 0.88)
    const theta = star.armOffset + timeSec * star.spinRate - radialFrac * star.twistRad
    const px = star.cx + Math.cos(theta) * r
    const py = star.cy + Math.sin(theta) * r
    const twinkle = 0.68 + 0.32 * Math.sin(timeSec * 3.6 + star.phase * 12)
    const alpha = Math.min(0.92, lifeAlpha * twinkle * star.intensity * 0.86)
    ctx.fillStyle = `rgba(${PALETTE_RGB[star.paletteIdx]}, ${alpha.toFixed(3)})`
    drawFourPointStar(ctx, px, py, star.sizePx, star.rotRad + timeSec * 0.9)
  }

  ctx.restore()
}
