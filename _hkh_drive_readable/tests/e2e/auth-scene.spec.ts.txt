import { expect, test, type Page } from '@playwright/test'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, returnToTitleViaSettings, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import { blurFocusedWorldUi, openMerchantCommerceHallViaNpc, sailFromVanTeDaoToThuyVan } from './helpers/qcbhWorldActions'

async function installWebglTracker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as {
      __hkhWebglCanvases: HTMLCanvasElement[]
    }
    win.__hkhWebglCanvases = []
    const origGetContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      attrs?: unknown,
    ) {
      const ctx = origGetContext.call(this, type as '2d', attrs as CanvasRenderingContext2DSettings)
      if ((type === 'webgl' || type === 'webgl2') && ctx && !win.__hkhWebglCanvases.includes(this)) {
        win.__hkhWebglCanvases.push(this)
      }
      return ctx
    } as typeof HTMLCanvasElement.prototype.getContext
  })
}

async function armSyncCanvasObserver(page: Page): Promise<void> {
  await page.evaluate(() => {
    const win = window as unknown as { __hkhSyncCanvasPixels: number[] | null }
    win.__hkhSyncCanvasPixels = null
    const obs = new MutationObserver(() => {
      const list = Array.from(
        document.querySelectorAll<HTMLCanvasElement>('[data-testid="char-creation-preview"] canvas'),
      )
      if (list.length >= 1 && win.__hkhSyncCanvasPixels === null) {
        win.__hkhSyncCanvasPixels = list.map((c) => {
          const ctx = c.getContext('2d')
          if (!ctx || c.width === 0 || c.height === 0) return 0
          const data = ctx.getImageData(0, 0, c.width, c.height).data
          let opaque = 0
          for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 16) opaque += 1
          return opaque
        })
        obs.disconnect()
      }
    })
    obs.observe(document.body, { childList: true, subtree: true })
  })
}

async function readPreviewOpaqueCounts(page: Page): Promise<number[]> {
  return page.evaluate(() =>
    Array.from(
      document.querySelectorAll<HTMLCanvasElement>('[data-testid="char-creation-preview"] canvas'),
    ).map((c) => {
      const ctx = c.getContext('2d')
      if (!ctx || c.width === 0 || c.height === 0) return 0
      const data = ctx.getImageData(0, 0, c.width, c.height).data
      let opaque = 0
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 16) opaque += 1
      return opaque
    }),
  )
}

async function readWebglContextCount(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __hkhWebglCanvases: HTMLCanvasElement[] }).__hkhWebglCanvases.length,
  )
}

test('renders Wuxia Auth Scene (Hiep Khach Hanh), flows into Character Creation, enters WorldViewport, and returns to Title', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  await installWebglTracker(page)
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })

  await page.goto('/')
  await expect(page).toHaveTitle('Hiệp Khách Hành')
  await expect(page.getByTestId('auth-screen')).toBeVisible()

  const loginBtn = page.getByTestId('opening-login-button')
  await expect(loginBtn).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('opening-register-button')).toBeVisible()
  await expect(page.getByTestId('auth-guest-button')).toBeVisible()
  await expect(page.getByTestId('opening-settings-button')).toBeVisible()
  await expect(page.getByTestId('opening-exit-button')).toBeVisible()
  await expect(page.getByTestId('auth-music-badge')).toContainText('Giang Sơn Hữu Mộng')
  await expect(page.getByTestId('master-gate')).toHaveCount(0)

  await page.getByTestId('opening-settings-button').click()
  await expect(page.getByTestId('auth-settings-panel')).toBeVisible()
  await loginBtn.click()
  await expect(page.getByTestId('auth-input-id')).toBeVisible()

  await page.getByTestId('auth-input-id').fill('hiep_khach_01')
  await page.getByTestId('auth-input-password').fill('wuxia2026')
  await page.getByTestId('auth-submit-button').click()

  await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-testid^="btn-weapon-"]')).toHaveCount(0)

  // Verify Wave 36 Character Creation: 6 Xuat Than origins, zero wardrobe/fate/stage text clutter.
  await expect(page.getByTestId('origin-fate-card')).toBeVisible()
  await expect(page.locator('[data-testid^="btn-origin-"]')).toHaveCount(6)
  await expect(page.locator('[data-testid^="btn-hair-"]')).toHaveCount(0)
  await expect(page.locator('[data-testid^="btn-outfit-"]')).toHaveCount(0)
  await expect(page.getByTestId('btn-reroll-fate')).toHaveCount(0)
  await expect(page.getByTestId('creation-wuxing-value')).toHaveCount(0)
  await expect(page.getByTestId('creation-fuyuan-value')).toHaveCount(0)
  await expect(page.locator('.card-corner-seal')).toHaveCount(0)
  await expect(page.locator('.card-banner')).toHaveCount(0)
  await expect(page.locator('.stage-caption')).toHaveCount(0)
  await expect(page.getByTestId('btn-origin-vo_gia')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('selected-origin-heart-method')).toContainText('Cơ Bản Nội Công')
  await expect(page.getByTestId('selected-origin-basic-skill')).toContainText('Kiếm Pháp Cơ Bản')
  await page.getByTestId('btn-origin-thuong_gia').click()
  await expect(page.getByTestId('btn-origin-thuong_gia')).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('selected-origin-passive')).toBeVisible()
  await expect(page.getByTestId('selected-origin-basic-skill')).toContainText('Côn Pháp Cơ Bản')
  await page.getByTestId('btn-origin-vo_gia').click()
  await expect(page.getByTestId('btn-origin-vo_gia')).toHaveAttribute('aria-checked', 'true')

  await page.getByTestId('input-char-name').fill('Mộ Trường Ca')

  const webglBeforeWorld = await readWebglContextCount(page)
  expect(webglBeforeWorld).toBe(1)
  await page.getByTestId('btn-confirm-character-creation').click()

  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Hậu Thiên')
  await closeHudDrawer(page)
  await expect(page.getByTestId('hud-combat-vitals')).toContainText('Mộ Trường Ca')
  await expect(page.getByTestId('skill-slot-auto')).toContainText('Kiếm Pháp Cơ Bản')
  await expect(page.getByTestId('parry-diamond-wrap')).toHaveCount(0)
  await expect(page.getByTestId('skill-slot-parry')).toHaveCount(0)

  // Wait for Ws3dWorldHost canvas to mount and confirm no leaked preview WebGL context was resurrected.
  await expect(page.locator('[data-testid="phaser-host"] canvas')).toBeVisible({ timeout: 30_000 })
  expect(await readWebglContextCount(page)).toBe(2)

  // Return to title screen cleanly via ConfirmModal and verify saved resume button appears without creation re-preload.
  const returnRequests: string[] = []
  const reqListener = (req: { url: () => string }) => {
    if (req.url().includes('/assets/')) returnRequests.push(req.url())
  }
  page.on('request', reqListener)
  await returnToTitleViaSettings(page)
  await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('auth-continue-button')).toBeVisible({ timeout: 15_000 })
  page.off('request', reqListener)

  expect(
    returnRequests.filter(
      (u) => u.includes('creation-v4') || u.includes('trial-creation-panel') || u.includes('vo_mon_nu_dd001'),
    ),
  ).toEqual([])
  expect(await readWebglContextCount(page)).toBe(2)

  // Returning player F5 reload must skip Character Creation preload completely on boot curtain.
  const reloadRequests: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/assets/')) reloadRequests.push(req.url())
  })
  await page.reload()
  await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId('auth-continue-button')).toBeVisible({ timeout: 15_000 })
  expect(await readWebglContextCount(page)).toBe(0)
  expect(
    reloadRequests.filter(
      (u) =>
        u.includes('creation-v4') ||
        u.includes('trial-creation-panel') ||
        u.includes('vo_mon_nam_ba026') ||
        u.includes('vo_mon_nu_dd001') ||
        u.includes('/assets/ws3d/rig2d/'),
    ),
  ).toEqual([])

  // Reset Save -> Enter Character Creation recovers cleanly with both canvases painted.
  await page.getByTestId('opening-settings-button').click()
  await expect(page.getByTestId('auth-settings-panel')).toBeVisible()
  await page.getByTestId('auth-reset-save-btn').click()
  await page.getByTestId('auth-reset-save-confirm').click()
  await expect(page.getByTestId('auth-guest-button')).toBeVisible()
  await page.getByTestId('auth-guest-button').click()
  await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(async () => {
      const counts = await readPreviewOpaqueCounts(page)
      return counts.length === 1 && counts[0]! > 500
    }, { timeout: 10_000 })
    .toBe(true)

  expect(errors).toEqual([])
})

test('preloads Character Creation during boot, paints frame-0 synchronously across Back roundtrips, debounces hover sweep, and recovers from WebGL context loss', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  const failedAssets: string[] = []
  const requestedAssets: string[] = []

  await installWebglTracker(page)
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('request', (req) => {
    if (req.url().includes('/assets/')) requestedAssets.push(req.url())
  })
  page.on('response', (res) => {
    if (res.url().includes('/assets/') && res.status() >= 400) {
      failedAssets.push(`HTTP ${res.status()} ${res.url()}`)
    }
  })

  await page.goto('/')
  await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 20_000 })
  const guestBtn = page.getByTestId('auth-guest-button')
  await expect(guestBtn).toBeVisible()
  await expect(guestBtn).toBeEnabled()

  const countMatches = (needle: string): number => requestedAssets.filter((u) => u.includes(needle)).length
  expect(countMatches('/assets/ws3d/rig2d/manifest.json')).toBe(1)
  expect(countMatches('sheets/hero_mortal_auth.sheet.json')).toBe(1)
  expect(countMatches('atlases/sheets/hero_mortal_auth_p0.png')).toBe(1)
  expect(countMatches('atlases/sheets/hero_mortal_auth_p1.png')).toBe(1)
  expect(countMatches('.glb')).toBe(0)
  expect(countMatches('trial-creation-panel-v2.png')).toBeGreaterThanOrEqual(1)
  expect(countMatches('bg_card_active_shan_shui.jpg')).toBeGreaterThanOrEqual(1)
  expect(countMatches('UTM-Ong-Do-Gia-Regular.woff2')).toBe(1)
  expect(countMatches('source-serif-4/regular.woff2')).toBeGreaterThanOrEqual(1)
  expect(countMatches('source-serif-4/bold.woff2')).toBeGreaterThanOrEqual(1)
  const loadedFontFaces = await page.evaluate(() =>
    Array.from(document.fonts)
      .filter((face) => face.status === 'loaded')
      .map((face) => `${face.family.replace(/^['"]|['"]$/g, '')}:${face.weight}`),
  )
  expect(loadedFontFaces).toEqual(
    expect.arrayContaining(['UTM OngDoGia:400', 'PC Paper Serif:400 600', 'PC Paper Serif:700 900']),
  )
  expect(await readWebglContextCount(page)).toBe(1)

  const preClickRig2dCount =
    countMatches('sheets/hero_mortal_auth.sheet.json') +
    countMatches('atlases/sheets/hero_mortal_auth_p0.png') +
    countMatches('atlases/sheets/hero_mortal_auth_p1.png')

  // Visit #1: immediate transition, zero Suspense flash, synchronous frame-0 paint on single Pham Nhan showcase.
  await armSyncCanvasObserver(page)
  const t0 = Date.now()
  await guestBtn.click()
  await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 5_000 })
  expect(Date.now() - t0).toBeLessThan(2000)
  await expect(page.getByTestId('loading-screen')).toHaveCount(0)
  await expect(page.getByTestId('btn-gender-male')).toHaveCount(0)
  await expect(page.getByTestId('btn-gender-female')).toHaveCount(0)
  await expect(page.getByTestId('hero-mortal-showcase')).toBeVisible()

  const syncPixelsVisit1 = await page.evaluate(
    () => (window as unknown as { __hkhSyncCanvasPixels: number[] | null }).__hkhSyncCanvasPixels,
  )
  expect(syncPixelsVisit1).not.toBeNull()
  expect(syncPixelsVisit1![0]!).toBeGreaterThan(500)

  // Rapid sweep across all 6 Origin cards must NOT trigger extra Rig2D downloads.
  const modBeforeSweep = requestedAssets.filter((u) => u.includes('/assets/ws3d/rig2d/')).length
  const originBtns = page.locator('[data-testid^="btn-origin-"]')
  const originCount = await originBtns.count()
  for (let i = 0; i < originCount; i += 1) {
    const box = await originBtns.nth(i).boundingBox()
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.waitForTimeout(20)
    }
  }
  await page.mouse.move(5, 5)
  await page.waitForTimeout(180)
  const modAfterSweep = requestedAssets.filter((u) => u.includes('/assets/ws3d/rig2d/')).length
  expect(modAfterSweep - modBeforeSweep).toBe(0)

  // Visit #2 after Back -> Re-enter must ALSO paint synchronously on frame 0 with 0 re-downloads and 0 extra WebGL contexts.
  await page.getByTestId('btn-back-character-creation').click()
  await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 15_000 })
  await armSyncCanvasObserver(page)
  await page.getByTestId('auth-guest-button').click()
  await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 5_000 })

  const syncPixelsVisit2 = await page.evaluate(
    () => (window as unknown as { __hkhSyncCanvasPixels: number[] | null }).__hkhSyncCanvasPixels,
  )
  expect(syncPixelsVisit2).not.toBeNull()
  expect(syncPixelsVisit2![0]!).toBeGreaterThan(500)
  expect(await readWebglContextCount(page)).toBe(1)

  const postClickRig2dCount =
    countMatches('sheets/hero_mortal_auth.sheet.json') +
    countMatches('atlases/sheets/hero_mortal_auth_p0.png') +
    countMatches('atlases/sheets/hero_mortal_auth_p1.png')
  expect(postClickRig2dCount).toBe(preClickRig2dCount)
  expect(countMatches('.glb')).toBe(0)

  // Real GPU context loss recovers cleanly with bounded +1 context and non-blank canvas.
  await page.evaluate(() => {
    const win = window as unknown as { __hkhWebglCanvases: HTMLCanvasElement[] }
    const previewCanvas = win.__hkhWebglCanvases[win.__hkhWebglCanvases.length - 1]
    const gl = previewCanvas?.getContext('webgl2') ?? previewCanvas?.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  })
  await expect.poll(async () => readWebglContextCount(page), { timeout: 5_000 }).toBe(2)
  await page.waitForTimeout(400)
  expect(await readWebglContextCount(page)).toBe(2)
  const countsAfterLoss = await readPreviewOpaqueCounts(page)
  expect(countsAfterLoss[0]!).toBeGreaterThan(500)

  // Switching Origins still works cleanly after WebGL recovery.
  await page.getByTestId('btn-origin-thuong_gia').click()
  await expect(page.getByTestId('btn-origin-thuong_gia')).toHaveAttribute('aria-checked', 'true')
  await page.getByTestId('btn-origin-du_hiep').click()
  await expect(page.getByTestId('btn-origin-du_hiep')).toHaveAttribute('aria-checked', 'true')

  expect(failedAssets).toEqual([])
  expect(errors).toEqual([])
})

test('survives stalled UTM-Ong-Do-Gia web font without hitting safety timeout or re-hanging on Back', async ({
  page,
}) => {
  test.setTimeout(45_000)
  const pageErrors: string[] = []
  const heldRoutes: Array<{ abort: () => Promise<void> }> = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  await page.route('**/UTM-Ong-Do-Gia-Regular.woff2', async (route) => {
    heldRoutes.push(route)
  })

  try {
    const t0 = Date.now()
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 15_000 })
    const bootMs = Date.now() - t0
    expect(bootMs).toBeLessThan(7500)
    expect(heldRoutes.length).toBe(1)

    await page.getByTestId('auth-guest-button').click()
    await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 5_000 })

    // Returning to Auth while the font request is still stalled must not re-wait for the font timeout.
    const tBack = Date.now()
    await page.getByTestId('btn-back-character-creation').click()
    await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 10_000 })
    expect(Date.now() - tBack).toBeLessThan(3200)
    expect(heldRoutes.length).toBe(1)
    expect(pageErrors).toEqual([])
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    for (const route of heldRoutes) {
      await route.abort().catch(() => undefined)
    }
  }
})

test('purchases Tier 1 Mount at Ma Phu in Thuy Van Tran, auto-mounts hero_mortal_auth, toggles via HUD button and [H], and auto-dismounts on rest', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })

  await page.goto('/')
  await expect(page.getByTestId('auth-opening-curtain')).toHaveCount(0, { timeout: 20_000 })
  await page.getByTestId('auth-guest-button').click()
  await expect(page.getByTestId('character-creation-screen')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('btn-confirm-character-creation').click()
  await waitForWorldReady(page, 45_000)

  // Verify hero_mortal_auth is active on foot and KeyH before owning a mount does NOT sabotage future auto-mount.
  await expect(page.getByTestId('btn-toggle-mount')).toHaveCount(0)
  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyH')
  await page.waitForTimeout(150)

  const readMountState = () =>
    page.evaluate(() => {
      const s = (
        window as unknown as {
          __hkhPhaserGame?: {
            scene: {
              getScene: (k: string) => {
                isHeroMounted?: () => boolean
                playerRenderer?: {
                  is3dCelActive?: () => boolean
                  loadedPack?: { packId: string }
                  getHeroActiveAction?: () => string
                }
              } | null
            }
          }
        }
      ).__hkhPhaserGame?.scene.getScene('WorldScene')
      return {
        is3dCelActive: Boolean(s?.playerRenderer?.is3dCelActive?.()),
        packId: s?.playerRenderer?.loadedPack?.packId ?? '',
        mounted: Boolean(s?.isHeroMounted?.()),
        action: s?.playerRenderer?.getHeroActiveAction?.() ?? '',
      }
    })

  await expect.poll(async () => (await readMountState()).is3dCelActive, { timeout: 15_000 }).toBe(true)
  expect((await readMountState()).packId).toBe('hero_mortal_auth')
  expect((await readMountState()).mounted).toBe(false)

  // Sail from Van Te Dao to Thuy Van Tran (safe Ma Phu mount town) via boat dock.
  await sailFromVanTeDaoToThuyVan(page)

  // Seed Tier 1 mount silver & mats into live guest save, reload cleanly (spawns Van Te Dao), sail back to Thuy Van Tran, and buy via real Merchant/Ma Phu UI.
  await saveProgressViaSettings(page)
  const seededEnvelope = await page.evaluate(() => {
    const key = 'hiep_khach_hanh.save.v1.guest'
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing guest save')
    const env = JSON.parse(raw) as {
      slices: {
        equipment: { silver: number; materials: Record<string, number> }
        unitStatsV3?: { silverBalance: number }
      }
    }
    env.slices.equipment.silver = Math.max(env.slices.equipment.silver ?? 0, 500)
    env.slices.equipment.materials = { ...(env.slices.equipment.materials ?? {}), go_tho: 10, quang_sat: 10 }
    if (env.slices.unitStatsV3) env.slices.unitStatsV3.silverBalance = env.slices.equipment.silver
    return JSON.stringify(env)
  })
  await reloadWithPendingGuestSave(page, seededEnvelope)
  await page.getByTestId('auth-continue-button').click()
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo', { timeout: 15_000 })
  await sailFromVanTeDaoToThuyVan(page)

  // Press KeyH once again BEFORE buying mount to ensure pre-ownership KeyH stays a pure no-op.
  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyH')

  // Walk south onto Thuy Van avenue from West Gate relay (534, 1118) -> Thuy Van Merchant NPC -> Ma Phu tab -> btn-upgrade-mount.
  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 534, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1125, stopRadius: 55 },
    ],
    'mount',
  )
  const buyMountBtn = page.getByTestId('btn-upgrade-mount')
  await expect(buyMountBtn).toBeEnabled({ timeout: 10_000 })
  await buyMountBtn.click()
  await closeHudDrawer(page)

  // Verify immediate auto-mount out-of-combat + HUD btn-toggle-mount visible and pressed.
  const toggleBtn = page.getByTestId('btn-toggle-mount')
  await expect(toggleBtn).toBeVisible({ timeout: 10_000 })
  await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await readMountState()).mounted, { timeout: 10_000 }).toBe(true)
  await expect.poll(async () => (await readMountState()).action, { timeout: 10_000 }).toBe('mount_idle')

  // Click HUD btn-toggle-mount -> manual dismount.
  await toggleBtn.click()
  await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(async () => (await readMountState()).mounted, { timeout: 10_000 }).toBe(false)
  await expect.poll(async () => (await readMountState()).action, { timeout: 10_000 }).toBe('idle')

  // Press [H] hotkey -> manual remount, then WASD move -> mount_run / mount_walk.
  await blurFocusedWorldUi(page)
  await page.keyboard.press('KeyH')
  await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await readMountState()).mounted, { timeout: 10_000 }).toBe(true)

  await page.keyboard.down('KeyD')
  try {
    await expect
      .poll(async () => {
        const act = (await readMountState()).action
        return act === 'mount_run' || act === 'mount_walk'
      }, { timeout: 8_000 })
      .toBe(true)
  } finally {
    await page.keyboard.up('KeyD')
  }

  // Toggle rest -> auto-dismount to 'rest'; exit rest -> clean auto-remount to 'mount_idle'.
  await page.getByTestId('btn-toggle-rest').click()
  await expect.poll(async () => (await readMountState()).mounted, { timeout: 10_000 }).toBe(false)
  await expect.poll(async () => (await readMountState()).action, { timeout: 10_000 }).toBe('rest')
  await page.getByTestId('btn-toggle-rest').click()
  await expect.poll(async () => (await readMountState()).mounted, { timeout: 10_000 }).toBe(true)
  await expect.poll(async () => (await readMountState()).action, { timeout: 10_000 }).toBe('mount_idle')

  expect(errors).toEqual([])
})
