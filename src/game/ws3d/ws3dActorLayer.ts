// Clean WS 3D cel-anime actor layer: unthrottled 60FPS hero/combat skeletal playback + headless fallback.

import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { WorldNpcPlacementDef } from '@/core/world/WorldMapContract'
import {
  createContactShadowTexture, createSpiritOrbMesh, paintEnemyHud, paintNpcPlate, paintPlayerLabel, stepSpiritOrb,
} from './ws3dActorCanvas'
import {
  createActorBinding, createActorSharedAssets, createHeroRestRingMesh, createTargetRingMesh,
  disposeActorBinding, disposeActorSharedAssets, hydrateEnemyHurtAnimPack, hydrateHeroExtraAnimPack,
  hydrateHeroSharedWeaponAndAnims, loadCelActorForBinding, normalizePoseKey, resolveHeroEquipmentVisuals,
  resolveNpcDialogPose, stepActorSpriteSheet, stepBindingCelVisuals,
  type ActorSharedAssets, type ActorVisualBinding, type Ws3dNpcNodeDiagnostic, type Ws3dPlayerRendererDiagnostic,
} from './ws3dActorUi'
import type { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dCelActorCache, type Ws3dAfterimageActorHandle } from './ws3dCelActorRenderer'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { computeDeterministicPhaseOffsetSec, resolveNpcActorPackId } from './ws3dNpcVisualCatalog'
import { Ws3dFloatingSwordHalo } from './ws3dFloatingSwordHalo'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import { SHAOLIN_LAC_TINH_LAND_DELAY_SEC, SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC } from './ws3dVfxShaolinStaff'

interface EnemyActorEntry { readonly id: string; readonly container: { x: number; y: number }; readonly binding: ActorVisualBinding; readonly targetRing: THREE.Mesh }
interface NpcActorEntry { readonly npcId: string; readonly packId: string; readonly phaseOffsetSec: number; readonly container: { x: number; y: number }; readonly npc: WorldNpcPlacementDef; readonly binding: ActorVisualBinding; activeAction: string; facing: CompassDirection }
interface ActorFrameCtx { readonly elapsedSec: number; readonly dtSec: number; readonly yawAngle: number; readonly heroPos: THREE.Vector3; readonly heroMoving: boolean; readonly dayNight?: Ws3dDayNightState }

const DEFAULT_HERO_PACK = 'vo_mon_nam_ba026'
const HERO_STAFF_WEAPON_ID = 'wp4002a_staff'; const HERO_SABER_WEAPON_ID = 'wp3001a_saber'
const HERO_SWORD_WEAPON_ID = 'wp2001a_sword'; const HERO_SPIRIT_SWORD_WEAPON_ID = 'wp2005a_sword'
const HERO_WEAPON_AURA_TEX_KEY = 'ws3d_aura:golden_flame_blade'
const HERO_WEAPON_AURA_TEX_PATH = 'assets/ws3d/vfx/textures/tex_nm_fire_blade_aura.png'
const HERO_SHARED_WEAPON_PACKS: readonly (readonly [string, string, string])[] = [
  ['assets/ws3d/actors/anims/hero_anim_thieu_lam_con.glb', HERO_STAFF_WEAPON_ID, 'assets/ws3d/weapons/wp4002a_staff.glb'],
  ['assets/ws3d/actors/anims/hero_anim_thieu_lam_dao.glb', HERO_SABER_WEAPON_ID, 'assets/ws3d/weapons/wp3001a_saber.glb'],
  ['assets/ws3d/actors/anims/hero_anim_vo_dang_kiem.glb', HERO_SWORD_WEAPON_ID, 'assets/ws3d/weapons/wp2001a_sword.glb'],
  ['assets/ws3d/actors/anims/hero_anim_vo_dang_quyen.glb', HERO_SPIRIT_SWORD_WEAPON_ID, 'assets/ws3d/weapons/wp2005a_sword.glb'],
]
const HERO_EXTRA_ANIM_PACKS: readonly string[] = [
  'assets/ws3d/actors/anims/hero_anim_vo_mon_quyen.glb',
]
interface LeapArcSpec {
  readonly takeoffDelaySec: number
  readonly landSec: number
  readonly peakHeightM?: number
}
const LEAP_ARC_SPEC_BY_CLIP: Readonly<Record<string, LeapArcSpec>> = {
  skill_tl_van_phat_leap: { takeoffDelaySec: 0, landSec: 0.9 },
  skill_vd_lac_tinh: { takeoffDelaySec: SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC, landSec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC },
  skill_vd_dap_hac_backleap: { takeoffDelaySec: 0.08, landSec: 0.78, peakHeightM: 0.95 },
}
const NPC_DIRECTION_BY_ROLE: Readonly<Partial<Record<WorldNpcPlacementDef['role'], CompassDirection>>> = {
  merchant: 'south', breakthrough_gate: 'south', sect_envoy: 'south-west', sect_elder: 'south', beggar_intel: 'south-east', profession_master: 'south',
}
const TMP_HERO_PELVIS_OFFSET = new THREE.Vector3()
const POINT_BLANK_CHEST_GAP_M = 0.72

export class Ws3dActorLayer {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache; private readonly celCache = new Ws3dCelActorCache(); private readonly translate?: (key: string) => string
  private readonly shadowTex: THREE.Texture; private readonly sharedAssets: ActorSharedAssets
  private readonly heroCoord = { x: 0, y: 0 }; private readonly heroWorldPos = new THREE.Vector3(); private readonly heroVisualPos = new THREE.Vector3()
  private readonly heroBodySpriteRef = { texture: { key: '__DEFAULT' } }; private readonly heroLoadedPackRef: { packId: string } = { packId: DEFAULT_HERO_PACK }
  private readonly hero: ActorVisualBinding; private readonly heroRestRing: THREE.Mesh; private readonly heroRestGeo: THREE.RingGeometry; private readonly heroRestMat: THREE.MeshBasicMaterial
  private readonly spiritOrb = createSpiritOrbMesh(); private readonly floatingSwordHalo = new Ws3dFloatingSwordHalo(); private readonly enemies = new Map<string, EnemyActorEntry>()
  private readonly npcs: NpcActorEntry[] = []; private readonly interactiveMeshes: THREE.Mesh[] = []
  private readonly heroLeapArc = { active: false, elapsedSec: 0, takeoffDelaySec: 0, landSec: 0.9, peakHeightM: 0, startWx: 0, startWz: 0 }
  private readonly heroParryAnim: { mode: 'parry' | 'execute' | null; remainingSec: number } = { mode: null, remainingSec: 0 }
  private lastHeroCoreWx = 0; private lastHeroCoreWz = 0; private hasLastHeroCore = false; private lastHeroClip: string | null = null
  private lastActiveAnimSeq: number | undefined = undefined
  private heroVisualVanished = false; private weaponAuraTex: THREE.Texture | null = null
  private spiritSwordTemplate: THREE.Object3D | null = null; private spiritSwordListener: ((wp: THREE.Object3D) => void) | null = null
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER; private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private activeDialogNpcId: string | null = null; private disposed = false

  constructor(assetCache: Ws3dAssetCache, translate?: (key: string) => string) {
    this.root.name = 'WS3D_ActorLayer'; this.assetCache = assetCache; this.translate = translate
    this.shadowTex = createContactShadowTexture()
    this.sharedAssets = createActorSharedAssets(this.shadowTex)
    this.hero = createActorBinding('hero', this.sharedAssets, null, 2.55)
    // Hero starts bare-handed by default until an explicit non-fist weapon is equipped.
    this.hero.desiredWeaponVisible = false
    const rest = createHeroRestRingMesh()
    this.heroRestRing = rest.mesh; this.heroRestGeo = rest.geometry; this.heroRestMat = rest.material
    this.hero.group.add(this.heroRestRing, this.spiritOrb.group, this.floatingSwordHalo.root)
    this.root.add(this.hero.group)
    void this.loadActorPack(this.hero, DEFAULT_HERO_PACK, () => {
      this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? DEFAULT_HERO_PACK
      this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey || '__DEFAULT'
    })
    void this.assetCache.loadSpritePackManifest('vo_mon_nu_dd001')
    void this.assetCache.loadTexture(HERO_WEAPON_AURA_TEX_KEY, HERO_WEAPON_AURA_TEX_PATH, { srgb: true, repeat: true, linearFilter: true })
      .then((tex) => { if (!this.disposed) this.weaponAuraTex = tex })
  }

  private async loadActorPack(binding: ActorVisualBinding, packId: string, onLoaded?: () => void): Promise<void> {
    const prevPackId = binding.loadedPackId
    binding.requestedPackId = packId
    void loadCelActorForBinding(this.celCache, binding, packId, () => this.disposed).then((ok) => {
      if (ok && binding === this.hero && !this.disposed) {
        for (const [animPath, wpId, wpPath] of HERO_SHARED_WEAPON_PACKS) {
          void hydrateHeroSharedWeaponAndAnims(this.celCache, binding, animPath, wpId, wpPath, () => this.disposed, (wp) => {
            if (wpId === HERO_SPIRIT_SWORD_WEAPON_ID) this.notifySpiritSwordTemplateLoaded(wp)
          })
        }
        for (const animPath of HERO_EXTRA_ANIM_PACKS) {
          void hydrateHeroExtraAnimPack(this.celCache, binding, animPath, () => this.disposed)
        }
      } else if (ok && binding !== this.hero && !this.disposed) {
        void hydrateEnemyHurtAnimPack(this.celCache, binding, packId, () => this.disposed)
      }
    })
    const manifest = await this.assetCache.loadSpritePackManifest(packId)
    if (this.disposed || binding.requestedPackId !== packId || !manifest) return
    binding.manifest = manifest; binding.loadedPackId = manifest.packId; binding.lastSheetKey = '__DIRTY'
    if (prevPackId && prevPackId !== manifest.packId) this.evictPackIfUnused(prevPackId)
    onLoaded?.()
  }

  private evictPackIfUnused(packId: string): void {
    if (this.hero.requestedPackId === packId || this.hero.loadedPackId === packId) return
    for (const enemy of this.enemies.values()) {
      if (enemy.binding.requestedPackId === packId || enemy.binding.loadedPackId === packId) return
    }
    for (const npc of this.npcs) {
      if (npc.binding.requestedPackId === packId || npc.binding.loadedPackId === packId) return
    }
    this.assetCache.disposeByPrefix(`wuxia_sprite:${packId}:`)
  }

  public setCoordMapper(mapper: Ws3dCoordMapper): void {
    this.coordMapper = mapper
    for (const npc of this.npcs) {
      const pos = this.coordMapper.coreToWorldXZ(npc.npc.position.x, npc.npc.position.y)
      npc.binding.group.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz), pos.wz)
    }
  }

  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void {
    this.groundHeightFn = fn
    for (const npc of this.npcs) { const p = npc.binding.group.position; p.y = fn(p.x, p.z) }
  }

  private async loadNpcActorPack(binding: ActorVisualBinding, npcPackId: string, phaseOffsetSec: number): Promise<void> {
    binding.requestedPackId = npcPackId
    const loadedCel = await loadCelActorForBinding(this.celCache, binding, npcPackId, () => this.disposed, phaseOffsetSec)
    if (this.disposed || binding.requestedPackId !== npcPackId) return
    if (loadedCel) { binding.loadedPackId = npcPackId; return }
    const manifest = await this.assetCache.loadSpritePackManifest(DEFAULT_HERO_PACK)
    if (this.disposed || binding.requestedPackId !== npcPackId || !manifest) return
    binding.manifest = manifest; binding.loadedPackId = manifest.packId; binding.lastSheetKey = '__DIRTY'
  }

  private collectActiveKeepPacks(extraPackIds?: Iterable<string>): Set<string> {
    const keep = new Set<string>([this.hero.requestedPackId || DEFAULT_HERO_PACK])
    if (this.hero.loadedPackId) keep.add(this.hero.loadedPackId)
    for (const enemy of this.enemies.values()) {
      if (enemy.binding.requestedPackId) keep.add(enemy.binding.requestedPackId)
      if (enemy.binding.loadedPackId) keep.add(enemy.binding.loadedPackId)
    }
    for (const npc of this.npcs) keep.add(npc.packId)
    if (extraPackIds) { for (const id of extraPackIds) keep.add(id) }
    return keep
  }

  private disposeEnemyEntry(entry: EnemyActorEntry, outPacks?: Set<string>): void {
    if (outPacks) {
      if (entry.binding.loadedPackId) outPacks.add(entry.binding.loadedPackId)
      if (entry.binding.requestedPackId) outPacks.add(entry.binding.requestedPackId)
    }
    disposeActorBinding(entry.binding)
    entry.targetRing.geometry.dispose()
    ;(entry.targetRing.material as THREE.Material).dispose()
  }

  public setActiveDialogNpcId(npcId: string | null): void { this.activeDialogNpcId = npcId }

  public clearEnemies(): void {
    if (this.enemies.size === 0) return
    const removedPacks = new Set<string>()
    for (const entry of this.enemies.values()) this.disposeEnemyEntry(entry, removedPacks)
    this.enemies.clear()
    for (const packId of removedPacks) this.evictPackIfUnused(packId)
    this.celCache.releaseUnusedTemplates(this.collectActiveKeepPacks())
    this.rebuildInteractiveMeshes()
  }

  public setNpcPlacements(placements: readonly WorldNpcPlacementDef[]): void {
    for (const npc of this.npcs) disposeActorBinding(npc.binding)
    this.npcs.length = 0; this.activeDialogNpcId = null
    const nextPacks = placements.map((p) => resolveNpcActorPackId(p.npcId, p.role))
    this.celCache.releaseUnusedTemplates(this.collectActiveKeepPacks(nextPacks))
    for (let i = 0; i < placements.length; i += 1) {
      const placement = placements[i]!; const packId = nextPacks[i]!
      const phaseOffsetSec = computeDeterministicPhaseOffsetSec(placement.npcId)
      const restDir = NPC_DIRECTION_BY_ROLE[placement.role] ?? 'south'
      const binding = createActorBinding(`npc_${placement.npcId}`, this.sharedAssets, { kind: 'npc', id: placement.npcId }, 2.55)
      const pos = this.coordMapper.coreToWorldXZ(placement.position.x, placement.position.y)
      binding.group.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz), pos.wz)
      paintNpcPlate(binding.labelCanvas, binding.labelTex, this.translate ? this.translate(placement.nameKey) : placement.nameKey, placement.role)
      this.root.add(binding.group)
      this.npcs.push({
        npcId: placement.npcId, packId, phaseOffsetSec, container: { x: placement.position.x, y: placement.position.y },
        npc: placement, binding, activeAction: 'idle', facing: restDir,
      })
      void this.loadNpcActorPack(binding, packId, phaseOffsetSec)
    }
    this.rebuildInteractiveMeshes()
  }

  public update(
    player: WorldActorVisualState, enemies: readonly WorldActorVisualState[], elapsedSec: number,
    yawAngle: number, playerOccluded: boolean, dtSec = 0.016, dayNight?: Ws3dDayNightState,
  ): void {
    if (this.disposed) return
    const pWorld = this.coordMapper.coreToWorldXZ(player.x, player.y)
    this.heroWorldPos.set(pWorld.wx, this.groundHeightFn(pWorld.wx, pWorld.wz), pWorld.wz)
    const ctx: ActorFrameCtx = { elapsedSec, dtSec, yawAngle, heroPos: this.heroWorldPos, heroMoving: player.isMoving, dayNight }
    this.syncHero(player, enemies, playerOccluded, ctx); this.syncEnemies(enemies, ctx); this.syncNpcs(ctx)
  }

  private consumeHeroAnimSeqChange(player: WorldActorVisualState): boolean {
    const clip = player.activeAnimClip?.trim() || null
    if (!clip) {
      this.lastActiveAnimSeq = undefined
      return false
    }
    const changed = player.activeAnimSeq !== undefined && player.activeAnimSeq !== this.lastActiveAnimSeq
    this.lastActiveAnimSeq = player.activeAnimSeq
    return changed
  }

  private applyHeroAnimSeqRetrigger(player: WorldActorVisualState): boolean {
    const seqChanged = this.consumeHeroAnimSeqChange(player)
    if (seqChanged) {
      this.hero.celActor?.requestActionRestart()
      this.hero.lastFrame = -1
    }
    return seqChanged
  }

  private armHeroLeapArc(leapSpec: LeapArcSpec, targetPos: THREE.Vector3): void {
    const peakHeightM = leapSpec.peakHeightM ?? 0
    Object.assign(this.heroLeapArc, {
      active: this.hasLastHeroCore || peakHeightM > 0,
      elapsedSec: 0,
      takeoffDelaySec: leapSpec.takeoffDelaySec,
      landSec: leapSpec.landSec,
      peakHeightM,
      startWx: this.hasLastHeroCore ? this.lastHeroCoreWx : targetPos.x,
      startWz: this.hasLastHeroCore ? this.lastHeroCoreWz : targetPos.z,
    })
  }

  private pinHeroGroundShadowOnArc(visualPos: THREE.Vector3): void {
    const liftY = visualPos.y - this.groundHeightFn(visualPos.x, visualPos.z)
    if (liftY <= 0.001) return
    this.hero.shadowMesh.position.y = 0.024 - liftY
    this.hero.shadowMesh.scale.multiplyScalar(Math.max(0.45, 1 - liftY * 0.25))
  }

  private resolveHeroVisualPos(
    player: WorldActorVisualState, targetPos: THREE.Vector3, dtSec: number, animSeqChanged: boolean,
  ): THREE.Vector3 {
    // Hold Hero rooted on takeoffDelaySec (e.g. staff plant + handstand), then fly along parabolic arc into landing (#641/#662/#679).
    const clip = player.activeAnimClip?.trim() || null
    const leapSpec = clip ? LEAP_ARC_SPEC_BY_CLIP[clip] : undefined
    if (leapSpec !== undefined && (clip !== this.lastHeroClip || animSeqChanged)) {
      this.armHeroLeapArc(leapSpec, targetPos)
    } else if (leapSpec === undefined || player.isMoving) {
      this.heroLeapArc.active = false
    }
    this.lastHeroCoreWx = targetPos.x; this.lastHeroCoreWz = targetPos.z; this.hasLastHeroCore = true; this.lastHeroClip = clip
    if (!this.heroLeapArc.active) return targetPos
    this.heroLeapArc.elapsedSec += Math.max(0, dtSec)
    if (this.heroLeapArc.elapsedSec >= this.heroLeapArc.landSec) { this.heroLeapArc.active = false; return targetPos }
    const flightDur = Math.max(0.1, this.heroLeapArc.landSec - this.heroLeapArc.takeoffDelaySec)
    const t = Math.max(0, Math.min(1, (this.heroLeapArc.elapsedSec - this.heroLeapArc.takeoffDelaySec) / flightDur))
    const wx = this.heroLeapArc.startWx + (targetPos.x - this.heroLeapArc.startWx) * t
    const wz = this.heroLeapArc.startWz + (targetPos.z - this.heroLeapArc.startWz) * t
    const arcLiftM = this.heroLeapArc.peakHeightM * 4 * t * (1 - t)
    return this.heroVisualPos.set(wx, this.groundHeightFn(wx, wz) + arcLiftM, wz)
  }

  private resolveHeroParryClip(player: WorldActorVisualState, dtSec: number): string | undefined {
    this.heroParryAnim.remainingSec = Math.max(0, this.heroParryAnim.remainingSec - Math.max(0, dtSec))
    if (!player.alive || player.isResting || player.isMoving || player.activeAnimClip) {
      this.heroParryAnim.remainingSec = 0; this.heroParryAnim.mode = null
      return undefined
    }
    if (this.heroParryAnim.remainingSec <= 0 || !this.heroParryAnim.mode) {
      this.heroParryAnim.mode = null
      return undefined
    }
    const wType = player.equippedWeaponType ?? 'fist'
    return this.heroParryAnim.mode === 'execute' ? `parry_execute_${wType}` : `parry_${wType}`
  }

  private applyHeroPointBlankAntiPhasing(
    player: WorldActorVisualState,
    enemies: readonly WorldActorVisualState[],
    visualPos: THREE.Vector3,
  ): THREE.Vector3 {
    if (player.isMoving || !player.activeAnimClip || !this.hero.celActor) return visualPos
    this.hero.celActor.getLivePelvisOffset(TMP_HERO_PELVIS_OFFSET)
    const yawRad = this.getHeroVisualYawRad()
    const fwdX = Math.sin(yawRad)
    const fwdZ = Math.cos(yawRad)
    const liveForwardPelvisM = Math.max(0, TMP_HERO_PELVIS_OFFSET.x * fwdX + TMP_HERO_PELVIS_OFFSET.z * fwdZ)
    if (liveForwardPelvisM <= 0.05) return visualPos

    let maxPushBack = 0
    for (const enemy of enemies) {
      if (!enemy.alive) continue
      const ew = this.coordMapper.coreToWorldXZ(enemy.x, enemy.y)
      const dx = ew.wx - visualPos.x
      const dz = ew.wz - visualPos.z
      const dist = Math.hypot(dx, dz)
      if (dist <= 1e-4) continue
      const cosAhead = (dx / dist) * fwdX + (dz / dist) * fwdZ
      if (cosAhead < 0.5) continue
      const minAllowedDistM = liveForwardPelvisM + POINT_BLANK_CHEST_GAP_M
      if (dist < minAllowedDistM) {
        maxPushBack = Math.max(maxPushBack, minAllowedDistM - dist)
      }
    }
    if (maxPushBack <= 0.001) return visualPos
    const nx = visualPos.x - fwdX * maxPushBack
    const nz = visualPos.z - fwdZ * maxPushBack
    this.hero.group.position.set(nx, this.groundHeightFn(nx, nz), nz)
    return this.hero.group.position
  }

  private syncHero(
    player: WorldActorVisualState,
    enemies: readonly WorldActorVisualState[],
    occluded: boolean,
    ctx: ActorFrameCtx,
  ): void {
    this.heroCoord.x = player.x; this.heroCoord.y = player.y
    const animSeqChanged = this.applyHeroAnimSeqRetrigger(player)
    const visualPos = this.resolveHeroVisualPos(player, ctx.heroPos, ctx.dtSec, animSeqChanged)
    this.hero.group.position.copy(visualPos)

    const packId = player.spritePackId.trim() || DEFAULT_HERO_PACK
    if (packId !== this.hero.requestedPackId) {
      void this.loadActorPack(this.hero, packId, () => {
        this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? packId
        this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey
      })
    }

    const poseKey = normalizePoseKey(player.pose, player.isResting)
    const { heroCelPose, weaponVisible: heroWeaponVisible, activeModularWeaponId } = resolveHeroEquipmentVisuals(
      poseKey, player.equippedWeaponType, HERO_STAFF_WEAPON_ID, HERO_SABER_WEAPON_ID, HERO_SWORD_WEAPON_ID, player.stanceVisualMode,
    )
    const parryClip = this.resolveHeroParryClip(player, ctx.dtSec)
    const rawAimRad = player.aimAngleRad
    const animStartOffsetSec = player.comboEntryMode === 'from_stance' ? 0 : (player.activeAnimStartOffsetSec ?? 0)
    const aimYawOverrideRad = rawAimRad !== undefined && Number.isFinite(rawAimRad) && !player.isMoving && !player.isResting
      ? Math.PI * 0.5 - rawAimRad
      : null
    stepActorSpriteSheet(this.assetCache, this.hero, poseKey, player.facing, ctx.elapsedSec, () => this.disposed, () => {
      this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? packId
      this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey
    })
    this.hero.desiredWeaponVisible = heroWeaponVisible
    this.hero.desiredModularWeaponId = activeModularWeaponId
    const heroVisible = !this.heroVisualVanished
    const hasCel = stepBindingCelVisuals(this.hero, heroCelPose, player.facing, ctx.dtSec, visualPos, ctx.dayNight, {
      isHero: true, occluded, hitFlashMs: player.hitFlashRemainingMs, alive: player.alive, yawAngle: ctx.yawAngle,
      animClipOverride: player.activeAnimClip ?? parryClip, animStartOffsetSec, weaponVisible: heroWeaponVisible, activeModularWeaponId, aimYawOverrideRad,
      weaponAuraKind: player.weaponAuraKind ?? null, weaponAuraTex: this.weaponAuraTex, visibilityOverride: heroVisible,
    })
    const clampedPos = this.applyHeroPointBlankAntiPhasing(player, enemies, visualPos)
    this.pinHeroGroundShadowOnArc(clampedPos)

    this.hero.spriteMesh.rotation.set(0, ctx.yawAngle, 0)
    this.hero.labelMesh.rotation.set(0, ctx.yawAngle, 0)
    this.hero.silhouetteMesh.rotation.set(0, ctx.yawAngle, 0)
    const activeTex = this.hero.spriteMat.map
    if (this.hero.silhouetteMat.map !== activeTex) { this.hero.silhouetteMat.map = activeTex; this.hero.silhouetteMat.needsUpdate = true }
    this.hero.silhouetteMat.opacity = !hasCel && activeTex ? 0.45 : 0
    this.hero.silhouetteMesh.visible = heroVisible && occluded

    const resting = heroVisible && (player.isResting || player.pose === 'rest')
    this.heroRestRing.visible = resting
    if (resting) {
      const s = 0.9 + 0.1 * Math.sin(ctx.elapsedSec * 4.2)
      this.heroRestRing.scale.set(s, s, s)
    }
    stepSpiritOrb(this.spiritOrb, player, ctx.elapsedSec, ctx.yawAngle)
    this.syncHeroFloatingSwords(player, heroVisible, ctx.dtSec, aimYawOverrideRad)

    const labelSig = `${player.displayName}:${player.element ?? 'physical'}`
    if (labelSig !== this.hero.lastLabelSig) {
      this.hero.lastLabelSig = labelSig
      paintPlayerLabel(this.hero.labelCanvas, this.hero.labelTex, player)
    }
  }

  private syncHeroFloatingSwords(player: WorldActorVisualState, heroVisible: boolean, dtSec: number, aimYaw: number | null): void {
    const active = heroVisible && player.alive && player.stanceVisualMode === 'floating_back_swords'
    this.floatingSwordHalo.update({ dtSec, active, swordCount: player.floatingSwordCount, heroYawRad: aimYaw ?? this.getHeroVisualYawRad() })
  }

  private stepSingleEnemyEntry(entry: EnemyActorEntry, enemy: WorldActorVisualState, ctx: ActorFrameCtx): void {
    entry.container.x = enemy.x; entry.container.y = enemy.y
    const shake = enemy.pose === 'hurt' && !entry.binding.celActor ? Math.sin(ctx.elapsedSec * 48) * 0.08 : 0
    const pos = this.coordMapper.coreToWorldXZ(enemy.x, enemy.y)
    entry.binding.group.position.set(pos.wx + shake, this.groundHeightFn(pos.wx, pos.wz), pos.wz)

    const packId = enemy.spritePackId.trim() || 'mob_son_tac_bc003'
    if (packId !== entry.binding.requestedPackId) void this.loadActorPack(entry.binding, packId)
    const poseKey = normalizePoseKey(enemy.pose)
    const hurtClip = poseKey === 'hurt' || poseKey === 'die' ? (enemy.activeHurtClip ?? undefined) : undefined
    const forceRestartAnim =
      poseKey === 'hurt' &&
      enemy.hurtAnimSeq !== undefined &&
      enemy.hurtAnimSeq > 0 &&
      enemy.hurtAnimSeq !== entry.binding.lastEnemyHurtSeq
    if (enemy.hurtAnimSeq !== undefined) entry.binding.lastEnemyHurtSeq = enemy.hurtAnimSeq
    stepActorSpriteSheet(this.assetCache, entry.binding, poseKey, enemy.facing, ctx.elapsedSec, () => this.disposed)
    stepBindingCelVisuals(entry.binding, poseKey, enemy.facing, ctx.dtSec, ctx.heroPos, ctx.dayNight, {
      isHero: false, occluded: false, hitFlashMs: enemy.hitFlashRemainingMs, alive: enemy.alive, yawAngle: ctx.yawAngle,
      animClipOverride: hurtClip, forceRestartAnim,
    })
    entry.binding.spriteMesh.rotation.set(0, ctx.yawAngle, 0)
    entry.binding.labelMesh.rotation.set(0, ctx.yawAngle, 0)
    entry.targetRing.visible = enemy.isSelectedTarget
    if (enemy.isSelectedTarget) { const pulse = 0.94 + 0.06 * Math.sin(ctx.elapsedSec * 6); entry.targetRing.scale.set(pulse, pulse, pulse) }

    const seals = enemy.activeSeals.map((s) => `${s.element}:${s.stacks}`).join(',')
    const brk = enemy.maxBreakGauge ? `${Math.round(enemy.breakGauge ?? enemy.maxBreakGauge)}/${Math.round(enemy.maxBreakGauge)}/${enemy.isBroken ? (Math.floor(ctx.elapsedSec * 12) % 2) + 1 : 0}` : ''
    const sig = `${Math.round(enemy.hp)}/${Math.round(enemy.maxHp)}/${Math.round(enemy.ward)}/${enemy.isSelectedTarget ? 1 : 0}/${enemy.tier}/${seals}/${brk}`
    if (sig !== entry.binding.lastLabelSig) {
      entry.binding.lastLabelSig = sig
      paintEnemyHud(entry.binding.labelCanvas, entry.binding.labelTex, enemy, ctx.elapsedSec)
    }
  }

  private syncEnemies(enemies: readonly WorldActorVisualState[], ctx: ActorFrameCtx): void {
    const activeIds = new Set<string>()
    let mapChanged = false
    for (const enemy of enemies) {
      activeIds.add(enemy.id)
      let entry = this.enemies.get(enemy.id)
      if (!entry) { entry = this.createEnemyEntry(enemy); this.enemies.set(enemy.id, entry); mapChanged = true }
      this.stepSingleEnemyEntry(entry, enemy, ctx)
    }

    const removedPacks = new Set<string>()
    for (const [id, entry] of this.enemies.entries()) {
      if (activeIds.has(id)) continue
      this.disposeEnemyEntry(entry, removedPacks); this.enemies.delete(id); mapChanged = true
    }
    if (removedPacks.size > 0) {
      for (const packId of removedPacks) this.evictPackIfUnused(packId)
      this.celCache.releaseUnusedTemplates(this.collectActiveKeepPacks())
    }
    if (mapChanged) this.rebuildInteractiveMeshes()
  }

  private createEnemyEntry(enemy: WorldActorVisualState): EnemyActorEntry {
    const binding = createActorBinding(`enemy_${enemy.id}`, this.sharedAssets, { kind: 'enemy', id: enemy.id }, 2.75)
    const targetRing = createTargetRingMesh()
    binding.group.add(targetRing); this.root.add(binding.group)
    void this.loadActorPack(binding, enemy.spritePackId.trim() || 'mob_son_tac_bc003')
    return { id: enemy.id, container: { x: enemy.x, y: enemy.y }, binding, targetRing }
  }

  private syncNpcs(ctx: ActorFrameCtx): void {
    for (const npc of this.npcs) {
      const restDir = NPC_DIRECTION_BY_ROLE[npc.npc.role] ?? 'south'
      const resolved = resolveNpcDialogPose(
        npc.npcId === this.activeDialogNpcId, ctx.heroMoving, this.heroCoord, npc.npc.position,
        npc.npc.interactRadiusPx, ctx.heroPos, npc.binding.group.position, restDir,
      )
      if (resolved.clearDialog) this.activeDialogNpcId = null
      npc.facing = resolved.dir
      stepActorSpriteSheet(this.assetCache, npc.binding, resolved.action, resolved.dir, ctx.elapsedSec + npc.phaseOffsetSec, () => this.disposed)
      stepBindingCelVisuals(npc.binding, resolved.action, resolved.dir, ctx.dtSec, ctx.heroPos, ctx.dayNight, {
        isHero: false, occluded: false, hitFlashMs: 0, alive: true, yawAngle: ctx.yawAngle,
      })
      npc.activeAction = npc.binding.celActor?.getActiveAction() ?? resolved.action
      npc.binding.spriteMesh.rotation.set(0, ctx.yawAngle, 0)
      npc.binding.labelMesh.rotation.set(0, ctx.yawAngle, 0)
    }
  }

  private rebuildInteractiveMeshes(): void {
    this.interactiveMeshes.length = 0
    for (const entry of this.enemies.values()) this.interactiveMeshes.push(entry.binding.hitMesh)
    for (const npc of this.npcs) this.interactiveMeshes.push(npc.binding.hitMesh)
  }

  public notifyHeroParryEvent(mode: 'parry' | 'execute'): void {
    if (this.disposed) return
    if (mode === 'execute') { this.heroParryAnim.mode = 'execute'; this.heroParryAnim.remainingSec = 0.88; return }
    if (this.heroParryAnim.mode === 'execute' && this.heroParryAnim.remainingSec > 0.05) return
    this.heroParryAnim.mode = 'parry'; this.heroParryAnim.remainingSec = 0.52
  }

  public setHeroVisualVanished(vanished: boolean): void {
    this.heroVisualVanished = vanished; const vis = !vanished
    this.hero.celActor?.setVisibilityOverride(vis); this.hero.shadowMesh.visible = vis; this.hero.labelMesh.visible = vis
    if (vanished) { this.hero.spriteMesh.visible = false; this.hero.silhouetteMesh.visible = false; this.heroRestRing.visible = false; this.floatingSwordHalo.root.visible = false }
  }
  public getHeroVisualYawRad(): number { return this.hero.celActor?.getSnappedYawRad() ?? 0 }
  public getFloatingSwordHalo(): Ws3dFloatingSwordHalo { return this.floatingSwordHalo }
  public setSpiritSwordTemplateListener(fn: ((wp: THREE.Object3D) => void) | null): void {
    this.spiritSwordListener = fn
    if (fn && this.spiritSwordTemplate && !this.disposed) fn(this.spiritSwordTemplate)
  }
  public notifySpiritSwordTemplateLoaded(wp: THREE.Object3D): void {
    if (this.disposed) return
    const detached = SkeletonUtils.clone(wp)
    this.spiritSwordTemplate = detached
    this.floatingSwordHalo.attachModularSwordTemplate(detached)
    this.spiritSwordListener?.(detached)
  }
  public spawnHeroAfterimageClone(clipName: string, tintHex: number): Ws3dAfterimageActorHandle | null {
    return this.celCache.createTranslucentAfterimageClone(this.hero.celPackId ?? DEFAULT_HERO_PACK, this.hero.desiredModularWeaponId ?? null, clipName, tintHex)
  }
  public sampleHeroHandWorldPositions(outLeft: THREE.Vector3, outRight: THREE.Vector3): boolean {
    if (this.disposed || !this.hero.celActor?.sampleHandLocalOffsets(outLeft, outRight)) return false
    outLeft.add(this.hero.group.position); outRight.add(this.hero.group.position); return true
  }
  public sampleHeroSwordTipWorldPosition(outTip: THREE.Vector3): boolean {
    const cel = this.hero.celActor
    if (this.disposed || !cel || (cel.getActiveModularWeaponId() !== HERO_SWORD_WEAPON_ID && !cel.isWeaponPropVisible())) return false
    if (!cel.sampleSwordTipLocalOffset(outTip)) return false
    outTip.add(this.hero.group.position); return true
  }
  public getInteractiveMeshes(): readonly THREE.Mesh[] { return this.interactiveMeshes }
  public getLoadedCelPackIds(): readonly string[] { return this.celCache.getCachedPackIds() }
  public getEnemyNodesDiagnostic(): Map<string, { readonly container: { readonly x: number; readonly y: number } }> { return this.enemies }
  public getNpcNodesDiagnostic(): readonly Ws3dNpcNodeDiagnostic[] {
    return this.npcs.map((n) => ({
      npcId: n.npcId, packId: n.packId, phaseOffsetSec: n.phaseOffsetSec, container: n.container,
      activeAction: n.activeAction, facing: n.facing, isCelActive: Boolean(n.binding.celActor),
    }))
  }
  public getPlayerRendererDiagnostic(): Ws3dPlayerRendererDiagnostic {
    return {
      container: this.heroCoord, bodySprite: this.heroBodySpriteRef, loadedPack: this.heroLoadedPackRef, silhouetteSprite: this.hero.silhouetteMesh,
      is3dCelActive: () => this.hero.celActor?.is3dCelActive() ?? false, getHeroMixerStepCount: () => this.hero.celActor?.getMixerStepCount() ?? 0,
      getHeroGroundY: () => this.heroWorldPos.y, getHeroActiveAction: () => this.hero.celActor?.getActiveAction() ?? this.hero.lastAction,
      isHeroWeaponVisible: () => Boolean(
        this.hero.celActor
          ? this.hero.celActor.isWeaponPropVisible() || this.hero.celActor.getActiveModularWeaponId() !== null
          : this.hero.desiredWeaponVisible || this.hero.desiredModularWeaponId,
      ),
    }
  }
  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.spiritSwordListener = null; this.spiritSwordTemplate = null
    disposeActorBinding(this.hero); this.heroRestMat.dispose(); this.spiritOrb.dispose(); this.floatingSwordHalo.dispose()
    for (const entry of this.enemies.values()) this.disposeEnemyEntry(entry)
    this.enemies.clear(); for (const npc of this.npcs) disposeActorBinding(npc.binding)
    this.npcs.length = 0; this.interactiveMeshes.length = 0; disposeActorSharedAssets(this.sharedAssets); this.celCache.dispose()
    this.heroRestGeo.dispose(); this.shadowTex.dispose(); this.root.parent?.remove(this.root)
  }
}
