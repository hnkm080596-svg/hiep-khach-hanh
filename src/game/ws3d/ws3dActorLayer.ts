// Pure-2D Rig2D actor coordinator for Hero, Enemies, and NPCs with jsdom sprite fallback, sockets, and VFX links.

import * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { ActiveIslandActivitySnapshotMeta } from '@/core/world-combat/WorldCombatSnapshot'
import type { WorldNpcPlacementDef } from '@/core/world/WorldMapContract'
import { evaluateFunctionalNpcSchedule, type EffectiveScheduleState } from '@/core/world/WorldScheduleSystem'
import { createContactShadowTexture, paintNpcPlate } from './ws3dActorCanvas'
import { drainEnemyBindingPool, syncEnemyActorEntries, type EnemyActorEntry, type PooledEnemySlot, type StepEnemyRigOptions } from './ws3dActorEnemySync'
import {
  buildHeroSheetStepInput, collectHeroWarmLightSources, isHeroCombatEngageActive, resolveHeroSheetMotionFlags,
  resolveHeroSyncFramePlan, stepHeroAfterimageEntries, stepHeroFallbackSprite, syncHeroPostRigEffects,
  type HeroSheetResolvedFrame, type MutableWarmLightSource,
} from './ws3dActorHeroSync'
import {
  ACTOR_CONTACT_SHADOW_Y, applyContactShadowMode, applyFallbackSpriteVisuals, createActorBinding,
  createActorSharedAssets, createHeroRestRingMesh, disposeActorBinding,
  disposeActorSharedAssets, resolveNpcDialogPose,
  stepActorSpriteSheet, type ActorSharedAssets, type ActorVisualBinding,
  type Ws3dNpcNodeDiagnostic, type Ws3dPlayerRendererDiagnostic,
} from './ws3dActorUi'
import type { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dBossDissolveTracker } from './ws3dBossVisualsHelper'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { Ws3dFloatingSwordHalo } from './ws3dFloatingSwordHalo'; import { Ws3dHeroActionTriggerController } from './ws3dHeroActionTrigger'
import { Ws3dHeroLanternLight } from './ws3dHeroLanternLight'; import { Ws3dHeroMeditationParticles } from './ws3dHeroMeditationParticles'
import { Ws3dHeroRelaxedIdleRoller } from './ws3dHeroLocomotion'
import {
  HERO_MORTAL_AUTH_PACK_ID, HERO_MORTAL_FOOT_LABEL_Y, isHeroMortalSheetPack,
  isHeroSaddleOrHandheldLanternLit, isHeroSheetCombatActionClip, resolveLegacyHeroActorParams,
} from './ws3dHeroSheetResolver'
import { resolveGenderSafeModularWardrobe, type ModularHairId, type ModularOutfitId } from './ws3dModularWardrobe'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import { computeDeterministicPhaseOffsetSec, resolveNpcActorPackId } from './ws3dNpcVisualCatalog'
import { getBoundHeroDissolveController } from './ws3dPlayerDissolve'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import { Ws3dRig2dAfterimagePool, type Ws3dAfterimageActorHandle } from './ws3dRig2dAfterimages'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { computeRig2dSceneLighting, type Rig2dWarmLightSource } from './ws3dRig2dMath'
import { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import { createRig2dPlaybackState } from './ws3dRig2dPlayback'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import { resolveHeroSheetFishingRodTipLocal, type Ws3dOverworldFishingVisualState } from './ws3dOverworldFishingRig'
import { createSpectralPhapTuongOverlay } from './ws3dSpectralPhapTuong'
import { isNhanNhiChimeVfxActive, resolveStationVisualAnchor, Ws3dNhanNhiWaveVfx } from './ws3dStationAnchors'
import { CANONICAL_MAI_HOA_THUNG_POSTS, MAI_HOA_THUNG_AFTERIMAGE_TINT, type HeroChoreographyFrameResolution, type MaiHoaThungPost, type StationShowcaseHeroOverride } from './ws3dStationChoreography'
import { Ws3dTownCrowdController, type TownCrowdDiagnosticSnapshot } from './ws3dTownCrowd'
import { Ws3dTransientKyNgoActorController, type TransientKyNgoSpawnVisualInput } from './ws3dTransientKyNgoActorHelper'
import { getKyNgoKneelRitualAnchor } from './ws3dKyNgoRitualHelper'
import { createHeroAgileMotionState, LEAP_ARC_SPEC_BY_CLIP, resolveHeroSheetActionTiming, stepHeroAgileVisualPos, triggerLangBaMicroSidestep } from './ws3dHeroAgileMotion'
import { Ws3dVfxWeaponLoader } from './ws3dVfxWeaponLoader'
import { createFullBladeFlameAura } from './ws3dWeaponAura'

export { LEAP_ARC_SPEC_BY_CLIP }

interface NpcActorEntry {
  readonly npcId: string; readonly packId: string; readonly phaseOffsetSec: number
  readonly container: { x: number; y: number }; readonly npc: WorldNpcPlacementDef
  readonly binding: ActorVisualBinding; activeAction: string; facing: CompassDirection
}
interface ActorFrameCtx {
  readonly elapsedSec: number; readonly dtSec: number; readonly yawAngle: number
  readonly heroPos: THREE.Vector3; readonly heroMoving: boolean; readonly dayNight?: Ws3dDayNightState
  readonly activeWeather?: string; readonly scheduleState?: EffectiveScheduleState
}

const DEFAULT_HERO_PACK = HERO_MORTAL_AUTH_PACK_ID
const LEGACY_HERO_FALLBACK_PACK = 'vo_mon_nam_ba026'
const HERO_SWORD_WEAPON_ID = 'wp2001a_sword'
const HERO_WEAPON_AURA_TEX_KEY = 'ws3d_aura:golden_flame_blade'
const HERO_WEAPON_AURA_TEX_PATH = 'assets/ws3d/vfx/textures/tex_nm_fire_blade_aura.png'
const POINT_BLANK_CHEST_GAP_M = 0.72
const NPC_DIRECTION_BY_ROLE: Readonly<Partial<Record<WorldNpcPlacementDef['role'], CompassDirection>>> = {
  merchant: 'south', breakthrough_gate: 'south', sect_envoy: 'south-west', sect_elder: 'south', beggar_intel: 'south-east', profession_master: 'south',
}
const TMP_PELVIS = new THREE.Vector3(), TMP_HAND_L = new THREE.Vector3(), TMP_HAND_R = new THREE.Vector3()
const TMP_SWORD_TIP = new THREE.Vector3(), TMP_BODY = new THREE.Vector3()
const TMP_HERO_CTX_POS = new THREE.Vector3(), TMP_SCENE_LIGHT = new THREE.Color()

export class Ws3dActorLayer {
  public readonly root = new THREE.Group()
  private readonly shadowTex = createContactShadowTexture()
  private readonly sharedAssets: ActorSharedAssets
  private readonly heroContainer = { x: 0, y: 0 }
  private readonly heroBodySpriteRef = { texture: { key: '__DEFAULT' } }
  private readonly heroLoadedPackRef: { packId: string } = { packId: DEFAULT_HERO_PACK }
  private readonly hero: ActorVisualBinding
  private readonly heroRestRing: THREE.Mesh; private readonly heroRestGeo: THREE.RingGeometry; private readonly heroRestMat: THREE.MeshBasicMaterial
  private readonly floatingSwordHalo = new Ws3dFloatingSwordHalo(); private readonly heroLanternLight = new Ws3dHeroLanternLight(); private readonly meditationParticles = new Ws3dHeroMeditationParticles()
  private readonly rig2dStore: Ws3dRig2dAssetStore; private readonly rig2dPool: Ws3dRig2dPool
  private readonly sheetRenderer: Ws3dRig2dSheetRenderer; private readonly afterimagePool: Ws3dRig2dAfterimagePool
  private readonly vfxWeaponLoader: Ws3dVfxWeaponLoader
  private readonly weaponAura = createFullBladeFlameAura()
  private readonly spectralPhapTuong = createSpectralPhapTuongOverlay()
  private readonly enemies = new Map<string, EnemyActorEntry>()
  private readonly bossDissolve = new Ws3dBossDissolveTracker(); private readonly enemyBindingPool: PooledEnemySlot[] = []
  private bossDissolveListener: ((wx: number, groundY: number, wz: number) => void) | null = null
  private readonly npcs: NpcActorEntry[] = []
  private readonly interactiveMeshes: THREE.Mesh[] = []
  private readonly heroAgileMotion = createHeroAgileMotionState()
  private readonly heroIdleRoller = new Ws3dHeroRelaxedIdleRoller()
  private renderer: THREE.WebGLRenderer | null = null
  private heroHairId: ModularHairId; private heroOutfitId: ModularOutfitId
  private heroYawRad = 0; private lastHeroCoreWx = 0; private lastHeroCoreWz = 0; private hasLastHeroCore = false
  private lastHeroClip: string | null = null; private lastActiveAnimSeq: number | undefined = undefined
  private heroVisualVanished = false; private shadowMapDirty = false; private weaponAuraTex: THREE.Texture | null = null
  private spiritSwordUnsub: (() => void) | null = null
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private frameHeroGroundWx = Number.NaN; private frameHeroGroundWz = Number.NaN; private frameHeroGroundY = 0
  private readonly cachedHeroGroundHeightFn = (wx: number, wz: number): number => this.resolveMemoGroundHeight(wx, wz)
  private activeDialogNpcId: string | null = null; private overworldFishingActive = false; private disposed = false
  private activeZoneId = ''
  private readonly nhanNhiVfx = new Ws3dNhanNhiWaveVfx()
  private overworldFishingState: Ws3dOverworldFishingVisualState | null = null
  private activeIslandActivity: ActiveIslandActivitySnapshotMeta | null = null
  private stationShowcaseOverride: StationShowcaseHeroOverride | null = null
  private maiHoaThungPosts: readonly MaiHoaThungPost[] = CANONICAL_MAI_HOA_THUNG_POSTS
  private lastMaiHoaAfterimageSlotIdx = -1
  private readonly maiHoaAfterimages: { readonly handle: Ws3dAfterimageActorHandle; ageSec: number; readonly maxAgeSec: number }[] = []
  private heroPlaybackMirror = createRig2dPlaybackState()
  private readonly heroPlaybackMirrorPackRef: { packId: string | null } = { packId: null }
  private lastStationAnchorSpotId: string | null = null
  private heroMountToggleEnabled = true; private heroMountedActive = false
  private heroQiBurstRemainingSec = 0; private heroShadowScaleX = 1; private heroShadowScaleZ = 1
  private heroLanternSuppressRemainingSec = 0
  private readonly heroActionTrigger = new Ws3dHeroActionTriggerController()
  private readonly townCrowd: Ws3dTownCrowdController
  private readonly transientKyNgo: Ws3dTransientKyNgoActorController
  private heroRestRingRamp01 = 0
  private zoneWarmPointLights: readonly THREE.PointLight[] = []
  private readonly warmSourcePool: MutableWarmLightSource[] = []
  private readonly activeWarmSources: Rig2dWarmLightSource[] = []
  private readonly pinnedPreloadPacks: string[] = []
  private reflectionExcluder: ((obj: THREE.Object3D) => void) | null = null

  constructor(private readonly assetCache: Ws3dAssetCache, private readonly translate?: (k: string, p?: Record<string, unknown>) => string) {
    this.root.name = 'WS3D_Actors'
    this.sharedAssets = createActorSharedAssets(this.shadowTex)
    this.hero = createActorBinding('hero', this.sharedAssets, null, HERO_MORTAL_FOOT_LABEL_Y)
    this.hero.requestedPackId = DEFAULT_HERO_PACK
    this.hero.group.userData.ws3dKeepMatrixWhenHidden = true
    this.heroLanternLight.root.userData.ws3dHasLight = true
    const restRing = createHeroRestRingMesh()
    this.heroRestRing = restRing.mesh; this.heroRestGeo = restRing.geometry; this.heroRestMat = restRing.material
    this.hero.group.add(this.heroRestRing, this.floatingSwordHalo.root, this.spectralPhapTuong.root, this.meditationParticles.root)
    for (const r of [this.weaponAura.root, this.nhanNhiVfx.root, this.floatingSwordHalo.root, this.spectralPhapTuong.root, this.meditationParticles.root]) setWs3dSubtreeActive(r, false)
    this.root.add(this.hero.group, this.heroLanternLight.root, this.weaponAura.root, this.nhanNhiVfx.root)

    const initialMod = resolveGenderSafeModularWardrobe(LEGACY_HERO_FALLBACK_PACK)
    this.heroHairId = initialMod.hairId; this.heroOutfitId = initialMod.outfitId
    this.rig2dStore = new Ws3dRig2dAssetStore({
      resolveUrlFn: (p) => this.assetCache.resolveUrl(p),
      onAssetLoaded: () => { this.shadowMapDirty = true },
      onTextureDecoded: (tex) => { this.assetCache.enqueueGpuTextureUpload(tex) },
    })
    this.rig2dPool = new Ws3dRig2dPool(this.rig2dStore)
    this.sheetRenderer = new Ws3dRig2dSheetRenderer(this.rig2dStore)
    this.afterimagePool = new Ws3dRig2dAfterimagePool(this.rig2dStore)
    this.townCrowd = new Ws3dTownCrowdController(this.root, this.sharedAssets, this.rig2dStore, this.sheetRenderer, this.groundHeightFn)
    this.transientKyNgo = new Ws3dTransientKyNgoActorController(this.root, this.sharedAssets, this.assetCache, this.rig2dPool, this.sheetRenderer, this.translate)
    this.vfxWeaponLoader = new Ws3dVfxWeaponLoader((p) => this.assetCache.resolveUrl(p))
    this.vfxWeaponLoader.subscribeSpiritSwordTemplate((wp) => this.floatingSwordHalo.attachModularSwordTemplate(wp))
    void this.preloadActorFallback(this.hero, DEFAULT_HERO_PACK)
    void this.assetCache.loadTexture(HERO_WEAPON_AURA_TEX_KEY, HERO_WEAPON_AURA_TEX_PATH, { srgb: true, repeat: true, linearFilter: true })
      .then((tex) => { if (!this.disposed) this.weaponAuraTex = tex })
    this.scheduleLabelFontRepaint()
  }

  private scheduleLabelFontRepaint(): void {
    if (typeof document === 'undefined' || !document.fonts) return
    const fonts = document.fonts
    const triggerRepaint = (): void => { if (!this.disposed) this.repaintAllLabelsForFontLoad() }
    if (typeof fonts.load === 'function') {
      void Promise.all([Promise.resolve(fonts.load('700 20px "PC Paper Serif"')).catch(() => undefined), Promise.resolve(fonts.load('600 15px "PC Paper Serif"')).catch(() => undefined)]).then(triggerRepaint)
    }
    if (fonts.ready && typeof fonts.ready.then === 'function') void fonts.ready.then(triggerRepaint).catch(() => undefined)
  }

  public repaintAllLabelsForFontLoad(): void {
    this.hero.lastLabelSig = ''; for (const e of this.enemies.values()) e.binding.lastLabelSig = ''
    for (const n of this.npcs) paintNpcPlate(n.binding.labelCanvas, n.binding.labelTex, this.translate ? this.translate(n.npc.nameKey) : n.npc.nameKey, n.npc.role)
    this.townCrowd.invalidateLabelsForFontLoad()
  }

  public attachRenderer(renderer: THREE.WebGLRenderer | null): void {
    this.renderer = renderer; this.rig2dPool.setRenderer(renderer); this.afterimagePool.setRenderer(renderer)
    if (renderer) { void this.rig2dStore.loadActorOrSheet(this.hero.requestedPackId || DEFAULT_HERO_PACK); void this.vfxWeaponLoader.loadSpiritSwordTemplate() }
  }
  public preloadHeroSheet(): Promise<unknown> { return this.renderer ? this.rig2dStore.loadActorOrSheet(this.hero.requestedPackId || DEFAULT_HERO_PACK) : Promise.resolve(null) }
  public preloadActorPacks(packIds: readonly string[]): void {
    for (const id of packIds) {
      const t = id.trim(); if (!t) continue
      const idx = this.pinnedPreloadPacks.indexOf(t); if (idx >= 0) this.pinnedPreloadPacks.splice(idx, 1)
      this.pinnedPreloadPacks.unshift(t); if (this.pinnedPreloadPacks.length > 6) this.pinnedPreloadPacks.length = 6
      if (this.renderer) void this.rig2dStore.loadActorOrSheet(t)
    }
  }
  public warmHeroSheetSlotForPrecompile(player: WorldActorVisualState): void {
    const packId = player.spritePackId.trim() || this.hero.requestedPackId || DEFAULT_HERO_PACK
    const sheet = this.rig2dStore.getSheetSync(packId)
    if (!sheet || !this.renderer) return
    if (typeof this.renderer.initTexture === 'function') { for (const tex of sheet.textures) { try { this.renderer.initTexture(tex) } catch { /* ignore */ } } }
    this.sheetRenderer.stepActor({
      id: 'hero', packId, binding: this.hero, pose: 'idle', facing: player.facing, aimAngleRad: null,
      camYawRad: 0, dtSec: 0, visible: true, occluded: false, enableXray: true, isHero: true, alive: true, activeAnimClip: 'idle',
    })
  }
  public setHeroMountToggleEnabled(enabled: boolean): void { this.heroMountToggleEnabled = enabled }
  public isHeroMountToggleEnabled(): boolean { return this.heroMountToggleEnabled }
  public isHeroMounted(): boolean { return this.heroMountedActive }
  public triggerHeroQiBurst(durationSec = 0.72): void { this.heroQiBurstRemainingSec = Math.max(this.heroQiBurstRemainingSec, durationSec) }
  public triggerHeroActionClip(clipName: string, durationSec = 1.4): void { this.heroActionTrigger.trigger(clipName, durationSec) }
  public getHeroActiveActionClip(): string { return this.hero.lastAction }
  public isHeroSheetPackActive(): boolean { return isHeroMortalSheetPack(this.hero.requestedPackId) || this.rig2dStore.getActorKindSync(this.hero.requestedPackId || DEFAULT_HERO_PACK) === 'sheet' }
  public setContactShadowMode(directionalShadowsActive: boolean, overcastOrRain: boolean): void { applyContactShadowMode(this.sharedAssets, directionalShadowsActive, overcastOrRain) }
  public consumeShadowCasterLoaded(): boolean { if (!this.shadowMapDirty) return false; this.shadowMapDirty = false; return true }
  public setHeroHairId(id: ModularHairId): void {
    if (this.heroHairId !== id) {
      this.heroHairId = id
      if (id !== 'default') void this.rig2dStore.loadModular(id)
    }
  }
  public getHeroHairId(): ModularHairId { return this.heroHairId }
  public setHeroOutfitId(id: ModularOutfitId): void {
    if (this.heroOutfitId !== id) {
      this.heroOutfitId = id
      if (id !== 'default') void this.rig2dStore.loadModular(id)
    }
  }
  public getHeroOutfitId(): ModularOutfitId { return this.heroOutfitId }
  public setActiveZoneId(zoneId: string): void { this.activeZoneId = zoneId; this.lastStationAnchorSpotId = null; this.heroLanternSuppressRemainingSec = 0; this.heroActionTrigger.clear(); this.townCrowd.setZone(zoneId) }
  public setZoneWarmPointLights(lights: readonly THREE.PointLight[]): void { this.zoneWarmPointLights = lights }
  public setReflectionExcluder(fn: ((obj: THREE.Object3D) => void) | null): void { this.reflectionExcluder = fn }
  public setActiveDialogNpcId(npcId: string | null): void { this.activeDialogNpcId = npcId }
  public setOverworldFishingActive(active: boolean): void { this.overworldFishingActive = active; if (!active) this.overworldFishingState = null }
  public setOverworldFishingState(state: Ws3dOverworldFishingVisualState | null): void { this.overworldFishingState = state; this.overworldFishingActive = Boolean(state?.active) }
  public setActiveIslandActivity(meta: ActiveIslandActivitySnapshotMeta | null): void { this.activeIslandActivity = meta; if (meta?.spotId !== 'drill_khinh_cong') this.lastMaiHoaAfterimageSlotIdx = -1 }
  public setStationShowcaseHeroOverride(override: StationShowcaseHeroOverride | null): void { this.stationShowcaseOverride = override }
  public setMaiHoaThungPosts(posts: readonly MaiHoaThungPost[]): void { this.maiHoaThungPosts = posts.length >= 7 ? posts : CANONICAL_MAI_HOA_THUNG_POSTS }
  private reprojectNpcPositions(): void { for (const n of this.npcs) { const p = this.coordMapper.coreToWorldXZ(n.container.x, n.container.y); n.binding.group.position.set(p.wx, this.groundHeightFn(p.wx, p.wz), p.wz) } }
  public setCoordMapper(mapper: Ws3dCoordMapper): void { this.coordMapper = mapper; this.reprojectNpcPositions(); this.transientKyNgo.reproject(mapper, this.groundHeightFn) }
  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void { this.groundHeightFn = fn; this.frameHeroGroundWx = Number.NaN; this.reprojectNpcPositions(); this.transientKyNgo.reproject(this.coordMapper, fn); this.townCrowd.setGroundHeightResolver(fn) }
  public setTransientKyNgoSpawn(input: TransientKyNgoSpawnVisualInput | null): void {
    this.transientKyNgo.syncSpawn(input, this.coordMapper, this.groundHeightFn, (b, p) => this.preloadActorFallback(b, p), () => this.rebuildInteractiveMeshes())
    if (input?.step.interactionMode === 'combat_wave' && this.renderer) void this.rig2dStore.loadActorOrSheet(input.step.stepId === 'kn_05a' ? 'mob_dao_khach_giang_ho' : 'mob_am_khi_thu_giang_ho')
  }
  public getTransientKyNgoDiagnostic() { return this.transientKyNgo.getDiagnostic() }
  public clearEnemies(): void {
    this.bossDissolve.clearAll(); const removed = new Set<string>()
    for (const e of this.enemies.values()) {
      this.rig2dPool.disposeSlot(`enemy_${e.id}`); this.sheetRenderer.disposeSlot(`enemy_${e.id}`)
      if (e.binding.loadedPackId) removed.add(e.binding.loadedPackId); if (e.binding.requestedPackId) removed.add(e.binding.requestedPackId); disposeActorBinding(e.binding)
    }
    this.enemies.clear(); drainEnemyBindingPool(this.enemyBindingPool); this.rebuildInteractiveMeshes(); const keep = this.collectActiveKeepPacks()
    for (const p of removed) this.evictPackIfUnused(p, keep); this.rig2dStore.evictUnusedSheets(keep)
  }

  public setNpcPlacements(placements: readonly WorldNpcPlacementDef[]): void {
    for (const npc of this.npcs) {
      this.rig2dPool.disposeSlot(`npc_${npc.npcId}`)
      this.sheetRenderer.disposeSlot(`npc_${npc.npcId}`)
      disposeActorBinding(npc.binding)
    }
    this.npcs.length = 0
    for (const placement of placements) {
      const packId = resolveNpcActorPackId(placement.npcId, placement.role)
      const restDir = NPC_DIRECTION_BY_ROLE[placement.role] ?? 'south'
      const binding = createActorBinding(`npc_${placement.npcId}`, this.sharedAssets, { kind: 'npc', id: placement.npcId }, 2.6)
      binding.requestedPackId = packId
      const pos = this.coordMapper.coreToWorldXZ(placement.position.x, placement.position.y)
      binding.group.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz), pos.wz)
      paintNpcPlate(binding.labelCanvas, binding.labelTex, this.translate ? this.translate(placement.nameKey) : placement.nameKey, placement.role)
      this.reflectionExcluder?.(binding.shadowMesh); this.reflectionExcluder?.(binding.labelMesh)
      this.root.add(binding.group)
      this.npcs.push({ npcId: placement.npcId, packId, phaseOffsetSec: computeDeterministicPhaseOffsetSec(placement.npcId), container: { x: placement.position.x, y: placement.position.y }, npc: placement, binding, activeAction: 'idle', facing: restDir })
      void this.preloadActorFallback(binding, packId)
    }
    this.rebuildInteractiveMeshes()
  }

  private collectActiveKeepPacks(): Set<string> {
    const keep = new Set<string>([this.hero.requestedPackId || DEFAULT_HERO_PACK])
    if (this.hero.loadedPackId) keep.add(this.hero.loadedPackId)
    for (const e of this.enemies.values()) {
      if (e.binding.requestedPackId) keep.add(e.binding.requestedPackId)
      if (e.binding.loadedPackId) keep.add(e.binding.loadedPackId)
    }
    for (const n of this.npcs) { keep.add(n.packId); if (n.binding.loadedPackId) keep.add(n.binding.loadedPackId) }
    for (const p of this.townCrowd.getKeepPackIds()) keep.add(p)
    for (const p of this.pinnedPreloadPacks) keep.add(p)
    const kyNgoPack = this.transientKyNgo.getKeepPackId(); if (kyNgoPack) keep.add(kyNgoPack)
    return keep
  }

  private evictPackIfUnused(packId: string, cachedKeep?: ReadonlySet<string>): void {
    if (!packId || (cachedKeep ?? this.collectActiveKeepPacks()).has(packId)) return
    this.assetCache.disposeByPrefix(`wuxia_sprite:${packId}:`)
  }

  private async preloadActorFallback(binding: ActorVisualBinding, packId: string): Promise<void> {
    const prevLoaded = binding.loadedPackId
    binding.requestedPackId = packId
    if (this.renderer) {
      const bundle = await this.rig2dStore.loadActorOrSheet(packId)
      if (this.disposed || binding.requestedPackId !== packId) return
      if (bundle) {
        binding.loadedPackId = packId
        if (binding === this.hero) this.heroLoadedPackRef.packId = packId
        if (prevLoaded && prevLoaded !== packId) this.evictPackIfUnused(prevLoaded)
        return
      }
    }
    const manifest = (await this.assetCache.loadSpritePackManifest(packId)) ?? (await this.assetCache.loadSpritePackManifest(LEGACY_HERO_FALLBACK_PACK))
    if (this.disposed || binding.requestedPackId !== packId || !manifest) return
    binding.manifest = manifest; binding.loadedPackId = packId; binding.lastSheetKey = '__DIRTY'
    if (binding === this.hero) this.heroLoadedPackRef.packId = packId
    if (prevLoaded && prevLoaded !== packId) this.evictPackIfUnused(prevLoaded)
  }

  private rebuildInteractiveMeshes(): void {
    this.interactiveMeshes.length = 0
    for (const enemy of this.enemies.values()) this.interactiveMeshes.push(enemy.binding.hitMesh)
    for (const npc of this.npcs) this.interactiveMeshes.push(npc.binding.hitMesh)
    const kyNgoMesh = this.transientKyNgo.getInteractiveMesh(); if (kyNgoMesh) this.interactiveMeshes.push(kyNgoMesh)
  }

  private resolveHeroTargetPos(
    player: WorldActorVisualState, maiHoaStep: HeroChoreographyFrameResolution['maiHoaStep'], stationSpotId: string | null,
    targetVec: THREE.Vector3, dtSec: number, animSeqChanged: boolean,
  ): THREE.Vector3 {
    const kneelAnchor = getKyNgoKneelRitualAnchor(this.activeZoneId)
    if (kneelAnchor) return targetVec.set(kneelAnchor.wx, this.groundHeightFn(kneelAnchor.wx, kneelAnchor.wz), kneelAnchor.wz)
    if (maiHoaStep) return targetVec.set(maiHoaStep.wx, maiHoaStep.wy, maiHoaStep.wz)
    const stationAnchor = resolveStationVisualAnchor(stationSpotId, this.activeZoneId)
    if (stationAnchor) return targetVec.set(stationAnchor.wx, stationAnchor.wy, stationAnchor.wz)
    return this.resolveHeroVisualPos(player, targetVec, dtSec, animSeqChanged)
  }

  public triggerLangBaMicroSidestep(dodgeDirX: number, dodgeDirZ: number, offsetM: number, durationSec = 0.28): void {
    triggerLangBaMicroSidestep(this.heroAgileMotion, dodgeDirX, dodgeDirZ, offsetM, durationSec)
  }

  private resolveMemoGroundHeight(wx: number, wz: number): number {
    return Math.abs(wx - this.frameHeroGroundWx) <= 1e-4 && Math.abs(wz - this.frameHeroGroundWz) <= 1e-4
      ? this.frameHeroGroundY
      : this.groundHeightFn(wx, wz)
  }

  private resolveHeroVisualPos(player: WorldActorVisualState, targetPos: THREE.Vector3, dtSec: number, animSeqChanged: boolean): THREE.Vector3 {
    return stepHeroAgileVisualPos({
      state: this.heroAgileMotion, player, targetPos, currentGroupPos: this.hero.group.position,
      lastHeroClip: this.lastHeroClip, dtSec, animSeqChanged, groundHeightFn: this.cachedHeroGroundHeightFn,
    })
  }

  private applyHeroPointBlankAntiPhasing(player: WorldActorVisualState, enemies: readonly WorldActorVisualState[], visualPos: THREE.Vector3): THREE.Vector3 {
    const hasPelvis = this.sheetRenderer.getHeroPelvisOffset('hero', TMP_PELVIS) || this.rig2dPool.getHeroPelvisOffset(TMP_PELVIS)
    if (player.isMoving || !player.activeAnimClip || this.activeIslandActivity || this.overworldFishingActive || !hasPelvis) return visualPos
    const fwdX = Math.sin(this.heroYawRad), fwdZ = Math.cos(this.heroYawRad)
    const liveFwd = Math.max(0, TMP_PELVIS.x * fwdX + TMP_PELVIS.z * fwdZ)
    if (liveFwd <= 0.05) return visualPos
    let maxPushBack = 0
    for (const enemy of enemies) {
      if (!enemy.alive) continue
      const ep = this.coordMapper.coreToWorldXZ(enemy.x, enemy.y), dx = ep.wx - visualPos.x, dz = ep.wz - visualPos.z
      if (dx * fwdX + dz * fwdZ >= -0.3 && Math.abs(dx * fwdZ - dz * fwdX) <= 0.75) {
        const pushBack = Math.min(liveFwd, Math.max(0, liveFwd + POINT_BLANK_CHEST_GAP_M - (dx * fwdX + dz * fwdZ)))
        if (pushBack > maxPushBack) maxPushBack = pushBack
      }
    }
    if (maxPushBack > 0.001) { visualPos.x -= fwdX * maxPushBack; visualPos.z -= fwdZ * maxPushBack; visualPos.y = this.resolveMemoGroundHeight(visualPos.x, visualPos.z) }
    return visualPos
  }

  public update(
    player: WorldActorVisualState, enemies: readonly WorldActorVisualState[],
    elapsedSec: number, yawAngle: number, occluded: boolean, dtSec = 1 / 60,
    dayNight?: Ws3dDayNightState, activeWeather?: string, sunLightColor?: THREE.Color,
    scheduleState?: EffectiveScheduleState, heroGroundY?: number,
  ): void {
    if (this.disposed) return
    const sunBoost = computeRig2dSceneLighting(dayNight, activeWeather, sunLightColor, TMP_SCENE_LIGHT)
    this.rig2dPool.setSceneLighting(TMP_SCENE_LIGHT, sunBoost)
    this.sheetRenderer.setSceneLighting(TMP_SCENE_LIGHT, sunBoost)
    const hp = this.coordMapper.coreToWorldXZ(player.x, player.y)
    const baseHeroY = heroGroundY !== undefined && Number.isFinite(heroGroundY) ? heroGroundY : this.groundHeightFn(hp.wx, hp.wz)
    this.frameHeroGroundWx = hp.wx; this.frameHeroGroundWz = hp.wz; this.frameHeroGroundY = baseHeroY
    TMP_HERO_CTX_POS.set(hp.wx, baseHeroY, hp.wz)
    const ctx: ActorFrameCtx = { elapsedSec, dtSec, yawAngle, heroPos: TMP_HERO_CTX_POS, heroMoving: player.isMoving, dayNight, activeWeather, scheduleState }
    this.syncHero(player, enemies, ctx, occluded)
    this.stepMaiHoaAfterimages(dtSec)
    this.syncEnemies(enemies, ctx)
    this.syncNpcs(ctx)
    this.transientKyNgo.step({ elapsedSec, heroPos: TMP_HERO_CTX_POS, isDisposed: () => this.disposed, stepRig: (slotId, packId, binding, pose, facing, seedId) => this.stepEnemyOrNpc(slotId, packId, binding, pose, facing, null, ctx, { alive: true, npcPhaseSeedId: seedId }) })
    this.townCrowd.update(elapsedSec, dtSec, yawAngle, TMP_HERO_CTX_POS, Boolean(this.renderer), scheduleState)
  }

  private stepMaiHoaAfterimages(dtSec: number): void { stepHeroAfterimageEntries(this.maiHoaAfterimages, dtSec) }

  private maybeSpawnMaiHoaAfterimage(slotIdx: number | null, clipName: string, wx: number, wy: number, wz: number, camYawRad: number): void {
    if (slotIdx === null || slotIdx === this.lastMaiHoaAfterimageSlotIdx) return
    this.lastMaiHoaAfterimageSlotIdx = slotIdx
    const ghost = this.spawnHeroAfterimageClone(clipName, MAI_HOA_THUNG_AFTERIMAGE_TINT)
    if (!ghost) return
    ghost.root.position.set(wx, wy, wz)
    ghost.root.rotation.y = this.heroYawRad
    this.root.add(ghost.root)
    ghost.update(0, 0.52, camYawRad)
    this.maiHoaAfterimages.push({ handle: ghost, ageSec: 0, maxAgeSec: 0.42 })
  }

  private applyHeroGroundShadow(pos: THREE.Vector3, dissolveCutScale = 1): void {
    const liftY = pos.y - this.resolveMemoGroundHeight(pos.x, pos.z)
    const liftScale = liftY > 0.001 ? Math.max(0.42, 1 - liftY * 0.16) : 1
    const s = liftScale * dissolveCutScale
    this.hero.shadowMesh.position.y = liftY > 0.001 ? ACTOR_CONTACT_SHADOW_Y - liftY : ACTOR_CONTACT_SHADOW_Y
    this.hero.shadowMesh.scale.set(this.heroShadowScaleX * s, 1, this.heroShadowScaleZ * s)
    if (dissolveCutScale < 0.08) this.hero.shadowMesh.visible = false
  }

  private refreshWarmLightSources(includeHeroLantern: boolean): void {
    collectHeroWarmLightSources(
      includeHeroLantern, this.hero.group.position, this.heroLanternLight,
      this.zoneWarmPointLights, this.warmSourcePool, this.activeWarmSources,
    )
    this.sheetRenderer.setWarmLightSources(this.activeWarmSources)
  }

  private stepHeroSheetOrLegacy(
    player: WorldActorVisualState, packId: string, heroUsesSheet: boolean, poseKey: string,
    heroIsMoving: boolean, lowHp: boolean, choreo: HeroChoreographyFrameResolution,
    heldSpotId: string | null, effectiveFacing: CompassDirection, effectiveAimRad: number | null,
    ctx: ActorFrameCtx, heroVisible: boolean, occluded: boolean,
    dissolve: ReturnType<NonNullable<ReturnType<typeof getBoundHeroDissolveController>>['getCurrentFrame']> | null,
    sheetFrame: HeroSheetResolvedFrame | null,
    legacyParams: ReturnType<typeof resolveLegacyHeroActorParams> | null,
  ): boolean {
    if (heroUsesSheet && sheetFrame) {
      this.rig2dPool.disposeSlot('hero')
      const { res, triggeredClip } = sheetFrame
      this.heroMountedActive = res.isMounted; this.heroShadowScaleX = res.shadowScaleX; this.heroShadowScaleZ = res.shadowScaleZ
      this.hero.labelMesh.position.y = res.labelOffsetY; this.hero.lastAction = res.clipName
      this.hero.desiredWeaponVisible = false; this.hero.desiredModularWeaponId = null
      const nightFactor = ctx.dayNight?.nightFactor ?? 0, inCombat = Boolean(player.inCombat)
      const suppressNightLantern = this.heroLanternSuppressRemainingSec > 0.001 || this.activeZoneId.startsWith('bi_canh_') || this.activeZoneId.startsWith('dungeon_') || this.activeZoneId.startsWith('arena_') || this.activeZoneId.startsWith('trial_')
      const lanternActive = isHeroSaddleOrHandheldLanternLit({ heroVisible, clipName: res.clipName, isMounted: res.isMounted, nightFactor, inCombat, suppressNightLantern, activeStationSpotId: heldSpotId })
      const warmLantern01 = this.heroLanternLight.update({
        active: lanternActive, isWalking: res.clipName === 'lantern_walk' || res.clipName === 'mount_walk' || res.clipName === 'mount_run',
        isMounted: res.isMounted, nightFactor, elapsedSec: ctx.elapsedSec, dtSec: ctx.dtSec, facing: effectiveFacing, aimAngleRad: effectiveAimRad, camYawRad: ctx.yawAngle,
      })
      this.refreshWarmLightSources(heroVisible)
      const flags = resolveHeroSheetMotionFlags({ player, res, leapCompleted: this.heroAgileMotion.leapCompleted, leapActive: this.heroAgileMotion.leapActive })
      const actionTiming = resolveHeroSheetActionTiming(flags.sheetClipName, triggeredClip, this.heroActionTrigger.getSeq(), player, isHeroSheetCombatActionClip)
      return this.sheetRenderer.stepActor(buildHeroSheetStepInput({
        packId, binding: this.hero, player, flags, effectiveFacing, effectiveAimRad, camYawRad: ctx.yawAngle,
        dtSec: ctx.dtSec, heroVisible, occluded, dissolve, inCombat, warmLantern01, actionTiming,
      }))
    }
    this.heroLanternLight.update({ active: false, isWalking: false, nightFactor: 0, elapsedSec: ctx.elapsedSec, dtSec: ctx.dtSec, facing: effectiveFacing, aimAngleRad: effectiveAimRad, camYawRad: ctx.yawAngle })
    this.refreshWarmLightSources(false)
    this.sheetRenderer.disposeSlot('hero')
    this.heroMountedActive = false; this.heroShadowScaleX = 1; this.heroShadowScaleZ = 1; this.hero.labelMesh.position.y = 3.25
    const leg = legacyParams!
    this.afterimagePool.setHeroLoadout({ hairId: leg.hairId, outfitId: leg.outfitId, rightWeaponId: leg.rightWeaponId, leftWeaponId: leg.leftWeaponId })
    this.hero.desiredWeaponVisible = leg.weaponVisible; this.hero.desiredModularWeaponId = leg.rightWeaponId; this.hero.lastAction = leg.requestedHeroClip
    return this.rig2dPool.stepActor({
      id: 'hero', packId, binding: this.hero, pose: leg.effectiveLoadoutClip, facing: effectiveFacing,
      aimAngleRad: effectiveAimRad, camYawRad: ctx.yawAngle, dtSec: ctx.dtSec, visible: heroVisible, occluded,
      isHero: true, alive: player.alive, hitFlashRemainingMs: player.hitFlashRemainingMs, activeAnimClip: leg.requestedHeroClip,
      activeAnimSeq: player.activeAnimSeq, activeAnimStartOffsetSec: player.activeAnimStartOffsetSec,
      animTimeScale: player.animTimeScale, attackSpeed: player.attackSpeed, hurtAnimSeq: player.hurtAnimSeq,
      comboEntryMode: player.comboEntryMode, hairId: leg.hairId, outfitId: leg.outfitId,
      rightWeaponId: leg.rightWeaponId, leftWeaponId: leg.leftWeaponId, ...leg.blendParams, dissolve,
    })
  }

  private prepareLegacyHeroParams(
    packId: string, player: WorldActorVisualState, poseKey: string, heroIsMoving: boolean, lowHp: boolean,
    choreo: HeroChoreographyFrameResolution, ctx: ActorFrameCtx,
  ): ReturnType<typeof resolveLegacyHeroActorParams> {
    const safeWardrobe = resolveGenderSafeModularWardrobe(packId, player.hairId ?? this.heroHairId, player.outfitId ?? this.heroOutfitId)
    this.setHeroHairId(safeWardrobe.hairId); this.setHeroOutfitId(safeWardrobe.outfitId)
    const relaxedIdle = this.heroIdleRoller.step(poseKey === 'idle' && !player.inCombat && !heroIsMoving && !lowHp && !choreo.clipOverride, ctx.elapsedSec)
    const leg = resolveLegacyHeroActorParams({
      packId, heroBundle: this.rig2dStore.getActorSync(packId), player, poseKey, relaxedIdle, lowHp,
      choreoClipOverride: choreo.clipOverride, hideHandWeapon: choreo.hideHandWeapon,
      hairId: this.heroHairId, outfitId: this.heroOutfitId, dtSec: ctx.dtSec,
      mirrorState: this.heroPlaybackMirror, mirrorPackRef: this.heroPlaybackMirrorPackRef, swordWeaponId: HERO_SWORD_WEAPON_ID,
    })
    if (leg.resetMirror) this.heroPlaybackMirror = leg.resetMirror
    return leg
  }

  private syncHero(player: WorldActorVisualState, enemies: readonly WorldActorVisualState[], ctx: ActorFrameCtx, occluded: boolean): void {
    this.heroQiBurstRemainingSec = Math.max(0, this.heroQiBurstRemainingSec - Math.max(0, ctx.dtSec))
    this.heroLanternSuppressRemainingSec = isHeroCombatEngageActive(player, enemies)
      ? 5.0
      : Math.max(0, this.heroLanternSuppressRemainingSec - Math.max(0, ctx.dtSec))
    const tp = this.coordMapper.coreToWorldXZ(player.x, player.y)
    const targetVec = new THREE.Vector3(tp.wx, this.resolveMemoGroundHeight(tp.wx, tp.wz), tp.wz)
    const animSeqChanged = player.activeAnimSeq !== undefined && player.activeAnimSeq !== this.lastActiveAnimSeq
    this.lastActiveAnimSeq = player.activeAnimSeq
    const packId = player.spritePackId.trim() || DEFAULT_HERO_PACK
    if (this.hero.requestedPackId !== packId) void this.preloadActorFallback(this.hero, packId)
    const heroUsesSheet = isHeroMortalSheetPack(packId) || this.rig2dStore.getActorKindSync(packId) === 'sheet'
    this.afterimagePool.setCamYawRad(ctx.yawAngle)
    const plan = resolveHeroSyncFramePlan({
      player, dtSec: ctx.dtSec, packId, heroUsesSheet, hasLastHeroCore: this.hasLastHeroCore,
      lastHeroCoreWx: this.lastHeroCoreWx, lastHeroCoreWz: this.lastHeroCoreWz,
      activeZoneId: this.activeZoneId, overworldFishingActive: this.overworldFishingActive,
      overworldFishingState: this.overworldFishingState, activeIslandActivity: this.activeIslandActivity,
      stationShowcaseOverride: this.stationShowcaseOverride, maiHoaThungPosts: this.maiHoaThungPosts,
      targetVec, groundHeightFn: this.cachedHeroGroundHeightFn, heroActionTrigger: this.heroActionTrigger,
      heroMountToggleEnabled: this.heroMountToggleEnabled, activeWeather: ctx.activeWeather,
      nightFactor: ctx.dayNight?.nightFactor ?? 0, heroQiBurstActive: this.heroQiBurstRemainingSec > 0,
      suppressNightLantern: this.heroLanternSuppressRemainingSec > 0.001 || this.activeZoneId.startsWith('bi_canh_') || this.activeZoneId.startsWith('dungeon_') || this.activeZoneId.startsWith('arena_') || this.activeZoneId.startsWith('trial_'),
      sheetRenderer: this.sheetRenderer, getMirrorQueuedTransitionClip: () => this.heroPlaybackMirror.queuedTransitionClip,
      lastStationAnchorSpotId: this.lastStationAnchorSpotId,
      prepareLegacyParams: (poseKey, moving, lowHp, choreo) => this.prepareLegacyHeroParams(packId, player, poseKey, moving, lowHp, choreo, ctx),
    })
    this.lastHeroCoreWx = player.x; this.lastHeroCoreWz = player.y; this.hasLastHeroCore = true
    this.lastStationAnchorSpotId = plan.heldSpotId; this.heroYawRad = plan.heroYawRad
    const visualPos = this.resolveHeroTargetPos(player, plan.choreo.maiHoaStep, plan.heldSpotId, targetVec, ctx.dtSec, animSeqChanged)
    this.hero.group.position.copy(visualPos); this.heroLanternLight.root.position.copy(visualPos); this.heroContainer.x = player.x; this.heroContainer.y = player.y
    this.lastHeroClip = player.activeAnimClip?.trim() || plan.choreo.clipOverride || null
    const step = plan.choreo.maiHoaStep
    if (step?.afterimageSlotIdx !== null && step?.afterimageSlotIdx !== undefined) {
      this.maybeSpawnMaiHoaAfterimage(step.afterimageSlotIdx, step.clipName, step.wx, step.wy, step.wz, ctx.yawAngle)
    } else { this.lastMaiHoaAfterimageSlotIdx = -1 }

    const dissolve = getBoundHeroDissolveController(this.renderer)?.getCurrentFrame() ?? null
    const heroVisible = !this.heroVisualVanished && !(dissolve?.hidden)
    const rig2dActive = this.stepHeroSheetOrLegacy(
      player, packId, heroUsesSheet, plan.poseKey, plan.heroIsMoving, plan.lowHp, plan.choreo, plan.heldSpotId,
      plan.effectiveFacing, plan.effectiveAimRad, ctx, heroVisible, occluded, dissolve, plan.sheetFrame, plan.legacyParams,
    )
    const dissolveCutScale = dissolve?.active && (dissolve.mode === 1 || dissolve.mode === 2) ? Math.max(0, Math.min(1, dissolve.cutV)) : 1
    this.syncHeroAfterRigStep(player, enemies, ctx, occluded, visualPos, heroVisible, rig2dActive, heroUsesSheet, plan.poseKey, packId, dissolveCutScale)
    this.nhanNhiVfx.update(ctx.dtSec, isNhanNhiChimeVfxActive(heroVisible, this.activeZoneId, plan.choreo.activeStationSpotId))
  }

  private syncHeroAfterRigStep(
    player: WorldActorVisualState, enemies: readonly WorldActorVisualState[], ctx: ActorFrameCtx, occluded: boolean,
    visualPos: THREE.Vector3, heroVisible: boolean, rig2dActive: boolean, heroUsesSheet: boolean, poseKey: string, packId: string,
    dissolveCutScale = 1,
  ): void {
    if (rig2dActive) {
      const antiPos = this.applyHeroPointBlankAntiPhasing(player, enemies, visualPos.clone())
      this.hero.group.position.copy(antiPos); this.heroLanternLight.root.position.copy(antiPos)
      if (heroUsesSheet && antiPos.distanceToSquared(visualPos) > 1e-9) {
        this.sheetRenderer.resnapSlotIfMoved('hero', this.hero, ctx.yawAngle)
      } else if (!heroUsesSheet) {
        this.rig2dPool.resnapSlotIfMoved('hero', antiPos, visualPos, ctx.yawAngle)
      }
      this.applyHeroGroundShadow(antiPos, dissolveCutScale)
      this.hero.silhouetteMesh.visible = false; this.hero.silhouetteMesh.matrixAutoUpdate = false; this.hero.silhouetteMesh.matrixWorldAutoUpdate = false
    } else {
      this.applyHeroGroundShadow(visualPos, dissolveCutScale)
      stepHeroFallbackSprite({
        assetCache: this.assetCache, hero: this.hero, heroBodySpriteRef: this.heroBodySpriteRef,
        poseKey, facing: player.facing, elapsedSec: ctx.elapsedSec, hitFlashRemainingMs: player.hitFlashRemainingMs,
        alive: player.alive, heroVisible, occluded, isDisposed: () => this.disposed,
      })
    }
    this.heroRestRingRamp01 = syncHeroPostRigEffects({
      player, dtSec: ctx.dtSec, elapsedSec: ctx.elapsedSec, yawAngle: ctx.yawAngle,
      heroVisible, rig2dActive, heroUsesSheet, heroYawRad: this.heroYawRad, packId,
      nightFactor: ctx.dayNight?.nightFactor ?? 0, dayNight: ctx.dayNight, weaponAuraTex: this.weaponAuraTex,
      heroRestRingRamp01: this.heroRestRingRamp01, floatingSwordHalo: this.floatingSwordHalo,
      weaponAura: this.weaponAura, spectralPhapTuong: this.spectralPhapTuong,
      rig2dPool: this.rig2dPool, sheetRenderer: this.sheetRenderer, rig2dStore: this.rig2dStore,
      heroRestRing: this.heroRestRing, heroRestMat: this.heroRestMat, meditationParticles: this.meditationParticles,
      hero: this.hero, heroLoadedPackRef: this.heroLoadedPackRef,
    })
  }

  private stepEnemyOrNpc(
    id: string, packId: string, binding: ActorVisualBinding, pose: string, facing: CompassDirection,
    aimAngleRad: number | null, ctx: ActorFrameCtx, opts: StepEnemyRigOptions & { readonly npcPhaseSeedId?: string | null },
  ): boolean {
    const kind = this.rig2dStore.getActorKindSync(packId)
    if (kind === null) {
      if (this.renderer) void this.rig2dStore.loadActorOrSheet(packId)
      return false
    }
    if (kind === 'sheet') {
      this.rig2dPool.disposeSlot(id)
      return this.sheetRenderer.stepActor({
        id, packId, binding, pose, facing, aimAngleRad, camYawRad: ctx.yawAngle, dtSec: ctx.dtSec, visible: true,
        alive: opts.alive, hitFlashRemainingMs: opts.hitFlashRemainingMs, activeAnimClip: opts.activeAnimClip,
        activeAnimSeq: opts.activeAnimSeq, animTimeScale: opts.animTimeScale, hurtAnimSeq: opts.hurtAnimSeq, visualScale: opts.visualScale,
        dissolve: opts.dissolve, opacity: opts.opacity,
        enableXray: opts.isBoss, occluded: opts.isBoss, npcPhaseSeedId: opts.npcPhaseSeedId,
      })
    }
    this.sheetRenderer.disposeSlot(id)
    return this.rig2dPool.stepActor({
      id, packId, binding, pose, facing, aimAngleRad, camYawRad: ctx.yawAngle, dtSec: ctx.dtSec, visible: true,
      alive: opts.alive, hitFlashRemainingMs: opts.hitFlashRemainingMs, activeAnimClip: opts.activeAnimClip,
      activeAnimSeq: opts.activeAnimSeq, animTimeScale: opts.animTimeScale, hurtAnimSeq: opts.hurtAnimSeq, npcPhaseSeedId: opts.npcPhaseSeedId,
    })
  }

  private syncEnemies(enemies: readonly WorldActorVisualState[], ctx: ActorFrameCtx): void {
    syncEnemyActorEntries(enemies, {
      root: this.root, sharedAssets: this.sharedAssets, assetCache: this.assetCache, rig2dStore: this.rig2dStore,
      rig2dPool: this.rig2dPool, sheetRenderer: this.sheetRenderer, bossDissolve: this.bossDissolve,
      enemies: this.enemies, coordMapper: this.coordMapper, groundHeightFn: this.groundHeightFn,
      elapsedSec: ctx.elapsedSec, dtSec: ctx.dtSec, isDisposed: () => this.disposed, translate: this.translate,
      preloadActorFallback: (b, p) => this.preloadActorFallback(b, p),
      stepEnemyRig: (id, packId, binding, pose, facing, aimRad, opts) =>
        this.stepEnemyOrNpc(id, packId, binding, pose, facing, aimRad, ctx, opts),
      evictPackIfUnused: (p) => this.evictPackIfUnused(p),
      rebuildInteractiveMeshes: () => this.rebuildInteractiveMeshes(),
      reflectionExcluder: this.reflectionExcluder,
      enemyBindingPool: this.enemyBindingPool,
      onBossDissolveStarted: (wx, wy, wz) => this.bossDissolveListener?.(wx, wy, wz),
    })
  }

  private syncNpcs(ctx: ActorFrameCtx): void {
    for (const npc of this.npcs) {
      if (ctx.scheduleState) {
        const s = evaluateFunctionalNpcSchedule(npc.npc.role, ctx.scheduleState)
        const tp = this.coordMapper.coreToWorldXZ(npc.npc.position.x + s.nightOffsetPx.x, npc.npc.position.y + s.nightOffsetPx.y)
        npc.binding.group.position.set(tp.wx, this.groundHeightFn(tp.wx, tp.wz), tp.wz)
      }
      const show = !this.renderer || npc.binding.group.position.distanceTo(ctx.heroPos) <= 40 || npc.npcId === this.activeDialogNpcId
      if (!show) {
        this.rig2dPool.hideSlot(`npc_${npc.npcId}`); this.sheetRenderer.hideSlot(`npc_${npc.npcId}`)
        npc.binding.group.visible = false; npc.binding.group.matrixWorldAutoUpdate = false; continue
      }
      npc.binding.group.visible = true; npc.binding.group.matrixWorldAutoUpdate = true
      const resolved = resolveNpcDialogPose(npc.npcId === this.activeDialogNpcId, ctx.heroMoving, this.heroContainer, npc.container, npc.npc.interactRadiusPx, ctx.heroPos, npc.binding.group.position, NPC_DIRECTION_BY_ROLE[npc.npc.role] ?? 'south')
      if (resolved.clearDialog && npc.npcId === this.activeDialogNpcId) this.activeDialogNpcId = null
      npc.activeAction = resolved.action; npc.facing = resolved.dir
      const ok = this.stepEnemyOrNpc(`npc_${npc.npcId}`, npc.packId, npc.binding, resolved.action, resolved.dir, null, ctx, { alive: true, npcPhaseSeedId: npc.npcId })
      if (!ok) {
        stepActorSpriteSheet(this.assetCache, npc.binding, resolved.action, resolved.dir, ctx.elapsedSec + npc.phaseOffsetSec, () => this.disposed, () => {
          applyFallbackSpriteVisuals(npc.binding, true, false, 0, true)
        })
        applyFallbackSpriteVisuals(npc.binding, true, false, 0, true)
      }
      npc.binding.labelMesh.visible = true
    }
  }

  public setHeroVisualVanished(vanished: boolean): void { this.heroVisualVanished = vanished; this.hero.group.visible = !vanished }
  public getHeroVisualYawRad(): number { return this.heroYawRad }
  public getHeroVisualWorldPosition(out = new THREE.Vector3()): THREE.Vector3 { return out.copy(this.hero.group.position) }
  public getFloatingSwordHalo(): Ws3dFloatingSwordHalo { return this.floatingSwordHalo }
  public setBossDissolveListener(fn: ((wx: number, groundY: number, wz: number) => void) | null): void { this.bossDissolveListener = fn }
  public setSpiritSwordTemplateListener(fn: ((wp: THREE.Object3D) => void) | null): void {
    this.spiritSwordUnsub?.(); this.spiritSwordUnsub = fn ? this.vfxWeaponLoader.subscribeSpiritSwordTemplate(fn) : null
  }
  public notifySpiritSwordTemplateLoaded(wp: THREE.Object3D): void { this.vfxWeaponLoader.notifySpiritSwordTemplateLoaded(wp) }
  public spawnHeroAfterimageClone(clipName: string, tintHex: number, style: 'afterimage' | 'phap_tuong' = 'afterimage'): Ws3dAfterimageActorHandle | null {
    return this.afterimagePool.spawnAfterimage(this.hero.requestedPackId || DEFAULT_HERO_PACK, clipName, tintHex, style)
  }
  public sampleHeroHandWorldPositions(outLeft: THREE.Vector3, outRight: THREE.Vector3): boolean { return !this.disposed && (this.sheetRenderer.sampleSockets('hero', outLeft, outRight, TMP_SWORD_TIP, TMP_BODY) || this.rig2dPool.sampleSockets('hero', outLeft, outRight, TMP_SWORD_TIP, TMP_BODY)) }
  public sampleHeroSheetFishingTipWorld(outTip: THREE.Vector3): boolean {
    const diag = this.disposed ? null : this.sheetRenderer.getSlotDiagnostic('hero')
    const localTip = diag?.visible ? resolveHeroSheetFishingRodTipLocal(diag.clipName, diag.frameIdx, diag.dirIdx) : null
    return Boolean(localTip && this.sheetRenderer.sampleSlotLocalPointWorld('hero', localTip[0], localTip[1], outTip))
  }
  public sampleHeroSwordTipWorldPosition(outTip: THREE.Vector3): boolean {
    if (this.disposed || (!this.hero.desiredWeaponVisible && this.hero.desiredModularWeaponId !== HERO_SWORD_WEAPON_ID)) return false
    return this.sheetRenderer.sampleSockets('hero', TMP_HAND_L, TMP_HAND_R, outTip, TMP_BODY) || this.rig2dPool.sampleSockets('hero', TMP_HAND_L, TMP_HAND_R, outTip, TMP_BODY)
  }
  public sampleHeroBodyWorldPosition(outPos: THREE.Vector3): boolean { return !this.disposed && (this.sheetRenderer.sampleSockets('hero', TMP_HAND_L, TMP_HAND_R, TMP_SWORD_TIP, outPos) || this.rig2dPool.sampleSockets('hero', TMP_HAND_L, TMP_HAND_R, TMP_SWORD_TIP, outPos)) }
  public getHeroSilhouetteBounds(out: { bottomY: number; topY: number; widthM: number }): { bottomY: number; topY: number; widthM: number } {
    if (!this.disposed && this.sheetRenderer.getSlotSilhouetteBounds('hero', out)) return out
    out.bottomY = 0; out.topY = 1.50; out.widthM = 0.82; return out
  }
  public getInteractiveMeshes(): readonly THREE.Mesh[] { return this.interactiveMeshes }
  public getLoadedCelPackIds(): readonly string[] { return this.rig2dStore.getLoadedBundleIds() }
  public getEnemyNodesDiagnostic(): Map<string, { readonly container: { readonly x: number; readonly y: number } }> { return this.enemies }
  public getNpcNodesDiagnostic(): readonly Ws3dNpcNodeDiagnostic[] {
    return this.npcs.map((n) => ({
      npcId: n.npcId, packId: n.packId, phaseOffsetSec: n.phaseOffsetSec, container: n.container, activeAction: n.activeAction, facing: n.facing,
      isCelActive: Boolean(this.sheetRenderer.getSlotDiagnostic(`npc_${n.npcId}`)?.visible || this.rig2dPool.getSlotDiagnostic(`npc_${n.npcId}`)?.visible),
    }))
  }
  public getTownCrowdDiagnostic(): TownCrowdDiagnosticSnapshot { return this.townCrowd.getDiagnostic() }
  public getPlayerRendererDiagnostic(): Ws3dPlayerRendererDiagnostic {
    return {
      container: this.heroContainer, bodySprite: this.heroBodySpriteRef, loadedPack: this.heroLoadedPackRef, silhouetteSprite: this.hero.silhouetteMesh,
      is3dCelActive: () => Boolean(this.sheetRenderer.getSlotDiagnostic('hero')?.visible || this.rig2dPool.getSlotDiagnostic('hero')?.visible),
      is3dXrayActive: () => this.sheetRenderer.isHeroXrayActive() || this.rig2dPool.isHeroXrayActive(),
      getHeroMixerStepCount: () => this.sheetRenderer.getHeroStepCount() + this.rig2dPool.getHeroStepCount(),
      getHeroGroundY: () => this.groundHeightFn(this.hero.group.position.x, this.hero.group.position.z),
      getHeroActiveAction: () => this.sheetRenderer.getSlotDiagnostic('hero')?.clipName ?? this.rig2dPool.getSlotDiagnostic('hero')?.clipName ?? this.hero.lastAction,
      isHeroWeaponVisible: () => Boolean(this.hero.desiredWeaponVisible || this.hero.desiredModularWeaponId),
    }
  }
  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.spiritSwordUnsub?.(); this.spiritSwordUnsub = null; this.bossDissolveListener = null; this.bossDissolve.clearAll()
    this.floatingSwordHalo.dispose(); this.heroLanternLight.dispose(); this.weaponAura.dispose(); this.spectralPhapTuong.dispose(); this.nhanNhiVfx.dispose(); this.meditationParticles.dispose()
    this.afterimagePool.dispose(); this.townCrowd.dispose(); this.transientKyNgo.dispose(); this.sheetRenderer.dispose(); this.rig2dPool.dispose(); this.rig2dStore.disposeAll(); this.vfxWeaponLoader.dispose()
    disposeActorBinding(this.hero); for (const e of this.enemies.values()) disposeActorBinding(e.binding); for (const n of this.npcs) disposeActorBinding(n.binding)
    this.enemies.clear(); drainEnemyBindingPool(this.enemyBindingPool); this.npcs.length = 0; this.interactiveMeshes.length = 0; for (const a of this.maiHoaAfterimages) a.handle.dispose(); this.maiHoaAfterimages.length = 0
    disposeActorSharedAssets(this.sharedAssets); this.heroRestGeo.dispose(); this.shadowTex.dispose(); this.root.parent?.remove(this.root)
  }
}
