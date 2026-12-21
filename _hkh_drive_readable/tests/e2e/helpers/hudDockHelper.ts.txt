// Shared Playwright E2E helper for Concept B HUD readiness, L-Shape Dock drawers, currency reads, and settings return-to-title.
import { expect, type Page } from '@playwright/test'

export type HudDrawerId =
  | 'progression'
  | 'realm'
  | 'body'
  | 'heart_methods'
  | 'martial_arts'
  | 'equipment'
  | 'sect'
  | 'jianghu_chronicle'
  | 'dungeon_bestiary'

export async function waitForWorldReady(page: Page, timeoutMs = 45_000): Promise<void> {
  await expect(page.getByTestId('home-dock-master-toggle')).toBeVisible({ timeout: timeoutMs })
  await expect(page.getByTestId('world-boot-cover')).toHaveCount(0, { timeout: timeoutMs })
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: timeoutMs })
  await expect(page.getByTestId('world-combat-bottom-cluster')).toBeVisible({ timeout: timeoutMs })
  await expect(page.getByTestId('hud-zone')).toBeVisible({ timeout: timeoutMs })
}

export async function readHeaderCurrency(
  page: Page,
  kind: 'silver' | 'insight' | 'combat-exp',
): Promise<number> {
  const el = page.getByTestId(`hud-currency-${kind}`)
  await expect(el).toBeVisible({ timeout: 10_000 })
  const txt = (await el.innerText()).replace(/[^\d]/g, '')
  return txt ? Number(txt) : 0
}

export async function saveProgressViaSettings(page: Page): Promise<void> {
  const drawer = page.getByTestId('settings-drawer')
  if (!(await drawer.isVisible())) {
    await page.getByTestId('btn-open-settings').click()
    await expect(drawer).toBeVisible({ timeout: 5_000 })
  }
  await page.getByTestId('settings-tab-system').click()
  const saveBtn = page.getByTestId('settings-save-now')
  await expect(saveBtn).toBeVisible({ timeout: 5_000 })
  await saveBtn.click()
  await page.getByTestId('wx-modal-close').click()
  await expect(drawer).toBeHidden({ timeout: 5_000 })
}

export async function returnToTitleViaSettings(page: Page): Promise<void> {
  await page.getByTestId('btn-open-settings').click()
  await expect(page.getByTestId('settings-drawer')).toBeVisible({ timeout: 5_000 })
  await page.getByTestId('settings-tab-system').click()
  const retBtn = page.getByTestId('settings-return-title')
  await expect(retBtn).toBeVisible({ timeout: 5_000 })
  await retBtn.click()
  await expect(page.getByTestId('wx-confirm-accept')).toBeVisible({ timeout: 5_000 })
  await page.getByTestId('wx-confirm-accept').click()
}

export async function ensureLShapeDockExpanded(page: Page): Promise<void> {
  const toggle = page.getByTestId('home-dock-master-toggle')
  await expect(toggle).toBeVisible({ timeout: 10_000 })
  const expanded = await toggle.getAttribute('aria-expanded')
  if (expanded !== 'true') {
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await page.waitForTimeout(320)
  }
}

export async function openHudDrawer(page: Page, drawerId: HudDrawerId): Promise<void> {
  await ensureLShapeDockExpanded(page)
  const btn = page.getByTestId(`btn-drawer-${drawerId}`)
  await expect(btn).toBeVisible({ timeout: 10_000 })
  await btn.click()
}

export async function closeHudDrawer(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  })
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('m2-drawer-host')).toBeHidden({ timeout: 5_000 })
}
