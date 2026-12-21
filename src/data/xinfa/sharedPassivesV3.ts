// Canonical v3.2 Auto-Passive Catalog hydrated from portedXinfaDataset.json (26 auto-passives across
// 13 Heart Methods) plus compatibility adapter for legacy passive defs.
// Auto-passives activate automatically when their Heart Method is equipped (no manual passive pool).

import type { SharedPassiveDef } from '../../core/contracts/progression'
import type { PianxiangRecord } from '../../core/pianxiang/pianxiang'
import rawDataset from './portedXinfaDataset.json'

export type SharedPassiveSourceKind = 'xinfa_v3' | 'npc_teaching' | 'combat_box' | 'sect'

export interface SharedPassiveModifierDef {
  readonly passiveId: string
  readonly nameKey: string
  readonly descKey?: string
  readonly ownerScrollId?: string
  readonly autoActivateOnEquip?: boolean
  readonly mainOnly?: boolean
  readonly sourceKind?: SharedPassiveSourceKind
  readonly costWeight?: number
  readonly sectExclusive?: boolean
  readonly requiredAffiliation?: string | null
  readonly flatStats?: Readonly<Partial<Record<string, number>>>
  readonly pctStats?: Readonly<Partial<Record<string, number>>>
  readonly pianXiang?: Readonly<Partial<PianxiangRecord>>
  readonly specialEffectTags?: readonly string[]
}

interface RawPortedPassive {
  readonly id: string
  readonly autoActivateOnEquip: boolean
  readonly mainOnly: boolean
  readonly flatStats: Readonly<Partial<Record<string, number>>>
  readonly pctStats: Readonly<Partial<Record<string, number>>>
  readonly pianxiang: Readonly<Partial<Record<string, number>>>
  readonly specialEffectTags: readonly string[]
}

interface RawPortedHeartMethod {
  readonly id: string
  readonly sectId: string | null
  readonly passives: readonly RawPortedPassive[]
}

const SECT_ID_MAP: Readonly<Record<string, string>> = {
  sect_thieu_lam: 'thieu_lam',
  sect_vo_dang: 'vo_dang',
}

function mapRawPortedPassive(hmId: string, affiliation: string | null, p: RawPortedPassive): SharedPassiveModifierDef {
  const flatStats = Object.keys(p.flatStats ?? {}).length > 0 ? p.flatStats : undefined
  const pctStats = Object.keys(p.pctStats ?? {}).length > 0 ? p.pctStats : undefined
  const pianXiang =
    Object.keys(p.pianxiang ?? {}).length > 0
      ? (p.pianxiang as Readonly<Partial<PianxiangRecord>>)
      : undefined
  return {
    passiveId: p.id,
    nameKey: `xinfa.passive.${p.id}`,
    descKey: `xinfa.passiveDesc.${p.id}`,
    ownerScrollId: hmId,
    autoActivateOnEquip: p.autoActivateOnEquip !== false,
    mainOnly: Boolean(p.mainOnly),
    sourceKind: 'xinfa_v3',
    costWeight: 1,
    sectExclusive: Boolean(affiliation),
    requiredAffiliation: affiliation,
    ...(flatStats ? { flatStats } : {}),
    ...(pctStats ? { pctStats } : {}),
    ...(pianXiang ? { pianXiang } : {}),
    ...(p.specialEffectTags?.length ? { specialEffectTags: [...p.specialEffectTags] } : {}),
  }
}

function buildPortedAutoPassives(): readonly SharedPassiveModifierDef[] {
  const out: SharedPassiveModifierDef[] = []
  for (const hm of rawDataset.heartMethods as readonly RawPortedHeartMethod[]) {
    const affiliation = hm.sectId ? (SECT_ID_MAP[hm.sectId] ?? hm.sectId) : null
    for (const p of hm.passives ?? []) {
      out.push(mapRawPortedPassive(hm.id, affiliation, p))
    }
  }
  return out
}

const PORTED_AUTO_PASSIVES: readonly SharedPassiveModifierDef[] = buildPortedAutoPassives()

export const SHARED_PASSIVES_BY_ID_V3: ReadonlyMap<string, SharedPassiveModifierDef> = new Map(
  PORTED_AUTO_PASSIVES.map((p) => [p.passiveId, p]),
)

const LEGACY_STAT_TO_V3_FLAT: Readonly<Record<string, string>> = {
  strength: 'tiLi',
  dexterity: 'shenFa',
  vitality: 'genGu',
  intelligence: 'neiLi',
  attunement: 'zhiJue',
  maxHp: 'maxHp',
  maxMp: 'maxMp',
  defense: 'genGu',
  armorRating: 'blockRating',
  might: 'tiLi',
  critRating: 'jingJue',
  guardRating: 'blockRating',
  blockRating: 'blockRating',
  breakBlockRating: 'breakBlockRating',
}

const LEGACY_STAT_TO_V3_PCT: Readonly<Record<string, string>> = {
  criticalRate: 'critRate',
  criticalDamage: 'critDamageBonusPct',
  finalDamagePercent: 'allDamageBonusPct',
  finalDamageReductionPercent: 'damageTakenReductionPct',
  cooldownReductionPercent: 'mpCostReductionRate',
  moveSpeedMultiplier: 'moveSpeedMultiplier',
  lifeStealPercent: 'leechRate',
}

function applySingleLegacyModifier(
  mod: NonNullable<SharedPassiveDef['modifiers']>[number],
  flat: Record<string, number>,
  pct: Record<string, number>,
): void {
  const flatKey = LEGACY_STAT_TO_V3_FLAT[mod.stat]
  if (flatKey && typeof mod.flat === 'number' && mod.flat !== 0) {
    const scaled = flatKey === 'genGu' || flatKey === 'tiLi' ? Math.max(2, Math.round(mod.flat * 0.2)) : mod.flat
    flat[flatKey] = (flat[flatKey] ?? 0) + scaled
  }
  const pctKey = LEGACY_STAT_TO_V3_PCT[mod.stat]
  if (pctKey) {
    const val = typeof mod.flat === 'number' && mod.flat !== 0 ? mod.flat : (mod.percent ?? 0)
    if (val !== 0) pct[pctKey] = (pct[pctKey] ?? 0) + val
    return
  }
  if (typeof mod.percent === 'number' && mod.percent !== 0) {
    pct.allDamageBonusPct = (pct.allDamageBonusPct ?? 0) + Math.min(0.15, Math.abs(mod.percent))
  }
}

function mapLegacyPassiveModifiersToV3(legacy: SharedPassiveDef): {
  readonly flatStats?: Readonly<Record<string, number>>
  readonly pctStats?: Readonly<Record<string, number>>
} {
  const flat: Record<string, number> = {}
  const pct: Record<string, number> = {}
  for (const mod of legacy.modifiers ?? []) {
    applySingleLegacyModifier(mod, flat, pct)
  }
  if (Object.keys(flat).length === 0 && Object.keys(pct).length === 0) {
    flat.maxHp = 40
  }
  return {
    ...(Object.keys(flat).length > 0 ? { flatStats: flat } : {}),
    ...(Object.keys(pct).length > 0 ? { pctStats: pct } : {}),
  }
}

export function buildMergedSharedPassivesMap(
  extraLegacyPassives: readonly SharedPassiveDef[] = [],
): ReadonlyMap<string, SharedPassiveModifierDef> {
  if (extraLegacyPassives.length === 0) return SHARED_PASSIVES_BY_ID_V3
  const merged = new Map(SHARED_PASSIVES_BY_ID_V3)
  for (const legacy of extraLegacyPassives) {
    if (merged.has(legacy.passiveId)) continue
    const mapped = mapLegacyPassiveModifiersToV3(legacy)
    merged.set(legacy.passiveId, {
      passiveId: legacy.passiveId,
      nameKey: legacy.nameKey,
      descKey: legacy.descriptionKey,
      sourceKind: legacy.sectExclusive ? 'sect' : 'combat_box',
      costWeight: legacy.passiveWeight ?? 1,
      sectExclusive: legacy.sectExclusive ?? false,
      requiredAffiliation: legacy.requiredSectId ?? null,
      ...mapped,
    })
  }
  return merged
}
