// Pure M2 panel action dispatcher routing UI intents into SessionCoordinator commands.

import type { EquipmentSlotId } from '@/core/contracts/equipment'
import {
  MAX_EQUIPPED_TALENTS,
  type CombatHeartMethodDef,
  type NguCanTrainingGameId,
  type ProfessionHeartMethodDef,
  type ProgressionSlice,
  type SharedPassiveDef,
} from '@/core/contracts/progression'
import type { SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  EIGHT_MERIDIANS,
  FIVE_ORGANS_LIST,
  FIVE_ORGANS_MAX_GRADE,
} from '@/data/body/bodyProgressionCatalog'
import { getSharedPassiveById } from '@/data/heart-methods/heartMethodsCatalog'

export type BodyChapterKey = 'body_refinement' | 'meridians' | 'nine_turns_qi' | 'five_organs'

export type M2PanelAction =
  | { readonly kind: 'equip_cultivation'; readonly methodId: string }
  | { readonly kind: 'equip_combat'; readonly kitId: string }
  | { readonly kind: 'upgrade_combat_level' }
  | {
      readonly kind: 'upgrade_node'
      readonly slotKind: 'combat' | 'profession'
      readonly techniqueId: string
      readonly nodeId: string
    }
  | {
      readonly kind: 'respec_nodes'
      readonly slotKind: 'combat' | 'profession'
      readonly techniqueId: string
    }
  | { readonly kind: 'toggle_passive'; readonly passiveId: string }
  | { readonly kind: 'equip_profession'; readonly methodId: string }
  | { readonly kind: 'toggle_quan_the'; readonly enabled: boolean }
  | { readonly kind: 'advance_body_chapter'; readonly chapter: BodyChapterKey }
  | { readonly kind: 'advance_hidden_trial' }
  | { readonly kind: 'complete_training_game'; readonly gameId: NguCanTrainingGameId }
  | { readonly kind: 'roll_starter_talent' }
  | { readonly kind: 'choose_talent'; readonly talentId: string }
  | { readonly kind: 'enhance_slot'; readonly slotId: EquipmentSlotId }
  | { readonly kind: 'unequip_slot'; readonly slotId: EquipmentSlotId }
  | { readonly kind: 'equip_item'; readonly instanceId: string }
  | { readonly kind: 'wash_item'; readonly instanceId: string }
  | { readonly kind: 'refine_item'; readonly instanceId: string }
  | { readonly kind: 'dissolve_item'; readonly instanceId: string }
  | { readonly kind: 'socket_slot_gem'; readonly slotId: EquipmentSlotId; readonly gemId: string }
  | { readonly kind: 'unsocket_slot_gem'; readonly slotId: EquipmentSlotId }
  | { readonly kind: 'buy_merchant_entry'; readonly entryId: string }

const MS_PER_DAY = 86_400_000
const DAYS_PER_WEEK = 7
const MONDAY_EPOCH_OFFSET_DAYS = 3

// Compute Monday-anchored UTC week cooldown days matching HeartMethodSystem rules.
export function computeProfessionCooldownDaysLeft(
  progression: ProgressionSlice | null | undefined,
  wallNowMs: number,
): number {
  if (!progression?.equippedHeartMethods.professionId) return 0
  const safeMs = Number.isFinite(wallNowMs) && wallNowMs >= 0 ? wallNowMs : 0
  const utcDays = Math.floor(safeMs / MS_PER_DAY)
  const currentWeekBucket = Math.floor((utcDays + MONDAY_EPOCH_OFFSET_DAYS) / DAYS_PER_WEEK)
  if (progression.lastProfessionSwitchWeekBucket < currentWeekBucket) return 0
  const nextUtcDays = (currentWeekBucket + 1) * DAYS_PER_WEEK - MONDAY_EPOCH_OFFSET_DAYS
  const nextWeekMs = Math.max(safeMs, nextUtcDays * MS_PER_DAY)
  return Math.max(1, Math.ceil((nextWeekMs - safeMs) / MS_PER_DAY))
}

export function collectAvailablePassives(
  progression: ProgressionSlice | null | undefined,
  combatDefs: readonly CombatHeartMethodDef[],
  professionDefs: readonly ProfessionHeartMethodDef[],
): readonly SharedPassiveDef[] {
  const seen = new Map<string, SharedPassiveDef>()
  const addId = (passiveId: string | undefined) => {
    if (!passiveId || seen.has(passiveId)) return
    const def = getSharedPassiveById(passiveId)
    if (def) seen.set(passiveId, def)
  }
  if (progression) {
    for (const id of progression.unlockedPassiveIds) addId(id)
    for (const id of progression.equippedPassiveIds) addId(id)
  }
  for (const kit of combatDefs) {
    for (const node of kit.nodes) addId(node.unlocksPassiveId)
  }
  for (const prof of professionDefs) {
    for (const node of prof.nodes) addId(node.unlocksPassiveId)
  }
  return [...seen.values()]
}

function advanceBodyChapterStep(
  coordinator: SessionCoordinator,
  progression: ProgressionSlice | undefined,
  chapter: BodyChapterKey,
): boolean {
  if (chapter === 'body_refinement') {
    return coordinator.advanceBodyRefinement().ok
  }
  if (chapter === 'nine_turns_qi') {
    return coordinator.advanceNineTurns().ok
  }
  if (chapter === 'meridians') {
    const unlocked = progression?.bodyChapters.unlockedMeridianIds ?? []
    const nextMeridian = EIGHT_MERIDIANS.find((m) => !unlocked.includes(m.meridianId))
    return nextMeridian ? coordinator.unlockBodyMeridian(nextMeridian.meridianId).ok : false
  }
  const organsProgress = progression?.bodyChapters.fiveOrgansProgress ?? {}
  const nextOrgan = FIVE_ORGANS_LIST.find(
    (organ) => (organsProgress[organ.organId] ?? 0) < FIVE_ORGANS_MAX_GRADE,
  )
  return nextOrgan ? coordinator.upgradeFiveOrgan(nextOrgan.organId).ok : false
}

function dispatchHeartMethodAction(
  coordinator: SessionCoordinator,
  slices: SaveV1SlicesBundle,
  action: M2PanelAction,
): boolean | null {
  switch (action.kind) {
    case 'equip_cultivation':
      return coordinator.equipCultivationMethod(action.methodId).ok
    case 'equip_combat':
      return coordinator.equipCombatBox(action.kitId).ok
    case 'upgrade_combat_level':
      return coordinator.upgradeCombatBoxLevel(slices.combat.equippedCombatKitId).ok
    case 'upgrade_node':
      return coordinator.upgradeHeartMethodNode(action.slotKind, action.techniqueId, action.nodeId).ok
    case 'respec_nodes':
      return coordinator.respecHeartMethodNodes(action.slotKind, action.techniqueId).ok
    case 'toggle_passive': {
      const equipped = slices.progression?.equippedPassiveIds.includes(action.passiveId) ?? false
      return equipped
        ? coordinator.unequipPassive(action.passiveId).ok
        : coordinator.equipPassive(action.passiveId).ok
    }
    case 'equip_profession':
      return coordinator.switchProfessionMethod(action.methodId).ok
    default:
      return null
  }
}

function dispatchProgressionAction(
  coordinator: SessionCoordinator,
  slices: SaveV1SlicesBundle,
  action: M2PanelAction,
): boolean | null {
  switch (action.kind) {
    case 'toggle_quan_the':
      return coordinator.toggleQuanThe(action.enabled)
    case 'advance_body_chapter':
      return advanceBodyChapterStep(coordinator, slices.progression, action.chapter)
    case 'advance_hidden_trial':
      return coordinator.advanceHiddenBodyTrial(slices.player.realmId).ok
    case 'complete_training_game':
      return coordinator.runNguCanTraining(action.gameId, true).status === 'awarded'
    case 'roll_starter_talent':
      return coordinator.rollStarterTalentDraft() !== null
    case 'choose_talent': {
      const selectedCount = slices.progression?.selectedTalentIds.length ?? 0
      const replaceIdx = selectedCount >= MAX_EQUIPPED_TALENTS ? 0 : undefined
      return coordinator.pickBreakthroughTalent(action.talentId, replaceIdx)
    }
    default:
      return null
  }
}

export function executeM2PanelAction(
  coordinator: SessionCoordinator,
  action: M2PanelAction,
  nextItemSeq: number,
): boolean {
  const slices = coordinator.getDetachedSlices()
  const hmResult = dispatchHeartMethodAction(coordinator, slices, action)
  if (hmResult !== null) return hmResult

  const progResult = dispatchProgressionAction(coordinator, slices, action)
  if (progResult !== null) return progResult

  switch (action.kind) {
    case 'enhance_slot':
      return coordinator.enhanceEquipmentSlot(action.slotId).ok
    case 'unequip_slot':
      return coordinator.unequipEquipmentSlot(action.slotId).ok
    case 'equip_item':
      return coordinator.equipBagItem(action.instanceId).ok
    case 'wash_item':
      return coordinator.washEquipment(action.instanceId).ok
    case 'refine_item':
      return coordinator.refineEquipment(action.instanceId).ok
    case 'dissolve_item':
      return coordinator.dissolveEquipment(action.instanceId).ok
    case 'socket_slot_gem':
      return coordinator.socketGem(action.slotId, action.gemId).ok
    case 'unsocket_slot_gem':
      return coordinator.unsocketGem(action.slotId)
    case 'buy_merchant_entry': {
      const stamp = Math.floor(coordinator.timeAuthority.now())
      const instanceId = `merch_${action.entryId}_${stamp}_${nextItemSeq}`
      return coordinator.buyFromMerchant(action.entryId, instanceId).ok
    }
    default:
      return false
  }
}
