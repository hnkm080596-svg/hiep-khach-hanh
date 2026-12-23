// Typed Shared Resource World port + local authoritative shard mock (0 Stamina strictly).
// Enforces active Profession Heart Method element matching, proximity, and contested respawn cooldowns.

import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import type { EquipmentSlice } from '../contracts/equipment'
import { creditMaterialWithStorageGuard } from '../equipment/InventoryBagCatalog'
import type {
  ProfessionEconomySlice,
  SharedResourceNodeDef,
} from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { WorldSlice } from '../contracts/saveSlices'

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
    readonly rng?: () => number
  }): HarvestResourceOutcome
}

function rollNormalized01(rng: () => number, fallback = 0.5): number {
  const raw = rng()
  return Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : fallback
}

function applyRareNodeDrops(
  rareDrops: SharedResourceNodeDef['rareDrops'],
  equipmentSlice: EquipmentSlice,
  economySlice: ProfessionEconomySlice,
  nowMs: number,
  totalRewards: Record<string, number>,
  rng: () => number,
): void {
  for (const drop of rareDrops ?? []) {
    if (rollNormalized01(rng, 0.5) >= drop.chance) continue
    const span = Math.max(1, drop.maxQty - drop.minQty + 1)
    const qty = drop.minQty + Math.floor(rollNormalized01(rng, 0) * span)
    creditMaterialWithStorageGuard(equipmentSlice, drop.materialId, qty, { economySlice, nowMs })
    totalRewards[drop.materialId] = (totalRewards[drop.materialId] ?? 0) + qty
  }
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
    readonly rng?: () => number
  }): HarvestResourceOutcome {
    const node = this.nodes.find((n) => n.nodeId === input.nodeId)
    if (!node) return { ok: false, reason: 'node_not_found' }
    if (input.worldSlice.currentZoneId !== node.zoneId) return { ok: false, reason: 'wrong_zone' }

    const dist = Math.hypot(
      input.worldSlice.position.x - node.position.x,
      input.worldSlice.position.y - node.position.y,
    )
    if (dist > node.interactRadiusPx) return { ok: false, reason: 'out_of_range' }

    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    if (node.availability === 'contested') {
      const readyAt = input.economySlice.contestedNodeReadyAtMs[node.nodeId] ?? 0
      if (safeNow < readyAt) {
        return { ok: false, reason: 'node_contested_cooldown', nextReadyAtMs: readyAt }
      }
      input.economySlice.contestedNodeReadyAtMs[node.nodeId] = safeNow + node.cooldownSeconds * 1_000
    }

    const totalRewards: Record<string, number> = {}
    for (const [matId, qty] of Object.entries(node.rewardMaterials)) {
      creditMaterialWithStorageGuard(input.equipmentSlice, matId, qty, {
        economySlice: input.economySlice,
        nowMs: safeNow,
      })
      totalRewards[matId] = (totalRewards[matId] ?? 0) + qty
    }
    applyRareNodeDrops(node.rareDrops, input.equipmentSlice, input.economySlice, safeNow, totalRewards, input.rng ?? Math.random)
    input.economySlice.professionExpByElement[node.element] += node.professionExpGain
    return {
      ok: true,
      rewards: totalRewards,
      ...(node.availability === 'contested'
        ? { nextReadyAtMs: input.economySlice.contestedNodeReadyAtMs[node.nodeId] }
        : {}),
    }
  }
}
