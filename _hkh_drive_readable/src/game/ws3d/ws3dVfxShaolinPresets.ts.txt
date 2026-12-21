// Dedicated 3D VFX choreography for legacy Shaolin La Han Ban Nhuoc Cong presets:
// 3-hit golden combo, compact Thiet Bo Sam, and colossal Nhu Lai Sky Palm (Van Phat Swastika migrated to HD-2D Than Phap).

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import {
  createAdditiveGoldRing,
  SHAOLIN_NHU_LAI_GROUND_Y_M,
  SHAOLIN_NHU_LAI_SKY_Y_M,
  SHAOLIN_PALM_FRAG,
  SHAOLIN_PALM_VERT,
  spawnShaolinBanNhuoc3rdTouchdown,
  spawnShaolinHookBurst,
  spawnShaolinJabBurst,
  spawnShaolinNhuLaiTouchdownDecals,
  spawnShaolinShoulderImpact,
  stepThietBoExpandingWave,
  type ExpandingRingWaveState,
  type ShaolinVfxDispatchContext,
} from './ws3dVfxShaolinBursts'

export type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'

const NOOP_RAYCAST = (): void => undefined
const ROCK_SHARD_COUNT = 12
const SHOULDER_RING_COUNT = 3
const SKY_GATHER_RING_COUNT = 2
// buddha_palm_sky.glb is pre-baked flat palm-down (-Y strike, fingers +Z, span 1.0m per #624).
const BUDDHA_PALM_DOWN_EULER = new THREE.Euler(0, 0, 0)

const SHAOLIN_VFX_PRESET_IDS = new Set([
  'tl_auto_gold_jab', 'tl_auto_gold_hook', 'tl_auto_gold_shoulder',
  'tl_thiet_bo_sam', 'tl_nhu_lai_sky_palm', 'tl_nhu_lai_touchdown',
  'tl_ban_nhuoc_auto_palm', 'tl_ban_nhuoc_3rd_sky_palm',
])

interface ShoulderRingSlot {
  readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial
  active: boolean; delaySec: number; elapsedSec: number; ttlSec: number
  originX: number; originY: number; originZ: number; dirX: number; dirZ: number; yaw: number
}
interface RockShardSlot {
  readonly mesh: THREE.Mesh; active: boolean; elapsedSec: number; ttlSec: number
  vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; groundY: number
}
interface SkyPalmState {
  active: boolean; palmMode: 'legacy' | 'fast_auto' | 'compact_3rd'; elapsedSec: number; targetWx: number; targetY: number; targetWz: number
  rotationRad: number; radiusM: number; nightFactor: number; touchdownFired: boolean
}
interface DelayedBurstTimer {
  active: boolean; remainingSec: number; wx: number; wy: number; wz: number
  rotationRad: number; radiusM: number; nightFactor: number
}

export class Ws3dShaolinVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly decals: Ws3dVfxDecalManager
  private readonly pools: Ws3dVfxPools
  private readonly handOrbGeo = new THREE.SphereGeometry(0.14, 12, 10)
  private readonly handOrbMat = new THREE.MeshBasicMaterial({
    color: 0xffd86b, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  })
  private readonly leftHandOrb: THREE.Mesh; private readonly rightHandOrb: THREE.Mesh
  private handOrbsRemainingSec = 0
  private readonly tmpLeft = new THREE.Vector3(); private readonly tmpRight = new THREE.Vector3()
  private readonly shoulderRings: ShoulderRingSlot[] = []
  private readonly skyGatherRings: Array<{ readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial }> = []
  private readonly palmMat: THREE.ShaderMaterial; private readonly palmMesh: THREE.Mesh
  private readonly rockMat = new THREE.MeshStandardMaterial({
    color: 0xc29342, emissive: 0x6b4510, emissiveIntensity: 0.72, roughness: 0.58, metalness: 0.25,
  })
  private readonly rockShards: RockShardSlot[] = []
  private readonly skyPalm: SkyPalmState = {
    active: false, palmMode: 'legacy', elapsedSec: 0, targetWx: 0, targetY: 0, targetWz: 0, rotationRad: 0, radiusM: 4.6, nightFactor: 0, touchdownFired: false,
  }
  private readonly thietBoTimer: DelayedBurstTimer = { active: false, remainingSec: 0, wx: 0, wy: 0, wz: 0, rotationRad: 0, radiusM: 2.5, nightFactor: 0 }
  private readonly thietBoWaveGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI * 0.5)
  private readonly thietBoWaveMat: THREE.MeshBasicMaterial
  private readonly thietBoWaveMesh: THREE.Mesh
  private readonly thietBoWave: ExpandingRingWaveState = { active: false, elapsedSec: 0, ttlSec: 0.42, wx: 0, wy: 0, wz: 0, maxRadiusM: 2.8 }
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private handPosResolver: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null = null
  private impulseCallback: ((hitstopMs: number, shakePx: number) => void) | null = null
  private clockSec = 0; private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ShaolinVfx'; this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank; this.decals = decals; this.pools = pools

    this.leftHandOrb = new THREE.Mesh(this.handOrbGeo, this.handOrbMat)
    this.rightHandOrb = new THREE.Mesh(this.handOrbGeo, this.handOrbMat)
    for (const orb of [this.leftHandOrb, this.rightHandOrb]) {
      orb.visible = false; orb.renderOrder = 16; orb.raycast = NOOP_RAYCAST; this.root.add(orb)
    }

    const ringGeo = assetBank.getMeshGeometry('shockwave_ring')
    const fallbackTex = assetBank.getFallbackTexture()
    for (let i = 0; i < SHOULDER_RING_COUNT; i += 1) {
      const { mesh, material } = createAdditiveGoldRing(ringGeo, fallbackTex, 15)
      this.shoulderRings.push({ mesh, material, active: false, delaySec: 0, elapsedSec: 0, ttlSec: 0.24, originX: 0, originY: 1, originZ: 0, dirX: 0, dirZ: 1, yaw: 0 })
      this.root.add(mesh)
    }
    for (let i = 0; i < SKY_GATHER_RING_COUNT; i += 1) {
      const ring = createAdditiveGoldRing(ringGeo, fallbackTex, 16)
      this.skyGatherRings.push(ring); this.root.add(ring.mesh)
    }

    this.palmMat = new THREE.ShaderMaterial({
      uniforms: { uCausticsMap: { value: fallbackTex }, uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: SHAOLIN_PALM_VERT, fragmentShader: SHAOLIN_PALM_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    })
    this.palmMesh = new THREE.Mesh(assetBank.getCustomMeshGeometry('buddha_palm_sky'), this.palmMat)
    this.palmMesh.visible = false; this.palmMesh.renderOrder = 17; this.palmMesh.raycast = NOOP_RAYCAST
    this.root.add(this.palmMesh)

    const waveRing = createAdditiveGoldRing(this.thietBoWaveGeo, fallbackTex, 15)
    this.thietBoWaveMat = waveRing.material
    this.thietBoWaveMesh = waveRing.mesh
    this.root.add(this.thietBoWaveMesh)

    const rockGeo = assetBank.getCustomMeshGeometry('rock_chunk_gold')
    for (let i = 0; i < ROCK_SHARD_COUNT; i += 1) {
      const mesh = new THREE.Mesh(rockGeo, this.rockMat)
      mesh.visible = false; mesh.renderOrder = 14; mesh.raycast = NOOP_RAYCAST
      this.rockShards.push({ mesh, active: false, elapsedSec: 0, ttlSec: 0.85, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, groundY: 0 })
      this.root.add(mesh)
    }
  }

  public setHandPositionResolver(fn: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null): void {
    this.handPosResolver = fn
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId
    if (!presetId || !SHAOLIN_VFX_PRESET_IDS.has(presetId)) return false
    this.groundHeightFn = ctx.groundHeightFn; this.impulseCallback = ctx.onImpulse
    if (presetId === 'tl_auto_gold_jab') { spawnShaolinJabBurst(this.pools, evt, ctx); return true }
    if (presetId === 'tl_auto_gold_hook') { spawnShaolinHookBurst(this.pools, evt, ctx); return true }
    if (presetId === 'tl_auto_gold_shoulder') { this.spawnAutoGoldShoulder(evt, ctx); return true }
    if (presetId === 'tl_thiet_bo_sam') { this.spawnThietBoSam(evt, ctx); return true }
    if (presetId === 'tl_nhu_lai_sky_palm') { this.spawnNhuLaiSkyPalm(evt, ctx, 'legacy'); return true }
    if (presetId === 'tl_ban_nhuoc_auto_palm') { this.spawnNhuLaiSkyPalm(evt, ctx, 'fast_auto'); return true }
    if (presetId === 'tl_ban_nhuoc_3rd_sky_palm') { this.spawnNhuLaiSkyPalm(evt, ctx, 'compact_3rd'); return true }
    if (presetId === 'tl_nhu_lai_touchdown') {
      // Never cut 086a Tu / 086c plunge short; only accept touchdown once palm reaches landing window (t >= 1.78s, #644).
      if (this.skyPalm.active && !this.skyPalm.touchdownFired && this.skyPalm.elapsedSec >= 1.78) {
        this.skyPalm.elapsedSec = Math.max(this.skyPalm.elapsedSec, 1.88)
        this.skyPalm.touchdownFired = true
        this.fireSkyPalmTouchdown()
      }
      return true
    }
    return false
  }

  private spawnAutoGoldShoulder(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    const dirX = Math.cos(evt.rotationRad); const dirZ = Math.sin(evt.rotationRad); const yaw = -evt.rotationRad + Math.PI * 0.5
    const ringGeo = this.assetBank.getMeshGeometry('shockwave_ring')
    const ringTex = this.assetBank.getTexture('tex_kim_vajra_ring').texture
    for (let i = 0; i < this.shoulderRings.length; i += 1) {
      const slot = this.shoulderRings[i]!
      slot.active = true; slot.delaySec = i * 0.045; slot.elapsedSec = 0; slot.ttlSec = 0.26
      slot.originX = ctx.heroWx + dirX * 0.4; slot.originY = ctx.heroY + 1.05; slot.originZ = ctx.heroWz + dirZ * 0.4
      slot.dirX = dirX; slot.dirZ = dirZ; slot.yaw = yaw
      slot.mesh.geometry = ringGeo; swapWs3dMaterialMap(slot.material, ringTex); slot.mesh.visible = i === 0
    }
    spawnShaolinShoulderImpact(this.pools, this.decals, evt, ctx)
  }

  private spawnThietBoSam(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): void {
    // Compact personal foot Dharma seal (1.45m) + tight golden qi aura (0.95m) neatly under Hero's feet (#639).
    this.handOrbsRemainingSec = Math.max(this.handOrbsRemainingSec, 1.18)
    this.decals.spawnBurstDecal({
      wx: ctx.heroWx, wz: ctx.heroWz, radiusM: 1.45, textureSlot: 'tex_kim_decal_seal',
      colorHex: 0xffd568, hdrIntensity: 1.26, blendMode: 'additive', ttlSec: 1.25, opacity: 0.82, groundHeightFn: ctx.groundHeightFn,
    })
    this.pools.spawnMeshFx({
      meshKind: 'vortex_pillar', textureSlot: 'tex_trail_qi_ribbon', colorHex: 0xffcf66, hdrIntensity: 1.3, opacityScale: 0.72,
      wx: ctx.heroWx, wy: ctx.heroY + 0.08, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: 0.95, ttlSec: 0.8,
    })
    Object.assign(this.thietBoTimer, {
      active: true, remainingSec: 0.75, wx: ctx.heroWx, wy: ctx.heroY, wz: ctx.heroWz,
      rotationRad: evt.rotationRad, radiusM: Math.max(2.0, ctx.radiusM), nightFactor: ctx.nightFactor,
    })
    if (evt.hasBellWardVisual) { /* Reserved passive hook for future Kim Chung Trao golden bell visual. */ }
  }

  private spawnNhuLaiSkyPalm(
    evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext, palmMode: SkyPalmState['palmMode'] = 'legacy',
  ): void {
    if (palmMode === 'legacy' && this.skyPalm.active && this.skyPalm.elapsedSec < 1.78) return
    if (palmMode === 'compact_3rd') {
      const fullRadiusM = Math.min(1.85, Math.max(1.25, ctx.radiusM))
      this.handOrbsRemainingSec = Math.max(this.handOrbsRemainingSec, 0.36)
      this.decals.spawnBurstDecal({
        wx: ctx.endWx, wz: ctx.endWz, radiusM: fullRadiusM, textureSlot: 'tex_kim_decal_seal',
        colorHex: 0xffd76a, hdrIntensity: 1.06, blendMode: 'additive', ttlSec: 0.68, opacity: 0.72, rotationRad: evt.rotationRad, groundHeightFn: ctx.groundHeightFn,
      })
      Object.assign(this.skyPalm, {
        active: true, palmMode, elapsedSec: 0, touchdownFired: false,
        targetWx: ctx.endWx, targetY: ctx.endY, targetWz: ctx.endWz,
        rotationRad: evt.rotationRad, radiusM: fullRadiusM, nightFactor: ctx.nightFactor,
      })
      return
    }
    const isFast = palmMode === 'fast_auto'
    const fullRadiusM = isFast ? Math.min(1.85, Math.max(1.25, ctx.radiusM)) : Math.max(3.6, ctx.radiusM)
    this.handOrbsRemainingSec = Math.max(this.handOrbsRemainingSec, isFast ? 0.52 : 1.88)
    this.pools.spawnMeshFx({
      meshKind: 'vortex_pillar', textureSlot: 'tex_trail_qi_ribbon', colorHex: 0xffd568, hdrIntensity: 1.15, opacityScale: 0.58,
      wx: ctx.heroWx, wy: ctx.heroY + 0.08, wz: ctx.heroWz, rotationRad: evt.rotationRad, scaleM: isFast ? 0.85 : 1.2, ttlSec: isFast ? 0.45 : 1.28,
    })
    this.decals.spawnBurstDecal({
      wx: ctx.endWx, wz: ctx.endWz, radiusM: fullRadiusM, textureSlot: isFast ? 'tex_kim_decal_seal' : 'tex_kim_swastika',
      colorHex: 0xffcf5c, hdrIntensity: 1.18, blendMode: 'additive', ttlSec: isFast ? 0.72 : 1.98, opacity: 0.78, rotationRad: evt.rotationRad, groundHeightFn: ctx.groundHeightFn,
    })
    if (!isFast) {
      this.pools.spawnMeshFx({
        meshKind: 'vortex_pillar', textureSlot: 'tex_util_radial_glow', colorHex: 0xffdf7a, hdrIntensity: 1.16, opacityScale: 0.26,
        wx: ctx.endWx, wy: ctx.endY + 0.08, wz: ctx.endWz, rotationRad: evt.rotationRad, scaleM: fullRadiusM * 0.72, ttlSec: 1.88,
      })
    }
    Object.assign(this.skyPalm, {
      active: true, palmMode, elapsedSec: 0, touchdownFired: false,
      targetWx: ctx.endWx, targetY: ctx.endY, targetWz: ctx.endWz,
      rotationRad: evt.rotationRad, radiusM: fullRadiusM, nightFactor: ctx.nightFactor,
    })
  }

  private fireSkyPalmTouchdown(): void {
    const s = this.skyPalm
    if (s.palmMode === 'compact_3rd') {
      spawnShaolinBanNhuoc3rdTouchdown(this.pools, this.decals, s.targetWx, s.targetY, s.targetWz, s.radiusM, s.rotationRad, s.nightFactor, this.groundHeightFn)
      this.impulseCallback?.(28, 3.8)
      return
    }
    const isFast = s.palmMode === 'fast_auto'
    spawnShaolinNhuLaiTouchdownDecals(this.pools, this.decals, s.targetWx, s.targetY, s.targetWz, s.radiusM, s.rotationRad, s.nightFactor, this.groundHeightFn, isFast)
    if (isFast) {
      this.impulseCallback?.(36, 5.5)
      return
    }
    const rockGeo = this.assetBank.getCustomMeshGeometry('rock_chunk_gold')
    const ringR = s.radiusM * 0.32
    for (let i = 0; i < this.rockShards.length; i += 1) {
      const sh = this.rockShards[i]!
      const angle = (i / this.rockShards.length) * Math.PI * 2 + (i % 2) * 0.22
      const spd = 2.8 + (i % 4) * 0.95
      sh.active = true; sh.elapsedSec = 0; sh.ttlSec = 0.8 + (i % 3) * 0.12
      sh.vx = Math.cos(angle) * spd; sh.vz = Math.sin(angle) * spd; sh.vy = 4.6 + (i % 4) * 0.85
      sh.rx = 5 + (i % 3) * 2.5; sh.ry = 4 + (i % 2) * 3.1; sh.rz = 6 + (i % 4) * 1.7; sh.groundY = s.targetY
      sh.mesh.geometry = rockGeo; sh.mesh.scale.setScalar(0.28 + (i % 3) * 0.12); sh.mesh.visible = true
      sh.mesh.position.set(s.targetWx + Math.cos(angle) * ringR, s.targetY + 0.25, s.targetWz + Math.sin(angle) * ringR)
    }
    this.impulseCallback?.(60, 8.0)
  }

  public update(dt: number, heroWx: number, heroY: number, heroWz: number): void {
    if (this.disposed) return
    this.clockSec += dt
    this.stepHandOrbs(dt, heroWx, heroY, heroWz)
    this.stepThietBoTimer(dt)
    stepThietBoExpandingWave(dt, this.thietBoWave, this.thietBoWaveMesh, this.thietBoWaveMat, this.assetBank.getTexture('tex_kim_bell_wave').texture)
    this.stepShoulderRings(dt); this.stepSkyPalm(dt); this.stepRockShards(dt)
  }

  private stepHandOrbs(dt: number, heroWx: number, heroY: number, heroWz: number): void {
    if (this.handOrbsRemainingSec <= 0) { this.leftHandOrb.visible = false; this.rightHandOrb.visible = false; return }
    this.handOrbsRemainingSec = Math.max(0, this.handOrbsRemainingSec - dt)
    if (!(this.handPosResolver?.(this.tmpLeft, this.tmpRight) ?? false)) {
      this.tmpLeft.set(heroWx - 0.32, heroY + 1.05, heroWz + 0.18); this.tmpRight.set(heroWx + 0.32, heroY + 1.05, heroWz + 0.18)
    }
    const pulse = 0.88 + 0.28 * Math.sin(this.clockSec * 16)
    this.handOrbMat.opacity = 0.86 * Math.min(1, this.handOrbsRemainingSec / 0.2)
    this.leftHandOrb.visible = true; this.rightHandOrb.visible = true
    this.leftHandOrb.position.copy(this.tmpLeft); this.rightHandOrb.position.copy(this.tmpRight)
    this.leftHandOrb.scale.setScalar(pulse); this.rightHandOrb.scale.setScalar(pulse)
  }

  private stepThietBoTimer(dt: number): void {
    if (!this.thietBoTimer.active) return
    this.thietBoTimer.remainingSec -= dt
    if (this.thietBoTimer.remainingSec > 1e-6) return
    this.thietBoTimer.active = false
    const tb = this.thietBoTimer
    // Seamless 360-deg expanding golden pulse ring (tex_kim_bell_wave) avoiding open-arc shockwave_ring seam.
    Object.assign(this.thietBoWave, {
      active: true, elapsedSec: 0, ttlSec: 0.42, wx: tb.wx, wy: tb.wy + 0.08, wz: tb.wz, maxRadiusM: tb.radiusM,
    })
    this.pools.spawnImpactLight(tb.wx, tb.wy, tb.wz, 0xffd568, 4.4, 1.3, tb.nightFactor)
    this.impulseCallback?.(25, 3.0)
  }

  private stepShoulderRings(dt: number): void {
    for (const slot of this.shoulderRings) {
      if (!slot.active) continue
      if (slot.delaySec > 0) { slot.delaySec -= dt; continue }
      slot.elapsedSec += dt
      const t = Math.min(1, slot.elapsedSec / slot.ttlSec)
      slot.mesh.visible = true
      slot.mesh.position.set(slot.originX + slot.dirX * (0.2 + t * 1.45), slot.originY, slot.originZ + slot.dirZ * (0.2 + t * 1.45))
      slot.mesh.rotation.set(Math.PI * 0.5, slot.yaw, 0); slot.mesh.scale.setScalar(0.42 + t * 0.95)
      slot.material.opacity = (1 - t) * 0.85
      if (t >= 1) { slot.active = false; slot.mesh.visible = false }
    }
  }

  private stepSkyGatherRings(wx: number, skyY: number, wz: number, radiusM: number, gatherAgeSec: number): void {
    const ringGeo = this.assetBank.getMeshGeometry('shockwave_ring')
    const ringTex = this.assetBank.getTexture('tex_kim_vajra_ring').texture
    for (let i = 0; i < this.skyGatherRings.length; i += 1) {
      const gr = this.skyGatherRings[i]!
      const rp = (gatherAgeSec * 1.45 + i * 0.5) % 1
      gr.mesh.geometry = ringGeo; swapWs3dMaterialMap(gr.material, ringTex)
      gr.mesh.visible = true; gr.mesh.position.set(wx, skyY, wz)
      gr.mesh.rotation.set(0, this.clockSec * (i === 0 ? 1.8 : -1.4), 0)
      gr.mesh.scale.setScalar(radiusM * (0.8 - 0.58 * rp))
      gr.material.opacity = Math.sin(rp * Math.PI) * 0.72
    }
  }

  private hideGatherRings(): void { for (const r of this.skyGatherRings) r.mesh.visible = false }

  private stepSkyPalm(dt: number): void {
    if (!this.skyPalm.active) { this.palmMesh.visible = false; this.hideGatherRings(); return }
    const s = this.skyPalm
    s.elapsedSec += dt
    this.palmMat.uniforms.uTime!.value = this.clockSec
    this.palmMat.uniforms.uCausticsMap!.value = this.assetBank.getTexture('tex_fx_caustics_gold').texture
    const geo = this.assetBank.getCustomMeshGeometry('buddha_palm_sky')
    if (this.palmMesh.geometry !== geo) this.palmMesh.geometry = geo
    if (s.palmMode !== 'legacy') {
      this.stepFastAutoSkyPalm(s, -s.rotationRad + Math.PI * 0.5)
      return
    }
    if (s.elapsedSec < 0.2) { this.palmMesh.visible = false; this.hideGatherRings(); return }
    const yaw = -s.rotationRad + Math.PI * 0.5
    const skyY = s.targetY + SHAOLIN_NHU_LAI_SKY_Y_M
    const r = s.radiusM
    if (s.elapsedSec <= 1.15) {
      // Phase 1 "Tu" (0.20..1.15s, 086a clasped palms @ y=+5.6m): r*0.28 -> r*0.56 neatly inside inner circle (diam ~0.78*r).
      const p = (s.elapsedSec - 0.2) / 0.95
      this.palmMesh.visible = true; this.palmMesh.position.set(s.targetWx, skyY, s.targetWz)
      this.palmMesh.rotation.set(BUDDHA_PALM_DOWN_EULER.x, yaw, BUDDHA_PALM_DOWN_EULER.z)
      this.palmMesh.scale.setScalar(r * (0.28 + 0.28 * p))
      this.palmMat.uniforms.uOpacity!.value = Math.min(0.96, p * 1.15)
      this.stepSkyGatherRings(s.targetWx, skyY, s.targetWz, r, s.elapsedSec - 0.2)
      return
    }
    this.hideGatherRings()
    if (s.elapsedSec <= 1.28) {
      // Phase 1b "Hold Overhead" (1.15..1.28s): formed r*0.56 sky palm awaits 086c forward thrust.
      this.palmMesh.visible = true; this.palmMesh.position.set(s.targetWx, skyY, s.targetWz)
      this.palmMesh.rotation.set(BUDDHA_PALM_DOWN_EULER.x, yaw, BUDDHA_PALM_DOWN_EULER.z)
      this.palmMesh.scale.setScalar(r * 0.56)
      this.palmMat.uniforms.uOpacity!.value = 0.96
      return
    }
    if (s.elapsedSec < 1.88 - 1e-6) {
      // Phase 2 "Roi Xuong" (1.28..1.88s, 086c forward thrust): plunge +5.6m -> +0.22m, r*0.56 -> r*0.64 inside inner circle.
      const u = (s.elapsedSec - 1.28) / 0.6; const ease = u * u * u
      this.palmMesh.visible = true
      this.palmMesh.position.set(s.targetWx, skyY + (s.targetY + SHAOLIN_NHU_LAI_GROUND_Y_M - skyY) * ease, s.targetWz)
      this.palmMesh.rotation.set(BUDDHA_PALM_DOWN_EULER.x, yaw, BUDDHA_PALM_DOWN_EULER.z)
      this.palmMesh.scale.setScalar(r * (0.56 + 0.08 * ease))
      this.palmMat.uniforms.uOpacity!.value = 0.96
      return
    }
    if (!s.touchdownFired) { s.touchdownFired = true; this.fireSkyPalmTouchdown() }
    const linger = (s.elapsedSec - 1.88) / 0.67
    if (linger >= 1) { s.active = false; this.palmMesh.visible = false; return }
    this.palmMesh.visible = true; this.palmMesh.position.set(s.targetWx, s.targetY + SHAOLIN_NHU_LAI_GROUND_Y_M, s.targetWz)
    this.palmMesh.scale.setScalar(r * (0.64 + 0.02 * linger)); this.palmMat.uniforms.uOpacity!.value = Math.max(0, 1 - linger)
  }

  private stepFastAutoSkyPalm(s: SkyPalmState, yaw: number): void {
    this.hideGatherRings()
    const isCompact3rd = s.palmMode === 'compact_3rd'
    const descentSec = isCompact3rd ? 0.24 : 0.28
    const fadeSec = isCompact3rd ? 0.45 : 0.5
    const skyY = s.targetY + (isCompact3rd ? 3.8 : 4.4)
    const groundY = s.targetY + SHAOLIN_NHU_LAI_GROUND_Y_M
    const r = s.radiusM
    if (s.elapsedSec < descentSec - 1e-6) {
      const u = s.elapsedSec / descentSec; const ease = u * u * u
      this.palmMesh.visible = true
      this.palmMesh.position.set(s.targetWx, skyY + (groundY - skyY) * ease, s.targetWz)
      this.palmMesh.rotation.set(BUDDHA_PALM_DOWN_EULER.x, yaw, BUDDHA_PALM_DOWN_EULER.z)
      this.palmMesh.scale.setScalar(r * (isCompact3rd ? (0.72 + 0.24 * ease) : (0.48 + 0.16 * ease)))
      this.palmMat.uniforms.uOpacity!.value = Math.min(0.94, 0.45 + u * 0.55)
      return
    }
    if (!s.touchdownFired) { s.touchdownFired = true; this.fireSkyPalmTouchdown() }
    const linger = (s.elapsedSec - descentSec) / fadeSec
    if (linger >= 1) { s.active = false; this.palmMesh.visible = false; return }
    this.palmMesh.visible = true; this.palmMesh.position.set(s.targetWx, groundY, s.targetWz)
    this.palmMesh.rotation.set(BUDDHA_PALM_DOWN_EULER.x, yaw, BUDDHA_PALM_DOWN_EULER.z)
    this.palmMesh.scale.setScalar(r * (isCompact3rd ? (0.96 + 0.03 * linger) : (0.64 + 0.04 * linger)))
    this.palmMat.uniforms.uOpacity!.value = Math.max(0, 1 - linger)
  }

  private stepRockShards(dt: number): void {
    for (const sh of this.rockShards) {
      if (!sh.active) continue
      sh.elapsedSec += dt; sh.vy -= 16 * dt
      sh.mesh.position.x += sh.vx * dt; sh.mesh.position.z += sh.vz * dt
      sh.mesh.position.y = Math.max(sh.groundY + 0.08, sh.mesh.position.y + sh.vy * dt)
      sh.mesh.rotation.x += sh.rx * dt; sh.mesh.rotation.y += sh.ry * dt; sh.mesh.rotation.z += sh.rz * dt
      if (sh.elapsedSec >= sh.ttlSec) { sh.active = false; sh.mesh.visible = false }
    }
  }

  public getActiveCount(): number {
    let count = (this.skyPalm.active ? 1 : 0) + (this.handOrbsRemainingSec > 0 ? 2 : 0) + (this.thietBoWave.active ? 1 : 0)
    for (const r of this.shoulderRings) if (r.active) count += 1
    for (const sh of this.rockShards) if (sh.active) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.handOrbGeo.dispose(); this.handOrbMat.dispose()
    this.thietBoWaveGeo.dispose(); this.thietBoWaveMat.dispose()
    for (const r of this.shoulderRings) r.material.dispose()
    for (const gr of this.skyGatherRings) gr.material.dispose()
    this.palmMat.dispose(); this.rockMat.dispose(); this.root.parent?.remove(this.root)
  }
}
