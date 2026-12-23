// Toggle Stance lifecycle, % maxMP economy, and Cuu Cung Do auto-dodge controller.
// Sole vitals mutation path is EntityVitalsSystem (spendMp / applyRealtimeRegen).
// Zero skillId/sectId branches: driven strictly by SkillToggleStanceSpec.

import type { CombatEntity, CombatSkillDef, SkillSlotId } from '../contracts/combat'
import type { SkillToggleStanceSpec } from '../contracts/combatVfx3d'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldPoint } from '../foundation/spatial25d'
import { resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { buildCalloutVfxEvent } from './WorldCombatActionRules'
import { solveCuuCungSafeSpot, type IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'

export interface LangBaStanceState {
  active: boolean
  activeStanceKey: string | null
  spec: SkillToggleStanceSpec | null
  skillLevel: number
  refundIcdRemainingSec: number
}

export interface StanceHostPlayer {
  readonly position: { x: number; y: number }
  readonly bodyRadiusPx: number
  readonly combatEntity: CombatEntity
  isResting: boolean
  cooldownBySlot: Map<SkillSlotId, number>
  langBaStanceActive?: boolean
  langBaPalaceRadiusM?: number
  langBaBacMinhFusionActive?: boolean
}

export function createLangBaStanceState(): LangBaStanceState {
  return {
    active: false,
    activeStanceKey: null,
    spec: null,
    skillLevel: 1,
    refundIcdRemainingSec: 0,
  }
}

export function deactivateLangBaStance(state: LangBaStanceState, player: StanceHostPlayer): void {
  state.active = false
  state.activeStanceKey = null
  state.spec = null
  state.skillLevel = 1
  state.refundIcdRemainingSec = 0
  player.langBaStanceActive = false
  player.langBaPalaceRadiusM = undefined
  player.langBaBacMinhFusionActive = false
}

function isToggleStanceHeartFusionActive(
  state: LangBaStanceState,
  mainHeartScrollId?: string | null,
  previewMainHeartScrollId?: string | null,
): boolean {
  const req = state.spec?.fusionMainHeartScrollId
  if (!state.active || !req) return false
  return mainHeartScrollId === req || previewMainHeartScrollId === req
}

function computeEffectivePalaceRadiusM(
  state: LangBaStanceState,
  mainHeartScrollId?: string | null,
  previewMainHeartScrollId?: string | null,
): number {
  if (!state.spec) return 0
  const bonus = state.activeStanceKey ? resolveV34SkillTierBonus(state.activeStanceKey, state.skillLevel) : null
  const baseRadius = state.spec.palaceRadiusM + (bonus?.palaceRadiusBonusM ?? 0)
  const fusionMult = isToggleStanceHeartFusionActive(state, mainHeartScrollId, previewMainHeartScrollId)
    ? (state.spec.fusionPalaceRadiusMultiplier ?? 1)
    : 1
  return Number((baseRadius * fusionMult).toFixed(2))
}

export function tryCastToggleStanceSkill(input: {
  readonly state: LangBaStanceState
  readonly player: StanceHostPlayer
  readonly skill: CombatSkillDef
  readonly slotId: SkillSlotId
  readonly skillLevel: number
  readonly mainHeartScrollId?: string | null
  readonly previewMainHeartScrollId?: string | null
  readonly vitals: EntityVitalsSystem
  readonly nextEventSeq: () => number
  readonly pushVfxEvent: (event: SkillVfxEvent) => void
}): { readonly handled: boolean; readonly activated: boolean; readonly insufficientMp?: boolean } {
  const spec = input.skill.toggleStanceSpec
  if (!spec) return { handled: false, activated: false }

  const { state, player, skill, slotId, vitals } = input
  const cdLeft = player.cooldownBySlot.get(slotId) ?? 0
  if (cdLeft > 1e-6) return { handled: true, activated: false }

  const stanceKey = skill.skillId
  if (state.active && state.activeStanceKey === stanceKey) {
    deactivateLangBaStance(state, player)
    player.cooldownBySlot.set(slotId, Math.max(0.25, skill.cooldownSec))
    return { handled: true, activated: false }
  }

  const entity = player.combatEntity
  const activationCost = Math.max(1, entity.maxMp * spec.activationMaxMpFraction)
  if (entity.currentMp + 1e-6 < activationCost) {
    return { handled: true, activated: false, insufficientMp: true }
  }

  vitals.spendMp(entity, activationCost, stanceKey)
  state.active = true
  state.activeStanceKey = stanceKey
  state.spec = spec
  state.skillLevel = Math.max(1, Math.trunc(input.skillLevel))
  state.refundIcdRemainingSec = 0

  player.isResting = false
  player.langBaStanceActive = true
  player.langBaBacMinhFusionActive = isToggleStanceHeartFusionActive(state, input.mainHeartScrollId, input.previewMainHeartScrollId)
  player.langBaPalaceRadiusM = computeEffectivePalaceRadiusM(state, input.mainHeartScrollId, input.previewMainHeartScrollId)
  player.cooldownBySlot.set(slotId, Math.max(0.25, skill.cooldownSec))

  const seq = input.nextEventSeq()
  input.pushVfxEvent({
    id: `vfx_stance_on_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind: 'lang_ba_cuu_cung_stance',
    vfxPackId: null,
    x: player.position.x,
    y: player.position.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: 0,
    radiusPx: Math.round(player.langBaPalaceRadiusM * 46),
    worldScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'water',
    delayMs: 0,
    ttlMs: 360,
  })
  return { handled: true, activated: true }
}

export function stepLangBaStance(input: {
  readonly state: LangBaStanceState
  readonly player: StanceHostPlayer
  readonly equippedAgileSkillId: string | null
  readonly equippedAgileSkillLevel: number
  readonly mainHeartScrollId?: string | null
  readonly previewMainHeartScrollId?: string | null
  readonly vitals: EntityVitalsSystem
  readonly dtSeconds: number
}): void {
  const { state, player, vitals, dtSeconds } = input
  if (state.refundIcdRemainingSec > 0) {
    state.refundIcdRemainingSec = Math.max(0, state.refundIcdRemainingSec - dtSeconds)
  }

  if (!state.active || !state.spec || !state.activeStanceKey) {
    player.langBaStanceActive = false
    player.langBaPalaceRadiusM = undefined
    player.langBaBacMinhFusionActive = false
    return
  }

  const entity = player.combatEntity
  const equippedMatches = input.equippedAgileSkillId === state.activeStanceKey
  if (!entity.alive || player.isResting || !equippedMatches || entity.currentMp <= 0.01) {
    deactivateLangBaStance(state, player)
    return
  }

  state.skillLevel = Math.max(1, Math.trunc(input.equippedAgileSkillLevel))
  const tierBonus = resolveV34SkillTierBonus(state.activeStanceKey, state.skillLevel)
  const drainReduction = Math.min(0.5, Math.max(0, tierBonus?.stanceDrainReductionFraction ?? 0))
  const drainAmount = entity.maxMp * state.spec.drainMaxMpFractionPerSec * (1 - drainReduction) * dtSeconds
  if (drainAmount > 0) {
    vitals.spendMp(entity, drainAmount, state.activeStanceKey)
  }

  if (entity.currentMp <= 0.01) {
    deactivateLangBaStance(state, player)
    return
  }

  player.langBaStanceActive = true
  player.langBaBacMinhFusionActive = isToggleStanceHeartFusionActive(state, input.mainHeartScrollId, input.previewMainHeartScrollId)
  player.langBaPalaceRadiusM = computeEffectivePalaceRadiusM(state, input.mainHeartScrollId, input.previewMainHeartScrollId)
}

export function tryAutoDodgeIncomingThreat(input: {
  readonly state: LangBaStanceState
  readonly player: StanceHostPlayer
  readonly mainHeartScrollId?: string | null
  readonly previewMainHeartScrollId?: string | null
  readonly threat: IncomingThreatGeometry
  readonly collisionWorld: WorldCollisionWorld
  readonly zonePxPerMeter?: number
  readonly worldSlice?: { position: { x: number; y: number } }
  readonly vitals: EntityVitalsSystem
  readonly nextEventSeq: () => number
  readonly pushVfxEvent: (event: SkillVfxEvent) => void
  readonly onDodged?: () => void
}): boolean {
  const { state, player, vitals } = input
  if (!state.active || !state.spec || !state.activeStanceKey) return false
  if (!player.combatEntity.alive || player.combatEntity.currentMp <= 0.01) return false

  const palaceRadiusM = computeEffectivePalaceRadiusM(state, input.mainHeartScrollId, input.previewMainHeartScrollId)
  const solve = solveCuuCungSafeSpot({
    playerPos: player.position,
    playerBodyRadiusPx: player.bodyRadiusPx,
    palaceRadiusM,
    threat: input.threat,
    collisionWorld: input.collisionWorld,
    zonePxPerMeter: input.zonePxPerMeter,
  })
  if (!solve.dodged) return false

  const fromX = player.position.x
  const fromY = player.position.y
  const safePt: WorldPoint = solve.safePoint
  player.position.x = safePt.x
  player.position.y = safePt.y
  if (input.worldSlice) {
    input.worldSlice.position = { x: Math.round(safePt.x), y: Math.round(safePt.y) }
  }

  // Refund % maxMP and trigger dodge passives only when off refund ICD (prevents rapid multi-proc loops).
  if (state.refundIcdRemainingSec <= 1e-6) {
    const tierBonus = resolveV34SkillTierBonus(state.activeStanceKey, state.skillLevel)
    const refundFrac = state.spec.dodgeRefundMaxMpFraction + (tierBonus?.dodgeRefundBonusFraction ?? 0)
    const refundMp = player.combatEntity.maxMp * refundFrac
    if (refundMp > 0) {
      vitals.applyRealtimeRegen(player.combatEntity, { mp: refundMp }, state.activeStanceKey)
    }
    state.refundIcdRemainingSec = Math.max(0.25, state.spec.dodgeRefundIcdSec)
    input.onDodged?.()
  }

  const calloutSeq = input.nextEventSeq()
  input.pushVfxEvent(
    buildCalloutVfxEvent({
      seq: calloutSeq,
      burstKind: 'iframe',
      labelText: 'L\u0103ng Ba!',
      position: player.position,
      element: 'water',
    }),
  )

  const stepSeq = input.nextEventSeq()
  input.pushVfxEvent({
    id: `vfx_langba_sidestep_${stepSeq}`,
    seq: stepSeq,
    kind: 'skill_burst',
    burstKind: 'lang_ba_micro_sidestep',
    vfxPackId: null,
    x: safePt.x,
    y: safePt.y,
    fromX,
    fromY,
    rotationRad: Math.atan2(solve.dodgeDirZ, solve.dodgeDirX),
    radiusPx: Math.round(palaceRadiusM * 46),
    worldScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'water',
    amount: solve.dodgeOffsetM,
    delayMs: 0,
    ttlMs: Math.round(state.spec.microSidestepDurationSec * 1000),
  })
  return true
}
