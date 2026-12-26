// Linear Mount Progression & Beast Steed Selection System at Ma Phu (v3.2 #17+).
// Strictly Tier 0 -> 1 -> ... -> 10 linear progression; mounts never enter StorageBag or dissolve.
// Players may freely switch active appearance (mountId) across any unlocked Warhorse or Jianghu Beast
// while retaining their highest unlocked tier moveSpeedBonus.

import {
  getMountCompanionDef,
  getMountMoveSpeedBonusByTier,
  getMountTierDef,
  isBeastMountSpecies,
  isMountMerchantTown,
  MAX_MOUNT_TIER,
  MOUNT_BEAST_CATALOG,
  MOUNT_TIER_CATALOG,
  resolveActiveMountCompanionDef,
  type MountCompanionDef,
  type MountSpeciesKind,
  type MountTierDef,
} from '../../data/equipment/mountCatalog'
import type { EquipmentSlice, MountState } from '../contracts/equipment'

export {
  getMountMoveSpeedBonusByTier,
  getMountTierDef,
  isBeastMountSpecies,
  isMountMerchantTown,
  MAX_MOUNT_TIER,
  MOUNT_BEAST_CATALOG,
  MOUNT_TIER_CATALOG,
  resolveActiveMountCompanionDef,
  type MountCompanionDef,
  type MountSpeciesKind,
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
  const activeCompanion = resolveActiveMountCompanionDef(clamped, raw.mountId)
  if (activeCompanion) {
    return { tier: clamped, mountId: activeCompanion.mountId }
  }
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

export interface SelectMountCompanionResult {
  readonly ok: boolean
  readonly reason?: 'no_mount_unlocked' | 'unknown_mount_id' | 'mount_tier_locked'
  readonly mountState?: MountState
  readonly companionDef?: MountCompanionDef
}

export function selectMountCompanion(
  slice: EquipmentSlice,
  targetMountId: string,
): SelectMountCompanionResult {
  const current = resolveMountState(slice)
  if (current.tier < 1) {
    return { ok: false, reason: 'no_mount_unlocked' }
  }
  const companion = getMountCompanionDef(targetMountId)
  if (!companion) {
    return { ok: false, reason: 'unknown_mount_id' }
  }
  if (companion.unlockTier > current.tier) {
    return { ok: false, reason: 'mount_tier_locked' }
  }
  const nextState: MountState = {
    tier: current.tier,
    mountId: companion.mountId,
  }
  slice.mountState = nextState
  return {
    ok: true,
    mountState: { ...nextState },
    companionDef: companion,
  }
}
