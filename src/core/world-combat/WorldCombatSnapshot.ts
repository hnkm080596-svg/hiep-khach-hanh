// Detached visual-state snapshot builder for 2.5D world combat.
// Returns deep-cloned snapshots so UI/Phaser reads cannot mutate core simulation state.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  BodyAuraKind, CombatSkillDef, GroundAuraKind, HeroStanceVisualMode, SkillSlotId, WeaponAuraKind,
} from '../contracts/combat'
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
import { computeFloatingSwordCount, findActiveMpScaledMultiStage } from './WorldBaguaAndYinYangTracker'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { findActivePassiveWardAuraSpec } from './WorldDirectionalVitalTracker'
import { computePlayerAgilityMoveProfile } from './WorldNavSteering'

export interface PlayerVisualSource extends WorldSpatialActor {
  readonly isMoving: boolean
  readonly isResting: boolean
  readonly attackPoseRemainingSec: number
  readonly activeAnimClip?: string | null
  readonly activeAnimSeq?: number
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
  readonly chargesBySlot?: ReadonlyMap<SkillSlotId, { readonly charges: number; readonly maxCharges: number; readonly rechargeRemainingSec: number }>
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
): string | undefined {
  if (player?.activeChannel && pose === 'attack') {
    return player.isMoving ? player.activeChannel.spec.moveAnimClip : player.activeChannel.spec.standAnimClip
  }
  if (pose !== 'attack' || !player || player.attackPoseRemainingSec <= 0 || !player.activeAnimClip) {
    return undefined
  }
  return player.activeAnimClip
}

function buildPlayerAnimAndAuraPatch(
  player: PlayerVisualSource | null,
  activeAnimClip: string | undefined,
  alive: boolean,
  passiveBodyAuraKind?: BodyAuraKind | null,
  stanceVisualMode?: HeroStanceVisualMode,
  floatingSwordCount?: number,
  baguaLitMask?: number,
): Pick<WorldActorVisualState, 'activeAnimClip' | 'activeAnimStartOffsetSec' | 'comboEntryMode' | 'bodyAuraKind' | 'stanceVisualMode' | 'floatingSwordCount' | 'baguaLitMask'> {
  return {
    ...(activeAnimClip
      ? {
          activeAnimClip,
          activeAnimStartOffsetSec: Number((player?.activeAnimStartOffsetSec ?? 0).toFixed(4)),
          ...(player?.comboEntryMode ? { comboEntryMode: player.comboEntryMode } : {}),
        }
      : {}),
    ...(passiveBodyAuraKind && alive ? { bodyAuraKind: passiveBodyAuraKind } : {}),
    ...(alive && stanceVisualMode && stanceVisualMode !== 'standard' ? { stanceVisualMode } : {}),
    ...(alive && floatingSwordCount !== undefined ? { floatingSwordCount } : {}),
    ...(alive && baguaLitMask !== undefined ? { baguaLitMask } : {}),
  }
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
  passiveBodyAuraKind?: BodyAuraKind | null,
  passiveGroundAuraKind?: GroundAuraKind | null,
  stanceVisualMode?: HeroStanceVisualMode,
  floatingSwordCount?: number,
  baguaLitMask?: number,
): WorldActorVisualState {
  const ce = player?.combatEntity
  const alive = ce ? ce.alive : true
  const pose = resolvePlayerPose(player, alive)
  const activeAnimClip = resolvePlayerActiveAnimClip(player, pose)
  const profile = computePlayerAgilityMoveProfile({
    dexterity: ce?.stats.dexterity ?? playerSlice.baseStats.dexterity,
    speedStat: ce?.stats.speed ?? 100,
    skillMoveSpeedMultiplier: ce?.stats.moveSpeedMultiplier ?? 1,
  })

  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: playerSlice.spritePackId,
    displayName: ce?.name ?? 'Hiệp Khách',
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
    earthArmor: ce?.currentEarthArmor ?? 0,
    alive,
    moveSpeedPxPerSec: profile.moveSpeedPxPerSec,
    isMoving: Boolean(player?.isMoving),
    isResting: Boolean(player?.isResting),
    isSelectedTarget: false,
    hitFlashRemainingMs: player?.hurtFlashRemainingMs ?? 0,
    activeSeals: [...playerSeals],
    parryCooldownSec: Number((player?.parryCooldownRemainingSec ?? 0).toFixed(2)),
    parryAvailable,
    iFrameRemainingSec: Number((player?.iFrameRemainingSec ?? 0).toFixed(2)),
    combatStamina: Number((player?.combatStamina ?? 100).toFixed(2)),
    maxCombatStamina: player?.maxCombatStamina ?? 100,
    equippedWeaponType,
    activeAnimSeq: player?.activeAnimSeq ?? 0,
    ...buildPlayerAnimAndAuraPatch(player, activeAnimClip, alive, passiveBodyAuraKind, stanceVisualMode, floatingSwordCount, baguaLitMask),
    ...buildPlayerTransformPatch(activeTransformVisual, passiveGroundAuraKind, alive),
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
  const hurtRemainingSec = Math.max(0, enemy.hurtAnimRemainingSec ?? 0)
  let pose: WorldActorPose = 'idle'
  if (!enemy.combatEntity.alive || enemy.actorState === 'dead') pose = 'die'
  else if (hurtRemainingSec > 0 || enemy.hitFlashRemainingMs > 0) pose = 'hurt'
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
    ...(enemy.activeHurtClip ? { activeHurtClip: enemy.activeHurtClip } : {}),
    hurtAnimSeq: enemy.hurtAnimSeq ?? 0,
    hurtAnimRemainingSec: Number(hurtRemainingSec.toFixed(4)),
    activeSeals: [...seals],
    ...(debuffs.length > 0 ? { activeDebuffs: [...debuffs] } : {}),
    postureBreakStacks: enemy.postureBreakStacks ?? 0,
    breakGauge: Math.round(enemy.breakGauge ?? 0),
    maxBreakGauge: enemy.maxBreakGauge ?? 0,
    isBroken: (enemy.brokenRemainingSec ?? 0) > 0,
  }
}

function buildSkillSlotsHudState(
  skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  player: PlayerVisualSource | null,
  lockedSlots?: ReadonlySet<SkillSlotId>,
): WorldSkillSlotHudState[] {
  return SLOTS_ORDER.map((slotId) => {
    const def = skillsBySlot[slotId]
    const remCd = player?.cooldownBySlot.get(slotId) ?? 0
    const liveCharge = player?.chargesBySlot?.get(slotId)
    const chargeInfo =
      liveCharge ?? ((def.maxCharges ?? 1) > 1 ? { charges: def.maxCharges!, maxCharges: def.maxCharges!, rechargeRemainingSec: 0 } : null)
    const effectiveRemCd = chargeInfo && chargeInfo.charges <= 0 ? Math.max(remCd, chargeInfo.rechargeRemainingSec) : remCd
    const hasCharge = !chargeInfo || chargeInfo.charges > 0
    const hasMp = (player?.combatEntity.currentMp ?? 0) >= def.mpCost
    const locked = lockedSlots?.has(slotId) ?? false
    const isPassive = Boolean(def.isPassiveSlot)
    return {
      slotId,
      keyLabel: SLOT_KEY_LABELS[slotId],
      skillId: def.skillId,
      nameKey: def.nameKey,
      element: def.element,
      mpCost: def.mpCost,
      cooldownSec: def.cooldownSec,
      remainingCooldownSec: Number(effectiveRemCd.toFixed(2)),
      engageRangePx: def.engageRangePx,
      isReady: !locked && !isPassive && hasCharge && effectiveRemCd <= 0.001 && hasMp && Boolean(player?.combatEntity.alive),
      locked,
      ...(isPassive ? { isPassive: true } : {}),
      ...(chargeInfo ? { charges: chargeInfo.charges, maxCharges: chargeInfo.maxCharges } : {}),
    }
  })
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
  readonly stanceVisualMode?: HeroStanceVisualMode
  readonly barrageFloatingSwordCount?: number | null
  readonly activeBodyAuraOverride?: BodyAuraKind | null
  readonly passiveGroundAuraKind?: GroundAuraKind | null
  readonly baguaLitMask?: number
  readonly activeTransformVisual?: {
    readonly buffId: string
    readonly remainingSec: number
    readonly weaponAuraKind?: WeaponAuraKind
    readonly groundAuraKind?: GroundAuraKind
  } | null
}): WorldCombatStateSnapshot {
  const { player, enemies, playerSlice, worldSlice, combatSlice, tickerSnap } = input
  const passiveWardSpec = findActivePassiveWardAuraSpec(input.skillsBySlot, input.lockedSlots)
  const mpScaledSpec = findActiveMpScaledMultiStage(input.skillsBySlot, input.lockedSlots)
  const isFloatingBackSwords = input.stanceVisualMode === 'floating_back_swords'
  const floatingSwords = isFloatingBackSwords
    ? (input.barrageFloatingSwordCount ?? computeFloatingSwordCount(player?.combatEntity.currentMp ?? 0, mpScaledSpec))
    : undefined
  const fallbackStanceAura: BodyAuraKind | null = isFloatingBackSwords ? 'floating_back_swords' : null
  const bodyAura = input.activeBodyAuraOverride ?? passiveWardSpec?.bodyAuraKind ?? fallbackStanceAura
  const playerVisual = buildPlayerVisual(
    playerSlice, worldSlice, player, input.getSeals('player'), input.parryAvailable ?? true,
    input.equippedWeaponType ?? 'fist', input.natalWeapon, input.activeTransformVisual,
    bodyAura, input.passiveGroundAuraKind ?? null, input.stanceVisualMode, floatingSwords, input.baguaLitMask,
  )
  const enemyVisuals = enemies
    .filter((e) => e.actorState !== 'dead' && e.combatEntity.alive)
    .map((e) => buildEnemyVisual(e, input.selectedTargetId, input.getSeals(e.id), input.getDebuffs?.(e.id) ?? []))
  const skillSlots = buildSkillSlotsHudState(input.skillsBySlot, player, input.lockedSlots)
  const inCombat = enemies.some((e) => e.actorState === 'chase' || e.actorState === 'windup' || e.actorState === 'attack')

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
