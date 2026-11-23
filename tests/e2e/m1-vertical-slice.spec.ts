import { expect, test, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'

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

async function readSceneDiagnostics(page: Page): Promise<{
  playerPos: { x: number; y: number } | null
  heroGroundY: number
  is2dCardActive: boolean
  enemies: Record<string, { x: number; y: number }>
  textureKeys: string[]
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
}> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            playerRenderer?: {
              container?: { x: number; y: number }
              getHeroGroundY?: () => number
              is2dCardActive?: () => boolean
            }
            enemyRenderer?: {
              nodes?: Map<string, { container: { x: number; y: number } }>
            }
            zoneBuilder?: {
              placedDepthCount?: number
              hasWaterSurface?: boolean
              glowLightCount?: number
            }
            textures?: {
              getTextureKeys?: () => string[]
            }
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('WorldScene')
    const enemies: Record<string, { x: number; y: number }> = {}
    const nodes = scene?.enemyRenderer?.nodes
    if (nodes) {
      for (const [id, node] of nodes.entries()) {
        enemies[id] = { x: node.container.x, y: node.container.y }
      }
    }
    const playerContainer = scene?.playerRenderer?.container
    return {
      playerPos: playerContainer ? { x: playerContainer.x, y: playerContainer.y } : null,
      heroGroundY: scene?.playerRenderer?.getHeroGroundY?.() ?? 0,
      is2dCardActive: Boolean(scene?.playerRenderer?.is2dCardActive?.()),
      enemies,
      textureKeys: scene?.textures?.getTextureKeys?.() ?? [],
      hasWaterSurface: Boolean(scene?.zoneBuilder?.hasWaterSurface),
      placedDepthCount: scene?.zoneBuilder?.placedDepthCount ?? 0,
      glowLightCount: scene?.zoneBuilder?.glowLightCount ?? 0,
    }
  })
}

async function clickWorldPointOnCanvas(page: Page, worldX: number, worldY: number): Promise<void> {
  const canvas = page.locator('[data-testid="phaser-host"] canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  const proj = await page.evaluate(
    ([wx, wy]) => {
      const win = window as unknown as {
        __hkhPhaserGame?: {
          scene: {
            getScene: (key: string) => {
              projectCoreToCanvasFraction?: (x: number, y: number) => { nx: number; ny: number }
            } | null
          }
        }
      }
      return win.__hkhPhaserGame?.scene.getScene('WorldScene')?.projectCoreToCanvasFraction?.(wx, wy) ?? null
    },
    [worldX, worldY] as const,
  )
  expect(proj).not.toBeNull()
  await page.mouse.click(box!.x + proj!.nx * box!.width, box!.y + proj!.ny * box!.height)
}

async function walkToPoint(page: Page, wx: number, wy: number, stopRadius = 42): Promise<void> {
  await clickWorldPointOnCanvas(page, wx, wy)
  await expect
    .poll(
      async () => {
        const p = (await readSceneDiagnostics(page)).playerPos
        return p ? Math.hypot(p.x - wx, p.y - wy) : 9999
      },
      { timeout: 12_000 },
    )
    .toBeLessThan(stopRadius)
}

test('M1 vertical slice: boot, enemy patrol, WASD/click move, 4 skills, combat & reaction, save/reload parity, and offline settlement modal', async ({
  page,
}) => {
  test.setTimeout(120_000)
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

  // 1. Boot & live simulation ticks.
  await expect(page).toHaveTitle('Hiệp Khách Hành')
  await expect(page.getByTestId('hud-realm')).toHaveText('Hậu Thiên')
  await expect(page.getByTestId('hud-sect')).toHaveText('Vô Môn Vô Phái')
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')

  const canvas = page.locator('[data-testid="phaser-host"] canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThan(200)
  expect(box!.height).toBeGreaterThan(150)

  const t0 = await readSimClock(page)
  await page.waitForTimeout(350)
  const t1 = await readSimClock(page)
  expect(t1.tickCount).toBeGreaterThan(t0.tickCount)
  expect(t1.simSeconds).toBeGreaterThan(t0.simSeconds)

  // Verify multi-tier WS 3D Skin-Slot textures, water, 2D foliage, 3D kit props, and 2D sprite card baker load cleanly.
  await expect
    .poll(
      async () => {
        const diag = await readSceneDiagnostics(page)
        const foliageKeyCount = diag.textureKeys.filter((k) =>
          k.startsWith('ws3d:skin:jiangnan_starter:tree_'),
        ).length
        return (
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:ground_flagstone.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:cliff_wall.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:stair_stone.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:arch_albedo.png') &&
          foliageKeyCount >= 2 &&
          diag.is2dCardActive &&
          diag.hasWaterSurface &&
          diag.glowLightCount > 0 &&
          diag.placedDepthCount >= 50 &&
          diag.textureKeys.some((k) => k.startsWith('wuxia_sprite:mob_moc_nhan_za001:'))
        )
      },
      { timeout: 20_000 },
    )
    .toBe(true)
  const bootDiag = await readSceneDiagnostics(page)
  expect(bootDiag.textureKeys).toContain('ws3d:skin:jiangnan_starter:ground_flagstone.png')
  expect(bootDiag.textureKeys).toContain('ws3d:skin:jiangnan_starter:cliff_wall.png')
  expect(bootDiag.textureKeys).toContain('ws3d:skin:jiangnan_starter:stair_stone.png')
  expect(bootDiag.textureKeys).toContain('ws3d:skin:jiangnan_starter:arch_albedo.png')
  expect(
    bootDiag.textureKeys.filter((k) => k.startsWith('ws3d:skin:jiangnan_starter:tree_')).length,
  ).toBeGreaterThanOrEqual(2)
  expect(bootDiag.is2dCardActive).toBe(true)
  expect(bootDiag.hasWaterSurface).toBe(true)
  expect(bootDiag.glowLightCount).toBeGreaterThan(0)
  expect(bootDiag.placedDepthCount).toBeGreaterThanOrEqual(50)
  expect(bootDiag.textureKeys.some((k) => k.startsWith('wuxia_sprite:mob_moc_nhan_za001:'))).toBe(true)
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
  const enemiesAfter = (await readSceneDiagnostics(page)).enemies
  const anyEnemyMoved = Object.keys(enemiesBefore).some((id) => {
    const a = enemiesBefore[id]
    const b = enemiesAfter[id]
    return Boolean(a && b && (Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1))
  })
  expect(anyEnemyMoved).toBe(true)

  // 3. Multi-tier stair-climb elevation proof (0.0m plaza -> +1.8m upper martial terrace) + WASD movement + Save verification.
  await walkToPoint(page, 1564, 870, 44)
  await page.keyboard.down('KeyW')
  await expect
    .poll(async () => (await readSceneDiagnostics(page)).heroGroundY, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1.75)
  await page.keyboard.up('KeyW')

  // Step down via east side back to the plaza near the east bandit trail before combat.
  await page.keyboard.down('KeyS')
  await expect
    .poll(async () => (await readSceneDiagnostics(page)).heroGroundY, { timeout: 10_000 })
    .toBeLessThan(0.15)
  await page.keyboard.up('KeyS')

  await page.keyboard.down('KeyD')
  await page.waitForTimeout(450)
  await page.keyboard.up('KeyD')

  await page.getByTestId('btn-save-now').click()
  const movedSave = await readSavedEnvelope(page)
  expect(movedSave.version).toBe(1)
  expect(
    Math.hypot(
      movedSave.slices.world.position.x - startPlayerPos.x,
      movedSave.slices.world.position.y - startPlayerPos.y,
    ),
  ).toBeGreaterThan(5)

  // 4. Enable auto-combat briefly to engage Son Tac, then cast all 4 skills and verify hits/seals/EXP.
  await walkToPoint(page, 1980, 1040, 64)
  await walkToPoint(page, 2400, 1020, 64)
  await page.getByTestId('btn-toggle-auto').click()
  await expect(page.getByTestId('hud-target-frame')).toBeVisible({ timeout: 12_000 })

  // Wait until player closes range and enters combat, then fire all 4 skill slots.
  await expect(page.getByTestId('hud-combat-vitals')).toContainText(/Đang Giao Chiến|Mục Tiêu/)
  await page.waitForTimeout(1800)

  await page.getByTestId('skill-slot-auto').click()
  await page.getByTestId('skill-slot-special').click()
  await page.getByTestId('skill-slot-agile').click()
  await page.getByTestId('skill-slot-ultimate').click()

  // Cooldown badges should appear on special/agile/ultimate after casting.
  await expect(page.getByTestId('skill-slot-ultimate').locator('.skill-cd')).toBeVisible()

  // Let combat finish defeating at least one Son Tac pack for bounded combatExp > 0.
  await expect
    .poll(
      async () => {
        const text = await page.getByTestId('hud-combat-vitals').innerText()
        const match = /Thực Chiến:\s*(\d+)/.exec(text)
        return match ? Number(match[1]) : 0
      },
      { timeout: 25_000 },
    )
    .toBeGreaterThan(0)

  // Verify rest toggle ('rest' pose / UI badge) and disable auto-combat cleanly.
  await page.getByTestId('btn-toggle-auto').click()
  await page.getByTestId('btn-toggle-rest').click()
  await expect(page.getByTestId('hud-combat-vitals')).toContainText('Đang Điều Tức')
  await page.getByTestId('btn-toggle-rest').click()

  // 5. Save v1 -> Reload -> State parity check.
  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeReload = await readSavedEnvelope(page)
  expect(beforeReload.slices.player.combatExp).toBeGreaterThan(0)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-combat-vitals')).toContainText(
    `Thực Chiến: ${Math.floor(beforeReload.slices.player.combatExp)}`,
  )

  const afterReload = await readSavedEnvelope(page)
  expect(afterReload.slices.player.combatExp).toBe(beforeReload.slices.player.combatExp)
  expect(afterReload.slices.world.position.x).toBe(beforeReload.slices.world.position.x)
  expect(afterReload.slices.world.position.y).toBe(beforeReload.slices.world.position.y)

  // 6. Backdate savedAtMs (2 hours) -> Reload -> Offline settlement modal -> Claim -> Idempotent reload.
  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before backdate')
    const parsed = JSON.parse(raw) as SavedEnvelopeShape
    const twoHoursMs = 2 * 3600 * 1000
    parsed.savedAtMs = Math.max(0, parsed.savedAtMs - twoHoursMs)
    parsed.slices.clock.lastSavedWallMs = parsed.savedAtMs
    parsed.slices.clock.lastSettledAtMs = parsed.savedAtMs
    parsed.slices.player.staminaLastRefillMs = parsed.savedAtMs
    window.localStorage.setItem(key, JSON.stringify(parsed))
  }, SAVE_STORAGE_KEY)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')

  const offlineModal = page.getByTestId('offline-report-modal')
  await expect(offlineModal).toBeVisible()
  await expect(offlineModal).toContainText('Thu Hoạch Ngoại Tuyến')
  await expect(offlineModal).toContainText('2 giờ')
  await expect(offlineModal).toContainText(/\+72\d{2}\.\d/)
  await expect(offlineModal).toContainText('Tăng Ngũ Căn')

  await page.getByTestId('btn-dismiss-offline').click()
  await expect(offlineModal).toHaveCount(0)

  const insightText = await page.getByTestId('hud-combat-vitals').innerText()
  const insightMatch = /Tâm Đắc:\s*(\d+)/.exec(insightText)
  const settledInsight = insightMatch ? Number(insightMatch[1]) : 0
  expect(settledInsight).toBeGreaterThanOrEqual(7200)
  expect(settledInsight).toBeLessThan(7260)

  // Save and reload immediately to confirm offline settlement modal does not re-open and is idempotent.
  await page.getByTestId('btn-save-now').click()
  const beforeIdempotentReload = await readSavedEnvelope(page)
  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await page.getByTestId('btn-save-now').click()
  const afterIdempotentReload = await readSavedEnvelope(page)
  const deltaInsight =
    afterIdempotentReload.slices.player.insightCurrent -
    beforeIdempotentReload.slices.player.insightCurrent
  expect(deltaInsight).toBeGreaterThanOrEqual(0)
  expect(deltaInsight).toBeLessThan(10)
  await expect(page.getByTestId('hud-combat-vitals')).toContainText(
    `Tâm Đắc: ${Math.floor(afterIdempotentReload.slices.player.insightCurrent)}`,
  )

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
