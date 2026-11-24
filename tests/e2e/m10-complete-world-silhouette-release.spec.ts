// Playwright MS Edge E2E vertical slice for Milestone M10 (Final Release Verification):
// 11/11 interconnected core WS 3D multi-tier zones in RelayTravelModal, multi-hop Thanh Phong Dan Lo (zero auto-walk),
// multi-tier core sect traversal + canvas variance + WebGL VRAM hygiene,
// 3D Whole-House Bayer Dither Occlusion Silhouette (X-Ray) behind gate_south in thanh_phong_thon,
// Tier 3 Dai Tong Su gathering (0 Stamina Unlimited + Contested) & live combat (0 gear rolls),
// muted 0-.wav guard, Save v1 / F5 parity, and 0 console/page/asset errors.

import zlib from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|ux|advisor|multiplayer|merchant|sects|heartMethods|skills|passives|professions|materials)\.[a-zA-Z0-9_]+/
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

interface SavedM10EnvelopeShape {
  version: number
  savedAtMs: number
  slices: {
    player: {
      realmId: string
      combatExp: number
      staminaCurrent: number
      baseStats: {
        strength: number
        dexterity: number
        intelligence: number
        attunement: number
        vitality: number
      }
    }
    world: {
      currentZoneId: string
      position: { x: number; y: number }
    }
    equipment?: {
      silver: number
      bag: unknown[]
      materials: Record<string, number>
    }
    professionEconomy?: {
      contestedNodeReadyAtMs: Record<string, number>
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

interface OcclusionDiagnostics {
  playerPos: { x: number; y: number } | null
  hasSilhouetteOverlay: boolean
  isOccluded: boolean
  minOccludingAlpha: number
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

function measurePngLumaStats(buf: Buffer): { meanLuma: number; stdDev: number; nearBlackRatio: number } {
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
  expect(colorType === 6 || colorType === 2).toBe(true)
  const bpp = colorType === 6 ? 4 : 3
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

  let sum = 0
  let sumSq = 0
  let nearBlack = 0
  let samples = 0
  for (let y = 16; y < height - 16; y += 8) {
    for (let x = 16; x < width - 16; x += 8) {
      const idx = (y * width + x) * bpp
      const r = pixels.readUInt8(idx)
      const g = pixels.readUInt8(idx + 1)
      const b = pixels.readUInt8(idx + 2)
      const luma = 0.299 * r + 0.587 * g + 0.114 * b
      sum += luma
      sumSq += luma * luma
      if (r < 12 && g < 12 && b < 12) nearBlack += 1
      samples += 1
    }
  }
  const meanLuma = sum / Math.max(1, samples)
  const variance = Math.max(0, sumSq / Math.max(1, samples) - meanLuma * meanLuma)
  return { meanLuma, stdDev: Math.sqrt(variance), nearBlackRatio: nearBlack / Math.max(1, samples) }
}

async function assertCanvasRenderedWithVariance(page: Page): Promise<void> {
  const pngBuf = await page.locator('[data-testid="phaser-host"] canvas').screenshot()
  const stats = measurePngLumaStats(pngBuf)
  expect(stats.meanLuma).toBeGreaterThan(18)
  expect(stats.stdDev).toBeGreaterThan(8)
  expect(stats.nearBlackRatio).toBeLessThan(0.55)
}

async function readSimTickCount(page: Page): Promise<number> {
  const raw = await page.getByTestId('hud-sim-clock').getAttribute('data-tick-count')
  return raw ? Number(raw) : 0
}

async function readSavedM10Envelope(page: Page): Promise<SavedM10EnvelopeShape> {
  return page.evaluate((key) => {
    const raw = window.localStorage.getItem(key)
    if (!raw) throw new Error('Missing Save v1 in localStorage')
    return JSON.parse(raw) as SavedM10EnvelopeShape
  }, SAVE_STORAGE_KEY)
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

async function readOcclusionDiagnostics(page: Page): Promise<OcclusionDiagnostics> {
  return page.evaluate(() => {
    const win = window as unknown as {
      __hkhPhaserGame?: {
        scene: {
          getScene: (key: string) => {
            lastSnapshot?: { player?: { x: number; y: number } }
            zoneBuilder?: {
              isPlayerOccluded?: () => boolean
              getMinOccludingAlpha?: () => number
            }
            playerRenderer?: {
              container?: { x: number; y: number }
              silhouetteSprite?: { visible?: boolean } | null
            }
          } | null
        }
      }
    }
    const scene = win.__hkhPhaserGame?.scene.getScene('WorldScene')
    const c = scene?.playerRenderer?.container
    return {
      playerPos: c
        ? { x: c.x, y: c.y }
        : scene?.lastSnapshot?.player
          ? { x: scene.lastSnapshot.player.x, y: scene.lastSnapshot.player.y }
          : null,
      hasSilhouetteOverlay: Boolean(scene?.playerRenderer?.silhouetteSprite?.visible),
      isOccluded: scene?.zoneBuilder?.isPlayerOccluded?.() ?? false,
      minOccludingAlpha: scene?.zoneBuilder?.getMinOccludingAlpha?.() ?? 1,
    }
  })
}

async function ensurePlayerAlive(page: Page): Promise<void> {
  const dismissBtn = page.getByTestId('btn-dismiss-defeat-report')
  if (await dismissBtn.isVisible()) {
    await dismissBtn.click()
    await expect(dismissBtn).toBeHidden()
  }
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
  options?: {
    readonly realmId?: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster'
    readonly baseStatValue?: number
  },
): Promise<void> {
  await ensurePlayerAlive(page)
  await page.getByTestId('btn-save-now').click()
  await page.evaluate(
    ({ key, nextZoneId, nx, ny, nextRealm, statVal }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before anchor update')
      const parsed = JSON.parse(raw) as SavedM10EnvelopeShape
      parsed.slices.world.currentZoneId = nextZoneId
      parsed.slices.world.position = { x: nx, y: ny }
      if (nextRealm) {
        parsed.slices.player.realmId = nextRealm
      }
      if (statVal !== null) {
        parsed.slices.player.baseStats = {
          strength: statVal,
          dexterity: statVal,
          intelligence: statVal,
          attunement: statVal,
          vitality: statVal,
        }
      }
      window.localStorage.setItem(key, JSON.stringify(parsed))
    },
    {
      key: SAVE_STORAGE_KEY,
      nextZoneId: zoneId,
      nx: x,
      ny: y,
      nextRealm: options?.realmId ?? null,
      statVal: options?.baseStatValue ?? null,
    },
  )
  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
}

test('M10 complete world release: 11/11 Relay & Guiding Wind, multi-tier core sects & VRAM eviction, 3D Bayer Silhouette X-Ray, Tier 3 gathering & combat, Save v1 parity', async ({
  page,
}) => {
  test.setTimeout(300_000)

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
    if (url.toLowerCase().includes('.wav') && (audioMutedGuardActive || url.includes('/assets/audio/'))) {
      wavRequestsWhileMuted.push(url)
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

  // 1. Fresh boot muted + 11/11 RelayTravelModal + Thanh Phong Dan Lo multi-hop BFS (strictly ZERO auto-walk).
  await page.goto('/')
  await ensureMutedAtBootOrReload(page)
  audioMutedGuardActive = true
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')
  expect(wavRequestsWhileMuted).toEqual([])

  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.locator('.zone-block')).toHaveCount(11)
  for (const title of EXPECTED_11_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await expect(relayModal.locator('[data-testid^="btn-guide-zone-"]')).toHaveCount(10)
  await assertCleanVietnamesePanel(relayModal)

  // Multi-hop BFS route to Ngu Doc Giao (no auto-walk!).
  await page.getByTestId('btn-guide-zone-sect_ngu_doc').click()
  await expect(relayModal).toHaveCount(0)
  const windPill = page.getByTestId('hud-guiding-wind-pill')
  await expect(windPill).toBeVisible()
  await expect(windPill).toContainText('Ngũ Độc Giáo')
  await expect(windPill).toContainText('chặng')
  await assertCleanVietnamesePanel(windPill)

  const posBeforeWind1 = (await readWorldDiagnostics(page)).playerPos
  const tickBeforeWind1 = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBeforeWind1 + 12)
  const posAfterWind1 = (await readWorldDiagnostics(page)).playerPos
  expect(posBeforeWind1).not.toBeNull()
  expect(posAfterWind1).not.toBeNull()
  expect(Math.hypot(posAfterWind1!.x - posBeforeWind1!.x, posAfterWind1!.y - posBeforeWind1!.y)).toBeLessThan(1)
  await page.getByTestId('btn-clear-guiding-wind').click()
  await expect(windPill).toHaveCount(0)

  // Multi-hop BFS route to Hac Thuy Bien Tran (no auto-walk!).
  await page.getByTestId('btn-open-relays').click()
  await page.getByTestId('btn-guide-zone-town_hac_thuy').click()
  await expect(relayModal).toHaveCount(0)
  await expect(windPill).toBeVisible()
  await expect(windPill).toContainText('Hắc Thủy Biên Trấn')
  await expect(windPill).toContainText('chặng')
  const posBeforeWind2 = (await readWorldDiagnostics(page)).playerPos
  const tickBeforeWind2 = await readSimTickCount(page)
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBeforeWind2 + 12)
  const posAfterWind2 = (await readWorldDiagnostics(page)).playerPos
  expect(Math.hypot(posAfterWind2!.x - posBeforeWind2!.x, posAfterWind2!.y - posBeforeWind2!.y)).toBeLessThan(1)
  await page.getByTestId('btn-clear-guiding-wind').click()

  // 2. Traverse multi-tier core sect zones with canvas variance + VRAM eviction checks.
  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2909, 1073, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  const portalToThieuLam = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_tung_son_thieu_lam',
  )
  expect(portalToThieuLam).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToThieuLam!.x, portalToThieuLam!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Chùa Thiếu Lâm Tự', { timeout: 25_000 })
  const thieuLamDiag = await waitForLivingZoneLoaded(page, 'sect_tung_son_thieu_lam', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 5,
  })
  assertVramEvictedPreviousZones(thieuLamDiag, 'sect_tung_son_thieu_lam', ['road_so_cap_giang_nam', 'thanh_phong_thon'])
  await assertCanvasRenderedWithVariance(page)

  await repositionSaveAnchorAndReload(page, 'road_so_cap_giang_nam', 2767, 1588, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  const portalToCaiBang = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_cai_bang',
  )
  expect(portalToCaiBang).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToCaiBang!.x, portalToCaiBang!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Cái Bang Tổng Đà', { timeout: 25_000 })
  const caiBangDiag = await waitForLivingZoneLoaded(page, 'sect_cai_bang', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 5,
  })
  assertVramEvictedPreviousZones(caiBangDiag, 'sect_cai_bang', ['road_so_cap_giang_nam', 'sect_tung_son_thieu_lam'])
  await assertCanvasRenderedWithVariance(page)

  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 2451, 1866, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  const portalToDaoHoa = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_dao_hoa_dao',
  )
  expect(portalToDaoHoa).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToDaoHoa!.x, portalToDaoHoa!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Đào Hoa Đảo', { timeout: 25_000 })
  const daoHoaDiag = await waitForLivingZoneLoaded(page, 'sect_dao_hoa_dao', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(daoHoaDiag, 'sect_dao_hoa_dao', ['road_hiem_dia_tay_nam', 'sect_cai_bang'])
  await assertCanvasRenderedWithVariance(page)

  await repositionSaveAnchorAndReload(page, 'town_hac_thuy', 4209, 1429, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  const portalToNguDoc = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_ngu_doc',
  )
  expect(portalToNguDoc).toBeDefined()
  await clickWorldPointOnCanvas(page, portalToNguDoc!.x, portalToNguDoc!.y)

  await expect(page.getByTestId('hud-zone')).toHaveText('Ngũ Độc Giáo', { timeout: 25_000 })
  const nguDocDiag = await waitForLivingZoneLoaded(page, 'sect_ngu_doc', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(nguDocDiag, 'sect_ngu_doc', ['town_hac_thuy', 'sect_dao_hoa_dao'])
  await assertCanvasRenderedWithVariance(page)

  // 3. 3D Whole-House Bayer Dither Occluder Fade & Silhouette X-Ray behind solid Wutong pavilion in thanh_phong_thon.
  await repositionSaveAnchorAndReload(page, 'zone_starter_courtyard', 1466, 931, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  await expect(page.getByTestId('hud-zone')).toHaveText('Thanh Phong Thôn')
  await waitForLivingZoneLoaded(page, 'zone_starter_courtyard', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 6,
  })
  const beforeOcclusion = await readOcclusionDiagnostics(page)
  expect(beforeOcclusion.hasSilhouetteOverlay).toBe(false)
  expect(beforeOcclusion.isOccluded).toBe(false)
  expect(beforeOcclusion.minOccludingAlpha).toBeGreaterThanOrEqual(0.95)

  // Walking east behind solid building SM_xsc_caopeng003 (1466 -> 1577, 931) triggers 3D Bayer dither fade + silhouette overlay.
  await page.keyboard.down('KeyD')
  try {
    await expect
      .poll(async () => (await readOcclusionDiagnostics(page)).playerPos?.x ?? 0, { timeout: 8_000 })
      .toBeGreaterThanOrEqual(1570)
  } finally {
    await page.keyboard.up('KeyD')
  }
  await expect
    .poll(async () => {
      const s = await readOcclusionDiagnostics(page)
      return s.hasSilhouetteOverlay && s.isOccluded && s.minOccludingAlpha <= 0.65
    }, { timeout: 8_000 })
    .toBe(true)

  await page.keyboard.down('KeyA')
  try {
    await expect
      .poll(async () => (await readOcclusionDiagnostics(page)).playerPos?.x ?? 9999, { timeout: 8_000 })
      .toBeLessThanOrEqual(1480)
  } finally {
    await page.keyboard.up('KeyA')
  }
  await expect
    .poll(async () => {
      const s = await readOcclusionDiagnostics(page)
      return !s.hasSilhouetteOverlay && !s.isOccluded && s.minOccludingAlpha >= 0.95
    }, { timeout: 8_000 })
    .toBe(true)

  // 4. Tier 3 Dai Tong Su gathering (0 Stamina Unlimited + Contested nodes) & live combat (0 gear drops) + F5 parity.
  await page.getByTestId('btn-drawer-heart_methods').click()
  const hmPanel = page.getByTestId('heart-method-panel')
  await expect(hmPanel).toBeVisible()
  await page.getByTestId('hm-tab-profession').click()
  await page.getByTestId('btn-learn-profession-profession_moc_lam_nong').click()
  await page.getByTestId('btn-equip-profession-profession_moc_lam_nong').click()
  await assertCleanVietnamesePanel(hmPanel)
  await page.getByTestId('btn-close-m2-drawer').click()

  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 2732, 1381, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  await page.getByTestId('btn-save-now').click()
  const saveBeforeSharedGather = await readSavedM10Envelope(page)
  const staminaBeforeGather = saveBeforeSharedGather.slices.player.staminaCurrent
  const goThoBeforeShared = saveBeforeSharedGather.slices.equipment?.materials?.go_tho ?? 0

  await page.getByTestId('btn-drawer-profession_market').click()
  const pmPanel = page.getByTestId('profession-market-panel')
  await expect(pmPanel).toBeVisible()
  await page.getByTestId('m4-tab-nodes').click()
  await expect(pmPanel).toContainText('0 Thể Lực')
  await assertCleanVietnamesePanel(pmPanel)
  await page.getByTestId('btn-harvest-node-node_road_hiem_dia_wood_unlimited').click()
  await page.getByTestId('btn-close-m2-drawer').click()
  await page.getByTestId('btn-save-now').click()
  const saveAfterSharedGather = await readSavedM10Envelope(page)
  expect(saveAfterSharedGather.slices.equipment?.materials?.go_tho ?? 0).toBe(goThoBeforeShared + 4)
  expect(saveAfterSharedGather.slices.player.staminaCurrent).toBeGreaterThanOrEqual(staminaBeforeGather)

  await repositionSaveAnchorAndReload(page, 'sect_ngu_doc', 2187, 1471, {
    realmId: 'great_grandmaster',
    baseStatValue: 2500,
  })
  const staminaBeforeContested = (await readSavedM10Envelope(page)).slices.player.staminaCurrent
  await page.getByTestId('btn-drawer-profession_market').click()
  await page.getByTestId('m4-tab-nodes').click()
  const coDuocBeforeContested = (await readSavedM10Envelope(page)).slices.equipment?.materials?.co_duoc_lieu ?? 0
  await page.getByTestId('btn-harvest-node-node_ngu_doc_venom_herb_contested').click()
  await expect
    .poll(async () => (await readSavedM10Envelope(page)).slices.equipment?.materials?.co_duoc_lieu ?? 0, { timeout: 5_000 })
    .toBe(coDuocBeforeContested + 4)
  const afterContestedHarvest = await readSavedM10Envelope(page)
  expect(afterContestedHarvest.slices.equipment?.materials?.hat_giong_duoc ?? 0).toBeGreaterThanOrEqual(3)
  expect(afterContestedHarvest.slices.player.staminaCurrent).toBeGreaterThanOrEqual(staminaBeforeContested)
  expect(
    afterContestedHarvest.slices.professionEconomy?.contestedNodeReadyAtMs?.node_ngu_doc_venom_herb_contested ?? 0,
  ).toBeGreaterThan(0)
  // Second immediate click on contested node must enforce cooldown without duplicating yield.
  await page.getByTestId('btn-harvest-node-node_ngu_doc_venom_herb_contested').click()
  await page.getByTestId('btn-close-m2-drawer').click()
  await page.getByTestId('btn-save-now').click()
  expect((await readSavedM10Envelope(page)).slices.equipment?.materials?.co_duoc_lieu ?? 0).toBe(coDuocBeforeContested + 4)

  // Live Tier 3 combat at spawn_road_hiem_dia_bandit_1 (2172, 1251) -> bounded combatExp gain, strictly 0 gear drops.
  await repositionSaveAnchorAndReload(page, 'road_hiem_dia_tay_nam', 2172, 1251, {
    realmId: 'great_grandmaster',
    baseStatValue: 3500,
  })
  await expect(page.getByTestId('hud-realm')).toHaveText('Đại Tông Sư')
  await page.getByTestId('btn-save-now').click()
  const beforeCombatSave = await readSavedM10Envelope(page)
  const combatExpBefore = beforeCombatSave.slices.player.combatExp
  const bagCountBefore = beforeCombatSave.slices.equipment?.bag.length ?? 0

  await page.getByTestId('btn-toggle-auto').click()
  await expect
    .poll(
      async () => {
        const text = await page.getByTestId('hud-combat-vitals').innerText()
        const match = /Thực Chiến:\s*(\d+)/.exec(text)
        return match ? Number(match[1]) : 0
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(combatExpBefore)
  await page.getByTestId('btn-toggle-auto').click()

  await page.getByTestId('btn-save-now').click()
  await expect(page.getByTestId('btn-save-now')).toHaveText('Đã Lưu')
  const beforeReloadSave = await readSavedM10Envelope(page)
  expect(beforeReloadSave.slices.player.combatExp).toBeGreaterThan(combatExpBefore)
  expect(beforeReloadSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBefore)
  expect(Object.keys(beforeReloadSave.slices.equipment ?? {}).some((k) => k.endsWith('Rolls'))).toBe(false)

  await page.reload()
  await ensureMutedAtBootOrReload(page)
  await expect(page.locator('.wuxia-status')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Quan Đạo Hiểm Địa Tây Nam')
  const afterReloadSave = await readSavedM10Envelope(page)
  expect(afterReloadSave.slices.player.combatExp).toBe(beforeReloadSave.slices.player.combatExp)
  expect(afterReloadSave.slices.equipment?.materials?.co_duoc_lieu).toBe(
    beforeReloadSave.slices.equipment?.materials?.co_duoc_lieu,
  )
  expect(afterReloadSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBefore)

  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  expect(wavRequestsWhileMuted).toEqual([])
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
