// Declarative multi-charge slot state, passive Ward aura ceiling/regen, and melee parry/respawn helpers.
// Zero sectId/skillId branching; all vitals mutations route strictly through EntityVitalsSystem.

import type { AudioTriggerEvent } from '../contracts/audio'
import { resolveEffectiveCooldownSec } from '../combat/CombatTiming'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type {
  CombatEntity,
  CombatSkillDef,
  SkillPassiveDirectionalVitalSpec,
  SkillPassiveWardAuraSpec,
  SkillSlotId,
} from '../contracts/combat'
import type { CombatSlice, WorldSlice } from '../contracts/saveSlices'
import type { ActorDebuffVisual, SkillVfxEvent } from '../contracts/worldRuntime'
import { isPlayerBareHanded, UNARMED_PARRY_STAMINA_COST_MULT } from '../equipment/UnarmedMastery'
import type { WorldPoint } from '../foundation/spatial25d'
import { isMeleeWeaponQualification } from '../stats/QualificationSystem'
import type { WorldZoneDef } from '../world/WorldMapContract'
import { COMBAT_STAMINA_REGEN_PAUSE_SEC, PARRY_TUNING_CONFIG } from './WorldCombatActionRules'
import { buildRespawnBeamVfx, resolveActiveParryWeapon } from './WorldCombatCastHelper'
import type { WorldCombatM2Context } from './WorldCombatM2Bridge'
import type { PlayerActorState } from './WorldCombatPlayerOps'

const SLOTS_LIST: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

export interface SlotChargeState {
  boundKey: string
  charges: number
  maxCharges: number
  rechargeSec: number
  rechargeRemainingSec: number
}

export interface ChargeSlotCarrier {
  readonly combatEntity: CombatEntity
  cooldownBySlot: Map<SkillSlotId, number>
  chargesBySlot: Map<SkillSlotId, SlotChargeState>
}

export interface PassiveWardCarrier {
  readonly combatEntity: CombatEntity
  readonly isResting: boolean
  passiveWardInitKitId: string | null
  passiveWardCeilingApplied?: number
}

export function findActivePassiveWardAuraSpec(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  lockedSlots?: ReadonlySet<SkillSlotId>,
): SkillPassiveWardAuraSpec | null {
  for (const slotId of SLOTS_LIST) {
    if (lockedSlots?.has(slotId)) continue
    const spec = skillsBySlot[slotId].passiveWardAuraSpec
    if (spec) return spec
  }
  return null
}

export function findActivePassiveDirectionalVitalSpec(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  lockedSlots?: ReadonlySet<SkillSlotId>,
): SkillPassiveDirectionalVitalSpec | null {
  for (const slotId of SLOTS_LIST) {
    if (lockedSlots?.has(slotId)) continue
    const spec = skillsBySlot[slotId].passiveDirectionalVitalSpec
    if (spec) return spec
  }
  return null
}

export function applyPassiveWardAuraCeilingAndInit(
  player: PassiveWardCarrier,
  vitals: EntityVitalsSystem,
  passiveWardSpec: SkillPassiveWardAuraSpec | null,
  kitId: string,
): void {
  if (!passiveWardSpec) {
    player.passiveWardInitKitId = null
    player.passiveWardCeilingApplied = 0
    if (player.combatEntity.currentWard > player.combatEntity.stats.wardMax) {
      vitals.spendWard(player.combatEntity, player.combatEntity.currentWard - player.combatEntity.stats.wardMax, 'stat_refresh', 'passive_ward_aura')
    }
    return
  }
  const minWardMax = Math.max(1, Math.round(player.combatEntity.maxHp * passiveWardSpec.maxHpWardFraction))
  if (player.combatEntity.stats.wardMax < minWardMax) {
    player.combatEntity.stats = { ...player.combatEntity.stats, wardMax: minWardMax }
  }
  if (!player.combatEntity.alive) return
  const prevCeiling = player.passiveWardCeilingApplied ?? 0
  if (player.passiveWardInitKitId !== kitId) {
    player.passiveWardInitKitId = kitId
    player.passiveWardCeilingApplied = minWardMax
    vitals.grantWard(player.combatEntity, minWardMax, 'ward_grant', 'passive_ward_aura')
  } else if (minWardMax > prevCeiling && prevCeiling > 0 && player.combatEntity.currentWard >= prevCeiling - 0.5) {
    player.passiveWardCeilingApplied = minWardMax
    vitals.grantWard(player.combatEntity, minWardMax - prevCeiling, 'ward_grant', 'passive_ward_aura')
  } else {
    player.passiveWardCeilingApplied = minWardMax
  }
}

export function computePlayerRealtimeWardRegenDelta(
  player: PassiveWardCarrier,
  dtSeconds: number,
  passiveWardSpec?: SkillPassiveWardAuraSpec | null,
): number {
  const mult = player.isResting ? 3.0 : 1.0
  if (passiveWardSpec) {
    return player.combatEntity.maxHp * passiveWardSpec.regenMaxHpFractionPerSec * mult * dtSeconds
  }
  if (player.combatEntity.stats.wardMax > 0 && (player.isResting || player.combatEntity.secondsSinceLastHitLanded >= 4.0)) {
    return player.combatEntity.stats.wardMax * (player.isResting ? 0.12 : 0.03) * dtSeconds
  }
  return 0
}

export function syncPlayerSkillCharges(
  player: ChargeSlotCarrier,
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  resetFull = false,
): void {
  const cdr = player.combatEntity.stats.cooldownReductionPercent
  for (const slotId of SLOTS_LIST) {
    const def = skillsBySlot[slotId]
    const maxCharges = def.maxCharges ?? 1
    if (maxCharges <= 1) { player.chargesBySlot.delete(slotId); continue }
    const rechargeSec = Math.max(0.5, resolveEffectiveCooldownSec(def.chargeRechargeSec ?? Math.max(0.5, def.cooldownSec), cdr))
    const curr = player.chargesBySlot.get(slotId)
    const defKey = def.skillId
    if (!curr || resetFull || curr.boundKey !== defKey || curr.maxCharges !== maxCharges) {
      player.chargesBySlot.set(slotId, { boundKey: defKey, charges: maxCharges, maxCharges, rechargeSec, rechargeRemainingSec: 0 })
    } else {
      curr.rechargeSec = rechargeSec
    }
  }
}

export function hasAvailablePlayerSkillCharge(player: ChargeSlotCarrier, slotId: SkillSlotId): boolean {
  const st = player.chargesBySlot.get(slotId)
  return !st || st.charges > 0
}

export function consumePlayerSkillCharge(player: ChargeSlotCarrier, slotId: SkillSlotId): boolean {
  const st = player.chargesBySlot.get(slotId)
  if (!st) return true
  if (st.charges <= 0) return false
  st.charges -= 1
  if (st.charges < st.maxCharges && st.rechargeRemainingSec <= 0) st.rechargeRemainingSec = st.rechargeSec
  return true
}

export function advanceSlotChargeTimer(st: SlotChargeState, deltaSec: number): void {
  if (st.charges >= st.maxCharges) { st.rechargeRemainingSec = 0; return }
  st.rechargeRemainingSec -= deltaSec
  while (st.charges < st.maxCharges && st.rechargeRemainingSec <= 1e-9) {
    st.charges += 1
    st.rechargeRemainingSec = st.charges < st.maxCharges ? st.rechargeRemainingSec + st.rechargeSec : 0
  }
}

export function reducePlayerSlotCooldownOrCharge(player: ChargeSlotCarrier, slotId: SkillSlotId, sec: number): void {
  if (sec <= 0) return
  const curr = player.cooldownBySlot.get(slotId) ?? 0
  if (curr > 0) player.cooldownBySlot.set(slotId, Math.max(0, curr - sec))
  const st = player.chargesBySlot.get(slotId)
  if (st && st.charges < st.maxCharges) advanceSlotChargeTimer(st, sec)
}

export function mergeEnemyDebuffVisuals(
  base: readonly ActorDebuffVisual[],
  vital: ActorDebuffVisual | null,
): readonly ActorDebuffVisual[] {
  return vital ? [...base, vital] : base
}

export function canStartPlayerSkillCast(
  player: PlayerActorState | null,
  skill: CombatSkillDef | undefined,
  slotId: SkillSlotId,
): player is PlayerActorState {
  if (!player || !player.combatEntity.alive || player.uninterruptibleAnimRemainingSec > 0.001 || !skill || skill.isPassiveSlot) return false
  if ((player.cooldownBySlot.get(slotId) ?? 0) > 0.001 || !hasAvailablePlayerSkillCharge(player, slotId)) return false
  return !player.activeChannel || slotId === 'agile'
}

export function tryActivatePlayerMeleeParry(input: {
  readonly player: PlayerActorState; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null
  readonly nowMs: number; readonly forceCancelActiveMotion: (player: PlayerActorState) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): boolean {
  const { player, combatSlice, m2Context, nowMs } = input
  if (!player.combatEntity.alive || player.isResting || player.uninterruptibleAnimRemainingSec > 0.001) return false
  const parryWeapon = resolveActiveParryWeapon(combatSlice, m2Context)
  if (!isMeleeWeaponQualification(parryWeapon)) return false
  const cost = isPlayerBareHanded(m2Context?.equipment, m2Context?.equipmentSuppressed)
    ? PARRY_TUNING_CONFIG.staminaCostBase * UNARMED_PARRY_STAMINA_COST_MULT : PARRY_TUNING_CONFIG.staminaCostBase
  if (player.parryWindowRemainingSec > 0.001 || player.combatStamina < cost) return false
  input.forceCancelActiveMotion(player)
  const windowSec = PARRY_TUNING_CONFIG.normalWindowSec + (parryWeapon === 'sword' ? PARRY_TUNING_CONFIG.swordBonusWindowSec : 0)
  player.combatStamina = Math.max(0, player.combatStamina - cost)
  player.lastParryStaminaCost = cost; player.activeParryWeaponType = parryWeapon; player.combatStaminaRegenPauseSec = COMBAT_STAMINA_REGEN_PAUSE_SEC
  player.parryCooldownRemainingSec = 0; player.parryElapsedSec = 0; player.parryWindowRemainingSec = windowSec
  input.pushAudio('q_blade_voice', 'combat', 'play_sfx', nowMs, player.position)
  return true
}

export function respawnPlayerAtSafeSpawn(input: {
  readonly player: PlayerActorState; readonly zone: WorldZoneDef; readonly worldSlice: WorldSlice; readonly vitals: EntityVitalsSystem
  readonly nowMs: number; readonly nextSeq: () => number; readonly forceCancelActiveMotion: (player: PlayerActorState) => void
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { player, zone, worldSlice, vitals, nowMs } = input
  input.forceCancelActiveMotion(player)
  vitals.respawnAtFraction(player.combatEntity, 1, 'respawn'); player.combatStamina = player.maxCombatStamina
  player.passiveWardInitKitId = null; player.passiveWardCeilingApplied = 0
  for (const st of player.chargesBySlot.values()) { st.charges = st.maxCharges; st.rechargeRemainingSec = 0 }
  player.parryWindowRemainingSec = 0; player.parryElapsedSec = 0; player.riposteRemainingSec = 0; player.riposteCritChanceBonus = 0; player.iFrameRemainingSec = 0
  player.position.x = zone.safeSpawn.x; player.position.y = zone.safeSpawn.y; player.isResting = false; worldSlice.position = { ...zone.safeSpawn }
  input.pushVfx(buildRespawnBeamVfx(input.nextSeq(), zone.safeSpawn))
  input.pushAudio('fight_curea_001', 'combat', 'play_sfx', nowMs, zone.safeSpawn)
}
