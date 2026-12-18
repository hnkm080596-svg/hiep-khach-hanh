#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 5B Vo Dang & Lang Ba Vi Bo (1280x720):
// Verifies strict zero-boot lazy loading (preCastVoDangSheets === 0 && preCastThanPhapSheets === 0)
// and captures all 5 required screenshots under test-results/wave5b-vodang-langba/:
//   1) live_w5b_01_nhieu_nhu_thin_sine.png      - Nhieu Nhu Chi Kiem slimmer 0.072m razor-fine sine ribbon
//   2) live_w5b_02_chan_vo_bw_beams_taiji.png   - Chan Vo pure B&W Yin-Yang sky light beams + B&W Taiji ground explosions
//   3) live_w5b_03_thai_cuc_kiem_taiji_hit.png  - Thai Cuc Kiem expanding Bagua ring + crisp B&W Taiji impact burst
//   4) live_w5b_04_thai_cuc_quyen_3tiers.png    - Thai Cuc Quyen 3 stacked horizontal Taiji rings (LOW->MID->HIGH), ZERO vertical blob
//   5) live_w5b_05_lang_ba_cuu_cung_bw_50pct.png - Lang Ba Vi Bo compact 50% (2.4m) B&W Cuu Cung Do with racing white light streams

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave5b-vodang-langba')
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
  let maxDeliveredTs = lastTs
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
      maxDeliveredTs = ts > maxDeliveredTs ? ts : maxDeliveredTs + 16.67
      cb(maxDeliveredTs)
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
      virtualTs = Math.max(maxDeliveredTs, lastTs)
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
        maxDeliveredTs = virtualTs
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
  const flushSteps = opts.flushSteps ?? 22
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 700)
    await resetPreviewOrigin(page)
    await page.waitForTimeout(100)
  }

  await page.evaluate(({ nFlush }) => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(nFlush, 95)
  }, { nFlush: flushSteps })

  await page.locator(opts.selector).evaluate((el) => el.click())
  await page.waitForTimeout(30)

  const steps = Math.max(2, Math.ceil(opts.captureAtMs / 20))
  await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: opts.captureAtMs / steps })

  const outPath = path.join(OUT_DIR, opts.filename)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  console.log(`[CAPTURED] ${outPath} (t=${opts.captureAtMs}ms)`)

  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await resetPreviewOrigin(page)
  await page.waitForTimeout(120)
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
    const voDangLoadsBeforeCast = []
    const thanPhapLoadsBeforeCast = []
    const forbiddenLoads = []
    page.on('request', (req) => {
      const reqUrl = req.url()
      if (/\/assets\/hd2d\/fx\/vd_/.test(reqUrl)) voDangLoadsBeforeCast.push(reqUrl)
      if (/\/assets\/hd2d\/fx\/tp_/.test(reqUrl)) thanPhapLoadsBeforeCast.push(reqUrl)
      if (/vd_cv_falling_sword\.webp|vd_thai_cuc_quyen_vortex\.webp/.test(reqUrl)) forbiddenLoads.push(reqUrl)
    })
    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(1500)

    console.log(`[BOOT CHECK] preCastVoDangSheets=${voDangLoadsBeforeCast.length} preCastThanPhapSheets=${thanPhapLoadsBeforeCast.length}`)
    if (voDangLoadsBeforeCast.length > 0 || thanPhapLoadsBeforeCast.length > 0) {
      throw new Error(
        `Lazy-load violation: voDang=${voDangLoadsBeforeCast.join(',')} thanPhap=${thanPhapLoadsBeforeCast.join(',')}`,
      )
    }

    // Open F9 Live Tuner overlay, set clear Noon daylight, switch to Vo Dang tab
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-skill-tab-vo_dang"]').evaluate((el) => el.click())
    await page.waitForTimeout(450)

    // 1) Nhieu Nhu Chi Kiem: slimmer 0.072m razor-fine sine-wave sword ribbon (t=245ms)
    await captureShot(page, cdp, {
      filename: 'live_w5b_01_nhieu_nhu_thin_sine.png',
      selector: '[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]',
      warmup: true, warmupMs: 650, flushSteps: 22, captureAtMs: 245,
    })

    // 2) Chan Vo That Tiet Kiem: plunging pure B&W sky light beams + B&W Taiji ground explosions (t=585ms)
    await captureShot(page, cdp, {
      filename: 'live_w5b_02_chan_vo_bw_beams_taiji.png',
      selector: '[data-testid="live-tuner-skill-vd_chan_vo_that_tiet_kiem"]',
      warmup: true, warmupMs: 1100, flushSteps: 28, captureAtMs: 585,
    })

    // 3) Thai Cuc Kiem: expanding ground Bagua ring + unmistakable crisp B&W Taiji burst explosion (t=685ms -> F2 peak arcs)
    await captureShot(page, cdp, {
      filename: 'live_w5b_03_thai_cuc_kiem_taiji_hit.png',
      selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_kiem"]',
      warmup: true, warmupMs: 950, flushSteps: 26, captureAtMs: 685,
    })

    // 4) Thai Cuc Quyen: 3 stacked horizontal Taiji rings rising LOW -> MID -> HIGH, ZERO vertical ink blob (t=740ms)
    await captureShot(page, cdp, {
      filename: 'live_w5b_04_thai_cuc_quyen_3tiers.png',
      selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_quyen"]',
      warmup: true, warmupMs: 1150, flushSteps: 28, captureAtMs: 740,
    })

    // 5) Lang Ba Vi Bo: switch to Basic & Than Phap tab, capture compact 50% (2.4m) B&W Cuu Cung Do with racing white light streams
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').evaluate((el) => el.click())
    await page.waitForTimeout(350)
    await captureShot(page, cdp, {
      filename: 'live_w5b_05_lang_ba_cuu_cung_bw_50pct.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]',
      warmup: true, warmupMs: 800, flushSteps: 24, captureAtMs: 680,
    })

    if (forbiddenLoads.length > 0) {
      throw new Error(`Retired Wave 4 sheet(s) unexpectedly requested: ${forbiddenLoads.join(', ')}`)
    }
    console.log('[OK] All 5 Wave 5B live WebGL2 captures saved cleanly with zero retired/boot-preload sheet loads.')
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(r))
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[CAPTURE FAILED]', err); process.exit(1) })
