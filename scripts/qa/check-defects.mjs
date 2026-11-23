// Validates docs/qa/defects.jsonl entries and flags repeat defect classes (>= 2).

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { getCliFlag } from './lib/file-walk.mjs'

const VALID_GUARDS = new Set(['type', 'fitness', 'invariant', 'property', 'regression'])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function checkDefects({ rootDir = process.cwd() } = {}) {
  const defectsPath = path.join(rootDir, 'docs/qa/defects.jsonl')
  if (!fs.existsSync(defectsPath)) {
    return { ok: false, errors: ['Missing docs/qa/defects.jsonl'], totalEntries: 0, promoteCandidates: [] }
  }

  const raw = fs.readFileSync(defectsPath, 'utf8')
  const lines = raw.split(/\r?\n/)
  const errors = []
  const classCounts = new Map()
  let totalEntries = 0

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    totalEntries++
    const lineNo = i + 1

    let obj
    try {
      obj = JSON.parse(trimmed)
    } catch (err) {
      errors.push(`docs/qa/defects.jsonl:${lineNo} invalid JSON: ${err instanceof Error ? err.message : String(err)}`)
      continue
    }

    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      errors.push(`docs/qa/defects.jsonl:${lineNo} entry must be a JSON object`)
      continue
    }

    if (!DATE_RE.test(String(obj.date ?? ''))) {
      errors.push(`docs/qa/defects.jsonl:${lineNo} invalid or missing "date" (YYYY-MM-DD)`)
    }
    for (const field of ['symptom', 'defectClass', 'rootOwner']) {
      if (typeof obj[field] !== 'string' || !obj[field].trim()) {
        errors.push(`docs/qa/defects.jsonl:${lineNo} missing non-empty "${field}"`)
      }
    }
    if (!VALID_GUARDS.has(obj.guardAdded)) {
      errors.push(
        `docs/qa/defects.jsonl:${lineNo} "guardAdded" must be one of ${[...VALID_GUARDS].join('|')}`,
      )
    }
    if (typeof obj.testPath !== 'string' || !obj.testPath.trim()) {
      errors.push(`docs/qa/defects.jsonl:${lineNo} missing non-empty "testPath"`)
    } else {
      const resolvedTest = path.resolve(rootDir, obj.testPath)
      if (!fs.existsSync(resolvedTest) || !fs.statSync(resolvedTest).isFile()) {
        errors.push(`docs/qa/defects.jsonl:${lineNo} "testPath" does not exist: ${obj.testPath}`)
      }
    }

    if (typeof obj.defectClass === 'string' && obj.defectClass.trim()) {
      const key = obj.defectClass.trim()
      classCounts.set(key, (classCounts.get(key) ?? 0) + 1)
    }
  }

  const promoteCandidates = [...classCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([defectClass, count]) => ({ defectClass, count }))
    .sort((a, b) => b.count - a.count || a.defectClass.localeCompare(b.defectClass))

  return {
    ok: errors.length === 0,
    totalEntries,
    promoteCandidates,
    errors,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const json = process.argv.includes('--json')
  const result = checkDefects({ rootDir })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (result.ok) {
    console.log(`[PASS] check-defects: ${result.totalEntries} entry(s) valid`)
    for (const c of result.promoteCandidates) {
      console.log(`  [PROMOTE TO FITNESS RULE] defectClass="${c.defectClass}" (${c.count} occurrences)`)
    }
  } else {
    console.error(`[FAIL] check-defects: ${result.errors.length} error(s)`)
    for (const e of result.errors) console.error(`  - ${e}`)
  }

  if (!result.ok) process.exitCode = 1
}
