// Dedicated Gear Loadout Pages (Chien Bao Pho) and Blueprint-Gated Forging (Cong Tuong EXP)
// orchestration helpers keeping SessionCoordinator < 700 LOC.

import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import type { CombatEquipmentSlotId, EquipmentSlotId } from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { switchEquipmentPage, unlockEquipmentPage } from '../equipment/ChienBaoPhoSystem'
import { unlockBagSlot, unlockStorageSlot } from '../equipment/EquipmentBagPageSystem'
import {
  dissolveBagEquipment,
  enhanceEquipmentSlot,
  equipItemFromBag,
  refineEquipmentItem,
  unequipSlotToBag,
  washEquipmentSubAffixes,
} from '../equipment/EquipmentSystem'
import { executeRealEquipmentForge } from '../equipment/RealForgingSystem'
import {
  computeCraftGradeExpMultiplier,
  normalizeCraftMinigameGrade,
  type CraftMinigameGrade,
} from '../homestead/CraftMinigameGradePolicy'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import { syncEquipmentSilverToKernel, syncEquipmentToKernelV3 } from './SessionCoordinatorHelpers'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export function execSwitchEquipmentPage(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly pageIndex: number
  readonly inCombat: boolean
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const selfStats = resolveSessionSelfCultivatedStats(input.slices, input.kernel)
  const res = switchEquipmentPage(equipment, input.pageIndex, selfStats)
  if (res.ok) {
    syncEquipmentToKernelV3(input.kernel, input.slices)
  }
  return res
}

export function execUnlockEquipmentPage(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const selfStats = resolveSessionSelfCultivatedStats(input.slices, input.kernel)
  const res = unlockEquipmentPage(equipment, { genGu: selfStats.genGu, tiLi: selfStats.tiLi })
  if (res.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
    syncEquipmentToKernelV3(input.kernel, input.slices)
  }
  return res
}

export function execUnlockBagSlot(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const res = unlockBagSlot(equipment)
  if (res.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
  }
  return res
}

export function execUnlockStorageSlot(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const res = unlockStorageSlot(equipment)
  if (res.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
  }
  return res
}

export function execUnlockBagPage(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
}) {
  return execUnlockBagSlot(input)
}

export function execUnlockStoragePage(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
}) {
  return execUnlockStorageSlot(input)
}

export function execForgeEquipmentReal(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly blueprintId: string
  readonly slotId?: CombatEquipmentSlotId
  readonly weaponType?: WeaponQualificationKey
  readonly mineralId?: string
  readonly minigameGrade?: CraftMinigameGrade
  readonly instanceId: string
  readonly inCombat: boolean
  readonly rng: () => number
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const grade = normalizeCraftMinigameGrade(input.minigameGrade)
  const homesteadState = input.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const congTuongScore =
    homesteadState?.sixArts.cong_tuong.score ??
    input.slices.sixArtsHomestead?.sixArts.cong_tuong.score ??
    0
  const poolsState = input.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  const availableActivityEnergy =
    poolsState?.activityEnergy ?? input.slices.resourcePools?.activityEnergy ?? 360

  const forgeRes = executeRealEquipmentForge({
    slice: equipment,
    blueprintId: input.blueprintId,
    slotId: input.slotId,
    weaponType: input.weaponType,
    mineralId: input.mineralId,
    minigameGrade: grade,
    congTuongScore,
    availableActivityEnergy,
    instanceId: input.instanceId,
    rng: input.rng,
  })
  if (!forgeRes.ok || !forgeRes.item || !forgeRes.recipe) {
    return forgeRes
  }

  syncEquipmentSilverToKernel(input.kernel, input.slices)

  const scaledBaseExp = Math.round(forgeRes.recipe.congTuongExpGain * computeCraftGradeExpMultiplier(grade))
  let congTuongExpAwarded = scaledBaseExp
  let newCongTuongScore = congTuongScore
  if (input.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
    const craftOutcome = input.kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_six_art_craft',
      payload: {
        artKey: 'cong_tuong',
        targetRealmId: forgeRes.recipe.realmId,
        activityEnergyCost: forgeRes.recipe.activityEnergyCost,
        status: 'awarded',
        baseExpGain: scaledBaseExp,
      },
    })
    if (craftOutcome.ok && typeof craftOutcome.data?.newScore === 'number') {
      newCongTuongScore = craftOutcome.data.newScore
    }
    if (craftOutcome.ok && typeof craftOutcome.data?.gainedExp === 'number') {
      congTuongExpAwarded = craftOutcome.data.gainedExp
    } else if (!craftOutcome.ok) {
      congTuongExpAwarded = 0
    }
  }

  input.kernel.emitEvent('forge:equipment_crafted', {
    artKey: 'cong_tuong',
    slotId: forgeRes.item.slotId,
    realmId: forgeRes.recipe.realmId,
    rarity: forgeRes.item.rarity,
    blueprintId: forgeRes.item.blueprintId ?? null,
    tierOrigin: forgeRes.item.tierOrigin ?? 'basic_blueprint',
    minigameGrade: grade,
    instanceId: forgeRes.item.instanceId,
    expGained: congTuongExpAwarded,
    newScore: newCongTuongScore,
  })

  return {
    ...forgeRes,
    congTuongExpAwarded,
    newCongTuongScore,
    minigameGrade: grade,
  }
}

export function execEquipmentSlotMutation(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
  readonly kind: 'equip' | 'unequip' | 'enhance'
  readonly instanceId?: string
  readonly slotId?: EquipmentSlotId
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const homesteadState = input.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const congTuongScore =
    homesteadState?.sixArts.cong_tuong.score ??
    input.slices.sixArtsHomestead?.sixArts.cong_tuong.score ??
    0
  let result: ReturnType<typeof equipItemFromBag> | ReturnType<typeof unequipSlotToBag> | ReturnType<typeof enhanceEquipmentSlot>
  switch (input.kind) {
    case 'equip': {
      const selfStats = resolveSessionSelfCultivatedStats(input.slices, input.kernel)
      result = equipItemFromBag(equipment, input.instanceId ?? '', selfStats)
      break
    }
    case 'unequip':
      result = unequipSlotToBag(equipment, input.slotId ?? 'weapon')
      break
    case 'enhance':
      result = enhanceEquipmentSlot(equipment, input.slotId ?? 'weapon', { congTuongScore })
      break
  }
  if (result.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
    syncEquipmentToKernelV3(input.kernel, input.slices)
  }
  return result
}

export function execPostForgeMutation(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat?: boolean
  readonly nowMs: number
  readonly rng: () => number
  readonly kind: 'wash' | 'refine' | 'dissolve'
  readonly instanceId: string
  readonly lockedIndices?: readonly number[]
  readonly commitImmediately?: boolean
}) {
  if (input.inCombat) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const homesteadState = input.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const congTuongScore =
    homesteadState?.sixArts.cong_tuong.score ??
    input.slices.sixArtsHomestead?.sixArts.cong_tuong.score ??
    0
  if (input.kind === 'wash') {
    const res = washEquipmentSubAffixes(equipment, input.instanceId, input.rng, {
      lockedIndices: input.lockedIndices,
      commitImmediately: input.commitImmediately,
      congTuongScore,
      nowMs: input.nowMs,
    })
    if (res.ok) {
      syncEquipmentSilverToKernel(input.kernel, input.slices)
      syncEquipmentToKernelV3(input.kernel, input.slices)
    }
    return res
  }
  if (input.kind === 'refine') {
    const res = refineEquipmentItem(equipment, input.instanceId, {
      congTuongScore,
      rng: input.rng,
    })
    if (res.ok) {
      syncEquipmentSilverToKernel(input.kernel, input.slices)
      syncEquipmentToKernelV3(input.kernel, input.slices)
    }
    return res
  }
  const { professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs)
  const selfStats = resolveSessionSelfCultivatedStats(input.slices, input.kernel)
  const res = dissolveBagEquipment(equipment, input.instanceId, {
    ledger: professionEconomy.silverLedger,
    economySlice: professionEconomy,
    selfLucCanSum: selfStats.lucCanSum,
    nowMs: input.nowMs,
    congTuongScore,
  })
  if (res.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
  }
  return res
}
