// Clean 1:1 Co Long VFX controller for Vo Mon Starter Fist (133 Chinh Kich, 134 Cau Quyen, 091 Tan Phach Hoi Sinh).
// Uses SubUV ShaderMaterial billboard pool (48 slots) + animated 4x4 thunderball hand orb + subtle pools wind hooks.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { computeSubUvOffset, type Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import {
  BASE_CLIP_BY_PRESET,
  STARTER_FIST_BILLBOARD_FRAG,
  STARTER_FIST_BILLBOARD_VERT,
  STARTER_FIST_PRESET_IDS,
  buildCauQuyen134PreSpecs,
  buildCauQuyen134StarburstSpecs,
  buildChinhKich133PreSpecs,
  buildChinhKich133StarburstSpecs,
  buildFootSmokeSpecs,
  buildTanPhach091Hit1Specs,
  buildTanPhach091Hit2Specs,
  buildTanPhach091WindupSpecs,
  resolveTargetChestPoint,
  type StarterFistBillboardSpec,
} from './ws3dVfxStarterFistSpecs'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined
const BILLBOARD_POOL_SIZE = 48

interface ScheduledPhaseAction {
  remainingSec: number
  readonly abortIfNotClip: string | null
  readonly run: (ctrl: Ws3dStarterFistVfxController) => void
}

interface StarterFistBillboardSlot {
  readonly mesh: THREE.Mesh
  readonly additiveMat: THREE.ShaderMaterial
  readonly normalMat: THREE.ShaderMaterial
  mat: THREE.ShaderMaterial
  active: boolean
  textureSlot: string
  blendMode: 'additive' | 'alpha'
  elapsedSec: number
  ttlSec: number
  baseWx: number
  baseWy: number
  baseWz: number
  baseScaleM: number
  aspectW: number
  endScaleMult: number
  baseOpacity: number
  rollRad: number
  spinRadPerSec: number
  cameraForwardBiasM: number
  vx: number
  vy: number
  vz: number
  gravity: number
  drag: number
  radialSpeedMps: number
  radialOffsetM: number
  subUvRows: number
  subUvCols: number
  fixedRow: number
  startFrame: number
  frameCount: number
}

function createSubUvShaderMaterial(
  fallbackTex: THREE.Texture,
  blending: THREE.Blending = THREE.AdditiveBlending,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uColor: { value: new THREE.Color(0xffffff) },
      uOpacity: { value: 0 },
      uUvRepeat: { value: new THREE.Vector2(1, 1) },
      uUvOffset: { value: new THREE.Vector2(0, 0) },
      uAdditive: { value: 1 },
    },
    vertexShader: STARTER_FIST_BILLBOARD_VERT,
    fragmentShader: STARTER_FIST_BILLBOARD_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending,
    toneMapped: false,
  })
}

function applySubUvUniforms(
  mat: THREE.ShaderMaterial,
  progressU: number,
  rows: number,
  cols: number,
  fixedRow: number,
  startFrame: number,
  frameCount: number,
): void {
  const frameIdx =
    fixedRow >= 0
      ? fixedRow * cols + Math.min(cols - 1, Math.floor(progressU * cols))
      : startFrame + Math.min(frameCount - 1, Math.floor(progressU * frameCount))
  const rect = computeSubUvOffset(frameIdx, rows, cols)
  ;(mat.uniforms.uUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
  ;(mat.uniforms.uUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
}

export class Ws3dStarterFistVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pools: Ws3dVfxPools
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly billboardPool: StarterFistBillboardSlot[] = []
  private readonly handOrbGeo = new THREE.PlaneGeometry(0.46, 0.46)
  private readonly handOrbMat: THREE.ShaderMaterial
  private readonly handOrbMesh: THREE.Mesh
  private readonly tmpLeft = new THREE.Vector3()
  private readonly tmpRight = new THREE.Vector3()
  private readonly scheduled: ScheduledPhaseAction[] = []
  private handPosResolver: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null = null
  private onImpulseFn: ((hitstopMs: number, shakePx: number) => void) | null = null
  private heroWx = 0
  private heroY = 0
  private heroWz = 0
  private nightFactor = 0
  private handChargeRemainingSec = 0
  private handChargeElapsedSec = 0
  private poolCursor = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, _decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_StarterFistVfx'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.pools = pools

    const fallbackTex = assetBank.getFallbackTexture()
    for (let i = 0; i < BILLBOARD_POOL_SIZE; i += 1) {
      const additiveMat = createSubUvShaderMaterial(fallbackTex, THREE.AdditiveBlending)
      const normalMat = createSubUvShaderMaterial(fallbackTex, THREE.NormalBlending)
      const mesh = new THREE.Mesh(this.billboardGeo, additiveMat)
      mesh.visible = false
      mesh.renderOrder = 18
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.billboardPool.push({
        mesh,
        additiveMat,
        normalMat,
        mat: additiveMat,
        active: false,
        textureSlot: '',
        blendMode: 'additive',
        elapsedSec: 0,
        ttlSec: 0.2,
        baseWx: 0,
        baseWy: 0,
        baseWz: 0,
        baseScaleM: 0.5,
        aspectW: 1,
        endScaleMult: 1.15,
        baseOpacity: 0.85,
        rollRad: 0,
        spinRadPerSec: 0,
        cameraForwardBiasM: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        drag: 0,
        radialSpeedMps: 0,
        radialOffsetM: 0,
        subUvRows: 1,
        subUvCols: 1,
        fixedRow: -1,
        startFrame: 0,
        frameCount: 1,
      })
    }

    const orbTex = assetBank.getTexture('tex_dc_thunderball_w').texture
    this.handOrbMat = createSubUvShaderMaterial(orbTex)
    ;(this.handOrbMat.uniforms.uColor!.value as THREE.Color).setHex(0x3eb8ff).multiplyScalar(1.25)
    applySubUvUniforms(this.handOrbMat, 0, 4, 4, -1, 0, 16)
    this.handOrbMesh = new THREE.Mesh(this.handOrbGeo, this.handOrbMat)
    this.handOrbMesh.userData = { textureSlot: 'hand_orb', subUvRows: 4, subUvCols: 4 }
    this.handOrbMesh.visible = false
    this.handOrbMesh.renderOrder = 19
    this.handOrbMesh.raycast = NOOP_RAYCAST
    this.root.add(this.handOrbMesh)
  }

  public setHandPositionResolver(fn: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null): void {
    this.handPosResolver = fn
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId
    if (!presetId || !STARTER_FIST_PRESET_IDS.has(presetId)) return false

    this.heroWx = ctx.heroWx
    this.heroY = ctx.heroY
    this.heroWz = ctx.heroWz
    this.nightFactor = ctx.nightFactor
    this.onImpulseFn = ctx.onImpulse

    const chest = resolveTargetChestPoint(ctx.heroWx, ctx.heroWz, ctx.endWx, ctx.endWz)
    const meta = BASE_CLIP_BY_PRESET[presetId]
    if (!meta) {
      this.spawnTanPhach091Hit2(chest.wx, ctx.endY, chest.wz)
      return true
    }
    if (presetId.startsWith('colong_133_')) {
      this.scheduleChinhKich133(evt.rotationRad, meta.sideSign, meta.clip, meta.defaultSec, chest.wx, ctx.endY, chest.wz)
    } else if (presetId.startsWith('colong_134_')) {
      this.scheduleCauQuyen134(evt.rotationRad, meta.sideSign, meta.clip, meta.defaultSec, chest.wx, ctx.endY, chest.wz)
    } else {
      this.scheduleTanPhach091Cast(evt.rotationRad, meta.clip, meta.defaultSec, chest.wx, ctx.endY, chest.wz)
    }
    return true
  }

  public update(
    dtSec: number,
    heroWx: number,
    heroY: number,
    heroWz: number,
    camYawRad: number,
    playerActiveAnimClip?: string | null,
  ): void {
    if (this.disposed) return
    this.heroWx = heroWx
    this.heroY = heroY
    this.heroWz = heroWz

    this.stepHandChargeOrb(dtSec, camYawRad, playerActiveAnimClip)
    this.stepScheduledActions(dtSec, playerActiveAnimClip)
    this.stepBillboards(dtSec, camYawRad)
  }

  public getActiveCount(): number {
    let count = this.handOrbMesh.visible ? 1 : 0
    for (const slot of this.billboardPool) {
      if (slot.active) count += 1
    }
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.scheduled.length = 0
    for (const slot of this.billboardPool) {
      slot.active = false
      slot.mesh.visible = false
      slot.additiveMat.dispose()
      slot.normalMat.dispose()
    }
    this.billboardGeo.dispose()
    this.handOrbGeo.dispose()
    this.handOrbMat.dispose()
    this.root.parent?.remove(this.root)
  }

  private stepHandChargeOrb(dtSec: number, camYawRad: number, playerActiveAnimClip?: string | null): void {
    if (this.handChargeRemainingSec <= 0) {
      if (this.handOrbMesh.visible) this.handOrbMesh.visible = false
      return
    }
    if (playerActiveAnimClip && !playerActiveAnimClip.startsWith('attack_dc_tan_phach_3')) {
      this.cancelClipPhases('attack_dc_tan_phach_3')
      return
    }
    this.handChargeRemainingSec = Math.max(0, this.handChargeRemainingSec - dtSec)
    this.handChargeElapsedSec += dtSec
    const hasHand = this.handPosResolver?.(this.tmpLeft, this.tmpRight) ?? false
    if (!hasHand) {
      this.handOrbMesh.visible = false
      return
    }
    this.handOrbMat.uniforms.uMap!.value = this.assetBank.getTexture('tex_dc_thunderball_w').texture
    const frameProgress = ((this.handChargeElapsedSec * 24) % 16) / 16
    applySubUvUniforms(this.handOrbMat, frameProgress, 4, 4, -1, 0, 16)
    this.handOrbMesh.visible = true
    this.handOrbMesh.position.copy(this.tmpRight)
    const pulse = 0.85 + Math.sin(this.handChargeElapsedSec * 28) * 0.18
    this.handOrbMesh.scale.setScalar(pulse)
    this.handOrbMesh.rotation.set(0, camYawRad, this.handChargeElapsedSec * 9.5)
    this.handOrbMat.uniforms.uOpacity!.value = Math.min(0.92, this.handChargeRemainingSec * 4.5)
  }

  private stepScheduledActions(dtSec: number, playerActiveAnimClip?: string | null): void {
    for (let i = this.scheduled.length - 1; i >= 0; i -= 1) {
      const item = this.scheduled[i]!
      if (
        item.abortIfNotClip &&
        playerActiveAnimClip &&
        playerActiveAnimClip !== item.abortIfNotClip &&
        item.remainingSec > 0.08
      ) {
        this.scheduled.splice(i, 1)
        continue
      }
      item.remainingSec -= dtSec
      if (item.remainingSec <= 0) {
        this.scheduled.splice(i, 1)
        item.run(this)
      }
    }
  }

  private stepBillboards(dtSec: number, camYawRad: number): void {
    const camFwdX = Math.sin(camYawRad)
    const camFwdZ = Math.cos(camYawRad)
    const cosYaw = Math.cos(camYawRad)
    const sinYaw = Math.sin(camYawRad)

    for (const slot of this.billboardPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      if (slot.elapsedSec >= slot.ttlSec) {
        slot.active = false
        slot.mesh.visible = false
        continue
      }
      slot.mat.uniforms.uMap!.value = this.assetBank.getTexture(slot.textureSlot).texture
      const u = Math.min(1, slot.elapsedSec / slot.ttlSec)
      applySubUvUniforms(slot.mat, u, slot.subUvRows, slot.subUvCols, slot.fixedRow, slot.startFrame, slot.frameCount)

      const dragFactor = slot.drag > 0 ? Math.max(0, 1 - slot.drag * dtSec) : 1
      slot.vx *= dragFactor
      slot.vy = slot.vy * dragFactor + slot.gravity * dtSec
      slot.vz *= dragFactor
      slot.baseWx += slot.vx * dtSec
      slot.baseWy += slot.vy * dtSec
      slot.baseWz += slot.vz * dtSec

      if (slot.radialSpeedMps !== 0) {
        slot.radialSpeedMps *= dragFactor
        slot.radialOffsetM += slot.radialSpeedMps * dtSec
      }
      const curRoll = slot.rollRad + slot.elapsedSec * slot.spinRadPerSec
      const rx = Math.cos(curRoll) * slot.radialOffsetM
      const ry = Math.sin(curRoll) * slot.radialOffsetM
      slot.mesh.position.set(
        slot.baseWx + camFwdX * slot.cameraForwardBiasM + rx * cosYaw,
        slot.baseWy + ry,
        slot.baseWz + camFwdZ * slot.cameraForwardBiasM - rx * sinYaw,
      )

      const env = u < 0.08 ? 0.6 + 0.4 * (u / 0.08) : Math.pow(1 - (u - 0.08) / 0.92, 1.3)
      const sc = slot.baseScaleM * (0.78 + (slot.endScaleMult - 0.78) * u)
      slot.mesh.scale.set(sc * slot.aspectW, sc, 1)
      slot.mesh.rotation.set(0, camYawRad, curRoll)
      slot.mat.uniforms.uOpacity!.value = slot.baseOpacity * env
    }
  }

  private cancelClipPhases(clipPrefix: string): void {
    this.handChargeRemainingSec = 0
    this.handOrbMesh.visible = false
    for (let i = this.scheduled.length - 1; i >= 0; i -= 1) {
      if (this.scheduled[i]!.abortIfNotClip?.startsWith(clipPrefix)) {
        this.scheduled.splice(i, 1)
      }
    }
  }

  private spawnMany(specs: readonly StarterFistBillboardSpec[]): void {
    for (const s of specs) this.spawnBillboard(s)
  }

  private spawnBillboard(spec: StarterFistBillboardSpec): void {
    const slot = this.billboardPool.find((s) => !s.active) ?? this.billboardPool[this.poolCursor++ % this.billboardPool.length]!
    const rows = Math.max(1, spec.subUvRows ?? 1)
    const cols = Math.max(1, spec.subUvCols ?? 1)
    const fixedRow = spec.fixedRow ?? -1
    const startFrame = spec.startFrame ?? 0
    const frameCount = Math.max(1, spec.frameCount ?? rows * cols)
    const isAdditive = spec.blendMode === 'additive'
    const nextMat = isAdditive ? slot.additiveMat : slot.normalMat
    if (slot.mat !== nextMat) {
      slot.mat = nextMat
      slot.mesh.material = nextMat
    }

    slot.mat.uniforms.uMap!.value = this.assetBank.getTexture(spec.textureSlot).texture
    ;(slot.mat.uniforms.uColor!.value as THREE.Color).setHex(spec.colorHex).multiplyScalar(spec.hdrBoost)
    slot.mat.uniforms.uOpacity!.value = spec.opacity * 0.6
    slot.mat.uniforms.uAdditive!.value = isAdditive ? 1 : 0
    applySubUvUniforms(slot.mat, 0, rows, cols, fixedRow, startFrame, frameCount)

    slot.active = true
    slot.textureSlot = spec.textureSlot
    slot.blendMode = spec.blendMode
    slot.elapsedSec = 0
    slot.ttlSec = Math.max(0.08, spec.ttlSec)
    slot.baseWx = spec.wx
    slot.baseWy = spec.wy
    slot.baseWz = spec.wz
    slot.baseScaleM = spec.scaleM
    slot.aspectW = spec.aspectW ?? 1
    slot.endScaleMult = spec.endScaleMult
    slot.baseOpacity = spec.opacity
    slot.rollRad = spec.rollRad ?? 0
    slot.spinRadPerSec = spec.spinRadPerSec ?? 0
    slot.cameraForwardBiasM = spec.cameraForwardBiasM ?? 0
    slot.vx = spec.vx ?? 0
    slot.vy = spec.vy ?? 0
    slot.vz = spec.vz ?? 0
    slot.gravity = spec.gravity ?? 0
    slot.drag = spec.drag ?? 0
    slot.radialSpeedMps = spec.radialSpeedMps ?? 0
    slot.radialOffsetM = 0
    slot.subUvRows = rows
    slot.subUvCols = cols
    slot.fixedRow = fixedRow
    slot.startFrame = startFrame
    slot.frameCount = frameCount

    slot.mesh.position.set(spec.wx, spec.wy, spec.wz)
    slot.mesh.scale.set(spec.scaleM * 0.78 * slot.aspectW, spec.scaleM * 0.78, 1)
    slot.mesh.userData = {
      textureSlot: spec.textureSlot,
      blendMode: spec.blendMode,
      subUvRows: rows,
      subUvCols: cols,
      fixedRow,
    }
    slot.mesh.visible = true
  }

  private scheduleChinhKich133(
    rotRad: number,
    sideSign: number,
    clipName: string,
    impactSec: number,
    endWx: number,
    endY: number,
    endWz: number,
  ): void {
    this.scheduled.push({
      remainingSec: Math.max(0.05, impactSec - 0.017),
      abortIfNotClip: clipName,
      run: (c) => c.spawnMany(buildFootSmokeSpecs(c.heroWx, c.heroY, c.heroWz, rotRad, sideSign, 0.72, 0.45)),
    })
    this.scheduled.push({
      remainingSec: Math.max(0.05, impactSec - 0.008),
      abortIfNotClip: clipName,
      run: (c) => {
        const ix = endWx - Math.sin(rotRad) * (0.08 * sideSign)
        const iz = endWz + Math.cos(rotRad) * (0.08 * sideSign)
        c.spawnMany(buildChinhKich133PreSpecs(ix, endY, iz, rotRad, sideSign))
        c.pools.spawnImpactLight(ix, endY, iz, 0xffd2a0, 2.1, 1.15, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: impactSec + 0.008,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnMany(buildChinhKich133StarburstSpecs(endWx, endY, endWz, sideSign))
        c.onImpulseFn?.(12, 1.4)
      },
    })
  }

  private scheduleCauQuyen134(
    rotRad: number,
    sideSign: number,
    clipName: string,
    impactSec: number,
    endWx: number,
    endY: number,
    endWz: number,
  ): void {
    this.scheduled.push({
      remainingSec: 0.25,
      abortIfNotClip: clipName,
      run: (c) => c.spawnMany(buildFootSmokeSpecs(c.heroWx, c.heroY, c.heroWz, rotRad, sideSign, 0.62, 0.42)),
    })
    this.scheduled.push({
      remainingSec: 0.285,
      abortIfNotClip: clipName,
      run: (c) => {
        c.pools.spawnMeshFx({
          meshKind: 'slash_arc_wide',
          textureSlot: 'tex_dc_pale_hook_arc',
          blendMode: 'alpha',
          colorHex: 0xcfd9e0,
          hdrIntensity: 1.15,
          opacityScale: 0.52,
          wx: (c.heroWx + endWx) * 0.5,
          wy: c.heroY + 1.24,
          wz: (c.heroWz + endWz) * 0.5,
          rotationRad: rotRad,
          scaleM: 0.92,
          ttlSec: 0.24,
        })
      },
    })
    this.scheduled.push({
      remainingSec: Math.max(0.05, impactSec - 0.008),
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnMany(buildCauQuyen134PreSpecs(endWx, endY, endWz, rotRad))
        c.pools.spawnImpactLight(endWx, endY, endWz, 0xffe4b8, 2.2, 1.2, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: impactSec + 0.008,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnMany(buildCauQuyen134StarburstSpecs(endWx, endY, endWz, rotRad, sideSign))
        c.onImpulseFn?.(14, 1.6)
      },
    })
  }

  private scheduleTanPhach091Cast(
    rotRad: number,
    clipName: string,
    hit1Sec: number,
    endWx: number,
    endY: number,
    endWz: number,
  ): void {
    this.handChargeRemainingSec = Math.max(0.25, hit1Sec - 0.017)
    this.handChargeElapsedSec = 0
    this.spawnMany(buildTanPhach091WindupSpecs(this.heroWx, this.heroY, this.heroWz, Math.min(0.58, this.handChargeRemainingSec)))

    this.scheduled.push({
      remainingSec: 0.12,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnMany(buildFootSmokeSpecs(c.heroWx, c.heroY, c.heroWz, rotRad, 1, 0.92, 0.5))
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_vd_fluid_wave_lines',
          blendMode: 'additive',
          colorHex: 0x469cf3,
          hdrIntensity: 1.35,
          opacityScale: 0.48,
          wx: c.heroWx,
          wy: c.heroY + 0.06,
          wz: c.heroWz,
          rotationRad: 0,
          scaleM: 1.15,
          ttlSec: 0.46,
        })
      },
    })
    this.scheduled.push({
      remainingSec: Math.max(0.1, hit1Sec),
      abortIfNotClip: clipName,
      run: (c) => {
        c.handChargeRemainingSec = 0
        c.spawnMany(buildTanPhach091Hit1Specs(endWx, endY, endWz))
        c.pools.spawnImpactLight(endWx, endY, endWz, 0x76d6ff, 3.0, 1.5, c.nightFactor)
        c.onImpulseFn?.(20, 2.2)
      },
    })
    this.scheduled.push({
      remainingSec: hit1Sec + 0.1,
      abortIfNotClip: clipName,
      run: (c) => c.spawnMany(buildFootSmokeSpecs(c.heroWx, c.heroY, c.heroWz, rotRad, 1, 0.68, 0.45)),
    })
  }

  private spawnTanPhach091Hit2(endWx: number, endY: number, endWz: number): void {
    this.spawnMany(buildTanPhach091Hit2Specs(endWx, endY, endWz))
    this.pools.spawnImpactLight(endWx, endY, endWz, 0x7ad8ff, 3.6, 1.65, this.nightFactor)
    this.onImpulseFn?.(32, 4.0)
  }
}
