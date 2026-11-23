// Playwright MS Edge E2E vertical slice for Milestone M2:
// 3-slot Heart Methods tabs, Ngu Can stats + Quan The + Daily Stamina Law,
// Silver NPC Merchant + 7-slot Equipment (mount #7 no gem), and 2.5D Breakthrough Arena + safe retreat.

import { expect, test, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'

interface SavedM2EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    clock: { lastSavedWallMs: number; lastSettledAtMs: number; totalPlaySeconds: number }
    player: {
      realmId: string
      insightCurrent: number
      totalInsightGained: number
      staminaCurrent: number
      baseStats: { strength: number; dexterity: number; intelligence: number; attunement: number; vitality: number }
    }
    world: { currentZoneId: string; position: { x: number; y: number } }
    progression?: {
      selectedTalentIds: string[]
      bodyChapters: { quanTheEnabled: boolean }
      nguCanTrainingDaily: { successesToday: number }
    }
    equipment?: {
      silver: number
      slotEnhanceLevels: Record<string, number>
      equipped: Record<string, unknown>
      bag: unknown[]
    }
  }
}

async function readSavedM2Envelope(page: Page): Promise<SavedM2EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM2EnvelopeShape
}

async function readArenaPlayerPos(page: Page): Promise<{ x: number; y: number } | null> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            lastSnapshot?: { playerPosition?: { x: number; y: number } } | null
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('BreakthroughArenaScene')
    const pos = scene?.lastSnapshot?.playerPosition
    return pos ? { x: pos.x, y: pos.y } : null
  })
}

async function readArenaTextureKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            textures?: { getTextureKeys?: () => string[] }
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('BreakthroughArenaScene')
    return scene?.textures?.getTextureKeys?.() ?? []
  })
}

test('M2 vertical slice: Heart Methods, Body/QuanThe/Training, Merchant/Equipment, and Breakthrough Arena retreat', async ({
  page,
}) => {
  const errors: string[] = []
  const failedAssetRequests: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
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
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  // 1. Heart Methods drawer: verify 3 fixed tabs render clean Vietnamese labels.
  await page.getByTestId('btn-drawer-heart_methods').click()
  const hmPanel = page.getByTestId('heart-method-panel')
  await expect(hmPanel).toBeVisible()
  await page.getByTestId('hm-tab-cultivation').click()
  await expect(hmPanel).toContainText('Bất Biến')
  await page.getByTestId('hm-tab-profession').click()
  await expect(hmPanel).toContainText('Chưa kích hoạt Tâm Pháp Nghề')
  await page.getByTestId('hm-tab-combat').click()
  await page.getByTestId('btn-close-m2-drawer').click()

  // 2. Character Progression drawer: 2-decimal Ngu Can, explicit starter talent, Quan The toggle, daily training.
  await page.getByTestId('btn-drawer-progression').click()
  const progPanel = page.getByTestId('character-progression-panel')
  await expect(progPanel).toBeVisible()
  await expect(page.getByTestId('stat-strength')).toHaveText('10.00')

  await page.getByTestId('btn-roll-starter-talent').click()
  await expect(progPanel).toContainText('Đã mang: 1/4')

  await page.getByTestId('btn-toggle-quanthe').click()
  await expect(page.getByTestId('btn-toggle-quanthe')).toContainText('Đang Bật (40%)')

  await page.getByTestId('btn-train-strength_stone').click()
  await expect(page.getByTestId('stat-strength')).not.toHaveText('10.00')
  await expect(progPanel).toContainText('Thành công hôm nay: 1/5')
  await page.getByTestId('btn-close-m2-drawer').click()

  // 3. Seed Silver & Insight cleanly into Save v1, reload, and verify Merchant + Equipment + Breakthrough Arena.
  await page.getByTestId('btn-save-now').click()
  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before M2 seed')
    const parsed = JSON.parse(raw) as SavedM2EnvelopeShape
    parsed.slices.player.insightCurrent = 90_000
    parsed.slices.player.totalInsightGained = 90_000
    if (parsed.slices.equipment) {
      parsed.slices.equipment.silver = 2_500
    }
    window.localStorage.setItem(key, JSON.stringify(parsed))
  }, SAVE_STORAGE_KEY)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  // Buy iron blade and courier mount from Silver NPC Merchant.
  await page.getByTestId('btn-drawer-merchant').click()
  await expect(page.getByTestId('merchant-panel')).toBeVisible()
  await page.getByTestId('btn-buy-shop_postnatal_weapon_iron_blade').click()
  await page.getByTestId('btn-buy-shop_postnatal_mount_courier_steed').click()
  await page.getByTestId('btn-close-m2-drawer').click()

  // Open Equipment panel, enhance weapon slot, equip bought items, verify Mount no-gem contract.
  await page.getByTestId('btn-drawer-equipment').click()
  const eqPanel = page.getByTestId('equipment-panel')
  await expect(eqPanel).toBeVisible()
  await expect(eqPanel).toContainText('Ô Thú Cưỡi không khảm Bảo Thạch')
  await page.getByTestId('btn-enhance-weapon').click()
  await expect(eqPanel).toContainText('+1')
  const bagEquipButtons = eqPanel.getByRole('button', { name: 'Mặc' })
  await bagEquipButtons.first().click()
  await bagEquipButtons.first().click()
  const afterEquipSave = await readSavedM2Envelope(page)
  expect(afterEquipSave.slices.equipment?.equipped.weapon).toBeDefined()
  expect(afterEquipSave.slices.equipment?.equipped.mount).toBeDefined()
  await page.getByTestId('btn-close-m2-drawer').click()

  // 4. Enter 2.5D Breakthrough Arena -> cast skill + channel M1 seal -> retreat safely with zero penalty.
  const preArenaSave = await readSavedM2Envelope(page)
  await page.getByTestId('btn-drawer-progression').click()
  await page.getByTestId('btn-enter-breakthrough').click()

  const arenaHud = page.getByTestId('breakthrough-arena-hud')
  await expect(arenaHud).toBeVisible()
  await expect(page.getByTestId('arena-seal-prompt')).toBeVisible()

  // Immediate F5 reload mid-arena must preserve activeBreakthroughCheckpoint & resume inside Arena.
  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(arenaHud).toBeVisible()
  await expect
    .poll(async () => readArenaTextureKeys(page), { timeout: 15_000 })
    .toContain('arena_breakthrough_dais_ground')

  if (process.env.CAPTURE_M2_ARENA_SCREENSHOT === '1') {
    await expect
      .poll(
        async () => {
          const keys = await readArenaTextureKeys(page)
          return (
            keys.includes('arena_breakthrough_dais_ground') &&
            keys.some((k) => k.startsWith('wuxia_sprite:vo_mon_nam_ba026:')) &&
            keys.some((k) => k.startsWith('wuxia_sprite:boss_tam_ma_tong_su:'))
          )
        },
        { timeout: 15_000 },
      )
      .toBe(true)
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/m2-live-arena-v3-raw.png' })
  }

  // Holding KeyW inside Arena must move continuously rather than stalling after 1 frame (~3.4px).
  const arenaPosBefore = await readArenaPlayerPos(page)
  expect(arenaPosBefore).not.toBeNull()
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(350)
  await page.keyboard.up('KeyW')
  const arenaPosAfter = await readArenaPlayerPos(page)
  expect(arenaPosAfter).not.toBeNull()
  expect(arenaPosBefore!.y - arenaPosAfter!.y).toBeGreaterThan(25)

  await page.getByTestId('btn-seal-M1').click()
  await page.getByTestId('arena-skill-auto').click()

  await page.getByTestId('btn-arena-retreat').click()
  await expect(page.getByTestId('breakthrough-outcome-modal')).toBeVisible()
  await expect(page.getByTestId('breakthrough-outcome-modal')).toContainText('Thoái lui không mất cảnh giới')
  await page.getByTestId('btn-arena-confirm-exit').click()
  await expect(arenaHud).toHaveCount(0)

  // Overworld HUD & coordinates restored intact without penalty.
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()
  const postRetreatSave = await readSavedM2Envelope(page)
  expect(postRetreatSave.slices.world.position).toEqual(preArenaSave.slices.world.position)
  expect(postRetreatSave.slices.player.totalInsightGained).toBeGreaterThanOrEqual(90_000)

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
