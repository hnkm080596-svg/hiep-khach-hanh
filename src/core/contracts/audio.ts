// Pure TypeScript and Zod contracts for audio manifest (1.0.0-wuxia-audio-m1)
// and runtime audio trigger events emitted from core into WuxiaAudioBridge.

import { z } from 'zod'

export const WUXIA_AUDIO_SCHEMA_VERSION = '1.0.0-wuxia-audio-m1' as const

export const AUDIO_CATEGORIES = [
  'ambient',
  'bgm',
  'combat',
  'footstep',
  'profession',
  'ui',
] as const

export const audioCategorySchema = z.enum(AUDIO_CATEGORIES)
export type AudioCategory = z.infer<typeof audioCategorySchema>

const SAFE_AUDIO_SEGMENT_RE = /^[A-Za-z0-9._-]+$/

export function isSafeRelativeAudioPath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.includes('\\') || relPath.includes(':') || relPath.includes('\0')) {
    return false
  }
  const lower = relPath.toLowerCase()
  if (!lower.endsWith('.wav') && !lower.endsWith('.ogg') && !lower.endsWith('.mp3')) {
    return false
  }
  const segments = relPath.split('/')
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..' && SAFE_AUDIO_SEGMENT_RE.test(seg))
}

export const audioManifestEntrySchema = z
  .object({
    id: z.string().min(1),
    category: audioCategorySchema,
    file: z.string().refine(isSafeRelativeAudioPath, {
      message: 'Audio file path must be a safe relative .wav/.ogg/.mp3 path',
    }),
    format: z.enum(['wav', 'ogg', 'mp3']),
    bytes: z.number().int().positive(),
    role: z.string().min(1).optional(),
    source: z.string().min(1),
    channels: z.number().int().min(1).max(8),
    sampleRateHz: z.number().int().positive(),
    durationSec: z.number().finite().positive(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (!entry.file.toLowerCase().endsWith(`.${entry.format}`)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['file'],
        message: `Audio file '${entry.file}' extension does not match format '${entry.format}'`,
      })
    }
  })

export type AudioManifestEntry = z.infer<typeof audioManifestEntrySchema>

const audioManifestCategoriesCountSchema = z
  .object({
    ambient: z.number().int().nonnegative(),
    bgm: z.number().int().nonnegative(),
    combat: z.number().int().nonnegative(),
    footstep: z.number().int().nonnegative(),
    profession: z.number().int().nonnegative(),
    ui: z.number().int().nonnegative(),
  })
  .strict()

export const wuxiaAudioManifestM1Schema = z
  .object({
    schemaVersion: z.literal(WUXIA_AUDIO_SCHEMA_VERSION),
    totalFiles: z.number().int().nonnegative(),
    categories: audioManifestCategoriesCountSchema,
    entries: z.array(audioManifestEntrySchema),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    if (manifest.entries.length !== manifest.totalFiles) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['totalFiles'],
        message: `totalFiles (${manifest.totalFiles}) does not match entries.length (${manifest.entries.length})`,
      })
    }
    const seenIds = new Set<string>()
    const counts: Record<AudioCategory, number> = {
      ambient: 0,
      bgm: 0,
      combat: 0,
      footstep: 0,
      profession: 0,
      ui: 0,
    }
    for (let i = 0; i < manifest.entries.length; i += 1) {
      const entry = manifest.entries[i]!
      if (seenIds.has(entry.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['entries', i, 'id'],
          message: `Duplicate audio entry id '${entry.id}'`,
        })
      }
      seenIds.add(entry.id)
      counts[entry.category] += 1
    }
    for (const cat of AUDIO_CATEGORIES) {
      if (counts[cat] !== manifest.categories[cat]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['categories', cat],
          message: `Category '${cat}' count (${manifest.categories[cat]}) does not match entries (${counts[cat]})`,
        })
      }
    }
  })

export type WuxiaAudioManifestM1 = z.infer<typeof wuxiaAudioManifestM1Schema>

export const AUDIO_TRIGGER_ACTIONS = [
  'play_sfx',
  'play_bgm',
  'stop_bgm',
  'play_ambient',
  'stop_ambient',
] as const

export const audioTriggerEventSchema = z
  .object({
    id: z.string().min(1),
    category: audioCategorySchema,
    action: z.enum(AUDIO_TRIGGER_ACTIONS),
    volume: z.number().finite().min(0).max(1).optional(),
    pitch: z.number().finite().min(0.5).max(2.0).optional(),
    bypassCooldown: z.boolean().optional(),
    loop: z.boolean().optional(),
    worldPoint: z
      .object({
        x: z.number().finite(),
        y: z.number().finite(),
      })
      .strict()
      .optional(),
    timestampMs: z.number().finite().nonnegative(),
  })
  .strict()

export type AudioTriggerEvent = z.infer<typeof audioTriggerEventSchema>
