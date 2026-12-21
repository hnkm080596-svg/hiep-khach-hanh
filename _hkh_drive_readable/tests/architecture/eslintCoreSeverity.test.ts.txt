import { describe, expect, it } from 'vitest'
import { ESLint } from 'eslint'
import { PROJECT_ROOT } from './helpers/scanFiles'

describe('architecture: ESLint strict core severity', () => {
  it('keeps no-explicit-any, no-unused-vars, and prefer-const at error severity (2) on src/core/**', async () => {
    const eslint = new ESLint({ cwd: PROJECT_ROOT })
    const config = (await eslint.calculateConfigForFile('src/core/foundation/clock.ts')) as {
      rules?: Record<string, unknown>
    }
    const rules = config.rules ?? {}

    const readSeverity = (entry: unknown): number => {
      if (typeof entry === 'number') return entry
      if (Array.isArray(entry) && typeof entry[0] === 'number') return entry[0]
      if (entry === 'error') return 2
      if (Array.isArray(entry) && entry[0] === 'error') return 2
      return 0
    }

    expect(readSeverity(rules['@typescript-eslint/no-explicit-any'])).toBe(2)
    expect(readSeverity(rules['@typescript-eslint/no-unused-vars'])).toBe(2)
    expect(readSeverity(rules['prefer-const'])).toBe(2)
  }, 15_000)
})
