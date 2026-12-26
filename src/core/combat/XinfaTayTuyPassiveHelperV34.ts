// Pure deterministic helper for Wuxia v3.8 Tier-5 hidden Heart Method passive kits
// (Tay Tuy Kinh & Tien Thien Thai Cuc Dien).
// Zero sectId checks (Rule A13), zero Vue/Pinia/Three/world-combat imports, ASCII comments only.

import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import type { StatModifier } from '../contracts/stats'
import type { PianxiangId } from '../pianxiang/pianxiang'
import {
  appendTienThienLiveCombatModifiers,
  createTienThienPassiveState,
  decayTienThienTimers,
  evaluateTienThienFormationTrigger,
  evaluateTienThienPreHitBonusPct,
  evaluateTienThienVanThuanManaShield,
  notifyTienThienDebuffCleansed,
  reconcileTienThienTempWard,
  stepTienThienPeriodicCleanse,
  tryConsumeTienThienGuantongIcd,
  type TienThienPassiveState,
} from './XinfaTienThienPassiveHelperV34'

const TAY_TUY_PULSE_INTERVAL_SEC = 2.0
const TAY_TUY_CLEANSE_ICD_SEC = 6.0
const PHAM_THIEN_CD_SEC = 28.0
const PHAM_THIEN_DURATION_SEC = 5.0
const PHAM_THIEN_WARD_RATIO = 0.22
const PHAM_THIEN_SHOCKWAVE_RADIUS_PX = 160
const PHAM_THIEN_STAGGER_SEC = 0.75
const TAY_TUY_GUANTONG_ICD_SEC = 1.0

export interface TayTuyPassiveState {
  pulseAccumSec: number
  cleanseIcdSec: number
  cleanseArmed: boolean
  linhTuyTrippedBelow25: boolean
  phamThienCdSec: number
  phamThienWardRemainingSec: number
  phamThienWardGrantedAmount: number
  phamThienHealBuffRemainingSec: number
  guantongMpIcdSec: number
  tienThien: TienThienPassiveState
}

export function createTayTuyPassiveState(): TayTuyPassiveState {
  return {
    pulseAccumSec: 0,
    cleanseIcdSec: 0,
    cleanseArmed: false,
    linhTuyTrippedBelow25: false,
    phamThienCdSec: 0,
    phamThienWardRemainingSec: 0,
    phamThienWardGrantedAmount: 0,
    phamThienHealBuffRemainingSec: 0,
    guantongMpIcdSec: 0,
    tienThien: createTienThienPassiveState(),
  }
}

function dec(val: number, dt: number): number {
  return val > dt ? val - dt : 0
}

function isPhamThienMainActive(
  tags: ReadonlySet<string>,
  mainScrollId: string | null | undefined,
): boolean {
  if (!tags.has('pham_thien_tao_hoa') && !tags.has('passive_tl_pham_thien_tao_hoa')) return false
  if (mainScrollId !== undefined) {
    return (
      Boolean(mainScrollId) &&
      SHARED_PASSIVES_BY_ID_V3.get('passive_tl_pham_thien_tao_hoa')?.ownerScrollId === mainScrollId
    )
  }
  return true
}

export function reconcileTayTuyTempWard(
  state: TayTuyPassiveState,
  curWard: number,
  remainingAbsorbed: number,
): void {
  if (curWard <= 0) {
    state.phamThienWardGrantedAmount = 0
    reconcileTienThienTempWard(state.tienThien, 0, 0)
    return
  }
  let leftover = remainingAbsorbed
  if (leftover > 0 && state.phamThienWardGrantedAmount > 0) {
    const used = Math.min(state.phamThienWardGrantedAmount, leftover)
    state.phamThienWardGrantedAmount = Math.max(0, state.phamThienWardGrantedAmount - used)
    leftover -= used
  }
  if (state.phamThienWardGrantedAmount > curWard) {
    state.phamThienWardGrantedAmount = curWard
  }
  reconcileTienThienTempWard(state.tienThien, Math.max(0, curWard - state.phamThienWardGrantedAmount), leftover)
}

export function getCombinedTayTuyTempWard(state: TayTuyPassiveState | undefined): number {
  if (!state) return 0
  return state.phamThienWardGrantedAmount + state.tienThien.tienThienWardGrantedAmount
}

export function decayTayTuyTimers(state: TayTuyPassiveState, dt: number): number {
  state.cleanseIcdSec = dec(state.cleanseIcdSec, dt)
  state.phamThienCdSec = dec(state.phamThienCdSec, dt)
  state.phamThienHealBuffRemainingSec = dec(state.phamThienHealBuffRemainingSec, dt)
  state.guantongMpIcdSec = dec(state.guantongMpIcdSec, dt)
  let expired = decayTienThienTimers(state.tienThien, dt)
  const hadWard = state.phamThienWardRemainingSec > 0
  state.phamThienWardRemainingSec = dec(state.phamThienWardRemainingSec, dt)
  if (hadWard && state.phamThienWardRemainingSec <= 0) {
    expired += state.phamThienWardGrantedAmount
    state.phamThienWardGrantedAmount = 0
  }
  return expired
}

export function stepTayTuyPeriodicCleanse(input: {
  readonly state: TayTuyPassiveState
  readonly dt: number
  readonly inCombat: boolean
  readonly tags: ReadonlySet<string>
  readonly playerHasCleansableDebuff?: boolean
}): { readonly tryCleanseSingleDebuff: boolean; readonly cleansedSingleDebuff: boolean } {
  const ttOut = stepTienThienPeriodicCleanse({
    state: input.state.tienThien,
    dt: input.dt,
    inCombat: input.inCombat,
    tags: input.tags,
    playerHasCleansableDebuff: input.playerHasCleansableDebuff,
  })
  const hasPhatMao =
    input.tags.has('tay_tuy_phat_mao') || input.tags.has('passive_tl_tay_tuy_phat_mao')
  if (!hasPhatMao || !input.inCombat) {
    input.state.pulseAccumSec = 0
    input.state.cleanseArmed = false
    return ttOut
  }
  input.state.pulseAccumSec += input.dt
  let tryCleanseSingleDebuff = ttOut.tryCleanseSingleDebuff
  let cleansedSingleDebuff = ttOut.cleansedSingleDebuff
  while (input.state.pulseAccumSec >= TAY_TUY_PULSE_INTERVAL_SEC) {
    input.state.pulseAccumSec -= TAY_TUY_PULSE_INTERVAL_SEC
    if (input.state.cleanseIcdSec <= 0) {
      tryCleanseSingleDebuff = true
      input.state.cleanseArmed = true
      if (input.playerHasCleansableDebuff) {
        input.state.cleanseIcdSec = TAY_TUY_CLEANSE_ICD_SEC
        input.state.cleanseArmed = false
        cleansedSingleDebuff = true
      }
    }
  }
  return { tryCleanseSingleDebuff, cleansedSingleDebuff }
}

export function notifyTayTuyDebuffCleansed(state: TayTuyPassiveState): void {
  if (state.cleanseArmed || state.tienThien.cleanseArmed === false) {
    state.cleanseIcdSec = TAY_TUY_CLEANSE_ICD_SEC
    state.cleanseArmed = false
  }
  if (state.tienThien.cleanseArmed) {
    notifyTienThienDebuffCleansed(state.tienThien)
  }
}

function evaluateTayTuyLinhTuyManaShield(
  state: TayTuyPassiveState | undefined,
  tags: ReadonlySet<string>,
  playerMpRatio: number,
): {
  readonly active: boolean
  readonly fraction: number
  readonly damagePerMp: number
  readonly minMpFloorFraction: number
} {
  const hasLinhTuy =
    tags.has('thien_dinh_linh_tuy') || tags.has('passive_tl_thien_dinh_linh_tuy')
  if (!hasLinhTuy) {
    return { active: false, fraction: 0, damagePerMp: 1, minMpFloorFraction: 0 }
  }
  if (playerMpRatio < 0.25) {
    if (state) state.linhTuyTrippedBelow25 = true
    return { active: false, fraction: 0, damagePerMp: 2.5, minMpFloorFraction: 0.25 }
  }
  if (playerMpRatio >= 0.4) {
    if (state) state.linhTuyTrippedBelow25 = false
    return { active: true, fraction: 0.18, damagePerMp: 2.5, minMpFloorFraction: 0.25 }
  }
  if (state?.linhTuyTrippedBelow25) {
    return { active: false, fraction: 0, damagePerMp: 2.5, minMpFloorFraction: 0.25 }
  }
  return { active: true, fraction: 0.18, damagePerMp: 2.5, minMpFloorFraction: 0.25 }
}

export function evaluateTayTuyPreHitBonusPct(
  tags: ReadonlySet<string>,
  skillPianxiang: PianxiangId,
): number {
  let bonus = evaluateTienThienPreHitBonusPct(tags, skillPianxiang)
  const hasLinhTuy =
    tags.has('thien_dinh_linh_tuy') || tags.has('passive_tl_thien_dinh_linh_tuy')
  if (hasLinhTuy && (skillPianxiang === 'yang' || skillPianxiang === 'rou')) {
    bonus += 0.14
  }
  return bonus
}

export function appendTayTuyLiveCombatModifiers(
  state: TayTuyPassiveState,
  tags: ReadonlySet<string>,
  mods: StatModifier[],
  mainScrollId?: string | null,
): void {
  if (state.phamThienHealBuffRemainingSec > 0 && isPhamThienMainActive(tags, mainScrollId)) {
    mods.push({
      id: 'xf_pham_thien_heal_eff',
      sourceId: 'xinfa_v34',
      sourceType: 'heart_method',
      stat: 'healingEffectivenessPercent',
      percent: 0.15,
    })
  }
  appendTienThienLiveCombatModifiers(state.tienThien, tags, mods, mainScrollId)
}

export function evaluatePhamThienDamagedPassive(input: {
  readonly state: TayTuyPassiveState
  readonly tags: ReadonlySet<string>
  readonly mainScrollId?: string | null
  readonly playerCurrentHp: number
  readonly playerMaxHp: number
  readonly playerGenGu: number
  readonly damageTaken?: number
  readonly wasParry?: boolean
}): {
  readonly triggered: boolean
  readonly grantWard: number
  readonly shockwaveDamage: number
  readonly shockwaveRadiusPx: number
  readonly staggerSec: number
} {
  const tt = evaluateTienThienFormationTrigger({
    state: input.state.tienThien,
    tags: input.tags,
    mainScrollId: input.mainScrollId,
    playerCurrentHp: input.playerCurrentHp,
    playerMaxHp: input.playerMaxHp,
    playerGenGu: input.playerGenGu,
    damageTaken: input.damageTaken,
    wasParryOrDodge: input.wasParry,
  })
  if (
    !isPhamThienMainActive(input.tags, input.mainScrollId) ||
    input.state.phamThienCdSec > 0 ||
    input.playerCurrentHp <= 0
  ) {
    return tt
  }
  const safeMaxHp = Math.max(1, input.playerMaxHp)
  const below30Pct = input.playerCurrentHp / safeMaxHp < 0.3
  const heavy25Pct = typeof input.damageTaken === 'number' && input.damageTaken > safeMaxHp * 0.25
  if (!below30Pct && !heavy25Pct) {
    return tt
  }
  input.state.phamThienCdSec = PHAM_THIEN_CD_SEC
  input.state.phamThienWardRemainingSec = PHAM_THIEN_DURATION_SEC
  input.state.phamThienHealBuffRemainingSec = PHAM_THIEN_DURATION_SEC
  const ptWard = Math.round(safeMaxHp * PHAM_THIEN_WARD_RATIO)
  input.state.phamThienWardGrantedAmount = ptWard
  const ptDmg = Math.max(40, Math.round(35 + Math.max(0, input.playerGenGu) * 5.0))
  return {
    triggered: true,
    grantWard: ptWard + tt.grantWard,
    shockwaveDamage: Math.max(ptDmg, tt.shockwaveDamage),
    shockwaveRadiusPx: Math.max(PHAM_THIEN_SHOCKWAVE_RADIUS_PX, tt.shockwaveRadiusPx),
    staggerSec: Math.max(PHAM_THIEN_STAGGER_SEC, tt.staggerSec),
  }
}

export function selectBestManaShieldV34(input: {
  readonly tags: ReadonlySet<string>
  readonly playerMpRatio: number
  readonly bacMinhShieldReady: boolean
  readonly tayTuyState?: TayTuyPassiveState
}): {
  readonly manaShieldFraction: number
  readonly owner: 'bac_minh' | 'other' | null
  readonly manaShieldMaxMpFraction?: number
  readonly manaShieldDamagePerMp?: number
  readonly manaShieldMinMpFloorFraction?: number
} {
  const thanChieu = input.tags.has('than_chieu_ho_the') && input.playerMpRatio >= 0.35 ? 0.2 : 0
  const bacMinh =
    input.tags.has('bac_minh_bach_xuyen') && input.bacMinhShieldReady && input.playerMpRatio >= 0.25 ? 0.18 : 0
  const linhTuy = evaluateTayTuyLinhTuyManaShield(input.tayTuyState, input.tags, input.playerMpRatio)
  const vanThuan = evaluateTienThienVanThuanManaShield(input.tayTuyState?.tienThien, input.tags, input.playerMpRatio)
  const bestCustom = linhTuy.active && linhTuy.fraction >= vanThuan.fraction ? linhTuy : vanThuan.active ? vanThuan : null
  if (thanChieu > 0 && thanChieu >= bacMinh && thanChieu >= (bestCustom?.fraction ?? 0)) {
    return { manaShieldFraction: thanChieu, owner: 'other' }
  }
  if (bestCustom && bestCustom.fraction >= bacMinh) {
    return {
      manaShieldFraction: bestCustom.fraction,
      owner: 'other',
      manaShieldDamagePerMp: bestCustom.damagePerMp,
      manaShieldMinMpFloorFraction: bestCustom.minMpFloorFraction,
    }
  }
  if (bacMinh > 0) {
    return { manaShieldFraction: bacMinh, owner: 'bac_minh', manaShieldMaxMpFraction: 0.06 }
  }
  return { manaShieldFraction: 0, owner: null }
}

export function tryConsumeTayTuyGuantongIcd(state: TayTuyPassiveState): boolean {
  if (state.guantongMpIcdSec > 0) return false
  state.guantongMpIcdSec = TAY_TUY_GUANTONG_ICD_SEC
  return true
}

export function canConsumeHiddenT5GuantongMpRefund(
  state: TayTuyPassiveState,
  guantongEffectIds: readonly string[] | undefined,
): boolean {
  if (!guantongEffectIds?.length) return true
  if (guantongEffectIds.includes('tay_tuy_pham_am_hoi_mach') && !tryConsumeTayTuyGuantongIcd(state)) {
    return false
  }
  if (guantongEffectIds.includes('tien_thien_luong_nghi_hoi_khi') && !tryConsumeTienThienGuantongIcd(state.tienThien)) {
    return false
  }
  return true
}
