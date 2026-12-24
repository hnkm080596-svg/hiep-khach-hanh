// Compact HD-2D integer-pixel overhead/torso target-stack pip clusters for Slice C Sect marks:
// - Tam Gioi (tam_gioi_tinh_viem): 3 crimson-gold pixel lotus embers (1/3, 2/3, flashing 3/3)
// - Chan Vo (bac_dau_that_tinh): 7 cyan-gold Big Dipper constellation star pips (gold flash at 6-7)
// - Bat Quai (luong_nghi_chan): orbiting/locking Yin (azure-ink) + Yang (amber-white) pixel half-orbs
// Pure nearest-neighbor DataTextures (zero blurry canvas gradients, zero network fetches, zero nameplate overlap).

import * as THREE from 'three'
import type { ActorDebuffVisual, WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'

export type TargetStackPipKind = 'tam_gioi_tinh_viem' | 'bac_dau_that_tinh' | 'luong_nghi_chan' | 'thiet_hoach_an'

export interface ActiveTargetStackPipSnapshot {
  readonly enemyId: string
  readonly kind: TargetStackPipKind
  readonly stacks: number
  readonly maxStacks: number
  readonly flashing: boolean
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly visible: boolean
}

interface TargetStackPipSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  active: boolean
  enemyId: string | null
  kind: TargetStackPipKind
  stacks: number
  maxStacks: number
  flashing: boolean
  elapsedSec: number
  wx: number
  wy: number
  wz: number
  baseYOffsetM: number
  lateralOffsetM: number
}

const MAX_STACK_PIP_SLOTS = 32
const NORMAL_PIP_Y_M = 1.94
const BOSS_PIP_Y_M = 2.54
const TALL_BOSS_PIP_Y_M = 2.68
const TALL_BOSS_PACK_IDS = new Set(['boss_tu_tuong_co_ton'])
const NOOP_RAYCAST = (): void => undefined
const OUTLINE_INK: readonly [number, number, number, number] = [18, 20, 28, 255]

const SUPPORTED_STACK_KINDS = new Set<string>([
  'tam_gioi_tinh_viem',
  'bac_dau_that_tinh',
  'luong_nghi_chan',
  'thiet_hoach_an',
])

const PIP_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const PIP_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec4 tex = texture2D(uMap, vUv);
  float alpha = tex.a * uOpacity;
  if (alpha < 0.5) discard;
  gl_FragColor = vec4(tex.rgb, alpha);
}
`

type Rgba = readonly [number, number, number, number]

class PixelGrid {
  public readonly w: number
  public readonly h: number
  public readonly data: Uint8Array

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.data = new Uint8Array(w * h * 4)
  }

  public plot(x: number, y: number, c: Rgba): void {
    const ix = Math.round(x)
    const iy = Math.round(y)
    if (ix < 1 || ix >= this.w - 1 || iy < 1 || iy >= this.h - 1) return
    // DataTexture flipY=false: row 0 is bottom (v=0), so invert y so y=0 is visually TOP.
    const row = this.h - 1 - iy
    const off = (row * this.w + ix) * 4
    this.data[off] = c[0]
    this.data[off + 1] = c[1]
    this.data[off + 2] = c[2]
    this.data[off + 3] = c[3]
  }

  public fillDisc(cx: number, cy: number, r: number, c: Rgba): void {
    const ir = Math.ceil(r)
    for (let dy = -ir; dy <= ir; dy += 1) {
      for (let dx = -ir; dx <= ir; dx += 1) {
        if (dx * dx + dy * dy <= r * r + 0.2) this.plot(cx + dx, cy + dy, c)
      }
    }
  }

  public drawLine(x0: number, y0: number, x1: number, y1: number, c: Rgba): void {
    let ix0 = Math.round(x0)
    let iy0 = Math.round(y0)
    const ix1 = Math.round(x1)
    const iy1 = Math.round(y1)
    const dx = Math.abs(ix1 - ix0)
    const dy = Math.abs(iy1 - iy0)
    const sx = ix0 < ix1 ? 1 : -1
    const sy = iy0 < iy1 ? 1 : -1
    let err = dx - dy
    for (let step = 0; step < 96; step += 1) {
      this.plot(ix0, iy0, c)
      if (ix0 === ix1 && iy0 === iy1) break
      const e2 = err * 2
      if (e2 > -dy) { err -= dy; ix0 += sx }
      if (e2 < dx) { err += dx; iy0 += sy }
    }
  }

  public applySelOutOutline(ink: Rgba = OUTLINE_INK): void {
    const src = new Uint8Array(this.data)
    for (let row = 1; row < this.h - 1; row += 1) {
      for (let x = 1; x < this.w - 1; x += 1) {
        const off = (row * this.w + x) * 4
        if (src[off + 3]! >= 200) continue
        const n =
          (src[((row - 1) * this.w + x) * 4 + 3]! >= 200 ? 1 : 0) +
          (src[((row + 1) * this.w + x) * 4 + 3]! >= 200 ? 1 : 0) +
          (src[(row * this.w + x - 1) * 4 + 3]! >= 200 ? 1 : 0) +
          (src[(row * this.w + x + 1) * 4 + 3]! >= 200 ? 1 : 0)
        if (n >= 1) {
          this.data[off] = ink[0]
          this.data[off + 1] = ink[1]
          this.data[off + 2] = ink[2]
          this.data[off + 3] = ink[3]
        }
      }
    }
  }

  public toDataTexture(): THREE.DataTexture {
    const tex = new THREE.DataTexture(this.data, this.w, this.h, THREE.RGBAFormat)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.magFilter = THREE.NearestFilter
    tex.minFilter = THREE.NearestFilter
    tex.generateMipmaps = false
    tex.flipY = false
    tex.needsUpdate = true
    return tex
  }
}

const EMBER_UNLIT_HW: readonly number[] = [0, 2, 2, 2, 2, 1]
const EMBER_LIT_HW: readonly number[] = [0, 0, 1, 2, 2, 2, 2, 2, 1]

function pickLitEmberColor(dx: number, dy: number, outer: Rgba, mid: Rgba, core: Rgba): Rgba {
  const ax = Math.abs(dx)
  if (ax === 0 && dy >= -2 && dy <= 1) return core
  if (ax <= 1 && dy >= -3 && dy <= 2) return mid
  return outer
}

function drawLotusEmberIcon(g: PixelGrid, cx: number, cy: number, lit: boolean, brightFlash: boolean): void {
  if (!lit) {
    for (let dy = -3; dy <= 2; dy += 1) {
      const hw = EMBER_UNLIT_HW[dy + 3] ?? 1
      for (let dx = -hw; dx <= hw; dx += 1) {
        const col: Rgba = dx === 0 && dy === 0 ? [108, 72, 62, 255] : [68, 44, 42, 255]
        g.plot(cx + dx, cy + dy, col)
      }
    }
    return
  }
  const outer: Rgba = brightFlash ? [240, 128, 36, 255] : [206, 48, 34, 255]
  const mid: Rgba = brightFlash ? [244, 212, 92, 255] : [242, 146, 44, 255]
  const core: Rgba = brightFlash ? [244, 242, 216, 255] : [244, 224, 126, 255]
  g.plot(cx - 4, cy + 2, outer); g.plot(cx - 3, cy + 1, outer); g.plot(cx - 3, cy + 2, mid)
  g.plot(cx + 4, cy + 2, outer); g.plot(cx + 3, cy + 1, outer); g.plot(cx + 3, cy + 2, mid)
  for (let dy = -5; dy <= 3; dy += 1) {
    const hw = EMBER_LIT_HW[dy + 5] ?? 1
    for (let dx = -hw; dx <= hw; dx += 1) {
      g.plot(cx + dx, cy + dy, pickLitEmberColor(dx, dy, outer, mid, core))
    }
  }
  if (brightFlash) {
    g.plot(cx - 1, cy - 6, core)
    g.plot(cx + 2, cy - 5, mid)
  }
}

function buildThietHoachTexture(stacks: number, flashAlt: boolean): THREE.DataTexture {
  const g = new PixelGrid(48, 22)
  const positions: readonly [number, number][] = [[10, 12], [24, 10], [38, 12]]
  const primed = stacks >= 3 && flashAlt
  for (let i = 0; i < 3; i += 1) {
    const [cx, cy] = positions[i]!
    const lit = i < stacks
    const border: Rgba = !lit ? [66, 72, 86, 255] : primed ? [242, 222, 118, 255] : [206, 56, 38, 255]
    const core: Rgba = !lit ? [36, 40, 50, 255] : primed ? [242, 242, 232, 255] : [218, 234, 244, 255]
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const isEdge = Math.abs(dx) === 4 || Math.abs(dy) === 4
        const isCross = dx === 0 || dy === 0
        g.plot(cx + dx, cy + dy, isEdge ? border : isCross ? core : [22, 26, 36, 255])
      }
    }
  }
  g.applySelOutOutline()
  return g.toDataTexture()
}

function buildTamGioiTexture(stacks: number, flashAlt: boolean): THREE.DataTexture {
  const g = new PixelGrid(48, 22)
  const positions: readonly [number, number][] = [[10, 13], [24, 10], [38, 13]]
  const isPrimedFlash = stacks >= 3 && flashAlt
  for (let i = 0; i < 3; i += 1) {
    const [cx, cy] = positions[i]!
    const lit = i < stacks
    const bright = isPrimedFlash || (stacks === 2 && lit && flashAlt)
    drawLotusEmberIcon(g, cx, cy, lit, bright)
  }
  g.applySelOutOutline()
  return g.toDataTexture()
}

const BIG_DIPPER_STARS: readonly [number, number][] = [
  [8, 9],
  [17, 11],
  [26, 15],
  [35, 19],
  [39, 25],
  [52, 24],
  [55, 13],
]
const BIG_DIPPER_EDGES: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3],
]

function drawStarPip(g: PixelGrid, cx: number, cy: number, lit: boolean, goldFlash: boolean): void {
  if (!lit) {
    const dim: Rgba = [66, 92, 128, 255]
    g.plot(cx, cy, [104, 136, 174, 255])
    g.plot(cx - 1, cy, dim); g.plot(cx + 1, cy, dim); g.plot(cx, cy - 1, dim); g.plot(cx, cy + 1, dim)
    return
  }
  const ray: Rgba = goldFlash ? [242, 184, 52, 255] : [74, 182, 240, 255]
  const mid: Rgba = goldFlash ? [244, 224, 120, 255] : [168, 232, 244, 255]
  const core: Rgba = [244, 244, 234, 255]
  for (let d = -3; d <= 3; d += 1) {
    const c = Math.abs(d) <= 1 ? mid : ray
    g.plot(cx + d, cy, c)
    g.plot(cx, cy + d, c)
  }
  g.plot(cx - 1, cy - 1, ray); g.plot(cx + 1, cy - 1, ray)
  g.plot(cx - 1, cy + 1, ray); g.plot(cx + 1, cy + 1, ray)
  g.plot(cx, cy, core)
}

function buildChanVoTexture(stacks: number, flashAlt: boolean): THREE.DataTexture {
  const g = new PixelGrid(64, 32)
  const goldReady = stacks >= 6 && flashAlt
  const lineLit: Rgba = goldReady ? [242, 206, 88, 255] : [86, 198, 242, 255]
  const lineDim: Rgba = [48, 68, 96, 255]
  for (const [i0, i1] of BIG_DIPPER_EDGES) {
    const [x0, y0] = BIG_DIPPER_STARS[i0]!
    const [x1, y1] = BIG_DIPPER_STARS[i1]!
    const activeEdge = i0 < stacks && i1 < stacks
    g.drawLine(x0, y0, x1, y1, activeEdge ? lineLit : lineDim)
  }
  for (let i = 0; i < BIG_DIPPER_STARS.length; i += 1) {
    const [sx, sy] = BIG_DIPPER_STARS[i]!
    drawStarPip(g, sx, sy, i < stacks, goldReady)
  }
  g.applySelOutOutline()
  return g.toDataTexture()
}

function drawHalfOrb(g: PixelGrid, cx: number, cy: number, r: number, isYang: boolean, bright: boolean): void {
  const rim: Rgba = isYang ? (bright ? [244, 242, 208, 255] : [244, 212, 108, 255]) : (bright ? [174, 232, 244, 255] : [84, 174, 240, 255])
  const body: Rgba = isYang ? (bright ? [244, 224, 134, 255] : [234, 152, 48, 255]) : [34, 58, 106, 255]
  const eye: Rgba = isYang ? [28, 42, 74, 255] : [244, 236, 176, 255]
  const ir = Math.ceil(r)
  for (let dy = -ir; dy <= ir; dy += 1) {
    for (let dx = -ir; dx <= ir; dx += 1) {
      const d = Math.hypot(dx, dy)
      if (d > r + 0.25) continue
      // Carve a graceful inner crescent/Taiji half-orb shape
      const onRim = d >= r - 1.15
      g.plot(cx + dx, cy + dy, onRim ? rim : body)
    }
  }
  g.plot(cx, cy, eye)
  g.plot(cx + (isYang ? 1 : -1), cy, eye)
}

function buildBatQuaiTexture(stacks: number, frameIdx: number): THREE.DataTexture {
  const g = new PixelGrid(52, 26)
  const cx = 26
  const cy = 13
  const locked = stacks >= 2
  const bright = (frameIdx & 1) === 1
  if (locked) {
    // Locked primed Yin-Yang Taiji pixel emblem with 4 crackling cardinal sparks
    drawHalfOrb(g, cx - 5, cy, 6.2, false, bright)
    drawHalfOrb(g, cx + 5, cy, 6.2, true, bright)
    const sp: Rgba = bright ? [244, 244, 220, 255] : [244, 214, 102, 255]
    for (const [ox, oy] of [[-14, 0], [14, 0], [0, -9], [0, 9]] as const) {
      g.plot(cx + ox, cy + oy, sp)
      g.plot(cx + ox + (ox === 0 ? 0 : Math.sign(ox)), cy + oy + (oy === 0 ? 0 : Math.sign(oy)), [112, 214, 244, 255])
    }
  } else {
    // Primed 1/2 state: orbiting Yin (deep azure-ink) & Yang (rich amber-gold) half-orbs flashing ready for Luong Nghi Chan
    const phase = (frameIdx % 4) * (Math.PI * 0.5)
    const rx = 11.5
    const ry = 4.2
    const x1 = cx + Math.cos(phase) * rx
    const y1 = cy + Math.sin(phase) * ry
    const x2 = cx - Math.cos(phase) * rx
    const y2 = cy - Math.sin(phase) * ry
    // Crisp dotted pixel orbit ring connecting the twin half-orbs
    for (let i = 0; i < 16; i += 2) {
      const a = (i / 16) * Math.PI * 2 + phase * 0.5
      g.plot(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, i % 4 === 0 ? [102, 186, 236, 255] : [234, 180, 76, 255])
    }
    drawHalfOrb(g, x1, y1, 5.4, false, bright)
    drawHalfOrb(g, x2, y2, 5.4, true, bright)
  }
  g.applySelOutOutline()
  return g.toDataTexture()
}

function resolveEnemyPipBaseYOffset(enemy: WorldActorVisualState): number {
  if (enemy.tier !== 'boss') return NORMAL_PIP_Y_M
  return TALL_BOSS_PACK_IDS.has(enemy.spritePackId) ? TALL_BOSS_PIP_Y_M : BOSS_PIP_Y_M
}

function isPrimedTargetStack(kind: TargetStackPipKind, stacks: number, maxStacks: number): boolean {
  const readyThreshold =
    kind === 'tam_gioi_tinh_viem' || kind === 'thiet_hoach_an'
      ? Math.max(2, maxStacks - 1)
      : kind === 'bac_dau_that_tinh'
        ? Math.max(6, maxStacks - 1)
        : Math.max(1, maxStacks - 1)
  return stacks >= readyThreshold
}

function getKindDimensionsM(kind: TargetStackPipKind): { readonly w: number; readonly h: number } {
  if (kind === 'bac_dau_that_tinh') return { w: 1.34, h: 0.67 }
  if (kind === 'luong_nghi_chan') return { w: 1.08, h: 0.54 }
  return { w: 1.08, h: 0.50 }
}

function isTargetStackDebuff(d: ActorDebuffVisual): d is ActorDebuffVisual & { readonly debuffId: TargetStackPipKind } {
  return d.stacks > 0 && SUPPORTED_STACK_KINDS.has(d.debuffId)
}

export class Ws3dTargetStackPipPool {
  public readonly root = new THREE.Group()
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly slots: TargetStackPipSlot[] = []
  private readonly activeByKey = new Map<string, TargetStackPipSlot>()
  private readonly texCache = new Map<string, THREE.DataTexture>()
  private readonly seenKeys = new Set<string>()
  private lastCamYawRad = 0
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_TargetStackPips'
    this.root.raycast = NOOP_RAYCAST
    const placeholder = new PixelGrid(4, 4).toDataTexture()
    this.texCache.set('__placeholder__', placeholder)

    for (let i = 0; i < MAX_STACK_PIP_SLOTS; i += 1) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: placeholder },
          uOpacity: { value: 1 },
        },
        vertexShader: PIP_VERT,
        fragmentShader: PIP_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 24
      mesh.frustumCulled = false
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.slots.push({
        mesh,
        mat,
        active: false,
        enemyId: null,
        kind: 'tam_gioi_tinh_viem',
        stacks: 0,
        maxStacks: 3,
        flashing: false,
        elapsedSec: 0,
        wx: 0,
        wy: 0,
        wz: 0,
        baseYOffsetM: NORMAL_PIP_Y_M,
        lateralOffsetM: 0,
      })
    }
  }

  private getTextureForState(kind: TargetStackPipKind, stacks: number, elapsedSec: number): THREE.DataTexture {
    if (kind === 'thiet_hoach_an') {
      const clamped = Math.max(1, Math.min(3, Math.round(stacks)))
      const flashAlt = Math.floor(elapsedSec * 8) % 2 === 1
      const key = `th_${clamped}_${flashAlt ? 1 : 0}`
      let tex = this.texCache.get(key)
      if (!tex) { tex = buildThietHoachTexture(clamped, flashAlt); this.texCache.set(key, tex) }
      return tex
    }
    if (kind === 'tam_gioi_tinh_viem') {
      const clamped = Math.max(1, Math.min(3, Math.round(stacks)))
      const flashAlt = Math.floor(elapsedSec * 8) % 2 === 1
      const key = `tg_${clamped}_${flashAlt ? 1 : 0}`
      let tex = this.texCache.get(key)
      if (!tex) { tex = buildTamGioiTexture(clamped, flashAlt); this.texCache.set(key, tex) }
      return tex
    }
    if (kind === 'bac_dau_that_tinh') {
      const clamped = Math.max(1, Math.min(7, Math.round(stacks)))
      const flashAlt = clamped >= 6 && Math.floor(elapsedSec * 9) % 2 === 1
      const key = `cv_${clamped}_${flashAlt ? 1 : 0}`
      let tex = this.texCache.get(key)
      if (!tex) { tex = buildChanVoTexture(clamped, flashAlt); this.texCache.set(key, tex) }
      return tex
    }
    const clamped = Math.max(1, Math.min(2, Math.round(stacks)))
    const frameIdx = clamped >= 2 ? Math.floor(elapsedSec * 10) % 2 : Math.floor(elapsedSec * 8) % 4
    const key = `bq_${clamped}_${frameIdx}`
    let tex = this.texCache.get(key)
    if (!tex) { tex = buildBatQuaiTexture(clamped, frameIdx); this.texCache.set(key, tex) }
    return tex
  }

  private acquireSlot(slotKey: string, enemyId: string, kind: TargetStackPipKind): TargetStackPipSlot | null {
    const existing = this.activeByKey.get(slotKey)
    if (existing) return existing
    const slot = this.slots.find((s) => !s.active)
    if (!slot) return null
    slot.active = true
    slot.enemyId = enemyId
    slot.kind = kind
    slot.elapsedSec = 0
    slot.mesh.visible = true
    this.activeByKey.set(slotKey, slot)
    return slot
  }

  public syncEnemies(
    enemies: readonly WorldActorVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
    camYawRad = 0,
  ): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    this.seenKeys.clear()
    const rightX = Math.cos(camYawRad)
    const rightZ = -Math.sin(camYawRad)

    for (const enemy of enemies) {
      if (!enemy.alive || !enemy.activeDebuffs?.length) continue
      const matching = enemy.activeDebuffs.filter(isTargetStackDebuff)
      if (matching.length === 0) continue
      const pos = coordMapper.coreToWorldXZ(enemy.x, enemy.y)
      const gy = groundHeightFn(pos.wx, pos.wz)
      const baseYOffset = resolveEnemyPipBaseYOffset(enemy)

      for (let idx = 0; idx < matching.length; idx += 1) {
        const debuff = matching[idx]!
        const slotKey = `${enemy.id}::${debuff.debuffId}`
        const slot = this.acquireSlot(slotKey, enemy.id, debuff.debuffId)
        if (!slot) continue
        this.seenKeys.add(slotKey)
        slot.stacks = Math.max(1, Math.round(debuff.stacks))
        slot.maxStacks = Math.max(1, Math.round(debuff.maxStacks))
        slot.flashing = isPrimedTargetStack(slot.kind, slot.stacks, slot.maxStacks)
        slot.baseYOffsetM = baseYOffset
        slot.lateralOffsetM = matching.length > 1 ? (idx - (matching.length - 1) * 0.5) * 1.15 : 0
        slot.elapsedSec += dt
        const hoverY = Math.sin(slot.elapsedSec * 4.2) * 0.035
        slot.wx = pos.wx + rightX * slot.lateralOffsetM
        slot.wy = gy + baseYOffset + hoverY
        slot.wz = pos.wz + rightZ * slot.lateralOffsetM
        this.applySlotVisual(slot)
      }
    }

    for (const [key, slot] of this.activeByKey.entries()) {
      if (this.seenKeys.has(key)) continue
      slot.active = false
      slot.enemyId = null
      slot.mesh.visible = false
      this.activeByKey.delete(key)
    }
  }

  private applySlotVisual(slot: TargetStackPipSlot): void {
    const dims = getKindDimensionsM(slot.kind)
    const tex = this.getTextureForState(slot.kind, slot.stacks, slot.elapsedSec)
    slot.mat.uniforms.uMap!.value = tex
    slot.mat.uniforms.uOpacity!.value = 1
    slot.mesh.position.set(slot.wx, slot.wy, slot.wz)
    slot.mesh.rotation.set(0, this.lastCamYawRad, 0)
    slot.mesh.scale.set(dims.w, dims.h, 1)
    slot.mesh.visible = true
  }

  public getActiveCount(): number {
    return this.activeByKey.size
  }

  public getActiveSnapshotsForEnemy(enemyId: string): readonly ActiveTargetStackPipSnapshot[] {
    const out: ActiveTargetStackPipSnapshot[] = []
    for (const slot of this.activeByKey.values()) {
      if (slot.enemyId !== enemyId) continue
      out.push({
        enemyId: slot.enemyId,
        kind: slot.kind,
        stacks: slot.stacks,
        maxStacks: slot.maxStacks,
        flashing: slot.flashing,
        wx: slot.wx,
        wy: slot.wy,
        wz: slot.wz,
        visible: slot.mesh.visible,
      })
    }
    return out
  }

  public getActiveMeshes(): readonly THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const slot of this.activeByKey.values()) out.push(slot.mesh)
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.activeByKey.clear()
    this.seenKeys.clear()
    for (const s of this.slots) s.mat.dispose()
    this.slots.length = 0
    for (const tex of this.texCache.values()) tex.dispose()
    this.texCache.clear()
    this.quadGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
