#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6B Ky Ngo #1 Van Doc Chan Kinh & #2 Man Thien Hoa Vu:
// 1. live_w6b_01_kn01_elder_road.png - Poisoned Ngu Doc Elder in wounded hurt pose + emerald poison_gourd prop on road_so_cap_giang_nam
// 2. live_w6b_02_kn01_dialogue.png - #1 Van Doc dialogue modal open with Nei Li vs Loot/Leave choices
// 3. live_w6b_03_kn02_artisan_town.png - Tangmen Artisan + tangmen_three_boxes timber mechanism table on town_lac_duong
// 4. live_w6b_04_kn02_three_boxes_ui.png - Interactive 3-Box Song-Ming picker UI embedded in KyNgoDialogueModal.vue
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6b-ky-ngo-1-2')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const SAVE_KEY = 'hiep_khach_hanh.save.v1.guest'
const PENDING_KEY = '__hkh_e2e_pending_guest_save_override__'

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
}

function startStaticDistServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
      const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
      let filePath = path.resolve(DIST_DIR, relPath)
      if (!filePath.startsWith(DIST_DIR)) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST_DIR, 'index.html')
      }
      const ext = path.extname(filePath).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' })
      fs.createReadStream(filePath).pipe(res)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}/` })
    })
  })
}

async function waitForWorldReady(page) {
  await page.waitForFunction(
    () => {
      const status = document.querySelector('.wuxia-status')
      return status?.getAttribute('data-ready') === 'true' && Boolean(window.__HKH_KY_NGO_TEST__)
    },
    null,
    { timeout: 35_000 },
  )
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  const startSim = await page.evaluate(() =>
    Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0'),
  )
  await page
    .waitForFunction(
      (t0) => {
        const sim = Number(document.querySelector('[data-testid="hud-sim-clock"]')?.getAttribute('data-sim-seconds') || '0')
        const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
        return sim - t0 >= 2.8 && Boolean(scene?.playerRenderer?.is3dCelActive?.())
      },
      startSim,
      { timeout: 25_000 },
    )
    .catch(() => undefined)
  await page.waitForTimeout(900)
}

async function hopToZone(page, zoneId, x, y) {
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(250)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py }) => {
      const raw = window.localStorage.getItem(saveKey)
      if (!raw) throw new Error(`Missing save in localStorage under ${saveKey}`)
      const env = JSON.parse(raw)
      env.slices.world.currentZoneId = zId
      env.slices.world.position = { x: px, y: py }
      if (!env.slices.world.unlockedZoneIds.includes(zId)) {
        env.slices.world.unlockedZoneIds.push(zId)
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
      }
      env.savedAtMs = Date.now()
      return JSON.stringify(env)
    },
    { saveKey: SAVE_KEY, zId: zoneId, px: x, py: y },
  )
  await page.evaluate(
    ({ saveKey, pendingKey, payload }) => {
      window.sessionStorage.setItem(pendingKey, payload)
      window.localStorage.setItem(saveKey, payload)
    },
    { saveKey: SAVE_KEY, pendingKey: PENDING_KEY, payload: mutated },
  )
  await page.reload({ waitUntil: 'domcontentloaded' })
  const continueBtn = page.locator('[data-testid="auth-continue-button"], [data-testid="auth-guest-button"]')
  try {
    await continueBtn.first().waitFor({ state: 'visible', timeout: 8_000 })
    await continueBtn.first().click()
  } catch {
    // Already in world directly.
  }
  await waitForWorldReady(page)
  await page.evaluate(() => {
    window.__HKH_DEBUG__?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
  })
  await page.waitForTimeout(550)
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('Missing dist/index.html; run npm run build-only first.')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const { server, baseUrl } = await startStaticDistServer()
  let browser = null
  let exitCode = 0
  const pageErrors = []

  try {
    browser = await chromium.launch({
      headless: true,
      ...(process.platform === 'win32' ? { channel: 'msedge' } : {}),
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
      ],
    })
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    page.on('pageerror', (err) => pageErrors.push(String(err)))

    await page.addInitScript(
      ({ saveKey, pendingKey }) => {
        const pending = window.sessionStorage.getItem(pendingKey)
        if (pending !== null) {
          window.localStorage.setItem(saveKey, pending)
          window.sessionStorage.removeItem(pendingKey)
        }
        try {
          const prev = JSON.parse(window.localStorage.getItem('hiep_khach_hanh.auth.settings.v1') || '{}')
          window.localStorage.setItem(
            'hiep_khach_hanh.auth.settings.v1',
            JSON.stringify({ ...prev, audioMuted: true }),
          )
        } catch {
          // ignore storage errors
        }
      },
      { saveKey: SAVE_KEY, pendingKey: PENDING_KEY },
    )

    // Boot guest session into world.
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
    const guestBtn = page.locator('[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]')
    await guestBtn.first().waitFor({ state: 'visible', timeout: 20_000 })
    await guestBtn.first().click()

    const confirmBtn = page.locator('[data-testid="btn-confirm-character-creation"]')
    if (
      (await confirmBtn.count()) > 0 ||
      (await confirmBtn
        .waitFor({ state: 'visible', timeout: 12_000 })
        .then(() => true)
        .catch(() => false))
    ) {
      await confirmBtn.click()
    }
    await waitForWorldReady(page)

    // 1. Hop to road_so_cap_giang_nam near (1554, 1032) -> forceSpawnNearHero('kn_01') puts Elder at (1640, 1020).
    await hopToZone(page, 'road_so_cap_giang_nam', 1554, 1032)
    const spawnedKn01 = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.forceSpawnNearHero('kn_01') ?? null)
    if (!spawnedKn01) throw new Error('forceSpawnNearHero(kn_01) returned null')
    await page.waitForTimeout(1800)

    const kn01ZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot1 = path.join(OUT_DIR, 'live_w6b_01_kn01_elder_road.png')
    await page.screenshot({ path: shot1 })

    // 2. Open #1 Van Doc Chan Kinh dialogue modal and reveal full text + 2 choices.
    const openedKn01 = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn01) throw new Error('openModal() for kn_01 returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(450)
    await page.locator('[data-testid="ky-ngo-choice-kn_01_channel_qi"]').waitFor({ state: 'visible', timeout: 5_000 })
    await page.locator('[data-testid="ky-ngo-choice-kn_01_loot_leave"]').waitFor({ state: 'visible', timeout: 5_000 })
    const shot2 = path.join(OUT_DIR, 'live_w6b_02_kn01_dialogue.png')
    await page.screenshot({ path: shot2 })

    // Close modal cleanly via abort so spawn is consumed before hopping zones.
    await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.abort('capture_cleanup'))
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(350)

    // 3. Hop to town_lac_duong near (2306, 1147) -> forceSpawnNearHero('kn_02') puts Artisan at (2392, 1135) in open central courtyard.
    await hopToZone(page, 'town_lac_duong', 2306, 1147)
    const spawnedKn02 = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.forceSpawnNearHero('kn_02') ?? null)
    if (!spawnedKn02) throw new Error('forceSpawnNearHero(kn_02) returned null')
    await page.waitForTimeout(1800)

    const kn02ZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot3 = path.join(OUT_DIR, 'live_w6b_03_kn02_artisan_town.png')
    await page.screenshot({ path: shot3 })

    // 4. Open #2 Man Thien Hoa Vu dialogue modal showing bespoke 3-box Song-Ming picker UI.
    const openedKn02 = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn02) throw new Error('openModal() for kn_02 returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(450)
    await page.locator('[data-testid="ky-ngo-three-boxes-picker"]').waitFor({ state: 'visible', timeout: 5_000 })
    await page.locator('[data-testid="ky-ngo-choice-kn_02_box_center"]').hover()
    await page.waitForTimeout(450)
    const hoveredSealStyle = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ky-ngo-choice-kn_02_box_center"] .tangmen-box-card__seal')
      if (!el) return null
      const cs = window.getComputedStyle(el)
      return { text: el.textContent?.trim(), color: cs.color, bg: cs.backgroundColor }
    })
    const shot4 = path.join(OUT_DIR, 'live_w6b_04_kn02_three_boxes_ui.png')
    await page.screenshot({ path: shot4 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          kn01: { stepId: spawnedKn01.stepId, zoneId: spawnedKn01.zoneId, zoneText: kn01ZoneText?.trim() },
          kn02: {
            stepId: spawnedKn02.stepId,
            zoneId: spawnedKn02.zoneId,
            zoneText: kn02ZoneText?.trim(),
            hoveredSealStyle,
          },
          pageErrors,
          shots: [shot1, shot2, shot3, shot4],
        },
        null,
        2,
      ),
    )

    if (pageErrors.length > 0) {
      throw new Error(`Captured ${pageErrors.length} page errors:\n${pageErrors.join('\n')}`)
    }
  } catch (err) {
    console.error('[capture_wave6b_ky_ngo_1_2] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
