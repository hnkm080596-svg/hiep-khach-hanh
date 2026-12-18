import { expect, test, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { closeHudDrawer, openHudDrawer, waitForWorldReady } from './helpers/hudDockHelper'

async function readHudSimClock(page: Page): Promise<{ tickCount: number; simSeconds: number }> {
  const el = page.getByTestId('hud-sim-clock')
  await expect(el).toBeVisible()
  const rawTicks = await el.getAttribute('data-tick-count')
  const rawSeconds = await el.getAttribute('data-sim-seconds')
  return {
    tickCount: Number(rawTicks ?? '0'),
    simSeconds: Number(rawSeconds ?? '0'),
  }
}

async function assertSimulationTickAdvancing(
  page: Page,
  options: { timeoutMs?: number } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 3000
  const start = await readHudSimClock(page)
  const deadline = Date.now() + timeoutMs
  let latest = start

  while (Date.now() < deadline) {
    latest = await readHudSimClock(page)
    if (latest.tickCount > start.tickCount && latest.simSeconds > start.simSeconds) {
      return
    }
    await page.waitForTimeout(80)
  }

  throw new Error(
    `Simulation tick loop stalled after ${timeoutMs}ms (start=${JSON.stringify(start)}, latest=${JSON.stringify(latest)})`,
  )
}

test('boots Hiep Khach Hanh shell, displays Vietnamese HUD, mounts 3D canvas, and advances simulation ticks', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`)
    }
  })

  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)

  await expect(page).toHaveTitle('Hiệp Khách Hành')
  await expect(page.getByRole('heading', { name: 'Hiệp Khách Hành' })).toBeVisible()
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Hậu Thiên')
  await closeHudDrawer(page)

  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Vô Môn Vô Phái')
  await closeHudDrawer(page)

  const canvas = page.locator('[data-testid="phaser-host"] canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(200)
  expect(box!.height).toBeGreaterThan(150)

  await assertSimulationTickAdvancing(page, { timeoutMs: 3000 })
  expect(errors).toEqual([])
})

test('canary: smoke check fails when simulation tick loop is paused/severed', async ({ page }) => {
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await assertSimulationTickAdvancing(page, { timeoutMs: 3000 })

  await page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: { scene: { pause: (key: string) => void } }
    }
    win.__hkhPhaserGame?.scene.pause('WorldScene')
  })
  await page.waitForTimeout(150)

  await expect(assertSimulationTickAdvancing(page, { timeoutMs: 700 })).rejects.toThrow(
    /stalled/i,
  )
})
