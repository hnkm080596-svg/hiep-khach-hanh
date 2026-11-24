// Playwright MS Edge E2E vertical slice for Milestone M5:
// Wave 2 full-scene world travel (Thanh Phong -> Gia Hung -> Quan Dao So Cap -> Lac Duong -> Vo Dang Phai),
// on-foot Wave 2 relay unlocks, Sect #2 Vo Dang Phai enrollment/duties/alcohol-allowed check,
// 5-tier quests + random encounters + 0 complete-gear drops + receipt idempotency,
// achievements + Title HUD pill, Outfit Gacha live Full Model Swap, Save v1 / F5 reload parity,
// and compressed screenshot proof when CAPTURE_M5_SCREENSHOT=1.

import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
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
    wuxiaContent?: {
      questReceipts: Record<string, { claimedAtMs: number; branchChoiceId?: string }>
      activeQuests: { questId: string }[]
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
      blocksAlcoholConsumables:
        typeof gauge?.blocksAlcoholConsumables === 'boolean' ? gauge.blocksAlcoholConsumables : null,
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
): Promise<void> {
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before world anchor update')
      const parsed = JSON.parse(raw) as SavedM5EnvelopeShape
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

test('M5 vertical slice: Wave 2 travel + relays, Vo Dang Phai, 5-tier quests + 0 gear rolls, achievements/title, and Outfit Gacha Model Swap', async ({
  page,
}) => {
  test.setTimeout(180_000)

  const errors: string[] = []
  const failedAssetRequests: string[] = []
  const loadedMapAssetUrls: string[] = []
  const loadedSpriteUrls: string[] = []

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
    } else if (url.includes('/assets/hd2d/sprites/') || url.includes('/assets/sprites/')) {
      loadedSpriteUrls.push(url)
    }
  })

  // 1. Fresh boot in Thanh Phong Thon -> portal into Gia Hung Tran.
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
  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  const starterDiag = await readWorldDiagnostics(page)
  const portalToGiaHung = starterDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(portalToGiaHung).toBeDefined()
  await walkToPoint(page, 1932, 1170, 24)
  await walkToPoint(page, 1928, 1235, 24)
  await walkToPoint(page, 1920, 1300, 24)
  await walkToPoint(page, 1912, 1365, 24)
  await walkToPoint(page, 1912, 1430, 24)
  await walkToPoint(page, 1910, 1475, 24)
  await clickWorldPointOnCanvas(page, portalToGiaHung!.x, 1535)

  await expect(page.getByTestId('hud-zone')).toHaveText('Gia Hưng Trấn', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'town_gia_hung', 8, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 9,
  })

  // 2. Travel Gia Hung -> Quan Dao So Cap via real portal + unlock relay_road_so_cap on foot.
  await repositionSaveAnchorAndReload(page, 'town_gia_hung', 4205, 1211)
  const ghDiag = await readWorldDiagnostics(page)
  const portalToRoad = ghDiag.portals.find((p) => p.targetZoneId === 'road_so_cap_giang_nam')
  expect(portalToRoad).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToRoad!.x, portalToRoad!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Sơ Cấp', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'road_so_cap_giang_nam', 9, {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 0,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/road_giang_nam/scene.json'))).toBe(
    true,
  )

  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 3010, 1620)
  const beforeRoadRelay = await readSavedM5Envelope(page)
  expect(beforeRoadRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_road_so_cap')
  await walkToPoint(page, 3176, 1723, 48)
  await page.getByTestId('btn-save-now').click()
  const afterRoadRelay = await readSavedM5Envelope(page)
  expect(afterRoadRelay.slices.world.unlockedRelayStationIds).toContain('relay_road_so_cap')

  // 3. Travel Quan Dao So Cap -> Lac Duong Thanh via real portal + unlock relay_town_lac_duong on foot.
  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 3174, 1112)
  const roadDiag = await readWorldDiagnostics(page)
  const portalToLacDuong = roadDiag.portals.find((p) => p.targetZoneId === 'town_lac_duong')
  expect(portalToLacDuong).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToLacDuong!.x, portalToLacDuong!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Lạc Dương Thành', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'town_lac_duong', 18, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 10,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/lac_duong/scene.json'))).toBe(true)

  await repositionSaveAnchorAndReload(page, 'town_lac_duong', 4356, 912)
  const beforeLacDuongRelay = await readSavedM5Envelope(page)
  expect(beforeLacDuongRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_town_lac_duong')
  // Walk east then south via WASD along the open cobblestone plaza to bypass foreground pagoda roof occlusion.
  await page.keyboard.down('KeyD')
  try {
    await expect
      .poll(async () => (await readWorldDiagnostics(page)).playerPos?.x ?? 0, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(4500)
  } finally {
    await page.keyboard.up('KeyD')
  }
  await page.keyboard.down('KeyS')
  try {
    await expect
      .poll(async () => (await readWorldDiagnostics(page)).playerPos?.y ?? 0, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1005)
  } finally {
    await page.keyboard.up('KeyS')
  }
  await page.getByTestId('btn-save-now').click()
  const afterLacDuongRelay = await readSavedM5Envelope(page)
  expect(afterLacDuongRelay.slices.world.unlockedRelayStationIds).toContain('relay_town_lac_duong')

  // 4. Travel Quan Dao So Cap -> Vo Dang Phai via real portal + unlock relay_vo_dang_tu_tieu on foot.
  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2608, 940)
  const roadVoDangDiag = await readWorldDiagnostics(page)
  const portalToVoDang = roadVoDangDiag.portals.find((p) => p.targetZoneId === 'sect_vo_dang')
  expect(portalToVoDang).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToVoDang!.x, portalToVoDang!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Phái', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'sect_vo_dang', 20, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 70,
    minNpcs: 4,
  })
  expect(loadedMapAssetUrls.some((u) => u.includes('/assets/ws3d/proto_zones/vo_dang/scene.json'))).toBe(true)

  await repositionSaveAnchorAndReload(page, 'sect_vo_dang', 3504, 1993)
  const beforeVoDangRelay = await readSavedM5Envelope(page)
  expect(beforeVoDangRelay.slices.world.unlockedRelayStationIds).not.toContain('relay_vo_dang_tu_tieu')
  await walkToPoint(page, 3699, 1993, 48)
  await page.getByTestId('btn-save-now').click()
  const afterVoDangRelay = await readSavedM5Envelope(page)
  expect(afterVoDangRelay.slices.world.unlockedRelayStationIds).toContain('relay_vo_dang_tu_tieu')

  // Step onto central courtyard plaza before Sect and JiangHu flows.
  await walkToPoint(page, 3609, 1993, 60)

  // 5. Sect #2 Vo Dang Phai: 3 trials, no branch lock, enroll, duties, and alcohol allowed (blocksAlcoholConsumables: false).
  await page.getByTestId('btn-drawer-sect').click()
  const sectPanel = page.getByTestId('sect-panel')
  await expect(sectPanel).toBeVisible()
  await expect(page.getByTestId('sect-card-vo_dang')).toBeVisible()
  await expect(page.locator('[data-testid^="btn-branch-vo_dang-"]')).toHaveCount(0)

  const wdTrialBtn = page.getByTestId('btn-trial-vo_dang')
  await wdTrialBtn.click()
  await wdTrialBtn.click()
  await wdTrialBtn.click()
  await expect(page.getByTestId('sect-card-vo_dang')).toContainText('3/3')

  await page.getByTestId('btn-enroll-vo_dang').click()
  await expect(page.getByTestId('hud-sect')).toHaveText('Võ Đang Phái')
  await expect(page.getByTestId('sect-active-view')).toBeVisible()

  await page.getByTestId('btn-duty-chant').click()
  await page.getByTestId('btn-duty-weekly-chore').click()
  await assertCleanVietnamesePanel(sectPanel)

  const voDangAlcoholFlag = (await readWorldDiagnostics(page)).blocksAlcoholConsumables
  expect(voDangAlcoholFlag).toBe(false)
  await page.getByTestId('btn-close-m2-drawer').click()

  await page.getByTestId('btn-save-now').click()
  const afterSectSave = await readSavedM5Envelope(page)
  expect(afterSectSave.slices.sect?.activeSectId).toBe('vo_dang')
  expect(afterSectSave.slices.sect?.contribution ?? 0).toBeGreaterThanOrEqual(145)
  const bagCountBeforeQuests = afterSectSave.slices.equipment?.bag.length ?? 0

  // 6. JiangHu Chronicle: 5-tier quests + RQ-COM encounter (0 complete-gear drops, receipt idempotency) + Achievements & Title HUD.
  await page.getByTestId('btn-drawer-jianghu_chronicle').click()
  const jhPanel = page.getByTestId('jianghu-chronicle-panel')
  await expect(jhPanel).toBeVisible()
  await expect(page.getByTestId('badge-zero-equipment-rolls')).toBeVisible()

  await page.getByTestId('btn-quest-accept-WQ-01').click()
  const claimWq1Btn = page.getByTestId('btn-quest-claim-WQ-01')
  await expect(claimWq1Btn).toBeEnabled()
  await claimWq1Btn.click()
  await expect(page.getByTestId('btn-quest-claim-WQ-01')).toHaveCount(0)
  await expect(page.getByTestId('quest-card-WQ-01')).toContainText('Đã Hoàn Thành')

  await page.getByTestId('btn-trigger-encounter').click()
  await expect(page.getByTestId('active-encounter-box')).toBeVisible()
  await page.getByTestId('btn-encounter-claim').click()
  await expect(page.getByTestId('active-encounter-box')).toHaveCount(0)
  await assertCleanVietnamesePanel(jhPanel)

  const duplicateAcceptBlocked = await page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            initData?: {
              coordinator?: {
                performM5Action?: (cmd: { kind: 'quest_accept'; questId: string }) => {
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
    return coord?.performM5Action?.({ kind: 'quest_accept', questId: 'WQ-01' }) ?? null
  })
  expect(duplicateAcceptBlocked).toEqual({ ok: false, reason: 'quest_already_claimed' })

  const afterQuestsSave = await readSavedM5Envelope(page)
  expect(afterQuestsSave.slices.wuxiaContent?.questReceipts['WQ-01']).toBeDefined()
  expect(afterQuestsSave.slices.wuxiaContent?.unlockedTitleIds).toContain('title_tan_thu_giang_ho')
  expect(afterQuestsSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBeforeQuests)

  // Claim unlocked achievements (3 Wave 2 relays -> +20 cosmeticSilk; Vo Dang enrolled -> +1 outfitToken) and equip Title.
  await page.getByTestId('m5-tab-achievements').click()
  await expect(page.getByTestId('badge-consignment-slot-bonus')).toBeVisible()
  const claimRelayAch = page.getByTestId('btn-achievement-claim-ach_relay_pioneer')
  await expect(claimRelayAch).toBeEnabled()
  await claimRelayAch.click()

  const claimSectAch = page.getByTestId('btn-achievement-claim-ach_sect_disciple')
  await expect(claimSectAch).toBeEnabled()
  await claimSectAch.click()

  await page.getByTestId('btn-equip-title-title_tan_thu_giang_ho').click()
  await expect(page.getByTestId('hud-player-title')).toHaveText('Tân Thủ Giang Hồ')
  await assertCleanVietnamesePanel(jhPanel)

  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.getByTestId('m5-tab-achievements').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m5-quests-achievements-raw.png' })
  }

  // 7. Outfit Gacha pull + Silk exchange for outfit_vo_mon_nu_default + Live Full Model Swap (vo_mon_nu_dd001).
  await page.getByTestId('m5-tab-wardrobe').click()
  await expect(page.getByTestId('badge-zero-p2w')).toBeVisible()
  const beforeGacha = await readSavedM5Envelope(page)
  const tokensBefore = beforeGacha.slices.wuxiaContent?.cosmeticGacha.outfitTokens ?? 0
  expect(tokensBefore).toBeGreaterThanOrEqual(1)

  await page.getByTestId('btn-gacha-pull-1').click()
  await expect(page.getByTestId('gacha-recent-pulls')).toBeVisible()
  const afterPull = await readSavedM5Envelope(page)
  expect(afterPull.slices.wuxiaContent?.cosmeticGacha.totalPulls).toBe(1)
  expect(afterPull.slices.wuxiaContent?.cosmeticGacha.outfitTokens).toBe(tokensBefore - 1)

  const exchangeNuBtn = page.getByTestId('btn-exchange-silk-outfit_vo_mon_nu_default')
  if ((await exchangeNuBtn.count()) > 0) {
    await expect(exchangeNuBtn).toBeEnabled()
    await exchangeNuBtn.click()
  }

  const equipNuBtn = page.getByTestId('btn-equip-outfit-outfit_vo_mon_nu_default')
  await expect(equipNuBtn).toBeVisible()
  await equipNuBtn.click()
  await expect(equipNuBtn).toBeDisabled()
  await assertCleanVietnamesePanel(jhPanel)

  // Verify live Full Model Swap inside Phaser WorldPlayerRenderer without reload.
  await expect
    .poll(
      async () => {
        const diag = await readWorldDiagnostics(page)
        return (
          diag.playerLoadedPackId === 'vo_mon_nu_dd001' &&
          Boolean(diag.playerTextureKey?.includes('vo_mon_nu_dd001'))
        )
      },
      { timeout: 15_000 },
    )
    .toBe(true)
  expect(loadedSpriteUrls.some((u) => u.includes('/assets/hd2d/sprites/vo_mon_nu_dd001/'))).toBe(true)

  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.getByTestId('m5-tab-wardrobe').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m5-wardrobe-gacha-raw.png' })
  }

  await page.getByTestId('btn-close-m2-drawer').click()
  if (process.env.CAPTURE_M5_SCREENSHOT === '1') {
    await page.waitForTimeout(350)
    await page.screenshot({ path: 'test-results/m5-wave2-world-raw.png' })
  }

  // 8. Final Save v1 & F5 reload parity verification across Wave 2 world, Vo Dang, quests, titles, and outfit swap.
  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeFinalReload = await readSavedM5Envelope(page)

  await page.reload()
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Phái')
  await expect(page.getByTestId('hud-sect')).toHaveText('Võ Đang Phái')
  await expect(page.getByTestId('hud-player-title')).toHaveText('Tân Thủ Giang Hồ')

  await waitForLivingZoneLoaded(page, 'sect_vo_dang', 20, {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 100,
    minNpcs: 4,
  })
  await expect
    .poll(
      async () => (await readWorldDiagnostics(page)).playerLoadedPackId === 'vo_mon_nu_dd001',
      { timeout: 15_000 },
    )
    .toBe(true)

  const afterFinalReload = await readSavedM5Envelope(page)
  expect(afterFinalReload.slices.world.currentZoneId).toBe('sect_vo_dang')
  expect(afterFinalReload.slices.sect?.activeSectId).toBe('vo_dang')
  expect(afterFinalReload.slices.sect?.contribution).toBe(beforeFinalReload.slices.sect?.contribution)
  expect(afterFinalReload.slices.player.spritePackId).toBe('vo_mon_nu_dd001')
  expect(afterFinalReload.slices.wuxiaContent?.equippedTitleId).toBe('title_tan_thu_giang_ho')
  expect(afterFinalReload.slices.wuxiaContent?.cosmeticGacha.equippedOutfitId).toBe('outfit_vo_mon_nu_default')
  expect(afterFinalReload.slices.wuxiaContent?.questReceipts['WQ-01']).toBeDefined()
  expect(afterFinalReload.slices.wuxiaContent?.achievementReceipts['ach_relay_pioneer']).toBeDefined()
  expect(afterFinalReload.slices.wuxiaContent?.achievementReceipts['ach_sect_disciple']).toBeDefined()

  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
