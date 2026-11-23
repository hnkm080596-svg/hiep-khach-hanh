import { describe, expect, it } from 'vitest'
import { adaptMcsCompiledBundle } from './mcsBundleAdapter'

describe('adaptMcsCompiledBundle', () => {
  it('converts valid 1.0.0-mcs bundle geometry, strips borderMargin obstacles, and resolves safe_spawn', () => {
    const adapted = adaptMcsCompiledBundle({
      schemaVersion: '1.0.0-mcs',
      sceneId: 'thanh_phong_thon',
      zoneWidth: 2000,
      zoneHeight: 1280,
      worldGeometry: {
        projectedWalkSurfaces: [
          {
            id: 'walk_main',
            provenance: 'main',
            points: [
              { x: 40, y: 40 },
              { x: 1960, y: 40 },
              { x: 1960, y: 1240 },
              { x: 40, y: 1240 },
            ],
          },
        ],
        projectedObstacles: [
          {
            id: 'border_top',
            provenance: 'borderMargin',
            points: [
              { x: 0, y: 0 },
              { x: 2000, y: 0 },
              { x: 2000, y: 32 },
              { x: 0, y: 32 },
            ],
          },
          {
            id: 'blocker_well',
            provenance: 'blocker:well',
            points: [
              { x: 650, y: 600 },
              { x: 720, y: 600 },
              { x: 720, y: 660 },
              { x: 650, y: 660 },
            ],
          },
        ],
        actorProfiles: [
          {
            id: 'human',
            actorFoot: { radiusX: 12, radiusY: 6 },
            plannerFoot: { radiusX: 14, radiusY: 7 },
          },
        ],
      },
      spawns: [
        {
          id: 'safe_spawn',
          actorProfileId: 'human',
          projected: { x: 874.6, y: 645.2 },
        },
      ],
    })

    expect(adapted.sceneId).toBe('thanh_phong_thon')
    expect(adapted.safeSpawn).toEqual({ x: 875, y: 645 })
    expect(adapted.groundManifestParts.walkableSurfaces).toHaveLength(1)
    expect(adapted.groundManifestParts.walkableObstacles.map((o) => o.id)).toEqual(['blocker_well'])
  })

  it('fails closed on invalid schemaVersion or empty walk surfaces', () => {
    expect(() =>
      adaptMcsCompiledBundle({
        schemaVersion: '0.9.0-legacy',
        sceneId: 'thanh_phong_thon',
        zoneWidth: 2000,
        zoneHeight: 1280,
        worldGeometry: { projectedWalkSurfaces: [], projectedObstacles: [], actorProfiles: [] },
        spawns: [],
      }),
    ).toThrow()
  })
})
