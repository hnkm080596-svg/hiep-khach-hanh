// Canvas 2D 60fps hearth fire, condensing elixir, Bezier herb essence arcs, and WebAudio SFX for Lo Dan.
// Driven synchronously by the modal single RAF loop for deterministic test and frame pacing.

import { getActivePinia } from 'pinia'
import type { CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import type { LoDanDropTiming, LoDanSnapshot } from '@/core/homestead/LoDanAlchemyEngine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const AUDIO_PREFS_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const MAX_DPR = 2
const UI_FONT = '"Noto Serif", Georgia, serif'
const ARC_CX = 180
const ARC_CY = 178
const ARC_R = 132
const ARC_START_DEG = -168
export const LO_DAN_ARC_SWEEP_DEG = 156

export interface LoDanStageTargets {
  readonly leftHerbX: number
  readonly leftHerbY: number
  readonly rightHerbX: number
  readonly rightHerbY: number
  readonly cauldronMouthX: number
  readonly cauldronMouthY: number
  readonly hearthX: number
  readonly hearthY: number
}

export function measureLoDanStageTargets(
  chamber: HTMLElement | null,
  cauldron: HTMLElement | null,
  leftHerb: HTMLElement | null,
  rightHerb: HTMLElement | null,
): LoDanStageTargets | null {
  if (!chamber || !cauldron || !leftHerb || !rightHerb) return null
  const cr = chamber.getBoundingClientRect()
  const caul = cauldron.getBoundingClientRect()
  const lr = leftHerb.getBoundingClientRect()
  const rr = rightHerb.getBoundingClientRect()
  if (cr.width <= 0 || cr.height <= 0 || caul.width <= 0 || lr.width <= 0 || rr.width <= 0) return null
  const scaleX = Math.max(0.1, chamber.clientWidth > 0 ? cr.width / chamber.clientWidth : 1)
  const scaleY = Math.max(0.1, chamber.clientHeight > 0 ? cr.height / chamber.clientHeight : 1)
  return {
    leftHerbX: (lr.left - cr.left + lr.width * 0.5) / scaleX,
    leftHerbY: (lr.top - cr.top + lr.height * 0.5) / scaleY,
    rightHerbX: (rr.left - cr.left + rr.width * 0.5) / scaleX,
    rightHerbY: (rr.top - cr.top + rr.height * 0.5) / scaleY,
    cauldronMouthX: (caul.left - cr.left + caul.width * 0.5) / scaleX,
    cauldronMouthY: (caul.top - cr.top + caul.height * 0.29) / scaleY,
    hearthX: (caul.left - cr.left + caul.width * 0.5) / scaleX,
    hearthY: (caul.top - cr.top + caul.height * 0.89) / scaleY,
  }
}
export interface LoDanIngredientView {
  readonly itemId: string
  readonly name: string
  readonly iconPath: string
}

export const LO_DAN_DEFAULT_HERBS: readonly [LoDanIngredientView, LoDanIngredientView] = [
  { itemId: 'cam_thao', name: 'Cam Thảo', iconPath: '/assets/ui/wuxia-ui/icons/herbs/cam_thao.png' },
  { itemId: 'nhan_sam', name: 'Nhân Sâm', iconPath: '/assets/ui/wuxia-ui/icons/herbs/nhan_sam.png' },
]

export const LO_DAN_FALLBACK_VI: Readonly<Record<string, string>> = {
  'homestead.craftMinigames.cancelBtn': 'Rút Lò (0 Tổn Thất)',
  'homestead.craftMinigames.alchemy.phases.0': 'Hồi 1 · Văn Hỏa Dung Dược',
  'homestead.craftMinigames.alchemy.phases.1': 'Hồi 2 · Võ Hỏa Tinh Luyện',
  'homestead.craftMinigames.alchemy.phases.2': 'Hồi 3 · Thu Hỏa Ngưng Đan',
  'homestead.craftMinigames.alchemy.bandRange': 'Dải chuẩn: {min}° – {max}°',
  'homestead.craftMinigames.alchemy.dropPrompt': 'Nhấn [E]',
  'homestead.craftMinigames.alchemy.droppedDone': 'Đã nhập',
  'homestead.craftMinigames.alchemy.feedback.exact': 'Chuẩn Hỏa Hầu!',
  'homestead.craftMinigames.alchemy.feedback.good': 'Nhập Dược Tốt',
  'homestead.craftMinigames.alchemy.feedback.outside': 'Lệch Thời Cơ',
  'homestead.craftMinigames.alchemy.cauldronAria': 'Tam Túc Đan Đỉnh và Vòng Hỏa Hầu',
  'homestead.craftMinigames.alchemy.modalTitle': 'Lò Đan · Điều Hỏa Sắc Đan',
  'homestead.craftMinigames.alchemy.heatLabel': 'Hỏa Hầu: {heat}°',
  'homestead.craftMinigames.alchemy.qualityLabel': 'Phẩm Chất: {quality}',
  'homestead.craftMinigames.alchemy.instructions': 'Giữ Thổi Bễ [Space] hoặc Xả Hơi [Shift] theo từng hồi lửa và nhập dược đúng 2 nhịp [E].',
  'homestead.craftMinigames.alchemy.herbWindowReady': 'Thời cơ nhập vị thuốc {step} — nhấn [E] ngay!',
  'homestead.craftMinigames.alchemy.stokeBtn': '[Space] Bơm Lò',
  'homestead.craftMinigames.alchemy.ventBtn': '[Shift] Xả Hơi',
  'homestead.craftMinigames.alchemy.dropHerbBtn': '[E] Nhập Dược',
  'homestead.craftMinigames.alchemy.claimBtn': 'Thu Đan Dược',
}

export function buildLoDanArcPath(startPct: number, endPct: number, r = ARC_R): string {
  const rad0 = ((ARC_START_DEG + (Math.max(0, Math.min(100, startPct)) / 100) * LO_DAN_ARC_SWEEP_DEG) * Math.PI) / 180
  const rad1 = ((ARC_START_DEG + (Math.max(0, Math.min(100, endPct)) / 100) * LO_DAN_ARC_SWEEP_DEG) * Math.PI) / 180
  const x0 = ARC_CX + r * Math.cos(rad0)
  const y0 = ARC_CY + r * Math.sin(rad0)
  const x1 = ARC_CX + r * Math.cos(rad1)
  const y1 = ARC_CY + r * Math.sin(rad1)
  const large = endPct - startPct > (180 / LO_DAN_ARC_SWEEP_DEG) * 100 ? 1 : 0
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

interface Particle {
  age: number
  dur: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  col: string
  hot: string
  kind: 'ember' | 'steam' | 'spark'
}

interface HerbArcFx {
  age: number
  dur: number
  sx: number
  sy: number
  cx: number
  cy: number
  ex: number
  ey: number
  col: string
  hot: string
  impacted: boolean
  label: string
  timing: LoDanDropTiming
}

interface PopupFx {
  age: number
  dur: number
  x: number
  y: number
  text: string
  fill: string
  sizePx: number
}

interface ThermalPalette {
  readonly outer: string
  readonly mid: string
  readonly core: string
  readonly mode: 'cool' | 'optimal' | 'hot'
}

function clamp01(val: unknown, fb = 0.6): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fb
}

function easeOutCubic(t: number): number {
  const c = clamp01(t, 0)
  return 1 - Math.pow(1 - c, 3)
}

function resolveSfxVolume(): number {
  try {
    if (getActivePinia()) {
      const store = useAuthSettingsStore()
      return store.enabled ? clamp01(store.masterVolume, 0.8) * clamp01(store.sfxVolume, 0.75) : 0
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_KEY) : null
    if (raw) {
      const p = JSON.parse(raw) as { enabled?: boolean; masterVolume?: number; sfxVolume?: number }
      return p.enabled === false ? 0 : clamp01(p.masterVolume, 0.8) * clamp01(p.sfxVolume, 0.75)
    }
  } catch (err) { void err }
  return 0.6
}

export class LoDanAudioController {
  private ctx: AudioContext | null = null
  private disposed = false

  private ensureCtx(): { readonly ctx: AudioContext; readonly vol: number } | null {
    if (this.disposed) return null
    const vol = resolveSfxVolume()
    if (vol <= 0 || typeof window === 'undefined' || !window.AudioContext) return null
    if (!this.ctx) this.ctx = new window.AudioContext()
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') void this.ctx.resume()
    return { ctx: this.ctx, vol }
  }

  private tone(
    ctx: AudioContext, wave: OscillatorType, f0: number, f1: number, gainPeak: number, durSec: number, delaySec = 0,
  ): void {
    const t0 = ctx.currentTime + delaySec
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(f0, t0)
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), t0 + durSec)
    g.gain.setValueAtTime(0.001, t0)
    g.gain.linearRampToValueAtTime(Math.max(0.002, gainPeak), t0 + 0.012)
    g.gain.exponentialRampToValueAtTime(0.001, t0 + durSec)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + durSec + 0.015)
  }

  public playStoke(): void {
    const h = this.ensureCtx()
    if (!h) return
    try { this.tone(h.ctx, 'triangle', 105, 190, 0.065 * h.vol, 0.14) } catch (err) { void err }
  }

  public playVent(): void {
    const h = this.ensureCtx()
    if (!h) return
    try { this.tone(h.ctx, 'sine', 640, 230, 0.055 * h.vol, 0.16) } catch (err) { void err }
  }

  public playHerbDrop(timing: LoDanDropTiming): void {
    const h = this.ensureCtx()
    if (!h) return
    try {
      if (timing === 'exact') {
        this.tone(h.ctx, 'sine', 587.33, 587.33, 0.11 * h.vol, 0.22)
        this.tone(h.ctx, 'sine', 880, 880, 0.095 * h.vol, 0.26, 0.06)
      } else if (timing === 'good') {
        this.tone(h.ctx, 'sine', 523.25, 523.25, 0.095 * h.vol, 0.2)
      } else {
        this.tone(h.ctx, 'triangle', 175, 112, 0.075 * h.vol, 0.12)
      }
    } catch (err) { void err }
  }

  public playPhaseShift(): void {
    const h = this.ensureCtx()
    if (!h) return
    try { this.tone(h.ctx, 'sine', 659.25, 659.25, 0.075 * h.vol, 0.24) } catch (err) { void err }
  }

  public playComplete(won: boolean, grade: CraftMinigameGrade): void {
    const h = this.ensureCtx()
    if (!h) return
    try {
      if (!won) { this.tone(h.ctx, 'triangle', 160, 80, 0.12 * h.vol, 0.28); return }
      const notes = grade === 'perfect' ? [523.25, 659.25, 783.99, 1046.5] : grade === 'good' ? [523.25, 659.25, 783.99] : [440, 523.25]
      notes.forEach((hz, idx) => this.tone(h.ctx, 'sine', hz, hz, 0.1 * h.vol, 0.28, idx * 0.07))
    } catch (err) { void err }
  }

  public dispose(): void {
    this.disposed = true
    if (this.ctx && typeof this.ctx.close === 'function') void this.ctx.close().catch(() => {})
    this.ctx = null
  }
}

function resolveThermalPalette(snap: LoDanSnapshot): ThermalPalette {
  if (snap.heatExact < snap.optimalMin - 3) {
    return { outer: 'rgba(42, 146, 214, 0.48)', mid: '#3eb8ea', core: '#c9f8ff', mode: 'cool' }
  }
  if (snap.heatExact > snap.optimalMax + 3 || snap.heatExact >= 86) {
    return { outer: 'rgba(235, 72, 42, 0.56)', mid: '#ff6f3c', core: '#fff0c2', mode: 'hot' }
  }
  return { outer: 'rgba(66, 206, 128, 0.50)', mid: '#4ae08d', core: '#fff7cf', mode: 'optimal' }
}

export class LoDanCanvasFxController {
  private readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null = null
  private cssW = 640
  private cssH = 310
  private simTime = 0
  private emitAccum = 0
  private steamAccum = 0
  private disposed = false
  private seed = 13
  private targets: LoDanStageTargets | null = null
  private lastSnap: LoDanSnapshot | null = null
  private readonly particles: Particle[] = []
  private readonly arcs: HerbArcFx[] = []
  private readonly popups: PopupFx[] = []

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    try { this.ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null } catch { this.ctx = null }
    this.resize(canvas.clientWidth || 640, canvas.clientHeight || 310)
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  public setStageTargets(targets: LoDanStageTargets | null): void {
    this.targets = targets
  }

  public hasActiveEffects(): boolean {
    if (this.disposed || !this.ctx) return false
    if (this.arcs.length > 0 || this.popups.length > 0) return true
    return this.particles.some((p) => p.kind === 'spark')
  }

  public resize(width: number, height: number): void {
    if (this.disposed) return
    const w = Math.max(240, Math.round(width))
    const h = Math.max(180, Math.round(height))
    const dpr = typeof window !== 'undefined' ? Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1)) : 1
    const targetW = Math.round(w * dpr)
    const targetH = Math.round(h * dpr)
    if (this.cssW === w && this.cssH === h && this.canvas.width === targetW && this.canvas.height === targetH) return
    this.cssW = w
    this.cssH = h
    this.canvas.width = targetW
    this.canvas.height = targetH
    if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (this.lastSnap) this.renderFrame(this.lastSnap)
  }

  private resolveCauldronMouth(): { readonly x: number; readonly y: number } {
    return this.targets
      ? { x: this.targets.cauldronMouthX, y: this.targets.cauldronMouthY }
      : { x: this.cssW * 0.5, y: this.cssH * 0.62 }
  }

  private resolveHearthBase(): { readonly x: number; readonly y: number } {
    return this.targets
      ? { x: this.targets.hearthX, y: this.targets.hearthY }
      : { x: this.cssW * 0.5, y: this.cssH * 0.905 }
  }

  public emitDropBurst(windowIndex: number, timing: LoDanDropTiming, label: string): void {
    if (this.disposed) return
    const mouth = this.resolveCauldronMouth()
    if (timing === 'outside') {
      this.popups.push({ age: 0, dur: 0.9, x: mouth.x, y: Math.max(46, mouth.y - 78), text: label, fill: '#ff8e72', sizePx: 14 })
      return
    }
    const isLeft = windowIndex <= 0
    const sx = this.targets ? (isLeft ? this.targets.leftHerbX : this.targets.rightHerbX) : this.cssW * (isLeft ? 0.11 : 0.89)
    const sy = this.targets ? (isLeft ? this.targets.leftHerbY : this.targets.rightHerbY) : this.cssH * 0.72
    this.arcs.push({
      age: 0,
      dur: prefersReducedMotion() ? 0.18 : 0.46,
      sx,
      sy,
      cx: (sx + mouth.x) * 0.5,
      cy: Math.min(sy, mouth.y) - 64,
      ex: mouth.x,
      ey: mouth.y,
      col: timing === 'exact' ? '#ffe078' : '#7ef2af',
      hot: '#fffce8',
      impacted: false,
      label,
      timing,
    })
  }

  public emitStokeImpulse(): void {
    if (this.disposed || prefersReducedMotion()) return
    const hearth = this.resolveHearthBase()
    for (let i = 0; i < 8; i += 1) {
      this.particles.push({
        age: 0,
        dur: 0.45 + this.rand() * 0.25,
        x: hearth.x + (this.rand() - 0.5) * 64,
        y: hearth.y - 4,
        vx: (this.rand() - 0.5) * 95,
        vy: -110 - this.rand() * 90,
        r: 2 + this.rand() * 2.4,
        col: '#ffad42',
        hot: '#fff2be',
        kind: 'ember',
      })
    }
  }

  public emitVentImpulse(): void {
    if (this.disposed || prefersReducedMotion()) return
    const mouth = this.resolveCauldronMouth()
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i += 1) {
        this.particles.push({
          age: 0,
          dur: 0.5 + this.rand() * 0.2,
          x: mouth.x + side * 44,
          y: mouth.y + 4,
          vx: side * (75 + this.rand() * 65),
          vy: -25 - this.rand() * 35,
          r: 5 + this.rand() * 6,
          col: 'rgba(176, 232, 245, 0.45)',
          hot: 'rgba(232, 250, 255, 0.6)',
          kind: 'steam',
        })
      }
    }
  }

  public tickAndRender(dtSec: number, snap: LoDanSnapshot, isPlaying: boolean): void {
    if (this.disposed) return
    this.lastSnap = snap
    if (!this.ctx) return
    const dt = Math.min(0.05, Math.max(0.001, dtSec))
    this.simTime += dt
    const palette = resolveThermalPalette(snap)
    if (!prefersReducedMotion() && isPlaying) this.spawnAmbient(dt, snap, palette)
    this.advanceParticlesAndDraw(dt, snap, palette)
  }

  private renderFrame(snap: LoDanSnapshot): void {
    if (!this.ctx) return
    this.advanceParticlesAndDraw(0.0001, snap, resolveThermalPalette(snap))
  }

  private advanceParticlesAndDraw(dt: number, snap: LoDanSnapshot, palette: ThermalPalette): void {
    if (!this.ctx) return
    this.ctx.clearRect(0, 0, this.cssW, this.cssH)
    this.renderHearthFlames(this.ctx, snap, palette)
    this.renderParticles(this.ctx, dt)
    this.renderElixirPill(this.ctx, snap, palette)
    this.renderHerbArcs(this.ctx, dt)
    this.renderPopups(this.ctx, dt)
  }

  private spawnAmbient(dt: number, snap: LoDanSnapshot, palette: ThermalPalette): void {
    const hearth = this.resolveHearthBase()
    const mouth = this.resolveCauldronMouth()
    this.emitAccum += dt * (snap.isStoking ? 24 : 9 + snap.heatExact * 0.08)
    while (this.emitAccum >= 1 && this.particles.length < 70) {
      this.emitAccum -= 1
      this.particles.push({
        age: 0,
        dur: 0.75 + this.rand() * 0.55,
        x: hearth.x + (this.rand() - 0.5) * 62,
        y: hearth.y - 4,
        vx: (this.rand() - 0.5) * 32,
        vy: -55 - this.rand() * 55,
        r: 1.5 + this.rand() * 2,
        col: palette.mid,
        hot: palette.core,
        kind: 'ember',
      })
    }
    this.steamAccum += dt * 4.5
    while (this.steamAccum >= 1 && this.particles.length < 70) {
      this.steamAccum -= 1
      this.particles.push({
        age: 0,
        dur: 1.15 + this.rand() * 0.5,
        x: mouth.x + (this.rand() - 0.5) * 38,
        y: mouth.y,
        vx: (this.rand() - 0.5) * 18,
        vy: -32 - this.rand() * 22,
        r: 6 + this.rand() * 6,
        col: 'rgba(182, 224, 198, 0.22)',
        hot: 'rgba(235, 250, 240, 0.3)',
        kind: 'steam',
      })
    }
    if (snap.isVenting && this.rand() < dt * 16) this.emitVentImpulse()
  }

  private renderHearthFlames(ctx: CanvasRenderingContext2D, snap: LoDanSnapshot, pal: ThermalPalette): void {
    const hearth = this.resolveHearthBase()
    const cx = hearth.x
    const cy = hearth.y
    const heatScale = 0.62 + (snap.heatExact / 100) * 0.62 + (snap.isStoking ? 0.22 : 0)
    const glow = ctx.createRadialGradient(cx, cy - 6, 4, cx, cy - 6, 84 * heatScale)
    glow.addColorStop(0, pal.outer)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(cx, cy - 6, 86 * heatScale, 0, Math.PI * 2)
    ctx.fill()

    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = -3; i <= 3; i += 1) {
      const sway = Math.sin(this.simTime * (8.5 + Math.abs(i)) + i * 1.3) * (snap.isStoking ? 6.5 : 3.5)
      const baseX = cx + i * 7.5
      const h = (26 + (3 - Math.abs(i)) * 5.5) * heatScale
      const w = 15 - Math.abs(i) * 1.2
      ctx.globalAlpha = 0.52
      ctx.fillStyle = pal.mid
      ctx.beginPath()
      ctx.moveTo(baseX - w, cy + 4)
      ctx.bezierCurveTo(baseX - w * 0.9, cy - h * 0.35, baseX - w * 0.25 + sway * 0.5, cy - h * 0.78, baseX + sway, cy - h)
      ctx.bezierCurveTo(baseX + w * 0.25 + sway * 0.5, cy - h * 0.78, baseX + w * 0.9, cy - h * 0.35, baseX + w, cy + 4)
      ctx.closePath()
      ctx.fill()
      ctx.globalAlpha = 0.72
      ctx.fillStyle = pal.core
      ctx.beginPath()
      ctx.moveTo(baseX - w * 0.45, cy + 2)
      ctx.bezierCurveTo(baseX - w * 0.3, cy - h * 0.28, baseX + sway * 0.3, cy - h * 0.48, baseX + sway * 0.55, cy - h * 0.6)
      ctx.bezierCurveTo(baseX + w * 0.15 + sway * 0.3, cy - h * 0.48, baseX + w * 0.35, cy - h * 0.28, baseX + w * 0.45, cy + 2)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  private renderParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!
      p.age += dt
      if (p.age >= p.dur) { this.particles.splice(i, 1); continue }
      const u = p.age / p.dur
      p.x += p.vx * dt
      p.y += p.vy * dt
      if (p.kind === 'spark') p.vy += 210 * dt
      ctx.save()
      ctx.globalAlpha = Math.pow(1 - u, 1.35)
      if (p.kind === 'steam') {
        ctx.fillStyle = p.col
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * (0.7 + u * 0.9), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = u < 0.4 ? p.hot : p.col
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * (1 - u * 0.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  private renderElixirPill(ctx: CanvasRenderingContext2D, snap: LoDanSnapshot, pal: ThermalPalette): void {
    const mouth = this.resolveCauldronMouth()
    const cx = mouth.x
    const cy = mouth.y - 44 + (prefersReducedMotion() ? 0 : Math.sin(this.simTime * 2.4) * 3.5)
    const rCore = 12 + snap.phaseIndex * 2 + (snap.quality / 100) * 4
    const aura = ctx.createRadialGradient(cx, cy, 2, cx, cy, rCore * 2.8)
    aura.addColorStop(0, 'rgba(255, 245, 185, 0.72)')
    aura.addColorStop(0.45, pal.mode === 'hot' ? 'rgba(255, 148, 72, 0.35)' : 'rgba(116, 232, 168, 0.38)')
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(cx, cy, rCore * 2.8, 0, Math.PI * 2)
    ctx.fill()

    const orb = ctx.createRadialGradient(cx - rCore * 0.32, cy - rCore * 0.32, 1, cx, cy, rCore)
    orb.addColorStop(0, '#fffdf0')
    orb.addColorStop(0.42, '#f2d978')
    orb.addColorStop(0.85, '#64b882')
    orb.addColorStop(1, '#265c42')
    ctx.fillStyle = orb
    ctx.beginPath()
    ctx.arc(cx, cy, rCore, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(255, 236, 160, 0.55)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.ellipse(cx, cy, rCore * 1.65, rCore * 0.58, Math.sin(this.simTime * 1.1) * 0.3, 0, Math.PI * 2)
    ctx.stroke()

    if (!prefersReducedMotion()) {
      for (let k = 0; k < 3; k += 1) {
        const ang = this.simTime * 2.1 + (k * Math.PI * 2) / 3
        const mx = cx + Math.cos(ang) * rCore * 1.65
        const my = cy + Math.sin(ang) * rCore * 0.65
        ctx.fillStyle = '#fff5bd'
        ctx.beginPath()
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  private renderHerbArcs(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.arcs.length - 1; i >= 0; i -= 1) {
      const a = this.arcs[i]!
      a.age += dt
      const u = clamp01(a.age / a.dur, 1)
      const inv = 1 - u
      const px = inv * inv * a.sx + 2 * inv * u * a.cx + u * u * a.ex
      const py = inv * inv * a.sy + 2 * inv * u * a.cy + u * u * a.ey
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = a.col
      ctx.lineWidth = 3 * (1 - u * 0.4)
      ctx.globalAlpha = 0.72 * (1 - u * 0.35)
      ctx.beginPath()
      ctx.moveTo(a.sx, a.sy)
      ctx.quadraticCurveTo(a.cx, a.cy, px, py)
      ctx.stroke()
      ctx.fillStyle = a.hot
      ctx.globalAlpha = 0.95
      ctx.beginPath()
      ctx.arc(px, py, 6.5 * (1 - u * 0.25), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      if (u >= 0.95 && !a.impacted) {
        a.impacted = true
        this.spawnImpactSparks(a.ex, a.ey, a.col, a.hot)
        this.popups.push({
          age: 0,
          dur: 1.05,
          x: (a.sx + a.ex) * 0.5,
          y: a.cy + 14,
          text: a.label,
          fill: a.timing === 'exact' ? '#ffe985' : '#96f7be',
          sizePx: 15,
        })
      }
      if (a.age >= a.dur) this.arcs.splice(i, 1)
    }
  }

  private spawnImpactSparks(x: number, y: number, col: string, hot: string): void {
    if (prefersReducedMotion()) return
    for (let i = 0; i < 14; i += 1) {
      const ang = (i / 14) * Math.PI * 2 + this.rand() * 0.3
      const spd = 70 + this.rand() * 120
      this.particles.push({
        age: 0,
        dur: 0.36 + this.rand() * 0.2,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        r: 2.2 + this.rand() * 1.8,
        col,
        hot,
        kind: 'spark',
      })
    }
  }

  private renderPopups(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const pop = this.popups[i]!
      pop.age += dt
      if (pop.age >= pop.dur) { this.popups.splice(i, 1); continue }
      const u = pop.age / pop.dur
      ctx.save()
      ctx.translate(pop.x, pop.y - easeOutCubic(u) * 22)
      ctx.globalAlpha = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1
      ctx.font = `700 ${pop.sizePx}px ${UI_FONT}`
      ctx.lineWidth = 3.5
      ctx.strokeStyle = 'rgba(14, 18, 15, 0.92)'
      ctx.strokeText(pop.text, 0, 0)
      ctx.fillStyle = pop.fill
      ctx.fillText(pop.text, 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }

  public dispose(): void {
    this.disposed = true
    this.lastSnap = null
    this.targets = null
    this.particles.length = 0
    this.arcs.length = 0
    this.popups.length = 0
    this.ctx?.clearRect(0, 0, this.cssW, this.cssH)
  }
}
