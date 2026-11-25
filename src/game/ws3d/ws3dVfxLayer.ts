// 3D HD-2D combat VFX layer: native 3D meshes, terrain-conforming decals, zero-GC pools, click rings, and Guiding Wind.

import * as THREE from 'three'
import type { ElementOrPhysical } from '@/core/contracts/combat'
import type { SkillVfxEvent, WorldActorVisualState, WorldGroundZoneVisualState, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { REACTION_DISPLAY_NAMES } from '@/data/reaction/ReactionDefinitions'
import { elementHexToCss, getElementHexNumber, resolveCombatCalloutStyle } from './ws3dActorCanvas'
import type { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDebuffVisualsController } from './ws3dDebuffVisuals'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import { Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxPools } from './ws3dVfxPools'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import { Ws3dShaolinVfxController } from './ws3dVfxShaolinPresets'
import { Ws3dShaolinSaberVfxController } from './ws3dVfxShaolinSaber'
import { Ws3dShaolinStaffVfxController } from './ws3dVfxShaolinStaff'

export interface Ws3dVfxStatsSnapshot {
  readonly meshPackLoaded: boolean; readonly activeMeshFxCount: number; readonly activeProjectileCount: number
  readonly activeGroundZoneCount: number; readonly activeLightCount: number
  readonly totalNativeMeshes: number; readonly totalNativeTextures: number
}
export interface Ws3dPresentationImpulses { readonly hitstopMs: number; readonly cameraShakePx: number }
interface PendingDelayedEvent { readonly event: SkillVfxEvent; delayRemainingSec: number }
interface ClickPulseNode { elapsedSec: number; readonly ttlSec: number; readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial }

const MAX_SEEN_IDS = 512
const NOOP_RAYCAST = (): void => undefined
const ELEMENT_BURST_TEXTURE: Readonly<Record<ElementOrPhysical, string>> = {
  metal: 'tex_kim_vajra_ring', wood: 'tex_moc_venom_splash', water: 'tex_thuy_water_splash',
  fire: 'tex_hoa_fire_burst', earth: 'tex_tho_quake_shockwave', physical: 'tex_hit_flash_burst',
}

function parseHexColor(hexStr: string | undefined, fallback: number): number {
  if (!hexStr || !/^#[0-9a-fA-F]{6}$/.test(hexStr)) return fallback
  return Number.parseInt(hexStr.slice(1), 16)
}

function resolveMeshFxTuning(
  evt: SkillVfxEvent, textureSlot: string, radiusM: number, ttlSec: number,
): { readonly hdr: number; readonly scaleM: number; readonly ttlSec: number; readonly opacityScale: number } {
  const v3 = evt.vfx3d
  if (textureSlot === 'tex_hit_flash_burst') {
    return { hdr: Math.min(1.32, v3?.hdrIntensity ?? 1.25), scaleM: Math.max(0.35, Math.min(0.55, radiusM * 0.28)), ttlSec: Math.min(0.14, ttlSec), opacityScale: 0.72 }
  }
  if (v3?.presetId === 'da_cau_jab') {
    return { hdr: Math.min(1.35, v3.hdrIntensity), scaleM: Math.max(0.55, Math.min(1.15, radiusM * 0.48)), ttlSec, opacityScale: 0.78 }
  }
  return { hdr: v3?.hdrIntensity ?? 1.75, scaleM: radiusM, ttlSec, opacityScale: 1 }
}

function resolveFallbackMeshAndTex(evt: SkillVfxEvent): { readonly meshKind: Ws3dVfxMeshKind; readonly textureSlot: string } {
  if (evt.kind === 'projectile') return { meshKind: 'projectile_bolt', textureSlot: 'tex_trail_qi_ribbon' }
  if (evt.kind === 'heal_pulse') return { meshKind: 'shield_dome', textureSlot: 'tex_util_radial_glow' }
  if (evt.kind === 'respawn_beam' || evt.kind === 'death_dissolve') {
    return { meshKind: 'vortex_pillar', textureSlot: 'tex_util_radial_glow' }
  }
  if (evt.burstKind === 'melee_slash') return { meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sword_light' }
  return { meshKind: 'shockwave_ring', textureSlot: ELEMENT_BURST_TEXTURE[evt.element] ?? 'tex_hit_flash_burst' }
}

export class Ws3dVfxLayer {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank; private readonly decals: Ws3dVfxDecalManager; private readonly pools: Ws3dVfxPools
  private readonly shaolinVfx: Ws3dShaolinVfxController; private readonly staffVfx: Ws3dShaolinStaffVfxController; private readonly saberVfx: Ws3dShaolinSaberVfxController
  private readonly debuffVisuals: Ws3dDebuffVisualsController
  private readonly seenIds = new Set<string>(); private readonly seenOrder: string[] = []
  private readonly pendingEvents: PendingDelayedEvent[] = []; private readonly clickPulses: ClickPulseNode[] = []
  private readonly clickRingGeo = new THREE.RingGeometry(0.68, 1.0, 24); private readonly windMotes: THREE.Mesh[] = []
  private readonly windGeo = new THREE.BoxGeometry(0.16, 0.08, 0.28)
  private readonly windJadeMat = new THREE.MeshBasicMaterial({ color: 0x1fa8c4, transparent: true, opacity: 0.78 })
  private readonly windGoldMat = new THREE.MeshBasicMaterial({ color: 0xd48a14, transparent: true, opacity: 0.85 })
  private windTarget: { readonly x: number; readonly y: number } | null = null
  private windClockSec = 0; private elapsedClockSec = 0; private lastNightFactor = 0
  private lastHeroWx = 0; private lastHeroY = 0; private lastHeroWz = 0
  private pendingHitstopMs = 0; private pendingShakePx = 0
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER; private groundHeightFn: (wx: number, wz: number) => number = () => 0; private disposed = false

  constructor(assetCache?: Ws3dAssetCache | null) {
    this.root.name = 'WS3D_VfxLayer'; this.root.raycast = NOOP_RAYCAST
    this.clickRingGeo.rotateX(-Math.PI / 2)
    this.assetBank = new Ws3dVfxAssetBank(assetCache)
    this.decals = new Ws3dVfxDecalManager(this.assetBank)
    this.pools = new Ws3dVfxPools(this.assetBank)
    this.shaolinVfx = new Ws3dShaolinVfxController(this.assetBank, this.decals, this.pools)
    this.staffVfx = new Ws3dShaolinStaffVfxController(this.assetBank, this.pools)
    this.saberVfx = new Ws3dShaolinSaberVfxController(this.assetBank, this.decals, this.pools)
    this.debuffVisuals = new Ws3dDebuffVisualsController(this.assetBank)
    this.root.add(this.decals.root, this.pools.root, this.shaolinVfx.root, this.staffVfx.root, this.saberVfx.root, this.debuffVisuals.root)
    this.assetBank.preloadCorePack()

    for (let i = 0; i < 6; i += 1) {
      const mote = new THREE.Mesh(this.windGeo, i % 2 === 0 ? this.windJadeMat : this.windGoldMat)
      mote.visible = false; mote.raycast = NOOP_RAYCAST; this.windMotes.push(mote); this.root.add(mote)
    }
  }

  public setCoordMapper(mapper: Ws3dCoordMapper): void { this.coordMapper = mapper }
  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void { this.groundHeightFn = fn }
  public setHeroHandPositionResolver(fn: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null): void { this.shaolinVfx.setHandPositionResolver(fn) }
  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void { this.saberVfx.setHeroAfterimageSpawner(fn) }
  public isHeroVisualVanished(): boolean { return this.saberVfx.isHeroVisualVanished() }

  public setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void {
    this.windTarget = point ? { x: point.x, y: point.y } : null
    if (!point) for (const m of this.windMotes) m.visible = false
  }

  public spawnMovePulse(coreX: number, coreY: number): void {
    if (this.disposed) return
    const pos = this.coordMapper.coreToWorldXZ(coreX, coreY)
    const mat = new THREE.MeshBasicMaterial({ color: 0x76e0b8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    const mesh = new THREE.Mesh(this.clickRingGeo, mat)
    mesh.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz) + 0.05, pos.wz)
    mesh.scale.set(0.35, 1, 0.35); mesh.raycast = NOOP_RAYCAST; this.root.add(mesh)
    this.clickPulses.push({ elapsedSec: 0, ttlSec: 0.42, mesh, material: mat })
  }

  public enqueueEvents(events: readonly SkillVfxEvent[]): void {
    if (this.disposed) return
    for (const evt of events) {
      if (this.seenIds.has(evt.id)) continue
      this.seenIds.add(evt.id); this.seenOrder.push(evt.id)
      if (this.seenOrder.length > MAX_SEEN_IDS) { const old = this.seenOrder.shift(); if (old) this.seenIds.delete(old) }
      if (evt.delayMs > 0) this.pendingEvents.push({ event: evt, delayRemainingSec: evt.delayMs * 0.001 })
      else this.dispatchEvent(evt)
    }
  }

  public consumePresentationImpulses(): Ws3dPresentationImpulses {
    const out = { hitstopMs: this.pendingHitstopMs, cameraShakePx: this.pendingShakePx }
    this.pendingHitstopMs = 0; this.pendingShakePx = 0
    return out
  }

  public update(
    deltaSec: number, playerCoreX: number, playerCoreY: number, yawAngle: number,
    options: {
      readonly activeProjectiles?: readonly WorldProjectileVisualState[]; readonly activeGroundZones?: readonly WorldGroundZoneVisualState[]
      readonly activeEnemies?: readonly WorldActorVisualState[]; readonly nightFactor?: number
      readonly playerActiveAnimClip?: string | null; readonly playerWeaponAuraKind?: string | null
      readonly playerGroundAuraKind?: string | null; readonly playerTransformBuffRemainingSec?: number; readonly playerFacingYawRad?: number
    } = {},
  ): void {
    if (this.disposed) return
    const dt = Math.min(0.1, Math.max(0, deltaSec))
    this.elapsedClockSec += dt
    this.lastNightFactor = options.nightFactor ?? this.lastNightFactor
    const heroW = this.coordMapper.coreToWorldXZ(playerCoreX, playerCoreY)
    this.lastHeroWx = heroW.wx; this.lastHeroWz = heroW.wz; this.lastHeroY = this.groundHeightFn(heroW.wx, heroW.wz)

    for (let i = this.pendingEvents.length - 1; i >= 0; i -= 1) {
      const item = this.pendingEvents[i]!
      item.delayRemainingSec -= dt
      if (item.delayRemainingSec <= 0) { this.pendingEvents.splice(i, 1); this.dispatchEvent(item.event) }
    }

    this.stepClickPulses(dt); this.stepGuidingWind(dt, playerCoreX, playerCoreY)
    if (options.activeProjectiles) this.pools.syncProjectiles(options.activeProjectiles, this.coordMapper, this.groundHeightFn, this.elapsedClockSec)
    if (options.activeGroundZones) this.decals.syncGroundZones(options.activeGroundZones, this.coordMapper, this.groundHeightFn, dt)
    if (options.activeEnemies) this.debuffVisuals.syncEnemies(options.activeEnemies, this.coordMapper, this.groundHeightFn, dt)
    this.shaolinVfx.update(dt, this.lastHeroWx, this.lastHeroY, this.lastHeroWz)
    this.staffVfx.syncHeroActiveClip(options.playerActiveAnimClip)
    this.staffVfx.update(dt, this.lastHeroWx, this.lastHeroY, this.lastHeroWz, yawAngle)
    this.saberVfx.syncHeroActiveClip(options.playerActiveAnimClip)
    const phapTuongActive = options.playerWeaponAuraKind === 'golden_flame_blade' || (options.playerTransformBuffRemainingSec ?? 0) > 0
    const swastikaActive = options.playerGroundAuraKind === 'swastika_golden'
    this.saberVfx.update(dt, this.lastHeroWx, this.lastHeroY, this.lastHeroWz, yawAngle, options.playerFacingYawRad ?? 0, phapTuongActive, swastikaActive)
    this.decals.updateBursts(dt); this.pools.update(dt, yawAngle)
  }

  private dispatchEvent(evt: SkillVfxEvent): void {
    const endPos = this.coordMapper.coreToWorldXZ(evt.x, evt.y)
    const endY = this.groundHeightFn(endPos.wx, endPos.wz)
    const ttlSec = Math.max(0.14, evt.ttlMs * 0.001)
    const baseHex = getElementHexNumber(evt.element)
    if (evt.kind === 'floating_text') { this.dispatchFloatingText(evt, endPos.wx, endY, endPos.wz, ttlSec, baseHex); return }

    const radiusM = Math.max(0.65, (evt.radiusPx / this.coordMapper.pxPerMeterX) * Math.max(0.5, evt.worldScale))
    if (evt.kind === 'telegraph' || evt.burstKind.includes('telegraph')) {
      this.decals.spawnBurstDecal({
        wx: endPos.wx, wz: endPos.wz, radiusM, textureSlot: 'tex_util_telegraph_ring',
        colorHex: 0xd93636, hdrIntensity: 1.75, blendMode: 'additive', ttlSec, opacity: 0.72, groundHeightFn: this.groundHeightFn,
      }); return
    }
    if (evt.kind === 'reaction_burst') { this.dispatchReactionBurst(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec); return }
    if (evt.burstKind === 'parry_riposte_finisher') { this.dispatchParryRiposteFinisher(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec); return }
    if (evt.kind === 'parry_clash' || evt.burstKind === 'parry_clash') {
      this.dispatchParryClash(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec); return
    }
    if (this.tryDispatchShaolin(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec)) return
    this.dispatchMeshSkillEvent(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec, baseHex)
  }

  private tryDispatchShaolin(evt: SkillVfxEvent, endWx: number, endY: number, endWz: number, radiusM: number, ttlSec: number): boolean {
    const startPos = evt.fromX !== undefined ? this.coordMapper.coreToWorldXZ(evt.fromX, evt.fromY ?? evt.y) : null
    const ctx = {
      endWx, endY, endWz,
      heroWx: startPos ? startPos.wx : this.lastHeroWx,
      heroY: startPos ? this.groundHeightFn(startPos.wx, startPos.wz) : this.lastHeroY,
      heroWz: startPos ? startPos.wz : this.lastHeroWz,
      radiusM, ttlSec, nightFactor: this.lastNightFactor, groundHeightFn: this.groundHeightFn,
      onImpulse: (hs: number, sh: number) => {
        if (hs > this.pendingHitstopMs) this.pendingHitstopMs = Math.min(60, hs)
        if (sh > this.pendingShakePx) this.pendingShakePx = Math.min(10, sh)
      },
    }
    return this.saberVfx.handleEvent(evt, ctx) || this.staffVfx.handleEvent(evt, ctx) || this.shaolinVfx.handleEvent(evt, ctx)
  }

  private dispatchParryRiposteFinisher(evt: SkillVfxEvent, wx: number, wy: number, wz: number, radiusM: number, ttlSec: number): void {
    const v3 = evt.vfx3d
    const s = Math.max(1.1, Math.min(1.6, radiusM * 0.62))
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', colorHex: 0xffe07a, hdrIntensity: 1.9,
      wx, wy: wy + 1.05, wz, rotationRad: evt.rotationRad, scaleM: s * 1.1, ttlSec: Math.min(0.36, ttlSec),
    })
    this.pools.spawnMeshFx({
      meshKind: 'slash_arc_wide', textureSlot: 'tex_util_ink_splash', colorHex: 0xff3b4f, hdrIntensity: 1.75,
      wx, wy: wy + 1.15, wz, rotationRad: evt.rotationRad, scaleM: s * 1.05, ttlSec: Math.min(0.4, ttlSec),
    })
    this.decals.spawnBurstDecal({
      wx, wz, radiusM: s, textureSlot: 'tex_tho_quake_shockwave', colorHex: 0xff4c55, hdrIntensity: 1.65,
      blendMode: 'additive', ttlSec: Math.max(0.45, ttlSec), groundHeightFn: this.groundHeightFn,
    })
    this.pools.spawnImpactLight(wx, wy, wz, 0xff5544, v3?.lightRadiusM ?? 5.5, 2.2, this.lastNightFactor)
    this.pendingHitstopMs = Math.max(this.pendingHitstopMs, Math.min(60, v3?.hitstopMs ?? 60))
    this.pendingShakePx = Math.max(this.pendingShakePx, Math.min(10, v3?.cameraShakePx ?? 6))
  }

  private dispatchParryClash(evt: SkillVfxEvent, wx: number, wy: number, wz: number, radiusM: number, ttlSec: number): void {
    const v3 = evt.vfx3d
    const domeScale = Math.max(0.45, Math.min(0.8, radiusM * 0.32))
    const sparkScale = Math.max(0.35, Math.min(0.55, radiusM * 0.22))
    this.pools.spawnMeshFx({
      meshKind: 'shield_dome', textureSlot: 'tex_kim_vajra_ring', colorHex: 0xf0b23a, hdrIntensity: 1.2, opacityScale: 0.58,
      wx, wy: wy + 0.1, wz, rotationRad: evt.rotationRad, scaleM: domeScale, ttlSec: Math.min(0.2, ttlSec),
    })
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: v3?.textureSlot ?? 'tex_hit_spark_cross', colorHex: 0xffc65c,
      hdrIntensity: Math.min(1.35, v3?.hdrIntensity ?? 1.32), opacityScale: 0.82,
      wx, wy: wy + 1.05, wz, rotationRad: evt.rotationRad, scaleM: sparkScale, ttlSec: Math.min(0.14, ttlSec),
    })
    this.pools.spawnImpactLight(wx, wy, wz, 0xffcc55, v3?.lightRadiusM ?? 3.6, 1.35, this.lastNightFactor)
    this.pendingHitstopMs = Math.max(this.pendingHitstopMs, Math.min(60, v3?.hitstopMs ?? 40))
    this.pendingShakePx = Math.max(this.pendingShakePx, Math.min(10, v3?.cameraShakePx ?? 4))
  }

  private dispatchFloatingText(evt: SkillVfxEvent, wx: number, wy: number, wz: number, ttlSec: number, baseHex: number): void {
    const callout = resolveCombatCalloutStyle(evt.burstKind, evt.labelText)
    if (callout) {
      const text = evt.labelText && !evt.labelText.startsWith('combat.callout.') ? evt.labelText : callout.label
      this.pools.spawnFloatingText(wx + 0.25, wy + callout.yOffset, wz, text, callout.color, callout.fontSize, ttlSec, 0.96); return
    }
    const raw = evt.labelText ?? (evt.amount !== undefined ? `${Math.round(evt.amount)}` : '')
    this.pools.spawnFloatingText(wx + 0.42, wy + 3.25, wz, evt.isCrit && raw ? `${raw}!` : raw, evt.isCrit ? '#ffd666' : elementHexToCss(baseHex), evt.isCrit ? 34 : 28, ttlSec, 0.92)
    if (evt.burstKind === 'damage' || evt.burstKind === 'crit') {
      const p = this.coordMapper.coreToWorldXZ(evt.x, evt.y + 28)
      this.staffVfx.spawnTargetHitImpact(p.wx, this.groundHeightFn(p.wx, p.wz), p.wz, baseHex, Boolean(evt.isCrit))
    }
  }

  private dispatchReactionBurst(evt: SkillVfxEvent, wx: number, wy: number, wz: number, radiusM: number, ttlSec: number): void {
    const reactHex = evt.reactionRelation === 'khac' ? 0xe84848 : 0xf2ba44
    this.pools.spawnMeshFx({
      meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flash_burst', colorHex: reactHex, hdrIntensity: 2.5,
      wx, wy: wy + 0.14, wz, rotationRad: evt.rotationRad, scaleM: radiusM * 1.15, ttlSec,
    })
    this.decals.spawnBurstDecal({
      wx, wz, radiusM: radiusM * 1.1, textureSlot: 'tex_kim_vajra_ring',
      colorHex: reactHex, hdrIntensity: 2.2, blendMode: 'additive', ttlSec, groundHeightFn: this.groundHeightFn,
    })
    this.pools.spawnImpactLight(wx, wy, wz, reactHex, Math.max(4, radiusM * 2), 2.4, this.lastNightFactor)
    if (!evt.reactionId) return
    const display = REACTION_DISPLAY_NAMES[evt.reactionId] ?? evt.reactionId
    this.pools.spawnFloatingText(wx, wy + 3.35, wz, display, evt.reactionRelation === 'khac' ? '#ff9d9d' : '#ffd87a', 26, ttlSec, 0.55)
  }

  private dispatchMeshSkillEvent(
    evt: SkillVfxEvent, endWx: number, endY: number, endWz: number, radiusM: number, ttlSec: number, baseHex: number,
  ): void {
    const v3 = evt.vfx3d
    const fallback = resolveFallbackMeshAndTex(evt)
    const meshKind = v3?.meshKind ?? fallback.meshKind
    const textureSlot = v3?.textureSlot ?? fallback.textureSlot
    const colorHex = v3 ? parseHexColor(v3.lightColorHex, getElementHexNumber(v3.elementPalette)) : baseHex
    const tuned = resolveMeshFxTuning(evt, textureSlot, radiusM, ttlSec)
    const startPos = this.coordMapper.coreToWorldXZ(evt.fromX ?? evt.x, evt.fromY ?? evt.y)
    const isProj = evt.kind === 'projectile'
    const yLift = meshKind === 'shockwave_ring' || meshKind === 'vortex_pillar' || meshKind === 'shield_dome' ? 0.08 : 1.08

    this.pools.spawnMeshFx({
      meshKind, textureSlot, colorHex, hdrIntensity: tuned.hdr, opacityScale: tuned.opacityScale,
      wx: isProj ? startPos.wx : endWx,
      wy: (isProj ? this.groundHeightFn(startPos.wx, startPos.wz) : endY) + yLift,
      wz: isProj ? startPos.wz : endWz,
      endWx, endWy: endY + 1.1, endWz,
      rotationRad: evt.rotationRad, scaleM: tuned.scaleM, ttlSec: tuned.ttlSec, rows: v3?.subUvRows, cols: v3?.subUvCols,
    })
    if (v3?.groundConform || (meshKind === 'shockwave_ring' && textureSlot !== 'tex_hit_flash_burst')) {
      const meta = this.assetBank.getTexture(textureSlot).meta
      this.decals.spawnBurstDecal({
        wx: endWx, wz: endWz, radiusM: radiusM * 1.05, textureSlot, colorHex, hdrIntensity: tuned.hdr,
        blendMode: meta?.blendMode ?? 'additive', ttlSec, rows: v3?.subUvRows ?? meta?.rows, cols: v3?.subUvCols ?? meta?.cols,
        rotationRad: evt.rotationRad, groundHeightFn: this.groundHeightFn,
      })
    }
    const lightRadius = v3?.lightRadiusM ?? (evt.isCrit ? 5.0 : 2.8)
    if (lightRadius > 0.1) this.pools.spawnImpactLight(endWx, endY, endWz, colorHex, lightRadius, tuned.hdr, this.lastNightFactor)
    if (v3?.presetId) this.spawnPresetAccent(v3.presetId, endWx, endY, endWz, evt.rotationRad, radiusM, ttlSec)
    if (v3 && v3.hitstopMs > this.pendingHitstopMs) this.pendingHitstopMs = Math.min(60, v3.hitstopMs)
    if (v3 && v3.cameraShakePx > this.pendingShakePx) this.pendingShakePx = Math.min(10, v3.cameraShakePx)
  }

  private spawnPresetAccent(
    presetId: string, wx: number, wy: number, wz: number, rotationRad: number, radiusM: number, ttlSec: number,
  ): void {
    if (presetId === 'da_cau_jab') {
      this.pools.spawnMeshFx({
        meshKind: 'shockwave_ring', textureSlot: 'tex_hit_spark_cross', colorHex: 0xffb85c, hdrIntensity: 1.25, opacityScale: 0.76,
        wx, wy: wy + 1.05, wz, rotationRad, scaleM: Math.max(0.35, Math.min(0.52, radiusM * 0.22)), ttlSec: Math.min(0.14, ttlSec),
      })
      return
    }
    if (presetId === 'da_cau_hook') {
      this.pools.spawnMeshFx({
        meshKind: 'slash_arc_crescent', textureSlot: 'tex_util_ink_splash', colorHex: 0xffe0b2, hdrIntensity: 1.55,
        wx, wy: wy + 1.12, wz, rotationRad: rotationRad + 0.18, scaleM: radiusM * 0.92, ttlSec: Math.min(0.26, ttlSec),
      })
      return
    }
    if (presetId === 'da_cau_finisher') {
      this.decals.spawnBurstDecal({
        wx, wz, radiusM: radiusM * 0.92, textureSlot: 'tex_tho_ground_crater', colorHex: 0xd99b52, hdrIntensity: 1.25,
        blendMode: 'alpha', ttlSec: Math.max(0.65, ttlSec * 1.45), opacity: 0.92, rotationRad, groundHeightFn: this.groundHeightFn,
      })
    }
  }

  private stepClickPulses(dt: number): void {
    for (let i = this.clickPulses.length - 1; i >= 0; i -= 1) {
      const p = this.clickPulses[i]!
      p.elapsedSec += dt
      const t = Math.min(1, p.elapsedSec / p.ttlSec)
      const s = 0.28 + t * 0.65
      p.mesh.scale.set(s, 1, s)
      p.material.opacity = (1 - t) * 0.85
      if (t >= 1) { p.mesh.parent?.remove(p.mesh); p.material.dispose(); this.clickPulses.splice(i, 1) }
    }
  }

  private stepGuidingWind(dt: number, px: number, py: number): void {
    if (!this.windTarget) return
    const p0 = this.coordMapper.coreToWorldXZ(px, py)
    const p1 = this.coordMapper.coreToWorldXZ(this.windTarget.x, this.windTarget.y)
    const dx = p1.wx - p0.wx; const dz = p1.wz - p0.wz
    const dist = Math.hypot(dx, dz)
    if (!Number.isFinite(dist) || dist < 0.65) { for (const m of this.windMotes) m.visible = false; return }
    this.windClockSec += dt
    const span = Math.min(5.2, dist * 0.85)
    const dirX = dx / dist; const dirZ = dz / dist
    const yaw = Math.atan2(dirX, dirZ)
    for (let i = 0; i < this.windMotes.length; i += 1) {
      const m = this.windMotes[i]!
      const phase = (this.windClockSec * 0.95 + i * 0.167) % 1
      const along = 0.5 + phase * span
      const sway = Math.sin(phase * Math.PI * 2 + i) * 0.32
      const mx = p0.wx + dirX * along - dirZ * sway
      const mz = p0.wz + dirZ * along + dirX * sway
      m.visible = true
      m.position.set(mx, this.groundHeightFn(mx, mz) + 0.55 + Math.sin(phase * Math.PI) * 0.35, mz)
      m.rotation.set(0, yaw, 0)
    }
  }

  public getVfxStats(): Ws3dVfxStatsSnapshot {
    const bank = this.assetBank.getStats()
    return {
      meshPackLoaded: bank.meshPackLoaded,
      activeMeshFxCount: this.pools.getActiveMeshCount() + this.decals.getActiveBurstCount() + this.shaolinVfx.getActiveCount() + this.staffVfx.getActiveCount() + this.saberVfx.getActiveCount() + this.debuffVisuals.getActiveCount(),
      activeProjectileCount: this.pools.getActiveProjectileCount(), activeGroundZoneCount: this.decals.getActiveZoneCount(),
      activeLightCount: this.pools.getActiveLightCount(), totalNativeMeshes: bank.totalNativeMeshes, totalNativeTextures: bank.totalNativeTextures,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.pendingEvents.length = 0
    for (const p of this.clickPulses) { p.mesh.parent?.remove(p.mesh); p.material.dispose() }
    this.clickPulses.length = 0; this.clickRingGeo.dispose()
    this.windGeo.dispose(); this.windJadeMat.dispose(); this.windGoldMat.dispose()
    this.debuffVisuals.dispose(); this.saberVfx.dispose(); this.staffVfx.dispose(); this.shaolinVfx.dispose(); this.decals.dispose(); this.pools.dispose(); this.assetBank.dispose()
    this.root.parent?.remove(this.root)
  }
}
