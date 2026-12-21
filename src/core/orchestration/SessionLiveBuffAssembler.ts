// Orchestration helper collecting live L3/L4 temporary buffs for V3 UI stat assembly.
// Cold-start safe: reads active consumables, combat timed statuses, sets, talents, and Xinfa dynamics.

import { resolveLucCanKeyFromModifier } from '../combat/assembledCombatAdapter'
import type { StatModifier } from '../contracts/stats'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import type { GameKernel } from '../kernel/GameKernel'
import type { StatContribution } from '../kernel/GameModule'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { collectSectCombatStatModifiers } from '../sect/MartialSectSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { buildLowHpTalentStatModifiers } from '../talent/TalentSystem'
import { buildM4CombatStatModifiers } from '../world-combat/WorldCombatM4Helper'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'

export interface CollectSessionLiveBuffInput {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly sectRegistry: MartialSectRegistry
  readonly snapshot: WorldCombatStateSnapshot
  readonly nowMs: number
}

const PCT_STAT_TO_ASSEMBLER_KEY: Readonly<Partial<Record<StatModifier['stat'], string>>> = {
  maxHp: 'maxHpPct',
  maxMp: 'maxMpPct',
  might: 'externalDamageBonusPct',
  externalDamageFlat: 'externalDamageBonusPct',
  internalPower: 'internalDamageBonusPct',
  criticalDamage: 'critDamageBonusPct',
  accuracyRating: 'accuracy',
  criticalAvoidance: 'criticalAvoidance',
  counterRate: 'counterRate',
  multiHitRate: 'multiHitRate',
  skillDamagePercent: 'allDamageBonusPct',
  finalDamagePercent: 'allDamageBonusPct',
  finalDamageReductionPercent: 'damageTakenReductionPct',
  armorMitigationPercent: 'damageTakenReductionPct',
  chanceToIgnoreResistance: 'armorPenRate',
  neiResistanceIgnorePct: 'neiResistanceIgnorePct',
  healingEffectivenessPercent: 'healingEffectiveness',
  leechPercent: 'leechRate',
  regenMpTurnPct: 'regenMpTurnPct',
}

function addToBucket(bucket: Record<string, number>, key: string, delta: number): void {
  if (Number.isFinite(delta) && delta !== 0) {
    bucket[key] = (bucket[key] ?? 0) + delta
  }
}

function accumulateNonLucCanModifier(
  m: StatModifier,
  flatStats: Record<string, number>,
  pctStats: Record<string, number>,
  probContribs: StatContribution[],
): void {
  const s = m.stacks ?? 1
  const flat = typeof m.flat === 'number' && Number.isFinite(m.flat) ? m.flat * s : 0
  const pct = typeof m.percent === 'number' && Number.isFinite(m.percent) ? m.percent * s : 0
  const mult = typeof m.multiplier === 'number' && Number.isFinite(m.multiplier) && m.multiplier >= 0 ? Math.pow(m.multiplier, s) : 1

  if (m.stat === 'criticalRate' || m.stat === 'critRating') {
    const rate = m.stat === 'critRating' ? flat * 0.0005 + pct : flat + pct
    if (rate !== 0) probContribs.push({ sourceId: m.id || 'live_crit', layer: 3, pctStats: { critRate: rate } })
    return
  }
  if (m.stat === 'evasionRating') {
    const rate = flat * 0.001 + pct
    if (rate !== 0) probContribs.push({ sourceId: m.id || 'live_dodge', layer: 3, pctStats: { dodgeRate: rate } })
    return
  }
  if (m.stat === 'speed') {
    addToBucket(pctStats, 'attackSpeedPct', flat * 0.01 + pct)
    return
  }
  if (m.stat === 'moveSpeedMultiplier') {
    addToBucket(pctStats, 'moveSpeedMultiplier', flat + pct + (mult !== 1 ? mult - 1 : 0))
    return
  }
  applyStandardStatToBuckets(m, flat, pct, flatStats, pctStats)
}

function applyStandardStatToBuckets(
  m: StatModifier,
  flat: number,
  pct: number,
  flatStats: Record<string, number>,
  pctStats: Record<string, number>,
): void {
  if (m.stat === 'maxHp' || m.stat === 'maxMp' || m.stat === 'breakBlockRating') {
    addToBucket(flatStats, m.stat, flat)
  } else if (m.stat === 'blockRating' || m.stat === 'guardRating') {
    addToBucket(flatStats, 'blockRating', flat)
  } else if (m.stat === 'might') {
    addToBucket(flatStats, 'externalDamageFlat', flat * 0.5)
  } else if (m.stat === 'externalDamageFlat') {
    addToBucket(flatStats, 'externalDamageFlat', flat)
  } else if (m.stat === 'hpRegenPerSecond') {
    addToBucket(flatStats, 'flatHpRegenPerTick', flat * 2)
  } else if (m.stat === 'mpRegenPerSecond') {
    addToBucket(flatStats, 'flatMpRegenPerTick', flat * 2)
  } else if (m.stat === 'defense' || m.stat === 'armorRating') {
    if (flat !== 0) {
      addToBucket(flatStats, 'blockRating', flat * 0.25)
      addToBucket(pctStats, 'neiDefenceAddRate', flat * 0.0005)
    }
    addToBucket(pctStats, 'neiDefenceAddRate', pct * 0.5)
    return
  } else if (m.stat === 'internalPower') {
    addToBucket(pctStats, 'internalDamageBonusPct', flat * 0.001 + pct)
    return
  } else if (m.stat === 'accuracyRating') {
    addToBucket(pctStats, 'accuracy', flat * 0.002 + pct)
    return
  } else if (m.stat === 'cooldownReductionPercent' && m.id.includes('mpCostReductionRate')) {
    addToBucket(pctStats, 'mpCostReductionRate', flat + pct)
    return
  }
  const pctTarget = PCT_STAT_TO_ASSEMBLER_KEY[m.stat]
  if (pctTarget) {
    const isPctOnly =
      m.stat === 'maxHp' || m.stat === 'maxMp' || m.stat === 'might' || m.stat === 'externalDamageFlat'
    const val = isPctOnly ? pct : flat + pct
    addToBucket(pctStats, pctTarget, val)
  }
}

function resolveAutoActivePassiveIds(kernel: GameKernel): readonly string[] {
  const contract = kernel.hasModule(XINFA_MODULE_ID) ? kernel.exportModuleUiContract(XINFA_MODULE_ID) : undefined
  if (!Array.isArray(contract?.autoActivePassiveIds)) return []
  return contract.autoActivePassiveIds.filter((id): id is string => typeof id === 'string')
}

type LucCanFieldKey = 'tiLi' | 'shenFa' | 'genGu' | 'neiLi' | 'zhiJue' | 'jingJue'

interface LucCanAccum {
  flat: number
  pct: number
  mult: number
}

function accumulateLucCanEntry(
  key: LucCanFieldKey,
  m: StatModifier,
  totals: Partial<Record<LucCanFieldKey, LucCanAccum>>,
): void {
  const s = m.stacks ?? 1
  const entry = (totals[key] ??= { flat: 0, pct: 0, mult: 1 })
  if (typeof m.flat === 'number' && Number.isFinite(m.flat)) entry.flat += m.flat * s
  if (typeof m.percent === 'number' && Number.isFinite(m.percent)) entry.pct += m.percent * s
  if (typeof m.multiplier === 'number' && Number.isFinite(m.multiplier) && m.multiplier >= 0) {
    entry.mult *= Math.pow(m.multiplier, s)
  }
}

function convertStatModifiersToLayer3Contributions(
  modifiers: readonly StatModifier[],
  baseAssembled: AssembledUnitStats,
  extraPctStats?: Readonly<Record<string, number>>,
): readonly StatContribution[] {
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = extraPctStats ? { ...extraPctStats } : {}
  const contribs: StatContribution[] = []
  const lucCanTotals: Partial<Record<LucCanFieldKey, LucCanAccum>> = {}
  for (const m of modifiers) {
    const lucCanKey = resolveLucCanKeyFromModifier(m)
    if (lucCanKey) {
      accumulateLucCanEntry(lucCanKey, m, lucCanTotals)
      continue
    }
    accumulateNonLucCanModifier(m, flatStats, pctStats, contribs)
  }
  for (const [key, tot] of Object.entries(lucCanTotals)) {
    if (!tot) continue
    const base = baseAssembled[key as LucCanFieldKey]
    const nextVal = Math.max(0, Math.round((base + tot.flat) * Math.max(0, 1 + tot.pct) * tot.mult))
    addToBucket(flatStats, key, nextVal - base)
  }
  if (Object.keys(flatStats).length > 0 || Object.keys(pctStats).length > 0) {
    contribs.unshift({ sourceId: 'session_live_l3_buffs', layer: 3, flatStats, pctStats })
  }
  return contribs
}

function resolveXinfaLiveContextNumbers(input: CollectSessionLiveBuffInput): {
  readonly hpFraction: number
  readonly mpRatio: number
  readonly hasWard: boolean
  readonly cleanPerfectChuThienCount: number
} {
  const playerEntity = input.combatRuntime.getPlayerCombatEntity()
  const maxHp = playerEntity?.maxHp ?? input.snapshot.player.maxHp
  const curHp = playerEntity?.currentHp ?? input.snapshot.player.hp
  const maxMp = playerEntity?.maxMp ?? input.snapshot.player.maxMp
  const curMp = playerEntity?.currentMp ?? input.snapshot.player.mp
  const ward = playerEntity ? playerEntity.currentWard + (playerEntity.externalWard?.amount ?? 0) : input.snapshot.player.ward
  const activeSectId = input.slices.sect?.activeSectId
  const rawChuThien = activeSectId ? input.slices.sect?.sectStateById[activeSectId]?.cleanPerfectChuThienCount : 0
  return {
    hpFraction: maxHp > 0 ? curHp / maxHp : 1,
    mpRatio: maxMp > 0 ? curMp / maxMp : 0,
    hasWard: ward > 0,
    cleanPerfectChuThienCount: typeof rawChuThien === 'number' && Number.isFinite(rawChuThien) && rawChuThien > 0 ? Math.floor(rawChuThien) : 0,
  }
}

export function collectSessionLiveBuffContributions(input: CollectSessionLiveBuffInput): readonly StatContribution[] {
  const { slices, kernel, combatRuntime, sectRegistry, nowMs } = input
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const autoActivePassiveIds = resolveAutoActivePassiveIds(kernel)
  const baseAssembled = assembleKernelUnitStats(kernel)
  const xinfaCtx = resolveXinfaLiveContextNumbers(input)

  const liveMods: StatModifier[] = [
    ...buildM4CombatStatModifiers({ professionEconomy: slices.professionEconomy, equipmentSuppressed: false, nowMs: safeNow }),
    ...combatRuntime.timedStatuses.getActiveCasterStatModifiers('player'),
    ...combatRuntime.v34Effects.getActiveLiveStatModifiers(),
    ...combatRuntime.m2Bridge.talentState.getDynamicStatModifiers(),
    ...buildLowHpTalentStatModifiers(new Set(slices.progression?.selectedTalentIds ?? []), xinfaCtx.hpFraction),
    ...combatRuntime.xinfaRuntime.buildLiveCombatStatModifiers({
      activePassiveIds: autoActivePassiveIds,
      playerMpRatio: xinfaCtx.mpRatio,
      playerHasWard: xinfaCtx.hasWard,
      cleanPerfectChuThienCount: xinfaCtx.cleanPerfectChuThienCount,
    }),
    ...(slices.sect && slices.progression
      ? collectSectCombatStatModifiers(slices.sect, slices.progression, sectRegistry, autoActivePassiveIds).modifiers
      : []),
  ]

  let wineChuThienPct = 0
  for (const buff of slices.professionEconomy?.activeConsumableBuffs ?? []) {
    if (safeNow < buff.expiresAtMs && buff.insightBonusMultiplier > 1) {
      wineChuThienPct += buff.insightBonusMultiplier - 1
    }
  }
  const extraPct = wineChuThienPct > 0 ? { chuThienInsightGainPct: wineChuThienPct } : undefined
  return convertStatModifiersToLayer3Contributions(liveMods, baseAssembled, extraPct)
}
