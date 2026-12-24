// Zero-GC Calligraphic Stroke-Blade Eruption Pool & Brush Geometry Helpers for Vo Dang Ngan Cau Thiet Hoach.
// Extracted from ws3dVfxVoDangGlyphEngine.ts so each module stays compact (< 550 LOC) and low complexity.

import * as THREE from 'three'
import type { HanziCharacterStrokes } from './ws3dVfxVoDangHanziMedians'

const NOOP_RAYCAST = (): void => undefined
const STROKE_BLADE_SLOTS = 36
export const LIVE_CANVAS_SIZE = 96
export const FIXED_LIFT_PAUSE_SEC = 0.018

export interface PreparedStroke {
  readonly pts: readonly (readonly [number, number])[]
  readonly cumLen: readonly number[]
  readonly totalLen: number
  readonly midX: number
  readonly midY: number
  readonly angleRad: number
}

export function prepareCharacterStrokes(raw: HanziCharacterStrokes): readonly PreparedStroke[] {
  return raw.map((pts) => {
    const cum: number[] = [0]
    for (let i = 1; i < pts.length; i += 1) {
      const d = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
      cum.push(cum[i - 1]! + d)
    }
    const totalLen = Math.max(2, cum[cum.length - 1] ?? 2)
    const pFirst = pts[0]!
    const pLast = pts[pts.length - 1]!
    const midPt = pts[Math.floor(pts.length * 0.5)]!
    return {
      pts,
      cumLen: cum,
      totalLen,
      midX: midPt[0],
      midY: midPt[1],
      angleRad: Math.atan2(-(pLast[1] - pFirst[1]), pLast[0] - pFirst[0]),
    }
  })
}

export function computeFixedDurationBrushSpeed(strokes: readonly PreparedStroke[], targetDrawSec: number): {
  readonly speedPxPerSec: number
  readonly liftSec: number
} {
  const totalLen = strokes.reduce((acc, s) => acc + s.totalLen, 0)
  const lifts = Math.max(0, strokes.length - 1)
  const maxLiftBudget = targetDrawSec * 0.24
  const liftSec = lifts > 0 ? Math.min(FIXED_LIFT_PAUSE_SEC, maxLiftBudget / lifts) : 0
  const drawOnlySec = Math.max(0.08, targetDrawSec - lifts * liftSec)
  return { speedPxPerSec: totalLen / drawOnlySec, liftSec }
}

export function evalPointAtArc(st: PreparedStroke, arcPx: number): readonly [number, number] {
  const clamped = Math.max(0, Math.min(st.totalLen, arcPx))
  for (let i = 0; i < st.cumLen.length - 1; i += 1) {
    const a0 = st.cumLen[i]!
    const a1 = st.cumLen[i + 1]!
    if (clamped <= a1 || i === st.cumLen.length - 2) {
      const t = a1 > a0 + 1e-4 ? (clamped - a0) / (a1 - a0) : 0
      const p0 = st.pts[i]!
      const p1 = st.pts[i + 1]!
      return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]
    }
  }
  return st.pts[st.pts.length - 1]!
}

export function charBrushRadiusAtU(u: number): number {
  if (u < 0.11) return 2.5 + 1.35 * Math.sin((u / 0.11) * Math.PI * 0.68)
  if (u < 0.46) return 3.7 - 0.55 * ((u - 0.11) / 0.35)
  const t = (u - 0.46) / 0.54
  return 3.15 * Math.pow(1 - t, 1.45) + 0.72
}

export function slashBrushRadiusAtU(u: number): number {
  if (u < 0.12) return 3.2 + 2.05 * Math.sin((u / 0.12) * Math.PI * 0.65)
  if (u < 0.42) return 5.05 - 0.95 * ((u - 0.12) / 0.30)
  const t = (u - 0.42) / 0.58
  return 4.10 * Math.pow(1 - t, 1.65) + 0.48
}

const BLADE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const BLADE_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uCrimson;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv);
  float alpha = clamp(tex.a * uOpacity, 0.0, 1.0);
  if (alpha <= 0.015) discard;
  vec3 col = mix(tex.rgb, vec3(0.88, 0.18, 0.12), uCrimson * 0.72);
  gl_FragColor = vec4(col, alpha);
}
`

function createTaperedBrushBladeTexture(): THREE.DataTexture {
  const W = 64
  const H = 16
  const rgba = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y += 1) {
    const ny = (y + 0.5 - H * 0.5) / (H * 0.5)
    for (let x = 2; x < W - 2; x += 1) {
      const u = (x - 2) / (W - 5)
      const halfThick = u > 0.84
        ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.84) / 0.16, 2))) * 0.82
        : Math.pow(u / 0.84, 1.35) * 0.82
      const d = Math.abs(ny)
      if (d > halfThick + 0.18) continue
      const paperA = Math.max(0, Math.min(1, (halfThick + 0.18 - d) / 0.24)) * 0.75
      const inkA = d <= halfThick ? Math.min(1, (halfThick - d) / 0.20 + 0.35) : 0
      const outA = inkA + paperA * (1 - inkA)
      if (outA <= 0.01) continue
      const i = (y * W + x) * 4
      rgba[i] = Math.round((15 * inkA + 236 * paperA * (1 - inkA)) / outA)
      rgba[i + 1] = Math.round((17 * inkA + 224 * paperA * (1 - inkA)) / outA)
      rgba[i + 2] = Math.round((23 * inkA + 198 * paperA * (1 - inkA)) / outA)
      rgba[i + 3] = Math.round(outA * 255)
    }
  }
  const tex = new THREE.DataTexture(rgba, W, H, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

interface StrokeBladeParticle {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  active: boolean
  elapsedSec: number
  ttlSec: number
  originWx: number
  originWy: number
  originWz: number
  planeOffsetX: number
  planeOffsetY: number
  planeVelX: number
  planeVelY: number
  rollRad: number
  lengthM: number
  thickM: number
}

export class Ws3dVfxVoDangStrokeBladePool {
  public readonly root = new THREE.Group()
  private readonly bladeTex = createTaperedBrushBladeTexture()
  private readonly slots: StrokeBladeParticle[] = []
  private cursor = 0
  private disposed = false

  constructor(sharedQuadGeo: THREE.PlaneGeometry) {
    this.root.name = 'WS3D_VoDangStrokeBlades'
    this.root.raycast = NOOP_RAYCAST
    for (let i = 0; i < STROKE_BLADE_SLOTS; i += 1) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: this.bladeTex }, uOpacity: { value: 0 }, uCrimson: { value: 0 } },
        vertexShader: BLADE_VERT, fragmentShader: BLADE_FRAG,
        transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })
      const mesh = new THREE.Mesh(sharedQuadGeo, mat)
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 24; mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.slots.push({
        mesh, mat, active: false, elapsedSec: 0, ttlSec: 0.24,
        originWx: 0, originWy: 0, originWz: 0,
        planeOffsetX: 0, planeOffsetY: 0, planeVelX: 0, planeVelY: 0,
        rollRad: 0, lengthM: 0.85, thickM: 0.16,
      })
    }
  }

  public spawnEruption(opts: {
    readonly strokes: readonly PreparedStroke[]
    readonly wx: number
    readonly wy: number
    readonly wz: number
    readonly baseSizeM: number
    readonly blastScale: number
  }): void {
    if (this.disposed) return
    const count = Math.max(6, Math.min(18, opts.strokes.length + 4))
    for (let i = 0; i < count; i += 1) {
      const b = this.slots[this.cursor++ % STROKE_BLADE_SLOTS]!
      const st = opts.strokes[i % opts.strokes.length]!
      const nx = (st.midX / LIVE_CANVAS_SIZE - 0.5) * opts.baseSizeM * 0.72
      const ny = (0.5 - st.midY / LIVE_CANVAS_SIZE) * opts.baseSizeM * 0.72
      const radialAng = Math.hypot(nx, ny) > 0.05
        ? Math.atan2(ny, nx) + ((i & 1) === 0 ? 0.16 : -0.16)
        : (i / count) * Math.PI * 2
      const blendAng = i < opts.strokes.length ? radialAng * 0.72 + st.angleRad * 0.28 : radialAng
      const speed = (3.8 + (i % 4) * 0.85) * opts.blastScale

      b.active = true; b.elapsedSec = 0; b.ttlSec = 0.22 + (i % 3) * 0.03
      b.originWx = opts.wx; b.originWy = opts.wy; b.originWz = opts.wz
      b.planeOffsetX = nx * 0.55; b.planeOffsetY = ny * 0.55
      b.planeVelX = Math.cos(blendAng) * speed; b.planeVelY = Math.sin(blendAng) * speed
      b.rollRad = blendAng
      b.lengthM = (0.68 + (i % 3) * 0.20) * opts.blastScale
      b.thickM = (0.14 + (i % 2) * 0.04) * Math.sqrt(opts.blastScale)
      b.mat.uniforms.uCrimson!.value = i % 3 === 0 ? 1 : 0.25
      b.mat.uniforms.uOpacity!.value = 0.96
      b.mesh.visible = true
    }
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    const rightX = Math.cos(camYawRad)
    const rightZ = -Math.sin(camYawRad)
    for (const b of this.slots) {
      if (!b.active) continue
      b.elapsedSec += dtSec
      if (b.elapsedSec >= b.ttlSec) {
        b.active = false; b.mesh.visible = false
        continue
      }
      const u = b.elapsedSec / Math.max(0.05, b.ttlSec)
      const drag = 1 - 0.55 * dtSec * 8
      b.planeVelX *= drag; b.planeVelY *= drag
      b.planeOffsetX += b.planeVelX * dtSec; b.planeOffsetY += b.planeVelY * dtSec
      b.mesh.position.set(
        b.originWx + rightX * b.planeOffsetX,
        b.originWy + b.planeOffsetY,
        b.originWz + rightZ * b.planeOffsetX,
      )
      b.mesh.scale.set(b.lengthM * (1.05 - 0.30 * u), b.thickM * (1 - 0.45 * u), 1)
      b.mesh.rotation.set(0, camYawRad, b.rollRad, 'YXZ')
      b.mat.uniforms.uOpacity!.value = (1 - u * u) * 0.95
    }
  }

  public getActiveCount(): number {
    let n = 0
    for (const b of this.slots) if (b.active) n += 1
    return n
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const b of this.slots) b.mat.dispose()
    this.bladeTex.dispose()
    this.root.parent?.remove(this.root)
  }
}
