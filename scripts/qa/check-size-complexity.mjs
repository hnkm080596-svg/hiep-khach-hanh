// Checks production file LOC (warn > 400, fail > 700), per-function cognitive complexity (> 25),
// and validates qa/size-allowlist.json expiration dates.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { analyzeFileMetrics } from './lib/complexity.mjs'
import { getCliFlag, walkWorkspaceFiles } from './lib/file-walk.mjs'

export { analyzeFileMetrics }
export const DEFAULT_WARN_LOC = 400
export const DEFAULT_FAIL_LOC = 700
export const DEFAULT_FAIL_COGNITIVE = 25

function loadAllowlist(rootDir, today, errors) {
  const allowMap = new Map()
  const allowPath = path.join(rootDir, 'qa/size-allowlist.json')
  if (!fs.existsSync(allowPath)) return allowMap

  let allowData
  try {
    allowData = JSON.parse(fs.readFileSync(allowPath, 'utf8'))
  } catch (err) {
    errors.push(`Invalid JSON in qa/size-allowlist.json: ${err instanceof Error ? err.message : String(err)}`)
    return allowMap
  }
  if (!allowData || !Array.isArray(allowData.entries)) return allowMap

  for (const entry of allowData.entries) {
    if (!entry?.path || !entry?.reason || !/^\d{4}-\d{2}-\d{2}$/.test(String(entry.expiresAt ?? ''))) {
      errors.push(`Invalid size-allowlist entry (requires path, reason, expiresAt YYYY-MM-DD): ${JSON.stringify(entry)}`)
      continue
    }
    if (entry.expiresAt < today) {
      errors.push(`Expired size-allowlist entry for "${entry.path}" (expired ${entry.expiresAt} < ${today})`)
      continue
    }
    if (!fs.existsSync(path.join(rootDir, entry.path))) {
      errors.push(`Stale size-allowlist entry for missing file "${entry.path}"`)
      continue
    }
    allowMap.set(entry.path, entry)
  }
  return allowMap
}

export function checkSizeAndComplexity({
  rootDir = process.cwd(),
  today = new Date().toISOString().slice(0, 10),
} = {}) {
  const warnings = []
  const errors = []
  const allowMap = loadAllowlist(rootDir, today, errors)

  const prodFiles = walkWorkspaceFiles(rootDir, 'src').filter(
    (f) => /\.(ts|vue|js|mjs)$/.test(f) && !/\.(test|spec)\./.test(f),
  )

  for (const relPath of prodFiles) {
    const raw = fs.readFileSync(path.join(rootDir, relPath), 'utf8')
    const metrics = analyzeFileMetrics(relPath, raw)
    const allow = allowMap.get(relPath)
    const maxLoc = allow?.maxLoc ?? DEFAULT_FAIL_LOC
    const maxCog = allow?.maxCognitive ?? DEFAULT_FAIL_COGNITIVE

    if (metrics.loc > maxLoc) {
      errors.push(`${relPath}: ${metrics.loc} LOC exceeds fail threshold (${maxLoc})`)
    } else if (metrics.loc > DEFAULT_WARN_LOC && !allow) {
      warnings.push(`${relPath}: ${metrics.loc} LOC exceeds warn threshold (${DEFAULT_WARN_LOC})`)
    }

    for (const fn of metrics.functions) {
      if (fn.complexity > maxCog) {
        errors.push(`${relPath}:${fn.line} function "${fn.name}" cognitive complexity ${fn.complexity} > ${maxCog}`)
      }
    }
  }

  return {
    ok: errors.length === 0,
    checkedFiles: prodFiles.length,
    warnings,
    errors,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const today = getCliFlag(process.argv, '--today') ?? new Date().toISOString().slice(0, 10)
  const json = process.argv.includes('--json')
  const result = checkSizeAndComplexity({ rootDir, today })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else {
    if (result.ok) {
      console.log(
        `[PASS] check-size-complexity: ${result.checkedFiles} files (${result.warnings.length} warning(s))`,
      )
    } else {
      console.error(`[FAIL] check-size-complexity: ${result.errors.length} error(s)`)
      for (const e of result.errors) console.error(`  - ${e}`)
    }
    for (const w of result.warnings) console.warn(`  [WARN] ${w}`)
  }

  if (!result.ok) process.exitCode = 1
}
