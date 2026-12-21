// Zero-GC 1:1 VFX controller for Shaolin #3 Nhien Moc Tu Bi Dao (shaolin_nhien_moc_tu_bi, saber, #699):
// - 48-slot pooled custom GLSL ShaderMaterial player for all saber combos, waves, and sky-cleave bursts
// - Persistent towering translucent 3D golden Phap Tuong Buddha behind Hero during 12.0s [4] transform buff
// - Delegates [3] Tu Bi Nhat Thiem (vanish + 2x 3D KC-2A X afterimages + simultaneous detonation)

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { createGoldenCrescentBladeGeometry } from './ws3dGoldenCrescentMesh'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import { Ws3dSaberAfterimageController, type HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import { computeSubUvOffset, WS3D_VFX_MESH_KINDS, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import type { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import {
  applySaberAnchorOffset,
  applySaberMeshPose,
  createPhapTuongRig,
  createSaberLayerMaterial,
  SABER_PRESET_IMPULSES,
  SABER_PRESET_LAYERS,
  type PhapTuongRig,
  type SaberVfxLayerSpec,
} from './ws3dVfxShaolinSaberRecipes'

const LAYER_POOL_SIZE = 48
const DEBRIS_POOL_SIZE = 10
const NOOP_RAYCAST = (): void => undefined
const HERO_FOLLOW_IMPULSE_PRESETS = new Set([
  'nm_tu_bi_phap_tuong_roar', 'nm_bat_phuong_wave', 'nm_nhat_thiem_reappear_slash', 'nm_nhat_thiem_wave',
])

interface PooledSaberSlot {
  readonly mesh: THREE.Mesh
  readonly additiveMaterial: THREE.ShaderMaterial
  readonly normalMaterial: THREE.ShaderMaterial
  material: THREE.ShaderMaterial
  active: boolean; spec: SaberVfxLayerSpec | null
  delayRemainingSec: number; elapsedSec: number; durationSec: number
  originX: number; originY: number; originZ: number; heroAimYawRad: number
  orbitIndex: number; orbitTotal: number; orbitRadiusM: number
}

interface PendingSaberImpulse {
  remainingSec: number; wx: number; wy: number; wz: number
  hitstopMs: number; shakePx: number
  lightHex: number; lightRadiusM: number; lightIntensity: number; nightFactor: number
  followHero: boolean; spawnFissureDecal: boolean; rotationRad: number
}

interface BallisticMagmaShard {
  readonly mesh: THREE.Mesh; readonly material: THREE.MeshStandardMaterial
  active: boolean; elapsedSec: number; ttlSec: number
  vx: number; vy: number; vz: number; rx: number; ry: number
}

export class Ws3dShaolinSaberVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly decals: Ws3dVfxDecalManager
  private readonly pools: Ws3dVfxPools
  private readonly afterimages: Ws3dSaberAfterimageController
  private readonly phapTuong: PhapTuongRig
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1)
  private readonly crescentGeo = createGoldenCrescentBladeGeometry()
  private readonly longCrescentGeo = createGoldenCrescentBladeGeometry(0.5)
  private readonly slotPool: PooledSaberSlot[] = []
  private readonly debrisPool: BallisticMagmaShard[] = []
  private readonly pendingImpulses: PendingSaberImpulse[] = []
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private impulseCallback: ((hitstopMs: number, shakePx: number) => void) | null = null
  private slotCursor = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, decals: Ws3dVfxDecalManager, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ShaolinSaberVfx'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.decals = decals
    this.pools = pools
    this.afterimages = new Ws3dSaberAfterimageController(assetBank, pools)
    this.phapTuong = createPhapTuongRig(assetBank)
    this.root.add(this.afterimages.root, this.phapTuong.root, this.phapTuong.swastikaMesh)

    const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < LAYER_POOL_SIZE; i += 1) {
      const additiveMaterial = createSaberLayerMaterial(fallback, THREE.AdditiveBlending)
      const normalMaterial = createSaberLayerMaterial(fallback, THREE.NormalBlending)
      const mesh = new THREE.Mesh(this.billboardGeo, additiveMaterial)
      mesh.visible = false; mesh.renderOrder = 16; mesh.raycast = NOOP_RAYCAST
      this.slotPool.push({
        mesh, additiveMaterial, normalMaterial, material: additiveMaterial, active: false, spec: null, delayRemainingSec: 0, elapsedSec: 0, durationSec: 0.3,
        originX: 0, originY: 0, originZ: 0, heroAimYawRad: 0, orbitIndex: 0, orbitTotal: 1, orbitRadiusM: 0,
      })
      this.root.add(mesh)
    }

    const rockGeo = assetBank.getCustomMeshGeometry('rock_chunk_gold')
    for (let i = 0; i < DEBRIS_POOL_SIZE; i += 1) {
      const material = new THREE.MeshStandardMaterial({
        color: 0x3b261c, emissive: new THREE.Color(0xff6a1c), emissiveIntensity: 0.85, roughness: 0.72, metalness: 0.15, transparent: true, opacity: 1,
      })
      const mesh = new THREE.Mesh(rockGeo, material)
      mesh.visible = false; mesh.raycast = NOOP_RAYCAST
      this.debrisPool.push({ mesh, material, active: false, elapsedSec: 0, ttlSec: 0.9, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 })
      this.root.add(mesh)
    }
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.afterimages.setHeroAfterimageSpawner(fn)
  }

  public isHeroVisualVanished(): boolean {
    return this.afterimages.isHeroVisualVanished()
  }

  public isPhapTuongVisible(): boolean {
    return this.phapTuong.root.visible
  }

  public isSwastikaAuraVisible(): boolean {
    return this.phapTuong.swastikaMesh.visible
  }

  public syncHeroActiveClip(activeClip: string | null | undefined): void {
    this.afterimages.syncHeroActiveClip(activeClip)
  }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    if (!presetId) return false
    this.groundHeightFn = ctx.groundHeightFn
    this.impulseCallback = ctx.onImpulse

    if (presetId === 'nm_nhat_thiem_x_cross') { this.afterimages.startXCross(evt, ctx); return true }
    if (presetId === 'nm_nhat_thiem_detonate') {
      this.afterimages.triggerReappearDetonate(evt, ctx); this.spawnMagmaDebris(ctx.endWx, ctx.endY, ctx.endWz)
    }
    if (presetId === 'nm_nhat_thiem_reappear_slash') this.afterimages.onReappearAtOrigin(evt, ctx)

    const layers = SABER_PRESET_LAYERS[presetId]
    if (!layers) return false
    const baseYawRad = -evt.rotationRad + Math.PI * 0.5
    for (const spec of layers) {
      const count = spec.kind === 'orbit_billboards' ? Math.max(1, spec.orbitCount ?? 4) : 1
      for (let i = 0; i < count; i += 1) this.spawnLayerSlot(spec, ctx, baseYawRad, i, count)
    }
    if (presetId === 'nm_nhat_thiem_return') {
      this.pools.spawnImpactLight(ctx.heroWx, ctx.heroY, ctx.heroWz, 0xffd858, 4.2, 1.5, ctx.nightFactor)
    }
    this.scheduleImpulse(presetId, evt.rotationRad, ctx)
    return true
  }

  private scheduleImpulse(presetId: string, rotationRad: number, ctx: ShaolinVfxDispatchContext): void {
    const imp = SABER_PRESET_IMPULSES[presetId]
    if (!imp) return
    const followHero = HERO_FOLLOW_IMPULSE_PRESETS.has(presetId)
    const spawnFissureDecal = presetId === 'nm_khai_thien_cleave'
    if (imp.delaySec <= 1e-6) {
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, imp.lightHex, imp.lightRadiusM, imp.lightIntensity, ctx.nightFactor)
      if (imp.hitstopMs > 0 || imp.shakePx > 0) ctx.onImpulse(imp.hitstopMs, imp.shakePx)
      return
    }
    this.pendingImpulses.push({
      remainingSec: imp.delaySec,
      wx: followHero ? ctx.heroWx : ctx.endWx, wy: followHero ? ctx.heroY : ctx.endY, wz: followHero ? ctx.heroWz : ctx.endWz,
      hitstopMs: imp.hitstopMs, shakePx: imp.shakePx, lightHex: imp.lightHex, lightRadiusM: imp.lightRadiusM,
      lightIntensity: imp.lightIntensity, nightFactor: ctx.nightFactor, followHero, spawnFissureDecal, rotationRad,
    })
  }

  private spawnLayerSlot(spec: SaberVfxLayerSpec, ctx: ShaolinVfxDispatchContext, baseYawRad: number, orbitIndex: number, orbitTotal: number): void {
    const slot = this.slotPool.find((s) => !s.active) ?? this.slotPool[this.slotCursor++ % this.slotPool.length]!
    slot.active = true; slot.spec = spec; slot.delayRemainingSec = spec.delaySec; slot.elapsedSec = 0
    slot.durationSec = Math.max(0.08, spec.durationSec)
    slot.originX = spec.anchor === 'target' ? ctx.endWx : ctx.heroWx
    slot.originY = spec.anchor === 'target' ? ctx.endY : ctx.heroY
    slot.originZ = spec.anchor === 'target' ? ctx.endWz : ctx.heroWz
    slot.heroAimYawRad = baseYawRad
    slot.orbitIndex = orbitIndex; slot.orbitTotal = orbitTotal; slot.orbitRadiusM = spec.orbitRadiusM ?? 0
    const isCrescent = spec.meshId === 'golden_crescent_blade' || spec.meshId === 'golden_crescent_blade_long'
    slot.mesh.geometry = this.resolveGeo(spec.meshId)
    slot.mesh.renderOrder = isCrescent ? 19 : (spec.blendMode === 'alpha' ? 14 : 16)
    slot.mesh.visible = false
    const nextMaterial = spec.blendMode === 'additive' ? slot.additiveMaterial : slot.normalMaterial
    if (slot.material !== nextMaterial) { slot.material = nextMaterial; slot.mesh.material = nextMaterial }
    const u = slot.material.uniforms
    ;(u.uUvTile!.value as THREE.Vector2).set(spec.uvTile?.[0] ?? 1, spec.uvTile?.[1] ?? 1)
    ;(u.uNoiseTile!.value as THREE.Vector2).set(spec.noiseTile?.[0] ?? 1, spec.noiseTile?.[1] ?? 1)
    ;(u.uUvScroll!.value as THREE.Vector2).set(spec.uvScroll?.[0] ?? 0, spec.uvScroll?.[1] ?? 0)
    ;(u.uColor!.value as THREE.Color).setHex(spec.colorHex).multiplyScalar(spec.hdr)
    ;(u.uEdgeColor!.value as THREE.Color).setHex(spec.edgeHex ?? 0xff7d14)
    ;(u.uCoreColor!.value as THREE.Color).setHex(spec.coreHex ?? 0xfff8c8)
    u.uCrescentMode!.value = isCrescent ? 1 : 0
    u.uNoiseMode!.value = !spec.noiseTextureId ? 0 : (spec.noiseTextureId === 'tex_vd_ink_dissolve_noise' ? 1 : 2)
    u.uAlpha!.value = 0; u.uDissolve!.value = 0; u.uTime!.value = 0
  }

  private resolveGeo(meshId: string | null): THREE.BufferGeometry {
    if (!meshId) return this.billboardGeo
    if (meshId === 'golden_crescent_blade') return this.crescentGeo
    if (meshId === 'golden_crescent_blade_long') return this.longCrescentGeo
    if ((WS3D_VFX_MESH_KINDS as readonly string[]).includes(meshId)) return this.assetBank.getMeshGeometry(meshId as Ws3dVfxMeshKind)
    return this.assetBank.getCustomMeshGeometry(meshId)
  }

  private spawnMagmaDebris(wx: number, wy: number, wz: number): void {
    const geo = this.assetBank.getCustomMeshGeometry('rock_chunk_gold')
    for (let i = 0; i < 8 && i < this.debrisPool.length; i += 1) {
      const s = this.debrisPool[i]!
      const ang = (i / 8) * Math.PI * 2 + 0.35
      const speed = 2.4 + (i % 3) * 0.9
      s.active = true; s.elapsedSec = 0; s.ttlSec = 0.85 + (i % 3) * 0.12
      s.vx = Math.cos(ang) * speed; s.vy = 4.2 + (i % 2) * 1.4; s.vz = Math.sin(ang) * speed
      s.rx = 5.5 + i; s.ry = 4.2 + i * 0.7
      if (s.mesh.geometry !== geo) s.mesh.geometry = geo
      s.mesh.position.set(wx + Math.cos(ang) * 0.45, wy + 0.25, wz + Math.sin(ang) * 0.45)
      s.mesh.scale.setScalar(0.2 + (i % 3) * 0.05)
      s.material.opacity = 1; s.mesh.visible = true
    }
  }

  public update(
    dt: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number,
    heroFacingYawRad: number, phapTuongActive: boolean, swastikaAuraActive = false,
  ): void {
    if (this.disposed) return
    const visible = !this.afterimages.isHeroVisualVanished()
    this.syncPhapTuong(dt, heroWx, heroY, heroWz, camYawRad, heroFacingYawRad, phapTuongActive && visible, swastikaAuraActive && visible)
    this.afterimages.update(dt, heroWx, heroY, heroWz)
    this.stepImpulses(dt, heroWx, heroY, heroWz)
    this.stepDebris(dt)
    for (const slot of this.slotPool) {
      if (slot.active && slot.spec) this.stepLayerSlot(slot, dt, heroWx, heroY, heroWz, camYawRad)
    }
  }

  private syncPhapTuong(
    dt: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number, _heroFacingYawRad: number,
    active: boolean, swastikaActive: boolean,
  ): void {
    const pt = this.phapTuong
    pt.elapsedSec += dt
    // Rotating golden Swastika ground aura driven declaratively by groundAuraKind === 'swastika_golden' (#726 Fix #3).
    pt.swastikaFade01 = swastikaActive ? Math.min(1, pt.swastikaFade01 + dt / 0.35) : Math.max(0, pt.swastikaFade01 - dt / 0.35)
    pt.swastikaMesh.visible = pt.swastikaFade01 > 0.01
    if (pt.swastikaMesh.visible) {
      const swTex = this.assetBank.getTexture('tex_nm_swastika_aura').texture
      if (pt.swastikaMat.map !== swTex) swapWs3dMaterialMap(pt.swastikaMat, swTex)
      pt.swastikaMesh.position.set(heroWx, heroY + 0.048, heroWz)
      pt.swastikaMesh.rotation.y = -pt.elapsedSec * 1.15
      const swPulse = 0.92 + 0.08 * Math.sin(pt.elapsedSec * 4.2)
      pt.swastikaMesh.scale.setScalar(0.86 + 0.14 * pt.swastikaFade01)
      pt.swastikaMat.opacity = pt.swastikaFade01 * 0.84 * swPulse
    }

    // Smooth 0.40s rise-in / fade-out matching Hero's live 1.65x spectral Phap Tuong shroud (#708/#712).
    pt.fade01 = active ? Math.min(1, pt.fade01 + dt / 0.4) : Math.max(0, pt.fade01 - dt / 0.4)
    pt.root.visible = pt.fade01 > 0.01
    if (!pt.root.visible) return

    const scriptTex = this.assetBank.getTexture('tex_nm_buddha_script_ring').texture
    if (pt.scriptRingMat.map !== scriptTex) swapWs3dMaterialMap(pt.scriptRingMat, scriptTex)
    const wispTex = this.assetBank.getTexture('tex_nm_ember_sparks').texture
    if (pt.wispMat.map !== wispTex) swapWs3dMaterialMap(pt.wispMat, wispTex)

    // Float delicate translucent Buddhist script halo right behind Hero on a strictly straight axis (0 yaw twist).
    pt.root.position.set(heroWx, heroY, heroWz)
    pt.root.rotation.set(0, 0, 0)
    pt.scriptRingMesh.rotation.z = -pt.elapsedSec * 0.55
    pt.scriptRingMesh.scale.setScalar(0.82 + 0.18 * pt.fade01)
    pt.scriptRingMat.opacity = pt.fade01 * 0.42
    pt.wispMat.opacity = pt.fade01 * 0.46
    for (let i = 0; i < pt.wispMeshes.length; i += 1) {
      const m = pt.wispMeshes[i]!
      const phase = (pt.elapsedSec * 0.65 + i * 0.2) % 1
      const ang = pt.elapsedSec * 1.6 + (i / pt.wispMeshes.length) * Math.PI * 2
      const rad = 0.65 + 0.28 * Math.sin(phase * Math.PI)
      m.position.set(Math.cos(ang) * rad, 0.35 + phase * 1.95, Math.sin(ang) * rad - 0.12)
      m.rotation.set(0, camYawRad, pt.elapsedSec * 1.2 + i)
      m.scale.setScalar(0.55 + 0.55 * Math.sin(phase * Math.PI))
    }
  }

  private stepImpulses(dt: number, heroWx: number, heroY: number, heroWz: number): void {
    for (let i = this.pendingImpulses.length - 1; i >= 0; i -= 1) {
      const item = this.pendingImpulses[i]!
      item.remainingSec -= dt
      if (item.remainingSec > 1e-6) continue
      this.pendingImpulses.splice(i, 1)
      const lx = item.followHero ? heroWx : item.wx
      const ly = item.followHero ? heroY : item.wy
      const lz = item.followHero ? heroWz : item.wz
      this.pools.spawnImpactLight(lx, ly, lz, item.lightHex, item.lightRadiusM, item.lightIntensity, item.nightFactor)
      if (item.spawnFissureDecal) {
        this.decals.spawnBurstDecal({
          wx: lx, wz: lz, radiusM: 2.85, textureSlot: 'tex_nm_earth_fissure_gold', colorHex: 0xffffff,
          hdrIntensity: 1.55, blendMode: 'alpha', ttlSec: 3.0, opacity: 0.94, rotationRad: item.rotationRad, groundHeightFn: this.groundHeightFn,
        })
        this.spawnMagmaDebris(lx, ly, lz)
      }
      if (item.hitstopMs > 0 || item.shakePx > 0) this.impulseCallback?.(item.hitstopMs, item.shakePx)
    }
  }

  private stepDebris(dt: number): void {
    for (const s of this.debrisPool) {
      if (!s.active) continue
      s.elapsedSec += dt
      const t = Math.min(1, s.elapsedSec / s.ttlSec)
      s.vy -= 12.8 * dt
      s.mesh.position.x += s.vx * dt
      s.mesh.position.y = Math.max(this.groundHeightFn(s.mesh.position.x, s.mesh.position.z) + 0.08, s.mesh.position.y + s.vy * dt)
      s.mesh.position.z += s.vz * dt
      s.mesh.rotation.x += s.rx * dt; s.mesh.rotation.y += s.ry * dt
      s.material.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
      if (t >= 1) { s.active = false; s.mesh.visible = false }
    }
  }

  private stepLayerSlot(slot: PooledSaberSlot, dt: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number): void {
    const spec = slot.spec!
    if (slot.delayRemainingSec > 1e-6) {
      slot.delayRemainingSec -= dt; slot.mesh.visible = false
      if (slot.delayRemainingSec > 1e-6) return
    }
    slot.elapsedSec += dt
    const t = Math.min(1, slot.elapsedSec / slot.durationSec)
    if (t >= 1) { slot.active = false; slot.mesh.visible = false; return }

    const ax = spec.anchor === 'hero' ? heroWx : slot.originX
    const ay = spec.anchor === 'hero' ? heroY : slot.originY
    const az = spec.anchor === 'hero' ? heroWz : slot.originZ
    const s0 = spec.scaleStart; const s1 = spec.scaleEnd
    slot.mesh.scale.set(s0[0] + (s1[0] - s0[0]) * t, s0[1] + (s1[1] - s0[1]) * t, s0[2] + (s1[2] - s0[2]) * t)

    if (spec.kind === 'orbit_billboards') {
      const ang = (slot.orbitIndex / slot.orbitTotal) * Math.PI * 2 + slot.elapsedSec * spec.rotSpeedRad
      const rad = slot.orbitRadiusM * (0.6 + 0.55 * t)
      slot.mesh.position.set(ax + Math.cos(ang) * rad, ay + spec.yOffset + t * 0.42, az + Math.sin(ang) * rad)
      slot.mesh.rotation.set(0, camYawRad, slot.elapsedSec * 0.7)
    } else if (spec.kind === 'billboard') {
      applySaberAnchorOffset(slot.mesh, spec, ax, ay, az, slot.heroAimYawRad)
      slot.mesh.rotation.set(0, camYawRad, slot.elapsedSec * spec.rotSpeedRad)
    } else {
      const nextGeo = this.resolveGeo(spec.meshId)
      if (slot.mesh.geometry !== nextGeo) slot.mesh.geometry = nextGeo
      applySaberMeshPose(slot.mesh, spec, ax, ay, az, slot.heroAimYawRad, slot.elapsedSec, t)
    }

    const u = slot.material.uniforms
    u.uMap!.value = this.assetBank.getTexture(spec.textureId).texture
    const noiseTex = spec.noiseTextureId ? this.assetBank.getTexture(spec.noiseTextureId).texture : null
    if (noiseTex) u.uNoiseMap!.value = noiseTex
    u.uHasNoise!.value = noiseTex && !(noiseTex instanceof THREE.DataTexture) ? 1 : 0
    const fadeIn = Math.min(1, t / 0.14)
    const fadeOut = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1
    u.uAlpha!.value = spec.alpha * fadeIn * fadeOut
    u.uDissolve!.value = spec.noiseTextureId === 'tex_vd_ink_dissolve_noise' ? Math.max(0, (t - 0.35) / 0.65) * 0.68 : 0
    u.uTime!.value = slot.elapsedSec
    const cols = spec.subuv?.[0] ?? 1; const rows = spec.subuv?.[1] ?? 1
    const rect = computeSubUvOffset(Math.floor((t + slot.orbitIndex * 0.17) * rows * cols), rows, cols)
    ;(u.uSubUvRepeat!.value as THREE.Vector2).set(rect.repeatX, rect.repeatY)
    ;(u.uSubUvOffset!.value as THREE.Vector2).set(rect.offsetX, rect.offsetY)
    slot.mesh.visible = true
  }

  public getActiveCount(): number {
    let count = this.afterimages.getActiveCount() + (this.phapTuong.root.visible ? 1 : 0) + (this.phapTuong.swastikaMesh.visible ? 1 : 0)
    for (const s of this.slotPool) if (s.active) count += 1
    for (const d of this.debrisPool) if (d.active) count += 1
    return count
  }

  public getAfterimageController(): Ws3dSaberAfterimageController { return this.afterimages }
  public getPhapTuongPosition(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.phapTuong.root.position) }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.pendingImpulses.length = 0
    this.afterimages.dispose()
    this.phapTuong.scriptRingMat.dispose(); this.phapTuong.scriptRingGeo.dispose()
    this.phapTuong.wispMat.dispose(); this.phapTuong.wispGeo.dispose()
    this.phapTuong.swastikaMat.dispose(); this.phapTuong.swastikaGeo.dispose()
    this.billboardGeo.dispose(); this.crescentGeo.dispose(); this.longCrescentGeo.dispose()
    for (const s of this.slotPool) { s.additiveMaterial.dispose(); s.normalMaterial.dispose() }
    for (const d of this.debrisPool) d.material.dispose()
    this.root.parent?.remove(this.root)
  }
}
