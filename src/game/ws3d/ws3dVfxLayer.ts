// 3D HD-2D combat VFX layer: native 3D meshes, terrain-conforming decals, zero-GC pools, click rings, and Guiding Wind.

import * as THREE from 'three'
import { elementToPianxiang } from '@/core/combat/weaponKeyBridge'
import type { ElementOrPhysical } from '@/core/contracts/combat'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { BacMinhSatTranVisualState, HeartMethodAuraVisualState, SkillVfxEvent, WorldActorVisualState, WorldGroundZoneVisualState, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { elementHexToCss, getElementHexNumber, resolveCombatCalloutStyle } from './ws3dActorCanvas'
import type { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dBodyAuraController } from './ws3dBodyAura'
import { Ws3dDebuffVisualsController } from './ws3dDebuffVisuals'
import { Ws3dHeartMethodAuraController } from './ws3dHeartMethodAura'
import { Ws3dDrillVoYPulseController } from './ws3dHeroActionTrigger'
import { Ws3dGuidingWindController, type GuidingWindStatsSnapshot } from './ws3dGuidingWind'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import { Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxPools } from './ws3dVfxPools'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import { Ws3dBasicAndAgileVfxController } from './ws3dVfxBasicAndAgile'
import type { LangBaMicroSidestepListener } from './ws3dVfxThanPhap'
import { Ws3dVfxBossKitController } from './ws3dVfxBossKit'
import { Ws3dVfxBossTelegraphManager } from './ws3dVfxBossTelegraph'
import { Ws3dVfxGiangHoController } from './ws3dVfxGiangHo'
import { Ws3dVfxThieuLamController } from './ws3dVfxThieuLam'
import { Ws3dVfxVoDangController } from './ws3dVfxVoDang'
import { Ws3dOverheadWeaponVfxController } from './ws3dVfxOverheadWeapon'
import { Ws3dVfxLegacyBridge } from './ws3dVfxLegacyBridge'
import type { Ws3dStarterFistVfxController } from './ws3dVfxStarterFist'
import type { Ws3dShaolinVfxController } from './ws3dVfxShaolinPresets'
import type { Ws3dShaolinSaberVfxController } from './ws3dVfxShaolinSaber'
import type { Ws3dShaolinStaffVfxController } from './ws3dVfxShaolinStaff'
import type { Ws3dVoDangChanVoVfxController } from './ws3dVfxVoDangChanVo'
import type { Ws3dVoDangVfxController, SwordTipWorldResolverFn } from './ws3dVfxVoDangPresets'
import type { Ws3dVoDangQuyenVfxController } from './ws3dVfxVoDangQuyen'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import { prewarmVfxGpuProgramsAsync, prewarmVfxGpuProgramsSync } from './ws3dHostPrewarm'
import {
  isLegacyWeaponImpactSuppressedPreset, isProjectileCastSkipEvent, resolveCanonicalPresetAlias,
  resolveDecalAndSecondaryPolicy, resolveMeleeSwingAnchorMode, resolveSelectiveBloomParams,
  resolveTrackedPlayerAutoSkillPreset, resolveVfxEventRadiusM, WS3D_VFX_HERO_FORWARD_OFFSET_M,
} from './ws3dVfxScalePolicy'
import { Ws3dTravelRespawnVfxController, type HeroArrivalReformVariant, type HeroSilhouetteBounds } from './ws3dTravelRespawnVfx'
import { Ws3dKyNgoVfxController } from './ws3dKyNgoVfx'

export interface Ws3dVfxStatsSnapshot {
  readonly meshPackLoaded: boolean; readonly activeMeshFxCount: number; readonly activeProjectileCount: number
  readonly activeGroundZoneCount: number; readonly activeLightCount: number
  readonly totalNativeMeshes: number; readonly totalNativeTextures: number
}
export interface Ws3dPresentationImpulses { readonly hitstopMs: number; readonly cameraShakePx: number }
interface Ws3dVfxUpdateOptions {
  readonly activeProjectiles?: readonly WorldProjectileVisualState[]; readonly activeGroundZones?: readonly WorldGroundZoneVisualState[]
  readonly activeEnemies?: readonly WorldActorVisualState[]; readonly nightFactor?: number
  readonly playerEquippedWeaponType?: string | null
  readonly playerAttackSpeed?: number
  readonly playerBodyWx?: number; readonly playerBodyWz?: number; readonly playerFootY?: number; readonly heroGroundY?: number
  readonly playerActiveAnimClip?: string | null; readonly playerWeaponAuraKind?: string | null
  readonly playerBodyAuraKind?: string | null; readonly playerWard?: number; readonly playerMaxHp?: number; readonly playerAlive?: boolean
  readonly playerGroundAuraKind?: string | null; readonly playerBaguaLitMask?: number
  readonly playerHeartMethodAura?: HeartMethodAuraVisualState | null; readonly playerHeartMethodAuraPixelSnap?: boolean
  readonly playerInCombat?: boolean; readonly playerIsResting?: boolean; readonly playerIsMoving?: boolean
  readonly playerTransformBuffRemainingSec?: number; readonly playerFacingYawRad?: number
  readonly playerTransitionHidden?: boolean; readonly heroSilhouetteBounds?: HeroSilhouetteBounds
  readonly heroActiveActionClip?: string | null
  readonly playerLangBaStanceActive?: boolean; readonly playerLangBaPalaceRadiusM?: number; readonly playerLangBaFusionActive?: boolean
  readonly bacMinhSatTran?: BacMinhSatTranVisualState
}
interface PendingDelayedEvent { readonly event: SkillVfxEvent; delayRemainingSec: number }

const MAX_SEEN_IDS = 512; const NOOP_RAYCAST = (): void => undefined
const I18N_KEY_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)+$/
const DMG_POPUP_DX = [-0.34, 0.42, -0.18, 0.28, -0.46, 0.52] as const
const DMG_POPUP_DY = [3.15, 3.38, 3.56, 3.22, 3.44, 3.64] as const
const PIANXIANG_BURST_TEXTURE: Readonly<Record<PianxiangId, string>> = {
  gang: 'tex_kim_vajra_ring',
  du: 'tex_moc_venom_splash',
  yin: 'tex_thuy_water_splash',
  yang: 'tex_hoa_fire_burst',
  rou: 'tex_tho_quake_shockwave',
}

function resolveBurstTextureForEvent(element: ElementOrPhysical): string {
  if (element === 'physical') return 'tex_hit_flash_burst'
  return PIANXIANG_BURST_TEXTURE[elementToPianxiang(element)] ?? 'tex_hit_flash_burst'
}

function parseHexColor(hexStr: string | undefined, fallback: number): number {
  return hexStr && /^#[0-9a-fA-F]{6}$/.test(hexStr) ? Number.parseInt(hexStr.slice(1), 16) : fallback
}

function resolveMeshFxTuning(
  evt: SkillVfxEvent, textureSlot: string, radiusM: number, ttlSec: number, defaultBlend?: 'additive' | 'alpha',
): { readonly hdr: number; readonly scaleM: number; readonly ttlSec: number; readonly opacityScale: number; readonly blendMode: 'additive' | 'alpha' } {
  const v3 = evt.vfx3d
  const presetId = v3?.presetId ?? evt.burstKind
  const bloom = resolveSelectiveBloomParams(presetId, textureSlot, v3?.hdrIntensity ?? 1.05, defaultBlend)
  if (textureSlot === 'tex_hit_flash_burst') {
    return {
      hdr: bloom.hdrIntensity, scaleM: Math.max(0.32, Math.min(0.55, radiusM * 0.28)),
      ttlSec: Math.min(0.14, ttlSec), opacityScale: bloom.opacityScale, blendMode: bloom.blendMode,
    }
  }
  return { hdr: bloom.hdrIntensity, scaleM: radiusM, ttlSec, opacityScale: bloom.opacityScale, blendMode: bloom.blendMode }
}

function resolveFallbackMeshAndTex(evt: SkillVfxEvent): { readonly meshKind: Ws3dVfxMeshKind; readonly textureSlot: string } {
  if (evt.kind === 'projectile') return { meshKind: 'projectile_bolt', textureSlot: 'tex_trail_qi_ribbon' }
  if (evt.kind === 'heal_pulse') return { meshKind: 'shield_dome', textureSlot: 'tex_util_radial_glow' }
  if (evt.kind === 'death_dissolve') return { meshKind: 'shockwave_ring', textureSlot: 'tex_util_radial_glow' }
  if (evt.burstKind === 'melee_slash') return { meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sword_light' }
  return { meshKind: 'shockwave_ring', textureSlot: resolveBurstTextureForEvent(evt.element) }
}

export class Ws3dVfxLayer {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache | null
  private readonly assetBank: Ws3dVfxAssetBank; private readonly decals: Ws3dVfxDecalManager; private readonly pools: Ws3dVfxPools
  private readonly basicAndAgileVfx: Ws3dBasicAndAgileVfxController
  private readonly giangHoVfx: Ws3dVfxGiangHoController
  private readonly thieuLamVfx: Ws3dVfxThieuLamController
  private readonly voDangPixelVfx: Ws3dVfxVoDangController
  private readonly bossTelegraph: Ws3dVfxBossTelegraphManager
  private readonly bossKit: Ws3dVfxBossKitController
  private readonly overheadWeaponVfx: Ws3dOverheadWeaponVfxController
  private readonly drillVoYPulse = new Ws3dDrillVoYPulseController()
  private readonly legacy: Ws3dVfxLegacyBridge
  private readonly bodyAura: Ws3dBodyAuraController; private readonly heartMethodAura: Ws3dHeartMethodAuraController; private readonly debuffVisuals: Ws3dDebuffVisualsController
  private readonly guidingWind = new Ws3dGuidingWindController()
  private readonly travelRespawnVfx = new Ws3dTravelRespawnVfxController()
  private readonly kyNgoVfx: Ws3dKyNgoVfxController
  private readonly seenIds = new Set<string>(); private readonly seenOrder: string[] = []
  private readonly lastWeaponImpactTimeByCell = new Map<string, number>()
  private readonly pendingEvents: PendingDelayedEvent[] = []
  private currentZoneDef: WorldZoneDef | null = null; private currentHeightfield: Ws3dHeightfield | null = null
  private elapsedClockSec = 0; private lastNightFactor = 0
  private lastHeroWx = 0; private lastHeroY = 0; private lastHeroFootY = 0; private lastHeroWz = 0
  private lastPlayerWeaponType: string | null = null
  private lastPlayerSkillPreset: string | null = null
  private pendingHitstopMs = 0; private pendingShakePx = 0; private dmgPopupSlot = 0; private calloutStackSlot = 0; private lastCalloutClockSec = -1
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER; private groundHeightFn: (wx: number, wz: number) => number = () => 0; private disposed = false
  private readonly translate?: (key: string) => string

  constructor(assetCache?: Ws3dAssetCache | null, translate?: (key: string) => string) {
    this.translate = translate
    // Do NOT hide WS3D_VfxLayer.root itself in planar reflection: PointLights inside pools.root must stay visible = true
    // across all passes so Three.js NUM_POINT_LIGHTS never recompiles shaders twice per frame.
    this.root.name = 'WS3D_VfxLayer'; this.root.raycast = NOOP_RAYCAST
    this.assetCache = assetCache ?? null
    this.assetBank = new Ws3dVfxAssetBank(assetCache)
    this.decals = new Ws3dVfxDecalManager(this.assetBank); this.pools = new Ws3dVfxPools(this.assetBank)
    this.basicAndAgileVfx = new Ws3dBasicAndAgileVfxController(this.assetBank, this.decals, this.pools)
    this.giangHoVfx = new Ws3dVfxGiangHoController(this.assetBank, this.pools)
    this.thieuLamVfx = new Ws3dVfxThieuLamController(this.assetBank, this.pools)
    this.voDangPixelVfx = new Ws3dVfxVoDangController(this.assetBank, this.pools)
    this.bossTelegraph = new Ws3dVfxBossTelegraphManager()
    this.bossKit = new Ws3dVfxBossKitController(this.assetBank, this.pools)
    this.overheadWeaponVfx = new Ws3dOverheadWeaponVfxController(this.assetBank)
    this.legacy = new Ws3dVfxLegacyBridge(this.root, this.assetBank, this.decals, this.pools)
    this.bodyAura = new Ws3dBodyAuraController(this.assetBank)
    this.heartMethodAura = new Ws3dHeartMethodAuraController(this.assetBank)
    this.debuffVisuals = new Ws3dDebuffVisualsController(this.assetBank)
    this.kyNgoVfx = new Ws3dKyNgoVfxController(this.pools)
    const hiddenRoots = [this.decals.root, this.basicAndAgileVfx.root, this.giangHoVfx.root, this.thieuLamVfx.root, this.voDangPixelVfx.root, this.bossTelegraph.root, this.bossKit.root, this.overheadWeaponVfx.root, this.bodyAura.root, this.heartMethodAura.root, this.debuffVisuals.root, this.guidingWind.root, this.travelRespawnVfx.root, this.kyNgoVfx.root]
    for (const r of hiddenRoots) { r.userData.ws3dHideInReflection = true; setWs3dSubtreeActive(r, false) }
    this.root.add(this.decals.root, this.pools.root, this.basicAndAgileVfx.root, this.giangHoVfx.root, this.thieuLamVfx.root, this.voDangPixelVfx.root, this.bossTelegraph.root, this.bossKit.root, this.overheadWeaponVfx.root, this.bodyAura.root, this.heartMethodAura.root, this.debuffVisuals.root, this.guidingWind.root, this.travelRespawnVfx.root, this.kyNgoVfx.root)
    this.assetBank.preloadCorePack()
  }

  public attachRenderer(renderer: THREE.WebGLRenderer | null): void {
    this.assetBank.setOnTextureLoaded(
      renderer && typeof renderer.initTexture === 'function'
        ? (tex) => {
            if (this.assetCache) this.assetCache.enqueueGpuTextureUpload(tex)
            else { try { renderer.initTexture(tex) } catch { /* ignore headless mock */ } }
          }
        : null,
    )
  }

  public prewarmGpuPrograms(
    renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene | null,
  ): void {
    if (!this.disposed) prewarmVfxGpuProgramsSync(this.root, renderer, scene, camera, targetScene)
  }

  public async prewarmGpuProgramsAsync(
    renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera,
    targetScene?: THREE.Scene | null, onRestoreTarget?: () => void,
  ): Promise<void> {
    if (!this.disposed) await prewarmVfxGpuProgramsAsync(this.root, renderer, scene, camera, targetScene, onRestoreTarget)
    else onRestoreTarget?.()
  }

  public setCoordMapper(mapper: Ws3dCoordMapper): void { this.coordMapper = mapper; this.syncGuidingWindContext() }
  public setReflectionExcluder(fn: ((obj: THREE.Object3D) => void) | null): void { this.legacy.setReflectionExcluder(fn) }
  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void {
    this.groundHeightFn = fn
    this.syncGuidingWindContext()
  }
  public setGuidingWindNavigationContext(zoneDef: WorldZoneDef | null, heightfield: Ws3dHeightfield | null): void {
    this.currentZoneDef = zoneDef
    this.currentHeightfield = heightfield
    this.syncGuidingWindContext()
  }
  private syncGuidingWindContext(): void {
    this.guidingWind.setNavigationContext({ zoneDef: this.currentZoneDef, heightfield: this.currentHeightfield, coordMapper: this.coordMapper, groundHeightFn: this.groundHeightFn })
  }
  public setHeroHandPositionResolver(fn: ((outLeft: THREE.Vector3, outRight: THREE.Vector3) => boolean) | null): void {
    this.legacy.setHandPositionResolver(fn)
  }
  public setHeroSwordTipResolver(fn: SwordTipWorldResolverFn | null): void { this.legacy.setSwordTipPositionResolver(fn) }
  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void {
    this.basicAndAgileVfx.setHeroAfterimageSpawner(fn)
    this.thieuLamVfx.setHeroAfterimageSpawner(fn)
    this.legacy.setHeroAfterimageSpawner(fn)
  }
  public attachModularSwordTemplate(template: THREE.Object3D): void { this.legacy.attachModularSwordTemplate(template) }
  public isWorldPointInBigDipper(wx: number, wz: number): boolean { return this.legacy.isWorldPointInBigDipper(wx, wz) }
  public setLangBaMicroSidestepListener(fn: LangBaMicroSidestepListener | null): void {
    this.basicAndAgileVfx.setLangBaMicroSidestepListener(fn)
  }
  public setPlayerEquippedWeaponType(weaponType: string | null | undefined): void { this.lastPlayerWeaponType = weaponType ?? null }
  public setPlayerAttackSpeed(attackSpeed: number | null | undefined): void {
    this.overheadWeaponVfx.setAttackSpeed(attackSpeed)
    const normalized = typeof attackSpeed === 'number' && Number.isFinite(attackSpeed) && attackSpeed > 0 ? attackSpeed : 1
    this.basicAndAgileVfx.setAttackSpeed(normalized)
    this.giangHoVfx.setAttackSpeed(normalized)
    this.thieuLamVfx.setAttackSpeed(normalized)
    this.voDangPixelVfx.setAttackSpeed(normalized)
  }
  public isHeroVisualVanished(): boolean { return this.legacy.isHeroVisualVanished() }
  public getBodyAuraController(): Ws3dBodyAuraController { return this.bodyAura }
  public getHeartMethodAuraController(): Ws3dHeartMethodAuraController { return this.heartMethodAura }
  public getDebuffVisualsController(): Ws3dDebuffVisualsController { return this.debuffVisuals }
  public getTravelRespawnRoot(): THREE.Group { return this.travelRespawnVfx.root }
  public getVoDangVfxController(): Ws3dVoDangVfxController { return this.legacy.ensureVoDang() }
  public getVoDangQuyenVfxController(): Ws3dVoDangQuyenVfxController { return this.legacy.ensureQuyen() }
  public getVoDangChanVoVfxController(): Ws3dVoDangChanVoVfxController { return this.legacy.ensureChanVo() }
  // Private accessors retained for zero-change compatibility with sect skill telemetry tests.
  private get starterFistVfx(): Ws3dStarterFistVfxController { return this.legacy.ensureStarterFist() }
  private get shaolinVfx(): Ws3dShaolinVfxController { return this.legacy.ensureShaolin() }
  private get staffVfx(): Ws3dShaolinStaffVfxController { return this.legacy.ensureStaff() }
  private get saberVfx(): Ws3dShaolinSaberVfxController { return this.legacy.ensureSaber() }
  private get voDangVfx(): Ws3dVoDangVfxController { return this.legacy.ensureVoDang() }
  private get quyenVfx(): Ws3dVoDangQuyenVfxController { return this.legacy.ensureQuyen() }
  private get chanVoVfx(): Ws3dVoDangChanVoVfxController { return this.legacy.ensureChanVo() }
  public getGiangHoVfxController(): Ws3dVfxGiangHoController { return this.giangHoVfx }
  public getThieuLamVfxController(): Ws3dVfxThieuLamController { return this.thieuLamVfx }
  public getVoDangPixelVfxController(): Ws3dVfxVoDangController { return this.voDangPixelVfx }
  public getBasicAndAgileVfxController(): Ws3dBasicAndAgileVfxController { return this.basicAndAgileVfx }
  public getBossTelegraphManager(): Ws3dVfxBossTelegraphManager { return this.bossTelegraph }
  public getBossKitController(): Ws3dVfxBossKitController { return this.bossKit }
  public spawnBossDefeatDissolve(wx: number, groundY: number, wz: number): void {
    if (!this.disposed) this.bossKit.spawnBossDefeatDissolve(wx, groundY, wz, this.lastNightFactor)
  }
  public playHeroDisintegrate(): void { if (!this.disposed) { setWs3dSubtreeActive(this.travelRespawnVfx.root, true); this.travelRespawnVfx.playDisintegrate() } }
  public playHeroDepartureSeal(): void { if (!this.disposed) { setWs3dSubtreeActive(this.travelRespawnVfx.root, true); this.travelRespawnVfx.playDepartureSeal() } }
  public playHeroArrivalReform(variant: HeroArrivalReformVariant): void { if (!this.disposed) { setWs3dSubtreeActive(this.travelRespawnVfx.root, true); this.travelRespawnVfx.playArrivalReform(variant) } }
  public getTravelRespawnVfxController(): Ws3dTravelRespawnVfxController { return this.travelRespawnVfx }

  public setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void {
    this.guidingWind.setTarget(point); setWs3dSubtreeActive(this.guidingWind.root, this.guidingWind.getStats().active)
  }

  public triggerGuidingWindPulse(durationSec = 4.5, _originCore?: { readonly x: number; readonly y: number }): boolean {
    if (this.disposed) return false
    const ok = this.guidingWind.triggerPulse(durationSec); setWs3dSubtreeActive(this.guidingWind.root, this.guidingWind.getStats().active); return ok
  }

  public getGuidingWindWaypoints(): readonly WorldPoint[] {
    return this.guidingWind.getWaypoints()
  }

  public getGuidingWindStats(): GuidingWindStatsSnapshot {
    return this.guidingWind.getStats()
  }

  public prefetchPresetIds(presetIds: readonly string[]): void {
    if (this.disposed) return
    for (const presetId of presetIds) {
      const evt: SkillVfxEvent = {
        id: `prefetch_${presetId}`, kind: 'skill_burst', burstKind: presetId, element: 'physical',
        vfxPackId: null, worldScale: 1, anchorPlane: 'body_25d', verticalOffsetPx: 0,
        x: 0, y: 0, radiusPx: 60, delayMs: 0, ttlMs: 300, rotationRad: 0,
        vfx3d: {
          presetId, meshKind: 'shockwave_ring', textureSlot: 'tex_hit_flash_burst', elementPalette: 'physical',
          hdrIntensity: 1, lightRadiusM: 0, lightColorHex: '#ffffff', hitstopMs: 0, cameraShakePx: 0, groundConform: false,
        },
      }
      this.basicAndAgileVfx.prefetchForEvent(evt); this.giangHoVfx.prefetchForEvent(evt)
      this.thieuLamVfx.prefetchForEvent(evt); this.voDangPixelVfx.prefetchForEvent(evt)
    }
  }

  public spawnMovePulse(coreX: number, coreY: number): void {
    if (this.disposed) return
    const pos = this.coordMapper.coreToWorldXZ(coreX, coreY)
    this.pools.spawnClickPulse(pos.wx, this.groundHeightFn(pos.wx, pos.wz) + 0.05, pos.wz)
  }

  public enqueueEvents(events: readonly SkillVfxEvent[]): void {
    if (this.disposed) return
    for (const evt of events) {
      if (this.seenIds.has(evt.id)) continue
      this.seenIds.add(evt.id); this.seenOrder.push(evt.id)
      if (this.seenOrder.length > MAX_SEEN_IDS) { const old = this.seenOrder.shift(); if (old) this.seenIds.delete(old) }
      if (evt.delayMs > 0) {
        this.basicAndAgileVfx.prefetchForEvent(evt); this.giangHoVfx.prefetchForEvent(evt); this.thieuLamVfx.prefetchForEvent(evt); this.voDangPixelVfx.prefetchForEvent(evt)
        const trackedPreset = resolveTrackedPlayerAutoSkillPreset(evt)
        if (trackedPreset) this.lastPlayerSkillPreset = trackedPreset
        this.pendingEvents.push({ event: evt, delayRemainingSec: evt.delayMs * 0.001 })
      } else {
        this.dispatchEvent(evt)
      }
    }
  }

  public consumePresentationImpulses(): Ws3dPresentationImpulses {
    const out = { hitstopMs: this.pendingHitstopMs, cameraShakePx: this.pendingShakePx }
    this.pendingHitstopMs = 0; this.pendingShakePx = 0
    return out
  }

  public update(deltaSec: number, playerCoreX: number, playerCoreY: number, yawAngle: number, options: Ws3dVfxUpdateOptions = {}): void {
    if (this.disposed) return
    const dt = Math.min(0.1, Math.max(0, deltaSec))
    this.elapsedClockSec += dt; this.lastNightFactor = options.nightFactor ?? this.lastNightFactor
    if (options.playerEquippedWeaponType !== undefined) this.lastPlayerWeaponType = options.playerEquippedWeaponType
    if (options.playerAttackSpeed !== undefined) {
      this.overheadWeaponVfx.setAttackSpeed(options.playerAttackSpeed)
      this.basicAndAgileVfx.setAttackSpeed(options.playerAttackSpeed)
      this.giangHoVfx.setAttackSpeed(options.playerAttackSpeed)
      this.thieuLamVfx.setAttackSpeed(options.playerAttackSpeed)
      this.voDangPixelVfx.setAttackSpeed(options.playerAttackSpeed)
    }
    const heroW = this.coordMapper.coreToWorldXZ(playerCoreX, playerCoreY)
    const bodyWx = options.playerBodyWx ?? heroW.wx
    const bodyWz = options.playerBodyWz ?? heroW.wz
    this.lastHeroWx = bodyWx; this.lastHeroWz = bodyWz
    this.lastHeroY = options.heroGroundY !== undefined && Number.isFinite(options.heroGroundY) ? options.heroGroundY : this.groundHeightFn(bodyWx, bodyWz)
    this.lastHeroFootY = options.playerFootY !== undefined && Number.isFinite(options.playerFootY) ? options.playerFootY : this.lastHeroY
    if (options.heroActiveActionClip !== undefined) {
      this.stepDrillOverheadVoY(dt, options.heroActiveActionClip, this.lastPlayerWeaponType, { wx: this.lastHeroWx, wy: this.lastHeroFootY, wz: this.lastHeroWz })
    }

    for (let i = this.pendingEvents.length - 1; i >= 0; i -= 1) {
      const item = this.pendingEvents[i]!
      item.delayRemainingSec -= dt
      if (item.delayRemainingSec <= 0) { this.pendingEvents.splice(i, 1); this.dispatchEvent(item.event) }
    }

    this.guidingWind.update(dt, playerCoreX, playerCoreY, yawAngle, this.lastNightFactor)
    if (options.activeProjectiles) {
      const remAfterKyNgo = this.kyNgoVfx.syncProjectiles(options.activeProjectiles, this.coordMapper, this.groundHeightFn)
      const remAfterTl = this.thieuLamVfx.syncProjectiles(remAfterKyNgo, this.coordMapper, this.groundHeightFn, yawAngle)
      const remAfterVd = this.voDangPixelVfx.syncProjectiles(remAfterTl, this.coordMapper, this.groundHeightFn, yawAngle)
      const remProj = this.legacy.syncProjectiles(remAfterVd, this.coordMapper, this.groundHeightFn)
      const remAfterGh = this.giangHoVfx.syncProjectiles(remProj, this.coordMapper, this.groundHeightFn, yawAngle)
      const remAfterBoss = this.bossKit.syncProjectiles(remAfterGh, this.coordMapper, this.groundHeightFn, yawAngle)
      const remAfterBasic = this.basicAndAgileVfx.syncProjectiles(remAfterBoss, this.coordMapper, this.groundHeightFn, yawAngle)
      this.pools.syncProjectiles(remAfterBasic, this.coordMapper, this.groundHeightFn, this.elapsedClockSec)
    }
    if (options.activeGroundZones) {
      const remZones = this.bossKit.syncGroundZones(options.activeGroundZones, this.coordMapper, this.groundHeightFn)
      this.decals.syncGroundZones(remZones, this.coordMapper, this.groundHeightFn, dt)
    }
    if (options.activeEnemies) {
      this.debuffVisuals.syncEnemies(options.activeEnemies, this.coordMapper, this.groundHeightFn, dt, undefined, yawAngle)
      this.bossTelegraph.syncActiveEnemies(options.activeEnemies)
    }
    this.stepSectControllers(dt, yawAngle, options, heroW.wx, heroW.wz)
    if (this.bossTelegraph.getActiveCount() > 0) this.bossTelegraph.update(dt)
    if (this.bossKit.getActiveCount() + this.bossKit.getActiveProjectileCount() + this.bossKit.getActiveZoneCount() > 0) this.bossKit.update(dt, yawAngle); else this.bossKit.syncCameraYaw(yawAngle, dt)
    this.kyNgoVfx.syncSatTran(options.bacMinhSatTran, this.coordMapper, this.groundHeightFn, dt, this.lastNightFactor)
    if (this.kyNgoVfx.getActiveCount() > 0) this.kyNgoVfx.update(dt)
    if (this.travelRespawnVfx.getActiveCount() > 0 || this.travelRespawnVfx.root.visible) {
      this.travelRespawnVfx.update(dt, this.lastHeroWx, this.lastHeroY, this.lastHeroWz, yawAngle, options.heroSilhouetteBounds)
    }
    if (this.decals.getActiveBurstCount() > 0) this.decals.updateBursts(dt)
    this.pools.update(dt, yawAngle)
    this.syncSubRootStates()
  }

  private syncSubRootStates(): void {
    setWs3dSubtreeActive(this.decals.root, this.decals.getActiveBurstCount() + this.decals.getActiveZoneCount() > 0)
    setWs3dSubtreeActive(this.basicAndAgileVfx.root, this.basicAndAgileVfx.getActiveCount() > 0)
    setWs3dSubtreeActive(this.giangHoVfx.root, this.giangHoVfx.getActiveCount() + this.giangHoVfx.getActiveProjectileCount() > 0)
    setWs3dSubtreeActive(this.thieuLamVfx.root, this.thieuLamVfx.getActiveCount() + this.thieuLamVfx.getActiveProjectileCount() > 0)
    setWs3dSubtreeActive(this.voDangPixelVfx.root, this.voDangPixelVfx.getActiveCount() + this.voDangPixelVfx.getActiveProjectileCount() > 0)
    setWs3dSubtreeActive(this.bossTelegraph.root, this.bossTelegraph.getActiveCount() > 0)
    setWs3dSubtreeActive(this.bossKit.root, this.bossKit.getActiveCount() + this.bossKit.getActiveProjectileCount() + this.bossKit.getActiveZoneCount() > 0)
    setWs3dSubtreeActive(this.overheadWeaponVfx.root, this.overheadWeaponVfx.getActiveCount() > 0); setWs3dSubtreeActive(this.bodyAura.root, this.bodyAura.getActiveCount() > 0)
    setWs3dSubtreeActive(this.heartMethodAura.root, this.heartMethodAura.getActiveCount() > 0); setWs3dSubtreeActive(this.debuffVisuals.root, this.debuffVisuals.getActiveCount() > 0)
    setWs3dSubtreeActive(this.guidingWind.root, this.guidingWind.getStats().active); setWs3dSubtreeActive(this.travelRespawnVfx.root, this.travelRespawnVfx.getActiveCount() > 0)
    setWs3dSubtreeActive(this.kyNgoVfx.root, this.kyNgoVfx.getActiveCount() > 0)
  }

  private stepSectControllers(dt: number, yawAngle: number, options: Ws3dVfxUpdateOptions, coreWx = this.lastHeroWx, coreWz = this.lastHeroWz): void {
    const alive = options.playerAlive ?? true
    const heroAuraHidden = this.isHeroVisualVanished() || Boolean(options.playerTransitionHidden)
    const langBaActive = alive && !heroAuraHidden && Boolean(options.playerLangBaStanceActive)
    const langBaFusionActive = Boolean(langBaActive && (options.playerLangBaFusionActive || options.playerHeartMethodAura?.scrollId === 'giang_ho_bac_minh_than_cong'))
    const fusionYawRad = this.elapsedClockSec * 0.24
    const pRadius = options.playerLangBaPalaceRadiusM
    const resolvedPalaceRadiusM = typeof pRadius === 'number' && Number.isFinite(pRadius) && pRadius > 0 ? pRadius : (langBaFusionActive ? 1.7 : 0.85)
    this.basicAndAgileVfx.syncLangBaStance({
      dtSec: dt, active: langBaActive, palaceRadiusM: resolvedPalaceRadiusM, heroWx: this.lastHeroWx, heroY: this.lastHeroFootY, heroWz: this.lastHeroWz,
      groundHeightFn: this.groundHeightFn, fusionActive: langBaFusionActive, syncYawRad: fusionYawRad,
      heroIsMoving: options.playerIsMoving, heroFacingYawRad: options.playerFacingYawRad, heroClipName: options.heroActiveActionClip ?? options.playerActiveAnimClip,
    })
    if (this.basicAndAgileVfx.getActiveCount() > 0) this.basicAndAgileVfx.update(dt, yawAngle, this.lastHeroWx, this.lastHeroFootY, this.lastHeroWz); else this.basicAndAgileVfx.syncCameraYaw(yawAngle)
    if (this.giangHoVfx.getActiveCount() + this.giangHoVfx.getActiveProjectileCount() > 0) this.giangHoVfx.update(dt, yawAngle); else this.giangHoVfx.syncCameraYaw(yawAngle)
    if (this.thieuLamVfx.getActiveCount() + this.thieuLamVfx.getActiveProjectileCount() > 0) {
      this.thieuLamVfx.update(dt, yawAngle, this.lastHeroWx, this.lastHeroFootY, this.lastHeroWz, options.playerActiveAnimClip)
    } else this.thieuLamVfx.syncCameraYaw(yawAngle)
    if (this.voDangPixelVfx.getActiveCount() + this.voDangPixelVfx.getActiveProjectileCount() > 0) this.voDangPixelVfx.update(dt, yawAngle, this.lastHeroWx, this.lastHeroFootY, this.lastHeroWz); else this.voDangPixelVfx.syncCameraYaw(yawAngle)
    this.overheadWeaponVfx.update(dt, this.lastHeroWx, this.lastHeroFootY, this.lastHeroWz, yawAngle)
    this.legacy.update({
      dt, heroWx: this.lastHeroWx, heroY: this.lastHeroY, heroWz: this.lastHeroWz, yawAngle, alive,
      activeAnimClip: options.playerActiveAnimClip, weaponAuraKind: options.playerWeaponAuraKind,
      groundAuraKind: options.playerGroundAuraKind, transformBuffRemainingSec: options.playerTransformBuffRemainingSec ?? 0,
      facingYawRad: options.playerFacingYawRad ?? 0, baguaLitMask: options.playerBaguaLitMask ?? 0,
    })
    this.bodyAura.update({
      dtSec: dt, heroWx: this.lastHeroWx, heroY: this.lastHeroFootY, heroWz: this.lastHeroWz, camYawRad: yawAngle,
      bodyAuraKind: options.playerBodyAuraKind, ward: options.playerWard ?? 0, maxHp: options.playerMaxHp ?? 100,
      alive, vanished: heroAuraHidden,
    })
    this.heartMethodAura.update({
      dtSec: dt, heroWx: this.lastHeroWx, heroY: this.lastHeroFootY, heroWz: this.lastHeroWz, smoothHeroWx: coreWx, smoothHeroWz: coreWz, heroGroundY: this.lastHeroY, camYawRad: yawAngle,
      aura: options.playerHeartMethodAura, inCombat: Boolean(options.playerInCombat), isResting: Boolean(options.playerIsResting),
      alive, vanished: heroAuraHidden, pixelSnap: Boolean(options.playerHeartMethodAuraPixelSnap),
      fusionActive: langBaFusionActive, fusionYawRad, groundHeightFn: this.groundHeightFn, heroSilhouetteBounds: options.heroSilhouetteBounds,
    })
  }

  private dispatchEvent(evt: SkillVfxEvent): void {
    const endPos = this.coordMapper.coreToWorldXZ(evt.x, evt.y)
    const endY = this.groundHeightFn(endPos.wx, endPos.wz)
    const ttlSec = Math.max(0.14, evt.ttlMs * 0.001)
    const baseHex = getElementHexNumber(evt.element)
    if (evt.kind === 'floating_text') { this.dispatchFloatingText(evt, endPos.wx, endY, endPos.wz, ttlSec, baseHex); return }
    // Hero respawn convergence is owned exclusively by travelRespawnVfx; never spawn legacy vertical vortex_pillar beams.
    if (evt.kind === 'respawn_beam') return

    if (evt.kind === 'telegraph' || evt.burstKind.includes('telegraph')) {
      this.bossTelegraph.spawnTelegraph(evt, endPos.wx, endPos.wz, this.groundHeightFn)
      this.bossKit.prefetchForTelegraph(evt); setWs3dSubtreeActive(this.bossTelegraph.root, true)
      return
    }
    const radiusM = resolveVfxEventRadiusM(evt)
    if (evt.kind === 'reaction_burst') {
      this.dispatchReactionBurst(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec); this.syncSubRootStates(); return
    }
    const trackedPreset = resolveTrackedPlayerAutoSkillPreset(evt)
    if (trackedPreset) this.lastPlayerSkillPreset = trackedPreset
    this.overheadWeaponVfx.onSkillEvent(evt, this.lastPlayerWeaponType)
    if (!this.tryDispatchShaolin(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec)) {
      this.dispatchMeshSkillEvent(evt, endPos.wx, endY, endPos.wz, radiusM, ttlSec, baseHex)
    }
    this.syncSubRootStates()
  }

  private tryDispatchShaolin(evt: SkillVfxEvent, endWx: number, endY: number, endWz: number, radiusM: number, ttlSec: number): boolean {
    const startPos = evt.fromX !== undefined ? this.coordMapper.coreToWorldXZ(evt.fromX, evt.fromY ?? evt.y) : null
    const rawPreset = evt.vfx3d?.presetId ?? evt.burstKind
    const canonicalPreset = resolveCanonicalPresetAlias(rawPreset)
    const routedEvt: SkillVfxEvent = canonicalPreset && canonicalPreset !== rawPreset
      ? (evt.vfx3d ? { ...evt, burstKind: canonicalPreset, vfx3d: { ...evt.vfx3d, presetId: canonicalPreset } } : { ...evt, burstKind: canonicalPreset })
      : evt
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
    return this.kyNgoVfx.handleEvent(routedEvt, ctx) || this.basicAndAgileVfx.handleEvent(routedEvt, ctx) || this.giangHoVfx.handleEvent(routedEvt, ctx)
      || this.thieuLamVfx.handleEvent(routedEvt, ctx) || this.voDangPixelVfx.handleEvent(routedEvt, ctx)
      || this.legacy.handleEvent(routedEvt, ctx)
  }

  private dispatchFloatingText(evt: SkillVfxEvent, wx: number, wy: number, wz: number, ttlSec: number, baseHex: number): void {
    const translatedLabel =
      evt.labelText && I18N_KEY_PATTERN.test(evt.labelText) && this.translate
        ? (this.translate(evt.labelText) || evt.labelText)
        : evt.labelText
    const callout = resolveCombatCalloutStyle(evt.burstKind, translatedLabel)
    if (callout) {
      const sameWindow = this.lastCalloutClockSec >= 0 && Math.abs(this.elapsedClockSec - this.lastCalloutClockSec) < 0.12
      const stackIdx = sameWindow ? (this.calloutStackSlot = (this.calloutStackSlot + 1) % 4) : (this.calloutStackSlot = 0)
      this.lastCalloutClockSec = this.elapsedClockSec
      const text = translatedLabel && !translatedLabel.startsWith('combat.callout.') ? translatedLabel : callout.label
      this.pools.spawnFloatingText(wx + 0.25, wy + callout.yOffset + stackIdx * 0.56, wz, text, callout.color, callout.fontSize, ttlSec, 0.96); return
    }
    const isDmg = evt.burstKind === 'damage' || evt.burstKind === 'crit'
    const slot = isDmg ? this.dmgPopupSlot++ % 6 : -1
    const dx = slot >= 0 ? DMG_POPUP_DX[slot]! : 0.42; const dy = slot >= 0 ? DMG_POPUP_DY[slot]! : 3.25
    const raw = translatedLabel ?? (evt.amount !== undefined ? `${Math.round(evt.amount)}` : '')
    this.pools.spawnFloatingText(wx + dx, wy + dy, wz, evt.isCrit && raw ? `${raw}!` : raw, evt.isCrit ? '#ffd666' : elementHexToCss(baseHex), evt.isCrit ? 34 : 28, ttlSec, 0.92)
    if (isDmg) this.trySpawnThrottledWeaponImpact(evt, dx, baseHex)
  }

  private trySpawnThrottledWeaponImpact(evt: SkillVfxEvent, dx: number, baseHex: number): void {
    const wt = this.lastPlayerWeaponType
    const allowWeaponImpact = wt === 'staff' || wt === 'spear_staff' || wt === 'saber' || (wt === null && this.legacy.getStaffActiveCount() > 0)
    if (!allowWeaponImpact) return
    if (!this.lastPlayerSkillPreset || isLegacyWeaponImpactSuppressedPreset(this.lastPlayerSkillPreset)) return
    const p = this.coordMapper.coreToWorldXZ(evt.x, evt.y + 28)
    const cellKey = `${Math.round(p.wx)}:${Math.round(p.wz)}`
    const lastHitSec = this.lastWeaponImpactTimeByCell.get(cellKey) ?? -Infinity
    if (this.elapsedClockSec - lastHitSec < 0.12) return
    if (this.lastWeaponImpactTimeByCell.size >= 64) this.lastWeaponImpactTimeByCell.clear()
    this.lastWeaponImpactTimeByCell.set(cellKey, this.elapsedClockSec)
    const ix = p.wx + dx * 0.45
    this.legacy.spawnStaffTargetHitImpact(ix, this.groundHeightFn(ix, p.wz), p.wz, baseHex, Boolean(evt.isCrit))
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
    this.pools.spawnFloatingText(wx, wy + 3.35, wz, evt.reactionId, evt.reactionRelation === 'khac' ? '#ff9d9d' : '#ffd87a', 26, ttlSec, 0.55)
  }

  private maybeSpawnGroundDecal(
    evt: SkillVfxEvent, textureSlot: string, colorHex: number,
    hdr: number, endWx: number, endWz: number, radiusM: number, ttlSec: number,
  ): void {
    const v3 = evt.vfx3d
    const meta = this.assetBank.getTexture(textureSlot).meta
    const bloom = resolveSelectiveBloomParams(v3?.presetId ?? evt.burstKind, textureSlot, hdr, meta?.blendMode)
    this.decals.spawnBurstDecal({
      wx: endWx, wz: endWz, radiusM, textureSlot, colorHex, hdrIntensity: bloom.hdrIntensity,
      blendMode: bloom.blendMode, ttlSec, rows: v3?.subUvRows ?? meta?.rows, cols: v3?.subUvCols ?? meta?.cols,
      rotationRad: evt.rotationRad, groundHeightFn: this.groundHeightFn,
    })
  }

  private tryDispatchSpecialPreset(
    evt: SkillVfxEvent, _startPos: { readonly wx: number; readonly wz: number },
    endWx: number, endY: number, endWz: number, radiusM: number, _colorHex: number, ttlSec: number,
  ): boolean {
    return this.bossKit.handleEvent(evt, {
      endWx, endY, endWz, radiusM, ttlSec, nightFactor: this.lastNightFactor, groundHeightFn: this.groundHeightFn,
      onImpulse: (hs, sh) => {
        if (hs > this.pendingHitstopMs) this.pendingHitstopMs = Math.min(60, hs)
        if (sh > this.pendingShakePx) this.pendingShakePx = Math.min(10, sh)
      },
    })
  }

  private resolveMeshSpawnPose(
    evt: SkillVfxEvent, meshKind: Ws3dVfxMeshKind, customMeshId: string | undefined,
    startPos: { readonly wx: number; readonly wz: number },
    endWx: number, endY: number, endWz: number, hasStart: boolean,
  ): { readonly wx: number; readonly groundY: number; readonly wz: number; readonly yLift: number } {
    const isProj = evt.kind === 'projectile' || (meshKind === 'projectile_bolt' && hasStart)
    const anchorMode = resolveMeleeSwingAnchorMode(meshKind, customMeshId)
    let wx = endWx; let wz = endWz
    if (isProj || anchorMode === 'hero_center') {
      wx = startPos.wx; wz = startPos.wz
    } else if (anchorMode === 'hero_forward') {
      wx = startPos.wx + Math.cos(evt.rotationRad) * WS3D_VFX_HERO_FORWARD_OFFSET_M
      wz = startPos.wz + Math.sin(evt.rotationRad) * WS3D_VFX_HERO_FORWARD_OFFSET_M
    }
    const groundY = wx === endWx && wz === endWz ? endY : this.groundHeightFn(wx, wz)
    let yLift = 1.08
    if (customMeshId === 'staff_spin_twist') yLift = 0.42
    else if (meshKind === 'shockwave_ring') yLift = 0.18
    else if (meshKind === 'vortex_pillar' || meshKind === 'shield_dome') yLift = 0.08
    return { wx, groundY, wz, yLift }
  }

  private dispatchMeshSkillEvent(
    evt: SkillVfxEvent, endWx: number, endY: number, endWz: number, radiusM: number, ttlSec: number, baseHex: number,
  ): void {
    if (isProjectileCastSkipEvent(evt)) return
    const v3 = evt.vfx3d; const fallback = resolveFallbackMeshAndTex(evt)
    const meshKind = v3?.meshKind ?? fallback.meshKind; const textureSlot = v3?.textureSlot ?? fallback.textureSlot
    const colorHex = v3 ? parseHexColor(v3.lightColorHex, getElementHexNumber(v3.elementPalette)) : baseHex
    const hasStart = evt.fromX !== undefined && evt.fromY !== undefined
    const startPos = hasStart ? this.coordMapper.coreToWorldXZ(evt.fromX!, evt.fromY!) : { wx: endWx, wz: endWz }
    if (this.tryDispatchSpecialPreset(evt, startPos, endWx, endY, endWz, radiusM, colorHex, ttlSec)) return

    const texMeta = this.assetBank.getTexture(textureSlot).meta
    const tuned = resolveMeshFxTuning(evt, textureSlot, radiusM, ttlSec, texMeta?.blendMode)
    const pose = this.resolveMeshSpawnPose(evt, meshKind, v3?.customMeshId, startPos, endWx, endY, endWz, hasStart)

    this.pools.spawnMeshFx({
      meshKind, ...(v3?.customMeshId ? { customMeshId: v3.customMeshId } : {}), textureSlot, colorHex,
      hdrIntensity: tuned.hdr, opacityScale: tuned.opacityScale, blendMode: tuned.blendMode,
      wx: pose.wx, wy: pose.groundY + pose.yLift, wz: pose.wz,
      endWx, endWy: endY + 1.1, endWz, rotationRad: evt.rotationRad, scaleM: tuned.scaleM, ttlSec: tuned.ttlSec, rows: v3?.subUvRows, cols: v3?.subUvCols,
    })
    const policy = resolveDecalAndSecondaryPolicy(evt, meshKind, v3?.customMeshId)
    if (policy.allowSecondary && v3?.secondaryTextureSlot) {
      this.spawnSecondaryVfxLayer(v3, meshKind, colorHex, tuned, endWx, endY, endWz, pose.yLift, evt.rotationRad, radiusM)
    }
    if (policy.allowDecal) {
      this.maybeSpawnGroundDecal(evt, textureSlot, colorHex, tuned.hdr, endWx, endWz, radiusM, ttlSec)
    }
    const lightRadius = v3?.lightRadiusM ?? (evt.isCrit ? 4.4 : 2.6)
    if (lightRadius > 0.1) this.pools.spawnImpactLight(pose.wx, pose.groundY, pose.wz, colorHex, lightRadius, tuned.hdr, this.lastNightFactor)
    if (v3?.presetId) this.spawnPresetAccent(v3.presetId, endWx, endY, endWz, evt.rotationRad, radiusM, ttlSec)
    if (v3 && v3.hitstopMs > this.pendingHitstopMs) this.pendingHitstopMs = Math.min(60, v3.hitstopMs)
    if (v3 && v3.cameraShakePx > this.pendingShakePx) this.pendingShakePx = Math.min(10, v3.cameraShakePx)
  }

  private spawnSecondaryVfxLayer(
    v3: NonNullable<SkillVfxEvent['vfx3d']>, meshKind: Ws3dVfxMeshKind, baseColorHex: number,
    tuned: { readonly hdr: number; readonly scaleM: number; readonly ttlSec: number },
    endWx: number, endY: number, endWz: number, yLift: number, rotationRad: number, radiusM: number,
  ): void {
    const slot = v3.secondaryTextureSlot!
    const accentHex = parseHexColor(v3.accentColorHex, baseColorHex)
    const secMeta = this.assetBank.getTexture(slot).meta
    const bloom = resolveSelectiveBloomParams(v3.presetId, slot, Math.min(1.25, tuned.hdr * 0.92), secMeta?.blendMode)
    if (v3.groundConform) {
      this.decals.spawnBurstDecal({
        wx: endWx, wz: endWz, radiusM: radiusM * 0.92, textureSlot: slot,
        colorHex: accentHex, hdrIntensity: bloom.hdrIntensity, blendMode: bloom.blendMode,
        ttlSec: Math.max(0.32, tuned.ttlSec * 1.15), rows: secMeta?.rows, cols: secMeta?.cols, rotationRad, groundHeightFn: this.groundHeightFn,
      })
      return
    }
    this.pools.spawnMeshFx({
      meshKind: meshKind === 'projectile_bolt' ? 'shockwave_ring' : meshKind,
      textureSlot: slot, colorHex: accentHex, hdrIntensity: bloom.hdrIntensity, opacityScale: Math.min(0.88, bloom.opacityScale), blendMode: bloom.blendMode,
      wx: endWx, wy: endY + (meshKind === 'projectile_bolt' ? 0.14 : yLift + 0.08), wz: endWz,
      rotationRad: rotationRad + 0.25, scaleM: tuned.scaleM * 0.92, ttlSec: Math.max(0.24, tuned.ttlSec * 1.1),
    })
  }

  private spawnPresetAccent(presetId: string, wx: number, wy: number, wz: number, rotationRad: number, radiusM: number, ttlSec: number): void {
    if (presetId === 'starter_fist_finisher') {
      this.decals.spawnBurstDecal({
        wx, wz, radiusM: radiusM * 0.92, textureSlot: 'tex_tho_crater_line',
        colorHex: 0xd98a2b, hdrIntensity: 1.4, blendMode: 'alpha', ttlSec: Math.max(0.65, ttlSec * 1.4), opacity: 0.9, rotationRad, groundHeightFn: this.groundHeightFn,
      })
    }
  }

  public stepDrillOverheadVoY(
    dtSec: number,
    heroActionClip: string | null | undefined,
    equippedWeaponType: string | null,
    heroPos?: { readonly wx: number; readonly wy: number; readonly wz: number },
  ): void {
    if (this.disposed) return
    const kind = this.drillVoYPulse.step(dtSec, heroActionClip, equippedWeaponType)
    if (kind) {
      this.overheadWeaponVfx.triggerDrillStamp(kind, heroPos)
      setWs3dSubtreeActive(this.overheadWeaponVfx.root, this.overheadWeaponVfx.getActiveCount() > 0)
    }
  }

  public getOverheadWeaponActiveCount(): number { return this.overheadWeaponVfx.getActiveCount() }

  public getVfxStats(): Ws3dVfxStatsSnapshot {
    const bank = this.assetBank.getStats()
    const sectFx = this.basicAndAgileVfx.getActiveCount() + this.giangHoVfx.getActiveCount() + this.thieuLamVfx.getActiveCount() + this.voDangPixelVfx.getActiveCount() + this.bossTelegraph.getActiveCount() + this.bossKit.getActiveCount() + this.legacy.getActiveCount()
    return {
      meshPackLoaded: bank.meshPackLoaded,
      activeMeshFxCount: this.pools.getActiveMeshCount() + this.decals.getActiveBurstCount() + sectFx + this.bodyAura.getActiveCount() + this.heartMethodAura.getActiveCount() + this.debuffVisuals.getActiveCount() + this.travelRespawnVfx.getActiveCount() + this.kyNgoVfx.getActiveCount(),
      activeProjectileCount: this.pools.getActiveProjectileCount() + this.legacy.getActiveProjectileCount() + this.giangHoVfx.getActiveProjectileCount() + this.thieuLamVfx.getActiveProjectileCount() + this.voDangPixelVfx.getActiveProjectileCount() + this.bossKit.getActiveProjectileCount(), activeGroundZoneCount: this.decals.getActiveZoneCount() + this.bossKit.getActiveZoneCount(),
      activeLightCount: this.pools.getActiveLightCount(), totalNativeMeshes: bank.totalNativeMeshes, totalNativeTextures: bank.totalNativeTextures,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.pendingEvents.length = 0; this.lastWeaponImpactTimeByCell.clear()
    this.guidingWind.dispose(); this.travelRespawnVfx.dispose(); this.kyNgoVfx.dispose()
    this.debuffVisuals.dispose(); this.heartMethodAura.dispose(); this.bodyAura.dispose(); this.legacy.dispose(); this.overheadWeaponVfx.dispose(); this.bossKit.dispose(); this.bossTelegraph.dispose(); this.voDangPixelVfx.dispose(); this.thieuLamVfx.dispose(); this.giangHoVfx.dispose(); this.basicAndAgileVfx.dispose()
    this.decals.dispose(); this.pools.dispose(); this.assetBank.dispose(); this.root.parent?.remove(this.root)
  }
}
