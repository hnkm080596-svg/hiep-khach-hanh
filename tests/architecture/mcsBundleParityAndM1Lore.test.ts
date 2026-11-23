// Verifies all 11 WS 3D compiled zone bundles, M1 Thanh Phong Thon lore exclusions,
// and walkability alignment for safeSpawn, relay stations, portals, targetSpawns, NPCs, spawns, and resource nodes.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { getWorldSpawnsForZone, STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { CAI_BANG_ZONE_DEF, CAI_BANG_ZONE_GROUND_MANIFEST } from '@/data/maps/caiBangZoneManifest'
import { DAO_HOA_ZONE_DEF, DAO_HOA_ZONE_GROUND_MANIFEST } from '@/data/maps/daoHoaZoneManifest'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST } from '@/data/maps/giaHungZoneManifest'
import { HAC_THUY_GROUND_MANIFEST, HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { LAC_DUONG_GROUND_MANIFEST, LAC_DUONG_TOWN_DEF } from '@/data/maps/lacDuongZoneManifest'
import { NGU_DOC_ZONE_DEF, NGU_DOC_ZONE_GROUND_MANIFEST } from '@/data/maps/nguDocZoneManifest'
import { ROAD_HIEM_DIA_GROUND_MANIFEST, ROAD_HIEM_DIA_ZONE_DEF } from '@/data/maps/roadHiemDiaZoneManifest'
import { ROAD_SO_CAP_GROUND_MANIFEST, ROAD_SO_CAP_ZONE_DEF } from '@/data/maps/roadSoCapZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { THIEU_LAM_ZONE_DEF, THIEU_LAM_ZONE_GROUND_MANIFEST } from '@/data/maps/thieuLamZoneManifest'
import { VO_DANG_ZONE_DEF, VO_DANG_ZONE_GROUND_MANIFEST } from '@/data/maps/voDangZoneManifest'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { PROJECT_ROOT, readRepoFile } from './helpers/scanFiles'

const INTERCONNECTED_ZONES = [
  {
    slug: 'thanh_phong_thon',
    manifestPath: 'src/data/maps/starterZoneManifest.ts',
    zoneDef: STARTER_ZONE_DEF,
    groundManifest: STARTER_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_gia_hung',
    manifestPath: 'src/data/maps/giaHungZoneManifest.ts',
    zoneDef: GIA_HUNG_TOWN_DEF,
    groundManifest: GIA_HUNG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'road_so_cap_giang_nam',
    manifestPath: 'src/data/maps/roadSoCapZoneManifest.ts',
    zoneDef: ROAD_SO_CAP_ZONE_DEF,
    groundManifest: ROAD_SO_CAP_GROUND_MANIFEST,
  },
  {
    slug: 'sect_tung_son_thieu_lam',
    manifestPath: 'src/data/maps/thieuLamZoneManifest.ts',
    zoneDef: THIEU_LAM_ZONE_DEF,
    groundManifest: THIEU_LAM_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'sect_vo_dang',
    manifestPath: 'src/data/maps/voDangZoneManifest.ts',
    zoneDef: VO_DANG_ZONE_DEF,
    groundManifest: VO_DANG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'sect_cai_bang',
    manifestPath: 'src/data/maps/caiBangZoneManifest.ts',
    zoneDef: CAI_BANG_ZONE_DEF,
    groundManifest: CAI_BANG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_lac_duong',
    manifestPath: 'src/data/maps/lacDuongZoneManifest.ts',
    zoneDef: LAC_DUONG_TOWN_DEF,
    groundManifest: LAC_DUONG_GROUND_MANIFEST,
  },
  {
    slug: 'road_hiem_dia_tay_nam',
    manifestPath: 'src/data/maps/roadHiemDiaZoneManifest.ts',
    zoneDef: ROAD_HIEM_DIA_ZONE_DEF,
    groundManifest: ROAD_HIEM_DIA_GROUND_MANIFEST,
  },
  {
    slug: 'sect_dao_hoa_dao',
    manifestPath: 'src/data/maps/daoHoaZoneManifest.ts',
    zoneDef: DAO_HOA_ZONE_DEF,
    groundManifest: DAO_HOA_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_hac_thuy',
    manifestPath: 'src/data/maps/hacThuyZoneManifest.ts',
    zoneDef: HAC_THUY_TOWN_DEF,
    groundManifest: HAC_THUY_GROUND_MANIFEST,
  },
  {
    slug: 'sect_ngu_doc',
    manifestPath: 'src/data/maps/nguDocZoneManifest.ts',
    zoneDef: NGU_DOC_ZONE_DEF,
    groundManifest: NGU_DOC_ZONE_GROUND_MANIFEST,
  },
] as const

describe('architecture: WS 3D 11-zone bundle validity and M1 lore invariants', () => {
  it('validates all 11 compiled bundle.json files and ensures manifests adapt them without polygon literals', () => {
    expect(INTERCONNECTED_ZONES).toHaveLength(11)

    for (const entry of INTERCONNECTED_ZONES) {
      const srcBundlePath = path.join(PROJECT_ROOT, `src/data/maps/${entry.slug}.bundle.json`)
      expect(fs.existsSync(srcBundlePath), `Missing bundle ${srcBundlePath}`).toBe(true)
      const bundleRaw = JSON.parse(fs.readFileSync(srcBundlePath, 'utf8')) as {
        schemaVersion?: string
        compileReport?: { ok?: boolean; errors?: unknown[]; walkHash?: string }
      }
      expect(bundleRaw.schemaVersion).toBe('1.0.0-mcs')
      expect(bundleRaw.compileReport?.ok, `${entry.slug} compileReport.ok`).toBe(true)
      expect(bundleRaw.compileReport?.errors, `${entry.slug} compileReport.errors`).toEqual([])
      expect(typeof bundleRaw.compileReport?.walkHash, `${entry.slug} walkHash`).toBe('string')
      expect(bundleRaw.compileReport!.walkHash!.length, `${entry.slug} walkHash length`).toBeGreaterThanOrEqual(16)

      const adapted = adaptMcsCompiledBundle(bundleRaw)
      expect(adapted.sceneId).toBe(entry.slug)
      expect(adapted.zoneWidth).toBe(entry.zoneDef.width)
      expect(adapted.zoneHeight).toBe(entry.zoneDef.height)

      const manifestSource = readRepoFile(entry.manifestPath)
      expect(manifestSource).toContain('adaptMcsCompiledBundle')
      expect(manifestSource).not.toContain('walkableSurfaces:')
      expect(manifestSource).not.toContain('walkableObstacles:')
    }
  })

  it('decouples ws3dZoneBuilder and WorldMapContract from prop_tieu_xa and showConvoyCart', () => {
    const builderSource = readRepoFile('src/game/ws3d/ws3dZoneBuilder.ts')
    const contractSource = readRepoFile('src/core/world/WorldMapContract.ts')
    const starterManifestSource = readRepoFile('src/data/maps/starterZoneManifest.ts')

    expect(builderSource).not.toContain('prop_tieu_xa')
    expect(builderSource).not.toContain('showConvoyCart')
    expect(contractSource).not.toContain('showConvoyCart')
    expect(starterManifestSource).not.toContain('showConvoyCart')
  })

  it('excludes mob_dong_nhan_za001 from M1 enemy templates, starter spawns, and public catalog', () => {
    const templateIds = Object.keys(WAVE1_ENEMY_TEMPLATES)
    expect(templateIds).not.toContain('dong_nhan_za001')
    expect(templateIds).not.toContain('mob_dong_nhan_za001')

    for (const template of Object.values(WAVE1_ENEMY_TEMPLATES)) {
      expect(template.templateId).not.toContain('dong_nhan')
      expect(template.spritePackId).not.toContain('dong_nhan')
    }

    for (const spawn of STARTER_ZONE_SPAWNS) {
      expect(spawn.templateId).not.toContain('dong_nhan')
      expect(spawn.spritePackId).not.toContain('dong_nhan')
    }

    const catalogRaw = JSON.parse(readRepoFile('public/assets/asset-catalog.json')) as {
      spritePacks?: string[]
    }
    for (const pack of catalogRaw.spritePacks ?? []) {
      expect(pack).not.toContain('dong_nhan')
    }
  })

  it('keeps safeSpawn, relay stations, bidirectional portals, targetSpawns, NPCs, spawns, and resource nodes walkable across all 11 zones', () => {
    const zoneById = new Map(INTERCONNECTED_ZONES.map((z) => [z.zoneDef.id, z.zoneDef]))
    for (const entry of INTERCONNECTED_ZONES) {
      registerProductionZone(entry.zoneDef, entry.groundManifest)
    }

    for (const entry of INTERCONNECTED_ZONES) {
      const zone = entry.zoneDef
      expect(
        isZonePointBlocked(zone, zone.safeSpawn.x, zone.safeSpawn.y),
        `${zone.id} safeSpawn (${zone.safeSpawn.x},${zone.safeSpawn.y}) blocked`,
      ).toBe(false)

      for (const relay of zone.relayStations) {
        expect(
          isZonePointBlocked(zone, relay.position.x, relay.position.y),
          `${zone.id} relay ${relay.id} blocked`,
        ).toBe(false)
      }

      for (const portal of zone.portals) {
        expect(
          isZonePointBlocked(zone, portal.x, portal.y),
          `${zone.id} portal ${portal.id} blocked`,
        ).toBe(false)
        const targetZone = zoneById.get(portal.targetZoneId)
        expect(targetZone, `Missing targetZone ${portal.targetZoneId}`).toBeDefined()
        if (targetZone) {
          expect(
            isZonePointBlocked(targetZone, portal.targetSpawn.x, portal.targetSpawn.y),
            `${portal.id} targetSpawn (${portal.targetSpawn.x},${portal.targetSpawn.y}) blocked in ${targetZone.id}`,
          ).toBe(false)
          const returnPortal = targetZone.portals.find((rp) => rp.targetZoneId === zone.id)
          expect(returnPortal, `${portal.id} missing return portal in ${targetZone.id}`).toBeDefined()
        }
      }

      for (const npc of zone.npcPlacements ?? []) {
        expect(
          isZonePointBlocked(zone, npc.position.x, npc.position.y),
          `${zone.id} npc ${npc.npcId} blocked`,
        ).toBe(false)
      }

      for (const spawn of getWorldSpawnsForZone(zone.id)) {
        expect(
          isZonePointBlocked(zone, spawn.position.x, spawn.position.y),
          `${zone.id} spawn ${spawn.spawnId} blocked`,
        ).toBe(false)
        for (const wp of spawn.patrolWaypoints ?? []) {
          expect(
            isZonePointBlocked(zone, wp.x, wp.y),
            `${zone.id} patrol waypoint (${wp.x},${wp.y}) for ${spawn.spawnId} blocked`,
          ).toBe(false)
        }
      }
    }

    const elementsCovered = new Set<string>()
    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      elementsCovered.add(node.element)
      const nodeZone = zoneById.get(node.zoneId)
      expect(nodeZone, `Missing node zone ${node.zoneId} for ${node.nodeId}`).toBeDefined()
      if (nodeZone) {
        expect(
          isZonePointBlocked(nodeZone, node.position.x, node.position.y),
          `${node.zoneId} node ${node.nodeId} (${node.position.x},${node.position.y}) blocked`,
        ).toBe(false)
      }
    }
    expect([...elementsCovered].sort()).toEqual(['earth', 'fire', 'metal', 'water', 'wood'])
  })
})
