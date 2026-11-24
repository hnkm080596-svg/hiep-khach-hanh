// Playwright MS Edge E2E vertical slice for Milestone M3 across all 3 Full-Scene maps:
// Thanh Phong Thon (Scene10) -> Gia Hung Tran (Scene05) -> Chua Thieu Lam Tu (Scene102),
// Living HD-2D tiled floor/water/layers with zero 404, Thieu Lam enrollment, and Save/F5 parity.

import { expect, test, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'

interface SavedM3EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    world: { currentZoneId: string; position: { x: number; y: number } }
    sect?: { activeSectId: string | null; contribution: number }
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

async function clickWorldPointOnCanvas(page: Page, worldX: number, worldY: number): Promise<void> {
  const canvas = page.locator('[data-testid="phaser-host"] canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  const proj = await page.evaluate(
    ([wx, wy]) => {
      const win = window as Window & {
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
  if (proj) {
    await page.mouse.click(box!.x + proj.nx * box!.width, box!.y + proj.ny * box!.height)
    return
  }
  const diag = await readWorldSceneDiagnostics(page)
  expect(diag.worldView).not.toBeNull()
  const screenX = box!.x + ((worldX - diag.worldView!.x) / diag.worldView!.width) * box!.width
  const screenY = box!.y + ((worldY - diag.worldView!.y) / diag.worldView!.height) * box!.height
  await page.mouse.click(screenX, screenY)
}

async function walkWaypoints(
  page: Page,
  waypoints: readonly (readonly [number, number])[],
  exactStopLast = false,
): Promise<void> {
  for (let idx = 0; idx < waypoints.length; idx += 1) {
    const [wx, wy] = waypoints[idx]!
    const isLast = idx === waypoints.length - 1
    const stopRadius = isLast && exactStopLast ? 22 : 24
    await clickWorldPointOnCanvas(page, wx, wy)
    await expect
      .poll(
        async () => {
          const p = (await readWorldSceneDiagnostics(page)).playerPos
          return p ? Math.hypot(p.x - wx, p.y - wy) : 9999
        },
        { timeout: 10_000 },
      )
      .toBeLessThan(stopRadius)
  }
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
        const protoNs = expectedZoneId === 'zone_starter_courtyard' ? 'proto_wutong' : expectedZoneId
        const hasProtoTextures =
          diag.textureKeys.filter((k) => k.startsWith(`ws3d:zone:${protoNs}:`)).length >= 10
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
      { timeout: 25_000 },
    )
    .toBe(true)
}

async function repositionSaveAnchorAndReload(
  page: Page,
  zoneId: string,
  x: number,
  y: number,
): Promise<void> {
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM3EnvelopeShape
      parsed.slices.world.currentZoneId = nextZoneId
      parsed.slices.world.position = { x: nx, y: ny }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    },
    { key: SAVE_STORAGE_KEY, nextZoneId: zoneId, nx: x, ny: y },
  )
  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
}

test('M3 vertical slice: 3-zone full-scene travel, Living HD-2D tiles, Thieu Lam Tu enrollment, and F5 parity', async ({
  page,
}) => {
  test.setTimeout(120_000)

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
      url.includes('/assets/ws3d/proto_zones/') ||
      url.includes('/assets/ws3d/proto_wutong/') ||
      url.includes('/assets/ws3d/maps/') ||
      url.includes('/assets/ws3d/skins/')
    ) {
      loadedMapAssetUrls.push(url)
    }
  })

  // 1. Boot cleanly in Thanh Phong Thon and verify WS 3D v2 scene, skin slots, and live ticks.
  await page.goto('/')
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')
  await expect(page.getByTestId('hud-sect')).toHaveText('Vô Môn Vô Phái')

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

  // Walk south across the stone arch bridge and village gate to South Portal -> Gia Hung Tran.
  const starterDiag = await readWorldSceneDiagnostics(page)
  const portalToGiaHung = starterDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(portalToGiaHung).toBeDefined()
  await walkWaypoints(page, [
    [1932, 1170],
    [1928, 1235],
    [1920, 1300],
    [1912, 1365],
    [1912, 1430],
    [1910, 1475],
  ])
  await clickWorldPointOnCanvas(page, portalToGiaHung!.x, 1535)

  // 2. Arrive in Gia Hung Tran and verify multi-tier WS 3D scene, water, glow, and 9 NPCs.
  await expect(page.getByTestId('hud-zone')).toHaveText('Gia Hưng Trấn', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'town_gia_hung', 8, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 9,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/gia_hung/scene.json'))).toBe(true)
  expect(failedAssetRequests).toEqual([])

  const ghTick0 = await readSimTickCount(page)
  await page.waitForTimeout(300)
  const ghTick1 = await readSimTickCount(page)
  expect(ghTick1).toBeGreaterThan(ghTick0)

  // Travel Gia Hung -> Quan Dao So Cap -> Chua Thieu Lam Tu along the 11-zone bidirectional portal graph.
  await repositionSaveAnchorAndReload(page, 'town_gia_hung', 4205, 1211)
  const giaHungDiag = await readWorldSceneDiagnostics(page)
  const portalToRoad = giaHungDiag.portals.find((p) => p.targetZoneId === 'road_so_cap_giang_nam')
  expect(portalToRoad).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToRoad!.x, portalToRoad!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Sơ Cấp', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', 6, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 0,
  })

  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2909, 1073)
  const roadDiag = await readWorldSceneDiagnostics(page)
  const portalToThieuLam = roadDiag.portals.find(
    (p) => p.targetZoneId === 'sect_tung_son_thieu_lam',
  )
  expect(portalToThieuLam).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToThieuLam!.x, portalToThieuLam!.y)

  // 3. Arrive in Chua Thieu Lam Tu and verify multi-tier temple scene, depth count, and 5 NPCs.
  await expect(page.getByTestId('hud-zone')).toHaveText('Chùa Thiếu Lâm Tự', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'sect_tung_son_thieu_lam', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 5,
  })
  expect(
    loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/thieu_lam/scene.json')),
  ).toBe(true)
  expect(failedAssetRequests).toEqual([])

  const tlTick0 = await readSimTickCount(page)
  await page.waitForTimeout(300)
  const tlTick1 = await readSimTickCount(page)
  expect(tlTick1).toBeGreaterThan(tlTick0)

  await walkWaypoints(page, [[1990, 1900], [2095, 1900], [2103, 1961]], false)

  // 4. Open Sect drawer, complete 3 entry trials, pick branch & starter box, enroll Thieu Lam Tu.
  await page.getByTestId('btn-drawer-sect').click()
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-enroll-view')).toBeVisible()
  await expect(page.getByTestId('sect-card-thieu_lam')).toBeVisible()

  const trialBtn = page.getByTestId('btn-trial-thieu_lam')
  await trialBtn.click()
  await trialBtn.click()
  await trialBtn.click()
  await expect(sectPanel).toContainText('Khảo Nghiệm Nhập Môn: 3/3')

  await page.getByTestId('btn-branch-thieu_lam-tuc_gia').click()
  await page.getByTestId('btn-branch-thieu_lam-xuat_gia').click()
  await page.getByTestId('btn-starter-kit-shaolin_la_han_ban_nhuoc').click()

  await expect(page.getByTestId('btn-enroll-thieu_lam')).toBeEnabled()
  await page.getByTestId('btn-enroll-thieu_lam').click()

  await expect(page.getByTestId('hud-sect')).toHaveText('Thiếu Lâm Tự')
  const activeSectView = page.getByTestId('sect-active-view')
  await expect(activeSectView).toBeVisible()
  await expect(activeSectView).toContainText('Thiếu Lâm Tự')
  await expect(activeSectView).toContainText('Phật Pháp vs Lệ Khí')
  await expect(activeSectView).toContainText('Sa Di')
  await expect(page.getByTestId('btn-duty-weekly-chore')).toContainText('Tảo Khóa Tuần')
  await expect(page.getByTestId('btn-duty-chant')).toContainText('Tụng Kinh Sáng')
  await expect(page.getByTestId('btn-duty-penance')).toContainText('Diện Bích Sám Hối')
  await expect(page.getByTestId('btn-duty-clear-lawful-exit')).toContainText('Vượt Ải Xuất Sơn')

  await page.getByTestId('btn-duty-chant').click()
  await expect(activeSectView).toContainText('Cống Hiến: 25')

  const sectText = (await sectPanel.innerText()).trim()
  expect(sectText).not.toMatch(/\b(sects|npc|relay|hud|skills|elements)\.[a-z0-9_]+/i)
  expect(sectText).not.toContain('undefined')
  expect(sectText).not.toContain('NaN')

  await page.getByTestId('btn-close-m2-drawer').click()

  // 5. Save game, verify persisted Shaolin zone + sect, and reload (F5) checking full state parity.
  await page.getByTestId('btn-save-now').click()
  const preReloadSave = await readSavedM3Envelope(page)
  expect(preReloadSave.version).toBe(1)
  expect(preReloadSave.slices.world.currentZoneId).toBe('sect_tung_son_thieu_lam')
  expect(preReloadSave.slices.sect?.activeSectId).toBe('thieu_lam')
  expect(preReloadSave.slices.sect?.contribution).toBeGreaterThanOrEqual(25)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Chùa Thiếu Lâm Tự')
  await expect(page.getByTestId('hud-sect')).toHaveText('Thiếu Lâm Tự')

  await waitForLivingZoneLoaded(page, 'sect_tung_son_thieu_lam', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 5,
  })

  await page.getByTestId('btn-drawer-sect').click()
  await expect(page.getByTestId('sect-active-view')).toContainText('Thiếu Lâm Tự')
  await expect(page.getByTestId('sect-active-view')).toContainText('Phật Pháp vs Lệ Khí')
  await expect(page.getByTestId('sect-active-view')).toContainText('Cống Hiến: 25')

  expect(failedAssetRequests).toEqual([])
  expect(errors).toEqual([])
})
