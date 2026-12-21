// Guards on-disk binary asset checks when the Google Drive binary mirror is absent in Git-only CI,
// while keeping JSON manifest schemas and path-traversal security checks unconditional.

import fs from 'node:fs'
import path from 'node:path'
import { expect } from 'vitest'
import { PROJECT_ROOT } from './scanFiles'

const CANARY_SYNCED_BINARY_REL_PATH = 'public/assets/ws3d/original_zones/du_tien_dao/landscape.glb'

export function hasSyncedBinaryAssets(): boolean {
  if (process.env.REQUIRE_BINARY_ASSETS === '1') {
    return true
  }
  return fs.existsSync(path.join(PROJECT_ROOT, CANARY_SYNCED_BINARY_REL_PATH))
}

export function assertSafeRelativePathString(
  baseDir: string,
  relPath: string,
  context: string,
): string {
  expect(relPath.length, `${context}: empty asset path`).toBeGreaterThan(0)
  expect(
    path.isAbsolute(relPath) || path.win32.isAbsolute(relPath),
    `${context}: absolute path disallowed (${relPath})`,
  ).toBe(false)
  expect(
    relPath.split(/[\\/]/).includes('..'),
    `${context}: parent traversal disallowed (${relPath})`,
  ).toBe(false)
  const resolvedBase = path.resolve(baseDir)
  const resolvedTarget = path.resolve(baseDir, relPath)
  expect(
    resolvedTarget.startsWith(resolvedBase + path.sep),
    `${context}: path escapes base directory (${relPath})`,
  ).toBe(true)
  return resolvedTarget
}
