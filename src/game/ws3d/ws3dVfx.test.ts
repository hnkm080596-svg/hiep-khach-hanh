// Unit tests for native 3D VFX asset bank, terrain-conforming ground decals, SubUV math, zero-GC pools, and hitstop isolation.
// @vitest-environment jsdom

import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SkillVfxEvent, WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { CHAN_VO_THAT_TIET_SKILLS } from '@/core/sect/modules/vo_dang/chanVoThatTietSkills'
import { paintEnemyHud, resolveCombatCalloutStyle } from './ws3dActorCanvas'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { resolveHeroEquipmentVisuals } from './ws3dActorUi'
import { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dAfterimageActorHandle } from './ws3dCelActorRenderer'
import { Ws3dFloatingSwordHalo } from './ws3dFloatingSwordHalo'
import { createGoldenCrescentBladeGeometry } from './ws3dGoldenCrescentMesh'
import { Ws3dHostInputController } from './ws3dHostInput'
import { DEFAULT_WS3D_COORD_MAPPER } from './ws3dProtoSchema'
import { computeSubUvOffset, Ws3dVfxAssetBank, WS3D_VFX_MESH_KINDS } from './ws3dVfxAssetBank'
import { conformDecalGeometryToHeightfield, resolveGroundZoneTextureSlot, Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dVfxPools } from './ws3dVfxPools'
import {
  NHIEN_MOC_NHAT_THIEM_DETONATE_DELAY_SEC,
  NHIEN_MOC_NHAT_THIEM_VANISH_SEC,
  SABER_PRESET_LAYERS,
} from './ws3dVfxShaolinSaberRecipes'
import { VIDA_STAFF_PRESET_LAYERS } from './ws3dVfxShaolinStaffRecipes'
import { BIG_DIPPER_STAR_OFFSETS_XZ } from './ws3dVfxVoDangChanVo'
import { VO_DANG_QUYEN_PRESET_LAYERS } from './ws3dVfxVoDangQuyen'
import { VO_DANG_PRESET_LAYERS } from './ws3dVfxVoDangRecipes'

describe('game/ws3d: 3D VFX asset bank, SubUV math, heightfield decals, zero-GC pools, and hitstop isolation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('computes exact row-major top-to-bottom SubUV repeat and UV offset rectangles', () => {
    expect(computeSubUvOffset(0, 4, 4)).toEqual({ repeatX: 0.25, repeatY: 0.25, offsetX: 0, offsetY: 0.75 })
    expect(computeSubUvOffset(5, 4, 4)).toEqual({ repeatX: 0.25, repeatY: 0.25, offsetX: 0.25, offsetY: 0.5 })
    expect(computeSubUvOffset(15, 4, 4)).toEqual({ repeatX: 0.25, repeatY: 0.25, offsetX: 0.75, offsetY: 0 })
    expect(computeSubUvOffset(16, 4, 4)).toEqual({ repeatX: 0.25, repeatY: 0.25, offsetX: 0, offsetY: 0.75 })
    expect(computeSubUvOffset(3, 1, 1)).toEqual({ repeatX: 1, repeatY: 1, offsetX: 0, offsetY: 0 })
  })

  it('provides synchronous procedural fallback meshes and textures in headless mode and disposes cleanly', () => {
    const cache = new Ws3dAssetCache({ fetchFn: async () => new Response(null, { status: 404 }) })
    const bank = new Ws3dVfxAssetBank(cache)
    for (const kind of WS3D_VFX_MESH_KINDS) {
      expect(bank.getMeshGeometry(kind).getAttribute('position').count).toBeGreaterThan(0)
    }
    const coldTex = bank.getTexture('tex_kim_swastika').texture as THREE.DataTexture
    expect(coldTex).toBeInstanceOf(THREE.DataTexture)
    // TL-VFX-BUG-04: Cold undecoded texture resolves to 1x1 transparent rgba(0,0,0,0) so cold casts never flash a solid square.
    expect([...(coldTex.image.data as Uint8Array)]).toEqual([0, 0, 0, 0])
    expect(bank.getStats().meshPackLoaded).toBe(false)
    bank.dispose()
    cache.disposeAll()
  })

  it('conforms 10x10 ground decals to stairs and smoothly fades cliff overhang alpha past 1.2m delta', () => {
    const geo = new THREE.PlaneGeometry(2, 2, 10, 10)
    geo.rotateX(-Math.PI / 2)
    const cliffAttr = new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count).fill(1), 1)
    geo.setAttribute('aCliffAlpha', cliffAttr)

    const sampleHeight = (wx: number): number => (wx > 1.2 ? 3.0 : Math.max(0, wx * 0.5))
    const baseY = conformDecalGeometryToHeightfield(geo, cliffAttr, 0, 0, 2.0, 0, sampleHeight)
    expect(baseY).toBeCloseTo(0, 4)

    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    let sawStairConform = false
    let sawCliffFadeZero = false
    for (let i = 0; i < pos.count; i += 1) {
      const vx = pos.getX(i)
      const vy = pos.getY(i)
      const alpha = cliffAttr.getX(i)
      if (vx > 0.5 && vx <= 1.2) {
        expect(vy).toBeGreaterThan(0.25)
        expect(alpha).toBeCloseTo(1, 3)
        sawStairConform = true
      }
      if (vx > 1.3) {
        expect(alpha).toBeLessThan(0.05)
        expect(vy).toBeLessThanOrEqual(1.5)
        sawCliffFadeZero = true
      }
    }
    expect(sawStairConform).toBe(true)
    expect(sawCliffFadeZero).toBe(true)
    geo.dispose()
  })

  it('manages pooled burst decals and persistent activeGroundZones with clean recycling', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const decals = new Ws3dVfxDecalManager(bank)
    const flatHeight = (): number => 0.4

    expect(resolveGroundZoneTextureSlot('bagua_array', 'earth').textureSlot).toBe('tex_tho_bagua_array')
    expect(resolveGroundZoneTextureSlot('poison_miasma', 'wood').blendMode).toBe('alpha')
    expect(resolveGroundZoneTextureSlot('peach_array', 'water').textureSlot).toBe('tex_thuy_frost_array')

    decals.spawnBurstDecal({
      wx: 4, wz: 6, radiusM: 2.2, textureSlot: 'tex_tho_ground_crater',
      colorHex: 0xc77c2c, hdrIntensity: 1.2, blendMode: 'alpha', ttlSec: 0.4, groundHeightFn: flatHeight,
    })
    expect(decals.getActiveBurstCount()).toBe(1)

    decals.syncGroundZones(
      [{
        zoneId: 'gz_1', ownerId: 'player', skillId: 'bat_quai_ngu_khi', zoneVisualId: 'bagua_array',
        element: 'earth', x: 920, y: 570, radiusPx: 130, remainingSec: 4, durationSec: 5,
      }],
      DEFAULT_WS3D_COORD_MAPPER,
      flatHeight,
      0.05,
    )
    expect(decals.getActiveZoneCount()).toBe(1)

    decals.updateBursts(0.5)
    expect(decals.getActiveBurstCount()).toBe(0)
    decals.syncGroundZones([], DEFAULT_WS3D_COORD_MAPPER, flatHeight, 0.05)
    expect(decals.getActiveZoneCount()).toBe(0)

    decals.dispose()
    bank.dispose()
  })

  it('runs fixed zero-GC pools (48 meshes, 32 projectiles, 6 lights with 1.75x night boost, 24 text sprites)', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const pools = new Ws3dVfxPools(bank)
    expect(pools.getPoolCapacities()).toEqual({ mesh: 48, projectile: 32, light: 6, text: 24 })

    const createElSpy = vi.spyOn(document, 'createElement')
    for (let i = 0; i < 12; i += 1) {
      pools.spawnFloatingText(1 + i * 0.1, 2.5, 3, `${120 + i}!`, '#ffd666', 32)
    }
    expect(createElSpy).not.toHaveBeenCalled()

    pools.spawnMeshFx({
      meshKind: 'slash_arc_wide', textureSlot: 'tex_slash_sword_light',
      colorHex: 0xffd266, hdrIntensity: 2.4, wx: 2, wy: 1.1, wz: 3, rotationRad: 0.4, scaleM: 1.8, ttlSec: 0.3,
    })
    expect(pools.getActiveMeshCount()).toBe(1)

    pools.syncProjectiles(
      [{
        projectileId: 'proj_1', ownerId: 'player', skillId: 'kiem_anh_xuyen_van',
        element: 'metal', x: 920, y: 570, vx: 600, vy: 0, rotationRad: 0, radiusPx: 22,
      }],
      DEFAULT_WS3D_COORD_MAPPER,
      () => 0,
      0.1,
    )
    expect(pools.getActiveProjectileCount()).toBe(1)

    pools.spawnImpactLight(2, 0, 3, 0xff6633, 5, 2.4, 0)
    const dayIntensity = (pools.root.children.find((c) => c instanceof THREE.PointLight && c.visible) as THREE.PointLight).intensity
    pools.spawnImpactLight(4, 0, 5, 0xff6633, 5, 2.4, 1)
    const nightLights = pools.root.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight && c.visible)
    expect(nightLights).toHaveLength(2)
    expect(nightLights[1]!.intensity).toBeCloseTo(dayIntensity * 1.75, 2)
    expect(pools.getActiveLightCount()).toBe(2)

    pools.update(0.4, 0)
    expect(pools.getActiveMeshCount()).toBe(0)
    expect(pools.getActiveLightCount()).toBe(0)
    pools.syncProjectiles([], DEFAULT_WS3D_COORD_MAPPER, () => 0, 0.5)
    expect(pools.getActiveProjectileCount()).toBe(0)

    pools.dispose()
    bank.dispose()
  })

  it('consumes SkillVfxEvent.vfx3d, reports live getVfxStats, and isolates hitstop strictly to presentation', () => {
    const vfx = new Ws3dVfxLayer(null)
    const ultEvt: SkillVfxEvent = {
      id: 'vfx_ult_hitstop', kind: 'skill_burst', burstKind: 'ultimate_slam', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0.25, radiusPx: 140, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'fire', delayMs: 0, ttlMs: 420,
      vfx3d: {
        presetId: 'hoa_khang_long', meshKind: 'vortex_pillar', textureSlot: 'tex_hoa_flame_trail',
        elementPalette: 'fire', hdrIntensity: 2.6, lightRadiusM: 6, lightColorHex: '#ff6e3a',
        hitstopMs: 40, cameraShakePx: 6, groundConform: true, subUvRows: 8, subUvCols: 8,
      },
    }
    vfx.enqueueEvents([ultEvt])
    vfx.update(0.016, 1932, 1107, 0, {
      activeProjectiles: [{
        projectileId: 'p_dragon', ownerId: 'player', skillId: 'khang_long_huu_hoi',
        x: 1960, y: 1107, vx: 650, vy: 0, rotationRad: 0, radiusPx: 28, element: 'fire',
      }],
      activeGroundZones: [{
        zoneId: 'z_fire', ownerId: 'player', skillId: 'phun_tuu_thanh_hoa', zoneVisualId: 'scorch_crater',
        x: 1932, y: 1107, radiusPx: 136, remainingSec: 4, durationSec: 4.5, element: 'fire',
      }],
      nightFactor: 0.85,
    })

    const stats = vfx.getVfxStats()
    expect(stats.activeMeshFxCount).toBeGreaterThanOrEqual(2)
    expect(stats.activeProjectileCount).toBe(1)
    expect(stats.activeGroundZoneCount).toBe(1)
    expect(stats.activeLightCount).toBe(1)

    const impulse = vfx.consumePresentationImpulses()
    expect(impulse).toEqual({ hitstopMs: 40, cameraShakePx: 6 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // Verify impulse clamping and non-blocking event decay on subsequent frames.
    vfx.enqueueEvents([{
      ...ultEvt,
      id: 'vfx_ult_clamped',
      vfx3d: { ...ultEvt.vfx3d!, hitstopMs: 250, cameraShakePx: 40 },
    }])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0 })
    const clamped = vfx.consumePresentationImpulses()
    expect(clamped.hitstopMs).toBe(60)
    expect(clamped.cameraShakePx).toBe(10)
    vfx.update(0.6, 1932, 1107, 0, { activeProjectiles: [], activeGroundZones: [], nightFactor: 0 })
    expect(vfx.getVfxStats().activeProjectileCount).toBe(0)
    expect(vfx.getVfxStats().activeGroundZoneCount).toBe(0)
    vfx.dispose()
  })

  it('renders parry_clash (shield_dome + spark cross + 40ms hitstop), combat callouts, and [Q] parry hotkey', () => {
    const vfx = new Ws3dVfxLayer(null)
    vfx.enqueueEvents([
      {
        id: 'vfx_parry_clash', kind: 'parry_clash', burstKind: 'parry_clash', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 96, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'metal', delayMs: 0, ttlMs: 360,
      },
      {
        id: 'vfx_callout_glancing', kind: 'floating_text', burstKind: 'glancing', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical',
        labelText: 'combat.callout.glancing', delayMs: 0, ttlMs: 550,
      },
      {
        id: 'vfx_callout_backstab', kind: 'floating_text', burstKind: 'backstab', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'metal',
        labelText: 'Đánh Lưng', delayMs: 0, ttlMs: 550,
      },
      {
        id: 'vfx_callout_posture', kind: 'floating_text', burstKind: 'posture_broken', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'fire',
        labelText: 'Vỡ Thế!', delayMs: 0, ttlMs: 650,
      },
      {
        id: 'vfx_callout_iframe', kind: 'floating_text', burstKind: 'iframe', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'water',
        labelText: 'Lách Đòn', delayMs: 0, ttlMs: 550,
      },
    ])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0.5 })
    const stats = vfx.getVfxStats()
    expect(stats.activeMeshFxCount).toBe(2)
    expect(stats.activeLightCount).toBe(1)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 40, cameraShakePx: 4 })
    vfx.dispose()

    const dispatched: unknown[] = []
    const domElement = document.createElement('div')
    const input = new Ws3dHostInputController({
      domElement,
      getCamera: () => new THREE.PerspectiveCamera(),
      getInteractiveMeshes: () => [],
      isInputEnabled: () => true,
      getSelectedTargetId: () => null,
      onCommand: (cmd) => dispatched.push(cmd),
    })
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }))
    expect(dispatched).toContainEqual({ kind: 'parry' })
    input.dispose()
  })

  it('renders wrong_weapon callout and clean 1:1 Co Long impact billboards (zero invented rings/arcs) for Da Cau Quyen', () => {
    const style = resolveCombatCalloutStyle('wrong_weapon', 'combat.callout.wrongWeapon')
    expect(style?.label).toBe('Binh khí không phù hợp!')
    expect(style?.color).toBe('#ff7a5c')

    const vfx = new Ws3dVfxLayer(null)
    const internal = vfx as unknown as {
      pools: { getActiveMeshCount(): number }
      decals: { getActiveBurstCount(): number }
    }
    const getDaCauVisibleChildren = () => {
      const group = vfx.root.getObjectByName('WS3D_DaCauQuyenVfx')
      return group ? group.children.filter((ch) => ch.visible) : []
    }
    const getDaCauActiveSlots = (): string[] =>
      getDaCauVisibleChildren().map((ch) => (ch.userData as { textureSlot?: string }).textureSlot ?? 'hand_orb')
    const getSlotUvRepeat = (slotName: string) => {
      const mesh = getDaCauVisibleChildren().find((ch) => (ch.userData as { textureSlot?: string }).textureSlot === slotName) as
        | { material?: { uniforms?: { uUvRepeat?: { value: { x: number; y: number } } } } }
        | undefined
      return mesh?.material?.uniforms?.uUvRepeat?.value
    }
    vfx.setHeroHandPositionResolver((l, r) => {
      l.set(18.1, 1.1, 11.0)
      r.set(18.5, 1.1, 11.2)
      return true
    })
    vfx.enqueueEvents([
      {
        id: 'vfx_wrong_weapon', kind: 'floating_text', burstKind: 'wrong_weapon', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical',
        labelText: 'combat.callout.wrongWeapon', delayMs: 0, ttlMs: 650,
      },
      {
        id: 'vfx_dcq_1', kind: 'skill_burst', burstKind: 'punch_jab', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 96, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: -18, element: 'physical', delayMs: 0, ttlMs: 420,
        vfx3d: {
          presetId: 'colong_133_chinh_kich_l', meshKind: 'thrust_cone', textureSlot: 'tex_dc_line_ray_w',
          elementPalette: 'physical', hdrIntensity: 1.45, lightRadiusM: 2.0, lightColorHex: '#ffd8a8',
          hitstopMs: 0, cameraShakePx: 0, groundConform: false,
        },
      },
    ])
    // Zero windup meshes before t = 0.350s foot smoke & contact, and zero shared pool slash/ring meshes.
    vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_chinh_kich_l' })
    expect(getDaCauActiveSlots()).toEqual([])
    expect(internal.pools.getActiveMeshCount()).toBe(0)
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(0)

    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_chinh_kich_l' })
    }
    expect(internal.pools.getActiveMeshCount()).toBe(0)
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    const slots133 = getDaCauActiveSlots()
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(slots133.length)
    expect(slots133).toContain('tex_fx_fog_dust_8x8')
    expect(slots133).toContain('tex_dc_flak_w')
    expect(slots133).toContain('tex_dc_line_ray_w')
    expect(slots133).toContain('tex_util_radial_glow')
    expect(slots133).toContain('tex_hit_flashes_7x4')
    expect(slots133).toContain('tex_vd_hit_shock_burst')
    expect(getSlotUvRepeat('tex_hit_flashes_7x4')?.x).toBeCloseTo(1 / 7, 5)
    expect(getSlotUvRepeat('tex_hit_flashes_7x4')?.y).toBeCloseTo(0.25, 5)

    // Let all 133 billboards expire (0.1s cap per update) and clear impulses before testing 134 Cau Quyen.
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'idle' })
    }
    vfx.consumePresentationImpulses()

    vfx.enqueueEvents([{
      id: 'vfx_dcq_2', kind: 'skill_burst', burstKind: 'punch_hook', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0.2, radiusPx: 98, worldScale: 1.05,
      anchorPlane: 'body_25d', verticalOffsetPx: -18, element: 'physical', delayMs: 0, ttlMs: 420,
      vfx3d: {
        presetId: 'colong_134_cau_quyen_r', meshKind: 'slash_arc_wide', textureSlot: 'tex_dc_pale_hook_arc',
        elementPalette: 'physical', hdrIntensity: 1.45, lightRadiusM: 2.2, lightColorHex: '#fff0d8',
        hitstopMs: 0, cameraShakePx: 1.2, groundConform: false,
      },
    }])
    // At t = 0.30s on Cau Quyen: foot smoke (0.25s) and subtle pale wind hook (0.285s) are active; hit starburst waits for 0.375s.
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_cau_quyen_r' })
    }
    const slots134Pre = getDaCauActiveSlots()
    expect(slots134Pre).toContain('tex_fx_fog_dust_8x8')
    expect(slots134Pre).not.toContain('tex_hit_flashes_7x4')
    expect(internal.pools.getActiveMeshCount()).toBeGreaterThanOrEqual(1)
    expect(internal.decals.getActiveBurstCount()).toBe(0)

    for (let i = 0; i < 2; i += 1) {
      vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_cau_quyen_r' })
    }
    const slots134 = getDaCauActiveSlots()
    expect(slots134).toContain('tex_dc_line_ray_w')
    expect(slots134).toContain('tex_util_radial_glow')
    expect(slots134).toContain('tex_hit_flashes_7x4')
    expect(slots134).toContain('tex_vd_hit_shock_burst')
    expect(slots134).toContain('tex_fx_fog_dust_8x8')
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(slots134.length + internal.pools.getActiveMeshCount())
    expect(vfx.consumePresentationImpulses().cameraShakePx).toBeGreaterThanOrEqual(1.4)

    // Let 134 expire, then verify 091 orb + absorb during windup and Hit 1 / Hit 2 SubUV bursts (zero floor decals).
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'idle' })
    }
    vfx.enqueueEvents([{
      id: 'vfx_dcq_tp_cast', kind: 'skill_burst', burstKind: 'punch_tan_phach', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0, radiusPx: 112, worldScale: 1.35,
      anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 450,
      vfx3d: {
        presetId: 'colong_091_tan_phach_cast', meshKind: 'shockwave_ring', textureSlot: 'tex_dc_thunderball_w',
        elementPalette: 'metal', hdrIntensity: 1.75, lightRadiusM: 3.6, lightColorHex: '#9fd8ff',
        hitstopMs: 20, cameraShakePx: 2.2, groundConform: false,
      },
    }])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_tan_phach_3' })
    const slots091Windup = getDaCauActiveSlots()
    expect(slots091Windup).toContain('tex_dc_electric_absorb')
    expect(slots091Windup).toContain('tex_kim_thunder_arc')
    expect(slots091Windup).toContain('hand_orb')
    expect(getSlotUvRepeat('hand_orb')?.x).toBeCloseTo(0.25, 5)
    expect(internal.pools.getActiveMeshCount()).toBe(0)
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(slots091Windup.length)

    for (let i = 0; i < 7; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_tan_phach_3' })
    }
    const slots091Hit1 = getDaCauActiveSlots()
    expect(slots091Hit1).toContain('tex_dc_shield_ring_w')
    expect(slots091Hit1).toContain('tex_dc_thunderball_w')
    expect(slots091Hit1).toContain('tex_kim_thunder_arc')
    expect(slots091Hit1).toContain('tex_hit_flashes_7x4')
    expect(slots091Hit1).toContain('tex_dc_flak_w')
    expect(getSlotUvRepeat('tex_dc_shield_ring_w')?.x).toBeCloseTo(0.125, 5)
    expect(getSlotUvRepeat('tex_dc_thunderball_w')?.x).toBeCloseTo(0.25, 5)
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(slots091Hit1.length + internal.pools.getActiveMeshCount())

    vfx.enqueueEvents([{
      id: 'vfx_dcq_tp_hit2', kind: 'skill_burst', burstKind: 'melee_burst', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0, radiusPx: 112, worldScale: 1.35,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 420,
      vfx3d: {
        presetId: 'colong_091_tan_phach_hit2', meshKind: 'shockwave_ring', textureSlot: 'tex_dc_shield_ring_w',
        elementPalette: 'metal', hdrIntensity: 1.85, lightRadiusM: 4.5, lightColorHex: '#7ad8ff',
        hitstopMs: 32, cameraShakePx: 4.0, groundConform: true,
      },
    }])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_tan_phach_3' })
    expect(internal.decals.getActiveBurstCount()).toBe(0)
    const slots091Hit2 = getDaCauActiveSlots()
    expect(slots091Hit2).toContain('tex_vd_hit_flashes_3x3')
    expect(slots091Hit2).toContain('tex_hit_flashes_7x4')
    expect(slots091Hit2).toContain('tex_vd_hit_shock_burst')
    expect(slots091Hit2).toContain('tex_dc_shield_ring_w')
    expect(slots091Hit2).toContain('tex_dc_thunderball_w')
    expect(slots091Hit2).toContain('tex_dc_line_ray_w')
    expect(slots091Hit2).toContain('tex_dc_flak_w')
    expect(slots091Hit2).toContain('tex_fx_fog_dust_8x8')
    expect(getSlotUvRepeat('tex_vd_hit_flashes_3x3')?.x).toBeCloseTo(1 / 3, 5)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(slots091Hit2.length + internal.pools.getActiveMeshCount())
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 32, cameraShakePx: 4.0 })

    // Verify 2.08m duel spacing spawns chest-front billboards at full 1:1 0.367s contact under attack_dc_chinh_kich_r.
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.1, 1872, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'idle' })
    }
    vfx.enqueueEvents([{
      id: 'vfx_dcq_133_chest', kind: 'skill_burst', burstKind: 'punch_jab', vfxPackId: null,
      fromX: 1872, fromY: 1107, x: 1932, y: 1107, rotationRad: 0, radiusPx: 54, worldScale: 1.0,
      anchorPlane: 'body_25d', verticalOffsetPx: -18, element: 'physical', delayMs: 0, ttlMs: 1208,
      vfx3d: {
        presetId: 'colong_133_chinh_kich_r', meshKind: 'thrust_cone', textureSlot: 'tex_dc_line_ray_w',
        elementPalette: 'physical', hdrIntensity: 1.45, lightRadiusM: 2.0, lightColorHex: '#ffd8a8',
        hitstopMs: 0, cameraShakePx: 0, groundConform: false,
      },
    }])
    for (let i = 0; i < 8; i += 1) {
      vfx.update(0.05, 1872, 1107, 0, { nightFactor: 0, playerActiveAnimClip: 'attack_dc_chinh_kich_r' })
    }
    const slots133Chest = getDaCauActiveSlots()
    expect(slots133Chest).toContain('tex_dc_flak_w')
    expect(slots133Chest).toContain('tex_dc_line_ray_w')
    expect(slots133Chest).toContain('tex_hit_flashes_7x4')
    vfx.dispose()
  })

  it('renders Parry B+C parry_riposte_finisher (60ms hitstop, 6px shake, ink+spark+decal) and Tuyet Do / Xu Quyet callouts', () => {
    expect(resolveCombatCalloutStyle('perfect_parry', 'combat.callout.perfectParry')).toMatchObject({
      label: 'Tuyệt Đở!', color: '#fff099',
    })
    expect(resolveCombatCalloutStyle('perfect_riposte', 'Tuyệt Đở · Xử Quyết!')).toMatchObject({
      color: '#ff3b4f',
    })
    expect(resolveCombatCalloutStyle('floating', 'Tuyệt Đở · Xử Quyết!')).toMatchObject({
      color: '#ff3b4f',
    })
    expect(resolveCombatCalloutStyle('slot_locked', 'combat.callout.slotLocked')).toMatchObject({
      label: 'Nhập phái để lĩnh ngộ!', color: '#c9b896',
    })

    const vfx = new Ws3dVfxLayer(null)
    vfx.enqueueEvents([
      {
        id: 'vfx_riposte_finisher', kind: 'parry_clash', burstKind: 'parry_riposte_finisher', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0.3, radiusPx: 112, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'metal', delayMs: 0, ttlMs: 460,
      },
      {
        id: 'vfx_callout_riposte', kind: 'floating_text', burstKind: 'perfect_riposte', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'fire',
        labelText: 'Tuyệt Đở · Xử Quyết!', delayMs: 0, ttlMs: 750,
      },
    ])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0.9 })
    const stats = vfx.getVfxStats()
    // 2 finisher meshes (spark cross shockwave + crimson ink slash) + 1 ground quake decal = 3.
    expect(stats.activeMeshFxCount).toBe(3)
    expect(stats.activeLightCount).toBe(1)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 60, cameraShakePx: 6 })
    vfx.dispose()
  })

  it('paints a 4px WWM Break Gauge bar in #f2e5b8 below enemy HP bar and pulses amber-crimson when broken', () => {
    const fills: Array<{ style: string; w: number; h: number }> = []
    let curFill = ''
    const fakeCtx = {
      clearRect: () => undefined,
      strokeText: () => undefined,
      fillText: () => undefined,
      strokeRect: () => undefined,
      fillRect: (_x: number, _y: number, w: number, h: number) => fills.push({ style: curFill, w, h }),
      set fillStyle(v: string) { curFill = v },
      get fillStyle() { return curFill },
      font: '', textAlign: '', textBaseline: '', lineWidth: 1, strokeStyle: '',
    }
    const fakeCanvas = { width: 256, height: 72, getContext: () => fakeCtx } as unknown as HTMLCanvasElement
    const fakeTex = new THREE.Texture()
    const baseEnemy = {
      id: 'e_1', kind: 'enemy' as const, templateId: 'son_tac', spritePackId: 'mob_son_tac_bc003',
      displayName: 'Son Tac', x: 500, y: 500, facing: 'south' as const, pose: 'idle' as const,
      hp: 80, maxHp: 100, mp: 0, maxMp: 0, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 120, isMoving: false, isResting: false, isSelectedTarget: true,
      tier: 'normal' as const, element: 'metal' as const, hitFlashRemainingMs: 0, activeSeals: [],
      breakGauge: 45, maxBreakGauge: 100, isBroken: false,
    }

    paintEnemyHud(fakeCanvas, fakeTex, baseEnemy, 0)
    expect(fills).toContainEqual({ style: '#f2e5b8', w: Math.round(124 * 0.45), h: 4 })

    fills.length = 0
    paintEnemyHud(fakeCanvas, fakeTex, { ...baseEnemy, breakGauge: 0, isBroken: true }, 0)
    expect(fills).toContainEqual({ style: '#ff4a4a', w: 124, h: 4 })

    fills.length = 0
    paintEnemyHud(fakeCanvas, fakeTex, { ...baseEnemy, breakGauge: 0, isBroken: true }, Math.PI / 14 + 0.05)
    expect(fills).toContainEqual({ style: '#ffae38', w: 124, h: 4 })
    fakeTex.dispose()
  })

  it('choreographs all 4 Shaolin v2 3D VFX presets (compact Thiet Bo Sam, 0.90s delayed Van Phat, colossal Nhu Lai Tu -> Plunge -> Slam)', () => {
    const vfx = new Ws3dVfxLayer(null)
    let handCalls = 0
    vfx.setHeroHandPositionResolver((l, r) => { handCalls += 1; l.set(1, 1.1, 2); r.set(1.5, 1.1, 2); return true })
    const mkEvt = (id: string, presetId: string, radiusPx = 92): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: 'melee_slash', vfxPackId: null,
      x: 1960, y: 1107, fromX: 1932, fromY: 1107, rotationRad: 0, radiusPx, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'metal', delayMs: 0, ttlMs: 420,
      vfx3d: {
        presetId, meshKind: 'shockwave_ring', textureSlot: 'tex_kim_swastika',
        elementPalette: 'metal', hdrIntensity: 1.35, lightRadiusM: 4, lightColorHex: '#ffd568',
        hitstopMs: 0, cameraShakePx: 0, groundConform: true,
      },
    })
    type BurstSlot = { active: boolean; textureSlot: string; radiusM: number; hdrIntensity: number }
    const burstPool = (): BurstSlot[] => (vfx as unknown as { decals: { burstPool: BurstSlot[] } }).decals.burstPool

    // Slot [1] 3-hit continuous golden combo (jab -> hook -> shoulder triple rings).
    vfx.enqueueEvents([mkEvt('tl_1', 'tl_auto_gold_jab'), mkEvt('tl_2', 'tl_auto_gold_hook'), mkEvt('tl_3', 'tl_auto_gold_shoulder')])
    vfx.update(0.02, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.getVfxStats().activeMeshFxCount).toBeGreaterThanOrEqual(8)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 25, cameraShakePx: 3 })

    // Slot [2] Thiet Bo Sam: compact personal foot Dharma seal (radiusM <= 1.65) + hand orbs + 0.75s shockwave.
    vfx.enqueueEvents([mkEvt('tl_tbs', 'tl_thiet_bo_sam', 115)])
    vfx.update(0.02, 1932, 1107, 0, { nightFactor: 0.4 })
    expect(handCalls).toBeGreaterThan(0)
    const footSeal = burstPool().find((s) => s.active && s.textureSlot === 'tex_kim_decal_seal')
    expect(footSeal?.radiusM).toBeCloseTo(1.45, 2)
    for (let i = 0; i < 8; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.4 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 25, cameraShakePx: 3 })

    // Slot [3] Van Phat Kim Son (#641): ZERO Swastika or impulse while airborne (t=0..0.85s), stamps at f22 (0.90s).
    vfx.enqueueEvents([mkEvt('tl_vp', 'tl_van_phat_swastika', 88)])
    for (let i = 0; i < 8; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.4 })
    expect(burstPool().some((s) => s.active && s.textureSlot === 'tex_kim_swastika')).toBe(false)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
    vfx.update(0.12, 1932, 1107, 0, { nightFactor: 0.4 })
    const vpSwastika = burstPool().find((s) => s.active && s.textureSlot === 'tex_kim_swastika')
    expect(vpSwastika?.radiusM).toBeCloseTo(2.2, 2)
    expect(vpSwastika!.hdrIntensity).toBeLessThanOrEqual(1.3)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 30, cameraShakePx: 3.5 })

    // Slot [4] Nhu Lai Sky Buddha Palm (#639/#641/#644/#649): FULL Swastika radius (uncapped) + giant palm scaled to dominate it.
    const shaolin = (vfx as unknown as { shaolinVfx: { palmMesh: THREE.Mesh; skyGatherRings: Array<{ mesh: THREE.Mesh }> } }).shaolinVfx
    const fullRadiusPx = 220
    const expectedR = fullRadiusPx / DEFAULT_WS3D_COORD_MAPPER.pxPerMeterX
    vfx.enqueueEvents([mkEvt('tl_nl', 'tl_nhu_lai_sky_palm', fullRadiusPx)])
    for (let i = 0; i < 8; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.8 })
    // Full original Swastika radius preserved (zero artificial 2.4m cap).
    const nlSwastika = burstPool().find((s) => s.active && s.textureSlot === 'tex_kim_swastika' && s.radiusM > 3.5)
    expect(nlSwastika?.radiusM).toBeCloseTo(expectedR, 2)
    // Phase 1 "Tu" at t=0.80s (Hero clasping hands 086a): stationary @ y=5.6m, condensing r*0.28->r*0.56 neatly inside inner circle, early touchdown ignored.
    vfx.enqueueEvents([mkEvt('tl_nl_early', 'tl_nhu_lai_touchdown', fullRadiusPx)])
    vfx.update(0.01, 1932, 1107, 0, { nightFactor: 0.8 })
    expect(shaolin.palmMesh.visible).toBe(true)
    expect(shaolin.palmMesh.position.y).toBeCloseTo(5.6, 2)
    expect(shaolin.palmMesh.scale.x).toBeGreaterThan(expectedR * 0.4)
    expect(shaolin.palmMesh.scale.x).toBeLessThan(expectedR * 0.57)
    expect(shaolin.skyGatherRings.every((r) => r.mesh.visible)).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // Phase 1b "Hold Overhead" at t=1.21s (100% formed at 1.15s, awaiting 086c thrust at 1.28s): still stationary @ y=5.6m, r*0.56 scale.
    for (let i = 0; i < 4; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.8 })
    expect(shaolin.palmMesh.position.y).toBeCloseTo(5.6, 2)
    expect(shaolin.palmMesh.scale.x).toBeCloseTo(expectedR * 0.56, 2)
    expect(shaolin.skyGatherRings.every((r) => !r.mesh.visible)).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // Phase 2 "Roi Xuong" at t=1.61s (Hero thrusts forward 086c): plummeting mid-air with r*0.56->r*0.64 scale.
    for (let i = 0; i < 4; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.8 })
    expect(shaolin.palmMesh.position.y).toBeGreaterThan(0.3)
    expect(shaolin.palmMesh.position.y).toBeLessThan(5.4)
    expect(shaolin.palmMesh.scale.x).toBeGreaterThan(expectedR * 0.56)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // Phase 3 "Chan Dong" at t=1.91s (past 1.88s): palm sits neatly inside inner circle (~r*0.64 < 0.78*r inner diam), 60ms/8px impulse, 12 shards, HDR <= 1.30.
    for (let i = 0; i < 3; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.8,
        activeGroundZones: [{
          zoneId: 'gz_nhu_lai', ownerId: 'player', skillId: 'su_tu_hong', zoneVisualId: 'nhu_lai_swastika',
          element: 'metal', x: 1960, y: 1107, radiusPx: fullRadiusPx, remainingSec: 4.5, durationSec: 5,
        }],
      })
    }
    expect(shaolin.palmMesh.scale.x).toBeGreaterThanOrEqual(expectedR * 0.63)
    expect(shaolin.palmMesh.scale.x).toBeLessThanOrEqual(expectedR * 0.68)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 60, cameraShakePx: 8 })
    expect(vfx.getVfxStats().activeMeshFxCount).toBeGreaterThanOrEqual(13)
    const activeTouchdownMeshes = (vfx as unknown as { pools: { meshPool: Array<{ active: boolean; hdrIntensity: number }> } }).pools.meshPool.filter((s) => s.active)
    for (const slot of activeTouchdownMeshes) expect(slot.hdrIntensity).toBeLessThanOrEqual(1.3)
    const zonePool = (vfx as unknown as { decals: { zonePool: Array<{ active: boolean; zoneId: string | null; radiusM: number }> } }).decals.zonePool
    const nlZone = zonePool.find((z) => z.active && z.zoneId === 'gz_nhu_lai')
    expect(nlZone?.radiusM).toBeCloseTo(expectedR, 2)
    const zoneStyle = resolveGroundZoneTextureSlot('nhu_lai_swastika', 'metal')
    expect(zoneStyle.textureSlot).toBe('tex_kim_swastika')
    expect(zoneStyle.hdrIntensity).toBeLessThanOrEqual(1.3)
    vfx.dispose()
  })

  it('choreographs 1:1 Co Long Vi Da Phuc Ma Con 3D VFX (0 La Han assets, NormalBlending ink-silver 009/011, fluid-wave 005 landing, mobile 3.0s spin, Phan Dan)', () => {
    expect(resolveCombatCalloutStyle('projectile_reflected', 'Phản Đạn!')).toMatchObject({
      label: 'Phản Đạn!',
      color: '#ffe066',
    })

    // #669 Policy: ZERO recycled La Han assets anywhere in Vi Da staff preset layers.
    const forbiddenLaHanIds = new Set([
      'tex_kim_decal_seal', 'tex_kim_bell_wave', 'tex_kim_vajra_ring',
      'tex_kim_shield_hex', 'vortex_pillar', 'buddha_palm_sky', 'rock_chunk_gold',
    ])
    for (const [presetId, layers] of Object.entries(VIDA_STAFF_PRESET_LAYERS)) {
      for (const layer of layers) {
        expect(forbiddenLaHanIds.has(layer.textureId), `${presetId} must not recycle ${layer.textureId}`).toBe(false)
        if (layer.noiseTextureId) expect(forbiddenLaHanIds.has(layer.noiseTextureId)).toBe(false)
        if (layer.meshId) expect(forbiddenLaHanIds.has(layer.meshId)).toBe(false)
      }
    }

    const vfx = new Ws3dVfxLayer(null)
    const mkEvt = (id: string, presetId: string, radiusPx = 110, ttlMs = 450): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: 'melee_slash', vfxPackId: null,
      x: 1960, y: 1107, fromX: 1932, fromY: 1107, rotationRad: 0, radiusPx, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'metal', delayMs: 0, ttlMs,
      vfx3d: {
        presetId, meshKind: 'shockwave_ring', textureSlot: 'tex_vd_airflow_ring',
        elementPalette: 'metal', hdrIntensity: 1.32, lightRadiusM: 4, lightColorHex: '#aee2ee',
        hitstopMs: 0, cameraShakePx: 0, groundConform: true,
      },
    })
    interface StaffSlotView {
      active: boolean
      isSpinLoop: boolean
      mesh: THREE.Mesh
      material: THREE.ShaderMaterial
      spec: { meshId: string | null; textureId: string; colorHex: number; blendMode: 'alpha' | 'additive' } | null
    }
    const staffSlots = (): StaffSlotView[] => (vfx as unknown as { staffVfx: { slotPool: StaffSlotView[] } }).staffVfx.slotPool
    const rockShards = (vfx as unknown as { shaolinVfx: { rockShards: Array<{ active: boolean }> } }).shaolinVfx.rockShards

    // Slot [1] 3-hit Dinh Giang (006 -> Pure Shaolin Gold Thrust, ZERO wide curved sweep slash_arc_wide!).
    for (const pid of ['vd_auto_dinh_giang_1', 'vd_auto_dinh_giang_2', 'vd_auto_dinh_giang_3']) {
      expect(VIDA_STAFF_PRESET_LAYERS[pid]!.every((l) => l.meshId !== 'slash_arc_wide')).toBe(true)
    }
    vfx.enqueueEvents([
      mkEvt('vd_1', 'vd_auto_dinh_giang_1'),
      mkEvt('vd_2', 'vd_auto_dinh_giang_2'),
      mkEvt('vd_3', 'vd_auto_dinh_giang_3'),
    ])
    for (let i = 0; i < 2; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.getVfxStats().activeMeshFxCount).toBeGreaterThanOrEqual(12)
    expect(staffSlots().some((s) => s.active && s.spec?.textureId === 'tex_vd_hit_shock_burst')).toBe(true)
    expect(staffSlots().some((s) => s.active && s.spec?.textureId === 'tex_vd_hit_flashes_3x3')).toBe(true)
    expect(staffSlots().some((s) => s.active && s.spec?.colorHex === 0xffc983)).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 25, cameraShakePx: 3.2 })

    // Slot [2] Hoanh Tao 360 cyclone (009 -> Shaolin Gold + Deep Temple Bronze): dual-layer NormalBlending gold + bronze rings + cyclone meshes.
    // Note: Ws3dVfxLayer clamps single-frame dt to <= 0.1s, so advance 3x 0.08s = 0.24s past first gold (0.16s) & bronze (0.19s) rings.
    vfx.enqueueEvents([mkEvt('vd_ht', 'vd_hoanh_tao_cyclone', 140)])
    for (let i = 0; i < 3; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.3 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 25, cameraShakePx: 3.5 })
    const visibleAlphaGold = staffSlots().some((s) => s.active && s.mesh.visible && s.spec?.meshId === 'slash_arc_wide' && s.spec.colorHex === 0xffcb47 && s.material.blending === THREE.NormalBlending)
    const visibleAlphaBronze = staffSlots().some((s) => s.active && s.mesh.visible && s.spec?.meshId === 'slash_arc_wide' && s.spec.colorHex === 0x4a2605 && s.material.blending === THREE.NormalBlending)
    expect(visibleAlphaGold).toBe(true)
    expect(visibleAlphaBronze).toBe(true)
    expect(staffSlots().some((s) => s.active && s.spec?.meshId === 'cyclone_funnel_wide')).toBe(true)
    expect(staffSlots().some((s) => s.active && s.spec?.meshId === 'cyclone_ribbon_sweep')).toBe(true)

    // Stage 2 final horizontal sweep (f50) unleashes Shaolin gold + deep temple-bronze horizontal climax disc + cyclone_cone_shell.
    vfx.enqueueEvents([mkEvt('vd_ht_final', 'vd_hoanh_tao_final_sweep', 145)])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.3 })
    expect(staffSlots().some((s) => s.active && s.spec?.meshId === 'cyclone_cone_shell')).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 40, cameraShakePx: 5.5 })

    // Slot [3] Lac Tinh LP-C grounded slam (MA0507_b01 -> 011 slam -> Shaolin Gold at f34 = 1.417s): ZERO rock shards, ZERO impulse while airborne, golden fluid_shock_disc + cone burst on landing!
    vfx.enqueueEvents([mkEvt('vd_lt', 'vd_lac_tinh_qi_land', 120)])
    for (let i = 0; i < 13; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.3 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
    for (let i = 0; i < 2; i += 1) vfx.update(0.1, 1960, 1107, 0, { nightFactor: 0.3 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 35, cameraShakePx: 4.5 })
    expect(staffSlots().some((s) => s.active && s.mesh.visible && s.spec?.meshId === 'fluid_shock_disc' && s.spec.colorHex === 0xffc938)).toBe(true)
    expect(staffSlots().some((s) => s.active && s.mesh.visible && s.spec?.textureId === 'tex_vd_airflow_ring')).toBe(true)
    expect(rockShards.every((r) => !r.active)).toBe(true)

    // Slot [4] Dat Ma 3.0s mobile spin loop (011 -> Full 3D Spherical Cage of Shaolin Gold-Bronze arcs): steep >=75-deg overhead meridians + sandstorm follow Hero XZ live.
    expect(VIDA_STAFF_PRESET_LAYERS.vd_dat_ma_spin_loop!.filter((l) => Math.abs(l.tiltDeg?.[0] ?? 0) >= 75).length).toBeGreaterThanOrEqual(6)
    vfx.enqueueEvents([mkEvt('vd_dm_loop', 'vd_dat_ma_spin_loop', 135, 3000)])
    vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: 'skill_vd_dat_ma_spin_stand_loop' })
    const twistSlot = staffSlots().find((s) => s.active && s.isSpinLoop && s.spec?.meshId === 'staff_spin_twist')
    expect(twistSlot?.mesh.visible).toBe(true)
    expect(staffSlots().some((s) => s.active && s.isSpinLoop && s.spec?.textureId === 'tex_vd_sand_smoke')).toBe(true)
    expect(staffSlots().some((s) => s.active && s.isSpinLoop && s.spec?.textureId === 'tex_vd_sand_powder_2x2')).toBe(true)
    expect(staffSlots().some((s) => s.active && s.isSpinLoop && s.spec?.colorHex === 0x4a2605 && s.material.blending === THREE.NormalBlending)).toBe(true)

    // Per-target damage hit spawns 2 camera-facing on-target impact burst layers directly on struck enemy torso.
    const critFlashBefore = staffSlots().filter((s) => s.active && s.spec?.textureId === 'tex_hit_flashes_7x4' && s.spec.colorHex === 0xfff0a0).length
    const shockBefore = staffSlots().filter((s) => s.active && s.spec?.textureId === 'tex_vd_hit_shock_burst').length
    vfx.enqueueEvents([{
      id: 'txt_dmg_impact_test', kind: 'floating_text', burstKind: 'crit', vfxPackId: null,
      x: 1960, y: 1079, rotationRad: 0, radiusPx: 0, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: -28, element: 'metal', isCrit: true, amount: 188, labelText: '188', delayMs: 0, ttlMs: 650,
    }])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.2, playerActiveAnimClip: 'skill_vd_dat_ma_spin_stand_loop' })
    expect(staffSlots().filter((s) => s.active && s.spec?.textureId === 'tex_hit_flashes_7x4' && s.spec.colorHex === 0xfff0a0).length).toBe(critFlashBefore + 1)
    expect(staffSlots().filter((s) => s.active && s.spec?.textureId === 'tex_vd_hit_shock_burst').length).toBeGreaterThanOrEqual(shockBefore + 1)
    const startX = twistSlot!.mesh.position.x
    // Move Hero +138px (+3.0m) while spinning -> twist funnel follows Hero live!
    vfx.update(0.1, 2070, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: 'skill_vd_dat_ma_spin_move_loop' })
    expect(twistSlot!.mesh.position.x).toBeCloseTo(startX + 3.0, 1)

    // Stage 2 finisher ends loop immediately and fires authentic 009 cyclone + impulse after 0.08s (0 rocks, 0 La Han seals).
    vfx.enqueueEvents([mkEvt('vd_dm_fin', 'vd_dat_ma_finisher', 150)])
    vfx.update(0.1, 2070, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: 'skill_vd_hoanh_tao' })
    expect(staffSlots().some((s) => s.isSpinLoop && s.active)).toBe(false)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 50, cameraShakePx: 6.5 })
    expect(rockShards.every((r) => !r.active)).toBe(true)

    // Force-cancel mid-spin (e.g. [Q] Parry clears playerActiveAnimClip) immediately hides active spin loop slots.
    vfx.enqueueEvents([mkEvt('vd_dm_loop2', 'vd_dat_ma_spin_loop', 135, 3000)])
    vfx.update(0.1, 2070, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: 'skill_vd_dat_ma_spin_stand_loop' })
    vfx.update(0.1, 2070, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: 'skill_vd_dat_ma_spin_stand_loop' })
    expect(staffSlots().some((s) => s.isSpinLoop && s.active)).toBe(true)
    vfx.update(0.05, 2070, 1107, 0, { nightFactor: 0.5, playerActiveAnimClip: null })
    expect(staffSlots().some((s) => s.isSpinLoop && s.active)).toBe(false)
    vfx.dispose()
  })

  it('choreographs Shaolin #3 Nhien Moc Tu Bi Dao 3D VFX (saber combos, crescent wave projectile, Khai Thien fissure, Nhat Thiem vanish+X afterimages, Phap Tuong Buddha)', () => {
    const vfx = new Ws3dVfxLayer(null)
    const mkEvt = (id: string, presetId: string, radiusPx = 110, ttlMs = 500): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: presetId, vfxPackId: null,
      x: 1960, y: 1107, fromX: 1932, fromY: 1107, rotationRad: 0, radiusPx, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'fire', delayMs: 0, ttlMs,
      vfx3d: {
        presetId, meshKind: 'slash_arc_wide', textureSlot: 'tex_nm_slash_trail_gold',
        elementPalette: 'fire', hdrIntensity: 1.85, lightRadiusM: 4.5, lightColorHex: '#ffba42',
        hitstopMs: 0, cameraShakePx: 0, groundConform: false,
      },
    })
    type BurstSlot = { active: boolean; textureSlot: string }
    const burstPool = (): BurstSlot[] => (vfx as unknown as { decals: { burstPool: BurstSlot[] } }).decals.burstPool
    const saberVfx = (vfx as unknown as {
      saberVfx: {
        isPhapTuongVisible: () => boolean
        isSwastikaAuraVisible: () => boolean
        getPhapTuongPosition: (out: THREE.Vector3) => THREE.Vector3
        getAfterimageController: () => { getActivePassCount: () => number; getSuspendedArmCount: () => number }
        debrisPool: Array<{ active: boolean }>
      }
    }).saberVfx
    const debuffVisuals = (vfx as unknown as {
      debuffVisuals: {
        getVisiblePetalCountForEnemy: (id: string) => number
        isPersistentSealVisibleForEnemy: (id: string) => boolean
      }
    }).debuffVisuals

    // [1] v10 pure crescent moon geometry (0.50 -> rInner=0.50), uniform XZ scale (scaleX === scaleZ), and 0 downward pitch (0% ground clip).
    const stdCrescent = createGoldenCrescentBladeGeometry()
    const longCrescent = createGoldenCrescentBladeGeometry(0.5)
    const midInnerIdx = 14 * 3 // col 14 of 28 (u = 0.5), row 0 (inner concave edge)
    expect((stdCrescent.getAttribute('position') as THREE.BufferAttribute).getZ(midInnerIdx)).toBeCloseTo(0.56, 3)
    expect((longCrescent.getAttribute('position') as THREE.BufferAttribute).getZ(midInnerIdx)).toBeCloseTo(0.5, 3)
    expect((longCrescent.getAttribute('position') as THREE.BufferAttribute).getZ(midInnerIdx + 2)).toBeCloseTo(1.0, 3)
    stdCrescent.dispose()
    longCrescent.dispose()

    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.rotSpeedRad).toBeGreaterThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.rotSpeedRad).toBeLessThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.rotSpeedRad).toBeGreaterThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.endYawRad).toBeGreaterThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.startYawRad!)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.endYawRad).toBeLessThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.startYawRad!)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.endYawRad).toBeGreaterThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.startYawRad!)
    for (const pid of ['nm_tu_bi_slash_1', 'nm_tu_bi_slash_2', 'nm_tu_bi_slash_3'] as const) {
      const slash = SABER_PRESET_LAYERS[pid]![0]!
      expect(slash.meshId).toBe('golden_crescent_blade_long')
      expect(slash.blendMode).toBe('alpha')
      expect(slash.scaleStart[0]).toBeCloseTo(slash.scaleStart[2], 5)
      expect(slash.scaleEnd[0]).toBeCloseTo(slash.scaleEnd[2], 5)
      expect(slash.tiltDeg?.[0]).toBe(0)
      expect((slash.localOffset?.[2] ?? 0) + slash.scaleEnd[2]).toBeGreaterThanOrEqual(2.85)
    }

    // Empowered [1] Phach Tuyet v10: non-overlapping Slash A (0.11..0.24s Gold) -> Slash B (0.33..0.47s Crimson) + Left-High / Right-Low cross-sparks!
    const pt1 = SABER_PRESET_LAYERS.nm_phach_tuyet_1!
    const slashA = pt1[0]!; const impactA = pt1[1]!
    const slashB = pt1[3]!; const impactB = pt1[4]!
    expect(slashA.meshId).toBe('golden_crescent_blade_long')
    expect(slashB.meshId).toBe('golden_crescent_blade_long')
    expect(slashA.scaleStart[0]).toBeCloseTo(slashA.scaleStart[2], 5)
    expect(slashB.scaleStart[0]).toBeCloseTo(slashB.scaleStart[2], 5)
    expect(slashA.tiltDeg?.[0]).toBe(0)
    expect(slashB.tiltDeg?.[0]).toBe(0)
    expect(slashA.delaySec).toBeCloseTo(0.11, 3)
    expect(slashA.delaySec + slashA.durationSec).toBeLessThan(slashB.delaySec)
    expect(slashB.delaySec).toBeCloseTo(0.33, 3)
    expect(impactA.localOffset?.[0]).toBeLessThan(-0.4)
    expect(impactB.localOffset?.[0]).toBeGreaterThan(0.4)
    expect(impactA.yOffset).toBeGreaterThan(impactB.yOffset)

    vfx.enqueueEvents([mkEvt('nm_1', 'nm_tu_bi_slash_1'), mkEvt('nm_2', 'nm_tu_bi_slash_2'), mkEvt('nm_3', 'nm_tu_bi_slash_3')])
    for (let i = 0; i < 4; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 24, cameraShakePx: 2.8 })
    vfx.enqueueEvents([mkEvt('nm_pt3', 'nm_phach_tuyet_3')])
    for (let i = 0; i < 2; i += 1) vfx.update(0.09, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 26, cameraShakePx: 3.5 })
    const saberSlotPool = (saberVfx as unknown as {
      slotPool: Array<{ active: boolean; spec: { kind: string; textureId: string; localOffset?: readonly [number, number, number] } | null; mesh: THREE.Mesh }>
    }).slotPool
    const leftImpactSlot = saberSlotPool.find((s) => s.active && s.mesh.visible && s.spec?.kind === 'billboard' && (s.spec.localOffset?.[0] ?? 0) < -0.4)
    expect(leftImpactSlot).toBeDefined()
    for (let i = 0; i < 3; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.2 })
    const rightImpactSlot = saberSlotPool.find((s) => s.active && s.mesh.visible && s.spec?.kind === 'billboard' && (s.spec.localOffset?.[0] ?? 0) > 0.4)
    expect(rightImpactSlot).toBeDefined()

    // Verify 6 consecutive damage/crit floating numbers fan out across 6 distinct (baseX, baseY) coordinates.
    const dmgEvents: SkillVfxEvent[] = Array.from({ length: 6 }, (_, idx) => ({
      id: `nm_pt_dmg_${idx}`, kind: 'floating_text', burstKind: idx % 2 === 0 ? 'damage' : 'crit', vfxPackId: null,
      x: 1960, y: 1107, rotationRad: 0, radiusPx: 0, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'fire', isCrit: idx % 2 === 1, amount: 150 + idx, delayMs: 0, ttlMs: 650,
    }))
    vfx.enqueueEvents(dmgEvents)
    const textSlots = (vfx as unknown as {
      pools: { textPool: Array<{ active: boolean; baseX: number; baseY: number }> }
    }).pools.textPool.filter((t) => t.active)
    const uniqueCoords = new Set(textSlots.map((t) => `${t.baseX.toFixed(2)},${t.baseY.toFixed(2)}`))
    expect(uniqueCoords.size).toBe(6)

    // [2] Normal W v11: Waist-level horizontal (yOffset=0.96, tiltDeg[0]=0, contactFrame sync) + symmetric twin-wave release pulse!
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.delaySec).toBeCloseTo(0.19, 3)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![1]!.delaySec).toBeCloseTo(0.28, 3)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.delaySec).toBeCloseTo(0.09, 3)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.delaySec).toBeCloseTo(0.15, 3)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![2]!.delaySec).toBeCloseTo(0.24, 3)
    const bpChargeLayers = SABER_PRESET_LAYERS.nm_bat_phuong_charge_slash_1!
    const bpMeleeSlash = SABER_PRESET_LAYERS.nm_bat_phuong_melee_cleave![0]!
    const bpWaveSlash = SABER_PRESET_LAYERS.nm_bat_phuong_wave![0]!
    expect(bpChargeLayers[0]!.scaleEnd[0]).toBeLessThan(bpChargeLayers[0]!.scaleStart[0])
    expect(bpChargeLayers[3]!.meshId).toBe('golden_crescent_blade_long')
    expect(bpChargeLayers[3]!.endYawRad).toBeLessThan(bpChargeLayers[3]!.startYawRad!)
    expect(bpChargeLayers[3]!.delaySec).toBeCloseTo(0.58, 3)
    expect(bpChargeLayers[4]!.delaySec).toBeCloseTo(0.66, 3)
    expect(bpChargeLayers[3]!.tiltDeg?.[0]).toBe(0)
    expect(bpChargeLayers[3]!.yOffset).toBeCloseTo(0.96, 3)
    expect(bpChargeLayers[3]!.scaleStart[0]).toBeCloseTo(bpChargeLayers[3]!.scaleStart[2], 5)
    expect(bpMeleeSlash.meshId).toBe('golden_crescent_blade_long')
    expect(bpMeleeSlash.blendMode).toBe('alpha')
    expect(bpMeleeSlash.endYawRad).toBeGreaterThan(bpMeleeSlash.startYawRad!)
    expect(bpMeleeSlash.delaySec).toBeCloseTo(0.13, 3)
    expect(bpMeleeSlash.tiltDeg?.[0]).toBe(0)
    expect(bpMeleeSlash.yOffset).toBeCloseTo(0.96, 3)
    expect(bpMeleeSlash.scaleStart[0]).toBeCloseTo(bpMeleeSlash.scaleStart[2], 5)
    expect(bpWaveSlash.meshId).toBe('fluid_shock_disc')
    expect(bpWaveSlash.textureId).toBe('tex_nm_slash_trail_gold')
    expect(bpWaveSlash.scaleStart).toEqual([0.85, 1, 0.85])
    expect(bpWaveSlash.scaleEnd).toEqual([2.15, 1, 2.15])
    expect(bpWaveSlash.durationSec).toBeCloseTo(0.18, 3)
    expect(bpWaveSlash.tiltDeg?.[0]).toBe(0)
    expect(bpWaveSlash.yOffset).toBeCloseTo(0.96, 3)

    vfx.enqueueEvents([mkEvt('nm_bp_charge', 'nm_bat_phuong_charge_slash_1')])
    for (let i = 0; i < 7; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.4 })

    vfx.enqueueEvents([mkEvt('nm_bp_melee', 'nm_bat_phuong_melee_cleave'), mkEvt('nm_bp', 'nm_bat_phuong_wave')])
    for (let i = 0; i < 3; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.2,
        activeProjectiles: [{
          projectileId: 'proj_nm_wave', ownerId: 'player', skillId: 'nhien_moc_dao_khi',
          x: 1960, y: 1107, vx: 360, vy: 0, rotationRad: 0, radiusPx: 24, element: 'fire',
          vfx3d: {
            presetId: 'nm_bat_phuong_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 5, lightColorHex: '#ff8b25', hitstopMs: 14, cameraShakePx: 1.8, groundConform: false,
          },
        }],
      })
    }
    expect(vfx.getVfxStats().activeProjectileCount).toBe(1)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 24, cameraShakePx: 3 })
    const projSlot = (vfx as unknown as {
      pools: { projectilePool: Array<{ active: boolean; isCrescentWave: boolean; isVerticalCrescent: boolean; group: THREE.Group; boltMesh: THREE.Mesh; trailMesh: THREE.Mesh; glowSprite: THREE.Sprite }> }
    }).pools.projectilePool.find((p) => p.active)
    expect(projSlot?.isCrescentWave).toBe(true)
    expect(projSlot?.isVerticalCrescent).toBe(false)
    expect(projSlot?.group.position.y).toBeCloseTo(0.96, 2)
    expect(projSlot?.boltMesh.material).toBeInstanceOf(THREE.ShaderMaterial)
    expect((projSlot?.boltMesh.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending)
    expect(projSlot?.boltMesh.scale.x).toBeCloseTo(2.35, 2)
    expect(projSlot?.boltMesh.scale.z).toBeCloseTo(2.25, 2)
    expect(projSlot?.boltMesh.position.z === -1.6).toBe(true)
    expect(projSlot?.boltMesh.rotation.z).toBe(0)
    expect(projSlot?.glowSprite.visible).toBe(false)
    expect(projSlot?.trailMesh.visible).toBe(false)

    // Verify pooled slot resets boltMesh.position.z back to 0 when reused by a standard non-crescent projectile.
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.2, activeProjectiles: [] })
    vfx.update(0.05, 1932, 1107, 0, {
      nightFactor: 0.2,
      activeProjectiles: [{
        projectileId: 'proj_reuse_bolt', ownerId: 'player', skillId: 'kiem_anh_xuyen_van',
        x: 1960, y: 1107, vx: 600, vy: 0, rotationRad: 0, radiusPx: 22, element: 'metal',
      }],
    })
    expect(projSlot?.boltMesh.position.z).toBe(0)
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.2, activeProjectiles: [] })

    // [2] Empowered Khai Thien (f39 = 1.625s): fissure decal + magma debris + 5 vertical blazing gold-crimson crescent waves (#736 Fix #3)!
    expect(resolveGroundZoneTextureSlot('nm_khai_thien_fissure', 'fire')).toEqual({
      textureSlot: 'tex_nm_earth_fissure_gold', blendMode: 'alpha', spinSpeedRad: 0, hdrIntensity: 1.55,
    })
    vfx.enqueueEvents([mkEvt('nm_kt', 'nm_khai_thien_cleave', 128)])
    for (let i = 0; i < 15; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.3 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
    for (let i = 0; i < 2; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.3,
        activeProjectiles: [{
          projectileId: 'proj_kt_vert_1', ownerId: 'player', skillId: 'khai_thien_xich_viem',
          x: 1990, y: 1107, vx: 420, vy: 0, rotationRad: 0, radiusPx: 24, element: 'fire',
          vfx3d: {
            presetId: 'nm_khai_thien_vertical_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_nm_slash_trail_gold',
            elementPalette: 'fire', hdrIntensity: 2.2, lightRadiusM: 5.2, lightColorHex: '#ff6a1c', hitstopMs: 0, cameraShakePx: 0, groundConform: false,
          },
        }],
      })
    }
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 55, cameraShakePx: 7 })
    expect(burstPool().some((s) => s.active && s.textureSlot === 'tex_nm_earth_fissure_gold')).toBe(true)
    expect(saberVfx.debrisPool.some((d) => d.active)).toBe(true)
    const vertSlot = (vfx as unknown as {
      pools: { projectilePool: Array<{ active: boolean; isVerticalCrescent: boolean; group: THREE.Group; boltMesh: THREE.Mesh; trailMesh: THREE.Mesh; glowSprite: THREE.Sprite }> }
    }).pools.projectilePool.find((p) => p.active)
    expect(vertSlot?.isVerticalCrescent).toBe(true)
    expect(vertSlot?.boltMesh.rotation.z).toBeCloseTo(Math.PI * 0.5, 3)
    expect(vertSlot?.boltMesh.scale.x).toBeCloseTo(2.05, 2)
    expect(vertSlot?.boltMesh.scale.z).toBeCloseTo(1.85, 2)
    expect(vertSlot?.boltMesh.position.z === -1.25).toBe(true)
    expect(vertSlot?.group.position.y).toBeCloseTo(1.25, 2)
    expect(vertSlot?.glowSprite.visible).toBe(false)
    expect(vertSlot?.trailMesh.visible).toBe(false)

    // [3] Tu Bi Nhat Thiem v10: Vanish (0.88s) + X-Cross -> Waist-horizontal Reappear Slash #3 + nm_nhat_thiem_wave -> Spectacular 6-layer X-Explosion on wave hit!
    expect(NHIEN_MOC_NHAT_THIEM_VANISH_SEC).toBeCloseTo(0.88, 3)
    expect(NHIEN_MOC_NHAT_THIEM_DETONATE_DELAY_SEC).toBe(0)
    expect(SABER_PRESET_LAYERS.nm_nhat_thiem_reappear_slash![2]!.tiltDeg?.[0]).toBe(0)
    expect(SABER_PRESET_LAYERS.nm_nhat_thiem_wave![0]!.tiltDeg?.[0]).toBe(0)
    expect(SABER_PRESET_LAYERS.nm_nhat_thiem_detonate).toHaveLength(6)
    vfx.enqueueEvents([mkEvt('nm_nt_1', 'nm_nhat_thiem_x_cross')])
    expect(vfx.isHeroVisualVanished()).toBe(true)
    expect(saberVfx.getAfterimageController().getActivePassCount()).toBe(3)
    expect(saberVfx.getAfterimageController().getSuspendedArmCount()).toBe(2)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.5 })
    const arms = (saberVfx.getAfterimageController() as unknown as {
      suspendedArms: Array<{ group: THREE.Group; glowMat: THREE.ShaderMaterial; detonated: boolean }>
    }).suspendedArms
    // Beat 1 (t = 0.20s): Pure vanish beat - BOTH X arms MUST stay 100% invisible before t = 0.26s!
    for (let i = 0; i < 2; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.3, playerActiveAnimClip: 'skill_nm_nhat_thiem_dash' })
    expect(arms[0]!.group.visible).toBe(false)
    expect(arms[1]!.group.visible).toBe(false)
    // Beat 2 (t = 0.40s): ONLY Arm #1 (/) wipes open; Arm #2 (\) MUST remain 100% invisible until 0.58s!
    for (let i = 0; i < 2; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.3, playerActiveAnimClip: 'skill_nm_nhat_thiem_dash' })
    expect(arms[0]!.group.visible).toBe(true)
    expect(arms[0]!.glowMat.uniforms.uReveal!.value as number).toBeGreaterThan(0.3)
    expect(arms[1]!.group.visible).toBe(false)
    expect(arms[1]!.glowMat.uniforms.uReveal!.value as number).toBe(0)
    // Beat 3 (t = 0.70s): Arm #2 (\) now wipes open crossing Arm #1 to form blazing X!
    for (let i = 0; i < 3; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.3, playerActiveAnimClip: 'skill_nm_nhat_thiem_dash' })
    expect(arms[0]!.glowMat.uniforms.uReveal!.value as number).toBe(1)
    expect(arms[1]!.group.visible).toBe(true)
    expect(arms[1]!.glowMat.uniforms.uReveal!.value as number).toBeGreaterThan(0.3)

    // Beat 4 reappear at castOrigin (0.88s): restores Hero visibility & swings Slash #3 + fires nm_nhat_thiem_wave WITHOUT detonating suspended X!
    vfx.enqueueEvents([mkEvt('nm_nt_reappear', 'nm_nhat_thiem_reappear_slash'), mkEvt('nm_nt_wave_fx', 'nm_nhat_thiem_wave')])
    expect(vfx.isHeroVisualVanished()).toBe(false)
    expect(saberVfx.getAfterimageController().getSuspendedArmCount()).toBe(2)
    expect(arms.every((a) => !a.detonated)).toBe(true)
    for (let i = 0; i < 12; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.3,
        playerActiveAnimClip: 'skill_nm_nhat_thiem_reappear',
        activeProjectiles: [{
          projectileId: 'proj_nt_wave', ownerId: 'player', skillId: 'bat_dao_tram_anh',
          x: 1948, y: 1107, vx: 380, vy: 0, rotationRad: 0, radiusPx: 50, element: 'fire',
          vfx3d: {
            presetId: 'nm_nhat_thiem_wave', meshKind: 'projectile_bolt', textureSlot: 'tex_trail_qi_ribbon',
            elementPalette: 'fire', hdrIntensity: 2.0, lightRadiusM: 4.8, lightColorHex: '#ff9a1c', hitstopMs: 0, cameraShakePx: 0, groundConform: false,
          },
        }],
      })
    }
    const ntWaveSlot = (vfx as unknown as {
      pools: { projectilePool: Array<{ active: boolean; isCrescentWave: boolean; isVerticalCrescent: boolean }> }
    }).pools.projectilePool.find((p) => p.active)
    expect(ntWaveSlot?.isCrescentWave).toBe(true)
    expect(ntWaveSlot?.isVerticalCrescent).toBe(false)
    expect(saberVfx.getAfterimageController().getSuspendedArmCount()).toBe(2)
    expect(arms.every((a) => a.group.visible && !a.detonated)).toBe(true)
    vfx.consumePresentationImpulses()

    // Beat 5 wave impact: nm_nhat_thiem_detonate explodes suspended X + spawns 6-layer face-on/3D explosion + magma debris!
    vfx.enqueueEvents([{ ...mkEvt('nm_nt_2', 'nm_nhat_thiem_detonate'), fromX: 1932, fromY: 1107, x: 2040, y: 1107 }])
    expect(arms.every((a) => a.detonated)).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 36, cameraShakePx: 4.5 })
    const targetWorld = DEFAULT_WS3D_COORD_MAPPER.coreToWorldXZ(2040, 1107)
    const detSlash = (vfx as unknown as {
      pools: { meshPool: Array<{ active: boolean; meshKind: string; startX: number }> }
    }).pools.meshPool.find((m) => m.active && m.meshKind === 'slash_arc_wide')
    expect(detSlash?.startX).toBeCloseTo(targetWorld.wx, 2)
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.3, activeProjectiles: [] })
    expect(saberSlotPool.some((s) => s.active && s.mesh.visible && s.spec?.textureId === 'tex_hoa_fire_burst')).toBe(true)
    expect(saberSlotPool.some((s) => s.active && s.mesh.visible && (s.spec as { meshId?: string | null } | null)?.meshId === 'vortex_pillar')).toBe(true)
    expect(saberVfx.debrisPool.some((d) => d.active)).toBe(true)

    // Beat 6 return-to-origin blink VFX (#736 Fix #5): golden flash-ring + embers at BOTH departure (fromX/fromY) & arrival (x/y)!
    vfx.enqueueEvents([{ ...mkEvt('nm_nt_ret', 'nm_nhat_thiem_return'), fromX: 2040, fromY: 1107, x: 1932, y: 1107 }])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.3 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 1.4 })
    const returnSlots = (saberVfx as unknown as {
      slotPool: Array<{ active: boolean; spec: { anchor: string } | null; mesh: THREE.Mesh }>
    }).slotPool.filter((s) => s.active && s.spec && (s.spec.anchor === 'origin' || s.spec.anchor === 'target'))
    expect(returnSlots.some((s) => s.spec?.anchor === 'origin')).toBe(true)
    expect(returnSlots.some((s) => s.spec?.anchor === 'target')).toBe(true)

    // Force-cancel mid-vanish ([Q] Parry clears clip) restores Hero visibility immediately.
    vfx.enqueueEvents([mkEvt('nm_nt_cancel', 'nm_nhat_thiem_x_cross')])
    expect(vfx.isHeroVisualVanished()).toBe(true)
    vfx.update(0.1, 1932, 1107, 0, { playerActiveAnimClip: 'skill_nm_nhat_thiem_dash' })
    vfx.update(0.05, 1932, 1107, 0, { playerActiveAnimClip: 'skill_nm_nhat_thiem_dash' })
    vfx.update(0.05, 1932, 1107, 0, { playerActiveAnimClip: null })
    expect(vfx.isHeroVisualVanished()).toBe(false)

    // [4] Tu Bi Phap Tuong v10: inward suction vortex (0.04..0.88s), straight 0-yaw halo axis, and 100% flat 0-tilt lotus_five_petal geometry!
    const roarLayers = SABER_PRESET_LAYERS.nm_tu_bi_phap_tuong_roar!
    expect(roarLayers[0]!.scaleEnd[0]).toBeLessThan(roarLayers[0]!.scaleStart[0])
    expect(roarLayers[1]!.meshId).toBe('cyclone_funnel_wide')
    expect(roarLayers[1]!.scaleEnd[0]).toBeLessThan(roarLayers[1]!.scaleStart[0])
    const mkDebuffedEnemy = (stacks: number): WorldActorVisualState => ({
      id: 'mob_lotus_1', kind: 'enemy', templateId: 'moc_nhan', displayName: 'Moc Nhan', spritePackId: 'mob_moc_nhan_za001',
      x: 2010, y: 1107, facing: 'west', pose: 'idle', alive: true, moveSpeedPxPerSec: 0, isMoving: false, isResting: false,
      hp: 80, maxHp: 100, mp: 0, maxMp: 0, ward: 0, earthArmor: 0, tier: 'normal', element: 'metal', isSelectedTarget: true,
      hitFlashRemainingMs: 0, activeSeals: [],
      activeDebuffs: stacks > 0 ? [{ debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks, maxStacks: 5 }] : [],
    })
    vfx.enqueueEvents([mkEvt('nm_roar', 'nm_tu_bi_phap_tuong_roar')])
    for (let i = 0; i < 11; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.25, playerWeaponAuraKind: 'golden_flame_blade', playerGroundAuraKind: 'swastika_golden',
        playerTransformBuffRemainingSec: 11.5, playerFacingYawRad: Math.PI * 0.5, activeEnemies: [mkDebuffedEnemy(1)],
      })
    }
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 45, cameraShakePx: 6 })
    expect(saberVfx.isPhapTuongVisible()).toBe(true)
    expect(saberVfx.isSwastikaAuraVisible()).toBe(true)
    expect(debuffVisuals.getVisiblePetalCountForEnemy('mob_lotus_1')).toBe(1)
    for (let i = 0; i < 3; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.25, playerWeaponAuraKind: 'golden_flame_blade', playerGroundAuraKind: 'swastika_golden',
        playerTransformBuffRemainingSec: 11.0, activeEnemies: [mkDebuffedEnemy(3)],
      })
    }
    expect(debuffVisuals.getVisiblePetalCountForEnemy('mob_lotus_1')).toBe(3)
    expect(debuffVisuals.isPersistentSealVisibleForEnemy('mob_lotus_1')).toBe(false)
    const lotusNode = (debuffVisuals as unknown as {
      byEnemyId: Map<string, {
        root: THREE.Group
        coreRingMesh: THREE.Mesh
        petals: ReadonlyArray<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }>
      }>
    }).byEnemyId.get('mob_lotus_1')
    expect(lotusNode?.coreRingMesh.visible).toBe(true)
    expect(lotusNode?.coreRingMesh.renderOrder).toBe(23)
    expect(lotusNode?.petals[0]!.mesh.renderOrder).toBe(24)
    expect(lotusNode?.petals[0]!.material.blending).toBe(THREE.NormalBlending)
    expect(lotusNode?.root.position.y).toBeGreaterThanOrEqual(0.13)
    // Verify lotus petal geometry lies 100% flat on horizontal XZ plane (0 upward cup tilt)!
    const petalPosAttr = lotusNode!.petals[0]!.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let vi = 0; vi < petalPosAttr.count; vi += 1) {
      expect(Math.abs(petalPosAttr.getY(vi))).toBeLessThan(1e-5)
    }
    // Reaching 5 stacks triggers 0.75s Radiant Bloom-Detonation (petals lift upward & scatter outward) -> petals vanish into persistent Kim Sat seal!
    for (let i = 0; i < 3; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.25, playerWeaponAuraKind: 'golden_flame_blade', playerGroundAuraKind: 'swastika_golden',
        playerTransformBuffRemainingSec: 10.5, activeEnemies: [mkDebuffedEnemy(5)],
      })
    }
    expect(debuffVisuals.getVisiblePetalCountForEnemy('mob_lotus_1')).toBe(5)
    expect(lotusNode?.petals[0]!.mesh.position.y).toBeGreaterThan(0.25)
    expect(lotusNode?.petals[0]!.mesh.position.z).toBeLessThan(-0.2)
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.25, playerWeaponAuraKind: 'golden_flame_blade', playerGroundAuraKind: 'swastika_golden',
        playerTransformBuffRemainingSec: 9.8, activeEnemies: [mkDebuffedEnemy(5)],
      })
    }
    expect(debuffVisuals.getVisiblePetalCountForEnemy('mob_lotus_1')).toBe(0)
    expect(debuffVisuals.isPersistentSealVisibleForEnemy('mob_lotus_1')).toBe(true)
    const ptPos = saberVfx.getPhapTuongPosition(new THREE.Vector3())
    const heroW = DEFAULT_WS3D_COORD_MAPPER.coreToWorldXZ(1932, 1107)
    expect(ptPos.x).toBeCloseTo(heroW.wx, 1)
    expect(ptPos.z).toBeCloseTo(heroW.wz, 1)
    const ptRig = (saberVfx as unknown as { phapTuong: { root: THREE.Group; scriptRingMat: THREE.MeshBasicMaterial } }).phapTuong
    expect(ptRig.root.rotation.y).toBe(0)
    expect(ptRig.scriptRingMat.opacity).toBeLessThanOrEqual(0.45)
    for (let i = 0; i < 6; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.25, playerWeaponAuraKind: null, playerGroundAuraKind: null,
        playerTransformBuffRemainingSec: 0, playerFacingYawRad: 0, activeEnemies: [mkDebuffedEnemy(0)],
      })
    }
    expect(saberVfx.isPhapTuongVisible()).toBe(false)
    expect(saberVfx.isSwastikaAuraVisible()).toBe(false)
    expect(debuffVisuals.getVisiblePetalCountForEnemy('mob_lotus_1')).toBe(0)
    expect(debuffVisuals.isPersistentSealVisibleForEnemy('mob_lotus_1')).toBe(false)
    expect(lotusNode?.coreRingMesh.visible).toBe(false)
    vfx.dispose()
  })

  it('choreographs Vo Dang #1 v2 zero-slash Auto and elevates ONE single horizontal Taiji from target feet (+0.05m) to head (+2.25m) while shrinking', () => {
    expect(VO_DANG_PRESET_LAYERS.vd_thai_cuc_slash_1).toEqual([])
    expect(VO_DANG_PRESET_LAYERS.vd_thai_cuc_slash_2).toEqual([])
    expect(VO_DANG_PRESET_LAYERS.vd_thai_cuc_auto_silent).toEqual([])

    const vfx = new Ws3dVfxLayer(null)
    const endY = 0.4
    vfx.setGroundHeightResolver(() => endY)
    const voDang = vfx.getVoDangVfxController()

    const mkVdEvt = (id: string, presetId: string, includeVfx3d = true): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: presetId, vfxPackId: null,
      x: 1980, y: 1107, fromX: 1932, fromY: 1107, rotationRad: 0, radiusPx: 104, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'earth', delayMs: 0, ttlMs: 560,
      ...(includeVfx3d
        ? {
            vfx3d: {
              presetId, meshKind: 'shockwave_ring', textureSlot: 'tex_vd_tai_chi_yinyang',
              elementPalette: 'earth', hdrIntensity: 1.85, lightRadiusM: 3.8, lightColorHex: '#e8d8a8',
              hitstopMs: 12, cameraShakePx: 1.4, groundConform: true,
            },
          }
        : {}),
    })

    // Swinging [1] Auto (or legacy vd_thai_cuc_slash_1 / slash_2) spawns ZERO meshes and ZERO fallback decals!
    vfx.enqueueEvents([
      mkVdEvt('vd_sw_silent', 'vd_thai_cuc_auto_silent', false),
      mkVdEvt('vd_sw_1', 'vd_thai_cuc_slash_1'),
      mkVdEvt('vd_sw_2', 'vd_thai_cuc_slash_2'),
    ])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(voDang.getActiveCount()).toBe(0)
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(0)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // Hit 1 (Dam -> vd_thai_cuc_hit1_ground_bloom): opens ONE flat horizontal Taiji at target's feet (y = endY + 0.05, scale = 2.40).
    vfx.enqueueEvents([mkVdEvt('vd_hit1', 'vd_thai_cuc_hit1_ground_bloom')])
    for (let i = 0; i < 3; i += 1) vfx.update(0.09, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(voDang.getActiveCount()).toBe(1)
    const slotsAfterHit1 = voDang.getActiveTargetTaijiSlots()
    expect(slotsAfterHit1).toHaveLength(1)
    const taijiMesh = slotsAfterHit1[0]!.mesh
    expect(slotsAfterHit1[0]!.phase).toBe('ground_open')
    expect(taijiMesh.position.y).toBeCloseTo(endY + 0.05, 2)
    expect(taijiMesh.scale.x).toBeCloseTo(2.4, 2)
    expect(taijiMesh.scale.z).toBeCloseTo(2.4, 2)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 12, cameraShakePx: 1.6 })

    // Hit 2 (Hat mui kiem len -> vd_thai_cuc_hit2_sword_ascend): grabs THAT EXACT SAME horizontal Taiji mesh (0 duplicates)
    // and elevates it straight upward toward head height (y > endY + 1.8) while shrinking scale (< 1.0)!
    vfx.enqueueEvents([mkVdEvt('vd_hit2', 'vd_thai_cuc_hit2_sword_ascend')])
    for (let i = 0; i < 5; i += 1) vfx.update(0.09, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(voDang.getActiveCount()).toBe(1)
    const slotsAfterHit2 = voDang.getActiveTargetTaijiSlots()
    expect(slotsAfterHit2).toHaveLength(1)
    expect(slotsAfterHit2[0]!.mesh).toBe(taijiMesh)
    expect(slotsAfterHit2[0]!.phase).toBe('elevate_close')
    expect(taijiMesh.position.y).toBeGreaterThan(endY + 1.8)
    expect(taijiMesh.scale.x).toBeLessThan(1.0)
    expect(taijiMesh.scale.x).toBeCloseTo(taijiMesh.scale.z, 5)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.2 })

    // Deactivates cleanly once closed above target's head (past 0.56s).
    for (let i = 0; i < 2; i += 1) vfx.update(0.09, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(voDang.getActiveCount()).toBe(0)
    expect(voDang.getActiveTargetTaijiSlots()).toHaveLength(0)
    vfx.dispose()
  })

  it('choreographs Vo Dang #1 Lac Anh upright chest-high midway Taiji Open (f07) -> Bisect Cleave (f21) with Yang/Yin half slide and +-10 deg roll', () => {
    const vfx = new Ws3dVfxLayer(null)
    const endY = 0.35
    vfx.setGroundHeightResolver(() => endY)
    const voDang = vfx.getVoDangVfxController()

    const mkEvt = (id: string, presetId: string): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: presetId, vfxPackId: null,
      x: 1980, y: 1107, fromX: 1932, fromY: 1107, rotationRad: Math.PI * 0.5, radiusPx: 104, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'earth', delayMs: 0, ttlMs: 520,
      vfx3d: {
        presetId, meshKind: 'shockwave_ring', textureSlot: 'tex_vd_tai_chi_yinyang',
        elementPalette: 'earth', hdrIntensity: 1.8, lightRadiusM: 3.6, lightColorHex: '#f5e7be',
        hitstopMs: 0, cameraShakePx: 0, groundConform: true,
      },
    })

    // f07 raise sword -> opens 1 upright chest-high midway Taiji (endY + 1.18m, 0.38 -> 1.48 over 0.20s, NormalBlending).
    vfx.enqueueEvents([mkEvt('vd_la_open', 'vd_lac_anh_open_taiji')])
    for (let i = 0; i < 3; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.1 })
    const openSlots = voDang.getActiveTargetTaijiSlots()
    expect(openSlots).toHaveLength(1)
    expect(openSlots[0]!.phase).toBe('lac_anh_open')
    expect(openSlots[0]!.mesh.position.y).toBeCloseTo(endY + 1.18, 2)
    expect(openSlots[0]!.mesh.scale.x).toBeCloseTo(1.48, 2)
    expect(openSlots[0]!.mesh.scale.y).toBeCloseTo(1.48, 2)
    expect(openSlots[0]!.material.blending).toBe(THREE.NormalBlending)
    expect(openSlots[0]!.material.toneMapped).toBe(false)
    expect(openSlots[0]!.mesh.renderOrder).toBeGreaterThanOrEqual(26)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })

    // f21 downward cleave -> consumes intact chest-high Taiji, spawns Yang (-X) & Yin (+X) half-meshes + golden-white seam flash!
    vfx.enqueueEvents([mkEvt('vd_la_cleave', 'vd_lac_anh_cleave_taiji')])
    expect(voDang.getActiveTargetTaijiSlots()).toHaveLength(0)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.4 })
    for (let i = 0; i < 3; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.1 })
    const bisects = voDang.getActiveBisectSlots()
    expect(bisects).toHaveLength(1)
    const b = bisects[0]!
    expect(b.yinMaterial.blending).toBe(THREE.NormalBlending)
    expect(b.yangMaterial.blending).toBe(THREE.NormalBlending)
    expect(b.yinMesh.renderOrder).toBeGreaterThanOrEqual(26)
    expect(b.yinMesh.scale.x).toBeCloseTo(1.48, 2)
    // For East (+X, aimYawRad = +pi/2) -> world lateral axis (0, -1): Yang uncoils outward-down (+Z, -Y, +roll) and Yin uncoils outward-up (-Z, +Y, -roll).
    expect(b.yangMesh.position.z).toBeGreaterThan(b.midWz + 0.35)
    expect(b.yinMesh.position.z).toBeLessThan(b.midWz - 0.35)
    expect(b.yangMesh.rotation.z).toBeGreaterThan(0.08)
    expect(b.yinMesh.rotation.z).toBeLessThan(-0.08)
    expect(b.yangMesh.position.y).toBeLessThan(endY + 1.18)
    expect(b.yinMesh.position.y).toBeGreaterThan(endY + 1.18)

    // Dissolves cleanly after 0.48s.
    for (let i = 0; i < 3; i += 1) vfx.update(0.1, 1932, 1107, 0, { nightFactor: 0.1 })
    expect(voDang.getActiveBisectSlots()).toHaveLength(0)
    vfx.dispose()
  })

  it('choreographs Vo Dang #2 Luong Nghi Hoa Kinh (1:1 HL-Q5 & HL-Q6 frozen-pose BONG trails, Di Hoa lotus shield, Luong Nghi DoT ring, Yin-Yang marks & 8-station Bagua 64 Palms)', () => {
    // 0. Declarative preset contracts: clean 0.24s parry ripple, 0 sword slashes & 0 cartoon Dragon/Bagua clutter on HL-Q5/HL-Q6, 1:1 ORIG-6A vortex + sunburst rays.
    expect(VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_parry_stance).toHaveLength(1)
    expect(VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_parry_stance![0]).toMatchObject({
      textureId: 'tex_vd_tai_chi_yinyang', alpha: 0.45, scaleEnd: [1.55, 1, 1.55], durationSec: 0.24,
    })
    const duLongLayers = VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_du_long_counter!
    expect(duLongLayers.filter((l) => l.meshId === 'slash_arc_crescent')).toHaveLength(0)
    expect(duLongLayers.filter((l) => l.delaySec < 0.2)).toHaveLength(0)
    expect(duLongLayers.some((l) => l.textureId === 'tex_vd_di_hoa_cloud' && l.delaySec === 0.89)).toBe(true)
    expect(duLongLayers.some((l) => l.textureId.includes('dragon') || l.textureId.includes('bagua'))).toBe(false)

    const duThanLayers = VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_du_than_counter!
    expect(duThanLayers.filter((l) => l.meshId === 'slash_arc_crescent')).toHaveLength(0)
    expect(duThanLayers.filter((l) => l.meshId === 'palm_shock_cone')).toHaveLength(4)
    expect(duThanLayers.some((l) => l.meshId === 'thrust_cone' && l.delaySec === 0.64 && l.localOffset?.[2] === -0.85)).toBe(true)

    const diHoaSwirlLayers = VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_di_hoa_swirl!
    const diHoaTauntLayers = VO_DANG_QUYEN_PRESET_LAYERS.vd_quyen_di_hoa_taunt!
    expect(diHoaSwirlLayers.some((l) => l.textureId === 'tex_vd_di_hoa_vortex')).toBe(true)
    expect(diHoaTauntLayers.some((l) => l.meshId === 'vortex_pillar' && l.textureId === 'tex_vd_di_hoa_rays')).toBe(true)
    expect(diHoaTauntLayers.some((l) => l.meshId === 'cyclone_cone_shell' && l.textureId === 'tex_vd_di_hoa_rays')).toBe(true)

    const vfx = new Ws3dVfxLayer(null)
    interface MockGhostRecord { readonly clipName: string; readonly root: THREE.Group; readonly dtCalls: number[]; readonly opacities: number[]; disposed: boolean }
    const ghostRecords: MockGhostRecord[] = []
    let stationClonesSpawned = 0
    vfx.setHeroAfterimageSpawner((clipName, tintHex): Ws3dAfterimageActorHandle => {
      if (clipName === 'skill_vd_da_ty_station') stationClonesSpawned += 1
      expect([0xfff0b5, 0xe4eaf4]).toContain(tintHex)
      const root = new THREE.Group()
      const rec: MockGhostRecord = { clipName, root, dtCalls: [], opacities: [], disposed: false }
      ghostRecords.push(rec)
      return {
        root,
        update(dtSec: number, opacity01: number): void {
          rec.dtCalls.push(dtSec)
          rec.opacities.push(opacity01)
          root.visible = opacity01 > 0.02
        },
        dispose(): void {
          rec.disposed = true
          root.parent?.remove(root)
        },
      }
    })
    const quyen = vfx.getVoDangQuyenVfxController()
    const bodyAura = vfx.getBodyAuraController()
    const debuffs = vfx.getDebuffVisualsController()
    const heroPos = DEFAULT_WS3D_COORD_MAPPER.coreToWorldXZ(1932, 1107)
    const targetPos = DEFAULT_WS3D_COORD_MAPPER.coreToWorldXZ(1990, 1107)
    const eastAimYaw = Math.PI * 0.5

    const mkEvt = (id: string, presetId: string, fromX = 1932, fromY = 1107): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: presetId, vfxPackId: null,
      x: 1990, y: 1107, fromX, fromY, rotationRad: 0, radiusPx: 120, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'earth', delayMs: 0, ttlMs: 550,
    })
    const mkEnemy = (yinLit: boolean, yangLit: boolean): WorldActorVisualState => ({
      id: 'mob_yy_1', kind: 'enemy', templateId: 'moc_nhan', displayName: 'Moc Nhan', spritePackId: 'mob_moc_nhan_za001',
      x: 1990, y: 1107, facing: 'west', pose: 'idle', alive: true, moveSpeedPxPerSec: 0, isMoving: false, isResting: false,
      hp: 90, maxHp: 100, mp: 0, maxMp: 0, ward: 0, earthArmor: 0, tier: 'normal', element: 'earth', isSelectedTarget: true,
      hitFlashRemainingMs: 0, activeSeals: [],
      activeDebuffs: yinLit || yangLit
        ? [{ debuffId: 'am_duong_an', visualKind: 'yin_yang_mark', stacks: (yinLit ? 1 : 0) + (yangLit ? 1 : 0), maxStacks: 2, yinLit, yangLit }]
        : [],
    })

    // [1A] 1.50s HL-Q5 Du Long Counter: 9 frozen-pose translucent Hero ghost snapshots + clean golden Qi-dust burst at 0.89..0.95s.
    vfx.enqueueEvents([mkEvt('q_ps', 'vd_quyen_parry_stance'), mkEvt('q_dl', 'vd_quyen_du_long_counter')])
    const duLongGhosts = ghostRecords.filter((g) => g.clipName === 'attack_vd_du_long_counter')
    expect(duLongGhosts).toHaveLength(9)
    expect(duLongGhosts[0]!.root.position.x).toBeCloseTo(heroPos.wx, 3)
    expect(duLongGhosts[0]!.root.position.z).toBeCloseTo(heroPos.wz, 3)
    expect(duLongGhosts[0]!.root.rotation.y).toBeCloseTo(eastAimYaw, 3)

    for (let i = 0; i < 4; i += 1) vfx.update(0.05, 1932, 1107, 0)
    // First ghost (delaySec=0.09, poseOffsetSec=0.09) sought 0.09s ONCE, then froze pose (dtSec=0) with translucent opacity <= 0.60!
    expect(duLongGhosts[0]!.dtCalls[0]).toBeCloseTo(0.09, 4)
    expect(duLongGhosts[0]!.dtCalls.slice(1).every((dt) => dt === 0)).toBe(true)
    expect(duLongGhosts[0]!.opacities.length).toBeGreaterThanOrEqual(2)
    expect(duLongGhosts[0]!.opacities[0]!).toBeLessThanOrEqual(0.6)

    for (let i = 0; i < 16; i += 1) vfx.update(0.05, 1932, 1107, 0)
    expect(quyen.getActiveSlots().some((s) => s.spec.textureId === 'tex_vd_di_hoa_cloud' && s.mesh.visible)).toBe(true)
    vfx.consumePresentationImpulses()

    // [1B] 1.48s HL-Q6 Du Than Counter (5 frozen-pose translucent Hero ghosts + reverse behind-target yaw + palm_shock_cone) + [2] W Di Hoa ORIG-6A sunburst rays.
    vfx.enqueueEvents([mkEvt('q_dt', 'vd_quyen_du_than_counter'), mkEvt('q_dh', 'vd_quyen_di_hoa_taunt')])
    const duThanGhosts = ghostRecords.filter((g) => g.clipName === 'attack_vd_du_than_counter')
    expect(duThanGhosts).toHaveLength(5)
    expect(duThanGhosts[0]!.root.position.x).toBeCloseTo(heroPos.wx, 3)
    expect(duThanGhosts[0]!.root.rotation.y).toBeCloseTo(eastAimYaw, 3)
    const duThanSlots = quyen.getActiveSlots().filter((s) => duThanLayers.includes(s.spec))
    expect(duThanSlots).toHaveLength(duThanLayers.length)
    for (const s of duThanSlots) expect(s.yawRad).toBeCloseTo(eastAimYaw + Math.PI, 3)

    for (let i = 0; i < 4; i += 1) {
      vfx.update(0.05, 1932, 1107, 0, {
        playerBodyAuraKind: 'di_hoa_lotus_shield', playerGroundAuraKind: 'luong_nghi_dot_ring',
        playerWard: 0, playerMaxHp: 1000, playerAlive: true, activeEnemies: [mkEnemy(true, false)],
      })
    }
    expect(duThanGhosts[0]!.dtCalls[0]).toBeCloseTo(0.03, 4)
    expect(duThanGhosts[0]!.dtCalls.slice(1).every((dt) => dt === 0)).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 30, cameraShakePx: 3.8 })
    expect(bodyAura.getActiveBodyAuraKind()).toBe('di_hoa_lotus_shield')
    expect(bodyAura.getActiveLotusPetalCount()).toBe(0)
    expect(bodyAura.getCurrentOpacity()).toBeGreaterThan(0.4)
    expect(quyen.isLuongNghiDotRingVisible()).toBe(true)
    expect(quyen.getActiveSlots().some((s) => s.spec.textureId === 'tex_vd_di_hoa_rays' && s.mesh.visible)).toBe(false)

    // Step to 0.40s: BONG #1 (durationSec=0.56) still crouched at front origin while Strike #1 palm_shock_cone fires from behind Target!
    for (let i = 0; i < 4; i += 1) vfx.update(0.05, 1932, 1107, 0, { activeEnemies: [mkEnemy(true, false)] })
    expect(duThanGhosts[0]!.disposed).toBe(false)
    expect(quyen.getActiveSlots().some((s) => s.spec.meshId === 'palm_shock_cone' && s.mesh.visible)).toBe(true)

    // Step to 0.70s: Evasive Wind Rush thrust_cone starts behind Target (+X offset along reverseAimYaw localOffset -0.85Z).
    for (let i = 0; i < 6; i += 1) vfx.update(0.05, 1932, 1107, 0, { activeEnemies: [mkEnemy(true, false)] })
    const windSlot = quyen.getActiveSlots().find((s) => s.spec.meshId === 'thrust_cone' && s.spec.delaySec === 0.64 && s.mesh.visible)
    expect(windSlot).toBeDefined()
    expect(windSlot!.mesh.position.x).toBeGreaterThan(targetPos.wx + 0.5)

    // Step to 0.85s: Twin-Palm Finisher giant parabolic palm_shock_cone visible!
    for (let i = 0; i < 3; i += 1) vfx.update(0.05, 1932, 1107, 0, { activeEnemies: [mkEnemy(true, false)] })
    expect(quyen.getActiveSlots().some((s) => s.spec.meshId === 'palm_shock_cone' && s.spec.delaySec === 0.77 && s.mesh.visible)).toBe(true)

    // Step past 1.08s into f31 arms-open sunburst -> ORIG-6A vertical golden rays visible while passive dotRing fades out during Di Hoa!
    for (let i = 0; i < 7; i += 1) {
      vfx.update(0.08, 1932, 1107, 0, {
        playerGroundAuraKind: 'luong_nghi_dot_ring', playerAlive: true, playerActiveAnimClip: 'skill_vd_di_hoa_taunt', activeEnemies: [mkEnemy(true, false)],
      })
    }
    expect(quyen.getActiveSlots().some((s) => s.spec.textureId === 'tex_vd_di_hoa_rays' && s.mesh.visible)).toBe(true)
    expect(quyen.isLuongNghiDotRingVisible()).toBe(false)

    // [3] E Yin-Yang counter marks on enemy + Yin/Yang stamps + 3.2m Yin-Yang fusion explosion.
    expect(debuffs.getYinYangMarkStateForEnemy('mob_yy_1')).toEqual({ yinVisible: true, yangVisible: false })
    const yyNode = debuffs.getYinYangMarkNodeForEnemy('mob_yy_1')!
    expect(yyNode.yinMat.blending).toBe(THREE.NormalBlending)
    expect(yyNode.yinMesh.renderOrder).toBeGreaterThanOrEqual(24)
    vfx.enqueueEvents([mkEvt('q_syin', 'vd_quyen_stamp_yin'), mkEvt('q_syang', 'vd_quyen_stamp_yang')])
    for (let i = 0; i < 2; i += 1) {
      vfx.update(0.08, 1932, 1107, 0, { activeEnemies: [mkEnemy(true, true)] })
    }
    expect(debuffs.getYinYangMarkStateForEnemy('mob_yy_1')).toEqual({ yinVisible: true, yangVisible: true })
    vfx.consumePresentationImpulses()
    vfx.enqueueEvents([mkEvt('q_det', 'vd_quyen_am_duong_nhat_no')])
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 36, cameraShakePx: 4.8 })

    // [4] R Bat Quai Luc Thap Tu Chuong: 3.75m locked Bagua array (2.65s) + 8-station blinks + 4.2m 64-palm finisher.
    vfx.enqueueEvents([mkEvt('q_r_open', 'vd_quyen_bagua_8station_open')])
    vfx.update(0.05, 1932, 1107, 0, { activeEnemies: [mkEnemy(false, false)] })
    expect(quyen.isLockedBaguaVisible()).toBe(true)
    expect(quyen.getLockedBaguaScale()).toBeCloseTo(3.75, 2)
    vfx.consumePresentationImpulses()

    for (let st = 0; st < 4; st += 1) {
      const ang = (st / 8) * Math.PI * 2
      vfx.enqueueEvents([mkEvt(`q_st_${st}`, 'vd_quyen_bagua_station_flash', 1990 + Math.cos(ang) * 68, 1107 + Math.sin(ang) * 68)])
      vfx.update(0.06, 1990 + Math.cos(ang) * 68, 1107 + Math.sin(ang) * 68, 0)
    }
    expect(stationClonesSpawned).toBe(4)
    expect(quyen.getActiveGhostCount()).toBeGreaterThanOrEqual(1)
    vfx.consumePresentationImpulses()

    vfx.enqueueEvents([mkEvt('q_r_fin', 'vd_quyen_bagua_64_finisher')])
    vfx.update(0.08, 1932, 1107, 0)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 48, cameraShakePx: 6.2 })
    vfx.dispose()
  })

  it('choreographs Vo Dang #3 Chan Vo That Tiet v2 (0..6 back-sword detach/refill, target-foot chan_vo_target_bagua, W 7-Star Big Dipper sequential sword drops, E +0.55m/+0.85m air-steps, and R 3.6m Grand Sword)', () => {
    // 0. Declarative skill contract checks: W ground_zone Seven-Star Sword Prison & R target-foot Bagua (0 Hero ground aura).
    const [autoSk, wSk, eSk, rSk] = CHAN_VO_THAT_TIET_SKILLS
    expect(autoSk!.stages).toHaveLength(6)
    expect(autoSk!.stages[0]!.contactFrame).toBe(7)
    expect(autoSk!.stages[0]!.vfx.burstKind).toBe('vd_cv_kc1_finger_launch')
    expect(wSk!.stages[0]!.targetingMode).toBe('ground_zone')
    expect(wSk!.stages[0]!.animClipOverride).toBe('skill_vd_kc6_spin_cast')
    expect(wSk!.stages[0]!.animFrames).toBe(45)
    expect(wSk!.stages[0]!.contactFrame).toBe(22)
    expect(wSk!.stages[0]!.forwardGroundOffsetPx).toBe(140)
    expect(wSk!.stages[0]!.groundZoneSpec).toMatchObject({
      zoneVisualId: 'zone_chan_vo_that_tinh',
      radiusPx: 118,
      durationSec: 2.85,
      tickIntervalSec: 0.38,
      tickPowerMultiplier: 0.24,
      breakDamagePerTick: 5,
      applySealEveryNTicks: 2,
      trapEnemiesInside: true,
      tickBurstKind: 'vd_cv_that_tinh_sword_drop',
      dotSpec: { effectId: 'dot_chan_vo_that_tinh', dpsMightRatio: 0.14, durationSec: 2.5, maxStacks: 3 },
    })
    expect(eSk!.stages[0]!.dashBackward).toBe(true)
    expect(eSk!.stages[0]!.dashDistancePx).toBe(138)
    expect(eSk!.stages[0]!.iFrameDurationSec).toBe(0.42)
    expect(rSk!.passiveBaguaTrigramArraySpec).toMatchObject({
      groundAuraKind: undefined,
      targetDebuffVisualKind: 'chan_vo_target_bagua',
      trigramCount: 8,
      payoffRadiusPx: 128,
      payoffMightMultiplier: 2.65,
      payoffBreakDamage: 38,
      mpRestoreMaxMpFraction: 0.45,
      trigramLitBurstKind: 'vd_cv_bagua_trigram_lit',
      grandSwordBurstKind: 'vd_cv_bac_dau_dai_kiem_giang',
    })

    // 1. Empty-handed Kiem Chi equipment routing & 0..6 floating back-sword halo detach + smooth refill materialization.
    expect(resolveHeroEquipmentVisuals('idle', 'sword', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', 'floating_back_swords')).toEqual({
      heroCelPose: 'combat_idle_kiem_chi', weaponVisible: false, activeModularWeaponId: null,
    })
    expect(resolveHeroEquipmentVisuals('run', 'sword', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', 'floating_back_swords')).toEqual({
      heroCelPose: 'run', weaponVisible: false, activeModularWeaponId: null,
    })

    const halo = new Ws3dFloatingSwordHalo()
    for (let i = 0; i < 4; i += 1) halo.update({ dtSec: 0.08, active: true, swordCount: 6, heroYawRad: 0.5 })
    expect(halo.isActive()).toBe(true)
    expect(halo.getVisibleSwordCount()).toBe(6)
    expect(halo.getSlotMaterializeProgress(0)).toBeCloseTo(1, 3)
    const litSlot = halo.getSwordSlots()[0]!
    expect(litSlot.material.blending).toBe(THREE.NormalBlending)
    expect(litSlot.fallbackMesh.renderOrder).toBeGreaterThanOrEqual(24)
    expect(litSlot.pivot.position.z).toBeLessThanOrEqual(-0.32)
    expect(litSlot.pivot.position.y).toBeGreaterThanOrEqual(1.1)

    // Sequential f07 launches 6 -> 5 -> ... -> 0 immediately detach outermost sword without shifting inner swords.
    const innerSlot0X = halo.getSwordSlots()[0]!.pivot.position.x
    halo.update({ dtSec: 0.016, active: true, swordCount: 5, heroYawRad: 0.5 })
    expect(halo.getVisibleSwordCount()).toBe(5)
    expect(halo.getSwordSlots()[5]!.pivot.visible).toBe(false)
    expect(halo.getSwordSlots()[0]!.pivot.position.x).toBeCloseTo(innerSlot0X, 5)
    halo.update({ dtSec: 0.016, active: true, swordCount: 0, heroYawRad: 0.5 })
    expect(halo.getVisibleSwordCount()).toBe(0)
    expect(halo.getSwordSlots().every((s) => !s.pivot.visible)).toBe(true)

    // Refilling 0 -> 6 smoothly materializes all 6 swords back behind Hero's shoulders.
    halo.update({ dtSec: 0.05, active: true, swordCount: 6, heroYawRad: 0.5 })
    expect(halo.getVisibleSwordCount()).toBe(6)
    expect(halo.getSlotMaterializeProgress(0)).toBeGreaterThan(0.15)
    expect(halo.getSlotMaterializeProgress(0)).toBeLessThan(0.85)
    for (let i = 0; i < 5; i += 1) halo.update({ dtSec: 0.08, active: true, swordCount: 6, heroYawRad: 0.5 })
    expect(halo.getSlotMaterializeProgress(5)).toBeCloseTo(1, 3)

    const mockWp2005a = new THREE.Group()
    mockWp2005a.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 1.18)))
    halo.attachModularSwordTemplate(mockWp2005a)
    expect(halo.hasModularTemplate()).toBe(true)
    halo.dispose()

    const cache = new Ws3dAssetCache({ fetchFn: async () => new Response(null, { status: 404 }) })
    const actorLayer = new Ws3dActorLayer(cache)
    const hydratedTemplates: THREE.Object3D[] = []
    actorLayer.setSpiritSwordTemplateListener((wp) => hydratedTemplates.push(wp))
    const mockSwordDiffuseTex = new THREE.Texture()
    const mockWp2005aTextured = new THREE.Group()
    mockWp2005aTextured.add(new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.18, 0.034).translate(-0.08, -0.42, 0),
      new THREE.MeshStandardMaterial({ map: mockSwordDiffuseTex }),
    ))
    actorLayer.notifySpiritSwordTemplateLoaded(mockWp2005aTextured)
    expect(hydratedTemplates).toHaveLength(1)
    expect(actorLayer.getFloatingSwordHalo().hasModularTemplate()).toBe(true)
    // Registering a listener AFTER hydration invokes immediately with stored template!
    let lateReceived: THREE.Object3D | null = null
    actorLayer.setSpiritSwordTemplateListener((wp) => { lateReceived = wp })
    expect(lateReceived).not.toBeNull()

    const baseHero: WorldActorVisualState = {
      id: 'player', kind: 'player', templateId: 'hero', spritePackId: 'vo_mon_nam_ba026',
      displayName: 'Chan Nhan', x: 1932, y: 1107, facing: 'east', aimAngleRad: 0, pose: 'idle',
      hp: 100, maxHp: 100, mp: 100, maxMp: 100, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 200, isMoving: false, isResting: false, isSelectedTarget: false,
      hitFlashRemainingMs: 0, activeSeals: [], equippedWeaponType: 'sword',
      stanceVisualMode: 'floating_back_swords', floatingSwordCount: 5,
    }
    actorLayer.update(baseHero, [], 0.2, 0, false, 0.05)
    expect(actorLayer.getPlayerRendererDiagnostic().isHeroWeaponVisible()).toBe(false)
    expect(actorLayer.getFloatingSwordHalo().getVisibleSwordCount()).toBe(5)
    actorLayer.dispose()
    cache.disposeAll()

    // 2. Procedural 3D 'flying_sword_dao' geometry (~1.2m long along Z, +Z tip).
    const bank = new Ws3dVfxAssetBank(null)
    const swordGeo = bank.getCustomMeshGeometry('flying_sword_dao')
    swordGeo.computeBoundingBox()
    expect(swordGeo.boundingBox!.max.z).toBeGreaterThan(0.8)
    expect(swordGeo.boundingBox!.max.z - swordGeo.boundingBox!.min.z).toBeCloseTo(1.2, 1)
    bank.dispose()

    // 3. Real wp2005a_sword bolts, piercing chest impact (0 waist hula-hoops!), & target-foot chan_vo_target_bagua outside W.
    const vfx = new Ws3dVfxLayer(null)
    const endY = 0.25
    vfx.setGroundHeightResolver(() => endY)
    const chanVo = vfx.getVoDangChanVoVfxController()
    const debuffs = vfx.getDebuffVisualsController()
    chanVo.attachModularSwordTemplate(mockWp2005aTextured)
    expect(chanVo.hasModularSwordTemplate()).toBe(true)

    const mkCvEvt = (id: string, presetId: string, x = 2020, y = 1107, fromX = 1932, fromY = 1107, amount?: number): SkillVfxEvent => ({
      id, kind: 'skill_burst', burstKind: presetId, vfxPackId: null,
      x, y, fromX, fromY, rotationRad: 0, radiusPx: 118, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'earth', delayMs: 0, ttlMs: 650,
      ...(amount !== undefined ? { amount } : {}),
    })
    const mkTargetBaguaEnemy = (mask: number, stacks = 1, id = 'mob_cv_target', x = 2020): WorldActorVisualState => ({
      id, kind: 'enemy', templateId: 'moc_nhan', displayName: 'Moc Nhan', spritePackId: 'mob_moc_nhan_za001',
      x, y: 1107, facing: 'west', pose: 'idle', alive: true, moveSpeedPxPerSec: 0, isMoving: false, isResting: false,
      hp: 90, maxHp: 100, mp: 0, maxMp: 0, ward: 0, earthArmor: 0, tier: 'normal', element: 'earth', isSelectedTarget: true,
      hitFlashRemainingMs: 0, activeSeals: [],
      activeDebuffs: mask > 0
        ? [{ debuffId: 'debuff_chan_vo_bagua_target', visualKind: 'chan_vo_target_bagua', stacks, maxStacks: 8, baguaLitMask: mask }]
        : [],
    })

    vfx.enqueueEvents([
      mkCvEvt('cv_lc', 'vd_cv_kc1_finger_launch'),
      mkCvEvt('cv_hit', 'vd_cv_flying_sword_hit'),
      mkCvEvt('cv_trig', 'vd_cv_bagua_trigram_lit'),
    ])
    for (let i = 0; i < 2; i += 1) {
      vfx.update(0.06, 1932, 1107, 0, {
        playerGroundAuraKind: null,
        activeEnemies: [mkTargetBaguaEnemy(0b10010101, 4)],
        activeProjectiles: [{
          projectileId: 'proj_cv_1', ownerId: 'player', skillId: 'lang_khong_luc_kiem_chi',
          x: 1965, y: 1107, vx: 720, vy: 0, rotationRad: 0, radiusPx: 18, element: 'earth',
          vfx3d: {
            presetId: 'vd_cv_flying_sword_bolt', meshKind: 'projectile_bolt', textureSlot: 'tex_vd_flying_sword_d',
            elementPalette: 'earth', hdrIntensity: 1.5, lightRadiusM: 3.2, lightColorHex: '#9cfaf0',
            hitstopMs: 0, cameraShakePx: 0, groundConform: false,
          },
        }],
      })
    }
    // Hero has NO Bagua under feet; Bagua renders strictly under target's feet when outside W.
    expect(chanVo.isBaguaArrayVisible()).toBe(false)
    expect(chanVo.getLitBaguaSectorMask()).toBe(0)
    expect(debuffs.isTargetBaguaVisibleForEnemy('mob_cv_target')).toBe(true)
    expect(debuffs.getTargetBaguaLitMaskForEnemy('mob_cv_target')).toBe(0b10010101)
    const targetBaguaNode = debuffs.getTargetBaguaNodeForEnemy('mob_cv_target')!
    expect(targetBaguaNode.root.position.y).toBeCloseTo(endY + 0.06, 3)
    expect(targetBaguaNode.baseMesh.renderOrder).toBe(24)
    expect(targetBaguaNode.baseMat.blending).toBe(THREE.NormalBlending)

    // Critique #3: directional chest-piercing sword-qi needle + tight glint; ZERO waist-high swirl/disc hula-hoops!
    const hitRings = chanVo.getActiveRingSlots()
    expect(hitRings.every((r) => r.textureId !== 'tex_tho_bagua_array')).toBe(true)
    expect(hitRings.every((r) => r.kind !== 'swirl')).toBe(true)
    expect(hitRings.filter((r) => r.kind === 'disc').every((r) => r.y <= endY + 0.1)).toBe(true)
    const pierceSlot = hitRings.find((r) => r.kind === 'pierce')!
    expect(pierceSlot).toBeDefined()
    expect(pierceSlot.textureId).toBe('tex_thrust_wind_cut')
    expect(pierceSlot.y).toBeCloseTo(endY + 1.12, 2)
    expect(pierceSlot.s0).toBeCloseTo(1.6, 2)
    expect(pierceSlot.s1).toBeCloseTo(2.4, 2)
    expect(pierceSlot.durationSec).toBeCloseTo(0.18, 2)
    const hitGlint = hitRings.find((r) => r.kind === 'billboard' && Math.abs(r.y - (endY + 1.12)) < 0.02)!
    expect(hitGlint).toBeDefined()
    expect(hitGlint.s0).toBeCloseTo(0.42, 2)
    expect(hitGlint.s1).toBeCloseTo(0.85, 2)
    expect(hitRings.some((r) => r.textureId === 'tex_vd_luu_van_ribbon')).toBe(true)

    expect(vfx.getVfxStats().activeProjectileCount).toBe(1)
    const bolt = chanVo.getActiveSwordBolts()[0]!
    expect(bolt.swordMat.blending).toBe(THREE.NormalBlending)
    expect(bolt.modularClone).not.toBeNull()
    expect(bolt.swordMesh.visible).toBe(false)
    expect(bolt.clonedMaterials[0]?.map).toBe(mockSwordDiffuseTex)
    expect(bolt.clonedMaterials[0]?.color.getHex()).toBe(0xeafffc)
    expect(bolt.group.scale.x).toBeCloseTo(1.15, 2)
    expect(bolt.group.rotation.y).toBeCloseTo(Math.PI * 0.5, 3)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 10, cameraShakePx: 1.4 })

    // 4. [2] W Pure 7-Star Big Dipper: skips tex_tho_bagua_array ground decal & suppresses overlapping chan_vo_target_bagua!
    const thatTinhZone = {
      zoneId: 'gz_cv_w', ownerId: 'player', skillId: 'chan_vo_that_tinh_tran', zoneVisualId: 'zone_chan_vo_that_tinh',
      element: 'earth' as const, x: 2020, y: 1107, radiusPx: 118, remainingSec: 2.85, durationSec: 2.85,
    }
    vfx.enqueueEvents([mkCvEvt('cv_w_open', 'vd_cv_kc6_sky_swords')])
    vfx.update(0.08, 1932, 1107, 0, {
      activeProjectiles: [],
      activeGroundZones: [thatTinhZone],
      activeEnemies: [
        mkTargetBaguaEnemy(0b11111111, 8, 'mob_cv_target', 2020),
        mkTargetBaguaEnemy(0b00001111, 4, 'mob_cv_outside', 1720),
      ],
    })
    expect(vfx.getVfxStats().activeGroundZoneCount).toBe(0)
    expect(chanVo.isBigDipperZoneVisible()).toBe(true)
    expect(chanVo.getBigDipperRadiusM()).toBeCloseTo(118 / 46, 2)
    expect(chanVo.getBigDipperOuterOpacity()).toBeLessThanOrEqual(0.65)
    expect(chanVo.getBigDipperLinks()).toHaveLength(7)
    expect(chanVo.getBigDipperLinks()[0]!.mesh.renderOrder).toBe(25)
    expect(chanVo.getBigDipperStars()).toHaveLength(7)
    expect(chanVo.getBigDipperStars()[0]!.mesh.scale.x).toBeGreaterThan(0.78)
    expect(chanVo.getActivePlungeSwords()).toHaveLength(0)
    // Inside Big Dipper -> 0% Bagua ring overlap; Outside Big Dipper -> Bagua ring stays visible!
    expect(debuffs.isTargetBaguaVisibleForEnemy('mob_cv_target')).toBe(false)
    expect(debuffs.getTargetBaguaLitMaskForEnemy('mob_cv_target')).toBe(0)
    expect(debuffs.isTargetBaguaVisibleForEnemy('mob_cv_outside')).toBe(true)

    const zoneWorld = DEFAULT_WS3D_COORD_MAPPER.coreToWorldXZ(2020, 1107)
    for (let tick = 1; tick <= 7; tick += 1) {
      vfx.enqueueEvents([mkCvEvt(`cv_w_drop_${tick}`, 'vd_cv_that_tinh_sword_drop', 2020, 1107, 1932, 1107, tick)])
      // Mid-descent (0.06s < 0.14s): newest real wp2005a_sword is plunging tip-down high above ground!
      vfx.update(0.06, 1932, 1107, 0)
      const activeMid = chanVo.getActivePlungeSwords().filter((s) => s.mode === 'that_tinh')
      expect(activeMid).toHaveLength(tick)
      const newest = activeMid.find((s) => s.starIndex === tick - 1)!
      expect(newest.scale).toBeCloseTo(1.65, 2)
      expect(newest.plantedYOffset).toBeCloseTo(0.72, 2)
      expect(newest.modularClone).not.toBeNull()
      expect(newest.mesh.visible).toBe(false)
      expect(newest.clonedMaterials[0]?.map).toBe(mockSwordDiffuseTex)
      expect(newest.pivot.position.y).toBeGreaterThan(endY + 3.5)
      // Complete 0.14s descent + step toward next 0.38s tick -> sword plants upright at endY + 0.72m on Star #(tick-1)!
      for (let s = 0; s < 4; s += 1) vfx.update(0.08, 1932, 1107, 0)
      const [ox, oz] = BIG_DIPPER_STAR_OFFSETS_XZ[tick - 1]!
      expect(newest.pivot.position.x).toBeCloseTo(zoneWorld.wx + ox, 2)
      expect(newest.pivot.position.z).toBeCloseTo(zoneWorld.wz + oz, 2)
      expect(newest.pivot.position.y).toBeCloseTo(endY + 0.72, 2)
      expect(newest.auraMat.opacity).toBeLessThanOrEqual(0.38)
      expect(chanVo.getBigDipperStars()[tick - 1]!.mesh.scale.x).toBeGreaterThan(1.15)
      expect(chanVo.getActivePlungeSwords().filter((s) => s.mode === 'that_tinh')).toHaveLength(tick)
    }
    expect(chanVo.getBigDipperLitStarMask()).toBe(0b1111111)
    vfx.consumePresentationImpulses()
    // Advance past 2.85s zone lifetime -> all 7 planted Big Dipper swords dissolve cleanly.
    for (let i = 0; i < 10; i += 1) vfx.update(0.1, 1932, 1107, 0, { activeGroundZones: [], activeEnemies: [mkTargetBaguaEnemy(0)] })
    expect(chanVo.getActivePlungeSwords()).toHaveLength(0)
    expect(debuffs.isTargetBaguaVisibleForEnemy('mob_cv_target')).toBe(false)

    // 5. [3] E Dap Hac Trich Tinh: 2 elevated horizontal mid-air wind-step rings (+0.55m at t=0.08s, +0.85m at t=0.34s) + crane ribbons.
    vfx.enqueueEvents([mkCvEvt('cv_e', 'vd_cv_dap_hac_airstep', 1790, 1107, 1932, 1107)])
    vfx.update(0.1, 1790, 1107, 0)
    const ringsTakeoff = chanVo.getActiveRingSlots()
    expect(ringsTakeoff.some((r) => r.mesh.visible && r.textureId === 'tex_vd_airflow_ring' && Math.abs(r.y - (endY + 0.55)) < 0.02)).toBe(true)
    expect(ringsTakeoff.some((r) => r.mesh.visible && Math.abs(r.y - (endY + 0.85)) < 0.02)).toBe(false)
    expect(ringsTakeoff.some((r) => r.kind === 'ribbon' && r.mesh.visible && r.textureId === 'tex_vd_luu_van_ribbon')).toBe(true)
    for (let i = 0; i < 3; i += 1) vfx.update(0.09, 1790, 1107, 0)
    expect(chanVo.getActiveRingSlots().some((r) => r.mesh.visible && r.textureId === 'tex_vd_airflow_ring' && Math.abs(r.y - (endY + 0.85)) < 0.02)).toBe(true)
    for (let i = 0; i < 5; i += 1) vfx.update(0.1, 1790, 1107, 0)

    // 6. [4] R 8/8 Payoff vd_cv_bac_dau_dai_kiem_giang: majestic 3.1x warm golden-jade (0xfff2b8) real wp2005a_sword + sky-cleave beam!
    vfx.enqueueEvents([mkCvEvt('cv_r1', 'vd_cv_bac_dau_dai_kiem_giang', 2020, 1107, 1790, 1107)])
    vfx.update(0.08, 1790, 1107, 0)
    const rSwords = chanVo.getActivePlungeSwords()
    expect(rSwords).toHaveLength(1)
    const grandSword = rSwords[0]!
    expect(grandSword.mode).toBe('grand_sword')
    expect(grandSword.scale).toBeCloseTo(3.1, 2)
    expect(grandSword.plantedYOffset).toBeCloseTo(1.38, 2)
    expect(grandSword.clonedMaterials[0]?.map).toBe(mockSwordDiffuseTex)
    expect(grandSword.clonedMaterials[0]?.color.getHex()).toBe(0xfff2b8)
    expect(grandSword.pivot.position.y).toBeGreaterThan(endY + 5.5)
    for (let i = 0; i < 2; i += 1) vfx.update(0.09, 1790, 1107, 0)
    expect(grandSword.pivot.position.y).toBeCloseTo(endY + 1.38, 2)
    expect(chanVo.getActiveRingSlots().some((r) => r.kind === 'sky_beam')).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 46, cameraShakePx: 6 })
    mockSwordDiffuseTex.dispose()
    vfx.dispose()
  })
})

