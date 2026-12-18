#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 2B Giang Ho 5-Skill Upgrades (1280x720):
// Saves all 5 required screenshots under test-results/wave2b-giang-ho/:
//   1) live_gh_ngu_phong_tornado.png     - swirling jade-white wind-vortex blade tornado grounded at 1.02m
//   2) live_gh_huyen_am_arcane_notes.png - 3 curving pixel musical notes mid-arc toward target
//   3) live_gh_that_luat_7rays.png       - 7 MP-scaled piercing sonic blade-rays fanned out
//   4) live_gh_bao_vu_frozen_orb.png     - spinning gilded-silver Frozen Orb emitting 360-deg needle rings
//   5) live_gh_bich_hai_wave_crash.png   - curling crashing jade-teal ocean wave slamming into target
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
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave2b-giang-ho')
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
  const flushSteps = opts.flushSteps ?? 15
  // Warm up lazy sheets in live RAF once, then flush deterministic sim time (95ms/step) so zero warmup or prior VFX bleed into the shot.
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 450)
    await resetPreviewOrigin(page)
    await page.waitForTimeout(60)
  }

  await page.evaluate((nFlush) => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(nFlush, 95)
  }, flushSteps)

  await page.locator(opts.selector).evaluate((el) => el.click())
  await page.waitForTimeout(25)

  const steps = Math.max(2, Math.ceil(opts.captureAtMs / 25))
  await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: opts.captureAtMs / steps })

  const outPath = path.join(OUT_DIR, opts.filename)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  console.log(`[CAPTURED] ${outPath}`)

  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await resetPreviewOrigin(page)
  await page.waitForTimeout(80)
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
    const giangHoLoadsBeforeCast = []
    page.on('request', (req) => {
      if (/\/assets\/hd2d\/fx\/gh_/.test(req.url())) giangHoLoadsBeforeCast.push(req.url())
    })
    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(1500)

    console.log(`[BOOT CHECK] preCastGiangHoSheets=${giangHoLoadsBeforeCast.length}`)
    if (giangHoLoadsBeforeCast.length > 0) {
      throw new Error(`Lazy-load violation: preloaded Giang Ho sheets at boot: ${giangHoLoadsBeforeCast.join(', ')}`)
    }

    // Open F9 Live Tuner overlay & set clear Noon daylight for crisp visual inspection
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-skill-tab-giang_ho"]').evaluate((el) => el.click())
    await page.waitForTimeout(500)

    // 1) Ngu Phong Kiem Quyet: swirling jade-white wind-vortex blade tornado grounded at 1.02m
    await captureShot(page, cdp, {
      filename: 'live_gh_ngu_phong_tornado.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_ngu_phong_kiem_quyet"]',
      warmup: true,
      warmupMs: 450,
      flushSteps: 14,
      captureAtMs: 215,
    })

    // 2) Huyen Am Cam Phap: 3 curving pixel musical notes mid-arc toward target
    await captureShot(page, cdp, {
      filename: 'live_gh_huyen_am_arcane_notes.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_huyen_am_tieu_phap"]',
      warmup: true,
      warmupMs: 450,
      flushSteps: 16,
      captureAtMs: 185,
    })

    // 3) That Luat Doan Hon Tieu: 7 MP-scaled piercing sonic blade-rays fanned out
    await captureShot(page, cdp, {
      filename: 'live_gh_that_luat_7rays.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_that_luat_doan_hon_tieu"]',
      warmup: true,
      warmupMs: 450,
      flushSteps: 16,
      captureAtMs: 235,
    })

    // 4) Bao Vu Le Hoa Cham: spinning gilded-silver Frozen Orb mid-flight emitting 360-deg needle ring
    await captureShot(page, cdp, {
      filename: 'live_gh_bao_vu_frozen_orb.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_bao_vu_le_hoa_cham"]',
      warmup: true,
      warmupMs: 550,
      flushSteps: 26,
      captureAtMs: 315,
    })

    // 5) Bich Hai Trieu Sinh Khuc: curling crashing jade-teal ocean wave slamming into target
    await captureShot(page, cdp, {
      filename: 'live_gh_bich_hai_wave_crash.png',
      selector: '[data-testid="live-tuner-skill-skill_gh_bich_hai_trieu_sinh_khuc"]',
      warmup: true,
      warmupMs: 450,
      flushSteps: 26,
      captureAtMs: 215,
    })

    console.log('[OK] All 5 Wave 2B live WebGL2 QA screenshots captured cleanly.')
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    server.close()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[WAVE 2B CAPTURE FAILED]', err)
    process.exit(1)
  })
