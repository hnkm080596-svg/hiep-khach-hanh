// Unit tests for Slice B HD-2D Pixel Boss Telegraphs (7 shapes, 2 tiers, 0->100% charge, hollow ring,
// instant cancel), Boss VFX Kit (zero boot preload, elemental bursts, 3 ranged mob bolts + 7 boss volleys),
// and core telegraph/projectile fixes.

import { describe, expect, it } from 'vitest'
import type { SkillVfxEvent, WorldActorVisualState, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { buildEnemyTelegraphEmitEvent, buildHostileVolleyProjectiles } from '@/core/world-combat/EnemySkillAndPhaseAi'
import { WorldProjectileSystem } from '@/core/world-combat/WorldProjectileSystem'
import { BOSS_SKILL_KITS_BY_ID } from '@/core/world-combat/BossSkillKitsV34'
import {
  isPointWithinWorldCorridorPx46,
  logicalAngleToWorldDir,
  resolveThrustLineHalfWidthM,
} from '@/core/world-combat/spatial/worldCombatMeters'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { getBossPreviewConfigSummaries } from './ws3dBossPreviewDriver'
import { DEFAULT_WS3D_COORD_MAPPER } from './ws3dProtoSchema'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { extractTelegraphActorId, Ws3dVfxBossTelegraphManager } from './ws3dVfxBossTelegraph'
import { resolveHostilePixelProjectileSpec, Ws3dVfxBossKitController } from './ws3dVfxBossKit'
import { Ws3dVfxPools } from './ws3dVfxPools'

function makeTelegraphEvent(overrides: Partial<SkillVfxEvent> = {}): SkillVfxEvent {
  return {
    id: 'tele_sk_boss_alpha_1',
    seq: 1,
    kind: 'telegraph',
    burstKind: 'enemy_telegraph_amber',
    vfxPackId: null,
    x: 600,
    y: 480,
    rotationRad: 0,
    radiusPx: 138,
    worldScale: 1,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'metal',
    delayMs: 0,
    ttlMs: 800,
    activeTelegraphKind: 'amber_directional',
    telegraphShape: 'melee_cleave',
    telegraphArcAngleDeg: 140,
    telegraphDurationMs: 800,
    ...overrides,
  }
}

function makeEnemySnapshot(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'boss_alpha',
    kind: 'enemy',
    templateId: 'boss_gold_metal',
    spritePackId: 'boss_gold_metal',
    displayName: 'Kim Mao Sư Vương',
    x: 600,
    y: 480,
    facing: 'west',
    pose: 'attack',
    hp: 3000,
    maxHp: 4000,
    mp: 400,
    maxMp: 400,
    ward: 0,
    earthArmor: 0,
    alive: true,
    isResting: false,
    isMoving: false,
    moveSpeedPxPerSec: 0,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    tier: 'boss',
    element: 'metal',
    activeSeals: [],
    activeTelegraphKind: 'amber_directional',
    windupProgressPct: 40,
    isBroken: false,
    ...overrides,
  }
}

describe('Ws3dVfxBossTelegraphManager', () => {
  it('charges 0% -> 100% across telegraphDurationMs and clears cleanly on completion', () => {
    const mgr = new Ws3dVfxBossTelegraphManager()
    const slot = mgr.spawnTelegraph(makeTelegraphEvent({ telegraphDurationMs: 600, ttlMs: 600 }), 10, 12, () => 0.5)
    expect(slot).not.toBeNull()
    expect(slot!.progress01).toBe(0)
    expect(slot!.mat.uniforms.uProgress!.value).toBe(0)

    for (let i = 0; i < 3; i += 1) mgr.update(0.1)
    expect(slot!.progress01).toBeCloseTo(0.5, 4)
    expect(slot!.mat.uniforms.uProgress!.value).toBeCloseTo(0.5, 4)

    for (let i = 0; i < 3; i += 1) mgr.update(0.1)
    expect(slot!.progress01).toBeCloseTo(1.0, 4)
    expect(mgr.getActiveCount()).toBe(1)

    mgr.update(0.06)
    expect(mgr.getActiveCount()).toBe(0)
    mgr.dispose()
  })

  it('renders all 7 shapes with exact hollow expanding_ring inner cutout and terrain conformance', () => {
    const mgr = new Ws3dVfxBossTelegraphManager()
    const shapes = [
      'circle_aoe',
      'poison_ground_zone',
      'expanding_ring',
      'melee_cleave',
      'cone_aoe',
      'thrust_line',
      'projectile_volley',
    ] as const
    const slopeFn = (x: number, z: number) => 1.0 + 0.15 * x - 0.1 * z

    for (let i = 0; i < shapes.length; i += 1) {
      const shape = shapes[i]!
      const isCrimson = shape === 'circle_aoe' || shape === 'poison_ground_zone' || shape === 'expanding_ring'
      const slot = mgr.spawnTelegraph(
        makeTelegraphEvent({
          id: `tele_sk_actor_${i}_9`,
          telegraphShape: shape,
          activeTelegraphKind: isCrimson ? 'crimson_heavy' : 'amber_directional',
          element: shape === 'poison_ground_zone' ? 'wood' : 'fire',
          radiusPx: 230,
          telegraphInnerRadiusPx: shape === 'expanding_ring' ? 92 : undefined,
          telegraphArcAngleDeg: 60,
        }),
        4,
        6,
        slopeFn,
      )!
      expect(slot.shape).toBe(shape)
      expect(slot.tier).toBe(isCrimson ? 'crimson_heavy' : 'amber_directional')
      expect(slot.mat.uniforms.uShape!.value).toBe(i)
      expect(slot.mat.uniforms.uTier!.value).toBe(isCrimson ? 1 : 0)

      if (shape === 'expanding_ring') {
        expect(slot.radiusM).toBeCloseTo(230 / 46, 4)
        expect(slot.innerRadiusM).toBeCloseTo(92 / 46, 4)
        expect(slot.innerRadiusM).toBeLessThan(slot.radiusM)
        expect(slot.mat.uniforms.uInnerRadiusM!.value).toBeCloseTo(2.0, 4)
      }
      if (shape === 'poison_ground_zone') {
        expect(slot.isPoisonAccent).toBe(true)
        expect(slot.mat.uniforms.uPoison!.value).toBe(1)
      }
      // Verify 16x16 vertices conform to non-flat terrain slope.
      const posAttr = slot.geo.getAttribute('position')
      expect(posAttr.count).toBe(17 * 17)
      const y0 = posAttr.getY(0)
      const yLast = posAttr.getY(posAttr.count - 1)
      expect(Math.abs(yLast - y0)).toBeGreaterThan(0.5)
    }

    expect(mgr.getActiveCount()).toBe(7)
    mgr.dispose()
  })

  it('cancels active telegraph immediately on actor death, stagger/break, or cleared telegraph state', () => {
    expect(extractTelegraphActorId('tele_sk_boss_gold_metal_1_42')).toBe('boss_gold_metal_1')
    expect(extractTelegraphActorId('tele_bphase_boss_1_9')).toBe('boss_1')

    const mgr = new Ws3dVfxBossTelegraphManager()
    // 1) Cancel on death
    mgr.spawnTelegraph(makeTelegraphEvent({ id: 'tele_sk_boss_alpha_1' }), 0, 0, () => 0)
    expect(mgr.getActiveCount()).toBe(1)
    mgr.syncActiveEnemies([makeEnemySnapshot({ id: 'boss_alpha', alive: false, pose: 'die' })])
    expect(mgr.getActiveCount()).toBe(0)

    // 2) Cancel on posture break
    mgr.spawnTelegraph(makeTelegraphEvent({ id: 'tele_sk_boss_alpha_2' }), 0, 0, () => 0)
    mgr.syncActiveEnemies([makeEnemySnapshot({ id: 'boss_alpha', isBroken: true })])
    expect(mgr.getActiveCount()).toBe(0)

    // 3) Cancel when activeTelegraphKind clears after spawn grace
    mgr.spawnTelegraph(makeTelegraphEvent({ id: 'tele_sk_boss_alpha_3' }), 0, 0, () => 0)
    mgr.update(0.06)
    mgr.syncActiveEnemies([makeEnemySnapshot({ id: 'boss_alpha', activeTelegraphKind: undefined, windupProgressPct: 0 })])
    expect(mgr.getActiveCount()).toBe(0)

    // 4) Cancel when actor disappears from activeEnemies
    mgr.spawnTelegraph(makeTelegraphEvent({ id: 'tele_bphase_boss_alpha_4' }), 0, 0, () => 0)
    mgr.syncActiveEnemies([])
    expect(mgr.getActiveCount()).toBe(0)
    mgr.dispose()
  })
})

describe('Ws3dVfxBossKitController & Core Telegraph/Projectile Fixes', () => {
  it('performs zero boot preloads and routes all 3 ranged mob bolts + 7 boss volleys without hijacking player shots', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const pools = new Ws3dVfxPools(bank)
    const kit = new Ws3dVfxBossKitController(bank, pools)

    // Zero eager loads at boot!
    const flipPool = kit.getFlipbookPool() as unknown as {
      texturesById: Map<string, unknown>
      pendingLoads: Set<string>
    }
    expect(flipPool.texturesById.size).toBe(0)
    expect(flipPool.pendingLoads.size).toBe(0)

    // All 3 ranged normal mobs map to crisp pixel bolts.
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'mob_1', skillId: 'cung_thu_luc_lam_ranged_shot', element: 'physical' })?.fxId).toBe('combat/mob-arrow')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'mob_2', skillId: 'am_khi_thu_giang_ho_ranged_shot', element: 'metal' })?.fxId).toBe('combat/mob-dart')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'mob_3', skillId: 'doc_su_mieu_cuong_ranged_shot', element: 'wood' })?.fxId).toBe('combat/mob-poison-needle')

    // All 7 boss/elite volley archetypes map to distinct iconic sprites.
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b1', skillId: 'gm_kim_dao_lien_hoan', element: 'metal' })?.fxId).toBe('combat/boss-proj-gold-saber')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b2', skillId: 'gw_doc_long_tram_phong', element: 'wood' })?.fxId).toBe('combat/boss-proj-venom-fang')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b3', skillId: 'gwa_bich_ba_kiem_khi', element: 'water' })?.fxId).toBe('combat/boss-proj-azure-sword')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b4', skillId: 'dtb_thien_kim_tan_hoa', element: 'metal' })?.fxId).toBe('combat/boss-proj-gold-coin')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b5', skillId: 'dtt_chu_tuoc_hoa_vu', element: 'fire' })?.fxId).toBe('combat/boss-proj-fire-feather')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'b6', skillId: 'tm_van_kiem_quy_ma', element: 'fire' })?.fxId).toBe('combat/boss-proj-demon-sword')
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'e1', skillId: 'elite_gold_piercing_volley', element: 'earth' })?.fxId).toBe('combat/boss-proj-amber-bolt')

    // Player projectile must NEVER be hijacked.
    expect(resolveHostilePixelProjectileSpec({ ownerId: 'player', skillId: 'skill_basic_am_khi', element: 'metal' })).toBeUndefined()

    const hostileProjs: WorldProjectileVisualState[] = [
      { projectileId: 'hp1', ownerId: 'mob_1', skillId: 'cung_thu_luc_lam_ranged_shot', x: 500, y: 400, vx: -200, vy: 0, rotationRad: Math.PI, radiusPx: 14, element: 'physical' },
      { projectileId: 'pp1', ownerId: 'player', skillId: 'skill_basic_am_khi', x: 520, y: 400, vx: 200, vy: 0, rotationRad: 0, radiusPx: 14, element: 'metal' },
    ]
    const remaining = kit.syncProjectiles(hostileProjs, DEFAULT_WS3D_COORD_MAPPER, () => 0, 0)
    expect(kit.getActiveProjectileCount()).toBe(1)
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.projectileId).toBe('pp1')

    kit.dispose()
    pools.dispose()
    bank.dispose()
  })

  it('fixes projectile_volley telegraph corridor geometry and strips dead Wu Xing seals from hostile projectiles', () => {
    const tuBaoKit = BOSS_SKILL_KITS_BY_ID.kit_boss_tu_bao_trang_chu!
    const volleySkill = tuBaoKit.find((s) => s.skillId === 'dtb_thien_kim_tan_hoa')!
    const tele = buildEnemyTelegraphEmitEvent({
      enemyId: 'boss_tb',
      origin: { x: 400, y: 300 },
      aimAngleRad: Math.PI,
      progress01: 0,
      windupDurationSec: volleySkill.windupSec,
      fallbackElement: 'metal',
      skill: volleySkill,
    })
    expect(tele.shape).toBe('projectile_volley')
    expect(tele.radiusPx).toBeGreaterThanOrEqual(260)
    expect(tele.arcAngleDeg).toBe(58)

    const projSys = new WorldProjectileSystem()
    const proj = projSys.spawnHostileProjectile({
      ownerId: 'mob_doc_1',
      origin: { x: 400, y: 300 },
      aimAngleRad: Math.PI,
      speedPxPerSec: 380,
      radiusPx: 14,
      maxRangePx: 300,
      element: 'wood',
      baseDamage: 40,
      skillId: 'doc_su_mieu_cuong_ranged_shot',
    })
    expect(proj.skill.canTriggerReactions).toBe(false)
    expect(proj.skill.sealElement).toBeUndefined()
    expect(proj.skill.sealStacksToAdd).toBeUndefined()
  })

  it('keeps non-wood ground zones crimson_heavy, aligns volley world spread & thrust_line corridor 1:1, and deduplicates boss dissolve', () => {
    const mgr = new Ws3dVfxBossTelegraphManager()
    // Fire magma and Water frost ground zones stay crimson_heavy (uPoison=0), while Wood poison zone sets uPoison=1.
    const fireZoneSlot = mgr.spawnTelegraph(
      makeTelegraphEvent({
        id: 'tele_sk_fire_zone_1',
        telegraphShape: 'poison_ground_zone',
        activeTelegraphKind: 'crimson_heavy',
        element: 'fire',
        radiusPx: 170,
      }),
      0,
      0,
      () => 0,
    )!
    expect(fireZoneSlot.isPoisonAccent).toBe(false)
    expect(fireZoneSlot.mat.uniforms.uPoison!.value).toBe(0)

    const woodZoneSlot = mgr.spawnTelegraph(
      makeTelegraphEvent({
        id: 'tele_sk_wood_zone_2',
        telegraphShape: 'poison_ground_zone',
        activeTelegraphKind: 'crimson_heavy',
        element: 'wood',
        radiusPx: 170,
      }),
      0,
      0,
      () => 0,
    )!
    expect(woodZoneSlot.isPoisonAccent).toBe(true)
    expect(woodZoneSlot.mat.uniforms.uPoison!.value).toBe(1)

    // thrust_line corridor hitbox matches telegraph halfWidthM 1:1.
    const thrustSlot = mgr.spawnTelegraph(
      makeTelegraphEvent({
        id: 'tele_sk_thrust_3',
        telegraphShape: 'thrust_line',
        activeTelegraphKind: 'amber_directional',
        element: 'water',
        radiusPx: 240,
        telegraphArcAngleDeg: 42,
      }),
      0,
      0,
      () => 0,
    )!
    const sharedHalfW = resolveThrustLineHalfWidthM(240, 42)
    expect(thrustSlot.halfWidthM).toBeCloseTo(sharedHalfW, 5)
    // Player 5m downrange inside corridor (across = 0.5m) is HIT; at across = 2.0m (outside corridor, inside old cone) is SAFE.
    expect(isPointWithinWorldCorridorPx46({
      origin: { x: 0, y: 0 }, target: { x: 230, y: 14 }, aimAngleRad: 0,
      lengthPx46: 240, halfWidthM: sharedHalfW, bodyRadiusPx46: 14,
    })).toBe(true)
    expect(isPointWithinWorldCorridorPx46({
      origin: { x: 0, y: 0 }, target: { x: 230, y: 80 }, aimAngleRad: 0,
      lengthPx46: 240, halfWidthM: sharedHalfW, bodyRadiusPx46: 14,
    })).toBe(false)

    // Hostile volley spread stays exact +/-22 deg in world XZ plane whether aiming East (0) or North (-PI/2).
    const metalVolley = BOSS_SKILL_KITS_BY_ID.kit_boss_gold_metal!.find((s) => s.skillId === 'gm_kim_dao_lien_hoan')!
    for (const aim of [0, -Math.PI / 2]) {
      const bolts = buildHostileVolleyProjectiles({
        enemyId: 'b_m', templateId: 'boss_gold_metal', origin: { x: 0, y: 0 },
        aimAngleRad: aim, baseMight: 100, element: 'metal', skill: metalVolley,
      })
      const baseW = logicalAngleToWorldDir(aim).worldAngleRad
      const firstW = logicalAngleToWorldDir(bolts[0]!.aimAngleRad).worldAngleRad
      const lastW = logicalAngleToWorldDir(bolts[bolts.length - 1]!.aimAngleRad).worldAngleRad
      const spanDeg = Math.abs(((lastW - firstW) * 180) / Math.PI)
      expect(spanDeg).toBeCloseTo(metalVolley.projectileSpreadDeg!, 1)
      expect(Math.abs(((firstW - baseW) * 180) / Math.PI)).toBeCloseTo(metalVolley.projectileSpreadDeg! * 0.5, 1)
    }

    // BossKit: radial fire expanding_ring uses true hitbox diameter (~10m), NEVER spawns horizontal flame cone, and deduplicates dissolve.
    const bank = new Ws3dVfxAssetBank(null)
    const pools = new Ws3dVfxPools(bank)
    const kit = new Ws3dVfxBossKitController(bank, pools)
    kit.handleEvent(
      {
        id: 'vfx_esk_ring_fire', seq: 10, kind: 'skill_burst', burstKind: 'enemy_skill_crimson_heavy',
        vfxPackId: null, x: 500, y: 400, rotationRad: Math.PI, radiusPx: 220, worldScale: 1,
        anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'fire', delayMs: 0, ttlMs: 560,
        activeTelegraphKind: 'crimson_heavy', telegraphShape: 'expanding_ring', telegraphInnerRadiusPx: 88,
      },
      { endWx: 10, endY: 0, endWz: 10, radiusM: 2.25, ttlSec: 0.56, nightFactor: 0, groundHeightFn: () => 0 },
    )
    const ringSlots = kit.getFlipbookPool().getActiveSlots()
    expect(ringSlots.some((s) => s.fxId === 'combat/boss-fire-flame-cone')).toBe(false)
    const baokhiRing = ringSlots.find((s) => s.fxId === 'combat/boss-phase2-baokhi')
    expect(baokhiRing).toBeDefined()
    expect(baokhiRing!.widthM).toBeGreaterThan(9.0)

    // Deduplicate near-simultaneous boss_defeat_dissolve spawns at the same world position.
    const beforeDissolve = kit.getActiveCount()
    kit.spawnBossDefeatDissolve(10, 0, 10, 0)
    kit.spawnBossDefeatDissolve(10.1, 0, 10.1, 0)
    expect(kit.getActiveCount()).toBe(beforeDissolve + 1)

    // Verify every F9 Boss Preview skillNameKey resolves in both vi.json and en.json.
    for (const entry of getBossPreviewConfigSummaries()) {
      const parts = entry.skillNameKey.split('.')
      let viVal: unknown = viLocale
      let enVal: unknown = enLocale
      for (const p of parts) {
        viVal = (viVal as Record<string, unknown> | undefined)?.[p]
        enVal = (enVal as Record<string, unknown> | undefined)?.[p]
      }
      expect(typeof viVal, `vi missing ${entry.skillNameKey}`).toBe('string')
      expect(typeof enVal, `en missing ${entry.skillNameKey}`).toBe('string')
    }

    kit.dispose()
    pools.dispose()
    bank.dispose()
    mgr.dispose()
  })
})
