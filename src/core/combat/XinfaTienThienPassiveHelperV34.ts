// Pure deterministic helper for the 17th Wuxia v3.8 Heart Method passive kit (Tien Thien Thai Cuc Dien).
// Zero sectId checks (Rule A13), zero Vue/Pinia/Three/world-combat imports, ASCII comments only.

import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import type { StatModifier } from '../contracts/stats'
import type { PianxiangId } from '../pianxiang/pianxiang'

const TIEN_THIEN_PULSE_INTERVAL_SEC = 2.0
const TIEN_THIEN_CLEANSE_ICD_SEC = 6.0
const TIEN_THIEN_CD_SEC = 24.0
const TIEN_THIEN_DURATION_SEC = 5.0
const TIEN_THIEN_WARD_RATIO = 0.2
const TIEN_THIEN_SHOCKWAVE_RADIUS_PX = 165
const TIEN_THIEN_STAGGER_SEC = 0.75
const TIEN_THIEN_GUANTONG_ICD_SEC = 1.0

export interface TienThienPassiveState {
  pulseAccumSec: number
  cleanseIcdSec: number
  cleanseArmed: boolean
  vanThuanTrippedBelow25: boolean
  tienThienCdSec: number
  tienThienWardRemainingSec: number
  tienThienWardGrantedAmount: number
  tienThienBuffRemainingSec: number
  guantongMpIcdSec: number
}

export function createTienThienPassiveState(): TienThienPassiveState {
  return {
    pulseAccumSec: 0,
    cleanseIcdSec: 0,
    cleanseArmed: false,
    vanThuanTrippedBelow25: false,
    tienThienCdSec: 0,
    tienThienWardRemainingSec: 0,
    tienThienWardGrantedAmount: 0,
    tienThienBuffRemainingSec: 0,
    guantongMpIcdSec: 0,
  }
}

function dec(val: number, dt: number): number {
  return val > dt ? val - dt : 0
}

function isTienThienMainActive(
  tags: ReadonlySet<string>,
  mainScrollId: string | null | undefined,
): boolean {
  if (!tags.has('tien_thien_thai_cuc') && !tags.has('passive_vd_tien_thien_thai_cuc')) return false
  if (mainScrollId !== undefined) {
    return (
      Boolean(mainScrollId) &&
      SHARED_PASSIVES_BY_ID_V3.get('passive_vd_tien_thien_thai_cuc')?.ownerScrollId === mainScrollId
    )
  }
  return true
}

export function reconcileTienThienTempWard(
  state: TienThienPassiveState,
  curWard: number,
  remainingAbsorbed: number,
): void {
  if (curWard <= 0) {
    state.tienThienWardGrantedAmount = 0
    return
  }
  if (remainingAbsorbed > 0 && state.tienThienWardGrantedAmount > 0) {
    state.tienThienWardGrantedAmount = Math.max(0, state.tienThienWardGrantedAmount - remainingAbsorbed)
  }
  if (state.tienThienWardGrantedAmount > curWard) {
    state.tienThienWardGrantedAmount = curWard
  }
}

export function decayTienThienTimers(state: TienThienPassiveState, dt: number): number {
  state.cleanseIcdSec = dec(state.cleanseIcdSec, dt)
  state.tienThienCdSec = dec(state.tienThienCdSec, dt)
  state.tienThienBuffRemainingSec = dec(state.tienThienBuffRemainingSec, dt)
  state.guantongMpIcdSec = dec(state.guantongMpIcdSec, dt)
  const hadWard = state.tienThienWardRemainingSec > 0
  state.tienThienWardRemainingSec = dec(state.tienThienWardRemainingSec, dt)
  if (hadWard && state.tienThienWardRemainingSec <= 0) {
    const expired = state.tienThienWardGrantedAmount
    state.tienThienWardGrantedAmount = 0
    return expired
  }
  return 0
}

export function stepTienThienPeriodicCleanse(input: {
  readonly state: TienThienPassiveState
  readonly dt: number
  readonly inCombat: boolean
  readonly tags: ReadonlySet<string>
  readonly playerHasCleansableDebuff?: boolean
}): { readonly tryCleanseSingleDebuff: boolean; readonly cleansedSingleDebuff: boolean } {
  const hasVoCuc =
    input.tags.has('vo_cuc_hoa_sinh') || input.tags.has('passive_vd_vo_cuc_hoa_sinh')
  if (!hasVoCuc || !input.inCombat) {
    input.state.pulseAccumSec = 0
    input.state.cleanseArmed = false
    return { tryCleanseSingleDebuff: false, cleansedSingleDebuff: false }
  }
  input.state.pulseAccumSec += input.dt
  let tryCleanseSingleDebuff = false
  let cleansedSingleDebuff = false
  while (input.state.pulseAccumSec >= TIEN_THIEN_PULSE_INTERVAL_SEC) {
    input.state.pulseAccumSec -= TIEN_THIEN_PULSE_INTERVAL_SEC
    if (input.state.cleanseIcdSec <= 0) {
      tryCleanseSingleDebuff = true
      input.state.cleanseArmed = true
      if (input.playerHasCleansableDebuff) {
        input.state.cleanseIcdSec = TIEN_THIEN_CLEANSE_ICD_SEC
        input.state.cleanseArmed = false
        cleansedSingleDebuff = true
      }
    }
  }
  return { tryCleanseSingleDebuff, cleansedSingleDebuff }
}

export function notifyTienThienDebuffCleansed(state: TienThienPassiveState): void {
  state.cleanseIcdSec = TIEN_THIEN_CLEANSE_ICD_SEC
  state.cleanseArmed = false
}

export function evaluateTienThienVanThuanManaShield(
  state: TienThienPassiveState | undefined,
  tags: ReadonlySet<string>,
  playerMpRatio: number,
): {
  readonly active: boolean
  readonly fraction: number
  readonly damagePerMp: number
  readonly minMpFloorFraction: number
} {
  const hasVanThuan =
    tags.has('luong_nghi_van_thuan') || tags.has('passive_vd_luong_nghi_van_thuan')
  if (!hasVanThuan) {
    return { active: false, fraction: 0, damagePerMp: 1, minMpFloorFraction: 0 }
  }
  if (playerMpRatio < 0.25) {
    if (state) state.vanThuanTrippedBelow25 = true
    return { active: false, fraction: 0, damagePerMp: 2.6, minMpFloorFraction: 0.25 }
  }
  if (playerMpRatio >= 0.38) {
    if (state) state.vanThuanTrippedBelow25 = false
    return { active: true, fraction: 0.16, damagePerMp: 2.6, minMpFloorFraction: 0.25 }
  }
  if (state?.vanThuanTrippedBelow25) {
    return { active: false, fraction: 0, damagePerMp: 2.6, minMpFloorFraction: 0.25 }
  }
  return { active: true, fraction: 0.16, damagePerMp: 2.6, minMpFloorFraction: 0.25 }
}

export function evaluateTienThienPreHitBonusPct(
  tags: ReadonlySet<string>,
  skillPianxiang: PianxiangId,
): number {
  const hasVanThuan =
    tags.has('luong_nghi_van_thuan') || tags.has('passive_vd_luong_nghi_van_thuan')
  if (hasVanThuan && (skillPianxiang === 'rou' || skillPianxiang === 'yang')) {
    return 0.15
  }
  return 0
}

export function appendTienThienLiveCombatModifiers(
  state: TienThienPassiveState,
  tags: ReadonlySet<string>,
  mods: StatModifier[],
  mainScrollId?: string | null,
): void {
  if (state.tienThienBuffRemainingSec > 0 && isTienThienMainActive(tags, mainScrollId)) {
    mods.push(
      {
        id: 'xf_tien_thien_as',
        sourceId: 'xinfa_v34',
        sourceType: 'heart_method',
        stat: 'speed',
        percent: 0.16,
      },
      {
        id: 'xf_tien_thien_crit',
        sourceId: 'xinfa_v34',
        sourceType: 'heart_method',
        stat: 'critRating',
        flat: 120,
      },
    )
  }
}

export function evaluateTienThienFormationTrigger(input: {
  readonly state: TienThienPassiveState
  readonly tags: ReadonlySet<string>
  readonly mainScrollId?: string | null
  readonly playerCurrentHp: number
  readonly playerMaxHp: number
  readonly playerGenGu: number
  readonly damageTaken?: number
  readonly wasParryOrDodge?: boolean
}): {
  readonly triggered: boolean
  readonly grantWard: number
  readonly shockwaveDamage: number
  readonly shockwaveRadiusPx: number
  readonly staggerSec: number
} {
  if (
    !isTienThienMainActive(input.tags, input.mainScrollId) ||
    input.state.tienThienCdSec > 0 ||
    input.playerCurrentHp <= 0
  ) {
    return { triggered: false, grantWard: 0, shockwaveDamage: 0, shockwaveRadiusPx: 0, staggerSec: 0 }
  }
  const safeMaxHp = Math.max(1, input.playerMaxHp)
  const below35Pct = input.playerCurrentHp / safeMaxHp < 0.35
  const heavy22Pct = typeof input.damageTaken === 'number' && input.damageTaken > safeMaxHp * 0.22
  if (!input.wasParryOrDodge && !below35Pct && !heavy22Pct) {
    return { triggered: false, grantWard: 0, shockwaveDamage: 0, shockwaveRadiusPx: 0, staggerSec: 0 }
  }
  input.state.tienThienCdSec = TIEN_THIEN_CD_SEC
  input.state.tienThienWardRemainingSec = TIEN_THIEN_DURATION_SEC
  input.state.tienThienBuffRemainingSec = TIEN_THIEN_DURATION_SEC
  const grantWard = Math.round(safeMaxHp * TIEN_THIEN_WARD_RATIO)
  input.state.tienThienWardGrantedAmount = grantWard
  const shockwaveDamage = Math.max(42, Math.round(36 + Math.max(0, input.playerGenGu) * 4.8))
  return {
    triggered: true,
    grantWard,
    shockwaveDamage,
    shockwaveRadiusPx: TIEN_THIEN_SHOCKWAVE_RADIUS_PX,
    staggerSec: TIEN_THIEN_STAGGER_SEC,
  }
}

export function tryConsumeTienThienGuantongIcd(state: TienThienPassiveState): boolean {
  if (state.guantongMpIcdSec > 0) return false
  state.guantongMpIcdSec = TIEN_THIEN_GUANTONG_ICD_SEC
  return true
}
