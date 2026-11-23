// Detached visual-state snapshot builder for 2.5D world combat.
// Returns deep-cloned snapshots so UI/Phaser reads cannot mutate core simulation state.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, SkillSlotId } from '../contracts/combat'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type {
  ElementSealBadgeVisual,
  SkillVfxEvent,
  WorldActorPose,
  WorldActorVisualState,
  WorldCombatStateSnapshot,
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
  readonly hurtFlashRemainingMs: number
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
  if ((player?.hurtFlashRemainingMs ?? 0) > 0) return 'hurt'
  if ((player?.attackPoseRemainingSec ?? 0) > 0) return 'attack'
  if (player?.isMoving) return 'run'
  return 'idle'
}

function buildPlayerNatalWeaponPatch(natalWeapon?: NatalWeaponSlice): Pick<WorldActorVisualState, 'natalWeaponVisual'> {
  if (!natalWeapon || natalWeapon.stage < 3) return {}
  return { natalWeaponVisual: { weaponType: natalWeapon.weaponType, stage: natalWeapon.stage } }
}

function buildPlayerVisual(
  playerSlice: PlayerSlice,
  worldSlice: WorldSlice,
  player: PlayerVisualSource | null,
  playerSeals: readonly ElementSealBadgeVisual[],
  natalWeapon?: NatalWeaponSlice,
): WorldActorVisualState {
  const alive = player ? player.combatEntity.alive : true
  const pose = resolvePlayerPose(player, alive)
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
    pose,
    hp: player?.combatEntity.currentHp ?? 100,
    maxHp: player?.combatEntity.maxHp ?? 100,
    mp: player?.combatEntity.currentMp ?? 80,
    maxMp: player?.combatEntity.maxMp ?? 80,
    ward: player?.combatEntity.currentWard ?? 0,
    earthArmor: player?.combatEntity.currentEarthArmor ?? 0,
    alive,
    moveSpeedPxPerSec: profile.moveSpeedPxPerSec,
    isMoving: player?.isMoving ?? false,
    isResting: player?.isResting ?? false,
    isSelectedTarget: false,
    hitFlashRemainingMs: player?.hurtFlashRemainingMs ?? 0,
    activeSeals: [...playerSeals],
    ...buildPlayerNatalWeaponPatch(natalWeapon),
  }
}

function buildEnemyVisual(
  enemy: WorldEnemyActor,
  selectedTargetId: string | null,
  seals: readonly ElementSealBadgeVisual[],
): WorldActorVisualState {
  let pose: WorldActorPose = 'idle'
  if (!enemy.combatEntity.alive || enemy.actorState === 'dead') pose = 'die'
  else if (enemy.hitFlashRemainingMs > 0) pose = 'hurt'
  else if (enemy.actorState === 'windup' || enemy.actorState === 'attack') pose = 'attack'
  else if (enemy.actorState === 'patrol' || enemy.actorState === 'chase' || enemy.actorState === 'leash') {
    pose = 'walk'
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
    pose,
    hp: enemy.combatEntity.currentHp,
    maxHp: enemy.combatEntity.maxHp,
    mp: enemy.combatEntity.currentMp,
    maxMp: enemy.combatEntity.maxMp,
    ward: enemy.combatEntity.currentWard,
    earthArmor: enemy.combatEntity.currentEarthArmor,
    alive: enemy.combatEntity.alive,
    moveSpeedPxPerSec: enemy.actorState === 'chase' ? 110 : 46,
    isMoving:
      enemy.actorState === 'patrol' || enemy.actorState === 'chase' || enemy.actorState === 'leash',
    isResting: false,
    isSelectedTarget: selectedTargetId === enemy.id,
    tier: enemy.spawnSpec.tier,
    element: enemy.spawnSpec.element,
    hitFlashRemainingMs: enemy.hitFlashRemainingMs,
    activeSeals: [...seals],
  }
}

export function buildDetachedWorldCombatSnapshot(input: {
  readonly zone: WorldZoneDef | null
  readonly player: PlayerVisualSource | null
  readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId: string | null
  readonly skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly getSeals: (actorId: string) => readonly ElementSealBadgeVisual[]
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly combatSlice: CombatSlice
  readonly tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number }
  readonly nowMs: number
  readonly eventSeq: number
  readonly vfxEvents: readonly SkillVfxEvent[]
  readonly audioEvents: readonly AudioTriggerEvent[]
  readonly natalWeapon?: NatalWeaponSlice
}): WorldCombatStateSnapshot {
  const { player, enemies, playerSlice, worldSlice, combatSlice, tickerSnap } = input
  const playerVisual = buildPlayerVisual(
    playerSlice,
    worldSlice,
    player,
    input.getSeals('player'),
    input.natalWeapon,
  )
  const enemyVisuals = enemies
    .filter((e) => e.actorState !== 'dead' && e.combatEntity.alive)
    .map((e) => buildEnemyVisual(e, input.selectedTargetId, input.getSeals(e.id)))

  const skillSlots: WorldSkillSlotHudState[] = SLOTS_ORDER.map((slotId) => {
    const def = input.skillsBySlot[slotId]
    const remCd = player?.cooldownBySlot.get(slotId) ?? 0
    const hasMp = (player?.combatEntity.currentMp ?? 0) >= def.mpCost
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
      isReady: remCd <= 0.001 && hasMp && Boolean(player?.combatEntity.alive),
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
