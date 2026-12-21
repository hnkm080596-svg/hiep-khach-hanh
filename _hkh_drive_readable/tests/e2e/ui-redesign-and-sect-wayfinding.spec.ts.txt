// Real-browser Playwright verification for Wuxia v3.4 Concept B UI contracts:
// Xuat Than starter Luc Can (vo_gia + co_ban_noi_cong), 2-tab Bespoke 5-Sect UI (2 live + 3 locked "Chua Mo")
// + physical Mountain Gate join at Vo Dang Son, 4-group Giang Ho Chi + locked Tu Y Phuc,
// Van Te Dao [E] Real Forging & Noi Cong station, NPC-gated Commerce Hall (Guest-locked Cho Ky Gui), and Bi Canh.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  interactVanTeDaoSpotWithE,
  openMerchantCommerceHallViaNpc,
  sailFromVanTeDaoToThuyVan,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:sects|merchant|market|jianghu|dungeons|bestiary|quests|achievements|titles|wardrobe|v3|world|npc)\.[a-zA-Z0-9_]+/

async function assertCleanVisiblePanel(panel: Locator): Promise<void> {
  await expect(panel).toBeVisible()
  const txt = (await panel.innerText()).trim()
  expect(txt.length).toBeGreaterThan(20)
  expect(txt).not.toContain('|')
  expect(txt).not.toMatch(LEAKED_I18N_RE)
  expect(txt).not.toMatch(/\b(?:undefined|NaN)\b/)

  // Verify no child WuxiaCard collapsed vertically inside scrollable flex panels.
  const collapsedCards = await panel.evaluate((root) => {
    const cards = Array.from(root.querySelectorAll<HTMLElement>('.wx-card'))
    return cards
      .filter((el) => {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden') return false
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height < 36
      })
      .map((el) => el.getAttribute('data-testid') || el.className)
  })
  expect(collapsedCards).toEqual([])
}

async function capturePanelProof(page: Page, name: string): Promise<void> {
  if (process.env.CAPTURE_UI_PROOF === '1') {
    await page.screenshot({ path: `test-results/ui-proof-${name}.png` })
  }
}

test('Wuxia v3.2 UI: Xuat Than starter stats, 2-Tab Bespoke 5-Sect UI (3 locked), Guiding Wind, Giang Ho Chi, Commerce Hall & Bi Canh', async ({
  page,
}) => {
  test.setTimeout(240_000)
  const errors: string[] = []
  const intlifyWarns: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    const txt = msg.text()
    if (msg.type() === 'error') errors.push(`console.error: ${txt}`)
    if (txt.includes('[intlify]')) intlifyWarns.push(txt)
  })

  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)

  // 1. Starter Luc Can from default Xuat Than (vo_gia: tiLi=4, shenFa=2, genGu=4) + co_ban_noi_cong Main root (+1 all 6 Luc Can) + starter Postnatal weapon sub-affix floor.
  await openHudDrawer(page, 'progression')
  const expectedStarterMinimums: Readonly<Record<string, number>> = {
    tiLi: 5,
    shenFa: 3,
    genGu: 5,
    neiLi: 1,
    zhiJue: 1,
    jingJue: 1,
  }
  for (const [statKey, minVal] of Object.entries(expectedStarterMinimums)) {
    const actual = Number((await page.getByTestId(`stat-val-${statKey}`).innerText()).trim())
    expect(actual).toBeGreaterThanOrEqual(minVal)
    expect(actual).toBeLessThanOrEqual(minVal + 6)
  }
  await expect(page.getByTestId('btn-roll-starter-talent')).toHaveCount(0)
  await closeHudDrawer(page)

  // 2. Van Te Dao stations via [E] proximity: Real Forging (zero fake practice button) & Noi Cong drill (Tinh Luc + Layer-0 parity).
  await interactVanTeDaoSpotWithE(page, { x: 2555, y: 1443 }, 'cong-tuong-forge-panel')
  await expect(page.getByTestId('btn-forge-practice-cong-tuong')).toHaveCount(0)
  await page.getByTestId('forge-mode-craft').click()
  await expect(page.getByTestId('btn-forge-craft-equipment')).toBeVisible()
  await closeHudDrawer(page)

  await interactVanTeDaoSpotWithE(page, { x: 2295, y: 1623 }, 'island-station-modal')
  await expect(page.getByTestId('btn-station-start-activity')).toContainText('Tinh Lực')
  await expect(page.getByTestId('btn-station-start-activity')).not.toContainText('Hoạt Lực')
  await expect(page.getByTestId('station-noi-cong-progress')).toContainText('0 / 300')
  await expect(page.getByTestId('chu-thien-missing-scroll-hint')).toHaveCount(0)
  await expect(page.getByTestId('btn-toggle-chu-thien-cultivation')).toBeVisible()
  await page.getByTestId('btn-close-island-station').click()
  await expect(page.getByTestId('island-station-modal')).toBeHidden()

  // 3. Giang Ho Chi: 4-group quests (Daily/Weekly/Random + Achievements), RQ-COM-03 octagonal slots, and locked Tu Y Phuc ("Chua Mo").
  await openHudDrawer(page, 'jianghu_chronicle')
  const jhPanel = page.getByTestId('jianghu-chronicle-panel')
  await assertCleanVisiblePanel(jhPanel)
  await expect(page.getByTestId('daily-nhan-du-board')).toBeVisible()
  await expect(page.getByTestId('quest-reward-slots')).toBeVisible()
  await expect(page.getByTestId('quest-filter-sect_profession')).toHaveCount(0)
  await expect(page.getByTestId('btn-trigger-encounter')).toHaveCount(0)
  await expect(page.getByTestId('quest-card-DQ-01')).toBeVisible()
  await page.getByTestId('quest-filter-recurring_weekly').click()
  await expect(page.getByTestId('quest-card-WK-01')).toBeVisible()
  await page.getByTestId('quest-filter-random').click()
  await expect(page.getByTestId('quest-random-empty-archive')).toBeVisible()
  await expect(page.getByTestId('quest-random-archive-overview')).toBeVisible()
  await expect(page.getByTestId('quest-card-RQ-COM-03')).toHaveCount(0)
  await expect(page.getByTestId('server-encounter-box')).toHaveCount(0)
  await page.getByTestId('quest-filter-all').click()
  await expect(page.getByTestId('quest-card-DQ-01')).toBeVisible()
  await expect(page.getByTestId('quest-reward-slots')).toBeVisible()
  await capturePanelProof(page, 'giang-ho-chi-quests')

  await page.getByTestId('m5-tab-achievements').click()
  await expect(page.getByTestId('achievements-tab-panel')).toBeVisible()
  await expect(page.getByTestId('badge-consignment-slot-bonus')).toHaveCount(0)
  await expect(page.getByTestId('ach-page-label')).toHaveText('1/2')
  await page.getByTestId('ach-page-next').click()
  await expect(page.getByTestId('ach-page-label')).toHaveText('2/2')
  await page.getByTestId('ach-page-prev').click()
  await assertCleanVisiblePanel(jhPanel)

  await page.getByTestId('m5-tab-titles').click()
  await expect(page.getByTestId('titles-tab-panel')).toBeVisible()
  await assertCleanVisiblePanel(jhPanel)

  await page.getByTestId('m5-tab-wardrobe').click()
  await expect(page.getByTestId('wardrobe-tab-coming-soon')).toHaveText('Chưa Mở')
  await expect(page.getByTestId('wardrobe-locked-placeholder')).toBeVisible()
  await expect(page.getByTestId('wardrobe-locked-badge')).toHaveText('Chưa Mở')
  await expect(page.getByTestId('btn-gacha-pull-1')).toHaveCount(0)
  await assertCleanVisiblePanel(jhPanel)
  expect(await jhPanel.innerText()).not.toContain('vo_mon_nam_ba026')
  await closeHudDrawer(page)

  // 4. Sail to Thuy Van Tran, walk main avenue to town Merchant NPC -> Thuong Hoi, Guest-locked Cho Ky Gui & Ma Phu merged hall.
  await sailFromVanTeDaoToThuyVan(page)
  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 534, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1204, stopRadius: 42 },
      { x: 1237, y: 1125, stopRadius: 55 },
    ],
    'merchant',
  )
  const commercePanel = page.getByTestId('commerce-hall-panel')
  await assertCleanVisiblePanel(commercePanel)
  await expect(page.getByTestId('merchant-appraisal-card')).toBeVisible()
  expect(await page.locator('.insp-sub').innerText()).toContain('Đao')
  await page.getByTestId('merchant-slot-shop_innate_weapon_fine_jian').click()
  expect(await page.getByTestId('merchant-appraisal-card').innerText()).toContain('\u2717')
  await expect(page.getByTestId('btn-buy-shop_innate_weapon_fine_jian')).toBeDisabled()
  await capturePanelProof(page, 'commerce-merchant')

  await page.getByTestId('commerce-tab-consignment').click()
  await assertCleanVisiblePanel(commercePanel)
  await expect(page.getByTestId('consignment-guest-lock-card')).toBeVisible()
  await expect(page.getByTestId('btn-market-create-listing')).toHaveCount(0)
  await capturePanelProof(page, 'commerce-consignment')

  await page.getByTestId('commerce-tab-mount').click()
  await assertCleanVisiblePanel(commercePanel)
  await closeHudDrawer(page)

  // 5. Bi Canh 7-dungeon selector, detail scroll, live 3D arena entry (zero 1-click cheat clear), Bestiary & Offers.
  await openHudDrawer(page, 'dungeon_bestiary')
  const dgPanel = page.getByTestId('dungeon-bestiary-panel')
  await assertCleanVisiblePanel(dgPanel)
  await expect(dgPanel.locator('[data-testid^="dungeon-card-"]')).toHaveCount(7)
  await expect(dgPanel).toContainText('Trân Thảo Thâm Cốc')
  await expect(dgPanel).not.toContainText('Dược Vương Cốc')
  await expect(page.getByTestId('dungeon-reward-slots')).toBeVisible()
  await page.getByTestId('btn-dungeon-enter-dungeon_tang_kinh_cac').click()
  await expect(page.getByTestId('dungeon-bestiary-panel')).toHaveCount(0)
  await openHudDrawer(page, 'dungeon_bestiary')
  await expect(page.getByTestId('active-dungeon-banner')).toBeVisible()
  await expect(page.getByTestId('btn-dungeon-clear-active')).toHaveCount(0)
  const activeOverflow = await dgPanel.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight))
  expect(activeOverflow).toBe(0)
  await capturePanelProof(page, 'bi-canh-dungeons')
  await page.getByTestId('btn-dungeon-abandon-active').click()
  await expect(page.getByTestId('dungeon-bestiary-panel')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Thủy Vân Trấn', { timeout: 20_000 })
  await openHudDrawer(page, 'dungeon_bestiary')
  await expect(page.getByTestId('active-dungeon-banner')).toHaveCount(0)

  await page.getByTestId('m6-tab-bestiary').click()
  await assertCleanVisiblePanel(dgPanel)
  await page.getByTestId('m6-tab-offers').click()
  await assertCleanVisiblePanel(dgPanel)
  await closeHudDrawer(page)

  // 6. 2-Tab Bespoke 5-Sect UI: 5 unique themes, 3 sects locked "Chua Mo", Guiding Wind wayfinding, & physical Vo Dang Mountain Gate join.
  await openHudDrawer(page, 'sect')
  const sectPanel = page.getByTestId('sect-panel')
  await assertCleanVisiblePanel(sectPanel)

  const tabIntro = page.getByTestId('sect-tab-intro')
  const tabSanctum = page.getByTestId('sect-tab-sanctum')
  await expect(tabIntro).toBeVisible()
  await expect(tabSanctum).toBeVisible()
  await expect(tabSanctum).toBeDisabled()
  await expect(page.getByTestId('sect-sanctum-lock-reason')).toHaveCount(0)
  await expect(page.getByTestId('m2-drawer-help-btn')).toBeVisible()

  const expectedSects = [
    { id: 'thieu_lam', layout: 'altar_symmetrical', locked: false },
    { id: 'vo_dang', layout: 'taiji_dual_polarity', locked: false },
    { id: 'ngu_doc', layout: 'arcane_asymmetric', locked: true },
    { id: 'dao_hoa_dao', layout: 'pavilion_gallery', locked: true },
    { id: 'cai_bang', layout: 'brotherhood_ledger', locked: true },
  ] as const

  const borderColors = new Set<string>()
  for (const s of expectedSects) {
    const card = page.getByTestId(`sect-card-${s.id}`)
    await expect(card).toBeVisible()
    if (s.locked) {
      await expect(card).toBeDisabled()
      await expect(page.getByTestId(`sect-coming-soon-${s.id}`)).toHaveText('Chưa Mở')
      await expect(page.getByTestId(`sect-locked-box-${s.id}`)).toHaveCount(0)
      continue
    }
    await card.click()
    const showcase = page.getByTestId('sect-intro-showcase')
    await expect(showcase).toHaveAttribute('data-sect-theme', s.id)
    await expect(showcase).toHaveAttribute('data-sect-layout', s.layout)
    await expect(showcase.getByTestId('sect-backdrop-image')).toBeVisible()
    await expect(page.getByTestId(`sect-locked-box-${s.id}`)).toHaveCount(0)
    await expect(page.getByTestId('sect-mountain-gate-required')).toBeVisible()
    await expect(page.getByTestId(`btn-enroll-${s.id}`)).toBeDisabled()
    const borderColor = await showcase.evaluate((el) => window.getComputedStyle(el).borderColor)
    borderColors.add(borderColor)
    await capturePanelProof(page, `sect-intro-${s.id}`)
  }
  expect(borderColors.size).toBe(2)

  // Verify Goi A Vo Dang Son HQ display title in SectIntroTab (legacy HUD Guiding Wind pill removed),
  // then travel physically to Vo Dang Son Mountain Gate -> enroll & unlock Tab 2 Taiji Sanctum.
  await page.getByTestId('sect-card-vo_dang').click()
  await expect(page.getByTestId('sect-intro-showcase')).toContainText('Võ Đang Sơn')
  await expect(page.getByTestId('btn-guide-sect-vo_dang')).toHaveCount(0)
  await expect(page.getByTestId('hud-guiding-wind-pill')).toHaveCount(0)
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const voDangSeedSave = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing Guest Save before Vo Dang travel')
    const parsed = JSON.parse(raw) as {
      slices: {
        world: { unlockedZoneIds: string[]; unlockedRelayStationIds: string[] }
        equipment?: { silver: number }
        unitStatsV3?: { silverBalance: number }
      }
    }
    parsed.slices.world.unlockedZoneIds = Array.from(
      new Set([...(parsed.slices.world.unlockedZoneIds ?? []), 'town_gia_hung', 'foot_vo_dang', 'sect_vo_dang']),
    )
    parsed.slices.world.unlockedRelayStationIds = Array.from(
      new Set([...(parsed.slices.world.unlockedRelayStationIds ?? []), 'relay_town_gia_hung', 'relay_vo_dang_tu_tieu']),
    )
    if (parsed.slices.equipment) parsed.slices.equipment.silver = Math.max(parsed.slices.equipment.silver, 200)
    if (parsed.slices.unitStatsV3) parsed.slices.unitStatsV3.silverBalance = Math.max(parsed.slices.unitStatsV3.silverBalance, 200)
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)
  await reloadWithPendingGuestSave(page, voDangSeedSave)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  await sailFromVanTeDaoToThuyVan(page)
  await travelRelayFromMainland(page, 'relay_vo_dang_tu_tieu', 'Huyền Nhạc Sơn Lộ', 'foot_vo_dang')
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2015, y: 980, stopRadius: 42, timeoutMs: 14_000 },
      { x: 1564, y: 980, stopRadius: 42, timeoutMs: 16_000 },
      { x: 1564, y: 700, stopRadius: 42, timeoutMs: 16_000 },
      { x: 1564, y: 114, stopRadius: 36, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )
  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Sơn', { timeout: 60_000 })
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })

  await openHudDrawer(page, 'sect')
  await page.getByTestId('sect-card-vo_dang').click()
  await expect(page.getByTestId('btn-trial-vo_dang')).toHaveCount(0)
  await expect(page.getByTestId('btn-enroll-vo_dang')).toBeEnabled()
  await page.getByTestId('btn-enroll-vo_dang').click()
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Võ Đang Phái')
  await expect(page.getByTestId('sect-tab-sanctum')).toBeEnabled()
  await expect(page.getByTestId('sect-sanctum-lock-reason')).toHaveCount(0)
  await expect(page.getByTestId('m2-drawer-help-btn')).toBeVisible()
  const sanctum = page.getByTestId('sect-active-view')
  await expect(sanctum).toBeVisible()
  await expect(sanctum).toHaveAttribute('data-sect-theme', 'vo_dang')
  await expect(sanctum).toHaveAttribute('data-sect-layout', 'taiji_dual_polarity')
  await assertCleanVisiblePanel(page.getByTestId('sect-panel'))
  const voDangText = await sanctum.innerText()
  expect(voDangText).not.toContain('Phật Pháp')
  expect(voDangText).not.toContain('Tàng Kinh Các')
  expect(voDangText).not.toContain('Gánh Lệ Khí')
  expect(voDangText).toContain('Hiệp Nghĩa Tâm')
  await expect(page.getByTestId('sect-codex-count')).toBeVisible()
  await expect(page.getByTestId('sect-auto-duties-list')).toBeVisible()
  await capturePanelProof(page, 'sect-sanctum-vo_dang')
  await closeHudDrawer(page)

  expect(errors).toEqual([])
  expect(intlifyWarns).toEqual([])
})
