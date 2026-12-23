import { describe, expect, it } from 'vitest'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const FORBIDDEN_DATA_PREFIXES = [
  'vue',
  'pinia',
  'phaser',
  'three',
  'vue-i18n',
  '@/components',
  '@/stores',
  '@/game',
  '@/services',
  '@/presentation',
  '@/core/orchestration',
]

describe('architecture: static data layer purity', () => {
  it('src/data/** only imports types or foundation/domain contracts, never UI/stores/Phaser/orchestration', () => {
    const dataFiles = walkRepoFiles('src/data', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
    expect(dataFiles.length).toBeGreaterThan(0)

    const violations: string[] = []
    for (const file of dataFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (
          FORBIDDEN_DATA_PREFIXES.some((prefix) => spec === prefix || spec.startsWith(`${prefix}/`)) ||
          /(\.\.\/)+(components|stores|game|services|presentation|core\/orchestration)\b/.test(spec)
        ) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
