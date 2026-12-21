import { describe, expect, it } from 'vitest'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

describe('architecture: frontend and Phaser import boundaries', () => {
  it('Vue components and App.vue never import Phaser or src/game/world internals directly', () => {
    const uiFiles = [
      ...walkRepoFiles('src/components', ['.ts', '.vue']).filter((f) => !f.endsWith('.test.ts')),
      'src/App.vue',
    ]
    const violations: string[] = []

    for (const file of uiFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file), file.endsWith('.vue'))
      for (const spec of specs) {
        if (
          spec === 'phaser' ||
          spec.startsWith('phaser/') ||
          spec.startsWith('@/game/world') ||
          spec.startsWith('@/game/breakthrough') ||
          /game\/(?:world|breakthrough)\b/.test(spec)
        ) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('src/game/** never imports Pinia or src/stores/**', () => {
    const gameFiles = walkRepoFiles('src/game', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
    expect(gameFiles.length).toBeGreaterThan(0)
    const violations: string[] = []

    for (const file of gameFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (
          spec === 'pinia' ||
          spec.startsWith('pinia/') ||
          spec.startsWith('@/stores') ||
          /(\.\.\/)+stores\b/.test(spec)
        ) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
