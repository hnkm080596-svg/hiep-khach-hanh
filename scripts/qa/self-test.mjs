// Canary self-test suite proving each QA gate genuinely catches intentional defects.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkLensMap } from './check-lens-map.mjs'
import { checkCoreRules } from './check-core-rules.mjs'
import { checkSizeAndComplexity } from './check-size-complexity.mjs'
import { checkIntakeTarget } from './intake-check.mjs'
import { checkDefects } from './check-defects.mjs'
import { checkDocsBudget } from './check-docs-budget.mjs'
import { analyze, parseGitLog } from './hotspots.mjs'

function writeFixtureFile(rootDir, relPath, content) {
  const full = path.join(rootDir, relPath)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content, 'utf8')
}

function makeBaselineRepo(rootDir) {
  writeFixtureFile(
    rootDir,
    'docs/qa/lenses.md',
    [
      '## [runtime-wiring] Runtime Wiring',
      '## [ownership] Ownership',
      '## [extensibility-intake] Extensibility',
    ].join('\n'),
  )
  writeFixtureFile(
    rootDir,
    'qa/lens-map.json',
    JSON.stringify(
      {
        version: 1,
        rules: [
          { pattern: 'src/core/world/**', layer: 'systems', risk: 'high', lenses: ['runtime-wiring', 'ownership'] },
          { pattern: 'src/core/sect/modules/**', layer: 'domain', risk: 'high', lenses: ['extensibility-intake'] },
          { pattern: 'qa/**', layer: 'qa', risk: 'medium', lenses: ['runtime-wiring'] },
          { pattern: 'docs/**', layer: 'docs', risk: 'none', lenses: [] },
          { pattern: 'tests/**', layer: 'tests', risk: 'low', lenses: ['runtime-wiring'] },
        ],
      },
      null,
      2,
    ),
  )
  writeFixtureFile(rootDir, 'qa/size-allowlist.json', '{"version":1,"entries":[]}')
  writeFixtureFile(rootDir, 'docs/qa/defects.jsonl', '')
  writeFixtureFile(rootDir, 'docs/qa/qa-section-for-agents.md', '## QA\n- concise\n')
  writeFixtureFile(rootDir, 'src/core/world/ok.ts', 'export const ok = 1\n')
  writeFixtureFile(rootDir, 'tests/unit/sample.test.ts', 'export const t = 1\n')
}

function runCanaries() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-qa-canary-'))
  const results = []

  function record(name, fn) {
    const dir = path.join(tmpRoot, name)
    fs.mkdirSync(dir, { recursive: true })
    makeBaselineRepo(dir)
    fn(dir)
    results.push(name)
  }

  try {
    record('1-core-no-phaser', (dir) => {
      writeFixtureFile(dir, 'src/core/world/badPhaser.ts', "import Phaser from 'phaser'\nexport const p = Phaser\n")
      writeFixtureFile(dir, 'src/core/world/badThree.ts', "import * as THREE from 'three'\nexport const t = THREE\n")
      writeFixtureFile(dir, 'src/core/world/badStore.ts', "import { useHud } from '@/stores/hud'\nexport const h = useHud\n")
      const res = checkCoreRules({ rootDir: dir })
      assert.equal(res.ok, false)
      assert.ok(res.violations.some((v) => v.rule === 'forbidden-core-import' && v.file.endsWith('badPhaser.ts')))
      assert.ok(res.violations.some((v) => v.rule === 'forbidden-core-import' && v.file.endsWith('badThree.ts')))
      assert.ok(res.violations.some((v) => v.rule === 'forbidden-core-import' && v.file.endsWith('badStore.ts')))
    })

    record('2-core-no-content-branching', (dir) => {
      writeFixtureFile(
        dir,
        'src/core/world/commentOnly.ts',
        "// Never do sectId === 'thieu-lam' in core\nexport const clean = 1\n",
      )
      writeFixtureFile(
        dir,
        'src/core/world/nullGuard.ts',
        'export function guard(sectId: string | null) { if (sectId === null) return undefined; return sectId }\n',
      )
      writeFixtureFile(
        dir,
        'src/core/sect/modules/thieu_lam/kit.ts',
        "export function check(sectId: string) { if (sectId === 'thieu-lam') return 1; return 0 }\n",
      )
      assert.equal(checkCoreRules({ rootDir: dir }).ok, true)

      writeFixtureFile(
        dir,
        'src/core/world/badBranch.ts',
        "export function dmg(sectId: string) { if (sectId === 'thieu-lam') return 99; return 1 }\n",
      )
      const res = checkCoreRules({ rootDir: dir })
      assert.equal(res.ok, false)
      assert.ok(res.violations.some((v) => v.rule === 'content-id-branching' && v.file.endsWith('badBranch.ts')))
    })

    record('3-size-complexity-and-allowlist', (dir) => {
      writeFixtureFile(
        dir,
        'src/core/world/optionalTypes.ts',
        'export interface Opts { a?: number; b?: string }\nexport function getVal(o?: Opts) { return o?.a ?? 0 }\n',
      )
      assert.equal(checkSizeAndComplexity({ rootDir: dir, today: '2026-11-21' }).ok, true)

      const bigLines = Array.from({ length: 750 }, (_, i) => `export const c${i} = ${i}`).join('\n')
      writeFixtureFile(dir, 'src/core/world/tooBig.ts', bigLines)
      const deepNested = [
        'export function deeplyNested(a: number, b: number, c: number): number {',
        '  if (a > 0) {',
        '    for (let i = 0; i < b; i++) {',
        '      if (i % 2 === 0) {',
        '        while (c > 0) {',
        '          if (a > b && c > 1 || b === 3) {',
        '            if (a > 10) {',
        '              if (b > 5) { return 1 }',
        '            } else if (a > 2) {',
        '              return b > 1 ? 2 : 3',
        '            }',
        '          }',
        '          c--',
        '        }',
        '      }',
        '    }',
        '  }',
        '  return 0',
        '}',
      ].join('\n')
      writeFixtureFile(dir, 'src/core/world/tooComplex.ts', deepNested)
      writeFixtureFile(
        dir,
        'qa/size-allowlist.json',
        JSON.stringify({
          version: 1,
          entries: [
            { path: 'src/core/world/ok.ts', reason: 'legacy temp', expiresAt: '2026-01-01' },
          ],
        }),
      )
      const res = checkSizeAndComplexity({ rootDir: dir, today: '2026-11-21' })
      assert.equal(res.ok, false)
      assert.ok(res.errors.some((e) => e.includes('tooBig.ts') && e.includes('750 LOC')))
      assert.ok(res.errors.some((e) => e.includes('tooComplex.ts') && e.includes('cognitive complexity')))
      assert.ok(res.errors.some((e) => e.includes('Expired size-allowlist entry')))
    })

    record('4-lens-map-fail-closed', (dir) => {
      assert.equal(checkLensMap({ rootDir: dir }).ok, true)

      writeFixtureFile(dir, 'src/core/unmapped-feature/foo.ts', 'export const x = 1\n')
      const unmappedRes = checkLensMap({ rootDir: dir })
      assert.equal(unmappedRes.ok, false)
      assert.ok(unmappedRes.unmapped.includes('src/core/unmapped-feature/foo.ts'))

      writeFixtureFile(
        dir,
        'qa/lens-map.json',
        JSON.stringify({
          version: 1,
          rules: [{ pattern: 'src/**', layer: 'core', risk: 'high', lenses: ['bogus-lens'] }],
        }),
      )
      const badRuleRes = checkLensMap({ rootDir: dir })
      assert.equal(badRuleRes.ok, false)
      assert.ok(badRuleRes.errors.some((e) => e.includes('banned catch-all')))
      assert.ok(badRuleRes.errors.some((e) => e.includes('unknown lens "bogus-lens"')))
    })

    record('5-intake-legacy-quarantine', (dir) => {
      writeFixtureFile(
        dir,
        'src/core/combat/intake.ts',
        [
          "import Phaser from 'phaser'",
          'export function legacyRun(x: any) {',
          '  const a = TurnBattle + VanDaoEngine',
          '  return (x as any) + a + (Phaser ? 1 : 0)',
          '}',
        ].join('\n'),
      )
      const res = checkIntakeTarget({ rootDir: dir, targetPath: 'src/core/combat/intake.ts' })
      assert.equal(res.ok, false)
      assert.ok(res.errors.some((e) => e.includes('TurnBattle')))
      assert.ok(res.errors.some((e) => e.includes('VanDaoEngine')))
      assert.ok(res.errors.some((e) => e.includes('explicit any')))
      assert.ok(res.errors.some((e) => e.includes('forbidden import "phaser"')))
    })

    record('6-defects-ledger-guards', (dir) => {
      writeFixtureFile(
        dir,
        'docs/qa/defects.jsonl',
        [
          JSON.stringify({
            date: '2026-11-21',
            symptom: 'missing guard',
            defectClass: 'lifecycle',
            rootOwner: 'GameClock',
            testPath: 'tests/unit/sample.test.ts',
          }),
          JSON.stringify({
            date: '2026-11-21',
            symptom: 'missing test',
            defectClass: 'lifecycle',
            rootOwner: 'GameClock',
            guardAdded: 'regression',
            testPath: 'tests/unit/does-not-exist.test.ts',
          }),
        ].join('\n'),
      )
      const badRes = checkDefects({ rootDir: dir })
      assert.equal(badRes.ok, false)
      assert.ok(badRes.errors.some((e) => e.includes('guardAdded')))
      assert.ok(badRes.errors.some((e) => e.includes('does not exist')))

      const validEntry = JSON.stringify({
        date: '2026-11-21',
        symptom: 'double settle offline',
        defectClass: 'offline-idempotency',
        rootOwner: 'OfflineProgress',
        guardAdded: 'property',
        testPath: 'tests/unit/sample.test.ts',
      })
      writeFixtureFile(dir, 'docs/qa/defects.jsonl', `${validEntry}\n${validEntry}\n`)
      const goodRes = checkDefects({ rootDir: dir })
      assert.equal(goodRes.ok, true)
      assert.equal(goodRes.promoteCandidates[0]?.defectClass, 'offline-idempotency')
      assert.equal(goodRes.promoteCandidates[0]?.count, 2)
    })

    record('7-docs-budget-enforcement', (dir) => {
      // Compact completed intake records + compact defect lines must never breach the 15KB active rules cap.
      for (let i = 1; i <= 12; i++) {
        writeFixtureFile(dir, `docs/qa/intake/m${i}-compact.md`, 'x'.repeat(1600))
      }
      const compactDefect = JSON.stringify({
        date: '2026-11-25',
        symptom: 'compact defect entry',
        defectClass: 'sample-class',
        rootOwner: 'SampleOwner',
        guardAdded: 'regression',
        testPath: 'tests/unit/sample.test.ts',
      })
      writeFixtureFile(dir, 'docs/qa/defects.jsonl', `${Array.from({ length: 20 }, () => compactDefect).join('\n')}\n`)
      writeFixtureFile(dir, 'docs/qa/archive/defects-2025.jsonl', 'z'.repeat(20 * 1024))

      const compactRes = checkDocsBudget({ rootDir: dir })
      assert.equal(compactRes.ok, true)
      assert.equal(compactRes.intakeRecords.length, 12)
      assert.equal(compactRes.defectEntryCount, 20)
      assert.ok(compactRes.qaDocsBytes < 15 * 1024)

      // Now inject all 4 budget violations and assert every single one is caught.
      writeFixtureFile(dir, 'docs/qa/huge.md', 'a'.repeat(16 * 1024))
      writeFixtureFile(dir, 'docs/qa/qa-section-for-agents.md', 'b'.repeat(2500))
      writeFixtureFile(dir, 'docs/qa/intake/m99-huge.md', 'c'.repeat(2500))
      const hugeDefect = JSON.stringify({
        date: '2026-11-25',
        symptom: 'd'.repeat(600),
        defectClass: 'bloat',
        rootOwner: 'QA',
        guardAdded: 'fitness',
        testPath: 'tests/unit/sample.test.ts',
      })
      writeFixtureFile(dir, 'docs/qa/defects.jsonl', `${compactDefect}\n${hugeDefect}\n`)

      const res = checkDocsBudget({ rootDir: dir })
      assert.equal(res.ok, false)
      assert.ok(res.errors.some((e) => e.includes('Active docs/qa/** rules size')))
      assert.ok(res.errors.some((e) => e.includes('qa-section-for-agents.md')))
      assert.ok(res.errors.some((e) => e.includes('docs/qa/intake/m99-huge.md')))
      assert.ok(res.errors.some((e) => e.includes('docs/qa/defects.jsonl:2')))
    })

    record('8-hotspots-analysis', () => {
      const log = Array.from({ length: 6 }, (_, i) =>
        `@@@sha${i}\n10\t2\tsrc/core/combat/A.ts\n5\t1\tsrc/game/B.ts\n`,
      ).join('')
      const parsed = analyze(parseGitLog(log), { minShared: 5, minDegree: 30 })
      assert.equal(parsed.commitsAnalyzed, 6)
      assert.equal(parsed.hotspots[0]?.file, 'src/core/combat/A.ts')
      assert.equal(parsed.hotspots[0]?.revisions, 6)
      assert.equal(parsed.coupling.length, 1)
      assert.equal(parsed.coupling[0]?.degree, 100)
      assert.ok(parsed.coupling[0]?.flags.includes('cross-module'))
      assert.ok(parsed.coupling[0]?.flags.includes('domain<->presentation'))
      assert.ok(parsed.coupling[0]?.flags.includes('REFACTOR_CANDIDATE'))
    })
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }

  return results
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const passed = runCanaries()
  for (const name of passed) {
    console.log(`[PASS] canary ${name}`)
  }
  console.log(`All ${passed.length}/8 QA canary proofs passed.`)
}
