// Comprehensive Slice C unit & integration tests for ALL 15 Sect [1] Auto HD-2D Pixel Art VFX skills
// (9 Thieu Lam + 6 Vo Dang), split Climax presets/stamps/SFX, strict zero-boot lazy-loading,
// and compact HD-2D pixel overhead/torso target-stack pip clusters (Tam Gioi, Chan Vo, Bat Quai).

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildFallbackPlayerAssembledStats } from '@/core/combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '@/core/contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import type { SkillVfxEvent, WorldActorVisualState, WorldEnemySpawnSpec } from '@/core/contracts/worldRuntime'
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
import { DEFAULT_WS3D_COORD_MAPPER } from './ws3dProtoSchema'
import { SKILL_PREVIEW_CATALOG_BY_ID } from './ws3dSkillPreviewCatalog'
import { Ws3dSkillPreviewDriver } from './ws3dSkillPreviewDriver'
import { Ws3dTargetStackPipPool } from './ws3dTargetStackPips'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { resolveOverheadWeaponSpec, Ws3dOverheadWeaponVfxController } from './ws3dVfxOverheadWeapon'
import { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { DEFAULT_FALLBACK_GRID_BY_ID } from './ws3dVfxPixelFlipbookRegistry'
import { isLegacyWeaponImpactSuppressedPreset, resolveVfxEventRadiusM } from './ws3dVfxScalePolicy'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const SLICE_C_COMBAT_FX_IDS = [
  // 24 Thieu Lam sheets
  'combat/tl-saber-phuc-ma',
  'combat/tl-saber-phuc-ma-hit',
  'combat/tl-thien-truc-arc',
  'combat/tl-saber-wave-proj',
  'combat/tl-saber-wave-hit',
  'combat/tl-tam-gioi-cleave',
  'combat/tl-tam-gioi-wave-proj',
  'combat/tl-tam-gioi-detonate-ring',
  'combat/tl-tam-gioi-detonate-burst',
  'combat/tl-fist-phuc-ho',
  'combat/tl-fist-phuc-ho-shoulder',
  'combat/tl-dai-luc-palm-cone',
  'combat/tl-dai-luc-seal',
  'combat/tl-ban-nhuoc-palm-wave',
  'combat/tl-sky-buddha-palm-drop',
  'combat/tl-sky-buddha-crater',
  'combat/tl-staff-vi-da',
  'combat/tl-staff-vi-da-hit',
  'combat/tl-staff-phong-ma-cyclone',
  'combat/tl-staff-phong-ma-whirl',
  'combat/tl-phuc-ma-18-spin',
  'combat/tl-phuc-ma-18-spin-outer',
  'combat/tl-phuc-ma-18-slam-ring',
  'combat/tl-phuc-ma-18-slam-pillar',
  'combat/tl-staff-deflect-flash',
  // 18 Vo Dang sheets
  'combat/vd-sword-than-mon',
  'combat/vd-sword-than-mon-hit',
  'combat/vd-cv-flying-sword',
  'combat/vd-cv-sword-hit',
  'combat/vd-cv-trigram-spark',
  'combat/vd-bac-dau-grand-sword',
  'combat/vd-bac-dau-constellation',
  'combat/vd-thai-cuc-kiem-arc',
  'combat/vd-thai-cuc-kiem-array',
  'combat/vd-thai-cuc-kiem-seal',
  'combat/vd-quyen-mien-palm',
  'combat/vd-quyen-bat-quai-yin',
  'combat/vd-quyen-bat-quai-yang',
  'combat/vd-bat-quai-yinyang-burst',
  'combat/vd-bat-quai-yinyang-flash',
  'combat/vd-quyen-thai-cuc-palm',
  'combat/vd-thai-cuc-quyen-vortex',
  'combat/vd-thai-cuc-quyen-ground',
  // 5 Vo Dang Branch 3 (Thu Phap Diem Huyet) 4x2 8F sheets (+ 8x22 24-char stroke atlas lazy-loaded on cast)
  'combat/vd-but-huyen-hu-circle',
  'combat/vd-but-ngan-cau-hit',
  'combat/vd-but-thiet-hoach-seal',
  'combat/vd-ytdl-char-drop-hit',
  'combat/vd-ytdl-seal-ground-imprint',
  'combat/vd-ytdl-seal-air-shockwave',
] as const

const SLICE_C_CLIMAX_STAMP_IDS = [
  'combat/voy-stamp-climax-phuc-ma-con',
  'combat/voy-stamp-climax-thai-cuc-kiem',
  'combat/voy-stamp-climax-thai-cuc-quyen',
  'combat/voy-stamp-climax-thiet-hoach',
  'combat/voy-stamp-climax-y-thien',
] as const

function makePlayer(): WorldActorVisualState {
  return {
    id: 'player', kind: 'player', templateId: 'hero', spritePackId: 'ws3d_hero_v1', displayName: 'Hero',
    x: 1000, y: 900, facing: 'east', pose: 'idle', hp: 500, maxHp: 500, mp: 150, maxMp: 150,
    ward: 0, earthArmor: 0, alive: true, moveSpeedPxPerSec: 180, isMoving: false, isResting: false,
    isSelectedTarget: false, hitFlashRemainingMs: 0, activeSeals: [],
  }
}

function makeEnemy(
  id: string,
  debuffs: NonNullable<WorldActorVisualState['activeDebuffs']>,
  overrides: Partial<WorldActorVisualState> = {},
): WorldActorVisualState {
  return {
    id, kind: 'enemy', templateId: 'mob_dummy', spritePackId: 'mob_bandit', displayName: 'Target',
    x: 1120, y: 900, facing: 'west', pose: 'idle', hp: 1000, maxHp: 1000, mp: 0, maxMp: 0,
    ward: 0, earthArmor: 0, alive: true, moveSpeedPxPerSec: 0, isMoving: false, isResting: false,
    isSelectedTarget: true, hitFlashRemainingMs: 0, activeSeals: [], tier: 'normal',
    activeDebuffs: debuffs,
    ...overrides,
  }
}

function makeEvent(overrides: Partial<SkillVfxEvent> & { readonly burstKind: string }): SkillVfxEvent {
  return {
    id: overrides.id ?? `sc_evt_${overrides.burstKind}`,
    seq: overrides.seq ?? 1,
    kind: overrides.kind ?? 'skill_burst',
    burstKind: overrides.burstKind,
    vfxPackId: null,
    x: overrides.x ?? 1120,
    y: overrides.y ?? 900,
    fromX: overrides.fromX ?? 1000,
    fromY: overrides.fromY ?? 900,
    rotationRad: overrides.rotationRad ?? 0,
    radiusPx: overrides.radiusPx ?? 82,
    worldScale: overrides.worldScale ?? 0.95,
    anchorPlane: overrides.anchorPlane ?? 'body_25d',
    verticalOffsetPx: overrides.verticalOffsetPx ?? -14,
    element: overrides.element ?? 'physical',
    delayMs: overrides.delayMs ?? 0,
    ttlMs: overrides.ttlMs ?? 520,
    ...(overrides.vfx3d ? { vfx3d: overrides.vfx3d } : {}),
  }
}

describe('Slice C: 15 Sect [1] Auto HD-2D VFX, Split Climax Stamps/SFX, and Target-Stack Pips', () => {
  it('registers all 42 Sect HD-2D flipbooks (16 FPS 4x2) and 3 new Climax Vo Y stamps (16 FPS 4x3) in fallback registry', () => {
    const IMPLOSION_12F_IDS = new Set<string>(['combat/vd-but-ngan-cau-hit', 'combat/vd-but-thiet-hoach-seal'])
    for (const fxId of SLICE_C_COMBAT_FX_IDS) {
      const meta = DEFAULT_FALLBACK_GRID_BY_ID[fxId]
      expect(meta, `missing fallback grid entry ${fxId}`).toBeDefined()
      const is12fImplosion = IMPLOSION_12F_IDS.has(fxId)
      expect(meta!.fps).toBe(is12fImplosion ? 20 : 16)
      expect(meta!.cols).toBe(4)
      expect(meta!.rows).toBe(is12fImplosion ? 3 : 2)
      expect(meta!.frameCount).toBe(is12fImplosion ? 12 : 8)
      expect((meta!.sheet.startsWith('tl_') || meta!.sheet.startsWith('vd_')) && meta!.sheet.endsWith('.webp')).toBe(true)
    }
    for (const stampId of SLICE_C_CLIMAX_STAMP_IDS) {
      const meta = DEFAULT_FALLBACK_GRID_BY_ID[stampId]
      expect(meta, `missing climax stamp entry ${stampId}`).toBeDefined()
      expect(meta!.fps).toBe(16)
      expect(meta!.cols).toBe(4)
      expect(meta!.rows).toBe(3)
      expect(meta!.frameCount).toBe(12)
      expect(meta!.sheet.startsWith('voy_stamp_climax_') && meta!.sheet.endsWith('.webp')).toBe(true)
    }
  })

  it('strictly lazy-loads all Sect sheets and new climax stamps (0 preloaded at boot, per-skill load on first cast)', async () => {
    const requestedUrls: string[] = []
    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      assetRev: '20261214',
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

    const bootSectLoads = requestedUrls.filter(
      (u) => /\/assets\/hd2d\/fx\/(tl_|vd_|voy_stamp_climax_phuc_ma_con|voy_stamp_climax_thai_cuc_kiem|voy_stamp_climax_thai_cuc_quyen|voy_stamp_climax_thiet_hoach|voy_stamp_climax_y_thien)/.test(u),
    )
    expect(bootSectLoads).toHaveLength(0)

    const preloadedIds = preloadSpy.mock.calls.flatMap((call) => call[0] ?? [])
    for (const id of [...SLICE_C_COMBAT_FX_IDS, ...SLICE_C_CLIMAX_STAMP_IDS]) {
      expect(preloadedIds).not.toContain(id)
    }
    preloadSpy.mockRestore()

    // First cast of Phuc Ma Thap Bat Con climax lazy-loads its sheets + dedicated climax stamp!
    layer.enqueueEvents([makeEvent({ id: 'vfx_v34_fpc_1', burstKind: 'tl_phuc_ma_18_slam', worldScale: 1.0 })])
    await new Promise((r) => setTimeout(r, 25))
    expect(requestedUrls.some((u) => u.includes('tl_phuc_ma_18_slam_ring.webp'))).toBe(true)
    expect(requestedUrls.some((u) => u.includes('tl_phuc_ma_18_slam_pillar.webp'))).toBe(true)
    expect(requestedUrls.some((u) => u.includes('voy_stamp_climax_phuc_ma_con.webp'))).toBe(true)
    // Uncast Vo Dang sheets remain unloaded!
    expect(requestedUrls.some((u) => u.includes('vd_thai_cuc_'))).toBe(false)

    layer.dispose()
  })

  it('splits Thai Cuc Kiem vs Thai Cuc Quyen climax visuals & stamps cleanly, wires Phuc Ma 18 Con climax SFX/stamp/deflect, and fixes invisible vd_thai_cuc_auto_silent', () => {
    // 1) Split Overhead Vo Y Climax Stamps
    const kiemStamp = resolveOverheadWeaponSpec(makeEvent({ id: 'vfx_skill_tck', burstKind: 'vd_thai_cuc_kiem_climax' }), 'sword')
    const quyenStamp = resolveOverheadWeaponSpec(makeEvent({ id: 'vfx_skill_tcq', burstKind: 'vd_thai_cuc_quyen_climax' }), 'fist')
    const phucMaStamp = resolveOverheadWeaponSpec(makeEvent({ id: 'vfx_v34_fpc_pm', burstKind: 'tl_phuc_ma_18_slam' }), 'spear_staff')
    expect(kiemStamp?.fxId).toBe('combat/voy-stamp-climax-thai-cuc-kiem')
    expect(quyenStamp?.fxId).toBe('combat/voy-stamp-climax-thai-cuc-quyen')
    expect(kiemStamp?.fxId).not.toBe(quyenStamp?.fxId)
    expect(phucMaStamp?.fxId).toBe('combat/voy-stamp-climax-phuc-ma-con')
    expect(phucMaStamp?.tier).toBe('climax')

    // 2) Phuc Ma Thap Bat Con continuous mobile spin channel + F9 kite preview support
    const pmSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('thieu_lam_phuc_ma_thap_bat_con')!
    expect(pmSpec.stages[0]?.channelSpec?.continuousUntilStopped).toBe(true)
    expect(SKILL_PREVIEW_CATALOG_BY_ID.get('thieu_lam_phuc_ma_thap_bat_con')?.hasKite).toBe(true)
    const driver = new Ws3dSkillPreviewDriver()
    driver.trigger('thieu_lam_phuc_ma_thap_bat_con', 'kite', makePlayer(), 0)
    const stepped = driver.step(0.016, makePlayer())
    expect(stepped.events[0]?.burstKind).toBe('tl_phuc_ma_18_spin')
    expect(stepped.playerForActorLayer.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_move')

    // 3) Distinct Thai Cuc Kiem (Expanding flat-ground spinning Bagua ring + Bagua hit) vs Thai Cuc Quyen (Phase 1 gather -> Phase 2 ground+ink burst)
    const layer = new Ws3dVfxLayer(null)
    const tckClimaxVfx = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_thai_cuc_kiem')!.everyNthCastClimax!.vfx3d
    layer.enqueueEvents([makeEvent({ id: 'tck_c3', burstKind: 'vd_thai_cuc_kiem_climax', element: 'earth', vfx3d: tckClimaxVfx })])
    layer.update(0.05, 1000, 900, 0, {
      activeProjectiles: [{
        projectileId: 'proj_tck_c3', ownerId: 'player', skillId: 'vo_dang_thai_cuc_kiem',
        x: 1050, y: 900, vx: 340, vy: 0, rotationRad: 0, radiusPx: 112, element: 'earth', vfx3d: tckClimaxVfx,
      }],
    })
    const kiemProj = layer.getVoDangPixelVfxController().getProjectilePool().getActiveSlots()
    expect(kiemProj.some((s) => s.fxId === 'combat/vd-thai-cuc-kiem-cuucung-outer' && s.groundFlat && s.secondaryLayer?.fxId === 'combat/vd-thai-cuc-kiem-taiji-inner')).toBe(true)
    expect(layer.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-thai-cuc-quyen-vortex')).toBe(false)

    // Clear and cast Thai Cuc Quyen Climax
    for (let i = 0; i < 10; i += 1) layer.update(0.1, 1000, 900, 0, { activeProjectiles: [] })
    layer.enqueueEvents([makeEvent({ id: 'tcq_c3', burstKind: 'vd_thai_cuc_quyen_climax', element: 'earth' })])
    layer.update(0.05, 1000, 900, 0)
    const quyenIds = new Set(layer.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots().map((s) => s.fxId))
    expect(quyenIds.has('combat/vd-thai-cuc-quyen-vortex')).toBe(false)
    expect(quyenIds.has('combat/vd-thai-cuc-quyen-ground')).toBe(true)
    expect(quyenIds.has('combat/vd-thai-cuc-kiem-array')).toBe(false)

    // 4) Zero vertical vd-thai-cuc-kiem-bagua-hit billboard spawned even if legacy burst event arrives
    for (let i = 0; i < 10; i += 1) layer.update(0.1, 1000, 900, 0)
    layer.enqueueEvents([makeEvent({ id: 'tck_hit', burstKind: 'vd_thai_cuc_kiem_bagua_hit' })])
    layer.update(0.05, 1000, 900, 0)
    expect(layer.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/vd-thai-cuc-kiem-bagua-hit')).toBe(false)

    // 5) Alternating Yin vs Yang on Bat Quai Du Than Chuong
    for (let i = 0; i < 10; i += 1) layer.update(0.1, 1000, 900, 0)
    const bqSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_bat_quai_du_than_chuong')!
    layer.enqueueEvents([
      makeEvent({ id: 'bq_yin', burstKind: 'vd_quyen_bat_quai_palm', vfx3d: bqSpec.stages[0]!.vfx.vfx3d }),
      makeEvent({ id: 'bq_yang', burstKind: 'vd_quyen_bat_quai_palm', vfx3d: bqSpec.stages[1]!.vfx.vfx3d }),
    ])
    layer.update(0.05, 1000, 900, 0)
    const bqIds = new Set(layer.getVoDangPixelVfxController().getFlipbookPool().getActiveSlots().map((s) => s.fxId))
    expect(bqIds.has('combat/vd-quyen-bat-quai-yin')).toBe(true)
    expect(bqIds.has('combat/vd-quyen-bat-quai-yang')).toBe(true)

    // 6) HD-2D deflection flash on parry_clash with 0 legacy 3D shield_dome
    layer.enqueueEvents([makeEvent({ id: 'pc_1', kind: 'parry_clash', burstKind: 'parry_clash' })])
    layer.update(0.05, 1000, 900, 0)
    expect(layer.getThieuLamVfxController().getFlipbookPool().getActiveSlots().some((s) => s.fxId === 'combat/tl-staff-deflect-flash')).toBe(true)
    const legacyPools = (layer as unknown as { pools: { getActiveMeshCount: () => number } }).pools
    expect(legacyPools.getActiveMeshCount()).toBe(0)

    layer.dispose()
  })

  it('handles 2.0x attack-speed climax guard, rapid skill switching, canonical Slice C preset aliases, and legacy weapon-impact alias suppression', () => {
    // 1) All canonical Slice C alias presets resolve exact bespoke/climax stamps (zero basic fallback!)
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a1', burstKind: 'tl_saber_phuc_ma' }), 'saber')?.fxId).toBe('combat/voy-stamp-phuc-ma')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a2', burstKind: 'tl_fist_phuc_ho' }), 'fist')?.fxId).toBe('combat/voy-stamp-phuc-ho')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a3', burstKind: 'tl_staff_vi_da' }), 'spear_staff')?.fxId).toBe('combat/voy-stamp-vi-da')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a4', burstKind: 'vd_sword_than_mon' }), 'sword')?.fxId).toBe('combat/voy-stamp-than-mon')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a5', burstKind: 'vd_bac_dau_dai_kiem_giang' }), 'sword')?.fxId).toBe('combat/voy-stamp-climax-bac-dau')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a6', burstKind: 'vd_thai_cuc_kiem_arc' }), 'sword')?.fxId).toBe('combat/voy-stamp-thai-cuc-kiem')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a7', burstKind: 'vd_quyen_bat_quai_yin' }), 'fist')?.fxId).toBe('combat/voy-stamp-bat-quai')
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'a8', burstKind: 'vd_quyen_bat_quai_yang' }), 'fist')?.fxId).toBe('combat/voy-stamp-bat-quai')
    // Auxiliary spark / deflection presets NEVER spawn bogus basic overhead weapon stamps!
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'aux_trig', burstKind: 'vd_cv_trigram_spark' }), 'sword')).toBeNull()
    expect(resolveOverheadWeaponSpec(makeEvent({ id: 'aux_defl', burstKind: 'tl_staff_deflect_flash' }), 'spear_staff')).toBeNull()

    // 2) Alias radius cap & legacy staffVfx.spawnTargetHitImpact suppression
    const grandVfx3d = {
      ...V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.stages[0]!.skyConstellationBarrageSpec!.swordImpactVfx3d,
      presetId: 'vd_bac_dau_dai_kiem_giang',
    }
    const grandEvt = makeEvent({ id: 'g_alias', burstKind: 'vd_bac_dau_dai_kiem_giang', radiusPx: 120, worldScale: 1.0, vfx3d: grandVfx3d })
    expect(resolveVfxEventRadiusM({ ...grandEvt, vfx3d: { ...grandEvt.vfx3d!, presetId: 'vd_bac_dau_dai_kiem_giang' } })).toBeGreaterThan(1.5)
    expect(isLegacyWeaponImpactSuppressedPreset('vd_dinh_giang_1')).toBe(true)
    expect(isLegacyWeaponImpactSuppressedPreset('vd_dinh_giang_3')).toBe(true)

    // 3) 2.0x attack speed climax guard: protects same-tick same-kind base stamp, never blocks skill switch or 0.22s next cast!
    const bank = new Ws3dVfxAssetBank(null)
    const overhead = new Ws3dOverheadWeaponVfxController(bank)
    overhead.setAttackSpeed(2.0)

    // Detonation fires Tinh Viem climax stamp (saber)
    expect(overhead.onSkillEvent(makeEvent({ id: 'vfx_v34_det_1', burstKind: 'tl_tam_gioi_detonate' }), 'saber')).toBe(true)
    expect(overhead.getFlipbookPool().getActiveSlots()[0]?.fxId).toBe('combat/voy-stamp-climax-tinh-viem')
    // Same-tick (0.02s later) same-weapon base cleave stamp is guarded so Tinh Viem is NOT clobbered
    overhead.update(0.02, 0, 0, 0, 0)
    expect(overhead.onSkillEvent(makeEvent({ id: 'base_same_tick', burstKind: 'tl_tam_gioi_cleave' }), 'saber')).toBe(false)
    expect(overhead.getFlipbookPool().getActiveSlots()[0]?.fxId).toBe('combat/voy-stamp-climax-tinh-viem')
    // Rapid skill switch to a DIFFERENT weapon (staff Vi Da) 0.04s later is NEVER blocked
    overhead.update(0.02, 0, 0, 0, 0)
    expect(overhead.onSkillEvent(makeEvent({ id: 'switch_staff', burstKind: 'vd_auto_dinh_giang_1' }), 'spear_staff')).toBe(true)
    expect(overhead.getFlipbookPool().getActiveSlots()[0]?.fxId).toBe('combat/voy-stamp-vi-da')

    // Re-trigger Tinh Viem at 2.0x AS, advance 0.22s (AS cadence floor) -> follow-up saber cast is NEVER blocked!
    expect(overhead.onSkillEvent(makeEvent({ id: 'vfx_v34_det_2', burstKind: 'tl_tam_gioi_detonate' }), 'saber')).toBe(true)
    overhead.update(0.08, 0, 0, 0, 0)
    overhead.update(0.08, 0, 0, 0, 0)
    overhead.update(0.06, 0, 0, 0, 0)
    expect(overhead.onSkillEvent(makeEvent({ id: 'next_saber_cast', burstKind: 'tl_tam_gioi_cleave' }), 'saber')).toBe(true)
    expect(overhead.getFlipbookPool().getActiveSlots()[0]?.fxId).toBe('combat/voy-stamp-tam-gioi')

    overhead.dispose()
    bank.dispose()
  })

  it('renders crisp sRGB nearest-neighbor overhead/torso pixel Target-Stack Pip Clusters (Tam Gioi, Chan Vo, Bat Quai) with real-combat primed flash and boss clearance', () => {
    const pool = new Ws3dTargetStackPipPool()
    const groundFn = () => 0.5

    // Normal enemy Tam Gioi 1/3 (not flashing) vs 2/3 (real-combat primed before 3rd-hit detonation -> flashing!),
    // humanoid Boss (2.15m) with Chan Vo 6/7 flashing, tall Boss (2.37m boss_tu_tuong_co_ton) with Chan Vo 5/7,
    // and Bat Quai 1/2 (real-combat primed before 2nd-hit Luong Nghi Chan -> flashing!).
    const eTam1 = makeEnemy('mob_tam_1', [{ debuffId: 'tam_gioi_tinh_viem', visualKind: 'v34_target_stack', stacks: 1, maxStacks: 3 }])
    const eTam2 = makeEnemy('mob_tam_2', [{ debuffId: 'tam_gioi_tinh_viem', visualKind: 'v34_target_stack', stacks: 2, maxStacks: 3 }])
    const eBoss = makeEnemy('boss_cv', [{ debuffId: 'bac_dau_that_tinh', visualKind: 'v34_target_stack', stacks: 6, maxStacks: 7 }], { tier: 'boss', spritePackId: 'boss_gold_metal' })
    const eTallBoss = makeEnemy('boss_tall', [{ debuffId: 'bac_dau_that_tinh', visualKind: 'v34_target_stack', stacks: 5, maxStacks: 7 }], { tier: 'boss', spritePackId: 'boss_tu_tuong_co_ton' })
    const eBat = makeEnemy('mob_bq', [{ debuffId: 'luong_nghi_chan', visualKind: 'v34_target_stack', stacks: 1, maxStacks: 2 }])

    pool.syncEnemies([eTam1, eTam2, eBoss, eTallBoss, eBat], DEFAULT_WS3D_COORD_MAPPER, groundFn, 0.05, 0.4)
    expect(pool.getActiveCount()).toBe(5)

    const tam1Snap = pool.getActiveSnapshotsForEnemy('mob_tam_1')[0]!
    expect(tam1Snap.kind).toBe('tam_gioi_tinh_viem')
    expect(tam1Snap.stacks).toBe(1)
    expect(tam1Snap.flashing).toBe(false)
    // Strictly below normal enemy nameplate bottom (~gy + 2.31m) and above head (~gy + 1.55m)
    expect(tam1Snap.wy).toBeGreaterThan(0.5 + 1.85)
    expect(tam1Snap.wy).toBeLessThan(0.5 + 2.10)

    const tam2Snap = pool.getActiveSnapshotsForEnemy('mob_tam_2')[0]!
    expect(tam2Snap.stacks).toBe(2)
    expect(tam2Snap.flashing).toBe(true)

    const cvSnap = pool.getActiveSnapshotsForEnemy('boss_cv')[0]!
    expect(cvSnap.kind).toBe('bac_dau_that_tinh')
    expect(cvSnap.stacks).toBe(6)
    expect(cvSnap.flashing).toBe(true)
    // Humanoid boss (~2.17m head, nameplate at ~3.09m): pip sits cleanly above boss crown (~gy + 2.54m) & below nameplate!
    expect(cvSnap.wy).toBeGreaterThan(0.5 + 2.45)
    expect(cvSnap.wy).toBeLessThan(0.5 + 2.70)

    const tallSnap = pool.getActiveSnapshotsForEnemy('boss_tall')[0]!
    expect(tallSnap.flashing).toBe(false)
    // Tall beast boss (2.37m head, nameplate at 3.29m): pip clears taller crown (~gy + 2.68m)!
    expect(tallSnap.wy).toBeGreaterThan(cvSnap.wy + 0.10)
    expect(tallSnap.wy).toBeLessThan(0.5 + 2.85)

    const bqSnap = pool.getActiveSnapshotsForEnemy('mob_bq')[0]!
    expect(bqSnap.kind).toBe('luong_nghi_chan')
    expect(bqSnap.stacks).toBe(1)
    expect(bqSnap.flashing).toBe(true)

    // Verify every rendered texture is SRGBColorSpace nearest-neighbor DataTexture with toneMapped=false (zero double-gamma washout!)
    for (const mesh of pool.getActiveMeshes()) {
      const mat = mesh.material as THREE.ShaderMaterial
      expect(mat.toneMapped).toBe(false)
      const tex = mat.uniforms.uMap?.value as THREE.DataTexture
      expect(tex).toBeInstanceOf(THREE.DataTexture)
      expect(tex.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(tex.magFilter).toBe(THREE.NearestFilter)
      expect(tex.minFilter).toBe(THREE.NearestFilter)
      expect(mesh.rotation.y).toBeCloseTo(0.4, 4)
    }

    // Multi-stack target spreads side-by-side cleanly!
    const multiEnemy = makeEnemy('mob_multi', [
      { debuffId: 'tam_gioi_tinh_viem', visualKind: 'v34_target_stack', stacks: 2, maxStacks: 3 },
      { debuffId: 'luong_nghi_chan', visualKind: 'v34_target_stack', stacks: 1, maxStacks: 2 },
    ])
    pool.syncEnemies([multiEnemy], DEFAULT_WS3D_COORD_MAPPER, groundFn, 0.1, 0)
    const multiSnaps = pool.getActiveSnapshotsForEnemy('mob_multi')
    expect(multiSnaps).toHaveLength(2)
    expect(multiSnaps.every((s) => s.flashing)).toBe(true)
    expect(Math.abs(multiSnaps[0]!.wx - multiSnaps[1]!.wx)).toBeGreaterThan(0.9)

    // Dead enemy or cleared debuffs cleanly release all pip slots
    pool.syncEnemies([{ ...multiEnemy, alive: false }], DEFAULT_WS3D_COORD_MAPPER, groundFn, 0.05, 0)
    expect(pool.getActiveCount()).toBe(0)
    pool.dispose()
  })

  it('integrates end-to-end WorldCombatRuntime -> Ws3dVfxLayer across all 15 Sect [1] Auto skills with zero legacy 3D leaks and live stack pips', () => {
    const runLiveSectSkill = (opts: {
      readonly skillId: string
      readonly weaponTemplateId: string
      readonly weaponType: string
      readonly casts?: number
      readonly enemyOffsets: readonly { readonly dx: number; readonly dy: number }[]
    }) => {
      const baseSpawn = STARTER_ZONE_SPAWNS[0]!
      const spawns: WorldEnemySpawnSpec[] = opts.enemyOffsets.map((off, idx) => ({
        ...baseSpawn,
        spawnId: `sc_live_${opts.skillId}_${idx}`,
        position: { x: STARTER_ZONE_DEF.safeSpawn.x + off.dx, y: STARTER_ZONE_DEF.safeSpawn.y + off.dy },
        count: 1,
        spawnRadiusPx: 0,
        behaviorType: 'passive',
        leashRadiusPx: 420,
        aggroRadiusPx: 10,
        isImmortalDummy: true,
      }))
      const runtime = new WorldCombatRuntime({
        catalog: {
          skillsBySlot: VO_MON_SKILL_BY_SLOT,
          getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? spawns : []),
          getEnemyTemplate: (templateId) => {
            const base = WAVE1_ENEMY_TEMPLATES[templateId]
            return base ? { ...base, maxHpBonus: base.maxHpBonus + 18000 } : undefined
          },
        },
        random: () => 0.45,
      })
      const playerSlice: PlayerSlice = {
        realmId: 'great_grandmaster', sectId: null,
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 80, dexterity: 80, intelligence: 80, attunement: 80, vitality: 80 },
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
        instanceId: 'sc_live_wp', templateId: opts.weaponTemplateId, nameKey: 'items.test_weapon',
        slotId: 'weapon', rarity: 'rare', tierIndex: 0, origin: 'crafted',
      })
      const assembled = {
        ...buildFallbackPlayerAssembledStats({ realmId: 'great_grandmaster', baseStats: playerSlice.baseStats }),
        maxHp: 3000, maxMp: 900,
      }
      runtime.setM2Context({
        progression: createDefaultProgressionSlice(), equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID,
        sectRegistry: createDefaultMartialSectRegistry(), sect: createDefaultSectSlice(),
        getV3AssembledStats: () => assembled,
        xinfaLoadout: { slot1: opts.skillId, slot2: null, slot3: null, slot4: null, slotQ: null },
        xinfaLearnedSkillIds: [opts.skillId],
        xinfaSkillNodeLevels: { [opts.skillId]: 3 },
      })
      runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

      const layer = new Ws3dVfxLayer(null)
      const tl = layer.getThieuLamVfxController()
      const vd = layer.getVoDangPixelVfxController()
      const debuffs = layer.getDebuffVisualsController()
      const layerRef = layer as unknown as {
        pools: { getActiveMeshCount: () => number; getActiveProjectileCount: () => number }
        decals: { getActiveBurstCount: () => number }
        staffVfx: { spawnTargetHitImpact: (...args: unknown[]) => void; getActiveCount: () => number }
        saberVfx: { getActiveCount: () => number }
        voDangVfx: { getActiveCount: () => number }
        quyenVfx: { getActiveCount: () => number }
        chanVoVfx: { getActiveCount: () => number; getActiveProjectileCount: () => number }
        overheadWeaponVfx: { getFlipbookPool: () => Ws3dVfxPixelFlipbookPool }
        shaolinVfx: { palmMesh: THREE.Mesh; getActiveCount: () => number }
      }
      const impactSpy = vi.spyOn(layerRef.staffVfx, 'spawnTargetHitImpact')

      const seenFlipbooks = new Set<string>()
      const seenProjectiles = new Set<string>()
      const seenOverheads = new Set<string>()
      const seenStackPips = new Set<string>()
      let legacyMeshPeak = 0
      let legacyProjPeak = 0
      let legacyDecalPeak = 0
      let legacySectCtrlPeak = 0
      let legacyPalmVisible = false
      let nowMs = 1000
      let ticks = 0
      const casts = opts.casts ?? 1
      for (let c = 0; c < casts; c += 1) {
        const preSnap = runtime.buildDetachedSnapshot(
          playerSlice, worldSlice, combatSlice,
          { tickCount: ticks, elapsedSimSeconds: (nowMs - 1000) / 1000 },
          nowMs, true,
        )
        const target = preSnap.enemies.find((e) => e.alive)
        const aimPoint = target
          ? { x: target.x, y: target.y }
          : { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y }
        if (target && c === 0) {
          runtime.dispatchCommand({ kind: 'select_target', actorId: target.id }, playerSlice, worldSlice, combatSlice, nowMs)
        }
        runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint }, playerSlice, worldSlice, combatSlice, nowMs)
        for (let step = 0; step < 36; step += 1) {
          ticks += 1
          nowMs += 40
          runtime.tick(0.04, playerSlice, worldSlice, combatSlice, nowMs)
          const snap = runtime.buildDetachedSnapshot(
            playerSlice, worldSlice, combatSlice,
            { tickCount: ticks, elapsedSimSeconds: (nowMs - 1000) / 1000 },
            nowMs, true,
          )
          layer.enqueueEvents(snap.vfxEvents)
          layer.update(0.04, snap.player.x, snap.player.y, 0, {
            activeProjectiles: snap.activeProjectiles,
            activeEnemies: snap.enemies,
            playerEquippedWeaponType: opts.weaponType,
            playerActiveAnimClip: snap.player.activeAnimClip ?? null,
            playerAttackSpeed: snap.player.attackSpeed ?? 1,
          })
          for (const s of tl.getFlipbookPool().getActiveSlots()) seenFlipbooks.add(s.fxId)
          for (const s of vd.getFlipbookPool().getActiveSlots()) seenFlipbooks.add(s.fxId)
          for (const s of tl.getProjectilePool().getActiveSlots()) seenProjectiles.add(s.fxId)
          for (const s of vd.getProjectilePool().getActiveSlots()) {
            seenProjectiles.add(s.fxId)
            if (s.secondaryMesh.visible && s.secondaryLayer) seenProjectiles.add(s.secondaryLayer.fxId)
          }
          if (vd.getCalligraphyHelper().glyphEngine.getActiveLiveBrushCount() > 0) {
            seenFlipbooks.add('live-brush-stroke-drawing')
          }
          if (vd.getCalligraphyHelper().glyphEngine.getActiveSlashBrushCount() > 0) {
            seenFlipbooks.add('live-brush-single-slash')
          }
          if (vd.getCalligraphyHelper().glyphEngine.getActiveStrokeBladeCount() > 0) {
            seenFlipbooks.add('ngan-cau-stroke-blades')
          }
          if (vd.getCalligraphyHelper().fallingSealPool.getActiveSmallCharDropCount() > 0) {
            seenFlipbooks.add('ytdl-4-small-char-drops')
          }
          if (vd.getCalligraphyHelper().fallingSealPool.getActiveSealedRedCharCount() >= 4) {
            seenFlipbooks.add('ytdl-4-red-framed-ground-chars')
          }
          if (vd.getCalligraphyHelper().fallingSealPool.getActiveSeal3dCount() > 0) {
            seenFlipbooks.add('3d-vo-dang-imperial-seal')
          }
          if (vd.getCalligraphyHelper().glyphEngine.getActiveCount() >= 20) {
            seenFlipbooks.add('combat/vd-thu-phap-24chars-atlas')
          }
          for (const s of layerRef.overheadWeaponVfx.getFlipbookPool().getActiveSlots()) seenOverheads.add(s.fxId)
          for (const e of snap.enemies) {
            for (const pip of debuffs.getTargetStackPipsForEnemy(e.id)) seenStackPips.add(pip.kind)
          }
          legacyMeshPeak = Math.max(legacyMeshPeak, layerRef.pools.getActiveMeshCount())
          legacyProjPeak = Math.max(legacyProjPeak, layerRef.pools.getActiveProjectileCount())
          legacyDecalPeak = Math.max(legacyDecalPeak, layerRef.decals.getActiveBurstCount())
          legacySectCtrlPeak = Math.max(
            legacySectCtrlPeak,
            layerRef.staffVfx.getActiveCount() + layerRef.saberVfx.getActiveCount() + layerRef.voDangVfx.getActiveCount()
              + layerRef.quyenVfx.getActiveCount() + layerRef.chanVoVfx.getActiveCount() + layerRef.chanVoVfx.getActiveProjectileCount()
              + layerRef.shaolinVfx.getActiveCount(),
          )
          if (layerRef.shaolinVfx.palmMesh.visible) legacyPalmVisible = true
        }
      }
      const leakedWeaponImpact = impactSpy.mock.calls.length
      layer.dispose()
      return {
        seenFlipbooks, seenProjectiles, seenOverheads, seenStackPips,
        legacyMeshPeak, legacyProjPeak, legacyDecalPeak, legacySectCtrlPeak, legacyPalmVisible, leakedWeaponImpact,
      }
    }

    const cases = [
      // 9 Thieu Lam Auto skills (Wave 3 + 9-Point Polish Pass HD-2D + zero legacy 3D leaks)
      { skillId: 'tl_phuc_ma_dao', weaponTemplateId: 'wp_saber_tier1_iron', weaponType: 'saber', casts: 1, enemyOffsets: [{ dx: 70, dy: 0 }], expectFx: ['combat/tl-saber-wave-hit'], expectProj: ['combat/tl-saber-wave-proj'], expectOver: ['combat/voy-stamp-phuc-ma'], expectPip: null },
      { skillId: 'tl_thien_truc_tuyet_dao', weaponTemplateId: 'wp_saber_tier1_iron', weaponType: 'saber', casts: 1, enemyOffsets: [{ dx: 82, dy: 0 }], expectFx: ['combat/tl-saber-wave-hit'], expectProj: ['combat/tl-saber-wave-proj'], expectOver: ['combat/voy-stamp-thien-truc'], expectPip: null },
      { skillId: 'tl_tam_gioi_quy_thien', weaponTemplateId: 'wp_saber_tier1_iron', weaponType: 'saber', casts: 3, enemyOffsets: [{ dx: 82, dy: 0 }], expectFx: ['combat/tl-tam-gioi-detonate-burst'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-tam-gioi', 'combat/voy-stamp-climax-tinh-viem'], expectPip: 'tam_gioi_tinh_viem' },
      { skillId: 'la_han_phuc_ho_quyen', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 1, enemyOffsets: [{ dx: 68, dy: 0 }], expectFx: ['combat/tl-fist-van-tu-imprint'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-phuc-ho'], expectPip: null },
      { skillId: 'dai_luc_kim_cang_chuong', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 1, enemyOffsets: [{ dx: 75, dy: 0 }], expectFx: ['combat/tl-palm-air-shockwave'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-kim-cang'], expectPip: null },
      { skillId: 'thieu_lam_ban_nhuoc_chuong', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 1, enemyOffsets: [{ dx: 110, dy: 0 }], expectFx: ['combat/tl-palm-air-shockwave'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-ban-nhuoc', 'combat/voy-stamp-climax-ban-nhuoc'], expectPip: null },
      { skillId: 'vi_da_tao_duong', weaponTemplateId: 'wp_staff_tier1_iron', weaponType: 'spear_staff', casts: 1, enemyOffsets: [{ dx: 74, dy: 0 }], expectFx: ['combat/tl-staff-vi-da', 'combat/tl-staff-vi-da-hit'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-vi-da'], expectPip: null },
      { skillId: 'phong_ma_toan_truong', weaponTemplateId: 'wp_staff_tier1_iron', weaponType: 'spear_staff', casts: 1, enemyOffsets: [{ dx: 74, dy: 0 }], expectFx: ['combat/tl-phong-ma-ground-hit'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-phong-ma'], expectPip: null },
      { skillId: 'thieu_lam_phuc_ma_thap_bat_con', weaponTemplateId: 'wp_staff_tier1_iron', weaponType: 'spear_staff', casts: 1, enemyOffsets: [{ dx: 55, dy: 0 }], expectFx: ['combat/tl-phuc-ma-18-spin', 'combat/tl-phuc-ma-18-spin-outer', 'combat/tl-phuc-ma-18-sanskrit-ring'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-thap-bat'], expectPip: null },
      // 6 Vo Dang Auto skills (Wave 4 redesigned HD-2D + WebGL2 sine ribbon / sky swords / expanding Bagua ring / 2-phase vortex)
      { skillId: 'than_mon_thap_tam_kiem', weaponTemplateId: 'wp_sword_tier1_iron', weaponType: 'sword', casts: 1, enemyOffsets: [{ dx: 72, dy: 0 }], expectFx: ['combat/vd-sword-than-mon-hit'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-than-mon'], expectPip: null },
      { skillId: 'vd_chan_vo_that_tiet_kiem', weaponTemplateId: 'wp_sword_tier1_iron', weaponType: 'sword', casts: 1, enemyOffsets: [{ dx: 120, dy: 0 }], expectFx: ['combat/vd-cv-sword-hit'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-chan-vo'], expectPip: null },
      { skillId: 'vo_dang_thai_cuc_kiem', weaponTemplateId: 'wp_sword_tier1_iron', weaponType: 'sword', casts: 3, enemyOffsets: [{ dx: 74, dy: 0 }], expectFx: [] as string[], expectProj: ['combat/vd-thai-cuc-kiem-cuucung-outer', 'combat/vd-thai-cuc-kiem-taiji-inner'], expectOver: ['combat/voy-stamp-thai-cuc-kiem', 'combat/voy-stamp-climax-thai-cuc-kiem'], expectPip: null },
      { skillId: 'vo_dang_mien_chuong', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 1, enemyOffsets: [{ dx: 70, dy: 0 }], expectFx: ['combat/vd-quyen-mien-palm'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-mien-chuong'], expectPip: null },
      { skillId: 'vd_bat_quai_du_than_chuong', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 2, enemyOffsets: [{ dx: 72, dy: 0 }], expectFx: ['combat/vd-quyen-bat-quai-yin', 'combat/vd-quyen-bat-quai-yang', 'combat/vd-bat-quai-yinyang-burst'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-bat-quai', 'combat/voy-stamp-climax-luong-nghi'], expectPip: 'luong_nghi_chan' },
      { skillId: 'vo_dang_thai_cuc_quyen', weaponTemplateId: 'wp_fist_tier1_iron', weaponType: 'fist', casts: 3, enemyOffsets: [{ dx: 74, dy: 0 }], expectFx: ['combat/vd-tcq-vortex-gather', 'combat/vd-thai-cuc-quyen-ground'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-thai-cuc-quyen', 'combat/voy-stamp-climax-thai-cuc-quyen'], expectPip: null },
      // 3 Vo Dang Branch 3 Auto skills (Thu Phap Diem Huyet - 5-Shade Sumi-e + 24-Char Choreography + Nano Banana Ink Dragon)
      { skillId: 'vd_huyen_hu_diem_huyet', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', casts: 1, enemyOffsets: [{ dx: 82, dy: 0 }], expectFx: ['combat/vd-but-huyen-hu-circle', 'live-brush-single-slash'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-huyen-hu'], expectPip: null },
      { skillId: 'vd_ngan_cau_thiet_hoach', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', casts: 3, enemyOffsets: [{ dx: 130, dy: 0 }], expectFx: ['live-brush-stroke-drawing', 'ngan-cau-stroke-blades', 'combat/vd-but-ngan-cau-hit', 'combat/vd-but-thiet-hoach-seal'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-ngan-cau', 'combat/voy-stamp-climax-thiet-hoach'], expectPip: 'thiet_hoach_an' },
      { skillId: 'vo_dang_y_thien_do_long_cong', weaponTemplateId: 'wp_dagger_tier1_iron', weaponType: 'dual_dagger', casts: 3, enemyOffsets: [{ dx: 120, dy: 0 }], expectFx: ['combat/vd-thu-phap-24chars-atlas', 'ytdl-4-small-char-drops', 'ytdl-4-red-framed-ground-chars', 'combat/vd-ytdl-char-drop-hit', '3d-vo-dang-imperial-seal', 'combat/vd-ytdl-seal-ground-imprint', 'combat/vd-ytdl-seal-air-shockwave'], expectProj: [] as string[], expectOver: ['combat/voy-stamp-y-thien', 'combat/voy-stamp-climax-y-thien'], expectPip: null },
    ] as const

    for (const tc of cases) {
      const res = runLiveSectSkill(tc)
      expect(res.legacyMeshPeak, `${tc.skillId} leaked legacy 3D mesh`).toBe(0)
      expect(res.legacyProjPeak, `${tc.skillId} leaked legacy 3D bolt`).toBe(0)
      expect(res.legacyDecalPeak, `${tc.skillId} leaked legacy 3D decal`).toBe(0)
      expect(res.legacySectCtrlPeak, `${tc.skillId} leaked legacy sect 3D controller`).toBe(0)
      expect(res.legacyPalmVisible, `${tc.skillId} leaked legacy 3D buddha_palm_sky mesh`).toBe(false)
      expect(res.leakedWeaponImpact, `${tc.skillId} leaked staffVfx weapon impact`).toBe(0)
      for (const fx of tc.expectFx) expect(res.seenFlipbooks.has(fx), `${tc.skillId} missing flipbook ${fx}`).toBe(true)
      for (const pr of tc.expectProj) expect(res.seenProjectiles.has(pr), `${tc.skillId} missing pixel projectile ${pr}`).toBe(true)
      for (const ov of tc.expectOver) expect(res.seenOverheads.has(ov), `${tc.skillId} missing overhead stamp ${ov}`).toBe(true)
      if (tc.expectPip) expect(res.seenStackPips.has(tc.expectPip), `${tc.skillId} missing stack pip ${tc.expectPip}`).toBe(true)
      if (tc.skillId === 'vd_ngan_cau_thiet_hoach') {
        expect(res.seenFlipbooks.has('combat/vd-ytdl-seal-air-shockwave'), 'ngan cau must not spawn ground shockwave').toBe(false)
      }
    }
  })
})
