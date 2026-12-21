// Pure canvas geometry and renderer for the Wuxia Xuan-paper & golden-ivory blossom storm curtain.
// Sweeps left-to-right on close to cover the viewport 100%, holds a gentle drift while covered,
// then sweeps off-screen left-to-right on open so scene swaps remain hidden behind the veil.

export type StormMode = 'closing' | 'closed' | 'opening' | 'opened'

export interface StormPetal {
  readonly lane: number; readonly lead: number; readonly size: number
  readonly swayAmp: number; readonly swayFreq: number; readonly phase: number
  readonly spin: number; readonly flip: number; readonly lift: number
  readonly blossom: boolean; readonly tint: number
}

export interface StormPetalFrame {
  readonly x: number; readonly y: number; readonly size: number
  readonly rotation: number; readonly scaleX: number; readonly alpha: number
  readonly blossom: boolean; readonly tint: number
}

export type StormContext = Pick<
  CanvasRenderingContext2D,
  | 'save' | 'restore' | 'setTransform' | 'clearRect' | 'beginPath' | 'moveTo' | 'lineTo'
  | 'closePath' | 'fill' | 'stroke' | 'bezierCurveTo' | 'arc' | 'translate' | 'rotate'
  | 'scale' | 'createLinearGradient' | 'createRadialGradient' | 'drawImage'
> & {
  fillStyle: CanvasRenderingContext2D['fillStyle']
  strokeStyle: CanvasRenderingContext2D['strokeStyle']
  lineWidth: number; globalAlpha: number; shadowBlur: number; shadowColor: string
}

export type PetalSprite = CanvasImageSource
export interface PetalSprites { readonly petal: readonly PetalSprite[]; readonly blossom: readonly PetalSprite[] }

export const CLOUD_BLOSSOM_CLOSE_MS = 780
export const CLOUD_BLOSSOM_MIN_HOLD_MS = 360
export const CLOUD_BLOSSOM_OPEN_MS = 820

// Wuxia ivory, Xuan-paper parchment, and warm gilded petal tints: [heart, body, rim].
const PETAL_TINTS: readonly (readonly [string, string, string])[] = [
  ['#fffdf8', '#f7eedc', '#e6d3b3'], ['#fcf7eb', '#f2e4ca', '#dcc49e'],
  ['#fffef9', '#f9f1e1', '#e8d7b9'], ['#f9f0de', '#ede0c6', '#d4ba92'],
]
const VEIL_COLORS = {
  deep: '#e8dac0', mid: '#f5ebd7',
  glow: 'rgba(255, 248, 231, 0.24)', edge: 'rgba(230, 192, 113, 0.65)',
} as const
const FRONT_START = -0.25, FRONT_END = 1.15, EDGE_STEP = 24
const SPRITE_PETAL_BOX = 1.3, SPRITE_BLOSSOM_BOX = 2.1, SPRITE_RESOLUTION = 64

function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t))
const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const edgeWobble = (y: number, t: number): number => Math.sin(y * 0.012 + t * 6) * 0.04 + Math.sin(y * 0.031 + 1.7) * 0.02

function gustEdgeX(width: number, y: number, progress: number): number {
  const front = FRONT_START + (FRONT_END - FRONT_START) * easeInOutCubic(clamp01(progress))
  return (front + edgeWobble(y, progress)) * width
}

export function petalCountFor(width: number, height: number): number {
  return Math.round(Math.min(220, Math.max(80, (width * height) / 9000)))
}

export function createPetals(seed: number, count: number): StormPetal[] {
  const random = seededRandom(seed)
  const petals: StormPetal[] = []
  for (let i = 0; i < count; i += 1) {
    const blossom = random() < 0.16
    petals.push({
      lane: -0.08 + random() * 1.16,
      lead: random() < 0.2 ? -0.02 - random() * 0.12 : random() * 0.3,
      size: (blossom ? 13 : 9) + random() * (blossom ? 9 : 10),
      swayAmp: 6 + random() * 22, swayFreq: 3 + random() * 5, phase: random() * Math.PI * 2,
      spin: (random() - 0.5) * 9, flip: 4 + random() * 9, lift: 0.04 + random() * 0.12,
      blossom, tint: Math.floor(random() * PETAL_TINTS.length),
    })
  }
  return petals
}

export function veilSpan(mode: StormMode, width: number, y: number, progress: number): readonly [number, number] | null {
  if (mode === 'opened') return null
  if (mode === 'closed') return [0, width]
  const edge = gustEdgeX(width, y, progress)
  if (mode === 'closing') return edge <= 0 ? null : [0, Math.min(width, edge)]
  return edge >= width ? null : [Math.max(0, edge), width]
}

function computePetalFrame(
  petal: StormPetal,
  index: number,
  mode: Exclude<StormMode, 'opened'>,
  p: number,
  seconds: number,
  width: number,
  height: number,
): StormPetalFrame | null {
  const baseY = petal.lane * height
  let x: number, y: number, alpha = 1, scale = 1
  if (mode === 'closed') {
    if (index % 6 !== 0) return null
    x = (((petal.lead + 0.2) * width + seconds * (24 + petal.swayFreq * 6)) % (width + 120)) - 60
    y = baseY + Math.sin(seconds * 0.9 + petal.phase) * petal.swayAmp
    alpha = 0.45; scale = 0.85
  } else {
    const edge = gustEdgeX(width, baseY, p), gust = mode === 'opening' ? 1.6 : 1
    x = edge + petal.lead * width
    y = baseY + Math.sin(p * petal.swayFreq + petal.phase) * petal.swayAmp - petal.lift * height * p * gust
    if (mode === 'opening') { scale = 1 + p * 0.25; alpha = 1 - clamp01((p - 0.7) / 0.3) }
    else if (petal.lead < 0) alpha = 0.55 + 0.45 * (1 - p)
  }
  const size = petal.size * scale
  if (x < -size * 2 || x > width + size * 2 || y < -size * 2 || y > height + size * 2 || alpha <= 0) return null
  const turn = mode === 'closed' ? seconds * 0.8 : p * petal.flip
  return {
    x, y, size, blossom: petal.blossom, tint: petal.tint, alpha,
    rotation: petal.phase + (mode === 'closed' ? seconds * petal.spin * 0.15 : p * petal.spin),
    scaleX: Math.cos(turn + petal.phase),
  }
}

export function stormPetalFrames(
  petals: readonly StormPetal[], mode: StormMode, progress: number, clockMs: number, width: number, height: number,
): StormPetalFrame[] {
  if (mode === 'opened') return []
  const p = clamp01(progress), seconds = clockMs / 1000, frames: StormPetalFrame[] = []
  for (let i = 0; i < petals.length; i += 1) {
    const frame = computePetalFrame(petals[i]!, i, mode, p, seconds, width, height)
    if (frame) frames.push(frame)
  }
  return frames
}

function buildVeilPath(ctx: StormContext, mode: StormMode, width: number, height: number, progress: number): boolean {
  if (mode === 'opened') return false
  if (mode === 'closed') {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(width, 0); ctx.lineTo(width, height); ctx.lineTo(0, height); ctx.closePath()
    return true
  }
  let covers = false
  for (let y = -EDGE_STEP; y <= height + EDGE_STEP; y += EDGE_STEP) {
    if (veilSpan(mode, width, y, progress)) { covers = true; break }
  }
  if (!covers) return false
  const anchorX = mode === 'closing' ? 0 : width
  ctx.beginPath(); ctx.moveTo(anchorX, -EDGE_STEP)
  for (let y = -EDGE_STEP; y <= height + EDGE_STEP; y += EDGE_STEP) {
    const edge = gustEdgeX(width, y, progress)
    ctx.lineTo(mode === 'closing' ? Math.max(0, edge) : Math.min(width, edge), y)
  }
  ctx.lineTo(anchorX, height + EDGE_STEP); ctx.closePath()
  return true
}

function fillPetal(ctx: StormContext, size: number, tint: readonly [string, string, string]): void {
  const g = ctx.createLinearGradient(0, size * 0.5, 0, -size * 0.5)
  g.addColorStop(0, tint[2]); g.addColorStop(0.35, tint[1]); g.addColorStop(1, tint[0])
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(0, size * 0.5)
  ctx.bezierCurveTo(-size * 0.62, size * 0.18, -size * 0.55, -size * 0.42, -size * 0.12, -size * 0.5)
  ctx.lineTo(0, -size * 0.38); ctx.lineTo(size * 0.12, -size * 0.5)
  ctx.bezierCurveTo(size * 0.55, -size * 0.42, size * 0.62, size * 0.18, 0, size * 0.5)
  ctx.closePath(); ctx.fill()
}

function drawBlossom(ctx: StormContext, size: number, tint: readonly [string, string, string]): void {
  for (let k = 0; k < 5; k += 1) {
    ctx.save(); ctx.rotate((k * Math.PI * 2) / 5); ctx.translate(0, -size * 0.42)
    fillPetal(ctx, size * 0.62, tint); ctx.restore()
  }
  ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2); ctx.fill()
}

export function renderStormFrame(
  ctx: StormContext, petals: readonly StormPetal[], mode: StormMode, progress: number,
  clockMs: number, width: number, height: number, pixelRatio: number, sprites?: PetalSprites,
): void {
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (buildVeilPath(ctx, mode, width, height, progress)) {
    const veil = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.hypot(width, height) / 2)
    veil.addColorStop(0, VEIL_COLORS.mid); veil.addColorStop(1, VEIL_COLORS.deep)
    ctx.fillStyle = veil; ctx.fill(); ctx.fillStyle = VEIL_COLORS.glow; ctx.fill()
    if (mode === 'closing' || mode === 'opening') {
      ctx.save(); ctx.strokeStyle = VEIL_COLORS.edge; ctx.lineWidth = 3; ctx.stroke(); ctx.restore()
    }
  }
  for (const frame of stormPetalFrames(petals, mode, progress, clockMs, width, height)) {
    const tint = PETAL_TINTS[frame.tint] ?? PETAL_TINTS[0]!
    ctx.save(); ctx.globalAlpha = frame.alpha; ctx.translate(frame.x, frame.y)
    ctx.rotate(frame.rotation); ctx.scale(Math.max(0.12, Math.abs(frame.scaleX)), 1)
    const sprite = sprites?.[frame.blossom ? 'blossom' : 'petal'][frame.tint]
    if (sprite) {
      const box = frame.size * (frame.blossom ? SPRITE_BLOSSOM_BOX : SPRITE_PETAL_BOX)
      ctx.drawImage(sprite, -box / 2, -box / 2, box, box)
    } else if (frame.blossom) drawBlossom(ctx, frame.size, tint)
    else fillPetal(ctx, frame.size, tint)
    ctx.restore()
  }
}

export function buildPetalSprites(
  create: (size: number) => { image: PetalSprite; ctx: StormContext } | undefined,
): PetalSprites | undefined {
  const petal: PetalSprite[] = [], blossom: PetalSprite[] = []
  for (const tint of PETAL_TINTS) {
    const specs: readonly (readonly [PetalSprite[], number, (c: StormContext, s: number) => void])[] = [
      [petal, SPRITE_PETAL_BOX, (c, s) => fillPetal(c, s, tint)],
      [blossom, SPRITE_BLOSSOM_BOX, (c, s) => drawBlossom(c, s, tint)],
    ]
    for (const [list, box, draw] of specs) {
      const surface = create(SPRITE_RESOLUTION)
      if (!surface) return undefined
      surface.ctx.translate(SPRITE_RESOLUTION / 2, SPRITE_RESOLUTION / 2)
      draw(surface.ctx, SPRITE_RESOLUTION / box)
      list.push(surface.image)
    }
  }
  return { petal, blossom }
}
