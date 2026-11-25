// Runs all Phase 0A isolated QA checks against the repository and prints a truthful summary.

import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'
import { getCliFlag } from './lib/file-walk.mjs'
import { checkLensMap } from './check-lens-map.mjs'
import { checkCoreRules } from './check-core-rules.mjs'
import { checkSizeAndComplexity } from './check-size-complexity.mjs'
import { checkDefects } from './check-defects.mjs'
import { checkDocsBudget } from './check-docs-budget.mjs'

export function runAllQaChecks({ rootDir = process.cwd() } = {}) {
  const started = performance.now()
  const lensMap = checkLensMap({ rootDir })
  const coreRules = checkCoreRules({ rootDir })
  const sizeComplexity = checkSizeAndComplexity({ rootDir })
  const defects = checkDefects({ rootDir })
  const docsBudget = checkDocsBudget({ rootDir })
  const elapsedMs = Math.round(performance.now() - started)

  const checks = [
    {
      name: 'lens-map',
      ok: lensMap.ok,
      summary: `${lensMap.totalFilesMapped}/${lensMap.totalFiles} files mapped`,
      errors: lensMap.errors,
      warnings: [],
    },
    {
      name: 'core-rules',
      ok: coreRules.ok,
      summary: `${coreRules.checkedCoreFiles} core, ${coreRules.checkedSecretFiles} src files clean`,
      errors: coreRules.violations.map((v) => `${v.file}:${v.line} [${v.rule}] ${v.detail}`),
      warnings: [],
    },
    {
      name: 'size-complexity',
      ok: sizeComplexity.ok,
      summary: `${sizeComplexity.checkedFiles} prod files, ${sizeComplexity.warnings.length} warning(s)`,
      errors: sizeComplexity.errors,
      warnings: sizeComplexity.warnings,
    },
    {
      name: 'defects-ledger',
      ok: defects.ok,
      summary: `${defects.totalEntries} entry(s), ${defects.promoteCandidates.length} promote candidate(s)`,
      errors: defects.errors,
      warnings: defects.promoteCandidates.map(
        (c) => `PROMOTE TO FITNESS RULE: ${c.defectClass} (${c.count}x)`,
      ),
    },
    {
      name: 'docs-budget',
      ok: docsBudget.ok,
      summary: `active-rules=${docsBudget.qaDocsBytes}/${docsBudget.qaDocsBudget}B, intake=${docsBudget.intakeRecords.length} (<=${docsBudget.intakeRecordBudget}B/file), defects=${docsBudget.defectEntryCount} (max ${docsBudget.maxDefectEntryBytes}/${docsBudget.defectEntryBudget}B/entry), AGENTS.md=${docsBudget.agentsTotalBytes}/8192B`,
      errors: docsBudget.errors,
      warnings: [],
    },
  ]

  const ok = checks.every((c) => c.ok)
  return { ok, elapsedMs, checks, docsBudget }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const json = process.argv.includes('--json')
  const result = runAllQaChecks({ rootDir })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else {
    console.log(`=== QA Phase 0A Checks (${result.elapsedMs}ms) ===`)
    for (const c of result.checks) {
      const tag = c.ok ? 'PASS' : 'FAIL'
      console.log(`[${tag}] ${c.name}: ${c.summary}`)
      for (const w of c.warnings) console.log(`  [WARN] ${w}`)
      for (const e of c.errors) console.error(`  [ERR]  ${e}`)
    }
  }

  if (!result.ok) process.exitCode = 1
}
