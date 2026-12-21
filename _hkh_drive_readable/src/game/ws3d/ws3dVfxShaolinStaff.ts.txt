// Zero-GC 1:1 Co Long VFX player for Shaolin Vi Da Phuc Ma Con (spear_staff, #669/#670).
// Renders authentic 006/009/005+010/011 meshes, textures, NormalBlending ink-silver rings, and mobile 3.0s spin tracking.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { computeSubUvOffset, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import {
  buildTargetHitImpactLayers,
  VIDA_CO_LONG_VFX_FRAG,
  VIDA_CO_LONG_VFX_VERT,
  VIDA_STAFF_PRESET_IMPULSES,
  VIDA_STAFF_PRESET_LAYERS,
  type VidaVfxLayerSpec,
} from './ws3dVfxShaolinStaffRecipes'

export { SHAOLIN_LAC_TINH_LAND_DELAY_SEC, SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC } from './ws3dVfxShaolinStaffRecipes'

const LAYER_POOL_SIZE = 80
const NOOP_RAYCAST = (): void => undefined
const DEG2RAD = Math.PI / 180
const UP_AXIS = new THREE.Vector3(0, 1, 0)
const TMP_TILT_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const TMP_TILT_QUAT = new THREE.Quaternion()
const TMP_SPIN_QUAT = new THREE.Quaternion()

interface PooledVidaSlot {
  readonly mesh: THREE.Mesh
  readonly normalMaterial: THREE.ShaderMaterial
  readonly additiveMaterial: THREE.ShaderMaterial
  material: THREE.ShaderMaterial
  active: boolean
  isSpinLoop: boolean
  spec: VidaVfxLayerSpec | null
  delayRemainingSec: number
  elapsedSec: number
  durationSec: number
  originX: number
  originY: number
  originZ: number
  baseYawRad: number
  orbitIndex: number
  orbitTotal: number
  orbitRadiusM: number
  blendMode: 'alpha' | 'additive'
}

interface PendingImpulseTimer {
  active: boolean
  remainingSec: number
  wx: number
  wy: number
  wz: number
  hitstopMs: number
  shakePx: number
  lightHex: number
  lightRadiusM: number
  lightIntensity: number
  nightFactor: number
  followHero: boolean
}

function createVidaShaderMaterial(
  fallbackTex: THREE.Texture,
  blending: THREE.Blending = THREE.NormalBlending,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uNoiseMap: { value: fallbackTex },
      uNoiseMode: { value: 0 },
      uUvTile: { value: new THREE.Vector2(1, 1) },
      uNoiseTile: { value: new THREE.Vector2(1, 1) },
      uUvScroll: { value: new THREE.Vector2(0, 0) },
      uSubUvRepeat: { value: new THREE.Vector2(1, 1) },
      uSubUvOffset: { value: new THREE.Vector2(0, 0) },
      uColor: { value: new THREE.Color(0xffffff) },
      uAlpha: { value: 0 },
      uDissolve: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: VIDA_CO_LONG_VFX_VERT,
    fragmentShader: VIDA_CO_LONG_VFX_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending,
    toneMapped: false,
  })
}

export class Ws3dShaolinStaffVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pools: Ws3dVfxPools
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly slotPool: PooledVidaSlot[] = []
  private readonly pendingImpulses: PendingImpulseTimer[] = []
  private slotCursor = 0
  private spinLoopActive = false
  private spinLoopElapsedSec = 0
  private impulseCallback: ((hitstopMs: number, shakePx: number) => void) | null = null
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ShaolinStaffVfx'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.pools = pools

    const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < LAYER_POOL_SIZE; i += 1) {
      const normalMaterial = createVidaShaderMaterial(fallback, THREE.NormalBlending)
      const additiveMaterial = createVidaShaderMaterial(fallback, THREE.AdditiveBlending)
      const mesh = new THREE.Mesh(this.billboardGeo, normalMaterial)
      mesh.visible = false
      mesh.renderOrder = 15
      mesh.raycast = NOOP_RAYCAST
      this.slotPool.push({
        mesh, normalMaterial, additiveMaterial, material: normalMaterial, active: false, isSpinLoop: false, spec: null, delayRemainingSec: 0,
        elapsedSec: 0, durationSec: 0.3, originX: 0, originY: 0, originZ: 0, baseYawRad: 0,
        orbitIndex: 0, orbitTotal: 1, orbitRadiusM: 0, blendMode: 'alpha',
      })
      this.root.add(mesh)
    }
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId
    if (!presetId) return false
    const layers = VIDA_STAFF_PRESET_LAYERS[presetId]
    if (!layers) return false
    this.impulseCallback = ctx.onImpulse

    const isSpinLoop = presetId === 'vd_dat_ma_spin_loop'
    if (isSpinLoop) {
      // Avoid stacking duplicate 3.0s loops when core refreshes spin pulses during the same channel.
      if (this.spinLoopActive && this.spinLoopElapsedSec < 2.65) return true
      this.spinLoopActive = true
      this.spinLoopElapsedSec = 0
    } else if (presetId === 'vd_dat_ma_finisher' || presetId === 'vd_lac_tinh_qi_land') {
      this.cancelSpinLoop()
    }

    const baseYawRad = -evt.rotationRad + Math.PI * 0.5
    for (const spec of layers) {
      const count = spec.kind === 'orbit_billboards' ? Math.max(1, spec.orbitCount ?? 4) : 1
      for (let i = 0; i < count; i += 1) {
        this.spawnLayerSlot(spec, ctx, baseYawRad, isSpinLoop, i, count)
      }
    }

    this.schedulePresetImpulse(presetId, ctx)
    return true
  }

  public spawnTargetHitImpact(wx: number, wy: number, wz: number, colorHex: number, isCrit: boolean): void {
    if (this.disposed) return
    const ctx: ShaolinVfxDispatchContext = {
      endWx: wx, endY: wy, endWz: wz, heroWx: wx, heroY: wy, heroWz: wz,
      radiusM: 1, ttlSec: 0.28, nightFactor: 0, groundHeightFn: () => wy, onImpulse: NOOP_RAYCAST,
    }
    for (const spec of buildTargetHitImpactLayers(colorHex, isCrit)) {
      this.spawnLayerSlot(spec, ctx, 0, false, 0, 1)
    }
  }

  private schedulePresetImpulse(presetId: string, ctx: ShaolinVfxDispatchContext): void {
    const imp = VIDA_STAFF_PRESET_IMPULSES[presetId]
    if (!imp) return
    const followHero = presetId === 'vd_hoanh_tao_cyclone' || presetId === 'vd_dat_ma_finisher'
    if (imp.delaySec <= 1e-6) {
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, imp.lightHex, imp.lightRadiusM, imp.lightIntensity, ctx.nightFactor)
      if (imp.hitstopMs > 0 || imp.shakePx > 0) ctx.onImpulse(imp.hitstopMs, imp.shakePx)
      return
    }
    this.pendingImpulses.push({
      active: true, remainingSec: imp.delaySec,
      wx: followHero ? ctx.heroWx : ctx.endWx, wy: followHero ? ctx.heroY : ctx.endY, wz: followHero ? ctx.heroWz : ctx.endWz,
      hitstopMs: imp.hitstopMs, shakePx: imp.shakePx, lightHex: imp.lightHex, lightRadiusM: imp.lightRadiusM,
      lightIntensity: imp.lightIntensity, nightFactor: ctx.nightFactor, followHero,
    })
  }

  private allocateSlot(preferNonSpin: boolean): PooledVidaSlot {
    for (const s of this.slotPool) if (!s.active) return s
    if (preferNonSpin) {
      for (const s of this.slotPool) if (!s.isSpinLoop) return s
    }
    return this.slotPool[this.slotCursor++ % this.slotPool.length]!
  }

  private resolveLayerGeometry(meshId: string | null): THREE.BufferGeometry {
    if (!meshId) return this.billboardGeo
    if (meshId === 'slash_arc_wide') return this.assetBank.getMeshGeometry(meshId as Ws3dVfxMeshKind)
    return this.assetBank.getCustomMeshGeometry(meshId)
  }

  private spawnLayerSlot(
    spec: VidaVfxLayerSpec,
    ctx: ShaolinVfxDispatchContext,
    baseYawRad: number,
    isSpinLoop: boolean,
    orbitIndex: number,
    orbitTotal: number,
  ): void {
    const slot = this.allocateSlot(!isSpinLoop)
    slot.active = true
    slot.isSpinLoop = isSpinLoop
    slot.spec = spec
    slot.delayRemainingSec = spec.delaySec
    slot.elapsedSec = 0
    slot.durationSec = Math.max(0.08, spec.durationSec)
    const useHeroOrigin = spec.anchor === 'hero' || spec.anchor === 'takeoff'
    slot.originX = useHeroOrigin ? ctx.heroWx : ctx.endWx
    slot.originY = useHeroOrigin ? ctx.heroY : ctx.endY
    slot.originZ = useHeroOrigin ? ctx.heroWz : ctx.endWz
    slot.baseYawRad = baseYawRad + (spec.startYawRad ?? 0)
    slot.orbitIndex = orbitIndex
    slot.orbitTotal = orbitTotal
    slot.orbitRadiusM = spec.orbitRadiusM ?? 0
    slot.blendMode = spec.blendMode

    slot.mesh.geometry = this.resolveLayerGeometry(spec.meshId)
    slot.mesh.renderOrder = spec.blendMode === 'alpha' ? 14 : 16
    slot.mesh.visible = false

    const nextMaterial = spec.blendMode === 'additive' ? slot.additiveMaterial : slot.normalMaterial
    if (slot.material !== nextMaterial) {
      slot.material = nextMaterial
      slot.mesh.material = nextMaterial
    }
    const u = slot.material.uniforms
    ;(u.uUvTile!.value as THREE.Vector2).set(spec.uvTile?.[0] ?? 1, spec.uvTile?.[1] ?? 1)
    ;(u.uNoiseTile!.value as THREE.Vector2).set(spec.noiseTile?.[0] ?? 1, spec.noiseTile?.[1] ?? 1)
    ;(u.uUvScroll!.value as THREE.Vector2).set(spec.uvScroll?.[0] ?? 0, spec.uvScroll?.[1] ?? 0)
    ;(u.uColor!.value as THREE.Color).setHex(spec.colorHex).multiplyScalar(spec.hdr)
    u.uNoiseMode!.value = !spec.noiseTextureId ? 0 : (spec.noiseTextureId === 'tex_vd_ink_dissolve_noise' ? 1 : 2)
    u.uAlpha!.value = 0
    u.uDissolve!.value = 0
    u.uTime!.value = 0
  }

  public cancelSpinLoop(): void {
    this.spinLoopActive = false
    this.spinLoopElapsedSec = 0
    for (const slot of this.slotPool) {
      if (!slot.isSpinLoop) continue
      slot.active = false
      slot.isSpinLoop = false
      slot.mesh.visible = false
    }
  }

  public syncHeroActiveClip(activeClip: string | null | undefined): void {
    if (activeClip === undefined || !this.spinLoopActive || this.spinLoopElapsedSec < 0.15) return
    if (activeClip !== 'skill_vd_dat_ma_spin_stand_loop' && activeClip !== 'skill_vd_dat_ma_spin_move_loop') {
      this.cancelSpinLoop()
    }
  }

  public update(dt: number, heroWx: number, heroY: number, heroWz: number, camYawRad = 0): void {
    if (this.disposed) return
    if (this.spinLoopActive) {
      this.spinLoopElapsedSec += dt
      if (this.spinLoopElapsedSec >= 3.05) this.spinLoopActive = false
    }
    this.stepImpulses(dt, heroWx, heroY, heroWz)
    for (const slot of this.slotPool) {
      if (!slot.active || !slot.spec) continue
      this.stepLayerSlot(slot, dt, heroWx, heroY, heroWz, camYawRad)
    }
  }

  private stepImpulses(dt: number, heroWx: number, heroY: number, heroWz: number): void {
    for (let i = this.pendingImpulses.length - 1; i >= 0; i -= 1) {
      const item = this.pendingImpulses[i]!
      item.remainingSec -= dt
      if (item.remainingSec > 1e-6) continue
      this.pendingImpulses.splice(i, 1)
      const nearHero = item.followHero || Math.hypot(heroWx - item.wx, heroWz - item.wz) <= 1.6
      const lx = nearHero ? heroWx : item.wx
      const ly = nearHero ? heroY : item.wy
      const lz = nearHero ? heroWz : item.wz
      this.pools.spawnImpactLight(lx, ly, lz, item.lightHex, item.lightRadiusM, item.lightIntensity, item.nightFactor)
      if (item.hitstopMs > 0 || item.shakePx > 0) this.impulseCallback?.(item.hitstopMs, item.shakePx)
    }
  }

  private applyLayerSlotTransform(
    slot: PooledVidaSlot,
    spec: VidaVfxLayerSpec,
    ax: number,
    ay: number,
    az: number,
    t: number,
    camYawRad: number,
  ): void {
    const s0 = spec.scaleStart; const s1 = spec.scaleEnd
    slot.mesh.scale.set(s0[0] + (s1[0] - s0[0]) * t, s0[1] + (s1[1] - s0[1]) * t, s0[2] + (s1[2] - s0[2]) * t)
    if (spec.kind === 'orbit_billboards') {
      const ang = (slot.orbitIndex / slot.orbitTotal) * Math.PI * 2 + slot.elapsedSec * spec.rotSpeedRad
      const rad = slot.orbitRadiusM * (0.65 + 0.55 * t)
      slot.mesh.position.set(ax + Math.cos(ang) * rad, ay + spec.yOffset + Math.sin(ang * 2) * 0.12, az + Math.sin(ang) * rad)
      slot.mesh.rotation.set(0, camYawRad, slot.elapsedSec * 0.6)
      return
    }
    if (spec.kind === 'billboard') {
      slot.mesh.position.set(ax, ay + spec.yOffset, az)
      slot.mesh.rotation.set(0, camYawRad, slot.elapsedSec * spec.rotSpeedRad)
      return
    }
    const nextGeo = this.resolveLayerGeometry(spec.meshId)
    if (slot.mesh.geometry !== nextGeo) slot.mesh.geometry = nextGeo
    slot.mesh.position.set(ax, ay + spec.yOffset, az)
    const tilt = spec.tiltDeg
    if (tilt && (Math.abs(tilt[0]) > 0.1 || Math.abs(tilt[2]) > 0.1)) {
      TMP_TILT_EULER.set(tilt[0] * DEG2RAD, slot.baseYawRad + tilt[1] * DEG2RAD, tilt[2] * DEG2RAD, 'YXZ')
      TMP_TILT_QUAT.setFromEuler(TMP_TILT_EULER)
      TMP_SPIN_QUAT.setFromAxisAngle(UP_AXIS, slot.elapsedSec * spec.rotSpeedRad)
      slot.mesh.quaternion.copy(TMP_TILT_QUAT).multiply(TMP_SPIN_QUAT)
    } else {
      slot.mesh.rotation.set(0, slot.baseYawRad + (tilt?.[1] ?? 0) * DEG2RAD + slot.elapsedSec * spec.rotSpeedRad, 0)
    }
  }

  private stepLayerSlot(
    slot: PooledVidaSlot,
    dt: number,
    heroWx: number,
    heroY: number,
    heroWz: number,
    camYawRad: number,
  ): void {
    const spec = slot.spec!
    if (slot.delayRemainingSec > 1e-6) {
      slot.delayRemainingSec -= dt
      slot.mesh.visible = false
      if (slot.delayRemainingSec > 1e-6) return
      if (spec.anchor === 'landing_ground' && Math.hypot(heroWx - slot.originX, heroWz - slot.originZ) <= 1.6) {
        slot.originX = heroWx; slot.originY = heroY; slot.originZ = heroWz
      }
    }

    slot.elapsedSec += dt
    const t = Math.min(1, slot.elapsedSec / slot.durationSec)
    if (t >= 1) {
      slot.active = false; slot.isSpinLoop = false; slot.mesh.visible = false
      return
    }

    const ax = spec.anchor === 'hero' ? heroWx : slot.originX
    const ay = spec.anchor === 'hero' ? heroY : slot.originY
    const az = spec.anchor === 'hero' ? heroWz : slot.originZ
    this.applyLayerSlotTransform(slot, spec, ax, ay, az, t, camYawRad)

    const u = slot.material.uniforms
    u.uMap!.value = this.assetBank.getTexture(spec.textureId).texture
    if (spec.noiseTextureId) u.uNoiseMap!.value = this.assetBank.getTexture(spec.noiseTextureId).texture
    const fadeIn = Math.min(1, t / (slot.isSpinLoop ? 0.06 : 0.14))
    const fadeOutStart = slot.isSpinLoop ? 0.88 : 0.65
    const fadeOut = t > fadeOutStart ? Math.max(0, (1 - t) / (1 - fadeOutStart)) : 1
    u.uAlpha!.value = spec.alpha * fadeIn * fadeOut
    const dissolveStart = slot.isSpinLoop ? 0.84 : 0.35
    u.uDissolve!.value = spec.noiseTextureId ? Math.max(0, (t - dissolveStart) / (1 - dissolveStart)) * 0.68 : 0
    u.uTime!.value = slot.elapsedSec

    const cols = spec.subuv?.[0] ?? 1
    const rows = spec.subuv?.[1] ?? 1
    const frameIdx = Math.floor((t + slot.orbitIndex * 0.17) * rows * cols)
    const rect = computeSubUvOffset(frameIdx, rows, cols)
    ;(u.uSubUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
    ;(u.uSubUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
    slot.mesh.visible = true
  }

  public getActiveCount(): number {
    let count = 0
    for (const s of this.slotPool) if (s.active) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.pendingImpulses.length = 0
    this.billboardGeo.dispose()
    for (const s of this.slotPool) { s.normalMaterial.dispose(); s.additiveMaterial.dispose() }
    this.root.parent?.remove(this.root)
  }
}
