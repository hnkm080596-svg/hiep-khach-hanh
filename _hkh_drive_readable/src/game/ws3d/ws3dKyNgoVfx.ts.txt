// Bespoke 3D HDR VFX burst controller for Wave 6B Ky Ngo encounters:
// - ky_ngo_qi_channel: feathered emerald-gold qi channel shader rings & rising sparks on save (#1)
// - ky_ngo_venom_backlash: crimson-violet venom shader shockwave & toxic eruption on backlash (#1)
// - ky_ngo_needle_burst: 12 radial tapered silver-green poisoned needles & shockwave on trap (#2)
// Strictly adheres to ws3d-vfx-shader-craft: toneMapped: false, selective HDR cores vs <1.0 halos,
// feathered quad-edge fade, NOOP_RAYCAST, NaN-safe GLSL, and deterministic resource disposal.

import * as THREE from 'three'
import type {
  BacMinhSatTranVisualState,
  SkillVfxEvent,
  WorldProjectileVisualState,
} from '@/core/contracts/worldRuntime'
import { Ws3dBacMinhSatTranVfx } from './ws3dBacMinhSatTranVfx'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined

const KY_NGO_VFX_PRESETS: ReadonlySet<string> = new Set([
  'ky_ngo_qi_channel',
  'ky_ngo_venom_backlash',
  'ky_ngo_needle_burst',
  'ky_ngo_soundwave_harmony',
  'ky_ngo_sonic_shatter',
  'ky_ngo_tidal_wave',
])

const RING_VERT_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const RING_FRAG_SHADER = /* glsl */ `
uniform vec3 uOuterColor;
uniform vec3 uCoreColor;
uniform float uProgress;
uniform float uFade;
uniform float uMode;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r >= 0.995) discard;

  float ang = atan(p.y, p.x);
  float wave = 1.0;
  if (uMode < 0.5) {
    wave = 0.78 + 0.22 * sin(ang * 4.0 - uProgress * 9.0 + r * 6.0);
  } else if (uMode < 1.5) {
    wave = 0.68 + 0.32 * sin(ang * 7.0 + r * 9.5 - uProgress * 8.0) * cos(ang * 3.0 - uProgress * 5.0);
  } else {
    float ray = max(0.0, 0.5 + 0.5 * cos(ang * 12.0));
    wave = 0.58 + 0.42 * pow(max(ray, 0.0001), 2.4);
  }

  float edgeFade = smoothstep(0.99, 0.76, r);
  float dHalo = (r - 0.64) / 0.175;
  float dCrest = (r - 0.69) / 0.046;
  float halo = exp(-(dHalo * dHalo)) * wave * edgeFade;
  float crest = exp(-(dCrest * dCrest)) * (0.72 + 0.28 * wave) * edgeFade;
  float centerGlow = exp(-r * r * 6.2) * max(0.0, 1.0 - uProgress * 1.15) * 0.5;

  float alpha = clamp((halo * 0.74 + crest * 0.96 + centerGlow) * uFade, 0.0, 1.0);
  if (alpha < 0.008) discard;

  vec3 col = uOuterColor * (halo * 0.9 + centerGlow * 0.55) + uCoreColor * (crest * 1.05 + centerGlow * 0.42);
  gl_FragColor = vec4(col * uFade, alpha);
}
`

interface RingShaderUniforms {
  readonly uOuterColor: { value: THREE.Color }
  readonly uCoreColor: { value: THREE.Color }
  readonly uProgress: { value: number }
  readonly uFade: { value: number }
  readonly uMode: { value: number }
}

interface BurstShardSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.MeshBasicMaterial
  active: boolean
  dirX: number
  dirY: number
  dirZ: number
  speedMps: number
  baseY: number
}

interface ActiveKyNgoBurst {
  kind:
    | 'ky_ngo_qi_channel'
    | 'ky_ngo_venom_backlash'
    | 'ky_ngo_needle_burst'
    | 'ky_ngo_soundwave_harmony'
    | 'ky_ngo_sonic_shatter'
    | 'ky_ngo_tidal_wave'
  readonly group: THREE.Group
  readonly outerRing: THREE.Mesh
  readonly outerMat: THREE.ShaderMaterial
  readonly outerUniforms: RingShaderUniforms
  readonly innerRing: THREE.Mesh
  readonly innerMat: THREE.ShaderMaterial
  readonly innerUniforms: RingShaderUniforms
  readonly shards: readonly BurstShardSlot[]
  active: boolean
  elapsedSec: number
  ttlSec: number
}

const BURST_POOL_SIZE = 6
const MAX_BURST_SHARDS = 14

function makeHdrBasicMaterial(colorHex: number, hdrScale: number, opacity: number): THREE.MeshBasicMaterial {
  const color = new THREE.Color(colorHex).multiplyScalar(hdrScale)
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}

function makeRingShaderMaterial(
  outerHex: number,
  outerHdr: number,
  coreHex: number,
  coreHdr: number,
  mode: number,
): { readonly mat: THREE.ShaderMaterial; readonly uniforms: RingShaderUniforms } {
  const uniforms: RingShaderUniforms = {
    uOuterColor: { value: new THREE.Color(outerHex).multiplyScalar(outerHdr) },
    uCoreColor: { value: new THREE.Color(coreHex).multiplyScalar(coreHdr) },
    uProgress: { value: 0 },
    uFade: { value: 1 },
    uMode: { value: mode },
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: RING_VERT_SHADER,
    fragmentShader: RING_FRAG_SHADER,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
  return { mat, uniforms }
}

interface KyNgoPresetSpec {
  readonly outerHex: number
  readonly innerHex: number
  readonly innerHdr: number
  readonly shaderMode: number
  readonly innerRingY: number
  readonly shardCount: number
  readonly maxRadius: number
  readonly lightRadius: number
  readonly lightIntensity: number
  readonly hitstopMs: number
  readonly shakePx: number
  readonly isNeedles: boolean
  readonly isQi: boolean
  readonly baseSpeedMps: number
}

const KY_NGO_PRESET_SPECS: Readonly<Record<ActiveKyNgoBurst['kind'], KyNgoPresetSpec>> = {
  ky_ngo_qi_channel: {
    outerHex: 0x2dd488,
    innerHex: 0xf6cf62,
    innerHdr: 1.6,
    shaderMode: 0,
    innerRingY: 0.24,
    shardCount: 10,
    maxRadius: 2.35,
    lightRadius: 3.4,
    lightIntensity: 1.45,
    hitstopMs: 0,
    shakePx: 0,
    isNeedles: false,
    isQi: true,
    baseSpeedMps: 1.75,
  },
  ky_ngo_venom_backlash: {
    outerHex: 0x8b2fc9,
    innerHex: 0xe11d48,
    innerHdr: 1.85,
    shaderMode: 1,
    innerRingY: 0.24,
    shardCount: 10,
    maxRadius: 2.55,
    lightRadius: 4.2,
    lightIntensity: 1.85,
    hitstopMs: 32,
    shakePx: 6,
    isNeedles: false,
    isQi: false,
    baseSpeedMps: 2.6,
  },
  ky_ngo_needle_burst: {
    outerHex: 0x35d68a,
    innerHex: 0xe6f6ff,
    innerHdr: 1.68,
    shaderMode: 2,
    innerRingY: 1.02,
    shardCount: 12,
    maxRadius: 2.65,
    lightRadius: 3.4,
    lightIntensity: 1.45,
    hitstopMs: 22,
    shakePx: 4,
    isNeedles: true,
    isQi: false,
    baseSpeedMps: 6.2,
  },
  ky_ngo_soundwave_harmony: {
    outerHex: 0x2dd488,
    innerHex: 0xf6cf62,
    innerHdr: 1.65,
    shaderMode: 0,
    innerRingY: 0.3,
    shardCount: 12,
    maxRadius: 2.6,
    lightRadius: 3.8,
    lightIntensity: 1.55,
    hitstopMs: 0,
    shakePx: 0,
    isNeedles: false,
    isQi: true,
    baseSpeedMps: 2.1,
  },
  ky_ngo_sonic_shatter: {
    outerHex: 0x4f46e5,
    innerHex: 0xf43f5e,
    innerHdr: 1.85,
    shaderMode: 1,
    innerRingY: 0.42,
    shardCount: 12,
    maxRadius: 2.75,
    lightRadius: 4.1,
    lightIntensity: 1.8,
    hitstopMs: 28,
    shakePx: 5,
    isNeedles: false,
    isQi: false,
    baseSpeedMps: 3.6,
  },
  ky_ngo_tidal_wave: {
    outerHex: 0x14b8a6,
    innerHex: 0x99f6e4,
    innerHdr: 1.72,
    shaderMode: 0,
    innerRingY: 0.34,
    shardCount: 14,
    maxRadius: 2.95,
    lightRadius: 4.2,
    lightIntensity: 1.65,
    hitstopMs: 0,
    shakePx: 0,
    isNeedles: false,
    isQi: true,
    baseSpeedMps: 2.35,
  },
}

function stepBurstShards(burst: ActiveKyNgoBurst, t: number, easeOut: number, fade: number): void {
  const isQi =
    burst.kind === 'ky_ngo_qi_channel' ||
    burst.kind === 'ky_ngo_soundwave_harmony' ||
    burst.kind === 'ky_ngo_tidal_wave'
  const verticalFactor = burst.kind === 'ky_ngo_needle_burst' ? 0.12 : 0.48
  const orbit = burst.elapsedSec * 3.8
  const cosO = Math.cos(orbit)
  const sinO = Math.sin(orbit)
  for (const s of burst.shards) {
    if (!s.active) continue
    if (isQi) {
      const r = 0.45 + easeOut * 0.92
      const ox = s.dirX * cosO - s.dirZ * sinO
      const oz = s.dirX * sinO + s.dirZ * cosO
      s.mesh.position.set(ox * r, s.baseY + easeOut * s.dirY, oz * r)
    } else {
      const travel = burst.elapsedSec * s.speedMps * (1 - t * 0.28)
      s.mesh.position.set(
        s.dirX * (0.22 + travel),
        Math.max(0.08, s.baseY + travel * s.dirY * verticalFactor),
        s.dirZ * (0.22 + travel),
      )
    }
    s.mat.opacity = fade * 0.95
  }
}

export class Ws3dKyNgoVfxController {
  public readonly root = new THREE.Group()
  private readonly satTranVfx: Ws3dBacMinhSatTranVfx
  private readonly bursts: ActiveKyNgoBurst[] = []
  private readonly ringQuadGeo = new THREE.PlaneGeometry(2.0, 2.0)
  private readonly needleGeo = new THREE.ConeGeometry(0.042, 0.74, 4)
  private readonly wispGeo = new THREE.OctahedronGeometry(0.09, 0)
  private burstCursor = 0
  private disposed = false

  constructor(private readonly pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_KyNgoVfx'
    this.root.raycast = NOOP_RAYCAST
    this.satTranVfx = new Ws3dBacMinhSatTranVfx(pools)
    this.ringQuadGeo.rotateX(-Math.PI * 0.5)
    // Align tapered needle cone apex along +Z so atan2(dx, dz) points tip outward.
    this.needleGeo.rotateX(Math.PI * 0.5)
    this.wispGeo.scale(0.68, 1.45, 0.68)
    for (let b = 0; b < BURST_POOL_SIZE; b += 1) {
      const group = new THREE.Group()
      group.visible = false
      group.raycast = NOOP_RAYCAST
      const outer = makeRingShaderMaterial(0xffffff, 0.78, 0xffffff, 1.0, 0)
      const inner = makeRingShaderMaterial(0xffffff, 0.65, 0xffffff, 1.2, 0)
      const outerRing = new THREE.Mesh(this.ringQuadGeo, outer.mat)
      outerRing.raycast = NOOP_RAYCAST; outerRing.frustumCulled = false
      const innerRing = new THREE.Mesh(this.ringQuadGeo, inner.mat)
      innerRing.raycast = NOOP_RAYCAST; innerRing.frustumCulled = false
      group.add(outerRing, innerRing)
      const shards: BurstShardSlot[] = []
      for (let i = 0; i < MAX_BURST_SHARDS; i += 1) {
        const mat = makeHdrBasicMaterial(0xffffff, 1.0, 0.95)
        const mesh = new THREE.Mesh(this.wispGeo, mat)
        mesh.visible = false; mesh.raycast = NOOP_RAYCAST; mesh.frustumCulled = false
        group.add(mesh)
        shards.push({ mesh, mat, active: false, dirX: 1, dirY: 0, dirZ: 0, speedMps: 1, baseY: 0.2 })
      }
      this.bursts.push({
        kind: 'ky_ngo_qi_channel',
        group, outerRing, outerMat: outer.mat, outerUniforms: outer.uniforms,
        innerRing, innerMat: inner.mat, innerUniforms: inner.uniforms,
        shards, active: false, elapsedSec: 0, ttlSec: 0.85,
      })
    }
  }

  private syncSatTranAttachment(active: boolean): void {
    const attached = this.satTranVfx.root.parent === this.root
    if (active && !attached) this.root.add(this.satTranVfx.root)
    else if (!active && attached) this.root.remove(this.satTranVfx.root)
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): WorldProjectileVisualState[] {
    if (this.disposed) return [...projectiles]
    const rem = this.satTranVfx.syncProjectiles(projectiles, coordMapper, groundHeightFn)
    const satActive = this.satTranVfx.getActiveCount() > 0
    if (satActive) {
      this.syncSatTranAttachment(true)
      this.root.matrixWorldAutoUpdate = true
    }
    return rem
  }

  public syncSatTran(
    state: BacMinhSatTranVisualState | null | undefined,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
    nightFactor: number,
  ): void {
    if (this.disposed) return
    this.satTranVfx.syncSatTran(state, coordMapper, groundHeightFn, dtSec, nightFactor)
    const satActive = Boolean(state?.active) || this.satTranVfx.getActiveCount() > 0
    this.syncSatTranAttachment(satActive)
    this.root.matrixWorldAutoUpdate = satActive || this.hasActiveBurst()
  }

  private hasActiveBurst(): boolean {
    for (const b of this.bursts) if (b.active) return true
    return false
  }

  private configureShards(shards: readonly BurstShardSlot[], spec: KyNgoPresetSpec): void {
    const geo = spec.isNeedles ? this.needleGeo : this.wispGeo
    const angleOffset = spec.isNeedles ? 0 : 0.2
    for (let i = 0; i < shards.length; i += 1) {
      const s = shards[i]!
      if (i >= spec.shardCount) { s.active = false; s.mesh.visible = false; continue }
      const angle = (i / spec.shardCount) * Math.PI * 2 + angleOffset
      const dx = Math.cos(angle); const dz = Math.sin(angle); const isEven = i % 2 === 0
      const hdr = spec.isNeedles ? (isEven ? 1.75 : 0.95) : isEven ? 1.48 : 0.82
      s.active = true; s.dirX = dx; s.dirZ = dz
      s.dirY = spec.isNeedles ? ((i % 3) - 1) * 0.22 : 1.45 + (i % 3) * 0.35
      s.speedMps = spec.baseSpeedMps + (spec.isNeedles ? (i % 2) * 1.1 : 0)
      s.baseY = spec.isNeedles ? 1.04 + ((i % 3) - 1) * 0.14 : 0.26 + (i % 3) * 0.16
      s.mat.color.setHex(isEven ? spec.innerHex : spec.outerHex).multiplyScalar(hdr)
      s.mat.opacity = 0.95
      s.mesh.geometry = geo
      s.mesh.position.set(dx * 0.22, s.baseY, dz * 0.22)
      s.mesh.rotation.y = spec.isNeedles ? Math.atan2(dx, dz) : 0
      s.mesh.visible = true
    }
  }

  public handleEvent(
    evt: SkillVfxEvent,
    ctx: {
      readonly endWx: number
      readonly endY: number
      readonly endWz: number
      readonly nightFactor: number
      readonly onImpulse: (hitstopMs: number, shakePx: number) => void
    },
  ): boolean {
    if (this.disposed) return false
    const preset = evt.vfx3d?.presetId ?? evt.burstKind
    if (!KY_NGO_VFX_PRESETS.has(preset)) return false

    const kind = preset as ActiveKyNgoBurst['kind']
    const spec = KY_NGO_PRESET_SPECS[kind]
    const slot = this.bursts.find((b) => !b.active) ?? this.bursts[this.burstCursor++ % this.bursts.length]!
    slot.kind = kind
    slot.active = true
    slot.elapsedSec = 0
    slot.ttlSec = Math.max(0.45, Math.min(1.4, (evt.ttlMs || 850) * 0.001))
    slot.group.position.set(ctx.endWx, ctx.endY, ctx.endWz)
    slot.group.visible = true
    if (slot.group.parent !== this.root) this.root.add(slot.group)

    slot.outerUniforms.uOuterColor.value.setHex(spec.outerHex).multiplyScalar(0.78)
    slot.outerUniforms.uCoreColor.value.setHex(spec.innerHex).multiplyScalar(spec.innerHdr * 0.82)
    slot.outerUniforms.uMode.value = spec.shaderMode
    slot.outerUniforms.uProgress.value = 0; slot.outerUniforms.uFade.value = 0.92
    slot.outerRing.position.y = 0.12; slot.outerRing.scale.setScalar(0.38)

    slot.innerUniforms.uOuterColor.value.setHex(spec.outerHex).multiplyScalar(0.65)
    slot.innerUniforms.uCoreColor.value.setHex(spec.innerHex).multiplyScalar(spec.innerHdr)
    slot.innerUniforms.uMode.value = spec.shaderMode
    slot.innerUniforms.uProgress.value = 0; slot.innerUniforms.uFade.value = 0.98
    slot.innerRing.position.y = spec.innerRingY; slot.innerRing.scale.setScalar(0.28)

    this.configureShards(slot.shards, spec)
    this.root.matrixWorldAutoUpdate = true

    this.pools.spawnImpactLight(
      ctx.endWx,
      ctx.endY + 0.85,
      ctx.endWz,
      spec.innerHex,
      spec.lightRadius,
      spec.lightIntensity,
      ctx.nightFactor,
    )
    if (spec.hitstopMs > 0 || spec.shakePx > 0) {
      ctx.onImpulse(spec.hitstopMs, spec.shakePx)
    }
    return true
  }

  public update(dtSec: number): void {
    if (this.disposed || !this.hasActiveBurst()) return
    const dt = Number.isFinite(dtSec) ? Math.max(0, Math.min(0.1, dtSec)) : 0
    for (let i = 0; i < this.bursts.length; i += 1) {
      const b = this.bursts[i]!
      if (!b.active) continue
      const spec = KY_NGO_PRESET_SPECS[b.kind]
      b.elapsedSec += dt
      const t = Math.min(1, b.elapsedSec / Math.max(0.01, b.ttlSec))
      const easeOut = 1 - Math.pow(1 - t, 3)
      const fade = Math.max(0, 1 - t * t)

      b.outerRing.scale.setScalar(0.36 + easeOut * spec.maxRadius)
      b.outerRing.position.y = spec.isQi ? 0.14 + easeOut * 1.35 : 0.12
      b.outerUniforms.uProgress.value = t
      b.outerUniforms.uFade.value = fade * 0.92

      b.innerRing.scale.setScalar(0.28 + easeOut * (spec.maxRadius * 0.78))
      const innerLift = spec.isQi ? easeOut * 1.75 : spec.isNeedles ? 0 : easeOut * 0.75
      b.innerRing.position.y = spec.innerRingY + innerLift
      b.innerUniforms.uProgress.value = t
      b.innerUniforms.uFade.value = Math.max(0, 1 - t) * 0.98

      stepBurstShards(b, t, easeOut, fade)

      if (t >= 1) {
        b.active = false
        b.group.visible = false
        b.group.parent?.remove(b.group)
      }
    }
    if (!this.hasActiveBurst() && this.satTranVfx.getActiveCount() === 0) {
      this.root.matrixWorldAutoUpdate = false
    }
  }

  public getActiveCount(): number {
    let count = this.satTranVfx.getActiveCount()
    for (const b of this.bursts) if (b.active) count += 1
    return count
  }

  private disposeBurst(b: ActiveKyNgoBurst): void {
    b.active = false
    b.group.parent?.remove(b.group)
    b.outerMat.dispose()
    b.innerMat.dispose()
    for (const s of b.shards) s.mat.dispose()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.satTranVfx.dispose()
    for (const b of this.bursts) this.disposeBurst(b)
    this.bursts.length = 0
    this.ringQuadGeo.dispose()
    this.needleGeo.dispose()
    this.wispGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
