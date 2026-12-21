// Unit tests for 16 FPS baked HD-2D Overhead Vo Y flipbooks and calm hero combat choreography.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { SkillVfxEvent, WorldActorVisualState } from '@/core/contracts/worldRuntime'
import {
  isOverheadVoYAutoAttackClip,
  resolveCalmCombatClipForWeapon,
  resolveHeroStationChoreographyFrame,
} from './ws3dStationChoreography'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import {
  resolveOverheadWeaponSpec,
  resolveScaledOverheadTtlSec,
  Ws3dOverheadWeaponVfxController,
} from './ws3dVfxOverheadWeapon'

function makeEvent(overrides: Partial<SkillVfxEvent> = {}): SkillVfxEvent {
  return {
    id: overrides.id ?? 'ov_1',
    seq: overrides.seq ?? 1,
    kind: overrides.kind ?? 'skill_burst',
    burstKind: overrides.burstKind ?? 'basic_kiem_crescent',
    vfxPackId: null,
    x: 1000,
    y: 900,
    fromX: 900,
    fromY: 900,
    rotationRad: 0.22,
    radiusPx: 78,
    worldScale: 0.9,
    anchorPlane: 'body_25d',
    verticalOffsetPx: -14,
    element: overrides.element ?? 'physical',
    delayMs: 0,
    ttlMs: 380,
    ...overrides,
  }
}

function makePlayer(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: 'vo_mon_nam_ba026',
    displayName: 'Hero',
    x: 1000,
    y: 900,
    facing: 'east',
    pose: 'attack',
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
    inCombat: true,
    equippedWeaponType: 'sword',
    ...overrides,
  }
}

describe('ws3dVfxOverheadWeapon & calm hero choreography', () => {
  it('enforces toneMapped=false, maps all 6 calligraphy stamps cleanly, never mirrors left, and replaces rapid casts', () => {
    const preloadSpy = vi.spyOn(Ws3dVfxPixelFlipbookPool.prototype, 'preloadIds')
    const bank = new Ws3dVfxAssetBank(null)
    const ctrl = new Ws3dOverheadWeaponVfxController(bank)
    expect(preloadSpy).toHaveBeenCalledTimes(1)
    expect(preloadSpy.mock.calls[0]![0]).toHaveLength(6)
    preloadSpy.mockRestore()

    ctrl.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        expect(obj.material.toneMapped).toBe(false)
        expect(obj.material.fragmentShader).not.toContain('#include <tonemapping_fragment>')
        expect(obj.material.fragmentShader).not.toContain('#include <colorspace_fragment>')
      }
    })

    const basicCases = [
      { burstKind: 'basic_quyen_imprint_1', weapon: 'fist', fxId: 'combat/voy-stamp-quyen', kind: 'fist' },
      { burstKind: 'colong_133_chinh_kich_l', weapon: 'fist', fxId: 'combat/voy-stamp-quyen', kind: 'fist' },
      { burstKind: 'colong_133_chinh_kich_r', weapon: 'fist', fxId: 'combat/voy-stamp-quyen', kind: 'fist' },
      { burstKind: 'basic_dao_arc', weapon: 'saber', fxId: 'combat/voy-stamp-dao', kind: 'saber' },
      { burstKind: 'basic_con_sweep', weapon: 'spear_staff', fxId: 'combat/voy-stamp-con', kind: 'staff' },
      { burstKind: 'basic_kiem_crescent', weapon: 'sword', fxId: 'combat/voy-stamp-kiem', kind: 'sword' },
      { burstKind: 'basic_amkhi_bolt', weapon: 'dual_dagger', fxId: 'combat/voy-stamp-am', kind: 'hidden_weapon' },
      { burstKind: 'basic_tieu_ripple', weapon: 'hidden_flute', fxId: 'combat/voy-stamp-cam', kind: 'flute' },
    ] as const
    for (const tc of basicCases) {
      const spec = resolveOverheadWeaponSpec(makeEvent({ burstKind: tc.burstKind }), tc.weapon)
      expect(spec?.kind).toBe(tc.kind)
      expect(spec?.tier).toBe('basic')
      expect(spec?.fxId).toBe(tc.fxId)
      expect(spec?.flipX).toBe(false)
      expect(spec?.replaceAllActive).toBe(true)
      expect(spec?.ttlSec).toBe(0.75)
    }

    // All 23 bespoke 2-word non-basic [1] Auto skill stamps resolve to dedicated 224x96 sheets (Thai Cuc Kiem vs Quyen split).
    const bespokeCases = [
      { burstKind: 'gh_ngu_phong_slash', weapon: 'sword', fxId: 'combat/voy-stamp-ngu-phong', kind: 'sword' },
      { burstKind: 'gh_cuong_phong_flurry', weapon: 'saber', fxId: 'combat/voy-stamp-cuong-phong', kind: 'saber' },
      { burstKind: 'gh_truy_hon_dart', weapon: 'dual_dagger', fxId: 'combat/voy-stamp-truy-hon', kind: 'hidden_weapon' },
      { burstKind: 'gh_man_thien_fan', weapon: 'dual_dagger', fxId: 'combat/voy-stamp-man-thien', kind: 'hidden_weapon' },
      { burstKind: 'gh_bao_vu_needle', weapon: 'dual_dagger', fxId: 'combat/voy-stamp-bao-vu', kind: 'hidden_weapon' },
      { burstKind: 'gh_huyen_am_wave', weapon: 'hidden_flute', fxId: 'combat/voy-stamp-huyen-am', kind: 'flute' },
      { burstKind: 'gh_that_luat_crescent', weapon: 'hidden_flute', fxId: 'combat/voy-stamp-that-luat', kind: 'flute' },
      { burstKind: 'gh_bich_hai_tide', weapon: 'hidden_flute', fxId: 'combat/voy-stamp-bich-hai', kind: 'flute' },
      { burstKind: 'nm_tu_bi_slash_1', weapon: 'saber', fxId: 'combat/voy-stamp-phuc-ma', kind: 'saber' },
      { burstKind: 'nm_tu_bi_slash_3', weapon: 'saber', fxId: 'combat/voy-stamp-phuc-ma', kind: 'saber' },
      { burstKind: 'nm_phach_tuyet_1', weapon: 'saber', fxId: 'combat/voy-stamp-thien-truc', kind: 'saber' },
      { burstKind: 'tl_tam_gioi_cleave', weapon: 'saber', fxId: 'combat/voy-stamp-tam-gioi', kind: 'saber' },
      { burstKind: 'tl_auto_gold_jab', weapon: 'fist', fxId: 'combat/voy-stamp-phuc-ho', kind: 'fist' },
      { burstKind: 'tl_dai_luc_palm_cone', weapon: 'fist', fxId: 'combat/voy-stamp-kim-cang', kind: 'fist' },
      { burstKind: 'tl_ban_nhuoc_palm_wave', weapon: 'fist', fxId: 'combat/voy-stamp-ban-nhuoc', kind: 'fist' },
      { burstKind: 'vd_auto_dinh_giang_2', weapon: 'spear_staff', fxId: 'combat/voy-stamp-vi-da', kind: 'staff' },
      { burstKind: 'vd_hoanh_tao_cyclone', weapon: 'spear_staff', fxId: 'combat/voy-stamp-phong-ma', kind: 'staff' },
      { burstKind: 'tl_phuc_ma_18_spin', weapon: 'spear_staff', fxId: 'combat/voy-stamp-thap-bat', kind: 'staff' },
      { burstKind: 'vd_than_mon_slash', weapon: 'sword', fxId: 'combat/voy-stamp-than-mon', kind: 'sword' },
      { burstKind: 'vd_cv_flying_sword_bolt', weapon: 'sword', fxId: 'combat/voy-stamp-chan-vo', kind: 'sword' },
      { burstKind: 'vd_thai_cuc_auto_silent', weapon: 'sword', fxId: 'combat/voy-stamp-thai-cuc-kiem', kind: 'sword' },
      { burstKind: 'vd_quyen_mien_palm', weapon: 'fist', fxId: 'combat/voy-stamp-mien-chuong', kind: 'fist' },
      { burstKind: 'vd_quyen_bat_quai_palm', weapon: 'fist', fxId: 'combat/voy-stamp-bat-quai', kind: 'fist' },
      { burstKind: 'vd_quyen_thai_cuc_palm', weapon: 'fist', fxId: 'combat/voy-stamp-thai-cuc-quyen', kind: 'fist' },
    ] as const
    for (const tc of bespokeCases) {
      const spec = resolveOverheadWeaponSpec(makeEvent({ burstKind: tc.burstKind }), tc.weapon)
      expect(spec?.fxId).toBe(tc.fxId)
      expect(spec?.kind).toBe(tc.kind)
      expect(spec?.widthM).toBeCloseTo(2.63, 2)
      expect(spec?.flipX).toBe(false)
    }

    // All 7 elevated climax/detonation stamps unlock cleanly (including vfx_v34_det_ & vfx_v34_cmp_).
    const climaxCases = [
      { id: 'vfx_skill_1', burstKind: 'tl_ban_nhuoc_3rd_sky_palm', weapon: 'fist', element: 'fire', fxId: 'combat/voy-stamp-climax-ban-nhuoc', kind: 'fist' },
      { id: 'vfx_skill_2', burstKind: 'vd_thai_cuc_climax_diagram', weapon: 'sword', element: 'water', fxId: 'combat/voy-stamp-climax-thai-cuc', kind: 'sword' },
      { id: 'vfx_skill_3', burstKind: 'vd_thai_cuc_climax_diagram', weapon: 'fist', element: 'earth', fxId: 'combat/voy-stamp-climax-thai-cuc', kind: 'fist' },
      { id: 'vfx_skill_4', burstKind: 'gh_bich_hai_3rd_blossom', weapon: 'hidden_flute', element: 'water', fxId: 'combat/voy-stamp-climax-trieu-sinh', kind: 'flute' },
      { id: 'vfx_v34_det_1', burstKind: 'tl_tam_gioi_detonate', weapon: 'saber', element: 'fire', fxId: 'combat/voy-stamp-climax-tinh-viem', kind: 'saber' },
      { id: 'vfx_v34_det_2', burstKind: 'vd_cv_bac_dau_dai_kiem_giang', weapon: 'sword', element: 'fire', fxId: 'combat/voy-stamp-climax-bac-dau', kind: 'sword' },
      { id: 'vfx_v34_det_3', burstKind: 'vd_bat_quai_yinyang_burst', weapon: 'fist', element: 'earth', fxId: 'combat/voy-stamp-climax-luong-nghi', kind: 'fist' },
      { id: 'vfx_v34_cmp_1', burstKind: 'gh_toai_mach_burst', weapon: 'dual_dagger', element: 'wood', fxId: 'combat/voy-stamp-climax-toai-mach', kind: 'hidden_weapon' },
    ] as const
    for (const tc of climaxCases) {
      const spec = resolveOverheadWeaponSpec(makeEvent({ id: tc.id, burstKind: tc.burstKind, element: tc.element }), tc.weapon)
      expect(spec?.tier).toBe('climax')
      expect(spec?.fxId).toBe(tc.fxId)
      expect(spec?.kind).toBe(tc.kind)
      expect(spec?.widthM).toBeCloseTo(2.95, 2)
      expect(spec?.baseHeightM).toBeCloseTo(2.02, 2)
    }

    // Excluded presets: Than Phap, hit sparks, 091 windup, and hostiles.
    for (const skipKind of [
      'gh_kim_nhan_glide',
      'gh_lang_ba_mirage',
      'tl_van_phat_swastika',
      'vd_luu_van_glide',
      'vd_luu_van_foot_tai_chi',
      'parry_clash',
      'skill_return_origin',
      'nm_nhat_thiem_detonate',
      'basic_tieu_ripple_hit',
      'colong_091_tan_phach_cast',
      'enemy_fallback_burst',
    ]) {
      expect(resolveOverheadWeaponSpec(makeEvent({ burstKind: skipKind }), 'sword')).toBeNull()
    }

    // Excluded auxiliary event IDs (repeat-hit pulses, on-hit bursts, per-stack sparks, non-climax det/cmp, windups, hostiles).
    for (const auxId of [
      'vfx_pulse_10',
      'vfx_onhit_11',
      'vfx_proj_hit_12',
      'vfx_secproj_13',
      'vfx_windup_14',
      'vfx_return_15',
      'vfx_vital_hit_16',
      'vfx_v34_stk_17',
      'vfx_v34_det_17',
      'vfx_v34_cmp_17',
      'vfx_esk_18',
      'vfx_bphase_19',
      'vfx_aura_20',
      'vfx_hgz_21',
      'preview_pulse_22',
    ]) {
      expect(resolveOverheadWeaponSpec(makeEvent({ id: auxId, burstKind: 'basic_kiem_crescent' }), 'sword')).toBeNull()
    }

    // Left-facing attack keeps flipX=false (calligraphy is never mirrored), and tracks hero head.
    ctrl.onSkillEvent(makeEvent({ id: 'left_k', burstKind: 'basic_kiem_crescent', rotationRad: Math.PI }), 'sword')
    ctrl.update(0.20, 4.5, 1.2, -3.0, 0)
    expect(ctrl.getActiveWeaponCount()).toBe(1)
    const swordSlot = ctrl.getFlipbookPool().getActiveSlots()[0]!
    expect(swordSlot.fxId).toBe('combat/voy-stamp-kiem')
    expect(swordSlot.flipX).toBe(false)
    expect(swordSlot.loop).toBe(false)
    expect(swordSlot.wx).toBeCloseTo(4.5, 2)
    expect(swordSlot.wy).toBeCloseTo(1.2 + 1.95, 2)
    expect(swordSlot.wz).toBeCloseTo(-3.0, 2)

    // Rapid consecutive cast replaces the previous stamp and resets elapsedSec to 0 on the 4x3 (12f) brush-reveal grid.
    ctrl.onSkillEvent(makeEvent({ id: 'fl1', burstKind: 'basic_tieu_ripple', element: 'water' }), 'hidden_flute')
    expect(ctrl.getActiveCount()).toBe(1)
    const activeSlot = ctrl.getFlipbookPool().getActiveSlots()[0]!
    expect(activeSlot.fxId).toBe('combat/voy-stamp-cam')
    expect(activeSlot.elapsedSec).toBe(0)
    expect(activeSlot.flipX).toBe(false)
    expect(activeSlot.mat.uniforms.uCols?.value).toBe(4)
    expect(activeSlot.mat.uniforms.uRows?.value).toBe(3)
    expect(activeSlot.mat.uniforms.uCol?.value).toBe(0)
    expect(activeSlot.mat.uniforms.uRow?.value).toBe(0)

    // Advances cleanly across all 3 rows of the 12-frame 16 FPS (0.75s) brush-backdrop + letter-by-letter animation.
    for (let i = 0; i < 3; i += 1) ctrl.update(0.1, 4.5, 1.2, -3.0, 0) // t=0.30s -> f4 (row 1, col 0)
    expect(ctrl.getActiveCount()).toBe(1)
    expect(activeSlot.mat.uniforms.uRow?.value).toBe(1)
    expect(activeSlot.mat.uniforms.uCol?.value).toBe(0)

    for (let i = 0; i < 3; i += 1) ctrl.update(0.1, 4.5, 1.2, -3.0, 0) // t=0.60s -> f9 (row 2, col 1), still active
    expect(ctrl.getActiveCount()).toBe(1)
    expect(activeSlot.mat.uniforms.uRow?.value).toBe(2)
    expect(activeSlot.mat.uniforms.uCol?.value).toBe(1)

    // Expires cleanly after 0.75s (ttlSec).
    for (let i = 0; i < 2; i += 1) ctrl.update(0.1, 4.5, 1.2, -3.0, 0) // t=0.80s
    expect(ctrl.getActiveCount()).toBe(0)

    // Preserves orbited camera yaw on immediate spawn (no 1-frame snap to yaw 0) and ignores mid-cast pulses.
    ctrl.update(0.016, 4.5, 1.2, -3.0, 0.85)
    ctrl.onSkillEvent(makeEvent({ id: 'vfx_skill_101', burstKind: 'basic_quyen_imprint_1' }), 'fist')
    const orbitedSlot = ctrl.getFlipbookPool().getActiveSlots()[0]!
    expect(orbitedSlot.mesh.rotation.y).toBeCloseTo(0.85, 4)
    ctrl.update(0.10, 4.5, 1.2, -3.0, 0.85)
    ctrl.update(0.10, 4.5, 1.2, -3.0, 0.85)
    expect(ctrl.onSkillEvent(makeEvent({ id: 'vfx_pulse_102', burstKind: 'basic_quyen_imprint_1' }), 'fist')).toBe(false)
    expect(orbitedSlot.elapsedSec).toBeCloseTo(0.20, 4)

    // Scales playback TTL smoothly with attackSpeed haste [1.0..2.0] while clamping slow debuffs at 1.0x.
    expect(resolveScaledOverheadTtlSec(0.75, 0.6)).toBe(0.75)
    expect(resolveScaledOverheadTtlSec(0.75, 1.0)).toBe(0.75)
    expect(resolveScaledOverheadTtlSec(0.75, 1.5)).toBe(0.5)
    expect(resolveScaledOverheadTtlSec(0.75, 2.0)).toBe(0.375)
    expect(resolveScaledOverheadTtlSec(0.75, 3.0)).toBe(0.375)

    ctrl.setAttackSpeed(2.0)
    ctrl.onSkillEvent(makeEvent({ id: 'vfx_skill_haste', burstKind: 'basic_quyen_imprint_1' }), 'fist')
    const hasteSlot = ctrl.getFlipbookPool().getActiveSlots()[0]!
    expect(hasteSlot.ttlSec).toBeCloseTo(0.375, 4)
    // At 2.0x haste (Quyen cadence 0.39s), all 12 frames complete before 0.38s (zero mid-word cutoff).
    for (let i = 0; i < 3; i += 1) ctrl.update(0.1, 4.5, 1.2, -3.0, 0) // t=0.30s -> f9 (row 2, col 1)
    expect(ctrl.getActiveCount()).toBe(1)
    expect(hasteSlot.mat.uniforms.uRow?.value).toBe(2)
    expect(hasteSlot.mat.uniforms.uCol?.value).toBe(1)
    ctrl.update(0.08, 4.5, 1.2, -3.0, 0) // t=0.38s >= 0.375s -> cleanly expired before 0.39s next cast
    expect(ctrl.getActiveCount()).toBe(0)

    ctrl.dispose()
    bank.dispose()
  })

  it('forwards attackSpeed haste cleanly through Ws3dVfxLayer without resetting on auxiliary pulses', () => {
    const vfx = new Ws3dVfxLayer(null)
    vfx.setPlayerEquippedWeaponType('fist')
    vfx.setPlayerAttackSpeed(2.0)
    vfx.enqueueEvents([
      makeEvent({ id: 'vfx_skill_q1', burstKind: 'basic_quyen_imprint_1' }),
      makeEvent({ id: 'vfx_pulse_q1', burstKind: 'basic_quyen_imprint_1', delayMs: 120 }),
    ])
    for (let i = 0; i < 3; i += 1) vfx.update(0.1, 1000, 900, 0) // t=0.30s (pulse fired at 0.12s must NOT reset)
    expect(vfx.getOverheadWeaponActiveCount()).toBe(1)
    vfx.update(0.08, 1000, 900, 0) // t=0.38s -> expired cleanly (proving pulse at 0.12s did not reset TTL)
    expect(vfx.getOverheadWeaponActiveCount()).toBe(0)
    vfx.dispose()
  })

  it('replaces rapid multi-weapon stamps without overlap inside Ws3dVfxLayer', () => {
    const vfx = new Ws3dVfxLayer(null)
    vfx.setPlayerEquippedWeaponType('saber')
    vfx.enqueueEvents([makeEvent({ id: 'ov_saber', burstKind: 'basic_dao_arc' })])
    vfx.setPlayerEquippedWeaponType('spear_staff')
    vfx.enqueueEvents([makeEvent({ id: 'ov_staff', burstKind: 'basic_con_sweep' })])
    vfx.setPlayerEquippedWeaponType('fist')
    vfx.enqueueEvents([makeEvent({ id: 'ov_fist', burstKind: 'colong_133_chinh_kich_l' })])
    vfx.setPlayerEquippedWeaponType('dual_dagger')
    vfx.enqueueEvents([makeEvent({ id: 'ov_ak5', burstKind: 'gh_man_thien_fan' })])
    vfx.update(0.05, 1000, 900, 0)
    expect(vfx.getOverheadWeaponActiveCount()).toBe(1)
    for (let i = 0; i < 6; i += 1) vfx.update(0.1, 1000, 900, 0) // t=0.65s -> still active
    expect(vfx.getOverheadWeaponActiveCount()).toBe(1)
    for (let i = 0; i < 2; i += 1) vfx.update(0.1, 1000, 900, 0) // t=0.85s -> expired
    expect(vfx.getOverheadWeaponActiveCount()).toBe(0)
    vfx.dispose()
  })

  it('routes [1] Auto clips to natural empty-hand calm stances while preserving [Space] Than Phap clips', () => {
    expect(isOverheadVoYAutoAttackClip('attack_nm_tu_bi_1')).toBe(true)
    expect(isOverheadVoYAutoAttackClip('attack_vd_dinh_giang_2')).toBe(true)
    expect(isOverheadVoYAutoAttackClip('amkhi_throw_quick')).toBe(true)
    expect(isOverheadVoYAutoAttackClip('flute_play_move_loop')).toBe(true)
    expect(isOverheadVoYAutoAttackClip('skill_vd_luu_van_dash')).toBe(false)

    expect(resolveCalmCombatClipForWeapon('sword', false)).toBe('combat_idle_kiem_chi')
    expect(resolveCalmCombatClipForWeapon('saber', false)).toBe('stance_fist_steady')
    expect(resolveCalmCombatClipForWeapon('spear_staff', false)).toBe('stance_fist_steady')
    expect(resolveCalmCombatClipForWeapon('hidden_flute', false)).toBe('stance_fist_palm')
    expect(resolveCalmCombatClipForWeapon('hidden_flute', true)).toBe('run_dual')

    const common = {
      poseKey: 'attack',
      fishingActive: false,
      fishingState: null,
      activeIslandActivity: null,
      stationShowcase: null,
      maiHoaPosts: [],
      anchorWx: 0,
      anchorGroundY: 0,
      anchorWz: 0,
      zoneId: 'town_lac_duong',
      groundHeightFn: () => 0,
    }

    const stationarySaber = resolveHeroStationChoreographyFrame({
      ...common,
      heroIsMoving: false,
      player: makePlayer({ equippedWeaponType: 'saber', activeAnimClip: 'attack_nm_tu_bi_1' }),
    })
    expect(stationarySaber.clipOverride).toBe('stance_fist_steady')
    expect(stationarySaber.hideHandWeapon).toBe(true)

    const kitingFlute = resolveHeroStationChoreographyFrame({
      ...common,
      heroIsMoving: true,
      player: makePlayer({ equippedWeaponType: 'hidden_flute', isMoving: true, pose: 'run', activeAnimClip: 'flute_play_move_loop' }),
    })
    expect(kitingFlute.clipOverride).toBe('run_dual')
    expect(kitingFlute.hideHandWeapon).toBe(true)

    const agileDash = resolveHeroStationChoreographyFrame({
      ...common,
      heroIsMoving: false,
      player: makePlayer({ equippedWeaponType: 'sword', pose: 'run', activeAnimClip: 'skill_vd_luu_van_dash' }),
    })
    expect(agileDash.clipOverride).toBe('skill_vd_luu_van_dash')
    expect(agileDash.hideHandWeapon).toBe(false)
  })

  it('syncs idle camera yaw across Ws3dVfxLayer flipbook controllers so first cast never snaps to yaw 0', () => {
    const vfx = new Ws3dVfxLayer(null)
    vfx.setPlayerEquippedWeaponType('sword')
    vfx.update(0.016, 1000, 900, 0.92)
    vfx.enqueueEvents([
      makeEvent({ id: 'idle_yaw_basic', burstKind: 'basic_kiem_crescent' }),
      makeEvent({ id: 'idle_yaw_gh', burstKind: 'gh_ngu_phong_slash' }),
      makeEvent({ id: 'idle_yaw_tl', burstKind: 'tl_staff_deflect_flash' }),
      makeEvent({ id: 'idle_yaw_vd', burstKind: 'vd_sword_than_mon_hit' }),
    ])
    expect(vfx.getOverheadWeaponActiveCount()).toBe(1)
    const basicSlot = vfx.getBasicAndAgileVfxController().getBasicSixController().getFlipbookPool().getActiveSlots()[0]!
    const ghSlot = vfx.getGiangHoVfxController().getFlipbookPool().getActiveSlots()[0]!
    const tlSlot = vfx.getThieuLamVfxController().getFlipbookPool().getActiveSlots()[0]!
    const vdSlot = vfx.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots()[0]!
    expect(basicSlot.mesh.rotation.y).toBeCloseTo(0.92, 4)
    expect(ghSlot.mesh.rotation.y).toBeCloseTo(0.92, 4)
    expect(tlSlot.mesh.rotation.y).toBeCloseTo(0.92, 4)
    expect(vdSlot.mesh.rotation.y).toBeCloseTo(0.92, 4)
    vfx.dispose()
  })
})
