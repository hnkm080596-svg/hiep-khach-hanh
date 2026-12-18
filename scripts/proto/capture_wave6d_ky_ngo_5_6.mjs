#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6D Ky Ngo #5 & #6 + Zero-Spoiler UI:
// 1. live_w6d_01_kn05a_ambush_road.png - #5A Co Quan Lao Tuong + blueprint_crate + 3 blueprint robbers ambush live in 3D on road_so_cap_giang_nam
// 2. live_w6d_02_kn05b_tangmen_forge.png - #5B Truong Lao Duong Mon + tangmen_forge_bench + zero-spoiler KyNgoDialogueModal in town_lac_duong
// 3. live_w6d_03_kn06a_ky_ban_duel.png - #6A KyBanCaroModal open in Ky Ngo Challenge Mode against Thanh Y Quai Khach at town_gia_hung
// 4. live_w6d_04_kn06b_moonlit_dock_and_camdai.png - #6B Thanh Y Quai Khach + moonlit_flute_lantern at Moonlit Night on coastal dock (plus live CamDai Challenge verification)
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6d-ky-ngo-5-6')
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

async function hopToZone(page, zoneId, x, y, opts = {}) {
  const {
    timeOfDay = 'noon',
    worldTimeOfDay01 = null,
    worldDayCount = null,
    completedStepIds = [],
    realmId = null,
  } = opts
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(250)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py, tod01, dayCount, doneSteps, targetRealm }) => {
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
      if (typeof dayCount === 'number' && env.slices.clock) {
        env.slices.clock.worldDayCount = dayCount
      }
      if (targetRealm) {
        env.slices.player.realmId = targetRealm
        if (env.slices.unitStatsV3) env.slices.unitStatsV3.realmId = targetRealm
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
        if (Array.isArray(doneSteps) && doneSteps.length > 0) {
          const merged = new Set(env.slices.wuxiaContent.kyNgoV1.completedStepIds || [])
          for (const s of doneSteps) merged.add(s)
          env.slices.wuxiaContent.kyNgoV1.completedStepIds = [...merged]
        }
      }
      env.savedAtMs = Date.now()
      return JSON.stringify(env)
    },
    {
      saveKey: SAVE_KEY,
      zId: zoneId,
      px: x,
      py: y,
      tod01: worldTimeOfDay01,
      dayCount: worldDayCount,
      doneSteps: completedStepIds,
      targetRealm: realmId,
    },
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
    const narrativeText = document.querySelector('[data-testid="ky-ngo-narrative"]')?.textContent?.trim() || ''
    const choiceBtns = [...document.querySelectorAll('[data-testid^="ky-ngo-choice-"]')].map((el) => ({
      testId: el.getAttribute('data-testid'),
      text: el.textContent?.trim() || '',
    }))
    return { tags, lethal, altruistic, narrativeText, choiceBtns }
  })
  if (audit.tags > 0 || audit.lethal > 0 || audit.altruistic > 0) {
    throw new Error(`Zero-spoiler violation on ${label}: ${JSON.stringify(audit)}`)
  }
  const combined = [audit.narrativeText, ...audit.choiceBtns.map((b) => b.text)].join(' ')
  if (/\d/.test(combined)) {
    throw new Error(`Numeric threshold spoiler detected on ${label}: ${combined}`)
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

    // Shot 1: #5A Co Quan Lao Tuong + blueprint_crate + 3 blueprint robbers ambush live in 3D on road_so_cap_giang_nam (canonical 2100, 1085).
    await hopToZone(page, 'road_so_cap_giang_nam', 2015, 1120, { timeOfDay: 'noon', worldTimeOfDay01: 0.42 })
    const spawnedKn05a = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_05a', 'road_so_cap_giang_nam') ?? null,
    )
    if (!spawnedKn05a) throw new Error('forceSpawnAtCanonical(kn_05a, road_so_cap_giang_nam) returned null')
    // Preload window for Co Quan Lao Tuong + prewarmed mob_dao_khach_giang_ho ambush atlas before triggering wave.
    await page.waitForTimeout(2400)
    const openedKn05a = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn05a) throw new Error('openModal() for kn_05a returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(400)
    const kn05aAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_05a')
    await page.locator('[data-testid="ky-ngo-choice-kn_05a_reclaim_blueprint"]').click()
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(950)
    const ambush5aPromptHidden = await page.evaluate(
      () => document.querySelector('[data-testid="world-interact-prompt"]') === null,
    )
    if (!ambush5aPromptHidden) {
      throw new Error('Stale [E] Ky Ngo interact prompt stayed visible during active #5A robber ambush!')
    }
    const kn05aZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot1 = path.join(OUT_DIR, 'live_w6d_01_kn05a_ambush_road.png')
    await page.screenshot({ path: shot1 })

    // Shot 2: #5B Truong Lao Duong Mon + tangmen_forge_bench + zero-spoiler KyNgoDialogueModal in town_lac_duong (canonical 1120, 1940).
    await hopToZone(page, 'town_lac_duong', 1055, 1985, { timeOfDay: 'dusk', worldTimeOfDay01: 0.68 })
    const spawnedKn05b = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_05b', 'town_lac_duong') ?? null,
    )
    if (!spawnedKn05b) throw new Error('forceSpawnAtCanonical(kn_05b, town_lac_duong) returned null')
    await page.waitForTimeout(2100)
    const openedKn05b = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn05b) throw new Error('openModal() for kn_05b returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(450)
    const kn05bAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_05b')
    const kn05bZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot2 = path.join(OUT_DIR, 'live_w6d_02_kn05b_tangmen_forge.png')
    await page.screenshot({ path: shot2 })

    // Abort #5B cleanly before hopping to #6A.
    await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.abort('capture_cleanup'))
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'hidden', timeout: 10_000 })
    await page.waitForTimeout(350)

    // Shot 3: #6A KyBanCaroModal open in Ky Ngo Challenge Mode against Thanh Y Quai Khach at town_gia_hung (canonical 1940, 1330).
    await hopToZone(page, 'town_gia_hung', 1895, 1365, { timeOfDay: 'noon', worldTimeOfDay01: 0.45 })
    const spawnedKn06a = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_06a', 'town_gia_hung') ?? null,
    )
    if (!spawnedKn06a) throw new Error('forceSpawnAtCanonical(kn_06a, town_gia_hung) returned null')
    await page.waitForTimeout(2100)
    const openedKn06a = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn06a) throw new Error('openModal() for kn_06a returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(400)
    const kn06aAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_06a')
    await page.locator('[data-testid="ky-ngo-choice-kn_06a_play_go"]').click()
    await page.locator('[data-testid="ky-ban-caro-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ban-challenge-banner"]').waitFor({ state: 'visible', timeout: 5_000 })
    // Place one opening stone on Tengen (center cell 112) so live black & white stones appear on the board.
    await page.locator('[data-testid="ky-ban-cell-112"]').click()
    await page.waitForTimeout(750)
    const kyBanChallengeAudit = await page.evaluate(() => ({
      bannerText: document.querySelector('[data-testid="ky-ban-challenge-banner"]')?.textContent?.trim() || '',
      moveCounter: document.querySelector('[data-testid="ky-ban-move-count"]')?.textContent?.trim() || '',
      homesteadRewards: document.querySelectorAll('[data-testid="ky-ban-homestead-rewards"]').length,
    }))
    if (!kyBanChallengeAudit.bannerText || kyBanChallengeAudit.homesteadRewards > 0) {
      throw new Error(`KyBan Challenge Mode UI check failed: ${JSON.stringify(kyBanChallengeAudit)}`)
    }
    const kn06aZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot3 = path.join(OUT_DIR, 'live_w6d_03_kn06a_ky_ban_duel.png')
    await page.screenshot({ path: shot3 })

    // Close KyBan Challenge Mode cleanly (abort -> outcome -> close).
    await page.locator('[data-testid="btn-ky-ban-close"]').click()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 8_000 })
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForTimeout(400)

    // Shot 4: #6B Thanh Y Quai Khach + moonlit_flute_lantern at Moonlit Night on town_gia_hung coastal dock (canonical 2495, 1330).
    await hopToZone(page, 'town_gia_hung', 2445, 1355, {
      timeOfDay: 'night',
      worldTimeOfDay01: 0.75,
      worldDayCount: 15,
      completedStepIds: ['kn_06a'],
      realmId: 'innate',
    })
    const spawnedKn06b = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_06b', 'town_gia_hung') ?? null,
    )
    if (!spawnedKn06b) throw new Error('forceSpawnAtCanonical(kn_06b, town_gia_hung) returned null')
    await page.waitForTimeout(2200)
    const kn06bZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot4 = path.join(OUT_DIR, 'live_w6d_04_kn06b_moonlit_dock_and_camdai.png')
    await page.screenshot({ path: shot4 })

    // Also live-verify #6B zero-spoiler dialogue -> CamDai Challenge Mode launch with hidden Homestead pickers!
    const openedKn06b = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!openedKn06b) throw new Error('openModal() for kn_06b returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(400)
    const kn06bAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_06b')
    await page.locator('[data-testid="ky-ngo-choice-kn_06b_harmonize_tide"]').click()
    await page.locator('[data-testid="cam-dai-minigame-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="cam-dai-challenge-banner"]').waitFor({ state: 'visible', timeout: 5_000 })
    const kn06bCamDaiAudit = await page.evaluate(() => ({
      trackPicker: document.querySelectorAll('[data-testid="cam-dai-track-picker"]').length,
      diffPicker: document.querySelectorAll('[data-testid="cam-dai-difficulty-picker"]').length,
      bannerText: document.querySelector('[data-testid="cam-dai-challenge-banner"]')?.textContent?.trim() || '',
    }))
    if (kn06bCamDaiAudit.trackPicker > 0 || kn06bCamDaiAudit.diffPicker > 0 || !kn06bCamDaiAudit.bannerText) {
      throw new Error(`#6B CamDai Challenge Mode UI check failed: ${JSON.stringify(kn06bCamDaiAudit)}`)
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          kn05a: {
            stepId: spawnedKn05a.stepId,
            zoneId: spawnedKn05a.zoneId,
            position: spawnedKn05a.position,
            zoneText: kn05aZoneText?.trim(),
            ambushPromptHidden: ambush5aPromptHidden,
            zeroSpoilerAudit: kn05aAudit,
          },
          kn05b: {
            stepId: spawnedKn05b.stepId,
            zoneId: spawnedKn05b.zoneId,
            position: spawnedKn05b.position,
            zoneText: kn05bZoneText?.trim(),
            zeroSpoilerAudit: kn05bAudit,
          },
          kn06a: {
            stepId: spawnedKn06a.stepId,
            zoneId: spawnedKn06a.zoneId,
            position: spawnedKn06a.position,
            zoneText: kn06aZoneText?.trim(),
            zeroSpoilerAudit: kn06aAudit,
            kyBanChallenge: kyBanChallengeAudit,
          },
          kn06b: {
            stepId: spawnedKn06b.stepId,
            zoneId: spawnedKn06b.zoneId,
            position: spawnedKn06b.position,
            zoneText: kn06bZoneText?.trim(),
            zeroSpoilerAudit: kn06bAudit,
            camDaiChallenge: kn06bCamDaiAudit,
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
    console.error('[capture_wave6d_ky_ngo_5_6] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
