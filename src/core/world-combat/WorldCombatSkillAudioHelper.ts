// Pure declarative combat skill audio cue & multi-beat pitch progression resolvers.
// Zero Vue/Pinia/Three imports and zero skillId/sectId branches (Rule A13 compliant).

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldPoint } from '../foundation/spatial25d'

export interface PushCombatAudioOpts {
  readonly volume?: number
  readonly pitch?: number
  readonly bypassCooldown?: boolean
}

export type PushCombatAudioFn = (
  id: string,
  category: AudioTriggerEvent['category'],
  action: AudioTriggerEvent['action'],
  timestampMs: number,
  worldPoint?: WorldPoint,
  opts?: PushCombatAudioOpts,
) => void

export interface ResolvedSkillAudioCue {
  readonly id: string
  readonly opts?: PushCombatAudioOpts
}

export function doesStageDeferPrimaryImpactAudio(stage: SkillStageDeliverySpec): boolean {
  return Boolean(
    stage.repeatHitSpec?.suppressInitialStageHit ||
      stage.sectGaugeBarrageSpec ||
      stage.skyConstellationBarrageSpec,
  )
}

export function resolveInitialStageAudioCue(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
): ResolvedSkillAudioCue | null {
  if (doesStageDeferPrimaryImpactAudio(stage)) {
    if (!stage.windupAudioId) return null
    return {
      id: stage.windupAudioId,
      opts: { volume: 0.85, ...(stage.audioPitch !== undefined ? { pitch: stage.audioPitch } : {}) },
    }
  }
  const rep = stage.repeatHitSpec
  const id = stage.vfx.audioId ?? rep?.perHitAudioIds?.[0] ?? rep?.perHitAudioId ?? skill.audioId
  if (!id) return null
  const isClimax = id.startsWith('sfx_climax_')
  const pitch = isClimax ? undefined : (rep?.perHitAudioPitches?.[0] ?? stage.audioPitch)
  return {
    id,
    ...(pitch !== undefined ? { opts: { pitch } } : {}),
  }
}

export function resolveRepeatPulseAudioCue(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly hitArrayIdx: number
  readonly climaxAudioId?: string
}): ResolvedSkillAudioCue | null {
  if (input.climaxAudioId) {
    return { id: input.climaxAudioId, opts: { bypassCooldown: true } }
  }
  const spec = input.stage.repeatHitSpec
  const stageAudio = input.stage.vfx.audioId
  const nonClimaxStageAudio = stageAudio && !stageAudio.startsWith('sfx_climax_') ? stageAudio : undefined
  const id =
    spec?.perHitAudioIds?.[input.hitArrayIdx] ??
    spec?.perHitAudioId ??
    nonClimaxStageAudio ??
    input.skill.audioId
  if (!id) return null
  const totalHits = Math.max(1, spec?.hitCount ?? 1)
  const defaultStepPitch =
    totalHits > 1
      ? Number((0.96 + (Math.min(input.hitArrayIdx, totalHits - 1) / Math.max(1, totalHits - 1)) * 0.1).toFixed(3))
      : undefined
  const pitch = spec?.perHitAudioPitches?.[input.hitArrayIdx] ?? input.stage.audioPitch ?? defaultStepPitch
  return {
    id,
    opts: {
      ...(pitch !== undefined ? { pitch } : {}),
      bypassCooldown: true,
    },
  }
}

export function resolveSkySwordBarrageImpactAudioCue(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly barrageAudioId?: string
  readonly isFinal: boolean
  readonly starIndex: number
}): ResolvedSkillAudioCue | null {
  const spec = input.stage.skyConstellationBarrageSpec
  if (input.isFinal && spec?.maxSwordBonus?.audioId) {
    return { id: spec.maxSwordBonus.audioId, opts: { bypassCooldown: true } }
  }
  const id = input.barrageAudioId ?? spec?.swordAudioId ?? input.stage.vfx.audioId ?? input.skill.audioId
  if (!id) return null
  const pitch = Number((0.93 + Math.min(6, Math.max(0, input.starIndex)) * 0.035).toFixed(3))
  return { id, opts: { pitch, volume: 0.88, bypassCooldown: true } }
}

export function resolveSectGaugeBarrageDropAudioCue(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly isFinal: boolean
  readonly vfxScale: number
}): ResolvedSkillAudioCue | null {
  const spec = input.stage.sectGaugeBarrageSpec
  if (input.isFinal && spec?.finalPalmAudioId) {
    return { id: spec.finalPalmAudioId, opts: { bypassCooldown: true } }
  }
  const id = spec?.palmAudioId ?? input.stage.vfx.audioId ?? input.skill.audioId
  if (!id) return null
  const pitch = input.vfxScale >= 1.15 ? 0.93 : input.vfxScale <= 0.85 ? 1.06 : 1.0
  return { id, opts: { pitch, volume: 0.9, bypassCooldown: true } }
}

const ENEMY_WEAPON_SFX_POOLS: Readonly<Record<WeaponQualificationKey, readonly string[]>> = {
  fist: ['q_kongfu', 'gl_skill_empty_003', 'gl_skill_empty_005'],
  sword: ['gl_skill_single_001', 'gl_skill_single_002'],
  saber: ['gl_skill_single_003', 'gl_skill_single_005'],
  spear_staff: ['gl_skill_both_001', 'gl_skill_both_002'],
  dual_dagger: ['gl_skill_single_002', 'gl_skill_single_003'],
  hidden_flute: ['fight_shoot_001', 'gl_skill_single_001'],
}

const ENEMY_BEAST_SFX_POOL = ['gl_za001_skill001', 'gl_za001_skill002'] as const
const ENEMY_RANGED_SFX_ID = 'fight_shoot_001'
const BEAST_SPRITE_PACK_RE =
  /(?:wolf|bear|boar|tiger|snake|spider|scorpion|ape|monkey|beast|monster|worm|toad|bat|croc|hound)/i

export interface EnemyAttackAudioInput {
  readonly kind: 'melee' | 'projectile' | 'skill'
  readonly weaponQualification?: WeaponQualificationKey
  readonly attackStyle?: 'melee' | 'ranged'
  readonly spritePackId?: string
  readonly isBoss?: boolean
  readonly seq?: number
}

export function resolveEnemyAttackAudioCue(input: EnemyAttackAudioInput): ResolvedSkillAudioCue {
  if (input.kind === 'skill' && input.isBoss) {
    return { id: 'sfx_boss_heavy_impact' }
  }
  if (input.kind === 'projectile' || (!input.weaponQualification && input.attackStyle === 'ranged')) {
    return { id: ENEMY_RANGED_SFX_ID, opts: { volume: 0.72 } }
  }
  const idx = Math.abs(Math.trunc(input.seq ?? 0))
  const pool =
    input.weaponQualification !== undefined
      ? ENEMY_WEAPON_SFX_POOLS[input.weaponQualification]
      : BEAST_SPRITE_PACK_RE.test(input.spritePackId ?? '')
        ? ENEMY_BEAST_SFX_POOL
        : ENEMY_WEAPON_SFX_POOLS.fist
  const id = pool[idx % pool.length] ?? 'q_kongfu'
  const volume = input.kind === 'skill' ? 0.82 : 0.68
  const pitch = input.kind === 'skill' ? 0.95 : Number((0.97 + (idx % 3) * 0.03).toFixed(2))
  return { id, opts: { volume, pitch } }
}
