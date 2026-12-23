// Pure combat consumable runtime tracker for Lo Dan pills and Doc That poisons (v3.2 #3 + A4).
// All vitals mutations go strictly through EntityVitalsSystem; all timed poisons/debuffs go through WorldTimedStatusSystem.

import type { AlchemyPoisonRecipeDef, PoisonDebuffsSpec, PoisonDotSpec } from '../../data/professions/alchemyPoisonRecipes'
import type { CombatEntity } from '../contracts/combat'
import type { StatKey, StatModifier } from '../contracts/stats'
import { DEFAULT_WORLD_PX_PER_METER, type WorldPoint } from '../foundation/spatial25d'

function distance2D(a: WorldPoint, b: WorldPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

interface ActiveBladeCoating {
  readonly outputItemId: string
  remainingSec: number
  readonly procIcdSec: number
  lastProcAtMs: number
  readonly dot: PoisonDotSpec
  readonly debuffs?: PoisonDebuffsSpec
}

interface ActiveVitalOverTime {
  readonly sourceId: string
  remainingSec: number
  readonly hpPerSec: number
  readonly mpPerSec: number
}

export interface CombatConsumableUseResult {
  readonly ok: boolean
  readonly reason?: string
  readonly hpRestored?: number
  readonly mpRestored?: number
  readonly cleansedPlayer?: boolean
  readonly buffApplied?: boolean
  readonly coatingApplied?: boolean
  readonly affectedEnemyIds?: readonly string[]
  readonly cooldownRemainingSec?: number
}

const TEMP_PCT_STAT_MAP: Readonly<Record<string, StatKey>> = {
  ailmentResistPercent: 'ailmentResistPercent',
  critRate: 'criticalRate',
  healingEffectiveness: 'healingEffectivenessPercent',
  damageTakenReductionPct: 'finalDamageReductionPercent',
  mpCostReductionRate: 'cooldownReductionPercent',
  accuracy: 'accuracyRating',
  internalDamageBonusPct: 'internalPower',
  externalDamageBonusPct: 'externalDamageFlat',
  allDamageBonusPct: 'finalDamagePercent',
}

const TEMP_FLAT_STAT_MAP: Readonly<Record<string, StatKey>> = {
  tiLi: 'strength',
  strength: 'strength',
  genGu: 'vitality',
  vitality: 'vitality',
  shenFa: 'dexterity',
  dexterity: 'dexterity',
  neiLi: 'intelligence',
  intelligence: 'intelligence',
  attunement: 'attunement',
  zhiJue: 'accuracyRating',
  jingJue: 'critAvoidanceRating',
}

const TEMP_FLAT_LUC_CAN_TAG_MAP: Readonly<Record<string, string>> = {
  tiLi: 'luc_can_tiLi',
  strength: 'luc_can_tiLi',
  genGu: 'luc_can_genGu',
  vitality: 'luc_can_genGu',
  shenFa: 'luc_can_shenFa',
  dexterity: 'luc_can_shenFa',
  neiLi: 'luc_can_neiLi',
  intelligence: 'luc_can_neiLi',
  attunement: 'luc_can_neiLi',
  zhiJue: 'luc_can_zhiJue',
  jingJue: 'luc_can_jingJue',
}

const FLAT_PERCENT_STAT_KEYS = new Set<StatKey>([
  'ailmentResistPercent',
  'criticalRate',
  'healingEffectivenessPercent',
  'finalDamageReductionPercent',
  'finalDamagePercent',
  'cooldownReductionPercent',
])

function collectFlatTempModifiers(outputItemId: string, flatStats?: Readonly<Record<string, number>>): StatModifier[] {
  if (!flatStats) return []
  const mods: StatModifier[] = []
  for (const [key, val] of Object.entries(flatStats)) {
    const mapped = TEMP_FLAT_STAT_MAP[key]
    if (!mapped || !Number.isFinite(val) || val === 0) continue
    const tag = TEMP_FLAT_LUC_CAN_TAG_MAP[key]
    mods.push({
      id: `cons_flat_${outputItemId}_${key}`,
      sourceId: outputItemId,
      sourceType: 'buff',
      stat: mapped,
      flat: val,
      ...(tag ? { tag } : {}),
    })
  }
  return mods
}

function buildTempStatModifiers(recipe: AlchemyPoisonRecipeDef): {
  readonly modifiers: readonly StatModifier[]
  readonly damageMultiplier: number
} {
  const mods = collectFlatTempModifiers(recipe.outputItemId, recipe.effect.tempFlatStats)
  for (const [key, val] of Object.entries(recipe.effect.tempPctStats ?? {})) {
    if (!Number.isFinite(val) || val <= 0) continue
    const mapped = TEMP_PCT_STAT_MAP[key]
    if (!mapped) continue
    mods.push({
      id: `cons_pct_${recipe.outputItemId}_${key}`,
      sourceId: recipe.outputItemId,
      sourceType: 'buff',
      stat: mapped,
      ...(FLAT_PERCENT_STAT_KEYS.has(mapped) ? { flat: val } : { percent: val }),
    })
  }
  return { modifiers: mods, damageMultiplier: 1.0 }
}

function applyPoisonToEnemy(input: {
  readonly target: WorldEnemyActor
  readonly playerEntity: CombatEntity
  readonly timedStatuses: WorldTimedStatusSystem
  readonly dot?: PoisonDotSpec
  readonly debuffs?: PoisonDebuffsSpec
}): void {
  const { target, playerEntity, timedStatuses, dot, debuffs } = input
  if (!target.combatEntity.alive || target.actorState === 'dead') return
  if (dot) {
    timedStatuses.applyDot({
      targetId: target.id,
      sourceId: playerEntity.id,
      spec: {
        effectId: dot.effectId,
        dpsMightRatio: dot.dpsMightRatio,
        durationSec: dot.durationSec,
        maxStacks: dot.maxStacks,
        ...(dot.healCutFraction !== undefined ? { healCutFraction: dot.healCutFraction } : {}),
      },
      sourceMight: Math.max(10, playerEntity.stats.might),
      sourceAilmentPotencyPercent: playerEntity.stats.ailmentPotencyPercent,
    })
  }
  if (!debuffs) return
  if ((debuffs.slowFraction ?? 0) > 0 && (debuffs.slowDurationSec ?? 0) > 0) {
    timedStatuses.applySlow(target.id, debuffs.slowFraction!, debuffs.slowDurationSec!)
  }
  if ((debuffs.healCutFraction ?? 0) > 0 && (debuffs.healCutDurationSec ?? 0) > 0) {
    timedStatuses.applyHealCut(target.id, debuffs.healCutFraction!, debuffs.healCutDurationSec!)
  }
  if ((debuffs.attackSlowFraction ?? 0) > 0 && (debuffs.attackSlowDurationSec ?? 0) > 0) {
    timedStatuses.applyAttackSlow(target.id, debuffs.attackSlowFraction!, debuffs.attackSlowDurationSec!)
  }
  if ((debuffs.armorShredFraction ?? 0) > 0 && (debuffs.armorShredDurationSec ?? 0) > 0) {
    timedStatuses.applyArmorShred(target.id, debuffs.armorShredFraction!, debuffs.armorShredDurationSec!)
  }
  if ((debuffs.finalTickStaggerSec ?? 0) > 0) {
    timedStatuses.applyStagger({ target, staggerSec: debuffs.finalTickStaggerSec! })
  }
}

export class WorldCombatConsumableTracker {
  private readonly cooldownUntilMs = new Map<string, number>()
  private activeCoating: ActiveBladeCoating | null = null
  private readonly activeVitalsOverTime: ActiveVitalOverTime[] = []
  private poisonImmuneUntilMs = 0
  private debuffImmuneUntilMs = 0

  reset(): void {
    this.cooldownUntilMs.clear()
    this.activeCoating = null
    this.activeVitalsOverTime.length = 0
    this.poisonImmuneUntilMs = 0
    this.debuffImmuneUntilMs = 0
  }

  isPoisonImmune(nowMs: number): boolean {
    return (Number.isFinite(nowMs) ? nowMs : 0) < Math.max(this.poisonImmuneUntilMs, this.debuffImmuneUntilMs)
  }

  isDebuffImmune(nowMs: number): boolean {
    return (Number.isFinite(nowMs) ? nowMs : 0) < this.debuffImmuneUntilMs
  }

  getCooldownRemainingSec(itemId: string, nowMs: number): number {
    const until = this.cooldownUntilMs.get(itemId) ?? 0
    return Math.max(0, Number(((until - nowMs) / 1_000).toFixed(2)))
  }

  getAllCooldownsRemainingSec(nowMs: number): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [id, until] of this.cooldownUntilMs.entries()) {
      if (until > nowMs) out[id] = Number(((until - nowMs) / 1_000).toFixed(2))
    }
    return out
  }

  getActiveCoatingSummary(): { readonly itemId: string; readonly remainingSec: number } | null {
    if (!this.activeCoating || this.activeCoating.remainingSec <= 0) return null
    return {
      itemId: this.activeCoating.outputItemId,
      remainingSec: Number(this.activeCoating.remainingSec.toFixed(2)),
    }
  }

  tick(dtSeconds: number, player: PlayerActorState | null, hitPipeline: CombatHitPipeline): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    if (this.activeCoating) {
      this.activeCoating.remainingSec -= dtSeconds
      if (this.activeCoating.remainingSec <= 0) this.activeCoating = null
    }
    if (!player || !player.combatEntity.alive) {
      this.activeVitalsOverTime.length = 0
      return
    }
    for (let i = this.activeVitalsOverTime.length - 1; i >= 0; i -= 1) {
      const entry = this.activeVitalsOverTime[i]!
      const stepSec = Math.min(dtSeconds, entry.remainingSec)
      if (stepSec > 0) {
        hitPipeline.vitals.applyRealtimeRegen(
          player.combatEntity,
          { hp: entry.hpPerSec * stepSec, mp: entry.mpPerSec * stepSec },
          entry.sourceId,
        )
      }
      entry.remainingSec -= dtSeconds
      if (entry.remainingSec <= 0) this.activeVitalsOverTime.splice(i, 1)
    }
  }

  onPlayerHitEnemy(input: {
    readonly target: WorldEnemyActor
    readonly playerEntity: CombatEntity
    readonly timedStatuses: WorldTimedStatusSystem
    readonly nowMs: number
  }): boolean {
    const coat = this.activeCoating
    if (!coat || coat.remainingSec <= 0) return false
    if (input.nowMs - coat.lastProcAtMs < coat.procIcdSec * 1_000 - 1e-3) return false
    coat.lastProcAtMs = input.nowMs
    applyPoisonToEnemy({
      target: input.target,
      playerEntity: input.playerEntity,
      timedStatuses: input.timedStatuses,
      dot: coat.dot,
      debuffs: coat.debuffs,
    })
    return true
  }

  useConsumable(input: {
    readonly recipe: AlchemyPoisonRecipeDef
    readonly player: PlayerActorState | null
    readonly enemies: readonly WorldEnemyActor[]
    readonly selectedTargetId: string | null
    readonly hitPipeline: CombatHitPipeline
    readonly timedStatuses: WorldTimedStatusSystem
    readonly originHealBonusPct: number
    readonly pxPerMeter?: number
    readonly nowMs: number
  }): CombatConsumableUseResult {
    const { recipe, player, nowMs } = input
    if (!player || !player.combatEntity.alive) return { ok: false, reason: 'player_not_alive' }
    const remCd = this.getCooldownRemainingSec(recipe.outputItemId, nowMs)
    if (remCd > 0) return { ok: false, reason: 'consumable_on_cooldown', cooldownRemainingSec: remCd }

    const eff = recipe.effect
    if (recipe.category === 'combat_poison') {
      return this.applyPoisonConsumable(input)
    }

    // Origin medicine recovery bonus (+15% for y_gia) is already applied to HP healing and HoT
    // inside EntityVitalsSystem via stats.healingEffectivenessPercent (UnitStatsModule -> assembledCombatAdapter).
    // Apply it here only to MP recovery so both HP and MP scale strictly 1.15x (never 1.3225x).
    const mpMedicineMult = 1 + Math.max(0, input.originHealBonusPct)
    const rawHp = (eff.hpRestoreFlat ?? 0) + player.combatEntity.maxHp * (eff.hpRestorePctMax ?? 0)
    const hpRestored =
      rawHp > 0
        ? input.hitPipeline.vitals.applyHealing(player.combatEntity, rawHp, 'healing', recipe.outputItemId)
        : 0
    const rawMp =
      ((eff.mpRestoreFlat ?? 0) + player.combatEntity.maxMp * (eff.mpRestorePctMax ?? 0)) * mpMedicineMult
    const mpRestored =
      rawMp > 0
        ? input.hitPipeline.vitals.applyRealtimeRegen(player.combatEntity, { mp: rawMp }, recipe.outputItemId).mp
        : 0

    const hotSec = eff.hotDurationSec ?? eff.buffDurationSec ?? 0
    const hpPerSec =
      (eff.hotPctMaxPerTurn ?? 0) > 0 ? (player.combatEntity.maxHp * eff.hotPctMaxPerTurn!) / 2.0 : 0
    const mpPerSec = (eff.mpRegenPerSec ?? 0) * mpMedicineMult
    if (hotSec > 0 && (hpPerSec > 0 || mpPerSec > 0)) {
      const existingIdx = this.activeVitalsOverTime.findIndex((e) => e.sourceId === recipe.outputItemId)
      if (existingIdx >= 0) this.activeVitalsOverTime.splice(existingIdx, 1)
      this.activeVitalsOverTime.push({ sourceId: recipe.outputItemId, remainingSec: hotSec, hpPerSec, mpPerSec })
    }

    const cleansedPlayer = this.applyConsumableCleanse(recipe, player, input.timedStatuses, input.hitPipeline)
    const buffApplied = this.applyConsumableBuffs(recipe, player, input.timedStatuses, nowMs)
    if ((eff.cooldownSec ?? 0) > 0) {
      this.cooldownUntilMs.set(recipe.outputItemId, nowMs + eff.cooldownSec! * 1_000)
    }
    return { ok: true, hpRestored, mpRestored, cleansedPlayer, buffApplied }
  }

  private applyConsumableCleanse(
    recipe: AlchemyPoisonRecipeDef,
    player: PlayerActorState,
    timedStatuses: WorldTimedStatusSystem,
    hitPipeline: CombatHitPipeline,
  ): boolean {
    const eff = recipe.effect
    if (eff.cleanseAllDebuffs) {
      timedStatuses.cleanseAllDebuffs(player.id, player.combatEntity, hitPipeline.vitals)
      return true
    }
    if (eff.cleanseAllPoisonsAndHealCut) {
      timedStatuses.cleansePoisonsAndHealCut(player.id)
      return true
    }
    if ((eff.cleanseDebuffCount ?? 0) > 0) {
      timedStatuses.cleanseDebuffsByCount(player.id, eff.cleanseDebuffCount!, player.combatEntity, hitPipeline.vitals)
      return true
    }
    return false
  }

  private applyConsumableBuffs(
    recipe: AlchemyPoisonRecipeDef,
    player: PlayerActorState,
    timedStatuses: WorldTimedStatusSystem,
    nowMs: number,
  ): boolean {
    const eff = recipe.effect
    let buffApplied = false
    if ((eff.poisonImmuneSec ?? 0) > 0) {
      this.poisonImmuneUntilMs = Math.max(this.poisonImmuneUntilMs, nowMs + eff.poisonImmuneSec! * 1_000)
      buffApplied = true
    }
    if ((eff.debuffImmuneSec ?? 0) > 0) {
      this.debuffImmuneUntilMs = Math.max(this.debuffImmuneUntilMs, nowMs + eff.debuffImmuneSec! * 1_000)
      buffApplied = true
    }
    const buffDurationSec = eff.buffDurationSec ?? eff.poisonImmuneSec ?? eff.debuffImmuneSec ?? 0
    const { modifiers, damageMultiplier } = buildTempStatModifiers(recipe)
    if (buffDurationSec > 0 && (modifiers.length > 0 || damageMultiplier > 1)) {
      timedStatuses.applyCasterTempBuff({
        casterId: player.id,
        buffId: `consumable_${recipe.outputItemId}`,
        durationSec: buffDurationSec,
        damageMultiplier,
        statModifiers: modifiers,
      })
      buffApplied = true
    }
    return buffApplied
  }

  private applyPoisonConsumable(input: {
    readonly recipe: AlchemyPoisonRecipeDef
    readonly player: PlayerActorState | null
    readonly enemies: readonly WorldEnemyActor[]
    readonly selectedTargetId: string | null
    readonly timedStatuses: WorldTimedStatusSystem
    readonly pxPerMeter?: number
    readonly nowMs: number
  }): CombatConsumableUseResult {
    const { recipe, player, enemies, selectedTargetId, timedStatuses, nowMs } = input
    if (!player) return { ok: false, reason: 'player_not_alive' }
    const eff = recipe.effect
    if (eff.deliveryMode === 'blade_coating' && eff.dot) {
      this.activeCoating = {
        outputItemId: recipe.outputItemId,
        remainingSec: Math.max(5, eff.coatingDurationSec ?? 45),
        procIcdSec: Math.max(0.25, eff.procIcdSec ?? 1.0),
        lastProcAtMs: nowMs - 10_000,
        dot: eff.dot,
        debuffs: eff.debuffs,
      }
      if ((eff.cooldownSec ?? 0) > 0) {
        this.cooldownUntilMs.set(recipe.outputItemId, nowMs + eff.cooldownSec! * 1_000)
      }
      return { ok: true, coatingApplied: true }
    }

    const pxPerMeter = input.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER
    const castRangePx = Math.max(120, (eff.castRangeMeters ?? 6.5) * pxPerMeter)
    const aoeRadiusPx = Math.max(80, (eff.aoeRadiusMeters ?? 2.5) * pxPerMeter)
    const living = enemies.filter((e) => e.combatEntity.alive && e.actorState !== 'dead')
    const primary =
      living.find((e) => e.id === selectedTargetId && distance2D(player.position, e.position) <= castRangePx) ??
      living
        .filter((e) => distance2D(player.position, e.position) <= castRangePx)
        .sort((a, b) => distance2D(player.position, a.position) - distance2D(player.position, b.position))[0] ??
      null
    if (!primary) return { ok: false, reason: 'no_poison_target_in_range' }

    const affected: string[] = []
    for (const enemy of living) {
      if (enemy.id === primary.id || distance2D(primary.position, enemy.position) <= aoeRadiusPx) {
        applyPoisonToEnemy({
          target: enemy,
          playerEntity: player.combatEntity,
          timedStatuses,
          dot: eff.dot,
          debuffs: eff.debuffs,
        })
        affected.push(enemy.id)
      }
    }
    if ((eff.cooldownSec ?? 0) > 0) {
      this.cooldownUntilMs.set(recipe.outputItemId, nowMs + eff.cooldownSec! * 1_000)
    }
    return { ok: true, affectedEnemyIds: affected }
  }
}
