// Deterministic 3D humanoid silhouette descriptors and zero-GC particle writers for
// Hero defeat disintegration (outward vortex shatter), arrival convergence (inward vortex assembly),
// and fast-travel departure swirl, conforming dynamically to standing, prone (die), and mounted silhouettes.

import type { InstancedParticleBuffers } from './ws3dTravelRespawnShaders'

export const MAX_PIXEL_MOTES = 360
export const MAX_ENERGY_STREAKS = 44
export const MAX_PIXEL_STARS = 36

import type * as THREE from 'three'

export interface HeroSpriteFrameAuraBinding {
  texture: THREE.Texture
  atlasWidthPx: number
  atlasHeightPx: number
  u0: number
  v0: number
  u1: number
  v1: number
  x0: number
  y0: number
  x1: number
  y1: number
  texelM: number
  worldX: number
  worldY: number
  worldZ: number
  rotX: number
  rotY: number
}

export interface HeroSilhouetteBounds {
  bottomY: number; topY: number; widthM: number
  spriteFrame?: HeroSpriteFrameAuraBinding
}
export const DEFAULT_HERO_SILHOUETTE_BOUNDS: HeroSilhouetteBounds = { bottomY: 0, topY: 1.50, widthM: 0.82 }

type Rgb3 = readonly [number, number, number]
type ColorRamp = readonly [Rgb3, Rgb3, Rgb3]
type BodySpan = { readonly baseY: number; readonly spanY: number; readonly widthM: number }

export interface MoteDescriptor {
  readonly axialV: number; readonly radialFrac: number; readonly bodyAngle: number; readonly isRim: boolean
  readonly keyNoise: number; readonly kind: 0 | 1 | 2; readonly paletteIdx: 0 | 1 | 2
  readonly liftScale: number; readonly radialBoost: number; readonly swirlDir: 1 | -1; readonly swirlFreq: number
  readonly seed: number; readonly sizeM: number; readonly outerAngle: number; readonly outerRadius: number
  readonly outerYOffset: number; readonly travelDurMs: number; readonly postSnapSpark: boolean
}
export interface StreakDescriptor {
  readonly angle: number; readonly axialV: number; readonly outerRadius: number
  readonly lengthM: number; readonly widthM: number; readonly phase: number
  readonly speedScale: number; readonly paletteIdx: 0 | 1 | 2; readonly swirlDir: 1 | -1
}
export interface StarDescriptor {
  readonly angle: number; readonly axialV: number; readonly radialFrac: number
  readonly outerRadius: number; readonly burstSpeed: number; readonly phase: number
  readonly sizeM: number; readonly rotRad: number; readonly paletteIdx: 0 | 1 | 2; readonly isBurst: boolean
}
export interface ParticleWriteMetrics {
  readonly motesWritten: number; readonly streaksWritten: number; readonly starsWritten: number; readonly meanRadiusM: number
}

const TWO_PI = Math.PI * 2
const WHITE_HOT: Rgb3 = [1.55, 1.66, 1.72]
const PEEL_PALETTES: readonly ColorRamp[] = [
  [[1.18, 1.68, 1.85], [0.38, 1.24, 1.50], [0.16, 0.72, 0.96]],
  [[1.65, 1.38, 0.68], [1.34, 0.82, 0.20], [0.85, 0.45, 0.10]],
  [[1.62, 1.70, 1.75], [0.82, 1.50, 1.62], [0.34, 1.05, 1.18]],
]
const REFORM_PALETTES: readonly ColorRamp[] = [
  [[1.22, 1.76, 1.56], [0.28, 1.34, 1.02], [0.12, 0.84, 0.62]],
  [[1.65, 1.42, 0.70], [1.36, 0.86, 0.22], [0.86, 0.48, 0.11]],
  [[1.62, 1.70, 1.68], [0.78, 1.56, 1.35], [0.30, 1.10, 0.88]],
]

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3)

export function heroContourRadiusM(axialV: number, widthM = DEFAULT_HERO_SILHOUETTE_BOUNDS.widthM): number {
  const v = clamp01(axialV)
  const widthScale = Math.max(0.65, Math.min(2.4, (Number.isFinite(widthM) ? widthM : 0.82) / 0.82))
  if (widthScale > 1.45) return (0.28 + Math.sin(v * Math.PI) * 0.08) * widthScale
  const base = v > 0.76
    ? 0.15 + Math.sin(((v - 0.76) / 0.24) * Math.PI) * 0.08
    : v >= 0.30
      ? 0.24 + Math.sin(((v - 0.30) / 0.46) * Math.PI * 0.88) * 0.10
      : 0.26 - (v / 0.30) * 0.05
  return base * widthScale
}

function resolveBodySpan(bounds: HeroSilhouetteBounds): BodySpan {
  const bottomY = Number.isFinite(bounds.bottomY) ? bounds.bottomY : 0
  const topY = Number.isFinite(bounds.topY) ? bounds.topY : 1.50
  const widthM = Number.isFinite(bounds.widthM) && bounds.widthM > 0.2 ? bounds.widthM : 0.82
  return { baseY: bottomY + 0.03, spanY: Math.max(0.35, topY - bottomY - 0.05), widthM }
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function buildMoteDescriptors(count = MAX_PIXEL_MOTES): readonly MoteDescriptor[] {
  const rng = createMulberry32(0x51a7c31b); const out: MoteDescriptor[] = []
  for (let i = 0; i < count; i += 1) {
    const axialV = Math.min(0.99, Math.max(0.01, (i + 0.2 + rng() * 0.6) / count))
    const radialFrac = 0.22 + 0.78 * Math.sqrt(rng()); const bodyAngle = rng() * TWO_PI; const isRim = radialFrac > 0.70
    const kindRoll = rng(); const kind: 0 | 1 | 2 = axialV < 0.24 && kindRoll < 0.34 ? 2 : kindRoll < 0.40 ? 1 : 0
    const palRoll = rng(); const paletteIdx: 0 | 1 | 2 = palRoll < 0.50 ? 0 : palRoll < 0.78 ? 1 : 2
    const swirlDir: 1 | -1 = rng() < 0.5 ? 1 : -1
    out.push({
      axialV, radialFrac, bodyAngle, isRim, keyNoise: 0.11 * (rng() - 0.5) + 0.035 * Math.sin(bodyAngle * 3.0) - (isRim ? 0.025 : 0),
      kind, paletteIdx, liftScale: 0.62 + rng() * 0.82, radialBoost: rng(), swirlDir, swirlFreq: 0.65 + rng() * 0.9, seed: rng() * 100,
      sizeM: kind === 1 ? 0.038 + rng() * 0.024 : 0.044 + rng() * 0.030, outerAngle: bodyAngle + swirlDir * (1.55 + rng() * 1.95),
      outerRadius: 1.15 + rng() * 1.55, outerYOffset: (rng() - 0.36) * 1.32, travelDurMs: 420 + rng() * 250, postSnapSpark: rng() < 0.20,
    })
  }
  return out
}

export function buildStreakDescriptors(count = MAX_ENERGY_STREAKS): readonly StreakDescriptor[] {
  const rng = createMulberry32(0x7c3e91a5); const out: StreakDescriptor[] = []
  for (let i = 0; i < count; i += 1) {
    const palRoll = rng()
    out.push({
      angle: (i / count) * TWO_PI + (rng() - 0.5) * 0.25, axialV: 0.06 + rng() * 0.88,
      outerRadius: 1.30 + rng() * 1.40, lengthM: 0.28 + rng() * 0.34, widthM: 0.028 + rng() * 0.018,
      phase: rng(), speedScale: 0.85 + rng() * 0.45, paletteIdx: palRoll < 0.52 ? 0 : palRoll < 0.78 ? 1 : 2, swirlDir: i % 2 === 0 ? 1 : -1,
    })
  }
  return out
}

export function buildStarDescriptors(count = MAX_PIXEL_STARS): readonly StarDescriptor[] {
  const rng = createMulberry32(0x3a94d2f7); const out: StarDescriptor[] = []
  for (let i = 0; i < count; i += 1) {
    const palRoll = rng()
    out.push({
      angle: (i / count) * TWO_PI + (rng() - 0.5) * 0.3, axialV: 0.08 + rng() * 0.88, radialFrac: 0.65 + rng() * 0.45,
      outerRadius: 0.95 + rng() * 1.25, burstSpeed: 0.80 + rng() * 1.15, phase: rng(), sizeM: 0.068 + rng() * 0.044,
      rotRad: (rng() - 0.5) * 0.18, paletteIdx: palRoll < 0.45 ? 0 : palRoll < 0.75 ? 1 : 2, isBurst: i < 14,
    })
  }
  return out
}

function writeRgbRamp(out: Float32Array, idx3: number, ramp: ColorRamp, cool01: number, whiteHot01: number): void {
  const c = clamp01(cool01); const w = clamp01(whiteHot01)
  const a = c < 0.5 ? ramp[0] : ramp[1]; const b = c < 0.5 ? ramp[1] : ramp[2]
  const f = c < 0.5 ? c * 2 : (c - 0.5) * 2
  out[idx3] = lerp(lerp(a[0], b[0], f), WHITE_HOT[0], w)
  out[idx3 + 1] = lerp(lerp(a[1], b[1], f), WHITE_HOT[1], w)
  out[idx3 + 2] = lerp(lerp(a[2], b[2], f), WHITE_HOT[2], w)
}

function writeInstanceQuad(
  buf: InstancedParticleBuffers, idx: number, ox: number, oy: number, oz: number,
  vx: number, vy: number, vz: number, ramp: ColorRamp, cool01: number, whiteHot: number,
  p0: number, p1: number, p2: number, p3: number,
): void {
  const o3 = idx * 3; const p4 = idx * 4
  buf.offsetArr[o3] = ox; buf.offsetArr[o3 + 1] = oy; buf.offsetArr[o3 + 2] = oz
  if (buf.velArr) { buf.velArr[o3] = vx; buf.velArr[o3 + 1] = vy; buf.velArr[o3 + 2] = vz }
  writeRgbRamp(buf.colorArr, o3, ramp, cool01, whiteHot)
  buf.paramsArr[p4] = p0; buf.paramsArr[p4 + 1] = p1; buf.paramsArr[p4 + 2] = p2; buf.paramsArr[p4 + 3] = p3
}

function resolveReformRamp(paletteIdx: 0 | 1 | 2, isHomeOrRelay: boolean, idx: number, mod: number): ColorRamp {
  return REFORM_PALETTES[isHomeOrRelay && paletteIdx === 0 && idx % mod === 0 ? 1 : paletteIdx]!
}

function resolvePreReleaseAlpha(m: MoteDescriptor, t: number, timeSec: number, releaseMs: number): number {
  if (t < 220 && m.isRim) {
    const k = t / 220
    return Math.sin(m.seed * 17.3 + Math.floor(timeSec * 24) * 3.7) > 0.62 - 0.46 * k * k ? 0.88 * k : 0
  }
  const preWin = releaseMs - t
  return t >= 290 && preWin < 65 ? (1 - preWin / 65) * 0.92 : 0
}

function writeDetachedPeelMote(
  buf: InstancedParticleBuffers, idx: number, m: MoteDescriptor,
  bodyRadius: number, bodyY: number, ageSec: number, life01: number, alpha: number, timeSec: number,
): number {
  const ramp = PEEL_PALETTES[m.paletteIdx]!
  const whiteHot = ageSec < 0.06 ? 1 - ageSec / 0.06 : m.kind === 0 && Math.sin(timeSec * 21 + m.seed) > 0.84 ? 0.50 : 0
  if (m.kind === 2) {
    const outR = bodyRadius + ageSec * (0.50 + m.radialBoost * 0.50)
    const cosA = Math.cos(m.bodyAngle); const sinA = Math.sin(m.bodyAngle)
    const rawY = bodyY + ageSec * 0.72 - 2.2 * ageSec * ageSec
    const oy = rawY < 0.035 ? 0.035 + Math.abs(rawY - 0.035) * 0.24 : rawY
    writeInstanceQuad(buf, idx, cosA * outR, oy, sinA * outR, cosA * 0.45, rawY < 0.035 ? 0.2 : 0.72 - 4.4 * ageSec, sinA * 0.45, ramp, life01, whiteHot, m.sizeM * (1.04 - life01 * 0.36), alpha, 0, ageSec < 0.08 ? 0.14 : 0)
    return outR
  }
  const rad = bodyRadius + easeOutCubic(Math.min(1, ageSec * 1.5)) * ((m.kind === 1 ? 0.34 : 0.48) + m.radialBoost * (m.kind === 1 ? 0.58 : 0.98))
  const ang = m.bodyAngle + m.swirlDir * ageSec * (2.5 + m.swirlFreq * 1.4)
  const cosA = Math.cos(ang); const sinA = Math.sin(ang)
  const effR = rad + Math.sin(timeSec * 5.2 + m.seed) * 0.07 * Math.min(1, ageSec * 3.5)
  const riseRate = (m.kind === 1 ? 0.98 : 1.32) * m.liftScale
  const angVel = m.swirlDir * (2.5 + m.swirlFreq * 1.4) * rad
  const stretch = m.kind === 0 && m.radialBoost > 0.42 ? 0.54 * Math.min(1, ageSec * 4.2) : 0
  writeInstanceQuad(buf, idx, cosA * effR, bodyY + ageSec * riseRate + 0.45 * ageSec * ageSec, sinA * effR, -sinA * angVel + cosA * 0.55, riseRate + 0.90 * ageSec, cosA * angVel + sinA * 0.55, ramp, life01, whiteHot, m.sizeM * (1.02 - life01 * 0.36), alpha, stretch, ageSec < 0.07 ? 0.14 : 0)
  return Math.abs(effR)
}

function writeDisintegrateMotesPass(
  t: number, timeSec: number, tailFade: number, span: BodySpan, motes: readonly MoteDescriptor[], buf: InstancedParticleBuffers,
): { readonly written: number; readonly radiusSum: number } {
  let written = 0; let radiusSum = 0
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i]!; const bodyR = heroContourRadiusM(m.axialV, span.widthM) * m.radialFrac
    const bodyY = span.baseY + m.axialV * span.spanY; const releaseMs = 300 + clamp01(1 - m.axialV + m.keyNoise) * 660
    if (t < releaseMs) {
      const alpha = resolvePreReleaseAlpha(m, t, timeSec, releaseMs)
      if (alpha <= 0.01) continue
      writeInstanceQuad(buf, written, Math.cos(m.bodyAngle) * bodyR, bodyY, Math.sin(m.bodyAngle) * bodyR, 0, 1, 0, PEEL_PALETTES[m.paletteIdx]!, 0, 0.72, m.sizeM * 0.95, alpha, 0, 0.14)
      radiusSum += bodyR; written += 1; continue
    }
    const ageSec = (t - releaseMs) * 0.001
    const maxLifeSec = (m.kind === 1 ? 0.34 : m.kind === 2 ? 0.52 : 0.62) + m.radialBoost * (m.kind === 1 ? 0.14 : m.kind === 2 ? 0.22 : 0.32)
    if (ageSec >= maxLifeSec) continue
    const life01 = ageSec / maxLifeSec; const alpha = (life01 > 0.66 ? (1 - life01) / 0.34 : 1) * tailFade * 0.94
    if (alpha <= 0.01) continue
    radiusSum += writeDetachedPeelMote(buf, written, m, bodyR, bodyY, ageSec, life01, alpha, timeSec); written += 1
  }
  return { written, radiusSum }
}

function writeDisintegrateStreaksPass(t: number, span: BodySpan, streaks: readonly StreakDescriptor[], buf: InstancedParticleBuffers): number {
  if (t >= 260) return 0
  const env = clamp01(t / 70) * clamp01((260 - t) / 70); const midY = span.baseY + span.spanY * 0.52; let written = 0
  for (let i = 0; i < 28; i += 1) {
    const s = streaks[i]!; const cycle = ((t * 0.0042 * s.speedScale) + s.phase) % 1; const alpha = Math.sin(cycle * Math.PI) * env * 0.88
    if (alpha <= 0.01) continue
    const rad = lerp(Math.max(s.outerRadius * 0.72, span.widthM * 0.85), 0.16, easeOutCubic(cycle))
    const y = lerp(span.baseY + s.axialV * span.spanY, midY, easeOutCubic(cycle)); const cosA = Math.cos(s.angle); const sinA = Math.sin(s.angle)
    writeInstanceQuad(buf, written, cosA * rad, y, sinA * rad, -cosA * 1.8, (midY - y) * 1.5, -sinA * 1.8, PEEL_PALETTES[s.paletteIdx]!, 0.15, 0.30, s.widthM, s.lengthM * (0.72 + 0.40 * (1 - cycle)), alpha, 0.08)
    written += 1
  }
  return written
}

function writeDisintegrateStarsPass(t: number, timeSec: number, tailFade: number, span: BodySpan, stars: readonly StarDescriptor[], buf: InstancedParticleBuffers): number {
  const midY = span.baseY + span.spanY * 0.52; let written = 0
  for (let i = 0; i < stars.length; i += 1) {
    const s = stars[i]!; const burstOk = s.isBurst && t >= 220 && t <= 840
    const spawnMs = 300 + (1 - s.axialV) * 640; const riseOk = !s.isBurst && t >= spawnMs && t <= spawnMs + 640
    if (!burstOk && !riseOk) continue
    const u = burstOk ? (t - 220) / 620 : (t - spawnMs) / 640; const alpha = Math.sin(u * Math.PI) * (burstOk ? 0.88 : tailFade * 0.84)
    if (alpha <= 0.01) continue
    const bodyR = heroContourRadiusM(s.axialV, span.widthM) * s.radialFrac; const ang = burstOk ? s.angle : s.angle + u * 1.35
    const r = burstOk ? 0.12 + easeOutCubic(u) * s.burstSpeed * 0.72 : bodyR + u * 0.62
    const oy = burstOk ? midY + (s.axialV - 0.5) * (span.spanY * 0.42) + u * 0.55 : span.baseY + s.axialV * span.spanY + u * 0.92
    const size = burstOk ? s.sizeM * (1.12 - u * 0.42) : s.sizeM * (0.92 + 0.20 * Math.sin(timeSec * 18 + i))
    writeInstanceQuad(buf, written, Math.cos(ang) * r, oy, Math.sin(ang) * r, 0, 1, 0, PEEL_PALETTES[s.paletteIdx]!, 0.18, 0.35, size, alpha, s.rotRad, 0.12)
    written += 1
  }
  return written
}

export function writeDisintegrateParticles(
  t: number, timeSec: number, bounds: HeroSilhouetteBounds,
  motes: readonly MoteDescriptor[], streaks: readonly StreakDescriptor[], stars: readonly StarDescriptor[],
  moteBuf: InstancedParticleBuffers, streakBuf: InstancedParticleBuffers, starBuf: InstancedParticleBuffers,
): ParticleWriteMetrics {
  const span = resolveBodySpan(bounds)
  const tailFade = t > 1020 ? clamp01((1200 - t) / 180) : 1
  const m = writeDisintegrateMotesPass(t, timeSec, tailFade, span, motes, moteBuf)
  const streaksWritten = writeDisintegrateStreaksPass(t, span, streaks, streakBuf)
  const starsWritten = writeDisintegrateStarsPass(t, timeSec, tailFade, span, stars, starBuf)
  return { motesWritten: m.written, streaksWritten, starsWritten, meanRadiusM: m.written > 0 ? m.radiusSum / m.written : 0 }
}

function writeConvergingMote(
  buf: InstancedParticleBuffers, idx: number, m: MoteDescriptor,
  bodyRadius: number, bodyY: number, outerY: number, p: number, ramp: ColorRamp,
): number {
  const startR = Math.max(m.outerRadius, bodyRadius + 0.85)
  const rad = lerp(startR, bodyRadius, 1 - Math.pow(1 - p, 2.35))
  const ang = lerp(m.outerAngle, m.bodyAngle, Math.pow(p, 0.84))
  const cosA = Math.cos(ang); const sinA = Math.sin(ang)
  const dr = (bodyRadius - startR) * 2.35 * Math.pow(1 - p, 1.35)
  const dAng = (m.bodyAngle - m.outerAngle) * 0.84 * Math.pow(Math.max(0.05, p), -0.16)
  const stretch = m.kind === 0 && m.radialBoost > 0.38 ? (0.64 - 0.42 * p) * Math.min(1, p * 3.5) : 0
  const alpha = clamp01(p / 0.16) * (p > 0.86 ? 0.86 - (p - 0.86) * 1.4 : 0.90)
  writeInstanceQuad(
    buf, idx, cosA * rad, lerp(outerY, bodyY, Math.pow(p, 1.4)), sinA * rad,
    cosA * dr - sinA * rad * dAng, (bodyY - outerY) * 1.4 * Math.pow(Math.max(0.05, p), 0.4), sinA * dr + cosA * rad * dAng,
    ramp, 1 - p, p > 0.88 ? (p - 0.88) / 0.12 * 0.55 : 0, m.sizeM * (0.86 + 0.22 * p), alpha, stretch, p > 0.86 ? 0.12 : 0,
  )
  return rad
}

function writeArrivalMotesPass(
  t: number, total: number, isHomeOrRelay: boolean, span: BodySpan, motes: readonly MoteDescriptor[], buf: InstancedParticleBuffers,
): { readonly written: number; readonly radiusSum: number } {
  let written = 0; let radiusSum = 0
  for (let i = 0; i < motes.length; i += 1) {
    const m = motes[i]!; const snapMs = 300 + clamp01(m.axialV + m.keyNoise) * 820; const startMs = Math.max(0, snapMs - m.travelDurMs)
    if (t < startMs) continue
    const bodyR = heroContourRadiusM(m.axialV, span.widthM) * m.radialFrac; const bodyY = span.baseY + m.axialV * span.spanY
    const ramp = resolveReformRamp(m.paletteIdx, isHomeOrRelay, i, 3)
    if (t < snapMs) {
      const outerY = Math.max(0.08, Math.min(span.baseY + span.spanY + 0.95, bodyY + m.outerYOffset))
      radiusSum += writeConvergingMote(buf, written, m, bodyR, bodyY, outerY, clamp01((t - startMs) / Math.max(120, snapMs - startMs)), ramp)
      written += 1; continue
    }
    const postMs = t - snapMs; const postMaxMs = m.postSnapSpark ? Math.min(280, Math.max(100, total - snapMs)) : 60
    if (postMs >= postMaxMs) continue
    const u = postMs / postMaxMs; const spread = m.postSnapSpark ? 1 + u * 0.24 : 1
    writeInstanceQuad(buf, written, Math.cos(m.bodyAngle) * bodyR * spread, bodyY + (m.postSnapSpark ? u * 0.36 : u * 0.05), Math.sin(m.bodyAngle) * bodyR * spread, 0, 1, 0, ramp, u * 0.65, (1 - u) * 0.55, m.sizeM * (0.92 - u * 0.40), (1 - u) * 0.68, 0, 0.12)
    radiusSum += bodyR * spread; written += 1
  }
  return { written, radiusSum }
}

function writeArrivalStreaksPass(
  t: number, visualRingY: number, isHomeOrRelay: boolean, span: BodySpan, streaks: readonly StreakDescriptor[], buf: InstancedParticleBuffers,
): number {
  if (t >= 1140) return 0
  const env = clamp01(t / 120) * (t > 920 ? clamp01((1140 - t) / 220) : 1); let written = 0
  for (let i = 0; i < streaks.length; i += 1) {
    const s = streaks[i]!; const cycle = ((t * 0.0022 * s.speedScale) + s.phase) % 1; const alpha = Math.sin(cycle * Math.PI) * env * 0.86
    if (alpha <= 0.01) continue
    const rad = lerp(Math.max(s.outerRadius, span.widthM * 0.9), 0.20, Math.pow(cycle, 1.55))
    const ang = s.angle + s.swirlDir * (1 - cycle) * 1.15; const cosA = Math.cos(ang); const sinA = Math.sin(ang)
    const targetY = Math.max(span.baseY + 0.08, Math.min(span.baseY + span.spanY + 0.15, visualRingY + (s.axialV - 0.5) * 0.48))
    const startY = Math.max(0.10, Math.min(span.baseY + span.spanY + 0.85, targetY + (s.axialV - 0.35) * 0.78))
    writeInstanceQuad(buf, written, cosA * rad, lerp(startY, targetY, cycle), sinA * rad, -cosA * 2.4 + sinA * s.swirlDir * 1.1, (targetY - startY) * 1.6, -sinA * 2.4 - cosA * s.swirlDir * 1.1, resolveReformRamp(s.paletteIdx, isHomeOrRelay, i, 3), 1 - cycle, cycle > 0.72 ? 0.42 : 0.12, s.widthM, s.lengthM * (0.82 + 0.50 * cycle), alpha, 0.06)
    written += 1
  }
  return written
}

function writeArrivalStarsPass(
  t: number, total: number, timeSec: number, isHomeOrRelay: boolean, span: BodySpan, stars: readonly StarDescriptor[], buf: InstancedParticleBuffers,
): number {
  let written = 0
  if (t <= 1150) {
    const env = clamp01(t / 120) * (t > 940 ? clamp01((1150 - t) / 210) : 1)
    for (let i = 0; i < Math.min(20, stars.length); i += 1) {
      const s = stars[i]!; const u = ((t * 0.00145) + s.phase) % 1; const alpha = Math.sin(u * Math.PI) * env * 0.84
      if (alpha <= 0.01) continue
      const rad = lerp(s.outerRadius * 0.92, heroContourRadiusM(s.axialV, span.widthM) * s.radialFrac, Math.pow(u, 1.5))
      const ang = s.angle + (1 - u) * 1.30 * (i % 2 === 0 ? 1 : -1)
      const oy = lerp(span.baseY + s.axialV * (span.spanY + 0.35), span.baseY + s.axialV * span.spanY, u)
      writeInstanceQuad(buf, written, Math.cos(ang) * rad, oy, Math.sin(ang) * rad, 0, 1, 0, resolveReformRamp(s.paletteIdx, isHomeOrRelay, i, 2), 0.15, 0.38, s.sizeM * (0.82 + 0.38 * u), alpha, s.rotRad, 0.12)
      written += 1
    }
  }
  if (t >= 1090) {
    const u = clamp01((t - 1090) / Math.max(220, total - 1090)); const alpha = Math.sin(u * Math.PI) * 0.86
    for (let i = 20; alpha > 0.01 && i < stars.length; i += 1) {
      const s = stars[i]!; const r = heroContourRadiusM(s.axialV, span.widthM) * s.radialFrac + 0.12 + easeOutCubic(u) * 0.46
      const ang = s.angle + u * 0.65; const oy = span.baseY + 0.14 + s.axialV * span.spanY + u * 0.42
      const size = s.sizeM * (1.08 - u * 0.32 + 0.10 * Math.sin(timeSec * 16 + i))
      writeInstanceQuad(buf, written, Math.cos(ang) * r, oy, Math.sin(ang) * r, 0, 1, 0, resolveReformRamp(s.paletteIdx, isHomeOrRelay, i, 2), 0.15, 0.38, size, alpha, s.rotRad, 0.12)
      written += 1
    }
  }
  return written
}

export function writeArrivalParticles(
  t: number, total: number, timeSec: number, visualRingY: number, isHomeOrRelay: boolean, bounds: HeroSilhouetteBounds,
  motes: readonly MoteDescriptor[], streaks: readonly StreakDescriptor[], stars: readonly StarDescriptor[],
  moteBuf: InstancedParticleBuffers, streakBuf: InstancedParticleBuffers, starBuf: InstancedParticleBuffers,
): ParticleWriteMetrics {
  const span = resolveBodySpan(bounds)
  const m = writeArrivalMotesPass(t, total, isHomeOrRelay, span, motes, moteBuf)
  const streaksWritten = writeArrivalStreaksPass(t, visualRingY, isHomeOrRelay, span, streaks, streakBuf)
  const starsWritten = writeArrivalStarsPass(t, total, timeSec, isHomeOrRelay, span, stars, starBuf)
  return { motesWritten: m.written, streaksWritten, starsWritten, meanRadiusM: m.written > 0 ? m.radiusSum / m.written : 0 }
}

export function writeDepartureParticles(
  p: number, env: number, timeSec: number, bounds: HeroSilhouetteBounds,
  motes: readonly MoteDescriptor[], streaks: readonly StreakDescriptor[], stars: readonly StarDescriptor[],
  moteBuf: InstancedParticleBuffers, streakBuf: InstancedParticleBuffers, starBuf: InstancedParticleBuffers,
): ParticleWriteMetrics {
  const span = resolveBodySpan(bounds)
  const riseSpan = Math.max(1.85, span.spanY + 0.55)
  const radScale = Math.max(1, span.widthM / 0.82)
  let mWritten = 0; let radiusSum = 0; let sWritten = 0; let stWritten = 0
  for (let i = 0; i < motes.length; i += 2) {
    const m = motes[i]!; const cycle = (p * 1.35 * m.swirlFreq + m.axialV) % 1; const alpha = Math.sin(cycle * Math.PI) * env * 0.90
    if (alpha <= 0.01) continue
    const ang = m.bodyAngle + m.swirlDir * (timeSec * 4.2 + cycle * 2.1); const rad = lerp(0.48, 0.94, cycle) * (0.7 + 0.45 * m.radialBoost) * radScale
    writeInstanceQuad(moteBuf, mWritten, Math.cos(ang) * rad, span.baseY + cycle * riseSpan, Math.sin(ang) * rad, -Math.sin(ang) * m.swirlDir * 2.2, 2.5, Math.cos(ang) * m.swirlDir * 2.2, REFORM_PALETTES[m.paletteIdx]!, cycle * 0.65, cycle < 0.25 ? 0.48 : 0.1, m.sizeM * 0.95, alpha, m.radialBoost > 0.45 ? 0.52 : 0, 0)
    radiusSum += rad; mWritten += 1
  }
  for (let i = 0; i < 28; i += 1) {
    const s = streaks[i]!; const cycle = (p * 1.5 * s.speedScale + s.phase) % 1; const alpha = Math.sin(cycle * Math.PI) * env * 0.84
    if (alpha <= 0.01) continue
    const ang = s.angle + s.swirlDir * (timeSec * 4.6 + cycle * 1.8); const rad = lerp(0.55, 0.88, cycle) * radScale
    writeInstanceQuad(streakBuf, sWritten, Math.cos(ang) * rad, span.baseY + 0.06 + cycle * riseSpan, Math.sin(ang) * rad, -Math.sin(ang) * s.swirlDir * 2.5, 2.7, Math.cos(ang) * s.swirlDir * 2.5, REFORM_PALETTES[s.paletteIdx]!, cycle * 0.5, 0.22, s.widthM, s.lengthM * 0.88, alpha, 0.04)
    sWritten += 1
  }
  for (let i = 0; i < 18; i += 1) {
    const s = stars[i]!; const cycle = (p * 1.2 + s.phase) % 1; const alpha = Math.sin(cycle * Math.PI) * env * 0.86
    if (alpha <= 0.01) continue
    const ang = s.angle + timeSec * 2.6 * (i % 2 === 0 ? 1 : -1); const rad = 0.38 + heroContourRadiusM(s.axialV, span.widthM) * s.radialFrac + cycle * 0.45
    writeInstanceQuad(starBuf, stWritten, Math.cos(ang) * rad, span.baseY + 0.12 + cycle * riseSpan, Math.sin(ang) * rad, 0, 1, 0, REFORM_PALETTES[s.paletteIdx]!, 0.15, 0.35, s.sizeM, alpha, s.rotRad, 0.08)
    stWritten += 1
  }
  return { motesWritten: mWritten, streaksWritten: sWritten, starsWritten: stWritten, meanRadiusM: mWritten > 0 ? radiusSum / mWritten : 0 }
}
