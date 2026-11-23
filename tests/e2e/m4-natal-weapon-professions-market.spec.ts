// Playwright MS Edge E2E vertical slice for Milestone M4:
// 4-Stage Natal Weapon + 13 Ming Ji real 2.5D combat telemetry,
// 5 Wu Xing Professions (0 Stamina) + Slot 3 learn/equip + Shared Resource Nodes,
// Consignment Market (2% deposit + 10% tax notice + buy offer), Save v1 / F5 reload parity,
// and optional compressed visual proof capture when CAPTURE_M4_SCREENSHOT=1.

import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
const LEAKED_I18N_RE =
  /\b(?:natalWeapon|mingJi|professions|market|m4|heartMethods|sects|equipment)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

interface SavedM4EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    clock: { lastSavedWallMs: number; lastSettledAtMs: number; totalPlaySeconds: number }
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
      materials: Record<string, number>
    }
    natalWeapon?: {
      weaponType: string
      selectedPath: string
      stage: number
      level: number
      exp: number
      grade: string
      telemetry: {
        killsTotal: number
        damageByElement: {
          physical: number
          metal: number
          wood: number
          water: number
          fire: number
          earth: number
        }
        professionCraftsByElement: {
          metal: number
          wood: number
          water: number
          fire: number
          earth: number
        }
      }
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
  expect(text).not.toMatch(BROKEN_VALUE_RE)
}

function sumDamageTelemetry(
  damageByElement: NonNullable<SavedM4EnvelopeShape['slices']['natalWeapon']>['telemetry']['damageByElement'],
): number {
  return (
    damageByElement.physical +
    damageByElement.metal +
    damageByElement.wood +
    damageByElement.water +
    damageByElement.fire +
    damageByElement.earth
  )
}

test('M4 vertical slice: Natal Weapon + 13 Ming Ji, 0-Stamina Wu Xing Professions + Shared Nodes, and Consignment Market', async ({
  page,
}) => {
  test.setTimeout(90_000)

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

  // 1. Fresh boot readiness & live clock progression.
  await page.goto('/')
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  const tickBefore = await readTickCount(page)
  await expect.poll(async () => readTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  // 2. Natal Weapon non-destructive switching & real 2.5D Son Tac kill -> EXP + Ming Ji telemetry.
  await page.getByTestId('btn-drawer-natal_weapon').click()
  const natalPanel = page.getByTestId('natal-weapon-panel')
  await expect(natalPanel).toBeVisible()
  await assertCleanVietnamesePanel(natalPanel)

  await page.getByTestId('natal-type-blade').click()
  await page.getByTestId('natal-type-sword').click()
  await page.getByTestId('natal-path-control').click()
  await expect(natalPanel).toContainText('Giai 1: Phôi Binh')
  await expect(natalPanel).toContainText('Bậc 1 / 12')
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const afterSwitchSave = await readSavedM4Envelope(page)
  expect(afterSwitchSave.slices.natalWeapon?.weaponType).toBe('sword')
  expect(afterSwitchSave.slices.natalWeapon?.selectedPath).toBe('control')
  expect(afterSwitchSave.slices.natalWeapon?.stage).toBe(1)
  expect(afterSwitchSave.slices.natalWeapon?.level).toBe(1)
  expect(afterSwitchSave.slices.natalWeapon?.exp).toBe(0)

  // Engage real Son Tac combat via auto-combat until at least one enemy kill registers.
  await page.getByTestId('btn-toggle-auto').click()
  await expect(page.getByTestId('hud-target-frame')).toBeVisible({ timeout: 12_000 })

  await expect
    .poll(
      async () => {
        await page.getByTestId('btn-save-now').click()
        const snap = await readSavedM4Envelope(page)
        const nw = snap.slices.natalWeapon
        const kills = nw?.telemetry.killsTotal ?? 0
        const dmg = nw ? sumDamageTelemetry(nw.telemetry.damageByElement) : 0
        return (nw?.exp ?? 0) > 0 && kills >= 1 && dmg > 0
      },
      { timeout: 30_000, intervals: [1200] },
    )
    .toBe(true)

  await page.getByTestId('btn-toggle-auto').click()

  await page.getByTestId('btn-drawer-natal_weapon').click()
  await expect(natalPanel).toBeVisible()
  const mingJiSection = page.getByTestId('natal-mingji-telemetry')
  await expect(mingJiSection).toBeVisible()
  await expect(mingJiSection).toContainText(/Hạ Địch:\s*[1-9]\d*/)
  await assertCleanVietnamesePanel(natalPanel)

  const afterKillSave = await readSavedM4Envelope(page)
  expect(afterKillSave.slices.natalWeapon?.weaponType).toBe('sword')
  expect(afterKillSave.slices.natalWeapon?.selectedPath).toBe('control')
  expect(afterKillSave.slices.natalWeapon?.exp ?? 0).toBeGreaterThan(0)
  expect(afterKillSave.slices.natalWeapon?.telemetry.killsTotal ?? 0).toBeGreaterThanOrEqual(1)
  expect(sumDamageTelemetry(afterKillSave.slices.natalWeapon!.telemetry.damageByElement)).toBeGreaterThan(0)

  if (process.env.CAPTURE_M4_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m4-natal-weapon-raw.png' })
  }
  await page.getByTestId('btn-close-m2-drawer').click()

  // 3. Pure fresh-save Moc (Lam Nong) Learn -> Equip -> Harvest -> Manual Craft + Finite Batch (0 Stamina).
  await page.getByTestId('btn-save-now').click()
  const beforeProfessionSave = await readSavedM4Envelope(page)
  const staminaBefore = beforeProfessionSave.slices.player.staminaCurrent
  expect(staminaBefore).toBeGreaterThan(0)
  expect(beforeProfessionSave.slices.progression?.equippedHeartMethods.professionId).toBeNull()
  expect(beforeProfessionSave.slices.progression?.ownedProfessionHeartMethodIds).toEqual([])

  await page.getByTestId('btn-drawer-heart_methods').click()
  const hmPanel = page.getByTestId('heart-method-panel')
  await expect(hmPanel).toBeVisible()
  await page.getByTestId('hm-tab-profession').click()
  await expect(hmPanel).toContainText('Chưa kích hoạt Tâm Pháp Nghề')

  await page.getByTestId('btn-learn-profession-profession_moc_lam_nong').click()
  const equipMocBtn = page.getByTestId('btn-equip-profession-profession_moc_lam_nong')
  await expect(equipMocBtn).toBeVisible()
  await equipMocBtn.click()
  await expect(equipMocBtn).toBeDisabled()
  await expect(hmPanel).not.toContainText('Chưa kích hoạt Tâm Pháp Nghề')
  await assertCleanVietnamesePanel(hmPanel)
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-profession_market').click()
  const pmPanel = page.getByTestId('profession-market-panel')
  await expect(pmPanel).toBeVisible()
  await expect(pmPanel).toContainText('0 Thể Lực')
  await assertCleanVietnamesePanel(pmPanel)

  // Harvest node_starter_bamboo_unlimited (walks within 140px on out_of_range) until go_tho >= 6.
  await page.getByTestId('m4-tab-nodes').click()
  const harvestBambooBtn = page.getByTestId('btn-harvest-node-node_starter_bamboo_unlimited')
  await expect(harvestBambooBtn).toBeVisible()
  await expect
    .poll(
      async () => {
        await harvestBambooBtn.click()
        const snap = await readSavedM4Envelope(page)
        return snap.slices.equipment?.materials?.go_tho ?? 0
      },
      { timeout: 20_000, intervals: [900] },
    )
    .toBeGreaterThanOrEqual(6)

  await page.getByTestId('m4-tab-profession').click()
  await expect(pmPanel).toContainText('0 Thể Lực')
  await expect(pmPanel).toContainText('Mộc · Lâm Nông')

  const afterHarvestSave = await readSavedM4Envelope(page)
  const goThoBeforeCraft = afterHarvestSave.slices.equipment?.materials?.go_tho ?? 0
  expect(afterHarvestSave.slices.player.staminaCurrent).toBe(staminaBefore)

  // Execute 1 manual craft and start 1 finite timed batch job on wood_log_bamboo_lumber.
  await page.getByTestId('btn-manual-craft-wood_log_bamboo_lumber').click()
  await page.getByTestId('btn-start-job-wood_log_bamboo_lumber').click()
  await assertCleanVietnamesePanel(pmPanel)

  if (process.env.CAPTURE_M4_SCREENSHOT === '1') {
    await page.getByTestId('m4-tab-profession').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m4-profession-craft-raw.png' })
  }
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-save-now').click()
  const afterCraftSave = await readSavedM4Envelope(page)
  expect(afterCraftSave.slices.player.staminaCurrent).toBe(staminaBefore)
  expect(afterCraftSave.slices.equipment?.materials?.go_tho ?? 0).toBe(goThoBeforeCraft - 4)
  expect(afterCraftSave.slices.equipment?.materials?.go_than ?? 0).toBeGreaterThanOrEqual(2)
  expect(afterCraftSave.slices.natalWeapon?.telemetry.professionCraftsByElement.wood ?? 0).toBeGreaterThanOrEqual(1)
  expect(afterCraftSave.slices.professionEconomy?.activeJobs).toHaveLength(1)
  expect(afterCraftSave.slices.professionEconomy?.activeJobs[0]?.recipeId).toBe('wood_log_bamboo_lumber')

  // 4. Seed Silver cleanly in Save v1, verify F5 parity + Consignment Market (2% deposit + buy offer) + final F5 parity.
  await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before M4 Silver seed')
    const parsed = JSON.parse(raw) as SavedM4EnvelopeShape
    if (!parsed.slices.equipment) throw new Error('Missing equipment slice')
    parsed.slices.equipment.silver = 500
    window.localStorage.setItem(key, JSON.stringify(parsed))
  }, SAVE_STORAGE_KEY)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  const afterSeedReload = await readSavedM4Envelope(page)
  expect(afterSeedReload.slices.natalWeapon?.weaponType).toBe('sword')
  expect(afterSeedReload.slices.natalWeapon?.selectedPath).toBe('control')
  expect(afterSeedReload.slices.natalWeapon?.exp ?? 0).toBeGreaterThan(0)
  expect(afterSeedReload.slices.progression?.equippedHeartMethods.professionId).toBe('profession_moc_lam_nong')
  expect(afterSeedReload.slices.equipment?.silver).toBe(500)
  expect(afterSeedReload.slices.equipment?.materials?.go_than ?? 0).toBeGreaterThanOrEqual(2)
  expect(afterSeedReload.slices.professionEconomy?.activeJobs).toHaveLength(1)

  await page.getByTestId('btn-drawer-profession_market').click()
  await expect(pmPanel).toBeVisible()
  await page.getByTestId('m4-tab-market').click()
  await expect(pmPanel).toContainText(/Ô treo:\s*0\s*\/\s*10/)
  await expect(page.getByTestId('btn-buy-listing-seed_listing_quang_sat')).toBeVisible()
  await expect(page.getByTestId('btn-buy-listing-seed_listing_kinh_phong_blade')).toBeVisible()

  // Create listing for 1 go_than at 100 Silver (2% upfront deposit = 2 Silver -> 498 Silver).
  await page.getByTestId('select-listing-kind').selectOption('material')
  await pmPanel.locator('select.mini-select').nth(1).selectOption('go_than')
  await page.getByTestId('input-listing-qty').fill('1')
  await page.getByTestId('input-listing-price').fill('100')
  await page.getByTestId('btn-market-create-listing').click()

  await expect(pmPanel).toContainText(/Ô treo:\s*1\s*\/\s*10/)
  const afterListSave = await readSavedM4Envelope(page)
  expect(afterListSave.slices.equipment?.silver).toBe(498)
  const playerListing = afterListSave.slices.professionEconomy?.consignmentListings.find(
    (entry) => entry.sellerId === 'local_player' && entry.status === 'active',
  )
  expect(playerListing?.materialId).toBe('go_than')
  expect(playerListing?.quantity).toBe(1)
  expect(playerListing?.totalPriceSilver).toBe(100)
  expect(playerListing?.depositSilver).toBe(2)

  // Buy seeded quang_sat listing (150 Silver -> 348 Silver, +10 quang_sat).
  await page.getByTestId('btn-buy-listing-seed_listing_quang_sat').click()
  await expect(page.getByTestId('btn-buy-listing-seed_listing_quang_sat')).toHaveCount(0)
  await assertCleanVietnamesePanel(pmPanel)

  const afterBuySave = await readSavedM4Envelope(page)
  expect(afterBuySave.slices.equipment?.silver).toBe(348)
  expect(afterBuySave.slices.equipment?.materials?.quang_sat ?? 0).toBeGreaterThanOrEqual(10)

  if (process.env.CAPTURE_M4_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m4-consignment-market-raw.png' })
  }
  await page.getByTestId('btn-close-m2-drawer').click()

  // Final Save v1 & F5 reload parity verification across Natal Weapon, Profession, and Consignment Market.
  await page.getByTestId('btn-save-now').click()
  const beforeFinalReload = await readSavedM4Envelope(page)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  const afterFinalReload = await readSavedM4Envelope(page)
  expect(afterFinalReload.slices.natalWeapon?.weaponType).toBe(beforeFinalReload.slices.natalWeapon?.weaponType)
  expect(afterFinalReload.slices.natalWeapon?.selectedPath).toBe(beforeFinalReload.slices.natalWeapon?.selectedPath)
  expect(afterFinalReload.slices.natalWeapon?.exp).toBe(beforeFinalReload.slices.natalWeapon?.exp)
  expect(afterFinalReload.slices.natalWeapon?.telemetry.killsTotal).toBe(
    beforeFinalReload.slices.natalWeapon?.telemetry.killsTotal,
  )
  expect(afterFinalReload.slices.equipment?.silver).toBe(348)
  expect(afterFinalReload.slices.equipment?.materials?.quang_sat).toBe(
    beforeFinalReload.slices.equipment?.materials?.quang_sat,
  )
  expect(afterFinalReload.slices.professionEconomy?.activeJobs).toHaveLength(1)
  expect(
    afterFinalReload.slices.professionEconomy?.consignmentListings.some(
      (entry) => entry.listingId === playerListing!.listingId && entry.status === 'active',
    ),
  ).toBe(true)

  await page.getByTestId('btn-drawer-natal_weapon').click()
  await expect(page.getByTestId('natal-mingji-telemetry')).toContainText(/Hạ Địch:\s*[1-9]\d*/)
  await assertCleanVietnamesePanel(natalPanel)
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-profession_market').click()
  await page.getByTestId('m4-tab-market').click()
  await expect(pmPanel).toContainText(/Ô treo:\s*1\s*\/\s*10/)
  await expect(page.getByTestId(`btn-cancel-listing-${playerListing!.listingId}`)).toBeVisible()
  await expect(page.getByTestId('btn-buy-listing-seed_listing_quang_sat')).toHaveCount(0)
  await assertCleanVietnamesePanel(pmPanel)

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
