#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 4 Vo Dang 6-Skill Redesigns
// + Global Boss Animation & Telegraph Timing Sync (1280x720):
// Saves all 8 required screenshots under test-results/wave4-vodang-animsync/:
//   1) live_vd_01_nhieu_nhu_sine.png      - Nhieu Nhu Chi Kiem mid-sine-wave vibration + "Nhieu Nhu" stamp
//   2) live_vd_01b_nhieu_nhu_snap.png     - Nhieu Nhu Chi Kiem exact snap-straight flash + impact spark
//   3) live_vd_02_mien_chuong_taiji.png   - Vo Dang Mien Chuong subtle translucent ink-white Taiji imprint flash
//   4) live_vd_03_bat_quai_single_ring.png - Bat Quai Du Than Chuong strictly 1 clean flat-ground Taiji ring
//   5) live_vd_04_chan_vo_big_dipper.png  - Chan Vo That Tiet Kiem 7 falling sky swords + Big Dipper ground lines
//   6) live_vd_05_thai_cuc_kiem_cone.png  - Thai Cuc Kiem expanding spinning ground Bagua ring + secondary Bagua impact
//   7) live_vd_06_thai_cuc_quyen_2phase.png - Thai Cuc Quyen WS sumi-e Taiji vortex / distortion push-burst + ink splashes
//   8) live_boss_anim_telegraph_sync.png  - F9 Boss Preview at exact strike contact with telegraph 100% full & VFX detonating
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
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave4-vodang-animsync')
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

async function captureSkillMulti(page, cdp, opts) {
  const flushSteps = opts.flushSteps ?? 18
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 700)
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

  let elapsedMs = 0
  for (const shot of opts.shots) {
    const deltaMs = Math.max(16, shot.captureAtMs - elapsedMs)
    const steps = Math.max(2, Math.ceil(deltaMs / 20))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: deltaMs / steps })
    elapsedMs = shot.captureAtMs
    const outPath = path.join(OUT_DIR, shot.filename)
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
    console.log(`[CAPTURED] ${outPath} (t=${shot.captureAtMs}ms)`)
  }

  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await resetPreviewOrigin(page)
  await page.waitForTimeout(100)
}

async function captureBossSyncShot(page, cdp, opts) {
  const btn = page.locator(`[data-testid="live-tuner-boss-${opts.presetId}"]`)
  const clearBtn = page.locator('[data-testid="live-tuner-boss-clear"]')
  // Warm up lazy-loaded Rig2D boss sheet + telegraph/burst flipbooks once in live RAF.
  await btn.evaluate((el) => el.click())
  await page.waitForTimeout(1400)
  await clearBtn.evaluate((el) => el.click())
  await page.waitForTimeout(200)

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(14, 60)
  })

  await btn.evaluate((el) => el.click())
  await page.waitForTimeout(30)

  const steps = Math.max(4, Math.ceil(opts.captureAtMs / 20))
  await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: opts.captureAtMs / steps })

  const outPath = path.join(OUT_DIR, opts.filename)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  console.log(`[CAPTURED] ${outPath} (boss=${opts.presetId} t=${opts.captureAtMs}ms)`)

  await page.evaluate(() => {
    window.__STEP_EXACT__(18, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await clearBtn.evaluate((el) => el.click())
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
    page.on('request', (req) => {
      if (/\/assets\/hd2d\/fx\/vd_/.test(req.url())) voDangLoadsBeforeCast.push(req.url())
    })
    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(1500)

    console.log(`[BOOT CHECK] preCastVoDangSheets=${voDangLoadsBeforeCast.length}`)
    if (voDangLoadsBeforeCast.length > 0) {
      throw new Error(`Lazy-load violation: preloaded Vo Dang sheets at boot: ${voDangLoadsBeforeCast.join(', ')}`)
    }

    // Open F9 Live Tuner overlay, set clear Noon daylight, switch to Vo Dang tab
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-skill-tab-vo_dang"]').evaluate((el) => el.click())
    await page.waitForTimeout(450)

    const nhieuNhuBtnText = await page.locator('[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]').textContent()
    console.log(`[F9 RENAME CHECK] than_mon_thap_tam_kiem label="${nhieuNhuBtnText?.trim()}"`)
    if (!nhieuNhuBtnText || !nhieuNhuBtnText.includes('Nhi\u1ec5u Nhu')) {
      throw new Error(`Expected "Nhieu Nhu" label in F9 tuner, got: ${nhieuNhuBtnText}`)
    }

    // 1 & 2) A1 Nhieu Nhu Chi Kiem: mid-sine-wave vibration + "Nhieu Nhu" stamp (t=245ms),
    //        then exact snap-straight flash + impact spark (t=360ms)!
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]',
      warmup: true, warmupMs: 650, flushSteps: 20,
      shots: [
        { filename: 'live_vd_01_nhieu_nhu_sine.png', captureAtMs: 245 },
        { filename: 'live_vd_01b_nhieu_nhu_snap.png', captureAtMs: 360 },
      ],
    })

    // 3) A2 Vo Dang Mien Chuong: subtle translucent ink-white Taiji imprint flash on hit (t=325ms)
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-vo_dang_mien_chuong"]',
      warmup: true, warmupMs: 650, flushSteps: 20,
      shots: [{ filename: 'live_vd_02_mien_chuong_taiji.png', captureAtMs: 325 }],
    })

    // 4) A3 Bat Quai Du Than Chuong: strictly 1 clean flat-ground Taiji ring under target feet (t=185ms)
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-vd_bat_quai_du_than_chuong"]',
      warmup: true, warmupMs: 650, flushSteps: 20,
      shots: [{ filename: 'live_vd_03_bat_quai_single_ring.png', captureAtMs: 185 }],
    })

    // 5) A4 Chan Vo That Tiet Kiem: 7 falling sky swords + Big Dipper star-connecting ground lines (t=565ms)
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-vd_chan_vo_that_tiet_kiem"]',
      warmup: true, warmupMs: 1100, flushSteps: 26,
      shots: [{ filename: 'live_vd_04_chan_vo_big_dipper.png', captureAtMs: 565 }],
    })

    // 6) A5 Thai Cuc Kiem: expanding spinning ground Bagua ring + secondary Bagua impact
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_kiem"]',
      warmup: true, warmupMs: 950, flushSteps: 24,
      shots: [{ filename: 'live_vd_05_thai_cuc_kiem_cone.png', captureAtMs: 620 }],
    })

    // 7) A6 Thai Cuc Quyen: WS sumi-e Taiji vortex -> distortion push-burst + ink splashes (t=460ms)
    await captureSkillMulti(page, cdp, {
      selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_quyen"]',
      warmup: true, warmupMs: 900, flushSteps: 24,
      shots: [{ filename: 'live_vd_06_thai_cuc_quyen_2phase.png', captureAtMs: 460 }],
    })

    // 8) Part B Boss Preview: exact strike-frame contact with telegraph 100% full & VFX detonating simultaneously!
    await page.locator('[data-testid="live-tuner-skill-tab-boss"]').evaluate((el) => el.click())
    await page.waitForTimeout(300)
    await captureBossSyncShot(page, cdp, {
      presetId: 'circle_aoe',
      filename: 'live_boss_anim_telegraph_sync.png',
      captureAtMs: 1060,
    })

    console.log('[DONE] All 8 Wave 4 live WebGL2 captures saved cleanly.')
  } finally {
    if (browser) await browser.close().catch(() => {})
    server.close()
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[CAPTURE FAILED]', err)
    process.exit(1)
  })
