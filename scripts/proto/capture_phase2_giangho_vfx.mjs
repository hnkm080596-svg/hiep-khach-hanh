#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Phase 2: All 8 Giang Ho [1] Auto HD-2D VFX skills
// (including Bao Vu 5-needle + Toai Mach climax, and Bich Hai 2x echo + 3rd-cast Peach Blossom climax).
// Serves dist/ via an in-process HTTP server (zero lingering vite preview daemons on Windows) and
// verifies lazy-loading (0 gh_*.webp loaded at boot), zero console/page errors, and packs QA grids.

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = process.env.GH_PHASE2_ARTIFACT_DIR || path.join(REPO_ROOT, 'test-results', 'phase2-giangho-qa')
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

  window.__STEP_EXACT__ = (substeps = 2, stepMs = 31) => {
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
  if ((await offlineBtn.count()) > 0 && await offlineBtn.first().isVisible().catch(() => false)) {
    await offlineBtn.first().click()
  }
}

async function computeCropBox(page, offX, offY, width = 760, height = 420) {
  return page.evaluate(
    ({ dx, dy, w, h }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const f = s?.projectCoreToCanvasFraction?.(s.lastSnapshot.player.x, s.lastSnapshot.player.y) ?? { nx: 0.42, ny: 0.56 }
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

async function captureKeyframes(page, spec, cropBox) {
  // Warm up lazy-loaded WebP textures for this skill once in live RAF before stepping deterministic keyframes.
  await page.locator(spec.selectSelector).click()
  if (spec.climax) {
    await page.waitForTimeout(240)
    await page.locator('[data-testid="live-tuner-skill-cast-climax"]').click()
  }
  await page.waitForTimeout(900)

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(16, 40)
  })

  if (spec.climax) {
    await page.locator('[data-testid="live-tuner-skill-cast-climax"]').click()
  } else {
    await page.locator(spec.selectSelector).click()
  }
  await page.waitForTimeout(25)

  const outPaths = []
  let elapsedMs = 0
  for (let i = 0; i < spec.sampleMs.length; i += 1) {
    const targetMs = spec.sampleMs[i]
    const deltaMs = Math.max(12, targetMs - elapsedMs)
    const substeps = Math.max(1, Math.ceil(deltaMs / 25))
    const stepMs = deltaMs / substeps
    await page.evaluate(({ n, ms }) => window.__STEP_EXACT__(n, ms), { n: substeps, ms: stepMs })
    elapsedMs = targetMs
    const fp = path.join(RAW_DIR, `${spec.id}_t${targetMs}ms.png`)
    await page.screenshot({ path: fp, clip: cropBox, animations: 'allow' })
    outPaths.push({ label: `${targetMs}ms`, path: fp })
  }

  // Also audit live vfxStats snapshot from WorldScene diagnostic bridge.
  const vfxAudit = await page.evaluate(() => {
    const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
    return typeof s?.getVfxStats === 'function' ? s.getVfxStats() : null
  })

  await page.evaluate(() => {
    window.__STEP_EXACT__(24, 50)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  console.log(`[LIVE CAPTURE] ${spec.id} (${spec.sampleMs.join('/')}ms) audit=${JSON.stringify(vfxAudit)}`)
  return { id: spec.id, title: spec.title, frames: outPaths, audit: vfxAudit }
}

function packShowcaseGrid(pythonBin, title, items, outPath) {
  if (!pythonBin) return
  const py = [
    'import json, os, sys',
    'from PIL import Image, ImageDraw',
    'items = json.load(open(sys.argv[1], "r", encoding="utf-8"))',
    'title = sys.argv[2]',
    'out_path = sys.argv[3]',
    'PAD, GAP, HDR = 14, 8, 24',
    'TW, TH = 440, 244',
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
    '    draw.rectangle([x0 + 4, cy + 4, x0 + 68, cy + 20], fill=(12, 16, 22, 200))',
    '    draw.text((x0 + 8, cy + 6), fr["label"], fill=(246, 240, 212, 255))',
    '  cy += TH + GAP',
    'os.makedirs(os.path.dirname(out_path), exist_ok=True)',
    'canvas.save(out_path)',
  ].join('\n')

  const metaPath = path.join(RAW_DIR, `grid_${path.basename(outPath, '.png')}.json`)
  const pyPath = path.join(RAW_DIR, 'pack_grid.py')
  fs.writeFileSync(metaPath, JSON.stringify(items), 'utf8')
  fs.writeFileSync(pyPath, py, 'utf8')
  const res = spawnSync(pythonBin, [pyPath, metaPath, title, outPath], { encoding: 'utf8' })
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
    const loadedGhSheets = new Set()
    const failedGhSheets = []
    page.on('response', (resp) => {
      const respUrl = resp.url()
      if (!respUrl.includes('/assets/hd2d/fx/gh_')) return
      const name = respUrl.split('/').pop().split('?')[0]
      if (resp.status() === 200) loadedGhSheets.add(name)
      else failedGhSheets.push(`${name}:${resp.status()}`)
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
    await page.waitForTimeout(1200)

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
    await page.waitForTimeout(1800)

    // Lazy-load boot check: ZERO gh_*.webp sheets may be fetched before any Giang Ho skill is cast!
    const preCastGhUrls = [...loadedGhSheets]
    console.log(`[LAZY BOOT CHECK] preCastGhResponses=${preCastGhUrls.length}`)
    if (preCastGhUrls.length > 0) {
      throw new Error(`Lazy-load violated: eagerly preloaded ${preCastGhUrls.join(', ')}`)
    }

    // Step slightly north into the open stone courtyard so foreground street lanterns never obstruct projectile flight.
    await page.keyboard.down('KeyW')
    await page.waitForTimeout(480)
    await page.keyboard.up('KeyW')
    await page.keyboard.down('KeyD')
    await page.waitForTimeout(120)
    await page.keyboard.up('KeyD')
    await page.waitForTimeout(250)

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 24, 24.5)
    })
    await page.waitForTimeout(450)
    await page.locator('[data-testid="live-tuner-skill-section"]').scrollIntoViewIfNeeded()
    await page.locator('[data-testid="live-tuner-skill-tab-giang_ho"]').click()
    await page.waitForTimeout(250)

    const meleeCrop = await computeCropBox(page, -180, -280, 780, 420)
    const rangedCrop = await computeCropBox(page, -95, -280, 840, 420)

    const SPECS_A = [
      { id: '01_ngu_phong', title: '1. Ngu Phong Kiem Quyet (Wind-Jade Slash + Overhead Stamp)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_ngu_phong_kiem_quyet"]', climax: false, crop: meleeCrop, sampleMs: [120, 210, 320] },
      { id: '02_cuong_phong', title: '2. Cuong Phong Dao Phap (Whirling Saber Flurry + Bleed Sparks)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_cuong_phong_dao_phap"]', climax: false, crop: meleeCrop, sampleMs: [120, 210, 320] },
      { id: '03_truy_hon', title: '3. Truy Hon Doc Tieu (Horizontal Poison Dart -> Venom Burst)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_truy_hon_doc_tieu"]', climax: false, crop: rangedCrop, sampleMs: [120, 250, 410] },
      { id: '04_man_thien', title: '4. Man Thien Hoa Vu (3-Fan 35deg Plum-Petal Darts -> Blossom Bursts)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_man_thien_hoa_vu"]', climax: false, crop: rangedCrop, sampleMs: [120, 240, 410] },
    ]

    const SPECS_B = [
      { id: '05_bao_vu_auto', title: '5A. Bao Vu Le Hoa Cham (5x Spaced Pear-Blossom Needles + Piercing Hits)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_bao_vu_le_hoa_cham"]', climax: false, crop: rangedCrop, sampleMs: [180, 310, 430] },
      { id: '05b_toai_mach', title: '5B. Bao Vu Climax - Toai Mach! (Target-Range Lotus-Venom Shatter + Spire)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_bao_vu_le_hoa_cham"]', climax: true, crop: rangedCrop, sampleMs: [90, 200, 340] },
      { id: '06_huyen_am', title: '6. Huyen Am Cam Phap (Indigo-Jade Sonic Wave -> 54px Icy-Yin Splash)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_huyen_am_tieu_phap"]', climax: false, crop: rangedCrop, sampleMs: [140, 280, 460] },
      { id: '07_that_luat', title: '7. That Luat Doan Hon Cam (Teal-Violet Crescent Wave -> Sonic Shatter)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_that_luat_doan_hon_tieu"]', climax: false, crop: rangedCrop, sampleMs: [150, 310, 500] },
      { id: '08a_bich_hai_auto', title: '8A. Bich Hai Trieu Sinh Khuc (Organic Jade Tide + 2x Echo)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_bich_hai_trieu_sinh_khuc"]', climax: false, crop: rangedCrop, sampleMs: [110, 290, 420] },
      { id: '08b_bich_hai_climax', title: '8B. Bich Hai 3rd-Cast Climax - Trieu Sinh! (Peach Blossom Tidal Surge)', selectSelector: '[data-testid="live-tuner-skill-skill_gh_bich_hai_trieu_sinh_khuc"]', climax: true, crop: rangedCrop, sampleMs: [100, 220, 380] },
    ]

    const groupA = []
    for (const spec of SPECS_A) groupA.push(await captureKeyframes(page, spec, spec.crop))

    const groupB = []
    for (const spec of SPECS_B) groupB.push(await captureKeyframes(page, spec, spec.crop))

    // Edge-case visual verification: Orbited camera (+40 deg yaw) + Night lighting Bloom restraint!
    const groupEdge = []
    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'noon', weather: 'clear' })
      s?.setCameraOrbitOverride?.(40, 24, 24.5)
    })
    await page.waitForTimeout(350)
    const orbitCrop = await computeCropBox(page, -180, -280, 820, 420)
    groupEdge.push(await captureKeyframes(page, {
      id: 'edge_orbit_man_thien', title: 'EDGE 1. Orbited Camera (+40 deg yaw) - Man Thien Hoa Vu 3-Fan',
      selectSelector: '[data-testid="live-tuner-skill-skill_gh_man_thien_hoa_vu"]', climax: false, sampleMs: [120, 240, 410],
    }, orbitCrop))
    groupEdge.push(await captureKeyframes(page, {
      id: 'edge_orbit_that_luat', title: 'EDGE 2. Orbited Camera (+40 deg yaw) - That Luat Crescent Wave',
      selectSelector: '[data-testid="live-tuner-skill-skill_gh_that_luat_doan_hon_tieu"]', climax: false, sampleMs: [150, 310, 500],
    }, orbitCrop))

    await page.evaluate(() => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      s?.setEnvironmentMode?.({ timeOfDay: 'night', weather: 'clear' })
      s?.setCameraOrbitOverride?.(0, 24, 24.5)
    })
    await page.waitForTimeout(400)
    const nightCrop = await computeCropBox(page, -95, -280, 840, 420)
    groupEdge.push(await captureKeyframes(page, {
      id: 'edge_night_toai_mach', title: 'EDGE 3. Night Lighting Bloom Check - Toai Mach! Climax',
      selectSelector: '[data-testid="live-tuner-skill-skill_gh_bao_vu_le_hoa_cham"]', climax: true, sampleMs: [90, 200, 340],
    }, nightCrop))
    groupEdge.push(await captureKeyframes(page, {
      id: 'edge_night_bich_hai', title: 'EDGE 4. Night Lighting Bloom Check - Bich Hai 3rd-Cast Climax',
      selectSelector: '[data-testid="live-tuner-skill-skill_gh_bich_hai_trieu_sinh_khuc"]', climax: true, sampleMs: [100, 220, 380],
    }, nightCrop))

    const postCastGhSheets = [...loadedGhSheets].sort()
    console.log(`[LAZY POST CHECK] loaded ${postCastGhSheets.length}/21 gh_*.webp sheets (failed=${failedGhSheets.length})`)
    if (postCastGhSheets.length !== 21 || failedGhSheets.length > 0) {
      throw new Error(`Expected 21/21 gh_*.webp sheets with 0 failures, got ${postCastGhSheets.length}/21, failed=${JSON.stringify(failedGhSheets)}`)
    }

    const pythonBin = resolvePythonBin()
    const gridA = path.join(OUT_DIR, 'phase2_live_webgl_grid_a.png')
    const gridB = path.join(OUT_DIR, 'phase2_live_webgl_grid_b.png')
    const gridEdge = path.join(OUT_DIR, 'phase2_live_webgl_edge_cases.png')
    packShowcaseGrid(pythonBin, 'HKH PHASE 2 LIVE WEBGL2 QA GRID A (SKILLS 1-4 + OVERHEAD STAMPS)', groupA, gridA)
    packShowcaseGrid(pythonBin, 'HKH PHASE 2 LIVE WEBGL2 QA GRID B (SKILLS 5-8 + TOAI MACH & TRIEU SINH CLIMAX)', groupB, gridB)
    packShowcaseGrid(pythonBin, 'HKH PHASE 2 LIVE WEBGL2 EDGE CASES (ORBITED CAMERA + NIGHT BLOOM CHECK)', groupEdge, gridEdge)

    console.log(`[GRID A] ${gridA}`)
    console.log(`[GRID B] ${gridB}`)
    console.log(`[GRID EDGE] ${gridEdge}`)
    console.log(`PHASE2_CAPTURE_DONE errors=${JSON.stringify(runtimeErrors)}`)
    if (runtimeErrors.length > 0) exitCode = 1
  } finally {
    await browser.close()
    await new Promise((r) => server.close(r))
  }
  process.exit(exitCode)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
