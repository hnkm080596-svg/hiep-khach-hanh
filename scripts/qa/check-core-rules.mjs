// Checks core isolation, content-ID branching, any-escapes, silent catches, and secret hygiene.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  blankCommentsAndStrings,
  extractImports,
  extractVueScripts,
  getCliFlag,
  stripCommentsKeepLines,
  walkWorkspaceFiles,
} from './lib/file-walk.mjs'

const FORBIDDEN_BARE_IMPORT_RE = [
  { label: 'phaser', re: /^phaser(?:\/.*)?$/ },
  { label: 'three', re: /^three(?:\/.*)?$/ },
  { label: 'vue/pinia/i18n', re: /^(?:vue|pinia|vue-i18n)(?:\/.*)?$/ },
  { label: 'supabase', re: /^@supabase\// },
]

const FORBIDDEN_RESOLVED_PREFIX_RE = [
  {
    label: 'presentation/store/service/tools',
    re: /^(?:src\/(?:components|stores|game|presentation|services)(?:\/|$)|src\/App\.vue$|(?:\.\.\/)*tools\/)/,
  },
]

function resolveImportTarget(fromRelPath, specifier) {
  if (specifier.startsWith('@/')) {
    return `src/${specifier.slice(2)}`
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const dir = path.posix.dirname(fromRelPath)
    return path.posix.normalize(path.posix.join(dir, specifier))
  }
  return specifier
}

const CONTENT_BRANCH_RE =
  /\b(?:sectId|martialSectId|skillId|itemId|factionId)\s*(?:={2,3}(?!=)|!={1,2}(?!=))(?!\s*(?:null|undefined)\b)|\bswitch\s*\([^)]*\b(?:sectId|martialSectId|skillId|itemId|factionId)\b/g

const EXPLICIT_ANY_RE = /(?::\s*any\b|\bas\s+any\b|<\s*any\s*>)/g
const SILENT_CATCH_RE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g

const SECRET_PATTERNS = [
  { label: 'private-key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { label: 'supabase-service-role', re: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"][^'"]{12,}['"]/ },
  { label: 'supabase-secret-token', re: /\bsb_secret_[A-Za-z0-9_-]{12,}\b/ },
  { label: 'hardcoded-jwt', re: /\beyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/ },
]

function lineAtIndex(text, index) {
  return text.slice(0, index).split(/\r?\n/).length
}

function getCodeBlocks(relPath, raw) {
  if (relPath.endsWith('.vue')) {
    return extractVueScripts(raw)
  }
  return [{ code: raw, startLine: 1 }]
}

export function checkCoreRules({ rootDir = process.cwd() } = {}) {
  const violations = []
  const coreFiles = walkWorkspaceFiles(rootDir, 'src/core').filter(
    (f) => /\.(ts|vue|js|mjs)$/.test(f) && !/\.(test|spec)\./.test(f),
  )

  for (const relPath of coreFiles) {
    const raw = fs.readFileSync(path.join(rootDir, relPath), 'utf8')
    for (const block of getCodeBlocks(relPath, raw)) {
      const offset = block.startLine - 1
      for (const imp of extractImports(block.code, block.startLine)) {
        const resolved = resolveImportTarget(relPath, imp.specifier)
        for (const rule of FORBIDDEN_BARE_IMPORT_RE) {
          if (rule.re.test(imp.specifier)) {
            violations.push({
              rule: 'forbidden-core-import',
              file: relPath,
              line: imp.line,
              detail: `Forbidden ${rule.label} import "${imp.specifier}"`,
            })
          }
        }
        for (const rule of FORBIDDEN_RESOLVED_PREFIX_RE) {
          if (rule.re.test(resolved)) {
            violations.push({
              rule: 'forbidden-core-import',
              file: relPath,
              line: imp.line,
              detail: `Forbidden ${rule.label} import "${imp.specifier}" (${resolved})`,
            })
          }
        }
      }

      const clean = stripCommentsKeepLines(block.code)
      const noStrings = blankCommentsAndStrings(block.code)

      if (!relPath.startsWith('src/core/sect/modules/')) {
        CONTENT_BRANCH_RE.lastIndex = 0
        let m
        while ((m = CONTENT_BRANCH_RE.exec(clean)) !== null) {
          violations.push({
            rule: 'content-id-branching',
            file: relPath,
            line: offset + lineAtIndex(clean, m.index),
            detail: `Forbidden content-ID branching "${m[0].trim()}" outside sect modules`,
          })
        }
      }

      EXPLICIT_ANY_RE.lastIndex = 0
      let am
      while ((am = EXPLICIT_ANY_RE.exec(noStrings)) !== null) {
        violations.push({
          rule: 'no-explicit-any',
          file: relPath,
          line: offset + lineAtIndex(noStrings, am.index),
          detail: `Forbidden explicit any "${am[0].trim()}" in src/core`,
        })
      }

      SILENT_CATCH_RE.lastIndex = 0
      let cm
      while ((cm = SILENT_CATCH_RE.exec(block.code)) !== null) {
        violations.push({
          rule: 'silent-empty-catch',
          file: relPath,
          line: offset + lineAtIndex(block.code, cm.index),
          detail: 'Silent empty catch block in src/core',
        })
      }
    }
  }

  const srcFiles = walkWorkspaceFiles(rootDir, 'src').filter((f) =>
    /\.(ts|vue|js|mjs|json)$/.test(f),
  )
  for (const relPath of srcFiles) {
    const raw = fs.readFileSync(path.join(rootDir, relPath), 'utf8')
    for (const pat of SECRET_PATTERNS) {
      const m = pat.re.exec(raw)
      if (m) {
        violations.push({
          rule: 'secret-hygiene',
          file: relPath,
          line: lineAtIndex(raw, m.index),
          detail: `Potential secret detected (${pat.label})`,
        })
      }
    }
  }

  return {
    ok: violations.length === 0,
    checkedCoreFiles: coreFiles.length,
    checkedSecretFiles: srcFiles.length,
    violations,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const rootDir = path.resolve(getCliFlag(process.argv, '--root') ?? process.cwd())
  const json = process.argv.includes('--json')
  const result = checkCoreRules({ rootDir })

  if (json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (result.ok) {
    console.log(
      `[PASS] check-core-rules: ${result.checkedCoreFiles} core files, ${result.checkedSecretFiles} src files clean`,
    )
  } else {
    console.error(`[FAIL] check-core-rules: ${result.violations.length} violation(s)`)
    for (const v of result.violations) {
      console.error(`  - ${v.file}:${v.line} [${v.rule}] ${v.detail}`)
    }
  }

  if (!result.ok) process.exitCode = 1
}
