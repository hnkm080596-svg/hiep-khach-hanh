// Playwright MS Edge E2E vertical slice for Milestone M2 (Wuxia v3.2):
// Heart Methods DAG (co_ban_noi_cong, no xinfaLevel/manual passive pool),
// Xuat Than starter Luc Can + Body chapters, Silver NPC Merchant + 6-slot Chien Bao Pho
// (linear Ma Phu mount), Storage Bag, and V3 Instant Breakthrough.

import { expect, test, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import { openMerchantCommerceHallViaNpc, sailFromVanTeDaoToThuyVan } from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'

interface SavedM2EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    clock: { lastSavedWallMs: number; lastSettledAtMs: number; totalPlaySeconds: number }
    player: {
      realmId: string
      insightCurrent: number
      totalInsightGained: number
      combatExp?: number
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
      equipped: Record<string, { locked?: boolean } | undefined>
      mountState?: { tier: number; mountId: string | null }
      unlockedBagSlots?: number
      unlockedStorageSlots?: number
      unlockedEquipmentPages?: number
      bag: Array<{ locked?: boolean }>
      materials?: Record<string, number>
      quickbarSlotItemIds?: Array<string | null>
    }
    xinfaV3?: {
      ownedScrollIds?: string[]
      xinfaDeck?: { mainScrollId: string | null; subScrollIds: string[] }
      scrollGraphsById?: Record<
        string,
        {
          nodeLevels: Record<string, number>
          netPaidInsight: number
          netPaidCombatExp?: number
          spellJingjieLevels: Record<string, number>
        }
      >
      learnedSkillIds?: string[]
      equippedSkillLoadout?: Record<string, string | null>
      unlockedPassiveIds?: string[]
      learnedSkillJingjieLevels?: Record<string, number>
    }
    unitStatsV3?: {
      realmId: string
      layer: number
      layer0BaseStats?: Record<string, number>
      insightCurrent: number
      totalInsightGained: number
      realmInsightAccumulated: number
      combatExp?: number
      silverBalance: number
    }
    bodyChaptersV3?: {
      toiCotLevel?: number
      meridianRanks: Record<string, number>
    }
    dungeonReward?: {
      dungeonClearCounts?: Record<string, number>
    }
  }
}

async function readSavedM2Envelope(page: Page): Promise<SavedM2EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM2EnvelopeShape
}

test('M2 vertical slice: Heart Methods, Body/Training, Merchant/Equipment, and V3 Instant Breakthrough', async ({
  page,
}) => {
  test.setTimeout(180_000)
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
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  // 1. Heart Methods drawer: verify 2 pure tabs (Van Hanh | Tam Phap) render clean Vietnamese labels.
  await openHudDrawer(page, 'heart_methods')
  const hmPanel = page.getByTestId('heart-method-panel')
  await expect(hmPanel).toBeVisible()
  await expect(page.getByTestId('tp-tab-van-hanh')).toBeVisible()
  await expect(page.getByTestId('tp-orbit-stage')).toBeVisible()
  await expect(hmPanel).toContainText('Vận Hành')
  await page.getByTestId('tp-tab-tam-phap').click()
  await expect(page.getByTestId('xinfa-skill-tree-tab')).toBeVisible()
  await expect(page.getByTestId('tp-tree-stage')).toBeVisible()
  await expect(page.getByTestId('tp-node-cbnc_root')).toBeVisible()
  await expect(page.getByTestId('tp-node-cbnc_luyen_hinh')).toBeVisible()
  await expect(page.getByTestId('tp-node-cbnc_dieu_khi')).toBeVisible()
  await expect(page.getByTestId('tp-node-cbnc_psv_co_ban')).toBeVisible()
  await expect(page.getByTestId('tp-node-inspector')).not.toContainText('skill.effects')
  await expect(hmPanel).toContainText('Tán Công')
  await page.getByTestId('tp-tab-van-hanh').click()
  await closeHudDrawer(page)

  // 2. Separated Hiep Tich & Luyen The drawers: Wave 36 Xuat Than (vo_gia) + co_ban_noi_cong Main root stats, zero starter talent roll, 5 chapters, zero Quan The.
  await openHudDrawer(page, 'progression')
  const progPanel = page.getByTestId('character-progression-panel')
  await expect(progPanel).toBeVisible()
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
  await expect(page.getByTestId('character-detail-scroll')).toBeVisible()
  await expect(page.getByTestId('btn-toggle-quanthe')).toHaveCount(0)
  await expect(page.getByTestId('btn-roll-starter-talent')).toHaveCount(0)
  await closeHudDrawer(page)

  await openHudDrawer(page, 'body')
  const bodyPanel = page.getByTestId('body-meridians-panel')
  await expect(bodyPanel).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-refinement')).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-meridian')).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-cycle')).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-core')).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-kim_cang')).toBeVisible()
  await expect(page.getByTestId('btn-body-chapter-meridian')).toHaveAttribute('data-locked', 'true')
  await expect(page.getByTestId('btn-body-chapter-meridian')).toBeDisabled()
  await expect(page.getByTestId('btn-body-chapter-kim_cang')).toBeDisabled()
  await expect(page.getByTestId('body-refinement-figure')).toBeVisible()
  await expect(page.getByTestId('body-progress-pct')).toBeVisible()
  await expect(bodyPanel).not.toContainText('Quán Thể')
  await expect(bodyPanel).not.toContainText('Bậc')
  await closeHudDrawer(page)

  // 3. Seed Silver & Insight cleanly into Save v1, reload, and verify Merchant + Equipment + Breakthrough Arena.
  await saveProgressViaSettings(page)
  const seededM2Save = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing save before M2 seed')
    const parsed = JSON.parse(raw) as SavedM2EnvelopeShape
    parsed.slices.player.insightCurrent = 90_000
    parsed.slices.player.totalInsightGained = 90_000
    parsed.slices.player.combatExp = 500
    if (parsed.slices.unitStatsV3) {
      parsed.slices.unitStatsV3.layer = 12
      parsed.slices.unitStatsV3.layer0BaseStats = {
        ...(parsed.slices.unitStatsV3.layer0BaseStats ?? {}),
        tiLi: 80,
        shenFa: 80,
        genGu: 80,
        neiLi: 80,
        zhiJue: 80,
        jingJue: 80,
      }
      parsed.slices.unitStatsV3.insightCurrent = 90_000
      parsed.slices.unitStatsV3.totalInsightGained = 90_000
      parsed.slices.unitStatsV3.realmInsightAccumulated = 90_000
      parsed.slices.unitStatsV3.combatExp = 500
      parsed.slices.unitStatsV3.silverBalance = 2_500
    }
    if (parsed.slices.bodyChaptersV3) {
      parsed.slices.bodyChaptersV3.toiCotLevel = 12
      for (const mId of ['doc', 'nham', 'xung', 'doi', 'am_duy', 'duong_duy', 'am_kieu', 'duong_kieu']) {
        parsed.slices.bodyChaptersV3.meridianRanks[mId] = 2
      }
    }
    if (parsed.slices.dungeonReward) {
      parsed.slices.dungeonReward.dungeonClearCounts = {
        ...(parsed.slices.dungeonReward.dungeonClearCounts ?? {}),
        dungeon_tang_kinh_cac: 1,
      }
    }
    if (parsed.slices.equipment) {
      parsed.slices.equipment.silver = 2_500
      parsed.slices.equipment.materials = {
        ...(parsed.slices.equipment.materials ?? {}),
        quang_sat: 1_250,
        thanh_tam_tra: 2,
      }
    }
    if (parsed.slices.xinfaV3) {
      const owned = new Set(parsed.slices.xinfaV3.ownedScrollIds ?? ['co_ban_noi_cong'])
      owned.add('co_ban_noi_cong')
      owned.add('giang_ho_thien_nhan_quyet')
      owned.add('giang_ho_ngu_phong_kiem_quyet')
      owned.add('giang_ho_kim_nhan_cong')
      parsed.slices.xinfaV3.ownedScrollIds = [...owned]
      parsed.slices.xinfaV3.xinfaDeck = {
        mainScrollId: 'giang_ho_thien_nhan_quyet',
        subScrollIds: ['co_ban_noi_cong'],
      }
      parsed.slices.xinfaV3.scrollGraphsById = {
        ...(parsed.slices.xinfaV3.scrollGraphsById ?? {}),
        co_ban_noi_cong: {
          nodeLevels: { cbnc_root: 2, cbnc_luyen_hinh: 2, cbnc_dieu_khi: 1 },
          netPaidInsight: 0,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
        giang_ho_thien_nhan_quyet: {
          nodeLevels: { ghtn_root: 2 },
          netPaidInsight: 0,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
        giang_ho_ngu_phong_kiem_quyet: {
          nodeLevels: { ghnpkq_root: 2, ghnpkq_skill: 2 },
          netPaidInsight: 0,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
        giang_ho_kim_nhan_cong: {
          nodeLevels: { ghknc_root: 2, ghknc_skill: 1 },
          netPaidInsight: 0,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
      }
      parsed.slices.xinfaV3.learnedSkillIds = Array.from(
        new Set([
          ...(parsed.slices.xinfaV3.learnedSkillIds ?? []),
          'skill_basic_kiem_phap',
          'skill_gh_ngu_phong_kiem_quyet',
          'skill_gh_kim_nhan_cong',
        ]),
      )
      ;(parsed.slices.xinfaV3 as Record<string, unknown>).basicSkillCastCountsById = {
        skill_basic_kiem_phap: 120,
      }
      ;(parsed.slices.xinfaV3 as Record<string, unknown>).skillCastCountsById = {
        skill_gh_kim_nhan_cong: 20,
      }
    }
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)

  await reloadWithPendingGuestSave(page, seededM2Save)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  // Verify 5-Tier Unified Manual DAG (Root-level cap on ghnpkq_skill Lv 2 == root Lv 2, zero legacy instant Jingjie btn,
  // and dual-currency timed comprehension Tam Dac + Vo Hoc on ghknc_skill Lv 1 -> 2).
  await openHudDrawer(page, 'heart_methods')
  await page.getByTestId('tp-tab-tam-phap').click()
  await page.getByTestId('tp-tile-giang_ho_ngu_phong_kiem_quyet').click()
  await page.getByTestId('tp-node-ghnpkq_skill').click()
  await expect(page.getByTestId('btn-upgrade-spell-jingjie')).toHaveCount(0)
  const tpMedal = page.getByTestId('tp-mastery-medal')
  await expect(tpMedal).toBeVisible()
  await expect(tpMedal).toHaveText('')
  await expect(tpMedal.locator('img')).toHaveAttribute('alt', 'Tâm Thủ Tương Ứng')
  await tpMedal.hover()
  await expect(page.getByTestId('wx-tooltip')).toContainText('Vô Chiêu Thắng Hữu Chiêu')
  await page.mouse.move(10, 10)
  await expect(page.getByTestId('tp-insight-readiness-bar')).toHaveCount(0)
  await expect(page.getByTestId('tp-study-need-line')).toBeVisible()
  await expect(page.getByTestId('tp-study-need-line')).toContainText('Cần:')
  await expect(page.getByTestId('tp-root-cap-warning')).toBeVisible()
  await page.getByTestId('tp-tile-giang_ho_kim_nhan_cong').click()
  await page.getByTestId('tp-node-ghknc_skill').click()
  await expect(page.getByTestId('tp-study-need-line')).toBeVisible()
  await expect(page.getByTestId('tp-study-resource-row')).toBeVisible()
  await expect(page.getByTestId('tp-study-combatexp-row')).toBeVisible()
  await page.getByTestId('btn-start-node-learning').click()
  await expect(page.getByTestId('tp-active-learning-card')).toBeVisible()
  await expect(page.getByTestId('btn-cancel-node-learning')).toHaveText('Hủy Lĩnh Ngộ')
  await page.getByTestId('btn-cancel-node-learning').click()
  await expect(page.getByTestId('tp-active-learning-card')).toHaveCount(0)
  await closeHudDrawer(page)

  // Interactive Vo Hoc drawer: 3-col layout, zero header pills, zero manual Shared Passive Pool, M3 SlotView icon grid, cast-count Lv 2 basic skill.
  await openHudDrawer(page, 'martial_arts')
  const voHocPanel = page.getByTestId('martial-arts-panel')
  await expect(voHocPanel).toBeVisible()
  await expect(page.getByTestId('vohoc-shared-passive-pool')).toHaveCount(0)
  await expect(page.getByTestId('vohoc-header-status-pills')).toHaveCount(0)
  await expect(page.getByTestId('vohoc-equipped-slots-pill')).toHaveCount(0)
  await expect(page.getByTestId('vohoc-jingjie-upgrade-btn')).toHaveCount(0)
  const libBox = await page.getByTestId('vohoc-skill-library').boundingBox()
  const centerBox = await page.getByTestId('vohoc-center-stage').boundingBox()
  const inspBox = await page.getByTestId('vohoc-skill-inspector').boundingBox()
  expect(libBox && centerBox && inspBox).toBeTruthy()
  expect(libBox!.x).toBeLessThan(centerBox!.x)
  expect(centerBox!.x).toBeLessThan(inspBox!.x)
  const voHocOverflow = await voHocPanel.evaluate((el) => el.scrollWidth > el.clientWidth + 4)
  expect(voHocOverflow).toBe(false)

  await expect(page.getByTestId('vohoc-inspector-empty')).toBeVisible()
  await expect(page.getByTestId('vohoc-detached-unequip-btn')).toHaveCount(0)

  await page.getByTestId('vohoc-slot-slot1').click()
  await page.getByTestId('vohoc-codex-skill-skill_basic_kiem_phap').click()
  await expect(page.getByTestId('vohoc-insp-name')).toContainText('Kiếm Pháp Cơ Bản')
  expect(
    await page.locator('[data-testid="vohoc-insp-type-row"] .wx-gold-word').count(),
  ).toBeGreaterThanOrEqual(1)
  await expect(page.getByTestId('vohoc-formula-expr')).toContainText('Dựa trên: Ngoại công · Tý Lực & Binh Khí')
  await expect(page.getByTestId('vohoc-skill-inspector')).not.toContainText('Nền kình')
  await expect(page.getByTestId('vohoc-skill-inspector')).not.toContainText('Cộng thêm')
  await expect(page.getByTestId('vohoc-active-tier-crest')).toBeVisible()
  await expect(page.locator('.vh-meridian-rail')).toBeVisible()
  const equipBtn = page.getByTestId('vohoc-detached-equip-btn')
  if (await equipBtn.isVisible()) {
    await equipBtn.click()
  }
  const upgradeBasicBtn = page.getByTestId('vohoc-upgrade-basic-btn')
  await expect(upgradeBasicBtn).toBeVisible()
  await upgradeBasicBtn.click()
  const tier2Chip = page.getByTestId('vohoc-jingjie-tier-2')
  await expect(tier2Chip).toHaveClass(/met/)
  await expect(page.locator('.vh-meridian-rail-fill')).toBeVisible()
  const nextSummaryLine = page.getByTestId('vohoc-next-tier-summary')
  const nextSummaryRect = await nextSummaryLine.boundingBox()
  expect(nextSummaryRect && nextSummaryRect.height).toBeLessThanOrEqual(22)
  await expect(tier2Chip).toHaveAttribute('aria-label', 'Tâm Thủ Tương Ứng')
  await expect(tier2Chip).not.toContainText('1.25x')
  await tier2Chip.hover()
  const tierTip = page.getByTestId('wx-tooltip')
  await expect(tierTip).toBeVisible()
  await expect(tierTip).toContainText('Tâm Thủ Tương Ứng')
  await expect(tierTip).not.toContainText('1.25x')
  await expect(page.getByTestId('vohoc-slot-slotQ')).toHaveCount(0)
  await page.getByTestId('vohoc-slot-slot3').hover()
  await expect(tierTip).toContainText('Thân · Kỹ năng Thân Pháp')
  await expect(tierTip).not.toContainText('Ô Trống')
  await expect(page.getByTestId('vohoc-slot-slot2')).toHaveCount(0)
  await expect(page.getByTestId('vohoc-slot-slot4')).toHaveCount(0)
  await page.getByTestId('vohoc-slot-slot3').click()
  await expect(page.getByTestId('vohoc-slot-slot3')).toHaveAttribute('aria-pressed', 'true')
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await openHudDrawer(page, 'martial_arts')
  await expect(page.getByTestId('vohoc-inspector-empty')).toBeVisible()
  await expect(page.getByTestId('vohoc-detached-unequip-btn')).toHaveCount(0)
  await page.getByTestId('vohoc-slot-slot1').click()
  await expect(page.getByTestId('vohoc-slot-slot1')).toContainText('Kiếm Pháp Cơ Bản')
  await expect(page.getByTestId('vohoc-jingjie-tier-2')).toHaveClass(/met/)
  await expect(page.getByTestId('vohoc-shared-passive-pool')).toHaveCount(0)
  await closeHudDrawer(page)

  // Sail to Thuy Van Tran & walk main avenue to NPC Merchant (select octagon slot -> buy in Appraisal inspector).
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
  await expect(page.getByTestId('merchant-panel')).toBeVisible()
  await page.getByTestId('merchant-slot-shop_postnatal_weapon_iron_blade').click()
  await page.getByTestId('btn-buy-shop_postnatal_weapon_iron_blade').click()
  await page.getByTestId('merchant-slot-shop_postnatal_armor_leather_vest').click()
  await page.getByTestId('btn-buy-shop_postnatal_armor_leather_vest').click()
  await closeHudDrawer(page)

  // Open Equipment panel (Trang Bi + Tru Vat), verify 6-slot Chien Bao Pho paperdoll, Ma Phu summary, zero Forge controls, 0-overflow geometry, and Storage bag.
  await openHudDrawer(page, 'equipment')
  const eqPanel = page.getByTestId('equipment-panel')
  await expect(eqPanel).toBeVisible()
  await expect(page.getByTestId('chien-bao-pho-buttons')).toBeVisible()
  await expect(page.getByTestId('btn-equip-page-0')).toBeVisible()
  await expect(page.getByTestId('btn-equip-page-1')).toBeVisible()
  await expect(page.getByTestId('btn-equip-page-2')).toBeVisible()
  await expect(page.getByTestId('paperdoll-mount-summary')).toBeVisible()
  await expect(page.getByTestId('paperdoll-slot-mount')).toHaveCount(0)
  await expect(page.getByTestId('eq-tab-storage')).toBeVisible()
  await expect(page.getByTestId('btn-enhance-weapon')).toHaveCount(0)

  const drawerBody = page.locator('.m2-drawer-body')
  const gearOverflow = await drawerBody.evaluate((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
  expect(gearOverflow).toBe(false)
  const bagCardOverflow = await page.getByTestId('equipment-bag-card').evaluate((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
  expect(bagCardOverflow).toBe(false)

  const bagCells = page.getByTestId('eq-bag-grid').locator('.bag-cell')
  await expect(bagCells).toHaveCount(40)
  const firstBagCellBox = await bagCells.first().boundingBox()
  expect(firstBagCellBox).not.toBeNull()
  expect(Math.abs(firstBagCellBox!.width - firstBagCellBox!.height)).toBeLessThanOrEqual(2)

  const bagItemButtons = eqPanel.locator('[data-testid^="bag-item-"]')
  await bagItemButtons.first().hover()
  const eqTooltip = page.getByTestId('equipment-hover-tooltip')
  await expect(eqTooltip).toBeVisible()
  const eqTipBox = await eqTooltip.boundingBox()
  expect(eqTipBox).not.toBeNull()
  expect(eqTipBox!.x).toBeGreaterThanOrEqual(0)
  expect(eqTipBox!.y).toBeGreaterThanOrEqual(0)
  expect(eqTipBox!.x + eqTipBox!.width).toBeLessThanOrEqual(1600)
  expect(eqTipBox!.y + eqTipBox!.height).toBeLessThanOrEqual(900)

  // Toggle Lock Mode -> lock first bought weapon -> exit Lock Mode -> equip both bought items (no phantom tooltip).
  const lockToggleBtn = page.getByTestId('equipment-lock-mode-toggle')
  await lockToggleBtn.click()
  await bagItemButtons.first().click()
  await expect(lockToggleBtn).toContainText('1/10')
  await lockToggleBtn.click()

  // Equip locked bought weapon (cell 0; swapped starter saber appends to end, leather vest shifts to cell 0) + vest, then move mouse off bag grid so hover tooltip clears cleanly.
  await bagItemButtons.first().click()
  await bagItemButtons.first().click()
  await page.mouse.move(10, 10)
  await expect(eqTooltip).toHaveCount(0)
  const afterEquipSave = await readSavedM2Envelope(page)
  expect(afterEquipSave.slices.equipment?.equipped.weapon?.locked).toBe(true)
  expect(afterEquipSave.slices.equipment?.equipped.mount).toBeUndefined()
  expect(afterEquipSave.slices.equipment?.mountState?.tier).toBe(0)

  // Switch to Tru Vat (Storage Bag): verify 0 overflow, edge-to-edge square cells matching Trang Bi, 1,000/stack split, tooltip & split Dan Duoc / Tuu Thuc tabs.
  await page.getByTestId('eq-tab-storage').click()
  await expect(page.getByTestId('storage-bag-tab')).toBeVisible()
  const storageOverflow = await drawerBody.evaluate((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
  expect(storageOverflow).toBe(false)
  const storageCells = page.getByTestId('storage-grid').locator('.storage-cell')
  const storageCellCount = await storageCells.count()
  expect(storageCellCount).toBeGreaterThanOrEqual(42)
  const firstStorageBox = await storageCells.first().boundingBox()
  const storageGridBox = await page.getByTestId('storage-grid').boundingBox()
  expect(firstStorageBox).not.toBeNull()
  expect(storageGridBox).not.toBeNull()
  expect(Math.abs(firstStorageBox!.width - firstStorageBox!.height)).toBeLessThanOrEqual(2)
  await expect(page.getByTestId('storage-qty-quang_sat')).toHaveText('1000')
  await expect(page.getByTestId('storage-qty-quang_sat#1')).toHaveText('250')

  await page.getByTestId('storage-item-quang_sat').hover()
  const stTooltip = page.getByTestId('storage-hover-tooltip')
  await expect(stTooltip).toBeVisible()
  const stTipBox = await stTooltip.boundingBox()
  expect(stTipBox).not.toBeNull()
  expect(stTipBox!.x).toBeGreaterThanOrEqual(0)
  expect(stTipBox!.y).toBeGreaterThanOrEqual(0)
  expect(stTipBox!.x + stTipBox!.width).toBeLessThanOrEqual(1600)
  expect(stTipBox!.y + stTipBox!.height).toBeLessThanOrEqual(900)

  await expect(page.getByTestId('storage-subtab-pills')).toBeVisible()
  await page.getByTestId('storage-subtab-food_wine').click()
  await page.getByTestId('storage-item-thanh_tam_tra').click()
  await expect(page.getByTestId('world-chat-peek')).toBeVisible()
  await expect(page.getByTestId('storage-qty-thanh_tam_tra')).toHaveText('1')
  await closeHudDrawer(page)

  // 4. Phuong An 2: Organic Automatic Canh Gioi promotion & Appraisal Drawer (0 Breakthrough button, 0 blocking FX) + F5 persistence.
  await openHudDrawer(page, 'realm')
  await expect(page.getByTestId('realm-breakthrough-panel')).toBeVisible()
  await expect(page.getByTestId('breakthrough-arena-hud')).toHaveCount(0)
  await expect(page.getByTestId('btn-open-breakthrough-req')).toHaveCount(0)
  await expect(page.getByTestId('breakthrough-requirement-dialog')).toHaveCount(0)
  await expect(page.getByTestId('breakthrough-fx-layer')).toHaveCount(0)
  await expect(page.getByTestId('realm-appraisal-commentary')).toBeVisible()
  await expect(page.getByTestId('realm-milestone-history')).toBeVisible()
  await expect(page.getByTestId('realm-history-innate')).toBeVisible()
  await expect(page.getByTestId('realm-history-grandmaster')).toBeVisible()
  await closeHudDrawer(page)
  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Tông Sư', { timeout: 10_000 })
  await closeHudDrawer(page)

  // F5 reload preserves automatic Canh Gioi progress cleanly with zero legacy Do Kiep Arena (and spawns at Van Te Dao home).
  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Tông Sư', { timeout: 10_000 })
  await closeHudDrawer(page)
  await expect(page.getByTestId('breakthrough-arena-hud')).toHaveCount(0)
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  await saveProgressViaSettings(page)
  const postBreakthroughSave = await readSavedM2Envelope(page)
  expect(postBreakthroughSave.slices.world.currentZoneId).toBe('tieu_vien_gia_vien')
  expect(postBreakthroughSave.slices.player.realmId).toBe('grandmaster')
  expect(postBreakthroughSave.slices.player.totalInsightGained).toBeGreaterThanOrEqual(90_000)
  expect(postBreakthroughSave.slices.equipment?.equipped.weapon?.locked).toBe(true)

  // Verify live WorldM2DrawerHost Bag & Storage per-slot expansion (+1 slot) cleanly updates capacity, pagers & save state in Innate realm.
  await openHudDrawer(page, 'equipment')
  await expect(page.getByTestId('eq-bag-capacity')).toContainText('/40')
  await expect(page.getByTestId('eq-bag-page-label')).toHaveText('1/1')
  await page.getByTestId('eq-bag-expand-btn').click()
  await expect(page.getByTestId('bag-expand-popover')).toBeVisible()
  await page.getByTestId('btn-confirm-bag-expand').click()
  await expect(page.getByTestId('eq-bag-capacity')).toContainText('/41')
  await expect(page.getByTestId('eq-bag-page-label')).toHaveText('1/2')
  await page.getByTestId('eq-bag-page-next').click()
  await expect(page.getByTestId('eq-bag-page-label')).toHaveText('2/2')
  await page.getByTestId('eq-tab-storage').click()
  await expect(page.getByTestId('storage-slot-capacity')).toContainText('/70')
  await expect(page.getByTestId('storage-page-label')).toHaveText('1/1')
  await page.getByTestId('storage-expand-btn').click()
  await expect(page.getByTestId('bag-expand-popover')).toBeVisible()
  await page.getByTestId('btn-confirm-bag-expand').click()
  await expect(page.getByTestId('storage-slot-capacity')).toContainText('/71')
  await expect(page.getByTestId('storage-page-label')).toHaveText('1/2')
  await page.getByTestId('storage-page-next').click()
  await expect(page.getByTestId('storage-page-label')).toHaveText('2/2')
  await closeHudDrawer(page)
  await page.getByTestId('btn-quick-slot-empty-0').click()
  await expect(page.getByTestId('quickbar-picker-popover')).toBeVisible()
  await page.getByTestId('btn-quickbar-pick-thanh_tam_tra').click()
  await expect(page.getByTestId('btn-quick-consumable-thanh_tam_tra')).toBeVisible()
  await saveProgressViaSettings(page)
  const postUnlockSave = await readSavedM2Envelope(page)
  expect(postUnlockSave.slices.equipment?.unlockedBagSlots).toBe(41)
  expect(postUnlockSave.slices.equipment?.unlockedStorageSlots).toBe(71)
  expect(postUnlockSave.slices.equipment?.quickbarSlotItemIds).toEqual(['thanh_tam_tra', null, null, null])

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 30_000)
  await expect(page.getByTestId('btn-quick-consumable-thanh_tam_tra')).toBeVisible()

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
