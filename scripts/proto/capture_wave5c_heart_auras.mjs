#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Wave 5C (1280x720):
// 1) Verifies zero boot preload for non-equipped auras & Than Phap sheets.
// 2) Captures ALL 15 Heart Method Auras around the Hero in Du Tien Dao via F9 Live Tuner
//    and packs a labeled 5x3 live WebGL2 montage:
//      test-results/wave5c-heart-auras/live_w5c_15_auras_montage.png
// 3) Captures full 1280x720 live WebGL2 screenshots:
//      test-results/wave5c-heart-auras/live_w5c_bac_minh_alone.png
//      test-results/wave5c-heart-auras/live_w5c_bac_minh_x_lang_ba_fused.png

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = path.join(REPO_ROOT, 'test-results', 'wave5c-heart-auras')
const require = createRequire(path.join(REPO_ROOT, 'package.json'))
const { chromium } = require('playwright')

const ORDERED_15_AURAS = [
  { id: 'co_ban_noi_cong', label: '01. T1 Co Ban Noi Cong' },
  { id: 'thieu_lam_thien_tong_van_thu', label: '02. T2 Thien Tong Van Thu' },
  { id: 'vo_dang_noi_dan_tam_phap', label: '03. T2 Thieu Duong Noi Dan' },
  { id: 'giang_ho_huyen_am_tam_phap', label: '04. T3 Huyen Am Tam Phap' },
  { id: 'giang_ho_thien_nhan_quyet', label: '05. T3 Thien Nhan Quyet' },
  { id: 'giang_ho_van_doc_chan_kinh', label: '06. T3 Van Doc Chan Kinh' },
  { id: 'thieu_lam_kim_chung_trao', label: '07. T3 Kim Chung Trao' },
  { id: 'vo_dang_cuu_duong_cong', label: '08. T3 Vo Dang Cuu Duong' },
  { id: 'giang_ho_than_chieu_cong', label: '09. T4 Than Chieu Kinh' },
  { id: 'thieu_lam_cuu_duong_cong', label: '10. T4 Thieu Lam Cuu Duong' },
  { id: 'vo_dang_thai_cuc_than_cong', label: '11. T4 Thai Cuc Than Cong' },
  { id: 'giang_ho_bac_minh_than_cong', label: '12. T5 Bac Minh Than Cong' },
  { id: 'giang_ho_thai_huyen_than_cong', label: '13. T5 Thai Huyen Kinh' },
  { id: 'thieu_lam_dich_can_kinh', label: '14. T5 Dich Can Kinh' },
  { id: 'vo_dang_thuan_duong_vo_cuc', label: '15. T5 Thuan Duong Vo Cuc' },
]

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
          try { cb(virtualTs) } catch { /* ignore teardown */ }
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

async function captureCleanFrame(page, cdp, outPath, stepCount = 16, stepMs = 35) {
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
  })
  await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: stepCount, ms: stepMs })
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'))
  await page.evaluate(() => {
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error(`dist/index.html missing at ${DIST_DIR}; run npm run build-only first.`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hkh-w5c-live-'))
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

    const nonStarterAuraLoads = []
    const thanPhapLoads = []
    const loadedAuraIds = new Set()
    let langBaSheetLoaded = false
    page.on('request', (req) => {
      const reqUrl = req.url()
      if (/\/assets\/hd2d\/auras\/aura_/.test(reqUrl) && !reqUrl.includes('aura_co_ban_noi_cong.webp')) {
        nonStarterAuraLoads.push(reqUrl)
      }
      if (/\/assets\/hd2d\/fx\/tp_/.test(reqUrl)) thanPhapLoads.push(reqUrl)
    })
    page.on('response', (res) => {
      const resUrl = res.url()
      const m = resUrl.match(/\/assets\/hd2d\/auras\/aura_([a-z0-9_]+)\.webp/)
      if (m && res.status() >= 200 && res.status() < 400) loadedAuraIds.add(m[1])
      if (resUrl.includes('tp_lang_ba_cuu_cung') && res.status() >= 200 && res.status() < 400) {
        langBaSheetLoaded = true
      }
    })

    const waitForCondition = async (pred, timeoutMs = 10_000) => {
      const deadline = Date.now() + timeoutMs
      while (!pred() && Date.now() < deadline) {
        await page.waitForTimeout(80)
      }
    }

    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)
    // Deterministically advance ~2.0s of virtual game time so hero login dissolve finishes cleanly
    // before checking boot requests and capturing tile 01 (T1 Co Ban Noi Cong).
    await page.waitForTimeout(600)
    await page.evaluate(() => {
      window.__SET_MANUAL_RAF__(true)
      window.__STEP_EXACT__(45, 45)
      window.__SET_MANUAL_RAF__(false)
    })
    await page.waitForTimeout(450)

    console.log(`[BOOT CHECK] nonStarterAuraLoads=${nonStarterAuraLoads.length} preCastThanPhap=${thanPhapLoads.length}`)
    if (nonStarterAuraLoads.length > 0 || thanPhapLoads.length > 0) {
      throw new Error(`Lazy-load violation on boot: auras=${nonStarterAuraLoads.join(',')} tp=${thanPhapLoads.join(',')}`)
    }

    // Open F9 Live Tuner, set Noon + Clear daylight
    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 10_000 })
    await page.locator('[data-testid="live-tuner-time-noon"]').evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-weather-clear"]').evaluate((el) => el.click())
    await page.waitForTimeout(450)

    // 1) Capture ALL 15 Heart Method Auras around the Hero!
    const tileRecords = []
    for (const entry of ORDERED_15_AURAS) {
      const chip = page.locator(`[data-testid="live-tuner-aura-${entry.id}"]`)
      await chip.waitFor({ state: 'attached', timeout: 10_000 })
      await chip.evaluate((el) => el.click())
      await waitForCondition(() => loadedAuraIds.has(entry.id), 12_000)
      if (!loadedAuraIds.has(entry.id)) {
        throw new Error(`Aura texture never responded for ${entry.id}`)
      }
      // Allow HTMLImageElement decode + WebGL upload + 3 live RAF ticks under SwiftShader.
      await page.waitForTimeout(450)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
      const shotPath = path.join(tmpDir, `${entry.id}.png`)
      await captureCleanFrame(page, cdp, shotPath, 18, 35)
      tileRecords.push({ id: entry.id, label: entry.label, path: shotPath })
      console.log(`[LIVE AURA] ${entry.label}`)
    }

    // 2) Full 1280x720 shot: Bac Minh Than Cong ALONE (hollow center 4.8m B&W 64-Hexagram ring)
    await page.locator('[data-testid="live-tuner-aura-giang_ho_bac_minh_than_cong"]').evaluate((el) => el.click())
    await page.waitForTimeout(550)
    const bacMinhAlonePath = path.join(OUT_DIR, 'live_w5c_bac_minh_alone.png')
    await captureCleanFrame(page, cdp, bacMinhAlonePath, 18, 35)
    console.log(`[CAPTURED] ${bacMinhAlonePath}`)

    // 3) Full 1280x720 MONEY SHOT: Bac Minh outer 4.8m ring + Lang Ba inner 2.4m Cuu Cung Do FUSED!
    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').evaluate((el) => el.click())
    await page.waitForTimeout(250)
    await page.locator('[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]').evaluate((el) => el.click())
    await waitForCondition(() => langBaSheetLoaded, 12_000)
    await page.waitForTimeout(750)
    const bacMinhFusedPath = path.join(OUT_DIR, 'live_w5c_bac_minh_x_lang_ba_fused.png')
    await captureCleanFrame(page, cdp, bacMinhFusedPath, 20, 35)
    console.log(`[CAPTURED] ${bacMinhFusedPath}`)

    // Pack cropped 5x3 live WebGL2 montage of ALL 15 auras around the Hero!
    const montageOut = path.join(OUT_DIR, 'live_w5c_15_auras_montage.png')
    const metaPath = path.join(tmpDir, 'montage.json')
    fs.writeFileSync(metaPath, JSON.stringify({ tiles: tileRecords, montageOut }), 'utf8')
    const pyCode = `
import json, sys
from PIL import Image, ImageDraw
cfg = json.load(open(sys.argv[1], 'r', encoding='utf-8'))
tiles = cfg['tiles']
COLS = 5; ROWS = 3
TW = 340; TH = 250; HDR = 24; PAD = 8
W = PAD + COLS * (TW + PAD)
H = 34 + PAD + ROWS * (TH + HDR + PAD)
out = Image.new('RGBA', (W, H), (18, 20, 26, 255))
draw = ImageDraw.Draw(out)
draw.text((12, 10), 'Wave 5C Live WebGL2 Montage - All 15 Distinct WC3-Inspired Heart Method Auras In-Game (Du Tien Dao Noon)', fill=(242, 232, 200, 255))

for i, t in enumerate(tiles):
    im = Image.open(t['path']).convert('RGBA')
    # Hero stands near center of 1280x720 viewport; crop 420x310 around hero feet for clear aura detail!
    cw = 460 if t['id'] == 'giang_ho_bac_minh_than_cong' else 360
    ch = int(cw * (TH / TW))
    cx = im.width // 2
    cy = int(im.height * 0.52)
    box = (max(0, cx - cw // 2), max(0, cy - ch // 2), min(im.width, cx + cw // 2), min(im.height, cy + ch // 2))
    crop = im.crop(box).resize((TW, TH), Image.LANCZOS)
    c = i % COLS; r = i // COLS
    x0 = PAD + c * (TW + PAD)
    y0 = 34 + PAD + r * (TH + HDR + PAD)
    draw.rectangle([x0 - 1, y0 - 1, x0 + TW, y0 + TH + HDR], fill=(32, 36, 46, 255), outline=(92, 100, 120, 255))
    draw.text((x0 + 6, y0 + 5), t['label'], fill=(240, 242, 248, 255))
    out.paste(crop, (x0, y0 + HDR))

out.save(cfg['montageOut'])
print(f"[MONTAGE] {cfg['montageOut']} ({out.width}x{out.height})")
`
    const pyFile = path.join(tmpDir, 'pack_montage.py')
    fs.writeFileSync(pyFile, pyCode, 'utf8')
    const pyRes = spawnSync('python', [pyFile, metaPath], { encoding: 'utf8' })
    if (pyRes.status !== 0) throw new Error(`Montage pack failed: ${pyRes.stderr || pyRes.stdout}`)
    process.stdout.write(pyRes.stdout)
  } finally {
    if (browser) await browser.close().catch(() => undefined)
    await new Promise((r) => server.close(r))
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[WAVE5C CAPTURE FAILED]', err); process.exit(1) })
