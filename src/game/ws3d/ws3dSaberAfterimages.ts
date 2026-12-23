// Choreographer for Shaolin #3 [3] Tu Bi Nhat Thiem (bat_dao_tram_anh, #699):
// Instant Hero vanish (0.54s) + cast-origin ghost + 2 real 3D KC-2A diagonal afterimages carving a giant
// suspended blazing X across the target -> Hero reappears swinging horizontal cleave -> simultaneous X detonation!

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import type { Ws3dAfterimageActorHandle } from './ws3dRig2dAfterimages'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import {
  NHIEN_MOC_NHAT_THIEM_DETONATE_DELAY_SEC,
  NHIEN_MOC_NHAT_THIEM_VANISH_SEC,
} from './ws3dVfxShaolinSaberRecipes'

export type HeroAfterimageSpawnerFn = (
  clipName: string,
  tintHex: number,
  style?: 'afterimage' | 'phap_tuong',
) => Ws3dAfterimageActorHandle | null

const NOOP_RAYCAST = (): void => undefined
const DIAG_OFFSET_RAD = 42 * (Math.PI / 180)
const PASS_HALF_SPAN_M = 2.6

interface ActiveAfterimagePass {
  readonly kind: 'origin_ghost' | 'diag_pass'
  readonly handle: Ws3dAfterimageActorHandle | null
  readonly fallbackMesh: THREE.Mesh | null
  readonly fallbackMat: THREE.MeshBasicMaterial | null
  readonly startX: number; readonly startY: number; readonly startZ: number
  readonly endX: number; readonly endY: number; readonly endZ: number
  readonly yawRad: number
  readonly delaySec: number; readonly durationSec: number
  elapsedSec: number; started: boolean; embersFired: boolean
}

interface SuspendedXArm {
  readonly group: THREE.Group; readonly glowMat: THREE.ShaderMaterial; readonly coreMat: THREE.ShaderMaterial
  readonly appearDelaySec: number; readonly revealDurationSec: number
  elapsedSec: number; detonated: boolean; detonateElapsedSec: number; active: boolean
}

interface PendingDetonation {
  remainingSec: number; targetWx: number; targetY: number; targetWz: number; aimYawRad: number; nightFactor: number
}

const CAMERA_X_PITCH_RAD = -36 * (Math.PI / 180)
const X_BEAM_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const X_BEAM_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity; uniform float uReveal;
varying vec2 vUv;
void main() {
  if (uReveal <= 0.001) discard;
  float wipe = 1.0 - smoothstep(max(0.0, uReveal - 0.14), uReveal + 0.01, vUv.x);
  if (wipe < 0.01) discard;
  vec4 tex = texture2D(uMap, vUv);
  float tipGlow = smoothstep(max(0.0, uReveal - 0.16), uReveal, vUv.x) * (1.0 - step(uReveal + 0.02, vUv.x));
  float alpha = clamp(tex.a * wipe * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor * (1.0 + tipGlow * 0.55) * mix(vec3(1.0), tex.rgb, 0.45) * alpha, alpha);
}`

function createProgressiveXBeamMaterial(tex: THREE.Texture, colorHex: number, hdr: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uColor: { value: new THREE.Color(colorHex).multiplyScalar(hdr) }, uOpacity: { value: 0 }, uReveal: { value: 0 } },
    vertexShader: X_BEAM_VERT, fragmentShader: X_BEAM_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: false,
  })
}

function createCrossedBeamGroup(
  outerGeo: THREE.PlaneGeometry, coreGeo: THREE.PlaneGeometry,
  glowMat: THREE.ShaderMaterial, coreMat: THREE.ShaderMaterial, slashAngleRad: number,
): THREE.Group {
  const group = new THREE.Group()
  const outerPlane = new THREE.Mesh(outerGeo, glowMat)
  outerPlane.rotation.set(CAMERA_X_PITCH_RAD, 0, slashAngleRad, 'XYZ')
  const corePlane = new THREE.Mesh(coreGeo, coreMat)
  corePlane.position.z = 0.04
  corePlane.rotation.set(CAMERA_X_PITCH_RAD, 0, slashAngleRad, 'XYZ')
  for (const p of [outerPlane, corePlane]) { p.renderOrder = 20; p.raycast = NOOP_RAYCAST; group.add(p) }
  group.visible = false
  return group
}

export class Ws3dSaberAfterimageController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pools: Ws3dVfxPools
  private readonly beamGeo = new THREE.PlaneGeometry(5.2, 1.15)
  private readonly beamCoreGeo = new THREE.PlaneGeometry(5.2, 0.52)
  private readonly fallbackGhostGeo = new THREE.CylinderGeometry(0.28, 0.36, 1.75, 10)
  private readonly activePasses: ActiveAfterimagePass[] = []
  private readonly suspendedArms: SuspendedXArm[] = []
  private afterimageSpawner: HeroAfterimageSpawnerFn | null = null
  private impulseCallback: ((hitstopMs: number, shakePx: number) => void) | null = null
  private pendingDetonation: PendingDetonation | null = null
  private heroVanishRemainingSec = 0
  private vanishElapsedSec = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_SaberAfterimages'
    this.root.raycast = NOOP_RAYCAST
    this.fallbackGhostGeo.translate(0, 0.9, 0)
    this.assetBank = assetBank
    this.pools = pools
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.afterimageSpawner = fn
  }

  public isHeroVisualVanished(): boolean {
    return this.heroVanishRemainingSec > 1e-6
  }

  public syncHeroActiveClip(activeClip: string | null | undefined): void {
    if (activeClip === undefined || this.heroVanishRemainingSec <= 1e-6 || this.vanishElapsedSec < 0.12) return
    if (activeClip !== 'skill_nm_nhat_thiem_dash' && activeClip !== 'skill_nm_nhat_thiem_reappear') {
      this.heroVanishRemainingSec = 0
    }
  }

  public startXCross(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (this.disposed) return
    this.impulseCallback = ctx.onImpulse
    this.clearPendingDetonationAndArms()
    this.heroVanishRemainingSec = NHIEN_MOC_NHAT_THIEM_VANISH_SEC
    this.vanishElapsedSec = 0

    const aimYaw = -evt.rotationRad + Math.PI * 0.5
    // Beat 1 - Vanish (0.00s..0.24s): Hero vanishes cleanly with golden-ink ring/smoke flash + fading origin silhouette (#715 Fix #1).
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_nm_buddha_script_ring', colorHex: 0xffd04a, hdrIntensity: 1.9,
      wx: ctx.heroWx, wy: ctx.heroY + 0.16, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: 1.9, ttlSec: 0.28,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_fx_fog_dust_8x8', colorHex: 0xffb84c, hdrIntensity: 1.15, blendMode: 'alpha',
      wx: ctx.heroWx, wy: ctx.heroY + 0.65, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: 1.55, ttlSec: 0.3, rows: 8, cols: 8,
    })
    this.spawnPass('origin_ghost', 'skill_nm_nhat_thiem_dash', 0xd8a848, ctx.heroWx, ctx.heroY, ctx.heroWz, ctx.heroWx, ctx.heroY, ctx.heroWz, aimYaw, 0, 0.22)

    // Beat 2 (0.26s..0.52s) & Beat 3 (0.58s..0.84s): ZERO slash clones or X beams spawn before t=0.26s!
    const diag1Yaw = aimYaw - DIAG_OFFSET_RAD; const diag2Yaw = aimYaw + DIAG_OFFSET_RAD
    const d1x = Math.sin(diag1Yaw) * PASS_HALF_SPAN_M; const d1z = Math.cos(diag1Yaw) * PASS_HALF_SPAN_M
    const d2x = Math.sin(diag2Yaw) * PASS_HALF_SPAN_M; const d2z = Math.cos(diag2Yaw) * PASS_HALF_SPAN_M
    this.spawnPass('diag_pass', 'skill_nm_nhat_thiem_dash', 0xffb838, ctx.endWx - d1x, ctx.endY, ctx.endWz - d1z, ctx.endWx + d1x, ctx.endY, ctx.endWz + d1z, diag1Yaw, 0.26, 0.26)
    this.spawnPass('diag_pass', 'skill_nm_nhat_thiem_dash', 0xff5a1f, ctx.endWx - d2x, ctx.endY, ctx.endWz - d2z, ctx.endWx + d2x, ctx.endY, ctx.endWz + d2z, diag2Yaw, 0.58, 0.26)
    this.spawnSuspendedXArm(ctx.endWx, ctx.endY + 1.32, ctx.endWz, 0.68, 0xff4818, 0xffb32c, 0.26, 0.24)
    this.spawnSuspendedXArm(ctx.endWx, ctx.endY + 1.32, ctx.endWz, -0.68, 0xff4818, 0xffb32c, 0.58, 0.24)
    this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY, ctx.heroWz, 0xffd04a, 4.8, 1.75, ctx.nightFactor)
    ctx.onImpulse(18, 2.5)
  }

  public onReappearAtOrigin(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (this.disposed) return
    this.heroVanishRemainingSec = 0
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flash_burst', colorHex: 0xffe27a, hdrIntensity: 2.1,
      wx: ctx.heroWx, wy: ctx.heroY + 0.95, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: 1.85, ttlSec: 0.24,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_nm_ember_sparks', colorHex: 0xffba30, hdrIntensity: 1.95,
      wx: ctx.heroWx, wy: ctx.heroY + 0.9, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: 1.6, ttlSec: 0.28, rows: 2, cols: 2,
    })
    this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY, ctx.heroWz, 0xffe07a, 5.2, 1.9, ctx.nightFactor)
  }

  public triggerReappearDetonate(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    if (this.disposed) return
    this.impulseCallback = ctx.onImpulse
    this.heroVanishRemainingSec = 0
    if (this.suspendedArms.length === 0) {
      this.spawnSuspendedXArm(ctx.endWx, ctx.endY + 1.32, ctx.endWz, 0.68, 0xff4818, 0xffb32c, 0, 0.08)
      this.spawnSuspendedXArm(ctx.endWx, ctx.endY + 1.32, ctx.endWz, -0.68, 0xff4818, 0xffb32c, 0, 0.08)
    }
    const det: PendingDetonation = {
      remainingSec: NHIEN_MOC_NHAT_THIEM_DETONATE_DELAY_SEC,
      targetWx: ctx.endWx, targetY: ctx.endY, targetWz: ctx.endWz,
      aimYawRad: -evt.rotationRad + Math.PI * 0.5, nightFactor: ctx.nightFactor,
    }
    if (det.remainingSec <= 1e-6) this.fireDetonation(det)
    else this.pendingDetonation = det
  }

  private spawnPass(
    kind: 'origin_ghost' | 'diag_pass', clipName: string, tintHex: number,
    startX: number, startY: number, startZ: number, endX: number, endY: number, endZ: number,
    yawRad: number, delaySec: number, durationSec: number,
  ): void {
    const handle = this.afterimageSpawner?.(clipName, tintHex) ?? null
    let fallbackMesh: THREE.Mesh | null = null
    let fallbackMat: THREE.MeshBasicMaterial | null = null
    if (handle) {
      handle.root.position.set(startX, startY, startZ)
      handle.root.rotation.set(0, yawRad, 0)
      handle.root.visible = delaySec <= 1e-6
      this.root.add(handle.root)
    } else {
      fallbackMat = new THREE.MeshBasicMaterial({
        color: tintHex, transparent: true, opacity: 0.72, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      })
      fallbackMesh = new THREE.Mesh(this.fallbackGhostGeo, fallbackMat)
      fallbackMesh.position.set(startX, startY, startZ)
      fallbackMesh.rotation.set(0, yawRad, 0)
      fallbackMesh.visible = delaySec <= 1e-6
      fallbackMesh.renderOrder = 18
      fallbackMesh.raycast = NOOP_RAYCAST
      this.root.add(fallbackMesh)
    }
    this.activePasses.push({
      kind, handle, fallbackMesh, fallbackMat, startX, startY, startZ, endX, endY, endZ,
      yawRad, delaySec, durationSec: Math.max(0.1, durationSec), elapsedSec: 0, started: false, embersFired: false,
    })
  }

  private spawnSuspendedXArm(
    wx: number, wy: number, wz: number, slashAngleRad: number, glowHex: number, coreHex: number,
    delaySec: number, revealDurationSec: number,
  ): void {
    const beamTex = this.assetBank.getTexture('tex_nm_x_flash_beam').texture
    const glowMat = createProgressiveXBeamMaterial(beamTex, glowHex, 1.95)
    const coreMat = createProgressiveXBeamMaterial(beamTex, coreHex, 2.25)
    const group = createCrossedBeamGroup(this.beamGeo, this.beamCoreGeo, glowMat, coreMat, slashAngleRad)
    group.position.set(wx, wy, wz)
    this.root.add(group)
    this.suspendedArms.push({
      group, glowMat, coreMat, appearDelaySec: delaySec, revealDurationSec: Math.max(0.05, revealDurationSec),
      elapsedSec: 0, detonated: false, detonateElapsedSec: 0, active: true,
    })
  }

  public update(dt: number, _heroWx = 0, _heroY = 0, _heroWz = 0, camYawRad?: number): void {
    if (this.disposed) return
    if (this.heroVanishRemainingSec > 1e-6) {
      this.vanishElapsedSec += dt
      this.heroVanishRemainingSec = Math.max(0, this.heroVanishRemainingSec - dt)
    }
    this.stepPasses(dt, camYawRad)
    this.stepDetonation(dt)
    this.stepSuspendedArms(dt)
  }

  private stepPasses(dt: number, camYawRad?: number): void {
    for (let i = this.activePasses.length - 1; i >= 0; i -= 1) {
      const p = this.activePasses[i]!
      p.elapsedSec += dt
      if (p.elapsedSec < p.delaySec) continue
      const localT = (p.elapsedSec - p.delaySec) / p.durationSec
      if (!p.started && p.kind === 'diag_pass') {
        p.started = true
        this.pools.spawnMeshFx({
          meshKind: 'slash_arc_crescent', textureSlot: 'tex_nm_slash_trail_gold', colorHex: 0xffb838, hdrIntensity: 1.9,
          wx: (p.startX + p.endX) * 0.5, wy: p.startY + 1.15, wz: (p.startZ + p.endZ) * 0.5,
          rotationRad: Math.PI * 0.5 - p.yawRad, scaleM: 1.85, ttlSec: 0.24,
        })
      }
      if (localT >= 1) {
        if (p.kind === 'diag_pass' && !p.embersFired) {
          p.embersFired = true
          this.pools.spawnMeshFx({
            meshKind: 'shockwave_ring', textureSlot: 'tex_nm_ember_sparks', colorHex: 0xffaa22, hdrIntensity: 1.85,
            wx: p.endX, wy: p.endY + 0.95, wz: p.endZ, rotationRad: 0, scaleM: 1.25, ttlSec: 0.26, rows: 2, cols: 2,
          })
        }
        p.handle?.dispose(); p.fallbackMesh?.parent?.remove(p.fallbackMesh); p.fallbackMat?.dispose()
        this.activePasses.splice(i, 1); continue
      }
      const ease = 1 - (1 - localT) * (1 - localT)
      const px = p.startX + (p.endX - p.startX) * ease
      const py = p.startY + (p.endY - p.startY) * ease
      const pz = p.startZ + (p.endZ - p.startZ) * ease
      const opacity = p.kind === 'origin_ghost' ? 0.78 * (1 - localT) : (localT < 0.2 ? (localT / 0.2) * 0.86 : (1 - (localT - 0.2) / 0.8) * 0.86)
      if (p.handle) {
        p.handle.root.visible = opacity > 0.02
        p.handle.root.position.set(px, py, pz); p.handle.root.rotation.set(0, p.yawRad, 0); p.handle.update(dt, opacity, camYawRad)
      } else if (p.fallbackMesh && p.fallbackMat) {
        p.fallbackMesh.position.set(px, py, pz); p.fallbackMesh.visible = opacity > 0.02; p.fallbackMat.opacity = opacity
      }
    }
  }

  private stepDetonation(dt: number): void {
    if (!this.pendingDetonation) return
    this.pendingDetonation.remainingSec -= dt
    if (this.pendingDetonation.remainingSec > 1e-6) return
    const det = this.pendingDetonation; this.pendingDetonation = null
    this.fireDetonation(det)
  }

  private fireDetonation(det: PendingDetonation): void {
    // Simultaneously flare both suspended X beams + wide cleave on target's X mark + fiery shockwave detonation!
    for (const arm of this.suspendedArms) {
      arm.detonated = true; arm.detonateElapsedSec = 0; arm.group.visible = true
      ;(arm.glowMat.uniforms.uColor!.value as THREE.Color).setHex(0xff7820).multiplyScalar(2.5)
      ;(arm.coreMat.uniforms.uColor!.value as THREE.Color).setHex(0xfff4c8).multiplyScalar(2.9)
      arm.glowMat.uniforms.uReveal!.value = 1; arm.coreMat.uniforms.uReveal!.value = 1
      arm.glowMat.uniforms.uOpacity!.value = 0.98; arm.coreMat.uniforms.uOpacity!.value = 1
    }
    this.pools.spawnMeshFx({
      meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold', colorHex: 0xff9e24, hdrIntensity: 2.15,
      wx: det.targetWx, wy: det.targetY + 1.18, wz: det.targetWz, rotationRad: Math.PI * 0.5 - det.aimYawRad, scaleM: 2.25, ttlSec: 0.34,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flash_burst', colorHex: 0xffcc44, hdrIntensity: 2.2,
      wx: det.targetWx, wy: det.targetY + 0.14, wz: det.targetWz, rotationRad: 0, scaleM: 2.65, ttlSec: 0.32,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_hoa_fire_burst', colorHex: 0xff6a22, hdrIntensity: 2.0,
      wx: det.targetWx, wy: det.targetY + 1.15, wz: det.targetWz, rotationRad: 0, scaleM: 2.1, ttlSec: 0.42, rows: 8, cols: 8,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_nm_ember_sparks', colorHex: 0xffba30, hdrIntensity: 2.15,
      wx: det.targetWx, wy: det.targetY + 1.18, wz: det.targetWz, rotationRad: 0, scaleM: 2.35, ttlSec: 0.34, rows: 2, cols: 2,
    })
    this.pools.spawnImpactLight(det.targetWx, det.targetY, det.targetWz, 0xff9a3b, 6.2, 2.2, det.nightFactor)
    this.impulseCallback?.(36, 4.5)
  }

  private stepSuspendedArms(dt: number): void {
    const beamTex = this.assetBank.getTexture('tex_nm_x_flash_beam').texture
    for (let i = this.suspendedArms.length - 1; i >= 0; i -= 1) {
      const arm = this.suspendedArms[i]!
      arm.elapsedSec += dt
      arm.glowMat.uniforms.uMap!.value = beamTex; arm.coreMat.uniforms.uMap!.value = beamTex
      if (!arm.detonated) {
        if (arm.elapsedSec < arm.appearDelaySec) {
          arm.group.visible = false; arm.glowMat.uniforms.uReveal!.value = 0; arm.coreMat.uniforms.uReveal!.value = 0
          continue
        }
        const localT = arm.elapsedSec - arm.appearDelaySec
        if (localT > 2.6) { this.disposeArm(i); continue }
        const reveal01 = Math.min(1, localT / arm.revealDurationSec)
        const pulse = 0.88 + 0.12 * Math.sin(localT * 18)
        arm.group.visible = true; arm.group.scale.set(1, 0.88 + 0.12 * pulse, 1)
        arm.glowMat.uniforms.uReveal!.value = reveal01; arm.coreMat.uniforms.uReveal!.value = reveal01
        arm.glowMat.uniforms.uOpacity!.value = 0.96 * pulse; arm.coreMat.uniforms.uOpacity!.value = 0.98 * pulse
        continue
      }
      arm.detonateElapsedSec += dt
      const detT = Math.min(1, arm.detonateElapsedSec / 0.3)
      arm.group.visible = detT < 1
      arm.group.scale.set(1 + detT * 0.55, 1 + detT * 0.95, 1)
      arm.glowMat.uniforms.uOpacity!.value = Math.max(0, (1 - detT) * 0.98)
      arm.coreMat.uniforms.uOpacity!.value = Math.max(0, (1 - detT) * 1.0)
      if (detT >= 1) this.disposeArm(i)
    }
  }

  private disposeArm(index: number): void {
    const arm = this.suspendedArms[index]!
    arm.group.parent?.remove(arm.group)
    arm.glowMat.dispose(); arm.coreMat.dispose()
    this.suspendedArms.splice(index, 1)
  }

  private clearPendingDetonationAndArms(): void {
    this.pendingDetonation = null
    for (let i = this.suspendedArms.length - 1; i >= 0; i -= 1) this.disposeArm(i)
  }

  public getActiveCount(): number {
    return this.activePasses.length + this.suspendedArms.length + (this.pendingDetonation ? 1 : 0)
  }

  public getSuspendedArmCount(): number { return this.suspendedArms.length }
  public getActivePassCount(): number { return this.activePasses.length }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.heroVanishRemainingSec = 0
    this.clearPendingDetonationAndArms()
    for (const p of this.activePasses) {
      p.handle?.dispose()
      if (p.fallbackMesh) p.fallbackMesh.parent?.remove(p.fallbackMesh)
      p.fallbackMat?.dispose()
    }
    this.activePasses.length = 0
    this.beamGeo.dispose()
    this.beamCoreGeo.dispose()
    this.fallbackGhostGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
