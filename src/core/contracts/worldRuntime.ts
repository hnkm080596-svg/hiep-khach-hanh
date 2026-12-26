// Detached visual-state snapshot contracts for 2.5D world rendering, spawns, and VFX events.
// Enforces canonical Level B pose vocabulary (uses 'rest' for recuperation).

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'
import { REALM_IDS } from '../foundation/realm'
import { COMPASS_DIRECTIONS } from '../foundation/spatial25d'
import { audioTriggerEventSchema } from './audio'
import { natalWeaponVisualSchema } from './natalWeapon'
import { weaponQualificationKeySchema } from './qualifications'
import {
  BODY_AURA_KINDS,
  DEBUFF_VISUAL_KINDS,
  GROUND_AURA_KINDS,
  SAFE_ASSET_PACK_ID_RE,
  WEAPON_AURA_KINDS,
  elementOrPhysicalSchema,
  heroBattleStanceIdSchema,
  heroStanceVisualModeSchema,
  skillSlotIdSchema,
  skillVfx3dSpecSchema,
  skillVfxAnchorPlaneSchema,
  worldPointSchema,
} from './combat'

export const WORLD_ACTOR_POSES = [
  'idle',
  'walk',
  'run',
  'attack',
  'hurt',
  'die',
  'rest',
] as const

export const worldActorPoseSchema = z.enum(WORLD_ACTOR_POSES)
export type WorldActorPose = z.infer<typeof worldActorPoseSchema>

const WORLD_ENEMY_TIERS = ['normal', 'elite', 'leader', 'boss'] as const
export const ENEMY_TELEGRAPH_KIND_VALUES = ['amber_directional', 'crimson_heavy'] as const
export type EnemyTelegraphVisualKind = (typeof ENEMY_TELEGRAPH_KIND_VALUES)[number]

export const ENEMY_TELEGRAPH_SHAPE_VALUES = [
  'melee_cleave',
  'thrust_line',
  'cone_aoe',
  'circle_aoe',
  'expanding_ring',
  'projectile_volley',
  'poison_ground_zone',
] as const
export type EnemyTelegraphShapeKind = (typeof ENEMY_TELEGRAPH_SHAPE_VALUES)[number]

export const worldEnemyTierSchema = z.enum(WORLD_ENEMY_TIERS)
export type WorldEnemyTier = z.infer<typeof worldEnemyTierSchema>

const WORLD_ENEMY_BEHAVIOR_TYPES = [
  'passive',
  'aggressive',
  'pack_defensive',
  'boss',
] as const
const worldEnemyBehaviorTypeSchema = z.enum(WORLD_ENEMY_BEHAVIOR_TYPES)

export const elementSealBadgeVisualSchema = z
  .object({
    element: z.enum(ELEMENTS),
    stacks: z.number().int().positive(),
    remainingSec: z.number().finite().nonnegative(),
  })
  .strict()

export type ElementSealBadgeVisual = z.infer<typeof elementSealBadgeVisualSchema>

// 4-cardinal directional vital bitmask: bit0(1)=South(+y/+Z), bit1(2)=East(+x/+X), bit2(4)=North(-y/-Z), bit3(8)=West(-x/-X).
export const actorDebuffVisualSchema = z
  .object({
    debuffId: z.string().min(1),
    visualKind: z.enum(DEBUFF_VISUAL_KINDS),
    stacks: z.number().int().positive(),
    maxStacks: z.number().int().positive(),
    completed: z.boolean().optional(),
    maxHpReductionPercent: z.number().finite().nonnegative().optional(),
    vitalMask: z.number().int().min(0).max(15).optional(),
    baguaLitMask: z.number().int().min(0).max(255).optional(),
    windupAmplified: z.boolean().optional(),
    yinLit: z.boolean().optional(),
    yangLit: z.boolean().optional(),
    remainingSec: z.number().finite().nonnegative().optional(),
  })
  .strict()

export type ActorDebuffVisual = z.infer<typeof actorDebuffVisualSchema>

export const heartMethodAuraVisualSchema = z
  .object({
    scrollId: z.string().min(1),
    tier: z.number().int().min(1).max(5),
    reactiveIntensity01: z.number().finite().min(0).max(1),
    reactivePulseSeq: z.number().int().nonnegative(),
    stackRatio01: z.number().finite().min(0).max(1),
  })
  .strict()

export type HeartMethodAuraVisualState = z.infer<typeof heartMethodAuraVisualSchema>

export const worldActorVisualStateSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(['player', 'enemy']),
    templateId: z.string().min(1),
    spritePackId: z.string().regex(SAFE_ASSET_PACK_ID_RE),
    hairId: z.string().min(1).max(64).optional(),
    outfitId: z.string().min(1).max(64).optional(),
    displayName: z.string().min(1),
    nameKey: z.string().min(1).optional(),
    x: z.number().finite(),
    y: z.number().finite(),
    facing: z.enum(COMPASS_DIRECTIONS),
    aimAngleRad: z.number().finite().optional(),
    pose: worldActorPoseSchema,
    hp: z.number().finite().nonnegative(),
    maxHp: z.number().finite().positive(),
    mp: z.number().finite().nonnegative(),
    maxMp: z.number().finite().nonnegative(),
    ward: z.number().finite().nonnegative(),
    earthArmor: z.number().finite().nonnegative().optional(),
    alive: z.boolean(),
    moveSpeedPxPerSec: z.number().finite().nonnegative(),
    currentMoveSpeedPxPerSec: z.number().finite().nonnegative().optional(),
    attackSpeed: z.number().finite().min(0.5).max(2.5).optional(),
    mountTier: z.number().int().min(0).max(10).optional(),
    mountId: z.string().min(1).optional(),
    isMoving: z.boolean(),
    isBackpedaling: z.boolean().optional(),
    isResting: z.boolean(),
    isSelectedTarget: z.boolean(),
    tier: worldEnemyTierSchema.optional(),
    element: elementOrPhysicalSchema.optional(),
    hitFlashRemainingMs: z.number().finite().nonnegative(),
    activeSeals: z.array(elementSealBadgeVisualSchema),
    natalWeaponVisual: natalWeaponVisualSchema.optional(),
    iFrameRemainingSec: z.number().finite().nonnegative().optional(),
    battleStamina: z.number().finite().nonnegative().optional(),
    maxBattleStamina: z.number().finite().positive().optional(),
    battleStaminaRegenPerSec: z.number().finite().nonnegative().optional(),
    postureBreakStacks: z.number().int().nonnegative().optional(),
    breakGauge: z.number().finite().nonnegative().optional(),
    maxBreakGauge: z.number().finite().nonnegative().optional(),
    windupProgressPct: z.number().finite().min(0).max(100).optional(),
    isBroken: z.boolean().optional(),
    equippedWeaponType: weaponQualificationKeySchema.optional(),
    inCombat: z.boolean().optional(),
    battleStanceId: heroBattleStanceIdSchema.optional(),
    stanceVisualMode: heroStanceVisualModeSchema.optional(),
    floatingSwordCount: z.number().int().min(0).max(8).optional(),
    baguaLitMask: z.number().int().min(0).max(255).optional(),
    activeAnimClip: z.string().min(1).optional(),
    activeAnimSeq: z.number().int().nonnegative().optional(),
    activeAnimStartOffsetSec: z.number().finite().nonnegative().optional(),
    animTimeScale: z.number().finite().min(0.35).max(3.5).optional(),
    airborneHeightM: z.number().finite().min(0).max(5).optional(),
    airborneStage: z.number().int().min(0).max(2).optional(),
    langBaStanceActive: z.boolean().optional(),
    langBaPalaceRadiusM: z.number().finite().positive().max(8).optional(),
    langBaBacMinhFusionActive: z.boolean().optional(),
    activeHurtClip: z.string().min(1).optional(),
    hurtAnimSeq: z.number().int().nonnegative().optional(),
    hurtAnimRemainingSec: z.number().finite().nonnegative().optional(),
    comboEntryMode: z.enum(['chained', 'from_stance']).optional(),
    weaponAuraKind: z.enum(WEAPON_AURA_KINDS).optional(),
    bodyAuraKind: z.enum(BODY_AURA_KINDS).optional(),
    groundAuraKind: z.enum(GROUND_AURA_KINDS).optional(),
    heartMethodAura: heartMethodAuraVisualSchema.optional(),
    activeTransformBuffId: z.string().min(1).optional(),
    activeTransformBuffRemainingSec: z.number().finite().nonnegative().optional(),
    bossPhase: z.number().int().min(1).max(2).optional(),
    jx1Auras: z.array(z.string().min(1)).optional(),
    activeTelegraphKind: z.enum(ENEMY_TELEGRAPH_KIND_VALUES).optional(),
    activeSkillId: z.string().min(1).optional(),
    activeSkillNameKey: z.string().min(1).optional(),
    enragedActive: z.boolean().optional(),
    telegraphShape: z.enum(ENEMY_TELEGRAPH_SHAPE_VALUES).optional(),
    telegraphArcAngleDeg: z.number().finite().min(0).max(360).optional(),
    telegraphInnerRadiusPx: z.number().finite().nonnegative().optional(),
    telegraphDurationMs: z.number().finite().positive().optional(),
    activeDebuffs: z.array(actorDebuffVisualSchema).optional(),
  })
  .strict()

export type WorldActorVisualState = z.infer<typeof worldActorVisualStateSchema>

export const worldEnemySpawnSpecSchema = z
  .object({
    spawnId: z.string().min(1),
    zoneId: z.string().min(1),
    templateId: z.string().min(1),
    spritePackId: z.string().regex(SAFE_ASSET_PACK_ID_RE),
    nameKey: z.string().min(1),
    tier: worldEnemyTierSchema,
    realmId: z.enum(REALM_IDS),
    zoneTierIndex: z.number().int().min(0).max(5),
    element: elementOrPhysicalSchema,
    behaviorType: worldEnemyBehaviorTypeSchema,
    position: worldPointSchema,
    patrolWaypoints: z.array(worldPointSchema).optional(),
    count: z.number().int().positive(),
    spawnRadiusPx: z.number().finite().nonnegative(),
    aggroRadiusPx: z.number().finite().nonnegative(),
    attackRangePx: z.number().finite().positive(),
    leashRadiusPx: z.number().finite().positive(),
    respawnMs: z.number().finite().nonnegative(),
    isImmortalDummy: z.boolean().optional(),
  })
  .strict()

export type WorldEnemySpawnSpec = z.infer<typeof worldEnemySpawnSpecSchema>

const SKILL_VFX_EVENT_KINDS = [
  'skill_burst',
  'reaction_burst',
  'projectile',
  'telegraph',
  'floating_text',
  'heal_pulse',
  'death_dissolve',
  'respawn_beam',
  'parry_clash',
] as const

export const skillVfxEventSchema = z
  .object({
    id: z.string().min(1),
    seq: z.number().int().nonnegative().optional(),
    kind: z.enum(SKILL_VFX_EVENT_KINDS),
    burstKind: z.string().min(1),
    vfxPackId: z.string().regex(SAFE_ASSET_PACK_ID_RE).nullable(),
    x: z.number().finite(),
    y: z.number().finite(),
    fromX: z.number().finite().optional(),
    fromY: z.number().finite().optional(),
    rotationRad: z.number().finite(),
    radiusPx: z.number().finite().nonnegative(),
    worldScale: z.number().finite().positive(),
    anchorPlane: skillVfxAnchorPlaneSchema,
    verticalOffsetPx: z.number().finite(),
    element: elementOrPhysicalSchema,
    reactionId: z.string().min(1).optional(),
    reactionRelation: z.enum(['sinh', 'khac']).optional(),
    isCrit: z.boolean().optional(),
    amount: z.number().finite().optional(),
    labelText: z.string().optional(),
    delayMs: z.number().finite().nonnegative(),
    ttlMs: z.number().finite().positive(),
    contactDelayMs: z.number().finite().nonnegative().optional(),
    attackSpeedScale: z.number().finite().min(0.5).max(2.5).optional(),
    hasBellWardVisual: z.boolean().optional(),
    activeTelegraphKind: z.enum(ENEMY_TELEGRAPH_KIND_VALUES).optional(),
    telegraphShape: z.enum(ENEMY_TELEGRAPH_SHAPE_VALUES).optional(),
    telegraphArcAngleDeg: z.number().finite().min(0).max(360).optional(),
    telegraphInnerRadiusPx: z.number().finite().nonnegative().optional(),
    telegraphDurationMs: z.number().finite().positive().optional(),
    vfx3d: skillVfx3dSpecSchema.optional(),
  })
  .strict()

export type SkillVfxEvent = z.infer<typeof skillVfxEventSchema>

export const worldProjectileVisualStateSchema = z
  .object({
    projectileId: z.string().min(1),
    ownerId: z.string().min(1),
    skillId: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite(),
    vx: z.number().finite(),
    vy: z.number().finite(),
    rotationRad: z.number().finite(),
    radiusPx: z.number().finite().positive(),
    element: elementOrPhysicalSchema,
    vfx3d: skillVfx3dSpecSchema.optional(),
  })
  .strict()

export type WorldProjectileVisualState = z.infer<typeof worldProjectileVisualStateSchema>

export const worldGroundZoneVisualStateSchema = z
  .object({
    zoneId: z.string().min(1),
    ownerId: z.string().min(1),
    skillId: z.string().min(1),
    zoneVisualId: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite(),
    radiusPx: z.number().finite().positive(),
    remainingSec: z.number().finite().nonnegative(),
    durationSec: z.number().finite().positive(),
    element: elementOrPhysicalSchema,
    vfx3d: skillVfx3dSpecSchema.optional(),
  })
  .strict()

export type WorldGroundZoneVisualState = z.infer<typeof worldGroundZoneVisualStateSchema>

export const worldSkillSlotHudStateSchema = z
  .object({
    slotId: skillSlotIdSchema,
    keyLabel: z.string().min(1),
    skillId: z.string().min(1),
    nameKey: z.string().min(1),
    element: elementOrPhysicalSchema,
    mpCost: z.number().finite().nonnegative(),
    cooldownSec: z.number().finite().nonnegative(),
    remainingCooldownSec: z.number().finite().nonnegative(),
    engageRangePx: z.number().finite().nonnegative(),
    isReady: z.boolean(),
    locked: z.boolean().optional(),
    isPassive: z.boolean().optional(),
    isToggleActive: z.boolean().optional(),
    isActive: z.boolean().optional(),
    activeRemainingSec: z.number().finite().min(0).optional(),
    activeDurationSec: z.number().finite().min(0).optional(),
    isFusionActive: z.boolean().optional(),
    autoCastEnabled: z.boolean().optional(),
    charges: z.number().int().nonnegative().optional(),
    maxCharges: z.number().int().positive().optional(),
  })
  .strict()

export type WorldSkillSlotHudState = z.infer<typeof worldSkillSlotHudStateSchema>

export const bacMinhSatTranBeamVisualSchema = z
  .object({
    id: z.string().min(1),
    originX: z.number().finite(),
    originY: z.number().finite(),
    aimAngleRad: z.number().finite(),
    lengthPx: z.number().finite().positive(),
    halfWidthM: z.number().finite().positive(),
    progress01: z.number().finite().min(0).max(1),
    discharging: z.boolean(),
  })
  .strict()

export type BacMinhSatTranBeamVisualState = z.infer<typeof bacMinhSatTranBeamVisualSchema>

export const bacMinhSatTranRingVisualSchema = z
  .object({
    id: z.string().min(1),
    innerRadiusM: z.number().finite().nonnegative(),
    outerRadiusM: z.number().finite().positive(),
    progress01: z.number().finite().min(0).max(1),
    discharging: z.boolean(),
  })
  .strict()

export type BacMinhSatTranRingVisualState = z.infer<typeof bacMinhSatTranRingVisualSchema>

export const bacMinhSatTranVisualStateSchema = z
  .object({
    active: z.boolean(),
    zoneId: z.string().min(1),
    centerX: z.number().finite(),
    centerY: z.number().finite(),
    emitterRadiusM: z.number().finite().positive(),
    containmentRadiusM: z.number().finite().positive(),
    elapsedSec: z.number().finite().nonnegative(),
    durationSec: z.number().finite().positive(),
    remainingSec: z.number().finite().nonnegative(),
    beams: z.array(bacMinhSatTranBeamVisualSchema),
    rings: z.array(bacMinhSatTranRingVisualSchema),
    shatterBurstSeq: z.number().int().nonnegative(),
  })
  .strict()

export type BacMinhSatTranVisualState = z.infer<typeof bacMinhSatTranVisualStateSchema>

export const worldCombatStateSnapshotSchema = z
  .object({
    snapshotTimestampMs: z.number().finite().nonnegative(),
    eventCursor: z.number().int().nonnegative().optional(),
    zoneId: z.string().min(1),
    zoneTierIndex: z.number().int().min(0).max(5),
    player: worldActorVisualStateSchema,
    enemies: z.array(worldActorVisualStateSchema),
    selectedTargetId: z.string().min(1).nullable(),
    skillSlots: z.array(worldSkillSlotHudStateSchema),
    vfxEvents: z.array(skillVfxEventSchema),
    audioEvents: z.array(audioTriggerEventSchema),
    activeProjectiles: z.array(worldProjectileVisualStateSchema).optional(),
    activeGroundZones: z.array(worldGroundZoneVisualStateSchema).optional(),
    bacMinhSatTran: bacMinhSatTranVisualStateSchema.optional(),
    isInCombat: z.boolean(),
    autoCombatEnabled: z.boolean(),
    autoAttackEnabled: z.boolean().optional(),
    isResting: z.boolean(),
    playerRealmId: z.enum(REALM_IDS),
    playerSectId: z.string().min(1).nullable(),
    combatExp: z.number().finite().nonnegative(),
    insightCurrent: z.number().finite().nonnegative(),
    totalInsightGained: z.number().finite().nonnegative(),
    staminaCurrent: z.number().finite().nonnegative(),
    staminaMax: z.number().finite().positive(),
    chuThienRemainderSeconds: z.number().finite().min(0).lt(1440),
    simTickCount: z.number().int().nonnegative(),
    simElapsedSeconds: z.number().finite().nonnegative(),
    worldTimeOfDay01: z.number().finite().min(0).lt(1).optional(),
    worldDayCount: z.number().int().min(1).optional(),
    scriptedDefeatReasonKey: z.string().min(1).optional(),
  })
  .strict()

export type WorldCombatStateSnapshot = z.infer<typeof worldCombatStateSnapshotSchema>
