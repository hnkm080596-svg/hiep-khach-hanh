// Canvas 2D 60fps cauldron simmering vapor, curved extraction sparks, purify wave, and WebAudio SFX for Doc That.
// Driven synchronously by the modal single RAF loop for deterministic pacing.

import { getActivePinia } from 'pinia'
import type { CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import type { DocThatBubbleKind, DocThatSnapshot } from '@/core/homestead/DocThatDistillEngine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const AUDIO_PREFS_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const MAX_DPR = 2
const UI_FONT = '"Noto Serif", Georgia, serif'

export interface DocThatPoint {
  readonly x: number
  readonly y: number
}

export interface DocThatStageTargets {
  readonly slotPoints: readonly DocThatPoint[]
  readonly vialTarget: DocThatPoint
  readonly tubePeak: DocThatPoint
  readonly cauldronMouth: DocThatPoint
}

export const DOC_THAT_FALLBACK_VI: Readonly<Record<string, string>> = {
  'homestead.craftMinigames.cancelBtn': 'Rút Lò (0 Tổn Thất)',
  'homestead.craftMinigames.poison.modalTitle': 'Chiết Độc · Độc Thất',
  'homestead.craftMinigames.poison.purityLabel': 'Độ Thuần: {purity}%',
  'homestead.craftMinigames.poison.backlashLabel': 'Phản Phệ: {count}/{max}',
  'homestead.craftMinigames.poison.comboLabel': 'Liên Kích x{combo}',
  'homestead.craftMinigames.poison.cauldronLabel': 'Độc Đỉnh',
  'homestead.craftMinigames.poison.vialLabel': 'Bình Ngọc',
  'homestead.craftMinigames.poison.purifyGaugeLabel': 'Trấn Độc: {charge}/{max}',
  'homestead.craftMinigames.poison.purifyBtn': '[Space] Trấn Độc · Thanh Tẩy',
  'homestead.craftMinigames.poison.hotkeyHint': 'Phím nhanh: Q W E / A S D hoặc Click',
  'homestead.craftMinigames.poison.tiers.pass': 'Đạt',
  'homestead.craftMinigames.poison.tiers.good': 'Thượng',
  'homestead.craftMinigames.poison.tiers.perfect': 'Tuyệt',
  'homestead.craftMinigames.poison.feedback.purify': 'Trấn Độc Thanh Tẩy! +{gain}',
  'homestead.craftMinigames.poison.feedback.backlash': 'Phản Phệ!',
  'homestead.craftMinigames.poison.feedback.combo': 'Liên Kích x{combo}',
  'homestead.craftMinigames.poison.shortKinds.essence': 'Độc Tinh',
  'homestead.craftMinigames.poison.shortKinds.catalyst': 'Cổ Mẫu',
  'homestead.craftMinigames.poison.shortKinds.miasma': 'Chướng Khí',
  'homestead.craftMinigames.poison.instructions': 'Chạm Độc Tinh (lục) và Cổ Mẫu (tím) để dẫn tinh chất vào Bình Ngọc, tránh Chướng Khí (đỏ) và kích hoạt Trấn Độc [Space] khi đầy 4 điểm.',
  'homestead.craftMinigames.poison.claimBtn': 'Thu Độc Dược',
}

export function measureDocThatStageTargets(
  chamber: HTMLElement | null,
  slotButtons: readonly (HTMLElement | null)[],
  vialBox: HTMLElement | null,
  cauldronBox: HTMLElement | null,
): DocThatStageTargets | null {
  if (!chamber || !vialBox || !cauldronBox || slotButtons.length < 6) return null
  const cr = chamber.getBoundingClientRect()
  const vr = vialBox.getBoundingClientRect()
  const caul = cauldronBox.getBoundingClientRect()
  if (cr.width <= 0 || cr.height <= 0 || vr.width <= 0 || caul.width <= 0) return null
  const scaleX = Math.max(0.1, chamber.clientWidth > 0 ? cr.width / chamber.clientWidth : 1)
  const scaleY = Math.max(0.1, chamber.clientHeight > 0 ? cr.height / chamber.clientHeight : 1)
  const slotPoints: DocThatPoint[] = []
  for (let i = 0; i < 6; i += 1) {
    const btn = slotButtons[i]
    if (!btn) return null
    const sr = btn.getBoundingClientRect()
    if (sr.width <= 0) return null
    slotPoints.push({
      x: (sr.left - cr.left + sr.width * 0.5) / scaleX,
      y: (sr.top - cr.top + sr.height * 0.45) / scaleY,
    })
  }
  return {
    slotPoints,
    vialTarget: { x: (vr.left - cr.left + vr.width * 0.5) / scaleX, y: (vr.top - cr.top + vr.height * 0.56) / scaleY },
    tubePeak: { x: (cr.width * 0.72) / scaleX, y: (cr.height * 0.16) / scaleY },
    cauldronMouth: {
      x: (caul.left - cr.left + caul.width * 0.5) / scaleX,
      y: (caul.top - cr.top + caul.height * 0.22) / scaleY,
    },
  }
}

interface VaporParticle {
  age: number
  dur: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  col: string
  kind: 'vapor' | 'spark'
}

interface ExtractStreamFx {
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
}

interface RingWaveFx {
  age: number
  dur: number
  x: number
  y: number
  maxR: number
  col: string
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

export class DocThatAudioController {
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
    g.gain.linearRampToValueAtTime(Math.max(0.002, gainPeak), t0 + 0.01)
    g.gain.exponentialRampToValueAtTime(0.001, t0 + durSec)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + durSec + 0.015)
  }

  public playBubbleTap(kind: DocThatBubbleKind, combo: number): void {
    const h = this.ensureCtx()
    if (!h) return
    try {
      const pitch = 1 + Math.min(4, Math.max(0, combo)) * 0.045
      if (kind === 'essence') {
        this.tone(h.ctx, 'sine', 523.25 * pitch, 659.25 * pitch, 0.085 * h.vol, 0.14)
      } else if (kind === 'catalyst') {
        this.tone(h.ctx, 'sine', 659.25 * pitch, 783.99 * pitch, 0.095 * h.vol, 0.18)
        this.tone(h.ctx, 'triangle', 987.77 * pitch, 987.77 * pitch, 0.075 * h.vol, 0.2, 0.045)
      } else if (kind === 'miasma') {
        this.tone(h.ctx, 'sawtooth', 165, 82, 0.095 * h.vol, 0.18)
      }
    } catch (err) { void err }
  }

  public playPurify(): void {
    const h = this.ensureCtx()
    if (!h) return
    try {
      const triad = [523.25, 659.25, 783.99, 1046.5]
      triad.forEach((hz, i) => this.tone(h.ctx, 'sine', hz, hz, 0.09 * h.vol, 0.22, i * 0.045))
    } catch (err) { void err }
  }

  public playComplete(won: boolean, grade: CraftMinigameGrade): void {
    const h = this.ensureCtx()
    if (!h) return
    try {
      if (!won) { this.tone(h.ctx, 'triangle', 170, 82, 0.11 * h.vol, 0.26); return }
      const notes = grade === 'perfect' ? [523.25, 659.25, 783.99, 1046.5] : grade === 'good' ? [523.25, 659.25, 783.99] : [440, 523.25]
      notes.forEach((hz, i) => this.tone(h.ctx, 'sine', hz, hz, 0.095 * h.vol, 0.25, i * 0.07))
    } catch (err) { void err }
  }

  public dispose(): void {
    this.disposed = true
    if (this.ctx && typeof this.ctx.close === 'function') void this.ctx.close().catch(() => {})
    this.ctx = null
  }
}

export class DocThatCanvasFxController {
  private readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null = null
  private cssW = 640
  private cssH = 310
  private simTime = 0
  private vaporAccum = 0
  private disposed = false
  private seed = 29
  private targets: DocThatStageTargets | null = null
  private lastSnap: DocThatSnapshot | null = null
  private readonly particles: VaporParticle[] = []
  private readonly streams: ExtractStreamFx[] = []
  private readonly rings: RingWaveFx[] = []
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

  public setStageTargets(targets: DocThatStageTargets | null): void {
    this.targets = targets
  }

  public hasActiveEffects(): boolean {
    if (this.disposed || !this.ctx) return false
    if (this.streams.length > 0 || this.rings.length > 0 || this.popups.length > 0) return true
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

  private slotCoords(slotIndex: number): DocThatPoint {
    const measured = this.targets?.slotPoints[slotIndex]
    if (measured) return measured
    const col = slotIndex >= 0 ? slotIndex % 3 : 1
    const row = slotIndex >= 0 ? Math.floor(slotIndex / 3) : 1
    return {
      x: this.cssW * (0.145 + col * 0.195),
      y: this.cssH * (0.22 + row * 0.25),
    }
  }

  private vialCoords(): DocThatPoint {
    return this.targets?.vialTarget ?? { x: this.cssW * 0.855, y: this.cssH * 0.58 }
  }

  private tubePeakCoords(): DocThatPoint {
    return this.targets?.tubePeak ?? { x: this.cssW * 0.68, y: this.cssH * 0.16 }
  }

  public emitExtraction(slotIndex: number, kind: 'essence' | 'catalyst', purityDelta: number, comboText?: string): void {
    if (this.disposed) return
    const pt = this.slotCoords(slotIndex)
    const vial = this.vialCoords()
    const peak = this.tubePeakCoords()
    const isCat = kind === 'catalyst'
    const col = isCat ? '#c88aff' : '#58eb9a'
    const hot = isCat ? '#ffe89c' : '#e0fff0'
    this.rings.push({ age: 0, dur: 0.34, x: pt.x, y: pt.y, maxR: 42, col })
    this.popups.push({ age: 0, dur: 0.85, x: pt.x, y: pt.y - 16, text: `+${purityDelta}`, fill: hot, sizePx: 16 })
    if (comboText) {
      this.popups.push({ age: 0, dur: 0.95, x: pt.x, y: pt.y - 36, text: comboText, fill: '#ffe078', sizePx: 13 })
    }
    if (prefersReducedMotion()) return
    this.spawnBurstSparks(pt.x, pt.y, col, 10)
    this.streams.push({
      age: 0,
      dur: 0.48,
      sx: pt.x,
      sy: pt.y,
      cx: peak.x,
      cy: peak.y,
      ex: vial.x,
      ey: vial.y,
      col,
      hot,
      impacted: false,
    })
  }

  public emitBacklash(slotIndex: number, label: string): void {
    if (this.disposed) return
    const pt = this.slotCoords(slotIndex)
    this.rings.push({ age: 0, dur: 0.42, x: pt.x, y: pt.y, maxR: 54, col: '#ff6454' })
    this.popups.push({ age: 0, dur: 0.95, x: pt.x, y: pt.y - 16, text: label, fill: '#ff9688', sizePx: 15 })
    if (!prefersReducedMotion()) this.spawnBurstSparks(pt.x, pt.y, '#ff6454', 12)
  }

  public emitPurifyWave(clearedSlots: readonly number[], label: string): void {
    if (this.disposed) return
    const cx = this.targets?.cauldronMouth.x ?? this.cssW * 0.34
    const cy = this.cssH * 0.38
    const vial = this.vialCoords()
    const peak = this.tubePeakCoords()
    this.rings.push({ age: 0, dur: 0.55, x: cx, y: cy, maxR: this.cssW * 0.34, col: '#ffe47a' })
    this.popups.push({ age: 0, dur: 1.1, x: cx, y: cy - 18, text: label, fill: '#fff1a6', sizePx: 16 })
    if (prefersReducedMotion()) return
    const origins = clearedSlots.length > 0 ? clearedSlots : [1, 4]
    for (const idx of origins) {
      const pt = this.slotCoords(idx)
      this.spawnBurstSparks(pt.x, pt.y, '#ffe47a', 8)
      this.streams.push({
        age: 0,
        dur: 0.52,
        sx: pt.x,
        sy: pt.y,
        cx: peak.x,
        cy: peak.y,
        ex: vial.x,
        ey: vial.y,
        col: '#82f5b4',
        hot: '#fff5b8',
        impacted: false,
      })
    }
  }

  private spawnBurstSparks(x: number, y: number, col: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * Math.PI * 2 + this.rand() * 0.4
      const spd = 65 + this.rand() * 110
      this.particles.push({
        age: 0,
        dur: 0.32 + this.rand() * 0.2,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        r: 2 + this.rand() * 2,
        col,
        kind: 'spark',
      })
    }
  }

  public tickAndRender(dtSec: number, snap: DocThatSnapshot, isPlaying: boolean): void {
    if (this.disposed) return
    this.lastSnap = snap
    if (!this.ctx) return
    const dt = Math.min(0.05, Math.max(0.001, dtSec))
    this.simTime += dt
    if (!prefersReducedMotion() && isPlaying) this.spawnSimmerVapor(dt)
    this.advanceAndDraw(dt, snap)
  }

  private renderFrame(snap: DocThatSnapshot): void {
    if (!this.ctx) return
    this.advanceAndDraw(0.0001, snap)
  }

  private advanceAndDraw(dt: number, snap: DocThatSnapshot): void {
    if (!this.ctx) return
    this.ctx.clearRect(0, 0, this.cssW, this.cssH)
    this.renderCauldronMist(this.ctx, snap)
    this.renderParticles(this.ctx, dt)
    this.renderStreams(this.ctx, dt)
    this.renderRings(this.ctx, dt)
    this.renderPopups(this.ctx, dt)
  }

  private spawnSimmerVapor(dt: number): void {
    const mouth = this.targets?.cauldronMouth ?? { x: this.cssW * 0.34, y: this.cssH * 0.78 }
    this.vaporAccum += dt * 7
    while (this.vaporAccum >= 1 && this.particles.length < 75) {
      this.vaporAccum -= 1
      const isViolet = this.rand() < 0.35
      this.particles.push({
        age: 0,
        dur: 1.05 + this.rand() * 0.55,
        x: mouth.x + (this.rand() - 0.5) * 90,
        y: mouth.y,
        vx: (this.rand() - 0.5) * 18,
        vy: -28 - this.rand() * 26,
        r: 6 + this.rand() * 8,
        col: isViolet ? 'rgba(176, 114, 232, 0.22)' : 'rgba(84, 218, 146, 0.22)',
        kind: 'vapor',
      })
    }
  }

  private renderCauldronMist(ctx: CanvasRenderingContext2D, snap: DocThatSnapshot): void {
    const mouth = this.targets?.cauldronMouth ?? { x: this.cssW * 0.34, y: this.cssH * 0.79 }
    const cx = mouth.x
    const cy = mouth.y
    const pulse = prefersReducedMotion() ? 1 : 0.92 + Math.sin(this.simTime * 3) * 0.08
    const rad = (78 + Math.min(30, snap.purity * 0.2)) * pulse
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad)
    grad.addColorStop(0, 'rgba(92, 236, 156, 0.32)')
    grad.addColorStop(0.5, 'rgba(148, 86, 214, 0.16)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  private renderParticles(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]!
      p.age += dt
      if (p.age >= p.dur) { this.particles.splice(i, 1); continue }
      const u = p.age / p.dur
      p.x += p.vx * dt
      p.y += p.vy * dt
      ctx.save()
      ctx.globalAlpha = Math.pow(1 - u, 1.35)
      if (p.kind === 'spark') ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = p.col
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.kind === 'vapor' ? p.r * (0.7 + u * 0.8) : p.r * (1 - u * 0.45), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  private renderStreams(ctx: CanvasRenderingContext2D, dt: number): void {
    for (let i = this.streams.length - 1; i >= 0; i -= 1) {
      const s = this.streams[i]!
      s.age += dt
      const u = clamp01(s.age / s.dur, 1)
      const inv = 1 - u
      const px = inv * inv * s.sx + 2 * inv * u * s.cx + u * u * s.ex
      const py = inv * inv * s.sy + 2 * inv * u * s.cy + u * u * s.ey
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = s.col
      ctx.lineWidth = 2.6 * (1 - u * 0.35)
      ctx.globalAlpha = 0.65 * (1 - u * 0.4)
      ctx.beginPath()
      ctx.moveTo(s.sx, s.sy)
      ctx.quadraticCurveTo(s.cx, s.cy, px, py)
      ctx.stroke()
      ctx.fillStyle = s.hot
      ctx.globalAlpha = 0.92
      ctx.beginPath()
      ctx.arc(px, py, 5.5 * (1 - u * 0.25), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      if (u >= 0.95 && !s.impacted) {
        s.impacted = true
        this.spawnBurstSparks(s.ex, s.ey, s.col, 8)
      }
      if (s.age >= s.dur) this.streams.splice(i, 1)
    }
  }

  private renderRings(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i]!
      r.age += dt
      if (r.age >= r.dur) { this.rings.splice(i, 1); continue }
      const u = r.age / r.dur
      ctx.globalAlpha = Math.pow(1 - u, 1.5) * 0.85
      ctx.strokeStyle = r.col
      ctx.lineWidth = 3 * (1 - u * 0.5)
      ctx.beginPath()
      ctx.arc(r.x, r.y, 12 + r.maxR * easeOutCubic(u), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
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
      ctx.translate(pop.x, pop.y - easeOutCubic(u) * 20)
      ctx.globalAlpha = u > 0.62 ? 1 - (u - 0.62) / 0.38 : 1
      ctx.font = `700 ${pop.sizePx}px ${UI_FONT}`
      ctx.lineWidth = 3.2
      ctx.strokeStyle = 'rgba(10, 14, 12, 0.92)'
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
    this.streams.length = 0
    this.rings.length = 0
    this.popups.length = 0
    this.ctx?.clearRect(0, 0, this.cssW, this.cssH)
  }
}
