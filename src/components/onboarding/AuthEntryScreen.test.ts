// Component tests for Scene 01 AuthEntryScreen (Wuxia wordmark, 5 actions, Login/Register
// drawer, Settings drawer, Exit confirmation, Resume Continue vs Play Now, and Music toggle).

// @vitest-environment jsdom
import { createApp, defineComponent, h } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import viLocale from '@/locales/vi.json'
import enLocale from '@/locales/en.json'
import { clearLocalAuthSession, MockAuthService } from '@/services/auth/MockAuthService'
import type { AuthSession } from '@/services/auth/AuthService'
import AuthEntryScreen from './AuthEntryScreen.vue'

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15))
}

function mountAuthScreen(options: { onAuthenticated?: (session: AuthSession) => void } = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en: enLocale },
  })
  const mockService = new MockAuthService(0)
  const Root = defineComponent({
    render() {
      return h(AuthEntryScreen, {
        service: mockService,
        skipCurtain: true,
        onAuthenticated: options.onAuthenticated,
      })
    },
  })
  const app = createApp(Root)
  app.use(createPinia())
  app.use(i18n)
  app.mount(host)
  return {
    host,
    i18n,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('AuthEntryScreen (Scene 01 - Hiep Khach Hanh)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    clearLocalAuthSession()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
    sessionStorage.clear()
  })

  it('renders Wuxia wordmark, 5 buttons, music badge (no Master Gate), and authenticates Play Now', async () => {
    let authed: AuthSession | null = null
    const mounted = mountAuthScreen({ onAuthenticated: (s) => { authed = s } })
    await flush()

    expect(mounted.host.querySelector('[data-testid="master-gate"]')).toBeNull()
    const wordmark = mounted.host.querySelector<HTMLImageElement>('.login-logo__wordmark')
    expect(wordmark?.getAttribute('alt')).toBe('Hiệp Khách Hành')
    expect(wordmark?.getAttribute('src')).toContain('wordmark-hkh.png')

    const musicBadge = mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-music-badge"]')
    expect(musicBadge?.textContent).toContain('Giang Sơn Hữu Mộng')

    const guestBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-guest-button"]')
    expect(guestBtn?.textContent?.trim()).toBe('Chơi Ngay')
    guestBtn?.click()
    await flush()

    expect(authed).not.toBeNull()
    expect(authed!.mode).toBe('guest')
    mounted.unmount()
  })

  it('shows Continue when local save exists, and supports Login drawer, Settings drawer, and Exit flow', async () => {
    localStorage.setItem('hiep_khach_hanh.save.v1', JSON.stringify({ version: 3, savedAtMs: 1000, slices: {} }))
    let authed: AuthSession | null = null
    const mounted = mountAuthScreen({ onAuthenticated: (s) => { authed = s } })
    await flush()

    const continueBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-continue-button"]')
    expect(continueBtn?.textContent?.trim()).toBe('Tiếp Tục')

    // Open Settings drawer, switch locale to English, and reset local save back to Play Now.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="opening-settings-button"]')?.click()
    await flush()
    expect(mounted.host.querySelector('[data-testid="auth-settings-panel"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-reset-save-btn"]')?.click()
    await flush()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-reset-save-confirm"]')?.click()
    await flush()
    expect(localStorage.getItem('hiep_khach_hanh.save.v1')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="auth-guest-button"]')?.textContent?.trim()).toBe('Chơi Ngay')

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="opening-settings-button"]')?.click()
    await flush()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="settings-locale-en"]')?.click()
    await flush()
    expect(mounted.i18n.global.locale.value).toBe('en')

    // Open Exit drawer -> Confirm -> Return.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="opening-exit-button"]')?.click()
    await flush()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-exit-confirm"]')?.click()
    await flush()
    expect(mounted.host.querySelector('[data-testid="auth-exited"]')).not.toBeNull()
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-exit-return"]')?.click()
    await flush()

    // Open Login drawer and submit credentials.
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="opening-login-button"]')?.click()
    await flush()
    const idInput = mounted.host.querySelector<HTMLInputElement>('[data-testid="auth-input-id"]')!
    const pwInput = mounted.host.querySelector<HTMLInputElement>('[data-testid="auth-input-password"]')!
    idInput.value = 'kieu_phong'
    idInput.dispatchEvent(new Event('input'))
    pwInput.value = 'giangho123'
    pwInput.dispatchEvent(new Event('input'))
    await flush()

    mounted.host.querySelector<HTMLFormElement>('#auth-credential-panel')?.dispatchEvent(new Event('submit'))
    await flush()

    expect(authed).not.toBeNull()
    expect(authed!.loginId).toBe('kieu_phong')
    mounted.unmount()
  })

  it('releases continue button busy lock after emitting authenticated if parent keeps AuthEntryScreen mounted', async () => {
    localStorage.setItem('hiep_khach_hanh.save.v1', JSON.stringify({ version: 3, savedAtMs: 1000, slices: {} }))
    let emittedCount = 0
    const mounted = mountAuthScreen({
      onAuthenticated: () => {
        emittedCount += 1
      },
    })
    await flush()

    const continueBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="auth-continue-button"]')!
    expect(continueBtn).not.toBeNull()
    continueBtn.click()
    await flush()
    expect(emittedCount).toBe(1)

    await new Promise((resolve) => setTimeout(resolve, 75))
    await flush()
    expect(continueBtn.disabled).toBe(false)
    mounted.unmount()
  })
})
