// Typed Shared Resource World port + local authoritative shard mock (0 Stamina strictly).
// Enforces active Profession Heart Method element matching, proximity, and contested respawn cooldowns.

import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import type { EquipmentSlice } from '../contracts/equipment'
import type {
  ProfessionEconomySlice,
  SharedResourceNodeDef,
} from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { WorldSlice } from '../contracts/saveSlices'
import { getEquippedProfessionElement } from './WuXingProfessionSystem'

export interface HarvestResourceOutcome {
  readonly ok: boolean
  readonly reason?:
    | 'node_not_found'
    | 'wrong_zone'
    | 'out_of_range'
    | 'matching_profession_required'
    | 'node_contested_cooldown'
  readonly rewards?: Readonly<Record<string, number>>
  readonly nextReadyAtMs?: number
}

export interface SharedResourceWorldPort {
  listZoneNodes(zoneId: string): readonly SharedResourceNodeDef[]
  harvestNode(input: {
    readonly nodeId: string
    readonly nowMs: number
    readonly worldSlice: WorldSlice
    readonly progressionSlice: ProgressionSlice
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): HarvestResourceOutcome
}

export class LocalSharedResourceWorld implements SharedResourceWorldPort {
  constructor(private readonly nodes: readonly SharedResourceNodeDef[] = SHARED_WORLD_RESOURCE_NODES) {}

  listZoneNodes(zoneId: string): readonly SharedResourceNodeDef[] {
    return this.nodes.filter((n) => n.zoneId === zoneId)
  }

  harvestNode(input: {
    readonly nodeId: string
    readonly nowMs: number
    readonly worldSlice: WorldSlice
    readonly progressionSlice: ProgressionSlice
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): HarvestResourceOutcome {
    const node = this.nodes.find((n) => n.nodeId === input.nodeId)
    if (!node) return { ok: false, reason: 'node_not_found' }
    if (input.worldSlice.currentZoneId !== node.zoneId) return { ok: false, reason: 'wrong_zone' }

    const dist = Math.hypot(
      input.worldSlice.position.x - node.position.x,
      input.worldSlice.position.y - node.position.y,
    )
    if (dist > node.interactRadiusPx) return { ok: false, reason: 'out_of_range' }

    const activeElement = getEquippedProfessionElement(input.progressionSlice)
    if (activeElement !== node.element) {
      return { ok: false, reason: 'matching_profession_required' }
    }

    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    if (node.availability === 'contested') {
      const readyAt = input.economySlice.contestedNodeReadyAtMs[node.nodeId] ?? 0
      if (safeNow < readyAt) {
        return { ok: false, reason: 'node_contested_cooldown', nextReadyAtMs: readyAt }
      }
      input.economySlice.contestedNodeReadyAtMs[node.nodeId] = safeNow + node.cooldownSeconds * 1_000
    }

    for (const [matId, qty] of Object.entries(node.rewardMaterials)) {
      input.equipmentSlice.materials[matId] = (input.equipmentSlice.materials[matId] ?? 0) + qty
    }
    input.economySlice.professionExpByElement[node.element] += node.professionExpGain
    return {
      ok: true,
      rewards: { ...node.rewardMaterials },
      ...(node.availability === 'contested'
        ? { nextReadyAtMs: input.economySlice.contestedNodeReadyAtMs[node.nodeId] }
        : {}),
    }
  }
}
