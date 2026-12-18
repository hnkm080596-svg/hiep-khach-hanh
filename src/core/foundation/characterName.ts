// Unicode NFC normalization and code-point/UTF-16 safe length clamping for Vietnamese character names.

export const CHARACTER_NAME_MAX_LENGTH = 24

function clampCodePointsAndUtf16(nfc: string, maxLen: number): string {
  if (maxLen <= 0) return ''
  let out = ''
  let cpCount = 0
  for (const ch of nfc) {
    if (cpCount + 1 > maxLen || out.length + ch.length > maxLen) break
    out += ch
    cpCount += 1
  }
  return out
}

export function normalizeCharacterName(raw: string, maxLen = CHARACTER_NAME_MAX_LENGTH): string {
  return clampCodePointsAndUtf16(raw.normalize('NFC').trim(), maxLen)
}

export function normalizeCharacterNameInput(raw: string, maxLen = CHARACTER_NAME_MAX_LENGTH): string {
  // Normalize to NFC and clamp length without stripping leading/trailing spaces during active typing.
  return clampCodePointsAndUtf16(raw.normalize('NFC'), maxLen)
}

export function preprocessCharacterNameNfc(value: unknown): unknown {
  return typeof value === 'string' ? value.normalize('NFC').trim() : value
}

export function preprocessOptionalCharacterNameNfc(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const normalized = value.normalize('NFC').trim()
  return normalized.length > 0 ? normalized : undefined
}
