// Unit tests for Slice D: ALL 4 [Space] Than Phap HD-2D Pixel Flipbooks + Grounded Rig2D Afterimages,
// 3-layer Nhat Vi Do Giang timing sync (~0.25-0.32s), Kim Nhan Cong 0.67s leap trim,
// strict zero-boot lazy loading, and dormant [Q] active-parry / basic_dao_arc shim purge.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildFallbackPlayerAssembledStats } from '@/core/combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '@/core/contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import type { SkillVfxEvent, WorldActorVisualState, WorldEnemySpawnSpec } from '@/core/contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { createDefaultSectSlice } from '@/core/sect/MartialSectSystem'
import { registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { COMBAT_BREAK_TUNING_CONFIG } from '@/core/world-combat/CombatBreakTuningConfig'
import { WorldCombatRuntime } from '@/core/world-combat/WorldCombatRuntime'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '@/data/martial-arts/voMonBasicKit'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { resolveCombatCalloutStyle } from './ws3dActorCanvas'
import { LEAP_ARC_SPEC_BY_CLIP, Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { createHeroAgileMotionState, stepHeroAgileVisualPos } from './ws3dHeroAgileMotion'
import { isHeroSheetCombatActionClip } from './ws3dHeroSheetResolver'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxDecalManager } from './ws3dVfxDecals'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dVfxPools } from './ws3dVfxPools'
import { SHAOLIN_VAN_PHAT_LAND_DELAY_SEC } from './ws3dVfxShaolinBursts'
import { Ws3dShaolinVfxController } from './ws3dVfxShaolinPresets'
import { Ws3dVoDangVfxController } from './ws3dVfxVoDangPresets'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeAgileEvt(
  id: string,
  presetId: string,
  element: SkillVfxEvent['element'] = 'physical',
  overrides: Partial<SkillVfxEvent> = {},
): SkillVfxEvent {
  return {
    id,
    kind: 'skill_burst',
    burstKind: presetId,
    vfxPackId: null,
    fromX: 500,
    fromY: 500,
    x: 660,
    y: 500,
    rotationRad: 0,
    radiusPx: 53,
    worldScale: 0.9,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element,
    delayMs: 0,
    ttlMs: 420,
    vfx3d: {
      presetId,
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_kim_swastika',
      elementPalette: element,
      hdrIntensity: 1.0,
      lightRadiusM: 3.4,
      lightColorHex: '#ffd464',
      hitstopMs: 0,
      cameraShakePx: 0,
      groundConform: true,
    },
    ...overrides,
  }
}

function makeTestHero(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'hero',
    spritePackId: 'hero_mortal_auth',
    displayName: 'Hero',
    x: 500,
    y: 500,
    facing: 'east',
    pose: 'attack',
    hp: 500,
    maxHp: 500,
    mp: 120,
    maxMp: 120,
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
    ...overrides,
  }
}

describe('Slice D: Than Phap HD-2D Flipbooks, Leap Sync & Dormant Parry Purge', () => {
  it('enforces strict zero-boot lazy loading (preCastThanPhapSheets === 0) and lazy-loads each skill on first cast', async () => {
    const requestedImages: string[] = []
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: 'slice_d_test',
      fetchFn: vi.fn(async () => ({
        ok: true,
        json: async () => ({ schemaVersion: '1.0.0-hd2d-fx', count: 0, effects: [] }),
      })) as unknown as typeof fetch,
      loadImageFn: vi.fn(async (url: string) => {
        requestedImages.push(url)
        return { naturalWidth: 384, naturalHeight: 192 } as HTMLImageElement
      }),
    })

    const vfx = new Ws3dVfxLayer(cache)
    await new Promise((r) => setTimeout(r, 25))

    const bootThanPhapLoads = requestedImages.filter((u) => u.includes('/tp_') || u.includes('langba'))
    expect(bootThanPhapLoads).toHaveLength(0)

    vfx.enqueueEvents([makeAgileEvt('lazy_knc', 'tp_kim_nhan_feather_burst')])
    await new Promise((r) => setTimeout(r, 25))
    expect(requestedImages.some((u) => u.includes('tp_kim_nhan_feather_burst.webp'))).toBe(true)
    expect(requestedImages.some((u) => u.includes('tp_kim_nhan_takeoff.webp'))).toBe(false)
    expect(requestedImages.some((u) => u.includes('tp_nhat_vi_'))).toBe(false)
    expect(requestedImages.some((u) => u.includes('tp_the_van_'))).toBe(false)
    expect(requestedImages.some((u) => u.includes('tp_lang_ba_'))).toBe(false)

    vfx.update(0.05, 500, 500, 0, { playerLangBaStanceActive: false, playerLangBaPalaceRadiusM: 1.2 })
    await new Promise((r) => setTimeout(r, 25))
    expect(requestedImages.some((u) => u.includes('tp_lang_ba_cuu_cung_flow.webp'))).toBe(false)

    vfx.enqueueEvents([makeAgileEvt('lazy_lb_stance', 'lang_ba_cuu_cung_stance')])
    vfx.update(0.05, 500, 500, 0, { playerLangBaStanceActive: true, playerLangBaPalaceRadiusM: 1.2 })
    await new Promise((r) => setTimeout(r, 25))
    expect(requestedImages.some((u) => u.includes('tp_lang_ba_cuu_cung_flow.webp'))).toBe(true)

    vfx.dispose()
    cache.disposeAll()
  })

  it('routes ALL 4 [Space] Than Phap 100% through HD-2D flipbooks + grounded Rig2D afterimages with ZERO legacy 3D ribbons/decals', () => {
    const vfx = new Ws3dVfxLayer(null)
    const slopeGround = (wx: number, wz: number): number => 1.2 + wx * 0.08 + wz * 0.04
    vfx.setGroundHeightResolver(slopeGround)

    const spawnedGhosts: Array<{ clip: string; tint: number; posY: number; expectedGroundY: number }> = []
    vfx.setHeroAfterimageSpawner((clip, tintHex) => {
      const root = new THREE.Group()
      const entry = { clip, tint: tintHex, posY: Number.NaN, expectedGroundY: Number.NaN }
      spawnedGhosts.push(entry)
      return {
        root,
        update: () => {
          entry.posY = root.position.y
          entry.expectedGroundY = slopeGround(root.position.x, root.position.z)
        },
        dispose: () => {
          root.parent?.remove(root)
        },
      }
    })

    const internal = vfx as unknown as {
      pools: { meshPool: Array<{ active: boolean; textureSlot: string }>; billboardPool: Array<{ active: boolean }> }
      decals: { burstPool: Array<{ active: boolean; textureSlot: string }> }
    }
    const tpCtrl = vfx.getBasicAndAgileVfxController().getThanPhapController()
    const tpPool = tpCtrl.getFlipbookPool()
    const footAura = tpCtrl.getFootAuraController()

    // Idle before [Space]: ZERO underfoot Than Phap aura!
    vfx.update(0.05, 500, 500, 0, { nightFactor: 0.9, playerLangBaStanceActive: false })
    expect(footAura.isActive()).toBe(false)
    expect(tpCtrl.getCuuCungController().isActive()).toBe(false)

    // 1) Kim Nhan Cong: feather burst at cast origin + active-only kim_nhan wind-feather foot ring tracking airborne leap!
    vfx.enqueueEvents([makeAgileEvt('tp_knc', 'tp_kim_nhan_feather_burst', 'earth')])
    vfx.update(0.10, 500, 500, 0, { nightFactor: 0.9, playerFootY: 2.38 })
    expect(footAura.isActive()).toBe(true)
    expect(footAura.getActiveStyle()).toBe('kim_nhan')
    expect(footAura.getMesh().position.y).toBeCloseTo(2.38, 2)
    expect(footAura.getShaderMaterial().toneMapped).toBe(false)
    const kncSlots = tpPool.getActiveSlots()
    expect(kncSlots).toHaveLength(1)
    expect(kncSlots[0]!.fxId).toBe('combat/tp-kim-nhan-feather-burst')
    expect(kncSlots[0]!.wx).toBeCloseTo(500 / 46, 2)
    expect(kncSlots[0]!.wy).toBeCloseTo(slopeGround(500 / 46, 500 / 28.52) + 0.72, 2)
    expect(spawnedGhosts).toHaveLength(0)
    expect(internal.pools.meshPool.filter((m) => m.active)).toHaveLength(0)
    expect(internal.decals.burstPool.filter((d) => d.active)).toHaveLength(0)
    for (let i = 0; i < 15; i += 1) vfx.update(0.1, 660, 500, 0, { nightFactor: 0.9 })
    expect(footAura.isActive()).toBe(false)

    // 2) Nhat Vi Do Giang: active-only nhat_vi jade-lotus water foot ring + skim trail ripples + 0.25s landing splash.
    spawnedGhosts.length = 0
    vfx.consumePresentationImpulses()
    vfx.enqueueEvents([makeAgileEvt('tp_nvdg', 'tp_nhat_vi_water_step', 'water')])
    vfx.update(0.10, 500, 500, 0, { nightFactor: 0.9 })
    expect(footAura.isActive()).toBe(true)
    expect(footAura.getActiveStyle()).toBe('nhat_vi')
    expect(tpPool.getActiveSlots().some((s) => s.fxId === 'combat/tp-nhat-vi-water-ripple' && s.usesTerrainGeo)).toBe(true)
    expect(tpPool.getActiveSlots().some((s) => s.fxId === 'combat/tp-nhat-vi-water-splash' && s.orientation === 'billboard')).toBe(true)
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 0, cameraShakePx: 0 })
    vfx.update(0.10, 580, 500, 0, { nightFactor: 0.9 })
    vfx.update(0.08, 660, 500, 0, { nightFactor: 0.9 })
    expect(vfx.consumePresentationImpulses()).toEqual({ hitstopMs: 18, cameraShakePx: 2.2 })
    expect(spawnedGhosts.filter((g) => g.clip === 'agile_dash')).toHaveLength(3)
    expect(internal.pools.meshPool.filter((m) => m.active)).toHaveLength(0)
    expect(internal.decals.burstPool.filter((d) => d.active)).toHaveLength(0)
    for (let i = 0; i < 12; i += 1) vfx.update(0.1, 660, 500, 0, { nightFactor: 0.9 })
    expect(footAura.isActive()).toBe(false)

    // 3) The Van Tung: active-only the_van Daoist cloud-Taiji foot ring midair + kick-off cloud-step pad + ink-azure afterimage.
    spawnedGhosts.length = 0
    vfx.enqueueEvents([makeAgileEvt('tp_tvt', 'tp_the_van_cloud_step', 'water', { amount: 1.05 })])
    vfx.update(0.10, 580, 500, 0, { nightFactor: 0.9, playerFootY: 3.12 })
    expect(footAura.isActive()).toBe(true)
    expect(footAura.getActiveStyle()).toBe('the_van')
    expect(footAura.getMesh().position.y).toBeCloseTo(3.12, 2)
    expect(footAura.getLastRadiusM()).toBeCloseTo(1.32, 2)
    const tvSlots = tpPool.getActiveSlots()
    const cloudPad = tvSlots.find((s) => s.fxId === 'combat/tp-the-van-cloud-pad')
    expect(cloudPad).toBeDefined()
    expect(cloudPad!.orientation).toBe('ground_flat')
    expect(cloudPad!.wy).toBeCloseTo(slopeGround(500 / 46, 500 / 28.52) + 1.05, 2)
    expect(vfx.getVoDangVfxController().getActiveCount()).toBe(0)
    expect(spawnedGhosts.filter((g) => g.clip === 'khinh_cong_leap')).toHaveLength(1)
    for (let i = 0; i < 12; i += 1) vfx.update(0.1, 660, 500, 0, { nightFactor: 0.9 })
    expect(footAura.isActive()).toBe(false)

    // 4) Lang Ba Vi Bo: persistent underfoot Cuu Cung Do (1.2m radius -> 2.4m diam), expands to 2.4m radius (4.8m diam) on Bac Minh fusion, and tracks airborne foot Y!
    spawnedGhosts.length = 0
    vfx.enqueueEvents([makeAgileEvt('tp_lbvb_stance', 'lang_ba_cuu_cung_stance', 'water')])
    for (let f = 0; f < 16; f += 1) {
      vfx.update(0.10, 600, 500, 0, { nightFactor: 0.9, playerLangBaStanceActive: true, playerLangBaPalaceRadiusM: 1.2 })
    }
    const cuuCung = tpCtrl.getCuuCungController()
    expect(cuuCung.isActive()).toBe(true)
    expect(cuuCung.getMesh().visible).toBe(true)
    expect(cuuCung.getLastRadiusM()).toBeCloseTo(1.2, 2)
    expect(cuuCung.getLastDiameterM()).toBeCloseTo(2.4, 2)
    const ccMat = cuuCung.getShaderMaterial()
    expect(ccMat.toneMapped).toBe(false)
    expect(ccMat.uniforms.uTime).toBeDefined()
    expect(ccMat.uniforms.uFusion01!.value).toBe(0)
    expect(ccMat.fragmentShader).toContain('vec3(0.004, 0.006, 0.009)')
    expect(ccMat.fragmentShader).not.toContain('tonemapping_fragment')
    expect(ccMat.fragmentShader).not.toContain('colorspace_fragment')

    // Fused with Bac Minh while jumping midair -> expands to 2.4m radius (4.8m diam) and rises with playerFootY!
    const baseSlopeY = slopeGround(600 / 46, 500 / 28.52)
    vfx.enqueueEvents([makeAgileEvt('tp_lbvb_dodge', 'lang_ba_micro_sidestep', 'water', { amount: 0.78 })])
    vfx.update(0.10, 600, 500, 0, {
      nightFactor: 0.9,
      playerLangBaStanceActive: true,
      playerLangBaPalaceRadiusM: 2.4,
      playerLangBaFusionActive: true,
      heroGroundY: baseSlopeY,
      playerFootY: baseSlopeY + 1.15,
    })
    expect(cuuCung.isActive()).toBe(true)
    expect(cuuCung.getMesh().visible).toBe(true)
    expect(cuuCung.getLastRadiusM()).toBeCloseTo(2.4, 2)
    expect(cuuCung.getLastDiameterM()).toBeCloseTo(4.8, 2)
    expect(cuuCung.getMesh().position.y).toBeCloseTo(baseSlopeY + 1.15, 2)
    expect(ccMat.uniforms.uFusion01!.value).toBe(1)
    const lbSlots = tpPool.getActiveSlots()
    expect(lbSlots.some((s) => s.fxId === 'combat/tp-nhat-vi-water-ripple' && s.monochrome && s.mat.uniforms.uMono!.value === 1)).toBe(true)
    expect(spawnedGhosts).toHaveLength(1)
    expect(spawnedGhosts[0]!.clip).toBe('skill_vd_luu_van_dash')
    expect(internal.decals.burstPool.filter((d) => d.active && d.textureSlot === 'tex_vd_bagua_8trigram')).toHaveLength(0)

    // Toggle OFF immediately hides Cuu Cung Do!
    vfx.update(0.05, 600, 500, 0, { nightFactor: 0.9, playerLangBaStanceActive: false })
    expect(tpCtrl.getCuuCungController().isActive()).toBe(false)
    expect(tpCtrl.getCuuCungController().getMesh().visible).toBe(false)

    // Bloom-safety guard: every flipbook keeps hdr <= 0.96 & toneMapped = false!
    for (const slot of lbSlots) {
      expect(slot.hdr).toBeLessThanOrEqual(0.96)
      expect(slot.mat.toneMapped).toBe(false)
    }

    vfx.dispose()
  })

  it('synchronizes Nhat Vi Do Giang water-skim (0.25s/0.06m) and tightens Kim Nhan Cong leap arc to 0.34s/0.42m', () => {
    const nhatViSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('tl_nhat_vi_do_giang')!
    const nhatViStage = nhatViSpec.stages[0]!
    expect(nhatViStage.animClipOverride).toBe('skill_vd_luu_van_dash')
    expect(nhatViStage.animTimeScaleOverride).toBeCloseTo(2.5, 2)
    const coreContactSec = nhatViStage.contactFrame / nhatViStage.animFps
    const actorSkimSec = LEAP_ARC_SPEC_BY_CLIP.skill_vd_luu_van_dash!.landSec
    const vfxLandSec = SHAOLIN_VAN_PHAT_LAND_DELAY_SEC

    expect(coreContactSec).toBeCloseTo(0.25, 2)
    expect(actorSkimSec).toBeCloseTo(0.25, 2)
    expect(LEAP_ARC_SPEC_BY_CLIP.skill_vd_luu_van_dash!.peakHeightM).toBeCloseTo(0.06, 3)
    expect(Math.abs(actorSkimSec - vfxLandSec)).toBeLessThanOrEqual(0.035)

    // Kim Nhan Cong leap arc tightened to 0.34s / 0.42m apex, paced at 2.574x animTimeScale!
    expect(LEAP_ARC_SPEC_BY_CLIP.skill_vd_dap_hac_backleap!.landSec).toBeCloseTo(0.34, 4)
    expect(LEAP_ARC_SPEC_BY_CLIP.skill_vd_dap_hac_backleap!.peakHeightM).toBeCloseTo(0.42, 4)
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_kim_nhan_cong')!.stages[0]!.animTimeScaleOverride).toBeCloseTo(2.574, 2)

    // Live Ws3dActorLayer 60Hz multi-frame progression for Nhat Vi low skim and Kim Nhan tightened leap.
    const cache = new Ws3dAssetCache()
    const actors = new Ws3dActorLayer(cache)
    actors.setGroundHeightResolver(() => 0)
    const dt60 = 1 / 60
    let clock = 0

    // Nhat Vi low water-skim (skill_vd_luu_van_dash): subtle 0.06m lift at midpoint, lands cleanly by 0.26s.
    actors.update(makeTestHero({ x: 0, y: 0, activeAnimClip: 'idle', activeAnimSeq: 1 }), [], clock, 0, false, dt60)
    for (let f = 0; f < 8; f += 1) {
      clock += dt60
      actors.update(makeTestHero({ x: 460, y: 0, activeAnimClip: 'skill_vd_luu_van_dash', activeAnimSeq: 2 }), [], clock, 0, false, dt60)
    }
    const midNhatVi = actors.getHeroVisualWorldPosition()
    expect(midNhatVi.x).toBeGreaterThan(3.5)
    expect(midNhatVi.y).toBeGreaterThan(0.03)
    expect(midNhatVi.y).toBeLessThanOrEqual(0.07)

    for (let f = 0; f < 10; f += 1) {
      clock += dt60
      actors.update(makeTestHero({ x: 460, y: 0, activeAnimClip: 'skill_vd_luu_van_dash', activeAnimSeq: 2 }), [], clock, 0, false, dt60)
    }
    const landedNhatVi = actors.getHeroVisualWorldPosition()
    expect(landedNhatVi.x).toBeCloseTo(10, 2)
    expect(landedNhatVi.y).toBeCloseTo(0, 2)

    // Kim Nhan Cong (skill_vd_dap_hac_backleap): peaks ~0.42m near 0.17s, lands cleanly by 0.35s!
    clock += dt60
    actors.update(makeTestHero({ x: 460, y: 0, activeAnimClip: 'idle', activeAnimSeq: 3 }), [], clock, 0, false, dt60)
    for (let f = 0; f < 10; f += 1) {
      clock += dt60
      actors.update(makeTestHero({ x: 0, y: 0, activeAnimClip: 'skill_vd_dap_hac_backleap', activeAnimSeq: 4 }), [], clock, 0, false, dt60)
    }
    const midKimNhan = actors.getHeroVisualWorldPosition()
    expect(midKimNhan.x).toBeGreaterThan(2.5)
    expect(midKimNhan.x).toBeLessThan(7.5)
    expect(midKimNhan.y).toBeGreaterThan(0.35)
    expect(midKimNhan.y).toBeLessThanOrEqual(0.43)

    for (let f = 0; f < 12; f += 1) {
      clock += dt60
      actors.update(makeTestHero({ x: 0, y: 0, activeAnimClip: 'skill_vd_dap_hac_backleap', activeAnimSeq: 4 }), [], clock, 0, false, dt60)
    }
    const landedKimNhan = actors.getHeroVisualWorldPosition()
    expect(landedKimNhan.x).toBeCloseTo(0, 2)
    expect(landedKimNhan.y).toBeCloseTo(0, 2)

    actors.dispose()
    cache.disposeAll()
  })

  it('purges dormant [Q] active-parry hooks & locale keys while preserving Break Gauge and HD-2D staff projectile deflection', () => {
    const cache = new Ws3dAssetCache()
    const actors = new Ws3dActorLayer(cache)
    const vfx = new Ws3dVfxLayer(null)

    expect('notifyHeroParryEvent' in actors).toBe(false)
    expect('dispatchParryRiposteFinisher' in vfx).toBe(false)
    expect('dispatchParryClash' in vfx).toBe(false)
    expect(isHeroSheetCombatActionClip('parry')).toBe(false)

    // Retired active-parry locale keys removed cleanly from BOTH vi.json and en.json.
    const viCallouts = viLocale.combat.callout as Record<string, string>
    const enCallouts = enLocale.combat.callout as Record<string, string>
    for (const retiredKey of ['parry', 'perfectParry', 'perfectRiposte']) {
      expect(viCallouts[retiredKey]).toBeUndefined()
      expect(enCallouts[retiredKey]).toBeUndefined()
    }
    expect(resolveCombatCalloutStyle('perfect_parry', 'combat.callout.perfectParry')).toBeNull()

    // Live Break Gauge tuning constants remain intact (zero retired active-parry window fields).
    expect(COMBAT_BREAK_TUNING_CONFIG.maxBreakGaugeByTier.boss).toBe(220)
    expect(COMBAT_BREAK_TUNING_CONFIG.bossBreakStunSec).toBe(3.5)
    expect('perfectWindowSec' in COMBAT_BREAK_TUNING_CONFIG).toBe(false)
    expect('autoRiposteMultiplier' in COMBAT_BREAK_TUNING_CONFIG).toBe(false)

    // Live Phuc Ma 18 Con projectile deflection (parry_clash) still routes cleanly through HD-2D tl-staff-deflect-flash!
    vfx.enqueueEvents([
      {
        id: 'deflect_live_1',
        kind: 'parry_clash',
        burstKind: 'parry_clash',
        vfxPackId: null,
        x: 600,
        y: 500,
        rotationRad: 0,
        radiusPx: 64,
        worldScale: 1,
        anchorPlane: 'body_25d',
        verticalOffsetPx: -14,
        element: 'metal',
        delayMs: 0,
        ttlMs: 360,
      },
    ])
    vfx.update(0.05, 600, 500, 0)
    expect(vfx.getThieuLamVfxController().getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-staff-deflect-flash')).toBe(true)

    vfx.dispose()
    actors.dispose()
    cache.disposeAll()
  })

  it('integrates end-to-end live WorldCombatRuntime -> Ws3dVfxLayer -> Ws3dActorLayer across all 4 Than Phap (zero 83ms desync, backleap/wall-clamp facing, multi-charge chaining, and steep-stair conformance)', () => {
    const runLiveThanPhap = (agileSkillId: string, opts: { readonly casts?: number; readonly castGapSec?: number; readonly enemyDx?: number } = {}) => {
      const spawns: WorldEnemySpawnSpec[] = [
        {
          ...STARTER_ZONE_SPAWNS[0]!,
          spawnId: `tp_live_${agileSkillId}`,
          tier: 'normal',
          element: 'physical',
          behaviorType: 'passive',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + (opts.enemyDx ?? 125), y: STARTER_ZONE_DEF.safeSpawn.y },
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: 220,
          leashRadiusPx: 420,
          attackRangePx: 58,
          isImmortalDummy: true,
        },
      ]
      const runtime = new WorldCombatRuntime({
        catalog: {
          skillsBySlot: VO_MON_SKILL_BY_SLOT,
          getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? spawns : []),
          getEnemyTemplate: (templateId) => {
            const base = WAVE1_ENEMY_TEMPLATES[templateId]
            return base ? { ...base, maxHpBonus: base.maxHpBonus + 9000 } : undefined
          },
        },
        random: () => 0.45,
      })
      const playerSlice: PlayerSlice = {
        realmId: 'innate', sectId: null,
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
        insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0, chuThienRemainderSeconds: 0, insightPerSecondBase: 1,
        staminaCurrent: 480, staminaMax: 480, staminaLastRefillMs: 0, spritePackId: 'hero_mortal_auth',
      }
      const worldSlice: WorldSlice = {
        currentZoneId: STARTER_ZONE_ID, position: { ...STARTER_ZONE_DEF.safeSpawn }, facing: 'east',
        unlockedZoneIds: [STARTER_ZONE_ID], unlockedRelayStationIds: [], storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
      }
      const combatSlice: CombatSlice = {
        equippedCombatKitId: VO_MON_BASIC_KIT_ID, skillLevels: {}, autoCombatEnabled: false,
        autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true }, lastHpRatio: 1, lastMpRatio: 1,
      }
      const assembled = {
        ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }),
        maxHp: 2000, maxMp: 500,
      }
      runtime.setM2Context({
        progression: createDefaultProgressionSlice(), equipment: createDefaultEquipmentSlice(), equippedCombatKitId: VO_MON_BASIC_KIT_ID,
        sectRegistry: createDefaultMartialSectRegistry(), sect: createDefaultSectSlice(),
        getV3AssembledStats: () => assembled,
        xinfaLoadout: { slot1: 'skill_basic_quyen_phap', slot2: null, slot3: agileSkillId, slot4: null, slotQ: null },
        xinfaLearnedSkillIds: ['skill_basic_quyen_phap', agileSkillId],
        xinfaSkillNodeLevels: { skill_basic_quyen_phap: 1, [agileSkillId]: 1 },
      })
      runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

      const stairGround = (_wx: number, wz: number): number => (wz < -0.5 ? 2.0 + Math.min(1.0, (-wz - 0.5) * 0.45) : wz > 2.2 ? 0.0 : 2.0)
      const cache = new Ws3dAssetCache()
      const actors = new Ws3dActorLayer(cache)
      const vfx = new Ws3dVfxLayer(null)
      actors.setGroundHeightResolver(stairGround)
      vfx.setGroundHeightResolver(stairGround)

      const ghostYaws: number[] = []
      vfx.setHeroAfterimageSpawner((_clip, _tint) => {
        const root = new THREE.Group()
        return {
          root,
          update: () => { ghostYaws.push(root.rotation.y) },
          dispose: () => { root.parent?.remove(root) },
        }
      })

      let nowMs = 1000
      let ticks = 0
      const dt = 1 / 60
      const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, nowMs, true)
      const enemyId = snap0.enemies[0]!.id
      const initialEnemyHp = snap0.enemies[0]!.hp
      actors.update(snap0.player, snap0.enemies, 0, 0, false, dt)
      runtime.dispatchCommand({ kind: 'select_target', actorId: enemyId }, playerSlice, worldSlice, combatSlice, nowMs)

      const emittedAgileDelays: number[] = []
      let takeoffSec: number | null = null
      let vanTuLandSec: number | null = null
      let coreDamageSec: number | null = null
      let actorTouchdownSec: number | null = null
      let actorAirborneSeen = false
      let groundConformedSeen = false

      const casts = opts.casts ?? 1
      const castGapSec = opts.castGapSec ?? 0.28
      let nextCastIdx = 0
      let nextCastAtSec = 0
      const totalSec = casts * castGapSec + 1.4
      const tpCtrl = vfx.getBasicAndAgileVfxController().getThanPhapController()
      const tpPool = tpCtrl.getFlipbookPool()

      for (let elapsed = 0; elapsed <= totalSec + 1e-4; elapsed += dt) {
        if (nextCastIdx < casts && elapsed >= nextCastAtSec - 1e-4) {
          runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, playerSlice, worldSlice, combatSlice, nowMs)
          nextCastIdx += 1
          nextCastAtSec += castGapSec
        }
        ticks += 1
        const simTimeSec = ticks * dt
        nowMs += Math.round(dt * 1000)
        runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
        const snap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: simTimeSec }, nowMs, true)
        for (const ev of snap.vfxEvents) {
          if (ev.kind === 'skill_burst') emittedAgileDelays.push(ev.delayMs)
        }
        actors.update(snap.player, snap.enemies, simTimeSec, 0, false, dt)
        const hPos = actors.getHeroVisualWorldPosition()
        const hGround = stairGround(hPos.x, hPos.z)
        if (hPos.y - hGround > 0.03) actorAirborneSeen = true
        if (actorAirborneSeen && actorTouchdownSec === null && hPos.y - hGround <= 0.005) {
          actorTouchdownSec = simTimeSec
        }
        vfx.enqueueEvents(snap.vfxEvents)
        vfx.update(dt, snap.player.x, snap.player.y, 0, {
          playerLangBaStanceActive: snap.player.langBaStanceActive,
          playerLangBaPalaceRadiusM: snap.player.langBaPalaceRadiusM,
          heroGroundY: hGround,
          playerFootY: hPos.y,
        })

        const slots = tpPool.getActiveSlots()
        if (takeoffSec === null && slots.some((s) => s.fxId === 'combat/tp-nhat-vi-water-ripple' || s.fxId === 'combat/tp-kim-nhan-feather-burst' || s.fxId === 'combat/tp-the-van-cloud-pad')) {
          takeoffSec = simTimeSec
        }
        if (vanTuLandSec === null && simTimeSec >= 0.22 && slots.some((s) => s.fxId === 'combat/tp-nhat-vi-water-splash' && s.widthM > 2.1)) {
          vanTuLandSec = simTimeSec
        }
        if (slots.some((s) => s.usesTerrainGeo) || tpCtrl.getCuuCungController().isActive()) groundConformedSeen = true
        if (coreDamageSec === null && snap.enemies[0]!.hp < initialEnemyHp) {
          coreDamageSec = simTimeSec
        }
      }

      const remainingAfterSettle = tpCtrl.getActiveCount()
      const remainingAfterimages = tpCtrl.getActiveAfterimageCount()
      vfx.dispose()
      actors.dispose()
      cache.disposeAll()
      return {
        emittedAgileDelays,
        takeoffSec,
        vanTuLandSec,
        coreDamageSec,
        actorTouchdownSec,
        groundConformedSeen,
        remainingAfterSettle,
        remainingAfterimages,
        ghostYaws,
      }
    }

    // 1) Nhat Vi Do Giang LIVE combat 60Hz 3-layer sync: evt.delayMs === 0, water-step ripple at t=0,
    //    core damage + landing water splash + low skim touchdown ALL synchronize tightly inside 0.24-0.32s!
    const nvdg = runLiveThanPhap('tl_nhat_vi_do_giang', { enemyDx: 125 })
    expect(nvdg.emittedAgileDelays[0]).toBe(0)
    expect(nvdg.takeoffSec).not.toBeNull()
    expect(nvdg.takeoffSec!).toBeLessThanOrEqual(0.02)
    expect(nvdg.coreDamageSec).not.toBeNull()
    expect(nvdg.coreDamageSec!).toBeGreaterThanOrEqual(0.24)
    expect(nvdg.coreDamageSec!).toBeLessThanOrEqual(0.32)
    expect(nvdg.vanTuLandSec).not.toBeNull()
    expect(nvdg.vanTuLandSec!).toBeGreaterThanOrEqual(0.24)
    expect(nvdg.vanTuLandSec!).toBeLessThanOrEqual(0.32)
    expect(nvdg.actorTouchdownSec).not.toBeNull()
    expect(nvdg.actorTouchdownSec!).toBeGreaterThanOrEqual(0.24)
    expect(nvdg.actorTouchdownSec!).toBeLessThanOrEqual(0.32)
    expect(nvdg.groundConformedSeen).toBe(true)
    expect(nvdg.remainingAfterSettle).toBe(0)

    // 2) Kim Nhan Cong LIVE backleap: feather burst spawns at cast origin (zero old ghosts!), lands tightly at ~0.34s (NOT aborted at 0.22s)!
    const knc = runLiveThanPhap('skill_gh_kim_nhan_cong', { enemyDx: 90 })
    expect(knc.emittedAgileDelays[0]).toBe(0)
    expect(knc.takeoffSec).not.toBeNull()
    expect(knc.actorTouchdownSec).not.toBeNull()
    expect(knc.actorTouchdownSec!).toBeGreaterThanOrEqual(0.32)
    expect(knc.actorTouchdownSec!).toBeLessThanOrEqual(0.37)
    expect(knc.ghostYaws).toHaveLength(0)
    expect(knc.remainingAfterSettle).toBe(0)

    // 3) 2-stage aerial cloud-step (The Van Tung) & Toggle Stance ON->OFF (Lang Ba Vi Bo) settle cleanly with zero leaks!
    const tvt2 = runLiveThanPhap('the_van_dap_khong', { casts: 2, castGapSec: 0.28 })
    expect(tvt2.emittedAgileDelays.every((d) => d === 0)).toBe(true)
    expect(tvt2.takeoffSec).not.toBeNull()
    expect(tvt2.remainingAfterSettle).toBe(0)
    expect(tvt2.remainingAfterimages).toBe(0)

    // Triggering khinh_cong_descend midair MUST NOT restart aerial X/Z glide interpolation!
    const motion = createHeroAgileMotionState()
    const baseAirPlayer: WorldActorVisualState = {
      id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'hero_mortal_auth', displayName: 'Hero',
      x: 1000, y: 900, facing: 'east', pose: 'attack', hp: 500, maxHp: 500, mp: 180, maxMp: 180, ward: 0, earthArmor: 0,
      alive: true, moveSpeedPxPerSec: 180, isMoving: false, isResting: false, isSelectedTarget: false,
      hitFlashRemainingMs: 0, activeSeals: [], airborneHeightM: 0.9, airborneStage: 1,
      activeAnimClip: 'skill_vd_dap_hac_backleap', activeAnimSeq: 1,
    }
    stepHeroAgileVisualPos({
      state: motion, player: baseAirPlayer, targetPos: new THREE.Vector3(24, 0, 10),
      currentGroupPos: new THREE.Vector3(20, 0, 10), lastHeroClip: null, dtSec: 0.45, animSeqChanged: true, groundHeightFn: () => 0,
    })
    expect(motion.aerialGlideActive).toBe(false)
    const afterDescend = stepHeroAgileVisualPos({
      state: motion, player: { ...baseAirPlayer, activeAnimClip: 'khinh_cong_descend', activeAnimSeq: 2, airborneHeightM: 0.5 },
      targetPos: new THREE.Vector3(25, 0, 10), currentGroupPos: new THREE.Vector3(24, 0.9, 10),
      lastHeroClip: 'skill_vd_dap_hac_backleap', dtSec: 0.016, animSeqChanged: true, groundHeightFn: () => 0,
    })
    expect(motion.aerialGlideActive).toBe(false)
    expect(afterDescend.x).toBeCloseTo(25, 2)

    const lbToggle = runLiveThanPhap('skill_gh_lang_ba_vi_bo', { casts: 2, castGapSec: 0.30 })
    expect(lbToggle.groundConformedSeen).toBe(true)
    expect(lbToggle.remainingAfterSettle).toBe(0)
    expect(lbToggle.remainingAfterimages).toBe(0)

    // 4) Wall-clamped Kim Nhan Cong (dashDist === 0): still emits crisp feather burst at hero cast origin!
    const vfxWall = new Ws3dVfxLayer(null)
    vfxWall.enqueueEvents([makeAgileEvt('wall_knc', 'tp_kim_nhan_feather_burst', 'earth', { fromX: 500, fromY: 500, x: 500, y: 500, rotationRad: 0 })])
    vfxWall.update(0.10, 500, 500, 0)
    const wallFeathers = vfxWall.getBasicAndAgileVfxController().getThanPhapController().getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/tp-kim-nhan-feather-burst')
    expect(wallFeathers).toBeDefined()
    expect(wallFeathers!.wx).toBeCloseTo(500 / 46, 2)
    vfxWall.dispose()

    // 5) Purged legacy 3D controllers reject vd_luu_van_glide & tl_van_phat_swastika even if invoked directly!
    const bank = new Ws3dVfxAssetBank(null)
    const decals = new Ws3dVfxDecalManager(bank)
    const pools = new Ws3dVfxPools(bank)
    const legacyVd = new Ws3dVoDangVfxController(bank, decals, pools)
    const legacyTl = new Ws3dShaolinVfxController(bank, decals, pools)
    const dummyCtx = {
      endWx: 2, endY: 0, endWz: 0, heroWx: 0, heroY: 0, heroWz: 0,
      radiusM: 1.1, ttlSec: 0.4, nightFactor: 0, groundHeightFn: () => 0, onImpulse: () => undefined,
    }
    expect(legacyVd.handleEvent(makeAgileEvt('legacy_vd', 'vd_luu_van_glide', 'water'), dummyCtx)).toBe(false)
    expect(legacyTl.handleEvent(makeAgileEvt('legacy_tl', 'tl_van_phat_swastika', 'metal'), dummyCtx)).toBe(false)
    legacyVd.dispose()
    legacyTl.dispose()
    pools.dispose()
    decals.dispose()
    bank.dispose()
  })
})
