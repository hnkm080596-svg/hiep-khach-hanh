// Presentation-only 33-skill VFX sandbox driver invoked from the F9 Live Tuner.
// Emits synthetic SkillVfxEvent bursts, repeat-hit pulses, flying preview projectiles,
// and temporary weapon/animation overrides without mutating gameplay save slices.

import { deriveSkillStageTiming } from '@/core/combat/CombatTiming'
import type { ElementOrPhysical, SkillStageDeliverySpec } from '@/core/contracts/combat'
import type { SkillVfxEvent, WorldActorVisualState, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { V34MartialSkillSpec } from '@/data/xinfa/v34SkillSpecTypes'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import {
  spawnPreviewProjectilesIntoList,
  stepPreviewProjectilesList,
  type ActivePreviewProjectile,
} from './ws3dPreviewProjectileHelper'
import {
  buildClimaxOverridePreviewItems,
  buildImpactOnlyPreviewEvents,
  buildPreviewEvent,
  buildRepeatAndSecondaryPreviewItems,
  buildSectGaugeBarragePreviewSchedule,
  buildSkyConstellationPreviewSchedule,
  enqueueProjectileSkyBeamArrivalPreview,
  resolvePreviewTriggerInitialAudio,
  withPreviewLayer,
  type PendingPreviewScheduleItem,
  type PreviewAudioCue,
  type PreviewVfxLayer,
  type SkillPreviewMode,
} from './ws3dPreviewModeHelper'
import {
  buildToggleStancePreviewEvents,
  createPreviewAerialState,
  launchPreviewAerialState,
  resetPreviewAerialState,
  resolvePreviewHeroMotionFrame,
  stepPreviewAerialState,
} from './ws3dSkillPreviewThanPhapHelper'

export interface SkillPreviewStepResult {
  readonly playerForActorLayer: WorldActorVisualState
  readonly events: readonly SkillVfxEvent[]
  readonly projectiles: readonly WorldProjectileVisualState[]
  readonly audioCues?: readonly PreviewAudioCue[]
  readonly active: boolean
}

export type { SkillPreviewMode }

const DEFAULT_PREVIEW_AIM_RAD = 0.22

export class Ws3dSkillPreviewDriver {
  private readonly stageCursorBySkill = new Map<string, number>()
  private readonly pendingEvents: PendingPreviewScheduleItem[] = []
  private readonly immediateEvents: SkillVfxEvent[] = []
  private readonly activeProjectiles: ActivePreviewProjectile[] = []
  private readonly activeWeaponKey: { value: WorldActorVisualState['equippedWeaponType'] } = { value: undefined }
  private activeClip: string | null = null
  private activeAnimTimeScale: number | undefined = undefined
  private activeAnimSeq = 9000
  private previewRemainingSec = 0
  private previewTotalSec = 0
  private previewElapsedSec = 0
  private aimAngleRad = DEFAULT_PREVIEW_AIM_RAD
  private dashStartX = 0
  private dashStartY = 0
  private dashEndX = 0
  private dashEndY = 0
  private dashActive = false
  private settledDashPos: { x: number; y: number } | null = null
  private lastLivePlayerX = Number.NaN
  private lastLivePlayerY = Number.NaN
  private lastResetOriginSeq = 0
  private readonly aerialState = createPreviewAerialState()
  private langBaPreviewStanceActive = false
  private langBaPreviewPalaceRadiusM = 1.2
  private langBaPreviewBaseSpec: V34MartialSkillSpec['toggleStanceSpec'] | null = null
  private kiteActive = false
  private kiteStartX = 0
  private kiteStartY = 0
  private kiteSkillId = ''
  private kiteElement: ElementOrPhysical = 'water'
  private kiteStage: SkillStageDeliverySpec | null = null
  private kiteStandClip = 'flute_play_stand_loop'
  private kiteMoveClip = 'flute_play_move_loop'
  private nextKiteShotElapsedSec = 999; private kiteFallbackAudioId: string | null = null
  private seqCounter = 1
  private stepResultEvents: SkillVfxEvent[] = []; private stepAudioCues: PreviewAudioCue[] = []

  public clear(): void {
    this.pendingEvents.length = 0
    this.immediateEvents.length = 0
    this.activeProjectiles.length = 0
    this.activeClip = null
    this.activeAnimTimeScale = undefined
    this.previewRemainingSec = 0
    this.dashActive = false
    this.settledDashPos = null
    resetPreviewAerialState(this.aerialState)
    this.langBaPreviewStanceActive = false
    this.langBaPreviewBaseSpec = null
    this.kiteActive = false
    this.kiteStage = null
  }

  public resetOrigin(): void {
    this.settledDashPos = null
    this.dashActive = false
    resetPreviewAerialState(this.aerialState)
    this.langBaPreviewStanceActive = false
    this.langBaPreviewBaseSpec = null
  }

  public applyResetOriginSeq(seq: number): void {
    if (seq > this.lastResetOriginSeq) {
      this.lastResetOriginSeq = seq
      this.resetOrigin()
    } else if (seq === 0 && this.lastResetOriginSeq !== 0) {
      this.lastResetOriginSeq = 0
    }
  }

  public getSettledDashPos(): { readonly x: number; readonly y: number } | null {
    return this.settledDashPos ? { x: this.settledDashPos.x, y: this.settledDashPos.y } : null
  }

  private prepareTriggerStage(
    skillId: string,
    mode: SkillPreviewMode,
    spec: V34MartialSkillSpec,
    entry: NonNullable<ReturnType<typeof STATIC_V3_MARTIAL_SKILLS_BY_ID.get>>,
    livePlayer: WorldActorVisualState,
    facingYawRad: number,
  ): { readonly stage: SkillStageDeliverySpec; readonly element: ElementOrPhysical; readonly startX: number; readonly startY: number } {
    const cursor = this.stageCursorBySkill.get(skillId) ?? 0
    const cycle = mode === 'auto' || mode === 'skill_only'
    const stageIdx = cycle ? cursor % spec.stages.length : 0
    if (cycle) this.stageCursorBySkill.set(skillId, (cursor + 1) % spec.stages.length)

    const stage = spec.stages[stageIdx]!
    const element = (spec.elementOverride ?? entry.combatSkillDef?.element ?? 'physical') as ElementOrPhysical
    this.aimAngleRad = Number.isFinite(facingYawRad) ? facingYawRad : DEFAULT_PREVIEW_AIM_RAD
    this.activeWeaponKey.value = entry.weaponQualification
    const ml = stage.continuousMobileLoop
    const keepLoop = mode === 'auto' && Boolean(ml) && (this.activeClip === ml!.standAnimClip || this.activeClip === ml!.moveAnimClip)
    if (!keepLoop) {
      this.activeAnimSeq += 1
      this.pendingEvents.length = 0
      this.activeProjectiles.length = 0
      this.immediateEvents.length = 0
    }
    this.previewElapsedSec = 0
    this.activeAnimTimeScale = stage.animTimeScaleOverride
    this.dashActive = false; this.kiteActive = false; this.kiteStage = null
    this.lastLivePlayerX = livePlayer.x; this.lastLivePlayerY = livePlayer.y
    return {
      stage, element,
      startX: this.settledDashPos ? this.settledDashPos.x : livePlayer.x,
      startY: this.settledDashPos ? this.settledDashPos.y : livePlayer.y,
    }
  }

  public syncEffectiveHeartScrollId(scrollId: string | null): void {
    if (!this.langBaPreviewStanceActive || !this.langBaPreviewBaseSpec) return
    const tSpec = this.langBaPreviewBaseSpec
    const fused = Boolean(tSpec.fusionMainHeartScrollId && scrollId === tSpec.fusionMainHeartScrollId)
    this.langBaPreviewPalaceRadiusM = Number(
      (tSpec.palaceRadiusM * (fused ? (tSpec.fusionPalaceRadiusMultiplier ?? 1) : 1)).toFixed(2),
    )
  }

  public trigger(
    skillId: string,
    mode: SkillPreviewMode,
    livePlayer: WorldActorVisualState,
    facingYawRad: number,
    effectiveHeartScrollId?: string | null,
  ): { readonly audioId: string | null; readonly audioPitch?: number; readonly audioVolume?: number } {
    const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId)
    const entry = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(skillId)
    if (!spec || !entry || spec.stages.length === 0) return { audioId: null }

    const { stage, element, startX, startY } = this.prepareTriggerStage(skillId, mode, spec, entry, livePlayer, facingYawRad)
    const fallbackAudio = entry.combatSkillDef?.audioId ?? null
    if (mode === 'impact_only') return this.enqueueImpactOnlyPreview(spec, stage, element, startX, startY, fallbackAudio)
    if (spec.toggleStanceSpec) return this.enqueueToggleStancePreview(spec, stage, element, startX, startY, fallbackAudio, effectiveHeartScrollId)
    if (mode === 'kite' && (stage.continuousMobileLoop || stage.channelSpec?.continuousUntilStopped)) {
      return this.enqueueKitePreview(skillId, spec, stage, element, startX, startY, fallbackAudio)
    }
    if (mode === 'climax') {
      const climaxRes = this.tryEnqueueClimaxPreview(spec, stage, element, startX, startY)
      if (climaxRes.enqueued) return { audioId: climaxRes.audioId }
    }
    const previewLayer: PreviewVfxLayer = mode === 'skill_only' ? 'skill_only' : 'full'
    return this.enqueueAutoStagePreview(skillId, spec, stage, element, startX, startY, fallbackAudio, previewLayer)
  }

  private enqueueImpactOnlyPreview(
    spec: V34MartialSkillSpec,
    stage: SkillStageDeliverySpec,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
    fallbackAudioId: string | null,
  ): { readonly audioId: string | null } {
    this.activeClip = null
    this.previewTotalSec = 0.72
    this.previewRemainingSec = 0.72
    resetPreviewAerialState(this.aerialState)
    const targetPt = this.projectAimPoint(startX, startY, Math.max(88, this.resolveStageTargetDistPx(spec, stage)))
    const impacts = buildImpactOnlyPreviewEvents({
      stage, element, startX, startY, targetX: targetPt.x, targetY: targetPt.y,
      aimAngleRad: this.aimAngleRad, nextSeq: () => this.seqCounter++,
    })
    this.immediateEvents.push(...impacts)
    return { audioId: stage.vfx.audioId ?? fallbackAudioId }
  }

  private enqueueKitePreview(
    skillId: string,
    spec: V34MartialSkillSpec,
    stage: SkillStageDeliverySpec,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
    fallbackAudioId: string | null,
  ): { readonly audioId: string | null } {
    const ml = stage.continuousMobileLoop
    const contCh = stage.channelSpec?.continuousUntilStopped ? stage.channelSpec : undefined
    this.activeClip = ml?.moveAnimClip ?? contCh!.moveAnimClip
    this.kiteStandClip = ml?.standAnimClip ?? contCh!.standAnimClip
    this.kiteMoveClip = ml?.moveAnimClip ?? contCh!.moveAnimClip
    this.kiteActive = true
    this.kiteStartX = startX
    this.kiteStartY = startY
    this.kiteSkillId = skillId
    this.kiteElement = element
    this.kiteStage = ml ? stage : null; this.kiteFallbackAudioId = fallbackAudioId
    this.nextKiteShotElapsedSec = ml ? 0.85 : 999
    this.previewTotalSec = 2.6; this.previewRemainingSec = 2.6
    if (contCh?.tickAudioId) {
      const iv = Math.max(0.16, contCh.tickIntervalSec)
      for (let t = iv, k = 1; t < 2.45; t += iv, k += 1) this.pendingEvents.push({ delaySec: t, audioCue: { id: contCh.tickAudioId, pitch: Number((0.97 + (k % 3) * 0.03).toFixed(3)), volume: 0.82 } })
    }
    const targetPt = this.projectAimPoint(startX, startY, this.resolveStageTargetDistPx(spec, stage))
    this.immediateEvents.push(this.makeStageEvent(stage, element, startX, startY, targetPt.x, targetPt.y, stage.vfx.worldScale))
    if (stage.projectileSpec) {
      this.spawnPreviewProjectiles(skillId, element, startX, startY, stage.projectileSpec, stage.vfx.vfx3d, stage.vfx.burstKind, stage.onHitBurstKind, stage.onHitVfx3d, stage.onHitSkyBeamSpec)
    }
    return { audioId: stage.vfx.audioId ?? fallbackAudioId }
  }

  private enqueueClimaxBurst(input: {
    readonly clip: string
    readonly durationSec: number
    readonly idPrefix?: string
    readonly burstKind: string
    readonly pt: { readonly x: number; readonly y: number }
    readonly startX: number
    readonly startY: number
    readonly radiusPx: number
    readonly worldScale?: number
    readonly element: ElementOrPhysical
    readonly ttlMs: number
    readonly vfx3d?: SkillVfxEvent['vfx3d']
    readonly audioId?: string
  }): { readonly enqueued: true; readonly audioId: string | null } {
    this.activeClip = input.clip
    this.previewTotalSec = input.durationSec
    this.previewRemainingSec = input.durationSec
    const grounded = Boolean(input.vfx3d?.groundConform)
    this.immediateEvents.push(
      this.makeEvent({
        idPrefix: input.idPrefix,
        kind: 'skill_burst',
        burstKind: input.burstKind,
        x: input.pt.x,
        y: input.pt.y,
        fromX: input.startX,
        fromY: input.startY,
        radiusPx: input.radiusPx,
        worldScale: input.worldScale ?? 1.0,
        element: input.element,
        ttlMs: input.ttlMs,
        anchorPlane: grounded ? 'ground_25d' : 'body_25d',
        verticalOffsetPx: grounded ? 0 : -14,
        vfx3d: input.vfx3d,
      }),
    )
    return { enqueued: true, audioId: input.audioId ?? null }
  }

  private tryEnqueueClimaxPreview(
    spec: V34MartialSkillSpec,
    primaryStage: SkillStageDeliverySpec,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
  ): { readonly enqueued: boolean; readonly audioId: string | null } {
    const clip = primaryStage.animClipOverride ?? 'attack_vd_kiem_chi_1'
    const climaxDist =
      primaryStage.targetingMode === 'self_aoe'
        ? 0
        : primaryStage.targetingMode === 'projectile'
          ? Math.max(120, Math.min(180, Math.round(spec.engageRangePx * 0.68)))
          : primaryStage.forwardGroundOffsetPx > 36
            ? primaryStage.forwardGroundOffsetPx
            : 96
    const pt = this.projectAimPoint(startX, startY, climaxDist)

    const bSpec = primaryStage.sectGaugeBarrageSpec
    if (bSpec) {
      this.activeClip = clip
      this.immediateEvents.push(this.makeStageEvent(primaryStage, element, startX, startY, pt.x, pt.y, primaryStage.vfx.worldScale))
      const sched = buildSectGaugeBarragePreviewSchedule({
        stage: primaryStage, element, startX, startY, targetX: pt.x, targetY: pt.y,
        aimAngleRad: this.aimAngleRad, palmCount: bSpec.maxCount, previewLayer: 'full', nextSeq: () => this.seqCounter++,
      })
      this.pendingEvents.push(...sched.pending)
      this.previewTotalSec = Math.max(1.2, sched.totalSec)
      this.previewRemainingSec = this.previewTotalSec
      return { enqueued: true, audioId: primaryStage.windupAudioId ?? null }
    }
    const sSpec = primaryStage.skyConstellationBarrageSpec
    if (sSpec) {
      this.activeClip = clip
      this.immediateEvents.push(this.makeStageEvent(primaryStage, element, startX, startY, pt.x, pt.y, primaryStage.vfx.worldScale))
      const sched = buildSkyConstellationPreviewSchedule({
        stage: primaryStage, element, targetX: pt.x, targetY: pt.y, aimAngleRad: this.aimAngleRad,
        swordCount: sSpec.maxSwords, includeFullBonus: true, previewLayer: 'full', nextSeq: () => this.seqCounter++,
      })
      this.pendingEvents.push(...sched.pending)
      this.previewTotalSec = Math.max(1.3, sched.totalSec); this.previewRemainingSec = this.previewTotalSec
      return { enqueued: true, audioId: primaryStage.windupAudioId ?? null }
    }
    const cl = spec.everyNthCastClimax
    if (cl) {
      const ov = buildClimaxOverridePreviewItems({
        spec, stage: primaryStage, element, startX, startY, pt, aimAngleRad: this.aimAngleRad, nextSeq: () => this.seqCounter++,
        spawnProjectiles: (ps, v3, bk, ohBk, ohV3) => this.spawnPreviewProjectiles(spec.skillId, element, startX, startY, ps, v3, bk, ohBk ?? primaryStage.onHitBurstKind, ohV3 ?? primaryStage.onHitVfx3d, primaryStage.onHitSkyBeamSpec),
      })
      if (ov.handled) {
        this.activeClip = clip
        this.immediateEvents.push(...ov.immediate); this.pendingEvents.push(...ov.pending)
        this.previewTotalSec = ov.totalSec; this.previewRemainingSec = ov.totalSec
        return { enqueued: true, audioId: ov.audioId }
      }
      return this.enqueueClimaxBurst({
        clip, durationSec: 0.95, burstKind: cl.presetId, pt, startX, startY,
        radiusPx: cl.aoeRadiusPx ?? primaryStage.defaultAoeRadiusPx,
        worldScale: cl.worldScale, element, ttlMs: 640, vfx3d: cl.vfx3d, audioId: cl.audioId,
      })
    }
    const fpc = spec.finalRepeatPulseClimax
    if (fpc) {
      return this.enqueueClimaxBurst({
        clip, durationSec: 0.95, idPrefix: 'vfx_v34_fpc', burstKind: fpc.presetId, pt, startX, startY,
        radiusPx: fpc.aoeRadiusPx, worldScale: fpc.worldScale, element, ttlMs: 600, vfx3d: fpc.vfx3d, audioId: fpc.audioId,
      })
    }
    const det = spec.effects?.targetStackDetonation
    if (det) {
      return this.enqueueClimaxBurst({
        clip, durationSec: 0.9, idPrefix: 'vfx_v34_det', burstKind: det.vfxBurstKind, pt, startX, startY,
        radiusPx: det.aoeRadiusPx, worldScale: det.worldScale, element, ttlMs: 560, vfx3d: det.vfx3d, audioId: det.audioId,
      })
    }
    const comp = spec.effects?.castHitCompletion
    if (comp) {
      return this.enqueueClimaxBurst({
        clip, durationSec: 0.9, idPrefix: 'vfx_v34_cmp', burstKind: comp.vfxBurstKind, pt, startX, startY,
        radiusPx: comp.aoeRadiusPx ?? 78, worldScale: comp.worldScale, element, ttlMs: 540, vfx3d: comp.vfx3d, audioId: comp.audioId,
      })
    }
    return { enqueued: false, audioId: null }
  }

  private resolveStageTargetDistPx(spec: V34MartialSkillSpec, stage: SkillStageDeliverySpec): number {
    if (stage.targetingMode === 'dash_strike') {
      const dist = Math.max(115, stage.dashDistancePx ?? 140)
      return stage.dashBackward ? -dist : dist
    }
    if (stage.targetingMode === 'self_aoe') return 0
    if (stage.targetingMode === 'projectile') {
      const maxRange = stage.projectileSpec?.maxRangePx ?? spec.engageRangePx
      return Math.max(120, Math.min(228, maxRange + 18))
    }
    if (stage.forwardGroundOffsetPx !== undefined && stage.forwardGroundOffsetPx > 36) {
      return stage.forwardGroundOffsetPx
    }
    return Math.max(82, Math.min(104, spec.engageRangePx * 0.92))
  }

  private enqueueToggleStancePreview(
    spec: V34MartialSkillSpec,
    stage: SkillStageDeliverySpec,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
    fallbackAudioId: string | null,
    effectiveHeartScrollId?: string | null,
  ): { readonly audioId: string | null } {
    const tSpec = spec.toggleStanceSpec!
    if (this.langBaPreviewStanceActive) {
      this.langBaPreviewStanceActive = false
      this.langBaPreviewBaseSpec = null
      this.previewRemainingSec = 0
      this.activeClip = null
      return { audioId: null }
    }
    this.langBaPreviewStanceActive = true
    this.langBaPreviewBaseSpec = tSpec
    const fused = Boolean(tSpec.fusionMainHeartScrollId && effectiveHeartScrollId === tSpec.fusionMainHeartScrollId)
    this.langBaPreviewPalaceRadiusM = Number(
      (tSpec.palaceRadiusM * (fused ? (tSpec.fusionPalaceRadiusMultiplier ?? 1) : 1)).toFixed(2),
    )
    this.activeClip = null
    this.previewTotalSec = 1.4
    this.previewRemainingSec = 1.4
    const evs = buildToggleStancePreviewEvents({
      spec: tSpec, effectivePalaceRadiusM: this.langBaPreviewPalaceRadiusM,
      stage, element, startX, startY, aimAngleRad: this.aimAngleRad, nextSeq: () => this.seqCounter++,
    })
    this.immediateEvents.push(evs.immediateEvent)
    this.pendingEvents.push({ delaySec: evs.dodgeDelaySec, event: evs.delayedDodgeEvent })
    return { audioId: stage.vfx.audioId ?? fallbackAudioId }
  }

  private enqueueAutoStagePreview(
    skillId: string,
    spec: V34MartialSkillSpec,
    stage: SkillStageDeliverySpec,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
    fallbackAudioId: string | null,
    previewLayer: PreviewVfxLayer = 'full',
  ): { readonly audioId: string | null } {
    const isDash = stage.targetingMode === 'dash_strike'
    const aerial = spec.aerialStepSpec
    this.activeClip = stage.channelSpec?.standAnimClip ?? stage.animClipOverride ?? 'attack_vd_kiem_chi_1'
    const loopHold = stage.continuousMobileLoop?.holdSec ?? (stage.channelSpec?.continuousUntilStopped ? 2.2 : 0)
    this.previewTotalSec = Math.max(aerial ? aerial.totalAirDurationSec : isDash ? 0.56 : 0.78, loopHold)

    const targetDistPx = this.resolveStageTargetDistPx(spec, stage)
    const targetPt = this.projectAimPoint(startX, startY, targetDistPx)
    if (isDash) {
      this.dashActive = true
      this.dashStartX = startX; this.dashStartY = startY
      this.dashEndX = targetPt.x; this.dashEndY = targetPt.y
      this.settledDashPos = { x: targetPt.x, y: targetPt.y }
    }

    let padHeightM: number | undefined
    if (aerial) {
      const launched = launchPreviewAerialState(this.aerialState, aerial)
      padHeightM = launched.padHeightM
      this.previewTotalSec = Math.max(this.previewTotalSec, launched.durationSec)
    } else {
      resetPreviewAerialState(this.aerialState)
    }

    const timing = deriveSkillStageTiming(stage, 1.0)
    const contactSec = timing.contactDelayMs * 0.001
    const stageEvt = this.makeStageEvent(stage, element, startX, startY, targetPt.x, targetPt.y, stage.vfx.worldScale, previewLayer)
    this.immediateEvents.push(padHeightM !== undefined ? { ...stageEvt, amount: Number(padHeightM.toFixed(3)) } : stageEvt)
    if (stage.projectileSpec) {
      const allowHit = previewLayer !== 'skill_only'
      const launchProj = () => this.spawnPreviewProjectiles(
        skillId, element, startX, startY, stage.projectileSpec!,
        withPreviewLayer(stage.vfx.vfx3d, previewLayer), stage.vfx.burstKind,
        allowHit ? stage.onHitBurstKind : undefined, allowHit ? stage.onHitVfx3d : undefined,
        allowHit ? stage.onHitSkyBeamSpec : undefined,
      )
      if (contactSec > 0.001) {
        this.pendingEvents.push({ delaySec: contactSec, spawnProjectile: launchProj })
        this.previewTotalSec = Math.max(this.previewTotalSec, contactSec + 0.72)
      } else {
        launchProj()
      }
    }
    if (stage.sectGaugeBarrageSpec) {
      const sched = buildSectGaugeBarragePreviewSchedule({
        stage, element, startX, startY, targetX: targetPt.x, targetY: targetPt.y,
        aimAngleRad: this.aimAngleRad, palmCount: 4, previewLayer, nextSeq: () => this.seqCounter++,
      })
      this.pendingEvents.push(...sched.pending)
      this.previewTotalSec = Math.max(this.previewTotalSec, sched.totalSec)
    }
    if (stage.skyConstellationBarrageSpec) {
      const sched = buildSkyConstellationPreviewSchedule({
        stage, element, targetX: targetPt.x, targetY: targetPt.y,
        aimAngleRad: this.aimAngleRad, swordCount: stage.skyConstellationBarrageSpec.maxSwords,
        includeFullBonus: true, previewLayer, nextSeq: () => this.seqCounter++,
      })
      this.pendingEvents.push(...sched.pending)
      this.previewTotalSec = Math.max(this.previewTotalSec, sched.totalSec)
    }
    const sched = buildRepeatAndSecondaryPreviewItems({
      skillId, spec, stage, fallbackAudioId, element, startX, startY, targetDistPx, baseAimRad: this.aimAngleRad,
      previewLayer, nextSeq: () => this.seqCounter++,
      spawnProjectilesAtAngle: (angleRad, projSpec, vfx3d, burstKind, onHitBurstKind, onHitVfx3d, originOverride, skipSpawnOffset) => {
        spawnPreviewProjectilesIntoList({
          list: this.activeProjectiles, nextId: () => `preview_proj_${this.seqCounter++}`,
          skillId, element,
          startX: originOverride ? originOverride.x : startX,
          startY: originOverride ? originOverride.y : startY,
          aimAngleRad: angleRad,
          projSpec, vfx3d, burstKind, onHitBurstKind, onHitVfx3d, skipSpawnOffset,
        })
      },
    })
    this.pendingEvents.push(...sched.pending)
    this.previewTotalSec = Math.max(this.previewTotalSec, sched.minDurationSec)
    this.previewRemainingSec = this.previewTotalSec
    return resolvePreviewTriggerInitialAudio(stage, fallbackAudioId)
  }

  private spawnPreviewProjectiles(
    skillId: string,
    element: ElementOrPhysical,
    startX: number,
    startY: number,
    projSpec: NonNullable<SkillStageDeliverySpec['projectileSpec']>,
    vfx3d: SkillVfxEvent['vfx3d'],
    burstKind: string,
    onHitBurstKind?: string,
    onHitVfx3d?: SkillVfxEvent['vfx3d'],
    onHitSkyBeamSpec?: SkillStageDeliverySpec['onHitSkyBeamSpec'],
  ): void {
    spawnPreviewProjectilesIntoList({
      list: this.activeProjectiles,
      nextId: () => `preview_proj_${this.seqCounter++}`,
      skillId, element, startX, startY, aimAngleRad: this.aimAngleRad,
      projSpec, vfx3d, burstKind, onHitBurstKind, onHitVfx3d, onHitSkyBeamSpec,
    })
  }

  private projectAimPoint(x: number, y: number, distPx: number): { readonly x: number; readonly y: number } {
    return { x: x + Math.cos(this.aimAngleRad) * distPx, y: y + Math.sin(this.aimAngleRad) * distPx * 0.62 }
  }

  private makeStageEvent(
    stage: SkillStageDeliverySpec, element: ElementOrPhysical, fromX: number, fromY: number,
    x: number, y: number, worldScale: number, previewLayer: PreviewVfxLayer = 'full',
  ): SkillVfxEvent {
    const timing = deriveSkillStageTiming(stage, 1.0)
    return this.makeEvent({
      kind: 'skill_burst', burstKind: stage.vfx.burstKind, x, y, fromX, fromY,
      radiusPx: Math.max(24, stage.defaultAoeRadiusPx), worldScale, element,
      ttlMs: Math.max(320, timing.animDurationMs), delayMs: timing.vfxDelayMs,
      contactDelayMs: timing.contactDelayMs, attackSpeedScale: 1.0,
      anchorPlane: stage.vfx.anchorPlane, verticalOffsetPx: stage.vfx.verticalOffsetPx,
      vfx3d: withPreviewLayer(stage.vfx.vfx3d, previewLayer),
    })
  }

  private makeEvent(opts: Omit<Parameters<typeof buildPreviewEvent>[0], 'seq' | 'rotationRad'>): SkillVfxEvent {
    return buildPreviewEvent({ ...opts, seq: this.seqCounter++, rotationRad: this.aimAngleRad })
  }

  private buildProjectileArrivalEvent(proj: ActivePreviewProjectile): SkillVfxEvent {
    const hitVfx3d = proj.onHitVfx3d ?? (proj.vfx3d ? { ...proj.vfx3d, meshKind: 'shockwave_ring', presetId: `${proj.vfx3d.presetId}_hit` } : undefined)
    const grounded = Boolean(hitVfx3d?.groundConform)
    return this.makeEvent({
      idPrefix: 'preview_impact',
      kind: 'skill_burst', burstKind: proj.onHitBurstKind ?? `${proj.impactBurstKind}_impact`,
      x: proj.x, y: proj.y, fromX: proj.x, fromY: proj.y, radiusPx: proj.radiusPx * 1.4,
      worldScale: 0.9, element: proj.element, ttlMs: grounded ? 420 : 280,
      anchorPlane: grounded ? 'ground_25d' : 'body_25d', verticalOffsetPx: grounded ? 0 : -14, vfx3d: hitVfx3d,
    })
  }

  private stepPendingAndProjectiles(dt: number): void {
    for (let i = this.pendingEvents.length - 1; i >= 0; i -= 1) {
      const p = this.pendingEvents[i]!
      p.delaySec -= dt
      if (p.delaySec <= 0) {
        this.pendingEvents.splice(i, 1)
        p.spawnProjectile?.()
        if (p.audioCue) this.stepAudioCues.push(p.audioCue)
        if (p.event) this.stepResultEvents.push(p.event)
      }
    }
    stepPreviewProjectilesList({
      list: this.activeProjectiles, dt, nextId: () => `preview_proj_${this.seqCounter++}`,
      onRadialAudioCue: (cue) => this.stepAudioCues.push(cue),
      onArrival: (proj) => {
        if (proj.vfx3d?.previewLayer === 'skill_only') return
        if (enqueueProjectileSkyBeamArrivalPreview({ proj, nextSeq: () => this.seqCounter++, pushStepEvent: (ev) => this.stepResultEvents.push(ev), pushPendingItem: (item) => this.pendingEvents.push(item) })) return
        this.stepResultEvents.push(this.buildProjectileArrivalEvent(proj))
      },
    })
  }

  private buildIdlePreviewResult(livePlayer: WorldActorVisualState): SkillPreviewStepResult {
    if (this.dashActive) this.settledDashPos = { x: this.dashEndX, y: this.dashEndY }
    this.dashActive = false
    this.kiteActive = false
    this.kiteStage = null
    this.activeClip = null
    this.activeAnimTimeScale = undefined
    resetPreviewAerialState(this.aerialState)
    const posPatch = this.settledDashPos ? { x: this.settledDashPos.x, y: this.settledDashPos.y } : {}
    const stancePatch = this.langBaPreviewStanceActive
      ? { langBaStanceActive: true, langBaPalaceRadiusM: this.langBaPreviewPalaceRadiusM }
      : {}
    const hasOverride = Boolean(this.settledDashPos || this.langBaPreviewStanceActive)
    return {
      playerForActorLayer: hasOverride ? { ...livePlayer, ...posPatch, ...stancePatch } : livePlayer,
      events: [],
      projectiles: [],
      active: this.langBaPreviewStanceActive,
    }
  }

  private buildActivePreviewPlayer(
    livePlayer: WorldActorVisualState,
    motion: { readonly x: number; readonly y: number; readonly clipName: string; readonly isMoving: boolean; readonly facing: WorldActorVisualState['facing'] },
  ): WorldActorVisualState {
    const stancePatch = this.langBaPreviewStanceActive
      ? { langBaStanceActive: true, langBaPalaceRadiusM: this.langBaPreviewPalaceRadiusM }
      : {}
    if (this.previewRemainingSec <= 0) {
      return { ...livePlayer, ...(this.settledDashPos ? { x: this.settledDashPos.x, y: this.settledDashPos.y } : {}), ...stancePatch }
    }
    const aerialPatch = this.aerialState.heightM > 0.01
      ? { airborneHeightM: Number(this.aerialState.heightM.toFixed(3)), airborneStage: this.aerialState.stage }
      : {}
    return {
      ...livePlayer,
      x: motion.x,
      y: motion.y,
      inCombat: true,
      isMoving: motion.isMoving,
      pose: !this.activeClip ? 'idle' : motion.isMoving ? 'run' : 'attack',
      isResting: false,
      facing: motion.facing,
      aimAngleRad: this.aimAngleRad,
      ...(this.activeClip ? { activeAnimClip: motion.clipName, activeAnimSeq: this.activeAnimSeq } : {}),
      ...(this.activeAnimTimeScale !== undefined ? { animTimeScale: this.activeAnimTimeScale } : {}),
      ...aerialPatch,
      ...stancePatch,
      equippedWeaponType: this.activeWeaponKey.value ?? livePlayer.equippedWeaponType,
    }
  }

  public step(dtSec: number, livePlayer: WorldActorVisualState): SkillPreviewStepResult {
    const dt = Math.max(0, Math.min(0.1, dtSec))
    if (Number.isFinite(this.lastLivePlayerX) && Math.hypot(livePlayer.x - this.lastLivePlayerX, livePlayer.y - this.lastLivePlayerY) > 1.5) {
      this.settledDashPos = null
    }
    this.lastLivePlayerX = livePlayer.x
    this.lastLivePlayerY = livePlayer.y
    this.stepResultEvents = this.immediateEvents.splice(0); this.stepAudioCues = []
    this.stepPendingAndProjectiles(dt)

    if (this.previewRemainingSec <= 0 && this.stepResultEvents.length === 0 && this.stepAudioCues.length === 0 && this.activeProjectiles.length === 0 && this.pendingEvents.length === 0) {
      return this.buildIdlePreviewResult(livePlayer)
    }

    this.previewRemainingSec = Math.max(0, this.previewRemainingSec - dt)
    this.previewElapsedSec += dt
    stepPreviewAerialState(this.aerialState, dt, () => { this.activeClip = 'khinh_cong_descend' })

    const motion = resolvePreviewHeroMotionFrame({
      livePlayer, aimAngleRad: this.aimAngleRad, activeClip: this.activeClip, previewElapsedSec: this.previewElapsedSec,
      kiteActive: this.kiteActive, kiteStartX: this.kiteStartX, kiteStartY: this.kiteStartY,
      kiteMoveClip: this.kiteMoveClip, kiteStandClip: this.kiteStandClip,
      dashActive: this.dashActive, dashStartX: this.dashStartX, dashStartY: this.dashStartY,
      dashEndX: this.dashEndX, dashEndY: this.dashEndY, settledDashPos: this.settledDashPos,
    })
    this.stepKiteVolley(motion.x, motion.y)
    if (this.previewRemainingSec <= 0 && this.dashActive) this.settledDashPos = { x: this.dashEndX, y: this.dashEndY }

    const projectiles: WorldProjectileVisualState[] = this.activeProjectiles.map((p) => ({
      projectileId: p.projectileId, ownerId: livePlayer.id, skillId: p.skillId, x: p.x, y: p.y, vx: p.vx, vy: p.vy,
      rotationRad: p.rotationRad, radiusPx: p.radiusPx, element: p.element, ...(p.vfx3d ? { vfx3d: p.vfx3d } : {}),
    }))
    return { playerForActorLayer: this.buildActivePreviewPlayer(livePlayer, motion), events: this.stepResultEvents, projectiles, audioCues: this.stepAudioCues, active: true }
  }

  private stepKiteVolley(heroX: number, heroY: number): void {
    if (!this.kiteActive || !this.kiteStage || this.previewElapsedSec < this.nextKiteShotElapsedSec || this.nextKiteShotElapsedSec > 1.75) return
    this.nextKiteShotElapsedSec += 0.85
    const kiteSfx = this.kiteStage.vfx.audioId ?? this.kiteFallbackAudioId
    if (kiteSfx) this.stepAudioCues.push({ id: kiteSfx })
    const pt = this.projectAimPoint(heroX, heroY, this.kiteStage.forwardGroundOffsetPx || 120)
    this.stepResultEvents.push(this.makeStageEvent(this.kiteStage, this.kiteElement, heroX, heroY, pt.x, pt.y, this.kiteStage.vfx.worldScale))
    if (this.kiteStage.projectileSpec) {
      this.spawnPreviewProjectiles(this.kiteSkillId, this.kiteElement, heroX, heroY, this.kiteStage.projectileSpec, this.kiteStage.vfx.vfx3d, this.kiteStage.vfx.burstKind, this.kiteStage.onHitBurstKind, this.kiteStage.onHitVfx3d)
    }
  }
}
