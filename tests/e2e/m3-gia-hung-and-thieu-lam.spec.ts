// Playwright E2E vertical slice for Milestone M3 across connected zones:
// Thach Khe Thon -> Thuy Van Tran -> Truong Dinh Quan Dao -> Tung Duong Son Lo -> Thieu Lam Tu,
// Living HD-2D tiled floor/water/layers with zero 404, Thieu Lam enrollment, and Save v3 / F5 parity.

import { expect, test, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  travelFromVanTeDaoToThachKhe,
  walkWaypointsWithWasd,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'

interface SavedM3EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    world: { currentZoneId: string; position: { x: number; y: number } }
    sect?: { activeSectId: string | null; contribution: number }
    xinfaV3?: { ownedScrollIds?: string[] }
  }
}

interface PortalTargetInfo {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly targetZoneId: string
}

async function readSavedM3Envelope(page: Page): Promise<SavedM3EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM3EnvelopeShape
}

async function readSimTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return Number(raw ?? '0')
}

async function readWorldSceneDiagnostics(page: Page): Promise<{
  zoneId: string | null
  playerPos: { x: number; y: number } | null
  worldView: { x: number; y: number; width: number; height: number } | null
  textureKeys: string[]
  npcCount: number
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
  portals: PortalTargetInfo[]
}> {
  return page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            activeRenderedZoneId?: string
            activeZoneDef?: {
              id?: string
              portals?: Array<{ id: string; x: number; y: number; targetZoneId: string }>
            }
            initData?: {
              coordinator?: {
                getSnapshot?: () => { zoneId: string }
                getResolvedWorldZone?: (zoneId: string) => {
                  portals?: Array<{ id: string; x: number; y: number; targetZoneId: string }>
                } | undefined
              }
            }
            playerRenderer?: { container?: { x: number; y: number } }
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
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('WorldScene')
    const playerContainer = scene?.playerRenderer?.container
    const worldView = scene?.cameras?.main?.worldView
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
    return {
      zoneId,
      playerPos: playerContainer ? { x: playerContainer.x, y: playerContainer.y } : null,
      worldView: worldView
        ? { x: worldView.x, y: worldView.y, width: worldView.width, height: worldView.height }
        : null,
      textureKeys: scene?.textures?.getTextureKeys?.() ?? [],
      npcCount: scene?.npcRenderer?.nodes?.length ?? 0,
      hasWaterSurface: Boolean(scene?.zoneBuilder?.hasWaterSurface),
      placedDepthCount: scene?.zoneBuilder?.placedDepthCount ?? 0,
      glowLightCount: scene?.zoneBuilder?.glowLightCount ?? 0,
      portals,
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
        const diag = await readWorldSceneDiagnostics(page)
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

test('M3 vertical slice: 3-zone full-scene travel, Living HD-2D tiles, Thieu Lam Tu enrollment, and F5 parity', async ({
  page,
}) => {
  test.setTimeout(300_000)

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
      url.includes('/assets/ws3d/original_kits/') ||
      url.includes('/assets/ws3d/proto_zones/') ||
      url.includes('/assets/ws3d/proto_wutong/') ||
      url.includes('/assets/ws3d/maps/') ||
      url.includes('/assets/ws3d/skins/')
    ) {
      loadedMapAssetUrls.push(url)
    }
  })

  // 1. Boot cleanly in Van Te Dao, take ferry to Thach Khe Thon, verify WS 3D v2 scene and live ticks.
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

  const tick0 = await readSimTickCount(page)
  await page.waitForTimeout(300)
  const tick1 = await readSimTickCount(page)
  expect(tick1).toBeGreaterThan(tick0)

  // Walk south via WASD across the stone arch bridge and village gate to South Portal -> Gia Hung Tran.
  const starterDiag = await readWorldSceneDiagnostics(page)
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

  // 2. Arrive in Thuy Van Tran and verify multi-tier WS 3D scene, water, glow, and 2 town NPCs.
  await expect(page.getByTestId('hud-zone')).toHaveText('Thủy Vân Trấn', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'town_gia_hung', 8, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 2,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/gia_hung/scene.json'))).toBe(true)
  expect(failedAssetRequests).toEqual([])

  const ghTick0 = await readSimTickCount(page)
  await page.waitForTimeout(300)
  const ghTick1 = await readSimTickCount(page)
  expect(ghTick1).toBeGreaterThan(ghTick0)

  // Verify remote enrollment from Thuy Van Tran is blocked until visiting Thieu Lam Mountain Gate.
  await openHudDrawer(page, 'sect')
  await page.getByTestId('sect-card-thieu_lam').click()
  await expect(page.getByTestId('btn-trial-thieu_lam')).toHaveCount(0)
  await expect(page.getByTestId('sect-mountain-gate-required')).toBeVisible()
  await expect(page.getByTestId('btn-enroll-thieu_lam')).toBeDisabled()
  await closeHudDrawer(page)

  // Travel Thuy Van Tran -> Truong Dinh Quan Dao -> Tung Duong Son Lo -> Thieu Lam Tu along real portals via WASD.
  await page.getByTestId('btn-toggle-auto').evaluate((el) => {
    if (el.classList.contains('is-active-gold') || el.classList.contains('is-active')) {
      ;(el as HTMLButtonElement).click()
    }
  })
  const giaHungDiag = await readWorldSceneDiagnostics(page)
  const portalToRoad = giaHungDiag.portals.find((p) => p.targetZoneId === 'road_so_cap_giang_nam')
  expect(portalToRoad).toBeDefined()
  await walkWithWasdToPoint(page, portalToRoad!.x, portalToRoad!.y, {
    stopRadius: 34,
    timeoutMs: 35_000,
    abortOnZoneChange: true,
  })

  await expect(page.getByTestId('hud-zone')).toHaveText('Trường Đình Quan Đạo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', 6, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 0,
  })

  const roadDiag = await readWorldSceneDiagnostics(page)
  const portalToFootThieuLam = roadDiag.portals.find(
    (p) => p.targetZoneId === 'foot_thieu_lam',
  )
  expect(portalToFootThieuLam).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2960, y: 1083, stopRadius: 42, timeoutMs: 28_000 },
      { x: 2960, y: 700, stopRadius: 42, timeoutMs: 16_000 },
      { x: 3220, y: 620, stopRadius: 42, timeoutMs: 16_000 },
      { x: portalToFootThieuLam!.x, y: portalToFootThieuLam!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  // Arrive in Tung Duong Son Lo and ascend north stair portal to Thieu Lam Tu.
  await expect(page.getByTestId('hud-zone')).toHaveText('Tung Dương Sơn Lộ', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'foot_thieu_lam', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 0,
  })
  expect(
    loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/foot_thieu_lam/scene.json')),
  ).toBe(true)
  const footTlDiag = await readWorldSceneDiagnostics(page)
  const portalToThieuLam = footTlDiag.portals.find(
    (p) => p.targetZoneId === 'sect_tung_son_thieu_lam',
  )
  expect(portalToThieuLam).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1564, y: 700, stopRadius: 42, timeoutMs: 20_000 },
      { x: portalToThieuLam!.x, y: portalToThieuLam!.y, stopRadius: 34, timeoutMs: 20_000 },
    ],
    { abortOnZoneChange: true },
  )

  // 3. Arrive in Thieu Lam Tu and verify multi-tier temple scene, depth count, and 5 NPCs.
  await expect(page.getByTestId('hud-zone')).toHaveText('Thiếu Lâm Tự', { timeout: 25_000 })
  await waitForLivingZoneLoaded(page, 'sect_tung_son_thieu_lam', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 5,
  })
  expect(
    loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/original_zones/thieu_lam/scene.json')),
  ).toBe(true)
  expect(failedAssetRequests).toEqual([])

  const tlTick0 = await readSimTickCount(page)
  await page.waitForTimeout(300)
  const tlTick1 = await readSimTickCount(page)
  expect(tlTick1).toBeGreaterThan(tlTick0)

  await walkWaypointsWithWasd(page, [
    { x: 2576, y: 2040, stopRadius: 26 },
    { x: 2576, y: 1920, stopRadius: 24 },
  ])

  // 4. Open Sect drawer physically at Thieu Lam Mountain Gate (zero fake trial buttons), pick branch & starter box, enroll, do duties, and perform real V3 Linh Hoi.
  await openHudDrawer(page, 'sect')
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-enroll-view')).toBeVisible()
  await expect(page.getByTestId('sect-card-thieu_lam')).toBeVisible()
  await expect(page.getByTestId('btn-trial-thieu_lam')).toHaveCount(0)
  await expect(page.getByTestId('sect-mountain-gate-required')).toHaveCount(0)

  await page.getByTestId('btn-branch-thieu_lam-tuc_gia').click()
  await page.getByTestId('btn-branch-thieu_lam-xuat_gia').click()
  await page.getByTestId('btn-starter-kit-shaolin_la_han_ban_nhuoc').click()

  await expect(page.getByTestId('btn-enroll-thieu_lam')).toBeEnabled()
  await page.getByTestId('btn-enroll-thieu_lam').click()

  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Thiếu Lâm Tự')
  const activeSectView = page.getByTestId('sect-active-view')
  await expect(activeSectView).toBeVisible()
  await expect(activeSectView).toContainText('Thiếu Lâm Tự')
  await expect(activeSectView).toContainText('Phật Pháp vs Lệ Khí')
  await expect(activeSectView).toContainText('Sa Di')
  await expect(page.getByTestId('sect-auto-duties-list')).toBeVisible()
  // v3.2 #C6: 0-cost instant duty buttons removed; only Lawful Exit trial and auto-duty board remain.
  await expect(page.getByTestId('btn-duty-weekly-chore')).toHaveCount(0)
  await expect(page.getByTestId('btn-duty-chant')).toHaveCount(0)
  await expect(page.getByTestId('btn-duty-penance')).toHaveCount(0)
  await expect(page.getByTestId('btn-duty-clear-lawful-exit')).toContainText('Vượt Ải Xuất Sơn')

  // v3.2 #C6 / v3.4: Joining Thieu Lam automatically imparts the rank-0 starter Heart Method into Tang Kinh Cac (0 cost).
  await expect(page.getByTestId('sect-codex-count')).toHaveText('1/14')
  await expect(page.getByTestId('sect-v3-learned-thieu_lam_thien_tong_van_thu')).toBeVisible()
  await expect(activeSectView).toContainText('Cống Hiến: 0')

  const sectText = (await sectPanel.innerText()).trim()
  expect(sectText).not.toMatch(/\b(sects|npc|relay|hud|skills|elements)\.[a-z0-9_]+/i)
  expect(sectText).not.toContain('undefined')
  expect(sectText).not.toContain('NaN')

  await closeHudDrawer(page)

  // 5. Save game, verify persisted Shaolin sect + starter V3 Heart Method, and reload (F5) checking R1-A zone preservation + full state parity.
  await saveProgressViaSettings(page)
  const preReloadSave = await readSavedM3Envelope(page)
  expect(preReloadSave.version).toBe(3)
  expect(preReloadSave.slices.world.currentZoneId).toBe('sect_tung_son_thieu_lam')
  expect(preReloadSave.slices.sect?.activeSectId).toBe('thieu_lam')
  expect(preReloadSave.slices.sect?.contribution).toBe(0)
  expect(preReloadSave.slices.xinfaV3?.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Thiếu Lâm Tự')

  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Thiếu Lâm Tự')
  await expect(page.getByTestId('sect-active-view')).toContainText('Thiếu Lâm Tự')
  await expect(page.getByTestId('sect-active-view')).toContainText('Phật Pháp vs Lệ Khí')
  await expect(page.getByTestId('sect-active-view')).toContainText('Cống Hiến: 0')
  await expect(page.getByTestId('sect-v3-learned-thieu_lam_thien_tong_van_thu')).toBeVisible()
  await expect(page.getByTestId('sect-codex-count')).toHaveText('1/14')

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
