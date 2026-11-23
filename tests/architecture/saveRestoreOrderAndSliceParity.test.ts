import { describe, expect, it } from 'vitest'
import { SAVE_RESTORE_PHASES, SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

describe('architecture: save v1 contract and restore order', () => {
  it('locks clean Save schema version 1 and restore-before-offline phases', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(1)
    expect(SAVE_RESTORE_PHASES).toEqual([
      'restore_slices',
      'reset_runtime',
      'settle_offline',
    ])
  })

  it('Pinia stores never import OfflineProgressSystem or GameClock offline helpers', () => {
    const storeFiles = walkRepoFiles('src/stores', ['.ts']).filter(
      (f) => !f.endsWith('.test.ts'),
    )
    const violations: string[] = []

    for (const file of storeFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (/OfflineProgressSystem|GameClock/.test(spec)) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
