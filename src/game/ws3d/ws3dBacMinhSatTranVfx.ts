// Live 3D HDR VFX controller for Wave 6F Ky Ngo #8C: Thach That Bac Minh (Sat Tran Hut Khi).
// Strictly follows ws3d-vfx-shader-craft: toneMapped: false, AdditiveBlending, selective HDR
// cores (>1.0 bloom) vs <0.9 indigo halos, fwidth AA, NaN-safe GLSL, 24fps stepped crackling,
// zero per-frame allocations, NOOP_RAYCAST, and deterministic disposal.

import * as THREE from 'three'
import type {
  BacMinhSatTranVisualState,
  WorldProjectileVisualState,
} from '@/core/contracts/worldRuntime'
import {
  BAC_MINH_EMITTER_RADIUS_M,
  BAC_MINH_SAT_TRAN_OWNER_ID,
} from '@/core/ky-ngo/BacMinhSatTranController'
import {
  logicalAngleToWorldDir,
  px46ToMeters,
} from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined
const BAC_MINH_PILLAR_COUNT = 8
const MAX_BEAM_SLOTS = 4
const MAX_RING_SLOTS = 4
const MAX_BOLT_SLOTS = 28
const VORTEX_MOTE_COUNT = 36

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BEAM_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uProgress;
uniform float uTime;
varying vec2 vUv;

void main() {
  float x = vUv.x;
  float y = vUv.y * 2.0 - 1.0;
  float absY = abs(y);
  float fw = clamp(fwidth(vUv.y) * 2.0, 0.015, 0.25);
  float lenFade = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.93, x);
  float edgeFade = smoothstep(0.98, 0.72, absY);
  float stepTime = floor(uTime * 24.0) / 24.0;
  float crackle = 0.86 + 0.14 * sin(x * 38.0 - stepTime * 28.0) * cos(x * 19.0 + stepTime * 17.0);

  if (uPhase < 0.5) {
    float rail = smoothstep(max(0.09, fw * 1.4), 0.015, abs(absY - 0.62));
    float dCenter = absY / 0.14;
    float centerLine = exp(-(dCenter * dCenter)) * (0.5 + 0.5 * uProgress);
    float fill = smoothstep(0.68, 0.0, absY) * (0.16 + 0.24 * uProgress);
    float dScan = (x - uProgress) / 0.14;
    float scan = exp(-(dScan * dScan)) * smoothstep(0.68, 0.0, absY) * 0.6;
    float intensity = (rail * 0.96 + centerLine * 0.9 + fill + scan) * lenFade * edgeFade;
    if (intensity < 0.008) discard;
    vec3 col = vec3(0.36, 0.44, 0.96) * (fill + rail * 0.88) + vec3(1.22, 1.38, 1.72) * (centerLine * 0.76 + scan * 0.85);
    gl_FragColor = vec4(col, clamp(intensity * 0.95, 0.0, 1.0));
  } else {
    float fadeOut = 1.0 - smoothstep(0.48, 1.0, uProgress);
    float dCore = absY / 0.14;
    float dHalo = absY / 0.56;
    float aaCore = 1.0 - smoothstep(0.04, max(0.16, fw * 1.35), absY);
    float core = clamp(exp(-(dCore * dCore)) * 0.72 + aaCore * 0.35, 0.0, 1.0) * crackle;
    float halo = exp(-(dHalo * dHalo)) * edgeFade;
    float alpha = clamp((core * 1.08 + halo * 0.74) * lenFade * fadeOut, 0.0, 1.0);
    if (alpha < 0.008) discard;
    vec3 indigoHalo = vec3(0.36, 0.38, 0.92) * halo * 0.86;
    vec3 whiteCore = vec3(1.78, 1.94, 2.26) * core * 1.08;
    gl_FragColor = vec4((indigoHalo + whiteCore) * lenFade * fadeOut, alpha);
  }
}
`

const RING_FRAG = /* glsl */ `
uniform float uPhase;
uniform float uProgress;
uniform float uInnerNorm;
uniform float uOuterNorm;
uniform float uTime;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r >= 0.995) discard;
  float fw = clamp(fwidth(r) * 1.8, 0.006, 0.08);
  float edgeFade = smoothstep(0.99, 0.90, r);
  float ang = atan(p.y, p.x);
  float stepTime = floor(uTime * 24.0) / 24.0;
  float ripple = 0.86 + 0.14 * sin(ang * 16.0 + stepTime * 22.0);
  bool isCenterDisc = uInnerNorm <= 0.015;
  float mid = 0.5 * (uInnerNorm + uOuterNorm);
  float halfBand = max(0.022, 0.5 * (uOuterNorm - uInnerNorm));
  float dist = isCenterDisc ? max(0.0, r - uOuterNorm) : abs(r - mid);

  if (uPhase < 0.5) {
    float band = isCenterDisc
      ? (1.0 - smoothstep(uOuterNorm - fw, uOuterNorm + fw * 1.4, r))
      : smoothstep(halfBand + max(0.024, fw * 1.4), halfBand * 0.18, dist);
    float outerRim = smoothstep(max(0.024, fw * 1.5), 0.004, abs(r - uOuterNorm));
    float innerRim = isCenterDisc ? 0.0 : smoothstep(max(0.024, fw * 1.5), 0.004, abs(r - uInnerNorm));
    float rim = outerRim + innerRim;
    float intensity = (band * (0.34 + 0.38 * uProgress) + rim * (0.72 + 0.34 * uProgress)) * edgeFade;
    if (intensity < 0.008) discard;
    vec3 col = vec3(0.38, 0.46, 0.94) * band * 0.82 + vec3(1.36, 1.50, 1.88) * rim * 0.92;
    gl_FragColor = vec4(col * edgeFade, clamp(intensity, 0.0, 1.0));
  } else {
    float fadeOut = 1.0 - smoothstep(0.55, 1.0, uProgress);
    float dCore = dist / max(0.016, halfBand * 0.44);
    float dHalo = dist / max(0.038, halfBand * 1.4);
    float aaCore = 1.0 - smoothstep(0.004, max(0.02, fw * 1.5), dist);
    float core = clamp(exp(-(dCore * dCore)) * 0.78 + aaCore * 0.32, 0.0, 1.0) * ripple;
    float halo = exp(-(dHalo * dHalo));
    float alpha = clamp((core * 1.12 + halo * 0.74) * edgeFade * fadeOut, 0.0, 1.0);
    if (alpha < 0.008) discard;
    vec3 col = vec3(0.34, 0.42, 0.94) * halo * 0.88 + vec3(1.92, 2.06, 2.38) * core * 1.1;
    gl_FragColor = vec4(col * edgeFade * fadeOut, alpha);
  }
}
`

const BOLT_FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv;

void main() {
  // vUv.x = 0 (tail) -> 1 (leading tip), vUv.y = cross width.
  float x = vUv.x;
  float y = vUv.y * 2.0 - 1.0;
  float fw = clamp(fwidth(vUv.y) * 2.0, 0.02, 0.3);
  float taper = smoothstep(0.0, 0.65, x) * smoothstep(1.0, 0.84, x);
  float widthAtX = max(0.09, 0.18 + 0.74 * taper);
  float ny = abs(y) / widthAtX;
  float edgeFade = smoothstep(1.0, max(0.28, 0.42 - fw * 0.3), ny);
  float dxHead = (x - 0.78) / 0.18;
  float dyHead = y / 0.36;
  float headGlow = exp(-(dxHead * dxHead)) * exp(-(dyHead * dyHead));
  float dSpine = ny / 0.30;
  float dWake = ny / 0.78;
  float spine = exp(-(dSpine * dSpine)) * smoothstep(0.0, 0.40, x) * smoothstep(1.0, 0.88, x);
  float wake = exp(-(dWake * dWake)) * smoothstep(0.0, 0.22, x) * smoothstep(1.0, 0.76, x);
  float stepTime = floor(uTime * 24.0) / 24.0;
  float pulse = 0.9 + 0.1 * sin(stepTime * 30.0 - x * 10.0);
  float alpha = clamp((headGlow * 1.15 + spine * 0.94 + wake * 0.64) * edgeFade, 0.0, 1.0);
  if (alpha < 0.008) discard;
  vec3 col = vec3(0.34, 0.42, 0.94) * wake * 0.88 + vec3(1.76, 1.98, 2.38) * (headGlow * 1.2 + spine * 0.9) * pulse;
  gl_FragColor = vec4(col, alpha);
}
`

const MOTE_FRAG = /* glsl */ `
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r >= 0.99) discard;
  float edgeFade = smoothstep(0.99, 0.35, r);
  float core = exp(-r * r * 11.0);
  float halo = exp(-r * r * 3.4) * edgeFade;
  float alpha = clamp(core * 0.95 + halo * 0.62, 0.0, 1.0);
  if (alpha < 0.01) discard;
  vec3 col = vec3(0.34, 0.48, 0.94) * halo * 0.82 + vec3(1.45, 1.65, 2.05) * core * 0.92;
  gl_FragColor = vec4(col, alpha * 0.84);
}
`

interface BeamSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
}

interface RingSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
}

interface BoltSlot {
  readonly group: THREE.Group
  readonly horizMesh: THREE.Mesh
  readonly vertMesh: THREE.Mesh
}

interface VortexMote {
  readonly mesh: THREE.Mesh
  readonly baseAngle: number
  readonly speed: number
  readonly phase: number
}

export class Ws3dBacMinhSatTranVfx {
  public readonly root = new THREE.Group()
  private readonly planeGeo = new THREE.PlaneGeometry(1, 1)
  private readonly boltGeo = new THREE.PlaneGeometry(1.85, 0.68)
  private readonly coronaGeo = new THREE.OctahedronGeometry(0.18, 0)
  private readonly moteGeo = new THREE.PlaneGeometry(0.24, 0.24)
  private readonly pedestalRingGeo = new THREE.RingGeometry(0.55, 0.92, 32)
  private readonly boltMat: THREE.ShaderMaterial
  private readonly coronaMat: THREE.MeshBasicMaterial
  private readonly moteMat: THREE.ShaderMaterial
  private readonly pedestalRingMat: THREE.MeshBasicMaterial
  private readonly beams: BeamSlot[] = []
  private readonly rings: RingSlot[] = []
  private readonly bolts: BoltSlot[] = []
  private readonly pillarCoronas: THREE.Mesh[] = []
  private readonly vortexMotes: VortexMote[] = []
  private readonly pedestalRing: THREE.Mesh
  private elapsedSec = 0
  private lastShatterSeq = 0
  private activeVisualCount = 0
  private disposed = false

  constructor(private readonly pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_BacMinhSatTranVfx'
    this.root.raycast = NOOP_RAYCAST
    this.pedestalRingGeo.rotateX(-Math.PI * 0.5)

    this.boltMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: BOLT_FRAG,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    this.coronaMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xc7d2fe).multiplyScalar(1.65),
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    this.moteMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      fragmentShader: MOTE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    this.pedestalRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x818cf8).multiplyScalar(1.55),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })

    this.pedestalRing = new THREE.Mesh(this.pedestalRingGeo, this.pedestalRingMat)
    this.pedestalRing.raycast = NOOP_RAYCAST
    this.pedestalRing.frustumCulled = false
    this.pedestalRing.visible = false
    this.root.add(this.pedestalRing)

    for (let i = 0; i < MAX_BEAM_SLOTS; i += 1) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: BEAM_FRAG,
        uniforms: { uPhase: { value: 0 }, uProgress: { value: 0 }, uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.planeGeo, mat)
      mesh.rotation.order = 'YXZ'
      mesh.rotation.x = -Math.PI * 0.5
      mesh.raycast = NOOP_RAYCAST
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.beams.push({ mesh, mat })
    }

    for (let i = 0; i < MAX_RING_SLOTS; i += 1) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: QUAD_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          uPhase: { value: 0 },
          uProgress: { value: 0 },
          uInnerNorm: { value: 0.75 },
          uOuterNorm: { value: 0.9 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.planeGeo, mat)
      mesh.rotation.x = -Math.PI * 0.5
      mesh.raycast = NOOP_RAYCAST
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.rings.push({ mesh, mat })
    }

    for (let i = 0; i < MAX_BOLT_SLOTS; i += 1) {
      const group = new THREE.Group()
      group.raycast = NOOP_RAYCAST
      group.visible = false
      const horizMesh = new THREE.Mesh(this.boltGeo, this.boltMat)
      horizMesh.rotation.x = -Math.PI * 0.5
      horizMesh.raycast = NOOP_RAYCAST
      horizMesh.frustumCulled = false
      const vertMesh = new THREE.Mesh(this.boltGeo, this.boltMat)
      vertMesh.raycast = NOOP_RAYCAST
      vertMesh.frustumCulled = false
      group.add(horizMesh, vertMesh)
      this.root.add(group)
      this.bolts.push({ group, horizMesh, vertMesh })
    }

    for (let i = 0; i < BAC_MINH_PILLAR_COUNT; i += 1) {
      const mesh = new THREE.Mesh(this.coronaGeo, this.coronaMat)
      mesh.raycast = NOOP_RAYCAST
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.pillarCoronas.push(mesh)
    }

    for (let i = 0; i < VORTEX_MOTE_COUNT; i += 1) {
      const mesh = new THREE.Mesh(this.moteGeo, this.moteMat)
      mesh.raycast = NOOP_RAYCAST
      mesh.frustumCulled = false
      mesh.visible = false
      this.root.add(mesh)
      this.vortexMotes.push({
        mesh,
        baseAngle: (i / VORTEX_MOTE_COUNT) * Math.PI * 2,
        speed: 0.42 + (i % 5) * 0.08,
        phase: (i * 0.37) % 1,
      })
    }
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): WorldProjectileVisualState[] {
    if (this.disposed) return [...projectiles]
    const remaining: WorldProjectileVisualState[] = []
    let boltIdx = 0
    for (const p of projectiles) {
      if (p.ownerId !== BAC_MINH_SAT_TRAN_OWNER_ID) {
        remaining.push(p)
        continue
      }
      if (boltIdx >= MAX_BOLT_SLOTS) continue
      const slot = this.bolts[boltIdx]!
      const pos = coordMapper.coreToWorldXZ(p.x, p.y)
      const groundY = groundHeightFn(pos.wx, pos.wz)
      const velEnd = coordMapper.coreToWorldXZ(p.x + p.vx * 0.1, p.y + p.vy * 0.1)
      const yaw = Math.atan2(-(velEnd.wz - pos.wz), velEnd.wx - pos.wx)
      slot.group.position.set(pos.wx, groundY + 0.92, pos.wz)
      slot.group.rotation.y = yaw
      slot.group.visible = true
      boltIdx += 1
    }
    for (let i = boltIdx; i < MAX_BOLT_SLOTS; i += 1) {
      this.bolts[i]!.group.visible = false
    }
    this.activeVisualCount = boltIdx
    return remaining
  }

  public syncSatTran(
    state: BacMinhSatTranVisualState | null | undefined,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
    nightFactor: number,
  ): void {
    if (this.disposed) return
    const dt = Number.isFinite(dtSec) ? Math.max(0, Math.min(0.1, dtSec)) : 0
    this.elapsedSec += dt
    this.boltMat.uniforms.uTime!.value = this.elapsedSec

    if (state && state.shatterBurstSeq > this.lastShatterSeq) {
      this.lastShatterSeq = state.shatterBurstSeq
      const c = coordMapper.coreToWorldXZ(state.centerX, state.centerY)
      const gy = groundHeightFn(c.wx, c.wz)
      this.pools.spawnImpactLight(c.wx, gy + 1.4, c.wz, 0xe0e7ff, 8.5, 2.6, nightFactor)
    }

    if (!state || !state.active) {
      this.hideAllFormationVisuals()
      return
    }

    const center = coordMapper.coreToWorldXZ(state.centerX, state.centerY)
    const centerY = groundHeightFn(center.wx, center.wz)
    this.syncBeams(state, coordMapper, centerY)
    this.syncRings(state, center.wx, centerY, center.wz)
    this.syncPillarsAndVortex(center.wx, centerY, center.wz, groundHeightFn)
    this.activeVisualCount += 1
  }

  private syncBeams(
    state: BacMinhSatTranVisualState,
    coordMapper: Ws3dCoordMapper,
    centerY: number,
  ): void {
    const count = Math.min(MAX_BEAM_SLOTS, state.beams.length)
    for (let i = 0; i < MAX_BEAM_SLOTS; i += 1) {
      const slot = this.beams[i]!
      if (i >= count) {
        slot.mesh.visible = false
        continue
      }
      const b = state.beams[i]!
      const startW = coordMapper.coreToWorldXZ(b.originX, b.originY)
      const heading = logicalAngleToWorldDir(b.aimAngleRad)
      const lenM = Math.max(1.0, px46ToMeters(b.lengthPx))
      const dx = heading.dirWx * lenM
      const dz = heading.dirWz * lenM
      const yaw = Math.atan2(-dz, dx)
      slot.mesh.position.set(startW.wx + dx * 0.5, centerY + 0.16, startW.wz + dz * 0.5)
      slot.mesh.rotation.set(-Math.PI * 0.5, yaw, 0, 'YXZ')
      slot.mesh.scale.set(lenM, b.halfWidthM * 2.8, 1)
      slot.mat.uniforms.uPhase!.value = b.discharging ? 1 : 0
      slot.mat.uniforms.uProgress!.value = b.progress01
      slot.mat.uniforms.uTime!.value = this.elapsedSec
      slot.mesh.visible = true
    }
  }

  private syncRings(
    state: BacMinhSatTranVisualState,
    centerWx: number,
    centerY: number,
    centerWz: number,
  ): void {
    const count = Math.min(MAX_RING_SLOTS, state.rings.length)
    for (let i = 0; i < MAX_RING_SLOTS; i += 1) {
      const slot = this.rings[i]!
      if (i >= count) {
        slot.mesh.visible = false
        continue
      }
      const r = state.rings[i]!
      const quadRadiusM = Math.max(1.2, r.outerRadiusM + 0.65)
      slot.mesh.position.set(centerWx, centerY + 0.18, centerWz)
      slot.mesh.scale.set(quadRadiusM * 2, quadRadiusM * 2, 1)
      slot.mat.uniforms.uPhase!.value = r.discharging ? 1 : 0
      slot.mat.uniforms.uProgress!.value = r.progress01
      slot.mat.uniforms.uInnerNorm!.value = r.innerRadiusM <= 0.01 ? 0 : Math.max(0.02, Math.min(0.94, r.innerRadiusM / quadRadiusM))
      slot.mat.uniforms.uOuterNorm!.value = Math.max(0.06, Math.min(0.96, r.outerRadiusM / quadRadiusM))
      slot.mat.uniforms.uTime!.value = this.elapsedSec
      slot.mesh.visible = true
    }
  }

  private syncPillarsAndVortex(
    centerWx: number,
    centerY: number,
    centerWz: number,
    groundHeightFn: (wx: number, wz: number) => number,
  ): void {
    const pulse = 0.85 + 0.28 * Math.sin(this.elapsedSec * 5.2)
    this.pedestalRing.position.set(centerWx, centerY + 0.18, centerWz)
    this.pedestalRing.rotation.z = this.elapsedSec * 0.9
    this.pedestalRing.scale.setScalar(0.92 + 0.12 * Math.sin(this.elapsedSec * 3.8))
    this.pedestalRing.visible = true

    for (let i = 0; i < BAC_MINH_PILLAR_COUNT; i += 1) {
      const ang = ((22.5 + i * 45) * Math.PI) / 180
      const wx = centerWx + Math.cos(ang) * BAC_MINH_EMITTER_RADIUS_M
      const wz = centerWz + Math.sin(ang) * BAC_MINH_EMITTER_RADIUS_M
      const gy = groundHeightFn(wx, wz)
      const mesh = this.pillarCoronas[i]!
      mesh.position.set(wx, gy + 2.55 + Math.sin(this.elapsedSec * 3.2 + i) * 0.12, wz)
      mesh.rotation.y = this.elapsedSec * 1.4 + i
      mesh.scale.setScalar(pulse)
      mesh.visible = true
    }

    for (const mote of this.vortexMotes) {
      const cycle = (mote.phase + this.elapsedSec * mote.speed) % 1
      // Spiral inward from R = 7.0m down toward central pedestal (qi-vortex suction!).
      const radiusM = BAC_MINH_EMITTER_RADIUS_M * (1 - cycle * 0.92)
      const theta = mote.baseAngle + cycle * 2.8 + this.elapsedSec * 0.55
      const wx = centerWx + Math.cos(theta) * radiusM
      const wz = centerWz + Math.sin(theta) * radiusM
      const liftY = 0.35 + Math.sin(cycle * Math.PI) * 1.15 + (1 - cycle) * 0.35
      mote.mesh.position.set(wx, centerY + liftY, wz)
      mote.mesh.rotation.set(-Math.PI * 0.35, -theta, 0)
      mote.mesh.scale.setScalar(0.55 + Math.sin(cycle * Math.PI) * 0.85)
      mote.mesh.visible = true
    }
  }

  private hideAllFormationVisuals(): void {
    this.pedestalRing.visible = false
    for (const b of this.beams) b.mesh.visible = false
    for (const r of this.rings) r.mesh.visible = false
    for (const c of this.pillarCoronas) c.visible = false
    for (const m of this.vortexMotes) m.mesh.visible = false
  }

  public getActiveCount(): number {
    return this.activeVisualCount
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.planeGeo.dispose()
    this.boltGeo.dispose()
    this.coronaGeo.dispose()
    this.moteGeo.dispose()
    this.pedestalRingGeo.dispose()
    this.boltMat.dispose()
    this.coronaMat.dispose()
    this.moteMat.dispose()
    this.pedestalRingMat.dispose()
    for (const b of this.beams) b.mat.dispose()
    for (const r of this.rings) r.mat.dispose()
    this.root.parent?.remove(this.root)
  }
}
