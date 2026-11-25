// Detached visual-state snapshot builder for 2.5D world combat.
// Returns deep-cloned snapshots so UI/Phaser reads cannot mutate core simulation state.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, GroundAuraKind, SkillSlotId, WeaponAuraKind } from '../contracts/combat'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type {
  ActorDebuffVisual,
  ElementSealBadgeVisual,
  SkillVfxEvent,
  WorldActorPose,
  WorldActorVisualState,
  WorldCombatStateSnapshot,
  WorldGroundZoneVisualState,
  WorldProjectileVisualState,
  WorldSkillSlotHudState,
} from '../contracts/worldRuntime'
import type { CompassDirection } from '../foundation/spatial25d'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldSpatialActor } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { computePlayerAgilityMoveProfile } from './WorldNavSteering'

export interface PlayerVisualSource extends WorldSpatialActor {
  readonly isMoving: boolean
  readonly isResting: boolean
  readonly attackPoseRemainingSec: number
  readonly activeAnimClip?: string | null
  readonly activeAnimStartOffsetSec?: number
  readonly comboEntryMode?: 'chained' | 'from_stance' | null
  readonly activeChannel?: { readonly spec: { readonly standAnimClip: string; readonly moveAnimClip: string } } | null
  readonly hurtFlashRemainingMs: number
  readonly parryCooldownRemainingSec?: number
  readonly parryWindowRemainingSec?: number
  readonly riposteRemainingSec?: number
  readonly iFrameRemainingSec?: number
  readonly combatStamina?: number
  readonly maxCombatStamina?: number
  readonly cooldownBySlot: ReadonlyMap<SkillSlotId, number>
}

const SLOTS_ORDER: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']
const SLOT_KEY_LABELS: Readonly<Record<SkillSlotId, string>> = {
  auto: '1',
  special: '2',
  agile: '3',
  ultimate: '4',
}

function resolvePlayerPose(player: PlayerVisualSource | null, alive: boolean): WorldActorPose {
  if (!alive) return 'die'
  if (player?.isResting) return 'rest'
  if (player?.activeChannel || (player?.attackPoseRemainingSec ?? 0) > 0) return 'attack'
  if ((player?.hurtFlashRemainingMs ?? 0) > 0) return 'hurt'
  if (player?.isMoving) return 'run'
  return 'idle'
}

function buildPlayerNatalWeaponPatch(natalWeapon?: NatalWeaponSlice): Pick<WorldActorVisualState, 'natalWeaponVisual'> {
  if (!natalWeapon || natalWeapon.stage < 3) return {}
  return { natalWeaponVisual: { weaponType: natalWeapon.weaponType, stage: natalWeapon.stage } }
}

function buildPlayerTransformPatch(
  activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null,
): Pick<WorldActorVisualState, 'activeTransformBuffId' | 'activeTransformBuffRemainingSec' | 'weaponAuraKind' | 'groundAuraKind'> {
  if (!activeTransformVisual) return {}
  return {
    activeTransformBuffId: activeTransformVisual.buffId,
    activeTransformBuffRemainingSec: Number(activeTransformVisual.remainingSec.toFixed(2)),
    ...(activeTransformVisual.weaponAuraKind ? { weaponAuraKind: activeTransformVisual.weaponAuraKind } : {}),
    ...(activeTransformVisual.groundAuraKind ? { groundAuraKind: activeTransformVisual.groundAuraKind } : {}),
  }
}

function resolvePlayerActiveAnimClip(
  player: PlayerVisualSource | null,
  pose: WorldActorPose,
): string | undefined {
  if (player?.activeChannel && pose === 'attack') {
    return player.isMoving ? player.activeChannel.spec.moveAnimClip : player.activeChannel.spec.standAnimClip
  }
  if (pose !== 'attack' || !player || player.attackPoseRemainingSec <= 0 || !player.activeAnimClip) {
    return undefined
  }
  return player.activeAnimClip
}

function buildPlayerVisual(
  playerSlice: PlayerSlice,
  worldSlice: WorldSlice,
  player: PlayerVisualSource | null,
  playerSeals: readonly ElementSealBadgeVisual[],
  parryAvailable: boolean,
  equippedWeaponType: WeaponQualificationKey,
  natalWeapon?: NatalWeaponSlice,
  activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null,
): WorldActorVisualState {
  const alive = player ? player.combatEntity.alive : true
  const pose = resolvePlayerPose(player, alive)
  const activeAnimClip = resolvePlayerActiveAnimClip(player, pose)
  const profile = computePlayerAgilityMoveProfile({
    dexterity: player?.combatEntity.stats.dexterity ?? playerSlice.baseStats.dexterity,
    speedStat: player?.combatEntity.stats.speed ?? 100,
    skillMoveSpeedMultiplier: player?.combatEntity.stats.moveSpeedMultiplier ?? 1,
  })

  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: playerSlice.spritePackId,
    displayName: player?.combatEntity.name ?? 'Hiệp Khách',
    x: player?.position.x ?? worldSlice.position.x,
    y: player?.position.y ?? worldSlice.position.y,
    facing: (player?.facing ?? worldSlice.facing) as CompassDirection,
    aimAngleRad: Number((player?.aimAngleRad ?? 0).toFixed(4)),
    pose,
    hp: player?.combatEntity.currentHp ?? 100,
    maxHp: player?.combatEntity.maxHp ?? 100,
    mp: player?.combatEntity.currentMp ?? 80,
    maxMp: player?.combatEntity.maxMp ?? 80,
    ward: (player?.combatEntity.currentWard ?? 0) + (player?.combatEntity.externalWard?.amount ?? 0),
    earthArmor: player?.combatEntity.currentEarthArmor ?? 0,
    alive,
    moveSpeedPxPerSec: profile.moveSpeedPxPerSec,
    isMoving: player?.isMoving ?? false,
    isResting: player?.isResting ?? false,
    isSelectedTarget: false,
    hitFlashRemainingMs: player?.hurtFlashRemainingMs ?? 0,
    activeSeals: [...playerSeals],
    parryCooldownSec: Number((player?.parryCooldownRemainingSec ?? 0).toFixed(2)),
    parryAvailable,
    iFrameRemainingSec: Number((player?.iFrameRemainingSec ?? 0).toFixed(2)),
    combatStamina: Number((player?.combatStamina ?? 100).toFixed(2)),
    maxCombatStamina: player?.maxCombatStamina ?? 100,
    equippedWeaponType,
    ...(activeAnimClip
      ? {
          activeAnimClip,
          activeAnimStartOffsetSec: Number((player?.activeAnimStartOffsetSec ?? 0).toFixed(4)),
          ...(player?.comboEntryMode ? { comboEntryMode: player.comboEntryMode } : {}),
        }
      : {}),
    ...buildPlayerTransformPatch(activeTransformVisual),
    ...buildPlayerNatalWeaponPatch(natalWeapon),
  }
}

function buildEnemyVisual(
  enemy: WorldEnemyActor,
  selectedTargetId: string | null,
  seals: readonly ElementSealBadgeVisual[],
  debuffs: readonly ActorDebuffVisual[],
): WorldActorVisualState {
  const enemyMoving = Boolean(enemy.isMoving)
  let pose: WorldActorPose = 'idle'
  if (!enemy.combatEntity.alive || enemy.actorState === 'dead') pose = 'die'
  else if (enemy.hitFlashRemainingMs > 0) pose = 'hurt'
  else if (enemy.actorState === 'windup' || enemy.actorState === 'attack') pose = 'attack'
  else if (enemyMoving) {
    pose = enemy.actorState === 'chase' || enemy.actorState === 'leash' ? 'run' : 'walk'
  }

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
    earthArmor: enemy.combatEntity.currentEarthArmor,
    alive: enemy.combatEntity.alive,
    moveSpeedPxPerSec: enemy.actorState === 'chase' ? 110 : 46,
    isMoving: enemyMoving,
    isResting: false,
    isSelectedTarget: selectedTargetId === enemy.id,
    tier: enemy.spawnSpec.tier,
    element: enemy.spawnSpec.element,
    hitFlashRemainingMs: enemy.hitFlashRemainingMs,
    activeSeals: [...seals],
    ...(debuffs.length > 0 ? { activeDebuffs: [...debuffs] } : {}),
    postureBreakStacks: enemy.postureBreakStacks ?? 0,
    breakGauge: Math.round(enemy.breakGauge ?? 0),
    maxBreakGauge: enemy.maxBreakGauge ?? 0,
    isBroken: (enemy.brokenRemainingSec ?? 0) > 0,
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
  readonly parryAvailable?: boolean
  readonly equippedWeaponType?: WeaponQualificationKey
  readonly lockedSlots?: ReadonlySet<SkillSlotId>
  readonly natalWeapon?: NatalWeaponSlice
  readonly activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null
}): WorldCombatStateSnapshot {
  const { player, enemies, playerSlice, worldSlice, combatSlice, tickerSnap } = input
  const playerVisual = buildPlayerVisual(
    playerSlice,
    worldSlice,
    player,
    input.getSeals('player'),
    input.parryAvailable ?? true,
    input.equippedWeaponType ?? 'fist',
    input.natalWeapon,
    input.activeTransformVisual,
  )
  const enemyVisuals = enemies
    .filter((e) => e.actorState !== 'dead' && e.combatEntity.alive)
    .map((e) => buildEnemyVisual(e, input.selectedTargetId, input.getSeals(e.id), input.getDebuffs?.(e.id) ?? []))

  const skillSlots: WorldSkillSlotHudState[] = SLOTS_ORDER.map((slotId) => {
    const def = input.skillsBySlot[slotId]
    const remCd = player?.cooldownBySlot.get(slotId) ?? 0
    const hasMp = (player?.combatEntity.currentMp ?? 0) >= def.mpCost
    const locked = input.lockedSlots?.has(slotId) ?? false
    const isPassive = Boolean(def.isPassiveSlot)
    return {
      slotId,
      keyLabel: SLOT_KEY_LABELS[slotId],
      skillId: def.skillId,
      nameKey: def.nameKey,
      element: def.element,
      mpCost: def.mpCost,
      cooldownSec: def.cooldownSec,
      remainingCooldownSec: Number(remCd.toFixed(2)),
      engageRangePx: def.engageRangePx,
      isReady: !locked && !isPassive && remCd <= 0.001 && hasMp && Boolean(player?.combatEntity.alive),
      locked,
      ...(isPassive ? { isPassive: true } : {}),
    }
  })

  const inCombat = enemies.some(
    (e) => e.actorState === 'chase' || e.actorState === 'windup' || e.actorState === 'attack',
  )

  return structuredClone({
    snapshotTimestampMs: input.nowMs,
    eventCursor: input.eventSeq,
    zoneId: input.zone?.id ?? worldSlice.currentZoneId,
    zoneTierIndex: input.zone?.zoneTierIndex ?? 0,
    player: playerVisual,
    enemies: enemyVisuals,
    selectedTargetId: input.selectedTargetId,
    skillSlots,
    vfxEvents: [...input.vfxEvents],
    audioEvents: [...input.audioEvents],
    activeProjectiles: [...(input.activeProjectiles ?? [])],
    activeGroundZones: [...(input.activeGroundZones ?? [])],
    isInCombat: inCombat,
    autoCombatEnabled: combatSlice.autoCombatEnabled,
    isResting: player?.isResting ?? false,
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
  })
}
