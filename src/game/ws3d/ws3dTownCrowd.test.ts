// Architectural and runtime crowd tests for Gia Hung Tran's ordinary commoner vendors.

import { localGreeting } from './ws3dTownCrowd'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createContactShadowTexture } from './ws3dActorCanvas'
import { createActorSharedAssets, disposeActorSharedAssets } from './ws3dActorUi'
import { resolveActorWorldYawRad } from './ws3dRig2dMath'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dRig2dSheetRenderer } from './ws3dRig2dSheetRenderer'
import { Ws3dTownCrowdController } from './ws3dTownCrowd'
import {
  GIA_HUNG_PEDESTRIAN_ROUTES,
  GIA_HUNG_STALL_VENDORS,
  LAC_DUONG_STALL_VENDORS,
  ORDINARY_CITIZEN_PACK_IDS,
  THANH_PHONG_VILLAGERS,
} from './ws3dTownCrowdData'

const FORBIDDEN_NOBLE_OR_HERO_PACKS = new Set([
  'vo_mon_nam_ba026', 'npc_huyen_nu_ca001', 'npc_thien_co_ld_fc003', 'npc_hoa_ky_nu_eb001',
  'npc_doc_co_tien_aa008', 'npc_bach_vo_khuyet_fc002', 'npc_doan_hoan_aa002', 'npc_thieu_lam_phuong_tro_ad001',
])

describe('Gia Hung living town crowd data', () => {
  it('restricts 9 stall vendors strictly to ordinary commoner packs facing Main Avenue or Square', () => {
    const allowed = new Set<string>(ORDINARY_CITIZEN_PACK_IDS)
    expect(ORDINARY_CITIZEN_PACK_IDS).toHaveLength(8)
    expect(GIA_HUNG_STALL_VENDORS).toHaveLength(9)
    expect(GIA_HUNG_PEDESTRIAN_ROUTES).toHaveLength(0)

    const usedPacks = new Set<string>()
    for (const v of GIA_HUNG_STALL_VENDORS) {
      expect(allowed.has(v.packId), `Vendor ${v.id} pack ${v.packId} must be an ordinary commoner`).toBe(true)
      expect(FORBIDDEN_NOBLE_OR_HERO_PACKS.has(v.packId)).toBe(false)
      if (v.wz > 10.6) {
        expect(v.facing, `South Promenade vendor ${v.id} must face north onto Main Avenue`).toBe('north')
      } else {
        expect(v.facing, `North/Square vendor ${v.id} must face avenue/square instead of north`).not.toBe('north')
      }
      expect(v.cries.every((c) => c.trim().length >= 8)).toBe(true)
      usedPacks.add(v.packId)
    }
    expect(usedPacks.size).toBe(ORDINARY_CITIZEN_PACK_IDS.length)
  })

  it('keeps resolveActorWorldYawRad aligned with Math.atan2(dz, dx) across all 4 cardinal directions', () => {
    expect(resolveActorWorldYawRad('east', Math.atan2(0, 1))).toBeCloseTo(resolveActorWorldYawRad('east', null), 6)
    expect(resolveActorWorldYawRad('south', Math.atan2(1, 0))).toBeCloseTo(resolveActorWorldYawRad('south', null), 6)
    expect(resolveActorWorldYawRad('west', Math.atan2(0, -1))).toBeCloseTo(resolveActorWorldYawRad('west', null), 6)
    expect(resolveActorWorldYawRad('north', Math.atan2(-1, 0))).toBeCloseTo(resolveActorWorldYawRad('north', null), 6)
    expect(resolveActorWorldYawRad('east', Math.atan2(0, 1))).toBeCloseTo(Math.PI * 0.5, 6)
    expect(resolveActorWorldYawRad('south', Math.atan2(1, 0))).toBeCloseTo(0, 6)
    expect(resolveActorWorldYawRad('west', Math.atan2(0, -1))).toBeCloseTo(-Math.PI * 0.5, 6)
    expect(resolveActorWorldYawRad('north', Math.atan2(-1, 0))).toBeCloseTo(Math.PI, 6)
  })
})

describe('Ws3dTownCrowdController runtime behavior', () => {
  function setupController() {
    const root = new THREE.Group()
    const shadowTex = createContactShadowTexture()
    const sharedAssets = createActorSharedAssets(shadowTex)
    const store = new Ws3dRig2dAssetStore()
    const renderer = new Ws3dRig2dSheetRenderer(store)
    const stepCalls: { id: string; pose: string; facing: string; aimAngleRad: number | null }[] = []
    vi.spyOn(store, 'getActorKindSync').mockReturnValue('sheet')
    vi.spyOn(renderer, 'stepActor').mockImplementation((input) => {
      stepCalls.push({ id: input.id, pose: input.pose, facing: input.facing, aimAngleRad: input.aimAngleRad ?? null })
      return true
    })
    const hideSpy = vi.spyOn(renderer, 'hideSlot')
    const disposeSpy = vi.spyOn(renderer, 'disposeSlot')
    const controller = new Ws3dTownCrowdController(root, sharedAssets, store, renderer, () => 0.12)
    return {
      root, controller, stepCalls, hideSpy, disposeSpy,
      cleanup: () => {
        controller.dispose()
        renderer.dispose()
        store.disposeAll()
        disposeActorSharedAssets(sharedAssets)
        shadowTex.dispose()
      },
    }
  }

  it('spawns 9 vendors with 0 pedestrians strictly in town_gia_hung, zero raycast targets, and disposes cleanly', () => {
    const { root, controller, disposeSpy, cleanup } = setupController()
    controller.setZone('town_hac_thuy')
    expect(controller.getKeepPackIds()).toHaveLength(0)
    expect(controller.getDiagnostic().vendorCount).toBe(0)
    expect(controller.getDiagnostic().pedestrianCount).toBe(0)

    controller.setZone('town_gia_hung')
    expect(controller.getKeepPackIds()).toHaveLength(8)
    expect(root.children).toHaveLength(9)
    const diag = controller.getDiagnostic()
    expect(diag.vendorCount).toBe(9)
    expect(diag.pedestrianCount).toBe(0)
    expect(diag.visiblePedestrians).toBe(0)
    expect(diag.pedestrians).toEqual([])

    const raycaster = new THREE.Raycaster(new THREE.Vector3(-11.95, 1.2, 4.0), new THREE.Vector3(0, 0, -1))
    expect(raycaster.intersectObjects(root.children, true)).toHaveLength(0)

    controller.setZone('sect_cai_bang')
    expect(root.children).toHaveLength(0)
    expect(disposeSpy).toHaveBeenCalledTimes(9)

    controller.setZone('town_gia_hung')
    expect(root.children).toHaveLength(9)
    controller.dispose()
    expect(root.children).toHaveLength(0)
    expect(disposeSpy).toHaveBeenCalledTimes(18)
    controller.setZone('town_gia_hung')
    expect(root.children).toHaveLength(0)
    cleanup()
  })

  it('shows, fades, and hides nearby vendor cries by elapsed time and hides cries/actors beyond range thresholds', () => {
    const { controller, stepCalls, hideSpy, cleanup } = setupController()
    controller.setZone('town_gia_hung')
    const nearWestHero = new THREE.Vector3(-11.95, 0.12, 3.5)

    // vendor_w_silk has cryIntervalSec=18, cryPhaseSec=4.5 -> shifted=18.0 at elapsedSec=13.5.
    // Fade-in (elapsed 13.7 -> localT 0.2), hold (elapsed 14.5 -> localT 1.0), fade-out (elapsed 16.5 -> localT 3.0), hide (elapsed 17.5 -> localT 4.0).
    controller.update(13.7, 0.1, 0, nearWestHero, true)
    const fadeInCry = controller.getDiagnostic().activeCries.find((c) => c.id === 'vendor_w_silk')
    expect(fadeInCry).toBeDefined()
    expect(fadeInCry!.alpha).toBeGreaterThan(0.2)
    expect(fadeInCry!.alpha).toBeLessThan(0.75)

    controller.update(14.5, 0.1, 0, nearWestHero, true)
    const holdCry = controller.getDiagnostic().activeCries.find((c) => c.id === 'vendor_w_silk')
    expect(holdCry).toBeDefined()
    expect(holdCry!.alpha).toBeGreaterThan(0.9)
    expect(stepCalls.filter((c) => c.id === 'vendor_w_silk').at(-1)?.pose).toBe('talk')

    controller.update(16.5, 0.1, 0, nearWestHero, true)
    const fadeOutCry = controller.getDiagnostic().activeCries.find((c) => c.id === 'vendor_w_silk')
    expect(fadeOutCry).toBeDefined()
    expect(fadeOutCry!.alpha).toBeLessThan(0.5)

    controller.update(17.5, 0.1, 0, nearWestHero, true)
    expect(controller.getDiagnostic().activeCries.find((c) => c.id === 'vendor_w_silk')).toBeUndefined()
    expect(stepCalls.filter((c) => c.id === 'vendor_w_silk').at(-1)?.pose).toBe('idle')

    // Move hero to East end (35.44, 4.0): vendor_w_silk (~47.5m) is culled (>42m), while vendor_e_silk cry hides at >24m when hero is west.
    const farEastHero = new THREE.Vector3(35.44, 0.12, 4.0)
    controller.update(14.5, 0.1, 0, farEastHero, true)
    const eastDiag = controller.getDiagnostic()
    expect(eastDiag.visibleVendors).toBeLessThan(9)
    expect(eastDiag.activeCries.find((c) => c.id === 'vendor_w_silk')).toBeUndefined()
    expect(hideSpy).toHaveBeenCalled()

    // Mid-town distance (14.5m -> <=42m visible, >24m cry hidden): vendor_w_silk visible, cry hidden during hold window.
    const midHero = new THREE.Vector3(14.5, 0.12, 3.5)
    controller.update(14.5, 0.1, 0, midHero, true)
    expect(controller.getDiagnostic().activeCries.find((c) => c.id === 'vendor_w_silk')).toBeUndefined()
    cleanup()
  })

  it('spawns 8 looping drill_martial disciples in sect_tung_son_thieu_lam and sect_vo_dang, ignores raycasts, and disposes cleanly', () => {
    const { root, controller, stepCalls, disposeSpy, cleanup } = setupController()
    controller.setZone('sect_tung_son_thieu_lam')
    expect(controller.getKeepPackIds()).toEqual(['crowd_thieu_lam_de_tu'])
    expect(root.children).toHaveLength(8)
    expect(controller.getDiagnostic().discipleCount).toBe(8)
    controller.update(1.0, 0.05, 0, new THREE.Vector3(-2, 0, 12), true)
    expect(stepCalls.filter((c) => c.pose === 'drill_martial')).toHaveLength(8)
    expect(controller.getDiagnostic().visibleDisciples).toBe(8)
    const tlRay = new THREE.Raycaster(new THREE.Vector3(-22.5, 1.0, 12.0), new THREE.Vector3(0, 0, -1))
    expect(tlRay.intersectObjects(root.children, true)).toHaveLength(0)

    controller.setZone('sect_vo_dang')
    expect(disposeSpy).toHaveBeenCalledTimes(8)
    expect(controller.getKeepPackIds()).toEqual(['crowd_vo_dang_de_tu'])
    expect(root.children).toHaveLength(8)
    stepCalls.length = 0
    controller.update(1.0, 0.05, 0, new THREE.Vector3(0, 0, 17), true)
    expect(stepCalls.filter((c) => c.pose === 'drill_martial')).toHaveLength(8)
    expect(controller.getDiagnostic().visibleDisciples).toBe(8)

    controller.setZone('town_hac_thuy')
    expect(root.children).toHaveLength(0)
    expect(disposeSpy).toHaveBeenCalledTimes(16)
    expect(controller.getKeepPackIds()).toHaveLength(0)
    cleanup()
  })

  it('assigns non-trivial dusk departure vectors on all Gia Hung vendors', () => {
    for (const v of GIA_HUNG_STALL_VENDORS) {
      expect(Math.hypot(v.duskDepartDx, v.duskDepartDz)).toBeGreaterThanOrEqual(3.5)
    }
  })

  it('spawns 4 stationary villagers in zone_starter_courtyard and 6 stall vendors in town_lac_duong while keeping town_hac_thuy empty', () => {
    const allowed = new Set<string>(ORDINARY_CITIZEN_PACK_IDS)
    expect(THANH_PHONG_VILLAGERS).toHaveLength(4)
    for (const v of THANH_PHONG_VILLAGERS) {
      expect(allowed.has(v.packId), `Villager ${v.id} pack ${v.packId} must be an ordinary commoner`).toBe(true)
      expect(FORBIDDEN_NOBLE_OR_HERO_PACKS.has(v.packId)).toBe(false)
      expect(v.cries.length).toBeGreaterThanOrEqual(1)
    }

    expect(LAC_DUONG_STALL_VENDORS).toHaveLength(6)
    for (const v of LAC_DUONG_STALL_VENDORS) {
      expect(allowed.has(v.packId), `Lac Duong vendor ${v.id} must be an ordinary commoner`).toBe(true)
      expect(FORBIDDEN_NOBLE_OR_HERO_PACKS.has(v.packId)).toBe(false)
      expect(v.facing).toBe('north')
      expect(Math.hypot(v.duskDepartDx, v.duskDepartDz)).toBeGreaterThanOrEqual(3.5)
      expect(v.cries.every((c) => c.trim().length >= 8)).toBe(true)
    }

    const { root, controller, cleanup } = setupController()
    controller.setZone('zone_starter_courtyard')
    expect(controller.getKeepPackIds()).toHaveLength(8)
    expect(root.children).toHaveLength(4)
    const diag = controller.getDiagnostic()
    expect(diag.vendorCount).toBe(4)
    expect(diag.pedestrianCount).toBe(0)
    expect(diag.visiblePedestrians).toBe(0)
    const raycaster = new THREE.Raycaster(new THREE.Vector3(-5.4, 1.2, 2.0), new THREE.Vector3(0, 0, -1))
    expect(raycaster.intersectObjects(root.children, true)).toHaveLength(0)

    controller.setZone('town_lac_duong')
    expect(controller.getKeepPackIds()).toHaveLength(8)
    expect(root.children).toHaveLength(6)
    expect(controller.getDiagnostic().vendorCount).toBe(6)
    expect(controller.getDiagnostic().pedestrianCount).toBe(0)

    controller.setZone('town_hac_thuy')
    expect(controller.getKeepPackIds()).toHaveLength(0)
    expect(controller.getDiagnostic().vendorCount).toBe(0)
    cleanup()
  })
})

it('distinguishes locals from services and responds to rain and closing time', () => {
  const rain = { activeWeather: 'rain', isDuskDeparture: false }
  expect(localGreeting('vendor_w_produce', rain)).toBe('rain')
  expect(localGreeting('vendor_sq_e_herbs', { ...rain, isDuskDeparture: true })).toBe('dusk')
  expect(localGreeting('villager_tp_well_plaza', rain)).toBe('village')
  expect(localGreeting('vendor_w_tea', rain)).toBe('stall')
})
