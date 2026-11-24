// Pure internal orchestration helpers extracted from SessionCoordinator
// to keep SessionCoordinator thin (< 350 LOC) and single-authority clean.

import { BreakthroughArenaRuntime } from '../breakthrough/BreakthroughArenaRuntime'
import { retreatBreakthrough, settleBreakthroughSuccess } from '../breakthrough/BreakthroughGate'
import { EQUIPMENT_SLOT_IDS } from '../contracts/equipment'
import type { BreakthroughOutcome } from '../contracts/breakthrough'
import type { CombatSlice, OfflineSettlementReport, PlayerSlice, SaveV1SlicesBundle } from '../contracts/saveSlices'
import { evaluatePlayerBreakthroughGate, updateBreakthroughCheckpointProgress } from '../breakthrough/BreakthroughGate'
import {
  evaluateProgressionBottlenecks,
  type BottleneckRecommendation,
} from '../cultivation/ProgressionBottleneckAdvisor'
import { creditSilver } from '../economy/SilverLedger'
import { OfflineProgressSystem } from '../idle/OfflineProgressSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isSectBranchNodeAllowed, settleOfflineSectHooks } from '../sect/MartialSectSystem'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import type { MultiplayerShardPort } from '../multiplayer/MultiplayerShardPort'
import { BODY_REFINEMENT_TIERS } from '../../data/body/bodyProgressionCatalog'
import { getWorldSpawnsForZone, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { getCombatHeartMethodById, getProfessionHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import * as M2 from './SessionM2Actions'
import { ensureSectSlicePresent, execStepWorldRelayUnlocks, getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent, execSettleOfflineM4Jobs, execStepM4Runtime } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'
import { ensureM6SlicePresent } from './SessionM6Actions'
import { ensureM7SlicePresent, execStepM7OnlineRuntime } from './SessionM7Actions'

export function createSessionCombatRuntime(input: {
  readonly walkabilityPort?: ZoneWalkabilityPort
  readonly random?: () => number
  readonly clockSeconds: () => number
}): WorldCombatRuntime {
  return new WorldCombatRuntime({
    walkabilityPort: input.walkabilityPort ?? new WorldMovementSystem(getResolvedZoneDef),
    random: input.random,
    clockSeconds: input.clockSeconds,
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      reactionDefs: CANONICAL_REACTIONS,
      getSpawnsForZone: (zoneId) => getWorldSpawnsForZone(zoneId),
      getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
    },
  })
}

export function buildAndSyncM2Context(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly combatRuntime: WorldCombatRuntime
  readonly nowMs: number
  readonly equipmentSuppressedOverride?: boolean
}) {
  const { progression, equipment } = M2.ensureM2SlicesPresent(input.slices)
  const sect = ensureSectSlicePresent(input.slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs)
  const context = {
    progression,
    equipment,
    equippedCombatKitId: input.slices.combat.equippedCombatKitId,
    sect,
    sectRegistry: input.sectRegistry,
    equipmentSuppressed:
      input.equipmentSuppressedOverride ??
      (progression.activeBreakthroughCheckpoint?.equipmentSuppressed ?? false),
    natalWeapon,
    professionEconomy,
    runtimeNowMs: input.nowMs,
  }
  input.combatRuntime.setM2Context(context)
  return context
}

export function createBreakthroughArenaRuntime(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly combatRuntime: WorldCombatRuntime
  readonly zone: WorldZoneDef
  readonly targetRealmId: PlayerSlice['realmId']
  readonly suppressed: boolean
  readonly waveIndex: number
  readonly nowMs: number
}): BreakthroughArenaRuntime {
  const context = buildAndSyncM2Context({
    slices: input.slices,
    sectRegistry: input.sectRegistry,
    combatRuntime: input.combatRuntime,
    nowMs: input.nowMs,
    equipmentSuppressedOverride: input.suppressed,
  })
  const stats = input.combatRuntime.m2Bridge.resolvePlayerStats({
    zoneTierIndex: input.zone.zoneTierIndex,
    playerSlice: input.slices.player,
    combatSlice: input.slices.combat,
    context,
  })
  return new BreakthroughArenaRuntime({
    targetRealmId: input.targetRealmId,
    playerMaxHp: Math.max(100, stats.maxHp),
    playerMaxMp: Math.max(50, stats.maxMp),
    playerAttackPower: Math.max(20, stats.might),
    playerMoveSpeedPxPerSec: 220 * Math.max(0.5, stats.moveSpeedMultiplier),
    skillPort: input.combatRuntime.getBreakthroughSkillPort(input.slices.combat, input.suppressed),
    equipmentSuppressed: input.suppressed,
    initialWaveIndex: input.waveIndex,
  })
}

export function settleOrRetreatBreakthrough(input: {
  readonly slices: SaveV1SlicesBundle
  readonly status: 'victory' | 'retreated'
  readonly random: () => number
}): BreakthroughOutcome {
  const { progression } = M2.ensureM2SlicesPresent(input.slices)
  const suppressed = progression.activeBreakthroughCheckpoint?.equipmentSuppressed ?? false
  return input.status === 'victory'
    ? settleBreakthroughSuccess({
        player: input.slices.player,
        progression,
        world: input.slices.world,
        equipmentSuppressedCleared: suppressed,
        rng: input.random,
      })
    : retreatBreakthrough(progression, input.slices.world)
}

export function settleSessionOfflineDomains(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly offlineSystem: OfflineProgressSystem
  readonly nowMs: number
}): OfflineSettlementReport {
  const { slices, sectRegistry, offlineSystem, nowMs } = input
  const sect = ensureSectSlicePresent(slices)
  const report = offlineSystem.settle(slices.clock, slices.player, nowMs, slices.progression, {
    sectRegistry,
    sectSlice: sect,
  })
  settleOfflineSectHooks(sect, sectRegistry, report.clampedElapsedSeconds, {
    cultivationId: slices.progression?.equippedHeartMethods.cultivationId ?? '',
    satKhi: sect.satKhi,
    realmId: slices.player.realmId,
  })
  execSettleOfflineM4Jobs(slices, nowMs)
  ensureM5SlicePresent(slices, nowMs)
  ensureM6SlicePresent(slices, nowMs)
  ensureM7SlicePresent(slices)
  return report
}

export function exportDetachedBaseSlices(slices: SaveV1SlicesBundle): {
  readonly clock: SaveV1SlicesBundle['clock']
  readonly player: PlayerSlice
  readonly combat: CombatSlice
} {
  return structuredClone({ clock: slices.clock, player: slices.player, combat: slices.combat })
}

export function stepSessionSimulationFrame(input: {
  readonly slices: SaveV1SlicesBundle
  readonly defaultZone: WorldZoneDef
  readonly combatRuntime: WorldCombatRuntime
  readonly activeBreakthroughArena: BreakthroughArenaRuntime | null
  readonly sectRegistry: MartialSectRegistry
  readonly shardHub: MultiplayerShardPort
  readonly dtSeconds: number
  readonly nowMs: number
  readonly onFinalizeBreakthrough: (status: 'victory' | 'retreated') => void
}): void {
  const { slices, defaultZone, combatRuntime, activeBreakthroughArena, dtSeconds, nowMs } = input
  if (activeBreakthroughArena) {
    const snap = activeBreakthroughArena.step(dtSeconds)
    const { progression } = M2.ensureM2SlicesPresent(slices)
    updateBreakthroughCheckpointProgress(progression, snap.phase, snap.waveIndex)
    if (snap.outcome.status !== 'ongoing') {
      input.onFinalizeBreakthrough(snap.outcome.status)
    }
  } else {
    const activeZone = getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
    const tickOutcome = combatRuntime.tick(dtSeconds, slices.player, slices.world, slices.combat, nowMs)
    if (tickOutcome.silverEarnedRaw > 0) {
      const { equipment } = M2.ensureM2SlicesPresent(slices)
      const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
      creditSilver(equipment, professionEconomy.silverLedger, tickOutcome.silverEarnedRaw, 'combat', slices.player.realmId, nowMs)
    }
    execStepWorldRelayUnlocks(slices.world, activeZone)
    execStepM7OnlineRuntime({
      slices,
      hub: input.shardHub,
      sectRegistry: input.sectRegistry,
      zone: activeZone,
      dtSeconds,
      nowMs,
    })
  }
  execStepM4Runtime(slices, nowMs)
}

function findCheapestAffordableNodeCost(input: {
  readonly nodes: readonly { readonly nodeId: string; readonly maxLevel: number; readonly insightCostByLevel: readonly number[]; readonly prerequisiteNodeIds: readonly string[] }[]
  readonly nodeLevels: Readonly<Record<string, number>>
  readonly canUseNode?: (nodeId: string) => boolean
}): number {
  let minCost = Number.POSITIVE_INFINITY
  for (const node of input.nodes) {
    const currLevel = input.nodeLevels[node.nodeId] ?? 0
    if (currLevel >= node.maxLevel) continue
    if (input.canUseNode && !input.canUseNode(node.nodeId)) continue
    const prereqsMet = node.prerequisiteNodeIds.every((id) => (input.nodeLevels[id] ?? 0) > 0)
    if (!prereqsMet) continue
    const nextCost = node.insightCostByLevel[currLevel]
    if (nextCost !== undefined && nextCost < minCost) minCost = nextCost
  }
  return minCost
}

export function buildSessionProgressionBottlenecks(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
): readonly BottleneckRecommendation[] {
  const { progression, equipment } = M2.ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const emptyEquipmentSlotIds = EQUIPMENT_SLOT_IDS.filter((slotId) => !equipment.equipped[slotId])

  const kitId = slices.combat.equippedCombatKitId
  const combatKit = getCombatHeartMethodById(kitId) ?? sectRegistry.findCombatBox(kitId)
  const combatProgress = progression.combatTechniqueProgress[kitId]
  const combatLevel = combatProgress?.level ?? 1
  const nextBoxLevel = Math.max(2, combatLevel + 1)
  const canUpgradeCombatBox = Boolean(
    combatKit &&
    combatLevel < combatKit.maxLevel &&
    slices.player.combatExp >= nextBoxLevel * 60 &&
    slices.player.insightCurrent >= nextBoxLevel * 30,
  )

  let cheapestCost = combatKit
    ? findCheapestAffordableNodeCost({
        nodes: combatKit.nodes,
        nodeLevels: combatProgress?.nodeLevels ?? {},
        canUseNode: (nodeId) => isSectBranchNodeAllowed(sect, sectRegistry, nodeId),
      })
    : Number.POSITIVE_INFINITY
  const profId = progression.equippedHeartMethods.professionId
  const profMethod = profId ? getProfessionHeartMethodById(profId) : undefined
  if (profMethod) {
    const profCost = findCheapestAffordableNodeCost({
      nodes: profMethod.nodes,
      nodeLevels: progression.professionTechniqueProgress[profMethod.id]?.nodeLevels ?? {},
    })
    cheapestCost = Math.min(cheapestCost, profCost)
  }

  const gate = evaluatePlayerBreakthroughGate(slices.player)
  const nextBodyDef = BODY_REFINEMENT_TIERS.find((t) => t.tier === progression.bodyChapters.refinementTier + 1)
  return evaluateProgressionBottlenecks({
    realmId: slices.player.realmId,
    sectId: slices.player.sectId,
    insightCurrent: slices.player.insightCurrent,
    totalInsightGained: slices.player.totalInsightGained,
    combatExp: slices.player.combatExp,
    professionExp: slices.player.professionExp,
    staminaCurrent: slices.player.staminaCurrent,
    staminaMax: slices.player.staminaMax,
    breakthroughEligible: gate.eligibleStandard || gate.eligibleExtreme,
    pendingBreakthroughTalentCount: progression.pendingBreakthroughTalentChoices.length,
    emptyEquipmentSlotIds,
    cheapestAffordableNodeCost: Number.isFinite(cheapestCost) ? cheapestCost : null,
    canUpgradeCombatBox,
    canAdvanceBodyRefinement: Boolean(nextBodyDef && slices.player.insightCurrent >= nextBodyDef.insightCost),
  })
}

export { createDefaultMartialSectRegistry }
