// Pure URL, environment, and gain clamping helpers extracted from WuxiaAudioBridge.

import type { AudioManifestEntry } from '@/core/contracts/audio'

export interface BridgeStreamingEnvCheck {
  readonly preferStreamingBgm?: boolean
  readonly createHtmlAudio?: (src: string) => HTMLAudioElement | null
  readonly createAudioContext?: () => AudioContext | null
  readonly fetchFn?: typeof fetch
}

export const SPECIAL_GIANG_SON_BGM_ID = 'giang_son_huu_mong'

export const SPECIAL_GIANG_SON_ENTRY: AudioManifestEntry = {
  id: SPECIAL_GIANG_SON_BGM_ID,
  category: 'bgm',
  file: '/assets/music/giang-son-huu-mong.mp3',
  format: 'mp3',
  bytes: 1,
  source: 'auth-scene-music',
  channels: 2,
  sampleRateHz: 44100,
  durationSec: 180,
}

function getBaseUrlPrefix(): string {
  const trimmed = (typeof import.meta !== 'undefined' ? (import.meta.env?.BASE_URL ?? '/') : '/').trim()
  if (!trimmed || trimmed === '/') return '/'
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`
}

export function resolveRootRelativeWithBase(rootPath: string): string {
  const prefix = getBaseUrlPrefix()
  return prefix === '/' || rootPath.startsWith(prefix)
    ? rootPath
    : `${prefix}${rootPath.replace(/^\/+/, '')}`
}

export function normalizeBridgeBaseUrl(rawBaseUrl?: string): string {
  return typeof rawBaseUrl === 'string' && rawBaseUrl.trim().length > 0
    ? rawBaseUrl.trim().replace(/\/+$/, '')
    : `${getBaseUrlPrefix()}assets/audio`
}

const isJsdomEnv = (): boolean =>
  typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')

export function defaultCreateHtmlAudio(src: string): HTMLAudioElement | null {
  if (typeof Audio !== 'function') return null
  try {
    return new Audio(src)
  } catch {
    return null
  }
}

export function shouldUseStreamingBgm(options: BridgeStreamingEnvCheck): boolean {
  if (options.preferStreamingBgm === false) return false
  if (typeof options.createHtmlAudio !== 'function' && typeof Audio !== 'function') return false
  if (options.preferStreamingBgm === true) return true
  return (
    typeof options.createAudioContext !== 'function' &&
    typeof options.fetchFn !== 'function' &&
    !isJsdomEnv()
  )
}

export function clampVol(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : fallback
}

export function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const win = window as Window & {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  const Ctor = win.AudioContext ?? win.webkitAudioContext
  if (!Ctor) return null
  try {
    return new Ctor()
  } catch {
    return null
  }
}
