#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 3 Thieu Lam 9-Skill Redesigns + F9 Split (1280x720):
// Saves all 9 required screenshots under test-results/wave3-thieu-lam/:
//   1) live_tl_01_phuc_ma_dao.png      - pixelized Co Long saber cleaving forward
//   2) live_tl_02_la_han_van_tu.png    - 1 crisp punch shockwave + glowing golden Van Tu imprint on target
//   3) live_tl_03_vi_da_vertical.png   - pixelized Co Long staff slamming straight down vertically
//   4) live_tl_04_thien_truc_f9_split.png - delayed blade-qi wave + F9 Live Tuner split row & VI desc card
//   5) live_tl_05_dai_luc_sky_palm.png - fiery golden sky palm plunging onto target with trailing ghosts
//   6) live_tl_06_phong_ma_3staffs.png - 3 upright Co Long staffs toppling sequentially around target
//   7) live_tl_07_tam_gioi_buddha.png  - anchored Kim Than Ban Than Thuy Mac Buddha phantom + angled slash/wave
//   8) live_tl_08_ban_nhuoc_7palms.png - Buddha phantom overhead + 7 varied-size falling golden palms
//   9) live_tl_09_phuc_ma_18_spin.png  - spinning hero + sleek hollow Vo Anh Con Toan Phong + staff ghosts + Sanskrit ring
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
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave3-thieu-lam')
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
  const flushSteps = opts.flushSteps ?? 18
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 600)
    await resetPreviewOrigin(page)
    await page.waitForTimeout(80)
  }

  await page.evaluate(({ nFlush, keepOverlay }) => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = keepOverlay ? '1' : '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(nFlush, 95)
  }, { nFlush: flushSteps, keepOverlay: Boolean(opts.keepOverlayVisible) })

  await page.locator(opts.selector).evaluate((el) => el.click())
  await page.waitForTimeout(30)

  const steps = Math.max(2, Math.ceil(opts.captureAtMs / 22))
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
  await page.waitForTimeout(100)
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
    const thieuLamLoadsBeforeCast = []
    page.on('request', (req) => {
      if (/\/assets\/hd2d\/fx\/tl_/.test(req.url())) thieuLamLoadsBeforeCast.push(req.url())
    })
    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(1500)

    console.log(`[BOOT CHECK] preCastThieuLamSheets=${thieuLamLoadsBeforeCast.length}`)
    if (thieuLamLoadsBeforeCast.length > 0) {
      throw new Error(`Lazy-load violation: preloaded Thieu Lam sheets at boot: ${thieuLamLoadsBeforeCast.join(', ')}`)
    }

    // Open F9 Live Tuner overlay & set clear Noon daylight
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-skill-tab-thieu_lam"]').evaluate((el) => el.click())
    await page.waitForTimeout(450)

    // Verify F9 Split buttons & VI Description Card exist cleanly
    const splitTexts = await page.evaluate(() => ({
      full: document.querySelector('[data-testid="live-tuner-skill-cast-auto"]')?.textContent?.trim(),
      skillOnly: document.querySelector('[data-testid="live-tuner-skill-cast-skill-only"]')?.textContent?.trim(),
      impactOnly: document.querySelector('[data-testid="live-tuner-skill-cast-impact-only"]')?.textContent?.trim(),
      desc: document.querySelector('[data-testid="live-tuner-skill-desc"]')?.textContent?.trim(),
    }))
    console.log('[F9 UI CHECK]', JSON.stringify(splitTexts))

    // 1) Phuc Ma Dao: pixelized Co Long saber cleaving forward
    await captureShot(page, cdp, {
      filename: 'live_tl_01_phuc_ma_dao.png',
      selector: '[data-testid="live-tuner-skill-tl_phuc_ma_dao"]',
      warmup: true, warmupMs: 520, flushSteps: 18, captureAtMs: 205,
    })

    // 2) La Han Phuc Ho Quyen: 1 crisp punch shockwave + glowing golden Van Tu imprint on target
    await captureShot(page, cdp, {
      filename: 'live_tl_02_la_han_van_tu.png',
      selector: '[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]',
      warmup: true, warmupMs: 550, flushSteps: 18, captureAtMs: 260,
    })

    // 3) Vi Da Tao Duong: pixelized Co Long staff smashing straight down vertically
    await captureShot(page, cdp, {
      filename: 'live_tl_03_vi_da_vertical.png',
      selector: '[data-testid="live-tuner-skill-vi_da_tao_duong"]',
      warmup: true, warmupMs: 520, flushSteps: 18, captureAtMs: 220,
    })

    // 4) Thien Truc Tuyet Dao: delayed blade-qi wave soaring forward + F9 Live Tuner split row & VI description card visible!
    await captureShot(page, cdp, {
      filename: 'live_tl_04_thien_truc_f9_split.png',
      selector: '[data-testid="live-tuner-skill-tl_thien_truc_tuyet_dao"]',
      warmup: true, warmupMs: 650, flushSteps: 20, captureAtMs: 345, keepOverlayVisible: true,
    })

    // 5) Dai Luc Kim Cang Chuong: falling golden sky palm plunging onto target with trailing ghosts
    await captureShot(page, cdp, {
      filename: 'live_tl_05_dai_luc_sky_palm.png',
      selector: '[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]',
      warmup: true, warmupMs: 600, flushSteps: 20, captureAtMs: 225,
    })

    // 6) Phong Ma Toan Truong: 3 upright Co Long staffs toppling sequentially around target
    await captureShot(page, cdp, {
      filename: 'live_tl_06_phong_ma_3staffs.png',
      selector: '[data-testid="live-tuner-skill-phong_ma_toan_truong"]',
      warmup: true, warmupMs: 650, flushSteps: 20, captureAtMs: 315,
    })

    // 7) Tam Gioi Quy Thien: anchored Kim Than Ban Than Thuy Mac Buddha phantom + angled slash & blade-qi wave
    await captureShot(page, cdp, {
      filename: 'live_tl_07_tam_gioi_buddha.png',
      selector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]',
      warmup: true, warmupMs: 750, flushSteps: 24, captureAtMs: 365,
    })

    // 8) La Han Ban Nhuoc Chuong (Climax 7-palm Xuat Gia preview): Buddha phantom overhead + 7 varied-size palms
    await captureShot(page, cdp, {
      filename: 'live_tl_08_ban_nhuoc_7palms.png',
      selector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]',
      warmup: true, warmupMs: 950, flushSteps: 26, captureAtMs: 640,
    })

    // 9) Phuc Ma Thap Bat Con: spinning hero + sleek hollow Vo Anh Con Toan Phong + staff ghosts + Sanskrit ring
    await captureShot(page, cdp, {
      filename: 'live_tl_09_phuc_ma_18_spin.png',
      selector: '[data-testid="live-tuner-skill-thieu_lam_phuc_ma_thap_bat_con"]',
      warmup: true, warmupMs: 650, flushSteps: 28, captureAtMs: 420,
    })

    // 10) Live F9 Split Button Proof: click 'Hieu Ung Chieu' (skill_only) on Dai Luc Kim Cang Chuong -> sky palm ONLY, ZERO crater!
    await page.locator('[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]').evaluate((el) => el.click())
    await page.waitForTimeout(120)
    await captureShot(page, cdp, {
      filename: 'live_f9_skill_only_dai_luc.png',
      selector: '[data-testid="live-tuner-skill-cast-skill-only"]',
      warmup: false, flushSteps: 22, captureAtMs: 215, keepOverlayVisible: true,
    })

    // 11) Live F9 Split Button Proof: click 'Hieu Ung Trung' (impact_only) on La Han Phuc Ho Quyen -> idle hero + golden Van Tu ONLY!
    await page.locator('[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]').evaluate((el) => el.click())
    await page.waitForTimeout(120)
    await captureShot(page, cdp, {
      filename: 'live_f9_impact_only_la_han.png',
      selector: '[data-testid="live-tuner-skill-cast-impact-only"]',
      warmup: false, flushSteps: 22, captureAtMs: 140, keepOverlayVisible: true,
    })

    console.log('[OK] Captured all 9 Wave 3 Thieu Lam + 2 live F9 split WebGL2 screenshots.')
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(r))
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[CAPTURE FAILED]', err); process.exit(1) })
