// Scripted defeat and non-lethal vitals/VFX effect helper for Ky Ngo encounters (Wave 6A/6B).
// Routes every HP/MP/alive mutation strictly through EntityVitalsSystem (Rule A1).

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatTelemetryEvent } from '../contracts/combat'
import type { CombatSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { LangBaStanceState } from './WorldLangBaStanceHelper'
import { deactivateLangBaStance } from './WorldLangBaStanceHelper'
import { resetPlayerAerialState } from './WorldTheVanAerialHelper'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface ExecuteScriptedDefeatInput {
  readonly player: PlayerActorState | null
  readonly vitals: EntityVitalsSystem
  readonly langBaStance: LangBaStanceState
  readonly sourceId: string
  readonly reasonKey: string
  readonly nowMs: number
  readonly combatSlice?: CombatSlice
  readonly forceCancelActiveMotion: (player: PlayerActorState) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void
}

export interface ExecuteScriptedDefeatResult {
  readonly defeated: boolean
  readonly sourceId: string
  readonly reasonKey: string
}

export interface WorldCombatKyNgoEffectSpec {
  readonly sourceId: string
  readonly drainCurrentMpFraction?: number
  readonly nonLethalHpDamageFraction?: number
  readonly poisonDurationSec?: number
  readonly poisonSlowFraction?: number
  readonly poisonHealCutFraction?: number
  readonly internalInjuryDurationSec?: number
  readonly internalInjurySlowFraction?: number
  readonly internalInjuryHealCutFraction?: number
  readonly vfxBurstKind?:
    | 'ky_ngo_qi_channel'
    | 'ky_ngo_venom_backlash'
    | 'ky_ngo_needle_burst'
    | 'ky_ngo_soundwave_harmony'
    | 'ky_ngo_sonic_shatter'
    | 'ky_ngo_tidal_wave'
  readonly targetPoint?: WorldPoint
}

export interface ExecuteWorldCombatKyNgoEffectInput {
  readonly player: PlayerActorState | null
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses: WorldTimedStatusSystem
  readonly effect: WorldCombatKyNgoEffectSpec
  readonly nowMs: number
  readonly combatSlice?: CombatSlice
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}

export interface ExecuteWorldCombatKyNgoEffectResult {
  readonly mpSpent: number
  readonly hpLost: number
  readonly poisonedApplied: boolean
  readonly internalInjuryApplied: boolean
  readonly vfxEmitted: boolean
}

type KyNgoBurstKind = NonNullable<WorldCombatKyNgoEffectSpec['vfxBurstKind']>

interface KyNgoBurstVfxPreset {
  readonly eventKind: 'heal_pulse' | 'skill_burst'
  readonly radiusPx: number
  readonly element: 'wood' | 'fire' | 'water'
  readonly ttlMs: number
  readonly textureSlot: 'tex_moc_venom_splash' | 'tex_util_radial_glow'
  readonly hdrIntensity: number
  readonly colorHex: string
  readonly accentHex: string
  readonly hitstopMs: number
  readonly cameraShakePx: number
}

const KY_NGO_BURST_VFX_PRESETS: Readonly<Record<KyNgoBurstKind, KyNgoBurstVfxPreset>> = {
  ky_ngo_qi_channel: {
    eventKind: 'heal_pulse', radiusPx: 112, element: 'water', ttlMs: 980,
    textureSlot: 'tex_util_radial_glow', hdrIntensity: 1.48,
    colorHex: '#34d399', accentHex: '#f5d061', hitstopMs: 0, cameraShakePx: 0,
  },
  ky_ngo_soundwave_harmony: {
    eventKind: 'heal_pulse', radiusPx: 112, element: 'water', ttlMs: 980,
    textureSlot: 'tex_util_radial_glow', hdrIntensity: 1.48,
    colorHex: '#34d399', accentHex: '#f5d061', hitstopMs: 0, cameraShakePx: 0,
  },
  ky_ngo_venom_backlash: {
    eventKind: 'skill_burst', radiusPx: 112, element: 'wood', ttlMs: 920,
    textureSlot: 'tex_moc_venom_splash', hdrIntensity: 1.85,
    colorHex: '#9b30ff', accentHex: '#e11d48', hitstopMs: 32, cameraShakePx: 6,
  },
  ky_ngo_needle_burst: {
    eventKind: 'skill_burst', radiusPx: 128, element: 'wood', ttlMs: 760,
    textureSlot: 'tex_util_radial_glow', hdrIntensity: 1.65,
    colorHex: '#8ef0c0', accentHex: '#e2e8f0', hitstopMs: 22, cameraShakePx: 4,
  },
  ky_ngo_sonic_shatter: {
    eventKind: 'skill_burst', radiusPx: 128, element: 'fire', ttlMs: 880,
    textureSlot: 'tex_util_radial_glow', hdrIntensity: 1.85,
    colorHex: '#4f46e5', accentHex: '#f43f5e', hitstopMs: 28, cameraShakePx: 5,
  },
  ky_ngo_tidal_wave: {
    eventKind: 'heal_pulse', radiusPx: 136, element: 'water', ttlMs: 1120,
    textureSlot: 'tex_util_radial_glow', hdrIntensity: 1.72,
    colorHex: '#14b8a6', accentHex: '#99f6e4', hitstopMs: 0, cameraShakePx: 0,
  },
}

function buildKyNgoBurstVfxEvent(seq: number, burstKind: KyNgoBurstKind, pos: WorldPoint): SkillVfxEvent {
  const preset = KY_NGO_BURST_VFX_PRESETS[burstKind]
  return {
    id: `ky_ngo_vfx_${burstKind}_${seq}`,
    seq,
    kind: preset.eventKind,
    burstKind,
    vfxPackId: null,
    x: pos.x,
    y: pos.y,
    rotationRad: 0,
    radiusPx: preset.radiusPx,
    worldScale: 1,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: preset.element,
    delayMs: 0,
    ttlMs: preset.ttlMs,
    vfx3d: {
      presetId: burstKind,
      meshKind: 'shockwave_ring',
      textureSlot: preset.textureSlot,
      elementPalette: preset.element,
      hdrIntensity: preset.hdrIntensity,
      lightRadiusM: 3.6,
      lightColorHex: preset.colorHex,
      accentColorHex: preset.accentHex,
      hitstopMs: preset.hitstopMs,
      cameraShakePx: preset.cameraShakePx,
      groundConform: true,
    },
  }
}

function applyKyNgoVitalsDrain(
  player: PlayerActorState,
  vitals: EntityVitalsSystem,
  effect: WorldCombatKyNgoEffectSpec,
): { readonly mpSpent: number; readonly hpLost: number } {
  let mpSpent = 0
  if (typeof effect.drainCurrentMpFraction === 'number' && effect.drainCurrentMpFraction > 0) {
    const frac = Math.min(1, Math.max(0, effect.drainCurrentMpFraction))
    const spendAmt =
      frac >= 1 ? player.combatEntity.currentMp : Math.round(player.combatEntity.currentMp * frac)
    if (spendAmt > 0) mpSpent = vitals.spendMp(player.combatEntity, spendAmt, effect.sourceId)
  }

  let hpLost = 0
  if (
    player.combatEntity.alive &&
    typeof effect.nonLethalHpDamageFraction === 'number' &&
    effect.nonLethalHpDamageFraction > 0
  ) {
    const frac = Math.min(0.95, Math.max(0, effect.nonLethalHpDamageFraction))
    const rawDmg = Math.max(1, Math.round(player.combatEntity.maxHp * frac))
    // Sole vitals writer (Rule A1): 'sacrifice' bypasses shields; minTargetHp = 1 guarantees survival.
    hpLost = vitals.applyDirectDamage(player.combatEntity, rawDmg, 'sacrifice', effect.sourceId, 1)
    player.isResting = false
    player.hurtFlashRemainingMs = Math.max(player.hurtFlashRemainingMs, 900)
    player.combatStanceRemainingSec = Math.max(player.combatStanceRemainingSec, 4.0)
  }

  return { mpSpent, hpLost }
}

function applyKyNgoTimedStatusDebuffs(
  player: PlayerActorState,
  timedStatuses: WorldTimedStatusSystem,
  effect: WorldCombatKyNgoEffectSpec,
): { readonly poisonedApplied: boolean; readonly internalInjuryApplied: boolean } {
  if (!player.combatEntity.alive) {
    return { poisonedApplied: false, internalInjuryApplied: false }
  }
  let poisonedApplied = false
  if (typeof effect.poisonDurationSec === 'number' && effect.poisonDurationSec > 0) {
    timedStatuses.applyPoisoned(
      player.id,
      effect.poisonDurationSec,
      effect.poisonSlowFraction ?? 0.15,
      effect.poisonHealCutFraction ?? 0.25,
    )
    poisonedApplied = true
  }
  let internalInjuryApplied = false
  if (typeof effect.internalInjuryDurationSec === 'number' && effect.internalInjuryDurationSec > 0) {
    timedStatuses.applyInternalInjury(
      player.id,
      effect.internalInjuryDurationSec,
      effect.internalInjurySlowFraction ?? 0.2,
      effect.internalInjuryHealCutFraction ?? 0.25,
    )
    internalInjuryApplied = true
  }
  return { poisonedApplied, internalInjuryApplied }
}

export function executeWorldCombatKyNgoEffect(
  input: ExecuteWorldCombatKyNgoEffectInput,
): ExecuteWorldCombatKyNgoEffectResult {
  const { player, vitals, timedStatuses, effect, combatSlice } = input
  if (!player) {
    return { mpSpent: 0, hpLost: 0, poisonedApplied: false, internalInjuryApplied: false, vfxEmitted: false }
  }
  const { mpSpent, hpLost } = applyKyNgoVitalsDrain(player, vitals, effect)
  const { poisonedApplied, internalInjuryApplied } = applyKyNgoTimedStatusDebuffs(
    player,
    timedStatuses,
    effect,
  )
  if (combatSlice) {
    combatSlice.lastHpRatio =
      player.combatEntity.maxHp > 0 ? player.combatEntity.currentHp / player.combatEntity.maxHp : 1
    combatSlice.lastMpRatio =
      player.combatEntity.maxMp > 0 ? player.combatEntity.currentMp / player.combatEntity.maxMp : 1
  }
  let vfxEmitted = false
  if (effect.vfxBurstKind) {
    const pos = effect.targetPoint ?? player.position
    input.pushVfx(buildKyNgoBurstVfxEvent(input.nextSeq(), effect.vfxBurstKind, pos))
    vfxEmitted = true
  }
  return { mpSpent, hpLost, poisonedApplied, internalInjuryApplied, vfxEmitted }
}

export function executeWorldCombatScriptedDefeat(
  input: ExecuteScriptedDefeatInput,
): ExecuteScriptedDefeatResult {
  const { player, vitals, langBaStance, sourceId, reasonKey, nowMs } = input
  if (!player || !player.combatEntity.alive) {
    return { defeated: false, sourceId, reasonKey }
  }

  input.forceCancelActiveMotion(player)
  resetPlayerAerialState(player)
  deactivateLangBaStance(langBaStance, player)

  player.isResting = false
  player.moveDirX = 0
  player.moveDirY = 0
  player.autoWalkTarget = null
  player.activeAnimClip = 'die'
  player.activeAnimSeq += 1

  // Sole vitals writer (Rule A1): markDefeated explicitly bypasses surviveLethalHit / Quy Tuc Phuc Sinh.
  vitals.markDefeated(player.combatEntity, sourceId)
  if (input.combatSlice) {
    input.combatSlice.lastHpRatio = 0
  }

  input.pushAudio('collapse', 'combat', 'play_sfx', nowMs, player.position)
  input.pushTelemetry({
    type: 'actor_defeated',
    actorId: 'player',
    killerId: sourceId,
    timestampMs: nowMs,
    isBoss: false,
    isElite: false,
    combatExpGained: 0,
  })
  return { defeated: true, sourceId, reasonKey }
}
