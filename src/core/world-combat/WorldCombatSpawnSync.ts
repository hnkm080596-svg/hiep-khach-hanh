// CombatEntity factory and zone encounter spawn synchronization for 2.5D world combat.

import type { CombatEntity, ElementOrPhysical } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldSlice } from '../contracts/saveSlices'
import type { FiveBaseStats, StatModifier } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { WUXING_OVERCOMING, type ElementType } from '../foundation/element'
import { asCombatEntityId } from '../foundation/ids'
import { getRealmTierIndex } from '../foundation/realm'
import { resolveCombatStats } from '../stats/StatCalculator'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { resolveMaxBreakGaugeForTier } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

export interface EnemyTemplateEntry {
  readonly templateId: string
  readonly displayName: string
  readonly baseStats: FiveBaseStats
  readonly maxHpBonus: number
  readonly speed: number
  readonly combatExpReward: number
  readonly isImmortalDummy: boolean
  readonly weaponQualification?: WeaponQualificationKey
}

const RESISTANCE_STAT_BY_ELEMENT: Readonly<
  Record<ElementType, 'woodResistance' | 'fireResistance' | 'earthResistance' | 'metalResistance' | 'waterResistance'>
> = {
  wood: 'woodResistance',
  fire: 'fireResistance',
  earth: 'earthResistance',
  metal: 'metalResistance',
  water: 'waterResistance',
}

function getCounteringElement(defenderElement: ElementType): ElementType {
  for (const [attacker, defender] of Object.entries(WUXING_OVERCOMING) as [ElementType, ElementType][]) {
    if (defender === defenderElement) return attacker
  }
  return defenderElement
}

function buildEnemyNaturalResistanceMods(
  id: string,
  element: ElementOrPhysical | undefined,
  isElite: boolean | undefined,
  isBoss: boolean | undefined,
): StatModifier[] {
  if (!element || element === 'physical') return []
  const nativeRes = isBoss ? 35 : isElite ? 25 : 15
  const weaknessElem = getCounteringElement(element)
  return [
    {
      id: `${id}_native_res`,
      sourceId: id,
      sourceType: 'realm',
      stat: RESISTANCE_STAT_BY_ELEMENT[element],
      flat: nativeRes,
    },
    {
      id: `${id}_weak_res`,
      sourceId: id,
      sourceType: 'realm',
      stat: RESISTANCE_STAT_BY_ELEMENT[weaknessElem],
      flat: -10,
    },
  ]
}

export function createInitialCombatEntity(input: {
  readonly id: string
  readonly templateId?: string
  readonly name: string
  readonly type: 'player' | 'enemy'
  readonly baseStats: FiveBaseStats
  readonly zoneTierIndex: number
  readonly realmIndex: number
  readonly element?: ElementOrPhysical
  readonly maxHpBonus?: number
  readonly speedOverride?: number
  readonly undefeatable?: boolean
  readonly isElite?: boolean
  readonly isBoss?: boolean
}): CombatEntity {
  const mods: StatModifier[] =
    (input.maxHpBonus ?? 0) > 0
      ? [
          {
            id: 'tpl_hp',
            sourceId: input.id,
            sourceType: 'realm',
            stat: 'maxHp',
            flat: input.maxHpBonus,
          },
        ]
      : []
  if (input.type === 'enemy') {
    mods.push(...buildEnemyNaturalResistanceMods(input.id, input.element, input.isElite, input.isBoss))
  }
  const resolved = resolveCombatStats(input.baseStats, mods, { zoneTierIndex: input.zoneTierIndex })
  const finalStats =
    input.speedOverride !== undefined ? { ...resolved, speed: Math.max(10, input.speedOverride) } : resolved
  return {
    id: asCombatEntityId(input.id),
    templateId: input.templateId,
    name: input.name,
    type: input.type,
    baseStats: finalStats,
    stats: finalStats,
    currentHp: finalStats.maxHp,
    maxHp: finalStats.maxHp,
    currentMp: finalStats.maxMp,
    maxMp: finalStats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: finalStats.maxEarthArmor,
    secondsSinceLastHitLanded: 99,
    realmIndex: input.realmIndex,
    zoneTierIndex: input.zoneTierIndex,
    alive: true,
    isElite: input.isElite,
    isBoss: input.isBoss,
    undefeatable: input.undefeatable,
  }
}

function buildPatrolWaypointsForActor(
  spec: WorldEnemySpawnSpec,
  index: number,
  ox: number,
  oy: number,
  collisionWorld: WorldCollisionWorld,
): readonly { readonly x: number; readonly y: number }[] {
  const baseWaypoints = spec.patrolWaypoints ?? []
  if (spec.count <= 1 || baseWaypoints.length === 0) return baseWaypoints
  let shiftX = Math.round(ox * 0.7)
  let shiftY = Math.round(oy * 0.7)
  if (baseWaypoints.length >= 2) {
    const first = baseWaypoints[0]!
    const last = baseWaypoints[baseWaypoints.length - 1]!
    const segDx = last.x - first.x
    const segDy = last.y - first.y
    const segLen = Math.hypot(segDx, segDy)
    if (segLen > 1) {
      // Offset multi-mob patrols perpendicular to the patrol axis so lanes never cross head-on.
      const perpX = -segDy / segLen
      const perpY = segDx / segLen
      const centeredSlot = (spec.count - 1) * 0.5 - index
      const laneDist = Math.max(34, Math.round(spec.spawnRadiusPx * 0.55)) * centeredSlot * 2
      shiftX = Math.round(perpX * laneDist)
      shiftY = Math.round(perpY * laneDist)
    }
  }
  return baseWaypoints.map((wp) => {
    const sx = wp.x + shiftX
    const sy = wp.y + shiftY
    return collisionWorld.isPointBlocked(sx, sy, 14) ? { ...wp } : { x: sx, y: sy }
  })
}

function buildSpawnedEnemyActor(
  spec: WorldEnemySpawnSpec,
  index: number,
  tpl: EnemyTemplateEntry | undefined,
  collisionWorld: WorldCollisionWorld,
  nowMs: number,
): WorldEnemyActor {
  const angleOffset = spec.count === 2 ? Math.PI * 0.65 : 0
  const angle = (index / Math.max(1, spec.count)) * Math.PI * 2 + angleOffset
  const ox = spec.count > 1 ? Math.cos(angle) * spec.spawnRadiusPx : 0
  const oy = spec.count > 1 ? Math.sin(angle) * spec.spawnRadiusPx * 0.62 : 0
  const rawPos = { x: Math.round(spec.position.x + ox), y: Math.round(spec.position.y + oy) }
  const pos = collisionWorld.isPointBlocked(rawPos.x, rawPos.y, 14) ? { ...spec.position } : rawPos
  const patrolWaypoints = buildPatrolWaypointsForActor(spec, index, ox, oy, collisionWorld)
  const displayName =
    spec.tier === 'elite' && spec.templateId === 'son_tac_bc003'
      ? 'Đầu Mục Lục Lâm'
      : (tpl?.displayName ?? spec.templateId)
  const actorId = `${spec.spawnId}__${index}`
  const entity = createInitialCombatEntity({
    id: actorId,
    templateId: spec.templateId,
    name: displayName,
    type: 'enemy',
    baseStats: tpl?.baseStats ?? {
      strength: 10,
      dexterity: 10,
      intelligence: 10,
      attunement: 10,
      vitality: 10,
    },
    zoneTierIndex: spec.zoneTierIndex,
    realmIndex: getRealmTierIndex(spec.realmId),
    element: spec.element,
    maxHpBonus: tpl?.maxHpBonus ?? 0,
    speedOverride: tpl?.speed,
    undefeatable: spec.isImmortalDummy,
    isElite: spec.tier === 'elite',
    isBoss: spec.tier === 'boss',
  })

  const tierQualBonus = spec.tier === 'boss' ? 45 : spec.tier === 'elite' ? 20 : 0
  const weaponQualificationValue = 20 + spec.zoneTierIndex * 40 + tierQualBonus
  const maxBreakGauge = spec.isImmortalDummy ? 0 : resolveMaxBreakGaugeForTier(spec.tier)

  return {
    id: actorId,
    kind: 'enemy_actor',
    spawnSpec: spec,
    weaponQualification: tpl?.weaponQualification ?? 'fist',
    weaponQualificationValue,
    homePosition: { ...pos },
    position: { ...pos },
    patrolWaypoints,
    displayName,
    bodyRadiusPx: 16,
    facing: 'south',
    aimAngleRad: Math.PI / 2,
    actorState: 'idle',
    combatEntity: entity,
    patrolWaypointIndex: patrolWaypoints.length > 0 ? index % patrolWaypoints.length : 0,
    patrolWaitUntilMs: nowMs + 800 + (spec.count > 1 ? index * 1400 : 0),
    basicCooldownRemainingSec: 0.6,
    windupElapsedSec: 0,
    windupDurationSec: 0.35,
    attackRecoverySec: 0,
    lastPathProgressAtMs: nowMs,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: nowMs,
    hitFlashRemainingMs: 0,
    activeHurtClip: null,
    hurtAnimSeq: 0,
    hurtAnimRemainingSec: 0,
    postureBreakStacks: 0,
    breakGauge: maxBreakGauge,
    maxBreakGauge,
    breakRegenDelayRemainingSec: 0,
    brokenRemainingSec: 0,
  }
}

export function syncZoneEncounterSpawns(input: {
  readonly zone: WorldZoneDef
  readonly specs: readonly WorldEnemySpawnSpec[]
  readonly enemies: WorldEnemyActor[]
  readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld
  readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
  readonly clearSpawnSettlement: (spawnId: string) => void
  readonly nowMs: number
}): WorldEnemyActor[] {
  let activeEnemies = input.enemies
  for (const spec of input.specs) {
    const respawnAt = input.worldSlice.defeatedSpawns[spec.spawnId] ?? 0
    if (respawnAt > 0 && input.nowMs < respawnAt) continue
    if (respawnAt > 0 && input.nowMs >= respawnAt) {
      delete input.worldSlice.defeatedSpawns[spec.spawnId]
      input.clearSpawnSettlement(spec.spawnId)
      activeEnemies = activeEnemies.filter((e) => e.spawnSpec.spawnId !== spec.spawnId)
    }
    const exists = activeEnemies.some((e) => e.spawnSpec.spawnId === spec.spawnId)
    if (exists) continue

    const tpl = input.getEnemyTemplate(spec.templateId)
    for (let i = 0; i < spec.count; i += 1) {
      activeEnemies.push(buildSpawnedEnemyActor(spec, i, tpl, input.collisionWorld, input.nowMs))
    }
  }
  return activeEnemies
}
