// Declarative 3-stage 3D Bi Canh Arena state machine covering all 7 WUXIA_DUNGEONS_CATALOG domains.
// Enforces wave_1_elites -> wave_2_elites -> wave_3_boss (2-phase) -> victory/defeat/retreated,
// zero Stamina lost on defeat/retreat, and unaligned Tan Tu scroll drops on Innate/Grandmaster+.

import { WUXIA_DUNGEONS_BY_ID, WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { XINFA_SCROLL_CATALOG_V3 } from '../../data/xinfa/xinfaCatalogV3'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import { buildV3EnemyResolvedStats } from '../combat/EnemyStatsV3'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity, ElementOrPhysical } from '../contracts/combat'
import type { DungeonDef, DungeonRewardSlice, Jx1AuraAffixId, PendingBattleRewardOffer } from '../contracts/dungeonReward'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldEnemyTier } from '../contracts/worldRuntime'
import { asCombatEntityId, type ZoneId } from '../foundation/ids'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import {
  getDungeonInstanceZoneId,
  isDungeonInstanceZoneId,
  resolveDungeonWaveEnemyPositions,
} from '../world/dungeonInstanceZones'
import { computeDungeonBossHpMultiplier } from './DungeonPolicyV3'
import { abandonDungeonRun, completeDungeonRun } from './DungeonSystem'
import { isRewardQueueFull } from '../reward/ClaimResourcePool'

export const DUNGEON_ARENA_STAGES = [
  'idle', 'wave_1_elites', 'wave_2_elites', 'wave_3_boss', 'victory', 'defeat', 'retreated',
] as const
export type DungeonArenaStage = (typeof DUNGEON_ARENA_STAGES)[number]
export type DungeonBossPhase = 1 | 2

export interface DungeonArenaBlueprint {
  readonly dungeonId: string
  readonly element: ElementOrPhysical
  readonly wave1EliteCount: number
  readonly wave1NormalCount: number
  readonly wave2EliteCount: number
  readonly wave2NormalCount: number
  readonly eliteTemplateId: string
  readonly eliteNameKey: string
  readonly eliteSpritePackId: string
  readonly eliteWeapon: WeaponQualificationKey
  readonly eliteAttackStyle: 'melee' | 'ranged'
  readonly eliteAura: Jx1AuraAffixId
  readonly eliteSkillKitId: string
  readonly bossTemplateId: string
  readonly bossNameKey: string
  readonly bossSpritePackId: string
  readonly bossWeapon: WeaponQualificationKey
  readonly bossAttackStyle: 'melee' | 'ranged'
  readonly bossJx1Auras: readonly Jx1AuraAffixId[]
  readonly bossSkillKitId: string
  readonly bossPhase2ThresholdRatio: number
  readonly bossPhase2DamageMultiplier: number
  readonly bossPhase2TelegraphKey: string
  readonly tanTuScrollDropChance: number
}

function makeBlueprint(input: {
  readonly dungeonId: string; readonly element: ElementOrPhysical
  readonly eliteKey: string; readonly phase2Key: string; readonly bossPhase2DamageMultiplier: number
  readonly tanTuScrollDropChance: number; readonly eliteSpritePackId: string; readonly eliteTemplateId: string
  readonly eliteWeapon: WeaponQualificationKey; readonly eliteAttackStyle: 'melee' | 'ranged'
  readonly eliteAura: Jx1AuraAffixId; readonly eliteSkillKitId: string
  readonly bossTemplateId: string; readonly bossWeapon: WeaponQualificationKey
  readonly bossAttackStyle: 'melee' | 'ranged'; readonly bossJx1Auras: readonly Jx1AuraAffixId[]
  readonly bossSkillKitId: string
  readonly wave1EliteCount?: number; readonly wave1NormalCount?: number
  readonly wave2EliteCount?: number; readonly wave2NormalCount?: number
}): DungeonArenaBlueprint {
  return {
    dungeonId: input.dungeonId, element: input.element,
    wave1EliteCount: input.wave1EliteCount ?? 1,
    wave1NormalCount: input.wave1NormalCount ?? 3,
    wave2EliteCount: input.wave2EliteCount ?? 1,
    wave2NormalCount: input.wave2NormalCount ?? 4,
    eliteTemplateId: input.eliteTemplateId, eliteNameKey: `dungeonArena.enemies.${input.eliteKey}`,
    eliteSpritePackId: input.eliteSpritePackId, eliteWeapon: input.eliteWeapon,
    eliteAttackStyle: input.eliteAttackStyle, eliteAura: input.eliteAura, eliteSkillKitId: input.eliteSkillKitId,
    bossTemplateId: input.bossTemplateId, bossNameKey: `dungeonArena.bosses.${input.dungeonId}`,
    bossSpritePackId: input.bossTemplateId, bossWeapon: input.bossWeapon,
    bossAttackStyle: input.bossAttackStyle, bossJx1Auras: input.bossJx1Auras, bossSkillKitId: input.bossSkillKitId,
    bossPhase2ThresholdRatio: 0.5, bossPhase2DamageMultiplier: input.bossPhase2DamageMultiplier,
    bossPhase2TelegraphKey: `dungeonArena.phase2.${input.phase2Key}`, tanTuScrollDropChance: input.tanTuScrollDropChance,
  }
}

export const DUNGEON_ARENA_BLUEPRINTS: Readonly<Record<string, DungeonArenaBlueprint>> = {
  dungeon_tang_kinh_cac: makeBlueprint({
    dungeonId: 'dungeon_tang_kinh_cac', element: 'metal', eliteKey: 'guardian_monk', phase2Key: 'sutra_fury',
    bossPhase2DamageMultiplier: 1.25, tanTuScrollDropChance: 0, eliteTemplateId: 'son_tac_bc003',
    eliteSpritePackId: 'crowd_thieu_lam_de_tu', eliteWeapon: 'spear_staff', eliteAttackStyle: 'melee',
    eliteAura: 'thiet_huyet', eliteSkillKitId: 'kit_elite_melee',
    bossTemplateId: 'boss_ho_kinh_kim_cang', bossWeapon: 'spear_staff', bossAttackStyle: 'melee',
    bossJx1Auras: ['thiet_huyet'], bossSkillKitId: 'kit_boss_ho_kinh_kim_cang',
    wave1EliteCount: 0, wave1NormalCount: 2, wave2EliteCount: 1, wave2NormalCount: 2,
  }),
  dungeon_huyet_tri_luyen_cot: makeBlueprint({
    dungeonId: 'dungeon_huyet_tri_luyen_cot', element: 'fire', eliteKey: 'blood_forger', phase2Key: 'crimson_boil',
    bossPhase2DamageMultiplier: 1.3, tanTuScrollDropChance: 0, eliteTemplateId: 'vo_tac_son_lam',
    eliteSpritePackId: 'mob_ta_giao_do', eliteWeapon: 'saber', eliteAttackStyle: 'melee',
    eliteAura: 'cuong_bao', eliteSkillKitId: 'kit_elite_melee',
    bossTemplateId: 'boss_huyet_cot_ma_quan', bossWeapon: 'saber', bossAttackStyle: 'melee',
    bossJx1Auras: ['cuong_bao'], bossSkillKitId: 'kit_boss_huyet_cot_ma_quan',
  }),
  dungeon_co_lo_ren: makeBlueprint({
    dungeonId: 'dungeon_co_lo_ren', element: 'fire', eliteKey: 'forge_warden', phase2Key: 'molten_anvil',
    bossPhase2DamageMultiplier: 1.3, tanTuScrollDropChance: 0.25, eliteTemplateId: 'dao_khach_giang_ho',
    eliteSpritePackId: 'mob_co_lo_ho_ve', eliteWeapon: 'spear_staff', eliteAttackStyle: 'melee',
    eliteAura: 'thiet_huyet', eliteSkillKitId: 'kit_elite_melee',
    bossTemplateId: 'boss_xich_thiet_lo_chu', bossWeapon: 'spear_staff', bossAttackStyle: 'melee',
    bossJx1Auras: ['thiet_huyet', 'phan_chan'], bossSkillKitId: 'kit_boss_xich_thiet_lo_chu',
  }),
  dungeon_duoc_vuong_coc: makeBlueprint({
    dungeonId: 'dungeon_duoc_vuong_coc', element: 'wood', eliteKey: 'venom_alchemist', phase2Key: 'miasma_surge',
    bossPhase2DamageMultiplier: 1.3, tanTuScrollDropChance: 0.25, eliteTemplateId: 'doc_su_mieu_cuong',
    eliteSpritePackId: 'mob_doc_su_mieu_cuong', eliteWeapon: 'hidden_flute', eliteAttackStyle: 'ranged',
    eliteAura: 'doc_vu', eliteSkillKitId: 'kit_elite_poison',
    bossTemplateId: 'boss_van_doc_duoc_vuong', bossWeapon: 'hidden_flute', bossAttackStyle: 'ranged',
    bossJx1Auras: ['doc_vu'], bossSkillKitId: 'kit_boss_van_doc_duoc_vuong',
  }),
  dungeon_tu_bao_son_trang: makeBlueprint({
    dungeonId: 'dungeon_tu_bao_son_trang', element: 'metal', eliteKey: 'manor_blade', phase2Key: 'golden_vault',
    bossPhase2DamageMultiplier: 1.35, tanTuScrollDropChance: 0.35, eliteTemplateId: 'tinh_anh_thiet_huyet',
    eliteSpritePackId: 'mob_tinh_anh_thiet_huyet', eliteWeapon: 'dual_dagger', eliteAttackStyle: 'ranged',
    eliteAura: 'tat_phong', eliteSkillKitId: 'kit_elite_ranged',
    bossTemplateId: 'boss_tu_bao_trang_chu', bossWeapon: 'dual_dagger', bossAttackStyle: 'ranged',
    bossJx1Auras: ['tat_phong', 'ho_khang'], bossSkillKitId: 'kit_boss_tu_bao_trang_chu',
  }),
  dungeon_vo_lam_loi_dai_tuan: makeBlueprint({
    dungeonId: 'dungeon_vo_lam_loi_dai_tuan', element: 'earth', eliteKey: 'arena_champion', phase2Key: 'grandmaster_aura',
    bossPhase2DamageMultiplier: 1.35, tanTuScrollDropChance: 0.35, eliteTemplateId: 'vo_tac_son_lam',
    eliteSpritePackId: 'mob_vo_tac_son_lam', eliteWeapon: 'fist', eliteAttackStyle: 'melee',
    eliteAura: 'tat_phong', eliteSkillKitId: 'kit_elite_melee',
    bossTemplateId: 'boss_vo_lam_loi_chu', bossWeapon: 'fist', bossAttackStyle: 'melee',
    bossJx1Auras: ['tat_phong', 'cuong_bao'], bossSkillKitId: 'kit_boss_vo_lam_loi_chu',
  }),
  dungeon_tu_tuong_dai_boss: makeBlueprint({
    dungeonId: 'dungeon_tu_tuong_dai_boss', element: 'water', eliteKey: 'four_symbols_guard', phase2Key: 'four_symbols_eclipse',
    bossPhase2DamageMultiplier: 1.6, tanTuScrollDropChance: 0.35, eliteTemplateId: 'thuong_khach_quan_dao',
    eliteSpritePackId: 'mob_co_lo_ho_ve', eliteWeapon: 'sword', eliteAttackStyle: 'melee',
    eliteAura: 'ho_khang', eliteSkillKitId: 'kit_elite_melee',
    bossTemplateId: 'boss_tu_tuong_co_ton', bossWeapon: 'sword', bossAttackStyle: 'ranged',
    bossJx1Auras: ['ho_khang', 'cuong_bao'], bossSkillKitId: 'kit_boss_tu_tuong_co_ton',
  }),
}

export const UNALIGNED_TAN_TU_SCROLL_POOL: readonly string[] = XINFA_SCROLL_CATALOG_V3.filter(
  (scroll) =>
    !scroll.sectExclusive &&
    scroll.tier >= 3 &&
    !KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scroll.scrollId),
).map((scroll) => scroll.scrollId)

export interface DungeonArenaUnit {
  readonly id: string
  readonly nameKey: string
  readonly spritePackId: string
  readonly isBoss: boolean
  readonly tier: WorldEnemyTier
  readonly element: ElementOrPhysical
  readonly weaponQualification: WeaponQualificationKey
  readonly attackStyle: 'melee' | 'ranged'
  readonly jx1Auras: readonly Jx1AuraAffixId[]
  readonly skillKitId?: string
  readonly maxBreakGauge: number
  readonly phase2TelegraphKey?: string
  readonly phase2DamageMultiplier?: number
  readonly position: { readonly x: number; readonly y: number }
  readonly entity: CombatEntity
}

export interface DungeonArenaEnemySnapshot {
  readonly id: string
  readonly nameKey: string
  readonly spritePackId: string
  readonly isBoss: boolean
  readonly hp: number
  readonly maxHp: number
  readonly alive: boolean
  readonly x: number
  readonly y: number
}

export interface DungeonArenaSnapshot {
  readonly dungeonId: string | null
  readonly dungeonNameKey: string | null
  readonly stage: DungeonArenaStage
  readonly stageIndex: number
  readonly totalStages: number
  readonly bossPhase: DungeonBossPhase | null
  readonly bossPhase2TelegraphKey: string | null
  readonly bossDamageMultiplier: number
  readonly bossNameKey: string | null
  readonly bossHp: number
  readonly bossMaxHp: number
  readonly livingEnemyCount: number
  readonly totalWaveEnemyCount: number
  readonly totalDamageDealt: number
  readonly chestClaimUnlocked: boolean
  readonly bonusTanTuScrollId: string | null
  readonly rewardOfferId: string | null
  readonly staminaLost: number
  readonly arenaZoneId: ZoneId | null
  readonly previousZoneId: ZoneId | null
  readonly previousPosition: WorldPoint | null
  readonly enemies: readonly DungeonArenaEnemySnapshot[]
  readonly startedAtMs: number
  readonly endedAtMs: number | null
}

export interface DungeonArenaEnterInput {
  readonly dungeonId: string
  readonly playerEntity: CombatEntity
  readonly playerRealmId?: RealmId
  readonly partySize?: number
  readonly previousZoneId: ZoneId
  readonly previousPosition?: WorldPoint
  readonly nowMs?: number
  readonly dungeonSlice?: DungeonRewardSlice
  readonly ownedScrollIds?: readonly string[]
  readonly rng?: () => number
}

export interface DungeonHitOutcome {
  readonly ok: boolean
  readonly reason?: 'arena_not_active' | 'invalid_target' | 'invalid_damage'
  readonly hpDamage: number
  readonly stageAdvanced: boolean
  readonly bossPhaseTransitioned: boolean
  readonly bossPhase2TelegraphKey?: string | null
  readonly stage: DungeonArenaStage
  readonly bossPhase: DungeonBossPhase | null
  readonly chestClaimUnlocked: boolean
  readonly bonusTanTuScrollId: string | null
  readonly rewardOffer?: PendingBattleRewardOffer
}

function buildArenaEnemyEntity(
  id: string, templateId: string, element: ElementOrPhysical, zoneTierIndex: number, tier: WorldEnemyTier, jx1Auras: readonly Jx1AuraAffixId[],
  hpMultiplier = 1,
): { readonly entity: CombatEntity; readonly maxBreakGauge: number } {
  const safeTier = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(zoneTierIndex)))
  const realmId: RealmId = REALM_IDS[safeTier] ?? 'postnatal'
  const isBoss = tier === 'boss'
  const isElite = tier === 'elite' || tier === 'leader'
  const profile = buildV3EnemyResolvedStats({
    realmId,
    tier,
    zoneTierIndex: safeTier,
    element,
    jx1Auras,
    archetypeRole: isBoss ? 'world_boss' : isElite ? 'elite_champion' : 'melee_bruiser',
  })
  const scaledMaxHp = hpMultiplier > 1 ? Math.max(1, Math.round(profile.stats.maxHp * hpMultiplier)) : profile.stats.maxHp
  const stats = scaledMaxHp === profile.stats.maxHp ? profile.stats : { ...profile.stats, maxHp: scaledMaxHp }
  return {
    maxBreakGauge: profile.maxBreakGauge,
    entity: {
      id: asCombatEntityId(id), templateId, name: id, type: 'enemy', baseStats: stats, stats,
      currentHp: stats.maxHp, maxHp: stats.maxHp, currentMp: stats.maxMp, maxMp: stats.maxMp,
      currentWard: 0, currentEarthArmor: 0, maxEarthArmor: stats.maxEarthArmor,
      secondsSinceLastHitLanded: 99, realmIndex: safeTier, zoneTierIndex: safeTier, alive: true, isElite, isBoss,
    },
  }
}

function spawnStageUnits(
  dungeon: DungeonDef,
  bp: DungeonArenaBlueprint,
  stage: 'wave_1_elites' | 'wave_2_elites' | 'wave_3_boss',
  partySize = 1,
): DungeonArenaUnit[] {
  if (stage === 'wave_3_boss') {
    const id = `${dungeon.dungeonId}_boss`
    const hpMult = computeDungeonBossHpMultiplier({ worldMode: partySize > 1 ? 'coop_instance' : 'solo', humanPlayerCount: partySize })
    const built = buildArenaEnemyEntity(id, bp.bossTemplateId, bp.element, dungeon.zoneTierIndex, 'boss', bp.bossJx1Auras, hpMult)
    const bossPos = resolveDungeonWaveEnemyPositions(dungeon.dungeonId, 1)[0] ?? { x: 2400, y: 1290 }
    return [{
      id, nameKey: bp.bossNameKey, spritePackId: bp.bossSpritePackId, isBoss: true, tier: 'boss',
      element: bp.element, weaponQualification: bp.bossWeapon, attackStyle: bp.bossAttackStyle,
      jx1Auras: bp.bossJx1Auras, skillKitId: bp.bossSkillKitId, maxBreakGauge: built.maxBreakGauge,
      phase2TelegraphKey: bp.bossPhase2TelegraphKey,
      phase2DamageMultiplier: bp.bossPhase2DamageMultiplier,
      position: bossPos,
      entity: built.entity,
    }]
  }
  const eliteCount = stage === 'wave_1_elites' ? bp.wave1EliteCount : bp.wave2EliteCount
  const normalCount = stage === 'wave_1_elites' ? bp.wave1NormalCount : bp.wave2NormalCount
  const totalCount = eliteCount + normalCount
  const tag = stage === 'wave_1_elites' ? 'w1' : 'w2'
  const wavePositions = resolveDungeonWaveEnemyPositions(dungeon.dungeonId, totalCount)
  const hpMult = computeDungeonBossHpMultiplier({
    worldMode: partySize > 1 ? 'coop_instance' : 'solo',
    humanPlayerCount: partySize,
  })
  return Array.from({ length: totalCount }, (_, i) => {
    const isCaptain = i < eliteCount
    const tier: WorldEnemyTier = isCaptain ? 'elite' : 'normal'
    const auras: readonly Jx1AuraAffixId[] = isCaptain ? [bp.eliteAura] : []
    const id = `${dungeon.dungeonId}_${tag}_${isCaptain ? 'e' : 'n'}${i + 1}`
    const built = buildArenaEnemyEntity(id, bp.eliteTemplateId, bp.element, dungeon.zoneTierIndex, tier, auras, hpMult)
    return {
      id, nameKey: bp.eliteNameKey, spritePackId: bp.eliteSpritePackId, isBoss: false, tier,
      element: bp.element, weaponQualification: bp.eliteWeapon, attackStyle: bp.eliteAttackStyle,
      jx1Auras: auras, ...(isCaptain ? { skillKitId: bp.eliteSkillKitId } : {}), maxBreakGauge: built.maxBreakGauge,
      position: wavePositions[i] ?? { x: 2400, y: 1290 },
      entity: built.entity,
    }
  })
}

export function rollUnalignedTanTuScrollsForClaim(input: {
  readonly dungeonId: string
  readonly tier: 1 | 2 | 3
  readonly ownedScrollIds: readonly string[]
  readonly rng?: () => number
}): readonly string[] {
  const chance = DUNGEON_ARENA_BLUEPRINTS[input.dungeonId]?.tanTuScrollDropChance ?? 0
  if (chance <= 0 || UNALIGNED_TAN_TU_SCROLL_POOL.length === 0) return []
  const owned = new Set(input.ownedScrollIds)
  const unowned = UNALIGNED_TAN_TU_SCROLL_POOL.filter((id) => !owned.has(id))
  if (unowned.length === 0) return []
  const rng = input.rng ?? Math.random
  const trials = Math.max(1, Math.min(3, Math.trunc(input.tier)))
  const found: string[] = []
  for (let i = 0; i < trials && unowned.length > 0; i += 1) {
    const raw = rng()
    const unit = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.5
    if (unit < chance) {
      const pickRaw = rng()
      const pickUnit = Number.isFinite(pickRaw) ? Math.max(0, Math.min(0.999999, pickRaw)) : 0
      const [picked] = unowned.splice(Math.min(unowned.length - 1, Math.floor(pickUnit * unowned.length)), 1)
      if (picked) found.push(picked)
    }
  }
  return found
}

function stageToIndex(stage: DungeonArenaStage): number {
  if (stage === 'wave_1_elites') return 1
  if (stage === 'wave_2_elites') return 2
  return stage === 'wave_3_boss' || stage === 'victory' ? 3 : 0
}

export function listAllDungeonArenaBlueprints(): readonly DungeonArenaBlueprint[] {
  return WUXIA_DUNGEONS_CATALOG.map((d) => DUNGEON_ARENA_BLUEPRINTS[d.dungeonId]!).filter(Boolean)
}

export class DungeonArenaRuntime {
  private dungeon: DungeonDef | null = null
  private blueprint: DungeonArenaBlueprint | null = null
  private playerEntity: CombatEntity | null = null
  private dungeonSlice: DungeonRewardSlice | null = null
  private ownedScrollIds: readonly string[] = []
  private partySize = 1
  private rng: () => number = Math.random
  private stage: DungeonArenaStage = 'idle'
  private bossPhase: DungeonBossPhase | null = null
  private activeUnits: DungeonArenaUnit[] = []
  private totalDamageDealt = 0
  private chestClaimUnlocked = false
  private bonusTanTuScrollId: string | null = null
  private rewardOfferId: string | null = null
  private arenaZoneId: ZoneId | null = null
  private previousZoneId: ZoneId | null = null
  private previousPosition: WorldPoint | null = null
  private startedAtMs = 0
  private endedAtMs: number | null = null

  constructor(private readonly vitals: EntityVitalsSystem = new EntityVitalsSystem()) {}

  enterArena(input: DungeonArenaEnterInput): { readonly ok: boolean; readonly reason?: string } {
    if (this.isCombatStage()) return { ok: false, reason: 'dungeon_already_active' }
    const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
    const blueprint = DUNGEON_ARENA_BLUEPRINTS[input.dungeonId]
    if (!dungeon || !blueprint) return { ok: false, reason: 'unknown_dungeon' }
    if (input.dungeonSlice && isRewardQueueFull(input.dungeonSlice, input.nowMs ?? 0)) return { ok: false, reason: 'reward_queue_full' }
    if (!input.playerEntity.alive || input.playerEntity.currentHp <= 0) return { ok: false, reason: 'player_not_alive' }
    this.dungeon = dungeon
    this.blueprint = blueprint
    this.playerEntity = input.playerEntity
    this.dungeonSlice = input.dungeonSlice ?? null
    this.ownedScrollIds = input.ownedScrollIds ?? []
    this.partySize = Math.max(1, Math.trunc(input.partySize ?? 1))
    this.rng = input.rng ?? Math.random
    this.stage = 'wave_1_elites'
    this.bossPhase = null
    this.totalDamageDealt = 0
    this.chestClaimUnlocked = false
    this.bonusTanTuScrollId = null
    this.rewardOfferId = null
    this.arenaZoneId = getDungeonInstanceZoneId(dungeon.dungeonId)
    if (!isDungeonInstanceZoneId(input.previousZoneId)) {
      this.previousZoneId = input.previousZoneId
      this.previousPosition = input.previousPosition ? { x: input.previousPosition.x, y: input.previousPosition.y } : null
    } else if (!this.previousZoneId || isDungeonInstanceZoneId(this.previousZoneId)) {
      this.previousZoneId = 'tieu_vien_gia_vien'
      this.previousPosition = null
    }
    this.startedAtMs = Math.max(0, Math.trunc(input.nowMs ?? 0))
    this.endedAtMs = null
    this.activeUnits = spawnStageUnits(dungeon, blueprint, 'wave_1_elites', this.partySize)
    if (this.dungeonSlice) this.dungeonSlice.activeDungeonId = dungeon.dungeonId
    return { ok: true }
  }

  getActiveEntities(): readonly CombatEntity[] {
    return this.activeUnits.map((u) => u.entity)
  }

  getActiveUnits(): readonly DungeonArenaUnit[] {
    return this.activeUnits
  }

  markPlayerDefeated(nowMs = 0): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly staminaLost: number } {
    if (!this.isCombatStage()) return { ok: false, returnZoneId: this.previousZoneId, staminaLost: 0 }
    this.stage = 'defeat'
    this.activeUnits = []
    this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    if (this.dungeonSlice) abandonDungeonRun({ dungeonSlice: this.dungeonSlice })
    return { ok: true, returnZoneId: this.previousZoneId, staminaLost: 0 }
  }

  applyPlayerDamageToEnemy(enemyId: string, rawDamage: number, sourceId = 'player', nowMs = 0): DungeonHitOutcome {
    const fail = (reason: DungeonHitOutcome['reason']): DungeonHitOutcome => ({
      ok: false, reason, hpDamage: 0, stageAdvanced: false, bossPhaseTransitioned: false,
      stage: this.stage, bossPhase: this.bossPhase, chestClaimUnlocked: this.chestClaimUnlocked,
      bonusTanTuScrollId: this.bonusTanTuScrollId,
    })
    if (!this.isCombatStage() || !this.dungeon || !this.blueprint) return fail('arena_not_active')
    const safeDmg = Number.isFinite(rawDamage) ? Math.max(0, rawDamage) : 0
    if (safeDmg <= 0) return fail('invalid_damage')
    const unit = this.activeUnits.find((u) => u.id === enemyId && u.entity.alive)
    if (!unit) return fail('invalid_target')

    const hpDamage = this.vitals.applyDirectDamage(unit.entity, safeDmg, 'damage', sourceId)
    this.totalDamageDealt += hpDamage

    let bossPhaseTransitioned = false
    if (this.stage === 'wave_3_boss' && unit.isBoss && unit.entity.alive && this.bossPhase === 1) {
      if (unit.entity.currentHp / Math.max(1, unit.entity.maxHp) <= this.blueprint.bossPhase2ThresholdRatio) {
        this.bossPhase = 2
        bossPhaseTransitioned = true
      }
    }

    const prog = this.advanceStageIfCleared(nowMs)
    return {
      ok: true, hpDamage, stageAdvanced: prog.stageAdvanced, bossPhaseTransitioned,
      ...(bossPhaseTransitioned ? { bossPhase2TelegraphKey: this.blueprint.bossPhase2TelegraphKey } : {}),
      stage: this.stage, bossPhase: this.bossPhase, chestClaimUnlocked: this.chestClaimUnlocked,
      bonusTanTuScrollId: this.bonusTanTuScrollId, ...(prog.rewardOffer ? { rewardOffer: prog.rewardOffer } : {}),
    }
  }

  applyEnemyDamageToPlayer(enemyId: string, rawDamage: number, nowMs = 0): {
    readonly ok: boolean; readonly damageApplied: number; readonly stage: DungeonArenaStage
    readonly returnZoneId: ZoneId | null; readonly staminaLost: number
  } {
    if (!this.isCombatStage() || !this.playerEntity || !this.playerEntity.alive) {
      return { ok: false, damageApplied: 0, stage: this.stage, returnZoneId: this.previousZoneId, staminaLost: 0 }
    }
    const attacker = this.activeUnits.find((u) => u.id === enemyId && u.entity.alive)
    if (!attacker) return { ok: false, damageApplied: 0, stage: this.stage, returnZoneId: this.previousZoneId, staminaLost: 0 }
    const mult = attacker.isBoss && this.bossPhase === 2 ? (this.blueprint?.bossPhase2DamageMultiplier ?? 1) : 1
    const damageApplied = this.vitals.applyDirectDamage(this.playerEntity, Math.max(1, Math.round(rawDamage * mult)), 'damage', attacker.id)
    if (!this.playerEntity.alive) {
      this.stage = 'defeat'
      this.activeUnits = []
      this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
      if (this.dungeonSlice) abandonDungeonRun({ dungeonSlice: this.dungeonSlice })
    }
    return { ok: true, damageApplied, stage: this.stage, returnZoneId: this.stage === 'defeat' ? this.previousZoneId : null, staminaLost: 0 }
  }

  retreatFromArena(nowMs = 0): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly staminaLost: number } {
    if (this.stage === 'idle' || this.stage === 'retreated') {
      return { ok: false, returnZoneId: this.previousZoneId, staminaLost: 0 }
    }
    const wasVictory = this.stage === 'victory'
    this.stage = 'retreated'
    this.activeUnits = []
    this.endedAtMs = this.endedAtMs ?? Math.max(this.startedAtMs, Math.trunc(nowMs))
    if (!wasVictory && this.dungeonSlice) {
      abandonDungeonRun({ dungeonSlice: this.dungeonSlice })
    } else if (this.dungeonSlice && this.dungeonSlice.activeDungeonId === this.dungeon?.dungeonId) {
      this.dungeonSlice.activeDungeonId = null
    }
    return { ok: true, returnZoneId: this.previousZoneId, staminaLost: 0 }
  }

  recordZoneChanged(
    zoneId: ZoneId,
    nowMs = 0,
  ): { readonly ok: boolean; readonly returnZoneId: ZoneId | null; readonly staminaLost: number } {
    if (this.stage === 'idle' || this.stage === 'retreated') {
      return { ok: false, returnZoneId: this.previousZoneId, staminaLost: 0 }
    }
    const expectedZoneId = this.arenaZoneId ?? (this.dungeon ? getDungeonInstanceZoneId(this.dungeon.dungeonId) : null)
    if (!expectedZoneId || zoneId !== expectedZoneId) {
      return this.retreatFromArena(nowMs)
    }
    return { ok: false, returnZoneId: this.previousZoneId, staminaLost: 0 }
  }

  getSnapshot(): DungeonArenaSnapshot {
    const boss = this.activeUnits.find((u) => u.isBoss)
    return {
      dungeonId: this.dungeon?.dungeonId ?? null,
      dungeonNameKey: this.dungeon?.nameKey ?? null,
      stage: this.stage,
      stageIndex: stageToIndex(this.stage),
      totalStages: 3,
      bossPhase: this.bossPhase,
      bossPhase2TelegraphKey: this.bossPhase === 2 ? (this.blueprint?.bossPhase2TelegraphKey ?? null) : null,
      bossDamageMultiplier: this.bossPhase === 2 ? (this.blueprint?.bossPhase2DamageMultiplier ?? 1) : 1,
      bossNameKey: this.blueprint?.bossNameKey ?? null,
      bossHp: boss?.entity.currentHp ?? 0,
      bossMaxHp: boss?.entity.maxHp ?? 0,
      livingEnemyCount: this.activeUnits.filter((u) => u.entity.alive).length,
      totalWaveEnemyCount: this.activeUnits.length,
      totalDamageDealt: this.totalDamageDealt,
      chestClaimUnlocked: this.chestClaimUnlocked,
      bonusTanTuScrollId: this.bonusTanTuScrollId,
      rewardOfferId: this.rewardOfferId,
      staminaLost: 0,
      arenaZoneId: this.arenaZoneId,
      previousZoneId: this.previousZoneId,
      previousPosition: this.previousPosition ? { x: this.previousPosition.x, y: this.previousPosition.y } : null,
      enemies: this.activeUnits.map((u) => ({
        id: u.id, nameKey: u.nameKey, spritePackId: u.spritePackId, isBoss: u.isBoss,
        hp: u.entity.currentHp, maxHp: u.entity.maxHp, alive: u.entity.alive, x: u.position.x, y: u.position.y,
      })),
      startedAtMs: this.startedAtMs,
      endedAtMs: this.endedAtMs,
    }
  }

  private isCombatStage(): boolean {
    return this.stage === 'wave_1_elites' || this.stage === 'wave_2_elites' || this.stage === 'wave_3_boss'
  }

  private advanceStageIfCleared(nowMs: number): { readonly stageAdvanced: boolean; readonly rewardOffer?: PendingBattleRewardOffer } {
    if (!this.dungeon || !this.blueprint || this.activeUnits.some((u) => u.entity.alive)) return { stageAdvanced: false }
    if (this.stage === 'wave_1_elites') {
      this.stage = 'wave_2_elites'
      this.activeUnits = spawnStageUnits(this.dungeon, this.blueprint, 'wave_2_elites', this.partySize)
      return { stageAdvanced: true }
    }
    if (this.stage === 'wave_2_elites') {
      this.stage = 'wave_3_boss'
      this.bossPhase = 1
      this.activeUnits = spawnStageUnits(this.dungeon, this.blueprint, 'wave_3_boss', this.partySize)
      return { stageAdvanced: true }
    }
    this.stage = 'victory'
    this.activeUnits = []
    this.chestClaimUnlocked = true
    this.endedAtMs = Math.max(this.startedAtMs, Math.trunc(nowMs))
    // Ruling R10-A: Tan Tu scrolls roll exclusively when spending Stamina on chest claim, never at 0 Stamina.
    this.bonusTanTuScrollId = null
    if (this.dungeonSlice) {
      const settled = completeDungeonRun({
        dungeonId: this.dungeon.dungeonId, damageDealt: this.totalDamageDealt,
        dungeonSlice: this.dungeonSlice, nowMs: this.endedAtMs, rng: this.rng,
      })
      if (settled.ok && settled.offer) {
        this.rewardOfferId = settled.offer.offerId
        return { stageAdvanced: true, rewardOffer: settled.offer }
      }
    }
    return { stageAdvanced: true }
  }
}
