import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PROJECT_ROOT } from './helpers/scanFiles'

describe('architecture: QA system scripts and canary proofs', () => {
  it('passes all isolated QA checks (lens-map, core rules, size/complexity, defects, docs budgets)', () => {
    const script = path.join(PROJECT_ROOT, 'scripts/qa/run-all.mjs')
    expect(() =>
      execFileSync(process.execPath, [script, '--root', PROJECT_ROOT], {
        cwd: PROJECT_ROOT,
        encoding: 'utf8',
        windowsHide: true,
      }),
    ).not.toThrow()
  }, 45_000)

  it('passes all 8 QA canary self-test proofs', () => {
    const script = path.join(PROJECT_ROOT, 'scripts/qa/self-test.mjs')
    const out = execFileSync(process.execPath, [script], {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    })
    expect(out).toContain('All 8/8 QA canary proofs passed.')
  }, 45_000)
})
