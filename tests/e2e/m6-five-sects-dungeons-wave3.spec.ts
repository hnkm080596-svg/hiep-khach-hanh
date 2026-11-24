// Playwright MS Edge E2E vertical slice for Milestone M6:
// Compact 10-button toolbar fit at 1280x720, Wave 3 full-scene travel & on-foot relays
// (Dao Hoa Dao, Ngu Doc Giao, Cai Bang Tong Da), all 5/5 Wu Xing sects visible + Cai Bang Tinh Y
// (12 consignment slots + Beggar Intel Feed), 0-Stamina dungeons + 2x ClaimResourcePool offer claims
// + 0-Stamina dismiss + 0 completed gear drops, Save v1 / F5 parity, and live screenshots.

import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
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
      { timeout: 12_000 },
    )
    .toBeLessThan(stopRadius)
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
  realmOverride?: 'postnatal' | 'innate',
  resetRelayId?: string,
): Promise<void> {
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny, nextRealm, clearRelay }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM6EnvelopeShape
      parsed.slices.world.currentZoneId = nextZoneId
      parsed.slices.world.position = { x: nx, y: ny }
      if (clearRelay) {
        parsed.slices.world.unlockedRelayStationIds =
          parsed.slices.world.unlockedRelayStationIds.filter((id) => id !== clearRelay)
      }
      if (nextRealm) {
        parsed.slices.player.realmId = nextRealm
      }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    },
    {
      key: SAVE_STORAGE_KEY,
      nextZoneId: zoneId,
      nx: x,
      ny: y,
      nextRealm: realmOverride ?? null,
      clearRelay: resetRelayId ?? null,
    },
  )
  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
}

test('M6 vertical slice: 5/5 Sects, Wave 3 maps & relays, Cai Bang Tinh Y (12 slots + Beggar Intel), 0-Stamina Dungeons & 2x Pool Claims', async ({
  page,
}) => {
  test.setTimeout(180_000)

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

  // 1. Fresh boot readiness, live ticks, and 11-button toolbar fit without overflow at 1280x720.
  await page.goto('/')
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('hud-m2-toolbar')).toBeVisible()

  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  const toolbarBounds = await page.evaluate(() => {
    const toolbar = document.querySelector('[data-testid="hud-m2-toolbar"]') as HTMLElement | null
    const vitals = document.querySelector('[data-testid="hud-combat-vitals"]') as HTMLElement | null
    if (!toolbar || !vitals) return null
    const buttons = Array.from(toolbar.querySelectorAll('button')).map((btn) => {
      const r = btn.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    })
    const tr = toolbar.getBoundingClientRect()
    const vr = vitals.getBoundingClientRect()
    return {
      buttonCount: buttons.length,
      scrollWidth: toolbar.scrollWidth,
      clientWidth: toolbar.clientWidth,
      toolbarLeft: tr.left,
      toolbarRight: tr.right,
      vitalsRight: vr.right,
      allInViewport: buttons.every((b) => b.left >= 0 && b.right <= 1280 && b.top >= 0 && b.bottom <= 720),
    }
  })
  expect(toolbarBounds).not.toBeNull()
  expect(toolbarBounds!.buttonCount).toBe(11)
  expect(toolbarBounds!.scrollWidth).toBeLessThanOrEqual(toolbarBounds!.clientWidth)
  expect(toolbarBounds!.allInViewport).toBe(true)
  expect(toolbarBounds!.toolbarLeft).toBeGreaterThanOrEqual(toolbarBounds!.vitalsRight)

  // Verify realm lock on innate dungeon at postnatal boot.
  await page.getByTestId('btn-drawer-dungeon_bestiary').click()
  await expect(page.getByTestId('btn-dungeon-enter-dungeon_co_lo_ren')).toBeDisabled()
  await page.getByTestId('btn-close-m2-drawer').click()

  // 2. Travel Road Hiem Dia -> Dao Hoa Dao via connected portal & unlock relay_dao_hoa_bich_hai on foot.
  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 2451, 1866)
  const hdDiag = await readWorldDiagnostics(page)
  const portalToDaoHoa = hdDiag.portals.find((p) => p.targetZoneId === 'sect_dao_hoa_dao')
  expect(portalToDaoHoa).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToDaoHoa!.x, portalToDaoHoa!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Đào Hoa Đảo', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'sect_dao_hoa_dao', 12, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/dao_hoa_dao/scene.json'))).toBe(true)

  await repositionSaveAnchorAndReload(page, 'sect_dao_hoa_dao', 738, 1935, undefined, 'relay_dao_hoa_bich_hai')
  const beforeDhRelay = await readSavedM6Envelope(page)
  expect(beforeDhRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_dao_hoa_bich_hai')
  await walkToPoint(page, 785, 1900, 42)
  await walkToPoint(page, 865, 1880, 42)
  await walkToPoint(page, 915, 1853, 48)
  await page.getByTestId('btn-save-now').click()
  const afterDhRelay = await readSavedM6Envelope(page)
  expect(afterDhRelay.slices.world.unlockedRelayStationIds).toContain('relay_dao_hoa_bich_hai')

  // 3. Travel Hac Thuy -> Ngu Doc Giao via connected portal & unlock relay_ngu_doc_tan_tien on foot.
  await repositionSaveAnchorAndReload(page, 'town_hac_thuy', 4209, 1429)
  const htNguDocDiag = await readWorldDiagnostics(page)
  const portalToNguDoc = htNguDocDiag.portals.find((p) => p.targetZoneId === 'sect_ngu_doc')
  expect(portalToNguDoc).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToNguDoc!.x, portalToNguDoc!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Ngũ Độc Giáo', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'sect_ngu_doc', 15, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/ngu_doc/scene.json'))).toBe(true)

  await repositionSaveAnchorAndReload(page, 'sect_ngu_doc', 2144, 1697, undefined, 'relay_ngu_doc_tan_tien')
  const beforeNdRelay = await readSavedM6Envelope(page)
  expect(beforeNdRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_ngu_doc_tan_tien')
  await walkToPoint(page, 2165, 1785, 42)
  await walkToPoint(page, 2187, 1887, 48)
  await page.getByTestId('btn-save-now').click()
  const afterNdRelay = await readSavedM6Envelope(page)
  expect(afterNdRelay.slices.world.unlockedRelayStationIds).toContain('relay_ngu_doc_tan_tien')

  // 4. Advance realm to innate on Road So Cap portal staging, enter Cai Bang Tong Da & unlock relay_cai_bang_temple.
  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2767, 1588, 'innate')
  await expect(page.getByTestId('hud-realm')).toHaveText('Tiên Thiên')
  const roadCaiBangDiag = await readWorldDiagnostics(page)
  const portalToCaiBang = roadCaiBangDiag.portals.find((p) => p.targetZoneId === 'sect_cai_bang')
  expect(portalToCaiBang).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToCaiBang!.x, portalToCaiBang!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang Tổng Đà', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'sect_cai_bang', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 5,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/cai_bang/scene.json'))).toBe(true)

  await repositionSaveAnchorAndReload(page, 'sect_cai_bang', 2222, 803, 'innate')
  const beforeCbRelay = await readSavedM6Envelope(page)
  expect(beforeCbRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_cai_bang_temple')
  await walkToPoint(page, 2399, 885, 48)
  await page.getByTestId('btn-save-now').click()
  const afterCbRelay = await readSavedM6Envelope(page)
  expect(afterCbRelay.slices.world.unlockedRelayStationIds).toContain('relay_cai_bang_temple')

  await walkToPoint(page, 2317, 847, 60)

  // 5. All 5/5 Wu Xing Sects visible; enroll Cai Bang Tinh Y (12 consignment slots) + weekly chore.
  await page.getByTestId('btn-drawer-sect').click()
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-card-thieu_lam')).toBeVisible()
  await expect(page.getByTestId('sect-card-vo_dang')).toBeVisible()
  await expect(page.getByTestId('sect-card-ngu_doc')).toBeVisible()
  await expect(page.getByTestId('sect-card-dao_hoa_dao')).toBeVisible()
  await expect(page.getByTestId('sect-card-cai_bang')).toBeVisible()
  await assertCleanVietnamesePanel(sectPanel)

  await page.getByTestId('btn-branch-cai_bang-tinh_y').click()
  const cbTrialBtn = page.getByTestId('btn-trial-cai_bang')
  await cbTrialBtn.click()
  await cbTrialBtn.click()
  await cbTrialBtn.click()
  await expect(page.getByTestId('sect-card-cai_bang')).toContainText('3/3')

  if (process.env.CAPTURE_M6_SCREENSHOT === '1') {
    await page.getByTestId('sect-card-cai_bang').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m6-five-sects-enroll-raw.png' })
  }

  await page.getByTestId('btn-enroll-cai_bang').click()
  await expect(page.getByTestId('hud-sect')).toHaveText('Cái Bang')
  await expect(page.getByTestId('sect-active-view')).toBeVisible()
  await expect(page.getByTestId('sect-active-view')).toContainText('Tịnh Y Phái')

  await page.getByTestId('btn-duty-weekly-chore').click()
  await expect(page.getByTestId('sect-active-view')).toContainText('120')
  await assertCleanVietnamesePanel(sectPanel)
  await page.getByTestId('btn-close-m2-drawer').click()

  // Confirm Tinh Y +2 Consignment Market slot delta raises max slots from 10 to 12.
  await page.getByTestId('btn-drawer-profession_market').click()
  const pmPanel = page.getByTestId('profession-market-panel')
  await expect(pmPanel).toBeVisible()
  await page.getByTestId('m4-tab-market').click()
  await expect(pmPanel).toContainText(/Ô treo:\s*0\s*\/\s*12/)
  await page.getByTestId('btn-close-m2-drawer').click()

  // 6. Dungeons (0-Stamina entry/clear), Beggar Intel + JX1 Auras + Assassin + World Boss, 2x Pool Claim & Dismiss.
  await page.getByTestId('btn-save-now').click()
  const beforeM6Save = await readSavedM6Envelope(page)
  const staminaBefore = beforeM6Save.slices.player.staminaCurrent
  const bagCountBefore = beforeM6Save.slices.equipment?.bag.length ?? 0
  const silverBefore = beforeM6Save.slices.equipment?.silver ?? 0
  const combatExpBefore = beforeM6Save.slices.player.combatExp
  expect(staminaBefore).toBeGreaterThanOrEqual(200)

  await page.getByTestId('btn-drawer-dungeon_bestiary').click()
  const m6Panel = page.getByTestId('dungeon-bestiary-panel')
  await expect(m6Panel).toBeVisible()
  await expect(page.getByTestId('badge-m6-zero-equipment')).toBeVisible()

  await page.getByTestId('m6-tab-dungeons').click()
  await page.getByTestId('btn-dungeon-enter-dungeon_co_lo_ren').click()
  await page.getByTestId('btn-dungeon-complete-dungeon_co_lo_ren').click()

  const afterDungeonSave = await readSavedM6Envelope(page)
  const enterClearDelta = afterDungeonSave.slices.player.staminaCurrent - staminaBefore
  expect(enterClearDelta).toBeGreaterThanOrEqual(0)
  expect(enterClearDelta).toBeLessThan(0.5)
  expect(afterDungeonSave.slices.dungeonReward?.dungeonClearCounts?.dungeon_co_lo_ren).toBe(1)
  expect(afterDungeonSave.slices.dungeonReward?.pendingOffers).toHaveLength(1)

  // Switch to Bestiary: verify Beggar Intel callout, 6 JX1 Auras, Daily Assassin Contract, and Golden World Boss.
  await page.getByTestId('m6-tab-bestiary').click()
  await expect(page.getByTestId('beggar-intel-callout')).toBeVisible()
  expect(await m6Panel.locator('.aura-grid article').count()).toBe(6)

  await page.getByTestId('btn-accept-assassin').click()
  const completeAssassinBtn = page.getByTestId('btn-complete-assassin')
  await expect(completeAssassinBtn).toBeEnabled()
  await completeAssassinBtn.click()

  await page.getByTestId('btn-challenge-world-boss-boss_gold_metal').click()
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

  const afterClaimSave = await readSavedM6Envelope(page)
  const claimDelta = afterClaimSave.slices.player.staminaCurrent - staminaBeforeClaim
  expect(claimDelta).toBeGreaterThanOrEqual(-expectedCost2x - 0.01)
  expect(claimDelta).toBeLessThan(-expectedCost2x + 0.5)
  expect(afterClaimSave.slices.equipment?.silver ?? 0).toBe(silverBefore + coLoRenOffer!.rewards.silver * 2)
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

  await page.getByTestId('btn-close-m2-drawer').click()
  if (process.env.CAPTURE_M6_SCREENSHOT === '1') {
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/m6-wave3-sect-world-raw.png' })
  }

  // 7. Final Save v1 & F5 reload parity verification.
  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeFinalReload = await readSavedM6Envelope(page)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang Tổng Đà')
  await expect(page.getByTestId('hud-sect')).toHaveText('Cái Bang')
  await expect(page.getByTestId('hud-realm')).toHaveText('Tiên Thiên')

  await waitForLivingZoneLoaded(page, 'sect_cai_bang', 6, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 5,
  })

  const afterReloadSave = await readSavedM6Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe('sect_cai_bang')
  expect(afterReloadSave.slices.sect?.activeSectId).toBe('cai_bang')
  expect(afterReloadSave.slices.sect?.contribution ?? 0).toBeGreaterThanOrEqual(120)
  expect(afterReloadSave.slices.player.staminaCurrent).toBeGreaterThanOrEqual(
    beforeFinalReload.slices.player.staminaCurrent - 0.01,
  )
  expect(afterReloadSave.slices.player.staminaCurrent).toBeLessThan(
    beforeFinalReload.slices.player.staminaCurrent + 1.5,
  )
  expect(afterReloadSave.slices.dungeonReward?.dungeonClearCounts?.dungeon_co_lo_ren).toBe(1)
  expect(afterReloadSave.slices.dungeonReward?.pendingOffers).toHaveLength(1)
  expect(afterReloadSave.slices.equipment?.silver).toBe(silverBefore + coLoRenOffer!.rewards.silver * 2)

  await page.getByTestId('btn-drawer-profession_market').click()
  await page.getByTestId('m4-tab-market').click()
  await expect(pmPanel).toContainText(/Ô treo:\s*0\s*\/\s*12/)
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-drawer-dungeon_bestiary').click()
  await page.getByTestId('m6-tab-bestiary').click()
  await expect(page.getByTestId('beggar-intel-callout')).toBeVisible()
  await page.getByTestId('m6-tab-offers').click()
  await expect(m6Panel).toContainText(/1\s*\/\s*20/)
  await assertCleanVietnamesePanel(m6Panel)

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
