// Dedicated 1:1 native Co Long 3D VFX controller for Vo Mon Da Cau Quyen:
// - 133 Chinh Kich L/R: 00footsmoke (0.35s) + black_flak_w & hit_flashes_b_bu (0.367s) + hit_orange_w_02 (0.383s)
// - 134 Cau Quyen R/L: 00footsmoke & wind_daoguang_w_03_pale_02 (0.25s) + hit_flashes_b_w (0.367s) + hit_orange_w_02 (0.383s)
// - 091 Tan Phach Hoi Sinh: electric hand ball & absorb (0.00-0.66s) + Hit 1 thunderball/shield (0.667s) + Hit 2 burst (0.917s)

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined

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

export class Ws3dDaCauQuyenVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pools: Ws3dVfxPools
  private readonly decals: Ws3dVfxDecalManager
  private readonly handOrbGeo = new THREE.PlaneGeometry(0.62, 0.62)
  private readonly handOrbMat: THREE.MeshBasicMaterial
  private readonly handOrbMesh: THREE.Mesh
  private readonly tmpLeft = new THREE.Vector3()
  private readonly tmpRight = new THREE.Vector3()
  private readonly scheduled: ScheduledPhaseAction[] = []
  private handPosResolver: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null = null
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private onImpulseFn: ((hitstopMs: number, shakePx: number) => void) | null = null
  private heroWx = 0
  private heroY = 0
  private heroWz = 0
  private nightFactor = 0
  private handChargeRemainingSec = 0
  private handChargeElapsedSec = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_DaCauQuyenVfx'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.decals = decals
    this.pools = pools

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
    this.handOrbMesh.renderOrder = 17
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
    this.groundHeightFn = ctx.groundHeightFn
    this.onImpulseFn = ctx.onImpulse

    if (presetId === 'colong_133_chinh_kich_l' || presetId === 'colong_133_chinh_kich_r') {
      const clipName = presetId === 'colong_133_chinh_kich_l' ? 'attack_dc_chinh_kich_l' : 'attack_dc_chinh_kich_r'
      const sideSign = presetId === 'colong_133_chinh_kich_l' ? -1 : 1
      this.scheduleChinhKich133(evt.rotationRad, sideSign, clipName, ctx.endWx, ctx.endY, ctx.endWz, ctx.radiusM)
      return true
    }
    if (presetId === 'colong_134_cau_quyen_r' || presetId === 'colong_134_cau_quyen_l') {
      const clipName = presetId === 'colong_134_cau_quyen_r' ? 'attack_dc_cau_quyen_r' : 'attack_dc_cau_quyen_l'
      const sideSign = presetId === 'colong_134_cau_quyen_r' ? 1 : -1
      this.scheduleCauQuyen134(evt.rotationRad, sideSign, clipName, ctx.endWx, ctx.endY, ctx.endWz, ctx.radiusM)
      return true
    }
    if (presetId === 'colong_091_tan_phach_cast') {
      this.scheduleTanPhach091Cast(evt.rotationRad, ctx.endWx, ctx.endY, ctx.endWz, ctx.radiusM)
      return true
    }
    this.spawnTanPhach091Hit2(evt.rotationRad, ctx.endWx, ctx.endY, ctx.endWz, ctx.radiusM)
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

    if (this.handChargeRemainingSec > 0) {
      const cancelCharge =
        Boolean(playerActiveAnimClip) && playerActiveAnimClip !== 'attack_dc_tan_phach_3'
      if (cancelCharge) {
        this.cancelClipPhases('attack_dc_tan_phach_3')
      } else {
        this.handChargeRemainingSec = Math.max(0, this.handChargeRemainingSec - dtSec)
        this.handChargeElapsedSec += dtSec
        this.stepHandElectricOrb(camYawRad)
      }
    } else if (this.handOrbMesh.visible) {
      this.handOrbMesh.visible = false
    }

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

  public getActiveCount(): number {
    return (this.handOrbMesh.visible ? 1 : 0) + this.scheduled.length
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.scheduled.length = 0
    this.handOrbGeo.dispose()
    this.handOrbMat.dispose()
    this.root.parent?.remove(this.root)
  }

  private cancelClipPhases(clipName: string): void {
    this.handChargeRemainingSec = 0
    this.handOrbMesh.visible = false
    for (let i = this.scheduled.length - 1; i >= 0; i -= 1) {
      if (this.scheduled[i]!.abortIfNotClip === clipName) {
        this.scheduled.splice(i, 1)
      }
    }
  }

  private stepHandElectricOrb(camYawRad: number): void {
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
    const pulse = 0.72 + Math.sin(this.handChargeElapsedSec * 28) * 0.16
    this.handOrbMesh.scale.setScalar(pulse)
    this.handOrbMesh.rotation.set(0, camYawRad, this.handChargeElapsedSec * 9.5)
    this.handOrbMat.opacity = Math.min(0.9, this.handChargeRemainingSec * 4.5)
  }

  private spawnFootSmokePair(rotRad: number, sideSign: number, scale: number, ttlSec: number): void {
    const cosA = Math.cos(rotRad)
    const sinA = Math.sin(rotRad)
    const rightX = -sinA
    const rightZ = cosA
    // Offset front/rear puffs relative to hero step direction along Co Long XZ timeline track.
    const fX = this.heroWx + cosA * 0.55 + rightX * (0.24 * sideSign)
    const fZ = this.heroWz + sinA * 0.55 + rightZ * (0.24 * sideSign)
    const rX = this.heroWx + cosA * 0.15 - rightX * (0.28 * sideSign)
    const rZ = this.heroWz + sinA * 0.15 - rightZ * (0.28 * sideSign)
    for (const [wx, wz] of [[fX, fZ], [rX, rZ]] as const) {
      this.pools.spawnMeshFx({
        meshKind: 'shockwave_ring',
        textureSlot: 'tex_fx_fog_dust_8x8',
        colorHex: 0xd8cfc2,
        hdrIntensity: 1.05,
        opacityScale: 0.65,
        blendMode: 'alpha',
        wx,
        wy: this.groundHeightFn(wx, wz) + 0.08,
        wz,
        rotationRad: rotRad,
        scaleM: scale,
        ttlSec,
        rows: 8,
        cols: 8,
      })
    }
  }

  private scheduleChinhKich133(
    rotRad: number,
    sideSign: number,
    clipName: string,
    endWx: number,
    endY: number,
    endWz: number,
    radiusM: number,
  ): void {
    this.scheduled.push({
      remainingSec: 0.34,
      abortIfNotClip: clipName,
      run: (c) => c.spawnFootSmokePair(rotRad, sideSign, 0.58, 0.38),
    })
    this.scheduled.push({
      remainingSec: 0.367,
      abortIfNotClip: clipName,
      run: (c) => {
        const ix = endWx + Math.cos(rotRad) * 0.12 - Math.sin(rotRad) * (0.14 * sideSign)
        const iz = endWz + Math.sin(rotRad) * 0.12 + Math.cos(rotRad) * (0.14 * sideSign)
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_dc_flak_w',
          colorHex: 0x2e2926,
          hdrIntensity: 1.0,
          opacityScale: 0.88,
          blendMode: 'alpha',
          wx: ix,
          wy: endY + 1.18,
          wz: iz,
          rotationRad: rotRad,
          scaleM: Math.min(0.95, radiusM * 0.48),
          ttlSec: 0.38,
        })
        c.pools.spawnMeshFx({
          meshKind: 'thrust_cone',
          textureSlot: 'tex_dc_line_ray_w',
          colorHex: 0xc2e4ff,
          hdrIntensity: 1.55,
          opacityScale: 0.85,
          blendMode: 'additive',
          wx: ix,
          wy: endY + 1.12,
          wz: iz,
          rotationRad: rotRad,
          scaleM: Math.min(1.05, radiusM * 0.5),
          ttlSec: 0.26,
        })
        c.pools.spawnImpactLight(ix, endY, iz, 0xffd2a0, 2.2, 1.2, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: 0.383,
      abortIfNotClip: clipName,
      run: (c) => {
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_hit_flash_burst',
          colorHex: 0xff9d4a,
          hdrIntensity: 1.4,
          opacityScale: 0.78,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.15,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: Math.min(0.68, radiusM * 0.34),
          ttlSec: 0.18,
        })
      },
    })
  }

  private scheduleCauQuyen134(
    rotRad: number,
    sideSign: number,
    clipName: string,
    endWx: number,
    endY: number,
    endWz: number,
    radiusM: number,
  ): void {
    this.scheduled.push({
      remainingSec: 0.25,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnFootSmokePair(rotRad, sideSign, 0.5, 0.36)
        c.pools.spawnMeshFx({
          meshKind: 'slash_arc_crescent',
          textureSlot: 'tex_dc_pale_hook_arc',
          colorHex: 0xedf2f7,
          hdrIntensity: 1.35,
          opacityScale: 0.82,
          blendMode: 'alpha',
          wx: c.heroWx + Math.cos(rotRad) * 0.32,
          wy: c.heroY + 1.24,
          wz: c.heroWz + Math.sin(rotRad) * 0.32,
          rotationRad: rotRad + sideSign * 0.28,
          scaleM: Math.min(1.38, radiusM * 0.65),
          ttlSec: 0.44,
        })
      },
    })
    this.scheduled.push({
      remainingSec: 0.367,
      abortIfNotClip: clipName,
      run: (c) => {
        c.pools.spawnMeshFx({
          meshKind: 'thrust_cone',
          textureSlot: 'tex_dc_line_ray_w',
          colorHex: 0xffffff,
          hdrIntensity: 1.55,
          opacityScale: 0.85,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.15,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: Math.min(1.1, radiusM * 0.52),
          ttlSec: 0.26,
        })
        c.pools.spawnImpactLight(endWx, endY, endWz, 0xfff0d4, 2.4, 1.3, c.nightFactor)
      },
    })
    this.scheduled.push({
      remainingSec: 0.383,
      abortIfNotClip: clipName,
      run: (c) => {
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_fx_fog_dust_8x8',
          colorHex: 0xd5ccc0,
          hdrIntensity: 1.05,
          opacityScale: 0.62,
          blendMode: 'alpha',
          wx: endWx,
          wy: endY + 0.1,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: 0.82,
          ttlSec: 0.58,
          rows: 8,
          cols: 8,
        })
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_hit_flash_burst',
          colorHex: 0xffa654,
          hdrIntensity: 1.4,
          opacityScale: 0.78,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.15,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: Math.min(0.68, radiusM * 0.34),
          ttlSec: 0.18,
        })
        c.onImpulseFn?.(0, 1.2)
      },
    })
  }

  private scheduleTanPhach091Cast(
    rotRad: number,
    endWx: number,
    endY: number,
    endWz: number,
    radiusM: number,
  ): void {
    const clipName = 'attack_dc_tan_phach_3'
    this.handChargeRemainingSec = 0.66
    this.handChargeElapsedSec = 0
    // Phase 0: 0.00-0.44s Co Long azure-violet qi absorption & foot dust around coiled stance.
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_dc_electric_absorb',
      colorHex: 0x70c8ff,
      hdrIntensity: 1.65,
      opacityScale: 0.82,
      blendMode: 'additive',
      wx: this.heroWx,
      wy: this.heroY + 0.14,
      wz: this.heroWz,
      rotationRad: rotRad,
      scaleM: 1.05,
      ttlSec: 0.44,
    })
    this.scheduled.push({
      remainingSec: 0.18,
      abortIfNotClip: clipName,
      run: (c) => {
        c.spawnFootSmokePair(rotRad, 1, 0.68, 0.46)
        c.pools.spawnMeshFx({
          meshKind: 'slash_arc_crescent',
          textureSlot: 'tex_dc_electric_absorb',
          colorHex: 0x8fa8ff,
          hdrIntensity: 1.65,
          opacityScale: 0.85,
          blendMode: 'additive',
          wx: c.heroWx,
          wy: c.heroY + 1.12,
          wz: c.heroWz,
          rotationRad: rotRad + 0.35,
          scaleM: 0.92,
          ttlSec: 0.38,
        })
      },
    })
    // Phase 1: t=0.667s Hit 1 (shieldcollision_w + electric_thunderball_bu_s_02 + 00footsmoke).
    this.scheduled.push({
      remainingSec: 0.667,
      abortIfNotClip: clipName,
      run: (c) => {
        c.handChargeRemainingSec = 0
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_dc_shield_ring_w',
          colorHex: 0xbce6ff,
          hdrIntensity: 1.45,
          opacityScale: 0.88,
          blendMode: 'alpha',
          wx: endWx,
          wy: endY + 0.95,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: Math.min(1.45, radiusM * 0.65),
          ttlSec: 0.3,
        })
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_dc_thunderball_w',
          colorHex: 0x62ccff,
          hdrIntensity: 1.75,
          opacityScale: 0.9,
          blendMode: 'additive',
          wx: endWx,
          wy: endY + 1.15,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: Math.min(1.25, radiusM * 0.56),
          ttlSec: 0.32,
        })
        c.pools.spawnMeshFx({
          meshKind: 'shockwave_ring',
          textureSlot: 'tex_fx_fog_dust_8x8',
          colorHex: 0xcfc7ba,
          hdrIntensity: 1.05,
          opacityScale: 0.66,
          blendMode: 'alpha',
          wx: endWx,
          wy: endY + 0.12,
          wz: endWz,
          rotationRad: rotRad,
          scaleM: 1.05,
          ttlSec: 0.45,
          rows: 8,
          cols: 8,
        })
        c.pools.spawnImpactLight(endWx, endY, endWz, 0x76d6ff, 3.6, 1.65, c.nightFactor)
        c.onImpulseFn?.(20, 2.2)
      },
    })
  }

  private spawnTanPhach091Hit2(
    rotRad: number,
    endWx: number,
    endY: number,
    endWz: number,
    radiusM: number,
  ): void {
    // Phase 2: t=0.917s Hit 2 heavy burst (smoke_slice + magicsoftexplosionfire_bu + shieldcollision_w).
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_dc_shield_ring_w',
      colorHex: 0xa6e0ff,
      hdrIntensity: 1.55,
      opacityScale: 0.9,
      blendMode: 'alpha',
      wx: endWx,
      wy: endY + 0.22,
      wz: endWz,
      rotationRad: rotRad,
      scaleM: Math.max(1.25, radiusM * 0.85),
      ttlSec: 0.36,
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_dc_thunderball_w',
      colorHex: 0x5cc4ff,
      hdrIntensity: 1.85,
      opacityScale: 0.92,
      blendMode: 'additive',
      wx: endWx,
      wy: endY + 1.15,
      wz: endWz,
      rotationRad: rotRad + 0.4,
      scaleM: Math.max(1.15, radiusM * 0.78),
      ttlSec: 0.38,
    })
    this.pools.spawnMeshFx({
      meshKind: 'slash_arc_wide',
      textureSlot: 'tex_dc_electric_absorb',
      colorHex: 0x90a8ff,
      hdrIntensity: 1.75,
      opacityScale: 0.88,
      blendMode: 'additive',
      wx: endWx,
      wy: endY + 1.12,
      wz: endWz,
      rotationRad: rotRad,
      scaleM: Math.max(1.2, radiusM * 0.72),
      ttlSec: 0.34,
    })
    this.decals.spawnBurstDecal({
      wx: endWx,
      wz: endWz,
      radiusM: Math.max(1.1, radiusM * 0.72),
      textureSlot: 'tex_dc_flak_w',
      colorHex: 0x3b3532,
      hdrIntensity: 1.0,
      blendMode: 'alpha',
      ttlSec: 0.65,
      opacity: 0.78,
      rotationRad: rotRad,
      groundHeightFn: this.groundHeightFn,
    })
    this.pools.spawnImpactLight(endWx, endY, endWz, 0x7ad8ff, 4.5, 1.85, this.nightFactor)
    this.onImpulseFn?.(32, 4.0)
  }
}
