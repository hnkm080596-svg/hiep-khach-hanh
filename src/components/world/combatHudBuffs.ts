// Pure Huyen Kim V3 buff/debuff medallion builder: newest-first ordering, 6 per row, max 3 rows (18 cap).
import type { M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import { CAM_DAI_BGM_TRACKS } from '@/core/homestead/HomesteadSystem'
import { PROFESSION_CONSUMABLES_BY_ID } from '@/data/professions/wuXingProfessionCatalog'
import { WUXIA_WINE_RECIPES_BY_OUTPUT_ID } from '@/data/professions/wineFishSilkCatalog'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { buildCombinedSharedPassivesMap } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import type { SharedPassiveModifierDef } from '@/data/xinfa/sharedPassivesV3'

let cachedHudPassivesMap: ReadonlyMap<string, SharedPassiveModifierDef> | null = null
function getHudCombinedPassivesMap(): ReadonlyMap<string, SharedPassiveModifierDef> {
  if (!cachedHudPassivesMap) {
    cachedHudPassivesMap = buildCombinedSharedPassivesMap(createDefaultMartialSectRegistry())
  }
  return cachedHudPassivesMap
}
import { wuxiaHudV3Url } from '@/ui/wuxiaChrome'

export type ActiveConsumableBuffEntry = M4UiSnapshot['professionEconomy']['activeConsumableBuffs'][number]

export const HUD_BUFF_ROW_MAX = 6
export const HUD_BUFF_MAX_ROWS = 3
export const HUD_BUFF_TOTAL_CAP = HUD_BUFF_ROW_MAX * HUD_BUFF_MAX_ROWS

export type HudMedallionKind = 'debuff' | 'buff'
export type HudMedallionCategory = 'poison' | 'injury' | 'wine' | 'tea' | 'song' | 'xinfa'

export interface HudStatusMedallion {
  readonly id: string
  readonly testId: string
  readonly kind: HudMedallionKind
  readonly category: HudMedallionCategory
  readonly iconUrl: string
  readonly label: string
  readonly tooltip: string
  readonly remainingText?: string
  readonly activatedAtMs: number
  readonly appliedOrder?: number
}

const MEDALLION_ICON_BY_CATEGORY: Readonly<Record<HudMedallionCategory, string>> = {
  poison: wuxiaHudV3Url('medallion-debuff-poison'),
  injury: wuxiaHudV3Url('medallion-debuff-injury'),
  wine: wuxiaHudV3Url('medallion-buff-wine'),
  tea: wuxiaHudV3Url('medallion-buff-tea'),
  song: wuxiaHudV3Url('medallion-buff-song'),
  xinfa: wuxiaHudV3Url('medallion-buff-xinfa'),
}

export function formatCompactBuffDuration(secTotal: number): string {
  const safe = Math.max(0, secTotal)
  if (safe >= 60) {
    return `${Math.max(1, Math.floor(safe / 60))}m`
  }
  return `${Math.max(1, Math.ceil(safe))}s`
}

export function sortAndCapHudMedallions(
  items: readonly HudStatusMedallion[],
  cap = HUD_BUFF_TOTAL_CAP,
): readonly HudStatusMedallion[] {
  const safeCap = Math.max(0, Math.floor(cap))
  if (safeCap === 0 || items.length === 0) return []
  return [...items]
    .sort((a, b) => {
      if (b.activatedAtMs !== a.activatedAtMs) {
        return b.activatedAtMs - a.activatedAtMs
      }
      const orderDiff = (b.appliedOrder ?? 0) - (a.appliedOrder ?? 0)
      if (orderDiff !== 0) return orderDiff
      return a.id.localeCompare(b.id)
    })
    .slice(0, safeCap)
}

export function partitionMedallionRows(
  items: readonly HudStatusMedallion[],
  perRow = HUD_BUFF_ROW_MAX,
  maxRows = HUD_BUFF_MAX_ROWS,
): readonly (readonly HudStatusMedallion[])[] {
  const safePerRow = Math.max(1, Math.floor(perRow))
  const safeMaxRows = Math.max(1, Math.floor(maxRows))
  const capped = sortAndCapHudMedallions(items, safePerRow * safeMaxRows)
  const rows: HudStatusMedallion[][] = []
  for (let i = 0; i < capped.length && rows.length < safeMaxRows; i += safePerRow) {
    rows.push(capped.slice(i, i + safePerRow))
  }
  return rows
}

function inferConsumableDurationMs(consumableId: string, isAlcohol: boolean): number {
  const wine = WUXIA_WINE_RECIPES_BY_OUTPUT_ID.get(consumableId)
  if (wine) return wine.durationSeconds * 1000
  const prof = PROFESSION_CONSUMABLES_BY_ID.get(consumableId)
  if (prof) return prof.durationSeconds * 1000
  return isAlcohol ? 1_800_000 : 600_000
}

export interface BuildCombatHudMedallionsInput {
  readonly alive: boolean
  readonly nowMs: number
  readonly poisonedRemainingSec: number
  readonly internalInjuryRemainingSec: number
  readonly activeConsumableBuffs: readonly ActiveConsumableBuffEntry[]
  readonly activeSongBuffId: string | null
  readonly activeSongExpiresAtMs: number
  readonly selectedBgmTrackId?: string | null
  readonly activeXinfaPassiveIds: readonly string[]
  readonly translate: (key: string) => string
  readonly hasKey: (key: string) => boolean
}

export function buildCombatHudMedallions(
  input: BuildCombatHudMedallionsInput,
): readonly HudStatusMedallion[] {
  if (!input.alive) return []
  const now = input.nowMs
  const tr = (key: string, fallback: string): string => (input.hasKey(key) ? input.translate(key) : fallback)
  const items: HudStatusMedallion[] = []

  if (input.poisonedRemainingSec > 0.05) {
    const remStr = formatCompactBuffDuration(input.poisonedRemainingSec)
    const label = tr('hud.poisoned', 'Poisoned')
    items.push({
      id: 'debuff-poison',
      testId: 'player-poisoned-chip',
      kind: 'debuff',
      category: 'poison',
      iconUrl: MEDALLION_ICON_BY_CATEGORY.poison,
      label,
      remainingText: remStr,
      tooltip: `${label} (${remStr})`,
      activatedAtMs: now,
      appliedOrder: 300,
    })
  }

  if (input.internalInjuryRemainingSec > 0.05) {
    const remStr = formatCompactBuffDuration(input.internalInjuryRemainingSec)
    const label = tr('hud.internalInjury', 'Internal Injury')
    items.push({
      id: 'debuff-injury',
      testId: 'player-internal-injury-chip',
      kind: 'debuff',
      category: 'injury',
      iconUrl: MEDALLION_ICON_BY_CATEGORY.injury,
      label,
      remainingText: remStr,
      tooltip: `${label} (${remStr})`,
      activatedAtMs: now,
      appliedOrder: 299,
    })
  }

  input.activeConsumableBuffs.forEach((buff, idx) => {
    const remMs = buff.expiresAtMs - now
    if (remMs <= 0) return
    const remStr = formatCompactBuffDuration(remMs / 1000)
    const name = tr(buff.nameKey, buff.consumableId)
    const descKey = `equipment.storage.desc.${buff.consumableId}`
    const desc = input.hasKey(descKey) ? input.translate(descKey) : ''
    const isWine = Boolean(buff.isAlcohol || WUXIA_WINE_RECIPES_BY_OUTPUT_ID.has(buff.consumableId))
    const category: HudMedallionCategory = isWine ? 'wine' : 'tea'
    const durMs = inferConsumableDurationMs(buff.consumableId, isWine)
    items.push({
      id: `${category}-${buff.consumableId}`,
      testId: `buff-chip-wine-${buff.consumableId}`,
      kind: 'buff',
      category,
      iconUrl: MEDALLION_ICON_BY_CATEGORY[category],
      label: name,
      remainingText: remStr,
      tooltip: desc ? `${name} (${remStr})\n${desc}` : `${name} (${remStr})`,
      activatedAtMs: Math.max(1, buff.expiresAtMs - durMs),
      appliedOrder: 100 + idx,
    })
  })

  if (input.activeSongBuffId && input.activeSongExpiresAtMs > now) {
    const remStr = formatCompactBuffDuration((input.activeSongExpiresAtMs - now) / 1000)
    const trackDef = CAM_DAI_BGM_TRACKS.find(
      (track) => track.trackId === input.activeSongBuffId || track.trackId === input.selectedBgmTrackId,
    )
    const songName = trackDef && input.hasKey(trackDef.nameKey)
      ? input.translate(trackDef.nameKey)
      : tr('hud.combatV3.buffs.camDaiSong', input.activeSongBuffId)
    items.push({
      id: `song-${input.activeSongBuffId}`,
      testId: `buff-chip-song-${input.activeSongBuffId}`,
      kind: 'buff',
      category: 'song',
      iconUrl: MEDALLION_ICON_BY_CATEGORY.song,
      label: songName,
      remainingText: remStr,
      tooltip: `${songName} (${remStr})`,
      activatedAtMs: Math.max(1, input.activeSongExpiresAtMs - 300_000),
      appliedOrder: 150,
    })
  }

  if (input.activeXinfaPassiveIds.length > 0) {
    const lines = input.activeXinfaPassiveIds.map((pid) => {
      const def = getHudCombinedPassivesMap().get(pid)
      const pname = def && input.hasKey(def.nameKey)
        ? input.translate(def.nameKey)
        : tr(`xinfa.passive.${pid}`, pid)
      const pdesc = def?.descKey && input.hasKey(def.descKey)
        ? input.translate(def.descKey)
        : tr(`xinfa.passiveDesc.${pid}`, '')
      return pdesc ? `${pname}: ${pdesc}` : pname
    })
    const prefix = tr('hud.combatV3.buffs.xinfaPrefix', 'Heart')
    items.push({
      id: 'xinfa-active',
      testId: 'buff-chip-xinfa-active',
      kind: 'buff',
      category: 'xinfa',
      iconUrl: MEDALLION_ICON_BY_CATEGORY.xinfa,
      label: `${prefix} x${input.activeXinfaPassiveIds.length}`,
      tooltip: lines.join('\n'),
      activatedAtMs: 0,
      appliedOrder: -1,
    })
  }

  return sortAndCapHudMedallions(items, HUD_BUFF_TOTAL_CAP)
}
