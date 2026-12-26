import { describe, expect, it } from 'vitest'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const ALLOWED_MCS_APP_PREFIXES = [
  '@/core/world/',
  '@/presentation/assets/wuxiaSpritePack',
]

describe('architecture: Map Creation Studio boundary', () => {
  it('production src/** never imports from tools/**', () => {
    const srcFiles = walkRepoFiles('src', ['.ts', '.vue'])
    const violations: string[] = []

    for (const file of srcFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file), file.endsWith('.vue'))
      for (const spec of specs) {
        if (/(?:^|\/)tools\//.test(spec)) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it.runIf(process.env.HKH_MCS === '1')('MCS browser src never imports node builtins, server code, or unapproved @/ game internals', () => {
    const mcsBrowserFiles = walkRepoFiles('tools/map-creation-studio/src', ['.ts', '.vue'])
    expect(mcsBrowserFiles.length).toBeGreaterThan(0)
    const violations: string[] = []

    for (const file of mcsBrowserFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file), file.endsWith('.vue'))
      for (const spec of specs) {
        if (spec.startsWith('node:') || /(?:^|\/)server\//.test(spec)) {
          violations.push(`${file} -> ${spec}`)
          continue
        }
        if (spec.startsWith('@/')) {
          const allowed = ALLOWED_MCS_APP_PREFIXES.some((prefix) => spec.startsWith(prefix))
          if (!allowed) {
            violations.push(`${file} -> ${spec}`)
          }
        }
      }
    }
    expect(violations).toEqual([])
  })
})
