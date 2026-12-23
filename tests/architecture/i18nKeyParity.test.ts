import { describe, expect, it } from 'vitest'
import {
  extractScriptFromVue,
  extractTemplateFromVue,
  readRepoFile,
  stripJsComments,
  walkRepoFiles,
} from './helpers/scanFiles'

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

  it('verifies static literal i18n keys referenced in non-test TS and Vue files exist in vi.json and en.json', () => {
    const vi = flattenKeys(JSON.parse(readRepoFile('src/locales/vi.json')) as Record<string, unknown>)
    const en = flattenKeys(JSON.parse(readRepoFile('src/locales/en.json')) as Record<string, unknown>)
    const files = walkRepoFiles('src', ['.ts', '.vue']).filter((f) => !f.endsWith('.test.ts'))
    const callRe =
      /(?:\$t|\bt|\btr|\btrOr|\btrFallback|\bpushUiToast|\bpushMarketToast)\s*\(\s*(['"])([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)\1/g
    const missing: string[] = []

    for (const file of files) {
      const raw = readRepoFile(file)
      const body = file.endsWith('.vue')
        ? `${stripJsComments(extractScriptFromVue(raw))}\n${extractTemplateFromVue(raw).replace(/<!--[\s\S]*?-->/g, ' ')}`
        : stripJsComments(raw)
      for (const match of body.matchAll(callRe)) {
        const key = match[2]
        if (!key) continue
        if (!vi.has(key) || !en.has(key)) {
          missing.push(`${file}:${key}`)
        }
      }
    }

    expect(missing).toEqual([])
  })

  it('keeps placeholder tokens in parity between vi.json and en.json and forbids 1-arg t() calls on parameterized keys', () => {
    const vi = flattenKeys(JSON.parse(readRepoFile('src/locales/vi.json')) as Record<string, unknown>)
    const en = flattenKeys(JSON.parse(readRepoFile('src/locales/en.json')) as Record<string, unknown>)
    const extractPlaceholders = (s: string): string[] =>
      [...new Set([...s.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]!))].sort()

    const parityMismatches: string[] = []
    for (const [key, viVal] of vi) {
      const enVal = en.get(key) ?? ''
      const viTokens = extractPlaceholders(viVal).join(',')
      const enTokens = extractPlaceholders(enVal).join(',')
      if (viTokens !== enTokens) {
        parityMismatches.push(`${key}: vi={${viTokens}} vs en={${enTokens}}`)
      }
    }
    expect(parityMismatches).toEqual([])

    const files = walkRepoFiles('src', ['.ts', '.vue']).filter((f) => !f.endsWith('.test.ts'))
    const oneArgCallRe =
      /(?<![a-zA-Z0-9_.$])(?:\$t|t)\(\s*(['"])([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)\1\s*\)/g
    const unparameterizedCalls: string[] = []

    for (const file of files) {
      const raw = readRepoFile(file)
      const body = file.endsWith('.vue')
        ? `${stripJsComments(extractScriptFromVue(raw))}\n${extractTemplateFromVue(raw).replace(/<!--[\s\S]*?-->/g, ' ')}`
        : stripJsComments(raw)
      for (const match of body.matchAll(oneArgCallRe)) {
        const key = match[2]
        if (!key) continue
        const val = vi.get(key)
        if (!val) continue
        const tokens = extractPlaceholders(val)
        if (tokens.length > 0) {
          unparameterizedCalls.push(`${file}:${key} requires {${tokens.join(', ')}}`)
        }
      }
    }
    expect(unparameterizedCalls).toEqual([])
  })
})
