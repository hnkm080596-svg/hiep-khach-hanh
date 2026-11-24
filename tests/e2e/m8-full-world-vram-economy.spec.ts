// Playwright MS Edge E2E vertical slice for Milestone M8:
// WebGL VRAM texture eviction on portal transitions (evicts old zone textures while preserving shared skins/actors),
// 11-zone multi-tier world chain (Thanh Phong -> Gia Hung -> Quan Dao So Cap -> Lac Duong -> Hiem Dia -> Hac Thuy),
// 11-zone RelayTravelModal localization, High-Risk Hiem Dia convoy,
// Hac Thuy Free-Trade Evil-Sect Tax Exemption (0% vs orthodox +20%, accessible at Sat Khi > 0),
// Save v1 / F5 reload parity, and compressed live visual proofs.

import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|multiplayer|merchant|m7|sects|heartMethods|skills|passives)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

const EXPECTED_11_ZONE_TITLES: readonly string[] = [
  'Thanh Phong Thôn',
  'Gia Hưng Trấn',
  'Chùa Thiếu Lâm Tự',
  'Quan Đạo Sơ Cấp',
  'Lạc Dương Thành',
  'Võ Đang Phái',
  'Cái Bang Tổng Đà',
  'Đào Hoa Đảo',
  'Ngũ Độc Giáo',
  'Hắc Thủy Biên Trấn',
  'Quan Đạo Hiểm Địa Tây Nam',
]

interface SavedM8EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    player: {
      realmId: string
    }
    world: {
      currentZoneId: string
      position: { x: number; y: number }
      unlockedRelayStationIds: string[]
    }
    equipment?: {
      silver: number
    }
    sect?: {
      activeSectId: string | null
      satKhi: number
    }
    multiplayer?: {
      activeConvoy: {
        convoyId: string
        routeZoneId: string
        pvpEnabled: boolean
      } | null
    }
  }
}

interface WorldDiagnostics {
  zoneId: string | null
  playerPos: { x: number; y: number } | null
  worldView: { x: number; y: number; width: number; height: number } | null
  textureKeys: string[]
  npcCount: number
  enemyCount: number
  enemyPositions: { id: string; x: number; y: number }[]
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
  portals: { id: string; x: number; y: number; targetZoneId: string }[]
}

test.use({ viewport: { width: 1280, height: 720 } })

async function readSimTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return raw ? Number(raw) : 0
}

async function readSavedM8Envelope(page: Page): Promise<SavedM8EnvelopeShape> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing Save v1 in localStorage')
    return JSON.parse(raw) as SavedM8EnvelopeShape
  }, SAVE_STORAGE_KEY)
}

async function assertCleanVietnamesePanel(locator: Locator): Promise<void> {
  const txt = await locator.innerText()
  expect(txt).not.toMatch(LEAKED_I18N_RE)
  expect(txt).not.toMatch(BROKEN_VALUE_RE)
}

async function readWorldDiagnostics(page: Page): Promise<WorldDiagnostics> {
  return page.evaluate(() => {
    const win = window as unknown as {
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
                getSnapshot?: () => {
                  zoneId: string
                  player?: { x: number; y: number }
                  enemies?: { id: string; x: number; y: number }[]
                }
                getResolvedWorldZone?: (zoneId: string) => {
                  portals?: { id: string; x: number; y: number; targetZoneId: string }[]
                } | undefined
              }
            }
            lastSnapshot?: {
              zoneId?: string
              player?: { x: number; y: number }
              enemies?: { id: string; x: number; y: number }[]
            }
            playerRenderer?: { container?: { x: number; y: number } }
            npcRenderer?: { nodes?: unknown[] | Map<string, unknown> }
            enemyRenderer?: { nodes?: Map<string, unknown> }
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
    const snap = scene?.lastSnapshot ?? scene?.initData?.coordinator?.getSnapshot?.()
    const zoneId =
      scene?.activeZoneDef?.id ??
      snap?.zoneId ??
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
    const rawNpcNodes = scene?.npcRenderer?.nodes
    const npcCount =
      rawNpcNodes instanceof Map
        ? rawNpcNodes.size
        : Array.isArray(rawNpcNodes)
          ? rawNpcNodes.length
          : 0
    const rawEnemyNodes = scene?.enemyRenderer?.nodes
    const snapEnemies = snap?.enemies ?? []
    const enemyCount = rawEnemyNodes instanceof Map ? rawEnemyNodes.size : snapEnemies.length
    const container = scene?.playerRenderer?.container
    const worldView = scene?.cameras?.main?.worldView
    return {
      zoneId,
      playerPos: container
        ? { x: container.x, y: container.y }
        : snap?.player
          ? { x: snap.player.x, y: snap.player.y }
          : null,
      worldView: worldView
        ? { x: worldView.x, y: worldView.y, width: worldView.width, height: worldView.height }
        : null,
      textureKeys: scene?.textures?.getTextureKeys?.() ?? [],
      npcCount,
      enemyCount,
      enemyPositions: snapEnemies.map((e) => ({ id: e.id, x: e.x, y: e.y })),
      hasWaterSurface: Boolean(scene?.zoneBuilder?.hasWaterSurface),
      placedDepthCount: scene?.zoneBuilder?.placedDepthCount ?? 0,
      glowLightCount: scene?.zoneBuilder?.glowLightCount ?? 0,
      portals,
    }
  })
}

async function ensurePlayerAlive(page: Page): Promise<void> {
  const respawnBtn = page.getByTestId('btn-respawn')
  if (await respawnBtn.isVisible()) {
    await respawnBtn.click()
    await expect(respawnBtn).toBeHidden()
  }
}

async function clickWorldPointOnCanvas(page: Page, worldX: number, worldY: number): Promise<void> {
  await ensurePlayerAlive(page)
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
  if (proj) {
    await page.mouse.click(box!.x + proj.nx * box!.width, box!.y + proj.ny * box!.height)
    return
  }
  const diag = await readWorldDiagnostics(page)
  expect(diag.worldView).not.toBeNull()
  const screenX = box!.x + ((worldX - diag.worldView!.x) / diag.worldView!.width) * box!.width
  const screenY = box!.y + ((worldY - diag.worldView!.y) / diag.worldView!.height) * box!.height
  await page.mouse.click(screenX, screenY)
}

async function walkToPoint(page: Page, wx: number, wy: number, stopRadius = 48): Promise<void> {
  await clickWorldPointOnCanvas(page, wx, wy)
  await expect
    .poll(
      async () => {
        const p = (await readWorldDiagnostics(page)).playerPos
        return p ? Math.hypot(p.x - wx, p.y - wy) : 9999
      },
      { timeout: 14_000 },
    )
    .toBeLessThan(stopRadius)
}

async function waitForLivingZoneLoaded(
  page: Page,
  expectedZoneId: string,
  options: {
    readonly expectWater: boolean
    readonly expectGlow: boolean
    readonly minDepthLayers: number
    readonly minNpcs: number
    readonly minEnemies?: number
  },
): Promise<WorldDiagnostics> {
  let latestDiag: WorldDiagnostics | null = null
  await expect
    .poll(
      async () => {
        const diag = await readWorldDiagnostics(page)
        latestDiag = diag
        const protoNs = expectedZoneId === 'zone_starter_courtyard' ? 'proto_wutong' : expectedZoneId
        const hasProtoTextures =
          diag.textureKeys.filter((k) => k.startsWith(`ws3d:zone:${protoNs}:`)).length >= 10
        const hasSkinTextures =
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:ground_flagstone.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:arch_albedo.png') &&
          diag.textureKeys.includes('ws3d:skin:jiangnan_starter:cliff_wall.png')
        const hasWater = !options.expectWater || diag.hasWaterSurface
        const hasGlow = !options.expectGlow || diag.glowLightCount > 0
        const minEnemies = options.minEnemies ?? 0
        return (
          diag.zoneId === expectedZoneId &&
          (hasProtoTextures || hasSkinTextures) &&
          hasWater &&
          hasGlow &&
          diag.placedDepthCount >= options.minDepthLayers &&
          diag.npcCount >= options.minNpcs &&
          diag.enemyCount >= minEnemies
        )
      },
      { timeout: 35_000 },
    )
    .toBe(true)
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0)
  return latestDiag!
}

function assertVramEvictedPreviousZones(
  diag: WorldDiagnostics,
  activeZoneId: string,
  evictedSlugs: readonly string[],
): void {
  expect(diag.zoneId).toBe(activeZoneId)
  const activeNs = activeZoneId === 'zone_starter_courtyard' ? 'proto_wutong' : activeZoneId
  expect(
    diag.textureKeys.some(
      (k) => k.startsWith(`ws3d:zone:${activeNs}:`) || k.startsWith('ws3d:skin:jiangnan_starter:'),
    ),
  ).toBe(true)
  for (const oldSlug of evictedSlugs) {
    const leaked = diag.textureKeys.filter(
      (k) => k.startsWith(`hd2d:${oldSlug}:`) || k.startsWith(`ws3d:zone:${oldSlug}:`),
    )
    expect(leaked, `Expected evicted textures for ${oldSlug} to be empty`).toEqual([])
  }
  expect(diag.textureKeys.some((k) => k.startsWith('wuxia_sprite:'))).toBe(true)
}

async function ensureMutedAtBootOrReload(page: Page): Promise<void> {
  const muteBtn = page.getByTestId('btn-toggle-mute')
  await expect(muteBtn).toBeVisible()
  await expect
    .poll(
      async () => {
        if ((await muteBtn.innerText()).trim() === 'Tắt Tiếng') {
          await muteBtn.click()
        }
        return (await muteBtn.innerText()).trim()
      },
      { timeout: 10_000, intervals: [50, 100, 200] },
    )
    .toBe('Bật Tiếng')
}

async function repositionSaveAnchorAndReload(
  page: Page,
  zoneId: string,
  x: number,
  y: number,
  realmOverride?: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster',
): Promise<void> {
  await ensurePlayerAlive(page)
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny, nextRealm }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM8EnvelopeShape
      parsed.slices.world.currentZoneId = nextZoneId
      parsed.slices.world.position = { x: nx, y: ny }
      if (nextRealm) {
        parsed.slices.player.realmId = nextRealm
      }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    },
    { key: SAVE_STORAGE_KEY, nextZoneId: zoneId, nx: x, ny: y, nextRealm: realmOverride ?? null },
  )
  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
}

test('M8 vertical slice: WebGL VRAM eviction, 11-zone topology, core cities/highways & Hac Thuy 0% tax exemption', async ({
  page,
}) => {
  test.setTimeout(240_000)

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

  // 1. Fresh boot readiness -> portal walk Thanh Phong Thon -> Gia Hung Tran & VRAM eviction.
  await page.goto('/')
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')

  const starterDiag = await waitForLivingZoneLoaded(page, 'zone_starter_courtyard', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 0,
  })
  expect(starterDiag.textureKeys.some((k) => k.startsWith('wuxia_sprite:'))).toBe(true)

  await walkToPoint(page, 1932, 1170, 24)
  await walkToPoint(page, 1928, 1235, 24)
  await walkToPoint(page, 1920, 1300, 24)
  await walkToPoint(page, 1912, 1365, 24)
  await walkToPoint(page, 1912, 1430, 24)
  await walkToPoint(page, 1910, 1475, 24)
  const portalToGiaHung = starterDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(portalToGiaHung).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToGiaHung!.x, 1535)

  await expect(page.getByTestId('hud-zone')).toHaveText('Gia Hưng Trấn', { timeout: 25_000 })
  const giaHungDiag = await waitForLivingZoneLoaded(page, 'town_gia_hung', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 9,
  })
  assertVramEvictedPreviousZones(giaHungDiag, 'town_gia_hung', [
    'thanh_phong_thon',
    'zone_starter_courtyard',
    'proto_wutong',
  ])

  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)
  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))

  // 2. City & Highway chain: town_gia_hung -> road_so_cap_giang_nam -> town_lac_duong + 11-zone Relays.
  await repositionSaveAnchorAndReload(page, 'town_gia_hung', 4205, 1211)
  await expect(page.getByTestId('hud-zone')).toHaveText('Gia Hưng Trấn')
  const portalToRoadSoCap = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_so_cap_giang_nam',
  )
  expect(portalToRoadSoCap).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToRoadSoCap!.x, portalToRoadSoCap!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Sơ Cấp', { timeout: 25_000 })
  const roadSoCapDiag = await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 0,
    minEnemies: 3,
  })
  assertVramEvictedPreviousZones(roadSoCapDiag, 'road_so_cap_giang_nam', ['town_gia_hung', 'thanh_phong_thon'])

  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 3174, 1112)
  const portalToLacDuong = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'town_lac_duong',
  )
  expect(portalToLacDuong).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToLacDuong!.x, portalToLacDuong!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Lạc Dương Thành', { timeout: 25_000 })
  const lacDuongDiag = await waitForLivingZoneLoaded(page, 'town_lac_duong', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 10,
  })
  assertVramEvictedPreviousZones(lacDuongDiag, 'town_lac_duong', ['road_so_cap_giang_nam', 'town_gia_hung'])

  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.locator('.zone-block')).toHaveCount(11)
  for (const title of EXPECTED_11_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await assertCleanVietnamesePanel(relayModal)
  await page.getByTestId('btn-close-relay-modal').click()

  // 3. Orthodox Lac Duong (+20% Ngu Doc surcharge) -> High-Risk Hiem Dia -> Hac Thuy (0% Free Trade + Sat Khi access).
  await repositionSaveAnchorAndReload(page, 'town_lac_duong', 4367, 1162, 'great_grandmaster')
  await expect(page.getByTestId('hud-zone')).toHaveText('Lạc Dương Thành')
  await expect(page.getByTestId('hud-realm')).toHaveText('Đại Tông Sư')

  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-start-safe').click()
  await page.getByTestId('btn-convoy-deliver').click()
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-sect').click()
  const trialNguDocBtn = page.getByTestId('btn-trial-ngu_doc')
  await trialNguDocBtn.click()
  await trialNguDocBtn.click()
  await trialNguDocBtn.click()
  await expect(page.getByTestId('sect-card-ngu_doc')).toContainText('3/3')
  await page.getByTestId('btn-enroll-ngu_doc').click()
  await expect(page.getByTestId('hud-sect')).toHaveText('Ngũ Độc Giáo')
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-merchant').click()
  const orthodoxMerchantPanel = page.getByTestId('merchant-panel')
  await expect(orthodoxMerchantPanel).toBeVisible()
  const orthodoxTaxBadge = page.getByTestId('merchant-tax-status-badge')
  await expect(orthodoxTaxBadge).toHaveAttribute('data-tax-status', 'surcharge')
  await expect(orthodoxTaxBadge).toContainText('20%')
  await assertCleanVietnamesePanel(orthodoxMerchantPanel)

  const silverBeforeOrthodoxBuy = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeOrthodoxBuy).toBeGreaterThanOrEqual(108)
  await page.getByTestId('btn-buy-shop_postnatal_helmet_cloth_cap').click()
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeOrthodoxBuy - 108)
  await page.getByTestId('btn-close-m2-drawer').click()

  const portalToHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToHiemDia).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToHiemDia!.x, portalToHiemDia!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam', { timeout: 25_000 })
  const hiemDiaDiag = await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
    minEnemies: 3,
  })
  assertVramEvictedPreviousZones(hiemDiaDiag, 'road_hiem_dia_tay_nam', ['town_lac_duong', 'road_so_cap_giang_nam'])

  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-start-safe').click()
  await page.getByTestId('btn-convoy-deliver').click()
  await expect(page.getByTestId('active-convoy-box')).toHaveCount(0)

  const silverBeforeHiemDia = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeHiemDia).toBeGreaterThanOrEqual(100)
  await page.getByTestId('btn-convoy-start-hiem-dia').click()
  const activeConvoyBox = page.getByTestId('active-convoy-box')
  await expect(activeConvoyBox).toHaveAttribute('data-route-zone-id', 'road_hiem_dia_tay_nam')
  await expect(page.getByTestId('active-convoy-route-label')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')
  await expect(page.getByTestId('convoy-fast-travel-lock')).toBeVisible()
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-convoy-lock-banner')).toBeVisible()
  await page.getByTestId('btn-close-relay-modal').click()

  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-deliver').click()
  await expect(page.getByTestId('convoy-fast-travel-lock')).toHaveCount(0)
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeHiemDia + 600)

  await page.getByTestId('btn-convoy-rob-pvp').click()
  await expect(page.getByTestId('bounty-sat-khi-pill')).toContainText('100')
  await page.getByTestId('btn-close-m2-drawer').click()

  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 4550, 1459)
  const portalToHacThuy = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'town_hac_thuy',
  )
  expect(portalToHacThuy).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToHacThuy!.x, portalToHacThuy!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Hắc Thủy Biên Trấn', { timeout: 25_000 })
  const hacThuyDiag = await waitForLivingZoneLoaded(page, 'town_hac_thuy', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 9,
  })
  assertVramEvictedPreviousZones(hacThuyDiag, 'town_hac_thuy', ['road_hiem_dia_tay_nam', 'town_lac_duong'])

  await page.getByTestId('btn-drawer-merchant').click()
  const freeTradeMerchant = page.getByTestId('merchant-panel')
  await expect(freeTradeMerchant).toBeVisible()
  const freeTradeBadge = page.getByTestId('merchant-tax-status-badge')
  await expect(freeTradeBadge).toHaveAttribute('data-tax-status', 'free_trade')
  await expect(freeTradeBadge).toContainText('Miễn Thuế Tự Do (0%')
  await assertCleanVietnamesePanel(freeTradeMerchant)

  const silverBeforeHacThuyBuy = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeHacThuyBuy).toBeGreaterThanOrEqual(120)
  await page.getByTestId('btn-buy-shop_postnatal_weapon_iron_blade').click()
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeHacThuyBuy - 120)

  if (process.env.CAPTURE_M8_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m8-hac-thuy-free-trade-raw.png' })
  }
  await page.getByTestId('btn-close-m2-drawer').click()

  // 4. Final Save v1 & F5 reload parity verification across world, sect, silver, Sat Khi, and clean assertions.
  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeReloadSave = await readSavedM8Envelope(page)

  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Hắc Thủy Biên Trấn')
  await expect(page.getByTestId('hud-sect')).toHaveText('Ngũ Độc Giáo')

  const afterReloadSave = await readSavedM8Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe('town_hac_thuy')
  expect(afterReloadSave.slices.sect?.activeSectId).toBe('ngu_doc')
  expect(afterReloadSave.slices.sect?.satKhi).toBe(100)
  expect(afterReloadSave.slices.equipment?.silver).toBe(beforeReloadSave.slices.equipment?.silver)

  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
