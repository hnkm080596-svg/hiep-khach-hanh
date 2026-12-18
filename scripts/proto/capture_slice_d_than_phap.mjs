#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Slice D:
// - Strict zero-boot lazy-load check (preCastThanPhapSheets === 0)
// - Grid 1 (Daytime): ALL 4 [Space] Than Phap across 4 time slices each (takeoff, mid-dash + Rig2D afterimages,
//   landing/impact, settle), verifying 0.28s Nhat Vi Do Giang sync, 0.67s Kim Nhan Cong leap trim,
//   The Van Tung ink-cloud glide + apex puff, and Lang Ba Vi Bo Bagua 8-trigram water steps + 4 mirages.
// - Grid 2 (Night +40 deg orbit): ALL 4 [Space] Than Phap verifying zero Bloom washout and clean ground-conformed seals.
// Serves dist/ via an in-process HTTP server bound strictly to 127.0.0.1 and exits cleanly with process.exit(exitCode).

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = process.env.SLICE_D_QA_DIR || path.join(REPO_ROOT, 'test-results', 'slice-d-thanphap-qa')
const RAW_DIR = path.join(OUT_DIR, 'live_frames')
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

const THAN_PHAP_ASSET_RE = /\/assets\/hd2d\/fx\/(tp_|combat_langba_step)/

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

function resolvePythonBin() {
  for (const bin of [process.env.PYTHON_BIN, 'python3', 'python'].filter(Boolean)) {
    const chk = spawnSync(bin, ['-c', 'import PIL'], { encoding: 'utf8' })
    if (chk.status === 0) return bin
  }
  return null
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

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 25) => {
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

async function computeCropBox(page, offX, offY, width = 840, height = 420) {
  return page.evaluate(
    ({ dx, dy, w, h }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const cxCore = s?.lastSnapshot?.player?.x
      const cyCore = s?.lastSnapshot?.player?.y
      const f = s?.projectCoreToCanvasFraction?.(cxCore, cyCore) ?? { nx: 0.50, ny: 0.55 }
      const cx = Math.round(f.nx * 1600)
      const fy = Math.round(f.ny * 900)
      return {
        x: Math.max(0, Math.min(1600 - w, cx + dx)),
        y: Math.max(0, Math.min(900 - h, fy + dy)),
        width: w,
        height: h,
      }
    },
    { dx: offX, dy: offY, w: width, h: height },
  )
}

async function captureThanPhapRow(page, spec, cropBox, prefix) {
  // Warm up lazy-loaded WebP sheets once in live RAF before freezing manual RAF for exact keyframe stepping.
  if (!spec.skipWarmup) {
    await page.locator(spec.selectSelector).evaluate((el) => el.click())
    await page.waitForTimeout(1150)
  }

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(20, 50)
  })

  await page.locator(spec.selectSelector).evaluate((el) => el.click())
  await page.waitForTimeout(25)

  const frames = []
  let elapsedMs = 0
  for (let i = 0; i < spec.samples.length; i += 1) {
    const sample = spec.samples[i]
    const deltaMs = Math.max(12, sample.ms - elapsedMs)
    const substeps = Math.max(1, Math.ceil(deltaMs / 20))
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: substeps, ms: deltaMs / substeps })
    elapsedMs = sample.ms
    const fp = path.join(RAW_DIR, `${prefix}_${spec.id}_t${sample.ms}ms.png`)
    await page.screenshot({ path: fp, clip: cropBox, animations: 'allow' })
    frames.push({ label: `${sample.tag} (${sample.ms}ms)`, path: fp })
  }

  await page.evaluate(() => {
    window.__STEP_EXACT__(28, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[LIVE THAN PHAP] ${prefix}/${spec.id} (${spec.samples.map((s) => `${s.ms}ms`).join(', ')})`)
  return { id: spec.id, title: spec.title, frames }
}

function packShowcaseGrid(pythonBin, title, items, outPath, tileW = 420, tileH = 220) {
  if (!pythonBin) return
  const py = [
    'import json, os, sys',
    'from PIL import Image, ImageDraw',
    'items = json.load(open(sys.argv[1], "r", encoding="utf-8"))',
    'title = sys.argv[2]',
    'out_path = sys.argv[3]',
    'TW, TH = int(sys.argv[4]), int(sys.argv[5])',
    'PAD, GAP, HDR = 14, 8, 24',
    'cols = max(len(it["frames"]) for it in items)',
    'w = PAD * 2 + cols * TW + (cols - 1) * GAP',
    'h = PAD * 2 + 28 + len(items) * (HDR + TH + GAP)',
    'canvas = Image.new("RGBA", (w, h), (16, 18, 24, 255))',
    'draw = ImageDraw.Draw(canvas)',
    'draw.text((PAD, 8), title, fill=(244, 224, 174, 255))',
    'cy = PAD + 26',
    'for it in items:',
    '  draw.text((PAD, cy), it["title"], fill=(140, 232, 248, 255))',
    '  cy += HDR',
    '  for idx, fr in enumerate(it["frames"]):',
    '    im = Image.open(fr["path"]).convert("RGBA").resize((TW, TH), Image.Resampling.LANCZOS)',
    '    x0 = PAD + idx * (TW + GAP)',
    '    canvas.paste(im, (x0, cy))',
    '    draw.rectangle([x0, cy, x0 + TW - 1, cy + TH - 1], outline=(76, 86, 108, 255))',
    '    draw.rectangle([x0 + 4, cy + 4, x0 + 180, cy + 20], fill=(12, 16, 22, 215))',
    '    draw.text((x0 + 8, cy + 6), fr["label"], fill=(246, 240, 212, 255))',
    '  cy += TH + GAP',
    'os.makedirs(os.path.dirname(out_path), exist_ok=True)',
    'canvas.save(out_path)',
  ].join('\n')

  const metaPath = path.join(RAW_DIR, `grid_${path.basename(outPath, '.png')}.json`)
  const pyPath = path.join(RAW_DIR, 'pack_grid.py')
  fs.writeFileSync(metaPath, JSON.stringify(items), 'utf8')
  fs.writeFileSync(pyPath, py, 'utf8')
  const res = spawnSync(pythonBin, [pyPath, metaPath, title, outPath, String(tileW), String(tileH)], { encoding: 'utf8' })
  if (res.status !== 0) throw new Error(`Grid pack failed: ${res.stderr || res.stdout}`)
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html missing. Run npm run build-only first.')
  }
  fs.rmSync(RAW_DIR, { recursive: true, force: true })
  fs.mkdirSync(RAW_DIR, { recursive: true })

  const { server, url } = await startStaticDistServer(DIST_DIR)
  const runtimeErrors = []
  const channel = process.env.PLAYWRIGHT_CHANNEL?.trim() || (process.platform === 'win32' ? 'msedge' : undefined)
  const browser = await chromium.launch({
    ...(channel ? { channel } : {}),
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  })

  let exitCode = 0
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } })
    const page = await context.newPage()
    const loadedThanPhapSheets = new Set()
    const failedThanPhapSheets = []
    page.on('response', (resp) => {
      const respUrl = resp.url()
      if (!THAN_PHAP_ASSET_RE.test(respUrl)) return
      const name = respUrl.split('/').pop().split('?')[0]
      if (resp.status() === 200) loadedThanPhapSheets.add(name)
      else failedThanPhapSheets.push(`${name}:${resp.status()}`)
    })
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') runtimeErrors.push(`console.error: ${msg.text()}`)
    })

    await page.addInitScript(RAF_INIT)
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await enterWorld(page)

    await page.keyboard.press('F9')
    await page.locator('[data-testid="ws3d-live-tuner-overlay"]').waitFor({ state: 'visible', timeout: 15_000 })
    await page.locator('[data-testid="live-tuner-quality-high"]').click()
    await page.locator('[data-testid="live-tuner-aura-off"]').click()
    await page.waitForTimeout(900)

    const tpLacDuong = page.locator('[data-testid="live-tuner-teleport-town_lac_duong"]')
    if ((await tpLacDuong.count()) > 0 && !(await tpLacDuong.isDisabled())) {
      await tpLacDuong.click()
      await page.waitForFunction(
        () => {
          const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
          return s?.activeRenderedZoneId === 'town_lac_duong' && (s?.zoneBuilder?.placedDepthCount ?? 0) >= 60
        },
        null,
        { timeout: 40_000 },
      )
    }
    await page.waitForTimeout(2200)

    // 1. Strict zero-boot lazy-load verification
    const preCastThanPhapSheets = loadedThanPhapSheets.size
    console.log(`[LAZY BOOT CHECK] preCastThanPhapSheets=${preCastThanPhapSheets}`)
    if (preCastThanPhapSheets !== 0) {
      throw new Error(`Lazy-load violated: eagerly preloaded ${[...loadedThanPhapSheets].join(', ')}`)
    }

    // Move slightly into sunlit open stone plaza for clean sightlines.
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(440)
    await page.keyboard.up('KeyW')
    await page.waitForTimeout(250)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 24, 24.5)
    })
    await page.waitForTimeout(450)

    await page.locator('[data-testid="live-tuner-skill-tab-basic_agile"]').click()
    await page.waitForTimeout(200)

    const backleapCrop = await computeCropBox(page, -490, -335, 860, 440)
    const forwardCrop = await computeCropBox(page, -260, -310, 860, 440)

    const specs = [
      {
        id: 'knc',
        title: '1. Kim Nhan Cong (T2 Giang Ho): Golden Swallow-Feather Leap + 0.67s Trimmed Arc + Gold Rig2D Ghosts',
        selectSelector: '[data-testid="live-tuner-skill-skill_gh_kim_nhan_cong"]',
        crop: backleapCrop,
        samples: [
          { tag: 'Takeoff', ms: 60 },
          { tag: 'Mid-Leap + Ghosts', ms: 340 },
          { tag: 'Land (0.67s)', ms: 660 },
          { tag: 'Settle', ms: 820 },
        ],
      },
      {
        id: 'nvdg',
        title: '2. Nhat Vi Do Giang (T3 Thieu Lam): Reed Step + Synced 0.28s Van Tu Ring + Saffron Rig2D Ghosts',
        selectSelector: '[data-testid="live-tuner-skill-tl_nhat_vi_do_giang"]',
        crop: forwardCrop,
        samples: [
          { tag: 'Takeoff', ms: 50 },
          { tag: 'Mid-Leap + Ghosts', ms: 150 },
          { tag: 'Land Van Tu (~0.25-0.28s)', ms: 300 },
          { tag: 'Settle', ms: 460 },
        ],
      },
      {
        id: 'tvt',
        title: '3. The Van Tung (T3 Vo Dang): Taoist Cloud Scrolls + Midair Apex Puff + Azure Rig2D Ghosts',
        selectSelector: '[data-testid="live-tuner-skill-the_van_dap_khong"]',
        crop: forwardCrop,
        samples: [
          { tag: 'Takeoff', ms: 50 },
          { tag: 'Midair Puff + Ghosts', ms: 150 },
          { tag: 'Cloud Land', ms: 270 },
          { tag: 'Settle', ms: 440 },
        ],
      },
      {
        id: 'lbvb',
        title: '4. Lang Ba Vi Bo (T5 Giang Ho): Pixel Bagua 8-Trigram Water Steps + Lotus Burst + 4 Cyan Mirage Clones',
        selectSelector: '[data-testid="live-tuner-skill-skill_gh_lang_ba_vi_bo"]',
        crop: forwardCrop,
        samples: [
          { tag: 'Takeoff Bagua', ms: 50 },
          { tag: 'Mid-Dash + 4 Mirages', ms: 140 },
          { tag: 'Dest Bagua Seal', ms: 250 },
          { tag: 'Settle', ms: 420 },
        ],
      },
    ]

    // 2. Daytime Grid (All 4 Than Phap x 4 time slices)
    const dayRows = []
    for (const sp of specs) {
      dayRows.push(await captureThanPhapRow(page, sp, sp.crop, 'day'))
    }

    // 3. Night +40 deg Orbit Grid (Zero Bloom washout + clean ground-conformed pixel step seals)
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'clear' })
      s?.setCameraOrbitOverride?.(40, 24, 24.5)
    })
    await page.waitForTimeout(650)

    const nightBackCrop = await computeCropBox(page, -500, -335, 860, 440)
    const nightFwdCrop = await computeCropBox(page, -300, -310, 860, 440)
    const nightRows = []
    for (const sp of specs) {
      const crop = sp.id === 'knc' ? nightBackCrop : nightFwdCrop
      nightRows.push(
        await captureThanPhapRow(
          page,
          { ...sp, skipWarmup: true, title: `NIGHT +40deg | ${sp.title}` },
          crop,
          'night40',
        ),
      )
    }

    const pythonBin = resolvePythonBin()
    const dayGridPath = path.join(OUT_DIR, 'slice_d_live_than_phap_day_grid.png')
    const nightGridPath = path.join(OUT_DIR, 'slice_d_live_than_phap_night_orbit_grid.png')
    packShowcaseGrid(
      pythonBin,
      'HKH SLICE D LIVE WEBGL2 (DAY): ALL 4 [SPACE] THAN PHAP HD-2D FLIPBOOKS + RIG2D AFTERIMAGES + SYNCED LANDINGS',
      dayRows,
      dayGridPath,
    )
    packShowcaseGrid(
      pythonBin,
      'HKH SLICE D LIVE WEBGL2 (NIGHT +40deg ORBIT): ZERO BLOOM WASHOUT & GROUND-CONFORMED PIXEL STEP SEALS',
      nightRows,
      nightGridPath,
    )

    const summary = {
      preCastThanPhapSheets,
      loadedThanPhapSheetsCount: loadedThanPhapSheets.size,
      loadedThanPhapSheets: [...loadedThanPhapSheets].sort(),
      failed: failedThanPhapSheets.length,
      failedSheets: failedThanPhapSheets,
      errors: runtimeErrors,
      dayGridPath,
      nightGridPath,
    }
    console.log('[SLICE D QA SUMMARY]', JSON.stringify(summary, null, 2))
    if (failedThanPhapSheets.length > 0 || runtimeErrors.length > 0 || loadedThanPhapSheets.size < 12) {
      exitCode = 1
    }
  } catch (err) {
    console.error('[SLICE D CAPTURE FAILED]', err)
    exitCode = 1
  } finally {
    await browser.close().catch(() => undefined)
    server.close()
    process.exit(exitCode)
  }
}

main()
