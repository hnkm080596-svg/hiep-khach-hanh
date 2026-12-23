// Quarantine intake scanner for cherry-picked modules from E:\tutienidle.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  blankCommentsAndStrings,
  extractImports,
  extractVueScripts,
  getCliFlag,
  toPosix,
  walkWorkspaceFiles,
} from './lib/file-walk.mjs'
import {
  analyzeFileMetrics,
  DEFAULT_FAIL_COGNITIVE,
  DEFAULT_FAIL_LOC,
  DEFAULT_WARN_LOC,
} from './check-size-complexity.mjs'

const LEGACY_TOKENS = [
  'TurnBattle',
  'CombatScene',
  'VanDaoEngine',
  'LifeCycleManager',
  'FateRiskCalculator',
  'DongFu',
  'MainScene',
  'Companion',
  'FormationMaster',
  'Talisman',
  'GemCombatRuntime',
  'GemCombatTypes',
  'HanhDao',
  'StageSystem',
  'SpiritSeeker',
  'BetaScopeLock',
  'equipmentRolls',
  'ngu_uan',
  'kiem_tong',
  'tran_nhac',
  'hpRegenPerTurn',
  'sword_flight',
  'qi_refining',
  'foundation_establishment',
  'golden_core',
  'nascent_soul',
  'soul_transformation',
  'VoDanh',
  'VongThien',
  'meditate',
  'shatteredThroughTurn',
  'GameManagerAutoFarmOps',
]

const LEGACY_TOKEN_RE = new RegExp(`\\b(?:${LEGACY_TOKENS.join('|')})\\b`, 'g')
const ANY_RE = /(?::\s*any\b|\bas\s+any\b|<\s*any\s*>)/g
const EMPTY_STUB_RE = /(?:=>\s*\{\s*\}|throw\s+new\s+Error\s*\([^)]*not implemented)/gi
const CORE_FORBIDDEN_IMPORT_RE =
  /^(?:phaser|three|vue|pinia|vue-i18n)(?:\/.*)?$|^@supabase\/|tutienidle|(?:^|\/)tools(?:\/|$)/
const GENERAL_FORBIDDEN_IMPORT_RE = /tutienidle|(?:^|\/)tools(?:\/|$)/

function lineAt(text, idx) {
  return text.slice(0, idx).split(/\r?\n/).length
}

function collectTargetFiles(rootDir, targetPath) {
  const abs = path.isAbsolute(targetPath) ? targetPath : path.resolve(rootDir, targetPath)
  if (!fs.existsSync(abs)) {
    return { missing: true, files: [] }
  }
  const stat = fs.statSync(abs)
  if (stat.isFile()) {
    const rel = toPosix(path.relative(rootDir, abs))
    return { missing: false, files: [rel] }
  }
  const relDir = toPosix(path.relative(rootDir, abs))
  const files = walkWorkspaceFiles(rootDir, relDir).filter((f) =>
    /\.(ts|vue|js|mjs|json)$/.test(f),
  )
  return { missing: false, files }
}

export function checkIntakeTarget({ rootDir = process.cwd(), targetPath } = {}) {
  if (!targetPath) {
    return { ok: false, errors: ['Target path is required'], warnings: [], checkedFiles: 0 }
  }
  const collected = collectTargetFiles(rootDir, targetPath)
  if (collected.missing) {
    return {
      ok: false,
      errors: [`Target path does not exist: ${targetPath}`],
      warnings: [],
      checkedFiles: 0,
    }
  }
  if (collected.files.length === 0) {
    return {
      ok: false,
      errors: [`No checkable source files found under target: ${targetPath}`],
      warnings: [],
      checkedFiles: 0,
    }
  }

  const errors = []
  const warnings = []

  for (const relPath of collected.files) {
    const raw = fs.readFileSync(path.join(rootDir, relPath), 'utf8')
    const inCore = relPath.startsWith('src/core/')

    LEGACY_TOKEN_RE.lastIndex = 0
    let lm
    while ((lm = LEGACY_TOKEN_RE.exec(raw)) !== null) {
      errors.push(`${relPath}:${lineAt(raw, lm.index)} legacy symbol "${lm[0]}"`)
    }

    if (relPath.endsWith('.json')) continue

    const blocks = relPath.endsWith('.vue')
      ? extractVueScripts(raw)
      : [{ code: raw, startLine: 1 }]

    for (const block of blocks) {
      const offset = block.startLine - 1
      const importRule = inCore ? CORE_FORBIDDEN_IMPORT_RE : GENERAL_FORBIDDEN_IMPORT_RE
      for (const imp of extractImports(block.code, block.startLine)) {
        if (importRule.test(imp.specifier)) {
          errors.push(`${relPath}:${imp.line} forbidden import "${imp.specifier}"`)
        }
      }

      const noStrings = blankCommentsAndStrings(block.code)
      ANY_RE.lastIndex = 0
      let am
      while ((am = ANY_RE.exec(noStrings)) !== null) {
        errors.push(`${relPath}:${offset + lineAt(noStrings, am.index)} explicit any "${am[0].trim()}"`)
      }

      EMPTY_STUB_RE.lastIndex = 0
      let sm
      while ((sm = EMPTY_STUB_RE.exec(block.code)) !== null) {
        errors.push(`${relPath}:${offset + lineAt(block.code, sm.index)} empty adapter/stub "${sm[0].trim()}"`)
      }
    }

    if (!/\.(test|spec)\./.test(relPath)) {
      const metrics = analyzeFileMetrics(relPath, raw)
      if (metrics.loc > DEFAULT_FAIL_LOC) {
        errors.push(`${relPath}: ${metrics.loc} LOC > ${DEFAULT_FAIL_LOC}`)
      } else if (metrics.loc > DEFAULT_WARN_LOC) {
        warnings.push(`${relPath}: ${metrics.loc} LOC > ${DEFAULT_WARN_LOC}`)
      }
      for (const fn of metrics.functions) {
        if (fn.complexity > DEFAULT_FAIL_COGNITIVE) {
          errors.push(`${relPath}:${fn.line} "${fn.name}" cognitive ${fn.complexity} > ${DEFAULT_FAIL_COGNITIVE}`)
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    checkedFiles: collected.files.length,
    errors,
    warnings,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2)
  const rootDir = path.resolve(getCliFlag(args, '--root') ?? process.cwd())
  const json = args.includes('--json')
  const positional = args.find((a, idx) => !a.startsWith('--') && args[idx - 1] !== '--root')
  const result = checkIntakeTarget({ rootDir, targetPath: positional })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else {
    if (result.ok) {
      console.log(
        `[PASS] intake-check: ${result.checkedFiles} file(s) clean (${result.warnings.length} warning(s))`,
      )
    } else {
      console.error(`[FAIL] intake-check: ${result.errors.length} violation(s)`)
      for (const e of result.errors) console.error(`  - ${e}`)
    }
    for (const w of result.warnings) console.warn(`  [WARN] ${w}`)
  }

  if (!result.ok) process.exitCode = 1
}
