import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CANONICAL_MINIMAP_ZONE_IDS, wuxiaZoneMinimapUrl } from '../../src/ui/wuxiaChrome'
import { hasSyncedBinaryAssets } from './helpers/binaryAssetsGuard'

const PUBLIC_ROOT = path.resolve(process.cwd(), 'public')

describe('Wave 1A baked minimap assets and bundled Source Serif 4 fonts on disk', () => {
  it('ships all 17 non-empty baked minimap WebPs, unified frame PNG, and bundled WOFF2 fonts', () => {
    expect(CANONICAL_MINIMAP_ZONE_IDS.size).toBe(17)
    const hasBinaries = hasSyncedBinaryAssets()

    if (hasBinaries) {
      const framePath = path.join(PUBLIC_ROOT, 'assets/ui/wuxia-ui/controls/minimap-unified-frame.png')
      expect(fs.existsSync(framePath)).toBe(true)
      expect(fs.statSync(framePath).size).toBeGreaterThan(20_000)
    }

    for (const fontFile of ['regular.woff2', 'bold.woff2', 'italic.woff2']) {
      const fontPath = path.join(PUBLIC_ROOT, 'assets/fonts/source-serif-4', fontFile)
      expect(fs.existsSync(fontPath), `Missing ${fontFile}`).toBe(true)
      expect(fs.statSync(fontPath).size).toBeGreaterThan(40_000)
    }

    for (const zoneId of CANONICAL_MINIMAP_ZONE_IDS) {
      const url = wuxiaZoneMinimapUrl(zoneId)
      expect(url).toBe(`/assets/ws3d/minimaps/${zoneId}.webp`)
      if (hasBinaries) {
        const filePath = path.join(PUBLIC_ROOT, url!.slice(1))
        expect(fs.existsSync(filePath), `Missing minimap ${zoneId}`).toBe(true)
        expect(fs.statSync(filePath).size).toBeGreaterThan(8_000)
      }
    }
  })

  it('uses zero unbundled legacy font stacks across production Vue/TS/CSS sources', () => {
    const srcRoot = path.resolve(process.cwd(), 'src')
    const forbiddenFontRe =
      /(?:font-family|ctx\.font|\bfont\s*:).*(?:Noto Serif|Noto Sans|Segoe UI|Tahoma|\bGeorgia\b|Times New Roman)/i
    const violations: string[] = []

    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(full)
        } else if (/\.(vue|ts|css)$/.test(entry.name) && !entry.name.includes('.test.')) {
          const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/)
          lines.forEach((line, idx) => {
            if (forbiddenFontRe.test(line)) {
              violations.push(`${path.relative(process.cwd(), full)}:${idx + 1}: ${line.trim()}`)
            }
          })
        }
      }
    }
    walk(srcRoot)
    expect(violations).toEqual([])
  })
})
