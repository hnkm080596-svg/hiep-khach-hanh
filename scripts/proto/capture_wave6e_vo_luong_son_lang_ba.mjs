#!/usr/bin/env node
// Live WebGL2 Playwright visual QA capture for Wave 6E (2 New 18C Maps + Ky Ngo #7 Lang Ba Vi Bo):
// 1. live_w6e_01_vo_luong_son_panorama.png - 18C Full Establishing Panorama of NEW vo_luong_son
// 2. live_w6e_02_kn07a_lac_thu_puzzle.png - LacThu9PuzzleModal.vue 3x3 stone magic-square puzzle open
// 3. live_w6e_03_dong_phu_sanctuary_panorama.png - 18C Full Establishing Panorama of NEW dong_phu_vo_luong_son
// 4. live_w6e_04_kn07c_hero_kneeling_statue.png - Hero on Bo Doan playing kneel_pray (QT24_U) facing North at Ngoc Tuong with KneelCounterOverlay
// 5. live_w6e_05_thach_that_bac_minh_chamber.png - Close-up of North circular Thach That Bac Minh 64-Hexagram floor + 8 jade rune pillars
// Serves freshly built dist/ strictly on 127.0.0.1 and exits cleanly.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave6e-vo-luong-langba')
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
        return sim - t0 >= 2.5 && Boolean(scene?.playerRenderer?.is3dCelActive?.())
      },
      startSim,
      { timeout: 25_000 },
    )
    .catch(() => undefined)
  await page.waitForTimeout(850)
}

async function hopToZone(page, zoneId, x, y, opts = {}) {
  const {
    timeOfDay = 'noon',
    worldTimeOfDay01 = 0.36,
    worldDayCount = 15,
    completedStepIds = [],
    storyFlags = {},
    realmId = 'innate',
    wuXing = 75,
  } = opts
  const saveBtn = page.locator('[data-testid="btn-save-now"]')
  if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
    await saveBtn.click()
    await page.waitForTimeout(250)
  }
  const mutated = await page.evaluate(
    ({ saveKey, zId, px, py, tod01, dayCount, doneSteps, flags, targetRealm, targetWuXing }) => {
      const raw = window.localStorage.getItem(saveKey)
      if (!raw) throw new Error(`Missing save in localStorage under ${saveKey}`)
      const env = JSON.parse(raw)
      env.slices.world.currentZoneId = zId
      env.slices.world.position = { x: px, y: py }
      if (!env.slices.world.unlockedZoneIds.includes(zId)) {
        env.slices.world.unlockedZoneIds.push(zId)
      }
      env.slices.world.storyFlags = {
        ...(env.slices.world.storyFlags || {}),
        ...flags,
      }
      if (env.slices.clock) {
        env.slices.clock.worldTimeOfDay01 = tod01
        env.slices.clock.worldDayCount = dayCount
      }
      if (targetRealm) {
        env.slices.player.realmId = targetRealm
        if (env.slices.unitStatsV3) {
          env.slices.unitStatsV3.realmId = targetRealm
          if (env.slices.unitStatsV3.layer0BaseStats && typeof targetWuXing === 'number') {
            env.slices.unitStatsV3.layer0BaseStats.wuXing = targetWuXing
          }
        }
      }
      if (env.slices.wuxiaContent?.kyNgoV1) {
        env.slices.wuxiaContent.kyNgoV1.activeSpawn = null
        // Prevent random ambient Ky Ngo toast from firing mid-panorama capture.
        env.slices.wuxiaContent.kyNgoV1.nextRollEligibleAtMs = Date.now() + 99_999_999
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
      flags: storyFlags,
      targetRealm: realmId,
      targetWuXing: wuXing,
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
  await page.waitForTimeout(800)
}

async function setCameraOrbit(page, yawDeg, elevDeg, distM) {
  await page.evaluate(
    ({ y, e, d }) => {
      const scene = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      scene?.setCameraOrbitOverride?.(y, e, d)
    },
    { y: yawDeg, e: elevDeg, d: distM },
  )
  await page.waitForTimeout(650)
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
  const combined = [audit.narrativeText, ...audit.choiceBtns.map((b) => b.text)].join(' ')
  if (audit.tags > 0 || audit.lethal > 0 || audit.altruistic > 0) {
    throw new Error(`Zero-spoiler class/tag violation on ${label}: ${JSON.stringify(audit)}`)
  }
  if (/\d/.test(combined)) {
    throw new Error(`Numeric threshold spoiler detected on ${label}: ${combined}`)
  }
  if (combined.includes('L\u0103ng Ba Vi B\u1ed9') || combined.includes('Qu\u1ef3 B\u00e1i')) {
    throw new Error(`Forbidden premature/spoiler phrase detected on ${label}: ${combined}`)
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

    const unlockedFlags = { unlocked_vo_luong_son: true, ky_ngo_7b_opened_cavern: true }

    // Shot 1: 18C Full Establishing Panorama of NEW vo_luong_son (Hero on Kiem Ho flat stone bridge framing Kiem Ho, NW celadon Vo Luong Ngoc Bich + cascading waterfall, Lac Thu altar, sealed NNE stairs + vine cavern arch, pines & Yunnan karst parallax!)
    await hopToZone(page, 'vo_luong_son', 3082, 1811, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.34,
      storyFlags: unlockedFlags,
    })
    await setCameraOrbit(page, 0, 21.5, 62)
    const vlsZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot1 = path.join(OUT_DIR, 'live_w6e_01_vo_luong_son_panorama.png')
    await page.screenshot({ path: shot1 })

    // Shot 2: kn_07a LacThu9PuzzleModal.vue open over vo_luong_son waterside altar!
    await hopToZone(page, 'vo_luong_son', 3560, 1540, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.36,
      storyFlags: unlockedFlags,
    })
    const spawned7a = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_07a', 'vo_luong_son') ?? null,
    )
    if (!spawned7a) throw new Error('forceSpawnAtCanonical(kn_07a, vo_luong_son) returned null')
    await page.waitForTimeout(1600)
    const opened7a = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened7a) throw new Error('openModal() for kn_07a returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(350)
    const kn07aAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_07a')
    await page.locator('[data-testid="ky-ngo-choice-kn_07a_solve_lac_thu"]').click()
    await page.locator('[data-testid="lac-thu-puzzle-modal"]').waitFor({ state: 'visible', timeout: 10_000 })

    // Place first 5 tiles of canonical Lo Shu [8, 1, 6, 3, 5, 7, 4, 9, 2] for crisp in-progress visual screenshot.
    const loShu = [8, 1, 6, 3, 5, 7, 4, 9, 2]
    for (let i = 0; i < 5; i += 1) {
      await page.locator(`[data-testid="lac-thu-cell-${i}"]`).click()
      await page.locator(`[data-testid="lac-thu-tile-${loShu[i]}"]`).click()
    }
    await page.waitForTimeout(400)
    const shot2 = path.join(OUT_DIR, 'live_w6e_02_kn07a_lac_thu_puzzle.png')
    await page.screenshot({ path: shot2 })

    // Complete remaining 4 tiles & submit to live-verify kn_07a pass!
    for (let i = 5; i < 9; i += 1) {
      await page.locator(`[data-testid="lac-thu-cell-${i}"]`).click()
      await page.locator(`[data-testid="lac-thu-tile-${loShu[i]}"]`).click()
    }
    await page.locator('[data-testid="btn-lac-thu-submit"]').click()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForTimeout(400)

    // Shot 3: 18C Full Establishing Panorama of NEW dong_phu_vo_luong_son (Hero South of Bo Doan so Ngoc Tuong stays 100% solid & luminous!)
    await hopToZone(page, 'dong_phu_vo_luong_son', 1932, 1740, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.4,
      completedStepIds: ['kn_07a', 'kn_07b'],
      storyFlags: unlockedFlags,
      wuXing: 75,
    })
    await setCameraOrbit(page, 0, 29, 54)
    const dpZoneText = await page.locator('[data-testid="hud-zone"]').textContent()
    const shot3 = path.join(OUT_DIR, 'live_w6e_03_dong_phu_sanctuary_panorama.png')
    await page.screenshot({ path: shot3 })

    // Shot 4: Close-up of Hero on Bo Doan playing kneel_pray (QT24_U) facing North at Ngoc Tuong with KneelCounterOverlay active!
    await hopToZone(page, 'dong_phu_vo_luong_son', 1932, 1517, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.4,
      completedStepIds: ['kn_07a', 'kn_07b'],
      storyFlags: unlockedFlags,
      wuXing: 75,
    })
    const spawned7c = await page.evaluate(
      () => window.__HKH_KY_NGO_TEST__?.forceSpawnAtCanonical('kn_07c', 'dong_phu_vo_luong_son') ?? null,
    )
    if (!spawned7c) throw new Error('forceSpawnAtCanonical(kn_07c, dong_phu_vo_luong_son) returned null')
    await page.waitForTimeout(1400)
    const opened7c = await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.openModal() ?? false)
    if (!opened7c) throw new Error('openModal() for kn_07c returned false')
    await page.locator('[data-testid="ky-ngo-dialogue-modal"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="ky-ngo-narrative"]').click()
    await page.waitForTimeout(350)
    const kn07cAudit = await assertZeroSpoilerDialogueChoices(page, 'kn_07c')
    await page.locator('[data-testid="ky-ngo-choice-kn_07c_kneel_100"]').click()
    await page.locator('[data-testid="kneel-counter-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.stepKneelRitual(75))
    await setCameraOrbit(page, 0, 18.5, 17.5)
    await page.waitForTimeout(550)
    const kneelOverlayAudit = await page.evaluate(() => ({
      counterText: document.querySelector('[data-testid="kneel-counter-value"]')?.textContent?.trim() || '',
      whisperText: document.querySelector('[data-testid="kneel-whisper-text"]')?.textContent?.trim() || '',
      modalDimCount: document.querySelectorAll('.wuxia-letterbox-dim--modal').length,
      statueWorldXBefore: window.__hkhPhaserGame?.getKyNgoStatueWorldX?.() ?? null,
    }))
    if (kneelOverlayAudit.modalDimCount !== 0) {
      throw new Error(`Expected 0 modal scrim dims during live KneelCounterOverlay, got ${kneelOverlayAudit.modalDimCount}`)
    }
    const shot4 = path.join(OUT_DIR, 'live_w6e_04_kn07c_hero_kneeling_statue.png')
    await page.screenshot({ path: shot4 })

    // Step to 100/100 to verify live unlock of giang_ho_lang_ba_vi_bo AND live JadeMaiden_Statue_Main lateral slide!
    await page.evaluate(() => window.__HKH_KY_NGO_TEST__?.stepKneelRitual(100))
    await page.locator('[data-testid="ky-ngo-awarded-scroll"]').waitFor({ state: 'visible', timeout: 10_000 })
    const awardedScrollText = await page.locator('[data-testid="ky-ngo-awarded-scroll"]').textContent()
    await page.locator('[data-testid="btn-ky-ngo-complete-close"]').click()
    await page.waitForFunction(
      () => {
        const x = window.__hkhPhaserGame?.getKyNgoStatueWorldX?.()
        return typeof x === 'number' && x >= 1.5
      },
      null,
      { timeout: 15_000 },
    )
    const statueWorldXAfter = await page.evaluate(() => {
      const x = window.__hkhPhaserGame?.getKyNgoStatueWorldX?.()
      return typeof x === 'number' ? Number(x.toFixed(3)) : null
    })
    if (statueWorldXAfter === null || statueWorldXAfter < 1.5) {
      throw new Error(`Expected JadeMaiden_Statue_Main to slide laterally after 100/100 kneels, got worldX=${statueWorldXAfter}`)
    }

    // Shot 5: Close-up of North circular Thach That Bac Minh 64-Hexagram etched floor + central jade pedestal + 8 carved dark-jade rune pillars!
    await hopToZone(page, 'dong_phu_vo_luong_son', 1932, 784, {
      timeOfDay: 'noon',
      worldTimeOfDay01: 0.4,
      completedStepIds: ['kn_07a', 'kn_07b', 'kn_07c'],
      storyFlags: unlockedFlags,
      wuXing: 75,
    })
    await setCameraOrbit(page, 0, 27.5, 29.5)
    const shot5 = path.join(OUT_DIR, 'live_w6e_05_thach_that_bac_minh_chamber.png')
    await page.screenshot({ path: shot5 })

    console.log(
      JSON.stringify(
        {
          ok: true,
          voLuongSon: { zoneText: vlsZoneText?.trim() },
          kn07a: { stepId: spawned7a.stepId, zeroSpoilerAudit: kn07aAudit },
          dongPhu: { zoneText: dpZoneText?.trim() },
          kn07c: {
            stepId: spawned7c.stepId,
            zeroSpoilerAudit: kn07cAudit,
            kneelOverlay: kneelOverlayAudit,
            statueWorldXAfter,
            awardedScrollText: awardedScrollText?.trim(),
          },
          pageErrors,
          shots: [shot1, shot2, shot3, shot4, shot5],
        },
        null,
        2,
      ),
    )

    if (pageErrors.length > 0) {
      throw new Error(`Captured ${pageErrors.length} page errors:\n${pageErrors.join('\n')}`)
    }
  } catch (err) {
    console.error('[capture_wave6e_vo_luong_son_lang_ba] FAILED:', err)
    exitCode = 1
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((resolve) => server.close(() => resolve()))
    process.exit(exitCode)
  }
}

void main()
