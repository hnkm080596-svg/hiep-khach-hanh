// Unit tests for native 3D VFX asset bank, terrain-conforming ground decals, SubUV math, zero-GC pools, and hitstop isolation.
// @vitest-environment jsdom

import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SkillVfxEvent, WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { paintEnemyHud, resolveCombatCalloutStyle } from './ws3dActorCanvas'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dHostInputController } from './ws3dHostInput'
import { DEFAULT_WS3D_COORD_MAPPER } from './ws3dProtoSchema'
import { computeSubUvOffset, Ws3dVfxAssetBank, WS3D_VFX_MESH_KINDS } from './ws3dVfxAssetBank'
import { conformDecalGeometryToHeightfield, resolveGroundZoneTextureSlot, Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dVfxPools } from './ws3dVfxPools'
import { SABER_PRESET_LAYERS } from './ws3dVfxShaolinSaberRecipes'
import { VIDA_STAFF_PRESET_LAYERS } from './ws3dVfxShaolinStaffRecipes'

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

  it('renders wrong_weapon callout and layered Da Cau Quyen 3-hit punch VFX (jab flash, hook ink, finisher crater)', () => {
    const style = resolveCombatCalloutStyle('wrong_weapon', 'combat.callout.wrongWeapon')
    expect(style?.label).toBe('Binh khí không phù hợp!')
    expect(style?.color).toBe('#ff7a5c')

    const vfx = new Ws3dVfxLayer(null)
    vfx.enqueueEvents([
      {
        id: 'vfx_wrong_weapon', kind: 'floating_text', burstKind: 'wrong_weapon', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 20, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical',
        labelText: 'combat.callout.wrongWeapon', delayMs: 0, ttlMs: 650,
      },
      {
        id: 'vfx_dcq_1', kind: 'skill_burst', burstKind: 'melee_slash', vfxPackId: null,
        x: 1932, y: 1107, rotationRad: 0, radiusPx: 76, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 320,
        vfx3d: {
          presetId: 'da_cau_jab', meshKind: 'thrust_cone', textureSlot: 'tex_slash_daoguang_ribbon',
          elementPalette: 'physical', hdrIntensity: 1.75, lightRadiusM: 2.2, lightColorHex: '#ffe6b3',
          hitstopMs: 0, cameraShakePx: 0, groundConform: false,
        },
      },
    ])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0 })
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(2)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
    // VFX-DCQ-01 regression: compact jab spark & tex_hit_flash_burst fade cleanly within 0.14s with <= 1.35 HDR.
    const jabPools = (vfx as unknown as { pools: { meshPool: Array<{ active: boolean; textureSlot: string; scaleM: number; hdrIntensity: number; ttlSec: number }> } }).pools
    const jabSpark = jabPools.meshPool.find((s) => s.active && s.textureSlot === 'tex_hit_spark_cross')
    expect(jabSpark).toBeDefined()
    expect(jabSpark!.scaleM).toBeGreaterThanOrEqual(0.35)
    expect(jabSpark!.scaleM).toBeLessThanOrEqual(0.55)
    expect(jabSpark!.hdrIntensity).toBeLessThanOrEqual(1.35)
    expect(jabSpark!.ttlSec).toBeLessThanOrEqual(0.14)

    vfx.enqueueEvents([{
      id: 'vfx_dcq_2', kind: 'skill_burst', burstKind: 'melee_slash', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0.2, radiusPx: 80, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 360,
      vfx3d: {
        presetId: 'da_cau_hook', meshKind: 'slash_arc_wide', textureSlot: 'tex_thrust_wind_cut',
        elementPalette: 'physical', hdrIntensity: 1.95, lightRadiusM: 2.6, lightColorHex: '#f5e2c0',
        hitstopMs: 0, cameraShakePx: 1.2, groundConform: false,
      },
    }])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0 })
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(4)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 1.2 })

    vfx.enqueueEvents([{
      id: 'vfx_dcq_3', kind: 'skill_burst', burstKind: 'melee_slash', vfxPackId: null,
      x: 1932, y: 1107, rotationRad: 0.4, radiusPx: 92, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 440,
      vfx3d: {
        presetId: 'da_cau_finisher', meshKind: 'shockwave_ring', textureSlot: 'tex_tho_quake_shockwave',
        elementPalette: 'physical', hdrIntensity: 2.25, lightRadiusM: 4.0, lightColorHex: '#ffcf7a',
        hitstopMs: 30, cameraShakePx: 2.5, groundConform: true, subUvRows: 8, subUvCols: 8,
      },
    }])
    vfx.update(0.016, 1932, 1107, 0, { nightFactor: 0 })
    // 2 jab meshes + 2 hook meshes + 1 finisher shockwave + 2 finisher ground decals (shockwave + crater) = 7.
    expect(vfx.getVfxStats().activeMeshFxCount).toBe(7)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 30, cameraShakePx: 2.5 })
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

    // [1] Exact #736/#737 240-FPS blade-locked clamped golden crescent sweeps (endYawRad + localOffset, 0 behind-back spin) + blistering Phach Tuyet flurries.
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.rotSpeedRad).toBeGreaterThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.rotSpeedRad).toBeLessThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.rotSpeedRad).toBeGreaterThan(0)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.endYawRad).toBeGreaterThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.startYawRad!)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.endYawRad).toBeLessThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.startYawRad!)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.endYawRad).toBeGreaterThan(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.startYawRad!)
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.localOffset).toBeDefined()
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.meshId).toBe('golden_crescent_blade')
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_2![0]!.meshId).toBe('golden_crescent_blade')
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_3![0]!.meshId).toBe('golden_crescent_blade')
    expect(SABER_PRESET_LAYERS.nm_tu_bi_slash_1![0]!.blendMode).toBe('alpha')
    expect(SABER_PRESET_LAYERS.nm_phach_tuyet_1![0]!.meshId).toBe('golden_crescent_blade')
    expect(SABER_PRESET_LAYERS.nm_phach_tuyet_1![0]!.blendMode).toBe('alpha')
    expect(SABER_PRESET_LAYERS.nm_phach_tuyet_1![0]!.durationSec).toBeLessThanOrEqual(0.2)
    expect(SABER_PRESET_LAYERS.nm_bat_phuong_melee_cleave![0]!.meshId).toBe('golden_crescent_blade')
    expect(SABER_PRESET_LAYERS.nm_bat_phuong_melee_cleave![0]!.blendMode).toBe('alpha')
    expect(SABER_PRESET_LAYERS.nm_bat_phuong_melee_cleave![0]!.endYawRad).toBeLessThan(SABER_PRESET_LAYERS.nm_bat_phuong_melee_cleave![0]!.startYawRad!)
    vfx.enqueueEvents([mkEvt('nm_1', 'nm_tu_bi_slash_1'), mkEvt('nm_2', 'nm_tu_bi_slash_2'), mkEvt('nm_3', 'nm_tu_bi_slash_3')])
    for (let i = 0; i < 4; i += 1) vfx.update(0.08, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 24, cameraShakePx: 2.8 })
    vfx.enqueueEvents([mkEvt('nm_pt3', 'nm_phach_tuyet_3')])
    vfx.update(0.05, 1932, 1107, 0, { nightFactor: 0.2 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 26, cameraShakePx: 3.5 })

    // [2] Normal W single L->R draw-slash melee cleave + horizontal golden crescent wave (0 orange orb, #729/#736)!
    vfx.enqueueEvents([mkEvt('nm_bp_melee', 'nm_bat_phuong_melee_cleave'), mkEvt('nm_bp', 'nm_bat_phuong_wave')])
    for (let i = 0; i < 3; i += 1) {
      vfx.update(0.1, 1932, 1107, 0, {
        nightFactor: 0.2,
        activeProjectiles: [{
          projectileId: 'proj_nm_wave', ownerId: 'player', skillId: 'nhien_moc_dao_khi',
          x: 1960, y: 1107, vx: 360, vy: 0, rotationRad: 0, radiusPx: 54, element: 'fire',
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
    expect(projSlot?.boltMesh.material).toBeInstanceOf(THREE.ShaderMaterial)
    expect((projSlot?.boltMesh.material as THREE.ShaderMaterial).blending).toBe(THREE.NormalBlending)
    expect(projSlot?.boltMesh.scale.x).toBeCloseTo(2.35, 2)
    expect(projSlot?.boltMesh.scale.z).toBeCloseTo(2.25, 2)
    expect(projSlot?.boltMesh.rotation.z).toBe(0)
    expect(projSlot?.glowSprite.visible).toBe(false)
    expect(projSlot?.trailMesh.visible).toBe(false)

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
          x: 1990, y: 1107, vx: 420, vy: 0, rotationRad: 0, radiusPx: 34, element: 'fire',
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
    expect(vertSlot?.group.position.y).toBeCloseTo(1.25, 2)
    expect(vertSlot?.glowSprite.visible).toBe(false)
    expect(vertSlot?.trailMesh.visible).toBe(false)

    // [3] Tu Bi Nhat Thiem (#715 Fix #1): STRICT ZERO-OVERLAP 4-BEAT TIMELINE (Vanish 0..0.24s -> Slash 1 0.26..0.52s -> Slash 2 0.58..0.84s -> Reappear 1.00s -> Detonate +0.25s)!
    vfx.enqueueEvents([mkEvt('nm_nt_1', 'nm_nhat_thiem_x_cross')])
    expect(vfx.isHeroVisualVanished()).toBe(true)
    expect(saberVfx.getAfterimageController().getActivePassCount()).toBe(3)
    expect(saberVfx.getAfterimageController().getSuspendedArmCount()).toBe(2)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.5 })
    const arms = (saberVfx.getAfterimageController() as unknown as {
      suspendedArms: Array<{ group: THREE.Group; glowMat: THREE.ShaderMaterial }>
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

    // Beat 4 reappear (1.00s): restores Hero visibility with reappear flash burst and detonates X + cleave after +0.25s!
    vfx.enqueueEvents([mkEvt('nm_nt_2', 'nm_nhat_thiem_detonate')])
    expect(vfx.isHeroVisualVanished()).toBe(false)
    for (let i = 0; i < 3; i += 1) vfx.update(0.1, 1960, 1107, 0, { nightFactor: 0.3, playerActiveAnimClip: 'skill_nm_nhat_thiem_reappear' })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 36, cameraShakePx: 4.5 })

    // Beat 5 return-to-origin blink VFX (#736 Fix #5): golden flash-ring + embers at BOTH departure (fromX/fromY) & arrival (x/y)!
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

    // [4] Tu Bi Phap Tuong (#726 Fix #3 & #4): rotating Swastika ground aura + 5-petal golden Lotus debuff blooming 1..5 petals on enemies!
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
    // Reaching 5 stacks triggers 0.75s Radiant Bloom-Detonation (petals lift upward & scatter outward) -> petals vanish into persistent Kim Sat seal (#736 Fix #4)!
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
    expect(Math.abs(ptRig.root.rotation.y)).toBeLessThanOrEqual(0.25)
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
})
