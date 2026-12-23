// Enemy actor synchronization helper extracted from ws3dActorLayer to enforce <700 LOC
// and coordinate boss scale presence, attack_2/attack_3 playback, and missing-'die' dissolve fallback.

import * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { paintEnemyHud, resolveLocalizedEnemyLabel } from './ws3dActorCanvas'
import {
  applyFallbackSpriteVisuals, createActorBinding, createTargetRingMesh, disposeActorBinding,
  normalizePoseKey, stepActorSpriteSheet, type ActorSharedAssets, type ActorVisualBinding,
} from './ws3dActorUi'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dAssetCache } from './ws3dAssets'
import {
  isBossMissingDieClip, resolveBossVisualScale, type Ws3dBossDissolveTracker,
} from './ws3dBossVisualsHelper'
import type { HeroDissolveFrameState } from './ws3dPlayerDissolve'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import type { Ws3dRig2dPool } from './ws3dRig2dRenderer'
import type { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import { disposeThaiHuyenPhantomAura, syncThaiHuyenPhantomAura } from './ws3dThaiHuyenPhantomVisual'

export interface EnemyActorEntry {
  readonly id: string
  readonly container: { x: number; y: number }
  readonly binding: ActorVisualBinding
  readonly targetRing: THREE.Mesh
}

export interface PooledEnemySlot {
  readonly binding: ActorVisualBinding
  readonly targetRing: THREE.Mesh
}

const MAX_ENEMY_BINDING_POOL = 12

function disposeTargetRing(ring: THREE.Mesh): void {
  ring.geometry.dispose()
  if (Array.isArray(ring.material)) {
    for (const m of ring.material) m.dispose()
  } else {
    ring.material.dispose()
  }
}

export function disposeEnemyActorEntry(entry: Pick<EnemyActorEntry, 'binding' | 'targetRing'>): void {
  disposeThaiHuyenPhantomAura(entry.binding)
  disposeTargetRing(entry.targetRing)
  disposeActorBinding(entry.binding)
}

export function drainEnemyBindingPool(pool: PooledEnemySlot[]): void {
  while (pool.length > 0) {
    const slot = pool.pop()!
    disposeEnemyActorEntry(slot)
  }
}

function resetPooledEnemySlot(slot: PooledEnemySlot): void {
  const { binding, targetRing } = slot
  disposeThaiHuyenPhantomAura(binding)
  binding.lastEnemyHurtSeq = undefined
  targetRing.visible = false
  targetRing.scale.set(1, 1, 1)
  binding.group.visible = false
  binding.group.matrixWorldAutoUpdate = false
  binding.spriteMesh.visible = false
  binding.silhouetteMesh.visible = false
  binding.labelMesh.visible = false
  binding.hitMesh.userData = {}
  binding.requestedPackId = ''
  binding.loadedPackId = null
  binding.manifest = null
  binding.lastLabelSig = ''
  binding.lastSheetKey = '__DEFAULT'
  binding.lastAction = 'idle'
  binding.lastFrame = -1
  binding.spriteMat = binding.opaqueSpriteMat
  binding.spriteMesh.material = binding.opaqueSpriteMat
  binding.clonedTex?.dispose()
  binding.clonedTex = null
  swapWs3dMaterialMap(binding.opaqueSpriteMat, null)
  swapWs3dMaterialMap(binding.fadeSpriteMat, null)
  swapWs3dMaterialMap(binding.silhouetteMat, null)
}

export interface StepEnemyRigOptions {
  readonly alive?: boolean
  readonly hitFlashRemainingMs?: number
  readonly activeAnimClip?: string
  readonly activeAnimSeq?: number
  readonly animTimeScale?: number
  readonly hurtAnimSeq?: number
  readonly isBoss?: boolean
  readonly visualScale?: number
  readonly dissolve?: HeroDissolveFrameState | null
  readonly opacity?: number
}

export interface SyncEnemiesContext {
  readonly root: THREE.Group
  readonly sharedAssets: ActorSharedAssets
  readonly assetCache: Ws3dAssetCache
  readonly rig2dStore: Ws3dRig2dAssetStore
  readonly rig2dPool: Ws3dRig2dPool
  readonly sheetRenderer: Ws3dRig2dSheetRenderer
  readonly bossDissolve: Ws3dBossDissolveTracker
  readonly enemies: Map<string, EnemyActorEntry>
  readonly coordMapper: Ws3dCoordMapper
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly elapsedSec: number
  readonly dtSec: number
  readonly isDisposed: () => boolean
  readonly translate?: (k: string, p?: Record<string, unknown>) => string
  readonly preloadActorFallback: (binding: ActorVisualBinding, packId: string) => Promise<void>
  readonly stepEnemyRig: (
    id: string, packId: string, binding: ActorVisualBinding, pose: string,
    facing: CompassDirection, aimAngleRad: number | null, opts: StepEnemyRigOptions,
  ) => boolean
  readonly evictPackIfUnused: (packId: string) => void
  readonly rebuildInteractiveMeshes: () => void
  readonly reflectionExcluder?: ((obj: THREE.Object3D) => void) | null
  readonly enemyBindingPool?: PooledEnemySlot[]
  readonly onBossDissolveStarted?: (wx: number, groundY: number, wz: number) => void
}

const DEFAULT_ENEMY_PACK = 'mob_son_tac_bc003'
const BASE_ENEMY_LABEL_Y = 2.75

function resolveEnemyStepAnimClip(e: WorldActorVisualState, poseKey: string): string | undefined {
  return poseKey === 'die' ? undefined : (e.activeAnimClip ?? (poseKey === 'hurt' ? (e.activeHurtClip ?? 'hurt') : undefined))
}

function applyBossBindingScaleGeometry(
  entry: EnemyActorEntry,
  visualScale: number,
  loadedHeightM: number | null,
): void {
  const effectiveHeight = (loadedHeightM ?? 1.6) * visualScale
  entry.binding.labelMesh.position.y = Math.max(BASE_ENEMY_LABEL_Y, effectiveHeight + 0.92)
  entry.binding.shadowMesh.scale.set(visualScale, 1, visualScale)
  entry.targetRing.scale.set(visualScale, 1, visualScale)
}

function stepSingleEnemyEntry(enemy: WorldActorVisualState, entry: EnemyActorEntry, ctx: SyncEnemiesContext): void {
  const packId = enemy.spritePackId.trim() || DEFAULT_ENEMY_PACK
  if (entry.binding.requestedPackId !== packId) void ctx.preloadActorFallback(entry.binding, packId)
  entry.container.x = enemy.x
  entry.container.y = enemy.y
  const pos = ctx.coordMapper.coreToWorldXZ(enemy.x, enemy.y)
  const groundY = ctx.groundHeightFn(pos.wx, pos.wz)
  entry.binding.group.position.set(pos.wx, groundY, pos.wz)

  const sheet = ctx.rig2dStore.getSheetSync(packId)
  const loadedHeightM = sheet?.def.heightM ?? null
  const hasBakedDie = sheet ? sheet.clips.has('die') : null
  const visualScale = resolveBossVisualScale(packId, enemy.tier, loadedHeightM)
  const missingDie = isBossMissingDieClip(packId, enemy.tier, hasBakedDie)
  applyBossBindingScaleGeometry(entry, visualScale, loadedHeightM)

  ctx.bossDissolve.trackAliveEnemy(enemy, packId, visualScale, missingDie)
  const inListDissolve = ctx.bossDissolve.stepInListDeadBoss(enemy, packId, visualScale, missingDie, ctx.dtSec)
  if (inListDissolve?.justStarted) ctx.onBossDissolveStarted?.(pos.wx, groundY, pos.wz)

  const rawPoseKey = normalizePoseKey(enemy.pose, enemy.isResting)
  const poseKey = inListDissolve ? 'idle' : rawPoseKey
  const hitFlash = inListDissolve ? inListDissolve.evalResult.hitFlashRemainingMs : enemy.hitFlashRemainingMs
  const isThaiHuyenPhantom = syncThaiHuyenPhantomAura(entry.binding, enemy.templateId, enemy.alive && !inListDissolve, ctx.elapsedSec)
  const ok = ctx.stepEnemyRig(
    `enemy_${enemy.id}`, packId, entry.binding, poseKey, enemy.facing,
    typeof enemy.aimAngleRad === 'number' ? enemy.aimAngleRad : null,
    {
      alive: inListDissolve ? true : enemy.alive,
      hitFlashRemainingMs: hitFlash,
      activeAnimClip: inListDissolve ? undefined : resolveEnemyStepAnimClip(enemy, poseKey),
      activeAnimSeq: enemy.activeAnimSeq,
      animTimeScale: inListDissolve ? undefined : enemy.animTimeScale,
      hurtAnimSeq: enemy.hurtAnimSeq,
      isBoss: enemy.tier === 'boss',
      visualScale,
      dissolve: inListDissolve ? inListDissolve.evalResult.dissolve : null,
      opacity: inListDissolve ? inListDissolve.evalResult.opacity : (isThaiHuyenPhantom ? 0.88 : undefined),
    },
  )
  if (!ok) {
    const visible = !inListDissolve?.evalResult.dissolve.hidden
    stepActorSpriteSheet(ctx.assetCache, entry.binding, poseKey, enemy.facing, ctx.elapsedSec, ctx.isDisposed, () => {
      applyFallbackSpriteVisuals(entry.binding, visible, false, hitFlash, inListDissolve ? true : enemy.alive)
    })
    applyFallbackSpriteVisuals(entry.binding, visible, false, hitFlash, inListDissolve ? true : enemy.alive)
    if (inListDissolve) entry.binding.spriteMat.opacity = inListDissolve.evalResult.opacity
  }

  entry.targetRing.visible = enemy.isSelectedTarget && enemy.alive && !inListDissolve
  entry.binding.labelMesh.visible = !inListDissolve
  const localizedName = resolveLocalizedEnemyLabel(enemy, ctx.translate)
  const breakFlashBucket = enemy.isBroken ? Math.floor(ctx.elapsedSec * 5) % 2 : 0
  const sig = `${localizedName}|${Math.round(enemy.hp)}/${Math.round(enemy.maxHp)}|${Math.round(enemy.ward)}|${Math.round(enemy.breakGauge ?? 0)}|${enemy.isBroken ?? false}:${breakFlashBucket}|${enemy.isSelectedTarget}`
  if (sig !== entry.binding.lastLabelSig) {
    entry.binding.lastLabelSig = sig
    paintEnemyHud(entry.binding.labelCanvas, entry.binding.labelTex, enemy, ctx.elapsedSec, localizedName)
  }
}

function stepRemovedEnemyDissolveOrDispose(
  id: string,
  entry: EnemyActorEntry,
  ctx: SyncEnemiesContext,
  removedPacks: Set<string>,
): boolean {
  const dissolveRec = ctx.bossDissolve.tryBeginVanishedBossDissolve(id)
  if (dissolveRec) {
    if (!dissolveRec.vfxNotified) {
      dissolveRec.vfxNotified = true
      const p = entry.binding.group.position
      ctx.onBossDissolveStarted?.(p.x, p.y, p.z)
    }
    const ev = ctx.bossDissolve.advanceVanishedRecord(dissolveRec, ctx.dtSec)
    if (!ev.finished) {
      entry.targetRing.visible = false
      entry.binding.labelMesh.visible = false
      const ok = ctx.stepEnemyRig(
        `enemy_${id}`, dissolveRec.packId, entry.binding, 'idle', dissolveRec.facing, dissolveRec.aimAngleRad,
        {
          alive: true, hitFlashRemainingMs: ev.hitFlashRemainingMs, isBoss: true,
          visualScale: dissolveRec.visualScale, dissolve: ev.dissolve, opacity: ev.opacity,
        },
      )
      if (!ok) {
        applyFallbackSpriteVisuals(entry.binding, !ev.dissolve.hidden, false, ev.hitFlashRemainingMs, true)
        entry.binding.spriteMat.opacity = ev.opacity
      }
      return false
    }
  }
  ctx.bossDissolve.remove(id)
  ctx.rig2dPool.disposeSlot(`enemy_${id}`)
  ctx.sheetRenderer.disposeSlot(`enemy_${id}`)
  if (entry.binding.loadedPackId) removedPacks.add(entry.binding.loadedPackId)
  if (entry.binding.requestedPackId) removedPacks.add(entry.binding.requestedPackId)
  disposeThaiHuyenPhantomAura(entry.binding)
  if (ctx.enemyBindingPool && ctx.enemyBindingPool.length < MAX_ENEMY_BINDING_POOL) {
    resetPooledEnemySlot({ binding: entry.binding, targetRing: entry.targetRing })
    ctx.enemyBindingPool.push({ binding: entry.binding, targetRing: entry.targetRing })
  } else {
    disposeActorBinding(entry.binding)
    disposeTargetRing(entry.targetRing)
  }
  ctx.enemies.delete(id)
  return true
}

function acquireEnemySlot(
  enemyId: string,
  ctx: SyncEnemiesContext,
): PooledEnemySlot {
  const pooled = ctx.enemyBindingPool?.pop()
  if (pooled) {
    pooled.binding.group.name = `Actor_enemy_${enemyId}`
    pooled.binding.hitMesh.userData = { interactiveKind: 'enemy', targetId: enemyId }
    pooled.binding.labelMesh.position.y = pooled.binding.baseLabelY
    pooled.binding.shadowMesh.scale.set(1, 1, 1)
    pooled.targetRing.scale.set(1, 1, 1)
    pooled.binding.group.visible = true
    pooled.binding.group.matrixWorldAutoUpdate = true
    return pooled
  }
  const binding = createActorBinding(`enemy_${enemyId}`, ctx.sharedAssets, { kind: 'enemy', id: enemyId }, BASE_ENEMY_LABEL_Y)
  const targetRing = createTargetRingMesh()
  targetRing.userData.ws3dHideInReflection = true
  binding.group.add(targetRing)
  ctx.root.add(binding.group)
  ctx.reflectionExcluder?.(binding.shadowMesh)
  ctx.reflectionExcluder?.(binding.labelMesh)
  ctx.reflectionExcluder?.(targetRing)
  return { binding, targetRing }
}

export function syncEnemyActorEntries(
  list: readonly WorldActorVisualState[],
  ctx: SyncEnemiesContext,
): void {
  const activeIds = new Set<string>()
  let mapChanged = false
  for (const enemy of list) {
    activeIds.add(enemy.id)
    let entry = ctx.enemies.get(enemy.id)
    if (!entry) {
      const { binding, targetRing } = acquireEnemySlot(enemy.id, ctx)
      void ctx.preloadActorFallback(binding, enemy.spritePackId.trim() || DEFAULT_ENEMY_PACK)
      entry = { id: enemy.id, container: { x: enemy.x, y: enemy.y }, binding, targetRing }
      ctx.enemies.set(enemy.id, entry)
      mapChanged = true
    }
    stepSingleEnemyEntry(enemy, entry, ctx)
  }

  const removedPacks = new Set<string>()
  for (const [id, entry] of ctx.enemies.entries()) {
    if (activeIds.has(id)) continue
    if (stepRemovedEnemyDissolveOrDispose(id, entry, ctx, removedPacks)) mapChanged = true
  }
  for (const p of removedPacks) ctx.evictPackIfUnused(p)
  if (mapChanged) ctx.rebuildInteractiveMeshes()
}
