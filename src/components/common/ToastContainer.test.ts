// @vitest-environment jsdom
// Regression test ensuring a suppressed root ToastContainer never wipes active in-world toasts.

import { createApp, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import ToastContainer from './ToastContainer.vue'

describe('ToastContainer suppressed isolation', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('preserves shared uiNotificationStore toasts when root ToastContainer is suppressed during active WorldViewport', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const i18n = createI18n({
      legacy: false,
      locale: 'vi',
      fallbackLocale: 'vi',
      messages: { vi: viLocale, en },
    })
    const store = useUiNotificationStore()

    const host = document.createElement('div')
    document.body.appendChild(host)

    const app = createApp({
      render: () =>
        h('div', [
          h(ToastContainer, { suppressed: true }),
          h(ToastContainer, { suppressed: false }),
        ]),
    })
      .use(pinia)
      .use(i18n)
    app.mount(host)

    store.pushToast({ key: 'common.close', tone: 'success', durationMs: 2500 })
    await nextTick()

    expect(store.toasts).toHaveLength(1)
    expect(host.querySelector('[data-testid="wx-toast-success"]')).not.toBeNull()

    app.unmount()
    host.remove()
  })
})
