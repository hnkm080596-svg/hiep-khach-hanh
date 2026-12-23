// Playwright MS Edge E2E vertical slice for Milestone M8:
// WebGL VRAM texture eviction on portal transitions (evicts old zone textures while preserving shared skins/actors),
// 11-zone Wave 1 multi-tier world chain (Van Te Dao -> Thach Khe -> Thuy Van -> Truong Dinh -> Trung Chau -> That Ban -> O Nham),
// 11-zone Wave 1 RelayTravelModal localization + Wave 2 story-lock Fog checks, High-Risk That Ban Son Dao convoy,
// O Nham Bien Tran Free-Trade 0% pricing, NPC-gated Commerce Hall, Save v3 / F5 Law 4 home-spawn parity.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  installMutedAudioInitScript,
  openMerchantCommerceHallViaNpc,
  sailFromVanTeDaoToThuyVan,
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|multiplayer|merchant|m7|sects|heartMethods|skills|passives)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

const EXPECTED_11_WAVE1_ZONE_TITLES: readonly string[] = [
  'Vân Tê Đảo',
  'Thạch Khê Thôn',
  'Thủy Vân Trấn',
  'Tung Dương Sơn Lộ',
  'Thiếu Lâm Tự',
  'Trường Đình Quan Đạo',
  'Trung Châu Thành',
  'Huyền Nhạc Sơn Lộ',
  'Võ Đang Sơn',
  'Ô Nham Biên Trấn',
  'Thất Bàn Sơn Đạo',
]

const ALL_11_WAVE1_ZONE_IDS: readonly string[] = [
  'tieu_vien_gia_vien',
  'zone_starter_courtyard',
  'town_gia_hung',
  'foot_thieu_lam',
  'sect_tung_son_thieu_lam',
  'road_so_cap_giang_nam',
  'town_lac_duong',
  'foot_vo_dang',
  'sect_vo_dang',
  'town_hac_thuy',
  'road_hiem_dia_tay_nam',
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
      unlockedZoneIds?: string[]
      unlockedRelayStationIds: string[]
    }
    equipment?: {
      silver: number
    }
    sect?: {
      activeSectId: string | null
      satKhi: number
    }
    unitStatsV3?: {
      realmId: string
      silverBalance?: number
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
  loadedCelPackIds: string[]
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
            getLoadedCelPackIds?: () => string[]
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
      loadedCelPackIds: scene?.getLoadedCelPackIds?.() ?? [],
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
    await expect(page.getByTestId('hud-combat-vitals')).not.toContainText(/Khí Huyết\s+0\s*\//, {
      timeout: 20_000,
    })
    await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, {
      timeout: 20_000,
    })
  }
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
      { timeout: 60_000 },
    )
    .toBe(true)
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })
  return latestDiag!
}

function assertVramEvictedPreviousZones(
  diag: WorldDiagnostics,
  activeZoneId: string,
  evictedSlugs: readonly string[],
): void {
  expect(diag.zoneId).toBe(activeZoneId)
  const activeNs = activeZoneId === 'zone_starter_courtyard' ? 'thanh_phong_thon' : activeZoneId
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
  expect(
    diag.loadedCelPackIds.length > 0 || diag.textureKeys.some((k) => k.startsWith('wuxia_sprite:')),
  ).toBe(true)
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

async function runHeadlessConvoyAction(
  page: Page,
  cmd:
    | { readonly kind: 'convoy_start'; readonly routeZoneId: string; readonly depositSilver: number; readonly cargoValueSilver: number }
    | { readonly kind: 'convoy_advance'; readonly deltaProgress01: number }
    | { readonly kind: 'convoy_deliver' }
    | { readonly kind: 'convoy_pk_robbery' },
): Promise<{ readonly ok: boolean; readonly reason?: string; readonly snapshot: { readonly activeConvoy: { readonly routeZoneId: string; readonly pvpEnabled: boolean } | null; readonly fastTravelLockedByConvoy: boolean; readonly pvpEnabledInCurrentZone: boolean } }> {
  return page.evaluate((payload) => {
    const win = window as unknown as {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            initData?: {
              coordinator?: {
                performM7Action: (c: unknown) => { ok: boolean; reason?: string }
                getM7Snapshot: () => {
                  activeConvoy: { routeZoneId: string; pvpEnabled: boolean } | null
                  fastTravelLockedByConvoy: boolean
                  pvpEnabledInCurrentZone: boolean
                }
                saveNow: () => void
              }
            }
          } | null
        }
      }
    }
    const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
    if (!coord) throw new Error('Coordinator unavailable for M8 headless convoy check')
    const res = coord.performM7Action(payload)
    if (res.ok) coord.saveNow()
    return { ...res, snapshot: coord.getM7Snapshot() }
  }, cmd)
}

test('M8 vertical slice: WebGL VRAM eviction, 11-zone Wave 1 topology, core cities/highways & O Nham 0% tax exemption', async ({
  page,
}) => {
  test.setTimeout(540_000)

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

  // 1. Fresh boot in Van Te Dao (Fog of Discovery = 1 zone) -> ferry to Thach Khe Thon -> portal walk (WASD) to Thuy Van Tran -> Truong Dinh -> Trung Chau & VRAM eviction.
  await installMutedAudioInitScript(page)
  await page.goto('/')
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  await page.getByTestId('btn-open-relays').click()
  const bootRelayModal = page.getByTestId('relay-travel-modal')
  await expect(bootRelayModal).toBeVisible()
  await expect(bootRelayModal.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  await expect(bootRelayModal.locator('.zone-card')).toHaveCount(11)
  await expect(bootRelayModal.getByTestId('map-node-zone-tieu_vien_gia_vien')).toBeDisabled()
  await expect(bootRelayModal.getByTestId('map-node-zone-sect_dao_hoa_dao')).toHaveCount(0)
  await expect(bootRelayModal.getByTestId('map-node-zone-dao_hiep_khach')).toHaveCount(0)
  await page.getByTestId('btn-close-relay-modal').click()

  await travelFromVanTeDaoToThachKhe(page)

  const starterDiag = await waitForLivingZoneLoaded(page, 'zone_starter_courtyard', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 0,
  })
  expect(starterDiag.placedDepthCount).toBeGreaterThanOrEqual(60)

  const portalToGiaHung = starterDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(portalToGiaHung).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2162, y: 1520, stopRadius: 24 },
      { x: portalToGiaHung!.x, y: portalToGiaHung!.y, stopRadius: 28 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Thủy Vân Trấn', { timeout: 60_000 })
  const giaHungDiag = await waitForLivingZoneLoaded(page, 'town_gia_hung', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 2,
  })
  assertVramEvictedPreviousZones(giaHungDiag, 'town_gia_hung', [
    'thanh_phong_thon',
    'zone_starter_courtyard',
    'proto_wutong',
  ])

  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)
  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))

  // 2. City & Highway chain: town_gia_hung -> road_so_cap_giang_nam -> town_lac_duong via real portals.
  await toggleAutoCombatWithKeyG(page, false)
  const portalToRoadSoCap = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_so_cap_giang_nam',
  )
  expect(portalToRoadSoCap).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2200, y: 1204, stopRadius: 48, timeoutMs: 22_000 },
      { x: portalToRoadSoCap!.x, y: portalToRoadSoCap!.y, stopRadius: 34, timeoutMs: 25_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Trường Đình Quan Đạo', { timeout: 60_000 })
  const roadSoCapDiag = await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 0,
    minEnemies: 3,
  })
  assertVramEvictedPreviousZones(roadSoCapDiag, 'road_so_cap_giang_nam', ['town_gia_hung', 'thanh_phong_thon'])

  const portalToLacDuong = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'town_lac_duong',
  )
  expect(portalToLacDuong).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2400, y: 1083, stopRadius: 48, timeoutMs: 22_000 },
      { x: 4195, y: 1083, stopRadius: 42, timeoutMs: 20_000 },
      { x: portalToLacDuong!.x, y: portalToLacDuong!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Trung Châu Thành', { timeout: 60_000 })
  const lacDuongDiag = await waitForLivingZoneLoaded(page, 'town_lac_duong', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 10,
  })
  assertVramEvictedPreviousZones(lacDuongDiag, 'town_lac_duong', ['road_so_cap_giang_nam', 'town_gia_hung'])

  // Seed all 11 Wave 1 unlockedZoneIds, great_grandmaster realm, relay_town_lac_duong & silver cleanly -> verify 11-zone RelayTravelModal localization & Wave 2 story locks!
  await ensurePlayerAlive(page)
  await saveProgressViaSettings(page)
  const seededM8Save = await page.evaluate(
    ({ key, zoneIds }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing guest save before M8 seed')
      const parsed = JSON.parse(raw) as SavedM8EnvelopeShape
      parsed.slices.player.realmId = 'great_grandmaster'
      if (parsed.slices.unitStatsV3) {
        parsed.slices.unitStatsV3.realmId = 'great_grandmaster'
        parsed.slices.unitStatsV3.silverBalance = 300
      }
      if (parsed.slices.equipment) {
        parsed.slices.equipment.silver = 300
      }
      parsed.slices.world.currentZoneId = 'tieu_vien_gia_vien'
      parsed.slices.world.position = { x: 2208, y: 1368 }
      parsed.slices.world.unlockedZoneIds = [...zoneIds]
      parsed.slices.world.unlockedRelayStationIds = Array.from(
        new Set([...(parsed.slices.world.unlockedRelayStationIds ?? []), 'relay_town_gia_hung', 'relay_town_lac_duong']),
      )
      return JSON.stringify(parsed)
    },
    { key: SAVE_STORAGE_KEY, zoneIds: ALL_11_WAVE1_ZONE_IDS },
  )
  await reloadWithPendingGuestSave(page, seededM8Save)
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Đại Tông Sư')
  await closeHudDrawer(page)

  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  await expect(relayModal.locator('.zone-card')).toHaveCount(11)
  for (const title of EXPECTED_11_WAVE1_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await expect(relayModal.locator('[data-testid="map-node-zone-sect_cai_bang"]')).toHaveCount(0)
  await expect(relayModal.locator('[data-testid="map-node-zone-sect_dao_hoa_dao"]')).toHaveCount(0)
  await expect(relayModal.locator('[data-testid="map-node-zone-sect_ngu_doc"]')).toHaveCount(0)
  await assertCleanVietnamesePanel(relayModal)
  await page.getByTestId('btn-close-relay-modal').click()

  // Sail to Thuy Van Tran -> relay to Trung Chau Thanh -> Orthodox Lac Duong standard pricing vs O Nham 0% Free Trade.
  await sailFromVanTeDaoToThuyVan(page)
  await travelRelayFromMainland(page, 'relay_town_lac_duong', 'Trung Châu Thành', 'town_lac_duong')

  // Verify Ngu Doc medallion is greyed out and disabled as "Chua Mo" in v3.4 UI, then check Orthodox Trung Chau standard pricing via NPC Merchant.
  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-card-ngu_doc')).toBeVisible()
  await expect(page.getByTestId('sect-card-ngu_doc')).toBeDisabled()
  await expect(page.getByTestId('sect-coming-soon-ngu_doc')).toHaveText('Chưa Mở')
  await expect(page.getByTestId('sect-locked-box-ngu_doc')).toHaveCount(0)
  await expect(page.getByTestId('btn-trial-ngu_doc')).toHaveCount(0)
  await closeHudDrawer(page)

  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 2392, y: 1250, stopRadius: 56, timeoutMs: 22_000 },
      { x: 805, y: 1200, stopRadius: 48, timeoutMs: 20_000 },
      { x: 805, y: 1095, stopRadius: 55, timeoutMs: 12_000 },
    ],
    'merchant',
  )
  const orthodoxMerchantPanel = page.getByTestId('merchant-panel')
  await expect(orthodoxMerchantPanel).toBeVisible()
  const orthodoxTaxBadge = page.getByTestId('merchant-tax-status-badge')
  await expect(orthodoxTaxBadge).toHaveAttribute('data-tax-status', 'standard')
  await assertCleanVietnamesePanel(orthodoxMerchantPanel)

  const silverBeforeOrthodoxBuy = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeOrthodoxBuy).toBeGreaterThanOrEqual(90)
  await page.getByTestId('merchant-slot-shop_postnatal_helmet_cloth_cap').click()
  await page.getByTestId('btn-buy-shop_postnatal_helmet_cloth_cap').click()
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeOrthodoxBuy - 90)
  await closeHudDrawer(page)

  const portalToHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToHiemDia).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 805, y: 1200, stopRadius: 48, timeoutMs: 12_000 },
      { x: 2392, y: 1220, stopRadius: 56, timeoutMs: 20_000 },
      { x: 4186, y: 1198, stopRadius: 42, timeoutMs: 22_000 },
      { x: portalToHiemDia!.x, y: portalToHiemDia!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo', { timeout: 60_000 })
  const hiemDiaDiag = await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
    minEnemies: 3,
  })
  assertVramEvictedPreviousZones(hiemDiaDiag, 'road_hiem_dia_tay_nam', ['town_lac_duong', 'road_so_cap_giang_nam'])

  // Complete one safe escort to cover the 100-silver That Ban Son Dao deposit, then test 100% PvE High-Risk escort & fast-travel lock.
  const safeRes = await runHeadlessConvoyAction(page, { kind: 'convoy_start', routeZoneId: 'road_so_cap_giang_nam', depositSilver: 0, cargoValueSilver: 120 })
  expect(safeRes.ok).toBe(true)
  expect(safeRes.snapshot.pvpEnabledInCurrentZone).toBe(false)
  expect((await runHeadlessConvoyAction(page, { kind: 'convoy_advance', deltaProgress01: 1 })).ok).toBe(true)
  expect((await runHeadlessConvoyAction(page, { kind: 'convoy_deliver' })).snapshot.activeConvoy).toBeNull()

  const silverBeforeHiemDia = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeHiemDia).toBeGreaterThanOrEqual(100)
  const hiemDiaStart = await runHeadlessConvoyAction(page, { kind: 'convoy_start', routeZoneId: 'road_hiem_dia_tay_nam', depositSilver: 100, cargoValueSilver: 600 })
  expect(hiemDiaStart.ok).toBe(true)
  expect(hiemDiaStart.snapshot.activeConvoy?.routeZoneId).toBe('road_hiem_dia_tay_nam')
  expect(hiemDiaStart.snapshot.activeConvoy?.pvpEnabled).toBe(false)
  expect(hiemDiaStart.snapshot.fastTravelLockedByConvoy).toBe(true)

  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-convoy-lock-banner')).toBeVisible()
  await page.getByTestId('btn-close-relay-modal').click()

  expect((await runHeadlessConvoyAction(page, { kind: 'convoy_advance', deltaProgress01: 1 })).ok).toBe(true)
  const hiemDiaDeliver = await runHeadlessConvoyAction(page, { kind: 'convoy_deliver' })
  expect(hiemDiaDeliver.ok).toBe(true)
  expect(hiemDiaDeliver.snapshot.fastTravelLockedByConvoy).toBe(false)
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeHiemDia + 600)

  const dormantRob = await runHeadlessConvoyAction(page, { kind: 'convoy_pk_robbery' })
  expect(dormantRob.ok).toBe(false)
  expect(dormantRob.reason).toBe('pvp_convoy_dormant')

  const portalToHacThuy = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'town_hac_thuy',
  )
  expect(portalToHacThuy).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1308, y: 1671, stopRadius: 48, timeoutMs: 20_000 },
      { x: 1845, y: 1680, stopRadius: 32, timeoutMs: 14_000 },
      { x: 2250, y: 1605, stopRadius: 16, timeoutMs: 14_000 },
      { x: 2325, y: 1545, stopRadius: 16, timeoutMs: 12_000 },
      { x: 2565, y: 1440, stopRadius: 24, timeoutMs: 14_000 },
      { x: 3250, y: 1365, stopRadius: 14, timeoutMs: 18_000 },
      { x: 3440, y: 1365, stopRadius: 14, timeoutMs: 10_000 },
      { x: 3485, y: 1410, stopRadius: 12, timeoutMs: 10_000 },
      { x: 3535, y: 1410, stopRadius: 12, timeoutMs: 10_000 },
      { x: 3535, y: 1495, stopRadius: 12, timeoutMs: 10_000 },
      { x: 3560, y: 1498, stopRadius: 14, timeoutMs: 10_000 },
      { x: 4620, y: 1500, stopRadius: 30, timeoutMs: 18_000 },
      { x: portalToHacThuy!.x, y: portalToHacThuy!.y, stopRadius: 34, timeoutMs: 16_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Ô Nham Biên Trấn', { timeout: 60_000 })
  const hacThuyDiag = await waitForLivingZoneLoaded(page, 'town_hac_thuy', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 9,
  })
  assertVramEvictedPreviousZones(hacThuyDiag, 'town_hac_thuy', ['road_hiem_dia_tay_nam', 'town_lac_duong'])

  await openMerchantCommerceHallViaNpc(
    page,
    [
      { x: 240, y: 1425, stopRadius: 24, timeoutMs: 14_000 },
      { x: 840, y: 1455, stopRadius: 28, timeoutMs: 16_000 },
      { x: 930, y: 1305, stopRadius: 55, timeoutMs: 12_000 },
    ],
    'merchant',
  )
  const freeTradeMerchant = page.getByTestId('merchant-panel')
  await expect(freeTradeMerchant).toBeVisible()
  const freeTradeBadge = page.getByTestId('merchant-tax-status-badge')
  await expect(freeTradeBadge).toHaveAttribute('data-tax-status', 'free_trade')
  await expect(freeTradeBadge).toContainText('Ô Nham Biên Trấn: Miễn Thuế Tự Do (0%')
  await assertCleanVietnamesePanel(freeTradeMerchant)

  const silverBeforeHacThuyBuy = (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0
  expect(silverBeforeHacThuyBuy).toBeGreaterThanOrEqual(120)
  await page.getByTestId('merchant-slot-shop_postnatal_weapon_iron_blade').click()
  await page.getByTestId('btn-buy-shop_postnatal_weapon_iron_blade').click()
  await expect
    .poll(async () => (await readSavedM8Envelope(page)).slices.equipment?.silver ?? 0)
    .toBe(silverBeforeHacThuyBuy - 120)

  if (process.env.CAPTURE_M8_SCREENSHOT === '1') {
    await page.screenshot({ path: 'test-results/m8-o-nham-free-trade-raw.png' })
  }
  await closeHudDrawer(page)

  // 4. Final Save v3 & F5 reload R1-A land-position parity verification across world, sect, silver, Sat Khi, and clean assertions.
  await saveProgressViaSettings(page)
  const beforeReloadSave = await readSavedM8Envelope(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Ô Nham Biên Trấn')
  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Vô Môn Vô Phái')
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const afterReloadSave = await readSavedM8Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe(beforeReloadSave.slices.world.currentZoneId)
  expect(afterReloadSave.slices.sect?.activeSectId).toBeNull()
  expect(afterReloadSave.slices.sect?.satKhi ?? 0).toBe(0)
  expect(afterReloadSave.slices.equipment?.silver).toBe(beforeReloadSave.slices.equipment?.silver)

  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
