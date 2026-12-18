// Pure core live 3D ambush combat trial helper for Ky Ngo combat_wave encounters (Wave 6C #4B & Wave 6D #5A).
// Spawns 3 ambush attackers via WorldCombatRuntime.spawnDynamicEncounterWave,
// tracks victory / player defeat / zone flee, and hands off cleanly to KyNgo resolution.

import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import type { DynamicEncounterActorSpec } from '../world-combat/WorldCombatActivityBridge'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { KyNgoActiveSpawn, KyNgoStepId } from './KyNgoContracts'

export const KY_NGO_4B_AMBUSH_TAG = 'ky_ngo_4b' as const
export const KY_NGO_5A_AMBUSH_TAG = 'ky_ngo_5a' as const
export const KY_NGO_9D_BOSS_TAG = 'ky_ngo_9d' as const
export const KY_NGO_9D_BOSS_TEMPLATE_ID = 'boss_ky_ngo_9d_thai_huyen_phantom' as const

interface KyNgoAmbushWavePreset {
  readonly defaultTag: string
  readonly idSuffix: string
  readonly packId: string
  readonly templateId: string
  readonly nameKey: string
  readonly weaponQualification: 'sword' | 'saber'
  readonly count: number
  readonly fixedRealmId: RealmId
  readonly fixedZoneTierIndex: number
}

const KY_NGO_AMBUSH_PRESETS: Readonly<Record<string, KyNgoAmbushWavePreset>> = {
  [KY_NGO_4B_AMBUSH_TAG]: {
    defaultTag: KY_NGO_4B_AMBUSH_TAG,
    idSuffix: 'assassin',
    packId: 'mob_am_khi_thu_giang_ho',
    templateId: 'ky_ngo_4b_hac_y_sat_thu',
    nameKey: 'kyNgo.enemies.kn04bAssassin',
    weaponQualification: 'sword',
    count: 3,
    fixedRealmId: 'postnatal',
    fixedZoneTierIndex: 0,
  },
  [KY_NGO_5A_AMBUSH_TAG]: {
    defaultTag: KY_NGO_5A_AMBUSH_TAG,
    idSuffix: 'robber',
    packId: 'mob_dao_khach_giang_ho',
    templateId: 'ky_ngo_5a_dao_tac_doat_ban_ve',
    nameKey: 'kyNgo.enemies.kn05aRobber',
    weaponQualification: 'saber',
    count: 3,
    fixedRealmId: 'innate',
    fixedZoneTierIndex: 1,
  },
}

const KY_NGO_AMBUSH_RING_RADIUS_PX = 108

export interface KyNgoCombatTrialSnapshot {
  readonly spawnId: string
  readonly stepId: KyNgoStepId
  readonly choiceId: string
  readonly dynamicTag: string
  readonly zoneId: ZoneId
  readonly totalEnemies: number
  readonly remainingEnemies: number
  readonly status: 'active' | 'victory' | 'defeat' | 'fled'
  readonly startedAtMs: number
}

export interface KyNgoCombatTrialSettlement {
  readonly spawnId: string
  readonly stepId: KyNgoStepId
  readonly choiceId: string
  readonly dynamicTag: string
  readonly result: 'victory' | 'defeat' | 'fled'
  readonly settledAtMs: number
}

interface InternalKyNgoCombatTrial {
  readonly spawnId: string
  readonly stepId: KyNgoStepId
  readonly choiceId: string
  readonly dynamicTag: string
  readonly zoneId: ZoneId
  readonly enemyIds: readonly string[]
  readonly remainingEnemyIds: Set<string>
  readonly startedAtMs: number
}

function buildAmbushRingPosition(anchor: WorldPoint, index: number, total: number): WorldPoint {
  const angle = -Math.PI * 0.5 + (index / Math.max(1, total)) * Math.PI * 2
  return {
    x: Math.round(anchor.x + Math.cos(angle) * KY_NGO_AMBUSH_RING_RADIUS_PX),
    y: Math.round(anchor.y + Math.sin(angle) * KY_NGO_AMBUSH_RING_RADIUS_PX * 0.72),
  }
}

export interface BuildKyNgoAmbushWaveInput {
  readonly spawn: KyNgoActiveSpawn
  readonly zoneId: ZoneId
  readonly anchorPos: WorldPoint
  readonly playerRealmId?: RealmId
  readonly dynamicTag?: string
}

export function buildKyNgoAmbushWaveSpecs(
  input: BuildKyNgoAmbushWaveInput,
): readonly DynamicEncounterActorSpec[] {
  const tag = input.dynamicTag ?? KY_NGO_4B_AMBUSH_TAG
  const preset = KY_NGO_AMBUSH_PRESETS[tag] ?? KY_NGO_AMBUSH_PRESETS[KY_NGO_4B_AMBUSH_TAG]!
  const fixedRealmId = preset.fixedRealmId
  const realmIdx = getRealmTierIndex(fixedRealmId)
  const zoneTierIndex = preset.fixedZoneTierIndex
  const statScale = 1 + zoneTierIndex * 0.45
  const baseStats = {
    strength: Math.round(12 * statScale),
    dexterity: Math.round(14 * statScale),
    intelligence: Math.round(8 * statScale),
    attunement: Math.round(8 * statScale),
    vitality: Math.round(11 * statScale),
  }
  const specs: DynamicEncounterActorSpec[] = []
  for (let i = 0; i < preset.count; i += 1) {
    const id = `${tag}_${preset.idSuffix}_${i + 1}_${input.spawn.spawnId}`
    const combatEntity = createInitialCombatEntity({
      id,
      templateId: preset.templateId,
      name: preset.nameKey,
      type: 'enemy',
      baseStats,
      zoneTierIndex,
      realmIndex: realmIdx,
      realmId: fixedRealmId,
      tier: 'normal',
      element: 'metal',
      jx1Auras: [],
      isElite: false,
      hpBandFactor: 0.05,
      isStarterZoneBand: fixedRealmId === 'postnatal',
    })
    specs.push({
      id,
      tag,
      templateId: preset.templateId,
      displayName: preset.nameKey,
      spritePackId: preset.packId,
      nameKey: preset.nameKey,
      tier: 'normal',
      realmId: fixedRealmId,
      zoneId: input.zoneId,
      zoneTierIndex,
      element: 'metal',
      weaponQualification: preset.weaponQualification,
      attackStyle: 'melee',
      position: buildAmbushRingPosition(input.anchorPos, i, preset.count),
      attackRangePx: 74,
      aggroRadiusPx: 520,
      leashRadiusPx: 560,
      combatEntity,
      delegateDamageToActivityBridge: false,
    })
  }
  return specs
}

export function buildKyNgo4bAssassinWaveSpecs(
  input: BuildKyNgoAmbushWaveInput,
): readonly DynamicEncounterActorSpec[] {
  return buildKyNgoAmbushWaveSpecs({ ...input, dynamicTag: input.dynamicTag ?? KY_NGO_4B_AMBUSH_TAG })
}

export function buildKyNgo5aRobberWaveSpecs(
  input: BuildKyNgoAmbushWaveInput,
): readonly DynamicEncounterActorSpec[] {
  return buildKyNgoAmbushWaveSpecs({ ...input, dynamicTag: input.dynamicTag ?? KY_NGO_5A_AMBUSH_TAG })
}

// Wave 6G #9D: Live 2-phase Golden-Ink Stone Wall Phantom Boss on Dao Hiep Khach North Summit (fixed Grandmaster tier).
export function buildKyNgo9dBossSpec(input: BuildKyNgoAmbushWaveInput): DynamicEncounterActorSpec {
  const tag = input.dynamicTag ?? KY_NGO_9D_BOSS_TAG
  const fixedRealmId: RealmId = 'grandmaster'
  const realmIdx = getRealmTierIndex(fixedRealmId)
  const zoneTierIndex = 2
  const statScale = 1 + zoneTierIndex * 0.42
  const id = `${tag}_stone_phantom_${input.spawn.spawnId}`
  const combatEntity = createInitialCombatEntity({
    id,
    templateId: KY_NGO_9D_BOSS_TEMPLATE_ID,
    name: 'kyNgo.enemies.kn09dStonePhantom',
    type: 'enemy',
    baseStats: {
      strength: Math.round(18 * statScale),
      dexterity: Math.round(20 * statScale),
      intelligence: Math.round(14 * statScale),
      attunement: Math.round(16 * statScale),
      vitality: Math.round(20 * statScale),
    },
    zoneTierIndex,
    realmIndex: realmIdx,
    realmId: fixedRealmId,
    tier: 'boss',
    element: 'metal',
    jx1Auras: [],
    isElite: true,
    isBoss: true,
    hpBandFactor: 0.22,
    isStarterZoneBand: false,
  })
  return {
    id,
    tag,
    templateId: KY_NGO_9D_BOSS_TEMPLATE_ID,
    displayName: 'kyNgo.enemies.kn09dStonePhantom',
    spritePackId: 'boss_tam_ma_tong_su',
    nameKey: 'kyNgo.enemies.kn09dStonePhantom',
    tier: 'boss',
    realmId: fixedRealmId,
    zoneId: input.zoneId,
    zoneTierIndex,
    element: 'metal',
    weaponQualification: 'sword',
    attackStyle: 'melee',
    skillKitId: 'kit_boss_thai_huyen_phantom',
    phase2TelegraphKey: 'kyNgo.callouts.kn09dPhase2BaoKhi',
    position: {
      x: Math.round(input.anchorPos.x),
      y: Math.round(Math.max(460, input.anchorPos.y - 72)),
    },
    attackRangePx: 108,
    aggroRadiusPx: 720,
    leashRadiusPx: 760,
    combatEntity,
    delegateDamageToActivityBridge: false,
  }
}

export class KyNgoCombatTrialHelper {
  private active: InternalKyNgoCombatTrial | null = null
  private pendingSettlement: KyNgoCombatTrialSettlement | null = null

  public reset(): void {
    this.active = null
    this.pendingSettlement = null
  }

  public startTrial(input: {
    readonly spawn: KyNgoActiveSpawn
    readonly choiceId: string
    readonly dynamicTag: string
    readonly zoneId: ZoneId
    readonly specs: readonly DynamicEncounterActorSpec[]
    readonly nowMs: number
  }): KyNgoCombatTrialSnapshot {
    const enemyIds = input.specs.map((s) => s.id)
    this.pendingSettlement = null
    this.active = {
      spawnId: input.spawn.spawnId,
      stepId: input.spawn.stepId,
      choiceId: input.choiceId,
      dynamicTag: input.dynamicTag,
      zoneId: input.zoneId,
      enemyIds,
      remainingEnemyIds: new Set(enemyIds),
      startedAtMs: input.nowMs,
    }
    return this.getSnapshot()!
  }

  public getSnapshot(): KyNgoCombatTrialSnapshot | null {
    if (!this.active) return null
    return {
      spawnId: this.active.spawnId,
      stepId: this.active.stepId,
      choiceId: this.active.choiceId,
      dynamicTag: this.active.dynamicTag,
      zoneId: this.active.zoneId,
      totalEnemies: this.active.enemyIds.length,
      remainingEnemies: this.active.remainingEnemyIds.size,
      status: 'active',
      startedAtMs: this.active.startedAtMs,
    }
  }

  public isActive(): boolean {
    return this.active !== null
  }

  public getActiveDynamicTag(): string | null {
    return this.active?.dynamicTag ?? null
  }

  public recordEnemyDefeated(enemyId: string, dynamicTag: string | undefined, nowMs: number): KyNgoCombatTrialSettlement | null {
    if (!this.active) return null
    if (dynamicTag !== this.active.dynamicTag && !this.active.remainingEnemyIds.has(enemyId)) {
      return null
    }
    this.active.remainingEnemyIds.delete(enemyId)
    if (this.active.remainingEnemyIds.size > 0) return null
    return this.settle('victory', nowMs)
  }

  public reconcileNoLivingTaggedActors(nowMs: number): KyNgoCombatTrialSettlement | null {
    if (!this.active) return null
    return this.settle('victory', nowMs)
  }

  public recordPlayerDefeated(nowMs: number): KyNgoCombatTrialSettlement | null {
    if (!this.active) return null
    return this.settle('defeat', nowMs)
  }

  public recordZoneChanged(nextZoneId: ZoneId, nowMs: number): KyNgoCombatTrialSettlement | null {
    if (!this.active) return null
    if (nextZoneId === this.active.zoneId) return null
    return this.settle('fled', nowMs)
  }

  public recordFledTrial(nowMs: number): KyNgoCombatTrialSettlement | null {
    if (!this.active) return null
    return this.settle('fled', nowMs)
  }

  public consumePendingSettlement(): KyNgoCombatTrialSettlement | null {
    const res = this.pendingSettlement
    this.pendingSettlement = null
    return res
  }

  private settle(result: 'victory' | 'defeat' | 'fled', nowMs: number): KyNgoCombatTrialSettlement {
    const curr = this.active!
    this.active = null
    const settlement: KyNgoCombatTrialSettlement = {
      spawnId: curr.spawnId,
      stepId: curr.stepId,
      choiceId: curr.choiceId,
      dynamicTag: curr.dynamicTag,
      result,
      settledAtMs: nowMs,
    }
    this.pendingSettlement = settlement
    return settlement
  }
}
