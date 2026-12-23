// @vitest-environment jsdom
import { createApp, h, nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import AppVersionBadge from './AppVersionBadge.vue'

function mountVersionBadge(
  propsObj: { inWorld?: boolean; versionOverride?: string } = {},
  initialLocale: 'vi' | 'en' = 'vi',
) {
  const i18n = createI18n({
    legacy: false,
    locale: initialLocale,
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const state = reactive({ ...propsObj })
  const app = createApp({ render: () => h(AppVersionBadge, state) }).use(i18n)
  app.mount(host)
  return { host, state, i18n, unmount: () => app.unmount() }
}

describe('AppVersionBadge corner build watermark', () => {
  it('renders localized version badge from build-time __APP_VERSION__ and switches between title and in-world corners', async () => {
    const mounted = mountVersionBadge({ inWorld: false })
    const badge = mounted.host.querySelector('[data-testid="app-version-badge"]')
    expect(badge).not.toBeNull()
    expect(badge?.textContent?.trim()).toMatch(/^Phiên bản v0\.1\.0/)
    expect(badge?.classList.contains('is-in-world')).toBe(false)

    mounted.state.inWorld = true
    mounted.i18n.global.locale.value = 'en'
    await nextTick()

    expect(badge?.classList.contains('is-in-world')).toBe(true)
    expect(badge?.textContent?.trim()).toMatch(/^Version v0\.1\.0/)
    mounted.unmount()
  })

  it('honors explicit versionOverride when provided', () => {
    const mounted = mountVersionBadge({ versionOverride: '0.2.0 (h7)' }, 'vi')
    const badge = mounted.host.querySelector('[data-testid="app-version-badge"]')
    expect(badge?.textContent?.trim()).toBe('Phiên bản v0.2.0 (h7)')
    mounted.unmount()
  })
})
