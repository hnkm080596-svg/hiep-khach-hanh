// Deterministic 60Hz combat effect engine for Wuxia v3.2 Heart Method Talents (26 Thien Phu Tam Phap)
// and Guantong synergies (6 mainScroll x spellGroup combos).
// Zero Vue/Pinia/Three/world-combat imports to maintain strict unidirectional flow.

import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import type { CombatEntity } from '../contracts/combat'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { EntityVitalsSystem } from './EntityVitalsSystem'

const MAX_SUC_THE_STACKS = 3
const SUC_THE_BONUS_PER_STACK = 0.18
const PRAJNA_DEBUFF_BONUS_PER_TYPE = 0.08
const PRAJNA_DEBUFF_BONUS_MAX = 0.24
const ROU_BEATS_GANG_BONUS_PCT = 0.08
const SWORD_ARRAY_BONUS_PCT = 0.06
const DAT_MA_GUANTONG_ARMOR_PEN = 0.1
const ANTI_YIN_THANH_PHONG_MULT = 0.82
const ANTI_YIN_THUAN_DUONG_MULT = 0.80
const ANTI_POISON_BACH_DOC_MULT = 0.70
const KIM_CANG_THORNS_RATIO = 0.15
const TINH_CONG_THORNS_RATIO = 0.18
const HAU_KY_THORNS_RATIO = 0.2
const MAX_THORNS_REFLECT_RATIO = 0.5
const THAI_CUC_QI_RESTORE_RATIO = 0.25
const TAY_TUY_QI_RESTORE_RATIO = 0.15
const TU_TIEU_SPLASH_RATIO = 0.35
const DICH_CAN_SPLASH_RATIO = 0.30
const NGO_CAU_SPLASH_RATIO = 0.28
const THUAN_DUONG_SPLASH_RATIO = 0.28
const MAX_SPLASH_RATIO = 0.7
const THAT_TIET_WAVE_RATIO = 0.25
const DISPEL_CHANCE_SWORD = 0.5
const DISPEL_CHANCE_DEFAULT = 0.35
const CO_BAN_FLAT_HP_REGEN_PER_TICK = 10
const BOI_NGUYEN_FLAT_MP_REGEN_PER_TICK = 6

export interface XinfaTickRegenEffects {
  readonly flatHpRegenPerTick: number
  readonly flatMpRegenPerTick: number
}

export interface XinfaOffensiveModifiers {
  readonly extraTotalDamagePct: number
  readonly extraArmorPenRate: number
  readonly forceGuaranteedCrit: boolean
  readonly guaranteedCritMinMultiplier: number
  readonly sucTheBonusApplied: number
}

export interface XinfaDefensiveModifiers {
  readonly incomingDamageMultiplier: number
  readonly antiYinReductionApplied: boolean
  readonly thornsReflectFraction: number
}

export interface XinfaPostHitEffects {
  readonly reflectedDamage: number
  readonly qiRestored: number
  readonly splashDamage: number
  readonly splashRadiusPx: number
  readonly multiStrikeWaveDamage: number
  readonly dispelAttemptChance: number
  readonly armorShredBonusFraction: number
}

export interface XinfaWorldTargetActor {
  readonly id: string
  readonly position: { readonly x: number; readonly y: number }
  readonly combatEntity: CombatEntity
  readonly actorState?: string
}

export interface XinfaWorldTimedStatusPort {
  applyArmorShred(targetId: string, fraction: number, durationSec: number): void
  getArmorShredFraction(targetId: string): number
  getSlowFraction(targetId: string): number
  getHealCutFraction(targetId: string): number
  getAttackSlowFraction(targetId: string): number
  isStaggered(targetId: string): boolean
  getActiveDotStacks(targetId: string): number
  clearCasterTempBuff?(casterId: string, buffId: string): void
  dispelEnemyPositiveBuff?(target: XinfaWorldTargetActor, vitals: EntityVitalsSystem): boolean
}

function resolveActiveXinfaCombatTags(
  activePassiveIds?: readonly string[],
  extraTags?: readonly string[],
): ReadonlySet<string> {
  const tags = new Set<string>()
  for (const id of activePassiveIds ?? []) {
    if (!id) continue
    tags.add(id)
    for (const tag of SHARED_PASSIVES_BY_ID_V3.get(id)?.specialEffectTags ?? []) tags.add(tag)
  }
  for (const tag of extraTags ?? []) {
    if (tag) tags.add(tag)
  }
  return tags
}

function hasAnyTag(tags: ReadonlySet<string>, ...candidates: readonly string[]): boolean {
  return candidates.some((tag) => tags.has(tag))
}

export function evaluateXinfaTickRegen(input: {
  readonly activePassiveIds?: readonly string[]
  readonly extraTags?: readonly string[]
}): XinfaTickRegenEffects {
  const tags = resolveActiveXinfaCombatTags(input.activePassiveIds, input.extraTags)
  let flatHpRegenPerTick = 0
  let flatMpRegenPerTick = 0
  if (hasAnyTag(tags, 'psv_co_ban', 'co_ban_tho_nap')) {
    flatHpRegenPerTick += CO_BAN_FLAT_HP_REGEN_PER_TICK
  }
  if (hasAnyTag(tags, 'psv_boi_nguyen', 'boi_nguyen_dao_dan')) {
    flatMpRegenPerTick += BOI_NGUYEN_FLAT_MP_REGEN_PER_TICK
  }
  for (const id of input.activePassiveIds ?? []) {
    if (!id || id === 'psv_co_ban' || id === 'psv_boi_nguyen') continue
    const flat = SHARED_PASSIVES_BY_ID_V3.get(id)?.flatStats
    if (!flat) continue
    if (typeof flat.flatHpRegenPerTick === 'number' && Number.isFinite(flat.flatHpRegenPerTick) && flat.flatHpRegenPerTick > 0) {
      flatHpRegenPerTick += flat.flatHpRegenPerTick
    }
    if (typeof flat.flatMpRegenPerTick === 'number' && Number.isFinite(flat.flatMpRegenPerTick) && flat.flatMpRegenPerTick > 0) {
      flatMpRegenPerTick += flat.flatMpRegenPerTick
    }
  }
  return {
    flatHpRegenPerTick: Math.max(0, Math.round(flatHpRegenPerTick)),
    flatMpRegenPerTick: Math.max(0, Math.round(flatMpRegenPerTick)),
  }
}

export function evaluateXinfaOffensiveModifiers(input: {
  readonly attackerPassiveIds?: readonly string[]
  readonly attackerSpecialTags?: readonly string[]
  readonly guantongEffectIds?: readonly string[]
  readonly skillPianxiang: PianxiangId
  readonly skillDamageType: 'internal' | 'external'
  readonly skillWeaponLock?: WeaponMasteryKey
  readonly defenderMainPianxiang: PianxiangId | null
  readonly targetIsDebuffed?: boolean
  readonly distinctDebuffCount?: number
  readonly sucTheStacks?: number
  readonly isCounterHit?: boolean
}): XinfaOffensiveModifiers {
  const tags = resolveActiveXinfaCombatTags(input.attackerPassiveIds, input.attackerSpecialTags)
  const gtSet = new Set(input.guantongEffectIds ?? [])
  let extraTotalDamagePct = 0
  let extraArmorPenRate = 0
  let sucTheBonusApplied = 0

  if (hasAnyTag(tags, 'passive_vd_thai_cuc_suc_the', 'suc_the_3_stacks')) {
    const clampedStacks = Math.max(0, Math.min(MAX_SUC_THE_STACKS, Number.isFinite(input.sucTheStacks) ? Math.trunc(input.sucTheStacks!) : 0))
    if (clampedStacks > 0) {
      sucTheBonusApplied = Number((clampedStacks * SUC_THE_BONUS_PER_STACK).toFixed(4))
      extraTotalDamagePct += sucTheBonusApplied
    }
  }
  if (hasAnyTag(tags, 'passive_tl_ban_nhuoc_pha_chuong', 'ban_nhuoc_pha_chuong')) {
    const types = input.distinctDebuffCount ?? (input.targetIsDebuffed ? 1 : 0)
    if (types > 0) extraTotalDamagePct += Math.min(PRAJNA_DEBUFF_BONUS_MAX, types * PRAJNA_DEBUFF_BONUS_PER_TYPE)
  }
  if (input.skillPianxiang === 'rou' && input.defenderMainPianxiang === 'gang' && hasAnyTag(tags, 'passive_vd_hu_thuc_phan_chan', 'rou_beats_gang')) {
    extraTotalDamagePct += ROU_BEATS_GANG_BONUS_PCT
  }
  if (input.skillWeaponLock === 'kiem' && hasAnyTag(tags, 'passive_vd_that_tiet_dong_tam', 'sword_array_resonance')) {
    extraTotalDamagePct += SWORD_ARRAY_BONUS_PCT
  }
  if (gtSet.has('dat_ma_pha_giap_kinh')) extraArmorPenRate += DAT_MA_GUANTONG_ARMOR_PEN

  return {
    extraTotalDamagePct: Number(extraTotalDamagePct.toFixed(4)),
    extraArmorPenRate: Number(extraArmorPenRate.toFixed(4)),
    forceGuaranteedCrit: false,
    guaranteedCritMinMultiplier: 1,
    sucTheBonusApplied,
  }
}

export function evaluateXinfaDefensiveModifiers(input: {
  readonly defenderPassiveIds?: readonly string[]
  readonly defenderSpecialTags?: readonly string[]
  readonly incomingPianxiang: PianxiangId
}): XinfaDefensiveModifiers {
  const tags = resolveActiveXinfaCombatTags(input.defenderPassiveIds, input.defenderSpecialTags)
  const isYinOrDu = input.incomingPianxiang === 'yin' || input.incomingPianxiang === 'du'
  let incomingMult = 1.0
  let antiYinReductionApplied = false
  if (isYinOrDu && hasAnyTag(tags, 'passive_tl_thanh_phong_phat_son', 'thanh_phong_phat_son')) {
    incomingMult *= ANTI_YIN_THANH_PHONG_MULT
    antiYinReductionApplied = true
  }
  if (isYinOrDu && hasAnyTag(tags, 'passive_vd_thuan_duong_chan_khi', 'thuan_duong_chan_khi')) {
    incomingMult *= ANTI_YIN_THUAN_DUONG_MULT
    antiYinReductionApplied = true
  }
  if (input.incomingPianxiang === 'du' && hasAnyTag(tags, 'passive_gh_bach_doc_bat_xam', 'bach_doc_bat_xam')) {
    incomingMult *= ANTI_POISON_BACH_DOC_MULT
    antiYinReductionApplied = true
  }

  let thornsReflectFraction = 0
  if (hasAnyTag(tags, 'passive_tl_kim_cang_no_muc', 'thorns_reflect_15pct')) thornsReflectFraction += KIM_CANG_THORNS_RATIO
  if (hasAnyTag(tags, 'passive_vd_tinh_cong_hu_thuc', 'tinh_cong_reflect_18pct')) thornsReflectFraction += TINH_CONG_THORNS_RATIO
  if (hasAnyTag(tags, 'passive_vd_hau_ky_vo_cuc', 'thorns_reflect_20pct')) thornsReflectFraction += HAU_KY_THORNS_RATIO

  return {
    incomingDamageMultiplier: Number(Math.max(0.15, incomingMult).toFixed(4)),
    antiYinReductionApplied,
    thornsReflectFraction: Math.min(MAX_THORNS_REFLECT_RATIO, Number(thornsReflectFraction.toFixed(4))),
  }
}

function resolveXinfaPostHitSplash(
  atkTags: ReadonlySet<string>,
  gtSet: ReadonlySet<string>,
  allowAutoSplash: boolean,
): { readonly splashRatio: number; readonly splashRadiusPx: number } {
  let splashRatio = 0
  let splashRadiusPx = 0
  if (allowAutoSplash && hasAnyTag(atkTags, 'passive_vd_tu_tieu_tien_xa', 'tu_tieu_tien_xa')) {
    splashRatio += TU_TIEU_SPLASH_RATIO
    splashRadiusPx = Math.max(splashRadiusPx, 95)
  }
  if ((allowAutoSplash && hasAnyTag(atkTags, 'passive_tl_tay_tuy_bat_hoai', 'tay_tuy_bat_hoai')) || gtSet.has('dich_can_phat_quang_chan')) {
    splashRatio += DICH_CAN_SPLASH_RATIO
    splashRadiusPx = Math.max(splashRadiusPx, 115)
  }
  if (allowAutoSplash && hasAnyTag(atkTags, 'passive_gh_ngo_cau_suong_tuyet', 'ngo_cau_suong_tuyet')) {
    splashRatio += NGO_CAU_SPLASH_RATIO
    splashRadiusPx = Math.max(splashRadiusPx, 110)
  }
  if (gtSet.has('thuan_duong_chan_hoa')) {
    splashRatio += THUAN_DUONG_SPLASH_RATIO
    splashRadiusPx = Math.max(splashRadiusPx, 110)
  }
  if (gtSet.has('cuu_duong_phat_hoa')) {
    splashRatio += 0.25
    splashRadiusPx = Math.max(splashRadiusPx, 105)
  }
  if (allowAutoSplash && gtSet.has('tien_thien_luong_nghi_hoi_khi')) {
    splashRatio += 0.28
    splashRadiusPx = Math.max(splashRadiusPx, 115)
  }
  return { splashRatio, splashRadiusPx }
}

function computeXinfaGuantongQiRestore(gtSet: ReadonlySet<string>, mpCost: number, allowAutoQi: boolean): number {
  if (mpCost <= 0) return 0
  let restored = 0
  if (gtSet.has('thai_cuc_hoi_khi_25pct')) restored += Math.max(1, Math.round(mpCost * THAI_CUC_QI_RESTORE_RATIO))
  if (allowAutoQi && gtSet.has('tay_tuy_pham_am_hoi_mach')) restored += Math.max(1, Math.round(mpCost * TAY_TUY_QI_RESTORE_RATIO))
  if (allowAutoQi && gtSet.has('tien_thien_luong_nghi_hoi_khi')) restored += Math.max(1, Math.round(mpCost * 0.18))
  return restored
}

function computeXinfaWaveAndShred(
  atkTags: ReadonlySet<string>,
  gtSet: ReadonlySet<string>,
  safeDamage: number,
  skillWeaponLock?: WeaponMasteryKey,
): { multiStrikeWaveDamage: number; dispelAttemptChance: number; armorShredBonusFraction: number } {
  const waveRatio = (gtSet.has('that_tiet_kiem_quang') ? THAT_TIET_WAVE_RATIO : 0) + (gtSet.has('thai_huyen_kiem_y') ? 0.22 : 0)
  const multiStrikeWaveDamage = waveRatio > 0 && safeDamage > 0 ? Math.max(1, Math.round(safeDamage * waveRatio)) : 0
  const dispelAttemptChance = hasAnyTag(atkTags, 'passive_vd_tam_thanh_khu_ta', 'dispel_on_sword')
    ? (skillWeaponLock === 'kiem' ? DISPEL_CHANCE_SWORD : DISPEL_CHANCE_DEFAULT)
    : 0
  const shred =
    (gtSet.has('dat_ma_pha_giap_kinh') ? 0.1 : 0) +
    (gtSet.has('dich_can_phat_quang_chan') ? 0.08 : 0) +
    (hasAnyTag(atkTags, 'passive_tl_dat_ma_pha_giap', 'armor_shatter') ? 0.05 : 0)
  return {
    multiStrikeWaveDamage,
    dispelAttemptChance,
    armorShredBonusFraction: Math.min(0.25, Number(shred.toFixed(4))),
  }
}

export function evaluateXinfaPostHitEffects(input: {
  readonly attackerPassiveIds?: readonly string[]
  readonly attackerSpecialTags?: readonly string[]
  readonly defenderPassiveIds?: readonly string[]
  readonly defenderSpecialTags?: readonly string[]
  readonly defenderCounterRate?: number
  readonly guantongEffectIds?: readonly string[]
  readonly finalDamage: number
  readonly skillMpCost?: number
  readonly skillWeaponLock?: WeaponMasteryKey
  readonly isAutoAttack?: boolean
}): XinfaPostHitEffects {
  const atkTags = resolveActiveXinfaCombatTags(input.attackerPassiveIds, input.attackerSpecialTags)
  const defMod = evaluateXinfaDefensiveModifiers({
    defenderPassiveIds: input.defenderPassiveIds,
    defenderSpecialTags: input.defenderSpecialTags,
    incomingPianxiang: 'gang',
  })
  const gtSet = new Set(input.guantongEffectIds ?? [])
  const safeDamage = Number.isFinite(input.finalDamage) && input.finalDamage > 0 ? input.finalDamage : 0
  const passiveCounterReflect = typeof input.defenderCounterRate === 'number' && Number.isFinite(input.defenderCounterRate)
    ? Math.max(0, input.defenderCounterRate)
    : 0
  const totalReflectFraction = Math.min(MAX_THORNS_REFLECT_RATIO, defMod.thornsReflectFraction + passiveCounterReflect)
  const reflectedDamage = totalReflectFraction > 0 && safeDamage > 0 ? Math.max(1, Math.round(safeDamage * totalReflectFraction)) : 0
  const mpCost = typeof input.skillMpCost === 'number' && Number.isFinite(input.skillMpCost) ? Math.max(0, input.skillMpCost) : 0
  const allowAuto = input.isAutoAttack !== false
  const qiRestored = computeXinfaGuantongQiRestore(gtSet, mpCost, allowAuto)
  const { splashRatio, splashRadiusPx } = resolveXinfaPostHitSplash(atkTags, gtSet, allowAuto)
  const splashDamage = splashRatio > 0 && safeDamage > 0
    ? Math.max(1, Math.round(safeDamage * Math.min(MAX_SPLASH_RATIO, splashRatio)))
    : 0
  const { multiStrikeWaveDamage, dispelAttemptChance, armorShredBonusFraction } = computeXinfaWaveAndShred(
    atkTags,
    gtSet,
    safeDamage,
    input.skillWeaponLock,
  )
  return {
    reflectedDamage,
    qiRestored,
    splashDamage,
    splashRadiusPx,
    multiStrikeWaveDamage,
    dispelAttemptChance,
    armorShredBonusFraction,
  }
}

export class XinfaCombatEffectTracker {
  private sucTheStacks = 0

  reset(): void { this.sucTheStacks = 0 }

  hasSucThePassive(activePassiveIds?: readonly string[]): boolean {
    if (!activePassiveIds || activePassiveIds.length === 0) return false
    return hasAnyTag(resolveActiveXinfaCombatTags(activePassiveIds), 'passive_vd_thai_cuc_suc_the', 'suc_the_3_stacks')
  }

  peekSucTheStacks(activePassiveIds?: readonly string[]): number {
    return this.hasSucThePassive(activePassiveIds) ? this.sucTheStacks : 0
  }

  gainSucTheStack(activePassiveIds?: readonly string[]): number {
    if (!this.hasSucThePassive(activePassiveIds)) return 0
    this.sucTheStacks = Math.min(MAX_SUC_THE_STACKS, this.sucTheStacks + 1)
    return this.sucTheStacks
  }

  consumeSucTheStacks(activePassiveIds?: readonly string[]): number {
    if (!this.hasSucThePassive(activePassiveIds)) { this.sucTheStacks = 0; return 0 }
    const stacks = this.sucTheStacks
    this.sucTheStacks = 0
    return stacks
  }
}

export function isWorldTargetDebuffed(
  target: XinfaWorldTargetActor & { readonly brokenRemainingSec?: number },
  timedStatuses?: XinfaWorldTimedStatusPort,
): boolean {
  if ((target.brokenRemainingSec ?? 0) > 0) return true
  if (!timedStatuses) return false
  return (
    timedStatuses.isStaggered(target.id) ||
    timedStatuses.getArmorShredFraction(target.id) > 0 ||
    timedStatuses.getSlowFraction(target.id) > 0 ||
    timedStatuses.getHealCutFraction(target.id) > 0 ||
    timedStatuses.getAttackSlowFraction(target.id) > 0 ||
    timedStatuses.getActiveDotStacks(target.id) > 0
  )
}

export function applyXinfaPlayerHitWorldEffects(input: {
  readonly effects: XinfaPostHitEffects
  readonly playerEntity: CombatEntity
  readonly primaryTarget: XinfaWorldTargetActor
  readonly allEnemies: readonly XinfaWorldTargetActor[]
  readonly minTargetHp: number
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses?: XinfaWorldTimedStatusPort
  readonly dispelRoll01: number
  readonly applySplashOrWaveDamage?: (enemy: XinfaWorldTargetActor, damage: number) => void
  readonly onSplashEnemyDamaged?: (enemy: XinfaWorldTargetActor) => void
}): { readonly splashHits: number; readonly dispelled: boolean } {
  const { effects, playerEntity, primaryTarget, allEnemies, minTargetHp, vitals, timedStatuses } = input
  const applyDmg = (enemy: XinfaWorldTargetActor, amount: number): void => {
    if (input.applySplashOrWaveDamage) {
      input.applySplashOrWaveDamage(enemy, amount)
    } else {
      vitals.applyDirectDamage(enemy.combatEntity, amount, 'damage', playerEntity.id, minTargetHp)
    }
  }
  if (effects.qiRestored > 0 && playerEntity.alive) {
    vitals.applyRealtimeRegen(playerEntity, { mp: effects.qiRestored }, 'guantong_qi_restore')
  }
  if (effects.armorShredBonusFraction > 0 && primaryTarget.combatEntity.alive) {
    timedStatuses?.applyArmorShred(primaryTarget.id, effects.armorShredBonusFraction, 4.0)
  }
  let dispelled = false
  if (effects.dispelAttemptChance > 0 && primaryTarget.combatEntity.alive && input.dispelRoll01 < effects.dispelAttemptChance) {
    dispelled = timedStatuses?.dispelEnemyPositiveBuff
      ? timedStatuses.dispelEnemyPositiveBuff(primaryTarget, vitals)
      : vitals.dispelActiveWard(primaryTarget.combatEntity)
  }
  if (effects.multiStrikeWaveDamage > 0 && primaryTarget.combatEntity.alive) {
    applyDmg(primaryTarget, effects.multiStrikeWaveDamage)
  }
  let splashHits = 0
  if (effects.splashDamage > 0 && effects.splashRadiusPx > 0) {
    for (const enemy of allEnemies) {
      if (enemy.id === primaryTarget.id || !enemy.combatEntity.alive || enemy.actorState === 'dead') continue
      const dist = Math.hypot(enemy.position.x - primaryTarget.position.x, enemy.position.y - primaryTarget.position.y)
      if (dist <= effects.splashRadiusPx) {
        applyDmg(enemy, effects.splashDamage)
        splashHits += 1
        input.onSplashEnemyDamaged?.(enemy)
      }
    }
  }
  return { splashHits, dispelled }
}

export function applyXinfaReflectWorldEffect(input: {
  readonly reflectedDamage: number
  readonly playerId: string
  readonly attackerEnemy: XinfaWorldTargetActor
  readonly vitals: EntityVitalsSystem
  readonly minTargetHp?: number
  readonly applyDelegatedDamage?: (enemy: XinfaWorldTargetActor, damage: number) => void
}): number {
  if (input.reflectedDamage <= 0 || !input.attackerEnemy.combatEntity.alive) return 0
  if (input.applyDelegatedDamage) {
    input.applyDelegatedDamage(input.attackerEnemy, input.reflectedDamage)
    return input.reflectedDamage
  }
  input.vitals.applyDirectDamage(
    input.attackerEnemy.combatEntity,
    input.reflectedDamage,
    'reflection',
    input.playerId,
    input.minTargetHp ?? 0,
  )
  return input.reflectedDamage
}
