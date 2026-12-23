// Active-only foot-locked underfoot qi-ring controller for the 3 cast-triggered [Space] Than Phap skills:
//   - Style 1 (kim_nhan): Kim Nhan Phong Luan - golden-ivory 6-wing wind-feather vortex beneath leaping boots
//   - Style 2 (nhat_vi): Nhat Vi Lien Dai Thuy Luan - jade-cyan water ripple with 8 golden reed/lotus petals
//   - Style 3 (the_van): The Van Dap Khong Luan - ink-azure & white swirling Daoist cloud-Taiji ring midair
// Inactive at rest (zero idle ring); activates strictly during [Space] cast/airborne motion, locks 1:1 to
// real-time 3D hero foot coordinates (wx, footY, wz), conforms to terrain when grounded, and flattens midair.
// Zero boot preloads; toneMapped: false; resting linear RGB <= 0.94.

import * as THREE from 'three'

export type ThanPhapFootAuraStyleId = 'kim_nhan' | 'nhat_vi' | 'the_van'

const NOOP_RAYCAST = (): void => undefined
const GROUND_SEGMENTS = 12
const GROUND_LIFT_M = 0.056
const CLIFF_FADE_START_M = 1.15
const CLIFF_FADE_SPAN_M = 0.80

const STYLE_CODE_BY_ID: Readonly<Record<ThanPhapFootAuraStyleId, number>> = {
  kim_nhan: 1,
  nhat_vi: 2,
  the_van: 3,
}

const FOOT_AURA_VERT = /* glsl */ `
attribute float aCliffAlpha;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vUv = uv;
  vCliffAlpha = aCliffAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FOOT_AURA_FRAG = /* glsl */ `
uniform float uStyle;
uniform float uTime;
uniform float uYawRad;
uniform float uOpacity;
varying vec2 vUv;
varying float vCliffAlpha;

const float PI = 3.14159265;
const float TWO_PI = 6.2831853;

void main() {
  vec2 rawP = (vUv - 0.5) * 2.0;
  float r = length(rawP);
  if (r > 0.99 || r < 0.10) discard;

  float cosY = cos(uYawRad);
  float sinY = sin(uYawRad);
  vec2 p = vec2(rawP.x * cosY - rawP.y * sinY, rawP.x * sinY + rawP.y * cosY);
  float ang = atan(p.y, p.x);

  vec3 inkCol = vec3(0.010, 0.014, 0.020);
  vec3 priCol = vec3(0.84, 0.72, 0.36);
  vec3 accCol = vec3(0.95, 0.94, 0.88);
  float inkMask = 0.0;
  float qiMask = 0.0;

  if (uStyle < 1.5) {
    // Style 1: Kim Nhan Cong - 6-wing golden-ivory wind-feather vortex ring.
    priCol = vec3(0.86, 0.68, 0.28);
    accCol = vec3(0.95, 0.93, 0.84);
    float spinAng = ang + uTime * 5.2 - r * 3.4;
    float wing = pow(max(1e-4, 0.5 + 0.5 * cos(spinAng * 6.0)), 2.2);
    float featherBarb = 0.5 + 0.5 * sin(spinAng * 12.0 + r * 10.0);
    float band = smoothstep(0.24, 0.44, r) * smoothstep(0.96, 0.72, r);
    float outerRim = 1.0 - smoothstep(0.014, 0.042, abs(r - 0.86));
    float innerRim = 1.0 - smoothstep(0.012, 0.036, abs(r - 0.34));
    qiMask = clamp(wing * (0.65 + 0.35 * featherBarb) * band + outerRim * 0.88 + innerRim * 0.62, 0.0, 1.0);
    inkMask = clamp((1.0 - smoothstep(0.024, 0.062, abs(r - 0.88))) * 0.85 + wing * band * 0.42, 0.0, 1.0);
  } else if (uStyle < 2.5) {
    // Style 2: Nhat Vi Do Giang - rippling jade-cyan water ring + 8 golden Zen lotus petals.
    inkCol = vec3(0.008, 0.024, 0.032);
    priCol = vec3(0.24, 0.78, 0.82);
    accCol = vec3(0.94, 0.84, 0.46);
    float waveRingA = 1.0 - smoothstep(0.012, 0.042, abs(r - (0.36 + fract(uTime * 1.45) * 0.54)));
    float waveRingB = 1.0 - smoothstep(0.012, 0.042, abs(r - (0.36 + fract(uTime * 1.45 + 0.5) * 0.54)));
    float lotusCurve = 0.62 + 0.14 * abs(cos(ang * 4.0 + uTime * 1.2));
    float lotusPetal = (1.0 - smoothstep(0.016, 0.052, abs(r - lotusCurve))) * smoothstep(0.32, 0.88, r);
    float rim = 1.0 - smoothstep(0.014, 0.040, abs(r - 0.90));
    qiMask = clamp(max(max(waveRingA, waveRingB * 0.85), max(lotusPetal * 0.95, rim * 0.78)), 0.0, 1.0);
    inkMask = clamp(max(1.0 - smoothstep(0.024, 0.058, abs(r - 0.91)), lotusPetal * 0.55), 0.0, 1.0);
    priCol = mix(priCol, accCol, clamp(lotusPetal * 0.85, 0.0, 1.0));
  } else {
    // Style 3: The Van Tung - Daoist ink-azure & pure-white swirling cloud-Taiji ring midair.
    inkCol = vec3(0.010, 0.020, 0.036);
    priCol = vec3(0.46, 0.76, 0.94);
    accCol = vec3(0.93, 0.96, 0.99);
    float cloudSwirlA = pow(max(1e-4, 0.5 + 0.5 * cos(ang * 3.0 - uTime * 3.4 + r * 4.6)), 1.7);
    float cloudSwirlB = pow(max(1e-4, 0.5 + 0.5 * sin(ang * 5.0 + uTime * 2.4 - r * 5.2)), 2.0);
    float puffEnv = smoothstep(0.20, 0.42, r) * smoothstep(0.98, 0.68, r);
    float taijiRim = 1.0 - smoothstep(0.015, 0.046, abs(r - (0.82 + 0.04 * sin(ang * 3.0 - uTime * 2.8))));
    qiMask = clamp((0.58 * cloudSwirlA + 0.48 * cloudSwirlB) * puffEnv + taijiRim * 0.86, 0.0, 1.0);
    inkMask = clamp((1.0 - smoothstep(0.026, 0.068, abs(r - 0.85))) * 0.82 + cloudSwirlA * puffEnv * 0.45, 0.0, 1.0);
  }

  float edgeFeather = smoothstep(0.10, 0.22, r) * smoothstep(0.99, 0.90, r);
  float alpha = clamp(max(inkMask * 0.84, qiMask * 0.94) * edgeFeather * uOpacity * vCliffAlpha, 0.0, 0.94);
  if (alpha <= 0.01) discard;

  vec3 qiRgb = mix(priCol, accCol, clamp(qiMask * 0.78, 0.0, 1.0)) * 0.92;
  vec3 outRgb = mix(inkCol, qiRgb, clamp(qiMask, 0.0, 1.0));
  gl_FragColor = vec4(outRgb, alpha);
}
`

export class Ws3dVfxThanPhapFootAuraController {
  public readonly root = new THREE.Group()
  private readonly geo: THREE.PlaneGeometry
  private readonly cliffAttr: THREE.BufferAttribute
  private readonly mat: THREE.ShaderMaterial
  private readonly mesh: THREE.Mesh

  private activeStyle: ThanPhapFootAuraStyleId | null = null
  private remainingSec = 0
  private totalDurationSec = 0.42
  private fadeOutSec = 0.16
  private elapsedSec = 0
  private targetRadiusM = 1.05
  private yawRad = 0
  private lastWx = Number.NaN
  private lastWz = Number.NaN
  private lastGroundBaseY = 0
  private lastFootY = Number.NaN
  private lastDiamM = 0
  private lastConformFactor = Number.NaN
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_ThanPhapActiveFootAura'
    this.root.raycast = NOOP_RAYCAST

    this.geo = new THREE.PlaneGeometry(1, 1, GROUND_SEGMENTS, GROUND_SEGMENTS)
    this.cliffAttr = new THREE.BufferAttribute(new Float32Array(this.geo.getAttribute('position').count).fill(1), 1)
    this.geo.setAttribute('aCliffAlpha', this.cliffAttr)
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uStyle: { value: 1 },
        uTime: { value: 0 },
        uYawRad: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: FOOT_AURA_VERT,
      fragmentShader: FOOT_AURA_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.visible = false
    this.mesh.renderOrder = 16
    this.mesh.frustumCulled = false
    this.mesh.raycast = NOOP_RAYCAST
    this.root.add(this.mesh)
  }

  public isActive(): boolean {
    return this.activeStyle !== null && this.remainingSec > 0
  }

  public getActiveStyle(): ThanPhapFootAuraStyleId | null {
    return this.isActive() ? this.activeStyle : null
  }

  public getLastRadiusM(): number {
    return this.lastDiamM * 0.5
  }

  public getMesh(): THREE.Mesh {
    return this.mesh
  }

  public getShaderMaterial(): THREE.ShaderMaterial {
    return this.mat
  }

  public activate(opts: {
    readonly style: ThanPhapFootAuraStyleId
    readonly radiusM: number
    readonly durationSec: number
    readonly wx: number
    readonly footY: number
    readonly wz: number
    readonly yawRad: number
    readonly groundHeightFn: (wx: number, wz: number) => number
  }): void {
    if (this.disposed) return
    this.activeStyle = opts.style
    this.targetRadiusM = Math.max(0.75, Math.min(2.4, opts.radiusM))
    this.totalDurationSec = Math.max(0.16, Math.min(1.5, opts.durationSec))
    this.remainingSec = this.totalDurationSec
    this.fadeOutSec = Math.min(0.20, this.totalDurationSec * 0.45)
    this.yawRad = opts.yawRad
    this.lastWx = Number.NaN
    this.syncPlacement(opts.wx, opts.footY, opts.wz, opts.groundHeightFn)
    this.syncUniforms()
    this.mesh.visible = true
  }

  public settleLanding(fadeSec = 0.20): void {
    if (!this.isActive()) return
    this.remainingSec = Math.min(this.remainingSec, Math.max(0.08, fadeSec))
    this.fadeOutSec = this.remainingSec
  }

  public update(
    dtSec: number,
    heroWx?: number,
    heroFootY?: number,
    heroWz?: number,
    groundHeightFn?: (wx: number, wz: number) => number,
  ): void {
    if (this.disposed || !this.isActive()) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.elapsedSec += dt
    this.remainingSec = Math.max(0, this.remainingSec - dt)
    if (this.remainingSec <= 1e-5) {
      this.activeStyle = null
      this.mesh.visible = false
      this.lastDiamM = 0
      return
    }
    if (
      heroWx !== undefined
      && heroWz !== undefined
      && Number.isFinite(heroWx)
      && Number.isFinite(heroWz)
      && groundHeightFn
    ) {
      const fy = heroFootY !== undefined && Number.isFinite(heroFootY) ? heroFootY : groundHeightFn(heroWx, heroWz)
      this.syncPlacement(heroWx, fy, heroWz, groundHeightFn)
    }
    this.syncUniforms()
  }

  private syncUniforms(): void {
    if (!this.activeStyle) return
    const fade = this.remainingSec < this.fadeOutSec
      ? Math.max(0, Math.min(1, this.remainingSec / Math.max(0.04, this.fadeOutSec)))
      : 1
    this.mat.uniforms.uStyle!.value = STYLE_CODE_BY_ID[this.activeStyle]
    this.mat.uniforms.uTime!.value = this.elapsedSec
    this.mat.uniforms.uYawRad!.value = this.yawRad
    this.mat.uniforms.uOpacity!.value = 0.90 * fade
  }

  private syncPlacement(
    wx: number,
    footY: number,
    wz: number,
    groundHeightFn: (x: number, z: number) => number,
  ): void {
    const diamM = this.targetRadiusM * 2
    const movedXZ = !Number.isFinite(this.lastWx) || Math.hypot(wx - this.lastWx, wz - this.lastWz) > 0.025
    if (movedXZ) {
      const rawG = groundHeightFn(wx, wz)
      this.lastGroundBaseY = Number.isFinite(rawG) ? rawG : 0
    }
    const groundY = this.lastGroundBaseY
    const airborneLiftM = Math.max(0, footY - groundY)
    const conformFactor = Math.max(0, 1 - airborneLiftM / 0.20)
    const needsGeo =
      movedXZ
      || Math.abs(diamM - this.lastDiamM) > 0.02
      || !Number.isFinite(this.lastConformFactor)
      || Math.abs(conformFactor - this.lastConformFactor) > 0.02

    if (needsGeo) {
      const pos = this.geo.getAttribute('position') as THREE.BufferAttribute
      const cols = GROUND_SEGMENTS + 1
      const flatAir = conformFactor <= 0.005
      for (let i = 0; i < pos.count; i += 1) {
        const lx = ((i % cols) / GROUND_SEGMENTS - 0.5) * diamM
        const lz = (Math.floor(i / cols) / GROUND_SEGMENTS - 0.5) * diamM
        if (flatAir) {
          pos.setXYZ(i, lx, GROUND_LIFT_M, lz)
          this.cliffAttr.setX(i, 1)
          continue
        }
        const rawH = groundHeightFn(wx + lx, wz + lz)
        const rawDelta = Number.isFinite(rawH) ? rawH - groundY : 0
        const delta = rawDelta * conformFactor
        const absD = Math.abs(rawDelta)
        const rawFade = absD <= CLIFF_FADE_START_M ? 1 : Math.max(0, 1 - (absD - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
        pos.setXYZ(i, lx, Math.max(-1.0, Math.min(1.4, delta)) + GROUND_LIFT_M, lz)
        this.cliffAttr.setX(i, 1 - (1 - rawFade) * conformFactor)
      }
      pos.needsUpdate = true
      this.cliffAttr.needsUpdate = true
      this.geo.computeBoundingSphere()
      this.lastWx = wx
      this.lastWz = wz
      this.lastDiamM = diamM
      this.lastConformFactor = conformFactor
    }
    this.lastFootY = footY
    this.mesh.position.set(wx, footY, wz)
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.activeStyle = null
    this.geo.dispose()
    this.mat.dispose()
    this.mesh.parent?.remove(this.mesh)
    this.root.parent?.remove(this.root)
  }
}
