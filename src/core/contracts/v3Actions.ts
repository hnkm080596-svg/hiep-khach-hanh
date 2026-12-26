// Strongly typed V3 action union bridging Owner UI dispatches into GameKernel modules (v3.1.1).

import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import type { MeridianId, OrganId } from '../body/BodyMeridiansV3'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { TrainingDrillId } from '../duong-thanh/DuongThanhSystem'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolKey } from '../economy/ResourcePoolsV3'
import { EQUIPMENT_V3_MODULE_ID } from '../equipment/EquipmentV3Module'
import type { EquipmentSlotId } from './equipment'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { KernelCommand } from '../kernel/GameModule'
import type { MingJiWordId } from '../mingji/MingJiCatalog'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import type { SkillSlotKey } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'

export type V3KernelAction =
  | {
      readonly kind: 'resource_pools_v3.convert_pool_pct'
      readonly fromPool: ResourcePoolKey
      readonly toPool: ResourcePoolKey
      readonly requestedOutPct: number
    }
  | {
      readonly kind: 'body_meridians_v3.upgrade_meridian'
      readonly meridianId?: MeridianId
      readonly mode?: 'subnode' | 'full_rank'
    }
  | {
      readonly kind: 'body_meridians_v3.advance_chapter'
      readonly chapter: 'toi_cot' | 'cuu_chuyen' | 'ngu_tang' | 'kim_cang'
      readonly organId?: OrganId
    }
  | {
      readonly kind: 'equipment_v3.unequip_slot'
      readonly slotId: EquipmentSlotId
    }
  | {
      readonly kind: 'xinfa_v3.equip_main_scroll'
      readonly scrollId: string | null
    }
  | {
      readonly kind: 'xinfa_v3.equip_sub_scroll'
      readonly scrollId: string
      readonly slotIndex?: number
    }
  | {
      readonly kind: 'xinfa_v3.upgrade_basic_skill'
      readonly skillId: string
    }
  | {
      readonly kind: 'xinfa_v3.unequip_sub_scroll'
      readonly scrollId: string
    }
  | {
      readonly kind: 'xinfa_v3.start_node_learning'
      readonly scrollId: string
      readonly nodeId: string
    }
  | {
      readonly kind: 'xinfa_v3.cancel_node_learning'
      readonly scrollId: string
      readonly nodeId: string
    }
  | {
      readonly kind: 'xinfa_v3.tan_cong_scroll'
      readonly scrollId: string
      readonly inCombat?: boolean
    }
  | {
      readonly kind: 'xinfa_v3.equip_skill'
      readonly slotKey: SkillSlotKey
      readonly skillId: string | null
    }
  | {
      readonly kind: 'duong_thanh_v3.run_drill'
      readonly drillId: TrainingDrillId
      readonly targetWeaponKey?: WeaponMasteryKey
    }
  | {
      readonly kind: 'duong_thanh_v3.gift_npc'
      readonly npcId: string
      readonly giftTier: 'normal' | 'favorite'
      readonly itemId?: string
    }
  | {
      readonly kind: 'duong_thanh_v3.complete_npc_quest'
      readonly npcId: string
    }
  | {
      readonly kind: 'six_arts_homestead_v3.complete_garden_match2'
      readonly receipt?: object
      readonly poolId: 'herb' | 'poison'
      readonly grade: 'pass' | 'good' | 'perfect'
      readonly matchedMaterialIds?: readonly string[]
    }
  | {
      readonly kind: 'six_arts_homestead_v3.complete_mining_match3'
      readonly receipt?: object
      readonly grade: 'pass' | 'good' | 'perfect'
      readonly clearedByTile?: Readonly<Record<string, number>>
      readonly veinBursts?: number
      readonly coreDetonations?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.complete_farm_harvest'
      readonly receipt?: object
      readonly poolId: 'wine_grain' | 'silk'
      readonly grade: 'pass' | 'good' | 'perfect'
      readonly harvestedByMaterial?: Readonly<Record<string, number>>
      readonly hoanhTaoBursts?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.start_island_activity'
      readonly spotId: string
      readonly targetWeaponKey?: WeaponMasteryKey
    }
  | {
      readonly kind: 'six_arts_homestead_v3.cancel_island_activity'
    }
  | {
      readonly kind: 'six_arts_homestead_v3.complete_six_art_craft'
      readonly artKey: SixArtKey
      readonly activityEnergyCost?: number
      readonly status?: 'cancelled' | 'failed' | 'awarded'
      readonly baseExpGain?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.consume_food_wine'
      readonly itemId: string
    }
  | {
      readonly kind: 'six_arts_homestead_v3.craft_alchemy_poison'
      readonly receipt?: object
      readonly recipeId: string
      readonly batchCount?: 1 | 3 | 5
      readonly minigameGrade?: 'pass' | 'good' | 'perfect'
    }
  | {
      readonly kind: 'six_arts_homestead_v3.brew_island_wine'
      readonly receipt?: object
      readonly recipeId: string
      readonly batchCount?: 1 | 3 | 5
      readonly minigameGrade?: 'pass' | 'good' | 'perfect'
    }
  | {
      readonly kind: 'six_arts_homestead_v3.catch_island_fish'
      readonly receipt?: object
      readonly minigameGrade?: 'pass' | 'good' | 'perfect'
      readonly dockId?: string
    }
  | {
      readonly kind: 'six_arts_homestead_v3.chop_world_tree'
      readonly receipt?: object
      readonly treeId?: string
      readonly minigameGrade?: 'pass' | 'good' | 'perfect'
    }
  | {
      readonly kind: 'six_arts_homestead_v3.sell_island_fish'
      readonly fishId: string
      readonly qty?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.play_cam_dai'
      readonly receipt?: object
      readonly songBuffId?: string
      readonly trackId?: string
      readonly moodRecovery?: number
      readonly expGain?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.play_ky_ban'
      readonly receipt?: object
      readonly steleId?: string
      readonly moodRecovery?: number
      readonly expGain?: number
      readonly wuXingRoll01?: number
    }
  | {
      readonly kind: 'six_arts_homestead_v3.select_bgm_track'
      readonly trackId: string | null
    }
  | {
      readonly kind: 'mingji_v3.inscribe_or_swap'
      readonly targetSlot: 'main' | 'sub0' | 'sub1'
      readonly wordId: MingJiWordId
      readonly inCombat?: boolean
    }

function resolveTargetModuleId(prefix: string): string {
  switch (prefix) {
    case 'resource_pools_v3': return RESOURCE_POOLS_MODULE_ID
    case 'unit_stats_v3': return UNIT_STATS_MODULE_ID
    case 'body_meridians_v3': return BODY_MERIDIANS_MODULE_ID
    case 'equipment_v3': return EQUIPMENT_V3_MODULE_ID
    case 'xinfa_v3': return XINFA_MODULE_ID
    case 'duong_thanh_v3': return DUONG_THANH_MODULE_ID
    case 'six_arts_homestead_v3': return SIX_ARTS_HOMESTEAD_MODULE_ID
    case 'mingji_v3': return MING_JI_MODULE_ID
    default: return prefix
  }
}

export function toKernelCommand(action: V3KernelAction): KernelCommand {
  const dotIdx = action.kind.indexOf('.')
  const prefix = action.kind.slice(0, dotIdx)
  const actName = action.kind.slice(dotIdx + 1)
  const payload: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(action)) {
    if (k !== 'kind' && v !== undefined) payload[k] = v
  }
  return {
    moduleId: resolveTargetModuleId(prefix),
    action: actName,
    payload,
  }
}
