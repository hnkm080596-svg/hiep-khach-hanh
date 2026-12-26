// Pure deterministic 60Hz realtime passive runtime for all 16 Wuxia v3.8 Heart Methods
// and Multi-Hit (Lien Kich) ICD governance. Zero Vue/Pinia/Three/world-combat imports.

import type { SkillSlotId } from '../contracts/combat'
import type { StatModifier } from '../contracts/stats'
import type { PianxiangId } from '../pianxiang/pianxiang'
import {
  MAX_BAN_NHUOC_STACKS,
  MAX_HUYEN_AM_STACKS,
  MAX_SUC_THE_STACKS,
  MAX_THIEN_DINH_STACKS,
  MAX_VAN_DOC_STACKS,
  collectPassiveTagsV34,
  computePureChuThienRatio,
  createBacMinhPassiveState,
  decayBacMinhTimers,
  reconcileAbsorbedTempWards,
  decTimer,
  evaluateBacMinhDamagedPassive,
  evaluateBacMinhHitPassive,
  evaluateDynamicPreHitBonusesV34,
  evaluateIncomingModifiersV34,
  type BacMinhPassiveState,
  type XinfaAutoHitOutcome,
  type XinfaDamagedOutcome,
  type XinfaDodgeOrParryOutcome,
  type XinfaIncomingDamageModifiers,
  type XinfaPassiveStepOutput,
  type XinfaPreHitEvaluation,
  type XinfaQuyTucReviveResult,
} from './XinfaPassiveRuntimeTypesV34'
import {
  appendTayTuyLiveCombatModifiers,
  canConsumeHiddenT5GuantongMpRefund,
  createTayTuyPassiveState,
  decayTayTuyTimers,
  evaluatePhamThienDamagedPassive,
  notifyTayTuyDebuffCleansed,
  stepTayTuyPeriodicCleanse,
  tryConsumeTayTuyGuantongIcd,
  type TayTuyPassiveState,
} from './XinfaTayTuyPassiveHelperV34'
import { evaluateTienThienFormationTrigger, tryConsumeTienThienGuantongIcd } from './XinfaTienThienPassiveHelperV34'
import type { XinfaAuraTelemetrySignals } from './HeartMethodAuraStateV34'

export {
  computeScaledMpRestore,
  hasCoBanOutOfCombatRegenX2,
  hasThienTamMissingHpRegen,
  type XinfaAutoHitOutcome,
  type XinfaDamagedOutcome,
  type XinfaDodgeOrParryOutcome,
  type XinfaIncomingDamageModifiers,
  type XinfaPassiveStepOutput,
  type XinfaPreHitEvaluation,
  type XinfaQuyTucReviveResult,
} from './XinfaPassiveRuntimeTypesV34'

export class XinfaPassiveRuntimeV34 {
  private thienTamHitIcd = 0
  private thienDinhStacks = 0
  private thienDinhRemainingSec = 0
  private kimChungCombatEntered = false
  private kimChungUnhitSec = 0
  private kimChungReformCd = 0
  private kimChungShockwaveIcd = 0
  private thanhPhongHitIcd = 0
  private langGiaSaveCd = 0
  private readonly banNhuocShredByTarget = new Map<string, { stacks: number; remainingSec: number }>()
  private thanhHuBuffRemainingSec = 0
  private thanhHuIcd = 0
  private soDuongMpIcd = 0
  private soDuongWardRemainingSec = 0
  private soDuongWardGrantedAmount = 0
  private lastObservedWard: number | null = null
  private soDuongWardCd = 0
  private sucTheStacks = 0
  private sucTheNoAttackAccumSec = 0
  private sucTheCastGroupId: string | null = null
  private sucTheCastStacks = 0
  private autoCounterIcd = 0
  private thapBoAutoTimer = 0
  private thapBoHasteRemainingSec = 0
  private multiHitIcd = 0
  private readonly vanDocByTarget = new Map<string, { stacks: number; remainingSec: number; dotAccumSec: number }>()
  private bachDocIcd = 0
  private huyenAmStacks = 0
  private huyenAmRemainingSec = 0
  private huyenAmCritMpIcd = 0
  private thienNhanAutoHitCount = 0
  private tatPhongDiscountRemainingSec = 0
  private quyTucReviveCd = 0
  private quyTucInvulnRemainingSec = 0
  private bacMinh: BacMinhPassiveState = createBacMinhPassiveState()
  private tayTuy: TayTuyPassiveState = createTayTuyPassiveState()
  private reactivePulseSeq = 0

  reset(): void {
    this.thienTamHitIcd = 0; this.thienDinhStacks = 0; this.thienDinhRemainingSec = 0
    this.kimChungCombatEntered = false; this.kimChungUnhitSec = 0; this.kimChungReformCd = 0; this.kimChungShockwaveIcd = 0
    this.thanhPhongHitIcd = 0; this.langGiaSaveCd = 0; this.banNhuocShredByTarget.clear()
    this.thanhHuBuffRemainingSec = 0; this.thanhHuIcd = 0
    this.soDuongMpIcd = 0; this.soDuongWardRemainingSec = 0; this.soDuongWardGrantedAmount = 0
    this.lastObservedWard = null; this.soDuongWardCd = 0
    this.sucTheStacks = 0; this.sucTheNoAttackAccumSec = 0; this.sucTheCastGroupId = null; this.sucTheCastStacks = 0
    this.autoCounterIcd = 0; this.thapBoAutoTimer = 0; this.thapBoHasteRemainingSec = 0; this.multiHitIcd = 0
    this.vanDocByTarget.clear(); this.bachDocIcd = 0
    this.huyenAmStacks = 0; this.huyenAmRemainingSec = 0; this.huyenAmCritMpIcd = 0
    this.thienNhanAutoHitCount = 0; this.tatPhongDiscountRemainingSec = 0
    this.quyTucReviveCd = 0; this.quyTucInvulnRemainingSec = 0
    this.bacMinh = createBacMinhPassiveState(); this.tayTuy = createTayTuyPassiveState()
    this.reactivePulseSeq = 0
  }

  getSucTheStacks(): number { return this.sucTheStacks }
  getThienDinhStacks(): number { return this.thienDinhStacks }
  getHuyenAmStacks(): number { return this.huyenAmStacks }
  getVanDocStacks(targetId: string): number { return this.vanDocByTarget.get(targetId)?.stacks ?? 0 }
  getBanNhuocStacks(targetId: string): number { return this.banNhuocShredByTarget.get(targetId)?.stacks ?? 0 }
  getQuyTucInvulnRemainingSec(): number { return this.quyTucInvulnRemainingSec }
  getMultiHitIcdRemainingSec(): number { return this.multiHitIcd }
  getAutoCounterIcdRemainingSec(): number { return this.autoCounterIcd }
  getTayTuyCleanseIcdRemainingSec(): number { return this.tayTuy.cleanseIcdSec }
  getPhamThienCooldownRemainingSec(): number { return this.tayTuy.phamThienCdSec }
  getTienThienCleanseIcdRemainingSec(): number { return this.tayTuy.tienThien.cleanseIcdSec }
  getTienThienCooldownRemainingSec(): number { return this.tayTuy.tienThien.tienThienCdSec }
  notifyTayTuyDebuffCleansed(): void { notifyTayTuyDebuffCleansed(this.tayTuy) }
  tryConsumeTayTuyGuantongMpRefund(): boolean { return tryConsumeTayTuyGuantongIcd(this.tayTuy) }
  tryConsumeTienThienGuantongMpRefund(): boolean { return tryConsumeTienThienGuantongIcd(this.tayTuy.tienThien) }
  canGrantGuantongMpRefund(ids?: readonly string[]): boolean { return canConsumeHiddenT5GuantongMpRefund(this.tayTuy, ids) }

  getAuraSignals(): XinfaAuraTelemetrySignals {
    let maxVanDocStacks = 0
    for (const v of this.vanDocByTarget.values()) if (v.stacks > maxVanDocStacks) maxVanDocStacks = v.stacks
    let maxBanNhuocStacks = 0
    for (const v of this.banNhuocShredByTarget.values()) if (v.stacks > maxBanNhuocStacks) maxBanNhuocStacks = v.stacks
    return {
      reactivePulseSeq: this.reactivePulseSeq,
      thienDinhStacks: this.thienDinhStacks,
      kimChungShockwaveIcd: this.kimChungShockwaveIcd,
      thanhHuBuffRemainingSec: this.thanhHuBuffRemainingSec,
      soDuongWardRemainingSec: this.soDuongWardRemainingSec,
      sucTheStacks: this.sucTheStacks,
      autoCounterIcd: this.autoCounterIcd,
      thapBoHasteRemainingSec: this.thapBoHasteRemainingSec,
      huyenAmStacks: this.huyenAmStacks,
      thienNhanAutoHitCount: this.thienNhanAutoHitCount,
      tatPhongDiscountRemainingSec: this.tatPhongDiscountRemainingSec,
      quyTucInvulnRemainingSec: this.quyTucInvulnRemainingSec,
      bachDocIcd: this.bachDocIcd,
      maxVanDocStacks,
      maxBanNhuocStacks,
      bacMinhAbsorbPulseSec: this.bacMinh.absorbPulseSec,
      phamThienBuffRemainingSec: this.tayTuy.phamThienHealBuffRemainingSec,
      tienThienBuffRemainingSec: this.tayTuy.tienThien.tienThienBuffRemainingSec,
    }
  }

  clearTargetDebuffs(targetId: string): void {
    this.banNhuocShredByTarget.delete(targetId)
    this.vanDocByTarget.delete(targetId)
  }

  private decayTimers(dt: number): number {
    this.thienTamHitIcd = decTimer(this.thienTamHitIcd, dt); this.kimChungReformCd = decTimer(this.kimChungReformCd, dt)
    this.kimChungShockwaveIcd = decTimer(this.kimChungShockwaveIcd, dt); this.thanhPhongHitIcd = decTimer(this.thanhPhongHitIcd, dt)
    this.langGiaSaveCd = decTimer(this.langGiaSaveCd, dt); this.thanhHuBuffRemainingSec = decTimer(this.thanhHuBuffRemainingSec, dt)
    this.thanhHuIcd = decTimer(this.thanhHuIcd, dt); this.soDuongMpIcd = decTimer(this.soDuongMpIcd, dt)
    this.soDuongWardCd = decTimer(this.soDuongWardCd, dt); this.autoCounterIcd = decTimer(this.autoCounterIcd, dt)
    this.thapBoHasteRemainingSec = decTimer(this.thapBoHasteRemainingSec, dt); this.multiHitIcd = decTimer(this.multiHitIcd, dt)
    this.bachDocIcd = decTimer(this.bachDocIcd, dt); this.huyenAmCritMpIcd = decTimer(this.huyenAmCritMpIcd, dt)
    this.tatPhongDiscountRemainingSec = decTimer(this.tatPhongDiscountRemainingSec, dt); this.quyTucReviveCd = decTimer(this.quyTucReviveCd, dt)
    this.quyTucInvulnRemainingSec = decTimer(this.quyTucInvulnRemainingSec, dt)

    if (this.thienDinhRemainingSec > 0) {
      this.thienDinhRemainingSec = decTimer(this.thienDinhRemainingSec, dt)
      if (this.thienDinhRemainingSec <= 0) this.thienDinhStacks = 0
    }
    if (this.huyenAmRemainingSec > 0) {
      this.huyenAmRemainingSec = decTimer(this.huyenAmRemainingSec, dt)
      if (this.huyenAmRemainingSec <= 0) this.huyenAmStacks = 0
    }
    let expiredWard = decayBacMinhTimers(this.bacMinh, dt) + decayTayTuyTimers(this.tayTuy, dt)
    const hadSoDuongWard = this.soDuongWardRemainingSec > 0
    this.soDuongWardRemainingSec = decTimer(this.soDuongWardRemainingSec, dt)
    if (hadSoDuongWard && this.soDuongWardRemainingSec <= 0) {
      expiredWard += this.soDuongWardGrantedAmount
      this.soDuongWardGrantedAmount = 0
    }
    return expiredWard
  }

  private stepTargetMaps(dt: number): { readonly targetId: string; readonly stacks: number }[] {
    for (const [id, entry] of this.banNhuocShredByTarget.entries()) {
      entry.remainingSec -= dt
      if (entry.remainingSec <= 0) this.banNhuocShredByTarget.delete(id)
    }
    const dotTicks: { targetId: string; stacks: number }[] = []
    for (const [id, entry] of this.vanDocByTarget.entries()) {
      entry.remainingSec -= dt
      if (entry.remainingSec <= 0) {
        this.vanDocByTarget.delete(id)
        continue
      }
      entry.dotAccumSec += dt
      while (entry.dotAccumSec >= 1.0) {
        entry.dotAccumSec -= 1.0
        dotTicks.push({ targetId: id, stacks: entry.stacks })
      }
    }
    return dotTicks
  }

  private stepInCombatPassives(
    dt: number,
    tags: ReadonlySet<string>,
    playerMaxHp: number,
    playerMaxMp: number,
    playerCurrentWard: number,
  ): { grantWard: number; healHp: number; restoreMp: number; resetAgileCooldown: boolean } {
    let grantWard = 0
    let healHp = 0
    let restoreMp = 0
    let resetAgileCooldown = false
    if (tags.has('hoanh_luyen_kim_chung')) {
      if (!this.kimChungCombatEntered) {
        this.kimChungCombatEntered = true
        this.kimChungUnhitSec = 0
        grantWard += Math.round(playerMaxHp * 0.15)
        this.reactivePulseSeq += 1
      } else if (playerCurrentWard <= 0) {
        this.kimChungUnhitSec += dt
        if (this.kimChungUnhitSec >= 10.0 && this.kimChungReformCd <= 0) {
          grantWard += Math.round(playerMaxHp * 0.15)
          this.kimChungUnhitSec = 0
          this.kimChungReformCd = 14.0
          this.reactivePulseSeq += 1
        }
      }
    }
    if (tags.has('thai_cuc_suc_the')) {
      this.sucTheNoAttackAccumSec += dt
      while (this.sucTheNoAttackAccumSec >= 1.5) {
        this.sucTheNoAttackAccumSec -= 1.5
        this.sucTheStacks = Math.min(MAX_SUC_THE_STACKS, this.sucTheStacks + 1)
      }
    }
    if (tags.has('thap_bo_nhat_sat')) {
      this.thapBoAutoTimer += dt
      if (this.thapBoAutoTimer >= 10.0) {
        this.thapBoAutoTimer -= 10.0
        resetAgileCooldown = true
        restoreMp += Math.round(playerMaxMp * 0.2)
        healHp += Math.round(playerMaxHp * 0.1)
        this.thapBoHasteRemainingSec = 5.0
        this.reactivePulseSeq += 1
      }
    }
    return { grantWard, healHp, restoreMp, resetAgileCooldown }
  }

  step(input: {
    readonly dtSec: number
    readonly inCombat: boolean
    readonly activePassiveIds?: readonly string[]
    readonly playerMaxHp: number
    readonly playerMaxMp: number
    readonly playerCurrentWard: number
    readonly playerHasCleansableDebuff?: boolean
  }): XinfaPassiveStepOutput {
    const dt = Number.isFinite(input.dtSec) && input.dtSec > 0 ? input.dtSec : 0
    if (dt <= 0) {
      return { grantWard: 0, healHp: 0, restoreMp: 0, resetAgileCooldown: false, expireSoDuongWard: false, expireSoDuongWardAmount: 0, vanDocDotTicks: [] }
    }
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    const curWard = Math.max(0, Number.isFinite(input.playerCurrentWard) ? input.playerCurrentWard : 0)
    this.soDuongWardGrantedAmount = reconcileAbsorbedTempWards({
      curWard, lastObservedWard: this.lastObservedWard, soDuongGranted: this.soDuongWardGrantedAmount, bacMinh: this.bacMinh, tayTuy: this.tayTuy,
    })
    const expireSoDuongWardAmount = this.decayTimers(dt)
    const expireSoDuongWard = expireSoDuongWardAmount > 0
    const vanDocDotTicks = this.stepTargetMaps(dt)
    const ttCleanse = stepTayTuyPeriodicCleanse({
      state: this.tayTuy, dt, inCombat: input.inCombat, tags, playerHasCleansableDebuff: input.playerHasCleansableDebuff,
    })
    if (!input.inCombat) {
      this.kimChungCombatEntered = false
      this.kimChungUnhitSec = 0
      this.sucTheNoAttackAccumSec = 0
      this.thapBoAutoTimer = 0
      this.sucTheCastGroupId = null
      this.sucTheCastStacks = 0
      this.lastObservedWard = Math.max(0, curWard - expireSoDuongWardAmount)
      return { grantWard: 0, healHp: 0, restoreMp: 0, resetAgileCooldown: false, expireSoDuongWard, expireSoDuongWardAmount, vanDocDotTicks, ...ttCleanse }
    }
    const combatOut = this.stepInCombatPassives(dt, tags, input.playerMaxHp, input.playerMaxMp, curWard)
    this.lastObservedWard = Math.max(0, curWard - expireSoDuongWardAmount + combatOut.grantWard)
    return { ...combatOut, expireSoDuongWard, expireSoDuongWardAmount, vanDocDotTicks, ...ttCleanse }
  }

  buildLiveCombatStatModifiers(input: {
    readonly activePassiveIds?: readonly string[]
    readonly mainScrollId?: string | null
    readonly playerMpRatio: number
    readonly playerHasWard: boolean
    readonly cleanPerfectChuThienCount?: number
  }): StatModifier[] {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    const mods: StatModifier[] = []
    const pushPct = (id: string, stat: StatModifier['stat'], percent: number) => {
      if (percent !== 0) mods.push({ id, sourceId: 'xinfa_v34', sourceType: 'heart_method', stat, percent })
    }
    if (tags.has('la_han_dinh_than') && this.thienDinhStacks > 0) {
      pushPct('xf_thien_dinh_as', 'speed', this.thienDinhStacks * 0.02)
      pushPct('xf_thien_dinh_dr', 'finalDamageReductionPercent', this.thienDinhStacks * 0.02)
    }
    if (tags.has('hoanh_luyen_kim_chung') && input.playerHasWard) {
      pushPct('xf_kim_chung_ext', 'externalDamageFlat', 0.12)
    }
    if (tags.has('lang_gia_cuu_duong') && input.playerMpRatio >= 0.5) pushPct('xf_lang_gia_as', 'speed', 0.1)
    if (tags.has('thanh_hu_linh_bo') && this.thanhHuBuffRemainingSec > 0) {
      pushPct('xf_thanh_hu_as', 'speed', 0.15)
      pushPct('xf_thanh_hu_ms', 'moveSpeedMultiplier', 0.12)
    }
    if (tags.has('hau_ky_vo_cuc')) {
      const ratio = computePureChuThienRatio(input.cleanPerfectChuThienCount)
      if (ratio > 0) pushPct('xf_hau_ky_as', 'speed', Number((0.18 * ratio).toFixed(4)))
    }
    if (tags.has('thap_bo_nhat_sat') && this.thapBoHasteRemainingSec > 0) pushPct('xf_thap_bo_haste', 'speed', 0.2)
    if (tags.has('huyen_am_nhiep_khi') && this.huyenAmStacks > 0) pushPct('xf_huyen_am_int', 'internalPower', this.huyenAmStacks * 0.04)
    appendTayTuyLiveCombatModifiers(this.tayTuy, tags, mods, input.mainScrollId)
    return mods
  }

  computeExtraAutoMpDiscount(input: {
    readonly activePassiveIds?: readonly string[]
    readonly isOriginBasicSkill: boolean
    readonly cleanPerfectChuThienCount?: number
  }): number {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    let discount = 0
    if (input.isOriginBasicSkill && tags.has('origin_basic_mp_discount_10pct')) discount += 0.1
    if (tags.has('hau_ky_vo_cuc')) discount += 0.2 * computePureChuThienRatio(input.cleanPerfectChuThienCount)
    if (tags.has('tat_phong_luu_anh') && this.tatPhongDiscountRemainingSec > 0) discount += 0.25
    return Number(Math.min(0.5, discount).toFixed(4))
  }

  onPlayerCastStarted(input: {
    readonly slotId: SkillSlotId
    readonly castGroupId: string
    readonly activePassiveIds?: readonly string[]
    readonly playerMaxMp: number
  }): { readonly restoreMp: number } {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    if (input.slotId === 'auto' && tags.has('thai_cuc_suc_the')) {
      this.sucTheCastGroupId = input.castGroupId
      this.sucTheCastStacks = this.sucTheStacks
    }
    let restoreMp = 0
    if (input.slotId === 'agile') {
      if (tags.has('thanh_hu_linh_bo')) {
        this.thanhHuBuffRemainingSec = 4.0
        this.reactivePulseSeq += 1
        if (this.thanhHuIcd <= 0) {
          this.thanhHuIcd = 4.0
          restoreMp += Math.round(input.playerMaxMp * 0.05)
        }
      }
      if (tags.has('tat_phong_luu_anh')) {
        this.tatPhongDiscountRemainingSec = 4.0
        this.reactivePulseSeq += 1
      }
    }
    return { restoreMp }
  }

  evaluatePreHit(input: {
    readonly activePassiveIds?: readonly string[]
    readonly mainScrollId?: string | null
    readonly skillSlotId: SkillSlotId
    readonly skillPianxiang: PianxiangId
    readonly castGroupId?: string
    readonly targetId: string
    readonly targetIsSlowed: boolean
    readonly playerMpRatio: number
    readonly isCounterHit?: boolean
  }): XinfaPreHitEvaluation {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    let sucTheStacksUsed = 0
    if (input.skillSlotId === 'auto' && tags.has('thai_cuc_suc_the')) {
      sucTheStacksUsed =
        input.castGroupId && this.sucTheCastGroupId === input.castGroupId
          ? this.sucTheCastStacks
          : this.sucTheStacks
    }
    return evaluateDynamicPreHitBonusesV34({
      tags,
      mainScrollId: input.mainScrollId,
      skillSlotId: input.skillSlotId,
      skillPianxiang: input.skillPianxiang,
      targetPoisonStacks: this.vanDocByTarget.get(input.targetId)?.stacks ?? 0,
      targetIsSlowed: input.targetIsSlowed,
      playerMpRatio: input.playerMpRatio,
      sucTheStacksUsed,
      canTriggerMultiHit: this.multiHitIcd <= 0,
      thienNhanAutoHitCount: this.thienNhanAutoHitCount,
      isCounterHit: input.isCounterHit,
    })
  }

  private applyAutoTargetDebuffs(
    tags: ReadonlySet<string>,
    targetId: string,
  ): {
    applyDefShredFraction: number
    applyDefShredDurationSec: number
    applySlowFraction: number
    applyAttackSlowFraction: number
    applySlowDurationSec: number
    applyPoisonStacks: number
  } {
    let applyDefShredFraction = 0
    let applyDefShredDurationSec = 0
    let applySlowFraction = 0
    let applyAttackSlowFraction = 0
    let applySlowDurationSec = 0
    let applyPoisonStacks = 0
    if (tags.has('ban_nhuoc_pha_chuong')) {
      const next = Math.min(MAX_BAN_NHUOC_STACKS, (this.banNhuocShredByTarget.get(targetId)?.stacks ?? 0) + 1)
      this.banNhuocShredByTarget.set(targetId, { stacks: next, remainingSec: 6.0 })
      applyDefShredFraction = next * 0.04
      applyDefShredDurationSec = 6.0
    }
    if (tags.has('van_doc_thuc_cot')) {
      const cur = this.vanDocByTarget.get(targetId)
      const next = Math.min(MAX_VAN_DOC_STACKS, (cur?.stacks ?? 0) + 1)
      this.vanDocByTarget.set(targetId, { stacks: next, remainingSec: 5.0, dotAccumSec: cur?.dotAccumSec ?? 0 })
      applyPoisonStacks = next
      applyAttackSlowFraction = Math.max(applyAttackSlowFraction, next * 0.03)
      applySlowDurationSec = Math.max(applySlowDurationSec, 5.0)
    }
    if (tags.has('huyen_bang_han_khi')) {
      applySlowFraction = Math.max(applySlowFraction, 0.22)
      applyAttackSlowFraction = Math.max(applyAttackSlowFraction, 0.12)
      applySlowDurationSec = Math.max(applySlowDurationSec, 3.0)
    }
    return {
      applyDefShredFraction,
      applyDefShredDurationSec,
      applySlowFraction,
      applyAttackSlowFraction,
      applySlowDurationSec,
      applyPoisonStacks,
    }
  }

  onPlayerHitLanded(input: {
    readonly activePassiveIds?: readonly string[]
    readonly mainScrollId?: string | null
    readonly skillSlotId: SkillSlotId
    readonly castGroupId?: string
    readonly targetId: string
    readonly isCrit: boolean
    readonly multiHitTriggered: boolean
    readonly multiHitIcdSec: number
    readonly playerMaxHp: number
    readonly playerMaxMp: number
    readonly dealtDamage?: number
  }): XinfaAutoHitOutcome {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    let healHp = 0
    let restoreMp = 0
    let bonusYinPulseDamage = 0
    if (input.multiHitTriggered) this.multiHitIcd = Math.max(0.5, input.multiHitIcdSec)

    let debuffs = {
      applyDefShredFraction: 0,
      applyDefShredDurationSec: 0,
      applySlowFraction: 0,
      applyAttackSlowFraction: 0,
      applySlowDurationSec: 0,
      applyPoisonStacks: 0,
    }
    if (input.skillSlotId === 'auto') {
      this.sucTheNoAttackAccumSec = 0
      if (tags.has('thai_cuc_suc_the')) this.sucTheStacks = 0
      if (tags.has('thien_tam_khi_lieu') && this.thienTamHitIcd <= 0) {
        this.thienTamHitIcd = 1.2
        healHp += Math.round(input.playerMaxHp * 0.015)
        restoreMp += Math.round(input.playerMaxMp * 0.02)
      }
      if (tags.has('la_han_dinh_than')) {
        this.thienDinhStacks = Math.min(MAX_THIEN_DINH_STACKS, this.thienDinhStacks + 1)
        this.thienDinhRemainingSec = 4.0
      }
      if (tags.has('huyen_am_nhiep_khi')) {
        this.huyenAmStacks = Math.min(MAX_HUYEN_AM_STACKS, this.huyenAmStacks + 1)
        this.huyenAmRemainingSec = 5.0
      }
      if (tags.has('thien_nhan_lien_phong')) {
        this.thienNhanAutoHitCount += 1
        if (this.thienNhanAutoHitCount % 3 === 0) restoreMp += Math.round(input.playerMaxMp * 0.02)
      }
      debuffs = this.applyAutoTargetDebuffs(tags, input.targetId)
    }
    if (tags.has('bach_doc_bat_xam') && this.bachDocIcd <= 0 && (this.vanDocByTarget.get(input.targetId)?.stacks ?? 0) >= 3) {
      this.bachDocIcd = 1.0
      restoreMp += Math.round(input.playerMaxMp * 0.02)
      healHp += Math.round(input.playerMaxHp * 0.015)
      this.reactivePulseSeq += 1
    }
    if (input.isCrit && tags.has('huyen_am_nhiep_khi') && this.huyenAmCritMpIcd <= 0) {
      this.huyenAmCritMpIcd = 1.2
      restoreMp += Math.round(input.playerMaxMp * 0.025)
    }
    const bmHit = evaluateBacMinhHitPassive({ state: this.bacMinh, tags, mainScrollId: input.mainScrollId, playerMaxMp: input.playerMaxMp, dealtDamage: input.dealtDamage })
    restoreMp += bmHit.restoreMp
    bonusYinPulseDamage += bmHit.bonusYinPulseDamage
    if (bmHit.pulsed) this.reactivePulseSeq += 1
    return { healHp, restoreMp, bonusYinPulseDamage, ...debuffs }
  }

  onPlayerDodgedOrParried(input: {
    readonly kind: 'dodge'; readonly activePassiveIds?: readonly string[]; readonly mainScrollId?: string | null
    readonly playerMaxHp: number; readonly playerMaxMp: number; readonly playerGenGu?: number
  }): XinfaDodgeOrParryOutcome {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    let restoreMp = 0
    if (tags.has('thai_cuc_suc_the')) this.sucTheStacks = MAX_SUC_THE_STACKS
    if (tags.has('thanh_hu_linh_bo')) {
      this.thanhHuBuffRemainingSec = 4.0; this.reactivePulseSeq += 1
      if (this.thanhHuIcd <= 0) { this.thanhHuIcd = 4.0; restoreMp += Math.round(input.playerMaxMp * 0.05) }
    }
    if (tags.has('tat_phong_luu_anh')) { this.tatPhongDiscountRemainingSec = 4.0; this.reactivePulseSeq += 1 }
    const tt = evaluateTienThienFormationTrigger({
      state: this.tayTuy.tienThien, tags, mainScrollId: input.mainScrollId,
      playerCurrentHp: input.playerMaxHp, playerMaxHp: input.playerMaxHp, playerGenGu: input.playerGenGu ?? 0, wasParryOrDodge: true,
    })
    if (tt.triggered) { if (this.lastObservedWard !== null) this.lastObservedWard += tt.grantWard; this.reactivePulseSeq += 1 }
    return { restoreMp, grantWard: tt.grantWard }
  }

  onPlayerEnemyKilled(input: {
    readonly activePassiveIds?: readonly string[]
    readonly playerMaxHp: number
    readonly playerMaxMp: number
  }): { readonly resetAgileCooldown: boolean; readonly healHp: number; readonly restoreMp: number } {
    if (!collectPassiveTagsV34(input.activePassiveIds).has('thap_bo_nhat_sat')) {
      return { resetAgileCooldown: false, healHp: 0, restoreMp: 0 }
    }
    this.thapBoHasteRemainingSec = 5.0
    this.reactivePulseSeq += 1
    return {
      resetAgileCooldown: true,
      healHp: Math.round(input.playerMaxHp * 0.1),
      restoreMp: Math.round(input.playerMaxMp * 0.2),
    }
  }

  evaluateIncomingDamageModifiers(input: {
    readonly activePassiveIds?: readonly string[]
    readonly incomingPianxiang: PianxiangId
    readonly isPoisonHazard?: boolean
    readonly playerMpRatio: number
  }): XinfaIncomingDamageModifiers {
    return evaluateIncomingModifiersV34({
      tags: collectPassiveTagsV34(input.activePassiveIds),
      incomingPianxiang: input.incomingPianxiang,
      isPoisonHazard: input.isPoisonHazard,
      playerMpRatio: input.playerMpRatio,
      quyTucInvulnActive: this.quyTucInvulnRemainingSec > 0,
      bacMinhShieldReady: this.bacMinh.shieldIcd <= 0,
      bacMinhState: this.bacMinh,
      tayTuyState: this.tayTuy,
    })
  }

  onPlayerDamaged(input: {
    readonly activePassiveIds?: readonly string[]
    readonly mainScrollId?: string | null
    readonly wardBrokeNow: boolean
    readonly wasParry: boolean
    readonly playerCurrentHp: number
    readonly playerMaxHp: number
    readonly playerMaxMp: number
    readonly playerGenGu: number
    readonly damageTaken?: number
    readonly isHeavyHit?: boolean
    readonly manaShieldAbsorbed?: number
  }): XinfaDamagedOutcome {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    this.kimChungUnhitSec = 0
    let healHp = 0
    let restoreMp = 0
    let grantWard = 0
    let cleanseSlowAndPoison = false
    let wardBreakShockwaveDamage = 0
    let wardBreakShockwaveRadiusPx = 0
    let wardBreakStaggerSec = 0

    if (tags.has('thanh_phong_phat_son') && this.thanhPhongHitIcd <= 0) {
      this.thanhPhongHitIcd = 1.2
      restoreMp += Math.round(input.playerMaxMp * 0.04)
    }
    if (
      tags.has('lang_gia_cuu_duong') &&
      this.langGiaSaveCd <= 0 &&
      input.playerCurrentHp > 0 &&
      input.playerCurrentHp / Math.max(1, input.playerMaxHp) < 0.35
    ) {
      this.langGiaSaveCd = 22.0
      healHp += Math.round(input.playerMaxHp * 0.18)
      cleanseSlowAndPoison = true
    }
    if (tags.has('so_duong_ho_khi')) {
      if (this.soDuongMpIcd <= 0) {
        this.soDuongMpIcd = 1.5
        restoreMp += Math.round(input.playerMaxMp * 0.035)
      }
      if (this.soDuongWardCd <= 0) {
        this.soDuongWardCd = 6.0
        this.soDuongWardRemainingSec = 4.0
        const wardAmt = Math.round(input.playerMaxHp * 0.08)
        this.soDuongWardGrantedAmount = wardAmt
        grantWard += wardAmt
        this.reactivePulseSeq += 1
      }
    }
    if (tags.has('tinh_cong_hu_thuc') && this.autoCounterIcd <= 0) {
      this.autoCounterIcd = 1.5
      restoreMp += Math.round(input.playerMaxMp * 0.05)
      this.reactivePulseSeq += 1
    }
    if (tags.has('kim_cang_no_muc') && input.wardBrokeNow && !input.wasParry && this.kimChungShockwaveIcd <= 0) {
      this.kimChungShockwaveIcd = 6.0
      wardBreakShockwaveDamage = Math.max(35, Math.round(30 + input.playerGenGu * 4.5))
      wardBreakShockwaveRadiusPx = 135
      wardBreakStaggerSec = 0.6
      this.reactivePulseSeq += 1
    }
    const phamThien = evaluatePhamThienDamagedPassive({
      state: this.tayTuy, tags, mainScrollId: input.mainScrollId, playerCurrentHp: input.playerCurrentHp,
      playerMaxHp: input.playerMaxHp, playerGenGu: input.playerGenGu, damageTaken: input.damageTaken, wasParry: input.wasParry,
    })
    if (phamThien.triggered) {
      grantWard += phamThien.grantWard
      wardBreakShockwaveDamage = Math.max(wardBreakShockwaveDamage, phamThien.shockwaveDamage)
      wardBreakShockwaveRadiusPx = Math.max(wardBreakShockwaveRadiusPx, phamThien.shockwaveRadiusPx)
      wardBreakStaggerSec = Math.max(wardBreakStaggerSec, phamThien.staggerSec)
      this.reactivePulseSeq += 1
    }
    const bmDmg = evaluateBacMinhDamagedPassive({
      state: this.bacMinh,
      tags,
      playerMaxHp: input.playerMaxHp,
      damageTaken: input.damageTaken,
      isHeavyHit: input.isHeavyHit,
      manaShieldAbsorbed: input.manaShieldAbsorbed,
    })
    grantWard += bmDmg.grantWard
    if (grantWard > 0 && this.lastObservedWard !== null) this.lastObservedWard += grantWard
    this.reactivePulseSeq += bmDmg.pulseCount
    return { healHp, restoreMp, grantWard, cleanseSlowAndPoison, wardBreakShockwaveDamage, wardBreakShockwaveRadiusPx, wardBreakStaggerSec }
  }

  tryTriggerQuyTucRevive(input: {
    readonly activePassiveIds?: readonly string[]
    readonly playerMaxHp: number
    readonly playerMaxMp: number
  }): XinfaQuyTucReviveResult {
    const tags = collectPassiveTagsV34(input.activePassiveIds)
    if (!tags.has('quy_tuc_phuc_sinh') || this.quyTucReviveCd > 0) {
      return { triggered: false, healHp: 0, restoreMp: 0, invulnDurationSec: 0, knockbackRadiusPx: 0, knockbackPx: 0 }
    }
    this.quyTucReviveCd = 90.0
    this.quyTucInvulnRemainingSec = 1.5
    this.reactivePulseSeq += 1
    return {
      triggered: true,
      healHp: Math.round(input.playerMaxHp * 0.3),
      restoreMp: Math.round(input.playerMaxMp * 0.35),
      invulnDurationSec: 1.5,
      knockbackRadiusPx: 145,
      knockbackPx: 65,
    }
  }
}
