// Dedicated unit tests for WorldComboSystem (3-case 1.0x combo state machine)
// and live target-facing lock across skill casts and multi-hit channels (#639 / #640).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { LA_HAN_BAN_NHUOC_SKILLS } from '../sect/modules/thieu_lam/laHanBanNhuocSkills'
import { applyDaCauQuyenScalingToSkill } from '../heart-method/DaCauQuyenMastery'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { DEFAULT_COMBO_WINDOW_SEC, WorldComboSystem } from './WorldComboSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const LA_HAN_AUTO = LA_HAN_BAN_NHUOC_SKILLS[0]!

describe('WorldComboSystem (3-case 1.0x natural combo rules)', () => {
  it('Case A: chains directly on SAME target with animStartOffsetSec = chainStartFrame/fps and comboEntryMode = chained', () => {
    const combo = new WorldComboSystem()

    const r1 = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO,
      slotId: 'auto',
      weaponKey: 'fist',
      cooldownReductionPercent: 0,
      targetId: 'mob_a',
    })
    expect(r1.stageIndex).toBe(0)
    expect(r1.comboEntryMode).toBe('from_stance')
    expect(r1.animStartOffsetSec).toBe(0)
    expect(r1.cooldownSec).toBeCloseTo(0.5, 2)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(1)

    // Tick 0.50s (right at follow-through f12) -> still inside directChainRemainingSec -> Case A chained!
    combo.tick(0.5)
    const r2 = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO,
      slotId: 'auto',
      weaponKey: 'fist',
      cooldownReductionPercent: 0,
      targetId: 'mob_a',
    })
    expect(r2.stageIndex).toBe(1)
    expect(r2.comboEntryMode).toBe('chained')
    expect(r2.animStartOffsetSec).toBeCloseTo(3 / 24, 3)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(2)

    // Tick 0.375s -> Case A direct chain into Stage 3 finisher + Case C reset & comboCycleCooldownSec!
    combo.tick(0.375)
    const r3 = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO,
      slotId: 'auto',
      weaponKey: 'fist',
      cooldownReductionPercent: 0,
      targetId: 'mob_a',
    })
    expect(r3.stageIndex).toBe(2)
    expect(r3.comboEntryMode).toBe('chained')
    expect(r3.animStartOffsetSec).toBeCloseTo(3 / 24, 3)
    expect(r3.isFinisher).toBe(true)
    // Finisher plays full remaining animation (36/24 - 3/24 = 1.375s) and adds comboCycleCooldownSec (0.85s).
    expect(r3.attackPoseDurationSec).toBeCloseTo(33 / 24, 2)
    expect(r3.cooldownSec).toBeCloseTo(33 / 24 + 0.85, 2)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(0)
    expect(combo.getComboWindowRemainingSec(LA_HAN_AUTO.skillId)).toBe(0)
  })

  it('Case B: target switch returns hero to stance cleanly while keeping Stage 3 alive inside 2.5s comboWindow with animStartOffsetSec = 0', () => {
    const combo = new WorldComboSystem()
    const fakePlayer = {
      attackPoseRemainingSec: 1.0,
      activeAnimClip: 'attack_tl_hook' as string | null,
      activeAnimStartOffsetSec: 4 / 24,
      comboEntryMode: 'chained' as 'chained' | 'from_stance' | null,
    }

    // Cast Stage 1 -> Stage 2 on mob_a.
    combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_a',
    })
    combo.tick(0.5)
    combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_a',
    })
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(2)

    // Switch target to mob_b -> clears active attack clip back to combat stance while keeping stageIndex = 2!
    const switched = combo.onTargetChanged('mob_b', fakePlayer)
    expect(switched).toBe(true)
    expect(fakePlayer.attackPoseRemainingSec).toBe(0)
    expect(fakePlayer.activeAnimClip).toBeNull()
    expect(fakePlayer.activeAnimStartOffsetSec).toBe(0)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(2)

    // Within 2.5s window (e.g. after 1.2s), striking mob_b executes Stage 3 from f0 (from_stance)!
    combo.tick(1.2)
    const r3 = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_b',
    })
    expect(r3.stageIndex).toBe(2)
    expect(r3.comboEntryMode).toBe('from_stance')
    expect(r3.animStartOffsetSec).toBe(0)
    expect(r3.attackPoseDurationSec).toBeCloseTo(36 / 24, 2)
    expect(r3.cooldownSec).toBeCloseTo(36 / 24 + 0.85, 2)
  })

  it('Case B/C: pausing past directChain returns to from_stance, and expiring 2.5s comboWindow resets back to Stage 0', () => {
    const combo = new WorldComboSystem()
    combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_a',
    })
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(1)

    // Pause 1.2s (> directChain grace, < 2.5s comboWindow): still Stage 1 (Hit 2) but enters from_stance (f0)!
    combo.tick(1.2)
    const r2 = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_a',
    })
    expect(r2.stageIndex).toBe(1)
    expect(r2.comboEntryMode).toBe('from_stance')
    expect(r2.animStartOffsetSec).toBe(0)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(2)

    // Let full 2.5s comboWindow expire -> resets back to Stage 0 cleanly!
    combo.tick(DEFAULT_COMBO_WINDOW_SEC + 0.1)
    expect(combo.getStageIndex(LA_HAN_AUTO.skillId)).toBe(0)
    const fresh = combo.resolveAndAdvanceCast({
      skill: LA_HAN_AUTO, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_a',
    })
    expect(fresh.stageIndex).toBe(0)
    expect(fresh.comboEntryMode).toBe('from_stance')
  })

  it('tracks live target-facing yaw continuously during Nhu Lai cast/channel and switches cleanly back to stance on target change', () => {
    const playerSlice = createDefaultPlayerSlice()
    playerSlice.sectId = 'thieu_lam'
    playerSlice.baseStats = { strength: 100, dexterity: 80, intelligence: 120, attunement: 90, vitality: 120 }
    const worldSlice = createDefaultWorldSlice()
    worldSlice.currentZoneId = STARTER_ZONE_ID
    const origin = { ...STARTER_ZONE_DEF.safeSpawn }
    worldSlice.position = { ...origin }
    const combatSlice = createDefaultCombatSlice()
    combatSlice.equippedCombatKitId = 'shaolin_la_han_ban_nhuoc'
    combatSlice.autoCombatEnabled = false
    const progression = createDefaultProgressionSlice()
    progression.ownedCombatHeartMethodIds.push('shaolin_la_han_ban_nhuoc')
    const equipment = createDefaultEquipmentSlice()
    const sect = createDefaultSectSlice()
    sect.activeSectId = 'thieu_lam'
    const sectRegistry = createDefaultMartialSectRegistry()

    const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
    const runtime = new WorldCombatRuntime({
      catalog: {
        skillsBySlot: VO_MON_SKILL_BY_SLOT,
        reactionDefs: CANONICAL_REACTIONS,
        getSpawnsForZone: () => [
          {
            ...baseSpawn,
            spawnId: 'mob_east',
            tier: 'boss',
            position: { x: origin.x + 80, y: origin.y },
            count: 1,
            spawnRadiusPx: 0,
            aggroRadiusPx: 400,
            attackRangePx: 1,
          },
          {
            ...baseSpawn,
            spawnId: 'mob_west',
            tier: 'normal',
            position: { x: origin.x - 75, y: origin.y },
            count: 1,
            spawnRadiusPx: 0,
            aggroRadiusPx: 400,
            attackRangePx: 1,
          },
        ],
        getEnemyTemplate: (id) => {
          const base = WAVE1_ENEMY_TEMPLATES[id]
          return base ? { ...base, maxHpBonus: 12_000, speed: 10 } : undefined
        },
      },
      random: () => 0.05,
    })
    runtime.setM2Context({ progression, equipment, sect, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const eastMob = snap0.enemies.find((e) => e.x > origin.x)!
    const westMob = snap0.enemies.find((e) => e.x < origin.x)!

    // Lock eastMob and cast Ultimate Nhu Lai: Hero faces east (aimAngleRad ~ 0) throughout 1.67s Tu + plunge.
    runtime.dispatchCommand({ kind: 'select_target', actorId: eastMob.id }, playerSlice, worldSlice, combatSlice, 1000)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, playerSlice, worldSlice, combatSlice, 1000)
    const snapUltStart = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0 }, 1000, false)
    expect(snapUltStart.player.facing).toBe('east')
    expect(Math.abs(snapUltStart.player.aimAngleRad ?? 99)).toBeLessThan(0.2)

    // Step 1.0s (still mid-Tu) and verify Hero stays locked facing eastMob.
    for (let i = 0; i < 20; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1050 + i * 50)
    }
    const snapMidTu = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 21, elapsedSimSeconds: 1.0 }, 2000, false)
    expect(snapMidTu.player.facing).toBe('east')
    expect(snapMidTu.player.activeAnimClip).toBe('skill_tl_nhu_lai_palm')

    // Explicit move command north clears facing lock cleanly.
    runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: -1 }, playerSlice, worldSlice, combatSlice, 2050)
    runtime.tick(0.1, playerSlice, worldSlice, combatSlice, 2150)
    const snapMovedNorth = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 22, elapsedSimSeconds: 1.1 }, 2150, false)
    expect(snapMovedNorth.player.facing).toBe('north')

    // Stop moving, attack eastMob (Stage 1), switch target to westMob -> returns to idle stance & casts Stage 2 from_stance facing west!
    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, 2200)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 2250)
    runtime.dispatchCommand({ kind: 'select_target', actorId: eastMob.id }, playerSlice, worldSlice, combatSlice, 2250)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 2250)
    expect(runtime.comboSystem.getStageIndex(LA_HAN_AUTO.skillId)).toBe(1)

    runtime.dispatchCommand({ kind: 'select_target', actorId: westMob.id }, playerSlice, worldSlice, combatSlice, 2280)
    const snapSwitched = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 23, elapsedSimSeconds: 1.2 }, 2280, false)
    expect(snapSwitched.player.pose).toBe('idle')
    expect(snapSwitched.player.activeAnimClip).toBeUndefined()

    // Wait 0.55s for auto cooldown, then cast on westMob -> executes Stage 2 (attack_tl_hook) from_stance (offset 0) facing west!
    for (let i = 0; i < 11; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 2300 + i * 50)
    }
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 2850)
    const snapStage2West = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 34, elapsedSimSeconds: 1.75 }, 2850, false)
    expect(snapStage2West.player.activeAnimClip).toBe('attack_tl_hook')
    expect(snapStage2West.player.comboEntryMode).toBe('from_stance')
    expect(snapStage2West.player.activeAnimStartOffsetSec).toBe(0)
    expect(['west', 'south-west']).toContain(snapStage2West.player.facing)
    expect(Math.cos(snapStage2West.player.aimAngleRad ?? 0)).toBeLessThan(-0.7)
  })

  it('chains Da Cau Quyen close-quarters _chain clips continuously at T0 without step-back and resets cleanly after T6 Stage 3', () => {
    const combo = new WorldComboSystem()
    const prog0 = createDefaultProgressionSlice()
    const skillT0 = applyDaCauQuyenScalingToSkill(VO_MON_SKILL_BY_SLOT.auto, prog0)

    const r1 = combo.resolveAndAdvanceCast({
      skill: skillT0, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.2,
    })
    expect(r1.comboEntryMode).toBe('from_stance')
    expect(r1.stage.animClipOverride).toBe('attack_dc_chinh_kich_l')
    expect(r1.stage.animFrames).toBe(29)
    expect(r1.stage.contactFrame).toBe(9)
    expect(r1.isFinisher).toBe(false)

    combo.tick(0.625)
    const r2 = combo.resolveAndAdvanceCast({
      skill: skillT0, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.2,
    })
    expect(r2.comboEntryMode).toBe('chained')
    expect(r2.animStartOffsetSec).toBe(0)
    expect(r2.stage.animClipOverride).toBe('attack_dc_chinh_kich_r_chain')
    expect(r2.stage.animFrames).toBe(25)
    expect(r2.stage.contactFrame).toBe(5)
    expect(r2.isFinisher).toBe(false)

    // Pausing > followThrough + grace forces returnedToStance -> opens cleanly from_stance again.
    combo.tick(1.0)
    const r3 = combo.resolveAndAdvanceCast({
      skill: skillT0, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.2,
    })
    expect(r3.comboEntryMode).toBe('from_stance')
    expect(r3.stage.animFrames).toBe(29)

    // Tier 6 (3 stages): Stage 1 -> Stage 2 (_chain) -> Stage 3 finisher (attack_dc_tan_phach_3_chain) resets to Stage 0.
    combo.reset()
    const prog6 = createDefaultProgressionSlice()
    prog6.daCauQuyen!.punchCount = 60_000
    const skillT6 = applyDaCauQuyenScalingToSkill(VO_MON_SKILL_BY_SLOT.auto, prog6)

    const s1 = combo.resolveAndAdvanceCast({
      skill: skillT6, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.1,
    })
    expect(s1.stageIndex).toBe(0)
    combo.tick(0.625)
    const s2 = combo.resolveAndAdvanceCast({
      skill: skillT6, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.9,
    })
    expect(s2.stageIndex).toBe(1)
    expect(s2.comboEntryMode).toBe('chained')
    expect(s2.stage.animClipOverride).toMatch(/_chain$/)
    combo.tick(0.46)
    const s3 = combo.resolveAndAdvanceCast({
      skill: skillT6, slotId: 'auto', weaponKey: 'fist', cooldownReductionPercent: 0, targetId: 'mob_1', random: () => 0.5,
    })
    expect(s3.stageIndex).toBe(2)
    expect(s3.comboEntryMode).toBe('chained')
    expect(s3.stage.animClipOverride).toBe('attack_dc_tan_phach_3_chain')
    expect(s3.stage.animFrames).toBe(36)
    expect(s3.stage.contactFrame).toBe(11)
    expect(s3.isFinisher).toBe(true)
    expect(combo.getStageIndex(skillT6.skillId)).toBe(0)
  })
})
