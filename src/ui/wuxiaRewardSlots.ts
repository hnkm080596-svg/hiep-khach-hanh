// Shared octagonal SlotView reward & material visual resolver for Giang Ho Chi, Bi Canh, and Cho Ky Gui.

import {
  PRECIOUS_MINERAL_BY_ID,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import type { PendingOfferRewards } from '@/core/contracts/dungeonReward'
import type { EquipmentRarity, EquipmentSlotId } from '@/core/contracts/equipment'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import type { WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import {
  resolveEquipmentItemIconUrl,
  resolveItemIconUrlById,
} from '@/ui/wuxiaItemIcons'
import {
  WUXIA_VO_HOC_SEAL,
  wuxiaControlUrl,
  wuxiaIconUrl,
  wuxiaSealIconUrl,
} from './wuxiaChrome'

export function resolveWeaponSlotArtUrl(
  slotId: EquipmentSlotId | 'mount',
  weaponType?: WeaponQualificationKey | string,
  templateId?: string,
  tierIndex?: number,
): string {
  return resolveEquipmentItemIconUrl(slotId, weaponType, templateId, tierIndex)
}

export interface RewardSlotEntry {
  readonly key: string
  readonly icon: string
  readonly rarity: EquipmentRarity
  readonly count: number | string
  readonly label: string
  readonly description: string
}

type TranslateFn = (key: string, params?: Record<string, string | number>) => string
type HasKeyFn = (key: string) => boolean

const SILVER_ICON = wuxiaControlUrl('resource-coin-v1')
const INSIGHT_ICON = wuxiaSealIconUrl('tam-dac')
const COMBAT_EXP_ICON = wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL)
const ESSENCE_ICON = wuxiaControlUrl('resource-essence-v1')
const CRYSTAL_ICON = wuxiaControlUrl('resource-crystal-v1')
const JADE_ICON = wuxiaControlUrl('resource-jade-v1')
const TO_TAM_ICON = wuxiaControlUrl('icon-to-tam-v1')
const OUTFIT_ICON = wuxiaControlUrl('equipment-slot-armor-v1')
const TITLE_ICON = wuxiaIconUrl('realm')
const PASSIVE_ICON = wuxiaIconUrl('technique')
const MARKET_ICON = wuxiaIconUrl('vendor')

export function resolveMaterialSlotVisual(matId: string): {
  readonly icon: string
  readonly rarity: EquipmentRarity
} {
  const painted = resolveItemIconUrlById(matId)
  if (matId.startsWith('bp_mw_')) {
    return {
      icon: painted ?? CRYSTAL_ICON,
      rarity: matId.includes('bang_tam') || matId.includes('thien_cong') ? 'legendary' : 'epic',
    }
  }
  if (matId.startsWith('bp_basic_')) {
    return { icon: painted ?? JADE_ICON, rarity: 'uncommon' }
  }
  if (matId in PRECIOUS_MINERAL_BY_ID) {
    const mineral = PRECIOUS_MINERAL_BY_ID[matId]!
    return {
      icon: painted ?? CRYSTAL_ICON,
      rarity: mineral.grantsHeavyCritSource || mineral.mineralId === 'thanh_ngoc_tuy' ? 'epic' : 'rare',
    }
  }
  if (/thien_tinh|tinh_hoa|huyen_thiet|bao_thach|than_binh/.test(matId)) {
    return { icon: painted ?? CRYSTAL_ICON, rarity: 'epic' }
  }
  if (/hoa|huyet|tuu|dan|hoan|duong/.test(matId)) {
    return { icon: painted ?? ESSENCE_ICON, rarity: 'rare' }
  }
  if (matId === 'to_tam' || matId.includes('to_tam')) {
    return { icon: painted ?? TO_TAM_ICON, rarity: 'uncommon' }
  }
  if (/thao|duoc|tra|ngoc|linh|sinh|tu_hai/.test(matId)) {
    return { icon: painted ?? JADE_ICON, rarity: 'uncommon' }
  }
  return { icon: painted ?? CRYSTAL_ICON, rarity: 'uncommon' }
}

function appendQuestProfessionSlot(
  slots: RewardSlotEntry[],
  rewards: WuxiaRewardBundle,
  t: TranslateFn,
  te: HasKeyFn,
): void {
  if (rewards.sixArtExp && rewards.sixArtExpKey) {
    const artKey = `homestead.sixArtsNames.${rewards.sixArtExpKey}`
    const artName = te(artKey) ? t(artKey) : t('jianghu.rewards.profExp')
    slots.push({
      key: `sixArtExp_${rewards.sixArtExpKey}`,
      icon: JADE_ICON,
      rarity: 'uncommon',
      count: rewards.sixArtExp,
      label: artName,
      description: `+${rewards.sixArtExp} ${artName}`,
    })
    return
  }
  if (rewards.professionExp) {
    const lbl = t('jianghu.rewards.profExp')
    slots.push({
      key: 'profExp',
      icon: JADE_ICON,
      rarity: 'uncommon',
      count: rewards.professionExp,
      label: lbl,
      description: `+${rewards.professionExp} ${lbl}`,
    })
  }
}

function appendQuestMaterialsAndUnlocks(
  slots: RewardSlotEntry[],
  rewards: WuxiaRewardBundle,
  t: TranslateFn,
  te: HasKeyFn,
): void {
  if (rewards.materials) {
    for (const [matId, qty] of Object.entries(rewards.materials)) {
      if (qty <= 0) continue
      const matKey = `materials.${matId}`
      const matName = te(matKey) ? t(matKey) : matId
      const visual = resolveMaterialSlotVisual(matId)
      slots.push({
        key: `mat_${matId}`,
        icon: visual.icon,
        rarity: visual.rarity,
        count: qty,
        label: matName,
        description: `${matName} \u00d7${qty}`,
      })
    }
  }
  if (rewards.passiveId) {
    const pKey = `passives.${rewards.passiveId}.name`
    const pName = te(pKey) ? t(pKey) : rewards.passiveId
    slots.push({
      key: `passive_${rewards.passiveId}`,
      icon: PASSIVE_ICON,
      rarity: 'epic',
      count: 1,
      label: pName,
      description: `${t('jianghu.rewards.passivePrefix')}: ${pName}`,
    })
  }
  if (rewards.titleId) {
    const titleKey = `titles.${rewards.titleId}.name`
    const titleName = te(titleKey) ? t(titleKey) : rewards.titleId
    slots.push({
      key: `title_${rewards.titleId}`,
      icon: TITLE_ICON,
      rarity: 'legendary',
      count: 1,
      label: titleName,
      description: `${t('jianghu.rewards.titlePrefix')}: ${titleName}`,
    })
  }
  if (rewards.marketSlotBonusDelta) {
    const lbl = t('jianghu.rewards.marketSlots')
    slots.push({
      key: 'marketSlots',
      icon: MARKET_ICON,
      rarity: 'epic',
      count: `+${rewards.marketSlotBonusDelta}`,
      label: lbl,
      description: `+${rewards.marketSlotBonusDelta} ${lbl}`,
    })
  }
}

export function buildQuestRewardSlots(
  rewards: WuxiaRewardBundle,
  t: TranslateFn,
  te: HasKeyFn,
): readonly RewardSlotEntry[] {
  const slots: RewardSlotEntry[] = []
  if (rewards.silver) {
    const lbl = t('jianghu.rewards.silver')
    slots.push({
      key: 'silver',
      icon: SILVER_ICON,
      rarity: 'common',
      count: rewards.silver,
      label: lbl,
      description: `+${rewards.silver} ${lbl}`,
    })
  }
  if (rewards.insightCurrent) {
    const lbl = t('jianghu.rewards.insight')
    slots.push({
      key: 'insight',
      icon: INSIGHT_ICON,
      rarity: 'uncommon',
      count: rewards.insightCurrent,
      label: lbl,
      description: `+${rewards.insightCurrent} ${lbl}`,
    })
  }
  if (rewards.combatExp) {
    const lbl = t('jianghu.rewards.combatExp')
    slots.push({
      key: 'combatExp',
      icon: COMBAT_EXP_ICON,
      rarity: 'rare',
      count: rewards.combatExp,
      label: lbl,
      description: `+${rewards.combatExp} ${lbl}`,
    })
  }
  appendQuestProfessionSlot(slots, rewards, t, te)
  if (rewards.outfitTokens) {
    const lbl = t('jianghu.rewards.outfitTokens')
    slots.push({
      key: 'outfitTokens',
      icon: OUTFIT_ICON,
      rarity: 'epic',
      count: rewards.outfitTokens,
      label: lbl,
      description: `+${rewards.outfitTokens} ${lbl}`,
    })
  }
  if (rewards.cosmeticSilk) {
    const lbl = t('jianghu.rewards.cosmeticSilk')
    slots.push({
      key: 'cosmeticSilk',
      icon: CRYSTAL_ICON,
      rarity: 'rare',
      count: rewards.cosmeticSilk,
      label: lbl,
      description: `+${rewards.cosmeticSilk} ${lbl}`,
    })
  }
  appendQuestMaterialsAndUnlocks(slots, rewards, t, te)
  return slots
}

export function buildDungeonRewardSlots(
  rewards: PendingOfferRewards,
  t: TranslateFn,
  te: HasKeyFn,
): readonly RewardSlotEntry[] {
  const slots: RewardSlotEntry[] = []
  if (rewards.silver > 0) {
    const lbl = t('jianghu.rewards.silver')
    slots.push({
      key: 'silver',
      icon: SILVER_ICON,
      rarity: 'common',
      count: rewards.silver,
      label: lbl,
      description: `+${rewards.silver} ${lbl}`,
    })
  }
  if (rewards.combatExp > 0) {
    const lbl = t('jianghu.rewards.combatExp')
    slots.push({
      key: 'combatExp',
      icon: COMBAT_EXP_ICON,
      rarity: 'uncommon',
      count: rewards.combatExp,
      label: lbl,
      description: `+${rewards.combatExp} ${lbl}`,
    })
  }
  if (rewards.outfitTokens > 0) {
    const lbl = t('jianghu.rewards.outfitTokens')
    slots.push({
      key: 'outfitTokens',
      icon: OUTFIT_ICON,
      rarity: 'epic',
      count: rewards.outfitTokens,
      label: lbl,
      description: `+${rewards.outfitTokens} ${lbl}`,
    })
  }
  for (const [matId, qty] of Object.entries(rewards.materials)) {
    if (qty <= 0) continue
    const matKey = `materials.${matId}`
    const bpKey = `equipment.blueprints.${matId}.name`
    const minKey = `equipment.minerals.${matId}.name`
    const matName = te(matKey) ? t(matKey) : te(bpKey) ? t(bpKey) : te(minKey) ? t(minKey) : matId
    const visual = resolveMaterialSlotVisual(matId)
    slots.push({
      key: `mat_${matId}`,
      icon: visual.icon,
      rarity: visual.rarity,
      count: qty,
      label: matName,
      description: `${matName} ×${qty}`,
    })
  }
  return slots
}
