// Distance-validated NPC interaction authority returning typed service outcomes
// and enforcing orthodox town satKhi locks + MartialSectKit merchant price hooks.

import type { WorldSlice } from '../contracts/saveSlices'
import type { ElementType } from '../foundation/element'
import type { MartialSectId, SectMerchantPriceHook } from '../sect/MartialSectKit'
import type { WorldNpcPlacementDef, WorldZoneDef } from '../world/WorldMapContract'

export interface NpcInteractionContext {
  readonly satKhi: number
  readonly activeSectId: MartialSectId
  readonly inBreakthroughArena: boolean
  readonly merchantPriceHook?: SectMerchantPriceHook
  readonly sectState?: Record<string, unknown>
}

export type NpcInteractionOutcome =
  | {
      readonly ok: false
      readonly reason:
        | 'in_breakthrough_arena'
        | 'npc_not_found'
        | 'out_of_range'
        | 'sat_khi_locked'
        | 'sect_restricted'
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_merchant'
      readonly priceMultiplier: number
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'enter_breakthrough_gate'
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_sect_recruitment'
      readonly sectId: string
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_sect_hall'
      readonly sectId: string
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_profession_master'
      readonly professionElement: ElementType
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_beggar_intel'
    }
  | {
      readonly ok: true
      readonly npcId: string
      readonly dialogKey: string
      readonly kind: 'open_magistrate'
    }

function buildNpcOutcome(
  npc: WorldNpcPlacementDef,
  ctx: NpcInteractionContext,
  zoneTaxExempt: boolean,
): NpcInteractionOutcome {
  if (npc.role === 'merchant') {
    const rawPrice = ctx.merchantPriceHook?.adjustMerchantPrice?.(npc.npcId, 100, ctx.sectState ?? {})
    const clampedRaw =
      rawPrice !== undefined && Number.isFinite(rawPrice) && rawPrice > 0
        ? (zoneTaxExempt && rawPrice > 100 ? 100 : rawPrice)
        : 100
    const priceMultiplier = Math.round((clampedRaw / 100) * 1000) / 1000
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_merchant', priceMultiplier }
  }
  if (npc.role === 'breakthrough_gate') {
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'enter_breakthrough_gate' }
  }
  if (npc.role === 'sect_envoy') {
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_sect_recruitment', sectId: npc.sectId ?? '' }
  }
  if (npc.role === 'sect_elder') {
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_sect_hall', sectId: npc.sectId ?? npc.requiredSectId ?? '' }
  }
  if (npc.role === 'profession_master') {
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_profession_master', professionElement: npc.professionElement ?? 'metal' }
  }
  if (npc.role === 'beggar_intel') {
    return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_beggar_intel' }
  }
  return { ok: true, npcId: npc.npcId, dialogKey: npc.dialogKey, kind: 'open_magistrate' }
}

export function interactWithZoneNpc(
  world: WorldSlice,
  zone: WorldZoneDef,
  npcId: string,
  ctx: NpcInteractionContext,
): NpcInteractionOutcome {
  if (ctx.inBreakthroughArena) {
    return { ok: false, reason: 'in_breakthrough_arena' }
  }
  const npc = (zone.npcPlacements ?? []).find((entry) => entry.npcId === npcId)
  if (!npc || world.currentZoneId !== zone.id) {
    return { ok: false, reason: 'npc_not_found' }
  }

  const dist = Math.hypot(world.position.x - npc.position.x, world.position.y - npc.position.y)
  if (dist > npc.interactRadiusPx) {
    return { ok: false, reason: 'out_of_range' }
  }
  if (npc.requiredSectId && ctx.activeSectId !== npc.requiredSectId) {
    return { ok: false, reason: 'sect_restricted' }
  }

  const orthodoxTownLockApplies =
    zone.isSafeZone && zone.regionCategory === 'town' && !zone.taxPunishExemptForEvilSect
  const blockedBySatKhi =
    orthodoxTownLockApplies &&
    ctx.satKhi > 0 &&
    (npc.role === 'merchant' || npc.role === 'magistrate' || npc.role === 'profession_master')
  if (blockedBySatKhi) {
    return { ok: false, reason: 'sat_khi_locked' }
  }

  return buildNpcOutcome(npc, ctx, zone.taxPunishExemptForEvilSect === true)
}
