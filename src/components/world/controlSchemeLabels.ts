// Pure helper mapping ControlSchemeId to concise HUD and Vo Hoc hotkey badges & stamina defaults.

import type { ControlSchemeId, SkillSlotId } from '@/core/contracts/combat'
import type { WorldSkillSlotHudState } from '@/core/contracts/worldRuntime'
import type { XinfaStaminaSpec } from '@/core/xinfa/XinfaContracts'
import type { V3MartialSkillEntry } from '@/data/xinfa/v3MartialSkillsCatalog'
import { resolveBespokeSkillIconName } from '@/ui/wuxiaChrome'

export interface SlotControlBadge {
  readonly shortKey: string
  readonly fullLabel: string
}

export interface ControlSchemeBadges {
  readonly slot1: SlotControlBadge
  readonly slot2: SlotControlBadge
  readonly slot3: SlotControlBadge
  readonly slot4: SlotControlBadge
  readonly targetCycle: string
  readonly dockToggle: string
}

const MOUSE_KEYBOARD_BADGES: ControlSchemeBadges = {
  slot1: { shortKey: '1', fullLabel: 'LMB / 1' },
  slot2: { shortKey: '2', fullLabel: '2' },
  slot3: { shortKey: 'Space', fullLabel: 'Space' },
  slot4: { shortKey: 'R', fullLabel: '4 / R' },
  targetCycle: 'T',
  dockToggle: 'Tab',
}

const KEYBOARD_ONLY_BADGES: ControlSchemeBadges = {
  slot1: { shortKey: '1/U', fullLabel: '1 / U' },
  slot2: { shortKey: '2/I', fullLabel: '2 / I' },
  slot3: { shortKey: 'Space', fullLabel: 'Space / O' },
  slot4: { shortKey: '4/P', fullLabel: '4 / P' },
  targetCycle: 'T',
  dockToggle: 'Tab',
}

function getControlSchemeBadges(scheme: ControlSchemeId = 'mouse_keyboard'): ControlSchemeBadges {
  return scheme === 'keyboard_only' ? KEYBOARD_ONLY_BADGES : MOUSE_KEYBOARD_BADGES
}

function getSlotBadgeBySkillSlotId(
  slotId: SkillSlotId,
  scheme: ControlSchemeId = 'mouse_keyboard',
): SlotControlBadge {
  const map = getControlSchemeBadges(scheme)
  if (slotId === 'auto') return map.slot1
  if (slotId === 'special') return map.slot2
  if (slotId === 'agile') return map.slot3
  return map.slot4
}

export function resolveHudSlotFullLabel(
  slot: WorldSkillSlotHudState | null,
  slotId: SkillSlotId,
  scheme: ControlSchemeId = 'mouse_keyboard',
): string {
  const badge = getSlotBadgeBySkillSlotId(slotId, scheme)
  if (scheme === 'keyboard_only') return badge.fullLabel
  return badge.fullLabel || slot?.keyLabel || badge.shortKey
}

const ELEMENT_ICON_MAP: Readonly<Record<string, string>> = {
  metal: 'sword_slash',
  wood: 'poison_palm',
  water: 'music_wave',
  fire: 'fist_burst',
  earth: 'palm_heavy',
}

const SKILL_KEYWORD_ICONS: ReadonlyArray<readonly [string, string]> = [
  ['doc', 'poison_palm'],
  ['co_thu', 'poison_palm'],
  ['kiem', 'sword_slash'],
  ['vo_dang', 'sword_slash'],
  ['sword', 'sword_slash'],
  ['dao', 'blade_cleave'],
  ['tram', 'blade_cleave'],
  ['blade', 'blade_cleave'],
  ['tieu', 'music_wave'],
  ['cam', 'music_wave'],
  ['dao_hoa', 'music_wave'],
  ['nhac', 'music_wave'],
]

function resolveSkillIconFromKeywords(sid: string, slotId: SkillSlotId): string | null {
  for (const [token, icon] of SKILL_KEYWORD_ICONS) {
    if (sid.includes(token)) return icon
  }
  if (slotId === 'agile' || sid.includes('bo') || sid.includes('than_phap')) return 'agile_step'
  if (slotId === 'ultimate' || sid.includes('tran') || sid.includes('cuu')) return 'ultimate_seal'
  if (sid.includes('chuong') || sid.includes('palm')) return 'palm_heavy'
  if (sid.includes('quyen') || sid.includes('fist')) {
    return slotId === 'special' ? 'fist_burst' : 'fist_basic'
  }
  return null
}

type V3SkillIconInput = Pick<
  V3MartialSkillEntry,
  'slotRole' | 'skillTier' | 'weaponQualification' | 'pianxiangType' | 'damageType'
> & {
  readonly skillId?: string
}

export function resolveV3SkillIconName(entry: V3SkillIconInput): string {
  const bespoke = resolveBespokeSkillIconName(entry.skillId)
  if (bespoke) return bespoke
  if (entry.slotRole === 'slot3') return 'agile_step'
  if (entry.skillTier === 'tran') return entry.weaponQualification === 'hidden_flute' ? 'music_wave' : 'ultimate_seal'
  if (entry.weaponQualification === 'sword') return 'sword_slash'
  if (entry.weaponQualification === 'saber' || entry.weaponQualification === 'spear_staff') return 'blade_cleave'
  if (entry.weaponQualification === 'hidden_flute') return 'music_wave'
  if (entry.pianxiangType === 'du') return 'poison_palm'
  if (entry.skillTier === 'tuyet') return entry.damageType === 'internal' ? 'palm_heavy' : 'fist_burst'
  return 'fist_basic'
}

export function resolveSkillIconName(
  slot: WorldSkillSlotHudState | null,
  v3Entry?: V3SkillIconInput | null,
): string {
  const bespokeFromSlot = resolveBespokeSkillIconName(slot?.skillId)
  if (bespokeFromSlot) return bespokeFromSlot
  if (v3Entry) return resolveV3SkillIconName(v3Entry)
  if (!slot) return 'fist_basic'
  const sid = (slot.skillId || '').toLowerCase()
  const keywordMatch = resolveSkillIconFromKeywords(sid, slot.slotId)
  if (keywordMatch) return keywordMatch
  const elementIcon = slot.element ? ELEMENT_ICON_MAP[slot.element] : undefined
  if (elementIcon) return elementIcon
  return slot.slotId === 'special' ? 'palm_heavy' : 'fist_basic'
}

export function extractStaminaCostsFromXinfa(
  xinfaAndSkillBar: Readonly<Record<string, unknown>> | null | undefined,
): { readonly autoAttackCost: number } {
  const spec = xinfaAndSkillBar?.effectiveStaminaSpec as Partial<XinfaStaminaSpec> | undefined
  const autoAttackCost =
    typeof spec?.autoAttackCost === 'number' && Number.isFinite(spec.autoAttackCost) && spec.autoAttackCost > 0
      ? spec.autoAttackCost
      : 6
  return { autoAttackCost }
}
