import { expect, test, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, readHeaderCurrency, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  interactVanTeDaoSpotWithE,
  readWorldSceneDiag,
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  travelRelayFromMainland,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'

interface SavedEnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    clock: {
      lastSavedWallMs: number
      lastSettledAtMs: number
      totalPlaySeconds: number
    }
    player: {
      realmId: string
      insightCurrent: number
      totalInsightGained: number
      combatExp: number
      staminaLastRefillMs: number
    }
    world: {
      currentZoneId: string
      position: { x: number; y: number }
    }
    combat: {
      autoCombatEnabled: boolean
    }
    progression?: {
      selectedTalentIds?: string[]
    }
  }
}

async function readSimClock(page: Page): Promise<{ tickCount: number; simSeconds: number }> {
  const el = page.getByTestId('hud-sim-clock')
  await expect(el).toBeVisible()
  return {
    tickCount: Number((await el.getAttribute('data-tick-count')) ?? '0'),
    simSeconds: Number((await el.getAttribute('data-sim-seconds')) ?? '0'),
  }
}

async function readSavedEnvelope(page: Page): Promise<SavedEnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedEnvelopeShape
}

test('M1 vertical slice: boot, Van Te Dao ferry, enemy patrol, WASD move, [G] auto-combat & 2-slot HUD, save/reload parity, and offline settlement modal', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const errors: string[] = []
  const failedAssetRequests: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`)
    }
  })
  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText ?? 'unknown'
    if (req.url().includes('/assets/') && errText !== 'net::ERR_ABORTED') {
      failedAssetRequests.push(`requestfailed ${req.url()}: ${errText}`)
    }
  })
  page.on('response', (res) => {
    if (res.url().includes('/assets/') && res.status() >= 400) {
      failedAssetRequests.push(`HTTP ${res.status()} ${res.url()}`)
    }
  })

  await page.goto('/')
  await enterWorldFromAuth(page)

  // 1. Boot in Van Te Dao & live simulation ticks, then take ferry to Thach Khe Thon.
  await waitForWorldReady(page, 45_000)
  await expect(page).toHaveTitle('Hiệp Khách Hành')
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

  const t0 = await readSimClock(page)
  await expect
    .poll(async () => (await readSimClock(page)).tickCount, { timeout: 6_000 })
    .toBeGreaterThan(t0.tickCount)
  const t1 = await readSimClock(page)
  expect(t1.tickCount).toBeGreaterThan(t0.tickCount)
  expect(t1.simSeconds).toBeGreaterThan(t0.simSeconds)

  await travelFromVanTeDaoToThachKhe(page)

  // Verify Thanh Phong Thon Original HD-2D textures (shared song-ming bank), water, glow, and direct 3D cel-anime actors load cleanly.
  await expect
    .poll(
      async () => {
        const diag = await readWorldSceneDiag(page)
        const protoTexCount = diag.textureKeys.filter((k) =>
          k.startsWith('ws3d:zone:thanh_phong_thon:'),
        ).length
        return (
          protoTexCount >= 2 &&
          diag.is3dCelActive &&
          diag.hasWaterSurface &&
          diag.glowLightCount > 0 &&
          diag.placedDepthCount >= 100 &&
          (diag.loadedCelPackIds.includes('mob_moc_nhan_za001') ||
            diag.textureKeys.some((k) => k.startsWith('wuxia_sprite:mob_moc_nhan_za001:')))
        )
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  const bootDiag = await readWorldSceneDiag(page)
  const protoTexCount = bootDiag.textureKeys.filter((k) =>
    k.startsWith('ws3d:zone:thanh_phong_thon:'),
  ).length
  expect(protoTexCount).toBeGreaterThanOrEqual(2)
  expect(protoTexCount).toBeLessThanOrEqual(80)
  expect(bootDiag.is3dCelActive).toBe(true)
  expect(bootDiag.hasWaterSurface).toBe(true)
  expect(bootDiag.glowLightCount).toBeGreaterThan(0)
  expect(bootDiag.placedDepthCount).toBeGreaterThanOrEqual(100)
  expect(
    bootDiag.loadedCelPackIds.includes('mob_moc_nhan_za001') ||
      bootDiag.textureKeys.some((k) => k.startsWith('wuxia_sprite:mob_moc_nhan_za001:')),
  ).toBe(true)
  expect(bootDiag.textureKeys.some((k) => k.includes('prop_tieu_xa'))).toBe(false)
  expect(bootDiag.textureKeys.some((k) => k.includes('dong_nhan'))).toBe(false)
  expect(bootDiag.playerPos).not.toBeNull()
  expect(bootDiag.heroGroundY).toBeLessThan(0.15)
  const startPlayerPos = bootDiag.playerPos!

  if (process.env.CAPTURE_M1_SCREENSHOT === '1') {
    await page.waitForTimeout(350)
    await page.screenshot({
      path: 'test-results/m1-live-thanh-phong-raw.png',
    })
  }

  // 2. Verify enemy patrol movement in Thanh Phong Thon.
  const enemiesBefore = bootDiag.enemies
  expect(Object.keys(enemiesBefore).length).toBeGreaterThanOrEqual(3)
  await page.waitForTimeout(1400)
  const enemiesAfter = (await readWorldSceneDiag(page)).enemies
  const anyEnemyMoved = Object.keys(enemiesBefore).some((id) => {
    const a = enemiesBefore[id]
    const b = enemiesAfter[id]
    return Boolean(a && b && (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1))
  })
  expect(anyEnemyMoved).toBe(true)

  // 3. WASD across bridge + east lane to carved NE 3D stair-climb elevation proof (0.0m -> >=1.75m) + Save.
  await walkWithWasdToPoint(page, 2162, 1020, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 2420, 825, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 2540, 765, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3080, 765, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3100, 910, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3240, 960, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3634, 960, { stopRadius: 24 })
  await page.keyboard.down('KeyW')
  try {
    await expect
      .poll(async () => (await readWorldSceneDiag(page)).heroGroundY, { timeout: 12_000 })
      .toBeGreaterThanOrEqual(1.75)
  } finally {
    await page.keyboard.up('KeyW')
  }

  // Step down via NE 3D stairs back to village road elevation before engaging east bandit trailhead.
  await page.keyboard.down('KeyS')
  try {
    await expect
      .poll(async () => (await readWorldSceneDiag(page)).heroGroundY, { timeout: 12_000 })
      .toBeLessThan(0.15)
  } finally {
    await page.keyboard.up('KeyS')
  }

  await page.keyboard.down('KeyA')
  try {
    await page.waitForTimeout(600)
  } finally {
    await page.keyboard.up('KeyA')
  }

  await saveProgressViaSettings(page)
  const movedSave = await readSavedEnvelope(page)
  expect(movedSave.version).toBe(3)
  expect(
    Math.hypot(
      movedSave.slices.world.position.x - startPlayerPos.x,
      movedSave.slices.world.position.y - startPlayerPos.y,
    ),
  ).toBeGreaterThan(5)

  // 4. Walk from east stair foot to bandit trailhead & enable auto-combat via [G] to engage Son Tac scouts & verify Wave 2/v3.3 diamond HUD skillbar.
  await walkWithWasdToPoint(page, 3384, 936, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3288, 1056, { stopRadius: 24 })
  await walkWithWasdToPoint(page, 3294, 1255, { stopRadius: 28 })
  await toggleAutoCombatWithKeyG(page, true)
  await expect(page.getByTestId('hud-target-frame')).toBeVisible({ timeout: 12_000 })

  // Wait until player closes range and enters combat, verify vo_gia starter [1] Kiem Phap Co Ban unlocked, locked [3] Than Phap, retired [2]/[4], and hidden [Q] parry without intrinsic parry skill.
  await expect(page.getByTestId('hud-combat-vitals')).toContainText(/Đang Giao Chiến|Mục Tiêu/)
  await expect(page.getByTestId('skill-slot-auto')).toHaveAttribute('data-locked', 'false')
  await expect(page.getByTestId('skill-slot-auto')).toContainText('Kiếm Pháp Cơ Bản')
  await expect(page.getByTestId('parry-diamond-wrap')).toHaveCount(0)
  await expect(page.getByTestId('skill-slot-parry')).toHaveCount(0)
  await expect(page.getByTestId('skill-slot-special')).toHaveCount(0)
  await expect(page.getByTestId('skill-slot-agile')).toHaveAttribute('data-locked', 'true')
  await expect(page.getByTestId('skill-slot-ultimate')).toHaveCount(0)
  await expect(page.getByTestId('hud-dash-indicator')).toHaveCount(0)
  await expect(page.getByTestId('hud-currency-combat-exp')).toBeVisible()
  await page.waitForTimeout(1800)

  // Verify clicking [1] Auto cleanly toggles auto-attack off and back on so hero engages and defeats Son Tac pack.
  await page.getByTestId('skill-slot-auto').click()
  await expect(page.getByTestId('skill-slot-auto')).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('skill-slot-auto').click()
  await expect(page.getByTestId('skill-slot-auto')).toHaveAttribute('aria-pressed', 'true')

  // Let combat finish defeating at least one Son Tac pack for bounded combatExp > 0.
  await expect
    .poll(async () => readHeaderCurrency(page, 'combat-exp'), { timeout: 25_000 })
    .toBeGreaterThan(0)

  // Verify rest toggle ('rest' pose / UI badge) inside Thanh Phong safe sanctuary: disable auto-combat via [G],
  // walk west into safe village bounds (x <= 2999), and respawn at village sanctuary if a second scout downs the hero mid-retreat.
  await toggleAutoCombatWithKeyG(page, false)
  const ensureAliveInSanctuary = async () => {
    const dismiss = page.getByTestId('btn-dismiss-defeat-report')
    if ((await dismiss.count()) > 0 && (await dismiss.isVisible())) {
      await dismiss.click()
      await expect(dismiss).toBeHidden()
    }
    const respawn = page.getByTestId('btn-respawn')
    if ((await respawn.count()) > 0 && (await respawn.isVisible())) {
      await respawn.click()
      await expect(respawn).toBeHidden()
      await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo', { timeout: 45_000 })
      await expect(page.getByTestId('hud-combat-vitals')).not.toContainText(/(?:^|\s)0\s*\//, {
        timeout: 20_000,
      })
      await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, {
        timeout: 60_000,
      })
      return true
    }
    return false
  }
  if (!(await ensureAliveInSanctuary())) {
    await walkWithWasdToPoint(page, 3288, 1056, { stopRadius: 24, timeoutMs: 8_000 }).catch(() => undefined)
    await walkWithWasdToPoint(page, 3240, 960, { stopRadius: 24, timeoutMs: 6_000 }).catch(() => undefined)
    await walkWithWasdToPoint(page, 3100, 910, { stopRadius: 24, timeoutMs: 6_000 }).catch(() => undefined)
    await walkWithWasdToPoint(page, 3080, 765, { stopRadius: 24, timeoutMs: 6_000 }).catch(() => undefined)
    await walkWithWasdToPoint(page, 2540, 765, { stopRadius: 28, timeoutMs: 8_000 }).catch(() => undefined)
    await ensureAliveInSanctuary()
  }
  await page.getByTestId('btn-toggle-rest').click()
  await expect(page.getByTestId('btn-toggle-rest')).toHaveClass(/is-active/)
  await page.getByTestId('btn-toggle-rest').click()
  await expect(page.getByTestId('btn-toggle-rest')).not.toHaveClass(/is-active/)

  // 5. Save v1 -> Reload -> State parity check.
  await saveProgressViaSettings(page)
  const beforeReload = await readSavedEnvelope(page)
  expect(beforeReload.slices.player.combatExp).toBeGreaterThan(0)

  const expectedReloadZoneTitle =
    beforeReload.slices.world.currentZoneId === 'tieu_vien_gia_vien' ? 'Vân Tê Đảo' : 'Thạch Khê Thôn'
  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText(expectedReloadZoneTitle)
  await expect
    .poll(async () => readHeaderCurrency(page, 'combat-exp'), { timeout: 10_000 })
    .toBe(Math.floor(beforeReload.slices.player.combatExp))

  await saveProgressViaSettings(page)
  const afterReload = await readSavedEnvelope(page)
  expect(afterReload.slices.player.combatExp).toBe(beforeReload.slices.player.combatExp)
  expect(afterReload.slices.world.currentZoneId).toBe(beforeReload.slices.world.currentZoneId)

  if (afterReload.slices.world.currentZoneId !== 'tieu_vien_gia_vien') {
    await travelRelayFromMainland(page, 'relay_town_gia_hung', 'Thủy Vân Trấn', 'town_gia_hung')
    await travelRelayFromMainland(page, 'relay_tieu_vien_gia_vien', 'Vân Tê Đảo', 'tieu_vien_gia_vien')
  }

  // 6. Verify starter Heart Method (co_ban_noi_cong, permanent 0.45/s root Chu Thien), activate 1440s Chu Thien meditation on Van Te Dao via [E], backdate savedAtMs (2h) -> Offline modal -> Idempotent reload.
  await openHudDrawer(page, 'heart_methods')
  await expect(page.getByTestId('xinfa-vanhanh-tab')).toBeVisible()
  await expect(page.getByTestId('tp-tile-co_ban_noi_cong')).toBeVisible()
  await expect(page.getByTestId('tp-slot-main')).toContainText('Cơ Bản Nội Công')
  await closeHudDrawer(page)

  await interactVanTeDaoSpotWithE(page, { x: 2295, y: 1623 }, 'island-station-modal')
  await page.getByTestId('btn-toggle-chu-thien-cultivation').click()
  await expect(page.getByTestId('chu-thien-cultivation-status')).toContainText('Đang Tọa Thiền Chu Thiên')
  await page.getByTestId('btn-close-island-station').click()
  await expect(page.getByTestId('island-station-modal')).toHaveCount(0)
  await saveProgressViaSettings(page)
  const beforeBackdateSave = await readSavedEnvelope(page)

  // co_ban_noi_cong 100% Main Chu Thien = 0.07/s scaled by Ngo Tinh (+0.5%/pt) -> 2h (7200s) >= 504 insight.
  const backdateInsightBefore = beforeBackdateSave.slices.player.insightCurrent
  const expectedOfflineGainBase = 7200 * 0.07
  const expectedOfflinePrefix = /\+5[0-5]\d\.\d/
  const expectedMinInsight = backdateInsightBefore + Math.floor(expectedOfflineGainBase)
  const expectedMaxInsight = backdateInsightBefore + Math.ceil(expectedOfflineGainBase * 1.25) + 100

  const backdatedSave = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before backdate')
    const parsed = JSON.parse(raw) as SavedEnvelopeShape
    const twoHoursMs = 2 * 3600 * 1000
    parsed.savedAtMs = Math.max(0, parsed.savedAtMs - twoHoursMs)
    parsed.slices.clock.lastSavedWallMs = parsed.savedAtMs
    parsed.slices.clock.lastSettledAtMs = parsed.savedAtMs
    parsed.slices.player.staminaLastRefillMs = parsed.savedAtMs
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)

  await reloadWithPendingGuestSave(page, backdatedSave)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)

  const offlineModal = page.getByTestId('offline-report-modal')
  await expect(offlineModal).toBeVisible()
  await expect(offlineModal).toContainText('Thu Hoạch Ngoại Tuyến')
  await expect(offlineModal).toContainText('2 giờ')
  await expect(offlineModal).toContainText(expectedOfflinePrefix)
  await expect(offlineModal).toContainText('Đại Chu Thiên')
  await expect(offlineModal).not.toContainText('Tăng Ngũ Căn')

  await page.getByTestId('btn-dismiss-offline').click()
  await expect(offlineModal).toHaveCount(0)

  const settledInsight = await readHeaderCurrency(page, 'insight')
  expect(settledInsight).toBeGreaterThanOrEqual(expectedMinInsight)
  expect(settledInsight).toBeLessThan(expectedMaxInsight)

  // Save and reload immediately to confirm offline settlement modal does not re-open and is idempotent.
  await saveProgressViaSettings(page)
  const beforeIdempotentReload = await readSavedEnvelope(page)
  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await saveProgressViaSettings(page)
  const afterIdempotentReload = await readSavedEnvelope(page)
  const deltaInsight =
    afterIdempotentReload.slices.player.insightCurrent -
    beforeIdempotentReload.slices.player.insightCurrent
  expect(deltaInsight).toBeGreaterThanOrEqual(0)
  expect(deltaInsight).toBeLessThan(10)
  expect(await readHeaderCurrency(page, 'insight')).toBe(
    Math.floor(afterIdempotentReload.slices.player.insightCurrent),
  )

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
