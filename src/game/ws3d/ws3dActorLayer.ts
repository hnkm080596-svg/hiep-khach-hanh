// Clean WS 3D cel-anime actor layer: unthrottled 60FPS hero/combat skeletal playback + headless fallback.

import * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { WorldNpcPlacementDef } from '@/core/world/WorldMapContract'
import {
  createContactShadowTexture,
  createSpiritOrbMesh,
  paintEnemyHud,
  paintNpcPlate,
  paintPlayerLabel,
  stepSpiritOrb,
} from './ws3dActorCanvas'
import {
  createActorBinding, createActorSharedAssets, createHeroRestRingMesh, createTargetRingMesh,
  disposeActorBinding, disposeActorSharedAssets, loadCelActorForBinding, normalizePoseKey,
  resolveNpcDialogPose, stepActorSpriteSheet, stepBindingCelVisuals,
  type ActorSharedAssets, type ActorVisualBinding, type Ws3dNpcNodeDiagnostic, type Ws3dPlayerRendererDiagnostic,
} from './ws3dActorUi'
import type { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dCelActorCache } from './ws3dCelActorRenderer'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { computeDeterministicPhaseOffsetSec, resolveNpcActorPackId } from './ws3dNpcVisualCatalog'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

interface EnemyActorEntry { readonly id: string; readonly container: { x: number; y: number }; readonly binding: ActorVisualBinding; readonly targetRing: THREE.Mesh }
interface NpcActorEntry { readonly npcId: string; readonly packId: string; readonly phaseOffsetSec: number; readonly container: { x: number; y: number }; readonly npc: WorldNpcPlacementDef; readonly binding: ActorVisualBinding; activeAction: string; facing: CompassDirection }
interface ActorFrameCtx { readonly elapsedSec: number; readonly dtSec: number; readonly yawAngle: number; readonly heroPos: THREE.Vector3; readonly heroMoving: boolean; readonly dayNight?: Ws3dDayNightState }

const DEFAULT_HERO_PACK = 'vo_mon_nam_ba026'
const NPC_DIRECTION_BY_ROLE: Readonly<Partial<Record<WorldNpcPlacementDef['role'], CompassDirection>>> = {
  merchant: 'south', breakthrough_gate: 'south', sect_envoy: 'south-west', sect_elder: 'south', beggar_intel: 'south-east', profession_master: 'south',
}

export class Ws3dActorLayer {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache
  private readonly celCache = new Ws3dCelActorCache()
  private readonly translate?: (key: string) => string
  private readonly shadowTex: THREE.Texture
  private readonly sharedAssets: ActorSharedAssets
  private readonly heroCoord = { x: 0, y: 0 }
  private readonly heroWorldPos = new THREE.Vector3()
  private readonly heroBodySpriteRef = { texture: { key: '__DEFAULT' } }
  private readonly heroLoadedPackRef: { packId: string } = { packId: DEFAULT_HERO_PACK }
  private readonly hero: ActorVisualBinding
  private readonly heroRestRing: THREE.Mesh
  private readonly heroRestGeo: THREE.RingGeometry
  private readonly heroRestMat: THREE.MeshBasicMaterial
  private readonly spiritOrb = createSpiritOrbMesh()
  private readonly enemies = new Map<string, EnemyActorEntry>()
  private readonly npcs: NpcActorEntry[] = []
  private readonly interactiveMeshes: THREE.Mesh[] = []
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private activeDialogNpcId: string | null = null
  private disposed = false

  constructor(assetCache: Ws3dAssetCache, translate?: (key: string) => string) {
    this.root.name = 'WS3D_ActorLayer'
    this.assetCache = assetCache
    this.translate = translate
    this.shadowTex = createContactShadowTexture()
    this.sharedAssets = createActorSharedAssets(this.shadowTex)
    this.hero = createActorBinding('hero', this.sharedAssets, null, 2.55)
    const rest = createHeroRestRingMesh()
    this.heroRestRing = rest.mesh
    this.heroRestGeo = rest.geometry
    this.heroRestMat = rest.material
    this.hero.group.add(this.heroRestRing, this.spiritOrb.group)
    this.root.add(this.hero.group)

    void this.loadActorPack(this.hero, DEFAULT_HERO_PACK, () => {
      this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? DEFAULT_HERO_PACK
      this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey || '__DEFAULT'
    })
    void this.assetCache.loadSpritePackManifest('vo_mon_nu_dd001')
  }

  private async loadActorPack(binding: ActorVisualBinding, packId: string, onLoaded?: () => void): Promise<void> {
    const prevPackId = binding.loadedPackId
    binding.requestedPackId = packId
    void loadCelActorForBinding(this.celCache, binding, packId, () => this.disposed)
    const manifest = await this.assetCache.loadSpritePackManifest(packId)
    if (this.disposed || binding.requestedPackId !== packId || !manifest) return
    binding.manifest = manifest
    binding.loadedPackId = manifest.packId
    binding.lastSheetKey = '__DIRTY'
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
    for (const npc of this.npcs) {
      const p = npc.binding.group.position
      p.y = fn(p.x, p.z)
    }
  }

  private async loadNpcActorPack(binding: ActorVisualBinding, npcPackId: string, phaseOffsetSec: number): Promise<void> {
    binding.requestedPackId = npcPackId
    const loadedCel = await loadCelActorForBinding(this.celCache, binding, npcPackId, () => this.disposed, phaseOffsetSec)
    if (this.disposed || binding.requestedPackId !== npcPackId) return
    if (loadedCel) {
      binding.loadedPackId = npcPackId
      return
    }
    const manifest = await this.assetCache.loadSpritePackManifest(DEFAULT_HERO_PACK)
    if (this.disposed || binding.requestedPackId !== npcPackId || !manifest) return
    binding.manifest = manifest
    binding.loadedPackId = manifest.packId
    binding.lastSheetKey = '__DIRTY'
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

  public setActiveDialogNpcId(npcId: string | null): void {
    this.activeDialogNpcId = npcId
  }

  public setNpcPlacements(placements: readonly WorldNpcPlacementDef[]): void {
    for (const npc of this.npcs) disposeActorBinding(npc.binding)
    this.npcs.length = 0
    this.activeDialogNpcId = null

    const nextPacks = placements.map((p) => resolveNpcActorPackId(p.npcId, p.role))
    this.celCache.releaseUnusedTemplates(this.collectActiveKeepPacks(nextPacks))

    for (let i = 0; i < placements.length; i += 1) {
      const placement = placements[i]!
      const packId = nextPacks[i]!
      const phaseOffsetSec = computeDeterministicPhaseOffsetSec(placement.npcId)
      const restDir = NPC_DIRECTION_BY_ROLE[placement.role] ?? 'south'
      const binding = createActorBinding(`npc_${placement.npcId}`, this.sharedAssets, { kind: 'npc', id: placement.npcId }, 2.55)
      const pos = this.coordMapper.coreToWorldXZ(placement.position.x, placement.position.y)
      binding.group.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz), pos.wz)
      const label = this.translate ? this.translate(placement.nameKey) : placement.nameKey
      paintNpcPlate(binding.labelCanvas, binding.labelTex, label, placement.role)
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
    player: WorldActorVisualState,
    enemies: readonly WorldActorVisualState[],
    elapsedSec: number,
    yawAngle: number,
    playerOccluded: boolean,
    dtSec = 0.016,
    dayNight?: Ws3dDayNightState,
  ): void {
    if (this.disposed) return
    const pWorld = this.coordMapper.coreToWorldXZ(player.x, player.y)
    this.heroWorldPos.set(pWorld.wx, this.groundHeightFn(pWorld.wx, pWorld.wz), pWorld.wz)
    const ctx: ActorFrameCtx = {
      elapsedSec, dtSec, yawAngle, heroPos: this.heroWorldPos, heroMoving: player.isMoving, dayNight,
    }
    this.syncHero(player, playerOccluded, ctx)
    this.syncEnemies(enemies, ctx)
    this.syncNpcs(ctx)
  }

  private syncHero(player: WorldActorVisualState, occluded: boolean, ctx: ActorFrameCtx): void {
    this.heroCoord.x = player.x
    this.heroCoord.y = player.y
    this.hero.group.position.copy(ctx.heroPos)

    const packId = player.spritePackId.trim() || DEFAULT_HERO_PACK
    if (packId !== this.hero.requestedPackId) {
      void this.loadActorPack(this.hero, packId, () => {
        this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? packId
        this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey
      })
    }

    const poseKey = normalizePoseKey(player.pose, player.isResting)
    stepActorSpriteSheet(
      this.assetCache,
      this.hero,
      poseKey,
      player.facing,
      ctx.elapsedSec,
      () => this.disposed,
      () => {
        this.heroLoadedPackRef.packId = this.hero.loadedPackId ?? packId
        this.heroBodySpriteRef.texture.key = this.hero.lastSheetKey
      },
    )
    const hasCel = stepBindingCelVisuals(this.hero, poseKey, player.facing, ctx.dtSec, ctx.heroPos, ctx.dayNight, {
      isHero: true, occluded, hitFlashMs: player.hitFlashRemainingMs, alive: player.alive, yawAngle: ctx.yawAngle,
    })

    this.hero.spriteMesh.rotation.set(0, ctx.yawAngle, 0)
    this.hero.labelMesh.rotation.set(0, ctx.yawAngle, 0)
    this.hero.silhouetteMesh.rotation.set(0, ctx.yawAngle, 0)
    const activeTex = this.hero.spriteMat.map
    if (this.hero.silhouetteMat.map !== activeTex) {
      this.hero.silhouetteMat.map = activeTex
      this.hero.silhouetteMat.needsUpdate = true
    }
    this.hero.silhouetteMat.opacity = !hasCel && activeTex ? 0.45 : 0
    this.hero.silhouetteMesh.visible = occluded

    const resting = player.isResting || player.pose === 'rest'
    this.heroRestRing.visible = resting
    if (resting) {
      const s = 0.9 + 0.1 * Math.sin(ctx.elapsedSec * 4.2)
      this.heroRestRing.scale.set(s, s, s)
    }
    stepSpiritOrb(this.spiritOrb, player, ctx.elapsedSec, ctx.yawAngle)

    const labelSig = `${player.displayName}:${player.element ?? 'physical'}`
    if (labelSig !== this.hero.lastLabelSig) {
      this.hero.lastLabelSig = labelSig
      paintPlayerLabel(this.hero.labelCanvas, this.hero.labelTex, player)
    }
  }

  private syncEnemies(enemies: readonly WorldActorVisualState[], ctx: ActorFrameCtx): void {
    const activeIds = new Set<string>()
    let mapChanged = false
    for (const enemy of enemies) {
      activeIds.add(enemy.id)
      let entry = this.enemies.get(enemy.id)
      if (!entry) {
        entry = this.createEnemyEntry(enemy)
        this.enemies.set(enemy.id, entry)
        mapChanged = true
      }
      entry.container.x = enemy.x
      entry.container.y = enemy.y
      const shake = enemy.pose === 'hurt' ? Math.sin(ctx.elapsedSec * 48) * 0.08 : 0
      const pos = this.coordMapper.coreToWorldXZ(enemy.x, enemy.y)
      entry.binding.group.position.set(pos.wx + shake, this.groundHeightFn(pos.wx, pos.wz), pos.wz)

      const packId = enemy.spritePackId.trim() || 'mob_son_tac_bc003'
      if (packId !== entry.binding.requestedPackId) void this.loadActorPack(entry.binding, packId)
      const poseKey = normalizePoseKey(enemy.pose)
      stepActorSpriteSheet(this.assetCache, entry.binding, poseKey, enemy.facing, ctx.elapsedSec, () => this.disposed)
      stepBindingCelVisuals(entry.binding, poseKey, enemy.facing, ctx.dtSec, ctx.heroPos, ctx.dayNight, {
        isHero: false, occluded: false, hitFlashMs: enemy.hitFlashRemainingMs, alive: enemy.alive, yawAngle: ctx.yawAngle,
      })
      entry.binding.spriteMesh.rotation.set(0, ctx.yawAngle, 0)
      entry.binding.labelMesh.rotation.set(0, ctx.yawAngle, 0)

      entry.targetRing.visible = enemy.isSelectedTarget
      if (enemy.isSelectedTarget) {
        const pulse = 0.94 + 0.06 * Math.sin(ctx.elapsedSec * 6)
        entry.targetRing.scale.set(pulse, pulse, pulse)
      }

      const seals = enemy.activeSeals.map((s) => `${s.element}:${s.stacks}`).join(',')
      const sig = `${Math.round(enemy.hp)}/${Math.round(enemy.maxHp)}/${Math.round(enemy.ward)}/${enemy.isSelectedTarget ? 1 : 0}/${enemy.tier}/${seals}`
      if (sig !== entry.binding.lastLabelSig) {
        entry.binding.lastLabelSig = sig
        paintEnemyHud(entry.binding.labelCanvas, entry.binding.labelTex, enemy)
      }
    }

    for (const [id, entry] of this.enemies.entries()) {
      if (activeIds.has(id)) continue
      disposeActorBinding(entry.binding)
      entry.targetRing.geometry.dispose()
      ;(entry.targetRing.material as THREE.Material).dispose()
      this.enemies.delete(id)
      mapChanged = true
    }
    if (mapChanged) this.rebuildInteractiveMeshes()
  }

  private createEnemyEntry(enemy: WorldActorVisualState): EnemyActorEntry {
    const binding = createActorBinding(`enemy_${enemy.id}`, this.sharedAssets, { kind: 'enemy', id: enemy.id }, 2.75)
    const targetRing = createTargetRingMesh()
    binding.group.add(targetRing)
    this.root.add(binding.group)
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

  public bakeDirtyActors(renderer: THREE.WebGLRenderer | null, dayNight?: Ws3dDayNightState): number {
    return this.disposed ? 0 : this.celCache.bakeDirtyActors(renderer, dayNight)
  }

  public getInteractiveMeshes(): readonly THREE.Mesh[] { return this.interactiveMeshes }

  public getPlayerRendererDiagnostic(): Ws3dPlayerRendererDiagnostic {
    return {
      container: this.heroCoord, bodySprite: this.heroBodySpriteRef, loadedPack: this.heroLoadedPackRef,
      silhouetteSprite: this.hero.silhouetteMesh,
      is3dCelActive: () => Boolean(this.hero.celActor),
      is2dCardActive: () => this.hero.celActor?.is2dCardActive() ?? false,
      getHeroMixerStepCount: () => this.hero.celActor?.getMixerStepCount() ?? 0,
      getHeroBakeCount: () => this.hero.celActor?.getBakeCount() ?? 0,
      getHeroGroundY: () => this.heroWorldPos.y,
    }
  }

  public getLoadedCelPackIds(): readonly string[] { return this.celCache.getCachedPackIds() }
  public getEnemyNodesDiagnostic(): Map<string, { readonly container: { readonly x: number; readonly y: number } }> { return this.enemies }
  public getNpcNodesDiagnostic(): readonly Ws3dNpcNodeDiagnostic[] {
    return this.npcs.map((n) => ({
      npcId: n.npcId, packId: n.packId, phaseOffsetSec: n.phaseOffsetSec, container: n.container,
      activeAction: n.activeAction, facing: n.facing, isCelActive: Boolean(n.binding.celActor),
    }))
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    disposeActorBinding(this.hero)
    this.heroRestMat.dispose()
    this.spiritOrb.dispose()
    for (const entry of this.enemies.values()) {
      disposeActorBinding(entry.binding)
      entry.targetRing.geometry.dispose()
      ;(entry.targetRing.material as THREE.Material).dispose()
    }
    this.enemies.clear()
    for (const npc of this.npcs) disposeActorBinding(npc.binding)
    this.npcs.length = 0
    this.interactiveMeshes.length = 0
    disposeActorSharedAssets(this.sharedAssets)
    this.celCache.dispose()
    this.heroRestGeo.dispose()
    this.shadowTex.dispose()
    this.root.parent?.remove(this.root)
  }
}
