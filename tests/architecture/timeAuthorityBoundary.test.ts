import { describe, expect, it } from 'vitest'
import {
  CHU_THIEN_MAJOR_SECONDS,
  CHU_THIEN_MINOR_SECONDS,
  CHU_THIEN_PERFECT_SECONDS,
  CLAIM_POOL_FULL_REFILL_SECONDS,
  DEFAULT_MAX_OFFLINE_SECONDS,
  MAX_BACKGROUND_TAB_STEP_SECONDS,
} from '@/core/foundation/clock'
import { readRepoFile, stripJsComments, walkRepoFiles } from './helpers/scanFiles'

describe('architecture: time authority and clock constants', () => {
  it('forbids Date.now() and new Date() in src/core/** outside TimeAuthority.ts', () => {
    const coreFiles = walkRepoFiles('src/core', ['.ts']).filter(
      (f) => !f.endsWith('.test.ts') && f !== 'src/core/idle/TimeAuthority.ts',
    )
    const violations: string[] = []

    for (const file of coreFiles) {
      const code = stripJsComments(readRepoFile(file))
      if (/\bDate\.now\b|\bnew\s+Date\b/.test(code)) {
        violations.push(file)
      }
    }
    expect(violations).toEqual([])
  })

  it('enforces canonical 24h offline cap separate from background-tab clamp, 24h stamina refill, and integer Chu Thien', () => {
    expect(DEFAULT_MAX_OFFLINE_SECONDS).toBe(86_400)
    expect(MAX_BACKGROUND_TAB_STEP_SECONDS).not.toBe(DEFAULT_MAX_OFFLINE_SECONDS)
    expect(MAX_BACKGROUND_TAB_STEP_SECONDS).toBeGreaterThan(0)
    expect(MAX_BACKGROUND_TAB_STEP_SECONDS).toBeLessThanOrEqual(60)
    expect(CLAIM_POOL_FULL_REFILL_SECONDS).toBe(86_400)
    expect(CHU_THIEN_MINOR_SECONDS).toBe(60)
    expect(CHU_THIEN_MAJOR_SECONDS).toBe(3_600)
    expect(CHU_THIEN_PERFECT_SECONDS).toBe(28_800)
  })
})
