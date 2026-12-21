import { describe, expect, it } from 'vitest'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const FORBIDDEN_CORE_TARGETS = [
  'vue',
  'pinia',
  'phaser',
  'three',
  'vue-i18n',
  '@/components',
  '@/stores',
  '@/game',
  '@/presentation',
  '@/services',
]

describe('architecture: core import direction', () => {
  it('src/core/** runtime modules never import Vue, Pinia, Phaser, UI, or presentation layers', () => {
    const coreFiles = walkRepoFiles('src/core', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
    expect(coreFiles.length).toBeGreaterThan(0)

    const violations: string[] = []
    for (const file of coreFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (
          FORBIDDEN_CORE_TARGETS.some((prefix) => spec === prefix || spec.startsWith(`${prefix}/`)) ||
          /(\.\.\/)+(components|stores|game|presentation|services)\b/.test(spec)
        ) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('src/core/foundation/** never imports higher core systems or src/data', () => {
    const foundationFiles = walkRepoFiles('src/core/foundation', ['.ts']).filter(
      (f) => !f.endsWith('.test.ts'),
    )
    expect(foundationFiles.length).toBeGreaterThan(0)

    const violations: string[] = []
    for (const file of foundationFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (
          spec.startsWith('@/data') ||
          (spec.startsWith('@/core/') && !spec.startsWith('@/core/foundation/')) ||
          (spec.startsWith('..') && !spec.startsWith('./'))
        ) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
