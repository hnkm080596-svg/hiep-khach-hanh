// Shared Playwright helper to pass Scene 01 Auth Entry and Scene 01B Character Creation cleanly.

import { expect, type Page } from '@playwright/test'

export async function enterWorldFromAuth(page: Page): Promise<void> {
  const playBtn = page.locator(
    '[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]',
  )
  await expect(playBtn).toBeVisible({ timeout: 15_000 })
  await expect(playBtn).toBeEnabled({ timeout: 15_000 })
  await playBtn.click()

  const nextTarget = page.locator(
    '[data-testid="btn-confirm-character-creation"], [data-testid="phaser-host"]',
  )
  await expect(nextTarget.first()).toBeVisible({ timeout: 20_000 })
  const confirmCreationBtn = page.locator('[data-testid="btn-confirm-character-creation"]')
  if ((await confirmCreationBtn.count()) > 0 && (await confirmCreationBtn.isVisible())) {
    await expect(confirmCreationBtn).toBeEnabled({ timeout: 10_000 })
    await confirmCreationBtn.click()
    const boundary = page.getByTestId('error-boundary-message')
    const dock = page.getByTestId('home-dock-master-toggle')
    await expect(boundary.or(dock).first()).toBeVisible({ timeout: 90_000 })
    await expect(boundary).toBeHidden()
    await expect(dock).toBeVisible()
  }
}
