// Unit tests for Wave 6D 3D diegetic encounter props (blueprint_crate, tangmen_forge_bench,
// waterfront_go_board, moonlit_flute_lantern) and HDR Ky Ngo VFX bursts (ky_ngo_needle_burst, ky_ngo_tidal_wave).

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import {
  buildDiegeticEncounterProp,
  createSharedDiegeticMaterials,
  stepDiegeticMotes,
} from './ws3dDiegeticWorldProps'
import { Ws3dKyNgoVfxController } from './ws3dKyNgoVfx'
import type { Ws3dVfxPools } from './ws3dVfxPools'

function makeBurstEvent(burstKind: 'ky_ngo_needle_burst' | 'ky_ngo_tidal_wave'): SkillVfxEvent {
  return {
    id: `test_${burstKind}`,
    seq: 1,
    kind: burstKind === 'ky_ngo_tidal_wave' ? 'heal_pulse' : 'skill_burst',
    burstKind,
    vfxPackId: null,
    x: 1000,
    y: 1000,
    rotationRad: 0,
    radiusPx: 136,
    worldScale: 1,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: burstKind === 'ky_ngo_tidal_wave' ? 'water' : 'wood',
    delayMs: 0,
    ttlMs: 900,
    vfx3d: {
      presetId: burstKind,
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_util_radial_glow',
      elementPalette: burstKind === 'ky_ngo_tidal_wave' ? 'water' : 'wood',
      hdrIntensity: 1.72,
      lightRadiusM: 4.0,
      lightColorHex: '#14b8a6',
      accentColorHex: '#99f6e4',
      hitstopMs: 0,
      cameraShakePx: 0,
      groundConform: true,
    },
  }
}

describe('Wave 6D WS3D Props & HDR VFX Bursts', () => {
  it('builds all 4 Wave 6D encounter props with bloom-safe materials, NOOP raycasts, animated motes, and full disposal', () => {
    const sharedDisposables: { dispose: () => void }[] = []
    const sharedMats = createSharedDiegeticMaterials(sharedDisposables)

    for (const kind of [
      'blueprint_crate',
      'tangmen_forge_bench',
      'waterfront_go_board',
      'moonlit_flute_lantern',
    ] as const) {
      const disposables: { dispose: () => void }[] = []
      const built = buildDiegeticEncounterProp(kind, 'legendary', sharedMats, disposables, 1.5)
      expect(built.group.name).toBe(`WS3D_KyNgoProp_${kind}`)

      let meshCount = 0
      built.group.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return
        meshCount += 1
        expect(obj.raycast).not.toBe(THREE.Mesh.prototype.raycast)
        if (obj.material instanceof THREE.MeshStandardMaterial && obj.material.emissive.getHex() !== 0) {
          expect(obj.material.emissiveIntensity).toBeLessThan(1.0)
        }
      })
      expect(meshCount).toBeGreaterThanOrEqual(8)
      expect(built.motes.items.length).toBeGreaterThanOrEqual(6)

      stepDiegeticMotes([built.motes], 1.25)
      for (const item of built.motes.items) {
        expect(Number.isFinite(item.mesh.position.x)).toBe(true)
        expect(Number.isFinite(item.mesh.position.y)).toBe(true)
        expect(Number.isFinite(item.mesh.position.z)).toBe(true)
      }

      expect(disposables.length).toBeGreaterThan(0)
      for (const d of disposables) d.dispose()
    }

    for (const d of sharedDisposables) d.dispose()
  })

  it('spawns, animates, and cleanly disposes ky_ngo_needle_burst (#5B) and ky_ngo_tidal_wave (#6B) HDR bursts', () => {
    const spawnImpactLight = vi.fn()
    const fakePools = { spawnImpactLight } as unknown as Ws3dVfxPools
    const controller = new Ws3dKyNgoVfxController(fakePools)
    const onImpulse = vi.fn()

    expect(
      controller.handleEvent(makeBurstEvent('ky_ngo_needle_burst'), {
        endWx: 2,
        endY: 0,
        endWz: -3,
        nightFactor: 0.2,
        onImpulse,
      }),
    ).toBe(true)
    expect(
      controller.handleEvent(makeBurstEvent('ky_ngo_tidal_wave'), {
        endWx: 5,
        endY: 0,
        endWz: 1,
        nightFactor: 1.0,
        onImpulse,
      }),
    ).toBe(true)

    expect(controller.getActiveCount()).toBe(2)
    expect(spawnImpactLight).toHaveBeenCalledTimes(2)
    // Only needle burst carries impact hitstop/shake; tidal wave is serene (0 hitstop/shake).
    expect(onImpulse).toHaveBeenCalledTimes(1)
    expect(onImpulse).toHaveBeenCalledWith(22, 4)

    // Verify all ring/shard materials are HDR toneMapped: false and raycast is NOOP.
    controller.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      expect(obj.raycast).not.toBe(THREE.Mesh.prototype.raycast)
      const mat = obj.material as THREE.Material
      expect(mat.toneMapped).toBe(false)
    })

    // Step across the full 0.9s TTL in 0.1s increments until auto-disposed.
    for (let i = 0; i < 12; i += 1) {
      controller.update(0.1)
    }
    expect(controller.getActiveCount()).toBe(0)
    expect(controller.root.children).toHaveLength(0)

    controller.dispose()
    expect(
      controller.handleEvent(makeBurstEvent('ky_ngo_tidal_wave'), {
        endWx: 0,
        endY: 0,
        endWz: 0,
        nightFactor: 1,
        onImpulse,
      }),
    ).toBe(false)
  })
})
