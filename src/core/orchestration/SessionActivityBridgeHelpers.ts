// Pure orchestration helpers for live 3D activity actor generation, Assassin contract matching,
// and starter merchant Heart Method manual impartation (zero junk material insertion).

import { NPC_GIFT_ITEM_CATALOG, resolveNpcDialogueProfile } from '../../data/npcs/npcDialogueRegistry'
import { resolveNpcActorPackId } from '../../data/npcs/npcVisualPackMap'
import { STARTER_MERCHANT_BY_ID } from '../../data/shops/starterMerchantCatalog'
import type { AssassinContractState } from '../contracts/dungeonReward'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { ConvoyEscortRuntime } from '../convoy/ConvoyEscortRuntime'
import type { DungeonArenaRuntime } from '../dungeon/DungeonArenaRuntime'
import { resolveFinalUnitCost } from '../equipment/MerchantPricing'
import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex, REALM_IDS, type RealmId } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommandResult } from '../kernel/GameModule'
import type { NpcDialogueContext, NpcDialogueProfile, NpcSparRequest } from '../npc/NpcDialogueContracts'
import { evaluateNpcGift, executeNpcImpartOffer, initiateNpcFriendlySpar } from '../npc/NpcInteractionEngine'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { SECT_EXIT_FORMATIONS, type SectExitTrialRuntime } from '../sect/SectExitTrialRuntime'
import type { DynamicEncounterActorSpec } from '../world-combat/WorldCombatActivityBridge'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { getResolvedZoneDef } from './SessionM3Actions'
import { resolveAssassinTierLocator } from './SessionM6Actions'
import { execRecordMerchantTradeSpend } from './SessionMarketMountActions'

function ringPositionAround(anchor: WorldPoint, index: number, total: number, radiusPx: number): WorldPoint {
  if (total <= 1) return { x: Math.round(anchor.x), y: Math.round(anchor.y - radiusPx) }
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2
  return {
    x: Math.round(anchor.x + Math.cos(angle) * radiusPx),
    y: Math.round(anchor.y + Math.sin(angle) * radiusPx * 0.72),
  }
}

interface DynamicActorDamagedDeps {
  readonly arena: DungeonArenaRuntime | null
  readonly sectExitTrial: SectExitTrialRuntime | null
  readonly convoyEscort: ConvoyEscortRuntime | null
  readonly zoneId: ZoneId
  readonly anchor: WorldPoint
  readonly nowMs: number
  readonly target: WorldEnemyActor
  readonly rawDamage: number
  readonly killerId: string
  readonly spawnWave: (specs: readonly DynamicEncounterActorSpec[], nowMs: number) => void
  readonly clearActors: (tag: 'dungeon_arena' | 'sect_exit_trial' | 'convoy_escort') => void
  readonly pushCallout: (text: string) => void
  readonly isPlayerInvulnerable: () => boolean
  readonly getPlayerMinHp: () => number
  readonly tryTriggerLethalGuard: () => boolean
  readonly onDungeonVictory: (bonusTanTuScrollId: string | null | undefined) => void
  readonly onSectVictory: () => void
  readonly resetConvoyPressure: () => void
}

function handleDungeonArenaDamagedHelper(deps: DynamicActorDamagedDeps): {
  readonly appliedHpDamage: number; readonly targetKilled: boolean
} {
  if (!deps.arena) return { appliedHpDamage: 0, targetKilled: !deps.target.combatEntity.alive }
  const hit = deps.arena.applyPlayerDamageToEnemy(deps.target.id, deps.rawDamage, deps.killerId, deps.nowMs)
  if (!hit.stageAdvanced) return { appliedHpDamage: hit.hpDamage, targetKilled: !deps.target.combatEntity.alive }
  if (hit.stage === 'wave_2_elites' || hit.stage === 'wave_3_boss') {
    deps.spawnWave(buildDungeonArenaDynamicSpecs(deps.arena, deps.zoneId, deps.anchor), deps.nowMs)
    deps.pushCallout(hit.stage === 'wave_3_boss' ? 'Thủ Lĩnh Bí Cảnh Xuất Hiện!' : 'Đợt Tiếp Theo!')
  } else if (hit.stage === 'victory') {
    deps.clearActors('dungeon_arena')
    deps.onDungeonVictory(hit.bonusTanTuScrollId)
  } else if (hit.stage === 'defeat') {
    deps.clearActors('dungeon_arena')
  }
  return { appliedHpDamage: hit.hpDamage, targetKilled: !deps.target.combatEntity.alive }
}

function handleSectExitDamagedHelper(deps: DynamicActorDamagedDeps): {
  readonly appliedHpDamage: number; readonly targetKilled: boolean
} {
  if (!deps.sectExitTrial) return { appliedHpDamage: 0, targetKilled: !deps.target.combatEntity.alive }
  const hit = deps.sectExitTrial.applyPlayerHitToFormation(deps.target.id, deps.rawDamage, deps.killerId, deps.nowMs, {
    isPlayerInvulnerable: deps.isPlayerInvulnerable(),
    minPlayerHp: deps.getPlayerMinHp(),
    tryTriggerLethalGuard: deps.tryTriggerLethalGuard,
  })
  if (hit.waveAdvanced) {
    deps.spawnWave(buildSectExitDynamicSpecs(deps.sectExitTrial, deps.zoneId, deps.anchor), deps.nowMs)
  } else if (hit.status === 'victory') {
    deps.clearActors('sect_exit_trial')
    deps.onSectVictory()
  } else if (hit.status === 'defeat') {
    deps.clearActors('sect_exit_trial')
  }
  return { appliedHpDamage: hit.totalEnemyHpDamage, targetKilled: !deps.target.combatEntity.alive }
}

export function executeDynamicActorDamaged(
  tag: string,
  deps: DynamicActorDamagedDeps,
): { readonly appliedHpDamage: number; readonly targetKilled: boolean } | void {
  if (tag === 'dungeon_arena') return handleDungeonArenaDamagedHelper(deps)
  if (tag === 'sect_exit_trial') return handleSectExitDamagedHelper(deps)
  if (tag === 'convoy_escort' && deps.convoyEscort) {
    const hit = deps.convoyEscort.applyPlayerDamageToBandit(deps.target.id, deps.rawDamage, deps.killerId)
    if (hit.ambushCleared) {
      deps.clearActors('convoy_escort')
      deps.resetConvoyPressure()
    }
    return { appliedHpDamage: hit.hpDamage, targetKilled: !deps.target.combatEntity.alive }
  }
}

export function buildDungeonArenaDynamicSpecs(
  arena: DungeonArenaRuntime,
  zoneId: ZoneId,
  _anchorPos: WorldPoint,
): readonly DynamicEncounterActorSpec[] {
  const units = arena.getActiveUnits().filter((u) => u.entity.alive)
  return units.map((unit) => {
    const realmId: RealmId = REALM_IDS[Math.max(0, Math.min(REALM_IDS.length - 1, unit.entity.realmIndex))] ?? 'postnatal'
    const isRanged = unit.attackStyle === 'ranged'
    return {
      id: unit.id,
      tag: 'dungeon_arena',
      templateId: unit.entity.templateId ?? (unit.isBoss ? 'boss_ho_kinh_kim_cang' : 'son_tac_bc003'),
      displayName: unit.nameKey,
      spritePackId: unit.spritePackId,
      nameKey: unit.nameKey,
      tier: unit.tier,
      realmId,
      zoneId,
      zoneTierIndex: unit.entity.zoneTierIndex,
      element: unit.element,
      weaponQualification: unit.weaponQualification,
      attackStyle: unit.attackStyle,
      jx1Auras: unit.jx1Auras,
      ...(unit.skillKitId ? { skillKitId: unit.skillKitId } : {}),
      maxBreakGauge: unit.maxBreakGauge,
      ...(unit.phase2TelegraphKey ? { phase2TelegraphKey: unit.phase2TelegraphKey } : {}),
      ...(unit.phase2DamageMultiplier !== undefined ? { phase2DamageMultiplier: unit.phase2DamageMultiplier } : {}),
      position: { x: unit.position.x, y: unit.position.y },
      attackRangePx: isRanged ? 225 : (unit.isBoss ? 96 : 76),
      combatEntity: unit.entity,
      delegateDamageToActivityBridge: true,
    }
  })
}

export function buildSectExitDynamicSpecs(
  trial: SectExitTrialRuntime,
  zoneId: ZoneId,
  anchorPos: WorldPoint,
): readonly DynamicEncounterActorSpec[] {
  const snap = trial.getSnapshot()
  const def = snap.formationId ? SECT_EXIT_FORMATIONS[snap.formationId] : null
  const units = trial.getActiveWaveUnits().filter((u) => u.entity.alive)
  const sharedGroupTag = snap.sharedDamageLink && snap.formationId ? snap.formationId : undefined
  return units.map((unit, idx) => {
    const realmId: RealmId = REALM_IDS[Math.max(0, Math.min(REALM_IDS.length - 1, unit.entity.realmIndex))] ?? 'postnatal'
    return {
      id: unit.id,
      tag: 'sect_exit_trial',
      templateId: unit.entity.templateId ?? def?.enemyTemplateId ?? 'dong_nhan_la_han',
      displayName: unit.nameKey,
      spritePackId: unit.spritePackId,
      nameKey: unit.nameKey,
      tier: 'elite',
      realmId,
      zoneId,
      zoneTierIndex: unit.entity.zoneTierIndex,
      element: def?.element ?? (snap.sharedDamageLink ? 'earth' : 'metal'),
      weaponQualification: def?.weaponQualification ?? 'sword',
      jx1Auras: [],
      skillKitId: def?.formationSkillKitId ?? 'kit_formation_thap_bat_dong_nhan',
      ...(snap.formationId ? { formationSyncGroupId: snap.formationId } : {}),
      position: ringPositionAround(anchorPos, idx, units.length, 130),
      attackRangePx: 80,
      combatEntity: unit.entity,
      sharedGroupTag,
      delegateDamageToActivityBridge: true,
    }
  })
}

export function buildConvoyAmbushDynamicSpecs(
  convoy: ConvoyEscortRuntime,
  zoneId: ZoneId,
  anchorPos: WorldPoint,
): readonly DynamicEncounterActorSpec[] {
  const units = convoy.getActiveBanditUnits().filter((u) => u.entity.alive)
  return units.map((unit, idx) => {
    const realmId: RealmId = REALM_IDS[Math.max(0, Math.min(REALM_IDS.length - 1, unit.entity.realmIndex))] ?? 'postnatal'
    return {
      id: unit.id,
      tag: 'convoy_escort',
      templateId: unit.entity.templateId ?? 'son_tac_bc003',
      displayName: unit.nameKey,
      spritePackId: unit.spritePackId,
      nameKey: unit.nameKey,
      tier: unit.entity.isElite ? 'elite' : 'normal',
      realmId,
      zoneId,
      zoneTierIndex: unit.entity.zoneTierIndex,
      element: 'metal',
      position: ringPositionAround(anchorPos, idx, units.length, 105),
      attackRangePx: 74,
      combatEntity: unit.entity,
      delegateDamageToActivityBridge: true,
    }
  })
}

export function buildNpcSparDynamicSpec(input: {
  readonly sparRequest: NpcSparRequest
  readonly profile: NpcDialogueProfile
  readonly zoneId: ZoneId
  readonly anchorPos: WorldPoint
}): DynamicEncounterActorSpec {
  const tierIdx = getRealmTierIndex(input.sparRequest.recommendedRealm)
  const spritePackId = resolveNpcActorPackId(input.profile.npcId, input.profile.serviceKind ?? undefined)
  const entity = createInitialCombatEntity({
    id: input.sparRequest.opponentId,
    templateId: input.sparRequest.opponentId,
    name: input.profile.nameKey,
    type: 'enemy',
    baseStats: { strength: 16, dexterity: 14, intelligence: 12, attunement: 12, vitality: 16 },
    zoneTierIndex: tierIdx,
    realmIndex: tierIdx,
    realmId: input.sparRequest.recommendedRealm,
    tier: 'elite',
    element: 'metal',
    jx1Auras: [],
    isElite: true,
  })
  return {
    id: input.sparRequest.opponentId,
    tag: 'npc_spar',
    templateId: input.sparRequest.opponentId,
    displayName: input.profile.nameKey,
    spritePackId,
    nameKey: input.profile.nameKey,
    tier: 'elite',
    realmId: input.sparRequest.recommendedRealm,
    zoneId: input.zoneId,
    zoneTierIndex: tierIdx,
    element: 'metal',
    weaponQualification: 'sword',
    jx1Auras: [],
    skillKitId: 'kit_npc_spar_duelist',
    position: { x: Math.round(input.anchorPos.x + 105), y: Math.round(input.anchorPos.y) },
    attackRangePx: 76,
    combatEntity: entity,
    nonLethalMinHp: 1,
    delegateDamageToActivityBridge: false,
  }
}

export function doesEnemyMatchActiveAssassinContract(
  target: WorldEnemyActor,
  contract: AssassinContractState,
): boolean {
  const locator = resolveAssassinTierLocator(contract.zoneTierIndex)
  if (target.spawnSpec.spawnId === locator.spawnId) return true
  if (target.spawnSpec.zoneId !== locator.zoneId) return false
  return target.spawnSpec.tier === 'elite' || target.spawnSpec.tier === 'leader' || target.spawnSpec.tier === 'boss'
}

export function buyStarterMerchantScrollManual(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly sectRegistry: MartialSectRegistry
  readonly entryId: string
  readonly scrollId: string
  readonly nowMs: number
  readonly impartScroll: (scrollId: string) => KernelCommandResult
}): {
  readonly ok: boolean
  readonly reason?: 'unknown_entry' | 'realm_too_low' | 'insufficient_silver' | 'scroll_already_owned' | 'impart_failed'
  readonly finalPrice?: number
  readonly scrollId?: string
} {
  const ownedScrollIds = input.kernel.hasModule(XINFA_MODULE_ID)
    ? (input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? [])
    : (input.slices.xinfaV3?.ownedScrollIds ?? [])
  if (ownedScrollIds.includes(input.scrollId)) {
    return { ok: false, reason: 'scroll_already_owned', scrollId: input.scrollId }
  }
  const entry = STARTER_MERCHANT_BY_ID.get(input.entryId)
  if (!entry) return { ok: false, reason: 'unknown_entry' }
  if (entry.minRealmId && getRealmTierIndex(input.slices.player.realmId) < getRealmTierIndex(entry.minRealmId)) {
    return { ok: false, reason: 'realm_too_low' }
  }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const zoneTaxExempt = getResolvedZoneDef(input.slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
  const priced = resolveFinalUnitCost({
    slices: input.slices,
    entryId: input.entryId,
    baseSilver: entry.silverPrice,
    sectRegistry: input.sectRegistry,
    zoneTaxExempt,
  })
  const finalPrice = Math.max(1, priced.finalPrice)
  if (equipment.silver < finalPrice) {
    return { ok: false, reason: 'insufficient_silver' }
  }
  equipment.silver -= finalPrice
  const impartRes = input.impartScroll(input.scrollId)
  if (!impartRes.ok) {
    equipment.silver += finalPrice
    return { ok: false, reason: 'impart_failed', scrollId: input.scrollId }
  }
  execRecordMerchantTradeSpend(input.slices, finalPrice, input.nowMs)
  return { ok: true, finalPrice, scrollId: input.scrollId }
}

export interface ActivityNpcPortResult {
  readonly ok: boolean; readonly reason?: string; readonly npcId: string
  readonly affinity?: number; readonly affinityDelta?: number; readonly reactionKey?: string
  readonly sparRequest?: NpcSparRequest; readonly scrollId?: string
}

export function buildActivityNpcDialogueContext(input: {
  readonly slices: SaveV1SlicesBundle; readonly npcId: string; readonly affinity: number
  readonly completedPrologueStepIds: readonly string[]; readonly ownedScrollIds: readonly string[]
  readonly kernel?: GameKernel
}): NpcDialogueContext {
  const selfStats = resolveSessionSelfCultivatedStats(input.slices, input.kernel)
  const homestead =
    (input.kernel?.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)
      ? input.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
      : undefined) ?? input.slices.sixArtsHomestead
  return {
    playerRealmId: input.slices.player.realmId,
    activeSectId: input.slices.sect?.activeSectId ?? input.slices.player.sectId ?? null,
    playerOriginId: input.slices.player.originId ?? null,
    affinity: input.affinity,
    completedPrologueStepIds: input.completedPrologueStepIds,
    ownedScrollIds: input.ownedScrollIds,
    selfNeiLi: selfStats.neiLi,
    selfGenGu: selfStats.genGu,
    congTuongScore: homestead?.sixArts.cong_tuong.score ?? 0,
  }
}

export function executeActivityNpcGiftPort(input: {
  readonly slices: SaveV1SlicesBundle; readonly npcId: string; readonly itemId: string
  readonly currentAffinity: number; readonly persistAffinity: (npcId: string, affinity: number) => void; readonly syncAll: () => void
}): ActivityNpcPortResult {
  const profile = resolveNpcDialogueProfile(input.npcId)
  const outcome = evaluateNpcGift({ profile, materialId: input.itemId, currentAffinity: input.currentAffinity, giftCatalog: NPC_GIFT_ITEM_CATALOG })
  if (!outcome.ok) return { ok: false, reason: outcome.reason, npcId: input.npcId, affinity: input.currentAffinity }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const owned = equipment.materials[input.itemId] ?? 0
  if (owned <= 0) return { ok: false, reason: 'insufficient_gift_item', npcId: input.npcId, affinity: input.currentAffinity }
  equipment.materials[input.itemId] = Math.max(0, owned - 1)
  input.persistAffinity(input.npcId, outcome.newAffinity)
  input.syncAll()
  return { ok: true, npcId: input.npcId, affinity: outcome.newAffinity, affinityDelta: outcome.affinityDelta, reactionKey: outcome.reactionKey }
}

export function executeActivityNpcSparPort(input: {
  readonly npcId: string; readonly ctx: NpcDialogueContext; readonly zoneId: ZoneId; readonly anchorPos: WorldPoint
  readonly nowMs: number; readonly spawnWave: (specs: readonly DynamicEncounterActorSpec[], nowMs: number) => void
}): ActivityNpcPortResult {
  const profile = resolveNpcDialogueProfile(input.npcId)
  const outcome = initiateNpcFriendlySpar(profile, input.ctx)
  if (!outcome.ok) return { ok: false, reason: outcome.reason, npcId: input.npcId, affinity: input.ctx.affinity }
  const spec = buildNpcSparDynamicSpec({ sparRequest: outcome.request, profile, zoneId: input.zoneId, anchorPos: input.anchorPos })
  input.spawnWave([spec], input.nowMs)
  return { ok: true, npcId: input.npcId, affinity: input.ctx.affinity, reactionKey: outcome.introKey, sparRequest: outcome.request }
}

export function executeActivityNpcImpartPort(input: {
  readonly npcId: string; readonly scrollId: string; readonly offerId?: string; readonly ctx: NpcDialogueContext
  readonly impartHeartMethodScroll: (scrollId: string) => KernelCommandResult
}): ActivityNpcPortResult {
  const profile = resolveNpcDialogueProfile(input.npcId)
  const matchedOffer = input.offerId
    ? profile.impartOffers.find((entry) => entry.offerId === input.offerId)
    : profile.impartOffers.find((entry) => entry.scrollId === input.scrollId)
  if (!matchedOffer) return { ok: false, reason: 'impart_offer_not_found', npcId: input.npcId, affinity: input.ctx.affinity, scrollId: input.scrollId }
  const outcome = executeNpcImpartOffer({
    profile, offerId: matchedOffer.offerId, ctx: input.ctx, impartHeartMethodScroll: input.impartHeartMethodScroll,
  })
  return { ok: outcome.ok, ...(outcome.reason ? { reason: outcome.reason } : {}), npcId: input.npcId, affinity: input.ctx.affinity, scrollId: outcome.scrollId ?? input.scrollId }
}
