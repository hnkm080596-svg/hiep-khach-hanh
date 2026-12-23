// Pure presentation tooltip builders for Vo Hoc (5-tier mastery, cast bar,
// martial skills, and empty slot roles).

import type { WuxiaTooltipLine, WuxiaTooltipPayload } from '@/composables/useTooltip'
import { computeMartialSkillLevelMultiplier } from '@/core/xinfa/XinfaContracts'
import { resolveStaticV3MartialSkill } from '@/data/xinfa/v3MartialSkillsCatalog'
import { resolveV34SkillTierBonus, type V34SkillTierBonus } from '@/data/xinfa/v34SkillTierBonuses'
import type { VoHocDiamondSlotVm, VoHocSkillItemVm } from './voHocViewModel'

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string

const MARTIAL_TIER_FALLBACK_NAMES: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'S\u01a1 Luy\u1ec7n Chi\u00eau Th\u1ee9c',
  2: 'T\u00e2m Th\u1ee7 T\u01b0\u01a1ng \u1ee8ng',
  3: 'Xu\u1ea5t Th\u1ea7n Nh\u1eadp H\u00f3a',
  4: 'Ph\u1ea3n Ph\u00e1c Quy Ch\u00e2n',
  5: 'V\u00f4 Chi\u00eau Th\u1eafng H\u1eefu Chi\u00eau',
}

export function trWithFallback(
  tr: TranslateFn,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  const out = params ? tr(key, params) : tr(key)
  return out === key ? fallback : out
}

export function resolveMartialMasteryTierName(tierLevel: 1 | 2 | 3 | 4 | 5, tr: TranslateFn): string {
  return trWithFallback(tr, `v3.voHoc.masteryTiers.lv${tierLevel}`, MARTIAL_TIER_FALLBACK_NAMES[tierLevel])
}

export function resolveMasteryTierBadge(tierLevel: 1 | 2 | 3 | 4 | 5, currentLevel: number, tr: TranslateFn): string {
  if (currentLevel === tierLevel) return tr('v3.xinfa.masteryTierTip.currentBadge')
  if (currentLevel > tierLevel) return tr('v3.xinfa.masteryTierTip.unlockedBadge')
  if (currentLevel + 1 === tierLevel) return tr('v3.xinfa.masteryTierTip.nextBadge')
  return tr('v3.xinfa.masteryTierTip.lockedBadge')
}

export function formatTierPair(curVal: string | null, tierVal: string): string {
  return curVal !== null && curVal !== tierVal ? `${curVal} \u2192 ${tierVal}` : tierVal
}

export function formatSkillTierPowerLine(
  skillId: string,
  fallbackPowerMult: number,
  tierMult: number,
  curMult: number | null,
  tr: TranslateFn,
): string {
  const entry = resolveStaticV3MartialSkill(skillId)
  const label = tr('v3.voHoc.powerRatioShort')
  if (entry && typeof entry.weiLi === 'number' && entry.weiLi > 0) {
    const tierStr = String(Math.round(entry.weiLi * tierMult))
    const curStr = curMult !== null ? String(Math.round(entry.weiLi * curMult)) : null
    return `${label}: ${formatTierPair(curStr, tierStr)}`
  }
  const basePct = (entry?.powerMultiplier ?? fallbackPowerMult) * 100
  const tierStr = `${Math.round(basePct * tierMult)}%`
  const curStr = curMult !== null ? `${Math.round(basePct * curMult)}%` : null
  return `${label}: ${formatTierPair(curStr, tierStr)}`
}

const BONUS_NUMBER_KEYS: ReadonlyArray<
  readonly [keyof V34SkillTierBonus, string, string, (val: number) => Record<string, number | string>]
> = [
  ['extraDamagePct', 'v3.voHoc.tierBonus.extraDamagePct', '+{pct}% S\u00e1t th\u01b0\u01a1ng', (v) => ({ pct: Math.round(v * 100) })],
  ['extraCritRate', 'v3.voHoc.tierBonus.extraCritRate', '+{pct}% B\u1ea1o k\u00edch', (v) => ({ pct: Math.round(v * 100) })],
  ['extraArmorPierce', 'v3.voHoc.tierBonus.extraArmorPierce', '+{pct}% Xuy\u00ean gi\u00e1p', (v) => ({ pct: Math.round(v * 100) })],
  ['breakDamageBonusFraction', 'v3.voHoc.tierBonus.breakDamageBonus', '+{pct}% Ph\u00e1 th\u1ebf', (v) => ({ pct: Math.round(v * 100) })],
  ['aoeRadiusBonusPx', 'v3.voHoc.tierBonus.aoeRadiusBonus', 'M\u1edf r\u1ed9ng Ph\u1ea1m vi', (v) => ({ px: v })],
  ['arcAngleBonusDeg', 'v3.voHoc.tierBonus.arcAngleBonus', 'M\u1edf r\u1ed9ng G\u00f3c qu\u00e9t', (v) => ({ deg: v })],
  ['dashDistanceBonusFraction', 'v3.voHoc.tierBonus.dashDistanceBonus', '+{pct}% C\u1ef1 ly l\u01b0\u1edbt', (v) => ({ pct: Math.round(v * 100) })],
  ['iFrameBonusSec', 'v3.voHoc.tierBonus.iFrameBonus', '+{sec}s Tr\u00e1nh \u0111\u00f2n', (v) => ({ sec: v.toFixed(2) })],
  ['projectilePierceBonus', 'v3.voHoc.tierBonus.projectilePierceBonus', '+{count} Xuy\u00ean th\u1ea5u', (v) => ({ count: v })],
  ['restoreMpOnHitFlat', 'v3.voHoc.tierBonus.restoreMpOnHit', 'H\u1ed3i +{mp} N\u1ed9i l\u1ef1c/\u0111\u00f2n', (v) => ({ mp: v })],
  ['restoreMpOnCastFlat', 'v3.voHoc.tierBonus.restoreMpOnCast', 'H\u1ed3i +{mp} N\u1ed9i l\u1ef1c/thi tri\u1ec3n', (v) => ({ mp: v })],
  ['externalWardMaxHpBonusFraction', 'v3.voHoc.tierBonus.wardBonus', '+{pct}% V\u00e2n thu\u1eabn', (v) => ({ pct: Number((v * 100).toFixed(1)) })],
]

export function formatV34TierBonusSummary(bonus: V34SkillTierBonus, tr: TranslateFn): readonly string[] {
  const parts: string[] = []
  for (const [field, i18nKey, fallbackTpl, toParams] of BONUS_NUMBER_KEYS) {
    const raw = bonus[field]
    if (typeof raw !== 'number' || raw === 0) continue
    const params = toParams(raw)
    let fallback = fallbackTpl
    for (const [pk, pv] of Object.entries(params)) {
      fallback = fallback.replace(`{${pk}}`, String(pv))
    }
    parts.push(trWithFallback(tr, i18nKey, fallback, params))
  }
  return parts
}

export function buildSkillMasteryTierTooltip(input: {
  readonly skill: Pick<VoHocSkillItemVm, 'skillId' | 'powerMultiplier' | 'skillNodeLevel' | 'isBasicCastSkill' | 'formulaPreview'>
  readonly tierLevel: 1 | 2 | 3 | 4 | 5
  readonly castThreshold?: number
  readonly tr: TranslateFn
}): WuxiaTooltipPayload {
  const { skill, tierLevel, castThreshold, tr } = input
  const tierMult = computeMartialSkillLevelMultiplier(tierLevel)
  const curMult = skill.skillNodeLevel >= 1 && skill.skillNodeLevel !== tierLevel ? computeMartialSkillLevelMultiplier(skill.skillNodeLevel) : null
  const isPureMobility = Boolean(skill.formulaPreview?.mobility?.isPureMobility)
  const descriptionLines: WuxiaTooltipLine[] = [
    { text: tr(`v3.voHoc.masteryTierLore.t${tierLevel}`) },
  ]
  if (!isPureMobility) {
    descriptionLines.push({ text: formatSkillTierPowerLine(skill.skillId, skill.powerMultiplier, tierMult, curMult, tr) })
  }
  const tierBonus = resolveV34SkillTierBonus(skill.skillId, tierLevel)
  if (tierBonus) {
    const parts = formatV34TierBonusSummary(tierBonus, tr)
    if (parts.length > 0) descriptionLines.push({ text: parts.join(' \u00b7 '), literal: true })
  }
  if (typeof castThreshold === 'number' && castThreshold > 0) {
    descriptionLines.push({ text: tr('v3.xinfa.masteryTierTip.castThresholdLine', { count: castThreshold }) })
  }
  return {
    title: resolveMartialMasteryTierName(tierLevel, tr),
    badge: resolveMasteryTierBadge(tierLevel, skill.skillNodeLevel, tr),
    descriptionLines,
  }
}

export function buildSkillCastBarTooltip(skill: VoHocSkillItemVm, tr: TranslateFn): WuxiaTooltipPayload {
  const casts = skill.castCount ?? skill.basicCastCount
  const nextReq = skill.nextCastThreshold ?? skill.basicNextCastThreshold
  const tierName = resolveMartialMasteryTierName(
    Math.min(5, Math.max(1, skill.skillNodeLevel || 1)) as 1 | 2 | 3 | 4 | 5,
    tr,
  )
  const lines: string[] = []
  if (skill.skillNodeLevel >= 5 || nextReq === null) {
    lines.push(trWithFallback(tr, 'v3.voHoc.castMaxedTipLine', `\u0110\u00e3 \u0111\u1ea1t \u0111\u1ec9nh phong (${casts.toLocaleString()} l\u01b0\u1ee3t xu\u1ea5t chi\u00eau)`, { current: casts.toLocaleString() }))
  } else {
    lines.push(`${casts.toLocaleString()} / ${nextReq.toLocaleString()} ${trWithFallback(tr, 'v3.voHoc.castUnitLabel', 'l\u01b0\u1ee3t xu\u1ea5t chi\u00eau')}`)
    if (skill.isBasicCastSkill) {
      lines.push(
        skill.canUpgradeBasicSkill
          ? trWithFallback(tr, 'v3.voHoc.castReadyBasicHint', '\u0110\u00e3 \u0111\u1ee7 l\u01b0\u1ee3t xu\u1ea5t chi\u00eau, b\u1ea5m N\u00e2ng B\u1eadc \u0111\u1ec3 \u0111\u1ed9t ph\u00e1!')
          : trWithFallback(tr, 'v3.voHoc.castPendingBasicHint', 'Thi tri\u1ec3n trong giao tranh \u0111\u1ec3 t\u00edch l\u0169y N\u00e2ng B\u1eadc.'),
      )
    } else {
      lines.push(
        skill.castsMetForNextLevel
          ? trWithFallback(tr, 'v3.voHoc.castReadyBiKipHint', '\u0110\u00e3 \u0111\u1ee7 l\u01b0\u1ee3t xu\u1ea5t chi\u00eau, c\u00f3 th\u1ec3 l\u0129nh ng\u1ed9 b\u1eadc k\u1ebf t\u1ea1i T\u00e2m Ph\u00e1p.')
          : trWithFallback(tr, 'v3.voHoc.castLockedBiKipHint', 'C\u1ea7n \u0111\u1ea1t \u0111\u1ee7 l\u01b0\u1ee3t xu\u1ea5t chi\u00eau tr\u01b0\u1edbc khi l\u0129nh ng\u1ed9 t\u1ea1i T\u00e2m Ph\u00e1p.'),
      )
    }
  }
  return {
    title: trWithFallback(tr, 'v3.voHoc.castBarTooltipTitle', 'Ti\u1ebfn \u0110\u1ed9 Xu\u1ea5t Chi\u00eau'),
    badge: tierName,
    description: lines.join('\n'),
  }
}

function resolveSkillNatureStatusLine(skill: VoHocSkillItemVm, tr: TranslateFn): string | null {
  if (skill.guantongBypass) return tr('v3.voHoc.guantongBypassBadge')
  if (skill.exchangeBypass) return tr('v3.voHoc.exchangeBypassBadge')
  if (skill.offNaturePenalty) return tr('v3.voHoc.offNaturePenaltyTag')
  return null
}

function resolveSkillWeaponLine(skill: VoHocSkillItemVm, tr: TranslateFn): string {
  const firstWeapon = skill.requiredWeaponTypes[0]
  const reqWeapon = !firstWeapon || firstWeapon === 'any' ? tr('v3.voHoc.weaponAny') : tr(`v3.weapons.${firstWeapon}`)
  return skill.matchesHeldWeapon
    ? tr('v3.voHoc.weaponLockPassShort', { req: reqWeapon })
    : tr('v3.voHoc.weaponLockFailShort', { req: reqWeapon })
}

export function buildVoHocSkillTooltip(
  skill: VoHocSkillItemVm,
  tr: TranslateFn,
  shortKeyOverride?: string,
): WuxiaTooltipPayload {
  const shortKey = shortKeyOverride ?? skill.slotMeta.shortKey
  const natureLabel = tr(`v3.pianxiang.${skill.pianxiangType}`)
  const mpVal = skill.effectiveMpCost ?? skill.mpCost
  const statsLine = [
    `${tr('v3.voHoc.mpCostShort')} ${mpVal}`,
    skill.effectiveAttackIntervalSec !== null
      ? tr('v3.voHoc.attackCadenceUnit', { sec: skill.effectiveAttackIntervalSec.toFixed(2) })
      : tr('v3.voHoc.cooldownUnit', { sec: skill.cooldownSec }),
  ].join(' \u00b7 ')
  const lines: string[] = [tr(skill.descKey), statsLine, resolveSkillWeaponLine(skill, tr)]
  const casts = skill.castCount ?? skill.basicCastCount
  const nextReq = skill.nextCastThreshold ?? skill.basicNextCastThreshold
  const tierLabel = resolveMartialMasteryTierName(
    Math.min(5, Math.max(1, skill.skillNodeLevel || 1)) as 1 | 2 | 3 | 4 | 5,
    tr,
  )
  lines.push(nextReq !== null ? `${tierLabel} (${casts} / ${nextReq})` : `${tierLabel} (${casts})`)
  const natureLine = resolveSkillNatureStatusLine(skill, tr)
  if (natureLine) lines.push(natureLine)

  const badgeParts = [tr(skill.slotMeta.roleNameKey), natureLabel]
  if (skill.equippedInSlot) badgeParts.push(tr('v3.voHoc.equippedStatusTag'))

  return {
    title: `${shortKey} \u00b7 ${tr(skill.nameKey)}`,
    badge: badgeParts.join(' \u00b7 '),
    description: lines.join('\n'),
  }
}

export function buildVoHocSlotTooltip(slot: VoHocDiamondSlotVm, tr: TranslateFn): WuxiaTooltipPayload {
  if (slot.skill) {
    return buildVoHocSkillTooltip(slot.skill, tr, slot.meta.shortKey)
  }
  if (slot.meta.slotKey === 'slot3') {
    return {
      title: trWithFallback(tr, 'v3.voHoc.slotTooltips.thanEmptyTitle', 'Th\u00e2n \u00b7 K\u1ef9 n\u0103ng Th\u00e2n Ph\u00e1p'),
      badge: trWithFallback(tr, 'v3.voHoc.slotTooltips.thanEmptyBadge', 'Th\u00e2n ph\u00e1p'),
      description: trWithFallback(
        tr,
        'v3.voHoc.slotTooltips.thanEmptyDesc',
        'Trang b\u1ecb k\u1ef9 n\u0103ng th\u00e2n ph\u00e1p gi\u00fap l\u01b0\u1edbt nhanh n\u00e9 \u0111\u00f2n v\u00e0 t\u1ea1o kho\u1ea3ng c\u00e1ch (ph\u00edm [Space]).\nB\u1ea5m v\u00e0o \u00f4 n\u00e0y ho\u1eb7c ch\u1ecdn b\u00ed k\u00edp th\u00e2n ph\u00e1p b\u00ean tr\u00e1i \u0111\u1ec3 trang b\u1ecb.',
      ),
    }
  }
  return {
    title: trWithFallback(tr, 'v3.voHoc.slotTooltips.voEmptyTitle', 'V\u00f5 \u00b7 K\u1ef9 n\u0103ng C\u00f4ng K\u00edch'),
    badge: trWithFallback(tr, 'v3.voHoc.slotTooltips.voEmptyBadge', 'Ch\u01b0a trang b\u1ecb'),
    description: trWithFallback(
      tr,
      'v3.voHoc.slotTooltips.voEmptyDesc',
      'Trang b\u1ecb v\u00f5 c\u00f4ng ch\u1ee7 l\u1ef1c \u0111\u1ec3 xu\u1ea5t chi\u00eau trong giao tranh (ph\u00edm [1]).\nB\u1ea5m v\u00e0o \u00f4 n\u00e0y ho\u1eb7c ch\u1ecdn v\u00f5 h\u1ecdc b\u00ean tr\u00e1i \u0111\u1ec3 trang b\u1ecb.',
    ),
  }
}
