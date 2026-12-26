// Weapon qualification, active kit stance, and skill slot lock helpers for world combat casting.
// Split out of WorldCombatCastHelper to keep that file under the QA LOC gate.

import { COMBAT_HEART_METHODS, getCombatHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import { qualificationToWeaponMasteryKey, skillSlotIdToSlotKey } from '../combat/weaponKeyBridge'
import { evaluateRuntimeSkillCast, shouldCancelActiveCastOnWeaponChange } from '../combat/wuxiaCombatBridge'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import type { CombatSkillDef, HeroStanceVisualMode, SkillSlotId } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import { resolveArchetypeWeaponQualification } from '../stats/QualificationSystem'
import { buildCalloutVfxEvent, type PendingMultiHitStage } from './WorldCombatActionRules'
import type { WorldCombatM2Context } from './WorldCombatM2Bridge'
import type { PlayerActorState } from './WorldCombatPlayerOps'

const PURGED_LEGACY_WUXING_SKILLS: ReadonlySet<string> = new Set(['vo_mon_liem_hoa_chuong', 'vo_mon_lac_bo_than_phap', 'vo_mon_cuu_cung_chan_dia'])
function isValidEquippedLoadoutSkillId(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length > 0 && !raw.startsWith('empty_slot_') && !PURGED_LEGACY_WUXING_SKILLS.has(raw)
}

export function resolveEquippedWeaponKey(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null, skill?: CombatSkillDef): WeaponQualificationKey {
  if (skill) {
    const v3Entry = resolveV3MartialSkill(skill.skillId, m2Context?.sectRegistry)
    if (v3Entry && v3Entry.requiredWeaponTypes.length > 0) {
      const heldQual = resolveEquippedWeaponQualification(m2Context?.equipment, m2Context?.equipmentSuppressed)
      const heldMastery = qualificationToWeaponMasteryKey(heldQual)
      if (v3Entry.requiredWeaponTypes.includes('any') || v3Entry.requiredWeaponTypes.includes(heldMastery)) {
        return heldQual
      }
    }
    if (skill.weaponQualification) return skill.weaponQualification
  }
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification) : 'fist'
}

export function resolveActiveKitStanceVisualMode(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): HeroStanceVisualMode {
  const loadout = m2Context?.xinfaLoadout
  if (loadout && ('slot1' in loadout || 'slot2' in loadout || 'slot3' in loadout || 'slot4' in loadout)) {
    return 'standard'
  }
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit?.stanceVisualMode ?? 'standard'
}

export function resolveActiveCombatWeapon(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): WeaponQualificationKey {
  if (m2Context) {
    if (m2Context.equipmentSuppressed) return 'fist'
    if (m2Context.equipment.equipped.weapon) {
      return resolveEquippedWeaponQualification(m2Context.equipment, false)
    }
  }
  return resolveEquippedWeaponKey(combatSlice, m2Context)
}

function collectMissingLoadoutSlots(
  slotIds: readonly SkillSlotId[],
  loadout: WorldCombatM2Context['xinfaLoadout'],
): Set<SkillSlotId> {
  const locked = new Set<SkillSlotId>()
  for (const slotId of slotIds) {
    if (!isValidEquippedLoadoutSkillId(loadout?.[skillSlotIdToSlotKey(slotId)])) {
      locked.add(slotId)
    }
  }
  return locked
}

export function getLockedSlotsForActiveKit(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): ReadonlySet<SkillSlotId> {
  const loadout = m2Context?.xinfaLoadout
  // When V3 Xinfa loadout owns [2]/[3]/[4], empty slots always stay locked (even after joining a sect).
  if (loadout && ('slot2' in loadout || 'slot3' in loadout || 'slot4' in loadout)) {
    return collectMissingLoadoutSlots(['special', 'agile', 'ultimate'], loadout)
  }
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId)
  // Never unlock empty [2]/[3]/[4] slots automatically on sect join; require an explicitly equipped learned skill.
  if (kit?.lockedSlots && kit.lockedSlots.length > 0) {
    return collectMissingLoadoutSlots(kit.lockedSlots, loadout)
  }
  if (kit && loadout && m2Context?.xinfaLearnedSkillIds && m2Context.xinfaLearnedSkillIds.length > 0) {
    const learnedSet = new Set(m2Context.xinfaLearnedSkillIds)
    if (kit.skills.some((s) => learnedSet.has(s.skillId))) {
      return collectMissingLoadoutSlots(['auto', 'special', 'agile', 'ultimate'], loadout)
    }
  }
  return new Set<SkillSlotId>()
}

export function checkSkillSlotUnlockedAndNotify(input: {
  readonly player: PlayerActorState; readonly slotId: SkillSlotId; readonly lockedSlots: ReadonlySet<SkillSlotId>
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  if (!input.lockedSlots.has(input.slotId)) return true
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'slot_locked', labelText: 'Chưa trang bị chiêu thức ở ô này!', position: input.player.position, element: 'physical' }))
  }
  return false
}

export function checkSkillWeaponCompatibilityAndNotify(input: {
  readonly player: PlayerActorState; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null
  readonly skill: CombatSkillDef; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  const equippedWeapon = resolveEquippedWeaponQualification(input.m2Context?.equipment, input.m2Context?.equipmentSuppressed)
  const requiredWeapon = resolveEquippedWeaponKey(input.combatSlice, input.m2Context, input.skill)
  const castCheck = evaluateRuntimeSkillCast({
    slotId: input.skill.slotId,
    skill: input.skill,
    requiredWeapon,
    equippedWeapon,
    isSkillLearned: true,
    activeSectId: input.m2Context?.sect?.activeSectId ?? null,
    currentMp: Number.MAX_SAFE_INTEGER,
    mpCostReductionRate: 0,
    talentMpMultiplier: 1,
    cooldownRemainingSec: 0,
    isSilenced: false,
  })
  if (castCheck.blockReason !== 'wrong_weapon') {
    input.player.lastEquippedWeaponKey = equippedWeapon
    return true
  }
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'wrong_weapon', labelText: 'Binh khí không phù hợp!', position: input.player.position, element: 'physical' }))
  }
  return false
}

export function shouldCancelIncompatibleMidCast(
  player: PlayerActorState,
  combatSlice: CombatSlice,
  m2Context: WorldCombatM2Context | null,
  activeChannelSkill: CombatSkillDef | null,
  pendingMultiHitStages?: readonly PendingMultiHitStage[],
): boolean {
  const equippedWeapon = resolveEquippedWeaponQualification(m2Context?.equipment, m2Context?.equipmentSuppressed)
  if (player.lastEquippedWeaponKey === undefined) {
    player.lastEquippedWeaponKey = equippedWeapon
    return false
  }
  if (player.lastEquippedWeaponKey === equippedWeapon) return false
  player.lastEquippedWeaponKey = equippedWeapon
  const inFlightSkills: CombatSkillDef[] = []
  if (activeChannelSkill) inFlightSkills.push(activeChannelSkill)
  for (const item of pendingMultiHitStages ?? []) {
    if (!inFlightSkills.includes(item.skill)) inFlightSkills.push(item.skill)
  }
  for (const sk of inFlightSkills) {
    const requiredWeapon = resolveEquippedWeaponKey(combatSlice, m2Context, sk)
    if (shouldCancelActiveCastOnWeaponChange(requiredWeapon, equippedWeapon)) return true
  }
  if (player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) {
    return true
  }
  return false
}
