// Regression tests for hero_mortal_auth.sheet.json Page-1 UV repair (flipY upright orientation and +35px bottom expansion offset).

import { describe, expect, it } from 'vitest'
import heroSheetRaw from '../../../public/assets/ws3d/rig2d/sheets/hero_mortal_auth.sheet.json'
import { parseRig2dSheetPart, type Rig2dSheetPart } from './ws3dRig2dLoader'

const PAGE_1_HEIGHT_PX = 303
const DIR_COUNT = 8

function loadParsedHeroSheet(): Rig2dSheetPart {
  const parsed = parseRig2dSheetPart(heroSheetRaw)
  if (!parsed) throw new Error('hero_mortal_auth.sheet.json failed schema validation')
  return parsed
}

function collectClipFramesDir(sheet: Rig2dSheetPart, firstFrameIdx: number, frameCount: number) {
  const start = firstFrameIdx * DIR_COUNT
  const end = (firstFrameIdx + frameCount) * DIR_COUNT
  return sheet.framesDir.slice(start, end)
}

function toPngYBounds(v0: number, v1: number, heightPx: number): { yTop: number; yBot: number } {
  return {
    yTop: Math.round((1 - v1) * heightPx),
    yBot: Math.round((1 - v0) * heightPx),
  }
}

describe('hero_mortal_auth.sheet.json Page-1 UV integrity', () => {
  it('parses cleanly and guarantees valid upright [0,1] UVs (u0 < u1, v0 < v1) across all 3176 framesDir and 232 overlay entries', () => {
    const parsed = parseRig2dSheetPart(heroSheetRaw)
    expect(parsed).not.toBeNull()
    expect(parsed!.pages).toHaveLength(2)
    expect(parsed!.pages[0]).toMatchObject({ width: 1024, height: 1144 })
    expect(parsed!.pages[1]).toMatchObject({ width: 1024, height: PAGE_1_HEIGHT_PX })
    expect(parsed!.framesDir).toHaveLength(3176)

    let page1FramesCount = 0
    for (const [idx, entry] of parsed!.framesDir.entries()) {
      const [page, u0, v0, u1, v1] = entry
      expect(page === 0 || page === 1, `framesDir[${idx}] unexpected page ${page}`).toBe(true)
      if (page === 1) page1FramesCount += 1
      expect(u0, `framesDir[${idx}] u0`).toBeGreaterThanOrEqual(0)
      expect(u1, `framesDir[${idx}] u1`).toBeLessThanOrEqual(1)
      expect(u0, `framesDir[${idx}] u0 < u1`).toBeLessThan(u1)
      expect(v0, `framesDir[${idx}] v0`).toBeGreaterThanOrEqual(0)
      expect(v1, `framesDir[${idx}] v1`).toBeLessThanOrEqual(1)
      expect(v0, `framesDir[${idx}] upright v0 < v1`).toBeLessThan(v1)
    }
    expect(page1FramesCount).toBe(232)

    const overlayEntries = Object.entries(parsed!.overlayByFrameDir ?? {})
    expect(overlayEntries).toHaveLength(232)
    for (const [key, entry] of overlayEntries) {
      const [page, u0, v0, u1, v1] = entry
      expect(page, `overlay[${key}] page`).toBe(1)
      expect(u0, `overlay[${key}] u0`).toBeGreaterThanOrEqual(0)
      expect(u1, `overlay[${key}] u1`).toBeLessThanOrEqual(1)
      expect(u0, `overlay[${key}] u0 < u1`).toBeLessThan(u1)
      expect(v0, `overlay[${key}] v0`).toBeGreaterThanOrEqual(0)
      expect(v1, `overlay[${key}] v1`).toBeLessThanOrEqual(1)
      expect(v0, `overlay[${key}] upright v0 < v1`).toBeLessThan(v1)
    }
  })

  it('keeps rest_enter p1 (40) & rest_exit (48) upright in Page-1 Row 6 while preserving rest_enter f=390 on Page 0', () => {
    const sheet = loadParsedHeroSheet()
    const restEnter = sheet.clips.rest_enter!
    const restExit = sheet.clips.rest_exit!
    expect(restEnter.firstFrameIdx).toBe(385)
    expect(restEnter.frameCount).toBe(6)
    expect(restExit.firstFrameIdx).toBe(391)
    expect(restExit.frameCount).toBe(6)

    const enterEntries = collectClipFramesDir(sheet, restEnter.firstFrameIdx, restEnter.frameCount)
    const exitEntries = collectClipFramesDir(sheet, restExit.firstFrameIdx, restExit.frameCount)
    expect(enterEntries).toHaveLength(48)
    expect(exitEntries).toHaveLength(48)

    // Frames 385..389 (first 40 entries) live on Page 1 Row 6 (y in [268..301], upright flipY v0 < v1 <= 0.12)
    const enterP1 = enterEntries.slice(0, 40)
    for (const [i, fd] of enterP1.entries()) {
      expect(fd[0], `rest_enter p1[${i}] page`).toBe(1)
      expect(fd[2]).toBeLessThan(fd[4])
      const { yTop, yBot } = toPngYBounds(fd[2], fd[4], PAGE_1_HEIGHT_PX)
      expect(yTop, `rest_enter p1[${i}] yTop`).toBeGreaterThanOrEqual(267)
      expect(yBot, `rest_enter p1[${i}] yBot`).toBeLessThanOrEqual(302)
    }

    // Frame 390 (last 8 entries of rest_enter) remains untouched on Page 0 (1024x1144)
    const enterF390 = enterEntries.slice(40, 48)
    for (const [i, fd] of enterF390.entries()) {
      expect(fd[0], `rest_enter f=390[${i}] page`).toBe(0)
      expect(fd[2]).toBeLessThan(fd[4])
      const { yTop, yBot } = toPngYBounds(fd[2], fd[4], 1144)
      expect(yTop, `rest_enter f=390[${i}] yTop`).toBeGreaterThanOrEqual(1025)
      expect(yBot, `rest_enter f=390[${i}] yBot`).toBeLessThanOrEqual(1095)
    }

    // All 48 rest_exit entries live on Page 1 Row 6 (y in [268..301])
    for (const [i, fd] of exitEntries.entries()) {
      expect(fd[0], `rest_exit[${i}] page`).toBe(1)
      expect(fd[2]).toBeLessThan(fd[4])
      const { yTop, yBot } = toPngYBounds(fd[2], fd[4], PAGE_1_HEIGHT_PX)
      expect(yTop, `rest_exit[${i}] yTop`).toBeGreaterThanOrEqual(267)
      expect(yBot, `rest_exit[${i}] yBot`).toBeLessThanOrEqual(302)
    }
  })

  it('aligns kneel_pray (64), drink_wine (80), and horse overlayByFrameDir (232) to exact +35px Page-1 rows', () => {
    const sheet = loadParsedHeroSheet()
    const kneelPray = sheet.clips.kneel_pray!
    const drinkWine = sheet.clips.drink_wine!
    const kpEntries = collectClipFramesDir(sheet, kneelPray.firstFrameIdx, kneelPray.frameCount)
    const dwEntries = collectClipFramesDir(sheet, drinkWine.firstFrameIdx, drinkWine.frameCount)
    expect(kpEntries).toHaveLength(64)
    expect(dwEntries).toHaveLength(80)

    for (const [i, fd] of kpEntries.entries()) {
      expect(fd[0], `kneel_pray[${i}] page`).toBe(1)
      const { yTop, yBot } = toPngYBounds(fd[2], fd[4], PAGE_1_HEIGHT_PX)
      expect(yTop, `kneel_pray[${i}] yTop`).toBeGreaterThanOrEqual(233)
      expect(yBot, `kneel_pray[${i}] yBot`).toBeLessThanOrEqual(264)
    }

    for (const [i, fd] of dwEntries.entries()) {
      expect(fd[0], `drink_wine[${i}] page`).toBe(1)
      const { yTop, yBot } = toPngYBounds(fd[2], fd[4], PAGE_1_HEIGHT_PX)
      expect(yTop, `drink_wine[${i}] yTop`).toBeGreaterThanOrEqual(233)
      expect(yBot, `drink_wine[${i}] yBot`).toBeLessThanOrEqual(264)
    }

    const overlays = Object.entries(sheet.overlayByFrameDir ?? {})
    expect(overlays).toHaveLength(232)
    for (const [key, ov] of overlays) {
      expect(ov[0], `overlay[${key}] page`).toBe(1)
      const { yTop, yBot } = toPngYBounds(ov[2], ov[4], PAGE_1_HEIGHT_PX)
      expect(yTop, `overlay[${key}] yTop`).toBeGreaterThanOrEqual(1)
      expect(yBot, `overlay[${key}] yBot`).toBeLessThanOrEqual(229)
    }
  })
})
