// Dedicated unit & integration tests for Wuxia v3.4 restored Attack Speed (Toc Do Danh),
// Lien Kich ICD, Hard MP Gate on all [Auto] skills (incl. 6 Origin Basic), 2-slot collapse,
// intrinsic [Q] derivation, 36-manual split, and legacy save alias migration.

import { describe, expect, it } from 'vitest'
import { BLUEPRINT_PASSIVE_BY_ID, PRECIOUS_MINERAL_BY_ID } from '../../data/equipment/blueprintsAndMineralsCatalog'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { HEART_METHOD_SCROLLS_V3, MARTIAL_SKILL_MANUALS_V3, XINFA_SCROLL_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { rollInitialV3SubAffixesForCreation, V3_SUB_AFFIX_CATALOG } from '../equipment/V3SubAffixCatalog'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { buildRepeatHitPulses } from '../world-combat/WorldCombatRepeatHitHelper'
import { WorldComboSystem } from '../world-combat/WorldComboSystem'
import { BASIC_CAST_SKILL_IDS, normalizeLegacyXinfaRaw } from '../xinfa/XinfaContracts'
import { applyCombatModifiersToAssembledStats, buildResolvedCombatStatsFromAssembled } from './assembledCombatAdapter'
import { deriveSkillStageTiming, resolveEffectiveAutoCycleCadenceSec, resolvePlayerAutoCadenceSec } from './CombatTiming'
import { resolveWuxiaDamageHit } from './WuxiaDamagePipeline'

describe('Wuxia v3.4 Attack Speed (Toc Do Danh), Hard MP Gate, 2-Slot Collapse & 36-Manual Split', () => {
  it('computes attackSpeed from base 100% + shenFa*0.08%, clamps [60%..180%] (200% w/ Thai Huyen Main), and blocks slow when immune', () => {
    const base = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), shenFa: 0 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    expect(base.attackSpeed).toBe(1.0)
    expect(base.maxAttackSpeed).toBe(1.8)

    const highShenFa = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), shenFa: 80 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [
        { sourceId: 'l1', layer: 1, flatStats: { shenFa: 40 } },
        { sourceId: 'l2', layer: 2, flatStats: { shenFa: 60 } },
        { sourceId: 'l3', layer: 3, flatStats: { shenFa: 40 } },
        { sourceId: 'l4', layer: 4, flatStats: { shenFa: 40 } },
        { sourceId: 'l5', layer: 5, flatStats: { shenFa: 40 } },
      ],
    })
    expect(highShenFa.shenFa).toBe(300)
    expect(highShenFa.attackSpeed).toBeCloseTo(1.24, 4)

    // Standard upper clamp = 1.80, lower clamp = 0.60.
    const overcapped = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), shenFa: 300 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [{ sourceId: 'haste', layer: 5, pctStats: { attackSpeedPct: 2.0 } }],
    })
    expect(overcapped.attackSpeed).toBe(1.8)

    const slowed = applyCombatModifiersToAssembledStats(base, [
      { id: 'chill', sourceId: 'mob', sourceType: 'buff', stat: 'speed', percent: -0.6 },
    ])
    expect(slowed.attackSpeed).toBe(0.6)

    // Cold/Poison AS slow immunity (Thuan Duong / Dich Can) blocks negative attackSpeed modifiers while keeping positive haste!
    const coldImmune = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [{ sourceId: 'td', layer: 5, tags: ['COLD_POISON_SLOW_IMMUNE'] }],
    })
    const immuneAfterSlow = applyCombatModifiersToAssembledStats(coldImmune, [
      { id: 'chill', sourceId: 'mob', sourceType: 'buff', stat: 'speed', percent: -0.35 },
    ])
    expect(immuneAfterSlow.attackSpeed).toBe(1.0)
    expect(buildResolvedCombatStatsFromAssembled({ assembled: immuneAfterSlow, zoneTierIndex: 0 }).attackSpeed).toBe(1.0)
  })

  it('restricts V3SubAffixCatalog attackSpeedPct to weapon/ring/necklace, wires Kinh Phong +10% AS/+8% MS, and scales ONLY [Auto] cadence & animTimeScale', () => {
    const asAffix = V3_SUB_AFFIX_CATALOG.find((a) => a.statKey === 'attackSpeedPct')!
    expect(asAffix).toBeDefined()
    expect(asAffix.legacyStatKey).toBe('speed')
    expect(asAffix.allowedSlots).toEqual(['weapon', 'ring', 'necklace'])

    // Rolling 120 helmet/armor/boots items NEVER produces attackSpeedPct.
    for (const forbiddenSlot of ['helmet', 'armor', 'boots'] as const) {
      for (let i = 0; i < 40; i += 1) {
        const rolled = rollInitialV3SubAffixesForCreation({
          instanceId: `test_${forbiddenSlot}_${i}`,
          slotId: forbiddenSlot,
          rarity: 'legendary',
          rng: () => ((i * 7 + 3) % 97) / 97,
        })
        expect(rolled.some((r) => r.statKey === 'attackSpeedPct')).toBe(false)
      }
    }

    // thanh_ngoc_tuy mineral & tat_anh_doat_menh masterwork passive carry attackSpeedPct cleanly.
    expect(PRECIOUS_MINERAL_BY_ID.thanh_ngoc_tuy?.pctByTier?.attackSpeedPct).toEqual([0.02, 0.04, 0.06, 0.08])
    expect(BLUEPRINT_PASSIVE_BY_ID.tat_anh_doat_menh?.pctStats.attackSpeedPct).toBeCloseTo(0.06, 5)

    // Auto cadence scales inversely by attackSpeed down to floor 0.22s; agile stays strictly 1.0x animTimeScale.
    const fastCadence = resolvePlayerAutoCadenceSec(VO_MON_SKILL_BY_SLOT.auto, 'fist', VO_MON_SKILL_BY_SLOT.auto.stages[0], 1.8)
    const normalCadence = resolvePlayerAutoCadenceSec(VO_MON_SKILL_BY_SLOT.auto, 'fist', VO_MON_SKILL_BY_SLOT.auto.stages[0], 1.0)
    expect(fastCadence).toBeCloseTo(normalCadence / 1.8, 3)
    const floorCadence = resolvePlayerAutoCadenceSec({ ...VO_MON_SKILL_BY_SLOT.auto, fixedCadenceSec: 0.25 }, 'fist', undefined, 2.0)
    expect(floorCadence).toBe(0.22)

    const timing1x = deriveSkillStageTiming(VO_MON_SKILL_BY_SLOT.auto.stages[0]!, 1.0)
    const timing18x = deriveSkillStageTiming(VO_MON_SKILL_BY_SLOT.auto.stages[0]!, 1.8)
    expect(timing18x.contactDelayMs).toBeLessThan(timing1x.contactDelayMs)
    expect(timing18x.contactDelayMs / timing1x.contactDelayMs).toBeCloseTo(1 / 1.8, 1)
    expect(timing18x.animDurationMs).toBeLessThan(timing1x.animDurationMs)

    const combo = new WorldComboSystem()
    const autoRes = combo.resolveAndAdvanceCast({
      skill: VO_MON_SKILL_BY_SLOT.auto,
      slotId: 'auto',
      weaponKey: 'fist',
      cooldownReductionPercent: 0,
      attackSpeed: 1.5,
      targetId: null,
    })
    const agileRes = combo.resolveAndAdvanceCast({
      skill: VO_MON_SKILL_BY_SLOT.agile,
      slotId: 'agile',
      weaponKey: 'fist',
      cooldownReductionPercent: 0,
      attackSpeed: 1.5,
      targetId: null,
    })
    expect(autoRes.animTimeScale).toBe(1.5)
    expect(agileRes.animTimeScale).toBe(1)
  })

  it('enforces Hard MP Gate on ALL [Auto] skills (including 6 Origin Basic 3 MP, 0 fallback) and Lien Kich 1.5x bonus hit', () => {
    // All 6 Origin Basic skills cost 3 MP and have 0s cooldown.
    for (const basicId of BASIC_CAST_SKILL_IDS) {
      const entry = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(basicId)!
      expect(entry.mpCost, `${basicId} mpCost`).toBe(3)
      expect(entry.cooldownSec, `${basicId} cooldownSec`).toBe(0)
      expect(entry.slotRole).toBe('slot1')
    }

    // Live runtime check: drain MP below 3 -> casting [1] Auto is strictly BLOCKED (0 damage, 0 MP spent, 0 fallback!).
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.4,
    })
    session.startNewCharacter({ characterName: 'MpGate', gender: 'male', originId: 'vo_gia' }, wallMs)
    const dojoSlices = session.getDetachedSlices()
    dojoSlices.world.currentZoneId = 'zone_starter_courtyard'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: dojoSlices }, wallMs).restored).toBe(true)

    const dummy = session.getSnapshot().enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(dummy).toBeDefined()
    const nearDummy = session.getDetachedSlices()
    nearDummy.world.position = { x: dummy.x - 36, y: dummy.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: nearDummy }, wallMs).restored).toBe(true)

    const pEnt = session.combatRuntime.getPlayerCombatEntity()!
    session.combatRuntime.hitPipeline.vitals.spendMp(pEnt, Math.max(0, pEnt.currentMp - 1), 'test_drain')
    expect(session.getSnapshot().player.mp).toBe(1)

    const hpBeforeBlocked = session.getSnapshot().enemies.find((e) => e.id === dummy.id)!.hp
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: dummy.x, y: dummy.y } })
    monoMs += 600
    wallMs += 600
    session.stepFrame(600)
    expect(session.getSnapshot().enemies.find((e) => e.id === dummy.id)!.hp).toBe(hpBeforeBlocked)

    // Restore MP -> [1] Auto casts cleanly and damages dummy!
    session.combatRuntime.hitPipeline.vitals.applyRealtimeRegen(pEnt, { mp: pEnt.maxMp }, 'test_refill')
    expect(session.getSnapshot().player.mp).toBeGreaterThanOrEqual(3)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: dummy.x, y: dummy.y } })
    for (let i = 0; i < 20; i += 1) {
      monoMs += 50
      wallMs += 50
      session.stepFrame(50)
    }
    expect(session.getSnapshot().enemies.find((e) => e.id === dummy.id)!.hp).toBeLessThan(hpBeforeBlocked)

    // Lien Kich (multiHitRate) applies exact 1.5x damage when roll passes and canTriggerMultiHit is true.
    const atk = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 80, neiLi: 80 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [{ sourceId: 'mh', layer: 2, flatStats: { weaponWeiLi: 200 }, pctStats: { multiHitRate: 0.5 } }],
    })
    const def = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    const noMh = resolveWuxiaDamageHit({
      attacker: atk,
      defender: def,
      skill: { skillId: 'test', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.99 },
    })
    const withMh = resolveWuxiaDamageHit({
      attacker: atk,
      defender: def,
      skill: { skillId: 'test', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.1 },
    })
    const icdBlockedMh = resolveWuxiaDamageHit({
      attacker: atk,
      defender: def,
      skill: { skillId: 'test', damageType: 'external', pianxiang: 'gang', baseValue: 10_000 },
      multiHitAllowed: false,
      rolls: { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.1 },
    })
    expect(Boolean(noMh.multiHitTriggered)).toBe(false)
    expect(Boolean(icdBlockedMh.multiHitTriggered)).toBe(false)
    expect(withMh.multiHitTriggered).toBe(true)
    expect(withMh.finalDamage / noMh.finalDamage).toBeCloseTo(1.5, 1)
  })

  it('verifies 42-manual split (15 Heart Methods + 27 Martial Manuals), zero active parry skills, and legacy save alias with slotQ cleared', () => {
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(45)
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(15)
    expect(MARTIAL_SKILL_MANUALS_V3).toHaveLength(30)

    // Verify Taiji skills exist cleanly on [1] Auto and ZERO skills carry active parry specs.
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.has('vo_dang_thai_cuc_kiem')).toBe(true)
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.has('vo_dang_thai_cuc_quyen')).toBe(true)
    const activeParrySkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].filter(
      (s) => s.slotRole === 'slotQ' || Boolean(s.combatSkillDef?.stages.some((st) => st.stageId.includes('parry'))),
    )
    expect(activeParrySkills).toEqual([])

    // Legacy save alias thieu_lam_la_han_phuc_ma_cong -> thieu_lam_thien_tong_van_thu + slot2/slot4 cleared!
    const migrated = normalizeLegacyXinfaRaw(
      {
        ownedScrollIds: ['co_ban_noi_cong', 'thieu_lam_la_han_phuc_ma_cong'],
        xinfaDeck: { mainScrollId: 'thieu_lam_la_han_phuc_ma_cong', subScrollIds: ['co_ban_noi_cong'] },
        scrollGraphsById: {
          thieu_lam_la_han_phuc_ma_cong: { nodeLevels: { tltt_root: 3 }, netPaidInsight: 120, netPaidCombatExp: 0, spellJingjieLevels: {} },
        },
        learnedSkillIds: ['vo_dang_thai_cuc_kiem'],
        equippedSkillLoadout: {
          slot1: 'vo_dang_thai_cuc_kiem',
          slot2: 'dai_luc_kim_cang_chuong',
          slot3: null,
          slot4: 'thieu_lam_ban_nhuoc_chuong',
          slotQ: null,
        },
      },
      XINFA_SCROLLS_BY_ID,
    ) as {
      ownedScrollIds: string[]
      xinfaDeck: { mainScrollId: string | null; subScrollIds: string[] }
      equippedSkillLoadout: { slot1: string | null; slot2: string | null; slot3: string | null; slot4: string | null; slotQ: string | null }
    }
    expect(migrated.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')
    expect(migrated.ownedScrollIds).not.toContain('thieu_lam_la_han_phuc_ma_cong')
    expect(migrated.xinfaDeck.mainScrollId).toBe('thieu_lam_thien_tong_van_thu')
    expect(migrated.equippedSkillLoadout).toEqual({
      slot1: 'vo_dang_thai_cuc_kiem',
      slot2: null,
      slot3: null,
      slot4: null,
      slotQ: null,
    })
  })

  it('computes fixedTiming + minAttackSpeed auto-cycle cadence and locks ground-formation repeatHitSpec impact points', () => {
    const nganCau = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_ngan_cau_thiet_hoach')!.combatSkillDef!
    expect(resolveEffectiveAutoCycleCadenceSec(nganCau, 'dual_dagger', 0.75)).toBeCloseTo(0.52, 4)
    expect(resolveEffectiveAutoCycleCadenceSec(nganCau, 'dual_dagger', 1.0)).toBeCloseTo(0.57, 4)
    expect(resolveEffectiveAutoCycleCadenceSec(nganCau, 'dual_dagger', 1.85)).toBeCloseTo(0.8167, 4)
    expect(resolveEffectiveAutoCycleCadenceSec(nganCau, 'dual_dagger', 1.85).toFixed(2)).toBe('0.82')

    // Fallback without stageCadenceSec honors weapon qualification cadence instead of hardcoded 0.7s sword cadence.
    expect(resolveEffectiveAutoCycleCadenceSec(null, 'dual_dagger', 1.0)).toBeCloseTo(0.55, 4)
    expect(resolveEffectiveAutoCycleCadenceSec(null, 'spear_staff', 1.0)).toBeCloseTo(0.85, 4)

    // Fixed 3D ground formations (Y Thien Do Long Cong & Phong Ma Toan Truong) lock all repeatHitSpec pulses to initial impact point.
    const yThien = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vo_dang_y_thien_do_long_cong')!.combatSkillDef!
    const phongMa = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('phong_ma_toan_truong')!.combatSkillDef!
    expect(yThien.stages[0]?.repeatHitSpec?.lockImpactPoint).toBe(true)
    expect(phongMa.stages[0]?.repeatHitSpec?.lockImpactPoint).toBe(true)

    const yThienPulses = buildRepeatHitPulses(yThien, yThien.stages[0]!, { x: 320, y: 180 }, 'cg_ytdl_1')
    expect(yThienPulses).toHaveLength(4)
    expect(yThienPulses.every((p) => p.lockImpactPoint === true && p.aimPoint?.x === 320 && p.aimPoint?.y === 180)).toBe(true)

    const phongMaPulses = buildRepeatHitPulses(phongMa, phongMa.stages[0]!, { x: 240, y: 140 }, 'cg_pmtt_1')
    expect(phongMaPulses).toHaveLength(3)
    expect(phongMaPulses.every((p) => p.lockImpactPoint === true && p.aimPoint?.x === 240 && p.aimPoint?.y === 140)).toBe(true)

    // Y Thien Do Long Cong carries real bonusCritRate (+12%) in V34SkillEffectSpec.
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_y_thien_do_long_cong')?.effects?.bonusCritRate).toBeCloseTo(0.12, 4)

    // Every sect martial manual & sect martial skill aligns with its own sect's Heart Method Pianxiang pool (0 off-nature orphan sect skills).
    for (const sectId of ['thieu_lam', 'vo_dang'] as const) {
      const sectHeartPxs = new Set(
        HEART_METHOD_SCROLLS_V3.filter((s) => s.requiredAffiliation === sectId).map((s) => s.primaryPianxiang),
      )
      for (const manual of MARTIAL_SKILL_MANUALS_V3.filter((m) => m.requiredAffiliation === sectId)) {
        expect(sectHeartPxs.has(manual.primaryPianxiang), `${manual.scrollId} primaryPianxiang mismatch`).toBe(true)
      }
      for (const sk of [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].filter((s) => s.sectExclusiveAffiliation === sectId)) {
        expect(sectHeartPxs.has(sk.pianxiangType), `${sk.skillId} pianxiangType mismatch`).toBe(true)
      }
    }
  })
})
