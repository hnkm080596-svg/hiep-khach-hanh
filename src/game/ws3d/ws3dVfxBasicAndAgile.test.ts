import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import { Ws3dAssetCache } from './ws3dAssets'
import { SKILL_PREVIEW_CATALOG } from './ws3dSkillPreviewCatalog'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dBasicAndAgileVfxController } from './ws3dVfxBasicAndAgile'
import { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { Ws3dVfxPools } from './ws3dVfxPools'

function makeTestPlayer(): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'hero',
    spritePackId: 'ws3d_hero_v1',
    displayName: 'Hero',
    x: 1000,
    y: 900,
    facing: 'south',
    pose: 'idle',
    hp: 500,
    maxHp: 500,
    mp: 150,
    maxMp: 150,
    ward: 0,
    earthArmor: 0,
    alive: true,
    moveSpeedPxPerSec: 180,
    isMoving: false,
    isResting: false,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    activeSeals: [],
  }
}

describe('ws3dSkillPreviewDriver & ws3dVfxBasicAndAgile', () => {
  it('registers all 33 canonical v3.4 martial skills cleanly in SKILL_PREVIEW_CATALOG', () => {
    expect(SKILL_PREVIEW_CATALOG).toHaveLength(33)
    const seen = new Set<string>()
    for (const entry of SKILL_PREVIEW_CATALOG) {
      expect(seen.has(entry.skillId)).toBe(false)
      seen.add(entry.skillId)
      expect(V34_MARTIAL_SKILL_SPECS_BY_ID.has(entry.skillId)).toBe(true)
      expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.has(entry.skillId)).toBe(true)
    }
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.group === 'basic_agile')).toHaveLength(10)
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.group === 'giang_ho')).toHaveLength(8)
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.group === 'thieu_lam')).toHaveLength(9)
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.group === 'vo_dang')).toHaveLength(6)
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.hasClimax).length).toBeGreaterThanOrEqual(7)
    expect(SKILL_PREVIEW_CATALOG.filter((e) => e.hasKite).map((e) => e.skillId)).toEqual([
      'skill_basic_tieu_phap',
      'skill_gh_huyen_am_tieu_phap',
      'skill_gh_that_luat_doan_hon_tieu',
      'skill_gh_bich_hai_trieu_sinh_khuc',
      'thieu_lam_phuc_ma_thap_bat_con',
    ])
  })

  it('cycles auto stages, flies preview projectiles to impact (incl. 5-needle Bao Vu barrage), and drives climax modes cleanly', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const livePlayer = makeTestPlayer()

    // Multi-hit Origin Basic Quyen Phap cycles stages cleanly and keeps inCombat=true so preview weapons render.
    driver.trigger('skill_basic_dao_phap', 'auto', livePlayer, 0)
    const daoStep = driver.step(0.016, livePlayer)
    expect(daoStep.playerForActorLayer.inCombat).toBe(true)
    expect(daoStep.playerForActorLayer.equippedWeaponType).toBe('saber')

    driver.trigger('skill_basic_quyen_phap', 'auto', livePlayer, 0)
    const step1 = driver.step(0.016, livePlayer)
    expect(step1.active).toBe(true)
    expect(step1.events[0]?.vfx3d?.presetId).toBe('basic_quyen_imprint_1')
    expect(step1.playerForActorLayer.pose).toBe('attack')

    driver.trigger('skill_basic_quyen_phap', 'auto', livePlayer, 0)
    const step2 = driver.step(0.016, livePlayer)
    expect(step2.events[0]?.vfx3d?.presetId).toBe('basic_quyen_imprint_2')

    // Projectile Am Khi skill defers launch to contactDelayMs, fans 3 darts (+/-12 deg), and emits arrival impact bursts.
    driver.trigger('skill_basic_am_khi', 'auto', livePlayer, 0)
    const projCast = driver.step(0.02, livePlayer)
    expect(projCast.events[0]!.x - livePlayer.x).toBeGreaterThanOrEqual(180)
    let peakAmKhiProj = projCast.projectiles.length
    let impactSeen = false
    for (let i = 0; i < 16; i += 1) {
      const f = driver.step(0.08, livePlayer)
      peakAmKhiProj = Math.max(peakAmKhiProj, f.projectiles.length)
      if (f.events.some((e) => e.vfx3d?.presetId === 'basic_amkhi_bolt_hit')) impactSeen = true
    }
    expect(peakAmKhiProj).toBe(3)
    expect(impactSeen).toBe(true)

    // Cam Phap Co Ban emits 360-deg self_aoe soundwave with radiusPx=180 and zero projectile bolt.
    driver.trigger('skill_basic_tieu_phap', 'auto', livePlayer, 0)
    const camLaunch = driver.step(0.02, livePlayer)
    expect(camLaunch.projectiles).toHaveLength(0)
    expect(camLaunch.events[0]?.radiusPx).toBe(180)
    expect(camLaunch.events[0]?.vfx3d?.presetId).toBe('basic_tieu_ripple')
    expect(camLaunch.playerForActorLayer.activeAnimClip).toBe('flute_play_stand_loop')

    // Flute Kite preview plays flute_play_move_loop while moving smoothly, then settles cleanly to stand loop.
    driver.trigger('skill_basic_tieu_phap', 'kite', livePlayer, 0)
    const kiteStart = driver.step(0.1, livePlayer)
    expect(kiteStart.playerForActorLayer.isMoving).toBe(true)
    expect(kiteStart.playerForActorLayer.pose).toBe('run')
    expect(kiteStart.playerForActorLayer.activeAnimClip).toBe('flute_play_move_loop')
    expect(kiteStart.playerForActorLayer.x).not.toBe(livePlayer.x)
    for (let i = 0; i < 22; i += 1) driver.step(0.1, livePlayer)
    const kiteEnd = driver.step(0.05, livePlayer)
    expect(kiteEnd.playerForActorLayer.isMoving).toBe(false)
    expect(kiteEnd.playerForActorLayer.activeAnimClip).toBe('flute_play_stand_loop')

    // Bao Vu Le Hoa Cham launches a gliding Frozen Orb at contactDelayMs emitting 360-deg silver needle rings + 12-needle final nova!
    driver.trigger('skill_gh_bao_vu_le_hoa_cham', 'auto', livePlayer, 0)
    const bvLaunch = driver.step(0.016, livePlayer)
    expect(bvLaunch.events[0]?.id.startsWith('preview_vfx_')).toBe(true)
    let bvOrbSeen = false
    let bvHitBursts = 0
    let peakPreviewNeedles = 0
    for (let i = 0; i < 30; i += 1) {
      const f = driver.step(0.08, livePlayer)
      if (f.projectiles.some((p) => p.vfx3d?.presetId === 'gh_bao_vu_orb')) bvOrbSeen = true
      const needleCount = f.projectiles.filter((p) => p.vfx3d?.presetId === 'gh_bao_vu_needle').length
      peakPreviewNeedles = Math.max(peakPreviewNeedles, needleCount)
      bvHitBursts += f.events.filter((ev) => ev.burstKind === 'gh_bao_vu_needle_hit' && ev.vfx3d?.presetId === 'gh_bao_vu_needle_hit').length
    }
    expect(bvOrbSeen).toBe(true)
    expect(peakPreviewNeedles).toBeGreaterThanOrEqual(12)
    expect(bvHitBursts).toBeGreaterThanOrEqual(36)

    // Track B Chan Vo previews all 7 random scattered falling sky swords + 1.38x 7th Bagua (zero vd_that_tinh_lien_chau), and Thien Truc honors nm_bat_phuong_wave_hit.
    driver.trigger('vd_chan_vo_that_tiet_kiem', 'auto', livePlayer, 0)
    let chanVoDrops = 0
    let chanVoImpacts = 0
    let chanVoFinalScale = 0
    let chanVoLienChau = false
    for (let i = 0; i < 20; i += 1) {
      const f = driver.step(0.08, livePlayer)
      const drops = f.events.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')
      const impacts = f.events.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_impact')
      chanVoDrops += drops.length
      chanVoImpacts += impacts.length
      for (const imp of impacts) chanVoFinalScale = imp.worldScale
      if (f.events.some((ev) => ev.burstKind === 'vd_that_tinh_lien_chau')) chanVoLienChau = true
    }
    expect(chanVoDrops).toBe(7)
    expect(chanVoImpacts).toBe(7)
    expect(chanVoFinalScale).toBeCloseTo(1.38, 2)
    expect(chanVoLienChau).toBe(false)

    driver.trigger('tl_thien_truc_tuyet_dao', 'auto', livePlayer, 0)
    let thienTrucWaveHitSeen = false
    for (let i = 0; i < 14; i += 1) {
      const f = driver.step(0.08, livePlayer)
      if (f.events.some((ev) => ev.burstKind === 'nm_bat_phuong_wave_hit' && ev.vfx3d?.presetId === 'nm_bat_phuong_wave_hit')) {
        thienTrucWaveHitSeen = true
      }
    }
    expect(thienTrucWaveHitSeen).toBe(true)

    // Climax mode fires dedicated event with climax audioId and expires cleanly.
    const climaxTrigger = driver.trigger('vo_dang_thai_cuc_kiem', 'climax', livePlayer, 0)
    expect(climaxTrigger.audioId).toBe('sfx_climax_taiji_chime')
    const climaxStep = driver.step(0.016, livePlayer)
    expect(climaxStep.events[0]?.vfx3d?.presetId).toBe('vd_thai_cuc_kiem_climax')

    for (let i = 0; i < 15; i += 1) driver.step(0.1, livePlayer)
    const idleStep = driver.step(0.1, livePlayer)
    expect(idleStep.active).toBe(false)
    expect(idleStep.playerForActorLayer).toBe(livePlayer)
  })

  it('suppresses legacy 3D hit-spark leak (spawnTargetHitImpact) for completed HD-2D basic skills (Basic Dao & Basic Con)', () => {
    const layer = new Ws3dVfxLayer(null)
    const staffVfx = (layer as unknown as { staffVfx: { spawnTargetHitImpact: (...args: unknown[]) => void } }).staffVfx
    const impactSpy = vi.spyOn(staffVfx, 'spawnTargetHitImpact')

    const daoVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_basic_dao_phap')!.stages[0]!.vfx.vfx3d!
    const conVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_basic_con_phap')!.stages[0]!.vfx.vfx3d!
    const pmVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('thieu_lam_phuc_ma_thap_bat_con')!.stages[0]!.vfx.vfx3d!

    // Cast Basic Dao (saber), then Than Phap + hostile 3D skill -> damage popup STILL suppresses legacy 3D hit-spark!
    layer.update(0.15, 1000, 900, 0, { playerEquippedWeaponType: 'saber' })
    layer.enqueueEvents([
      {
        id: 'vfx_basic_dao_1', seq: 1, kind: 'skill_burst', burstKind: 'basic_dao_sweep', vfxPackId: null,
        x: 1000, y: 900, rotationRad: 0, radiusPx: 78, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 12, element: 'metal', delayMs: 0, ttlMs: 360,
        vfx3d: daoVfx3d,
      },
      {
        id: 'vfx_agile_step_1', seq: 2, kind: 'skill_burst', burstKind: 'gh_lang_ba_mirage', vfxPackId: null,
        x: 1020, y: 900, rotationRad: 0, radiusPx: 40, worldScale: 0.85, anchorPlane: 'ground_25d',
        verticalOffsetPx: 0, element: 'water', delayMs: 0, ttlMs: 300,
        vfx3d: V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_lang_ba_vi_bo')!.stages[0]!.vfx.vfx3d!,
      },
      {
        id: 'vfx_esk_boss_slam', seq: 3, kind: 'skill_burst', burstKind: 'boss_slam', vfxPackId: null,
        x: 1040, y: 900, rotationRad: 0, radiusPx: 90, worldScale: 1, anchorPlane: 'ground_25d',
        verticalOffsetPx: 0, element: 'fire', delayMs: 0, ttlMs: 360,
        vfx3d: pmVfx3d,
      },
      {
        id: 'vfx_hit_1', seq: 4, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1060, y: 900, rotationRad: 0, radiusPx: 20, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 0, element: 'metal', amount: 85, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(impactSpy).not.toHaveBeenCalled()

    // Cast Bao Vu Le Hoa Cham projectile event -> ZERO phantom static projectile_bolt meshes or PointLights spawned, overhead stamp still triggers!
    const bvVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')!.stages[0]!.vfx.vfx3d!
    const pools = (layer as unknown as { pools: { getActiveMeshCount: () => number; getActiveLightCount: () => number } }).pools
    const meshBeforeBv = pools.getActiveMeshCount()
    const lightBeforeBv = pools.getActiveLightCount()
    layer.update(0.15, 1000, 900, 0, { playerEquippedWeaponType: 'hidden_weapon' })
    layer.enqueueEvents([
      {
        id: 'vfx_skill_bv_1', seq: 10, kind: 'skill_burst', burstKind: 'gh_bao_vu_needle', vfxPackId: null,
        x: 1120, y: 900, fromX: 1000, fromY: 900, rotationRad: 0, radiusPx: 24, worldScale: 0.82,
        anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'wood', delayMs: 0, ttlMs: 360,
        vfx3d: bvVfx3d,
      },
    ])
    expect(pools.getActiveMeshCount()).toBe(meshBeforeBv)
    expect(pools.getActiveLightCount()).toBe(lightBeforeBv)
    expect(layer.getOverheadWeaponActiveCount()).toBeGreaterThanOrEqual(1)

    // Cast Basic Con (spear_staff) + enemy damage popup -> ZERO legacy 3D hit-spark spawned!
    layer.update(0.15, 1000, 900, 0, { playerEquippedWeaponType: 'spear_staff' })
    layer.enqueueEvents([
      {
        id: 'vfx_basic_con_1', seq: 3, kind: 'skill_burst', burstKind: 'basic_con_sweep', vfxPackId: null,
        x: 1000, y: 900, rotationRad: 0, radiusPx: 82, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 12, element: 'earth', delayMs: 0, ttlMs: 360,
        vfx3d: conVfx3d,
      },
      {
        id: 'vfx_hit_2', seq: 4, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1060, y: 900, rotationRad: 0, radiusPx: 20, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 0, element: 'earth', amount: 90, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(impactSpy).not.toHaveBeenCalled()

    // Slice C migrated tl_phuc_ma_18_spin to 100% HD-2D -> legacy 3D staffVfx.spawnTargetHitImpact is now suppressed!
    layer.update(0.15, 1000, 900, 0, { playerEquippedWeaponType: 'spear_staff' })
    layer.enqueueEvents([
      {
        id: 'vfx_tl_1', seq: 5, kind: 'skill_burst', burstKind: 'tl_phuc_ma_18_spin', vfxPackId: null,
        x: 1000, y: 900, rotationRad: 0, radiusPx: 66, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 12, element: 'earth', delayMs: 0, ttlMs: 360,
        vfx3d: pmVfx3d,
      },
      {
        id: 'vfx_hit_3', seq: 6, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1060, y: 900, rotationRad: 0, radiusPx: 20, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 0, element: 'earth', amount: 110, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(impactSpy).not.toHaveBeenCalled()

    // Un-migrated legacy preset (vd_dat_ma_spin_loop) still allows legacy 3D hit-spark hook cleanly.
    layer.update(0.15, 1000, 900, 0, { playerEquippedWeaponType: 'spear_staff' })
    layer.enqueueEvents([
      {
        id: 'vfx_legacy_1', seq: 7, kind: 'skill_burst', burstKind: 'vd_dat_ma_spin_loop', vfxPackId: null,
        x: 1000, y: 900, rotationRad: 0, radiusPx: 66, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 12, element: 'earth', delayMs: 0, ttlMs: 360,
      },
      {
        id: 'vfx_hit_4', seq: 8, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1060, y: 900, rotationRad: 0, radiusPx: 20, worldScale: 1, anchorPlane: 'body_25d',
        verticalOffsetPx: 0, element: 'earth', amount: 115, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(impactSpy).toHaveBeenCalledTimes(1)
    layer.dispose()
  })

  it('handles Batch 1 basics & Than Phap with toneMapped disabled shaders and preserves non-exclusive hooks', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const decals = new Ws3dVfxDecalManager(bank)
    const pools = new Ws3dVfxPools(bank)
    const ctrl = new Ws3dBasicAndAgileVfxController(bank, decals, pools)

    ctrl.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        expect(obj.material.toneMapped).toBe(false)
        expect(obj.material.fragmentShader).not.toContain('#include <tonemapping_fragment>')
        expect(obj.material.fragmentShader).not.toContain('#include <colorspace_fragment>')
      }
    })

    const ctx = {
      endWx: 2.8,
      endY: 0,
      endWz: 0.4,
      heroWx: 0,
      heroY: 0,
      heroWz: 0,
      radiusM: 1.1,
      ttlSec: 0.35,
      nightFactor: 0,
      groundHeightFn: () => 0,
      onImpulse: () => undefined,
    }

    const baseEvt = {
      id: 'e1',
      kind: 'skill_burst' as const,
      burstKind: 'basic_kiem_crescent',
      vfxPackId: null,
      x: 100,
      y: 0,
      fromX: 0,
      fromY: 0,
      rotationRad: 0.22,
      radiusPx: 78,
      worldScale: 0.9,
      anchorPlane: 'body_25d' as const,
      verticalOffsetPx: -14,
      element: 'physical' as const,
      delayMs: 0,
      ttlMs: 360,
    }

    const spawnedAfterimages: Array<{ clip: string; hex: number; y: number }> = []
    ctrl.setHeroAfterimageSpawner((clip, tintHex) => {
      const root = new THREE.Group()
      const rec = { clip, hex: tintHex, y: 0 }
      spawnedAfterimages.push(rec)
      return {
        root,
        update: () => { rec.y = root.position.y },
        dispose: () => { root.parent?.remove(root) },
      }
    })

    expect(ctrl.handleEvent(baseEvt, ctx)).toBe(true)
    // basic_kiem_crescent & all 6 basics render through basicSix pixel flipbooks, zero opaque slashPool slabs!
    const basicPool = ctrl.getBasicSixController().getFlipbookPool()
    expect(basicPool.getActiveSlots().map((s) => s.fxId)).toEqual(['combat/sword-slash', 'combat/sword-impact'])

    // Quyen spawns 3 staggered chest imprints; Am Khi spawns 3 diagonal rays + suppresses legacy bolt; Cam spawns 360-deg ground wave.
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e_quyen', burstKind: 'basic_quyen_imprint_1' }, ctx)).toBe(true)
    expect(basicPool.getActiveSlots().filter((s) => s.fxId === 'combat/basic-fist-imprint')).toHaveLength(3)

    // Basic Con spawns pixelized Co Long staff smash + impact-synced ground shockwave air-ring at 0.2075s.
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e_con', burstKind: 'basic_con_sweep' }, ctx)).toBe(true)
    const conSweep = basicPool.getActiveSlots().find((s) => s.fxId === 'combat/basic-con-sweep')
    const conShock = basicPool.getActiveSlots().find((s) => s.fxId === 'combat/basic-con-shockring')
    expect(conSweep).toBeDefined()
    expect(conShock).toBeDefined()
    expect(conShock!.orientation).toBe('ground_flat')
    expect(conShock!.delayRemainingSec).toBeCloseTo(0.2075, 3)

    // Am Khi consumes cast event + syncs 3 real fan darts through pixelProjectilePool at [1.45, 0.95, 0.35]m heights!
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e_amkhi', burstKind: 'basic_amkhi_bolt', rotationRad: 0 }, { ...ctx, endWx: ctx.heroWx + 0.4 })).toBe(true)
    const amkhiVfx3d = { presetId: 'basic_amkhi_bolt', meshKind: 'projectile_bolt' as const, textureSlot: 'tex_trail_qi_ribbon', elementPalette: 'physical' as const, hdrIntensity: 0.95, lightRadiusM: 3, lightColorHex: '#e2ecff', hitstopMs: 12, cameraShakePx: 1, groundConform: false }
    const fanDeg = [-12, 0, 12]
    const fanProjs = fanDeg.map((deg, idx) => {
      const rad = (deg * Math.PI) / 180
      return { ownerId: 'player', projectileId: `p_am_${idx + 1}`, skillId: 'skill_basic_am_khi', x: 100, y: 0, vx: Math.cos(rad) * 600, vy: Math.sin(rad) * 600, rotationRad: rad, radiusPx: 16, element: 'physical' as const, vfx3d: amkhiVfx3d }
    })
    const remAfterBasic = ctrl.syncProjectiles(fanProjs, { pxPerMeterX: 46, pxPerMeterZ: 28.52, coreToWorldXZ: (x: number, y: number) => ({ wx: x / 46, wz: y / 28.52 }), worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46, y: wz * 28.52 }) }, () => 0, 0)
    expect(remAfterBasic).toHaveLength(0)
    const dartHeights = ctrl.getBasicSixController().getProjectilePool().getActiveSlots().map((s) => Number(s.wy.toFixed(2))).sort((a, b) => b - a)
    expect(dartHeights).toEqual([1.45, 0.95, 0.35])
    ctrl.syncProjectiles([], { pxPerMeterX: 46, pxPerMeterZ: 28.52, coreToWorldXZ: (x: number, y: number) => ({ wx: x / 46, wz: y / 28.52 }), worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46, y: wz * 28.52 }) }, () => 0, 0)

    expect(ctrl.handleEvent({ ...baseEvt, id: 'e_cam', burstKind: 'basic_tieu_ripple', element: 'water', radiusPx: 180 }, ctx)).toBe(true)
    expect(basicPool.getActiveSlots().some((s) => s.fxId === 'combat/basic-cam-wave' && s.orientation === 'ground_flat')).toBe(true)

    // Lang Ba micro-sidestep spawns crisp cyan-jade Rig2D afterimage + water-ink ripple!
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e2', burstKind: 'lang_ba_micro_sidestep', element: 'water', amount: 0.9 }, ctx)).toBe(true)
    expect(spawnedAfterimages).toHaveLength(1)
    ctrl.update(0.10, 0)
    expect(spawnedAfterimages[0]!.clip).toBe('skill_vd_luu_van_dash')
    expect(ctrl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tp-nhat-vi-water-ripple')).toBe(true)

    // All 4 Than Phap are exclusively handled by HD-2D Ws3dVfxThanPhapController (zero legacy 3D fallback!).
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e3', burstKind: 'tp_nhat_vi_water_step' }, ctx)).toBe(true)
    expect(ctrl.handleEvent({ ...baseEvt, id: 'e4', burstKind: 'tp_the_van_cloud_step', element: 'water', amount: 0.95 }, ctx)).toBe(true)

    expect(ctrl.getActiveCount()).toBeGreaterThanOrEqual(8)
    ctrl.update(0.05, 0)
    for (let i = 0; i < 16; i += 1) ctrl.update(0.1, 0)
    expect(ctrl.getActiveCount()).toBe(0)

    ctrl.dispose()
    pools.dispose()
    decals.dispose()
    bank.dispose()
  })

  it('conforms basic_tieu_ripple ground waves to sloped stairs/cliffs and falls back to direct sheet load on stale manifest', async () => {
    const bank = new Ws3dVfxAssetBank(null)
    const decals = new Ws3dVfxDecalManager(bank)
    const pools = new Ws3dVfxPools(bank)
    const ctrl = new Ws3dBasicAndAgileVfxController(bank, decals, pools)

    // Simulated staircase rising +0.9m uphill (-Z) and cliff dropping -2.0m downhill (+Z).
    const stairHeight = (_wx: number, wz: number): number => (wz < -1 ? 2.0 + Math.min(1.0, (-wz - 1) * 0.4) : wz > 2.5 ? 0.0 : 2.0)
    const handled = ctrl.handleEvent(
      {
        id: 'e_cam_slope',
        kind: 'skill_burst',
        burstKind: 'basic_tieu_ripple',
        vfxPackId: null,
        x: 0,
        y: 0,
        fromX: 0,
        fromY: 0,
        rotationRad: 0,
        radiusPx: 180,
        worldScale: 0.85,
        anchorPlane: 'ground_25d',
        verticalOffsetPx: 0,
        element: 'water',
        delayMs: 0,
        ttlMs: 560,
      },
      {
        endWx: 0, endY: 2.0, endWz: 0,
        heroWx: 0, heroY: 2.0, heroWz: 0,
        radiusM: 3.9, ttlSec: 0.56, nightFactor: 0,
        groundHeightFn: stairHeight,
        onImpulse: () => undefined,
      },
    )
    expect(handled).toBe(true)
    const camSlots = ctrl.getBasicSixController().getFlipbookPool().getActiveSlots().filter((s) => s.fxId === 'combat/basic-cam-wave')
    expect(camSlots).toHaveLength(2)
    const primary = camSlots[0]!
    expect(primary.usesTerrainGeo).toBe(true)
    expect(primary.mat.polygonOffset).toBe(true)
    const posAttr = primary.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const cliffAttr = primary.mesh.geometry.getAttribute('aCliffAlpha') as THREE.BufferAttribute
    let maxVertY = -Infinity
    let minCliffAlpha = 1
    for (let i = 0; i < posAttr.count; i += 1) {
      maxVertY = Math.max(maxVertY, posAttr.getY(i))
      minCliffAlpha = Math.min(minCliffAlpha, cliffAttr.getX(i))
    }
    // Uphill stair vertices must rise above flat hero plane so the wave never buries underground.
    expect(maxVertY).toBeGreaterThan(0.8)
    // Steep cliff drop vertices must fade aCliffAlpha smoothly below 1.0.
    expect(minCliffAlpha).toBeLessThan(0.5)

    ctrl.dispose()
    pools.dispose()
    decals.dispose()
    bank.dispose()

    // Stale manifest (missing combat/basic-cam-wave) must still fall back to loading basic_cam_wave.webp directly.
    const requestedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: '20261213',
      fetchFn: vi.fn(async () => ({
        ok: true,
        json: async () => ({ schemaVersion: '1.0.0-hd2d-fx', count: 0, effects: [] }),
      })) as unknown as typeof fetch,
      loadImageFn: vi.fn(async (url: string) => {
        requestedUrls.push(url)
        return { naturalWidth: 640, naturalHeight: 320 } as HTMLImageElement
      }),
    })
    const pool = new Ws3dVfxPixelFlipbookPool(cache, 4, 'test_stale_manifest')
    pool.preloadIds(['combat/basic-cam-wave'])
    await new Promise((r) => setTimeout(r, 20))
    expect(requestedUrls).toEqual(['/assets/hd2d/fx/basic_cam_wave.webp?v=20261213'])
    expect(pool.getTextureIfLoaded('combat/basic-cam-wave')).not.toBeNull()
    pool.dispose()
    cache.disposeAll()
  })

  it('matches Three.js Y-yaw orientation on terrain-conforming ground flipbooks, guards NaN heights, and recovers from transient texture errors', async () => {
    const flatPool = new Ws3dVfxPixelFlipbookPool(null, 4, 'test_yaw_parity')
    const yawRad = Math.PI * 0.5
    flatPool.spawn({
      fxId: 'combat/langba-step',
      wx: 2, wy: 0.06, wz: -3,
      widthM: 4, heightM: 2,
      orientation: 'ground_flat',
      groundYawRad: yawRad,
    })
    flatPool.spawn({
      fxId: 'combat/basic-cam-wave',
      wx: 2, wy: 0.06, wz: -3,
      widthM: 4, heightM: 2,
      orientation: 'ground_flat',
      groundYawRad: yawRad,
      groundHeightFn: () => 0,
      groundLiftM: 0.06,
    })
    const [flatSlot, conformedSlot] = flatPool.getActiveSlots()
    expect(flatSlot!.usesTerrainGeo).toBe(false)
    expect(conformedSlot!.usesTerrainGeo).toBe(true)

    // Compare corner (u=1, v=1) => local (+width/2, 0, -height/2) rotated by Euler(-PI/2, yawRad, 0, 'YXZ').
    flatSlot!.mesh.updateMatrixWorld(true)
    const flatTopRight = new THREE.Vector3(0.5, 0.5, 0).applyMatrix4(flatSlot!.mesh.matrixWorld)
    const confPos = conformedSlot!.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const confUv = conformedSlot!.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute
    let matchedTopRight: THREE.Vector3 | null = null
    for (let i = 0; i < confPos.count; i += 1) {
      if (Math.abs(confUv.getX(i) - 1) < 1e-4 && Math.abs(confUv.getY(i) - 1) < 1e-4) {
        matchedTopRight = new THREE.Vector3(
          conformedSlot!.mesh.position.x + confPos.getX(i),
          conformedSlot!.mesh.position.y + confPos.getY(i),
          conformedSlot!.mesh.position.z + confPos.getZ(i),
        )
        break
      }
    }
    expect(matchedTopRight).not.toBeNull()
    expect(matchedTopRight!.x).toBeCloseTo(flatTopRight.x, 4)
    expect(matchedTopRight!.y).toBeCloseTo(flatTopRight.y, 4)
    expect(matchedTopRight!.z).toBeCloseTo(flatTopRight.z, 4)

    // NaN heightfield samples must never poison vertex positions or bounding spheres.
    flatPool.spawn({
      fxId: 'combat/basic-cam-wave',
      wx: 0, wy: 0, wz: 0,
      widthM: 6, heightM: 6,
      orientation: 'ground_flat',
      groundHeightFn: (x) => (x > 0 ? Number.NaN : 1.0),
      groundLiftM: 0.08,
    })
    const nanSlot = flatPool.getActiveSlots()[2]!
    const nanPos = nanSlot.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < nanPos.count; i += 1) {
      expect(Number.isFinite(nanPos.getX(i))).toBe(true)
      expect(Number.isFinite(nanPos.getY(i))).toBe(true)
      expect(Number.isFinite(nanPos.getZ(i))).toBe(true)
    }
    expect(Number.isFinite(nanSlot.mesh.geometry.boundingSphere?.radius ?? Number.NaN)).toBe(true)
    flatPool.dispose()

    // Transient image failure must NOT cache a solid DataTexture fallback, and subsequent spawn retries cleanly.
    let attempts = 0
    const retryCache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: '20261213',
      fetchFn: vi.fn(async () => ({
        ok: true,
        json: async () => ({ schemaVersion: '1.0.0-hd2d-fx', count: 0, effects: [] }),
      })) as unknown as typeof fetch,
      loadImageFn: vi.fn(async () => {
        attempts += 1
        if (attempts === 1) throw new Error('transient network error')
        return { naturalWidth: 640, naturalHeight: 320 } as HTMLImageElement
      }),
    })
    const retryPool = new Ws3dVfxPixelFlipbookPool(retryCache, 4, 'test_transient_retry')
    retryPool.preloadIds(['combat/basic-cam-wave'])
    await new Promise((r) => setTimeout(r, 20))
    expect(attempts).toBe(1)
    expect(retryPool.getTextureIfLoaded('combat/basic-cam-wave')).toBeNull()

    retryPool.spawn({
      fxId: 'combat/basic-cam-wave',
      wx: 0, wy: 0.08, wz: 0,
      widthM: 7.8, heightM: 7.8,
      orientation: 'ground_flat',
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(attempts).toBe(2)
    const recovered = retryPool.getTextureIfLoaded('combat/basic-cam-wave')
    expect(recovered).not.toBeNull()
    expect(recovered instanceof THREE.DataTexture).toBe(false)
    retryPool.dispose()
    retryCache.disposeAll()
  })
})
