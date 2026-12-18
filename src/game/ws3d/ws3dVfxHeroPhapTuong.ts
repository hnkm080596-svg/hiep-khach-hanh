// Reusable 4-slot 1.5x Translucent Golden Hero Phap Tuong + Behind-Head Buddhist Sun Halo pool.
// Drives giant golden Dharma manifestation poses behind the Hero for Tam Gioi Quy Thien & Ban Nhuoc Chuong.

import * as THREE from 'three'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dAfterimageActorHandle } from './ws3dRig2dAfterimages'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'

const NOOP_RAYCAST = (): void => undefined
const POOL_SIZE = 4
const PHAP_TUONG_SCALE = 1.5
const PHAP_TUONG_GOLD_HEX = 0xffd15c

const SUN_HALO_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SUN_HALO_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uHdr;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);

  float disc = smoothstep(0.56, 0.14, r) * 0.42;
  float innerRing = smoothstep(0.055, 0.012, abs(r - 0.56)) * 0.85;
  float outerRing = smoothstep(0.048, 0.010, abs(r - 0.84)) * 0.72;

  float rotAng = ang + uTime * 0.65;
  float rays = pow(max(0.0, cos(rotAng * 12.0)), 4.0) * smoothstep(0.32, 0.52, r) * smoothstep(0.98, 0.58, r);
  float fineRays = pow(max(0.0, sin(rotAng * 6.0 - 0.5)), 6.0) * smoothstep(0.54, 0.82, r) * smoothstep(0.99, 0.80, r) * 0.6;

  float shape = clamp(disc + innerRing + outerRing + rays * 0.65 + fineRays, 0.0, 1.0);
  float edgeFade = smoothstep(1.0, 0.86, r);
  float alpha = shape * edgeFade * uOpacity;
  if (alpha <= 0.01) discard;

  vec3 goldCore = vec3(1.0, 0.88, 0.50);
  vec3 amberOuter = vec3(0.94, 0.62, 0.16);
  vec3 col = mix(amberOuter, goldCore, clamp(disc * 1.4 + innerRing, 0.0, 1.0)) * mix(1.0, uHdr, shape);
  gl_FragColor = vec4(col, alpha);
}
`

function createSunHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uHdr: { value: 1.08 },
    },
    vertexShader: SUN_HALO_VERT,
    fragmentShader: SUN_HALO_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export interface HeroPhapTuongSpawnSpec {
  readonly clipName: string
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly yawRad: number
  readonly ttlSec: number
  readonly nightFactor?: number
}

export interface HeroPhapTuongDiagnostic {
  readonly clipName: string
  readonly scale: number
  readonly hasHeroClone: boolean
  readonly haloVisible: boolean
}

interface PhapTuongSlot {
  active: boolean
  clipName: string
  elapsedSec: number
  ttlSec: number
  baseWx: number
  baseY: number
  baseWz: number
  yawRad: number
  cloneHandle: Ws3dAfterimageActorHandle | null
  readonly haloMesh: THREE.Mesh
  readonly haloMat: THREE.ShaderMaterial
}

export class Ws3dVfxHeroPhapTuongPool {
  public readonly root = new THREE.Group()
  private readonly haloGeo = new THREE.PlaneGeometry(1, 1)
  private readonly slots: PhapTuongSlot[] = []
  private spawner: HeroAfterimageSpawnerFn | null = null
  private cursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_ThieuLamHeroPhapTuong'
    this.root.raycast = NOOP_RAYCAST
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const haloMat = createSunHaloMaterial()
      const haloMesh = new THREE.Mesh(this.haloGeo, haloMat)
      haloMesh.visible = false
      haloMesh.renderOrder = 20
      haloMesh.frustumCulled = false
      haloMesh.raycast = NOOP_RAYCAST
      this.root.add(haloMesh)
      this.slots.push({
        active: false,
        clipName: '',
        elapsedSec: 0,
        ttlSec: 0.72,
        baseWx: 0,
        baseY: 0,
        baseWz: 0,
        yawRad: 0,
        cloneHandle: null,
        haloMesh,
        haloMat,
      })
    }
  }

  public setSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.spawner = fn
  }

  public spawn(spec: HeroPhapTuongSpawnSpec): void {
    if (this.disposed) return
    const slot = this.slots.find((s) => !s.active) ?? this.slots[this.cursor++ % this.slots.length]!
    if (slot.cloneHandle) {
      slot.cloneHandle.dispose()
      slot.cloneHandle = null
    }
    const { dirWx, dirWz } = logicalAngleToWorldDir(spec.yawRad)
    const bx = spec.heroWx - dirWx * 0.44
    const by = spec.heroY + 0.14
    const bz = spec.heroWz - dirWz * 0.44
    const actorYawRad = Math.atan2(dirWx, dirWz)

    const clone = this.spawner ? this.spawner(spec.clipName, PHAP_TUONG_GOLD_HEX, 'phap_tuong') : null
    if (clone) {
      clone.root.position.set(bx, by, bz)
      clone.root.rotation.y = actorYawRad
      clone.root.scale.setScalar(PHAP_TUONG_SCALE)
      clone.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.renderOrder = 21
        }
      })
      this.root.add(clone.root)
    }

    slot.active = true
    slot.clipName = spec.clipName
    slot.elapsedSec = 0
    slot.ttlSec = Math.max(0.24, spec.ttlSec)
    slot.baseWx = bx
    slot.baseY = by
    slot.baseWz = bz
    slot.yawRad = actorYawRad
    slot.cloneHandle = clone
    this.syncSlot(slot, 0, this.lastCamYawRad)
  }

  private syncSlot(slot: PhapTuongSlot, dtSec: number, camYawRad: number): void {
    const u = Math.min(1, Math.max(0, slot.elapsedSec / Math.max(0.05, slot.ttlSec)))
    const fadeIn = Math.min(1, slot.elapsedSec / 0.12)
    const fadeOut = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1
    const opacity = 0.84 * fadeIn * fadeOut

    if (slot.cloneHandle) {
      slot.cloneHandle.update(dtSec, opacity, camYawRad)
    }

    const camBackX = Math.sin(camYawRad) * 0.16
    const camBackZ = Math.cos(camYawRad) * 0.16
    slot.haloMesh.visible = opacity > 0.02
    slot.haloMesh.position.set(slot.baseWx - camBackX, slot.baseY + 1.88, slot.baseWz - camBackZ)
    slot.haloMesh.rotation.set(0, camYawRad, 0, 'YXZ')
    const haloScale = 1.48 * (0.94 + 0.08 * Math.sin(u * Math.PI))
    slot.haloMesh.scale.set(haloScale, haloScale, 1)
    slot.haloMat.uniforms.uTime!.value = slot.elapsedSec
    slot.haloMat.uniforms.uOpacity!.value = opacity * 0.92
  }

  public syncCameraYaw(camYawRad: number): void {
    if (!this.disposed) this.lastCamYawRad = camYawRad
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      slot.elapsedSec += dt
      if (slot.elapsedSec >= slot.ttlSec) {
        slot.active = false
        slot.haloMesh.visible = false
        if (slot.cloneHandle) {
          slot.cloneHandle.dispose()
          slot.cloneHandle = null
        }
        continue
      }
      this.syncSlot(slot, dt, camYawRad)
    }
  }

  public getActiveCount(): number {
    let n = 0
    for (const s of this.slots) if (s.active) n += 1
    return n
  }

  public getActiveDiagnostics(): readonly HeroPhapTuongDiagnostic[] {
    const out: HeroPhapTuongDiagnostic[] = []
    for (const s of this.slots) {
      if (!s.active) continue
      out.push({
        clipName: s.clipName,
        scale: PHAP_TUONG_SCALE,
        hasHeroClone: Boolean(s.cloneHandle),
        haloVisible: s.haloMesh.visible,
      })
    }
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.haloGeo.dispose()
    for (const slot of this.slots) {
      slot.haloMat.dispose()
      if (slot.cloneHandle) {
        slot.cloneHandle.dispose()
        slot.cloneHandle = null
      }
    }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
