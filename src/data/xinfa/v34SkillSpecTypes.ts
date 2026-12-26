// Pure declarative contracts & builders for all 36 Wuxia v3.4 active skills
// (6 Origin Basic Auto + 26 Manual Auto + 4 Manual Than Phap).
// Zero Vue/Pinia/Three/world-combat imports.

import type {
  CombatSkillDef,
  DamageComponentSpec,
  ElementOrPhysical,
  SkillDotSpec,
  SkillStageDeliverySpec,
} from '../../core/contracts/combat'
import type {
  SkillAerialStepSpec,
  SkillToggleStanceSpec,
  skillVfx3dSpecSchema,
} from '../../core/contracts/combatVfx3d'
import type { z } from 'zod'

export type SkillVfx3dSpec = z.infer<typeof skillVfx3dSpecSchema>
export type V34Vfx3dDescriptor = SkillVfx3dSpec

export interface V34EveryNthCastClimaxSpec {
  readonly everyN: number
  readonly aoeRadiusPx?: number
  readonly endRadiusPx?: number
  readonly overrideContactBurst?: boolean
  readonly overrideFinalRepeatPulse?: boolean
  readonly presetId: string
  readonly vfx3d: V34Vfx3dDescriptor
  readonly onHitPresetId?: string
  readonly onHitVfx3d?: V34Vfx3dDescriptor
  readonly worldScale?: number
  readonly audioId?: string
  readonly bonusBreakDamage?: number
}

export interface V34FinalRepeatPulseClimaxSpec {
  readonly presetId: string
  readonly aoeRadiusPx: number
  readonly worldScale?: number
  readonly audioId?: string
  readonly bonusBreakDamage?: number
  readonly vfx3d: V34Vfx3dDescriptor
}

export interface V34SelfStackBuffEffect {
  readonly buffKey: string
  readonly durationSec: number
  readonly maxStacks: number
  readonly attackSpeedPerStack?: number
  readonly moveSpeedPerStack?: number
  readonly multiHitRatePerStack?: number
  readonly externalDamagePerStack?: number
  readonly dodgeRatePerStack?: number
}

export interface V34TargetStackDetonationEffect {
  readonly stackKey: string
  readonly triggerEvery: number
  readonly maxStacksPerCast?: number
  readonly stackDecaySec?: number
  readonly aoeRadiusPx: number
  readonly bonusPowerRatio: number
  readonly bonusBreakDamage?: number
  readonly healMaxHpFraction?: number
  readonly dispelEnemyBuffCount?: number
  readonly vfxBurstKind: string
  readonly worldScale?: number
  readonly perStackWorldScale?: number
  readonly vfx3d?: SkillVfx3dSpec
  readonly perStackVfx3d?: SkillVfx3dSpec
  readonly audioId?: string
}

export interface V34CastHitCompletionEffect {
  readonly requiredHitsInCast: number
  readonly bonusPowerRatio: number
  readonly bonusBreakDamage?: number
  readonly aoeRadiusPx?: number
  readonly worldScale?: number
  readonly attackSlowFraction?: number
  readonly attackSlowDurationSec?: number
  readonly vfxBurstKind: string
  readonly vfx3d?: SkillVfx3dSpec
  readonly audioId?: string
}

export interface V34AgileChainComboEffect {
  readonly windowSec: number
  readonly distanceBonusFraction: number
  readonly mpCostMultiplier: number
}

export interface V34CaoCapEvolutionEffect {
  readonly breakDamageBonusFraction?: number
  readonly restoreFlatMpOnCrit?: number
  readonly arcAngleDeg?: number
  readonly radiusPx?: number
  readonly armorPierceBonus?: number
  readonly normalMobKnockbackPx?: number
  readonly critRateBonus?: number
  readonly projectilePierceCount?: number
  readonly onHitDotSpec?: SkillDotSpec
  readonly onHitSplashRadiusPx?: number
  readonly onHitSplashPowerRatio?: number
  readonly onHitSlowFraction?: number
  readonly onHitSlowDurationSec?: number
}

export interface V34SkillEffectSpec {
  readonly bonusCritRate?: number
  readonly bonusDamageVsHeavyOrGang?: number
  readonly bonusDamageScaledByPlayerHpRatio?: number
  readonly breakDamageBonusFraction?: number
  readonly restoreMaxMpFractionOnCast?: number
  readonly restoreMaxMpFractionOnHit?: number
  readonly externalWardOnCast?: { readonly maxHpFraction: number; readonly durationSec: number }
  readonly wardPerLandedCast?: { readonly maxHpFraction: number; readonly maxCapFraction: number; readonly durationSec: number }
  readonly onHitHealCut?: { readonly fraction: number; readonly durationSec: number }
  readonly onHitAttackSlow?: { readonly fraction: number; readonly durationSec: number }
  readonly onHitSlow?: { readonly fraction: number; readonly durationSec: number }
  readonly onHitOutgoingDamageCut?: { readonly fraction: number; readonly durationSec: number }
  readonly onHitArmorShredStack?: { readonly fractionPerStack: number; readonly maxStacks: number; readonly durationSec: number }
  readonly onHitNormalMobKnockbackPx?: number
  readonly onHitSplash?: { readonly radiusPx: number; readonly powerRatio: number }
  readonly radialDistanceFalloff?: { readonly fullDamageRadiusRatio: number; readonly minDamageRatio: number }
  readonly onHitDotSpec?: SkillDotSpec
  readonly selfStackBuffOnCast?: V34SelfStackBuffEffect
  readonly selfStackBuffOnHit?: V34SelfStackBuffEffect
  readonly targetStackDetonation?: V34TargetStackDetonationEffect
  readonly castHitCompletion?: V34CastHitCompletionEffect
  readonly agileChainCombo?: V34AgileChainComboEffect
  readonly caoCap?: V34CaoCapEvolutionEffect
}

export interface V34MartialSkillSpec {
  readonly skillId: string
  readonly audioId?: string
  readonly elementOverride?: ElementOrPhysical
  readonly combatDamageType?: CombatSkillDef['damageType']
  readonly damageComponents?: readonly DamageComponentSpec[]
  readonly engageRangePx: number
  readonly meleeContactStandoffM?: number
  readonly cooldownSecOverride?: number
  readonly maxCharges?: number
  readonly chargeRechargeSec?: number
  readonly toggleStanceSpec?: SkillToggleStanceSpec
  readonly aerialStepSpec?: SkillAerialStepSpec
  readonly stages: readonly SkillStageDeliverySpec[]
  readonly everyNthCastClimax?: V34EveryNthCastClimaxSpec
  readonly finalRepeatPulseClimax?: V34FinalRepeatPulseClimaxSpec
  readonly finalRepeatPulseAoeRadiusPx?: number
  readonly finalRepeatPulseWorldScale?: number
  readonly effects?: V34SkillEffectSpec
}

export function makeVfx3d(input: {
  readonly presetId: string
  readonly meshKind: SkillVfx3dSpec['meshKind']
  readonly customMeshId?: string
  readonly textureSlot: string
  readonly secondaryTextureSlot?: string
  readonly elementPalette: ElementOrPhysical
  readonly lightColorHex: string
  readonly accentColorHex?: string
  readonly hdrIntensity?: number
  readonly lightRadiusM?: number
  readonly hitstopMs?: number
  readonly cameraShakePx?: number
  readonly groundConform?: boolean
  readonly subUvRows?: number
  readonly subUvCols?: number
}): SkillVfx3dSpec {
  return {
    presetId: input.presetId,
    meshKind: input.meshKind,
    ...(input.customMeshId ? { customMeshId: input.customMeshId } : {}),
    textureSlot: input.textureSlot,
    ...(input.secondaryTextureSlot ? { secondaryTextureSlot: input.secondaryTextureSlot } : {}),
    elementPalette: input.elementPalette,
    hdrIntensity: input.hdrIntensity ?? 0.95,
    lightRadiusM: input.lightRadiusM ?? 3.6,
    lightColorHex: input.lightColorHex,
    ...(input.accentColorHex ? { accentColorHex: input.accentColorHex } : {}),
    hitstopMs: input.hitstopMs ?? 18,
    cameraShakePx: input.cameraShakePx ?? 2.2,
    groundConform: input.groundConform ?? false,
    ...(input.subUvRows ? { subUvRows: input.subUvRows } : {}),
    ...(input.subUvCols ? { subUvCols: input.subUvCols } : {}),
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v
  }
  return out as Partial<T>
}

export function makeStage(input: {
  readonly stageId: string
  readonly animClipOverride: string
  readonly animTimeScaleOverride?: number
  readonly targetingMode: SkillStageDeliverySpec['targetingMode']
  readonly stageCadenceSec?: number
  readonly defaultAoeRadiusPx: number
  readonly forwardGroundOffsetPx?: number
  readonly arcAngleDeg?: number
  readonly stagePowerRatio?: number
  readonly armorPierceFraction?: number
  readonly breakDamage?: number
  readonly animFrames?: number
  readonly animFps?: number
  readonly contactFrame?: number
  readonly vfxPeakFrame?: number
  readonly dashDistancePx?: number
  readonly freeDirectionalDash?: boolean
  readonly dashBackward?: boolean
  readonly dashLandingAoe?: boolean
  readonly iFrameDurationSec?: number
  readonly staggerSec?: number
  readonly knockbackPx?: number
  readonly radialKnockback?: boolean
  readonly radialKnockbackPx?: number
  readonly deflectHostileProjectilesWindowSec?: number
  readonly singleTargetBonusDamageFraction?: number
  readonly projectileSpec?: SkillStageDeliverySpec['projectileSpec']
  readonly secondaryProjectileSpec?: SkillStageDeliverySpec['secondaryProjectileSpec']
  readonly repeatHitSpec?: SkillStageDeliverySpec['repeatHitSpec']
  readonly channelSpec?: SkillStageDeliverySpec['channelSpec']
  readonly sectGaugeBarrageSpec?: SkillStageDeliverySpec['sectGaugeBarrageSpec']
  readonly skyConstellationBarrageSpec?: SkillStageDeliverySpec['skyConstellationBarrageSpec']
  readonly vortexPullSpec?: SkillStageDeliverySpec['vortexPullSpec']
  readonly continuousMobileLoop?: SkillStageDeliverySpec['continuousMobileLoop']
  readonly preserveActiveAnimClip?: boolean
  readonly dotOnHitSpec?: SkillStageDeliverySpec['dotOnHitSpec']
  readonly selfBuffSpec?: SkillStageDeliverySpec['selfBuffSpec']
  readonly contactBurstKind?: string
  readonly contactVfx3d?: SkillVfx3dSpec
  readonly onHitBurstKind?: string
  readonly onHitVfx3d?: SkillVfx3dSpec
  readonly onHitOncePerCast?: boolean
  readonly onHitSkyBeamSpec?: SkillStageDeliverySpec['onHitSkyBeamSpec']
  readonly vfx3d: SkillVfx3dSpec
  readonly worldScale?: number
  readonly audioId?: string
  readonly windupAudioId?: string
  readonly audioPitch?: number
}): SkillStageDeliverySpec {
  const animFrames = input.animFrames ?? 18
  const animFps = input.animFps ?? 24
  const contactFrame = Math.min(animFrames - 1, input.contactFrame ?? Math.max(2, Math.floor(animFrames * 0.35)))
  const optionalFields = stripUndefined({
    animTimeScaleOverride: input.animTimeScaleOverride,
    stageCadenceSec: input.stageCadenceSec,
    breakDamage: input.breakDamage,
    armorPierceFraction: input.armorPierceFraction,
    arcAngleDeg: input.arcAngleDeg,
    dashDistancePx: input.dashDistancePx,
    freeDirectionalDash: input.freeDirectionalDash ? true : undefined,
    dashBackward: input.dashBackward ? true : undefined,
    dashLandingAoe: input.dashLandingAoe ? true : undefined,
    iFrameDurationSec: input.iFrameDurationSec,
    staggerSec: input.staggerSec,
    knockbackPx: input.knockbackPx,
    radialKnockback: input.radialKnockback ? true : undefined,
    radialKnockbackPx: input.radialKnockbackPx,
    deflectHostileProjectilesWindowSec: input.deflectHostileProjectilesWindowSec,
    singleTargetBonusDamageFraction: input.singleTargetBonusDamageFraction,
    projectileSpec: input.projectileSpec,
    secondaryProjectileSpec: input.secondaryProjectileSpec,
    repeatHitSpec: input.repeatHitSpec,
    channelSpec: input.channelSpec,
    sectGaugeBarrageSpec: input.sectGaugeBarrageSpec,
    skyConstellationBarrageSpec: input.skyConstellationBarrageSpec,
    vortexPullSpec: input.vortexPullSpec,
    continuousMobileLoop: input.continuousMobileLoop,
    preserveActiveAnimClip: input.preserveActiveAnimClip ? true : undefined,
    dotOnHitSpec: input.dotOnHitSpec,
    selfBuffSpec: input.selfBuffSpec,
    contactBurstKind: input.contactBurstKind,
    contactVfx3d: input.contactVfx3d,
    onHitBurstKind: input.onHitBurstKind,
    onHitVfx3d: input.onHitVfx3d,
    onHitOncePerCast: input.onHitOncePerCast ? true : undefined,
    onHitSkyBeamSpec: input.onHitSkyBeamSpec,
    windupAudioId: input.windupAudioId,
    audioPitch: input.audioPitch,
  })
  return {
    stageId: input.stageId,
    animKey: input.targetingMode === 'dash_strike' ? 'run' : 'attack',
    animClipOverride: input.animClipOverride,
    animFrames,
    animFps,
    contactFrame,
    stagePowerRatio: input.stagePowerRatio ?? 1,
    targetingMode: input.targetingMode,
    forwardGroundOffsetPx: input.forwardGroundOffsetPx ?? (input.targetingMode === 'self_aoe' ? 0 : 24),
    defaultAoeRadiusPx: input.defaultAoeRadiusPx,
    ...optionalFields,
    vfx: {
      burstKind: input.vfx3d.presetId,
      vfxPackId: 'vfx_slash_basic',
      vfxFps: 24,
      vfxStartFrame: 0,
      vfxPeakFrame: input.vfxPeakFrame ?? (input.targetingMode === 'dash_strike' ? Math.max(4, contactFrame) : 4),
      vfxEndFrame: 12,
      anchorPlane: input.vfx3d.groundConform ? 'ground_25d' : 'body_25d',
      verticalOffsetPx: input.vfx3d.groundConform ? 0 : -14,
      worldScale: input.worldScale ?? 1.0,
      ...(input.audioId ? { audioId: input.audioId } : {}),
      vfx3d: input.vfx3d,
    },
  }
}
