// Thin Pinia queue store for non-blocking Wuxia UI toasts and Jianghu chat/event history (Owner 19).

import { defineStore } from 'pinia'
import { playWuxiaUiCue, resolveUiToastCue } from '@/game/audio/WuxiaUiAudioDirector'

export type UiToastTone = 'info' | 'success' | 'warning' | 'error'
export type UiChatChannel = 'jianghu' | 'loot' | 'system'

export interface UiToastItem {
  readonly id: number
  readonly key: string
  readonly params?: Readonly<Record<string, string | number>>
  readonly tone: UiToastTone
  readonly durationMs: number
}

export interface UiChatLogEntry {
  readonly id: number
  readonly simSeconds: number
  readonly channel: UiChatChannel
  readonly key?: string
  readonly params?: Readonly<Record<string, string | number>>
  readonly text?: string
  readonly senderName?: string
  readonly tone?: UiToastTone
}

const MAX_VISIBLE_TOASTS = 4
const MAX_CHAT_HISTORY = 60

function resolveChannelFromToast(key: string, tone: UiToastTone): UiChatChannel {
  if (
    tone === 'success' ||
    key.includes('harvest') ||
    key.includes('reward') ||
    key.includes('loot') ||
    key.includes('craft') ||
    key.includes('claim')
  ) {
    return 'loot'
  }
  return 'system'
}

export const useUiNotificationStore = defineStore('uiNotification', {
  state: () => ({
    nextSeq: 1,
    nextHistorySeq: 1,
    currentSimSeconds: 0,
    toasts: [] as UiToastItem[],
    history: [] as UiChatLogEntry[],
  }),
  actions: {
    syncSimSeconds(simSeconds: number): void {
      if (typeof simSeconds === 'number' && Number.isFinite(simSeconds)) {
        this.currentSimSeconds = Math.max(0, Math.floor(simSeconds))
      }
    },
    pushToast(input: {
      readonly key: string
      readonly params?: Readonly<Record<string, string | number>>
      readonly tone?: UiToastTone
      readonly durationMs?: number
      readonly simSeconds?: number
    }): number {
      const id = this.nextSeq++
      const tone = input.tone ?? 'info'
      const item: UiToastItem = {
        id,
        key: input.key,
        params: input.params,
        tone,
        durationMs: input.durationMs ?? 3200,
      }
      this.toasts.push(item)
      if (this.toasts.length > MAX_VISIBLE_TOASTS) {
        this.toasts.splice(0, this.toasts.length - MAX_VISIBLE_TOASTS)
      }
      this.pushChatEntry({
        channel: resolveChannelFromToast(input.key, tone),
        key: input.key,
        params: input.params,
        tone,
        simSeconds: input.simSeconds,
      })
      const cue = resolveUiToastCue(input.key, tone)
      if (cue) playWuxiaUiCue(cue)
      return id
    },
    pushSystemNotice(text: string, tone: UiToastTone = 'info', simSeconds?: number): number {
      const clean = text.trim()
      if (!clean) return 0
      return this.pushChatEntry({
        channel: 'system',
        text: clean,
        tone,
        simSeconds,
      })
    },
    pushChatEntry(input: {
      readonly channel: UiChatChannel
      readonly key?: string
      readonly params?: Readonly<Record<string, string | number>>
      readonly text?: string
      readonly senderName?: string
      readonly tone?: UiToastTone
      readonly simSeconds?: number
    }): number {
      const id = this.nextHistorySeq++
      const simSeconds = typeof input.simSeconds === 'number' && Number.isFinite(input.simSeconds)
        ? Math.max(0, Math.floor(input.simSeconds))
        : this.currentSimSeconds
      const entry: UiChatLogEntry = {
        id,
        simSeconds,
        channel: input.channel,
        key: input.key,
        params: input.params,
        text: input.text,
        senderName: input.senderName,
        tone: input.tone,
      }
      this.history.push(entry)
      if (this.history.length > MAX_CHAT_HISTORY) {
        this.history.splice(0, this.history.length - MAX_CHAT_HISTORY)
      }
      return id
    },
    dismissToast(id: number): void {
      const idx = this.toasts.findIndex((t) => t.id === id)
      if (idx >= 0) this.toasts.splice(idx, 1)
    },
    clearAll(): void {
      this.toasts = []
    },
  },
})
