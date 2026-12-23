// Playwright E2E vertical slice for Milestone M4 (Wuxia v3.4):
// Equipment V3 + Hidden 13 Ming Ji combat telemetry, Real Forging (zero fake practice button),
// 16 Real Herbs (0-Stamina world nodes + Van Te Dao Vuon Duoc planting),
// Guest-Locked Online P2P Consignment Market (NPC-gated Commerce Hall, zero seeded fake offers),
// and Save v3 / F5 reload parity.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  interactVanTeDaoSpotWithE,
  openMerchantCommerceHallViaNpc,
  readWorldScenePlayerPos,
  sailFromVanTeDaoToThuyVan,
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  walkWaypointsWithWasd,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:v3|mingJi|professions|market|m4|heartMethods|sects|equipment|skills|combat)\.[a-zA-Z0-9_]+/
const RAW_MINGJI_KEY_RE =
  /\b(?:tiLi|zhiJue|genGu|neiLi|wuXing|fuYuan|jingJue|breakBlockRating|multiHitRate|externalDamageBonusPct|neiDefenceAddRate|maxHp|maxMp)\b/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

interface SavedM4EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    clock: { lastSavedWallMs: number; lastSettledAtMs: number; totalPlaySeconds: number }
    world: { currentZoneId: string; position: { x: number; y: number } }
    player: {
      realmId: string
      combatExp: number
      professionExp: number
      staminaCurrent: number
      staminaMax: number
    }
    progression?: {
      equippedHeartMethods: {
        cultivationId: string
        professionId: string | null
      }
      ownedProfessionHeartMethodIds: string[]
    }
    equipment?: {
      silver: number
      bag: Array<{ instanceId: string; origin?: string; tierOrigin?: string; blueprintId?: string; slotId: string }>
      materials: Record<string, number>
    }
    sixArtsHomestead?: {
      sixArts?: Record<string, { score: number; exp: number }>
      plots?: Array<{ plotId: string; cropId: string | null }>
    }
    mingJi?: {
      telemetryCountersByWord: Record<string, number>
      unlockedWordIds: string[]
      mainMingJiId: string | null
      subMingJiIds: string[]
    }
    professionEconomy?: {
      professionLevels: Record<string, number>
      professionExpByElement: Record<string, number>
      activeJobs: {
        jobId: string
        recipeId: string
        status: 'in_progress' | 'ready_to_claim' | 'claimed'
      }[]
      consignmentListings: {
        listingId: string
        sellerId: string
        itemKind: 'material' | 'equipment'
        materialId?: string
        quantity: number
        unitPriceSilver: number
        totalPriceSilver: number
        depositSilver: number
        status: 'active' | 'sold' | 'expired' | 'cancelled'
      }[]
      marketMail: {
        mailId: string
        kind: string
        claimed: boolean
      }[]
    }
  }
}

test.use({ viewport: { width: 1280, height: 720 } })

async function readSavedM4Envelope(page: Page): Promise<SavedM4EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM4EnvelopeShape
}

async function readTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return raw ? Number(raw) : 0
}

async function assertCleanVietnamesePanel(locator: Locator): Promise<void> {
  const text = await locator.innerText()
  expect(text.trim().length).toBeGreaterThan(20)
  expect(text).not.toMatch(LEAKED_I18N_RE)
  expect(text).not.toMatch(RAW_MINGJI_KEY_RE)
  expect(text).not.toMatch(BROKEN_VALUE_RE)
  expect(text).not.toContain('{name}')
}

test('M4 vertical slice: Equipment V3 + 13 Ming Ji, 0-Stamina Wu Xing Professions + Shared Nodes, and Consignment Market', async ({
  page,
}) => {
  test.setTimeout(360_000)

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

  // 1. Fresh boot in Van Te Dao, take ferry to Thach Khe Thon, verify live clock & approach north road.
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()
  await expect(page.getByTestId('btn-drawer-natal_weapon')).toHaveCount(0)

  const tickBefore = await readTickCount(page)
  await expect.poll(async () => readTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  // Walk to Van Te Dao Lo Ren Cong Tuong workbench + press [E] (zero fake practice button, Real Forging tab live).
  await interactVanTeDaoSpotWithE(page, { x: 2555, y: 1443 }, 'cong-tuong-forge-panel')
  await expect(page.getByTestId('btn-forge-practice-cong-tuong')).toHaveCount(0)
  await expect(page.getByTestId('forge-source-equipped')).toBeVisible()
  await expect(page.getByTestId('forge-source-bag')).toBeVisible()
  await page.getByTestId('forge-mode-craft').click()
  await expect(page.getByTestId('forge-craft-tab')).toBeVisible()
  await expect(page.getByTestId('btn-forge-craft-equipment')).toBeVisible()
  await closeHudDrawer(page)

  await travelFromVanTeDaoToThachKhe(page)
  await toggleAutoCombatWithKeyG(page, false)
  await walkWaypointsWithWasd(page, [
    { x: 2162, y: 1020, stopRadius: 24 },
    { x: 2420, y: 825, stopRadius: 24 },
    { x: 2540, y: 765, stopRadius: 24 },
    { x: 3080, y: 765, stopRadius: 24 },
    { x: 3100, y: 906, stopRadius: 24 },
    { x: 3240, y: 906, stopRadius: 24 },
    { x: 3384, y: 936, stopRadius: 28 },
    { x: 3384, y: 1200, stopRadius: 34, timeoutMs: 16_000 },
    { x: 3294, y: 1255, stopRadius: 38, timeoutMs: 16_000 },
  ])

  // 2. Hidden 13 Ming Ji telemetry (zero UI tab inside Equipment [B]) + real 2.5D Son Tac kill -> Chien telemetry.
  await openHudDrawer(page, 'equipment')
  const eqPanel = page.getByTestId('equipment-panel')
  await expect(eqPanel).toBeVisible()
  await expect(page.getByTestId('btn-repair-all-v3')).toHaveCount(0)
  await expect(page.getByTestId('eq-tab-mingji')).toHaveCount(0)
  await expect(page.getByTestId('equipment-mingji-tab')).toHaveCount(0)
  expect((await eqPanel.innerText()).toLowerCase()).not.toContain('natalweapon')
  await closeHudDrawer(page)

  // Engage real Son Tac combat via [G] hotkey until at least one enemy kill registers in MingJi Chien telemetry.
  await toggleAutoCombatWithKeyG(page, true)
  await expect(page.getByTestId('hud-target-frame')).toBeVisible({ timeout: 12_000 })

  await expect
    .poll(
      async () => {
        await saveProgressViaSettings(page)
        const snap = await readSavedM4Envelope(page)
        const chien = snap.slices.mingJi?.telemetryCountersByWord?.chien ?? 0
        return snap.slices.player.combatExp > 0 && chien >= 2
      },
      { timeout: 30_000, intervals: [1200] },
    )
    .toBe(true)

  await toggleAutoCombatWithKeyG(page, false)

  const afterKillSave = await readSavedM4Envelope(page)
  expect(afterKillSave.slices.player.combatExp).toBeGreaterThan(0)
  expect(afterKillSave.slices.mingJi?.telemetryCountersByWord?.chien ?? 0).toBeGreaterThanOrEqual(2)

  if (process.env.CAPTURE_M4_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m4-mingji-v3-raw.png' })
  }

  // Walk back inside sanctuary bridge, verify Guest-locked Consignment Market at village Merchant NPC, then harvest node_starter_bamboo_unlimited (1311, 1532).
  await saveProgressViaSettings(page)
  const beforeProfessionSave = await readSavedM4Envelope(page)
  const staminaBefore = beforeProfessionSave.slices.player.staminaCurrent
  expect(staminaBefore).toBeGreaterThan(0)

  const posBeforeWalkToSanctuary = await readWorldScenePlayerPos(page)
  const sanctuaryWaypoints: Array<{ x: number; y: number; stopRadius?: number }> = []
  if (!posBeforeWalkToSanctuary || posBeforeWalkToSanctuary.x > 2900 || posBeforeWalkToSanctuary.y < 1260) {
    sanctuaryWaypoints.push({ x: 3288, y: 1056, stopRadius: 24 })
    sanctuaryWaypoints.push({ x: 3384, y: 936, stopRadius: 24 })
    sanctuaryWaypoints.push({ x: 3240, y: 906, stopRadius: 22 })
    sanctuaryWaypoints.push({ x: 3100, y: 906, stopRadius: 22 })
    sanctuaryWaypoints.push({ x: 3035, y: 765, stopRadius: 22 })
    sanctuaryWaypoints.push({ x: 2840, y: 765, stopRadius: 24 })
    sanctuaryWaypoints.push({ x: 2540, y: 765, stopRadius: 24 })
    sanctuaryWaypoints.push({ x: 2420, y: 825, stopRadius: 24 })
    sanctuaryWaypoints.push({ x: 2162, y: 960, stopRadius: 24 })
  }
  await walkWaypointsWithWasd(page, sanctuaryWaypoints)

  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 2162, y: 1020, stopRadius: 28, timeoutMs: 12_000 },
      { x: 1960, y: 1000, stopRadius: 30, timeoutMs: 12_000 },
      { x: 1900, y: 925, stopRadius: 38, timeoutMs: 12_000 },
    ],
    'consignment',
  )
  const pmBindPanel = page.getByTestId('profession-market-panel')
  await expect(pmBindPanel).toBeVisible()
  await expect(page.getByTestId('consignment-guest-lock-card')).toBeVisible()
  await expect(page.getByTestId('btn-buy-listing-seed_listing_quang_sat')).toHaveCount(0)
  await expect(page.getByTestId('btn-buy-listing-seed_listing_kinh_phong_blade')).toHaveCount(0)
  await expect(page.getByTestId('btn-market-create-listing')).toHaveCount(0)
  await expect(page.getByTestId('m4-tab-profession')).toHaveCount(0)
  await expect(page.getByTestId('m4-tab-nodes')).toHaveCount(0)
  await assertCleanVietnamesePanel(pmBindPanel)
  await closeHudDrawer(page)

  await walkWaypointsWithWasd(page, [
    { x: 1960, y: 1000, stopRadius: 32, timeoutMs: 12_000 },
    { x: 2162, y: 1020, stopRadius: 32, timeoutMs: 12_000 },
    { x: 2162, y: 1380, stopRadius: 36, timeoutMs: 14_000 },
    { x: 1420, y: 1485, stopRadius: 36, timeoutMs: 16_000 },
    { x: 1311, y: 1532, stopRadius: 48, timeoutMs: 14_000 },
  ])

  // Harvest node_starter_bamboo_unlimited directly via world [E] key until go_tho >= 6 & cam_thao >= 4 (0 Stamina + real Cam Thao herbs/seeds).
  await expect
    .poll(
      async () => {
        await page.keyboard.press('KeyE')
        await saveProgressViaSettings(page)
        const snap = await readSavedM4Envelope(page)
        const goTho = snap.slices.equipment?.materials?.go_tho ?? 0
        const camThao = snap.slices.equipment?.materials?.cam_thao ?? 0
        return goTho >= 6 && camThao >= 4
      },
      { timeout: 20_000, intervals: [900] },
    )
    .toBe(true)

  const afterHarvestSave = await readSavedM4Envelope(page)
  expect(afterHarvestSave.slices.player.staminaCurrent).toBe(staminaBefore)
  expect(afterHarvestSave.slices.equipment?.materials?.cam_thao ?? 0).toBeGreaterThanOrEqual(4)

  // 4. Seed Silver & forge materials cleanly in Save v3, return to Du Tien Dao, run Real Forging + Real Vuon Duoc Match-2 UI, and verify F5 parity.
  const seededM4Save = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before M4 forge seed')
    const parsed = JSON.parse(raw) as SavedM4EnvelopeShape & {
      slices: { unitStatsV3?: { silverBalance?: number } }
    }
    if (!parsed.slices.equipment) throw new Error('Missing equipment slice')
    parsed.slices.world.currentZoneId = 'tieu_vien_gia_vien'
    parsed.slices.world.position = { x: 2208, y: 1368 }
    parsed.slices.equipment.silver = 500
    if (parsed.slices.unitStatsV3) {
      parsed.slices.unitStatsV3.silverBalance = 500
    }
    parsed.slices.equipment.materials = {
      ...(parsed.slices.equipment.materials ?? {}),
      quang_sat: 10,
      than_cui: 10,
      bp_basic_weapon_postnatal: 1,
    }
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)

  await reloadWithPendingGuestSave(page, seededM4Save)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  const afterSeedReload = await readSavedM4Envelope(page)
  expect(afterSeedReload.slices.mingJi?.telemetryCountersByWord?.chien ?? 0).toBeGreaterThanOrEqual(2)
  expect(afterSeedReload.slices.equipment?.silver).toBe(500)
  expect(afterSeedReload.slices.equipment?.materials?.go_tho ?? 0).toBeGreaterThanOrEqual(6)
  expect(afterSeedReload.slices.equipment?.materials?.cam_thao ?? 0).toBeGreaterThanOrEqual(4)
  const bagBeforeForge = afterSeedReload.slices.equipment?.bag.length ?? 0

  // Already back on Van Te Dao after F5 reload -> walk to art_cong_tuong & press [E] for Real Forging.
  await interactVanTeDaoSpotWithE(page, { x: 2555, y: 1443 }, 'cong-tuong-forge-panel')
  await page.getByTestId('forge-mode-craft').click()
  await expect(page.getByTestId('btn-forge-craft-equipment')).toBeVisible()
  await page.getByTestId('btn-forge-craft-equipment').click()
  await expect(page.getByTestId('forge-minigame-modal')).toBeVisible()
  await page.getByTestId('btn-craft-start').click()
  await expect(page.getByTestId('btn-forge-minigame-action')).toBeVisible({ timeout: 5_000 })
  for (let blow = 0; blow < 6; blow += 1) {
    await expect
      .poll(async () => {
        const raw = await page.getByTestId('forge-minigame-indicator').getAttribute('data-indicator')
        const val = Number(raw ?? '0')
        return val >= 0.3 && val <= 0.7
      }, { timeout: 5_000, intervals: [25] })
      .toBe(true)
    await page.getByTestId('btn-forge-minigame-action').click()
  }
  await expect(page.getByTestId('btn-forge-minigame-claim')).toBeVisible({ timeout: 5_000 })
  await page.getByTestId('btn-forge-minigame-claim').click()
  await expect(page.getByTestId('forge-minigame-modal')).toHaveCount(0)
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const afterForgeSave = await readSavedM4Envelope(page)
  expect(afterForgeSave.slices.equipment?.silver).toBe(420)
  expect(afterForgeSave.slices.equipment?.materials?.quang_sat).toBe(7)
  expect(afterForgeSave.slices.equipment?.materials?.than_cui).toBe(8)
  expect(afterForgeSave.slices.equipment?.bag.length).toBe(bagBeforeForge + 1)
  const craftedItem = afterForgeSave.slices.equipment?.bag[afterForgeSave.slices.equipment.bag.length - 1]
  expect(craftedItem?.origin).toBe('crafted')
  expect(craftedItem?.tierOrigin).toBe('basic_blueprint')
  expect(craftedItem?.blueprintId).toBe('bp_basic_weapon_postnatal')
  const congTuongProgress = afterForgeSave.slices.sixArtsHomestead?.sixArts?.cong_tuong
  expect((congTuongProgress?.exp ?? 0) + (congTuongProgress?.score ?? 0)).toBeGreaterThan(0)

  // Open Van Te Dao Vuon Duoc Match-2 UI via [E] proximity (3 pools + 4x3 card modal), cancel cleanly with 0 HL loss.
  await walkWaypointsWithWasd(page, [
    { x: 2580, y: 1500, stopRadius: 36, timeoutMs: 12_000 },
    { x: 2790, y: 1530, stopRadius: 36, timeoutMs: 14_000 },
    { x: 3060, y: 1470, stopRadius: 36, timeoutMs: 14_000 },
  ])
  await interactVanTeDaoSpotWithE(page, { x: 3083, y: 1435 }, 'herb-garden-section')
  await page.getByTestId('btn-garden-pool-crop_silk').click()
  await page.getByTestId('btn-open-garden-match2').click()
  await expect(page.getByTestId('garden-match2-modal')).toBeVisible()
  await expect(page.locator('[data-testid^="garden-card-"]')).toHaveCount(12)
  await page.getByTestId('btn-garden-match2-cancel').click()
  await expect(page.getByTestId('garden-match2-modal')).toHaveCount(0)
  await page.getByTestId('btn-close-island-station').click()
  await expect(page.getByTestId('island-station-modal')).toHaveCount(0)

  if (process.env.CAPTURE_M4_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m4-consignment-market-raw.png' })
  }

  // Final Save v3 & F5 reload parity verification across 13 Ming Ji, Real Forging, Real Herbs, and Guest-Locked Market.
  await saveProgressViaSettings(page)
  const beforeFinalReload = await readSavedM4Envelope(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  const afterFinalReload = await readSavedM4Envelope(page)
  expect(afterFinalReload.slices.mingJi?.telemetryCountersByWord?.chien).toBe(
    beforeFinalReload.slices.mingJi?.telemetryCountersByWord?.chien,
  )
  expect(afterFinalReload.slices.equipment?.silver).toBe(420)
  expect(afterFinalReload.slices.equipment?.bag.length).toBe(bagBeforeForge + 1)
  expect(afterFinalReload.slices.equipment?.materials?.cam_thao).toBe(
    beforeFinalReload.slices.equipment?.materials?.cam_thao,
  )
  expect(afterFinalReload.slices.sixArtsHomestead?.plots ?? []).toEqual([])

  await openHudDrawer(page, 'equipment')
  await expect(page.getByTestId('eq-tab-mingji')).toHaveCount(0)
  await closeHudDrawer(page)

  await sailFromVanTeDaoToThuyVan(page)
  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 534, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1125, stopRadius: 55 },
    ],
    'consignment',
  )
  const pmPanel = page.getByTestId('profession-market-panel')
  await expect(page.getByTestId('consignment-guest-lock-card')).toBeVisible()
  await expect(page.getByTestId('btn-buy-listing-seed_listing_quang_sat')).toHaveCount(0)
  await assertCleanVietnamesePanel(pmPanel)

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
