// Tests for Wuxia sprite pack domain validation, 8-direction compass mapping,
// disk store traversal guards, and live MCS plugin sprite-pack HTTP endpoints.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mcsProjectStorePlugin } from '../server/projectStorePlugin'
import {
  listSpritePacks,
  loadSpritePackManifest,
  resolveSpritePackAssetPath,
  SpritePackStoreError,
} from '../server/spritePackStore'
import {
  isSafeRelativeAssetPath,
  resolveActionKey,
  resolveDirectionEntry,
  validateWuxiaSpritePackManifest,
  velocityToCompassDirection,
  WUXIA_SPRITE_SCHEMA_VERSION,
} from '../src/domain/wuxiaSpritePack'

const PNG_1X1_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082',
  'hex',
)

function buildValidManifest(packId = 'ba026_wuxia') {
  return {
    schemaVersion: WUXIA_SPRITE_SCHEMA_VERSION,
    packId,
    displayName: 'ba026 Wuxia Hero',
    characterCode: 'ba026',
    cellSize: 128,
    footPivot: { x: 0.5, y: 0.8582 },
    defaultAction: 'combat_idle',
    defaultDirection: 'south-east',
    actions: {
      combat_idle: {
        fps: 12,
        loop: true,
        frameCount: 16,
        directions: {
          'south-east': {
            composite: 'sheets/combat_idle_south-east_composite.png',
            layers: {
              body: 'sheets/combat_idle_south-east_body.png',
              head: 'sheets/combat_idle_south-east_head_hairA.png',
              weapon: 'sheets/combat_idle_south-east_weapon_A.png',
            },
          },
        },
      },
      rest: {
        fps: 8,
        loop: true,
        frameCount: 1,
        directions: {
          'south-east': {
            composite: 'sheets/rest_south-east_composite.png',
          },
        },
      },
    },
  }
}

describe('wuxiaSpritePack domain helpers & validation', () => {
  it('validates canonical manifest and rejects schema, pivot, extension, and traversal errors', () => {
    const valid = validateWuxiaSpritePackManifest(buildValidManifest())
    expect(valid.schemaVersion).toBe(WUXIA_SPRITE_SCHEMA_VERSION)
    expect(valid.actions.rest?.frameCount).toBe(1)

    expect(isSafeRelativeAssetPath('sheets/idle_south-east_body.png')).toBe(true)
    expect(isSafeRelativeAssetPath('../secret.png')).toBe(false)
    expect(isSafeRelativeAssetPath('/abs/file.png')).toBe(false)
    expect(isSafeRelativeAssetPath('sheets\\win.png')).toBe(false)
    expect(isSafeRelativeAssetPath('sheets/evil.txt')).toBe(false)

    expect(() => validateWuxiaSpritePackManifest({ ...buildValidManifest(), schemaVersion: '0.9.0' })).toThrow()
    expect(() => validateWuxiaSpritePackManifest({ ...buildValidManifest(), cellSize: 8 })).toThrow()
    expect(() => validateWuxiaSpritePackManifest({ ...buildValidManifest(), footPivot: { x: 0.5, y: 1.5 } })).toThrow()
    expect(() =>
      validateWuxiaSpritePackManifest({
        ...buildValidManifest(),
        actions: {
          idle: {
            fps: 12,
            loop: true,
            frameCount: 4,
            directions: { 'south-east': { composite: '../../escape.png' } },
          },
        },
        defaultAction: 'idle',
      }),
    ).toThrow()
  })

  it('maps 2D movement vectors cleanly to 8 compass directions and falls back to nearest available', () => {
    expect(velocityToCompassDirection(1, 0)).toBe('east')
    expect(velocityToCompassDirection(1, 1)).toBe('south-east')
    expect(velocityToCompassDirection(0, 1)).toBe('south')
    expect(velocityToCompassDirection(-1, 1)).toBe('south-west')
    expect(velocityToCompassDirection(-1, 0)).toBe('west')
    expect(velocityToCompassDirection(-1, -1)).toBe('north-west')
    expect(velocityToCompassDirection(0, -1)).toBe('north')
    expect(velocityToCompassDirection(1, -1)).toBe('north-east')
    expect(velocityToCompassDirection(0, 0, 'north')).toBe('north')

    const valid = validateWuxiaSpritePackManifest(buildValidManifest())
    const idleDef = valid.actions.combat_idle!
    const exact = resolveDirectionEntry(idleDef, 'south-east')
    expect(exact?.direction).toBe('south-east')
    const nearest = resolveDirectionEntry(idleDef, 'north-west')
    expect(nearest?.direction).toBe('south-east')
    expect(resolveActionKey(valid, ['walk', 'rest'])).toBe('rest')
    expect(resolveActionKey(valid, ['missing_anim'])).toBe('combat_idle')
  })
})

describe('spritePackStore & MCS sprite-pack plugin HTTP endpoints', () => {
  let tmpRoot = ''
  let projectsDir = ''
  let packsDir = ''

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'mcs-sprite-pack-test-'))
    projectsDir = join(tmpRoot, 'projects')
    packsDir = join(tmpRoot, 'packs')
    mkdirSync(projectsDir, { recursive: true })
  })

  afterEach(() => {
    if (tmpRoot) rmSync(tmpRoot, { recursive: true, force: true })
  })

  it('returns empty list when packs root does not exist and serves valid packs securely', () => {
    expect(listSpritePacks(packsDir)).toEqual([])

    const packDir = join(packsDir, 'ba026_wuxia')
    mkdirSync(join(packDir, 'sheets'), { recursive: true })
    writeFileSync(join(packDir, 'manifest.json'), JSON.stringify(buildValidManifest('ba026_wuxia')), 'utf8')
    writeFileSync(join(packDir, 'sheets', 'combat_idle_south-east_body.png'), PNG_1X1_BYTES)

    // Broken pack directory is ignored cleanly without breaking valid pack discovery.
    const brokenDir = join(packsDir, 'broken_pack')
    mkdirSync(brokenDir, { recursive: true })
    writeFileSync(join(brokenDir, 'manifest.json'), '{bad json', 'utf8')

    const list = listSpritePacks(packsDir)
    expect(list).toHaveLength(1)
    expect(list[0]?.packId).toBe('ba026_wuxia')
    expect(list[0]?.actions).toEqual(['combat_idle', 'rest'])

    const loaded = loadSpritePackManifest(packsDir, 'ba026_wuxia')
    expect(loaded.cellSize).toBe(128)

    const resolvedPng = resolveSpritePackAssetPath(packsDir, 'ba026_wuxia', 'sheets/combat_idle_south-east_body.png')
    expect(resolvedPng.endsWith('combat_idle_south-east_body.png')).toBe(true)

    expect(() => resolveSpritePackAssetPath(packsDir, 'ba026_wuxia', '../manifest.json')).toThrow(SpritePackStoreError)
    expect(() => resolveSpritePackAssetPath(packsDir, '../evil', 'sheets/a.png')).toThrow(SpritePackStoreError)
    expect(() => resolveSpritePackAssetPath(packsDir, 'ba026_wuxia', 'sheets/missing.png')).toThrow(SpritePackStoreError)
  })

  it('serves /api/mcs/sprite-packs endpoints and blocks encoded traversal attacks', async () => {
    const packDir = join(packsDir, 'ba026_wuxia')
    mkdirSync(join(packDir, 'sheets'), { recursive: true })
    writeFileSync(join(packDir, 'manifest.json'), JSON.stringify(buildValidManifest('ba026_wuxia')), 'utf8')
    writeFileSync(join(packDir, 'sheets', 'rest_south-east_composite.png'), PNG_1X1_BYTES)

    type ConnectFn = (req: IncomingMessage, res: ServerResponse, next: () => void) => void
    let middleware: ConnectFn | null = null
    const plugin = mcsProjectStorePlugin(projectsDir, packsDir)
    const hook = plugin.configureServer as (srv: {
      middlewares: { use: (prefix: string, fn: ConnectFn) => void }
    }) => void
    hook({
      middlewares: {
        use: (_prefix, fn) => {
          middleware = fn
        },
      },
    })
    expect(middleware).not.toBeNull()

    const srv = createServer((req, res) => {
      if (!req.url?.startsWith('/api/mcs')) {
        res.statusCode = 404
        res.end()
        return
      }
      req.url = req.url.slice('/api/mcs'.length) || '/'
      middleware!(req, res, () => {
        res.statusCode = 404
        res.end()
      })
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve))
    try {
      const addr = srv.address() as { port: number }
      const base = `http://127.0.0.1:${addr.port}`

      const listRes = await fetch(`${base}/api/mcs/sprite-packs`)
      expect(listRes.status).toBe(200)
      const listJson = (await listRes.json()) as { packs: { packId: string }[] }
      expect(listJson.packs.map((p) => p.packId)).toEqual(['ba026_wuxia'])

      const manRes = await fetch(`${base}/api/mcs/sprite-packs/ba026_wuxia/manifest`)
      expect(manRes.status).toBe(200)
      const manJson = (await manRes.json()) as { manifest: { packId: string } }
      expect(manJson.manifest.packId).toBe('ba026_wuxia')

      const imgRes = await fetch(`${base}/api/mcs/sprite-packs/ba026_wuxia/assets/sheets/rest_south-east_composite.png`)
      expect(imgRes.status).toBe(200)
      expect(imgRes.headers.get('content-type')).toBe('image/png')
      expect(Buffer.from(await imgRes.arrayBuffer())).toEqual(PNG_1X1_BYTES)

      const travRes = await fetch(`${base}/api/mcs/sprite-packs/ba026_wuxia/assets/%2e%2e%2fmanifest.json`)
      expect(travRes.status).toBe(400)

      const missingPackRes = await fetch(`${base}/api/mcs/sprite-packs/nonexistent/manifest`)
      expect(missingPackRes.status).toBe(404)

      const malformedPackIdRes = await fetch(`${base}/api/mcs/sprite-packs/%E0%A4%A/manifest`)
      expect(malformedPackIdRes.status).toBe(400)
      const malformedJson = (await malformedPackIdRes.json()) as { error: string }
      expect(malformedJson.error).toBe('INVALID_SPRITE_PACK_ID')
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()))
    }
  })
})
