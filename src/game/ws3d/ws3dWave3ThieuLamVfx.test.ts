// Wave 3 WS3D presentation tests: F9 skill_only/impact_only/auto split, delayed secondary wave,
// Falling Golden Palm Pool (Dai Luc & Ban Nhuoc 4/7 palms), hero continuous spin resolver, and
// 3-layer hollow Vo Anh Con Toan Phong loop stop guard.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import heroMortalSheetJson from '../../../public/assets/ws3d/rig2d/sheets/hero_mortal_auth.sheet.json'
import type { SkillVfxEvent, WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { WorldComboSystem } from '@/core/world-combat/WorldComboSystem'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import { isHeroSheetSpinClip, resolveHeroMortalSheetClip } from './ws3dHeroSheetResolver'
import { resolveRig2dClipName } from './ws3dRig2dPlayback'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { resolveOverheadWeaponSpec } from './ws3dVfxOverheadWeapon'
import { PHONG_MA_TRIANGLE_RADIUS_M } from './ws3dVfxPhongMaStaffs'

function makePlayer(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'hero_mortal_auth',
    displayName: 'Hiep Khach', x: 500, y: 500, facing: 'east', aimAngleRad: 0, pose: 'idle',
    hp: 1000, maxHp: 1000, mp: 300, maxMp: 300, ward: 0, earthArmor: 0, alive: true,
    isResting: false, isMoving: false, moveSpeedPxPerSec: 0, isSelectedTarget: false,
    hitFlashRemainingMs: 0, inCombat: false, equippedWeaponType: 'saber', activeSeals: [], ...overrides,
  }
}

describe('Wave 3 WS3D: F9 Skill/Impact Split, Palm Pool, Delayed Wave & Hero Continuous Spin', () => {
  it('enforces F9 skill_only vs impact_only vs auto split across Ws3dSkillPreviewDriver, Ws3dVfxThieuLamController, and Overhead Vo Y', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const player = makePlayer()

    // 1) Thien Truc Tuyet Dao auto: 3 pure sequential saber-wave projectiles (0 melee slash)!
    driver.trigger('tl_thien_truc_tuyet_dao', 'auto', player, 0)
    const ttEvents: SkillVfxEvent[] = []
    let projCountPeak = 0
    for (let i = 0; i < 46; i += 1) {
      const s = driver.step(0.025, player)
      ttEvents.push(...s.events)
      projCountPeak = Math.max(projCountPeak, s.projectiles.length)
    }
    expect(ttEvents.some((e) => e.burstKind === 'nm_phach_tuyet_1')).toBe(false)
    expect(projCountPeak).toBeGreaterThanOrEqual(1)
    expect(ttEvents.filter((e) => e.burstKind === 'nm_bat_phuong_wave_hit').length).toBeGreaterThanOrEqual(3)

    // 2) skill_only suppresses hit/impact flipbooks & projectile arrival impact!
    driver.clear()
    driver.trigger('tl_phuc_ma_dao', 'skill_only', player, 0)
    let skillOnlyProjCount = 0
    let skillOnlyHitEvents = 0
    for (let i = 0; i < 40; i += 1) {
      const st = driver.step(0.03, player)
      skillOnlyProjCount = Math.max(skillOnlyProjCount, st.projectiles.length)
      skillOnlyHitEvents += st.events.filter((e) => e.burstKind === 'nm_bat_phuong_wave_hit').length
    }
    expect(skillOnlyProjCount).toBeGreaterThanOrEqual(1)
    expect(skillOnlyHitEvents).toBe(0)
    const layer = new Ws3dVfxLayer(null)

    // 3) impact_only keeps hero idle, suppresses Overhead Vo Y, and renders ONLY impact flipbook!
    for (let i = 0; i < 20; i += 1) layer.update(0.05, 500, 500, 0)
    driver.clear()
    driver.trigger('la_han_phuc_ho_quyen', 'impact_only', player, 0)
    const impactStep = driver.step(0.016, player)
    expect(impactStep.playerForActorLayer.pose).toBe('idle')
    expect(impactStep.playerForActorLayer.activeAnimClip).toBeUndefined()
    expect(impactStep.events[0]?.vfx3d?.previewLayer).toBe('impact_only')
    expect(resolveOverheadWeaponSpec(impactStep.events[0]!, 'fist')).toBeNull()
    layer.enqueueEvents(impactStep.events)
    layer.update(0.04, 500, 500, 0)
    const impactIds = new Set(layer.getThieuLamVfxController().getFlipbookPool().getActiveSlots().map((s) => s.fxId))
    expect(impactIds.has('combat/tl-fist-van-tu-imprint')).toBe(true)
    expect(impactIds.has('combat/tl-fist-phuc-ho')).toBe(false)
    layer.dispose()
  })

  it('previews Ban Nhuoc 4 palms in auto and 7 palms in climax, plus Tam Gioi 3-angle anchored sequence', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const player = makePlayer({ equippedWeaponType: 'fist' })

    const collectPalms = (mode: 'auto' | 'climax'): SkillVfxEvent[] => {
      driver.clear()
      driver.trigger('thieu_lam_ban_nhuoc_chuong', mode, player, 0)
      const all: SkillVfxEvent[] = []
      for (let i = 0; i < 80; i += 1) {
        all.push(...driver.step(0.025, player).events)
      }
      return all.filter((e) => e.burstKind === 'tl_ban_nhuoc_sky_palm_drop' || e.burstKind === 'tl_ban_nhuoc_3rd_sky_palm')
    }
    expect(collectPalms('auto')).toHaveLength(4)
    expect(collectPalms('climax')).toHaveLength(7)

    // Tam Gioi Quy Thien: 1.5x Golden Hero qi_burst Phap Tuong + 6-direction Luc Dao inward hex waves on 2D (camRight, camUp) plane!
    driver.clear()
    driver.trigger('tl_tam_gioi_quy_thien', 'auto', makePlayer({ equippedWeaponType: 'saber' }), 0)
    const tgEvents: SkillVfxEvent[] = []
    for (let i = 0; i < 40; i += 1) {
      tgEvents.push(...driver.step(0.025, player).events)
    }
    expect(tgEvents.some((e) => e.burstKind === 'tl_tam_gioi_cleave')).toBe(true)
    expect(tgEvents.some((e) => e.burstKind === 'tl_tam_gioi_slash_pulse')).toBe(false)
    expect(tgEvents.some((e) => e.burstKind === 'tl_tam_gioi_luc_dao_burst')).toBe(true)

    const tgLayer = new Ws3dVfxLayer(null)
    const phapTuongSpawns: Array<{ clip: string; style?: string }> = []
    tgLayer.setHeroAfterimageSpawner((clip, _tint, style) => {
      phapTuongSpawns.push({ clip, style })
      const root = new THREE.Group()
      return { root, update: () => undefined, dispose: () => { root.parent?.remove(root) } }
    })
    const tlTg = tgLayer.getThieuLamVfxController()
    const tgCleaveEvt = tgEvents.find((e) => e.burstKind === 'tl_tam_gioi_cleave')!
    tgLayer.enqueueEvents([tgCleaveEvt])
    const waitSec = Math.max(0.05, (tgCleaveEvt.delayMs ?? 0) * 0.001 + 0.03)
    tgLayer.update(waitSec * 0.5, 500, 500, 0)
    tgLayer.update(waitSec * 0.5, 500, 500, 0)
    expect(tlTg.getLucDaoWavePool().getActiveCount()).toBe(6)
    const camElevRad = (20.6 * Math.PI) / 180
    for (const yawTest of [0, Math.PI * 0.35]) {
      if (yawTest > 0) tgLayer.update(0.02, 500, 500, yawTest)
      const snaps = tlTg.getLucDaoWavePool().getActiveSnapshots()
      expect(snaps).toHaveLength(6)
      const camDir = new THREE.Vector3(
        Math.sin(yawTest) * Math.cos(camElevRad),
        Math.sin(camElevRad),
        Math.cos(yawTest) * Math.cos(camElevRad),
      ).normalize()
      const planeCx = snaps[0]!.targetWx + camDir.x * snaps[0]!.rayShiftM
      const planeCy = snaps[0]!.targetWy + camDir.y * snaps[0]!.rayShiftM
      const planeCz = snaps[0]!.targetWz + camDir.z * snaps[0]!.rayShiftM
      expect(snaps[0]!.rayShiftM).toBeGreaterThanOrEqual(1.85)
      for (let k = 0; k < 6; k += 1) {
        const s = snaps[k]!
        expect(s.planeAngleRad).toBeCloseTo(k * (Math.PI / 3), 4)
        // Exact coplanarity with 2D (camRight, camUp) plane -> dot(offsetFromPlaneCenter, camDir) == 0
        const dotCam = (s.wx - planeCx) * camDir.x + (s.wy - planeCy) * camDir.y + (s.wz - planeCz) * camDir.z
        expect(Math.abs(dotCam)).toBeLessThan(1e-4)
        expect(s.wy).toBeGreaterThan(0.1)
      }
    }
    expect(phapTuongSpawns).toEqual([{ clip: 'qi_burst', style: 'phap_tuong' }])
    expect(tlTg.getPhapTuongPool().getActiveDiagnostics()[0]?.scale).toBe(1.5)
    // Detonation plasma burst aligns vertically at exact 2D hex convergence height (targetY + 1.15m)
    const tgDetEvt = tgEvents.find((e) => e.burstKind === 'tl_tam_gioi_luc_dao_burst')!
    tgLayer.enqueueEvents([tgDetEvt])
    tgLayer.update(Math.max(0.05, (tgDetEvt.delayMs ?? 0) * 0.001 + 0.04), 500, 500, 0)
    const detBurstSlot = tlTg.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/tl-tam-gioi-detonate-burst')
    expect(detBurstSlot).toBeDefined()
    expect(detBurstSlot!.wy).toBeCloseTo(1.15, 2)
    expect(detBurstSlot!.widthM).toBeGreaterThanOrEqual(3.5)
    expect(tlTg.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-tam-gioi-detonate-ring')).toBe(false)
    tgLayer.enqueueEvents([{
      id: 'bn_phap', seq: 20, kind: 'skill_burst', burstKind: 'tl_ban_nhuoc_palm_wave', vfxPackId: null,
      x: 560, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 92, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'metal', delayMs: 0, ttlMs: 520,
    }])
    tgLayer.update(0.05, 500, 500, 0)
    expect(phapTuongSpawns.at(-1)).toEqual({ clip: 'drill_weapon_quyen', style: 'phap_tuong' })
    tgLayer.dispose()
  })

  it('resolves hero_mortal_auth spin_attack (QT192), verifies disk sheet parity, and stops 2-layer outer spin VFX cleanly on clip exit', () => {
    expect(isHeroSheetSpinClip('skill_tl_phuc_ma_18_spin_stand')).toBe(true)
    expect(isHeroSheetSpinClip('skill_tl_phuc_ma_18_spin_move')).toBe(true)
    expect(isHeroSheetSpinClip('attack_nm_tu_bi_1')).toBe(false)

    const standRes = resolveHeroMortalSheetClip({
      player: makePlayer({ inCombat: true, activeAnimClip: 'skill_tl_phuc_ma_18_spin_stand' }),
      poseKey: 'attack', heroIsMoving: false, lowHpInjured: false,
      choreoClipOverride: undefined, fishingState: null, activeStationSpotId: null,
      mountToggleEnabled: false, activeWeather: 'clear', nightFactor: 0,
    })
    expect(standRes.clipName).toBe('spin_attack')

    const moveRes = resolveHeroMortalSheetClip({
      player: makePlayer({ inCombat: true, isMoving: true, activeAnimClip: 'skill_tl_phuc_ma_18_spin_move' }),
      poseKey: 'run', heroIsMoving: true, lowHpInjured: false,
      choreoClipOverride: undefined, fishingState: null, activeStationSpotId: null,
      mountToggleEnabled: false, activeWeather: 'clear', nightFactor: 0,
    })
    expect(moveRes.clipName).toBe('spin_attack')

    // Verify packed hero_mortal_auth.sheet.json on disk contains spin_attack (QT192, loop=true, fps=12)!
    const sheetClips = heroMortalSheetJson.clips as Record<string, { fps: number; loop: boolean; frameCount: number }>
    expect(sheetClips.spin_attack).toBeDefined()
    expect(sheetClips.spin_attack!.loop).toBe(true)
    expect(sheetClips.spin_attack!.fps).toBe(12)
    expect(sheetClips.spin_attack!.frameCount).toBeGreaterThanOrEqual(3)

    // 3 spin layers (inner cyclone + wide outer attack-range cyclone + ground Sanskrit ring) start on tl_phuc_ma_18_spin and stop cleanly 0.14s after clip exit!
    const layer = new Ws3dVfxLayer(null)
    layer.enqueueEvents([{
      id: 'spin_1', seq: 1, kind: 'skill_burst', burstKind: 'tl_phuc_ma_18_spin', vfxPackId: null,
      x: 500, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 88, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'physical', delayMs: 0, ttlMs: 500,
    }])
    layer.update(0.05, 500, 500, 0, { playerActiveAnimClip: 'skill_tl_phuc_ma_18_spin_stand' })
    const spinSlots = layer.getThieuLamVfxController().getFlipbookPool().getActiveSlots()
    const spinIds = new Set(spinSlots.map((s) => s.fxId))
    expect(spinIds.has('combat/tl-phuc-ma-18-spin')).toBe(true)
    expect(spinIds.has('combat/tl-phuc-ma-18-spin-outer')).toBe(true)
    expect(spinSlots.find((s) => s.fxId === 'combat/tl-phuc-ma-18-spin-outer')!.widthM).toBeGreaterThanOrEqual(4.85)
    expect(spinIds.has('combat/tl-phuc-ma-18-staff-ghost')).toBe(false)
    expect(spinIds.has('combat/tl-phuc-ma-18-sanskrit-ring')).toBe(true)

    // Continuous spin VFX MUST stay alive past 12.0s (well beyond 8.0s initial TTL) while spin clip holds!
    for (let i = 0; i < 120; i += 1) {
      layer.update(0.1, 500, 500, 0, { playerActiveAnimClip: 'skill_tl_phuc_ma_18_spin_move' })
    }
    const longSpinIds = new Set(layer.getThieuLamVfxController().getFlipbookPool().getActiveSlots().map((s) => s.fxId))
    expect(longSpinIds.has('combat/tl-phuc-ma-18-spin')).toBe(true)
    expect(longSpinIds.has('combat/tl-phuc-ma-18-spin-outer')).toBe(true)
    expect(longSpinIds.has('combat/tl-phuc-ma-18-staff-ghost')).toBe(false)
    expect(longSpinIds.has('combat/tl-phuc-ma-18-sanskrit-ring')).toBe(true)

    // Leave spin clip for > 0.14s -> all 3 loops immediately stop!
    layer.update(0.08, 500, 500, 0, { playerActiveAnimClip: null })
    layer.update(0.08, 500, 500, 0, { playerActiveAnimClip: null })
    expect(layer.getThieuLamVfxController().getFlipbookPool().getActiveSlots()).toHaveLength(0)
    layer.dispose()

    // Legacy Rig2D fallback maps spin clips to looping Dat Ma spin / parry / run instead of one-shot attack
    expect(resolveRig2dClipName((c) => c === 'skill_vd_dat_ma_spin_stand_loop' || c === 'attack', 'skill_tl_phuc_ma_18_spin_stand')).toBe('skill_vd_dat_ma_spin_stand_loop')
    expect(resolveRig2dClipName((c) => c === 'run' || c === 'attack', 'skill_tl_phuc_ma_18_spin_move')).toBe('run')
  })

  it('enforces Wave 5A fixes: La Han pure Van Tu only (0 oval ring), flat downward Palm Pool, and 3D Phong Ma equilateral triangle converging on center', () => {
    const layer = new Ws3dVfxLayer(null)
    const tl = layer.getThieuLamVfxController()

    // 1) La Han Phuc Ho Quyen: rotating golden Van Tu burst on tl_phuc_ho_van_tu_hit!
    layer.enqueueEvents([
      {
        id: 'lh_cast', seq: 1, kind: 'skill_burst', burstKind: 'tl_auto_gold_jab', vfxPackId: null,
        x: 580, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 108, worldScale: 0.96,
        anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'physical', delayMs: 0, ttlMs: 420,
      },
      {
        id: 'lh_hit', seq: 2, kind: 'skill_burst', burstKind: 'tl_phuc_ho_van_tu_hit', vfxPackId: null,
        x: 580, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 108, worldScale: 0.96,
        anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'physical', delayMs: 0, ttlMs: 480,
      },
    ])
    layer.update(0.04, 500, 500, 0)
    const lhSlots = tl.getFlipbookPool().getActiveSlots()
    expect(lhSlots.some((s) => s.fxId === 'combat/tl-fist-phuc-ho')).toBe(false)
    const vanTu = lhSlots.find((s) => s.fxId === 'combat/tl-fist-van-tu-imprint')
    expect(vanTu).toBeDefined()
    expect(vanTu!.widthM).toBeCloseTo(1.78, 2)
    expect(vanTu!.billboardSpinRadSec).toBeCloseTo(2.2, 2)
    const z0 = vanTu!.mesh.rotation.z
    layer.update(0.10, 500, 500, 0)
    expect(vanTu!.mesh.rotation.z).toBeGreaterThan(z0 + 0.15)

    // 1B) Vi Da Tao Duong staff quad bottom stays safely above terrain (+0.10m clearance, zero bottom clipping)!
    layer.enqueueEvents([{
      id: 'vd_slam_clip', seq: 20, kind: 'skill_burst', burstKind: 'tl_staff_vi_da', vfxPackId: null,
      x: 580, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 92, worldScale: 0.98,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'metal', delayMs: 0, ttlMs: 520,
    }])
    layer.update(0.02, 500, 500, 0)
    const viDaSlot = tl.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/tl-staff-vi-da')
    expect(viDaSlot).toBeDefined()
    expect(viDaSlot!.wy - viDaSlot!.heightM * 0.5).toBeGreaterThanOrEqual(0.08)

    // 2) Dai Luc Kim Cang Chuong: zero premature ground ring/impulse before touchdown; flat downward Palm Pool fires
    //    crater + outward air shockwave + impulse ONLY on touchdown (0.20 + 0.15 = 0.35s)!
    for (const aimRad of [0, Math.PI, -Math.PI * 0.5, Math.PI * 0.5]) {
      const palmLayer = new Ws3dVfxLayer(null)
      const palmTl = palmLayer.getThieuLamVfxController()
      palmLayer.enqueueEvents([{
        id: `dl_palm_${aimRad}`, seq: 3, kind: 'skill_burst', burstKind: 'tl_dai_luc_palm_cone', vfxPackId: null,
        x: 592, y: 500, fromX: 500, fromY: 500, rotationRad: aimRad, radiusPx: 92, worldScale: 0.96,
        anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 520,
      }])
      palmLayer.update(0.05, 500, 500, 0)
      expect(palmLayer.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
      expect(palmTl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-palm-air-shockwave')).toBe(false)
      const airMesh = palmTl.getPalmPool().getActiveMainMeshes()[0]!
      const airNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(airMesh.quaternion)
      expect(airNormal.y).toBeGreaterThan(0.96)
      // Step to touchdown (condense 0.20 + plunge 0.15 = 0.35s) -> dead-flat (-PI/2) + air shockwave + impulse!
      for (let k = 0; k < 7; k += 1) palmLayer.update(0.05, 500, 500, 0)
      expect(palmLayer.consumePresentationImpulses().hitstopMs).toBeGreaterThan(0)
      const shockSlot = palmTl.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/tl-palm-air-shockwave')
      expect(shockSlot).toBeDefined()
      expect(shockSlot!.orientation).toBe('ground_flat')
      expect(palmTl.getPalmPool().getActiveShock3dCount()).toBeGreaterThanOrEqual(1)
      const landMesh = palmTl.getPalmPool().getActiveMainMeshes()[0]!
      expect(landMesh.rotation.x).toBeCloseTo(-Math.PI / 2, 2)
      const tipDir = new THREE.Vector3(0, 1, 0).applyQuaternion(landMesh.quaternion)
      const expectedDir = logicalAngleToWorldDir(aimRad)
      expect(tipDir.x).toBeCloseTo(expectedDir.dirWx, 2)
      expect(tipDir.z).toBeCloseTo(expectedDir.dirWz, 2)
      palmLayer.dispose()
    }

    // 2B) Translucent Golden Qi Mist plunges with 4 ghost afterimages (tan anh), ZERO vertical beam, and ZERO ground handprint!
    const mistLayer = new Ws3dVfxLayer(null)
    mistLayer.setPlayerAttackSpeed(2.0)
    mistLayer.enqueueEvents([{
      id: 'dl_mist', seq: 30, kind: 'skill_burst', burstKind: 'tl_dai_luc_palm_cone', vfxPackId: null,
      x: 592, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 92, worldScale: 1.0,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 520,
      attackSpeedScale: 2.0,
    }])
    mistLayer.update(0.08, 500, 500, 0)
    mistLayer.update(0.06, 500, 500, 0)
    const mistTl = mistLayer.getThieuLamVfxController()
    expect(mistTl.getPalmPool().getActiveVisibleGhostCount()).toBeGreaterThanOrEqual(2)
    expect(mistTl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-sky-buddha-palm-drop')).toBe(false)
    mistLayer.update(0.08, 500, 500, 0)
    expect(mistTl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-palm-air-shockwave')).toBe(true)
    expect(mistTl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-dai-luc-ground-crater')).toBe(false)
    expect(mistTl.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-sky-buddha-crater')).toBe(false)

    // 2C) Huyen Hu Diem Huyet v7: 2x AOE (184/188px, 4.16m circle) + 1 ground-plane random-yaw brush slash as unified Skill VFX (no impact hit)
    const hhDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_huyen_hu_diem_huyet')!.combatSkillDef!
    expect(hhDef.stages[0]!.defaultAoeRadiusPx).toBe(184)
    expect(hhDef.stages[1]!.defaultAoeRadiusPx).toBe(188)
    for (const stg of hhDef.stages) {
      expect(stg.onHitBurstKind).toBeUndefined()
      expect(stg.onHitVfx3d).toBeUndefined()
    }
    const vdDriver = new Ws3dSkillPreviewDriver()
    const daggerPlayer = makePlayer({ equippedWeaponType: 'dual_dagger' })
    vdDriver.trigger('vd_huyen_hu_diem_huyet', 'skill_only', daggerPlayer, 0)
    const hhLayer = new Ws3dVfxLayer(null)
    let peakHuyenHuSlashCount = 0
    let saw2xCircle = false
    let sawGroundPlaneSlash = false
    for (let k = 0; k < 25; k += 1) {
      const st = vdDriver.step(0.02, daggerPlayer)
      if (st.events.length > 0) hhLayer.enqueueEvents(st.events)
      hhLayer.update(0.02, 500, 500, 0)
      const vdCtrl = hhLayer.getVoDangPixelVfxController()
      for (const s of vdCtrl.getFlipbookPool().getActiveSlots()) {
        if (s.fxId === 'combat/vd-but-huyen-hu-circle' && Math.abs(s.widthM - 4.16) < 0.05) saw2xCircle = true
      }
      const slashSnaps = vdCtrl.getCalligraphyHelper().glyphEngine.getActiveSlashBrushSnapshots()
      peakHuyenHuSlashCount = Math.max(peakHuyenHuSlashCount, slashSnaps.length)
      for (const sl of slashSnaps) {
        if (sl.groundPlane && Math.abs(sl.rotX + Math.PI * 0.5) < 1e-3 && sl.wy < 0.2 && sl.baseSizeM > 3.5) {
          sawGroundPlaneSlash = true
        }
      }
    }
    expect(peakHuyenHuSlashCount).toBe(1)
    expect(saw2xCircle).toBe(true)
    expect(sawGroundPlaneSlash).toBe(true)
    hhLayer.dispose()

    // 2D) Ngan Cau Thiet Hoach converts Attack Speed into deterministic stroke-tier unlocks with FIXED cast duration!
    const nganCauDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_ngan_cau_thiet_hoach')!.combatSkillDef!
    const comboLow = new WorldComboSystem()
    const cLow1 = comboLow.resolveAndAdvanceCast({ skill: nganCauDef, slotId: 'auto', weaponKey: 'dual_dagger', cooldownReductionPercent: 0, attackSpeed: 0.85, targetId: 'e1' })
    const cLow2 = comboLow.resolveAndAdvanceCast({ skill: nganCauDef, slotId: 'auto', weaponKey: 'dual_dagger', cooldownReductionPercent: 0, attackSpeed: 0.85, targetId: 'e1' })
    expect([cLow1.stage.stageId, cLow2.stage.stageId]).toEqual(['vd_ncth_c0_dao', 'vd_ncth_c0_dao'])
    expect(cLow1.cooldownSec).toBeCloseTo(0.52, 3)
    const comboHigh = new WorldComboSystem()
    const seenStagesHigh: string[] = []
    const seenCdsHigh: number[] = []
    const seenRatiosHigh: number[] = []
    for (let k = 0; k < 6; k += 1) {
      const r = comboHigh.resolveAndAdvanceCast({ skill: nganCauDef, slotId: 'auto', weaponKey: 'dual_dagger', cooldownReductionPercent: 0, attackSpeed: 1.95, targetId: 'e1' })
      seenStagesHigh.push(r.stage.stageId)
      seenCdsHigh.push(r.cooldownSec)
      seenRatiosHigh.push(r.stage.stagePowerRatio)
    }
    expect(seenStagesHigh).toEqual(['vd_ncth_c0_dao', 'vd_ncth_c1_thien', 'vd_ncth_c2_vo', 'vd_ncth_c3_do', 'vd_ncth_c4_phong', 'vd_ncth_c5_long'])
    // Fixed cast durations stay 100% unscaled even at 1.95x Attack Speed!
    expect(seenCdsHigh).toEqual([0.52, 0.62, 0.76, 0.88, 1.00, 1.12])
    // Higher stroke count = strictly higher damage!
    for (let k = 1; k < seenRatiosHigh.length; k += 1) expect(seenRatiosHigh[k]!).toBeGreaterThan(seenRatiosHigh[k - 1]!)

    // 2E) Y Thien Do Long Cong 1.5x 5-Hit: 4 characters persist on earth in black ink, then turn Red + Framed on 5th 3D Seal slam!
    vdDriver.clear()
    vdDriver.trigger('vo_dang_y_thien_do_long_cong', 'auto', daggerPlayer, 0)
    const ytLayer = new Ws3dVfxLayer(null)
    const ytPool = ytLayer.getVoDangPixelVfxController().getCalligraphyHelper().fallingSealPool
    let sawUnsealedGroundedFour = false
    let sawRedFramedFour = false
    for (let k = 0; k < 55; k += 1) {
      const st = vdDriver.step(0.02, daggerPlayer)
      if (st.events.length > 0) ytLayer.enqueueEvents(st.events)
      ytLayer.update(0.02, 500, 500, 0)
      if (ytPool.getActiveSmallCharDropCount() === 4 && ytPool.getActiveSealedRedCharCount() === 0) sawUnsealedGroundedFour = true
      if (ytPool.getActiveSealedRedCharCount() === 4) sawRedFramedFour = true
    }
    expect(sawUnsealedGroundedFour).toBe(true)
    expect(sawRedFramedFour).toBe(true)
    ytLayer.dispose()
    mistLayer.dispose()

    // 3) Basic Con Phap: diagonal aim aligns staff world offset along true 3D logicalAngleToWorldDir (not foreshortened cos/sin)
    const basicLayer = new Ws3dVfxLayer(null)
    const diagAim = Math.PI * 0.25
    basicLayer.enqueueEvents([{
      id: 'basic_con_diag', seq: 10, kind: 'skill_burst', burstKind: 'basic_con_sweep', vfxPackId: null,
      x: 580, y: 550, fromX: 500, fromY: 500, rotationRad: diagAim, radiusPx: 92, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 500,
    }])
    basicLayer.update(0.02, 500, 500, 0)
    const conSlot = basicLayer.getBasicAndAgileVfxController().getBasicSixController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/basic-con-sweep')
    expect(conSlot).toBeDefined()
    const diagExpected = logicalAngleToWorldDir(diagAim)
    const heroWx0 = 500 / 46
    const heroWz0 = 500 / (46 * 0.62)
    const offDirX = (conSlot!.wx - heroWx0) / 1.18
    const offDirZ = (conSlot!.wz - heroWz0) / 1.18
    expect(offDirX).toBeCloseTo(diagExpected.dirWx, 1)
    expect(offDirZ).toBeCloseTo(diagExpected.dirWz, 1)
    basicLayer.dispose()

    // 3) Phong Ma Toan Truong: 3D equilateral triangle (120 deg apart at 1.85m) toppling inward to exact target center!
    layer.enqueueEvents([{
      id: 'pm_tri', seq: 4, kind: 'skill_burst', burstKind: 'vd_hoanh_tao_cyclone', vfxPackId: null,
      x: 592, y: 500, fromX: 500, fromY: 500, rotationRad: 0, radiusPx: 94, worldScale: 0.96,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 520,
    }])
    layer.update(0.01, 500, 500, 0)
    const initialStaffs = tl.getPhongMaStaffPool().getActiveStaffSnapshots()
    expect(initialStaffs).toHaveLength(3)
    // Verify equilateral triangle vertices: exact 120 deg separation & radius 1.85m around target center!
    for (let i = 0; i < 3; i += 1) {
      const a = initialStaffs[i]!
      const b = initialStaffs[(i + 1) % 3]!
      expect(Math.hypot(a.baseWx - a.targetWx, a.baseWz - a.targetWz)).toBeCloseTo(PHONG_MA_TRIANGLE_RADIUS_M, 2)
      const sideLen = Math.hypot(a.baseWx - b.baseWx, a.baseWz - b.baseWz)
      expect(sideLen).toBeCloseTo(PHONG_MA_TRIANGLE_RADIUS_M * Math.sqrt(3), 2)
      expect(a.toppleRad).toBeCloseTo(0, 2)
    }
    // Verify Vi Da Con 3D GLB mesh (wp4002a_staff) hot-swap straightens & scales to exact 1.92m reach!
    const mockGlbGroup = new THREE.Group()
    const mockMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 1.72, 8),
      new THREE.MeshStandardMaterial({ map: new THREE.DataTexture(new Uint8Array([220, 170, 64, 255]), 1, 1) }),
    )
    mockMesh.rotation.z = -(9.11035 * Math.PI) / 180
    mockGlbGroup.add(mockMesh)
    expect(tl.getPhongMaStaffPool().applyViDaStaffRoot(mockGlbGroup)).toBe(true)
    // Step past all 3 sequential topple touchdowns (~0.52s) -> all 3 staff tips converge right on target center!
    for (let k = 0; k < 10; k += 1) layer.update(0.052, 500, 500, 0)
    const landedStaffs = tl.getPhongMaStaffPool().getActiveStaffSnapshots()
    expect(landedStaffs).toHaveLength(3)
    for (const st of landedStaffs) {
      expect(st.usesViDaGlb).toBe(true)
      expect(st.toppleRad).toBeGreaterThan(Math.PI * 0.45)
      expect(Math.hypot(st.tipWorldX - st.targetWx, st.tipWorldZ - st.targetWz)).toBeLessThan(0.12)
    }
    layer.dispose()
  })

  it('prevents cross-skill F9 bleed, Bao Vu skill_only child hit leaks, Tam Gioi duplicate impact bursts, and blank Vo Dang impact_only frames', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const player = makePlayer()

    // 1) Switching from Ban Nhuoc (auto) to Phuc Ma Dao (skill_only) mid-preview clears stale pending palms!
    driver.trigger('thieu_lam_ban_nhuoc_chuong', 'auto', player, 0)
    driver.step(0.05, player)
    driver.trigger('tl_phuc_ma_dao', 'skill_only', player, 0)
    const afterSwitchEvents: SkillVfxEvent[] = []
    for (let i = 0; i < 40; i += 1) afterSwitchEvents.push(...driver.step(0.03, player).events)
    expect(afterSwitchEvents.some((e) => e.burstKind === 'tl_ban_nhuoc_sky_palm_drop' || e.burstKind === 'tl_ban_nhuoc_3rd_sky_palm')).toBe(false)

    // 2) Bao Vu Le Hoa Cham in skill_only emits radial child needles with ZERO gh_bao_vu_needle_hit bursts!
    driver.trigger('skill_gh_bao_vu_le_hoa_cham', 'skill_only', player, 0)
    let sawNeedleProj = false
    let needleHitBursts = 0
    for (let i = 0; i < 45; i += 1) {
      const f = driver.step(0.05, player)
      if (f.projectiles.some((p) => p.vfx3d?.presetId === 'gh_bao_vu_needle')) sawNeedleProj = true
      needleHitBursts += f.events.filter((e) => e.burstKind === 'gh_bao_vu_needle_hit').length
    }
    expect(sawNeedleProj).toBe(true)
    expect(needleHitBursts).toBe(0)

    // 3) Tam Gioi Quy Thien in impact_only emits exactly 1 clean impact event (tl_tam_gioi_luc_dao_burst)
    driver.trigger('tl_tam_gioi_quy_thien', 'impact_only', player, 0)
    const tgImpact = driver.step(0.016, player)
    expect(tgImpact.events).toHaveLength(1)
    expect(tgImpact.events[0]?.burstKind).toBe('tl_tam_gioi_luc_dao_burst')

    // 4) Unified Vo Dang melee skills render target-anchored flipbooks in impact_only (never blank!)
    const layer = new Ws3dVfxLayer(null)
    for (const vdSkill of ['vo_dang_mien_chuong', 'vd_bat_quai_du_than_chuong', 'vo_dang_thai_cuc_kiem', 'vo_dang_thai_cuc_quyen']) {
      driver.trigger(vdSkill, 'impact_only', player, 0)
      const frame = driver.step(0.016, player)
      expect(frame.events.length).toBeGreaterThanOrEqual(1)
      layer.enqueueEvents(frame.events)
      layer.update(0.03, 500, 500, 0)
      expect(layer.getVoDangPixelVfxController().getFlipbookPool().getActiveCount()).toBeGreaterThanOrEqual(1)
      for (let k = 0; k < 20; k += 1) layer.update(0.05, 500, 500, 0)
    }
    layer.dispose()
  })

  it('verifies v7 polish: bottom-flush ground-anchored shockwaves + 7 golden cloud afterimages, Ngan Cau PixelFX implosion torso burst, and Y Thien 1:1 4-quadrant seal fit', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const layer = new Ws3dVfxLayer(null)
    const tl = layer.getThieuLamVfxController()
    const vd = layer.getVoDangPixelVfxController()

    // A) Thieu Lam Dai Luc Kim Cang Chuong: >= 6 visible cloud meshes + TRUE 3D ground impact (16x16 terrain ground_flat + 3D flared shock-crown, ZERO 2D billboard)
    const fistPlayer = makePlayer({ equippedWeaponType: 'fist' })
    driver.trigger('dai_luc_kim_cang_chuong', 'auto', fistPlayer, 0)
    let peakVisibleCloudMeshes = 0
    let peakShock3dCount = 0
    let sawTlGroundFlat3d = false
    let sawTl2dBillboard = false
    for (let i = 0; i < 36; i += 1) {
      const f = driver.step(0.02, fistPlayer)
      layer.enqueueEvents(f.events)
      layer.update(0.02, 500, 500, 0)
      const visMeshes = tl.getPalmPool().root.children.filter((c) => c.visible).length
      peakVisibleCloudMeshes = Math.max(peakVisibleCloudMeshes, visMeshes)
      peakShock3dCount = Math.max(peakShock3dCount, tl.getPalmPool().getActiveShock3dCount())
      for (const s of tl.getFlipbookPool().getActiveSlots()) {
        if (s.fxId === 'combat/tl-palm-air-shockwave') {
          if (s.orientation === 'ground_flat' && s.usesTerrainGeo) sawTlGroundFlat3d = true
          if (s.orientation === 'billboard') sawTl2dBillboard = true
        }
      }
    }
    expect(peakVisibleCloudMeshes).toBeGreaterThanOrEqual(6)
    expect(sawTlGroundFlat3d).toBe(true)
    expect(sawTl2dBillboard).toBe(false)
    expect(peakShock3dCount).toBeGreaterThanOrEqual(1)

    // B) Vo Dang Ngan Cau Thiet Hoach: PixelFX implosion spawns on target torso (wy ~ 1.08m, 208x184 aspect), zero ground shockwave
    driver.clear()
    const daggerPlayer = makePlayer({ equippedWeaponType: 'dual_dagger' })
    driver.trigger('vd_ngan_cau_thiet_hoach', 'auto', daggerPlayer, 0)
    let nganCauHitWy = -1
    let nganCauAspect = 0
    let leakedGroundShock = false
    for (let i = 0; i < 45; i += 1) {
      const f = driver.step(0.025, daggerPlayer)
      layer.enqueueEvents(f.events)
      layer.update(0.025, 500, 500, 0)
      for (const s of vd.getFlipbookPool().getActiveSlots()) {
        if (s.fxId === 'combat/vd-but-ngan-cau-hit') {
          nganCauHitWy = s.wy
          nganCauAspect = s.heightM / s.widthM
        }
        if (s.fxId === 'combat/vd-ytdl-seal-air-shockwave') leakedGroundShock = true
      }
    }
    expect(nganCauHitWy).toBeCloseTo(1.08, 2)
    expect(nganCauAspect).toBeCloseTo(184 / 208, 2)
    expect(leakedGroundShock).toBe(false)

    // C) Vo Dang Y Thien Do Long Cong: 4 black-ink chars turn red under 1:1 3D Seal + bottom-flush ground shockwave
    driver.clear()
    driver.trigger('vo_dang_y_thien_do_long_cong', 'auto', daggerPlayer, 0)
    let sealedRedPeak = 0
    let ytdlShockBottomMinY = Number.POSITIVE_INFINITY
    let ytdlShockFloorOriginMaxY = 0
    let sawImprint = false
    for (let i = 0; i < 70; i += 1) {
      const f = driver.step(0.025, daggerPlayer)
      layer.enqueueEvents(f.events)
      layer.update(0.025, 500, 500, 0)
      sealedRedPeak = Math.max(sealedRedPeak, vd.getCalligraphyHelper().fallingSealPool.getActiveSealedRedCharCount())
      for (const s of vd.getFlipbookPool().getActiveSlots()) {
        if (s.fxId === 'combat/vd-ytdl-seal-ground-imprint') sawImprint = true
        if (s.fxId === 'combat/vd-ytdl-seal-air-shockwave') {
          const bottomY = s.wy - s.heightM * 0.5
          ytdlShockBottomMinY = Math.min(ytdlShockBottomMinY, bottomY)
          ytdlShockFloorOriginMaxY = Math.max(ytdlShockFloorOriginMaxY, bottomY + s.heightM * (4 / 128))
        }
      }
    }
    expect(sealedRedPeak).toBe(4)
    expect(sawImprint).toBe(true)
    expect(ytdlShockBottomMinY).toBeGreaterThanOrEqual(0.01)
    expect(ytdlShockFloorOriginMaxY).toBeLessThanOrEqual(0.14)

    layer.dispose()
  })
})
