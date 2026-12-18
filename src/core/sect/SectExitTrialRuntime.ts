// Declarative 3D Martial Sect Exit Trial state machine (Rule A13 pure: zero sectId branches).
// Routes all vitals mutations strictly through EntityVitalsSystem (including 7-way shared damage split).

import { buildV3EnemyResolvedStats } from '../combat/EnemyStatsV3'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity, ElementOrPhysical } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { asCombatEntityId, type ZoneId } from '../foundation/ids'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

export const SECT_EXIT_FORMATION_IDS = ['thap_bat_dong_nhan', 'chan_vo_that_tiet'] as const
export type SectExitFormationId = (typeof SECT_EXIT_FORMATION_IDS)[number]
export type SectExitTrialStatus = 'idle' | 'active' | 'victory' | 'defeat' | 'retreated'

export interface SectExitFormationDef {
  readonly formationId: SectExitFormationId
  readonly nameKey: string
  readonly descriptionKey: string
  readonly arenaZoneId: ZoneId
  readonly arenaCenter: { readonly x: number; readonly y: number }
  readonly formationRadiusPx: number
  readonly fixedRealmId: RealmId
  readonly fixedZoneTierIndex: number
  readonly waveCount: number
  readonly enemiesPerWave: number
  readonly sharedDamageLink: boolean
  readonly reflectRate: number
  readonly enemyTemplateId: string
  readonly enemyNameKey: string
  readonly spritePackId: string
  readonly element: ElementOrPhysical
  readonly weaponQualification: WeaponQualificationKey
  readonly formationSkillKitId: string
  readonly baseHpBonus: number
  readonly baseAttackPower: number
  readonly baseStatValue: number
}

export const SECT_EXIT_FORMATIONS: Readonly<Record<SectExitFormationId, SectExitFormationDef>> = {
  thap_bat_dong_nhan: {
    formationId: 'thap_bat_dong_nhan',
    nameKey: 'sectExit.formations.thap_bat_dong_nhan.name',
    descriptionKey: 'sectExit.formations.thap_bat_dong_nhan.desc',
    arenaZoneId: 'sect_tung_son_thieu_lam',
    arenaCenter: { x: 3588, y: 457 },
    formationRadiusPx: 145,
    fixedRealmId: 'innate',
    fixedZoneTierIndex: 1,
    waveCount: 3,
    enemiesPerWave: 6,
    sharedDamageLink: false,
    reflectRate: 0.25,
    enemyTemplateId: 'dong_nhan_la_han',
    enemyNameKey: 'sectExit.enemies.bronze_monk',
    spritePackId: 'mob_dong_nhan_la_han',
    element: 'metal',
    weaponQualification: 'spear_staff',
    formationSkillKitId: 'kit_formation_thap_bat_dong_nhan',
    baseHpBonus: 320,
    baseAttackPower: 42,
    baseStatValue: 18,
  },
  chan_vo_that_tiet: {
    formationId: 'chan_vo_that_tiet',
    nameKey: 'sectExit.formations.chan_vo_that_tiet.name',
    descriptionKey: 'sectExit.formations.chan_vo_that_tiet.desc',
    arenaZoneId: 'sect_vo_dang',
    arenaCenter: { x: 4830, y: 1568 },
    formationRadiusPx: 165,
    fixedRealmId: 'innate',
    fixedZoneTierIndex: 1,
    waveCount: 1,
    enemiesPerWave: 7,
    sharedDamageLink: true,
    reflectRate: 0.1,
    enemyTemplateId: 'vo_dang_that_tiet_kiem_khach',
    enemyNameKey: 'sectExit.enemies.wudang_swordsman',
    spritePackId: 'mob_vo_dang_that_tiet',
    element: 'earth',
    weaponQualification: 'sword',
    formationSkillKitId: 'kit_formation_chan_vo_that_tiet',
    baseHpBonus: 540,
    baseAttackPower: 46,
    baseStatValue: 20,
  },
}

const DEFAULT_FORMATION_BY_AFFILIATION: Readonly<Record<string, SectExitFormationId>> = {
  thieu_lam: 'thap_bat_dong_nhan',
  vo_dang: 'chan_vo_that_tiet',
}

export function resolveSectExitFormationId(affiliationKey: string | null | undefined): SectExitFormationId | null {
  return affiliationKey ? (DEFAULT_FORMATION_BY_AFFILIATION[affiliationKey] ?? null) : null
}

export interface SectExitEnemyUnit {
  readonly id: string; readonly waveIndex: number; readonly slotIndex: number
  readonly nameKey: string; readonly spritePackId: string
  readonly position: { readonly x: number; readonly y: number }; readonly entity: CombatEntity
}

export interface SectExitEnemySnapshot {
  readonly id: string; readonly waveIndex: number; readonly slotIndex: number
  readonly nameKey: string; readonly spritePackId: string
  readonly hp: number; readonly maxHp: number; readonly alive: boolean
  readonly x: number; readonly y: number
}

export interface SectExitTrialSnapshot {
  readonly status: SectExitTrialStatus
  readonly formationId: SectExitFormationId | null
  readonly nameKey: string | null
  readonly arenaZoneId: ZoneId | null
  readonly returnZoneId: ZoneId | null
  readonly currentWave: number
  readonly totalWaves: number
  readonly livingEnemyCount: number
  readonly totalEnemiesDefeated: number
  readonly totalFormationEnemies: number
  readonly sharedDamageLink: boolean
  readonly reflectRate: number
  readonly lawfulExitCleared: boolean
  readonly penaltySilver: number
  readonly staminaLost: number
  readonly enemies: readonly SectExitEnemySnapshot[]
  readonly startedAtMs: number
  readonly endedAtMs: number | null
}

export interface SectExitHitOutcome {
  readonly ok: boolean
  readonly reason?: 'trial_not_active' | 'invalid_target' | 'player_defeated' | 'invalid_damage'
  readonly sharedSplitApplied: boolean
  readonly affectedEntityIds: readonly string[]
  readonly perTargetDamage: number
  readonly totalEnemyHpDamage: number
  readonly reflectedDamage: number
  readonly waveAdvanced: boolean
  readonly status: SectExitTrialStatus
  readonly lawfulExitCleared: boolean
}

export interface SectExitStartInput {
  readonly formationId: SectExitFormationId
  readonly playerEntity: CombatEntity
  readonly previousZoneId: ZoneId
  readonly realmId?: RealmId
  readonly nowMs?: number
  readonly sectStateRecord?: Record<string, unknown>
}

function buildFormationEnemyEntity(def: SectExitFormationDef, waveIndex: number, slotIndex: number): CombatEntity {
  const tier = def.fixedZoneTierIndex
  const realmId: RealmId = def.fixedRealmId
  const realmIndex = getRealmTierIndex(realmId)
  const stats = buildV3EnemyResolvedStats({
    realmId,
    tier: 'elite',
    zoneTierIndex: tier,
    zoneId: def.arenaZoneId,
    element: def.element,
    archetypeRole: 'elite_champion',
    maxHpBonus: Math.round(def.baseHpBonus * 0.5 + waveIndex * 80),
  }).stats
  const id = `${def.formationId}_w${waveIndex + 1}_u${slotIndex + 1}`
  return {
    id: asCombatEntityId(id),
    templateId: def.enemyTemplateId,
    name: `${def.enemyTemplateId}_${waveIndex + 1}_${slotIndex + 1}`,
    type: 'enemy',
    baseStats: stats,
    stats,
    currentHp: stats.maxHp,
    maxHp: stats.maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: stats.maxEarthArmor,
    secondsSinceLastHitLanded: 99,
    realmIndex,
    zoneTierIndex: tier,
    alive: true,
    isElite: true,
  }
}

function spawnFormationWave(def: SectExitFormationDef, waveIndex: number): SectExitEnemyUnit[] {
  return Array.from({ length: def.enemiesPerWave }, (_, i) => {
    const angle = (i / Math.max(1, def.enemiesPerWave)) * Math.PI * 2 - Math.PI / 2
    const entity = buildFormationEnemyEntity(def, waveIndex, i)
    return {
      id: entity.id,
      waveIndex,
      slotIndex: i,
      nameKey: def.enemyNameKey,
      spritePackId: def.spritePackId,
      position: {
        x: Math.round(def.arenaCenter.x + Math.cos(angle) * def.formationRadiusPx),
        y: Math.round(def.arenaCenter.y + Math.sin(angle) * def.formationRadiusPx * 0.65),
      },
      entity,
    }
  })
}

export class SectExitTrialRuntime {
  private status: SectExitTrialStatus = 'idle'
  private formation: SectExitFormationDef | null = null
  private playerEntity: CombatEntity | null = null
  private sectStateRecord: Record<string, unknown> | null = null
  private returnZoneId: ZoneId | null = null
  private currentWaveIndex = 0
  private activeWaveUnits: SectExitEnemyUnit[] = []
  private totalEnemiesDefeated = 0
  private lawfulExitCleared = false
  private startedAtMs = 0
  private endedAtMs: number | null = null

  constructor(private readonly vitals: EntityVitalsSystem = new EntityVitalsSystem()) {}

  startTrial(input: SectExitStartInput): { readonly ok: boolean; readonly reason?: string } {
    const def = SECT_EXIT_FORMATIONS[input.formationId]
    if (!def) return { ok: false, reason: 'unknown_formation' }
    if (!input.playerEntity.alive || input.playerEntity.currentHp <= 0) return { ok: false, reason: 'player_not_alive' }
    this.formation = def
    this.playerEntity = input.playerEntity
    this.sectStateRecord = input.sectStateRecord ?? null
    this.returnZoneId = input.previousZoneId
    this.currentWaveIndex = 0
    this.totalEnemiesDefeated = 0
    this.lawfulExitCleared = false
    this.startedAtMs = Math.max(0, Math.trunc(input.nowMs ?? 0))
    this.endedAtMs = null
    this.status = 'active'
    this.activeWaveUnits = spawnFormationWave(def, 0)
    return { ok: true }
  }

  getActiveWaveEntities(): readonly CombatEntity[] {
    return this.activeWaveUnits.map((unit) => unit.entity)
  }

  getActiveWaveUnits(): readonly SectExitEnemyUnit[] {
    return this.activeWaveUnits
  }

  markPlayerDefeated(nowMs = 0): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly penaltySilver: number } {
    if (this.status !== 'active') return { ok: false, returnZoneId: this.returnZoneId, penaltySilver: 0 }
    this.status = 'defeat'
    this.activeWaveUnits = []
    this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    return { ok: true, returnZoneId: this.returnZoneId, penaltySilver: 0 }
  }

  applyPlayerHitToFormation(
    targetEnemyId: string,
    rawDamage: number,
    sourceId = 'player',
    nowMs = 0,
    options?: {
      readonly isPlayerInvulnerable?: boolean
      readonly minPlayerHp?: number
      readonly tryTriggerLethalGuard?: (player: CombatEntity) => boolean
    },
  ): SectExitHitOutcome {
    const fail = (reason: SectExitHitOutcome['reason']): SectExitHitOutcome => ({
      ok: false, reason, sharedSplitApplied: false, affectedEntityIds: [],
      perTargetDamage: 0, totalEnemyHpDamage: 0, reflectedDamage: 0,
      waveAdvanced: false, status: this.status, lawfulExitCleared: this.lawfulExitCleared,
    })
    if (this.status !== 'active' || !this.formation || !this.playerEntity) return fail('trial_not_active')
    if (!this.playerEntity.alive) return fail('player_defeated')
    const safeDamage = Number.isFinite(rawDamage) ? Math.max(0, rawDamage) : 0
    if (safeDamage <= 0) return fail('invalid_damage')
    const targetUnit = this.activeWaveUnits.find((u) => u.id === targetEnemyId && u.entity.alive)
    if (!targetUnit) return fail('invalid_target')

    const livingBefore = this.activeWaveUnits.filter((u) => u.entity.alive)
    const split = this.formation.sharedDamageLink
      ? this.vitals.applySharedGroupDamage(livingBefore.map((u) => u.entity), safeDamage, 'damage', sourceId)
      : null
    const totalEnemyHpDamage = split
      ? split.totalHpDamage
      : this.vitals.applyDirectDamage(targetUnit.entity, safeDamage, 'damage', sourceId)
    const perTargetDamage = split ? split.perTargetDamage : safeDamage
    const affectedEntityIds = split ? split.entries.map((e) => e.entityId) : [targetUnit.id]

    const livingAfter = this.activeWaveUnits.filter((u) => u.entity.alive).length
    this.totalEnemiesDefeated += Math.max(0, livingBefore.length - livingAfter)

    const rawReflect =
      !options?.isPlayerInvulnerable && this.formation.reflectRate > 0 && totalEnemyHpDamage > 0
        ? Math.max(1, Math.round(totalEnemyHpDamage * this.formation.reflectRate))
        : 0
    const reflectedAbsorb =
      rawReflect > 0
        ? this.vitals.resolveLandedHitAbsorbAndDamage(this.playerEntity, {
            incomingDamage: rawReflect,
            manaShieldFraction: 0,
            reason: 'reflection',
            sourceId: targetUnit.id,
            minTargetHp: options?.minPlayerHp ?? 0,
          })
        : null
    const reflectedDamage = reflectedAbsorb ? reflectedAbsorb.hpDamage : 0

    if (!this.playerEntity.alive) {
      options?.tryTriggerLethalGuard?.(this.playerEntity)
    }
    if (!this.playerEntity.alive) {
      this.status = 'defeat'
      this.activeWaveUnits = []
      this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
      return {
        ok: true, sharedSplitApplied: Boolean(split), affectedEntityIds, perTargetDamage,
        totalEnemyHpDamage, reflectedDamage, waveAdvanced: false, status: this.status, lawfulExitCleared: false,
      }
    }

    const waveAdvanced = this.handleWaveProgression(nowMs)
    return {
      ok: true, sharedSplitApplied: Boolean(split), affectedEntityIds, perTargetDamage,
      totalEnemyHpDamage, reflectedDamage, waveAdvanced, status: this.status, lawfulExitCleared: this.lawfulExitCleared,
    }
  }

  applyEnemyAttackOnPlayer(enemyId: string, rawDamage: number, nowMs = 0): {
    readonly ok: boolean
    readonly damageApplied: number
    readonly status: SectExitTrialStatus
  } {
    if (this.status !== 'active' || !this.playerEntity || !this.playerEntity.alive) {
      return { ok: false, damageApplied: 0, status: this.status }
    }
    const attacker = this.activeWaveUnits.find((u) => u.id === enemyId && u.entity.alive)
    if (!attacker) return { ok: false, damageApplied: 0, status: this.status }
    const damageApplied = this.vitals.applyDirectDamage(this.playerEntity, rawDamage, 'damage', attacker.id)
    if (!this.playerEntity.alive) {
      this.status = 'defeat'
      this.activeWaveUnits = []
      this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    }
    return { ok: true, damageApplied, status: this.status }
  }

  retreat(nowMs = 0): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly penaltySilver: number } {
    if (this.status === 'idle' || this.status === 'retreated') {
      return { ok: false, returnZoneId: this.returnZoneId, penaltySilver: 0 }
    }
    this.status = 'retreated'
    this.activeWaveUnits = []
    this.endedAtMs = this.endedAtMs ?? Math.max(this.startedAtMs, Math.trunc(nowMs))
    return { ok: true, returnZoneId: this.returnZoneId, penaltySilver: 0 }
  }

  recordZoneChanged(
    zoneId: ZoneId,
    nowMs = 0,
  ): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly penaltySilver: number } {
    if (this.status === 'idle' || this.status === 'retreated') {
      return { ok: false, returnZoneId: this.returnZoneId, penaltySilver: 0 }
    }
    const allowedZoneId = this.returnZoneId ?? this.formation?.arenaZoneId ?? null
    if (!allowedZoneId || zoneId !== allowedZoneId) {
      return this.retreat(nowMs)
    }
    return { ok: false, returnZoneId: this.returnZoneId, penaltySilver: 0 }
  }

  getSnapshot(): SectExitTrialSnapshot {
    const def = this.formation
    return {
      status: this.status,
      formationId: def?.formationId ?? null,
      nameKey: def?.nameKey ?? null,
      arenaZoneId: def?.arenaZoneId ?? null,
      returnZoneId: this.returnZoneId,
      currentWave: def ? this.currentWaveIndex + 1 : 0,
      totalWaves: def?.waveCount ?? 0,
      livingEnemyCount: this.activeWaveUnits.filter((u) => u.entity.alive).length,
      totalEnemiesDefeated: this.totalEnemiesDefeated,
      totalFormationEnemies: def ? def.waveCount * def.enemiesPerWave : 0,
      sharedDamageLink: def?.sharedDamageLink ?? false,
      reflectRate: def?.reflectRate ?? 0,
      lawfulExitCleared: this.lawfulExitCleared,
      penaltySilver: 0,
      staminaLost: 0,
      enemies: this.activeWaveUnits.map((u) => ({
        id: u.id, waveIndex: u.waveIndex, slotIndex: u.slotIndex, nameKey: u.nameKey,
        spritePackId: u.spritePackId, hp: u.entity.currentHp, maxHp: u.entity.maxHp,
        alive: u.entity.alive, x: u.position.x, y: u.position.y,
      })),
      startedAtMs: this.startedAtMs,
      endedAtMs: this.endedAtMs,
    }
  }

  private handleWaveProgression(nowMs: number): boolean {
    if (!this.formation || this.activeWaveUnits.some((u) => u.entity.alive)) return false
    if (this.currentWaveIndex + 1 < this.formation.waveCount) {
      this.currentWaveIndex += 1
      this.activeWaveUnits = spawnFormationWave(this.formation, this.currentWaveIndex)
      return true
    }
    this.status = 'victory'
    this.activeWaveUnits = []
    this.lawfulExitCleared = true
    this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    if (this.sectStateRecord) this.sectStateRecord.lawfulExitCleared = true
    return false
  }
}
