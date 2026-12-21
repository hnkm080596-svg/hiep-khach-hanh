// Linear Mount Progression System at Ma Phu (Thuong Nhan Buon Ngua, v3.2 #17).
// Strictly Tier 0 -> 1 -> ... -> 10 linear progression; mounts never enter StorageBag or dissolve.

import {
  getMountMoveSpeedBonusByTier,
  getMountTierDef,
  isMountMerchantTown,
  MAX_MOUNT_TIER,
  MOUNT_TIER_CATALOG,
  type MountTierDef,
} from '../../data/equipment/mountCatalog'
import type { EquipmentSlice, MountState } from '../contracts/equipment'

export {
  getMountMoveSpeedBonusByTier,
  getMountTierDef,
  isMountMerchantTown,
  MAX_MOUNT_TIER,
  MOUNT_TIER_CATALOG,
  type MountTierDef,
}

function createDefaultMountState(): MountState {
  return { tier: 0, mountId: null }
}

export function resolveMountState(slice: Pick<EquipmentSlice, 'mountState'> | undefined): MountState {
  const raw = slice?.mountState
  if (!raw || !Number.isInteger(raw.tier) || raw.tier <= 0) {
    return createDefaultMountState()
  }
  const clamped = Math.max(0, Math.min(MAX_MOUNT_TIER, raw.tier))
  const def = getMountTierDef(clamped)
  return def ? { tier: def.tier, mountId: def.mountId } : createDefaultMountState()
}

export function getNextMountUpgradeDef(slice: Pick<EquipmentSlice, 'mountState'> | undefined): MountTierDef | null {
  const cur = resolveMountState(slice)
  if (cur.tier >= MAX_MOUNT_TIER) return null
  return getMountTierDef(cur.tier + 1)
}

export interface UpgradeMountLinearResult {
  readonly ok: boolean
  readonly reason?: 'max_mount_tier' | 'insufficient_silver' | 'insufficient_materials'
  readonly mountState?: MountState
  readonly tierDef?: MountTierDef
  readonly missingMaterialId?: string
  readonly silverSpent?: number
}

export function upgradeMountLinear(slice: EquipmentSlice): UpgradeMountLinearResult {
  const current = resolveMountState(slice)
  if (current.tier >= MAX_MOUNT_TIER) {
    return { ok: false, reason: 'max_mount_tier' }
  }
  const nextDef = getMountTierDef(current.tier + 1)
  if (!nextDef) {
    return { ok: false, reason: 'max_mount_tier' }
  }
  if (slice.silver < nextDef.silverCost) {
    return { ok: false, reason: 'insufficient_silver' }
  }
  for (const [matId, required] of Object.entries(nextDef.materialCosts)) {
    if ((slice.materials[matId] ?? 0) < required) {
      return { ok: false, reason: 'insufficient_materials', missingMaterialId: matId }
    }
  }

  slice.silver -= nextDef.silverCost
  for (const [matId, required] of Object.entries(nextDef.materialCosts)) {
    slice.materials[matId] = Math.max(0, (slice.materials[matId] ?? 0) - required)
  }
  const nextState: MountState = { tier: nextDef.tier, mountId: nextDef.mountId }
  slice.mountState = nextState
  return {
    ok: true,
    mountState: { ...nextState },
    tierDef: nextDef,
    silverSpent: nextDef.silverCost,
  }
}
