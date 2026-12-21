// Pure 60 FPS Canvas 2D 4-layer VFX renderer for Chapter 5 Hon Nguyen Cuu Trung:
// Layer 1: Long vertical cascading Vietnamese calligraphy columns (UTM OngDoGia, unlocked words only).
// Layer 2: Multi-layered 3D depth of field (far rain curtain, sharp mid pillars + zenith, near outer framing pillars).
// Layer 3: Full-height vertical golden light shafts with crisp incandescent bottom leading word fading upward.
// Layer 4: Wide deep sumi-ink mist, drifting clouds, top heavenly sunburst, volumetric god rays, back/lotus aura, and dust.

export interface HonNguyenColumnGroup {
  readonly tier: number
  readonly id: string
  readonly active: boolean
  readonly words: readonly string[]
  readonly isZenithPillar: boolean
}

export type RainDepthLayer = 'far' | 'mid' | 'near'

interface RainColumnInstance {
  slotFrac: number
  xFrac: number
  y: number
  speedPx: number
  waveSpeed: number
  fontSize: number
  pitch: number
  depth: RainDepthLayer
  words: readonly string[]
  isZenith: boolean
  baseAlpha: number
  blurPx: number
  phaseOffset: number
}

interface DustMoteInstance {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  alpha: number
  phase: number
  isFront: boolean
}

export interface HonNguyenRainState {
  width: number
  height: number
  stepInt: number
  maxSteps: number
  rng: () => number
  unlockedWords: readonly string[]
  zenithWords: readonly string[]
  columns: RainColumnInstance[]
  dust: DustMoteInstance[]
}

const FONT_STACK = "'UTM OngDoGia', 'PC Paper Serif', serif"
const ZENITH_DEFAULT_WORDS: readonly string[] = ['Hỗn', 'Nguyên']

// Spaced horizontal anchors inside the 1.5x canvas (~800px) so pillars never collide horizontally.
const FAR_SLOTS: readonly number[] = [
  0.12, 0.175, 0.23, 0.285, 0.34, 0.395, 0.45, 0.55, 0.605, 0.66, 0.715, 0.77, 0.825, 0.88,
]
const MID_SLOTS: readonly number[] = [0.395, 0.605, 0.442, 0.558, 0.195, 0.805]
const NEAR_SLOTS: readonly number[] = [0.245, 0.755, 0.325, 0.675]

const RAY_ANGLES: readonly number[] = [-0.46, -0.31, -0.16, 0, 0.16, 0.31, 0.46]

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickInRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min)
}

function pickRandomUnlockedWords(
  rng: () => number,
  pool: readonly string[],
  targetLen: number,
  allowRepeatCheck = true,
): readonly string[] {
  const safePool = pool.length > 0 ? pool : ZENITH_DEFAULT_WORDS
  const out: string[] = []
  let prevWord = ''
  for (let i = 0; i < targetLen; i++) {
    let pick = safePool[Math.floor(rng() * safePool.length)]!
    if (allowRepeatCheck && safePool.length >= 2 && pick === prevWord) {
      pick = safePool[Math.floor(rng() * safePool.length)]!
    }
    out.push(pick)
    prevWord = pick
  }
  return out
}

function buildZenithWords(pool: readonly string[], targetLen: number): readonly string[] {
  const safePool = pool.length > 0 ? pool : ZENITH_DEFAULT_WORDS
  const out: string[] = []
  for (let i = 0; i < targetLen; i++) {
    out.push(safePool[i % safePool.length]!)
  }
  return out
}

function buildColumnInstance(
  rng: () => number,
  depth: RainDepthLayer,
  slotFrac: number,
  unlockedWords: readonly string[],
  zenithWords: readonly string[],
  height: number,
  progress01: number,
  initialScatter: boolean,
  isZenith = false,
  phaseFraction = 0.5,
): RainColumnInstance {
  const scaleFactor = Math.max(0.82, height / 580)
  const jitter = isZenith ? 0 : pickInRange(rng, -0.008, 0.008)
  const xFrac = isZenith ? 0.5 : Math.max(0.06, Math.min(0.94, slotFrac + jitter))

  let fontSize = 18.2 * scaleFactor
  let speedPx = pickInRange(rng, 34, 48)
  let waveSpeed = pickInRange(rng, 2.8, 4.0)
  let baseAlpha = 0.84 + progress01 * 0.16
  let blurPx = 0
  let targetLen = 9 + Math.floor(rng() * 3)

  if (depth === 'far') {
    fontSize = pickInRange(rng, 10.6, 13.0) * scaleFactor
    speedPx = pickInRange(rng, 18, 28)
    waveSpeed = pickInRange(rng, 2.0, 3.0)
    baseAlpha = 0.34 + progress01 * 0.2
    targetLen = 11 + Math.floor(rng() * 3)
  } else if (depth === 'near') {
    fontSize = pickInRange(rng, 25, 29.5) * scaleFactor
    speedPx = pickInRange(rng, 54, 70)
    waveSpeed = pickInRange(rng, 3.2, 4.6)
    baseAlpha = 0.82 + progress01 * 0.16
    blurPx = 0.4
    targetLen = 7 + Math.floor(rng() * 2)
  } else if (isZenith) {
    fontSize = 19.5 * scaleFactor
    speedPx = 22
    waveSpeed = 2.6
    baseAlpha = 0.72 + progress01 * 0.25
    targetLen = 8
  } else {
    fontSize = pickInRange(rng, 16.5, 19.8) * scaleFactor
  }

  const pitch = fontSize * 1.4
  const words = isZenith
    ? buildZenithWords(zenithWords, targetLen)
    : pickRandomUnlockedWords(rng, unlockedWords, targetLen)
  const totalHeight = countToHeight(words.length, pitch)
  const travelSpan = height + totalHeight + 24
  const y = initialScatter
    ? isZenith
      ? height * 0.62
      : Math.max(fontSize, Math.min(travelSpan, phaseFraction * travelSpan + pickInRange(rng, -22, 22)))
    : pickInRange(rng, -fontSize * 0.25, fontSize * 1.15)

  return {
    slotFrac,
    xFrac,
    y,
    speedPx,
    waveSpeed,
    fontSize,
    pitch,
    depth,
    words,
    isZenith,
    baseAlpha,
    blurPx,
    phaseOffset: rng() * Math.PI * 2,
  }
}

function countToHeight(count: number, pitch: number): number {
  return Math.max(1, count) * pitch
}

export function createHonNguyenRainState(
  width: number,
  height: number,
  groups: readonly HonNguyenColumnGroup[],
  stepInt: number,
  maxSteps: number,
): HonNguyenRainState {
  const safeW = Math.max(200, width)
  const safeH = Math.max(200, height)
  const progress01 = Math.max(0, Math.min(1, stepInt / Math.max(1, maxSteps)))
  const rng = mulberry32(0x484b48 + stepInt * 977)

  const zenithGroup = groups.find((g) => g.isZenithPillar)
  const zenithWords = zenithGroup && zenithGroup.words.length > 0 ? zenithGroup.words : ZENITH_DEFAULT_WORDS
  const unlockedWords = groups
    .filter((g) => g.active && !g.isZenithPillar && g.words.length > 0)
    .flatMap((g) => g.words)

  const columns: RainColumnInstance[] = [
    buildColumnInstance(rng, 'mid', 0.5, unlockedWords, zenithWords, safeH, progress01, true, true),
  ]

  if (unlockedWords.length > 0) {
    const unlockRatio = Math.min(1, unlockedWords.length / 18)
    const farCount = Math.round(6 + unlockRatio * 8)
    const midCount = Math.min(MID_SLOTS.length, Math.round(4 + unlockRatio * 2))
    const nearCount = unlockedWords.length >= 3 ? Math.round(2 + unlockRatio * 2) : 0

    for (let i = 0; i < farCount; i++) {
      const slot = FAR_SLOTS[i % FAR_SLOTS.length]!
      const phase = ((i * 0.61803398875) % 1) * 0.88 + 0.1
      columns.push(buildColumnInstance(rng, 'far', slot, unlockedWords, zenithWords, safeH, progress01, true, false, phase))
    }
    for (let i = 0; i < midCount; i++) {
      const slot = MID_SLOTS[i % MID_SLOTS.length]!
      const phase = ((i * 0.61803398875) % 1) * 0.82 + 0.16
      columns.push(buildColumnInstance(rng, 'mid', slot, unlockedWords, zenithWords, safeH, progress01, true, false, phase))
    }
    for (let i = 0; i < nearCount; i++) {
      const slot = NEAR_SLOTS[i % NEAR_SLOTS.length]!
      const phase = ((i + 0.4) / Math.max(1, nearCount)) * 0.78 + 0.18
      columns.push(buildColumnInstance(rng, 'near', slot, unlockedWords, zenithWords, safeH, progress01, true, false, phase))
    }
  }

  const dust: DustMoteInstance[] = Array.from({ length: 68 }, (_, idx) => ({
    x: rng() * safeW,
    y: rng() * safeH,
    vx: pickInRange(rng, -5.5, 5.5),
    vy: -pickInRange(rng, 9, 24),
    radius: pickInRange(rng, 0.7, 2.2),
    alpha: pickInRange(rng, 0.25, 0.85),
    phase: rng() * Math.PI * 2,
    isFront: idx % 3 === 0,
  }))

  return { width: safeW, height: safeH, stepInt, maxSteps, rng, unlockedWords, zenithWords, columns, dust }
}

export function stepHonNguyenRainState(state: HonNguyenRainState, dtSec: number): void {
  const dt = Math.min(0.05, Math.max(0, dtSec))
  const progress01 = Math.max(0, Math.min(1, state.stepInt / Math.max(1, state.maxSteps)))

  for (const col of state.columns) {
    col.y += col.speedPx * dt
    const tailY = col.y - col.words.length * col.pitch
    if (tailY > state.height + 24) {
      const nextCol = buildColumnInstance(
        state.rng,
        col.depth,
        col.slotFrac,
        state.unlockedWords,
        state.zenithWords,
        state.height,
        progress01,
        false,
        col.isZenith,
      )
      col.xFrac = nextCol.xFrac
      col.y = nextCol.y
      col.speedPx = nextCol.speedPx
      col.waveSpeed = nextCol.waveSpeed
      col.fontSize = nextCol.fontSize
      col.pitch = nextCol.pitch
      col.words = nextCol.words
      col.baseAlpha = nextCol.baseAlpha
    }
  }

  for (const mote of state.dust) {
    mote.x += mote.vx * dt
    mote.y += mote.vy * dt
    if (mote.y < -12) {
      mote.y = state.height + 12
      mote.x = state.rng() * state.width
    }
  }
}

function drawBackAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  progress01: number,
): void {
  const cx = w * 0.5
  const cy = h * 0.52

  // Wide elliptical cool sumi-ink slate backdrop framing the 1.5x celestial stage.
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(1.42, 1.04)
  const skyGrad = ctx.createRadialGradient(0, 0, w * 0.04, 0, 0, Math.max(w, h) * 0.46)
  skyGrad.addColorStop(0, '#0c1419')
  skyGrad.addColorStop(0.5, 'rgba(15, 23, 27, 0.92)')
  skyGrad.addColorStop(0.76, 'rgba(19, 25, 25, 0.58)')
  skyGrad.addColorStop(1, 'rgba(14, 18, 18, 0)')
  ctx.fillStyle = skyGrad
  ctx.fillRect(-w, -h, w * 2, h * 2)
  ctx.restore()

  // Drifting backlit cloud banks adding subtle atmospheric sky depth.
  const cloudSpecs: readonly [number, number, number, string][] = [
    [-0.18, 0.28, 0.3, 'rgba(11, 19, 23, 0.34)'],
    [0.2, 0.36, 0.32, 'rgba(12, 20, 24, 0.3)'],
    [0.02, 0.72, 0.36, 'rgba(218, 198, 152, 0.09)'],
  ]
  cloudSpecs.forEach(([xOff, yFrac, radFrac, color], idx) => {
    const drift = Math.sin(timeSec * 0.22 + idx * 2.1) * w * 0.025
    const cloudX = cx + w * xOff + drift
    const cloudY = h * yFrac
    const cloudR = w * radFrac
    ctx.save()
    ctx.translate(cloudX, cloudY)
    ctx.scale(1.5, 0.48)
    const cGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, cloudR)
    cGrad.addColorStop(0, color)
    cGrad.addColorStop(1, 'rgba(12, 20, 24, 0)')
    ctx.fillStyle = cGrad
    ctx.fillRect(-cloudR, -cloudR, cloudR * 2, cloudR * 2)
    ctx.restore()
  })

  // Radiant golden-ivory aura silhouetting the foreground meditating torso and lotus base.
  const auraR = w * (0.24 + progress01 * 0.08)
  const aura = ctx.createRadialGradient(cx, h * 0.54, w * 0.015, cx, h * 0.54, auraR)
  aura.addColorStop(0, `rgba(255, 246, 206, ${0.44 + progress01 * 0.24})`)
  aura.addColorStop(0.42, `rgba(244, 194, 84, ${0.22 + progress01 * 0.16})`)
  aura.addColorStop(1, 'rgba(244, 194, 84, 0)')
  ctx.fillStyle = aura
  ctx.fillRect(0, 0, w, h)

  ctx.save()
  ctx.translate(cx, h * 0.74)
  ctx.scale(1.75, 0.52)
  const lotusR = w * 0.18
  const lotusAura = ctx.createRadialGradient(0, 0, 0, 0, 0, lotusR)
  lotusAura.addColorStop(0, `rgba(255, 244, 196, ${0.34 + progress01 * 0.18})`)
  lotusAura.addColorStop(0.55, `rgba(244, 188, 72, ${0.14 + progress01 * 0.1})`)
  lotusAura.addColorStop(1, 'rgba(244, 188, 72, 0)')
  ctx.fillStyle = lotusAura
  ctx.fillRect(-lotusR, -lotusR, lotusR * 2, lotusR * 2)
  ctx.restore()
}

function drawVolumetricGodRays(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  progress01: number,
): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  const originX = w * 0.5
  const sunburst = ctx.createRadialGradient(originX, 0, 0, originX, 0, w * 0.34)
  sunburst.addColorStop(0, `rgba(255, 252, 234, ${(0.4 + progress01 * 0.16).toFixed(2)})`)
  sunburst.addColorStop(0.45, `rgba(255, 224, 132, ${(0.16 + progress01 * 0.1).toFixed(2)})`)
  sunburst.addColorStop(1, 'rgba(255, 224, 132, 0)')
  ctx.fillStyle = sunburst
  ctx.fillRect(0, 0, w, h * 0.58)

  RAY_ANGLES.forEach((baseAngle, idx) => {
    const angle = baseAngle + Math.sin(timeSec * 0.42 + idx * 1.15) * 0.018
    const rayHalfW = baseAngle === 0 ? w * 0.13 : w * 0.085
    const rayLen = h * (baseAngle === 0 ? 1.05 : 0.98)
    const intensity = baseAngle === 0 ? 0.13 + progress01 * 0.07 : 0.045 + progress01 * 0.035

    ctx.save()
    ctx.translate(originX, -h * 0.04)
    ctx.rotate(angle)
    ctx.scale(rayHalfW, rayLen)
    const rayGrad = ctx.createRadialGradient(0, 0.32, 0, 0, 0.32, 0.78)
    rayGrad.addColorStop(0, `rgba(255, 246, 206, ${intensity.toFixed(3)})`)
    rayGrad.addColorStop(0.42, `rgba(255, 232, 160, ${(intensity * 0.48).toFixed(3)})`)
    rayGrad.addColorStop(0.78, `rgba(255, 220, 128, ${(intensity * 0.12).toFixed(3)})`)
    rayGrad.addColorStop(1, 'rgba(255, 220, 128, 0)')
    ctx.fillStyle = rayGrad
    ctx.fillRect(-1.2, -0.2, 2.4, 1.4)
    ctx.restore()
  })
  ctx.restore()
}

function drawColumnMistAura(
  ctx: CanvasRenderingContext2D,
  col: RainColumnInstance,
  x: number,
  headY: number,
  tailY: number,
  h: number,
  colAlpha: number,
  spineCenterY: number,
): void {
  const beamTop = Math.max(-24, tailY - col.pitch * 0.9)
  const beamBot = Math.min(h + 24, headY + col.fontSize * 2.2)
  const beamH = Math.max(40, beamBot - beamTop)
  const beamMidY = beamTop + beamH * 0.52

  ctx.save()
  ctx.translate(x, beamMidY)
  ctx.scale(col.fontSize * 1.15, beamH * 0.56)
  const wideMist = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  wideMist.addColorStop(0, `rgba(246, 198, 86, ${(0.13 * colAlpha).toFixed(3)})`)
  wideMist.addColorStop(0.45, `rgba(242, 186, 72, ${(0.065 * colAlpha).toFixed(3)})`)
  wideMist.addColorStop(1, 'rgba(242, 186, 72, 0)')
  ctx.fillStyle = wideMist
  ctx.fillRect(-1.1, -1.1, 2.2, 2.2)
  ctx.restore()

  ctx.save()
  ctx.translate(x, spineCenterY)
  ctx.scale(col.fontSize * 0.56, Math.max(col.fontSize * 1.8, col.pitch * 2.8))
  const innerSpine = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  innerSpine.addColorStop(0, `rgba(255, 244, 198, ${(0.18 * colAlpha).toFixed(3)})`)
  innerSpine.addColorStop(0.48, `rgba(250, 212, 108, ${(0.08 * colAlpha).toFixed(3)})`)
  innerSpine.addColorStop(1, 'rgba(248, 200, 88, 0)')
  ctx.fillStyle = innerSpine
  ctx.fillRect(-1.1, -1.1, 2.2, 2.2)
  ctx.restore()
}

function drawColumnPulseHalo(
  ctx: CanvasRenderingContext2D,
  col: RainColumnInstance,
  x: number,
  pulsePos: number,
  pulseY: number,
  count: number,
  h: number,
  colAlpha: number,
): void {
  const inRange = pulsePos >= -0.8 && pulsePos <= count - 0.2 && pulseY >= -24 && pulseY <= h + 24
  if (!inRange) return
  ctx.save()
  ctx.translate(x, pulseY)
  ctx.scale(0.68, 1.35)
  const haloR = col.fontSize * (col.isZenith ? 1.18 : 1.05)
  const surgeHalo = ctx.createRadialGradient(0, 0, 0, 0, 0, haloR)
  surgeHalo.addColorStop(0, `rgba(255, 246, 206, ${(0.24 * colAlpha).toFixed(3)})`)
  surgeHalo.addColorStop(0.5, `rgba(246, 196, 84, ${(0.09 * colAlpha).toFixed(3)})`)
  surgeHalo.addColorStop(1, 'rgba(246, 196, 84, 0)')
  ctx.fillStyle = surgeHalo
  ctx.fillRect(-haloR, -haloR, haloR * 2, haloR * 2)
  ctx.restore()
}

function applyColumnGlyphStyle(
  ctx: CanvasRenderingContext2D,
  col: RainColumnInstance,
  waveGlow: number,
): void {
  if (waveGlow > 0.65) {
    ctx.fillStyle = '#fffef4'
    ctx.shadowColor = 'rgba(255, 222, 118, 0.96)'
    ctx.shadowBlur = col.fontSize * 0.44
    return
  }
  if (waveGlow > 0.28) {
    ctx.fillStyle = '#ffec9e'
    ctx.shadowColor = 'rgba(248, 198, 86, 0.72)'
    ctx.shadowBlur = col.fontSize * 0.24
    return
  }
  ctx.fillStyle = col.depth === 'far' ? '#cfa048' : '#e6ba62'
  ctx.shadowColor = 'rgba(220, 164, 58, 0.36)'
  ctx.shadowBlur = col.depth === 'near' ? 5 : 2
}

function drawColumnGlyphs(
  ctx: CanvasRenderingContext2D,
  col: RainColumnInstance,
  x: number,
  headY: number,
  h: number,
  count: number,
  pulsePos: number,
  colAlpha: number,
): void {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `400 ${col.fontSize.toFixed(1)}px ${FONT_STACK}`
  const strokeOutline = col.depth !== 'far'
  const baseFloor = col.depth === 'far' ? 0.22 : 0.28

  for (let i = 0; i < count; i++) {
    const wy = headY - i * col.pitch
    if (wy < -30 || wy > h + 30) continue
    const word = col.words[i]!
    const dist = i - pulsePos
    const sigma = dist >= 0 ? 0.68 : 1.55
    const waveGlow = Math.exp(-(dist * dist) / (2 * sigma * sigma))
    const wordAlpha = Math.min(1, colAlpha * (baseFloor + 0.86 * waveGlow))

    ctx.globalAlpha = wordAlpha
    if (strokeOutline) {
      ctx.shadowBlur = 0
      ctx.strokeStyle = 'rgba(8, 12, 14, 0.62)'
      ctx.lineWidth = col.depth === 'near' ? 2.2 : 1.5
      ctx.lineJoin = 'round'
      ctx.strokeText(word, x, wy)
    }

    applyColumnGlyphStyle(ctx, col, waveGlow)
    ctx.fillText(word, x, wy)
  }
  ctx.restore()
}

function drawColumnStream(
  ctx: CanvasRenderingContext2D,
  col: RainColumnInstance,
  w: number,
  h: number,
  timeSec: number,
): void {
  const x = col.xFrac * w
  const count = col.words.length
  const headY = col.y
  const tailY = headY - (count - 1) * col.pitch - col.fontSize * 0.85
  if (headY < -col.fontSize * 4 || tailY > h + 40) return

  // Dim far layer slightly right behind central torso so silhouette stays razor-crisp.
  const centerDist = Math.abs(col.xFrac - 0.5)
  const centerAtten = col.depth === 'far' && centerDist < 0.13 ? 0.42 : 1
  const colAlpha = col.baseAlpha * centerAtten

  // Ascending luminescence wave climbing strictly from bottom glyph (i = 0) to top (i = count - 1).
  const waveSpan = count + 2.8
  const rawPhase = (timeSec * col.waveSpeed + col.phaseOffset * 2.1) % waveSpan
  const pulsePos = (rawPhase < 0 ? rawPhase + waveSpan : rawPhase) - 1.1
  const pulseY = headY - pulsePos * col.pitch
  const spineCenterY = Math.max(tailY, Math.min(headY, pulseY))

  // Soft diffused golden vertical mist aura behind the column tracking the ascending light pulse.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  drawColumnMistAura(ctx, col, x, headY, tailY, h, colAlpha, spineCenterY)
  drawColumnPulseHalo(ctx, col, x, pulsePos, pulseY, count, h, colAlpha)
  ctx.restore()

  // Crisp Vietnamese UTM OngDoGia glyphs illuminated dynamically by the rising upward pulse.
  drawColumnGlyphs(ctx, col, x, headY, h, count, pulsePos, colAlpha)
}

function drawDustLayer(ctx: CanvasRenderingContext2D, state: HonNguyenRainState, frontOnly: boolean, timeSec: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const mote of state.dust) {
    if (mote.isFront !== frontOnly) continue
    const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.1 + mote.phase)
    ctx.fillStyle = `rgba(255, 234, 168, ${(mote.alpha * pulse).toFixed(2)})`
    ctx.beginPath()
    ctx.arc(mote.x, mote.y, mote.radius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

export function renderHonNguyenBackLayer(ctx: CanvasRenderingContext2D, state: HonNguyenRainState, timeSec: number): void {
  const { width, height } = state
  const progress01 = Math.max(0, Math.min(1, state.stepInt / Math.max(1, state.maxSteps)))
  ctx.clearRect(0, 0, width, height)
  drawBackAtmosphere(ctx, width, height, timeSec, progress01)
  drawVolumetricGodRays(ctx, width, height, timeSec, progress01)

  for (const col of state.columns) {
    if (col.depth === 'far') drawColumnStream(ctx, col, width, height, timeSec)
  }
  for (const col of state.columns) {
    if (col.depth === 'mid') drawColumnStream(ctx, col, width, height, timeSec)
  }
  drawDustLayer(ctx, state, false, timeSec)
}

export function renderHonNguyenFrontLayer(ctx: CanvasRenderingContext2D, state: HonNguyenRainState, timeSec: number): void {
  const { width, height } = state
  ctx.clearRect(0, 0, width, height)
  for (const col of state.columns) {
    if (col.depth === 'near') drawColumnStream(ctx, col, width, height, timeSec)
  }
  drawDustLayer(ctx, state, true, timeSec)
}
