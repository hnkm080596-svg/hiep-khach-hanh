// Declarative F9 Live Tuner preview mode helpers (auto / skill_only / impact_only / climax / kite),
// delayed secondary projectiles, anchored multi-angle slashes, and sect-gauge palm barrages.

import { deriveSkillStageTiming } from '@/core/combat/CombatTiming'
import type { ElementOrPhysical, SkillStageDeliverySpec } from '@/core/contracts/combat'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { resolveSecondaryProjectileImpactOrigin } from '@/core/world-combat/WorldCombatChannelHelper'
import { doesStageDeferPrimaryImpactAudio } from '@/core/world-combat/WorldCombatSkillAudioHelper'
import { resolveConstellationStarWorldPoints, resolveRandomScatterStarPoints } from '@/core/world-combat/WorldSkySwordBarrageHelper'
import type { V34MartialSkillSpec } from '@/data/xinfa/v34SkillSpecTypes'
import type { ActivePreviewProjectile } from './ws3dPreviewProjectileHelper'

export type SkillPreviewMode = 'auto' | 'skill_only' | 'impact_only' | 'climax' | 'kite'
export type PreviewVfxLayer = 'full' | 'skill_only' | 'impact_only'

export interface PreviewAudioCue {
  readonly id: string
  readonly pitch?: number
  readonly volume?: number
}

export interface PendingPreviewScheduleItem {
  delaySec: number
  readonly event?: SkillVfxEvent
  readonly spawnProjectile?: () => void
  readonly audioCue?: PreviewAudioCue
}

export function resolvePreviewTriggerInitialAudio(
  stage: SkillStageDeliverySpec,
  fallbackAudioId: string | null,
): { readonly audioId: string | null; readonly audioPitch?: number; readonly audioVolume?: number } {
  if (doesStageDeferPrimaryImpactAudio(stage)) {
    return stage.windupAudioId
      ? { audioId: stage.windupAudioId, audioVolume: 0.85, ...(stage.audioPitch !== undefined ? { audioPitch: stage.audioPitch } : {}) }
      : { audioId: null }
  }
  const rep = stage.repeatHitSpec
  const id = stage.vfx.audioId ?? rep?.perHitAudioIds?.[0] ?? rep?.perHitAudioId ?? fallbackAudioId
  if (!id) return { audioId: null }
  const pitch = id.startsWith('sfx_climax_') ? undefined : (rep?.perHitAudioPitches?.[0] ?? stage.audioPitch)
  return { audioId: id, ...(pitch !== undefined ? { audioPitch: pitch } : {}) }
}

export function withPreviewLayer(
  vfx3d: SkillVfxEvent['vfx3d'],
  layer: PreviewVfxLayer,
): SkillVfxEvent['vfx3d'] {
  if (!vfx3d || layer === 'full') return vfx3d
  return { ...vfx3d, previewLayer: layer }
}

export function buildPreviewEvent(opts: {
  readonly seq: number
  readonly idPrefix?: string
  readonly kind: SkillVfxEvent['kind']
  readonly burstKind: string
  readonly x: number
  readonly y: number
  readonly fromX: number
  readonly fromY: number
  readonly rotationRad: number
  readonly radiusPx: number
  readonly worldScale: number
  readonly element: ElementOrPhysical
  readonly ttlMs: number
  readonly delayMs?: number
  readonly contactDelayMs?: number
  readonly attackSpeedScale?: number
  readonly anchorPlane?: SkillVfxEvent['anchorPlane']
  readonly verticalOffsetPx?: number
  readonly amount?: number
  readonly vfx3d?: SkillVfxEvent['vfx3d']
  readonly previewLayer?: PreviewVfxLayer
}): SkillVfxEvent {
  const vfx3d = withPreviewLayer(opts.vfx3d, opts.previewLayer ?? 'full')
  return {
    id: `${opts.idPrefix ?? 'preview_vfx'}_${opts.seq}`,
    seq: opts.seq,
    kind: opts.kind,
    burstKind: opts.burstKind,
    vfxPackId: null,
    x: opts.x,
    y: opts.y,
    fromX: opts.fromX,
    fromY: opts.fromY,
    rotationRad: opts.rotationRad,
    radiusPx: opts.radiusPx,
    worldScale: opts.worldScale,
    anchorPlane: opts.anchorPlane ?? 'body_25d',
    verticalOffsetPx: opts.verticalOffsetPx ?? -14,
    element: opts.element,
    delayMs: opts.delayMs ?? 0,
    ttlMs: opts.ttlMs,
    ...(opts.contactDelayMs !== undefined ? { contactDelayMs: opts.contactDelayMs } : {}),
    ...(opts.attackSpeedScale !== undefined ? { attackSpeedScale: opts.attackSpeedScale } : {}),
    ...(opts.amount !== undefined ? { amount: opts.amount } : {}),
    ...(vfx3d ? { vfx3d } : {}),
  }
}

export function buildImpactOnlyPreviewEvents(input: {
  readonly stage: SkillStageDeliverySpec
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly targetX: number
  readonly targetY: number
  readonly aimAngleRad: number
  readonly nextSeq: () => number
}): SkillVfxEvent[] {
  const { stage, element, startX, startY, targetX, targetY, aimAngleRad, nextSeq } = input
  const events: SkillVfxEvent[] = []
  const pushImpact = (
    burstKind: string,
    vfx3d: SkillVfxEvent['vfx3d'],
    radiusPx: number,
    worldScale: number,
  ): void => {
    const grounded = Boolean(vfx3d?.groundConform)
    events.push(buildPreviewEvent({
      seq: nextSeq(), idPrefix: 'preview_impact', kind: 'skill_burst', burstKind,
      x: targetX, y: targetY, fromX: startX, fromY: startY, rotationRad: aimAngleRad,
      radiusPx: Math.max(24, radiusPx), worldScale, element, ttlMs: 520,
      anchorPlane: grounded ? 'ground_25d' : 'body_25d', verticalOffsetPx: grounded ? 0 : -14,
      vfx3d, previewLayer: 'impact_only',
    }))
  }

  if (stage.onHitBurstKind) {
    pushImpact(stage.onHitBurstKind, stage.onHitVfx3d, stage.defaultAoeRadiusPx, stage.vfx.worldScale)
  }
  if (stage.contactBurstKind) {
    pushImpact(stage.contactBurstKind, stage.contactVfx3d, stage.defaultAoeRadiusPx, stage.vfx.worldScale)
  }
  if (stage.onHitSkyBeamSpec) {
    const beamSpec = stage.onHitSkyBeamSpec
    pushImpact(beamSpec.impactBurstKind, beamSpec.impactVfx3d, beamSpec.aoeRadiusPx, 1.0)
  }
  if (stage.skyConstellationBarrageSpec) {
    const sSpec = stage.skyConstellationBarrageSpec
    pushImpact(sSpec.swordImpactBurstKind, sSpec.swordImpactVfx3d, sSpec.swordAoeRadiusPx, 1.0)
  }
  if (stage.secondaryProjectileSpec?.onHitBurstKind) {
    pushImpact(
      stage.secondaryProjectileSpec.onHitBurstKind,
      stage.secondaryProjectileSpec.onHitVfx3d,
      stage.secondaryProjectileSpec.projectileSpec.radiusPx * 2,
      1.0,
    )
  }
  if (stage.sectGaugeBarrageSpec) {
    const bSpec = stage.sectGaugeBarrageSpec
    pushImpact(bSpec.finalPalmBurstKind, bSpec.finalPalmVfx3d, 96, 1.24)
  } else if (stage.repeatHitSpec?.perHitBurstKind && events.length === 0) {
    pushImpact(stage.repeatHitSpec.perHitBurstKind, stage.repeatHitSpec.perHitVfx3d ?? stage.vfx.vfx3d, stage.defaultAoeRadiusPx, stage.vfx.worldScale)
  }
  if (events.length === 0) {
    pushImpact(stage.vfx.burstKind, stage.vfx.vfx3d, stage.defaultAoeRadiusPx, stage.vfx.worldScale)
  }
  return events
}

const BARRAGE_PREVIEW_OFFSETS: readonly { readonly dx: number; readonly dy: number }[] = [
  { dx: -34, dy: -16 },
  { dx: 28, dy: 20 },
  { dx: -18, dy: 28 },
  { dx: 36, dy: -18 },
  { dx: -40, dy: 6 },
  { dx: 14, dy: -30 },
  { dx: 0, dy: 0 },
]

function resolvePreviewPalmDropAudio(stage: SkillStageDeliverySpec, isFinal: boolean, vfxScale: number): PreviewAudioCue | undefined {
  const bSpec = stage.sectGaugeBarrageSpec!
  if (isFinal && bSpec.finalPalmAudioId) return { id: bSpec.finalPalmAudioId }
  const id = bSpec.palmAudioId ?? stage.vfx.audioId
  if (!id) return undefined
  return { id, pitch: vfxScale >= 1.15 ? 0.93 : vfxScale <= 0.85 ? 1.06 : 1.0, volume: 0.9 }
}

export function buildSectGaugeBarragePreviewSchedule(input: {
  readonly stage: SkillStageDeliverySpec; readonly element: ElementOrPhysical
  readonly startX: number; readonly startY: number; readonly targetX: number; readonly targetY: number
  readonly aimAngleRad: number; readonly palmCount: number; readonly previewLayer: PreviewVfxLayer; readonly nextSeq: () => number
}): { readonly pending: PendingPreviewScheduleItem[]; readonly totalSec: number } {
  const bSpec = input.stage.sectGaugeBarrageSpec
  if (!bSpec) return { pending: [], totalSec: 0 }
  const count = Math.max(1, Math.min(bSpec.maxCount, input.palmCount))
  const span = Math.max(0.1, bSpec.totalDurationSec - bSpec.firstDropDelaySec)
  const tierOrder = ['small', 'medium', 'large', 'medium', 'small', 'medium', 'large'] as const
  const pending: PendingPreviewScheduleItem[] = []
  for (let i = 0; i < count; i += 1) {
    const isFinal = i === count - 1
    const wantId = isFinal ? 'large' : tierOrder[i % tierOrder.length]!
    const tier = bSpec.sizeTiers.find((t) => t.id === wantId) ?? bSpec.sizeTiers[bSpec.sizeTiers.length - 1]!
    const off = isFinal ? { dx: 0, dy: 0 } : BARRAGE_PREVIEW_OFFSETS[i % BARRAGE_PREVIEW_OFFSETS.length]!
    const delaySec = bSpec.firstDropDelaySec + (count > 1 ? (i / (count - 1)) * span : 0)
    const vfx3d = isFinal ? bSpec.finalPalmVfx3d : bSpec.palmVfx3d
    const audioCue = resolvePreviewPalmDropAudio(input.stage, isFinal, tier.vfxScale)
    pending.push({
      delaySec,
      ...(audioCue ? { audioCue } : {}),
      event: buildPreviewEvent({
        seq: input.nextSeq(), idPrefix: isFinal ? 'vfx_barrage_final' : 'vfx_barrage', kind: 'skill_burst',
        burstKind: isFinal ? bSpec.finalPalmBurstKind : bSpec.palmBurstKind,
        x: input.targetX + off.dx, y: input.targetY + off.dy, fromX: input.startX, fromY: input.startY,
        rotationRad: input.aimAngleRad, radiusPx: tier.aoeRadiusPx, worldScale: tier.vfxScale,
        element: input.element, ttlMs: isFinal ? 680 : 540,
        anchorPlane: vfx3d.groundConform ? 'ground_25d' : 'body_25d', verticalOffsetPx: 0, vfx3d, previewLayer: input.previewLayer,
      }),
    })
  }
  return { pending, totalSec: bSpec.totalDurationSec + 0.58 }
}

function resolvePreviewSkySwordAudio(stage: SkillStageDeliverySpec, index: number, isMaxClimax: boolean): PreviewAudioCue | undefined {
  const sSpec = stage.skyConstellationBarrageSpec!
  if (isMaxClimax && sSpec.maxSwordBonus?.audioId) return { id: sSpec.maxSwordBonus.audioId }
  const id = sSpec.swordAudioId ?? stage.vfx.audioId
  return id ? { id, pitch: Number((0.93 + Math.min(6, index) * 0.035).toFixed(3)), volume: 0.88 } : undefined
}

export function buildSkyConstellationPreviewSchedule(input: {
  readonly stage: SkillStageDeliverySpec; readonly element: ElementOrPhysical
  readonly targetX: number; readonly targetY: number; readonly aimAngleRad: number
  readonly swordCount: number; readonly includeFullBonus: boolean; readonly previewLayer: PreviewVfxLayer; readonly nextSeq: () => number
}): { readonly pending: PendingPreviewScheduleItem[]; readonly totalSec: number } {
  const sSpec = input.stage.skyConstellationBarrageSpec
  if (!sSpec) return { pending: [], totalSec: 0 }
  const count = Math.max(sSpec.minSwords, Math.min(sSpec.maxSwords, input.swordCount))
  const starPts = sSpec.randomScatterRadiusM !== undefined
    ? resolveRandomScatterStarPoints({ x: input.targetX, y: input.targetY }, count, sSpec.randomScatterRadiusM)
    : resolveConstellationStarWorldPoints({ x: input.targetX, y: input.targetY }, sSpec.starOffsetsM ?? [[0, 0]], count)
  const flightSec = sSpec.swordGatherSec + sSpec.swordPlungeSec
  const flightMs = Math.round(flightSec * 1000)
  const pending: PendingPreviewScheduleItem[] = []
  const maxBonus = sSpec.maxSwordBonus
  const applyMaxBonus = Boolean(input.includeFullBonus && maxBonus && count >= maxBonus.requiredSwords)
  let lastImpactSec = flightSec
  for (let i = 0; i < starPts.length; i += 1) {
    const pt = starPts[i]!
    const spawnSec = i * sSpec.staggerIntervalSec
    const impactSec = spawnSec + flightSec
    lastImpactSec = impactSec
    const isLastMax = applyMaxBonus && i === starPts.length - 1
    const beamWorldScale = isLastMax && maxBonus ? maxBonus.impactWorldScale : 1.0
    pending.push({
      delaySec: spawnSec,
      event: buildPreviewEvent({
        seq: input.nextSeq(), idPrefix: 'vfx_skysword_drop', kind: 'skill_burst', burstKind: sSpec.swordBurstKind,
        x: pt.x, y: pt.y, fromX: input.targetX, fromY: input.targetY, rotationRad: input.aimAngleRad,
        radiusPx: sSpec.swordAoeRadiusPx, worldScale: beamWorldScale, element: input.element,
        ttlMs: Math.round((flightSec + 0.32) * 1000), contactDelayMs: flightMs, attackSpeedScale: 1.0,
        anchorPlane: 'ground_25d', verticalOffsetPx: 0, amount: i, vfx3d: sSpec.swordVfx3d, previewLayer: input.previewLayer,
      }),
    })
    if (input.previewLayer !== 'skill_only') {
      const audioCue = resolvePreviewSkySwordAudio(input.stage, i, isLastMax)
      pending.push({
        delaySec: impactSec,
        ...(audioCue ? { audioCue } : {}),
        event: buildPreviewEvent({
          seq: input.nextSeq(), idPrefix: 'vfx_skysword_hit', kind: 'skill_burst', burstKind: sSpec.swordImpactBurstKind,
          x: pt.x, y: pt.y, fromX: input.targetX, fromY: input.targetY, rotationRad: input.aimAngleRad,
          radiusPx: sSpec.swordAoeRadiusPx, worldScale: beamWorldScale, element: input.element, ttlMs: 420,
          anchorPlane: 'ground_25d', verticalOffsetPx: 0, amount: i, vfx3d: sSpec.swordImpactVfx3d, previewLayer: input.previewLayer,
        }),
      })
    }
  }
  const bonus = !maxBonus ? sSpec.fullConstellationBonus : undefined
  if (input.includeFullBonus && bonus && count >= bonus.requiredSwords) {
    const bonusDelay = lastImpactSec + bonus.delayAfterLastImpactSec
    pending.push({
      delaySec: bonusDelay,
      event: buildPreviewEvent({
        seq: input.nextSeq(), idPrefix: 'vfx_skybonus', kind: 'skill_burst', burstKind: bonus.burstKind,
        x: input.targetX, y: input.targetY, fromX: input.targetX, fromY: input.targetY, rotationRad: input.aimAngleRad,
        radiusPx: bonus.aoeRadiusPx, worldScale: 1.25, element: input.element, ttlMs: 720,
        anchorPlane: 'ground_25d', verticalOffsetPx: 0, amount: count, vfx3d: bonus.vfx3d, previewLayer: input.previewLayer,
      }),
    })
    return { pending, totalSec: bonusDelay + 0.65 }
  }
  return { pending, totalSec: lastImpactSec + 0.55 }
}

export function enqueueProjectileSkyBeamArrivalPreview(input: {
  readonly proj: ActivePreviewProjectile
  readonly nextSeq: () => number
  readonly pushStepEvent: (ev: SkillVfxEvent) => void
  readonly pushPendingItem: (item: PendingPreviewScheduleItem) => void
}): boolean {
  const { proj } = input
  const spec = proj.onHitSkyBeamSpec
  if (!spec) return false
  if (proj.skyBeamEmitted) return true
  proj.skyBeamEmitted = true
  const flightSec = spec.gatherSec + spec.plungeSec
  const flightMs = Math.round(flightSec * 1000)
  input.pushStepEvent(buildPreviewEvent({
    seq: input.nextSeq(),
    idPrefix: 'vfx_skysword_drop',
    kind: 'skill_burst',
    burstKind: spec.beamBurstKind,
    x: proj.x,
    y: proj.y,
    fromX: proj.x,
    fromY: proj.y,
    rotationRad: proj.rotationRad,
    radiusPx: spec.aoeRadiusPx,
    worldScale: 1.0,
    element: proj.element,
    ttlMs: Math.round((flightSec + 0.32) * 1000),
    contactDelayMs: flightMs,
    attackSpeedScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    amount: 0,
    vfx3d: spec.beamVfx3d,
  }))
  input.pushPendingItem({
    delaySec: flightSec,
    ...(spec.audioId ? { audioCue: { id: spec.audioId, pitch: 0.98, volume: 0.88 } } : {}),
    event: buildPreviewEvent({
      seq: input.nextSeq(),
      idPrefix: 'vfx_skysword_hit',
      kind: 'skill_burst',
      burstKind: spec.impactBurstKind,
      x: proj.x,
      y: proj.y,
      fromX: proj.x,
      fromY: proj.y,
      rotationRad: proj.rotationRad,
      radiusPx: spec.aoeRadiusPx,
      worldScale: 1.0,
      element: proj.element,
      ttlMs: 420,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      amount: 0,
      vfx3d: spec.impactVfx3d,
    }),
  })
  return true
}

function buildFinalRepeatPulseClimaxPreview(input: {
  readonly cl: NonNullable<V34MartialSkillSpec['everyNthCastClimax']>
  readonly stage: SkillStageDeliverySpec
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly pt: { readonly x: number; readonly y: number }
  readonly aimAngleRad: number
  readonly timing: ReturnType<typeof deriveSkillStageTiming>
  readonly nextSeq: () => number
}): {
  readonly handled: true
  readonly immediate: readonly SkillVfxEvent[]
  readonly pending: readonly PendingPreviewScheduleItem[]
  readonly totalSec: number
  readonly audioId: string | null
} {
  const { cl, stage, element, startX, startY, pt, aimAngleRad, timing, nextSeq } = input
  const rep = stage.repeatHitSpec!
  const contactSec = timing.contactDelayMs * 0.001
  const rad = cl.aoeRadiusPx ?? stage.defaultAoeRadiusPx
  const scale = cl.worldScale ?? 1.0
  const imm = buildPreviewEvent({
    seq: nextSeq(), kind: 'skill_burst', burstKind: stage.vfx.burstKind, x: pt.x, y: pt.y,
    fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: rad,
    worldScale: stage.vfx.worldScale, element, ttlMs: Math.max(320, timing.animDurationMs),
    delayMs: timing.vfxDelayMs, contactDelayMs: timing.contactDelayMs, attackSpeedScale: 1.0,
    anchorPlane: stage.vfx.anchorPlane, verticalOffsetPx: stage.vfx.verticalOffsetPx, vfx3d: stage.vfx.vfx3d,
  })
  const pending: PendingPreviewScheduleItem[] = []
  if (stage.contactBurstKind) {
    pending.push({
      delaySec: contactSec,
      event: buildPreviewEvent({
        seq: nextSeq(), idPrefix: 'vfx_contact', kind: 'skill_burst', burstKind: stage.contactBurstKind,
        x: pt.x, y: pt.y, fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: rad,
        worldScale: scale, element, ttlMs: 560, anchorPlane: 'ground_25d', verticalOffsetPx: 0, vfx3d: stage.contactVfx3d,
      }),
    })
  }
  const firstDelay = rep.firstPulseDelaySec ?? rep.intervalSec
  let lastDelay = contactSec
  for (let idx = 1; idx < rep.hitCount; idx += 1) {
    const isFinal = idx === rep.hitCount - 1
    const dSec = contactSec + firstDelay + (idx - 1) * rep.intervalSec
    lastDelay = dSec
    const pAudio = isFinal ? cl.audioId : (rep.perHitAudioIds?.[idx] ?? rep.perHitAudioId ?? stage.vfx.audioId)
    const pPitch = isFinal ? undefined : rep.perHitAudioPitches?.[idx]
    pending.push({
      delaySec: dSec,
      ...(pAudio ? { audioCue: { id: pAudio, ...(pPitch !== undefined ? { pitch: pPitch } : {}) } } : {}),
      event: buildPreviewEvent({
        seq: nextSeq(), idPrefix: isFinal ? 'vfx_v34_fpc' : 'preview_pulse', kind: 'skill_burst',
        burstKind: isFinal ? cl.presetId : (rep.perHitBurstKinds?.[idx] ?? rep.perHitBurstKind ?? stage.vfx.burstKind),
        x: pt.x, y: pt.y, fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: rad,
        worldScale: scale, element, ttlMs: isFinal ? 640 : 520, anchorPlane: 'ground_25d', verticalOffsetPx: 0,
        vfx3d: isFinal ? cl.vfx3d : (rep.perHitVfx3ds?.[idx] ?? rep.perHitVfx3d),
      }),
    })
  }
  const hit1Audio = rep.perHitAudioIds?.[0] ?? rep.perHitAudioId ?? stage.vfx.audioId ?? cl.audioId ?? null
  return { handled: true, immediate: [imm], pending, totalSec: Math.max(1.2, lastDelay + 0.68), audioId: hit1Audio }
}

export function buildClimaxOverridePreviewItems(input: {
  readonly spec: V34MartialSkillSpec
  readonly stage: SkillStageDeliverySpec
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly pt: { readonly x: number; readonly y: number }
  readonly aimAngleRad: number
  readonly nextSeq: () => number
  readonly spawnProjectiles: (
    projSpec: NonNullable<SkillStageDeliverySpec['projectileSpec']>,
    vfx3d: SkillVfxEvent['vfx3d'],
    burstKind: string,
    onHitBurstKind?: string,
    onHitVfx3d?: SkillVfxEvent['vfx3d'],
  ) => void
}): {
  readonly handled: boolean
  readonly immediate: readonly SkillVfxEvent[]
  readonly pending: readonly PendingPreviewScheduleItem[]
  readonly totalSec: number
  readonly audioId: string | null
} {
  const { spec, stage, element, startX, startY, pt, aimAngleRad, nextSeq } = input
  const cl = spec.everyNthCastClimax
  if (!cl) return { handled: false, immediate: [], pending: [], totalSec: 0, audioId: null }
  const timing = deriveSkillStageTiming(stage, 1.0)
  const contactSec = timing.contactDelayMs * 0.001

  if ((cl.endRadiusPx !== undefined || stage.targetingMode === 'projectile') && stage.projectileSpec) {
    const climaxProjSpec = cl.endRadiusPx !== undefined ? { ...stage.projectileSpec, endRadiusPx: cl.endRadiusPx } : stage.projectileSpec
    const hitBk = cl.onHitPresetId ?? stage.onHitBurstKind
    const hitV3 = cl.onHitVfx3d ?? stage.onHitVfx3d
    const imm = buildPreviewEvent({
      seq: nextSeq(), kind: 'skill_burst', burstKind: cl.presetId, x: pt.x, y: pt.y,
      fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: cl.aoeRadiusPx ?? cl.endRadiusPx ?? stage.defaultAoeRadiusPx,
      worldScale: cl.worldScale ?? 1.0, element, ttlMs: Math.max(480, timing.animDurationMs),
      delayMs: timing.vfxDelayMs, contactDelayMs: timing.contactDelayMs, attackSpeedScale: 1.0,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, vfx3d: cl.vfx3d,
    })
    return {
      handled: true,
      immediate: [imm],
      pending: [{ delaySec: contactSec, spawnProjectile: () => input.spawnProjectiles(climaxProjSpec, cl.vfx3d, cl.presetId, hitBk, hitV3) }],
      totalSec: Math.max(1.05, contactSec + 0.72),
      audioId: cl.audioId ?? null,
    }
  }
  if (cl.overrideFinalRepeatPulse && stage.repeatHitSpec) {
    return buildFinalRepeatPulseClimaxPreview({ cl, stage, element, startX, startY, pt, aimAngleRad, timing, nextSeq })
  }
  if (cl.overrideContactBurst) {
    const imm = buildPreviewEvent({
      seq: nextSeq(), kind: 'skill_burst', burstKind: stage.vfx.burstKind, x: pt.x, y: pt.y,
      fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: Math.max(24, stage.defaultAoeRadiusPx),
      worldScale: stage.vfx.worldScale, element, ttlMs: Math.max(320, timing.animDurationMs),
      delayMs: timing.vfxDelayMs, contactDelayMs: timing.contactDelayMs, attackSpeedScale: 1.0,
      anchorPlane: stage.vfx.anchorPlane, verticalOffsetPx: stage.vfx.verticalOffsetPx, vfx3d: stage.vfx.vfx3d,
    })
    const contactEvt = buildPreviewEvent({
      seq: nextSeq(), idPrefix: 'vfx_contact', kind: 'skill_burst', burstKind: cl.presetId, x: pt.x, y: pt.y,
      fromX: startX, fromY: startY, rotationRad: aimAngleRad, radiusPx: cl.aoeRadiusPx ?? stage.defaultAoeRadiusPx,
      worldScale: cl.worldScale ?? 1.0, element, ttlMs: 640, anchorPlane: 'ground_25d', verticalOffsetPx: 0, vfx3d: cl.vfx3d,
    })
    return {
      handled: true,
      immediate: [imm],
      pending: [{ delaySec: contactSec, event: contactEvt }],
      totalSec: Math.max(1.05, contactSec + 0.68),
      audioId: cl.audioId ?? null,
    }
  }
  return { handled: false, immediate: [], pending: [], totalSec: 0, audioId: null }
}

interface RepeatAndSecondaryInput {
  readonly skillId: string
  readonly spec: V34MartialSkillSpec
  readonly stage: SkillStageDeliverySpec
  readonly fallbackAudioId?: string | null
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly targetDistPx: number
  readonly baseAimRad: number
  readonly previewLayer: PreviewVfxLayer
  readonly nextSeq: () => number
  readonly spawnProjectilesAtAngle: (
    angleRad: number,
    projSpec: NonNullable<SkillStageDeliverySpec['projectileSpec']>,
    vfx3d: SkillVfxEvent['vfx3d'],
    burstKind: string,
    onHitBurstKind?: string,
    onHitVfx3d?: SkillVfxEvent['vfx3d'],
    originOverride?: { readonly x: number; readonly y: number },
    skipSpawnOffset?: boolean,
  ) => void
}

function appendMeleeOnHitPreview(
  input: RepeatAndSecondaryInput,
  pending: PendingPreviewScheduleItem[],
): number {
  const { stage, element, startX, startY, targetDistPx, baseAimRad, previewLayer, nextSeq } = input
  const contactSec = deriveSkillStageTiming(stage, 1.0).contactDelayMs * 0.001
  const tx = startX + Math.cos(baseAimRad) * targetDistPx
  const ty = startY + Math.sin(baseAimRad) * targetDistPx
  let maxDur = 0
  if (stage.contactBurstKind && (previewLayer !== 'skill_only' || Boolean(stage.vortexPullSpec || stage.repeatHitSpec))) {
    const cGrounded = Boolean(stage.contactVfx3d?.groundConform)
    pending.push({
      delaySec: contactSec,
      event: buildPreviewEvent({
        seq: nextSeq(), idPrefix: 'vfx_contact', kind: 'skill_burst', burstKind: stage.contactBurstKind,
        x: tx, y: ty, fromX: startX, fromY: startY, rotationRad: baseAimRad,
        radiusPx: stage.defaultAoeRadiusPx, worldScale: stage.vfx.worldScale, element, ttlMs: 560,
        anchorPlane: cGrounded ? 'ground_25d' : 'body_25d', verticalOffsetPx: cGrounded ? 0 : -14,
        vfx3d: stage.contactVfx3d, previewLayer,
      }),
    })
    maxDur = Math.max(maxDur, contactSec + 0.58)
  }
  if (previewLayer === 'skill_only' || !stage.onHitBurstKind || stage.projectileSpec || stage.repeatHitSpec?.suppressInitialStageHit) {
    return maxDur
  }
  const grounded = Boolean(stage.onHitVfx3d?.groundConform)
  pending.push({
    delaySec: contactSec,
    event: buildPreviewEvent({
      seq: nextSeq(), idPrefix: 'vfx_onhit', kind: 'skill_burst', burstKind: stage.onHitBurstKind,
      x: tx, y: ty, fromX: startX, fromY: startY, rotationRad: baseAimRad,
      radiusPx: stage.defaultAoeRadiusPx, worldScale: stage.vfx.worldScale, element, ttlMs: 480,
      anchorPlane: grounded ? 'ground_25d' : 'body_25d', verticalOffsetPx: grounded ? 0 : -14,
      vfx3d: stage.onHitVfx3d, previewLayer,
    }),
  })
  return Math.max(maxDur, contactSec + 0.5)
}

function makeSingleRepeatPreviewItem(
  input: RepeatAndSecondaryInput,
  delaySec: number,
  pulseAngle: number,
  pulseNumber: number,
  hitArrayIdx: number,
): PendingPreviewScheduleItem {
  const { stage, element, startX, startY, targetDistPx, previewLayer, nextSeq } = input
  const rep = stage.repeatHitSpec!
  const vfxSpec = rep.perHitVfx3ds?.[hitArrayIdx] ?? rep.perHitVfx3d ?? stage.vfx.vfx3d
  const burstKind = rep.perHitBurstKinds?.[hitArrayIdx] ?? rep.perHitBurstKind ?? stage.vfx.burstKind
  const totalHits = Math.max(1, rep.hitCount)
  const defaultPitch = totalHits > 1 ? Number((0.96 + (Math.min(hitArrayIdx, totalHits - 1) / Math.max(1, totalHits - 1)) * 0.1).toFixed(3)) : undefined
  const pPitch = rep.perHitAudioPitches?.[hitArrayIdx] ?? stage.audioPitch ?? defaultPitch
  const pAudioId = rep.perHitAudioIds?.[hitArrayIdx] ?? rep.perHitAudioId ?? stage.vfx.audioId ?? input.fallbackAudioId ?? undefined
  const audioCue = pAudioId ? { id: pAudioId, ...(pPitch !== undefined ? { pitch: pPitch } : {}) } : undefined
  if (stage.targetingMode === 'projectile' && stage.projectileSpec) {
    const allowHit = previewLayer !== 'skill_only'
    const projSpec = stage.projectileSpec
    return {
      delaySec,
      ...(audioCue ? { audioCue } : {}),
      spawnProjectile: () => input.spawnProjectilesAtAngle(
        pulseAngle, projSpec, withPreviewLayer(vfxSpec, previewLayer), burstKind,
        allowHit ? stage.onHitBurstKind : undefined, allowHit ? stage.onHitVfx3d : undefined,
      ),
    }
  }
  const groundConform = Boolean(vfxSpec?.groundConform)
  return {
    delaySec,
    ...(audioCue ? { audioCue } : {}),
    event: buildPreviewEvent({
      seq: nextSeq(), idPrefix: 'preview_pulse', kind: 'skill_burst', burstKind,
      x: startX + Math.cos(pulseAngle) * targetDistPx, y: startY + Math.sin(pulseAngle) * targetDistPx,
      fromX: startX, fromY: startY, rotationRad: pulseAngle,
      radiusPx: stage.defaultAoeRadiusPx, worldScale: stage.vfx.worldScale, element, ttlMs: 520,
      anchorPlane: groundConform ? 'ground_25d' : stage.vfx.anchorPlane,
      verticalOffsetPx: groundConform ? 0 : stage.vfx.verticalOffsetPx,
      amount: pulseNumber, vfx3d: vfxSpec, previewLayer,
    }),
  }
}

function appendRepeatHitPreviewItems(
  input: RepeatAndSecondaryInput,
  pending: PendingPreviewScheduleItem[],
): number {
  const rep = input.stage.repeatHitSpec
  if (!rep || (rep.hitCount <= 1 && !rep.suppressInitialStageHit)) return 0
  const startIdx = rep.suppressInitialStageHit ? 0 : 1
  const firstDelay = rep.firstPulseDelaySec ?? rep.intervalSec
  const contactOffsetSec = rep.suppressInitialStageHit ? 0 : deriveSkillStageTiming(input.stage, 1.0).contactDelayMs * 0.001
  let maxDur = 0
  for (let idx = startIdx; idx < rep.hitCount; idx += 1) {
    const k = idx - startIdx
    const delaySec = rep.suppressInitialStageHit
      ? firstDelay + k * rep.intervalSec
      : contactOffsetSec + firstDelay + k * rep.intervalSec
    const pulseAngle = input.baseAimRad + ((rep.perPulseAngleOffsetsDeg?.[k] ?? 0) * Math.PI) / 180
    pending.push(makeSingleRepeatPreviewItem(input, delaySec, pulseAngle, k + 1, idx))
    maxDur = Math.max(maxDur, delaySec + 0.55)
  }
  return maxDur
}

function appendSecondaryProjectilePreviewItems(
  input: RepeatAndSecondaryInput,
  pending: PendingPreviewScheduleItem[],
): number {
  const { stage, baseAimRad, previewLayer } = input
  const sec = stage.secondaryProjectileSpec
  if (!sec) return 0
  const allowHitBurst = previewLayer !== 'skill_only'
  const secVfx = withPreviewLayer(sec.vfx3d, previewLayer)
  const secBurst = sec.burstKind ?? stage.vfx.burstKind
  const secHitBurst = allowHitBurst ? sec.onHitBurstKind : undefined
  const secHitVfx = allowHitBurst ? sec.onHitVfx3d : undefined
  const rep = stage.repeatHitSpec
  const resolveOrigin = (angleRad: number): { readonly origin?: { readonly x: number; readonly y: number }; readonly skipOff: boolean } =>
    sec.launchFromImpactPoint
      ? { origin: resolveSecondaryProjectileImpactOrigin({ x: input.startX, y: input.startY }, angleRad, stage), skipOff: true }
      : { origin: undefined, skipOff: false }
  if (sec.launchPerRepeatPulse && rep) {
    const count = rep.suppressInitialStageHit ? rep.hitCount : rep.hitCount - 1
    const firstDelay = rep.firstPulseDelaySec ?? rep.intervalSec
    let maxDur = 0
    for (let k = 0; k < count; k += 1) {
      const waveAngle = baseAimRad + ((rep.perPulseAngleOffsetsDeg?.[k] ?? 0) * Math.PI) / 180
      const delaySec = firstDelay + k * rep.intervalSec + sec.delaySec
      const { origin, skipOff } = resolveOrigin(waveAngle)
      pending.push({ delaySec, spawnProjectile: () => input.spawnProjectilesAtAngle(waveAngle, sec.projectileSpec, secVfx, secBurst, secHitBurst, secHitVfx, origin, skipOff) })
      maxDur = Math.max(maxDur, delaySec + 0.65)
    }
    return maxDur
  }
  const { origin, skipOff } = resolveOrigin(baseAimRad)
  if (sec.delaySec > 0) {
    pending.push({ delaySec: sec.delaySec, spawnProjectile: () => input.spawnProjectilesAtAngle(baseAimRad, sec.projectileSpec, secVfx, secBurst, secHitBurst, secHitVfx, origin, skipOff) })
    return sec.delaySec + 0.65
  }
  input.spawnProjectilesAtAngle(baseAimRad, sec.projectileSpec, secVfx, secBurst, secHitBurst, secHitVfx, origin, skipOff)
  return 0
}

export function buildRepeatAndSecondaryPreviewItems(
  input: RepeatAndSecondaryInput,
): { readonly pending: PendingPreviewScheduleItem[]; readonly minDurationSec: number } {
  const pending: PendingPreviewScheduleItem[] = []
  const d1 = appendMeleeOnHitPreview(input, pending)
  const d2 = appendRepeatHitPreviewItems(input, pending)
  const d3 = appendSecondaryProjectilePreviewItems(input, pending)
  const tickAudio = input.stage.channelSpec?.tickAudioId
  if (tickAudio) {
    const iv = Math.max(0.16, input.stage.channelSpec!.tickIntervalSec)
    const dur = input.stage.channelSpec!.continuousUntilStopped ? 2.1 : input.stage.channelSpec!.durationSec
    for (let t = iv, k = 1; t < dur - 0.05; t += iv, k += 1) {
      pending.push({ delaySec: t, audioCue: { id: tickAudio, pitch: Number((0.97 + (k % 3) * 0.03).toFixed(3)), volume: 0.82 } })
    }
  }
  return { pending, minDurationSec: Math.max(d1, d2, d3) }
}
