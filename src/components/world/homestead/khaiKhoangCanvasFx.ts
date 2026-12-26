// Demand-driven 60fps Canvas 2D VFX engine & verified tile visual registry for Khai Khoang Match-3.
// Follows rng-vfx principles: fast impact flare, asymmetric polygonal shards with gravity, metallic sparks,
// lingering rock dust, Match-4 geological fissure beams, Match-5/T-L 3x3 shockwaves, and calligraphy popups.

import {
  KHAI_KHOANG_COLS,
  KHAI_KHOANG_ROWS,
  type KhaiKhoangCascadeStep,
  type KhaiKhoangTileKind,
} from '@/core/homestead/KhaiKhoangMatch3Engine'
import { prefersReducedMotion } from '@/presentation/motionPreference'

export interface KhaiKhoangTileVisual {
  readonly iconUrl: string
  readonly hot: string
  readonly mid: string
  readonly deep: string
  readonly spark: string
}

export const KHAI_KHOANG_TILE_VISUALS: Readonly<Record<KhaiKhoangTileKind, KhaiKhoangTileVisual>> = {
  iron: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/quang_sat.png',
    hot: '#f4f8fc',
    mid: '#9ab0c4',
    deep: '#3d4a58',
    spark: '#d8ecff',
  },
  coal: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/than_cui.png',
    hot: '#ffe1a8',
    mid: '#e66824',
    deep: '#2d2622',
    spark: '#ff9c42',
  },
  jade: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/tho_tinh.png',
    hot: '#e0fff0',
    mid: '#34bf80',
    deep: '#144f36',
    spark: '#7af2b8',
  },
  obsidian: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/huyen_thiet_tinh.png',
    hot: '#f2dcff',
    mid: '#986ee6',
    deep: '#312250',
    spark: '#c8a8ff',
  },
  crimson: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/thien_tinh_thiet.png',
    hot: '#ffd9d4',
    mid: '#e04638',
    deep: '#661c16',
    spark: '#ff7a6b',
  },
  celestial: {
    iconUrl: '/assets/ui/wuxia-ui/icons/items/materials/doan_bao_thach.png',
    hot: '#fff8d2',
    mid: '#ebb234',
    deep: '#734a10',
    spark: '#ffe07a',
  },
}

export interface KhaiKhoangWaveLabels {
  readonly veinBurstBanner: string
  readonly coreDetonationBanner: string
  readonly comboBanner: string
}

interface CellGeometry {
  readonly x: number
  readonly y: number
  readonly pitch: number
}

interface FlashFx { age: number; dur: number; x: number; y: number; radius: number; hot: string; mid: string }
interface ShardFx {
  age: number; dur: number; x: number; y: number; vx: number; vy: number
  rot: number; vRot: number; fill: string; edge: string; pts: readonly number[]
}
interface SparkFx { age: number; dur: number; x: number; y: number; vx: number; vy: number; len: number; hot: string; col: string }
interface DustFx { age: number; dur: number; x: number; y: number; vx: number; vy: number; r0: number; r1: number; col: string }
interface FissureFx {
  age: number; dur: number; horizontal: boolean; x0: number; y0: number; x1: number; y1: number
  jags: readonly number[]; hot: string; mid: string
}
interface ShockwaveFx { age: number; dur: number; x: number; y: number; maxR: number; hot: string; mid: string }
interface PopupFx { age: number; dur: number; x: number; y: number; text: string; fill: string; scale0: number; sizePx: number }
interface SweepFx { age: number; dur: number; w: number; h: number }

const BOARD_PAD_PX = 8
const BOARD_GAP_PX = 5
const GRAVITY_PX_S2 = 960
const MAX_DPR = 2
const UI_FONT = '"Noto Serif", Georgia, serif'

function clamp01(v: number): number { return v <= 0 ? 0 : v >= 1 ? 1 : v }
function easeOutCubic(t: number): number { return 1 - Math.pow(1 - clamp01(t), 3) }

function createDeterministicRng(seed: number): () => number {
  let state = (seed >>> 0) || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildPolygonPoints(rng: () => number, baseR: number): number[] {
  const n = rng() < 0.45 ? 4 : 5
  const pts: number[] = []
  let ang = rng() * Math.PI * 2
  const step = (Math.PI * 2) / n
  for (let i = 0; i < n; i += 1) {
    const rad = baseR * (0.62 + rng() * 0.68)
    pts.push(Math.cos(ang) * rad, Math.sin(ang) * rad)
    ang += step * (0.72 + rng() * 0.52)
  }
  return pts
}

export class KhaiKhoangFxController {
  private readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null = null
  private cssW = 360
  private cssH = 360
  private rafId: number | null = null
  private lastTickMs = 0
  private disposed = false
  private seedCounter = 17
  private readonly flashes: FlashFx[] = []
  private readonly shards: ShardFx[] = []
  private readonly sparks: SparkFx[] = []
  private readonly dusts: DustFx[] = []
  private readonly fissures: FissureFx[] = []
  private readonly shockwaves: ShockwaveFx[] = []
  private readonly popups: PopupFx[] = []
  private readonly sweeps: SweepFx[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    try { this.ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null } catch { this.ctx = null }
    this.resize(canvas.clientWidth || 360, canvas.clientHeight || 360)
  }

  public resize(width: number, height: number): void {
    if (this.disposed) return
    const w = Math.max(120, Math.round(width))
    const h = Math.max(120, Math.round(height))
    const dpr = typeof window !== 'undefined' ? Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1)) : 1
    this.cssW = w
    this.cssH = h
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  public getCellCenter(idx: number): CellGeometry {
    const r = Math.floor(idx / KHAI_KHOANG_COLS)
    const c = idx % KHAI_KHOANG_COLS
    const cellW = Math.max(16, (this.cssW - BOARD_PAD_PX * 2 - BOARD_GAP_PX * (KHAI_KHOANG_COLS - 1)) / KHAI_KHOANG_COLS)
    const cellH = Math.max(16, (this.cssH - BOARD_PAD_PX * 2 - BOARD_GAP_PX * (KHAI_KHOANG_ROWS - 1)) / KHAI_KHOANG_ROWS)
    return {
      x: BOARD_PAD_PX + c * (cellW + BOARD_GAP_PX) + cellW * 0.5,
      y: BOARD_PAD_PX + r * (cellH + BOARD_GAP_PX) + cellH * 0.5,
      pitch: Math.min(cellW, cellH) + BOARD_GAP_PX,
    }
  }

  public emitWave(step: KhaiKhoangCascadeStep, labels: KhaiKhoangWaveLabels): void {
    if (this.disposed || step.matchedIndices.length === 0) return
    const reduced = prefersReducedMotion()
    const rng = createDeterministicRng(this.seedCounter++ * 977 + step.depth * 31)
    let sumX = 0
    let sumY = 0
    let pitch = 56
    for (let i = 0; i < step.matchedIndices.length; i += 1) {
      const cell = this.getCellCenter(step.matchedIndices[i]!)
      const vis = KHAI_KHOANG_TILE_VISUALS[step.matchedKinds[i] ?? 'celestial']
      sumX += cell.x; sumY += cell.y; pitch = cell.pitch
      this.flashes.push({ age: 0, dur: 0.13, x: cell.x, y: cell.y, radius: cell.pitch * 0.62, hot: vis.hot, mid: vis.mid })
      if (!reduced) this.spawnCellMatter(cell.x, cell.y, cell.pitch, vis, rng)
    }
    const cx = sumX / step.matchedIndices.length
    const cy = sumY / step.matchedIndices.length
    const primaryVis = KHAI_KHOANG_TILE_VISUALS[step.matchedKinds[0] ?? 'celestial']
    if (!reduced) {
      this.spawnFissures(step, pitch, primaryVis, rng)
      this.spawnShockwaves(step, pitch, rng)
    }
    this.spawnWavePopups(step, cx, cy, pitch, primaryVis.hot, labels)
    this.ensureLoop()
  }

  public emitReshuffleSweep(): void {
    if (this.disposed) return
    this.sweeps.push({ age: 0, dur: 0.42, w: this.cssW, h: this.cssH })
    if (!prefersReducedMotion()) {
      const rng = createDeterministicRng(this.seedCounter++ * 521)
      for (let i = 0; i < 16; i += 1) {
        const y = BOARD_PAD_PX + rng() * (this.cssH - BOARD_PAD_PX * 2)
        this.dusts.push({
          age: 0, dur: 0.44, x: BOARD_PAD_PX + rng() * this.cssW * 0.35, y,
          vx: 180 + rng() * 160, vy: -18 + rng() * 36, r0: 6, r1: 18 + rng() * 8, col: 'rgba(208, 192, 158, 0.28)',
        })
      }
    }
    this.ensureLoop()
  }

  public dispose(): void {
    this.disposed = true
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(this.rafId); this.rafId = null }
    this.flashes.length = 0; this.shards.length = 0; this.sparks.length = 0; this.dusts.length = 0
    this.fissures.length = 0; this.shockwaves.length = 0; this.popups.length = 0; this.sweeps.length = 0
    this.ctx?.clearRect(0, 0, this.cssW, this.cssH)
  }

  private spawnCellMatter(cx: number, cy: number, pitch: number, vis: KhaiKhoangTileVisual, rng: () => number): void {
    const shardCount = 4 + Math.floor(rng() * 3)
    for (let i = 0; i < shardCount; i += 1) {
      const ang = (i / shardCount) * Math.PI * 2 + (rng() - 0.5) * 0.9
      const spd = 75 + rng() * 165
      const size = (i === 0 ? 0.16 : 0.08 + rng() * 0.07) * pitch
      this.shards.push({
        age: 0, dur: 0.34 + rng() * 0.18, x: cx + (rng() - 0.5) * pitch * 0.24, y: cy + (rng() - 0.5) * pitch * 0.24,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 95 - rng() * 65,
        rot: rng() * Math.PI * 2, vRot: (rng() - 0.5) * 14,
        fill: i % 2 === 0 ? vis.deep : vis.mid, edge: vis.hot, pts: buildPolygonPoints(rng, size),
      })
    }
    const sparkCount = 3 + Math.floor(rng() * 3)
    for (let i = 0; i < sparkCount; i += 1) {
      const ang = rng() * Math.PI * 2
      const spd = 155 + rng() * 210
      this.sparks.push({
        age: 0, dur: 0.24 + rng() * 0.14, x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 45,
        len: 7 + rng() * 9, hot: vis.hot, col: vis.spark,
      })
    }
    for (let i = 0; i < 2; i += 1) {
      const ang = rng() * Math.PI * 2
      const spd = 24 + rng() * 44
      this.dusts.push({
        age: 0, dur: 0.38 + rng() * 0.16, x: cx + (rng() - 0.5) * pitch * 0.2, y: cy + (rng() - 0.5) * pitch * 0.2,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 16, r0: pitch * 0.14, r1: pitch * (0.34 + rng() * 0.12),
        col: 'rgba(186, 174, 152, 0.32)',
      })
    }
  }

  private spawnFissures(step: KhaiKhoangCascadeStep, pitch: number, vis: KhaiKhoangTileVisual, rng: () => number): void {
    const pad = BOARD_PAD_PX + 2
    for (const r of step.burstRows) {
      const cell = this.getCellCenter(r * KHAI_KHOANG_COLS)
      this.fissures.push({
        age: 0, dur: 0.34, horizontal: true, x0: pad, y0: cell.y, x1: this.cssW - pad, y1: cell.y,
        jags: Array.from({ length: 11 }, () => (rng() - 0.5) * pitch * 0.22), hot: vis.hot, mid: vis.spark,
      })
      for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
        const pt = this.getCellCenter(r * KHAI_KHOANG_COLS + c)
        this.sparks.push({
          age: 0, dur: 0.32, x: pt.x, y: pt.y, vx: (rng() - 0.5) * 140, vy: (rng() - 0.5) * 190 - 40,
          len: 10 + rng() * 8, hot: vis.hot, col: vis.spark,
        })
      }
    }
    for (const c of step.burstCols) {
      const cell = this.getCellCenter(c)
      this.fissures.push({
        age: 0, dur: 0.34, horizontal: false, x0: cell.x, y0: pad, x1: cell.x, y1: this.cssH - pad,
        jags: Array.from({ length: 11 }, () => (rng() - 0.5) * pitch * 0.22), hot: vis.hot, mid: vis.spark,
      })
      for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) {
        const pt = this.getCellCenter(r * KHAI_KHOANG_COLS + c)
        this.sparks.push({
          age: 0, dur: 0.32, x: pt.x, y: pt.y, vx: (rng() - 0.5) * 190, vy: (rng() - 0.5) * 140 - 30,
          len: 10 + rng() * 8, hot: vis.hot, col: vis.spark,
        })
      }
    }
  }

  private spawnShockwaves(step: KhaiKhoangCascadeStep, pitch: number, rng: () => number): void {
    const coreVis = KHAI_KHOANG_TILE_VISUALS.celestial
    for (const centerIdx of step.coreCenters) {
      const cell = this.getCellCenter(centerIdx)
      this.shockwaves.push({ age: 0, dur: 0.42, x: cell.x, y: cell.y, maxR: pitch * 1.55, hot: '#fff7d0', mid: coreVis.spark })
      for (let i = 0; i < 12; i += 1) {
        const ang = (i / 12) * Math.PI * 2 + rng() * 0.35
        const spd = 210 + rng() * 140
        this.sparks.push({
          age: 0, dur: 0.36, x: cell.x, y: cell.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          len: 12 + rng() * 10, hot: '#ffffff', col: '#ffd25a',
        })
      }
    }
  }

  private spawnWavePopups(
    step: KhaiKhoangCascadeStep, cx: number, cy: number, pitch: number, hotCol: string, labels: KhaiKhoangWaveLabels,
  ): void {
    const px = Math.max(48, Math.min(this.cssW - 48, cx))
    const py = Math.max(28, Math.min(this.cssH - 22, cy))
    this.popups.push({ age: 0, dur: 0.72, x: px, y: py, text: `+${step.scoreDelta}`, fill: hotCol, scale0: 1.08, sizePx: 18 })
    if (step.coreCenters.length > 0) {
      const c = this.getCellCenter(step.coreCenters[0]!)
      this.popups.push({
        age: 0, dur: 0.85, x: Math.max(64, Math.min(this.cssW - 64, c.x)), y: Math.max(32, c.y - pitch * 0.38),
        text: labels.coreDetonationBanner, fill: '#ffcf5c', scale0: 1.24, sizePx: 20,
      })
    } else if (step.burstRows.length > 0 || step.burstCols.length > 0) {
      this.popups.push({
        age: 0, dur: 0.80, x: px, y: Math.max(32, py - pitch * 0.42),
        text: labels.veinBurstBanner, fill: '#ffe58f', scale0: 1.18, sizePx: 19,
      })
    } else if (step.depth >= 2) {
      this.popups.push({
        age: 0, dur: 0.78, x: px, y: Math.max(30, py - pitch * 0.36),
        text: labels.comboBanner, fill: '#ffd978', scale0: 1.14, sizePx: 17,
      })
    }
  }

  private hasActiveFx(): boolean {
    return (
      this.flashes.length + this.shards.length + this.sparks.length + this.dusts.length
      + this.fissures.length + this.shockwaves.length + this.popups.length + this.sweeps.length > 0
    )
  }

  private ensureLoop(): void {
    if (this.disposed || !this.ctx || typeof requestAnimationFrame !== 'function') return
    if (this.rafId !== null) return
    this.lastTickMs = 0
    this.rafId = requestAnimationFrame(this.onFrame)
  }

  private readonly onFrame = (nowMs: number): void => {
    this.rafId = null
    if (this.disposed || !this.ctx) return
    const dt = this.lastTickMs === 0 ? 0.016 : Math.min(0.05, Math.max(0.001, (nowMs - this.lastTickMs) * 0.001))
    this.lastTickMs = nowMs
    this.stepAndRender(dt)
    if (this.hasActiveFx()) this.rafId = requestAnimationFrame(this.onFrame)
  }

  private stepAndRender(dt: number): void {
    const ctx = this.ctx
    if (!ctx) return
    ctx.clearRect(0, 0, this.cssW, this.cssH)
    this.renderSweeps(ctx, dt)
    this.renderDusts(ctx, dt)
    this.renderFissures(ctx, dt)
    this.renderShockwaves(ctx, dt)
    this.renderFlashes(ctx, dt)
    this.renderShards(ctx, dt)
    this.renderSparks(ctx, dt)
    this.renderPopups(ctx, dt)
  }

  private renderSweeps(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.sweeps.length - 1; i >= 0; i -= 1) {
      const s = this.sweeps[i]!; s.age += dt
      if (s.age >= s.dur) { this.sweeps.splice(i, 1); continue }
      const p = s.age / s.dur
      const bandX = (p * 1.4 - 0.2) * s.w
      const grad = ctx.createLinearGradient(bandX - 60, 0, bandX + 60, s.h * 0.25)
      grad.addColorStop(0, 'rgba(235, 210, 152, 0)')
      grad.addColorStop(0.5, `rgba(235, 210, 152, ${(1 - p) * 0.34})`)
      grad.addColorStop(1, 'rgba(235, 210, 152, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, s.w, s.h)
    }
  }

  private renderDusts(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.dusts.length - 1; i >= 0; i -= 1) {
      const d = this.dusts[i]!; d.age += dt
      if (d.age >= d.dur) { this.dusts.splice(i, 1); continue }
      d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.94; d.vy *= 0.94
      const p = d.age / d.dur
      ctx.globalAlpha = Math.pow(1 - p, 1.4)
      ctx.fillStyle = d.col
      ctx.beginPath()
      ctx.arc(d.x, d.y, d.r0 + (d.r1 - d.r0) * easeOutCubic(p), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private renderFlashes(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
      const f = this.flashes[i]!; f.age += dt
      if (f.age >= f.dur) { this.flashes.splice(i, 1); continue }
      const p = f.age / f.dur
      const rad = f.radius * (0.45 + 0.75 * easeOutCubic(p))
      ctx.globalAlpha = Math.pow(1 - p, 1.8) * 0.92
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad)
      grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, f.hot); grad.addColorStop(0.72, f.mid); grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
  }

  private renderShards(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const s = this.shards[i]!; s.age += dt
      if (s.age >= s.dur) { this.shards.splice(i, 1); continue }
      s.vy += GRAVITY_PX_S2 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vRot * dt
      const p = s.age / s.dur
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot)
      ctx.globalAlpha = p > 0.65 ? (1 - p) / 0.35 : 0.96
      ctx.beginPath(); ctx.moveTo(s.pts[0]!, s.pts[1]!)
      for (let k = 2; k < s.pts.length; k += 2) ctx.lineTo(s.pts[k]!, s.pts[k + 1]!)
      ctx.closePath(); ctx.fillStyle = s.fill; ctx.fill()
      ctx.lineWidth = 1.25; ctx.strokeStyle = s.edge; ctx.stroke()
      ctx.restore()
    }
  }

  private renderSparks(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      const s = this.sparks[i]!; s.age += dt
      if (s.age >= s.dur) { this.sparks.splice(i, 1); continue }
      s.vy += GRAVITY_PX_S2 * 0.42 * dt; s.x += s.vx * dt; s.y += s.vy * dt
      const p = s.age / s.dur
      const spd = Math.hypot(s.vx, s.vy) || 1
      const dx = (s.vx / spd) * s.len * (1 - p * 0.45)
      const dy = (s.vy / spd) * s.len * (1 - p * 0.45)
      ctx.globalAlpha = 1 - p * p
      ctx.strokeStyle = s.col; ctx.lineWidth = 3.1 * (1 - p * 0.5)
      ctx.beginPath(); ctx.moveTo(s.x - dx, s.y - dy); ctx.lineTo(s.x + dx * 0.35, s.y + dy * 0.35); ctx.stroke()
      ctx.strokeStyle = s.hot; ctx.lineWidth = 1.4
      ctx.beginPath(); ctx.moveTo(s.x - dx * 0.55, s.y - dy * 0.55); ctx.lineTo(s.x + dx * 0.35, s.y + dy * 0.35); ctx.stroke()
    }
    ctx.restore()
  }

  private renderFissures(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round'
    for (let i = this.fissures.length - 1; i >= 0; i -= 1) {
      const f = this.fissures[i]!; f.age += dt
      if (f.age >= f.dur) { this.fissures.splice(i, 1); continue }
      const p = f.age / f.dur
      const alpha = p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 1.5)
      ctx.beginPath()
      const n = f.jags.length - 1
      for (let k = 0; k <= n; k += 1) {
        const u = k / n
        const edge = k === 0 || k === n ? 0 : 1
        const px = f.x0 + (f.x1 - f.x0) * u + (f.horizontal ? 0 : f.jags[k]! * edge)
        const py = f.y0 + (f.y1 - f.y0) * u + (f.horizontal ? f.jags[k]! * edge : 0)
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
      }
      ctx.globalAlpha = alpha * 0.42; ctx.strokeStyle = f.mid; ctx.lineWidth = 14 * (1 - p * 0.45); ctx.stroke()
      ctx.globalAlpha = alpha * 0.86; ctx.strokeStyle = f.hot; ctx.lineWidth = 5.5 * (1 - p * 0.4); ctx.stroke()
      ctx.globalAlpha = alpha; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.0; ctx.stroke()
    }
    ctx.restore()
  }

  private renderShockwaves(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'
    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const w = this.shockwaves[i]!; w.age += dt
      if (w.age >= w.dur) { this.shockwaves.splice(i, 1); continue }
      const p = w.age / w.dur
      const rad = w.maxR * (0.2 + 0.8 * easeOutCubic(p))
      const alpha = Math.pow(1 - p, 1.5)
      ctx.globalAlpha = alpha * 0.72; ctx.strokeStyle = w.mid; ctx.lineWidth = 8 * (1 - p * 0.65)
      ctx.beginPath(); ctx.arc(w.x, w.y, rad, 0, Math.PI * 2); ctx.stroke()
      ctx.globalAlpha = alpha * 0.92; ctx.strokeStyle = w.hot; ctx.lineWidth = 2.4 * (1 - p * 0.5)
      ctx.beginPath(); ctx.arc(w.x, w.y, rad * 0.68, 0, Math.PI * 2); ctx.stroke()
    }
    ctx.restore()
  }

  private renderPopups(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i]!; pop.age += dt
      if (pop.age >= pop.dur) { this.popups.splice(i, 1); continue }
      const p = pop.age / pop.dur
      const scale = p < 0.16 ? 0.72 + (pop.scale0 - 0.72) * easeOutCubic(p / 0.16) : pop.scale0 + (1 - pop.scale0) * clamp01((p - 0.16) / 0.25)
      ctx.save()
      ctx.translate(pop.x, pop.y - easeOutCubic(p) * 26)
      ctx.scale(scale, scale)
      ctx.globalAlpha = p > 0.62 ? 1 - (p - 0.62) / 0.38 : 1
      ctx.font = `800 ${pop.sizePx}px ${UI_FONT}`
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20, 14, 8, 0.92)'; ctx.strokeText(pop.text, 0, 0)
      ctx.fillStyle = pop.fill; ctx.fillText(pop.text, 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }
}
