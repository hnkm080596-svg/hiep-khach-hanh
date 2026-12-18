// @vitest-environment jsdom
// Unit tests for Pillar 1c: real simSeconds timestamps on uiNotificationStore +
// WorldChatLogCard temporary peek popover & auto-fade over open M2 drawers.

import { createApp, h, nextTick, reactive, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import WorldChatLogCard from '@/components/world/WorldChatLogCard.vue'
import { watchSystemNotification } from '@/composables/useSystemNotification'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from './worldHudStore'
import { useUiNotificationStore } from './uiNotificationStore'

describe('uiNotificationStore & Truyen Am temporary peek popover (Pillar 1c)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('stamps history entries with real synced simSeconds instead of monotonic notice id', () => {
    const store = useUiNotificationStore()
    store.syncSimSeconds(185)
    store.pushSystemNotice('Không đủ Tâm Đắc để lĩnh ngộ.', 'warning')
    store.syncSimSeconds(240)
    store.pushToast({ key: 'homestead.harvestSuccess', tone: 'success' })

    expect(store.history).toHaveLength(2)
    expect(store.history[0]?.simSeconds).toBe(185)
    expect(store.history[1]?.simSeconds).toBe(240)
  })

  it('summons a non-blocking temporary popover when a notice arrives while a drawer is open, then auto-fades out', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })

    const peekHost = document.createElement('div')
    peekHost.id = 'world-chat-peek-host'
    document.body.appendChild(peekHost)

    const host = document.createElement('div')
    document.body.appendChild(host)
    const state = reactive({
      simElapsedSeconds: 95,
      panelOpen: true,
    })

    const app = createApp({ render: () => h(WorldChatLogCard as never, state) })
      .use(pinia)
      .use(i18n)
    app.mount(host)

    // Initially hidden when no new notice has arrived.
    expect(document.querySelector('[data-testid="world-chat-peek"]')).toBeNull()

    // Pushing a system notice while panelOpen=true summons the peek popover into #world-chat-peek-host.
    const store = useUiNotificationStore()
    store.syncSimSeconds(95)
    store.pushSystemNotice('Bí kíp này đang vận ở ô Chủ Tâm Pháp.', 'error')
    await nextTick()

    const peek = document.querySelector('[data-testid="world-chat-peek"]') as HTMLElement | null
    expect(peek).not.toBeNull()
    expect(peek?.textContent).toContain('Bí kíp này đang vận ở ô Chủ Tâm Pháp.')
    expect(peek?.classList.contains('is-peeking')).toBe(true)
    expect(peek?.classList.contains('is-fading-out')).toBe(false)

    // After 3200ms hold, enters fading state; after +900ms, hides cleanly.
    vi.advanceTimersByTime(3250)
    await nextTick()
    expect(document.querySelector('[data-testid="world-chat-peek"]')?.classList.contains('is-fading-out')).toBe(true)

    vi.advanceTimersByTime(950)
    await nextTick()
    expect(document.querySelector('[data-testid="world-chat-peek"]')).toBeNull()

    app.unmount()
    host.remove()
    peekHost.remove()
  })

  it('re-emits consecutive identical blocked-action notices without cross-channel bleed', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const notifStore = useUiNotificationStore()
    const hudStore = useWorldHudStore()

    const v3Err = ref<string | null>(null)
    const v3Seq = ref(0)
    const m4Msg = ref<string | null>(null)
    watchSystemNotification(v3Err, 'error', v3Seq)
    watchSystemNotification(m4Msg, 'info', 'm4')

    // Repeat identical V3 error twice -> both must log into Truyen Am.
    v3Err.value = 'Bí kíp này đang vận ở ô Chủ Tâm Pháp.'
    v3Seq.value += 1
    await nextTick()
    expect(notifStore.history).toHaveLength(1)

    v3Err.value = 'Bí kíp này đang vận ở ô Chủ Tâm Pháp.'
    v3Seq.value += 1
    await nextTick()
    expect(notifStore.history).toHaveLength(2)

    // Repeat identical M4 status via worldHudStore channel -> logs twice without triggering unrelated watchers.
    m4Msg.value = 'Không đủ Bạc.'
    hudStore.setM4StatusKey('m4.errors.insufficient_silver')
    await nextTick()
    expect(notifStore.history).toHaveLength(3)

    hudStore.setM4StatusKey('m4.errors.insufficient_silver')
    await nextTick()
    expect(notifStore.history).toHaveLength(4)

    // Bumping an unrelated channel (homestead) must NOT re-emit M4 or V3 notices.
    hudStore.setHomesteadStatusKey('homestead.errors.stat_at_cap')
    await nextTick()
    expect(notifStore.history).toHaveLength(4)
  })
})
