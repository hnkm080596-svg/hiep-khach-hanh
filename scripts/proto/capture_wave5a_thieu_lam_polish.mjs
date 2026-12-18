#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 5A Thieu Lam Polish + Basic Con Fix (1280x720):
// Saves all 8 required screenshots under test-results/wave5a-thieu-lam-polish/:
//   1) live_w5a_01_la_han_van_tu_only.png       - pure golden Van Tu burst, ZERO oval ring
//   2) live_w5a_02_thien_truc_impact_wave.png   - saber wave emerging from forward slash impact point
//   3) live_w5a_03_dai_luc_flat_down_palm.png   - sleek fiery-gold flat downward palm plunging onto target
//   4) live_w5a_04_phong_ma_triangle.png        - 3 true-3D staffs in equilateral triangle converging on center
//   5) live_w5a_05_tam_gioi_buddha_forward.png  - Song-Ming Temple Buddha + forward-aimed slashes & wave
//   6) live_w5a_06_ban_nhuoc_buddha_flat_palms.png - pressing Song-Ming Buddha + flat downward 7 palms
//   7) live_w5a_07_phuc_ma_18_qt192_spin.png    - real QT192 spin_attack hero + outer staff ghosts + Sanskrit ring
//   8) live_w5a_08_basic_con_flat_ground.png    - Basic Con staff resting dead-flat on ground inside shockring

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave5a-thieu-lam-polish')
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

  const steps = Math.max(2, Math.ceil(opts.captureAtMs / 20))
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

    // 1) La Han Phuc Ho Quyen: ONLY golden Van Tu explosion, ZERO oval ring
    await captureShot(page, cdp, {
      filename: 'live_w5a_01_la_han_van_tu_only.png',
      selector: '[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]',
      warmup: true, warmupMs: 550, flushSteps: 18, captureAtMs: 265,
    })

    // 2) Thien Truc Tuyet Dao: saber wave launching clearly from forward slash impact point (not hero feet)
    await captureShot(page, cdp, {
      filename: 'live_w5a_02_thien_truc_impact_wave.png',
      selector: '[data-testid="live-tuner-skill-tl_thien_truc_tuyet_dao"]',
      warmup: true, warmupMs: 700, flushSteps: 20, captureAtMs: 265,
    })

    // 3) Dai Luc Kim Cang Chuong: fiery-gold palm lying FLAT downward plunging onto target
    await captureShot(page, cdp, {
      filename: 'live_w5a_03_dai_luc_flat_down_palm.png',
      selector: '[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]',
      warmup: true, warmupMs: 650, flushSteps: 20, captureAtMs: 235,
    })

    // 4) Phong Ma Toan Truong: 3 true-3D staffs at equilateral triangle vertices converging on exact center
    await captureShot(page, cdp, {
      filename: 'live_w5a_04_phong_ma_triangle.png',
      selector: '[data-testid="live-tuner-skill-phong_ma_toan_truong"]',
      warmup: true, warmupMs: 650, flushSteps: 20, captureAtMs: 350,
    })

    // 5) Tam Gioi Quy Thien: dignified Song-Ming Temple Buddha + forward-aimed slashes & impact-launched wave
    await captureShot(page, cdp, {
      filename: 'live_w5a_05_tam_gioi_buddha_forward.png',
      selector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]',
      warmup: true, warmupMs: 750, flushSteps: 24, captureAtMs: 365,
    })

    // 6) Ban Nhuoc Chuong (Climax 7-palm): dignified pressing Song-Ming Buddha + varied flat downward palms
    await captureShot(page, cdp, {
      filename: 'live_w5a_06_ban_nhuoc_buddha_flat_palms.png',
      selector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]',
      warmup: true, warmupMs: 950, flushSteps: 26, captureAtMs: 600,
    })

    // 7) Phuc Ma Thap Bat Con: Hero playing real QT192 spin_attack + outer staff ghosts + thin Sanskrit ring
    await captureShot(page, cdp, {
      filename: 'live_w5a_07_phuc_ma_18_qt192_spin.png',
      selector: '[data-testid="live-tuner-skill-thieu_lam_phuc_ma_thap_bat_con"]',
      warmup: true, warmupMs: 650, flushSteps: 28, captureAtMs: 420,
    })

    // 8) Basic Con Phap: switch tab to Basic & Than Phap, capture staff lying dead-flat on ground inside shockring
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').evaluate((el) => el.click())
    await page.waitForTimeout(300)
    await captureShot(page, cdp, {
      filename: 'live_w5a_08_basic_con_flat_ground.png',
      selector: '[data-testid="live-tuner-skill-skill_basic_con_phap"]',
      warmup: true, warmupMs: 550, flushSteps: 22, captureAtMs: 255,
    })

    console.log('[OK] Captured all 8 Wave 5A live WebGL2 screenshots.')
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(r))
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[CAPTURE FAILED]', err); process.exit(1) })
