import { describe, expect, it } from 'vitest'
import {
  CHARACTER_NAME_MAX_LENGTH,
  normalizeCharacterName,
  normalizeCharacterNameInput,
  preprocessCharacterNameNfc,
  preprocessOptionalCharacterNameNfc,
} from './characterName'

describe('characterName NFC normalization', () => {
  it('heals decomposed NFD Vietnamese names to canonical NFC and trims whitespace', () => {
    const nfd = '  Nguy\u0065\u0302\u0303n Th\u0069\u0323 A\u0301nh  '
    const normalized = normalizeCharacterName(nfd)
    expect(normalized).toBe('Nguyễn Thị Ánh')
    expect(normalized).toBe(normalized.normalize('NFC'))
  })

  it('normalizes NFD before maxLen slicing so 24-char Vietnamese names do not drop trailing characters', () => {
    // 24 composed Vietnamese characters; NFD expands combining marks well past 24 UTF-16 code units.
    const nfc24 = 'Nguyễn Thế Ẩn Ức Trầm Mặc' // 25 chars -> first 24 chars
    const expected24 = [...nfc24].slice(0, CHARACTER_NAME_MAX_LENGTH).join('')
    const nfd24 = expected24.normalize('NFD')
    expect(nfd24.length).toBeGreaterThan(CHARACTER_NAME_MAX_LENGTH)
    expect(normalizeCharacterName(nfd24)).toBe(expected24)
    expect([...normalizeCharacterName(nfd24)].length).toBe(CHARACTER_NAME_MAX_LENGTH)
  })

  it('enforces UTF-16 length <= maxLen without splitting surrogate pairs and preserves mid-typing spaces', () => {
    const withAstral = 'A'.repeat(23) + '\u{1F5E1}'
    const clamped = normalizeCharacterName(withAstral, CHARACTER_NAME_MAX_LENGTH)
    expect(clamped.length).toBeLessThanOrEqual(CHARACTER_NAME_MAX_LENGTH)
    expect(clamped).toBe('A'.repeat(23))

    expect(normalizeCharacterNameInput('Nguy\u0065\u0302\u0303n ')).toBe('Nguyễn ')
  })

  it('handles empty/whitespace strings, zero maxLen, and optional/required Zod pre-processing safely', () => {
    expect(normalizeCharacterName('   ')).toBe('')
    expect(normalizeCharacterName('Hiệp Khách', 0)).toBe('')
    expect(preprocessCharacterNameNfc('  Đa\u0323i Hi\u0065\u0323\u0302p  ')).toBe('Đại Hiệp')
    expect(preprocessCharacterNameNfc(undefined)).toBeUndefined()
    expect(preprocessCharacterNameNfc(42)).toBe(42)
    expect(preprocessOptionalCharacterNameNfc('   ')).toBeUndefined()
    expect(preprocessOptionalCharacterNameNfc('  Nguy\u0065\u0302\u0303n  ')).toBe('Nguyễn')
    expect(preprocessOptionalCharacterNameNfc(undefined)).toBeUndefined()
  })
})
