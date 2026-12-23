// Wave 2 Du Tien Dao anchor snapping, Thinh Phong Dai VFX, weapon kata mapping, and East stream fishing tests.
// @vitest-environment jsdom

import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { DU_TIEN_DAO_ACTIVITY_SPOTS } from '@/core/homestead/DuTienDaoIslandCatalog'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DU_TIEN_DAO_ZONE_DEF, DU_TIEN_DAO_ZONE_GROUND_MANIFEST } from '@/data/maps/duTienDaoZoneManifest'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dOverworldFishingRig } from './ws3dOverworldFishingRig'
import {
  ART_CAU_CA_STREAM_TARGET,
  resolveHeldStationAnchorSpotId,
  resolveStationVisualAnchor,
  Ws3dNhanNhiWaveVfx,
} from './ws3dStationAnchors'
import {
  CANONICAL_MAI_HOA_THUNG_POSTS,
  resolveHeroStationChoreographyFrame,
} from './ws3dStationChoreography'
import { Ws3dWorldHost } from './Ws3dWorldHost'

const BASE_HERO: WorldActorVisualState = {
  id: 'hero',
  kind: 'player',
  templateId: 'hero',
  displayName: 'Hero',
  spritePackId: 'hero_male',
  x: 100,
  y: 100,
  pose: 'idle',
  facing: 'south',
  alive: true,
  hp: 100,
  maxHp: 100,
  mp: 100,
  maxMp: 100,
  ward: 0,
  earthArmor: 0,
  moveSpeedPxPerSec: 220,
  isMoving: false,
  isResting: false,
  isSelectedTarget: false,
  inCombat: false,
  hitFlashRemainingMs: 0,
  activeSeals: [],
  equippedWeaponType: 'fist',
}

describe('Du Tien Dao Wave 2 anchors, Nhan Nhi VFX, kata mapping, and East stream fishing', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('defines exact seat, cushion, listening stone, and casting-ledge anchors for all 14 stations', () => {
    const expected: Readonly<Record<string, [number, number, number]>> = {
      art_cau_ca: [-8.65, 2.04, 20.5],
      art_cam_nghe: [-13.4, 1.99, 6.42],
      art_ky_nghe: [-18.76, 1.99, 11.52],
      drill_noi_cong_rest: [3.5, 2.21, 15.45],
      drill_doc_sach: [3.75, 3.79, -11.84],
      drill_nhan_nhi_cong: [22.2, 3.93, -12.61],
      drill_nganh_cong: [8.6, 1.99, 1.15],
      art_khai_khoang: [24.45, 2.0, -3.4],
      art_y_thuat: [-0.55, 3.8, -12.05],
      art_doc_thuat: [12.4, 3.8, -12.0],
      art_tuu_nghe: [17.7, 3.8, -11.65],
      art_cong_tuong: [10.35, 2.0, 6.8],
      art_trong_duoc: [21.71, 2.0, 6.49],
      drill_dien_vo: [1.5, 2.0, 4.0],
    }

    for (const [spotId, [wx, wy, wz]] of Object.entries(expected)) {
      const anchor = resolveStationVisualAnchor(spotId)
      expect(anchor).not.toBeNull()
      expect(anchor!.wx).toBeCloseTo(wx, 2)
      expect(anchor!.wy).toBeCloseTo(wy, 2)
      expect(anchor!.wz).toBeCloseTo(wz, 2)
    }
    const fishAnchor = resolveStationVisualAnchor('art_cau_ca')!
    expect(fishAnchor.wx).toBeGreaterThanOrEqual(-9.0)
    expect(fishAnchor.wx).toBeLessThanOrEqual(-8.4)

    expect(resolveStationVisualAnchor('drill_khinh_cong')).toBeNull()
    expect(resolveStationVisualAnchor('spawn_home')).toBeNull()
    expect(ART_CAU_CA_STREAM_TARGET.x).toBeCloseTo(-6.5, 2)
    expect(ART_CAU_CA_STREAM_TARGET.y).toBeCloseTo(0.04, 2)
    expect(ART_CAU_CA_STREAM_TARGET.z).toBeCloseTo(20.5, 2)
    expect(DU_TIEN_DAO_ACTIVITY_SPOTS.find((s) => s.spotId === 'drill_dien_vo')?.durationSec).toBe(3.9)
    expect(DU_TIEN_DAO_ACTIVITY_SPOTS.find((s) => s.spotId === 'drill_nhan_nhi_cong')?.durationSec).toBe(3.5)
  })

  it('maps drill_dien_vo to equipped weapon kata when targetWeaponKey is absent and keeps art_cau_ca facing east', () => {
    const cases: ReadonlyArray<readonly [WorldActorVisualState['equippedWeaponType'], string]> = [
      ['fist', 'drill_weapon_quyen'],
      ['sword', 'drill_weapon_kiem'],
      ['saber', 'drill_weapon_dao'],
      ['spear_staff', 'drill_weapon_con'],
      ['dual_dagger', 'drill_weapon_amkhi'],
      ['hidden_flute', 'drill_weapon_amluat'],
    ]

    for (const [weaponType, expectedClip] of cases) {
      const res = resolveHeroStationChoreographyFrame({
        player: { ...BASE_HERO, equippedWeaponType: weaponType, activeAnimClip: 'drill_weapon_quyen' },
        poseKey: 'idle',
        heroIsMoving: false,
        fishingActive: false,
        fishingState: null,
        activeIslandActivity: {
          spotId: 'drill_dien_vo',
          animActionKey: 'drill_weapon_quyen',
          progress01: 0.4,
          durationSec: 3.9,
        },
        stationShowcase: null,
        maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
        anchorWx: 1.5,
        anchorGroundY: 2.0,
        anchorWz: 4.0,
        groundHeightFn: () => 2.0,
      })
      expect(res.clipOverride).toBe(expectedClip)
      expect(res.activeStationSpotId).toBe('drill_dien_vo')
    }

    const explicit = resolveHeroStationChoreographyFrame({
      player: { ...BASE_HERO, equippedWeaponType: 'fist', activeAnimClip: 'drill_weapon_kiem' },
      poseKey: 'idle',
      heroIsMoving: false,
      fishingActive: false,
      fishingState: null,
      activeIslandActivity: {
        spotId: 'drill_dien_vo',
        animActionKey: 'drill_weapon_kiem',
        progress01: 0.4,
        durationSec: 3.9,
        targetWeaponKey: 'kiem',
      },
      stationShowcase: null,
      maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
      anchorWx: 1.5,
      anchorGroundY: 2.0,
      anchorWz: 4.0,
      groundHeightFn: () => 2.0,
    })
    expect(explicit.clipOverride).toBe('drill_weapon_kiem')

    const fishingRes = resolveHeroStationChoreographyFrame({
      player: BASE_HERO,
      poseKey: 'idle',
      heroIsMoving: false,
      fishingActive: true,
      fishingState: {
        active: true,
        phase: 'playing',
        elapsedSec: 1.2,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: false,
        reeling: false,
        progress: 0.2,
      },
      activeIslandActivity: null,
      stationShowcase: null,
      maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
      anchorWx: -8.65,
      anchorGroundY: 2.04,
      anchorWz: 20.5,
      groundHeightFn: () => 2.04,
    })
    expect(fishingRes.activeStationSpotId).toBe('art_cau_ca')
    expect(fishingRes.effectiveFacing).toBe('east')
    expect(fishingRes.effectiveAimRad).toBe(0)
  })

  it('snaps Ws3dActorLayer onto station anchors, skips standing [Z] rest, and toggles Nhan Nhi wind-chime VFX cleanly', () => {
    const assetCache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(assetCache)
    try {
      layer.setActiveZoneId('tieu_vien_gia_vien')
      layer.setGroundHeightResolver(() => 1.0)
      const vfxPriv = (layer as unknown as { nhanNhiVfx: { root: THREE.Group } }).nhanNhiVfx

      // Standing [Z] Chu Thien at arbitrary coordinates stays on ground without snapping to DaiToaThien_SouthBluff.
      layer.update({ ...BASE_HERO, pose: 'rest', isResting: true }, [], 0.1, 0, false, 0.016)
      const restPos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(restPos.x).not.toBeCloseTo(3.5, 1)
      expect(restPos.y).toBeCloseTo(1.0, 2)
      expect(vfxPriv.root.visible).toBe(false)

      // Closing showcase on art_cam_nghe keeps hero snapped on North stool while sit_exit finishes.
      layer.setStationShowcaseHeroOverride({ spotId: 'art_cam_nghe', clipName: null, facing: 'south' })
      layer.update(BASE_HERO, [], 0.2, 0, false, 0.016)
      const stoolPos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(stoolPos.x).toBeCloseTo(-13.4, 2)
      expect(stoolPos.y).toBeCloseTo(1.99, 2)
      expect(stoolPos.z).toBeCloseTo(6.42, 2)

      // Active drill_nhan_nhi_cong snaps onto listening stone and enables wind-chime VFX.
      layer.setStationShowcaseHeroOverride(null)
      layer.setActiveIslandActivity({
        spotId: 'drill_nhan_nhi_cong',
        animActionKey: 'drill_nhan_nhi_cong',
        progress01: 0.5,
        durationSec: 3.5,
      })
      layer.update(BASE_HERO, [], 0.4, 0, false, 0.05)
      const stonePos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(stonePos.x).toBeCloseTo(22.2, 2)
      expect(stonePos.y).toBeCloseTo(3.93, 2)
      expect(stonePos.z).toBeCloseTo(-12.61, 2)
      expect(vfxPriv.root.visible).toBe(true)

      // Clearing drill fades out and hides Nhan Nhi VFX cleanly.
      layer.setActiveIslandActivity(null)
      for (let i = 0; i < 40; i += 1) {
        layer.update(BASE_HERO, [], 0.5 + i * 0.1, 0, false, 0.1)
      }
      expect(vfxPriv.root.visible).toBe(false)
    } finally {
      layer.dispose()
      assetCache.disposeAll()
    }
  })

  it('casts overworld fishing rod East (+X) from (-8.65, 2.04, 20.50), swims carp across fishPosition, and supports hide3dRod on sheet hero', () => {
    const rig = new Ws3dOverworldFishingRig()
    const rigPriv = rig as unknown as {
      rodPivot: THREE.Group
      bobberGroup: THREE.Group
      lineMesh: THREE.Mesh
      fishSpriteMesh: THREE.Mesh
      fishShadowMesh: THREE.Mesh
      rippleMeshes: THREE.Mesh[]
    }
    const heroOrigin = new THREE.Vector3(-8.65, 2.04, 20.5)
    rig.update(
      {
        active: true,
        phase: 'playing',
        elapsedSec: 1.5,
        castProgress01: 1,
        fishPosition: 0.9,
        fishInside: false,
        reeling: false,
        progress: 0.4,
      },
      heroOrigin,
      null,
      () => -0.69,
      ART_CAU_CA_STREAM_TARGET,
    )
    expect(rig.root.visible).toBe(true)
    expect(rigPriv.rodPivot.visible).toBe(true)
    expect(rigPriv.rodPivot.position.x).toBeGreaterThan(heroOrigin.x)
    expect(rigPriv.bobberGroup.position.x).toBeCloseTo(-6.5, 0)
    expect(rigPriv.bobberGroup.position.y).toBeCloseTo(0.04, 1)
    expect(rigPriv.rippleMeshes[0]!.position.x).toBeCloseTo(-6.5, 0)
    expect(Math.abs(rigPriv.fishShadowMesh.position.x - -6.5)).toBeLessThan(0.6)
    const highFishZ = rigPriv.fishSpriteMesh.position.z

    rig.update(
      {
        active: true,
        phase: 'playing',
        elapsedSec: 1.8,
        castProgress01: 1,
        fishPosition: 0.1,
        fishInside: true,
        reeling: true,
        progress: 0.5,
      },
      heroOrigin,
      new THREE.Vector3(-6.35, 2.88, 20.5),
      () => -0.69,
      ART_CAU_CA_STREAM_TARGET,
      true,
    )
    expect(rigPriv.rodPivot.visible).toBe(false)
    expect(rigPriv.lineMesh.visible).toBe(true)
    expect(rigPriv.bobberGroup.visible).toBe(true)
    expect(rigPriv.fishSpriteMesh.visible).toBe(true)
    expect(rigPriv.fishSpriteMesh.position.z).toBeGreaterThan(highFishZ + 1.5)

    // Bite plunges bobber into water, whereas waiting keeps calm float.
    rig.update(
      {
        active: true,
        phase: 'waiting',
        elapsedSec: 1.2,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: false,
        reeling: false,
        progress: 0.18,
      },
      heroOrigin,
      new THREE.Vector3(-6.35, 2.88, 20.5),
      () => -0.69,
      ART_CAU_CA_STREAM_TARGET,
      true,
    )
    const waitingBobberY = rigPriv.bobberGroup.position.y
    rig.update(
      {
        active: true,
        phase: 'bite',
        elapsedSec: 2.1,
        castProgress01: 1,
        fishPosition: 0.5,
        fishInside: true,
        reeling: false,
        progress: 0.18,
      },
      heroOrigin,
      new THREE.Vector3(-6.35, 2.88, 20.5),
      () => -0.69,
      ART_CAU_CA_STREAM_TARGET,
      true,
    )
    expect(rigPriv.bobberGroup.position.y).toBeLessThan(waitingBobberY - 0.04)
    rig.dispose()
  })

  it('drives 3D dynamic fishing line + fish rig for both hero_mortal_auth (hide3dRod=true) and legacy Co Long hero (hide3dRod=false)', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 404 })) as typeof fetch
    const container = document.createElement('div')
    const coordinator = new SessionCoordinator({ defaultZone: DU_TIEN_DAO_ZONE_DEF })
    coordinator.bootOrRestore(2000)
    const rigSpy = vi.spyOn(Ws3dOverworldFishingRig.prototype, 'update')

    const host = new Ws3dWorldHost({
      container,
      coordinator,
      zoneDef: DU_TIEN_DAO_ZONE_DEF,
      groundManifest: DU_TIEN_DAO_ZONE_GROUND_MANIFEST,
      audioBridge: new WuxiaAudioBridge({ initialMuted: true }),
    })
    const hostPriv = host as unknown as { heroWorldPos: THREE.Vector3; zoneHandle: unknown }
    hostPriv.zoneHandle = null
    const activeFishState = {
      active: true,
      phase: 'playing' as const,
      elapsedSec: 0.5,
      castProgress01: 1,
      fishPosition: 0.5,
      fishInside: false,
      reeling: false,
      progress: 0.1,
    }
    try {
      // 1. Default hero_mortal_auth uses 2D bamboo rod + dynamic 3D silk line/fish with hide3dRod = true.
      host.setOverworldFishingState(activeFishState)
      hostPriv.heroWorldPos.set(99, 9, 99)
      host.stepSimulationFrame(16)
      expect(rigSpy).toHaveBeenCalled()
      const sheetCall = rigSpy.mock.calls[rigSpy.mock.calls.length - 1]!
      expect(sheetCall[0]).toEqual(activeFishState)
      expect(sheetCall[1].x).toBeCloseTo(-8.65, 2)
      expect(sheetCall[1].y).toBeCloseTo(2.04, 2)
      expect(sheetCall[1].z).toBeCloseTo(20.5, 2)
      expect(sheetCall[4]?.x).toBeCloseTo(-6.5, 2)
      expect(sheetCall[4]?.z).toBeCloseTo(20.5, 2)
      expect(sheetCall[5]).toBe(true)

      // 2. R2-A preserves owned cosmetic outfit spritePackId ('vo_mon_nam_ba026') and drives 3D rod (hide3dRod = false).
      const legacySlices = coordinator.getDetachedSlices()
      legacySlices.player.spritePackId = 'vo_mon_nam_ba026'
      legacySlices.wuxiaContent!.cosmeticGacha.ownedOutfitIds.push('outfit_giang_ho_lang_khach')
      legacySlices.wuxiaContent!.cosmeticGacha.equippedOutfitId = 'outfit_giang_ho_lang_khach'
      coordinator.restoreAndSettle({ version: 3, savedAtMs: 2000, slices: legacySlices }, 2000)
      expect(coordinator.getDetachedSlices().player.spritePackId).toBe('vo_mon_nam_ba026')
      host.setOverworldFishingState(activeFishState)
      hostPriv.heroWorldPos.set(99, 9, 99)
      host.stepSimulationFrame(16)
      const legacyCall = rigSpy.mock.calls[rigSpy.mock.calls.length - 1]!
      expect(legacyCall[0]).toEqual(activeFishState)
      expect(legacyCall[1].x).toBeCloseTo(-8.65, 2)
      expect(legacyCall[1].y).toBeCloseTo(2.04, 2)
      expect(legacyCall[1].z).toBeCloseTo(20.5, 2)
      expect(legacyCall[4]?.x).toBeCloseTo(-6.5, 2)
      expect(legacyCall[4]?.z).toBeCloseTo(20.5, 2)
      expect(legacyCall[5]).toBe(false)
    } finally {
      host.destroy()
    }
  })

  it('holds non-showcase sit_exit and rest_exit station anchors until exit completes or movement interrupts', () => {
    const heldDuringSitExit = resolveHeldStationAnchorSpotId({
      activeSpotId: null,
      lastSpotId: 'drill_doc_sach',
      queuedTransitionClip: 'sit_exit',
      poseKey: 'idle',
      heroIsMoving: false,
      inCombat: false,
      fishingActive: false,
      hasMaiHoaStep: false,
    })
    expect(heldDuringSitExit).toBe('drill_doc_sach')

    const heldDuringRestExit = resolveHeldStationAnchorSpotId({
      activeSpotId: null,
      lastSpotId: 'drill_noi_cong_rest',
      queuedTransitionClip: 'rest_exit',
      poseKey: 'idle',
      heroIsMoving: false,
      inCombat: false,
      fishingActive: false,
      hasMaiHoaStep: false,
    })
    expect(heldDuringRestExit).toBe('drill_noi_cong_rest')

    const clearedOnMove = resolveHeldStationAnchorSpotId({
      activeSpotId: null,
      lastSpotId: 'drill_doc_sach',
      queuedTransitionClip: 'sit_exit',
      poseKey: 'idle',
      heroIsMoving: true,
      inCombat: false,
      fishingActive: false,
      hasMaiHoaStep: false,
    })
    expect(clearedOnMove).toBeNull()

    const clearedAfterExit = resolveHeldStationAnchorSpotId({
      activeSpotId: null,
      lastSpotId: 'drill_doc_sach',
      queuedTransitionClip: null,
      poseKey: 'idle',
      heroIsMoving: false,
      inCombat: false,
      fishingActive: false,
      hasMaiHoaStep: false,
    })
    expect(clearedAfterExit).toBeNull()
  })

  it('snaps [Z] lotus rest near DaiToaThien cushion only in tieu_vien_gia_vien and maps explicit drill_dien_vo animActionKey', () => {
    const cushionNear = resolveHeroStationChoreographyFrame({
      player: { ...BASE_HERO, pose: 'rest', isResting: true, facing: 'north' },
      poseKey: 'rest',
      heroIsMoving: false,
      fishingActive: false,
      fishingState: null,
      activeIslandActivity: null,
      stationShowcase: null,
      maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
      anchorWx: 3.51,
      anchorGroundY: 1.99,
      anchorWz: 13.5,
      zoneId: 'tieu_vien_gia_vien',
      groundHeightFn: () => 1.99,
    })
    expect(cushionNear.activeStationSpotId).toBe('drill_noi_cong_rest')
    expect(cushionNear.effectiveFacing).toBe('south')

    const otherZone = resolveHeroStationChoreographyFrame({
      player: { ...BASE_HERO, pose: 'rest', isResting: true, facing: 'north' },
      poseKey: 'rest',
      heroIsMoving: false,
      fishingActive: false,
      fishingState: null,
      activeIslandActivity: null,
      stationShowcase: null,
      maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
      anchorWx: 3.51,
      anchorGroundY: 1.99,
      anchorWz: 13.5,
      zoneId: 'town_gia_hung',
      groundHeightFn: () => 1.99,
    })
    expect(otherZone.activeStationSpotId).toBeNull()
    expect(otherZone.effectiveFacing).toBe('north')

    const explicitWeapon = resolveHeroStationChoreographyFrame({
      player: { ...BASE_HERO, equippedWeaponType: 'fist', activeAnimClip: undefined },
      poseKey: 'idle',
      heroIsMoving: false,
      fishingActive: false,
      fishingState: null,
      activeIslandActivity: {
        spotId: 'drill_dien_vo',
        targetWeaponKey: 'sword',
        animActionKey: 'drill_weapon_kiem',
        progress01: 0.25,
        durationSec: 3.9,
      },
      stationShowcase: null,
      maiHoaPosts: CANONICAL_MAI_HOA_THUNG_POSTS,
      anchorWx: 0,
      anchorGroundY: 2,
      anchorWz: 0,
      groundHeightFn: () => 2,
    })
    expect(explicitWeapon.clipOverride).toBe('drill_weapon_kiem')
    expect(explicitWeapon.activeStationSpotId).toBe('drill_dien_vo')
  })

  it('detaches Ws3dNhanNhiWaveVfx root cleanly on dispose', () => {
    const parent = new THREE.Group()
    const vfx = new Ws3dNhanNhiWaveVfx()
    parent.add(vfx.root)
    vfx.update(0.05, true)
    expect(parent.children).toContain(vfx.root)
    vfx.dispose()
    expect(parent.children).not.toContain(vfx.root)
    expect(vfx.root.visible).toBe(false)
  })

  it('keeps Ws3dActorLayer snapped to drill_doc_sach stool and facing south during sit_exit until exit clip completes', () => {
    const assetCache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(assetCache)
    try {
      layer.setActiveZoneId('tieu_vien_gia_vien')
      layer.setGroundHeightResolver(() => 1.0)
      const layerPriv = layer as unknown as {
        rig2dStore: { actors: { cache: Map<string, unknown> } }
        heroPlaybackMirror: { clipName: string; queuedTransitionClip: string | null }
      }
      const clipIds = ['idle', 'idle_relaxed_01', 'sit_enter', 'drill_doc_sach', 'sit_exit', 'rest_enter', 'drill_noi_cong', 'rest_exit'] as const
      const clips = new Map(
        clipIds.map((id) => [
          id,
          {
            id,
            loop: !id.endsWith('_enter') && !id.endsWith('_exit'),
            frameCount: 1,
            durationMs: id.endsWith('_enter') || id.endsWith('_exit') ? 600 : 3500,
            firstFrameIdx: 0,
          },
        ]),
      )
      layerPriv.rig2dStore.actors.cache.set('vo_mon_nam_ba026', {
        manifest: { resPx: 128, spanM: 2.0, camCenterY: 1.02 },
        def: { resPx: 128, spanM: 2.0, camCenterY: 1.02, parts: {}, bindBones2d: {} },
        bank: {
          version: 3,
          dirCount: 8,
          boneCount: 21,
          slotCount: 22,
          fps: 10,
          clipCount: clips.size,
          totalFrames: 1,
          frameTableOffset: 0,
          fdTableOffset: 26,
          clips,
          clipIds: [...clipIds],
          view: new DataView(new ArrayBuffer(26 + 8 * 190)),
        },
        texture: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1),
        invBind2d: {},
        invPoseBind2d: {},
      })

      const hero = { ...BASE_HERO, spritePackId: 'vo_mon_nam_ba026', facing: 'north' as const }
      layer.setActiveIslandActivity({
        spotId: 'drill_doc_sach',
        animActionKey: 'drill_doc_sach',
        progress01: 0.5,
        durationSec: 3.5,
      })
      for (let i = 0; i < 15; i += 1) {
        layer.update(hero, [], 0.1 + i * 0.05, 0, false, 0.05)
      }
      expect(layerPriv.heroPlaybackMirror.clipName).toBe('drill_doc_sach')
      expect(layer.getPlayerRendererDiagnostic().getHeroActiveAction()).toBe('drill_doc_sach')
      const seatedPos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(seatedPos.x).toBeCloseTo(3.75, 2)
      expect(seatedPos.y).toBeCloseTo(3.79, 2)
      expect(seatedPos.z).toBeCloseTo(-11.84, 2)
      expect(layer.getHeroVisualYawRad()).toBeCloseTo(0, 3)

      // Finish drill_doc_sach: sit_exit (600ms) begins; hero must stay on stool facing south while rising.
      layer.setActiveIslandActivity(null)
      layer.update(hero, [], 0.9, 0, false, 0.05)
      expect(layerPriv.heroPlaybackMirror.queuedTransitionClip).toBe('sit_exit')
      expect(layer.getPlayerRendererDiagnostic().getHeroActiveAction()).toBe('sit_exit')
      const exitStartPos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(exitStartPos.x).toBeCloseTo(3.75, 2)
      expect(exitStartPos.y).toBeCloseTo(3.79, 2)
      expect(exitStartPos.z).toBeCloseTo(-11.84, 2)
      expect(layer.getHeroVisualYawRad()).toBeCloseTo(0, 3)

      // Advance past 600ms sit_exit duration; hero returns smoothly to ground and normal facing.
      for (let i = 0; i < 14; i += 1) {
        layer.update(hero, [], 0.95 + i * 0.05, 0, false, 0.05)
      }
      expect(layerPriv.heroPlaybackMirror.queuedTransitionClip).toBeNull()
      const stoodPos = layer.getHeroVisualWorldPosition(new THREE.Vector3())
      expect(stoodPos.y).toBeCloseTo(1.0, 2)
      expect(stoodPos.x).not.toBeCloseTo(3.75, 1)
    } finally {
      layer.dispose()
      assetCache.disposeAll()
    }
  })
})
