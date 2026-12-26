// Unit tests for Ws3dHeroMeditationParticles (gentle ascending helical swirl around seated hero,
// Heart-Method-tinted sub-bloom linear HDR palettes < 1.0, and [Z] / Dai Toa Thien integration).
// @vitest-environment jsdom

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import {
  MEDITATION_MOTE_COUNT,
  MEDITATION_STAR_COUNT,
  resolveMeditationPalette,
  Ws3dHeroMeditationParticles,
} from './ws3dHeroMeditationParticles'
import { resolveHeartMethodAuraSpec } from './ws3dHeartMethodAuraSpecs'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { HERO_MORTAL_AUTH_PACK_ID } from './ws3dHeroSheetResolver'

function makePlayerState(overrides: Partial<WorldActorVisualState> = {}): WorldActorVisualState {
  return {
    id: 'player',
    kind: 'player',
    templateId: 'vo_mon_nam',
    spritePackId: HERO_MORTAL_AUTH_PACK_ID,
    displayName: 'Thieu Hiep',
    x: 400,
    y: 400,
    facing: 'south',
    pose: 'idle',
    hp: 100,
    maxHp: 100,
    mp: 100,
    maxMp: 100,
    ward: 0,
    earthArmor: 0,
    alive: true,
    moveSpeedPxPerSec: 180,
    isMoving: false,
    isResting: false,
    isSelectedTarget: false,
    hitFlashRemainingMs: 0,
    activeSeals: [],
    inCombat: false,
    equippedWeaponType: 'sword',
    mountTier: 0,
    ...overrides,
  }
}

describe('ws3dHeroMeditationParticles', () => {
  it('starts hidden with pruned matrices, populates 48+14 particles when ramping in, swirls smoothly, and clears on exit', () => {
    const ctrl = new Ws3dHeroMeditationParticles()
    expect(ctrl.root.visible).toBe(false)
    expect(ctrl.root.matrixWorldAutoUpdate).toBe(false)
    expect(ctrl.getDiagnostic()).toMatchObject({ active: false, motesWritten: 0, starsWritten: 0 })

    ctrl.update({ elapsedSec: 1.0, ramp01: 0.75, heroVisible: true, scrollId: null })
    const d1 = ctrl.getDiagnostic()
    expect(ctrl.root.visible).toBe(true)
    expect(ctrl.root.matrixWorldAutoUpdate).toBe(true)
    expect(d1.active).toBe(true)
    expect(d1.motesWritten).toBe(MEDITATION_MOTE_COUNT)
    expect(d1.starsWritten).toBe(MEDITATION_STAR_COUNT)
    expect(d1.palettePeakRgb).toBeLessThan(1.0)

    const motesMesh = ctrl.root.getObjectByName('WS3D_HeroMeditationMotes') as THREE.Mesh
    const offsetAttr = motesMesh.geometry.getAttribute('aOffset') as THREE.InstancedBufferAttribute
    const snapshotPos = [offsetAttr.getX(0), offsetAttr.getY(0), offsetAttr.getZ(0)]

    ctrl.update({ elapsedSec: 1.6, ramp01: 0.9, heroVisible: true, scrollId: 'co_ban_noi_cong' })
    expect([offsetAttr.getX(0), offsetAttr.getY(0), offsetAttr.getZ(0)]).not.toEqual(snapshotPos)

    ctrl.update({ elapsedSec: 2.0, ramp01: 0, heroVisible: true, scrollId: null })
    expect(ctrl.root.visible).toBe(false)
    expect(ctrl.getDiagnostic()).toMatchObject({ active: false, motesWritten: 0, starsWritten: 0 })

    ctrl.update({ elapsedSec: 2.5, ramp01: 0.8, heroVisible: false, scrollId: 'co_ban_noi_cong' })
    expect(ctrl.root.visible).toBe(false)
    ctrl.dispose()
  })

  it('tints particle palettes by equipped Main Heart Method while clamping all HDR channels strictly < 1.0', () => {
    const defPal = resolveMeditationPalette(null)
    expect(resolveMeditationPalette('co_ban_noi_cong')).toEqual(defPal)

    for (const scrollId of [
      'thieu_lam_thien_tong_van_thu',
      'vo_dang_noi_dan_tam_phap',
      'giang_ho_bac_minh_than_cong',
      'giang_ho_thai_huyen_than_cong',
    ]) {
      const pal = resolveMeditationPalette(scrollId)
      expect(pal).not.toEqual(defPal)
      const spec = resolveHeartMethodAuraSpec(scrollId)!
      const colors = [spec.primaryHex, spec.reactiveHex, spec.accentHex]
      for (const [index, rgb] of pal.entries()) {
        const linear = new THREE.Color(colors[index]!)
        const scale = Math.min([0.96, 0.86, 0.82][index]!, 0.88 / Math.max(linear.r, linear.g, linear.b, 1e-4))
        expect(Math.max(...rgb)).toBeGreaterThan(0)
        expect(Math.max(...rgb)).toBeLessThan(1.0)
        expect(rgb[0]).toBeCloseTo(linear.r * scale, 6)
        expect(rgb[1]).toBeCloseTo(linear.g * scale, 6)
        expect(rgb[2]).toBeCloseTo(linear.b * scale, 6)
      }
    }
  })

  it('activates cleanly during [Z] rest and drill_noi_cong while keeping the disabled meditation foot ring hidden', () => {
    const cache = new Ws3dAssetCache()
    const layer = new Ws3dActorLayer(cache)
    const priv = layer as unknown as {
      meditationParticles: Ws3dHeroMeditationParticles
      heroRestMat: THREE.MeshBasicMaterial
    }

    expect(priv.meditationParticles.getDiagnostic().active).toBe(false)

    // Without Heart Method aura: [Z] rest activates particles while the foot ring stays off.
    for (let i = 0; i < 16; i += 1) {
      layer.update(makePlayerState({ isResting: true, pose: 'rest', heartMethodAura: undefined }), [], 0.2 + i * 0.05, 0, false, 0.05)
    }
    expect(priv.meditationParticles.getDiagnostic()).toMatchObject({
      active: true,
      motesWritten: MEDITATION_MOTE_COUNT,
      starsWritten: MEDITATION_STAR_COUNT,
      scrollId: null,
    })
    expect(priv.heroRestMat.opacity).toBe(0)

    // With equipped sect Heart Method aura during drill_noi_cong, particles tint to sect scrollId.
    layer.update(
      makePlayerState({
        isResting: true,
        pose: 'idle',
        activeAnimClip: 'drill_noi_cong',
        heartMethodAura: {
          scrollId: 'thieu_lam_thien_tong_van_thu',
          tier: 2,
          reactiveIntensity01: 0,
          reactivePulseSeq: 0,
          stackRatio01: 0,
        },
      }),
      [],
      1.2,
      0,
      false,
      0.05,
    )
    expect(priv.meditationParticles.getDiagnostic()).toMatchObject({
      active: true,
      scrollId: 'thieu_lam_thien_tong_van_thu',
    })
    expect(priv.heroRestMat.opacity).toBe(0)

    // Stopping meditation disables particles smoothly.
    layer.update(makePlayerState({ isResting: false, pose: 'idle', activeAnimClip: undefined }), [], 2.0, 0, false, 0.05)
    expect(priv.meditationParticles.getDiagnostic().active).toBe(false)

    layer.dispose()
    cache.disposeAll()
  })
})
