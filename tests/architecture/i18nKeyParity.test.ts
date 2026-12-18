import { describe, expect, it } from 'vitest'
import { extractTemplateFromVue, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Map<string, string> {
  const result = new Map<string, string>()
  for (const [key, val] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key
    if (typeof val === 'string') {
      result.set(nextKey, val)
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      for (const [childKey, childVal] of flattenKeys(val as Record<string, unknown>, nextKey)) {
        result.set(childKey, childVal)
      }
    }
  }
  return result
}

describe('architecture: i18n key parity and UI localization', () => {
  it('keeps vi.json and en.json keys in 1-to-1 parity with non-empty values', () => {
    const vi = flattenKeys(JSON.parse(readRepoFile('src/locales/vi.json')) as Record<string, unknown>)
    const en = flattenKeys(JSON.parse(readRepoFile('src/locales/en.json')) as Record<string, unknown>)

    expect([...vi.keys()].sort()).toEqual([...en.keys()].sort())
    for (const [key, val] of vi) {
      expect(val.trim().length, `Empty vi.json value for ${key}`).toBeGreaterThan(0)
    }
    for (const [key, val] of en) {
      expect(val.trim().length, `Empty en.json value for ${key}`).toBeGreaterThan(0)
    }
  })

  it('forbids hardcoded non-ASCII UI text inside Vue templates outside vue-i18n keys', () => {
    const vueFiles = walkRepoFiles('src', ['.vue'])
    const violations: string[] = []

    for (const file of vueFiles) {
      const template = extractTemplateFromVue(readRepoFile(file)).replace(/<!--[\s\S]*?-->/g, '')
      if (/[^\x00-\x7F]/.test(template)) {
        violations.push(file)
      }
    }
    expect(violations).toEqual([])
  })

  it('forbids raw vue-i18n pluralization pipe delimiters (|) in locale strings', () => {
    const violations: string[] = []
    for (const file of ['src/locales/vi.json', 'src/locales/en.json']) {
      const map = flattenKeys(JSON.parse(readRepoFile(file)) as Record<string, unknown>)
      for (const [key, val] of map) {
        if (val.includes('|')) {
          violations.push(`${file}:${key}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
