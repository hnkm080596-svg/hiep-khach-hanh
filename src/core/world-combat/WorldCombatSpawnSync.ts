// CombatEntity factory and zone encounter spawn synchronization for 2.5D world combat.
// Applies V3.2 Realm-scaled enemy stats, JX1 auras, regional raw drop tables, and 2-phase boss AI state.

import type { CombatEntity, ElementOrPhysical } from '../contracts/combat'
import type { Jx1AuraAffixId } from '../contracts/dungeonReward'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldSlice } from '../contracts/saveSlices'
import type { FiveBaseStats } from '../contracts/stats'
import type { WorldEnemySpawnSpec, WorldEnemyTier } from '../contracts/worldRuntime'
import { asCombatEntityId } from '../foundation/ids'
import { getRealmTierIndex, REALM_IDS, type RealmId } from '../foundation/realm'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '../combat/assembledCombatAdapter'
import {
  buildV3EnemyResolvedStats,
  type EnemyArchetypeRole,
} from '../combat/EnemyStatsV3'
import type { WorldZoneDef } from '../world/WorldMapContract'
import {
  createEnemyCombatAiState,
  resolveDefaultJx1AurasForTier,
  type EnemyAttackStyle,
} from './EnemySkillAndPhaseAi'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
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
  readonly attackStyle?: EnemyAttackStyle
  readonly archetypeRole?: EnemyArchetypeRole
  readonly jx1Auras?: readonly Jx1AuraAffixId[]
  readonly hpBandFactor?: number
  readonly projectileSpeedPxPerSec?: number
  readonly skillKitId?: string
}

export function createInitialCombatEntity(input: {
  readonly id: string
  readonly templateId?: string
  readonly name: string
  readonly type: 'player' | 'enemy'
  readonly baseStats: FiveBaseStats
  readonly zoneTierIndex: number
  readonly realmIndex: number
  readonly realmId?: RealmId
  readonly tier?: WorldEnemyTier
  readonly zoneId?: string
  readonly element?: ElementOrPhysical
  readonly archetypeRole?: EnemyArchetypeRole
  readonly jx1Auras?: readonly Jx1AuraAffixId[]
  readonly hpBandFactor?: number
  readonly maxHpBonus?: number
  readonly speedOverride?: number
  readonly undefeatable?: boolean
  readonly isElite?: boolean
  readonly isBoss?: boolean
  readonly isStarterZoneBand?: boolean
}): CombatEntity {
  const realmId: RealmId =
    input.realmId ?? REALM_IDS[Math.max(0, Math.min(5, input.realmIndex))] ?? 'postnatal'
  const resolvedTier: WorldEnemyTier =
    input.tier ?? (input.isBoss ? 'boss' : input.isElite ? 'elite' : 'normal')

  const resolved =
    input.type === 'enemy'
      ? buildV3EnemyResolvedStats({
          realmId,
          tier: resolvedTier,
          zoneTierIndex: input.zoneTierIndex,
          zoneId: input.zoneId,
          element: input.element,
          archetypeRole: input.archetypeRole,
          jx1Auras: input.jx1Auras,
          hpBandFactor: input.hpBandFactor,
          maxHpBonus: input.maxHpBonus,
          speedOverride: input.speedOverride,
          isImmortalDummy: input.undefeatable,
          isStarterZoneBand: input.isStarterZoneBand,
        }).stats
      : buildResolvedCombatStatsFromAssembled({
          assembled: buildFallbackPlayerAssembledStats({ realmId, baseStats: input.baseStats }),
          zoneTierIndex: input.zoneTierIndex,
          timedModifiers:
            (input.maxHpBonus ?? 0) > 0
              ? [{ id: 'tpl_hp', sourceId: input.id, sourceType: 'realm', stat: 'maxHp', flat: input.maxHpBonus }]
              : [],
        })
  const finalStats =
    input.speedOverride !== undefined && input.type === 'player'
      ? { ...resolved, speed: Math.max(10, input.speedOverride) }
      : resolved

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
  const jx1Auras = resolveDefaultJx1AurasForTier(spec.tier, spec.templateId, tpl?.jx1Auras)
  const attackStyle: EnemyAttackStyle = tpl?.attackStyle ?? (spec.attackRangePx >= 150 ? 'ranged' : 'melee')
  const isStarterZoneBand =
    spec.zoneId === 'zone_starter_courtyard' && spec.tier === 'normal' && spec.realmId === 'postnatal'

  const v3Profile = buildV3EnemyResolvedStats({
    realmId: spec.realmId,
    tier: spec.tier,
    zoneTierIndex: spec.zoneTierIndex,
    zoneId: spec.zoneId,
    element: spec.element,
    archetypeRole: tpl?.archetypeRole,
    jx1Auras,
    hpBandFactor: tpl?.hpBandFactor,
    maxHpBonus: tpl?.maxHpBonus ?? 0,
    speedOverride: tpl?.speed,
    isImmortalDummy: spec.isImmortalDummy,
    isStarterZoneBand,
  })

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
    realmId: spec.realmId,
    tier: spec.tier,
    zoneId: spec.zoneId,
    element: spec.element,
    archetypeRole: tpl?.archetypeRole,
    jx1Auras,
    hpBandFactor: tpl?.hpBandFactor,
    maxHpBonus: tpl?.maxHpBonus ?? 0,
    speedOverride: tpl?.speed,
    undefeatable: spec.isImmortalDummy,
    isElite: spec.tier === 'elite',
    isBoss: spec.tier === 'boss',
    isStarterZoneBand,
  })

  const tierQualBonus = spec.tier === 'boss' ? 45 : spec.tier === 'elite' ? 20 : 0
  const weaponQualificationValue = 20 + spec.zoneTierIndex * 40 + tierQualBonus
  const maxBreakGauge = spec.isImmortalDummy ? 0 : v3Profile.maxBreakGauge
  const aiState = createEnemyCombatAiState({
    tier: spec.tier,
    templateId: spec.templateId,
    attackStyle,
    jx1Auras,
    skillKitId: tpl?.skillKitId,
    element: spec.element,
  })

  return {
    id: actorId,
    kind: 'enemy_actor',
    spawnSpec: spec,
    weaponQualification: tpl?.weaponQualification ?? 'fist',
    weaponQualificationValue,
    attackStyle,
    jx1Auras,
    projectileSpeedPxPerSec: tpl?.projectileSpeedPxPerSec ?? 360,
    dropTable: v3Profile.dropTable,
    combatExpReward: v3Profile.combatExpReward,
    silverReward: v3Profile.silverReward,
    homePosition: { ...pos },
    position: { ...pos },
    patrolWaypoints,
    displayName,
    bodyRadiusPx: spec.tier === 'boss' ? 20 : 16,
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
    aiState,
    activeTelegraphKind: null,
    activeSkillId: null,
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
