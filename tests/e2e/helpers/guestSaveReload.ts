// Shared Playwright helper for preserving test-mutated Guest localStorage saves
// across page.reload() without WorldViewport's beforeunload/pagehide save flush
// overwriting the mutated envelope before the reloaded document boots.

import type { Page } from '@playwright/test'

export const GUEST_SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const PENDING_GUEST_SAVE_OVERRIDE_KEY = '__hkh_e2e_pending_guest_save_override__'
const installedPages = new WeakSet<Page>()

async function ensurePendingSaveInitScript(page: Page): Promise<void> {
  if (installedPages.has(page)) return
  await page.addInitScript(
    ({ saveKey, pendingKey }: { saveKey: string; pendingKey: string }) => {
      const pending = window.sessionStorage.getItem(pendingKey)
      if (pending !== null) {
        window.localStorage.setItem(saveKey, pending)
        window.sessionStorage.removeItem(pendingKey)
      }
    },
    { saveKey: GUEST_SAVE_STORAGE_KEY, pendingKey: PENDING_GUEST_SAVE_OVERRIDE_KEY },
  )
  installedPages.add(page)
}

/**
 * Stages a serialized Guest save envelope in sessionStorage so the reloaded page
 * restores it into localStorage before app boot (immune to outgoing unload flush),
 * while leaving all subsequent normal page.reload() F5 tests completely untouched.
 */
export async function reloadWithPendingGuestSave(
  page: Page,
  serializedEnvelope: string,
): Promise<void> {
  await ensurePendingSaveInitScript(page)
  await page.evaluate(
    ({ saveKey, pendingKey, payload }) => {
      window.sessionStorage.setItem(pendingKey, payload)
      window.localStorage.setItem(saveKey, payload)
    },
    {
      saveKey: GUEST_SAVE_STORAGE_KEY,
      pendingKey: PENDING_GUEST_SAVE_OVERRIDE_KEY,
      payload: serializedEnvelope,
    },
  )
  await page.reload()
}
