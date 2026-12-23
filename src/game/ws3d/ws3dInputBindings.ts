// Pure keyboard-scheme keymaps, Last-Key-Wins SOCD direction, context pointer routing, and ground ray helpers.

import * as THREE from 'three'
import type { ControlSchemeId, SkillSlotId } from '@/core/contracts/combat'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef, WorldZoneGroundManifestDef, ZonePortalDef } from '@/core/world/WorldMapContract'
import { isZoneUnlockedByStoryFlags } from '@/core/world/WorldTravelSystem'
import { getResolvedWorldZone, getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import type { Ws3dHeightfield } from './ws3dHeightfield'

const KEYBOARD_ONLY_AUTO_TARGET_RADIUS_PX = 380
export const DEFAULT_AUTO_ENGAGE_RANGE_PX = 128
export const COMBAT_CONTEXT_PROXIMITY_PX = 260

export type EnemyClickEngagement =
  | { readonly mode: 'cast_now' }
  | { readonly mode: 'approach'; readonly target: SimpleEnemyPoint; readonly stopRadiusPx: number }

export interface SimpleEnemyPoint {
  readonly id: string
  readonly x: number
  readonly y: number
}

export type PointerActionDecision =
  | { readonly action: 'ignore' }
  | { readonly action: 'interact'; readonly interactiveKind: string; readonly targetId: string }
  | { readonly action: 'engage_enemy'; readonly targetId: string }
  | { readonly action: 'move_to_ground' }
  | { readonly action: 'cast_auto' }

export interface PointerActionContext {
  readonly button: number
  readonly scheme: ControlSchemeId
  readonly inCombat: boolean
  readonly interactiveKind?: string
  readonly targetId?: string
}

const SKILL_BY_CODE_MOUSE_KEYBOARD: Readonly<Record<string, SkillSlotId>> = {
  Space: 'agile',
  Digit2: 'agile',
  Digit3: 'agile',
}

const SKILL_BY_CODE_KEYBOARD_ONLY: Readonly<Record<string, SkillSlotId>> = {
  KeyU: 'auto',
  Space: 'agile',
  KeyO: 'agile',
  Digit2: 'agile',
  Digit3: 'agile',
}

const HORIZONTAL_AXIS_BY_CODE: Readonly<Record<string, -1 | 1>> = {
  KeyA: -1,
  ArrowLeft: -1,
  KeyD: 1,
  ArrowRight: 1,
}

const VERTICAL_AXIS_BY_CODE: Readonly<Record<string, -1 | 1>> = {
  KeyW: -1,
  ArrowUp: -1,
  KeyS: 1,
  ArrowDown: 1,
}

export function resolveSkillKeyForScheme(
  code: string,
  scheme: ControlSchemeId,
): SkillSlotId | null {
  const map = scheme === 'keyboard_only' ? SKILL_BY_CODE_KEYBOARD_ONLY : SKILL_BY_CODE_MOUSE_KEYBOARD
  return map[code] ?? null
}

export function isKeyboardAutoHoldKey(code: string, scheme: ControlSchemeId): boolean {
  return scheme === 'keyboard_only' && code === 'KeyU'
}

export function isAutoAttackToggleKey(code: string): boolean {
  return code === 'Digit1'
}

/** Resolve normalized movement vector using Last-Key-Wins SOCD so opposing taps stay responsive. */
export function resolveDirectionalVectorFromOrder(
  heldOrder: readonly string[],
): { readonly dx: number; readonly dy: number } {
  let dx = 0
  let dy = 0
  for (const code of heldOrder) {
    const hx = HORIZONTAL_AXIS_BY_CODE[code]
    if (hx !== undefined) dx = hx
    const vy = VERTICAL_AXIS_BY_CODE[code]
    if (vy !== undefined) dy = vy
  }
  if (dx === 0 && dy === 0) return { dx: 0, dy: 0 }
  const len = Math.hypot(dx, dy)
  return { dx: dx / len, dy: dy / len }
}

/** Route LMB/RMB clicks cleanly across Out-of-Combat vs In-Combat and Mouse+Keyboard vs Keyboard-Solo. */
export function resolvePointerActionForContext(ctx: PointerActionContext): PointerActionDecision {
  const { button, scheme, inCombat, interactiveKind, targetId } = ctx
  const hasInteractTarget = Boolean(interactiveKind && targetId)
  if (scheme === 'keyboard_only') {
    if (button === 0 && hasInteractTarget && interactiveKind !== 'enemy') {
      return { action: 'interact', interactiveKind: interactiveKind!, targetId: targetId! }
    }
    return { action: 'ignore' }
  }
  if (button !== 0 && button !== 2) return { action: 'ignore' }

  if (button === 2 && inCombat) {
    return { action: 'ignore' }
  }
  if (hasInteractTarget) {
    if (interactiveKind === 'enemy') {
      return { action: 'engage_enemy', targetId: targetId! }
    }
    return { action: 'interact', interactiveKind: interactiveKind!, targetId: targetId! }
  }
  if (!inCombat) return { action: 'move_to_ground' }
  return button === 0 ? { action: 'cast_auto' } : { action: 'ignore' }
}

const WS3D_GROUND_Y_RATIO = 0.62
const WS3D_REF_PX_PER_M = 46

export function resolveEnemyClickEngagement(
  heroPos: { readonly x: number; readonly y: number } | undefined,
  enemies: readonly SimpleEnemyPoint[] | undefined,
  targetId: string,
  engageRangePx: number = DEFAULT_AUTO_ENGAGE_RANGE_PX,
  zonePxPerMeter: number = WS3D_REF_PX_PER_M,
): EnemyClickEngagement {
  if (!heroPos || !enemies || enemies.length === 0) return { mode: 'cast_now' }
  const target = enemies.find((e) => e.id === targetId)
  if (!target) return { mode: 'cast_now' }
  const reachPx46 = Math.max(96, engageRangePx + 20)
  const safePxPerM = Number.isFinite(zonePxPerMeter) && zonePxPerMeter > 0 ? zonePxPerMeter : WS3D_REF_PX_PER_M
  const pxScaleTo46 = WS3D_REF_PX_PER_M / safePxPerM
  const dx = target.x - heroPos.x
  const dy = (target.y - heroPos.y) / WS3D_GROUND_Y_RATIO
  const groundDistPx46 = Math.hypot(dx, dy) * pxScaleTo46
  if (groundDistPx46 <= reachPx46) return { mode: 'cast_now' }
  const stopRadiusPx = Math.max(36, Math.min(92, Math.round((reachPx46 / pxScaleTo46) * WS3D_GROUND_Y_RATIO * 0.92)))
  return { mode: 'approach', target, stopRadiusPx }
}

export function findNearestAliveEnemyWithinRange(
  heroPos: { readonly x: number; readonly y: number } | undefined,
  enemies: readonly SimpleEnemyPoint[] | undefined,
  maxRangePx: number = KEYBOARD_ONLY_AUTO_TARGET_RADIUS_PX,
): SimpleEnemyPoint | null {
  if (!heroPos || !enemies || enemies.length === 0) return null
  let best: SimpleEnemyPoint | null = null
  let bestDist = maxRangePx
  for (const enemy of enemies) {
    const dist = Math.hypot(enemy.x - heroPos.x, enemy.y - heroPos.y)
    if (dist <= bestDist) {
      bestDist = dist
      best = enemy
    }
  }
  return best
}

export function resolveWs3dZoneAndManifest(
  coordinator: SessionCoordinator,
  zoneId: string,
  fallbackZoneDef: WorldZoneDef,
  fallbackManifest: WorldZoneGroundManifestDef,
): { readonly zoneDef: WorldZoneDef; readonly groundManifest: WorldZoneGroundManifestDef } {
  const zoneDef = coordinator.getResolvedWorldZone(zoneId) ?? getResolvedWorldZone(zoneId) ?? (fallbackZoneDef.id === zoneId ? fallbackZoneDef : STARTER_ZONE_DEF)
  const groundManifest = getZoneGroundManifest(zoneDef.id) ?? (fallbackManifest.zoneId === zoneDef.id ? fallbackManifest : STARTER_ZONE_GROUND_MANIFEST)
  return { zoneDef, groundManifest }
}

export function collectArrivalSuppressedPortals(zoneDef: WorldZoneDef, playerX: number, playerY: number): Set<string> {
  const suppressed = new Set<string>()
  for (const portal of zoneDef.portals) {
    if (Math.hypot(playerX - portal.x, playerY - portal.y) <= Math.max(48, portal.radius + 16)) {
      suppressed.add(portal.id)
    }
  }
  return suppressed
}

export function isPortalAccessibleByStoryFlags(
  portal: ZonePortalDef | undefined,
  storyFlags?: Readonly<Record<string, boolean>>,
): boolean {
  if (!portal) return false
  if (portal.requiredStoryFlag && !storyFlags?.[portal.requiredStoryFlag]) return false
  const targetZone = getWorldZone(portal.targetZoneId)
  if (targetZone && !isZoneUnlockedByStoryFlags(targetZone, storyFlags)) return false
  return true
}

export function isZoneInteractiveMeshAccessible(
  mesh: THREE.Object3D,
  zoneDef: WorldZoneDef,
  storyFlags?: Readonly<Record<string, boolean>>,
): boolean {
  const data = mesh.userData as { interactiveKind?: string; targetId?: string } | undefined
  if (data?.interactiveKind !== 'portal' || !data.targetId) return true
  const portal = zoneDef.portals.find((p) => p.id === data.targetId)
  return isPortalAccessibleByStoryFlags(portal, storyFlags)
}

export function pollAutoWalkPortalTrigger(
  zoneDef: WorldZoneDef,
  playerX: number,
  playerY: number,
  suppressedPortals: Set<string>,
  onTriggerPortal?: (portalId: string) => void,
  storyFlags?: Readonly<Record<string, boolean>>,
): void {
  const rx = Math.round(playerX)
  const ry = Math.round(playerY)
  for (const portal of zoneDef.portals) {
    if (!isPortalAccessibleByStoryFlags(portal, storyFlags)) continue
    const dist = Math.hypot(rx - portal.x, ry - portal.y)
    if (suppressedPortals.has(portal.id)) {
      if (dist > Math.max(58, portal.radius + 24)) suppressedPortals.delete(portal.id)
      continue
    }
    if (dist <= Math.max(16, portal.radius - 2)) {
      suppressedPortals.add(portal.id)
      onTriggerPortal?.(portal.id)
      return
    }
  }
}

function raymarchHeightfield(ray: THREE.Ray, heightfield: Ws3dHeightfield, outVec: THREE.Vector3): boolean {
  const { origin, direction } = ray
  if (direction.y >= -0.02) return false
  let prevT = 1
  let prevDiff = origin.y + direction.y * prevT - heightfield.sampleHeight(origin.x + direction.x * prevT, origin.z + direction.z * prevT)
  for (let t = 1.25; t <= 115; t += 0.25) {
    const diff = origin.y + direction.y * t - heightfield.sampleHeight(origin.x + direction.x * t, origin.z + direction.z * t)
    if (prevDiff >= 0 && diff <= 0) {
      let lo = prevT; let hi = t
      for (let b = 0; b < 8; b += 1) {
        const mid = (lo + hi) * 0.5
        if (origin.y + direction.y * mid - heightfield.sampleHeight(origin.x + direction.x * mid, origin.z + direction.z * mid) > 0) lo = mid
        else hi = mid
      }
      outVec.copy(origin).addScaledVector(direction, (lo + hi) * 0.5)
      return true
    }
    prevT = t; prevDiff = diff
  }
  return false
}

const TMP_HIT_WORLD_NORMAL = new THREE.Vector3()
const TMP_HIT_NORM_MAT = new THREE.Matrix3()
const TMP_HIT_INST_MAT = new THREE.Matrix4()
const TMP_HIT_WORLD_MAT = new THREE.Matrix4()

function extractHitWorldNormalY(hit: THREE.Intersection): number {
  if (!hit.face) return 1
  const obj = hit.object
  obj.updateMatrixWorld(false)
  if (obj instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
    obj.getMatrixAt(hit.instanceId, TMP_HIT_INST_MAT)
    TMP_HIT_WORLD_MAT.multiplyMatrices(obj.matrixWorld, TMP_HIT_INST_MAT)
    TMP_HIT_NORM_MAT.getNormalMatrix(TMP_HIT_WORLD_MAT)
  } else {
    TMP_HIT_NORM_MAT.getNormalMatrix(obj.matrixWorld)
  }
  return TMP_HIT_WORLD_NORMAL.copy(hit.face.normal).applyMatrix3(TMP_HIT_NORM_MAT).normalize().y
}

function isStructureWalkableHitValid(hit: THREE.Intersection, heightfield: Ws3dHeightfield | null): boolean {
  const slot = String(hit.object.userData?.ws3dMeshSlot ?? '')
  if (!slot) return false
  if (extractHitWorldNormalY(hit) < 0.72) return false
  const lower = slot.toLowerCase()
  if (heightfield && lower === 'cm_stone_stair_steps') return false
  const hfY = heightfield ? heightfield.sampleHeight(hit.point.x, hit.point.z) : hit.point.y
  if (hit.point.y < hfY - 0.12) return false
  if (heightfield && (lower.includes('dock') || lower.includes('pier')) && hit.point.y > hfY + 0.14) {
    return false
  }
  return true
}

export function resolveGroundClickRay(
  raycaster: THREE.Raycaster,
  terrainMeshes: readonly THREE.Object3D[],
  heightfield: Ws3dHeightfield | null,
  heroGroundY: number,
  groundPlane: THREE.Plane,
  outVec: THREE.Vector3,
): boolean {
  if (terrainMeshes.length > 0) {
    const structureMeshes = terrainMeshes.filter((m) => Boolean(m.userData?.ws3dMeshSlot))
    if (structureMeshes.length > 0) {
      const hits = raycaster.intersectObjects(structureMeshes, false)
      const hit = hits.find((h) => isStructureWalkableHitValid(h, heightfield))
      if (hit) {
        outVec.copy(hit.point)
        return true
      }
    }
  }
  // Use O(1) fine bilinear heightfield raymarch to avoid BVH scans over large landscape meshes.
  if (heightfield && raymarchHeightfield(raycaster.ray, heightfield, outVec)) return true
  if (terrainMeshes.length > 0) {
    const groundHits = raycaster.intersectObjects(terrainMeshes as THREE.Object3D[], false)
    const validHit = groundHits.find((h) => !heightfield || h.point.y >= heightfield.sampleHeight(h.point.x, h.point.z) - 0.12)
    if (validHit) {
      outVec.copy(validHit.point)
      return true
    }
  }
  groundPlane.constant = -heroGroundY
  return raycaster.ray.intersectPlane(groundPlane, outVec) !== null
}
