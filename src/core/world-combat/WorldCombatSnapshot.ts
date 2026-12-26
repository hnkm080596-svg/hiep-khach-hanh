// Detached visual-state snapshot builder for 2.5D world combat.
// Returns deep-cloned snapshots so UI/Phaser reads cannot mutate core simulation state.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  BodyAuraKind, CombatSkillDef, GroundAuraKind, HeroBattleStanceId, HeroStanceVisualMode, SkillSlotId, WeaponAuraKind,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type {
  ActorDebuffVisual,
  BacMinhSatTranVisualState,
  ElementSealBadgeVisual,
  HeartMethodAuraVisualState,
  SkillVfxEvent,
  WorldActorPose,
  WorldActorVisualState,
  WorldCombatStateSnapshot,
  WorldGroundZoneVisualState,
  WorldProjectileVisualState,
  WorldSkillSlotHudState,
} from '../contracts/worldRuntime'
import { normalizeCharacterName } from '../foundation/characterName'
import type { CompassDirection } from '../foundation/spatial25d'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldSpatialActor } from './spatial/WorldCollisionWorld'
import { computeFloatingSwordCount, findActiveMpScaledMultiStage } from './WorldBaguaAndYinYangTracker'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { findActivePassiveWardAuraSpec } from './WorldDirectionalVitalTracker'
import {
  computePlayerAgilityMoveProfile,
  ENEMY_WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC,
  resolveLocomotionPoseFromSpeed,
} from './WorldNavSteering'

export interface PlayerVisualSource extends WorldSpatialActor {
  readonly isMoving: boolean
  readonly isBackpedaling?: boolean
  readonly currentMoveSpeedPxPerSec?: number
  readonly isResting: boolean
  readonly combatStanceRemainingSec?: number
  readonly attackPoseRemainingSec: number
  readonly uninterruptibleAnimRemainingSec?: number
  readonly activeAnimClip?: string | null
  readonly activeAnimSeq?: number
  readonly activeAnimStartOffsetSec?: number
  readonly activeAnimTimeScale?: number
  readonly comboEntryMode?: 'chained' | 'from_stance' | null
  readonly activeChannel?: { readonly spec: { readonly standAnimClip: string; readonly moveAnimClip: string } } | null
  readonly activeMobileLoop?: { readonly standAnimClip: string; readonly moveAnimClip: string; readonly remainingSec: number } | null
  readonly hurtFlashRemainingMs: number
  readonly iFrameRemainingSec?: number
  readonly battleStamina?: number
  readonly maxBattleStamina?: number
  readonly battleStaminaRegenPerSec?: number
  readonly cooldownBySlot: ReadonlyMap<SkillSlotId, number>
  readonly chargesBySlot?: ReadonlyMap<SkillSlotId, { readonly charges: number; readonly maxCharges: number; readonly rechargeRemainingSec: number }>
  readonly airborneHeightM?: number
  readonly airborneStage?: 0 | 1 | 2
  readonly langBaStanceActive?: boolean
  readonly langBaPalaceRadiusM?: number
  readonly langBaBacMinhFusionActive?: boolean
  readonly mountRideEnabled?: boolean
}

export interface MutableActionPlayer extends PlayerVisualSource {
  isResting: boolean
  hurtFlashRemainingMs: number
  iFrameRemainingSec?: number
  battleStamina?: number
  maxBattleStamina?: number
}

const SLOTS_ORDER: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

function resolveLiveSlotKeyLabel(slotId: SkillSlotId): string {
  if (slotId === 'auto') return 'LMB / 1'
  if (slotId === 'agile') return 'Space'
  return '-'
}

export interface ActiveIslandActivitySnapshotMeta {
  readonly spotId: string
  readonly animActionKey: string
  readonly progress01: number
  readonly durationSec: number
  readonly targetWeaponKey?: string
}

const snapshotIslandActivityMap = new WeakMap<WorldCombatStateSnapshot, ActiveIslandActivitySnapshotMeta>()

export function setSnapshotIslandActivity(
  snap: WorldCombatStateSnapshot,
  meta: ActiveIslandActivitySnapshotMeta | null,
): void {
  if (meta) snapshotIslandActivityMap.set(snap, meta)
}

export function getSnapshotIslandActivity(
  snap: WorldCombatStateSnapshot | null | undefined,
): ActiveIslandActivitySnapshotMeta | null {
  return snap ? (snapshotIslandActivityMap.get(snap) ?? null) : null
}

export function isPlayerSnapshotActingOrMoving(snap: WorldCombatStateSnapshot): boolean {
  const pose = snap.player.pose
  return (
    !snap.player.alive ||
    snap.isInCombat ||
    snap.player.isMoving ||
    pose === 'walk' ||
    pose === 'run' ||
    pose === 'attack' ||
    pose === 'hurt' ||
    pose === 'die'
  )
}

function resolveEffectivePlayerResting(
  player: PlayerVisualSource | null,
  playerSlice: PlayerSlice,
  alive: boolean,
  enemiesCombatActive: boolean,
): boolean {
  if (!alive || enemiesCombatActive) return false
  if (player?.isResting) return true
  if (!playerSlice.isCultivatingChuThien) return false
  const busy =
    Boolean(player?.isMoving) ||
    Boolean(player?.activeChannel) ||
    (player?.attackPoseRemainingSec ?? 0) > 0.001 ||
    (player?.hurtFlashRemainingMs ?? 0) > 0 ||
    (player?.airborneHeightM ?? 0) > 0.01 ||
    Boolean(player?.langBaStanceActive)
  return !busy
}

function resolvePlayerInCombat(
  player: PlayerVisualSource | null,
  alive: boolean,
  enemiesCombatActive: boolean,
  effectiveResting = Boolean(player?.isResting),
): boolean {
  if (!alive || effectiveResting) return false
  if (enemiesCombatActive || (player?.combatStanceRemainingSec ?? 0) > 0.001) return true
  if ((player?.attackPoseRemainingSec ?? 0) > 0.001 || Boolean(player?.activeChannel)) return true
  return (player?.hurtFlashRemainingMs ?? 0) > 0
}

function resolvePlayerPose(
  player: PlayerVisualSource | null,
  alive: boolean,
  effectiveResting = Boolean(player?.isResting),
): WorldActorPose {
  if (!alive) return 'die'
  if (effectiveResting) return 'rest'
  if (player?.activeChannel) return 'attack'
  if (player?.isMoving) return resolveLocomotionPoseFromSpeed(player.currentMoveSpeedPxPerSec ?? 0)
  if (
    player?.activeAnimClip === 'run' &&
    ((player.uninterruptibleAnimRemainingSec ?? 0) > 0 || (player.attackPoseRemainingSec ?? 0) > 0)
  ) {
    return 'run'
  }
  if ((player?.attackPoseRemainingSec ?? 0) > 0) return 'attack'
  if ((player?.hurtFlashRemainingMs ?? 0) > 0) return 'hurt'
  return 'idle'
}

const DEFAULT_STANCE_BY_WEAPON: Readonly<Partial<Record<WeaponQualificationKey, HeroBattleStanceId>>> = {
  fist: 'fist_brawler',
  sword: 'sword_classic',
  saber: 'saber_guard',
  spear_staff: 'staff_guard',
  dual_dagger: 'dual_guard',
  hidden_flute: 'dual_guard',
}

function resolveDefaultBattleStance(weaponType: WeaponQualificationKey, stanceVisualMode?: HeroStanceVisualMode): HeroBattleStanceId {
  if (stanceVisualMode === 'floating_back_swords') return 'sword_spirit'
  return DEFAULT_STANCE_BY_WEAPON[weaponType] ?? 'fist_brawler'
}

function buildPlayerTransformPatch(
  activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null,
  passiveGroundAuraKind?: GroundAuraKind | null,
  alive = true,
): Pick<WorldActorVisualState, 'activeTransformBuffId' | 'activeTransformBuffRemainingSec' | 'weaponAuraKind' | 'groundAuraKind'> {
  if (!activeTransformVisual) {
    return alive && passiveGroundAuraKind ? { groundAuraKind: passiveGroundAuraKind } : {}
  }
  const groundAura = activeTransformVisual.groundAuraKind ?? (alive ? (passiveGroundAuraKind ?? undefined) : undefined)
  return {
    activeTransformBuffId: activeTransformVisual.buffId,
    activeTransformBuffRemainingSec: Number(activeTransformVisual.remainingSec.toFixed(2)),
    ...(activeTransformVisual.weaponAuraKind ? { weaponAuraKind: activeTransformVisual.weaponAuraKind } : {}),
    ...(groundAura ? { groundAuraKind: groundAura } : {}),
  }
}

function resolvePlayerActiveAnimClip(
  player: PlayerVisualSource | null,
  pose: WorldActorPose,
  islandActivityClipOverride?: string | null,
): string | undefined {
  if (player?.activeChannel && pose === 'attack') {
    return player.isMoving ? player.activeChannel.spec.moveAnimClip : player.activeChannel.spec.standAnimClip
  }
  if (player?.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001 && pose !== 'die' && pose !== 'rest') {
    return player.isMoving ? player.activeMobileLoop.moveAnimClip : player.activeMobileLoop.standAnimClip
  }
  if ((player?.airborneHeightM ?? 0) > 0.01 && pose !== 'die' && pose !== 'rest' && player?.activeAnimClip) {
    return player.activeAnimClip
  }
  if (pose === 'attack' && player && player.attackPoseRemainingSec > 0 && player.activeAnimClip) {
    return player.activeAnimClip
  }
  if (pose === 'idle' && islandActivityClipOverride?.trim()) {
    return islandActivityClipOverride.trim()
  }
  return undefined
}

function buildPlayerAerialAndStancePatch(
  player: PlayerVisualSource | null,
  alive: boolean,
): Pick<WorldActorVisualState, 'airborneHeightM' | 'airborneStage' | 'langBaStanceActive' | 'langBaPalaceRadiusM' | 'langBaBacMinhFusionActive'> {
  if (!alive || !player) return {}
  const airborneH = (player.airborneHeightM ?? 0) > 0.001 ? Number(player.airborneHeightM!.toFixed(3)) : undefined
  const patch: Partial<Pick<WorldActorVisualState, 'airborneHeightM' | 'airborneStage' | 'langBaStanceActive' | 'langBaPalaceRadiusM' | 'langBaBacMinhFusionActive'>> = {}
  if (airborneH !== undefined) {
    patch.airborneHeightM = airborneH
    if (player.airborneStage) patch.airborneStage = player.airborneStage
  }
  if (player.langBaStanceActive) {
    patch.langBaStanceActive = true
    if (player.langBaPalaceRadiusM) patch.langBaPalaceRadiusM = Number(player.langBaPalaceRadiusM.toFixed(2))
    if (player.langBaBacMinhFusionActive) patch.langBaBacMinhFusionActive = true
  }
  return patch
}

function buildPlayerAnimAndAuraPatch(
  player: PlayerVisualSource | null,
  activeAnimClip: string | undefined,
  alive: boolean,
  passiveBodyAuraKind?: BodyAuraKind | null,
  stanceVisualMode?: HeroStanceVisualMode,
  floatingSwordCount?: number,
  baguaLitMask?: number,
  pose?: WorldActorPose,
): Pick<WorldActorVisualState, 'activeAnimClip' | 'activeAnimStartOffsetSec' | 'animTimeScale' | 'airborneHeightM' | 'airborneStage' | 'langBaStanceActive' | 'langBaPalaceRadiusM' | 'langBaBacMinhFusionActive' | 'comboEntryMode' | 'bodyAuraKind' | 'stanceVisualMode' | 'floatingSwordCount' | 'baguaLitMask'> {
  const animTimeScale =
    (pose === 'attack' || Boolean(activeAnimClip)) &&
    typeof player?.activeAnimTimeScale === 'number' &&
    Number.isFinite(player.activeAnimTimeScale)
      ? Number(Math.max(0.35, Math.min(3.5, player.activeAnimTimeScale)).toFixed(3))
      : undefined
  return {
    ...(activeAnimClip
      ? {
          activeAnimClip,
          activeAnimStartOffsetSec: Number((player?.activeAnimStartOffsetSec ?? 0).toFixed(4)),
          ...(player?.comboEntryMode ? { comboEntryMode: player.comboEntryMode } : {}),
        }
      : {}),
    ...(animTimeScale !== undefined && Math.abs(animTimeScale - 1) > 0.001 ? { animTimeScale } : {}),
    ...buildPlayerAerialAndStancePatch(player, alive),
    ...(passiveBodyAuraKind && alive ? { bodyAuraKind: passiveBodyAuraKind } : {}),
    ...(alive && stanceVisualMode && stanceVisualMode !== 'standard' ? { stanceVisualMode } : {}),
    ...(alive && floatingSwordCount !== undefined ? { floatingSwordCount } : {}),
    ...(alive && baguaLitMask !== undefined ? { baguaLitMask } : {}),
  }
}

function buildPlayerAppearancePatch(
  playerSlice: PlayerSlice,
): Pick<WorldActorVisualState, 'templateId' | 'hairId' | 'outfitId'> {
  return {
    templateId: playerSlice.gender === 'female' ? 'vo_mon_nu' : 'vo_mon_nam',
    ...(playerSlice.hairId ? { hairId: playerSlice.hairId } : {}),
    ...(playerSlice.outfitId ? { outfitId: playerSlice.outfitId } : {}),
  }
}

function buildPlayerCooldownAndStaminaPatch(player: PlayerVisualSource | null) {
  return {
    hitFlashRemainingMs: player?.hurtFlashRemainingMs ?? 0,
    iFrameRemainingSec: Number((player?.iFrameRemainingSec ?? 0).toFixed(2)),
    battleStamina: Number((player?.battleStamina ?? 80).toFixed(2)),
    maxBattleStamina: player?.maxBattleStamina ?? 80,
    battleStaminaRegenPerSec: Number((player?.battleStaminaRegenPerSec ?? 10).toFixed(2)),
  }
}

function resolvePlayerDisplayName(
  characterName: string | undefined,
  entityName: string | undefined,
): string {
  return (
    normalizeCharacterName(characterName ?? '') ||
    (entityName ? entityName.normalize('NFC') : '') ||
    'Hiệp Khách'
  )
}

function computeMountOocSpeedMultiplier(
  inCombat: boolean,
  player: PlayerVisualSource | null,
  outOfCombatMoveSpeed: number,
): number {
  return !inCombat && player?.mountRideEnabled !== false && outOfCombatMoveSpeed > 0 ? 1 + outOfCombatMoveSpeed : 1
}

function buildPlayerMountPatch(mountTier: number, mountId?: string | null): Partial<WorldActorVisualState> {
  return mountTier <= 0 ? {} : (mountId ? { mountTier, mountId } : { mountTier })
}

function buildPlayerVisual(
  playerSlice: PlayerSlice, worldSlice: WorldSlice, player: PlayerVisualSource | null,
  playerSeals: readonly ElementSealBadgeVisual[], equippedWeaponType: WeaponQualificationKey,
  activeTransformVisual?: { readonly buffId: string; readonly remainingSec: number; readonly weaponAuraKind?: WeaponAuraKind; readonly groundAuraKind?: GroundAuraKind } | null,
  passiveBodyAuraKind?: BodyAuraKind | null, passiveGroundAuraKind?: GroundAuraKind | null,
  stanceVisualMode?: HeroStanceVisualMode, floatingSwordCount?: number, baguaLitMask?: number,
  inCombat = false, battleStanceId?: HeroBattleStanceId, islandActivityClipOverride?: string | null,
  effectiveResting = Boolean(player?.isResting), heartMethodAura?: HeartMethodAuraVisualState | null,
  mountTier = 0, playerDebuffs: readonly ActorDebuffVisual[] = [], outOfCombatMoveSpeed = 0, mountId?: string | null,
): WorldActorVisualState {
  const ce = player?.combatEntity
  const alive = ce ? ce.alive : true
  const pose = resolvePlayerPose(player, alive, effectiveResting)
  const activeAnimClip = resolvePlayerActiveAnimClip(player, pose, islandActivityClipOverride)
  const profile = computePlayerAgilityMoveProfile({
    dexterity: ce?.stats.dexterity ?? playerSlice.baseStats.dexterity,
    speedStat: ce?.stats.speed ?? 100,
    skillMoveSpeedMultiplier: ce?.stats.moveSpeedMultiplier ?? 1,
  })
  const mountOocMult = computeMountOocSpeedMultiplier(inCombat, player, outOfCombatMoveSpeed)

  return {
    id: 'player',
    kind: 'player',
    ...buildPlayerAppearancePatch(playerSlice),
    spritePackId: playerSlice.spritePackId,
    displayName: resolvePlayerDisplayName(playerSlice.characterName, ce?.name),
    x: player?.position.x ?? worldSlice.position.x,
    y: player?.position.y ?? worldSlice.position.y,
    facing: (player?.facing ?? worldSlice.facing) as CompassDirection,
    aimAngleRad: Number((player?.aimAngleRad ?? 0).toFixed(4)),
    pose,
    hp: ce?.currentHp ?? 100,
    maxHp: ce?.maxHp ?? 100,
    mp: ce?.currentMp ?? 80,
    maxMp: ce?.maxMp ?? 80,
    ward: ce ? ce.currentWard + (ce.externalWard?.amount ?? 0) : 0,
    alive,
    moveSpeedPxPerSec: Math.round(profile.moveSpeedPxPerSec * mountOocMult),
    currentMoveSpeedPxPerSec: Math.round(player?.currentMoveSpeedPxPerSec ?? 0),
    attackSpeed: Number((ce?.stats.attackSpeed ?? 1).toFixed(4)),
    isMoving: Boolean(player?.isMoving),
    ...(alive && player?.isMoving && player?.isBackpedaling ? { isBackpedaling: true } : {}),
    isResting: effectiveResting,
    isSelectedTarget: false,
    activeSeals: playerSeals.map((s) => ({ ...s })),
    ...buildPlayerCooldownAndStaminaPatch(player),
    equippedWeaponType,
    inCombat,
    ...(battleStanceId ? { battleStanceId } : {}),
    activeAnimSeq: player?.activeAnimSeq ?? 0,
    ...buildPlayerAnimAndAuraPatch(player, activeAnimClip, alive, passiveBodyAuraKind, stanceVisualMode, floatingSwordCount, baguaLitMask, pose),
    ...buildPlayerTransformPatch(activeTransformVisual, passiveGroundAuraKind, alive),
    ...(alive && heartMethodAura ? { heartMethodAura } : {}),
    ...buildPlayerMountPatch(mountTier, mountId),
    ...(alive && playerDebuffs.length > 0 ? { activeDebuffs: playerDebuffs.map((d) => ({ ...d })) } : {}),
  }
}

function buildEnemyClipAndStatusPatch(enemy: WorldEnemyActor, alive: boolean): Partial<WorldActorVisualState> {
  const ai = enemy.aiState
  const patch: Record<string, unknown> = {}
  if (enemy.spawnSpec.nameKey) patch.nameKey = enemy.spawnSpec.nameKey
  if (alive && enemy.activeAnimClip) patch.activeAnimClip = enemy.activeAnimClip
  if (alive && (enemy.activeAnimSeq ?? 0) > 0) patch.activeAnimSeq = enemy.activeAnimSeq
  if (
    alive &&
    typeof enemy.activeAnimTimeScale === 'number' &&
    Number.isFinite(enemy.activeAnimTimeScale) &&
    Math.abs(enemy.activeAnimTimeScale - 1) > 0.001
  ) {
    patch.animTimeScale = Number(Math.max(0.35, Math.min(3.5, enemy.activeAnimTimeScale)).toFixed(3))
  }
  if (alive && enemy.activeHurtClip) patch.activeHurtClip = enemy.activeHurtClip
  if (enemy.spawnSpec.tier === 'boss') patch.bossPhase = ai?.bossPhase ?? 1
  if (ai && ai.jx1Auras.length > 0) patch.jx1Auras = [...ai.jx1Auras]
  if (alive && ai?.enragedActive) patch.enragedActive = true
  return patch as Partial<WorldActorVisualState>
}

function buildEnemyTelegraphPatch(enemy: WorldEnemyActor, alive: boolean): Partial<WorldActorVisualState> {
  if (!alive) return {}
  const ai = enemy.aiState
  const activeSkill = ai?.activeSkill ?? null
  const pendingP2 = ai?.pendingPhase2Shockwave ?? null
  const patch: Record<string, unknown> = {}
  if (enemy.activeTelegraphKind) patch.activeTelegraphKind = enemy.activeTelegraphKind
  if (enemy.activeSkillId) patch.activeSkillId = enemy.activeSkillId
  const nameKey =
    activeSkill?.nameKey ??
    (enemy.activeSkillId === 'boss_phase2_shockwave'
      ? (enemy.phase2TelegraphKey ?? 'enemySkills.boss_phase2_shockwave.name')
      : undefined)
  if (nameKey) patch.activeSkillNameKey = nameKey
  const shape = activeSkill?.shape ?? (pendingP2 ? 'circle_aoe' : undefined)
  if (shape) patch.telegraphShape = shape
  if (activeSkill?.arcAngleDeg !== undefined) patch.telegraphArcAngleDeg = activeSkill.arcAngleDeg
  if (activeSkill?.innerRadiusPx !== undefined) patch.telegraphInnerRadiusPx = activeSkill.innerRadiusPx
  const durationMs = activeSkill
    ? Math.max(160, Math.round((enemy.windupDurationSec > 0 ? enemy.windupDurationSec : activeSkill.windupSec) * 1000))
    : pendingP2
      ? Math.max(200, Math.round(pendingP2.totalSec * 1000))
      : undefined
  if (durationMs !== undefined) patch.telegraphDurationMs = durationMs
  return patch as Partial<WorldActorVisualState>
}

function resolveEnemyPoseAndWindup(
  enemy: WorldEnemyActor, alive: boolean, hurtRemainingSec: number, enemyMoving: boolean, enemySpeedPx: number,
): { readonly pose: WorldActorPose; readonly windupProgressPct: number } {
  if (!alive) return { pose: 'die', windupProgressPct: 0 }
  const pendingP2 = enemy.aiState?.pendingPhase2Shockwave ?? null
  const isUnbrokenArmoredAttack =
    (enemy.combatEntity.isBoss || enemy.spawnSpec.tier === 'boss' || enemy.combatEntity.isElite || enemy.spawnSpec.tier === 'elite') &&
    (enemy.brokenRemainingSec ?? 0) <= 0 &&
    (enemy.actorState === 'windup' || enemy.actorState === 'attack' || pendingP2 !== null)
  let pose: WorldActorPose = 'idle'
  if (!isUnbrokenArmoredAttack && (hurtRemainingSec > 0 || enemy.hitFlashRemainingMs > 0)) pose = 'hurt'
  else if (enemy.actorState === 'windup' || enemy.actorState === 'attack' || pendingP2 !== null) pose = 'attack'
  else if (enemyMoving) pose = resolveLocomotionPoseFromSpeed(enemySpeedPx, ENEMY_WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC)
  if (pendingP2 && pendingP2.totalSec > 0) {
    const pct = Math.round(Math.min(100, Math.max(0, ((pendingP2.totalSec - pendingP2.remainingSec) / pendingP2.totalSec) * 100)))
    return { pose, windupProgressPct: pct }
  }
  if (enemy.actorState === 'windup' && enemy.windupDurationSec > 0) {
    return { pose, windupProgressPct: Math.round(Math.min(100, Math.max(0, (enemy.windupElapsedSec / enemy.windupDurationSec) * 100))) }
  }
  return { pose, windupProgressPct: 0 }
}

function buildEnemyVisual(
  enemy: WorldEnemyActor,
  selectedTargetId: string | null,
  seals: readonly ElementSealBadgeVisual[],
  debuffs: readonly ActorDebuffVisual[],
): WorldActorVisualState {
  const enemyMoving = Boolean(enemy.isMoving)
  const enemySpeedPx = enemy.currentMoveSpeedPxPerSec ?? (enemy.actorState === 'chase' || enemy.actorState === 'leash' ? 110 : 46)
  const hurtRemainingSec = Math.max(0, enemy.hurtAnimRemainingSec ?? 0)
  const alive = enemy.combatEntity.alive && enemy.actorState !== 'dead'
  const { pose, windupProgressPct } = resolveEnemyPoseAndWindup(enemy, alive, hurtRemainingSec, enemyMoving, enemySpeedPx)

  return {
    id: enemy.id,
    kind: 'enemy',
    templateId: enemy.spawnSpec.templateId,
    spritePackId: enemy.spawnSpec.spritePackId,
    displayName: enemy.displayName,
    x: enemy.position.x,
    y: enemy.position.y,
    facing: enemy.facing,
    aimAngleRad: Number(enemy.aimAngleRad.toFixed(4)),
    pose,
    hp: enemy.combatEntity.currentHp,
    maxHp: enemy.combatEntity.maxHp,
    mp: enemy.combatEntity.currentMp,
    maxMp: enemy.combatEntity.maxMp,
    ward: enemy.combatEntity.currentWard,
    alive: enemy.combatEntity.alive,
    moveSpeedPxPerSec: enemy.actorState === 'chase' ? 110 : 46,
    currentMoveSpeedPxPerSec: enemyMoving ? Math.round(enemySpeedPx) : 0,
    isMoving: enemyMoving,
    isResting: false,
    isSelectedTarget: selectedTargetId === enemy.id,
    tier: enemy.spawnSpec.tier,
    element: enemy.spawnSpec.element,
    hitFlashRemainingMs: enemy.hitFlashRemainingMs,
    hurtAnimSeq: enemy.hurtAnimSeq ?? 0,
    hurtAnimRemainingSec: Number(hurtRemainingSec.toFixed(4)),
    activeSeals: seals.map((s) => ({ ...s })),
    ...(debuffs.length > 0 ? { activeDebuffs: debuffs.map((d) => ({ ...d })) } : {}),
    postureBreakStacks: enemy.postureBreakStacks ?? 0,
    breakGauge: Math.round(enemy.breakGauge ?? 0),
    maxBreakGauge: enemy.maxBreakGauge ?? 0,
    ...(windupProgressPct > 0 ? { windupProgressPct } : {}),
    isBroken: (enemy.brokenRemainingSec ?? 0) > 0,
    ...buildEnemyClipAndStatusPatch(enemy, alive),
    ...buildEnemyTelegraphPatch(enemy, alive),
  }
}

type AgileActiveMeta = { readonly kimNhanSpeedRem?: number; readonly externalWardRem?: number; readonly theVanChainRem?: number }
type AgileTimedResolver = (p: PlayerVisualSource, meta?: AgileActiveMeta) => Partial<Pick<WorldSkillSlotHudState, 'isActive' | 'activeRemainingSec' | 'activeDurationSec'>>

const AGILE_TIMED_ACTIVE_RESOLVERS: Readonly<Record<string, AgileTimedResolver>> = {
  skill_gh_kim_nhan_cong: (p, meta) => {
    const rem = Math.max(meta?.kimNhanSpeedRem ?? 0, p.iFrameRemainingSec ?? 0)
    return rem > 0.001 ? { isActive: true, activeRemainingSec: Number(rem.toFixed(2)), activeDurationSec: 2.0 } : {}
  },
  tl_nhat_vi_do_giang: (p, meta) => {
    const rem = Math.max(meta?.externalWardRem ?? 0, p.iFrameRemainingSec ?? 0)
    return rem > 0.001 ? { isActive: true, activeRemainingSec: Number(rem.toFixed(2)), activeDurationSec: 3.0 } : {}
  },
  the_van_dap_khong: (p, meta) => {
    const airborne = (p.airborneHeightM ?? 0) > 0.01
    const rem = Math.max(meta?.theVanChainRem ?? 0, p.iFrameRemainingSec ?? 0)
    return airborne || rem > 0.001 ? { isActive: true, activeRemainingSec: Number(Math.max(rem, airborne ? 0.1 : 0).toFixed(2)), activeDurationSec: 2.5 } : {}
  },
}

function resolveAgileSlotActivePatch(
  def: CombatSkillDef, player: PlayerVisualSource | null, isToggleActive: boolean, activeMeta?: AgileActiveMeta,
): Partial<Pick<WorldSkillSlotHudState, 'isActive' | 'activeRemainingSec' | 'activeDurationSec' | 'isFusionActive'>> {
  if (!player) return {}
  if (def.toggleStanceSpec) return isToggleActive ? { isActive: true, ...(player.langBaBacMinhFusionActive ? { isFusionActive: true } : {}) } : {}
  const resolver = AGILE_TIMED_ACTIVE_RESOLVERS[def.skillId]
  return resolver ? resolver(player, activeMeta) : {}
}

function resolveSlotCooldownAndChargeState(def: CombatSkillDef, player: PlayerVisualSource | null) {
  const remCd = player?.cooldownBySlot.get(def.slotId) ?? 0, maxC = def.maxCharges ?? 1
  const chargeInfo = player?.chargesBySlot?.get(def.slotId) ?? (maxC > 1 ? { charges: maxC, maxCharges: maxC, rechargeRemainingSec: 0 } : null)
  const exhausted = Boolean(chargeInfo && chargeInfo.charges <= 0)
  return { chargeInfo, hasCharge: !chargeInfo || chargeInfo.charges > 0, effectiveRemCd: exhausted && chargeInfo ? Math.max(remCd, chargeInfo.rechargeRemainingSec) : remCd, effectiveCooldownSec: exhausted && (def.chargeRechargeSec ?? 0) > 0 ? def.chargeRechargeSec! : def.cooldownSec }
}
function resolveSlotMpCostAndState(slotId: SkillSlotId, def: CombatSkillDef, player: PlayerVisualSource | null, resolveEffectiveMpCost?: (slotId: SkillSlotId, skill: CombatSkillDef) => number) {
  const isToggleActive = Boolean(def.toggleStanceSpec && slotId === 'agile' && player?.langBaStanceActive)
  const effectiveMpCost = def.toggleStanceSpec ? (isToggleActive ? 0 : Math.max(1, Math.round((player?.combatEntity.maxMp ?? 100) * def.toggleStanceSpec.activationMaxMpFraction))) : (resolveEffectiveMpCost ? resolveEffectiveMpCost(slotId, def) : def.mpCost)
  return { isToggleActive, effectiveMpCost, hasMp: isToggleActive || (player?.combatEntity.currentMp ?? 0) >= effectiveMpCost }
}
function buildSingleSkillSlotHudState(
  slotId: SkillSlotId, def: CombatSkillDef, player: PlayerVisualSource | null, lockedSlots?: ReadonlySet<SkillSlotId>,
  resolveEffectiveMpCost?: (slotId: SkillSlotId, skill: CombatSkillDef) => number, autoAttackEnabled = true, agileActiveMeta?: AgileActiveMeta,
): WorldSkillSlotHudState {
  const cd = resolveSlotCooldownAndChargeState(def, player), mp = resolveSlotMpCostAndState(slotId, def, player, resolveEffectiveMpCost)
  const locked = lockedSlots?.has(slotId) ?? false, isPassive = Boolean(def.isPassiveSlot)
  const autoFlags = slotId === 'auto' ? { autoCastEnabled: autoAttackEnabled, ...(autoAttackEnabled ? { isActive: true } : {}) } : {}
  const agileFlags = slotId === 'agile' ? resolveAgileSlotActivePatch(def, player, mp.isToggleActive, agileActiveMeta) : {}
  return {
    slotId, keyLabel: resolveLiveSlotKeyLabel(slotId), skillId: def.skillId, nameKey: def.nameKey, element: def.element,
    mpCost: mp.effectiveMpCost, cooldownSec: cd.effectiveCooldownSec, remainingCooldownSec: Number(cd.effectiveRemCd.toFixed(2)),
    engageRangePx: def.engageRangePx, isReady: !locked && !isPassive && cd.hasCharge && cd.effectiveRemCd <= 0.001 && mp.hasMp && Boolean(player?.combatEntity.alive),
    locked, ...(isPassive ? { isPassive: true } : {}), ...(mp.isToggleActive ? { isToggleActive: true } : {}),
    ...autoFlags, ...agileFlags, ...(cd.chargeInfo ? { charges: cd.chargeInfo.charges, maxCharges: cd.chargeInfo.maxCharges } : {}),
  }
}
function buildSkillSlotsHudState(skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>, player: PlayerVisualSource | null, lockedSlots?: ReadonlySet<SkillSlotId>, resolveEffectiveMpCost?: (slotId: SkillSlotId, skill: CombatSkillDef) => number, autoAttackEnabled = true, agileActiveMeta?: AgileActiveMeta): WorldSkillSlotHudState[] {
  return SLOTS_ORDER.map((slotId) => buildSingleSkillSlotHudState(slotId, skillsBySlot[slotId], player, lockedSlots, resolveEffectiveMpCost, autoAttackEnabled, agileActiveMeta))
}
function resolveSnapshotInCombat(enemies: readonly WorldEnemyActor[], bacMinhSatTran?: BacMinhSatTranVisualState): boolean {
  return Boolean(bacMinhSatTran?.active) || enemies.some((e) => e.actorState === 'chase' || e.actorState === 'windup' || e.actorState === 'attack')
}
function buildOptionalSnapshotTail(scriptedDefeatReasonKey?: string, bacMinhSatTran?: BacMinhSatTranVisualState): Partial<Pick<WorldCombatStateSnapshot, 'scriptedDefeatReasonKey' | 'bacMinhSatTran'>> {
  return { ...(scriptedDefeatReasonKey ? { scriptedDefeatReasonKey } : {}), ...(bacMinhSatTran ? { bacMinhSatTran } : {}) }
}
function resolveFloatingSwordSnapshotVisuals(
  stanceVisualMode: HeroStanceVisualMode | undefined,
  mpScaledSpec: ReturnType<typeof findActiveMpScaledMultiStage>,
  barrageFloatingSwordCount: number | null | undefined,
  currentMp: number,
): { readonly stanceMode?: HeroStanceVisualMode; readonly floatingSwords?: number; readonly fallbackAura: BodyAuraKind | null } {
  if (stanceVisualMode !== 'floating_back_swords' || mpScaledSpec === null) {
    return { stanceMode: stanceVisualMode === 'floating_back_swords' ? 'standard' : stanceVisualMode, fallbackAura: null }
  }
  return {
    stanceMode: 'floating_back_swords',
    floatingSwords: barrageFloatingSwordCount ?? computeFloatingSwordCount(currentMp, mpScaledSpec),
    fallbackAura: 'floating_back_swords',
  }
}

export function buildDetachedWorldCombatSnapshot(input: {
  readonly zone: WorldZoneDef | null
  readonly player: PlayerVisualSource | null
  readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId: string | null
  readonly skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly getSeals: (actorId: string) => readonly ElementSealBadgeVisual[]
  readonly getDebuffs?: (actorId: string) => readonly ActorDebuffVisual[]
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly combatSlice: CombatSlice
  readonly tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number }
  readonly nowMs: number
  readonly eventSeq: number
  readonly vfxEvents: readonly SkillVfxEvent[]
  readonly audioEvents: readonly AudioTriggerEvent[]
  readonly activeProjectiles?: readonly WorldProjectileVisualState[]
  readonly activeGroundZones?: readonly WorldGroundZoneVisualState[]
  readonly equippedWeaponType?: WeaponQualificationKey
  readonly lockedSlots?: ReadonlySet<SkillSlotId>
  readonly resolveEffectiveMpCost?: (slotId: SkillSlotId, skill: CombatSkillDef) => number
  readonly stanceVisualMode?: HeroStanceVisualMode
  readonly barrageFloatingSwordCount?: number | null
  readonly activeBodyAuraOverride?: BodyAuraKind | null
  readonly passiveGroundAuraKind?: GroundAuraKind | null
  readonly baguaLitMask?: number
  readonly islandActivityClipOverride?: string | null
  readonly heartMethodAura?: HeartMethodAuraVisualState | null
  readonly mountTier?: number
  readonly mountId?: string | null
  readonly activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null
  readonly scriptedDefeatReasonKey?: string
  readonly bacMinhSatTran?: BacMinhSatTranVisualState
  readonly agileActiveMeta?: { readonly kimNhanSpeedRem?: number; readonly externalWardRem?: number; readonly theVanChainRem?: number }
  readonly outOfCombatMoveSpeed?: number
}): WorldCombatStateSnapshot {
  const { player, enemies, playerSlice, worldSlice, combatSlice, tickerSnap } = input
  const passiveWardSpec = findActivePassiveWardAuraSpec(input.skillsBySlot, input.lockedSlots)
  const mpScaledSpec = findActiveMpScaledMultiStage(input.skillsBySlot, input.lockedSlots)
  const swordVis = resolveFloatingSwordSnapshotVisuals(input.stanceVisualMode, mpScaledSpec, input.barrageFloatingSwordCount, player?.combatEntity.currentMp ?? 0)
  const effectiveStanceVisualMode = swordVis.stanceMode
  const floatingSwords = swordVis.floatingSwords
  const bodyAura = input.activeBodyAuraOverride ?? passiveWardSpec?.bodyAuraKind ?? swordVis.fallbackAura
  const inCombat = resolveSnapshotInCombat(enemies, input.bacMinhSatTran)
  const alive = player?.combatEntity.alive ?? true
  const effectiveResting = resolveEffectivePlayerResting(player, playerSlice, alive, inCombat)
  const playerInCombat = resolvePlayerInCombat(player, alive, inCombat, effectiveResting)
  const effectiveWeapon = input.equippedWeaponType ?? 'fist'
  const autoWeapon = input.skillsBySlot.auto.weaponQualification ?? effectiveWeapon
  const battleStanceId = input.skillsBySlot.auto.battleStanceId ?? resolveDefaultBattleStance(autoWeapon, effectiveStanceVisualMode)
  const playerVisual = buildPlayerVisual(
    playerSlice, worldSlice, player, input.getSeals('player'),
    effectiveWeapon, input.activeTransformVisual,
    bodyAura, input.passiveGroundAuraKind ?? null, effectiveStanceVisualMode, floatingSwords, input.baguaLitMask,
    playerInCombat, battleStanceId, input.islandActivityClipOverride, effectiveResting, input.heartMethodAura, input.mountTier ?? 0,
    input.getDebuffs?.('player') ?? [],
    input.outOfCombatMoveSpeed ?? 0,
    input.mountId,
  )
  const enemyVisuals = enemies.filter((e) => e.actorState !== 'dead' && e.combatEntity.alive).map((e) => buildEnemyVisual(e, input.selectedTargetId, input.getSeals(e.id), input.getDebuffs?.(e.id) ?? []))
  const autoAttackEnabled = combatSlice.autoCombatModeV2 === true ? combatSlice.autoCastBySlot?.auto !== false : Boolean(combatSlice.autoCombatEnabled && combatSlice.autoCastBySlot?.auto !== false)
  const skillSlots = buildSkillSlotsHudState(input.skillsBySlot, player, input.lockedSlots, input.resolveEffectiveMpCost, autoAttackEnabled, input.agileActiveMeta)

  return {
    snapshotTimestampMs: input.nowMs,
    eventCursor: input.eventSeq,
    zoneId: input.zone?.id ?? worldSlice.currentZoneId,
    zoneTierIndex: input.zone?.zoneTierIndex ?? 0,
    player: playerVisual,
    enemies: enemyVisuals,
    selectedTargetId: input.selectedTargetId,
    skillSlots,
    vfxEvents: input.vfxEvents.map((ev) => (ev.vfx3d ? { ...ev, vfx3d: { ...ev.vfx3d } } : { ...ev })),
    audioEvents: input.audioEvents.map((ev) => (ev.worldPoint ? { ...ev, worldPoint: { x: ev.worldPoint.x, y: ev.worldPoint.y } } : { ...ev })),
    activeProjectiles: (input.activeProjectiles ?? []).map((p) => (p.vfx3d ? { ...p, vfx3d: { ...p.vfx3d } } : { ...p })),
    activeGroundZones: (input.activeGroundZones ?? []).map((z) => (z.vfx3d ? { ...z, vfx3d: { ...z.vfx3d } } : { ...z })),
    isInCombat: inCombat,
    autoCombatEnabled: combatSlice.autoCombatEnabled,
    autoAttackEnabled,
    isResting: effectiveResting,
    playerRealmId: playerSlice.realmId,
    playerSectId: playerSlice.sectId,
    combatExp: playerSlice.combatExp,
    insightCurrent: playerSlice.insightCurrent,
    totalInsightGained: playerSlice.totalInsightGained,
    staminaCurrent: playerSlice.staminaCurrent,
    staminaMax: playerSlice.staminaMax,
    chuThienRemainderSeconds: playerSlice.chuThienRemainderSeconds,
    simTickCount: tickerSnap.tickCount,
    simElapsedSeconds: tickerSnap.elapsedSimSeconds,
    ...buildOptionalSnapshotTail(input.scriptedDefeatReasonKey, input.bacMinhSatTran),
  }
}
