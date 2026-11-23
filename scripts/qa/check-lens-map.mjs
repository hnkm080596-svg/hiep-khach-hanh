// Validates qa/lens-map.json coverage against docs/qa/lenses.md and all workspace files.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getCliFlag, globToRegExp, toPosix, walkWorkspaceFiles } from './lib/file-walk.mjs'

const VALID_RISKS = new Set(['high', 'medium', 'low', 'none'])
const RISK_ORDER = { none: 0, low: 1, medium: 2, high: 3 }
const BANNED_CATCH_ALL = new Set([
  '**',
  '*',
  './**',
  './*',
  'src/**',
  'src/*',
  'src/core/**',
  'src/core/*',
  'tools/**',
  'tools/*',
])

export function parseDefinedLenses(lensesMarkdown) {
  const ids = new Set()
  const re = /^## \[([a-z0-9-]+)\]/gm
  let m
  while ((m = re.exec(lensesMarkdown)) !== null) {
    ids.add(m[1])
  }
  return ids
}

export function checkLensMap({ rootDir = process.cwd(), files = [] } = {}) {
  const errors = []
  const lensesPath = path.join(rootDir, 'docs/qa/lenses.md')
  const mapPath = path.join(rootDir, 'qa/lens-map.json')

  if (!fs.existsSync(lensesPath)) {
    return { ok: false, errors: ['Missing docs/qa/lenses.md'], matchedFiles: [], triggeredLenses: [], maxRisk: 'none' }
  }
  if (!fs.existsSync(mapPath)) {
    return { ok: false, errors: ['Missing qa/lens-map.json'], matchedFiles: [], triggeredLenses: [], maxRisk: 'none' }
  }

  const definedLenses = parseDefinedLenses(fs.readFileSync(lensesPath, 'utf8'))
  if (definedLenses.size === 0) {
    errors.push('docs/qa/lenses.md defines zero "## [lens-id]" headings')
  }

  let parsed
  try {
    parsed = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
  } catch (err) {
    return {
      ok: false,
      errors: [`Invalid JSON in qa/lens-map.json: ${err instanceof Error ? err.message : String(err)}`],
      matchedFiles: [],
      triggeredLenses: [],
      maxRisk: 'none',
    }
  }

  if (!parsed || !Array.isArray(parsed.rules) || parsed.rules.length === 0) {
    errors.push('qa/lens-map.json must define a non-empty "rules" array')
    return { ok: false, errors, matchedFiles: [], triggeredLenses: [], maxRisk: 'none' }
  }

  const compiled = []
  for (let i = 0; i < parsed.rules.length; i++) {
    const rule = parsed.rules[i]
    if (!rule || typeof rule.pattern !== 'string' || !rule.pattern.trim()) {
      errors.push(`Rule #${i} missing valid "pattern"`)
      continue
    }
    const normPattern = toPosix(rule.pattern).replace(/^\.\//, '')
    if (BANNED_CATCH_ALL.has(normPattern)) {
      errors.push(`Rule #${i} uses banned catch-all pattern "${rule.pattern}"`)
    }
    if (typeof rule.layer !== 'string' || !rule.layer.trim()) {
      errors.push(`Rule "${rule.pattern}" missing "layer"`)
    }
    if (!VALID_RISKS.has(rule.risk)) {
      errors.push(`Rule "${rule.pattern}" has invalid risk "${rule.risk}"`)
    }
    if (!Array.isArray(rule.lenses)) {
      errors.push(`Rule "${rule.pattern}" missing "lenses" array`)
    } else {
      for (const id of rule.lenses) {
        if (!definedLenses.has(id)) {
          errors.push(`Rule "${rule.pattern}" references unknown lens "${id}"`)
        }
      }
    }
    compiled.push({ ...rule, regex: globToRegExp(normPattern) })
  }

  const workspaceFiles = walkWorkspaceFiles(rootDir)
  const unmapped = []
  const fileRuleMap = new Map()

  for (const rel of workspaceFiles) {
    const match = compiled.find((r) => r.regex.test(rel))
    if (!match) {
      unmapped.push(rel)
    } else {
      fileRuleMap.set(rel, match)
    }
  }

  if (unmapped.length > 0) {
    errors.push(`Unmapped workspace paths (${unmapped.length}): ${unmapped.slice(0, 10).join(', ')}`)
  }

  const queryFiles = files.map((f) => {
    const abs = path.isAbsolute(f) ? f : path.resolve(rootDir, f)
    const rel = toPosix(path.relative(rootDir, abs))
    return rel.startsWith('..') ? toPosix(f) : rel
  })

  const matchedFiles = []
  const lensSet = new Set()
  let maxRisk = 'none'

  for (const qf of queryFiles) {
    const rule = fileRuleMap.get(qf) ?? compiled.find((r) => r.regex.test(qf))
    if (!rule) {
      errors.push(`Queried file is not mapped in qa/lens-map.json: ${qf}`)
      continue
    }
    matchedFiles.push({ file: qf, layer: rule.layer, risk: rule.risk, lenses: rule.lenses })
    for (const id of rule.lenses ?? []) lensSet.add(id)
    if ((RISK_ORDER[rule.risk] ?? 0) > (RISK_ORDER[maxRisk] ?? 0)) {
      maxRisk = rule.risk
    }
  }

  return {
    ok: errors.length === 0,
    totalFilesMapped: workspaceFiles.length - unmapped.length,
    totalFiles: workspaceFiles.length,
    unmapped,
    errors,
    matchedFiles,
    triggeredLenses: [...lensSet],
    maxRisk,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const rawFiles = getCliFlag(process.argv, '--files')
  const files = rawFiles ? rawFiles.split(',').map((s) => s.trim()).filter(Boolean) : []
  const json = process.argv.includes('--json')
  const result = checkLensMap({ rootDir, files })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (!result.ok) {
    console.error(`[FAIL] check-lens-map: ${result.errors.join(' | ')}`)
  } else if (files.length > 0) {
    console.log(
      `[PASS] check-lens-map (${result.totalFilesMapped}/${result.totalFiles} files mapped) | maxRisk=${result.maxRisk} | lenses=${result.triggeredLenses.join(', ') || 'none'}`,
    )
    for (const item of result.matchedFiles) {
      console.log(`  - ${item.file} [${item.layer}/${item.risk}] -> ${item.lenses.join(', ') || 'none'}`)
    }
  } else {
    console.log(`[PASS] check-lens-map: ${result.totalFilesMapped}/${result.totalFiles} workspace files mapped`)
  }

  if (!result.ok) process.exitCode = 1
}
