import { describe, expect, it } from 'vitest'
import {
  extractScriptFromVue,
  readRepoFile,
  stripJsComments,
  walkRepoFiles,
} from './helpers/scanFiles'

const VITALS_MUTATION_PATTERN =
  /\.(?:currentHp|currentMp|ward|externalWard|earthArmor|currentWard|currentEarthArmor|alive)\s*(?:\+|-|\*|\/)?=(?!=)/

describe('architecture: single vitals write authority', () => {
  it('only EntityVitalsSystem.ts may mutate combat vitals fields', () => {
    const files = walkRepoFiles('src', ['.ts', '.vue']).filter(
      (f) => !f.endsWith('.test.ts') && f !== 'src/core/combat/EntityVitalsSystem.ts',
    )
    const violations: string[] = []

    for (const file of files) {
      const raw = readRepoFile(file)
      const code = stripJsComments(file.endsWith('.vue') ? extractScriptFromVue(raw) : raw)
      if (VITALS_MUTATION_PATTERN.test(code)) {
        violations.push(file)
      }
    }
    expect(violations).toEqual([])
  })
})
