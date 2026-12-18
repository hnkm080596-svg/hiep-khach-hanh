// Camera-proximity dynamic PointLight pool with daytime campfire support, smooth handoffs, and synchronized lantern halos.

import * as THREE from 'three'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import type { Ws3dCoordMapper, Ws3dWutongScene } from './ws3dProtoSchema'

export interface Ws3dDynamicLightEmitterSpec {
  readonly id: string
  readonly pos: readonly [number, number, number]
  readonly color: string
  readonly intensity: number
  readonly distance: number
  readonly alwaysLit?: boolean
  readonly dayIntensityScale?: number
  readonly withHalo?: boolean
  readonly haloSizeM?: number
  readonly phaseOffset?: number
}

interface EmitterRuntime {
  readonly spec: Ws3dDynamicLightEmitterSpec
  readonly colorObj: THREE.Color
  readonly haloSprite: THREE.Sprite | null
  readonly haloMat: THREE.SpriteMaterial | null
  readonly haloBaseOpacity: number
  readonly phaseOffset: number
  currentRatio: number
}

interface PoolLightSlot {
  readonly light: THREE.PointLight
  assignedEmitterIdx: number
}

const MAX_POOL_SLOTS = 12
const NOOP_RAYCAST = (): void => undefined
let pooledHaloTex: THREE.DataTexture | null = null

function getPooledHaloTexture(): THREE.DataTexture {
  if (pooledHaloTex) return pooledHaloTex
  const size = 32
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - center) / center, (y - center) / center))
      const falloff = Math.pow(Math.max(0, 1 - r), 2.8)
      const warmCore = Math.pow(Math.max(0, 1 - r), 6.0)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = Math.round(190 + warmCore * 60)
      data[idx + 2] = Math.round(92 + warmCore * 115)
      data[idx + 3] = Math.round(falloff * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  pooledHaloTex = tex
  return tex
}

function createPoolSlot(root: THREE.Group, index: number): PoolLightSlot {
  const light = new THREE.PointLight('#ffba5c', 0, 0.01, 1.80)
  light.name = `WS3D_DynamicPoolLight_${index}`
  light.position.set(0, -1000, 0)
  // Fixed 12-slot contract keeps WebGL NUM_POINT_LIGHTS stable across all 17 zones per quality profile.
  light.visible = true
  root.add(light)
  return { light, assignedEmitterIdx: -1 }
}

function createEmitterHalo(
  root: THREE.Group,
  spec: Ws3dDynamicLightEmitterSpec,
  disposables: { dispose: () => void }[],
): { haloSprite: THREE.Sprite; haloMat: THREE.SpriteMaterial } | null {
  if (spec.withHalo !== true) return null
  const haloMat = new THREE.SpriteMaterial({
    map: getPooledHaloTexture(),
    color: new THREE.Color(spec.color),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const haloSprite = new THREE.Sprite(haloMat)
  haloSprite.name = 'WS3D_NightLanternHalo'
  haloSprite.position.set(spec.pos[0], spec.pos[1], spec.pos[2])
  const sizeM = spec.haloSizeM ?? 1.4
  haloSprite.scale.set(sizeM, sizeM, 1)
  haloSprite.visible = false
  haloSprite.renderOrder = 8
  haloSprite.raycast = NOOP_RAYCAST
  haloSprite.updateMatrix()
  haloSprite.matrixAutoUpdate = false
  haloSprite.matrixWorldAutoUpdate = false
  haloSprite.userData.ws3dHideInReflection = true
  root.add(haloSprite)
  disposables.push(haloMat)
  return { haloSprite, haloMat }
}

export class Ws3dDynamicLightPool {
  private readonly emitters: EmitterRuntime[] = []
  private readonly slots: PoolLightSlot[] = []
  private readonly rankedScratch: Array<{ idx: number; score: number }> = []
  private readonly assignedSet = new Set<number>()
  private lastVisibleBudget = -1
  private initialized = false
  private disposed = false

  constructor(root: THREE.Group, emitterSpecs: readonly Ws3dDynamicLightEmitterSpec[], disposables: { dispose: () => void }[]) {
    root.userData.ws3dHasLight = true
    for (let i = 0; i < emitterSpecs.length; i += 1) {
      const spec = emitterSpecs[i]!
      const halo = createEmitterHalo(root, spec, disposables)
      this.emitters.push({
        spec,
        colorObj: new THREE.Color(spec.color),
        haloSprite: halo?.haloSprite ?? null,
        haloMat: halo?.haloMat ?? null,
        haloBaseOpacity: spec.alwaysLit ? 0.16 : 0.20,
        phaseOffset: spec.phaseOffset ?? spec.pos[0] * 0.43 + spec.pos[2] * 0.67 + i * 1.13,
        currentRatio: 0,
      })
    }
    for (let i = 0; i < MAX_POOL_SLOTS; i += 1) {
      this.slots.push(createPoolSlot(root, i))
    }
  }

  public getEmitterCount(): number {
    return this.emitters.length
  }

  public getSlotCount(): number {
    return this.slots.length
  }

  public syncVisibleBudget(maxPointLights: number): void {
    if (this.disposed) return
    const activeBudget = Math.max(0, Math.min(this.slots.length, Math.floor(maxPointLights)))
    if (activeBudget === this.lastVisibleBudget) return
    for (let s = 0; s < this.slots.length; s += 1) {
      this.slots[s]!.light.visible = s < activeBudget
    }
    this.lastVisibleBudget = activeBudget
  }

  public update(focusX: number, focusZ: number, elapsedSec: number, dayNight: Ws3dDayNightState, maxPointLights: number): void {
    if (this.disposed) return
    const glowRamp = Math.max(0, Math.min(1, (dayNight.nightFactor - 0.22) / 0.45))
    this.syncVisibleBudget(maxPointLights)
    const activeBudget = this.lastVisibleBudget

    this.rankedScratch.length = 0
    for (let i = 0; i < this.emitters.length; i += 1) {
      const em = this.emitters[i]!
      const dayFloor = em.spec.dayIntensityScale ?? 0.42
      const targetRatio = em.spec.alwaysLit
        ? Math.max(dayFloor, dayFloor + glowRamp * (0.85 - dayFloor))
        : glowRamp * 0.95
      em.currentRatio = this.initialized ? em.currentRatio + (targetRatio - em.currentRatio) * 0.25 : targetRatio
      if (em.currentRatio <= 0.008) continue
      const dx = em.spec.pos[0] - focusX
      const dz = em.spec.pos[2] - focusZ
      const distSq = dx * dx + dz * dz
      // Slight priority bias for alwaysLit campfires within visual range so bandit hearths stay warm even in twilight.
      const priorityBias = em.spec.alwaysLit ? -12.0 : 0.0
      this.rankedScratch.push({ idx: i, score: distSq + priorityBias })
    }
    this.rankedScratch.sort((a, b) => a.score - b.score)

    this.assignedSet.clear()
    const usedSlots = Math.min(activeBudget, this.rankedScratch.length)
    for (let s = 0; s < usedSlots; s += 1) {
      const emitterIdx = this.rankedScratch[s]!.idx
      this.assignedSet.add(emitterIdx)
      const slot = this.slots[s]!
      const em = this.emitters[emitterIdx]!
      const flicker =
        1 + Math.sin(elapsedSec * 6.8 + em.phaseOffset) * 0.08 + Math.sin(elapsedSec * 13.1 + em.phaseOffset * 1.7) * 0.05
      slot.assignedEmitterIdx = emitterIdx
      slot.light.position.set(em.spec.pos[0], em.spec.pos[1], em.spec.pos[2])
      slot.light.color.copy(em.colorObj)
      slot.light.distance = em.spec.distance
      slot.light.intensity = em.spec.intensity * em.currentRatio * flicker
    }
    for (let s = usedSlots; s < this.slots.length; s += 1) {
      const slot = this.slots[s]!
      slot.assignedEmitterIdx = -1
      slot.light.position.set(0, -1000, 0)
      slot.light.intensity = 0
      slot.light.distance = 0.01
    }

    for (let i = 0; i < this.emitters.length; i += 1) {
      const em = this.emitters[i]!
      if (!em.haloSprite || !em.haloMat) continue
      const isActive = activeBudget > 0 && this.assignedSet.has(i) && em.currentRatio > 0.02
      em.haloSprite.visible = isActive
      if (isActive) {
        const flicker = 0.94 + Math.sin(elapsedSec * 6.8 + em.phaseOffset) * 0.05
        const haloScale = Math.min(1, em.currentRatio / 0.85)
        em.haloMat.opacity = Math.min(0.20, em.haloBaseOpacity * haloScale * flicker)
      }
    }
    this.initialized = true
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const slot of this.slots) {
      slot.light.parent?.remove(slot.light)
      slot.light.dispose()
    }
    this.slots.length = 0
    this.emitters.length = 0
  }
}

export function buildProtoDynamicLightPool(
  root: THREE.Group,
  scene: Ws3dWutongScene,
  zoneDef: WorldZoneDef,
  coordMapper: Ws3dCoordMapper,
  heightfield: Ws3dHeightfield,
  disposables: { dispose: () => void }[],
): Ws3dDynamicLightPool {
  const specs: Ws3dDynamicLightEmitterSpec[] = []
  for (const item of scene.pointLights) {
    specs.push({
      id: item.id,
      pos: item.pos,
      color: item.color,
      intensity: Math.min(7.5, Math.max(2.2, item.intensity)),
      distance: Math.max(10, Math.min(22, item.distance)),
      alwaysLit: item.alwaysLit,
      dayIntensityScale: item.dayIntensityScale,
      withHalo: !item.alwaysLit,
      haloSizeM: 0.90,
    })
  }
  const hasNearby = (wx: number, wz: number, radiusM: number): boolean =>
    specs.some((s) => Math.hypot(s.pos[0] - wx, s.pos[2] - wz) < radiusM)

  const [sx, sy, sz] = scene.anchors.spawn
  if (!hasNearby(sx, sz, 6.5)) {
    specs.push({
      id: 'Synth_SpawnKey',
      pos: [sx + 1.2, sy + 3.4, sz - 1.0],
      color: '#ffbc62',
      intensity: 4.2,
      distance: 16,
      withHalo: false,
    })
  }
  const hubCandidates: Array<{ readonly id: string; readonly wx: number; readonly wz: number }> = [
    ...(zoneDef.npcPlacements ?? []).map((n) => ({ id: `Synth_Npc_${n.npcId}`, ...coordMapper.coreToWorldXZ(n.position.x, n.position.y) })),
    ...zoneDef.relayStations.map((r) => ({ id: `Synth_Relay_${r.id}`, ...coordMapper.coreToWorldXZ(r.position.x, r.position.y) })),
    { id: 'Synth_Shrine', wx: scene.anchors.shrine[0], wz: scene.anchors.shrine[2] },
  ]
  let synthHubs = 0
  for (const hub of hubCandidates) {
    if (synthHubs >= 3) break
    if (hasNearby(hub.wx, hub.wz, 7.5)) continue
    specs.push({
      id: hub.id,
      pos: [hub.wx + 1.0, heightfield.sampleHeight(hub.wx, hub.wz) + 3.4, hub.wz - 0.8],
      color: '#ffb85a',
      intensity: 3.6,
      distance: 15,
      withHalo: false,
    })
    synthHubs += 1
  }
  const pool = new Ws3dDynamicLightPool(root, specs, disposables)
  disposables.push(pool)
  return pool
}
