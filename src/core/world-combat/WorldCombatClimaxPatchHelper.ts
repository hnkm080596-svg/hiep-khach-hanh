// Pure declarative helpers patching stage geometry, projectiles, and repeatHitSpec final pulses
// with v3.4 Cao Cap, Tier Bonus, and everyNthCastClimax overrides. Zero skillId/sectId branches.

import type { SkillStageDeliverySpec } from '../contracts/combat'
import type { V34EveryNthCastClimaxSpec, V34SkillEffectSpec } from '../../data/xinfa/v34SkillSpecTypes'
import type { resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'

export function resolveStageProjectileBonus(
  stage: SkillStageDeliverySpec,
  caoCap: V34SkillEffectSpec['caoCap'] | undefined,
  climax: V34EveryNthCastClimaxSpec | undefined,
  tierBonus: ReturnType<typeof resolveV34SkillTierBonus>,
): SkillStageDeliverySpec['projectileSpec'] {
  if (!stage.projectileSpec) return undefined
  const pierceBonus = tierBonus?.projectilePierceBonus ?? 0
  const hasClimaxEnd = climax?.endRadiusPx !== undefined
  if (caoCap?.projectilePierceCount === undefined && pierceBonus <= 0 && !hasClimaxEnd) return stage.projectileSpec
  const basePierce = caoCap?.projectilePierceCount ?? stage.projectileSpec.pierceCount
  const nextRadial = stage.projectileSpec.radialEmitterSpec && pierceBonus > 0
    ? { ...stage.projectileSpec.radialEmitterSpec, childPierceCount: stage.projectileSpec.radialEmitterSpec.childPierceCount + pierceBonus }
    : stage.projectileSpec.radialEmitterSpec
  return {
    ...stage.projectileSpec,
    pierceCount: basePierce + pierceBonus,
    ...(hasClimaxEnd ? { endRadiusPx: climax!.endRadiusPx } : {}),
    ...(nextRadial ? { radialEmitterSpec: nextRadial } : {}),
  }
}

export function resolveStageGeometryOverride(
  stage: SkillStageDeliverySpec,
  caoCap: V34SkillEffectSpec['caoCap'] | undefined,
  climax: V34EveryNthCastClimaxSpec | undefined,
  tierBonus: ReturnType<typeof resolveV34SkillTierBonus>,
): { readonly nextRadiusPx?: number; readonly nextArcAngle?: number } {
  const baseRadius = climax?.aoeRadiusPx ?? caoCap?.radiusPx ?? stage.defaultAoeRadiusPx
  const nextRadiusPx = tierBonus?.aoeRadiusBonusPx && baseRadius > 0
    ? baseRadius + tierBonus.aoeRadiusBonusPx
    : (climax?.aoeRadiusPx ?? caoCap?.radiusPx)
  const baseArc = caoCap?.arcAngleDeg ?? stage.arcAngleDeg
  const nextArcAngle = tierBonus?.arcAngleBonusDeg && baseArc !== undefined
    ? Math.min(360, baseArc + tierBonus.arcAngleBonusDeg)
    : caoCap?.arcAngleDeg
  return { nextRadiusPx, nextArcAngle }
}

function resolveStageClimaxVfx(
  stage: SkillStageDeliverySpec,
  climax: V34EveryNthCastClimaxSpec | undefined,
): SkillStageDeliverySpec['vfx'] {
  const climaxVfx3d = climax?.vfx3d
  if (!climax || !climaxVfx3d) return stage.vfx
  return {
    ...stage.vfx,
    burstKind: climax.presetId,
    worldScale: climax.worldScale ?? 1.0,
    anchorPlane: climaxVfx3d.groundConform ? ('ground_25d' as const) : stage.vfx.anchorPlane,
    verticalOffsetPx: climaxVfx3d.groundConform ? 0 : stage.vfx.verticalOffsetPx,
    ...(climax.audioId ? { audioId: climax.audioId } : {}),
    vfx3d: climaxVfx3d,
  }
}

function applyClimaxToRepeatHitSpec(
  stage: SkillStageDeliverySpec,
  climax: V34EveryNthCastClimaxSpec,
): SkillStageDeliverySpec['repeatHitSpec'] {
  const rep = stage.repeatHitSpec
  if (!rep) return undefined
  const lastIdx = Math.max(0, rep.hitCount - 1)
  const nextBursts = rep.perHitBurstKinds
    ? [...rep.perHitBurstKinds]
    : Array.from({ length: rep.hitCount }, () => rep.perHitBurstKind ?? stage.vfx.burstKind)
  nextBursts[lastIdx] = climax.presetId

  const baseVfx = rep.perHitVfx3d ?? stage.vfx.vfx3d
  const nextVfx3ds = rep.perHitVfx3ds
    ? [...rep.perHitVfx3ds]
    : baseVfx
      ? Array.from({ length: rep.hitCount }, () => baseVfx)
      : undefined
  if (nextVfx3ds) nextVfx3ds[lastIdx] = climax.vfx3d

  const bonusBreak = climax.bonusBreakDamage ?? 0
  const nextBreaks =
    bonusBreak > 0
      ? (() => {
          const arr = rep.perHitBreakDamages
            ? [...rep.perHitBreakDamages]
            : Array.from({ length: rep.hitCount }, () => rep.perHitBreakDamage)
          arr[lastIdx] = (arr[lastIdx] ?? rep.perHitBreakDamage) + bonusBreak
          return arr
        })()
      : rep.perHitBreakDamages

  return {
    ...rep,
    perHitBurstKinds: nextBursts,
    ...(nextVfx3ds ? { perHitVfx3ds: nextVfx3ds } : {}),
    ...(nextBreaks ? { perHitBreakDamages: nextBreaks } : {}),
    ...(climax.audioId ? { finalPulseAudioId: climax.audioId } : {}),
    ...(climax.worldScale !== undefined ? { finalPulseWorldScale: climax.worldScale } : {}),
    finalPulseIsClimax: true,
  }
}

export function buildClimaxStagePatch(
  stage: SkillStageDeliverySpec,
  activeClimax: V34EveryNthCastClimaxSpec | undefined,
): Partial<SkillStageDeliverySpec> {
  if (!activeClimax) return {}
  const climaxBreakBonus = activeClimax.bonusBreakDamage ?? 0
  if (activeClimax.overrideFinalRepeatPulse && stage.repeatHitSpec && activeClimax.vfx3d) {
    return {
      repeatHitSpec: applyClimaxToRepeatHitSpec(stage, activeClimax),
      ...(activeClimax.worldScale !== undefined ? { contactWorldScale: activeClimax.worldScale } : {}),
    }
  }
  const breakPatch = climaxBreakBonus > 0 ? { breakDamage: (stage.breakDamage ?? 0) + climaxBreakBonus } : {}
  if (activeClimax.overrideContactBurst && activeClimax.vfx3d) {
    return {
      ...breakPatch,
      contactBurstKind: activeClimax.presetId,
      contactVfx3d: activeClimax.vfx3d,
      ...(activeClimax.audioId ? { contactAudioId: activeClimax.audioId } : {}),
      ...(activeClimax.worldScale !== undefined ? { contactWorldScale: activeClimax.worldScale } : {}),
    }
  }
  return {
    ...breakPatch,
    ...(activeClimax.aoeRadiusPx !== undefined ? { defaultAoeRadiusPx: activeClimax.aoeRadiusPx } : {}),
    ...(activeClimax.onHitPresetId ? { onHitBurstKind: activeClimax.onHitPresetId } : {}),
    ...(activeClimax.onHitVfx3d ? { onHitVfx3d: activeClimax.onHitVfx3d } : {}),
    vfx: resolveStageClimaxVfx(stage, activeClimax),
  }
}
