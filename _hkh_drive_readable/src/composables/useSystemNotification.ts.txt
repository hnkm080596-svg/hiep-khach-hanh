// Centralized bridge routing panel status/error messages into Truyen Am ([He Thong]) via Pinia notification store.

import { getActivePinia } from 'pinia'
import { watch, type WatchSource } from 'vue'
import { useUiNotificationStore, type UiToastTone } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'

type HudStatusChannel = 'm4' | 'm5' | 'm6' | 'm7' | 'homestead' | 'sect' | 'pool'

export function pushSystemNotification(text: string | null | undefined, tone: UiToastTone = 'info'): void {
  const clean = text?.trim()
  if (!clean || !getActivePinia()) return
  useUiNotificationStore().pushSystemNotice(clean, tone)
}

export function watchSystemNotification(
  source: WatchSource<string | null | undefined>,
  tone: UiToastTone | (() => UiToastTone) = 'info',
  seqOrChannel?: WatchSource<number> | HudStatusChannel,
): void {
  if (seqOrChannel !== undefined) {
    const seqSource: WatchSource<number> =
      typeof seqOrChannel === 'string'
        ? () => (getActivePinia() ? useWorldHudStore().statusSeqByChannel[seqOrChannel] : 0)
        : seqOrChannel
    watch([source, seqSource], ([nextVal, nextSeq], [prevVal, prevSeq]) => {
      const clean = nextVal?.trim()
      if (!clean) return
      if (clean === prevVal?.trim() && nextSeq === prevSeq) return
      const resolvedTone = typeof tone === 'function' ? tone() : tone
      pushSystemNotification(clean, resolvedTone)
    })
    return
  }
  watch(source, (nextVal, prevVal) => {
    const clean = nextVal?.trim()
    if (!clean || clean === prevVal?.trim()) return
    const resolvedTone = typeof tone === 'function' ? tone() : tone
    pushSystemNotification(clean, resolvedTone)
  })
}
