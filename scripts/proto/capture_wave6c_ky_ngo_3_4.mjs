#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6C Ky Ngo #3 & #4 + Zero-Spoiler UI:
// 1. live_w6c_01_kn03_night_dock.png - Hac Y Cam Su + night_guqin_table prop at Night on town_gia_hung dock
// 2. live_w6c_02_kn03_cam_dai_duet.png - CamDaiMinigameModal open in #3 night-duet Challenge Mode
// 3. live_w6c_03_kn04a_prisoner_dialogue.png - Lao Tu Nhan (hurt pose) + prisoner_shackles_mat + zero-spoiler KyNgoDialogueModal
// 4. live_w6c_04_kn04b_assassin_ambush.png - #4B live 3D ambush with 3 Hac Y Sat Thu around Lao Tu Nhan on road_hiem_dia_tay_nam
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6c-ky-ngo-3-4')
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

async function hopToZone(page, zoneId, x, y, timeOfDay = 'noon', worldTimeOfDay01 = null) {
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(250)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py, tod01 }) => {
      const raw = window.localStorage.getItem(saveKey)
      if (!raw) throw new Error(`Missing save in localStorage under ${saveKey}`)
      const env = JSON.parse(raw)
      env.slices.world.currentZoneId = zId
      env.slices.world.position = { x: px, y: py }
      if (!env.slices.world.unlockedZoneIds.includes(zId)) {
        env.slices.world.unlockedZoneIds.push(zId)
      }
      if (typeof tod01 === 'number' && env.slices.clock) {
        env.slices.clock.worldTimeOfDay01 = tod01
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
      }
      if (env.slices.equipment?.materials) {
        env.slices.equipment.materials.kim_sang_duoc = Math.max(2, env.slices.equipment.materials.kim_sang_duoc || 0)
      }
      env.savedAtMs = Date.now()
      return JSON.stringify(env)
    },
    { saveKey: SAVE_KEY, zId: zoneId, px: x, py: y, tod01: worldTimeOfDay01 },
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
  await page.evaluate(
    (tod) => {
      window.__HKH_DEBUG__?.setEnvironmentMode?.({ timeOfDay: tod, weather: 'clear' })
    },
    timeOfDay,
  )
  await page.waitForTimeout(750)
}

async function assertZeroSpoilerDialogueChoices(page, label) {
  const audit = await page.evaluate(() => {
    const tags = document.querySelectorAll('.ky-ngo-choice-btn__tag').length
    const lethal = document.querySelectorAll('.ky-ngo-choice-btn--lethal').length
    const altruistic = document.querySelectorAll('.ky-ngo-choice-btn--altruistic').length
    const choiceBtns = [...document.querySelectorAll('[data-testid^="ky-ngo-choice-"]')].map((el) => ({
      testId: el.getAttribute('data-testid'),
      text: el.textContent?.trim() || '',
    }))
    return { tags, lethal, altruistic, choiceBtns }
  })
  if (audit.tags > 0 || audit.lethal > 0 || audit.altruistic > 0) {
    throw new Error(`Zero-spoiler violation on ${label}: ${JSON.stringify(audit)}`)
  }
  return audit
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

    // Shot 1: #3 Hac Y Cam Su + night_guqin_table prop at Night on town_gia_hung dock (canonical 2425, 1330).
    await hopToZone(page, 'town_gia_hung', 2380, 1365, 'night', 0.92)
    const spawnedKn03 = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_03', 'town_gia_hung') ?? null,
    )
    if (!spawnedKn03) throw new Error('forceSpawnAtCanonical(kn_03, town_gia_hung) returned null')
    await page.waitForTimeout(2100)
    const kn03ZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot1 = path.join(OUT_DIR, 'live_w6c_01_kn03_night_dock.png')
    await page.screenshot({ path: shot1 })

    // Shot 2: Open #3 modal -> zero-spoiler audit -> launch CamDaiMinigameModal in Challenge Mode.
    const openedKn03 = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn03) throw new Error('openModal() for kn_03 returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(450)
    const kn03Audit = await assertZeroSpoilerDialogueChoices(page, 'kn_03')
    await page.locator('[data-testid="ky-ngo-choice-kn_03_duet_guqin"]').click()
    await page.locator('[data-testid="cam-dai-minigame-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="cam-dai-challenge-banner"]').waitFor({ state: 'visible', timeout: 5_000 })
    const homesteadPickersHidden = await page.evaluate(() => ({
      trackPicker: document.querySelectorAll('[data-testid="cam-dai-track-picker"]').length,
      diffPicker: document.querySelectorAll('[data-testid="cam-dai-difficulty-picker"]').length,
      perfStrip: document.querySelectorAll('.cam-perf-strip').length,
      incenseBar: document.querySelectorAll('.cam-incense-bar').length,
      bannerText: document.querySelector('[data-testid="cam-dai-challenge-banner"]')?.textContent?.trim() || '',
    }))
    if (
      homesteadPickersHidden.trackPicker > 0 ||
      homesteadPickersHidden.diffPicker > 0 ||
      homesteadPickersHidden.perfStrip > 0 ||
      homesteadPickersHidden.incenseBar > 0
    ) {
      throw new Error(`Challenge mode ready phase leaked UI: ${JSON.stringify(homesteadPickersHidden)}`)
    }
    await page.waitForTimeout(550)
    const shot2 = path.join(OUT_DIR, 'live_w6c_02_kn03_cam_dai_duet.png')
    await page.screenshot({ path: shot2 })

    // Dismiss challenge cleanly via close button (aborted -> fail modal -> close outcome).
    await page.locator('[data-testid="btn-cam-dai-close"]').click()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 8_000 })
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForTimeout(400)

    // Shot 3: #4A Lao Tu Nhan (hurt pose) + prisoner_shackles_mat + neutral zero-spoiler KyNgoDialogueModal on town_hac_thuy (canonical 1260, 1555).
    // Position hero slightly south at (1240, 1665) (verified open road north of hf_obs_318) so Lao Tu Nhan + straw mat & shackles frame clearly above the open dialogue modal.
    await hopToZone(page, 'town_hac_thuy', 1240, 1665, 'dusk', 0.72)
    const spawnedKn04a = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_04a', 'town_hac_thuy') ?? null,
    )
    if (!spawnedKn04a) throw new Error('forceSpawnAtCanonical(kn_04a, town_hac_thuy) returned null')
    await page.waitForTimeout(2100)
    const openedKn04a = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn04a) throw new Error('openModal() for kn_04a returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(450)
    const kn04aAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_04a')
    const kn04aZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot3 = path.join(OUT_DIR, 'live_w6c_03_kn04a_prisoner_dialogue.png')
    await page.screenshot({ path: shot3 })

    // Abort #4A cleanly before hopping to #4B.
    await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.abort('capture_cleanup'))
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(350)

    // Shot 4: #4B live 3D ambush with 3 Hac Y Sat Thu around Lao Tu Nhan + ambush_campfire on road_hiem_dia_tay_nam (canonical 1000, 1570).
    await hopToZone(page, 'road_hiem_dia_tay_nam', 910, 1585, 'dusk', 0.72)
    const spawnedKn04b = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_04b', 'road_hiem_dia_tay_nam') ?? null,
    )
    if (!spawnedKn04b) throw new Error('forceSpawnAtCanonical(kn_04b, road_hiem_dia_tay_nam) returned null')
    // Preload window for Lao Tu Nhan + pre-warmed mob_am_khi_thu_giang_ho ambush atlas before triggering combat wave.
    await page.waitForTimeout(2400)
    const openedKn04b = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn04b) throw new Error('openModal() for kn_04b returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(400)
    const kn04bAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_04b')
    await page.locator('[data-testid="ky-ngo-choice-kn_04b_defend_prisoner"]').click()
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(900)
    const ambushPromptHidden = await page.evaluate(
      () => document.querySelector('[data-testid="world-interact-prompt"]') === null,
    )
    if (!ambushPromptHidden) {
      throw new Error('Stale [E] Ky Ngo interact prompt stayed visible during active #4B ambush combat!')
    }
    const kn04bZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot4 = path.join(OUT_DIR, 'live_w6c_04_kn04b_assassin_ambush.png')
    await page.screenshot({ path: shot4 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          kn03: {
            stepId: spawnedKn03.stepId,
            zoneId: spawnedKn03.zoneId,
            position: spawnedKn03.position,
            zoneText: kn03ZoneText?.trim(),
            zeroSpoilerAudit: kn03Audit,
            challengeMode: homesteadPickersHidden,
          },
          kn04a: {
            stepId: spawnedKn04a.stepId,
            zoneId: spawnedKn04a.zoneId,
            position: spawnedKn04a.position,
            zoneText: kn04aZoneText?.trim(),
            zeroSpoilerAudit: kn04aAudit,
          },
          kn04b: {
            stepId: spawnedKn04b.stepId,
            zoneId: spawnedKn04b.zoneId,
            position: spawnedKn04b.position,
            zoneText: kn04bZoneText?.trim(),
            zeroSpoilerAudit: kn04bAudit,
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
    console.error('[capture_wave6c_ky_ngo_3_4] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
