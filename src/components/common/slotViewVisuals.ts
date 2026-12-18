// Quality tier visuals, ornament masks, and storage artwork resolution for SlotView (Owner 19).
import type { EquipmentRarity } from '@/core/contracts/equipment'
import type { StorageStackCell } from '@/core/equipment/InventoryBagCatalog'
import { wuxiaControlUrl, wuxiaIconUrl } from '@/ui/wuxiaChrome'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'

export type SlotVariant = 'item' | 'equipment' | 'bag' | 'socket'
export type SlotAuraTier = 'none' | 'soft' | 'beam' | 'mythic'

export interface SlotRarityVisual {
  readonly color: string
  readonly bgTint: string
  readonly glow: string
  readonly auraTier: SlotAuraTier
}

const SLOT_RARITY_VISUALS: Readonly<Record<EquipmentRarity, SlotRarityVisual>> = {
  common: {
    color: '#b8ae97',
    bgTint: 'rgba(26, 30, 26, 0.86)',
    glow: 'rgba(184, 174, 151, 0.22)',
    auraTier: 'none',
  },
  uncommon: {
    color: '#64c27d',
    bgTint: 'rgba(19, 36, 26, 0.88)',
    glow: 'rgba(100, 194, 125, 0.34)',
    auraTier: 'soft',
  },
  rare: {
    color: '#63b3ed',
    bgTint: 'rgba(16, 30, 44, 0.9)',
    glow: 'rgba(99, 179, 237, 0.45)',
    auraTier: 'beam',
  },
  epic: {
    color: '#b784f5',
    bgTint: 'rgba(34, 21, 48, 0.92)',
    glow: 'rgba(183, 132, 245, 0.54)',
    auraTier: 'beam',
  },
  legendary: {
    color: '#f0c45a',
    bgTint: 'rgba(46, 33, 14, 0.94)',
    glow: 'rgba(240, 196, 90, 0.65)',
    auraTier: 'mythic',
  },
}

function resolveSlotFrameAssets(
  variant: SlotVariant,
  round = false,
): {
  readonly frameUrl: string
  readonly ornamentMaskUrl: string
} {
  if (round) {
    return {
      frameUrl: wuxiaControlUrl('equipment-circle-frame-v1'),
      ornamentMaskUrl: wuxiaControlUrl('equipment-socket-v2-ornament-mask'),
    }
  }
  if (variant === 'socket') {
    return {
      frameUrl: wuxiaControlUrl('equipment-socket-v2'),
      ornamentMaskUrl: wuxiaControlUrl('equipment-socket-v2-ornament-mask'),
    }
  }
  return {
    frameUrl: wuxiaControlUrl('item-slot-v2'),
    ornamentMaskUrl: wuxiaControlUrl('item-slot-v2-ornament-mask'),
  }
}

export function resolveSlotStyleVars(
  variant: SlotVariant,
  rarity?: EquipmentRarity,
  round = false,
): Readonly<Record<string, string>> {
  const assets = resolveSlotFrameAssets(variant, round)
  const vis = rarity ? SLOT_RARITY_VISUALS[rarity] : null
  const vars: Record<string, string> = {
    '--slot-frame-url': `url('${assets.frameUrl}')`,
    '--slot-ornament-mask': `url('${assets.ornamentMaskUrl}')`,
  }
  if (vis) {
    vars['--slot-rarity-color'] = vis.color
    vars['--slot-rarity-bg'] = vis.bgTint
    vars['--slot-rarity-glow'] = vis.glow
  }
  return vars
}

export function resolveSlotAuraTier(rarity?: EquipmentRarity, empty?: boolean): SlotAuraTier {
  if (empty || !rarity) return 'none'
  return SLOT_RARITY_VISUALS[rarity].auraTier
}

export function resolveStorageCellIconUrl(cell: StorageStackCell): string {
  const resolved = resolveItemIconUrlById(cell.itemId)
  if (resolved) return resolved
  if (cell.meta.iconPath) return cell.meta.iconPath
  const id = cell.itemId.toLowerCase()
  if (cell.meta.category === 'mineral') return wuxiaControlUrl('resource-crystal-v1')
  if (cell.meta.category === 'blueprint') return wuxiaControlUrl('resource-jade-v1')
  if (cell.meta.category === 'elixir' || id.includes('ngoc_lo') || id.includes('lo')) {
    return wuxiaControlUrl('resource-crystal-v1')
  }
  if (cell.meta.category === 'pill' || id.includes('dan')) return wuxiaIconUrl('alchemy')
  if (cell.meta.category === 'food_tea_wine') return wuxiaControlUrl('resource-essence-v1')
  if (cell.meta.category === 'ore' || id.includes('quang') || id.includes('thiet')) return wuxiaIconUrl('forge')
  if (cell.meta.category === 'herb' || id.includes('thao') || id.includes('chi')) return wuxiaIconUrl('alchemy')
  if (cell.meta.category === 'wood' || id.includes('moc')) return wuxiaIconUrl('production')
  if (id.includes('bac') || id.includes('coin')) return wuxiaControlUrl('resource-coin-v1')
  return wuxiaIconUrl('inventory')
}
