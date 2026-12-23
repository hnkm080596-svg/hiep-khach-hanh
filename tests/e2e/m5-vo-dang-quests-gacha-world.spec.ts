// Playwright E2E vertical slice for Milestone M5:
// Wave 2 full-scene world travel (Thach Khe -> Thuy Van -> Truong Dinh -> Trung Chau -> Huyen Nhac -> Vo Dang Son),
// on-foot Wave 2 relay unlocks, Sect #2 Vo Dang Phai enrollment/duties/alcohol-allowed check,
// 5-tier quests + random encounters + 0 complete-gear drops + receipt idempotency,
// achievements, locked Tu Y Phuc ("Chua Mo"), Save v3 / F5 reload parity,
// and compressed screenshot proof when CAPTURE_M5_SCREENSHOT=1.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:quests|achievements|titles|wardrobe|m5|sects|heartMethods|skills|passives|world|portals|relay|jianghu|cosmetics)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

interface SavedM5EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    player: {
      realmId: string
      insightCurrent: number
      combatExp: number
      spritePackId: string
    }
    world: {
      currentZoneId: string
      position: { x: number; y: number }
      unlockedZoneIds: string[]
      unlockedRelayStationIds: string[]
    }
    equipment?: {
      silver: number
      bag: unknown[]
    }
    sect?: {
      activeSectId: string | null
      contribution: number
    }
    xinfaV3?: {
      ownedScrollIds?: string[]
    }
    wuxiaContent?: {
      questReceipts: Record<string, { claimedAtMs: number; branchChoiceId?: string }>
      activeQuests: { questId: string }[]
      recurringSchedule?: {
        dailyActivityPoints?: number
        claimedDailyIds?: string[]
        claimedDailyChestThresholds?: number[]
      }
      randomEncounters: {
        commonClaimedToday: number
        legendaryPityScore: number
      }
      achievementReceipts: Record<string, number>
      unlockedTitleIds: string[]
      equippedTitleId: string | null
      cosmeticGacha: {
        outfitTokens: number
        cosmeticSilk: number
        totalPulls: number
        pitySinceDia: number
        ownedOutfitIds: string[]
        equippedOutfitId: string
      }
    }
  }
}

interface WorldDiagnostics {
  zoneId: string | null
  playerPos: { x: number; y: number } | null
  worldView: { x: number; y: number; width: number; height: number } | null
  textureKeys: string[]
  npcCount: number
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
  portals: { id: string; x: number; y: number; targetZoneId: string }[]
  playerLoadedPackId: string | null
  playerTextureKey: string | null
  loadedCelPackIds: string[]
  blocksAlcoholConsumables: boolean | null
}

test.use({ viewport: { width: 1280, height: 720 } })

async function readSavedM5Envelope(page: Page): Promise<SavedM5EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM5EnvelopeShape
}

async function readSimTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return raw ? Number(raw) : 0
}

async function assertCleanVietnamesePanel(locator: Locator): Promise<void> {
  const text = await locator.innerText()
  expect(text.trim().length).toBeGreaterThan(20)
  expect(text).not.toMatch(LEAKED_I18N_RE)
  expect(text).not.toMatch(BROKEN_VALUE_RE)
}

async function readWorldDiagnostics(page: Page): Promise<WorldDiagnostics> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            activeRenderedZoneId?: string
            activeZoneDef?: {
              id?: string
              portals?: { id: string; x: number; y: number; targetZoneId: string }[]
            }
            initData?: {
              coordinator?: {
                getSnapshot?: () => { zoneId: string }
                getSectStateSnapshot?: () => { gauge?: { blocksAlcoholConsumables?: boolean } }
                getResolvedWorldZone?: (zoneId: string) => {
                  portals?: { id: string; x: number; y: number; targetZoneId: string }[]
                } | undefined
              }
            }
            playerRenderer?: {
              container?: { x: number; y: number }
              loadedPack?: { packId?: string } | null
              bodySprite?: { texture?: { key?: string } } | null
            }
            npcRenderer?: { nodes?: unknown[] }
            zoneBuilder?: {
              placedDepthCount?: number
              hasWaterSurface?: boolean
              glowLightCount?: number
            }
            cameras?: {
              main?: {
                worldView?: { x: number; y: number; width: number; height: number }
              }
            }
            textures?: { getTextureKeys?: () => string[] }
            getLoadedCelPackIds?: () => string[]
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('WorldScene')
    const zoneId =
      scene?.activeZoneDef?.id ??
      scene?.initData?.coordinator?.getSnapshot?.().zoneId ??
      scene?.activeRenderedZoneId ??
      null
    const resolvedZone =
      zoneId && scene?.initData?.coordinator?.getResolvedWorldZone
        ? scene.initData.coordinator.getResolvedWorldZone(zoneId)
        : scene?.activeZoneDef
    const portals = (resolvedZone?.portals ?? scene?.activeZoneDef?.portals ?? []).map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      targetZoneId: p.targetZoneId,
    }))
    const container = scene?.playerRenderer?.container
    const worldView = scene?.cameras?.main?.worldView
    const gauge = scene?.initData?.coordinator?.getSectStateSnapshot?.().gauge
    return {
      zoneId,
      playerPos: container ? { x: container.x, y: container.y } : null,
      worldView: worldView
        ? { x: worldView.x, y: worldView.y, width: worldView.width, height: worldView.height }
        : null,
      textureKeys: scene?.textures?.getTextureKeys?.() ?? [],
      npcCount: scene?.npcRenderer?.nodes?.length ?? 0,
      hasWaterSurface: Boolean(scene?.zoneBuilder?.hasWaterSurface),
      placedDepthCount: scene?.zoneBuilder?.placedDepthCount ?? 0,
      glowLightCount: scene?.zoneBuilder?.glowLightCount ?? 0,
      portals,
      playerLoadedPackId: scene?.playerRenderer?.loadedPack?.packId ?? null,
      playerTextureKey: scene?.playerRenderer?.bodySprite?.texture?.key ?? null,
      loadedCelPackIds: scene?.getLoadedCelPackIds?.() ?? [],
      blocksAlcoholConsumables:
        typeof gauge?.blocksAlcoholConsumables === 'boolean' ? gauge.blocksAlcoholConsumables : null,
    }
  })
}

async function waitForLivingZoneLoaded(
  page: Page,
  expectedZoneId: string,
  _expectedTiles: number,
  options: {
    readonly expectWater: boolean
    readonly expectGlow: boolean
    readonly minDepthLayers: number
    readonly minNpcs: number
  },
): Promise<void> {
  await expect
    .poll(
      async () => {
        const diag = await readWorldDiagnostics(page)
        const protoNs = expectedZoneId === 'zone_starter_courtyard' ? 'thanh_phong_thon' : expectedZoneId
        const minProtoTextures =
          expectedZoneId === 'town_gia_hung' ||
          expectedZoneId === 'zone_starter_courtyard' ||
          expectedZoneId === 'road_so_cap_giang_nam' ||
          expectedZoneId === 'town_lac_duong'
            ? 2
            : 10
        const zoneProtoTexCount = diag.textureKeys.filter((k) => k.startsWith(`ws3d:zone:${protoNs}:`)).length
        const sharedProtoTexCount = diag.textureKeys.filter((k) => k.startsWith('ws3d:shared:proto_wutong:')).length
        const hasProtoTextures =
          zoneProtoTexCount >= minProtoTextures ||
          (zoneProtoTexCount >= 1 && zoneProtoTexCount + sharedProtoTexCount >= minProtoTextures)
        const hasSkinTextures =
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:ground_flagstone.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:arch_albedo.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:cliff_wall.png')
        const hasWater = !options.expectWater || diag.hasWaterSurface
        const hasGlow = !options.expectGlow || diag.glowLightCount > 0
        return (
          diag.zoneId === expectedZoneId &&
          (hasProtoTextures || hasSkinTextures) &&
          hasWater &&
          hasGlow &&
          diag.placedDepthCount >= options.minDepthLayers &&
          diag.npcCount >= options.minNpcs
        )
      },
      { timeout: 60_000 },
    )
    .toBe(true)
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
}

test('M5 vertical slice: Wave 2 travel + relays, Vo Dang Phai, 5-tier quests + 0 gear rolls, achievements, and locked Wardrobe', async ({
  page,
}) => {
  test.setTimeout(540_000)

  const errors: string[] = []
  const failedAssetRequests: string[] = []
  const loadedMapAssetUrls: string[] = []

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
    const url = res.url()
    if (!url.includes('/assets/')) return
    if (res.status() >= 400) {
      failedAssetRequests.push(`HTTP ${res.status()} ${url}`)
    } else if (
      url.includes('/assets/ws3d/original_zones/') ||
      url.includes('/assets/ws3d/proto_zones/') ||
      url.includes('/assets/ws3d/proto_wutong/') ||
      url.includes('/assets/ws3d/maps/') ||
      url.includes('/assets/ws3d/skins/')
    ) {
      loadedMapAssetUrls.push(url)
    }
  })

  // 1. Fresh boot in Van Te Dao, ferry to Thach Khe Thon -> portal via WASD into Thuy Van Tran.
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Vô Môn Vô Phái')
  await closeHudDrawer(page)

  await travelFromVanTeDaoToThachKhe(page)

  await waitForLivingZoneLoaded(page, 'zone_starter_courtyard', 6, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 0,
  })
  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  const starterDiag = await readWorldDiagnostics(page)
  const portalToGiaHung = starterDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(portalToGiaHung).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2162, y: 1520, stopRadius: 24 },
      { x: portalToGiaHung!.x, y: portalToGiaHung!.y, stopRadius: 26 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Thủy Vân Trấn', { timeout: 25_000 })
  await waitForLivingZoneLoaded(page, 'town_gia_hung', 8, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 2,
  })

  // 2. Travel Thuy Van Tran -> Truong Dinh Quan Dao via real portal (WASD) + unlock relay_road_so_cap on foot.
  await toggleAutoCombatWithKeyG(page, false)
  const ghDiag = await readWorldDiagnostics(page)
  const portalToRoad = ghDiag.portals.find((p) => p.targetZoneId === 'road_so_cap_giang_nam')
  expect(portalToRoad).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2200, y: 1204, stopRadius: 48, timeoutMs: 20_000 },
      { x: portalToRoad!.x, y: portalToRoad!.y, stopRadius: 34, timeoutMs: 25_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Trường Đình Quan Đạo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', 9, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 0,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/road_so_cap_giang_nam/scene.json'))).toBe(
    true,
  )

  const beforeRoadRelay = await readSavedM5Envelope(page)
  expect(beforeRoadRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_road_so_cap')
  await walkWaypointsWithWasd(page, [
    { x: 2600, y: 1083, stopRadius: 48, timeoutMs: 22_000 },
    { x: 3261, y: 1354, stopRadius: 48, timeoutMs: 18_000 },
    { x: 3427, y: 1354, stopRadius: 48, timeoutMs: 14_000 },
  ])
  await saveProgressViaSettings(page)
  const afterRoadRelay = await readSavedM5Envelope(page)
  expect(afterRoadRelay.slices.world.unlockedRelayStationIds).toContain('relay_road_so_cap')

  // 3. Travel Truong Dinh Quan Dao -> Trung Chau Thanh via real portal (WASD) + unlock relay_town_lac_duong on foot.
  const roadDiag = await readWorldDiagnostics(page)
  const portalToLacDuong = roadDiag.portals.find((p) => p.targetZoneId === 'town_lac_duong')
  expect(portalToLacDuong).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 4195, y: 1083, stopRadius: 42, timeoutMs: 15_000 },
      { x: portalToLacDuong!.x, y: portalToLacDuong!.y, stopRadius: 34, timeoutMs: 15_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Trung Châu Thành', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'town_lac_duong', 18, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 10,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/town_lac_duong/scene.json'))).toBe(true)

  const beforeLacDuongRelay = await readSavedM5Envelope(page)
  expect(beforeLacDuongRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_town_lac_duong')
  // Walk with WASD directly along central avenue onto open cobblestone plaza relay (MAP10-BUG-02: zero roof occlusion).
  await walkWaypointsWithWasd(page, [
    { x: 2392, y: 1250, stopRadius: 56, timeoutMs: 20_000 },
    { x: 3795, y: 1278, stopRadius: 48, timeoutMs: 18_000 },
    { x: 3979, y: 1278, stopRadius: 48, timeoutMs: 12_000 },
  ])
  await saveProgressViaSettings(page)
  const afterLacDuongRelay = await readSavedM5Envelope(page)
  expect(afterLacDuongRelay.slices.world.unlockedRelayStationIds).toContain('relay_town_lac_duong')

  // 4. Relay back to Truong Dinh Quan Dao -> walk portal to Huyen Nhac Son Lo -> Vo Dang Son via real portals (WASD) + unlock relay_vo_dang_tu_tieu on foot.
  await travelRelayFromMainland(page, 'relay_road_so_cap', 'Trường Đình Quan Đạo', 'road_so_cap_giang_nam')
  const roadVoDangDiag = await readWorldDiagnostics(page)
  const portalToFootVoDang = roadVoDangDiag.portals.find((p) => p.targetZoneId === 'foot_vo_dang')
  expect(portalToFootVoDang).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2600, y: 1083, stopRadius: 48, timeoutMs: 16_000 },
      { x: 1950, y: 1083, stopRadius: 48, timeoutMs: 15_000 },
      { x: 1380, y: 1083, stopRadius: 48, timeoutMs: 15_000 },
      { x: 1380, y: 413, stopRadius: 42, timeoutMs: 20_000 },
      { x: portalToFootVoDang!.x, y: portalToFootVoDang!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Huyền Nhạc Sơn Lộ', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'foot_vo_dang', 20, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 1,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/foot_vo_dang/scene.json'))).toBe(true)

  await walkWaypointsWithWasd(page, [
    { x: 1564, y: 980, stopRadius: 48, timeoutMs: 18_000 },
    { x: 1840, y: 980, stopRadius: 42, timeoutMs: 14_000 },
    { x: 1875, y: 870, stopRadius: 28, timeoutMs: 12_000 },
  ])
  await page.keyboard.press('KeyE')
  await expect(page.getByTestId('npc-dialog-overlay')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('btn-npc-open-service').click()
  await expect(page.getByTestId('relay-travel-modal')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('btn-close-relay-modal').click()
  await expect(page.getByTestId('relay-travel-modal')).toBeHidden()
  const beforeVoDangRelay = await readSavedM5Envelope(page)
  expect(beforeVoDangRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_vo_dang_tu_tieu')
  await walkWaypointsWithWasd(page, [
    { x: 1840, y: 980, stopRadius: 42, timeoutMs: 12_000 },
    { x: 2015, y: 980, stopRadius: 42, timeoutMs: 12_000 },
    { x: 2015, y: 844, stopRadius: 48, timeoutMs: 12_000 },
  ])
  await saveProgressViaSettings(page)
  const afterVoDangRelay = await readSavedM5Envelope(page)
  expect(afterVoDangRelay.slices.world.unlockedRelayStationIds).toContain('relay_vo_dang_tu_tieu')

  const footVdDiag = await readWorldDiagnostics(page)
  const portalToVoDang = footVdDiag.portals.find((p) => p.targetZoneId === 'sect_vo_dang')
  expect(portalToVoDang).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2015, y: 980, stopRadius: 42, timeoutMs: 12_000 },
      { x: 1564, y: 980, stopRadius: 42, timeoutMs: 15_000 },
      { x: 1564, y: 700, stopRadius: 42, timeoutMs: 15_000 },
      { x: portalToVoDang!.x, y: portalToVoDang!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Sơn', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'sect_vo_dang', 20, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/vo_dang/scene.json'))).toBe(true)

  // Step onto central courtyard plaza near Truong Mon before Sect and JiangHu flows.
  await walkWaypointsWithWasd(page, [
    { x: 2560, y: 1900, stopRadius: 48 },
    { x: 2560, y: 1520, stopRadius: 48 },
    { x: 2714, y: 1500, stopRadius: 48 },
  ])

  // 5. Sect #2 Vo Dang Phai: physical Mountain Gate join (zero fake trial buttons), duties, V3 Linh Hoi, and alcohol allowed.
  await openHudDrawer(page, 'sect')
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-card-vo_dang')).toBeVisible()
  await expect(page.locator('[data-testid^="btn-branch-vo_dang-"]')).toHaveCount(0)
  await expect(page.getByTestId('btn-trial-vo_dang')).toHaveCount(0)
  await expect(page.getByTestId('sect-mountain-gate-required')).toHaveCount(0)

  await expect(page.getByTestId('btn-enroll-vo_dang')).toBeEnabled()
  await page.getByTestId('btn-enroll-vo_dang').click()
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Võ Đang Phái')
  await expect(page.getByTestId('sect-active-view')).toBeVisible()
  await expect(page.getByTestId('sect-auto-duties-list')).toBeVisible()
  await expect(page.getByTestId('btn-duty-chant')).toHaveCount(0)
  await expect(page.getByTestId('btn-duty-weekly-chore')).toHaveCount(0)
  await expect(page.getByTestId('btn-duty-penance')).toHaveCount(0)

  // v3.2 #C6: Joining Vo Dang automatically imparts rank-0 starter V3 scroll into Tang Kinh Cac (0 cost).
  await expect(page.getByTestId('sect-codex-count')).toHaveText('1/11')
  await expect(page.getByTestId('sect-v3-learned-vo_dang_noi_dan_tam_phap')).toBeVisible()
  await assertCleanVietnamesePanel(sectPanel)

  // Complete real Safe-Zone Rest duty (sect_daily_meditate) -> claim +35 Contribution & progress DQ-05.
  await closeHudDrawer(page)
  await page.getByTestId('btn-toggle-rest').click()
  await expect(page.getByTestId('btn-toggle-rest')).toHaveClass(/is-active/)
  await page.waitForTimeout(1200)
  await page.getByTestId('btn-toggle-rest').click()
  await expect(page.getByTestId('btn-toggle-rest')).not.toHaveClass(/is-active/)

  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('btn-claim-sect-duty-sect_daily_meditate')).toBeEnabled({ timeout: 10_000 })
  await page.getByTestId('btn-claim-sect-duty-sect_daily_meditate').click()
  await expect(page.getByTestId('sect-active-view')).toContainText('Cống Hiến: 35')

  const voDangAlcoholFlag = (await readWorldDiagnostics(page)).blocksAlcoholConsumables
  expect(voDangAlcoholFlag).toBe(false)
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const afterSectSave = await readSavedM5Envelope(page)
  expect(afterSectSave.slices.sect?.activeSectId).toBe('vo_dang')
  expect(afterSectSave.slices.sect?.contribution).toBe(35)
  expect(afterSectSave.slices.xinfaV3?.ownedScrollIds).toContain('vo_dang_noi_dan_tam_phap')
  const bagCountBeforeQuests = afterSectSave.slices.equipment?.bag.length ?? 0

  // 6. JiangHu Chronicle v3.2: 4-group quests (Daily + Nhan Du 25-100, Weekly, Natural Ky Ngo with 0 manual trigger button, 12/12 Achievements).
  await openHudDrawer(page, 'jianghu_chronicle')
  const jhPanel = page.getByTestId('jianghu-chronicle-panel')
  await expect(jhPanel).toBeVisible()
  await expect(page.getByTestId('m2-drawer-help-btn')).toBeVisible()
  await expect(page.getByTestId('badge-zero-equipment-rolls')).toHaveCount(0)
  await expect(page.getByTestId('server-encounter-box')).toHaveCount(0)
  await expect(page.getByTestId('active-encounter-box')).toHaveCount(0)
  await expect(page.getByTestId('btn-server-encounter-claim')).toHaveCount(0)
  await expect(page.getByTestId('btn-encounter-claim')).toHaveCount(0)
  await expect(page.getByTestId('daily-nhan-du-board')).toBeVisible()
  await expect(page.getByTestId('quest-filter-recurring_daily')).toBeVisible()
  await expect(page.getByTestId('quest-filter-recurring_weekly')).toBeVisible()
  await expect(page.getByTestId('quest-filter-random')).toBeVisible()
  await expect(page.getByTestId('quest-filter-all')).toBeVisible()
  await expect(page.getByTestId('quest-filter-sect_profession')).toHaveCount(0)
  await expect(page.getByTestId('btn-trigger-encounter')).toHaveCount(0)
  await expect(page.getByTestId('quest-card-UQ-01')).toHaveCount(0)

  // DQ-05 (sect duty) auto-progressed to 1/1 from Vo Dang duties -> claim for +25 Nhan Du & open chest 25.
  await page.getByTestId('quest-card-DQ-05').click()
  const claimDq5Btn = page.getByTestId('btn-quest-claim-DQ-05')
  await expect(claimDq5Btn).toBeEnabled()
  await claimDq5Btn.click()
  await expect(page.getByTestId('btn-quest-claim-DQ-05')).toHaveCount(0)
  await expect(page.getByTestId('nhan-du-daily-points')).toContainText('25')

  const chest25Btn = page.getByTestId('btn-nhan-du-chest-25')
  await expect(chest25Btn).toBeEnabled()
  await chest25Btn.click()
  await expect(chest25Btn).toBeDisabled()

  // Random Encounters filter shows veiled archive until physically discovered in 3D, with zero claim or trigger buttons.
  await page.getByTestId('quest-filter-random').click()
  await expect(page.getByTestId('quest-random-empty-archive')).toBeVisible()
  await expect(page.getByTestId('quest-card-RQ-COM-01')).toHaveCount(0)
  await expect(page.getByTestId('quest-card-RQ-LEG-01')).toHaveCount(0)
  await expect(page.getByTestId('btn-trigger-encounter')).toHaveCount(0)
  await assertCleanVietnamesePanel(jhPanel)

  const duplicateClaimBlocked = await page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            initData?: {
              coordinator?: {
                performM5Action?: (cmd: { kind: 'quest_claim'; questId: string }) => {
                  ok: boolean
                  reason?: string
                }
              }
            }
          } | null
        }
      }
    }
    const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
    return coord?.performM5Action?.({ kind: 'quest_claim', questId: 'DQ-05' }) ?? null
  })
  expect(duplicateClaimBlocked?.ok).toBe(false)

  await closeHudDrawer(page)
  await saveProgressViaSettings(page)
  const afterQuestsSave = await readSavedM5Envelope(page)
  expect(afterQuestsSave.slices.wuxiaContent?.recurringSchedule?.claimedDailyIds).toContain('DQ-05')
  expect(afterQuestsSave.slices.wuxiaContent?.recurringSchedule?.claimedDailyChestThresholds).toContain(25)
  expect(afterQuestsSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBeforeQuests)

  // Claim unlocked achievements (Wave 2 relays + Vo Dang enrolled) across 2-page pager, verify locked consignment badge hidden, and check Titles tab.
  await openHudDrawer(page, 'jianghu_chronicle')
  await page.getByTestId('m5-tab-achievements').click()
  await expect(page.getByTestId('achievements-tab-panel')).toBeVisible()
  await expect(page.getByTestId('badge-consignment-slot-bonus')).toHaveCount(0)
  await expect(page.getByTestId('ach-page-label')).toHaveText('1/2')
  await page.getByTestId('ach-page-next').click()
  await expect(page.getByTestId('ach-page-label')).toHaveText('2/2')
  await page.getByTestId('ach-page-prev').click()
  await expect(page.getByTestId('ach-page-label')).toHaveText('1/2')
  const claimRelayAch = page.getByTestId('btn-achievement-claim-ach_relay_pioneer')
  await expect(claimRelayAch).toBeEnabled()
  await claimRelayAch.click()

  const claimSectAch = page.getByTestId('btn-achievement-claim-ach_sect_disciple')
  await expect(claimSectAch).toBeEnabled()
  await claimSectAch.click()
  await assertCleanVietnamesePanel(jhPanel)

  await page.getByTestId('m5-tab-titles').click()
  await expect(page.getByTestId('titles-tab-panel')).toBeVisible()
  await assertCleanVietnamesePanel(jhPanel)
  await page.getByTestId('m5-tab-achievements').click()

  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.getByTestId('m5-tab-achievements').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m5-quests-achievements-raw.png' })
  }

  // 7. Tu Y Phuc + Outfit Gacha cleanly locked ("Chua Mo") in v3.2.
  await page.getByTestId('m5-tab-wardrobe').click()
  await expect(page.getByTestId('wardrobe-tab-coming-soon')).toHaveText('Chưa Mở')
  await expect(page.getByTestId('wardrobe-locked-placeholder')).toBeVisible()
  await expect(page.getByTestId('wardrobe-locked-badge')).toHaveText('Chưa Mở')
  await expect(page.getByTestId('btn-gacha-pull-1')).toHaveCount(0)
  await assertCleanVietnamesePanel(jhPanel)

  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.getByTestId('m5-tab-wardrobe').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m5-wardrobe-gacha-raw.png' })
  }

  await closeHudDrawer(page)
  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/m5-wave2-world-raw.png' })
  }

  // 8. Final Save & F5 reload parity verification across Wave 2 world, Vo Dang, Linh Hoi scroll, daily quests, and achievements.
  await saveProgressViaSettings(page)
  const beforeFinalReload = await readSavedM5Envelope(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Sơn')
  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Võ Đang Phái')
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const afterFinalReload = await readSavedM5Envelope(page)
  expect(afterFinalReload.slices.world.currentZoneId).toBe(beforeFinalReload.slices.world.currentZoneId)
  expect(afterFinalReload.slices.world.unlockedZoneIds).toContain('sect_vo_dang')
  expect(afterFinalReload.slices.sect?.activeSectId).toBe('vo_dang')
  expect(afterFinalReload.slices.sect?.contribution).toBe(beforeFinalReload.slices.sect?.contribution)
  expect(afterFinalReload.slices.xinfaV3?.ownedScrollIds).toContain('vo_dang_noi_dan_tam_phap')
  expect(afterFinalReload.slices.wuxiaContent?.recurringSchedule?.claimedDailyIds).toContain('DQ-05')
  expect(afterFinalReload.slices.wuxiaContent?.recurringSchedule?.claimedDailyChestThresholds).toContain(25)
  expect(afterFinalReload.slices.wuxiaContent?.achievementReceipts['ach_relay_pioneer']).toBeDefined()
  expect(afterFinalReload.slices.wuxiaContent?.achievementReceipts['ach_sect_disciple']).toBeDefined()
  expect(afterFinalReload.slices.equipment?.bag.length ?? 0).toBe(bagCountBeforeQuests)

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
