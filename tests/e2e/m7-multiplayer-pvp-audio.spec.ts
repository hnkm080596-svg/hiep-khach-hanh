// Playwright MS Edge E2E vertical slice for Milestone M7:
// 9-button L-Shape dock fit at 1280x720, muted audio zero-.wav fetch guarantee,
// Launch-Scope Solo-Mode M7 lock ("feature_not_open_yet" + solo WorldChatLogCard tabs),
// 100% PvE Convoy & Dormant PvP guard across interconnected Goi A routes
// (Van Te Dao -> Thach Khe Thon -> Thuy Van Tran -> Truong Dinh Quan Dao -> Trung Chau Thanh -> That Ban Son Dao <-> O Nham Bien Tran),
// Save v3 / F5 Law 4 home-spawn parity, and zero leaked asset/console errors.

import { expect, test, type Locator, type Page } from '@playwright/test'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  installMutedAudioInitScript,
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  walkWaypointsWithWasd,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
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
    unitStatsV3?: {
      realmId: string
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
    await expect(page.getByTestId('hud-combat-vitals')).not.toContainText(/Khí Huyết\s+0\s*\//, {
      timeout: 20_000,
    })
    await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, {
      timeout: 60_000,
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

interface HeadlessM7Snapshot {
  readonly shards: readonly { readonly shardId: string; readonly maxPlayers: number }[]
  readonly preferredShardId: string | null
  readonly nearbyPeers: readonly Record<string, unknown>[]
  readonly worldChatHistory: readonly { readonly messageId: string; readonly text: string }[]
  readonly activeDuel: { readonly status: string; readonly playerHp: number; readonly opponentHp: number } | null
  readonly activeCoop: { readonly dungeonId: string; readonly memberIds: readonly string[] } | null
  readonly activeConvoy: { readonly routeZoneId: string; readonly pvpEnabled: boolean } | null
  readonly fastTravelLockedByConvoy: boolean
  readonly pvpEnabledInCurrentZone: boolean
  readonly duelWins: number
  readonly coopClears: number
}

async function runHeadlessM7<T = HeadlessM7Snapshot>(
  page: Page,
  fn: 'snapshot' | 'action' | 'advanceDuel',
  cmd?: Record<string, unknown>,
): Promise<{ readonly ok: boolean; readonly reason?: string; readonly snapshot: T }> {
  return page.evaluate(
    ({ mode, payload }) => {
      const win = window as unknown as {
        __hkhPhaserGame?: {
          scene: {
            getScene: (key: string) => {
              initData?: {
                coordinator?: {
                  performM7Action: (c: unknown) => { ok: boolean; reason?: string }
                  getM7Snapshot: () => unknown
                  stepFrame: (dtMs: number) => void
                  saveNow: () => void
                }
              }
            } | null
          }
        }
      }
      const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
      if (!coord) throw new Error('Coordinator unavailable for M7 check')
      if (mode === 'snapshot') {
        return { ok: true, snapshot: coord.getM7Snapshot() }
      }
      if (mode === 'advanceDuel') {
        for (let i = 0; i < 4; i += 1) coord.stepFrame(1_000)
        return { ok: true, snapshot: coord.getM7Snapshot() }
      }
      const res = coord.performM7Action(payload)
      if (res.ok) coord.saveNow()
      return { ...res, snapshot: coord.getM7Snapshot() }
    },
    { mode: fn, payload: cmd ?? null },
  ) as Promise<{ readonly ok: boolean; readonly reason?: string; readonly snapshot: T }>
}

async function readShardMaxCapacities(page: Page): Promise<number[]> {
  const { snapshot } = await runHeadlessM7(page, 'snapshot')
  return snapshot.shards.map((s) => s.maxPlayers)
}

test('M7 vertical slice: 9-btn dock, muted 0-.wav, solo M7 lock, 100% PvE Convoy Lock & Goi A world chain', async ({
  page,
}) => {
  test.setTimeout(540_000)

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
    if (/\.(wav|mp3|ogg)(\?|$)/i.test(url)) {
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

  // 1. Fresh boot, mute audio BEFORE any canvas gesture, verify 9-button L-Shape dock fit at 1280x720.
  await installMutedAudioInitScript(page)
  await page.goto('/')
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  audioMutedGuardActive = true
  await waitForWorldReady(page, 45_000)
  expect(wavRequestsWhileMuted).toEqual([])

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
    const rects = Array.from(toolbar.querySelectorAll('.wuxia-dock-btn')).map((b) => b.getBoundingClientRect())
    const hArm = Array.from(toolbar.querySelectorAll('[data-testid="home-dock-row-bottom"] .wuxia-dock-btn')).length
    const vArm = Array.from(toolbar.querySelectorAll('[data-testid="home-dock-row-top"] .wuxia-dock-btn')).length
    return {
      buttonCount: rects.length,
      hArm,
      vArm,
      topRibbonClear: (() => {
        const rr = rib.getBoundingClientRect()
        const lr = leftDock.getBoundingClientRect()
        return rr.right <= lr.left || rr.left >= lr.right || rr.bottom <= lr.top || rr.top >= lr.bottom
      })(),
      bottomCombatClear: combat.getBoundingClientRect().left >= chat.getBoundingClientRect().right,
      allInsideViewport: rects.every((r) => r.left >= 0 && r.right <= 1280 && r.top >= 0 && r.bottom <= 720),
    }
  })
  expect(toolbarBounds).not.toBeNull()
  expect(toolbarBounds!.buttonCount).toBe(9)
  expect(toolbarBounds!.hArm).toBe(6)
  expect(toolbarBounds!.vArm).toBe(3)
  expect(toolbarBounds!.topRibbonClear).toBe(true)
  expect(toolbarBounds!.bottomCombatClear).toBe(true)
  expect(toolbarBounds!.allInsideViewport).toBe(true)
  await expect(page.getByTestId('btn-drawer-multiplayer_hub')).toHaveCount(0)
  await expect(page.getByTestId('btn-drawer-profession_market')).toHaveCount(0)
  await expect(page.getByTestId('btn-drawer-merchant')).toHaveCount(0)

  // Verify WorldChatLogCard renders solo-mode tabs cleanly without online Jianghu chat/input.
  await expect(page.getByTestId('chat-tab-all')).toBeVisible()
  await expect(page.getByTestId('chat-tab-loot')).toBeVisible()
  await expect(page.getByTestId('chat-tab-system')).toBeVisible()
  await expect(page.getByTestId('chat-tab-jianghu')).toHaveCount(0)
  await expect(page.getByTestId('world-chat-input')).toHaveCount(0)

  // 2. Town Shard Capacity (40-50), Wuxia Peer contract, and Wave 1 Solo-Mode M7 lock (feature_not_open_yet).
  const townCaps = await readShardMaxCapacities(page)
  expect(townCaps.length).toBeGreaterThan(0)
  for (const cap of townCaps) {
    expect(cap).toBeGreaterThanOrEqual(40)
    expect(cap).toBeLessThanOrEqual(50)
  }

  const initialM7 = (await runHeadlessM7(page, 'snapshot')).snapshot
  expect(initialM7.nearbyPeers.length).toBeGreaterThanOrEqual(2)
  const firstShardId = initialM7.shards[0]!.shardId
  const joinRes = await runHeadlessM7(page, 'action', { kind: 'join_shard', shardId: firstShardId })
  expect(joinRes.ok).toBe(false)
  expect(joinRes.reason).toBe('feature_not_open_yet')

  const worldDiag = await readWorldDiagnostics(page)
  expect(worldDiag.peerKeys).not.toContain(LEGACY_KEY_NAME)

  const chatRes = await runHeadlessM7(page, 'action', {
    kind: 'post_chat',
    senderName: 'Hiệp Khách',
    channel: 'world',
    text: 'Hao kiet tu hoi tai Giang Nam',
  })
  expect(chatRes.ok).toBe(false)
  expect(chatRes.reason).toBe('feature_not_open_yet')

  // 3. Verify Duel & Co-op actions cleanly fail closed under FIRST_SERVER_M7_ONLINE_LOCKED.
  const peer1 = initialM7.nearbyPeers[1] as { peerId: string; displayName: string }
  const duelInviteRes = await runHeadlessM7(page, 'action', {
    kind: 'duel_invite',
    opponentId: peer1.peerId,
    opponentName: peer1.displayName,
  })
  expect(duelInviteRes).toMatchObject({ ok: false, reason: 'feature_not_open_yet' })
  expect(await runHeadlessM7(page, 'action', { kind: 'coop_create', dungeonId: 'dungeon_co_lo_ren' })).toMatchObject({
    ok: false,
    reason: 'feature_not_open_yet',
  })

  // Advance realm to Tier 2 grandmaster (baseHp 2,800) so crossing Tier 2/3 That Ban Son Dao choke does not 1-shot starter 633 HP.
  await saveProgressViaSettings(page)
  const seededGrandmasterSave = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing guest save before M7 grandmaster realm seed')
    const parsed = JSON.parse(raw) as SavedM7EnvelopeShape
    parsed.slices.world.currentZoneId = 'tieu_vien_gia_vien'
    parsed.slices.world.position = { x: 2208, y: 1368 }
    parsed.slices.player.realmId = 'grandmaster'
    if (parsed.slices.unitStatsV3) {
      parsed.slices.unitStatsV3.realmId = 'grandmaster'
    }
    return JSON.stringify(parsed)
  }, SAVE_STORAGE_KEY)
  await reloadWithPendingGuestSave(page, seededGrandmasterSave)
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  await waitForWorldReady(page, 45_000)

  // 4. Ferry to Thach Khe Thon, unlock local relay, verify 100% PvE Escort contract & Convoy Fast-Travel Lock.
  await travelFromVanTeDaoToThachKhe(page)
  await walkWithWasdToPoint(page, 2107, 1589, { stopRadius: 42 })

  const dormantPvpGuard = await page.evaluate(() => {
    const win = window as Window & {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            initData?: {
              coordinator?: {
                performM7Action?: (cmd: { kind: string; bountyGoldCost?: number }) => unknown
              }
            }
          } | null
        }
      }
    }
    const coord = win.__hkhPhaserGame?.scene.getScene('WorldScene')?.initData?.coordinator
    return {
      rob: coord?.performM7Action?.({ kind: 'convoy_pk_robbery' }),
      capture: coord?.performM7Action?.({ kind: 'wanted_capture_level_a', bountyGoldCost: 10 }),
    }
  })
  expect(dormantPvpGuard.rob).toEqual({ ok: false, reason: 'pvp_convoy_dormant' })
  expect(dormantPvpGuard.capture).toEqual({ ok: false, reason: 'pvp_convoy_dormant' })

  const safeConvoyStart = await runHeadlessM7(page, 'action', {
    kind: 'convoy_start',
    routeZoneId: 'road_so_cap_giang_nam',
    depositSilver: 0,
    cargoValueSilver: 120,
  })
  expect(safeConvoyStart.ok).toBe(true)
  expect(safeConvoyStart.snapshot.fastTravelLockedByConvoy).toBe(true)

  // Attempt fast-travel during active convoy -> blocked cleanly with toast & no teleport.
  await page.getByTestId('btn-open-relays').click()
  await expect(page.getByTestId('relay-convoy-lock-banner')).toBeVisible()
  await expect(page.getByTestId('btn-travel-relay-relay_thanh_phong_nam_mon')).toBeDisabled()
  await expect(page.getByTestId('hud-zone')).toHaveText('Thạch Khê Thôn')
  await page.getByTestId('btn-close-relay-modal').click()

  // Deliver safe convoy to fund +120 silver (covers the 40-silver That Ban Son Dao PvE convoy deposit).
  expect((await runHeadlessM7(page, 'action', { kind: 'convoy_advance', deltaProgress01: 1 })).ok).toBe(true)
  const safeDeliver = await runHeadlessM7(page, 'action', { kind: 'convoy_deliver' })
  expect(safeDeliver.ok).toBe(true)
  expect(safeDeliver.snapshot.fastTravelLockedByConvoy).toBe(false)
  const afterSafeConvoySave = await readSavedM7Envelope(page)
  expect(afterSafeConvoySave.slices.equipment?.silver ?? 0).toBeGreaterThanOrEqual(120)

  // 5. Travel real portals Thach Khe -> Thuy Van -> Truong Dinh Quan Dao via WASD (0-PvP guard + 15-20 shard cap).
  await ensurePlayerAlive(page)
  await toggleAutoCombatWithKeyG(page, false)
  const beforePortalDiag = await readWorldDiagnostics(page)
  const starterPortal = beforePortalDiag.portals.find((p) => p.targetZoneId === 'town_gia_hung')
  expect(starterPortal).toBeDefined()
  await walkWithWasdToPoint(page, starterPortal!.x, starterPortal!.y, {
    stopRadius: 34,
    abortOnZoneChange: true,
  })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thủy Vân Trấn', { timeout: 60_000 })
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })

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
  await expect(page.getByTestId('world-zone-transition-curtain')).toHaveCount(0, { timeout: 60_000 })

  const roadSoCapCaps = await readShardMaxCapacities(page)
  expect(roadSoCapCaps.length).toBeGreaterThan(0)
  for (const cap of roadSoCapCaps) {
    expect(cap).toBeGreaterThanOrEqual(15)
    expect(cap).toBeLessThanOrEqual(20)
  }
  expect((await runHeadlessM7(page, 'snapshot')).snapshot.pvpEnabledInCurrentZone).toBe(false)

  // 6. Walk Truong Dinh -> Trung Chau Thanh -> That Ban Son Dao <-> O Nham Bien Tran via real portals cleanly.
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
  await waitForLivingZoneLoaded(page, 'town_lac_duong', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 10,
  })

  const portalToRoadHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToRoadHiemDia).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2392, y: 1220, stopRadius: 56, timeoutMs: 22_000 },
      { x: 4186, y: 1198, stopRadius: 42, timeoutMs: 22_000 },
      { x: portalToRoadHiemDia!.x, y: portalToRoadHiemDia!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
  })

  // Visit O Nham Bien Tran -> verify 3D multi-tier scene + return cleanly to That Ban Son Dao.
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
  await waitForLivingZoneLoaded(page, 'town_hac_thuy', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 9,
  })
  const portalBackToHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalBackToHiemDia).toBeDefined()
  await walkWithWasdToPoint(page, portalBackToHiemDia!.x, portalBackToHiemDia!.y, {
    stopRadius: 34,
    abortOnZoneChange: true,
  })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
  })

  // 7. 100% PvE High-Risk That Ban Son Dao Escort (0 PvP / 0 Sat Khi) inside Road Hiem Dia.
  const pvpCaps = await readShardMaxCapacities(page)
  expect(pvpCaps.length).toBeGreaterThan(0)
  for (const cap of pvpCaps) {
    expect(cap).toBeGreaterThanOrEqual(15)
    expect(cap).toBeLessThanOrEqual(20)
  }

  const beforeHiemDiaSilver = (await readSavedM7Envelope(page)).slices.equipment?.silver ?? 0
  const hiemStart = await runHeadlessM7(page, 'action', {
    kind: 'convoy_start',
    routeZoneId: 'road_hiem_dia_tay_nam',
    depositSilver: 40,
    cargoValueSilver: 260,
  })
  expect(hiemStart.ok).toBe(true)
  expect(hiemStart.snapshot.activeConvoy?.routeZoneId).toBe('road_hiem_dia_tay_nam')
  expect(hiemStart.snapshot.activeConvoy?.pvpEnabled).toBe(false)

  expect((await runHeadlessM7(page, 'action', { kind: 'convoy_advance', deltaProgress01: 1 })).ok).toBe(true)
  const hiemDeliver = await runHeadlessM7(page, 'action', { kind: 'convoy_deliver' })
  expect(hiemDeliver.ok).toBe(true)
  expect(hiemDeliver.snapshot.fastTravelLockedByConvoy).toBe(false)
  const afterDeliverSave = await readSavedM7Envelope(page)
  expect(afterDeliverSave.slices.equipment?.silver ?? 0).toBeGreaterThan(beforeHiemDiaSilver)
  expect(afterDeliverSave.slices.sect?.satKhi ?? 0).toBe(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo')

  // 8. Final Save v3 & F5 reload R1-A land-position parity verification across convoy & silver.
  await saveProgressViaSettings(page)
  const beforeReloadSave = await readSavedM7Envelope(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await ensureMutedAtBootOrReload(page)
  await waitForWorldReady(page, 45_000)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo')

  await saveProgressViaSettings(page)
  const afterReloadSave = await readSavedM7Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe(beforeReloadSave.slices.world.currentZoneId)
  expect(afterReloadSave.slices.equipment?.silver).toBe(beforeReloadSave.slices.equipment?.silver)
  expect(afterReloadSave.slices.multiplayer?.duelWins).toBe(beforeReloadSave.slices.multiplayer?.duelWins)
  expect(afterReloadSave.slices.multiplayer?.coopClears).toBe(beforeReloadSave.slices.multiplayer?.coopClears)

  const endToggle = page.getByTestId('home-dock-master-toggle')
  await endToggle.click()
  await expect(endToggle).toHaveAttribute('aria-expanded', 'true')
  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  await endToggle.click()

  expect(wavRequestsWhileMuted).toEqual([])
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
