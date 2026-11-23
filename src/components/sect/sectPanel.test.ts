// @vitest-environment jsdom
import { createApp, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import SectPanel from './SectPanel.vue'

function mountPanel(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

describe('M3 SectPanel UI', () => {
  it('mounts sectless enrollment card with branch selectors, trials, and active sect duties + 2-step betrayal confirm', async () => {
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const onAction = vi.fn()

    const mountedSectless = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      onAction,
    })

    expect(mountedSectless.host.querySelector('[data-testid="sect-enroll-view"]')).not.toBeNull()
    expect(mountedSectless.host.querySelector('[data-testid="sect-card-thieu_lam"]')).not.toBeNull()
    expect(
      mountedSectless.host.querySelector('[data-testid="btn-branch-thieu_lam-xuat_gia"]'),
    ).not.toBeNull()
    expect(
      mountedSectless.host.querySelector('[data-testid="btn-branch-thieu_lam-tuc_gia"]'),
    ).not.toBeNull()

    mountedSectless.host
      .querySelector<HTMLButtonElement>('[data-testid="btn-trial-thieu_lam"]')
      ?.click()
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'advance_trial', sectId: 'thieu_lam' }),
    )
    mountedSectless.unmount()

    coordinator.advanceSectTrial('thieu_lam', 3, 'tuc_gia')
    const enrolled = coordinator.enrollSect('thieu_lam', 'tuc_gia', 'shaolin_nhien_moc_tu_bi')
    expect(enrolled.ok).toBe(true)

    const onActiveAction = vi.fn()
    const mountedActive = mountPanel(SectPanel, {
      sectSnapshot: coordinator.getSectStateSnapshot(),
      progression: coordinator.getDetachedSlices().progression,
      onAction: onActiveAction,
    })

    expect(mountedActive.host.querySelector('[data-testid="sect-active-view"]')).not.toBeNull()
    expect(
      mountedActive.host.querySelector('[data-testid="btn-duty-convert-xuat-gia"]'),
    ).not.toBeNull()
    expect(mountedActive.host.querySelector('[data-testid="sect-betray-confirm"]')).toBeNull()

    mountedActive.host
      .querySelector<HTMLButtonElement>('[data-testid="btn-sect-betray-open"]')
      ?.click()
    await Promise.resolve()
    expect(mountedActive.host.querySelector('[data-testid="sect-betray-confirm"]')).not.toBeNull()

    mountedActive.host
      .querySelector<HTMLButtonElement>('[data-testid="btn-sect-betray-confirm"]')
      ?.click()
    expect(onActiveAction).toHaveBeenCalledWith({ kind: 'betray_sect', reason: 'voluntary' })
    mountedActive.unmount()
  })
})
