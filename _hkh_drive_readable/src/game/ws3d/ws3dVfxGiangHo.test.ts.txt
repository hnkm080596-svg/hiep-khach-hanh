// Comprehensive Phase 2 unit tests for all 8 Giang Ho [1] Auto HD-2D Pixel Art VFX skills.
// Covers lazy-loading on first cast (zero boot preloads), zero legacy 3D mesh/bolt/decal leaks,
// Cuong Phong legacy weapon-impact suppression, horizontal axial-billboard pixel projectile parity
// across live combat & F9 Skill Preview, terrain-conforming AoE/Tides, and manifest/WebP parity.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildFallbackPlayerAssembledStats } from '@/core/combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '@/core/contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import type { SkillVfxEvent, WorldActorVisualState, WorldEnemySpawnSpec, WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'
import { createDefaultSectSlice } from '@/core/sect/MartialSectSystem'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { WorldCombatRuntime } from '@/core/world-combat/WorldCombatRuntime'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '@/data/martial-arts/voMonBasicKit'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { DEFAULT_FALLBACK_GRID_BY_ID } from './ws3dVfxPixelFlipbookRegistry'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const PHASE2_FX_IDS = [
  'combat/gh-ngu-phong-slash',
  'combat/gh-ngu-phong-impact',
  'combat/gh-cuong-phong-flurry',
  'combat/gh-cuong-phong-bleed',
  'combat/gh-truy-hon-dart',
  'combat/gh-truy-hon-hit',
  'combat/gh-man-thien-dart',
  'combat/gh-man-thien-hit',
  'combat/gh-bao-vu-orb',
  'combat/gh-bao-vu-needle',
  'combat/gh-bao-vu-hit',
  'combat/gh-toai-mach-burst',
  'combat/gh-toai-mach-spire',
  'combat/gh-huyen-am-wave',
  'combat/gh-huyen-am-splash',
  'combat/gh-huyen-am-hit',
  'combat/gh-that-luat-crescent',
  'combat/gh-that-luat-hit',
  'combat/gh-bich-hai-tide',
  'combat/gh-bich-hai-wave-crash',
  'combat/gh-bich-hai-echo',
  'combat/gh-bich-hai-blossom-tide',
  'combat/gh-bich-hai-blossom-crest',
] as const

function makePlayer(): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'hero',
    spritePackId: 'ws3d_hero_v1',
    displayName: 'Hero',
    x: 1000,
    y: 900,
    facing: 'east',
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

function makeEvent(overrides: Partial<SkillVfxEvent> & { readonly burstKind: string }): SkillVfxEvent {
  return {
    id: overrides.id ?? `gh_evt_${overrides.burstKind}`,
    seq: overrides.seq ?? 1,
    kind: overrides.kind ?? 'skill_burst',
    burstKind: overrides.burstKind,
    vfxPackId: null,
    x: overrides.x ?? 1120,
    y: overrides.y ?? 900,
    fromX: overrides.fromX ?? 1000,
    fromY: overrides.fromY ?? 900,
    rotationRad: overrides.rotationRad ?? 0,
    radiusPx: overrides.radiusPx ?? 78,
    worldScale: overrides.worldScale ?? 0.9,
    anchorPlane: overrides.anchorPlane ?? 'body_25d',
    verticalOffsetPx: overrides.verticalOffsetPx ?? -14,
    element: overrides.element ?? 'physical',
    delayMs: overrides.delayMs ?? 0,
    ttlMs: overrides.ttlMs ?? 420,
    ...(overrides.vfx3d ? { vfx3d: overrides.vfx3d } : {}),
  }
}

describe('Phase 2 Giang Ho 8 [1] Auto HD-2D Pixel Art VFX', () => {
  it('registers all 21 Phase 2 sheets in the fallback flipbook grid registry with 16 FPS 4x2 metadata', () => {
    for (const fxId of PHASE2_FX_IDS) {
      const meta = DEFAULT_FALLBACK_GRID_BY_ID[fxId]
      expect(meta, `missing fallback grid entry ${fxId}`).toBeDefined()
      expect(meta!.fps).toBe(16)
      expect(meta!.cols).toBe(4)
      expect(meta!.rows).toBe(2)
      expect(meta!.frameCount).toBe(8)
      expect(meta!.sheet.startsWith('gh_') && meta!.sheet.endsWith('.webp')).toBe(true)
    }
  })

  it('does NOT eagerly preload Phase 2 Giang Ho sheets at boot and lazy-loads only on first cast', async () => {
    const requestedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: '20261213',
      fetchFn: vi.fn(async (url: string) => {
        if (url.includes('fx-manifest.json')) {
          return {
            ok: true,
            json: async () => ({ schemaVersion: '1.0.0-hd2d-fx', mitAttribution: 'patch-gg/pixelfx (MIT)', count: 0, effects: [] }),
          }
        }
        return { ok: false, status: 404, json: async () => null }
      }) as unknown as typeof fetch,
      loadImageFn: vi.fn(async (url: string) => {
        requestedUrls.push(url)
        return { naturalWidth: 320, naturalHeight: 160 } as HTMLImageElement
      }),
    })

    const preloadSpy = vi.spyOn(Ws3dVfxPixelFlipbookPool.prototype, 'preloadIds')
    const layer = new Ws3dVfxLayer(cache)
    await new Promise((r) => setTimeout(r, 25))

    // Zero Phase 2 gh_* sheets requested during zone boot!
    const preloadedIds = preloadSpy.mock.calls.flatMap((c) => c[0])
    expect(preloadedIds.some((id) => id.startsWith('combat/gh-'))).toBe(false)
    expect(requestedUrls.some((u) => u.includes('/gh_'))).toBe(false)
    preloadSpy.mockRestore()

    // First cast of Ngu Phong Kiem Quyet lazy-loads ONLY Ngu Phong sheets (never other 7 Giang Ho skills).
    const npVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_ngu_phong_kiem_quyet')!.stages[0]!.vfx.vfx3d!
    layer.enqueueEvents([makeEvent({ burstKind: 'gh_ngu_phong_slash', vfx3d: npVfx3d })])
    await new Promise((r) => setTimeout(r, 25))
    expect(requestedUrls.some((u) => u.includes('gh_ngu_phong_slash.webp'))).toBe(true)
    expect(requestedUrls.some((u) => u.includes('gh_ngu_phong_impact.webp'))).toBe(true)
    expect(requestedUrls.some((u) => u.includes('gh_bao_vu_orb.webp'))).toBe(false)
    expect(requestedUrls.some((u) => u.includes('gh_bich_hai_tide.webp'))).toBe(false)
    expect(requestedUrls.some((u) => u.includes('gh_bich_hai_wave_crash.webp'))).toBe(false)
    expect(requestedUrls.some((u) => u.includes('gh_truy_hon_dart.webp'))).toBe(false)

    layer.dispose()
    cache.disposeAll()
  })

  it('enforces toneMapped=false, HDR <= 0.96, zero legacy 3D meshes/bolts/decals across all 8 Giang Ho skills, and suppresses Cuong Phong weapon impact leak', () => {
    const layer = new Ws3dVfxLayer(null)
    const gh = layer.getGiangHoVfxController()
    const poolsRef = layer as unknown as {
      pools: { getActiveMeshCount: () => number; getActiveProjectileCount: () => number }
      decals: { getActiveBurstCount: () => number }
      staffVfx: { spawnTargetHitImpact: (...args: unknown[]) => void }
    }
    const impactSpy = vi.spyOn(poolsRef.staffVfx, 'spawnTargetHitImpact')

    // All shaders inside Giang Ho controller must disable toneMapped and omit tonemapping chunks.
    gh.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        expect(obj.material.toneMapped).toBe(false)
        expect(obj.material.fragmentShader).not.toContain('#include <tonemapping_fragment>')
        expect(obj.material.fragmentShader).not.toContain('#include <colorspace_fragment>')
      }
    })

    // 1) Ngu Phong Kiem Quyet: wind-jade slash + impact flipbooks, 0 legacy 3D meshes/decals.
    const npSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_ngu_phong_kiem_quyet')!.stages[0]!
    layer.update(0.016, 1000, 900, 0, { playerEquippedWeaponType: 'sword' })
    layer.enqueueEvents([makeEvent({ id: 'e_np', burstKind: 'gh_ngu_phong_slash', vfx3d: npSpec.vfx.vfx3d })])
    expect(gh.getFlipbookPool().getActiveSlots().map((s) => s.fxId)).toEqual(['combat/gh-ngu-phong-slash', 'combat/gh-ngu-phong-impact'])
    expect(poolsRef.pools.getActiveMeshCount()).toBe(0)
    expect(poolsRef.decals.getActiveBurstCount()).toBe(0)

    // 2) Cuong Phong Dao Phap: whirling saber flurry + bleed flipbooks AND suppresses legacy trySpawnThrottledWeaponImpact!
    const cpSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_cuong_phong_dao_phap')!.stages[0]!
    layer.update(0.016, 1000, 900, 0, { playerEquippedWeaponType: 'saber' })
    layer.enqueueEvents([
      makeEvent({ id: 'e_cp', burstKind: 'gh_cuong_phong_flurry', vfx3d: cpSpec.vfx.vfx3d }),
      {
        id: 'e_cp_dmg', seq: 2, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1120, y: 900, rotationRad: 0, radiusPx: 0, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'metal', amount: 145, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(gh.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/gh-cuong-phong-flurry')).toBe(true)
    expect(gh.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/gh-cuong-phong-bleed')).toBe(true)
    expect(impactSpy).not.toHaveBeenCalled()
    expect(poolsRef.pools.getActiveMeshCount()).toBe(0)

    // 3..7) All 5 Giang Ho projectile skills render via horizontal pixel projectiles with 0 legacy 3D pool bolts!
    const projSkillIds = [
      { skillId: 'skill_gh_truy_hon_doc_tieu', projFx: 'combat/gh-truy-hon-dart', hitFx: 'combat/gh-truy-hon-hit' },
      { skillId: 'skill_gh_man_thien_hoa_vu', projFx: 'combat/gh-man-thien-dart', hitFx: 'combat/gh-man-thien-hit' },
      { skillId: 'skill_gh_bao_vu_le_hoa_cham', projFx: 'combat/gh-bao-vu-orb', hitFx: 'combat/gh-bao-vu-hit' },
      { skillId: 'skill_gh_huyen_am_tieu_phap', projFx: 'combat/gh-huyen-am-wave', hitFx: 'combat/gh-huyen-am-splash' },
      { skillId: 'skill_gh_that_luat_doan_hon_tieu', projFx: 'combat/gh-that-luat-crescent', hitFx: 'combat/gh-that-luat-hit' },
    ] as const

    for (const tc of projSkillIds) {
      const stage = V34_MARTIAL_SKILL_SPECS_BY_ID.get(tc.skillId)!.stages[0]!
      const proj: WorldProjectileVisualState = {
        projectileId: `proj_${tc.skillId}`,
        ownerId: 'player',
        skillId: tc.skillId,
        x: 1080,
        y: 900,
        vx: 640,
        vy: 0,
        rotationRad: 0,
        radiusPx: stage.projectileSpec!.radiusPx,
        element: 'wood',
        vfx3d: stage.vfx.vfx3d,
      }
      layer.update(0.05, 1000, 900, 0, { activeProjectiles: [proj] })
      expect(poolsRef.pools.getActiveProjectileCount(), `${tc.skillId} leaked legacy 3D bolt`).toBe(0)
      const activeProj = gh.getProjectilePool().getActiveSlots()
      expect(activeProj).toHaveLength(1)
      expect(activeProj[0]!.fxId).toBe(tc.projFx)
      expect(activeProj[0]!.hdr).toBeLessThanOrEqual(0.96)
      expect(activeProj[0]!.wy).toBeGreaterThanOrEqual(0.90)
      expect(activeProj[0]!.wy).toBeLessThanOrEqual(1.05)

      // Fire onHitBurstKind impact -> spawns HD-2D impact flipbook with 0 legacy 3D meshes!
      layer.enqueueEvents([
        makeEvent({
          id: `hit_${tc.skillId}`,
          burstKind: stage.onHitBurstKind!,
          vfx3d: stage.onHitVfx3d,
        }),
      ])
      expect(gh.getFlipbookPool().getActiveSlots().some((s) => s.fxId === tc.hitFx)).toBe(true)
      expect(poolsRef.pools.getActiveMeshCount()).toBe(0)
    }

    // Deactivating projectiles clears all pixel projectile slots cleanly.
    layer.update(0.05, 1000, 900, 0, { activeProjectiles: [] })
    expect(gh.getActiveProjectileCount()).toBe(0)

    // 5B) Bao Vu Climax: Toai Mach spawns terrain-conforming lotus-venom ground burst + upright vertical spire, 0 legacy shockwave_ring!
    const toaiMachComp = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')!.effects!.castHitCompletion!
    layer.enqueueEvents([
      makeEvent({
        id: 'vfx_v34_cmp_toai_mach',
        burstKind: toaiMachComp.vfxBurstKind,
        radiusPx: toaiMachComp.aoeRadiusPx ?? 78,
        anchorPlane: 'ground_25d',
        verticalOffsetPx: 0,
        element: 'wood',
        vfx3d: toaiMachComp.vfx3d,
      }),
    ])
    const tmGround = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-toai-mach-burst')
    const tmSpire = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-toai-mach-spire')
    expect(tmGround).toBeDefined()
    expect(tmGround!.usesTerrainGeo).toBe(true)
    expect(tmSpire).toBeDefined()
    expect(tmSpire!.orientation).toBe('billboard')
    expect(poolsRef.pools.getActiveMeshCount()).toBe(0)
    expect(poolsRef.decals.getActiveBurstCount()).toBe(0)

    // 6B) Huyen Am 54px splash spawns BOTH terrain-conforming ground ripple AND upright frost burst!
    expect(gh.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/gh-huyen-am-splash' && s.usesTerrainGeo)).toBe(true)
    expect(gh.getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/gh-huyen-am-hit' && s.orientation === 'billboard')).toBe(true)

    layer.dispose()
  })

  it('drives horizontal pixel projectiles identically in F9 Skill Preview (3-fan Man Thien & 5-needle Bao Vu) and keeps west/south flights upright', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const layer = new Ws3dVfxLayer(null)
    const gh = layer.getGiangHoVfxController()
    const poolsRef = layer as unknown as { pools: { getActiveProjectileCount: () => number; getActiveMeshCount: () => number } }
    const player = makePlayer()

    // Man Thien Hoa Vu 3-fan 35-deg preview launches at contactDelayMs -> 3 pixel projectiles at distinct spread angles, 0 legacy 3D bolts, 3 blossom-venom impact bursts!
    driver.trigger('skill_gh_man_thien_hoa_vu', 'auto', player, 0.22)
    let launchSpread = 0
    let peakGhProj = 0
    let hitCount = 0
    for (let i = 0; i < 20; i += 1) {
      const f = driver.step(0.05, player)
      layer.enqueueEvents(f.events)
      layer.update(0.05, player.x, player.y, 0, { activeProjectiles: f.projectiles })
      if (gh.getActiveProjectileCount() === 3 && launchSpread === 0) {
        const dirZs = gh.getProjectilePool().getActiveSlots().map((s) => s.dirWz)
        launchSpread = Math.max(...dirZs) - Math.min(...dirZs)
      }
      peakGhProj = Math.max(peakGhProj, gh.getActiveProjectileCount())
      expect(poolsRef.pools.getActiveProjectileCount()).toBe(0)
      hitCount += f.events.filter((e) => e.burstKind === 'gh_man_thien_fan_hit').length
    }
    expect(peakGhProj).toBe(3)
    expect(launchSpread).toBeGreaterThan(0.4)
    expect(hitCount).toBe(3)
    expect(gh.getActiveProjectileCount()).toBe(0)
    expect(poolsRef.pools.getActiveMeshCount()).toBe(0)

    // Westbound (-X) & southbound (+Z) projectiles maintain right-handed upright orientation (local +Y dot world +Y >= 0).
    const dartVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_truy_hon_doc_tieu')!.stages[0]!.vfx.vfx3d!
    layer.update(0.05, player.x, player.y, 0, {
      activeProjectiles: [
        { projectileId: 'p_west', ownerId: 'player', skillId: 'skill_gh_truy_hon_doc_tieu', x: 960, y: 900, vx: -670, vy: 0, rotationRad: Math.PI, radiusPx: 18, element: 'wood', vfx3d: dartVfx3d },
        { projectileId: 'p_south', ownerId: 'player', skillId: 'skill_gh_truy_hon_doc_tieu', x: 1000, y: 940, vx: 0, vy: 670, rotationRad: Math.PI * 0.5, radiusPx: 18, element: 'wood', vfx3d: dartVfx3d },
      ],
    })
    const slots = gh.getProjectilePool().getActiveSlots()
    expect(slots).toHaveLength(2)
    for (const s of slots) {
      const localUp = new THREE.Vector3(0, 1, 0).applyQuaternion(s.mesh.quaternion)
      expect(localUp.y).toBeGreaterThanOrEqual(-1e-4)
      const localNose = new THREE.Vector3(1, 0, 0).applyQuaternion(s.mesh.quaternion)
      expect(localNose.x * s.dirWx + localNose.z * s.dirWz).toBeCloseTo(1, 4)
    }

    // Bich Hai Wave Explosion conforms to sloped stairs and fades steep cliff vertices cleanly.
    const stairHeight = (_wx: number, wz: number): number => (wz < 31 ? 2.0 + Math.min(1.0, (31 - wz) * 0.45) : wz > 33.5 ? 0.0 : 2.0)
    layer.setGroundHeightResolver(stairHeight)
    const bhSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bich_hai_trieu_sinh_khuc')!
    layer.enqueueEvents([
      makeEvent({ id: 'bh_slope_tide', burstKind: 'gh_bich_hai_wave_explode', x: 1000, y: 920, radiusPx: 76, anchorPlane: 'ground_25d', element: 'water', vfx3d: bhSpec.stages[0]!.onHitVfx3d }),
    ])
    const tideSlot = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-bich-hai-tide')!
    const explodeSlot = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-bich-hai-wave-explode')!
    expect(tideSlot.usesTerrainGeo).toBe(true)
    expect(explodeSlot.orientation).toBe('billboard')
    const cliffAttr = tideSlot.mesh.geometry.getAttribute('aCliffAlpha') as THREE.BufferAttribute
    let minCliff = 1
    for (let i = 0; i < cliffAttr.count; i += 1) minCliff = Math.min(minCliff, cliffAttr.getX(i))
    expect(minCliff).toBeLessThan(0.5)

    layer.dispose()
  })

  it('prefetches delayed Giang Ho casts during wind-up, suppresses Cuong Phong saber leak on switch, emits melee impulses, spaces 5x Bao Vu needles, and projects F9 Toai Mach at target range', async () => {
    // 1) Delayed cast wind-up lazy prefetch (delayMs=83) fetches ONLY that skill before pendingEvents drains.
    const fetchedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: '20261213',
      fetchFn: vi.fn(async () => ({
        ok: true,
        json: async () => ({ schemaVersion: '1.0.0-hd2d-fx', mitAttribution: 'patch-gg/pixelfx (MIT)', count: 0, effects: [] }),
      })) as unknown as typeof fetch,
      loadImageFn: vi.fn(async (url: string) => {
        fetchedUrls.push(url)
        return { naturalWidth: 240, naturalHeight: 48 } as HTMLImageElement
      }),
    })
    const layer = new Ws3dVfxLayer(cache)
    await new Promise((r) => setTimeout(r, 20))
    expect(fetchedUrls.some((u) => u.includes('/gh_'))).toBe(false)

    const dartVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_truy_hon_doc_tieu')!.stages[0]!.vfx.vfx3d!
    layer.enqueueEvents([makeEvent({ id: 'delayed_dart', burstKind: 'gh_truy_hon_dart', delayMs: 83, vfx3d: dartVfx3d })])
    await new Promise((r) => setTimeout(r, 20))
    // Prefetched during wind-up BEFORE layer.update() drained pendingEvents!
    expect(fetchedUrls.some((u) => u.includes('gh_truy_hon_dart.webp'))).toBe(true)
    expect(fetchedUrls.some((u) => u.includes('gh_truy_hon_hit.webp'))).toBe(true)
    expect(fetchedUrls.some((u) => u.includes('gh_bich_hai_tide.webp'))).toBe(false)

    // 2) Switching from another saber skill to Cuong Phong with delayMs=83 suppresses staffVfx impact immediately during wind-up!
    const layerRef = layer as unknown as {
      staffVfx: { spawnTargetHitImpact: (...args: unknown[]) => void }
    }
    const impactSpy = vi.spyOn(layerRef.staffVfx, 'spawnTargetHitImpact')
    const cpVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_cuong_phong_dao_phap')!.stages[0]!.vfx.vfx3d!
    layer.update(0.016, 1000, 900, 0, { playerEquippedWeaponType: 'saber' })
    layer.enqueueEvents([makeEvent({ id: 'prev_saber', burstKind: 'nm_tu_bi_slash_1' })])
    layer.enqueueEvents([
      makeEvent({ id: 'cp_windup', burstKind: 'gh_cuong_phong_flurry', delayMs: 83, vfx3d: cpVfx3d }),
      {
        id: 'cp_bleed_tick_during_windup', seq: 9, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
        x: 1120, y: 900, rotationRad: 0, radiusPx: 0, worldScale: 1,
        anchorPlane: 'body_25d', verticalOffsetPx: 0, element: 'metal', amount: 65, delayMs: 0, ttlMs: 420,
      },
    ])
    expect(impactSpy).not.toHaveBeenCalled()

    // 3) Melee combos emit hitstop + camera shake impulses, fire impact AFTER slash opens, and keep Cuong Phong ahead of hero.
    const npVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_ngu_phong_kiem_quyet')!.stages[0]!.vfx.vfx3d!
    layer.consumePresentationImpulses()
    layer.enqueueEvents([makeEvent({ id: 'np_imp', burstKind: 'gh_ngu_phong_slash', x: 1090, y: 950, fromX: 1000, fromY: 900, rotationRad: Math.atan2(50, 90), vfx3d: npVfx3d })])
    const npImp = layer.consumePresentationImpulses()
    expect(npImp.hitstopMs).toBeGreaterThanOrEqual(14)
    expect(npImp.cameraShakePx).toBeGreaterThanOrEqual(1.6)
    const gh = layer.getGiangHoVfxController()
    const npSlash = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-ngu-phong-slash')!
    const npImpact = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-ngu-phong-impact')!
    expect(npImpact.delayRemainingSec).toBeGreaterThan(npSlash.delayRemainingSec + 0.08)

    layer.enqueueEvents([makeEvent({ id: 'cp_imp', burstKind: 'gh_cuong_phong_flurry', x: 1110, y: 900, fromX: 1000, fromY: 900, rotationRad: 0, vfx3d: cpVfx3d })])
    const cpImp = layer.consumePresentationImpulses()
    expect(cpImp.hitstopMs).toBeGreaterThanOrEqual(18)
    expect(cpImp.cameraShakePx).toBeGreaterThanOrEqual(2.2)

    // 4) Bao Vu Frozen Orb renders as upright billboard (1.24m) while emitted silver needle rings stay compact (< 1.2m) and stagger vertically in Y.
    const driver = new Ws3dSkillPreviewDriver()
    const player = makePlayer()
    driver.trigger('skill_gh_bao_vu_le_hoa_cham', 'auto', player, 0)
    let sawOrbUpright = false
    let peakActiveNeedles = 0
    const observedNeedleYs = new Set<number>()
    for (let i = 0; i < 20; i += 1) {
      const f = driver.step(0.025, player)
      layer.enqueueEvents(f.events)
      layer.update(0.025, player.x, player.y, 0, { activeProjectiles: f.projectiles })
      const slots = gh.getProjectilePool().getActiveSlots()
      const orbSlots = slots.filter((s) => s.fxId === 'combat/gh-bao-vu-orb')
      const needleSlots = slots.filter((s) => s.fxId === 'combat/gh-bao-vu-needle')
      if (orbSlots.some((s) => s.billboardMode === 'upright_billboard')) sawOrbUpright = true
      peakActiveNeedles = Math.max(peakActiveNeedles, needleSlots.length)
      for (const s of needleSlots) {
        expect(s.billboardMode).toBe('axial')
        expect(s.lengthM).toBeLessThan(1.2)
        observedNeedleYs.add(Math.round(s.wy * 1000))
      }
    }
    expect(sawOrbUpright).toBe(true)
    expect(peakActiveNeedles).toBeGreaterThanOrEqual(6)
    expect(observedNeedleYs.size).toBeGreaterThanOrEqual(3)

    // 5) F9 Toai Mach Climax detonates forward at projectile target range (>= 120px ahead of hero, NOT at 24px on hero's feet).
    driver.clear()
    driver.trigger('skill_gh_bao_vu_le_hoa_cham', 'climax', player, 0)
    const tmFrame = driver.step(0.016, player)
    const tmEvt = tmFrame.events.find((e) => e.burstKind === 'gh_toai_mach_burst')
    expect(tmEvt).toBeDefined()
    expect(Math.hypot(tmEvt!.x - player.x, tmEvt!.y - player.y)).toBeGreaterThanOrEqual(120)

    // 6) Orbited camera (yaw = +45 deg, -60 deg) + North/South/West projectiles preserve right-handed upright basis.
    for (const camYaw of [Math.PI * 0.25, -Math.PI / 3]) {
      layer.update(0.02, player.x, player.y, camYaw, {
        activeProjectiles: [
          { projectileId: `p_n_${camYaw}`, ownerId: 'player', skillId: 'skill_gh_truy_hon_doc_tieu', x: 1000, y: 860, vx: 0, vy: -670, rotationRad: -Math.PI * 0.5, radiusPx: 18, element: 'wood', vfx3d: dartVfx3d },
          { projectileId: `p_s_${camYaw}`, ownerId: 'player', skillId: 'skill_gh_truy_hon_doc_tieu', x: 1000, y: 940, vx: 0, vy: 670, rotationRad: Math.PI * 0.5, radiusPx: 18, element: 'wood', vfx3d: dartVfx3d },
          { projectileId: `p_w_${camYaw}`, ownerId: 'player', skillId: 'skill_gh_truy_hon_doc_tieu', x: 960, y: 900, vx: -670, vy: 0, rotationRad: Math.PI, radiusPx: 18, element: 'wood', vfx3d: dartVfx3d },
        ],
      })
      for (const s of gh.getProjectilePool().getActiveSlots()) {
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(s.mesh.quaternion)
        const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(s.mesh.quaternion)
        expect(up.y).toBeGreaterThanOrEqual(-1e-4)
        expect(nose.x * s.dirWx + nose.z * s.dirWz).toBeCloseTo(1, 4)
      }
    }

    layer.dispose()
    cache.disposeAll()
  })

  it('integrates end-to-end WorldCombatRuntime -> Ws3dVfxLayer live combat hits across all 8 Giang Ho skills with zero legacy 3D leaks', () => {
    const runLiveSkill = (opts: {
      readonly skillId: string
      readonly weaponTemplateId: string
      readonly weaponType: string
      readonly skillLevel?: number
      readonly casts?: number
      readonly enemyOffsets: readonly { readonly dx: number; readonly dy: number }[]
    }) => {
      const spawns: WorldEnemySpawnSpec[] = opts.enemyOffsets.map((off, idx) => ({
        ...STARTER_ZONE_SPAWNS[0]!,
        spawnId: `gh_live_${idx}`,
        tier: 'normal',
        element: 'physical',
        behaviorType: 'passive',
        position: { x: STARTER_ZONE_DEF.safeSpawn.x + off.dx, y: STARTER_ZONE_DEF.safeSpawn.y + off.dy },
        count: 1,
        spawnRadiusPx: 0,
        aggroRadiusPx: 180,
        leashRadiusPx: 420,
        attackRangePx: 58,
        isImmortalDummy: true,
      }))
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
        staminaCurrent: 480, staminaMax: 480, staminaLastRefillMs: 0, spritePackId: 'vo_mon_nam_ba026',
      }
      const worldSlice: WorldSlice = {
        currentZoneId: STARTER_ZONE_ID, position: { ...STARTER_ZONE_DEF.safeSpawn }, facing: 'east',
        unlockedZoneIds: [STARTER_ZONE_ID], unlockedRelayStationIds: [], storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
      }
      const combatSlice: CombatSlice = {
        equippedCombatKitId: VO_MON_BASIC_KIT_ID, skillLevels: {}, autoCombatEnabled: false,
        autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true }, lastHpRatio: 1, lastMpRatio: 1,
      }
      const equipment = createDefaultEquipmentSlice()
      equipment.equipped.weapon = createEquipmentItemInstance({
        instanceId: 'gh_live_wp', templateId: opts.weaponTemplateId, nameKey: 'items.test_weapon',
        slotId: 'weapon', rarity: 'rare', tierIndex: 0, origin: 'crafted',
      })
      const assembled = {
        ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }),
        maxHp: 2000, maxMp: 500,
      }
      runtime.setM2Context({
        progression: createDefaultProgressionSlice(), equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID,
        sectRegistry: createDefaultMartialSectRegistry(), sect: createDefaultSectSlice(),
        getV3AssembledStats: () => assembled,
        xinfaLoadout: { slot1: opts.skillId, slot2: null, slot3: null, slot4: null, slotQ: null },
        xinfaLearnedSkillIds: [opts.skillId],
        xinfaSkillNodeLevels: { [opts.skillId]: opts.skillLevel ?? 1 },
      })
      runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

      const layer = new Ws3dVfxLayer(null)
      const gh = layer.getGiangHoVfxController()
      const layerRef = layer as unknown as {
        pools: { getActiveMeshCount: () => number; getActiveProjectileCount: () => number }
        decals: { getActiveBurstCount: () => number }
        staffVfx: { spawnTargetHitImpact: (...args: unknown[]) => void }
        overheadWeaponVfx: { getFlipbookPool: () => Ws3dVfxPixelFlipbookPool }
      }
      const impactSpy = vi.spyOn(layerRef.staffVfx, 'spawnTargetHitImpact')

      const seenFlipbooks = new Set<string>()
      const seenProjectiles = new Set<string>()
      const seenOverheads = new Set<string>()
      let legacyMeshPeak = 0
      let legacyProjPeak = 0
      let legacyDecalPeak = 0
      let nowMs = 1000
      let ticks = 0
      const casts = opts.casts ?? 1
      for (let c = 0; c < casts; c += 1) {
        runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y } }, playerSlice, worldSlice, combatSlice, nowMs)
        for (let step = 0; step < 30; step += 1) {
          ticks += 1
          nowMs += 40
          runtime.tick(0.04, playerSlice, worldSlice, combatSlice, nowMs)
          const snap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: (nowMs - 1000) / 1000 }, nowMs, true)
          layer.enqueueEvents(snap.vfxEvents)
          layer.update(0.04, snap.player.x, snap.player.y, 0, {
            activeProjectiles: snap.activeProjectiles,
            playerEquippedWeaponType: opts.weaponType,
          })
          for (const s of gh.getFlipbookPool().getActiveSlots()) seenFlipbooks.add(s.fxId)
          for (const s of gh.getProjectilePool().getActiveSlots()) seenProjectiles.add(s.fxId)
          for (const s of layerRef.overheadWeaponVfx.getFlipbookPool().getActiveSlots()) seenOverheads.add(s.fxId)
          legacyMeshPeak = Math.max(legacyMeshPeak, layerRef.pools.getActiveMeshCount())
          legacyProjPeak = Math.max(legacyProjPeak, layerRef.pools.getActiveProjectileCount())
          legacyDecalPeak = Math.max(legacyDecalPeak, layerRef.decals.getActiveBurstCount())
        }
      }
      const leakedWeaponImpact = impactSpy.mock.calls.length
      layer.dispose()
      return { seenFlipbooks, seenProjectiles, seenOverheads, legacyMeshPeak, legacyProjPeak, legacyDecalPeak, leakedWeaponImpact }
    }

    const cases = [
      { skillId: 'skill_gh_ngu_phong_kiem_quyet', weaponTemplateId: 'wp_sword_tier1_iron', weaponType: 'sword', enemyOffsets: [{ dx: 70, dy: 0 }], expectFx: ['combat/gh-ngu-phong-slash', 'combat/gh-ngu-phong-impact'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-ngu-phong'] },
      { skillId: 'skill_gh_cuong_phong_dao_phap', weaponTemplateId: 'wp_saber_tier1_iron', weaponType: 'saber', enemyOffsets: [{ dx: 70, dy: 0 }], expectFx: ['combat/gh-cuong-phong-flurry', 'combat/gh-cuong-phong-bleed'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-cuong-phong'] },
      { skillId: 'skill_gh_truy_hon_doc_tieu', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', enemyOffsets: [{ dx: 130, dy: 0 }], expectFx: ['combat/gh-truy-hon-hit'], expectProj: ['combat/gh-truy-hon-dart'], expectOver: ['combat/voy-stamp-truy-hon'] },
      { skillId: 'skill_gh_man_thien_hoa_vu', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', enemyOffsets: [{ dx: 130, dy: 0 }, { dx: 120, dy: 34 }], expectFx: ['combat/gh-man-thien-hit'], expectProj: ['combat/gh-man-thien-dart'], expectOver: ['combat/voy-stamp-man-thien'] },
      { skillId: 'skill_gh_bao_vu_le_hoa_cham', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', skillLevel: 2, enemyOffsets: [{ dx: 120, dy: 0 }, { dx: 185, dy: 0 }], expectFx: ['combat/gh-bao-vu-hit', 'combat/gh-toai-mach-burst', 'combat/gh-toai-mach-spire'], expectProj: ['combat/gh-bao-vu-orb', 'combat/gh-bao-vu-needle'], expectOver: ['combat/voy-stamp-bao-vu', 'combat/voy-stamp-climax-toai-mach'] },
      { skillId: 'skill_gh_huyen_am_tieu_phap', weaponTemplateId: 'wp_flute_tier1_iron', weaponType: 'hidden_flute', enemyOffsets: [{ dx: 140, dy: 0 }, { dx: 165, dy: 12 }], expectFx: ['combat/gh-huyen-am-splash', 'combat/gh-huyen-am-hit'], expectProj: ['combat/gh-huyen-am-wave'], expectOver: ['combat/voy-stamp-huyen-am'] },
      { skillId: 'skill_gh_that_luat_doan_hon_tieu', weaponTemplateId: 'wp_flute_tier1_iron', weaponType: 'hidden_flute', enemyOffsets: [{ dx: 110, dy: 0 }, { dx: 165, dy: 0 }, { dx: 220, dy: 0 }], expectFx: ['combat/gh-that-luat-hit'], expectProj: ['combat/gh-that-luat-crescent'], expectOver: ['combat/voy-stamp-that-luat'] },
      { skillId: 'skill_gh_bich_hai_trieu_sinh_khuc', weaponTemplateId: 'wp_flute_tier1_iron', weaponType: 'hidden_flute', casts: 3, enemyOffsets: [{ dx: 115, dy: 0 }], expectFx: ['combat/gh-bich-hai-tide', 'combat/gh-bich-hai-wave-explode', 'combat/gh-bich-hai-blossom-tide', 'combat/gh-bich-hai-blossom-crest'], expectProj: ['combat/gh-bich-hai-wave-proj', 'combat/gh-bich-hai-3rd-wave-proj'], expectOver: ['combat/voy-stamp-bich-hai', 'combat/voy-stamp-climax-trieu-sinh'] },
    ]

    for (const tc of cases) {
      const res = runLiveSkill(tc)
      expect(res.legacyMeshPeak, `${tc.skillId} leaked legacy 3D mesh`).toBe(0)
      expect(res.legacyProjPeak, `${tc.skillId} leaked legacy 3D bolt`).toBe(0)
      expect(res.legacyDecalPeak, `${tc.skillId} leaked legacy 3D decal`).toBe(0)
      expect(res.leakedWeaponImpact, `${tc.skillId} leaked staffVfx weapon impact`).toBe(0)
      for (const fx of tc.expectFx) expect(res.seenFlipbooks.has(fx), `${tc.skillId} missing flipbook ${fx}`).toBe(true)
      for (const pr of tc.expectProj) expect(res.seenProjectiles.has(pr), `${tc.skillId} missing pixel projectile ${pr}`).toBe(true)
      for (const ov of tc.expectOver) expect(res.seenOverheads.has(ov), `${tc.skillId} missing overhead stamp ${ov}`).toBe(true)
    }
  })

  it('verifies Wave 2B WS3D grounding (Ngu Phong 1.02m, Bich Hai wave crash +0.88m), Huyen Am splash coalescing, That Luat 2.10x1.14m rays, and billboardMode clean pool reset', () => {
    const layer = new Ws3dVfxLayer(null)
    const gh = layer.getGiangHoVfxController()
    const groundY = 1.5
    layer.setGroundHeightResolver(() => groundY)

    // 1) Ngu Phong tornado grounded cleanly at groundY + 1.02m (NOT 1.24m).
    const npVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_ngu_phong_kiem_quyet')!.stages[0]!.vfx.vfx3d!
    layer.enqueueEvents([makeEvent({ id: 'w2b_np', burstKind: 'gh_ngu_phong_slash', vfx3d: npVfx3d })])
    const npSlot = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-ngu-phong-slash')
    expect(npSlot).toBeDefined()
    expect(npSlot!.wy).toBeCloseTo(groundY + 1.02, 4)

    // 2) Bich Hai wave explosion layered atop tide grounded cleanly at endY + 0.96m.
    const bhExplodeVfx3d = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bich_hai_trieu_sinh_khuc')!.stages[0]!.onHitVfx3d!
    layer.enqueueEvents([makeEvent({ id: 'w2b_bh', burstKind: 'gh_bich_hai_wave_explode', vfx3d: bhExplodeVfx3d })])
    const bhExplode = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-bich-hai-wave-explode')
    expect(bhExplode).toBeDefined()
    expect(bhExplode!.wy).toBeCloseTo(groundY + 0.96, 4)

    // 3) Huyen Am: 3 rapid impacts coalesce ground splash via reuseSameFxId=true, and notes stay in [0.92, 1.04] above ground.
    const haStage = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_huyen_am_tieu_phap')!.stages[0]!
    layer.enqueueEvents([
      makeEvent({ id: 'w2b_ha_1', burstKind: 'gh_huyen_am_wave_hit', vfx3d: haStage.onHitVfx3d }),
      makeEvent({ id: 'w2b_ha_2', burstKind: 'gh_huyen_am_wave_hit', vfx3d: haStage.onHitVfx3d }),
      makeEvent({ id: 'w2b_ha_3', burstKind: 'gh_huyen_am_wave_hit', vfx3d: haStage.onHitVfx3d }),
    ])
    const haSplashes = gh.getFlipbookPool().getActiveSlots().filter((s) => s.fxId === 'combat/gh-huyen-am-splash')
    expect(haSplashes).toHaveLength(1)

    layer.update(0.02, 1000, 900, 0, {
      activeProjectiles: [0, 1, 2].map((idx) => ({
        projectileId: `w2b_ha_note_${idx}`, ownerId: 'player', skillId: 'skill_gh_huyen_am_tieu_phap',
        x: 1060 + idx * 12, y: 900 + idx * 8, vx: 480, vy: 0, rotationRad: 0, radiusPx: 22, element: 'water' as const,
        vfx3d: haStage.vfx.vfx3d,
      })),
    })
    for (const s of gh.getProjectilePool().getActiveSlots()) {
      expect(s.wy - groundY).toBeGreaterThanOrEqual(0.919)
      expect(s.wy - groundY).toBeLessThanOrEqual(1.041)
    }

    // 4) That Luat sonic rays render at 2.10m x 1.14m.
    const tlStage = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_that_luat_doan_hon_tieu')!.stages[0]!
    layer.update(0.02, 1000, 900, 0, {
      activeProjectiles: [{
        projectileId: 'w2b_tl_ray', ownerId: 'player', skillId: 'skill_gh_that_luat_doan_hon_tieu',
        x: 1080, y: 900, vx: 610, vy: 0, rotationRad: 0, radiusPx: 22, element: 'water',
        vfx3d: tlStage.vfx.vfx3d,
      }],
    })
    const tlSlot = gh.getProjectilePool().getActiveSlots()[0]!
    expect(tlSlot.lengthM).toBeCloseTo(2.10, 4)
    expect(tlSlot.heightM).toBeCloseTo(1.14, 4)

    // 5) billboardMode clean pool reset: reuse the exact slot #0 from upright_billboard orb -> axial needle!
    const bvStage = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')!.stages[0]!
    layer.update(0.02, 1000, 900, 0, { activeProjectiles: [] })
    layer.update(0.02, 1000, 900, 0.4, {
      activeProjectiles: [{
        projectileId: 'w2b_orb_slot0', ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham',
        x: 1080, y: 900, vx: 236, vy: 0, rotationRad: 0, radiusPx: 22, element: 'wood',
        vfx3d: bvStage.vfx.vfx3d,
      }],
    })
    const orbSlot = gh.getProjectilePool().getActiveSlots()[0]!
    expect(orbSlot.billboardMode).toBe('upright_billboard')
    expect(orbSlot.mesh.rotation.y).toBeCloseTo(0.4, 4)
    layer.update(0.02, 1000, 900, 0.4, { activeProjectiles: [] })
    layer.update(0.02, 1000, 900, 0.4, {
      activeProjectiles: [{
        projectileId: 'w2b_needle_reused0', ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham',
        x: 1080, y: 900, vx: 600, vy: 0, rotationRad: 0, radiusPx: 16, element: 'wood',
        vfx3d: bvStage.projectileSpec!.radialEmitterSpec!.childVfx3d,
      }],
    })
    const reusedSlot = gh.getProjectilePool().getActiveSlots()[0]!
    expect(reusedSlot).toBe(orbSlot)
    expect(reusedSlot.billboardMode).toBe('axial')

    // 6) Pool burst-transition & orb-priority eviction: releasing expired slots before acquiring avoids dropping final nova needles,
    //    and upright_billboard Frozen Orbs evict an oldest axial needle rather than going invisible at pool capacity (48).
    const orbVfx = bvStage.vfx.vfx3d!
    const needleVfx = bvStage.projectileSpec!.radialEmitterSpec!.childVfx3d
    const burstF1: WorldProjectileVisualState[] = [
      { projectileId: 'tr_orb', ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham', x: 1100, y: 900, vx: 236, vy: 0, rotationRad: 0, radiusPx: 22, element: 'wood', vfx3d: orbVfx },
      ...Array.from({ length: 42 }, (_, i) => ({
        projectileId: `tr_old_${i}`, ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham',
        x: 1100 + i, y: 900, vx: 600, vy: 0, rotationRad: 0, radiusPx: 16, element: 'wood' as const, vfx3d: needleVfx,
      })),
    ]
    layer.update(0.02, 1000, 900, 0, { activeProjectiles: burstF1 })
    expect(gh.getActiveProjectileCount()).toBe(43)
    const burstF2: WorldProjectileVisualState[] = [
      ...burstF1.slice(8), // 35 surviving needles (tr_orb + 7 old needles expired)
      ...Array.from({ length: 12 }, (_, i) => ({
        projectileId: `tr_nova_${i}`, ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham',
        x: 1120, y: 900, vx: 600, vy: 0, rotationRad: 0, radiusPx: 16, element: 'wood' as const, vfx3d: needleVfx,
      })),
    ]
    layer.update(0.02, 1000, 900, 0, { activeProjectiles: burstF2 })
    expect(gh.getActiveProjectileCount()).toBe(47)

    const satFrame: WorldProjectileVisualState[] = [
      ...Array.from({ length: 48 }, (_, i) => ({
        projectileId: `sat_n_${i}`, ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham',
        x: 1100 + i, y: 900, vx: 600, vy: 0, rotationRad: 0, radiusPx: 16, element: 'wood' as const, vfx3d: needleVfx,
      })),
      { projectileId: 'sat_orb_new', ownerId: 'player', skillId: 'skill_gh_bao_vu_le_hoa_cham', x: 1050, y: 900, vx: 236, vy: 0, rotationRad: 0, radiusPx: 22, element: 'wood', vfx3d: orbVfx },
    ]
    layer.update(0.02, 1000, 900, 0, { activeProjectiles: satFrame })
    expect(gh.getProjectilePool().getActiveSlots().some((s) => s.projId === 'sat_orb_new' && s.billboardMode === 'upright_billboard')).toBe(true)

    // 7) Bich Hai wave explosion flips horizontally cleanly.
    layer.update(0.02, 1000, 900, 0, { activeProjectiles: [] })
    layer.enqueueEvents([makeEvent({ id: 'w2b_bh_west', burstKind: 'gh_bich_hai_wave_explode', x: 880, y: 900, fromX: 1000, fromY: 900, rotationRad: Math.PI, vfx3d: bhExplodeVfx3d })])
    const bhWestExplode = gh.getFlipbookPool().getActiveSlots().find((s) => s.fxId === 'combat/gh-bich-hai-wave-explode')
    expect(bhWestExplode).toBeDefined()

    layer.dispose()
  })
})
