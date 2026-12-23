// Playwright MS Edge E2E vertical slice for Milestone M6:
// Compact 9-button L-Shape dock fit at 1280x720, Wave 3 full-scene travel & on-foot relays
// (Dao Hoa Dao, Ngu Doc Giao, Cai Bang - Dong Dinh Da), all 5/5 sects visible (3 locked "Chua Mo"),
// NPC-gated Commerce Hall (Guest-locked Cho Ky Gui), 0-Stamina dungeons + 2x ClaimResourcePool offer claims
// + 0-Stamina dismiss + 0 completed gear drops, Save v3 / F5 Law 4 home-spawn parity.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  openMerchantCommerceHallViaNpc,
  sailFromVanTeDaoToThuyVan,
  toggleAutoCombatWithKeyG,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:sects|heartMethods|skills|passives|dungeon|dungeons|bestiary|offers|m6|world|portals|relay|npc|worldBosses|professions|market)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/

interface PendingOfferShape {
  offerId: string
  sourceKind: string
  sourceId: string
  baseStaminaCost: number
  rewards: {
    silver: number
    combatExp: number
    materials: Record<string, number>
  }
}

interface SavedM6EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    player: {
      realmId: string
      combatExp: number
      staminaCurrent: number
      staminaMax: number
    }
    world: {
      currentZoneId: string
      position: { x: number; y: number }
      unlockedZoneIds: string[]
      unlockedRelayStationIds: string[]
      storyFlags?: Record<string, boolean>
    }
    equipment?: {
      silver: number
      bag: unknown[]
      materials: Record<string, number>
    }
    sect?: {
      activeSectId: string | null
      contribution: number
    }
    unitStatsV3?: {
      realmId: string
      silverBalance?: number
      layer0BaseStats?: { fuYuan?: number }
    }
    dungeonReward?: {
      activeDungeonId: string | null
      dungeonClearCounts: Record<string, number>
      weeklyWorldBossDamage: number
      dailyAssassinContractsUsed: number
      pendingOffers: PendingOfferShape[]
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
}

test.use({ viewport: { width: 1280, height: 720 } })

async function readSavedM6Envelope(page: Page): Promise<SavedM6EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM6EnvelopeShape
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
                getResolvedWorldZone?: (zoneId: string) => {
                  portals?: { id: string; x: number; y: number; targetZoneId: string }[]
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

test('M6 vertical slice: 5/5 Sects, Wave 3 maps & relays, Commerce Hall Consignment, 0-Stamina Dungeons & 2x Pool Claims', async ({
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

  // 1. Fresh boot readiness, 9-button L-Shape dock fit without overflow at 1280x720, and postnatal dungeon realm lock.
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  const toggle = page.getByTestId('home-dock-master-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(360)

  const toolbarBounds = await page.evaluate(() => {
    const toolbar = document.querySelector('[data-testid="hud-m2-toolbar"]') as HTMLElement | null
    const rib = document.querySelector('[data-testid="world-currency-ribbon"]') as HTMLElement | null
    const leftDock = document.querySelector('[data-testid="world-top-left-dock"]') as HTMLElement | null
    const chat = document.querySelector('[data-testid="world-chat-card"]') as HTMLElement | null
    const combat = document.querySelector('[data-testid="world-combat-bottom-cluster"]') as HTMLElement | null
    if (!toolbar || !rib || !leftDock || !chat || !combat) return null
    const buttons = Array.from(toolbar.querySelectorAll('.wuxia-dock-btn')).map((btn) => {
      const r = btn.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    })
    const lr = leftDock.getBoundingClientRect()
    const rr = rib.getBoundingClientRect()
    const cr = chat.getBoundingClientRect()
    const br = combat.getBoundingClientRect()
    return {
      buttonCount: buttons.length,
      topRibbonClear: rr.right <= lr.left || rr.left >= lr.right || rr.bottom <= lr.top || rr.top >= lr.bottom,
      bottomCombatClearFromChat: br.left >= cr.right,
      allInViewport: buttons.every((b) => b.left >= 0 && b.right <= 1280 && b.top >= 0 && b.bottom <= 720),
    }
  })
  expect(toolbarBounds).not.toBeNull()
  expect(toolbarBounds!.buttonCount).toBe(9)
  expect(toolbarBounds!.topRibbonClear).toBe(true)
  expect(toolbarBounds!.bottomCombatClearFromChat).toBe(true)
  expect(toolbarBounds!.allInViewport).toBe(true)
  await expect(page.getByTestId('btn-drawer-multiplayer_hub')).toHaveCount(0)
  await expect(page.getByTestId('btn-drawer-profession_market')).toHaveCount(0)
  await expect(page.getByTestId('btn-drawer-merchant')).toHaveCount(0)

  // Verify Option 2B crimson Threat Seal on innate dungeon at postnatal boot & Goi A Tran Thao Tham Coc dungeon title.
  await openHudDrawer(page, 'dungeon_bestiary')
  const preDgPanel = page.getByTestId('dungeon-bestiary-panel')
  await expect(preDgPanel).toContainText('Trân Thảo Thâm Cốc')
  await expect(preDgPanel).not.toContainText('Dược Vương Cốc')
  await page.getByTestId('dungeon-card-dungeon_co_lo_ren').click()
  await expect(page.getByTestId('dungeon-threat-seal')).toBeVisible()
  await expect(page.getByTestId('btn-dungeon-enter-dungeon_co_lo_ren')).toBeEnabled()
  await closeHudDrawer(page)

  // 2. Seed innate realm, Wave 2 sect storyFlags, silver & transit relays cleanly, then sail via boat + relays + portals.
  await saveProgressViaSettings(page)
  const seededWave3Save = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing guest save before Wave 3 travel seed')
    const parsed = JSON.parse(raw) as SavedM6EnvelopeShape
    parsed.slices.player.realmId = 'innate'
    ;(parsed.slices.player as Record<string, unknown>).realmRecalibratedV35 = true
    if (parsed.slices.unitStatsV3) {
      parsed.slices.unitStatsV3.realmId = 'innate'
      parsed.slices.unitStatsV3.silverBalance = 600
    }
    if (parsed.slices.equipment) {
      parsed.slices.equipment.silver = 600
    }
    parsed.slices.world.currentZoneId = 'tieu_vien_gia_vien'
    parsed.slices.world.position = { x: 2208, y: 1368 }
    parsed.slices.world.storyFlags = {
      ...(parsed.slices.world.storyFlags ?? {}),
      wave2_sect_cai_bang_open: true,
      wave2_sect_dao_hoa_open: true,
      wave2_sect_ngu_doc_open: true,
    }
    parsed.slices.world.unlockedZoneIds = Array.from(
      new Set([
        ...(parsed.slices.world.unlockedZoneIds ?? []),
        'tieu_vien_gia_vien',
        'town_gia_hung',
        'road_so_cap_giang_nam',
        'road_hiem_dia_tay_nam',
        'town_hac_thuy',
      ]),
    )
    parsed.slices.world.unlockedRelayStationIds = Array.from(
      new Set([
        ...(parsed.slices.world.unlockedRelayStationIds ?? []).filter(
          (id) =>
            id !== 'relay_dao_hoa_bich_hai' &&
            id !== 'relay_ngu_doc_tan_tien' &&
            id !== 'relay_cai_bang_temple',
        ),
        'relay_town_gia_hung',
        'relay_road_so_cap',
        'relay_road_hiem_dia_tay_nam',
        'relay_town_hac_thuy',
      ]),
    )
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)
  await reloadWithPendingGuestSave(page, seededWave3Save)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Tiên Thiên')
  await closeHudDrawer(page)

  // Sail to Thuy Van Tran & confirm Guest mode locks online P2P Consignment Market inside NPC Commerce Hall.
  await sailFromVanTeDaoToThuyVan(page)
  await toggleAutoCombatWithKeyG(page, false)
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
  await expect(pmPanel).toBeVisible()
  await expect(page.getByTestId('consignment-guest-lock-card')).toBeVisible()
  await closeHudDrawer(page)

  // Relay to That Ban Son Dao -> walk portal to Dao Hoa Dao -> verify relay_dao_hoa_bich_hai -> exit back to mainland.
  await travelRelayFromMainland(page, 'relay_road_hiem_dia_tay_nam', 'Thất Bàn Sơn Đạo', 'road_hiem_dia_tay_nam')
  const hdDiag = await readWorldDiagnostics(page)
  const portalToDaoHoa = hdDiag.portals.find((p) => p.targetZoneId === 'sect_dao_hoa_dao')
  expect(portalToDaoHoa).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1845, y: 1680, stopRadius: 42, timeoutMs: 14_000 },
      { x: 2235, y: 1680, stopRadius: 24, timeoutMs: 14_000 },
      { x: 2295, y: 1725, stopRadius: 22, timeoutMs: 12_000 },
      { x: 2550, y: 1875, stopRadius: 36, timeoutMs: 14_000 },
      { x: portalToDaoHoa!.x, y: portalToDaoHoa!.y, stopRadius: 34, timeoutMs: 16_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Đào Hoa Đảo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'sect_dao_hoa_dao', 12, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/dao_hoa_dao/scene.json'))).toBe(true)

  await walkWithWasdToPoint(page, 915, 1853, { stopRadius: 42 })
  await saveProgressViaSettings(page)
  const afterDhRelay = await readSavedM6Envelope(page)
  expect(afterDhRelay.slices.world.unlockedRelayStationIds).toContain('relay_dao_hoa_bich_hai')

  const dhExitPortal = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(dhExitPortal).toBeDefined()
  await walkWithWasdToPoint(page, dhExitPortal!.x, dhExitPortal!.y, {
    stopRadius: 34,
    abortOnZoneChange: true,
  })
  if ((await page.getByTestId('hud-zone').innerText()).trim() !== 'Thất Bàn Sơn Đạo') {
    await page.keyboard.press('KeyE')
  }
  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo', { timeout: 60_000 })
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })

  // 3. Relay to O Nham Bien Tran -> walk east portal to Ngu Doc Giao -> verify relay_ngu_doc_tan_tien.
  await travelRelayFromMainland(page, 'relay_town_hac_thuy', 'Ô Nham Biên Trấn', 'town_hac_thuy')
  const htNguDocDiag = await readWorldDiagnostics(page)
  const portalToNguDoc = htNguDocDiag.portals.find((p) => p.targetZoneId === 'sect_ngu_doc')
  expect(portalToNguDoc).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 495, y: 1695, stopRadius: 24, timeoutMs: 10_000 },
      { x: 495, y: 1545, stopRadius: 22, timeoutMs: 12_000 },
      { x: 810, y: 1500, stopRadius: 32, timeoutMs: 14_000 },
      { x: 1050, y: 1485, stopRadius: 32, timeoutMs: 14_000 },
      { x: 1365, y: 1485, stopRadius: 24, timeoutMs: 14_000 },
      { x: 1440, y: 1560, stopRadius: 20, timeoutMs: 12_000 },
      { x: 1905, y: 1560, stopRadius: 22, timeoutMs: 16_000 },
      { x: 1905, y: 1620, stopRadius: 20, timeoutMs: 10_000 },
      { x: 1965, y: 1620, stopRadius: 20, timeoutMs: 10_000 },
      { x: 2025, y: 1650, stopRadius: 24, timeoutMs: 10_000 },
      { x: 3120, y: 1650, stopRadius: 32, timeoutMs: 22_000 },
      { x: 3150, y: 1680, stopRadius: 24, timeoutMs: 10_000 },
      { x: 3480, y: 1680, stopRadius: 30, timeoutMs: 14_000 },
      { x: 3720, y: 1470, stopRadius: 24, timeoutMs: 14_000 },
      { x: 3795, y: 1455, stopRadius: 24, timeoutMs: 10_000 },
      { x: portalToNguDoc!.x, y: portalToNguDoc!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Ngũ Độc Giáo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'sect_ngu_doc', 15, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/ngu_doc/scene.json'))).toBe(true)

  await walkWithWasdToPoint(page, 2187, 1887, { stopRadius: 42 })
  await saveProgressViaSettings(page)
  const afterNdRelay = await readSavedM6Envelope(page)
  expect(afterNdRelay.slices.world.unlockedRelayStationIds).toContain('relay_ngu_doc_tan_tien')

  // 4. Relay to Truong Dinh Quan Dao -> walk south portal to Cai Bang - Dong Dinh Da & unlock relay_cai_bang_temple on foot.
  await travelRelayFromMainland(page, 'relay_road_so_cap', 'Trường Đình Quan Đạo', 'road_so_cap_giang_nam')
  const roadCaiBangDiag = await readWorldDiagnostics(page)
  const portalToCaiBang = roadCaiBangDiag.portals.find((p) => p.targetZoneId === 'sect_cai_bang')
  expect(portalToCaiBang).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 3150, y: 1350, stopRadius: 42, timeoutMs: 14_000 },
      { x: 2925, y: 1140, stopRadius: 36, timeoutMs: 14_000 },
      { x: 2610, y: 1095, stopRadius: 36, timeoutMs: 14_000 },
      { x: 2220, y: 1095, stopRadius: 28, timeoutMs: 16_000 },
      { x: 1935, y: 1665, stopRadius: 36, timeoutMs: 18_000 },
      { x: portalToCaiBang!.x, y: portalToCaiBang!.y, stopRadius: 34, timeoutMs: 16_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang · Động Đình Đà', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'sect_cai_bang', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 5,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/cai_bang/scene.json'))).toBe(true)

  await saveProgressViaSettings(page)
  const beforeCbRelay = await readSavedM6Envelope(page)
  expect(beforeCbRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_cai_bang_temple')
  await walkWaypointsWithWasd(page, [
    { x: 2195, y: 1050, stopRadius: 36, timeoutMs: 18_000 },
    { x: 2399, y: 885, stopRadius: 42, timeoutMs: 14_000 },
  ])
  await saveProgressViaSettings(page)
  const afterCbRelay = await readSavedM6Envelope(page)
  expect(afterCbRelay.slices.world.unlockedRelayStationIds).toContain('relay_cai_bang_temple')

  await walkWithWasdToPoint(page, 2317, 847, { stopRadius: 54 })

  // 5. All 5/5 Sects visible: Thieu Lam & Vo Dang live (Mountain Gate gated), while Ngu Doc / Dao Hoa Dao / Cai Bang are locked "Chua Mo".
  await openHudDrawer(page, 'sect')
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-card-thieu_lam')).toBeVisible()
  await expect(page.getByTestId('sect-card-vo_dang')).toBeVisible()
  await expect(page.getByTestId('sect-card-ngu_doc')).toBeVisible()
  await expect(page.getByTestId('sect-card-dao_hoa_dao')).toBeVisible()
  await expect(page.getByTestId('sect-card-cai_bang')).toBeVisible()
  await assertCleanVietnamesePanel(sectPanel)

  for (const lockedSectId of ['ngu_doc', 'dao_hoa_dao', 'cai_bang'] as const) {
    const lockedCard = page.getByTestId(`sect-card-${lockedSectId}`)
    await expect(lockedCard).toBeVisible()
    await expect(lockedCard).toBeDisabled()
    await expect(page.getByTestId(`sect-coming-soon-${lockedSectId}`)).toHaveText('Chưa Mở')
    await expect(page.getByTestId(`sect-locked-box-${lockedSectId}`)).toHaveCount(0)
    await expect(page.getByTestId(`btn-trial-${lockedSectId}`)).toHaveCount(0)
  }

  for (const liveSectId of ['thieu_lam', 'vo_dang'] as const) {
    await page.getByTestId(`sect-card-${liveSectId}`).click()
    await expect(page.getByTestId(`sect-locked-box-${liveSectId}`)).toHaveCount(0)
    await expect(page.getByTestId('sect-mountain-gate-required')).toBeVisible()
    await expect(page.getByTestId(`btn-enroll-${liveSectId}`)).toBeDisabled()
  }

  if (process.env.CAPTURE_M6_SCREENSHOT === '1') {
    await page.getByTestId('sect-card-cai_bang').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m6-five-sects-enroll-raw.png' })
  }
  await closeHudDrawer(page)

  // 6. Dungeons (0-Stamina entry/clear), JX1 Bestiary (6 Auras + Assassin + World Boss), 2x Pool Claim & Dismiss.
  await saveProgressViaSettings(page)
  const beforeM6Save = await readSavedM6Envelope(page)
  const staminaBefore = beforeM6Save.slices.player.staminaCurrent
  const bagCountBefore = beforeM6Save.slices.equipment?.bag.length ?? 0
  const silverBefore = beforeM6Save.slices.equipment?.silver ?? 0
  const combatExpBefore = beforeM6Save.slices.player.combatExp
  const fuYuanVal = beforeM6Save.slices.unitStatsV3?.layer0BaseStats?.fuYuan ?? 0
  const fortuneMult = 1 + 0.005 * fuYuanVal
  expect(staminaBefore).toBeGreaterThanOrEqual(200)

  await openHudDrawer(page, 'dungeon_bestiary')
  const m6Panel = page.getByTestId('dungeon-bestiary-panel')
  await expect(m6Panel).toBeVisible()
  await expect(page.getByTestId('badge-m6-zero-equipment')).toHaveCount(0)
  await expect(page.getByTestId('m2-drawer-help-btn')).toBeVisible()

  await page.getByTestId('m6-tab-dungeons').click()
  await page.getByTestId('dungeon-card-dungeon_co_lo_ren').click()
  await expect(page.getByTestId('btn-dungeon-complete-dungeon_co_lo_ren')).toHaveCount(0)
  await page.getByTestId('btn-dungeon-enter-dungeon_co_lo_ren').click()
  await expect(page.getByTestId('dungeon-bestiary-panel')).toHaveCount(0)
  await expect(page.getByTestId('dungeon-arena-hud-pill')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByTestId('hud-zone')).not.toHaveText('Cái Bang · Động Đình Đà')

  // Opening Son Ha Do inside an active dungeon instance shows the dungeon travel lock banner.
  await page.keyboard.press('KeyM')
  await expect(page.getByTestId('relay-travel-modal')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('relay-dungeon-lock-banner')).toBeVisible()
  await page.getByTestId('btn-close-relay-modal').click()
  await expect(page.getByTestId('relay-travel-modal')).toBeHidden()

  const completeOutcome = await page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            initData?: {
              coordinator?: {
                performM6Action?: (cmd: { kind: string; dungeonId: string }) => unknown
              }
            }
          } | null
        }
      }
    }
    const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
    return coord?.performM6Action?.({ kind: 'dungeon_complete', dungeonId: 'dungeon_co_lo_ren' })
  })
  expect(completeOutcome).toMatchObject({ ok: true })
  await page.getByTestId('btn-dungeon-hud-retreat').click()
  await expect(page.getByTestId('dungeon-arena-hud-pill')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang · Động Đình Đà', { timeout: 20_000 })
  await saveProgressViaSettings(page)
  await openHudDrawer(page, 'dungeon_bestiary')

  const afterDungeonSave = await readSavedM6Envelope(page)
  const enterClearDelta = afterDungeonSave.slices.player.staminaCurrent - staminaBefore
  expect(enterClearDelta).toBeGreaterThanOrEqual(0)
  expect(enterClearDelta).toBeLessThan(0.5)
  expect(afterDungeonSave.slices.dungeonReward?.dungeonClearCounts?.dungeon_co_lo_ren).toBe(1)
  expect(afterDungeonSave.slices.dungeonReward?.pendingOffers).toHaveLength(1)

  // Switch to Bestiary: verify Beggar Intel stays hidden when sectless, 6 JX1 Auras, Daily Assassin Contract, Golden World Bosses, and Goi A boss zones.
  await page.getByTestId('m6-tab-bestiary').click()
  await expect(page.getByTestId('beggar-intel-callout')).toHaveCount(0)
  expect(await m6Panel.locator('.aura-grid article').count()).toBe(6)
  await expect(page.getByTestId('boss-card-boss_gold_metal')).toBeVisible()
  const bestiaryText = await m6Panel.innerText()
  expect(bestiaryText).not.toContain('Lạc Dương')
  expect(bestiaryText).not.toContain('Tô Châu')
  expect(bestiaryText).not.toContain('Tương Dương')
  expect(bestiaryText).not.toContain('Hắc Thủy')

  // v3.4: 0 fake complete/challenge/guide buttons; accepting assassin reveals active-assassin-box directly.
  await page.getByTestId('btn-accept-assassin').click()
  await expect(page.getByTestId('btn-complete-assassin')).toHaveCount(0)
  await expect(page.getByTestId('btn-challenge-world-boss-boss_gold_metal')).toHaveCount(0)
  await expect(page.getByTestId('btn-guide-assassin-target')).toHaveCount(0)
  await expect(page.getByTestId('btn-guide-world-boss-boss_gold_metal')).toHaveCount(0)
  await expect(page.getByTestId('active-assassin-box')).toBeVisible()

  const worldHuntOutcomes = await page.evaluate(() => {
    const win = window as unknown as {
      __hkhPhaserGame?: {
        scene: {
          getScene(k: string): {
            initData?: {
              coordinator?: {
                performM6Action(cmd: Record<string, unknown>): { ok: boolean }
              }
            }
          } | null
        }
      }
    }
    const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
    return {
      assassin: coord?.performM6Action?.({ kind: 'assassin_complete' }),
      boss: coord?.performM6Action?.({ kind: 'golden_boss_contribute', bossId: 'boss_gold_metal', damageDealt: 1500 }),
    }
  })
  expect(worldHuntOutcomes.assassin).toMatchObject({ ok: true })
  expect(worldHuntOutcomes.boss).toMatchObject({ ok: true })
  await closeHudDrawer(page)
  await saveProgressViaSettings(page)
  await openHudDrawer(page, 'dungeon_bestiary')
  const afterBossSave = await readSavedM6Envelope(page)
  const bestiaryDelta = afterBossSave.slices.player.staminaCurrent - afterDungeonSave.slices.player.staminaCurrent
  expect(bestiaryDelta).toBeGreaterThanOrEqual(0)
  expect(bestiaryDelta).toBeLessThan(0.5)
  expect(afterBossSave.slices.dungeonReward?.pendingOffers).toHaveLength(3)
  expect(afterBossSave.slices.dungeonReward?.weeklyWorldBossDamage ?? 0).toBeGreaterThanOrEqual(1500)

  // Switch to Reward Offers: claim dungeon_co_lo_ren at 2x (2 * 60 = 120 Stamina) -> 0 completed gear added.
  await page.getByTestId('m6-tab-offers').click()
  const coLoRenOffer = afterBossSave.slices.dungeonReward!.pendingOffers.find(
    (offer) => offer.sourceId === 'dungeon_co_lo_ren',
  )
  const assassinOffer = afterBossSave.slices.dungeonReward!.pendingOffers.find(
    (offer) => offer.sourceKind === 'assassin_boss',
  )
  expect(coLoRenOffer).toBeDefined()
  expect(assassinOffer).toBeDefined()

  const staminaBeforeClaim = afterBossSave.slices.player.staminaCurrent
  await page.getByTestId(`btn-claim-offer-${coLoRenOffer!.offerId}-2`).click()
  const expectedCost2x = coLoRenOffer!.baseStaminaCost * 2
  const expectedSilverAfterClaim = silverBefore + Math.round(coLoRenOffer!.rewards.silver * 2 * fortuneMult)

  const afterClaimSave = await readSavedM6Envelope(page)
  const claimDelta = afterClaimSave.slices.player.staminaCurrent - staminaBeforeClaim
  expect(claimDelta).toBeGreaterThanOrEqual(-expectedCost2x - 0.01)
  expect(claimDelta).toBeLessThan(-expectedCost2x + 0.5)
  expect(afterClaimSave.slices.equipment?.silver ?? 0).toBe(expectedSilverAfterClaim)
  expect(afterClaimSave.slices.player.combatExp).toBe(combatExpBefore + coLoRenOffer!.rewards.combatExp * 2)
  expect(afterClaimSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBefore)

  if (process.env.CAPTURE_M6_SCREENSHOT === '1') {
    await page.getByTestId('m6-tab-offers').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m6-dungeons-offers-raw.png' })
  }

  // Dismiss assassin offer at 0 Stamina cost.
  const staminaBeforeDismiss = afterClaimSave.slices.player.staminaCurrent
  await page.getByTestId(`btn-dismiss-offer-${assassinOffer!.offerId}`).click()
  const afterDismissSave = await readSavedM6Envelope(page)
  const dismissDelta = afterDismissSave.slices.player.staminaCurrent - staminaBeforeDismiss
  expect(dismissDelta).toBeGreaterThanOrEqual(0)
  expect(dismissDelta).toBeLessThan(0.5)
  expect(afterDismissSave.slices.dungeonReward?.pendingOffers).toHaveLength(1)
  expect(afterDismissSave.slices.dungeonReward?.pendingOffers[0]?.sourceId).toBe('boss_gold_metal')
  await assertCleanVietnamesePanel(m6Panel)

  await closeHudDrawer(page)
  if (process.env.CAPTURE_M6_SCREENSHOT === '1') {
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/m6-wave3-sect-world-raw.png' })
  }

  // 7. Final Save v3 & F5 reload R1-A land-position parity verification.
  await saveProgressViaSettings(page)
  const beforeFinalReload = await readSavedM6Envelope(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang · Động Đình Đà')
  await openHudDrawer(page, 'progression')
  await expect(page.getByTestId('character-realm-line')).toContainText('Tiên Thiên')
  await closeHudDrawer(page)
  await openHudDrawer(page, 'sect')
  await expect(page.getByTestId('sect-affiliation-pill')).toContainText('Vô Môn Vô Phái')
  await closeHudDrawer(page)

  await saveProgressViaSettings(page)
  const afterReloadSave = await readSavedM6Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe(beforeFinalReload.slices.world.currentZoneId)
  expect(afterReloadSave.slices.world.unlockedZoneIds).toContain('sect_cai_bang')
  expect(afterReloadSave.slices.world.unlockedZoneIds).toContain('sect_dao_hoa_dao')
  expect(afterReloadSave.slices.world.unlockedZoneIds).toContain('sect_ngu_doc')
  expect(afterReloadSave.slices.sect?.activeSectId).toBeNull()
  expect(afterReloadSave.slices.player.staminaCurrent).toBeGreaterThanOrEqual(
    beforeFinalReload.slices.player.staminaCurrent - 0.01,
  )
  expect(afterReloadSave.slices.player.staminaCurrent).toBeLessThan(
    beforeFinalReload.slices.player.staminaCurrent + 1.5,
  )
  expect(afterReloadSave.slices.dungeonReward?.dungeonClearCounts?.dungeon_co_lo_ren).toBe(1)
  expect(afterReloadSave.slices.dungeonReward?.pendingOffers).toHaveLength(1)
  expect(afterReloadSave.slices.equipment?.silver).toBe(expectedSilverAfterClaim)

  await openHudDrawer(page, 'dungeon_bestiary')
  await page.getByTestId('m6-tab-bestiary').click()
  await expect(page.getByTestId('beggar-intel-callout')).toHaveCount(0)
  await page.getByTestId('m6-tab-offers').click()
  await expect(m6Panel).toContainText(/1\s*\/\s*20/)
  await assertCleanVietnamesePanel(m6Panel)

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
