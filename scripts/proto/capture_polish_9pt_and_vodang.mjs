#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for all 9 Track A polish items
// plus all 5 Track B Vo Dang & Du Tien Dao fishing alignment items (1280x720).
// Saves screenshots under test-results/polish-all-14/ and checks zero page/console errors
// and zero boot preloads for non-starter auras and combat flipbooks.

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const ONLY_FIXES = process.argv.includes('--only=fixes')
const ONLY_SHAOLIN4 = process.argv.includes('--only=shaolin4')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', ONLY_SHAOLIN4 ? 'shaolin-4pt' : 'polish-all-14')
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
    // probe cache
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

async function saveShot(cdp, filename) {
  const outPath = path.join(OUT_DIR, filename)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  console.log(`[CAPTURED] ${outPath}`)
}

async function captureSkillShot(page, cdp, opts) {
  const flushSteps = opts.flushSteps ?? 18
  if (opts.warmup) {
    await page.locator(opts.selector).evaluate((el) => el.click())
    await page.waitForTimeout(opts.warmupMs ?? 700)
    await resetPreviewOrigin(page)
    await page.waitForTimeout(80)
  }

  await page.evaluate(({ nFlush }) => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(nFlush, 95)
  }, { nFlush: flushSteps })

  await page.locator(opts.selector).evaluate((el) => el.click())
  await page.waitForTimeout(100)

  const checkpoints = opts.checkpoints ?? [{ filename: opts.filename, captureAtMs: opts.captureAtMs }]
  let elapsedMs = 0
  for (const cp of checkpoints) {
    const deltaMs = Math.max(20, cp.captureAtMs - elapsedMs)
    const steps = Math.max(2, Math.ceil(deltaMs / 20))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: steps, ms: deltaMs / steps })
    elapsedMs += deltaMs
    await saveShot(cdp, cp.filename)
  }

  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await resetPreviewOrigin(page)
  await page.waitForTimeout(100)
}

async function captureCleanFrame(page, cdp, filename, steps = 16, stepMs = 35) {
  await page.evaluate(({ n, ms }) => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(n, ms)
  }, { n: steps, ms: stepMs })
  await saveShot(cdp, filename)
  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(`dist/index.html missing at ${DIST_DIR}`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const { server, url } = await startStaticDistServer(DIST_DIR)
  const executablePath = resolveChromiumExecutable()
  let browser = null

  const pageErrors = []
  const consoleErrors = []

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
    page.on('pageerror', (err) => pageErrors.push(err?.message ?? String(err)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const bootAssetViolations = []
    const loadedUrls = new Set()
    page.on('request', (req) => {
      const reqUrl = req.url()
      if (/\/assets\/hd2d\/auras\/aura_/.test(reqUrl) && !reqUrl.includes('aura_co_ban_noi_cong.webp')) {
        bootAssetViolations.push(reqUrl)
      }
      if (/\/assets\/hd2d\/fx\/(tl_|vd_|gh_|tp_)/.test(reqUrl)) {
        bootAssetViolations.push(reqUrl)
      }
    })
    page.on('response', (res) => {
      if (res.status() >= 200 && res.status() < 400) loadedUrls.add(res.url())
    })

    const waitUrl = async (substr, timeoutMs = 12_000) => {
      const end = Date.now() + timeoutMs
      while (Date.now() < end) {
        for (const u of loadedUrls) {
          if (u.includes(substr)) return true
        }
        await page.waitForTimeout(80)
      }
      return false
    }

    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      window.__SET_MANUAL_RAF__(true)
      window.__STEP_EXACT__(45, 45)
      window.__SET_MANUAL_RAF__(false)
    })
    await page.waitForTimeout(450)

    console.log(`[BOOT CHECK] bootAssetViolations=${bootAssetViolations.length}`)
    if (bootAssetViolations.length > 0) {
      throw new Error(`Lazy-load boot violation: ${bootAssetViolations.join(', ')}`)
    }

    // Open F9 Live Tuner & set Noon + Clear daylight
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.waitForTimeout(450)

    if (!ONLY_SHAOLIN4) {
      // --- Track A #1: Bac Minh Solo vs Bac Minh x Lang Ba Fused + zero persistent Lang Ba circle ---
      await page.locator('[data-testid="live-tuner-aura-giang_ho_bac_minh_than_cong"]').evaluate((el) => el.click())
      await page.evaluate(() => {
        window.__SET_MANUAL_RAF__(true)
        window.__STEP_EXACT__(12, 40)
        window.__SET_MANUAL_RAF__(false)
      })
      await waitUrl('aura_giang_ho_bac_minh_than_cong.webp')
      await page.waitForTimeout(1200)
      await captureCleanFrame(page, cdp, '01a_bac_minh_solo.png', 20, 40)

      if (!ONLY_FIXES) {
        await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').evaluate((el) => el.click())
        await page.waitForTimeout(200)
        await page.locator('[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]').evaluate((el) => el.click())
        await waitUrl('aura_giang_ho_bac_minh_fusion.webp')
        await page.waitForTimeout(700)
        await captureCleanFrame(page, cdp, '01b_bac_minh_lang_ba_fused.png', 18, 35)
        // Toggle Lang Ba OFF & turn aura OFF before capturing combat skills
        await page.locator('[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]').evaluate((el) => el.click())
      }
      await page.locator('[data-testid="live-tuner-aura-off"]').evaluate((el) => el.click())
      await page.waitForTimeout(250)

      if (!ONLY_FIXES) {
        // --- Track A #2: Bich Hai Trieu Sinh Khuc Wave Projectile & 3rd-Cast Blossom Splash ---
        await page.locator('[data-testid="live-tuner-skill-tab-giang_ho"]').evaluate((el) => el.click())
        await page.waitForTimeout(250)
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-skill_gh_bich_hai_trieu_sinh_khuc"]',
          warmup: true, warmupMs: 850, flushSteps: 22,
          checkpoints: [
            { filename: '02a_bich_hai_wave_proj.png', captureAtMs: 410 },
          ],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-climax-skill_gh_bich_hai_trieu_sinh_khuc"]',
          warmup: true, warmupMs: 900, flushSteps: 22,
          checkpoints: [
            { filename: '02b_bich_hai_3rd_blossom.png', captureAtMs: 560 },
          ],
        })
      }
    }

    // --- Track A #3..9: Thieu Lam Skills ---
    await page.locator('[data-testid="live-tuner-skill-tab-thieu_lam"]').evaluate((el) => el.click())
    await page.waitForTimeout(250)
    if (ONLY_SHAOLIN4) {
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-vi_da_tao_duong"]',
        warmup: true, warmupMs: 550, flushSteps: 18,
        checkpoints: [{ filename: '04_vi_da_colong3d_padded.png', captureAtMs: 280 }],
      })
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]',
        warmup: true, warmupMs: 750, flushSteps: 48,
        checkpoints: [
          { filename: '05a_dai_luc_transparent_air_palm.png', captureAtMs: 340 },
          { filename: '05b_dai_luc_ground_slam_touchdown.png', captureAtMs: 495 },
          { filename: '05c_dai_luc_handprint_linger_2s.png', captureAtMs: 2250 },
        ],
      })
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]',
        warmup: true, warmupMs: 850, flushSteps: 42,
        checkpoints: [
          { filename: '07a_tam_gioi_2d_hex_waves.png', captureAtMs: 195 },
          { filename: '07b_tam_gioi_pixelfx_plasma_burst.png', captureAtMs: 445 },
        ],
      })
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]',
        warmup: true, warmupMs: 1050, flushSteps: 52,
        checkpoints: [{ filename: '08_ban_nhuoc_air_palms_imprints.png', captureAtMs: 920 }],
      })
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-thieu_lam_phuc_ma_thap_bat_con"]',
        warmup: true, warmupMs: 700, flushSteps: 50,
        checkpoints: [{ filename: '09_phuc_ma_18_double_cyclone.png', captureAtMs: 430 }],
      })
    } else {
      if (!ONLY_FIXES) {
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-la_han_phuc_ho_quyen"]',
          warmup: true, warmupMs: 550, flushSteps: 18,
          checkpoints: [{ filename: '03_la_han_spinning_van_tu.png', captureAtMs: 310 }],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-vi_da_tao_duong"]',
          warmup: true, warmupMs: 550, flushSteps: 18,
          checkpoints: [{ filename: '04_vi_da_unclipped_staff.png', captureAtMs: 280 }],
        })
      }
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-dai_luc_kim_cang_chuong"]',
        warmup: true, warmupMs: 750, flushSteps: 48,
        checkpoints: ONLY_FIXES
          ? [{ filename: '05b_dai_luc_touchdown_crater.png', captureAtMs: 505 }]
          : [
              { filename: '05a_dai_luc_plunge_afterimages.png', captureAtMs: 325 },
              { filename: '05b_dai_luc_touchdown_crater.png', captureAtMs: 505 },
            ],
      })
      if (!ONLY_FIXES) {
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-phong_ma_toan_truong"]',
          warmup: true, warmupMs: 700, flushSteps: 46,
          checkpoints: [{ filename: '06_phong_ma_3_staffs_impact.png', captureAtMs: 400 }],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-tl_tam_gioi_quy_thien"]',
          warmup: true, warmupMs: 850, flushSteps: 22,
          checkpoints: [
            { filename: '07a_tam_gioi_phap_tuong_6_waves.png', captureAtMs: 200 },
            { filename: '07b_tam_gioi_convergence_burst.png', captureAtMs: 360 },
          ],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-climax-thieu_lam_ban_nhuoc_chuong"]',
          warmup: true, warmupMs: 1050, flushSteps: 52,
          checkpoints: [{ filename: '08_ban_nhuoc_hero_phap_tuong_palms.png', captureAtMs: 620 }],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-thieu_lam_phuc_ma_thap_bat_con"]',
          warmup: true, warmupMs: 700, flushSteps: 50,
          checkpoints: [{ filename: '09_phuc_ma_18_spin_qt192.png', captureAtMs: 430 }],
        })
      }
    }

    if (!ONLY_SHAOLIN4) {
      // --- Track B #1..4: Vo Dang Skills ---
      await page.locator('[data-testid="live-tuner-skill-tab-vo_dang"]').evaluate((el) => el.click())
      await page.waitForTimeout(250)
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]',
        warmup: true, warmupMs: 600, flushSteps: 18,
        checkpoints: [{ filename: '10a_nhieu_nhu_slant_1.png', captureAtMs: 245 }],
      })
      await captureSkillShot(page, cdp, {
        selector: '[data-testid="live-tuner-skill-than_mon_thap_tam_kiem"]',
        warmup: false, flushSteps: 20,
        checkpoints: [{ filename: '10b_nhieu_nhu_slant_2.png', captureAtMs: 245 }],
      })
      if (!ONLY_FIXES) {
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-climax-vd_chan_vo_that_tiet_kiem"]',
          warmup: true, warmupMs: 1050, flushSteps: 24,
          checkpoints: [
            { filename: '11a_chan_vo_thin_beams_midflight.png', captureAtMs: 220 },
            { filename: '11b_chan_vo_touchdown_7th_bagua.png', captureAtMs: 820 },
          ],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_kiem"]',
          warmup: true, warmupMs: 950, flushSteps: 22,
          checkpoints: [
            { filename: '12a_thai_cuc_kiem_counter_t1.png', captureAtMs: 420 },
            { filename: '12b_thai_cuc_kiem_counter_t2.png', captureAtMs: 540 },
            { filename: '12c_thai_cuc_kiem_summoned_beam.png', captureAtMs: 760 },
          ],
        })
        await captureSkillShot(page, cdp, {
          selector: '[data-testid="live-tuner-skill-vo_dang_thai_cuc_quyen"]',
          warmup: true, warmupMs: 950, flushSteps: 24,
          checkpoints: [{ filename: '13_thai_cuc_quyen_smooth_circles.png', captureAtMs: 690 }],
        })
      }

      // --- Track B #5: Du Tien Dao Fishing Stand Alignment on FishingLedge_WestBank ---
      const quickFishBtn = page.locator('[data-testid="btn-quick-walk-art_cau_ca"]')
      if ((await quickFishBtn.count()) === 0) {
        await page.locator('[data-testid="live-tuner-teleport-tieu_vien_gia_vien"]').evaluate((el) => el.click())
        await page.waitForTimeout(1500)
        await page.locator('.wuxia-status[data-ready="true"]').waitFor({ state: 'attached', timeout: 30_000 })
      }
      await page.locator('[data-testid="live-tuner-close"]').evaluate((el) => el.click())
      await page.waitForTimeout(200)
      await quickFishBtn.waitFor({ state: 'visible', timeout: 15_000 })
      await quickFishBtn.evaluate((el) => el.click())
      const castFishBtn = page.locator('[data-testid="btn-cast-fishing-line"]')
      await page.evaluate(() => window.__SET_MANUAL_RAF__(true))
      for (let i = 0; i < 25; i += 1) {
        if (await castFishBtn.isVisible().catch(() => false)) break
        await page.evaluate(() => window.__STEP_EXACT__(16, 45))
        await page.waitForTimeout(30)
      }
      await castFishBtn.waitFor({ state: 'visible', timeout: 10_000 })
      await castFishBtn.evaluate((el) => el.click())
      await page.evaluate(() => window.__STEP_EXACT__(48, 50))
      await page.waitForTimeout(60)
      await saveShot(cdp, '14_du_tien_dao_fishing_dock.png')
      await page.evaluate(() => window.__SET_MANUAL_RAF__(false))
    }

    if (pageErrors.length > 0 || consoleErrors.length > 0) {
      throw new Error(`Runtime errors detected! pageErrors=${JSON.stringify(pageErrors)}, consoleErrors=${JSON.stringify(consoleErrors)}`)
    }
    const shotCount = ONLY_SHAOLIN4 ? 8 : ONLY_FIXES ? 5 : 21
    console.log(`[OK] Captured all ${shotCount} live WebGL2 screenshots with 0 pageErrors & 0 consoleErrors.`)
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(r))
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[CAPTURE FAILED]', err); process.exit(1) })
