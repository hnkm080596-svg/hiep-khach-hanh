// Pure V3.2 Realm-scaled enemy stats, JX1 aura modifiers, and regional raw material drop tables.
// Replaces flat legacy enemy HP/stat formulas with canonical postnatal -> great_grandmaster scaling
// and guarantees zero finished gear drops (materials and seeds only).

import type { ElementOrPhysical } from '../contracts/combat'
import type { Jx1AuraAffixId } from '../contracts/dungeonReward'
import type { ResolvedCombatStats } from '../contracts/stats'
import type { WorldEnemyTier } from '../contracts/worldRuntime'
import type { RealmId } from '../foundation/realm'
import { buildZoneRatingScale, computeHyperbolicRate, DEFAULT_RATING_BASE_K } from '../stats/HyperbolicRating'

export type EnemyArchetypeRole =
  | 'melee_bruiser'
  | 'spear_vanguard'
  | 'ranged_archer'
  | 'poison_adept'
  | 'elite_champion'
  | 'world_boss'
  | 'training_dummy'

export interface EnemyRawDropEntry {
  readonly materialId: string
  readonly minQty: number
  readonly maxQty: number
  readonly dropChance01: number
}

export interface EnemyJx1AuraStatBonuses {
  readonly maxHpBonusPct: number
  readonly speedBonusPct: number
  readonly meleeReflectPct: number
  readonly resistanceBonus: number
  readonly critRateBonus: number
  readonly mightBonusPct: number
  readonly enrageBelowHpRatio: number
  readonly hasPoisonAura: boolean
}

interface RealmTierBand {
  readonly normalHpRange: readonly [number, number]
  readonly eliteHp: number
  readonly leaderHp: number
  readonly bossHpRange: readonly [number, number]
  readonly normalMight: number
  readonly normalDefense: number
  readonly normalVitality: number
  readonly normalDexterity: number
  readonly normalAttunement: number
  readonly breakGaugeByTier: Readonly<Record<WorldEnemyTier, number>>
  readonly expRewardByTier: Readonly<Record<WorldEnemyTier, number>>
  readonly normalSilverReward: number
}

const STARTER_BANDIT_HP_RANGE: readonly [number, number] = [650, 900]

const REALM_ENEMY_SCALING_TABLE: Readonly<Record<RealmId, RealmTierBand>> = {
  postnatal: {
    normalHpRange: [900, 1_250], eliteHp: 2_400, leaderHp: 3_800, bossHpRange: [6_500, 6_500],
    normalMight: 26, normalDefense: 22, normalVitality: 55, normalDexterity: 28, normalAttunement: 35,
    breakGaugeByTier: { normal: 100, elite: 120, leader: 140, boss: 160 },
    expRewardByTier: { normal: 32, elite: 90, leader: 150, boss: 320 },
    normalSilverReward: 18,
  },
  innate: {
    normalHpRange: [3_200, 4_200], eliteHp: 8_500, leaderHp: 14_000, bossHpRange: [24_000, 24_000],
    normalMight: 56, normalDefense: 52, normalVitality: 135, normalDexterity: 95, normalAttunement: 80,
    breakGaugeByTier: { normal: 115, elite: 145, leader: 175, boss: 210 },
    expRewardByTier: { normal: 75, elite: 210, leader: 340, boss: 760 },
    normalSilverReward: 34,
  },
  grandmaster: {
    normalHpRange: [11_000, 15_000], eliteHp: 32_000, leaderHp: 52_000, bossHpRange: [85_000, 85_000],
    normalMight: 115, normalDefense: 105, normalVitality: 245, normalDexterity: 175, normalAttunement: 155,
    breakGaugeByTier: { normal: 130, elite: 170, leader: 215, boss: 265 },
    expRewardByTier: { normal: 160, elite: 440, leader: 720, boss: 1_600 },
    normalSilverReward: 62,
  },
  great_grandmaster: {
    normalHpRange: [32_000, 45_000], eliteHp: 95_000, leaderHp: 140_000, bossHpRange: [180_000, 260_000],
    normalMight: 195, normalDefense: 180, normalVitality: 390, normalDexterity: 280, normalAttunement: 260,
    breakGaugeByTier: { normal: 145, elite: 195, leader: 245, boss: 320 },
    expRewardByTier: { normal: 320, elite: 880, leader: 1_450, boss: 3_200 },
    normalSilverReward: 110,
  },
  martial_sovereign: {
    normalHpRange: [75_000, 98_000], eliteHp: 220_000, leaderHp: 340_000, bossHpRange: [480_000, 620_000],
    normalMight: 290, normalDefense: 265, normalVitality: 520, normalDexterity: 370, normalAttunement: 350,
    breakGaugeByTier: { normal: 155, elite: 205, leader: 255, boss: 330 },
    expRewardByTier: { normal: 580, elite: 1_550, leader: 2_600, boss: 5_800 },
    normalSilverReward: 180,
  },
  martial_monarch: {
    normalHpRange: [140_000, 185_000], eliteHp: 410_000, leaderHp: 640_000, bossHpRange: [900_000, 1_150_000],
    normalMight: 410, normalDefense: 370, normalVitality: 660, normalDexterity: 460, normalAttunement: 450,
    breakGaugeByTier: { normal: 165, elite: 215, leader: 265, boss: 340 },
    expRewardByTier: { normal: 950, elite: 2_500, leader: 4_200, boss: 9_600 },
    normalSilverReward: 280,
  },
}

interface ArchetypeMultipliers {
  readonly hpPos01: number; readonly mightMult: number; readonly defenseMult: number
  readonly speedMult: number; readonly critBonus: number
}

const ARCHETYPE_MULTIPLIERS: Readonly<Record<EnemyArchetypeRole, ArchetypeMultipliers>> = {
  melee_bruiser: { hpPos01: 0.45, mightMult: 1.0, defenseMult: 1.05, speedMult: 1.0, critBonus: 0.02 },
  spear_vanguard: { hpPos01: 0.85, mightMult: 1.04, defenseMult: 1.15, speedMult: 0.96, critBonus: 0.02 },
  ranged_archer: { hpPos01: 0.12, mightMult: 0.96, defenseMult: 0.82, speedMult: 1.08, critBonus: 0.06 },
  poison_adept: { hpPos01: 0.28, mightMult: 1.02, defenseMult: 0.88, speedMult: 1.02, critBonus: 0.04 },
  elite_champion: { hpPos01: 0.65, mightMult: 1.05, defenseMult: 1.08, speedMult: 1.04, critBonus: 0.05 },
  world_boss: { hpPos01: 0.8, mightMult: 1.08, defenseMult: 1.1, speedMult: 1.05, critBonus: 0.08 },
  training_dummy: { hpPos01: 0.5, mightMult: 0.25, defenseMult: 0.75, speedMult: 0.6, critBonus: 0 },
}

const TIER_STAT_MULT: Readonly<Record<WorldEnemyTier, { readonly might: number; readonly defense: number; readonly silver: number }>> = {
  normal: { might: 1.0, defense: 1.0, silver: 1.0 },
  elite: { might: 1.42, defense: 1.32, silver: 2.6 },
  leader: { might: 1.72, defense: 1.52, silver: 4.5 },
  boss: { might: 2.15, defense: 1.78, silver: 10.0 },
}

const AURA_STAT_TABLE: Readonly<Record<Jx1AuraAffixId, {
  readonly hp: number; readonly spd: number; readonly reflect: number
  readonly res: number; readonly crit: number; readonly might: number; readonly enrage: number; readonly poison: boolean
}>> = {
  phan_chan: { hp: 0.1, spd: 0, reflect: 0.12, res: 0, crit: 0, might: 0, enrage: 0, poison: false },
  tat_phong: { hp: 0, spd: 0.25, reflect: 0, res: 0, crit: 0, might: 0, enrage: 0, poison: false },
  thiet_huyet: { hp: 0.6, spd: 0, reflect: 0, res: 8, crit: 0, might: 0, enrage: 0, poison: false },
  doc_vu: { hp: 0.15, spd: 0, reflect: 0, res: 0, crit: 0, might: 0, enrage: 0, poison: true },
  ho_khang: { hp: 0.25, spd: 0, reflect: 0, res: 28, crit: 0, might: 0, enrage: 0, poison: false },
  cuong_bao: { hp: 0.2, spd: 0.15, reflect: 0, res: 0, crit: 0.12, might: 0.15, enrage: 0.4, poison: false },
}

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min
}

function lerp(min: number, max: number, t01: number): number {
  return min + (max - min) * clamp(t01, 0, 1)
}

export function computeJx1AuraStatBonuses(auras: readonly Jx1AuraAffixId[] | undefined): EnemyJx1AuraStatBonuses {
  let maxHpBonusPct = 0
  let speedBonusPct = 0
  let meleeReflectPct = 0
  let resistanceBonus = 0
  let critRateBonus = 0
  let mightBonusPct = 0
  let enrageBelowHpRatio = 0
  let hasPoisonAura = false
  for (const aura of auras ?? []) {
    const def = AURA_STAT_TABLE[aura]
    if (!def) continue
    maxHpBonusPct += def.hp
    speedBonusPct += def.spd
    meleeReflectPct += def.reflect
    resistanceBonus += def.res
    critRateBonus += def.crit
    mightBonusPct += def.might
    enrageBelowHpRatio = Math.max(enrageBelowHpRatio, def.enrage)
    if (def.poison) hasPoisonAura = true
  }
  return {
    maxHpBonusPct, speedBonusPct, meleeReflectPct: clamp(meleeReflectPct, 0, 0.35),
    resistanceBonus, critRateBonus, mightBonusPct, enrageBelowHpRatio, hasPoisonAura,
  }
}

const REGIONAL_RAW_DROP_TABLES: Readonly<Record<RealmId, readonly EnemyRawDropEntry[]>> = {
  postnatal: [
    { materialId: 'quang_sat', minQty: 1, maxQty: 2, dropChance01: 0.48 },
    { materialId: 'go_tho', minQty: 1, maxQty: 2, dropChance01: 0.45 },
    { materialId: 'cao_luong', minQty: 1, maxQty: 1, dropChance01: 0.24 },
    { materialId: 'cam_thao', minQty: 1, maxQty: 1, dropChance01: 0.22 },
    { materialId: 'to_tam', minQty: 1, maxQty: 1, dropChance01: 0.18 },
  ],
  innate: [
    { materialId: 'quang_sat', minQty: 2, maxQty: 3, dropChance01: 0.5 },
    { materialId: 'tinh_luyen_thiet', minQty: 1, maxQty: 2, dropChance01: 0.36 },
    { materialId: 'to_tam', minQty: 1, maxQty: 2, dropChance01: 0.32 },
    { materialId: 'phuc_linh', minQty: 1, maxQty: 1, dropChance01: 0.25 },
    { materialId: 'doan_bao_thach', minQty: 1, maxQty: 1, dropChance01: 0.16 },
  ],
  grandmaster: [
    { materialId: 'tinh_luyen_thiet', minQty: 2, maxQty: 3, dropChance01: 0.52 },
    { materialId: 'huyen_thiet_tinh', minQty: 1, maxQty: 2, dropChance01: 0.34 },
    { materialId: 'lua_tuyet', minQty: 1, maxQty: 1, dropChance01: 0.28 },
    { materialId: 'nhan_sam', minQty: 1, maxQty: 1, dropChance01: 0.24 },
    { materialId: 'doan_bao_thach', minQty: 1, maxQty: 2, dropChance01: 0.26 },
  ],
  great_grandmaster: [
    { materialId: 'huyen_thiet_tinh', minQty: 2, maxQty: 3, dropChance01: 0.55 },
    { materialId: 'lua_tuyet', minQty: 1, maxQty: 2, dropChance01: 0.42 },
    { materialId: 'thien_tinh_thiet', minQty: 1, maxQty: 1, dropChance01: 0.22 },
    { materialId: 'linh_chi', minQty: 1, maxQty: 1, dropChance01: 0.26 },
    { materialId: 'man_da_la', minQty: 1, maxQty: 1, dropChance01: 0.22 },
  ],
  martial_sovereign: [
    { materialId: 'huyen_thiet_tinh', minQty: 2, maxQty: 4, dropChance01: 0.6 },
    { materialId: 'lua_tuyet', minQty: 2, maxQty: 3, dropChance01: 0.5 },
    { materialId: 'thien_tinh_thiet', minQty: 1, maxQty: 2, dropChance01: 0.32 },
  ],
  martial_monarch: [
    { materialId: 'huyen_thiet_tinh', minQty: 3, maxQty: 5, dropChance01: 0.65 },
    { materialId: 'lua_tuyet', minQty: 2, maxQty: 4, dropChance01: 0.55 },
    { materialId: 'thien_tinh_thiet', minQty: 1, maxQty: 2, dropChance01: 0.4 },
  ],
}

export function getEnemyRegionalDropTable(input: {
  readonly realmId: RealmId
  readonly tier: WorldEnemyTier
  readonly isImmortalDummy?: boolean
  readonly zoneId?: string
}): readonly EnemyRawDropEntry[] {
  if (input.isImmortalDummy) return []
  const baseTable = REGIONAL_RAW_DROP_TABLES[input.realmId] ?? REGIONAL_RAW_DROP_TABLES.postnatal
  const tierChanceMult = input.tier === 'boss' ? 1.65 : input.tier === 'leader' ? 1.4 : input.tier === 'elite' ? 1.25 : 1.0
  const tierQtyBonus = input.tier === 'boss' ? 2 : input.tier === 'leader' || input.tier === 'elite' ? 1 : 0
  const scaled = baseTable.map((entry) => ({
    materialId: entry.materialId,
    minQty: entry.minQty + (input.tier === 'boss' ? 1 : 0),
    maxQty: entry.maxQty + tierQtyBonus,
    dropChance01: Number(clamp(entry.dropChance01 * tierChanceMult, 0.05, 1.0).toFixed(4)),
  }))
  if (input.zoneId === 'sect_ngu_doc') {
    scaled.push({ materialId: 'doan_truong_thao', minQty: 1, maxQty: 1 + tierQtyBonus, dropChance01: input.tier === 'boss' ? 0.9 : 0.32 })
  } else if (input.zoneId === 'sect_dao_hoa_dao') {
    const bonusChance = input.tier === 'boss' ? 0.95 : 0.3
    const existingIdx = scaled.findIndex((entry) => entry.materialId === 'lua_tuyet')
    if (existingIdx >= 0) {
      const prev = scaled[existingIdx]!
      scaled[existingIdx] = {
        ...prev,
        maxQty: Math.max(prev.maxQty, 1 + tierQtyBonus),
        dropChance01: Math.max(prev.dropChance01, bonusChance),
      }
    } else {
      scaled.push({ materialId: 'lua_tuyet', minQty: 1, maxQty: 1 + tierQtyBonus, dropChance01: bonusChance })
    }
  }
  return scaled
}

export function rollEnemyRawMaterialDrops(input: {
  readonly dropTable: readonly EnemyRawDropEntry[]
  readonly fortuneYieldBonusRate?: number
  readonly rng?: () => number
}): Record<string, number> {
  const rolls: Record<string, number> = {}
  const rng = input.rng ?? Math.random
  const fortuneBonus = clamp(input.fortuneYieldBonusRate ?? 0, 0, 1)
  for (const entry of input.dropTable) {
    const roll = clamp(rng(), 0, 0.999999)
    if (roll >= clamp(entry.dropChance01 * (1 + fortuneBonus * 0.5), 0, 1)) continue
    const span = Math.max(1, entry.maxQty - entry.minQty + 1)
    const qty = entry.minQty + Math.floor(clamp(rng(), 0, 0.999999) * span)
    if (qty > 0) rolls[entry.materialId] = (rolls[entry.materialId] ?? 0) + qty
  }
  return rolls
}

export interface BuildV3EnemyStatsInput {
  readonly realmId: RealmId; readonly tier: WorldEnemyTier; readonly zoneTierIndex: number
  readonly zoneId?: string; readonly element?: ElementOrPhysical; readonly archetypeRole?: EnemyArchetypeRole
  readonly jx1Auras?: readonly Jx1AuraAffixId[]; readonly hpBandFactor?: number; readonly maxHpBonus?: number
  readonly speedOverride?: number; readonly isImmortalDummy?: boolean; readonly isStarterZoneBand?: boolean
}

export interface V3EnemyResolvedProfile {
  readonly stats: ResolvedCombatStats; readonly maxBreakGauge: number
  readonly combatExpReward: number; readonly silverReward: number
  readonly dropTable: readonly EnemyRawDropEntry[]; readonly auraBonuses: EnemyJx1AuraStatBonuses
}

function resolveBaseEnemyMaxHp(
  band: RealmTierBand, tier: WorldEnemyTier, archetypePos01: number, isStarterZoneBand: boolean, isImmortalDummy: boolean,
): number {
  if (isImmortalDummy) return 2_500
  if (tier === 'boss') return Math.round(lerp(band.bossHpRange[0], band.bossHpRange[1], archetypePos01))
  if (tier === 'leader') return band.leaderHp
  if (tier === 'elite') return band.eliteHp
  const range = isStarterZoneBand ? STARTER_BANDIT_HP_RANGE : band.normalHpRange
  return Math.round(lerp(range[0], range[1], archetypePos01))
}

function resolveEnemyRole(input: BuildV3EnemyStatsInput): EnemyArchetypeRole {
  if (input.archetypeRole) return input.archetypeRole
  if (input.isImmortalDummy) return 'training_dummy'
  if (input.tier === 'boss') return 'world_boss'
  return input.tier === 'elite' || input.tier === 'leader' ? 'elite_champion' : 'melee_bruiser'
}

const COMPACT_ENEMY_K_BY_REALM: Readonly<Record<string, number>> = {
  postnatal: 110,
  innate: 220,
  grandmaster: 360,
  great_grandmaster: 480,
  martial_sovereign: 620,
}

function resolveCompactEnemyK(realmId: string): number {
  return COMPACT_ENEMY_K_BY_REALM[realmId] ?? 800
}

function resolveElementalResistanceBoost(tier: BuildV3EnemyStatsInput['tier']): number {
  if (tier === 'boss') return 25
  if (tier === 'leader' || tier === 'elite') return 18
  return 12
}

function buildEnemyElementalPowers(
  elem: BuildV3EnemyStatsInput['element'],
  attunement: number,
  elemPowerBoost: number,
): Pick<ResolvedCombatStats, 'woodPower' | 'firePower' | 'earthPower' | 'metalPower' | 'waterPower'> {
  return {
    woodPower: elem === 'wood' ? elemPowerBoost : attunement,
    firePower: elem === 'fire' ? elemPowerBoost : attunement,
    earthPower: elem === 'earth' ? elemPowerBoost : attunement,
    metalPower: elem === 'metal' ? elemPowerBoost : attunement,
    waterPower: elem === 'water' ? elemPowerBoost : attunement,
  }
}

function buildEnemyElementalResistances(
  elem: BuildV3EnemyStatsInput['element'],
  uniformAuraRes: number,
  elemResBoost: number,
): Pick<ResolvedCombatStats, 'woodResistance' | 'fireResistance' | 'earthResistance' | 'metalResistance' | 'waterResistance'> {
  return {
    woodResistance: uniformAuraRes + (elem === 'wood' ? elemResBoost : 0),
    fireResistance: uniformAuraRes + (elem === 'fire' ? elemResBoost : 0),
    earthResistance: uniformAuraRes + (elem === 'earth' ? elemResBoost : 0),
    metalResistance: uniformAuraRes + (elem === 'metal' ? elemResBoost : 0),
    waterResistance: uniformAuraRes + (elem === 'water' ? elemResBoost : 0),
  }
}

function buildEnemyHyperbolicRates(input: {
  readonly armorRating: number
  readonly vitality: number
  readonly intelligence: number
  readonly attunement: number
  readonly compactEnemyK: number
}): Pick<
  ResolvedCombatStats,
  | 'armorMitigationPercent'
  | 'criticalAvoidance'
  | 'critDamageReductionPercent'
  | 'ailmentResistPercent'
  | 'ailmentPotencyPercent'
> {
  const { armorRating, vitality, intelligence, attunement, compactEnemyK } = input
  return {
    armorMitigationPercent: clamp(computeHyperbolicRate(armorRating, 0.72, compactEnemyK), 0, 0.72),
    criticalAvoidance: clamp(computeHyperbolicRate(vitality * 0.7, 0.4, compactEnemyK), 0, 0.45),
    critDamageReductionPercent: clamp(computeHyperbolicRate(vitality * 0.7, 0.35, compactEnemyK), 0, 0.4),
    ailmentResistPercent: clamp(computeHyperbolicRate(intelligence * 0.8, 0.65, compactEnemyK), 0, 0.7),
    ailmentPotencyPercent: clamp(computeHyperbolicRate(attunement * 0.8, 1.0, compactEnemyK), 0, 1.2),
  }
}

export function buildV3EnemyResolvedStats(input: BuildV3EnemyStatsInput): V3EnemyResolvedProfile {
  const band = REALM_ENEMY_SCALING_TABLE[input.realmId] ?? REALM_ENEMY_SCALING_TABLE.postnatal
  const roleMult = ARCHETYPE_MULTIPLIERS[resolveEnemyRole(input)]
  const tierMult = TIER_STAT_MULT[input.tier]
  const auraBonuses = computeJx1AuraStatBonuses(input.jx1Auras)
  const hpPos = input.hpBandFactor !== undefined ? clamp(input.hpBandFactor, 0, 1) : roleMult.hpPos01
  const isStarterBand = Boolean(input.isStarterZoneBand || (input.realmId === 'postnatal' && input.zoneId === 'zone_starter_courtyard'))
  const baseHp = resolveBaseEnemyMaxHp(band, input.tier, hpPos, isStarterBand, Boolean(input.isImmortalDummy))
  const maxHp = Math.max(1, Math.round(baseHp * (1 + auraBonuses.maxHpBonusPct)) + Math.max(0, Math.round(input.maxHpBonus ?? 0)))

  const starterMightScale = isStarterBand && input.tier === 'normal' ? 0.85 : 1
  const might = Math.max(10, Math.round(band.normalMight * tierMult.might * roleMult.mightMult * starterMightScale * (1 + auraBonuses.mightBonusPct)))
  const defense = Math.max(10, Math.round(band.normalDefense * tierMult.defense * roleMult.defenseMult))
  const vitality = clamp(Math.round(band.normalVitality * tierMult.defense * (input.isImmortalDummy ? 0.6 : 1)), 10, 14_000)
  const strength = clamp(Math.round(might * 1.4), 10, 14_000)
  const dexterity = clamp(Math.round(band.normalDexterity * (input.tier === 'boss' ? 1.25 : 1)), 10, 14_000)
  const attunement = clamp(Math.round(band.normalAttunement * tierMult.might * 0.85), 10, 14_000)
  const intelligence = clamp(Math.round(attunement * 0.9), 10, 14_000)
  const speed = Math.max(10, Math.round((input.speedOverride ?? 96) * roleMult.speedMult * (1 + auraBonuses.speedBonusPct)))
  const zoneScale = buildZoneRatingScale(input.zoneTierIndex, DEFAULT_RATING_BASE_K)
  const compactEnemyK = resolveCompactEnemyK(input.realmId)
  const armorRating = Math.max(0, defense * 1.25)
  const uniformAuraRes = auraBonuses.resistanceBonus
  const elem = input.element
  const elemPowerBoost = Math.round(attunement * 1.25)
  const elemResBoost = resolveElementalResistanceBoost(input.tier)

  const stats: ResolvedCombatStats = {
    strength, dexterity, intelligence, attunement, vitality, maxHp, maxMp: Math.max(0, Math.round(120 + intelligence * 2)),
    wardMax: 0, maxEarthArmor: 0,
    hpRegenPerSecond: Math.max(0, Number((1 + vitality * 0.04).toFixed(2))),
    mpRegenPerSecond: Math.max(0, Number((3 + intelligence * 0.08).toFixed(2))),
    speed, moveSpeedMultiplier: clamp(1 + auraBonuses.speedBonusPct * 0.8, 0.5, 2.0), might, defense,
    ...buildEnemyElementalPowers(elem, attunement, elemPowerBoost),
    primordialPower: 0,
    ...buildEnemyElementalResistances(elem, uniformAuraRes, elemResBoost),
    woodPenetration: 0, firePenetration: 0, earthPenetration: 0, metalPenetration: 0, waterPenetration: 0,
    accuracyRating: Math.round(dexterity * 1.4), evasionRating: Math.round(dexterity * 0.65), armorRating,
    critRating: Math.round(dexterity * 0.9), critDamageRating: Math.round(strength * 0.8),
    critAvoidanceRating: Math.round(vitality * 0.75), guardRating: Math.round(vitality * 0.65),
    ailmentResistRating: Math.round(intelligence * 0.9), ailmentPotencyRating: Math.round(attunement * 0.9),
    ...buildEnemyHyperbolicRates({ armorRating, vitality, intelligence, attunement, compactEnemyK }),
    criticalRate: clamp(0.05 + roleMult.critBonus + auraBonuses.critRateBonus, 0, 0.75),
    criticalDamage: input.tier === 'boss' ? 1.7 : 1.5,
    blockChance: input.tier === 'boss' ? 0.1 : 0.05, blockEffectiveness: 0.35,
    enduranceThreshold: Math.round(vitality * 0.5), endurancePercent: 0.2,
    manaShieldPercent: 0, wardBreakDamagePercent: 0, leechPercent: 0, healingEffectivenessPercent: 0,
    skillDamagePercent: 0, finalDamagePercent: 0, finalDamageReductionPercent: 0, dotResistancePercent: 0,
    chanceToIgnoreResistance: 0, reactionEffectPercent: 0, cooldownReductionPercent: 0, zoneScale,
  }

  return {
    stats,
    maxBreakGauge: input.isImmortalDummy ? 0 : band.breakGaugeByTier[input.tier],
    combatExpReward: input.isImmortalDummy ? 0 : band.expRewardByTier[input.tier],
    silverReward: input.isImmortalDummy ? 0 : Math.round(band.normalSilverReward * tierMult.silver),
    dropTable: getEnemyRegionalDropTable({ realmId: input.realmId, tier: input.tier, isImmortalDummy: input.isImmortalDummy, zoneId: input.zoneId }),
    auraBonuses,
  }
}
