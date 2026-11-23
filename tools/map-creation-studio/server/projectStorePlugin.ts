// Vite dev-server middleware plugin for MCS project persistence & CAS approvals.
// Studio-only server endpoint (/api/mcs/*); omitted from production game builds.

import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath, URL } from 'node:url'
import type { Plugin } from 'vite'
import {
  freezeNavigation,
  listProjects,
  loadProject,
  ProjectStoreError,
  requestNavigationChange,
  saveProjectDraft,
} from './projectStore'
import {
  listSpritePacks,
  loadSpritePackManifest,
  resolveSpritePackAssetPath,
  SpritePackStoreError,
} from './spritePackStore'

const DEFAULT_PROJECTS_ROOT = fileURLToPath(
  new URL('../../../art-source/map-studio-projects', import.meta.url),
)
const DEFAULT_SPRITE_PACKS_ROOT = fileURLToPath(
  new URL('../../../art-source/wuxia-sprite-packs', import.meta.url),
)

const MAX_BODY_BYTES = 16 * 1024 * 1024

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(payload))
}

function decodeSceneIdParam(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new ProjectStoreError(400, 'INVALID_SCENE_ID', 'Malformed sceneId URL encoding')
  }
}

function decodeSpritePackIdParam(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    throw new SpritePackStoreError(400, 'INVALID_SPRITE_PACK_ID', 'Malformed sprite packId URL encoding')
  }
}

function readJsonObjectBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let settled = false
    const fail = (error: unknown): void => {
      if (settled) return
      settled = true
      reject(error)
    }
    const succeed = (value: Record<string, unknown>): void => {
      if (settled) return
      settled = true
      resolve(value)
    }

    req.on('data', (chunk: Buffer) => {
      if (settled) return
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        fail(new ProjectStoreError(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds limit'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) {
        succeed({})
        return
      }
      try {
        const parsed = JSON.parse(text) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          fail(new ProjectStoreError(400, 'INVALID_PAYLOAD', 'Expected a JSON object payload'))
          return
        }
        succeed(parsed as Record<string, unknown>)
      } catch {
        fail(new ProjectStoreError(400, 'INVALID_JSON', 'Malformed JSON body'))
      }
    })
    req.on('error', fail)
    req.on('close', () => {
      if (!settled && !req.complete) {
        fail(new ProjectStoreError(400, 'ABORTED_REQUEST', 'Request closed before body completed'))
      }
    })
  })
}

function requirePositiveInt(body: Record<string, unknown>, field: string): number {
  const value = body[field]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ProjectStoreError(400, 'INVALID_PAYLOAD', `${field} must be a positive integer`)
  }
  return value
}

function requireStringField(body: Record<string, unknown>, field: string): string {
  const value = body[field]
  if (typeof value !== 'string') {
    throw new ProjectStoreError(400, 'INVALID_PAYLOAD', `${field} must be a string`)
  }
  return value
}

function handleError(res: ServerResponse, error: unknown): void {
  if (error instanceof ProjectStoreError || error instanceof SpritePackStoreError) {
    sendJson(res, error.statusCode, { error: error.code, message: error.message })
    return
  }
  const message = error instanceof Error ? error.message : 'Internal studio server error'
  sendJson(res, 500, { error: 'INTERNAL_ERROR', message })
}

export function mcsProjectStorePlugin(
  projectsRoot = DEFAULT_PROJECTS_ROOT,
  spritePacksRoot = process.env.MCS_SPRITE_PACKS_DIR?.trim() || DEFAULT_SPRITE_PACKS_ROOT,
): Plugin {
  return {
    name: 'mcs-project-store-middleware',
    configureServer(server) {
      server.middlewares.use('/api/mcs', async (req, res) => {
        const rawUrl = req.url ?? '/'
        const pathname = rawUrl.split('?')[0] ?? '/'
        const method = (req.method ?? 'GET').toUpperCase()

        try {
          if (method === 'GET' && pathname === '/projects') {
            sendJson(res, 200, { projects: listProjects(projectsRoot) })
            return
          }

          const projectMatch = /^\/projects\/([^/]+)$/.exec(pathname)
          if (method === 'GET' && projectMatch) {
            const sceneId = decodeSceneIdParam(projectMatch[1]!)
            sendJson(res, 200, loadProject(projectsRoot, sceneId))
            return
          }

          const draftMatch = /^\/projects\/([^/]+)\/draft$/.exec(pathname)
          if (method === 'PUT' && draftMatch) {
            const sceneId = decodeSceneIdParam(draftMatch[1]!)
            const body = await readJsonObjectBody(req)
            if (typeof body.sceneId === 'string' && body.sceneId !== sceneId) {
              throw new ProjectStoreError(400, 'SCENE_ID_MISMATCH', 'URL sceneId differs from payload')
            }
            const casWalk = req.headers['x-mcs-expected-walk-hash'] ?? req.headers['if-match']
            const casProj = req.headers['x-mcs-expected-projection-hash']
            const expectedWalkHash = typeof casWalk === 'string' && casWalk.trim() ? casWalk.trim().replace(/^"|"$/g, '') : undefined
            const expectedProjectionHash = typeof casProj === 'string' && casProj.trim() ? casProj.trim().replace(/^"|"$/g, '') : undefined
            const result = saveProjectDraft(
              projectsRoot,
              body,
              expectedWalkHash || expectedProjectionHash
                ? {
                    ...(expectedWalkHash ? { expectedWalkHash } : {}),
                    ...(expectedProjectionHash ? { expectedProjectionHash } : {}),
                  }
                : undefined,
            )
            sendJson(res, 200, result)
            return
          }

          const freezeMatch = /^\/projects\/([^/]+)\/freeze$/.exec(pathname)
          if (method === 'POST' && freezeMatch) {
            const sceneId = decodeSceneIdParam(freezeMatch[1]!)
            const body = await readJsonObjectBody(req)
            const expectedProjectionHash =
              typeof body.expectedProjectionHash === 'string' && body.expectedProjectionHash.trim()
                ? body.expectedProjectionHash.trim()
                : undefined
            const result = freezeNavigation(projectsRoot, {
              sceneId,
              expectedRevision: requirePositiveInt(body, 'expectedRevision'),
              expectedWalkHash: requireStringField(body, 'expectedWalkHash'),
              ...(expectedProjectionHash ? { expectedProjectionHash } : {}),
              idempotencyKey: requireStringField(body, 'idempotencyKey'),
            })
            sendJson(res, 200, result)
            return
          }

          const changeMatch = /^\/projects\/([^/]+)\/change-request$/.exec(pathname)
          if (method === 'POST' && changeMatch) {
            const sceneId = decodeSceneIdParam(changeMatch[1]!)
            const body = await readJsonObjectBody(req)
            const result = requestNavigationChange(projectsRoot, {
              sceneId,
              expectedRevision: requirePositiveInt(body, 'expectedRevision'),
              reason: requireStringField(body, 'reason'),
              idempotencyKey: requireStringField(body, 'idempotencyKey'),
            })
            sendJson(res, 200, result)
            return
          }

          if (method === 'GET' && pathname === '/sprite-packs') {
            sendJson(res, 200, { packs: listSpritePacks(spritePacksRoot) })
            return
          }

          const packManifestMatch = /^\/sprite-packs\/([^/]+)\/manifest$/.exec(pathname)
          if (method === 'GET' && packManifestMatch) {
            const packId = decodeSpritePackIdParam(packManifestMatch[1]!)
            sendJson(res, 200, { manifest: loadSpritePackManifest(spritePacksRoot, packId) })
            return
          }

          const packAssetMatch = /^\/sprite-packs\/([^/]+)\/assets\/(.+)$/.exec(pathname)
          if (method === 'GET' && packAssetMatch) {
            const packId = decodeSpritePackIdParam(packAssetMatch[1]!)
            let relAssetPath: string
            try {
              relAssetPath = decodeURIComponent(packAssetMatch[2]!)
            } catch {
              throw new SpritePackStoreError(400, 'INVALID_SPRITE_ASSET_PATH', 'Malformed sprite asset URL encoding')
            }
            const assetFilePath = resolveSpritePackAssetPath(spritePacksRoot, packId, relAssetPath)
            const pngBytes = readFileSync(assetFilePath)
            res.statusCode = 200
            res.setHeader('Content-Type', 'image/png')
            res.setHeader('Cache-Control', 'no-store')
            res.end(pngBytes)
            return
          }

          sendJson(res, 404, {
            error: 'NOT_FOUND',
            message: `Unknown MCS API route: ${method} ${pathname}`,
          })
        } catch (error: unknown) {
          handleError(res, error)
        }
      })
    },
  }
}
