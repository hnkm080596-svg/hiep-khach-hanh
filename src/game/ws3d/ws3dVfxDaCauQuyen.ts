// Clean 1:1 Co Long impact billboard VFX controller for Vo Mon Da Cau Quyen:
// Zero procedural floor rings, slash crescents, thrust cones, or ground decals.
// Spawns only compact camera-facing billboards matching original Co Long clips:
// - 133 Chinh Kich L/R: compact chest-level punch flash + radial streak + dark flak at t = 0.367-0.383s
// - 134 Cau Quyen R/L: compact chest-level golden-orange punch flash at t = 0.375-0.383s (zero windup arc)
// - 091 Tan Phach Hoi Sinh: subtle hand orb & absorb (0.00-0.65s) + Hit 1 (0.667s) & Hit 2 (0.917s) thunder bursts

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined
const BILLBOARD_POOL_SIZE = 16

function resolveTargetChestPoint(
  heroWx: number,
  heroWz: number,
  endWx: number,
  endWz: number,
): { readonly wx: number; readonly wz: number } {
  const dx = heroWx - endWx
  const dz = heroWz - endWz
  const dist = Math.hypot(dx, dz)
  if (dist <= 0.6) {
    return { wx: endWx, wz: endWz }
  }
  const shift = 0.28 / dist
  return { wx: endWx + dx * shift, wz: endWz + dz * shift }
}

const DA_CAU_PRESET_IDS = new Set([
  'colong_133_chinh_kich_l',
  'colong_133_chinh_kich_r',
  'colong_134_cau_quyen_r',
  'colong_134_cau_quyen_l',
  'colong_091_tan_phach_cast',
  'colong_091_tan_phach_hit2',
])

interface ScheduledPhaseAction {
  remainingSec: number
  readonly abortIfNotClip: string | null
  readonly run: (ctrl: Ws3dDaCauQuyenVfxController) => void
}

interface BillboardSpawnSpec {
  readonly textureSlot: string
  readonly colorHex: number
  readonly blendMode: 'additive' | 'alpha'
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly scaleM: number
  readonly endScaleMult: number
  readonly opacity: number
  readonly ttlSec: number
  readonly rollRad?: number
  readonly spinRadPerSec?: number
}

interface DaCauBillboardSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.MeshBasicMaterial
  active: boolean
  textureSlot: string
  blendMode: 'additive' | 'alpha'
  elapsedSec: number
  ttlSec: number
  baseScaleM: number
  endScaleMult: number
  baseOpacity: number
  rollRad: number
  spinRadPerSec: number
}

const BASE_CLIP_BY_PRESET: Readonly<Record<string, { readonly clip: string; readonly sideSign: number; readonly defaultSec: number }>> = {
  colong_133_chinh_kich_l: { clip: 'attack_dc_chinh_kich_l', sideSign: -1, defaultSec: 0.367 },
  colong_133_chinh_kich_r: { clip: 'attack_dc_chinh_kich_r', sideSign: 1, defaultSec: 0.367 },
  colong_134_cau_quyen_r: { clip: 'attack_dc_cau_quyen_r', sideSign: 1, defaultSec: 0.375 },
  colong_134_cau_quyen_l: { clip: 'attack_dc_cau_quyen_l', sideSign: -1, defaultSec: 0.375 },
  colong_091_tan_phach_cast: { clip: 'attack_dc_tan_phach_3', sideSign: 1, defaultSec: 0.667 },
}

export class Ws3dDaCauQuyenVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pools: Ws3dVfxPools
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly billboardPool: DaCauBillboardSlot[] = []
  private readonly handOrbGeo = new THREE.PlaneGeometry(0.36, 0.36)
  private readonly handOrbMat: THREE.MeshBasicMaterial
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
    this.root.name = 'WS3D_DaCauQuyenVfx'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.pools = pools

    const fallbackTex = assetBank.getFallbackTexture()
    for (let i = 0; i < BILLBOARD_POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        map: fallbackTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.billboardGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 18
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.billboardPool.push({
        mesh,
        mat,
        active: false,
        textureSlot: '',
        blendMode: 'additive',
        elapsedSec: 0,
        ttlSec: 0.2,
        baseScaleM: 0.5,
        endScaleMult: 1.15,
        baseOpacity: 0.85,
        rollRad: 0,
        spinRadPerSec: 0,
      })
    }

    const orbTex = assetBank.getTexture('tex_dc_thunderball_w').texture
    this.handOrbMat = new THREE.MeshBasicMaterial({
      map: orbTex,
      color: 0x76d6ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
    this.handOrbMesh = new THREE.Mesh(this.handOrbGeo, this.handOrbMat)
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
    if (!presetId || !DA_CAU_PRESET_IDS.has(presetId)) return false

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
      this.scheduleCauQuyen134(evt.rotationRad, meta.clip, meta.defaultSec, chest.wx, ctx.endY, chest.wz)
    } else {
      this.scheduleTanPhach091Cast(meta.clip, meta.defaultSec, chest.wx, ctx.endY, chest.wz)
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
      slot.mat.dispose()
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
    const liveTex = this.assetBank.getTexture('tex_dc_thunderball_w').texture
    if (this.handOrbMat.map !== liveTex) {
      this.handOrbMat.map = liveTex
      this.handOrbMat.needsUpdate = true
    }
    this.handOrbMesh.visible = true
    this.handOrbMesh.position.copy(this.tmpRight)
    const pulse = 0.78 + Math.sin(this.handChargeElapsedSec * 28) * 0.16
    this.handOrbMesh.scale.setScalar(pulse)
    this.handOrbMesh.rotation.set(0, camYawRad, this.handChargeElapsedSec * 9.5)
    this.handOrbMat.opacity = Math.min(0.86, this.handChargeRemainingSec * 4.2)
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
    for (const slot of this.billboardPool) {
      if (!slot.active) continue
      slot.elapsedSec += dtSec
      if (slot.elapsedSec >= slot.ttlSec) {
        slot.active = false
        slot.mesh.visible = false
        continue
      }
      const u = Math.min(1, slot.elapsedSec / slot.ttlSec)
      const env = u < 0.18 ? u / 0.18 : Math.pow(1 - (u - 0.18) / 0.82, 1.35)
      const sc = slot.baseScaleM * (0.72 + (slot.endScaleMult - 0.72) * u)
      slot.mesh.scale.setScalar(sc)
      slot.mesh.rotation.set(0, camYawRad, slot.rollRad + slot.elapsedSec * slot.spinRadPerSec)
      slot.mat.opacity = slot.baseOpacity * env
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

  private spawnBillboard(spec: BillboardSpawnSpec): void {
    const slot = this.billboardPool.find((s) => !s.active) ?? this.billboardPool[this.poolCursor++ % this.billboardPool.length]!
    const tex = this.assetBank.getTexture(spec.textureSlot).texture
    const nextBlend = spec.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending
    slot.mat.map = tex
    slot.mat.color.setHex(spec.colorHex)
    if (slot.mat.blending !== nextBlend) {
      slot.mat.blending = nextBlend
    }
    slot.mat.opacity = 0
    slot.mat.needsUpdate = true

    slot.active = true
    slot.textureSlot = spec.textureSlot
    slot.blendMode = spec.blendMode
    slot.elapsedSec = 0
    slot.ttlSec = Math.max(0.08, spec.ttlSec)
    slot.baseScaleM = spec.scaleM
    slot.endScaleMult = spec.endScaleMult
    slot.baseOpacity = spec.opacity
    slot.rollRad = spec.rollRad ?? 0
    slot.spinRadPerSec = spec.spinRadPerSec ?? 0
    slot.mesh.position.set(spec.wx, spec.wy, spec.wz)
    slot.mesh.scale.setScalar(spec.scaleM * 0.72)
    slot.mesh.userData = { textureSlot: spec.textureSlot, blendMode: spec.blendMode }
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
    const preSec = Math.max(0.05, impactSec - 0.008)
    this.scheduled.push({
      remainingSec: preSec,
      abortIfNotClip: clipName,
      run: (c) => {
        const ix = endWx - Math.sin(rotRad) * (0.08 * sideSign)
        const iz = endWz + Math.cos(rotRad) * (0.08 * sideSign)
        c.spawnBillboard({
          textureSlot: 'tex_dc_flak_w',
          colorHex: 0x3b3530,
          blendMode: 'alpha',
          wx: ix,
          wy: endY + 1.18,
          wz: iz,
          scaleM: 0.48,
          endScaleMult: 1.28,
          opacity: 0.85,
          ttlSec: 0.24,
          rollRad: sideSign * 0.35,
        })
        c.spawnBillboard({
          textureSlot: 'tex_dc_line_ray_w',
          colorHex: 0xd4ecff,
          blendMode: 'additive',
          wx: ix,
          wy: endY + 1.18,
          wz: iz,
          scaleM: 0.5,
          endScaleMult: 1.18,
          opacity: 0.82,
          ttlSec: 0.18,
          rollRad: sideSign * 0.2,
        })
        c.pools.spawnImpactLight(ix, endY, iz, 0xffd2a0, 1.8, 1.0, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: impactSec + 0.016,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnBillboard({
          textureSlot: 'tex_hit_flash_burst',
          colorHex: 0xffa654,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.18,
          wz: endWz,
          scaleM: 0.56,
          endScaleMult: 1.15,
          opacity: 0.84,
          ttlSec: 0.16,
        })
      },
    })
  }

  private scheduleCauQuyen134(
    rotRad: number,
    clipName: string,
    impactSec: number,
    endWx: number,
    endY: number,
    endWz: number,
  ): void {
    // Pure impact punch flash only: zero windup crescent arcs or floor rings.
    this.scheduled.push({
      remainingSec: Math.max(0.05, impactSec),
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnBillboard({
          textureSlot: 'tex_dc_line_ray_w',
          colorHex: 0xffe6ba,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.18,
          wz: endWz,
          scaleM: 0.48,
          endScaleMult: 1.15,
          opacity: 0.78,
          ttlSec: 0.17,
          rollRad: rotRad * 0.25,
        })
        c.pools.spawnImpactLight(endWx, endY, endWz, 0xffe4b8, 1.9, 1.05, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: impactSec + 0.008,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnBillboard({
          textureSlot: 'tex_hit_flash_burst',
          colorHex: 0xffa852,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.18,
          wz: endWz,
          scaleM: 0.56,
          endScaleMult: 1.15,
          opacity: 0.85,
          ttlSec: 0.17,
        })
        c.onImpulseFn?.(0, 1.2)
      },
    })
  }

  private scheduleTanPhach091Cast(clipName: string, hit1Sec: number, endWx: number, endY: number, endWz: number): void {
    this.handChargeRemainingSec = Math.max(0.25, hit1Sec - 0.017)
    this.handChargeElapsedSec = 0
    this.spawnBillboard({
      textureSlot: 'tex_dc_electric_absorb',
      colorHex: 0x76ccff,
      blendMode: 'additive',
      wx: this.heroWx,
      wy: this.heroY + 1.06,
      wz: this.heroWz,
      scaleM: 0.48,
      endScaleMult: 1.08,
      opacity: 0.72,
      ttlSec: Math.min(0.42, this.handChargeRemainingSec),
      spinRadPerSec: 4.5,
    })
    this.scheduled.push({
      remainingSec: Math.max(0.1, hit1Sec),
      abortIfNotClip: clipName,
      run: (c) => {
        c.handChargeRemainingSec = 0
        c.spawnBillboard({
          textureSlot: 'tex_dc_thunderball_w',
          colorHex: 0x62ccff,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.18,
          wz: endWz,
          scaleM: 0.68,
          endScaleMult: 1.22,
          opacity: 0.88,
          ttlSec: 0.22,
          spinRadPerSec: 6.0,
        })
        c.spawnBillboard({
          textureSlot: 'tex_hit_flash_burst',
          colorHex: 0xb8e6ff,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.18,
          wz: endWz,
          scaleM: 0.54,
          endScaleMult: 1.15,
          opacity: 0.82,
          ttlSec: 0.2,
        })
        c.pools.spawnImpactLight(endWx, endY, endWz, 0x76d6ff, 2.8, 1.35, c.nightFactor)
        c.onImpulseFn?.(20, 2.2)
      },
    })
  }

  private spawnTanPhach091Hit2(endWx: number, endY: number, endWz: number): void {
    this.spawnBillboard({
      textureSlot: 'tex_dc_thunderball_w',
      colorHex: 0x5cc4ff,
      blendMode: 'additive',
      wx: endWx,
      wy: endY + 1.18,
      wz: endWz,
      scaleM: 0.8,
      endScaleMult: 1.24,
      opacity: 0.9,
      ttlSec: 0.24,
      spinRadPerSec: -7.5,
    })
    this.spawnBillboard({
      textureSlot: 'tex_hit_flash_burst',
      colorHex: 0xaee2ff,
      blendMode: 'additive',
      wx: endWx,
      wy: endY + 1.18,
      wz: endWz,
      scaleM: 0.64,
      endScaleMult: 1.18,
      opacity: 0.85,
      ttlSec: 0.22,
    })
    this.pools.spawnImpactLight(endWx, endY, endWz, 0x7ad8ff, 3.2, 1.5, this.nightFactor)
    this.onImpulseFn?.(32, 4.0)
  }
}
