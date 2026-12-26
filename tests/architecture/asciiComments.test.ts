import { describe, expect, it } from 'vitest'
import { extractComments, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const NON_ASCII = /[^\x00-\x7F]/

describe('architecture: ASCII-only code comments', () => {
  it('ensures every comment across game sources, scripts and tests uses plain ASCII characters', () => {
    const files = [
      ...walkRepoFiles('src', ['.ts', '.vue', '.js', '.mjs', '.cjs']),
      ...walkRepoFiles('scripts', ['.ts', '.js', '.mjs', '.cjs']),
      ...walkRepoFiles('tests', ['.ts', '.js', '.mjs']),
      ...(process.env.HKH_MCS === '1' ? walkRepoFiles('tools/map-creation-studio/src', ['.ts', '.vue']) : []),
      ...(process.env.HKH_MCS === '1' ? walkRepoFiles('tools/map-creation-studio/server', ['.ts']) : []),
      'eslint.config.js',
      'vite.config.ts',
      'playwright.config.ts',
    ]

    const violations: string[] = []
    for (const file of files) {
      const comments = extractComments(readRepoFile(file), file.endsWith('.vue'))
      for (const comment of comments) {
        if (NON_ASCII.test(comment)) {
          violations.push(`${file}: ${comment.slice(0, 80)}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
