// Validates that infra/cloud/audio/process_flow_audio.py emits strict audio-manifest.json
// entries compliant with wuxiaAudioManifestM1Schema (unique IDs, 6 canonical categories,
// zero unrecognized telemetry keys).

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AUDIO_CATEGORIES, wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import { PROJECT_ROOT } from './helpers/scanFiles'

const SCRIPT_PATH = path.join(PROJECT_ROOT, 'infra/cloud/audio/process_flow_audio.py')

function resolvePythonExecutable(): string {
  const candidates = process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['--version'], { stdio: 'ignore', windowsHide: true })
      return bin
    } catch {
      // Try next candidate executable on PATH.
    }
  }
  throw new Error('No working Python executable (python3/python) found on PATH')
}

function makeSampleFlowReport(): Record<string, unknown> {
  return {
    status: 'SUCCESS',
    finished_utc: '2026-11-25T15:00:00+00:00',
    elapsed_sec: 14.2,
    processed: [
      {
        id: 'bgm_thanh_phong_thon',
        category: 'bgm',
        file: 'bgm/bgm_thanh_phong_thon.ogg',
        format: 'ogg',
        bytes: 1_842_310,
        source: 'google-flow:bgm/bgm_thanh_phong_thon.wav',
        channels: 2,
        sampleRateHz: 48000,
        durationSec: 118.0,
        loopSeamless: true,
        lufsTarget: -16.0,
        sourceDurationSec: 120.0,
      },
      {
        id: 'bgm_thanh_phong_thon',
        category: 'bgm',
        file: 'bgm/bgm_thanh_phong_thon.wav',
        format: 'wav',
        bytes: 22_656_044,
        source: 'google-flow:bgm/bgm_thanh_phong_thon.wav',
        channels: 2,
        sampleRateHz: 48000,
        durationSec: 118.0,
        loopSeamless: true,
        lufsTarget: -16.0,
        sourceDurationSec: 120.0,
      },
      {
        id: 'ambient_giang_nam_wind',
        category: 'ambient',
        file: 'ambient/ambient_giang_nam_wind.ogg',
        format: 'ogg',
        bytes: 945_200,
        source: 'google-flow:ambient/ambient_giang_nam_wind.mp4',
        channels: 2,
        sampleRateHz: 48000,
        durationSec: 88.5,
        loopSeamless: true,
        lufsTarget: -20.0,
        sourceDurationSec: 90.5,
      },
      {
        id: 'ambient_giang_nam_wind',
        category: 'ambient',
        file: 'ambient/ambient_giang_nam_wind.wav',
        format: 'wav',
        bytes: 16_992_044,
        source: 'google-flow:ambient/ambient_giang_nam_wind.mp4',
        channels: 2,
        sampleRateHz: 48000,
        durationSec: 88.5,
        loopSeamless: true,
        lufsTarget: -20.0,
        sourceDurationSec: 90.5,
      },
    ],
  }
}

describe('architecture: cloud Google Flow audio manifest contract', () => {
  it('merges dual-format flow-audio-report.json into strict unique-ID audio-manifest.json with all 6 categories', () => {
    const pyBin = resolvePythonExecutable()
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-flow-audio-'))

    try {
      const reportPath = path.join(tmpDir, 'flow-audio-report.json')
      const outDir = path.join(tmpDir, 'out')
      fs.writeFileSync(reportPath, JSON.stringify(makeSampleFlowReport(), null, 2), 'utf8')

      execFileSync(
        pyBin,
        [SCRIPT_PATH, '--merge-report', reportPath, '--output-dir', outDir, '--manifest-format', 'ogg'],
        { cwd: PROJECT_ROOT, encoding: 'utf8', windowsHide: true },
      )

      const manifestPath = path.join(outDir, 'audio-manifest.json')
      expect(fs.existsSync(manifestPath)).toBe(true)

      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
      const parsed = wuxiaAudioManifestM1Schema.safeParse(raw)
      expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues)).toBe(true)
      if (!parsed.success) return

      const manifest = parsed.data
      expect(manifest.totalFiles).toBe(2)
      expect(manifest.entries.map((e) => e.id)).toEqual([
        'bgm_thanh_phong_thon',
        'ambient_giang_nam_wind',
      ])
      expect(manifest.entries.every((e) => e.format === 'ogg')).toBe(true)

      for (const cat of AUDIO_CATEGORIES) {
        expect(Object.prototype.hasOwnProperty.call(manifest.categories, cat)).toBe(true)
      }
      expect(manifest.categories).toEqual({
        ambient: 1,
        bgm: 1,
        combat: 0,
        footstep: 0,
        profession: 0,
        ui: 0,
      })

      const rawEntries = raw.entries as Array<Record<string, unknown>>
      for (const entry of rawEntries) {
        expect(entry).not.toHaveProperty('loopSeamless')
        expect(entry).not.toHaveProperty('lufsTarget')
        expect(entry).not.toHaveProperty('sourceDurationSec')
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  it('replaces existing entry by id across formats without creating duplicate IDs', () => {
    const pyBin = resolvePythonExecutable()
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-flow-audio-merge-'))

    try {
      const outDir = path.join(tmpDir, 'out')
      fs.mkdirSync(outDir, { recursive: true })
      const seedManifest = {
        schemaVersion: '1.0.0-wuxia-audio-m1',
        totalFiles: 2,
        categories: {
          ambient: 0,
          bgm: 1,
          combat: 1,
          footstep: 0,
          profession: 0,
          ui: 0,
        },
        entries: [
          {
            id: 'bgm_thanh_phong_thon',
            category: 'bgm',
            file: 'bgm/bgm_thanh_phong_thon.wav',
            format: 'wav',
            bytes: 20_000_000,
            source: 'legacy:bgm/old.wav',
            channels: 2,
            sampleRateHz: 48000,
            durationSec: 110.0,
          },
          {
            id: 'sword_slash_01',
            category: 'combat',
            file: 'combat/sword_slash_01.wav',
            format: 'wav',
            bytes: 48_000,
            role: 'melee_hit',
            source: 'vsk:combat/sword_slash_01.wav',
            channels: 1,
            sampleRateHz: 48000,
            durationSec: 0.5,
          },
        ],
      }
      fs.writeFileSync(
        path.join(outDir, 'audio-manifest.json'),
        JSON.stringify(seedManifest, null, 2),
        'utf8',
      )

      const reportPath = path.join(tmpDir, 'flow-audio-report.json')
      fs.writeFileSync(reportPath, JSON.stringify(makeSampleFlowReport(), null, 2), 'utf8')

      execFileSync(
        pyBin,
        [SCRIPT_PATH, '--merge-report', reportPath, '--output-dir', outDir, '--manifest-format', 'ogg'],
        { cwd: PROJECT_ROOT, encoding: 'utf8', windowsHide: true },
      )

      const raw = JSON.parse(fs.readFileSync(path.join(outDir, 'audio-manifest.json'), 'utf8')) as unknown
      const parsed = wuxiaAudioManifestM1Schema.safeParse(raw)
      expect(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues)).toBe(true)
      if (!parsed.success) return

      expect(parsed.data.totalFiles).toBe(3)
      const bgmEntry = parsed.data.entries.find((e) => e.id === 'bgm_thanh_phong_thon')
      expect(bgmEntry?.format).toBe('ogg')
      expect(bgmEntry?.file).toBe('bgm/bgm_thanh_phong_thon.ogg')

      const combatEntry = parsed.data.entries.find((e) => e.id === 'sword_slash_01')
      expect(combatEntry?.role).toBe('melee_hit')
      expect(parsed.data.categories).toEqual({
        ambient: 1,
        bgm: 1,
        combat: 1,
        footstep: 0,
        profession: 0,
        ui: 0,
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })
})
