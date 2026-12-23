// Playwright MS Edge E2E vertical slice for Milestone M9:
// Concept B 9-button L-Shape Dock & pure progression (zero aggregate Combat Power),
// WS 3D 2D pixel-art foliage alpha-cutout verification + [F] Kim Tuyen Dan Lo (zero auto-walk),
// multi-tier world zone hops + WebGL VRAM texture eviction,
// Wave 1 Launch-Scope 11-zone RelayTravelModal localization, live Chien Bao Hoi Uc defeat telemetry, and Law 4 F5 Home parity.

import fs from 'node:fs'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { closeHudDrawer, openHudDrawer, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  installMutedAudioInitScript,
  sailFromVanTeDaoToThuyVan,
  toggleAutoCombatWithKeyG,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'
import path from 'node:path'
import zlib from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|enemySkills|ux|advisor|multiplayer|merchant|sects|heartMethods|skills|passives)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/
const LEGACY_ROOM_KEY = ['equipment', 'hall'].join('_')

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

interface SavedM9EnvelopeShape {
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
    unitStatsV3?: {
      realmId?: string
      silverBalance: number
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
  hasWaterSurface: boolean
  placedDepthCount: number
  glowLightCount: number
  portals: { id: string; x: number; y: number; targetZoneId: string }[]
}

test.use({ viewport: { width: 1280, height: 720 } })

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function readRgbaPngCornerAlphas(filePath: string): readonly number[] {
  const buf = fs.readFileSync(filePath)
  expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true)

  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks: Buffer[] = []
  let offset = 8

  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset)
    const tag = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + len)
    if (tag === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data.readUInt8(8)
      colorType = data.readUInt8(9)
    } else if (tag === 'IDAT') {
      idatChunks.push(data)
    } else if (tag === 'IEND') {
      break
    }
    offset += 12 + len
  }

  expect(bitDepth).toBe(8)
  expect(colorType).toBe(6)
  expect(width).toBeGreaterThan(1)
  expect(height).toBeGreaterThan(1)

  const bpp = 4
  const stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const pixels = Buffer.alloc(height * stride)

  for (let y = 0; y < height; y += 1) {
    const filterType = raw.readUInt8(y * (stride + 1))
    const rowStart = y * (stride + 1) + 1
    const outStart = y * stride
    const prevStart = (y - 1) * stride
    for (let x = 0; x < stride; x += 1) {
      const byte = raw.readUInt8(rowStart + x)
      const left = x >= bpp ? pixels.readUInt8(outStart + x - bpp) : 0
      const up = y > 0 ? pixels.readUInt8(prevStart + x) : 0
      const upLeft = y > 0 && x >= bpp ? pixels.readUInt8(prevStart + x - bpp) : 0
      let recon = byte
      if (filterType === 1) recon = (byte + left) & 0xff
      else if (filterType === 2) recon = (byte + up) & 0xff
      else if (filterType === 3) recon = (byte + ((left + up) >> 1)) & 0xff
      else if (filterType === 4) recon = (byte + paethPredictor(left, up, upLeft)) & 0xff
      pixels.writeUInt8(recon, outStart + x)
    }
  }

  const alphaAt = (px: number, py: number): number => pixels.readUInt8((py * width + px) * bpp + 3)
  return [alphaAt(0, 0), alphaAt(width - 1, 0), alphaAt(0, height - 1), alphaAt(width - 1, height - 1)]
}

async function readSimTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return raw ? Number(raw) : 0
}

async function assertCleanVietnamesePanel(locator: Locator): Promise<void> {
  const txt = await locator.innerText()
  expect(txt).not.toMatch(LEAKED_I18N_RE)
  expect(txt).not.toMatch(BROKEN_VALUE_RE)
  expect(txt).not.toMatch(/\{[a-zA-Z0-9_]+\}|\(\s*[%/]\s*\)/)
  expect(txt).not.toMatch(/\b[a-z0-9]+_[a-z0-9_]+(?::(?:normal|elite|boss))?\b/)
  expect(txt).not.toContain(LEGACY_ROOM_KEY)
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

test('M9 vertical slice: Concept B 9-btn dock + zero Combat Power, 2D foliage alpha & [F] Kim Tuyen Dan Lo, multi-tier hops & Chien Bao Hoi Uc', async ({
  page,
}) => {
  test.setTimeout(540_000)

  // Verify WS 3D 2D pixel-art foliage skin textures have transparent PNG alpha corners (0,0,0,0), zero black quads.
  for (const layerName of ['tree_bamboo_a.png', 'tree_pine_a.png', 'tree_peach_a.png', 'bush_cluster.png']) {
    const filePath = path.resolve(process.cwd(), 'public/assets/ws3d/skins/jiangnan_starter', layerName)
    expect(readRgbaPngCornerAlphas(filePath)).toEqual([0, 0, 0, 0])
  }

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

  // 1. Fresh boot readiness in Van Te Dao, Concept B 9-btn dock & zero aggregate Combat Power.
  await installMutedAudioInitScript(page)
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')

  const toggle = page.getByTestId('home-dock-master-toggle')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  const hudLayout = await page.evaluate(() => {
    const topLeft = document.querySelector('[data-testid="world-top-left-dock"]')?.getBoundingClientRect()
    const ribbon = document.querySelector('[data-testid="world-currency-ribbon"]')?.getBoundingClientRect()
    const chat = document.querySelector('[data-testid="world-chat-card"]')?.getBoundingClientRect()
    const combat = document.querySelector('[data-testid="world-combat-bottom-cluster"]')?.getBoundingClientRect()
    const master = document.querySelector('[data-testid="home-dock-master-toggle"]')?.getBoundingClientRect()
    const minimap = document.querySelector('[data-testid="btn-open-relays"]')?.getBoundingClientRect()
    const skillBar = document.querySelector('[data-testid="hud-skill-bar"]')?.getBoundingClientRect()
    if (!topLeft || !ribbon || !chat || !combat || !master || !minimap || !skillBar) return null
    const boxes = [topLeft, ribbon, chat, combat, master]
    const overlaps = (a: DOMRect, b: DOMRect) =>
      !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
    let anyOverlap = false
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (overlaps(boxes[i]!, boxes[j]!)) anyOverlap = true
      }
    }
    return {
      anyOverlap,
      chatClearOfTopLeft: chat.top >= topLeft.bottom,
      chatClearOfCombat: combat.left >= chat.right,
      allInsideViewport: boxes.every((r) => r.left >= 0 && r.right <= 1280 && r.top >= 0 && r.bottom <= 720),
    }
  })
  expect(hudLayout).not.toBeNull()
  expect(hudLayout!.anyOverlap).toBe(false)
  expect(hudLayout!.chatClearOfTopLeft).toBe(true)
  expect(hudLayout!.chatClearOfCombat).toBe(true)
  expect(hudLayout!.allInsideViewport).toBe(true)
  await expect(page.getByTestId('hud-bottleneck-advisor')).toHaveCount(0)

  // Verify [Tab] L-Shape Dock opens 6 horizontal + 3 vertical buttons cleanly inside viewport.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.waitForTimeout(360)
  const openDockStats = await page.evaluate(() => {
    const toolbar = document.querySelector('[data-testid="hud-m2-toolbar"]')
    if (!toolbar) return null
    const btns = Array.from(toolbar.querySelectorAll('.wuxia-dock-btn')).map((b) => b.getBoundingClientRect())
    return {
      buttonCount: btns.length,
      allInViewport: btns.every((r) => r.left >= 0 && r.right <= 1280 && r.top >= 0 && r.bottom <= 720),
    }
  })
  expect(openDockStats).toEqual({ buttonCount: 9, allInViewport: true })
  await expect(page.getByTestId('btn-drawer-profession_market')).toHaveCount(0)
  await expect(page.getByTestId('btn-drawer-multiplayer_hub')).toHaveCount(0)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await openHudDrawer(page, 'progression')
  const progressionHost = page.getByTestId('m2-drawer-host')
  await expect(progressionHost).toBeVisible()
  const progressionText = await progressionHost.innerText()
  expect(progressionText).not.toContain('Lực Chiến')
  expect(progressionText).not.toContain('Combat Power')
  await assertCleanVietnamesePanel(progressionHost)
  await closeHudDrawer(page)

  // 2. Seed Wave 1 relay unlocks + silver, then sail Van Te Dao -> Thuy Van Tran -> walk Truong Dinh Quan Dao.
  await saveProgressViaSettings(page)
  const seededM9Save = await page.evaluate(
    ({ key, zoneIds }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before M9 seed')
      const parsed = JSON.parse(raw) as SavedM9EnvelopeShape
      parsed.slices.world.unlockedZoneIds = Array.from(
        new Set([...(parsed.slices.world.unlockedZoneIds ?? []), ...zoneIds]),
      )
      parsed.slices.world.unlockedRelayStationIds = Array.from(
        new Set([
          ...(parsed.slices.world.unlockedRelayStationIds ?? []),
          'relay_tieu_vien_harbor',
          'relay_town_gia_hung',
          'relay_road_so_cap',
          'relay_town_lac_duong',
        ]),
      )
      parsed.slices.world.currentZoneId = 'tieu_vien_gia_vien'
      parsed.slices.world.position = { x: 2208, y: 1368 }
      parsed.slices.player.realmId = 'grandmaster'
      if (parsed.slices.equipment) parsed.slices.equipment.silver = Math.max(parsed.slices.equipment.silver, 300)
      if (parsed.slices.unitStatsV3) {
        parsed.slices.unitStatsV3.realmId = 'grandmaster'
        parsed.slices.unitStatsV3.silverBalance = Math.max(parsed.slices.unitStatsV3.silverBalance, 300)
      }
      return JSON.stringify(parsed)
    },
    { key: SAVE_STORAGE_KEY, zoneIds: ALL_11_WAVE1_ZONE_IDS },
  )
  await reloadWithPendingGuestSave(page, seededM9Save)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)

  await sailFromVanTeDaoToThuyVan(page)
  await toggleAutoCombatWithKeyG(page, false)
  const portalToRoadSoCap = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_so_cap_giang_nam',
  )
  expect(portalToRoadSoCap).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 2200, y: 1204, stopRadius: 48, timeoutMs: 24_000 },
      { x: portalToRoadSoCap!.x, y: portalToRoadSoCap!.y, stopRadius: 34, timeoutMs: 28_000 },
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

  await walkWithWasdToPoint(page, 1012, 1083, { stopRadius: 48 })

  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  await expect(relayModal.getByTestId('boat-world-map-svg')).toBeVisible()
  await expect(relayModal.locator('.zone-card')).toHaveCount(11)
  for (const title of EXPECTED_11_WAVE1_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await expect(page.getByTestId('map-node-zone-sect_cai_bang')).toHaveCount(0)
  await expect(page.getByTestId('map-node-zone-sect_dao_hoa_dao')).toHaveCount(0)
  await expect(page.getByTestId('map-node-zone-sect_ngu_doc')).toHaveCount(0)
  await expect(relayModal.locator('[data-testid^="btn-guide-zone-"]')).toHaveCount(0)
  await assertCleanVietnamesePanel(relayModal)
  await page.getByTestId('btn-close-relay-modal').click()
  await expect(relayModal).toHaveCount(0)
  await expect(page.getByTestId('hud-guiding-wind-pill')).toHaveCount(0)

  // Verify [F] Kim Tuyen Dan Lo NEVER triggers auto-walk.
  const posBeforeWindWait = (await readWorldDiagnostics(page)).playerPos
  const tickBeforeWind = await readSimTickCount(page)
  await page.keyboard.press('KeyF')
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBeforeWind + 12)
  const posAfterWindWait = (await readWorldDiagnostics(page)).playerPos
  expect(posBeforeWindWait).not.toBeNull()
  expect(posAfterWindWait).not.toBeNull()
  expect(Math.hypot(posAfterWindWait!.x - posBeforeWindWait!.x, posAfterWindWait!.y - posBeforeWindWait!.y)).toBeLessThan(2)

  // 3. Traverse multi-tier core zones (Truong Dinh Quan Dao -> Huyen Nhac Son Lo -> Vo Dang Son -> Trung Chau Thanh -> That Ban Son Dao) via WASD + relay.
  const portalToFootVoDang = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'foot_vo_dang',
  )
  expect(portalToFootVoDang).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1380, y: 1083, stopRadius: 48, timeoutMs: 14_000 },
      { x: portalToFootVoDang!.x, y: portalToFootVoDang!.y, stopRadius: 34, timeoutMs: 22_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Huyền Nhạc Sơn Lộ', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'foot_vo_dang', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 0,
  })
  const portalToVoDang = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_vo_dang',
  )
  expect(portalToVoDang).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1564, y: 700, stopRadius: 48, timeoutMs: 16_000 },
      { x: portalToVoDang!.x, y: portalToVoDang!.y, stopRadius: 34, timeoutMs: 22_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Sơn', { timeout: 60_000 })
  const voDangDiag = await waitForLivingZoneLoaded(page, 'sect_vo_dang', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(voDangDiag, 'sect_vo_dang', ['foot_vo_dang', 'road_so_cap_giang_nam', 'town_gia_hung'])

  await travelRelayFromMainland(page, 'relay_town_lac_duong', 'Trung Châu Thành', 'town_lac_duong')
  const portalToHiemDia = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToHiemDia).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 4186, y: 1198, stopRadius: 42, timeoutMs: 14_000 },
      { x: portalToHiemDia!.x, y: portalToHiemDia!.y, stopRadius: 34, timeoutMs: 16_000 },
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
  assertVramEvictedPreviousZones(hiemDiaDiag, 'road_hiem_dia_tay_nam', ['town_lac_duong', 'sect_vo_dang'])

  // 4. Live Chien Bao Hoi Uc (CombatDefeatReportCard) vs Tam Ma Tong Su -> Dismiss -> Respawn to Van Te Dao -> F5 parity.
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1308, y: 1671, stopRadius: 48, timeoutMs: 18_000 },
      { x: 1845, y: 1680, stopRadius: 32, timeoutMs: 14_000 },
      { x: 2250, y: 1605, stopRadius: 16, timeoutMs: 14_000 },
      { x: 2325, y: 1545, stopRadius: 16, timeoutMs: 12_000 },
      { x: 2520, y: 1440, stopRadius: 24, timeoutMs: 14_000 },
      { x: 3250, y: 1365, stopRadius: 16, timeoutMs: 18_000 },
      { x: 3330, y: 1335, stopRadius: 16, timeoutMs: 10_000 },
      { x: 3495, y: 1200, stopRadius: 24, timeoutMs: 12_000 },
      { x: 3630, y: 1155, stopRadius: 24, timeoutMs: 12_000 },
      { x: 3705, y: 1065, stopRadius: 22, timeoutMs: 12_000 },
      { x: 3705, y: 915, stopRadius: 22, timeoutMs: 12_000 },
      { x: 3570, y: 825, stopRadius: 24, timeoutMs: 12_000 },
      { x: 3330, y: 825, stopRadius: 24, timeoutMs: 12_000 },
      { x: 3240, y: 915, stopRadius: 36, timeoutMs: 12_000 },
    ],
    { abortOnDefeat: true },
  )

  const defeatCard = page.getByTestId('combat-defeat-telemetry-card')
  await expect(defeatCard).toBeVisible({ timeout: 45_000 })
  for (const cat of ['telegraph_avoidance', 'qi_management', 'defensive_gear', 'crowd_control'] as const) {
    await expect(page.getByTestId(`defeat-score-${cat}`)).toBeVisible()
  }
  await expect(defeatCard.locator('[data-testid^="btn-defeat-open-"]')).toHaveCount(0)
  await expect(defeatCard).toContainText(
    /Tâm Ma Tông Sư|Tâm Ma Kiếm Trảm|Ma Kiếm Xuyên Hồn|Hỏa Ma Pháp Ấn|Tâm Ma Diệt Thế Hoàn|Vạn Kiếm Quy Ma/,
  )
  await expect(defeatCard).not.toContainText('Chiêu Thức Địch')
  await assertCleanVietnamesePanel(defeatCard)

  await page.getByTestId('btn-dismiss-defeat-report').click()
  await expect(defeatCard).toHaveCount(0)
  await ensurePlayerAlive(page)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo', { timeout: 60_000 })

  await saveProgressViaSettings(page)

  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
  await expect(defeatCard).toHaveCount(0)

  const afterReloadEnvelope = await page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as SavedM9EnvelopeShape) : null
  }, SAVE_STORAGE_KEY)
  expect(afterReloadEnvelope?.slices.world.currentZoneId).toBe('tieu_vien_gia_vien')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  await toggle.click()
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
