// Pure presentation helpers building floating Tooltip payloads for Tam Phap
// (Guantong, Aoyi, 5-Tier Xinfa) and Vo Hoc (5-Tier Martial Mastery, Cast Progress, Slots).

import type { WuxiaTooltipLine, WuxiaTooltipPayload } from '@/composables/useTooltip'
import { PIANXIANG_IDS } from '@/core/pianxiang/pianxiang'
import {
  computeMartialSkillLevelMultiplier,
  computeXinfaNodeLevelMultiplier,
  type AoyiComboDef,
  type GuantongRuleDef,
  type TalentNodeDef,
  type XinfaScrollDef,
} from '@/core/xinfa/XinfaContracts'
import { AOYI_CATALOG_V3, GUANTONG_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { XINFA_QUALITY_STYLES } from './tamPhapViewModel'
import type { VoHocSkillItemVm } from './voHocViewModel'
import {
  formatSkillTierPowerLine,
  formatTierPair,
  resolveMasteryTierBadge,
  trWithFallback,
  type TranslateFn,
} from './voHocTooltips'

export {
  buildSkillCastBarTooltip,
  buildSkillMasteryTierTooltip,
  buildVoHocSkillTooltip,
  buildVoHocSlotTooltip,
  formatV34TierBonusSummary,
  resolveMartialMasteryTierName,
  type TranslateFn,
} from './voHocTooltips'

function formatGuantongBonus(rule: GuantongRuleDef, tr: TranslateFn): string {
  const parts: string[] = []
  if (typeof rule.damageBonusPct === 'number' && rule.damageBonusPct > 0) {
    parts.push(tr('v3.xinfa.ui.synergyTip.bonusDmg', { pct: Math.round(rule.damageBonusPct * 100) }))
  }
  if (typeof rule.critRateBonus === 'number' && rule.critRateBonus > 0) {
    parts.push(tr('v3.xinfa.ui.synergyTip.bonusCrit', { pct: Math.round(rule.critRateBonus * 100) }))
  }
  if (typeof rule.armorPenBonus === 'number' && rule.armorPenBonus > 0) {
    parts.push(tr('v3.xinfa.ui.synergyTip.bonusArmorPen', { pct: Math.round(rule.armorPenBonus * 100) }))
  }
  if (rule.grantsExchangePianxiang) {
    parts.push(tr('v3.xinfa.ui.synergyTip.bonusExchange'))
  }
  return parts.join(', ')
}

function formatAoyiBonus(combo: AoyiComboDef, tr: TranslateFn): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(combo.bonusFlatStats ?? {})) {
    if (typeof v !== 'number' || v === 0) continue
    const label = tr(`v3.xinfa.ui.statRows.${k}`)
    const display = k === 'neiLi' && label === 'Nội Lực' ? '[[lc:neiLi]]' : label
    parts.push(`${display} +${v}`)
  }
  for (const px of PIANXIANG_IDS) {
    const v = combo.bonusPianxiang?.[px]
    if (typeof v === 'number' && v !== 0) parts.push(`${tr(`v3.pianxiang.${px}`)} +${v}`)
  }
  const pct = combo.bonusPctStats
  if (pct?.allDamageBonusPct) parts.push(tr('v3.xinfa.ui.synergyTip.bonusAllDmg', { pct: Math.round(pct.allDamageBonusPct * 100) }))
  if (pct?.damageTakenReductionPct) parts.push(tr('v3.xinfa.ui.synergyTip.bonusDr', { pct: Math.round(pct.damageTakenReductionPct * 100) }))
  if (pct?.leechRate) parts.push(tr('v3.xinfa.ui.synergyTip.bonusLeech', { pct: Math.round(pct.leechRate * 100) }))
  if (combo.grantsImmunityToDebuffs) parts.push(tr('v3.xinfa.ui.synergyTip.bonusDebuffImmune'))
  return parts.join(', ')
}

function formatSpellGroupLabel(spellGroupId: string, tr: TranslateFn): string {
  const key = `v3.xinfa.ui.synergyTip.groups.${spellGroupId}`
  const resolved = tr(key)
  return resolved === key ? spellGroupId : resolved
}

function appendMartialManualLiveTooltipLines(
  lines: string[],
  scroll: XinfaScrollDef,
  tr: TranslateFn,
): void {
  const skillNames: string[] = []
  const flatTotals = new Map<string, number>()
  for (const node of scroll.nodes) {
    if (node.unlocksSkillId) {
      const k = `skills.${node.unlocksSkillId}.name`
      const resolved = tr(k)
      skillNames.push(resolved === k ? node.unlocksSkillId : resolved)
    }
    const maxScale = computeXinfaNodeLevelMultiplier(node.maxLevel)
    for (const [statKey, val] of Object.entries(node.flatStats ?? {})) {
      if (typeof val === 'number' && val !== 0) {
        flatTotals.set(statKey, (flatTotals.get(statKey) ?? 0) + val * maxScale)
      }
    }
  }
  if (skillNames.length > 0) {
    lines.push(
      trWithFallback(
        tr,
        'v3.xinfa.ui.synergyTip.unlocksSkillLine',
        `M\u1edf chi\u00eau th\u1ee9c: ${skillNames.join(', ')}`,
        { skill: skillNames.join(', ') },
      ),
    )
  }
  const statParts: string[] = []
  for (const [statKey, total] of flatTotals.entries()) {
    const labelKey = `v3.xinfa.ui.statRows.${statKey}`
    const rawLabel = tr(labelKey)
    const label = rawLabel === labelKey ? statKey : rawLabel
    const display = statKey === 'neiLi' && label === 'Nội Lực' ? '[[lc:neiLi]]' : label
    const rounded = Math.abs(total - Math.round(total)) < 0.05 ? Math.round(total) : Number(total.toFixed(1))
    statParts.push(`${display} +${rounded}`)
  }
  if (statParts.length > 0) {
    lines.push(
      trWithFallback(
        tr,
        'v3.xinfa.ui.synergyTip.maxStatsLine',
        `Ch\u1ec9 s\u1ed1 t\u1ed1i \u0111a: ${statParts.join(' \u00b7 ')}`,
        { stats: statParts.join(' \u00b7 ') },
      ),
    )
  }
}

export function buildScrollSynergyTooltip(scroll: XinfaScrollDef, tr: TranslateFn): WuxiaTooltipPayload {
  const qualityStyle = XINFA_QUALITY_STYLES[scroll.quality]
  const natureLabel = tr(`v3.pianxiang.${scroll.primaryPianxiang}`)
  const lines: string[] = []

  const pxTotals: Partial<Record<(typeof PIANXIANG_IDS)[number], number>> = {}
  for (const node of scroll.nodes) {
    const maxScale = computeXinfaNodeLevelMultiplier(node.maxLevel)
    for (const px of PIANXIANG_IDS) {
      const val = node.pianXiangBonus?.[px]
      if (typeof val === 'number' && val > 0) pxTotals[px] = (pxTotals[px] ?? 0) + val * maxScale
    }
  }
  const pxParts = PIANXIANG_IDS
    .filter((px) => (pxTotals[px] ?? 0) > 0)
    .map((px) => `${tr(`v3.pianxiang.${px}`)} +${pxTotals[px]}`)
  if (pxParts.length > 0) lines.push(tr('v3.xinfa.ui.synergyTip.coreLine', { natures: pxParts.join(' \u00b7 ') }))
  if (scroll.manualCategory === 'martial_skill') {
    appendMartialManualLiveTooltipLines(lines, scroll, tr)
  } else {
    lines.push(`${tr('v3.xinfa.ui.permanentChuThienHeader')}: +${scroll.chuThienPerSec.toFixed(2)}/s`)
  }

  const gtRules = GUANTONG_CATALOG_V3.filter((r) => r.mainScrollId === scroll.scrollId)
  if (gtRules.length > 0) {
    lines.push('')
    for (const rule of gtRules) {
      lines.push(tr('v3.xinfa.ui.synergyTip.guantongEntry', { group: formatSpellGroupLabel(rule.spellGroupId, tr), bonus: formatGuantongBonus(rule, tr) }))
    }
  }

  const aoyiCombos = AOYI_CATALOG_V3.filter((c) => c.requiredScrollIds.includes(scroll.scrollId))
  if (aoyiCombos.length > 0) {
    lines.push('')
    for (const combo of aoyiCombos) {
      const partners = combo.requiredScrollIds
        .filter((id) => id !== scroll.scrollId)
        .map((id) => {
          const def = XINFA_SCROLLS_BY_ID.get(id)
          return def ? tr(def.nameKey) : id
        })
        .join(', ')
      lines.push(tr('v3.xinfa.ui.synergyTip.aoyiEntry', { name: tr(combo.nameKey), partners, bonus: formatAoyiBonus(combo, tr) }))
    }
  }

  return {
    title: tr(scroll.nameKey),
    badge: `${tr(qualityStyle.labelKey)} \u00b7 ${natureLabel}`,
    rarityColor: qualityStyle.color,
    description: lines.join('\n'),
  }
}

export function buildSkillGuantongTooltip(
  skill: Pick<VoHocSkillItemVm, 'spellGroupId' | 'pianxiangType'> & { readonly spellGroupIds?: readonly string[] },
  tr: TranslateFn,
): WuxiaTooltipPayload {
  const groups = skill.spellGroupIds?.length ? skill.spellGroupIds : (skill.spellGroupId ? [skill.spellGroupId] : [])
  const matchingRules = groups.length > 0 ? GUANTONG_CATALOG_V3.filter((r) => groups.includes(r.spellGroupId)) : []
  const lines = matchingRules.length > 0
    ? matchingRules.map((rule) => {
        const scroll = XINFA_SCROLLS_BY_ID.get(rule.mainScrollId)
        return tr('v3.voHoc.guantongTip.ruleLine', { scroll: scroll ? tr(scroll.nameKey) : rule.mainScrollId, bonus: formatGuantongBonus(rule, tr) })
      })
    : [tr('v3.voHoc.guantongTip.noneForSkill')]
  return {
    title: tr('v3.voHoc.guantongTip.title'),
    badge: tr(`v3.pianxiang.${skill.pianxiangType}`),
    description: lines.join('\n'),
  }
}

export function buildNodeMasteryTierTooltip(input: {
  readonly scroll: XinfaScrollDef
  readonly node: TalentNodeDef
  readonly tierLevel: 1 | 2 | 3 | 4 | 5
  readonly currentLevel: number
  readonly tr: TranslateFn
  readonly te: (key: string) => boolean
}): WuxiaTooltipPayload {
  const { scroll, node, tierLevel, currentLevel, tr, te } = input
  const calcMult = node.unlocksSkillId ? computeMartialSkillLevelMultiplier : computeXinfaNodeLevelMultiplier
  const tierMult = calcMult(tierLevel)
  const curMult = currentLevel >= 1 && currentLevel !== tierLevel ? calcMult(currentLevel) : null
  const descriptionLines: WuxiaTooltipLine[] = [{ text: tr(`v3.xinfa.masteryTierLore.t${tierLevel}`) }]
  const effectLines: WuxiaTooltipLine[] = []
  if (node.isRoot && scroll.chuThienPerSec > 0) {
    const tierStr = `+${(scroll.chuThienPerSec * tierMult).toFixed(2)}/s`
    const curStr = curMult !== null ? `+${(scroll.chuThienPerSec * curMult).toFixed(2)}/s` : null
    effectLines.push({ text: `${tr('v3.xinfa.ui.permanentChuThienHeader')}: ${formatTierPair(curStr, tierStr)}` })
  }
  if (node.unlocksSkillId) {
    effectLines.push({ text: formatSkillTierPowerLine(node.unlocksSkillId, 1, tierMult, curMult, tr) })
  }
  appendTierRecordLines(
    effectLines,
    node.flatStats,
    curMult,
    tierMult,
    (k) => {
      const label = tr(`v3.xinfa.ui.statRows.${k}`)
      return k === 'neiLi' && label === 'Nội Lực' ? '[[lc:neiLi]]' : label
    },
    (v) => `+${Number(v.toFixed(1))}`,
    (k) => k === 'maxMp',
  )
  appendTierRecordLines(
    effectLines,
    node.pctStats,
    curMult,
    tierMult,
    (k) => (te(`v3.xinfa.ui.statRows.${k}`) ? tr(`v3.xinfa.ui.statRows.${k}`) : k),
    (v) => `+${(v * 100).toFixed(1)}%`,
    (k) => k === 'maxMp' || k === 'maxMpPct',
  )
  appendTierRecordLines(effectLines, node.pianXiangBonus, curMult, tierMult, (px) => tr(`v3.pianxiang.${px}`), (v) => `+${Number(v.toFixed(1))}`)
  if (effectLines.length > 0) {
    descriptionLines.push({ text: tr('v3.xinfa.masteryTierTip.effectPreviewHeader') })
    descriptionLines.push(...effectLines)
  }
  return {
    title: tr(`v3.xinfa.ui.masteryTiers.lv${tierLevel}`),
    badge: resolveMasteryTierBadge(tierLevel, currentLevel, tr),
    descriptionLines,
  }
}

function appendTierRecordLines(
  out: WuxiaTooltipLine[],
  record: Readonly<Record<string, number | undefined>> | undefined,
  curMult: number | null,
  tierMult: number,
  labelForKey: (k: string) => string,
  formatVal: (v: number) => string,
  isLiteral?: (k: string) => boolean,
): void {
  if (!record) return
  for (const [k, v] of Object.entries(record)) {
    if (typeof v !== 'number' || v === 0) continue
    const tierStr = formatVal(v * tierMult)
    const curStr = curMult !== null ? formatVal(v * curMult) : null
    out.push({
      text: `${labelForKey(k)}: ${formatTierPair(curStr, tierStr)}`,
      ...(isLiteral?.(k) ? { literal: true } : {}),
    })
  }
}
