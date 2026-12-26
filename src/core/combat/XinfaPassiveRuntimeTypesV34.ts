// Types, constants, and stateless evaluators for the Wuxia v3.8 16 Heart Method passive runtime.
// Zero Vue/Pinia/Three/world-combat imports to keep unidirectional flow clean.

import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import type { SkillSlotId } from '../contracts/combat'
import type { PianxiangId } from '../pianxiang/pianxiang'
import {
  evaluateTayTuyPreHitBonusPct,
  getCombinedTayTuyTempWard,
  reconcileTayTuyTempWard,
  selectBestManaShieldV34,
  type TayTuyPassiveState,
} from './XinfaTayTuyPassiveHelperV34'

const MAX_PURE_CHU_THIEN_SCALE_COUNT = 90
export const MAX_THIEN_DINH_STACKS = 5
export const MAX_SUC_THE_STACKS = 3
export const MAX_BAN_NHUOC_STACKS = 3
export const MAX_VAN_DOC_STACKS = 6
export const MAX_HUYEN_AM_STACKS = 4

export interface XinfaPassiveStepOutput {
  readonly grantWard: number
  readonly healHp: number
  readonly restoreMp: number
  readonly resetAgileCooldown: boolean
  readonly expireSoDuongWard: boolean
  readonly expireSoDuongWardAmount: number
  readonly vanDocDotTicks: readonly { readonly targetId: string; readonly stacks: number }[]
  readonly tryCleanseSingleDebuff?: boolean
  readonly cleansedSingleDebuff?: boolean
}

export interface XinfaPreHitEvaluation {
  // Dynamic damage bonuses NOT already computed by XinfaCombatEffectsV3 (avoids double-counting
  // sucThe and banNhuoc when forwarded into WuxiaDamagePipeline).
  readonly extraTotalDamagePct: number
  readonly extraCritRate: number
  readonly sucTheStacksUsed: number
  readonly canTriggerMultiHit: boolean
  readonly forceGuaranteedMultiHit: boolean
  readonly forceGuaranteedCrit: boolean
  readonly guaranteedCritMinMultiplier: number
}

export interface XinfaAutoHitOutcome {
  readonly healHp: number
  readonly restoreMp: number
  readonly bonusYinPulseDamage: number
  readonly applyDefShredFraction: number
  readonly applyDefShredDurationSec: number
  readonly applySlowFraction: number
  readonly applyAttackSlowFraction: number
  readonly applySlowDurationSec: number
  readonly applyPoisonStacks: number
}

export interface XinfaDamagedOutcome {
  readonly healHp: number
  readonly restoreMp: number
  readonly grantWard: number
  readonly cleanseSlowAndPoison: boolean
  readonly wardBreakShockwaveDamage: number
  readonly wardBreakShockwaveRadiusPx: number
  readonly wardBreakStaggerSec: number
}

export interface XinfaDodgeOrParryOutcome {
  readonly restoreMp: number
  readonly grantWard: number
}

export interface XinfaIncomingDamageModifiers {
  readonly damageMultiplier: number
  readonly isInvulnerable: boolean
  readonly manaShieldFraction: number
  readonly manaShieldMaxMpFraction?: number
  readonly manaShieldDamagePerMp?: number
  readonly manaShieldMinMpFloorFraction?: number
  readonly immuneToPoisonHazard: boolean
  readonly immuneToSlowAndShred: boolean
  readonly immuneToColdPoisonAttackSlow: boolean
}

export interface XinfaQuyTucReviveResult {
  readonly triggered: boolean
  readonly healHp: number
  readonly restoreMp: number
  readonly invulnDurationSec: number
  readonly knockbackRadiusPx: number
  readonly knockbackPx: number
}

export function collectPassiveTagsV34(activePassiveIds?: readonly string[]): ReadonlySet<string> {
  const tags = new Set<string>()
  for (const id of activePassiveIds ?? []) {
    if (!id) continue
    tags.add(id)
    const def = SHARED_PASSIVES_BY_ID_V3.get(id)
    for (const tag of def?.specialEffectTags ?? []) tags.add(tag)
  }
  return tags
}

export function decTimer(val: number, dt: number): number {
  return val > dt ? val - dt : 0
}

export function computePureChuThienRatio(cleanPerfectChuThienCount: number | undefined): number {
  const safe =
    typeof cleanPerfectChuThienCount === 'number' && Number.isFinite(cleanPerfectChuThienCount)
      ? Math.max(0, cleanPerfectChuThienCount)
      : 0
  return Math.min(1, safe / MAX_PURE_CHU_THIEN_SCALE_COUNT)
}

export function hasCoBanOutOfCombatRegenX2(activePassiveIds?: readonly string[]): boolean {
  return collectPassiveTagsV34(activePassiveIds).has('ooc_regen_x2')
}

export function hasThienTamMissingHpRegen(activePassiveIds?: readonly string[]): boolean {
  return collectPassiveTagsV34(activePassiveIds).has('thien_tam_khi_lieu')
}

export function computeScaledMpRestore(baseMp: number, healingEffectivenessPercent: number): number {
  if (!Number.isFinite(baseMp) || baseMp <= 0) return 0
  const bonus = Number.isFinite(healingEffectivenessPercent) ? Math.max(0, healingEffectivenessPercent) : 0
  return Math.max(1, Math.round(baseMp * (1 + bonus)))
}

function isMainOwnerPassive(
  passiveId: string,
  tags: ReadonlySet<string>,
  mainScrollId: string | null | undefined,
  fallbackMainOnlyTag: string,
): boolean {
  if (mainScrollId !== undefined) {
    return Boolean(mainScrollId) && SHARED_PASSIVES_BY_ID_V3.get(passiveId)?.ownerScrollId === mainScrollId
  }
  return tags.has(fallbackMainOnlyTag)
}

export interface BacMinhPassiveState {
  hapKhiIcd: number
  shieldIcd: number
  wardCd: number
  wardRemainingSec: number
  wardGrantedAmount: number
  absorbPulseSec: number
  lastManaShieldOwner: 'bac_minh' | 'other' | null
}

export function createBacMinhPassiveState(): BacMinhPassiveState {
  return {
    hapKhiIcd: 0,
    shieldIcd: 0,
    wardCd: 0,
    wardRemainingSec: 0,
    wardGrantedAmount: 0,
    absorbPulseSec: 0,
    lastManaShieldOwner: null,
  }
}

export function reconcileAbsorbedTempWards(input: {
  readonly curWard: number
  readonly lastObservedWard: number | null
  readonly soDuongGranted: number
  readonly bacMinh: BacMinhPassiveState
  readonly tayTuy?: TayTuyPassiveState
}): number {
  const { curWard, lastObservedWard, bacMinh, tayTuy } = input
  let soDuong = input.soDuongGranted
  if (curWard <= 0) {
    bacMinh.wardGrantedAmount = 0
    if (tayTuy) reconcileTayTuyTempWard(tayTuy, 0, 0)
    return 0
  }
  if (lastObservedWard !== null && curWard < lastObservedWard) {
    let absorbed = lastObservedWard - curWard
    if (soDuong > 0) {
      const useSo = Math.min(soDuong, absorbed)
      soDuong -= useSo
      absorbed -= useSo
    }
    if (absorbed > 0 && bacMinh.wardGrantedAmount > 0) {
      const useBm = Math.min(bacMinh.wardGrantedAmount, absorbed)
      bacMinh.wardGrantedAmount = Math.max(0, bacMinh.wardGrantedAmount - useBm)
      absorbed -= useBm
    }
    if (tayTuy) reconcileTayTuyTempWard(tayTuy, curWard, absorbed)
    const tayTuyWard = getCombinedTayTuyTempWard(tayTuy)
    const totalTemp = soDuong + bacMinh.wardGrantedAmount + tayTuyWard
    if (totalTemp > curWard) {
      const scale = curWard / totalTemp
      soDuong = Math.floor(soDuong * scale)
      bacMinh.wardGrantedAmount = Math.floor(bacMinh.wardGrantedAmount * scale)
      if (tayTuy) reconcileTayTuyTempWard(tayTuy, Math.max(0, curWard - soDuong - bacMinh.wardGrantedAmount), 0)
    }
  }
  return soDuong
}

export function decayBacMinhTimers(state: BacMinhPassiveState, dt: number): number {
  state.hapKhiIcd = decTimer(state.hapKhiIcd, dt)
  state.shieldIcd = decTimer(state.shieldIcd, dt)
  state.wardCd = decTimer(state.wardCd, dt)
  state.absorbPulseSec = decTimer(state.absorbPulseSec, dt)
  const hadWard = state.wardRemainingSec > 0
  state.wardRemainingSec = decTimer(state.wardRemainingSec, dt)
  if (hadWard && state.wardRemainingSec <= 0) {
    const expired = state.wardGrantedAmount
    state.wardGrantedAmount = 0
    return expired
  }
  return 0
}

export function evaluateBacMinhHitPassive(input: {
  readonly state: BacMinhPassiveState
  readonly tags: ReadonlySet<string>
  readonly mainScrollId?: string | null
  readonly playerMaxMp: number
  readonly dealtDamage?: number
}): { readonly restoreMp: number; readonly bonusYinPulseDamage: number; readonly pulsed: boolean } {
  if (!input.tags.has('bac_minh_hap_khi') || input.state.hapKhiIcd > 0) {
    return { restoreMp: 0, bonusYinPulseDamage: 0, pulsed: false }
  }
  input.state.hapKhiIcd = 0.8
  input.state.absorbPulseSec = 2.5
  const isMainBm = isMainOwnerPassive('passive_gh_bac_minh_hap_khi', input.tags, input.mainScrollId, 'bac_minh_bach_xuyen')
  const restoreMp = Math.round(input.playerMaxMp * (isMainBm ? 0.05 : 0.035))
  const bonusYinPulseDamage = (input.dealtDamage ?? 0) > 0 ? Math.max(1, Math.round(input.dealtDamage! * 0.1)) : 0
  return { restoreMp, bonusYinPulseDamage, pulsed: true }
}

export function evaluateBacMinhDamagedPassive(input: {
  readonly state: BacMinhPassiveState
  readonly tags: ReadonlySet<string>
  readonly playerMaxHp: number
  readonly damageTaken?: number
  readonly isHeavyHit?: boolean
  readonly manaShieldAbsorbed?: number
}): { readonly grantWard: number; readonly pulseCount: number } {
  if (!input.tags.has('bac_minh_bach_xuyen')) {
    input.state.lastManaShieldOwner = null
    return { grantWard: 0, pulseCount: 0 }
  }
  let grantWard = 0
  let pulseCount = 0
  const lastOwner = input.state.lastManaShieldOwner
  input.state.lastManaShieldOwner = null
  if ((input.manaShieldAbsorbed ?? 0) > 0 && lastOwner !== 'other' && input.state.shieldIcd <= 0) {
    input.state.shieldIcd = 0.6
    input.state.absorbPulseSec = 2.5
    pulseCount += 1
  }
  const isHeavy = Boolean(input.isHeavyHit) || (typeof input.damageTaken === 'number' && input.damageTaken >= input.playerMaxHp * 0.12)
  if (isHeavy && input.state.wardCd <= 0) {
    input.state.wardCd = 8.0
    input.state.wardRemainingSec = 4.0
    const wardAmt = Math.round(input.playerMaxHp * 0.08)
    input.state.wardGrantedAmount = wardAmt
    grantWard += wardAmt
    input.state.absorbPulseSec = 2.5
    pulseCount += 1
  }
  return { grantWard, pulseCount }
}

export function evaluateDynamicPreHitBonusesV34(input: {
  readonly tags: ReadonlySet<string>
  readonly mainScrollId?: string | null
  readonly skillSlotId: SkillSlotId
  readonly skillPianxiang: PianxiangId
  readonly targetPoisonStacks: number
  readonly targetIsSlowed: boolean
  readonly playerMpRatio: number
  readonly sucTheStacksUsed: number
  readonly canTriggerMultiHit: boolean
  readonly thienNhanAutoHitCount: number
  readonly isCounterHit?: boolean
}): XinfaPreHitEvaluation {
  const { tags } = input
  let extraTotalDamagePct = 0
  let extraCritRate = 0

  if (input.skillSlotId === 'auto') {
    const isYangOrGang = input.skillPianxiang === 'yang' || input.skillPianxiang === 'gang'
    if (tags.has('lang_gia_cuu_duong') && input.playerMpRatio >= 0.5 && isYangOrGang) {
      extraTotalDamagePct += 0.14
    }
    if (tags.has('mien_ly_tang_cham')) {
      extraTotalDamagePct += 0.15 * Math.max(0, Math.min(1, input.playerMpRatio))
    }
  }
  if (tags.has('di_than_quy_hai')) {
    const isMainBm = isMainOwnerPassive('passive_gh_di_than_quy_hai', tags, input.mainScrollId, 'bac_minh_bach_xuyen')
    extraTotalDamagePct += (isMainBm ? 0.14 : 0.1) * Math.max(0, Math.min(1, input.playerMpRatio))
  }
  if (tags.has('thuan_duong_chan_khi') && (input.skillPianxiang === 'yang' || input.skillPianxiang === 'rou')) {
    extraTotalDamagePct += 0.16
  }
  extraTotalDamagePct += evaluateTayTuyPreHitBonusPct(tags, input.skillPianxiang)
  if (tags.has('van_doc_thuc_cot') && input.targetPoisonStacks > 0) {
    extraTotalDamagePct += Math.min(0.24, input.targetPoisonStacks * 0.04)
  }
  if (tags.has('huyen_bang_han_khi') && input.targetIsSlowed) {
    extraCritRate += 0.12
  }

  const forceGuaranteedMultiHit = Boolean(
    input.skillSlotId === 'auto' &&
      input.canTriggerMultiHit &&
      tags.has('thien_nhan_lien_phong') &&
      (input.thienNhanAutoHitCount + 1) % 3 === 0,
  )

  return {
    extraTotalDamagePct: Number(extraTotalDamagePct.toFixed(4)),
    extraCritRate: Number(extraCritRate.toFixed(4)),
    sucTheStacksUsed: input.sucTheStacksUsed,
    canTriggerMultiHit: input.canTriggerMultiHit,
    forceGuaranteedMultiHit,
    forceGuaranteedCrit: false,
    guaranteedCritMinMultiplier: 1,
  }
}

export function evaluateIncomingModifiersV34(input: {
  readonly tags: ReadonlySet<string>
  readonly incomingPianxiang: PianxiangId
  readonly isPoisonHazard?: boolean
  readonly playerMpRatio: number
  readonly quyTucInvulnActive: boolean
  readonly bacMinhShieldReady?: boolean
  readonly bacMinhState?: BacMinhPassiveState
  readonly tayTuyState?: TayTuyPassiveState
}): XinfaIncomingDamageModifiers {
  const { tags } = input
  const immuneToSlowAndShred = tags.has('debuff_immune_all') || tags.has('DEBUFF_IMMUNE')
  const immuneToColdPoisonAttackSlow = immuneToSlowAndShred || tags.has('cold_poison_slow_immune')
  if (input.quyTucInvulnActive) {
    return {
      damageMultiplier: 0,
      isInvulnerable: true,
      manaShieldFraction: 0,
      immuneToPoisonHazard: true,
      immuneToSlowAndShred,
      immuneToColdPoisonAttackSlow,
    }
  }
  const isYinOrPoison = input.isPoisonHazard || input.incomingPianxiang === 'yin' || input.incomingPianxiang === 'du'
  const isPoison = input.isPoisonHazard || input.incomingPianxiang === 'du'
  let mult = 1.0
  if (isYinOrPoison && tags.has('thanh_phong_phat_son')) mult *= 0.82
  if (isYinOrPoison && tags.has('thuan_duong_chan_khi')) mult *= 0.80
  if (isPoison && tags.has('bach_doc_bat_xam')) mult *= 0.70
  const shield = selectBestManaShieldV34({
    tags,
    playerMpRatio: input.playerMpRatio,
    bacMinhShieldReady: input.bacMinhShieldReady !== false,
    tayTuyState: input.tayTuyState,
  })
  if (input.bacMinhState) input.bacMinhState.lastManaShieldOwner = shield.owner
  return {
    damageMultiplier: Number(Math.max(0.15, mult).toFixed(4)),
    isInvulnerable: false,
    manaShieldFraction: shield.manaShieldFraction,
    ...(shield.manaShieldMaxMpFraction !== undefined ? { manaShieldMaxMpFraction: shield.manaShieldMaxMpFraction } : {}),
    ...(shield.manaShieldDamagePerMp !== undefined ? { manaShieldDamagePerMp: shield.manaShieldDamagePerMp } : {}),
    ...(shield.manaShieldMinMpFloorFraction !== undefined ? { manaShieldMinMpFloorFraction: shield.manaShieldMinMpFloorFraction } : {}),
    immuneToPoisonHazard: immuneToSlowAndShred,
    immuneToSlowAndShred,
    immuneToColdPoisonAttackSlow,
  }
}
