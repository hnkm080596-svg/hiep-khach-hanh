#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 2A (1280x720):
// Saves all 6 required screenshots under test-results/wave2a-basic-thanphap/:
//   1) live_basic_con_smash_shockring.png  - Co Long pixelized staff smash + ground shockring on impact
//   2) live_basic_am_khi_3heights.png      - 3 darts fanned +/-12 deg at head/torso/feet elevations
//   3) live_tp_kim_nhan_feathers.png       - pixelfx Feather Burst left behind at cast origin while hero leaps
//   4) live_tp_nhat_vi_water_step.png      - low water-skim + crisp water-step ripples & splashes
//   5) live_tp_the_van_2stage_air.png      - 2-stage Dap Khong airborne hero + hovering midair cloud-step pad
//   6) live_tp_lang_ba_cuu_cung_dodge.png  - active Cuu Cung Do ground formation + Rig2D micro-sidestep afterimage
// Serves dist/ via in-process HTTP server strictly bound to 127.0.0.1 and exits cleanly with process.exit(code).

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave2a-basic-thanphap')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
}

function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath()
    if (def && fs.existsSync(def)) return def
  } catch {
    // scan local ms-playwright cache
  }
  const cacheRoot = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  if (fs.existsSync(cacheRoot)) {
    const dirs = fs.readdirSync(cacheRoot).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    for (const d of dirs) {
      const cand = path.join(cacheRoot, d, 'chrome-win64', 'chrome.exe')
      if (fs.existsSync(cand)) return cand
    }
  }
  return undefined
}

function startStaticDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0]
      let rel = decodeURIComponent(cleanUrl).replace(/^\/+/, '')
      if (!rel) rel = 'index.html'
      const abs = path.resolve(distDir, rel)
      if (!abs.startsWith(path.resolve(distDir))) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      const target = fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : path.join(distDir, 'index.html')
      const ext = path.extname(target).toLowerCase()
      res.writeHead(200, { 'Content-Type': MIME_BY_EXT[ext] || 'application/octet-stream' })
      fs.createReadStream(target).pipe(res)
    })
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` })
    })
  })
}

const RAF_INIT = () => {
  const origRaf = window.requestAnimationFrame.bind(window)
  const origCancel = window.cancelAnimationFrame.bind(window)
  let manual = false
  let inStep = false
  let nextId = 1
  let lastTs = performance.now()
  let virtualTs = lastTs
  const queued = new Map()
  const activeRealIds = new Map()
  const cbById = new Map()

  const scheduleNativeRaf = (id, cb) => {
    cbById.set(id, cb)
    const realId = origRaf((ts) => {
      activeRealIds.delete(id)
      cbById.delete(id)
      lastTs = ts
      if (manual) {
        queued.set(id, cb)
        return
      }
      cb(ts)
    })
    activeRealIds.set(id, realId)
  }

  window.requestAnimationFrame = (cb) => {
    if (manual && !inStep && queued.size > 0) return origRaf(cb)
    const id = nextId++
    if (!manual) {
      scheduleNativeRaf(id, cb)
      return id
    }
    queued.set(id, cb)
    return id
  }

  window.cancelAnimationFrame = (id) => {
    queued.delete(id)
    cbById.delete(id)
    const realId = activeRealIds.get(id)
    if (realId !== undefined) {
      origCancel(realId)
      activeRealIds.delete(id)
    } else {
      origCancel(id)
    }
  }

  window.__SET_MANUAL_RAF__ = (enable) => {
    const nextManual = Boolean(enable)
    if (nextManual === manual) return
    manual = nextManual
    if (manual) {
      virtualTs = lastTs
      for (const [id, realId] of activeRealIds.entries()) {
        origCancel(realId)
        const cb = cbById.get(id)
        if (cb) queued.set(id, cb)
      }
      activeRealIds.clear()
      cbById.clear()
      return
    }
    const entries = [...queued.entries()]
    queued.clear()
    for (const [id, cb] of entries) scheduleNativeRaf(id, cb)
  }

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 20) => {
    inStep = true
    try {
      for (let s = 0; s < substeps; s += 1) {
        virtualTs += stepMs
        const entries = [...queued.entries()]
        queued.clear()
        for (const [, cb] of entries) {
          try {
            cb(virtualTs)
          } catch {
            // ignore teardown errors
          }
        }
      }
    } finally {
      inStep = false
    }
    return virtualTs
  }
}

async function enterWorld(page) {
  const playBtn = page.locator('[data-testid="auth-guest-button"], [data-testid="auth-continue-button"]')
  await playBtn.waitFor({ state: 'visible', timeout: 30_000 })
  await playBtn.click()
  const confirmBtn = page.locator('[data-testid="btn-confirm-character-creation"]')
  const phaserHost = page.locator('[data-testid="phaser-host"]')
  await Promise.race([
    confirmBtn.waitFor({ state: 'visible', timeout: 30_000 }),
    phaserHost.waitFor({ state: 'visible', timeout: 30_000 }),
  ])
  if (await confirmBtn.isVisible().catch(() => false)) {
    await page.waitForTimeout(300)
    await confirmBtn.click()
  }
  await page.locator('.wuxia-status[data-ready="true"]').waitFor({ state: 'attached', timeout: 45_000 })
  const offlineBtn = page.locator('[data-testid="btn-close-offline-report"], [data-testid="btn-confirm-offline-report"]')
  if ((await offlineBtn.count()) > 0 && (await offlineBtn.first().isVisible().catch(() => false))) {
    await offlineBtn.first().click()
  }
}

async function resetPreviewOrigin(page) {
  const btn = page.locator('[data-testid="live-tuner-skill-reset-origin"]')
  if ((await btn.count()) > 0) {
    await btn.evaluate((el) => el.click())
    await page.waitForTimeout(40)
  }
}

async function captureShot(page, cdp, opts) {
  // Warm up lazy sheets in live RAF once, then reset origin & freeze manual RAF for exact frame capture.
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 550)
    if (opts.toggleOffAfterWarmup) {
      await page.locator(opts.selector).evaluate((el) => el.click())
      await page.waitForTimeout(160)
    }
    await resetPreviewOrigin(page)
    await page.waitForTimeout(160)
  }

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(6, 35)
  })

  await page.locator(opts.selector).evaluate((el) => el.click())
  await page.waitForTimeout(25)

  if (opts.secondTriggerAtMs) {
    const steps1 = Math.max(2, Math.ceil(opts.secondTriggerAtMs / 32))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps1, ms: opts.secondTriggerAtMs / steps1 })
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(25)
    const steps2 = Math.max(2, Math.ceil(opts.captureAfterSecondMs / 30))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps2, ms: opts.captureAfterSecondMs / steps2 })
  } else {
    const steps = Math.max(2, Math.ceil(opts.captureAtMs / 30))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: opts.captureAtMs / steps })
  }

  const outPath = path.join(OUT_DIR, opts.filename)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  console.log(`[CAPTURED] ${outPath}`)

  await page.evaluate(() => {
    window.__STEP_EXACT__(8, 45)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  if (opts.toggleOffAfterCapture) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(100)
  }
  await resetPreviewOrigin(page)
  await page.waitForTimeout(160)
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(`dist/index.html missing at ${DIST_DIR}; run npm run build-only first.`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const { server, url } = await startStaticDistServer(DIST_DIR)
  const executablePath = resolveChromiumExecutable()
  let browser = null

  try {
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--window-size=1280,720',
      ],
    })
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    const thanPhapLoadsBeforeCast = []
    page.on('request', (req) => {
      if (/\/assets\/hd2d\/fx\/tp_/.test(req.url())) thanPhapLoadsBeforeCast.push(req.url())
    })
    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(1500)

    console.log(`[BOOT CHECK] preCastThanPhapSheets=${thanPhapLoadsBeforeCast.length}`)

    // Open F9 Live Tuner overlay & set clear Noon daylight for crisp visual inspection
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').evaluate((el) => el.click())
    await page.waitForTimeout(500)

    // 1) Basic Con Phap: pixelized Co Long staff smashing down + ground shockwave air-ring on exact impact frame (~245ms)
    await captureShot(page, cdp, {
      filename: 'live_basic_con_smash_shockring.png',
      selector: '[data-testid="live-tuner-skill-skill_basic_con_phap"]',
      warmup: true,
      warmupMs: 450,
      captureAtMs: 245,
    })

    // 2) Basic Am Khi: 3 darts fanned +/-12 deg at head (1.45m), torso (0.95m), feet (0.35m) heights
    await captureShot(page, cdp, {
      filename: 'live_basic_am_khi_3heights.png',
      selector: '[data-testid="live-tuner-skill-skill_basic_am_khi"]',
      warmup: true,
      warmupMs: 450,
      captureAtMs: 135,
    })

    // 3) Kim Nhan Cong: pixelfx Feather Burst strictly at cast origin while hero leaps backward (0.34s arc)
    await captureShot(page, cdp, {
      filename: 'live_tp_kim_nhan_feathers.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_kim_nhan_cong"]',
      warmup: true,
      warmupMs: 550,
      captureAtMs: 190,
    })

    // 4) Nhat Vi Do Giang: low 0.25s water-skim + crisp pixelfx water-step ripples & splashes
    await captureShot(page, cdp, {
      filename: 'live_tp_nhat_vi_water_step.png',
      selector: '[data-testid="live-tuner-skill-tl_nhat_vi_do_giang"]',
      warmup: true,
      warmupMs: 550,
      captureAtMs: 215,
    })

    // 5) The Van Tung: 2-stage Dap Khong airborne hero + hovering midair sumi-e cloud-step pad
    await captureShot(page, cdp, {
      filename: 'live_tp_the_van_2stage_air.png',
      selector: '[data-testid="live-tuner-skill-the_van_dap_khong"]',
      warmup: true,
      warmupMs: 650,
      secondTriggerAtMs: 260,
      captureAfterSecondMs: 165,
    })

    // 6) Lang Ba Vi Bo: active persistent Cuu Cung Do ground formation + Rig2D cyan-jade micro-sidestep afterimage
    await captureShot(page, cdp, {
      filename: 'live_tp_lang_ba_cuu_cung_dodge.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]',
      warmup: true,
      warmupMs: 550,
      toggleOffAfterWarmup: true,
      toggleOffAfterCapture: true,
      captureAtMs: 350,
    })

    console.log('[OK] All 6 Wave 2A live WebGL2 QA screenshots captured cleanly.')
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    server.close()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[WAVE 2A CAPTURE FAILED]', err)
    process.exit(1)
  })
