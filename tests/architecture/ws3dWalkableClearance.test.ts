// Mathematical architecture guard for v2 multi-tier WS 3D worlds:
// enforces solid building obstacles, walkable gate archways/stairs/bridges, elevation monotonicity, and zero deprecated kits.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { getWorldZone, registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { Ws3dElevationField } from '@/game/ws3d/ws3dElevation'
import {
  WS3D_PX_PER_METER_X,
  WS3D_PX_PER_METER_Z,
  ws3dSceneManifestSchema,
} from '@/game/ws3d/ws3dSchema'
import { PROJECT_ROOT } from './helpers/scanFiles'

const WS3D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d')

describe('architecture: WS 3D v2 multi-tier walkable clearance, stairs, bridges, and gate invariants', () => {
  it('ensures deprecated jiangnan_village kit is removed and every v2 scene aligns solid buildings, walkable arches, stairs, and bridges', () => {
    expect(fs.existsSync(path.join(WS3D_ROOT, 'kits', 'jiangnan_village'))).toBe(false)

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const zone = entry.zoneDef
      const slug = entry.groundManifest.slug
      const scenePath = path.join(WS3D_ROOT, 'maps', slug, 'scene3d.json')
      const parsed = ws3dSceneManifestSchema.safeParse(JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown)
      expect(parsed.success, `${slug}: ${parsed.success ? '' : parsed.error.message}`).toBe(true)
      if (!parsed.success) continue
      const scene = parsed.data
      const elevation = new Ws3dElevationField(scene)

      // Solid buildings must block their interior centers; open village gate arches must remain walkable through center.
      for (const b of scene.buildings) {
        const cx = Math.round(b.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(b.wz * WS3D_PX_PER_METER_Z)
        if (b.model === 'village_gate_arch.glb') {
          expect(
            isZonePointBlocked(zone, cx, cy),
            `${slug} gate arch ${b.id} walkthrough center (${cx},${cy}) must be walkable`,
          ).toBe(false)
        } else {
          expect(
            isZonePointBlocked(zone, cx, cy),
            `${slug} building ${b.id} (${b.model}) center (${cx},${cy}) must be blocked`,
          ).toBe(true)
        }
      }

      // Every staircase center must be walkable and smoothly interpolate elevation from fromY to toY.
      for (const stair of scene.stairs) {
        const cx = Math.round(stair.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(stair.wz * WS3D_PX_PER_METER_Z)
        expect(
          isZonePointBlocked(zone, cx, cy),
          `${slug} stair ${stair.id} center (${cx},${cy}) must be walkable`,
        ).toBe(false)
        const midY = elevation.getGroundHeight(stair.wx, stair.wz)
        expect(midY).toBeCloseTo((stair.fromY + stair.toY) * 0.5, 2)
      }

      // Every bridge center must be walkable and report dry arched deck height.
      for (const br of scene.bridges) {
        const cx = Math.round(br.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(br.wz * WS3D_PX_PER_METER_Z)
        expect(
          isZonePointBlocked(zone, cx, cy),
          `${slug} bridge ${br.id} center (${cx},${cy}) must be walkable`,
        ).toBe(false)
        expect(elevation.isDryAt(br.wx, br.wz), `${slug} bridge ${br.id} must be dry`).toBe(true)
        expect(elevation.getGroundHeight(br.wx, br.wz)).toBeCloseTo(br.wy + br.archHeightM, 2)
      }
    }
  })

  it('keeps thanh_phong_thon foreground sightline clear of tall 2D trees and proves multi-tier +1.8m climb', () => {
    const scenePath = path.join(WS3D_ROOT, 'maps', 'thanh_phong_thon', 'scene3d.json')
    const scene = ws3dSceneManifestSchema.parse(JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown)
    const elevation = new Ws3dElevationField(scene)

    expect(elevation.getGroundHeight(42.0, 38.8)).toBeCloseTo(0.0, 2)
    expect(elevation.getGroundHeight(42.0, 19.0)).toBeCloseTo(1.8, 2)
    expect(scene.stairs.length).toBeGreaterThanOrEqual(2)
    expect(scene.bridges.length).toBeGreaterThanOrEqual(2)

    // Keep immediate spawn plaza foreground open so the hero stays visible under telephoto camera.
    for (const card of scene.foliage2d) {
      const blocksHeroPlaza = card.heightM >= 4.0 && card.wx >= 36 && card.wx <= 48 && card.wz >= 37 && card.wz <= 44
      expect(blocksHeroPlaza, `Tall foliage ${card.id} blocks spawn plaza sightline (${card.wx}, ${card.wz})`).toBe(false)
    }
  })
})
