#!/usr/bin/env node
// Deterministic live WebGL2 visual QA capture for Slice B:
// - All 7 HD-2D Pixel Ground Telegraph shapes (amber_directional vs crimson_heavy, hollow expanding_ring, 0->100% charge)
// - Boss elemental bursts, Phase 2 Bao Khi shockwave + pillar, 7 boss pixel projectiles, 3 ranged normal mob bolts
// - Boosted humanoid boss scale, missing-'die' 0.55s hit-flash + pixel dissolve, Vietnamese [Thu Linh]/[Tinh Anh] nameplates
// - Auto-pinned Top-Center Vietnamese Boss Bar (Phase I & Phase II + live Cast Bar + Break Gauge + JX1 Auras + Phase 2 toast)
// Serves dist/ via an in-process HTTP server bound to 127.0.0.1 and exits cleanly with process.exit(exitCode).

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = process.env.CLOUD_REPO_ROOT || path.resolve(__dirname, '..', '..')
const DIST_DIR = path.join(REPO_ROOT, 'dist')
const OUT_DIR = process.env.SLICE_B_QA_DIR || path.join(REPO_ROOT, 'test-results', 'slice-b-boss-qa')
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

async function computeCombatCropBox(page, width = 880, height = 500) {
  return page.evaluate(
    ({ w, h }) => {
      const s = window.__hkhPhaserGame?.scene?.getScene('WorldScene')
      const f = s?.projectCoreToCanvasFraction?.(s.lastSnapshot.player.x + 64, s.lastSnapshot.player.y) ?? { nx: 0.50, ny: 0.54 }
      const cx = Math.round(f.nx * 1600)
      const cy = Math.round(f.ny * 900)
      return {
        x: Math.max(0, Math.min(1600 - w, cx - Math.round(w * 0.5))),
        y: Math.max(0, Math.min(900 - h, cy - Math.round(h * 0.54))),
        width: w,
        height: h,
      }
    },
    { w: width, h: height },
  )
}

async function captureBossPreset(page, spec, cropBox) {
  const btn = page.locator(`[data-testid="live-tuner-boss-${spec.presetId}"]`)
  // Warm up lazy-loaded Rig2D boss sheet + HD-2D VFX flipbooks once in live RAF before exact stepping.
  await btn.click()
  await page.waitForTimeout(1300)
  await page.locator('[data-testid="live-tuner-boss-clear"]').click()
  await page.waitForTimeout(180)

  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '0'
    window.__SET_MANUAL_RAF__(true)
    window.__STEP_EXACT__(6, 30)
  })

  await btn.click()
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

    const fp = path.join(RAW_DIR, `${spec.presetId}_t${targetMs}ms.png`)
    await page.screenshot({ path: fp, clip: cropBox, animations: 'allow' })
    outPaths.push({ label: `${targetMs}ms`, path: fp })

    if (spec.fullHudAtMs === targetMs && spec.fullHudOutPath) {
      await page.screenshot({ path: spec.fullHudOutPath, animations: 'allow' })
    }
  }

  await page.evaluate(() => {
    window.__STEP_EXACT__(16, 40)
    window.__SET_MANUAL_RAF__(false)
    const el = document.querySelector('[data-testid="ws3d-live-tuner-overlay"]')
    if (el) el.style.opacity = '1'
  })
  await page.locator('[data-testid="live-tuner-boss-clear"]').click()
  await page.waitForTimeout(120)
  console.log(`[SLICE B CAPTURE] ${spec.presetId} (${spec.sampleMs.join('/')}ms)`)
  return { id: spec.presetId, title: spec.title, frames: outPaths }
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
    'TW, TH = 440, 250',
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
    '    draw.rectangle([x0 + 4, cy + 4, x0 + 72, cy + 20], fill=(12, 16, 22, 200))',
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
    const loadedBossMobSheets = new Set()
    const failedBossMobSheets = []
    page.on('response', (resp) => {
      const respUrl = resp.url()
      if (!/\/assets\/hd2d\/fx\/(boss_|mob_)/.test(respUrl)) return
      const name = respUrl.split('/').pop().split('?')[0]
      if (resp.status() === 200) loadedBossMobSheets.add(name)
      else failedBossMobSheets.push(`${name}:${resp.status()}`)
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
    await page.waitForTimeout(1000)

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
    // Wait for teleport arrival reform beam to finish cleanly before first screenshot.
    await page.waitForTimeout(2800)

    // Strict lazy-load boot check: ZERO boss_*.webp or mob_*.webp sheets may be loaded before boss preview/spawn!
    const preCastUrls = [...loadedBossMobSheets]
    console.log(`[LAZY BOOT CHECK] preCastBossMobSheets=${preCastUrls.length}`)
    if (preCastUrls.length > 0) {
      throw new Error(`Lazy-load violated: eagerly preloaded ${preCastUrls.join(', ')}`)
    }

    // Open F9 Boss Preview tab.
    const bossTabBtn = page.locator('[data-testid="live-tuner-skill-tab-boss"]')
    await bossTabBtn.waitFor({ state: 'visible', timeout: 10_000 })
    await bossTabBtn.evaluate((el) => el.click())
    await page.locator('[data-testid="live-tuner-boss-section"]').waitFor({ state: 'visible', timeout: 15_000 })

    const cropBox = await computeCombatCropBox(page, 880, 500)

    const telegraphSpecs = [
      {
        presetId: 'melee_cleave',
        title: '1. MELEE_CLEAVE (Amber Directional Arc Wedge -> Metal Boss Cleave)',
        sampleMs: [350, 880, 1140],
        fullHudAtMs: 880,
        fullHudOutPath: path.join(OUT_DIR, 'live_hud_boss_phase1_bar.png'),
      },
      {
        presetId: 'cone_aoe',
        title: '2. CONE_AOE (Amber Directional Fan -> Fire Boss Flame Cone)',
        sampleMs: [350, 880, 1140],
      },
      {
        presetId: 'thrust_line',
        title: '3. THRUST_LINE (Amber Corridor + Chevrons -> Water Boss Frost Wave)',
        sampleMs: [350, 880, 1140],
      },
      {
        presetId: 'projectile_volley',
        title: '4. PROJECTILE_VOLLEY (Amber Spread Lanes -> Tu Bao Gold Coin Volley)',
        sampleMs: [350, 840, 1280],
      },
      {
        presetId: 'circle_aoe',
        title: '5. CIRCLE_AOE (Crimson Heavy Circle -> Earth Boss Quake Slam)',
        sampleMs: [350, 920, 1220],
      },
      {
        presetId: 'poison_ground_zone',
        title: '6. POISON_GROUND_ZONE (Crimson + Toxic Accent -> Wood Miasma Zone)',
        sampleMs: [350, 920, 1340],
      },
      {
        presetId: 'expanding_ring',
        title: '7. EXPANDING_RING (True Hollow Crimson Donut + Safe Inner Center)',
        sampleMs: [350, 960, 1280],
      },
    ]

    const telegraphResults = []
    for (const spec of telegraphSpecs) {
      telegraphResults.push(await captureBossPreset(page, spec, cropBox))
    }

    const showcaseSpecs = [
      {
        presetId: 'phase2_baokhi',
        title: 'A. PHASE 2 BAO KHI (Crimson Telegraph -> Bao Khi Ring + Pillar + Phase 2 Toast)',
        sampleMs: [550, 1080, 1320],
        fullHudAtMs: 550,
        fullHudOutPath: path.join(OUT_DIR, 'live_hud_boss_phase2_baokhi.png'),
      },
      {
        presetId: 'boss_volleys',
        title: 'B. 7 BOSS PIXEL PROJECTILES (Saber/Fang/Sword/Coin/Feather/Demon/Amber + Nameplates)',
        sampleMs: [360, 620, 900],
      },
      {
        presetId: 'mob_bolts',
        title: 'C. 3 RANGED NORMAL MOB BOLTS (Arrow / Throwing Dart / Poison Needle)',
        sampleMs: [320, 560, 820],
      },
      {
        presetId: 'defeat_dissolve',
        title: 'D. MISSING-DIE BOSS DISSOLVE (Alive 120ms -> Hit-Flash 310ms -> Pixel Dissolve 540ms)',
        sampleMs: [120, 310, 540],
      },
    ]

    const showcaseResults = []
    for (const spec of showcaseSpecs) {
      showcaseResults.push(await captureBossPreset(page, spec, cropBox))
    }

    const pythonBin = resolvePythonBin()
    const gridA = path.join(OUT_DIR, 'live_boss_telegraphs_grid.png')
    const gridB = path.join(OUT_DIR, 'live_boss_vfx_projectiles_dissolve_grid.png')
    packShowcaseGrid(pythonBin, 'SLICE B LIVE WEBGL2: ALL 7 HD-2D BOSS TELEGRAPH SHAPES (0->100% CHARGE + BURST)', telegraphResults, gridA)
    packShowcaseGrid(pythonBin, 'SLICE B LIVE WEBGL2: PHASE 2 BAO KHI, 7 BOSS VOLLEYS, 3 MOB BOLTS & DISSOLVE', showcaseResults, gridB)

    console.log(`[LAZY LOAD SUMMARY] loadedBossMobSheets=${loadedBossMobSheets.size} failed=${failedBossMobSheets.length} errors=${runtimeErrors.length}`)
    console.log(`[FILES] ${[...loadedBossMobSheets].sort().join(', ')}`)
    console.log(`[GRID A] ${gridA}`)
    console.log(`[GRID B] ${gridB}`)
    console.log(`[HUD 1]  ${path.join(OUT_DIR, 'live_hud_boss_phase1_bar.png')}`)
    console.log(`[HUD 2]  ${path.join(OUT_DIR, 'live_hud_boss_phase2_baokhi.png')}`)

    if (failedBossMobSheets.length > 0) {
      throw new Error(`Failed boss/mob sheets: ${failedBossMobSheets.join(', ')}`)
    }
    if (runtimeErrors.length > 0) {
      throw new Error(`Runtime browser errors:\n${runtimeErrors.join('\n')}`)
    }
    if (loadedBossMobSheets.size < 16) {
      throw new Error(`Expected >= 16 lazy-loaded boss/mob sheets, got ${loadedBossMobSheets.size}`)
    }
  } catch (err) {
    console.error('[SLICE B QA FAILED]', err)
    if (runtimeErrors.length > 0) console.error('[RUNTIME ERRORS]', runtimeErrors)
    exitCode = 1
  } finally {
    await browser.close().catch(() => {})
    server.close()
  }
  process.exit(exitCode)
}

main()
