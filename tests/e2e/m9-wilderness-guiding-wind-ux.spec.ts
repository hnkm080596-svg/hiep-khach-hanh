// Playwright MS Edge E2E vertical slice for Milestone M9:
// 11-button single-row toolbar & non-overlapping Vo Do Chi Nam (QI-D6 zero aggregate Combat Power),
// WS 3D 2D pixel-art foliage alpha-cutout verification + Thanh Phong Dan Lo (zero auto-walk),
// multi-tier world zone hops + WebGL VRAM texture eviction,
// 11-zone RelayTravelModal localization, live Chien Bao Hoi Uc defeat telemetry, and Save v1 / F5 parity.

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|ux|advisor|multiplayer|merchant|sects|heartMethods|skills|passives)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/
const LEGACY_ROOM_KEY = ['equipment', 'hall'].join('_')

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
      unlockedRelayStationIds: string[]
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
): Promise<void> {
  await ensurePlayerAlive(page)
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM9EnvelopeShape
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

test('M9 vertical slice: 11-btn toolbar + Vo Do Chi Nam, 2D foliage alpha & Thanh Phong Dan Lo, multi-tier hops & Chien Bao Hoi Uc', async ({
  page,
}) => {
  test.setTimeout(240_000)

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

  // 1. Fresh boot readiness, 11-button single-row toolbar & non-overlapping Vo Do Chi Nam (QI-D6 pure).
  await page.goto('/')
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')

  const toolbarBounds = await page.evaluate(() => {
    const toolbar = document.querySelector('[data-testid="hud-m2-toolbar"]') as HTMLElement | null
    const vitals = document.querySelector('[data-testid="hud-combat-vitals"]') as HTMLElement | null
    const advisor = document.querySelector('[data-testid="hud-bottleneck-advisor"]') as HTMLElement | null
    const skillBar = document.querySelector('[data-testid="hud-skill-bar"]') as HTMLElement | null
    if (!toolbar || !vitals || !advisor || !skillBar) return null
    const btnRects = Array.from(toolbar.querySelectorAll('button')).map((b) => b.getBoundingClientRect())
    const tr = toolbar.getBoundingClientRect()
    const vr = vitals.getBoundingClientRect()
    const ar = advisor.getBoundingClientRect()
    const sr = skillBar.getBoundingClientRect()
    return {
      buttonCount: btnRects.length,
      rowCount: new Set(btnRects.map((r) => Math.round(r.top))).size,
      scrollWidth: toolbar.scrollWidth,
      clientWidth: toolbar.clientWidth,
      toolbarLeft: tr.left,
      vitalsRight: vr.right,
      vitalsBottom: vr.bottom,
      advisorTop: ar.top,
      advisorRight: ar.right,
      advisorLeft: ar.left,
      advisorBottom: ar.bottom,
      skillBarLeft: sr.left,
      allButtonsInViewport: btnRects.every((r) => r.left >= 0 && r.right <= 1280 && r.top >= 0 && r.bottom <= 720),
    }
  })
  expect(toolbarBounds).not.toBeNull()
  expect(toolbarBounds!.buttonCount).toBe(11)
  expect(toolbarBounds!.rowCount).toBe(1)
  expect(toolbarBounds!.scrollWidth).toBeLessThanOrEqual(toolbarBounds!.clientWidth)
  expect(toolbarBounds!.allButtonsInViewport).toBe(true)
  expect(toolbarBounds!.toolbarLeft).toBeGreaterThanOrEqual(toolbarBounds!.vitalsRight)
  expect(toolbarBounds!.advisorTop).toBeGreaterThanOrEqual(toolbarBounds!.vitalsBottom)
  expect(toolbarBounds!.advisorRight).toBeLessThanOrEqual(toolbarBounds!.skillBarLeft)
  expect(toolbarBounds!.advisorLeft).toBeGreaterThanOrEqual(0)
  expect(toolbarBounds!.advisorBottom).toBeLessThanOrEqual(720)

  const advisorCard = page.getByTestId('hud-bottleneck-advisor')
  await expect(advisorCard).toBeVisible()
  const advisorText = await advisorCard.innerText()
  expect(advisorText).not.toContain('Lực Chiến')
  expect(advisorText).not.toContain('Combat Power')
  expect(advisorText).toMatch(/\(\d+(?:%|\/\d+)\)/)
  await assertCleanVietnamesePanel(advisorCard)

  const bottleneckBtns = page.locator('[data-testid^="btn-bottleneck-"]')
  const bottleneckCount = await bottleneckBtns.count()
  expect(bottleneckCount).toBeGreaterThanOrEqual(1)
  expect(bottleneckCount).toBeLessThanOrEqual(2)
  await bottleneckBtns.first().click()
  await expect(page.getByTestId('btn-close-m2-drawer')).toBeVisible()
  await page.getByTestId('btn-close-m2-drawer').click()

  // 2. 11-zone Relay Modal + Thanh Phong Dan Lo (strictly ZERO auto-walk) from Quan Dao So Cap.
  await repositionSaveAnchorAndReload(page, 'town_gia_hung', 4205, 1211)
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

  await walkToPoint(page, 2260, 1206, 48)

  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.locator('.zone-block')).toHaveCount(11)
  for (const title of EXPECTED_11_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await expect(relayModal.locator('[data-testid^="btn-guide-zone-"]')).toHaveCount(10)
  await assertCleanVietnamesePanel(relayModal)

  await page.getByTestId('btn-guide-zone-town_hac_thuy').click()
  await expect(relayModal).toHaveCount(0)

  const windPill = page.getByTestId('hud-guiding-wind-pill')
  await expect(windPill).toBeVisible()
  await assertCleanVietnamesePanel(windPill)

  const windOverlap = await page.evaluate(() => {
    const wp = document.querySelector('[data-testid="hud-guiding-wind-pill"]')?.getBoundingClientRect()
    const tb = document.querySelector('[data-testid="hud-m2-toolbar"]')?.getBoundingClientRect()
    const vt = document.querySelector('[data-testid="hud-combat-vitals"]')?.getBoundingClientRect()
    if (!wp || !tb || !vt) return null
    const intersects = (a: DOMRect, b: DOMRect): boolean =>
      !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
    return {
      overlapsToolbar: intersects(wp, tb),
      overlapsVitals: intersects(wp, vt),
    }
  })
  expect(windOverlap).not.toBeNull()
  expect(windOverlap!.overlapsToolbar).toBe(false)
  expect(windOverlap!.overlapsVitals).toBe(false)

  const posBeforeWindWait = (await readWorldDiagnostics(page)).playerPos
  const tickBeforeWind = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBeforeWind + 12)
  const posAfterWindWait = (await readWorldDiagnostics(page)).playerPos
  expect(posBeforeWindWait).not.toBeNull()
  expect(posAfterWindWait).not.toBeNull()
  expect(Math.hypot(posAfterWindWait!.x - posBeforeWindWait!.x, posAfterWindWait!.y - posBeforeWindWait!.y)).toBeLessThan(2)

  await page.getByTestId('btn-clear-guiding-wind').click()
  await expect(windPill).toHaveCount(0)

  await page.getByTestId('btn-open-relays').click()
  await page.getByTestId('btn-guide-zone-town_hac_thuy').click()
  await expect(relayModal).toHaveCount(0)
  await expect(windPill).toBeVisible()
  await page.getByTestId('btn-clear-guiding-wind').click()

  // 3. Traverse multi-tier core zones (Vo Dang -> Lac Duong -> Quan Dao Hiem Dia Tay Nam) and assert VRAM hygiene.
  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2608, 940)
  const portalToVoDang = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_vo_dang',
  )
  expect(portalToVoDang).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToVoDang!.x, portalToVoDang!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Võ Đang Phái', { timeout: 25_000 })
  const voDangDiag = await waitForLivingZoneLoaded(page, 'sect_vo_dang', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(voDangDiag, 'sect_vo_dang', ['road_so_cap_giang_nam', 'town_gia_hung'])

  await repositionSaveAnchorAndReload(page, 'town_lac_duong', 4367, 1162)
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
  assertVramEvictedPreviousZones(hiemDiaDiag, 'road_hiem_dia_tay_nam', ['town_lac_duong', 'sect_vo_dang'])

  // 4. Live Chien Bao Hoi Uc (CombatDefeatReportCard) vs Tam Ma Tong Su + hud-bottleneck-advisor + Dismiss + F5 parity.
  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 3199, 877)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')

  const defeatCard = page.getByTestId('combat-defeat-telemetry-card')
  await expect(defeatCard).toBeVisible({ timeout: 25_000 })
  for (const cat of ['telegraph_avoidance', 'qi_management', 'defensive_gear', 'crowd_control'] as const) {
    await expect(page.getByTestId(`defeat-score-${cat}`)).toBeVisible()
  }
  await expect(defeatCard.locator('[data-testid^="btn-defeat-open-"]').first()).toBeVisible()
  await expect(defeatCard).toContainText('Tâm Ma Tông Sư')
  await assertCleanVietnamesePanel(defeatCard)
  await expect(advisorCard).toBeVisible()

  await page.getByTestId('btn-dismiss-defeat-report').click()
  await expect(defeatCard).toHaveCount(0)
  await ensurePlayerAlive(page)

  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')

  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')
  await expect(defeatCard).toHaveCount(0)

  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
