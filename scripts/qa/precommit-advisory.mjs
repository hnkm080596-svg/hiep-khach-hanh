// Advisory local pre-commit check (fast lint on staged files + lightweight QA checks).
// Always exits 0 so local commits are never blocked; CI PR gate holds blocking authority.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

function readStagedFiles(cwd) {
  try {
    const out = execFileSync(
      'git',
      ['diff', '--cached', '--name-only', '--diff-filter=ACM'],
      { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    )
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function chunkByArgBudget(files, maxChars = 12000) {
  const chunks = []
  let current = []
  let charCount = 0
  for (const file of files) {
    const nextLen = file.length + 3
    if (current.length > 0 && charCount + nextLen > maxChars) {
      chunks.push(current)
      current = []
      charCount = 0
    }
    current.push(file)
    charCount += nextLen
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

function main() {
  const cwd = process.cwd()
  const staged = readStagedFiles(cwd)
  const lintTargets = staged.filter(
    (f) => /\.(?:ts|vue|js|mjs|cjs)$/.test(f) && existsSync(path.resolve(cwd, f)),
  )

  if (lintTargets.length > 0) {
    const eslintBin = path.resolve(cwd, 'node_modules/eslint/bin/eslint.js')
    const batches = chunkByArgBudget(lintTargets)
    let eslintFailed = false
    for (const batch of batches) {
      try {
        execFileSync(process.execPath, [eslintBin, '--max-warnings', '0', ...batch], {
          cwd,
          stdio: 'inherit',
          windowsHide: true,
        })
      } catch {
        eslintFailed = true
      }
    }
    if (eslintFailed) {
      console.warn('[ADVISORY] ESLint reported issues on staged files (non-blocking).')
    }
  } else {
    console.log('[ADVISORY] pre-commit: no staged JS/TS/Vue files to lint.')
  }

  try {
    execFileSync(process.execPath, [path.resolve(cwd, 'scripts/qa/run-all.mjs')], {
      cwd,
      stdio: 'inherit',
      windowsHide: true,
    })
  } catch {
    console.warn('[ADVISORY] QA checks reported issues (non-blocking locally; CI will block).')
  }
}

main()
