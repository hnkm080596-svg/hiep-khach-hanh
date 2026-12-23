// Playwright MS Edge E2E vertical slice for Milestone M10 (Final Release Verification):
// 14/14 interconnected WS 3D multi-tier zones in RelayTravelModal (when Wave 2 sect flags unlocked), [F] Kim Tuyen Dan Lo (zero auto-walk),
// multi-tier core sect traversal + canvas variance + WebGL VRAM hygiene,
// 3D Whole-House Bayer Dither Occlusion Silhouette (X-Ray) behind Tap Hoa cottage in zone_starter_courtyard,
// Tier 3 Dai Tong Su gathering (0 Stamina Unlimited + Contested) & live combat (0 gear rolls),
// muted 0-.wav guard, Save v3 / Law 4 F5 Home parity, and 0 console/page/asset errors.

import zlib from 'node:zlib'
import { enterWorldFromAuth } from './helpers/enterWorldFromAuth'
import { reloadWithPendingGuestSave } from './helpers/guestSaveReload'
import { readHeaderCurrency, saveProgressViaSettings, waitForWorldReady } from './helpers/hudDockHelper'
import {
  installMutedAudioInitScript,
  toggleAutoCombatWithKeyG,
  travelFromVanTeDaoToThachKhe,
  travelRelayFromMainland,
  walkWaypointsWithWasd,
  walkWithWasdToPoint,
} from './helpers/qcbhWorldActions'
import { expect, test, type Locator, type Page } from '@playwright/test'

const SAVE_STORAGE_KEY = 'hiep_khach_hanh.save.v1.guest'
const LEAKED_I18N_RE =
  /\b(?:world|portals|relay|npc|enemies|ux|advisor|multiplayer|merchant|sects|heartMethods|skills|passives|professions|materials)\.[a-zA-Z0-9_]+/
const BROKEN_VALUE_RE = /\b(?:undefined|NaN)\b/
const LEGACY_ROOM_KEY = ['equipment', 'hall'].join('_')

const ALL_14_WORLD_ZONE_IDS: readonly string[] = [
  'tieu_vien_gia_vien',
  'zone_starter_courtyard',
  'town_gia_hung',
  'foot_thieu_lam',
  'sect_tung_son_thieu_lam',
  'road_so_cap_giang_nam',
  'town_lac_duong',
  'foot_vo_dang',
  'sect_vo_dang',
  'sect_cai_bang',
  'sect_dao_hoa_dao',
  'sect_ngu_doc',
  'town_hac_thuy',
  'road_hiem_dia_tay_nam',
]

const EXPECTED_14_ZONE_TITLES: readonly string[] = [
  'Vân Tê Đảo',
  'Thạch Khê Thôn',
  'Thủy Vân Trấn',
  'Tung Dương Sơn Lộ',
  'Thiếu Lâm Tự',
  'Trường Đình Quan Đạo',
  'Trung Châu Thành',
  'Huyền Nhạc Sơn Lộ',
  'Võ Đang Sơn',
  'Cái Bang · Động Đình Đà',
  'Đào Hoa Đảo',
  'Ngũ Độc Giáo',
  'Ô Nham Biên Trấn',
  'Thất Bàn Sơn Đạo',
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
      unlockedZoneIds?: string[]
      unlockedRelayStationIds?: string[]
      storyFlags?: Record<string, boolean>
    }
    equipment?: {
      silver: number
      bag: unknown[]
      materials: Record<string, number>
    }
    professionEconomy?: {
      contestedNodeReadyAtMs: Record<string, number>
    }
    unitStatsV3?: {
      realmId: string
      silverBalance?: number
      layer?: number
      layer0BaseStats?: Record<string, number>
      layer0WeaponMasteries?: Record<string, number>
    }
    xinfaV3?: {
      scrollGraphsById?: Record<string, { nodeLevels?: Record<string, number> }>
      basicSkillCastCountsById?: Record<string, number>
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
              is3dXrayActive?: () => boolean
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
      hasSilhouetteOverlay: Boolean(
        scene?.playerRenderer?.silhouetteSprite?.visible ||
          scene?.playerRenderer?.is3dXrayActive?.(),
      ),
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

async function seedM10GrandTourAndReload(page: Page): Promise<void> {
  await ensurePlayerAlive(page)
  await saveProgressViaSettings(page)
  const updatedSave = await page.evaluate(
    ({ key, zoneIds }) => {
      const raw = window.localStorage.getItem(key)
      if (!raw) throw new Error('Missing Save v1 before M10 seed')
      const parsed = JSON.parse(raw) as SavedM10EnvelopeShape
      parsed.slices.player.realmId = 'great_grandmaster'
      parsed.slices.player.baseStats = {
        strength: 80,
        dexterity: 80,
        intelligence: 80,
        attunement: 80,
        vitality: 80,
      }
      parsed.slices.world.unlockedZoneIds = Array.from(
        new Set([...(parsed.slices.world.unlockedZoneIds ?? []), ...zoneIds]),
      )
      parsed.slices.world.unlockedRelayStationIds = Array.from(
        new Set([
          ...(parsed.slices.world.unlockedRelayStationIds ?? []),
          'relay_tieu_vien_harbor',
          'relay_thanh_phong_nam_mon',
          'relay_town_gia_hung',
          'relay_road_so_cap',
          'relay_road_hiem_dia_tay_nam',
          'relay_town_hac_thuy',
        ]),
      )
      parsed.slices.world.storyFlags = {
        ...(parsed.slices.world.storyFlags ?? {}),
        wave2_sect_cai_bang_open: true,
        wave2_sect_dao_hoa_open: true,
        wave2_sect_ngu_doc_open: true,
      }
      if (parsed.slices.equipment) {
        parsed.slices.equipment.silver = Math.max(parsed.slices.equipment.silver, 800)
      }
      if (parsed.slices.unitStatsV3) {
        parsed.slices.unitStatsV3.realmId = 'great_grandmaster'
        parsed.slices.unitStatsV3.silverBalance = Math.max(parsed.slices.unitStatsV3.silverBalance ?? 0, 800)
        parsed.slices.unitStatsV3.layer = 12
        parsed.slices.unitStatsV3.layer0BaseStats = {
          ...(parsed.slices.unitStatsV3.layer0BaseStats ?? {}),
          tiLi: 80,
          shenFa: 80,
          genGu: 80,
          neiLi: 80,
          zhiJue: 80,
          jingJue: 80,
        }
        parsed.slices.unitStatsV3.layer0WeaponMasteries = {
          ...(parsed.slices.unitStatsV3.layer0WeaponMasteries ?? {}),
          quyen: 200,
          dao: 200,
          kiem: 200,
        }
      }
      const cbncGraph = parsed.slices.xinfaV3?.scrollGraphsById?.co_ban_noi_cong
      if (cbncGraph) {
        cbncGraph.nodeLevels = {
          ...(cbncGraph.nodeLevels ?? {}),
          cbnc_root: 5,
          cbnc_luyen_hinh: 5,
          cbnc_dieu_khi: 5,
          cbnc_khinh_than: 5,
          cbnc_duong_huyet: 5,
          cbnc_tinh_than: 5,
          cbnc_linh_giac: 5,
          cbnc_psv_co_ban: 1,
          cbnc_psv_boi_nguyen: 1,
        }
      }
      if (parsed.slices.xinfaV3) {
        parsed.slices.xinfaV3.basicSkillCastCountsById = {
          skill_basic_kiem_phap: 2700,
        }
      }
      return JSON.stringify(parsed)
    },
    { key: SAVE_STORAGE_KEY, zoneIds: ALL_14_WORLD_ZONE_IDS },
  )
  await reloadWithPendingGuestSave(page, updatedSave)
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
}

test('M10 complete world release: 14/14 Relay & [F] Kim Tuyen Dan Lo, multi-tier core sects & VRAM eviction, 3D Bayer Silhouette X-Ray, Tier 3 gathering & combat, Law 4 F5 parity', async ({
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
    if (/\.(wav|mp3|ogg)(\?|$)/i.test(url) && (audioMutedGuardActive || url.includes('/assets/audio/'))) {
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

  // 1. Fresh boot muted in Van Te Dao + seed Dai Tong Su / Wave 2 tour save -> sail to Thach Khe Thon.
  await installMutedAudioInitScript(page)
  await page.goto('/')
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)
  audioMutedGuardActive = true
  await expect(page.getByTestId('hud-zone')).toHaveText('Vân Tê Đảo')
  expect(wavRequestsWhileMuted).toEqual([])

  await seedM10GrandTourAndReload(page)
  await travelFromVanTeDaoToThachKhe(page)
  await toggleAutoCombatWithKeyG(page, false)

  // Verify 14/14 Goi A zone titles in RelayTravelModal and strict zero auto-walk on [F] Kim Tuyen Dan Lo.
  await page.getByTestId('btn-open-relays').click()
  const relayModal = page.getByTestId('relay-travel-modal')
  await expect(relayModal).toBeVisible()
  await expect(relayModal.getByTestId('relay-harbor-mode-tabs')).toHaveCount(0)
  await expect(relayModal.getByTestId('boat-world-map-svg')).toBeVisible()
  await expect(relayModal.locator('.zone-card')).toHaveCount(14)
  for (const title of EXPECTED_14_ZONE_TITLES) {
    await expect(relayModal).toContainText(title)
  }
  await expect(relayModal.locator('[data-testid^="btn-guide-zone-"]')).toHaveCount(0)
  await assertCleanVietnamesePanel(relayModal)
  await page.getByTestId('btn-close-relay-modal').click()
  await expect(relayModal).toHaveCount(0)
  await expect(page.getByTestId('hud-guiding-wind-pill')).toHaveCount(0)

  const posBeforeWind = (await readWorldDiagnostics(page)).playerPos
  const tickBeforeWind = await readSimTickCount(page)
  await page.keyboard.press('KeyF')
  await expect.poll(async () => readSimTickCount(page), { timeout: 10_000 }).toBeGreaterThan(tickBeforeWind + 12)
  const posAfterWind = (await readWorldDiagnostics(page)).playerPos
  expect(posBeforeWind).not.toBeNull()
  expect(posAfterWind).not.toBeNull()
  expect(Math.hypot(posAfterWind!.x - posBeforeWind!.x, posAfterWind!.y - posBeforeWind!.y)).toBeLessThan(1)

  // 2. 3D Whole-House Bayer Dither Occluder Fade & Silhouette X-Ray behind solid Tap Hoa cottage in zone_starter_courtyard.
  await waitForLivingZoneLoaded(page, 'zone_starter_courtyard', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 6,
  })
  await walkWaypointsWithWasd(page, [
    { x: 2160, y: 870, stopRadius: 30, timeoutMs: 16_000 },
    { x: 2025, y: 810, stopRadius: 24, timeoutMs: 12_000 },
    { x: 1935, y: 810, stopRadius: 24, timeoutMs: 10_000 },
    { x: 1800, y: 720, stopRadius: 24, timeoutMs: 12_000 },
    { x: 1525, y: 690, stopRadius: 18, timeoutMs: 14_000 },
  ])
  const beforeOcclusion = await readOcclusionDiagnostics(page)
  expect(beforeOcclusion.hasSilhouetteOverlay).toBe(false)
  expect(beforeOcclusion.isOccluded).toBe(false)
  expect(beforeOcclusion.minOccludingAlpha).toBeGreaterThanOrEqual(0.95)

  // Walking east behind solid tp_village_cottage_a (1525 -> 1633, 716) triggers 3D Bayer dither fade + silhouette overlay.
  await walkWithWasdToPoint(page, 1633, 716, { stopRadius: 18, timeoutMs: 8_000 })
  await expect
    .poll(async () => {
      const s = await readOcclusionDiagnostics(page)
      return s.hasSilhouetteOverlay && s.isOccluded && s.minOccludingAlpha <= 0.65
    }, { timeout: 8_000 })
    .toBe(true)

  await walkWithWasdToPoint(page, 1525, 690, { stopRadius: 18, timeoutMs: 8_000 })
  await expect
    .poll(async () => {
      const s = await readOcclusionDiagnostics(page)
      return !s.hasSilhouetteOverlay && !s.isOccluded && s.minOccludingAlpha >= 0.95
    }, { timeout: 8_000 })
    .toBe(true)

  // 3. Traverse multi-tier core sect zones via real relay + portal walks with canvas variance + VRAM eviction checks.
  await travelRelayFromMainland(page, 'relay_road_so_cap', 'Trường Đình Quan Đạo', 'road_so_cap_giang_nam')
  const portalToFootThieuLam = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'foot_thieu_lam',
  )
  expect(portalToFootThieuLam).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 3420, y: 495, stopRadius: 36, timeoutMs: 18_000 },
      { x: portalToFootThieuLam!.x, y: portalToFootThieuLam!.y, stopRadius: 34, timeoutMs: 16_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Tung Dương Sơn Lộ', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'foot_thieu_lam', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 0,
  })
  const portalToThieuLam = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_tung_son_thieu_lam',
  )
  expect(portalToThieuLam).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1564, y: 700, stopRadius: 48, timeoutMs: 16_000 },
      { x: portalToThieuLam!.x, y: portalToThieuLam!.y, stopRadius: 34, timeoutMs: 22_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Thiếu Lâm Tự', { timeout: 60_000 })
  const thieuLamDiag = await waitForLivingZoneLoaded(page, 'sect_tung_son_thieu_lam', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 5,
  })
  assertVramEvictedPreviousZones(thieuLamDiag, 'sect_tung_son_thieu_lam', ['foot_thieu_lam', 'road_so_cap_giang_nam', 'thanh_phong_thon'])
  await assertCanvasRenderedWithVariance(page)

  await travelRelayFromMainland(page, 'relay_road_so_cap', 'Trường Đình Quan Đạo', 'road_so_cap_giang_nam')
  const portalToCaiBang = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_cai_bang',
  )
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
  const caiBangDiag = await waitForLivingZoneLoaded(page, 'sect_cai_bang', {
    expectWater: false,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 5,
  })
  assertVramEvictedPreviousZones(caiBangDiag, 'sect_cai_bang', ['road_so_cap_giang_nam', 'sect_tung_son_thieu_lam'])
  await assertCanvasRenderedWithVariance(page)

  await travelRelayFromMainland(page, 'relay_road_hiem_dia_tay_nam', 'Thất Bàn Sơn Đạo', 'road_hiem_dia_tay_nam')
  const portalToDaoHoa = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_dao_hoa_dao',
  )
  expect(portalToDaoHoa).toBeDefined()
  await walkWaypointsWithWasd(
    page,
    [
      { x: 1845, y: 1680, stopRadius: 42, timeoutMs: 14_000 },
      { x: 2235, y: 1680, stopRadius: 24, timeoutMs: 14_000 },
      { x: 2295, y: 1725, stopRadius: 22, timeoutMs: 12_000 },
      { x: 2550, y: 1875, stopRadius: 36, timeoutMs: 14_000 },
      { x: portalToDaoHoa!.x, y: portalToDaoHoa!.y, stopRadius: 34, timeoutMs: 18_000 },
    ],
    { abortOnZoneChange: true },
  )

  await expect(page.getByTestId('hud-zone')).toHaveText('Đào Hoa Đảo', { timeout: 60_000 })
  const daoHoaDiag = await waitForLivingZoneLoaded(page, 'sect_dao_hoa_dao', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(daoHoaDiag, 'sect_dao_hoa_dao', ['road_hiem_dia_tay_nam', 'sect_cai_bang'])
  await assertCanvasRenderedWithVariance(page)

  // Exit Dao Hoa Dao via south portal back to That Ban Son Dao for Tier 3 Unlimited gather + Tier 3 live combat.
  const portalToHiemDiaFromDaoHoa = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'road_hiem_dia_tay_nam',
  )
  expect(portalToHiemDiaFromDaoHoa).toBeDefined()
  await walkWithWasdToPoint(page, portalToHiemDiaFromDaoHoa!.x, portalToHiemDiaFromDaoHoa!.y, {
    stopRadius: 34,
    abortOnZoneChange: true,
  })
  if ((await page.getByTestId('hud-zone').innerText()).trim() !== 'Thất Bàn Sơn Đạo') {
    await page.keyboard.press('KeyE')
  }
  await expect(page.getByTestId('hud-zone')).toHaveText('Thất Bàn Sơn Đạo', { timeout: 60_000 })
  await waitForLivingZoneLoaded(page, 'road_hiem_dia_tay_nam', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 50,
    minNpcs: 3,
    minEnemies: 3,
  })

  // 4. Tier 3 Dai Tong Su world [E] gathering (0 Stamina Unlimited) & live combat (0 gear drops).
  await walkWaypointsWithWasd(page, [
    { x: 2295, y: 1740, stopRadius: 24, timeoutMs: 12_000 },
    { x: 2280, y: 1710, stopRadius: 20, timeoutMs: 10_000 },
    { x: 2280, y: 1545, stopRadius: 24, timeoutMs: 12_000 },
    { x: 2520, y: 1440, stopRadius: 32, timeoutMs: 12_000 },
    { x: 2732, y: 1381, stopRadius: 48, timeoutMs: 14_000 },
  ])
  await saveProgressViaSettings(page)
  const saveBeforeSharedGather = await readSavedM10Envelope(page)
  const staminaBeforeGather = saveBeforeSharedGather.slices.player.staminaCurrent
  const goThoBeforeShared = saveBeforeSharedGather.slices.equipment?.materials?.go_tho ?? 0

  await page.keyboard.press('KeyE')
  await expect
    .poll(async () => {
      await saveProgressViaSettings(page)
      return (await readSavedM10Envelope(page)).slices.equipment?.materials?.go_tho ?? 0
    }, { timeout: 15_000, intervals: [1500] })
    .toBe(goThoBeforeShared + 3)
  const saveAfterSharedGather = await readSavedM10Envelope(page)
  expect(saveAfterSharedGather.slices.equipment?.materials?.o_dau ?? 0).toBeGreaterThanOrEqual(2)
  expect(saveAfterSharedGather.slices.equipment?.materials?.nhan_sam ?? 0).toBeGreaterThanOrEqual(2)
  expect(saveAfterSharedGather.slices.player.staminaCurrent).toBeGreaterThanOrEqual(staminaBeforeGather)

  // Live Tier 3 combat at spawn_road_hiem_dia_bandit_1 (2172, 1251) -> bounded combatExp gain, strictly 0 gear drops.
  await walkWaypointsWithWasd(page, [
    { x: 2385, y: 1440, stopRadius: 32, timeoutMs: 14_000 },
    { x: 2175, y: 1620, stopRadius: 24, timeoutMs: 12_000 },
    { x: 1920, y: 1620, stopRadius: 24, timeoutMs: 12_000 },
    { x: 1830, y: 1500, stopRadius: 24, timeoutMs: 10_000 },
    { x: 1830, y: 1305, stopRadius: 24, timeoutMs: 12_000 },
    { x: 1935, y: 1275, stopRadius: 24, timeoutMs: 10_000 },
    { x: 2172, y: 1251, stopRadius: 48, timeoutMs: 14_000 },
  ])
  await saveProgressViaSettings(page)
  const beforeCombatSave = await readSavedM10Envelope(page)
  expect(beforeCombatSave.slices.player.realmId).toBe('great_grandmaster')
  const combatExpBefore = Math.max(beforeCombatSave.slices.player.combatExp, await readHeaderCurrency(page, 'combat-exp'))
  const bagCountBefore = beforeCombatSave.slices.equipment?.bag.length ?? 0

  await toggleAutoCombatWithKeyG(page, true)
  await expect
    .poll(async () => readHeaderCurrency(page, 'combat-exp'), { timeout: 30_000 })
    .toBeGreaterThan(combatExpBefore)
  await toggleAutoCombatWithKeyG(page, false)

  await saveProgressViaSettings(page)
  const combatSnapshotSave = await readSavedM10Envelope(page)
  expect(combatSnapshotSave.slices.player.combatExp).toBeGreaterThan(combatExpBefore)
  expect(combatSnapshotSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBefore)
  expect(Object.keys(combatSnapshotSave.slices.equipment ?? {}).some((k) => k.endsWith('Rolls'))).toBe(false)

  // Travel O Nham Bien Tran -> Ngu Doc Giao -> verify VRAM eviction + variance + Contested [E] gathering.
  await travelRelayFromMainland(page, 'relay_town_hac_thuy', 'Ô Nham Biên Trấn', 'town_hac_thuy')
  const portalToNguDoc = (await readWorldDiagnostics(page)).portals.find(
    (p) => p.targetZoneId === 'sect_ngu_doc',
  )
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
  const nguDocDiag = await waitForLivingZoneLoaded(page, 'sect_ngu_doc', {
    expectWater: true,
    expectGlow: true,
    minDepthLayers: 60,
    minNpcs: 4,
  })
  assertVramEvictedPreviousZones(nguDocDiag, 'sect_ngu_doc', ['town_hac_thuy', 'sect_dao_hoa_dao'])
  await assertCanvasRenderedWithVariance(page)

  await walkWithWasdToPoint(page, 2187, 1471, { stopRadius: 48, timeoutMs: 18_000 })
  await saveProgressViaSettings(page)
  const beforeContestedSave = await readSavedM10Envelope(page)
  const staminaBeforeContested = beforeContestedSave.slices.player.staminaCurrent
  const herbBeforeContested = beforeContestedSave.slices.equipment?.materials?.doan_truong_thao ?? 0
  await page.keyboard.press('KeyE')
  await expect
    .poll(async () => {
      await saveProgressViaSettings(page)
      return (await readSavedM10Envelope(page)).slices.equipment?.materials?.doan_truong_thao ?? 0
    }, { timeout: 15_000, intervals: [1500] })
    .toBe(herbBeforeContested + 3)
  const afterContestedHarvest = await readSavedM10Envelope(page)
  expect(afterContestedHarvest.slices.equipment?.materials?.man_da_la ?? 0).toBeGreaterThanOrEqual(3)
  expect(afterContestedHarvest.slices.player.staminaCurrent).toBeGreaterThanOrEqual(staminaBeforeContested)
  expect(
    afterContestedHarvest.slices.professionEconomy?.contestedNodeReadyAtMs?.node_ngu_doc_venom_herb_contested ?? 0,
  ).toBeGreaterThan(0)
  // Second immediate [E] on contested node must enforce cooldown without duplicating yield.
  await page.keyboard.press('KeyE')
  await saveProgressViaSettings(page)
  expect((await readSavedM10Envelope(page)).slices.equipment?.materials?.doan_truong_thao ?? 0).toBe(herbBeforeContested + 3)

  await saveProgressViaSettings(page)
  const beforeReloadSave = await readSavedM10Envelope(page)

  // R1-A land-position preservation on F5 reload: restores active valid zone (sect_ngu_doc) with full progression parity.
  await page.reload()
  await enterWorldFromAuth(page)
  await waitForWorldReady(page, 45_000)
  await ensureMutedAtBootOrReload(page)
  await expect(page.getByTestId('offline-report-modal')).toHaveCount(0)
  await expect(page.getByTestId('hud-zone')).toHaveText('Ngũ Độc Giáo')

  await saveProgressViaSettings(page)
  const afterReloadSave = await readSavedM10Envelope(page)
  expect(afterReloadSave.slices.world.currentZoneId).toBe(beforeReloadSave.slices.world.currentZoneId)
  expect(afterReloadSave.slices.player.combatExp).toBe(beforeReloadSave.slices.player.combatExp)
  expect(afterReloadSave.slices.equipment?.materials?.doan_truong_thao).toBe(
    beforeReloadSave.slices.equipment?.materials?.doan_truong_thao,
  )
  expect(afterReloadSave.slices.equipment?.bag.length ?? 0).toBe(bagCountBefore)

  const toggle = page.getByTestId('home-dock-master-toggle')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await assertCleanVietnamesePanel(page.getByTestId('hud-m2-toolbar'))
  await toggle.click()
  expect(wavRequestsWhileMuted).toEqual([])
  expect(errors).toEqual([])
  expect(failedAssetRequests).toEqual([])
})
