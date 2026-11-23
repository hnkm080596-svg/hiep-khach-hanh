// Integration and unit tests for M4 4-Stage Natal Weapon, 5 Grades, 13 Ming Ji telemetry,
// 25% Stage 2 preview, permanent Stage 3+ crystallization, Lethal Guard, and Stage 4 Spirit Strike.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import {
  MING_JI_INSCRIPTIONS,
  NATAL_WEAPON_GRADES,
  NATAL_WEAPON_STAGES,
} from '../../data/natal-weapon/natalWeaponCatalog'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { MING_JI_CHARACTER_IDS } from '../contracts/natalWeapon'
import { worldCombatStateSnapshotSchema } from '../contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import {
  LETHAL_GUARD_COOLDOWN_SECONDS,
  LETHAL_GUARD_INVULN_SECONDS,
  SPIRIT_STRIKE_INTERVAL_SECONDS,
} from '../world-combat/WorldCombatM4Helper'
import { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import {
  computeMingJiCandidates,
  createDefaultMingJiTelemetry,
  crystallizeMingJiInscription,
  recordMingJiCombatTelemetry,
  recordMingJiProfessionTelemetry,
} from './MingJiSystem'
import {
  advanceNatalWeaponStage,
  createDefaultNatalWeaponSlice,
  grantNatalWeaponExp,
  resolveNatalWeaponStatModifiers,
  selectNatalWeaponTypeOrPath,
  upgradeNatalWeaponGrade,
} from './NatalWeaponSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

describe('M4 Natal Weapon & 13 Ming Ji Inscriptions', () => {
  it('preserves level, exp, stage, grade, and inscribed Ming Ji across weaponType and path swaps', () => {
    const slice = createDefaultNatalWeaponSlice('sword', 'attack')
    const equip = createDefaultEquipmentSlice()
    equip.materials = { tinh_luyen_thiet: 30, doan_bao_thach: 270 }

    grantNatalWeaponExp(slice, 1_500)
    expect(slice.level).toBe(6)
    expect(advanceNatalWeaponStage(slice, 'innate', equip).ok).toBe(true)
    expect(advanceNatalWeaponStage(slice, 'grandmaster', equip).ok).toBe(true)
    expect(slice.stage).toBe(3)

    // Exact stone costs: pham->linh(10), linh->dia(25), dia->thien(60), thien->tien(150) = 245.
    expect(upgradeNatalWeaponGrade(slice, equip)).toEqual({ ok: true, grade: 'linh' })
    expect(upgradeNatalWeaponGrade(slice, equip)).toEqual({ ok: true, grade: 'dia' })
    expect(upgradeNatalWeaponGrade(slice, equip)).toEqual({ ok: true, grade: 'thien' })
    expect(upgradeNatalWeaponGrade(slice, equip)).toEqual({ ok: true, grade: 'tien' })
    expect(equip.materials.doan_bao_thach).toBe(270 - 5 - (10 + 25 + 60 + 150))
    expect(upgradeNatalWeaponGrade(slice, equip).ok).toBe(false)
    expect(NATAL_WEAPON_GRADES.tien.statMultiplier).toBe(1.6)

    recordMingJiCombatTelemetry(slice, { damageElement: 'fire', damageAmount: 6_000, killsTotal: 40 })
    const cryst = crystallizeMingJiInscription(slice, 'chien', 50_000)
    expect(cryst).toEqual({ ok: true, inscribedCharacterId: 'chien' })

    const expBefore = slice.exp
    const levelBefore = slice.level
    selectNatalWeaponTypeOrPath(slice, { weaponType: 'seal', selectedPath: 'control' })
    expect(slice.weaponType).toBe('seal')
    expect(slice.selectedPath).toBe('control')
    expect(slice.stage).toBe(3)
    expect(slice.level).toBe(levelBefore)
    expect(slice.exp).toBe(expBefore)
    expect(slice.grade).toBe('tien')
    expect(slice.inscribedCharacterId).toBe('chien')
  })

  it('keeps clean 13-character Ming Ji catalog, enforces realm/level gates, Stage 2 25% preview, and permanent Stage 3+ lock', () => {
    expect(MING_JI_CHARACTER_IDS).toHaveLength(13)
    expect(Object.keys(MING_JI_INSCRIPTIONS)).toHaveLength(13)
    expect(NATAL_WEAPON_STAGES).toHaveLength(4)

    const slice = createDefaultNatalWeaponSlice('blade', 'attack')
    const equip = createDefaultEquipmentSlice()
    equip.materials = { tinh_luyen_thiet: 20, doan_bao_thach: 20 }

    // Stage 2 blocked on postnatal realm or low level.
    expect(advanceNatalWeaponStage(slice, 'postnatal', equip)).toEqual({ ok: false, reason: 'realm_too_low', stage: 1 })
    expect(advanceNatalWeaponStage(slice, 'innate', equip)).toEqual({ ok: false, reason: 'level_too_low', stage: 1 })

    grantNatalWeaponExp(slice, 300) // Reaches level 3.
    expect(advanceNatalWeaponStage(slice, 'innate', equip)).toEqual({ ok: true, stage: 2 })

    // Stage 1/2 cannot permanently crystallize.
    recordMingJiProfessionTelemetry(slice, { element: 'fire', crafts: 20 })
    expect(crystallizeMingJiInscription(slice, 'tuu', 10_000)).toEqual({ ok: false, reason: 'stage_3_required' })

    // Stage 2 grants 25% preview of top candidate ('tuu': might +45*0.25, crit +80*0.25 -> cooldownReductionPercent 0.02, leech 0.0075).
    const top3Stage2 = computeMingJiCandidates(slice.telemetry)
    expect(top3Stage2[0]?.characterId).toBe('tuu')
    const previewMods = resolveNatalWeaponStatModifiers(slice)
    const tuuCdrMod = previewMods.find((m) => m.id === 'mingji_tuu_cdr')
    expect(tuuCdrMod?.flat).toBeCloseTo(0.08 * 0.25, 4)

    // Advance to Stage 3 and enforce permanent single-character lock.
    grantNatalWeaponExp(slice, 1_800)
    expect(advanceNatalWeaponStage(slice, 'grandmaster', equip)).toEqual({ ok: true, stage: 3 })

    // Candidate outside top 3 must be rejected.
    expect(crystallizeMingJiInscription(slice, 'tieu', 20_000)).toEqual({
      ok: false,
      reason: 'not_in_top_3_candidates',
    })
    expect(crystallizeMingJiInscription(slice, 'tuu', 20_000)).toEqual({
      ok: true,
      inscribedCharacterId: 'tuu',
    })
    // Already inscribed -> permanently locked.
    expect(crystallizeMingJiInscription(slice, 'tuu', 25_000)).toEqual({
      ok: false,
      reason: 'already_inscribed',
    })

    const fullMods = resolveNatalWeaponStatModifiers(slice)
    const fullCdrMod = fullMods.find((m) => m.id === 'mingji_tuu_cdr')
    expect(fullCdrMod?.flat).toBeCloseTo(0.08, 4)
    expect(createDefaultMingJiTelemetry().killsTotal).toBe(0)
  })

  it('wires 2.5D combat EXP/MingJi telemetry, Stage 3 Lethal Guard (3s invuln / 60s CD), Stage 4 Spirit Strike, and follow visual visibility', () => {
    let wallMs = 1_000
    const timeAuth = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const coord = new SessionCoordinator({ timeAuthority: timeAuth, random: () => 0.5 })
    const slices = coord.getDetachedSlices()
    expect(coord.getSnapshot().player.natalWeaponVisual).toBeUndefined()

    // Use SessionCoordinator M4 actions for selection & advancement setup.
    expect(coord.performM4Action({ kind: 'natal_select', weaponType: 'blade', selectedPath: 'attack' }).ok).toBe(true)
    expect(coord.getM4Snapshot().natalWeapon.weaponType).toBe('blade')

    // Build direct WorldCombatRuntime with boosted player might to defeat Son Tac in real 2.5D combat.
    const runtime = new WorldCombatRuntime({
      random: () => 0.5,
      clockSeconds: () => wallMs / 1000,
      catalog: {
        skillsBySlot: VO_MON_SKILL_BY_SLOT,
        reactionDefs: CANONICAL_REACTIONS,
        getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? STARTER_ZONE_SPAWNS : []),
        getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
      },
    })
    const { player, world, combat } = slices
    player.realmId = 'great_grandmaster'
    player.baseStats.strength = 450
    player.baseStats.vitality = 20
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    equipment.materials = { tinh_luyen_thiet: 30, doan_bao_thach: 30 }
    const natalWeapon = createDefaultNatalWeaponSlice('blade', 'attack')
    grantNatalWeaponExp(natalWeapon, 5_000)
    expect(advanceNatalWeaponStage(natalWeapon, 'great_grandmaster', equipment).ok).toBe(true)
    expect(advanceNatalWeaponStage(natalWeapon, 'great_grandmaster', equipment).ok).toBe(true)
    expect(natalWeapon.stage).toBe(3)

    runtime.setM2Context({
      progression,
      equipment,
      sect: createDefaultSectSlice(),
      natalWeapon,
      runtimeNowMs: wallMs,
    })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, player, world, combat, wallMs)

    const initialSnap = runtime.buildDetachedSnapshot(player, world, combat, { tickCount: 0, elapsedSimSeconds: 0 }, wallMs, false)
    expect(worldCombatStateSnapshotSchema.safeParse(initialSnap).success).toBe(true)
    expect(initialSnap.player.natalWeaponVisual).toEqual({
      weaponType: 'blade',
      stage: 3,
    })

    const sonTac = initialSnap.enemies.find((e) => e.templateId === 'son_tac_bc003')!
    expect(sonTac).toBeDefined()
    runtime.dispatchCommand({ kind: 'select_target', actorId: sonTac.id }, player, world, combat, wallMs)
    runtime.dispatchCommand({ kind: 'move_to_point', point: { x: sonTac.x - 20, y: sonTac.y } }, player, world, combat, wallMs)
    for (let i = 0; i < 60; i += 1) {
      wallMs += 50
      runtime.tick(0.05, player, world, combat, wallMs)
    }

    const nwExpBefore = natalWeapon.exp
    for (let i = 0; i < 8; i += 1) {
      wallMs += 450
      runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: sonTac.x, y: sonTac.y } }, player, world, combat, wallMs)
      runtime.tick(0.45, player, world, combat, wallMs)
    }
    expect(natalWeapon.telemetry.killsTotal).toBeGreaterThanOrEqual(1)
    expect(natalWeapon.exp).toBeGreaterThan(nwExpBefore)
    const totalElemDmg = Object.values(natalWeapon.telemetry.damageByElement).reduce((a, b) => a + b, 0)
    expect(totalElemDmg).toBeGreaterThan(0)

    // Test Stage 3 Lethal Guard (15% revive + 3.0s invuln + 60.0s cooldown) via real enemy strike resolution.
    const dummy = initialSnap.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    const playerInternal = (runtime as unknown as {
      playerActor: { combatEntity: { currentHp: number; maxHp: number; alive: boolean; currentWard: number } }
      enemies: Array<{ id: string; combatEntity: { stats: { might: number; accuracyRating: number }; baseStats: { might: number } } }>
      hitResolver: {
        resolveEnemyStrike: (args: {
          enemy: unknown
          allEnemies: unknown[]
          player: unknown
          playerSlice: unknown
          worldSlice: unknown
          nowMs: number
        }) => void
      }
    })
    const guardPlayer = playerInternal.playerActor
    const attacker = playerInternal.enemies.find((e) => e.id === dummy.id)!
    attacker.combatEntity.stats.might = 50_000
    attacker.combatEntity.stats.accuracyRating = 50_000
    guardPlayer.combatEntity.currentWard = 0
    guardPlayer.combatEntity.currentHp = 10

    playerInternal.hitResolver.resolveEnemyStrike({
      enemy: attacker,
      allEnemies: playerInternal.enemies,
      player: guardPlayer,
      playerSlice: player,
      worldSlice: world,
      nowMs: wallMs,
    })

    // Lethal strike must have revived player at ~15% maxHp and blocked immediate follow-up strike within 3.0s.
    expect(guardPlayer.combatEntity.alive).toBe(true)
    expect(guardPlayer.combatEntity.currentHp).toBeGreaterThanOrEqual(Math.round(guardPlayer.combatEntity.maxHp * 0.14))
    expect(natalWeapon.telemetry.lethalGuardsTriggered).toBe(1)

    const hpRightAfterGuard = guardPlayer.combatEntity.currentHp
    wallMs += 1_000
    runtime.tick(1.0, player, world, combat, wallMs)
    const hpAfter1s = guardPlayer.combatEntity.currentHp
    playerInternal.hitResolver.resolveEnemyStrike({
      enemy: attacker,
      allEnemies: playerInternal.enemies,
      player: guardPlayer,
      playerSlice: player,
      worldSlice: world,
      nowMs: wallMs,
    })
    // Invulnerable window blocks enemy strike damage (only regen may increase HP, never decrease).
    expect(LETHAL_GUARD_INVULN_SECONDS).toBe(3)
    expect(LETHAL_GUARD_COOLDOWN_SECONDS).toBe(60)
    expect(SPIRIT_STRIKE_INTERVAL_SECONDS).toBe(3)
    expect(guardPlayer.combatEntity.currentHp).toBeGreaterThanOrEqual(hpAfter1s)
    expect(hpRightAfterGuard).toBeGreaterThan(0)

    // Advance to Stage 4 and verify 3.0s autonomous Spirit Strike damages selected alive enemy.
    expect(advanceNatalWeaponStage(natalWeapon, 'great_grandmaster', equipment).ok).toBe(true)
    expect(natalWeapon.stage).toBe(4)
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, player, world, combat, wallMs)
    const targetActor = playerInternal.enemies.find((e) => e.id === dummy.id)!
    const dummyHpBefore = (targetActor.combatEntity as unknown as { currentHp: number }).currentHp
    for (let s = 0; s < 4; s += 1) {
      wallMs += 1_000
      runtime.tick(1.0, player, world, combat, wallMs)
    }
    const dummyHpAfter = (targetActor.combatEntity as unknown as { currentHp: number }).currentHp
    expect(dummyHpAfter).toBeLessThan(dummyHpBefore)
    const vfxSnap = runtime.buildDetachedSnapshot(player, world, combat, { tickCount: 10, elapsedSimSeconds: 5 }, wallMs, true)
    expect(vfxSnap.player.natalWeaponVisual?.stage).toBe(4)
    expect(vfxSnap.vfxEvents.some((v) => v.id.startsWith('txt_natal_'))).toBe(true)
  })
})
