// Architecture disk-parity gate for Part B Global Boss & Enemy Animation Timing Sync:
// enforces 1:1 durationMs parity between ENEMY_BAKED_ANIM_CLIPS and all baked
// public/assets/ws3d/rig2d/sheets/{boss,mob}_*.sheet.json files on disk so they can never drift.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENEMY_BAKED_ANIM_CLIPS } from '../../src/core/world-combat/WorldBossAnimSync'

interface SheetClipJson {
  readonly durationMs?: number
}

interface SheetJson {
  readonly id?: string
  readonly clips?: Readonly<Record<string, SheetClipJson>>
}

describe('WorldBossAnimSync disk parity', () => {
  it('enforces exact 1:1 durationMs parity against ALL boss_*.sheet.json and mob_*.sheet.json files on disk', () => {
    const sheetsDir = path.join(process.cwd(), 'public', 'assets', 'ws3d', 'rig2d', 'sheets')
    const files = fs
      .readdirSync(sheetsDir)
      .filter((f) => /^(?:boss|mob)_.*\.sheet\.json$/.test(f))
      .sort()
    expect(files.length).toBeGreaterThanOrEqual(42)

    const diskPackIds = new Set<string>()
    for (const file of files) {
      const parsed = JSON.parse(fs.readFileSync(path.join(sheetsDir, file), 'utf8')) as SheetJson
      const packId = parsed.id ?? file.replace(/\.sheet\.json$/, '')
      diskPackIds.add(packId)
      const tableEntry = ENEMY_BAKED_ANIM_CLIPS[packId]
      expect(tableEntry, `Missing ENEMY_BAKED_ANIM_CLIPS entry for ${packId}`).toBeDefined()

      const diskAttackClips = Object.entries(parsed.clips ?? {}).filter(([k]) => k.startsWith('attack'))
      expect(diskAttackClips.length, `${packId} should have >=1 attack clip`).toBeGreaterThanOrEqual(1)
      for (const [clipName, meta] of diskAttackClips) {
        const expectedSec = Number(((meta.durationMs ?? 0) / 1000).toFixed(4))
        const registered = tableEntry![clipName]
        expect(registered, `Missing clip ${packId}.${clipName} in ENEMY_BAKED_ANIM_CLIPS`).toBeDefined()
        expect(registered!.durationSec, `${packId}.${clipName} durationSec drifted from disk`).toBeCloseTo(expectedSec, 3)
        expect(registered!.contactRatio).toBeGreaterThanOrEqual(0.5)
        expect(registered!.contactRatio).toBeLessThanOrEqual(0.75)
      }
      for (const regClip of Object.keys(tableEntry!)) {
        expect(parsed.clips?.[regClip], `Stale clip ${packId}.${regClip} not on disk`).toBeDefined()
      }
    }

    for (const packId of Object.keys(ENEMY_BAKED_ANIM_CLIPS)) {
      expect(diskPackIds.has(packId), `Orphan pack ${packId} in ENEMY_BAKED_ANIM_CLIPS`).toBe(true)
    }
  })
})
