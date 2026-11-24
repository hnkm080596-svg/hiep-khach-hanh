// Playwright MS Edge E2E vertical slice for Milestone M7:
// 11-button single-row toolbar fit at 1280x720, muted audio zero-.wav fetch guarantee,
// Shard capacity (40-50 town vs 15-20 road), Wuxia Peer Inspect, World Chat,
// 1v1 Non-Lethal Duel (1 HP floor) & 3-player Co-op (0 tickets, 24h ClaimResourcePool),
// honest 3-tier Convoy & PK progression (Safe Zone guard -> Novice Road guard ->
// Road Hiem Dia Tay Nam PvP +100 Sat Khi robbery & Level A capture -> Hac Thuy verify),
// Save v1 / F5 parity, and compressed live screenshots.

import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
const LEAKED_I18N_RE =
  /\b(?:m7|multiplayer|relay|portals|world|npc|sects|heartMethods|skills|passives|dungeon|dungeons|offers)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/
const LEGACY_KEY_NAME = ['pathway', 'Id'].join('')
const LEGACY_POSE_NAME = ['sword', '_flight'].join('')
const LEGACY_REST_NAME = ['medi', 'tate'].join('')

interface SavedM7EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    player: {
      realmId: string
      staminaCurrent: number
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
    dungeonReward?: {
      pendingOffers: { offerId: string; sourceKind: string; sourceId: string }[]
    }
    multiplayer?: {
      preferredShardId: string | null
      activeConvoy: {
        convoyId: string
        routeZoneId: string
        pvpEnabled: boolean
      } | null
      stolenContrabandSilver: number
      wantedBountySilver: number
      prisonDebuffUntilMs: number
      duelWins: number
      duelCooldownUntilMs: number
      coopClears: number
      activeCoop?: { readonly dungeonId: string } | null
      worldChatHistory: { messageId: string; text: string }[]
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
  peerKeys: string[]
}

test.use({ viewport: { width: 1280, height: 720 } })

async function readSavedM7Envelope(page: Page): Promise<SavedM7EnvelopeShape> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_STORAGE_KEY)
  expect(raw).not.toBeNull()
  return JSON.parse(raw!) as SavedM7EnvelopeShape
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
  expect(text).not.toContain(LEGACY_KEY_NAME)
  expect(text).not.toContain(LEGACY_POSE_NAME)
  expect(text).not.toContain(LEGACY_REST_NAME)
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
                getM7Snapshot?: () => { nearbyPeers?: Record<string, unknown>[] }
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
    const firstPeer = scene?.initData?.coordinator?.getM7Snapshot?.().nearbyPeers?.[0]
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
      peerKeys: firstPeer ? Object.keys(firstPeer) : [],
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
      { timeout: 35_000 },
    )
    .toBe(true)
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
): Promise<void> {
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM7EnvelopeShape
      parsed.slices.world.currentZoneId = nextZoneId
      parsed.slices.world.position = { x: nx, y: ny }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    },
    { key: SAVE_STORAGE_KEY, nextZoneId: zoneId, nx: x, ny: y },
  )
  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
}

async function readShardMaxCapacities(page: Page): Promise<number[]> {
  await expect(page.getByTestId('multiplayer-hub-panel')).toBeVisible()
  await page.getByTestId('m7-tab-shard').click()
  const buttons = page.locator('[data-testid^="btn-select-shard-"]')
  await expect(buttons.first()).toBeVisible()
  const count = await buttons.count()
  const caps: number[] = []
  for (let i = 0; i < count; i += 1) {
    const label = await buttons.nth(i).innerText()
    const match = /\(\d+\/(\d+)\)/.exec(label)
    if (match) caps.push(Number(match[1]))
  }
  return caps
}

test('M7 vertical slice: 11-btn toolbar, muted 0-.wav, Shards/Peers/Chat, 1HP Duel, 3p Co-op, Convoy Lock & Live PvP Robbery', async ({
  page,
}) => {
  test.setTimeout(240_000)

  const errors: string[] = []
  const failedAssetRequests: string[] = []
  const wavRequestsWhileMuted: string[] = []
  let audioMutedGuardActive = false

  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`)
  })
  page.on('request', (req) => {
    const url = req.url()
    if (url.toLowerCase().includes('.wav')) {
      if (audioMutedGuardActive || url.includes('/assets/audio/')) {
        wavRequestsWhileMuted.push(url)
      }
    }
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

  // 1. Fresh boot, mute audio BEFORE any canvas gesture, verify 11-button single-row toolbar fit at 1280x720.
  await page.goto('/')
  await ensureMutedAtBootOrReload(page)
  audioMutedGuardActive = true
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  expect(wavRequestsWhileMuted).toEqual([])

  const tickBefore = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBefore + 2)

  const toolbarBounds = await page.evaluate(() => {
    const toolbar = document.querySelector('[data-testid="hud-m2-toolbar"]') as HTMLElement | null
    const vitals = document.querySelector('[data-testid="hud-combat-vitals"]') as HTMLElement | null
    if (!toolbar || !vitals) return null
    const rects = Array.from(toolbar.querySelectorAll('button')).map((b) => b.getBoundingClientRect())
    const rowTops = new Set(rects.map((r) => Math.round(r.top)))
    const tr = toolbar.getBoundingClientRect()
    const vr = vitals.getBoundingClientRect()
    return {
      buttonCount: rects.length,
      rowCount: rowTops.size,
      scrollWidth: toolbar.scrollWidth,
      clientWidth: toolbar.clientWidth,
      toolbarLeft: tr.left,
      vitalsRight: vr.right,
      allInsideViewport: rects.every((r) => r.left >= 0 && r.right <= 1280 && r.top >= 0 && r.bottom <= 720),
    }
  })
  expect(toolbarBounds).not.toBeNull()
  expect(toolbarBounds!.buttonCount).toBe(11)
  expect(toolbarBounds!.rowCount).toBe(1)
  expect(toolbarBounds!.scrollWidth).toBeLessThanOrEqual(toolbarBounds!.clientWidth)
  expect(toolbarBounds!.allInsideViewport).toBe(true)
  expect(toolbarBounds!.toolbarLeft).toBeGreaterThanOrEqual(toolbarBounds!.vitalsRight)

  // 2. Town Shard Capacity (40-50), Wuxia Peer Inspect, and World Chat.
  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  const m7Panel = page.getByTestId('multiplayer-hub-panel')
  await expect(m7Panel).toBeVisible()
  await expect(page.getByTestId('badge-transport-mode')).toBeVisible()

  const townCaps = await readShardMaxCapacities(page)
  expect(townCaps.length).toBeGreaterThan(0)
  for (const cap of townCaps) {
    expect(cap).toBeGreaterThanOrEqual(40)
    expect(cap).toBeLessThanOrEqual(50)
  }

  const shardBtns = page.locator('[data-testid^="btn-select-shard-"]')
  await shardBtns.first().click()
  await expect(shardBtns.first()).toHaveClass(/is-active/)

  const peerBtns = page.locator('[data-testid^="btn-inspect-peer-"]')
  expect(await peerBtns.count()).toBeGreaterThanOrEqual(2)
  await peerBtns.nth(1).click()
  const peerCard = page.getByTestId('peer-inspect-card')
  await expect(peerCard).toBeVisible()
  await assertCleanVietnamesePanel(peerCard)

  const worldDiag = await readWorldDiagnostics(page)
  expect(worldDiag.peerKeys).not.toContain(LEGACY_KEY_NAME)

  await page.getByTestId('input-world-chat').fill('Hao kiet tu hoi tai Giang Nam')
  await page.getByTestId('btn-send-world-chat').click()
  await expect(page.getByTestId('world-chat-list')).toContainText('Hao kiet tu hoi tai Giang Nam')
  await assertCleanVietnamesePanel(m7Panel)

  if (process.env.CAPTURE_M7_SCREENSHOT === '1') {
    await page.getByTestId('m7-tab-shard').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m7-shard-peer-inspect-raw.png' })
  }

  // 3. 1v1 Non-Lethal Duel (1 HP floor, 60s cooldown) & 3-Player Co-op (0 tickets, 24h ClaimResourcePool).
  await page.getByTestId('m7-tab-duel-coop').click()
  await expect(page.getByTestId('badge-duel-non-lethal')).toBeVisible()
  await expect(page.getByTestId('badge-coop-claim-pool')).toBeVisible()

  await page.getByTestId('btn-duel-start').click()
  const duelBox = page.getByTestId('active-duel-box')
  await expect(duelBox).toBeVisible()
  await expect(duelBox).toContainText('Đang Giao Đấu', { timeout: 10_000 })
  await page.getByTestId('btn-duel-resolve-win').click()
  await expect(duelBox).toContainText('Đã Phân Thắng Bại')
  await expect(duelBox).toContainText(/\bvs\s+1\b/)

  const staminaBeforeCoop = (await readSavedM7Envelope(page)).slices.player.staminaCurrent
  await page.getByTestId('btn-coop-create').click()
  await expect(page.getByTestId('active-coop-box')).toContainText('3/3')
  await page.getByTestId('btn-coop-clear').click()

  const afterCoopSave = await readSavedM7Envelope(page)
  const coopDungeonId = afterCoopSave.slices.multiplayer?.activeCoop?.dungeonId
  expect(coopDungeonId).toBeTruthy()
  expect(afterCoopSave.slices.multiplayer?.duelWins ?? 0).toBeGreaterThanOrEqual(1)
  expect(afterCoopSave.slices.multiplayer?.duelCooldownUntilMs ?? 0).toBeGreaterThan(0)
  expect(afterCoopSave.slices.multiplayer?.coopClears ?? 0).toBeGreaterThanOrEqual(1)
  expect(afterCoopSave.slices.player.staminaCurrent).toBeGreaterThanOrEqual(staminaBeforeCoop)
  expect(
    afterCoopSave.slices.dungeonReward?.pendingOffers.some(
      (o) => o.sourceKind === 'dungeon' && o.sourceId === coopDungeonId,
    ),
  ).toBe(true)

  if (process.env.CAPTURE_M7_SCREENSHOT === '1') {
    await page.getByTestId('m7-tab-duel-coop').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m7-duel-coop-raw.png' })
  }

  // Verify Co-op PendingBattleRewardOffer is queued inside Bi Canh -> Hom Thuong.
  await page.getByTestId('btn-close-m2-drawer').click()
  await page.getByTestId('btn-drawer-dungeon_bestiary').click()
  await page.getByTestId('m6-tab-offers').click()
  await expect(page.getByTestId('dungeon-bestiary-panel')).toContainText(/1\s*\/\s*20/)
  await page.getByTestId('btn-close-m2-drawer').click()

  // 4. Unlock local relay on foot for lock test, verify Safe Zone PK guard & Convoy Fast-Travel Lock.
  await walkToPoint(page, 1932, 1170, 24)
  await walkToPoint(page, 1928, 1235, 24)
  await walkToPoint(page, 1920, 1300, 24)
  await walkToPoint(page, 1912, 1365, 24)
  await walkToPoint(page, 1867, 1378, 28)
  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await page.getByTestId('m7-tab-convoy-pvp').click()

  await page.getByTestId('btn-convoy-rob-pvp').click()
  await expect(page.getByTestId('m7-status-banner')).toContainText('Khu An Toàn nghiêm cấm PK cướp tiêu.')
  await expect(page.getByTestId('bounty-sat-khi-pill')).toContainText('0')

  await page.getByTestId('btn-convoy-start-safe').click()
  await expect(page.getByTestId('convoy-fast-travel-lock')).toBeVisible()
  await page.getByTestId('btn-close-m2-drawer').click()

  // Attempt fast-travel during active convoy -> blocked cleanly with toast & no teleport.
  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-convoy-lock-banner')).toBeVisible()
  await page.getByTestId('btn-travel-relay-relay_thanh_phong_nam_mon').click()
  await expect(page.getByTestId('m3-travel-toast')).toContainText('Đang Áp Tiêu thủ công')
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')
  await page.getByTestId('btn-close-relay-modal').click()

  // Deliver safe convoy to fund +120 silver (covers the 40-silver PvP convoy deposit).
  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-deliver').click()
  await expect(page.getByTestId('convoy-fast-travel-lock')).toHaveCount(0)
  const afterSafeConvoySave = await readSavedM7Envelope(page)
  expect(afterSafeConvoySave.slices.equipment?.silver ?? 0).toBeGreaterThanOrEqual(120)
  await page.getByTestId('btn-close-m2-drawer').click()

  // 5. Travel real portals Thanh Phong -> Gia Hung -> Quan Dao So Cap (0-PvP guard + 15-20 shard cap).
  await ensurePlayerAlive(page)
  const beforePortalDiag = await readWorldDiagnostics(page)
  const starterPortal = beforePortalDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(starterPortal).toBeDefined()
  await walkToPoint(page, 1910, 1475, 42)
  await clickWorldPointOnCanvas(page, starterPortal!.x, 1535)
  await expect(page.getByTestId('hud-zone')).toHaveText('Gia Hưng Trấn', { timeout: 25_000 })

  await repositionSaveAnchorAndReload(page, 'town_gia_hung', 4205, 1211)
  const portalToRoadSoCap = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_so_cap_giang_nam',
  )
  expect(portalToRoadSoCap).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToRoadSoCap!.x, portalToRoadSoCap!.y)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Sơ Cấp', { timeout: 20_000 })

  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  const roadSoCapCaps = await readShardMaxCapacities(page)
  expect(roadSoCapCaps.length).toBeGreaterThan(0)
  for (const cap of roadSoCapCaps) {
    expect(cap).toBeGreaterThanOrEqual(15)
    expect(cap).toBeLessThanOrEqual(20)
  }
  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-rob-pvp').click()
  await expect(page.getByTestId('m7-status-banner')).toContainText('Quan Đạo Sơ Cấp bảo hộ 0 PvP.')
  await expect(page.getByTestId('bounty-sat-khi-pill')).toContainText('0')
  await page.getByTestId('btn-close-m2-drawer').click()

  // 6. Travel via Lac Duong -> Quan Dao Hiem Dia Tay Nam & visit Hac Thuy Bien Tran cleanly.
  await repositionSaveAnchorAndReload(page, 'town_lac_duong', 4367, 1162)
  const portalToRoadHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToRoadHiemDia).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToRoadHiemDia!.x, portalToRoadHiemDia!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
  })

  // Quick connected portal visit into Hac Thuy Bien Tran -> verify 3D multi-tier scene + return cleanly.
  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 4550, 1459)
  const portalToHacThuy = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'town_hac_thuy',
  )
  expect(portalToHacThuy).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToHacThuy!.x, portalToHacThuy!.y)
  await expect(page.getByTestId('hud-zone')).toHaveText('Hắc Thủy Biên Trấn', { timeout: 20_000 })
  await waitForLivingZoneLoaded(page, 'town_hac_thuy', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 9,
  })
  await repositionSaveAnchorAndReload(page, 'town_hac_thuy', 276, 1215)
  const portalBackToHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalBackToHiemDia).toBeDefined()
  await clickWorldPointOnCanvas(page, portalBackToHiemDia!.x, portalBackToHiemDia!.y)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam', { timeout: 25_000 })
  await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
  })

  // 7. Live PvP Convoy, Robbery (+100 Sat Khi), and Level A Capture (100% confiscation + 300s prison debuff) inside Road Hiem Dia.
  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  const pvpCaps = await readShardMaxCapacities(page)
  expect(pvpCaps.length).toBeGreaterThan(0)
  for (const cap of pvpCaps) {
    expect(cap).toBeGreaterThanOrEqual(15)
    expect(cap).toBeLessThanOrEqual(20)
  }

  await page.getByTestId('m7-tab-convoy-pvp').click()
  await page.getByTestId('btn-convoy-start-pvp').click()
  const activeConvoyBox = page.getByTestId('active-convoy-box')
  await expect(activeConvoyBox).toHaveAttribute('data-route-zone-id', 'road_hiem_dia_tay_nam')
  await expect(page.getByTestId('active-convoy-route-label')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')

  await page.getByTestId('btn-convoy-rob-pvp').click()
  await expect(page.getByTestId('bounty-sat-khi-pill')).toContainText('100')
  const afterRobSave = await readSavedM7Envelope(page)
  expect(afterRobSave.slices.sect?.satKhi).toBe(100)
  expect(afterRobSave.slices.multiplayer?.stolenContrabandSilver ?? 0).toBeGreaterThan(0)
  expect(afterRobSave.slices.multiplayer?.wantedBountySilver ?? 0).toBeGreaterThan(0)

  await page.getByTestId('btn-bounty-capture-level-a').click()
  const afterCaptureSave = await readSavedM7Envelope(page)
  expect(afterCaptureSave.slices.multiplayer?.stolenContrabandSilver).toBe(0)
  expect(afterCaptureSave.slices.multiplayer?.wantedBountySilver).toBe(0)
  expect(afterCaptureSave.slices.sect?.satKhi).toBe(0)
  expect(afterCaptureSave.slices.multiplayer?.prisonDebuffUntilMs ?? 0).toBeGreaterThan(Date.now() - 10_000)
  await expect(page.getByTestId('btn-convoy-start-pvp')).toBeDisabled()
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')
  await assertCleanVietnamesePanel(m7Panel)

  if (process.env.CAPTURE_M7_SCREENSHOT === '1') {
    await page.getByTestId('m7-tab-convoy-pvp').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/m7-convoy-bounty-raw.png' })
  }
  await page.getByTestId('btn-close-m2-drawer').click()

  // 8. Final Save v1 & F5 reload parity verification across world, chat, duel, co-op, and prison debuff.
  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeReloadSave = await readSavedM7Envelope(page)

  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')

  await page.getByTestId('btn-drawer-multiplayer_hub').click()
  await expect(page.getByTestId('world-chat-list')).toContainText('Hao kiet tu hoi tai Giang Nam')
  await assertCleanVietnamesePanel(m7Panel)

  const afterReloadSave = await readSavedM7Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe('road_hiem_dia_tay_nam')
  expect(afterReloadSave.slices.multiplayer?.duelWins).toBe(beforeReloadSave.slices.multiplayer?.duelWins)
  expect(afterReloadSave.slices.multiplayer?.coopClears).toBe(beforeReloadSave.slices.multiplayer?.coopClears)
  expect(afterReloadSave.slices.multiplayer?.prisonDebuffUntilMs).toBe(
    beforeReloadSave.slices.multiplayer?.prisonDebuffUntilMs,
  )
  expect(afterReloadSave.slices.multiplayer?.worldChatHistory).toHaveLength(
    beforeReloadSave.slices.multiplayer?.worldChatHistory.length ?? 0,
  )

  expect(wavRequestsWhileMuted).toEqual([])
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
