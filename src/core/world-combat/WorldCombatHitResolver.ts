// 2.5D hit resolution, 10 Wu Xing reaction trigger execution, and defeat telemetry routing.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatSkillDef,
  CombatTelemetryEvent,
  ElementOrPhysical,
  SkillSlotId,
} from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { ZoneId } from '../foundation/ids'
import type { WorldPoint } from '../foundation/spatial25d'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import { ALL_WUXING_REACTION_CAPABILITY } from '../reaction/ReactionCapabilities'
import { createDefaultSealProvenance } from '../reaction/ReactionProvenance'
import type { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import { aggroEnemyActor, type WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatSettlement } from './WorldCombatSettlement'
import type { PlayerVisualSource } from './WorldCombatSnapshot'
import type { EnemyTemplateEntry } from './WorldCombatSpawnSync'

export interface M2CombatResolverHook {
  getPreHitBonuses(slotId: SkillSlotId, skillElement?: ElementOrPhysical): {
    readonly armorPierceBonus: number
    readonly scopedCritChanceBonus: number
    readonly scopedCritDamageBonus: number
    readonly attackerWeaponQualification?: number
    readonly attackerElementQualification?: number
  }
  getIncomingDamageMultiplier(player: PlayerVisualSource): number
  shouldNegateEnemyStrike?(player: PlayerVisualSource): boolean
  tryTriggerLethalGuard?(player: PlayerVisualSource): boolean
  onPlayerHit(input: {
    readonly player: PlayerVisualSource
    readonly target: WorldEnemyActor
    readonly isCrit: boolean
    readonly nowMs: number
    readonly damageElement: ElementOrPhysical
    readonly hpDamage: number
  }): void
  onReactionTriggered(input: { readonly player: PlayerVisualSource; readonly target: WorldEnemyActor }): void
  onEnemyKilled(expGained: number, playerSlice: PlayerSlice): void
  onPlayerDamaged(input: {
    readonly player: PlayerVisualSource
    readonly enemy: WorldEnemyActor
    readonly damageTaken: number
    readonly hpDamage: number
    readonly wardAbsorbed: number
    readonly wardBrokeNow: boolean
  }): void
}

export interface HitResolverPorts {
  readonly hitPipeline: CombatHitPipeline
  readonly reactionAdapter: RealtimeReactionAdapter
  readonly settlement: WorldCombatSettlement
  readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void
  readonly getActiveZoneId?: () => ZoneId
  readonly defeatTelemetry?: CombatDefeatTelemetry
  readonly m2Hook?: M2CombatResolverHook
  readonly onSilverEarned?: (silverReward: number) => void
}

export class WorldCombatHitResolver {
  constructor(private readonly ports: HitResolverPorts) {}

  resolvePlayerHitOnTarget(input: {
    readonly player: PlayerVisualSource
    readonly target: WorldEnemyActor
    readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef
    readonly hitGroupId: string
    readonly playerSlice: PlayerSlice
    readonly worldSlice: WorldSlice
    readonly nowMs: number
  }): void {
    const { player, target, skill, hitGroupId, nowMs } = input
    const preHit = this.ports.m2Hook?.getPreHitBonuses(skill.slotId, skill.element)
    const outcome = this.ports.hitPipeline.resolveActionHit(player.combatEntity, target.combatEntity, {
      hitGroupId,
      damageType: skill.damageType,
      components: skill.damageComponents,
      powerMultiplier: skill.powerMultiplier,
      flatBonusDamage: skill.flatBonusDamage,
      armorPierceFraction: Math.min(0.95, (skill.armorPierceFraction ?? 0) + (preHit?.armorPierceBonus ?? 0)),
      scopedCritChanceBonus: preHit?.scopedCritChanceBonus,
      scopedCritDamageBonus: preHit?.scopedCritDamageBonus,
      attackerWeaponQualification: preHit?.attackerWeaponQualification,
      attackerElementQualification: preHit?.attackerElementQualification,
      spatialHitConfirmed: true,
    })

    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome })
    target.lastCombatTimestampMs = nowMs
    aggroEnemyActor(
      target,
      nowMs,
      Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y),
    )

    if (outcome.outcome !== 'miss') {
      target.hitFlashRemainingMs = 160
      this.emitDamageTextVfx(target, skill.element, outcome.critical, outcome.hpDamage)
      if (target.combatEntity.alive) {
        this.tryTriggerReaction(player, target, skill, hitGroupId, nowMs)
      }
      this.ports.m2Hook?.onPlayerHit({
        player,
        target,
        isCrit: outcome.critical,
        nowMs,
        damageElement: skill.element,
        hpDamage: outcome.hpDamage,
      })
    }

    this.settleEnemyDefeatIfDead(player.id, target, input.allEnemies, input.playerSlice, input.worldSlice, nowMs)
  }

  resolveEnemyStrike(input: {
    readonly enemy: WorldEnemyActor
    readonly allEnemies: readonly WorldEnemyActor[]
    readonly player: PlayerVisualSource & { hurtFlashRemainingMs: number }
    readonly playerSlice: PlayerSlice
    readonly worldSlice: WorldSlice
    readonly nowMs: number
  }): void {
    const { enemy, allEnemies, player, playerSlice, worldSlice, nowMs } = input
    const isTelegraphHit = enemy.spawnSpec.tier === 'boss' || enemy.spawnSpec.tier === 'elite'
    const sourceSkillId = `${enemy.spawnSpec.templateId}:${enemy.spawnSpec.tier}`
    if (this.ports.m2Hook?.shouldNegateEnemyStrike?.(player)) {
      this.ports.defeatTelemetry?.recordDamageTaken({
        sourceId: enemy.id,
        sourceSkillId,
        damageTaken: 0,
        isTelegraph: isTelegraphHit,
        dodged: true,
        timestampMs: nowMs,
      })
      return
    }
    const hadWardBefore = player.combatEntity.currentWard > 0
    const incomingMult = this.ports.m2Hook?.getIncomingDamageMultiplier(player) ?? 1
    const outcome = this.ports.hitPipeline.resolveActionHit(enemy.combatEntity, player.combatEntity, {
      hitGroupId: `hg_enemy_${enemy.id}_${this.ports.nextSeq()}`,
      damageType: 'physical',
      powerMultiplier: Math.max(0.1, incomingMult),
      spatialHitConfirmed: true,
    })
    if (outcome.outcome === 'miss') {
      this.ports.defeatTelemetry?.recordDamageTaken({
        sourceId: enemy.id,
        sourceSkillId,
        damageTaken: 0,
        isTelegraph: isTelegraphHit,
        dodged: true,
        timestampMs: nowMs,
      })
    } else {
      player.hurtFlashRemainingMs = 180
      this.ports.pushAudio('q_hit', 'combat', 'play_sfx', nowMs, player.position)
      const damageTaken = outcome.hpDamage + outcome.wardAbsorbed
      this.ports.defeatTelemetry?.recordDamageTaken({
        sourceId: enemy.id,
        sourceSkillId,
        damageTaken,
        isTelegraph: isTelegraphHit,
        dodged: false,
        timestampMs: nowMs,
      })
      const wardBrokeNow = hadWardBefore && player.combatEntity.currentWard <= 0
      this.ports.m2Hook?.onPlayerDamaged({
        player,
        enemy,
        damageTaken,
        hpDamage: outcome.hpDamage,
        wardAbsorbed: outcome.wardAbsorbed,
        wardBrokeNow,
      })
      if (!player.combatEntity.alive || player.combatEntity.currentHp <= 0) {
        this.ports.m2Hook?.tryTriggerLethalGuard?.(player)
      }
      if (!player.combatEntity.alive || player.combatEntity.currentHp <= 0) {
        this.ports.defeatTelemetry?.buildDefeatReport({
          zoneId: this.ports.getActiveZoneId?.() ?? worldSlice.currentZoneId,
          playerMaxHp: player.combatEntity.maxHp,
          defeatedAtMs: nowMs,
        })
      }
      this.settleEnemyDefeatIfDead(player.id, enemy, allEnemies, playerSlice, worldSlice, nowMs)
    }
    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome })
  }

  settleEnemyDefeatIfDead(
    killerId: string,
    target: WorldEnemyActor,
    allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    nowMs: number,
  ): void {
    if (target.combatEntity.alive && target.combatEntity.currentHp > 0) return
    this.handleEnemyKilled(killerId, target, allEnemies, playerSlice, worldSlice, nowMs)
  }

  private emitDamageTextVfx(
    target: WorldEnemyActor,
    element: CombatSkillDef['element'],
    isCrit: boolean,
    hpDamage: number,
  ): void {
    const seq = this.ports.nextSeq()
    this.ports.pushVfx({
      id: `txt_dmg_${seq}`,
      seq,
      kind: 'floating_text',
      burstKind: isCrit ? 'crit' : 'damage',
      vfxPackId: null,
      x: target.position.x,
      y: target.position.y - 28,
      rotationRad: 0,
      radiusPx: 0,
      worldScale: 1,
      anchorPlane: 'body_25d',
      verticalOffsetPx: -28,
      element,
      isCrit,
      amount: hpDamage,
      labelText: `${hpDamage}`,
      delayMs: 0,
      ttlMs: 650,
    })
  }

  private tryTriggerReaction(
    player: PlayerVisualSource,
    target: WorldEnemyActor,
    skill: CombatSkillDef,
    hitGroupId: string,
    nowMs: number,
  ): void {
    if (!skill.canTriggerReactions || !skill.sealElement || (skill.sealStacksToAdd ?? 1) <= 0) return
    const res = this.ports.reactionAdapter.resolveHitPhase({
      targetId: target.id,
      appliedStacks: skill.sealStacksToAdd ?? 1,
      provenance: createDefaultSealProvenance(player.combatEntity.id, skill.skillId),
      phase: {
        hitGroupId,
        phaseIndex: 0,
        element: skill.sealElement,
        sourceId: player.id,
        capability: ALL_WUXING_REACTION_CAPABILITY,
      },
    })
    const rx = res.triggeredReaction
    if (!rx) return
    const coeff = rx.payoff.reactionDamageCoefficient
    const rxDmg =
      coeff > 0
        ? this.ports.hitPipeline.applyReactionDamage(
            target.combatEntity,
            Math.max(5, Math.round(player.combatEntity.stats.might * coeff)),
            player.id,
          )
        : 0
    this.ports.m2Hook?.onReactionTriggered({ player, target })
    this.ports.pushTelemetry({
      type: 'reaction_triggered',
      timestampMs: nowMs,
      sourceId: player.id,
      targetId: target.id,
      reactionId: rx.reactionId,
      relation: rx.relation,
      triggerElement: rx.triggerElement,
      damageDealt: rxDmg,
      x: target.position.x,
      y: target.position.y,
    })
    const seq = this.ports.nextSeq()
    this.ports.pushVfx({
      id: `vfx_rx_${seq}`,
      seq,
      kind: 'reaction_burst',
      burstKind: 'wuxing_burst',
      vfxPackId: 'vfx_wuxing_burst',
      x: target.position.x,
      y: target.position.y,
      rotationRad: 0,
      radiusPx: 72,
      worldScale: 1.3,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      element: rx.triggerElement,
      reactionId: rx.reactionId,
      reactionRelation: rx.relation,
      amount: rxDmg,
      delayMs: 0,
      ttlMs: 600,
    })
  }

  private handleEnemyKilled(
    killerId: string,
    target: WorldEnemyActor,
    allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    nowMs: number,
  ): void {
    const remaining = allEnemies.filter(
      (e) =>
        e.id !== target.id &&
        e.spawnSpec.spawnId === target.spawnSpec.spawnId &&
        e.actorState !== 'dead' &&
        e.combatEntity.alive,
    ).length
    const tpl = this.ports.getEnemyTemplate(target.spawnSpec.templateId)
    const res = this.ports.settlement.settleEnemyDefeat({
      enemy: target,
      killerId,
      baseExpReward: tpl?.combatExpReward ?? 25,
      remainingAliveInSpawn: remaining,
      worldSlice,
      nowMs,
    })
    if (!res.settled) return
    playerSlice.combatExp += res.combatExpGained
    if (res.silverReward > 0) {
      this.ports.onSilverEarned?.(res.silverReward)
    }
    this.ports.m2Hook?.onEnemyKilled(res.combatExpGained, playerSlice)
    this.ports.pushTelemetry({
      type: 'actor_defeated',
      timestampMs: nowMs,
      actorId: target.id,
      killerId,
      templateId: target.spawnSpec.templateId,
      isBoss: target.spawnSpec.tier === 'boss',
      isElite: target.spawnSpec.tier === 'elite',
      combatExpGained: res.combatExpGained,
    })
    this.ports.pushAudio('die', 'combat', 'play_sfx', nowMs, target.position)
  }
}
