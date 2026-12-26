// Shared 60 FPS procedural Canvas 2D particle FX for Tuu Phuong wine distillation steam
// and Cong Tuong anvil hammer sparks inside WuxiaMinigameShell stages (Owner 19).
import { prefersReducedMotion } from '@/presentation/motionPreference'

export type MinigameFxPreset = 'wine-steam' | 'forge-sparks'

interface FxMote {
  x: number; y: number; vx: number; vy: number
  life: number; maxLife: number; size: number; hue: number; alpha: number
}

export interface MinigameCanvasFxHandle {
  setIntensity(level01: number): void
  burst(normX?: number, normY?: number, strength?: number): void
  dispose(): void
}

function createSteamMote(w: number, h: number, intensity01: number): FxMote {
  return {
    x: w * (0.18 + Math.random() * 0.64), y: h * (0.78 + Math.random() * 0.18),
    vx: (Math.random() - 0.5) * 14, vy: -(22 + Math.random() * 32) * (0.7 + intensity01 * 0.7),
    life: 0, maxLife: 1.5 + Math.random() * 1.4, size: 3 + Math.random() * 7,
    hue: Math.random() < 0.68 ? 42 : 162, alpha: 0.24 + intensity01 * 0.26,
  }
}

function createSparkMote(w: number, h: number, intensity01: number): FxMote {
  return {
    x: w * (0.15 + Math.random() * 0.7), y: h * (0.82 + Math.random() * 0.16),
    vx: (Math.random() - 0.5) * 26, vy: -(34 + Math.random() * 54) * (0.65 + intensity01 * 0.8),
    life: 0, maxLife: 0.85 + Math.random() * 0.9, size: 1.6 + Math.random() * 2.6,
    hue: 22 + Math.random() * 24, alpha: 0.52 + intensity01 * 0.38,
  }
}

function pushBurstMotes(motes: FxMote[], preset: MinigameFxPreset, w: number, h: number, nx: number, ny: number, strength: number): void {
  const isForge = preset === 'forge-sparks'
  const baseSpd = isForge ? 95 : 55
  const lift = isForge ? 42 : 26
  const count = Math.min(28, Math.round(16 * Math.max(0.5, strength)))
  for (let i = 0; i < count; i += 1) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35
    const spd = baseSpd * (0.45 + Math.random() * 0.9) * strength
    motes.push({
      x: w * nx, y: h * ny, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - lift,
      life: 0, maxLife: 0.48 + Math.random() * 0.52,
      size: isForge ? 2 + Math.random() * 2.6 : 3.5 + Math.random() * 5,
      hue: isForge ? 32 + Math.random() * 20 : (i % 3 === 0 ? 160 : 45), alpha: 0.88,
    })
  }
}

function advanceAndPaintMotes(ctx: CanvasRenderingContext2D, motes: FxMote[], preset: MinigameFxPreset, dt: number, nowMs: number): void {
  const isSteam = preset === 'wine-steam'
  const lum = isSteam ? 74 : 66
  for (let i = motes.length - 1; i >= 0; i -= 1) {
    const m = motes[i]!
    m.life += dt
    if (m.life >= m.maxLife) { motes.splice(i, 1); continue }
    const p = m.life / m.maxLife
    m.x += m.vx * dt + (isSteam ? Math.sin(nowMs * 0.003 + i) * 14 * dt : 0)
    m.y += m.vy * dt
    if (!isSteam) m.vy += 120 * dt
    const env = Math.sin(p * Math.PI) * m.alpha
    const radius = m.size * (isSteam ? 0.8 + p * 0.9 : 1 - p * 0.45)
    ctx.beginPath()
    ctx.fillStyle = `hsla(${m.hue}, 88%, ${lum}%, ${env.toFixed(3)})`
    ctx.arc(m.x, m.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function mountMinigameCanvasFx(canvas: HTMLCanvasElement, preset: MinigameFxPreset): MinigameCanvasFxHandle {
  const motes: FxMote[] = []
  let intensity01 = 0.35, lastMs = 0, disposed = false
  let rafId: number | null = null
  let ctx: CanvasRenderingContext2D | null = null
  try {
    ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
  } catch {
    ctx = null
  }

  const step = (nowMs: number): void => {
    if (disposed || !ctx) return
    const dt = lastMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - lastMs) * 0.001)) : 0.016
    lastMs = nowMs
    const cw = Math.max(240, canvas.clientWidth || 600), ch = Math.max(140, canvas.clientHeight || 280)
    if (canvas.width !== cw) canvas.width = cw
    if (canvas.height !== ch) canvas.height = ch
    ctx.clearRect(0, 0, cw, ch)
    if (motes.length < 64 && Math.random() < 0.32 + intensity01 * 0.45) {
      motes.push(preset === 'wine-steam' ? createSteamMote(cw, ch, intensity01) : createSparkMote(cw, ch, intensity01))
    }
    advanceAndPaintMotes(ctx, motes, preset, dt, nowMs)
    rafId = window.requestAnimationFrame(step)
  }

  if (ctx && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' && !prefersReducedMotion()) {
    rafId = window.requestAnimationFrame(step)
  }

  return {
    setIntensity(level01: number) { intensity01 = Math.max(0, Math.min(1, level01)) },
    burst(normX = 0.5, normY = 0.52, strength = 1) {
      if (!disposed && !prefersReducedMotion()) pushBurstMotes(motes, preset, canvas.width || 600, canvas.height || 300, normX, normY, strength)
    },
    dispose() {
      disposed = true
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafId)
      rafId = null; motes.length = 0
    },
  }
}
